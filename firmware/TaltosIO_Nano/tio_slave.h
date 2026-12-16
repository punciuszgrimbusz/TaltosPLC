// Táltos IO-N – Modbus RTU slave protokollmag (Arduino Nano / Uno távoli I/O, TáltosBus)
// Hardver nélküli: keret-feldolgozás, CRC, regisztertérkép, felügyeleti idő. A lábakat és a soros portot a
// TaltosIO_Nano.ino kezeli; ez a fájl PC-n is fordul (tests/tio_slave.test.cpp – a PLC tmb::Master-ével együtt).
//
// A PROFIBUS DP távoli I/O-állomás (pl. egy decentrális periféria) mintájára:
//  - a PLC (master) ciklikusan olvassa a bemeneteket és írja a kimeneteket;
//  - felügyeleti idő (watchdog): ha a master ennyi ideig nem ír kimenetet (kiesett a busz, a PLC STOP-ban van,
//    elszakadt a vezeték), a modul a kimeneteket biztonságos állapotba (0) kapcsolja – mint a DP-slave a
//    „helyettesítő érték 0”-val. Új írás után a kimenetek újra a parancsot követik.
//
// Regisztertérkép (protokollcím, 0-tól):
//  Bemeneti regiszterek (04):
//    0  DI, S7-bájtsorrend: a magas bájt bitjei DI0..DI7 (a PLC-ben %IWn → %In.0 = DI0 … %In.7 = DI7)
//    1  AI0  0…27648 (0…Uref), túlvezérlés nincs (10 bites ADC)
//    2  AI1
//    3  modulállapot: bit0 = a felügyeleti idő lejárt (kimenetek 0), bit1 = indulás óta még nem jött kimeneti írás,
//       bit2 = a beállítás az EEPROM-ból jön (Modbuson átírták)
//    4  DI, Modbus-bitsorrend (bit k = DIk) – idegen masterekhez (SCADA, Home Assistant)
//    5  a kimenetek tényleges állapota, Modbus-bitsorrend (bit k = DQk)
//    8  azonosító 'TI' (0x5449)    9 firmware-verzió (0x0102 = 1.2)    10 lap: 1 = Nano, 2 = Uno
//    11 DI-k száma << 8 | DQ-k száma    12 AI-k száma
//    16 jó keretek, 17 CRC-hibás keretek, 18 kivételek, 19 felügyeleti kioldások (mind 16 bites, körbeforduló)
//  Tartóregiszterek (03 olvasás, 06/16 írás):
//    0  DQ, S7-bájtsorrend: a magas bájt bitjei DQ0..DQ7 (a PLC-ben %QWn → %Qn.0 = DQ0 …)
//    1  DQ, Modbus-bitsorrend (bit k = DQk)
//    0x0101 slave-cím (1…247)   0x0102 sebesség / 100 (96 = 9600, 192 = 19200 … 1152 = 115200)
//    0x0103 felügyeleti idő ms (0 = ki, 100…60000)   0x0104 DI-invertálás maszkja (bit k = DIk)
//    0x0105 DI-szűrés ms (0…50)   0x0106 DQ-invertálás maszkja (aktív alacsony relémodulhoz)
//    A 0x0101–0x0106 írása az EEPROM-ba ment; a cím és a sebesség a válasz elküldése után lép életbe.
//  Tekercsek (01 olvasás, 05/15 írás): 0..nDQ-1 = DQ;  diszkrét bemenetek (02): 0..nDI-1 = DI.
//  Üzenetszórás (slave 0): csak írás, válasz nélkül. Szervizcím (248): mindig válaszol – USB-n a Studio beállítójához.
#pragma once
#include <stdint.h>
#include <string.h>

namespace tio {

static const uint16_t ID = 0x5449, FW = 0x0102;   // 1.2: a busz szoftveres soros porton (D11/D12), az USB szabad
// szervizcím (1.1-től): erre a modul a saját címétől függetlenül válaszol – a Studio ezen éri el USB-n (pont–pont kapcsolat).
// A PLC a buszon 1…247-et használ, így a buszon soha nem kérdezi.
static const uint8_t SERVICE_ADDR = 248;
static const uint8_t EX_FUNC = 1, EX_ADDR = 2, EX_VALUE = 3;
static const uint16_t BAUDS100[8] = { 12, 24, 48, 96, 192, 384, 576, 1152 };   // a 0x0102 regiszter értékei

inline uint16_t crc16(const uint8_t *d, uint16_t n) {
  uint16_t c = 0xFFFF;
  for (uint16_t i = 0; i < n; i++) {
    c ^= d[i];
    for (uint8_t k = 0; k < 8; k++) c = (c & 1) ? (uint16_t)((c >> 1) ^ 0xA001) : (uint16_t)(c >> 1);
  }
  return c;
}
inline bool validBaud100(uint16_t v) { for (uint8_t i = 0; i < 8; i++) if (BAUDS100[i] == v) return true; return false; }

// Az EEPROM-ban is tárolt beállítás
struct Config {
  uint8_t slave;       // 1…247
  uint16_t baud100;    // sebesség / 100
  uint16_t wdMs;       // felügyeleti idő, 0 = ki
  uint8_t diInv;       // DI-invertálás (bit k = DIk)
  uint8_t filterMs;    // DI-szűrés
  uint8_t dqInv;       // DQ-invertálás
};

// 8 bites bitsor ↔ S7-bájtsorrendű regiszter (a magas bájt = az első I/Q-bájt)
inline uint16_t toS7(uint8_t bits) { return (uint16_t)bits << 8; }
inline uint8_t fromS7(uint16_t reg) { return (uint8_t)(reg >> 8); }

struct Slave {
  Config cfg;
  uint8_t nDi, nDq, nAi, board;
  uint8_t di;             // a szűrt bemenetek (bit k = DIk, már invertálva) – az .ino frissíti
  uint16_t ai[2];         // 0…27648 – az .ino frissíti
  uint8_t dq;             // a master parancsa (bit k = DQk)
  bool written, tripped, fromEeprom;
  uint32_t lastWriteMs;
  uint16_t cOk, cCrc, cExc, cTrip;
  bool cfgChanged;        // az EEPROM-ba mentendő (az .ino menti)
  bool commChanged;       // cím/sebesség változott: a válasz után kell átállni
  uint32_t nowMs;
  uint16_t maxBaud100;          // a legnagyobb megengedett sebesség / 100 (szoftveres soros portnál 384 = 38400)

  void begin(const Config &c, uint8_t ndi, uint8_t ndq, uint8_t nai, uint8_t brd, bool eeprom) {
    memset(this, 0, sizeof(*this));
    cfg = c; nDi = ndi; nDq = ndq; nAi = nai; board = brd; fromEeprom = eeprom;
    maxBaud100 = 1152;
  }
  uint8_t dqMask() const { return (uint8_t)(nDq >= 8 ? 0xFF : (1u << nDq) - 1); }
  uint8_t diMask() const { return (uint8_t)(nDi >= 8 ? 0xFF : (1u << nDi) - 1); }

  // Felügyelet: a loop minden körében. Visszaadja a kimenetek tényleges állapotát (bit k = DQk, invertálás nélkül).
  uint8_t outputs(uint32_t ms) {
    nowMs = ms;
    if (written && !tripped && cfg.wdMs && (uint32_t)(ms - lastWriteMs) > cfg.wdMs) { tripped = true; dq = 0; cTrip++; }
    return tripped ? 0 : (uint8_t)(dq & dqMask());
  }
  uint16_t status() const { return (uint16_t)((tripped ? 1 : 0) | (written ? 0 : 2) | (fromEeprom ? 4 : 0)); }

  void setDq(uint8_t v, uint32_t ms) { dq = (uint8_t)(v & dqMask()); written = true; tripped = false; lastWriteMs = ms; }

  bool readInput(uint16_t a, uint16_t &v) const {
    switch (a) {
      case 0: v = toS7(di); return true;
      case 1: v = nAi > 0 ? ai[0] : 0; return true;
      case 2: v = nAi > 1 ? ai[1] : 0; return true;
      case 3: v = status(); return true;
      case 4: v = di; return true;
      case 5: v = tripped ? 0 : (uint16_t)(dq & dqMask()); return true;
      case 6: case 7: case 13: case 14: case 15: v = 0; return true;
      case 8: v = ID; return true;
      case 9: v = FW; return true;
      case 10: v = board; return true;
      case 11: v = (uint16_t)(nDi << 8 | nDq); return true;
      case 12: v = nAi; return true;
      case 16: v = cOk; return true;
      case 17: v = cCrc; return true;
      case 18: v = cExc; return true;
      case 19: v = cTrip; return true;
    }
    return false;
  }
  bool readHolding(uint16_t a, uint16_t &v) const {
    switch (a) {
      case 0: v = toS7(dq); return true;
      case 1: v = dq; return true;
      case 0x0101: v = cfg.slave; return true;
      case 0x0102: v = cfg.baud100; return true;
      case 0x0103: v = cfg.wdMs; return true;
      case 0x0104: v = cfg.diInv; return true;
      case 0x0105: v = cfg.filterMs; return true;
      case 0x0106: v = cfg.dqInv; return true;
    }
    return false;
  }
  // 0 vagy kivételkód; check = csak ellenőrzés (a 16-os írás előbb mindent ellenőriz, utána ír)
  uint8_t writeHolding(uint16_t a, uint16_t v, bool check) {
    switch (a) {
      case 0: if (check) return (v & 0xFF) ? EX_VALUE : 0; setDq(fromS7(v), nowMs); return 0;
      case 1: if (check) return v > 0xFF ? EX_VALUE : 0; setDq((uint8_t)v, nowMs); return 0;
      case 0x0101: if (v < 1 || v > 247) return EX_VALUE; if (!check && v != cfg.slave) { cfg.slave = (uint8_t)v; cfgChanged = commChanged = true; } return 0;
      case 0x0102: if (!validBaud100(v) || v > maxBaud100) return EX_VALUE; if (!check && v != cfg.baud100) { cfg.baud100 = v; cfgChanged = commChanged = true; } return 0;
      case 0x0103: if (v != 0 && (v < 100 || v > 60000)) return EX_VALUE; if (!check) { cfg.wdMs = v; cfgChanged = true; } return 0;
      case 0x0104: if (v > 0xFF) return EX_VALUE; if (!check) { cfg.diInv = (uint8_t)v; cfgChanged = true; } return 0;
      case 0x0105: if (v > 50) return EX_VALUE; if (!check) { cfg.filterMs = (uint8_t)v; cfgChanged = true; } return 0;
      case 0x0106: if (v > 0xFF) return EX_VALUE; if (!check) { cfg.dqInv = (uint8_t)v; cfgChanged = true; } return 0;
    }
    return EX_ADDR;
  }

  // Egy teljes keret (CRC-vel) feldolgozása. Visszaadja a válasz hosszát (0 = nincs válasz: nem nekünk szól,
  // üzenetszórás, vagy hibás CRC – ilyenkor a Modbus szerint hallgatni kell).
  uint16_t handle(const uint8_t *q, uint16_t n, uint8_t *r, uint32_t ms) {
    nowMs = ms;
    if (n < 4) return 0;
    if (q[0] != cfg.slave && q[0] != 0 && q[0] != SERVICE_ADDR) return 0;
    uint16_t c = crc16(q, (uint16_t)(n - 2));
    if (q[n - 2] != (c & 0xFF) || q[n - 1] != (c >> 8)) { cCrc++; return 0; }
    const bool bcast = q[0] == 0;
    const uint8_t fc = q[1];
    auto W = [&](uint16_t k) { return (uint16_t)(q[k] << 8 | q[k + 1]); };
    uint16_t k = 0;
    uint8_t ex = 0;
    const uint8_t me = q[0] == SERVICE_ADDR ? SERVICE_ADDR : cfg.slave;   // a válasz azon a címen, amin kérdeztek
    r[k++] = me; r[k++] = fc;
    if (bcast && (fc == 1 || fc == 2 || fc == 3 || fc == 4)) return 0;   // üzenetszórásra olvasás nincs
    switch (fc) {
      case 1: case 2: {                                                  // tekercsek / diszkrét bemenetek
        if (n != 8) { ex = EX_VALUE; break; }
        uint16_t a = W(2), cnt = W(4), lim = fc == 1 ? nDq : nDi;
        if (cnt < 1 || cnt > 2000) { ex = EX_VALUE; break; }
        if ((uint32_t)a + cnt > lim) { ex = EX_ADDR; break; }
        uint8_t bits = fc == 1 ? (uint8_t)(tripped ? 0 : dq) : di;
        r[k++] = (uint8_t)((cnt + 7) / 8);
        r[k++] = (uint8_t)(bits >> a) & (uint8_t)((1u << cnt) - 1);
        break;
      }
      case 3: case 4: {
        if (n != 8) { ex = EX_VALUE; break; }
        uint16_t a = W(2), cnt = W(4);
        if (cnt < 1 || cnt > 32) { ex = EX_VALUE; break; }
        r[k++] = (uint8_t)(cnt * 2);
        for (uint16_t i = 0; i < cnt; i++) {
          uint16_t v = 0;
          if (!(fc == 4 ? readInput((uint16_t)(a + i), v) : readHolding((uint16_t)(a + i), v))) { ex = EX_ADDR; break; }
          r[k++] = (uint8_t)(v >> 8); r[k++] = (uint8_t)v;
        }
        break;
      }
      case 5: {
        if (n != 8) { ex = EX_VALUE; break; }
        uint16_t a = W(2), v = W(4);
        if (a >= nDq) { ex = EX_ADDR; break; }
        if (v != 0xFF00 && v != 0) { ex = EX_VALUE; break; }
        setDq(v ? (uint8_t)(dq | (1u << a)) : (uint8_t)(dq & ~(1u << a)), ms);
        memcpy(r, q, 6); k = 6;
        break;
      }
      case 6: {
        if (n != 8) { ex = EX_VALUE; break; }
        ex = writeHolding(W(2), W(4), true);
        if (!ex) ex = writeHolding(W(2), W(4), false);
        if (!ex) { memcpy(r, q, 6); k = 6; }
        break;
      }
      case 15: {
        if (n < 10 || n != (uint16_t)(9 + q[6])) { ex = EX_VALUE; break; }
        uint16_t a = W(2), cnt = W(4);
        if (cnt < 1 || q[6] != (cnt + 7) / 8) { ex = EX_VALUE; break; }
        if ((uint32_t)a + cnt > nDq) { ex = EX_ADDR; break; }
        uint8_t m = (uint8_t)(((1u << cnt) - 1) << a), v = (uint8_t)(q[7] << a);
        setDq((uint8_t)((dq & ~m) | (v & m)), ms);
        memcpy(r, q, 6); k = 6;
        break;
      }
      case 16: {
        if (n < 11 || n != (uint16_t)(9 + q[6])) { ex = EX_VALUE; break; }
        uint16_t a = W(2), cnt = W(4);
        if (cnt < 1 || cnt > 32 || q[6] != cnt * 2) { ex = EX_VALUE; break; }
        for (uint16_t i = 0; i < cnt && !ex; i++) ex = writeHolding((uint16_t)(a + i), W((uint16_t)(7 + i * 2)), true);
        for (uint16_t i = 0; i < cnt && !ex; i++) writeHolding((uint16_t)(a + i), W((uint16_t)(7 + i * 2)), false);
        if (!ex) { memcpy(r, q, 6); k = 6; }
        break;
      }
      default: ex = EX_FUNC;
    }
    if (ex) { cExc++; k = 0; r[k++] = me; r[k++] = (uint8_t)(fc | 0x80); r[k++] = ex; }
    else cOk++;
    if (bcast) return 0;
    uint16_t cc = crc16(r, k); r[k++] = (uint8_t)cc; r[k++] = (uint8_t)(cc >> 8);
    return k;
  }
};

// Keretbontás csend alapján (Modbus RTU: a keretek között legalább 3,5 karakternyi szünet; 19200 baud fölött 1,75 ms)
struct Framer {
  uint8_t buf[64];
  uint16_t n;
  bool overflow;
  uint32_t lastUs, gapUs;
  void begin(uint32_t baud) {
    n = 0; overflow = false; lastUs = 0;
    uint32_t charUs = 11000000UL / baud;                 // 11 bit/karakter (8N1 + tartalék)
    gapUs = baud > 19200 ? 1750 : (charUs * 7 + 1) / 2;
  }
  void feed(uint8_t b, uint32_t us) {
    if (n < sizeof buf) buf[n++] = b; else overflow = true;
    lastUs = us;
  }
  // kész keret hossza (0 = nincs); utána reset()
  uint16_t ready(uint32_t us) const { return n && (uint32_t)(us - lastUs) >= gapUs ? n : 0; }
  bool bad() const { return overflow; }
  void reset() { n = 0; overflow = false; }
};

}  // namespace tio
