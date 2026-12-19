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
// PUT/GET (fw 0.5.0): a partner Modbus-kivétele → a GET/PUT STATUS-a (1 → 4 nincs engedélyezve, 2 → 5 cím, 3 → 6 hossz)
static const uint8_t FC_GET = 65, FC_PUT = 66;
static const uint16_t MB_TCP_PORT = 502;
inline uint16_t pgExcStatus(uint8_t code) { return code == 1 ? 4 : code == 2 ? 5 : code == 3 ? 6 : (uint16_t)(0x80 | (code & 0x7F)); }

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
  // PUT/GET RS485-ön (fw 0.5.0): egy soron kívüli kérés (a ciklikus tételek közé, amint a busz szabad)
  static const uint8_t JOB_CUR = 0xFE;
  uint8_t jobState;              // 0 nincs, 1 vár, 2 úton, 3 kész (jobStatus, jobResp)
  uint8_t jobSlave, jobPrevCur, jobLen, jobRespLen; uint16_t jobStatus;
  uint8_t jobPdu[8 + 222], jobResp[222];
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

  // PUT/GET-kérés feladása: pdu = FC 65/66 + paraméterek (+ adat); false, ha már van egy úton
  bool jobPut(uint8_t slave, const uint8_t *pdu, uint8_t len) {
    if (jobState == 1 || jobState == 2 || len > sizeof jobPdu) return false;
    jobSlave = slave; memcpy(jobPdu, pdu, len); jobLen = len; jobState = 1; jobRespLen = 0; jobStatus = 0;
    return true;
  }
  template <class P> void sendRaw(P &port, uint8_t slave, const uint8_t *pdu, uint8_t len, uint32_t us) {
    tx[0] = slave; memcpy(tx + 1, pdu, len);
    uint16_t c = crc(tx, (uint16_t)(len + 1)); tx[len + 1] = c & 0xFF; tx[len + 2] = c >> 8;
    txLen = (uint16_t)(len + 3); rqFc = pdu[0]; rqQty = len >= 7 ? pdu[6] : 0;
    while (port.available() > 0) port.read();
    port.write(tx, txLen);
    rxLen = 0; sentUs = us; busy = true; echoPending = echo != 0;
    jobPrevCur = cur; cur = JOB_CUR; jobState = 2;
  }
  void jobFinish(uint16_t status, uint32_t us) {
    jobStatus = status; jobState = 3;
    if (status) { if (status == 1) cTimeout++; else if (status == 2) cBad++; else cExc++; } else cOk++;
    busy = false; lastEndUs = us; cur = jobPrevCur < n ? jobPrevCur : 0;
  }
  // nem blokkoló lépés; run = a CPU RUN-ban van (csak ekkor ír)
  // ioList: panelenként a változótábla (a tételek közül az fc 80-asok sorrendjében), count: a lista hossza
  template <class P> void poll(P &port, uint32_t us, uint32_t ms, const uint8_t *Q, bool run, HmiIO *const *ioList = nullptr, uint8_t count = 0) {
    if (!n && !jobState) return;
    ios = ioList; nIos = count;
    if (!busy) {
      if ((uint32_t)(us - lastEndUs) < gapUs) return;
      if (cont != 0xFF) { start(cont, port, Q, us); return; }
      if (jobState == 1) { sendRaw(port, jobSlave, jobPdu, jobLen, us); return; }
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
    Item &t = it[cur == JOB_CUR ? 0 : cur];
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
    if (cur == JOB_CUR) {
      // PUT/GET-válasz: GET → cím fc hossz adat crc; PUT → cím + a kérés első 7 bájtja + crc; kivétel → cím fc|80 kód crc
      if (!echoPending && rxLen >= 5 && rx[1] == (rqFc | 0x80)) {
        uint16_t c = crc(rx, 3);
        jobFinish(rx[0] == jobSlave && rx[3] == (c & 0xFF) && rx[4] == (c >> 8) ? pgExcStatus(rx[2]) : ST_BADFRAME, us);
        return;
      }
      uint16_t need = rqFc == 65 ? (uint16_t)(5 + rqQty) : 10;
      if (!echoPending && rxLen >= need) {
        uint16_t c = crc(rx, need - 2);
        bool ok = rx[0] == jobSlave && rx[1] == rqFc && rx[need - 2] == (c & 0xFF) && rx[need - 1] == (c >> 8);
        if (ok && rqFc == 65) ok = rx[2] == rqQty;
        if (ok && rqFc == 66) ok = memcmp(rx + 1, tx + 1, 7) == 0;
        if (ok && rqFc == 65) { memcpy(jobResp, rx + 3, rqQty); jobRespLen = (uint8_t)rqQty; }
        jobFinish(ok ? 0 : ST_BADFRAME, us);
        return;
      }
      if (el > limit) jobFinish(rxLen ? ST_BADFRAME : ST_TIMEOUT, us);
      return;
    }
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

// --------------------------------------------------------------------------------------------------------------------
// Modbus-szerver (slave) a PLC-n (fw 0.5.0) – a core.js mbServe párja. TáltosBus: RS485 (a port „eszköz” szerepben),
// TáltosNet: Modbus TCP (502). A regiszterek az átviteli területek ('MBS1'): a 03/04 mindet olvassa, a 06/16 csak az
// írhatókat ('in') írja. PUT/GET (65/66, ha engedélyezett): a PLC memóriája közvetlenül – olvasni I/Q/M/DB, írni csak M/DB;
// a DB-t a száma alapján a 'DBD1' jegyzék oldja fel (a DB határán túl nem lehet olvasni/írni).
// A memóriát (Mem::area) a hívó a ciklushatáron adja (RS485: a loop-ban; TCP: a postafiókon át) → konzisztens kép.
// --------------------------------------------------------------------------------------------------------------------
struct SrvWin { uint16_t reg, words, off; uint8_t area, wr; };
struct Server {
  uint8_t flags = 0, unit = 1, tx = 0xFF, rx = 0xFF, de = 0xFF, baudIdx = 0, fmt = 0, nWin = 0;
  uint16_t wd = 0, st = 0xFFFF;
  SrvWin win[16];
  const uint8_t *dbd = nullptr; uint16_t nDb = 0;
  bool seen = false; uint32_t lastMs = 0;
  uint32_t cReq = 0, cExc = 0, cBad = 0, cPg = 0;
  enum { F_TCP = 1, F_RTU = 2, F_PUTGET = 4 };
  // t: az 'MBS1' függelék a jelzőbájttól (lásd tplc_vm.h ImageInfo.mbsTab)
  void init(const uint8_t *t, uint8_t count, const uint8_t *dbdTab, uint16_t dbdCount) {
    flags = 0; nWin = 0; seen = false; nDb = 0; dbd = nullptr;
    if (!t) return;
    flags = t[0]; unit = t[1]; wd = t[2] | (t[3] << 8); st = t[4] | (t[5] << 8);
    tx = t[6]; rx = t[7]; de = t[8]; baudIdx = t[9]; fmt = t[10];
    nWin = count > 16 ? 16 : count;
    for (uint8_t i = 0; i < nWin; i++) {
      const uint8_t *e = t + 12 + i * 8;
      win[i].reg = e[0] | (e[1] << 8); win[i].words = e[2] | (e[3] << 8); win[i].area = e[4]; win[i].wr = e[5] & 1; win[i].off = e[6] | (e[7] << 8);
    }
    dbd = dbdTab; nDb = dbdCount;
  }
  bool on() const { return (flags & (F_TCP | F_RTU)) != 0; }
  // felügyelet: 0 = a master a felügyeleti időn belül kérdezett (0 ms = nincs felügyelet), 1 = lejárt, 0xFF = még nem volt kérés
  uint8_t status(uint32_t ms) const { if (!seen) return ST_NODATA; return wd && (uint32_t)(ms - lastMs) > wd ? 1 : 0; }
  // a regiszter memóriacíme (írásnál csak írható területen); false = nincs ilyen
  bool regAddr(uint16_t r, bool wr, uint8_t &area, uint16_t &off) const {
    for (uint8_t i = 0; i < nWin; i++) {
      const SrvWin &w = win[i];
      if (r >= w.reg && r < w.reg + w.words) { if (wr && !w.wr) return false; area = w.area; off = (uint16_t)(w.off + (r - w.reg) * 2); return true; }
    }
    return false;
  }
  template <class Mem> uint8_t *bytes(Mem &mem, uint8_t area, uint16_t off, uint16_t n) {
    uint16_t size; uint8_t *m = mem.area(area, size);
    return m && (uint32_t)off + n <= size ? m + off : nullptr;
  }
  // Modbus PDU feldolgozása; visszatérés: a válasz-PDU hossza (out legalább 2 + 250 bájt)
  template <class Mem> uint16_t process(const uint8_t *p, uint16_t len, uint8_t *out, Mem &mem, uint32_t ms) {
    if (!len) return 0;
    cReq++; seen = true; lastMs = ms;
    uint8_t fc = p[0];
    auto ex = [&](uint8_t code) -> uint16_t { cExc++; out[0] = (uint8_t)(fc | 0x80); out[1] = code; return 2; };
    auto R = [&](int k) { return (uint16_t)(p[k] << 8 | p[k + 1]); };
    if (fc == 3 || fc == 4) {
      if (len != 5) return ex(3);
      uint16_t a = R(1), q = R(3);
      if (q < 1 || q > 125) return ex(3);
      for (uint16_t k = 0; k < q; k++) { uint8_t ar = 0; uint16_t off = 0; if (!regAddr((uint16_t)(a + k), false, ar, off)) return ex(2); uint8_t *m = bytes(mem, ar, off, 2); if (!m) return ex(4); out[2 + k * 2] = m[0]; out[3 + k * 2] = m[1]; }
      out[0] = fc; out[1] = (uint8_t)(q * 2);
      return (uint16_t)(2 + q * 2);
    }
    if (fc == 6 || fc == 16) {
      uint16_t a = R(1), q; const uint8_t *v;
      if (fc == 6) { if (len != 5) return ex(3); q = 1; v = p + 3; }
      else { if (len < 6) return ex(3); q = R(3); if (q < 1 || q > 123 || p[5] != q * 2 || len != 6 + q * 2) return ex(3); v = p + 6; }
      for (uint16_t k = 0; k < q; k++) { uint8_t ar = 0; uint16_t off = 0; if (!regAddr((uint16_t)(a + k), true, ar, off) || !bytes(mem, ar, off, 2)) return ex(2); }
      for (uint16_t k = 0; k < q; k++) { uint8_t ar = 0; uint16_t off = 0; regAddr((uint16_t)(a + k), true, ar, off); uint8_t *m = bytes(mem, ar, off, 2); m[0] = v[k * 2]; m[1] = v[k * 2 + 1]; }
      if (fc == 6) { memcpy(out, p, 5); return 5; }
      out[0] = 16; memcpy(out + 1, p + 1, 4);
      return 5;
    }
    if (fc == FC_GET || fc == FC_PUT) {
      if (!(flags & F_PUTGET)) return ex(1);
      if (len < 7) return ex(3);
      // bitátvitel (fw 0.9.1): a terület bájtja 0x80 | bit << 4 | terület, hossz 1, az adat 0/1 (a core.js mbServe párja)
      bool bitMode = (p[1] & 0x80) != 0; uint8_t bit = (p[1] >> 4) & 7;
      uint8_t area = bitMode ? (uint8_t)(p[1] & 0x0F) : p[1], n = p[6]; uint16_t db = R(2), off = R(4);
      if (bitMode && n != 1) return ex(3);
      if (n < 1 || n > 222 || (fc == FC_PUT && len != 7 + n) || (fc == FC_GET && len != 7)) return ex(3);
      uint32_t base = 0, size = 0; bool found = false;
      if (area <= 2) { uint16_t sz; if (mem.area(area, sz)) { size = sz; found = true; } }   // I, Q, M
      else if (area == 6) for (uint16_t i = 0; i < nDb && dbd; i++) { const uint8_t *e = dbd + i * 6; if ((e[0] | (e[1] << 8)) == db) { base = e[2] | (e[3] << 8); size = e[4] | (e[5] << 8); found = true; break; } }
      if (!found || (uint32_t)off + n > size) return ex(2);
      uint8_t *m = bytes(mem, area, (uint16_t)(base + off), n);
      if (!m) return ex(2);
      cPg++;
      if (bitMode) {
        if (fc == FC_GET) { out[0] = FC_GET; out[1] = 1; out[2] = (uint8_t)((m[0] >> bit) & 1); return 3; }
        if (area != 2 && area != 6) return ex(2);
        if (p[7] & 1) m[0] |= (uint8_t)(1 << bit); else m[0] &= (uint8_t)~(1 << bit);
        memcpy(out, p, 7);
        return 7;
      }
      if (fc == FC_GET) { out[0] = FC_GET; out[1] = n; memcpy(out + 2, m, n); return (uint16_t)(2 + n); }
      if (area != 2 && area != 6) return ex(2);
      memcpy(m, p + 7, n);
      memcpy(out, p, 7);
      return 7;
    }
    return ex(1);
  }
  // Modbus RTU keret (cím + PDU + CRC) feldolgozása; visszatérés: a válaszkeret hossza CRC-vel (0 = nincs válasz:
  // más címnek szól, üzenetszórás, hibás CRC)
  template <class Mem> uint16_t rtu(const uint8_t *f, uint16_t n, uint8_t *out, Mem &mem, uint32_t ms) {
    if (n < 4) return 0;
    uint16_t c = crc(f, (uint16_t)(n - 2));
    if (f[n - 2] != (c & 0xFF) || f[n - 1] != (c >> 8)) { cBad++; return 0; }
    if (f[0] != unit && f[0] != 0) return 0;
    uint16_t r = process(f + 1, (uint16_t)(n - 3), out + 1, mem, ms);
    if (f[0] == 0 || !r) return 0;
    out[0] = unit;
    uint16_t c2 = crc(out, (uint16_t)(r + 1));
    out[r + 1] = c2 & 0xFF; out[r + 2] = c2 >> 8;
    return (uint16_t)(r + 3);
  }
};

}  // namespace tmb
