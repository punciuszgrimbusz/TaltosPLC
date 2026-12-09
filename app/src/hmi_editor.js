/*
 * TaltosPLC Studio – HMI-tervező (WinCC-szerű képernyőszerkesztő), előnézet, hálózat és felhasználók
 * A ui.js hozza létre: TPLC_HMIED(env)
 * Licenc: MIT
 */
(function (root) {
  'use strict';
  root.TPLC_HMIED = function (env) {
    const { h, $, S, T, H, mutate, toast, modal, withSuggest, openTab, log } = env;
    const st = { sel: null, zoom: 1, drag: null, preview: null };
    const hmi = () => S.project.hmi;
    const screenById = (id) => hmi().screens.find((s) => s.id === id);
    const dims = () => { const [w, hh] = T.HMI_SIZES[hmi().size]; return { w, h: hh }; };
    const objById = (sc, id) => sc.objects.find((o) => o.id === id);
    const snap = (v, e) => (e && e.altKey ? Math.round(v) : Math.round(v / 8) * 8);

    // ------------------------------------------------------------ képernyők
    function addScreen() {
      let sc = null;
      mutate(() => { sc = T.newHmiScreen('Képernyő_' + (hmi().screens.length + 1)); hmi().screens.push(sc); });
      openTab('hmi:' + sc.id);
    }
    async function renameScreen(id) {
      const sc = screenById(id); if (!sc) return;
      const inp = h('input', { value: sc.name, style: { width: '100%' } });
      const v = await modal('Képernyő átnevezése', inp, [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true });
      if (v && inp.value.trim()) mutate(() => { sc.name = inp.value.trim(); });
    }
    async function deleteScreen(id) {
      if (hmi().screens.length < 2) { toast('Legalább egy képernyőnek maradnia kell.'); return; }
      const sc = screenById(id); if (!sc) return;
      const ok = await modal('Képernyő törlése', h('div', {}, `Törlöd a(z) „${sc.name}” képernyőt (${sc.objects.length} objektum)?`), [{ label: 'Mégse', value: false }, { label: 'Törlés', value: true, cls: 'pri danger' }], { enter: true });
      if (!ok) return;
      mutate(() => { hmi().screens = hmi().screens.filter((s) => s !== sc); T.normalizeHmi(S.project); });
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
    function addObject(type) {
      const sc = screenById(S.active.slice(4)); if (!sc) return;
      const def = H.TYPES[type];
      const { w, h: hh } = dims();
      // első szabad hely (balról jobbra, fentről lefelé), hogy az új objektum ne takarjon el semmit
      const free = (x, y) => sc.objects.every((q) => x + def.w + 8 <= q.x || q.x + q.w + 8 <= x || y + def.h + 8 <= q.y || q.y + q.h + 8 <= y);
      let px = 24, py = 24;
      search: for (let y = 24; y + def.h <= hh; y += 8) for (let x = 24; x + def.w <= w; x += 8) if (free(x, y)) { px = x; py = y; break search; }
      const o = Object.assign({ id: T.newId(), type, x: px, y: py, w: def.w, h: def.h }, JSON.parse(JSON.stringify(def.defaults)));
      if (type === 'nav') { const other = hmi().screens.find((s) => s !== sc); if (other) { o.target = other.id; o.text = other.name; } }
      mutate(() => sc.objects.push(o), { render: false });
      st.sel = o.id;
      env.renderEditor();
    }
    function tagInfo(o) {
      const kind = H.TYPES[o.type] && H.TYPES[o.type].tag;
      if (!kind) return null;
      const txt = String(o.tag || '').trim();
      if (!txt) return { err: 'Nincs változó rendelve' };
      const op = T.parseOperand(txt, env.symCtx());
      if (op.error) return { err: op.error };
      if (op.kind !== 'mem') return { err: 'Állandó nem köthető' };
      const tn = T.TYPE_NAME[op.type];
      if (kind === 'bool' && tn !== 'Bool') return { err: 'Bool változó kell (' + tn + ')' };
      if (kind === 'num' && tn === 'Bool') return { err: 'Számot kér, nem Bool-t' };
      if (H.TYPES[o.type].writes && op.area !== T.AREA.M && op.area !== T.AREA.D) return { err: 'A HMI csak M-be vagy DB-be írhat' };
      return { ok: (op.addr || '') + ' · ' + tn };
    }

    function renderScreenEditor(ed, id) {
      const sc = screenById(id);
      if (!sc) { ed.append(h('div', { class: 'empty-ed' }, 'Ez a képernyő már nem létezik.')); return; }
      if (st.sel && !objById(sc, st.sel)) st.sel = null;
      const { w, h: hh } = dims();
      const z = st.zoom;
      const palette = Object.keys(H.TYPES).map((k) => h('button', { class: 'hmi-pal', title: H.TYPES[k].label + ' hozzáadása', 'data-add': k, onclick: () => addObject(k) }, '＋ ' + H.TYPES[k].label));
      const tb = h('div', { class: 'hmi-tb' }, ...palette,
        h('span', { class: 'grow' }),
        h('button', { class: 'hmi-pal', title: 'Kicsinyítés', onclick: () => { st.zoom = Math.max(0.3, +(z - 0.1).toFixed(1)); env.renderEditor(); } }, '−'),
        h('span', { class: 'hmi-zoom' }, Math.round(z * 100) + '%'),
        h('button', { class: 'hmi-pal', title: 'Nagyítás', onclick: () => { st.zoom = Math.min(2, +(z + 0.1).toFixed(1)); env.renderEditor(); } }, '+'),
        h('button', { class: 'hmi-pal pri', id: 'hmi-preview', title: 'A HMI futtatása a szimulátorral vagy az USB-n csatlakoztatott PLC-vel', onclick: () => openPreview(sc.id) }, '▶ Futtatás'));
      const canvas = h('div', { class: 'hmi-canvas', style: { width: w * z + 'px', height: hh * z + 'px' } });
      const wrap = h('div', { class: 'hmi-cwrap' }, canvas);
      const props = h('div', { class: 'hmi-props' });
      ed.append(h('div', { class: 'hmi-ed' }, tb, h('div', { class: 'hmi-main' }, wrap, props)));
      const view = H.createView(canvas, { size: { w, h: hh }, screens: [sc], tags: [] }, null, { design: true, scale: z, sample });
      // kijelölés
      if (st.sel) {
        const o = objById(sc, st.sel);
        const ov = h('div', { class: 'hmi-selbox', style: { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' } }, h('div', { class: 'hmi-h', title: 'Átméretezés' }));
        view.stage.append(ov);
      }
      for (const o of sc.objects) {
        const ti = tagInfo(o);
        if (ti && ti.err) { const e = view.elementOf(o.id); if (e) { e.classList.add('hmi-err'); e.title = ti.err; } }
      }
      view.stage.addEventListener('pointerdown', (e) => onDown(e, sc, view));
      props.append(st.sel ? objectProps(sc, objById(sc, st.sel)) : screenProps(sc));
    }
    function onDown(e, sc, view) {
      if (e.button !== 0) return;
      const handle = e.target.closest('.hmi-h');
      const oe = e.target.closest('[data-oid]');
      const id = handle ? st.sel : oe ? oe.dataset.oid : null;
      if (!id) { if (st.sel) { st.sel = null; env.renderEditor(); } return; }
      const o = objById(sc, id);
      e.preventDefault();
      if (st.sel !== id) { st.sel = id; env.renderEditor(); }
      const z = st.zoom;
      const d = { mode: handle ? 'size' : 'move', id, sx: e.clientX, sy: e.clientY, o0: { x: o.x, y: o.y, w: o.w, h: o.h }, cur: null };
      const { w, h: hh } = dims();
      const move = (ev) => {
        const dx = (ev.clientX - d.sx) / z, dy = (ev.clientY - d.sy) / z;
        if (!d.cur && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        const r = Object.assign({}, d.o0);
        if (d.mode === 'move') { r.x = Math.max(0, Math.min(w - r.w, snap(d.o0.x + dx, ev))); r.y = Math.max(0, Math.min(hh - r.h, snap(d.o0.y + dy, ev))); }
        else { r.w = Math.max(16, Math.min(w - r.x, snap(d.o0.w + dx, ev))); r.h = Math.max(16, Math.min(hh - r.y, snap(d.o0.h + dy, ev))); }
        d.cur = r;
        const el = document.querySelector(`.hmi-canvas [data-oid="${id}"]`), sb = document.querySelector('.hmi-canvas .hmi-selbox');
        for (const x of [el, sb]) if (x) Object.assign(x.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        if (d.cur) { const r = d.cur; mutate(() => { const oo = objById(sc, id); if (oo) Object.assign(oo, r); }, { render: false }); env.renderEditor(); }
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
      switch (o.type) {
        case 'button': out.append(field('Felirat', txt('text')), field('Működés', sel('mode', H.MODES)), field('Szín', col('color')), field('Szín, ha a változó 1', col('onColor'))); break;
        case 'lamp': out.append(field('Felirat', txt('text')), field('Szín, ha 1', col('on')), field('Szín, ha 0', col('off')), field('Alak', sel('shape', { circle: 'Kör', rect: 'Téglalap' }))); break;
        case 'value': out.append(field('Címke', txt('label')), field('Mértékegység', txt('unit')), field('Tizedesjegyek', numOpt('dec')), field('Betűméret', num('size', 8)), field('Szöveg, ha Bool = 1', txt('onText')), field('Szöveg, ha Bool = 0', txt('offText'))); break;
        case 'input': out.append(field('Címke', txt('label')), field('Mértékegység', txt('unit')), field('Tizedesjegyek', numOpt('dec')), field('Legkisebb érték', numOpt('min')), field('Legnagyobb érték', numOpt('max'))); break;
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
      out.append(h('div', { class: 'hmi-grid4' }, field('X', num('x', 0)), field('Y', num('y', 0)), field('Szélesség', num('w', 16)), field('Magasság', num('h', 16))));
      out.append(h('div', { class: 'hmi-btns' },
        h('button', { class: 'btn', title: 'Ctrl+D', onclick: () => duplicate(sc) }, 'Másolat'),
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
      out.append(field('Képernyőméret', h('select', { id: 'hmi-size', onchange: (e) => { mutate(() => { hmi().size = e.target.value; }, { render: false }); env.renderEditor(); } }, Object.keys(H.SIZES).map((k) => h('option', { value: k, selected: hmi().size === k }, H.SIZES[k])))));
      out.append(h('p', { class: 'hint' }, 'Objektum hozzáadása a fenti gombokkal. Húzással mozgatod (8 px-es rácsra, Alt-tal szabadon), a jobb alsó saroknál méretezed. Del: törlés, nyilak: finom mozgatás, Ctrl+D: másolat.'));
      out.append(h('p', { class: 'hint' }, 'A HMI a PLC-vel együtt töltődik le (USB). A PLC weboldalként szolgálja ki a WiFi-hálózaton – a WiFit és a felhasználókat online, a PLC → WiFi és felhasználók menüben állítod be.'));
      return out;
    }
    function duplicate(sc) {
      const o = st.sel && objById(sc, st.sel); if (!o) return;
      const c = Object.assign({}, JSON.parse(JSON.stringify(o)), { id: T.newId(), x: o.x + 16, y: o.y + 16 });
      mutate(() => sc.objects.push(c), { render: false });
      st.sel = c.id; env.renderEditor();
    }
    function reorder(sc, d) {
      const i = sc.objects.findIndex((o) => o.id === st.sel); const j = i + d;
      if (i < 0 || j < 0 || j >= sc.objects.length) return;
      mutate(() => { const [x] = sc.objects.splice(i, 1); sc.objects.splice(j, 0, x); }, { render: false });
      env.renderEditor();
    }
    function removeSel(sc) {
      if (!st.sel) return;
      const id = st.sel; st.sel = null;
      mutate(() => { sc.objects = sc.objects.filter((o) => o.id !== id); }, { render: false });
      env.renderEditor();
    }
    function onKey(e) {
      if (!S.active || !S.active.startsWith('hmi:')) return false;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return false;
      const sc = screenById(S.active.slice(4)); if (!sc) return false;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Delete' && st.sel) { e.preventDefault(); removeSel(sc); return true; }
      if (ctrl && e.key.toLowerCase() === 'd' && st.sel) { e.preventDefault(); duplicate(sc); return true; }
      if (e.key === 'Escape' && st.sel) { st.sel = null; env.renderEditor(); return true; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && st.sel) {
        e.preventDefault();
        const k = e.shiftKey ? 8 : 1, [dx, dy] = arrows[e.key];
        const { w, h: hh } = dims();
        mutate(() => { const o = objById(sc, st.sel); o.x = Math.max(0, Math.min(w - o.w, o.x + dx * k)); o.y = Math.max(0, Math.min(hh - o.h, o.y + dy * k)); }, { render: false });
        env.renderEditor();
        return true;
      }
      return false;
    }

    // ------------------------------------------------------------ előnézet (futtatás a szimulátorral / USB-s PLC-vel)
    function compiled() { return T.compileHmi(S.project, S.compiled); }
    function simBackend(hc) {
      return {
        canWrite: true,
        async read(idx) {
          const vm = S.sim.vm; if (!vm) throw new Error('A szimulátorban nincs program – előbb Letöltés.');
          return idx.map((i) => { const t = hc.tags[i]; const m = vm.mem[t.area]; return t.bit !== null ? Uint8Array.of((m[t.offset] >> t.bit) & 1) : m.slice(t.offset, t.offset + t.size); });
        },
        async write(i, bytes) {
          const vm = S.sim.vm; const t = hc.tags[i];
          if (!vm || !t.w) return;
          if (t.bit !== null) vm.setBit(t.area, t.offset, t.bit, bytes[0]); else bytes.forEach((b, k) => { vm.mem[t.area][t.offset + k] = b; });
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
    function openPreview(screenId) {
      closePreview();
      const hc = compiled();
      if (!hc.ok) { toast(`A HMI-ben ${hc.errors.length} hiba van – lásd az Info fület.`, 'err'); S.insp = 'info'; env.renderInsp(); return; }
      if (S.target === 'sim' && !S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba (Letöltés).', 'err'); return; }
      if (S.target === 'plc' && !S.link) { toast('Nincs USB-kapcsolat a PLC-vel.', 'err'); return; }
      const be = S.target === 'sim' ? simBackend(hc) : usbBackend(hc);
      const status = h('span', { class: 'hmi-pv-st' });
      const body = h('div', { class: 'hmi-pv-body' });
      const scrName = h('span', {});
      const box = h('div', { class: 'hmi-pv', id: 'hmi-pv' },
        h('div', { class: 'hmi-pv-h' }, h('b', {}, 'HMI-futtatás'), scrName, h('span', { class: 'hmi-pv-tgt' }, S.target === 'sim' ? 'szimulátor' : 'PLC (USB)'), status, h('span', { class: 'grow' }),
          h('button', { class: 'hmi-pv-x', onclick: closePreview }, 'Bezárás (Esc)')), body);
      document.body.append(box);
      const view = H.createView(body, hc.model, be, {
        fit: true, interval: S.target === 'sim' ? 150 : 300, screen: screenId,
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
      const hc = compiled();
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
    // ---------- WiFi és felhasználók – online felület (csak USB-n) ----------
    // Élő állapot (1,5 s-onként), módválasztás (Ki / Meglévő hálózat / Saját hálózat / Mindkettő),
    // közeli hálózatok keresése, a HMI-felhasználók kezelése.
    const bars = (rssi) => { const n = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -78 ? 2 : 1; return h('span', { class: 'wf-bars', title: rssi + ' dBm' }, [1, 2, 3, 4].map((i) => h('i', { class: i <= n ? 'on' : '' }))); };
    async function netDialog(tab) {
      if (!S.link) { toast('A WiFi és a felhasználók csak USB-kapcsolaton állíthatók be: előbb Online kapcsolat.', 'err', 6000); return; }
      if (S.plc && T.versionLess(S.plc.firmware, '0.3.0')) { toast(`A PLC firmware-e (${S.plc.firmware}) még nem tud hálózatot – telepítsd a 0.3.0-s vagy újabb firmware-t.`, 'err', 7000); return; }
      let ni;
      try { ni = await S.link.netInfo(); } catch (e) { toast('Nem sikerült lekérdezni: ' + e.message, 'err'); return; }
      const fw031 = ni.extended;   // keresés és „mindkettő” mód: firmware 0.3.1-től
      let mode = T.wifiModeOf(ni);
      const ssid = h('input', { value: ni.ssid, id: 'net-ssid', maxlength: 32, placeholder: 'pl. Tanya-WiFi', autocomplete: 'off' });
      const pass = h('input', { type: 'password', id: 'net-pass', maxlength: 64, placeholder: ni.hasPass ? '(változatlan)' : 'WiFi-jelszó', autocomplete: 'new-password' });
      const host = h('input', { value: (ni.host && ni.host !== 'taltosplc') ? ni.host : (S.project.device.host || ni.host || 'taltosplc'), id: 'net-host', maxlength: 32 });
      const fb = h('input', { type: 'checkbox', checked: ni.apFallback && !!ni.ssid, id: 'net-ap' });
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
        apBox.style.display = mode === 'ap' || mode === 'both' || (mode === 'sta' && fb.checked) ? '' : 'none';
        fbRow.style.display = mode === 'sta' ? '' : 'none';
        apNameEl.textContent = apNamePreview();
      }
      const fbRow = h('label', { class: 'chkl' }, fb, 'Ha a hálózat 30 s alatt nem érhető el, induljon a saját hálózat (tartalék)');
      fb.onchange = drawModes; host.oninput = () => { apNameEl.textContent = apNamePreview(); };
      // élő állapot
      function drawLive(x) {
        live.innerHTML = '';
        const dot = (c) => h('span', { class: 'dotled ' + c });
        const staLine = !x.wifi ? [dot(''), 'WiFi kikapcsolva']
          : x.statusCode === 2 ? [dot('run'), 'Csatlakozva: ', h('b', {}, x.ssid), ' ', bars(x.rssi), ` ${x.rssi} dBm · IP ${x.ip}`]
          : x.ssid ? [dot('stop'), `Kapcsolódás ide: ${x.ssid}…` + (x.apOn ? ' (nem sikerült – a saját hálózat fut)' : '')]
          : [dot(''), 'Meglévő hálózat nincs beállítva'];
        const apLine = x.apOn ? [dot('run'), 'Saját hálózat: ', h('b', {}, x.apName || 'TaltosPLC-xxxx'), ` · ${x.apIp}` + (x.extended ? ` · ${x.apClients} eszköz csatlakozva` : '')]
          : [dot(''), 'Saját hálózat kikapcsolva'];
        const urls = [];
        if (x.statusCode === 2) urls.push(`http://${x.host}.local`, `http://${x.ip}`);
        if (x.apOn) urls.push(`http://${x.apIp}`);
        live.append(
          h('div', { class: 'wf-line', id: 'net-state' }, ...staLine),
          h('div', { class: 'wf-line', id: 'net-apstate' }, ...apLine),
          h('div', { class: 'wf-line wf-url' }, h('span', {}, 'HMI elérése: '), urls.length ? urls.map((u, i) => h('code', {}, (i ? ' · ' : '') + u)) : h('span', { class: 'muted' }, 'még nincs hálózat')),
          h('div', { class: 'wf-line muted' }, `HMI a PLC-n: ${x.hmi ? 'letöltve' : 'nincs'} · felhasználók: ${x.users}` + (x.users ? '' : ' (felhasználó nélkül a HMI zárva!)') + ` · bejelentkezve: ${x.sessions} · sikertelen belépés: ${x.failedLogins}${x.locked ? ' (zárolva)' : ''} · MAC ${x.mac}`));
      }
      drawLive(ni);
      let alive = true, busy = false;
      const timer = setInterval(async () => {
        if (!alive || busy || !S.link || !document.getElementById('net-live')) return;
        busy = true;
        try { const x = await S.link.netInfo(); ni = Object.assign(ni, { apName: x.apName }); drawLive(x); } catch (e) { /* kapcsolat bontva */ }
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
        h('span', {}, ''), scanList, h('span', {}, 'Jelszó'), pass),
        fbRow);
      apBox.append(
        h('div', { class: 'wf-h' }, 'Saját hálózat (hozzáférési pont)'),
        h('div', { class: 'net-grid' }, h('span', {}, 'Hálózat neve'), h('span', {}, apNameEl, h('span', { class: 'muted' }, '  – a gépnévből; telefonon ezt keresd')), h('span', {}, 'Jelszó (WPA2)'), apPass, h('span', {}, 'Cím'), h('span', {}, 'http://192.168.4.1')));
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
        h('p', { class: 'hint' }, 'Biztonság: a PLC-t ne tedd ki közvetlenül az internetre (port-továbbítás). Távoli eléréshez VPN-t használj (pl. a router WireGuard-szervere). Programot letölteni és RUN/STOP-ot váltani csak USB-n lehet.'));
      const userPane = h('div', { class: 'wf-pane', id: 'net-pane-users', style: { display: 'none' } },
        h('p', { class: 'hint', style: { marginTop: 0 } }, 'A PLC csak a jelszavak sóval képzett hash-ét tárolja, a jelszó nem olvasható vissza. Mentéskor a teljes lista felülírja a PLC-n lévőt, és minden bejelentkezés megszűnik. Felhasználó nélkül a hálózati HMI zárva marad.'),
        ulist,
        h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => addUser(null) }, '+ Felhasználó'), h('button', { class: 'btn pri', id: 'net-users-save', onclick: () => saveUsers() }, 'Felhasználók mentése a PLC-re')),
        h('p', { class: 'hint' }, 'Szerepkörök: a megfigyelő csak néz, a kezelő kezelheti a HMI-t, a mérnök is (később: beállítások).'));
      const tabs = h('div', { class: 'wf-tabs' });
      const showTab = (t) => { wifiPane.style.display = t === 'wifi' ? '' : 'none'; userPane.style.display = t === 'users' ? '' : 'none'; for (const b of tabs.children) b.classList.toggle('on', b.dataset.t === t); };
      tabs.append(h('button', { 'data-t': 'wifi', onclick: () => showTab('wifi') }, 'WiFi'), h('button', { 'data-t': 'users', id: 'net-tab-users', onclick: () => showTab('users') }, 'HMI-felhasználók'));
      const body = h('div', { class: 'net-dlg' },
        h('div', { class: 'wf-online' }, h('span', { class: 'wf-badge' }, 'ONLINE · ' + S.project.device.name), h('span', { class: 'muted' }, 'élő állapot, 1,5 s-onként')),
        live, tabs, wifiPane, userPane);
      drawModes(); showTab(tab === 'users' ? 'users' : 'wifi');
      async function saveNet() {
        const h1 = host.value.trim().toLowerCase();
        if (!/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(h1)) { toast('A gépnév csak kisbetű, szám és kötőjel lehet (pl. ol-plc).', 'err'); return; }
        const needSta = mode === 'sta' || mode === 'both', needAp = mode === 'ap' || mode === 'both' || (mode === 'sta' && fb.checked);
        if (needSta && !ssid.value.trim()) { toast('Add meg a hálózat nevét, vagy válaszd ki a keresésből.', 'err'); return; }
        const found = scanned.find((n) => n.ssid === ssid.value.trim());
        const keepsOld = ni.hasPass && ssid.value.trim() === ni.ssid;
        if (needSta && found && !found.open && !pass.value && !keepsOld) { toast(`A(z) ${found.ssid} jelszóval védett – add meg a WiFi-jelszót.`, 'err'); pass.focus(); return; }
        if (needAp && !(apPass.value.length >= 8 || (ni.hasApPass && !apPass.value))) { toast('A saját hálózat jelszava legalább 8 karakter legyen.', 'err'); return; }
        const cfg = T.netCfgFromMode(mode, { ssid: ssid.value.trim(), pass: pass.value, apFallback: fb.checked, host: h1, apPass: apPass.value });
        cfg.keepPass = !pass.value && ni.hasPass && cfg.ssid === ni.ssid && !!cfg.ssid;
        cfg.keepApPass = !apPass.value && ni.hasApPass;
        try {
          await S.link.netSet(T.encodeNetCfg(cfg));
          if (S.project.device.host !== h1) { S.project.device.host = h1; S.dirty = true; }
          ni.ssid = cfg.ssid; ni.hasPass = cfg.ssid ? (cfg.keepPass || !!pass.value) : false; ni.hasApPass = needAp ? true : ni.hasApPass;
          pass.value = ''; apPass.value = '';
          toast('WiFi-beállítás elmentve – az állapot fent frissül.', 'ok');
          log('ok', `WiFi (${S.project.device.name}): ${T.WIFI_MODES[mode]}` + (needSta ? `, hálózat: ${cfg.ssid}` : '') + (needAp ? `, saját hálózat: ${apNamePreview()}` : '') + `, gépnév: ${h1}`);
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
        try {
          await S.link.usersSet(T.encodeUsers(list));
          toast(`${list.length} felhasználó elmentve a PLC-re.`, 'ok');
          log('ok', `HMI-felhasználók: ${list.map((u) => u.name + ' (' + ROLES[u.role].split(' ')[0].toLowerCase() + ')').join(', ') || 'nincs – a hálózati HMI zárva'}`);
          for (const r of users) r.pass.value = '';
        } catch (e) { toast('Nem sikerült: ' + e.message, 'err'); }
      }
      try { await modal('WiFi és HMI-felhasználók – ' + S.project.device.name, body, [{ label: 'Bezárás', value: true }], { width: '720px' }); }
      finally { alive = false; clearInterval(timer); }
    }

    return { renderScreenEditor, onKey, addScreen, renameScreen, deleteScreen, openPreview, closePreview, downloadHmi, netDialog, compiled, get selected() { return st.sel; } };
  };
})(typeof self !== 'undefined' ? self : this);
