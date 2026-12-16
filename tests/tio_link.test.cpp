// Táltos IO-N (Arduino Nano/Uno távoli I/O, firmware/TaltosIO_Nano/tio_slave.h) protokolljának próbája, hardver nélkül:
// a slave önmagában (minden funkciókód, kivételek, felügyeleti idő, beállítások) és a PLC Modbus mesterével
// (tplc_modbus.h tmb::Master) összekötve, a Studio által a leíróból készített tételekkel.
// Fordítás és futtatás:
//   g++ -O1 -std=c++17 -Wall -I firmware/TaltosPLC_Runtime -I firmware/TaltosIO_Nano tests/tio_link.test.cpp -o tests/tio_link && tests/tio_link
#include <stdio.h>
#include <vector>
#include "tplc_modbus.h"
#include "tio_slave.h"

static int fails = 0;
#define CHECK(c, msg) do { if (!(c)) { printf("  HIBA: %s (%s:%d)\n", msg, __FILE__, __LINE__); fails++; } } while (0)

static std::vector<uint8_t> frame(std::vector<uint8_t> b) {
  uint16_t c = tio::crc16(b.data(), (uint16_t)b.size()); b.push_back((uint8_t)c); b.push_back((uint8_t)(c >> 8)); return b;
}
static tio::Config defCfg() { tio::Config c; c.slave = 1; c.baud100 = 96; c.wdMs = 1000; c.diInv = 0xFF; c.filterMs = 5; c.dqInv = 0; return c; }
static uint8_t R[80];
static uint16_t ask(tio::Slave &s, std::vector<uint8_t> q, uint32_t ms = 0) { auto f = frame(q); return s.handle(f.data(), (uint16_t)f.size(), R, ms); }
static uint16_t W16(int k) { return (uint16_t)(R[k] << 8 | R[k + 1]); }

static void unit() {
  printf("Slave önmagában\n");
  tio::Slave s; s.begin(defCfg(), 8, 8, 2, 1, false);
  s.di = 0x05; s.ai[0] = 27648; s.ai[1] = 1234;
  uint16_t n = ask(s, { 1, 4, 0, 0, 0, 4 });
  CHECK(n == 5 + 8 && R[2] == 8, "04: 4 regiszter");
  CHECK(W16(3) == 0x0500, "IR0: DI S7-bájtsorrendben (magas bájt = %In)");
  CHECK(W16(5) == 27648 && W16(7) == 1234, "IR1/IR2: analóg");
  CHECK(W16(9) == 2, "IR3: még nem jött írás");
  { uint16_t c = tio::crc16(R, n - 2); CHECK(R[n - 2] == (c & 0xFF) && R[n - 1] == (c >> 8), "a válasz CRC-je"); }
  n = ask(s, { 1, 4, 0, 8, 0, 5 });
  CHECK(n == 15 && W16(3) == 0x5449 && W16(5) == tio::FW && W16(7) == 1 && W16(9) == 0x0808 && W16(11) == 2, "azonosító, verzió, lap, I/O-szám");
  n = ask(s, { 1, 4, 0, 0, 0, 33 }); CHECK(n == 5 && R[1] == 0x84 && R[2] == 3, "túl sok regiszter: kivétel 3");
  n = ask(s, { 1, 4, 0, 30, 0, 1 }); CHECK(n == 5 && R[1] == 0x84 && R[2] == 2, "ismeretlen cím: kivétel 2");
  n = ask(s, { 1, 7, 0, 0, 0, 1 }); CHECK(n == 5 && R[1] == 0x87 && R[2] == 1, "ismeretlen funkció: kivétel 1");
  n = ask(s, { 2, 4, 0, 0, 0, 1 }); CHECK(n == 0, "más slave-nek szól: csend");
  { auto f = frame({ 1, 4, 0, 0, 0, 1 }); f[3] ^= 1; n = s.handle(f.data(), (uint16_t)f.size(), R, 0); CHECK(n == 0 && s.cCrc == 1, "hibás CRC: csend, számolva"); }
  // 06 DQ (S7-sorrend), visszaolvasás, felügyelet
  n = ask(s, { 1, 6, 0, 0, 0x81, 0 }, 100); CHECK(n == 8 && R[1] == 6, "06: visszhang-válasz");
  CHECK(s.outputs(150) == 0x81, "DQ0 és DQ7 be");
  n = ask(s, { 1, 6, 0, 0, 0x81, 1 }, 100); CHECK(n == 5 && R[2] == 3, "S7-sorrendű DQ-regiszter alsó bájtja nem lehet 1");
  n = ask(s, { 1, 3, 0, 0, 0, 2 }); CHECK(W16(3) == 0x8100 && W16(5) == 0x81, "HR0/HR1 visszaolvasás");
  CHECK(s.outputs(1100) == 0x81, "a felügyeleti időn belül marad");
  CHECK(s.outputs(1101 + 1) == 0 && s.tripped && s.cTrip == 1, "felügyeleti idő lejárt → kimenetek 0");
  n = ask(s, { 1, 4, 0, 3, 0, 1 }); CHECK(W16(3) == 1, "IR3 bit0: kioldott");
  ask(s, { 1, 6, 0, 1, 0, 0x02 }, 2000); CHECK(s.outputs(2001) == 0x02 && !s.tripped, "új írás (HR1, Modbus-sorrend) → újra követi");
  // tekercsek és diszkrét bemenetek
  n = ask(s, { 1, 5, 0, 3, 0xFF, 0 }, 2000); CHECK(n == 8 && s.outputs(2001) == 0x0A, "05: DQ3 be");
  n = ask(s, { 1, 5, 0, 8, 0xFF, 0 }); CHECK(R[1] == 0x85 && R[2] == 2, "05: nincs DQ8");
  n = ask(s, { 1, 5, 0, 1, 0x12, 0 }); CHECK(R[1] == 0x85 && R[2] == 3, "05: csak FF00 / 0000");
  n = ask(s, { 1, 15, 0, 4, 0, 4, 1, 0x0F }, 2000); CHECK(n == 8 && s.outputs(2001) == 0xFA, "15: DQ4..7 be");
  n = ask(s, { 1, 1, 0, 0, 0, 8 }); CHECK(n == 6 && R[2] == 1 && R[3] == 0xFA, "01: tekercsek");
  n = ask(s, { 1, 2, 0, 1, 0, 3 }); CHECK(n == 6 && R[3] == 0x02, "02: DI1..3 (DI0 és DI2 be → bit1 = DI2)");
  n = ask(s, { 1, 2, 0, 6, 0, 3 }); CHECK(R[1] == 0x82 && R[2] == 2, "02: túl a DI-kon");
  // 16: több regiszter, előbb mindent ellenőriz
  n = ask(s, { 1, 16, 0x01, 0x03, 0, 2, 4, 0x07, 0xD0, 0x01, 0x00 }); CHECK(R[1] == 0x90 && R[2] == 3 && s.cfg.wdMs == 1000, "16: hibás második érték → semmi sem íródik");
  n = ask(s, { 1, 16, 0x01, 0x03, 0, 2, 4, 0x07, 0xD0, 0x00, 0x0F }); CHECK(n == 8 && s.cfg.wdMs == 2000 && s.cfg.diInv == 0x0F && s.cfgChanged && !s.commChanged, "16: felügyeleti idő + DI-invertálás");
  s.cfgChanged = false;
  n = ask(s, { 1, 6, 0x01, 0x02, 0, 192 }); CHECK(n == 8 && s.cfg.baud100 == 192 && s.commChanged, "sebesség 19200 (a válasz még a régi sebességgel megy)");
  n = ask(s, { 1, 6, 0x01, 0x02, 0, 100 }); CHECK(R[1] == 0x86 && R[2] == 3, "érvénytelen sebesség");
  { tio::Slave sw; sw.begin(defCfg(), 8, 6, 2, 1, false); sw.maxBaud100 = 384;   // 1.2: szoftveres soros port a buszon
    n = ask(sw, { 1, 6, 0x01, 0x02, 0x01, 0x80 }); CHECK(n == 8 && sw.cfg.baud100 == 384, "szoftveres port: 38400 még mehet");
    n = ask(sw, { 1, 6, 0x01, 0x02, 0x02, 0x40 }); CHECK(R[1] == 0x86 && R[2] == 3 && sw.cfg.baud100 == 384, "szoftveres port: 57600 elutasítva"); }
  n = ask(s, { 1, 6, 0x01, 0x01, 0, 5 }); CHECK(n == 8 && R[0] == 1 && s.cfg.slave == 5, "új slave-cím (a válasz még a régiről)");
  n = ask(s, { 1, 4, 0, 0, 0, 1 }); CHECK(n == 0, "a régi címen már nem válaszol");
  n = ask(s, { 5, 4, 0, 0, 0, 1 }); CHECK(n == 7 && R[0] == 5, "az új címen igen");
  n = ask(s, { 248, 4, 0, 8, 0, 1 }); CHECK(n == 7 && R[0] == 248 && W16(3) == 0x5449, "szervizcím (248): a saját címtől függetlenül válaszol");
  n = ask(s, { 248, 7, 0, 0, 0, 1 }); CHECK(n == 5 && R[0] == 248 && R[1] == 0x87, "szervizcím: a kivétel is a 248-as címről");
  n = ask(s, { 0, 6, 0, 1, 0, 0 }, 3000); CHECK(n == 0 && s.outputs(3001) == 0, "üzenetszórás: ír, nem válaszol");
  n = ask(s, { 0, 4, 0, 0, 0, 1 }); CHECK(n == 0, "üzenetszórásra olvasás nincs");
  // Uno: 6 kimenet
  tio::Slave u; u.begin(defCfg(), 8, 6, 2, 2, false);
  ask(u, { 1, 6, 0, 0, 0xFF, 0 }, 10); CHECK(u.outputs(11) == 0x3F, "Uno: csak DQ0..5");
  n = ask(u, { 1, 5, 0, 6, 0xFF, 0 }); CHECK(R[1] == 0x85, "Uno: nincs DQ6");
  // keretbontás
  tio::Framer f; f.begin(9600);
  CHECK(f.gapUs >= 3900 && f.gapUs <= 4100, "9600 baud: kb. 3,5 karakter csend");
  f.feed(1, 1000); f.feed(2, 2000); CHECK(!f.ready(4000) && f.ready(2000 + f.gapUs) == 2, "a keret a csend után kész");
  f.begin(115200); CHECK(f.gapUs == 1750, "19200 fölött 1,75 ms");
}

// ---- a PLC mesterével összekötve -------------------------------------------------------------------------------------
static tio::Slave *dev;
static tio::Framer fr;
static uint32_t nowUs = 0;
static bool mute = false;
struct Port {
  uint8_t q[300]; int qn = 0, qr = 0;
  int available() { return qn - qr; }
  int read() { return qr < qn ? q[qr++] : -1; }
  void write(const uint8_t *b, size_t n) {
    qn = qr = 0;
    if (mute) return;
    for (size_t i = 0; i < n; i++) fr.feed(b[i], nowUs);
    uint16_t len = fr.ready(nowUs + fr.gapUs);
    uint8_t out[80];
    uint16_t r = len ? dev->handle(fr.buf, len, out, nowUs / 1000) : 0;
    fr.reset();
    for (uint16_t i = 0; i < r; i++) q[qn++] = out[i];
  }
};

static void link() {
  printf("PLC (tmb::Master) ↔ Táltos IO-N\n");
  tio::Slave s; s.begin(defCfg(), 8, 8, 2, 1, false); dev = &s; fr.begin(9600);
  // a Studio leírójából: olvasás fc 4, reg 0, 4 regiszter → %IW20..27, állapot %IB40; írás fc 6, reg 0 ← %QW10, állapot %IB41
  // tétel: slave fc reg(lo hi) qty off(lo hi) st(lo hi) per(lo hi)
  uint8_t tab[22] = { 1, 4, 0, 0, 4, 20, 0, 40, 0, 100, 0,   1, 6, 0, 0, 1, 10, 0, 41, 0, 100, 0 };
  static tmb::Master mb; mb.init(tab, 2, 3, 0, 100);
  Port port; uint8_t Q[64] = { 0 }, I[64] = { 0 };
  auto run = [&](uint32_t ms, bool runMode = true) {
    uint32_t end = nowUs + ms * 1000;
    while (nowUs < end) { mb.poll(port, nowUs, nowUs / 1000, Q, runMode); s.outputs(nowUs / 1000); nowUs += 500; }
    mb.apply(I, sizeof I);
  };
  s.di = 0x81; s.ai[0] = 13824;
  Q[10] = 0x05;   // %Q10.0 és %Q10.2
  run(300);
  CHECK(I[40] == 0 && I[41] == 0, "mindkét tétel rendben");
  CHECK(I[20] == 0x81 && I[21] == 0, "%IB20 = DI0..7 (%I20.0 = DI0, %I20.7 = DI7)");
  CHECK((I[22] << 8 | I[23]) == 13824, "%IW22 = AI0");
  CHECK(s.outputs(nowUs / 1000) == 0x05, "%Q10.0 → DQ0, %Q10.2 → DQ2");
  Q[10] = 0x80; run(50); CHECK(s.outputs(nowUs / 1000) == 0x80, "változáskor azonnal ír");
  // PLC STOP: a master nem ír → a felügyeleti idő után a kimenetek 0-ra mennek (a bemenetek tovább jönnek)
  s.di = 0x02; run(1500, false);
  CHECK(s.tripped && s.outputs(nowUs / 1000) == 0, "PLC STOP → felügyeleti idő után kimenetek 0");
  CHECK(I[20] == 0x02 && I[40] == 0, "STOP-ban is olvas");
  CHECK((I[26] << 8 | I[27]) & 1, "a modulállapot (%IW26) bit0 jelzi a kioldást");
  run(300); CHECK(!s.tripped && s.outputs(nowUs / 1000) == 0x80, "RUN → újra követi a parancsot");
  // busz megszakad: a PLC időtúllépést lát, a modul a felügyeleti idő után lekapcsol
  mute = true; run(1500);
  CHECK(I[40] == tmb::ST_TIMEOUT && I[41] == tmb::ST_TIMEOUT, "PLC: nem válaszol (állapot 1)");
  CHECK(s.tripped && s.outputs(nowUs / 1000) == 0, "modul: kimenetek 0");
  mute = false; run(6000); CHECK(I[40] == 0 && s.outputs(nowUs / 1000) == 0x80, "visszatér a kapcsolat");
}

int main() {
  unit();
  link();
  if (fails) { printf("%d HIBA\n", fails); return 1; }
  printf("Táltos IO-N: minden rendben\n");
  return 0;
}
