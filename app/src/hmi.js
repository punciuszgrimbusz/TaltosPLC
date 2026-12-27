/*
 * TaltosPLC – HMI megjelenítő (közös: a Studio tervezője/előnézete és a PLC által kiszolgált weboldal)
 * Nincs függősége: a PLC weboldalába önmagában is beágyazható.
 * Licenc: MIT
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TPLC_HMI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------ SHA-256 (a böngésző WebCrypto-ja
  // http:// oldalon nem érhető el, ezért saját megvalósítás – a firmware-ével azonos eredményt ad)
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function utf8(s) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0)); }
  function sha256(data) {
    const m = typeof data === 'string' ? utf8(data) : data;
    const l = m.length, nb = ((l + 9 + 63) >> 6) << 6;
    const b = new Uint8Array(nb); b.set(m); b[l] = 0x80;
    const bits = l * 8;
    for (let i = 0; i < 8; i++) b[nb - 1 - i] = i < 4 ? (bits >>> (i * 8)) & 0xFF : Math.floor(bits / 2 ** (i * 8)) & 0xFF;
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const ror = (x, r) => (x >>> r) | (x << (32 - r));
    for (let o = 0; o < nb; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
      for (let i = 16; i < 64; i++) {
        const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, bb, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) { out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = H[i] >>> 16; out[i * 4 + 2] = H[i] >>> 8; out[i * 4 + 3] = H[i]; }
    return out;
  }
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const unhex = (s) => { const o = new Uint8Array(s.length >> 1); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
  const sha256Hex = (x) => hex(sha256(x));
  // jelszó-hash (a PLC ezt tárolja) és a bejelentkezési válasz
  const passHash = (saltHex, password) => sha256Hex(saltHex + ':' + password);
  const loginResponse = (nonce, saltHex, password) => sha256Hex(nonce + ':' + passHash(saltHex, password));

  // ------------------------------------------------------------------ értékek
  const SIZE = { Bool: 1, Byte: 1, Word: 2, Int: 2, DWord: 4, DInt: 4, Real: 4, Time: 4 };
  const RANGE = { Byte: [0, 255], Word: [0, 65535], Int: [-32768, 32767], DWord: [0, 4294967295], DInt: [-2147483648, 2147483647], Time: [-2147483648, 2147483647] };
  function decode(type, b) {
    if (!b || !b.length) return null;
    switch (type) {
      case 'Bool': return b[0] ? 1 : 0;
      case 'Byte': return b[0];
      case 'Word': return (b[0] << 8) | b[1];
      case 'Int': { const v = (b[0] << 8) | b[1]; return v >= 0x8000 ? v - 0x10000 : v; }
      case 'DWord': return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
      case 'DInt': case 'Time': return (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
      case 'Real': { const dv = new DataView(new ArrayBuffer(4)); for (let i = 0; i < 4; i++) dv.setUint8(i, b[i]); return dv.getFloat32(0); }
    }
    return null;
  }
  function encode(type, v) {
    if (type === 'Bool') return [v ? 1 : 0];
    if (type === 'Real') { const dv = new DataView(new ArrayBuffer(4)); dv.setFloat32(0, +v); return [0, 1, 2, 3].map((i) => dv.getUint8(i)); }
    const r = RANGE[type] || [0, 0];
    let x = Math.round(+v);
    if (!isFinite(x)) x = 0;
    x = Math.max(r[0], Math.min(r[1], x));
    const n = SIZE[type], u = x < 0 ? (n === 4 ? x >>> 0 : x + (1 << (n * 8))) : x;
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(Math.floor(u / 2 ** (i * 8)) & 0xFF);
    return out;
  }
  function fmtNum(v, dec, type) {
    if (v === null || v === undefined || Number.isNaN(v)) return '–';
    if (type === 'Time') { const s = v / 1000; return (Math.abs(s) >= 60 ? (s / 60).toFixed(1).replace('.', ',') + ' min' : s.toFixed(Math.abs(s) < 10 ? 1 : 0).replace('.', ',') + ' s'); }
    const d = dec === '' || dec === undefined || dec === null ? (type === 'Real' ? 1 : 0) : Math.max(0, Math.min(6, +dec));
    return (+v).toFixed(d).replace('.', ',');
  }

  // ------------------------------------------------------------------ objektum-katalógus
  // tag: 'bool' | 'num' | 'any' | false   ·   writes: a HMI ír a változóba
  const TYPES = {
    // button.fb (0.5.7): visszajelző változó (Bool) – ha meg van adva, ez váltja a gomb 1/0 kinézetét (szín, felirat), nem a parancsbit
    button: { label: 'Nyomógomb', w: 140, h: 56, tag: 'bool', writes: true, defaults: { tag: '', fb: '', text: 'Start', onText: '', mode: 'push', color: '#2f6fde', onColor: '#1f9d55' } },
    // lamp.blink (0.5.7): villogás Hz-ben, amíg a változó 1 – a böngésző villogtatja, ezért WiFin is egyenletes
    lamp: { label: 'Jelzőlámpa', w: 64, h: 64, tag: 'bool', defaults: { tag: '', text: '', on: '#2ecc71', off: '#56606b', shape: 'circle', blink: '' } },
    value: { label: 'Kijelző', w: 170, h: 48, tag: 'any', defaults: { tag: '', label: '', unit: '', dec: '', size: 22, onText: 'BE', offText: 'KI', align: 'right' } },
    input: { label: 'Beviteli mező', w: 180, h: 48, tag: 'num', writes: true, defaults: { tag: '', label: '', unit: '', dec: '', min: '', max: '', align: 'right' } },
    bar: { label: 'Sávkijelző', w: 220, h: 36, tag: 'num', defaults: { tag: '', min: 0, max: 100, color: '#2f6fde', vertical: false, showValue: true, unit: '', dec: 0 } },
    slider: { label: 'Csúszka', w: 220, h: 44, tag: 'num', writes: true, defaults: { tag: '', min: 0, max: 100, step: 1 } },
    text: { label: 'Szöveg', w: 180, h: 32, tag: false, defaults: { text: 'Szöveg', size: 18, color: '#1d2733', bold: false, align: 'left' } },
    rect: { label: 'Téglalap / keret', w: 200, h: 120, tag: false, defaults: { fill: '#eef2f6', stroke: '#9aa7b4', radius: 8 } },
    nav: { label: 'Képernyőváltó', w: 150, h: 48, tag: false, defaults: { text: 'Tovább', target: '', color: '#56606b' } },
  };
  const MODES = { push: 'Nyomva tartás (nyomógomb)', toggle: 'Váltó (be/ki)', set: 'Beállítás (1)', reset: 'Törlés (0)' };
  // Kinézetek (0.5.7): a HMI alapja (model.look), objektumonként felülírható (o.look)
  const LOOKS = { flat: 'Egyszerű', classic: 'Klasszikus 3D', glossy: 'Fényes', modern: 'Modern', dark: 'Sötét ipari' };
  const BLINKS = { '': 'Nem villog', '0.5': 'Lassan (0,5 Hz)', '1': '1 Hz', '2': 'Gyorsan (2 Hz)', '4': 'Nagyon gyorsan (4 Hz)' };
  const ALIGNS = { left: 'Balra', center: 'Középre', right: 'Jobbra' };
  const LOOKED = { button: 1, lamp: 1, value: 1, input: 1, bar: 1, slider: 1, nav: 1 };
  const SIZES = { '800x480': 'Panel 7" (800×480)', '1024x600': 'Panel 10" (1024×600)', '1280x800': 'Laptop (1280×800)', '390x780': 'Telefon, álló (390×780)', '780x390': 'Telefon, fekvő (780×390)' };

  const CSS = `
.hmi-stage{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d2733;user-select:none;-webkit-user-select:none;touch-action:manipulation}
.hmi-o{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden}
.hmi-button{border-radius:10px;color:#fff;font-weight:600;font-size:18px;cursor:pointer;box-shadow:0 2px 0 rgba(0,0,0,.25);transition:filter .1s}
.hmi-button.pressed{filter:brightness(.85);box-shadow:none;transform:translateY(1px)}
.hmi-button.busy{cursor:progress}
.hmi-o.hmi-wait{animation:hmiwait .3s}
@keyframes hmiwait{0%,100%{opacity:1}50%{opacity:.55}}
.hmi-button.ro,.hmi-input.ro,.hmi-slider.ro{cursor:not-allowed;opacity:.6}
.hmi-lamp{border-radius:50%;color:#fff;font-weight:600;font-size:13px;box-shadow:inset 0 -3px 6px rgba(0,0,0,.25)}
.hmi-lamp.sq{border-radius:6px}
.hmi-value,.hmi-input{flex-direction:column;align-items:stretch;justify-content:center;background:#fff;border:1px solid #b9c3cd;border-radius:6px;padding:2px 10px}
.hmi-input{cursor:text;border-color:#2f6fde}
.hmi-lbl{font-size:12px;color:#5b6670;line-height:1.1;white-space:nowrap}
.hmi-val{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap;text-align:right}
.hmi-input input{font:inherit;font-size:20px;font-weight:600;text-align:right;width:100%;border:0;outline:0;background:transparent;padding:0}
.hmi-bar{background:#e3e8ee;border:1px solid #b9c3cd;border-radius:6px}
.hmi-bar>.f{position:absolute;left:0;bottom:0}
.hmi-bar>.t{position:relative;font-weight:600;font-size:14px;mix-blend-mode:normal}
.hmi-slider input{width:100%;margin:0 6px}
.hmi-nav{border-radius:10px;color:#fff;font-weight:600;font-size:16px;cursor:pointer}
.hmi-text{justify-content:flex-start;white-space:pre-wrap;line-height:1.2}
.hmi-err{outline:2px dashed #d33}
.hmi-lamp.blink{animation:hmiblink var(--bp,1s) steps(1,end) infinite}
@keyframes hmiblink{0%{background-color:var(--on)}50%{background-color:var(--off)}}
.hmi-reflow{overflow-y:auto!important;-webkit-overflow-scrolling:touch}
.hmi-o.lk-classic.hmi-button,.hmi-o.lk-classic.hmi-nav{border-radius:2px;box-shadow:none;border:3px solid;border-color:rgba(255,255,255,.75) rgba(0,0,0,.5) rgba(0,0,0,.5) rgba(255,255,255,.75)}
.hmi-o.lk-classic.hmi-button.pressed{transform:none;border-color:rgba(0,0,0,.5) rgba(255,255,255,.75) rgba(255,255,255,.75) rgba(0,0,0,.5)}
.hmi-o.lk-classic.hmi-value,.hmi-o.lk-classic.hmi-input,.hmi-o.lk-classic.hmi-bar{border-radius:0;border:2px solid;border-color:#7a7a7a #f0f0f0 #f0f0f0 #7a7a7a}
.hmi-o.lk-classic.hmi-lamp{border:3px solid #5d5d5d;background-image:radial-gradient(circle at 35% 30%,rgba(255,255,255,.75),rgba(255,255,255,0) 45%);box-shadow:none}
.hmi-o.lk-glossy.hmi-button,.hmi-o.lk-glossy.hmi-nav{border-radius:8px;border:1px solid rgba(0,0,0,.4);background-image:linear-gradient(to bottom,rgba(255,255,255,.6) 0%,rgba(255,255,255,.2) 48%,rgba(255,255,255,0) 52%,rgba(0,0,0,.15) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 1px 3px rgba(0,0,0,.35);text-shadow:0 1px 1px rgba(0,0,0,.45)}
.hmi-o.lk-glossy.hmi-value,.hmi-o.lk-glossy.hmi-input{border-radius:3px;border:1px solid #7f9db9;background:linear-gradient(#fff,#eaf0f8)}
.hmi-o.lk-glossy.hmi-bar{border-radius:3px;border:1px solid #7f9db9}
.hmi-o.lk-glossy.hmi-bar>.f{background-image:linear-gradient(to bottom,rgba(255,255,255,.55),rgba(255,255,255,0) 50%,rgba(0,0,0,.12))}
.hmi-o.lk-glossy.hmi-lamp{border:2px solid rgba(0,0,0,.35);background-image:radial-gradient(circle at 40% 28%,rgba(255,255,255,.95),rgba(255,255,255,.2) 30%,rgba(255,255,255,0) 55%)}
.hmi-o.lk-modern.hmi-button,.hmi-o.lk-modern.hmi-nav{border-radius:16px;box-shadow:0 4px 14px rgba(0,0,0,.2);letter-spacing:.02em}
.hmi-o.lk-modern.hmi-button.pressed{box-shadow:0 1px 4px rgba(0,0,0,.2)}
.hmi-o.lk-modern.hmi-value,.hmi-o.lk-modern.hmi-input{border:0;border-radius:14px;box-shadow:0 2px 10px rgba(0,0,0,.12)}
.hmi-o.lk-modern.hmi-input{box-shadow:0 0 0 2px #2f6fde,0 2px 10px rgba(0,0,0,.12)}
.hmi-o.lk-modern.hmi-bar,.hmi-o.lk-modern.hmi-bar>.f{border:0;border-radius:999px}
.hmi-o.lk-modern.hmi-lamp{box-shadow:0 0 0 4px rgba(0,0,0,.06)}
.hmi-o.lk-modern.hmi-lamp.on{box-shadow:0 0 0 4px rgba(0,0,0,.06),0 0 18px var(--on)}
.hmi-o.lk-dark.hmi-button,.hmi-o.lk-dark.hmi-nav{border-radius:6px;border:1px solid rgba(255,255,255,.2);box-shadow:inset 0 -3px 0 rgba(0,0,0,.35)}
.hmi-o.lk-dark.hmi-value,.hmi-o.lk-dark.hmi-input{background:#10161d;border:1px solid #3a4756;color:#e8edf3}
.hmi-o.lk-dark .hmi-lbl{color:#93a1b0}
.hmi-o.lk-dark.hmi-input input{color:#e8edf3}
.hmi-o.lk-dark.hmi-bar{background:#10161d;border:1px solid #3a4756;color:#e8edf3}
.hmi-o.lk-dark.hmi-lamp{border:3px solid #2a333d;box-shadow:inset 0 -3px 6px rgba(0,0,0,.35)}
.hmi-o.lk-dark.hmi-lamp.on{box-shadow:0 0 14px var(--on)}`;
  function injectCss(doc) {
    doc = doc || document;
    if (doc.getElementById('tplc-hmi-css')) return;
    const st = doc.createElement('style'); st.id = 'tplc-hmi-css'; st.textContent = CSS; doc.head.appendChild(st);
  }
  function el(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }

  // ------------------------------------------------------------------ nézet
  // model: { size:{w,h}, screens:[{id,name,bg,objects:[…]}], start, tags:[{type,w}] }
  //   futásidejű modellben az objektum .tag mezője a változó indexe (szám) vagy -1
  // backend: { read(idxList) → Promise<[Uint8Array|null…]>, write(idx, bytes) → Promise, canWrite: bool }
  // opts: { design, scale, fit, interval, onScreen(id), onStatus(ok, msg), sample(obj) → érték a tervező nézethez }
  function createView(rootEl, model, backend, opts) {
    opts = opts || {};
    injectCss(rootEl.ownerDocument);
    const W = model.size.w, H = model.size.h;
    const stage = el('div', 'hmi-stage', rootEl);
    stage.style.width = W + 'px'; stage.style.height = H + 'px';
    const values = new Map();
    let screen = null, objs = [], timer = null, dead = false, busy = false;
    const editing = new Set();

    // Automatikus átrendezés (0.5.7): ha a képernyő sokkal keskenyebb, mint a tervezett (pl. álló telefon egy 800×480-as
    // panelképhez), az egész kép kicsinyítése helyett az objektumok sorokba rendeződnek (olvasási sorrendben, a tervezett
    // sorokat megtartva), olvasható méretben, függőlegesen görgethetően. A keret (téglalap), amely objektumokat foglal magába,
    // csoportként viselkedik: a tartalma vele együtt, benne rendeződik.
    let reflowed = false, sizer = null;
    const REFLOW_BELOW = 0.7;
    function flowLayout(list, availW) {
      const inside = (a, c) => a !== c && a.x >= c.x && a.y >= c.y && a.x + a.w <= c.x + c.w && a.y + a.h <= c.y + c.h;
      const parent = new Map();
      for (const o of list) {
        let best = null;
        for (const c of list) if (c.type === 'rect' && inside(o, c) && (!best || c.w * c.h < best.w * best.h)) best = c;
        parent.set(o, best);
      }
      const kids = (p) => list.filter((o) => parent.get(o) === p);
      const pos = new Map(), GAP = 10, PAD = 10;
      function flow(items, x0, y0, width) {
        const sorted = items.slice().sort((a, b) => a.y - b.y || a.x - b.x);
        const rows = [];
        for (const o of sorted) {
          const r = rows[rows.length - 1];
          if (r && o.y < r.bottom - Math.min(o.h, r.minH) / 2) { r.items.push(o); r.bottom = Math.max(r.bottom, o.y + o.h); r.minH = Math.min(r.minH, o.h); }
          else rows.push({ items: [o], bottom: o.y + o.h, minH: o.h });
        }
        let y = y0;
        for (const r of rows) {
          r.items.sort((a, b) => a.x - b.x);
          let x = x0, lineH = 0;
          for (const o of r.items) {
            const ks = o.type === 'rect' ? kids(o) : [];
            let w = ks.length ? width : Math.min(o.w, width), hh = o.h;
            if (x > x0 && x + w > x0 + width) { y += lineH + GAP; x = x0; lineH = 0; }
            if (ks.length) hh = flow(ks, x + PAD, y + PAD, w - 2 * PAD) + 2 * PAD;
            pos.set(o.id, { x, y, w, h: hh });
            x += w + GAP; lineH = Math.max(lineH, hh);
          }
          y += lineH + GAP;
        }
        return Math.max(0, y - y0 - GAP);
      }
      const height = flow(list.filter((o) => !parent.get(o)), 12, 12, availW - 24);
      return { pos, height: height + 24 };
    }
    function place(e, r) { Object.assign(e.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); }
    function fit() {
      if (opts.scale) { stage.style.transform = `scale(${opts.scale})`; return; }
      if (!opts.fit) return;
      const r = rootEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const want = !opts.design && model.reflow !== false && s < REFLOW_BELOW && objs.length > 0;
      if (want) {
        // logikai szélesség: a legszélesebb (nem csoport) objektum + margó, legalább 320 px; ebből a nagyítás
        const widest = Math.max(0, ...objs.filter(({ o }) => o.type !== 'rect').map(({ o }) => o.w));
        const lw = Math.max(320, Math.min(W, widest + 24));
        const k = Math.min(1.5, r.width / lw);
        const L = flowLayout(objs.map(({ o }) => o), r.width / k);
        for (const { o, e } of objs) { const p = L.pos.get(o.id); if (p) place(e, p); }
        stage.style.width = (r.width / k) + 'px'; stage.style.height = Math.max(L.height, r.height / k) + 'px';
        stage.style.transform = `scale(${k})`; stage.style.left = '0px'; stage.style.top = '0px';
        rootEl.classList.add('hmi-reflow');
        if (!sizer) { sizer = document.createElement('div'); sizer.style.cssText = 'position:absolute;left:0;top:0;width:1px;pointer-events:none'; rootEl.appendChild(sizer); }
        sizer.style.height = L.height * k + 'px';
        reflowed = true;
        return;
      }
      if (reflowed) {
        for (const { o, e } of objs) place(e, o);
        stage.style.width = W + 'px'; stage.style.height = H + 'px';
        rootEl.classList.remove('hmi-reflow'); rootEl.scrollTop = 0;
        if (sizer) { sizer.remove(); sizer = null; }
        reflowed = false;
      }
      stage.style.transform = `scale(${s})`;
      stage.style.left = Math.max(0, (r.width - W * s) / 2) + 'px';
      stage.style.top = Math.max(0, (r.height - H * s) / 2) + 'px';
    }
    const onResize = () => fit();
    if (opts.fit && typeof window !== 'undefined') window.addEventListener('resize', onResize);

    const lookOf = (o) => (LOOKS[o.look] ? o.look : LOOKS[model.look] ? model.look : 'flat');
    const tagOf = (o) => (typeof o.tag === 'number' && o.tag >= 0 && model.tags[o.tag] ? model.tags[o.tag] : null);
    const hasFb = (o) => typeof o.fb === 'number' && o.fb >= 0 && !!model.tags[o.fb];
    const canWrite = (o) => { const t = tagOf(o); return !opts.design && backend && backend.canWrite !== false && !!t && !!t.w; };
    // Írások (0.4.6, 0.4.7): nincs korlátlan sor. Egyszerre egy kérés megy a PLC-re; a még el nem küldött írások közül
    // ugyanarra a változóra csak a legutolsó marad (pl. csúszka), a nyomógomb impulzusa (1 → 0) viszont mindig egészben megy ki.
    // Egy objektum új parancsot csak akkor fogad, ha az előző már kiment, és legalább GAP_MS eltelt – a sűrűbb
    // nyomkodást a kezelőfelület figyelmen kívül hagyja (rövid „várj” jelzéssel), így nem gyűlik fel percekre való gombnyomás.
    // A PLC munkamenetenként korlátozza az írásokat (fw 0.3.5: 5/s, 0.3.6-tól 8 egymás után): az oldal ugyanezt a keretet
    // tartja, és a nyomógombnál a lenyomáskor az ELENGEDÉS írását is lefoglalja – így az elengedés (0) soha nem marad el
    // (2026-12-09: csépeléskor a „KI” gomb 1-ben ragadt, mert az elengedést a PLC 429-cel eldobta). Ha mégis elutasítják vagy
    // hálózati hiba van, a lefoglalt írást az oldal addig ismétli, amíg ki nem megy.
    const GAP_MS = 250, BURST = 5, EVERY_MS = 200;
    const queue = [];   // { tag, type, v, pulse, reserved, o }
    let sending = false, tok = BURST, tokAt = Date.now();
    function refill() {
      const n = Date.now(), add = Math.floor((n - tokAt) / EVERY_MS);
      if (add > 0) { tok = Math.min(BURST, tok + add); tokAt += add * EVERY_MS; }
      if (tok >= BURST) tokAt = n;
    }
    function take(k) { refill(); if (tok >= k) { tok -= k; return true; } return false; }
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    function gateOk(o, k) { return !o._busy && Date.now() - (o._last || 0) >= GAP_MS && take(k); }
    function refuse(e) { if (!e) return; e.classList.add('hmi-wait'); clearTimeout(e._wt); e._wt = setTimeout(() => e.classList.remove('hmi-wait'), 300); }
    function setBusy(o, b) { o._busy = b; const x = objs.find((q) => q.o === o); if (x) x.e.classList.toggle('busy', b); }
    function write(o, v, pulse, reserved) {
      const t = tagOf(o);
      if (!t || !canWrite(o)) return;
      values.set(o.tag, v); update();
      if (!pulse) { for (let i = queue.length - 1; i >= 0; i--) if (queue[i].tag === o.tag && !queue[i].pulse && !queue[i].reserved) queue.splice(i, 1); }
      if (!reserved && queue.length >= 8) return;   // végső biztosíték: ennél többet nem tartunk vissza (lefoglaltat soha nem dobunk el)
      queue.push({ tag: o.tag, type: t.type, v, pulse: !!pulse, reserved: !!reserved, o });
      setBusy(o, true);
      pump();
    }
    async function pump() {
      if (sending) return;
      sending = true;
      try {
        while (queue.length && (!dead || queue[0].reserved)) {
          const q = queue[0];
          if (!q.reserved) { while (!dead && !take(1)) await sleep(EVERY_MS / 2); }   // csúszka, beviteli mező: kivárja a keretet
          for (let n = 0; !dead || n < 4; n++) {   // bezáráskor a lefoglalt (elengedés) írás még néhányszor próbálkozik
            try { await backend.write(q.tag, encode(q.type, q.v)); if (opts.onStatus) opts.onStatus(true); break; }
            catch (e) {
              const msg = e.message || String(e), st = e.status || 0, busy = st === 429 || st === 503;
              if (opts.onStatus) opts.onStatus(busy, msg);
              if (st === 400 || st === 401 || st === 403) break;   // ezen az ismétlés nem segít
              if (!q.reserved && n >= 2) break;
              await sleep(Math.min(1000, 250 * (n + 1)));
            }
          }
          queue.shift();
          if (!queue.some((x) => x.o === q.o)) { q.o._last = Date.now(); setBusy(q.o, false); }
        }
        if (!dead) await poll(true);
      } finally { sending = false; if (queue.length && !dead) pump(); }
    }
    function val(o) {
      if (opts.design) return opts.sample ? opts.sample(o) : null;
      return values.has(o.tag) ? values.get(o.tag) : null;
    }

    function build(o) {
      const e = el('div', 'hmi-o hmi-' + o.type, stage);
      e.dataset.oid = o.id;
      if (LOOKED[o.type]) e.classList.add('lk-' + lookOf(o));
      Object.assign(e.style, { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' });
      const t = tagOf(o);
      if (TYPES[o.type] && TYPES[o.type].tag && !t && !opts.design) e.classList.add('hmi-err');
      switch (o.type) {
        case 'button': {
          e.textContent = o.text || '';
          if (!opts.design && !canWrite(o)) e.classList.add('ro');
          if (!opts.design) {
            const down = (ev) => {
              if (!canWrite(o)) return;
              ev.preventDefault();
              // túl sűrű nyomás: elvetjük (a hozzá tartozó elengedést is); nyomógombnál két írás (lenyomás + elengedés) foglalódik
              if (!gateOk(o, o.mode === 'push' ? 2 : 1)) { refuse(e); return; }
              e.classList.add('pressed');
              if (o.mode === 'push') { try { e.setPointerCapture(ev.pointerId); } catch (x) { /* */ } write(o, 1, true, true); }
            };
            const up = () => {
              if (!e.classList.contains('pressed')) return;
              e.classList.remove('pressed');
              if (o.mode === 'push') write(o, 0, true, true);
              else if (o.mode === 'toggle') write(o, val(o) ? 0 : 1, false, true);
              else if (o.mode === 'set') write(o, 1, false, true);
              else if (o.mode === 'reset') write(o, 0, false, true);
            };
            e.addEventListener('pointerdown', down);
            e.addEventListener('pointerup', up);
            e.addEventListener('pointercancel', up);
            e.addEventListener('lostpointercapture', up);
            e._up = up;
          }
          break;
        }
        case 'lamp': if (o.shape === 'rect') e.classList.add('sq'); e.textContent = o.text || ''; break;
        case 'value': case 'input': {
          const al = ALIGNS[o.align] ? o.align : 'right';
          if (o.label) el('div', 'hmi-lbl', e).textContent = o.label;
          const v = el('div', 'hmi-val', e); v.style.fontSize = (o.size || 20) + 'px';
          v.style.textAlign = al; if (e.firstChild !== v) e.firstChild.style.textAlign = al;
          e.dataset.align = al;
          if (o.type === 'input') {
            if (!opts.design && !canWrite(o)) e.classList.add('ro');
            if (!opts.design) e.addEventListener('click', () => startInput(o, e, v));
          }
          break;
        }
        case 'bar': {
          el('div', 'f', e).style.backgroundColor = o.color || '#2f6fde';
          if (o.showValue) el('div', 't', e);
          break;
        }
        case 'slider': {
          const r = el('input', '', e); r.type = 'range'; r.min = +o.min || 0; r.max = o.max === '' ? 100 : +o.max; r.step = +o.step || 1;
          if (opts.design || !canWrite(o)) { r.disabled = true; if (!opts.design) e.classList.add('ro'); }
          r.addEventListener('input', () => editing.add(o.id));
          r.addEventListener('change', () => { editing.delete(o.id); write(o, +r.value); });
          break;
        }
        case 'text':
          e.textContent = o.text || '';
          Object.assign(e.style, { fontSize: (o.size || 18) + 'px', color: o.color || '#1d2733', fontWeight: o.bold ? 700 : 400,
            justifyContent: { left: 'flex-start', center: 'center', right: 'flex-end' }[o.align || 'left'], textAlign: o.align || 'left' });
          break;
        case 'rect':
          Object.assign(e.style, { background: o.fill || 'transparent', border: `2px solid ${o.stroke || 'transparent'}`, borderRadius: (o.radius || 0) + 'px' });
          break;
        case 'nav':
          e.textContent = o.text || '';
          e.style.backgroundColor = o.color || '#56606b';
          if (!opts.design) e.addEventListener('click', () => { if (o.target) setScreen(o.target); });
          break;
      }
      return e;
    }
    function startInput(o, e, v) {
      if (!canWrite(o) || e.querySelector('input')) return;
      const t = tagOf(o);
      const inp = document.createElement('input');
      inp.inputMode = 'decimal';
      inp.style.textAlign = e.dataset.align || 'right';
      const cur = val(o);
      inp.value = cur === null ? '' : String(t.type === 'Real' ? +(+cur).toPrecision(7) : cur).replace('.', ',');
      v.textContent = ''; v.appendChild(inp); inp.focus(); inp.select();
      editing.add(o.id);
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        editing.delete(o.id);
        const s = inp.value.trim().replace(',', '.');
        inp.remove();
        if (ok && s !== '' && isFinite(+s)) {
          let x = +s;
          if (o.min !== '' && o.min !== undefined && x < +o.min) x = +o.min;
          if (o.max !== '' && o.max !== undefined && x > +o.max) x = +o.max;
          write(o, x);
        }
        update();
      };
      inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
      inp.addEventListener('blur', () => finish(true));
    }

    function update() {
      for (const { o, e } of objs) {
        const t = tagOf(o);
        const type = t ? t.type : 'Int';
        const v = val(o);
        switch (o.type) {
          case 'button': {
            // visszajelzés: ha van visszajelző változó, az dönt az 1/0 kinézetről, különben a gomb saját változója
            const on = !!(hasFb(o) ? (opts.design ? 0 : values.get(o.fb)) : v);
            e.style.backgroundColor = on && o.onColor ? o.onColor : (o.color || '#2f6fde');
            const tx = on && o.onText ? o.onText : (o.text || '');
            if (e.textContent !== tx) e.textContent = tx;
            e.classList.toggle('on', on);
            break;
          }
          case 'lamp': {
            const on = !!v, cOn = o.on || '#2ecc71', cOff = o.off || '#56606b';
            e.style.setProperty('--on', cOn); e.style.setProperty('--off', cOff);
            const bl = on && +o.blink > 0 && !opts.design;
            if (bl) e.style.setProperty('--bp', (1 / +o.blink) + 's');
            e.classList.toggle('blink', bl);
            e.classList.toggle('on', on);
            e.style.backgroundColor = on ? cOn : cOff;
            break;
          }
          case 'value': case 'input': {
            if (editing.has(o.id)) break;
            const box = e.querySelector('.hmi-val');
            if (!box || box.querySelector('input')) break;
            box.textContent = type === 'Bool' ? (v === null ? '–' : v ? (o.onText || '1') : (o.offText || '0')) : fmtNum(v, o.dec, type) + (o.unit ? ' ' + o.unit : '');
            break;
          }
          case 'bar': {
            const mn = +o.min || 0, mx = o.max === '' ? 100 : +o.max;
            const p = v === null ? 0 : Math.max(0, Math.min(1, (v - mn) / ((mx - mn) || 1)));
            const f = e.firstChild;
            if (o.vertical) Object.assign(f.style, { width: '100%', height: p * 100 + '%' });
            else Object.assign(f.style, { height: '100%', width: p * 100 + '%' });
            if (o.showValue && e.children[1]) e.children[1].textContent = fmtNum(v, o.dec, type) + (o.unit ? ' ' + o.unit : '');
            break;
          }
          case 'slider': if (!editing.has(o.id) && v !== null) e.firstChild.value = v; break;
        }
      }
    }
    // Lekérdezés (0.4.9): háttérbe került lapnál (lezárt telefon, másik fül) szünetel, hibák után lassul (legfeljebb 2 s-ig),
    // így egy elfelejtett vagy rossz térerejű telefon sem terheli feleslegesen a PLC-t.
    let failCount = 0, nextPollAt = 0;
    async function poll(force) {
      if (dead || opts.design || !backend || (busy && !force)) return;
      if (!force) {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (Date.now() < nextPollAt) return;
      }
      const idx = Array.from(new Set(objs.flatMap(({ o }) => [o.tag, o.fb]).filter((t) => typeof t === 'number' && t >= 0)));
      if (!idx.length) return;
      busy = true;
      try {
        const res = await backend.read(idx);
        idx.forEach((t, i) => { const tg = model.tags[t]; values.set(t, res[i] ? decode(tg.type, res[i]) : null); });
        update();
        failCount = 0; nextPollAt = 0;
        if (opts.onStatus) opts.onStatus(true);
      } catch (e) {
        failCount++; nextPollAt = Date.now() + Math.min(2000, 250 * failCount);
        if (opts.onStatus) opts.onStatus(false, e.message || String(e));
      } finally { busy = false; }
    }
    function setScreen(id) {
      const sc = model.screens.find((s) => s.id === id) || model.screens[0];
      if (!sc) return;
      screen = sc;
      stage.innerHTML = '';
      stage.style.background = sc.bg || '#f4f6f8';
      objs = (sc.objects || []).map((o) => ({ o, e: build(o) }));
      fit();
      update();
      if (opts.onScreen) opts.onScreen(sc.id, sc);
      poll(true);
    }
    setScreen(opts.screen || model.start || (model.screens[0] && model.screens[0].id));
    // Lekérdezés ütemezése (0.5.7): nem setInterval – a következő kérés az előző indítása után „interval” ms-mal indul
    // (ha az előző tovább tartott, azonnal), így egy lassú WiFi-válasz nem ejt ki egy egész mintát (a villogás egyenletesebb).
    const IV = opts.interval || 250;
    async function pollLoop() {
      while (!dead) {
        const t0 = Date.now();
        await poll(false);
        await sleep(Math.max(15, IV - (Date.now() - t0)));
      }
    }
    if (!opts.design && backend) { timer = 1; pollLoop(); }
    // ha a lap háttérbe kerül (telefon zárolása, másik alkalmazás) lenyomott gombbal, az elengedés akkor is menjen ki
    const releaseAll = () => { objs.forEach(({ e }) => { if (e._up && e.classList.contains('pressed')) e._up(); }); };
    const onVis = () => { if (typeof document === 'undefined') return; if (document.hidden) releaseAll(); else { nextPollAt = 0; poll(false); } };
    if (!opts.design && typeof window !== 'undefined') { document.addEventListener('visibilitychange', onVis); window.addEventListener('blur', releaseAll); }
    return {
      stage, get screen() { return screen; }, get reflowed() { return reflowed; }, setScreen, update, poll, fit,
      elementOf: (id) => { const x = objs.find(({ o }) => o.id === id); return x ? x.e : null; },
      destroy() { releaseAll(); if (typeof window !== 'undefined') { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('blur', releaseAll); } dead = true; timer = null; if (typeof window !== 'undefined') window.removeEventListener('resize', onResize); stage.remove(); },
    };
  }

  // ------------------------------------------------------------------ háttér a PLC webes API-jához (a futtató oldal használja)
  // Időkorlát (0.28.0): elveszett kapcsolatnál a böngésző percekig várna, és addig a kijelzés állna; így néhány s múlva új kérés megy
  const HTTP_MS = 6000;
  async function timed(path, opts, ms, ctl) {
    const ac = ctl || (typeof AbortController === 'undefined' ? null : new AbortController());
    const t = ac && setTimeout(() => ac.abort(), ms || HTTP_MS);
    try { const r = await fetch(path, Object.assign({ cache: 'no-store' }, opts, ac ? { signal: ac.signal } : {})); return { r, text: await r.text() }; }
    catch (e) { throw ac && ac.signal.aborted ? Object.assign(new Error('a PLC nem válaszol'), { late: true }) : e; } finally { clearTimeout(t); }
  }
  function httpBackend(getToken, onAuth) {
    async function call(path, body, ms, ctl) {
      const tok = { 'X-Taltos-Token': getToken() || '' };
      const { r, text: t } = await timed(path, body === null ? { headers: tok } : { method: 'POST', headers: Object.assign({ 'Content-Type': 'text/plain' }, tok), body }, ms, ctl);
      if (r.status === 401 && onAuth) onAuth();
      if (!r.ok) { const err = new Error(t || 'HTTP ' + r.status); err.status = r.status; throw err; }
      return t;
    }
    // Elveszett válasz (0.28.1): a PLC TCP-je csak 1–3 s múlva küldi újra az elveszett csomagot (az lwIP rögzített, durva időzítője), addig a
    // képernyő állna. Az olvasás bármikor megismételhető, ezért a szokásos válaszidőhöz mért türelem (átlag + 4 × átlagos eltérés, mint a
    // TCP-nél) után új kapcsolaton is kérdezünk. 0.28.2: az első kérés közben él, és az számít, amelyik válasz előbb jön – így ingadozó
    // WiFin egy úton lévő válasz nem vész el. Egyszerre legfeljebb kettő fut; a második helyett is új megy, egyre ritkábban.
    let avg = null, dev = 0;
    const patience = () => Math.max(400, Math.min(2000, avg === null ? 2000 : avg + 4 * dev));
    function ask(path, body) {
      const t0 = Date.now(), first = patience(), live = [];
      return new Promise((resolve, reject) => {
        let timer = null, done = false;
        const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); live.forEach((c) => c && c.abort()); fn(v); };
        const start = (wait, retry) => {
          const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
          if (live.length > 1) { const old = live.pop(); if (old) old.abort(); }
          live.push(ctl);
          call(path, body, Math.max(1, HTTP_MS - (Date.now() - t0)), ctl).then((t) => {
            if (done) return;
            const ms = Math.min(Date.now() - t0, first);   // az elveszett válasz ideje nem mérce, csak annyi, hogy a türelem kevés volt
            if (avg === null) { avg = ms; dev = ms / 2; } else { dev += (Math.abs(ms - avg) - dev) / 4; avg += (ms - avg) / 8; }
            finish(resolve, t);
          }, (e) => {
            if (done || !live.includes(ctl)) return;       // lecserélt kérés
            live.splice(live.indexOf(ctl), 1);
            if (e.status || e.late) finish(reject, e);
            else if (retry) { clearTimeout(timer); start(wait, false); }   // lezárt kapcsolat: egyszer azonnal újra
            else if (!live.length) finish(reject, e);
          });
          timer = setTimeout(() => start(wait * 2, false), wait);
        };
        start(first, true);
      });
    }
    // Egy képernyő egy kapcsolatot tart nyitva: a kérések egymás után mennek. A PLC-n összesen 5–7 kapcsolat lehet; ha betelik, a legrégebben
    // használtat zárja, és az éppen azon induló kérés elvész. A következő kérés legfeljebb a türelmi időig vár az előzőre.
    let lane = Promise.resolve();
    function inTurn(fn) {
      const p = lane.then(fn);
      lane = lane.then(() => { let t; return Promise.race([p.catch(() => {}), new Promise((ok) => { t = setTimeout(ok, patience()); })]).then(() => clearTimeout(t)); });
      return p;
    }
    // Lezárt kapcsolat miatt azonnal elbukott írás: a PLC nem kapta meg, egyszer újra küldjük (késésnél nem, mert akkor már végrehajthatta)
    async function send(path, body) {
      try { return await call(path, body); } catch (e) { if (e.status || e.late) throw e; return call(path, body); }
    }
    return {
      canWrite: true,
      async read(idx) { const t = await inTurn(() => ask('/api/read', idx.join(','))); return t ? t.split(',').map(unhex) : []; },
      async write(i, bytes) { await inTurn(() => send('/api/write', i + '=' + hex(bytes))); },
      state: () => inTurn(() => call('/api/state', null, patience())),   // késésnél kimarad: 2 s múlva úgyis jön a következő
      call,
    };
  }

  return { TYPES, MODES, SIZES, LOOKS, BLINKS, ALIGNS, SIZE, createView, httpBackend, timed, injectCss, decode, encode, fmtNum, sha256, sha256Hex, hex, unhex, passHash, loginResponse };
});
