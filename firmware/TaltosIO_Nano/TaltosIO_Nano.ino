// Táltos IO-N – távoli I/O-modul Arduino Nanóra / Unóra (ATmega328P, 5 V), Modbus RTU slave a TáltosBuson (RS485)
//
// Tesztmodul: a TaltosPLC (Modbus RTU master) ciklikusan olvassa a bemeneteit és írja a kimeneteit, mint egy
// decentrális periféria-állomást. A Studióban: Eszközök és hálózatok → katalógus → „Táltos IO-N” → a PLC RS485-portjára
// húzva a bemenetek %I, a kimenetek %Q címet kapnak (pl. %I20.0 = DI0, %Q10.0 = DQ0).
// Bekötés, regisztertérkép: README.md (ugyanebben a mappában). A protokollmag: tio_slave.h.
//
// Feltöltés: a Studióból (hálózati nézet → IO-N → „Firmware feltöltése (USB)…”), vagy Arduino IDE → Eszközök → Alaplap: „Arduino Nano” (régi Nanónál Processzor: „ATmega328P (Old Bootloader)”)
// vagy „Arduino Uno”. Az 1.2-es firmware-től a busz a D11/D12-n van (szoftveres soros port), így a D0/D1 az USB-é:
// feltöltéshez semmit nem kell kihúzni, és a modul USB-ről táplálva is megy a buszon.
//
// ---- Beállítások (gyári értékek) ------------------------------------------------------------------------------------
// Ha Modbuson átírod (0x0101… regiszterek), az EEPROM-ba kerül. Ha itt bármit átírsz és újra feltöltöd, a modul
// az itteni értékekkel indul (az EEPROM-ot elveti) – ez egyben a „gyári visszaállítás” is.
#define TIO_SLAVE        1      // slave-cím 1…247 (egy buszon minden eszközé különböző!)
#define TIO_BAUD         9600   // 1200 … 38400 (a PLC RS485-portjával egyezzen; TIO_BUS_HW 1-nél 115200-ig)
#define TIO_WATCHDOG_MS  1000   // felügyeleti idő: ennyi ms kimeneti írás nélkül → kimenetek 0 (0 = ki)
#define TIO_DI_INVERT    0xFF   // bit k = DIk invertálva: 1 = a bemenet GND-re húzva (nyomógomb, optós modul) = 1-es jel
#define TIO_DI_FILTER_MS 5      // bemeneti pergésszűrés ms (0…50)
#define TIO_DQ_INVERT    0x00   // bit k = DQk invertálva (aktív alacsony relémodulhoz: 0xFF)
// #define TIO_BOARD_UNO         // kézi lapválasztás (különben az Arduino IDE alaplap-beállításából)
// #define TIO_HW_WDT 1          // a mikrovezérlő saját watchdogja (Unón alapból be; régi Nano-bootloaderrel TILOS)
// #define TIO_BUS_HW 1          // régi (1.1-es) bekötés: busz a D0/D1-en (hardveres soros port), DQ0/DQ1 a D11/D12-n
// ---------------------------------------------------------------------------------------------------------------------

#include <EEPROM.h>
#include <avr/wdt.h>
#ifndef TIO_BUS_HW
#define TIO_BUS_HW 0
#endif
#if !TIO_BUS_HW
#include <SoftwareSerial.h>
#endif
#include "tio_slave.h"

#if defined(ARDUINO_AVR_UNO) && !defined(TIO_BOARD_UNO)
#define TIO_BOARD_UNO
#endif
#ifndef TIO_HW_WDT
#ifdef TIO_BOARD_UNO
#define TIO_HW_WDT 1      // az Uno optiboot-bootloadere kezeli a watchdog-újraindítást
#else
#define TIO_HW_WDT 0      // a régi Nano-bootloader watchdog-újraindítás után végtelen újraindításba esik
#endif
#endif

// ---- Lábkiosztás ----------------------------------------------------------------------------------------------------
// 1.2-től: D11 = busz RX (← RS485 RO / „RXD”), D12 = busz TX (→ RS485 DI / „TXD”) – szoftveres soros port, legfeljebb 38400 baud;
// D0/D1 = USB (a Studio itt is eléri Modbuson, 9600 baud, szervizcím 248). D2 = DE+RE (MAX485-ös modulnál; automatikusnál nincs).
// D13 = beépített „L” LED: állapotjelző
static const uint8_t PIN_DE = 2, PIN_LED = 13;
static const uint8_t DI_PINS[] = { 3, 4, 5, 6, 7, 8, 9, 10 };
#if TIO_BUS_HW
#ifdef TIO_BOARD_UNO
static const uint8_t DQ_PINS[] = { 11, 12, A0, A1, A2, A3 };
#else
static const uint8_t DQ_PINS[] = { 11, 12, A0, A1, A2, A3, A4, A5 };
#endif
#else
static const uint8_t PIN_BUS_RX = 11, PIN_BUS_TX = 12;
static SoftwareSerial bus(PIN_BUS_RX, PIN_BUS_TX);
#ifdef TIO_BOARD_UNO
static const uint8_t DQ_PINS[] = { A0, A1, A2, A3 };            // Uno: az A4/A5 az analóg bemeneteké → 4 kimenet
#else
static const uint8_t DQ_PINS[] = { A0, A1, A2, A3, A4, A5 };    // Nano: 6 kimenet
#endif
#endif
#ifdef TIO_BOARD_UNO
// Uno: nincs A6/A7 → az analóg bemenetek az A4/A5-ön
static const uint8_t AI_PINS[] = { A4, A5 };
static const uint8_t BOARD = 2;
#else
// Nano: az A6/A7 csak analóg bemenet lehet – pont jó az AI0/AI1-nek
static const uint8_t AI_PINS[] = { A6, A7 };
static const uint8_t BOARD = 1;
#endif
static const uint8_t N_DI = sizeof DI_PINS, N_DQ = sizeof DQ_PINS, N_AI = sizeof AI_PINS;

static tio::Slave sl;
#if TIO_BUS_HW
static const uint16_t MAX_BAUD100 = 1152;
#else
static const uint16_t MAX_BAUD100 = 384;   // a szoftveres soros port 38400 baud fölött nem megbízható
#endif
static tio::Framer fr;      // busz
#if !TIO_BUS_HW
static tio::Framer frUsb;   // USB (Studio: beállítás, I/O-próba)
static const uint32_t USB_BAUD = 9600;
#define BUS bus
#else
#define BUS Serial
#endif
static uint8_t resp[72];

// ---- EEPROM: 'T' 'I' gyári-ujjlenyomat(4) beállítás crc ---------------------------------------------------------------
struct Stored { uint8_t m0, m1; uint16_t factorySig; tio::Config cfg; uint16_t crc; };
static tio::Config factoryCfg() {
  tio::Config c;
  c.slave = TIO_SLAVE; c.baud100 = (uint16_t)(TIO_BAUD / 100); c.wdMs = TIO_WATCHDOG_MS;
  c.diInv = TIO_DI_INVERT; c.filterMs = TIO_DI_FILTER_MS; c.dqInv = TIO_DQ_INVERT;
  return c;
}
static uint16_t factorySig() { tio::Config c = factoryCfg(); return tio::crc16((const uint8_t *)&c, sizeof c); }
static bool loadCfg(tio::Config &c) {
  Stored s; EEPROM.get(0, s);
  if (s.m0 != 'T' || s.m1 != 'I' || s.factorySig != factorySig()) return false;   // új vázlat-beállítás → gyári
  if (tio::crc16((const uint8_t *)&s, sizeof s - 2) != s.crc) return false;
  if (s.cfg.slave < 1 || s.cfg.slave > 247 || !tio::validBaud100(s.cfg.baud100) || s.cfg.baud100 > MAX_BAUD100) return false;
  c = s.cfg; return true;
}
static void saveCfg(const tio::Config &c) {
  Stored s; s.m0 = 'T'; s.m1 = 'I'; s.factorySig = factorySig(); s.cfg = c;
  s.crc = tio::crc16((const uint8_t *)&s, sizeof s - 2);
  EEPROM.put(0, s);   // put = update: csak a változott bájtokat írja
}

// ---- Bemenetek: szűrés (a stabil állapot szűrési ideig kell, hogy átváltson) --------------------------------------------
static uint8_t diRaw, diStable;
static uint32_t diChangeMs[8];
static void readInputs(uint32_t ms) {
  for (uint8_t k = 0; k < N_DI; k++) {
    uint8_t v = (digitalRead(DI_PINS[k]) == HIGH) ^ ((sl.cfg.diInv >> k) & 1);
    uint8_t b = (uint8_t)(1u << k);
    if (((diRaw & b) != 0) != (v != 0)) { diRaw ^= b; diChangeMs[k] = ms; }
    if (((diStable ^ diRaw) & b) && (uint32_t)(ms - diChangeMs[k]) >= sl.cfg.filterMs) diStable ^= b;
  }
  sl.di = diStable;
}
// Analóg: 4 minta átlaga, S7-skála 0…27648 (0…5 V; a 10 bites ADC miatt kb. 27 lépés / LSB)
static uint8_t aiNext;
static void readAnalog() {
  if (!N_AI) return;
  uint8_t k = aiNext; aiNext = (uint8_t)((aiNext + 1) % N_AI);
  uint16_t s = 0;
  for (uint8_t i = 0; i < 4; i++) s += (uint16_t)analogRead(AI_PINS[k]);
  sl.ai[k] = (uint16_t)(((uint32_t)s * 27648UL + 2046UL) / 4092UL);   // s / 4 / 1023 × 27648, kerekítve
}
static void writeOutputs(uint8_t q) {
  for (uint8_t k = 0; k < N_DQ; k++) digitalWrite(DQ_PINS[k], (((q ^ sl.cfg.dqInv) >> k) & 1) ? HIGH : LOW);
}
// LED: folyamatos = adatcsere rendben; lassú villogás (1 Hz) = még nem jött írás a mastertől; gyors (5 Hz) = felügyelet lejárt
static void led(uint32_t ms) {
  bool on = sl.tripped ? (ms / 100) & 1 : !sl.written ? (ms / 500) & 1 : true;
  digitalWrite(PIN_LED, on ? HIGH : LOW);
}

static void startSerial() {
  uint32_t baud = (uint32_t)sl.cfg.baud100 * 100UL;
  BUS.end();
#if TIO_BUS_HW
  Serial.begin(baud, SERIAL_8N1);
#else
  bus.begin(baud);     // 8N1
#endif
  fr.begin(baud);
}
// egy kész keret feldolgozása; a válasz azon a porton megy vissza, ahonnan a kérés jött
static void serve(tio::Framer &f, Stream &port, bool onBus, uint32_t ms) {
  uint16_t n = f.ready(micros());
  if (!n) return;
  uint16_t k = f.bad() ? 0 : sl.handle(f.buf, n, resp, ms);
  f.reset();
  if (k) {
    if (onBus) digitalWrite(PIN_DE, HIGH);
    port.write(resp, k);
    port.flush();                            // hardveres portnál megvárja az utolsó bitet (a szoftveres eleve blokkol)
    if (onBus) {
      digitalWrite(PIN_DE, LOW);
      while (port.available() > 0) port.read();   // a saját adás visszhangja (ha a vevő nem tiltott)
    }
  }
  if (sl.cfgChanged) { saveCfg(sl.cfg); sl.cfgChanged = false; sl.fromEeprom = true; }
  if (sl.commChanged) { sl.commChanged = false; startSerial(); }
}

void setup() {
  MCUSR = 0; wdt_disable();
  for (uint8_t k = 0; k < N_DQ; k++) { pinMode(DQ_PINS[k], OUTPUT); digitalWrite(DQ_PINS[k], (TIO_DQ_INVERT >> k) & 1 ? HIGH : LOW); }
  for (uint8_t k = 0; k < N_DI; k++) pinMode(DI_PINS[k], INPUT_PULLUP);
  pinMode(PIN_DE, OUTPUT); digitalWrite(PIN_DE, LOW);    // vétel
  pinMode(PIN_LED, OUTPUT);
  tio::Config c;
  bool ee = loadCfg(c);
  if (!ee) c = factoryCfg();
  sl.begin(c, N_DI, N_DQ, N_AI, BOARD, ee);
  sl.maxBaud100 = MAX_BAUD100;
  writeOutputs(0);
  // kezdő bemeneti kép szűrés nélkül (ne induljon minden bemenet 0-ról)
  for (uint8_t k = 0; k < N_DI; k++) if ((digitalRead(DI_PINS[k]) == HIGH) ^ ((c.diInv >> k) & 1)) diRaw |= (uint8_t)(1u << k);
  diStable = diRaw; sl.di = diStable;
  for (uint8_t k = 0; k < N_AI; k++) readAnalog();
  startSerial();
#if !TIO_BUS_HW
  Serial.begin(USB_BAUD, SERIAL_8N1);
  frUsb.begin(USB_BAUD);
#endif
#if TIO_HW_WDT
  wdt_enable(WDTO_1S);
#endif
}

void loop() {
  uint32_t ms = millis();
#if TIO_HW_WDT
  wdt_reset();
#endif
  while (BUS.available() > 0) fr.feed((uint8_t)BUS.read(), micros());
  serve(fr, BUS, true, ms);
#if !TIO_BUS_HW
  while (Serial.available() > 0) frUsb.feed((uint8_t)Serial.read(), micros());
  serve(frUsb, Serial, false, ms);
#endif
  readInputs(ms);
  readAnalog();
  writeOutputs(sl.outputs(ms));
  led(ms);
}
