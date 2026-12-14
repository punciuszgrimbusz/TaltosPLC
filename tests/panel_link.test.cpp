// A PLC (Modbus master, tplc_modbus.h panel-tétel) és a HMI-panel (thp_slave.h) protokolljának próbája, hardver nélkül.
// Fordítás és futtatás:
//   g++ -O1 -std=c++17 -I firmware/TaltosPLC_Runtime -I firmware/TaltosHMI_Panel tests/panel_link.test.cpp -o tests/panel_link && tests/panel_link
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include "tplc_modbus.h"
#include "tplc_hmimap.h"
#include "thp_slave.h"

static int fails = 0;
#define CHECK(c, msg) do { if (!(c)) { printf("  HIBA: %s (%s:%d)\n", msg, __FILE__, __LINE__); fails++; } } while (0)

// PLC-memória (M és D terület)
static uint8_t M[1024], D[256];
struct Mem { uint8_t *area(uint8_t a, uint16_t &size) { if (a == 2) { size = sizeof M; return M; } if (a == 6) { size = sizeof D; return D; } size = 0; return nullptr; } };
static tnet::Tag tags[4];
static thm::Map mapv;
struct Io : tmb::HmiIO {
  bool on = true; uint16_t st = 1, bt = 0;
  bool ready() override { return on && mapv.n; }
  uint16_t nTags() override { return mapv.n; }
  uint16_t nRegs() override { return mapv.regs; }
  uint32_t sig() override { return mapv.sig; }
  void readVals(uint16_t rel, uint16_t cnt, uint8_t *out) override { Mem m; thm::readVals(mapv, m, rel, cnt, out); }
  uint8_t writeTag(uint16_t idx, const uint8_t *v, uint8_t n) override { Mem m; return thm::writeTagIdx(mapv, m, idx, v, n); }
  uint16_t plcState() override { return st; }
  uint16_t beat() override { return ++bt; }
};

// virtuális RS485-busz: a master adását a panel azonnal megkapja; a választ a következő poll-ban olvassa a master
static thp::Slave *panel;
static thp::Rtu rtu;
static uint32_t nowUs = 0;
static bool mute = false, notPanel = false;
struct Port {
  uint8_t q[600]; int qn = 0, qr = 0;
  int available() { return qn - qr; }
  int read() { return qr < qn ? q[qr++] : -1; }
  void write(const uint8_t *b, size_t n) {
    qn = qr = 0;
    if (mute) return;
    for (size_t i = 0; i < n; i++) rtu.feed(b[i], nowUs);
    uint8_t out[300];
    uint16_t r = rtu.poll(*panel, nowUs + 5000, nowUs / 1000, out);
    if (notPanel && r > 6 && out[1] == 3) out[3] ^= 0xFF;                       // más eszköz válaszol (rossz azonosító)
    if (notPanel && r > 6 && out[1] == 3) { uint16_t c = thp::crc16(out, r - 2); out[r - 2] = c & 0xFF; out[r - 1] = c >> 8; }
    for (uint16_t i = 0; i < r; i++) q[qn++] = out[i];
  }
};

static tmb::Master *mb;
static Port port;
static Io io;
static tmb::HmiIO *ios[1] = { &io };   // panelenként a saját változótábla (fw 0.4.3: 'HPT1')
static uint8_t nIos = 1;
static void run(uint32_t ms) {
  uint32_t end = nowUs + ms * 1000;
  while (nowUs < end) { mb->poll(port, nowUs, nowUs / 1000, nullptr, true, ios, nIos); nowUs += 500; }
}
static uint8_t status() { uint8_t I[64] = { 0 }; mb->apply(I, 64); return I[10]; }

int main() {
  // HMI-változók: 0 = M0.0 Bool (írható), 1 = MW2 Int (írható), 2 = MD4 Real (csak olvasható), 3 = DB-bájt (írható)
  tags[0] = { 2, 0, 1, 1, 0 };     // area, bit, size, flags, off
  tags[1] = { 2, 0xFF, 2, 1, 2 };
  tags[2] = { 2, 0xFF, 4, 0, 4 };
  tags[3] = { 6, 0xFF, 1, 1, 10 };
  mapv.build(tags, 4, 0xCAFEBABE);
  CHECK(mapv.regs == 5, "regiszterszám (1 + 1 + 2 + 1)");
  CHECK(mapv.tagAt(0) == 0 && mapv.tagAt(1) == 1 && mapv.tagAt(2) == 2 && mapv.tagAt(3) == 2 && mapv.tagAt(4) == 3 && mapv.tagAt(5) == -1, "tagAt");
  M[0] = 1; M[2] = 0x04; M[3] = 0xD2;                  // MW2 = 1234
  float f = 21.5f; uint32_t u; memcpy(&u, &f, 4); M[4] = u >> 24; M[5] = u >> 16; M[6] = u >> 8; M[7] = u;
  D[10] = 77;

  static thp::Slave pnl; panel = &pnl;
  pnl.init(4, 5, 0xCAFEBABE);
  rtu.addr = 5; rtu.setBaud(115200);
  // MBR1-tétel: slave 5, fc 80 (panel), állapotbájt IB10, frissítési idő 100 ms
  uint8_t tab[11] = { 5, 80, 0, 0, 0, 0, 0, 10, 0, 100, 0 };
  mb = (tmb::Master *)calloc(1, sizeof(tmb::Master));
  mb->init(tab, 1, 7, 0, 300);

  run(400);
  CHECK(status() == 0, "állapot rendben");
  CHECK(pnl.vals[0] == 1 && pnl.vals[1] == 1234 && pnl.vals[4] == 77, "értékek a panelen");
  float g; uint32_t v = (uint32_t)pnl.vals[2] << 16 | pnl.vals[3]; memcpy(&g, &v, 4);
  CHECK(fabsf(g - 21.5f) < 1e-6, "Real a panelen");
  CHECK(pnl.online(nowUs / 1000) && pnl.tableOk() && pnl.plcState() == 1, "a panel szerint él a kapcsolat, egyezik a tábla");
  CHECK(pnl.w[5] == 1000, "felügyeleti idő (3 × 100 ms, legalább 1 s)");

  // kezelő írása: MW2 := -5, utána M0.0 := 0 (nyomógomb elengedése)
  uint8_t w1[2] = { 0xFF, 0xFB }; pnl.push(1, 1, w1);
  uint8_t w0[2] = { 0, 0 }; pnl.push(0, 1, w0);
  run(400);
  CHECK(M[2] == 0xFF && M[3] == 0xFB, "írás a PLC-be (Int)");
  CHECK((M[0] & 1) == 0, "írás a PLC-be (Bool)");
  CHECK(pnl.pending() == 0 && pnl.lastRes == 0, "a parancsok nyugtázva");
  CHECK(pnl.vals[1] == 0xFFFB, "a visszaolvasott érték a panelen");

  // tiltott írás: csak olvasható változó → 02-es kód, a memória nem változik
  uint8_t w2[4] = { 0, 0, 0, 0 }; pnl.push(2, 2, w2);
  run(300);
  CHECK(pnl.pending() == 0 && pnl.lastRes == 2 && M[4] == (u >> 24), "csak olvasható változó: elutasítva");
  // hibás regiszterszám
  pnl.push(1, 2, w2); run(300);
  CHECK(pnl.lastRes == 3, "rossz regiszterszám: elutasítva");
  // bájt 255 fölött
  uint8_t w3[2] = { 1, 0 }; pnl.push(3, 1, w3); run(300);
  CHECK(pnl.lastRes == 3 && D[10] == 77, "bájt túl nagy értékkel: elutasítva");

  // felügyelet: néma panel – a felügyeleti időn belül még rendben, utána időtúllépés
  mute = true;
  run(500);
  CHECK(status() == 0, "felügyeleti időn belül még rendben");
  run(1200);
  CHECK(status() == 1, "felügyeleti idő után: nem válaszol");
  CHECK(!pnl.online(nowUs / 1000), "a panel is kiesettnek látja a PLC-t");
  mute = false;
  run(6000);
  CHECK(status() == 0, "újra rendben");

  // eltérő HMI-terv: nincs írás, nincs érték, állapot 3
  pnl.init(4, 5, 0x12345678);
  uint8_t w4[2] = { 0, 1 }; pnl.push(0, 1, w4);
  M[0] = 0;
  run(400);
  CHECK(status() == 3, "eltérő tábla: állapot 3");
  CHECK((M[0] & 1) == 0 && pnl.pending() == 1, "eltérő táblánál a parancs nem fut le");
  CHECK(pnl.vals[1] == 0 && !pnl.tableOk(), "eltérő táblánál nincs érték, a panel tudja");

  // nem panel válaszol
  pnl.init(4, 5, 0xCAFEBABE);
  notPanel = true; run(6000);
  CHECK(status() == 4, "nem HMI-panel: állapot 4");
  notPanel = false;

  // a panel-tételhez nincs változótábla (pl. régi programkép): eltérő konfiguráció, nincs írás
  pnl.init(4, 5, 0xCAFEBABE); nIos = 0;
  uint8_t w5[2] = { 0, 1 }; pnl.push(0, 1, w5); M[0] = 0;
  run(6000);
  CHECK(status() == 3 && (M[0] & 1) == 0, "változótábla nélkül: állapot 3, nincs írás");
  nIos = 1;

  // TCP keretezés (a panel szerver-oldala)
  thp::Tcp tcp; uint8_t req[12] = { 0, 7, 0, 0, 0, 6, 1, 3, 0, 0, 0, 2 }, out[300]; int r = 0;
  for (int i = 0; i < 12; i++) r = tcp.feed(req[i], pnl, 0, out);
  CHECK(r == 13 && out[1] == 7 && out[7] == 3 && out[8] == 4 && out[9] == 0x54 && out[10] == 0x48, "Modbus TCP: azonosító olvasása");
  uint8_t bad[8] = { 0, 1, 0, 5, 0, 6, 1, 3 }; r = 0; tcp.reset();
  for (int i = 0; i < 8 && r == 0; i++) r = tcp.feed(bad[i], pnl, 0, out);
  CHECK(r == -1, "Modbus TCP: hibás protokoll-azonosító");
  // tiltott írás a panel azonosító regiszterébe
  uint8_t pdu[5] = { 6, 0, 0, 0, 1 }; r = pnl.process(pdu, 5, out, 0);
  CHECK(r == 2 && out[0] == 0x86 && out[1] == 2, "a panel 0. regisztere nem írható");

  if (fails) { printf("panel_link: %d HIBA\n", fails); return 1; }
  printf("panel_link: rendben (PLC master ↔ HMI-panel slave: értékek, írások, felügyelet, eltérő terv, TCP-keret)\n");
  return 0;
}
