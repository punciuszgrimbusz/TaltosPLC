// Modbus RTU emuláció a PC-s firmware-teszthez: XY-MD02-szerű hőmérséklet/pára érzékelők az RS485-buszon.
// TPLC_MB_SIM="cím:hőm,pára;cím:hőm,pára" (pl. "1:23.5,45.2;2:-20.5,80") – 04-es funkció: 1 = hőmérséklet ×10 (előjeles),
//   2 = páratartalom ×10; 03-as funkció: 0x0101 = slave-cím, 0x0102 = baud; 06/16: tartóregiszterek írása (0x0101 új cím).
//   Más regiszter → 02-es kivétel. Nem létező cím → nincs válasz (időtúllépés).
// TPLC_MB_ECHO=1: a saját adás is visszajön (a MAX485 vevője végig engedélyezett, RE → GND).
// TPLC_PANEL_SIM="cím:változók:regiszterek:aláírás(hex)" – Táltos HMI-panel (thp_slave.h) a buszon, slave-ként (fw 0.4.2).
// TPLC_PANEL_CMD="index:regiszterszám:hex" – a panel indításkor ezt az írást teszi a sorba (mintha a kezelő nyomta volna).
// TPLC_PANEL_LOOP="forrásreg:db:célindex" – amint a PLC értéket írt a panelre (≠ 0), a panel visszaírja a célváltozóba
//   (így a teszt a PLC → panel és a panel → PLC irányt is látja a PLC memóriájában).
// TPLC_MBS_PEER="cím" – egy másik Táltos PLC (TáltosBus-eszköz, tmb::Server, fw 0.5.0) a buszon: 0..3 regiszter = M0..7
//   (kiadott terület), 4..7 = M8..15 (fogadott terület, írható), PUT/GET engedélyezve, DB1 (64 bájt) a D-terület elején;
//   M0..7 kezdőértéke 1..8. A PLC így masterként (TáltosBus-kapcsolat) és PUT/GET-tel is kipróbálható.
// TPLC_MBS_REQ="hex;hex;…" – TáltosBus-eszköz módban (a PLC a slave) ezeket a kereteket (CRC nélkül, a mock teszi hozzá)
//   küldi a „master” egymás után; a PLC válaszai a szabványos hibakimenetre: „MBSTX <hex>” soronként.
// TPLC_MB_BADCRC=1: minden válasz CRC-je hibás. A naplót (kérések) a mbLog tartja – a teszt nem látja, csak a viselkedést.
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <time.h>
#include "../../firmware/TaltosHMI_Panel/thp_slave.h"
#include "../../firmware/TaltosPLC_Runtime/tplc_modbus.h"
#define SERIAL_8N1 0x800001c
#define SERIAL_8E1 0x800001e
#define SERIAL_8O1 0x800001f
#define SERIAL_8N2 0x800003c
enum uart_mode_t { UART_MODE_UART = 0, UART_MODE_RS485_HALF_DUPLEX = 1 };
struct HardwareSerial {
  struct Dev { int addr; double t, h; uint16_t baud; } dev[8]; int nd = 0;
  uint8_t q[512]; int qn = 0, qr = 0; bool echo = false, badCrc = false, inited = false;
  thp::Slave *panel = nullptr; thp::Rtu prtu; int loopFrom = -1, loopN = 0, loopTo = -1; bool loopDone = false; uint32_t fakeUs = 0;
  // TáltosBus: egy másik PLC (slave) a buszon, illetve a PLC slave-módjának „mastere”
  struct PeerMem { uint8_t I[64] = { 0 }, Q[64] = { 0 }, M[256] = { 0 }, D[64] = { 0 }; uint8_t *area(uint8_t a, uint16_t &sz) { if (a == 0) { sz = 64; return I; } if (a == 1) { sz = 64; return Q; } if (a == 2) { sz = 256; return M; } if (a == 6) { sz = 64; return D; } return nullptr; } };
  tmb::Server *peer = nullptr; PeerMem peerMem; uint8_t peerTab[12 + 16], peerDbd[6];
  void (*rxCb)() = nullptr; char reqs[2048] = { 0 }; int reqPos = 0; double reqAt = 0;
  static double nowMs() { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000.0 + t.tv_nsec / 1e6; }
  unsigned long baud = 0; uint32_t cfg = 0; int rx = -1, tx = -1, rts = -1; int mode = 0;
  static uint16_t crc(const uint8_t *d, int n) { uint16_t c = 0xFFFF; for (int i = 0; i < n; i++) { c ^= d[i]; for (int k = 0; k < 8; k++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; } return c; }
  void init() {
    if (inited) return; inited = true;
    const char *e = getenv("TPLC_MB_SIM");
    while (e && *e && nd < 8) { int a; double t, h; int used = 0; if (sscanf(e, "%d:%lf,%lf%n", &a, &t, &h, &used) == 3) { dev[nd++] = { a, t, h, 9600 }; e += used; if (*e == ';') e++; } else break; }
    echo = getenv("TPLC_MB_ECHO") && atoi(getenv("TPLC_MB_ECHO"));
    badCrc = getenv("TPLC_MB_BADCRC") && atoi(getenv("TPLC_MB_BADCRC"));
    const char *ps = getenv("TPLC_PANEL_SIM");
    unsigned pa, pt, pr; unsigned long sig;
    if (ps && sscanf(ps, "%u:%u:%u:%lx", &pa, &pt, &pr, &sig) == 4) {
      panel = new thp::Slave(); panel->init((uint16_t)pt, (uint16_t)pr, (uint32_t)sig); prtu.addr = (uint8_t)pa;
      const char *pc = getenv("TPLC_PANEL_CMD"); unsigned ci, cn; char hx[16] = { 0 };
      if (pc && sscanf(pc, "%u:%u:%15s", &ci, &cn, hx) == 3) { uint8_t v[4] = { 0 }; for (unsigned k = 0; k < cn * 2 && k < 4; k++) { unsigned b; sscanf(hx + k * 2, "%2x", &b); v[k] = (uint8_t)b; } panel->push((uint16_t)ci, (uint8_t)cn, v); }
      const char *pl = getenv("TPLC_PANEL_LOOP");
      if (pl) sscanf(pl, "%d:%d:%d", &loopFrom, &loopN, &loopTo);
    }
    const char *pp = getenv("TPLC_MBS_PEER");
    if (pp) {
      static const uint8_t t[12 + 16] = { 2 | 4, 0, 0, 0, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 3, 0, 2,   0, 0, 4, 0, 2, 0, 0, 0,   4, 0, 4, 0, 2, 1, 8, 0 };
      memcpy(peerTab, t, sizeof t); peerTab[1] = (uint8_t)atoi(pp);
      static const uint8_t d[6] = { 1, 0, 0, 0, 64, 0 }; memcpy(peerDbd, d, 6);
      peer = new tmb::Server(); peer->init(peerTab, 2, peerDbd, 1);
      for (int i = 0; i < 8; i++) peerMem.M[i] = (uint8_t)(i + 1);
    }
    const char *rq = getenv("TPLC_MBS_REQ");
    if (rq) { strncpy(reqs, rq, sizeof reqs - 1); }
  }
  void begin(unsigned long b, uint32_t c = SERIAL_8N1, int8_t r = -1, int8_t t = -1) { init(); baud = b; cfg = c; rx = r; tx = t; qn = qr = 0; }
  void end() { qn = qr = 0; }
  bool setPins(int8_t r, int8_t t, int8_t, int8_t rt = -1) { rx = r; tx = t; rts = rt; return true; }
  bool setMode(uart_mode_t m) { mode = m; return true; }
  int available() { return qn - qr; }
  void onReceive(void (*cb)(), bool = false) { rxCb = cb; reqAt = nowMs() + 600; }
  bool setRxTimeout(uint8_t) { return true; }
  size_t setRxBufferSize(size_t n) { return n; }
  // a fw_sim főciklusa hívja: TáltosBus-eszköz módban a következő kérés „beérkezése” (600 ms-mal a port megnyitása után,
  // utána 40 ms-onként)
  void simTick() {
    if (!rxCb || !reqs[reqPos] || nowMs() < reqAt) return;
    uint8_t f[260]; int n = 0;
    while (reqs[reqPos] && reqs[reqPos] != ';' && n < 256) { unsigned b; if (sscanf(reqs + reqPos, "%2x", &b) != 1) break; f[n++] = (uint8_t)b; reqPos += 2; }
    if (reqs[reqPos] == ';') reqPos++;
    if (!n) return;
    uint16_t c = crc(f, n); f[n++] = c & 0xFF; f[n++] = c >> 8;
    if (qr == qn) qr = qn = 0;
    for (int i = 0; i < n; i++) q[qn++] = f[i];
    rxCb(); reqAt = nowMs() + 40;
  }
  int read() { return qr < qn ? q[qr++] : -1; }
  void push(const uint8_t *b, int n) { if (qr == qn) qr = qn = 0; for (int i = 0; i < n && qn < (int)sizeof q; i++) q[qn++] = b[i]; }
  void reply(uint8_t *r, int n) { uint16_t c = crc(r, n); if (badCrc) c ^= 0x5555; r[n] = c & 0xFF; r[n + 1] = c >> 8; push(r, n + 2); }
  size_t write(const uint8_t *b, size_t n) {
    if (rxCb) {   // a PLC slave: a válasza a hibakimenetre
      fprintf(stderr, "MBSTX "); for (size_t i = 0; i < n; i++) fprintf(stderr, "%02x", b[i]); fprintf(stderr, "\n"); fflush(stderr);
      return n;
    }
    if (echo) push(b, (int)n);
    if (peer && n >= 4 && b[0] == peer->unit) {
      uint8_t out[300]; uint16_t r = peer->rtu(b, (uint16_t)n, out, peerMem, 0);
      if (r) { if (badCrc) out[r - 2] ^= 0x55; push(out, r); }
      return n;
    }
    if (panel && n >= 4 && b[0] == prtu.addr) {
      // a panel: a keret végét a csend jelzi (itt: a következő hívás „később” jön)
      fakeUs += 100000;
      for (size_t i = 0; i < n; i++) prtu.feed(b[i], fakeUs);
      uint8_t out[300]; fakeUs += 10000;
      uint16_t r = prtu.poll(*panel, fakeUs, fakeUs / 1000, out);
      if (r) { if (badCrc) { out[r - 2] ^= 0x55; } push(out, r); }
      if (loopFrom >= 0 && !loopDone && panel->tableOk()) {
        uint8_t v[4] = { 0 }; panel->tagRegs((uint16_t)loopFrom, (uint8_t)loopN, v);
        if (v[0] | v[1] | v[2] | v[3]) { panel->push((uint16_t)loopTo, (uint8_t)loopN, v); loopDone = true; }
      }
      return n;
    }
    if (n < 8 || crc(b, (int)n - 2) != (b[n - 2] | (b[n - 1] << 8))) return n;
    Dev *d = nullptr; for (int i = 0; i < nd; i++) if (dev[i].addr == b[0]) d = &dev[i];
    if (!d) return n;
    uint8_t r[80]; int fc = b[1]; uint16_t reg = (b[2] << 8) | b[3];
    auto exc = [&](int code) { r[0] = b[0]; r[1] = fc | 0x80; r[2] = code; reply(r, 3); };
    auto regVal = [&](uint16_t a, bool input, int &ok) -> uint16_t {
      ok = 1;
      if (input && a == 1) return (uint16_t)(int16_t)lround(d->t * 10);
      if (input && a == 2) return (uint16_t)(int16_t)lround(d->h * 10);
      if (!input && a == 0x0101) return (uint16_t)d->addr;
      if (!input && a == 0x0102) return d->baud;
      ok = 0; return 0;
    };
    if (fc == 3 || fc == 4) {
      int qty = (b[4] << 8) | b[5]; if (qty < 1 || qty > 32) { exc(3); return n; }
      r[0] = b[0]; r[1] = fc; r[2] = qty * 2;
      for (int i = 0; i < qty; i++) { int ok; uint16_t v = regVal(reg + i, fc == 4, ok); if (!ok) { exc(2); return n; } r[3 + 2 * i] = v >> 8; r[4 + 2 * i] = v & 0xFF; }
      reply(r, 3 + qty * 2);
    } else if (fc == 6) {
      uint16_t v = (b[4] << 8) | b[5];
      if (reg == 0x0101) { memcpy(r, b, 6); reply(r, 6); d->addr = v; }
      else if (reg == 0x0102) { d->baud = v; memcpy(r, b, 6); reply(r, 6); }
      else exc(2);
    } else if (fc == 16) {
      int qty = (b[4] << 8) | b[5];
      for (int i = 0; i < qty; i++) { uint16_t v = (b[7 + 2 * i] << 8) | b[8 + 2 * i]; uint16_t a = reg + i; if (a == 0x0101) d->addr = v; else if (a == 0x0102) d->baud = v; else { exc(2); return n; } }
      memcpy(r, b, 6); reply(r, 6);
    } else exc(1);
    return n;
  }
};
extern HardwareSerial Serial1;
