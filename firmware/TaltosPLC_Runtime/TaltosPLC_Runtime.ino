/*
 * TaltosPLC Runtime - ESP32 firmware
 *
 * Ezt a programot EGYSZER kell feltölteni az ESP32-re (Arduino IDE-vel, vagy
 * később a TaltosPLC Studio "Firmware telepítése" gombjával). Utána a létra/FBD
 * programokat a TaltosPLC Studio tölti le USB-n keresztül, újrafordítás nélkül.
 *
 * Arduino IDE beállítások:
 *   - Alaplapkezelő: "esp32" by Espressif Systems, 3.x verzió
 *   - Alaplap: ESP32C6 Dev Module (C6 SuperMini-hez), vagy a saját lapod
 *   - Tools > USB CDC On Boot: Enabled   (C3/C6/S3 natív USB esetén KÖTELEZŐ)
 *   - Tools > Partition Scheme: Default (SPIFFS-sel) – a program a LittleFS-be kerül
 *
 * Licenc: MIT
 */
#include <Arduino.h>
#include <LittleFS.h>
#include <Wire.h>
#include <math.h>
#include "esp_task_wdt.h"
#include "esp_system.h"
#include <stdio.h>
#include "tplc_vm.h"

#define TPLC_FW_VERSION "0.2.7"

#if (defined(CONFIG_IDF_TARGET_ESP32C6) || defined(CONFIG_IDF_TARGET_ESP32C3)) && defined(ARDUINO_USB_CDC_ON_BOOT) && !ARDUINO_USB_CDC_ON_BOOT
#error "Állítsd be: Tools > USB CDC On Boot > Enabled  (különben a soros port nem az USB-n lesz). Ha a lapodon külön USB-UART chip van, ezt a sort törölheted."
#endif

using namespace tplc;

// --------------------------------------------------------------------------
// Állapot
// --------------------------------------------------------------------------
enum PlcState : uint8_t { ST_STOP = 0, ST_RUN = 1, ST_FAULT = 2 };

static VM vm;
static uint8_t progBuf[16384];
static uint32_t progLen = 0;
static uint8_t dlBuf[16384];
static uint32_t dlSize = 0, dlGot = 0;
static bool dlActive = false;

static ImageInfo info;
static bool hasProg = false;
static PlcState state = ST_STOP;
static uint8_t minCycleMs = 0;            // 0 = szabadon futó ciklus (S7-1200 alapértelmezés)
static uint16_t maxCycleMs = 150;         // ciklusidő-felügyelet (S7-1200 alapérték: 150 ms)
// Rendszer-watchdog: a PLC-ciklust (a loop taszkot) figyeli, nem az üresjárati taszkot – így a ciklus
// szabadon futhat. Ha a firmware maga akadna el, ennyi idő után hardveres újraindítás jön.
static const uint32_t SYS_WDT_MS = 3000;
static PinMap pins[64];
static uint8_t pinCount = 0;
static int statusGpio = -1;

static uint32_t lastCycleMs = 0, cycleLastUs = 0, cycleMaxUs = 0, scanCount = 0;
static bool firstScan = false;  // az első ciklus RUN után: OB100 (Startup) fut

static const char *PROG_FILE = "/program.tplc";
static const char *RUN_FILE = "/autorun";
static const char *RETAIN_FILE = "/retain.bin", *RETAIN_TMP = "/retain.tmp";
// --- remanens adatok ---
static uint32_t retainLastSave = 0, retainLastCrc = 0;
static bool retainDirtyKnown = false;
// --- bemeneti szűrés (lábanként) és tápkimaradás-érzékelés ---
static uint8_t diStable[64], diCand[64];
static uint32_t diSince[64];
static bool pfActive = false;
// --- külső analóg bemenetek: ADS1115 az I2C-n, háttérben, csatornánként egymás után ---
struct AixCh { uint16_t ibyte; uint8_t addr, ch, mode; float gain; int16_t offMv; int16_t value; };
static AixCh aix[16];
static uint8_t aixCount = 0, aixCur = 0;
static bool aixBusy = false, wireOn = false;
static uint8_t wireSda = 0xFF, wireScl = 0xFF;
static uint32_t aixStartUs = 0;
static const uint32_t AIX_CONV_US = 6000;   // 250 SPS → kb. 4 ms átalakítás + tartalék

// --------------------------------------------------------------------------
// Lábak (GPIO) kezelése
// --------------------------------------------------------------------------
static bool gpioReserved(uint8_t g) {
#if defined(CONFIG_IDF_TARGET_ESP32C6)
  return g == 12 || g == 13 || (g >= 24 && g <= 30);
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
  return g == 18 || g == 19 || (g >= 11 && g <= 17);
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
  return g == 19 || g == 20 || (g >= 26 && g <= 32);
#else
  return g == 1 || g == 3 || (g >= 6 && g <= 11);
#endif
}

static void releasePins() {
  for (uint8_t i = 0; i < pinCount; i++) {
    if (pins[i].kind == PK_DO || pins[i].kind == PK_DI) pinMode(pins[i].gpio, INPUT);
  }
  pinCount = 0;
  statusGpio = -1;
}

static void writeDo(const PinMap &p, uint8_t v) {
  if (p.flags & 1) v = !v;
  digitalWrite(p.gpio, v ? HIGH : LOW);
}

static void configurePins() {
  releasePins();
  for (uint16_t i = 0; i < info.pinCount && i < 64; i++) {
    const uint8_t *e = info.pins + i * 5;
    PinMap p = { e[0], e[1], e[2], e[3], e[4] };
    if (gpioReserved(p.gpio)) continue;
    switch (p.kind) {
      case PK_DI: case PK_PFAIL: {
        pinMode(p.gpio, (p.flags & 2) ? INPUT_PULLUP : INPUT);
        uint8_t v = digitalRead(p.gpio) ? 1 : 0; if (p.flags & 1) v = !v;
        diStable[pinCount] = 0; diCand[pinCount] = v; diSince[pinCount] = micros();   // induláskor is a szűrési idő után érvényes
        break;
      }
      case PK_DO: pinMode(p.gpio, OUTPUT); writeDo(p, 0); break;
      case PK_AI: analogReadResolution(12); break;
      case PK_STATUS: statusGpio = p.gpio; break;
      default: continue;
    }
    pins[pinCount++] = p;
  }
}

static void readInputs() {
  for (uint8_t i = 0; i < pinCount; i++) {
    const PinMap &p = pins[i];
    if (p.kind == PK_DI || p.kind == PK_PFAIL) {
      uint8_t v = digitalRead(p.gpio) ? 1 : 0;
      if (p.flags & 1) v = !v;
      // szoftveres szűrés: az új szint csak akkor érvényes, ha a szűrési ideig stabil (pergésmentesítés)
      uint32_t fus = FILTER_US[((p.flags >> 2) & 0x0F) < 11 ? ((p.flags >> 2) & 0x0F) : 0];
      if (fus) {
        uint32_t t = micros();
        if (v != diCand[i]) { diCand[i] = v; diSince[i] = t; }
        if (diCand[i] != diStable[i] && (uint32_t)(t - diSince[i]) >= fus) diStable[i] = diCand[i];
        v = diStable[i];
      } else diStable[i] = v;
      if (p.kind == PK_PFAIL) { pfActive = v; continue; }
      if (p.byte < SIZE_I) { if (v) vm.I[p.byte] |= (1 << p.bit); else vm.I[p.byte] &= ~(1 << p.bit); }
    } else if (p.kind == PK_AI) {
      // 0..4095 -> 0..27648 (Siemens-szabvány szerinti analóg tartomány)
      uint32_t raw = analogRead(p.gpio);
      int32_t v = (int32_t)((raw * 27648UL) / 4095UL);
      if (p.byte + 1 < SIZE_I) { vm.I[p.byte] = (v >> 8) & 0xFF; vm.I[p.byte + 1] = v & 0xFF; }
    }
  }
  for (uint8_t i = 0; i < aixCount; i++) {
    const AixCh &c = aix[i];
    if (c.ibyte + 1 < SIZE_I) { vm.I[c.ibyte] = (uint8_t)((uint16_t)c.value >> 8); vm.I[c.ibyte + 1] = (uint8_t)(c.value & 0xFF); }
  }
}

static void writeOutputs(bool allOff) {
  for (uint8_t i = 0; i < pinCount; i++) {
    const PinMap &p = pins[i];
    if (p.kind != PK_DO) continue;
    uint8_t v = 0;
    if (!allOff && p.byte < SIZE_Q) v = (vm.Q[p.byte] >> p.bit) & 1;
    writeDo(p, v);
  }
}

// --------------------------------------------------------------------------
// Állapotjelző RGB LED (RUN zöld, STOP sárga, hiba piros, nincs program kék)
// --------------------------------------------------------------------------
static void statusLed() {
  if (statusGpio < 0) return;
  static uint32_t last = 0;
  static uint8_t lastKey = 255;
  uint32_t now = millis();
  bool blink = (now / 500) & 1;
  uint8_t r = 0, g = 0, b = 0, key;
  if (!hasProg) { b = blink ? 20 : 0; key = blink ? 1 : 2; }
  else if (state == ST_RUN) { g = 20; key = 3; }
  else if (state == ST_FAULT) { r = blink ? 30 : 0; key = blink ? 4 : 5; }
  else { r = 20; g = 12; key = 6; }
  if (key == lastKey && now - last < 1000) return;
  last = now; lastKey = key;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  rgbLedWrite(statusGpio, r, g, b);
#else
  neopixelWrite(statusGpio, r, g, b);
#endif
}

// --------------------------------------------------------------------------
// Program betöltése / mentése
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// Remanens adatok: a megjelölt M- és DB-tartományok a flash-be (LittleFS) kerülnek, induláskor visszatöltődnek.
// Fájl: 'RTD1' sig(u32) len(u32) crc(u32) adat. Atomikus csere: ideiglenes fájl + átnevezés.
// --------------------------------------------------------------------------
static uint8_t retainBuf[4096];
static uint32_t retainGather() {
  uint32_t n = 0;
  for (uint8_t i = 0; i < info.retainCount; i++) {
    const uint8_t *e = info.retainTab + i * 5;
    uint16_t size; uint8_t *m = vm.areaPtr(e[0], size);
    uint16_t off = e[1] | (e[2] << 8), len = e[3] | (e[4] << 8);
    if (!m || off + len > size || n + len > sizeof retainBuf) continue;
    memcpy(retainBuf + n, m + off, len); n += len;
  }
  return n;
}
static void retainScatter(const uint8_t *src, uint32_t total) {
  uint32_t n = 0;
  for (uint8_t i = 0; i < info.retainCount; i++) {
    const uint8_t *e = info.retainTab + i * 5;
    uint16_t size; uint8_t *m = vm.areaPtr(e[0], size);
    uint16_t off = e[1] | (e[2] << 8), len = e[3] | (e[4] << 8);
    if (!m || off + len > size || n + len > total) continue;
    memcpy(m + off, src + n, len); n += len;
  }
}
static void putLE32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }
static uint32_t getLE32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }
// force: mentés akkor is, ha az időköz még nem telt le (STOP, letöltés, tápkimaradás)
static void retainSave(bool force) {
  if (!hasProg || !info.retainCount) return;
  uint32_t now = millis();
  if (!force && (uint32_t)(now - retainLastSave) < (uint32_t)(info.retainSaveS ? info.retainSaveS : 10) * 1000u) return;
  retainLastSave = now;
  uint32_t n = retainGather();
  uint32_t c = crc32(retainBuf, n);
  if (retainDirtyKnown && c == retainLastCrc) return;   // nincs változás: nem koptatjuk a flash-t
  uint8_t hdr[16] = { 'R', 'T', 'D', '1' };
  putLE32(hdr + 4, info.retainSig); putLE32(hdr + 8, n); putLE32(hdr + 12, c);
  File f = LittleFS.open(RETAIN_TMP, "w");
  if (!f) return;
  bool ok = f.write(hdr, 16) == 16 && f.write(retainBuf, n) == n;
  f.close();
  if (!ok) return;
  LittleFS.remove(RETAIN_FILE);
  if (LittleFS.rename(RETAIN_TMP, RETAIN_FILE)) { retainLastCrc = c; retainDirtyKnown = true; }
}
// visszatöltés: csak ha az aláírás (a remanens elrendezés) egyezik
static void retainRestore() {
  retainDirtyKnown = false;
  if (!info.retainCount) return;
  File f = LittleFS.open(RETAIN_FILE, "r");
  if (!f) return;
  uint8_t hdr[16];
  if (f.read(hdr, 16) == 16 && hdr[0] == 'R' && hdr[1] == 'T' && hdr[2] == 'D' && hdr[3] == '1' && getLE32(hdr + 4) == info.retainSig) {
    uint32_t n = getLE32(hdr + 8);
    if (n <= sizeof retainBuf && f.read(retainBuf, n) == n && crc32(retainBuf, n) == getLE32(hdr + 12)) {
      retainScatter(retainBuf, n);
      retainLastCrc = getLE32(hdr + 12); retainDirtyKnown = true;
    }
  }
  f.close();
}
static void retainClear() { LittleFS.remove(RETAIN_FILE); retainDirtyKnown = false; }

// ADS1115: egyszeri átalakítás indítása (OS=1, MUX = AINx–GND, PGA ±2,048 V, single-shot, 250 SPS, komparátor ki)
static bool adsStart(const AixCh &c) {
  uint16_t cfg = 0x8000 | ((uint16_t)(4 + c.ch) << 12) | (2 << 9) | 0x0100 | (5 << 5) | 0x0003;
  Wire.beginTransmission(c.addr);
  Wire.write((uint8_t)0x01); Wire.write((uint8_t)(cfg >> 8)); Wire.write((uint8_t)(cfg & 0xFF));
  return Wire.endTransmission() == 0;
}
static bool adsRead(const AixCh &c, int16_t &raw) {
  Wire.beginTransmission(c.addr);
  Wire.write((uint8_t)0x00);
  if (Wire.endTransmission() != 0) return false;
  if (Wire.requestFrom((int)c.addr, 2) != 2) return false;
  uint8_t hi = Wire.read(), lo = Wire.read();
  raw = (int16_t)((hi << 8) | lo);
  return true;
}
// nyers érték → S7-skála (0–10 V = 0..27648, túlvezérlés 32511-ig, felette 32767 = hiba/túlcsordulás)
static int16_t aixScale(const AixCh &c, int16_t raw) {
  float vAdc = raw * (2.048f / 32768.0f);
  float vIn = vAdc * (57.0f / 10.0f);               // 47k / 10k osztó
  vIn = vIn * c.gain + c.offMv / 1000.0f;
  float sc = vIn / 10.0f * 27648.0f;
  if (sc > 32511.5f) return 32767;
  if (sc < -4864.5f) return -32768;
  return (int16_t)lroundf(sc);
}
static void aixSetup() {
  aixCount = 0; aixCur = 0; aixBusy = false;
  if (!info.aixCount) return;
  for (uint8_t i = 0; i < info.aixCount && i < 16; i++) {
    const uint8_t *e = info.aixTab + i * 9;
    AixCh &c = aix[aixCount++];
    c.ibyte = e[0] | (e[1] << 8); c.addr = e[2]; c.ch = e[3] & 3; c.mode = e[4];
    c.gain = (e[5] | (e[6] << 8)) / 10000.0f; c.offMv = (int16_t)(e[7] | (e[8] << 8));
    c.value = 32767;                                // első mérésig: „nincs érvényes érték”
  }
  if (!wireOn || wireSda != info.aixSda || wireScl != info.aixScl) {
    if (wireOn) Wire.end();
    wireOn = Wire.begin(info.aixSda, info.aixScl, 400000);
    wireSda = info.aixSda; wireScl = info.aixScl;
    Wire.setTimeOut(5);
  }
}
// háttérben hívódik minden loop-körben: indítás → várakozás → kiolvasás → következő csatorna
static void aixPoll() {
  if (!aixCount || !wireOn) return;
  AixCh &c = aix[aixCur];
  uint32_t now = micros();
  if (!aixBusy) {
    if (adsStart(c)) { aixBusy = true; aixStartUs = now; return; }
    c.value = 32767;                               // nem válaszol (nincs bekötve / hibás cím)
  } else {
    if ((uint32_t)(now - aixStartUs) < AIX_CONV_US) return;
    int16_t raw;
    c.value = adsRead(c, raw) ? aixScale(c, raw) : 32767;
    aixBusy = false;
  }
  aixCur = (aixCur + 1) % aixCount;
}

static bool loadImage(const uint8_t *img, uint32_t len) {
  ImageInfo h;
  if (parseImage(img, len, h) != 0) return false;
  if (img != progBuf) memcpy(progBuf, img, len);
  progLen = len;
  parseImage(progBuf, progLen, info);
  vm.setImage(info);
  retainRestore();
  minCycleMs = info.minCycleMs;
  maxCycleMs = info.maxCycleMs ? info.maxCycleMs : 150;
  configurePins();
  aixSetup();
  hasProg = true;
  return true;
}

static void saveAutorun(bool run) {
  File f = LittleFS.open(RUN_FILE, "w");
  if (f) { f.write((uint8_t)(run ? 1 : 0)); f.close(); }
}

static bool loadFromFlash() {
  File f = LittleFS.open(PROG_FILE, "r");
  if (!f) return false;
  uint32_t n = f.size();
  if (n > sizeof progBuf) { f.close(); return false; }
  f.read(progBuf, n);
  f.close();
  return loadImage(progBuf, n);
}

static void goStop() {
  if (state == ST_RUN) retainSave(true);
  state = ST_STOP;
  writeOutputs(true);
}

static bool goRun() {
  if (!hasProg) return false;
  vm.fault[0] = 0;
  state = ST_RUN;
  firstScan = true;
  cycleMaxUs = 0;
  lastCycleMs = millis() - minCycleMs;
  return true;
}

// --------------------------------------------------------------------------
// Soros protokoll: A5 5A len(2) cmd payload crc16(2)
// --------------------------------------------------------------------------
enum Cmd : uint8_t {
  C_INFO = 0x01, C_STOP = 0x02, C_RUN = 0x03, C_MEMRESET = 0x04,
  C_DL_BEGIN = 0x10, C_DL_DATA = 0x11, C_DL_END = 0x12,
  C_READ = 0x20, C_WRITE = 0x21, C_WRITE_BIT = 0x22, C_FORCE = 0x23, C_FORCE_CLEAR = 0x24,
};
enum Status : uint8_t { S_OK = 0, S_ERR = 1, S_BADARG = 2, S_NOPROG = 3, S_CRC = 4, S_FLASH = 5, S_UNKNOWN = 6 };

static uint8_t rx[2200];
static uint16_t rxLen = 0;
static uint8_t tx[2200];

static void sendFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  uint16_t len = n + 1;
  tx[0] = 0xA5; tx[1] = 0x5A; tx[2] = len & 0xFF; tx[3] = len >> 8; tx[4] = cmd;
  if (n) memcpy(tx + 5, p, n);
  uint16_t c = crc16(tx + 4, len);
  tx[4 + len] = c & 0xFF; tx[5 + len] = c >> 8;
  Serial.write(tx, 6 + len);
}
static void reply(uint8_t cmd, uint8_t st) { sendFrame(cmd | 0x80, &st, 1); }

static void putU32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }
static uint32_t getU32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }

static void handleFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  switch (cmd) {
    case C_INFO: {
      static uint8_t o[132];
      memset(o, 0, sizeof o);
      o[0] = S_OK; o[1] = state; o[2] = hasProg;
      putU32(o + 4, hasProg ? info.crc : 0);
      putU32(o + 8, cycleLastUs); putU32(o + 12, cycleMaxUs);
      putU32(o + 16, millis()); putU32(o + 20, scanCount);
      strncpy((char *)o + 24, TPLC_FW_VERSION, 11);
      strncpy((char *)o + 36, ESP.getChipModel(), 15);
      if (hasProg) strncpy((char *)o + 52, info.name, 15);
      strncpy((char *)o + 68, vm.fault, 63);
      sendFrame(cmd | 0x80, o, sizeof o);
      break;
    }
    case C_STOP: goStop(); saveAutorun(false); reply(cmd, S_OK); break;
    case C_RUN: if (goRun()) { saveAutorun(true); reply(cmd, S_OK); } else reply(cmd, S_NOPROG); break;
    case C_MEMRESET: vm.memReset(); retainClear(); reply(cmd, S_OK); break;

    case C_DL_BEGIN: {
      if (n < 4) { reply(cmd, S_BADARG); break; }
      uint32_t sz = getU32(p);
      if (sz < 36 || sz > sizeof dlBuf) { reply(cmd, S_BADARG); break; }
      goStop();
      dlSize = sz; dlGot = 0; dlActive = true;
      reply(cmd, S_OK);
      break;
    }
    case C_DL_DATA: {
      if (!dlActive || n < 4) { reply(cmd, S_BADARG); break; }
      uint32_t off = getU32(p);
      uint16_t len = n - 4;
      if (off + len > dlSize) { reply(cmd, S_BADARG); break; }
      memcpy(dlBuf + off, p + 4, len);
      if (off + len > dlGot) dlGot = off + len;
      reply(cmd, S_OK);
      break;
    }
    case C_DL_END: {
      if (!dlActive || dlGot != dlSize) { reply(cmd, S_BADARG); break; }
      dlActive = false;
      ImageInfo h;
      if (parseImage(dlBuf, dlSize, h) != 0) { reply(cmd, S_CRC); break; }
      File f = LittleFS.open(PROG_FILE, "w");
      if (!f || f.write(dlBuf, dlSize) != dlSize) { if (f) f.close(); reply(cmd, S_FLASH); break; }
      f.close();
      retainSave(true);           // a régi program remanens adatai (azonos elrendezésnél az új program megkapja)
      vm.memReset();
      loadImage(dlBuf, dlSize);
      goStop();
      reply(cmd, S_OK);
      break;
    }

    case C_READ: {
      // count, (area, off16, len16)*count  ->  status + adatok
      if (n < 1) { reply(cmd, S_BADARG); break; }
      uint8_t cnt = p[0];
      if (n < 1 + cnt * 5) { reply(cmd, S_BADARG); break; }
      static uint8_t o[2050];
      uint16_t w = 1;
      o[0] = S_OK;
      for (uint8_t i = 0; i < cnt; i++) {
        const uint8_t *q = p + 1 + i * 5;
        uint8_t area = q[0];
        uint16_t off = q[1] | (q[2] << 8), len = q[3] | (q[4] << 8);
        uint16_t size;
        uint8_t *src = vm.areaPtr(area, size);
        if (!src || off + len > size || w + len > sizeof o) { o[0] = S_BADARG; w = 1; break; }
        memcpy(o + w, src + off, len);
        w += len;
      }
      sendFrame(cmd | 0x80, o, w);
      break;
    }
    case C_WRITE: {
      if (n < 5) { reply(cmd, S_BADARG); break; }
      uint8_t area = p[0];
      uint16_t off = p[1] | (p[2] << 8), len = p[3] | (p[4] << 8);
      uint16_t size;
      uint8_t *dst = vm.areaPtr(area, size);
      if (!dst || area > A_X || off + len > size || n < 5 + len) { reply(cmd, S_BADARG); break; }
      memcpy(dst + off, p + 5, len);
      reply(cmd, S_OK);
      break;
    }
    case C_WRITE_BIT: {
      if (n < 5) { reply(cmd, S_BADARG); break; }
      vm.setBit(p[0], p[1] | (p[2] << 8), p[3] & 7, p[4]);
      reply(cmd, S_OK);
      break;
    }
    case C_FORCE: {
      // area(0=I,1=Q), off16, bit, mode(0=ki,1=0-ra,2=1-re)
      if (n < 5 || p[0] > 1) { reply(cmd, S_BADARG); break; }
      uint16_t off = p[1] | (p[2] << 8);
      uint8_t bit = p[3] & 7, mode = p[4];
      if (off >= 64) { reply(cmd, S_BADARG); break; }
      if (mode == 0) vm.forceMask[p[0]][off] &= ~(1 << bit);
      else {
        vm.forceMask[p[0]][off] |= (1 << bit);
        if (mode == 2) vm.forceVal[p[0]][off] |= (1 << bit); else vm.forceVal[p[0]][off] &= ~(1 << bit);
      }
      reply(cmd, S_OK);
      break;
    }
    case C_FORCE_CLEAR: memset(vm.forceMask, 0, sizeof vm.forceMask); reply(cmd, S_OK); break;
    default: reply(cmd, S_UNKNOWN); break;
  }
}

static void pollSerial() {
  int avail;
  while ((avail = Serial.available()) > 0) {
    int c = Serial.read();
    if (c < 0) break;
    if (rxLen >= sizeof rx) rxLen = 0;
    rx[rxLen++] = (uint8_t)c;
    // szinkronizálás az A5 5A fejlécre
    if (rxLen == 1 && rx[0] != 0xA5) { rxLen = 0; continue; }
    if (rxLen == 2 && rx[1] != 0x5A) { rxLen = (rx[1] == 0xA5) ? 1 : 0; if (rxLen) rx[0] = 0xA5; continue; }
    if (rxLen >= 4) {
      uint16_t len = rx[2] | (rx[3] << 8);
      if (len < 1 || len > sizeof rx - 6) { rxLen = 0; continue; }
      if (rxLen == (uint16_t)(len + 6)) {
        uint16_t c16 = crc16(rx + 4, len);
        if ((rx[4 + len] | (rx[5 + len] << 8)) == c16) handleFrame(rx[4], rx + 5, len - 1);
        rxLen = 0;
      }
    }
  }
}

// --------------------------------------------------------------------------
static void setupWatchdog() {
  esp_task_wdt_config_t cfg = { SYS_WDT_MS, 0 /* üresjárati taszk NEM */, true };
  if (esp_task_wdt_reconfigure(&cfg) == ESP_ERR_INVALID_STATE) esp_task_wdt_init(&cfg);
  esp_task_wdt_add(NULL);   // a loop taszk (PLC-ciklus) jelentkezik minden körben
}

void setup() {
  Serial.setRxBufferSize(2048);
  Serial.begin(115200);
  // Ha a lap watchdog vagy összeomlás miatt indult újra, NEM indulunk magától RUN-ba:
  // a kimenetek kikapcsolva maradnak, a CPU HIBA állapotban vár (mint egy ipari PLC diagnosztikai esemény után).
  esp_reset_reason_t rr = esp_reset_reason();
  bool crashReset = rr == ESP_RST_TASK_WDT || rr == ESP_RST_INT_WDT || rr == ESP_RST_WDT || rr == ESP_RST_PANIC;
  if (!LittleFS.begin(true)) {
    strncpy(vm.fault, "LittleFS hiba - ellenorizd a Partition Scheme-et", sizeof vm.fault - 1);
  }
  if (loadFromFlash()) {
    File f = LittleFS.open(RUN_FILE, "r");
    bool autorun = f && f.read() == 1;
    if (f) f.close();
    if (crashReset) {
      goStop();
      state = ST_FAULT;
      strncpy(vm.fault, rr == ESP_RST_PANIC ? "Ujraindulas osszeomlas utan - RUN-nal indithato"
                                             : "Ujraindulas watchdog miatt - RUN-nal indithato", sizeof vm.fault - 1);
    } else if (autorun) goRun(); else goStop();
  }
  setupWatchdog();
}

void loop() {
  pollSerial();
  if (hasProg) aixPoll();
  uint32_t now = millis();
  // a watchdog „etetése” 100 ms-onként elég (3 s a határ) – így nem lassítja a ciklust
  static uint32_t lastWdt = 0;
  if (now - lastWdt >= 100) { lastWdt = now; esp_task_wdt_reset(); }
  bool worked = false;
  // tápkimaradás-érzékelő bemenet (PFAIL láb): azonnali mentés, kimenetek ki, a ciklus szünetel
  if (pfActive && state == ST_RUN) {
    static bool pfDone = false;
    readInputs();
    if (pfActive) { if (!pfDone) { pfDone = true; writeOutputs(true); retainSave(true); } statusLed(); delay(1); return; }
    pfDone = false;
  }
  if (state == ST_RUN) {
    // minCycleMs == 0: szabadon futó ciklus – amint az előző kész, jön a következő (mint az S7-1200-on)
    if (minCycleMs == 0 || (uint32_t)(now - lastCycleMs) >= minCycleMs) {
      worked = true;
      lastCycleMs = now;
      uint32_t t0 = micros();
      readInputs();
      bool ok = vm.scan(now, firstScan);
      firstScan = false;
      cycleLastUs = micros() - t0;
      // ciklusidő-felügyelet: túllépéskor a CPU leáll, a kimenetek kikapcsolnak
      if (ok && maxCycleMs && cycleLastUs > (uint32_t)maxCycleMs * 1000u) {
        ok = false;
        snprintf(vm.fault, sizeof vm.fault, "Ciklusido-tullepes: %lu ms > %u ms", (unsigned long)(cycleLastUs / 1000), (unsigned)maxCycleMs);
      }
      if (ok) writeOutputs(false);
      else { state = ST_FAULT; writeOutputs(true); }
      if (cycleLastUs > cycleMaxUs) cycleMaxUs = cycleLastUs;
      scanCount++;
      if (state == ST_RUN) retainSave(false);   // változáskor, legfeljebb a beállított időközönként
    }
  } else {
    // STOP-ban is frissítjük a bemeneti tükörképet a megfigyeléshez
    static uint32_t lastIn = 0;
    if (hasProg && now - lastIn >= 20) { lastIn = now; readInputs(); }
  }
  statusLed();
  // Ha most nem volt ciklus, adjunk időt a rendszernek (watchdog, USB)
  if (!worked) delay(1);
}
