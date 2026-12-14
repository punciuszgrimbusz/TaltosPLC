// TaltosPLC – Modbus RTU master (fw 0.3.9)
// Protokollmag hardver nélkül: keretépítés, CRC, válasz-feldolgozás, visszhang (echo) kezelése, időzítés.
// A soros portot sablonparaméterként kapja (available/read/write), így PC-n (tests/fw_sim) is fut.
//
// Működés (mint a többi háttér-I/O, pl. az ADS1115): a loop() minden körében egy nem blokkoló lépés.
//  - Egyszerre egy kérés van úton; a tételek a saját időközük szerint, körbe-körbe kerülnek sorra.
//  - Olvasás (03/04): a regiszterek az I-terület „árnyékába” kerülnek (big-endian, mint a Modbus és az S7),
//    a readInputs() a ciklus elején másolja át a folyamattükörbe → a program konzisztens képet lát.
//  - Írás (06/16): a Q-terület bájtjait küldi, időközönként és változáskor azonnal; STOP-ban nem ír.
//  - Állapotbájt tételenként (ha van): 0 = rendben, 1 = nem válaszol (időtúllépés), 2 = hibás keret (CRC/hossz),
//    0x80 | kód = Modbus-kivétel (pl. 0x82 = érvénytelen regisztercím), 0xFF = még nincs adat.
//    Hibánál az utolsó jó érték marad – a programnak az állapotbájtot kell figyelnie.
//  - A nem válaszoló eszközt 3 időtúllépés után csak 5 s-onként kérdezi, hogy a többi tétel ne lassuljon.
//  - HMI-panel tétel (fc = 80, fw 0.4.2): a „Táltos HMI-panel” Modbus RTU slave. Egy kör = több egymás utáni keret:
//      1. 03: a panel 0..20 regiszterei (azonosító, a panel HMI-táblájának aláírása, a kezelő írási parancsa, nyugta)
//      2. 16: a 20..24 regiszterekbe nyugta, PLC-állapot, életjel, egyezik-e a tábla, az írás eredménye
//      3. 16: a 100-tól kezdődő értékregiszterek (legfeljebb 120-asával) – a PLC HMI-változóinak értéke
//    Panel-regiszterek: 0 'TH' (0x5448), 1 verzió (1), 2 változók száma, 3 értékregiszterek száma, 4-5 aláírás,
//    6 parancs sorszáma, 7 változó indexe, 8 regiszterszám (1/2), 9-10 érték; 20 nyugta (az utolsó végrehajtott
//    sorszám), 21 PLC-állapot, 22 életjel, 23 a tábla egyezik (1), 24 az utolsó írás eredménye (0 vagy kivételkód),
//    25 felügyeleti idő ms (alapból a frissítési idő háromszorosa, legalább 1 s – a panel ennyi csend után „kiesett”).
//    Felügyelet a PLC-n is (mint a PROFINET watchdog): egy-egy elmaradt válasz még nem hiba; az állapotbájt csak akkor
//    vált hibára, ha a felügyeleti időn belül egyszer sem sikerült a teljes adatcsere.
//    Új parancs: sorszám ≠ nyugta. A PLC a parancsot a ciklushatáron hajtja végre (a loop-ban, a ciklusok között),
//    csak írható HMI-változóra (ugyanaz a fehérlista, mint a webes HMI-nél), és csak, ha a tábla aláírása egyezik.
//    Állapotbájt: mint fent, továbbá 3 = a panel más HMI-tervet tölt (le kell tölteni újra), 4 = nem HMI-panel válaszol.
#pragma once
#include <stdint.h>
#include <string.h>

namespace tmb {

static const uint8_t MAX_ITEMS = 16, MAX_QTY = 32;
static const uint8_t ST_OK = 0, ST_TIMEOUT = 1, ST_BADFRAME = 2, ST_MISMATCH = 3, ST_NOTPANEL = 4, ST_NODATA = 0xFF;
static const uint8_t FC_PANEL = 80;
static const uint16_t PANEL_CHUNK = 120;

// a PLC HMI-változói a panel-tételhez (a firmware valósítja meg a VM memóriáján, a regisztertérkép a tplc_hmimap.h-ban)
struct HmiIO {
  virtual bool ready() = 0;                                      // van-e betöltött HMI-változótábla
  virtual uint16_t nTags() = 0;
  virtual uint16_t nRegs() = 0;
  virtual uint32_t sig() = 0;
  virtual void readVals(uint16_t rel, uint16_t cnt, uint8_t *out) = 0;   // értékregiszterek (big-endian)
  virtual uint8_t writeTag(uint16_t idx, const uint8_t *v, uint8_t nregs) = 0;   // 0 vagy kivételkód
  virtual uint16_t plcState() = 0;
  virtual uint16_t beat() = 0;
  virtual ~HmiIO() {}
};

// A panel 0..20 regiszterének (r: 42 bájt, big-endian) feldolgozása – RTU-n és TCP-n ugyanez (a ciklushatáron hívandó).
// Új írási parancsnál (sorszám ≠ nyugta) végrehajtja, ha a tábla aláírása egyezik. Visszatérés: ST_OK vagy ST_NOTPANEL.
// Kimenet: a panelnek visszaírandó 20..24 regiszter (nyugta, PLC-állapot, életjel, egyezik-e, írás eredménye).
struct PanelHdr { uint16_t ack; uint8_t sigOk, res; };
inline uint8_t panelCheck(HmiIO *io, const uint8_t *r, PanelHdr &h) {
  auto R = [&](int k) { return (uint16_t)(r[k * 2] << 8 | r[k * 2 + 1]); };
  if (R(0) != 0x5448 || R(1) != 1) return ST_NOTPANEL;
  h.sigOk = io && io->ready() && R(2) == io->nTags() && R(3) == io->nRegs() && (((uint32_t)R(4) << 16) | R(5)) == io->sig();
  h.ack = R(20); h.res = 0;
  if (h.sigOk && R(6) != h.ack) { h.res = io->writeTag(R(7), r + 18, (uint8_t)R(8)); h.ack = R(6); }
  return ST_OK;
}
// wdMs: felügyeleti idő (a panel ennyi adatcsere nélküli idő után veszi kiesettnek a PLC-t)
inline uint16_t panelWd(uint16_t perMs) { uint32_t w = (uint32_t)perMs * 3; return (uint16_t)(w < 1000 ? 1000 : w > 60000 ? 60000 : w); }
static const uint8_t PANEL_HDR = 6;
inline void panelHdrRegs(HmiIO *io, const PanelHdr &h, uint16_t wdMs, uint8_t *d) {
  uint16_t v[PANEL_HDR] = { h.ack, io ? io->plcState() : (uint16_t)0, io ? io->beat() : (uint16_t)0, h.sigOk, h.res, wdMs };
  for (int k = 0; k < PANEL_HDR; k++) { d[k * 2] = (uint8_t)(v[k] >> 8); d[k * 2 + 1] = (uint8_t)v[k]; }
}
static const uint32_t BAUDS[8] = { 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200 };

static inline uint16_t crc(const uint8_t *d, uint16_t n) {
  uint16_t c = 0xFFFF;
  for (uint16_t i = 0; i < n; i++) {
    c ^= d[i];
    for (int k = 0; k < 8; k++) c = (c & 1) ? (uint16_t)((c >> 1) ^ 0xA001) : (uint16_t)(c >> 1);
  }
  return c;
}

struct Item {
  uint8_t slave, fc, qty;
  uint16_t reg, off, st, per;   // off: I-bájt (olvasás) / Q-bájt (írás); st: állapotbájt az I-ben (0xFFFF = nincs); per: ms
  uint32_t nextMs;
  uint8_t fails;                 // egymás utáni időtúllépések (a néma eszköz ne foglalja a buszt)
  uint8_t sent;                  // írásnál: ment-e már ki legalább egyszer (változásfigyeléshez)
  uint8_t step;                  // HMI-panel: a kör hányadik kerete jön (0 = olvasás, 1 = fejléc, 2 = értékek)
  uint16_t chunk;                // HMI-panel: a következő értékregiszter (relatív)
  uint32_t okMs;                 // HMI-panel: az utolsó sikeres teljes adatcsere ideje (felügyelet)
  uint8_t pidx;                  // HMI-panel: a panel sorszáma (a 'HPT1' változótáblái közül; fw 0.4.3)
};

struct Master {
  Item it[MAX_ITEMS];
  uint8_t n, cur, fmt;
  uint32_t baud, charUs, gapUs, timeoutUs;
  bool busy, echoPending;
  int8_t echo;                   // -1 = még nem tudjuk, 0 = nincs visszhang, 1 = a saját adásunk is visszajön (RE → GND)
  uint8_t tx[256], rx[264];
  uint16_t txLen, rxLen;
  uint8_t rqFc; uint16_t rqQty;  // az úton lévő kérés funkciókódja és regiszterszáma
  uint8_t cont;                  // HMI-panel: ennek a tételnek a köre folytatódik (0xFF = nincs)
  PanelHdr ph;
  uint32_t sentUs, lastEndUs;
  uint8_t shadow[64];            // az I-terület Modbus-tól jövő bájtjai (adatok + állapotbájtok)
  uint8_t qLast[64];             // a legutóbb kiküldött Q-bájtok (változásfigyelés)
  uint32_t cOk, cTimeout, cBad, cExc;
  uint8_t lastErrItem, lastErr;
  uint8_t lastSt[MAX_ITEMS];     // tételenként az utolsó állapot – a változás a diagnosztikai naplóba kerül
  uint8_t evItem, evSt, evPrev;  // a legutóbbi állapotváltás (evItem = 0xFF: nincs új)

  // a programkép 'MBR1' függeléke alapján (lásd core.js): tételenként 11 bájt
  void init(const uint8_t *tab, uint8_t count, uint8_t baudIdx, uint8_t format, uint16_t timeoutMs) {
    memset(this, 0, sizeof(*this));
    n = count > MAX_ITEMS ? MAX_ITEMS : count;
    fmt = format;
    baud = BAUDS[baudIdx & 7];
    uint32_t bits = 1 + 8 + ((format == 1 || format == 2) ? 1 : 0) + (format == 3 ? 2 : 1);
    charUs = (bits * 1000000UL + baud - 1) / baud;
    gapUs = charUs * 4 < 5000 ? 5000 : charUs * 4;    // keretek között legalább 3,5 karakternyi csend (+ tartalék)
    timeoutUs = (uint32_t)(timeoutMs ? timeoutMs : 300) * 1000UL;
    echo = -1;
    memset(shadow, 0, sizeof shadow);
    uint8_t np = 0;
    for (uint8_t i = 0; i < n; i++) {
      const uint8_t *e = tab + i * 11;
      Item &t = it[i];
      t.slave = e[0]; t.fc = e[1]; t.reg = e[2] | (e[3] << 8); t.qty = e[4];
      t.off = e[5] | (e[6] << 8); t.st = e[7] | (e[8] << 8); t.per = e[9] | (e[10] << 8);
      if (t.qty < 1) t.qty = 1;
      if (t.qty > MAX_QTY) t.qty = MAX_QTY;
      t.nextMs = 0; t.sent = 0; t.fails = 0;
      t.pidx = t.fc == FC_PANEL ? np++ : 0xFF;   // a panelek a tételek sorrendjében kapják a változótáblájukat
      if (t.st < 64) shadow[t.st] = ST_NODATA;
    }
    lastErrItem = 0xFF; evItem = 0xFF; cont = 0xFF;
    memset(lastSt, ST_NODATA, sizeof lastSt);
  }
  static bool isWrite(const Item &t) { return t.fc == 6 || t.fc == 16; }
  static bool isPanel(const Item &t) { return t.fc == FC_PANEL; }
  uint16_t dataBytes(const Item &t) const { return (uint16_t)(t.fc == 6 ? 2 : t.qty * 2); }

  // a ciklus elején: a Modbus-bájtok átmásolása a folyamattükörbe
  void apply(uint8_t *I, uint16_t sizeI) const {
    for (uint8_t i = 0; i < n; i++) {
      const Item &t = it[i];
      if (!isWrite(t) && !isPanel(t)) { uint16_t k = dataBytes(t); if (t.off + k <= sizeI && t.off + k <= 64) memcpy(I + t.off, shadow + t.off, k); }
      if (t.st < sizeI && t.st < 64) I[t.st] = shadow[t.st];
    }
  }

  void finish(uint8_t i, uint8_t status, uint32_t us, uint32_t ms) {
    Item &t = it[i];
    if (isPanel(t)) {
      // felügyeleti idő: a rendben lévő panel egy elmaradt/hibás köre még nem hiba (a hiba számlálódik); a konfigurációs
      // eltérés (3, 4) azonnal látszik
      if (status == ST_OK) t.okMs = ms;
      else if ((status == ST_TIMEOUT || status == ST_BADFRAME) && lastSt[i] == ST_OK && (uint32_t)(ms - t.okMs) < panelWd(t.per)) {
        if (status == ST_TIMEOUT) cTimeout++; else if (status == ST_BADFRAME) cBad++; else cExc++;
        lastErrItem = i; lastErr = status;
        if (status == ST_TIMEOUT && t.fails < 255) t.fails++;
        t.nextMs = ms + t.per; t.step = 0; t.chunk = 0; cont = 0xFF;
        busy = false; lastEndUs = us; cur = (uint8_t)((i + 1) % n);
        return;
      }
    }
    if (t.st < 64) shadow[t.st] = status;
    if (status == ST_OK) cOk++;
    else { if (status == ST_TIMEOUT) cTimeout++; else if (status == ST_BADFRAME) cBad++; else cExc++; lastErrItem = i; lastErr = status; }
    if (status == ST_OK && isWrite(t)) t.sent = 1;
    if (lastSt[i] != status) { evItem = i; evSt = status; evPrev = lastSt[i]; lastSt[i] = status; }
    // a nem válaszoló eszközt 3 időtúllépés után legfeljebb 5 s-onként kérdezi – a többi tétel ne lassuljon le
    if (status == ST_TIMEOUT) { if (t.fails < 255) t.fails++; } else t.fails = 0;
    t.nextMs = ms + (t.fails >= 3 && t.per < 5000 ? 5000 : t.per);
    t.step = 0; t.chunk = 0; cont = 0xFF;
    busy = false; lastEndUs = us;
    cur = (uint8_t)((i + 1) % n);
  }

  // egy kérés kiküldése: 03/04 (qty regiszter), 06 (data: 2 bájt), 16 (data: qty*2 bájt)
  template <class P> void send(uint8_t i, P &port, uint8_t slave, uint8_t fc, uint16_t reg, uint16_t qty, const uint8_t *data, uint32_t us) {
    uint8_t *f = tx; uint16_t k = 0;
    f[k++] = slave; f[k++] = fc; f[k++] = (uint8_t)(reg >> 8); f[k++] = (uint8_t)reg;
    if (fc == 3 || fc == 4) { f[k++] = (uint8_t)(qty >> 8); f[k++] = (uint8_t)qty; }
    else if (fc == 6) { f[k++] = data[0]; f[k++] = data[1]; }
    else { f[k++] = (uint8_t)(qty >> 8); f[k++] = (uint8_t)qty; f[k++] = (uint8_t)(qty * 2); memcpy(f + k, data, qty * 2); k += qty * 2; }
    uint16_t c = crc(f, k); f[k++] = c & 0xFF; f[k++] = c >> 8;   // a Modbus CRC-je alacsony bájttal kezdődik
    txLen = k; rqFc = fc; rqQty = qty;
    while (port.available() > 0) port.read();                    // régi, kósza bájtok eldobása
    port.write(tx, txLen);
    rxLen = 0; sentUs = us; busy = true; echoPending = echo != 0; cur = i;
  }
  // a panel-tétel saját változótáblája (ios[pidx]; nullptr = nincs – a panel ekkor „eltérő konfiguráció”)
  HmiIO *const *ios = nullptr; uint8_t nIos = 0;
  HmiIO *ioOf(const Item &t) const { return ios && t.pidx < nIos ? ios[t.pidx] : nullptr; }
  template <class P> void start(uint8_t i, P &port, const uint8_t *Q, uint32_t us) {
    Item &t = it[i];
    HmiIO *io = ioOf(t);
    if (isPanel(t)) {
      if (t.step == 0) { send(i, port, t.slave, 3, 0, 21, nullptr, us); return; }
      if (t.step == 1) {
        uint8_t d[PANEL_HDR * 2]; panelHdrRegs(io, ph, panelWd(t.per), d);
        send(i, port, t.slave, 16, 20, PANEL_HDR, d, us); return;
      }
      uint16_t left = (uint16_t)(io->nRegs() - t.chunk), q = left > PANEL_CHUNK ? PANEL_CHUNK : left;
      uint8_t d[PANEL_CHUNK * 2];
      io->readVals(t.chunk, q, d);
      send(i, port, t.slave, 16, (uint16_t)(100 + t.chunk), q, d, us);
      return;
    }
    if (t.fc == 6) memcpy(qLast + t.off, Q + t.off, 2);
    else if (t.fc == 16) memcpy(qLast + t.off, Q + t.off, t.qty * 2);
    send(i, port, t.slave, t.fc, t.reg, t.qty, Q + t.off, us);
  }
  // HMI-panel: a kör egy keretének sikeres válasza → következő keret vagy a kör vége
  void panelResp(uint8_t i, uint32_t us, uint32_t ms) {
    Item &t = it[i];
    HmiIO *io = ioOf(t);
    if (t.step == 0) {
      if (panelCheck(io, rx + 3, ph) != ST_OK) { finish(i, ST_NOTPANEL, us, ms); return; }
      t.step = 1;
    } else if (t.step == 1) {
      if (!ph.sigOk) { finish(i, ST_MISMATCH, us, ms); return; }
      if (!io->nRegs()) { finish(i, ST_OK, us, ms); return; }
      t.step = 2; t.chunk = 0;
    } else {
      t.chunk = (uint16_t)(t.chunk + rqQty);
      if (t.chunk >= io->nRegs()) { finish(i, ST_OK, us, ms); return; }
    }
    busy = false; lastEndUs = us; cont = i;   // a kör folytatódik (a keretek közötti szünet után)
  }

  // nem blokkoló lépés; run = a CPU RUN-ban van (csak ekkor ír)
  // ioList: panelenként a változótábla (a tételek közül az fc 80-asok sorrendjében), count: a lista hossza
  template <class P> void poll(P &port, uint32_t us, uint32_t ms, const uint8_t *Q, bool run, HmiIO *const *ioList = nullptr, uint8_t count = 0) {
    if (!n) return;
    ios = ioList; nIos = count;
    if (!busy) {
      if ((uint32_t)(us - lastEndUs) < gapUs) return;
      if (cont != 0xFF) { start(cont, port, Q, us); return; }
      for (uint8_t k = 0; k < n; k++) {
        uint8_t i = (uint8_t)((cur + k) % n);
        Item &t = it[i];
        bool due = (int32_t)(ms - t.nextMs) >= 0;
        if (isWrite(t)) {
          if (!run || t.off + dataBytes(t) > 64) continue;
          if (!t.sent || memcmp(Q + t.off, qLast + t.off, dataBytes(t)) != 0) due = true;   // változás → azonnal
        }
        if (due) { t.step = 0; start(i, port, Q, us); return; }
      }
      return;
    }
    while (port.available() > 0 && rxLen < sizeof rx) rx[rxLen++] = (uint8_t)port.read();
    Item &t = it[cur];
    // a saját adás visszhangja (ha a vevő végig engedélyezett): az elejéről levágjuk
    bool ambiguous = false;   // 06-os írásnál a válasz = a kérés, ezért ismeretlen visszhang mellett nem dönthető el azonnal
    if (echoPending && rxLen > 0) {
      uint8_t m = rxLen < txLen ? rxLen : txLen;
      if (memcmp(rx, tx, m) != 0) { echoPending = false; if (echo < 0 && rxLen >= 3) echo = 0; }
      else if (rxLen >= txLen) {
        if (rqFc == 6 && echo < 0 && rxLen < 2 * txLen) ambiguous = true;
        else { memmove(rx, rx + txLen, rxLen - txLen); rxLen -= txLen; echoPending = false; echo = 1; }
      } else ambiguous = true;   // a visszhang még érkezik
    }
    uint32_t el = us - sentUs;
    uint32_t limit = timeoutUs + (uint32_t)txLen * charUs;
    if (!ambiguous && !echoPending && rxLen >= 5 && rx[1] == (rqFc | 0x80)) {
      uint16_t c = crc(rx, 3);
      if (rx[0] == t.slave && rx[3] == (c & 0xFF) && rx[4] == (c >> 8)) finish(cur, (uint8_t)(0x80 | (rx[2] & 0x7F)), us, ms);
      else finish(cur, ST_BADFRAME, us, ms);
      return;
    }
    uint16_t need = (rqFc == 3 || rqFc == 4) ? (uint16_t)(5 + rqQty * 2) : 8;
    if (!ambiguous && !echoPending && rxLen >= need) {
      uint16_t c = crc(rx, need - 2);
      bool ok = rx[0] == t.slave && rx[1] == rqFc && rx[need - 2] == (c & 0xFF) && rx[need - 1] == (c >> 8);
      if (ok && (rqFc == 3 || rqFc == 4)) ok = rx[2] == (uint8_t)(rqQty * 2);
      if (ok && rqFc == 6) ok = memcmp(rx, tx, 6) == 0;
      if (ok && rqFc == 16) ok = rx[2] == tx[2] && rx[3] == tx[3] && rx[4] == tx[4] && rx[5] == tx[5];
      if (ok && isPanel(t)) { panelResp(cur, us, ms); return; }
      if (ok && (t.fc == 3 || t.fc == 4) && t.off + t.qty * 2 <= 64) memcpy(shadow + t.off, rx + 3, t.qty * 2);
      finish(cur, ok ? ST_OK : ST_BADFRAME, us, ms);
      return;
    }
    if (el > limit) {
      // 06-os írás ismeretlen visszhanggal: pontosan egy kérésnyi, azonos bájt jött → elfogadjuk válasznak
      if (ambiguous && rqFc == 6 && rxLen == txLen) { finish(cur, ST_OK, us, ms); return; }
      finish(cur, rxLen ? ST_BADFRAME : ST_TIMEOUT, us, ms);
    }
  }
};

}  // namespace tmb
