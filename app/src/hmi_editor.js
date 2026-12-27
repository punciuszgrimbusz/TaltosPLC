/*
 * TaltosPLC Studio – HMI-tervező (WinCC-szerű képernyőszerkesztő), előnézet, hálózat és felhasználók
 * A ui.js hozza létre: TPLC_HMIED(env)
 * Licenc: MIT
 */
(function (root) {
  'use strict';
  root.TPLC_HMIED = function (env) {
    const { h, $, S, T, H, mutate, toast, modal, withSuggest, openTab, log } = env;
    // kijelölés (0.5.7): st.ids = a kijelölt objektumok, st.sel = az elsődleges (a tulajdonságok ezé); st.clip = vágólap
    const st = { sel: null, ids: [], zoom: 1, drag: null, preview: null, clip: null, dragType: null, phone: false };
    const isSel = (id) => st.ids.indexOf(id) >= 0;
    function select(ids, primary) { st.ids = ids.slice(); st.sel = primary || ids[ids.length - 1] || null; }
    // A HMI gazdája (Studio 0.5.13): a PLC webes HMI-je (S.project) vagy a PLC-hez kötött HMI-panel saját HMI-je.
    // A képernyő-azonosítók egyediek, ezért a nyitott képernyőből (fül: 'hmi:<id>') kiderül, melyikről van szó.
    const isPanel = (o) => !!o && o.type === 'hmipanel';
    function ownerOfScreen(id) {
      const p = S.project; if (!p || !id) return null;
      if (p.hmi && p.hmi.screens.some((s) => s.id === id)) return p;
      return T.panelsOf(S.sol, p.id).find((d) => d.hmi && d.hmi.screens.some((s) => s.id === id)) || null;
    }
    const owner = () => (S.active && S.active.startsWith('hmi:') ? ownerOfScreen(S.active.slice(4)) : null) || S.project;
    const hmi = () => owner().hmi;
    const screenById = (id) => hmi().screens.find((s) => s.id === id);
    const dims = () => { const [w, hh] = T.HMI_SIZES[hmi().size]; return { w, h: hh }; };
    const objById = (sc, id) => sc.objects.find((o) => o.id === id);
    const snap = (v, e) => (e && e.altKey ? Math.round(v) : Math.round(v / 8) * 8);

    // ------------------------------------------------------------ képernyők
    // own: a HMI gazdája (PLC vagy panel); alapból a nyitott képernyőé
    function addScreen(own) {
      const hm = (own || owner()).hmi;
      let sc = null;
      mutate(() => { sc = T.newHmiScreen('Képernyő_' + (hm.screens.length + 1)); hm.screens.push(sc); });
      openTab('hmi:' + sc.id);
    }
    const screenAny = (id) => { const o = ownerOfScreen(id); return o ? o.hmi.screens.find((s) => s.id === id) : null; };
    async function renameScreen(id) {
      const sc = screenAny(id); if (!sc) return;
      const inp = h('input', { value: sc.name, style: { width: '100%' } });
      const v = await modal('Képernyő átnevezése', inp, [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true });
      if (v && inp.value.trim()) mutate(() => { sc.name = inp.value.trim(); });
    }
    async function deleteScreen(id) {
      const own = ownerOfScreen(id); if (!own) return;
      const hm = own.hmi;
      if (hm.screens.length < 2) { toast('Legalább egy képernyőnek maradnia kell.'); return; }
      const sc = hm.screens.find((s) => s.id === id); if (!sc) return;
      const ok = await modal('Képernyő törlése', h('div', {}, `Törlöd a(z) „${sc.name}” képernyőt (${sc.objects.length} objektum)?`), [{ label: 'Mégse', value: false }, { label: 'Törlés', value: true, cls: 'pri danger' }], { enter: true });
      if (!ok) return;
      mutate(() => { hm.screens = hm.screens.filter((s) => s !== sc); if (isPanel(own)) T.normalizePanelHmi(own); else T.normalizeHmi(own); });
    }

    // ------------------------------------------------------------ tervező
    function sample(o) {
      switch (o.type) {
        case 'lamp': return 1;
        case 'button': return 0;
        case 'value': return 123.4;
        case 'input': return 50;
        case 'bar': { const mn = +o.min || 0, mx = o.max === '' ? 100 : +o.max; return mn + (mx - mn) * 0.6; }
        case 'slider': { const mn = +o.min || 0, mx = o.max === '' ? 100 : +o.max; return (mn + mx) / 2; }
      }
      return null;
    }
    function addObject(type, at) {
      const sc = S.active && S.active.startsWith('hmi:') ? screenById(S.active.slice(4)) : null; if (!sc) return;
      const def = H.TYPES[type]; if (!def) return;
      const { w, h: hh } = dims();
      // első szabad hely (balról jobbra, fentről lefelé), hogy az új objektum ne takarjon el semmit; behúzásnál az ejtés helye
      const free = (x, y) => sc.objects.every((q) => x + def.w + 8 <= q.x || q.x + q.w + 8 <= x || y + def.h + 8 <= q.y || q.y + q.h + 8 <= y);
      let px = 24, py = 24;
      if (at) { px = Math.max(0, Math.min(w - def.w, snap(at.x))); py = Math.max(0, Math.min(hh - def.h, snap(at.y))); }
      else search: for (let y = 24; y + def.h <= hh; y += 8) for (let x = 24; x + def.w <= w; x += 8) if (free(x, y)) { px = x; py = y; break search; }
      const o = Object.assign({ id: T.newId(), type, x: px, y: py, w: def.w, h: def.h }, JSON.parse(JSON.stringify(def.defaults)));
      if (type === 'nav') { const other = hmi().screens.find((s) => s !== sc); if (other) { o.target = other.id; o.text = other.name; } }
      mutate(() => sc.objects.push(o), { render: false });
      select([o.id]);
      env.renderEditor();
    }
    // ------------------------------------------------------------ elemkatalógus (a jobb oldali panelen, a PLC-utasítások helyén)
    const ICONS = {
      button: '<svg viewBox="0 0 32 20"><rect x="2" y="3" width="28" height="14" rx="4" fill="#2f6fde"/><rect x="9" y="9" width="14" height="2" rx="1" fill="#fff"/></svg>',
      lamp: '<svg viewBox="0 0 32 20"><circle cx="16" cy="10" r="7.5" fill="#2ecc71" stroke="#56606b"/></svg>',
      value: '<svg viewBox="0 0 32 20"><rect x="2" y="3" width="28" height="14" rx="2" fill="#fff" stroke="#8a96a3"/><text x="27" y="14" font-size="9" text-anchor="end" fill="#1d2733" font-family="sans-serif" font-weight="700">12,3</text></svg>',
      input: '<svg viewBox="0 0 32 20"><rect x="2" y="3" width="28" height="14" rx="2" fill="#fff" stroke="#2f6fde"/><rect x="23" y="6" width="1.5" height="8" fill="#2f6fde"/></svg>',
      bar: '<svg viewBox="0 0 32 20"><rect x="2" y="6" width="28" height="8" rx="2" fill="#e3e8ee" stroke="#8a96a3"/><rect x="2" y="6" width="17" height="8" rx="2" fill="#2f6fde"/></svg>',
      slider: '<svg viewBox="0 0 32 20"><rect x="3" y="9" width="26" height="2" rx="1" fill="#8a96a3"/><circle cx="18" cy="10" r="4" fill="#2f6fde"/></svg>',
      text: '<svg viewBox="0 0 32 20"><text x="16" y="15" font-size="13" text-anchor="middle" fill="currentColor" font-family="serif" font-weight="700">Aa</text></svg>',
      rect: '<svg viewBox="0 0 32 20"><rect x="3" y="3" width="26" height="14" rx="3" fill="#eef2f6" stroke="#9aa7b4" stroke-width="1.5"/></svg>',
      nav: '<svg viewBox="0 0 32 20"><rect x="2" y="3" width="28" height="14" rx="4" fill="#56606b"/><path d="M13 7l5 3-5 3z" fill="#fff"/></svg>',
    };
    const DESC = {
      button: 'Parancs a PLC-nek (M/DB Bool), visszajelzéssel', lamp: 'Bool állapot színnel, villogással', value: 'Változó értéke, mértékegységgel',
      input: 'Számérték beírása (M/DB)', bar: 'Érték sávként (szint, százalék)', slider: 'Érték állítása húzással (M/DB)',
      text: 'Felirat, cím', rect: 'Háttér, keret, csoport', nav: 'Váltás másik képernyőre',
    };
    const GROUPS = [['Kezelőelemek', ['button', 'input', 'slider', 'nav']], ['Kijelzők', ['lamp', 'value', 'bar']], ['Rajzelemek', ['text', 'rect']]];
    function renderPalette(body) {
      const onScreen = S.active && S.active.startsWith('hmi:');
      body.append(h('div', { class: 'hint', style: { padding: '8px 10px 2px' } }, onScreen ? 'Húzd az elemet a képernyőre, vagy kattints duplán rá.' : 'Nyiss meg egy HMI-képernyőt a projektnavigátorban.'));
      for (const [g, list] of GROUPS) {
        body.append(h('div', { class: 'cat' }, h('div', { class: 'ch' }, h('span', { class: 'tw' }, '▾'), g),
          list.map((k) => h('div', { class: 'ci hmi-ci', draggable: onScreen ? 'true' : 'false', 'data-hmitype': k, title: H.TYPES[k].label + ' – húzd a képernyőre, vagy dupla kattintás',
            ondragstart: (e) => { st.dragType = k; e.dataTransfer.setData('text/x-tplc-hmi', k); e.dataTransfer.effectAllowed = 'copy'; },
            ondragend: () => { st.dragType = null; const g2 = document.querySelector('.hmi-ghost'); if (g2) g2.remove(); },
            ondblclick: () => addObject(k) },
          h('span', { class: 'hmi-ic', html: ICONS[k] }), h('span', { class: 'n' }, H.TYPES[k].label), h('span', { class: 'd' }, DESC[k])))));
      }
    }
    function tagInfo(o) {
      const kind = H.TYPES[o.type] && H.TYPES[o.type].tag;
      if (!kind) return null;
      const txt = String(o.tag || '').trim();
      if (!txt) return { err: 'Nincs változó rendelve' };
      const op = T.parseOperand(txt, env.symCtx());
      if (op.error) return { err: op.error };
      if (op.kind !== 'mem') return { err: 'Állandó nem köthető' };
      if (op.dyn) return { err: 'Csak állandó indexű tömbelem köthető (pl. [3])' };
      const tn = T.TYPE_NAME[op.type];
      if (kind === 'bool' && tn !== 'Bool') return { err: 'Bool változó kell (' + tn + ')' };
      if (kind === 'num' && tn === 'Bool') return { err: 'Számot kér, nem Bool-t' };
      if (H.TYPES[o.type].writes && op.area !== T.AREA.M && op.area !== T.AREA.D) return { err: 'A HMI csak M-be vagy DB-be írhat' };
      return { ok: (op.addr || '') + ' · ' + tn };
    }

    const LOOKED = { button: 1, lamp: 1, value: 1, input: 1, bar: 1, slider: 1, nav: 1 };
    function fbInfo(o) {
      const txt = String(o.fb || '').trim();
      if (!txt) return null;
      const op = T.parseOperand(txt, env.symCtx());
      if (op.error) return { err: op.error };
      if (op.kind !== 'mem') return { err: 'Állandó nem köthető' };
      if (op.dyn) return { err: 'Csak állandó indexű tömbelem köthető (pl. [3])' };
      if (T.TYPE_NAME[op.type] !== 'Bool') return { err: 'Bool változó kell (' + T.TYPE_NAME[op.type] + ')' };
      return { ok: (op.addr || '') + ' · Bool · ez váltja az 1/0 kinézetet' };
    }
    function renderScreenEditor(ed, id) {
      const sc = screenById(id);
      if (!sc) { ed.append(h('div', { class: 'empty-ed' }, 'Ez a képernyő már nem létezik.')); return; }
      if (st.sel && !objById(sc, st.sel)) st.sel = null;
      const { w, h: hh } = dims();
      const z = st.zoom;
      const nSel = st.ids.length;
      const tb = h('div', { class: 'hmi-tb' },
        h('span', { class: 'hmi-tb-t' }, sc.name),
        h('span', { class: 'hmi-tb-h' }, nSel > 1 ? `${nSel} elem kijelölve` : 'Elemek: jobb oldalt, a „HMI-elemek” panelen'),
        h('button', { class: 'hmi-pal', title: 'Másolás (Ctrl+C)', disabled: !nSel, onclick: () => copySel(sc) }, 'Másolás'),
        h('button', { class: 'hmi-pal', title: 'Beillesztés (Ctrl+V)', disabled: !st.clip, id: 'hmi-paste', onclick: () => paste(sc) }, 'Beillesztés'),
        h('span', { class: 'grow' }),
        h('button', { class: 'hmi-pal', title: 'Kicsinyítés', onclick: () => { st.zoom = Math.max(0.3, +(z - 0.1).toFixed(1)); env.renderEditor(); } }, '−'),
        h('span', { class: 'hmi-zoom' }, Math.round(z * 100) + '%'),
        h('button', { class: 'hmi-pal', title: 'Nagyítás', onclick: () => { st.zoom = Math.min(2, +(z + 0.1).toFixed(1)); env.renderEditor(); } }, '+'),
        h('button', { class: 'hmi-pal pri', id: 'hmi-preview', title: 'A HMI futtatása a szimulátorral vagy az USB-n csatlakoztatott PLC-vel', onclick: () => openPreview(sc.id) }, '▶ Futtatás'));
      const canvas = h('div', { class: 'hmi-canvas', style: { width: w * z + 'px', height: hh * z + 'px' } });
      const wrap = h('div', { class: 'hmi-cwrap' }, canvas);
      const props = h('div', { class: 'hmi-props' });
      ed.append(h('div', { class: 'hmi-ed' }, tb, h('div', { class: 'hmi-main' }, wrap, props)));
      const view = H.createView(canvas, { size: { w, h: hh }, screens: [sc], tags: [], look: hmi().look || 'flat' }, null, { design: true, scale: z, sample });
      // kijelölés (több elem is); méretezni csak egyedül kijelölt elemet lehet
      st.ids = st.ids.filter((id) => objById(sc, id));
      if (st.sel && !isSel(st.sel)) st.ids.push(st.sel);
      for (const id of st.ids) {
        const o = objById(sc, id);
        const ov = h('div', { class: 'hmi-selbox' + (id === st.sel ? '' : ' sec'), 'data-selof': id, style: { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' } },
          st.ids.length === 1 ? h('div', { class: 'hmi-h', title: 'Átméretezés' }) : null);
        view.stage.append(ov);
      }
      // behúzás az elemkatalógusból
      const toStage = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z }; };
      canvas.addEventListener('dragover', (e) => {
        if (!st.dragType && !Array.from(e.dataTransfer.types || []).includes('text/x-tplc-hmi')) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
        const def = H.TYPES[st.dragType]; if (!def) return;
        const p = toStage(e);
        let g = view.stage.querySelector('.hmi-ghost');
        if (!g) { g = h('div', { class: 'hmi-ghost' }); view.stage.append(g); }
        Object.assign(g.style, { left: snap(p.x - def.w / 2) + 'px', top: snap(p.y - def.h / 2) + 'px', width: def.w + 'px', height: def.h + 'px' });
      });
      canvas.addEventListener('dragleave', (e) => { if (!canvas.contains(e.relatedTarget)) { const g = view.stage.querySelector('.hmi-ghost'); if (g) g.remove(); } });
      canvas.addEventListener('drop', (e) => {
        const k = e.dataTransfer.getData('text/x-tplc-hmi') || st.dragType;
        if (!H.TYPES[k]) return;
        e.preventDefault();
        const def = H.TYPES[k], p = toStage(e);
        st.dragType = null;
        addObject(k, { x: p.x - def.w / 2, y: p.y - def.h / 2 });
      });
      for (const o of sc.objects) {
        const ti = tagInfo(o), fi = o.type === 'button' ? fbInfo(o) : null;
        const err = (ti && ti.err) || (fi && fi.err && 'Visszajelzés: ' + fi.err);
        if (err) { const e = view.elementOf(o.id); if (e) { e.classList.add('hmi-err'); e.title = err; } }
      }
      view.stage.addEventListener('pointerdown', (e) => onDown(e, sc, view));
      props.append(st.ids.length > 1 ? multiProps(sc) : st.sel ? objectProps(sc, objById(sc, st.sel)) : screenProps(sc));
    }
    function onDown(e, sc, view) {
      if (e.button !== 0) return;
      const handle = e.target.closest('.hmi-h');
      const oe = e.target.closest('[data-oid]');
      const id = handle ? st.sel : oe ? oe.dataset.oid : null;
      const z = st.zoom;
      const { w, h: hh } = dims();
      const add = e.ctrlKey || e.metaKey || e.shiftKey;
      if (!id) { startLasso(e, sc, view, add); return; }
      e.preventDefault();
      if (add && !handle) {   // Ctrl/Shift + kattintás: hozzáadás a kijelöléshez / elvétel belőle
        if (isSel(id)) select(st.ids.filter((x) => x !== id)); else select(st.ids.concat([id]), id);
        env.renderEditor(); return;
      }
      if (!isSel(id)) { select([id]); env.renderEditor(); }
      else if (st.sel !== id) { st.sel = id; }
      const group = handle ? [id] : st.ids.slice();
      const o0 = new Map(group.map((gid) => { const o = objById(sc, gid); return [gid, { x: o.x, y: o.y, w: o.w, h: o.h }]; }));
      const d = { mode: handle ? 'size' : 'move', sx: e.clientX, sy: e.clientY, cur: null };
      // a csoport közös határai (ne lógjon ki egyik elem sem)
      const bx0 = Math.min(...[...o0.values()].map((r) => r.x)), by0 = Math.min(...[...o0.values()].map((r) => r.y));
      const bx1 = Math.max(...[...o0.values()].map((r) => r.x + r.w)), by1 = Math.max(...[...o0.values()].map((r) => r.y + r.h));
      const move = (ev) => {
        const dx = (ev.clientX - d.sx) / z, dy = (ev.clientY - d.sy) / z;
        if (!d.cur && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        const cur = new Map();
        if (d.mode === 'move') {
          const p = o0.get(id);
          let ddx = snap(p.x + dx, ev) - p.x, ddy = snap(p.y + dy, ev) - p.y;
          ddx = Math.max(-bx0, Math.min(w - bx1, ddx)); ddy = Math.max(-by0, Math.min(hh - by1, ddy));
          for (const [gid, r] of o0) cur.set(gid, Object.assign({}, r, { x: r.x + ddx, y: r.y + ddy }));
        } else {
          const r = Object.assign({}, o0.get(id));
          r.w = Math.max(16, Math.min(w - r.x, snap(r.w + dx, ev))); r.h = Math.max(16, Math.min(hh - r.y, snap(r.h + dy, ev)));
          cur.set(id, r);
        }
        d.cur = cur;
        for (const [gid, r] of cur) {
          const el = document.querySelector(`.hmi-canvas [data-oid="${gid}"]`), sb = document.querySelector(`.hmi-canvas [data-selof="${gid}"]`);
          for (const x of [el, sb]) if (x) Object.assign(x.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
        }
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        if (d.cur) { const cur = d.cur; mutate(() => { for (const [gid, r] of cur) { const oo = objById(sc, gid); if (oo) Object.assign(oo, r); } }, { render: false }); env.renderEditor(); }
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }
    // lasszó: üres helyről húzott téglalap jelöli ki a teljesen benne lévő elemeket (Ctrl/Shift: hozzáadás)
    function startLasso(e, sc, view, add) {
      const z = st.zoom, r0 = view.stage.getBoundingClientRect();
      const p0 = { x: (e.clientX - r0.left) / z, y: (e.clientY - r0.top) / z };
      let box = null;
      const move = (ev) => {
        const p = { x: (ev.clientX - r0.left) / z, y: (ev.clientY - r0.top) / z };
        if (!box && Math.abs(p.x - p0.x) < 4 && Math.abs(p.y - p0.y) < 4) return;
        if (!box) { box = h('div', { class: 'hmi-lasso' }); view.stage.append(box); }
        Object.assign(box.style, { left: Math.min(p.x, p0.x) + 'px', top: Math.min(p.y, p0.y) + 'px', width: Math.abs(p.x - p0.x) + 'px', height: Math.abs(p.y - p0.y) + 'px' });
        box._r = { x0: Math.min(p.x, p0.x), y0: Math.min(p.y, p0.y), x1: Math.max(p.x, p0.x), y1: Math.max(p.y, p0.y) };
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        if (!box) { if (st.ids.length && !add) { select([]); env.renderEditor(); } return; }
        const r = box._r;
        const hit = sc.objects.filter((o) => o.x >= r.x0 && o.y >= r.y0 && o.x + o.w <= r.x1 && o.y + o.h <= r.y1).map((o) => o.id);
        select(add ? Array.from(new Set(st.ids.concat(hit))) : hit);
        env.renderEditor();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }
    function field(label, input, hint) { return h('label', { class: 'hmi-f' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null); }
    function setProp(sc, id, k, v) {
      mutate(() => { const o = objById(sc, id); if (o) o[k] = v; }, { render: false });
      env.renderEditor();
    }
    function objectProps(sc, o) {
      const def = H.TYPES[o.type];
      const num = (k, min) => h('input', { type: 'number', value: o[k], min: min === undefined ? undefined : min, onchange: (e) => setProp(sc, o.id, k, e.target.value === '' ? '' : +e.target.value) });
      const numOpt = (k) => h('input', { value: o[k] === undefined ? '' : String(o[k]).replace('.', ','), placeholder: 'nincs', onchange: (e) => { const s = e.target.value.trim().replace(',', '.'); setProp(sc, o.id, k, s === '' || !isFinite(+s) ? '' : +s); } });
      const txt = (k) => h('input', { value: o[k] || '', onchange: (e) => setProp(sc, o.id, k, e.target.value) });
      const col = (k) => h('input', { type: 'color', value: o[k] || '#000000', onchange: (e) => setProp(sc, o.id, k, e.target.value) });
      const chk = (k) => h('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => setProp(sc, o.id, k, e.target.checked) });
      const sel = (k, opts) => h('select', { onchange: (e) => setProp(sc, o.id, k, e.target.value) }, Object.keys(opts).map((v) => h('option', { value: v, selected: o[k] === v }, opts[v])));
      const out = h('div', {}, h('div', { class: 'hmi-ph' }, def.label));
      if (def.tag) {
        const ti = tagInfo(o);
        const want = def.tag === 'bool' ? 'Bool' : undefined;
        const inp = withSuggest(h('input', { value: o.tag || '', id: 'hmi-tag', placeholder: def.tag === 'bool' ? '"Változó" (Bool)' : '"Változó" vagy "DB".Változó', onchange: (e) => setProp(sc, o.id, 'tag', e.target.value.trim()) }), want);
        out.append(field(def.writes ? 'Változó (írja)' : 'Változó', inp, ti ? (ti.err ? '⚠ ' + ti.err : ti.ok) : ''));
      }
      const alignSel = () => h('div', { class: 'hmi-seg', id: 'hmi-align' }, Object.keys(H.ALIGNS).map((a) => h('button', { class: 'hmi-pal' + ((o.align || 'right') === a ? ' pri' : ''), 'data-align': a, onclick: () => setProp(sc, o.id, 'align', a) }, H.ALIGNS[a])));
      switch (o.type) {
        case 'button': {
          const fbi = fbInfo(o);
          const fbIn = withSuggest(h('input', { value: o.fb || '', id: 'hmi-fb', placeholder: 'nincs – a gomb saját változója', onchange: (e) => setProp(sc, o.id, 'fb', e.target.value.trim()) }), 'Bool');
          out.append(field('Visszajelzés (Bool, olvassa)', fbIn, fbi ? (fbi.err ? '⚠ ' + fbi.err : fbi.ok) : 'Ha megadod, ez váltja a gomb 1-es / 0-s kinézetét (pl. a motor futásjelzése), nem a parancsbit.'),
            field('Felirat (0)', txt('text')), field('Felirat (1)', h('input', { value: o.onText || '', placeholder: 'mint a 0-s', onchange: (e) => setProp(sc, o.id, 'onText', e.target.value) })),
            field('Működés', sel('mode', H.MODES)), field('Szín (0)', col('color')), field('Szín (1)', col('onColor')));
          break;
        }
        case 'lamp': out.append(field('Felirat', txt('text')), field('Szín, ha 1', col('on')), field('Szín, ha 0', col('off')), field('Alak', sel('shape', { circle: 'Kör', rect: 'Téglalap' })),
          field('Villogás, ha 1', h('select', { id: 'hmi-blink', onchange: (e) => setProp(sc, o.id, 'blink', e.target.value) }, Object.keys(H.BLINKS).map((v) => h('option', { value: v, selected: String(o.blink || '') === v }, H.BLINKS[v]))),
            'A böngésző villogtatja, ezért WiFin is egyenletes. Villogó riasztáshoz ez a jó: a PLC csak 1-be teszi a bitet.')); break;
        case 'value': out.append(field('Címke', txt('label')), field('Mértékegység', txt('unit')), field('Igazítás', alignSel()), field('Tizedesjegyek', numOpt('dec')), field('Betűméret', num('size', 8)), field('Szöveg, ha Bool = 1', txt('onText')), field('Szöveg, ha Bool = 0', txt('offText'))); break;
        case 'input': out.append(field('Címke', txt('label')), field('Mértékegység', txt('unit')), field('Igazítás', alignSel()), field('Tizedesjegyek', numOpt('dec')), field('Legkisebb érték', numOpt('min')), field('Legnagyobb érték', numOpt('max'))); break;
        case 'bar': out.append(field('Minimum', numOpt('min')), field('Maximum', numOpt('max')), field('Szín', col('color')), field('Függőleges', chk('vertical')), field('Érték kiírása', chk('showValue')), field('Mértékegység', txt('unit')), field('Tizedesjegyek', numOpt('dec'))); break;
        case 'slider': out.append(field('Minimum', numOpt('min')), field('Maximum', numOpt('max')), field('Lépésköz', numOpt('step'))); break;
        case 'text': out.append(field('Szöveg', h('textarea', { rows: 2, onchange: (e) => setProp(sc, o.id, 'text', e.target.value) }, o.text || '')), field('Betűméret', num('size', 8)), field('Szín', col('color')), field('Félkövér', chk('bold')), field('Igazítás', sel('align', { left: 'Balra', center: 'Középre', right: 'Jobbra' }))); break;
        case 'rect': out.append(field('Kitöltés', col('fill')), field('Keret', col('stroke')), field('Lekerekítés', num('radius', 0))); break;
        case 'nav': {
          const opts = {}; for (const s of hmi().screens) opts[s.id] = s.name;
          out.append(field('Felirat', txt('text')), field('Célképernyő', sel('target', opts)), field('Szín', col('color')));
          break;
        }
      }
      if (LOOKED[o.type]) {
        const lk = { '': `A HMI alapja (${H.LOOKS[hmi().look || 'flat']})` };
        Object.assign(lk, H.LOOKS);
        out.append(field('Kinézet', h('select', { id: 'hmi-look-obj', onchange: (e) => setProp(sc, o.id, 'look', e.target.value) }, Object.keys(lk).map((v) => h('option', { value: v, selected: (o.look || '') === v }, lk[v])))));
      }
      out.append(h('div', { class: 'hmi-grid4' }, field('X', num('x', 0)), field('Y', num('y', 0)), field('Szélesség', num('w', 16)), field('Magasság', num('h', 16))));
      out.append(h('div', { class: 'hmi-btns' },
        h('button', { class: 'btn', title: 'Ctrl+D (Ctrl+C, Ctrl+V)', onclick: () => duplicate(sc) }, 'Másolat'),
        h('button', { class: 'btn', title: 'Előrébb hozás', onclick: () => reorder(sc, 1) }, 'Előre'),
        h('button', { class: 'btn', title: 'Hátrébb küldés', onclick: () => reorder(sc, -1) }, 'Hátra'),
        h('button', { class: 'btn danger', title: 'Del', onclick: () => removeSel(sc) }, 'Törlés')));
      if (def.writes) out.append(h('p', { class: 'hint' }, 'A HMI csak M-memóriába vagy adatblokk-változóba írhat. A kimenetet a program kapcsolja ennek alapján – így a programban látszik, mit kezel a HMI.'));
      return out;
    }
    function screenProps(sc) {
      const out = h('div', {}, h('div', { class: 'hmi-ph' }, 'Képernyő'));
      out.append(field('Név', h('input', { value: sc.name, onchange: (e) => mutate(() => { sc.name = e.target.value.trim() || sc.name; }) })));
      out.append(field('Háttérszín', h('input', { type: 'color', value: sc.bg || '#f4f6f8', onchange: (e) => { mutate(() => { sc.bg = e.target.value; }, { render: false }); env.renderEditor(); } })));
      out.append(field('Kezdőképernyő', h('input', { type: 'checkbox', checked: hmi().start === sc.id, onchange: (e) => { if (e.target.checked) mutate(() => { hmi().start = sc.id; }); } })));
      out.append(h('div', { class: 'hmi-ph' }, 'HMI (minden képernyőre)'));
      out.append(field('Kinézet', h('select', { id: 'hmi-look', onchange: (e) => { mutate(() => { hmi().look = e.target.value; }, { render: false }); env.renderEditor(); } }, Object.keys(H.LOOKS).map((k) => h('option', { value: k, selected: (hmi().look || 'flat') === k }, H.LOOKS[k]))), 'Minden elemre; elemenként felülírható.'));
      const pnl = isPanel(owner()) ? owner() : null;
      if (pnl) {
        out.append(field('Képernyőméret', h('span', { id: 'hmi-size-fixed' }, `${hmi().size.replace('x', '×')} (${(T.PANEL_MODELS[pnl.model] || {}).name || 'panel'} kijelzője)`)));
        out.append(h('p', { class: 'hint' }, 'Elemet a jobb oldali „HMI-elemek” panelről húzhatsz a képernyőre (vagy dupla kattintás). Ctrl+C / Ctrl+V, Ctrl+D, Del, nyilak – mint a webes HMI-nél.'));
        out.append(h('p', { class: 'hint' }, `Ez a(z) ${pnl.name} HMI-panel saját HMI-je, a webes HMI-től független. A képernyőket a panel tárolja és rajzolja; a PLC-vel csak a változók értéke és a diagnosztika megy. Letöltés: a panel tulajdonságainál „Letöltés a panelre (USB)”. Ha más PLC-változót kötsz be, a PLC-t is töltsd le (a PLC ellenőrzi a panel változótábláját).`));
        return out;
      }
      out.append(field('Telefonon automatikus átrendezés', h('input', { type: 'checkbox', id: 'hmi-reflow', checked: hmi().reflow !== false, onchange: (e) => { mutate(() => { if (e.target.checked) delete hmi().reflow; else hmi().reflow = false; }, { render: false }); env.renderEditor(); } }),
        'Keskeny (álló telefon) képernyőn a kép kicsinyítése helyett az elemek olvasható méretben, sorokba rendeződnek, görgethetően. A keret (téglalap) a benne lévő elemekkel együtt mozog.'));
      out.append(field('Képernyőméret', h('select', { id: 'hmi-size', onchange: (e) => { mutate(() => { hmi().size = e.target.value; }, { render: false }); env.renderEditor(); } }, Object.keys(H.SIZES).map((k) => h('option', { value: k, selected: hmi().size === k }, H.SIZES[k])))));
      out.append(h('p', { class: 'hint' }, 'Elemet a jobb oldali „HMI-elemek” panelről húzhatsz a képernyőre (vagy dupla kattintás). Húzással mozgatod (8 px-es rácsra, Alt-tal szabadon), a jobb alsó saroknál méretezed. Több elem: Ctrl/Shift + kattintás vagy keretezés üres helyről. Ctrl+C / Ctrl+X / Ctrl+V: másolás, kivágás, beillesztés (másik képernyőre is), Ctrl+D: másolat, Del: törlés, nyilak: finom mozgatás.'));
      out.append(h('p', { class: 'hint' }, 'A HMI a PLC-vel együtt töltődik le (USB). A PLC weboldalként szolgálja ki a WiFi-hálózaton – a WiFit és a felhasználókat online, a PLC → Hálózati és biztonsági beállítások menüben állítod be.'));
      return out;
    }
    function multiProps(sc) {
      const out = h('div', {}, h('div', { class: 'hmi-ph' }, `${st.ids.length} elem kijelölve`));
      const lk = { '': 'A HMI alapja' }; Object.assign(lk, H.LOOKS);
      out.append(field('Kinézet (mind)', h('select', { onchange: (e) => { const v = e.target.value; mutate(() => { for (const id of st.ids) { const o = objById(sc, id); if (o && LOOKED[o.type]) o.look = v; } }, { render: false }); env.renderEditor(); } },
        [h('option', { value: '', disabled: true, selected: true }, '– válassz –')].concat(Object.keys(lk).map((v) => h('option', { value: v }, lk[v]))))));
      out.append(h('div', { class: 'hmi-btns' },
        h('button', { class: 'btn', title: 'Ctrl+C', onclick: () => copySel(sc) }, 'Másolás'),
        h('button', { class: 'btn', title: 'Ctrl+D', onclick: () => duplicate(sc) }, 'Másolat'),
        h('button', { class: 'btn danger', title: 'Del', onclick: () => removeSel(sc) }, 'Törlés')));
      out.append(h('p', { class: 'hint' }, 'Húzással együtt mozognak. Ctrl/Shift + kattintás: elem hozzáadása vagy elvétele.'));
      return out;
    }
    const selObjs = (sc) => sc.objects.filter((o) => isSel(o.id));   // a képernyő sorrendjében (takarás marad)
    function copySel(sc) {
      const list = selObjs(sc); if (!list.length) return false;
      st.clip = { from: sc.id, objs: JSON.parse(JSON.stringify(list)), n: 0 };
      toast(`${list.length} elem a vágólapon – Ctrl+V-vel beilleszthető (másik képernyőre is).`, 'ok', 2500);
      env.renderEditor();
      return true;
    }
    function insertCopies(sc, src, off) {
      const { w, h: hh } = dims();
      const x0 = Math.min(...src.map((o) => o.x)), y0 = Math.min(...src.map((o) => o.y));
      const x1 = Math.max(...src.map((o) => o.x + o.w)), y1 = Math.max(...src.map((o) => o.y + o.h));
      const dx = Math.max(-x0, Math.min(w - x1, off)), dy = Math.max(-y0, Math.min(hh - y1, off));
      const copies = src.map((o) => Object.assign(JSON.parse(JSON.stringify(o)), { id: T.newId(), x: o.x + dx, y: o.y + dy }));
      if (sc.id !== (st.clip && st.clip.from)) for (const c of copies) if (c.type === 'nav' && c.target && !screenById(c.target)) c.target = '';
      mutate(() => { sc.objects.push(...copies); }, { render: false });
      select(copies.map((c) => c.id));
      env.renderEditor();
    }
    function paste(sc) {
      if (!st.clip || !st.clip.objs.length) return false;
      // ugyanarra a képernyőre eltolva (minden újabb beillesztés tovább tolva), másik képernyőre ugyanoda
      const same = st.clip.from === sc.id;
      if (same) st.clip.n++;
      insertCopies(sc, st.clip.objs, same ? 16 * st.clip.n : 0);
      return true;
    }
    function duplicate(sc) {
      const list = selObjs(sc); if (!list.length) return;
      insertCopies(sc, list, 16);
    }
    function reorder(sc, d) {
      const i = sc.objects.findIndex((o) => o.id === st.sel); const j = i + d;
      if (i < 0 || j < 0 || j >= sc.objects.length) return;
      mutate(() => { const [x] = sc.objects.splice(i, 1); sc.objects.splice(j, 0, x); }, { render: false });
      env.renderEditor();
    }
    function removeSel(sc) {
      if (!st.ids.length) return;
      const ids = new Set(st.ids); select([]);
      mutate(() => { sc.objects = sc.objects.filter((o) => !ids.has(o.id)); }, { render: false });
      env.renderEditor();
    }
    function onKey(e) {
      if (!S.active || !S.active.startsWith('hmi:')) return false;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return false;
      const sc = screenById(S.active.slice(4)); if (!sc) return false;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'Delete' && st.ids.length) { e.preventDefault(); removeSel(sc); return true; }
      if (ctrl && k === 'd' && st.ids.length) { e.preventDefault(); duplicate(sc); return true; }
      if (ctrl && k === 'c' && st.ids.length) { e.preventDefault(); copySel(sc); return true; }
      if (ctrl && k === 'x' && st.ids.length) { e.preventDefault(); copySel(sc); st.clip.n = -1; removeSel(sc); return true; }
      if (ctrl && k === 'v' && st.clip) { e.preventDefault(); paste(sc); return true; }
      if (ctrl && k === 'a') { e.preventDefault(); select(sc.objects.map((o) => o.id)); env.renderEditor(); return true; }
      if (e.key === 'Escape' && st.ids.length) { select([]); env.renderEditor(); return true; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && st.sel) {
        e.preventDefault();
        const step = e.shiftKey ? 8 : 1, [dx, dy] = arrows[e.key];
        const { w, h: hh } = dims();
        mutate(() => { for (const o of selObjs(sc)) { o.x = Math.max(0, Math.min(w - o.w, o.x + dx * step)); o.y = Math.max(0, Math.min(hh - o.h, o.y + dy * step)); } }, { render: false });
        env.renderEditor();
        return true;
      }
      return false;
    }

    // ------------------------------------------------------------ előnézet (futtatás a szimulátorral / USB-s PLC-vel)
    // own: a PLC (webes HMI) vagy egy panel – a panel HMI-je a PLC változóival fordul
    function compiled(own) {
      own = own || owner();
      return isPanel(own) ? T.compileHmi(T.panelHmiProject(S.project, own), S.compiled) : T.compileHmi(S.project, S.compiled);
    }
    function simBackend(hc) {
      return {
        canWrite: true,
        async read(idx) {
          const vm = S.sim.vm; if (!vm) throw new Error('A szimulátorban nincs program – előbb Letöltés.');
          return idx.map((i) => T.hmiRead(vm, hc.tags[i]));
        },
        async write(i, bytes) {
          if (S.sim.vm) T.hmiWrite(S.sim.vm, hc.tags[i], bytes);
        },
      };
    }
    function usbBackend(hc) {
      return {
        canWrite: true,
        async read(idx) {
          if (!S.link) throw new Error('Nincs USB-kapcsolat');
          const res = await S.link.read(idx.map((i) => ({ area: hc.tags[i].area, off: hc.tags[i].offset, len: hc.tags[i].size })));
          return idx.map((i, k) => { const t = hc.tags[i]; return t.bit !== null ? Uint8Array.of((res[k][0] >> t.bit) & 1) : res[k]; });
        },
        async write(i, bytes) {
          const t = hc.tags[i];
          if (!S.link || !t.w) return;
          if (t.bit !== null) await S.link.writeBit(t.area, t.offset, t.bit, bytes[0]); else await S.link.write(t.area, t.offset, bytes);
        },
      };
    }
    function openPreview(screenId, own) {
      closePreview();
      own = (screenId && ownerOfScreen(screenId)) || own || owner();
      const hc = compiled(own);
      if (!hc.ok) { toast(`A HMI-ben ${hc.errors.length} hiba van – lásd az Info fület.`, 'err'); S.insp = 'info'; env.renderInsp(); return; }
      if (S.target === 'sim' && !S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba (Letöltés).', 'err'); return; }
      if (S.target === 'plc' && !S.link) { toast('Nincs USB-kapcsolat a PLC-vel.', 'err'); return; }
      const be = S.target === 'sim' ? simBackend(hc) : usbBackend(hc);
      const status = h('span', { class: 'hmi-pv-st' });
      const body = h('div', { class: 'hmi-pv-body' });
      const scrName = h('span', {});
      // telefon-nézet (0.5.7): az előnézet egy álló telefon méretére szűkül – így kipróbálható az automatikus átrendezés
      const phoneBtn = h('button', { class: 'hmi-pv-x' + (st.phone ? ' on' : ''), id: 'hmi-pv-phone', title: 'Kipróbálás álló telefon méretén (390×780)', onclick: () => { st.phone = !st.phone; body.classList.toggle('phone', st.phone); phoneBtn.classList.toggle('on', st.phone); if (st.preview) st.preview.view.fit(); } }, '📱 Telefon');
      body.classList.toggle('phone', st.phone);
      const box = h('div', { class: 'hmi-pv', id: 'hmi-pv' },
        h('div', { class: 'hmi-pv-h' }, h('b', {}, isPanel(own) ? 'Panel-futtatás · ' + own.name : 'HMI-futtatás'), scrName, h('span', { class: 'hmi-pv-tgt' }, S.target === 'sim' ? 'szimulátor' : 'PLC (USB)'), status, h('span', { class: 'grow' }),
          phoneBtn, h('button', { class: 'hmi-pv-x', onclick: closePreview }, 'Bezárás (Esc)')), body);
      document.body.append(box);
      const view = H.createView(body, hc.model, be, {
        fit: true, interval: S.target === 'sim' ? 150 : 200, screen: screenId,
        onScreen: (id, sc) => { scrName.textContent = '· ' + sc.name; },
        onStatus: (ok, msg) => { status.textContent = ok ? '' : '⚠ ' + msg; },
      });
      const esc = (e) => { if (e.key === 'Escape') closePreview(); };
      document.addEventListener('keydown', esc);
      st.preview = { box, view, esc };
    }
    function closePreview() {
      if (!st.preview) return;
      st.preview.view.destroy(); st.preview.box.remove(); document.removeEventListener('keydown', st.preview.esc);
      st.preview = null;
    }

    // ------------------------------------------------------------ letöltés a PLC-re (USB)
    function b64(s) { const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
    async function pageGz() {
      if (root.TPLC_HMI_PAGE_GZ) return b64(root.TPLC_HMI_PAGE_GZ);
      // fejlesztői változat (app/index.html): az oldal összeállítása és tömörítése a böngészőben
      const [html, js] = await Promise.all([fetch('src/hmi_runtime.html').then((r) => r.text()), fetch('src/hmi.js').then((r) => r.text())]);
      const page = html.replace('/*HMI_JS*/', () => js.replace(/<\/script/gi, '<\\/script'));
      const cs = new CompressionStream('gzip');
      const out = new Response(new Blob([page]).stream().pipeThrough(cs));
      return new Uint8Array(await out.arrayBuffer());
    }
    // a program letöltése után: van HMI → feltöltés; nincs → a régi HMI törlése a PLC-ről
    async function downloadHmi(link, onText) {
      const hc = compiled(S.project);   // a webes HMI (a panelek HMI-je a panelre töltődik)
      if (!hc.hasContent) {
        for (const id of [T.HMI_FILE.TAGS, T.HMI_FILE.JSON]) await link.deleteFile(id);
        return { skipped: true };
      }
      if (!hc.ok) throw new Error(`A HMI-ben ${hc.errors.length} hiba van – javítsd, vagy töröld az objektumokat.`);
      if (onText) onText('HMI-oldal…');
      await link.uploadFile(T.HMI_FILE.PAGE, await pageGz());
      if (onText) onText('HMI-képernyők…');
      await link.uploadFile(T.HMI_FILE.JSON, new TextEncoder().encode(hc.json));
      await link.uploadFile(T.HMI_FILE.TAGS, hc.tagsBin);
      return { tags: hc.tags.length, screens: hc.model.screens.length, bytes: hc.json.length };
    }

    // ------------------------------------------------------------ hálózat és felhasználók (csak USB-n)
    const ROLES = { 1: 'Megfigyelő (csak néz)', 2: 'Kezelő (kezelhet)', 3: 'Mérnök' };
    // ---------- Hálózati és biztonsági beállítások – online felület (USB-n, vagy hálózaton megbízható gépről) ----------
    // Élő állapot (1,5 s-onként), módválasztás (Ki / Meglévő hálózat / Saját hálózat / Mindkettő),
    // közeli hálózatok keresése, a HMI-felhasználók kezelése.
    const bars = (rssi) => { const n = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -78 ? 2 : 1; return h('span', { class: 'wf-bars', title: rssi + ' dBm' }, [1, 2, 3, 4].map((i) => h('i', { class: i <= n ? 'on' : '' }))); };
    // A védelem megváltozott a PLC-n: az állapotsor kövesse, és ha hálózaton kapcsoltuk vissza a teljes védelmet, a jelszó nélküli
    // munkamenet megszűnt – bontunk, különben a háttérben futó újrabelépések hibás próbának számítanának (5 után 60 s zár).
    async function openChanged(was, now) {
      const l = S.link;
      if (!l || was === now) return;
      if (l.hello) l.hello.open = now;
      if (l.ni) l.ni.open = now;
      env.renderStatus();
      if (!now && l.kind === 'net') { await env.disconnect(); log('info', 'A teljes védelem visszakapcsolva – hálózaton mostantól újra jelszóval kapcsolódj.'); }
    }
    // Kísérleti mód (0.29.0, a felhasználó kérésére, 2026-12-27: „hogy a jelszavak minél kevesebbet hátráltassanak”): a 0.7.0-s
    // „védelem nélküli” szint egy gombbal. A WiFi, a jelszavak és a felhasználók a PLC-n maradnak, visszakapcsoláskor újra élnek.
    async function trialDialog() {
      if (!S.link) { toast('Előbb kapcsolódj a PLC-hez.', 'err'); return; }
      if (S.plc && T.versionLess(S.plc.firmware, '0.7.0')) { toast(`A kísérleti módhoz 0.7.0-s vagy újabb firmware kell (most: ${S.plc.firmware}).`, 'err', 7000); return; }
      const viaNet = S.link.kind === 'net', link = S.link;
      if (viaNet && !S.link.trusted && !(S.link.hello && S.link.hello.open)) { netDialog('sec'); return; }   // a párosítás lépéseit mutatja
      let ni;
      try { ni = await link.netInfo(); } catch (e) { toast('Nem sikerült lekérdezni: ' + e.message, 'err'); return; }
      const on = !ni.open, name = S.project.device.name;
      if (on && !ni.wifi && !(ni.eth && ni.eth.code !== 255 && ni.eth.code)) { toast('Ezen a PLC-n ki van kapcsolva a hálózat – előbb állítsd be a WiFit (Hálózati és biztonsági beállítások).', 'err', 7000); return; }
      const body = on ? h('div', { id: 'trial-dlg' },
        h('p', { style: { marginTop: 0 } }, 'Bekapcsolva ', h('b', {}, 'nem kell jelszó'), ' ehhez a PLC-hez: sem a webes HMI-hez, sem a Studio hálózati kapcsolatához, sem a hálózati firmware-frissítéshez. A beállított WiFi, a jelszavak és a felhasználók megmaradnak, és kikapcsolás után újra érvényesek.'),
        h('div', { class: 'cat-warn' }, 'Közben a hálózaton BÁRKI programot tölthet le, RUN/STOP-ot válthat és átállíthatja a PLC-t. Csak tesztlapon használd, ne legyen rákötve valódi gép, és a tesztek végén kapcsold ki. A PLC újraindítás után is ebben a módban marad.'),
        h('p', { class: 'hint' }, 'A webes HMI akkor lép be magától, ha a HMI-t a Studio 0.29.0-s vagy újabb változatával töltötted le a PLC-re.'))
        : h('div', { id: 'trial-dlg' }, h('p', { style: { marginTop: 0 } }, 'A kísérleti mód ', h('b', {}, 'be van kapcsolva'), ' ezen a PLC-n. Kikapcsolva visszaáll a teljes védelem: a HMI-hez és a hálózati kapcsolathoz újra a PLC-n tárolt felhasználók jelszava kell.'),
          !ni.users ? h('div', { class: 'cat-warn' }, 'Ezen a PLC-n nincs felhasználó: kikapcsolás után a webes HMI és a hálózati kapcsolat zárva lesz, amíg USB-n fel nem veszel egyet (HMI-felhasználók).') : null,
          !ni.eng ? h('div', { class: 'cat-warn' }, 'A mérnöki hozzáférés hálózaton ki van kapcsolva: kikapcsolás után a Studio csak USB-n éri el ezt a PLC-t.') : null,
          viaNet ? h('p', {}, 'Ez a hálózati kapcsolat megszakad, utána jelszóval kapcsolódhatsz újra.') : null);
      if (!await modal('Kísérleti mód – ' + name, body, [{ label: 'Mégse', value: false }, { label: on ? 'Kísérleti mód bekapcsolása' : 'Vissza a teljes védelemre', value: true, cls: 'pri' }], { width: '600px' })) return;
      if (S.link !== link) { toast('A kapcsolat közben megszakadt – kapcsolódj újra.', 'err'); return; }
      try {
        await link.netSet(T.encodeNetCfg({ wifi: ni.wifi, apFallback: ni.apFallback, apAlways: ni.apAlways, eng: ni.eng, open: on, ssid: ni.ssid, pass: '', host: ni.host, apPass: '', keepPass: ni.hasPass, keepApPass: ni.hasApPass }));
        log(on ? 'warn' : 'ok', on ? `Kísérleti mód BE (${name}): a PLC a hálózaton jelszó nélkül elérhető.` : `Kísérleti mód ki (${name}): teljes védelem.`);
        toast(on ? 'Kísérleti mód bekapcsolva – a hálózaton nem kell jelszó.' : 'Teljes védelem visszakapcsolva.', 'ok', 5000);
        await openChanged(ni.open, on);
      } catch (e) { toast('Nem sikerült: ' + e.message, 'err'); }
    }
    async function netDialog(tab) {
      if (!S.link) { toast('A WiFi és a felhasználók beállításához előbb kapcsolódj a PLC-hez (USB-n, vagy megbízható gépről hálózaton).', 'err', 6000); return; }
      const viaNet = S.link.kind === 'net';
      const fw070 = S.plc && !T.versionLess(S.plc.firmware, '0.7.0');   // megbízható gépek: beállítás hálózaton is
      const openMode = !!(S.link.hello && S.link.hello.open);   // védelem nélküli (oktatási) mód: hálózaton is minden állítható
      if (viaNet && !(fw070 && (S.link.trusted || openMode))) {
        // hálózaton csak USB-n párosított (megbízható) gépről – mint egy ipari CPU-nál, ahol a hozzáférési szintet helyben kell kiosztani
        await modal('Hálózaton csak megbízható gépről', h('div', {},
          h('p', { style: { marginTop: 0 } }, 'A WiFi, a felhasználók, a hálózatkeresés és a firmware-frissítés hálózaton át csak ', h('b', {}, 'megbízható gépről'), ' állítható – így egy ellopott jelszóval sem lehet kizárni téged a PLC-ből.'),
          fw070 ? h('ol', {},
            h('li', {}, 'Kapcsold a PLC-t USB-n ehhez a géphez (PLC → Online kapcsolat).'),
            h('li', {}, 'PLC → Hálózati és biztonsági beállítások (online) → ', h('b', {}, 'Megbízható gépek'), ' fül → ', h('b', {}, 'Ez a gép legyen megbízható'), '.'),
            h('li', {}, 'Utána ebből a böngészőből hálózaton is minden beállítás elérhető. Visszavonni USB-n vagy egy megbízható gépről lehet.'))
            : h('p', {}, `Ehhez a PLC-n 0.7.0-s vagy újabb firmware kell (most: ${S.plc ? S.plc.firmware : '?'}). Frissíteni hálózaton is lehet: PLC → Firmware-frissítés hálózaton; utána egyszer USB-n párosítsd a gépet.`),
          h('p', { class: 'hint' }, 'A párosítás böngészőnként (és az asztali alkalmazásban külön) érvényes: a kulcs ennek a böngészőnek a tárolójában van.')), [{ label: 'Rendben', value: true, cls: 'pri' }]);
        return;
      }
      if (S.plc && T.versionLess(S.plc.firmware, '0.3.0')) { toast(`A PLC firmware-e (${S.plc.firmware}) még nem tud hálózatot – telepítsd a 0.3.0-s vagy újabb firmware-t.`, 'err', 7000); return; }
      let ni;
      try { ni = await S.link.netInfo(); } catch (e) { toast('Nem sikerült lekérdezni: ' + e.message, 'err'); return; }
      const fw031 = ni.extended;   // keresés és „mindkettő” mód: firmware 0.3.1-től
      const fw060 = S.plc && !T.versionLess(S.plc.firmware, '0.6.0');   // mérnöki hozzáférés hálózaton (programletöltés, OTA)
      const engCb = h('input', { type: 'checkbox', id: 'net-eng', checked: !!ni.eng, disabled: !fw060 });
      let mode = T.wifiModeOf(ni);
      const hasEthPort = !!(ni.eth && ni.eth.code !== 255 && (ni.eth.code || T.ethOnDevice(S.project.device)));   // vezetékes Ethernet: a hálózati hozzáférés WiFi nélkül is él
      const ssid = h('input', { value: ni.ssid, id: 'net-ssid', maxlength: 32, placeholder: 'pl. Tanya-WiFi', autocomplete: 'off' });
      const pass = h('input', { type: 'password', id: 'net-pass', maxlength: 64, placeholder: ni.hasPass ? '(változatlan)' : 'WiFi-jelszó', autocomplete: 'new-password' });
      const host = h('input', { value: (ni.host && ni.host !== 'taltosplc') ? ni.host : (S.project.device.host || ni.host || 'taltosplc'), id: 'net-host', maxlength: 32 });
      const apPass = h('input', { type: 'password', id: 'net-appass', maxlength: 64, placeholder: ni.hasApPass ? '(változatlan)' : 'legalább 8 karakter', autocomplete: 'new-password' });
      const apNameEl = h('b', { id: 'net-apname' });
      const live = h('div', { class: 'wf-live', id: 'net-live' });
      const scanList = h('div', { class: 'wf-scan', id: 'net-scanlist' });
      let scanned = [];   // az utolsó keresés találatai (titkosítás ellenőrzéséhez)
      const modeBar = h('div', { class: 'wf-modes', id: 'net-modes' });
      const staBox = h('div', { class: 'wf-box' }), apBox = h('div', { class: 'wf-box' });
      const apNamePreview = () => { const hv = host.value.trim().toLowerCase(); return hv && hv !== 'taltosplc' ? hv : (ni.apName && ni.apName.startsWith('TaltosPLC-') ? ni.apName : 'TaltosPLC-xxxx'); };
      function drawModes() {
        modeBar.innerHTML = '';
        for (const [k, label] of Object.entries(T.WIFI_MODES)) {
          const dis = k === 'both' && !fw031;
          modeBar.append(h('button', { class: 'wf-mode' + (mode === k ? ' on' : ''), 'data-mode': k, disabled: dis, title: dis ? 'Firmware 0.3.1 kell hozzá' : '', onclick: () => { mode = k; drawModes(); } }, label));
        }
        staBox.style.display = mode === 'sta' || mode === 'both' ? '' : 'none';
        apBox.style.display = mode === 'ap' || mode === 'both' ? '' : 'none';
        apNameEl.textContent = apNamePreview();
        // csak saját hálózatnál a PLC fix IP-címe az AP címe is (kivéve, ha az Ethernet-porté); „Mindkettő” módban az AP marad 192.168.4.1
        const ic = ni.ipCfg, own = mode === 'ap' && ic && ic.fixed && !(ni.eth && ni.eth.primary);
        const el = apBox.querySelector('#net-apaddr'); if (el) el.textContent = 'http://' + (own ? ic.ip : '192.168.4.1');
      }
      host.oninput = () => { apNameEl.textContent = apNamePreview(); };
      // élő állapot
      function drawLive(x) {
        live.innerHTML = '';
        const dot = (c) => h('span', { class: 'dotled ' + c });
        const staLine = !x.wifi ? [dot(''), 'WiFi kikapcsolva']
          : x.statusCode === 2 ? [dot('run'), 'Csatlakozva: ', h('b', {}, x.ssid), ' ', bars(x.rssi), ` ${x.rssi} dBm · IP ${x.ip}`]
          : x.ssid ? [dot('stop'), `Kapcsolódás ide: ${x.ssid}…`]
          : [dot(''), 'Meglévő hálózat nincs beállítva'];
        const apLine = x.apOn ? [dot('run'), 'Saját hálózat: ', h('b', {}, x.apName || 'TaltosPLC-xxxx'), ` · ${x.apIp}` + (x.extended ? ` · ${x.apClients} eszköz csatlakozva` : '')]
          : [dot(''), 'Saját hálózat kikapcsolva'];
        const urls = [];
        if (x.statusCode === 2) urls.push(`http://${x.host}.local`, `http://${x.ip}`);
        if (x.eth && x.eth.code === 5) urls.push(`http://${x.eth.ip}`);
        if (x.apOn) urls.push(`http://${x.apIp}`);
        live.append(...[
          h('div', { class: 'wf-line', id: 'net-state' }, ...staLine),
          h('div', { class: 'wf-line', id: 'net-apstate' }, ...apLine),
          x.eth && x.eth.code && x.eth.code !== 255 ? h('div', { class: 'wf-line', id: 'net-ethstate' }, dot(x.eth.code === 5 ? 'run' : 'stop'), 'Ethernet: ', x.eth.status, x.eth.code === 5 ? ` · IP ${x.eth.ip}` : '', x.eth.code >= 4 ? ` · ${x.eth.speed} Mbit/s ${x.eth.duplex ? 'teljes' : 'fél'} duplex` : '', x.eth.code >= 3 ? ` · MAC ${x.eth.mac}` : '') : null,
          h('div', { class: 'wf-line wf-url' }, h('span', {}, 'HMI elérése: '), urls.length ? urls.map((u, i) => h('code', {}, (i ? ' · ' : '') + u)) : h('span', { class: 'muted' }, 'még nincs hálózat')),
          h('div', { class: 'wf-line muted' }, `HMI a PLC-n: ${x.hmi ? 'letöltve' : 'nincs'} · felhasználók: ${x.users}` + (x.users ? '' : ' (felhasználó nélkül a HMI zárva!)') + ` · bejelentkezve: ${x.sessions} · sikertelen belépés: ${x.failedLogins}${x.locked ? ' (zárolva)' : ''}` + (/[1-9a-f]/.test(x.mac) ? ` · MAC ${x.mac}` : '')),
          x.open ? h('div', { class: 'wf-line cat-warn', id: 'net-open-warn' }, '⚠ VÉDELEM NÉLKÜL (oktatási mód): a hálózaton bárki jelszó nélkül mérnökként beléphet – Védelem fül.') : null].filter(Boolean));
      }
      drawLive(ni);
      let alive = true, busy = false;
      const timer = setInterval(async () => {
        if (!alive || busy || !S.link || !document.getElementById('net-live')) return;
        busy = true;
        try { const x = await S.link.netInfo(); ni = Object.assign(ni, { apName: x.apName, ipCfg: x.ipCfg, eth: x.eth }); drawLive(x); } catch (e) { /* kapcsolat bontva */ }
        busy = false;
      }, 1500);
      // közeli hálózatok keresése
      async function scan() {
        const btn = $('#net-scan');
        btn.disabled = true; btn.textContent = 'Keresés…';
        scanList.innerHTML = ''; scanList.append(h('div', { class: 'muted' }, 'Közeli hálózatok keresése (kb. 3–5 s)…'));
        try {
          let r = await S.link.netScan(true);
          for (let i = 0; i < 40 && r.state !== 3 && r.state !== 4; i++) { await new Promise((ok) => setTimeout(ok, 400)); if (!alive) return; r = await S.link.netScan(false); }
          scanList.innerHTML = '';
          scanned = r.list;
          if (r.state !== 3) scanList.append(h('div', { class: 'cat-warn' }, 'A keresés nem sikerült – próbáld újra.'));
          else if (!r.list.length) scanList.append(h('div', { class: 'muted' }, 'Nem található hálózat (csak 2,4 GHz-es hálózatok látszanak).'));
          for (const n of r.list) {
            scanList.append(h('button', { class: 'wf-net' + (n.ssid === ssid.value ? ' on' : ''), onclick: (ev) => { ssid.value = n.ssid; pass.value = ''; pass.placeholder = n.open ? '(nyílt hálózat)' : 'WiFi-jelszó'; for (const b of scanList.querySelectorAll('.wf-net')) b.classList.toggle('on', b === ev.currentTarget); if (!n.open) pass.focus(); } },
              bars(n.rssi), h('span', { class: 'wf-ssid' }, n.ssid), h('span', { class: 'muted' }, `${n.open ? 'nyílt' : '🔒'} · ${n.ch}. csatorna · ${n.rssi} dBm`)));
          }
          if (r.state === 3) scanList.append(h('div', { class: 'hint' }, 'Az ESP32 csak 2,4 GHz-es hálózatot lát (5 GHz-eset nem).'));
        } catch (e) { scanList.innerHTML = ''; scanList.append(h('div', { class: 'cat-warn' }, 'Hiba: ' + e.message)); }
        finally { btn.disabled = false; btn.textContent = 'Hálózatok keresése'; }
      }
      staBox.append(
        h('div', { class: 'wf-h' }, 'Meglévő hálózat'),
        h('div', { class: 'net-grid' }, h('span', {}, 'Hálózat neve (SSID)'), h('div', { class: 'wf-ssidrow' }, ssid,
          fw031 ? h('button', { class: 'btn', id: 'net-scan', onclick: scan }, 'Hálózatok keresése') : h('span', { class: 'muted', title: 'Firmware 0.3.1 kell hozzá' }, '(keresés: fw 0.3.1)')),
        h('span', {}, ''), scanList, h('span', {}, 'Jelszó'), pass));
      apBox.append(
        h('div', { class: 'wf-h' }, 'Saját hálózat (hozzáférési pont)'),
        h('div', { class: 'net-grid' }, h('span', {}, 'Hálózat neve'), h('span', {}, apNameEl, h('span', { class: 'muted' }, '  – a gépnévből; telefonon ezt keresd')), h('span', {}, 'Jelszó (WPA2)'), apPass, h('span', {}, 'Cím'), h('span', { id: 'net-apaddr' }, 'http://192.168.4.1')));
      // felhasználók
      const users = [];
      const ulist = h('div', { class: 'net-users' });
      const addUser = (u) => {
        const row = { name: h('input', { value: u ? u.name : '', maxlength: 16, placeholder: 'név' }), role: h('select', {}, Object.keys(ROLES).map((k) => h('option', { value: k, selected: +k === (u ? u.role : 2) }, ROLES[k]))), pass: h('input', { type: 'password', placeholder: 'jelszó (min. 6)', maxlength: 64, autocomplete: 'new-password' }) };
        const el = h('div', { class: 'net-urow' }, row.name, row.role, row.pass, h('button', { class: 'btn', title: 'Eltávolítás', onclick: () => { el.remove(); users.splice(users.indexOf(row), 1); } }, '×'));
        users.push(row); ulist.append(el);
      };
      addUser({ name: 'admin', role: 3 });
      const wifiPane = h('div', { class: 'wf-pane', id: 'net-pane-wifi' },
        h('div', { class: 'wf-h' }, 'WiFi-mód'), modeBar, staBox, apBox,
        h('div', { class: 'net-grid', style: { marginTop: '8px' } }, h('span', { title: 'A PLC neve a hálózaton: http://<gépnév>.local' }, 'Gépnév'), host),
        h('div', { class: 'btns' }, h('button', { class: 'btn pri', id: 'net-save', onclick: () => saveNet() }, 'Mentés a PLC-re')),
        h('p', { class: 'hint' }, 'Biztonság: a PLC-t ne tedd ki közvetlenül az internetre (port-továbbítás). Távoli eléréshez VPN-t használj (pl. a router WireGuard-szervere). Mérnöki hozzáférés nélkül programot letölteni és RUN/STOP-ot váltani csak USB-n lehet; bekapcsolva csak erős jelszavú mérnök felhasználóval, megbízható hálózaton használd.'));
      // ---------- védelem (fw 0.7.0, mint az ipari CPU-k hozzáférési szintjei): alapból teljes védelem; oktatási célra védelem nélkül
      const LEVELS = { full: 'Teljes védelem (ajánlott, alapértelmezés)', open: 'Védelem nélkül – oktatási / kísérleti mód' };
      let level = ni.open ? 'open' : 'full';
      const levelBox = h('div', { class: 'wf-modes', id: 'net-levels' });
      const levelInfo = h('div', { class: 'hint', id: 'net-level-info' });
      function drawLevels() {
        levelBox.innerHTML = '';
        for (const [k, label] of Object.entries(LEVELS)) levelBox.append(h('button', { class: 'wf-mode' + (level === k ? ' on' : ''), 'data-level': k, disabled: k === 'open' && !fw070, title: k === 'open' && !fw070 ? 'Firmware 0.7.0 kell hozzá' : '', onclick: () => { level = k; drawLevels(); } }, label));
        levelInfo.innerHTML = '';
        levelInfo.append(level === 'full'
          ? h('div', {}, h('b', {}, 'Teljes védelem: '), 'a hálózati HMI-hez felhasználó és jelszó kell; hálózaton programot letölteni csak bekapcsolt mérnöki hozzáféréssel és mérnök felhasználóval lehet; a WiFi, a felhasználók és a firmware-frissítés hálózaton csak megbízható (USB-n párosított) gépről állítható.')
          : h('div', { class: 'cat-warn' }, h('b', {}, 'Védelem nélkül: '), 'a hálózaton BÁRKI (bármilyen névvel, jelszó nélkül) mérnökként beléphet: programot tölthet le, RUN/STOP-ot válthat, a WiFit, a felhasználókat és a firmware-t is átállíthatja. Csak elszigetelt oktatási hálózaton (pl. a PLC saját WiFi-jén, gyakorló lapon) használd – valódi géphez, otthoni automatizáláshoz soha.'));
        engCb.disabled = !fw060 || level === 'open';
        if (level === 'open') engCb.checked = true;
      }
      const secPane = h('div', { class: 'wf-pane', id: 'net-pane-sec', style: { display: 'none' } },
        h('div', { class: 'wf-h' }, 'Védelmi szint'), levelBox, levelInfo,
        h('div', { class: 'wf-box', style: { marginTop: '8px' } },
          h('label', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start' }, title: fw060 ? '' : 'Firmware 0.6.0 kell hozzá' }, engCb,
            h('span', {}, h('b', {}, 'Mérnöki hozzáférés hálózaton'), ' – programletöltés, RUN/STOP, megfigyelés a Studióból, USB nélkül. Csak ',
              h('b', {}, 'mérnök'), ' szerepkörű felhasználóval; a WiFi, a felhasználók és a firmware-frissítés hálózaton csak megbízható gépről (lásd: Megbízható gépek fül).' + (fw060 ? '' : ' (Firmware 0.6.0-tól.)')))),
        h('div', { class: 'btns' }, h('button', { class: 'btn pri', id: 'net-sec-save', onclick: () => saveNet() }, 'Mentés a PLC-re')),
        h('p', { class: 'hint' }, 'A védelmi szintet és a mérnöki hozzáférést USB-n, vagy hálózaton megbízható gépről lehet állítani. A mentés a WiFi fül beállításait is elküldi.'));
      const userPane = h('div', { class: 'wf-pane', id: 'net-pane-users', style: { display: 'none' } },
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'A PLC csak a jelszavak sóval képzett hash-ét tárolja, a jelszó nem olvasható vissza. Mentéskor a teljes lista felülírja a PLC-n lévőt, és minden bejelentkezés megszűnik. Felhasználó nélkül a hálózati HMI zárva marad.'),
        ulist,
        h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => addUser(null) }, '+ Felhasználó'), h('button', { class: 'btn pri', id: 'net-users-save', onclick: () => saveUsers() }, 'Felhasználók mentése a PLC-re')),
        h('p', { class: 'hint' }, 'Szerepkörök: a megfigyelő csak néz, a kezelő kezelheti a HMI-t; a mérnök is, és ha a WiFi fülön be van kapcsolva a mérnöki hozzáférés, a Studióból hálózaton programot tölthet le és firmware-t frissíthet.'));
      // ---------- megbízható gépek (fw 0.7.0): párosítás csak USB-n, visszavonás USB-n és megbízható gépről hálózaton is
      const LK = self.TPLC_LINK;
      const trustPane = h('div', { class: 'wf-pane', id: 'net-pane-trust', style: { display: 'none' } });
      const defaultMachineName = () => {
        const ua = navigator.userAgent || '';
        const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /Mac OS|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'gép';
        const br = /Electron/.test(ua) ? 'Studio-alkalmazás' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : 'böngésző';
        return os + ' · ' + br;
      };
      async function drawTrust() {
        trustPane.innerHTML = '';
        if (!fw070) { trustPane.append(h('p', { class: 'cat-warn' }, `A megbízható gépekhez 0.7.0-s vagy újabb firmware kell (most: ${S.plc ? S.plc.firmware : '?'}).`)); return; }
        trustPane.append(h('p', { class: 'hint', style: { marginTop: 0 } }, 'A megbízható gépről hálózaton is állítható a WiFi, a felhasználók, és frissíthető a firmware. Párosítani csak USB-n lehet (fizikai hozzáférés kell hozzá): a Studio egy titkos kulcsot ad át a PLC-nek, és ezzel írja alá a hálózaton küldött kéréseket. A kulcs ennek a böngészőnek a tárolójában van – másik böngésző vagy az asztali alkalmazás külön gépnek számít. A mérnöki bejelentkezés továbbra is kell.'));
        const listEl = h('div', { class: 'net-users', id: 'trust-list' }, h('div', { class: 'muted' }, 'Lista lekérdezése…'));
        trustPane.append(listEl);
        const mine = LK.trustStore.get(ni.mac);
        let list;
        try { list = await S.link.trustList(); } catch (e) { listEl.innerHTML = ''; listEl.append(h('div', { class: 'cat-warn' }, 'Nem sikerült lekérdezni: ' + e.message)); return; }
        listEl.innerHTML = '';
        const meListed = mine && list.some((x) => x.id === mine.id);
        if (!list.length) listEl.append(h('div', { class: 'muted' }, 'Még nincs megbízható gép.'));
        for (const t of list) {
          const isMe = mine && t.id === mine.id;
          listEl.append(h('div', { class: 'net-urow trust-row', 'data-id': t.id },
            h('span', {}, h('b', {}, t.name || '(névtelen)'), isMe ? h('span', { class: 'wf-badge', style: { marginLeft: '8px' } }, 'ez a gép') : null),
            h('code', { class: 'muted' }, t.id),
            h('button', { class: 'btn', onclick: () => revoke(t, isMe) }, 'Visszavonás')));
        }
        if (!viaNet) {
          const nameIn = h('input', { id: 'trust-name', maxlength: 24, value: (mine && mine.name) || defaultMachineName() });
          trustPane.append(h('div', { class: 'wf-box', style: { marginTop: '10px' } },
            h('div', { class: 'wf-h' }, meListed ? 'Ez a gép már megbízható' : 'Ez a gép'),
            h('div', { class: 'net-grid' }, h('span', {}, 'Név a PLC-n'), nameIn),
            h('div', { class: 'btns' }, h('button', { class: 'btn pri', id: 'trust-add', onclick: () => pair(nameIn.value) }, meListed ? 'Új kulcs ehhez a géphez' : 'Ez a gép legyen megbízható'),
              list.length ? h('button', { class: 'btn', onclick: () => revoke(null, false) }, 'Mind visszavonása') : null)));
        } else trustPane.append(h('p', { class: 'hint' }, 'Új gépet párosítani csak USB-n lehet.'));
      }
      async function pair(name) {
        name = String(name || '').trim() || defaultMachineName();
        const t = LK.trustStore.make(name);
        try {
          await S.link.trustAdd(H.unhex(t.id), name, H.unhex(t.key));
          const old = LK.trustStore.get(ni.mac);
          if (old && old.id !== t.id) { try { await S.link.trustDel(old.id); } catch (e) { /* */ } }   // a régi kulcs ne maradjon érvényes
          LK.trustStore.set(ni.mac, t);
          toast('Ez a gép mostantól megbízható ezen a PLC-n – hálózaton is állíthatsz beállításokat.', 'ok', 6000);
          log('ok', `Megbízható gép felvéve (${S.project.device.name}): ${name} [${t.id}]`);
        } catch (e) { toast('Nem sikerült: ' + (/Hiba$/.test(e.message) ? 'a lista megtelt (legfeljebb 8 gép) – vonj vissza egyet.' : e.message), 'err', 7000); }
        drawTrust();
      }
      async function revoke(t, isMe) {
        const q = !t ? 'Minden megbízható gépet visszavonsz? Utána hálózaton egyik gépről sem lehet beállítást végezni, amíg USB-n újra nem párosítasz.'
          : isMe && viaNet ? `Ezt a gépet (${t.name}) vonod vissza? Utána hálózaton innen sem állíthatsz beállítást – újra csak USB-n párosíthatod.`
          : `Visszavonod: ${t.name || t.id}?`;
        if (!await modal('Megbízható gép visszavonása', h('p', {}, q), [{ label: 'Mégse', value: false }, { label: 'Visszavonás', value: true, cls: 'pri' }])) return;
        try {
          await S.link.trustDel(t ? t.id : 'all');
          const mine = LK.trustStore.get(ni.mac);
          if (mine && (!t || t.id === mine.id)) { LK.trustStore.del(ni.mac); if (viaNet) S.link.setTrust(null); }
          log('ok', `Megbízható gép visszavonva (${S.project.device.name}): ${t ? (t.name || t.id) : 'mind'}`);
        } catch (e) { toast('Nem sikerült: ' + e.message, 'err'); }
        if (viaNet && !S.link.trusted) { toast('Ez a gép már nem megbízható – a beállítások hálózaton nem érhetők el.', 'err', 6000); }
        drawTrust();
      }
      const tabs = h('div', { class: 'wf-tabs' });
      const showTab = (t) => { wifiPane.style.display = t === 'wifi' ? '' : 'none'; userPane.style.display = t === 'users' ? '' : 'none'; trustPane.style.display = t === 'trust' ? '' : 'none'; secPane.style.display = t === 'sec' ? '' : 'none'; for (const b of tabs.children) b.classList.toggle('on', b.dataset.t === t); if (t === 'trust') drawTrust(); };
      tabs.append(h('button', { 'data-t': 'wifi', onclick: () => showTab('wifi') }, 'WiFi'), h('button', { 'data-t': 'users', id: 'net-tab-users', onclick: () => showTab('users') }, 'HMI-felhasználók'),
        h('button', { 'data-t': 'trust', id: 'net-tab-trust', onclick: () => showTab('trust'), title: fw070 ? '' : 'Firmware 0.7.0 kell hozzá' }, 'Megbízható gépek'),
        h('button', { 'data-t': 'sec', id: 'net-tab-sec', onclick: () => showTab('sec') }, 'Védelem'));
      const body = h('div', { class: 'net-dlg' },
        h('div', { class: 'wf-online' }, h('span', { class: 'wf-badge' }, 'ONLINE · ' + S.project.device.name), h('span', { class: 'muted' }, 'élő állapot, 1,5 s-onként')),
        live, tabs, wifiPane, userPane, trustPane, secPane);
      drawModes(); drawLevels(); showTab(['users', 'trust', 'sec'].includes(tab) ? tab : 'wifi');
      async function saveNet() {
        const h1 = host.value.trim().toLowerCase();
        if (!/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(h1)) { toast('A gépnév csak kisbetű, szám és kötőjel lehet (pl. ol-plc).', 'err'); return; }
        const needSta = mode === 'sta' || mode === 'both', needAp = mode === 'ap' || mode === 'both';
        if (needSta && !ssid.value.trim()) { toast('Add meg a hálózat nevét, vagy válaszd ki a keresésből.', 'err'); return; }
        const found = scanned.find((n) => n.ssid === ssid.value.trim());
        const keepsOld = ni.hasPass && ssid.value.trim() === ni.ssid;
        if (needSta && found && !found.open && !pass.value && !keepsOld) { toast(`A(z) ${found.ssid} jelszóval védett – add meg a WiFi-jelszót.`, 'err'); pass.focus(); return; }
        if (needAp && !(apPass.value.length >= 8 || (ni.hasApPass && !apPass.value))) { toast('A saját hálózat jelszava legalább 8 karakter legyen.', 'err'); return; }
        const cfg = T.netCfgFromMode(mode, { ssid: ssid.value.trim(), pass: pass.value, host: h1, apPass: apPass.value });
        cfg.eng = fw060 && engCb.checked && (mode !== 'off' || hasEthPort);
        cfg.open = fw070 && level === 'open' && (mode !== 'off' || hasEthPort);
        if (cfg.open && !ni.open && !await modal('Védelem nélküli mód', h('div', {}, h('p', { style: { marginTop: 0 } }, h('b', {}, 'Biztosan kikapcsolod a védelmet? '), 'Utána a PLC hálózatán bárki jelszó nélkül beléphet mérnökként, programot tölthet le és átállíthatja a PLC-t.'), h('p', {}, 'Csak oktatási célra, elszigetelt hálózaton. Visszakapcsolni itt, a Védelem fülön lehet (USB-n vagy hálózaton).')), [{ label: 'Mégse', value: false }, { label: 'Kikapcsolom a védelmet', value: true, cls: 'pri' }])) return;
        cfg.keepPass = !pass.value && ni.hasPass && cfg.ssid === ni.ssid && !!cfg.ssid;
        cfg.keepApPass = !apPass.value && ni.hasApPass;
        if (viaNet) {
          const q = !cfg.eng && !cfg.open ? 'A mérnöki hozzáférést hálózaton KIkapcsolod: a mentés után ez a kapcsolat megszakad, és hálózaton többé nem érhető el a PLC (csak USB-n kapcsolható vissza). Biztosan?'
            : 'Hálózaton módosítod a PLC hálózatát: ha a mód, a hálózat vagy a gépnév változik, a kapcsolat megszakadhat, és a PLC az új hálózaton / címen lesz elérhető. Hibás beállítás esetén csak USB-n tudod javítani. Mented?';
          if (!await modal('Hálózati beállítás módosítása', h('p', {}, q), [{ label: 'Mégse', value: false }, { label: 'Mentés', value: true, cls: 'pri' }])) return;
        }
        try {
          await S.link.netSet(T.encodeNetCfg(cfg));
          if (S.project.device.host !== h1) { S.project.device.host = h1; S.dirty = true; }
          ni.ssid = cfg.ssid; ni.hasPass = cfg.ssid ? (cfg.keepPass || !!pass.value) : false; ni.hasApPass = needAp ? true : ni.hasApPass;
          pass.value = ''; apPass.value = '';
          toast('WiFi-beállítás elmentve – az állapot fent frissül.', 'ok');
          log('ok', `WiFi (${S.project.device.name}): ${T.WIFI_MODES[mode]}` + (needSta ? `, hálózat: ${cfg.ssid}` : '') + (needAp ? `, saját hálózat: ${apNamePreview()}` : '') + `, gépnév: ${h1}` + (fw060 ? `, mérnöki hozzáférés hálózaton: ${cfg.eng ? 'BE' : 'ki'}` : '') + (fw070 ? `, védelmi szint: ${cfg.open ? 'VÉDELEM NÉLKÜL (oktatási mód)' : 'teljes védelem'}` : ''));
          const wasOpen = ni.open; ni.open = cfg.open;
          await openChanged(wasOpen, cfg.open);
        } catch (e) { toast('Nem sikerült: ' + e.message, 'err'); }
      }
      async function saveUsers() {
        const list = [];
        for (const r of users) {
          const name = r.name.value.trim();
          if (!name) continue;
          if (!/^[A-Za-z0-9._-]{1,16}$/.test(name)) { toast(`Érvénytelen név: ${name} (betű, szám, . _ -)`, 'err'); return; }
          if (r.pass.value.length < 6) { toast(`${name}: a jelszó legalább 6 karakter legyen.`, 'err'); return; }
          if (list.some((u) => u.name === name)) { toast(`Kétszer szerepel: ${name}`, 'err'); return; }
          const salt = H.hex(crypto.getRandomValues(new Uint8Array(16)));
          list.push({ name, saltHex: salt, hashHex: H.passHash(salt, r.pass.value), role: +r.role.value });
        }
        if (list.length > 8) { toast('Legfeljebb 8 felhasználó lehet.', 'err'); return; }
        if (viaNet) {
          if (!list.some((u) => u.role === 3)) { toast('Hálózaton mentéskor legyen legalább egy mérnök felhasználó – különben kizárod magad a hálózati hozzáférésből.', 'err', 7000); return; }
          if (!await modal('Felhasználók mentése hálózaton', h('p', {}, 'Mentéskor minden bejelentkezés megszűnik; a Studio a jelenlegi felhasználóneveddel és jelszavaddal újra bejelentkezik. Ha a saját mérnöki jelszavadat is megváltoztatod, kapcsolódj újra az új jelszóval. Mented?'), [{ label: 'Mégse', value: false }, { label: 'Mentés', value: true, cls: 'pri' }])) return;
        }
        try {
          await S.link.usersSet(T.encodeUsers(list));
          toast(`${list.length} felhasználó elmentve a PLC-re.`, 'ok');
          log('ok', `HMI-felhasználók: ${list.map((u) => u.name + ' (' + ROLES[u.role].split(' ')[0].toLowerCase() + ')').join(', ') || 'nincs – a hálózati HMI zárva'}`);
          for (const r of users) r.pass.value = '';
        } catch (e) { toast('Nem sikerült: ' + e.message, 'err'); }
      }
      try { await modal('Hálózati és biztonsági beállítások – ' + S.project.device.name + (viaNet ? ' (' + (S.netVia === 'eth' ? 'Ethernet' : 'WiFi') + ')' : ''), body, [{ label: 'Bezárás', value: true }], { width: '720px' }); }
      finally { alive = false; clearInterval(timer); }
    }

    return { renderScreenEditor, renderPalette, addObject, onKey, addScreen, renameScreen, deleteScreen, openPreview, closePreview, downloadHmi, netDialog, trialDialog, compiled, ownerOfScreen, get selected() { return st.sel; } };
  };
})(typeof self !== 'undefined' ? self : this);
