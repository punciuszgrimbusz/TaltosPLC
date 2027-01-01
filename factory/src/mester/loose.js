// Mester mód – a szekrényeken kívül futó kábel fizikája: két rögzített pont közt szabadon lóg, a padlóra és a padlón lévő csatornák tetejére fekszik,
// és nem csúszik bele a gépelemekbe. Ugyanaz a pontsor, mint a falon (fal/rope.js), csak itt a tér minden irányában szabad. Egység: mm, a nagy szekrény rendszerében.
const CUT = [0.17, 0.33, 0.5, 0.67, 0.83], STEP = 1 / 90, GRAV = 9000, SEG = 60, MAX = 140;
const dist = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); };
export class Loose {
  constructor(id) { this.id = id; this.key = ''; this.n = 0; this.pos = null; this.ver = 0; this.still = 99; this.age = 0; this.snap = null; this.spans = []; this.live = []; }
  // seq: [{ p: [x, y, z], free: az előző ponttól ideáig szabadon lóg, clip: a töréspont sorszáma }]; o: { slack, air, r, lane, dirs, y: a padlón fekvő kábel közepe, env: { key, top(x, z), near(lo, hi) } }
  // draft: vázlat, az akadályok megkerülése nélkül (rough): gépelem húzása közben elég ennyi, a végleges alak az elengedés után készül el
  shape(seq, o) {
    const redo = this.rough && !o.draft; this.draft = !!o.draft; if (!redo && this.seq === seq && this.slack === o.slack && this.r === o.r && this.env === o.env && this.y === o.y) return false; this.seq = seq; this.slack = o.slack;
    const key = JSON.stringify([seq.map((q) => [q.p.map(Math.round), q.free ? 1 : 0, q.clip]), o.slack, o.r]); this.air = o.air; this.r = o.r; this.lane = o.lane; this.y = o.y; const moved = this.env !== o.env; this.env = o.env;
    if (key === this.key && !redo && !(moved && this.look())) return false; this.key = key; this.rough = this.draft; this.grav = GRAV * Math.min(1, 0.04 + o.slack / 12);
    const P = [seq[0].p], pin = [1], rest = [], at = [], old = this.pos, was = this.spans, spans = [], live = [], safe = [], same = seq.filter((q) => q.free).length === was.length; if (seq[0].clip !== undefined) at[seq[0].clip] = 0;
    for (let i = 1; i < seq.length; i++) {
      const a = seq[i - 1].p, b = seq[i].p, d = dist(a, b);
      if (!seq[i].free) { if (d < 0.5) { if (seq[i].clip !== undefined) at[seq[i].clip] = P.length - 1; continue; } P.push(b); pin.push(1); rest.push(d); } else {
        const t1 = i > 1 && !seq[i - 1].free ? unit(seq[i - 2].p, a) : null, t2 = i + 1 < seq.length && !seq[i + 1].free ? unit(seq[i + 1].p, b) : null, l = this.hang(a, b, d, o.slack, t1, t2, spans.length), s = [P.length - 1, P.length - 1 + l.p.length], w = same && was[spans.length];
        // húzás közben a régi alak marad, csak a rögzített végek mozdulnak
        if (!l.fix) safe.push([spans.length, l.p]);
        if (w && old && !l.fix && w[1] - w[0] > 2) { const q = l.p.slice(0, -1).map((v, k) => { const t = w[0] + (k + 1) / l.p.length * (w[1] - w[0]), j = Math.min(w[1] - 1, Math.floor(t)), f = t - j; return [0, 1, 2].map((c) => old[j * 3 + c] * (1 - f) + old[j * 3 + 3 + c] * f); }); q.push(b); if (!l.over || !this.bad([a, ...q]).length) l.p = q; }
        l.p.forEach((q, k) => { P.push(q); pin.push(k + 1 === l.p.length ? 1 : 0); rest.push(l.l[k]); }); spans.push(s); if (!l.fix) live.push(s);
      }
      if (seq[i].clip !== undefined) at[seq[i].clip] = P.length - 1;
    }
    this.n = P.length; this.pos = new Float64Array(P.flat()); this.old = this.pos.slice(); this.pin = new Uint8Array(pin); this.rest = new Float64Array(rest); this.at = at; this.spans = spans; this.live = live; this.safe = safe; this.look(); this.avoid();
    // ha a rögzített végek alig mozdultak (egy másik kábel rendeződött át mellette), hamar megnyugszik
    let far = same && old ? 0 : 1e9; if (far === 0) spans.forEach(([a, b], k) => { for (const [i, j] of [[a, was[k][0]], [b, was[k][1]]]) for (let c = 0; c < 3; c++) far = Math.max(far, Math.abs(P[i][c] - old[j * 3 + c])); });
    const calm = this.still > 40 || this.age > 300; this.wake(); if (far < 25 && calm) this.age = 360; if (!live.length) this.still = 99; this.ver++; return true;
  }
  ground(x, z) { return Math.max(this.y, this.env.top(x, z) + this.r + 8); }
  // a kábel körüli gépelemek; true, ha változtak: csak az a kábel ébred fel, amelyiknek a közelében mozdult valami
  look() { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = this.pos; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } const q = this.env.near(lo.map((v) => v - 400), hi.map((v) => v + 400)), was = this.around; this.around = q; return was !== undefined && was !== q; }
  // a szabad szakasz kezdő alakja: a kilépő irányokból induló, belógó ív; ami a padló alá érne, az a padlón kígyózik → egyenletes osztású pontok
  hang(a, b, d, slack, t1, t2, no) {
    const L = d * (1 + slack / 100) + slack * 0.6, ground = (x, z) => this.ground(x, z), m = Math.max(2, Math.min(MAX, Math.round(L / SEG))), N = Math.max(12, m * 2), extra = 0.45 * Math.sqrt(Math.max(0, L * L - d * d)), h = Math.min(260, L * 0.35), taut = L < d * 1.002 + 0.5;
    const A = t1 && !taut ? [0, 1, 2].map((k) => a[k] + t1[k] * h) : [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) / 3), B = t2 && !taut ? [0, 1, 2].map((k) => b[k] + t2[k] * h) : [0, 1, 2].map((k) => b[k] - (b[k] - a[k]) / 3), dx = b[0] - a[0], dz = b[2] - a[2], q = Math.hypot(dx, dz), side = q > 1 ? [-dz / q, dx / q] : [1, 0], waves = 1 + Math.min(4, Math.round(d / 1800)), sgn = (this.lane + no) & 1 ? -1 : 1;
    const line = (amp) => { const l = [a]; for (let i = 1; i < N; i++) { const t = i / N, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], c = (k) => w[0] * a[k] + w[1] * A[k] + w[2] * B[k] + w[3] * b[k], s = amp * sgn * Math.sin(Math.PI * t) * Math.sin(Math.PI * waves * t), x = c(0) + side[0] * s, z = c(2) + side[1] * s; l.push([x, Math.max(ground(x, z), c(1) - 4 * t * u * extra * 1.2), z]); } l.push(b); return l; }, len = (l) => l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]) : 0), 0);
    let l = line(0), T = len(l); if (T < L - 5) { let lo = 0, hi = L * 0.5; for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2, q = line(mid); if (len(q) < L) lo = mid; else hi = mid; } l = line(lo); T = len(l); }
    const p = [], seg = T / m; let i = 1, done = 0; for (let k = 1; k < m; k++) { const want = seg * k; for (;;) { const s = dist(l[i], l[i - 1]); if (done + s >= want || i === N) { const f = s ? Math.min(1, (want - done) / s) : 0, v = [0, 1, 2].map((c) => l[i - 1][c] + (l[i][c] - l[i - 1][c]) * f); v[1] = Math.max(v[1], ground(v[0], v[2])); p.push(v); break; } done += s; i++; } }
    p.push(b); // akadálynál a megkerülő út hossza számít; a feszes kábel ott fekszik, ahol a megkerülő vonal (fix), a többi onnan indulva belóg
    const c = this.clear([a, ...p]); if (!c) return { p, l: p.map(() => Math.max(seg, L / m)) }; const k = 1 + slack / 100 + slack * 0.6 / len(c); return { p: c.slice(1), l: c.slice(1).map((v, i) => dist(v, c[i]) * k), over: true, fix: slack < 1 };
  }
  // a két pont közti darab belevág-e egy gépelembe (a közelében üres helyen nem kell nézni); skip: a rögzített vége felőli fele nem számít (-1: az eleje, 1: a vége)
  hits(a, b, m, skip) {
    const { at } = this.env, q = at(a[0], a[2]), w = at(b[0], b[2]); if (!(q && q.g.length) && !(w && w.g.length) && dist(a, b) < 120) return false;
    return this.env.cuts(a, b, m, Math.max(6, Math.ceil(dist(a, b) / 10)), skip);
  }
  bad(l) { const o = [], n = l.length - 1; for (let i = 0; i < n; i++) if (this.hits(l[i], l[i + 1], i & 1 ? 3 : -3, i ? (i === n - 1 ? 1 : 0) : -1)) o.push(i); return o; }
  // A pontsor úgy, hogy egyetlen gépelembe se vágjon bele: fölötte vagy valamelyik oldalán megkerüli, amerre rövidebb. null: nincs mit kerülni, vagy nincs merre
  clear(P) {
    if (this.draft) return null; const n = P.length - 1, first = this.bad(P); if (!first.length) return null;
    const dx = P[n][0] - P[0][0], dz = P[n][2] - P[0][2], q = Math.hypot(dx, dz), s = q > 1 ? [-dz / q, dx / q] : [1, 0]; let best = null, bl = Infinity, left = first.length; const len0 = len(P);
    for (const [x, y, z] of [[0, 1, 0], [s[0], 0, s[1]], [-s[0], 0, -s[1]], [s[1], 0, -s[0]], [-s[1], 0, s[0]]]) {
      if (!left && bl < len0 * 1.05) break;
      const l = P.map((v) => v.slice()); let b = first;
      for (let k = 0; k < 90 && b.length; k++) { const go = new Float64Array(n + 1); for (const i of b) for (let j = i - 1; j <= i + 2; j++) if (j > 0 && j < n) go[j] = Math.max(go[j], j === i || j === i + 1 ? 25 : 12); for (let i = 1; i < n; i++) if (go[i]) { l[i][0] += x * go[i]; l[i][1] += y * go[i]; l[i][2] += z * go[i]; l[i][1] = Math.max(l[i][1], this.ground(l[i][0], l[i][2])); } b = this.bad(l); if (k % 10 === 9 && len(l) > bl) break; }
      const d = len(l); if (b.length < left || b.length === left && d < bl) { left = b.length; best = l; bl = d; }
    }
    return best && this.tight(best);
  }
  // a megkerülő vonal feszesre húzva: ahol egyenesen is el lehet jutni, ott egyenes
  tight(P) {
    let n = P.length - 1; const ok = (q, head, tail) => q.every((v, i) => !i || !this.hits(q[i - 1], v, i & 1 ? 3 : -3, i === 1 && head ? -1 : i === q.length - 1 && tail ? 1 : 0) && (i === q.length - 1 || v[1] >= this.ground(v[0], v[2]) - 0.5));
    const between = (a, b) => { const m = Math.max(1, Math.ceil(dist(a, b) / SEG)); return Array.from({ length: m + 1 }, (x, i) => mix(a, b, i / m)); };
    let l = P; for (let pass = 0; pass < 4; pass++) { const out = [l[0]]; let i = 0; while (i < n) { let w = n - i; while (w > 1 && !ok(between(l[i], l[i + w]), !i, i + w === n)) w = w > 4 ? Math.floor(w * 0.7) : w - 1; if (w > 1) out.push(...between(l[i], l[i + w]).slice(1)); else out.push(l[i + 1]); i += w; } l = out.reverse(); n = l.length - 1; }
    for (let k = 0; k < 8; k++) for (let i = 1; i < n; i++) { const m = mix(l[i - 1], l[i + 1], 0.5), q = mix(l[i], m, 0.5); q[1] = Math.max(q[1], this.ground(q[0], q[2])); if (ok([l[i - 1], q, l[i + 1]], i === 1, i === n - 1)) l[i] = q; }
    return l.flatMap((v, i) => (i ? between(l[i - 1], v).slice(1) : [v]));
  }
  // ami induláskor egy gépelembe esne, az a szabad oldalára kerül (a kábel az elemet megkerüli, nem átmegy rajta)
  avoid() {
    const p = this.pos; for (const [a, b] of this.live) { const l = []; for (let i = a; i <= b; i++) l.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); const c = this.clear(l), q = c && even(c, b - a); if (q) q.forEach((v, k) => { if (k && a + k < b) for (let c = 0; c < 3; c++) p[(a + k) * 3 + c] = v[c]; }); } this.old = p.slice();
  }
  // ha a kábel lengés közben mégis beakadt egy elembe, a megkerülő vonalára kerül vissza
  free() { const p = this.pos; for (const [k, q] of this.safe) { const [a, b] = this.spans[k], l = []; for (let i = a; i <= b; i++) l.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); if (this.bad(l).length) q.forEach((v, i) => { for (let c = 0; c < 3; c++) p[(a + 1 + i) * 3 + c] = v[c]; }); } }
  wake() { if (this.live.length) { this.still = 0; this.age = 0; this.snap = null; } }
  step() {
    if (this.still > 40) return false; const { n, pos: p, old: o, pin, rest } = this, solid = this.env.solid, damp = this.age < 200 ? 0.94 : this.age < 420 ? 0.8 : 0.4, stiff = this.air ? 0.5 : 0.25; let mv = 0; this.age++;
    // csak a szabad szakaszok mozognak: a csatornában futó rész rögzített
    for (const [s, e] of this.live) {
      for (let i = s + 1; i < e; i++) { for (let k = i * 3; k < i * 3 + 3; k++) { const v = Math.max(-30, Math.min(30, (p[k] - o[k]) * damp)); o[k] = p[k]; p[k] += v; } p[i * 3 + 1] -= this.grav * STEP * STEP; }
      const pull = (i, j, L, w) => { const wi = 1 - pin[i], wj = 1 - pin[j]; if (!(wi + wj)) return; const a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (d - L) / d * w / (wi + wj); if (wi) { p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; } if (wj) { p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f; } }, s0 = Math.max(0, s - 1), e0 = Math.min(n - 1, e + 1);
      for (let q = 0; q < 12; q++) {
        for (let i = s0; i + 2 <= e0; i++) { if (pin[i] && pin[i + 1] && pin[i + 2]) continue; const L = (rest[i] + rest[i + 1]) * 0.98, a = i * 3, x = p[a + 6] - p[a], y = p[a + 7] - p[a + 1], z = p[a + 8] - p[a + 2]; if (x * x + y * y + z * z < L * L) pull(i, i + 2, L, stiff); }
        if (q & 1) for (let i = e - 1; i >= s; i--) pull(i, i + 1, rest[i], 1); else for (let i = s; i < e; i++) pull(i, i + 1, rest[i], 1);
      }
      for (let i = s + 1; i < e; i++) {
        const k = i * 3, g = this.ground(p[k], p[k + 2]);
        if (p[k + 1] < g) { p[k + 1] = Math.min(g, Math.max(p[k + 1], o[k + 1]) + 12); o[k + 1] = p[k + 1]; o[k] += (p[k] - o[k]) * 0.5; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.5; }
        if (solid(p[k], p[k + 1], p[k + 2]) && !solid(o[k], o[k + 1], o[k + 2])) { if (!solid(p[k], o[k + 1], p[k + 2])) p[k + 1] = o[k + 1]; else if (!solid(o[k], p[k + 1], o[k + 2])) { p[k] = o[k]; p[k + 2] = o[k + 2]; } else for (let c = k; c < k + 3; c++) p[c] = o[c]; o[k] += (p[k] - o[k]) * 0.4; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.4; }
        mv = Math.max(mv, Math.abs(p[k] - o[k]) + Math.abs(p[k + 1] - o[k + 1]) + Math.abs(p[k + 2] - o[k + 2]));
      }
      // két pont közt sem vághat át sarkon; ahol a közelben nincs elem, ott nem kell nézni
      for (let i = s; i < e; i++) { const a = i * 3, b = a + 3, q = this.env.at(p[a], p[a + 2]); if ((!q || !q.g.length) && Math.abs(rest[i]) < 120) continue; const m = (i & 1 ? 1 : -1) * 3, cut = (q) => { for (const t of CUT) { const x = q[a] + (q[b] - q[a]) * t, y = q[a + 1] + (q[b + 1] - q[a + 1]) * t, z = q[a + 2] + (q[b + 2] - q[a + 2]) * t; if (solid(x + m, y, z + m) || solid(x - m, y, z - m)) return true; } return false; }; if (cut(p) && !cut(o)) for (let c = a; c < b + 3; c++) if (!pin[c < b ? i : i + 1]) { p[c] = o[c]; } }
    }
    this.still = mv < 0.25 ? this.still + 1 : 0; this.ver++;
    if (this.age % 45 === 0) { let far = 0; if (this.snap) for (let i = 0; i < p.length; i++) far = Math.max(far, Math.abs(p[i] - this.snap[i])); if (this.snap && (far < (this.age > 400 ? 6 : 1.5) || this.age > 900)) this.still = 99; this.snap = p.slice(); }
    if (this.still > 40) this.free(); return true;
  }
}
const len = (l) => l.reduce((s, v, i) => (i ? s + dist(v, l[i - 1]) : 0), 0);
const mix = (a, b, t) => [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * t);
// ugyanaz a vonal n egyforma szakaszban
function even(l, n) { const T = len(l) / n, out = [l[0]]; let i = 1, done = 0; for (let k = 1; k < n; k++) for (;;) { const d = dist(l[i], l[i - 1]); if (done + d >= T * k || i === l.length - 1) { out.push(mix(l[i - 1], l[i], d ? Math.min(1, (T * k - done) / d) : 0)); break; } done += d; i++; } out.push(l[l.length - 1]); return out; }
const unit = (a, b) => { const l = dist(a, b) || 1; return [0, 1, 2].map((k) => (b[k] - a[k]) / l); };
