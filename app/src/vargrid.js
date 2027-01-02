/*
 * TaltosPLC Studio – változótáblák táblázatszerű szerkesztése (Studio 0.6.6, a felhasználó kérésére)
 * PLC-változók, globális adatblokk, blokk-interfész: Enter be/ki a cellából, nyilakkal navigálás, kitöltő fogantyú
 * (BE_1 → BE_2, BE_3 … sorszámozott másolatok), sorok másolása/kivágása/beillesztése, sor beszúrása fölé/alá,
 * a PLC-változók címénél be-/kimenet/memória választó.
 * A ui.js hozza létre: TPLC_GRID(env). A táblák sorai tr[data-gk="kulcs"][data-gi="index"], a cellák [data-c="mező"].
 * Két mód: navigáció (a cella kijelölve, csak olvasható; nyilak, Tab, Enter/F2 = szerkesztés, gépelés = felülírás)
 * és szerkesztés (Enter = kilépés a cellából, Esc = visszavonás és kilépés, Fel/Le = mentés és lépés).
 * Licenc: MIT
 */
(function (root) {
  'use strict';
  root.TPLC_GRID = function (env) {
    const { h, S, T, mutate, toast, ctxMenu } = env;
    const specs = new Map();       // kulcs → leíró (minden rajzoláskor újra regisztrálva)
    let cur = null;                // { key, i, c } – az aktuális cella
    let sel = null;                // { key, a, b, ids } – kijelölt sorok (a: horgony, b: vég, ids: a sorok indexei a látott sorrendben)
    let clip = null;               // { text, rows } – a legutóbb másolt sorok
    let navFocus = false;          // a következő fókusz navigációs módba tesz
    let wantFocus = false;         // újrarajzolás után a fókusz visszakerüljön az aktuális cellára
    let pending = false;
    let fillDrag = null;
    const lc = (x) => String(x || '').toLowerCase();
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const visible = (el) => !el.disabled && el.offsetParent !== null;

    // ---------------------------------------------------------------- regisztrálás
    // spec: { key, list(), tsv: [mezők], make(), usedNames(), fromObj(o), fillCol, fillExtra(sor, forrás, k), label }
    function attach(table, spec) {
      specs.set(spec.key, spec);
      if (!table.dataset.grid) {
        table.dataset.grid = '1';
        table.classList.add('vgrid');
        table.addEventListener('focusin', onFocusIn);
        table.addEventListener('focusout', onFocusOut);
        table.addEventListener('keydown', onKeyDown);
        table.addEventListener('mousedown', onMouseDown, true);
        table.addEventListener('contextmenu', onContext);
        table.addEventListener('copy', onCopy);
        table.addEventListener('cut', onCut);
        table.addEventListener('paste', onPaste);
      }
      if (!pending) { pending = true; setTimeout(restoreAll, 0); }
    }
    const specOf = (key) => specs.get(key);
    const listOf = (key) => { const s = specOf(key); return (s && s.list()) || []; };
    const rowEl = (key, i) => document.querySelector(`#editor tr[data-gk="${CSS.escape(key)}"][data-gi="${i}"]`);
    const tableOf = (key) => { const r = document.querySelector(`#editor tr[data-gk="${CSS.escape(key)}"]`); return r ? r.closest('table') : null; };
    const cellsOf = (tr) => Array.from(tr.querySelectorAll('[data-c]')).filter(visible);
    const rowsOf = (table) => Array.from(table.querySelectorAll('tr[data-gk]'));
    const isNew = (tr) => tr.classList.contains('new');

    function restoreAll() {
      pending = false;
      markSel();
      if (!wantFocus) return;
      wantFocus = false;
      const a = document.activeElement;
      if (a && a !== document.body && !(a.closest && a.closest('.vgrid'))) return;   // egy kezelő máshová tette a fókuszt
      if (cur) focusCell(cur);
    }
    function markSel() {
      document.querySelectorAll('#editor table.vgrid tr[data-gk]').forEach((tr) => {
        const i = +tr.dataset.gi;
        tr.classList.toggle('gsel', !!sel && tr.dataset.gk === sel.key && !isNew(tr) && sel.ids.includes(i));
      });
    }
    // a tábla rendezve is állhat (sorttab.js): a tartomány a látott sorok szerint értendő, a modellben az indexek szórtak lehetnek
    const visIdx = (key) => Array.from(document.querySelectorAll(`#editor tr[data-gk="${CSS.escape(key)}"]`)).filter((tr) => !isNew(tr)).map((tr) => +tr.dataset.gi);
    function mkSel(key, a, b) {
      const v = visIdx(key), pa = v.indexOf(a), pb = v.indexOf(b);
      return pa < 0 || pb < 0 ? newSel(key, Math.min(a, b), Math.abs(a - b) + 1) : { key, a, b, ids: v.slice(Math.min(pa, pb), Math.max(pa, pb) + 1) };
    }
    const newSel = (key, at, n) => ({ key, a: at, b: at + n - 1, ids: Array.from({ length: n }, (_, k) => at + k) });
    // [a legfelső, a legalsó kijelölt sor indexe]
    function selRange() { return sel && sel.ids.length ? [sel.ids[0], sel.ids[sel.ids.length - 1]] : null; }

    // ---------------------------------------------------------------- fókusz és mód
    function setMode(el, mode) {
      el.dataset.gm = mode;
      if (el.tagName === 'INPUT') {
        el.readOnly = mode === 'nav';
        if (mode === 'edit') el._orig = el.value;
      }
      const td = el.closest('td');
      if (td) { td.classList.toggle('gnav', mode === 'nav'); td.classList.add('gcur'); }
    }
    function cellMode(el) {
      // választómezők és gombok mindig navigációs módban (Enter/F2/Alt+Le nyitja őket)
      return el.tagName === 'INPUT' ? null : 'nav';
    }
    function onFocusIn(e) {
      const el = e.target.closest && e.target.closest('[data-c]');
      const tr = el && el.closest('tr[data-gk]');
      if (!tr) return;
      const nav = navFocus; navFocus = false;
      cur = { key: tr.dataset.gk, i: +tr.dataset.gi, c: el.dataset.c };
      setMode(el, cellMode(el) || (nav ? 'nav' : 'edit'));
      showFill(el, tr);
    }
    function onFocusOut(e) {
      const el = e.target.closest && e.target.closest('[data-c]');
      if (!el) return;
      if (el.tagName === 'INPUT') el.readOnly = false;
      delete el.dataset.gm;
      const td = el.closest('td');
      if (td) td.classList.remove('gnav', 'gcur');
      if (!fillDrag) removeFill();
    }
    // a cella fókuszba (navigációs mód); ha a sor már nincs meg, a legközelebbi
    function focusCell(c, mode) {
      let tr = rowEl(c.key, c.i);
      if (!tr) {
        const t = tableOf(c.key);
        if (!t) return false;
        const rows = rowsOf(t).filter((r) => r.dataset.gk === c.key);
        if (!rows.length) return false;
        tr = rows.reduce((best, r) => (Math.abs(+r.dataset.gi - c.i) < Math.abs(+best.dataset.gi - c.i) ? r : best), rows[0]);
      }
      const cells = cellsOf(tr);
      const el = cells.find((x) => x.dataset.c === c.c) || cells[0];
      if (!el) return false;
      return focusEl(el, mode || 'nav');
    }
    function focusEl(el, mode) {
      if (document.activeElement === el) { setMode(el, cellMode(el) || mode); return true; }
      navFocus = mode === 'nav';
      el.focus();
      navFocus = false;
      if (document.activeElement !== el) return false;
      if (mode === 'edit' && el.tagName === 'INPUT') { setMode(el, 'edit'); el.select(); }
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    }
    function startEdit(el, clear) {
      if (el.tagName === 'SELECT') { try { el.showPicker(); } catch (e) { /* régebbi böngésző */ } return; }
      if (el.tagName === 'BUTTON') { el.click(); return; }
      setMode(el, 'edit');
      if (clear) el.value = '';
      else { const n = el.value.length; el.setSelectionRange(n, n); }
    }
    // kilépés a cellából: a mező elhagyása váltja ki a meglévő change-kezelőt (mentés); utána vissza navigációs módba
    function commit(el, dir) {
      const c = cur ? Object.assign({}, cur) : null;
      wantFocus = true;
      el.blur();
      const a = document.activeElement;
      if (a && a !== document.body) { wantFocus = false; return; }   // a mentés máshová tette a fókuszt (pl. új sor címe)
      if (!c) return;
      cur = c;
      if (dir) moveFrom(c, dir); else if (focusCell(c)) wantFocus = false;
    }
    function moveFrom(c, dir) {
      const tr = rowEl(c.key, c.i);
      const el = tr && cellsOf(tr).find((x) => x.dataset.c === c.c);
      if (el) move(el, tr, dir); else focusCell(c);
      wantFocus = false;
    }
    function move(el, tr, dir) {
      const table = tr.closest('table');
      const rows = rowsOf(table).filter((r) => cellsOf(r).length);
      const ri = rows.indexOf(tr);
      const cells = cellsOf(tr);
      const ci = cells.indexOf(el);
      let target = null;
      if (dir === 'ArrowUp' || dir === 'ArrowDown') {
        const r = rows[ri + (dir === 'ArrowUp' ? -1 : 1)];
        if (r) { const cs = cellsOf(r); target = cs.find((x) => x.dataset.c === el.dataset.c) || cs[Math.min(ci, cs.length - 1)]; }
      } else if (dir === 'ArrowLeft') {
        target = cells[ci - 1] || null;
      } else if (dir === 'ArrowRight') {
        target = cells[ci + 1] || null;
      } else if (dir === 'Tab' || dir === 'ShiftTab') {
        const back = dir === 'ShiftTab';
        target = cells[ci + (back ? -1 : 1)];
        if (!target) { const r = rows[ri + (back ? -1 : 1)]; if (r) { const cs = cellsOf(r); target = back ? cs[cs.length - 1] : cs[0]; } }
      }
      if (target) focusEl(target, 'nav');
      else if (document.activeElement === el) setMode(el, cellMode(el) || 'nav');
    }

    // ---------------------------------------------------------------- billentyűzet
    function onKeyDown(e) {
      const el = e.target.closest && e.target.closest('[data-c]');
      const tr = el && el.closest('tr[data-gk]');
      if (!tr || fillDrag) return;
      const key = tr.dataset.gk;
      const mode = el.dataset.gm || 'edit';
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (mode === 'nav') {
        if (!e.altKey && !ctrl && (k === 'ArrowUp' || k === 'ArrowDown') && e.shiftKey) { stop(); extendSel(tr, k === 'ArrowUp' ? -1 : 1); return; }
        if (!e.altKey && !ctrl && k.startsWith('Arrow')) { stop(); sel = null; markSel(); move(el, tr, k); return; }
        if ((e.altKey && k === 'ArrowDown') || k === 'F4') {
          stop();
          const dd = el.closest('td').querySelector('.g-dd');
          if (dd) dd.click(); else startEdit(el, false);
          return;
        }
        if (k === 'Enter' || k === 'F2') { stop(); startEdit(el, false); return; }
        if (k === 'Tab') { stop(); move(el, tr, e.shiftKey ? 'ShiftTab' : 'Tab'); return; }
        if (k === 'Escape') { stop(); sel = null; markSel(); return; }
        if (k === 'Delete') { stop(); if (sel) deleteRows(); else clearCell(el); return; }
        if (k === 'Insert' && !ctrl) { stop(); insertRow(key, isNew(tr) ? listOf(key).length : +tr.dataset.gi + (e.shiftKey ? 1 : 0)); return; }
        if (e.shiftKey && k === ' ') { stop(); selectRows(tr, false); return; }
        if (ctrl && lc(k) === 'z') { stop(); wantFocus = true; env.undo(); return; }
        if (ctrl && lc(k) === 'y') { stop(); wantFocus = true; env.redo(); return; }
        if (ctrl && lc(k) === 'a') { stop(); const v = visIdx(key); if (v.length) { sel = mkSel(key, v[0], v[v.length - 1]); markSel(); } return; }
        if (ctrl || e.altKey) return;   // Ctrl+C/X/V: a copy/cut/paste esemény intézi; a többi (Ctrl+S, Ctrl+L …) a főablaké
        if (el.tagName === 'INPUT' && (k.length === 1 || k === 'Backspace')) { startEdit(el, true); if (k === 'Backspace') e.preventDefault(); return; }
        return;
      }
      // szerkesztés
      if (k === 'Enter') { stop(); commit(el); return; }
      if (k === 'Escape') { stop(); if (el._orig !== undefined) el.value = el._orig; commit(el); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown') { stop(); commit(el, k); return; }
      if (k === 'Tab') { stop(); commit(el, e.shiftKey ? 'ShiftTab' : 'Tab'); return; }
    }
    function clearCell(el) {
      if (el.tagName !== 'INPUT' || el.dataset.c === 'name' || !el.value) return;
      setMode(el, 'edit');
      el.value = '';
      commit(el);
    }

    // ---------------------------------------------------------------- sorok kijelölése
    function selectRows(tr, extend) {
      if (isNew(tr)) return;
      const key = tr.dataset.gk, i = +tr.dataset.gi;
      sel = mkSel(key, extend && sel && sel.key === key ? sel.a : i, i);
      markSel();
    }
    function extendSel(tr, d) {
      const key = tr.dataset.gk, v = visIdx(key);
      if (!v.length) return;
      const i = isNew(tr) ? v[v.length - 1] : +tr.dataset.gi;
      if (!sel || sel.key !== key) sel = mkSel(key, i, i);
      else sel = mkSel(key, sel.a, v[Math.max(0, Math.min(v.length - 1, v.indexOf(sel.b) + d))]);
      markSel();
      const r = rowEl(key, sel.b);
      if (r && cur) { const c = cellsOf(r).find((x) => x.dataset.c === cur.c) || cellsOf(r)[0]; if (c) focusEl(c, 'nav'); }
    }
    function onMouseDown(e) {
      if (e.button !== 0) return;
      if (e.target.closest('.g-fill')) { e.preventDefault(); e.stopPropagation(); startFill(e); return; }
      const tr = e.target.closest('tr[data-gk]');
      if (!tr) return;
      const num = e.target.closest('td.num');
      if (num && !isNew(tr)) {
        e.stopPropagation();
        const pick = (ev) => {
          selectRows(tr, ev.shiftKey);
          const c = cellsOf(tr).find((x) => cur && x.dataset.c === cur.c) || cellsOf(tr)[0];
          if (c) focusEl(c, 'nav');
        };
        // húzható sorfej (változó húzása a programba): a kijelölés a kattintáskor történik, hogy a húzás elindulhasson
        if (num.draggable) num.onclick = pick; else { e.preventDefault(); pick(e); }
        return;
      }
      if (!e.shiftKey && sel) { sel = null; markSel(); }
    }

    // ---------------------------------------------------------------- sorműveletek
    // egyedi név: a végén álló szám növelésével (BE_1 → BE_2), szám nélkül _1, _2 …
    function nextNames(name, n, used) {
      const m = /^(.*?)(\d+)$/.exec(name || '');
      const pre = m ? m[1] : (name || 'Valtozo') + '_';
      let num = m ? +m[2] : 0;
      const width = m && m[2].length > 1 && m[2][0] === '0' ? m[2].length : 0;
      const out = [];
      while (out.length < n && num < 1e7) {
        num++;
        const nm = pre + (width ? String(num).padStart(width, '0') : String(num));
        if (!used.has(lc(nm))) { out.push(nm); used.add(lc(nm)); }
      }
      return out;
    }
    function uniqueName(name, used) {
      if (name && !used.has(lc(name))) { used.add(lc(name)); return name; }
      return nextNames(name, 1, used)[0];
    }
    function insertObjs(key, idx, objs, msg) {
      const spec = specOf(key);
      if (!spec || !objs.length) return;
      const used = spec.usedNames();
      const rows = objs.map((o) => { const r = spec.fromObj(o); r.name = uniqueName(r.name, used); return r; });
      wantFocus = true;
      const c = cur && cur.key === key ? cur.c : 'name';
      mutate(() => { const list = spec.list(); list.splice(Math.max(0, Math.min(idx, list.length)), 0, ...rows); });
      sel = rows.length > 1 || msg ? newSel(key, idx, rows.length) : null;
      cur = { key, i: idx, c };
      if (msg) toast(msg(rows), 'ok', 4000);
      if (!pending) restoreAll();
    }
    function insertRow(key, idx) {
      const spec = specOf(key);
      if (!spec) return;
      insertObjs(key, idx, [spec.make()]);
      if (cur) cur.c = 'name';
    }
    function deleteRows() {
      const r = selRange();
      if (!r || !specOf(sel.key)) return;
      const key = sel.key;
      wantFocus = true;
      const spec = specOf(key);
      const ids = sel.ids.slice().sort((a, b) => b - a);
      // utána a törölt sorok alatt látott sor lesz az aktuális (ha nincs, a fölötte lévő)
      const v = visIdx(key), next = v[v.indexOf(r[1]) + 1] !== undefined ? v[v.indexOf(r[1]) + 1] : v[v.indexOf(r[0]) - 1];
      mutate(() => { const list = spec.list(); for (const k of ids) if (list[k] && !(spec.skip && spec.skip(list[k]))) list.splice(k, 1); });
      sel = null;
      cur = { key, i: next === undefined ? 0 : next - ids.filter((k) => k < next).length, c: cur && cur.key === key ? cur.c : 'name' };
      if (!pending) restoreAll();
    }
    function rowsText(spec, rows) {
      return rows.map((r) => spec.tsv.map((f) => String(r[f] === undefined || r[f] === null ? '' : r[f]).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    }
    function copyRows() {
      const r = selRange();
      const spec = sel && specOf(sel.key);
      if (!r || !spec) return null;
      const rows = clone(sel.ids.map((k) => spec.list()[k]).filter((x) => x && !(spec.skip && spec.skip(x))));
      clip = { text: rowsText(spec, rows), rows };
      return clip;
    }
    function parseTsv(spec, text) {
      const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').filter((l) => l.trim());
      return lines.map((l) => { const cols = l.split('\t'); const o = {}; spec.tsv.forEach((f, i) => { if (cols[i] !== undefined) o[f] = cols[i].trim(); }); return o; });
    }
    // beillesztés: a kijelölt sorok / az aktuális sor alá
    function pasteText(key, text, el) {
      const spec = specOf(key);
      if (!spec) return;
      const norm = (x) => String(x || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
      const multi = /[\t\n]/.test(norm(text));
      let objs = null;
      if (clip && norm(text) === norm(clip.text)) objs = clone(clip.rows);
      else if (multi || sel) objs = parseTsv(spec, text);
      if (!objs) {
        // egyetlen érték: a cellába
        if (!el || el.tagName !== 'INPUT') return;
        setMode(el, 'edit');
        el.value = String(text).trim();
        commit(el);
        return;
      }
      const n = listOf(key).length;
      const r = selRange();
      const idx = r && sel.key === key ? r[1] + 1 : cur && cur.key === key ? Math.min(cur.i + 1, n) : n;
      insertObjs(key, idx, objs, (rows) => `${rows.length} sor beillesztve` + (rows.length ? ` (${rows[0].name}${rows.length > 1 ? ' … ' + rows[rows.length - 1].name : ''}).` : '.'));
    }
    const navCell = (e) => { const el = e.target.closest && e.target.closest('[data-c]'); return el && el.dataset.gm === 'nav' && el.closest('tr[data-gk]') ? el : null; };
    function onCopy(e) {
      const el = navCell(e);
      if (!el) return;
      e.preventDefault();
      const c = copyRows();
      e.clipboardData.setData('text/plain', c ? c.text : (el.value !== undefined ? el.value : el.textContent));
      if (c) toast(`${c.rows.length} sor másolva (Ctrl+V: beillesztés az aktuális sor alá).`, 'ok', 2500);
    }
    function onCut(e) {
      const el = navCell(e);
      if (!el || !sel) return;
      e.preventDefault();
      const c = copyRows();
      if (!c) return;
      e.clipboardData.setData('text/plain', c.text);
      deleteRows();
    }
    function onPaste(e) {
      const el = navCell(e);
      if (!el) return;
      e.preventDefault();
      pasteText(el.closest('tr[data-gk]').dataset.gk, e.clipboardData.getData('text/plain'), el);
    }
    function menuCopy(cut) {
      const c = copyRows();
      if (!c) return;
      try { navigator.clipboard.writeText(c.text).catch(() => {}); } catch (x) { /* nincs vágólap-hozzáférés */ }
      if (cut) deleteRows(); else toast(`${c.rows.length} sor másolva.`, 'ok', 2000);
    }
    function menuPaste(key) {
      if (clip) { pasteText(key, clip.text); return; }
      try {
        navigator.clipboard.readText().then((t) => { if (t) pasteText(key, t); }).catch(() => toast('A vágólap nem olvasható – használd a Ctrl+V-t.', 'err'));
      } catch (x) { toast('A vágólap nem olvasható – használd a Ctrl+V-t.', 'err'); }
    }
    function onContext(e) {
      const tr = e.target.closest('tr[data-gk]');
      if (!tr) return;
      const el = e.target.closest('[data-c]');
      if (el && el.dataset.gm === 'edit') return;   // szerkesztés közben a böngésző saját menüje (szöveg másolása)
      e.preventDefault(); e.stopPropagation();
      const key = tr.dataset.gk;
      const spec = specOf(key);
      if (!spec) return;
      const n = listOf(key).length;
      const i = isNew(tr) ? n : +tr.dataset.gi;
      if (!isNew(tr)) {
        const r = selRange();
        if (!r || sel.key !== key || !sel.ids.includes(i)) { sel = mkSel(key, i, i); markSel(); }
      }
      cur = { key, i, c: (el && el.dataset.c) || 'name' };
      const r = selRange();
      const cnt = r && sel.key === key ? sel.ids.length : 0;
      ctxMenu(e.clientX, e.clientY, [
        { l: 'Sor beszúrása fölé', k: 'Insert', f: () => insertRow(key, r ? r[0] : i) },
        { l: 'Sor beszúrása alá', k: 'Shift+Insert', f: () => insertRow(key, r ? r[1] + 1 : Math.min(i + 1, n)) },
        '-',
        { l: cnt > 1 ? `Kivágás (${cnt} sor)` : 'Kivágás', k: 'Ctrl+X', dis: !cnt, f: () => menuCopy(true) },
        { l: cnt > 1 ? `Másolás (${cnt} sor)` : 'Másolás', k: 'Ctrl+C', dis: !cnt, f: () => menuCopy(false) },
        { l: 'Beillesztés az aktuális sor alá', k: 'Ctrl+V', f: () => menuPaste(key) },
        '-',
        { l: cnt > 1 ? `Törlés (${cnt} sor)` : 'Sor törlése', k: 'Del', dis: !cnt, f: () => deleteRows() },
      ]);
    }

    // ---------------------------------------------------------------- kitöltő fogantyú
    let fillEl = null;
    function removeFill() { if (fillEl) { fillEl.remove(); fillEl = null; } }
    function showFill(el, tr) {
      removeFill();
      const spec = specOf(tr.dataset.gk);
      if (!spec || !spec.fillCol || el.dataset.c !== spec.fillCol || isNew(tr)) return;
      fillEl = h('div', { class: 'g-fill', title: 'Húzd lefelé: sorszámozott másolatok (pl. BE_1 → BE_2, BE_3 …)' });
      el.closest('td').append(fillEl);
    }
    function startFill(e) {
      const td = e.target.closest('td');
      const tr = td.closest('tr[data-gk]');
      const key = tr.dataset.gk, i = +tr.dataset.gi;
      const spec = specOf(key);
      const src = spec && spec.list()[i];
      if (!src) return;
      const ghost = h('div', { class: 'g-fill-ghost' });
      const label = h('div', { class: 'g-fill-label' });
      document.body.append(ghost, label);
      const ed = document.getElementById('editor');
      fillDrag = { n: 0 };
      let lastY = e.clientY, timer = null;
      const names = (n) => nextNames(src.name, n, spec.usedNames());
      const upd = () => {
        const r = tr.getBoundingClientRect();
        const rowH = r.height || 28;
        const n = Math.max(0, Math.min(500, Math.round((lastY - r.bottom) / rowH)));
        fillDrag.n = n;
        const tdr = td.getBoundingClientRect();
        Object.assign(ghost.style, { left: tdr.left + 'px', top: r.bottom + 'px', width: tdr.width + 'px', height: (n * rowH) + 'px', display: n ? '' : 'none' });
        const nm = n ? names(n) : [];
        label.textContent = n ? `+${n}: ${nm[0]}${n > 1 ? ' … ' + nm[n - 1] : ''}` : '';
        Object.assign(label.style, { left: (tdr.right + 8) + 'px', top: Math.min(window.innerHeight - 24, lastY - 10) + 'px', display: n ? '' : 'none' });
      };
      // automatikus görgetés a szerkesztő alja / teteje közelében (vagy azon túl); a sebesség a távolsággal nő.
      // A tábla vége után ideiglenes alsó kitöltés (padding) ad helyet, hogy a görgetés a meglévő sorokon túl is menjen.
      const pad0 = ed.style.paddingBottom;
      let extra = 0;
      const auto = () => {
        const er = ed.getBoundingClientRect();
        const bot = Math.min(er.bottom, window.innerHeight);
        const zone = 36;
        if (lastY > bot - zone) {
          const step = Math.min(60, 6 + Math.round((lastY - (bot - zone)) / 2));
          if (ed.scrollTop + ed.clientHeight + step > ed.scrollHeight) { extra += step; ed.style.paddingBottom = extra + 'px'; }
          ed.scrollTop += step; upd();
        } else if (lastY < er.top + zone) {
          const step = Math.min(60, 6 + Math.round((er.top + zone - lastY) / 2));
          ed.scrollTop -= step; upd();
        }
      };
      const onMove = (ev) => { lastY = ev.clientY; upd(); };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseup', onUp, true);
        clearInterval(timer);
        ghost.remove(); label.remove();
        ed.style.paddingBottom = pad0;
        const n = fillDrag.n;
        fillDrag = null;
        if (n > 0) fillRows(key, i, n);
        else removeFill();
      };
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
      timer = setInterval(auto, 40);
      upd();
    }
    function fillRows(key, i, n) {
      const spec = specOf(key);
      const src = spec && spec.list()[i];
      if (!src) return;
      const nm = nextNames(src.name, n, spec.usedNames());
      const rows = nm.map((name, k) => { const r = clone(src); r.name = name; if (spec.fillExtra) spec.fillExtra(r, src, k + 1); return r; });
      wantFocus = true;
      mutate(() => spec.list().splice(i + 1, 0, ...rows));
      sel = newSel(key, i + 1, rows.length);
      cur = { key, i: i + rows.length, c: spec.fillCol };
      toast(`${rows.length} változó létrehozva: ${rows[0].name}${rows.length > 1 ? ' … ' + rows[rows.length - 1].name : ''}.`, 'ok', 4000);
      if (!pending) restoreAll();
    }

    // ---------------------------------------------------------------- címválasztó (PLC-változók)
    // terület (bemenet / kimenet / memória), bájt és bit; I/Q-nál a PLC lábai a mostani használattal
    let addrPop = null;
    function closeAddrPop() { if (addrPop) { addrPop(); addrPop = null; } }
    function addrPicker(anchor, opts) {
      // opts: { addr, type, pins: [{ addr, label }], usedBy(addrText) → név, free(area, type), onSet(text) }
      closeAddrPop();
      const size = T.TYPE_SIZE[T.TYPE_BY_NAME[opts.type]] || 0;
      const isBit = size === 0;
      const cur0 = T.parseAddress(opts.addr);
      let area = cur0 && cur0.area !== undefined && cur0.area <= 2 ? cur0.area : 0;
      const L = () => 'IQM'[area];
      const byteI = h('input', { type: 'number', class: 'ap-byte', min: 0, step: isBit ? 1 : size, value: cur0 && cur0.area === area ? cur0.offset : 0 });
      const bitI = h('input', { type: 'number', class: 'ap-bit', min: 0, max: 7, step: 1, value: cur0 && cur0.area === area ? cur0.bit : 0 });
      const prev = h('div', { class: 'ap-prev' });
      const pinBox = h('div', { class: 'ap-pins' });
      const pre = { 1: 'B', 2: 'W', 4: 'D' }[size] || '';
      const text = () => {
        const b = Math.max(0, parseInt(byteI.value, 10) || 0);
        return isBit ? `%${L()}${b}.${Math.max(0, Math.min(7, parseInt(bitI.value, 10) || 0))}` : `%${L()}${pre}${b}`;
      };
      const setFrom = (t) => { const a = T.parseAddress(t); if (!a) return; byteI.value = a.offset; bitI.value = a.bit; upd(); };
      const okB = h('button', { class: 'btn pri ap-ok' }, 'OK');
      const upd = () => {
        const t = text();
        const a = T.parseAddress(t);
        const over = !a || a.offset + (a.width || 1) > T.AREA_SIZE[area];
        const who = !over && opts.usedBy(t);
        prev.className = 'ap-prev' + (over ? ' err' : who ? ' warn' : '');
        prev.textContent = over ? `${t} – kívül esik a(z) ${['bemeneti', 'kimeneti', 'memória'][area]} területen.` : who ? `${t} – már használja: ${who}` : `${t}  (${opts.type})`;
        okB.disabled = over;
        areaBtns.forEach((b, k) => b.classList.toggle('pri', k === area));
        pinBox.innerHTML = '';
        const pins = opts.pins.filter((p) => { const pa = T.parseAddress(p.addr); return pa && pa.area === area && (pa.width || 0) === size; });
        if (area < 2) {
          pinBox.append(h('div', { class: 'ap-ph' }, area === 0 ? 'A PLC bemenetei' : 'A PLC kimenetei'));
          if (!pins.length) pinBox.append(h('div', { class: 'hint', style: { padding: '2px 4px' } }, `Nincs ${opts.type} típusú ${area === 0 ? 'bemeneti' : 'kimeneti'} láb a lábkiosztásban.`));
          pins.forEach((p) => {
            const u = opts.usedBy(p.addr);
            pinBox.append(h('button', { class: 'ap-pin' + (p.addr === t ? ' on' : '') + (u ? ' used' : ''), 'data-addr': p.addr, onclick: () => setFrom(p.addr) },
              h('b', {}, p.addr), h('span', {}, p.label), h('span', { class: 'u' }, u || 'szabad')));
          });
        }
      };
      const areaBtns = ['Bemenet (I)', 'Kimenet (Q)', 'Memória (M)'].map((l, k) => h('button', { class: 'btn', 'data-area': 'IQM'[k], onclick: () => {
        if (area === k) return;
        area = k;
        setFrom(opts.free(area, opts.type) || (isBit ? `%${L()}0.0` : `%${L()}${pre}0`));
      } }, l));
      const pop = h('div', { class: 'addr-pop', onmousedown: (e) => e.stopPropagation(), onclick: (e) => e.stopPropagation() },
        h('div', { class: 'ap-h' }, 'Cím – ' + opts.type),
        h('div', { class: 'ap-areas' }, areaBtns),
        h('div', { class: 'ap-row' }, h('label', {}, h('span', {}, 'Bájt'), byteI), isBit ? h('label', {}, h('span', {}, 'Bit'), bitI) : null,
          h('button', { class: 'btn', title: 'Az első szabad cím ezen a területen', onclick: () => setFrom(opts.free(area, opts.type)) }, 'Első szabad')),
        prev, pinBox,
        h('div', { class: 'ap-f' }, h('button', { class: 'btn', onclick: () => done(true) }, 'Mégse'), okB));
      const apply = () => { const t = text(); if (okB.disabled) return; done(false); if (t !== opts.addr) opts.onSet(t); };
      okB.onclick = apply;
      [byteI, bitI].forEach((x) => x.addEventListener('input', upd));
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(true); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); apply(); }
      };
      const onDoc = (e) => { if (!pop.contains(e.target)) done(true); };
      function done(cancel) {
        pop.remove();
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('mousedown', onDoc, true);
        addrPop = null;
        if (opts.onClose) opts.onClose(cancel);
      }
      document.body.append(pop);
      const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
      pop.style.left = Math.max(4, Math.min(r.left, window.innerWidth - pr.width - 6)) + 'px';
      pop.style.top = (r.bottom + 3 + pr.height > window.innerHeight ? Math.max(4, r.top - pr.height - 3) : r.bottom + 3) + 'px';
      document.addEventListener('keydown', onKey, true);
      setTimeout(() => document.addEventListener('mousedown', onDoc, true), 0);
      addrPop = () => done(true);
      upd();
      setTimeout(() => byteI.focus(), 20);
    }

    // ---------------------------------------------------------------- eszköztár
    function toolbar(key) {
      const target = () => {
        const spec = specOf(key);
        if (!spec) return null;
        const n = listOf(key).length;
        const r = selRange();
        if (r && sel.key === key) return { above: r[0], below: r[1] + 1 };
        if (cur && cur.key === key) return { above: Math.min(cur.i, n), below: Math.min(cur.i + 1, n) };
        return { above: n, below: n };
      };
      return h('span', { class: 'g-tools' },
        h('button', { class: 'tb', 'data-g': 'ins-above', title: 'Új sor az aktuális (kijelölt) sor fölé – Insert', onmousedown: (e) => e.preventDefault(), onclick: () => { const t = target(); if (t) insertRow(key, t.above); } }, '⤒ Sor fölé'),
        h('button', { class: 'tb', 'data-g': 'ins-below', title: 'Új sor az aktuális (kijelölt) sor alá – Shift+Insert', onmousedown: (e) => e.preventDefault(), onclick: () => { const t = target(); if (t) insertRow(key, t.below); } }, '⤓ Sor alá'),
        h('span', { class: 'hint g-help', title: 'Enter: cella szerkesztése / kilépés · nyilak, Tab: lépés · gépelés: felülírás · Esc: elvetés\nSorszámra kattintva (Shift: több) sor kijelölése · Ctrl+C / Ctrl+X / Ctrl+V: sorok másolása, kivágása, beillesztése (Excelből is) · Del: törlés\nA név cella jobb alsó sarkában lévő négyzetet lehúzva sorszámozott másolatok készülnek (BE_1 → BE_2, BE_3 …)\nJobb klikk: sor beszúrása fölé / alá' }, 'ⓘ Billentyűk'));
    }

    return { attach, toolbar, focus: (el) => focusEl(el, 'nav'), addrPicker, closeAddrPop, nextNames, get state() { return { cur, sel, clip }; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
