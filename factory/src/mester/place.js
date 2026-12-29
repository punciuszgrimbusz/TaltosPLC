// Mester mód – a szekrények szerelőlapjainak helye és a koordináták átszámítása
export const CABINET = 'kapcsoloszekreny', SMALL = 'kisszekreny', OPEN = 'szerelolap', BASE = 0.6, PLATE = -2 / 16;      // a nagy szekrény szerelőlapjának alsó éle és minden lap mélysége a szekrény közepéhez (cella)
export const isCabinet = (e) => e.type === CABINET || e.type === SMALL || e.type === OPEN;
export const cabinetOf = (s) => s.elems.find((e) => e.type === CABINET) || null;
// a szerelőlap mérete (mm) és alsó éle (cella); inner / under: a fenéklemez belső és külső síkja a lap alsó éléhez, side: az oldalfal külső síkja a lap szélétől.
// Minden szekrényben ugyanannyi; a kis szerelőlapnak (open) csak egy keskeny, felhajtott pereme van, ott felül is kivezethető a kábel
export const plateOf = (e) => (e.type === OPEN ? { w: e.p.w * 1000 - 125, h: e.p.hh * 1000 - 125, base: e.p.h + 1 / 16, inner: 0, under: -62.5, side: 62.5, open: true } : Object.assign(e.type === CABINET ? { w: 3200, h: 1700, base: BASE } : { w: e.p.w * 1000 - 300, h: e.p.hh * 1000, base: e.p.lab + 0.35 }, { inner: -225, under: -350, side: 150 }));
// ---- helyek: elem (voxel) → világ (cella) → a nagy szekrény előlapja (mm) ----
const CS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const spin = (r, x, z) => { const [c, s] = CS[((r % 4) + 4) % 4]; return [x * c + z * s, -x * s + z * c]; };
export const worldOf = (e, at) => { const [x, z] = spin(e.rot, at[0] / 16, at[2] / 16); return [e.x + x, at[1] / 16, e.z + z]; };
export const worldDir = (e, d) => { const [x, z] = spin(e.rot, d[0], d[2]); return [x + 0, d[1], z + 0]; };
export const toPanel = (c, [x, y, z], base = BASE) => { const [a, b] = spin(-c.rot, x - c.x, z - c.z); return [a * 1000, (y - base) * 1000, (b - PLATE) * 1000]; };
export const fromPanel = (c, [x, y, z], base = BASE) => { const [a, b] = spin(c.rot, x / 1000, z / 1000 + PLATE); return [c.x + a, y / 1000 + base, c.z + b]; };
// Szerelőlap a dokumentum közös számegyenesén (fal/model.js, STRIDE): out / dir a nagy szekrény mm-rendszerébe, in / und onnan vissza. A nagy szekrényé maga az alap.
export function boardFor(cab, e, stride) {
  const q = plateOf(e), k = e.slot || 0, b = Object.assign({}, q, { k, x0: k * stride, id: e.id, name: e.name, e }); if (e === cab) return b; const x0 = b.x0;
  b.out = ([x, y, z]) => toPanel(cab, fromPanel(e, [x - x0, y, z], q.base)); b.in = (p) => { const r = toPanel(e, fromPanel(cab, p), q.base); r[0] += x0; return r; };
  b.dir = (d) => { const w = worldDir(e, d), [x, z] = spin(-cab.rot, w[0], w[2]); return [x + 0, w[1], z + 0]; }; b.und = (d) => { const [x, z] = spin(cab.rot, d[0], d[2]), [u, v] = spin(-e.rot, x, z); return [u + 0, d[1], v + 0]; };
  return b;
}
