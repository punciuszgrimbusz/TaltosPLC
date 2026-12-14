/*
 * Táltos HMI-panel – natív kezelőpanel-firmware (ESP32-S3, 7"-os 800×480-as érintőkijelző)
 *
 * A Studióban tervezett HMI-képernyőket jeleníti meg (LVGL), webes réteg nélkül. A PLC-vel ipari mintára beszél:
 * a PLC a vezérlő (IO controller / Modbus master, TCP-n kliens), a panel az eszköz (IO device / Modbus slave, TCP-n
 * szerver a 502-es porton). A PLC a frissítési időnként beírja a változók értékét, és kiveszi a kezelő írásait
 * (gombnyomás, beállított érték); ha a felügyeleti időn (3 × frissítési idő) belül nem jelentkezik, a panel
 * „Nincs kapcsolat” jelzést ad, és nem enged írni. A konfigurációt (melyik változó hol van) a PLC a panel
 * aláírásával ellenőrzi – eltérésnél a panel szól, hogy újra kell tölteni (mint az elvárt és a tényleges
 * konfiguráció összevetése a terepi buszokon).
 *
 * Kapcsolat: Modbus RTU (a lap RS485-portja, GPIO15/16) vagy Modbus TCP (WiFi, ill. W5500 Ethernet – kísérleti,
 * a bővítő csatlakozón: CS GPIO6, SPI 11/12/13). A projektet (/project.json) és a WiFi-beállítást csak USB-n
 * lehet feltölteni (a Studio „Letöltés a panelre”), hálózaton nem.
 *
 * Fordítás: Arduino-ESP32 3.3.x, „ESP32S3 Dev Module”, PSRAM: OPI, Flash: 16 MB, partíció: Huge APP;
 * könyvtárak: lvgl 9.2.2 (a mellékelt lv_conf.h a könyvtár mellé), ArduinoJson 7. Részletek: README.md.
 * Licenc: MIT (a betűkészlet: Montserrat, SIL OFL – src/fonts)
 */
#include <Arduino.h>
#include <LittleFS.h>
#include <WiFi.h>
#include <ETH.h>
#include <SPI.h>
#include <ESPmDNS.h>
#include <esp_heap_caps.h>
#include <lvgl.h>
#include <ArduinoJson.h>
#include "thp_board.h"
#include "thp_slave.h"
#include "thp_ui.h"

#define THP_FW_VERSION "0.1.0"

// ---------------------------------------------------------------- típusok (az Arduino automatikus prototípusai előtt)
enum ConnType : uint8_t { CONN_RTU = 0, CONN_WIFI = 1, CONN_ETH = 2 };
struct PanelCfg {
  bool loaded = false;
  uint8_t conn = CONN_RTU, slave = 10;
  uint32_t baud = 9600; char format[4] = "8N1";
  char name[33] = "", host[33] = "", ip[16] = "", plc[33] = "";
  uint16_t periodMs = 200, wdMs = 1000, regs = 0, nTags = 0;
  uint32_t sig = 0;
};
struct NetCfg { uint8_t flags; char ssid[33], pass[65], host[33], apPass[65]; };
static const size_t NETCFG_LEN = 1 + 33 + 65 + 33 + 65;
struct PSRAMAllocator : ArduinoJson::Allocator {
  void *allocate(size_t n) override { return heap_caps_malloc(n, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT); }
  void deallocate(void *p) override { heap_caps_free(p); }
  void *reallocate(void *p, size_t n) override { return heap_caps_realloc(p, n, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT); }
};

static PanelCfg cfg;
static NetCfg netCfg;
static PSRAMAllocator psramAlloc;
static JsonDocument *proj = nullptr;
static thp::Slave slave;
static thp::Rtu rtu;
static SemaphoreHandle_t mtx;
static volatile bool reloadReq = false;
static uint32_t ipNow = 0;
static volatile uint8_t netState = 0;   // 0 nincs hálózat, 1 kapcsolódik, 2 kapcsolódva
static uint32_t cRtuFrames = 0, cTcpFrames = 0, cTcpConn = 0;

static const char *PROJECT_FILE = "/project.json", *NET_FILE = "/net.cfg";
static const uint32_t PROJECT_MAX = 512 * 1024;

#define LOCK() xSemaphoreTake(mtx, portMAX_DELAY)
#define UNLOCK() xSemaphoreGive(mtx)

// ---------------------------------------------------------------- változók (a megjelenítésnek)
static bool tagRead(int idx, double &v) {
  if (idx < 0 || idx >= (int)ui::tags.size()) return false;
  const ui::Tag &t = ui::tags[idx];
  uint8_t b[4] = { 0 };
  LOCK();
  bool any = slave.seen;
  slave.tagRegs(t.reg, t.n, b);
  UNLOCK();
  if (!any) return false;
  switch (t.type) {
    case ui::T_BOOL: v = (b[0] | b[1]) ? 1 : 0; break;
    case ui::T_BYTE: v = b[1]; break;
    case ui::T_WORD: v = (uint16_t)(b[0] << 8 | b[1]); break;
    case ui::T_INT: v = (int16_t)(b[0] << 8 | b[1]); break;
    case ui::T_DWORD: v = (double)((uint32_t)b[0] << 24 | (uint32_t)b[1] << 16 | (uint32_t)b[2] << 8 | b[3]); break;
    case ui::T_DINT: case ui::T_TIME: v = (double)(int32_t)((uint32_t)b[0] << 24 | (uint32_t)b[1] << 16 | (uint32_t)b[2] << 8 | b[3]); break;
    case ui::T_REAL: { uint32_t u = (uint32_t)b[0] << 24 | (uint32_t)b[1] << 16 | (uint32_t)b[2] << 8 | b[3]; float f; memcpy(&f, &u, 4); v = f; break; }
  }
  return true;
}
static bool tagWrite(int idx, double v) {
  if (idx < 0 || idx >= (int)ui::tags.size()) return false;
  const ui::Tag &t = ui::tags[idx];
  if (!t.w) return false;
  uint8_t b[4] = { 0 };
  uint32_t u = 0;
  switch (t.type) {
    case ui::T_BOOL: b[1] = v ? 1 : 0; break;
    case ui::T_BYTE: b[1] = (uint8_t)constrain(lround(v), 0L, 255L); break;
    case ui::T_WORD: u = (uint32_t)constrain(lround(v), 0L, 65535L); b[0] = u >> 8; b[1] = u; break;
    case ui::T_INT: u = (uint16_t)(int16_t)constrain(lround(v), -32768L, 32767L); b[0] = u >> 8; b[1] = u; break;
    case ui::T_DWORD: u = (uint32_t)llround(constrain(v, 0.0, 4294967295.0)); break;
    case ui::T_DINT: case ui::T_TIME: u = (uint32_t)(int32_t)llround(constrain(v, -2147483648.0, 2147483647.0)); break;
    case ui::T_REAL: { float f = (float)v; memcpy(&u, &f, 4); break; }
  }
  if (t.n == 2) { b[0] = u >> 24; b[1] = u >> 16; b[2] = u >> 8; b[3] = u; }
  LOCK();
  bool ok = slave.push((uint16_t)idx, t.n, b);
  UNLOCK();
  return ok;
}
static bool linkOk(uint32_t ms) { LOCK(); bool ok = slave.online(ms) && slave.tableOk(); UNLOCK(); return ok; }
static bool canWrite() { return cfg.loaded && linkOk(millis()); }

// ---------------------------------------------------------------- projekt
static bool projectLoad() {
  cfg = PanelCfg();
  File f = LittleFS.open(PROJECT_FILE, "r");
  if (!f) return false;
  JsonDocument *d = new JsonDocument(&psramAlloc);
  DeserializationError err = deserializeJson(*d, f);
  f.close();
  if (err || strcmp((*d)["format"] | "", "taltos-panel") != 0) { delete d; return false; }
  JsonObjectConst c = (*d)["conn"];
  const char *ct = c["type"] | "rtu";
  cfg.conn = !strcmp(ct, "wifi") ? CONN_WIFI : !strcmp(ct, "eth") ? CONN_ETH : CONN_RTU;
  cfg.slave = c["slave"] | 10; cfg.baud = c["baud"] | 9600;
  strlcpy(cfg.format, c["format"] | "8N1", sizeof cfg.format);
  strlcpy(cfg.host, c["host"] | "", sizeof cfg.host);
  strlcpy(cfg.ip, c["ip"] | "", sizeof cfg.ip);
  strlcpy(cfg.name, (*d)["name"] | "", sizeof cfg.name);
  strlcpy(cfg.plc, (*d)["plc"]["name"] | "", sizeof cfg.plc);
  cfg.periodMs = (*d)["periodMs"] | 200; cfg.wdMs = (*d)["watchdogMs"] | 1000;
  cfg.sig = (*d)["sig"] | 0; cfg.regs = (*d)["regs"] | 0;
  cfg.nTags = (*d)["tags"].size();
  LOCK();
  slave.init(cfg.nTags, cfg.regs, cfg.sig);
  rtu.addr = cfg.slave; rtu.setBaud(cfg.baud);
  UNLOCK();
  if (proj) { ui::unload(); delete proj; }
  proj = d;
  cfg.loaded = true;
  return true;
}

// ---------------------------------------------------------------- Modbus RTU (RS485)
static uint32_t serialFormat(const char *f) {
  if (!strcmp(f, "8E1")) return SERIAL_8E1; if (!strcmp(f, "8O1")) return SERIAL_8O1; if (!strcmp(f, "8N2")) return SERIAL_8N2;
  return SERIAL_8N1;
}
static uint32_t rtuBaud = 0; static char rtuFmt[4] = "";
static void rtuTask(void *) {
  static uint8_t out[264];
  for (;;) {
    if (!cfg.loaded || cfg.conn != CONN_RTU) {
      if (rtuBaud) { Serial1.end(); rtuBaud = 0; }
      vTaskDelay(pdMS_TO_TICKS(50)); continue;
    }
    if (rtuBaud != cfg.baud || strcmp(rtuFmt, cfg.format)) {
      if (rtuBaud) Serial1.end();
      rtuBaud = cfg.baud; strlcpy(rtuFmt, cfg.format, sizeof rtuFmt);
      Serial1.setRxBufferSize(512);
      Serial1.begin(rtuBaud, serialFormat(rtuFmt), board::RS485_RX, board::RS485_TX);
      Serial1.setRxTimeout(1);
    }
    while (Serial1.available()) { int b = Serial1.read(); if (b >= 0) rtu.feed((uint8_t)b, micros()); }
    LOCK();
    uint16_t n = rtu.poll(slave, micros(), millis(), out);
    UNLOCK();
    if (n) { Serial1.write(out, n); Serial1.flush(); cRtuFrames++; }
    vTaskDelay(1);
  }
}

// ---------------------------------------------------------------- Modbus TCP (WiFi / Ethernet)
static NetworkServer *mbServer = nullptr;
static void tcpTask(void *) {
  static uint8_t out[264];
  static thp::Tcp fr[2];
  NetworkClient cl[2];
  for (;;) {
    if (!mbServer || netState != 2) { for (auto &c : cl) if (c) c.stop(); vTaskDelay(pdMS_TO_TICKS(50)); continue; }
    NetworkClient nc = mbServer->accept();
    if (nc) {
      // legfeljebb két kapcsolat: a PLC és pl. egy diagnosztikai eszköz; a harmadik a legrégebbit váltja
      int k = !cl[0] || !cl[0].connected() ? 0 : !cl[1] || !cl[1].connected() ? 1 : 0;
      cl[k].stop(); cl[k] = nc; cl[k].setNoDelay(true); fr[k].reset(); cTcpConn++;
    }
    for (int k = 0; k < 2; k++) {
      if (!cl[k] || !cl[k].connected()) continue;
      while (cl[k].available()) {
        int b = cl[k].read(); if (b < 0) break;
        LOCK();
        int r = fr[k].feed((uint8_t)b, slave, millis(), out);
        UNLOCK();
        if (r < 0) { cl[k].stop(); break; }
        if (r > 0) { cl[k].write(out, r); cTcpFrames++; }
      }
    }
    vTaskDelay(1);
  }
}
static bool parseIp(const char *s, IPAddress &ip) { return s && *s && ip.fromString(s); }
static void netEvent(arduino_event_id_t ev) {
  switch (ev) {
    case ARDUINO_EVENT_WIFI_STA_GOT_IP: ipNow = (uint32_t)WiFi.localIP(); netState = 2; break;
    case ARDUINO_EVENT_ETH_GOT_IP: ipNow = (uint32_t)ETH.localIP(); netState = 2; break;
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED: if (cfg.conn == CONN_WIFI) { netState = 1; ipNow = 0; } break;
    case ARDUINO_EVENT_ETH_DISCONNECTED: if (cfg.conn == CONN_ETH) { netState = 1; ipNow = 0; } break;
    default: break;
  }
}
static bool mdnsUp = false;
static void netStart() {
  if (cfg.conn == CONN_RTU || !cfg.loaded) return;
  const char *host = cfg.host[0] ? cfg.host : netCfg.host[0] ? netCfg.host : "taltospanel";
  IPAddress ip, gw, mask(255, 255, 255, 0);
  bool fixed = parseIp(cfg.ip, ip);
  if (fixed) { gw = ip; gw[3] = 1; }
  Network.onEvent(netEvent);
  netState = 1;
  if (cfg.conn == CONN_WIFI) {
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.setHostname(host);
    if (fixed) WiFi.config(ip, gw, mask, gw);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(true);
    if (netCfg.ssid[0]) WiFi.begin(netCfg.ssid, netCfg.pass); else netState = 0;
  } else {
    // W5500 a közös SPI-n (az SD-kártya CS-e a CH422G-n magasan, lásd board::begin)
    SPI.begin(board::SPI_SCK, board::SPI_MISO, board::SPI_MOSI);
    ETH.setHostname(host);
    if (!ETH.begin(ETH_PHY_W5500, 1, board::ETH_CS, -1, -1, SPI)) { netState = 0; return; }
    if (fixed) ETH.config(ip, gw, mask, gw);
  }
  mbServer = new NetworkServer(502);
  mbServer->begin();
  mbServer->setNoDelay(true);
  if (MDNS.begin(host)) { MDNS.addService("modbus", "tcp", 502); mdnsUp = true; }
}

// ---------------------------------------------------------------- USB-protokoll (a Studióval): A5 5A len(2) cmd … crc16(2)
enum Cmd : uint8_t { C_INFO = 0x01, C_FILE_BEGIN = 0x30, C_FILE_DATA = 0x31, C_FILE_END = 0x32, C_FILE_DEL = 0x33, C_NET_SET = 0x40 };
enum Status : uint8_t { S_OK = 0, S_ERR = 1, S_BADARG = 2, S_CRC = 4, S_FLASH = 5, S_UNKNOWN = 6 };
static uint8_t rxb[2200]; static uint16_t rxLen = 0; static uint32_t rxMs = 0;
static uint8_t txb[300];
static uint16_t crc16ccitt(const uint8_t *d, uint32_t n) {
  uint16_t c = 0xFFFF;
  for (uint32_t i = 0; i < n; i++) { c ^= (uint16_t)d[i] << 8; for (int k = 0; k < 8; k++) c = (c & 0x8000) ? (uint16_t)((c << 1) ^ 0x1021) : (uint16_t)(c << 1); }
  return c;
}
static uint32_t crc32Upd(uint32_t c, const uint8_t *d, uint32_t n) {
  c = ~c;
  for (uint32_t i = 0; i < n; i++) { c ^= d[i]; for (int k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320 ^ (c >> 1) : c >> 1; }
  return ~c;
}
static void sendFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  uint16_t len = n + 1;
  txb[0] = 0xA5; txb[1] = 0x5A; txb[2] = len & 0xFF; txb[3] = len >> 8; txb[4] = cmd;
  if (n) memcpy(txb + 5, p, n);
  uint16_t c = crc16ccitt(txb + 4, len);
  txb[4 + len] = c & 0xFF; txb[5 + len] = c >> 8;
  Serial.write(txb, 6 + len);
}
static void reply(uint8_t cmd, uint8_t st) { sendFrame(cmd | 0x80, &st, 1); }
static void putU32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }
static uint32_t getU32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }

static File upFile; static uint32_t upSize = 0, upGot = 0, upCrc = 0; static bool upOn = false;
static void handleFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  switch (cmd) {
    case C_INFO: {
      // a PLC C_INFO-jával azonos elrendezés (a Studio ugyanazzal a kóddal olvassa), @180-tól a panel saját adatai
      static uint8_t o[208]; memset(o, 0, sizeof o);
      o[0] = S_OK;
      strncpy((char *)o + 24, THP_FW_VERSION, 11);
      strncpy((char *)o + 36, "ESP32-S3 HMI", 15);
      strncpy((char *)o + 52, cfg.name, 15);
      putU32(o + 16, millis());
      memcpy(o + 180, "THMI", 4);
      LOCK();
      o[184] = cfg.loaded; o[185] = cfg.conn; o[186] = slave.online(millis()); o[187] = slave.tableOk(); o[188] = (uint8_t)slave.plcState();
      putU32(o + 192, slave.cReq); putU32(o + 196, slave.cExc);
      UNLOCK();
      o[189] = netState;
      putU32(o + 200, ipNow); putU32(o + 204, cfg.sig);
      sendFrame(cmd | 0x80, o, sizeof o);
      break;
    }
    case C_FILE_BEGIN: {
      if (n < 5 || p[0] != 1) { reply(cmd, S_BADARG); break; }
      uint32_t sz = getU32(p + 1);
      if (sz > PROJECT_MAX) { reply(cmd, S_BADARG); break; }
      if (upFile) upFile.close();
      upFile = LittleFS.open("/up.tmp", "w");
      if (!upFile) { reply(cmd, S_FLASH); break; }
      upOn = true; upSize = sz; upGot = 0; upCrc = 0;
      reply(cmd, S_OK);
      break;
    }
    case C_FILE_DATA: {
      if (!upOn || n < 4 || getU32(p) != upGot || upGot + (n - 4) > upSize) { reply(cmd, S_BADARG); break; }
      if (upFile.write(p + 4, n - 4) != (size_t)(n - 4)) { upFile.close(); upOn = false; reply(cmd, S_FLASH); break; }
      upCrc = crc32Upd(upCrc, p + 4, n - 4); upGot += n - 4;
      reply(cmd, S_OK);
      break;
    }
    case C_FILE_END: {
      if (!upOn || n < 4) { reply(cmd, S_BADARG); break; }
      upFile.close(); upOn = false;
      if (upGot != upSize || getU32(p) != upCrc) { LittleFS.remove("/up.tmp"); reply(cmd, S_CRC); break; }
      LittleFS.remove(PROJECT_FILE);
      if (!LittleFS.rename("/up.tmp", PROJECT_FILE)) { reply(cmd, S_FLASH); break; }
      reply(cmd, S_OK);
      reloadReq = true;   // a hálózati beállítás is a projektből jön: újraindulás után tisztán indul (lásd loop)
      break;
    }
    case C_FILE_DEL: {
      if (n < 1 || p[0] != 1) { reply(cmd, S_BADARG); break; }
      LittleFS.remove(PROJECT_FILE);
      reply(cmd, S_OK);
      reloadReq = true;
      break;
    }
    case C_NET_SET: {
      // a PLC-vel azonos elrendezés: jelzők, ssid[33], jelszó[65], gépnév[33], (AP-jelszó[65] – a panel nem használja)
      if (n != NETCFG_LEN) { reply(cmd, S_BADARG); break; }
      NetCfg c; memset(&c, 0, sizeof c);
      c.flags = p[0]; memcpy(c.ssid, p + 1, 32); memcpy(c.pass, p + 34, 64); memcpy(c.host, p + 99, 32);
      if (c.flags & 4) memcpy(c.pass, netCfg.pass, sizeof c.pass);
      File f = LittleFS.open(NET_FILE, "w");
      uint8_t b[NETCFG_LEN]; memset(b, 0, sizeof b);
      b[0] = c.flags & 1; memcpy(b + 1, c.ssid, 33); memcpy(b + 34, c.pass, 65); memcpy(b + 99, c.host, 33);
      if (!f || f.write(b, sizeof b) != sizeof b) { if (f) f.close(); reply(cmd, S_FLASH); break; }
      f.close();
      netCfg = c;
      reply(cmd, S_OK);
      reloadReq = true;
      break;
    }
    default: reply(cmd, S_UNKNOWN);
  }
}
static void serialPoll() {
  if (rxLen && millis() - rxMs > 500) rxLen = 0;   // félbemaradt keret
  while (Serial.available()) {
    int b = Serial.read(); if (b < 0) break;
    rxMs = millis();
    if (rxLen == 0 && b != 0xA5) continue;
    if (rxLen == 1 && b != 0x5A) { rxLen = 0; continue; }
    rxb[rxLen++] = (uint8_t)b;
    if (rxLen >= 4) {
      uint16_t len = rxb[2] | (rxb[3] << 8);
      if (len < 1 || len + 6 > (int)sizeof rxb) { rxLen = 0; continue; }
      if (rxLen == len + 6) {
        uint16_t c = crc16ccitt(rxb + 4, len);
        if ((rxb[4 + len] | (rxb[5 + len] << 8)) == c) handleFrame(rxb[4], rxb + 5, len - 1);
        rxLen = 0;
      }
    }
  }
}
static void netCfgLoad() {
  memset(&netCfg, 0, sizeof netCfg);
  File f = LittleFS.open(NET_FILE, "r");
  if (!f) return;
  uint8_t b[NETCFG_LEN];
  if (f.read(b, sizeof b) == sizeof b) { netCfg.flags = b[0]; memcpy(netCfg.ssid, b + 1, 33); memcpy(netCfg.pass, b + 34, 65); memcpy(netCfg.host, b + 99, 33); }
  f.close();
  netCfg.ssid[32] = netCfg.pass[64] = netCfg.host[32] = 0;
}

// ---------------------------------------------------------------- LVGL
static void flushCb(lv_display_t *d, const lv_area_t *a, uint8_t *px) {
  board::lcdDraw(a->x1, a->y1, a->x2, a->y2, px);
  lv_display_flush_ready(d);
}
static void touchCb(lv_indev_t *, lv_indev_data_t *data) {
  int x, y;
  bool on = board::tpGet(x, y);
  data->point.x = x; data->point.y = y;
  data->state = on ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}
static uint32_t tickCb() { return millis(); }

// állapotsáv (felül) és üres képernyő
static lv_obj_t *banner = nullptr, *emptyBox = nullptr, *infoBox = nullptr, *corner = nullptr;
static void showBanner(const char *txt, uint32_t col) {
  if (!txt) { if (banner) lv_obj_add_flag(banner, LV_OBJ_FLAG_HIDDEN); return; }
  if (!banner) {
    banner = lv_label_create(lv_layer_top());
    lv_obj_set_style_bg_opa(banner, LV_OPA_90, 0);
    lv_obj_set_style_text_color(banner, lv_color_hex(0xffffff), 0);
    lv_obj_set_style_text_font(banner, &thp_font_b18, 0);
    lv_obj_set_style_pad_hor(banner, 16, 0); lv_obj_set_style_pad_ver(banner, 6, 0);
    lv_obj_set_style_radius(banner, 8, 0);
    lv_obj_align(banner, LV_ALIGN_TOP_MID, 0, 6);
    lv_obj_remove_flag(banner, LV_OBJ_FLAG_CLICKABLE);
  }
  lv_obj_set_style_bg_color(banner, lv_color_hex(col), 0);
  if (strcmp(lv_label_get_text(banner), txt)) lv_label_set_text(banner, txt);
  lv_obj_remove_flag(banner, LV_OBJ_FLAG_HIDDEN);
}
static String ipText() { if (!ipNow) return String("—"); IPAddress a(ipNow); return a.toString(); }
static String connText() {
  char b[96];
  if (cfg.conn == CONN_RTU) snprintf(b, sizeof b, "Modbus RTU (RS485), cím %u, %lu baud, %s", cfg.slave, (unsigned long)cfg.baud, cfg.format);
  else snprintf(b, sizeof b, "Modbus TCP (%s), eszköznév %s, IP %s", cfg.conn == CONN_WIFI ? "WiFi" : "Ethernet", cfg.host[0] ? cfg.host : "—", ipText().c_str());
  return String(b);
}
static void showEmpty(bool on) {
  if (!on) { if (emptyBox) { lv_obj_delete(emptyBox); emptyBox = nullptr; } return; }
  if (emptyBox) return;
  emptyBox = lv_obj_create(lv_screen_active());
  lv_obj_set_size(emptyBox, 800, 480); lv_obj_set_pos(emptyBox, 0, 0);
  lv_obj_set_style_bg_color(emptyBox, lv_color_hex(0x1b232c), 0); lv_obj_set_style_radius(emptyBox, 0, 0); lv_obj_set_style_border_width(emptyBox, 0, 0);
  lv_obj_t *t = lv_label_create(emptyBox);
  lv_label_set_text(t, "Táltos HMI-panel");
  lv_obj_set_style_text_font(t, &thp_font_b36, 0); lv_obj_set_style_text_color(t, lv_color_hex(0xe8edf3), 0);
  lv_obj_align(t, LV_ALIGN_CENTER, 0, -60);
  lv_obj_t *m = lv_label_create(emptyBox);
  lv_label_set_text(m, "Még nincs panel-projekt.\nA Studióban: Eszközök és hálózatok → a panel → Letöltés a panelre (USB).");
  lv_obj_set_style_text_align(m, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_text_font(m, &thp_font_m18, 0); lv_obj_set_style_text_color(m, lv_color_hex(0x93a1b0), 0);
  lv_obj_align(m, LV_ALIGN_CENTER, 0, 20);
  lv_obj_t *v = lv_label_create(emptyBox);
  lv_label_set_text(v, "Firmware " THP_FW_VERSION);
  lv_obj_set_style_text_font(v, &thp_font_m14, 0); lv_obj_set_style_text_color(v, lv_color_hex(0x5b6670), 0);
  lv_obj_align(v, LV_ALIGN_BOTTOM_MID, 0, -16);
}
// diagnosztika: a jobb felső sarok hosszú megnyomására (mint egy kezelőpanel rendszermenüje)
static lv_obj_t *infoText = nullptr;
static void infoUpdate() {
  if (!infoText) return;
  LOCK();
  bool on = slave.online(millis()), tok = slave.tableOk(); uint16_t st = slave.plcState(), wd = slave.w[5];
  uint32_t req = slave.cReq, exc = slave.cExc, age = slave.seen ? millis() - slave.lastMs : 0; uint8_t q = slave.pending();
  UNLOCK();
  static const char *PLC_ST[] = { "STOP", "RUN", "HIBA" };
  String s;
  s += "Panel: " + String(cfg.loaded ? cfg.name : "(nincs projekt)") + "\n";
  s += "PLC (vezérlő): " + String(cfg.plc[0] ? cfg.plc : "—") + "\n";
  s += "Kapcsolat: " + connText() + "\n";
  s += "Frissítési idő: " + String(cfg.periodMs) + " ms   Felügyeleti idő: " + String(wd ? wd : cfg.wdMs) + " ms\n";
  s += "Állapot: " + String(on ? "kapcsolatban" : "nincs kapcsolat") + (on ? String(", PLC ") + (st < 3 ? PLC_ST[st] : "?") : String("")) + "\n";
  s += "Konfiguráció: " + String(tok ? "egyezik a PLC-ével" : "nem egyezik / még nem ellenőrzött") + "  (aláírás " + String(cfg.sig, HEX) + ")\n";
  s += "Utolsó PLC-írás: " + String(age) + " ms-a   Kérések: " + String(req) + "   Hibás: " + String(exc) + "\n";
  s += "Várakozó kezelői írások: " + String(q) + "   RTU-keretek: " + String(cRtuFrames) + "   TCP: " + String(cTcpFrames) + " (" + String(cTcpConn) + " kapcsolat)\n";
  s += "WiFi: " + String(netCfg.ssid[0] ? netCfg.ssid : "—") + "   Firmware " THP_FW_VERSION;
  lv_label_set_text(infoText, s.c_str());
}
static void infoClose() { if (infoBox) { lv_obj_delete(infoBox); infoBox = nullptr; infoText = nullptr; } }
static void infoOpen(lv_event_t *) {
  if (infoBox) return;
  infoBox = lv_obj_create(lv_layer_top());
  lv_obj_set_size(infoBox, 760, 440); lv_obj_center(infoBox);
  lv_obj_set_style_bg_color(infoBox, lv_color_hex(0x10161d), 0);
  lv_obj_set_style_border_color(infoBox, lv_color_hex(0x3a4756), 0);
  lv_obj_t *t = lv_label_create(infoBox);
  lv_label_set_text(t, "Panel diagnosztika");
  lv_obj_set_style_text_font(t, &thp_font_b22, 0); lv_obj_set_style_text_color(t, lv_color_hex(0xe8edf3), 0);
  infoText = lv_label_create(infoBox);
  lv_obj_set_style_text_font(infoText, &thp_font_m18, 0); lv_obj_set_style_text_color(infoText, lv_color_hex(0xc9d3dd), 0);
  lv_obj_set_width(infoText, 720); lv_label_set_long_mode(infoText, LV_LABEL_LONG_WRAP);
  lv_obj_align(infoText, LV_ALIGN_TOP_LEFT, 0, 40);
  lv_obj_t *b = lv_button_create(infoBox);
  lv_obj_set_size(b, 160, 50); lv_obj_align(b, LV_ALIGN_BOTTOM_RIGHT, 0, 0);
  lv_obj_t *bl = lv_label_create(b); lv_label_set_text(bl, "Bezárás"); lv_obj_set_style_text_font(bl, &thp_font_b18, 0); lv_obj_center(bl);
  lv_obj_add_event_cb(b, [](lv_event_t *) { lv_async_call([](void *) { infoClose(); }, nullptr); }, LV_EVENT_CLICKED, nullptr);
  infoUpdate();
}

static lv_display_t *disp;
static void lvglInit() {
  lv_init();
  lv_tick_set_cb(tickCb);
  disp = lv_display_create(board::LCD_W, board::LCD_H);
  lv_display_set_color_format(disp, LV_COLOR_FORMAT_RGB565);
  const size_t lines = 40, sz = board::LCD_W * lines * 2;
  void *b1 = heap_caps_malloc(sz, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  void *b2 = heap_caps_malloc(sz, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  if (!b1 || !b2) { if (b2) heap_caps_free(b2); b2 = nullptr; if (!b1) b1 = heap_caps_malloc(sz, MALLOC_CAP_SPIRAM); }
  lv_display_set_buffers(disp, b1, b2, sz, LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_display_set_flush_cb(disp, flushCb);
  lv_indev_t *in = lv_indev_create();
  lv_indev_set_type(in, LV_INDEV_TYPE_POINTER);
  lv_indev_set_read_cb(in, touchCb);
  lv_obj_set_style_bg_color(lv_screen_active(), lv_color_hex(0x1b232c), 0);
  lv_obj_remove_flag(lv_screen_active(), LV_OBJ_FLAG_SCROLLABLE);
  // rejtett sarok a diagnosztikához (hosszú nyomás)
  corner = lv_obj_create(lv_layer_top());
  lv_obj_remove_style_all(corner);
  lv_obj_set_size(corner, 56, 56); lv_obj_align(corner, LV_ALIGN_TOP_RIGHT, 0, 0);
  lv_obj_add_flag(corner, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(corner, infoOpen, LV_EVENT_LONG_PRESSED, nullptr);
}

static void uiLoad() {
  infoClose();
  if (projectLoad()) { showEmpty(false); ui::load(proj, lv_screen_active()); }
  else { if (proj) { ui::unload(); delete proj; proj = nullptr; } showEmpty(true); }
}

// ---------------------------------------------------------------- setup / loop
void setup() {
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
  mtx = xSemaphoreCreateMutex();
  board::begin();
  if (!LittleFS.begin(true)) Serial.println("LittleFS hiba");
  netCfgLoad();
  ui::io.read = tagRead; ui::io.write = tagWrite; ui::io.canWrite = canWrite;
  lvglInit();
  uiLoad();
  netStart();
  xTaskCreatePinnedToCore(rtuTask, "rtu", 4096, nullptr, 3, nullptr, 0);
  xTaskCreatePinnedToCore(tcpTask, "mbtcp", 6144, nullptr, 2, nullptr, 0);
}

void loop() {
  static uint32_t lastRefresh = 0, lastInfo = 0;
  static bool wasOk = false, wasOnline = false;
  serialPoll();
  uint32_t ms = millis();
  // új projekt / WiFi: tiszta újraindulás az új beállítással, ha a Studio már 1,5 s óta nem küld (a projekt után jöhet a WiFi is)
  if (reloadReq && ms - rxMs > 1500) { Serial.flush(); ESP.restart(); }
  if (ms - lastRefresh >= 50) {
    lastRefresh = ms;
    if (cfg.loaded) {
      LOCK();
      bool online = slave.online(ms), tok = slave.tableOk(); uint16_t st = slave.plcState();
      // felügyeleti idő lejárt: a sorban álló írások eldobása (ne hajtódjanak végre késve)
      if (wasOnline && !online) slave.clearQueue();
      UNLOCK();
      bool ok = online && tok;
      if (ok && !wasOk) ui::releaseStuck();
      wasOk = ok; wasOnline = online;
      if (!online) showBanner(cfg.conn != CONN_RTU && netState != 2 ? "Nincs hálózat – a PLC nem éri el a panelt" : "Nincs kapcsolat a PLC-vel", 0xb3261e);
      else if (!tok) showBanner("A panel konfigurációja eltér a PLC-étől – töltsd le újra a Studióból", 0xc77700);
      else if (st == 0) showBanner("PLC: STOP", 0x8a6d00);
      else if (st == 2) showBanner("PLC: HIBA", 0xb3261e);
      else showBanner(nullptr, 0);
      ui::refresh();
    }
    if (infoBox && ms - lastInfo >= 500) { lastInfo = ms; infoUpdate(); }
  }
  lv_timer_handler();
  delay(2);
}
