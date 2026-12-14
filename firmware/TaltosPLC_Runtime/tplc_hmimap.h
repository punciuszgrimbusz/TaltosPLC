// TaltosPLC – HMI-változók regisztertérképe a HMI-panelhez (fw 0.4.2)
// A PROFINET IO controller / IO device mintájára a PLC a vezérlő: ő keresi meg a panelt (RTU-n slave-címmel, TCP-n
// névvel/IP-címmel), ciklikusan beírja neki a HMI-változók értékét, és lekérdezi tőle a kezelő írásait. A panel csak
// válaszol (Modbus slave / szerver) – így a PLC-n nincs hálózatról megnyitható Modbus-port.
//
// Értékregiszterek (a panelen 100-tól): a panel saját HMI-változótáblája (fw 0.4.3: a programkép 'HPT1' függelékéből,
// HTG1-formátumban – ugyanaz a fehérlista-elv, mint a webes HMI /hmi.tags-énél)
// sorrendjében. Bool = 1 regiszter (0/1), Byte = 1 (alsó bájt), Word/Int = 1, DWord/DInt/Real/Time = 2 regiszter
// (felső szó elöl, mint az S7 memóriában). Írni csak az írhatónak jelölt M/DB-változót lehet.
// Aláírás: a panel HTG1-táblájának CRC32-je – ebből látja a PLC, hogy a panel ugyanahhoz a HMI-tervhez tartozik-e
// (mint a PROFINET-nél az elvárt és a tényleges modul összevetése).
// Tiszta logika (PC-n is fordul): a memóriát sablonparaméterként kapja (area(terület, méret&) → mutató).
// Licenc: MIT
#pragma once
#include <stdint.h>
#include <string.h>
#include "tplc_net.h"

namespace thm {

static const uint16_t VAL_BASE = 100, MAP_VER = 1;
static const uint16_t MAGIC_PANEL = 0x5448;   // 'TH' – a HMI-panel regisztereinek első szava
static const uint8_t EX_FUNC = 1, EX_ADDR = 2, EX_VALUE = 3, EX_FAIL = 4;
// a VM memóriaterületei (tplc_vm.h: A_I = 0, A_Q = 1, A_M = 2, …, A_D = 6)
static const uint8_t AR_M = 2, AR_D = 6;

inline uint8_t regsOf(const tnet::Tag &t) { return t.bit != 0xFF ? 1 : (t.size > 2 ? 2 : 1); }
inline bool writable(const tnet::Tag &t) { return (t.flags & 1) && (t.area == AR_M || t.area == AR_D); }

struct Map {
  const tnet::Tag *t = nullptr;
  uint16_t n = 0, regs = 0;
  uint32_t sig = 0;
  uint16_t start[tnet::MAX_TAGS + 1];
  void build(const tnet::Tag *tags, uint16_t count, uint32_t signature) {
    t = tags; n = count > tnet::MAX_TAGS ? tnet::MAX_TAGS : count; sig = signature;
    uint16_t r = 0;
    for (uint16_t i = 0; i < n; i++) { start[i] = r; r += regsOf(t[i]); }
    start[n] = r; regs = r;
  }
  void clear() { n = 0; regs = 0; sig = 0; start[0] = 0; }
  // a relatív (VAL_BASE-től számított) regisztert tartalmazó változó indexe
  int tagAt(uint16_t rel) const {
    if (rel >= regs) return -1;
    uint16_t lo = 0, hi = n;   // start[lo] <= rel < start[hi]
    while (hi - lo > 1) { uint16_t m = (uint16_t)((lo + hi) / 2); if (start[m] <= rel) lo = m; else hi = m; }
    return lo;
  }
};

// egy változó értéke regiszterekként (big-endian bájtok, regsOf(t) * 2 bájt); false: a cím a memórián kívül
template <class M> bool tagRegs(const tnet::Tag &t, M &mem, uint8_t *out) {
  uint16_t size = 0; const uint8_t *m = mem.area(t.area, size);
  uint16_t need = t.bit != 0xFF ? 1 : t.size;
  if (!m || t.off + need > size) { memset(out, 0, regsOf(t) * 2); return false; }
  if (t.bit != 0xFF) { out[0] = 0; out[1] = (m[t.off] >> t.bit) & 1; }
  else if (t.size == 1) { out[0] = 0; out[1] = m[t.off]; }
  else memcpy(out, m + t.off, t.size);
  return true;
}
// értékregiszterek kiolvasása (rel = VAL_BASE-től), out: cnt * 2 bájt
template <class M> void readVals(const Map &mp, M &mem, uint16_t rel, uint16_t cnt, uint8_t *out) {
  int i = mp.tagAt(rel);
  uint16_t k = 0;
  while (k < cnt && i >= 0 && i < mp.n) {
    uint8_t b[4]; tagRegs(mp.t[i], mem, b);
    for (uint16_t r = mp.start[i]; r < mp.start[i + 1] && k < cnt; r++) {
      if (r >= rel) { uint16_t o = (uint16_t)((r - mp.start[i]) * 2); out[k * 2] = b[o]; out[k * 2 + 1] = b[o + 1]; k++; }
    }
    i++;
  }
  for (; k < cnt; k++) { out[k * 2] = 0; out[k * 2 + 1] = 0; }
}
// egy változó írása a regisztereiből (regsOf(t) * 2 bájt); 0 = rendben, különben Modbus-kivételkód
template <class M> uint8_t writeTag(const tnet::Tag &t, M &mem, const uint8_t *v, bool check = true) {
  if (check && !writable(t)) return EX_ADDR;
  uint16_t size = 0; uint8_t *m = mem.area(t.area, size);
  uint16_t need = t.bit != 0xFF ? 1 : t.size;
  if (!m || t.off + need > size) return EX_FAIL;
  if (t.bit != 0xFF) { if (v[0] | v[1]) m[t.off] |= (uint8_t)(1 << t.bit); else m[t.off] &= (uint8_t)~(1 << t.bit); }
  else if (t.size == 1) { if (v[0]) return EX_VALUE; m[t.off] = v[1]; }
  else memcpy(m + t.off, v, t.size);
  return 0;
}
// index alapján (a panel írási parancsa): a regiszterszámnak egyeznie kell
template <class M> uint8_t writeTagIdx(const Map &mp, M &mem, uint16_t idx, const uint8_t *v, uint8_t nregs) {
  if (idx >= mp.n) return EX_ADDR;
  if (nregs != regsOf(mp.t[idx])) return EX_VALUE;
  if (!writable(mp.t[idx])) return EX_ADDR;
  if (mp.t[idx].size == 1 && mp.t[idx].bit == 0xFF && v[0]) return EX_VALUE;
  return writeTag(mp.t[idx], mem, v);
}

}  // namespace thm
