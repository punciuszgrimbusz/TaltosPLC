// Táltos HMI-panel – az eszköz oldali protokollmag (Modbus RTU slave / Modbus TCP szerver)
// A PROFINET IO device mintájára a panel csak válaszol: a PLC (vezérlő) ciklikusan beírja a HMI-változók értékét, és
// lekéri a kezelő írásait. Hardver nélküli logika (PC-n is fordul és tesztelhető: tests/panel_link.test.cpp,
// tests/fw_sim – ott ez a „virtuális panel” az RS485-buszon).
//
// Regiszterek (holding):
//   0 'TH' (0x5448)   1 verzió (1)   2 változók száma   3 értékregiszterek száma   4-5 aláírás (a panel HTG1-változótáblájának CRC32-je)
//   6 a soron lévő írási parancs sorszáma (ha nincs: = nyugta)   7 változó indexe   8 regiszterszám (1/2)   9-10 érték
//   20 nyugta (a PLC írja: az utolsó végrehajtott parancs sorszáma)   21 PLC-állapot (0 STOP, 1 RUN, 2 HIBA)
//   22 életjel   23 a PLC szerint egyezik-e a változótábla (1)   24 az utolsó írás eredménye   25 felügyeleti idő (ms)
//   100-tól: a változók értéke (a PLC írja), a HMI-változótábla sorrendjében (lásd TaltosPLC_Runtime/tplc_hmimap.h)
// A 0..10 csak olvasható, a 20..25 és a 100.. csak írható a PLC számára (olvasni is lehet, diagnosztikához).
// Licenc: MIT
#pragma once
#include <stdint.h>
#include <string.h>

namespace thp {

static const uint16_t MAGIC = 0x5448, VER = 1, VAL_BASE = 100, MAX_REGS = 1024, HDR_W = 20, HDR_WN = 6;
static const uint8_t QMAX = 16;

static inline uint16_t crc16(const uint8_t *d, uint16_t n) {
  uint16_t c = 0xFFFF;
  for (uint16_t i = 0; i < n; i++) { c ^= d[i]; for (int k = 0; k < 8; k++) c = (c & 1) ? (uint16_t)((c >> 1) ^ 0xA001) : (uint16_t)(c >> 1); }
  return c;
}

struct Cmd { uint16_t seq, idx; uint8_t n; uint8_t v[4]; };

struct Slave {
  uint16_t nTags = 0, nRegs = 0; uint32_t sig = 0;
  uint16_t vals[MAX_REGS];
  uint16_t w[HDR_WN];                 // 20..25 (a PLC írja)
  Cmd q[QMAX]; uint8_t qh = 0, qn = 0; uint16_t seq = 0;
  uint32_t lastMs = 0; bool seen = false; // az utolsó PLC-írás ideje (felügyelet)
  uint8_t lastRes = 0; uint16_t resSeq = 0; // az utolsó nyugtázott írás eredménye és sorszáma
  uint32_t cReq = 0, cExc = 0;

  void init(uint16_t tags, uint16_t regs, uint32_t signature) {
    nTags = tags; nRegs = regs > MAX_REGS ? MAX_REGS : regs; sig = signature;
    memset(vals, 0, sizeof vals); memset(w, 0, sizeof w);
    qh = qn = 0; seq = 0; seen = false; lastRes = 0; resSeq = 0;
  }
  // a kezelő írása (pl. gombnyomás): sorba kerül, a PLC a következő köreiben egyenként veszi ki. false: tele a sor.
  bool push(uint16_t idx, uint8_t nregs, const uint8_t *v) {
    if (qn >= QMAX) return false;
    Cmd &c = q[(qh + qn) % QMAX];
    c.seq = ++seq; if (!c.seq) c.seq = seq = 1;   // a 0 a „még semmi” sorszáma
    c.idx = idx; c.n = nregs; memset(c.v, 0, 4); memcpy(c.v, v, nregs * 2);
    qn++;
    return true;
  }
  uint8_t pending() const { return qn; }
  // a sorban álló írások eldobása (a kapcsolat megszakadásakor: ne hajtódjon végre percekkel később egy régi gombnyomás)
  void clearQueue() { qh = qn = 0; }
  uint16_t reg(uint16_t a) const {
    if (a >= VAL_BASE) return a - VAL_BASE < nRegs ? vals[a - VAL_BASE] : 0;
    if (a >= HDR_W && a < HDR_W + HDR_WN) return w[a - HDR_W];
    const Cmd *c = qn ? &q[qh] : nullptr;
    switch (a) {
      case 0: return MAGIC; case 1: return VER; case 2: return nTags; case 3: return nRegs;
      case 4: return (uint16_t)(sig >> 16); case 5: return (uint16_t)sig;
      case 6: return c ? c->seq : w[0];
      case 7: return c ? c->idx : 0; case 8: return c ? c->n : 0;
      case 9: return c ? (uint16_t)(c->v[0] << 8 | c->v[1]) : 0;
      case 10: return c ? (uint16_t)(c->v[2] << 8 | c->v[3]) : 0;
    }
    return 0;
  }
  static bool readable(uint16_t a, uint16_t q, uint16_t nRegs) {
    uint32_t e = (uint32_t)a + q;
    return e <= HDR_W + HDR_WN || (a >= VAL_BASE && e <= (uint32_t)VAL_BASE + nRegs);   // 0..25 (11..19 = 0), értékek
  }
  // a PLC írta a fejlécet (20..25): a nyugtázott parancs kikerül a sorból
  void hdrWritten(uint32_t ms) {
    seen = true; lastMs = ms;
    if (qn && q[qh].seq == w[0]) { lastRes = (uint8_t)w[4]; resSeq = w[0]; qh = (uint8_t)((qh + 1) % QMAX); qn--; }
  }
  // Modbus PDU feldolgozása; visszatérés: a válasz-PDU hossza
  uint16_t process(const uint8_t *p, uint16_t len, uint8_t *out, uint32_t ms) {
    if (!len) return 0;
    cReq++;
    uint8_t fc = p[0];
    auto ex = [&](uint8_t code) -> uint16_t { cExc++; out[0] = (uint8_t)(fc | 0x80); out[1] = code; return 2; };
    if (fc == 3 || fc == 4) {
      if (len != 5) return ex(3);
      uint16_t a = (uint16_t)(p[1] << 8 | p[2]), qn_ = (uint16_t)(p[3] << 8 | p[4]);
      if (qn_ < 1 || qn_ > 125) return ex(3);
      if (!readable(a, qn_, nRegs)) return ex(2);
      out[0] = fc; out[1] = (uint8_t)(qn_ * 2);
      for (uint16_t k = 0; k < qn_; k++) { uint16_t v = reg((uint16_t)(a + k)); out[2 + k * 2] = (uint8_t)(v >> 8); out[3 + k * 2] = (uint8_t)v; }
      return (uint16_t)(2 + qn_ * 2);
    }
    if (fc == 6 || fc == 16) {
      uint16_t a = (uint16_t)(p[1] << 8 | p[2]), qn_; const uint8_t *v;
      if (fc == 6) { if (len != 5) return ex(3); qn_ = 1; v = p + 3; }
      else {
        if (len < 6) return ex(3);
        qn_ = (uint16_t)(p[3] << 8 | p[4]);
        if (qn_ < 1 || qn_ > 123 || p[5] != qn_ * 2 || len != 6 + qn_ * 2) return ex(3);
        v = p + 6;
      }
      uint32_t e = (uint32_t)a + qn_;
      bool hdr = a >= HDR_W && e <= HDR_W + HDR_WN, val = a >= VAL_BASE && e <= (uint32_t)VAL_BASE + nRegs;
      if (!hdr && !val) return ex(2);
      for (uint16_t k = 0; k < qn_; k++) {
        uint16_t x = (uint16_t)(v[k * 2] << 8 | v[k * 2 + 1]);
        if (hdr) w[a - HDR_W + k] = x; else vals[a - VAL_BASE + k] = x;
      }
      if (hdr) hdrWritten(ms); else { seen = true; lastMs = ms; }
      if (fc == 6) { memcpy(out, p, 5); return 5; }
      out[0] = 16; memcpy(out + 1, p + 1, 4);
      return 5;
    }
    return ex(1);
  }
  // kapcsolat a PLC-vel: a felügyeleti időn belül írt-e (a PLC adja meg, alapból 3 s)
  bool online(uint32_t ms) const { uint32_t wd = w[5] ? w[5] : 3000; return seen && (uint32_t)(ms - lastMs) < wd; }
  bool tableOk() const { return w[3] == 1; }
  uint16_t plcState() const { return w[1]; }
  // egy változó regiszterei (a megjelenítéshez); start = a változó első értékregisztere
  void tagRegs(uint16_t start, uint8_t n, uint8_t *out) const {
    for (uint8_t k = 0; k < n; k++) { uint16_t r = start + k < nRegs ? vals[start + k] : 0; out[k * 2] = (uint8_t)(r >> 8); out[k * 2 + 1] = (uint8_t)r; }
  }
};

// Modbus RTU keretezés (slave): a bájtokat gyűjti; a keret végét a csend jelzi (3,5 karakter, legalább 1,75 ms)
struct Rtu {
  uint8_t addr = 1;
  uint8_t buf[264]; uint16_t len = 0; uint32_t lastUs = 0; uint32_t gapUs = 1750;
  uint32_t cBad = 0;
  void setBaud(uint32_t baud) { uint32_t ch = 11000000UL / (baud ? baud : 9600); gapUs = baud > 19200 ? 1750 : (ch * 7) / 2; }
  void feed(uint8_t b, uint32_t us) { if (len && (uint32_t)(us - lastUs) > gapUs) len = 0; if (len < sizeof buf) buf[len++] = b; lastUs = us; }
  // ha van teljes, nekünk szóló keret: feldolgozza, és out-ba teszi a választ (CRC-vel). 0 = nincs mit küldeni.
  uint16_t poll(Slave &s, uint32_t us, uint32_t ms, uint8_t *out) {
    if (!len || (uint32_t)(us - lastUs) <= gapUs) return 0;
    uint16_t n = len; len = 0;
    if (n < 4) return 0;
    uint16_t c = crc16(buf, (uint16_t)(n - 2));
    if (buf[n - 2] != (c & 0xFF) || buf[n - 1] != (c >> 8)) { cBad++; return 0; }
    if (buf[0] != addr && buf[0] != 0) return 0;
    uint16_t r = s.process(buf + 1, (uint16_t)(n - 3), out + 1, ms);
    if (buf[0] == 0 || !r) return 0;   // üzenetszórásra nincs válasz
    out[0] = addr;
    uint16_t c2 = crc16(out, (uint16_t)(r + 1));
    out[r + 1] = c2 & 0xFF; out[r + 2] = c2 >> 8;
    return (uint16_t)(r + 3);
  }
};

// Modbus TCP keretezés (szerver, MBAP): tranzakció(2) protokoll(2, = 0) hossz(2) egység(1) + PDU
struct Tcp {
  uint8_t buf[264]; uint16_t len = 0;
  void reset() { len = 0; }
  // 0: még nincs teljes keret, >0: a válaszkeret hossza (out), -1: hibás keret (a kapcsolatot bontani kell)
  int feed(uint8_t b, Slave &s, uint32_t ms, uint8_t *out) {
    if (len >= sizeof buf) return -1;
    buf[len++] = b;
    if (len < 7) return 0;
    uint16_t l = (uint16_t)(buf[4] << 8 | buf[5]);
    if (buf[2] || buf[3] || l < 2 || l > 254) return -1;
    if (len < 6 + l) return 0;
    uint16_t r = s.process(buf + 7, (uint16_t)(l - 1), out + 7, ms);
    memcpy(out, buf, 4); out[4] = (uint8_t)((r + 1) >> 8); out[5] = (uint8_t)(r + 1); out[6] = buf[6];
    len = 0;
    return 7 + r;
  }
};

}  // namespace thp
