// A jelzőoszlop lámpái: a Csarnok és a Gyakorlófal közös leírása. Az 1. lámpa van alul.
export const LAMP_MAX = 5;
// szín → [felirat, jel neve]; az alapértelmezett három lámpa jele a korábbi jelenetekével azonos (Zold, Sarga, Piros)
export const LAMP_COLORS = { green: ['Zöld', 'Zold'], yellow: ['Sárga', 'Sarga'], red: ['Piros', 'Piros'], blue: ['Kék', 'Kek'], white: ['Fehér', 'Feher'] };
const DEF = ['green', 'yellow', 'red', 'blue', 'white'], NTH = (i) => 'c' + (i + 1);
// a két világ paraméterleírása csak a választólista fajtájának nevében tér el
export const lampParams = (selKind) => [{ key: 'n', label: 'Lámpák száma', kind: 'num', def: 3, min: 1, max: LAMP_MAX, step: 1, unit: 'db' }].concat(DEF.map((c, i) => ({
  key: NTH(i), label: `${i + 1}. lámpa színe${i ? '' : ' (alul)'}`, kind: selKind, def: c, options: Object.fromEntries(Object.entries(LAMP_COLORS).map(([k, v]) => [k, v[0]])), show: (p) => p.n > i })));
// → [{ key, label, color }] alulról felfelé; az azonos színűek sorszámot kapnak
export function lampsOf(p) {
  const seen = {};
  return DEF.slice(0, p.n).map((_, i) => { const color = p[NTH(i)], [label, key] = LAMP_COLORS[color], k = seen[color] = (seen[color] || 0) + 1; return { key: key + (k > 1 ? k : ''), label: label + (k > 1 ? ' ' + k : ''), color }; });
}
