// Mester mód – a gépszekrény helye és a koordináták átszámítása
export const CABINET = 'kapcsoloszekreny', BASE = 0.6, PLATE = -2 / 16;      // a szerelőlap alsó éle és mélysége a szekrény közepéhez (cella)
export const cabinetOf = (s) => s.elems.find((e) => e.type === CABINET) || null;
// ---- helyek: elem (voxel) → világ (cella) → a szekrény előlapja (mm) ----
const CS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const spin = (r, x, z) => { const [c, s] = CS[((r % 4) + 4) % 4]; return [x * c + z * s, -x * s + z * c]; };
export const worldOf = (e, at) => { const [x, z] = spin(e.rot, at[0] / 16, at[2] / 16); return [e.x + x, at[1] / 16, e.z + z]; };
export const worldDir = (e, d) => { const [x, z] = spin(e.rot, d[0], d[2]); return [x + 0, d[1], z + 0]; };
export const toPanel = (c, [x, y, z]) => { const [a, b] = spin(-c.rot, x - c.x, z - c.z); return [a * 1000, (y - BASE) * 1000, (b - PLATE) * 1000]; };
export const fromPanel = (c, [x, y, z]) => { const [a, b] = spin(c.rot, x / 1000, z / 1000 + PLATE); return [c.x + a, y / 1000 + BASE, c.z + b]; };
