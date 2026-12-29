// Mester mód – a gépelemek mint bekötendő eszközök a kapcsolószekrény felől nézve (a Gyakorlófal elemkatalógusának rejtett tételei)
import { ELEMENTS } from '../elements.js';
import { PARTS, PINS, PLUG_POWER } from '../fal/parts.js';
import { STROKE, airOf, hasRig, rig, socketsOf } from './rig.js';

const socks = (p) => socketsOf(p.e), pw = (s) => PLUG_POWER[s.kind];
function def(type, cyl, dbl) {
  const d = ELEMENTS[type];
  return {
    name: d.name, cat: '', prefix: d.prefix, field: true, size: [10, 10, 10], params: [], ops: () => [], parts: () => [], look: {}, ...(cyl ? { cyl: true, dbl } : {}),
    ports: (p) => [...socks(p).map((s) => ({ k: s.k, kind: s.kind, label: `${s.k} ${s.label}`, z: 0, names: Object.fromEntries(s.sigs.map((g) => [g.pin, g.label])) })), ...airOf(p.e).map((a) => ({ k: a.k, kind: 'air', label: a.label, dir: [0, 0], z: 0 })), ...rig(p.e).ports.map((q) => ({ k: q.k, kind: q.kind, label: q.label, z: 0 }))],
    tagOf: (p, k) => { const s = sigOf(p.e, k); return s && s.key !== 'Jel' ? s.key : ''; },
    // a henger csatlakozóira szerelt fojtó-visszacsapó szelepek nyitása (%)
    ...(cyl ? { throttles: (p) => { const f = p.e.fit || {}, o = {}; if (f.fa) o.A = f.fa; if (dbl && f.fb) o.B = f.fb; return o; } } : {}),
    loads: (p) => socks(p).flatMap((s) => [['P:' + s.k, `${s.k}.${pw(s)[0]}`, `${s.k}.${pw(s)[1]}`], ...s.sigs.filter((g) => g.dir === 'Q').map((g) => ['q:' + g.key, `${s.k}.${g.pin}`, `${s.k}.${pw(s)[1]}`])]),
    allDrivers: (p) => socks(p).flatMap((s) => s.sigs.filter((g) => g.dir === 'I').map((g) => [`${s.k}.${pw(s)[0]}`, `${s.k}.${g.pin}`])),
    drivers: (p, st) => socks(p).flatMap((s) => (st.v(`${s.k}.${pw(s)[1]}`) !== 0 ? [] : s.sigs.filter((g) => g.dir === 'I' && st.sig && st.sig[g.key]).map((g) => [`${s.k}.${pw(s)[0]}`, `${s.k}.${g.pin}`]))),
    ...(cyl || !rig({ type, p: Object.fromEntries(d.params.map((x) => [x.key, x.def])) }).air.length ? {} : { air: () => [] }),
  };
}
export const sigOf = (e, k) => { const i = k.indexOf('.'), s = rig(e).sockets.find((x) => x.k === k.slice(0, i)); return s && s.sigs.find((g) => g.pin === k.slice(i + 1)); };
export const typeOf = (e) => 'mg:' + e.type + (e.type === 'henger' ? ':' + e.p.kind : '');
for (const t of Object.keys(ELEMENTS)) if (hasRig(t)) for (const [k, d] of t === 'henger' ? [['mg:henger:egy', def(t, true, false)], ['mg:henger:ket', def(t, true, true)]] : [['mg:' + t, def(t)]]) {
  // érintkezőnként a jel nevével: ez lesz a PLC-változó megjegyzése
  d.pins = (q) => (PINS[q.kind] ? PINS[q.kind].map((n) => ({ k: q.k + '.' + n, kind: 'el', label: `(${(q.names || {})[n] || n + '. ér'})` })) : [q]);
  Object.defineProperty(PARTS, k, { value: d, enumerable: false });
}
// egy gépelem a szekrény felől: at(p) = a csatlakozó helye a szekrény előlapjának rendszerében (mm)
export const fieldItem = (e, at) => ({ id: e.id, type: typeOf(e), name: e.name, x: 0, y: 0, rot: 0, sw: {}, p: { e, stroke: Math.round((e.p.stroke || 0) * STROKE) }, at });
