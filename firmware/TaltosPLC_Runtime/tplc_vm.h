/*
 * TaltosPLC Runtime - virtuális gép (bájtkód-végrehajtó)
 *
 * Hordozható C++ (nincs Arduino-függőség), így PC-n is fordítható és tesztelhető.
 * A viselkedésnek BITRE AZONOSNAK kell lennie az IDE szimulátorával
 * (app/src/core.js, VM osztály). A tests/cross_check.js ezt ellenőrzi.
 *
 * Licenc: MIT
 */
#pragma once
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>

namespace tplc {

enum Area : uint8_t { A_I = 0, A_Q = 1, A_M = 2, A_X = 3, A_K = 4, A_T = 5, A_D = 6, A_L = 7, A_DI = 8, A_NONE = 15 };
// 9..13: fw 0.10.0 (Studio 0.12.0) – SInt, USInt, UInt, UDInt, LReal (a Char / Date / TOD a fordítóban USInt / UInt / UDInt)
enum Type : uint8_t { T_BOOL = 1, T_BYTE, T_WORD, T_DWORD, T_INT, T_DINT, T_REAL, T_TIME, T_SINT, T_USINT, T_UINT, T_UDINT, T_LREAL };

static const uint16_t SIZE_I = 64, SIZE_Q = 64, SIZE_M = 1024, SIZE_X = 2048, SIZE_D = 8192, SIZE_L = 2048;
static const uint8_t MAX_CALL_DEPTH = 16;
static const uint8_t STACK_SIZE = 64;
static const uint16_t MAX_BLOCKS = 250;
static const uint16_t MAX_TRACE = 1024;
static const uint32_t MAX_STEPS = 200000;

enum Op : uint8_t {
  OP_END = 0x00, OP_PUSH1 = 0x01, OP_PUSH0 = 0x02, OP_DUP = 0x03, OP_DROP = 0x04, OP_SWAP = 0x05,
  OP_AND = 0x06, OP_OR = 0x07, OP_NOT = 0x08, OP_ORU = 0x09, OP_CLR = 0x0A,
  OP_CT_NO = 0x10, OP_CT_NC = 0x11, OP_CT_P = 0x12, OP_CT_N = 0x13,
  OP_COIL = 0x20, OP_COILN = 0x21, OP_SET = 0x22, OP_RST = 0x23, OP_PCOIL = 0x24, OP_NCOIL = 0x25,
  OP_SET_BF = 0x26, OP_RESET_BF = 0x27,
  OP_TRACE = 0x30, OP_BOX = 0x40,
  OP_JMP = 0x50, OP_JMPN = 0x51, OP_RET = 0x52,
  OP_CALL = 0x60,
  OP_SYSB = 0x70,   // rendszer- és órajel-memória (OB1/OB100 elején)
  OP_IDX = 0x71,    // tömbelem változó indexszel (fw 0.4.1): a következő utasítás 9+rés területű operandusa
};
static const uint8_t IDX_SLOTS = 4;
// Órajel-memória periódusai ms-ban (10, 5, 2.5, 2, 1.25, 1, 0.625, 0.5 Hz) – a core.js CLOCK_PERIODS-szal azonos
static const uint16_t CLOCK_PERIODS[8] = { 100, 200, 400, 500, 800, 1000, 1600, 2000 };

enum Box : uint8_t {
  B_SR = 1, B_RS = 2, B_R_TRIG = 3, B_F_TRIG = 4, B_P_TRIG = 5, B_N_TRIG = 6,
  B_TP = 10, B_TON = 11, B_TOF = 12, B_TONR = 13,
  B_CTU = 20, B_CTD = 21, B_CTUD = 22,
  B_CMP_EQ = 30, B_CMP_NE = 31, B_CMP_GE = 32, B_CMP_LE = 33, B_CMP_GT = 34, B_CMP_LT = 35,
  B_IN_RANGE = 36, B_OUT_RANGE = 37,
  B_ADD = 40, B_SUB = 41, B_MUL = 42, B_DIV = 43, B_MOD = 44, B_NEG = 45, B_ABS = 46, B_INC = 47, B_DEC = 48,
  B_MIN = 49, B_MAX = 50, B_LIMIT = 51, B_SQR = 52, B_SQRT = 53,
  B_MOVE = 60,
  B_CONV = 70, B_ROUND = 71, B_TRUNC = 72, B_CEIL = 73, B_FLOOR = 74, B_NORM_X = 75, B_SCALE_X = 76,
  B_AND_W = 80, B_OR_W = 81, B_XOR_W = 82, B_INV = 83, B_SHR = 85, B_SHL = 86, B_ROR = 87, B_ROL = 88,
  // fw 0.4.0 (Studio 0.5.8)
  B_EXP = 90, B_LN = 91, B_SIN = 92, B_COS = 93, B_TAN = 94, B_ASIN = 95, B_ACOS = 96, B_ATAN = 97, B_FRAC = 98, B_EXPT = 99,
  B_CALCULATE = 100, B_OK = 101, B_NOT_OK = 102,
  B_SWAP = 110, B_MOVE_BLK = 111, B_UMOVE_BLK = 112, B_FILL_BLK = 113, B_UFILL_BLK = 114,
  B_SEL = 120, B_MUX = 121, B_DEMUX = 122, B_DECO = 123, B_ENCO = 124,
  B_RE_TRIGR = 130, B_STP = 131, B_RT = 132,
  // fw 0.5.0 (Studio 0.6.0): PUT/GET
  B_GET = 142, B_PUT = 143,
  // fw 0.9.0 (Studio 0.10.6): GET/PUT a TIA V20 szerint – ADDR_1..4 / RD_1..4, BUSY nélkül, ipari STATUS-kódok
  B_GET2 = 144, B_PUT2 = 145,
  // fw 0.11.0 (Studio 0.13.0): szövegutasítások
  B_S_MOVE = 146, B_LEN = 147, B_CONCAT = 148, B_LEFT = 149, B_RIGHT = 150, B_MID = 151, B_FIND = 152, B_DELETE = 153, B_INSERT = 154, B_REPLACE = 155, B_S_CONV = 156,
  // fw 0.12.0 (Studio 0.14.0): dátum és idő
  B_T_CONV = 157, B_T_ADD = 158, B_T_SUB = 159, B_T_DIFF = 160, B_T_COMBINE = 161, B_RD_SYS_T = 162, B_RD_LOC_T = 163, B_WR_SYS_T = 164, B_WR_LOC_T = 165, B_TIME_TCK = 166,
  // fw 0.13.0 (Studio 0.15.0): megszakítások
  B_SRT_DINT = 167, B_CAN_DINT = 168, B_QRY_DINT = 169, B_SET_CINT = 170, B_QRY_CINT = 171, B_ATTACH = 172, B_DETACH = 173, B_DIS_AIRT = 174, B_EN_AIRT = 175,
  // fw 0.15.0 (Studio 0.23.0): terepi eszköz adatai a hardverazonosítójával
  B_DPRD_DAT = 176, B_DPWR_DAT = 177,
};
// String (fw 0.11.0): a típuskód a dobozban; a Char csak az S_CONV-ben jelenik meg saját kóddal
static const uint8_t T_STRING = 14, T_CHAR = 16;
// dátum és idő (fw 0.12.0): a dobozok nyers típuskódja (core.js: T.DATE, T.TOD, DTL_T)
static const uint8_t T_DATE = 17, T_TOD = 18, T_DTL = 20;
// PUT/GET-kérések (fw 0.5.0) – a core.js VM.jobs párja: 0 szabad, 1 vár, 2 úton, 3 kész, 4 hiba
static const uint8_t PG_MAX_JOBS = 8, PG_MAX_LEN = 222;   // 222 = a GET legnagyobb hasznos adathossza egy területtel (fw 0.9.1; előtte 200)
struct Job { uint8_t state, put, ia, area, len; uint16_t io, conn, db, off, status; uint8_t data[PG_MAX_LEN]; };
static const uint8_t MAX_BOX_OPS = 32;
// GET/PUT STATUS a TIA V20 szerint (a core.js pgTiaStatus párja): belső átviteli kód → ipari kód
static inline uint16_t pgTiaStatus(uint16_t c) {
  if (!c) return 0;
  if (c & 0x80) return 2;
  return c == 4 ? 2 : c == 5 ? 8 : c == 6 ? 4 : c == 7 ? 20 : c == 8 ? 10 : 1;
}

enum PinKind : uint8_t { PK_DI = 1, PK_DO = 2, PK_AI = 3, PK_STATUS = 4, PK_PFAIL = 5 };
// DI bemeneti szűrés (flags 2..5. bit = index), ms – mint az S7-1200 (alap 6,4 ms); 0 = nincs szűrés
static const uint16_t FILTER_US[11] = { 0, 100, 200, 400, 800, 1600, 3200, 6400, 10000, 12800, 20000 };
// Remanens tartományok (a programkép végi „RTN1” függelékből)
struct RetainRange { uint8_t area; uint16_t off, len; };
static const uint8_t MAX_RETAIN_RANGES = 64;
struct PinMap { uint8_t kind, byte, bit, gpio, flags; };

struct Operand { uint8_t area, type, bit; uint16_t off; uint32_t raw; uint16_t lim; };   // lim: tömbelemnél a hátralévő elemek (0xFFFF = nincs)
struct IdxSlot { uint8_t area, bit; uint16_t off, lim; };

// A programkép fejléce (v2, lásd core.js compileProject)
struct BlockEntry { uint16_t entry, frame, flags; };
struct ImageInfo {
  uint8_t version, minCycleMs;     // minCycleMs: 0 = szabadon futó ciklus (mint az S7-1200)
  uint16_t maxCycleMs;             // ciklusidő-felügyelet (0 = alapérték, 150 ms)
  // remanens adatok (függelék): aláírás (elrendezés), mentési időköz (s), tartományok
  uint32_t retainSig; uint16_t retainSaveS; uint8_t retainCount; const uint8_t *retainTab;
  // külső analóg bemenetek (ADS1115, I2C) – 'AIX1' függelék: sda scl db, db×9 bájt
  uint8_t aixSda, aixScl, aixCount; const uint8_t *aixTab;
  // Modbus RTU master (0.3.9) – 'MBR1' függelék: tx rx de baud formátum időtúllépés(u16) db, db×11 bájt
  uint8_t mbTx, mbRx, mbDe, mbBaud, mbFmt, mbCount; uint16_t mbTimeout; const uint8_t *mbTab;
  // HMI-panelek TCP-n (0.4.2) – 'HMP1' függelék: időtúllépés(u16) db, db×36 bájt (lásd TaltosPLC_Runtime.ino, tcpPanels)
  uint8_t hpCount; uint16_t hpTimeout; const uint8_t *hpTab;
  // HMI-panelek változótáblái (0.4.3) – 'HPT1' függelék: db, db×(hossz u16, HTG1-tábla); sorrend: RTU-panelek, majd TCP
  uint8_t ptCount; const uint8_t *ptTab;
  // eszközök közti kommunikáció (0.5.0): 'MBS1' Modbus-szerver, 'MBT1' TáltosNet-partnerek, 'PGC1' PUT/GET-kapcsolatok, 'DBD1' DB-jegyzék
  const uint8_t *mbsTab; uint8_t mbsCount;          // mbsTab: a függelék 4. bájtjától (jelzők…), mbsCount: területek
  const uint8_t *mbtTab; uint8_t mbtParts, mbtItems; uint16_t mbtTimeout; const uint8_t *mbtItemTab;
  const uint8_t *pgcTab; uint8_t pgcCount;
  const uint8_t *dbdTab; uint16_t dbdCount;
  // TáltosNet-interfész a projektből (0.8.0) – 'IPC1' függelék: jelzők (bit0 IP, bit1 eszköznév, bit2 router) ip[4] maszk[4] router[4] név[32]
  const uint8_t *ipc;
  // pontos idő (0.12.0) – 'TMZ1' függelék (38 bájt): eltolás i16, nyári eltolás i16, jelzők (bit0 nyári idő, bit1 NTP), kezdet[5], vég[5], NTP-db, időköz u16, 4×ip[4]
  const uint8_t *tmz;
  // megszakítás-OB-k (0.13.0) – 'IRQ1' függelék: db, db×12 (blokk u16, fajta, OB u16, prioritás, ciklus u32 ms, fázis u16 ms), esemény-db, db×8 (esemény, I-bájt, bit, él, GPIO, jelzők, OB u16)
  const uint8_t *irqTab, *hwTab; uint8_t irqCount, hwCount;
  // hardverazonosítók (0.15.0) – 'HWI1' függelék: db, db×12 (azonosító u16, I-eltolás u16, I-hossz, Q-eltolás u16, Q-hossz, állapotbájt u16, olvasási / írási állapot-maszk)
  const uint8_t *hwiTab; uint8_t hwiCount;
  // vezetékes Ethernet (0.16.0, W5500) – 'ETH1' függelék: jelzők (bit0: a TáltosNet-interfész az Ethernet-porton) SCLK MISO MOSI CS
  const uint8_t *eth;
  // kommunikációs terhelés (0.16.5) – 'COM1' függelék: százalék (15..50); függelék nélkül 20
  uint8_t commLoad;
  uint16_t pinCount, codeLen, traceCount, xSize, mSize;
  uint16_t blockCount, dSize, lSize, mainIdx, startupIdx;
  char name[16];
  uint32_t crc;
  const uint8_t *pins;
  const uint8_t *table;
  const uint8_t *dinit;
  const uint8_t *code;
};

static inline uint32_t crc32(const uint8_t *d, uint32_t n) {
  uint32_t c = 0xFFFFFFFFu;
  for (uint32_t i = 0; i < n; i++) {
    c ^= d[i];
    for (int k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
  }
  return c ^ 0xFFFFFFFFu;
}
static inline uint16_t crc16(const uint8_t *d, uint32_t n) {
  uint16_t c = 0xFFFF;
  for (uint32_t i = 0; i < n; i++) {
    c ^= (uint16_t)d[i] << 8;
    for (int k = 0; k < 8; k++) c = (c & 0x8000) ? (uint16_t)((c << 1) ^ 0x1021) : (uint16_t)(c << 1);
  }
  return c;
}

// 0: OK, egyébként hibakód
static inline int parseImage(const uint8_t *img, uint32_t len, ImageInfo &h) {
  if (len < 48 || img[0] != 'T' || img[1] != 'P' || img[2] != 'L' || img[3] != 'C') return 1;
  h.version = img[4];
  if (h.version != 2) return 2;
  h.minCycleMs = img[5];
  h.pinCount = img[6] | (img[7] << 8);
  h.codeLen = img[8] | (img[9] << 8);
  h.traceCount = img[10] | (img[11] << 8);
  h.xSize = img[12] | (img[13] << 8);
  h.mSize = img[14] | (img[15] << 8);
  memcpy(h.name, img + 16, 15); h.name[15] = 0;
  h.crc = (uint32_t)img[32] | ((uint32_t)img[33] << 8) | ((uint32_t)img[34] << 16) | ((uint32_t)img[35] << 24);
  h.blockCount = img[36] | (img[37] << 8);
  h.dSize = img[38] | (img[39] << 8);
  h.lSize = img[40] | (img[41] << 8);
  h.mainIdx = img[42] | (img[43] << 8);
  h.startupIdx = img[44] | (img[45] << 8);
  h.maxCycleMs = img[46] | (img[47] << 8);
  uint32_t need = 48u + h.pinCount * 5u + h.blockCount * 6u + h.dSize + h.codeLen;
  h.retainSig = 0; h.retainSaveS = 0; h.retainCount = 0; h.retainTab = nullptr;
  h.aixSda = h.aixScl = 0xFF; h.aixCount = 0; h.aixTab = nullptr;
  h.mbTx = h.mbRx = h.mbDe = 0xFF; h.mbBaud = h.mbFmt = h.mbCount = 0; h.mbTimeout = 0; h.mbTab = nullptr;
  h.hpCount = 0; h.hpTimeout = 0; h.hpTab = nullptr;
  h.ptCount = 0; h.ptTab = nullptr;
  h.mbsTab = nullptr; h.mbsCount = 0; h.mbtTab = nullptr; h.mbtParts = h.mbtItems = 0; h.mbtTimeout = 0; h.mbtItemTab = nullptr;
  h.pgcTab = nullptr; h.pgcCount = 0; h.dbdTab = nullptr; h.dbdCount = 0; h.ipc = nullptr; h.tmz = nullptr; h.irqTab = nullptr; h.hwTab = nullptr; h.irqCount = 0; h.hwCount = 0; h.hwiTab = nullptr; h.hwiCount = 0; h.eth = nullptr; h.commLoad = 20;
  if (len < need) return 3;
  // függelékek a kód után, sorban: 'RTN1' (remanens), 'AIX1' (külső analóg), 'MBR1' (Modbus RTU), 'HMP1' (HMI-panelek TCP-n), 'HPT1' (panelek változótáblái)
  uint32_t pos = need;
  if (len - pos >= 11 && img[pos] == 'R' && img[pos + 1] == 'T' && img[pos + 2] == 'N' && img[pos + 3] == '1') {
    // 'RTN1' sig(u32) mentésiIdő(u16, s) db(u8) db×(terület u8, eltolás u16, hossz u16)
    const uint8_t *t = img + pos;
    h.retainSig = (uint32_t)t[4] | ((uint32_t)t[5] << 8) | ((uint32_t)t[6] << 16) | ((uint32_t)t[7] << 24);
    h.retainSaveS = t[8] | (t[9] << 8);
    h.retainCount = t[10];
    if (h.retainCount > MAX_RETAIN_RANGES || len - pos < 11u + h.retainCount * 5u) return 3;
    h.retainTab = t + 11;
    pos += 11u + h.retainCount * 5u;
  }
  if (len - pos >= 7 && img[pos] == 'A' && img[pos + 1] == 'I' && img[pos + 2] == 'X' && img[pos + 3] == '1') {
    const uint8_t *t = img + pos;
    h.aixSda = t[4]; h.aixScl = t[5]; h.aixCount = t[6];
    if (h.aixCount > 16 || len - pos < 7u + h.aixCount * 9u) return 3;
    h.aixTab = t + 7;
    pos += 7u + h.aixCount * 9u;
  }
  if (len - pos >= 12 && img[pos] == 'M' && img[pos + 1] == 'B' && img[pos + 2] == 'R' && img[pos + 3] == '1') {
    const uint8_t *t = img + pos;
    h.mbTx = t[4]; h.mbRx = t[5]; h.mbDe = t[6]; h.mbBaud = t[7]; h.mbFmt = t[8];
    h.mbTimeout = t[9] | (t[10] << 8); h.mbCount = t[11];
    if (h.mbCount > 16 || len - pos < 12u + h.mbCount * 11u) return 3;
    h.mbTab = t + 12;
    pos += 12u + h.mbCount * 11u;
  }
  if (len - pos >= 7 && img[pos] == 'H' && img[pos + 1] == 'M' && img[pos + 2] == 'P' && img[pos + 3] == '1') {
    // 'HMP1' időtúllépés(u16, ms) db(u8) db×(ip[4] port(u16) időköz(u16) állapot(u16) név[26])
    const uint8_t *t = img + pos;
    h.hpTimeout = t[4] | (t[5] << 8); h.hpCount = t[6];
    if (h.hpCount > 4 || len - pos < 7u + h.hpCount * 36u) return 3;
    h.hpTab = t + 7;
    pos += 7u + h.hpCount * 36u;
  }
  if (len - pos >= 5 && img[pos] == 'H' && img[pos + 1] == 'P' && img[pos + 2] == 'T' && img[pos + 3] == '1') {
    // 'HPT1' db(u8) db×(hossz u16, 'HTG1' db(u16) db×6 bájt) – panelenként az elvárt változótábla
    const uint8_t *t = img + pos;
    h.ptCount = t[4];
    if (h.ptCount > 20) return 3;
    uint32_t p = pos + 5;
    for (uint8_t i = 0; i < h.ptCount; i++) {
      if (len - p < 2) return 3;
      uint32_t l = img[p] | (img[p + 1] << 8);
      if (l < 6 || len - p - 2 < l || memcmp(img + p + 2, "HTG1", 4) != 0) return 3;
      uint32_t c = img[p + 6] | (img[p + 7] << 8);
      if (l != 6u + c * 6u) return 3;
      p += 2 + l;
    }
    h.ptTab = t + 5;
    pos = p;
  }
  auto tag = [&](const char *t4) { return memcmp(img + pos, t4, 4) == 0; };
  if (len - pos >= 16 && tag("MBS1")) {
    // 'MBS1' jelzők unit felügyelet(u16) állapot(u16) tx rx de baud formátum db  db×(reg u16, szavak u16, terület, jelzők, eltolás u16)
    h.mbsTab = img + pos + 4; h.mbsCount = img[pos + 15];
    if (h.mbsCount > 16 || len - pos < 16u + h.mbsCount * 8u) return 3;
    pos += 16u + h.mbsCount * 8u;
  }
  if (len - pos >= 8 && tag("MBT1")) {
    // 'MBT1' időtúllépés(u16) db  db×38  tételek-db  db×8
    const uint8_t *t = img + pos;
    h.mbtTimeout = t[4] | (t[5] << 8); h.mbtParts = t[6];
    if (h.mbtParts > 4 || len - pos < 8u + h.mbtParts * 38u) return 3;
    h.mbtTab = t + 7;
    uint32_t o = pos + 7u + h.mbtParts * 38u;
    h.mbtItems = img[o];
    if (h.mbtItems > 16 || len - o < 1u + h.mbtItems * 8u) return 3;
    h.mbtItemTab = img + o + 1;
    for (uint8_t i = 0; i < h.mbtItems; i++) if (h.mbtItemTab[i * 8] >= h.mbtParts) return 3;
    pos = o + 1u + h.mbtItems * 8u;
  }
  if (len - pos >= 5 && tag("PGC1")) {
    h.pgcCount = img[pos + 4]; h.pgcTab = img + pos + 5;
    if (h.pgcCount > 8 || len - pos < 5u + h.pgcCount * 38u) return 3;
    pos += 5u + h.pgcCount * 38u;
  }
  if (len - pos >= 6 && tag("DBD1")) {
    h.dbdCount = img[pos + 4] | (img[pos + 5] << 8); h.dbdTab = img + pos + 6;
    if (h.dbdCount > MAX_BLOCKS || len - pos < 6u + h.dbdCount * 6u) return 3;
    pos += 6u + h.dbdCount * 6u;
  }
  if (len - pos >= 49 && tag("IPC1")) { h.ipc = img + pos + 4; pos += 49; }
  if (len - pos >= 38 && tag("TMZ1")) { h.tmz = img + pos + 4; pos += 38; }
  if (len - pos >= 6 && tag("IRQ1")) {
    h.irqCount = img[pos + 4]; h.irqTab = img + pos + 5;
    if (h.irqCount > 16 || len - pos < 6u + h.irqCount * 12u) return 3;
    uint32_t o = pos + 5u + h.irqCount * 12u;
    h.hwCount = img[o]; h.hwTab = img + o + 1;
    if (h.hwCount > 32 || len - o < 1u + h.hwCount * 8u) return 3;
    pos = o + 1u + h.hwCount * 8u;
  }
  if (len - pos >= 5 && tag("HWI1")) {
    h.hwiCount = img[pos + 4]; h.hwiTab = img + pos + 5;
    if (h.hwiCount > 32 || len - pos < 5u + h.hwiCount * 12u) return 3;
    pos += 5u + h.hwiCount * 12u;
  }
  if (len - pos >= 9 && tag("ETH1")) { h.eth = img + pos + 4; pos += 9; }
  if (len - pos >= 5 && tag("COM1")) { h.commLoad = img[pos + 4]; if (h.commLoad < 15 || h.commLoad > 50) return 3; pos += 5; }
  if (pos != len) return 3;
  if (crc32(img + 36, len - 36) != h.crc) return 4;
  if (h.xSize > SIZE_X || h.traceCount > MAX_TRACE || h.dSize > SIZE_D || h.lSize > SIZE_L) return 5;
  if (h.blockCount == 0 || h.blockCount > MAX_BLOCKS || h.mainIdx >= h.blockCount) return 6;
  if (h.startupIdx != 0xFFFF && h.startupIdx >= h.blockCount) return 6;
  h.pins = img + 48;
  h.table = h.pins + h.pinCount * 5;
  h.dinit = h.table + h.blockCount * 6;
  h.code = h.dinit + h.dSize;
  for (uint16_t i = 0; i < h.blockCount; i++) {
    uint16_t entry = h.table[i * 6] | (h.table[i * 6 + 1] << 8);
    if (entry >= h.codeLen) return 7;
  }
  return 0;
}

// ---------------------------------------------------------------
// Típuskezelés (a JS változat "double" számhordozóját követjük,
// így a két implementáció pontosan ugyanazt számolja)
// ---------------------------------------------------------------
static inline uint8_t typeSize(uint8_t t) {
  switch (t) { case T_BYTE: case T_SINT: case T_USINT: return 1; case T_WORD: case T_INT: case T_UINT: return 2; case T_BOOL: return 0; case T_LREAL: return 8; default: return 4; }
}
static inline bool rangeOf(uint8_t t, double &lo, double &hi) {
  switch (t) {
    case T_BYTE: case T_USINT: lo = 0; hi = 255; return true;
    case T_WORD: case T_UINT: lo = 0; hi = 65535; return true;
    case T_DWORD: case T_UDINT: lo = 0; hi = 4294967295.0; return true;
    case T_INT: lo = -32768; hi = 32767; return true;
    case T_SINT: lo = -128; hi = 127; return true;
    case T_DINT: case T_TIME: lo = -2147483648.0; hi = 2147483647.0; return true;
  }
  return false;
}
static inline bool isRealT(uint8_t t) { return t == T_REAL || t == T_LREAL; }
// JS ToInt32 / ToUint32 megfelelője
static inline uint32_t toU32(double v) {
  if (!isfinite(v)) return 0;
  double t = trunc(v);
  double m = fmod(t, 4294967296.0);
  if (m < 0) m += 4294967296.0;
  return (uint32_t)m;
}
static inline double wrapT(uint8_t t, double v) {
  switch (t) {
    case T_BOOL: return v != 0 ? 1 : 0;
    case T_BYTE: case T_USINT: return (double)(toU32(v) & 0xFFu);
    case T_WORD: case T_UINT: return (double)(toU32(v) & 0xFFFFu);
    case T_DWORD: case T_UDINT: return (double)toU32(v);
    case T_INT: return (double)(int16_t)(uint16_t)(toU32(v) & 0xFFFFu);
    case T_SINT: return (double)(int8_t)(uint8_t)(toU32(v) & 0xFFu);
    case T_DINT: case T_TIME: return (double)(int32_t)toU32(v);
    case T_REAL: return (double)(float)v;
    case T_LREAL: return v;
  }
  return v;
}
static inline double realToInt(double v) {
  if (!isfinite(v)) return 0;
  if (v >= 2147483647.0) return 2147483647.0;
  if (v <= -2147483648.0) return -2147483648.0;
  return trunc(v);
}
// Real/LReal -> egész a céltípusra (UDInt: 0..4294967295 közé telít) – mint a JS realToIntT
static inline double realToIntT(uint8_t as, double v) {
  if (as != T_UDINT) return realToInt(v);
  if (!isfinite(v)) return 0;
  if (v >= 4294967295.0) return 4294967295.0;
  if (v <= 0) return 0;
  return trunc(v);
}
static inline double roundHalfEven(double x) {
  if (!isfinite(x)) return x;
  double f = floor(x), d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return fmod(f, 2.0) == 0 ? f : f + 1;
}
static inline float bitsToFloat(uint32_t u) { float f; memcpy(&f, &u, 4); return f; }
static inline uint32_t floatToBits(float f) { uint32_t u; memcpy(&u, &f, 4); return u; }
static inline double fr(double v) { return (double)(float)v; }

// ---------------------------------------------------------------
// Dátum és idő (fw 0.12.0) – a core.js daysFromCivil / dtlDecode / tzIsDst … bitre azonos párja (csak egész műveletek)
// ---------------------------------------------------------------
namespace tm {
static const int64_t DAY_MS = 86400000LL;
static const int32_t DATE_DAYS0 = 7305;                       // 1990-01-01 napja 1970-től
static const int64_t CLOCK_DEFAULT_UTC = 1325376000000LL;     // beállítatlan óra: 2012-01-01 00:00:00 UTC
static inline int64_t idiv(int64_t a, int64_t b) { int64_t q = a / b; if ((a % b != 0) && ((a < 0) != (b < 0))) q--; return q; }
static inline int64_t imod(int64_t a, int64_t b) { return a - idiv(a, b) * b; }
static inline int64_t daysFromCivil(int64_t y, int64_t m, int64_t d) {
  y -= m <= 2 ? 1 : 0;
  int64_t era = idiv(y, 400), yoe = y - era * 400;
  int64_t doy = idiv(153 * (m + (m > 2 ? -3 : 9)) + 2, 5) + d - 1;
  int64_t doe = yoe * 365 + idiv(yoe, 4) - idiv(yoe, 100) + doy;
  return era * 146097 + doe - 719468;
}
static inline void civilFromDays(int64_t z, int64_t &y, int64_t &m, int64_t &d) {
  z += 719468;
  int64_t era = idiv(z, 146097), doe = z - era * 146097;
  int64_t yoe = idiv(doe - idiv(doe, 1460) + idiv(doe, 36524) - idiv(doe, 146096), 365);
  int64_t doy = doe - (365 * yoe + idiv(yoe, 4) - idiv(yoe, 100));
  int64_t mp = idiv(5 * doy + 2, 153);
  d = doy - idiv(153 * mp + 2, 5) + 1; m = mp < 10 ? mp + 3 : mp - 9;
  y = yoe + era * 400 + (m <= 2 ? 1 : 0);
}
static inline int monthDays(int64_t y, int m) {
  static const uint8_t md[12] = { 31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
  if (m == 2) return ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0) ? 29 : 28;
  return md[m - 1];
}
struct Dtl { int64_t days, ms; uint32_t ns; };
// 0 = rendben, különben 1 év … 7 nanoszekundum
static inline int dtlDecode(const uint8_t *b, Dtl &r) {
  int y = (b[0] << 8) | b[1], mo = b[2], d = b[3], h = b[5], mi = b[6], se = b[7];
  uint32_t ns = ((uint32_t)b[8] << 24) | ((uint32_t)b[9] << 16) | ((uint32_t)b[10] << 8) | b[11];
  if (y < 1970 || y > 2262) return 1;
  if (mo < 1 || mo > 12) return 2;
  if (d < 1 || d > monthDays(y, mo)) return 3;
  if (h > 23) return 4;
  if (mi > 59) return 5;
  if (se > 59) return 6;
  if (ns > 999999999u) return 7;
  r.days = daysFromCivil(y, mo, d); r.ms = ((int64_t)(h * 60 + mi) * 60 + se) * 1000 + ns / 1000000; r.ns = ns % 1000000;
  return 0;
}
static inline bool dtlEncode(int64_t days, int64_t ms, uint32_t ns, uint8_t *b) {
  days += idiv(ms, DAY_MS); ms = imod(ms, DAY_MS);
  int64_t y, mo, d; civilFromDays(days, y, mo, d);
  if (y < 1970 || y > 2262) return false;
  uint32_t n = (uint32_t)(ms % 1000) * 1000000u + ns;
  int64_t s = ms / 1000;
  b[0] = (uint8_t)(y >> 8); b[1] = (uint8_t)y; b[2] = (uint8_t)mo; b[3] = (uint8_t)d; b[4] = (uint8_t)(imod(days + 4, 7) + 1);
  b[5] = (uint8_t)(s / 3600); b[6] = (uint8_t)((s / 60) % 60); b[7] = (uint8_t)(s % 60);
  b[8] = (uint8_t)(n >> 24); b[9] = (uint8_t)(n >> 16); b[10] = (uint8_t)(n >> 8); b[11] = (uint8_t)n;
  return true;
}
struct Tz { int16_t off, dstOff; bool dst; uint8_t start[5], end[5]; };
static inline Tz tzDefault() { Tz t = { 60, 60, true, { 3, 5, 1, 2, 0 }, { 10, 5, 1, 3, 0 } }; return t; }
static inline int64_t tzRuleDay(int64_t y, const uint8_t *r) {
  int m = r[0]; int64_t t = r[2] - 1;
  if (r[1] >= 5) { int64_t dl = daysFromCivil(y, m, monthDays(y, m)); return dl - imod(imod(dl + 4, 7) - t, 7); }
  int64_t d1 = daysFromCivil(y, m, 1);
  return d1 + imod(t - imod(d1 + 4, 7), 7) + (int64_t)(r[1] - 1) * 7;
}
static inline bool tzIsDst(const Tz &tz, int64_t utc) {
  if (!tz.dst) return false;
  int64_t off = (int64_t)tz.off * 60000;
  int64_t y, m, d; civilFromDays(idiv(utc + off, DAY_MS), y, m, d);
  int64_t s0 = tzRuleDay(y, tz.start) * DAY_MS + ((int64_t)tz.start[3] * 60 + tz.start[4]) * 60000 - off;
  int64_t e0 = tzRuleDay(y, tz.end) * DAY_MS + ((int64_t)tz.end[3] * 60 + tz.end[4]) * 60000 - off - (int64_t)tz.dstOff * 60000;
  return s0 < e0 ? (utc >= s0 && utc < e0) : (utc >= s0 || utc < e0);
}
static inline int64_t tzLocal(const Tz &tz, int64_t utc) { return utc + (int64_t)tz.off * 60000 + (tzIsDst(tz, utc) ? (int64_t)tz.dstOff * 60000 : 0); }
}  // namespace tm

class VM {
 public:
  uint8_t I[SIZE_I], Q[SIZE_Q], M[SIZE_M], X[SIZE_X], D[SIZE_D], L[SIZE_L];
  bool firstScan = false;
  uint8_t trace[MAX_TRACE / 8];
  uint8_t forceMask[2][64], forceVal[2][64];
  const uint8_t *code = nullptr;
  uint16_t codeLen = 0;
  ImageInfo img;
  bool hasImg = false;
  char fault[64];
  bool stopReq = false;              // STP utasítás: a ciklus végén STOP
  bool retrig = false;               // RE_TRIGR: a ciklusidő-felügyelet újraindult ebben a ciklusban
  void (*onRetrig)() = nullptr;      // a firmware itt indítja újra a felügyeleti időt
  uint32_t idxErrs = 0;              // tartományon kívüli tömbindexek száma (fw 0.4.1; a CPU RUN-ban marad, ENO = 0)
  int32_t idxLastIx = 0; int16_t idxLastLo = 0, idxLastHi = 0;
  Job *jobs = nullptr;               // PUT/GET-kérések (fw 0.5.0): az első GET/PUT kérésnél foglalódik, a kupacon
  // PLC-óra (fw 0.12.0): UTC ms = clkUtc + (now − clkAt); a firmware a setClock-kal állítja (Studio, NTP, indulás)
  int64_t clkUtc = tm::CLOCK_DEFAULT_UTC; uint32_t clkAt = 0;
  bool clkWritten = false;           // a program (WR_SYS_T / WR_LOC_T) állította: a firmware átveszi a rendszerórába
  tm::Tz tz = tm::tzDefault();
  // megszakítás-OB-k (fw 0.13.0) – a core.js VM.irq* párja
  struct Irq { uint16_t blk, ob; uint8_t kind, prio; uint32_t cycle, phase, cycleUs, phaseUs, next, due; bool active; uint8_t pend, init, chan, etype, fault; int32_t lost; uint16_t sign, csgOb, csgPrio; };
  struct HwEv { uint8_t ev, byte, bit, edge, gpio, flags, last; uint16_t ob, ob0; };
  Irq irq[16]; uint8_t irqN = 0;
  HwEv hwEv[32]; uint8_t hwN = 0;
  uint32_t (*irqHook)() = nullptr;   // a gazda órája (ms) a ciklus közbeni megszakításhoz – a firmware itt adja át a lábak eseményeit is
  bool hwImageEdges = true;          // a hardveres események a folyamattükörből (szimuláció) – a firmware a lábról adja (hamis)
  bool inIrq = false; uint8_t airt = 0;
  uint32_t irqLost = 0, irqRuns = 0;
  void setClock(int64_t utc, uint32_t now) { clkUtc = utc; clkAt = now; }
  int64_t clockUtc(uint32_t now) const { return clkUtc + (int64_t)(uint32_t)(now - clkAt); }

  VM() { clearAll(); }
  void clearJobs() { if (jobs) memset(jobs, 0, sizeof(Job) * PG_MAX_JOBS); }
  // az átvitel (firmware / teszt) kiveszi a következő várakozó kérést: index vagy -1
  int jobTake() { if (!jobs) return -1; for (int i = 0; i < PG_MAX_JOBS; i++) if (jobs[i].state == 1) { jobs[i].state = 2; return i; } return -1; }
  // a kérés lezárása (a ciklusok között): status 0 = rendben (GET: data/len az adat), különben hibakód
  void jobDone(int i, uint16_t status, const uint8_t *data = nullptr, uint8_t n = 0) {
    if (!jobs || i < 0 || i >= PG_MAX_JOBS) return;
    Job &j = jobs[i];
    if (j.state != 1 && j.state != 2) return;
    j.status = status; j.state = status ? 4 : 3;
    if (!status && data) memcpy(j.data, data, n < j.len ? n : j.len);
  }

  void clearAll() {
    memset(I, 0, sizeof I); memset(Q, 0, sizeof Q); memset(M, 0, sizeof M); memset(X, 0, sizeof X);
    memset(D, 0, sizeof D); memset(L, 0, sizeof L);
    memset(trace, 0, sizeof trace); memset(forceMask, 0, sizeof forceMask); memset(forceVal, 0, sizeof forceVal);
    fault[0] = 0;
  }
  void initDB() {
    memset(D, 0, sizeof D);
    if (hasImg && img.dSize) memcpy(D, img.dinit, img.dSize);
  }
  void memReset() {
    clearJobs();
    memset(Q, 0, sizeof Q); memset(M, 0, sizeof M); memset(X, 0, sizeof X); memset(L, 0, sizeof L); memset(trace, 0, sizeof trace);
    initDB();
  }
  // A programkép betöltése (a kép memóriájának a VM élettartama alatt érvényesnek kell maradnia)
  void setImage(const ImageInfo &h) {
    img = h; hasImg = true; code = h.code; codeLen = h.codeLen; fault[0] = 0; clearJobs(); initDB();
    tz = tm::tzDefault();
    if (h.tmz) {
      const uint8_t *t = h.tmz;
      tz.off = (int16_t)(t[0] | (t[1] << 8)); tz.dstOff = (int16_t)(t[2] | (t[3] << 8)); tz.dst = t[4] & 1;
      memcpy(tz.start, t + 5, 5); memcpy(tz.end, t + 10, 5);
    }
    irqInit();
  }
  void irqInit() {
    irqN = 0; hwN = 0; inIrq = false; airt = 0;
    for (uint8_t i = 0; i < img.irqCount && i < 16; i++) {
      const uint8_t *t = img.irqTab + i * 12;
      Irq e; memset(&e, 0, sizeof e);
      e.blk = t[0] | (t[1] << 8); e.kind = t[2]; e.ob = t[3] | (t[4] << 8); e.prio = t[5];
      e.cycle = (uint32_t)t[6] | ((uint32_t)t[7] << 8) | ((uint32_t)t[8] << 16) | ((uint32_t)t[9] << 24); e.phase = t[10] | (t[11] << 8);
      e.cycleUs = e.cycle * 1000u; e.phaseUs = e.phase * 1000u;
      // kiszolgálási sorrend: nagyobb prioritás előbb, azonosnál a kisebb OB-szám (beszúrásos rendezés, stabil)
      uint8_t k = irqN;
      while (k > 0 && (irq[k - 1].prio < e.prio || (irq[k - 1].prio == e.prio && irq[k - 1].ob > e.ob))) { irq[k] = irq[k - 1]; k--; }
      irq[k] = e; irqN++;
    }
    for (uint8_t i = 0; i < img.hwCount && i < 32; i++) {
      const uint8_t *t = img.hwTab + i * 8;
      HwEv &v = hwEv[hwN++];
      v.ev = t[0]; v.byte = t[1]; v.bit = t[2]; v.edge = t[3]; v.gpio = t[4]; v.flags = t[5]; v.last = 0;
      v.ob = (t[6] == 0xFF && t[7] == 0xFF) ? 0 : (uint16_t)(t[6] | (t[7] << 8)); v.ob0 = v.ob;
    }
  }
  void irqStart(uint32_t now) {
    for (uint8_t i = 0; i < irqN; i++) {
      Irq &e = irq[i];
      e.pend = 0; e.lost = 0; e.init = 1; e.active = false;
      if (e.kind == 1) { e.cycle = e.cycleUs / 1000u; e.active = e.cycle > 0; e.next = now + e.phase + e.cycle; }
    }
    for (uint8_t i = 0; i < hwN; i++) { hwEv[i].ob = hwEv[i].ob0; hwEv[i].last = getBit(A_I, hwEv[i].byte, hwEv[i].bit); }
  }
  Irq *irqFind(uint8_t kind, int32_t ob) { for (uint8_t i = 0; i < irqN; i++) if (irq[i].kind == kind && irq[i].ob == ob) return &irq[i]; return nullptr; }
  void irqPoll(uint32_t now) {
    for (uint8_t i = 0; i < irqN; i++) {
      Irq &e = irq[i];
      if (e.kind == 1 && e.active && (int32_t)(now - e.next) >= 0) {
        int32_t k = 0;
        while ((int32_t)(now - e.next) >= 0 && k < 1000) { e.next += e.cycle; k++; }
        if (k >= 1000) e.next = now + e.cycle;
        if (e.pend) e.lost += k; else { e.pend = 1; e.lost += k - 1; }
        if (e.lost > 32767) e.lost = 32767;
      } else if (e.kind == 2 && e.active && (int32_t)(now - e.due) >= 0) {
        e.active = false;
        if (e.pend) irqLost++; else e.pend = 1;
      }
    }
    if (hwImageEdges) for (uint8_t i = 0; i < hwN; i++) {
      HwEv &v = hwEv[i];
      uint8_t lvl = getBit(A_I, v.byte, v.bit);
      if (lvl != v.last) { v.last = lvl; if (lvl ? v.edge == 0 : v.edge == 1) hwEvent(v.ev); }
    }
  }
  void hwEvent(uint8_t id) {
    for (uint8_t i = 0; i < hwN; i++) {
      HwEv &v = hwEv[i];
      if (v.ev != id) continue;
      if (!v.ob) return;
      Irq *e = irqFind(3, v.ob);
      if (!e) return;
      if (e->pend) { irqLost++; return; }
      e->pend = 1; e->chan = (uint8_t)(v.byte * 8 + v.bit); e->etype = v.edge;
      return;
    }
  }
  bool timeError(uint16_t ob, uint16_t prio) {
    for (uint8_t i = 0; i < irqN; i++) if (irq[i].kind == 4) { Irq &e = irq[i]; e.pend = 1; e.fault = 1; e.csgOb = ob ? ob : 1; e.csgPrio = prio ? prio : 1; return true; }
    return false;
  }
  bool hasTimeErrOb() const { for (uint8_t i = 0; i < irqN; i++) if (irq[i].kind == 4) return true; return false; }
  bool irqService(uint32_t now) {
    if (inIrq || airt > 0) return true;
    for (int g = 0; g < 32; g++) {
      Irq *e = nullptr;
      for (uint8_t i = 0; i < irqN; i++) if (irq[i].pend) { e = &irq[i]; break; }
      if (!e) return true;
      if (!runIrq(*e, now)) return false;
    }
    return true;
  }
  __attribute__((noinline)) bool runIrq(Irq &e, uint32_t now) {
    if (e.blk >= img.blockCount) return die("Hianyzo megszakitas-OB");
    BlockEntry b = block(e.blk);
    uint8_t sSp = sp, sSb = sbase, sDepth = depth, sAirt = airt; uint16_t sLb = lBase, sLt = lTop, sDi = diBase; uint32_t sSteps = steps;
    bool sBad = idxBad, sPrev = idxPrev; IdxSlot sSlots[IDX_SLOTS]; memcpy(sSlots, slots, sizeof slots);
    uint32_t base = lTop;
    if (base + b.frame > SIZE_L) return die("Elfogyott a lokalis memoria (megszakitas)");
    sbase = sp; lBase = (uint16_t)base; lTop = (uint16_t)(base + b.frame); diBase = 0; depth = 0; steps = 0;
    clearSlots(); idxBad = false; idxPrev = false; airt = 0;
    memset(L + base, 0, b.frame);
    auto w16 = [&](uint16_t o, uint16_t v) { if (o + 1 < b.frame) { L[base + o] = (uint8_t)(v >> 8); L[base + o + 1] = (uint8_t)v; } };
    auto w8 = [&](uint16_t o, uint8_t v) { if (o < b.frame) L[base + o] = v; };
    if (e.kind == 1) { w8(0, e.init ? 1 : 0); w16(2, (uint16_t)e.lost); }
    else if (e.kind == 2) w16(0, e.sign);
    else if (e.kind == 3) { w16(0, 1); w16(2, 0xFFFF); w8(4, e.chan); w8(5, e.etype); }
    else if (e.kind == 4) { w8(0, e.fault); w16(2, e.csgOb); w16(4, e.csgPrio); }
    e.pend = 0;
    if (e.kind == 1) { e.init = 0; e.lost = 0; }
    inIrq = true; irqRuns++;
    bool ok = execBlock(b.entry, now);
    inIrq = false;
    sp = sSp; sbase = sSb; depth = sDepth; airt = sAirt; lBase = sLb; lTop = sLt; diBase = sDi; steps = sSteps;
    idxBad = sBad; idxPrev = sPrev; memcpy(slots, sSlots, sizeof slots);
    return ok;
  }
  // a ciklusok között (rögzített ciklusidőnél a várakozás alatt); hamis: hiba
  bool irqIdle(uint32_t now) {
    if (!code || !hasImg || !irqN) return true;
    sp = 0; sbase = 0; lBase = 0; lTop = 0; diBase = 0; depth = 0; steps = 0; clearSlots(); airt = 0;
    irqPoll(now);
    return irqService(now);
  }
  __attribute__((noinline)) uint8_t irqBox(uint8_t id, Operand *ops, uint8_t n, uint32_t now) {
    auto out = [&](uint8_t i, int32_t v) { if (i < n) wrVal(ops[i], (double)v, T_INT); };
    auto ret = [&](uint8_t i, uint16_t code) -> uint8_t { out(i, (code & 0x8000) ? (int32_t)code - 0x10000 : (int32_t)code); return (code & 0x8000) ? 0 : 1; };
    auto used = [&](uint8_t i) { return i < n && ops[i].area != A_NONE; };
    int32_t ob = (int32_t)rdVal(ops[0], T_INT);
    switch (id) {
      case B_SRT_DINT: {
        Irq *e = irqFind(2, ob); if (!e) return ret(3, 0x8090);
        double t = rdVal(ops[1], T_TIME); if (t < 1 || t > 60000) return ret(3, 0x8091);
        e->active = true; e->due = now + (uint32_t)t; e->sign = used(2) ? (uint16_t)rdVal(ops[2], T_WORD) : 0;
        return ret(3, 0);
      }
      case B_CAN_DINT: { Irq *e = irqFind(2, ob); if (!e) return ret(1, 0x8090); if (!e->active) return ret(1, 0x80A0); e->active = false; return ret(1, 0); }
      case B_QRY_DINT: { Irq *e = irqFind(2, ob); if (used(2)) wrVal(ops[2], e ? (double)(0x10 | (e->active ? 4 : 0)) : 0.0, T_WORD); return ret(1, e ? 0 : 0x8090); }
      case B_SET_CINT: {
        Irq *e = irqFind(1, ob); if (!e) return ret(3, 0x8090);
        double cy = rdVal(ops[1], T_UDINT), ph = used(2) ? rdVal(ops[2], T_UDINT) : 0;
        if (cy != 0 && (cy < 1000 || cy > 60000000)) return ret(3, 0x8091);
        if (cy != 0 && ph >= cy) return ret(3, 0x8092);
        e->cycleUs = (uint32_t)cy; e->phaseUs = cy != 0 ? (uint32_t)ph : 0; e->cycle = e->cycleUs / 1000u; e->phase = e->phaseUs / 1000u;
        e->active = e->cycle > 0; e->next = now + e->phase + e->cycle; e->init = 1; e->lost = 0; e->pend = 0;
        return ret(3, 0);
      }
      case B_QRY_CINT: {
        Irq *e = irqFind(1, ob);
        if (used(2)) wrVal(ops[2], e ? (double)e->cycleUs : 0.0, T_UDINT);
        if (used(3)) wrVal(ops[3], e ? (double)e->phaseUs : 0.0, T_UDINT);
        if (used(4)) wrVal(ops[4], e ? (double)(0x10 | (e->active ? 4 : 0)) : 0.0, T_WORD);
        return ret(1, e ? 0 : 0x8090);
      }
      case B_ATTACH: case B_DETACH: {
        uint8_t ri = id == B_ATTACH ? 3 : 2;
        Irq *e = irqFind(3, ob); if (!e) return ret(ri, 0x8090);
        bool hasEv = used(1); double ev = hasEv ? rdVal(ops[1], T_DWORD) : 0;
        HwEv *v = nullptr; for (uint8_t i = 0; i < hwN; i++) if ((double)hwEv[i].ev == ev) { v = &hwEv[i]; break; }
        if (id == B_ATTACH) {
          if (!v) return ret(ri, 0x8091);
          if (!(used(2) && rdVal(ops[2], T_BOOL) != 0)) for (uint8_t i = 0; i < hwN; i++) if (hwEv[i].ob == ob) hwEv[i].ob = 0;
          v->ob = (uint16_t)ob; return ret(ri, 0);
        }
        if (!hasEv) { int c = 0; for (uint8_t i = 0; i < hwN; i++) if (hwEv[i].ob == ob) { hwEv[i].ob = 0; c++; } return ret(ri, c ? 0 : 1); }
        if (!v) return ret(ri, 0x8091);
        if (v->ob != ob) return ret(ri, 1);
        v->ob = 0; return ret(ri, 0);
      }
      case B_DIS_AIRT: if (airt < 255) airt++; out(0, airt); return 1;
      case B_EN_AIRT: if (airt > 0) airt--; out(0, airt); return 1;
    }
    return 0;
  }

  // DPRD_DAT / DPWR_DAT (fw 0.15.0) – a core.js dpBox párja
  __attribute__((noinline)) uint8_t dpBox(uint8_t id, Operand *ops) {
    bool rd = id == B_DPRD_DAT;
    auto ret = [&](uint16_t code) -> uint8_t { wrVal(ops[1], code ? (double)code - 65536.0 : 0.0, T_INT); return code ? 0 : 1; };
    double la = rdVal(ops[0], T_UINT); uint32_t len = (uint32_t)rdVal(ops[3], T_WORD);
    const uint8_t *x = nullptr;
    for (uint8_t i = 0; i < img.hwiCount && !x; i++) { const uint8_t *t = img.hwiTab + i * 12; if ((double)(t[0] | (t[1] << 8)) == la) x = t; }
    uint8_t n = x ? x[rd ? 4 : 7] : 0;
    if (!n) return ret(0x8090);
    uint32_t eo = 0; uint8_t *m = len >= n && isMem(ops[2].area) ? res(ops[2].area, ops[2].off, eo) : nullptr;
    uint16_t off = rd ? (x[2] | (x[3] << 8)) : (x[5] | (x[6] << 8)), st = x[8] | (x[9] << 8);
    if (!m || eo + n > resLimit(ops[2].area) || (uint32_t)off + n > (rd ? SIZE_I : SIZE_Q)) return ret(0x80B1);
    if (!rd) memmove(Q + off, m + eo, n);
    uint16_t code = 0;
    for (uint8_t q = 0; q < 8; q++) if ((x[rd ? 10 : 11] >> q & 1) && (uint32_t)st + q < SIZE_I) {
      uint8_t v = I[st + q];
      if (v == 0xFF) { if (rd && !code) code = 0x80C0; } else if (v) code = rd ? 0x80A0 : 0x80A1;
    }
    if (rd && !code) memmove(m + eo, I + off, n);
    return ret(code);
  }

  uint8_t *areaPtr(uint8_t a, uint16_t &size) {
    switch (a) {
      case A_I: size = SIZE_I; return I;
      case A_Q: size = SIZE_Q; return Q;
      case A_M: size = SIZE_M; return M;
      case A_X: size = SIZE_X; return X;
      case A_T: size = sizeof trace; return trace;
      case A_D: size = SIZE_D; return D;
      case A_L: size = SIZE_L; return L;
    }
    size = 0; return nullptr;
  }

  // Egy ciklus. now = millis(), first = első ciklus RUN után (OB100). Igaz, ha rendben lefutott.
  bool scan(uint32_t now, bool first = false) {
    if (!code || !hasImg) return false;
    applyForce(0);
    sp = 0; sbase = 0; depth = 0; steps = 0; diBase = 0;
    stopReq = false; retrig = false;
    clearSlots(); idxBad = false; idxPrev = false;
    firstScan = first;
    airt = 0;
    if (first) irqStart(now);
    if (first && img.startupIdx != 0xFFFF) { if (!runOB(img.startupIdx, now)) return false; }
    if (irqN) { sp = 0; sbase = 0; lBase = 0; lTop = 0; diBase = 0; depth = 0; irqPoll(now); if (!irqService(now)) return false; steps = 0; }
    if (!runOB(img.mainIdx, now)) return false;
    applyForce(1);
    return true;
  }

  BlockEntry block(uint16_t i) {
    BlockEntry b;
    const uint8_t *t = img.table + i * 6;
    b.entry = t[0] | (t[1] << 8); b.frame = t[2] | (t[3] << 8); b.flags = t[4] | (t[5] << 8);
    return b;
  }
  bool runOB(uint16_t idx, uint32_t now) {
    BlockEntry b = block(idx);
    if (b.frame > SIZE_L) return die("Elfogyott a lokalis memoria");
    lBase = 0; lTop = b.frame; diBase = 0;
    memset(L, 0, b.frame);
    sp = 0; sbase = 0;
    return execBlock(b.entry, now);
  }

  // Egy blokk kódjának végrehajtása (END vagy RET-ig). Hamis: hiba.
  bool execBlock(uint32_t pc, uint32_t now) {
    for (;;) {
      if (++steps > MAX_STEPS) return die("Ciklusido-tullepes (vegtelen ciklus?)");
      if (irqHook && !inIrq && (steps & 63) == 0 && irqN) { uint32_t t = irqHook(); irqPoll(t); if (!irqService(t)) return false; }
      if (pc >= codeLen) return die("Programszamlalo a kodon kivul");
      uint8_t op = code[pc++];
      if (op != OP_IDX) { idxPrev = idxBad; idxBad = false; }   // hibás tömbindex → a következő doboz ENO-ja 0
      switch (op) {
        case OP_END: return true;
        case OP_PUSH1: if (!push(1)) return false; break;
        case OP_PUSH0: if (!push(0)) return false; break;
        case OP_DUP: { if (sp <= sbase) return die("Ures verem"); if (!push(st[sp - 1])) return false; break; }
        case OP_DROP: if (sp <= sbase) return die("Veremalulcsordulas"); sp--; break;
        case OP_SWAP: { if (sp < sbase + 2) return die("Veremalulcsordulas"); uint8_t t = st[sp - 1]; st[sp - 1] = st[sp - 2]; st[sp - 2] = t; break; }
        case OP_AND: { if (sp < sbase + 2) return die("Veremalulcsordulas"); sp--; st[sp - 1] &= st[sp]; break; }
        case OP_OR: { if (sp < sbase + 2) return die("Veremalulcsordulas"); sp--; st[sp - 1] |= st[sp]; break; }
        case OP_NOT: if (sp <= sbase) return die("Ures verem"); st[sp - 1] = !st[sp - 1]; break;
        case OP_ORU: { if (sp < sbase + 3) return die("Veremalulcsordulas"); uint8_t o = st[--sp]; uint8_t in = st[--sp]; st[sp - 1] |= o; st[sp++] = in; break; }
        case OP_CLR: sp = sbase; break;
        case OP_CT_NO: case OP_CT_NC: {
          Operand o = dec(pc); pc += 5;
          if (sp <= sbase) return die("Ures verem");
          uint8_t v = rdBool(o); if (op == OP_CT_NC) v = !v;
          st[sp - 1] = st[sp - 1] && v;
          break;
        }
        case OP_CT_P: case OP_CT_N: {
          Operand o = dec(pc); pc += 5; Operand m = dec(pc); pc += 5;
          if (sp <= sbase) return die("Ures verem");
          uint8_t v = rdBool(o), old = rdBool(m);
          uint8_t edge = op == OP_CT_P ? (v && !old) : (!v && old);
          wrBool(m, v);
          st[sp - 1] = st[sp - 1] && edge;
          break;
        }
        case OP_COIL: { Operand o = dec(pc); pc += 5; if (sp <= sbase) return die("Ures verem"); wrBool(o, st[sp - 1]); break; }
        case OP_COILN: { Operand o = dec(pc); pc += 5; if (sp <= sbase) return die("Ures verem"); wrBool(o, !st[sp - 1]); break; }
        case OP_SET: { Operand o = dec(pc); pc += 5; if (sp <= sbase) return die("Ures verem"); if (st[sp - 1]) wrBool(o, 1); break; }
        case OP_RST: { Operand o = dec(pc); pc += 5; if (sp <= sbase) return die("Ures verem"); if (st[sp - 1]) wrBool(o, 0); break; }
        case OP_PCOIL: case OP_NCOIL: {
          Operand o = dec(pc); pc += 5; Operand m = dec(pc); pc += 5;
          if (sp <= sbase) return die("Ures verem");
          uint8_t r = st[sp - 1], old = rdBool(m);
          wrBool(o, op == OP_PCOIL ? (r && !old) : (!r && old));
          wrBool(m, r);
          break;
        }
        case OP_SET_BF: case OP_RESET_BF: {
          Operand o = dec(pc); pc += 5; uint16_t n = code[pc] | (code[pc + 1] << 8); pc += 2;
          if (sp <= sbase) return die("Ures verem");
          if (st[sp - 1] && isMem(o.area)) {
            uint16_t off = o.off; uint8_t bit = o.bit;
            for (uint16_t i = 0; i < n; i++) {
              uint32_t eo; uint8_t *p = res(o.area, off, eo); uint16_t lim = resLimit(o.area);
              if (!p || eo >= lim) break;
              if (op == OP_SET_BF) p[eo] |= (1 << bit); else p[eo] &= ~(1 << bit);
              if (++bit > 7) { bit = 0; off++; }
            }
          }
          break;
        }
        case OP_TRACE: {
          uint16_t id = code[pc] | (code[pc + 1] << 8); pc += 2;
          if (sp <= sbase) return die("Ures verem");
          if (id < MAX_TRACE) { if (st[sp - 1]) trace[id >> 3] |= 1 << (id & 7); else trace[id >> 3] &= ~(1 << (id & 7)); }
          break;
        }
        case OP_JMP: case OP_JMPN: {
          uint16_t t = code[pc] | (code[pc + 1] << 8); pc += 2;
          if (sp <= sbase) return die("Ures verem");
          uint8_t r = st[sp - 1];
          if ((op == OP_JMP && r) || (op == OP_JMPN && !r)) pc = t;
          break;
        }
        case OP_RET: if (sp <= sbase) return die("Ures verem"); if (st[sp - 1]) return true; break;
        case OP_BOX: if (!runBox(pc, now)) return false; break;
        case OP_SYSB: {
          uint16_t so = code[pc] | (code[pc + 1] << 8), co = code[pc + 2] | (code[pc + 3] << 8);
          pc += 4;
          if (so != 0xFFFF && so < SIZE_M) M[so] = (firstScan ? 0x03 : 0) | 0x04;
          if (co != 0xFFFF && co < SIZE_M) {
            uint8_t b = 0;
            for (uint8_t i = 0; i < 8; i++) if ((now % CLOCK_PERIODS[i]) < (uint32_t)(CLOCK_PERIODS[i] / 2)) b |= (uint8_t)(1 << i);
            M[co] = b;
          }
          break;
        }
        case OP_IDX: {
          if (pc + 15 > codeLen) return die("Hibas tombindex");
          uint8_t k = code[pc], area = code[pc + 1], bit = code[pc + 4], stride = code[pc + 5];
          uint16_t off = code[pc + 2] | (code[pc + 3] << 8);
          int32_t lo = (int16_t)(code[pc + 6] | (code[pc + 7] << 8)), hi = (int16_t)(code[pc + 8] | (code[pc + 9] << 8));
          double ix = rdVal(dec(pc + 10), T_DINT);
          pc += 15;
          if (k >= IDX_SLOTS) return die("Hibas tombindex-res");
          if (k == 0) idxBad = false;
          if (ix < lo || ix > hi) {
            slots[k].area = A_NONE; slots[k].off = 0; slots[k].bit = 0; slots[k].lim = 0;
            idxBad = true; idxErrs++; idxLastIx = (int32_t)ix; idxLastLo = (int16_t)lo; idxLastHi = (int16_t)hi;
            break;
          }
          int32_t i = (int32_t)ix;
          uint32_t bp = (uint32_t)off * 8 + bit + (uint32_t)(i - lo) * stride;
          slots[k].area = area; slots[k].off = (uint16_t)(bp >> 3); slots[k].bit = bp & 7; slots[k].lim = (uint16_t)(hi - i + 1);
          break;
        }
        case OP_CALL: {
          uint8_t idx = code[pc];
          uint16_t inst = code[pc + 1] | (code[pc + 2] << 8);
          uint8_t nb = code[pc + 3];
          pc += 4;
          uint32_t bindAt = pc;
          pc += (uint32_t)nb * 11;
          if (pc > codeLen) return die("Hibas hivas");
          if (sp <= sbase) return die("Veremalulcsordulas");
          uint8_t en = st[--sp];
          if (!en) { if (!push(0)) return false; break; }
          if (!hasImg || idx >= img.blockCount) return die("Hianyzo blokk");
          if (++depth > MAX_CALL_DEPTH) return die("Tul mely blokkhivas");
          BlockEntry cb = block(idx);
          uint16_t newL = lTop;
          if ((uint32_t)newL + cb.frame > SIZE_L) return die("Elfogyott a lokalis memoria");
          memset(L + newL, 0, cb.frame);
          // multipéldány (fw 0.14.0): 0x8000 = a hívó példány-DB-jén belül (FB típusú Static)
          uint16_t newDi = inst == 0xFFFF ? 0 : (inst & 0x8000) ? (uint16_t)(diBase + (inst & 0x7FFF)) : inst;
          uint16_t svL = lBase, svDi = diBase, svTop = lTop; uint8_t svSb = sbase;
          // bemenetek: a hívó környezetében olvasunk, a hívottéba írunk
          for (uint8_t i = 0; i < nb; i++) {
            uint32_t q = bindAt + i * 11;
            uint8_t dir = code[q];
            if (!(dir & 1)) continue;
            Operand p = dec(q + 1), a = dec(q + 6);
            double v = rdVal(a, p.type);
            lBase = newL; diBase = newDi;
            wrVal(p, v, p.type);
            lBase = svL; diBase = svDi;
          }
          lBase = newL; diBase = newDi; lTop = newL + cb.frame; sbase = sp;
          IdxSlot svSlots[IDX_SLOTS]; memcpy(svSlots, slots, sizeof slots);   // a kimeneti paraméterek a hívó réseit használják
          if (!execBlock(cb.entry, now)) return false;
          memcpy(slots, svSlots, sizeof slots);
          // kimenetek: a hívott környezetéből olvasunk
          double outv[32]; uint8_t no = 0;
          for (uint8_t i = 0; i < nb && no < 32; i++) {
            uint32_t q = bindAt + i * 11;
            if (!(code[q] & 2)) continue;
            Operand p = dec(q + 1);
            outv[no++] = rdVal(p, p.type);
          }
          sp = sbase;
          lBase = svL; diBase = svDi; lTop = svTop; sbase = svSb;
          no = 0;
          for (uint8_t i = 0; i < nb && no < 32; i++) {
            uint32_t q = bindAt + i * 11;
            if (!(code[q] & 2)) continue;
            Operand p = dec(q + 1), a = dec(q + 6);
            wrVal(a, outv[no++], p.type);
          }
          depth--;
          if (!push(1)) return false;
          break;
        }
        default: return die("Ismeretlen utasitas");
      }
    }
  }

  // --- memória (big-endian, mint az S7) ---
  // Címfeloldás: terület + eltolás -> puffer és tényleges eltolás (eo)
  uint8_t *res(uint8_t a, uint32_t off, uint32_t &eo) {
    switch (a) {
      case A_I: eo = off; return I;
      case A_Q: eo = off; return Q;
      case A_M: eo = off; return M;
      case A_X: eo = off; return X;
      case A_D: eo = off; return D;
      case A_L: eo = lBase + off; return L;
      case A_DI: eo = diBase + off; return D;
    }
    eo = 0; return nullptr;
  }
  uint16_t resLimit(uint8_t a) {
    switch (a) { case A_I: return SIZE_I; case A_Q: return SIZE_Q; case A_M: return SIZE_M; case A_X: return SIZE_X; case A_D: case A_DI: return SIZE_D; case A_L: return SIZE_L; }
    return 0;
  }
  static bool isMem(uint8_t a) { return a <= A_X || a == A_D || a == A_L || a == A_DI; }
  // String: [0] legnagyobb hossz, [1] tényleges hossz, [2..] karakterek – a területen belül (core.js VM.sRef)
  struct SRef { uint8_t *m; uint32_t eo; uint16_t max, len; };
  bool sRef(const Operand &o, SRef &r) {
    if (!isMem(o.area)) return false;
    uint32_t eo = 0; uint8_t *m = res(o.area, o.off, eo);
    uint32_t lim = resLimit(o.area);
    if (!m || eo + 2 > lim) return false;
    uint32_t mx = m[eo]; if (mx > lim - eo - 2) mx = lim - eo - 2;
    r.m = m; r.eo = eo; r.max = (uint16_t)mx; r.len = (uint16_t)(m[eo + 1] < mx ? m[eo + 1] : mx);
    return true;
  }
  int sRead(const Operand &o, uint8_t *buf) { SRef r; if (!sRef(o, r)) return -1; memcpy(buf, r.m + r.eo + 2, r.len); return r.len; }
  bool sWrite(const Operand &o, const uint8_t *b, int n) {
    SRef r; if (!sRef(o, r)) return false;
    int k = n < r.max ? n : r.max;
    if (k > 0) memmove(r.m + r.eo + 2, b, k);
    r.m[r.eo + 1] = (uint8_t)k;
    return k == n;
  }
  uint8_t getBit(uint8_t a, uint32_t off, uint8_t bit) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo >= resLimit(a)) return 0;
    return (p[eo] >> bit) & 1;
  }
  void setBit(uint8_t a, uint32_t off, uint8_t bit, uint8_t v) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo >= resLimit(a)) return;
    if (v) p[eo] |= (1 << bit); else p[eo] &= ~(1 << bit);
  }
  uint32_t readRaw(uint8_t a, uint32_t off, uint8_t size) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo + size > resLimit(a)) return 0;
    if (size == 1) return p[eo];
    if (size == 2) return ((uint32_t)p[eo] << 8) | p[eo + 1];
    return ((uint32_t)p[eo] << 24) | ((uint32_t)p[eo + 1] << 16) | ((uint32_t)p[eo + 2] << 8) | p[eo + 3];
  }
  void writeRaw(uint8_t a, uint32_t off, uint8_t size, uint32_t v) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo + size > resLimit(a)) return;
    if (size == 1) p[eo] = v & 0xFF;
    else if (size == 2) { p[eo] = (v >> 8) & 0xFF; p[eo + 1] = v & 0xFF; }
    else { p[eo] = v >> 24; p[eo + 1] = (v >> 16) & 0xFF; p[eo + 2] = (v >> 8) & 0xFF; p[eo + 3] = v & 0xFF; }
  }

 private:
  uint8_t st[STACK_SIZE];
  uint8_t sp = 0, sbase = 0, depth = 0;
  uint16_t lBase = 0, lTop = 0, diBase = 0;
  uint32_t steps = 0;
  IdxSlot slots[IDX_SLOTS];
  bool idxBad = false, idxPrev = false;
  void clearSlots() { for (uint8_t i = 0; i < IDX_SLOTS; i++) { slots[i].area = A_NONE; slots[i].off = 0; slots[i].bit = 0; slots[i].lim = 0; } }

  bool die(const char *msg) { strncpy(fault, msg, sizeof fault - 1); fault[sizeof fault - 1] = 0; return false; }
  bool push(uint8_t v) { if (sp >= STACK_SIZE) return die("Veremtulcsordulas"); st[sp++] = v ? 1 : 0; return true; }

  void applyForce(uint8_t which) {
    uint8_t *m = which == 0 ? I : Q;
    for (int i = 0; i < 64; i++) if (forceMask[which][i]) m[i] = (m[i] & ~forceMask[which][i]) | (forceVal[which][i] & forceMask[which][i]);
  }

  Operand dec(uint32_t pc) {
    Operand o;
    uint8_t at = code[pc];
    o.area = at >> 4; o.type = at & 15; o.lim = 0xFFFF;
    if (o.area >= 9 && o.area < 9 + IDX_SLOTS) { const IdxSlot &r = slots[o.area - 9]; o.area = r.area; o.bit = r.bit; o.off = r.off; o.lim = r.lim; o.raw = 0; return o; }
    if (o.area == A_K) { o.raw = (uint32_t)code[pc + 1] | ((uint32_t)code[pc + 2] << 8) | ((uint32_t)code[pc + 3] << 16) | ((uint32_t)code[pc + 4] << 24); o.bit = 0; o.off = 0; }
    else { o.bit = code[pc + 1]; o.off = code[pc + 2] | (code[pc + 3] << 8); o.raw = 0; }
    return o;
  }
  uint8_t rdBool(const Operand &o) {
    if (o.area == A_K) return o.raw ? 1 : 0;
    if (!isMem(o.area)) return 0;
    if (o.type == T_BOOL) return getBit(o.area, o.off, o.bit);
    return readRaw(o.area, o.off, typeSize(o.type)) ? 1 : 0;
  }
  void wrBool(const Operand &o, uint8_t v) {
    if (!isMem(o.area)) return;
    if (o.type == T_BOOL) setBit(o.area, o.off, o.bit, v);
  }
  double convert(double v, uint8_t src, uint8_t as) {
    if (as == src || !as) return v;
    if (as == T_REAL) return fr(v);
    if (as == T_LREAL) return v;
    if (isRealT(src)) return wrapT(as, realToIntT(as, v));
    return wrapT(as, v);
  }
  // LReal: 8 bájt big-endian IEEE 754 double
  double rd64(uint8_t a, uint32_t off) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo + 8 > resLimit(a)) return 0;
    uint64_t u = 0; for (int i = 0; i < 8; i++) u = (u << 8) | p[eo + i];
    double d; memcpy(&d, &u, 8); return d;
  }
  void wr64(uint8_t a, uint32_t off, double d) {
    uint32_t eo; uint8_t *p = res(a, off, eo);
    if (!p || eo + 8 > resLimit(a)) return;
    uint64_t u; if (d != d) u = 0x7FF8000000000000ull; else memcpy(&u, &d, 8);
    for (int i = 7; i >= 0; i--) { p[eo + i] = (uint8_t)(u & 0xFF); u >>= 8; }
  }
  double rdVal(const Operand &o, uint8_t as) {
    double v; uint8_t src = o.type;
    if (o.area != A_K && !isMem(o.area)) return 0;
    if (o.area == A_K) {
      if (src == T_REAL) v = bitsToFloat(o.raw);
      else if (src == T_BYTE || src == T_WORD || src == T_DWORD || src == T_USINT || src == T_UINT || src == T_UDINT) v = wrapT(src, (double)o.raw);
      else v = wrapT(src, (double)(int32_t)o.raw);
    } else if (src == T_BOOL) v = getBit(o.area, o.off, o.bit);
    else if (src == T_LREAL) v = rd64(o.area, o.off);
    else {
      uint32_t raw = readRaw(o.area, o.off, typeSize(src));
      if (src == T_REAL) v = bitsToFloat(raw);
      else v = wrapT(src, (double)raw);
    }
    return convert(v, src, as);
  }
  void wrVal(const Operand &o, double v, uint8_t srcType) {
    if (!isMem(o.area)) return;
    uint8_t dst = o.type;
    double x = convert(v, srcType, dst);
    if (dst == T_BOOL) { setBit(o.area, o.off, o.bit, x != 0); return; }
    if (dst == T_REAL) writeRaw(o.area, o.off, 4, floatToBits((float)x));
    else if (dst == T_LREAL) wr64(o.area, o.off, x);
    else writeRaw(o.area, o.off, typeSize(dst), toU32(x));
  }
  // példánymemória: X (OB/FC) vagy az aktuális FB példány-DB-je (0x8000 jelző)
  // 0x8000: az aktuális FB példány-DB-jében; 0x4000: abszolút D-cím (látható példány-DB / DB-tag, fw 0.14.0); különben X
  uint8_t instArea(uint16_t o, uint32_t &eo) { if (o & 0x8000) { eo = (uint32_t)diBase + (o & 0x7FFF); return A_D; } if (o & 0x4000) { eo = o & 0x3FFF; return A_D; } eo = o; return A_X; }
  int32_t xr32(uint16_t o) { uint32_t e; uint8_t a = instArea(o, e); return (int32_t)readRaw(a, e, 4); }
  void xw32(uint16_t o, int32_t v) { uint32_t e; uint8_t a = instArea(o, e); writeRaw(a, e, 4, (uint32_t)v); }
  uint8_t xrb(uint16_t o) { uint32_t e; uint8_t a = instArea(o, e); return (uint8_t)readRaw(a, e, 1); }
  void xwb(uint16_t o, uint8_t v) { uint32_t e; uint8_t a = instArea(o, e); writeRaw(a, e, 1, v); }

  // Doboz dekódolása és végrehajtása – külön (nem beágyazott) függvényben, hogy az operandus-tömb ne a rekurzív
  // execBlock keretét növelje (blokkhívásonként)
  __attribute__((noinline)) bool runBox(uint32_t &pc, uint32_t now) {
    if (pc + 6 > codeLen) return die("Hibas doboz");
    uint8_t id = code[pc], dt = code[pc + 1], dt2 = code[pc + 2];
    uint16_t inst = code[pc + 3] | (code[pc + 4] << 8);
    uint8_t n = code[pc + 5];
    pc += 6;
    if (n > MAX_BOX_OPS) return die("Tul sok operandus");
    if (pc + (uint32_t)n * 5 > codeLen) return die("Hibas doboz");
    Operand ops[MAX_BOX_OPS];
    for (uint8_t i = 0; i < n; i++) { ops[i] = dec(pc); pc += 5; }
    const uint8_t *rpn = nullptr; uint8_t rlen = 0;
    if (id == B_CALCULATE) {
      if (pc >= codeLen) return die("Hibas doboz");
      rlen = code[pc]; rpn = code + pc + 1; pc += 1u + rlen;
      if (pc > codeLen) return die("Hibas doboz");
    }
    return execBox(id, dt, dt2, inst, ops, n, now, rpn, rlen);
  }
  // Real érték írása; a NaN mindig 0x7FC00000 (mint a JS VM-ben), hogy a két gép bitre egyezzen
  void wrReal(const Operand &o, double r) {
    if (!isMem(o.area)) return;
    if (r != r && o.type == T_REAL) writeRaw(o.area, o.off, 4, 0x7FC00000u);
    else wrVal(o, r, T_REAL);
  }
  static double realFn(uint8_t f, double a) {
    switch (f) {
      case B_EXP: return exp(a); case B_LN: return log(a);
      case B_SIN: return sin(a); case B_COS: return cos(a); case B_TAN: return tan(a);
      case B_ASIN: return asin(a); case B_ACOS: return acos(a); case B_ATAN: return atan(a);
      case B_FRAC: return a - trunc(a);
    }
    return NAN;
  }
  // CALCULATE: RPN kiértékelése (lásd core.js CALC_OPS / CALC_FUNCS) – ops[0] = OUT, 1.. = bemenetek és állandók
  bool calc(uint8_t dt, Operand *ops, uint8_t n, const uint8_t *rpn, uint8_t rlen, uint8_t &eno) {
    double stk[34]; uint8_t sn = 0;
    bool isReal = dt == T_REAL, bad = false;
    double lo = 0, hi = 0; rangeOf(dt, lo, hi);
    auto fit = [&](double v) -> double {
      if (isReal) return fr(v);
      if (!isfinite(v) || v < lo || v > hi) bad = true;
      return wrapT(dt, isfinite(v) ? v : 0);
    };
    for (uint8_t i = 0; i < rlen; i++) {
      uint8_t t = rpn[i];
      if (t < 0x40) { if (t < 1 || t >= n || sn >= 32) return die("Hibas keplet"); stk[sn++] = rdVal(ops[t], dt); continue; }
      uint8_t ar = (t <= 0x84 || t == 0x86 || t == 0x9D || t == 0x9E) ? 2 : 1;
      if (t < 0x80 || (t > 0x86 && t < 0x90) || t > 0x9E || sn < ar) return die("Hibas keplet");
      double b = ar == 2 ? stk[--sn] : 0, a = stk[--sn], r;
      switch (t) {
        case 0x80: r = fit(a + b); break;
        case 0x81: r = fit(a - b); break;
        case 0x82: case 0x91: {
          double y = t == 0x91 ? a : b, ex = a * y;
          if (isReal || typeSize(dt) <= 2) r = fit(ex);
          else if (ex < lo || ex > hi) { bad = true; r = wrapT(dt, (double)(uint32_t)(toU32(a) * toU32(y))); }
          else r = ex;
          break;
        }
        case 0x83: if (isReal) r = fr(a / b); else if (b == 0) { bad = true; r = 0; } else r = fit(trunc(a / b)); break;
        case 0x84: if (b == 0) { bad = true; r = 0; } else r = isReal ? fr(fmod(a, b)) : wrapT(dt, (double)((int64_t)a % (int64_t)b)); break;
        case 0x85: r = fit(-a); break;
        case 0x86: r = fr(pow(a, b)); break;
        case 0x90: r = fit(fabs(a)); break;
        case 0x92: r = fr(sqrt(a)); break;
        case 0x9C: r = fr(trunc(a)); break;
        case 0x9D: r = a < b ? a : b; break;
        case 0x9E: r = a > b ? a : b; break;
        default:
          if (t >= 0x93 && t <= 0x9B) r = fr(realFn((uint8_t)(t - 0x93 + B_EXP), a));   // EXP, LN, SIN … ATAN, FRAC
          else return die("Hibas keplet");
      }
      stk[sn++] = r;
    }
    if (sn != 1) return die("Hibas keplet");
    double out = stk[0];
    if (bad || (isReal && !isfinite(out))) eno = 0;
    if (isReal) wrReal(ops[0], out); else wrVal(ops[0], out, dt);
    return true;
  }

  bool dtlRead(const Operand &o, uint8_t *b) {
    if (!isMem(o.area)) return false;
    uint32_t eo = 0; uint8_t *m = res(o.area, o.off, eo);
    if (!m || eo + 12 > resLimit(o.area)) return false;
    memcpy(b, m + eo, 12); return true;
  }
  void dtlWrite(const Operand &o, const uint8_t *b) {
    if (!isMem(o.area)) return;
    uint32_t eo = 0; uint8_t *m = res(o.area, o.off, eo);
    if (!m || eo + 12 > resLimit(o.area)) return;
    memcpy(m + eo, b, 12);
  }
  __attribute__((noinline)) bool dtlCmp(uint8_t id, Operand *ops) {
    uint8_t x[12], y[12]; tm::Dtl a, c;
    if (!dtlRead(ops[0], x) || !dtlRead(ops[1], y) || tm::dtlDecode(x, a) || tm::dtlDecode(y, c)) return false;
    static const uint8_t ix[11] = { 0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11 };
    int r = 0;
    for (int i = 0; i < 11 && !r; i++) r = (int)x[ix[i]] - (int)y[ix[i]];
    switch (id) {
      case B_CMP_EQ: return r == 0; case B_CMP_NE: return r != 0;
      case B_CMP_GE: return r >= 0; case B_CMP_LE: return r <= 0;
      case B_CMP_GT: return r > 0; default: return r < 0;
    }
  }
  // Dátum- és időutasítások (fw 0.12.0) – a core.js VM.tmBox párja; visszatérés: ENO
  __attribute__((noinline)) uint8_t tmBox(uint8_t id, uint8_t dt, uint8_t dt2, Operand *ops, uint8_t n, uint32_t now) {
    const Operand &out = ops[n - 1];
    auto vt = [](uint8_t t) -> uint8_t { return t == T_DATE ? (uint8_t)T_UINT : t == T_TOD ? (uint8_t)T_UDINT : t; };
    auto fits32 = [](int64_t v) { return v >= -2147483648LL && v <= 2147483647LL; };
    auto ret = [&](const Operand &o, uint16_t code) { wrVal(o, code ? (double)((int32_t)code - 0x10000) : 0.0, T_INT); };
    uint8_t b[12]; tm::Dtl a, c;
    switch (id) {
      case B_T_CONV: {
        if (dt == T_DTL) {
          if (!dtlRead(ops[0], b) || tm::dtlDecode(b, a)) return 0;
          if (dt2 == T_DATE) { int64_t d = a.days - tm::DATE_DAYS0; if (d < 0 || d > 65378) return 0; wrVal(out, (double)d, T_UINT); return 1; }
          wrVal(out, (double)a.ms, T_UDINT); return 1;
        }
        double v = rdVal(ops[0], vt(dt));
        if (dt2 == T_DTL) { if (!tm::dtlEncode((int64_t)v + tm::DATE_DAYS0, 0, 0, b)) return 0; dtlWrite(out, b); return 1; }
        double lo = 0, hi = 0; bool has = true;
        if (dt2 == T_DATE) { lo = 0; hi = 65378; } else if (dt2 == T_TOD) { lo = 0; hi = 86399999; } else has = rangeOf(dt2, lo, hi);
        if (has && (v < lo || v > hi)) return 0;
        wrVal(out, v, vt(dt2)); return 1;
      }
      case B_T_ADD: case B_T_SUB: {
        if (n < 3) return 0;
        int64_t t = (int64_t)rdVal(ops[1], T_TIME) * (id == B_T_SUB ? -1 : 1);
        if (dt == T_DTL) {
          if (!dtlRead(ops[0], b) || tm::dtlDecode(b, a)) return 0;
          if (!tm::dtlEncode(a.days, a.ms + t, a.ns, b)) return 0;
          dtlWrite(out, b); return 1;
        }
        if (dt == T_TOD) { wrVal(out, (double)tm::imod((int64_t)rdVal(ops[0], T_UDINT) + t, tm::DAY_MS), T_UDINT); return 1; }
        int64_t r = (int64_t)rdVal(ops[0], T_TIME) + t;
        if (!fits32(r)) return 0;
        wrVal(out, (double)r, T_TIME); return 1;
      }
      case B_T_DIFF: {
        if (n < 3) return 0;
        int64_t r;
        if (dt == T_DTL) {
          uint8_t b2[12];
          if (!dtlRead(ops[0], b) || !dtlRead(ops[1], b2) || tm::dtlDecode(b, a) || tm::dtlDecode(b2, c)) return 0;
          r = (a.days - c.days) * tm::DAY_MS + (a.ms - c.ms);
        } else if (dt == T_DATE) r = ((int64_t)rdVal(ops[0], T_UINT) - (int64_t)rdVal(ops[1], T_UINT)) * tm::DAY_MS;
        else r = (int64_t)rdVal(ops[0], T_UDINT) - (int64_t)rdVal(ops[1], T_UDINT);
        if (!fits32(r)) return 0;
        wrVal(out, (double)r, T_TIME); return 1;
      }
      case B_T_COMBINE: {
        if (n < 3) return 0;
        int64_t d = (int64_t)rdVal(ops[0], T_UINT), t = (int64_t)rdVal(ops[1], T_UDINT);
        if (t >= tm::DAY_MS) return 0;
        if (!tm::dtlEncode(d + tm::DATE_DAYS0, t, 0, b)) return 0;
        dtlWrite(out, b); return 1;
      }
      case B_RD_SYS_T: case B_RD_LOC_T: {
        if (n < 2) return 0;
        int64_t u = clockUtc(now);
        if (id == B_RD_LOC_T) u = tm::tzLocal(tz, u);
        if (!tm::dtlEncode(tm::idiv(u, tm::DAY_MS), tm::imod(u, tm::DAY_MS), 0, b)) { ret(ops[0], 0x8080); return 0; }
        dtlWrite(ops[1], b); ret(ops[0], 0); return 1;
      }
      case B_WR_SYS_T: case B_WR_LOC_T: {
        int e = dtlRead(ops[0], b) ? tm::dtlDecode(b, a) : 1;
        if (e) { ret(out, (uint16_t)(0x8080 + e)); return 0; }
        int64_t u = a.days * tm::DAY_MS + a.ms;
        if (id == B_WR_LOC_T) u -= ((int64_t)tz.off + (tz.dst && n >= 3 && rdVal(ops[1], T_BOOL) != 0 ? tz.dstOff : 0)) * 60000;
        if (u < 0) { ret(out, 0x8081); return 0; }
        setClock(u, now); clkWritten = true;
        ret(out, 0); return 1;
      }
      case B_TIME_TCK: wrVal(out, (double)(now & 0x7FFFFFFFu), T_TIME); return 1;
    }
    return 0;
  }
  __attribute__((noinline)) bool strCmp(uint8_t id, Operand *ops) {
    uint8_t x[256], y[256];
    int nx = sRead(ops[0], x), ny = sRead(ops[1], y);
    if (nx < 0 || ny < 0) return false;
    int c = 0;
    for (int i = 0; i < nx && i < ny && !c; i++) c = (int)x[i] - (int)y[i];
    if (!c) c = nx - ny;
    switch (id) {
      case B_CMP_EQ: return c == 0; case B_CMP_NE: return c != 0;
      case B_CMP_GE: return c >= 0; case B_CMP_LE: return c <= 0;
      case B_CMP_GT: return c > 0; case B_CMP_LT: return c < 0;
    }
    return false;
  }
  // Szövegutasítások (core.js VM.strBox párja, bitre azonosan) – visszatérés: ENO
  __attribute__((noinline)) uint8_t strBox(uint8_t id, uint8_t dt, uint8_t dt2, Operand *ops, uint8_t n) {
    uint8_t a[256], c[256], r[512];
    const Operand &out = ops[n - 1];
    auto I = [&](uint8_t i) -> double { return rdVal(ops[i], T_INT); };
    switch (id) {
      case B_S_MOVE: { int na = sRead(ops[0], a); if (na < 0) return 0; sWrite(out, a, na); return 1; }
      case B_LEN: { int na = sRead(ops[0], a); if (na < 0) return 0; wrVal(out, na, T_INT); return 1; }
      case B_CONCAT: { int na = sRead(ops[0], a), nc = sRead(ops[1], c); if (na < 0 || nc < 0) return 0; memcpy(r, a, na); memcpy(r + na, c, nc); return sWrite(out, r, na + nc) ? 1 : 0; }
      case B_LEFT: case B_RIGHT: {
        int na = sRead(ops[0], a); if (na < 0) return 0;
        double L = I(1);
        if (L < 0) { sWrite(out, nullptr, 0); return 0; }
        int l = L > na ? na : (int)L;
        sWrite(out, id == B_LEFT ? a : a + (na - l), l);
        return 1;
      }
      case B_MID: {
        int na = sRead(ops[0], a); if (na < 0) return 0;
        double L = I(1), P = I(2);
        if (L < 0 || P < 1 || P > na) { sWrite(out, nullptr, 0); return 0; }
        int p0 = (int)P - 1; double e = p0 + L; int end = e > na ? na : (int)e;
        sWrite(out, a + p0, end - p0);
        return 1;
      }
      case B_FIND: {
        int na = sRead(ops[0], a), nc = sRead(ops[1], c); if (na < 0 || nc < 0) return 0;
        int pos = 0;
        if (nc) for (int i = 0; i + nc <= na && !pos; i++) { int q = 0; while (q < nc && a[i + q] == c[q]) q++; if (q == nc) pos = i + 1; }
        wrVal(out, pos, T_INT);
        return 1;
      }
      case B_DELETE: {
        int na = sRead(ops[0], a); if (na < 0) return 0;
        double L = I(1), P = I(2);
        if (L < 0 || P < 1) { sWrite(out, nullptr, 0); return 0; }
        if (P > na) { sWrite(out, a, na); return 1; }
        int p0 = (int)P - 1; double e = p0 + L; int end = e > na ? na : (int)e;
        memcpy(r, a, p0); memcpy(r + p0, a + end, na - end);
        sWrite(out, r, p0 + na - end);
        return 1;
      }
      case B_INSERT: {
        int na = sRead(ops[0], a), nc = sRead(ops[1], c); if (na < 0 || nc < 0) return 0;
        double P = I(2);
        if (P < 0 || P > na) { sWrite(out, nullptr, 0); return 0; }
        int p = (int)P;
        memcpy(r, a, p); memcpy(r + p, c, nc); memcpy(r + p + nc, a + p, na - p);
        return sWrite(out, r, na + nc) ? 1 : 0;
      }
      case B_REPLACE: {
        if (n < 5) return 0;
        int na = sRead(ops[0], a), nc = sRead(ops[1], c); if (na < 0 || nc < 0) return 0;
        double L = I(2), P = I(3);
        if (L < 0 || P < 1 || P > na + 1) { sWrite(out, nullptr, 0); return 0; }
        int p0 = (int)P - 1; double e = p0 + L; int end = e > na ? na : (int)e;
        memcpy(r, a, p0); memcpy(r + p0, c, nc); memcpy(r + p0 + nc, a + end, na - end);
        return sWrite(out, r, p0 + nc + na - end) ? 1 : 0;
      }
      case B_S_CONV: {
        if (dt == T_STRING && dt2 == T_STRING) { int na = sRead(ops[0], a); if (na < 0) return 0; sWrite(out, a, na); return 1; }
        if (dt2 == T_STRING) {
          double v = rdVal(ops[0], dt == T_CHAR ? (uint8_t)T_USINT : dt);
          int nr;
          if (dt == T_CHAR) { r[0] = (uint8_t)((int64_t)v & 255); nr = 1; }
          else { char tmp[24]; nr = snprintf(tmp, sizeof tmp, "%lld", (long long)v); memcpy(r, tmp, nr); }
          return sWrite(out, r, nr) ? 1 : 0;
        }
        int na = sRead(ops[0], a); if (na < 0) return 0;
        if (dt2 == T_CHAR) { if (!na) return 0; wrVal(out, a[0], T_USINT); return 1; }
        int i = 0, nd = 0; bool neg = false; double v = 0;
        while (i < na && a[i] == 32) i++;
        if (i < na && (a[i] == 43 || a[i] == 45)) { neg = a[i] == 45; i++; }
        while (i < na && a[i] >= 48 && a[i] <= 57 && nd < 12) { v = v * 10 + (a[i] - 48); i++; nd++; }
        if (!nd) return 0;
        if (neg) v = -v;
        double lo = 0, hi = 0;
        if (rangeOf(dt2, lo, hi) && (v < lo || v > hi)) return 0;
        wrVal(out, v, dt2);
        return 1;
      }
    }
    return 0;
  }
  bool execBox(uint8_t id, uint8_t dt, uint8_t dt2, uint16_t inst, Operand *ops, uint8_t n, uint32_t now, const uint8_t *rpn = nullptr, uint8_t rlen = 0) {
    if (sp <= sbase) return die("Ures verem");
    // hibás tömbindex (OP_IDX): a doboz nem hajtódik végre – összehasonlítónál az RLO, egyébként az ENO/kimenet 0
    if (idxPrev) { st[sp - 1] = 0; return true; }
    if (id == B_OK || id == B_NOT_OK) {
      if (n < 1) return die("Hibas operandusszam");
      bool v = isfinite(rdVal(ops[0], T_REAL));
      st[sp - 1] = st[sp - 1] && (id == B_OK ? v : !v);
      return true;
    }
    // Összehasonlítók: áramút ÉS feltétel
    if (id >= B_CMP_EQ && id <= B_CMP_LT && dt == T_DTL) {
      if (n < 2) return die("Hibas operandusszam");
      return st[sp - 1] = st[sp - 1] && dtlCmp(id, ops), true;
    }
    if (id >= B_CMP_EQ && id <= B_CMP_LT && dt == T_STRING) {
      if (n < 2) return die("Hibas operandusszam");
      return st[sp - 1] = st[sp - 1] && strCmp(id, ops), true;
    }
    if (id >= B_CMP_EQ && id <= B_CMP_LT) {
      if (n < 2) return die("Hibas operandusszam");
      double a = rdVal(ops[0], dt), c = rdVal(ops[1], dt);
      bool r = false;
      switch (id) {
        case B_CMP_EQ: r = a == c; break; case B_CMP_NE: r = a != c; break;
        case B_CMP_GE: r = a >= c; break; case B_CMP_LE: r = a <= c; break;
        case B_CMP_GT: r = a > c; break; case B_CMP_LT: r = a < c; break;
      }
      st[sp - 1] = st[sp - 1] && r;
      return true;
    }
    if (id == B_IN_RANGE || id == B_OUT_RANGE) {
      if (n < 3) return die("Hibas operandusszam");
      double mn = rdVal(ops[0], dt), v = rdVal(ops[1], dt), mx = rdVal(ops[2], dt);
      bool inr = v >= mn && v <= mx;
      st[sp - 1] = st[sp - 1] && (id == B_IN_RANGE ? inr : !inr);
      return true;
    }
    uint8_t en = st[--sp];
    switch (id) {
      case B_SR: case B_RS: {
        uint8_t q = rdBool(ops[0]);
        if (id == B_SR) { if (en) q = 1; if (rdBool(ops[1])) q = 0; }
        else { if (en) q = 0; if (rdBool(ops[1])) q = 1; }
        wrBool(ops[0], q); return push(q);
      }
      case B_R_TRIG: case B_F_TRIG: {
        uint8_t old = xrb(inst) & 1;
        uint8_t q = id == B_R_TRIG ? (en && !old) : (!en && old);
        xwb(inst, (en ? 1 : 0) | (q ? 2 : 0));
        return push(q);
      }
      case B_P_TRIG: case B_N_TRIG: {
        uint8_t old = rdBool(ops[0]);
        uint8_t q = id == B_P_TRIG ? (en && !old) : (!en && old);
        wrBool(ops[0], en);
        return push(q);
      }
      case B_TP: case B_TON: case B_TOF: case B_TONR: {
        int64_t et = xr32(inst);
        uint32_t start = (uint32_t)xr32(inst + 4);
        int64_t base = xr32(inst + 8);
        uint8_t fl = xrb(inst + 12);
        uint8_t prevIn = fl & 1, q = (fl >> 1) & 1, run = (fl >> 2) & 1;
        uint8_t oi = 0, reset = 0;
        if (id == B_TONR) reset = rdBool(ops[oi++]);
        int64_t pt = (int64_t)rdVal(ops[oi++], T_TIME);
        if (pt < 0) pt = 0;
        const Operand &etOp = ops[oi++];
        int64_t elapsed = (uint32_t)(now - start);
        if (id == B_TON) {
          if (en) {
            if (!prevIn) { start = now; et = 0; }
            else et = elapsed < pt ? elapsed : pt;
            if (et >= pt) et = pt;
            q = et >= pt;
          } else { et = 0; q = 0; }
        } else if (id == B_TOF) {
          if (en) { q = 1; et = 0; run = 0; }
          else {
            if (prevIn) { start = now; run = 1; et = 0; }
            else if (run) et = elapsed < pt ? elapsed : pt;
            if (run && et >= pt) { et = pt; run = 0; q = 0; }
          }
        } else if (id == B_TP) {
          if (en && !prevIn && !run) { start = now; run = 1; et = 0; }
          if (run) {
            int64_t e2 = (uint32_t)(now - start);
            et = e2 < pt ? e2 : pt;
            if (et >= pt) { et = pt; run = 0; }
          }
          if (!run && !en) et = 0;
          q = run;
        } else {
          if (en) {
            if (!prevIn) { start = now; base = et; }
            int64_t s = base + (int64_t)(uint32_t)(now - start);
            et = s < pt ? s : pt;
          } else if (prevIn) { base = et; }
          if (reset) { et = 0; base = 0; start = now; }
          q = et >= pt;
        }
        fl = (en ? 1 : 0) | (q ? 2 : 0) | (run ? 4 : 0);
        xw32(inst, (int32_t)et); xw32(inst + 4, (int32_t)start); xw32(inst + 8, (int32_t)base); xwb(inst + 12, fl);
        if (dt2 & 1) xw32(inst + 16, (int32_t)pt);   // látható példány (fw 0.14.0): IEC_TIMER.PT
        wrVal(etOp, (double)et, T_TIME);
        return push(q);
      }
      case B_CTU: case B_CTD: case B_CTUD: {
        int64_t cv = dt == T_UDINT ? (int64_t)(uint32_t)xr32(inst) : (int64_t)xr32(inst);
        uint8_t fl = xrb(inst + 4);
        double lo, hi; if (!rangeOf(dt, lo, hi)) rangeOf(T_INT, lo, hi);
        bool out;
        if (id == B_CTU) {
          uint8_t rs = rdBool(ops[0]); double pv = rdVal(ops[1], dt);
          if (rs) cv = 0; else if (en && !(fl & 1) && cv < hi) cv++;
          out = cv >= pv;
          fl = (fl & ~5) | (en ? 1 : 0) | (out ? 4 : 0);
          xw32(inst, (int32_t)(uint32_t)cv); xwb(inst + 4, fl);
          wrVal(ops[2], (double)cv, dt);
        } else if (id == B_CTD) {
          uint8_t ld = rdBool(ops[0]); double pv = rdVal(ops[1], dt);
          if (ld) cv = (int64_t)pv; else if (en && !(fl & 2) && cv > lo) cv--;
          out = cv <= 0;
          fl = (fl & ~10) | (en ? 2 : 0) | (out ? 8 : 0);
          xw32(inst, (int32_t)(uint32_t)cv); xwb(inst + 4, fl);
          wrVal(ops[2], (double)cv, dt);
        } else {
          uint8_t cd = rdBool(ops[0]), rs = rdBool(ops[1]), ld = rdBool(ops[2]);
          double pv = rdVal(ops[3], dt);
          if (rs) cv = 0;
          else if (ld) cv = (int64_t)pv;
          else {
            if (en && !(fl & 1) && cv < hi) cv++;
            if (cd && !(fl & 2) && cv > lo) cv--;
          }
          out = cv >= pv;
          fl = (en ? 1 : 0) | (cd ? 2 : 0) | (out ? 4 : 0) | (cv <= 0 ? 8 : 0);
          xw32(inst, (int32_t)(uint32_t)cv); xwb(inst + 4, fl);
          wrBool(ops[4], cv <= 0);
          wrVal(ops[5], (double)cv, dt);
        }
        return push(out);
      }
      case B_RT: {
        if (en) for (uint8_t i = 0; i < 16; i++) xwb(inst + i, 0);
        return push(en);
      }
      case B_GET: case B_PUT: {
        // ops: ID, terület, DB, eltolás, hossz, helyi kezdőcím, BUSY, ERROR, STATUS; példány: [0] jelzők (bit0 előző REQ, bit1 foglalt), [2..3] STATUS
        if (n < 9) return die("Hibas operandusszam");
        uint32_t io; uint8_t ia = instArea(inst, io);
        uint8_t fl = (uint8_t)readRaw(ia, io, 1); uint16_t status = (uint16_t)readRaw(ia, io + 2, 2);
        uint8_t busy = (fl >> 1) & 1, done = 0, err = 0;
        bool put = id == B_PUT;
        uint32_t len = (uint32_t)rdVal(ops[4], T_WORD);
        const Operand &loc = ops[5];
        uint32_t leo = 0; uint8_t *lm = isMem(loc.area) ? res(loc.area, loc.off, leo) : nullptr;
        bool locOk = lm && len && leo + len <= resLimit(loc.area);
        if (busy) {
          int i = -1;
          if (jobs) for (int k = 0; k < PG_MAX_JOBS; k++) if (jobs[k].state && jobs[k].ia == ia && jobs[k].io == io) { i = k; break; }
          if (i < 0) { busy = 0; err = 1; status = 9; }
          else if (jobs[i].state == 3) {
            busy = 0; status = 0; done = 1;
            if (!put) { if (locOk) memcpy(lm + leo, jobs[i].data, len); else { done = 0; err = 1; status = 8; } }
            jobs[i].state = 0;
          } else if (jobs[i].state == 4) { busy = 0; err = 1; status = jobs[i].status; jobs[i].state = 0; }
        } else if (en && !(fl & 1)) {
          if (len < 1 || len > PG_MAX_LEN) { err = 1; status = 6; }
          else if (!locOk) { err = 1; status = 8; }
          else {
            if (!jobs) jobs = (Job *)calloc(PG_MAX_JOBS, sizeof(Job));
            int i = -1;
            if (jobs) for (int k = 0; k < PG_MAX_JOBS; k++) if (!jobs[k].state) { i = k; break; }
            if (i < 0) { err = 1; status = 7; }
            else {
              Job &j = jobs[i];
              j.ia = ia; j.io = (uint16_t)io; j.put = put; j.conn = (uint16_t)rdVal(ops[0], T_WORD); j.area = (uint8_t)rdVal(ops[1], T_BYTE);
              j.db = (uint16_t)rdVal(ops[2], T_WORD); j.off = (uint16_t)rdVal(ops[3], T_WORD); j.len = (uint8_t)len; j.status = 0;
              if (put) memcpy(j.data, lm + leo, len);
              j.state = 1; busy = 1; status = 0;
            }
          }
        }
        fl = (en ? 1 : 0) | (busy ? 2 : 0);
        writeRaw(ia, io, 1, fl); writeRaw(ia, io + 2, 2, status);
        wrBool(ops[6], busy); wrBool(ops[7], err); wrVal(ops[8], (double)status, T_WORD);
        return push(done);
      }
    }
    if (id == B_GET2 || id == B_PUT2) {
      // a core.js VM 'GET2'/'PUT2' párja (bitre azonos): ops: ID, ERROR, STATUS, területenként 5 (terület, DB, eltolás, hossz,
      // helyi kezdőcím); példány: [0] jelzők (bit0 előző REQ, bit1 foglalt), [1] aktuális terület, [2..3] belső kód
      if (n < 8) return die("Hibas operandusszam");
      uint32_t io; uint8_t ia = instArea(inst, io);
      bool put = id == B_PUT2;
      uint8_t na = (uint8_t)((n - 3) / 5); if (na > 4) na = 4;
      uint8_t fl = (uint8_t)readRaw(ia, io, 1), ai = (uint8_t)readRaw(ia, io + 1, 1);
      uint16_t code = 0;
      uint8_t busy = (fl >> 1) & 1, done = 0, err = 0, warn = 0;
      auto alen = [&](uint8_t q) -> uint32_t { return (uint32_t)rdVal(ops[6 + q * 5], T_WORD); };
      auto locOf = [&](uint8_t q, uint32_t &leo) -> uint8_t * {
        const Operand &loc = ops[7 + q * 5];
        uint8_t *lm = isMem(loc.area) ? res(loc.area, loc.off, leo) : nullptr;
        uint32_t l = alen(q);
        return lm && l && leo + l <= resLimit(loc.area) ? lm : nullptr;
      };
      auto issue = [&](uint8_t q) -> uint16_t {
        uint32_t leo = 0; uint8_t *lm = locOf(q, leo);
        if (!lm) return 8;
        if (!jobs) jobs = (Job *)calloc(PG_MAX_JOBS, sizeof(Job));
        int i = -1;
        if (jobs) for (int k = 0; k < PG_MAX_JOBS; k++) if (!jobs[k].state) { i = k; break; }
        if (i < 0) return 7;
        Job &j = jobs[i];
        uint32_t l = alen(q);
        j.ia = ia; j.io = (uint16_t)io; j.put = put; j.conn = (uint16_t)rdVal(ops[0], T_WORD); j.area = (uint8_t)rdVal(ops[3 + q * 5], T_BYTE);
        j.db = (uint16_t)rdVal(ops[4 + q * 5], T_WORD); j.off = (uint16_t)rdVal(ops[5 + q * 5], T_WORD); j.len = (uint8_t)l; j.status = 0;
        if (put) { if (j.area & 0x80) j.data[0] = rdBool(ops[7 + q * 5]) ? 1 : 0; else memcpy(j.data, lm + leo, l); }   // 0x80: egy bit (fw 0.9.1)
        j.state = 1; return 0;
      };
      if (busy) {
        int i = -1;
        if (jobs) for (int k = 0; k < PG_MAX_JOBS; k++) if (jobs[k].state && jobs[k].ia == ia && jobs[k].io == io) { i = k; break; }
        if (i < 0) { busy = 0; err = 1; code = 9; }
        else if (jobs[i].state == 3) {
          jobs[i].state = 0;
          if (!put) { uint32_t leo = 0; uint8_t *lm = ai < na ? locOf(ai, leo) : nullptr; if (!lm) code = 8; else if ((uint8_t)rdVal(ops[3 + ai * 5], T_BYTE) & 0x80) wrBool(ops[7 + ai * 5], jobs[i].data[0] & 1); else memcpy(lm + leo, jobs[i].data, alen(ai)); }
          if (!code && ai + 1 < na) { ai++; code = issue(ai); }
          else if (!code) { busy = 0; done = 1; }
          if (code) { busy = 0; err = 1; }
        } else if (jobs[i].state == 4) { busy = 0; err = 1; code = jobs[i].status; jobs[i].state = 0; }
        if (busy && en && !(fl & 1)) warn = 1;
      } else if (en && !(fl & 1)) {
        int32_t tot = 0;
        for (uint8_t q = 0; q < na; q++) { uint32_t l = alen(q); if (l < 1) tot = -1000000000; tot += (int32_t)l; }
        if (na < 1 || tot < 1 || tot > PG_MAX_LEN) code = 6;
        else { ai = 0; code = issue(0); }
        if (code) err = 1; else busy = 1;
      }
      fl = (en ? 1 : 0) | (busy ? 2 : 0);
      writeRaw(ia, io, 1, fl); writeRaw(ia, io + 1, 1, ai); writeRaw(ia, io + 2, 2, code);
      uint16_t status = err ? pgTiaStatus(code) : busy ? (warn ? 11 : 25) : 0;
      wrBool(ops[1], err); wrVal(ops[2], (double)status, T_WORD);
      return push(done);
    }
    // EN/ENO dobozok
    if (!en) return push(0);
    if (id >= B_S_MOVE && id <= B_S_CONV) { if (n < 2) return die("Hibas operandusszam"); return push(strBox(id, dt, dt2, ops, n)); }
    if (id >= B_T_CONV && id <= B_TIME_TCK) { if (n < 1) return die("Hibas operandusszam"); return push(tmBox(id, dt, dt2, ops, n, now)); }
    if (id >= B_SRT_DINT && id <= B_EN_AIRT) { if (n < 1) return die("Hibas operandusszam"); return push(irqBox(id, ops, n, now)); }
    if (id == B_DPRD_DAT || id == B_DPWR_DAT) { if (n < 4) return die("Hibas operandusszam"); return push(dpBox(id, ops)); }
    uint8_t eno = 1;
    bool isReal = isRealT(dt), isL = dt == T_LREAL;
    auto rnd = [&](double v) -> double { return isL ? v : fr(v); };   // Real → 32 bit, LReal → 64 bit
    double lo = 0, hi = 0; bool hasRng = rangeOf(dt, lo, hi);
    auto fitInt = [&](double v) -> double { if (!isReal && hasRng && (v < lo || v > hi)) eno = 0; return wrapT(dt, v); };
    switch (id) {
      case B_ADD: case B_SUB: case B_MUL: case B_DIV: case B_MOD: case B_MIN: case B_MAX: {
        // bővíthető (ADD, MUL, MIN, MAX): IN1..INn, OUT – balról jobbra, lépésenként (mint a JS VM)
        if (n < 3) return die("Hibas operandusszam");
        uint8_t ni = n - 1;
        double r = rdVal(ops[0], dt);
        for (uint8_t q = 1; q < ni; q++) {
          double a = r, b = rdVal(ops[q], dt);
          if (isReal) {
            if (id == B_ADD) r = rnd(a + b); else if (id == B_SUB) r = rnd(a - b);
            else if (id == B_MUL) r = rnd(a * b);
            else if (id == B_DIV) { r = rnd(a / b); if (!isfinite(r)) eno = 0; }
            else if (id == B_MIN) r = a < b ? a : b; else if (id == B_MAX) r = a > b ? a : b;
            else return die("MOD nem Real");
          } else {
            if (id == B_ADD) r = fitInt(a + b);
            else if (id == B_SUB) r = fitInt(a - b);
            else if (id == B_MUL) {
              double exact = a * b;
              if (typeSize(dt) <= 2) r = fitInt(exact);
              else if (exact < lo || exact > hi) { eno = 0; r = wrapT(dt, (double)(uint32_t)(toU32(a) * toU32(b))); }
              else r = exact;
            } else if (id == B_DIV) { if (b == 0) { eno = 0; r = 0; } else r = fitInt(trunc(a / b)); }
            else if (id == B_MOD) { if (b == 0) { eno = 0; r = 0; } else r = wrapT(dt, (double)((int64_t)a % (int64_t)b)); }
            else if (id == B_MIN) r = a < b ? a : b; else r = a > b ? a : b;
          }
        }
        wrVal(ops[ni], r, dt); break;
      }
      case B_NEG: { double a = rdVal(ops[0], dt); wrVal(ops[1], isReal ? -a : fitInt(-a), dt); break; }
      case B_ABS: { double a = rdVal(ops[0], dt); wrVal(ops[1], isReal ? fabs(a) : fitInt(fabs(a)), dt); break; }
      case B_INC: case B_DEC: { double a = rdVal(ops[0], dt); wrVal(ops[0], fitInt(id == B_INC ? a + 1 : a - 1), dt); break; }
      case B_LIMIT: {
        double mn = rdVal(ops[0], dt), v = rdVal(ops[1], dt), mx = rdVal(ops[2], dt);
        if (mn > mx) eno = 0;
        wrVal(ops[3], v < mn ? mn : (v > mx ? mx : v), dt); break;
      }
      case B_SQR: { uint8_t rt = isL ? T_LREAL : T_REAL; double a = rdVal(ops[0], rt); wrVal(ops[1], rnd(a * a), rt); break; }
      case B_SQRT: { uint8_t rt = isL ? T_LREAL : T_REAL; double a = rdVal(ops[0], rt); if (a < 0) eno = 0; wrVal(ops[1], rnd(sqrt(a)), rt); break; }
      case B_MOVE: { double a = rdVal(ops[0], dt); for (uint8_t q = 1; q < n; q++) wrVal(ops[q], a, dt); break; }
      case B_CONV: {
        double a = rdVal(ops[0], dt), r;
        double lo2 = 0, hi2 = 0; rangeOf(dt2, lo2, hi2);
        if (dt2 == T_REAL) r = fr(a);
        else if (dt2 == T_LREAL) r = a;
        else if (isRealT(dt)) {
          double iv = roundHalfEven(a);
          if (!isfinite(iv) || iv < lo2 || iv > hi2) eno = 0;
          r = wrapT(dt2, realToIntT(dt2, iv));
        } else {
          if (a < lo2 || a > hi2) eno = 0;
          r = wrapT(dt2, a);
        }
        wrVal(ops[1], r, dt2); break;
      }
      case B_ROUND: case B_TRUNC: case B_CEIL: case B_FLOOR: {
        double a = rdVal(ops[0], isL ? T_LREAL : T_REAL);
        double r = id == B_ROUND ? roundHalfEven(a) : id == B_TRUNC ? trunc(a) : id == B_CEIL ? ceil(a) : floor(a);
        if (isRealT(dt2)) { wrVal(ops[1], dt2 == T_REAL ? fr(r) : r, dt2); break; }
        double lo2 = 0, hi2 = 0; rangeOf(dt2, lo2, hi2);
        if (!isfinite(r) || r < lo2 || r > hi2) eno = 0;
        wrVal(ops[1], wrapT(dt2, realToIntT(dt2, r)), dt2); break;
      }
      case B_NORM_X: {
        double fmn = fr(rdVal(ops[0], dt)), fv = fr(rdVal(ops[1], dt)), fmx = fr(rdVal(ops[2], dt));
        double den = fr(fmx - fmn);
        double r = den == 0 ? 0 : fr(fr(fv - fmn) / den);
        if (den == 0) eno = 0;
        wrVal(ops[3], r, T_REAL); break;
      }
      case B_SCALE_X: {
        double fmn = fr(rdVal(ops[0], dt)), v = rdVal(ops[1], T_REAL), fmx = fr(rdVal(ops[2], dt));
        double r = fr(fr(v * fr(fmx - fmn)) + fmn);
        if (isReal) wrVal(ops[3], r, T_REAL);
        else {
          double ri = realToIntT(dt, roundHalfEven(r));
          if (ri < lo || ri > hi) eno = 0;
          wrVal(ops[3], wrapT(dt, ri), dt);
        }
        break;
      }
      case B_AND_W: case B_OR_W: case B_XOR_W: {
        if (n < 3) return die("Hibas operandusszam");
        uint8_t ni = n - 1;
        uint32_t r = toU32(rdVal(ops[0], dt));
        for (uint8_t q = 1; q < ni; q++) { uint32_t b = toU32(rdVal(ops[q], dt)); r = id == B_AND_W ? (r & b) : id == B_OR_W ? (r | b) : (r ^ b); }
        wrVal(ops[ni], wrapT(dt, (double)r), dt); break;
      }
      case B_INV: { uint32_t a = toU32(rdVal(ops[0], dt)); wrVal(ops[1], wrapT(dt, (double)(~a)), dt); break; }
      case B_SHR: case B_SHL: case B_ROR: case B_ROL: {
        uint32_t a = toU32(rdVal(ops[0], dt));
        int32_t nn = (int32_t)rdVal(ops[1], T_INT);
        uint32_t bits = typeSize(dt) * 8, r;
        if (nn < 0) nn = 0;
        uint32_t k = (uint32_t)nn;
        uint32_t mask = bits == 32 ? 0xFFFFFFFFu : ((1u << bits) - 1);
        if (id == B_SHR) r = k >= bits ? 0 : (a >> k);
        else if (id == B_SHL) r = k >= bits ? 0 : (a << k);
        else {
          k %= bits;
          if (k == 0) r = a;
          else if (id == B_ROR) r = ((a >> k) | (a << (bits - k))) & mask;
          else r = ((a << k) | (a >> (bits - k))) & mask;
        }
        wrVal(ops[2], wrapT(dt, (double)r), dt); break;
      }
      case B_EXP: case B_LN: case B_SIN: case B_COS: case B_TAN: case B_ASIN: case B_ACOS: case B_ATAN: case B_FRAC: {
        double r = fr(realFn(id, rdVal(ops[0], T_REAL)));
        if (!isfinite(r)) eno = 0;
        wrReal(ops[1], r); break;
      }
      case B_EXPT: {
        double a = rdVal(ops[0], T_REAL), x = rdVal(ops[1], dt2);
        double r = fr(pow(a, x));
        if (!isfinite(r)) eno = 0;
        wrReal(ops[2], r); break;
      }
      case B_CALCULATE: if (!rpn || n < 1) return die("Hibas keplet"); if (!calc(dt, ops, n, rpn, rlen, eno)) return false; break;
      case B_SWAP: {
        uint32_t a = toU32(rdVal(ops[0], dt)), r;
        if (dt == T_WORD) r = ((a & 0xFF) << 8) | ((a >> 8) & 0xFF);
        else r = ((a & 0xFF) << 24) | ((a & 0xFF00) << 8) | ((a >> 8) & 0xFF00) | (a >> 24);
        wrVal(ops[1], (double)r, dt); break;
      }
      case B_MOVE_BLK: case B_UMOVE_BLK: case B_FILL_BLK: case B_UFILL_BLK: {
        uint8_t sz = typeSize(dt);
        double cnt = rdVal(ops[1], T_INT);
        if (cnt <= 0 || sz == 0) { if (cnt < 0) eno = 0; break; }
        uint32_t nb = (uint32_t)cnt * sz;
        const Operand &src = ops[0], &dst = ops[2];
        // tömbelem: a másolás nem lóghat ki a tömbből (OP_IDX hátralévő elemszáma)
        if ((dst.lim != 0xFFFF && cnt > dst.lim) || ((id == B_MOVE_BLK || id == B_UMOVE_BLK) && src.lim != 0xFFFF && cnt > src.lim)) { eno = 0; break; }
        uint32_t deo = 0; uint8_t *dm = isMem(dst.area) ? res(dst.area, dst.off, deo) : nullptr;
        if (!dm || deo + nb > resLimit(dst.area)) { eno = 0; break; }
        if (id == B_MOVE_BLK || id == B_UMOVE_BLK) {
          uint32_t seo = 0; uint8_t *sm = isMem(src.area) ? res(src.area, src.off, seo) : nullptr;
          if (!sm || seo + nb > resLimit(src.area)) { eno = 0; break; }
          memmove(dm + deo, sm + seo, nb);
        } else {
          double v = rdVal(src, dt);
          for (uint32_t i = 0; i < (uint32_t)cnt; i++) { Operand o = dst; o.type = dt; o.bit = 0; o.off = (uint16_t)(dst.off + i * sz); wrVal(o, v, dt); }
        }
        break;
      }
      case B_SEL: { uint8_t g = rdBool(ops[0]); wrVal(ops[3], rdVal(ops[g ? 2 : 1], dt), dt); break; }
      case B_MUX: {
        if (n < 4) return die("Hibas operandusszam");
        int32_t m = n - 3; double kk = rdVal(ops[0], T_INT);
        if (kk >= 0 && kk < m) wrVal(ops[m + 2], rdVal(ops[1 + (int32_t)kk], dt), dt);
        else { eno = 0; if (ops[m + 1].area != A_NONE) wrVal(ops[m + 2], rdVal(ops[m + 1], dt), dt); }
        break;
      }
      case B_DEMUX: {
        if (n < 4) return die("Hibas operandusszam");
        int32_t m = n - 3; double kk = rdVal(ops[0], T_INT), v = rdVal(ops[1], dt);
        if (kk >= 0 && kk < m) wrVal(ops[2 + (int32_t)kk], v, dt);
        else { eno = 0; wrVal(ops[m + 2], v, dt); }
        break;
      }
      case B_DECO: {
        uint32_t bits = typeSize(dt) * 8, sh = toU32(rdVal(ops[0], T_INT)) & (bits - 1);
        wrVal(ops[1], (double)(1u << sh), dt); break;
      }
      case B_ENCO: {
        uint32_t a = toU32(rdVal(ops[0], dt)), r = 0;
        if (a == 0) eno = 0; else while (!((a >> r) & 1)) r++;
        wrVal(ops[1], (double)r, T_INT); break;
      }
      case B_RE_TRIGR: retrig = true; if (onRetrig) onRetrig(); break;
      case B_STP: stopReq = true; break;
      default: return die("Nem tamogatott utasitas");
    }
    return push(eno);
  }
};

}  // namespace tplc
