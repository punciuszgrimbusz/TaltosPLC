/*
 * TaltosPLC Studio – húzható oszlopszélességek minden fejléces táblázatban
 *
 * Nem kell a táblázatokat egyenként bekötni: a modul a megjelenő `table.grid` / `table.net-tab` elemeket figyeli.
 * A szélesség táblázatfajtánként (a fejléc feliratai szerint) a böngészőben marad meg, a projektfájlba nem kerül.
 */
(function () {
  'use strict';
  const KEY = 'taltosplc.cols.v1';
  const SEL = 'table.grid, table.net-tab';
  const MIN = 28, MAX = 2000, EDGE = 5;

  window.TPLC_COLS = function (env) {
    const { h, ctxMenu, headMenu } = env;
    let store = {};
    try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* megtelt vagy tiltott tároló */ } };
    const clamp = (w) => Math.round(Math.max(MIN, Math.min(MAX, w)));

    const headRow = (t) => (t.tHead && t.tHead.rows.length === 1 ? t.tHead.rows[0] : null);
    const kindOf = (t) => { const r = headRow(t); return r ? [...r.cells].map((c) => c.textContent.trim()).join('|') : ''; };
    // a látható oszlopok (összevont fejléccella több oszlop); a kulcs a felirat + sorszám, így elrejtett oszlop mellett is érvényes
    function colsOf(t) {
      const out = [], seen = {};
      for (const th of headRow(t).cells) {
        for (let i = 0; i < th.colSpan; i++) {
          const label = th.textContent.trim();
          seen[label] = (seen[label] || 0) + 1;
          if (getComputedStyle(th).display !== 'none') out.push({ key: label + '#' + seen[label], th, part: i });
        }
      }
      return out;
    }
    const naturalOf = (c) => c.th.getBoundingClientRect().width / c.th.colSpan;

    function clear(t) {
      const cg = t.querySelector(':scope > colgroup.cw-cols');
      if (cg) cg.remove();
      t.classList.remove('cw');
      t.style.width = '';
      if (t.parentElement) t.parentElement.classList.remove('cw-host');
    }
    function apply(t) {
      const r = headRow(t);
      if (!r) return;
      const w = store[kindOf(t)];
      if (!w) { if (t.classList.contains('cw')) clear(t); return; }
      const cols = colsOf(t);
      if (!cols.length) return;
      if (cols.some((c) => !w[c.key])) {   // most látszik először ez az oszlop: a saját természetes szélességével indul
        clear(t);
        for (const c of cols) if (!w[c.key]) w[c.key] = clamp(naturalOf(c) || 100);
      }
      let cg = t.querySelector(':scope > colgroup.cw-cols');
      if (!cg) { cg = h('colgroup', { class: 'cw-cols' }); t.prepend(cg); }
      while (cg.children.length > cols.length) cg.lastChild.remove();
      while (cg.children.length < cols.length) cg.append(h('col'));
      let sum = 0;
      cols.forEach((c, i) => { cg.children[i].style.width = w[c.key] + 'px'; sum += w[c.key]; });
      t.style.width = sum + 'px';
      t.classList.add('cw');
      host(t, sum);
    }
    // a keretes táblázat (blokk-interfész, tulajdonságok) a saját keretében görgethető, ha nem fér ki; a többit a szerkesztő görgeti
    function host(t, sum) {
      const p = t.parentElement;
      if (!p) return;
      p.classList.remove('cw-host');
      if ((p.matches('.iface') || getComputedStyle(headRow(t).cells[0]).position === 'static') && getComputedStyle(p).overflowX === 'visible' && sum > p.clientWidth + 1) p.classList.add('cw-host');
    }
    window.addEventListener('resize', () => { for (const t of document.querySelectorAll('table.cw')) host(t, parseFloat(t.style.width)); });
    const applyKind = (kind) => { for (const t of document.querySelectorAll(SEL)) if (kindOf(t) === kind) apply(t); };
    // első állításkor minden oszlop a mostani szélességén rögzül, hogy csak a húzott változzon
    function widthsOf(t) {
      const kind = kindOf(t);
      if (!store[kind]) {
        const w = {};
        for (const c of colsOf(t)) w[c.key] = clamp(naturalOf(c));
        store[kind] = w;
      }
      return store[kind];
    }

    // ---- a tartalomhoz igazítás (dupla kattintás az oszlophatáron)
    const cv = document.createElement('canvas').getContext('2d');
    function contentWidth(n) {
      if (n.nodeType === 3) {
        if (!n.data.trim()) return 0;
        const cs = getComputedStyle(n.parentElement);
        cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        return cv.measureText(n.data).width;
      }
      if (n.nodeType !== 1) return 0;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.position === 'absolute') return 0;
      const pad = ['paddingLeft', 'paddingRight', 'marginLeft', 'marginRight', 'borderLeftWidth', 'borderRightWidth'].reduce((s, k) => s + (parseFloat(cs[k]) || 0), 0);
      if (n.tagName === 'INPUT' && /^(checkbox|radio|color|range)$/.test(n.type)) return n.offsetWidth + pad;
      if (n.tagName === 'INPUT' || n.tagName === 'SELECT') {
        const txt = n.tagName === 'SELECT' ? (n.selectedOptions[0] ? n.selectedOptions[0].textContent : '') : n.value || n.placeholder;
        cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        return cv.measureText(txt).width + pad + (n.tagName === 'SELECT' || n.type === 'number' ? 22 : 4);
      }
      if (n instanceof SVGElement || n.tagName === 'IMG') return n.getBoundingClientRect().width + pad;
      const kids = [...n.childNodes].map(contentWidth).filter((x) => x > 0);
      return kids.reduce((a, b) => a + b, pad) + Math.max(0, kids.length - 1) * (parseFloat(cs.columnGap) || 0);
    }
    function fit(t, idx) {
      const w = widthsOf(t), c = colsOf(t)[idx];
      let best = c.th.colSpan === 1 ? contentWidth(c.th) + (c.th.classList.contains('sortable') ? 14 : 0) : 0;
      for (const tb of t.tBodies) for (const tr of tb.rows) {
        let i = 0;
        for (const td of tr.cells) {
          if (getComputedStyle(td).display === 'none') continue;
          if (i === idx && td.colSpan === 1) best = Math.max(best, contentWidth(td));
          i += td.colSpan;
          if (i > idx) break;
        }
      }
      w[c.key] = clamp(best + 4);
    }

    // ---- egér
    // az oszlophatár a mutató alatt: { t, idx } – idx az a látható oszlop, amelynek a jobb széle húzható
    function edgeAt(e) {
      const th = e.target.closest && e.target.closest('thead th');
      const t = th && th.closest(SEL);
      if (!t || !headRow(t)) return null;
      const r = th.getBoundingClientRect(), cols = colsOf(t);
      const first = cols.findIndex((c) => c.th === th);
      if (r.right - e.clientX <= EDGE) return { t, idx: first + th.colSpan - 1 };
      if (e.clientX - r.left <= EDGE && first > 0) return { t, idx: first - 1 };
      return null;
    }
    const line = h('div', { class: 'cw-line' });
    function showLine(t, idx, full) {
      const c = colsOf(t)[idx];
      if (!c) { line.remove(); return; }
      const r = c.th.getBoundingClientRect(), tr = t.getBoundingClientRect();
      const box = t.closest('#editor, .cbody, .ibody, .mb');
      const bottom = full ? Math.min(tr.bottom, box ? box.getBoundingClientRect().bottom : window.innerHeight) : r.bottom;
      Object.assign(line.style, { left: (r.right - 1) + 'px', top: r.top + 'px', height: Math.max(0, bottom - r.top) + 'px' });
      if (!line.isConnected) document.body.append(line);
    }
    const hideHover = () => { line.remove(); document.body.classList.remove('cw-over'); };
    let drag = null, hot = false;

    document.addEventListener('mousemove', (e) => {
      if (drag) return;
      const ed = e.buttons ? null : edgeAt(e);
      if (ed) { hot = true; document.body.classList.add('cw-over'); showLine(ed.t, ed.idx, false); } else if (hot) { hot = false; hideHover(); }
    }, true);

    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || drag) return;
      const ed = edgeAt(e);
      if (!ed) return;
      e.preventDefault(); e.stopPropagation();
      const kind = kindOf(ed.t), key = colsOf(ed.t)[ed.idx].key, x0 = e.clientX;
      let w0 = 0, tab = ed.t;
      drag = true;
      document.body.classList.add('resizing-v');
      showLine(tab, ed.idx, true);
      const mv = (ev) => {
        if (!w0) { if (Math.abs(ev.clientX - x0) < 2) return; w0 = widthsOf(tab)[key]; }
        store[kind][key] = clamp(w0 + ev.clientX - x0);
        applyKind(kind);
        if (!tab.isConnected) tab = [...document.querySelectorAll(SEL)].find((t) => kindOf(t) === kind) || tab;   // közben újrarajzolták
        showLine(tab, ed.idx, true);
      };
      const up = () => {
        document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true);
        window.removeEventListener('blur', up);
        drag = null; hot = false;
        document.body.classList.remove('resizing-v'); hideHover();
        if (w0) save();
        // a húzás végi kattintás ne jusson a táblázat vagy a párbeszédablak kezelőihez
        const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        document.addEventListener('click', eat, true);
        setTimeout(() => document.removeEventListener('click', eat, true), 0);
      };
      document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
      window.addEventListener('blur', up);
    }, true);

    document.addEventListener('dblclick', (e) => {
      const ed = edgeAt(e);
      if (!ed) return;
      e.preventDefault(); e.stopPropagation();
      fit(ed.t, ed.idx); applyKind(kindOf(ed.t)); save();
    }, true);

    document.addEventListener('contextmenu', (e) => {
      const th = e.target.closest && e.target.closest('thead th');
      const t = th && th.closest(SEL);
      if (!t || !headRow(t)) return;
      e.preventDefault(); e.stopPropagation();
      const kind = kindOf(t), idx = colsOf(t).findIndex((c) => c.th === th);
      ctxMenu(e.clientX, e.clientY, [
        ...(headMenu ? headMenu(t, th) : []),
        { head: 'Oszlopszélesség' },
        { l: 'Oszlop a tartalomhoz igazítása', k: 'dupla katt. a határon', f: () => { fit(t, idx); applyKind(kind); save(); } },
        { l: 'Minden oszlop a tartalomhoz', f: () => { colsOf(t).forEach((c, i) => fit(t, i)); applyKind(kind); save(); } },
        { l: 'Eredeti oszlopszélességek', dis: !store[kind], f: () => { delete store[kind]; applyKind(kind); save(); } },
      ]);
    }, true);

    // ---- az új (újrarajzolt) táblázatok még a kirajzolás előtt megkapják a szélességüket
    new MutationObserver((list) => {
      if (!Object.keys(store).length) return;
      if (!list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1))) return;
      for (const t of document.querySelectorAll('table.grid:not(.cw), table.net-tab:not(.cw)')) apply(t);
    }).observe(document.body, { childList: true, subtree: true });
    return { apply };
  };
})();
