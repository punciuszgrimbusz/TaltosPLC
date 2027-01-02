/*
 * TaltosPLC Studio – táblázatok rendezése az oszlopcímre kattintva (Studio 0.35.0, a felhasználó kérésére)
 *
 * 1. kattintás: növekvő, 2.: csökkenő, 3.: az eredeti sorrend (ipari minta). Csak a nézet változik: a sorok a data-gi / az
 * eseménykezelőik szerint továbbra is a modell eredeti elemeire mutatnak, ezért a DB-k és a blokk-interfész címei sem mozdulnak.
 * Bekötés: sortT(table, kulcs, opts) – rajzoláskor, a kész táblázatra. opts.only = a rendezhető oszlopok feliratai (alap: mind),
 * opts.live = további, élő értéket mutató oszlop (nem rendezhető), opts.child = a fölötte lévő sorhoz tartozó sorok választója.
 */
(function () {
  'use strict';
  window.TPLC_SORT = function (env) {
    const { T } = env;
    const state = new Map();   // kulcs → { col: felirat, dir: 1 | -1 } – a böngészőlap bezárásáig
    const coll = new Intl.Collator('hu', { numeric: true, sensitivity: 'base' });
    const CHILD = '.arr-el, .st-mem, .st-add';
    const SKIP = ['', 'Megfigyelt érték'];   // élő értékre nem rendezünk: megfigyelés közben ugrálnának a sorok
    const head = (t) => t.tHead.rows[0];
    const labelOf = (th) => th.textContent.trim();

    function textOf(td) {
      if (!td) return '';
      const arr = td.querySelector('button.arr-type');
      if (arr) return arr.textContent;
      const sels = [...td.querySelectorAll('select')], inp = td.querySelector('input');
      if (sels.length) return sels.map((s) => (s.value === '' || s.selectedIndex < 0 ? '' : s.options[s.selectedIndex].textContent)).join(' ').trim();
      if (inp) return inp.type === 'checkbox' ? (inp.checked ? '1' : '0') : inp.value;
      return td.textContent;
    }
    // [osztály, számok…] vagy [2, szöveg]: számok és idők, utánuk címek (terület, bájt, bit), végül szövegek; üres = null
    function keyOf(raw) {
      const s = raw.replace(/["#]/g, (c, i) => (c === '#' && i > 0 ? c : '')).trim();
      if (!s || /^[–—-]$/.test(s)) return null;
      let m = /^([-+]?\d+(?:[.,]\d+)?)(?:\s*(?:ms|s|%|bájt))?$/i.exec(s);
      if (m) return [0, parseFloat(m[1].replace(',', '.'))];
      m = /^16#([\da-f_]+)$/i.exec(s);
      if (m) return [0, parseInt(m[1].replace(/_/g, ''), 16)];
      const ms = T.parseTime(s);
      if (typeof ms === 'number') return [0, ms];
      m = /^%(?:DB(\d+)\.DB|([IQM]))([XBWD]?)(\d+)(?:\.(\d))?/i.exec(s);
      if (m) return [1, m[1] ? 3 : 'IQM'.indexOf(m[2].toUpperCase()), +(m[1] || 0), +m[4], m[5] === undefined ? -1 : +m[5], 'XBWD'.indexOf((m[3] || 'X').toUpperCase())];
      return [2, s];
    }
    function cmp(a, b) {
      if (a[0] === 2 && b[0] === 2) return coll.compare(a[1], b[1]);
      for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    }

    // a rajzolás eredeti sorrendjéből dolgozik; szakaszcím, összevont és „új sor” a helyén marad, a tömbelemek a változójukkal mennek
    function order(t) {
      const o = t._sort, st = state.get(o.key), ths = [...head(t).cells];
      const ci = st ? ths.findIndex((th) => labelOf(th) === st.col) : -1;
      ths.forEach((th, i) => {
        const on = i === ci;
        th.classList.toggle('srt', on);
        if (on) th.setAttribute('aria-sort', st.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
      });
      const hidden = ci >= 0 && ths[ci].classList.contains('off') && t.classList.contains('db-opt');
      const out = [];
      let seg = [];
      const flush = () => {
        seg.forEach((g) => { g.key = keyOf(textOf(g.rows[0].cells[ci])); });
        seg.sort((a, b) => (a.key && b.key ? st.dir * cmp(a.key, b.key) : (a.key ? 0 : 1) - (b.key ? 0 : 1)) || a.i - b.i);
        for (const g of seg) out.push(...g.rows);
        seg = [];
      };
      if (ci < 0 || hidden) out.push(...o.rows);
      else {
        o.rows.forEach((tr, i) => {
          if (tr.matches(o.child) && seg.length) seg[seg.length - 1].rows.push(tr);
          else if (tr.matches('.sec, .new') || [...tr.cells].some((c) => c.colSpan > 1)) { flush(); out.push(tr); }
          else seg.push({ i, rows: [tr] });
        });
        flush();
      }
      const b = t.tBodies[0];
      if (out.some((tr, i) => b.rows[i] !== tr)) b.append(...out);
    }
    function set(key, col, dir) {
      const a = document.activeElement;
      if (a && a.closest && a.closest('table[data-sort]')) a.blur();   // a félbehagyott cella mentése (újra is rajzolhatja a táblát)
      if (dir) state.set(key, { col, dir }); else state.delete(key);
      for (const t of document.querySelectorAll('table[data-sort]')) if (t._sort && t._sort.key === key) order(t);
    }
    const dirOf = (t, th) => { const s = state.get(t._sort.key); return s && s.col === labelOf(th) ? s.dir : 0; };

    function attach(t, key, opts) {
      opts = opts || {};
      t.dataset.sort = '1';
      t._sort = { key, child: opts.child || CHILD, rows: [...t.tBodies[0].rows] };
      for (const th of head(t).cells) {
        const l = labelOf(th);
        if (SKIP.includes(l) || l === opts.live || (opts.only && !opts.only.includes(l))) continue;
        th.classList.add('sortable');
        th.title = (th.title ? th.title + '\n' : '') + 'Kattintásra rendez: növekvő, csökkenő, eredeti sorrend. Csak a nézet változik, a címek nem.';
        th.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); });
        th.addEventListener('click', () => { const d = dirOf(t, th); set(key, l, d === 1 ? -1 : d === -1 ? 0 : 1); });
      }
      if (state.has(key)) order(t);
      return t;
    }
    // a fejléc helyi menüjének tételei
    function menu(t, th) {
      if (!t._sort || !th.classList.contains('sortable')) return [];
      const key = t._sort.key, l = labelOf(th), d = dirOf(t, th);
      return [{ head: 'Rendezés' },
        { l: 'Növekvő', dis: d === 1, f: () => set(key, l, 1) },
        { l: 'Csökkenő', dis: d === -1, f: () => set(key, l, -1) },
        { l: 'Eredeti sorrend', dis: !state.has(key), f: () => set(key, l, 0) }];
    }
    return { attach, menu };
  };
})();
