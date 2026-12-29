// Mester mód – működés: a csarnok fizikája, de minden elem csak azt kapja meg, amit a szekrényből kábelen vagy csövön valóban megkap.
import { Sim } from '../sim.js';
import { WallSim } from '../fal/sim.js';
import { PLUG_POWER } from '../fal/parts.js';
import { signalsOf } from '../elements.js';
import { GATE_BAR, GRIP_BAR, missing, mounted, rig, socketsOf } from './rig.js';
import { cabinetOf } from './model.js';

export class MSim extends Sim {
  // ws: a szekrény működése (WallSim); álló gépnél is él, futás közben ez a szimuláció lépteti
  constructor(R, scene, ws, seed) { super(R, scene, null, seed); this.ws = ws; this.feed(); }
  st(e) { return this.ws && this.ws.st.get(e.id); }
  powered(e, k) { const s = this.st(e); return !!(s && s.el['P:' + k]); }
  bar(e, k) { return this.ws ? this.ws.press(e.id + '.' + k) : 0; }
  live(i) { return mounted(i.e, 'motor') && this.powered(i.e, 'X1'); }
  // egy jel a gép felé: felszerelt egység, 24 V a csatlakozóján és jel a saját érintkezőjén
  output(key) {
    if (this.force.has(key)) return this.force.get(key);
    const n = key.indexOf('.'), i = this.byId && this.byId.get(key.slice(0, n)), k = key.slice(n + 1), s = i && this.st(i.e); if (!s) return 0;
    if (i.e.type === 'kapu') return this.bar(i.e, 'A') >= GATE_BAR ? 1 : 0;
    if (i.e.type === 'henger') return k === 'Ki' ? (this.bar(i.e, 'A') > this.bar(i.e, 'B') + 0.3 ? 1 : 0) : 0;
    const q = socketsOf(i.e).find((x) => x.sigs.some((g) => g.key === k)); if (!q || !s.el['P:' + q.k] || !s.el['q:' + k]) return 0;
    return i.e.type === 'scara' && k === 'Fog' ? (mounted(i.e, 'megfogo') && this.bar(i.e, 'P') >= GRIP_BAR ? 1 : 0) : 1;
  }
  // a henger dugattyúját a szekrényből jövő levegő mozgatja
  moveOf(i, S) { const s = this.st(i.e); return s && s.it.p.stroke ? Math.max(0, Math.min(S, s.x / s.it.p.stroke * S)) : i.move; }
  // az érzékelt értékek a gépelemek csatlakozóira
  feed() { if (!this.ws) return; for (const i of this.insts) { const s = this.st(i.e); if (s) { s.sig = s.sig || {}; for (const g of signalsOf(i.e)) if (g.dir === 'I') s.sig[g.key] = this.input(i.e.id + '.' + g.key); } } }
  step() { if (this.ws) { this.ws.step(); this.bridge && this.bridge(); } super.step(); this.feed(); }
}
export { WallSim };

// ---- ellenőrzés: mi hiányzik a gépről vagy a kábelezéséből (a szekrény saját hibái: WallSim.problems) ----
export function fieldProblems(scene, ws) {
  const out = [], add = (id, text, err) => out.push({ id, text, err: !!err, field: true }), cables = scene.panel.cables, has = (id, k) => cables.some((c) => (c.a[0] === id && c.a[1] === k) || (c.b[0] === id && c.b[1] === k));
  if (!cabinetOf(scene)) add(null, 'Nincs kapcsolószekrény a jelenetben.', true);
  for (const e of scene.elems) {
    const r = rig(e), m = missing(e), s = ws && ws.st.get(e.id), n = e.name; if (!r.sockets.length && !r.air.length) continue;
    if (m.length) add(e.id, `${n}: még nincs felszerelve: ${m.map((q) => q.label.toLowerCase()).join(', ')}.`);
    const free = socketsOf(e).filter((q) => !has(e.id, q.k)), key = (q) => !(q.sigs.length && q.sigs.every((g) => (signalsOf(e).find((x) => x.key === g.key) || {}).opt));
    const box = e.type === 'kotodoboz'; if (box) { if (!has(e.id, 'X0')) add(e.id, `${n}: nem vezet M23-as gyűjtőkábel a gépszekrénybe (X0).`); else if (s && s.v('X0.1') !== 1) add(e.id, `${n}: nem kap 24 V-ot a gyűjtőkábelen (M23 1-es ér: L+, 2-es ér: M).`, true); else if (s && s.v('X0.2') !== 0) add(e.id, `${n}: a gyűjtőkábel 2-es erén nincs M (0 V).`, true); continue; }
    const need = free.filter(key), tubes = r.air.filter((a) => !has(e.id, a.k) && (e.type !== 'scara' || mounted(e, 'megfogo')));
    if (need.length) add(e.id, `${n}: nincs bekötve: ${need.map((q) => `${q.k} (${q.label.toLowerCase()}, ${q.kind.toUpperCase()})`).join(', ')}.`);
    if (tubes.length) add(e.id, `${n}: nincs levegőcső ezen: ${tubes.map((a) => a.label).join(', ')}.`);
    if (e.type === 'hmi' && !has(e.id, 'NET') && !has(e.id, 'RS')) add(e.id, `${n}: nem vezet hálózati vagy RS485-kábel a PLC-hez.`);
    if (s) for (const q of socketsOf(e)) if (has(e.id, q.k) && !s.el['P:' + q.k]) { const [a, b] = PLUG_POWER[q.kind], va = s.v(q.k + '.' + a), vb = s.v(q.k + '.' + b); add(e.id, `${n} ${q.k}: nem kap 24 V-ot (${va === 1 ? 'az M' : vb === 0 ? 'az L+' : va === 0 && vb === 1 ? 'az L+ és az M fel van cserélve' : 'az L+ és az M'}${va === 0 && vb === 1 ? '' : ' hiányzik a sorkapcson'}).`, true); }
  }
  return out;
}
