// TaltosPLC Runtime – hálózati HMI-mag: hitelesítés, munkamenetek, HMI-változók engedélyezése.
// Tiszta logika (nincs benne WiFi/HTTP), ezért PC-n is fordítható és tesztelhető.
//
// Biztonsági elvek:
//  - felhasználó nélkül a hálózati HMI tiltott (a felhasználókat csak USB-n lehet beállítani)
//  - jelszó soha nem utazik és nem tárolódik: a PLC csak H = SHA256(hex(só) ":" jelszó)-t tárol,
//    a bejelentkezés kihívás–válasz: R = SHA256(nonce ":" hex(H)), a nonce egyszer használható
//  - szerepkörök: 1 = megfigyelő (csak olvas), 2 = kezelő (írhat), 3 = mérnök
//  - a hálózatról CSAK a letöltött HMI-ben szereplő változók olvashatók, és csak az írhatónak jelöltek
//    (M vagy DB terület) írhatók – a program, a RUN/STOP, a kimenetek közvetlenül nem érhetők el
//  - sikertelen bejelentkezések után zárolás, munkamenet-lejárat, korlátozott kérésméret
//  - mérnöki hozzáférés (0.6.0, programletöltés WiFin): csak ha USB-n bekapcsolták, és csak mérnök szerepkörrel; a végrehajtás a
//    firmware-ben (engHandle) van, a mag csak a munkamenetet adja és a /api/hello-ban jelzi, hogy elérhető-e
//  - megbízható gépek (0.7.0): a WiFi, a felhasználók, a hálózatkeresés és a firmware-frissítés hálózaton csak olyan gépről
//    mehet, amelyet USB-n (fizikai hozzáféréssel) párosítottak: a gép 256 bites kulcsát a PLC a /trust.bin-ben tárolja, a gép
//    minden kérését HMAC-SHA256-tal aláírja (a munkamenet tokenjéhez és egy növekvő sorszámhoz kötve – visszajátszás és ellopott
//    token ellen), a titkos adatot (WiFi-jelszó) a kulcsból képzett kulcsfolyammal titkosítja. Új gépet hálózatról nem lehet
//    felvenni, csak USB-n; visszavonni USB-n és megbízható gépről is lehet.
//  - védelmi szint (0.7.0, mint az ipari CPU-k hozzáférési szintjei): alapból TELJES VÉDELEM (a fentiek). Oktatási célra USB-n
//    (vagy megbízható gépről) „védelem nélkül” mód kapcsolható: ekkor bármilyen név/jelszó mérnökként lép be, a mérnöki hozzáférés
//    és minden beállítás megbízható gép nélkül is elérhető. Csak elszigetelt oktatási hálózaton!
// Licenc: MIT
#pragma once
#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>

namespace tnet {

// ---------------------------------------------------------------- SHA-256
struct Sha256 {
  uint32_t h[8]; uint8_t buf[64]; uint64_t bits; uint8_t n;
  static uint32_t ror(uint32_t x, int r) { return (x >> r) | (x << (32 - r)); }
  void init() {
    static const uint32_t iv[8] = { 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19 };
    memcpy(h, iv, sizeof h); bits = 0; n = 0;
  }
  void block(const uint8_t *p) {
    static const uint32_t K[64] = {
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
      0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
      0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2 };
    uint32_t w[64];
    for (int i = 0; i < 16; i++) w[i] = (uint32_t)p[i * 4] << 24 | (uint32_t)p[i * 4 + 1] << 16 | (uint32_t)p[i * 4 + 2] << 8 | p[i * 4 + 3];
    for (int i = 16; i < 64; i++) {
      uint32_t s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >> 3), s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (int i = 0; i < 64; i++) {
      uint32_t S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25), ch = (e & f) ^ (~e & g), t1 = hh + S1 + ch + K[i] + w[i];
      uint32_t S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = S0 + mj;
      hh = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  void update(const uint8_t *p, size_t len) {
    for (size_t i = 0; i < len; i++) { buf[n++] = p[i]; bits += 8; if (n == 64) { block(buf); n = 0; } }
  }
  void final(uint8_t out[32]) {
    uint64_t b = bits;
    uint8_t one = 0x80, zero = 0;
    update(&one, 1);
    while (n != 56) update(&zero, 1);
    uint8_t len[8];
    for (int i = 0; i < 8; i++) len[i] = (uint8_t)(b >> (56 - 8 * i));
    update(len, 8);
    for (int i = 0; i < 8; i++) { out[i * 4] = h[i] >> 24; out[i * 4 + 1] = h[i] >> 16; out[i * 4 + 2] = h[i] >> 8; out[i * 4 + 3] = h[i]; }
  }
};
inline void sha256(const uint8_t *p, size_t n, uint8_t out[32]) { Sha256 s; s.init(); s.update(p, n); s.final(out); }
// HMAC-SHA256 32 bájtos kulccsal, a szöveg több részletben (a részek egymás után fűzve)
inline void hmac32(const uint8_t key[32], const char *const *parts, const size_t *lens, int np, uint8_t out[32]) {
  uint8_t k[64]; Sha256 s;
  for (int i = 0; i < 64; i++) k[i] = (i < 32 ? key[i] : 0) ^ 0x36;
  s.init(); s.update(k, 64); for (int i = 0; i < np; i++) s.update((const uint8_t *)parts[i], lens[i]);
  uint8_t in[32]; s.final(in);
  for (int i = 0; i < 64; i++) k[i] = (i < 32 ? key[i] : 0) ^ 0x5c;
  s.init(); s.update(k, 64); s.update(in, 32); s.final(out);
}
inline void toHex(const uint8_t *p, size_t n, char *out) {
  static const char *H = "0123456789abcdef";
  for (size_t i = 0; i < n; i++) { out[i * 2] = H[p[i] >> 4]; out[i * 2 + 1] = H[p[i] & 15]; }
  out[n * 2] = 0;
}
inline int hexVal(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
inline bool fromHex(const char *s, size_t nBytes, uint8_t *out) {
  for (size_t i = 0; i < nBytes; i++) {
    int a = hexVal(s[i * 2]), b = hexVal(s[i * 2 + 1]);
    if (a < 0 || b < 0) return false;
    out[i] = (uint8_t)(a << 4 | b);
  }
  return true;
}
// A Studio oldalai, amelyek bekapcsolt mérnöki hozzáféréskor (CORS) olvashatják az API válaszait: a GitHub Pages-en futó webes
// változat, az asztali alkalmazás (file:// → „null” vagy „file://”) és a helyi fejlesztői kiszolgáló. Más weboldal nem.
inline bool corsOk(const char *o) {
  if (!strcmp(o, "https://punciuszgrimbusz.github.io") || !strcmp(o, "null") || !strcmp(o, "file://")) return true;
  static const char *loc[] = { "http://localhost", "http://127.0.0.1" };
  for (const char *p : loc) {
    size_t l = strlen(p);
    if (!strncmp(o, p, l) && (o[l] == 0 || o[l] == ':')) return true;
  }
  return false;
}
// időben állandó összehasonlítás (nem árulja el, hányadik karakternél tér el)
inline bool ctEq(const char *a, const char *b, size_t n) { uint8_t d = 0; for (size_t i = 0; i < n; i++) d |= (uint8_t)(a[i] ^ b[i]); return d == 0; }

// ---------------------------------------------------------------- adatszerkezetek
enum Role : uint8_t { R_NONE = 0, R_VIEW = 1, R_OPERATE = 2, R_ADMIN = 3 };
static const uint8_t MAX_USERS = 8, MAX_SESSIONS = 6, MAX_NONCES = 8;
static const uint16_t MAX_TAGS = 512, MAX_REQ_TAGS = 128;
static const uint32_t SESSION_IDLE_MS = 30UL * 60 * 1000, SESSION_MAX_MS = 12UL * 3600 * 1000, NONCE_MS = 60000;
static const uint8_t LOCK_FAILS = 5; static const uint32_t LOCK_MS = 60000, FAIL_WINDOW_MS = 300000;

struct User { char name[17]; uint8_t salt[16]; uint8_t hash[32]; uint8_t role; };
struct Tag { uint8_t area, bit, size, flags; uint16_t off; };   // bit = 0xFF: nem bit; flags bit0 = írható
struct Session { char tok[33]; uint8_t role, user; uint32_t born, last; bool used; uint32_t wrAt; uint8_t wrTok; uint32_t seq; };   // wr*: írási gyakoriság-korlát, seq: az utolsó aláírt kérés sorszáma
// megbízható gép (0.7.0): azonosító, név (a Studio adja, csak tájékoztató), 256 bites kulcs
static const uint8_t MAX_TRUST = 8, TRUST_REC = 4 + 24 + 32;
struct Trust { uint8_t id[4]; char name[25]; uint8_t key[32]; };
struct Nonce { char v[33]; uint32_t t; bool used; };

// VM-hozzáférés egy „munka” formájában: a firmware a ciklushatáron hajtja végre (konzisztens kép)
enum JobOp : uint8_t { J_READ = 1, J_WRITE = 2 };
// Írási gyakoriság-korlát munkamenetenként (0.3.5): 5 írás/s, legfeljebb 8 egymás után (0.3.6-tól; a HMI-oldal 5-öt használ,
// a különbség tartalék az időzítési eltérésre); a többit a PLC eldobja (429), így egy „csépelt” vagy beragadt kezelő sem tudja
// elárasztani a PLC-t, és nem gyűlik fel percekre való gombnyomás.
static const uint8_t WRITE_BURST = 8;
static const uint32_t WRITE_EVERY_MS = 200;
struct Job { uint8_t op; uint16_t n; Tag t[MAX_REQ_TAGS]; uint8_t data[MAX_REQ_TAGS * 4]; uint16_t len; bool ok; };
struct PlcIO {
  virtual bool ready() { return true; }                // a postafiók szabad-e
  virtual bool run(Job &j) = 0;                       // false: nem sikerült (időtúllépés / hibás cím)
  virtual void state(char *out, size_t n) = 0;        // „RUN\nciklus_us\nnév\nhiba”
  virtual ~PlcIO() {}
};

struct Resp {
  int code = 200; const char *ctype = "text/plain; charset=utf-8";
  char body[2048]; uint16_t len = 0;
  const char *file = nullptr;                          // statikus fájl kiszolgálása (a firmware küldi)
  void set(int c, const char *s) { code = c; size_t l = strlen(s); if (l > sizeof body - 1) l = sizeof body - 1; memcpy(body, s, l); body[l] = 0; len = (uint16_t)l; }
};

// ---------------------------------------------------------------- mag
struct Core {
  User users[MAX_USERS]; uint8_t userCount = 0;
  Tag tags[MAX_TAGS]; uint16_t tagCount = 0; bool hmiLoaded = false; bool hmiPage = false;
  Session ses[MAX_SESSIONS]; Nonce non[MAX_NONCES];
  uint8_t fails = 0; uint32_t lastFail = 0, lockUntil = 0; uint16_t failTotal = 0; bool locked = false;
  uint8_t secret[16];
  uint32_t (*now)() = nullptr;
  void (*rnd)(uint8_t *, size_t) = nullptr;
  Job job;                                              // statikus: a hálózati taszk egyszerre egy kérést szolgál ki
  uint16_t engMax = 0;                                  // mérnöki hozzáférés: egy kérés legnagyobb adatrésze (0 = kikapcsolva)
  bool open = false;                                    // 0.7.0: védelem nélküli (oktatási) mód
  // 0.6.1: azonosító az elérhető eszközök kereséséhez (a /api/hello 5.–7. sora: gépnév, lapka, firmware) és a LED-villogtatás
  // kérése (POST /api/ident, nyilvános – mint az ipari CPU-k „LED villogtatása”; legfeljebb másodpercenként egyszer)
  char ident[80] = { 0 };
  volatile bool identReq = false;
  uint32_t identLast = 0;
  // megbízható gépek (0.7.0): a tábla a kupacon (a klasszikus ESP32 statikus DRAM-ja szűkös), csak ha van bejegyzés
  Trust *trust = nullptr; uint8_t trustCount = 0;

  void begin(uint32_t (*nowFn)(), void (*rndFn)(uint8_t *, size_t)) {
    now = nowFn; rnd = rndFn; rnd(secret, sizeof secret);
    memset(ses, 0, sizeof ses); memset(non, 0, sizeof non);
  }
  void clearSessions() { memset(ses, 0, sizeof ses); }

  // users.bin: 'TUS1' db(u8) db×(név[16] só[16] hash[32] szerep u8)
  static bool checkUsers(const uint8_t *p, size_t n) {
    if (n < 5 || memcmp(p, "TUS1", 4) != 0) return false;
    uint8_t c = p[4];
    if (c > MAX_USERS || n != 5u + c * 65u) return false;
    for (uint8_t i = 0; i < c; i++) {
      const uint8_t *e = p + 5 + i * 65;
      if (!e[0] || e[64] < R_VIEW || e[64] > R_ADMIN) return false;
      for (uint8_t j = 0; j < i; j++) if (!memcmp(e, p + 5 + j * 65, 16)) return false;   // egyedi nevek
    }
    return true;
  }
  bool loadUsers(const uint8_t *p, size_t n) {
    userCount = 0;
    if (!checkUsers(p, n)) return false;
    uint8_t c = p[4];
    for (uint8_t i = 0; i < c; i++) {
      const uint8_t *e = p + 5 + i * 65;
      User &u = users[i];
      memset(u.name, 0, sizeof u.name); memcpy(u.name, e, 16);
      memcpy(u.salt, e + 16, 16); memcpy(u.hash, e + 32, 32); u.role = e[64];
      if (!u.name[0] || u.role < R_VIEW || u.role > R_ADMIN) { userCount = 0; return false; }
    }
    userCount = c;
    return true;
  }
  // hmi.tags: 'HTG1' db(u16 LE) db×(terület, eltolás lo, hi, bit, méret, jelzők)
  bool loadTags(const uint8_t *p, size_t n) {
    tagCount = 0; hmiLoaded = false;
    if (n < 6 || memcmp(p, "HTG1", 4) != 0) return false;
    uint16_t c = p[4] | (p[5] << 8);
    if (c > MAX_TAGS || n != 6u + c * 6u) return false;
    for (uint16_t i = 0; i < c; i++) {
      const uint8_t *e = p + 6 + i * 6;
      Tag &t = tags[i];
      t.area = e[0]; t.off = e[1] | (e[2] << 8); t.bit = e[3]; t.size = e[4]; t.flags = e[5];
      bool areaOk = t.area == 0 || t.area == 1 || t.area == 2 || t.area == 6;                     // I, Q, M, D
      bool sizeOk = t.bit != 0xFF ? t.bit < 8 : (t.size == 1 || t.size == 2 || t.size == 4);
      if (!areaOk || !sizeOk) return false;
      if ((t.flags & 1) && !(t.area == 2 || t.area == 6)) return false;                            // írni csak M-et és DB-t
    }
    tagCount = c; hmiLoaded = true;
    return true;
  }

  // ---------- megbízható gépek (0.7.0)
  // trust.bin: 'TTR1' db(u8) db×(azonosító[4] név[24] kulcs[32])
  static bool checkTrust(const uint8_t *p, size_t n) {
    if (n < 5 || memcmp(p, "TTR1", 4) != 0) return false;
    uint8_t c = p[4];
    if (c > MAX_TRUST || n != 5u + c * TRUST_REC) return false;
    for (uint8_t i = 0; i < c; i++) for (uint8_t j = 0; j < i; j++) if (!memcmp(p + 5 + i * TRUST_REC, p + 5 + j * TRUST_REC, 4)) return false;   // egyedi azonosítók
    return true;
  }
  bool loadTrust(const uint8_t *p, size_t n) {
    trustCount = 0;
    if (!checkTrust(p, n)) return false;
    uint8_t c = p[4];
    if (c && !trust) trust = (Trust *)calloc(MAX_TRUST, sizeof(Trust));
    if (c && !trust) return false;
    for (uint8_t i = 0; i < c; i++) {
      const uint8_t *e = p + 5 + i * TRUST_REC;
      Trust &t = trust[i];
      memcpy(t.id, e, 4); memset(t.name, 0, sizeof t.name); memcpy(t.name, e + 4, 24); memcpy(t.key, e + 28, 32);
    }
    trustCount = c;
    return true;
  }
  // a tábla módosítása fájlképen (a firmware így írja vissza): új vagy azonos azonosítójú bejegyzés cseréje; false = megtelt / hibás
  static bool trustFileAdd(uint8_t *p, size_t &n, const uint8_t id[4], const char *name, const uint8_t key[32]) {
    if (!checkTrust(p, n)) { memcpy(p, "TTR1", 4); p[4] = 0; n = 5; }
    uint8_t c = p[4], at = c;
    for (uint8_t i = 0; i < c; i++) if (!memcmp(p + 5 + i * TRUST_REC, id, 4)) { at = i; break; }
    if (at == c) { if (c >= MAX_TRUST) return false; p[4] = ++c; n = 5u + c * TRUST_REC; }
    uint8_t *e = p + 5 + at * TRUST_REC;
    memcpy(e, id, 4); memset(e + 4, 0, 24); strncpy((char *)e + 4, name, 24); memcpy(e + 28, key, 32);
    return true;
  }
  // azonosító törlése (FF FF FF FF = mind); visszatérés: törölt bejegyzések száma
  static uint8_t trustFileDel(uint8_t *p, size_t &n, const uint8_t id[4]) {
    if (!checkTrust(p, n)) { memcpy(p, "TTR1", 4); p[4] = 0; n = 5; return 0; }
    bool all = id[0] == 0xFF && id[1] == 0xFF && id[2] == 0xFF && id[3] == 0xFF;
    uint8_t c = p[4], w = 0, del = 0;
    for (uint8_t i = 0; i < c; i++) {
      uint8_t *e = p + 5 + i * TRUST_REC;
      if (all || !memcmp(e, id, 4)) { del++; continue; }
      if (w != i) memmove(p + 5 + w * TRUST_REC, e, TRUST_REC);
      w++;
    }
    p[4] = w; n = 5u + w * TRUST_REC;
    return del;
  }
  // Aláírt mérnöki kérés: „S:<azonosító 8 hex>:<sorszám>:<titkosítva 0/1>:<HMAC 64 hex>:<adat hex>”
  // HMAC = HMAC-SHA256(kulcs, token ":" azonosító ":" sorszám ":" titkosítva ":" adat-hex) – a token a PLC véletlen
  // munkamenet-azonosítója, így más munkamenetben (és másik PLC-n) a kérés nem játszható vissza; a sorszámnak munkamenetenként
  // nőnie kell. Titkosítva: adat = nyílt ⊕ kulcsfolyam, i. blokk = SHA256(kulcs "E:" token ":" sorszám ":" i).
  // Visszatérés: 0 rendben (out/outN = a nyílt kérés, idx = a megbízható gép sorszáma), különben HTTP-kód és msg.
  int openSigned(Session *s, const char *tok, const char *b, size_t blen, uint8_t *out, size_t maxOut, uint16_t &outN, int &idx, const char *&msg) {
    idx = -1; outN = 0;
    // mezők szétválasztása
    const char *f[5]; size_t fl[5]; int nf = 0; size_t st = 2;
    if (blen < 2 || b[0] != 'S' || b[1] != ':') { msg = "Hibás kérés"; return 400; }
    for (size_t i = 2; i <= blen && nf < 5; i++) {
      if (i == blen || (b[i] == ':' && nf < 4)) { f[nf] = b + st; fl[nf] = i - st; nf++; st = i + 1; }
    }
    if (nf != 5 || fl[0] != 8 || fl[1] < 1 || fl[1] > 9 || fl[2] != 1 || fl[3] != 64 || (fl[4] & 1) || fl[4] / 2 > maxOut || fl[4] < 2) { msg = "Hibás aláírt kérés"; return 400; }
    uint8_t id[4];
    if (!fromHex(f[0], 4, id)) { msg = "Hibás aláírt kérés"; return 400; }
    uint32_t seq = 0;
    for (size_t i = 0; i < fl[1]; i++) { char c = f[1][i]; if (c < '0' || c > '9') { msg = "Hibás aláírt kérés"; return 400; } seq = seq * 10 + (uint32_t)(c - '0'); }
    char enc = f[2][0];
    if (enc != '0' && enc != '1') { msg = "Hibás aláírt kérés"; return 400; }
    for (uint8_t i = 0; i < trustCount; i++) if (!memcmp(trust[i].id, id, 4)) { idx = i; break; }
    if (idx < 0) { msg = "Ez a gép nem megbízható ezen a PLC-n (vagy visszavonták) – párosítsd újra USB-n (Hálózati és biztonsági beállítások → Megbízható gépek)."; return 403; }
    const uint8_t *key = trust[idx].key;
    const char *parts[9] = { tok, ":", f[0], ":", f[1], ":", f[2], ":", f[4] };
    size_t lens[9] = { 32, 1, 8, 1, fl[1], 1, 1, 1, fl[4] };
    uint8_t mac[32]; hmac32(key, parts, lens, 9, mac);
    char mh[65]; toHex(mac, 32, mh);
    char got[65]; for (int i = 0; i < 64; i++) { char c = f[3][i]; got[i] = (c >= 'A' && c <= 'F') ? (char)(c + 32) : c; } got[64] = 0;
    if (!ctEq(mh, got, 64)) { idx = -1; msg = "Hibás aláírás – a kérés nem a megbízható géptől jött"; return 403; }
    if (seq <= s->seq) { idx = -1; msg = "Elavult (visszajátszott) kérés"; return 403; }
    outN = (uint16_t)(fl[4] / 2);
    if (!fromHex(f[4], outN, out)) { idx = -1; msg = "Hibás aláírt kérés"; return 400; }
    if (enc == '1') {
      char sq[12]; memcpy(sq, f[1], fl[1]); sq[fl[1]] = 0;
      for (uint16_t o = 0, blk = 0; o < outN; o += 32, blk++) {
        char bs[8]; int bl = snprintf(bs, sizeof bs, "%u", (unsigned)blk);
        Sha256 h; h.init(); h.update(key, 32); h.update((const uint8_t *)"E:", 2); h.update((const uint8_t *)tok, 32); h.update((const uint8_t *)":", 1);
        h.update((const uint8_t *)sq, fl[1]); h.update((const uint8_t *)":", 1); h.update((const uint8_t *)bs, (size_t)bl);
        uint8_t ks[32]; h.final(ks);
        for (uint16_t j = 0; j < 32 && o + j < outN; j++) out[o + j] ^= ks[j];
      }
    }
    s->seq = seq;
    return 0;
  }

  // ---------- munkamenetek
  Session *session(const char *tok) {
    if (!tok || strlen(tok) != 32) return nullptr;
    uint32_t t = now();
    for (auto &s : ses) {
      if (!s.used) continue;
      if (t - s.last > SESSION_IDLE_MS || t - s.born > SESSION_MAX_MS) { s.used = false; continue; }
      if (ctEq(s.tok, tok, 32)) { s.last = t; return &s; }
    }
    return nullptr;
  }
  Session *newSession(uint8_t role, uint8_t user) {
    Session *pick = nullptr;
    uint32_t t = now();
    for (auto &s : ses) if (!s.used || t - s.last > SESSION_IDLE_MS) { pick = &s; break; }
    if (!pick) { pick = &ses[0]; for (auto &s : ses) if (s.last < pick->last) pick = &s; }   // a legrégebben használt kiesik
    uint8_t r[16]; rnd(r, 16); toHex(r, 16, pick->tok);
    pick->role = role; pick->user = user; pick->born = pick->last = t; pick->used = true; pick->wrAt = t; pick->wrTok = WRITE_BURST; pick->seq = 0;
    return pick;
  }
  uint8_t sessionCount() { uint8_t c = 0; uint32_t t = now(); for (auto &s : ses) if (s.used && t - s.last <= SESSION_IDLE_MS) c++; return c; }

  // ismeretlen felhasználóhoz is állandó „ál-só”, hogy a válaszból ne derüljön ki, létezik-e
  void saltFor(const char *name, uint8_t out[16]) {
    for (uint8_t i = 0; i < userCount; i++) if (strcmp(users[i].name, name) == 0) { memcpy(out, users[i].salt, 16); return; }
    Sha256 s; s.init(); s.update(secret, 16); s.update((const uint8_t *)name, strlen(name)); uint8_t h[32]; s.final(h); memcpy(out, h, 16);
  }

  bool isLocked() {
    uint32_t t = now();
    if (locked && (int32_t)(t - lockUntil) >= 0) { locked = false; fails = 0; }
    return locked;
  }
  void noteFail() {
    uint32_t t = now();
    if (fails && t - lastFail > FAIL_WINDOW_MS) fails = 0;
    fails++; failTotal++; lastFail = t;
    if (fails >= LOCK_FAILS) { locked = true; lockUntil = t + LOCK_MS; }
  }

  // ---------- kérés feldolgozása
  // method: 'G' (GET) vagy 'P' (POST); body: szöveg (nem kell 0-val lezárni)
  void handle(char method, const char *path, const char *token, const char *body, size_t blen, Resp &r, PlcIO &io) {
    r.code = 200; r.ctype = "text/plain; charset=utf-8"; r.len = 0; r.body[0] = 0; r.file = nullptr;
    if (blen > 1024) { r.set(413, "Túl nagy kérés"); return; }
    char b[1025]; memcpy(b, body, blen); b[blen] = 0;

    if (method == 'G' && (!strcmp(path, "/") || !strcmp(path, "/index.html"))) {
      if (hmiPage) { r.file = "/hmi.html.gz"; r.ctype = "text/html; charset=utf-8"; return; }
      r.ctype = "text/html; charset=utf-8";
      r.set(200, "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>TaltosPLC</title>"
                 "<body style='font:16px sans-serif;padding:24px'><h2>TaltosPLC</h2><p>Nincs HMI letöltve. "
                 "A TaltosPLC Studióban tervezd meg a HMI-képernyőket, és töltsd le USB-n.</p>");
      return;
    }
    if (method == 'G' && !strcmp(path, "/api/hello")) {
      // nyilvános: csak annyit árul el, hogy van-e beállított felhasználó és HMI
      // 0.6.0: 4. sor = mérnöki hozzáférés (0 = ki, különben egy kérés legnagyobb adatrésze bájtban)
      // 0.6.1: 5.–7. sor = gépnév, lapka, firmware (az elérhető eszközök listájához – a TaltosPLC Studio ebből ismeri fel a PLC-t)
      // 0.7.0: 8. sor = védelem nélküli (oktatási) mód
      snprintf(r.body, sizeof r.body, "TaltosPLC\n%u\n%u\n%u%s%s%s", (userCount || open) ? 1 : 0, hmiLoaded ? 1 : 0, (unsigned)engMax, ident[0] ? "\n" : "", ident,
               ident[0] ? (open ? "\n1" : "\n0") : "");
      r.len = (uint16_t)strlen(r.body); return;
    }
    if (method == 'P' && !strcmp(path, "/api/ident")) {
      uint32_t t = now();
      if (identLast && t - identLast < 1000) { r.set(429, "Túl gyakori kérés"); return; }
      identLast = t | 1; identReq = true;
      r.set(200, "OK"); return;
    }
    if (method == 'P' && !strcmp(path, "/api/nonce")) {
      if (!userCount && !open) { r.set(403, "Nincs felhasználó beállítva – USB-n, a Studióban állítsd be."); return; }
      char name[17] = { 0 }; size_t l = strcspn(b, "\r\n"); if (l > 16) l = 16; memcpy(name, b, l);
      Nonce *pick = &non[0];
      uint32_t t = now();
      for (auto &x : non) { if (!x.used || t - x.t > NONCE_MS) { pick = &x; break; } if (x.t < pick->t) pick = &x; }
      uint8_t rn[16]; rnd(rn, 16); toHex(rn, 16, pick->v); pick->t = t; pick->used = true;
      uint8_t salt[16]; saltFor(name, salt); char sh[33]; toHex(salt, 16, sh);
      snprintf(r.body, sizeof r.body, "%s\n%s", pick->v, sh); r.len = (uint16_t)strlen(r.body);
      return;
    }
    if (method == 'P' && !strcmp(path, "/api/login")) {
      if (open) {   // védelem nélkül: bármilyen név/jelszó mérnökként lép be (a nonce-t sem ellenőrizzük)
        char nm[17] = { 0 }; size_t l = strcspn(b, "\n"); if (l > 16) l = 16; memcpy(nm, b, l);
        Session *s = newSession(R_ADMIN, 0xFF);
        snprintf(r.body, sizeof r.body, "%s\n%u\n%s", s->tok, (unsigned)R_ADMIN, nm[0] ? nm : "oktatas"); r.len = (uint16_t)strlen(r.body);
        return;
      }
      if (!userCount) { r.set(403, "Nincs felhasználó beállítva"); return; }
      if (isLocked()) { r.set(429, "Túl sok sikertelen bejelentkezés – várj egy percet."); return; }
      // név \n nonce \n válasz
      char *p1 = strchr(b, '\n'); char *p2 = p1 ? strchr(p1 + 1, '\n') : nullptr;
      if (!p1 || !p2) { r.set(400, "Hibás kérés"); return; }
      *p1 = 0; *p2 = 0;
      const char *name = b, *nonce = p1 + 1, *resp = p2 + 1;
      if (strlen(nonce) != 32 || strlen(resp) < 64) { noteFail(); r.set(401, "Hibás név vagy jelszó"); return; }
      // a nonce egyszer használható és lejár
      Nonce *nn = nullptr; uint32_t t = now();
      for (auto &x : non) if (x.used && ctEq(x.v, nonce, 32)) { nn = &x; break; }
      if (!nn || t - nn->t > NONCE_MS) { if (nn) nn->used = false; noteFail(); r.set(401, "Lejárt bejelentkezési kísérlet – próbáld újra."); return; }
      nn->used = false;
      int ui = -1;
      for (uint8_t i = 0; i < userCount; i++) if (strcmp(users[i].name, name) == 0) { ui = i; break; }
      bool ok = false;
      if (ui >= 0) {
        char hh[65]; toHex(users[ui].hash, 32, hh);
        Sha256 s; s.init(); s.update((const uint8_t *)nonce, 32); s.update((const uint8_t *)":", 1); s.update((const uint8_t *)hh, 64);
        uint8_t d[32]; s.final(d); char dh[65]; toHex(d, 32, dh);
        ok = ctEq(dh, resp, 64);
      }
      if (!ok) { noteFail(); r.set(401, "Hibás név vagy jelszó"); return; }
      fails = 0;
      Session *s = newSession(users[ui].role, (uint8_t)ui);
      snprintf(r.body, sizeof r.body, "%s\n%u\n%s", s->tok, users[ui].role, users[ui].name); r.len = (uint16_t)strlen(r.body);
      return;
    }

    // ---- innentől bejelentkezés kell
    Session *s = session(token);
    if (!s) { r.set(401, "Bejelentkezés szükséges"); return; }

    if (method == 'P' && !strcmp(path, "/api/logout")) { s->used = false; r.set(200, "OK"); return; }
    if (method == 'G' && !strcmp(path, "/hmi.json")) {
      if (!hmiLoaded) { r.set(404, "Nincs HMI letöltve"); return; }
      r.file = "/hmi.json"; r.ctype = "application/json"; return;
    }
    if (method == 'G' && !strcmp(path, "/api/state")) { io.state(r.body, sizeof r.body); r.len = (uint16_t)strlen(r.body); return; }
    if (method == 'P' && !strcmp(path, "/api/read")) {
      // „3,5,12” → „0001,04d2,41200000”
      if (!io.ready()) { r.set(503, "A PLC foglalt"); return; }
      job.op = J_READ; job.n = 0;
      const char *q = b;
      while (*q) {
        while (*q == ',' || *q == ' ') q++;
        if (!*q) break;
        char *end; long v = strtol(q, &end, 10);
        if (end == q || v < 0 || v >= tagCount || job.n >= MAX_REQ_TAGS) { r.set(400, "Hibás változólista"); return; }
        job.t[job.n++] = tags[v]; q = end;
      }
      if (!job.n) { r.set(200, ""); return; }
      if (!io.run(job) || !job.ok) { r.set(503, "A PLC nem válaszol"); return; }
      size_t w = 0; uint16_t at = 0;
      for (uint16_t i = 0; i < job.n; i++) {
        uint8_t sz = job.t[i].bit != 0xFF ? 1 : job.t[i].size;
        if (i) r.body[w++] = ',';
        toHex(job.data + at, sz, r.body + w); w += sz * 2; at += sz;
      }
      r.body[w] = 0; r.len = (uint16_t)w;
      return;
    }
    if (method == 'P' && !strcmp(path, "/api/write")) {
      if (s->role < R_OPERATE) { r.set(403, "Nincs írási jogosultságod (megfigyelő)"); return; }
      { uint32_t t = now(), add = (t - s->wrAt) / WRITE_EVERY_MS;
        if (add) { s->wrTok = (uint8_t)(s->wrTok + add > WRITE_BURST ? WRITE_BURST : s->wrTok + add); s->wrAt += add * WRITE_EVERY_MS; }
        if (s->wrTok == WRITE_BURST) s->wrAt = t;
        if (!s->wrTok) { r.set(429, "Túl gyors kezelés – a parancsot a PLC eldobta"); return; }
        s->wrTok--; }
      char *eq = strchr(b, '=');
      if (!eq) { r.set(400, "Hibás kérés"); return; }
      *eq = 0;
      char *end; long v = strtol(b, &end, 10);
      if (end == b || v < 0 || v >= tagCount) { r.set(400, "Ismeretlen változó"); return; }
      const Tag &t = tags[v];
      if (!(t.flags & 1)) { r.set(403, "Ez a változó a HMI-ből nem írható"); return; }
      if (!io.ready()) { r.set(503, "A PLC foglalt"); return; }
      uint8_t sz = t.bit != 0xFF ? 1 : t.size;
      const char *hx = eq + 1;
      if (strlen(hx) != (size_t)sz * 2 || !fromHex(hx, sz, job.data)) { r.set(400, "Hibás érték"); return; }
      job.op = J_WRITE; job.n = 1; job.t[0] = t;
      if (!io.run(job) || !job.ok) { r.set(503, "A PLC nem válaszol"); return; }
      r.set(200, "OK");
      return;
    }
    r.set(404, "Nincs ilyen oldal");
  }
};

}  // namespace tnet
