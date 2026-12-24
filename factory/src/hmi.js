// HMI-elem (Csarnok, Gyakorlófal): a Studióban tervezett HMI-képek vászonra rajzolva, élő értékekkel és érintéssel.
// A változók a PLC szimulátorából jönnek (StudioLink.hmi / SoftPlc.hmi), a képek a Studio HMI-modelljéből (compileHmi).
// A kinézetek a weboldalon futó megjelenítőt (app/src/hmi.js) követik; itt vászon kell, mert a kép a 3D-térben jelenik meg.
import HM from '../../app/src/hmi.js';

export const CW = 1000, CH = 600;                 // a kijelző képe (5:3), más képarányú terv köré fekete sáv kerül
const LOST = 1500, EVERY = 100, HOLD = 100, STALL = 300;       // megszakadás, lekérdezés, a nyomógomb impulzusának legkisebb hossza, a saját megakadás tűrése (ms)
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', BLUE = '#2f6fde';
const has = (o, x, y) => x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.h;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// melyik HMI-t mutatja az elem: a kiválasztottat, különben az automatikus elemek sorban az első szabadot
export function chooseHmi(list, elems, e) {
  if (!list || !list.length) return null;
  if (e.p.hmi) return list.find((x) => x.id === e.p.hmi) || null;
  const taken = new Set(elems.map((x) => x.p.hmi).filter(Boolean)), free = list.filter((x) => !taken.has(x.id)), auto = elems.filter((x) => !x.p.hmi);
  return free[auto.findIndex((x) => x.id === e.id)] || free[0] || list[0];
}

// ---------------- rajzolás ----------------
const font = (g, size, bold) => { g.font = `${bold ? 600 : 400} ${size}px ${FONT}`; };
const box = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, Math.max(0, w), Math.max(0, h), clamp(r || 0, 0, Math.min(w, h) / 2)); };
// tördelt szöveg a megadott téglalapban, függőlegesen középen
function text(g, s, x, y, w, h, size, align) {
  const lines = []; for (const p of String(s).split('\n')) { let l = ''; for (const word of p.split(' ')) { const n = l ? l + ' ' + word : word; if (l && g.measureText(n).width > w) { lines.push(l); l = word; } else l = n; } lines.push(l); }
  g.textAlign = align || 'center'; g.textBaseline = 'middle'; const X = align === 'left' ? x : align === 'right' ? x + w : x + w / 2, lh = size * 1.2;
  lines.forEach((l, i) => g.fillText(l, X, y + h / 2 + (i - (lines.length - 1) / 2) * lh));
}
const grad = (g, y, h, stops) => { const q = g.createLinearGradient(0, y, 0, y + h); for (const [k, c] of stops) q.addColorStop(k, c); return q; };
const shade = (g, x, y, blur, color) => { g.shadowOffsetX = x; g.shadowOffsetY = y; g.shadowBlur = blur; g.shadowColor = color; };
const calm = (g) => shade(g, 0, 0, 0, 'transparent');
// kiemelkedő / besüllyedő keret
function bevel(g, o, w, a, b) { g.fillStyle = a; g.beginPath(); g.moveTo(o.x, o.y + o.h); g.lineTo(o.x, o.y); g.lineTo(o.x + o.w, o.y); g.lineTo(o.x + o.w - w, o.y + w); g.lineTo(o.x + w, o.y + w); g.lineTo(o.x + w, o.y + o.h - w); g.fill(); g.fillStyle = b; g.beginPath(); g.moveTo(o.x + o.w, o.y); g.lineTo(o.x + o.w, o.y + o.h); g.lineTo(o.x, o.y + o.h); g.lineTo(o.x + w, o.y + o.h - w); g.lineTo(o.x + o.w - w, o.y + o.h - w); g.lineTo(o.x + o.w - w, o.y + w); g.fill(); }
function key(g, o, color, label, size, look, down, k) {
  const r = { classic: 2, glossy: 8, modern: 16, dark: 6 }[look] ?? 10, L = 'rgba(255,255,255,.75)', D = 'rgba(0,0,0,.5)', dy = down && look !== 'classic' ? 1 : 0; g.save(); g.translate(0, dy);
  if (!down && look !== 'classic' && look !== 'dark') { if (look === 'flat') shade(g, 0, 2 * k, 0, 'rgba(0,0,0,.25)'); else if (look === 'modern') shade(g, 0, 4 * k, 14 * k, 'rgba(0,0,0,.2)'); else shade(g, 0, k, 3 * k, 'rgba(0,0,0,.35)'); }
  g.fillStyle = color; box(g, o.x, o.y, o.w, o.h, r); g.fill(); calm(g);
  if (look === 'classic') bevel(g, o, 3, down ? D : L, down ? L : D);
  if (look === 'glossy') { g.fillStyle = grad(g, o.y, o.h, [[0, 'rgba(255,255,255,.6)'], [0.48, 'rgba(255,255,255,.2)'], [0.52, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.15)']]); g.fill(); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.stroke(); }
  if (look === 'dark') { g.save(); g.clip(); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(o.x, o.y + o.h - 3, o.w, 3); g.restore(); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1; box(g, o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1, r); g.stroke(); }
  if (down) { g.fillStyle = 'rgba(0,0,0,.15)'; box(g, o.x, o.y, o.w, o.h, r); g.fill(); }
  g.fillStyle = '#fff'; font(g, size, true); if (look === 'glossy') shade(g, 0, k, k, 'rgba(0,0,0,.45)'); g.save(); g.beginPath(); g.rect(o.x, o.y, o.w, o.h); g.clip(); text(g, label, o.x + 4, o.y, o.w - 8, o.h, size); g.restore(); g.restore();
}
function field(g, o, look, input, k) {
  const r = { classic: 0, glossy: 3, modern: 14 }[look] ?? 6; if (look === 'modern') shade(g, 0, 2 * k, 10 * k, 'rgba(0,0,0,.12)');
  g.fillStyle = look === 'dark' ? '#10161d' : look === 'glossy' ? grad(g, o.y, o.h, [[0, '#fff'], [1, '#eaf0f8']]) : '#fff'; box(g, o.x, o.y, o.w, o.h, r); g.fill(); calm(g);
  if (look === 'classic') { bevel(g, o, 2, '#7a7a7a', '#f0f0f0'); return; } if (look === 'modern' && !input) return;
  g.strokeStyle = look === 'dark' ? '#3a4756' : look === 'glossy' ? '#7f9db9' : input ? BLUE : '#b9c3cd'; g.lineWidth = look === 'modern' ? 2 : 1; box(g, o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1, r); g.stroke();
}
// s: { model, screen, val(index), down (lenyomott objektum), phase(hz) → 0/1, slide: { o, v } }
export function paintScreen(g, s) {
  const M = s.model, k = Math.min(CW / M.size.w, CH / M.size.h), tag = (o) => (o.tag >= 0 ? M.tags[o.tag] : null);
  g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH); g.save(); g.translate((CW - M.size.w * k) / 2, (CH - M.size.h * k) / 2); g.scale(k, k); g.beginPath(); g.rect(0, 0, M.size.w, M.size.h); g.clip();
  g.fillStyle = s.screen.bg || '#f4f6f8'; g.fillRect(0, 0, M.size.w, M.size.h);
  for (const o of s.screen.objects || []) {
    const t = tag(o), v = t ? s.val(o.tag) : null, look = HM.LOOKS[o.look] ? o.look : HM.LOOKS[M.look] ? M.look : 'flat', down = s.down === o; g.save();
    if (HM.TYPES[o.type] && HM.TYPES[o.type].writes && !(t && t.w)) g.globalAlpha = 0.6;
    if (o.type === 'button') { const on = !!(o.fb >= 0 ? s.val(o.fb) : v); key(g, o, on && o.onColor ? o.onColor : o.color || BLUE, on && o.onText ? o.onText : o.text || '', 18, look, down, k); }
    else if (o.type === 'nav') key(g, o, o.color || '#56606b', o.text || '', 16, look, down, k);
    else if (o.type === 'lamp') {
      const on = !!v && !(+o.blink > 0 && s.phase(+o.blink)), c = on ? o.on || '#2ecc71' : o.off || '#56606b', shape = (d) => { if (o.shape === 'rect') box(g, o.x + d, o.y + d, o.w - 2 * d, o.h - 2 * d, 6); else { g.beginPath(); g.ellipse(o.x + o.w / 2, o.y + o.h / 2, Math.max(1, o.w / 2 - d), Math.max(1, o.h / 2 - d), 0, 0, 7); } };
      if (on && (look === 'modern' || look === 'dark')) shade(g, 0, 0, 16 * k, c); g.fillStyle = c; shape(0); g.fill(); calm(g);
      if (look === 'classic' || look === 'glossy') { const q = g.createRadialGradient(o.x + o.w * 0.37, o.y + o.h * 0.29, 0, o.x + o.w * 0.37, o.y + o.h * 0.29, Math.max(o.w, o.h) * 0.5); q.addColorStop(0, `rgba(255,255,255,${look === 'glossy' ? 0.95 : 0.75})`); if (look === 'glossy') q.addColorStop(0.5, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fill(); }
      const bw = { classic: 3, dark: 3, glossy: 2 }[look]; if (bw) { g.strokeStyle = { classic: '#5d5d5d', dark: '#2a333d', glossy: 'rgba(0,0,0,.35)' }[look]; g.lineWidth = bw; shape(bw / 2); g.stroke(); } else if (look === 'flat') { g.fillStyle = grad(g, o.y, o.h, [[0.8, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.25)']]); g.fill(); }
      if (o.text) { g.fillStyle = '#fff'; font(g, 13, true); text(g, o.text, o.x + 2, o.y, o.w - 4, o.h, 13); }
    } else if (o.type === 'value' || o.type === 'input') {
      field(g, o, look, o.type === 'input', k); const al = HM.ALIGNS[o.align] ? o.align : 'right', size = o.size || 20, x = o.x + 11, w = o.w - 22, lh = o.label ? 13.5 : 0, y = o.y + (o.h - lh - size * 1.25) / 2; g.beginPath(); g.rect(o.x, o.y, o.w, o.h); g.clip();
      if (o.label) { g.fillStyle = look === 'dark' ? '#93a1b0' : '#5b6670'; font(g, 12); text(g, o.label, x, y, 1e4, 13.5, 12, 'left'); }
      const s1 = !t ? '–' : t.type === 'Bool' ? (v === null ? '–' : v ? o.onText || '1' : o.offText || '0') : HM.fmtNum(v, o.dec, t.type) + (o.unit ? ' ' + o.unit : '');
      g.fillStyle = look === 'dark' ? '#e8edf3' : '#1d2733'; font(g, size, true); g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s1, al === 'left' ? x : al === 'center' ? x + w / 2 : x + w, y + lh + size * 0.625);
    } else if (o.type === 'bar') {
      const mn = +o.min || 0, mx = o.max === '' ? 100 : +o.max, p = v === null ? 0 : clamp((v - mn) / ((mx - mn) || 1), 0, 1), r = { classic: 0, glossy: 3, modern: 999 }[look] ?? 6, dark = look === 'dark';
      g.fillStyle = dark ? '#10161d' : '#e3e8ee'; box(g, o.x, o.y, o.w, o.h, r); g.fill(); g.save(); g.clip(); g.fillStyle = o.color || BLUE; const f = o.vertical ? [o.x, o.y + o.h * (1 - p), o.w, o.h * p] : [o.x, o.y, o.w * p, o.h]; g.fillRect(...f);
      if (look === 'glossy') { g.fillStyle = grad(g, o.y, o.h, [[0, 'rgba(255,255,255,.55)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.12)']]); g.fillRect(...f); } g.restore();
      if (look === 'classic') bevel(g, o, 2, '#7a7a7a', '#f0f0f0'); else if (look !== 'modern') { g.strokeStyle = dark ? '#3a4756' : look === 'glossy' ? '#7f9db9' : '#b9c3cd'; g.lineWidth = 1; box(g, o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1, r); g.stroke(); }
      if (o.showValue) { g.fillStyle = dark ? '#e8edf3' : '#1d2733'; font(g, 14, true); text(g, HM.fmtNum(v, o.dec, t ? t.type : 'Int') + (o.unit ? ' ' + o.unit : ''), o.x, o.y, o.w, o.h, 14); }
    } else if (o.type === 'slider') {
      const [mn, mx] = slideRange(o), q = s.slide && s.slide.o === o ? s.slide.v : v, p = q === null ? 0 : clamp((q - mn) / ((mx - mn) || 1), 0, 1), x = o.x + 14, w = o.w - 28, y = o.y + o.h / 2;
      g.fillStyle = '#c3ccd5'; box(g, x, y - 3.5, w, 7, 4); g.fill(); g.fillStyle = BLUE; box(g, x, y - 3.5, w * p, 7, 4); g.fill(); shade(g, 0, k, 3 * k, 'rgba(0,0,0,.4)'); g.beginPath(); g.arc(x + w * p, y, 11, 0, 7); g.fill(); calm(g); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + w * p, y, 4, 0, 7); g.fill();
    } else if (o.type === 'text') { g.beginPath(); g.rect(o.x, o.y, o.w, o.h); g.clip(); g.fillStyle = o.color || '#1d2733'; font(g, o.size || 18, o.bold); text(g, o.text || '', o.x, o.y, o.w, o.h, o.size || 18, o.align || 'left'); }
    else if (o.type === 'rect') { box(g, o.x + 1, o.y + 1, o.w - 2, o.h - 2, o.radius || 0); if (o.fill && o.fill !== 'transparent') { g.fillStyle = o.fill; g.fill(); } if (o.stroke && o.stroke !== 'transparent') { g.strokeStyle = o.stroke; g.lineWidth = 2; g.stroke(); } }
    g.restore();
  }
  g.restore();
}
const slideRange = (o) => [+o.min || 0, o.max === '' || o.max === undefined ? 100 : +o.max];
// állapotkép: cím és magyarázat a sötét kijelzőn
function paintNote(g, title, sub) {
  g.fillStyle = '#12181d'; g.fillRect(0, 0, CW, CH); g.fillStyle = '#f0b93a'; g.fillRect(0, 0, CW, 10); g.fillStyle = '#f1efe6'; font(g, 46, true); text(g, title, 60, 130, CW - 120, 150, 46); g.fillStyle = '#a9b6bf'; font(g, 32); text(g, sub || '', 60, 290, CW - 120, 200, 32);
}
// mintakép a katalógushoz, a palettához és a kézben lévő elemhez
let demo = null;
export function demoCanvas() {
  if (demo) return demo; demo = document.createElement('canvas'); demo.width = CW; demo.height = CH;
  const O = (type, x, y, w, h, p) => Object.assign({ type, x, y, w, h, tag: -1 }, p), objects = [O('rect', 0, 0, 800, 64, { fill: '#22313d', stroke: '#22313d' }), O('text', 24, 12, 500, 40, { text: 'HMI', size: 32, color: '#ffffff', bold: true }), O('button', 40, 110, 230, 110, { text: 'Start', tag: 0, onColor: '#1f9d55', size: 30 }), O('button', 40, 250, 230, 110, { text: 'Stop', color: '#c8392e', tag: 1 }), O('lamp', 350, 110, 110, 110, { tag: 0 }), O('lamp', 350, 250, 110, 110, { tag: 1, on: '#e0372c' }), O('value', 520, 110, 240, 110, { tag: 2, size: 54 }), O('bar', 520, 250, 240, 110, { tag: 2, min: 0, max: 100, color: '#e58a1c' })];
  paintScreen(demo.getContext('2d'), { model: { size: { w: 800, h: 480 }, look: 'flat', tags: [{ type: 'Bool', w: 1 }, { type: 'Bool', w: 1 }, { type: 'Int' }] }, screen: { bg: '#eef2f6', objects }, val: (i) => [1, 0, 64][i], phase: () => 0 }); return demo;
}
const NOTES = {
  program: ['Nincs program a PLC-ben', 'A Studióban: célrendszer Szimulátor, majd Letöltés (Ctrl+L).'],
  letoltes: ['A program megváltozott', 'Töltsd le újra a Studióban (Ctrl+L), és megjelenik az új kép.'],
  nincs: ['Ehhez a PLC-hez nincs HMI', 'A Studióban: Új eszköz hozzáadása, HMI-panel, a PLC-hez kötve. Utána tervezz képernyőt, és töltsd le.'],
  ures: ['Üres a HMI-terv', 'A Studióban nyisd meg a HMI képernyőjét, és tegyél rá elemeket.'],
  regi: ['Frissítsd a Studiót', 'Ez a Studio-ablak még régebbi változat: töltsd újra a lapját.'],
};
export const NO_PLC = { studio: 'Nem találok nyitott Studiót', busy: 'Ezt a PLC-t egy másik Gyár-ablak hajtja', none: 'Nincs PLC-program', stop: 'A gép áll' };

// ---------------- egy HMI-elem ----------------
export class HmiClient {
  constructor(id) {
    this.id = id; this.canvas = document.createElement('canvas'); this.canvas.width = CW; this.canvas.height = CH; this.g = this.canvas.getContext('2d');
    this.ver = 0; this.seq = 0; this.key = ''; this.note = null; this.stuck = new Set(); this.t = 0; this.paintAt = -1e9; this.drawn = ''; this.power = true; this.why = ''; this.reset(); this.paint(0, true);
  }
  reset() { this.model = null; this.sig = ''; this.screen = null; this.vals = new Map(); this.q = []; this.down = null; this.slide = null; this.pad = null; this.okAt = -1e9; this.wait = 0; this.sentAt = -1e9; this.dirty = true; }
  get online() { return this.power && !this.why && this.t - this.okAt < LOST; }
  // x: { src (StudioLink / SoftPlc), entry (a mutatott HMI), power, why (miért nincs kapcsolat) }
  pump(t, x) {
    const on = this.online, key = x.src && x.entry ? x.src.hmiKey + '|' + x.entry.id : '';
    const stall = Math.max(0, t - this.t - STALL); this.okAt += stall; if (this.wait) this.sentAt += stall;     // a Gyár saját megakadása nem a Studio hallgatása
    this.t = t;
    if (key !== this.key && key) { this.key = key; this.reset(); this.stuck.clear(); this.note = null; }
    if (this.power !== !!x.power || this.why !== (x.why || '')) { this.power = !!x.power; this.why = x.why || ''; this.dirty = true; }
    const note = this.why || !x.power ? null : x.src && x.src.hmis === null ? 'regi' : x.src && !x.entry ? 'nincs' : x.entry && !x.entry.content ? 'ures' : null;
    if (note || this.local) { this.local = !!note; if (this.note !== note) { this.note = note; this.dirty = true; } }
    if (!this.power || this.why || !key || note) { this.drop(); this.okAt = -1e9; this.wait = 0; this.paint(t); return; }
    if (this.wait && t - this.sentAt > LOST) { this.wait = 0; }
    if (on && !this.online) this.drop();
    if (!this.wait && t - this.sentAt >= (this.q.some((q) => q.at <= t) ? EVERY / 2 : EVERY)) this.ask(t, x);
    this.paint(t);
  }
  ask(t, x) {
    // változónként üzenetenként egy írás, így a nyomógomb 1 → 0 impulzusa között a PLC biztosan látja az 1-et
    const w = [], used = new Set(), rest = []; for (const q of this.q) { if (this.sig && q.at <= t && !used.has(q.i)) w.push([q.i, Uint8Array.from(q.b)]); else rest.push(q); used.add(q.i); } this.q = rest;
    const idx = this.screen ? [...new Set(this.screen.objects.flatMap((o) => [o.tag, o.fb]).filter((i) => i >= 0))] : []; this.sentAt = t; this.wait = ++this.seq;
    x.src.hmi(this.id, { id: x.entry.id, sig: this.sig, seq: this.seq, idx, w }, (m) => this.got(m, idx));
  }
  got(m, idx) {
    if (m.seq !== this.wait) return; this.wait = 0; const t = Math.max(this.t, this.sentAt);
    if (m.err) { if (this.note !== m.err) { this.drop(); this.model = null; this.sig = ''; this.note = m.err; this.dirty = true; } this.okAt = -1e9; return; }
    if (this.note) { this.note = null; this.dirty = true; } const was = this.t - this.okAt < LOST; this.okAt = t; if (!was) this.dirty = true;
    if (m.model) { this.sig = m.sig; this.model = m.model; this.vals = new Map(); this.q = []; this.down = this.slide = this.pad = null; this.show(this.screen && this.screen.id); this.sentAt = -1e9; return; }
    if (!m.vals) return;
    idx.forEach((i, k) => { const tg = this.model.tags[i], v = tg && m.vals[k] ? HM.decode(tg.type, m.vals[k]) : null; if (this.vals.get(i) !== v) { this.vals.set(i, v); this.dirty = true; } });
    if (this.stuck.size) { for (const i of this.stuck) this.q.push({ i, b: [0], at: 0 }); this.stuck.clear(); }     // megszakadáskor 1-ben maradt nyomógombok
  }
  show(id) { const l = this.model.screens; this.screen = l.find((s) => s.id === id) || l.find((s) => s.id === this.model.start) || l[0] || null; this.dirty = true; this.sentAt = -1e9; }
  // megszakadt a kapcsolat: a várakozó írások elvesznek, a lenyomott gomb visszatéréskor 0-t kap
  drop() { for (const q of this.q) if (q.pulse) this.stuck.add(q.i); this.q = []; const o = this.down; if (o && o.type === 'button' && o.mode === 'push' && o.tag >= 0) this.stuck.add(o.tag); if (o || this.pad || this.slide) this.dirty = true; this.down = this.slide = this.pad = null; }
  write(o, v, at, pulse) { const t = this.model.tags[o.tag]; if (!t || !t.w) return; if (!pulse) this.q = this.q.filter((q) => q.i !== o.tag || q.pulse); this.q.push({ i: o.tag, b: HM.encode(t.type, v), at: at || 0, pulse }); }
  can(o) { const t = o.tag >= 0 && this.model.tags[o.tag]; return !!(t && t.w); }
  // ---- érintés: x, y a kijelzőn, 0..1 (balról, fentről) ----
  at(x, y) { const s = this.model.size, k = Math.min(CW / s.w, CH / s.h); return [(x * CW - (CW - s.w * k) / 2) / k, (y * CH - (CH - s.h * k) / 2) / k]; }
  press(x, y) {
    if (!this.online || !this.model || !this.screen) return false; const [X, Y] = this.at(x, y);
    if (this.pad) { const k = padKeys(this.model, this.pad).find((q) => has(q, X, Y)); if (k) this.type(k.k); return !!k; }
    const o = this.screen.objects.slice().reverse().find((q) => has(q, X, Y)); if (!o) return false; this.dirty = true;
    if (o.type === 'nav') { this.down = o; return true; } if (!this.can(o)) return false;
    if (o.type === 'button') { this.down = o; this.downAt = this.t; if (o.mode === 'push') this.write(o, 1, 0, true); return true; }
    if (o.type === 'slider') { this.slide = { o, v: 0 }; this.move(x, y); return true; }
    if (o.type === 'input') { this.pad = { o, s: '', msg: '' }; return true; }
    return false;
  }
  move(x, y) { const s = this.slide; if (!s) return; const [X] = this.at(x, y), [a, b] = slideRange(s.o), st = +s.o.step || 1, v = clamp(a + Math.round((clamp((X - s.o.x - 14) / (s.o.w - 28), 0, 1) * (b - a)) / st) * st, Math.min(a, b), Math.max(a, b)); if (v !== s.v) { s.v = v; this.dirty = true; } }
  release() {
    if (this.slide) { const { o, v } = this.slide; this.slide = null; this.write(o, v); if (this.model.tags[o.tag]) this.vals.set(o.tag, v); this.dirty = true; return; }
    const o = this.down; this.down = null; if (!o) return; this.dirty = true;
    if (o.type === 'nav') { if (o.target) this.show(o.target); return; }
    if (o.mode === 'push') this.write(o, 0, Math.max(this.t, this.downAt + HOLD), true); else this.write(o, o.mode === 'set' ? 1 : o.mode === 'reset' ? 0 : this.vals.get(o.tag) ? 0 : 1);
  }
  type(k) {
    const p = this.pad, o = p.o, lim = (v) => (v === '' || v === undefined || v === null ? null : +v), mn = lim(o.min), mx = lim(o.max); this.dirty = true; p.msg = '';
    if (k === 'Mégse') { this.pad = null; return; } if (k === 'C') { p.s = ''; return; } if (k === '⌫') { p.s = p.s.slice(0, -1); return; }
    if (k === '±') { p.s = p.s[0] === '-' ? p.s.slice(1) : '-' + p.s; return; } if (k === ',') { if (!p.s.includes(',')) p.s += p.s && p.s !== '-' ? ',' : '0,'; return; }
    if (k !== 'OK') { if (p.s.length < 11) p.s = (p.s === '0' ? '' : p.s) + k; return; }
    const v = parseFloat(p.s.replace(',', '.')); if (!Number.isFinite(v)) { this.pad = null; return; }
    if ((mn !== null && v < mn) || (mx !== null && v > mx)) { p.msg = 'Az érték a határokon kívül van'; return; } this.write(o, v); this.pad = null;
  }
  paint(t, force) {
    const M = this.model, blink = M && this.screen ? this.screen.objects.map((o) => (o.type === 'lamp' && +o.blink > 0 && this.vals.get(o.tag) ? phase(t, +o.blink) : '')).join('') : '', st = (this.online ? 1 : 0) + blink; if (st !== this.drawn) this.dirty = true;
    if (!force && (!this.dirty || t - this.paintAt < 40)) return; this.dirty = false; this.drawn = st; this.paintAt = t; this.ver++; const g = this.g;
    if (!this.power) { g.fillStyle = '#07090a'; g.fillRect(0, 0, CW, CH); return; }
    if (this.note) { const n = NOTES[this.note] || ['Hibás a HMI-terv', String(this.note).replace(/^hiba: /, '')]; paintNote(g, ...n); return; }
    if (!M || !this.screen) { paintNote(g, this.why || 'Kapcsolódás a PLC-hez…', this.why ? 'A kijelző be van kapcsolva, de nem kap adatot.' : ''); return; }
    paintScreen(g, { model: M, screen: this.screen, val: (i) => (this.vals.has(i) ? this.vals.get(i) : null), down: this.down, slide: this.slide, phase: (hz) => phase(t, hz) }); if (this.pad) paintPad(g, M, this.pad);
    if (!this.online) { g.fillStyle = 'rgba(40,46,52,.55)'; g.fillRect(0, 0, CW, CH); g.fillStyle = '#b3261e'; g.fillRect(0, CH / 2 - 55, CW, 110); g.fillStyle = '#fff'; font(g, 34, true); text(g, this.why || 'Nincs kapcsolat a PLC-vel', 30, CH / 2 - 55, CW - 60, 110, 34); }
  }
}
const phase = (t, hz) => Math.floor(t / 1000 * hz * 2) & 1;
// ---------------- számbillentyűzet a beviteli mezőhöz ----------------
const PAD = [['7', '8', '9', '⌫'], ['4', '5', '6', 'C'], ['1', '2', '3', '±'], ['0', ',', 'Mégse', 'OK']];
const padAt = (m) => { const u = Math.min(m.size.w / 800, m.size.h / 480) * 1.05; return { u, x: (m.size.w - 400 * u) / 2, y: (m.size.h - 420 * u) / 2, w: 400 * u, h: 420 * u }; };
export function padKeys(m) { const p = padAt(m), u = p.u; return PAD.flatMap((r, j) => r.map((k, i) => ({ k, x: p.x + (14 + i * 94) * u, y: p.y + (124 + j * 72) * u, w: 88 * u, h: 64 * u }))); }
function paintPad(g, m, pad) {
  const k = Math.min(CW / m.size.w, CH / m.size.h), p = padAt(m), u = p.u, o = pad.o, lim = [o.min, o.max].map((v) => (v === '' || v === undefined || v === null ? '…' : String(v).replace('.', ',')));
  g.save(); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, CW, CH); g.translate((CW - m.size.w * k) / 2, (CH - m.size.h * k) / 2); g.scale(k, k); g.fillStyle = '#26323b'; box(g, p.x, p.y, p.w, p.h, 10 * u); g.fill();
  g.fillStyle = '#c9d3da'; font(g, 17 * u); text(g, (o.label || 'Érték') + (o.unit ? ` (${o.unit})` : ''), p.x + 16 * u, p.y + 8 * u, 230 * u, 28 * u, 17 * u, 'left'); g.fillStyle = pad.msg ? '#ff9d8f' : '#93a1b0'; font(g, 14 * u); if (pad.msg || lim.some((x) => x !== '…')) text(g, pad.msg || `${lim[0]} … ${lim[1]}`, p.x + 16 * u, p.y + 92 * u, p.w - 32 * u, 26 * u, 14 * u, 'left');
  g.fillStyle = '#fff'; box(g, p.x + 14 * u, p.y + 38 * u, p.w - 28 * u, 52 * u, 6 * u); g.fill(); g.fillStyle = '#1d2733'; font(g, 32 * u, true); text(g, pad.s + '▏', p.x + 24 * u, p.y + 38 * u, p.w - 44 * u, 52 * u, 32 * u, 'right');
  for (const q of padKeys(m)) { g.fillStyle = q.k === 'OK' ? '#1f9d55' : /\d|,/.test(q.k) ? '#4b5b67' : '#5f4a3a'; box(g, q.x, q.y, q.w, q.h, 8 * u); g.fill(); const s = (q.k.length > 2 ? 20 : 26) * u; g.fillStyle = '#fff'; font(g, s, true); text(g, q.k, q.x, q.y, q.w, q.h, s); }
  g.restore();
}
// a jelenet HMI-elemei: létrehozás, megszűnés, panel-állapotbájtok
export class HmiSet {
  constructor() { this.map = new Map(); }
  get(id) { return this.map.get(id) || null; }
  // where(e) → { power, why }
  pump(t, elems, src, where) {
    const ids = new Set(elems.map((e) => e.id)), marks = new Map(), list = src ? src.hmis : null; for (const id of this.map.keys()) if (!ids.has(id)) { this.map.delete(id); if (src && src.hmiFn) src.hmiFn.delete(id); }
    for (const e of elems) {
      let c = this.map.get(e.id); if (!c) this.map.set(e.id, c = new HmiClient(e.id)); const entry = chooseHmi(list, elems, e), w = where(e, entry); c.entry = entry; c.pump(t, { src, entry, power: w.power, why: w.why });
      const a = entry && /^%IB(\d+)$/.exec(entry.status); if (a && +a[1] < 64) { const o = +a[1], ok = c.online; if (!marks.has(o) || ok) marks.set(o, ok ? 0 : 1); }      // 0 = rendben, 1 = nem válaszol
    }
    if (this.src && this.src !== src) this.src.marks = new Map(); this.src = src; if (src) src.marks = marks;
  }
  clear() { this.map.clear(); }
}
// a „Melyik HMI” lista: a PLC-hez tartozó HMI-k, és a már nem létező kiválasztott is
export const hmiOptions = (src, cur) => { const l = ((src && src.hmis) || []).map((x) => [x.id, `${x.name} (${x.kind === 'web' ? 'webes HMI' : x.conn === 'rtu' ? 'panel, RS485' : 'panel, hálózat'})`]); return [['', 'Automatikus'], ...l, ...(cur && !l.some(([k]) => k === cur) ? [[cur, 'Nem található a projektben']] : [])]; };
// a kijelző képe a tulajdonságlapon (ott is kezelhető), illetve nagyban
export function hmiMirror(c) {
  const e = document.createElement('canvas'); e.width = CW; e.height = CH; e.className = 'hmi-mirror'; let ver = -1, on = false; const pos = (v) => { const b = e.getBoundingClientRect(); return [(v.clientX - b.left) / b.width, (v.clientY - b.top) / b.height]; };
  e.addEventListener('pointerdown', (v) => { if (v.button) return; try { e.setPointerCapture(v.pointerId); } catch (x) { void x; } on = true; c.press(...pos(v)); }); e.addEventListener('pointermove', (v) => { if (on) c.move(...pos(v)); }); const up = () => { if (on) c.release(); on = false; }; e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
  e.refresh = () => { if (ver !== c.ver) { ver = c.ver; e.getContext('2d').drawImage(c.canvas, 0, 0); } }; e.refresh(); return e;
}
