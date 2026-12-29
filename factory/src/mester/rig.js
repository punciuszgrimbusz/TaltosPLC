// Mester mód – mi kell egy gépelemre, hogy működjön: felszerelhető egységek (fit), a gépen lévő csatlakozók és légcsatlakozók.
// Minden hely az elem saját rendszerében, voxelben: x a haladási irány, y a padlótól, z oldalra.
import { ELEMENTS, curve, legXs, rayOf, signalsOf } from '../elements.js';
import { PLUG_SIG } from '../fal/parts.js';
import { ARM, home, tip } from '../scara.js';
import { V } from '../voxel.js';

export const UNITS = {
  motor: { name: 'Hajtómotor', short: 'Motor', desc: 'Beépített hajtásvezérlővel: 24 V-ot és indítójelet kér.' },
  erzekelo: { name: 'Érzékelőfej', short: 'Érzékelő', desc: '24 V-ot kér, és tárgynál vagy véghelyzetben jelet ad.' },
  hengererz: { name: 'Henger\u00ADérzékelő', short: 'Érzékelő', desc: 'A munkahenger hornyába pattintható mágneses érzékelő. A helye a henger hosszában állítható, ott jelez, ahol a dugattyú elhalad alatta.' },
  fojto: { name: 'Fojtó-vissza\u00ADcsapó szelep', short: 'Fojtó', desc: 'A munkahenger csatlakozójára csavarható. A távozó levegőt fojtja, így a henger sebessége állítható: az A oldalon a behúzásé, a B oldalon a kitolásé.' },
  megfogo: { name: 'Vákuumos megfogó', short: 'Megfogó', desc: 'A robot karjának a végére kerül. A vákuumot sűrített levegőből állítja elő, legalább 3 bar kell hozzá.' },
};
export const GATE_BAR = 2.5, GRIP_BAR = 3, STROKE = 150;      // a kapu és a megfogó nyomása (bar), a henger lökete cellánként (mm)
const PX = [1, 0, 0], NX = [-1, 0, 0], PZ = [0, 0, 1], UPY = [0, 1, 0];
const slot = (k, unit, label, at, dir) => ({ k, unit, label, at, dir });
// csatlakozó a jeleivel: legfeljebb két jel M12-es, több M23-as kábelt kap
const sock = (k, label, sigs, at, dir, need) => { const kind = sigs.length > 2 ? 'm23' : 'm12'; return { k, kind, label, at, dir, fall: dir[1] ? PZ : null, slot: need || null, sigs: sigs.map((s, i) => ({ key: s.key, dir: s.dir, label: s.label, pin: PLUG_SIG[kind][i] })) }; };
const pipe = (k, label, at, dir, need) => ({ k, label, at, dir, slot: need || null });

export function rigOf(type, p, fit) {
  const all = signalsOf({ type, p }), S = (...k) => k.map((x) => all.find((s) => s.key === x)).filter(Boolean), out = { slots: [], sockets: [], air: [], ports: [] }, L = (p.len || 0) * 16, h = p.h || 0;
  const drive = (at, plug) => { out.slots.push(slot('motor', 'motor', 'Hajtómotor', at, PZ)); out.sockets.push(sock('X1', 'Motor', S('Fut', 'Vissza'), plug, PZ, 'motor')); };
  switch (type) {
    case 'szalag': case 'gorgos': { const y = Math.max(3, h - 9), x = L / 2 - 9; drive([x, y, 6.5], [x, y, 8.3]); break; }
    case 'lejto': { const x = -L / 2 + 9, y = Math.max(3, h - 9 + p.rise * 9 / L); drive([x, y, 6.5], [x, y, 8.3]); break; }
    case 'iv': { const c = curve(p), q = c.at(c.R + 0.4, 0.35), y = Math.max(3, h - 9), k = -c.k, dir = [0, 0, k]; out.slots.push(slot('motor', 'motor', 'Hajtómotor', [q.x * 16, y, q.z * 16], dir)); out.sockets.push(sock('X1', 'Motor', S('Fut', 'Vissza'), [q.x * 16, y, q.z * 16 + 3 * k], dir, 'motor')); break; }
    case 'fordito': {
      const y = Math.max(4, h - 9), z = 12;
      out.slots.push(slot('gorgo', 'motor', 'Görgőhajtás', [-7, y, z], PZ), slot('forgato', 'motor', 'Forgatómű', [7, y, z], PZ));
      out.sockets.push(sock('X1', 'Görgőhajtás', S('Fut', 'Vissza'), [-7, y, z + 3.5], PZ, 'gorgo'), sock('X2', 'Forgatómű', S('Fordul'), [7, y, z + 3.5], PZ, 'forgato'), sock('X3', 'Állásjelek', S('Alap', 'Elfordulva'), [-1.5, y, z - 0.5], PZ), sock('X4', 'Darabérzékelő', S('Darab'), [1.5, y, z - 0.5], PZ)); break;
    }
    case 'emelo':
      out.slots.push(slot('gorgo', 'motor', 'Görgőhajtás', [0, 20, 12.5], PZ), slot('emelo', 'motor', 'Emelőmotor', [0, 11, 12.5], PZ));
      out.sockets.push(sock('X1', 'Görgőhajtás', S('Fut', 'Vissza'), [0, 20, 16], PZ, 'gorgo'), sock('X2', 'Emelőmotor', S('Fel', 'Le'), [0, 11, 16], PZ, 'emelo'), sock('X3', 'Szintjelek', S('Lent', 'Fent'), [-1.8, 5, 12.2], PZ), sock('X4', 'Középső szint, darab', S('Kozep', 'Darab'), [1.8, 5, 12.2], PZ)); break;
    case 'adagolo': { const b = ELEMENTS.adagolo.bin(p), z = b.d / 2 + 3.5, y = h + b.y + 10; out.slots.push(slot('motor', 'motor', 'Adagolómotor', [0, y, z], PZ)); out.sockets.push(sock('X1', 'Adagolómotor', S('Adagol'), [0, y, z + 1.7], PZ, 'motor')); break; }
    case 'henger': {
      // az érzékelők a henger hornyában csúsztathatók (a löket %-ában), a fojtó-visszacsapó szelepek a csatlakozókra csavarhatók
      const s = p.stroke * 16, f = fit || {}, pos = (k, d) => (typeof f[k] === 'number' ? f[k] : d) / 100, x = (q) => 2 - s + (s + 1) * q, T = (a) => ELEMENTS.henger.turn(p, a), up = p.szog ? [-Math.sin(p.szog * Math.PI / 180), Math.cos(p.szog * Math.PI / 180), 0] : UPY;
      const er = (k, label, d) => Object.assign(slot(k, 'hengererz', label, T([x(pos(k, d)), h + 9, 0]), up), { num: [0, 100, d], unitName: '%', step: 5, what: 'Helye a löketen' }), fo = (k, label, at) => Object.assign(slot(k, 'fojto', label, T(at), PZ), { num: [5, 100, 40], unitName: '%', step: 5, what: 'Nyitása', opt: true });
      const so = (k, label, sg, fk, d) => { const q = sock(k, label, S(sg), T([x(pos(fk, d)), h + 11.5, 0]), up, fk); q.fall = PZ; return q; };
      out.slots.push(er('hatul', 'Hátsó véghelyzet-érzékelő', 0), er('elol', 'Első véghelyzet-érzékelő', 100), fo('fa', 'Fojtó-visszacsapó az A csatlakozón', [1 - s, h + 4.5, 3.2])); if (p.kind === 'ket') out.slots.push(fo('fb', 'Fojtó-visszacsapó a B csatlakozón', [3.5, h + 4.5, 3.2]));
      out.sockets.push(so('X1', 'Hátsó véghelyzet', 'Hatul', 'hatul', 0), so('X2', 'Első véghelyzet', 'Elol', 'elol', 100));
      const pi = (k, label, X, fk) => pipe(k, label, T([X, h + 4.5, f[fk] ? 6.4 : 3.2]), PZ); out.air.push(pi('A', 'A (kitolás)', 1 - s, 'fa')); if (p.kind === 'ket') out.air.push(pi('B', 'B (behúzás)', 3.5, 'fb')); break;
    }
    case 'kapu': out.slots.push(slot('veg', 'erzekelo', 'Véghelyzet-érzékelő', [0, h + 18, 12.2], PZ)); out.sockets.push(sock('X1', 'Zárt állás', S('Zarva'), [0, h + 18, 14.7], PZ, 'veg')); out.air.push(pipe('A', 'A (zárás)', [0, h + 24, 12.2], PZ)); break;
    case 'optikai': case 'induktiv': case 'felso': case 'szin': {
      const r = rayOf({ type, p }), y = Math.max(4, Math.min(r.y - 5, 12)), z = r.down ? (p.arm + 1) * 16 * V : 0;
      out.slots.push(slot('fej', 'erzekelo', 'Érzékelőfej', r.down ? [0, r.y + 2, 0] : [0, r.y, 0], r.down ? UPY : NX)); out.sockets.push(sock('X1', 'Érzékelő', all, r.down ? [0, y, z + 1.2] : [-1.2, y, 0], r.down ? PZ : NX, 'fej')); break;
    }
    case 'gomb': case 'kapcsolo': case 'vesz': out.sockets.push(sock('X1', 'Kezelőszerv', all, [-1.2, 10, 0], NX)); break;
    case 'oszlop': out.sockets.push(sock('X1', 'Lámpák', all, [-1.5, 3, 0], NX)); break;
    case 'hmi': out.sockets.push(Object.assign(sock('X1', '24 V-os táp', [], [-2.2, 12, 0], NX), { kind: 'pwr' })); out.ports.push({ k: 'NET', kind: 'net', label: 'NET', at: [-2.2, 9, 0], dir: NX }, { k: 'RS', kind: 'bus', label: 'RS485', at: [-2.2, 6, 0], dir: NX }); break;
    case 'scara': {
      const y = 6, t = tip(p, home(p)); out.slots.push(slot('megfogo', 'megfogo', 'Vákuumos megfogó', [t.x * 16, h + p.lift + 1.5, t.z * 16], [0, -1, 0]));
      out.sockets.push(sock('X1', 'Parancsok', all.filter((s) => s.dir === 'Q'), [-5.7, y, -2.2], NX), sock('X2', 'Visszajelzések', all.filter((s) => s.dir === 'I'), [-5.7, y, 2.2], NX)); out.air.push(pipe('P', 'P (vákuum)', [-5.7, y + 4.5, 0], NX)); break;
    }
    default:
  }
  void ARM; void PX; void legXs;
  return out;
}
// Hengerérzékelő helye a löketen (%): a két végponthoz közelebbi szabad jelhez tartozik, és nem csúszik a másik érzékelőbe; null: nincs szabad hely
export function sensorSpot(e, pct, k) {
  const l = rig(e).slots.filter((s) => s.unit === 'hengererz'), free = k ? [k] : l.filter((s) => !mounted(e, s.k)).map((s) => s.k); if (!free.length) return null; k = free.length > 1 ? (pct < 50 ? 'hatul' : 'elol') : free[0];
  const o = l.find((s) => s.k !== k && mounted(e, s.k)), gap = Math.ceil(100 * 5 / (e.p.stroke * 16 + 1) / 5) * 5, ok = (v) => v >= 0 && v <= 100 && (!o || Math.abs(v - e.fit[o.k]) >= gap); pct = Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
  for (let d = 0; d <= 100; d += 5) for (const v of [pct - d, pct + d]) if (ok(v)) return { k, pct: v }; return { k, pct };
}
// a horony két vége (0 % és 100 %) az elem saját rendszerében, voxelben
export function groove(e) { const f = (v) => rigOf(e.type, e.p, { hatul: v }).slots.find((s) => s.k === 'hatul').at; return [f(0), f(100)]; }
const cache = new Map();
export function rig(e) { const k = e.type + JSON.stringify(e.p) + (e.type === 'henger' ? JSON.stringify(e.fit || {}) : ''); let r = cache.get(k); if (!r) { if (cache.size > 400) cache.clear(); cache.set(k, r = rigOf(e.type, e.p, e.fit)); } return r; }
export const mounted = (e, k) => !k || !!(e.fit && (e.fit[k] || e.fit[k] === 0));
// a most meglévő csatlakozók: a fel nem szerelt egységé még nincs ott
export const socketsOf = (e) => rig(e).sockets.filter((s) => mounted(e, s.slot));
export const airOf = (e) => rig(e).air.filter((s) => mounted(e, s.slot));
export const missing = (e) => rig(e).slots.filter((s) => !s.opt && !mounted(e, s.k));
export const fitAll = (e) => { e.fit = Object.fromEntries(rig(e).slots.filter((s) => !s.opt).map((s) => [s.k, s.num ? s.num[2] : true])); return e; };
export const hasRig = (type) => !!ELEMENTS[type] && !ELEMENTS[type].mester && signalsOf({ type, p: Object.fromEntries(ELEMENTS[type].params.map((d) => [d.key, d.def])) }).length > 0 || type === 'hmi' || type === 'adagolo';
