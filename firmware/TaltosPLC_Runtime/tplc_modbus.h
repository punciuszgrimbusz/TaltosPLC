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
#pragma once
#include <stdint.h>
#include <string.h>

namespace tmb {

static const uint8_t MAX_ITEMS = 16, MAX_QTY = 32;
static const uint8_t ST_OK = 0, ST_TIMEOUT = 1, ST_BADFRAME = 2, ST_NODATA = 0xFF;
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
};

struct Master {
  Item it[MAX_ITEMS];
  uint8_t n, cur, fmt;
  uint32_t baud, charUs, gapUs, timeoutUs;
  bool busy, echoPending;
  int8_t echo;                   // -1 = még nem tudjuk, 0 = nincs visszhang, 1 = a saját adásunk is visszajön (RE → GND)
  uint8_t tx[48], txLen, rx[96], rxLen;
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
    for (uint8_t i = 0; i < n; i++) {
      const uint8_t *e = tab + i * 11;
      Item &t = it[i];
      t.slave = e[0]; t.fc = e[1]; t.reg = e[2] | (e[3] << 8); t.qty = e[4];
      t.off = e[5] | (e[6] << 8); t.st = e[7] | (e[8] << 8); t.per = e[9] | (e[10] << 8);
      if (t.qty < 1) t.qty = 1;
      if (t.qty > MAX_QTY) t.qty = MAX_QTY;
      t.nextMs = 0; t.sent = 0; t.fails = 0;
      if (t.st < 64) shadow[t.st] = ST_NODATA;
    }
    lastErrItem = 0xFF; evItem = 0xFF;
    memset(lastSt, ST_NODATA, sizeof lastSt);
  }
  static bool isWrite(const Item &t) { return t.fc == 6 || t.fc == 16; }
  uint16_t dataBytes(const Item &t) const { return (uint16_t)(t.fc == 6 ? 2 : t.qty * 2); }

  // a ciklus elején: a Modbus-bájtok átmásolása a folyamattükörbe
  void apply(uint8_t *I, uint16_t sizeI) const {
    for (uint8_t i = 0; i < n; i++) {
      const Item &t = it[i];
      if (!isWrite(t)) { uint16_t k = dataBytes(t); if (t.off + k <= sizeI && t.off + k <= 64) memcpy(I + t.off, shadow + t.off, k); }
      if (t.st < sizeI && t.st < 64) I[t.st] = shadow[t.st];
    }
  }

  void finish(uint8_t i, uint8_t status, uint32_t us, uint32_t ms) {
    Item &t = it[i];
    if (t.st < 64) shadow[t.st] = status;
    if (status == ST_OK) cOk++;
    else { if (status == ST_TIMEOUT) cTimeout++; else if (status == ST_BADFRAME) cBad++; else cExc++; lastErrItem = i; lastErr = status; }
    if (status == ST_OK && isWrite(t)) t.sent = 1;
    if (lastSt[i] != status) { evItem = i; evSt = status; evPrev = lastSt[i]; lastSt[i] = status; }
    // a nem válaszoló eszközt 3 időtúllépés után legfeljebb 5 s-onként kérdezi – a többi tétel ne lassuljon le
    if (status == ST_TIMEOUT) { if (t.fails < 255) t.fails++; } else t.fails = 0;
    t.nextMs = ms + (t.fails >= 3 && t.per < 5000 ? 5000 : t.per);
    busy = false; lastEndUs = us;
    cur = (uint8_t)((i + 1) % n);
  }

  template <class P> void start(uint8_t i, P &port, const uint8_t *Q, uint32_t us) {
    Item &t = it[i];
    uint8_t *f = tx; uint8_t k = 0;
    f[k++] = t.slave; f[k++] = t.fc; f[k++] = t.reg >> 8; f[k++] = t.reg & 0xFF;
    if (t.fc == 3 || t.fc == 4) { f[k++] = 0; f[k++] = t.qty; }
    else if (t.fc == 6) { f[k++] = Q[t.off]; f[k++] = Q[t.off + 1]; memcpy(qLast + t.off, Q + t.off, 2); }
    else { f[k++] = 0; f[k++] = t.qty; f[k++] = (uint8_t)(t.qty * 2); memcpy(f + k, Q + t.off, t.qty * 2); memcpy(qLast + t.off, Q + t.off, t.qty * 2); k += t.qty * 2; }
    uint16_t c = crc(f, k); f[k++] = c & 0xFF; f[k++] = c >> 8;   // a Modbus CRC-je alacsony bájttal kezdődik
    txLen = k;
    while (port.available() > 0) port.read();                    // régi, kósza bájtok eldobása
    port.write(tx, txLen);
    rxLen = 0; sentUs = us; busy = true; echoPending = echo != 0; cur = i;
  }

  // nem blokkoló lépés; run = a CPU RUN-ban van (csak ekkor ír)
  template <class P> void poll(P &port, uint32_t us, uint32_t ms, const uint8_t *Q, bool run) {
    if (!n) return;
    if (!busy) {
      if ((uint32_t)(us - lastEndUs) < gapUs) return;
      for (uint8_t k = 0; k < n; k++) {
        uint8_t i = (uint8_t)((cur + k) % n);
        Item &t = it[i];
        bool due = (int32_t)(ms - t.nextMs) >= 0;
        if (isWrite(t)) {
          if (!run || t.off + dataBytes(t) > 64) continue;
          if (!t.sent || memcmp(Q + t.off, qLast + t.off, dataBytes(t)) != 0) due = true;   // változás → azonnal
        }
        if (due) { start(i, port, Q, us); return; }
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
        if (t.fc == 6 && echo < 0 && rxLen < (uint8_t)(2 * txLen)) ambiguous = true;
        else { memmove(rx, rx + txLen, rxLen - txLen); rxLen -= txLen; echoPending = false; echo = 1; }
      } else ambiguous = true;   // a visszhang még érkezik
    }
    uint32_t el = us - sentUs;
    uint32_t limit = timeoutUs + (uint32_t)txLen * charUs;
    if (!ambiguous && !echoPending && rxLen >= 5 && rx[1] == (t.fc | 0x80)) {
      uint16_t c = crc(rx, 3);
      if (rx[0] == t.slave && rx[3] == (c & 0xFF) && rx[4] == (c >> 8)) finish(cur, (uint8_t)(0x80 | (rx[2] & 0x7F)), us, ms);
      else finish(cur, ST_BADFRAME, us, ms);
      return;
    }
    uint16_t need = (t.fc == 3 || t.fc == 4) ? (uint16_t)(5 + t.qty * 2) : 8;
    if (!ambiguous && !echoPending && rxLen >= need) {
      uint16_t c = crc(rx, need - 2);
      bool ok = rx[0] == t.slave && rx[1] == t.fc && rx[need - 2] == (c & 0xFF) && rx[need - 1] == (c >> 8);
      if (ok && (t.fc == 3 || t.fc == 4)) ok = rx[2] == t.qty * 2;
      if (ok && t.fc == 6) ok = memcmp(rx, tx, 6) == 0;
      if (ok && t.fc == 16) ok = rx[2] == tx[2] && rx[3] == tx[3] && rx[4] == 0 && rx[5] == t.qty;
      if (ok && (t.fc == 3 || t.fc == 4) && t.off + t.qty * 2 <= 64) memcpy(shadow + t.off, rx + 3, t.qty * 2);
      finish(cur, ok ? ST_OK : ST_BADFRAME, us, ms);
      return;
    }
    if (el > limit) {
      // 06-os írás ismeretlen visszhanggal: pontosan egy kérésnyi, azonos bájt jött → elfogadjuk válasznak
      if (ambiguous && t.fc == 6 && rxLen == txLen) { finish(cur, ST_OK, us, ms); return; }
      finish(cur, rxLen ? ST_BADFRAME : ST_TIMEOUT, us, ms);
    }
  }
};

}  // namespace tmb
