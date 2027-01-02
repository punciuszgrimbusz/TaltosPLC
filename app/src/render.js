/*
 * TaltosPLC Studio - létra (LAD) és funkcióblokk (FBD) megjelenítés SVG-ben
 * Ugyanazt a hálózat-fát rajzolja ki két nézetben.
 * Licenc: MIT
 */
(function (root) {
  'use strict';
  const T = root.TPLC;
  const NS = 'http://www.w3.org/2000/svg';

  function S(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, s, cls, anchor, attrs) {
    const t = S('text', Object.assign({ x, y, class: cls || '', 'text-anchor': anchor || 'middle' }, attrs || {}), parent);
    t.textContent = s;
    return t;
  }
  const textW = (s, px) => (s ? String(s).length : 0) * (px || 6.6);
  // Az operandusnevek valódi szélessége (a betűtípussal mérve), hogy a hosszú név ne lógjon a sínre vagy a szomszéd elemre
  let meas = null;
  const measured = new Map();
  function nameW(s) {
    s = String(s || '');
    if (!s) return 0;
    let w = measured.get(s);
    if (w === undefined) {
      if (!meas) { meas = document.createElement('canvas').getContext('2d'); if (meas) meas.font = '11.5px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif'); }
      w = Math.ceil(meas ? meas.measureText(s).width : textW(s));
      if (measured.size > 5000) measured.clear();
      measured.set(s, w);
    }
    return w;
  }
  // Hosszú név több sorban: a pontok után, ha így sem fér el, az aláhúzások után törik
  const NAME_MAX = 98, NAME_LH = 13, NAME_LINES = 5;
  function wrapName(s) {
    s = String(s || '');
    if (nameW(s) <= NAME_MAX) return [s];
    const parts = [];
    for (const a of s.split(/(?<=\.)/)) {
      if (nameW(a) <= NAME_MAX) { parts.push([a]); continue; }
      const sub = [];
      for (let b of a.split(/(?<=[_ ])/)) {
        while (nameW(b) > NAME_MAX) { let k = b.length - 1; while (k > 1 && nameW(b.slice(0, k)) > NAME_MAX) k--; sub.push(b.slice(0, k)); b = b.slice(k); }
        if (b) sub.push(b);
      }
      parts.push(sub);
    }
    const out = [];
    for (const sub of parts) sub.forEach((t, i) => {
      const last = out.length - 1;
      if (last >= 0 && nameW(out[last] + t) <= NAME_MAX && (i > 0 || sub.length === 1)) out[last] += t; else out.push(t);
    });
    if (out.length > NAME_LINES) { out.length = NAME_LINES; out[NAME_LINES - 1] = out[NAME_LINES - 1].replace(/.{0,2}$/, '') + '…'; }
    return out;
  }
  // Egy középre írt operandus helyigénye: szélesség (megfigyeléskor az 1/0 jelzővel, ha az a név mellé kerül) és a plusz sorok magassága
  function nameBox(text, ctx, noMark) {
    const d = opDisplay(text, ctx), lines = wrapName(d.l2);
    const mark = noMark ? 0 : ctx.monitor || (ctx.forces && ctx.forces.size) ? 46 : 0;
    return { w: Math.max(...lines.map(nameW), textW(d.l1, 5.8)) + 14 + mark, extra: (lines.length - 1) * NAME_LH };
  }

  // ------------------------------------------------------------------
  // Operandus megjelenítése (cím + szimbolikus név, mint a TIA-ban)
  // ------------------------------------------------------------------
  // pin: a doboz lábának leírója – { opt } nem kötelező láb (üresen „...”, nem hiba), { remote } a GET/PUT ADDR_1-e:
  // a PARTNER PLC címe, ezért nem a saját változók között oldjuk fel (nem kap helyi nevet, nem hiba, ha nálunk nincs ilyen DB)
  function opDisplay(text, ctx, pin) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return pin && pin.opt ? { l1: '', l2: '...', cls: 'op-opt' } : { l1: '', l2: '<??.?>', cls: 'op-missing' };
    if (pin && pin.remote) return T.parsePtr(s).error ? { l1: '', l2: s, cls: 'op-bad', o: null } : { l1: '', l2: s, cls: 'op-remote', o: null };
    // P#-mutató (GET/PUT RD_1, SD_1): állandó területleírás, nem operandus
    if (/^P#/i.test(s)) return T.parsePtr(s).error ? { l1: '', l2: s, cls: 'op-bad', o: null } : { l1: '', l2: s, cls: 'op-const', o: null };
    const o = T.parseOperand(s, ctx.symbols);
    if (o.error) return { l1: '', l2: s, cls: 'op-bad', o: null };
    if (o.kind === 'const') return { l1: '', l2: s, cls: 'op-const', o };
    if (o.sym) return { l1: o.addr || '', l2: o.sym, cls: o.local ? 'op-local' : 'op-tag', o };
    if (o.tag) return { l1: o.addr, l2: '"' + o.tag + '"', cls: 'op-tag', o };
    const t = ctx.addrTags && ctx.addrTags.get(o.addr);
    if (t) return { l1: o.addr, l2: '"' + t + '"', cls: 'op-tag', o };
    return { l1: '', l2: o.addr, cls: 'op-abs', o };
  }
  // GET/PUT: a konfiguráció (kapcsolati és blokkparaméterek) ablakát nyitó kis ikon a doboz jobb felső sarkában
  function cfgIcon(g, x, y, el) {
    const ig = S('g', { class: 'box-cfg', 'data-pgcfg': el.id }, g);
    S('rect', { x, y, width: 12, height: 12, rx: 2 }, ig);
    S('path', { d: `M${x + 3} ${y + 4}h6M${x + 3} ${y + 8}h6M${x + 5} ${y + 2.5}v3M${x + 7} ${y + 6.5}v3` }, ig);
    S('title', {}, ig).textContent = 'Konfiguráció: kapcsolati paraméterek és blokkparaméterek';
  }
  const pinOpts = (b, w) => { const p = (w && w.pin) || w; const remote = !!(b && b.remote && p && /^ADDR_\d+$/.test(p.n)); return p && (p.opt || remote) ? { opt: !!p.opt, remote } : null; };
  function monValue(o, ctx) {
    if (!ctx.monitor || !o || o.kind !== 'mem') return null;
    const v = T.readOperandValue(ctx.monitor.mem, o, ctx.monitor.diBase);
    if (v === null) return null;
    return T.formatValue(v, o.type);
  }
  // Operandus nyers értéke a memóriatükörből (megfigyeléskor), különben null
  function opRaw(d, ctx) {
    if (!ctx.monitor || !d || !d.o || d.o.kind !== 'mem') return null;
    return T.readOperandValue(ctx.monitor.mem, d.o, ctx.monitor.diBase);
  }
  // Kis 1/0 jelző a Bool változók aktuális értékéhez
  function pill(g, x, y, v) {
    const pg = S('g', { class: 'op-pill ' + (v ? 'on' : 'off') }, g);
    S('rect', { x, y, width: 15, height: 12, rx: 6 }, pg);
    txt(pg, x + 7.5, y + 9.5, v ? '1' : '0', '');
  }
  function opText(g, x, y, text, ctx, key, anchor, opts) {
    opts = opts || {};
    const d = opDisplay(text, ctx, opts.pin);
    const a = anchor || 'middle';
    const grp = S('g', { class: 'opnd ' + d.cls, 'data-op': key }, g);
    // opts.wrap: 'up' = a plusz sorok fölfelé nőnek (az elem fölötti név), 'down' = lefelé (az elem alatti)
    const lines = opts.wrap ? wrapName(d.l2) : [d.l2], more = (lines.length - 1) * NAME_LH;
    const y0 = opts.wrap === 'up' ? y - more : y, yl = y0 + more;
    const tw = nameW(lines[lines.length - 1]);
    const w = Math.max(40, ...lines.map((t) => nameW(t) + 8), textW(d.l1, 5.8) + 8);
    const rx = a === 'middle' ? x - w / 2 : a === 'end' ? x - w : x;
    S('rect', { x: rx, y: y0 - 25, width: w, height: 30 + more, class: 'op-hit' }, grp);
    if (d.l1) txt(grp, x, y0 - 13, d.l1, 'op-addr', a);
    lines.forEach((t, i) => txt(grp, x, y0 + i * NAME_LH, t, 'op-name', a));
    if (lines.length > 1) S('title', {}, grp).textContent = d.l2;
    if (d.cls === 'op-remote') S('title', {}, grp).textContent = 'Távoli terület a partner PLC-n (ADDR_i) – nem a saját memória';
    else if (d.cls === 'op-opt') S('title', {}, grp).textContent = 'Nem kötelező kimenet – kattints, ha változóba kötnéd';
    d.raw = opRaw(d, ctx);
    if (d.raw !== null && d.o.type === T.T.BOOL && opts.pill !== false) {
      // opts.mark: érintkezőnél, tekercsnél a rajz mellé (a vonal alá), hogy a név mellett ne kelljen hely; 'under' = a név alá
      const px = opts.mark === 'under' ? x - 7.5 : opts.mark ? x + 20 : a === 'middle' ? x + tw / 2 + 5 : a === 'start' ? x + tw + 5 : x - tw - 20;
      pill(grp, px, opts.mark === 'under' ? yl + 4 : opts.mark ? opts.mark : yl - 10, d.raw);
    }
    // kényszerített I/Q bit: piros „F” jel (mint a TIA-ban)
    if (ctx.forces && d.o && d.o.kind === 'mem' && d.o.area <= 1 && d.o.type === T.T.BOOL && ctx.forces.has(d.o.area + '|' + d.o.offset + '|' + d.o.bit)) {
      const fy = opts.mark === 'under' ? yl + 4 : opts.mark || yl - 11;
      const fx = opts.mark ? x - 34 : a === 'middle' ? x - tw / 2 - 19 : a === 'start' ? x - 19 : x - tw - 38;
      const fg = S('g', { class: 'force-mark' }, grp);
      S('rect', { x: fx, y: fy, width: 14, height: 13, rx: 2 }, fg);
      txt(fg, fx + 7, fy + 10, 'F', '');
      S('title', {}, fg).textContent = 'Kényszerítve: ' + ctx.forces.get(d.o.area + '|' + d.o.offset + '|' + d.o.bit);
    }
    if (opts.showValue !== false) {
      const mv = monValue(d.o, ctx);
      if (mv !== null && d.o && d.o.type !== T.T.BOOL) {
        // dobozlábnál a név mellé (kifelé), érintkezőnél/összehasonlítónál alá vagy fölé
        let vx = x, vy = opts.valueY !== undefined ? opts.valueY - (opts.wrap === 'up' ? more : 0) + (opts.wrap === 'down' ? more : 0) : yl + 13, va = a;
        if (a === 'end') { vx = x - tw - 8; vy = y; va = 'end'; }
        else if (a === 'start') { vx = x + tw + 8; vy = y; va = 'start'; }
        txt(grp, vx, vy, mv, 'op-value', va);
      }
    }
    return d;
  }

  // Élbit (P/N érintkező, P/N tekercs, P_TRIG/N_TRIG M_BIT): nem kötelező – üresen a fordító rejtett bitet foglal.
  // Üresen halvány „auto” felirat látszik (kattintva megadható saját változó), nem piros hiányjel.
  function memText(g, x, y, text, ctx, key, wrap) {
    if (String(text || '').trim()) return opText(g, x, y, text, ctx, key, 'middle', { wrap, mark: 'under' });
    const grp = S('g', { class: 'opnd op-auto', 'data-op': key }, g);
    S('rect', { x: x - 22, y: y - 13, width: 44, height: 18, class: 'op-hit' }, grp);
    txt(grp, x, y, 'auto', 'op-auto-t');
    S('title', {}, grp).textContent = 'Élbit: automatikus (rejtett, nem kell segédváltozó). Kattints, ha saját változót adnál meg.';
    return null;
  }

  // Időzítő-példány (doboz fölött, időzítő-tekercs fölött): "Név" vagy <???>
  function instText(g, x, y, name, key, w) {
    const ig = S('g', { class: 'opnd ' + (name ? 'op-inst' : 'op-missing'), 'data-op': key }, g);
    S('rect', { x: x - w / 2, y: y - 16, width: w, height: 22, class: 'op-hit' }, ig);
    txt(ig, x, y, name ? '"' + name + '"' : '<???>', 'op-name');
  }
  // Ugrási címke egy doboz lábán (JMP_LIST / SWITCH célja)
  function labelPinText(g, x, y, text, key, anchor) {
    const L = String(text || '').trim();
    const grp = S('g', { class: 'opnd ' + (L ? 'op-const' : 'op-missing'), 'data-op': key }, g);
    const w = Math.max(40, nameW(L || '<???>') + 8);
    const rx = anchor === 'start' ? x : x - w;
    S('rect', { x: rx, y: y - 16, width: w, height: 22, class: 'op-hit' }, grp);
    txt(grp, x, y, L ? L.toUpperCase() : '<???>', 'op-name', anchor);
  }
  const pinLabel = (p) => (p.pin && p.pin.label) || p.n;
  const isLabelPin = (p) => p && p.pin && p.pin.t === 'Label';
  // CALCULATE képlete a dobozban (kattintva szerkeszthető)
  const calcText = (el) => 'OUT := ' + (String(el.expr || '').trim() || '<???>');
  function exprText(g, x, y, el) {
    const grp = S('g', { class: 'opnd ' + (String(el.expr || '').trim() ? 'op-const' : 'op-missing') + ' calc-expr', 'data-op': el.id + '|expr' }, g);
    const t = calcText(el), w = textW(t, 6) + 10;
    S('rect', { x: x - w / 2, y: y - 12, width: w, height: 16, class: 'op-hit' }, grp);
    txt(grp, x, y, t, 'box-dt', 'middle');
    S('title', {}, grp).textContent = 'Képlet – kattints a szerkesztéshez (IN1..INn, + - * / MOD **, zárójel, függvények)';
  }

  // ------------------------------------------------------------------
  // Áramút-számítás monitorozáshoz (a trace bitekből)
  // ------------------------------------------------------------------
  function traceBit(ctx, id) {
    if (!ctx.monitor || !ctx.monitor.valid) return null;
    const i = ctx.monitor.traceMap[id];
    if (i === undefined) return null;
    return (ctx.monitor.trace[i >> 3] >> (i & 7)) & 1;
  }
  function computePower(series, pin, ctx, out) {
    let p = pin;
    for (let idx = 0; idx < series.items.length; idx++) {
      const it = series.items[idx];
      out.set('J|' + series.id + '|' + idx, p);
      if (it.t === 'P') {
        let any = 0;
        it.branches.forEach((br) => { const r = computePower(br, p, ctx, out); if (!br.open) any = any || r; });
        out.set(it.id, { in: p, out: any });
        p = any;
      } else {
        for (const [, ps] of T.pinSeriesList(it)) {
          const jp = ps.tap ? out.get('J|' + ps.tap.s + '|' + ps.tap.i) : 1;
          computePower(ps, jp === undefined ? 1 : jp, ctx, out);
        }
        const tb = traceBit(ctx, it.id);
        const o = tb === null ? 0 : tb;
        out.set(it.id, { in: p, out: o });
        p = o;
      }
    }
    out.set('J|' + series.id + '|' + series.items.length, p);
    return p;
  }

  // ------------------------------------------------------------------
  // LAD elrendezés
  // ------------------------------------------------------------------
  // Közös oszlopok: minden elem CELL széles (a doboz ennek többszöröse), így az egymás alatti ágak rajzjelei egy oszlopba
  // esnek, és az egymás utániak távolsága egyforma. A hosszú név az oszlopon belül törik, az oszlop nem szélesedik miatta.
  // A párhuzamos ágak függőlegesei VX-re az oszlophatártól, a rajzjelek közti üres sávban futnak.
  const CELL = 120, VX = 7, RY = 44, LH = 70;
  const cells = (w) => Math.max(1, Math.ceil(w / CELL)) * CELL;
  // Az elem vezetékének eleje és vége: ág elején / végén a függőlegesig ér (e.l, e.r), nem az oszlophatárig
  const wireEnds = (x, w, e) => [e && e.l !== undefined ? e.l : x, e && e.r !== undefined ? Math.min(x + w, e.r) : x + w];

  function wire(g, x1, y1, x2, y2, on) { if (x1 === x2 && y1 === y2) return; S('line', { x1, y1, x2, y2, class: on ? 'w on' : 'w' }, g); }

  function layoutLad(node, ctx) {
    if (node.t === 'S') return layoutSeriesLad(node, ctx);
    if (node.t === 'P') return layoutParLad(node, ctx);
    if (node.t === 'C') return layoutContact(node, ctx);
    if (node.t === 'O') return layoutCoil(node, ctx);
    if (node.t === 'B') { const bd = boxDef(node, ctx); return bd && bd.cmp ? layoutCmp(node, ctx) : layoutBoxLad(node, ctx); }
    return { w: 20, h: LH, ry: RY, draw() {} };
  }

  // Egy csatlakozási pont jele. Húzás közben csak ott látszik, ahová a húzott dolog valóban köthető (a UI teszi rá az „ok”
  // osztályt): elemnél kis négyzet, ág végénél a vezeték zöld szakasza. Nyugalomban a vonalra mutatva jelenik meg (.wire-hov),
  // a kijelölt beszúrási pont pedig végig látszik (picked).
  function svMark(g, x, y, key, joint, picked) {
    const m = S('g', { class: 'sv' + (joint ? ' sv-j' : '') + (picked ? ' picked' : ''), 'data-sv': key }, g);
    S('line', { x1: x - 9, y1: y, x2: x + 9, y2: y, class: 'sv-b' }, m);
    S('rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'sv-e' }, m);
  }
  // Beszúrási helyek a soros elemek között (kattintással is kijelölhetők)
  function seriesSlots(g, s, xs, y, ctx, hidden, ext) {
    xs.forEach((x, i) => {
      const key = s.id + '|' + i, picked = ctx.picked === key;
      if (hidden(i)) {
        // az ág végén álló blokk: külön pont nincs, de a közös függőleges itt is köthető (csak ághúzáskor látszik)
        const jx = ext && (i === 0 ? ext.xl : ext.xr);
        if (jx !== undefined && jx !== null && jx !== ctx.railX) svMark(g, jx, y, key, true, picked);
        return;
      }
      S('rect', { x: x - 11, y: y - 14, width: 22, height: 28, rx: 4, class: 'slot' + (picked ? ' picked' : ''), 'data-slot': key }, g);
      svMark(g, x, y, key, false, picked);
    });
  }

  function layoutSeriesLad(s, ctx) {
    const items = s.items.map((it) => layoutLad(it, ctx));
    // a doboz-bemenet logikája a forrásától a dobozig vízszintesen fut: a sorát a doboz előtti elemek
    // (pl. párhuzamos ágak) alá kell tenni, különben egymásra csúsznak (TIA így rendezi)
    s.items.forEach((it, i) => {
      if (it.t !== 'B' || !it.pinNets || i === 0) return;
      let start = i;
      // room: ennyi hely van a láb logikájának a forrása és a doboz helye között (az előtte álló elemek alatt)
      const room = {};
      for (const [pin, ps] of T.pinSeriesList(it)) {
        if (!ps.items.length) continue;
        const from = ps.tap && ps.tap.s === s.id ? Math.min(i, ps.tap.i) : 0;
        start = Math.min(start, from);
        room[pin] = items.slice(from, i).reduce((a, q) => a + q.w, 0);
      }
      if (start === i) return;
      let below = 0;
      for (let k = start; k < i; k++) below = Math.max(below, items[k].h - items[k].ry);
      items[i] = layoutBoxLad(it, ctx, { clearBelow: below > 26 ? below : 0, room });
    });
    if (!items.length) {
      return { w: CELL, h: LH, ry: RY, draw(g, x, y, pw, ext) {
        const [x0, x1] = wireEnds(x, CELL, ext), cx = x + CELL / 2;
        wire(g, x0, y + RY, x1, y + RY, pw && pw.in);
        const key = s.id + '|0', picked = ctx.picked === key;
        S('rect', { x: cx - 10, y: y + RY - 10, width: 20, height: 20, class: 'empty-slot' + (picked ? ' picked' : ''), 'data-slot': key }, g);
        svMark(g, cx, y + RY, key, false, picked);
      } };
    }
    const ry = Math.max(...items.map((i) => i.ry));
    const h = Math.max(...items.map((i) => ry - i.ry + i.h));
    const isP = (k) => !!s.items[k] && s.items[k].t === 'P', last = s.items.length - 1;
    // csak a fő áramút végén marad egy kis szabad vezeték; az ágak pontosan egész oszlopnyiak
    const w = items.reduce((a, i) => a + i.w, 0) + (s.id === ctx.rootId ? (isP(last) ? 22 : 10) : 0);
    return {
      w, h, ry,
      // ext: { xl, xr, on } – a külső párhuzamos blokk függőlegesei: az ág elején / végén álló belső blokk ugyanarra a
      // csomópontra köt, ezért ugyanazt a függőlegest használja (nincs lépcsőzetes, egymásba ágyazott összekötés)
      draw(g, x, y, pwIn, ext) {
        let cx = x;
        const jx = [x], slotX = [!ext ? x + 3 : ext.xl >= x ? x + 22 : x + 6];
        let p = pwIn ? pwIn.in : 0;
        s.items.forEach((it, i) => {
          const L = items[i];
          if (ctx.jpos) ctx.jpos.set(s.id + '|' + i, { x: cx, y: y + ry });
          const pw = ctx.power ? ctx.power.get(it.id) : null;
          const e = {};
          if (ext) { if (i === 0) e.l = ext.l; if (i === last) e.r = ext.r; }
          if (it.t === 'P' && ext) { if (i === 0) e.xl = ext.xl; if (i === last) { e.xr = ext.xr; e.on = ext.on; } }
          L.draw(g, cx, y + ry - L.ry, pw || { in: p, out: p }, e);
          cx += L.w;
          jx.push(cx);
          // párhuzamos blokk mellett a pont a függőleges vonaltól kicsit arrébb van (előtte / utána)
          slotX.push(cx + (isP(i) ? (isP(i + 1) ? 0 : 9) : isP(i + 1) ? -9 : i < last ? 0 : ext ? -22 : 5));
          if (pw) p = pw.out;
        });
        if (x + w > cx) wire(g, cx, y + ry, x + w, y + ry, p);
        if (ctx.jpos) jx.forEach((sx, i) => ctx.jpos.set(s.id + '|' + i, { x: sx, y: y + ry }));
        // ahol egy blokk közvetlenül a sínnél (a külső ág elején, végén) áll, ott nincs külön pont: az a külső csomópont
        const ar = ctx.atRail && isP(0) && ctx.atRail.has(s.items[0].id);
        const hidden = (i) => (i === 0 && isP(0) && (ar || !!(ext && ext.xl !== undefined))) || (i === last + 1 && isP(last) && !!(ext && ext.xr !== undefined));
        seriesSlots(g, s, slotX, y + ry, ctx, hidden, ext);
      },
    };
  }

  function layoutParLad(par, ctx) {
    const brs = par.branches.map((b) => layoutSeriesLad(b, ctx));
    const w = Math.max(...brs.map((b) => b.w));
    const h = brs.reduce((a, b) => a + b.h, 0) + 6 * (brs.length - 1);
    const ry = brs[0].ry;
    return {
      w, h, ry,
      draw(g, x, y, pw, ext) {
        const pin = pw ? pw.in : 0;
        // a sor legelején álló ág közvetlenül a bal sínből indul (nincs külön függőleges összekötő);
        // megcsapolásból induló ágnál az összekötő pontosan a betápláló függőleges vonalon fut
        const ar = ctx.atRail && ctx.atRail.get(par.id);
        const atRail = !!(ar && ar.rail), atTap = !!(ar && ar.tap);
        const xl = ext && ext.xl !== undefined ? ext.xl : atRail ? ctx.railX : atTap ? x : x + VX;
        const xr = ext && ext.xr !== undefined ? ext.xr : x + w - VX;
        const end0 = wireEnds(x, w, ext)[1], l0 = ext ? ext.l : undefined, r0 = ext ? ext.r : undefined;
        const ys = [], tops = [];
        let cy = y;
        brs.forEach((L) => { tops.push(cy); ys.push(cy + L.ry); cy += L.h + 6; });
        const outs = par.branches.map((b) => {
          const last = b.items.length ? b.items[b.items.length - 1] : null;
          const lp = ctx.power && last && ctx.power.get(last.id);
          return lp ? lp.out : pin;
        });
        const closed = par.branches.map((b, i) => i).filter((i) => !par.branches[i].open);
        const on = ext && ext.xr !== undefined ? ext.on : closed.some((i) => outs[i]);
        // ág-kijelölő (jobb klikk a függőleges vonalon: ágak törlése, bekötés bontása)
        const lastY = ys[ys.length - 1], lastC = ys[closed[closed.length - 1]];
        S('rect', { x: (atRail ? x : xl) - 4, y: ys[0] - 4, width: 8, height: lastY - ys[0] + 8, class: 'par-hit', 'data-id': par.id }, g);
        if (closed.length > 1) S('rect', { x: xr - 4, y: ys[closed[0]] - 4, width: 8, height: lastC - ys[closed[0]] + 8, class: 'par-hit-r', 'data-id': par.id }, g);
        // függőleges összekötők
        if (!atRail) wire(g, xl, ys[0], xl, lastY, pin);
        if (closed.length > 1) wire(g, xr, ys[closed[0]], xr, lastC, on);
        par.branches.forEach((b, i) => {
          const L = brs[i], by = ys[i], ex = x + L.w, end = i === 0 ? end0 : xr, l = i === 0 ? l0 : xl;
          L.draw(g, x, tops[i], { in: pin, out: pin }, b.open ? { xl, l } : { xl, xr, on, l, r: i === 0 ? r0 : xr });
          // a rövidebb ág kiegészítése
          if (!b.open && ex < end) wire(g, ex, by, end, by, outs[i]);
        });
        // a záró csomópont után már a közös áram folyik
        if (closed.length > 1 && xr < end0) wire(g, xr, ys[0], end0, ys[0], on);
        // fogantyúk: minden ág eleje és vége külön áthúzható; a nyitott leágazás végén nyíl van
        par.branches.forEach((b, i) => {
          const by = ys[i], ex = x + brs[i].w;
          if (b.open) {
            const last = b.items[b.items.length - 1], out = !!last && last.t !== 'P' && T.isOutput(last);
            const oc = S('g', { class: 'open-end' + (out ? ' oe-out' : '') }, g);
            if (!out) S('path', { d: `M ${ex - 2} ${by - 6} L ${ex + 8} ${by} L ${ex - 2} ${by + 6} Z`, class: 'oe-arrow' + (outs[i] ? ' on' : '') }, oc);
            S('circle', { cx: ex + 3, cy: by, r: 8, class: 'bh oe', 'data-bh': 'open|' + par.id + '|' + b.id }, oc);
            S('title', {}, oc).textContent = 'Nyitott leágazás vége – húzd egy zölddel jelölt pontra vagy egy doboz bemenetére (jobb klikk: törlés)';
          }
          if (i === 0) return;
          const hl = S('circle', { cx: atRail ? x + 4 : xl, cy: by, r: 5, class: 'bh', 'data-bh': 'par|' + b.id + '|L' }, g);
          S('title', {}, hl).textContent = 'Az ág eleje – húzd egy zölddel jelölt pontra';
          if (b.open || closed.length < 2) return;
          const hr = S('circle', { cx: xr, cy: by, r: 5, class: 'bh', 'data-bh': 'par|' + b.id + '|R' }, g);
          S('title', {}, hr).textContent = 'Az ág vége – húzd egy zölddel jelölt pontra (jobb klikk: bekötés bontása)';
        });
      },
    };
  }

  // Utasításcsere: kis háromszög az elem jobb felső sarkában (rámutatáskor és kijelölve látszik)
  function replMark(g, x, y, el) {
    const m = S('g', { class: 'repl', 'data-repl': el.id }, g);
    S('rect', { x: x - 11, y: y - 2, width: 13, height: 13, class: 'repl-hit' }, m);
    S('path', { d: `M ${x - 9} ${y} L ${x} ${y} L ${x} ${y + 9} Z` }, m);
    S('title', {}, m).textContent = 'Másik utasítás választása (a változók megmaradnak)';
  }

  function selBox(g, el, x, y, w, h, ctx) {
    const cls = ['elem-bg'];
    if (ctx.sel && ctx.sel.has(el.id)) cls.push('sel');
    if (ctx.errIds && ctx.errIds.has(el.id)) cls.push('err');
    S('rect', { x: x + 3, y, width: w - 6, height: h, rx: 6, class: cls.join(' '), 'data-id': el.id }, g);
  }

  function layoutContact(el, ctx) {
    const def = T.CONTACTS[el.k] || {};
    const hasMem = def.mem;
    const nb = el.k === 'NOT' ? { w: 0, extra: 0 } : nameBox(el.op, ctx, true), mb = hasMem && el.mem ? nameBox(el.mem, ctx, true) : { w: 0, extra: 0 };
    const w = cells(Math.max(nb.w, mb.w)), ry = RY + nb.extra;
    const h = (hasMem ? LH + 30 : LH) + nb.extra + mb.extra;
    return {
      w, h, ry,
      draw(g, x, y, pw, e) {
        const [x0, x1] = wireEnds(x, w, e);
        const gg = S('g', { class: 'elem contact', 'data-id': el.id }, g);
        selBox(gg, el, x, y + 2, w, h - 4, ctx);
        const cy = y + ry;
        const a = x + w / 2 - 14, b = x + w / 2 + 14;
        const on = pw && pw.out;
        const cd = el.k === 'NOT' ? null : opDisplay(el.op, ctx);
        const raw = opRaw(cd, ctx);
        const closed = raw === null ? on : el.k === 'NO' ? !!raw : el.k === 'NC' ? !raw : on;
        wire(gg, x0, cy, a, cy, pw && pw.in);
        wire(gg, b, cy, x1, cy, on);
        if (el.k === 'NOT') {
          S('rect', { x: a - 4, y: cy - 12, width: b - a + 8, height: 24, class: 'sym' + (on ? ' on' : '') }, gg);
          txt(gg, (a + b) / 2, cy + 4, 'NOT', 'sym-t');
          replMark(gg, b + 16, cy - 16, el);
          return;
        }
        S('line', { x1: a, y1: cy - 14, x2: a, y2: cy + 14, class: 'sym' + (on ? ' on' : '') }, gg);
        S('line', { x1: b, y1: cy - 14, x2: b, y2: cy + 14, class: 'sym' + (on ? ' on' : '') }, gg);
        if (closed) S('rect', { x: a, y: cy - 14, width: b - a, height: 28, class: 'sym-fill' + (on ? ' on' : '') }, gg);
        if (el.k === 'NC') S('line', { x1: a + 4, y1: cy + 12, x2: b - 4, y2: cy - 12, class: 'sym' + (on ? ' on' : '') }, gg);
        if (el.k === 'P' || el.k === 'N') txt(gg, (a + b) / 2, cy + 5, el.k, 'sym-t');
        opText(gg, x + w / 2, cy - 20, el.op, ctx, el.id + '|op', 'middle', { wrap: 'up', mark: cy + 5 });
        if (hasMem) memText(gg, x + w / 2, cy + 40, el.mem || '', ctx, el.id + '|mem', 'down');
        replMark(gg, b + 14, cy - 16, el);
      },
    };
  }

  function layoutCoil(el, ctx) {
    const def = T.COILS[el.k] || {};
    const extra = def.mem || def.count || def.timer || def.pt ? 30 : 0;
    const wide = ['SET_BF', 'RESET_BF', 'JMP', 'JMPN', 'RET', 'TP', 'TON', 'TOF', 'TONR', 'RT', 'PT'].indexOf(el.k) >= 0;
    const inst = def.timer || def.timerRef, none = { w: 0, extra: 0 };
    const nb = el.k === 'RET' ? none : inst ? { w: nameW(el.inst ? '"' + el.inst + '"' : '') + 14, extra: 0 } : def.label ? { w: nameW(el.op) + 24, extra: 0 } : nameBox(el.op, ctx, true);
    const below = inst ? (def.timer || def.pt ? el.pt : '') : def.mem ? el.mem : '', mb = below ? nameBox(below, ctx, true) : none;
    const w = cells(Math.max(nb.w, mb.w)), ry = RY + nb.extra, h = LH + extra + nb.extra + mb.extra;
    return {
      w, h, ry,
      draw(g, x, y, pw, e) {
        const [x0, x1] = wireEnds(x, w, e);
        const gg = S('g', { class: 'elem coil', 'data-id': el.id }, g);
        selBox(gg, el, x, y + 2, w, h - 4, ctx);
        const cy = y + ry;
        const on = pw && pw.in;
        const a = x + w / 2 - 15, b = x + w / 2 + 15;
        wire(gg, x0, cy, a, cy, on);
        wire(gg, b, cy, x1, cy, on);
        if (!def.label && !def.noOp && !def.count && !def.timer && !def.timerRef) {
          const raw = opRaw(opDisplay(el.op, ctx), ctx);
          if (raw) S('rect', { x: a + 3, y: cy - 12, width: b - a - 6, height: 24, rx: 11, class: 'sym-fill' + (on ? ' on' : '') }, gg);
        }
        S('path', { d: `M ${a + 6} ${cy - 14} Q ${a - 3} ${cy} ${a + 6} ${cy + 14}`, class: 'sym' + (on ? ' on' : '') }, gg);
        S('path', { d: `M ${b - 6} ${cy - 14} Q ${b + 3} ${cy} ${b - 6} ${cy + 14}`, class: 'sym' + (on ? ' on' : '') }, gg);
        const letter = { '=': '', '/': '/', S: 'S', R: 'R', P: 'P', N: 'N', SET_BF: 'SET_BF', RESET_BF: 'RESET_BF', JMP: 'JMP', JMPN: 'JMPN', RET: 'RET', TP: 'TP', TON: 'TON', TOF: 'TOF', TONR: 'TONR', RT: 'RT', PT: 'PT' }[el.k];
        if (letter) txt(gg, (a + b) / 2, cy + 4, letter, wide ? 'sym-t small' : 'sym-t');
        replMark(gg, b + 14, cy - 16, el);
        if (el.k === 'RET') return;
        if (def.timer || def.timerRef) {
          instText(gg, x + w / 2, cy - 20, el.inst, el.id + '|inst', w - 8);
          if (def.timer || def.pt) opText(gg, x + w / 2, cy + 38, el.pt, ctx, el.id + '|pt', 'middle', { showValue: false, wrap: 'down' });
          return;
        }
        if (def.label) {
          const L = String(el.op || '').trim();
          const grp = S('g', { class: 'opnd ' + (L ? 'op-const' : 'op-missing'), 'data-op': el.id + '|op' }, gg);
          S('rect', { x: x + 10, y: y + 6, width: w - 20, height: 22, class: 'op-hit' }, grp);
          txt(grp, x + w / 2, cy - 20, L || '<???>', 'op-name');
          return;
        }
        opText(gg, x + w / 2, cy - 20, el.op, ctx, el.id + '|op', 'middle', { wrap: 'up', mark: cy + 5 });
        if (def.mem) memText(gg, x + w / 2, cy + 40, el.mem || '', ctx, el.id + '|mem', 'down');
        if (def.count) {
          const grp = S('g', { class: 'opnd op-const', 'data-op': el.id + '|n' }, gg);
          S('rect', { x: x + 10, y: cy + 24, width: w - 20, height: 20, class: 'op-hit' }, grp);
          txt(grp, x + w / 2, cy + 38, 'N = ' + (el.n || '?'), 'op-name');
        }
      },
    };
  }

  function dtLabel(el, b) {
    if (!b.dtypes) return b.sub || '';
    const d1 = el.dt || b.dt || '???';
    if (b.dt2types) return d1 + (b.dt2sep || ' to ') + (el.dt2 || b.dt2 || '???');
    return d1;
  }

  function layoutCmp(el, ctx) {
    const b = T.boxDefOf(el);
    const p1 = b.in[0].n, p2 = b.in[1] ? b.in[1].n : null;
    const n1 = nameBox((el.pins || {})[p1], ctx, true), n2 = p2 ? nameBox((el.pins || {})[p2], ctx, true) : { w: 0, extra: 0 };
    const w = cells(Math.max(n1.w, n2.w)), h = 128 + n1.extra + n2.extra, ry = 62 + n1.extra;
    return {
      w, h, ry,
      draw(g, x, y, pw, e) {
        const [x0, x1] = wireEnds(x, w, e);
        const gg = S('g', { class: 'elem box cmp', 'data-id': el.id }, g);
        selBox(gg, el, x, y + 2, w, h - 4, ctx);
        const cy = y + ry;
        const bx = x + w / 2 - 26, bw = 52;
        wire(gg, x0, cy, bx, cy, pw && pw.in);
        wire(gg, bx + bw, cy, x1, cy, pw && pw.out);
        S('rect', { x: bx, y: cy - 16, width: bw, height: 36, rx: 2, class: 'box-r' + (pw && pw.out ? ' on' : '') }, gg);
        txt(gg, x + w / 2, cy + 2, b.title, 'box-title');
        const dtg = S('g', { class: 'dt', 'data-op': el.id + '|dt' }, gg);
        txt(dtg, x + w / 2, cy + 15, dtLabel(el, b), 'box-dt');
        opText(gg, x + w / 2, cy - 22, (el.pins || {})[p1], ctx, el.id + '|pin:' + p1, 'middle', { valueY: cy - 50, showValue: true, wrap: 'up' });
        if (p2) opText(gg, x + w / 2, cy + 50, (el.pins || {})[p2], ctx, el.id + '|pin:' + p2, 'middle', { valueY: cy + 63, wrap: 'down' });
        replMark(gg, bx + bw, cy - 16, el);
      },
    };
  }

  // Doboz-definíció: beépített utasítás vagy blokkhívás (a hívott blokk interfészéből)
  function boxDef(el, ctx) {
    if (el.k === 'CALL') return ctx && ctx.callDef ? ctx.callDef(el) : { title: el.block || '?', sub: '', flowIn: 'EN', flowOut: 'ENO', in: [], out: [], isCall: true };
    return T.boxDefOf(el);
  }
  function boxGeometry(el, ctx) {
    const b = boxDef(el, ctx);
    const left = [{ flow: true, n: b.flowIn }].concat(b.in.map((p) => ({ n: p.n, pin: p })));
    const right = [{ flow: true, n: b.flowOut }].concat(b.out.map((p) => ({ n: p.n, pin: p })));
    const rows = Math.max(left.length, right.length);
    const titleW = Math.max(textW(b.title, 8) + 30, textW(dtLabel(el, b), 6) + 24, el.k === 'CALCULATE' ? textW(calcText(el), 6) + 76 : 0);
    // egymás melletti hosszú lábnevek (blokkhívás): a be- és a kimenet neve ne érjen össze
    const pairW = b.isCall ? Math.max(0, ...(b.in || []).map((p, i) => ((b.out || [])[i] ? textW(p.n, 6) + textW(b.out[i].n, 6) + 24 : 0))) : 0;
    const BW = Math.max(96, titleW, pairW);
    return { b, left, right, rows, BW };
  }

  // Egy láb felirata mellett szükséges hely: név, megfigyeléskor az érték / az 1/0 jelző is
  function pinTextW(el, n, ctx) {
    const t = (el.pins || {})[n];
    if (!t) return 40;
    const d = opDisplay(t, ctx), v = ctx.monitor && d.o && d.o.kind === 'mem' ? (d.o.type === T.T.BOOL ? 24 : 62) : 0;
    return Math.max(nameW(d.l2) + v, textW(d.l1, 5.8)) + 14;
  }
  // Bool bemenet, amely elé logika köthető (nem az áramút-bemenet)
  function isLogicPin(p) { return p && !p.flow && p.pin && p.pin.t === 'Bool'; }
  // Lábak függőleges helye: a logikát hordozó sorok magasabbak
  function pinRowOffsets(rows, extentOf) {
    const offs = [0];
    let prevBelow = 13;
    for (let i = 1; i < rows.length; i++) {
      const ex = extentOf(rows[i]);
      offs.push(offs[i - 1] + Math.max(26, prevBelow + (ex ? ex.above : 13)));
      prevBelow = ex ? ex.below : 13;
    }
    return { offs, lastBelow: prevBelow };
  }
  // Doboz-láb ejtési helye (ide húzott érintkezővel a láb elé logika kerül)
  function pinDropSlot(g, el, p, x, py) {
    S('rect', { x, y: py - 10, width: 16, height: 20, rx: 4, class: 'slot pin-slot', 'data-pinslot': el.id + '|' + p.n }, g);
    svMark(g, x + 8, py, 'pin|' + el.id + '|' + p.n);
  }

  // TIA „Bemenet beszúrása” jel (sárga csillag a doboz utolsó bővíthető lába alatt): kattintásra új láb
  function addPinMark(g, x, y, key, title) {
    const m = S('g', { class: 'addpin', 'data-addpin': key }, g);
    S('rect', { x: x - 6, y: y - 6, width: 12, height: 12, rx: 2, class: 'addpin-hit' }, m);
    txt(m, x, y + 4, '✱', 'addpin-star');
    S('title', {}, m).textContent = title;
    return m;
  }
  const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  // A bővíthető doboz jelének helye: melyik oldalon, melyik sor után (null = nem bővíthető vagy elérte a maximumot)
  function varPinMark(el, b, left, right) {
    if (!b || b.isCall || !b.varPins || !b.varPins.seq || el.k === 'CALL') return null;
    if ((b.n || 0) >= b.varPins.max) return null;
    const side = left.some((p) => !p.flow && T.varPinIndex(el, p.n) >= 0) ? 'in' : 'out';
    const rows = side === 'in' ? left : right;
    let last = -1;
    rows.forEach((p, i) => { if (!p.flow && T.varPinIndex(el, p.n) >= 0) last = i; });
    if (last < 0) return null;
    return { side, row: last, key: el.id + '|' + (b.n || 0), title: capFirst(b.varPins.unit) + ' beszúrása (kattints; jobb klikk egy lábon: beszúrás / törlés)' };
  }

  function layoutBoxLad(el, ctx, opt) {
    const G = boxGeometry(el, ctx);
    const { b, left, right, rows, BW } = G;
    const pinL = {};
    for (const p of left) if (isLogicPin(p) && el.pinNets && el.pinNets[p.n] && el.pinNets[p.n].items.length) pinL[p.n] = layoutSeriesLad(el.pinNets[p.n], ctx);
    const lw = (n) => pinTextW(el, n, ctx);
    // a doboz fölötti / alatti nevek (operandus, példány, élbit) se lógjanak ki a doboz helyéről
    const none = { w: 0, extra: 0 }, pinOf = (q) => (el.pins || {})[q.n];
    const tb = b.top ? nameBox(pinOf(b.top), ctx) : none, bb = b.bottom && pinOf(b.bottom) ? nameBox(pinOf(b.bottom), ctx) : none;
    const side = Math.ceil((Math.max(tb.w, bb.w, b.inst && el.inst ? nameW('"' + el.inst + '"') + 14 : 0) - BW) / 2);
    // a doboz előtti hely: a lábak feliratának, ill. a láb elé kötött logika azon részének, amely nem fér el az előző elemek alatt
    const room = (opt && opt.room) || {}, texts = left.filter((p) => !p.flow && !pinL[p.n]).map((p) => lw(p.n) + 22);
    const lead = Math.max(36, side, ...texts);
    const OPL = Math.ceil(Math.max(lead, texts.length ? 108 : 0, ...Object.keys(pinL).map((n) => pinL[n].w + 36 - (room[n] || 0))) / (CELL / 2)) * (CELL / 2);
    const OPR = Math.max(24, side, ...(right.length > 1 ? [108].concat(right.filter((p) => !p.flow).map((p) => lw(p.n) + 22)) : []));
    const tail = Math.max(24, side, ...right.filter((p) => !p.flow).map((p) => lw(p.n) + 22)); // a kijelölés mezőjéhez
    const top = (b.top || b.inst ? 34 : 12) + tb.extra;
    const y0 = top;
    const ry = y0 + 24 + 14;
    const LO = pinRowOffsets(left, (p) => (pinL[p.n] ? { above: pinL[p.n].ry + 14, below: pinL[p.n].h - pinL[p.n].ry - 4 } : null));
    // az első logikás sor kerüljön a doboz előtti elemek alá (opt.clearBelow: azok mélysége a fő sor alatt)
    if (opt && opt.clearBelow) {
      let shift = 0;
      left.forEach((p, i) => {
        LO.offs[i] += shift;
        if (pinL[p.n] && !shift) {
          const need = opt.clearBelow + pinL[p.n].ry - 8;
          if (LO.offs[i] < need) { shift = need - LO.offs[i]; LO.offs[i] = need; }
        }
      });
    }
    const lastOff = Math.max(LO.offs[LO.offs.length - 1], (right.length - 1) * 26);
    const boxH = 56 + lastOff;
    const bottom = (b.bottom ? 40 : 10) + bb.extra;
    const h = Math.max(y0 + boxH + bottom + 6, ry + LO.offs[LO.offs.length - 1] + LO.lastBelow + 8);
    const w = cells(OPL + BW + OPR);
    return {
      w, h, ry,
      draw(g, x, y, pw, e) {
        const [x0, x1] = wireEnds(x, w, e);
        const gg = S('g', { class: 'elem box', 'data-id': el.id }, g);
        // a kijelölés mezője a dobozt és a feliratait fogja körül, a körülötte lévő üres helyet nem
        selBox(gg, el, x + Math.max(0, OPL - lead), y + 2, Math.min(lead, OPL) + BW + tail, h - 4, ctx);
        const bx = x + OPL, by = y + y0;
        const on = pw && pw.out;
        S('rect', { x: bx, y: by, width: BW, height: boxH, rx: 3, class: 'box-r' + (on ? ' on' : '') + (b.isCall ? ' call' : '') + (b.missing ? ' missing' : '') }, gg);
        txt(gg, bx + BW / 2, by + 15, b.title, 'box-title');
        if (b.remote) cfgIcon(gg, bx + BW - 15, by + 4, el);
        const dl = dtLabel(el, b);
        if (dl) {
          const dtg = S('g', { class: b.dtypes ? 'dt' : '', 'data-op': b.dtypes ? el.id + '|dt' : undefined }, gg);
          txt(dtg, bx + BW / 2, by + 28, dl, 'box-dt');
          if (b.dtypes) S('title', {}, dtg).textContent = 'Adattípus: ' + b.dtypes.join(' / ') + ' – kattints a váltáshoz';
        }
        if (b.inst) instText(gg, bx + BW / 2, y + 20, el.inst, el.id + '|inst', Math.max(BW + 20, nameW(el.inst) + 20));
        if (el.k === 'CALCULATE') exprText(gg, bx + BW / 2, by + 41, el);
        if (b.top) opText(gg, bx + BW / 2, y + 26 + tb.extra, pinOf(b.top), ctx, el.id + '|pin:' + b.top.n, 'middle', { wrap: 'up' });
        if (!b.isCall && !b.remote) replMark(gg, bx + BW, by, el);
        left.forEach((p, i) => {
          const py = y + ry + LO.offs[i];
          if (p.flow) {
            wire(gg, x0, py, bx, py, pw && pw.in);
            if (p.n) txt(gg, bx + 6, py + 4, p.n, 'pin-n', 'start');
          } else if (pinL[p.n]) {
            // bemenet elé kötött logika: a bal sínről indul (rövid sín-darab jelzi)
            const L = pinL[p.n];
            const ps = el.pinNets[p.n];
            const jp = ctx.power ? (ps.tap ? ctx.power.get('J|' + ps.tap.s + '|' + ps.tap.i) : 1) : 0;
            const srcOn = jp === undefined ? 0 : jp;
            // a logika a forráspontnál kezdődik (sínről: első oszlop, a fölötte lévő elem alatt;
            // megcsapolásnál a csomópont alatt), onnan vezeték megy a lábig. Ha nem fér el, a láb mellé kerül.
            const fromRail = !ps.tap || (ps.tap.s === ctx.rootId && ps.tap.i === 0);
            const j = !fromRail && ctx.jpos ? ctx.jpos.get(ps.tap.s + '|' + ps.tap.i) : null;
            const sx = fromRail ? ctx.rootX : j ? j.x : null;
            const lx = sx !== null && sx !== undefined && sx + L.w <= bx - 12 ? sx : ctx.rootX + Math.floor((bx - 12 - L.w - ctx.rootX) / CELL) * CELL;
            // a forrás (bal sín vagy a fő sor egy pontja) bekötését a hálózat végén rajzoljuk
            if (ctx.tapWires) ctx.tapWires.push({ el, pin: p.n, tap: ps.tap || null, x: lx, y: py, on: srcOn });
            L.draw(g, lx, py - L.ry, { in: srcOn, out: srcOn });
            const last = ps.items[ps.items.length - 1];
            const lp = ctx.power && last ? ctx.power.get(last.id) : null;
            wire(gg, lx + L.w, py, bx - 12, py, lp && lp.out);
            S('line', { x1: bx - 12, y1: py, x2: bx, y2: py, class: 'pin' + (lp && lp.out ? ' on' : '') }, gg);
            txt(gg, bx + 6, py + 4, p.n, 'pin-n', 'start');
          } else {
            S('line', { x1: bx - 12, y1: py, x2: bx, y2: py, class: 'pin' }, gg);
            txt(gg, bx + 6, py + 4, pinLabel(p), 'pin-n', 'start');
            opText(gg, bx - 16, py + 5, (el.pins || {})[p.n], ctx, el.id + '|pin:' + p.n, 'end', { valueY: py - 8, valueX: bx - 16, valueAnchor: 'end', pin: pinOpts(b, p) });
            if (isLogicPin(p)) pinDropSlot(gg, el, p, bx - 14, py);
          }
        });
        right.forEach((p, i) => {
          const py = y + ry + i * 26;
          if (p.flow) {
            wire(gg, bx + BW, py, x1, py, on);
            if (p.n) txt(gg, bx + BW - 6, py + 4, p.n, 'pin-n', 'end');
          } else {
            S('line', { x1: bx + BW, y1: py, x2: bx + BW + 12, y2: py, class: 'pin' }, gg);
            txt(gg, bx + BW - 6, py + 4, pinLabel(p), 'pin-n', 'end');
            if (isLabelPin(p)) labelPinText(gg, bx + BW + 16, py + 5, (el.pins || {})[p.n], el.id + '|pin:' + p.n, 'start');
            else opText(gg, bx + BW + 16, py + 5, (el.pins || {})[p.n], ctx, el.id + '|pin:' + p.n, 'start', { valueY: py - 8, valueX: bx + BW + 16, valueAnchor: 'start', pin: pinOpts(b, p) });
          }
        });
        const vm = varPinMark(el, b, left, right);
        if (vm) addPinMark(gg, vm.side === 'in' ? bx + 9 : bx + BW - 9, y + ry + (vm.side === 'in' ? LO.offs[vm.row] : vm.row * 26) + 12, vm.key, vm.title);
        if (b.bottom) memText(gg, bx + BW / 2, by + boxH + 30, pinOf(b.bottom), ctx, el.id + '|pin:' + b.bottom.n, 'down');
        // Időzítő / számláló belső értéke online módban
        if (ctx.monitor && ctx.monitor.valid && b.inst && !b.isCall && !b.remote && ctx.monitor.instOffset) {
          const ref = ctx.monitor.instOffset[el.inst ? el.inst.toLowerCase() : ''];
          if (ref !== undefined) {
            const m = ctx.monitor.mem[ref.area];
            const off = ref.off;
            const v = ((m[off] << 24) | (m[off + 1] << 16) | (m[off + 2] << 8) | m[off + 3]) | 0;
            const s = b.inst === 16 ? T.formatTime(v) : String(v);
            txt(gg, bx + BW / 2, by + boxH - 6, s, 'box-live');
          }
        }
      },
    };
  }

  function renderLad(net, ctx) {
    const root = net.root;
    ctx.rootId = root.id;
    if (ctx.monitor && ctx.monitor.valid) { ctx.power = new Map(); computePower(root, 1, ctx, ctx.power); } else ctx.power = null;
    const L = layoutSeriesLad(root, ctx);
    const W = Math.max(L.w + 40, 400), H = L.h + 20;
    const svg = S('svg', { class: 'net-svg lad', width: W * ctx.zoom, height: H * ctx.zoom, viewBox: `0 0 ${W} ${H}` });
    const g = S('g', {}, svg);
    const powered = !!(ctx.monitor && ctx.monitor.valid);
    S('line', { x1: 10, y1: 4, x2: 10, y2: H - 4, class: 'rail' + (powered ? ' on' : '') }, g);
    wire(g, 10, 10 + L.ry, 18, 10 + L.ry, powered);
    // a bal sín teljes hossza ejtési/húzási pont (= a sor eleje): leágazás a sínről bárhonnan indítható
    S('rect', { x: 3, y: 4, width: 14, height: H - 8, class: 'slot rail-slot', 'data-slot': root.id + '|0' }, g);
    const rv = S('g', { class: 'sv sv-rail', 'data-sv': 'rail' }, g);
    S('rect', { x: 7, y: 4, width: 6, height: H - 8, rx: 2, class: 'sv-r' }, rv);
    ctx.jpos = new Map(); ctx.tapWires = [];
    // a sor elején álló (akár egymásba ágyazott) párhuzamos ágak a bal sínhez kötődnek
    ctx.railX = 10; ctx.rootX = 18; ctx.rootId = root.id; ctx.atRail = new Map();
    const markRail = (ser, how) => { const f = ser.items[0]; if (f && f.t === 'P') { ctx.atRail.set(f.id, how); f.branches.forEach((b) => markRail(b, how)); } };
    markRail(root, { rail: true });
    // a doboz-bemenetek logikája is: ha párhuzamos ággal kezdődik, az ágak a sínből / a megcsapolásból indulnak
    T.walk(root, (el) => {
      for (const [, ps] of T.pinSeriesList(el)) {
        const fromRail = !ps.tap || (ps.tap.s === root.id && ps.tap.i === 0);
        markRail(ps, fromRail ? { rail: true } : { tap: true });
      }
    });
    L.draw(g, 18, 10, { in: powered ? 1 : 0, out: powered ? 1 : 0 });
    // doboz-bemenetek logikájának bekötése: a bal sínről, vagy a fő sor egy pontjáról (megcsapolás)
    for (const tw of ctx.tapWires) {
      const j = tw.tap && !(tw.tap.s === root.id && tw.tap.i === 0) ? ctx.jpos.get(tw.tap.s + '|' + tw.tap.i) : null;
      if (j) {
        wire(g, j.x, j.y, j.x, tw.y, tw.on);
        wire(g, j.x, tw.y, tw.x, tw.y, tw.on);
        S('circle', { cx: j.x, cy: j.y, r: 3, class: 'dot' }, g);
      } else {
        wire(g, 10, tw.y, tw.x, tw.y, tw.on);
        S('circle', { cx: 10, cy: tw.y, r: 3, class: 'dot' }, g);
      }
      // fogantyú: áthúzható a bal sínre vagy a fő sor egy pontjára
      S('circle', { cx: tw.x - 7, cy: tw.y, r: 5, class: 'bh', 'data-bh': 'tap|' + tw.el.id + '|' + tw.pin }, g);
    }
    ctx.jpos = null; ctx.tapWires = null; ctx.atRail = null;
    return svg;
  }

  // ------------------------------------------------------------------
  // FBD: a soros/párhuzamos fa átalakítása kapukká és dobozokká
  // ------------------------------------------------------------------
  class FbdUnsupported extends Error {}

  function buildFbd(items, src) {
    let terms = [];
    let cur = src;
    for (let i = 0; i < items.length; i++) {
      let el = items[i];
      if (el.t === 'C' && el.k === 'NOT') {
        cur = combine(cur, terms); terms = [];
        if (!cur) cur = { kind: 'const1' };
        cur = { kind: 'gate', op: 'NOT', inputs: [cur], el };
        continue;
      }
      if (el.t === 'C') { terms.push({ kind: 'term', el }); continue; }
      if (T.isInlineBox(el)) { terms.push({ kind: 'box', el, flow: null }); continue; }
      if (el.t === 'P') {
        const brOut = (b) => b.items.some((x) => { let o = false; T.walk(x, (q) => { if (T.isOutput(q)) o = true; }); return o; });
        // nyitott, kimenet nélküli leágazás FBD-ben nem ábrázolható értelmesen (még be sincs kötve) – kihagyjuk
        const use = el.branches.filter((b) => !b.open || brOut(b));
        if (use.length === 1) { items = items.slice(0, i).concat(use[0].items, items.slice(i + 1)); i--; continue; }
        if (use.length !== el.branches.length) el = Object.assign({}, el, { branches: use });
        const hasOut = el.branches.some(brOut);
        if (!hasOut) {
          terms.push({ kind: 'gate', op: '>=1', inputs: el.branches.map((b) => buildFbd(b.items, null)), el });
          continue;
        }
        if (i !== items.length - 1) throw new FbdUnsupported('Kimenetet tartalmazó ág után további elem következik.');
        const srcNode = combine(cur, terms) || { kind: 'const1' };
        return { kind: 'fan', src: srcNode, branches: el.branches.map((b) => buildFbd(b.items, { kind: 'tap' })), el };
      }
      // kimenet (tekercs vagy doboz)
      const inp = combine(cur, terms); terms = [];
      cur = { kind: el.t === 'O' ? 'coil' : 'box', el, flow: inp || { kind: 'const1' } };
    }
    if (terms.length) cur = combine(cur, terms);
    return cur;
  }
  function combine(cur, terms) {
    if (!terms.length) return cur;
    const inputs = (cur ? [cur] : []).concat(terms);
    if (inputs.length === 1) return inputs[0];
    // „Bemenet beszúrása”: az új érintkező az utolsó tag után kerül a sorba
    const lt = terms[terms.length - 1];
    return { kind: 'gate', op: '&', inputs, addAfter: lt && lt.el ? lt.el.id : null };
  }

  // FBD jelértékek (monitorozás)
  function fbdSignal(n, ctx) {
    if (!ctx.monitor || !ctx.monitor.valid) return null;
    switch (n.kind) {
      case 'const1': case 'tap': return n.sig !== undefined ? n.sig : 1;
      case 'term': {
        if (n.el.k === 'P' || n.el.k === 'N') return traceBit(ctx, n.el.id);
        const o = T.parseOperand(n.el.op, ctx.symbols);
        if (o.error) return null;
        const v = T.readOperandValue(ctx.monitor.mem, o, ctx.monitor.diBase);
        return n.el.k === 'NC' ? (v ? 0 : 1) : v;
      }
      case 'gate': {
        const vs = n.inputs.map((x) => fbdSignal(x, ctx));
        if (vs.some((v) => v === null)) return null;
        if (n.op === '&') return vs.every(Boolean) ? 1 : 0;
        if (n.op === '>=1') return vs.some(Boolean) ? 1 : 0;
        return vs[0] ? 0 : 1;
      }
      case 'box': case 'coil': return traceBit(ctx, n.el.id);
    }
    return null;
  }

  const FW = 46; // kapu szélessége
  function layoutFbd(n, ctx) {
    switch (n.kind) {
      case 'const1': return { w: 30, h: 28, oy: 14, draw(g, x, y) { txt(g, x + 10, y + 18, '1', 'op-const'); } };
      case 'tap': return { w: 24, h: 28, oy: 14, draw(g, x, y) { n.tapPos = { x, y: y + 14 }; } };
      case 'jtap': return { w: 44, h: 28, oy: 14, draw(g, x, y) { const t = txt(g, x + 40, y + 18, 'RLO ↱', 'op-const', 'end'); S('title', {}, t).textContent = 'A LAD-ban kijelölt pont jele'; } };
      case 'term': return layoutFbdTerm(n, ctx);
      case 'gate': return layoutFbdGate(n, ctx);
      case 'coil': return layoutFbdCoil(n, ctx);
      case 'box': return layoutFbdBox(n, ctx);
      case 'fan': return layoutFbdFan(n, ctx);
    }
    return { w: 10, h: 10, oy: 5, draw() {} };
  }

  function layoutFbdTerm(n, ctx) {
    const el = n.el;
    const d = opDisplay(el.op, ctx);
    const edge = el.k === 'P' || el.k === 'N';
    const lw = Math.max(70, nameW(d.l2) + 16 + (ctx.monitor ? 24 : 0), textW(d.l1, 5.8) + 16);
    if (edge) {
      const w = Math.max(lw, 70) + 50, h = 92;
      return { w, h, oy: 46, neg: false, draw(g, x, y) {
        const gg = S('g', { class: 'elem term', 'data-id': el.id }, g);
        selBox(gg, el, x - 2, y, w + 4, h, ctx);
        const bx = x + w / 2 - 17;
        S('rect', { x: bx, y: y + 30, width: 34, height: 32, rx: 2, class: 'box-r' }, gg);
        txt(gg, bx + 17, y + 51, el.k, 'box-title');
        opText(gg, bx + 17, y + 24, el.op, ctx, el.id + '|op');
        memText(gg, bx + 17, y + 84, el.mem || '', ctx, el.id + '|mem');
        S('line', { x1: bx + 34, y1: y + 46, x2: x + w, y2: y + 46, class: 'w' }, gg);
      } };
    }
    return { w: lw, h: 34, oy: 22, neg: el.k === 'NC', draw(g, x, y) {
      const gg = S('g', { class: 'elem term', 'data-id': el.id }, g);
      selBox(gg, el, x - 2, y - 2, lw + 4, 34, ctx);
      opText(gg, x + lw - 6, y + 26, el.op, ctx, el.id + '|op', 'end');
    } };
  }

  function stackInputs(inputs, ctx) {
    const Ls = inputs.map((i) => layoutFbd(i, ctx));
    const iw = Math.max(0, ...Ls.map((l) => l.w));
    let cy = 0;
    const pos = Ls.map((l) => { const p = cy; cy += l.h + 6; return p; });
    return { Ls, iw, h: cy - 6, pos };
  }

  function layoutFbdGate(n, ctx) {
    const st = stackInputs(n.inputs, ctx);
    const gx = st.iw + 18;
    const pinYs = st.Ls.map((l, i) => st.pos[i] + l.oy);
    const shift = Math.max(0, 26 - pinYs[0]);
    const gy0 = pinYs[0] + shift - 26, gy1 = pinYs[pinYs.length - 1] + shift + 14;
    const gh = Math.max(44, gy1 - gy0);
    const h = Math.max(st.h + shift, gy0 + gh) + 4;
    const oy = Math.round(gy0 + Math.max(26, gh / 2));
    const w = gx + FW + 16;
    return { w, h, oy, draw(g, x, y) {
      const sig = fbdSignal(n, ctx);
      st.Ls.forEach((L, i) => {
        const iy = y + shift + st.pos[i];
        const lx = x + st.iw - L.w;
        L.draw(g, lx, iy);
        const py = iy + L.oy;
        const isig = fbdSignal(n.inputs[i], ctx);
        wire(g, x + st.iw, py, x + gx, py, isig);
        if (L.neg) S('circle', { cx: x + gx - 4, cy: py, r: 4, class: 'neg' }, g);
      });
      const gg = S('g', { class: 'gate', 'data-id': n.el ? n.el.id : undefined }, g);
      S('rect', { x: x + gx, y: y + gy0, width: FW, height: gh, rx: 2, class: 'box-r' + (sig ? ' on' : '') }, gg);
      txt(gg, x + gx + FW / 2, y + gy0 + 16, n.op === 'NOT' ? '1' : n.op, 'box-title');
      if (n.op === 'NOT') S('circle', { cx: x + gx + FW + 4, cy: y + oy, r: 4, class: 'neg' }, gg);
      // TIA: az ÉS / VAGY doboz bővíthető (Insert input) – ÉS: új érintkező sorba, VAGY: új ág
      const gk = n.op === '&' && n.addAfter ? 'and|' + n.addAfter : n.op === '>=1' && n.el ? 'or|' + n.el.id : null;
      if (gk) addPinMark(g, x + gx + 9, y + pinYs[pinYs.length - 1] + shift + 7, gk, 'Bemenet beszúrása (' + (n.op === '&' ? 'ÉS: új érintkező sorba' : 'VAGY: új párhuzamos ág') + ')');
      wire(g, x + gx + FW + (n.op === 'NOT' ? 8 : 0), y + oy, x + w, y + oy, sig);
    } };
  }

  function layoutFbdCoil(n, ctx) {
    const el = n.el;
    const def = T.COILS[el.k] || {};
    const L = layoutFbd(n.flow, ctx);
    const label = { '=': '=', '/': '=', S: 'S', R: 'R', P: 'P=', N: 'N=', SET_BF: 'SET_BF', RESET_BF: 'RESET_BF', JMP: 'JMP', JMPN: 'JMPN', RET: 'RET', TP: 'TP', TON: 'TON', TOF: 'TOF', TONR: 'TONR', RT: 'RT', PT: 'PT' }[el.k] || '=';
    const bw = Math.max(46, textW(label, 8) + 16);
    const oyBox = 44;
    const shift = Math.max(0, oyBox - L.oy);
    const lshift = Math.max(0, L.oy - oyBox);
    const nmW = el.k === 'RET' ? 0 : def.timer || def.timerRef ? nameW(el.inst) + 12 : Math.max(nameW(opDisplay(el.op, ctx).l2) + (ctx.monitor ? 46 : 0), def.mem && el.mem ? nameW(opDisplay(el.mem, ctx).l2) : 0) + 10;
    const side = Math.max(0, (nmW - bw) / 2);
    const bx = L.w + Math.max(18, side);
    const extra = def.mem || def.count || def.timer || def.pt ? 34 : 0;
    const h = Math.max(L.h + shift, lshift + oyBox + 22 + extra) + 4;
    const w = bx + bw + Math.max(30, side);
    return { w, h, oy: lshift + oyBox, draw(g, x, y) {
      L.draw(g, x, y + shift);
      const py = y + lshift + oyBox;
      const isig = fbdSignal(n.flow, ctx);
      wire(g, x + L.w, y + shift + L.oy, x + bx - 8, y + shift + L.oy, isig);
      if (shift + L.oy !== lshift + oyBox) wire(g, x + bx - 8, y + shift + L.oy, x + bx - 8, py, isig);
      wire(g, x + bx - 8, py, x + bx, py, isig);
      if (el.k === '/') S('circle', { cx: x + bx - 4, cy: py, r: 4, class: 'neg' }, g);
      const gg = S('g', { class: 'elem coil', 'data-id': el.id }, g);
      selBox(gg, el, x + bx - 14, y + lshift + 4, bw + 28, oyBox + 20 + extra, ctx);
      S('rect', { x: x + bx, y: py - 14, width: bw, height: 30, rx: 2, class: 'box-r' + (isig ? ' on' : '') }, gg);
      if (!def.label && !def.noOp && !def.count && !def.timer && !def.timerRef && opRaw(opDisplay(el.op, ctx), ctx)) S('rect', { x: x + bx + 3, y: py - 11, width: bw - 6, height: 24, rx: 2, class: 'sym-fill' }, gg);
      txt(gg, x + bx + bw / 2, py + 5, label, 'box-title');
      if (el.k === 'RET') return;
      if (def.timer || def.timerRef) {
        instText(gg, x + bx + bw / 2, py - 24, el.inst, el.id + '|inst', bw + 40);
        if (def.timer || def.pt) opText(gg, x + bx + bw / 2, py + 40, el.pt, ctx, el.id + '|pt', 'middle', { showValue: false });
        return;
      }
      if (def.label) {
        const grp = S('g', { class: 'opnd op-const', 'data-op': el.id + '|op' }, gg);
        S('rect', { x: x + bx - 6, y: py - 40, width: bw + 12, height: 22, class: 'op-hit' }, grp);
        txt(grp, x + bx + bw / 2, py - 24, el.op || '<???>', 'op-name');
      } else opText(gg, x + bx + bw / 2, py - 20, el.op, ctx, el.id + '|op');
      if (def.mem) memText(gg, x + bx + bw / 2, py + 44, el.mem || '', ctx, el.id + '|mem');
      if (def.count) {
        const grp = S('g', { class: 'opnd op-const', 'data-op': el.id + '|n' }, gg);
        S('rect', { x: x + bx, y: py + 20, width: bw, height: 20, class: 'op-hit' }, grp);
        txt(grp, x + bx + bw / 2, py + 34, 'N = ' + (el.n || '?'), 'op-name');
      }
    } };
  }

  function layoutFbdBox(n, ctx) {
    const el = n.el;
    const G = boxGeometry(el, ctx);
    const { b, left, right, rows, BW } = G;
    const inlineCmp = b.cmp;
    const L = n.flow ? layoutFbd(n.flow, ctx) : null;
    const lw = (n) => pinTextW(el, n, ctx);
    const OPL = Math.max(104, ...(inlineCmp ? b.in : left).filter((p) => !p.flow).map((p) => lw(p.n) + 22));
    const OPR = right.length > 1 ? Math.max(104, ...right.filter((p) => !p.flow).map((p) => lw(p.n) + 22)) : 26;
    const top = b.top || b.inst ? 34 : 10;
    const ry = top + 24 + 14;
    // összehasonlító FBD-ben: IN1, IN2 bemenetként, kimenet jobbra
    const lrows = inlineCmp ? b.in.map((p) => ({ n: p.n, pin: p })) : left;
    const nrows = inlineCmp ? b.in.length : rows;
    // bemenet elé kötött logika FBD-ben: kapufa a láb előtt
    const pinF = {};
    if (!inlineCmp) for (const p of lrows) if (isLogicPin(p) && el.pinNets && el.pinNets[p.n] && el.pinNets[p.n].items.length) {
      const ps0 = el.pinNets[p.n];
      const tree = buildFbd(ps0.items, ps0.tap && ps0.tap.i > 0 ? { kind: 'jtap' } : null);
      if (tree) pinF[p.n] = { tree, L: layoutFbd(tree, ctx) };
    }
    const FO = pinRowOffsets(lrows, (p) => (pinF[p.n] ? { above: pinF[p.n].L.oy, below: pinF[p.n].L.h - pinF[p.n].L.oy } : null));
    const flog = Math.max(0, ...Object.values(pinF).map((f) => f.L.w + 30));
    const lastOffF = Math.max(FO.offs[FO.offs.length - 1], (nrows - 1) * 26, inlineCmp ? 0 : (right.length - 1) * 26);
    const boxH = 56 + lastOffF;
    const firstRowY = ry;
    const shift = L ? Math.max(0, firstRowY - L.oy) : 0;
    const lshift = L ? Math.max(0, L.oy - firstRowY) : 0;
    const lx = L ? L.w + 18 : 0;
    const bx = lx + Math.max(OPL, flog);
    const bottom = b.bottom ? 40 : 8;
    const h = Math.max(L ? L.h + shift : 0, lshift + top + boxH + bottom, lshift + ry + FO.offs[FO.offs.length - 1] + FO.lastBelow + 6) + 4;
    const w = bx + BW + OPR;
    const oy = lshift + ry;
    return { w, h, oy, draw(g, x, y) {
      const isig = L ? fbdSignal(n.flow, ctx) : null;
      if (L) L.draw(g, x, y + shift);
      const gg = S('g', { class: 'elem box', 'data-id': el.id }, g);
      selBox(gg, el, x + lx - 6, y + lshift, w - lx + 6, top + boxH + bottom, ctx);
      const X = x + bx, Y = y + lshift + top;
      const osig = fbdSignal(n, ctx);
      S('rect', { x: X, y: Y, width: BW, height: boxH, rx: 3, class: 'box-r' + (osig ? ' on' : '') }, gg);
      txt(gg, X + BW / 2, Y + 15, b.title, 'box-title');
      if (b.remote) cfgIcon(gg, X + BW - 15, Y + 4, el);
      const dl = dtLabel(el, b);
      if (dl) { const dtg = S('g', { class: b.dtypes ? 'dt' : '', 'data-op': b.dtypes ? el.id + '|dt' : undefined }, gg); txt(dtg, X + BW / 2, Y + 28, dl, 'box-dt'); }
      if (b.inst) instText(gg, X + BW / 2, y + lshift + 20, el.inst, el.id + '|inst', BW + 20);
      if (el.k === 'CALCULATE') exprText(gg, X + BW / 2, Y + 41, el);
      if (b.top) opText(gg, X + BW / 2, y + lshift + 26, (el.pins || {})[b.top.n], ctx, el.id + '|pin:' + b.top.n);
      lrows.forEach((p, i) => {
        const py = y + lshift + ry + FO.offs[i];
        if (pinF[p.n]) {
          const F = pinF[p.n];
          const fx = X - 18 - F.L.w;
          F.L.draw(g, fx, py - F.L.oy);
          const sig = fbdSignal(F.tree, ctx);
          wire(g, fx + F.L.w, py, X, py, sig);
          if (F.L.neg) S('circle', { cx: X - 4, cy: py, r: 4, class: 'neg' }, g);
          txt(gg, X + 6, py + 4, p.n, 'pin-n', 'start');
          return;
        }
        if (p.flow) {
          if (L) {
            const fy = y + shift + L.oy;
            wire(g, x + L.w, fy, x + bx - 10, fy, isig);
            if (fy !== py) wire(g, x + bx - 10, fy, x + bx - 10, py, isig);
            wire(g, x + bx - 10, py, X, py, isig);
          }
          if (p.n) txt(gg, X + 6, py + 4, p.n, 'pin-n', 'start');
        } else {
          S('line', { x1: X - 12, y1: py, x2: X, y2: py, class: 'pin' }, gg);
          txt(gg, X + 6, py + 4, pinLabel(p), 'pin-n', 'start');
          opText(gg, X - 16, py + 5, (el.pins || {})[p.n], ctx, el.id + '|pin:' + p.n, 'end', { valueY: py - 8, valueX: X - 16, valueAnchor: 'end', pin: pinOpts(b, p) });
          if (!inlineCmp && isLogicPin(p)) pinDropSlot(gg, el, p, X - 14, py);
        }
      });
      const rrows = inlineCmp ? [{ flow: true, n: '' }] : right;
      rrows.forEach((p, i) => {
        const py = y + lshift + ry + i * 26;
        if (p.flow) {
          wire(gg, X + BW, py, x + w, py, osig);
          if (p.n) txt(gg, X + BW - 6, py + 4, p.n, 'pin-n', 'end');
        } else {
          S('line', { x1: X + BW, y1: py, x2: X + BW + 12, y2: py, class: 'pin' }, gg);
          txt(gg, X + BW - 6, py + 4, pinLabel(p), 'pin-n', 'end');
          if (isLabelPin(p)) labelPinText(gg, X + BW + 16, py + 5, (el.pins || {})[p.n], el.id + '|pin:' + p.n, 'start');
          else opText(gg, X + BW + 16, py + 5, (el.pins || {})[p.n], ctx, el.id + '|pin:' + p.n, 'start', { valueY: py - 8, valueX: X + BW + 16, valueAnchor: 'start', pin: pinOpts(b, p) });
        }
      });
      const vm = !inlineCmp && varPinMark(el, b, lrows, right);
      if (vm) addPinMark(gg, vm.side === 'in' ? X + 9 : X + BW - 9, y + lshift + ry + (vm.side === 'in' ? FO.offs[vm.row] : vm.row * 26) + 12, vm.key, vm.title);
      if (b.bottom) memText(gg, X + BW / 2, Y + boxH + 30, (el.pins || {})[b.bottom.n], ctx, el.id + '|pin:' + b.bottom.n);
    } };
  }

  function layoutFbdFan(n, ctx) {
    const S1 = layoutFbd(n.src, ctx);
    const brs = n.branches.map((b) => layoutFbd(b, ctx));
    const bh = brs.reduce((a, l) => a + l.h + 10, -10);
    const shift = Math.max(0, brs[0].oy - S1.oy);
    const w = S1.w + 24 + Math.max(...brs.map((l) => l.w));
    const h = Math.max(S1.h + shift, bh) + 4;
    return { w, h, oy: S1.oy + shift, draw(g, x, y) {
      S1.draw(g, x, y + shift);
      const sig = fbdSignal(n.src, ctx);
      const fx = x + S1.w + 10;
      const sy = y + shift + S1.oy;
      wire(g, x + S1.w, sy, fx, sy, sig);
      let cy = y;
      const taps = [];
      n.branches.forEach((b, i) => {
        // a "tap" csomópontok jelértéke a forrásé
        setTapSig(b, sig);
        brs[i].draw(g, fx + 14, cy);
        taps.push(cy);
        cy += brs[i].h + 10;
      });
      const tapYs = [];
      n.branches.forEach((b) => collectTaps(b, tapYs));
      tapYs.forEach((tp) => { wire(g, fx, tp.y, tp.x + 24, tp.y, sig); });
      const ys = tapYs.map((t) => t.y).concat([sy]);
      wire(g, fx, Math.min(...ys), fx, Math.max(...ys), sig);
      S('circle', { cx: fx, cy: sy, r: 3, class: 'dot' }, g);
    } };
  }
  function setTapSig(n, sig) {
    if (!n) return;
    if (n.kind === 'tap') { n.sig = sig === null ? 0 : sig; return; }
    if (n.flow) setTapSig(n.flow, sig);
    if (n.inputs) n.inputs.forEach((i) => setTapSig(i, sig));
  }
  function collectTaps(n, out) {
    if (!n) return;
    if (n.kind === 'tap' && n.tapPos) out.push(n.tapPos);
    if (n.flow) collectTaps(n.flow, out);
    if (n.inputs) n.inputs.forEach((i) => collectTaps(i, out));
    if (n.branches) n.branches.forEach((i) => collectTaps(i, out));
  }

  function renderFbd(net, ctx) {
    let tree;
    try {
      tree = net.root.items.length ? buildFbd(net.root.items, null) : null;
    } catch (e) {
      if (!(e instanceof FbdUnsupported)) throw e;
      const svg = S('svg', { class: 'net-svg fbd', width: 520 * ctx.zoom, height: 50 * ctx.zoom, viewBox: '0 0 520 50' });
      txt(svg, 12, 30, 'Ez a hálózat FBD-ben nem ábrázolható (' + e.message + ') – válts LAD nézetre.', 'fbd-msg', 'start');
      return svg;
    }
    if (!tree) {
      const svg = S('svg', { class: 'net-svg fbd', width: 400 * ctx.zoom, height: 60 * ctx.zoom, viewBox: '0 0 400 60' });
      S('rect', { x: 14, y: 16, width: 30, height: 30, class: 'empty-slot', 'data-slot': net.root.id + '|0' }, svg);
      txt(svg, 56, 36, 'Húzz ide egy utasítást', 'fbd-msg', 'start');
      return svg;
    }
    const L = layoutFbd(tree, ctx);
    const W = Math.max(L.w + 40, 400), H = L.h + 24;
    const svg = S('svg', { class: 'net-svg fbd', width: W * ctx.zoom, height: H * ctx.zoom, viewBox: `0 0 ${W} ${H}` });
    const g = S('g', {}, svg);
    L.draw(g, 16, 12);
    // végén beszúrási hely
    S('rect', { x: 16 + L.w + 4, y: 12 + L.oy - 14, width: 18, height: 28, rx: 4, class: 'slot', 'data-slot': net.root.id + '|' + net.root.items.length }, g);
    return svg;
  }

  function renderNetwork(net, ctx) {
    return ctx.lang === 'FBD' ? renderFbd(net, ctx) : renderLad(net, ctx);
  }

  root.TPLC_RENDER = { renderNetwork, opDisplay, computePower };
})(typeof self !== 'undefined' ? self : this);
