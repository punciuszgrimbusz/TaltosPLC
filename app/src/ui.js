/*
 * TaltosPLC Studio - felület (TIA Portal-szerű programozó környezet)
 * Licenc: MIT
 */
(function () {
  'use strict';
  const T = window.TPLC, R = window.TPLC_RENDER, LINK = window.TPLC_LINK, EXAMPLES = window.TPLC_EXAMPLES || [];
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  // ==================================================================
  // DOM-segédek, ikonok
  // ==================================================================
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const svgI = (d, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra || ''}>${d}</svg>`;
  const IC = {
    logo: `<svg viewBox="30 28 196 196"><circle cx="128" cy="126" r="94" fill="#b9851a"/><circle cx="128" cy="126" r="86" fill="#f1d58f"/><g stroke="#17324f" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M128 182V80M128 150H104V128H88M128 150H152V128H168M128 118H110V100H98M128 118H146V100H158M128 182L108 198V206M128 182V206M128 182L148 198V206"/></g><g fill="#17324f"><circle cx="128" cy="72" r="11"/><circle cx="84" cy="128" r="9"/><circle cx="172" cy="128" r="9"/></g><circle cx="80" cy="76" r="10" fill="#c0392b"/><path d="M182 66a12 12 0 1 0 0 20a9 9 0 1 1 0-20z" fill="#17324f"/></svg>`,
    new: svgI('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 12v6M9 15h6"/>'),
    open: svgI('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    save: svgI('<path d="M5 3h11l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 1-2z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
    compile: svgI('<path d="M4 6h10M4 12h7M4 18h7"/><path d="m14 15 3 3 5-6"/>'),
    download: svgI('<rect x="4" y="14" width="16" height="7" rx="1.5"/><path d="M12 3v8m-4-4 4 4 4-4M8 17.5h.01M11 17.5h5"/>'),
    online: svgI('<path d="M7 12h10M4 9v6M20 9v6"/><circle cx="12" cy="12" r="2"/>'),
    offline: svgI('<path d="M4 9v6M20 9v6M7 12h3M14 12h3M3 3l18 18"/>'),
    monitor: svgI('<circle cx="7" cy="14" r="4"/><circle cx="17" cy="14" r="4"/><path d="M11 14h2M3 10l2-5h3M21 10l-2-5h-3"/>'),
    run: svgI('<path d="M7 4v16l13-8z" fill="currentColor"/>'),
    stop: svgI('<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/>'),
    undo: svgI('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo: svgI('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    plc: svgI('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h4M7 13h2M15 9v6M18 9v6"/>'),
    device: svgI('<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'),
    tags: svgI('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M3 14h18M9 4v16"/>'),
    watch: svgI('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    sim: svgI('<path d="M3 21V10l6 4v-4l6 4V4h5v17z"/><path d="M7 17.5h.01M11.5 17.5h.01M16 17.5h.01"/>'),
    hmi: svgI('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><circle cx="8" cy="10.5" r="2"/><path d="M13 9h5M13 12h3"/>'),
    screen: svgI('<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M7 9h4v4H7zM14 9h3M14 12h3"/>'),
    block: svgI('<path d="M5 3v18M19 3v18M5 8h14M5 16h14"/>'),
    folder: svgI('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    add: svgI('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
    net: svgI('<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="3" width="7" height="6" rx="1"/><rect x="8.5" y="15" width="7" height="6" rx="1"/><path d="M6.5 9v3h11V9M12 12v3"/>'),
    diag: svgI('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
    book: svgI('<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h13"/>'),
    trash: svgI('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    zin: svgI('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/>'),
    zout: svgI('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6"/>'),
    hand: svgI('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5V4a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0V11m0-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-3-5a1.5 1.5 0 0 1 2.5-1.6L8 15"/>'),
    moon: svgI('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
    sun: svgI('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    sensor: svgI('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 7v6"/><circle cx="12" cy="15" r="2"/><path d="M9 7h1M9 10h1"/>'),
    wifi: svgI('<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1.2" fill="currentColor"/>'),
    chip: svgI('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4"/><circle cx="12" cy="12" r="3"/>'),
  };
  // Projektfa színes ikonjai (Studio 0.16.1 – a felhasználó kérésére, 2026-12-20: „a projektfában minden ikon egyszínű”).
  // Saját rajzolású, kétszínű (kitöltés + kontúr) ikonok rögzített színekkel, hogy világos és sötét módban is jól látsszanak.
  const tiSvg = (d) => `<svg viewBox="0 0 24 24" class="tic" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const TI = {
    project: tiSvg('<rect x="3" y="3" width="18" height="18" rx="3" fill="#2d6cb5"/><path d="M7 8h10M7 12h10M7 16h6" stroke="#fff" stroke-width="1.8" fill="none"/><circle cx="17" cy="16" r="1.8" fill="#f2c14e"/>'),
    folder: tiSvg('<path d="M2.5 6.5a1.5 1.5 0 0 1 1.5-1.5h5l2 2h9a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z" fill="#e5a93a"/><path d="M2.5 9.5h19v8.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z" fill="#f6c560"/>'),
    folderOpen: tiSvg('<path d="M2.5 6.5a1.5 1.5 0 0 1 1.5-1.5h5l2 2h8a1.5 1.5 0 0 1 1.5 1.5V10H2.5z" fill="#e5a93a"/><path d="M2.5 18.5V8.5L5 10h17l-2.6 8.6a1.5 1.5 0 0 1-1.4 1H4a1.5 1.5 0 0 1-1.5-1.1z" fill="#f6c560"/>'),
    add: tiSvg('<circle cx="12" cy="12" r="9" fill="#22a35a"/><path d="M12 7.5v9M7.5 12h9" stroke="#fff" stroke-width="2.2" fill="none"/>'),
    net: tiSvg('<path d="M6.5 9v3h11V9M12 12v3" stroke="#22a35a" stroke-width="2" fill="none"/><rect x="2.5" y="3" width="8" height="6" rx="1.3" fill="#2d6cb5"/><rect x="13.5" y="3" width="8" height="6" rx="1.3" fill="#2d6cb5"/><rect x="8" y="15" width="8" height="6" rx="1.3" fill="#3f8ae0"/>'),
    plc: tiSvg('<rect x="3" y="3" width="18" height="18" rx="2" fill="#4b5d73"/><rect x="5" y="5" width="14" height="3" rx=".6" fill="#c9d3de"/><rect x="5" y="16" width="14" height="3" rx=".6" fill="#c9d3de"/><circle cx="7.5" cy="12" r="1.6" fill="#3ddc78"/><circle cx="11.5" cy="12" r="1.6" fill="#f2c14e"/><path d="M15 12h3" stroke="#9fb0c2" stroke-width="1.6"/>'),
    device: tiSvg('<path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3" stroke="#c99a2e" stroke-width="1.8" fill="none"/><rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="#3a4a5e"/><rect x="9" y="9" width="6" height="6" rx="1" fill="#6f87a3"/>'),
    diag: tiSvg('<rect x="2.5" y="4" width="19" height="16" rx="2.5" fill="#fde3e6"/><path d="M4.5 12h3.5l2.2-5 3.6 10 2.2-5h3.5" stroke="#d8374d" stroke-width="2" fill="none"/>'),
    online: tiSvg('<rect x="2.5" y="8" width="5" height="8" rx="1.2" fill="#2d6cb5"/><rect x="16.5" y="8" width="5" height="8" rx="1.2" fill="#2d6cb5"/><path d="M7.5 12h9" stroke="#22a35a" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="#f2c14e"/>'),
    tags: tiSvg('<rect x="3" y="3.5" width="18" height="17" rx="2" fill="#e8f0fb"/><path d="M3 5.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2V8H3z" fill="#2d7be0"/><path d="M3 13h18M9 8v12.5" stroke="#8fb3e3" stroke-width="1.4" fill="none"/><rect x="3" y="3.5" width="18" height="17" rx="2" fill="none" stroke="#2d7be0" stroke-width="1.4"/>'),
    udt: tiSvg('<rect x="3" y="3.5" width="18" height="17" rx="2" fill="#efe7fb"/><path d="M10 7c-2 0-2 1-2 2.5S7.5 12 6.5 12c1 0 1.5 1 1.5 2.5S8 17 10 17M14 7c2 0 2 1 2 2.5s.5 2.5 1.5 2.5c-1 0-1.5 1-1.5 2.5S16 17 14 17" stroke="#7b5cd6" stroke-width="1.8" fill="none"/><rect x="3" y="3.5" width="18" height="17" rx="2" fill="none" stroke="#7b5cd6" stroke-width="1.4"/>'),
    watch: tiSvg('<path d="M1.8 12S5.5 5 12 5s10.2 7 10.2 7-3.7 7-10.2 7S1.8 12 1.8 12z" fill="#d7f1ee"/><path d="M1.8 12S5.5 5 12 5s10.2 7 10.2 7-3.7 7-10.2 7S1.8 12 1.8 12z" fill="none" stroke="#139a8c" stroke-width="1.6"/><circle cx="12" cy="12" r="3.6" fill="#139a8c"/><circle cx="13.2" cy="10.8" r="1.1" fill="#fff"/>'),
    info: tiSvg('<circle cx="12" cy="12" r="9.5" fill="#3f8ae0"/><path d="M12 11v6" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="7.6" r="1.4" fill="#fff"/>'),
    hmi: tiSvg('<path d="M8.5 21h7M12 17v4" stroke="#6b7c90" stroke-width="2" fill="none"/><rect x="2" y="3.5" width="20" height="14" rx="2" fill="#3a4a5e"/><rect x="4" y="5.5" width="16" height="10" rx="1" fill="#5fb3f5"/><circle cx="8" cy="10.5" r="2" fill="#3ddc78"/><path d="M12.5 9h5M12.5 12h3.5" stroke="#fff" stroke-width="1.6"/>'),
    screen: tiSvg('<rect x="3" y="4.5" width="18" height="15" rx="2" fill="#dff0fd"/><path d="M3 6.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2V8H3z" fill="#3f8ae0"/><rect x="6" y="10.5" width="5" height="5.5" rx="1" fill="#f2c14e"/><path d="M13.5 12h4.5M13.5 15h3" stroke="#3f8ae0" stroke-width="1.6"/><rect x="3" y="4.5" width="18" height="15" rx="2" fill="none" stroke="#3f8ae0" stroke-width="1.3"/>'),
    run: tiSvg('<circle cx="12" cy="12" r="9.5" fill="#22a35a"/><path d="M10 7.5v9l7-4.5z" fill="#fff"/>'),
    sensor: tiSvg('<rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="#e8823a"/><rect x="7.5" y="5" width="9" height="5" rx="1" fill="#fff3e6"/><circle cx="12" cy="15.5" r="2.6" fill="#fff3e6"/><circle cx="12" cy="15.5" r="1.2" fill="#e8823a"/>'),
    tdd: tiSvg('<path d="M5 2.5h9l5 5v14H5z" fill="#fff3e6" stroke="#e8823a" stroke-width="1.5"/><path d="M14 2.5v5h5" fill="#f6c9a3" stroke="#e8823a" stroke-width="1.5"/><path d="M8 12h8M8 15h8M8 18h5" stroke="#e8823a" stroke-width="1.5"/>'),
    // blokkok: típusonként saját szín (OB lila, FB kék, FC zöld, DB borostyán)
    blkColor: { OB: '#7b5cd6', FB: '#2d7be0', FC: '#1d9a55', DB: '#cf8a1d' },
  };
  const LADI = {
    NO: '<svg viewBox="0 0 40 24"><path d="M2 12h13M25 12h13M15 5v14M25 5v14" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
    NC: '<svg viewBox="0 0 40 24"><path d="M2 12h13M25 12h13M15 5v14M25 5v14M16 18l8-12" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
    COIL: '<svg viewBox="0 0 40 24"><path d="M2 12h12M26 12h12M16 5q-4 7 0 14M24 5q4 7 0 14" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
    BOX: '<svg viewBox="0 0 40 24"><path d="M2 12h10M28 12h10" stroke="currentColor" stroke-width="2"/><rect x="12" y="3" width="16" height="18" rx="1" stroke="currentColor" stroke-width="2" fill="none"/><text x="20" y="15" font-size="8" text-anchor="middle" fill="currentColor">??</text></svg>',
    BRANCH: '<svg viewBox="0 0 40 24"><path d="M2 6h36M8 6v12h24V6" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="8" cy="6" r="2" fill="#e3a92b"/></svg>',
    CLOSEBR: '<svg viewBox="0 0 40 24"><path d="M2 18h20V9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M2 6h36" stroke="currentColor" stroke-width="2"/><path d="M18 13l4-7 4 7z" fill="currentColor"/><circle cx="22" cy="6" r="2" fill="#e3a92b"/></svg>',
    OPENBR: '<svg viewBox="0 0 40 24"><path d="M2 6h36M8 6v12h20" stroke="currentColor" stroke-width="2" fill="none"/><path d="M27 14l7 4-7 4z" fill="currentColor"/><circle cx="8" cy="6" r="2" fill="#e3a92b"/></svg>',
    DEL: '<svg viewBox="0 0 40 24"><path d="M14 6h12M17 6V4h6v2M15 6l1 14h8l1-14" stroke="#d64545" stroke-width="2" fill="none"/></svg>',
    NET: '<svg viewBox="0 0 40 24"><path d="M6 3v18M6 12h28" stroke="currentColor" stroke-width="2"/><path d="M26 8v8M22 12h8" stroke="#e3a92b" stroke-width="2.4"/></svg>',
    AND: '<svg viewBox="0 0 40 24"><rect x="12" y="3" width="16" height="18" stroke="currentColor" stroke-width="2" fill="none"/><text x="20" y="15" font-size="10" text-anchor="middle" fill="currentColor">&amp;</text><path d="M2 8h10M2 16h10M28 12h10" stroke="currentColor" stroke-width="2"/></svg>',
    OR: '<svg viewBox="0 0 40 24"><rect x="11" y="3" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"/><text x="20" y="15" font-size="8" text-anchor="middle" fill="currentColor">&gt;=1</text><path d="M2 8h9M2 16h9M29 12h9" stroke="currentColor" stroke-width="2"/></svg>',
    ASSIGN: '<svg viewBox="0 0 40 24"><rect x="14" y="5" width="16" height="14" stroke="currentColor" stroke-width="2" fill="none"/><text x="22" y="15.5" font-size="10" text-anchor="middle" fill="currentColor">=</text><path d="M2 12h12" stroke="currentColor" stroke-width="2"/></svg>',
  };

  function toast(msg, kind, ms) {
    const t = h('div', { class: 'toast ' + (kind || '') }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), ms || (kind === 'err' ? 6000 : 3200));
  }
  function modal(title, body, buttons, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const bg = h('div', { class: 'modal-bg' });
      const close = (v) => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = (e) => {
        if (e.key === 'Escape' && !opts.noEsc) { e.stopPropagation(); close(null); }
        if (e.key === 'Enter' && opts.enter !== undefined && !(e.target.tagName === 'TEXTAREA')) { e.preventDefault(); e.stopPropagation(); close(opts.enter); }
      };
      document.addEventListener('keydown', onKey, true);
      const m = h('div', { class: 'modal', style: opts.width ? { width: opts.width } : null },
        h('div', { class: 'mh' }, title),
        h('div', { class: 'mb' }, body),
        buttons && buttons.length ? h('div', { class: 'mf' }, buttons.map((b) => h('button', { class: 'btn ' + (b.cls || ''), onclick: () => close(b.value) }, b.label))) : null);
      bg.append(m);
      document.body.append(bg);
      if (opts.onOpen) opts.onOpen(m, close);
      const f = opts.focus ? m.querySelector(opts.focus) : m.querySelector('input,select,.btn.pri');
      if (f) setTimeout(() => f.focus(), 30);
    });
  }
  const confirmBox = (title, text, okLabel) => modal(title, h('div', {}, text), [{ label: 'Mégse', value: false }, { label: okLabel || 'OK', value: true, cls: 'pri' }], { enter: true });
  const fmtUs = (us) => us < 10 ? '< 0,01 ms' : us < 1000 ? (us / 1000).toFixed(2).replace('.', ',') + ' ms' : (us / 1000).toFixed(1).replace('.', ',') + ' ms';

  // ==================================================================
  // Állapot
  // ==================================================================
  const S = {
    space: null,       // a választott tér (0.22.0): 'sim' = Gyakorlótér, 'plc' = PLC-tér, null = még a térválasztó látszik
    sol: null,         // a teljes projekt (v2: több eszköz)
    project: null,     // az aktív PLC adatai (device, tags, blocks, watch, hmi) – null, ha nincs PLC
    sims: {},          // PLC-nkénti szimulátor (PLCSIM-példány)
    linkPlc: null,     // melyik PLC-hez tartozik az USB-kapcsolat
    fileHandle: null, fileName: '', dirty: false,
    undo: [], redo: [],
    tabs: [], active: null,
    sel: { net: -1, ids: [] },
    zoom: 1,
    compiled: null, errIds: new Set(),
    target: 'sim',
    link: null, plc: null, port: null,
    selSlot: null,     // kijelölt csomópont { net, sid, idx } – célzott beszúrás / beillesztés
    forces: new Map(), // kényszerített I/Q bitek ('terület|bájt|bit' -> 0/1), a jelzéshez
    monitor: false, snap: null,
    insp: 'info', card: 'instr', toggleMode: false, forceHintShown: false,
    theme: (() => { try { return localStorage.getItem('taltosplc.theme') || 'light'; } catch (e) { return 'light'; } })(),
    log: [], clipboard: null,
    collapsed: new Set(), catOpen: new Set([0, 1, 2]), search: '',
    treeOpen: new Set(['proj']),
    hmiC: null, solErrs: [], errCount: {},
  };
  const NO_SIM = Object.freeze({ vm: null, state: 'STOP', loadedCrc: null, cycleUs: 0, scans: 0, fault: '' });
  function simFor(p) {
    if (!p) return NO_SIM;
    return S.sims[p.id] || (S.sims[p.id] = { vm: null, state: 'STOP', loadedCrc: null, cycleUs: 0, scans: 0, fault: '', next: 0 });
  }
  Object.defineProperty(S, 'sim', { get: () => simFor(S.project) });
  const plcs = () => T.plcsOf(S.sol);
  const plcById = (id) => plcs().find((d) => d.id === id) || null;
  const multi = () => plcs().length > 1;
  function openPlcTree(d) { for (const k of ['plc', 'blocks', 'tagsF', 'watchF', 'hmi', 'scrF']) S.treeOpen.add(d.id + ':' + k); }
  const proj = () => S.project;
  const blockById = (id) => S.project.blocks.find((b) => b.id === id);
  const mainBlock = () => S.project.blocks.find((b) => b.type === 'OB' && b.number === 1) || S.project.blocks[0];
  const blockTab = (b) => 'block:' + b.id;
  const mainTab = () => blockTab(mainBlock());
  const activeBlock = () => (S.active && S.active.startsWith('block:') ? blockById(S.active.slice(6)) : null);
  // A szerkesztett kódblokk (OB/FC/FB); ha DB vagy más fül aktív, a főciklus
  const block = () => { const b = activeBlock(); return b && b.type !== 'DB' ? b : mainBlock(); };
  const inCodeEditor = () => { const b = activeBlock(); return !!b && b.type !== 'DB'; };
  const blockLabel = (b) => `${b.name} [${b.type}${b.number}]`;
  // Az eszközleíróval érkezett blokkok (0.24.0 – a felhasználó kérésére, 2026-12-25): a Rendszerblokkok között vannak, alapból
  // írásvédettek; a szerkesztésüket a Projektbeállítások engedi meg (sol.sysEdit).
  const isLibBlock = (b) => !!(b && b.lib && b.type !== 'DB');
  const isLibInst = (b, list) => !!(b && b.type === 'DB' && b.instanceOf && (list || S.project.blocks).some((x) => isLibBlock(x) && x.type === 'FB' && x.name.toLowerCase() === b.instanceOf.toLowerCase()));
  const isRo = (b) => isLibBlock(b) && !S.sol.sysEdit;
  const activeRo = () => { const b = S.project ? activeBlock() : null; return isRo(b) ? b : null; };
  // a nyelv (LAD/FBD) csak nézet, az váltható
  const roContent = (b) => JSON.stringify(b, (k, v) => (k === 'lang' ? undefined : v));
  let roToastAt = 0;
  const roToast = () => {   // sűrű próbálkozásnál se halmozódjon az üzenet
    if (Date.now() - roToastAt < 3000) return;
    roToastAt = Date.now();
    toast('Írásvédett rendszerblokk. Szerkeszteni a Projekt → Projektbeállítások… ablakban engedélyezheted.', 'err');
  };
  const roStop = () => { if (!activeRo()) return false; roToast(); return true; };
  const findBlockByName = (n) => S.project.blocks.find((b) => b.name.toLowerCase() === String(n || '').toLowerCase());
  const TYPE_ORDER = { OB: 0, FB: 1, FC: 2, DB: 3 };
  const sortedBlocks = () => S.project.blocks.slice().sort((a, b) => (TYPE_ORDER[a.type] - TYPE_ORDER[b.type]) || (a.number - b.number));
  // Operandus-értelmezési környezet: globális változók, DB-k és a blokk lokális változói
  function symCtxFor(b) {
    const c = S.compiled;
    const base = c && c.symCtx ? c.symCtx : { map: T.buildSymbols(S.project.tags).map, dbs: new Map(), dbByNum: new Map(), hw: new Map(T.hwConstsOf(S.sol, S.project).map((x) => [x.name.toLowerCase(), x])) };
    const ifc = c && b && c.ifaces && c.ifaces[b.id];
    // időzítő/számláló példányok ("Példány".Q, .ET …): FB-ben a saját, egyébként a globális példányok
    return Object.assign({}, base, { locals: ifc ? ifc.locals : new Map(), insts: (ifc && ifc.insts) || base.insts });
  }
  function log(type, msg) {
    const d = new Date();
    S.log.unshift({ t: d.toTimeString().slice(0, 8), type, msg });
    if (S.log.length > 200) S.log.pop();
    if (S.insp === 'info') renderInsp();
  }

  // ==================================================================
  // Projekt-módosítás, visszavonás, automatikus mentés
  // ==================================================================
  let autosaveTimer = null;
  // A Studio két tere (0.22.0 – a felhasználó kérésére, 2026-12-25): a nyitott projekt tere, projekt nélkül a kezdőlapon választott
  const practice = () => (S.sol ? S.sol.space : S.space) === 'sim';
  const spaceName = (k) => T.SPACES[k].name;
  function snapUndo() { return JSON.stringify({ sol: S.sol, a: S.project ? S.project.id : null }); }
  function restoreUndo(js) {
    const d = JSON.parse(js);
    S.sol = d.sol;
    S.project = plcById(d.a) || plcs()[0] || null;
    enterSpace();
  }
  // a nyitott projekt teréhez igazodás: a Gyakorlótérben nincs kapcsolat valódi PLC-vel
  function enterSpace() {
    S.space = S.sol.space;
    if (!practice()) return;
    if (S.link) disconnectPlc();
    S.target = 'sim';
  }
  function mutate(fn, opts) {
    opts = opts || {};
    // írásvédett blokk szerkesztése közben: bármelyik úton jönne módosítás, a tartalma nem változhat
    const ro = activeRo(), was = ro && roContent(ro);
    S.undo.push(snapUndo());
    if (S.undo.length > 200) S.undo.shift();
    S.redo = [];
    fn();
    if (ro) {
      const now = S.project && blockById(ro.id);
      if (now && roContent(now) !== was) { restoreUndo(S.undo.pop()); S.sel.ids = []; recompile(); renderAll(); roToast(); return; }
    }
    afterChange(opts);
  }
  function afterChange(opts) {
    opts = opts || {};
    S.dirty = true;
    recompile();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, 600);
    if (opts.render !== false) renderAll(opts.keepEditor);
    else { renderStatus(); renderTree(); renderInsp(); }
  }
  function undo() {
    if (!S.undo.length) return;
    S.redo.push(snapUndo());
    restoreUndo(S.undo.pop());
    S.sel.ids = [];
    afterChange();
  }
  function redo() {
    if (!S.redo.length) return;
    S.undo.push(snapUndo());
    restoreUndo(S.redo.pop());
    S.sel.ids = [];
    afterChange();
  }
  // terenként külön, hogy a gyakorlás ne írja felül a valódi PLC projektjét
  const AUTOSAVE = { plc: 'taltosplc.autosave.v1', sim: 'taltosplc.autosave.sim.v1' };
  function lastWork(space) {
    try { const d = JSON.parse(localStorage.getItem(AUTOSAVE[space]) || 'null'); return d && d.project && d.project.format === 'taltosplc-project' ? d : null; } catch (e) { return null; }
  }
  // a 0.22.0 előtti közös mentés: ha szimulált eszköz van benne, a Gyakorlótéré
  function migrateAutosave() {
    const d = lastWork('plc');
    try { if (d && !lastWork('sim') && Array.isArray(d.project.devices) && d.project.devices.some((x) => x && (x.type !== 'plc' || x.device) && T.isFictive(x))) { localStorage.setItem(AUTOSAVE.sim, localStorage.getItem(AUTOSAVE.plc)); localStorage.removeItem(AUTOSAVE.plc); } } catch (e) { /* */ }
  }
  function autosave() {
    if (!S.sol) return;
    try { localStorage.setItem(AUTOSAVE[S.sol.space], JSON.stringify({ project: solData(), fileName: S.fileName, at: new Date().toISOString() })); } catch (e) { /* tele lehet */ }
  }

  // ==================================================================
  // Fordítás
  // ==================================================================
  function recompile() {
    gyFresh.clear();
    if (S.sol) try { autoAddrsAll(); } catch (e) { console.error(e); }
    S.solErrs = S.sol ? T.checkSolution(S.sol) : [];
    S.errCount = {};
    for (const d of plcs()) {
      if (d === S.project) continue;
      try { const c = T.compileProject(d, T.plcContext(S.sol, d)); S.errCount[d.id] = c.errors.length + (d.hmi && T.hmiHasContent(d) ? T.compileHmi(d, c).errors.length : 0); } catch (e) { S.errCount[d.id] = 1; }
    }
    if (!S.project) { S.compiled = null; S.hmiC = null; S.panelC = []; S.errIds = new Set(); updateTagList(); return; }
    try { S.compiled = T.compileProject(S.project, T.plcContext(S.sol, S.project)); } catch (e) { console.error(e); S.compiled = null; }
    T.useTypes(S.project);
    S.errIds = new Set();
    if (S.compiled) S.compiled.errors.forEach((e) => { if (e.elem) S.errIds.add(e.elem); });
    try { S.hmiC = T.hmiHasContent(S.project) ? T.compileHmi(S.project, S.compiled) : null; } catch (e) { console.error(e); S.hmiC = null; }
    // a PLC-hez kötött HMI-panelek saját HMI-je (0.5.13)
    S.panelC = [];
    for (const d of T.panelsOf(S.sol, S.project.id)) try { S.panelC.push({ d, hc: T.compileHmi(T.panelHmiProject(S.project, d), S.compiled) }); } catch (e) { console.error(e); }
    if (S.compiled) S.errCount[S.project.id] = S.compiled.errors.length + (S.hmiC ? S.hmiC.errors.length : 0);
    updateTagList();
  }
  function updateTagList() {
    const dl = $('#tag-list');
    if (!dl) return;
    dl.innerHTML = '';
    if (!S.project) return;
    for (const t of S.project.tags) if (t.name) dl.append(h('option', { value: '"' + t.name + '"', label: t.addr + '  ' + t.type }));
    const b = S.project && activeBlock();
    if (b && b.iface) for (const sn of Object.keys(b.iface)) if (Array.isArray(b.iface[sn])) for (const v of b.iface[sn]) if (v && v.name) dl.append(h('option', { value: '#' + v.name, label: sn + '  ' + v.type }));
    if (b && b.type === 'FC' && b.iface.Return && b.iface.Return !== 'Void') dl.append(h('option', { value: '#Ret_Val', label: 'Return  ' + b.iface.Return }));
    if (S.compiled && S.compiled.dbs) for (const d of S.compiled.dbs.values()) for (const v of d.vars.values()) dl.append(h('option', { value: `"${d.name}".${v.name}`, label: (d.optimized ? '' : T.dbAddrText(d.num, v.rel, v.bit, v.type) + '  ') + T.TYPE_NAME[v.type] }));
  }

  // ==================================================================
  // Fő elrendezés
  // ==================================================================
  function renderAll(keepEditor) {
    if (!S.sol) { renderStart(); return; }
    hideStart();
    renderMenu(); renderToolbar(); renderTree(); renderTabs();
    if (!keepEditor) renderEditor(); else refreshEditorLive(true);
    renderInsp(); renderCards(); renderStatus();
  }

  // ---------------- Menü ----------------
  function menuDef() {
    const sim = S.target === 'sim', real = !practice();
    const items = (list) => list.filter((x) => x).filter((x, i, a) => x !== '-' || (i > 0 && a[i - 1] !== '-'));
    return [
      { name: 'Projekt', items: [
        { l: 'Új projekt…', k: '', f: newProject },
        { l: 'Megnyitás…', k: 'Ctrl+O', f: openProject },
        { l: 'Mentés', k: 'Ctrl+S', f: () => saveProject(false) },
        { l: 'Mentés másként…', k: 'Ctrl+Shift+S', f: () => saveProject(true) },
        { l: 'Projekt bezárása (kezdőlap)', f: closeProject },
        '-',
        { l: 'Projektbeállítások…', f: projectSettings },
        { l: real ? 'Átvitel a Gyakorlótérbe…' : 'Átvitel a PLC-térbe…', f: () => moveToSpace(real ? 'sim' : 'plc') },
        { l: 'Másik tér választása…', f: () => closeProject(true) },
        '-',
        { l: 'Új eszköz hozzáadása…', f: () => addDeviceDialog() },
        { l: 'Eszközök és hálózatok', f: () => openTab('net') },
        '-',
        ...EXAMPLES.filter((ex) => !ex.space || ex.space === (S.sol ? S.sol.space : S.space)).map((ex) => ({ l: 'Példa: ' + ex.name, f: () => loadExample(ex) })),
      ] },
      { name: 'Szerkesztés', items: [
        { l: 'Visszavonás', k: 'Ctrl+Z', f: undo, dis: !S.undo.length },
        { l: 'Újra', k: 'Ctrl+Y', f: redo, dis: !S.redo.length },
        '-',
        { l: 'Másolás', k: 'Ctrl+C', f: copySel },
        { l: 'Beillesztés', k: 'Ctrl+V', f: pasteSel, dis: !S.clipboard },
        { l: 'Törlés', k: 'Del', f: deleteSel },
      ] },
      { name: 'Nézet', items: [
        { l: 'Nagyítás', k: 'Ctrl++', f: () => zoom(0.1) },
        { l: 'Kicsinyítés', k: 'Ctrl+-', f: () => zoom(-0.1) },
        { l: 'Eredeti méret', k: 'Ctrl+0', f: () => { S.zoom = 1; renderEditor(); } },
        '-',
        { l: 'Létra (LAD) nézet', f: () => setLang('LAD') },
        { l: 'Funkcióblokk (FBD) nézet', f: () => setLang('FBD') },
        '-',
        { l: S.theme === 'dark' ? 'Világos mód' : 'Sötét mód', f: toggleTheme },
      ] },
      { name: 'PLC' + (S.project && multi() ? ' – ' + S.project.device.name : ''), items: !S.project ? [{ l: 'Új PLC hozzáadása…', f: () => addDeviceDialog('plc') }] : items([
        { l: 'Fordítás', k: 'Ctrl+B', f: compileCmd },
        { l: real ? 'Letöltés a PLC-be' : 'Letöltés a szimulátorba', k: 'Ctrl+L', f: downloadCmd },
        '-',
        real && { l: 'Célrendszer: Szimulátor', f: () => setTarget('sim'), dis: sim },
        real && { l: 'Célrendszer: ESP32 (USB / hálózat)', f: () => setTarget('plc'), dis: !sim },
        real && { l: 'Online kapcsolat USB-n', k: 'Ctrl+K', f: connectPlc, dis: sim || !!S.link },
        real && { l: 'Online kapcsolat hálózaton (elérhető eszközök)…', k: 'Ctrl+Shift+K', f: () => connectNet(), dis: !!S.link },
        real && { l: 'Kapcsolat bontása', f: disconnectPlc, dis: !S.link },
        real && { l: 'LED villogtatása (a PLC azonosítása)', f: identifyPlc, dis: !S.link },
        real && { l: 'IP-cím és eszköznév kiosztása (online)…', f: assignNetDialog, dis: !S.link },
        { l: 'Összehasonlítás: online / offline…', f: compareDialog, dis: sim ? !S.sim.vm : !S.link },
        { l: 'Idő beállítása (online)…', f: timeDialog, dis: sim ? !S.sim.vm : !S.link },
        '-',
        { l: 'Megfigyelés be/ki', k: 'Ctrl+M', f: toggleMonitor },
        { l: (S.toggleMode ? '✓ ' : '') + 'Kapcsolgatás kattintással', k: 'Ctrl+E', f: () => setToggleMode(!S.toggleMode) },
        { l: 'CPU indítása (RUN)', f: () => cpuCmd('run') },
        { l: 'CPU leállítása (STOP)', f: () => cpuCmd('stop') },
        { l: 'Memória törlése (MRES)', f: () => cpuCmd('mres') },
        { l: 'Tápkimaradás szimulálása (szimulátor)', f: () => cpuCmd('power'), dis: S.target !== 'sim' },
        '-',
        { l: 'Táltos Gyár megnyitása (szimulált gép)…', f: openGyar },
        { l: 'HMI futtatása (előnézet)', f: () => HE.openPreview(), dis: !S.project.hmi },
        real && { l: 'Hálózati és biztonsági beállítások (online)…', f: () => HE.netDialog(), dis: !S.link },
        real && { l: 'Megbízható gépek (online)…', f: () => HE.netDialog('trust'), dis: !S.link },
        real && { l: 'Védelmi szint (online)…', f: () => HE.netDialog('sec'), dis: !S.link },
        real && { l: (linkOpen() ? '✓ ' : '') + 'Kísérleti mód – jelszó nélkül (online)…', f: () => HE.trialDialog(), dis: !S.link },
        { l: 'Diagnosztikai fájl mentése…', f: saveDiagFile },
        '-',
        real && { l: 'Firmware telepítése az ESP32-re (USB)…', f: firmwareHelp },
        real && { l: 'Firmware-frissítés hálózaton…', f: otaDialog, dis: !(S.link && S.link.kind === 'net') },
      ]) },
      { name: 'Eszközök', items: !S.project ? [{ l: 'Nincs aktív PLC', f: () => {}, dis: true }] : [
        { l: 'Kereszthivatkozások', k: 'F11', f: () => openXref('') },
        { l: 'Hívási struktúra', f: () => openProgInfo('calls') },
        { l: 'Kiosztási lista', f: () => openProgInfo('assign') },
        { l: 'Erőforrások', f: () => openProgInfo('res') },
      ] },
      { name: 'Súgó', items: [
        { l: 'Hibajelentés…', f: bugReport },
        '-',
        { l: 'Gyorsbillentyűk', f: shortcutsHelp },
        { l: 'Első lépések', f: gettingStarted },
        { l: 'Programozási kézikönyv (típusok, példányok, megszakítások, idő)', f: () => openDoc('prog') },
        { l: 'PUT/GET kézikönyv (adatcsere két PLC között)', f: () => openDoc('putget') },
        { l: 'Eszközök funkcióblokkjai (terepi eszköz kész FB-vel)', f: () => openDoc('eszkozblokk') },
        { l: 'Eszközök kommunikációs leírása (regiszterek, hibakódok, saját FB)', f: () => openDoc('eszkozkomm') },
        { l: 'Névjegy', f: about },
      ] },
    ];
  }
  function renderMenu() {
    const mb = $('#menubar');
    mb.innerHTML = '';
    mb.append(h('div', { class: 'brand', html: IC.logo + '<span>TaltosPLC <small>Studio</small></span>' }));
    mb.append(h('span', { class: 'space-tag ' + S.sol.space, id: 'space-tag', title: practice() ? 'Gyakorlótér: minden a szimulátorban fut, valódi PLC-re innen nem lehet letölteni.' : 'PLC-tér: valódi PLC-re tölthető projekt; a szimulátorban és a Táltos Gyárral is kipróbálható.' }, spaceName(S.sol.space)));
    for (const m of menuDef()) {
      const drop = h('div', { class: 'drop' }, m.items.map((it) => it === '-' ? h('hr') :
        h('button', { disabled: it.dis, onclick: (e) => { e.stopPropagation(); closeMenus(); it.f(); } }, h('span', {}, it.l), it.k ? h('kbd', {}, it.k) : null)));
      const wrap = h('div', { class: 'menu' }, h('button', { onclick: (e) => { e.stopPropagation(); const o = wrap.classList.contains('open'); closeMenus(); if (!o) wrap.classList.add('open'); }, onmouseenter: () => { if ($('.menu.open') && !wrap.classList.contains('open')) { closeMenus(); wrap.classList.add('open'); } } }, m.name), drop);
      mb.append(wrap);
    }
  }
  function closeMenus() { $$('.menu.open').forEach((m) => m.classList.remove('open')); }

  // ---------------- Eszköztár ----------------
  function tb(icon, label, f, opts) {
    opts = opts || {};
    return h('button', { class: 'tb ' + (opts.cls || '') + (opts.active ? ' active' : ''), title: opts.title || label, disabled: opts.dis, onclick: f, html: icon + (label ? `<span>${label}</span>` : '') });
  }
  function renderToolbar() {
    const t = $('#toolbar');
    t.innerHTML = '';
    const st = cpuState();
    if (!S.project) {
      t.append(tb(IC.new, '', newProject, { title: 'Új projekt' }), tb(IC.open, '', openProject, { title: 'Projekt megnyitása (Ctrl+O)' }), tb(IC.save, 'Mentés', () => saveProject(false), { title: 'Projekt mentése (Ctrl+S)' }),
        h('div', { class: 'tsep' }), tb(IC.add, 'Új eszköz hozzáadása', () => addDeviceDialog()));
      return;
    }
    t.append(...[
      tb(IC.new, '', newProject, { title: 'Új projekt' }),
      tb(IC.open, '', openProject, { title: 'Projekt megnyitása (Ctrl+O)' }),
      tb(IC.save, 'Mentés', () => saveProject(false), { title: 'Projekt mentése (Ctrl+S)' }),
      h('div', { class: 'tsep' }),
      tb(IC.undo, '', undo, { dis: !S.undo.length, title: 'Visszavonás (Ctrl+Z)' }),
      tb(IC.redo, '', redo, { dis: !S.redo.length, title: 'Újra (Ctrl+Y)' }),
      h('div', { class: 'tsep' }),
      tb(IC.compile, 'Fordítás', compileCmd, { title: 'Fordítás (Ctrl+B)' }),
      tb(IC.download, 'Letöltés', downloadCmd, { title: practice() ? 'Letöltés a szimulátorba (Ctrl+L)' : 'Letöltés a PLC-be (Ctrl+L)' }),
      h('div', { class: 'tsep' }),
      practice() ? tb(IC.sim, 'Táltos Gyár', openGyar, { title: 'A Táltos Gyár megnyitása: a gépet ennek a projektnek a szimulált PLC-je vezérli' }) : h('div', { class: 'target', title: 'Célrendszer' },
        h('button', { class: S.target === 'sim' ? 'on' : '', onclick: () => setTarget('sim') }, 'Szimulátor'),
        h('button', { class: S.target === 'plc' ? 'on' : '', onclick: () => setTarget('plc') }, 'ESP32')),
      S.target === 'plc' ? (S.link ? tb(IC.offline, 'Kapcsolat bontása' + (S.link.kind === 'net' ? ` (${viaW()})` : ''), disconnectPlc) : tb(IC.online, 'Online kapcsolat', connectPlc, { title: 'Kapcsolódás az ESP32-höz USB-n (Ctrl+K)' })) : null,
      S.target === 'plc' && !S.link ? tb(IC.wifi, 'Hálózat', () => connectNet(), { title: 'Kapcsolódás a PLC-hez hálózaton (Ethernet vagy WiFi) – programletöltés és online kapcsolat USB nélkül (Ctrl+Shift+K)' }) : null,
      tb(IC.monitor, 'Megfigyelés', toggleMonitor, { active: S.monitor, title: 'Megfigyelés be/ki (Ctrl+M)' }),
      h('label', { class: 'tb toggle-chk' + (S.toggleMode ? ' active' : ''), title: 'Bekapcsolva a kattintás nem szerkeszt, hanem az érintkező operandusát kapcsolja be/ki (Ctrl+E)' },
        h('input', { type: 'checkbox', checked: S.toggleMode, onchange: (e) => setToggleMode(e.target.checked) }), h('span', { html: IC.hand }), h('span', {}, 'Kapcsolgatás')),
      h('div', { class: 'tsep' }),
      tb(IC.run, '', () => cpuCmd('run'), { cls: 'run', title: 'CPU indítása (RUN)', dis: !canCpu() }),
      tb(IC.stop, '', () => cpuCmd('stop'), { cls: 'stop', title: 'CPU leállítása (STOP)', dis: !canCpu() }),
      h('div', { class: 'grow' }),
      tb(S.theme === 'dark' ? IC.sun : IC.moon, '', toggleTheme, { title: S.theme === 'dark' ? 'Világos mód' : 'Sötét mód' }),
      h('span', { class: 'chip', title: 'Az aktív PLC és a CPU állapota' }, h('span', { class: 'dotled ' + ({ RUN: 'run', STOP: 'stop', HIBA: 'err' }[st] || '') }), (multi() ? S.project.device.name + ' · ' : '') + (S.target === 'sim' ? 'Szimulátor: ' : 'ESP32: ') + (st || 'nincs kapcsolat')),
    ].filter(Boolean));
  }

  // ---------------- Projektfa ----------------
  function treeItem(key, icon, label, opts) {
    opts = opts || {};
    const hasKids = !!opts.kids;
    const open = S.treeOpen.has(key);
    const row = h('div', { class: 'ti' + (opts.on ? ' on' : '') + (opts.dis ? ' dis' : '') + (opts.cls ? ' ' + opts.cls : ''), style: { paddingLeft: 8 + (opts.depth || 0) * 14 + 'px' }, title: opts.title,
      draggable: opts.drag ? 'true' : undefined,
      ondragstart: opts.drag ? (e) => startDrag(e, opts.drag) : undefined, ondragend: opts.drag ? endDrag : undefined,
      oncontextmenu: opts.ctx ? (e) => { e.preventDefault(); opts.ctx(e); } : undefined,
      onclick: () => { if (hasKids) { if (open) S.treeOpen.delete(key); else S.treeOpen.add(key); renderTree(); } if (opts.f && !opts.dis) opts.f(); } },
    h('span', { class: 'tw' }, hasKids ? (open ? '▾' : '▸') : ''), h('span', { class: 'tico', html: icon === TI.folder && open ? TI.folderOpen : icon }), h('span', { class: 'tl' }, label), opts.badge !== undefined ? h('span', { class: 'badge' }, opts.badge) : null);
    return [row, hasKids && open ? opts.kids() : null];
  }
  // Görgetés megtartása újrarajzoláskor (Studio 0.10.4 – a felhasználó hibajelentése, 2026-12-19: a projektfában és máshol
  // is kattintás után a görgető a tetejére ugrott, mert az újrarajzolás új elemeket tett a régiek helyére). A gyökér és minden
  // elgörgetett leszármazottja helyét a DOM-útvonala (tag#id.első-osztály + hányadik ilyen testvér) szerint menti, az új fában
  // ugyanezen az úton visszaállítja.
  function scrollSig(el) { return el.tagName + (el.id ? '#' + el.id : '') + (el.classList && el.classList.length ? '.' + el.classList[0] : ''); }
  function scrollPath(el, root) {
    const path = [];
    for (let x = el; x && x !== root; x = x.parentElement) {
      const sig = scrollSig(x); let n = 0;
      for (let y = x.previousElementSibling; y; y = y.previousElementSibling) if (scrollSig(y) === sig) n++;
      path.unshift([sig, n]);
    }
    return path;
  }
  function saveScrolls(root) {
    if (!root) return null;
    const out = [];
    if (root.scrollTop || root.scrollLeft) out.push({ path: [], t: root.scrollTop, l: root.scrollLeft });
    for (const x of root.querySelectorAll('*')) if (x.scrollTop || x.scrollLeft) out.push({ path: scrollPath(x, root), t: x.scrollTop, l: x.scrollLeft });
    return out;
  }
  function restoreScrolls(root, saved) {
    if (!root || !saved) return;
    for (const s of saved) {
      let x = root;
      for (const [sig, n] of s.path) {
        let k = -1, f = null;
        for (const c of x.children) if (scrollSig(c) === sig && ++k === n) { f = c; break; }
        x = f; if (!x) break;
      }
      if (x) { x.scrollTop = s.t; x.scrollLeft = s.l; }
    }
  }
  function keepScrolls(root, fn, same = true) {
    const saved = same ? saveScrolls(root) : null;
    fn();
    if (saved && saved.length) { restoreScrolls(root, saved); requestAnimationFrame(() => restoreScrolls(root, saved)); }
  }
  function renderTree() { const tr = $('#tree'); keepScrolls(tr, () => renderTreeBody(tr)); }
  function renderTreeBody(tr) {
    tr.innerHTML = '';
    const sol = S.sol;
    const plcNodes = plcs().map((p) => {
      const act = p === S.project;
      const k = (x) => p.id + ':' + x;
      const cat = T.catalogOf(p.device);
      const prof = T.PROFILES[p.device.profile] || {};
      // a nem aktív PLC elemére kattintva előbb az a PLC lesz aktív
      const go = (tab) => () => { if (!act) activatePlc(p.id); openTab(tab); };
      const errN = S.errCount[p.id] || 0;
      const blocks = (act ? sortedBlocks() : p.blocks.slice().sort((a, b) => (TYPE_ORDER[a.type] - TYPE_ORDER[b.type]) || (a.number - b.number)));
      const inLib = (b) => isLibBlock(b) || isLibInst(b, p.blocks);
      const blockNode = (b, depth) => {
        const n = act && S.compiled ? S.compiled.errors.filter((e) => e.blockId === b.id).length : 0;
        return treeItem(k('b-' + b.id), blockIcon(b), blockLabel(b), {
          depth, on: act && S.active === blockTab(b), f: go(blockTab(b)), badge: n ? '⚠ ' + n : undefined,
          title: b.type === 'DB' && b.instanceOf ? `Példány-DB: ${b.instanceOf}` : (b.comment || ''),
          drag: act && (b.type === 'FC' || b.type === 'FB') ? 'blk:' + b.id : undefined,
          ctx: act ? (e) => blockContextMenu(e, b) : undefined,
        });
      };
      return treeItem(k('plc'), TI.plc, `${p.device.name} [${cat ? cat.name : prof.name || '?'}]`, { depth: 1, on: false, cls: act && multi() ? 'act-plc' : '', badge: errN ? '⚠ ' + errN : undefined,
        title: act ? 'Aktív PLC' : 'Kattints a PLC elemeire az aktiváláshoz',
        ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Eszközkonfiguráció', f: go('device') }, { l: 'Átnevezés…', f: () => renameDevice(p, 'plc') }, '-', { l: 'Törlés…', f: () => deleteDevice(p, 'plc') }]),
        kids: () => [
          treeItem(k('dev'), TI.device, 'Eszközkonfiguráció', { depth: 2, on: act && S.active === 'device', f: go('device') }),
          treeItem(k('online'), TI.diag, 'Online és diagnosztika', { depth: 2, f: () => { if (!act) activatePlc(p.id); S.card = 'online'; renderCards(); } }),
          practice() ? null : treeItem(k('wifi'), TI.online, 'Hálózat és biztonság (online)…', { depth: 2, f: () => { if (!act) activatePlc(p.id); HE.netDialog(); }, title: 'WiFi-mód, közeli hálózatok keresése, élő állapot – USB-n, vagy WiFin megbízható gépről' }),
          treeItem(k('blocks'), TI.folder, 'Programblokkok', { depth: 2, kids: () => [
            treeItem(k('addblk'), TI.add, 'Új blokk hozzáadása', { depth: 3, f: () => { if (!act) activatePlc(p.id); addBlockDialog(); } }),
            ...blocks.filter((b) => !isSysDb(b) && !inLib(b)).map((b) => blockNode(b, 3)),
            // TIA: Programblokkok → Rendszerblokkok → Programerőforrások (az időzítők, számlálók, élek példány-DB-i)
            // Rendszerblokkok → Eszközblokkok: az eszközleírókkal érkezett FB-k és a példány-DB-ik (0.24.0)
            ...(blocks.some((b) => isSysDb(b) || inLib(b)) ? [treeItem(k('sysF'), TI.folder, 'Rendszerblokkok', { depth: 3, kids: () => [
              blocks.some(inLib) ? treeItem(k('libF'), TI.folder, 'Eszközblokkok', { depth: 4, title: 'Az eszközleírókkal érkezett blokkok és a példányaik', kids: () => blocks.filter(inLib).map((b) => blockNode(b, 5)) }) : null,
              blocks.some(isSysDb) ? treeItem(k('resF'), TI.folder, 'Programerőforrások', { depth: 4, kids: () => blocks.filter(isSysDb).map((b) => blockNode(b, 5)) }) : null,
            ] })] : []),
          ] }),
          treeItem(k('udtF'), TI.folder, 'PLC-adattípusok', { depth: 2, kids: () => [
            treeItem(k('addudt'), TI.add, 'Új adattípus hozzáadása', { depth: 3, f: () => { if (!act) activatePlc(p.id); addUdt(); } }),
            ...(p.types || []).map((u) => treeItem(k('u-' + u.id), TI.udt, `${u.name}`, { depth: 3, on: act && S.active === 'udt:' + u.id, f: go('udt:' + u.id), title: u.comment || 'PLC-adattípus (struktúra)',
              ctx: act ? (e) => ctxMenu(e.clientX, e.clientY, [{ head: u.name }, { l: 'Megnyitás', f: () => openTab('udt:' + u.id) }, { l: 'Átnevezés…', f: () => renameUdt(u) }, '-', { l: 'Törlés', f: () => deleteUdt(u) }]) : undefined })),
          ] }),
          treeItem(k('tagsF'), TI.folder, 'PLC-változók', { depth: 2, kids: () => [
            treeItem(k('tags'), TI.tags, 'Alapértelmezett változótábla', { depth: 3, on: act && S.active === 'tags', f: go('tags'), badge: p.tags.length }),
          ] }),
          treeItem(k('watchF'), TI.folder, 'Megfigyelőtáblák', { depth: 2, kids: () => [
            treeItem(k('addw'), TI.add, 'Új megfigyelőtábla', { depth: 3, f: () => { if (!act) activatePlc(p.id); addWatchTable(); } }),
            ...p.watch.map((w, i) => treeItem(k('w' + i), TI.watch, w.name, { depth: 3, on: act && S.active === 'watch:' + i, f: go('watch:' + i) })),
          ] }),
          treeItem(k('pinfo'), TI.info, 'Programinformáció', { depth: 2, on: act && S.active === 'pinfo', f: go('pinfo'), title: 'Hívási struktúra, kiosztási lista, erőforrások' }),
        ] });
    });
    // HMI-eszközök (a webes HMI a PLC-n fut, de TIA-hoz hasonlóan külön eszköz a fában)
    const hmiNodes = plcs().filter((p) => p.hmi).map((p) => {
      const act = p === S.project;
      const k = (x) => p.id + ':' + x;
      const go = (tab) => () => { if (!act) activatePlc(p.id); openTab(tab); };
      return treeItem(k('hmi'), TI.hmi, `${p.hmi.name} [Webes HMI – ${p.device.name}]`, { depth: 1,
        ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'HMI-beállítások', f: go('hmidev') }, { l: 'Átnevezés…', f: () => renameDevice(p, 'hmi') }, '-', { l: 'Törlés…', f: () => deleteDevice(p, 'hmi') }]),
        kids: () => [
          treeItem(k('hmidev'), TI.device, 'HMI-beállítások', { depth: 2, on: act && S.active === 'hmidev', f: go('hmidev') }),
          treeItem(k('scrF'), TI.folder, 'Képernyők', { depth: 2, kids: () => [
            treeItem(k('addscr'), TI.add, 'Új képernyő', { depth: 3, f: () => { if (!act) activatePlc(p.id); HE.addScreen(p); } }),
            ...p.hmi.screens.map((sc) => treeItem(k('scr-' + sc.id), TI.screen, sc.name + (p.hmi.start === sc.id ? ' ★' : ''), {
              depth: 3, on: act && S.active === 'hmi:' + sc.id, f: go('hmi:' + sc.id), badge: sc.objects.length || undefined,
              ctx: (e) => { if (!act) activatePlc(p.id); ctxMenu(e.clientX, e.clientY, [{ l: 'Megnyitás', f: () => openTab('hmi:' + sc.id) }, { l: 'Átnevezés…', f: () => HE.renameScreen(sc.id) }, { l: 'Futtatás (előnézet)', f: () => HE.openPreview(sc.id) }, '-', { l: 'Törlés', f: () => HE.deleteScreen(sc.id) }]); },
            })),
          ] }),
          treeItem(k('hmirun'), TI.run, 'HMI futtatása (előnézet)', { depth: 2, f: () => { if (!act) activatePlc(p.id); HE.openPreview(null, p); } }),
          practice() ? null : treeItem(k('hminet'), TI.online, 'HMI-felhasználók (online)…', { depth: 2, f: () => { if (!act) activatePlc(p.id); HE.netDialog('users'); }, title: 'A HMI felhasználói – USB-n, online kapcsolatban' }),
        ] });
    });
    // HMI-panel (Studio 0.5.13): saját HMI-eszköz saját képernyőkkel – mint a webes HMI, de a panel rajzolja őket.
    // A képernyők a kötött PLC változóit használják, ezért szerkesztéskor az a PLC lesz az aktív.
    function panelNode(d) {
      const m = d.master ? plcById(d.master) : null;
      const act = !!m && m === S.project;
      const k = (x) => 'pn:' + d.id + ':' + x;
      const props = () => { S.netSel = { kind: 'pnl', id: d.id }; openTab('net'); };
      const need = (fn) => () => { if (!m) { toast(`A(z) ${d.name} panel még nincs PLC-hez kötve – kösd be az Eszközök és hálózatok nézetben (a képernyők a PLC változóit használják).`, 'err', 7000); props(); return; } if (!act) activatePlc(m.id); fn(); };
      return treeItem('pn:' + d.id, TI.hmi, `${d.name} [${T.PANEL_MODELS[d.model].name}${m ? ' – ' + m.device.name : ''}]`, { depth: 1,
        title: m ? `HMI-panel – ${T.PANEL_CONNS[d.conn]} – ${m.device.name}` : 'Nincs bekötve – Eszközök és hálózatok',
        ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Tulajdonságok', f: props }, { l: 'Új képernyő', f: need(() => HE.addScreen(d)) }, '-', { l: 'Törlés…', f: () => deletePanel(d) }]),
        kids: () => [
          treeItem(k('props'), TI.device, 'Panel-beállítások', { depth: 2, on: S.active === 'net' && S.netSel && S.netSel.id === d.id, f: props }),
          treeItem(k('scrF'), TI.folder, 'Képernyők', { depth: 2, kids: () => [
            treeItem(k('addscr'), TI.add, 'Új képernyő', { depth: 3, f: need(() => HE.addScreen(d)) }),
            ...d.hmi.screens.map((sc) => treeItem(k('scr-' + sc.id), TI.screen, sc.name + (d.hmi.start === sc.id ? ' ★' : ''), {
              depth: 3, on: act && S.active === 'hmi:' + sc.id, f: need(() => openTab('hmi:' + sc.id)), badge: sc.objects.length || undefined,
              ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Megnyitás', f: need(() => openTab('hmi:' + sc.id)) }, { l: 'Átnevezés…', f: need(() => HE.renameScreen(sc.id)) }, { l: 'Futtatás (előnézet)', f: need(() => HE.openPreview(sc.id)) }, '-', { l: 'Törlés', f: need(() => HE.deleteScreen(sc.id)) }]),
            })),
          ] }),
          treeItem(k('run'), TI.run, 'Panel futtatása (előnézet)', { depth: 2, f: need(() => HE.openPreview(null, d)) }),
        ] });
    }
    const body = h('div', { class: 'body' },
      treeItem('proj', TI.project, sol.name || 'Projekt', { ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Projekt átnevezése…', f: renameProject }, { l: 'Projektbeállítások…', f: projectSettings }]), kids: () => [
        treeItem('adddev', TI.add, 'Új eszköz hozzáadása', { depth: 1, f: () => addDeviceDialog() }),
        treeItem('net', TI.net, 'Eszközök és hálózatok', { depth: 1, on: S.active === 'net', f: () => openTab('net') }),
        ...plcNodes, ...hmiNodes,
        ...fieldDevs().map((d) => { const t = T.findTdd(sol, d.tdd); const m = d.master ? plcById(d.master) : null;
          return treeItem('fd:' + d.id, TI.sensor, `${d.name} [${t ? t.model : '?'}${m ? ' – ' + m.device.name : ''}]`, { depth: 1, on: S.active === 'net' && S.netSel && S.netSel.id === d.id,
            title: m ? (d.conn === 'eth' ? `Modbus TCP, ${d.ip} – ${m.device.name} Ethernet` : `Modbus RTU, slave ${d.slave} – ${m.device.name} RS485`) : 'Nincs bekötve – Eszközök és hálózatok',
            f: () => { S.netSel = { kind: 'dev', id: d.id }; openTab('net'); },
            ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Tulajdonságok', f: () => { S.netSel = { kind: 'dev', id: d.id }; openTab('net'); } }, '-', { l: 'Törlés…', f: () => deleteField(d) }]) }); }),
        ...panelDevs().map((d) => panelNode(d)),
        ...switchDevs().map((d) => { const f = () => { S.netSel = { kind: 'sw', id: d.id }; openTab('net'); }, sn = T.subnetById(sol, d.subnet);
          return treeItem('sw:' + d.id, TI.net, `${d.name} [${T.SWITCH_MODELS[d.model].name}]`, { depth: 1, on: S.active === 'net' && S.netSel && S.netSel.id === d.id, title: sn ? sn.name : 'Nincs alhálózatba kötve', f,
            ctx: (e) => ctxMenu(e.clientX, e.clientY, [{ l: 'Tulajdonságok', f }, '-', { l: 'Törlés…', f: () => deleteSwitch(d) }]) }); }),
        treeItem('tdd', TI.tdd, 'Eszközleíró-szerkesztő', { depth: 1, on: S.active === 'tdd', f: () => openTddEditor() }),
      ] }),
    );
    tr.append(h('div', { class: 'panel-h' }, 'Projektnavigátor'), body);
    if (S.project) tr.append(detailView());
  }
  // Részletnézet a projektfa alatt (0.33.1): a PLC-változók vagy egy adatblokk elemei, innen húzhatók a létra operandus-helyére,
  // mert a változótábla és a program nem látszik egyszerre. A legutóbb megnyitott változótáblát / adatblokkot követi.
  const DV_KEY = 'taltosplc.detail.v1';
  let dvOpen = true, dvSeen = '';
  try { dvOpen = localStorage.getItem(DV_KEY) !== '0'; } catch (e) { /* */ }
  function toggleDetail() {
    dvOpen = !dvOpen;
    try { localStorage.setItem(DV_KEY, dvOpen ? '1' : '0'); } catch (e) { /* */ }
    renderTree();
  }
  function detailView() {
    const all = operandCandidates(), dbs = [...new Set(all.filter((c) => c.group === 2).map((c) => c.db))], cur = activeBlock();
    const seen = S.project.id + (S.active || '');
    if (seen !== dvSeen) { dvSeen = seen; if (S.active === 'tags') S.dvDb = ''; else if (cur && cur.type === 'DB') S.dvDb = cur.name; }
    const db = dbs.includes(S.dvDb) ? S.dvDb : '';
    const rows = !dvOpen ? [] : all.filter((c) => (db ? c.group === 2 && c.db === db : c.group === 1)).slice(0, 500);
    const src = h('select', { id: 'dv-src', title: 'Mit mutasson a részletnézet?', onchange: (e) => { S.dvDb = e.target.value; renderTree(); } },
      h('option', { value: '', selected: !db }, 'PLC-változók'), dbs.map((d) => h('option', { value: d, selected: d === db }, d)));
    const row = (c) => h('div', { class: 'dv-row', 'data-dv': c.text, draggable: 'true', title: `${c.text} · ${c.type} ${c.detail}${c.comment ? ' – ' + c.comment : ''} (húzd egy operandus helyére)`,
      ondragstart: (e) => startOpDrag(e, c.text), ondragend: endDrag },
    h('span', { class: 'dv-n' }, c.name), h('span', { class: 'dv-t' }, c.type), h('span', { class: 'dv-a' }, /^%/.test(c.detail) ? c.detail : ''));
    return h('div', { id: 'detail', class: dvOpen ? '' : 'shut' },
      h('div', { class: 'panel-h' }, h('button', { class: 'dv-tog', id: 'dv-tog', title: dvOpen ? 'Összecsukás' : 'Kinyitás', onclick: toggleDetail }, (dvOpen ? '▾' : '▸') + ' Részletnézet'), h('span', { class: 'sp' }), dvOpen ? src : null),
      dvOpen ? h('div', { class: 'dv-list' }, rows.length ? rows.map(row) : h('div', { class: 'hint' }, 'Még nincs változó.')) : null);
  }

  // ---------------- Fülek ----------------
  const PROJECT_TABS = new Set(['net', 'tdd']);
  const tabKey = (id, p) => (PROJECT_TABS.has(id) ? id : ((p || S.project) ? (p || S.project).id + '~' + id : id));
  const splitTab = (key) => { const i = key.indexOf('~'); return i < 0 ? [null, key] : [key.slice(0, i), key.slice(i + 1)]; };
  // egy HMI-képernyő és a gazdája: a PLC webes HMI-je vagy a PLC-hez kötött panelé
  function hmiScreenOf(p, sid) {
    for (const own of [p].concat(T.panelsOf(S.sol, p.id))) {
      const sc = own.hmi && own.hmi.screens.find((x) => x.id === sid);
      if (sc) return { own, sc };
    }
    return null;
  }
  function tabTitle(id, p) {
    p = p || S.project;
    if (id === 'net') return 'Eszközök és hálózatok';
    if (id === 'tdd') return 'Eszközleíró-szerkesztő';
    if (!p) return id;
    let t = id;
    if (id.startsWith('block:')) { const b = p.blocks.find((x) => x.id === id.slice(6)); t = b ? blockLabel(b) : '?'; }
    else if (id === 'tags') t = 'PLC-változók';
    else if (id === 'device') t = 'Eszközkonfiguráció';
    else if (id === 'xref') t = 'Kereszthivatkozások';
    else if (id === 'pinfo') t = 'Programinformáció';
    else if (id.startsWith('udt:')) { const u = (p.types || []).find((x) => x.id === id.slice(4)); t = u ? u.name + ' [PLC-adattípus]' : '?'; }
    else if (id === 'hmidev') t = (p.hmi ? p.hmi.name : 'HMI') + ' – beállítások';
    else if (id.startsWith('watch:')) { const w = p.watch[+id.slice(6)]; t = w ? w.name : '?'; }
    else if (id.startsWith('hmi:')) { const r = hmiScreenOf(p, id.slice(4)); t = r ? (r.own.type === 'hmipanel' ? r.own.name + ': ' : 'HMI: ') + r.sc.name : '?'; }
    return multi() && !id.startsWith('hmi') ? t + ' – ' + p.device.name : t;
  }
  function tabValid(key) {
    const [pid, id] = splitTab(key);
    if (!pid) return PROJECT_TABS.has(id);
    const p = plcById(pid);
    if (!p) return false;
    if (id.startsWith('watch:')) return !!p.watch[+id.slice(6)];
    if (id.startsWith('block:')) return p.blocks.some((x) => x.id === id.slice(6));
    if (id.startsWith('hmi:')) return !!hmiScreenOf(p, id.slice(4));
    if (id.startsWith('udt:')) return (p.types || []).some((u) => u.id === id.slice(4));
    if (id === 'hmidev') return !!p.hmi;
    return true;
  }
  function openTab(id) {
    if (!S.project && !PROJECT_TABS.has(id)) return;
    const key = tabKey(id);
    if (S.tabs.indexOf(key) < 0) S.tabs.push(key);
    setTimeout(updateTagList, 0);
    if (S.active !== id && id.startsWith('block:')) S.sel = { net: -1, ids: [] };
    S.active = id;
    closeOpEditor();
    renderTabs(); renderTree(); renderEditor(); renderInsp();
  }
  function activateTabKey(key) {
    const [pid, id] = splitTab(key);
    if (pid && (!S.project || S.project.id !== pid)) activatePlc(pid, true);
    openTab(id);
  }
  function closeTab(key) {
    S.tabs = S.tabs.filter((t) => t !== key);
    if (tabKey(S.active) === key) {
      const rest = S.tabs.filter((t) => { const [pid] = splitTab(t); return !pid || (S.project && pid === S.project.id); });
      S.active = rest.length ? splitTab(rest[rest.length - 1])[1] : null;
    }
    renderTabs(); renderTree(); renderEditor();
  }
  function renderTabs() {
    const t = $('#tabs');
    t.innerHTML = '';
    S.tabs = S.tabs.filter(tabValid);
    if (S.active && S.tabs.indexOf(tabKey(S.active)) < 0) S.active = null;
    for (const key of S.tabs) {
      const [pid, id] = splitTab(key);
      const on = S.active && tabKey(S.active) === key;
      t.append(h('div', { class: 'tab' + (on ? ' on' : ''), onclick: () => activateTabKey(key) }, tabTitle(id, pid ? plcById(pid) : null), h('button', { class: 'x', title: 'Bezárás', onclick: (e) => { e.stopPropagation(); closeTab(key); } }, '×')));
    }
  }

  // ---------------- Szerkesztő terület ----------------
  // A szerkesztő görgethető részei: újrarajzoláskor (pl. jelölő pipálása után) a görgetés a helyén marad (Studio 0.6.3 –
  // addig minden kattintás után a lap tetejére ugrott)
  function renderEditor() {
    const ed = $('#editor');
    const key = (S.project ? S.project.id : '') + '~' + (S.active || '');
    const saved = ed.dataset.view === key ? saveScrolls(ed) : null;
    renderEditorBody(ed);
    watchEdBar(ed);
    ed.dataset.view = key;
    if (!saved || !saved.length) return;
    const restore = () => { if (ed.dataset.view === key) restoreScrolls(ed, saved); };
    restore();
    requestAnimationFrame(restore);   // a hálózati vászon mérete csak a rajzolás után áll be
  }
  // a táblázatok ragadós fejléce az eszközsor alatt áll meg, akkor is, ha az több sorba törik
  let edBarObs = null;
  function watchEdBar(ed) {
    if (edBarObs) edBarObs.disconnect();
    const bar = ed.querySelector('.edbar'), set = () => ed.style.setProperty('--edbar-h', (bar ? Math.floor(bar.getBoundingClientRect().height) : 0) + 'px');
    set();
    if (bar && window.ResizeObserver) { edBarObs = new ResizeObserver(set); edBarObs.observe(bar); }
  }
  function renderEditorBody(ed) {
    closeOpEditor();
    if (S.project) T.useTypes(S.project);
    closeCtxMenu();
    ed.innerHTML = '';
    ed.classList.remove('toggle-mode');
    const a = S.active;
    { const cc = $('#cards'); if (cc && cc.dataset.kind && cc.dataset.kind !== (a && a.startsWith('hmi:') ? 'hmi' : 'plc')) renderCards(); }
    if (a === 'net') { renderNetView(ed); return; }
    if (a === 'tdd') { renderTddEditor(ed); return; }
    if (a && S.project && a === 'hmidev') { renderHmiDevice(ed); return; }
    if (!a || !S.project) { ed.append(h('div', { class: 'empty-ed' }, h('div', { html: IC.logo, style: { width: '64px', opacity: .6 } }), 'Nyiss meg egy elemet a projektnavigátorban.')); return; }
    if (a.startsWith('block:')) { const b = blockById(a.slice(6)); if (!b) return; if (b.type === 'DB') renderDbEditor(ed, b); else renderBlockEditor(ed); }
    else if (a === 'tags') renderTagEditor(ed);
    else if (a === 'device') renderDeviceEditor(ed);
    else if (a.startsWith('watch:')) renderWatchEditor(ed, +a.slice(6));
    else if (a === 'xref') renderXref(ed);
    else if (a === 'pinfo') renderProgInfo(ed);
    else if (a.startsWith('udt:')) renderUdtEditor(ed, (S.project.types || []).find((u) => u.id === a.slice(4)));
    else if (a.startsWith('hmi:')) HE.renderScreenEditor(ed, a.slice(4));
  }

  // ==================================================================
  // Blokkszerkesztő (LAD / FBD)
  // ==================================================================
  function edCtx() {
    const c = S.compiled;
    const addrTags = new Map();
    for (const t of S.project.tags) { const a = T.parseAddress(t.addr); if (a && t.name) addrTags.set(a.text, t.name); }
    void c;
    return { symbols: symCtxFor(block()), addrTags, sel: new Set(S.sel.ids), errIds: S.errIds, monitor: monCtx(), lang: block().lang, zoom: S.zoom, callDef, forces: activeForces(), picked: S.selSlot ? S.selSlot.sid + '|' + S.selSlot.idx : null };
  }
  function monitorValid() {
    if (!S.compiled) return false;
    if (S.target === 'sim') return !!S.sim.vm && S.sim.loadedCrc === S.compiled.crc;
    return !!S.plc && S.plc.crc === S.compiled.crc && S.plc.hasProgram;
  }
  // FB megfigyelésekor a kiválasztott példány-DB kezdőcíme
  function fbInstances(fb) { return S.project.blocks.filter((d) => d.type === 'DB' && d.instanceOf && d.instanceOf.toLowerCase() === fb.name.toLowerCase()); }
  function monDiBase(b) {
    if (!b || b.type !== 'FB' || !S.compiled) return null;
    const list = fbInstances(b);
    if (!list.length) return null;
    S.monInst = S.monInst || {};
    let nm = S.monInst[b.id];
    if (!nm || !list.some((d) => d.name === nm)) nm = S.monInst[b.id] = list[0].name;
    const info = S.compiled.dbs.get(nm.toLowerCase());
    return info ? info.base : null;
  }
  function monCtx() {
    if (!S.monitor || !S.snap || !S.compiled) return null;
    const b = block();
    const diBase = monDiBase(b);
    const instOffset = {};
    for (const i of S.compiled.instances) {
      if (!i.rel) instOffset[i.name.toLowerCase()] = { area: 3, off: i.offset };
      else if (i.blockId === b.id && diBase !== null) instOffset[i.name.toLowerCase()] = { area: 6, off: diBase + i.offset };
    }
    return { mem: S.snap.mem, trace: S.snap.trace, traceMap: S.compiled.traceMap, valid: monitorValid(), instOffset, diBase };
  }
  // Blokkhívás "doboz-definíciója" a hívott blokk interfészéből
  function callDef(el) {
    const cb = S.project.blocks.find((b) => (b.type === 'FC' || b.type === 'FB') && b.name.toLowerCase() === String(el.block || '').toLowerCase());
    if (!cb) return { key: 'CALL', title: el.block || '???', sub: 'nem létezik', flowIn: 'EN', flowOut: 'ENO', in: [], out: [], isCall: true, missing: true };
    const ifc = cb.iface || {};
    const pin = (v) => ({ n: v.name, t: v.type, opt: true });
    const ins = [].concat(ifc.Input || [], ifc.InOut || []).filter((v) => v && v.name).map(pin);
    const outs = (ifc.Output || []).filter((v) => v && v.name).map(pin);
    if (cb.type === 'FC' && ifc.Return && ifc.Return !== 'Void') outs.unshift({ n: 'Ret_Val', t: ifc.Return });
    return { key: 'CALL', title: cb.name, sub: cb.type + cb.number, flowIn: 'EN', flowOut: 'ENO', in: ins, out: outs, inst: cb.type === 'FB' ? 1 : 0, isCall: true, block: cb };
  }
  const boxDefOf = (el) => (el.k === 'CALL' ? callDef(el) : T.boxDefOf(el));
  // példányos elem (időzítő/számláló/él doboz vagy időzítő-tekercs): másoláskor új példánynevet kap
  const hasOwnInst = (x) => (x.t === 'B' && T.BOX[x.k] && T.BOX[x.k].inst) || (x.t === 'O' && T.COILS[x.k] && T.COILS[x.k].timer);
  const boxPins = (el) => { const b = boxDefOf(el); return b.isCall ? b.in.concat(b.out) : T.boxOperandPins(b); };

  function renderBlockEditor(ed) {
    const b = block(), ro = isRo(b);
    ed.classList.toggle('toggle-mode', !!S.toggleMode);
    const bar = h('div', { class: 'edbar' },
      h('div', { class: 'seg', title: 'Programozási nyelv' },
        h('button', { class: b.lang === 'LAD' ? 'on' : '', onclick: () => setLang('LAD') }, 'LAD'),
        h('button', { class: b.lang === 'FBD' ? 'on' : '', onclick: () => setLang('FBD') }, 'FBD')),
      ...(ro ? [] : b.lang === 'LAD' ? [
        edBtn(LADI.NO, 'Záróérintkező (F9)', () => quickInsert('NO'), '0:0'),
        edBtn(LADI.NC, 'Nyitóérintkező (F10)', () => quickInsert('NC'), '0:1'),
        edBtn(LADI.COIL, 'Tekercs (Shift+F7)', () => quickInsert('COIL'), '0:3'),
        edBtn(LADI.BOX, 'Üres doboz – válassz utasítást (F8)', () => quickInsert('BOX'), 'emptybox'),
        edBtn(LADI.BRANCH, 'Párhuzamos ág a kijelölt elemek köré', openBranch),
        edBtn(LADI.OPENBR, 'Ág nyitása a kijelölt elem után, kijelölés nélkül a bal sínről (Shift+F8)', () => openBranchCmd(), 'openbranch'),
        edBtn(LADI.CLOSEBR, 'Ág zárása: a nyitott leágazás bekötése (Shift+F9)', closeBranchCmd),
      ] : [
        edBtn(LADI.AND, 'ÉS bemenet hozzáadása (F9)', () => quickInsert('NO'), '0:0'),
        edBtn(LADI.OR, 'VAGY kapcsolat a kijelölés köré (Shift+F8)', openBranch),
        edBtn(LADI.NC, 'Negált bemenet (F10)', () => quickInsert('NC'), '0:1'),
        edBtn(LADI.ASSIGN, 'Hozzárendelés (Shift+F7)', () => quickInsert('COIL'), '0:3'),
        edBtn(LADI.BOX, 'Üres doboz – válassz utasítást (F8)', () => quickInsert('BOX'), 'emptybox'),
      ]),
      ...(ro ? [] : [h('div', { class: 'tsep' }),
        edBtn(LADI.NET, 'Új hálózat beszúrása', addNetwork),
        edBtn(LADI.DEL, 'Kijelölt elem vagy hálózat törlése (Del)', deleteSel)]),
      h('div', { class: 'tsep' }),
      h('button', { class: 'ib', title: 'Kicsinyítés', html: IC.zout, onclick: () => zoom(-0.1) }),
      h('span', { style: { minWidth: '40px', textAlign: 'center', color: 'var(--muted)' } }, Math.round(S.zoom * 100) + '%'),
      h('button', { class: 'ib', title: 'Nagyítás', html: IC.zin, onclick: () => zoom(0.1) }),
      h('div', { class: 'tsep' }),
      h('button', { class: 'tb' + (S.monitor ? ' active' : ''), html: IC.monitor + '<span>Megfigyelés</span>', onclick: toggleMonitor }),
    );
    const obk = T.obKindOf(b);
    const kindText = b.type === 'OB' ? (OB_KIND_TEXT[obk] || 'Szervezőblokk') : b.type === 'FC' ? 'Függvény (FC) – nincs saját memóriája' : 'Funkcióblokk (FB) – példány-DB-ben tárolja az állapotát';
    const instSel = b.type === 'FB' && S.monitor ? (() => {
      const list = fbInstances(b);
      monDiBase(b);
      return h('label', { class: 'hint', style: { marginLeft: '14px' } }, 'Megfigyelt példány: ',
        list.length ? h('select', { onchange: (e) => { S.monInst[b.id] = e.target.value; refreshEditorLive(true); updateValueCells(); } }, list.map((d) => h('option', { value: d.name, selected: S.monInst && S.monInst[b.id] === d.name }, d.name))) : h('i', {}, 'nincs példány-DB'));
    })() : null;
    const libT = b.lib && tddCatalog().find((c) => c.tdd.id === b.lib.tdd);
    const head = h('div', { class: 'blockhead' },
      h('h2', {}, blockLabel(b), h('span', { style: { fontWeight: 400, color: 'var(--muted)', fontSize: '12px', marginLeft: '10px' } }, kindText),
        b.lib ? h('span', { class: 'lib-tag', id: 'lib-tag', title: `Az eszközleíróval érkezett (${b.lib.name} ${b.lib.version}). ${ro ? 'Megnyithatod és megfigyelheted, de írásvédett.' : 'A projektbeli másolat szerkeszthető, a leírót ez nem változtatja meg.'}` }, `eszközblokk: ${libT ? libT.tdd.model : b.lib.tdd}`) : null,
        ro ? h('button', { class: 'lib-tag ro-tag', id: 'ro-tag', title: 'A szerkesztés a Projektbeállításokban engedélyezhető – kattints a megnyitásához', onclick: projectSettings }, '🔒 írásvédett') : null, instSel),
      h('textarea', { rows: 1, placeholder: 'Blokk megjegyzés…', onchange: (e) => mutate(() => { b.comment = e.target.value; }, { keepEditor: true }) }, b.comment || ''));
    ed.append(bar, head);
    if (obk && T.OB_KINDS[obk].code) ed.append(obPropsBar(b, obk));
    ed.append(renderIfaceEditor(b));
    if (S.monitor) {
      const valid = monitorValid();
      let msg;
      if (!S.snap) msg = S.target === 'sim' ? 'Megfigyelés: a szimulátorba még nincs program letöltve (Letöltés gomb).' : 'Megfigyelés: nincs kapcsolat a PLC-vel.';
      else if (!valid) msg = 'Az online (PLC-ben lévő) és az offline program eltér – az áramút nem jeleníthető meg. Töltsd le a programot!';
      ed.append(h('div', { class: 'mon-banner' + (msg ? '' : ' ok'), id: 'mon-banner' }, msg || (S.toggleMode ? 'Kapcsolgatás: kattints egy érintkezőre a be/ki kapcsoláshoz · zöld: áram · kitöltött: zárt · 1/0: a változó értéke.' : 'Megfigyelés – zöld vonal: áram folyik · kitöltött érintkező: zárt (kék: zárt, de nem kap áramot) · 1/0: a változó értéke.')));
    }
    const ctx = edCtx();
    b.networks.forEach((net, ni) => ed.append(renderNetworkBox(net, ni, ctx)));
    if (ro) { roFields(ed); return; }
    ed.append(h('div', { class: 'drop-new', 'data-newnet': '1', onclick: addNetworkEnd }, '+ Új hálózat (vagy húzz ide egy utasítást)'));
  }
  // írásvédett blokk: a mezők csak olvashatók, a hozzáadó / törlő gombok nem látszanak; lenyitni, megfigyelni lehet
  function roFields(root) {
    for (const x of root.querySelectorAll('.blockhead textarea, .iface input, .iface select, .iface .arr-type, .network input, .network textarea')) x.disabled = true;
    for (const x of root.querySelectorAll('.iface .addrow, .iface .del, .iface .g-tb')) x.remove();
  }
  function edBtn(svg, title, f, drag) { return h('button', Object.assign({ class: 'ib', title: title + (drag ? ' – húzhatod is a hálózatba' : ''), html: svg, onclick: f }, drag ? { draggable: 'true', 'data-drag': drag, ondragstart: (e) => startDrag(e, drag), ondragend: endDrag } : {})); }

  // Adattípus-választó: elemi típusok, és ha lehet, tömb. Az „Array” választásakor kis lenyíló ablak kéri az elemtípust
  // és a határokat (arrayPopover); kész tömbnél a típus gombja ugyanezt nyitja újra.
  // a választható struktúratípusok: DTL, Struct (helyben megadott tagokkal), és a PLC-adattípusok ("Név")
  const udtNames = () => ((S.project && S.project.types) || []).filter((u) => u && String(u.name || '').trim()).map((u) => '"' + String(u.name).trim() + '"');
  function typeSelect(cur, onSet, allowArr, noStr, instOf) {
    // String[n]: a választó „String”, mellette a legnagyobb hossz (1..254)
    const sdesc = noStr ? null : T.stringDesc(cur);
    if (sdesc && !/^\s*array/i.test(String(cur))) {
      const inner = typeSelect('String', (t) => onSet(t), allowArr, true);
      const len = h('input', { type: 'number', class: 'str-len', min: 1, max: 254, value: sdesc.str, title: 'A szöveg legnagyobb hossza (1–254 karakter) – String[n]',
        onchange: (e) => { const n = Math.max(1, Math.min(254, parseInt(e.target.value, 10) || 254)); onSet(n === 254 ? 'String' : `String[${n}]`); } });
      return h('span', { class: 'type-str' }, inner, len);
    }
    const pt = T.parseVarType(cur);
    const isArr = !!(pt && pt.arr) || /^\s*array\s*\[/i.test(String(cur || ''));
    const opts = T.ELEM_TYPES.map((t) => h('option', { value: t, selected: t === cur }, t));
    opts.push(h('option', { value: 'HW_IO', selected: cur === 'HW_IO', title: 'Egy terepi eszköz hardverazonosítója (rendszerállandó)' }, 'HW_IO (hardverazonosító)'));
    if (allowArr) {
      opts.push(h('option', { value: 'DTL', selected: cur === 'DTL' }, 'DTL (dátum és idő)'));
      opts.push(h('option', { value: 'Struct', selected: /^\s*struct\s*$/i.test(cur || '') }, 'Struct (struktúra)'));
      const us = udtNames();
      if (us.length) opts.push(h('optgroup', { label: 'PLC-adattípusok' }, us.map((u) => h('option', { value: u, selected: u.toLowerCase() === String(cur || '').trim().toLowerCase() }, u))));
    }
    // FB Static: rendszer-példányok (IEC_TIMER…) és más FB-k (multipéldány) – instOf = a szerkesztett FB
    const instNames = [];
    if (instOf) {
      opts.push(h('optgroup', { label: 'Időzítő, számláló, él (példány)' }, T.SYS_INST_NAMES.map((t) => { instNames.push(t); return h('option', { value: t, selected: t.toLowerCase() === String(cur || '').trim().toLowerCase() }, t); })));
      const fbs = S.project.blocks.filter((x) => x.type === 'FB' && x !== instOf).map((x) => '"' + x.name + '"');
      if (fbs.length) opts.push(h('optgroup', { label: 'Funkcióblokkok (multipéldány)' }, fbs.map((t) => { instNames.push(t); return h('option', { value: t, selected: t.toLowerCase() === String(cur || '').trim().toLowerCase() }, t); })));
    }
    if (!isArr && cur && !opts.some((o) => o.tagName === 'OPTION' && o.value === cur) && !udtNames().concat(instNames).some((u) => u.toLowerCase() === String(cur).trim().toLowerCase()))
      opts.push(h('option', { value: cur, selected: true }, cur + (T.parseVarType(cur) ? '' : ' (ismeretlen)')));
    if (allowArr || isArr) opts.push(h('option', { value: '__arr', selected: isArr }, 'Array (tömb)'));
    const sel = h('select', { onchange: (e) => {
      if (e.target.value !== '__arr') { closeArrPop(); onSet(e.target.value); return; }
      arrayPopover(sel, cur, onSet, () => { sel.value = isArr ? '__arr' : cur; });
    } }, opts);
    if (!isArr) return sel;
    const btn = h('button', { class: 'arr-type', title: 'A tömb elemtípusa és határai – kattints a módosításhoz. Hivatkozás: Név[3] vagy Név[#i].',
      onclick: (e) => { e.stopPropagation(); arrayPopover(btn, cur, onSet); } }, cur, h('span', { class: 'arr-dd', html: triSvg(true) }));
    return h('span', { class: 'type-arr' }, sel, btn);
  }
  let arrPop = null;
  function closeArrPop() { if (arrPop) { arrPop.close(); arrPop = null; } }
  function arrayPopover(anchor, cur, onSet, onCancel) {
    closeArrPop();
    const pt = T.parseVarType(cur);
    const a = pt && pt.arr;
    const am = /^\s*Array\s*\[[^\]]*\]\s*of\s+(.+?)\s*$/i.exec(String(cur || ''));
    const elem0 = am ? am[1] : pt ? T.TYPE_NAME[pt.type] : 'Int';
    const elemList = T.ELEM_TYPES.concat(['DTL', 'Struct'], udtNames());
    const elemS = h('select', { class: 'arr-elem' }, elemList.map((t) => h('option', { value: t, selected: t.toLowerCase() === String(elem0).toLowerCase() }, t)));
    const loI = h('input', { type: 'number', class: 'arr-lo', value: a ? a.lo : 0, step: 1 });
    const hiI = h('input', { type: 'number', class: 'arr-hi', value: a ? a.hi : 9, step: 1 });
    const info = h('div', { class: 'arr-info' });
    const okB = h('button', { class: 'btn pri' }, 'OK');
    const read = () => {
      const lo = Number(loI.value), hi = Number(hiI.value);
      if (!Number.isInteger(lo) || !Number.isInteger(hi)) return { err: 'A határ egész szám legyen.' };
      if (hi < lo) return { err: 'A felső határ nem lehet kisebb az alsónál.' };
      if (lo < -32768 || hi > 32767) return { err: 'A határok -32768 és 32767 között lehetnek.' };
      if (hi - lo + 1 > T.ARRAY_MAX) return { err: `Legfeljebb ${T.ARRAY_MAX} elem lehet (most ${hi - lo + 1}).` };
      return { text: T.arrayTypeText(lo, hi, elemS.value), n: hi - lo + 1, lo, hi };
    };
    const upd = () => {
      const r = read();
      info.className = 'arr-info' + (r.err ? ' err' : '');
      info.textContent = r.err || `${r.n} elem: [${r.lo}] … [${r.hi}]  →  ${r.text}`;
      okB.disabled = !!r.err;
    };
    const apply = () => { const r = read(); if (r.err) return; done(false); if (r.text !== cur) onSet(r.text); };
    const pop = h('div', { class: 'arr-pop', onclick: (e) => e.stopPropagation(), onmousedown: (e) => e.stopPropagation() },
      h('div', { class: 'arr-pop-h' }, 'Tömb (Array)'),
      h('label', {}, h('span', {}, 'Elemtípus'), elemS),
      h('label', {}, h('span', {}, 'Alsó határ'), loI),
      h('label', {}, h('span', {}, 'Felső határ'), hiI),
      info,
      h('div', { class: 'arr-pop-f' }, h('button', { class: 'btn', onclick: () => done(true) }, 'Mégse'), okB));
    okB.onclick = apply;
    [elemS, loI, hiI].forEach((x) => x.addEventListener('input', upd));
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(true); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); apply(); }
    };
    const onDoc = () => done(true);
    function done(cancel) {
      pop.remove(); document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDoc, true);
      if (arrPop && arrPop.pop === pop) arrPop = null;
      if (cancel && onCancel) onCancel();
    }
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left, window.innerWidth - 270)) + 'px';
    pop.style.top = (r.bottom + 3 + 230 > window.innerHeight ? Math.max(4, r.top - 233) : r.bottom + 3) + 'px';
    document.body.append(pop);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => document.addEventListener('mousedown', (e) => { if (!pop.contains(e.target)) onDoc(); }, { capture: true, once: true }), 0);
    arrPop = { pop, close: () => done(true) };
    upd();
    setTimeout(() => elemS.focus(), 20);
  }
  // Tömbsorok lenyitása (elemek egyenként): kulcs = blokk-id | változónév
  const ARR_ROWS_MAX = 256;
  const arrKey = (b, name) => b.id + '|' + String(name || '').toLowerCase();
  function arrToggle(b, name) {
    S.arrOpen = S.arrOpen || new Set();
    const k = arrKey(b, name);
    if (S.arrOpen.has(k)) S.arrOpen.delete(k); else S.arrOpen.add(k);
    renderEditor();
  }
  // kitöltött háromszög (lenyitás jele) – SVG, így minden betűkészlettel egyformán nagy
  const triSvg = (down) => `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="${down ? 'M1 3h10L6 10z' : 'M3 1v10l7-5z'}"/></svg>`;
  const arrIsOpen = (b, name) => !!(S.arrOpen && S.arrOpen.has(arrKey(b, name)));
  // a lenyitó háromszög és a név
  function arrNameCell(b, v, nameEl, key, depth) {
    const pt = T.parseVarType(v.type, v.members);
    const k = key || v.name;
    const pad = depth ? { paddingLeft: (depth * 16) + 'px' } : null;
    if (!pt || (!pt.arr && !pt.st)) return h('td', { class: depth ? 'st-name' : '', style: pad }, depth ? h('span', { class: 'st-sp' }) : null, nameEl);
    const open = arrIsOpen(b, k);
    const tip = pt.arr ? `Elemek ${open ? 'elrejtése' : 'megjelenítése (' + pt.arr.n + ')'}` : `Tagok ${open ? 'elrejtése' : 'megjelenítése (' + pt.st.members.length + ')'}`;
    return h('td', { class: 'arr-name', style: pad }, h('button', { class: 'arr-tw', title: tip, 'data-open': open ? '1' : '0', 'data-tw': k, html: triSvg(open), onclick: () => arrToggle(b, k) }), nameEl);
  }
  // Struktúra tagjainak sorai (lenyitva): mk(tag) adja a sor celláit; a beágyazott (nem tömb) struktúrák is lenyithatók.
  // tag = { m, raw, list, full (pl. "Motor.T"), path (a legfelső változóhoz képest), depth, inline (a tagok itt szerkeszthetők) }
  function structRows(b, v, mk, opts) {
    opts = opts || {};
    const full = opts.full || v.name, path = opts.path || '', depth = opts.depth || 1;
    const pt = T.parseVarType(v.type, v.members);
    if (!pt || !pt.st || pt.arr || !arrIsOpen(b, full)) return [];
    const inline = /^\s*struct\s*$/i.test(v.type) && Array.isArray(v.members) && opts.edit !== false;
    const out = [];
    for (const m of pt.st.members) {
      const f2 = full + '.' + m.name, p2 = path ? path + '.' + m.name : m.name;
      const tag = { m, raw: m.raw, list: inline ? v.members : null, full: f2, path: p2, depth, inline };
      out.push(h('tr', { class: 'st-mem', 'data-stm': f2 }, mk(tag)));
      if (m.st && !m.arr) out.push(...structRows(b, { name: m.name, type: m.typeText, members: m.raw && m.raw.members }, mk, { full: f2, path: p2, depth: depth + 1, edit: inline ? opts.edit : false }));
    }
    if (inline && opts.addRow) out.push(opts.addRow(v, depth, full));
    return out;
  }
  // új tag hozzáadása a helyben megadott struktúrához
  function structAddRow(b, v, depth, cols, full) {
    return h('tr', { class: 'st-add' }, h('td', {}, ''), h('td', { colspan: cols - 1, style: { paddingLeft: (depth * 16 + 6) + 'px' } },
      h('button', { class: 'addrow', 'data-stadd': full, title: 'Új tag a struktúrában', onclick: () => mutate(() => { v.members.push({ name: uniqueMemberName(v.members), type: 'Bool', start: '', comment: '' }); }) }, '+ új tag')));
  }
  const uniqueMemberName = (list) => { const used = new Set(list.map((x) => lcName(x.name))); for (let n = 1; n < 999; n++) if (!used.has('tag_' + n)) return 'Tag_' + n; return 'Tag_' + Date.now(); };
  // típusváltáskor a Struct (és a Struct-tömb) üres taglistát kap
  function ensureMembers(v) {
    if (/^\s*struct\s*$/i.test(v.type) || /of\s+struct\s*$/i.test(v.type)) { if (!Array.isArray(v.members) || !v.members.length) v.members = [{ name: 'Tag_1', type: 'Bool', start: '', comment: '' }]; }
    else if (v.members) delete v.members;
    if (v.starts && !T.isStructTypeText(v.type)) delete v.starts;
  }
  // egy tag (nem a legfelső változó) mezőinek szerkesztése
  function memberCells(b, tag, cols) {
    const { m, raw, list, depth } = tag;
    const name = tag.inline ? h('input', { value: m.name, 'data-c': 'name', onchange: (e) => { const nv = e.target.value.trim(); if (nv && nv !== raw.name) mutate(() => { raw.name = nv; }); } }) : h('span', { class: 'st-n' }, m.name);
    const type = tag.inline ? typeSelect(raw.type, (t) => mutate(() => { raw.type = t; ensureMembers(raw); }), true) : h('span', { class: 'st-t' }, m.typeText);
    const del = tag.inline ? h('button', { class: 'del', title: 'Tag törlése', onclick: () => mutate(() => { const i = list.indexOf(raw); if (i >= 0) list.splice(i, 1); }) }, '✕') : null;
    return { name: arrNameCell(b, { name: m.name, type: m.typeText, members: raw && raw.members }, name, tag.full, depth), type, del };
  }
  // a tömb értékeinek összefoglalója a fő sorban (az elemeket lenyitva lehet szerkeszteni)
  function arrSummary(b, v, txt) {
    const pt = T.parseVarType(v.type);
    const parts = T.splitArrayValues(txt, pt.type);
    const shown = parts.slice(0, 6).map((x) => x || '0').join('; ') + (parts.length > 6 ? '; …' : '');
    return h('span', { class: 'arr-sum', title: 'Az elemek értékét a tömb lenyitásával (▸) adhatod meg.', onclick: () => { if (!arrIsOpen(b, v.name)) arrToggle(b, v.name); } }, parts.length ? shown : '0 (elemenként ▸)');
  }
  // Tömbelem-érték mezője: a módosítás újrarajzolja a táblát, ezért a mentést a fókuszváltás UTÁN végezzük,
  // és az újrarajzolás után a fókusz visszakerül oda, ahová a felhasználó kattintott / Tab-bal lépett (data-fk).
  // Enter: a következő elem mezőjére lép (Shift+Enter: az előzőre).
  function arrElemInput(fk, value, onSet, k) {
    return h('input', { value, placeholder: '0', 'data-fk': fk + '|' + k,
      onchange: (e) => { const v = e.target.value; setTimeout(() => keepFocus(() => onSet(v)), 0); },
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const nk = k + (e.shiftKey ? -1 : 1);
        const nx = document.querySelector(`input[data-fk="${CSS.escape(fk + '|' + nk)}"]`);
        if (nx) { nx.focus(); nx.select(); } else e.target.blur();
      } });
  }
  function keepFocus(fn) {
    const a = document.activeElement;
    const key = a && a.dataset ? a.dataset.fk : null;
    fn();
    if (!key) return;
    const n = document.querySelector(`input[data-fk="${CSS.escape(key)}"]`);
    if (n && document.activeElement !== n) { n.focus(); n.select(); }
  }
  // a lenyitott tömb elemsorai; cols(i, k) adja a sor celláit (k = 0-tól számolt sorszám)
  function arrElemRows(b, v, cols) {
    const pt = T.parseVarType(v.type, v.members);
    if (!pt || !pt.arr || !arrIsOpen(b, v.name)) return [];
    const out = [];
    const n = Math.min(pt.arr.n, ARR_ROWS_MAX);
    for (let k = 0; k < n; k++) out.push(h('tr', { class: 'arr-el', 'data-ael': v.name + '[' + (pt.arr.lo + k) + ']' }, cols(pt.arr.lo + k, k, pt)));
    if (pt.arr.n > n) out.push(h('tr', { class: 'arr-el' }, h('td', { colspan: 9, class: 'hint', style: { padding: '3px 30px' } }, `… további ${pt.arr.n - n} elem (a megfigyelőtáblában egyenként is elérhetők: ${v.name}[${pt.arr.lo + n}] …)`)));
    return out;
  }

  // Tömb megfigyelt értéke: az első elemek felsorolása (a többi a buborékban)
  function arrayValueText(mem, area, off, bit, type, arr, base) {
    const vals = [];
    for (let i = arr.lo; i <= arr.hi && vals.length < 64; i++) {
      const ea = T.arrayElemAddr(off, bit, type, arr, i);
      const v = T.readOperandValue(mem, { kind: 'mem', area, offset: ea.off, bit: ea.bit, type }, base);
      if (v === null) return '';
      vals.push(`[${i}] ${T.formatValue(v, type)}`);
    }
    const short = vals.slice(0, 8).map((x) => x.replace(/^\[\S+\] /, '')).join(', ') + (arr.n > 8 ? ', …' : '');
    return { text: short, title: vals.join('\n') + (arr.n > 64 ? '\n…' : '') };
  }
  function elemValueText(mem, area, off, bit, type, arr, ix, base) {
    const ea = T.arrayElemAddr(off, bit, type, arr, ix);
    return T.formatValue(T.readOperandValue(mem, { kind: 'mem', area, offset: ea.off, bit: ea.bit, type }, base), type);
  }
  function setValCell(td, r) {
    if (r && typeof r === 'object') { td.textContent = r.text; td.title = r.title; } else { td.textContent = r || ''; if (td.title) td.title = ''; }
  }

  // ---------- blokk-interfész (Input/Output/InOut/Static/Temp/Return) ----------
  const SEC_DESC = { Input: 'bemenő paraméterek', Output: 'kimenő paraméterek', InOut: 'be- és kimenő paraméterek', Static: 'megmaradó belső változók (példány-DB)', Temp: 'átmeneti változók (minden hívásnál törlődnek)' };
  function renderIfaceEditor(b) {
    S.ifaceOpen = S.ifaceOpen || {};
    if (S.ifaceOpen[b.id] === undefined) S.ifaceOpen[b.id] = b.type !== 'OB';
    const open = S.ifaceOpen[b.id];
    const secs = T.IFACE_SECTIONS[b.type] || [];
    const isFB = b.type === 'FB';
    const lay = S.compiled && S.compiled.ifaces ? S.compiled.ifaces[b.id] : null;
    const wrap = h('div', { class: 'iface' });
    const count = secs.reduce((a, sn) => a + (b.type === 'OB' && sn === 'Input' ? T.obStartInfo(b).length : (b.iface[sn] || []).length), 0);
    wrap.append(h('div', { class: 'iface-h', onclick: () => { S.ifaceOpen[b.id] = !open; renderEditor(); } },
      h('span', { class: 'tw' }, open ? '▾' : '▸'), h('b', {}, 'Blokk-interfész'), h('span', { class: 'hint' }, ` – ${count} változó` + (b.type === 'FC' && b.iface.Return !== 'Void' ? `, visszatérési érték: ${b.iface.Return}` : '') + ' · hivatkozás a hálózatban: #Név')));
    if (!open) return wrap;
    const types = T.ELEM_TYPES;
    const rows = [];
    const setV = (sn, i, f, v) => ifaceSet(b, sn, i, f, v);
    for (const sn of secs) {
      // a szervezőblokk Input része az indítási adatok (a CPU tölti ki, rögzített elrendezés – csak olvasható)
      if (b.type === 'OB' && sn === 'Input') {
        const info = T.obStartInfo(b);
        rows.push(h('tr', { class: 'sec' }, h('td', { colspan: 6 }, h('b', {}, 'Input'), h('span', { class: 'hint' }, ' – indítási adatok (a CPU tölti ki, csak olvasható)'))));
        if (!info.length) rows.push(h('tr', { class: 'ob-info' }, h('td', { class: 'num' }, ''), h('td', { colspan: 5, class: 'hint' }, 'Ennek a szervezőblokknak nincsenek indítási adatai.')));
        for (const v of info) {
          const loc = lay && lay.locals.get(v.name.toLowerCase());
          rows.push(h('tr', { class: 'ob-info', 'data-obinfo': v.name }, h('td', { class: 'num' }, 'L'), h('td', {}, h('span', { class: 'ro' }, v.name)), h('td', {}, h('span', { class: 'ro' }, v.type)),
            h('td', { class: 'val', 'data-ifv': '' }), h('td', {}, h('span', { class: 'ro hint' }, v.comment)), h('td', { class: 'act', title: loc ? 'Eltolás: ' + (loc.type === T.T.BOOL ? `${loc.offset}.${loc.bit}` : `${loc.offset}.0`) : '' }, '')));
        }
        continue;
      }
      const list = b.iface[sn] || [];
      rows.push(h('tr', { class: 'sec' }, h('td', { colspan: isFB ? 7 : 6 }, h('b', {}, sn), h('span', { class: 'hint' }, ' – ' + SEC_DESC[sn]),
        h('button', { class: 'addrow', title: 'Új változó', onclick: () => { mutate(() => list.push({ name: newVarName(b, sn), type: sn === 'Input' || sn === 'Output' ? 'Bool' : 'Int', default: '', comment: '' })); } }, '+ új'))));
      list.forEach((v, i) => {
        const loc = lay && lay.locals.get(String(v.name || '').toLowerCase());
        const offTxt = loc ? (loc.type === T.T.BOOL ? `${loc.offset}.${loc.bit}` : `${loc.offset}.0`) : '';
        const vpt = T.parseVarType(v.type, v.members) || {};
        const isArr = !!vpt.arr, isSt = !!vpt.st && !vpt.arr;
        rows.push(h('tr', { 'data-if': sn + ':' + i, 'data-gk': 'if:' + b.id + ':' + sn, 'data-gi': i },
          h('td', Object.assign({ class: 'num' }, v.name && !vpt.arr && !vpt.st && !isRo(b) ? { draggable: 'true', title: 'Húzd egy operandus helyére', ondragstart: (e) => startOpDrag(e, '#' + v.name), ondragend: endDrag } : {}), sn === 'Temp' ? 'L' : isFB ? 'DI' : 'L'),
          arrNameCell(b, v, h('input', { value: v.name, 'data-c': 'name', onchange: (e) => setV(sn, i, 'name', e.target.value.trim()) })),
          h('td', {}, cellC(typeSelect(v.type, (t) => setV(sn, i, 'type', t), sn === 'Static' || sn === 'Temp', false, isFB && sn === 'Static' ? b : null), 'type')),
          isFB ? h('td', {}, sn === 'Temp' ? h('span', { class: 'hint', style: { padding: '0 6px' } }, '–') : vpt.st ? h('span', { class: 'hint st-hint' }, isSt ? 'tagonként ▸' : vpt.st.name + ' elemek') : isArr ? arrSummary(b, v, v.default) : h('input', { value: v.default || '', placeholder: 'alapérték', 'data-c': 'default', onchange: (e) => setV(sn, i, 'default', e.target.value.trim()) })) : null,
          h('td', { class: 'val', 'data-ifv': sn !== 'Temp' && isFB ? String(v.name || '') : '' }),
          h('td', {}, h('input', { value: v.comment || '', placeholder: 'megjegyzés', 'data-c': 'comment', onchange: (e) => setV(sn, i, 'comment', e.target.value) })),
          h('td', { class: 'act', title: offTxt ? 'Eltolás: ' + offTxt : '' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => list.splice(i, 1)) }, '✕'))));
        rows.push(...arrElemRows(b, v, (ix, k, pt) => [
          h('td', { class: 'num' }, ''),
          h('td', { class: 'arr-iname' }, `${v.name}[${ix}]`),
          h('td', { class: 'arr-etype' }, pt.st ? pt.st.name : T.TYPE_NAME[pt.type]),
          isFB ? h('td', {}, sn === 'Temp' || pt.st ? h('span', { class: 'hint', style: { padding: '0 6px' } }, '–')
            : arrElemInput('if|' + b.id + '|' + sn + '|' + v.name, T.splitArrayValues(v.default, pt.type)[k] || '', (val) => setV(sn, i, 'default', T.setArrayValue(v.default, pt.type, k, val)), k)) : null,
          h('td', { class: 'val', 'data-ifv': sn !== 'Temp' && isFB ? String(v.name || '') : '', 'data-ai': ix }),
          h('td', {}, ''), h('td', {}, '')]));
        rows.push(...structRows(b, v, (tag) => {
          const c = memberCells(b, tag);
          const leaf = !tag.m.st && !tag.m.arr;
          const ov = v.starts && v.starts[tag.path];
          return [h('td', { class: 'num' }, ''), c.name, h('td', {}, c.type),
            isFB ? h('td', {}, sn === 'Temp' || !leaf ? h('span', { class: 'hint', style: { padding: '0 6px' } }, sn === 'Temp' ? '–' : '') : h('input', { value: ov || '', placeholder: tag.m.def ? String(tag.m.def) : 'alapérték', 'data-stv': tag.path,
              onchange: (e) => { const val = e.target.value.trim(); mutate(() => { const sv = Object.assign({}, v.starts || {}); if (val) sv[tag.path] = val; else delete sv[tag.path]; if (Object.keys(sv).length) v.starts = sv; else delete v.starts; }); } })) : null,
            h('td', { class: 'val', 'data-ifv': sn !== 'Temp' && isFB ? tag.full : '' }),
            h('td', {}, tag.inline ? h('input', { value: tag.raw.comment || '', placeholder: 'megjegyzés', onchange: (e) => mutate(() => { tag.raw.comment = e.target.value; }) }) : h('span', { class: 'hint' }, tag.m.comment || '')),
            h('td', { class: 'act' }, c.del)];
        }, { addRow: (sv, depth, full) => structAddRow(b, sv, depth, isFB ? 7 : 6, full) }));
      });
    }
    if (b.type === 'FC') {
      rows.push(h('tr', { class: 'sec' }, h('td', { colspan: 6 }, h('b', {}, 'Return'), h('span', { class: 'hint' }, ' – visszatérési érték (#Ret_Val): '),
        h('select', { onchange: (e) => mutate(() => { b.iface.Return = e.target.value; }) }, ['Void'].concat(types).map((t) => h('option', { value: t, selected: t === b.iface.Return }, t === 'Void' ? 'Void (nincs)' : t))))));
    }
    const table = h('table', { class: 'grid iface-t' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), isFB ? h('th', {}, 'Alapérték') : null, h('th', {}, 'Megfigyelt érték'), h('th', {}, 'Megjegyzés'), h('th', {}))),
      h('tbody', {}, rows));
    sortT(table, 'if:' + b.id);
    wrap.append(table);
    if (!isRo(b)) for (const sn of secs) G.attach(table, ifaceGridSpec(b.id, sn));
    return wrap;
  }
  function newVarName(b, sn) {
    const base = { Input: 'Be', Output: 'Ki', InOut: 'BeKi', Static: 'Stat', Temp: 'Temp' }[sn] || 'Valtozo';
    const used = new Set();
    for (const k of Object.keys(b.iface || {})) if (Array.isArray(b.iface[k])) b.iface[k].forEach((v) => used.add(String(v.name).toLowerCase()));
    for (let n = 1; n < 999; n++) if (!used.has((base + n).toLowerCase())) return base + n;
    return base + Date.now();
  }
  // Operandus-hivatkozások cseréje az egész projektben
  function replaceOperands(fn, onlyBlock, plc) {
    plc = plc || S.project;
    for (const bl of plc.blocks) {
      if (bl.type === 'DB' || (onlyBlock && bl !== onlyBlock)) continue;
      for (const net of bl.networks) T.walk(net.root, (el) => {
        if (el.op) el.op = fn(el.op);
        if (el.mem) el.mem = fn(el.mem);
        if (el.pins) for (const k in el.pins) if (el.pins[k]) el.pins[k] = fn(el.pins[k]);
      });
    }
    if (!onlyBlock) for (const w of plc.watch || []) for (const r of w.rows) r.op = fn(r.op);
  }
  // terepi eszköz átnevezése: a rendszerállandója ("Név~IO") minden PLC programjában követi (az azonosító nem változik)
  function renameHwConst(oldName, newName) {
    const re = new RegExp('"' + reEsc(oldName) + '~IO"', 'gi'), to = '"' + newName + '~IO"', fix = (o, k) => { if (o && typeof o[k] === 'string' && o[k]) o[k] = o[k].replace(re, () => to); };
    for (const p of plcs()) {
      for (const bl of p.blocks) for (const net of bl.networks || []) T.walk(net.root, (el) => { fix(el, 'op'); fix(el, 'mem'); for (const k in el.pins || {}) fix(el.pins, k); });
      for (const w of p.watch || []) for (const r of w.rows) fix(r, 'op');
    }
  }
  const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function ifaceSet(b, sn, i, f, v) {
    const list = b.iface[sn];
    const old = list[i][f];
    if (old === v) return;
    mutate(() => {
      list[i][f] = v;
      if (f === 'type') ensureMembers(list[i]);
      if (f === 'name' && old) {
        // hivatkozások: #Régi a blokkon belül, paraméterlábak a hívásokban, "Példány".Régi
        // tömbindexben is (#A[#Régi]): minden előfordulás, ha utána nem betű/szám jön
        const re = new RegExp('#"?' + reEsc(old) + '"?(?![\\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ])', 'gi');
        replaceOperands((x) => x.replace(re, '#' + v), b);
        if (sn !== 'Temp' && sn !== 'Static') {
          for (const bl of S.project.blocks) if (bl.networks) for (const net of bl.networks) T.walk(net.root, (el) => {
            if (el.t === 'B' && el.k === 'CALL' && String(el.block).toLowerCase() === b.name.toLowerCase() && el.pins && el.pins[old] !== undefined) { el.pins[v] = el.pins[old]; delete el.pins[old]; }
          });
        }
        if (b.type === 'FB') for (const d of fbInstances(b)) {
          const re2 = new RegExp('"' + reEsc(d.name) + '"\\."?' + reEsc(old) + '"?(?![\\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ])', 'gi');
          replaceOperands((x) => x.replace(re2, `"${d.name}".${v}`));
        }
      }
    });
  }

  // ---------- adatblokk (DB) szerkesztő ----------
  function renderDbEditor(ed, db) {
    if (isSysDb(db)) return renderSysDbEditor(ed, db);
    const info = S.compiled && S.compiled.dbs ? S.compiled.dbs.get(db.name.toLowerCase()) : null;
    const head = h('div', { class: 'edbar' },
      h('b', { style: { color: 'var(--heading)', marginRight: '10px' } }, blockLabel(db)),
      h('span', { class: 'hint' }, db.instanceOf ? `Példány-DB – a(z) "${db.instanceOf}" FB állapotát tárolja. A változókat az FB interfészében szerkesztheted.` : 'Globális adatblokk – hivatkozás: "' + db.name + '".Változó' + (db.optimized ? ' (optimalizált elérés)' : ' vagy %DB' + db.number + '.DBW…')),
      h('div', { class: 'grow' }),
      h('label', { class: 'chk retain-chk', title: 'Remanens (Retain): a DB tartalma tápkimaradás és újraindítás után is megmarad (a PLC flash-ében). MRES törli.' },
        h('input', { type: 'checkbox', id: 'db-retain', checked: !!db.retain, onchange: (e) => mutate(() => { if (e.target.checked) db.retain = true; else delete db.retain; }) }), 'Remanens (Retain)'),
      db.instanceOf ? null : h('label', { class: 'chk retain-chk', title: 'Optimalizált elérés: a változók csak a nevükkel érhetők el ("DB".Változó); nincs látható eltolás, abszolút cím (%DB…, P#DB…) és távoli elérés (GET/PUT). Kikapcsolva szabványos elérés: az eltolás látszik, és a DB abszolút címmel, GET/PUT-tal is elérhető.' },
        h('input', { type: 'checkbox', id: 'db-opt', checked: !!db.optimized, onchange: (e) => mutate(() => { if (e.target.checked) db.optimized = true; else delete db.optimized; }) }), 'Optimalizált elérés'),
      h('button', { class: 'tb' + (S.monitor ? ' active' : ''), html: IC.monitor + '<span>Megfigyelés</span>', onclick: toggleMonitor }),
      db.instanceOf ? h('button', { class: 'tb', html: IC.block + '<span>FB megnyitása</span>', onclick: () => { const fb = findBlockByName(db.instanceOf); if (fb) openTab(blockTab(fb)); } }) : null);
    const rows = [];
    const offOf = (name) => { const v = info && info.vars.get(String(name || '').toLowerCase()); return v ? (v.type === T.T.BOOL ? `${v.rel}.${v.bit}` : `${v.rel}.0`) : ''; };
    const offElem = (name, ix) => {
      const v = info && info.vars.get(String(name || '').toLowerCase());
      if (!v || !v.arr) return '';
      const a = T.arrayElemAddr(v.rel, v.bit, v.type, v.arr, ix, v.st);
      return `${a.off}.${a.bit}`;
    };
    if (db.instanceOf) {
      const fb = findBlockByName(db.instanceOf);
      if (fb && fb.iface) for (const sn of ['Input', 'Output', 'InOut', 'Static']) {
        const list = (fb.iface[sn] || []).filter((v) => v && v.name);
        if (!list.length) continue;
        rows.push(h('tr', { class: 'sec' }, h('td', { colspan: 6 }, h('b', {}, sn))));
        list.forEach((v) => {
          const vpt = T.parseVarType(v.type, v.members) || {};
          const isArr = !!vpt.arr;
          rows.push(h('tr', {}, h('td', { class: 'num' }, ''), arrNameCell(db, v, h('span', { style: { padding: '0 6px' } }, v.name)), h('td', { style: { padding: '0 6px' } }, v.type), h('td', { class: 'num' }, offOf(v.name)),
            h('td', { style: { padding: '0 6px', color: 'var(--muted)' } }, vpt.st ? '' : isArr ? arrSummary(db, v, v.default) : v.default || ''), h('td', { class: 'val', 'data-dbv': v.name })));
          rows.push(...arrElemRows(db, v, (ix, k, pt) => [h('td', { class: 'num' }, ''), h('td', { class: 'arr-iname' }, `${v.name}[${ix}]`), h('td', { class: 'arr-etype' }, pt.st ? pt.st.name : T.TYPE_NAME[pt.type]),
            h('td', { class: 'num' }, offElem(v.name, ix)), h('td', { style: { padding: '0 6px', color: 'var(--muted)' } }, pt.st ? '' : T.splitArrayValues(v.default, pt.type)[k] || ''), h('td', { class: 'val', 'data-dbv': v.name, 'data-ai': ix })]));
          rows.push(...structRows(db, v, (tag) => {
            const c = memberCells(db, Object.assign({}, tag, { inline: false }));
            const mv = info && info.vars.get(tag.full.toLowerCase());
            return [h('td', { class: 'num' }, ''), c.name, h('td', { style: { padding: '0 6px' } }, tag.m.typeText), h('td', { class: 'num' }, mv ? (mv.type === T.T.BOOL ? `${mv.rel}.${mv.bit}` : `${mv.rel}.0`) : ''),
              h('td', { style: { padding: '0 6px', color: 'var(--muted)' } }, mv && mv.def != null ? String(mv.def) : ''), h('td', { class: 'val', 'data-dbv': tag.full })];
          }, { edit: false }));
        });
      }
      if (info && info.size) rows.push(h('tr', {}, h('td', { colspan: 6, class: 'hint', style: { padding: '4px 8px' } }, `Méret: ${info.size} bájt (benne az FB belső időzítői/számlálói és élbitjei).`)));
    } else {
      const list = db.vars;
      list.forEach((v, i) => {
        const vpt = T.parseVarType(v.type, v.members) || {};
        const isArr = !!vpt.arr, isSt = !!vpt.st && !vpt.arr;
        rows.push(h('tr', { 'data-gk': 'db:' + db.id, 'data-gi': i },
          h('td', { class: 'num' }, i + 1),
          arrNameCell(db, v, h('input', { value: v.name, 'data-c': 'name', onchange: (e) => dbVarSet(db, i, 'name', e.target.value.trim()) })),
          h('td', {}, cellC(typeSelect(v.type, (t) => dbVarSet(db, i, 'type', t), true), 'type')),
          h('td', { class: 'off' }, offOf(v.name)),
          h('td', {}, isArr ? (vpt.st ? h('span', { class: 'hint st-hint' }, vpt.st.name + ' elemek') : arrSummary(db, v, v.start)) : isSt ? h('span', { class: 'hint st-hint' }, 'tagonként ▸') : h('input', { value: v.start || '', placeholder: 'kezdőérték', 'data-c': 'start', onchange: (e) => dbVarSet(db, i, 'start', e.target.value.trim()) })),
          h('td', { class: 'val', 'data-dbv': v.name }),
          h('td', {}, h('input', { value: v.comment || '', placeholder: 'megjegyzés', 'data-c': 'comment', onchange: (e) => dbVarSet(db, i, 'comment', e.target.value) })),
          h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => list.splice(i, 1)) }, '✕'))));
        rows.push(...arrElemRows(db, v, (ix, k, pt) => [
          h('td', { class: 'num' }, ''),
          h('td', { class: 'arr-iname' }, `${v.name}[${ix}]`),
          h('td', { class: 'arr-etype' }, pt.st ? pt.st.name : T.TYPE_NAME[pt.type]),
          h('td', { class: 'num off' }, offElem(v.name, ix)),
          h('td', {}, pt.st ? '' : arrElemInput('db|' + db.id + '|' + v.name, T.splitArrayValues(v.start, pt.type)[k] || '', (val) => dbVarSet(db, i, 'start', T.setArrayValue(db.vars[i].start, pt.type, k, val)), k)),
          h('td', { class: 'val', 'data-dbv': v.name, 'data-ai': ix }),
          h('td', {}, ''), h('td', {}, '')]));
        rows.push(...structRows(db, v, (tag) => {
          const c = memberCells(db, tag);
          const mv = info && info.vars.get(tag.full.toLowerCase());
          const leaf = !tag.m.st && !tag.m.arr;
          const ov = v.starts && v.starts[tag.path];
          return [h('td', { class: 'num' }, ''), c.name, h('td', {}, c.type),
            h('td', { class: 'num off' }, mv ? (mv.type === T.T.BOOL ? `${mv.rel}.${mv.bit}` : `${mv.rel}.0`) : ''),
            h('td', {}, leaf ? h('input', { value: ov || '', placeholder: tag.m.def ? String(tag.m.def) : 'kezdőérték', 'data-stv': tag.path, title: 'Kezdőérték ebben a DB-ben (üresen a típus alapértéke)',
              onchange: (e) => { const val = e.target.value.trim(); mutate(() => { const sv = Object.assign({}, v.starts || {}); if (val) sv[tag.path] = val; else delete sv[tag.path]; if (Object.keys(sv).length) v.starts = sv; else delete v.starts; }); } }) : ''),
            h('td', { class: 'val', 'data-dbv': tag.full }),
            h('td', {}, tag.inline ? h('input', { value: tag.raw.comment || '', placeholder: 'megjegyzés', onchange: (e) => mutate(() => { tag.raw.comment = e.target.value; }) }) : h('span', { class: 'hint' }, tag.m.comment || '')),
            h('td', { class: 'act' }, c.del)];
        }, { addRow: (sv, depth, full) => structAddRow(db, sv, depth, 8, full) }));
      });
      rows.push(h('tr', { class: 'new', 'data-gk': 'db:' + db.id, 'data-gi': list.length }, h('td', { class: 'num' }, '+'), h('td', { colspan: 7 }, h('input', { placeholder: '<Új változó – írd be a nevét>', 'data-c': 'name', onchange: (e) => {
        const nm = e.target.value.trim(); if (!nm) return;
        mutate(() => list.push({ name: nm, type: 'Bool', start: '', comment: '' }));
      } }))));
    }
    const hdr = db.instanceOf
      ? h('tr', {}, h('th', {}, ''), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), h('th', {}, 'Eltolás'), h('th', {}, 'Alapérték'), h('th', {}, 'Megfigyelt érték'))
      : h('tr', {}, h('th', {}, '#'), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), h('th', { class: 'off' }, 'Eltolás'), h('th', {}, 'Kezdőérték'), h('th', {}, 'Megfigyelt érték'), h('th', {}, 'Megjegyzés'), h('th', {}));
    const table = h('table', { class: 'grid' + (db.optimized && !db.instanceOf ? ' db-opt' : '') }, h('thead', {}, hdr), h('tbody', {}, rows));
    sortT(table, 'db:' + db.id);
    if (!db.instanceOf) head.insertBefore(G.toolbar('db:' + db.id), head.querySelector('.grow').nextSibling);
    ed.append(head, h('div', { class: 'tblwrap' }, table),
      h('div', { class: 'tblwrap hint' }, 'A kezdőértékek letöltéskor és memóriatörléskor (MRES) töltődnek be. ' + (db.optimized && !db.instanceOf
        ? 'Optimalizált elérés: a változókat csak a nevükkel éred el, ezért nincs eltolás. Abszolút címhez (%DB…, P#DB…) és GET/PUT-hoz kapcsold ki az „Optimalizált elérés” jelölőt.'
        : 'Az eltolás a DB-n belüli bájt.bit cím (szabványos elérés) – erre hivatkozik az abszolút cím (%DB…) és a GET/PUT P#-mutatója.')));
    if (!db.instanceOf) G.attach(table, dbGridSpec(db.id));
    updateValueCells();
  }
  // Rendszer-példány-DB (IEC_TIMER, IEC_COUNTER…, R_TRIG): a tagok rögzítettek, csak olvashatók (a PT írható a programból)
  function renderSysDbEditor(ed, db) {
    const st = T.sysInstSt(db.instanceOf);
    const info = S.compiled && S.compiled.dbs ? S.compiled.dbs.get(db.name.toLowerCase()) : null;
    const users = [];
    for (const bl of S.project.blocks) (bl.networks || []).forEach((net, ni) => T.walk(net.root, (x) => { if ((x.t === 'B' || x.t === 'O') && lcName(String(x.inst || '').replace(/"/g, '')) === lcName(db.name)) users.push(`${bl.name} – ${ni + 1}. hálózat (${x.t === 'O' ? '-(' + x.k + ')-' : x.k})`); }));
    const kindTxt = { timer: 'időzítő', counter: 'számláló', trig: 'él-érzékelő' }[st.inst.kind];
    const head = h('div', { class: 'edbar' },
      h('b', { style: { color: 'var(--heading)', marginRight: '10px' } }, blockLabel(db)),
      h('span', { class: 'hint' }, `Példány-DB – egy ${kindTxt} adatai (${st.name} rendszer-adattípus). A tagok olvashatók: "${db.name}".${st.members[st.members.length > 3 ? 3 : 1].name}`),
      h('div', { class: 'grow' }),
      h('label', { class: 'chk retain-chk', title: 'Remanens (Retain): a példány adatai tápkimaradás és újraindítás után is megmaradnak.' },
        h('input', { type: 'checkbox', id: 'db-retain', checked: !!db.retain, onchange: (e) => mutate(() => { if (e.target.checked) db.retain = true; else delete db.retain; }) }), 'Remanens (Retain)'),
      h('button', { class: 'tb' + (S.monitor ? ' active' : ''), html: IC.monitor + '<span>Megfigyelés</span>', onclick: toggleMonitor }));
    const rows = [h('tr', { class: 'sec' }, h('td', { colspan: 6 }, h('b', {}, 'Static')))];
    for (const m of st.members) {
      const v = info && info.vars.get(m.name.toLowerCase());
      rows.push(h('tr', { 'data-sysm': m.name }, h('td', { class: 'num' }, ''), h('td', { style: { padding: '0 6px' } }, m.name), h('td', { style: { padding: '0 6px' } }, T.TYPE_NAME[m.type]),
        h('td', { class: 'num' }, v ? (v.type === T.T.BOOL ? `${v.rel}.${v.bit}` : `${v.rel}.0`) : (m.type === T.T.BOOL ? `${m.off}.${m.bit}` : `${m.off}.0`)),
        h('td', { style: { padding: '0 6px', color: 'var(--muted)' } }, m.readOnly ? 'csak olvasható' : 'írható (-(PT)-, MOVE)'), h('td', { class: 'val', 'data-dbv': m.name })));
    }
    const table = h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), h('th', {}, 'Eltolás'), h('th', {}, 'Elérés'), h('th', {}, 'Megfigyelt érték'))), h('tbody', {}, rows));
    sortT(table, 'db:' + db.id);
    ed.append(head, h('div', { class: 'tblwrap' }, table),
      h('div', { class: 'tblwrap hint', id: 'sysdb-users' }, (users.length ? 'Használja: ' + users.join('; ') + '. ' : 'Egyetlen utasítás sem használja. ')
        + `Méret: ${st.size} bájt. A rendszer-adattípus tagjai rögzítettek; a DB a projektfában a Programblokkok → Rendszerblokkok → Programerőforrások alatt van.`));
    updateValueCells();
  }
  // a cellát jelölő data-c a választómezőre kerül (a tömbnél a típus gombja mellett is a választó az)
  function cellC(el, c) { const s = el.tagName === 'SELECT' ? el : el.querySelector('select'); if (s) s.dataset.c = c; return el; }
  const lcName = (x) => String(x || '').toLowerCase();
  const validType = (t, allowArr) => { const pt = T.parseVarType(t); return !!pt && (allowArr || !pt.arr); };
  function dbGridSpec(id) {
    const db = () => blockById(id) || { vars: [] };
    return {
      key: 'db:' + id, list: () => db().vars, tsv: ['name', 'type', 'start', 'comment'], fillCol: 'name',
      make: () => ({ name: 'Valtozo_1', type: 'Bool', start: '', comment: '' }),
      usedNames: () => new Set(db().vars.map((v) => lcName(v.name))),
      fromObj: (o) => ({ name: String(o.name || '').trim(), type: validType(o.type, true) ? o.type : 'Bool', start: o.start !== undefined ? o.start : (o.default || ''), comment: o.comment || '' }),
    };
  }
  function ifaceGridSpec(id, sn) {
    const b = () => blockById(id);
    const allowArr = sn === 'Static' || sn === 'Temp';
    return {
      key: 'if:' + id + ':' + sn, list: () => { const x = b(); return x && x.iface ? (x.iface[sn] = x.iface[sn] || []) : []; },
      tsv: ['name', 'type', 'default', 'comment'], fillCol: 'name',
      make: () => ({ name: newVarName(b(), sn), type: sn === 'Input' || sn === 'Output' ? 'Bool' : 'Int', default: '', comment: '' }),
      usedNames: () => { const set = new Set(); const x = b(); for (const k of Object.keys((x && x.iface) || {})) if (Array.isArray(x.iface[k])) x.iface[k].forEach((v) => set.add(lcName(v.name))); return set; },
      fromObj: (o) => ({ name: String(o.name || '').trim(), type: validType(o.type, allowArr) ? o.type : (sn === 'Input' || sn === 'Output' ? 'Bool' : 'Int'), default: o.default !== undefined ? o.default : (o.start || ''), comment: o.comment || '' }),
    };
  }
  function dbVarSet(db, i, f, v) {
    const old = db.vars[i][f];
    if (old === v) return;
    mutate(() => {
      db.vars[i][f] = v;
      if (f === 'type') ensureMembers(db.vars[i]);
      if (f === 'name' && old) {
        const re = new RegExp('"' + reEsc(db.name) + '"\\."?' + reEsc(old) + '"?(?![\\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ])', 'gi');
        replaceOperands((x) => x.replace(re, `"${db.name}".${v}`));
      }
    });
  }

  // ---------- PLC-adattípusok (UDT, Studio 0.13.0) ----------
  function uniqueUdtName(base) {
    const used = new Set((S.project.types || []).map((u) => lcName(u.name)));
    for (let n = 1; n < 999; n++) if (!used.has(lcName(base + '_' + n))) return base + '_' + n;
    return base + '_' + Date.now();
  }
  function addUdt() {
    const u = { id: T.newId(), name: uniqueUdtName('Adattipus'), comment: '', members: [{ name: 'Tag_1', type: 'Bool', start: '', comment: '' }] };
    S.treeOpen.add(S.project.id + ':udtF');
    mutate(() => { S.project.types = S.project.types || []; S.project.types.push(u); }, { render: false });
    openTab('udt:' + u.id);
  }
  // a típusra mutató hivatkozások (változók, tagok, tömbök) átírása
  function retypeAll(fn) {
    const fix = (v) => { if (!v) return; if (typeof v.type === 'string') v.type = fn(v.type); (v.members || []).forEach(fix); };
    for (const bl of S.project.blocks) {
      (bl.vars || []).forEach(fix);
      if (bl.iface) for (const k of Object.keys(bl.iface)) if (Array.isArray(bl.iface[k])) bl.iface[k].forEach(fix);
    }
    for (const u of S.project.types || []) (u.members || []).forEach(fix);
  }
  function udtUsers(u) {
    const re = new RegExp('"' + reEsc(u.name) + '"', 'i'), out = [];
    const chk = (v, where) => { if (!v) return; if (re.test(String(v.type || ''))) out.push(where + '.' + v.name); (v.members || []).forEach((m) => chk(m, where + '.' + v.name)); };
    for (const bl of S.project.blocks) {
      (bl.vars || []).forEach((v) => chk(v, bl.name));
      if (bl.iface) for (const k of Object.keys(bl.iface)) if (Array.isArray(bl.iface[k])) bl.iface[k].forEach((v) => chk(v, bl.name));
    }
    for (const x of S.project.types || []) if (x !== u) (x.members || []).forEach((v) => chk(v, x.name));
    return out;
  }
  function setUdtName(u, nn) {
    nn = String(nn || '').trim();
    const old = u.name;
    if (!nn || nn === old) return false;
    if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(nn)) { toast('Érvénytelen név.', 'err'); return false; }
    if ((S.project.types || []).some((x) => x !== u && lcName(x.name) === lcName(nn))) { toast('Már létezik ilyen nevű PLC-adattípus.', 'err'); return false; }
    const re = new RegExp('"' + reEsc(old) + '"', 'gi');
    mutate(() => { u.name = nn; retypeAll((t) => t.replace(re, '"' + nn + '"')); });
    return true;
  }
  async function renameUdt(u) {
    const inp = h('input', { value: u.name, style: { width: '100%' } });
    const ok = await modal('PLC-adattípus átnevezése', h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Új név'), inp), h('p', { class: 'hint' }, 'A típust használó változók is az új nevet kapják.')), [{ label: 'Mégse', value: false }, { label: 'Átnevezés', value: true, cls: 'pri' }], { enter: true });
    if (ok) setUdtName(u, inp.value);
  }
  async function deleteUdt(u) {
    const users = udtUsers(u);
    const ok = await modal('PLC-adattípus törlése', h('div', {}, h('p', {}, `Törlöd a(z) "${u.name}" PLC-adattípust?`),
      users.length ? h('p', { class: 'hint' }, `Használja: ${users.slice(0, 8).join(', ')}${users.length > 8 ? ' …' : ''} – ezek a változók fordítási hibát adnak, amíg más típust nem kapnak.`) : null),
      [{ label: 'Mégse', value: false }, { label: 'Törlés', value: true, cls: 'pri' }]);
    if (!ok) return;
    mutate(() => { S.project.types = S.project.types.filter((x) => x !== u); });
  }
  function renderUdtEditor(ed, u) {
    if (!u) return;
    const errs = S.compiled ? S.compiled.errors.filter((e) => e.where === 'udt' && e.udtId === u.id) : [];
    const head = h('div', { class: 'edbar' },
      h('b', { style: { color: 'var(--heading)', marginRight: '10px' } }, 'PLC-adattípus'),
      h('input', { id: 'udt-name', value: u.name, style: { width: '180px' }, title: 'A típus neve – hivatkozás a változók típusánál: "' + u.name + '"', onchange: (e) => { if (!setUdtName(u, e.target.value)) e.target.value = u.name; } }),
      h('input', { id: 'udt-comment', value: u.comment || '', placeholder: 'megjegyzés', style: { width: '260px', marginLeft: '8px' }, onchange: (e) => mutate(() => { u.comment = e.target.value; }) }),
      h('div', { class: 'grow' }));
    const rows = [];
    const list = u.members = u.members || [];
    const pt = T.parseVarType('"' + u.name + '"');
    list.forEach((v, i) => {
      const vpt = T.parseVarType(v.type, v.members) || {};
      const lay = pt && pt.st && pt.st.members.find((m) => m.raw === v);
      rows.push(h('tr', { 'data-gk': 'udt:' + u.id, 'data-gi': i },
        h('td', { class: 'num' }, i + 1),
        arrNameCell(u, v, h('input', { value: v.name, 'data-c': 'name', onchange: (e) => udtMemberSet(u, i, 'name', e.target.value.trim()) })),
        h('td', {}, cellC(typeSelect(v.type, (t) => udtMemberSet(u, i, 'type', t), true), 'type')),
        h('td', { class: 'num off' }, lay ? (lay.type === T.T.BOOL ? `${lay.off}.${lay.bit}` : `${lay.off}.0`) : ''),
        h('td', {}, vpt.st ? h('span', { class: 'hint st-hint' }, vpt.arr ? vpt.st.name + ' elemek' : 'tagonként ▸') : vpt.arr ? arrSummary(u, v, v.start) : h('input', { value: v.start || '', placeholder: 'alapérték', 'data-c': 'start', onchange: (e) => udtMemberSet(u, i, 'start', e.target.value.trim()) })),
        h('td', {}, h('input', { value: v.comment || '', placeholder: 'megjegyzés', 'data-c': 'comment', onchange: (e) => udtMemberSet(u, i, 'comment', e.target.value) })),
        h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => list.splice(i, 1)) }, '✕'))));
      rows.push(...arrElemRows(u, v, (ix, k, ept) => [h('td', { class: 'num' }, ''), h('td', { class: 'arr-iname' }, `${v.name}[${ix}]`), h('td', { class: 'arr-etype' }, ept.st ? ept.st.name : T.TYPE_NAME[ept.type]), h('td', {}, ''),
        h('td', {}, ept.st ? '' : arrElemInput('udt|' + u.id + '|' + v.name, T.splitArrayValues(v.start, ept.type)[k] || '', (val) => udtMemberSet(u, i, 'start', T.setArrayValue(list[i].start, ept.type, k, val)), k)), h('td', {}, ''), h('td', {}, '')]));
      rows.push(...structRows(u, v, (tag) => {
        const c = memberCells(u, tag);
        const leaf = !tag.m.st && !tag.m.arr;
        return [h('td', { class: 'num' }, ''), c.name, h('td', {}, c.type), h('td', { class: 'num off' }, ''),
          h('td', {}, leaf && tag.inline ? h('input', { value: tag.raw.start || '', placeholder: 'alapérték', onchange: (e) => mutate(() => { tag.raw.start = e.target.value.trim(); }) }) : h('span', { class: 'hint' }, leaf && tag.m.def != null ? String(tag.m.def) : '')),
          h('td', {}, tag.inline ? h('input', { value: tag.raw.comment || '', placeholder: 'megjegyzés', onchange: (e) => mutate(() => { tag.raw.comment = e.target.value; }) }) : h('span', { class: 'hint' }, tag.m.comment || '')),
          h('td', { class: 'act' }, c.del)];
      }, { addRow: (sv, depth, full) => structAddRow(u, sv, depth, 7, full) }));
    });
    rows.push(h('tr', { class: 'new', 'data-gk': 'udt:' + u.id, 'data-gi': list.length }, h('td', { class: 'num' }, '+'), h('td', { colspan: 6 }, h('input', { placeholder: '<Új tag – írd be a nevét>', 'data-c': 'name', onchange: (e) => {
      const nm = e.target.value.trim(); if (!nm) return;
      mutate(() => list.push({ name: nm, type: 'Bool', start: '', comment: '' }));
    } }))));
    const table = h('table', { class: 'grid udt-t' }, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), h('th', { class: 'off' }, 'Eltolás'), h('th', {}, 'Alapérték'), h('th', {}, 'Megjegyzés'), h('th', {}))), h('tbody', {}, rows));
    sortT(table, 'udt:' + u.id);
    head.insertBefore(G.toolbar('udt:' + u.id), head.querySelector('.grow').nextSibling);
    ed.append(head,
      errs.length ? h('div', { class: 'tblwrap', id: 'udt-errs' }, errs.map((e) => h('div', { class: 'msg err' }, '⚠ ' + e.msg))) : null,
      h('div', { class: 'tblwrap' }, table),
      h('div', { class: 'tblwrap hint' }, `Méret: ${pt && pt.st ? pt.st.size + ' bájt' : '–'}. Használat: egy DB vagy FB változójának típusa legyen "${u.name}" (vagy Array[…] of "${u.name}"); hivatkozás a tagokra: "DB".Változó.Tag. Az alapértékek a típust használó változók kezdőértékei, a DB-ben tagonként felülírhatók.`));
    G.attach(table, udtGridSpec(u.id));
  }
  function udtGridSpec(id) {
    const u = () => ((S.project && S.project.types) || []).find((x) => x.id === id) || { members: [] };
    return {
      key: 'udt:' + id, list: () => (u().members = u().members || []), tsv: ['name', 'type', 'start', 'comment'], fillCol: 'name',
      make: () => ({ name: 'Tag_1', type: 'Bool', start: '', comment: '' }),
      usedNames: () => new Set(u().members.map((v) => lcName(v.name))),
      fromObj: (o) => ({ name: String(o.name || '').trim(), type: validType(o.type, true) ? o.type : 'Bool', start: o.start !== undefined ? o.start : (o.default || ''), comment: o.comment || '' }),
    };
  }
  function udtMemberSet(u, i, f, v) {
    if (u.members[i][f] === v) return;
    mutate(() => { u.members[i][f] = v; if (f === 'type') ensureMembers(u.members[i]); });
  }

  // ---------- új blokk, átnevezés, törlés ----------
  function nextNumber(type) {
    const used = new Set(S.project.blocks.filter((b) => b.type === type).map((b) => b.number));
    for (let n = 1; n < 60000; n++) if (!used.has(n)) return n;
    return 1;
  }
  function uniqueBlockName(base) {
    let n = 1, nm = base;
    const has = (x) => S.project.blocks.some((b) => b.name.toLowerCase() === x.toLowerCase()) || S.project.tags.some((t) => (t.name || '').toLowerCase() === x.toLowerCase());
    while (has(nm)) nm = base + '_' + (++n);
    return nm;
  }
  const OB_KIND_TEXT = {
    cycle: 'Főciklus – ciklikusan fut', startup: 'Indítás – RUN-ba lépéskor egyszer fut',
    delay: 'Késleltetett megszakítás – az SRT_DINT után a megadott idővel fut', cyclic: 'Ciklikus megszakítás – rögzített időközönként fut',
    hw: 'Hardveres megszakítás – egy bemenet élére fut', timeerr: 'Időhiba-megszakítás – a ciklusidő túllépésekor fut',
  };
  // a megszakítás-OB tulajdonságai (az iparban a blokk tulajdonságai között): ciklusidő, fáziseltolás, prioritás, hozzárendelt események
  function obPropsBar(b, k) {
    const bar = h('div', { class: 'ob-props', id: 'ob-props' });
    const num = (id, val, min, max, set, title) => h('input', { id, type: 'number', min, max, value: val, title, style: { width: '80px' },
      onchange: (e) => { const v = Math.round(+e.target.value); if (!Number.isFinite(v)) return; mutate(() => set(v), { keepEditor: false }); } });
    if (k === 'cyclic') {
      const c = T.obCycleOf(b);
      bar.append(h('label', {}, 'Ciklusidő (ms) ', num('ob-cycle', c.cycleMs, 1, 60000, (v) => { b.cyclic = Object.assign({}, T.obCycleOf(b), { cycleMs: v }); }, '1 … 60000 ms')),
        h('label', {}, 'Fáziseltolás (ms) ', num('ob-phase', c.phaseMs, 0, 59999, (v) => { b.cyclic = Object.assign({}, T.obCycleOf(b), { phaseMs: v }); }, 'A ciklusidőnél kisebb legyen – így az azonos ciklusidejű OB-k nem egyszerre indulnak')));
    }
    if (k === 'timeerr') bar.append(h('label', {}, 'Prioritás ', h('b', {}, '22'), h('span', { class: 'hint' }, ' (rögzített)')));
    else bar.append(h('label', {}, 'Prioritás ', num('ob-prio', T.obPrioOf(b), 2, 24, (v) => { b.prio = v; }, '2 (alacsony) … 24 (magas); a főciklus prioritása 1')));
    if (k === 'hw') {
      const evs = T.hwEventsOf(S.project.device).filter((e) => e.ob === b.number);
      bar.append(h('span', { class: 'hint' }, evs.length ? 'Események: ' + evs.map((e) => `${e.name} (${e.addr})`).join(', ') : 'Nincs hozzárendelt esemény – Eszközkonfiguráció → Be- és kimenetek → „Megszakítás” oszlop'));
    }
    if (k === 'delay') bar.append(h('span', { class: 'hint' }, 'Indítás a programból: SRT_DINT (OB_NR = ' + b.number + ')'));
    if (k === 'timeerr') bar.append(h('span', { class: 'hint' }, 'Ha nincs időhiba-OB, a ciklusidő túllépésekor a CPU leáll; vele csak a kétszeres ciklusidőnél'));
    return bar;
  }
  function addBlockDialog(preset) {
    let type = preset || 'FC';
    // szervezőblokk-fajták (az iparban az „Új blokk” ablak OB-listája): a szám a fajta tartományából, az első szabad
    const OB_ADD = [['startup', 'Startup'], ['cyclic', 'Ciklikus_megszakítás'], ['delay', 'Késleltetett_megszakítás'], ['hw', 'Hardveres_megszakítás'], ['timeerr', 'Időhiba']];
    const obFree = (k) => { const d = T.OB_KINDS[k]; for (let n = d.lo; n <= d.hi; n++) if (!S.project.blocks.some((x) => x.type === 'OB' && x.number === n)) return n; return null; };
    const obKindS = h('select', { id: 'ob-kind' }, OB_ADD.map(([k]) => h('option', { value: k, disabled: obFree(k) === null }, `${T.OB_KINDS[k].name} (OB${T.OB_KINDS[k].lo}${T.OB_KINDS[k].hi > T.OB_KINDS[k].lo ? '–' + T.OB_KINDS[k].hi : ''})` + (obFree(k) === null ? ' – foglalt' : ''))));
    const cycI = h('input', { id: 'ob-cycle-new', type: 'number', min: 1, max: 60000, value: 100 });
    const rowObKind = h('div', { class: 'row' }, h('label', {}, 'Fajta'), obKindS);
    const rowCyc = h('div', { class: 'row' }, h('label', {}, 'Ciklusidő (ms)'), cycI);
    const firstOb = OB_ADD.find(([k]) => obFree(k) !== null);
    if (firstOb) obKindS.value = firstOb[0];
    const nameI = h('input', {});
    const numI = h('input', { type: 'number', min: 1 });
    const langS = h('select', {}, h('option', { value: 'LAD' }, 'LAD (létra)'), h('option', { value: 'FBD' }, 'FBD (funkcióblokk)'));
    const dbKind = h('select', {}, h('option', { value: '' }, 'Globális DB'), ...S.project.blocks.filter((b) => b.type === 'FB').map((fb) => h('option', { value: fb.name }, `Példány-DB: ${fb.name} [FB${fb.number}]`)),
      h('optgroup', { label: 'Példány-DB: időzítő, számláló, él' }, T.SYS_INST_NAMES.map((t) => h('option', { value: t }, `Példány-DB: ${t}`))));
    const rowLang = h('div', { class: 'row' }, h('label', {}, 'Nyelv'), langS);
    const rowDb = h('div', { class: 'row' }, h('label', {}, 'DB típusa'), dbKind);
    const desc = h('p', { class: 'hint' });
    const cards = h('div', { class: 'blk-cards' });
    const DEFS = {
      OB: { t: 'Szervezőblokk (OB)', d: 'Az operációs rendszer hívja: indításkor, időközönként, késleltetéssel, egy bemenet élére vagy időhibánál.', base: 'Startup' },
      FB: { t: 'Funkcióblokk (FB)', d: 'Saját memóriával (példány-DB) rendelkező blokk – pl. egy motor vagy szelep vezérlése, amit többször is felhasználsz.', base: 'FB' },
      FC: { t: 'Függvény (FC)', d: 'Memória nélküli, paraméterezhető blokk – számítások, ismétlődő logika.', base: 'FC' },
      DB: { t: 'Adatblokk (DB)', d: 'Változók tárolása (globális DB), vagy egy FB példány-DB-je.', base: 'Data_block' },
    };
    const sel = (t) => {
      type = t;
      $$('.blk-card', cards).forEach((c) => c.classList.toggle('on', c.dataset.t === t));
      desc.textContent = t === 'OB' ? OB_KIND_TEXT[obKindS.value] || DEFS[t].d : DEFS[t].d;
      if (t === 'OB') { const k = obKindS.value, ent = OB_ADD.find((x) => x[0] === k); nameI.value = uniqueBlockName(ent ? ent[1] : 'OB'); numI.value = obFree(k) || ''; numI.min = T.OB_KINDS[k].lo; numI.max = T.OB_KINDS[k].hi; }
      else { nameI.value = uniqueBlockName(DEFS[t].base + '_' + nextNumber(t)); numI.value = nextNumber(t); numI.removeAttribute('max'); numI.min = 1; }
      numI.disabled = t === 'OB' && T.OB_KINDS[obKindS.value].lo === T.OB_KINDS[obKindS.value].hi;
      rowObKind.style.display = t === 'OB' ? '' : 'none';
      rowCyc.style.display = t === 'OB' && obKindS.value === 'cyclic' ? '' : 'none';
      rowLang.style.display = t === 'DB' ? 'none' : '';
      rowDb.style.display = t === 'DB' ? '' : 'none';
    };
    for (const t of ['OB', 'FB', 'FC', 'DB']) {
      const dis = t === 'OB' && !firstOb;
      cards.append(h('button', { class: 'blk-card', 'data-t': t, disabled: dis, title: dis ? 'Minden szervezőblokk-szám foglalt' : '', onclick: () => sel(t), html: blockIcon({ type: t }) + `<span>${DEFS[t].t}</span>` }));
    }
    obKindS.addEventListener('change', () => sel('OB'));
    dbKind.addEventListener('change', () => { if (dbKind.value) nameI.value = uniqueBlockName(dbKind.value + '_DB'); });
    const body = h('div', {}, cards, desc, rowObKind,
      h('div', { class: 'row' }, h('label', {}, 'Név'), nameI),
      h('div', { class: 'row' }, h('label', {}, 'Szám'), numI),
      rowCyc, rowLang, rowDb);
    setTimeout(() => sel(type), 0);
    return modal('Új blokk hozzáadása', body, [{ label: 'Mégse', value: false }, { label: 'Létrehozás', value: true, cls: 'pri' }], { enter: true, width: '620px' }).then((ok) => {
      if (!ok) return null;
      const name = nameI.value.trim();
      if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(name)) { toast('Érvénytelen név: betűvel kezdődjön, és csak betűt, számot, aláhúzást tartalmazzon.', 'err'); return null; }
      if (findBlockByName(name)) { toast('Már létezik ilyen nevű blokk.', 'err'); return null; }
      const obk = type === 'OB' ? obKindS.value : null;
      const num = type === 'OB' ? parseInt(numI.value, 10) : Math.max(1, parseInt(numI.value, 10) || nextNumber(type));
      if (obk && !(num >= T.OB_KINDS[obk].lo && num <= T.OB_KINDS[obk].hi)) { toast(`${T.OB_KINDS[obk].name}: az OB száma ${T.OB_KINDS[obk].lo}–${T.OB_KINDS[obk].hi} lehet.`, 'err'); return null; }
      if (S.project.blocks.some((b) => b.type === type && b.number === num)) { toast(`${type}${num} már létezik.`, 'err'); return null; }
      const b = { id: T.newId(), name, type, number: num };
      if (type === 'DB') { if (dbKind.value) b.instanceOf = dbKind.value; else { b.vars = []; b.optimized = true; } }
      else { b.lang = langS.value; b.networks = [T.newNetwork([])]; b.iface = {}; }
      if (obk === 'cyclic') b.cyclic = { cycleMs: Math.max(1, Math.min(60000, Math.round(+cycI.value) || 100)), phaseMs: 0 };
      mutate(() => { S.project.blocks.push(b); T.normalizeProject(S.project); });
      openTab(blockTab(b));
      toast(`Létrehozva: ${blockLabel(b)}`, 'ok');
      return b;
    });
  }
  function blockIcon(b) {
    const t = b.type === 'OB' ? 'OB' : b.type;
    const c = TI.blkColor[t] || '#4b5d73';
    // példány-DB: szaggatott keret, világos kitöltés – a globális DB-től elkülönül
    if (t === 'DB' && b.instanceOf) return `<svg viewBox="0 0 24 24" class="tic"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="#fbecd3" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 1.6"/><text x="12" y="15.4" text-anchor="middle" font-size="8.5" font-weight="700" fill="${c}" font-family="Segoe UI, Arial">${t}</text></svg>`;
    return `<svg viewBox="0 0 24 24" class="tic"><rect x="2" y="4" width="20" height="16" rx="2.5" fill="${c}"/><text x="12" y="15.4" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" font-family="Segoe UI, Arial">${t}</text></svg>`;
  }
  function blockContextMenu(e, b) {
    const items = [{ head: blockLabel(b) }, { l: 'Megnyitás', f: () => openTab(blockTab(b)) }];
    if (!(b.type === 'OB' && b.number === 1)) {
      items.push({ l: 'Átnevezés…', f: () => renameBlock(b), dis: isRo(b) });
      items.push({ l: 'Szám módosítása…', f: () => renumberBlock(b), dis: isRo(b) });
    }
    if (b.type === 'FB') items.push({ l: 'Új példány-DB…', f: () => createInstanceDb(b).then((d) => d && openTab(blockTab(d))) });
    if (b.type !== 'DB') items.push({ l: 'Nyelv: ' + (b.lang === 'LAD' ? 'váltás FBD-re' : 'váltás LAD-ra'), f: () => mutate(() => { b.lang = b.lang === 'LAD' ? 'FBD' : 'LAD'; }) });
    if (!(b.type === 'OB' && b.number === 1)) items.push('-', { l: 'Törlés', f: () => deleteBlock(b) });
    ctxMenu(e.clientX, e.clientY, items);
  }
  async function renameBlock(b) {
    const inp = h('input', { value: b.name, style: { width: '100%' } });
    const ok = await modal('Blokk átnevezése', h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Új név'), inp)), [{ label: 'Mégse', value: false }, { label: 'Átnevezés', value: true, cls: 'pri' }], { enter: true });
    if (!ok) return;
    const nn = inp.value.trim(), old = b.name;
    if (!nn || nn === old) return;
    if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(nn)) { toast('Érvénytelen név.', 'err'); return; }
    if (findBlockByName(nn)) { toast('Már létezik ilyen nevű blokk.', 'err'); return; }
    mutate(() => {
      b.name = nn;
      for (const bl of S.project.blocks) {
        if (bl.type === 'DB' && bl.instanceOf && bl.instanceOf.toLowerCase() === old.toLowerCase()) bl.instanceOf = nn;
        if (bl.networks) for (const net of bl.networks) T.walk(net.root, (el) => {
          if (el.t === 'B' && el.k === 'CALL') {
            if (String(el.block).toLowerCase() === old.toLowerCase()) el.block = nn;
            if (String(el.inst || '').toLowerCase() === old.toLowerCase()) el.inst = nn;
          }
        });
      }
      if (b.type === 'DB') { const re = new RegExp('^"' + reEsc(old) + '"\\.', 'i'); replaceOperands((x) => x.replace(re, `"${nn}".`)); }
    });
  }
  async function renumberBlock(b) {
    const inp = h('input', { type: 'number', min: 1, value: b.number });
    const ok = await modal('Blokk száma', h('div', {}, h('div', { class: 'row' }, h('label', {}, b.type + ' szám'), inp)), [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true });
    if (!ok) return;
    const n = parseInt(inp.value, 10);
    if (!(n >= 1)) return;
    if (b.type === 'OB') {   // szervezőblokk: csak a saját fajtája tartományában (a szám adja a fajtát)
      const k = T.obKindOf(b), d = k && T.OB_KINDS[k];
      if (!d || !(n >= d.lo && n <= d.hi)) { toast(d ? `${d.name}: az OB száma ${d.lo}–${d.hi} lehet.` : 'Ez a szervezőblokk nem számozható át.', 'err'); return; }
    }
    if (S.project.blocks.some((x) => x !== b && x.type === b.type && x.number === n)) { toast(`${b.type}${n} már létezik.`, 'err'); return; }
    mutate(() => { b.number = n; });
  }
  async function deleteBlock(b) {
    const insts = b.type === 'FB' ? fbInstances(b) : [];
    const text = `Biztosan törlöd: ${blockLabel(b)}?` + (insts.length ? ` A példány-DB-i (${insts.map((d) => d.name).join(', ')}) is törlődnek.` : '') + ' A hívásai a programban hibásak lesznek.';
    if (!(await confirmBox('Blokk törlése', text, 'Törlés'))) return;
    mutate(() => { S.project.blocks = S.project.blocks.filter((x) => x !== b && insts.indexOf(x) < 0); });
    renderAll();
  }
  async function createInstanceDb(fb, suggested) {
    const nameI = h('input', { value: suggested || uniqueBlockName(fb.name + '_DB') });
    const numI = h('input', { type: 'number', min: 1, value: nextNumber('DB') });
    const ok = await modal('Példány-DB létrehozása', h('div', {}, h('p', { style: { marginTop: 0 } }, `A(z) ${fb.name} [FB${fb.number}] minden példánya saját adatblokkban tárolja az állapotát.`),
      h('div', { class: 'row' }, h('label', {}, 'Név'), nameI), h('div', { class: 'row' }, h('label', {}, 'Szám'), numI)), [{ label: 'Mégse', value: false }, { label: 'Létrehozás', value: true, cls: 'pri' }], { enter: true });
    if (!ok) return null;
    const nm = nameI.value.trim(), num = parseInt(numI.value, 10) || nextNumber('DB');
    if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(nm) || findBlockByName(nm)) { toast('Érvénytelen vagy már létező név.', 'err'); return null; }
    if (S.project.blocks.some((x) => x.type === 'DB' && x.number === num)) { toast(`DB${num} már létezik.`, 'err'); return null; }
    const d = { id: T.newId(), name: nm, type: 'DB', number: num, instanceOf: fb.name };
    mutate(() => S.project.blocks.push(d));
    return d;
  }
  // Hívási beállítások FB-hez (mint a TIA "Call options"): új vagy meglévő példány-DB
  async function chooseInstance(fb) {
    const list = fbInstances(fb);
    const caller = block();
    const inFb = !!(caller && caller.type === 'FB' && caller !== fb);
    // FB-ben (TIA): többszörös példány = a hívó FB Static változója "FB" típussal – a hívó példány-DB-jében
    const sel = h('select', { id: 'ci-sel' }, inFb ? h('option', { value: '__multi' }, '– Többszörös példány (a hívó FB Static részében) –') : null,
      h('option', { value: '' }, '– Új példány-DB létrehozása (egyszeres példány) –'), list.map((d) => h('option', { value: d.name }, `${d.name} [DB${d.number}]`)));
    const nameI = h('input', { id: 'ci-name', value: uniqueBlockName(fb.name + '_DB') });
    const used = usedInstNames();
    let mn = fb.name + '_Instance';
    for (let n = 1; used.has(lcName(mn)); n++) mn = fb.name + '_Instance_' + n;
    const mNameI = h('input', { id: 'ci-mname', value: mn });
    const row = h('div', { class: 'row' }, h('label', {}, 'Új DB neve'), nameI);
    const mRow = h('div', { class: 'row' }, h('label', {}, 'Interfész-paraméter'), mNameI);
    const desc = h('p', { class: 'hint' });
    const upd = () => {
      row.style.display = sel.value === '' ? '' : 'none';
      mRow.style.display = sel.value === '__multi' ? '' : 'none';
      desc.textContent = sel.value === '__multi' ? `A(z) ${fb.name} adatai a(z) ${caller.name} példány-DB-jében tárolódnak (Static: ${mNameI.value} : "${fb.name}"). Így nem kell külön adatblokk.`
        : `A(z) ${fb.name} adatai egy saját példány-DB-ben tárolódnak.` + (inFb ? '' : ' Többszörös példány csak funkcióblokkban (FB) hozható létre.');
    };
    sel.addEventListener('change', upd); mNameI.addEventListener('input', upd);
    upd();
    const ok = await modal('Hívási beállítások', h('div', {}, h('p', { style: { marginTop: 0 } }, `A(z) ${fb.name} [FB${fb.number}] hívásához példány kell.`),
      h('div', { class: 'row' }, h('label', {}, 'Példány'), sel), row, mRow, desc), [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true, width: '560px' });
    if (!ok) return null;
    const NAME_RE = /^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/;
    if (sel.value === '__multi') {
      const nm = mNameI.value.trim();
      if (!NAME_RE.test(nm)) { toast('Érvénytelen név.', 'err'); return null; }
      const all = Object.keys(caller.iface || {}).flatMap((sn) => caller.iface[sn] || []);
      const ex = all.find((v) => v && lcName(v.name) === lcName(nm));
      if (ex && String(ex.type).trim().toLowerCase() !== ('"' + fb.name + '"').toLowerCase()) { toast(`Az FB-ben már van "${nm}" nevű, más típusú változó.`, 'err'); return null; }
      if (!ex) mutate(() => { caller.iface = caller.iface || {}; (caller.iface.Static = caller.iface.Static || []).push({ name: nm, type: '"' + fb.name + '"', default: '', comment: '' }); }, { render: false });
      return '#' + nm;
    }
    if (sel.value) return sel.value;
    const nm = nameI.value.trim();
    if (!NAME_RE.test(nm) || findBlockByName(nm)) { toast('Érvénytelen vagy már létező név.', 'err'); return null; }
    mutate(() => S.project.blocks.push({ id: T.newId(), name: nm, type: 'DB', number: nextNumber('DB'), instanceOf: fb.name }), { render: false });
    return nm;
  }
  async function insertCall(ni, cb, where) {
    if (roStop()) return false;
    if (cb.id === block().id) { toast('Egy blokk nem hívhatja önmagát.', 'err'); return; }
    let inst = '';
    if (cb.type === 'FB') { inst = await chooseInstance(cb); if (!inst) return false; }
    insertElement(ni, { t: 'B', k: 'CALL', block: cb.name, inst, pins: {} }, where);
    return true;
  }
  // eszközleíró funkcióblokkja (0.23.0): első használatkor a másolata a Rendszerblokkok → Eszközblokkok közé kerül, utána rendes FB-hívás.
  // Ha a hívási beállításokat elvetik, a most behozott blokk sem marad a projektben.
  async function insertLibCall(ni, lib, where) {
    if (roStop()) return;
    const have = S.project.blocks.find((b) => b.lib && b.lib.tdd === lib.tdd.id && b.lib.name === lib.def.name);
    let cb = have;
    if (!have) mutate(() => { cb = T.addLibBlock(S.project, lib.tdd, lib.def.name).block; }, { render: false });
    const ok = await insertCall(ni, cb, where);
    if (have) return;
    if (ok === true) { for (const k of ['sysF', 'libF']) S.treeOpen.add(S.project.id + ':' + k); renderTree(); log('ok', `${cb.name} [${cb.type}${cb.number}] a(z) ${lib.tdd.model} eszközleírójából bemásolva: Programblokkok → Rendszerblokkok → Eszközblokkok.`); return; }
    mutate(() => { S.project.blocks = S.project.blocks.filter((b) => b !== cb); });
  }

  function renderNetworkBox(net, ni, ctx) {
    const collapsed = S.collapsed.has(net.id);
    const box = h('div', { class: 'network' + (S.sel.net === ni ? ' on' : '') + (collapsed ? ' collapsed' : ''), 'data-net': ni },
      h('div', { class: 'net-h' },
        h('button', { class: 'tw', onclick: () => { if (collapsed) S.collapsed.delete(net.id); else S.collapsed.add(net.id); renderEditor(); } }, collapsed ? '▸' : '▾'),
        h('b', {}, `${ni + 1}. hálózat:`),
        h('input', { class: 'title', value: net.title || '', placeholder: 'Hálózat címe…', onchange: (e) => mutate(() => { net.title = e.target.value; }, { keepEditor: true }) }),
        h('span', { class: 'lbl', title: 'Ugrási címke (LABEL) – max. 4 karakter' }, 'Címke:', h('input', { value: net.label || '', maxlength: 4, onchange: (e) => mutate(() => { net.label = e.target.value.trim().toUpperCase(); }, { keepEditor: true }) }))),
      h('div', { class: 'net-c' }, h('textarea', { placeholder: 'Megjegyzés…', onchange: (e) => mutate(() => { net.comment = e.target.value; }, { keepEditor: true }) }, net.comment || '')),
      h('div', { class: 'net-body' }, R.renderNetwork(net, ctx)));
    return box;
  }

  // Az új SVG-t a régire "foltozzuk": a meglévő DOM-elemek megmaradnak,
  // így megfigyelés közben sem szakad meg a húzás, kattintás vagy kijelölés.
  function patchNode(o, n) {
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { o.replaceWith(n); return; }
    if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    if (o.nodeType !== 1) return;
    for (const a of Array.from(o.attributes)) if (!n.hasAttribute(a.name) && !(a.name === 'class' && false)) o.removeAttribute(a.name);
    for (const a of Array.from(n.attributes)) {
      let v = a.value;
      if (a.name === 'class' && o.classList && o.classList.contains('hot')) v += ' hot';
      if (a.name === 'class' && o.classList && o.classList.contains('hov')) v += ' hov';
      if (o.getAttribute(a.name) !== v) o.setAttribute(a.name, v);
    }
    const oc = o.childNodes, nc = Array.from(n.childNodes);
    if (oc.length !== nc.length) { o.replaceChildren(...nc); return; }
    for (let i = 0; i < nc.length; i++) patchNode(oc[i], nc[i]);
  }
  // Megfigyelés közbeni frissítés
  function refreshEditorLive(force) {
    if (!S.active) return;
    if (S.active.startsWith('block:')) {
      if (!force && !S.monitor) return;
      if ((dragItem || branchDrag || elemDrag || lasso) && !force) return;
      const ctx = edCtx();
      $$('#editor .network').forEach((box) => {
        const ni = +box.dataset.net;
        const net = block().networks[ni];
        if (!net) return;
        const body = box.querySelector('.net-body');
        const fresh = R.renderNetwork(net, ctx);
        const old = body.firstElementChild;
        if (old && old.nodeName === fresh.nodeName) patchNode(old, fresh);
        else { body.innerHTML = ''; body.append(fresh); }
      });
      const bn = $('#mon-banner');
      if (bn && S.monitor) {
        const valid = monitorValid();
        const ok = S.snap && valid;
        bn.className = 'mon-banner' + (ok ? ' ok' : '');
        bn.textContent = !S.snap ? (S.target === 'sim' ? 'Megfigyelés: a szimulátorba még nincs program letöltve (Letöltés gomb).' : 'Megfigyelés: nincs kapcsolat a PLC-vel.') : valid ? (S.toggleMode ? 'Kapcsolgatás: kattints egy érintkezőre a be/ki kapcsoláshoz · zöld: áram · kitöltött: zárt · 1/0: a változó értéke.' : 'Megfigyelés – zöld vonal: áram folyik · kitöltött érintkező: zárt (kék: zárt, de nem kap áramot) · 1/0: a változó értéke.') : 'Az online (PLC-ben lévő) és az offline program eltér – az áramút nem jeleníthető meg. Töltsd le a programot!';
      }
    } else if (S.active === 'tags' || S.active.startsWith('watch:')) updateValueCells();
    if (S.active && S.active.startsWith('block:')) updateValueCells();
  }

  // ---------- kapcsolgatás (teszt üzemmód) ----------
  function setToggleMode(on) {
    S.toggleMode = on;
    if (on) { closeOpEditor(); if (!S.monitor) { S.monitor = true; if (S.target === 'sim') S.snap = simSnapshot(); } }
    renderAll();
    if (on) toast('Kapcsolgatás bekapcsolva: kattints egy érintkezőre az operandusa átbillentéséhez.', 'ok');
  }
  function isMappedInput(o) {
    return S.project.device.pins.some((p) => p.kind === 'DI' && (T.parseAddress(p.addr) || {}).text === o.addr);
  }
  async function toggleOperand(text) {
    const syms = symCtxFor(block());
    const o = T.parseOperand(text, syms);
    if (o.error || o.kind !== 'mem' || o.type !== T.T.BOOL) { toast('Ez az operandus nem kapcsolható (csak Bool változó vagy bitcím).', 'err'); return; }
    if (o.area === T.AREA.L) { toast('Temp változót nem lehet kívülről kapcsolni (csak a blokk futása alatt létezik).', 'err'); return; }
    if (o.area === T.AREA.DI) { const base = monDiBase(block()); if (base === null) { toast('Ehhez az FB-hez nincs példány-DB.', 'err'); return; } o.area = T.AREA.D; o.offset += base; }
    if (!onlineReady()) return;
    try {
      if (S.target === 'sim') {
        const vm = S.sim.vm;
        const cur = vm.getBit(o.area, o.offset, o.bit);
        const forced = o.area <= 1 && (vm.forceMask[o.area][o.offset] >> o.bit) & 1;
        if (forced) await setForce(o, cur ? 1 : 2);
        else vm.setBit(o.area, o.offset, o.bit, cur ? 0 : 1);
        if (o.area === 1 && !forced) toast('Kimenetet a program minden ciklusban felülírhat – tartós állításhoz használd a kényszerítést.');
      } else {
        const mem = S.snap ? S.snap.mem : null;
        const cur = mem ? (mem[o.area][o.offset] >> o.bit) & 1 : 0;
        if (o.area === 0 && isMappedInput(o)) {
          await setForce(o, cur ? 1 : 2);
          if (!S.forceHintShown) { S.forceHintShown = true; toast('Bekötött bemenet: a PLC-n kényszerítéssel kapcsolom. Megszüntetés: Online eszközök → Kényszerítések törlése.', '', 7000); }
        } else await S.link.writeBit(o.area, o.offset, o.bit, cur ? 0 : 1);
      }
      log('info', `Kapcsolás: ${o.tag ? '"' + o.tag + '"' : o.addr}`);
      refreshEditorLive(true);
      updateCardsLive();
    } catch (e) { toast('Kapcsolási hiba: ' + e.message, 'err'); }
  }

  function setLang(l) {
    if (block().lang === l) return;
    mutate(() => { block().lang = l; });
  }
  function applyTheme() { document.body.classList.toggle('dark', S.theme === 'dark'); }
  function toggleTheme() {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('taltosplc.theme', S.theme); } catch (e) { /* */ }
    applyTheme();
    renderAll();
  }
  function zoom(d) { S.zoom = Math.max(0.5, Math.min(2, Math.round((S.zoom + d) * 10) / 10)); renderEditor(); }

  // ---------- kijelölés és kattintás ----------
  function netIndexOf(el) { const b = el.closest('.network'); return b ? +b.dataset.net : -1; }
  function selectNet(ni) { S.sel = { net: ni, ids: [] }; }
  function onEditorClick(e) {
    if (!inCodeEditor()) return;
    if (suppressClick) { suppressClick = false; return; }
    closeCtxMenu();
    if (S.toggleMode && !e.target.closest('input,textarea,button')) {
      const hit = e.target.closest('[data-id]');
      const netBox = e.target.closest('.network');
      if (hit && netBox) {
        const el = T.findNode(block().networks[+netBox.dataset.net].root, hit.getAttribute('data-id'));
        if (el && el.t === 'C' && el.k !== 'NOT') { toggleOperand(el.op); return; }
        if (el && el.t === 'B' && T.BOX[el.k] && T.BOX[el.k].top) { toggleOperand((el.pins || {})[T.BOX[el.k].top.n]); return; }
      }
      return;
    }
    const cfgEl = e.target.closest('[data-pgcfg]');
    if (cfgEl && e.target.closest('.network')) {
      const ni = +e.target.closest('.network').dataset.net, el = T.findNode(block().networks[ni].root, cfgEl.getAttribute('data-pgcfg'));
      if (el) { S.sel = { net: ni, ids: [el.id] }; markSelection(); pgParamsDialog(el); }
      return;
    }
    if (e.target.closest('[data-repl]') && !activeRo()) { e.stopPropagation(); onEditorContext(e); return; }
    const addEl = e.target.closest('[data-addpin]');
    if (addEl && e.target.closest('.network')) { addPinClick(+e.target.closest('.network').dataset.net, addEl.getAttribute('data-addpin')); return; }
    const opEl = e.target.closest('[data-op]');
    const elEl = e.target.closest('[data-id]');
    const netBox = e.target.closest('.network');
    if (e.target.closest('input,textarea,button')) { if (netBox) { const ni = +netBox.dataset.net; if (S.sel.net !== ni) { S.sel = { net: ni, ids: [] }; markSelection(); } } return; }
    if (!netBox) return;
    const ni = +netBox.dataset.net;
    const slotEl = !activeRo() && e.target.closest('[data-slot]');
    if (slotEl && !elEl) {
      const [sid, idx] = slotEl.getAttribute('data-slot').split('|');
      S.selSlot = { net: ni, sid, idx: +idx };
      S.sel = { net: ni, ids: [] };
      refreshEditorLive(true); markSelection(); renderStatus();
      if (!S.pickHint) { S.pickHint = true; toast('Beszúrási pont kijelölve (zöld jel): kattints egy utasításra, vagy F9, F10, Shift+F7, Ctrl+V. Esc: megszüntetés.', 'ok', 6000); }
      return;
    }
    if (S.selSlot) { S.selSlot = null; refreshEditorLive(true); renderStatus(); }
    if (elEl) {
      const id = elEl.dataset.id;
      if (e.shiftKey && S.sel.net === ni) { if (S.sel.ids.indexOf(id) < 0) S.sel.ids.push(id); }
      else if (e.ctrlKey && S.sel.net === ni) { const i = S.sel.ids.indexOf(id); if (i >= 0) S.sel.ids.splice(i, 1); else S.sel.ids.push(id); }
      else S.sel = { net: ni, ids: [id] };
    } else selectNet(ni);
    markSelection();
    if (opEl && !e.shiftKey && !e.ctrlKey && !activeRo()) {
      const key = opEl.dataset.op;
      if (key.endsWith('|dt')) openDtPopup(ni, key, opEl);
      else startOpEdit(ni, key, opEl);
    }
  }
  // Dupla kattintás egy FB/FC hívásán: a hívott blokk megnyitása (mint az iparban); FB-nél a megfigyelt példány a hívásé lesz.
  // A lábak operandusain a dupla kattintás továbbra is szerkeszt.
  function onEditorDblClick(e) {
    if (!inCodeEditor() || e.target.closest('input,textarea,button,select')) return;
    const hit = e.target.closest('[data-id]'), box = e.target.closest('.network');
    if (!hit || !box) return;
    if (e.target.closest('[data-op]')) { roStop(); return; }
    const el = T.findNode(block().networks[+box.dataset.net].root, hit.getAttribute('data-id'));
    if (!el || el.t !== 'B' || el.k !== 'CALL') return;
    e.preventDefault();
    openCalled(el);
  }
  function openCalled(el) {
    const cb = findBlockByName(el.block);
    if (!cb) { toast(`Nincs "${el.block || '?'}" nevű blokk a programban.`, 'err'); return; }
    if (cb.type === 'FB' && fbInstances(cb).some((d) => lcName(d.name) === lcName(el.inst))) { S.monInst = S.monInst || {}; S.monInst[cb.id] = findBlockByName(el.inst).name; }
    openTab(blockTab(cb));
  }
  function markSelection() {
    $$('#editor .network').forEach((b) => b.classList.toggle('on', +b.dataset.net === S.sel.net));
    const ids = new Set(S.sel.ids);
    $$('#editor .elem-bg').forEach((r) => r.classList.toggle('sel', ids.has(r.getAttribute('data-id'))));
    const pk = S.selSlot ? S.selSlot.sid + '|' + S.selSlot.idx : null;
    $$('#editor [data-slot]:not(.rail-slot)').forEach((r) => r.classList.toggle('picked', !!pk && r.getAttribute('data-slot') === pk && +r.closest('.network').dataset.net === S.selSlot.net));
    $$('#editor .sv').forEach((m) => m.classList.toggle('picked', !!pk && m.getAttribute('data-sv') === pk && +m.closest('.network').dataset.net === S.selSlot.net));
    renderInsp();
  }
  function selectedElement() {
    if (S.sel.net < 0 || S.sel.ids.length !== 1) return null;
    const net = block().networks[S.sel.net];
    return net ? T.findNode(net.root, S.sel.ids[0]) : null;
  }

  // ---------- jobb klikkes (helyi) menü ----------
  const FAMILIES = [['TP', 'TON', 'TOF', 'TONR'], ['CTU', 'CTD', 'CTUD'], ['CMP_EQ', 'CMP_NE', 'CMP_GE', 'CMP_LE', 'CMP_GT', 'CMP_LT'], ['IN_RANGE', 'OUT_RANGE'],
    ['ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'MIN', 'MAX'], ['NEG', 'ABS'], ['INC', 'DEC'], ['SQR', 'SQRT'], ['ROUND', 'TRUNC', 'CEIL', 'FLOOR'], ['NORM_X', 'SCALE_X'],
    ['AND_W', 'OR_W', 'XOR_W'], ['SHL', 'SHR', 'ROL', 'ROR'], ['SR', 'RS'], ['R_TRIG', 'F_TRIG'], ['P_TRIG', 'N_TRIG'],
    ['EXP', 'LN', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'FRAC'], ['OK', 'NOT_OK'], ['MOVE_BLK', 'UMOVE_BLK'], ['FILL_BLK', 'UFILL_BLK'], ['DECO', 'ENCO'], ['RE_TRIGR', 'STP']];
  function closeCtxMenu() { $$('.ctxmenu').forEach((m) => m.remove()); }
  function ctxMenu(x, y, items) {
    closeCtxMenu();
    const m = h('div', { class: 'popup ctxmenu' });
    for (const it of items) {
      if (it === '-') { m.append(h('hr')); continue; }
      if (it.head) { m.append(h('div', { class: 'ph' }, it.head)); continue; }
      m.append(h('button', { class: it.on ? 'on' : '', disabled: it.dis, onclick: (e) => { e.stopPropagation(); closeCtxMenu(); it.f(); } },
        it.sym ? h('span', { class: 'sym' }, it.sym) : null, h('span', {}, it.l), it.k ? h('kbd', {}, it.k) : null));
    }
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, window.innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(y, window.innerHeight - r.height - 6) + 'px';
  }
  function switchBox(el, k) {
    const nb = T.BOX[k];
    const oldPins = el.pins || {};
    const map = { R1: 'S1', S1: 'R1' };
    const pins = {};
    // bővített bemenetek (pl. ADD → MUL): a lábszám marad, ha az új utasítás is bővíthető
    const keepN = nb.varPins ? T.varPinCount(el, T.BOX[el.k].varPins ? T.BOX[el.k] : nb) : 0;
    for (const p of T.boxOperandPins(nb.varPins ? T.boxDefOf({ k, n: Math.max(nb.varPins.min, Math.min(nb.varPins.max, keepN || nb.varPins.def)) }) : nb)) {
      if (oldPins[p.n] !== undefined) pins[p.n] = oldPins[p.n];
      else if (map[p.n] && oldPins[map[p.n]] !== undefined) pins[p.n] = oldPins[map[p.n]];
    }
    const oldB = T.BOX[el.k];
    el.k = k;
    el.pins = pins;
    if (nb.varPins) el.n = T.varPinCount({ k, n: keepN || nb.varPins.def }); else delete el.n;
    if (nb.dtypes && nb.dtypes.indexOf(el.dt) < 0) el.dt = nb.dt;
    if (!nb.dtypes) el.dt = '';
    if (nb.dt2types) { if (nb.dt2types.indexOf(el.dt2) < 0) el.dt2 = nb.dt2; } else el.dt2 = '';
    if (!nb.inst) el.inst = '';
    else if (!el.inst || !oldB.inst || oldB.instPrefix !== nb.instPrefix) { el.inst = ''; prepareNew(el); }
  }
  // ---------- TIA „Bemenet beszúrása / Kimenet beszúrása” (Insert input / output) ----------
  // Bővíthető dobozok (ADD, MUL, MIN, MAX, AND, OR, XOR, MOVE, MUX, DEMUX, CALCULATE, JMP_LIST, SWITCH): a láb a
  // sorozatba szúródik, a többi átszámozódik; FBD-ben az ÉS / VAGY kapu is bővíthető (új érintkező / új ág).
  const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  function insertVarPinUI(ni, elId, at) {
    let ok = false, el = null;
    mutate(() => { el = T.findNode(block().networks[ni].root, elId); ok = !!el && T.insertVarPin(el, at); });
    const b = el && T.BOX[el.k];
    if (!ok && b && b.varPins) toast(`${b.title}: legfeljebb ${b.varPins.max} ${b.varPins.unit} lehet.`, 'err');
    S.sel = { net: ni, ids: [elId] }; markSelection();
    return ok;
  }
  function removeVarPinUI(ni, elId, at) {
    let ok = false, el = null;
    mutate(() => { el = T.findNode(block().networks[ni].root, elId); ok = !!el && T.removeVarPin(el, at); });
    const b = el && T.BOX[el.k];
    if (!ok && b && b.varPins) toast(`${b.title}: legalább ${b.varPins.min} ${b.varPins.unit} kell.`, 'err');
  }
  // ÉS kapu: új (üres) érintkező a sorba az utolsó tag után; VAGY kapu: új ág egy üres érintkezővel
  function addGateInput(ni, kind, refId) {
    const nc = { t: 'C', k: 'NO', op: '' };
    let done = false;
    mutate(() => {
      const root = block().networks[ni].root;
      if (kind === 'and') { if (T.findNode(root, refId)) { T.insertAfter(root, refId, nc); done = true; } }
      else { const par = T.findNode(root, refId); if (par && par.t === 'P') { par.branches.push(T.ensureIds({ t: 'S', items: [nc] })); done = true; } }
    });
    if (!done) return;
    S.sel = { net: ni, ids: [nc.id] }; markSelection();
    setTimeout(() => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(nc.id + '|op')}"]`); if (a) startOpEdit(ni, nc.id + '|op', a); }, 30);
  }
  function addPinClick(ni, key) {
    if (roStop()) return;
    const [a, b] = key.split('|');
    if (a === 'and' || a === 'or') { addGateInput(ni, a, b); return; }
    insertVarPinUI(ni, a, +b);
  }
  // Doboz Bool bemenete elé (pl. SR R1, RS S1, CTU R) további feltétel: VAGY = párhuzamos ág, ÉS = soros érintkező.
  // A TIA-ban az SR/RS lábszáma rögzített – több reset-/set-feltételt a láb elé kötött logikával adunk (ugyanígy fordul).
  function addPinCondition(ni, elId, pin, kind) {
    const nc = { t: 'C', k: 'NO', op: '' };
    mutate(() => {
      const el = T.findNode(block().networks[ni].root, elId);
      if (!el || el.t !== 'B') return;
      el.pinNets = el.pinNets || {};
      let ps = el.pinNets[pin];
      if (!ps || !ps.items || !ps.items.length) {
        const old = el.pins && el.pins[pin];
        ps = el.pinNets[pin] = T.ensureIds(Object.assign({ t: 'S', items: [{ t: 'C', k: 'NO', op: old ? String(old) : '' }] }, ps && ps.tap ? { tap: ps.tap } : {}));
        if (el.pins) delete el.pins[pin];
      }
      if (kind === 'and') T.insertAt(ps, ps.items.length, nc);
      else if (ps.items.length === 1 && ps.items[0].t === 'P') ps.items[0].branches.push(T.ensureIds({ t: 'S', items: [nc] }));
      else ps.items = [T.ensureIds({ t: 'P', branches: [{ t: 'S', items: ps.items }, { t: 'S', items: [nc] }] })];
    });
    S.sel = { net: ni, ids: [nc.id] }; markSelection();
    setTimeout(() => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(nc.id + '|op')}"]`); if (a) startOpEdit(ni, nc.id + '|op', a); }, 30);
  }
  // A helyi menü lábakra vonatkozó tételei (a jobb klikk helyén lévő láb szerint)
  function pinMenuItems(ni, el, pinName) {
    const items = [];
    const b = T.BOX[el.k];
    if (b && b.varPins && b.varPins.seq) {
      const def = T.boxDefOf(el), n = def.n, unit = b.varPins.unit;
      const idx = pinName ? T.varPinIndex(el, pinName) : -1;
      items.push({ head: `${capFirst(unit)}ek (${n} / ${b.varPins.max})` });
      if (idx >= 0) {
        items.push({ l: `${capFirst(unit)} beszúrása (${pinName} alá)`, dis: n >= b.varPins.max, f: () => insertVarPinUI(ni, el.id, idx + 1) });
        items.push({ l: `${capFirst(unit)} beszúrása (${pinName} fölé)`, dis: n >= b.varPins.max, f: () => insertVarPinUI(ni, el.id, idx) });
        items.push({ l: `${pinName} törlése`, dis: n <= b.varPins.min, f: () => removeVarPinUI(ni, el.id, idx) });
      } else {
        items.push({ l: `${capFirst(unit)} hozzáadása`, dis: n >= b.varPins.max, f: () => insertVarPinUI(ni, el.id, n) });
        items.push({ l: `Utolsó ${unit} törlése`, dis: n <= b.varPins.min, f: () => removeVarPinUI(ni, el.id, n - 1) });
      }
    }
    const lp = T.logicPins(el, callDef);
    if (pinName && lp.indexOf(pinName) >= 0) {
      items.push({ head: `${pinName} bemenet feltételei` });
      items.push({ l: `VAGY-feltétel hozzáadása (párhuzamos ág a(z) ${pinName} elé)`, f: () => addPinCondition(ni, el.id, pinName, 'or') });
      items.push({ l: `ÉS-feltétel hozzáadása (soros érintkező a(z) ${pinName} elé)`, f: () => addPinCondition(ni, el.id, pinName, 'and') });
    }
    return items;
  }
  function onEditorContext(e) {
    if (!inCodeEditor()) return;
    const netBox = e.target.closest('.network');
    if (!netBox || e.target.closest('input,textarea')) return;
    e.preventDefault();
    closeOpEditor();
    const ni = +netBox.dataset.net;
    const net = block().networks[ni];
    if (activeRo()) {
      const hit = e.target.closest('[data-id]'), el = hit && T.findNode(net.root, hit.getAttribute('data-id'));
      if (!(el && S.sel.net === ni && S.sel.ids.includes(el.id))) S.sel = { net: ni, ids: el ? [el.id] : [] };
      markSelection();
      ctxMenu(e.clientX, e.clientY, [{ head: 'Írásvédett rendszerblokk' }, { l: el ? 'Másolás' : 'Hálózat másolása', k: 'Ctrl+C', f: copySel }, '-', { l: 'Projektbeállítások…', f: projectSettings }]);
      return;
    }
    const oh = e.target.closest('[data-bh^="open|"]');
    if (oh) {
      const [, pid, bid] = oh.dataset.bh.split('|');
      ctxMenu(e.clientX, e.clientY, [{ head: 'Nyitott leágazás' }, { l: 'Leágazás törlése (a rajta lévő elemekkel)', f: () => mutate(() => {
        const r = block().networks[ni].root; const par = T.findNode(r, pid);
        if (par && par.t === 'P') { par.branches = par.branches.filter((b) => b.id !== bid); T.normalize(r); }
      }) }]);
      return;
    }
    const ph = e.target.closest('[data-bh^="par|"]');
    if (ph) {
      const [, bid, side] = ph.dataset.bh.split('|');
      ctxMenu(e.clientX, e.clientY, [{ head: side === 'R' ? 'Az ág vége' : 'Az ág eleje' }].concat(side === 'R' ? [{ l: 'Bekötés bontása (nyitott leágazás lesz)', f: () => detachBranchUI(ni, bid) }] : [],
        { l: 'Ág törlése (a rajta lévő elemekkel)', f: () => mutate(() => { T.removeBranch(block().networks[ni].root, bid); }) }));
      return;
    }
    const slotHit = e.target.closest('[data-slot]');
    if (slotHit && !e.target.closest('[data-id]')) {
      const [sid, idx] = slotHit.getAttribute('data-slot').split('|');
      S.selSlot = { net: ni, sid, idx: +idx }; S.sel = { net: ni, ids: [] }; markSelection();
      ctxMenu(e.clientX, e.clientY, [{ head: 'Kijelölt pont' },
        { l: 'Beillesztés ide', k: 'Ctrl+V', dis: !S.clipboard || S.clipboard.kind !== 'elems', f: pasteSel },
        { l: 'Záróérintkező ide', k: 'F9', f: () => quickInsert('NO') },
        { l: 'Nyitóérintkező ide', k: 'F10', f: () => quickInsert('NC') },
        { l: 'Tekercs ide', k: 'Shift+F7', f: () => quickInsert('COIL') },
        { l: 'Üres doboz ide…', k: 'F8', f: () => quickInsert('BOX') },
        { l: 'Leágazás nyitása innen', k: 'Shift+F8', f: () => openBranchAtUI(ni, sid, +idx) }].concat(branchDelItems(ni, sid)));
      return;
    }
    // jobb klikk a párhuzamos ág függőleges vonalán: ágak törlése
    const parHit = e.target.closest('.par-hit,.par-hit-r');
    if (parHit) {
      const par = T.findNode(net.root, parHit.getAttribute('data-id'));
      if (par && par.t === 'P') {
        const cut = parHit.classList.contains('par-hit-r') ? par.branches.map((b, i) => [b, i]).filter(([b, i]) => i > 0 && !b.open).map(([b, i]) => ({ l: `${i + 1}. ág bekötésének bontása`, f: () => detachBranchUI(ni, b.id) })).concat('-') : [];
        ctxMenu(e.clientX, e.clientY, [{ head: `Párhuzamos ág (${par.branches.length} ág)` }].concat(cut, par.branches.map((b, i) => ({
          l: `${i === 0 ? 'Felső' : (i + 1) + '.'} ${b.open ? 'leágazás' : 'ág'} törlése` + (b.items.length ? ` (${b.items.length} elemmel)` : ' (üres)'),
          f: () => mutate(() => { T.removeBranch(block().networks[ni].root, b.id); }) }))));
        return;
      }
    }
    const hit = e.target.closest('[data-id]');
    const el = hit ? T.findNode(net.root, hit.getAttribute('data-id')) : null;
    if (el && (S.sel.net !== ni || S.sel.ids.indexOf(el.id) < 0)) S.sel = { net: ni, ids: [el.id] };
    else if (!el) S.sel = { net: ni, ids: [] };
    markSelection();
    const fbd = block().lang === 'FBD';
    const items = [];
    const change = (f) => () => mutate(f);
    if (el && el.t === 'C') {
      items.push({ head: fbd ? 'Bemenet típusa' : 'Érintkező típusa' });
      for (const [k, d] of Object.entries(T.CONTACTS)) items.push({ sym: d.sym, l: d.desc, on: el.k === k, f: change(() => { el.k = k; if (!d.mem) delete el.mem; }) });
    } else if (el && el.t === 'O') {
      items.push({ head: fbd ? 'Kimenet típusa' : 'Tekercs típusa' });
      for (const [k, d] of Object.entries(T.COILS)) items.push({ sym: d.sym, l: d.desc, on: el.k === k, f: change(() => {
        const wasLabel = T.COILS[el.k].label;
        el.k = k;
        if (d.label !== wasLabel) el.op = '';
        if (d.noOp) el.op = '';
        if (d.count && !el.n) el.n = 1;
      }) });
    } else if (el && el.t === 'B' && el.k === 'CALL') {
      const cb = findBlockByName(el.block);
      items.push({ head: 'Blokkhívás: ' + (el.block || '?') });
      if (cb) items.push({ l: `${blockLabel(cb)} megnyitása`, k: 'Dupla kattintás', f: () => openCalled(el) });
      if (cb && cb.type === 'FB') {
        items.push({ l: 'Példány-DB módosítása…', f: async () => { const nm = await chooseInstance(cb); if (nm) mutate(() => { el.inst = nm; }); } });
        const d = findBlockByName(el.inst);
        if (d) items.push({ l: `Példány-DB megnyitása (${d.name})`, f: () => openTab(blockTab(d)) });
      }
    } else if (el && el.t === 'B') {
      if (T.BOX[el.k] && T.BOX[el.k].remote) items.push({ head: el.k + ' – konfiguráció' }, { l: 'Kapcsolati paraméterek…', f: () => pgParamsDialog(el, 'conn') }, { l: 'Blokkparaméterek…', f: () => pgParamsDialog(el, 'blk') });
      const opHit = e.target.closest('[data-op]');
      const pk = opHit ? opHit.getAttribute('data-op').split('|pin:') : null;
      items.push(...pinMenuItems(ni, el, pk && pk.length === 2 && pk[0] === el.id ? pk[1] : null));
      const fam = FAMILIES.find((f) => f.indexOf(el.k) >= 0);
      const b = T.BOX[el.k];
      if (fam && fam.length > 1) {
        items.push({ head: 'Utasítás cseréje' });
        for (const k of fam) items.push({ sym: T.BOX[k].title, l: T.BOX[k].desc, on: el.k === k, f: change(() => switchBox(el, k)) });
      }
      if (b.dtypes && b.dtypes.length > 1) {
        items.push({ head: b.dt2types ? 'Forrás típusa' : 'Adattípus' });
        for (const t of b.dtypes) items.push({ l: t, on: (el.dt || b.dt) === t, f: change(() => { el.dt = t; syncSysInstType(el); }) });
      }
      if (b.dt2types) {
        items.push({ head: 'Cél típusa' });
        for (const t of b.dt2types) items.push({ l: t, on: (el.dt2 || b.dt2) === t, f: change(() => { el.dt2 = t; }) });
      }
    }
    if (el && (el.t === 'C' || el.t === 'O' || el.t === 'B')) {
      const k = firstEditKey(el);
      items.push('-');
      if (k) items.push({ l: 'Operandus szerkesztése', f: () => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(el.id + '|' + k)}"]`); if (a) startOpEdit(ni, el.id + '|' + k, a); } });
      if (el.t === 'C' && el.k !== 'NOT') items.push({ l: 'Be/ki kapcsolás (online)', f: () => toggleOperand(el.op) });
      if ((el.t === 'C' && el.k !== 'NOT') || (el.t === 'O' && !(T.COILS[el.k] || {}).label && el.k !== 'RET')) {
        const fo = T.parseOperand(el.op || '', symCtxFor(block()));
        if (!fo.error && fo.kind === 'mem' && fo.type === T.T.BOOL && fo.area <= 1) {
          const fz = activeForces();
          const cur = fz && fz.has(forceKey(fo)) ? fz.get(forceKey(fo)) : null;
          items.push({ head: 'Kényszerítés (' + fo.addr + ')' + (cur !== null ? ' – most: ' + cur : '') });
          items.push({ l: 'Kényszerítés 1-re', f: () => forceFromEditor(el.op, 2) });
          items.push({ l: 'Kényszerítés 0-ra', f: () => forceFromEditor(el.op, 1) });
          items.push({ l: 'Kényszerítés megszüntetése', dis: cur === null, f: () => forceFromEditor(el.op, 0) });
        }
      }
      { const xo = xrefTextOf(el); if (xo) items.push({ l: 'Kereszthivatkozások: ' + xo, k: 'F11', f: () => openXref(xo) }); }
      items.push({ l: fbd ? 'VAGY kapcsolat a kijelölés köré' : 'Párhuzamos ág a kijelölés köré', k: fbd ? 'Shift+F8' : '', f: openBranch });
      if (!fbd) items.push({ l: 'Ág nyitása utána', k: 'Shift+F8', f: openBranchCmd }, { l: 'Ág zárása', k: 'Shift+F9', f: closeBranchCmd });
      items.push({ l: 'Kivágás', k: 'Ctrl+X', f: cutSel });
      items.push({ l: 'Másolás', k: 'Ctrl+C', f: copySel });
      items.push({ l: 'Beillesztés utána', k: 'Ctrl+V', dis: !S.clipboard || S.clipboard.kind !== 'elems', f: pasteSel });
      items.push({ l: 'Törlés', k: 'Del', f: deleteSel });
    } else {
      items.push({ head: `${ni + 1}. hálózat` });
      items.push({ l: 'Új hálózat beszúrása utána', f: addNetwork });
      items.push({ l: 'Hálózat másolása', k: 'Ctrl+C', f: copySel });
      items.push({ l: 'Beillesztés', k: 'Ctrl+V', dis: !S.clipboard, f: pasteSel });
      items.push({ l: S.collapsed.has(net.id) ? 'Kibontás' : 'Összecsukás', f: () => { if (S.collapsed.has(net.id)) S.collapsed.delete(net.id); else S.collapsed.add(net.id); renderEditor(); } });
      items.push({ l: 'Hálózat törlése', k: 'Del', f: deleteSel });
    }
    ctxMenu(e.clientX, e.clientY, items);
  }

  // ---------- operandus szerkesztése ----------
  let opEd = null;
  function closeOpEditor() {
    closeSuggest(); if (opEd) { opEd.input.remove(); if (opEd.dd) opEd.dd.remove(); opEd = null; } $$('.popup').forEach((p) => p.remove()); }
  function fieldGet(el, key) {
    if (key === 'op') return el.op || '';
    if (key === 'mem') return el.mem || '';
    if (key === 'n') return el.n === undefined ? '' : String(el.n);
    if (key === 'inst') return el.inst || '';
    if (key === 'pt') return el.pt || '';
    if (key === 'expr') return el.expr || '';
    if (key.startsWith('pin:')) return (el.pins || {})[key.slice(4)] || '';
    return '';
  }
  function fieldSet(el, key, v) {
    if (key === 'op') el.op = v;
    else if (key === 'mem') el.mem = v;
    else if (key === 'n') el.n = parseInt(v, 10) || 1;
    else if (key === 'inst') el.inst = v.replace(/^"|"$/g, '');
    else if (key === 'pt') el.pt = v;
    else if (key === 'expr') el.expr = v;
    else if (key.startsWith('pin:')) { el.pins = el.pins || {}; el.pins[key.slice(4)] = v; }
  }
  // nem operandus mezők: nincs változó-javaslat, nincs „Változó definiálása”
  const plainField = (key) => key === 'n' || key === 'inst' || key === 'expr';
  function expectedType(el, key) {
    if (key === 'pt') return 'Time';
    if (key === 'op' || key === 'mem') return el.t === 'O' && T.COILS[el.k] && T.COILS[el.k].label ? null : 'Bool';
    if (key.startsWith('pin:') && el.t === 'B') {
      const b = boxDefOf(el);
      const pin = boxPins(el).find((p) => p.n === key.slice(4));
      if (!pin) return null;
      if (pin.t === 'dt') return el.dt || b.dt;
      if (pin.t === 'dt2') return el.dt2 || b.dt2;
      if (pin.t === 'Label' || pin.t === 'Ptr') return null;   // Ptr: P#-mutató vagy operandus (GET/PUT)
      return pin.t;
    }
    return null;
  }
  // ------------------------------------------------------------------
  // Operandus-választó (TIA-szerű legördülő lista: lokális, PLC-változók, adatblokkok)
  // ------------------------------------------------------------------
  function operandCandidates(want) {
    const out = [];
    const b = S.project && activeBlock();
    if (b && b.iface) {
      for (const sn of Object.keys(b.iface)) if (Array.isArray(b.iface[sn])) for (const v of b.iface[sn]) if (v && v.name) {
        // tömb: az első elemet ajánljuk (az index átírható: #A[#i])
        const pt = T.parseVarType(v.type);
        if (pt && pt.arr) out.push({ text: `#${v.name}[${pt.arr.lo}]`, name: v.name, type: T.TYPE_NAME[pt.type], detail: sn + ' · ' + v.type, comment: v.comment || '', group: 0 });
        else out.push({ text: '#' + v.name, name: v.name, type: v.type, detail: sn, comment: v.comment || '', group: 0 });
      }
      // struktúrák tagjai (#Motor.Fordulat) a fordítás lapított lokálisaiból
      const ifl = S.compiled && S.compiled.ifaces && S.compiled.ifaces[b.id];
      if (ifl) for (const loc of ifl.locals.values()) if (loc.member) out.push({ text: '#' + loc.name + (loc.arr ? `[${loc.arr.lo}]` : ''), name: loc.name, type: loc.st ? loc.st.name : T.TYPE_NAME[loc.type], detail: loc.section + ' · tag', comment: '', group: 0 });
      if (b.type === 'FC' && b.iface.Return && b.iface.Return !== 'Void') out.push({ text: '#Ret_Val', name: 'Ret_Val', type: b.iface.Return, detail: 'Return', comment: '', group: 0 });
    }
    for (const t of S.project.tags) if (t.name) {
      const sys = T.isSysTag(S.project, t);
      out.push({ text: '"' + t.name + '"', name: t.name, type: t.type, detail: t.addr || '', comment: t.comment || '', group: 1, sys, head: sys ? 'Rendszer- és órajel-memória' : undefined });
    }
    // rendszerállandók: a PLC-hez kötött terepi eszközök hardverazonosítói – csak ahol azonosító kell
    if (want === 'HW_IO' || want === 'UInt' || want === 'Word') for (const x of T.hwConstsOf(S.sol, S.project)) out.push({ text: '"' + x.name + '"', name: x.name, type: 'HW_IO', detail: String(x.id), comment: `${x.devName} (${x.model})`, group: 1, sys: true, head: 'Rendszerállandók' });
    if (S.compiled && S.compiled.dbs) {
      for (const d of S.compiled.dbs.values()) {
        const src = S.project.blocks.find((x) => x.type === 'DB' && x.name === d.name);
        for (const v of d.vars.values()) {
          const sv = src && src.vars ? src.vars.find((x) => x.name === v.name) : null;
          if (v.st && !v.arr) { out.push({ text: `"${d.name}".${v.name}`, name: v.name, type: v.st.name, detail: 'struktúra', comment: (sv && sv.comment) || '', group: 2, db: d.name }); continue; }
          if (v.arr) out.push({ text: `"${d.name}".${v.name}[${v.arr.lo}]`, name: v.name, type: v.st ? v.st.name : T.TYPE_NAME[v.type], detail: T.arrayTypeText(v.arr.lo, v.arr.hi, T.TYPE_NAME[v.type]), comment: (sv && sv.comment) || '', group: 2, db: d.name });
          else out.push({ text: `"${d.name}".${v.name}`, name: v.name, type: T.TYPE_NAME[v.type], detail: d.optimized ? 'optimalizált' : T.dbAddrText(d.num, v.rel, v.bit, v.type), comment: (sv && sv.comment) || '', group: 2, db: d.name });
        }
      }
    }
    return out;
  }
  const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function typeFits(want, have) {
    if (!want || !have) return true;
    if (want === have) return true;
    const ints = ['Int', 'DInt'], bits = ['Byte', 'Word', 'DWord'];
    if (ints.includes(want) && ints.includes(have)) return true;
    if (bits.includes(want) && bits.includes(have)) return true;
    if (want === 'Time' && have === 'DInt') return true;
    if (want === 'HW_IO' && have === 'UInt' || have === 'HW_IO' && (want === 'UInt' || want === 'Word')) return true;
    return false;
  }
  // egyszerű mezőkhöz (tulajdonságok, megfigyelőtábla): kiválasztáskor change esemény
  function withSuggest(input, want) {
    input.setAttribute('autocomplete', 'off');
    // a listából választott értéket azonnal jelezzük; a böngésző a mező elhagyásakor (újrarajzoláskor) ugyanarra még egyszer
    // „change”-et küldene – ezt elnyeljük, különben pl. a megfigyelőtábla új sora kétszer kerülne be
    let picked = null;
    const sg = attachSuggest(input, { want, onPick: (text) => { input.value = picked = text; input.dispatchEvent(new Event('change')); } });
    input.addEventListener('input', () => { picked = null; });
    input.addEventListener('change', (e) => { if (e.isTrusted && picked !== null && input.value === picked) e.stopImmediatePropagation(); }, true);
    // kattintásra is lenyílik (nem csak gépelésre) – Studio 0.6.8, a felhasználó kérésére (HMI-tervező, tulajdonságok)
    input.addEventListener('click', () => { if (!sg.open) sg.toggle(); });
    return input;
  }
  let suggestBox = null;
  function closeSuggest() { if (suggestBox) { suggestBox.el.remove(); suggestBox = null; } }
  // input: a szerkesztőmező; opts.want: elvárt típus; opts.onPick(text, move): kiválasztás
  // Hierarchikus (TIA-szerű, Studio 0.6.6): a teljes lista felül a lokális és a PLC-változókat mutatja, alatta az
  // adatblokkokat „mappaként” – egy DB-re lépve ("DB".) csak annak elemei látszanak (◂ vissza). Gépeléskor mindenben keres.
  function attachSuggest(input, opts) {
    let items = [], hi = -1, open = false;
    const box = h('div', { class: 'op-suggest' });
    const place = () => {
      const r = input.getBoundingClientRect();
      const below = window.innerHeight - r.bottom > 240;
      Object.assign(box.style, { left: Math.max(4, Math.min(r.left, window.innerWidth - 424)) + 'px', top: below ? (r.bottom + 2) + 'px' : '', bottom: below ? '' : (window.innerHeight - r.top + 2) + 'px' });
    };
    const groupName = ['Lokális (blokk-interfész)', 'PLC-változók', 'Adatblokkok'];
    const pick = (it, move, enter) => {
      if (it.folder) { input.value = `"${it.folder}".`; input.focus(); const n = input.value.length; input.setSelectionRange(n, n); refresh(false); return; }
      if (it.back) { input.value = ''; input.focus(); refresh(true); return; }
      close(); opts.onPick(it.text, move, enter);
    };
    const render = () => {
      box.innerHTML = '';
      if (!items.length) { hide(); return; }
      let lastG = -1;
      items.forEach((it, i) => {
        if (it.head && it.head !== lastG) { box.append(h('div', { class: 'sg-head' }, it.head)); lastG = it.head; }
        else if (!it.head && it.group !== lastG) { box.append(h('div', { class: 'sg-head' }, groupName[it.group])); lastG = it.group; }
        box.append(h('div', { class: 'sg-item' + (i === hi ? ' hi' : '') + (it.fits ? '' : ' dim') + (it.folder ? ' folder' : '') + (it.back ? ' back' : ''), 'data-i': i, title: it.comment || '',
          'data-folder': it.folder || null,
          onmousedown: (e) => { e.preventDefault(); pick(it, 0); } },
          h('span', { class: 'sg-name' }, it.folder ? '▸ ' + it.folder : it.back ? '◂ ' + it.label : (it.inDb ? '.' + it.name + (it.arrLo !== undefined ? `[${it.arrLo}]` : '') : it.text)),
          h('span', { class: 'sg-type' }, it.type || ''), h('span', { class: 'sg-addr' }, it.detail || ''), it.comment ? h('span', { class: 'sg-cmt' }, it.comment) : null));
      });
      if (!open) { document.body.append(box); open = true; suggestBox = { el: box }; }
      place();
      const he = box.querySelector('.sg-item.hi');
      if (he) he.scrollIntoView({ block: 'nearest' });
    };
    const hide = () => { if (open) { box.remove(); open = false; if (suggestBox && suggestBox.el === box) suggestBox = null; } };
    const close = () => { hide(); };
    const dbBlocks = () => (S.compiled && S.compiled.dbs ? Array.from(S.compiled.dbs.values()) : []);
    const refresh = (showAll) => {
      const raw = input.value.trim();
      const all = operandCandidates(opts.want).map((c) => Object.assign(c, { fits: typeFits(opts.want, c.type) }));
      const byName = (a, b) => a.name.localeCompare(b.name, 'hu');
      // egy adatblokk belseje: "DB". vagy "DB".részlet
      const inDb = /^"([^"]+)"\.(.*)$/.exec(raw);
      const dbHit = inDb && dbBlocks().find((d) => d.name.toLowerCase() === inDb[1].toLowerCase());
      let list;
      if (dbHit) {
        const q = showAll ? '' : fold(inDb[2].replace(/^"|"$/g, ''));
        list = all.filter((c) => c.group === 2 && c.db === dbHit.name && (!q || fold(c.name).includes(q)));
        const fitting = list.filter((c) => c.fits);
        if (opts.want && fitting.length) list = fitting;
        list.forEach((c) => { c.inDb = true; c.head = `${dbHit.name} [DB${dbHit.num}]`; const pt = c.text.match(/\[(-?\d+)\]$/); if (pt) c.arrLo = pt[1]; });
        list.sort((a, b) => (q ? (fold(a.name).startsWith(q) ? 0 : 1) - (fold(b.name).startsWith(q) ? 0 : 1) : 0));
        items = [{ back: true, label: 'Vissza (minden változó)', group: -1, head: `${dbHit.name} [DB${dbHit.num}]`, fits: true, type: '', detail: '' }].concat(list.slice(0, 300));
        hi = list.length ? 1 : 0;
        render();
        return;
      }
      const q = fold(raw.replace(/^[#"]+|"$/g, ''));
      if (!q || showAll) {
        // felső szint: lokális + PLC-változók, alattuk az adatblokkok mappaként
        const flat = all.filter((c) => c.group < 2);
        const fitting = flat.filter((c) => c.fits);
        list = (opts.want && fitting.length ? fitting : flat).sort((a, b) => a.group - b.group || (a.sys ? 1 : 0) - (b.sys ? 1 : 0) || byName(a, b));
        const folders = dbBlocks().map((d) => {
          const mem = all.filter((c) => c.group === 2 && c.db === d.name);
          return { folder: d.name, name: d.name, group: 2, type: 'DB', detail: '%DB' + d.num, fits: !opts.want || mem.some((c) => c.fits), n: mem.length,
            comment: `${mem.length} változó – Enter / → : belépés` };
        }).filter((f) => f.n > 0).sort(byName);
        items = list.slice(0, 300).concat(folders);
        hi = -1;
        render();
        return;
      }
      list = all.filter((c) => fold(c.name).includes(q) || fold(c.text).includes(q) || (c.detail && fold(c.detail).replace('%', '') === q.replace('%', '')));
      const fitting = list.filter((c) => c.fits);
      if (opts.want && fitting.length) list = fitting;
      const score = (c) => (fold(c.name).startsWith(q) ? 0 : 1);
      list.sort((a, b) => a.group - b.group || (a.sys ? 1 : 0) - (b.sys ? 1 : 0) || score(a) - score(b) || byName(a, b));
      const folders = dbBlocks().filter((d) => fold(d.name).includes(q)).map((d) => ({ folder: d.name, name: d.name, group: 2, type: 'DB', detail: '%DB' + d.num, fits: true, comment: 'Enter / → : belépés az adatblokkba' }));
      items = list.slice(0, 200);
      const gi = items.findIndex((c) => c.group === 2);
      if (folders.length) items.splice(gi < 0 ? items.length : gi, 0, ...folders);
      hi = items.length ? 0 : -1;
      render();
    };
    input.addEventListener('input', () => refresh(false));
    input.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) { refresh(true); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (!open) return;
      const cur = items[hi];
      const atEnd = input.selectionStart === input.value.length;
      if (e.key === 'ArrowDown') { hi = Math.min(items.length - 1, hi + 1); render(); }
      else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); render(); }
      else if (e.key === 'ArrowRight' && cur && cur.folder && atEnd) pick(cur, 0);
      else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && /^"[^"]+"\.$/.test(input.value.trim()) && atEnd) { input.value = ''; refresh(true); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && hi >= 0 && cur) pick(cur, e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0, e.key === 'Enter');
      else if (e.key === 'Escape') { close(); }
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
    if (opts.openNow) setTimeout(() => refresh(true), 0);
    // a lenyíló gomb: a teljes (hierarchikus) lista; ha a mezőben egy DB eleme áll, annak az adatblokknak a tartalma
    const toggle = () => {
      if (open) { close(); return; }
      const m = /^"([^"]+)"\./.exec(input.value.trim());
      if (m && dbBlocks().some((d) => d.name.toLowerCase() === m[1].toLowerCase())) { input.value = `"${m[1]}".` + input.value.trim().slice(m[0].length); refresh(true); }
      else refresh(true);
    };
    return { close, refresh, toggle, get open() { return open; } };
  }

  // A doboz adattípusa igazodik a bekötött változóhoz (pl. DInt változó a CTU CV-jén → a CTU DInt lesz),
  // ha a doboz ezt a típust is ismeri. Visszaad: üzenet vagy null.
  function adaptBoxType(el, key, v) {
    if (!el || el.t !== 'B' || !key.startsWith('pin:') || !v) return null;
    const b = T.boxDefOf(el);
    if (!b) return null;
    const pin = b.in.concat(b.out).find((p) => p.n === key.slice(4));
    if (!pin || (pin.t !== 'dt' && pin.t !== 'dt2')) return null;
    // friss változótáblával (egy épp most felvett változó is számítson)
    const o = T.parseOperand(v, Object.assign({}, symCtxFor(block()), { map: T.buildSymbols(S.project.tags).map }));
    if (o.error || o.kind !== 'mem' || o.absolute) return null;
    const tn = T.TYPE_NAME[o.type];
    const list = pin.t === 'dt' ? b.dtypes : b.dt2types;
    const cur = pin.t === 'dt' ? (el.dt || b.dt) : (el.dt2 || b.dt2);
    if (!list || list.indexOf(tn) < 0 || tn === cur) return null;
    if (pin.t === 'dt') { el.dt = tn; syncSysInstType(el); } else el.dt2 = tn;
    return `A(z) ${b.title} adattípusa ${cur} → ${tn} lett (a bekötött ${v} szerint). Visszaállítás: kattints a doboz alatti típusfeliratra.`;
  }
  function normalizeOperand(s, key) {
    s = String(s || '').trim();
    if (!s || plainField(key)) return s;
    // GET/PUT ADDR_1: a partner címe – nem a saját változók között keressük (mutató vagy abszolút cím, nagybetűvel)
    if (/^pin:ADDR_\d+$/.test(key)) { const r = T.parsePtr(s); return r.error ? s : /^P#/i.test(s) ? r.text : (T.parseAddress(s) || { text: s }).text; }
    // "DB".Változó (vagy "DB"."Változó") – érintetlenül hagyjuk
    if (/^"[^"]+"\.\S/.test(s)) return s;
    if (s.startsWith('"')) return s.endsWith('"') && s.length > 1 ? s : s + '"';
    // puszta név: lokális (#), PLC-változó ("…") vagy egy DB változója ("DB".Változó) – mint a TIA-ban
    const lc = s.toLowerCase();
    const cands = /^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(s) ? operandCandidates().filter((c) => c.name.toLowerCase() === lc) : [];
    const loc = cands.find((c) => c.group === 0);
    if (loc) return loc.text;
    const tag = S.project.tags.find((t) => t.name && t.name.toLowerCase() === lc);
    if (tag) return '"' + tag.name + '"';
    const dbv = cands.filter((c) => c.group === 2);
    if (dbv.length === 1) return dbv[0].text;
    if (/~IO$/i.test(s)) { const x = T.hwConstsOf(S.sol, S.project).find((q) => q.name.toLowerCase() === lc); return '"' + (x ? x.name : s) + '"'; }
    const a = T.parseAddress(s);
    if (a) return a.text;
    if (/^(t|time)#/i.test(s) || T.isBareDuration(s)) {
      // 2s -> T#2s, 1,5s -> T#1s500ms (egységes TIA-alak)
      const v = T.parseTime('T#' + s.replace(/^(t|time)#/i, ''));
      return v === null ? 'T#' + s.replace(/^(t|time)#/i, '') : T.formatTime(v);
    }
    if (/^(true|false)$/i.test(s)) return s.toUpperCase();
    return s;
  }
  function startOpEdit(ni, key, anchor) {
    if (roStop()) return;
    closeOpEditor();
    const [id, field] = splitKey(key);
    const net = block().networks[ni];
    const el = net && T.findNode(net.root, id);
    if (!el) return;
    const ed = $('#editor');
    const r = anchor.getBoundingClientRect(), er = ed.getBoundingClientRect();
    const input = h('input', { class: 'op-editor', value: fieldGet(el, field), spellcheck: 'false', autocomplete: 'off' });
    const w = Math.max(140, r.width + 20);
    Object.assign(input.style, { left: (r.left - er.left + ed.scrollLeft + r.width / 2 - w / 2) + 'px', top: (r.top - er.top + ed.scrollTop + r.height / 2 - 14) + 'px', width: w + 'px' });
    ed.append(input);
    opEd = { input, ni, key, id, field };
    input.focus(); input.select();
    let done = false;
    // move: Tab / Shift+Tab; next: Enter – kitöltött mező után a hálózat következő üres kötelező operandusára ugrik
    const commit = (move, next) => {
      if (done) return; done = true;
      const v = normalizeOperand(input.value, field);
      const old = fieldGet(el, field);
      // egy korábbi szerkesztő késleltetett lezárása ne zárja be az azóta megnyitott újat
      if (opEd && opEd.input === input) closeOpEditor(); else { input.remove(); if (input._dd) input._dd.remove(); }
      if (v !== old) {
        let adapted = null;
        mutate(() => { fieldSet(el, field, v); adapted = adaptBoxType(el, field, v); }, { keepEditor: true });
        if (adapted) { toast(adapted, 'ok', 5000); renderEditor(); }
        maybeDefineTag(ni, id, field, v);
      }
      if (move) {
        const keys = $$(`#editor .network[data-net="${ni}"] [data-op]:not(.op-auto)`).map((x) => x.dataset.op).filter((k) => !k.endsWith('|dt'));
        const i = keys.indexOf(key);
        const nk = keys[i + (move > 0 ? 1 : -1)];
        if (nk) { const nEl = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(nk)}"]`); if (nEl) startOpEdit(ni, nk, nEl); }
      } else if (next && v && v !== old && !$('.modal')) {
        const all = $$(`#editor .network[data-net="${ni}"] [data-op]`), i = all.findIndex((x) => x.dataset.op === key);
        const n = i < 0 ? null : all.find((x, j) => j > i && x.classList.contains('op-missing'));
        if (n) { S.sel = { net: ni, ids: [splitKey(n.dataset.op)[0]] }; markSelection(); startOpEdit(ni, n.dataset.op, n); }
      }
    };
    // GET/PUT: a helyi terület (RD_1 / SD_1) bármilyen típusú változó lehet – ugyanaz a lenyíló lista, mint a többi lábnál;
    // a távoli ADDR_1 a partner címe, ahhoz a saját változóink nem ajánlhatók (mint az iparban)
    const ptrLocal = el.t === 'B' && field.startsWith('pin:') && /^(RD|SD)_\d+$/.test(field.slice(4)) && boxDefOf(el).remote;
    if (!plainField(field) && expectedType(el, field) !== null || field === 'op' || ptrLocal) {
      const sg = attachSuggest(input, { want: expectedType(el, field), openNow: !input.value, onPick: (text, move, enter) => { input.value = text; commit(move, enter); } });
      // TIA-szerű lenyíló gomb a mező jobb szélén: a változók listája (felül a PLC-változók, alattuk az adatblokkok)
      const dd = h('button', { class: 'op-dd', tabindex: '-1', title: 'Változók listája (Le nyíl)', html: triSvg(true),
        onmousedown: (e) => { e.preventDefault(); e.stopPropagation(); input.focus(); sg.toggle(); } });
      Object.assign(dd.style, { left: (parseFloat(input.style.left) + w - 2) + 'px', top: input.style.top });
      ed.append(dd);
      opEd.dd = dd; input._dd = dd;
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(0, true); }
      else if (e.key === 'Escape') { done = true; closeOpEditor(); }
      else if (e.key === 'Tab') { e.preventDefault(); commit(e.shiftKey ? -1 : 1); }
      e.stopPropagation();
    });
    input.addEventListener('blur', () => setTimeout(() => commit(0), 120));
  }
  function splitKey(key) { const i = key.indexOf('|'); return [key.slice(0, i), key.slice(i + 1)]; }

  // Ismeretlen változónév -> felajánljuk a létrehozását (mint a TIA "Változó definiálása")
  function maybeDefineTag(ni, id, field, v) {
    if (!v || plainField(field)) return;
    if (field.startsWith('pin:')) { const net0 = block().networks[ni]; const el0 = net0 && T.findNode(net0.root, id); if (el0 && el0.t === 'B' && expectedType(el0, field) === null && el0.k !== 'CALL') return; }
    const o = T.parseOperand(v, symCtxFor(block()));
    if (o.unknownLocal) { defineLocalDialog(ni, id, field, o.unknownLocal); return; }
    if (!o.unknownTag) return;
    const net = block().networks[ni];
    const el = T.findNode(net.root, id);
    const want = (el && expectedType(el, field)) || 'Bool';
    const b = block();
    defineTagDialog(o.unknownTag, want).then((r) => {
      if (!r) return;
      mutate(() => {
        let op;
        if (r.kind === 'db') { r.db.vars = r.db.vars || []; r.db.vars.push(r.v); op = `"${r.db.name}".${r.v.name}`; }
        else if (r.kind === 'static') { b.iface.Static = b.iface.Static || []; b.iface.Static.push(r.v); op = '#' + r.v.name; }
        else { S.project.tags.push(r.tag); op = '"' + r.tag.name + '"'; }
        const el2 = T.findNode(b.networks[ni].root, id);
        if (el2) fieldSet(el2, field, op);
      });
    });
  }
  // Ismeretlen #név -> felvétel a blokk interfészébe
  function defineLocalDialog(ni, id, field, name) {
    const b = block();
    const secs = (T.IFACE_SECTIONS[b.type] || []);
    const net = b.networks[ni];
    const el = net && T.findNode(net.root, id);
    const want = (el && expectedType(el, field)) || 'Bool';
    const secS = h('select', {}, secs.map((sn) => h('option', { value: sn, selected: sn === (b.type === 'FB' ? 'Static' : 'Temp') }, sn)));
    const typeS = h('select', {}, T.ELEM_TYPES.map((t) => h('option', { value: t, selected: t === want }, t)));
    return modal('Lokális változó definiálása', h('div', {}, h('p', { style: { marginTop: 0 } }, `A(z) #${name} még nincs a(z) ${blockLabel(b)} interfészében. Felvegyem?`),
      h('div', { class: 'row' }, h('label', {}, 'Szakasz'), secS), h('div', { class: 'row' }, h('label', {}, 'Adattípus'), typeS)),
    [{ label: 'Mégse', value: false }, { label: 'Felvétel', value: true, cls: 'pri' }], { enter: true }).then((ok) => {
      if (!ok) return;
      mutate(() => { b.iface[secS.value] = b.iface[secS.value] || []; b.iface[secS.value].push({ name, type: typeS.value, default: '', comment: '' }); });
    });
  }
  function usedRanges() {
    const used = { 0: new Set(), 1: new Set(), 2: new Set() };
    const mark = (a, w) => { if (!a || a.area > 2) return; if (w === 0) used[a.area].add(a.offset * 8 + a.bit); else for (let i = 0; i < w * 8; i++) used[a.area].add(a.offset * 8 + i); };
    for (const t of S.project.tags) { const a = T.parseAddress(t.addr); if (a) mark(a, a.width); }
    for (const bl of S.project.blocks) for (const net of (bl.networks || [])) T.walk(net.root, (el) => {
      const ops = [el.op, el.mem].concat(Object.values(el.pins || {}));
      for (const s of ops) { const a = T.parseAddress(s); if (a) mark(a, a.width); }
    });
    return used;
  }
  function freeAddress(area, type) {
    const used = usedRanges()[area];
    const L = 'IQM'[area];
    const size = T.TYPE_SIZE[T.TYPE_BY_NAME[type]] || 0;
    const max = T.AREA_SIZE[area];
    if (size === 0) { for (let i = 0; i < max * 8; i++) if (!used.has(i)) return `%${L}${i >> 3}.${i & 7}`; return ''; }
    const pre = { 1: 'B', 2: 'W', 4: 'D' }[size];
    const start = area === 2 ? 10 : (area === 0 ? 2 : 2);
    for (let off = start; off + size <= max; off += size) {
      let ok = true;
      for (let b = off * 8; b < (off + size) * 8; b++) if (used.has(b)) { ok = false; break; }
      if (ok) return `%${L}${pre}${off}`;
    }
    return '';
  }
  // „Változó definiálása” (0.5.6): hová kerüljön – PLC-változó a bemenetekre / kimenetekre (cím kézzel, szabad javaslattal)
  // vagy a belső memóriába (M, automatikus cím, „Fix cím” opcióval), egy meglévő globális DB-be, FB-ben a saját
  // (példány-)adatai közé (Static). Visszaad: { kind: 'tag', tag } | { kind: 'db', db, v } | { kind: 'static', v } | null
  function defineTagDialog(name, type) {
    const b = block();
    const inFb = b && b.type === 'FB';
    const gdbs = S.project.blocks.filter((x) => x.type === 'DB' && !x.instanceOf);
    let dest = inFb ? 'static' : 'M';
    const nameI = h('input', { value: name });
    const typeS = h('select', {}, Object.keys(T.TYPE_BY_NAME).filter((t) => t !== 'HW_IO').map((t) => h('option', { value: t, selected: t === type }, t)));
    const addrI = h('input', { id: 'def-addr', value: '' });
    const fixC = h('input', { type: 'checkbox', id: 'def-fix' });
    const fixL = h('label', { class: 'chk', title: 'Alapból a Studio adja az első szabad belső memóriacímet; bejelölve kézzel adhatod meg.' }, fixC, ' Fix cím');
    const dbS = h('select', { id: 'def-db' }, gdbs.map((d) => h('option', { value: d.name }, `${d.name} [DB${d.number}]`)));
    const cmtI = h('input', { value: '' });
    const areaOf = { I: 0, Q: 1, M: 2 };
    const addrRow = h('div', { class: 'row' }, h('label', {}, 'Cím'), h('span', { style: { display: 'flex', gap: '8px', alignItems: 'center', flex: 1 } }, addrI, fixL));
    const dbRow = h('div', { class: 'row' }, h('label', {}, 'Adatblokk'), dbS);
    const hint = h('p', { class: 'hint', style: { margin: '4px 0 0' } });
    const upd = () => {
      const isTag = dest in areaOf;
      addrRow.style.display = isTag ? '' : 'none';
      dbRow.style.display = dest === 'db' ? '' : 'none';
      fixL.style.display = dest === 'M' ? '' : 'none';
      if (isTag && (dest !== 'M' || !fixC.checked)) addrI.value = freeAddress(areaOf[dest], typeS.value);
      addrI.disabled = dest === 'M' && !fixC.checked;
      hint.textContent = dest === 'M' ? (fixC.checked ? 'Kézi cím a belső memóriában.' : 'A cím automatikus: az első szabad belső memóriacím.')
        : dest === 'I' || dest === 'Q' ? 'Be- és kimeneti cím: add meg a bekötésnek megfelelően (a javaslat az első szabad cím).'
        : dest === 'db' ? `A változó a kiválasztott globális adatblokkba kerül („DB”.${nameI.value.trim() || name}).`
        : `A változó az FB saját adatai közé kerül (Static, a példány-DB-ben marad meg): #${nameI.value.trim() || name}.`;
    };
    const dests = [['Bemenet (I)', 'I'], ['Kimenet (Q)', 'Q'], ['Memória (M)', 'M']].concat(gdbs.length ? [['Globális DB', 'db']] : []).concat(inFb ? [['FB saját adatai (Static)', 'static']] : []);
    const areaBtns = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, dests.map(([l, k]) =>
      h('button', { class: 'btn' + (k === dest ? ' pri' : ''), 'data-dest': k, onclick: (e) => { dest = k; $$('button', areaBtns).forEach((x) => x.classList.remove('pri')); e.target.classList.add('pri'); upd(); } }, l)));
    typeS.addEventListener('change', upd); fixC.addEventListener('change', upd); nameI.addEventListener('input', upd);
    const body = h('div', {},
      h('p', { style: { marginTop: 0 } }, `A(z) „${name}” nevű változó még nem létezik. Létrehozod?`),
      h('div', { class: 'row' }, h('label', {}, 'Név'), nameI),
      h('div', { class: 'row' }, h('label', {}, 'Adattípus'), typeS),
      h('div', { class: 'row' }, h('label', {}, 'Hová'), areaBtns),
      addrRow, dbRow,
      h('div', { class: 'row' }, h('label', {}, 'Megjegyzés'), cmtI), hint);
    upd();
    return modal('Változó definiálása', body, [{ label: 'Mégse', value: false }, { label: 'Létrehozás', value: true, cls: 'pri' }], { enter: true, width: '560px' }).then((ok) => {
      if (!ok) return null;
      const nm = nameI.value.trim();
      if (!nm) return null;
      const v = { name: nm, type: typeS.value, comment: cmtI.value };
      const taken = (list) => (list || []).some((x) => String(x.name).toLowerCase() === nm.toLowerCase());
      if (dest === 'db') {
        const db = gdbs.find((d) => d.name === dbS.value);
        if (!db) return null;
        if (taken(db.vars)) { toast(`A(z) ${db.name} adatblokkban már van „${nm}” nevű változó.`, 'err'); return null; }
        return { kind: 'db', db, v: Object.assign(v, { start: '' }) };
      }
      if (dest === 'static') {
        if (Object.values(b.iface || {}).some(taken)) { toast(`A(z) ${b.name} interfészében már van „${nm}” nevű változó.`, 'err'); return null; }
        return { kind: 'static', v: Object.assign(v, { default: '' }) };
      }
      if (taken(S.project.tags)) { toast(`Már van „${nm}” nevű PLC-változó.`, 'err'); return null; }
      const addr = dest === 'M' && !fixC.checked ? freeAddress(2, typeS.value) : addrI.value;
      return { kind: 'tag', tag: { name: nm, type: typeS.value, addr: (T.parseAddress(addr) || { text: addr }).text, comment: cmtI.value } };
    });
  }

  // Adattípus választó a dobozokhoz
  function openDtPopup(ni, key, anchor) {
    if (roStop()) return;
    closeOpEditor();
    const [id] = splitKey(key);
    const el = T.findNode(block().networks[ni].root, id);
    if (!el || el.t !== 'B' || !T.BOX[el.k]) return;
    const b = T.BOX[el.k];
    const ed = $('#editor');
    const r = anchor.getBoundingClientRect(), er = ed.getBoundingClientRect();
    const pop = h('div', { class: 'popup', style: { left: (r.left - er.left + ed.scrollLeft) + 'px', top: (r.bottom - er.top + ed.scrollTop + 4) + 'px' } });
    const sect = (title, list, cur, set) => [h('div', { class: 'ph' }, title), ...list.map((t) => h('button', { class: t === cur ? 'on' : '', onclick: () => { closeOpEditor(); mutate(() => set(t), { keepEditor: true }); } }, t))];
    pop.append(...sect(b.dt2types ? 'Forrás típusa' : 'Adattípus', b.dtypes, el.dt || b.dt, (t) => { el.dt = t; syncSysInstType(el); }));
    if (b.dt2types) pop.append(...sect('Cél típusa', b.dt2types, el.dt2 || b.dt2, (t) => { el.dt2 = t; }));
    ed.append(pop);
  }

  // ---------- beszúrás ----------
  function usedInstNames() {
    const used = new Set();
    for (const bl of S.project.blocks) {
      used.add(lcName(bl.name));
      for (const net of (bl.networks || [])) T.walk(net.root, (x) => { if ((x.t === 'B' || x.t === 'O') && x.inst) used.add(lcName(String(x.inst).replace(/^#/, '').replace(/"/g, ''))); });
      if (bl.iface) for (const sn of Object.keys(bl.iface)) for (const v of (bl.iface[sn] || [])) if (v && v.name) used.add(lcName(v.name));
    }
    return used;
  }
  // multi = többszörös példány (FB Static): IEC_Timer_0_Instance, R_TRIG_Instance_1 …; különben IEC_Timer_0_DB, R_TRIG_DB_1
  function nextInstanceName(b, multi) {
    const used = usedInstNames();
    for (let n = 0; n < 1000; n++) {
      let nm = b.instPrefix.endsWith('_') ? b.instPrefix + n + '_DB' : b.instPrefix + (n ? '_' + n : '');
      if (multi) nm = nm.replace(/_DB(?=$|_)/, '_Instance');
      if (!used.has(nm.toLowerCase())) return nm;
    }
    return b.instPrefix + Date.now();
  }
  // ---------- TIA-szerű példányok (Studio 0.16.0): Hívási beállítások ----------
  // Az időzítő, számláló és él doboza, valamint az időzítő-tekercs látható példányt kap: egyszeres példány = saját
  // rendszer-példány-DB (IEC_TIMER, IEC_COUNTER…, R_TRIG – a Programerőforrások közt), többszörös = a hívó FB Static változója.
  const sysInstEl = (el) => (el.t === 'B' && T.BOX[el.k] && T.BOX[el.k].inst && T.sysInstKind(el.k)) || (el.t === 'O' && T.COILS[el.k] && T.COILS[el.k].timer ? 'timer' : null);
  const isSysDb = (b) => !!(b && b.type === 'DB' && b.instanceOf && T.sysInstSt(b.instanceOf));
  function applySysInst(el, mode, name, num) {
    const type = T.sysInstTypeFor(el.k, el.dt || (T.BOX[el.k] || {}).dt);
    if (mode === 'multi') {
      const fb = block();
      fb.iface = fb.iface || {};
      const st = fb.iface.Static = fb.iface.Static || [];
      if (!st.some((v) => lcName(v.name) === lcName(name))) st.push({ name, type, default: '', comment: '' });
      el.inst = '#' + name;
    } else {
      if (!findBlockByName(name)) S.project.blocks.push({ id: T.newId(), name, type: 'DB', number: num || nextNumber('DB'), instanceOf: type });
      el.inst = name;
    }
  }
  // a számláló típusának váltásakor a példány típusa követi (IEC_COUNTER → IEC_DCOUNTER…)
  function syncSysInstType(el) {
    if (T.sysInstKind(el.k) !== 'counter' || !el.inst) return;
    const want = T.sysInstTypeFor(el.k, el.dt);
    const nm = String(el.inst).trim();
    const isCnt = (t) => { const x = T.sysInstSt(t); return x && x.inst.kind === 'counter'; };
    if (nm[0] === '#') {
      const v = ((block().iface && block().iface.Static) || []).find((x) => lcName(x.name) === lcName(nm.slice(1)));
      if (v && isCnt(v.type)) v.type = want;
    } else {
      const d = findBlockByName(nm.replace(/"/g, ''));
      if (isSysDb(d) && isCnt(d.instanceOf)) d.instanceOf = want;
    }
  }
  // TIA „Call options”: egyszeres vagy többszörös példány; null = mégse
  function callOptions(el) {
    const type = T.sysInstTypeFor(el.k, el.dt || (T.BOX[el.k] || {}).dt);
    const inFb = block().type === 'FB';
    const title = el.t === 'O' ? `-(${el.k})-` : (T.BOX[el.k] || {}).title || el.k;
    const b = T.BOX[el.k];
    const sName = h('input', { id: 'co-name', value: nextInstanceName(b, false) });
    const mName = h('input', { id: 'co-mname', value: nextInstanceName(b, true) });
    const numI = h('input', { type: 'number', id: 'co-num', min: 1, value: nextNumber('DB'), disabled: true, style: { width: '90px' } });
    const autoN = h('input', { type: 'checkbox', id: 'co-auto', checked: true, onchange: () => { numI.disabled = autoN.checked; } });
    const rS = h('input', { type: 'radio', name: 'co-kind', id: 'co-single', checked: !inFb });
    const rM = h('input', { type: 'radio', name: 'co-kind', id: 'co-multi', checked: inFb, disabled: !inFb });
    const sBox = h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Név'), sName),
      h('div', { class: 'row' }, h('label', {}, 'Szám'), numI, h('label', { class: 'chk', style: { marginLeft: '8px', width: 'auto' } }, autoN, 'Automatikus')));
    const mBox = h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Interfész-paraméter'), mName));
    const desc = h('p', { class: 'hint', id: 'co-desc', style: { minHeight: '54px' } });
    const upd = () => {
      const multi = rM.checked;
      sBox.style.display = multi ? 'none' : '';
      mBox.style.display = multi ? '' : 'none';
      desc.textContent = multi
        ? `A(z) ${title} adatai a hívó FB példány-DB-jében tárolódnak, a Static részben (${mName.value || '…'} : ${type}). Így az FB minden példányának saját ${title} állapota lesz, és nem kell külön adatblokk.`
        : `A(z) ${title} saját adatblokkban tárolja az adatait (${type} típusú példány-DB). A DB a projektfában a Programblokkok → Rendszerblokkok → Programerőforrások alatt látszik; a tagjai (pl. "${sName.value || '…'}".Q) a programból is olvashatók.`
          + (inFb ? '' : ' Többszörös példány csak funkcióblokkban (FB) hozható létre.');
    };
    rS.addEventListener('change', upd); rM.addEventListener('change', upd); mName.addEventListener('input', upd); sName.addEventListener('input', upd);
    upd();
    const body = h('div', { class: 'call-opts' },
      h('p', { style: { marginTop: 0 } }, `A(z) ${title} adatait (pl. eltelt idő, kimenet) egy példány tárolja. Hol legyen?`),
      h('div', { class: 'row co-kinds' }, h('label', { class: 'chk', style: { width: 'auto', marginRight: '16px', whiteSpace: 'nowrap' } }, rS, 'Egyszeres példány'),
        h('label', { class: 'chk', style: { width: 'auto', whiteSpace: 'nowrap' }, title: inFb ? '' : 'Csak funkcióblokkban (FB)' }, rM, 'Többszörös példány')),
      sBox, mBox, desc);
    return modal('Hívási beállítások', body, [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true, width: '520px' }).then((ok) => {
      if (!ok) return null;
      const NAME_RE = /^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/;
      if (rM.checked) {
        const nm = mName.value.trim();
        if (!NAME_RE.test(nm)) { toast('Érvénytelen név: betűvel kezdődjön, és csak betűt, számot, aláhúzást tartalmazzon.', 'err'); return null; }
        const fb = block();
        for (const sn of Object.keys(fb.iface || {})) {
          const v = (fb.iface[sn] || []).find((x) => x && lcName(x.name) === lcName(nm));
          if (!v) continue;
          const st = sn === 'Static' && T.sysInstSt(v.type);
          if (!st || !T.sysInstFits(st.inst, el.k, el.dt || b.dt)) { toast(`Az FB-ben már van "${nm}" nevű, más típusú változó.`, 'err'); return null; }
          toast(`A(z) #${nm} példányt már más utasítás is használja – közös állapot.`);
        }
        return { mode: 'multi', name: nm };
      }
      const nm = sName.value.trim();
      if (!NAME_RE.test(nm)) { toast('Érvénytelen név: betűvel kezdődjön, és csak betűt, számot, aláhúzást tartalmazzon.', 'err'); return null; }
      const ex = findBlockByName(nm);
      if (ex) {
        if (!isSysDb(ex) || !T.sysInstFits(T.sysInstSt(ex.instanceOf).inst, el.k, el.dt || b.dt)) { toast(`Már létezik "${nm}" nevű, más típusú blokk.`, 'err'); return null; }
        toast(`A(z) "${nm}" példány-DB-t már más utasítás is használja – közös állapot.`);
        return { mode: 'single', name: nm };
      }
      const num = autoN.checked ? nextNumber('DB') : parseInt(numI.value, 10);
      if (!(num >= 1) || S.project.blocks.some((x) => x.type === 'DB' && x.number === num)) { toast(`DB${num} már létezik (vagy érvénytelen szám).`, 'err'); return null; }
      return { mode: 'single', name: nm, num };
    });
  }
  function prepareNew(el, opts) {
    T.ensureIds(el);
    if (sysInstEl(el) && !el.inst) {
      // beillesztés, másolás, utasításcsere: a hívási beállítások ablaka nélkül (OB/FC-ben egyszeres, FB-ben többszörös példány)
      if (opts && opts.noRes) return el;
      const multi = !!(block() && block().type === 'FB');
      applySysInst(el, multi ? 'multi' : 'single', nextInstanceName(T.BOX[el.k], multi));
    }
    if (el.t === 'B' && T.BOX[el.k] && T.BOX[el.k].inst && !el.inst) el.inst = nextInstanceName(T.BOX[el.k]);
    if (el.t === 'O' && T.COILS[el.k] && T.COILS[el.k].timer && !el.inst) el.inst = nextInstanceName(T.BOX[el.k]);
    if (el.t === 'O' && T.COILS[el.k] && T.COILS[el.k].count && !el.n) el.n = 1;
    return el;
  }
  function firstEditKey(el) {
    if (el.t === 'C') return el.k === 'NOT' ? null : 'op';
    if (el.t === 'O') return el.k === 'RET' ? null : T.COILS[el.k] && T.COILS[el.k].timer ? 'pt' : T.COILS[el.k] && T.COILS[el.k].timerRef ? 'inst' : 'op';
    if (el.t === 'B') {
      const b = boxDefOf(el);
      if (b.isCall) { const p = b.in[0] || b.out[0]; return p ? 'pin:' + p.n : null; }
      if (b.top) return 'pin:' + b.top.n;
      const p = b.in.find((x) => !(x.t === 'Bool' && !x.opt && false));
      return p ? 'pin:' + p.n : (b.out[0] ? 'pin:' + b.out[0].n : null);
    }
    return null;
  }
  // Elem beszúrása: slot = {seriesId, index} vagy ref elem id, vagy kijelölés alapján
  function insertElement(ni, el, where) {
    if (roStop()) return;
    where = where || {};
    // kijelölt csomópont (kattintással): oda kerül az új elem (TIA: a vezeték egy pontjának kijelölése)
    if (!where.slot && !where.ref && !where.rail && S.selSlot && S.selSlot.net === ni) { 
      const q = { s: S.selSlot.sid, i: S.selSlot.idx };
      if (block().lang !== 'FBD' && !elemsFit(block().networks[ni].root, [el], q, null)) { toast('Ez az utasítás a kijelölt pontra nem köthető.', 'err'); return; }
      where = { slot: { seriesId: q.s, index: q.i } }; S.selSlot = null;
    }
    // időzítő / számláló / él: előbb a hívási beállítások (TIA: Call options), mégse = nem kerül be
    if (sysInstEl(el) && !el.inst && S.callOpts !== false) {
      const blk = block();
      return callOptions(el).then((r) => {
        if (!r || block() !== blk || !blk.networks[ni]) return;
        insertElementNow(ni, el, where, () => applySysInst(el, r.mode, r.name, r.num));
      });
    }
    insertElementNow(ni, el, where);
  }
  function insertElementNow(ni, el, where, pre) {
    const net = block().networks[ni];
    mutate(() => {
      if (pre) pre();
      prepareNew(el);
      const root = net.root;
      if (where.rail) { T.addRung(root, [el]); return; }
      if (where.slot) {
        const ser = where.slot.seriesId === root.id ? root : T.findNode(root, where.slot.seriesId);
        if (ser && ser.t === 'S') { T.insertAt(ser, where.slot.index, el); return; }
      }
      const ref = where.ref || (S.sel.net === ni && S.sel.ids.length ? S.sel.ids[S.sel.ids.length - 1] : null);
      const logic = T.isLogicLeaf(el);
      if (ref) {
        const p = T.findParent(root, ref);
        if (p && p.series) {
          const refEl = p.series.items[p.index];
          if (logic && T.isOutput(refEl)) { p.series.items.splice(p.index, 0, el); return; }
          p.series.items.splice(p.index + 1, 0, el);
          return;
        }
      }
      // nincs kijelölve semmi: a hálózat végére (az áramutat lezáró utasítás, pl. JMP, RET mögé nem köthető semmi)
      const last = root.items[root.items.length - 1];
      root.items.splice(last && endOnly(last) ? root.items.length - 1 : root.items.length, 0, el);
    }, { keepEditor: false });
    S.sel = { net: ni, ids: [el.id] };
    markSelection();
    const k = firstEditKey(el);
    if (k) setTimeout(() => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(el.id + '|' + k)}"]`); if (a) startOpEdit(ni, el.id + '|' + k, a); }, 30);
  }
  function attachPin(b, pin, el) {
    b.pinNets = b.pinNets || {};
    // a láb eddigi operandusa az új érintkezőbe költözik (pl. R: "Reset" → -| |- "Reset")
    const old = b.pins && b.pins[pin], ps = b.pinNets[pin];
    if (old && el.t === 'C' && el.k !== 'NOT' && !el.op) el.op = old;
    if (b.pins) delete b.pins[pin];
    if (ps && ps.items) T.insertAt(ps, ps.items.length, el); else b.pinNets[pin] = T.ensureIds({ t: 'S', items: [el] });
  }
  // Doboz Bool bemenete elé logika (TIA: érintkező a doboz R/R1/S1/… bemenete elé)
  function insertPinLogic(ni, elId, pinName, newEl) {
    if (roStop()) return;
    if (!T.isLogicLeaf(newEl)) { toast('A doboz bemenete elé csak érintkező vagy összehasonlító kerülhet (ágat utána nyithatsz).', 'err'); return; }
    prepareNew(newEl);
    const net = block().networks[ni];
    const box = net && T.findNode(net.root, elId);
    if (!box || box.t !== 'B') return;
    mutate(() => {
      const b = T.findNode(block().networks[ni].root, elId);
      attachPin(b, pinName, newEl);
    }, { keepEditor: false });
    S.sel = { net: ni, ids: [newEl.id] };
    markSelection();
    const k = firstEditKey(newEl);
    if (k && !(newEl.op)) setTimeout(() => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(newEl.id + '|' + k)}"]`); if (a) startOpEdit(ni, newEl.id + '|' + k, a); }, 30);
  }
  function targetNet() {
    if (S.sel.net >= 0 && block().networks[S.sel.net]) return S.sel.net;
    if (!block().networks.length) { mutate(() => block().networks.push(T.newNetwork([])), { render: false }); }
    return block().networks.length - 1;
  }
  function quickInsert(kind) {
    if (roStop()) return;
    if (!inCodeEditor()) openTab(mainTab());
    const ni = targetNet();
    if (kind === 'BOX') { boxPicker(ni); return; }
    const el = kind === 'NO' ? { t: 'C', k: 'NO', op: '' } : kind === 'NC' ? { t: 'C', k: 'NC', op: '' } : { t: 'O', k: '=', op: '' };
    insertElement(ni, el);
  }
  function boxPicker(ni, where) {
    const list = [];
    T.CATALOG.forEach((c) => c.items.forEach((it) => { if (it.ready && it.mk && it.mk().t === 'B') list.push(it); }));
    const inp = h('input', { placeholder: 'Utasítás neve, pl. TON, ADD, MOVE…', style: { width: '100%', padding: '6px 8px', border: '1px solid var(--line)', borderRadius: '5px' } });
    const ul = h('div', { style: { maxHeight: '320px', overflow: 'auto', marginTop: '8px' } });
    let closeFn = null;
    const draw = () => {
      ul.innerHTML = '';
      const q = inp.value.trim().toLowerCase();
      list.filter((it) => !q || it.name.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q)).slice(0, 60).forEach((it, i) => {
        ul.append(h('div', { class: 'msg', onclick: () => { closeFn(null); insertElement(ni, it.mk(), where); } }, h('b', { style: { fontFamily: 'var(--mono)', minWidth: '90px' } }, it.name), h('span', { style: { color: 'var(--muted)' } }, it.desc)));
      });
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = ul.firstChild; if (f) f.click(); } });
    draw();
    modal('Utasítás kiválasztása', h('div', {}, inp, ul), [{ label: 'Mégse', value: null }], { onOpen: (m, c) => { closeFn = c; } });
  }
  function openBranch() {
    if (roStop()) return;
    if (S.sel.net < 0 || !S.sel.ids.length) { toast('Jelöld ki azt az elemet (vagy Shift+kattintással több egymás utánit), amely köré a párhuzamos ág kerül.'); return; }
    const ni = S.sel.net;
    const net = block().networks[ni];
    const el = prepareNew({ t: 'C', k: 'NO', op: '' });
    let ok = false;
    mutate(() => { ok = !!T.wrapParallel(net.root, S.sel.ids.slice(), el); });
    if (!ok) { undo(); S.redo.pop(); toast('Az ág csak egy soron belüli, egymás melletti elemek köré nyitható.', 'err'); return; }
    S.sel = { net: ni, ids: [el.id] };
    markSelection();
    setTimeout(() => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(el.id + '|op')}"]`); if (a) startOpEdit(ni, el.id + '|op', a); }, 30);
  }
  // helyi menü: a pontot tartalmazó ág törlése (ha a pont egy párhuzamos ágban / leágazásban van)
  function branchDelItems(ni, sid) {
    const root = block().networks[ni].root;
    const br = T.findNode(root, sid);
    const pp = br && br.t === 'S' && T.findParent(root, br.id);
    if (!pp || !pp.branchOf) return [];
    return ['-', { l: (br.open ? 'Leágazás' : 'Ág') + ' törlése' + (br.items.length ? ` (${br.items.length} elemmel)` : ''), k: br.items.length ? '' : 'Del',
      f: () => { mutate(() => { T.removeBranch(block().networks[ni].root, br.id); }); S.selSlot = null; markSelection(); renderStatus(); } }];
  }
  // Leágazás nyitása (TIA „Ág nyitása”): a kijelölt elem után (ha ott nincs mit leágaztatni, elé), a kijelölt pontból,
  // kijelölés nélkül a bal sínről
  function openBranchCmd() {
    if (roStop()) return;
    if (!inCodeEditor()) openTab(mainTab());
    if (block().lang === 'FBD') { openBranch(); return; }
    const ni = targetNet();
    const root = block().networks[ni].root;
    if (S.sel.net === ni && S.sel.ids.length) {
      const p = T.findParent(root, S.sel.ids[S.sel.ids.length - 1]);
      if (p && p.series) { const sid = p.series.id, i = p.index; openBranchAtUI(ni, sid, T.openBranchAt(T.cloneTree(root), sid, i + 1) ? i + 1 : i); return; }
    }
    if (S.selSlot && S.selSlot.net === ni) { openBranchAtUI(ni, S.selSlot.sid, S.selSlot.idx); return; }
    openBranchAtUI(ni, root.id, 0);
  }
  function openBranchAtUI(ni, sid, idx) {
    if (roStop()) return;
    let res = null;
    mutate(() => { res = T.openBranchAt(block().networks[ni].root, sid, idx); });
    if (!res) { undo(); S.redo.pop(); toast('Ide nem nyitható leágazás (a sor végén nincs mit leágaztatni – oda tegyél párhuzamos ágat).', 'err'); return; }
    // a leágazás üres helye lesz a kijelölt beszúrási pont (zöld jel): F9 / F10 / Shift+F7, Ctrl+V vagy utasításra kattintás oda megy
    S.sel = { net: ni, ids: [] };
    S.selSlot = { net: ni, sid: res.br.id, idx: 0 };
    refreshEditorLive(true); renderStatus();
    markSelection();
    toast('Leágazás nyitva, a zöld jel a beszúrás helye: F9, F10, Shift+F7, Ctrl+V vagy húzz rá elemeket, majd a végén lévő nyilat egy zöld pontra vagy egy doboz bemenetére (Shift+F9 is bekötheti; tekerccsel a végén párhuzamos kimenet).', 'ok', 7000);
  }
  function addNetwork() {
    if (roStop()) return;
    const at = S.sel.net >= 0 ? S.sel.net + 1 : block().networks.length;
    mutate(() => { block().networks.splice(at, 0, T.newNetwork([])); });
    S.sel = { net: at, ids: [] };
    markSelection();
    const nb = $(`#editor .network[data-net="${at}"]`);
    if (nb) nb.scrollIntoView({ block: 'nearest' });
  }
  function addNetworkEnd() {
    if (roStop()) return;
    mutate(() => { block().networks.push(T.newNetwork([])); });
    S.sel = { net: block().networks.length - 1, ids: [] };
    markSelection();
    const ed = $('#editor'); ed.scrollTop = ed.scrollHeight;
  }
  async function deleteSel() {
    if (roStop()) return;
    if (!inCodeEditor()) return;
    const ni = S.sel.net;
    const net = block().networks[ni];
    if (!net) return;
    if (S.sel.ids.length) {
      const ids = S.sel.ids.slice();
      mutate(() => {
        // a törlés miatt kiürülő nyitott leágazások is megszűnnek
        const openBefore = [];
        (function scan(ser) { for (const it of ser.items) if (it.t === 'P') it.branches.forEach((b) => { if (b.open && b.items.length) openBefore.push(b.id); scan(b); }); })(net.root);
        ids.forEach((id) => T.removeNode(net.root, id));
        for (const bid of openBefore) { const b = T.findNode(net.root, bid); if (b && b.open && !b.items.length) T.removeBranch(net.root, bid); }
      });
      S.sel.ids = [];
      markSelection();
      return;
    }
    // kijelölt pont egy üres ágban → az ág törlése
    if (S.selSlot && S.selSlot.net === ni) {
      const br = T.findNode(net.root, S.selSlot.sid);
      const pp = br && T.findParent(net.root, br.id);
      if (br && pp && pp.branchOf && !br.items.length) { mutate(() => { T.removeBranch(net.root, br.id); }); S.selSlot = null; markSelection(); renderStatus(); return; }
    }
    if (net.root.items.length && !(await confirmBox('Hálózat törlése', `Biztosan törlöd a(z) ${ni + 1}. hálózatot a tartalmával együtt?`, 'Törlés'))) return;
    mutate(() => { block().networks.splice(ni, 1); });
    S.sel = { net: Math.min(ni, block().networks.length - 1), ids: [] };
    markSelection();
  }
  function copySel() {
    if (!inCodeEditor() || S.sel.net < 0) return;
    const net = block().networks[S.sel.net];
    if (!net) return;
    if (S.sel.ids.length) {
      const cv = T.coverItems(net.root, S.sel.ids);
      const els = cv ? cv.items : [];
      if (els.length) { S.clipboard = { kind: 'elems', data: T.cloneTree(els) }; toast(`${els.length} elem a vágólapon.`); }
    } else { S.clipboard = { kind: 'net', data: T.cloneTree(net) }; toast('Hálózat a vágólapon.'); }
    renderMenu();
  }
  function cutSel() { if (roStop() || !S.sel.ids.length) return; copySel(); deleteSel(); }
  function selectAllInNet() {
    const net = block().networks[S.sel.net];
    if (!net) return;
    const ids = []; T.walk(net.root, (x) => ids.push(x.id));
    S.selSlot = null; S.sel.ids = ids; markSelection();
  }
  // Nyilak, Home, End: a kijelölés léptetése a rajzon a legközelebbi elemre (fel/le a szomszédos hálózatba is)
  function moveSel(key) {
    const nets = $$('#editor .network:not(.collapsed)'), mid = (x) => { const r = x.querySelector('.elem-bg').getBoundingClientRect(); return { x, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
    const own = nets.find((b) => +b.dataset.net === S.sel.net), all = (b) => (b ? Array.from(b.querySelectorAll('.elem')).filter((x) => x.querySelector('.elem-bg')).map(mid) : []);
    const list = all(own), cur = list.find((q) => q.x.getAttribute('data-id') === S.sel.ids[S.sel.ids.length - 1]);
    const near = (l, f) => l.map((q) => [f(q), q]).filter(([v]) => v < Infinity).sort((a, b) => a[0] - b[0]).map(([, q]) => q)[0];
    let to = null;
    if (!cur || key === 'Home') to = near(list, (q) => q.cx + q.cy * 2);
    else if (key === 'End') to = near(list, (q) => -q.cx + q.cy * 2);
    else if (key === 'ArrowRight' || key === 'ArrowLeft') { const g = key === 'ArrowRight' ? 1 : -1; to = near(list, (q) => ((q.cx - cur.cx) * g > 5 ? (q.cx - cur.cx) * g + Math.abs(q.cy - cur.cy) * 3 : Infinity)); }
    else {
      const g = key === 'ArrowDown' ? 1 : -1, f = (q) => ((q.cy - cur.cy) * g > 12 ? (q.cy - cur.cy) * g + Math.abs(q.cx - cur.cx) * 2 : Infinity);
      to = near(list, f);
      for (let i = nets.indexOf(own) + g; !to && nets[i]; i += g) to = near(all(nets[i]), f);
    }
    if (!to) return;
    S.selSlot = null;
    S.sel = { net: +to.x.closest('.network').dataset.net, ids: [to.x.getAttribute('data-id')] };
    markSelection();
    to.x.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function reId(node) { return T.reIdTree(node); }
  function pasteSel() {
    if (!S.clipboard || !inCodeEditor() || roStop()) return;
    if (S.clipboard.kind === 'net') {
      const n = T.cloneTree(S.clipboard.data);
      n.id = T.newId(); reId(n.root);
      T.walk(n.root, (el) => { if (hasOwnInst(el)) el.inst = ''; });
      const at = S.sel.net >= 0 ? S.sel.net + 1 : block().networks.length;
      mutate(() => { T.walk(n.root, (el) => prepareNew(el)); block().networks.splice(at, 0, n); });
      S.sel = { net: at, ids: [] };
      markSelection();
      return;
    }
    const pick = S.selSlot && block().networks[S.selSlot.net] ? S.selSlot : null;
    const ni = pick ? pick.net : targetNet();
    const els = T.cloneTree(S.clipboard.data).map((e) => reId(e));
    els.forEach((e) => T.walk({ t: 'S', items: [e] }, (x) => { if (hasOwnInst(x)) x.inst = ''; }));
    if (pick) {
      // célzott beillesztés a kijelölt csomópontra
      let ok = true;
      mutate(() => {
        const root = block().networks[ni].root;
        const ser = pick.sid === root.id ? root : T.findNode(root, pick.sid);
        if (!ser || ser.t !== 'S') { ok = false; return; }
        els.forEach((e) => T.walk({ t: 'S', items: [e] }, (x) => prepareNew(x)));
        ser.items.splice(Math.min(pick.idx, ser.items.length), 0, ...els);
      });
      if (!ok) { undo(); S.redo.pop(); toast('A kijelölt pont már nem létezik.', 'err'); return; }
      S.selSlot = { net: ni, sid: pick.sid, idx: pick.idx + els.length };
      S.sel = { net: ni, ids: els.map((e) => e.id) };
      markSelection();
      return;
    }
    let ref = S.sel.net === ni && S.sel.ids.length ? S.sel.ids[S.sel.ids.length - 1] : null;
    mutate(() => {
      const root = block().networks[ni].root;
      for (const e of els) {
        T.walk({ t: 'S', items: [e] }, (x) => prepareNew(x));
        if (ref) T.insertAfter(root, ref, e); else root.items.push(e);
        ref = e.id;
      }
    });
    S.sel = { net: ni, ids: els.map((e) => e.id) };
    markSelection();
  }

  // ---------- megengedett csatlakozási pontok húzás közben ----------
  // Elem vagy ág húzásakor csak az a pont jelenik meg (zölden), ahová a húzott dolog valóban köthető; elengedéskor a
  // legközelebbi ilyen pont számít, nem kell pontosan eltalálni. A pontok: [data-sv] = „sor|hely”, „pin|elem|láb” vagy „rail”.
  const svBox = (sv) => (sv.querySelector('.sv-e,.sv-r') || sv).getBoundingClientRect();
  const seriesOf = (root, sid) => { const x = sid === root.id ? root : T.findNode(root, sid); return x && x.t === 'S' ? x : null; };
  function svTarget(key, root) {
    if (key === 'rail') return { rail: true, s: root.id, i: 0 };
    const a = key.split('|');
    return a[0] === 'pin' ? { pin: [a[1], a[2]] } : { s: a[0], i: +a[1] };
  }
  function clearPoints() { $$('#editor .sv.ok, #editor .sv.hot').forEach((x) => x.classList.remove('ok', 'hot')); $$('.slot.hot,.drop-new.hot').forEach((x) => x.classList.remove('hot')); }
  function markPoints(box, pred) {
    const net = block().networks[+box.dataset.net];
    if (net) box.querySelectorAll('[data-sv]').forEach((sv) => sv.classList.toggle('ok', !!pred(svTarget(sv.getAttribute('data-sv'), net.root), net.root, sv)));
  }
  // a mutatóhoz legközelebbi megengedett pont; ugyanabban a sorban bármilyen messziről, máskülönben legfeljebb max távolságra
  function nearestPoint(box, e, max, rowTol) {
    const net = block().networks[+box.dataset.net], svg = box.querySelector('.net-svg');
    if (!net || !svg) return null;
    const hit = (sv) => Object.assign(svTarget(sv.getAttribute('data-sv'), net.root), { ni: +box.dataset.net, node: sv });
    const rail = svg.querySelector('.sv.ok[data-sv="rail"]');
    if (rail && e.clientX < svg.getBoundingClientRect().left + 19 * S.zoom) return hit(rail);
    if (net.root.items.length === 0) max = Infinity;
    let best = null, bd = Infinity;
    svg.querySelectorAll('.sv.ok').forEach((sv) => {
      if (sv === rail) return;
      const r = svBox(sv), dx = Math.abs(r.left + r.width / 2 - e.clientX), dy = Math.abs(r.top + r.height / 2 - e.clientY);
      const d = Math.hypot(dx, dy * 1.5);
      if (d < bd && (Math.hypot(dx, dy) <= max * S.zoom || dy <= rowTol * S.zoom)) { bd = d; best = sv; }
    });
    return best ? hit(best) : null;
  }
  // csak az áramút végén állhat (utána nem folytatódik az áramút)
  const endOnly = (el) => (el.t === 'O' && /^(SET_BF|RESET_BF|JMPN?|RET)$/.test(el.k)) || (el.t === 'B' && /^(JMP_LIST|SWITCH)$/.test(el.k));
  function atNetEnd(root, sid) {
    if (sid === root.id) return true;
    const p = T.findParent(root, sid);
    return !!p && !!p.branchOf && (!!p.branch.open || (p.parIndex === p.parentSeries.items.length - 1 && atNetEnd(root, p.parentSeries.id)));
  }
  function inPinLogic(root, sid) {
    for (let id = sid; id !== root.id;) { const p = T.findParent(root, id); if (!p || p.pinOf) return !!p; id = p.parentSeries ? p.parentSeries.id : root.id; }
    return false;
  }
  const inside = (el, id) => !!T.findNode({ t: 'S', items: [el] }, id);
  // Köthető-e az elem(ek) a pontba? moving: az áthelyezett elemek azonosítói (a saját helyük nem cél)
  function elemsFit(root, els, t, moving) {
    let logic = true, end = false;
    for (const el of els) T.walk({ t: 'S', items: [el] }, (x) => { if (!T.isLogicLeaf(x)) logic = false; if (endOnly(x)) end = true; });
    if (t.pin) return els.length === 1 && T.isLogicLeaf(els[0]) && !(moving && inside(els[0], t.pin[0]));
    if (t.rail) return !(moving && root.items.length === els.length && root.items.every((x) => moving.has(x.id)));
    const ser = seriesOf(root, t.s);
    if (!ser) return false;
    if (moving) {
      if (els.some((x) => inside(x, t.s))) return false;
      const lo = ser.items.findIndex((x) => moving.has(x.id));
      if (lo >= 0 && t.i >= lo && t.i <= lo + els.length) return false;
    }
    if (!logic && inPinLogic(root, t.s)) return false;
    if (end && !(t.i >= ser.items.length && atNetEnd(root, t.s))) return false;
    const prev = ser.items[t.i - 1];
    return !(prev && endOnly(prev) && !(moving && moving.has(prev.id)));
  }

  // ---------- előnézet húzás közben: a létrán belül, az elem leendő helyén ----------
  // A hálózat képe már a beszúrt elemmel látszik. Az eredeti rajz a helyén marad (átlátszóan), a célpontokat továbbra is
  // az adja, így az előnézet miatt elcsúszó elemek nem ugráltatják a célt. A mutató mellett csak felirat van.
  let prev = null, ghostNet = null;
  function showPreview(label) {
    hidePreview(); wireHover(null);
    prev = { box: h('div', { class: 'drag-prev' }, h('div', { class: 'drag-ghost' })), label };
    prev.box.style.left = '-999px';
    document.body.append(prev.box);
  }
  function clearGhost() {
    if (!ghostNet) return;
    ghostNet.svg.remove(); ghostNet.body.classList.remove('previewing'); ghostNet.body.style.minHeight = '';
    ghostNet = null;
  }
  // place(root, t): a beszúrás / áthelyezés a hálózat másolatán; az új elemek azonosítóit adja vissza (hamis: nincs előnézet)
  function showGhost(t, mode, place) {
    const key = t && t.node && !t.newnet ? t.ni + '~' + t.node.getAttribute('data-sv') + '~' + mode : '';
    if ((ghostNet ? ghostNet.key : '') === key) return;
    clearGhost();
    const box = key && $(`#editor .network[data-net="${t.ni}"]`), old = box && box.querySelector('.net-svg.lad');
    if (!old) return;
    let svg, ids;
    try {
      const net = T.cloneTree(block().networks[t.ni]);
      ids = place(net.root, t);
      if (!ids) return;
      T.normalize(net.root);
      svg = R.renderNetwork(net, Object.assign(edCtx(), { monitor: null, sel: new Set(), errIds: null, picked: null }));
    } catch (e) { return; }
    for (const id of ids) svg.querySelectorAll(`.elem[data-id="${CSS.escape(id)}"],[data-bh$="|${CSS.escape(id)}"]`).forEach((x) => x.classList.add('ghost-el'));
    svg.classList.add('ghost-net');
    const body = box.querySelector('.net-body');
    Object.assign(svg.style, { left: (old.getBoundingClientRect().left - body.getBoundingClientRect().left + body.scrollLeft) + 'px', top: (old.getBoundingClientRect().top - body.getBoundingClientRect().top) + 'px' });
    body.classList.add('previewing'); body.append(svg);
    body.style.minHeight = (+svg.getAttribute('height') + 14) + 'px';
    ghostNet = { key, svg, body };
  }
  const allIds = (els) => { const o = []; T.walk({ t: 'S', items: els }, (x) => o.push(x.id)); return o; };
  function placeNew(root, t, el) {
    T.ensureIds(el);
    if (t.rail) T.addRung(root, [el]);
    else if (t.pin) attachPin(T.findNode(root, t.pin[0]), t.pin[1], el);
    else T.insertAt(seriesOf(root, t.s), t.i, el);
    return allIds([el]);
  }
  function movePreview(x, y, ok, label) {
    if (!prev) return;
    Object.assign(prev.box.style, { left: (x + 14) + 'px', top: (y + 12) + 'px' });
    prev.box.classList.toggle('no', !ok);
    const t = ok ? (label || prev.label) : 'Ide nem köthető';
    if (prev.box.lastChild.textContent !== t) prev.box.lastChild.textContent = t;
  }
  function hidePreview() { clearGhost(); if (prev) prev.box.remove(); prev = null; }

  // ---------- ágak húzása egérrel (TIA-szerű) ----------
  // • két pont (csomópont) között húzva: új párhuzamos ág; lefelé, üres helyre: nyitott leágazás
  // • bármely alsó ág elején / végén lévő fogantyút húzva: az az ág máshová köthető (a többi a helyén marad)
  // • a nyitott leágazás nyila: bekötés bármely pontra, ahová az áram balról jobbra eljuthat
  // • a doboz-bemenet logikájának fogantyúja: forrás a bal sín vagy a fő sor egy pontja
  let branchDrag = null, suppressClick = false;
  function svgPoint(svg, cx, cy) { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
  const dummyEl = () => T.ensureIds({ t: 'C', k: 'NO', op: '' });
  function onEditorMouseDown(e) {
    if (e.button !== 0 || S.toggleMode || !inCodeEditor() || e.target.closest('input,textarea,button')) return;
    if (e.target.closest('[data-addpin],[data-pgcfg],[data-repl]')) { e.preventDefault(); return; }
    if (activeRo()) { if (e.target.closest('.network .net-body') && !e.target.closest('[data-id]')) startLasso(e); return; }
    const bh = e.target.closest('[data-bh]');
    const sl = !bh && e.target.closest('[data-slot]');
    if (!bh && !sl) {
      const hit = e.target.closest('[data-id]');
      if (hit && e.target.closest('.network')) startElemDrag(e, hit);
      else if (e.target.closest('.network .net-body')) startLasso(e);
      return;
    }
    if (block().lang === 'FBD') return;
    const netBox = e.target.closest('.network');
    const svg = e.target.closest('svg');
    if (!netBox || !svg) return;
    const r = (bh || sl).getBoundingClientRect();
    const start = svgPoint(svg, r.left + r.width / 2, sl && sl.classList.contains('rail-slot') ? e.clientY : r.top + r.height / 2);
    branchDrag = { ni: +netBox.dataset.net, box: netBox, svg, start, x0: e.clientX, y0: e.clientY, moved: false, ghost: null,
      kind: bh ? bh.dataset.bh.split('|')[0] : 'new', a: bh ? bh.dataset.bh.split('|') : null, slot: sl ? sl.getAttribute('data-slot').split('|') : null };
    e.preventDefault();
    document.addEventListener('mousemove', onBranchMove);
    document.addEventListener('mouseup', onBranchUp);
  }
  // Az ágművelet végrehajtása a megadott fán (próbaként egy másolaton is); hamis, ha a cél nem köthető
  function branchOp(d, root, t, el) {
    if (d.kind === 'open') return T.closeOpenBranch(root, null, d.a[2], t.pin ? { pinOf: t.pin[0], pin: t.pin[1] } : { s: t.s, i: t.i });
    if (t.pin) return false;
    if (d.kind === 'par') return T.moveBranchEnd(root, d.a[1], d.a[2], t);
    if (d.kind === 'new') {
      const A = { s: d.slot[0], i: +d.slot[1] }, items = [el || dummyEl()];
      const res = T.linkPoints(root, A, t, items) || T.linkPoints(root, t, A, items);
      if (res) T.normalize(root);
      return !!res;
    }
    // doboz-bemenet logikájának forrása
    const box = T.findNode(root, d.a[1]), ps = box && box.pinNets && box.pinNets[d.a[2]];
    const src = ps ? T.tapPoint(root, d.a[1], t) : undefined;
    if (src === undefined) return false;
    if (src) ps.tap = src; else delete ps.tap;
    return true;
  }
  // A megengedett célpontok: minden pontot egy másolaton próbálunk ki; egy vezetékdarabon csak egy jel látszik
  function branchPred(d) {
    const root = block().networks[d.ni].root, nn = T.netNodes(root), seen = new Map();
    let now = null;
    if (d.kind === 'par') { const p = T.findParent(root, d.a[1]); if (p && p.branchOf) now = nn.at({ s: p.parentSeries.id, i: p.parIndex + (d.a[2] === 'R' ? 1 : 0) }); }
    return (t, r, sv) => {
      if (t.pin) return branchOp(d, T.cloneTree(root), t);
      const c = nn.at(t);
      if (c === now) return false;
      if (!seen.has(c)) seen.set(c, { ok: branchOp(d, T.cloneTree(root), t), rows: new Set() });
      const q = seen.get(c);
      if (!q.ok) return false;
      const y = t.rail ? 'rail' : Math.round(svBox(sv).top);
      if (q.rows.has(y)) return false;
      q.rows.add(y);
      return true;
    };
  }
  function branchStop() {
    document.removeEventListener('mousemove', onBranchMove);
    document.removeEventListener('mouseup', onBranchUp);
    const d = branchDrag;
    branchDrag = null;
    document.body.classList.remove('branching');
    clearPoints();
    if (d && d.ghost) d.ghost.remove();
    return d;
  }
  // pontból főleg lefelé húzva leágazás nyílik: ilyenkor az alsó sorok távoli pontjai nem kapják el
  const branchAim = (d, e) => (d.kind !== 'new' ? nearestPoint(d.box, e, 60, 14) : nearestPoint(d.box, e, 30, Math.abs(e.clientX - d.x0) > Math.abs(e.clientY - d.y0) ? 10 : -1));
  function onBranchMove(e) {
    const d = branchDrag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    if (!d.moved) {
      if (d.kind === 'open') { const b = T.findNode(block().networks[d.ni].root, d.a[2]); if (!b || !b.items.length) { branchStop(); emptyBranchToast(); return; } }
      d.moved = true; wireHover(null); document.body.classList.add('branching'); closeOpEditor(); markPoints(d.box, branchPred(d));
      d.ghost = document.createElementNS('http://www.w3.org/2000/svg', 'path'); d.ghost.setAttribute('class', 'branch-ghost'); d.svg.appendChild(d.ghost);
    }
    const t = branchAim(d, e);
    d.box.querySelectorAll('.sv.hot').forEach((x) => x.classList.remove('hot'));
    let p = svgPoint(d.svg, e.clientX, e.clientY);
    if (t) { t.node.classList.add('hot'); if (!t.rail) { const r = svBox(t.node); p = svgPoint(d.svg, r.left + r.width / 2, r.top + r.height / 2); } else p.x = 10; }
    d.ghost.classList.toggle('ok', !!t);
    // derékszögű „gumivezeték”: ág végénél előbb vízszintesen, új ágnál előbb függőlegesen
    const c = d.start, low = Math.max(c.y + 34, svgPoint(d.svg, e.clientX, e.clientY).y);
    d.ghost.setAttribute('d', d.kind === 'new' ? `M ${c.x} ${c.y} L ${c.x} ${t ? low : p.y} L ${p.x} ${t ? low : p.y}` + (t ? ` L ${p.x} ${p.y}` : '') : `M ${c.x} ${c.y} L ${p.x} ${c.y} L ${p.x} ${p.y}`);
  }
  function emptyBranchToast() { toast('Üres leágazás nem köthető be (rövidzár lenne) – előbb tegyél rá legalább egy elemet.', 'err'); }
  function onBranchUp(e) {
    const d0 = branchDrag, t = d0 && d0.moved ? branchAim(d0, e) : null;
    const d = branchStop();
    if (!d || !d.moved) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    if (!block().networks[d.ni]) return;
    if (!t) {
      const p = svgPoint(d.svg, e.clientX, e.clientY);
      // pontból lefelé, üres helyre húzva: nyitott leágazás
      if (d.kind === 'new') { if (p.y - d.start.y > 18) openBranchAtUI(d.ni, d.slot[0], +d.slot[1]); }
      else if (e.target.closest && e.target.closest('.network') === d.box) toast('Oda nem köthető – húzáskor a zölddel jelölt pontok közül válassz.', 'err');
      return;
    }
    runBranchOp(d, t);
  }
  function runBranchOp(d, t) {
    let ok = false, el = null;
    mutate(() => {
      if (d.kind === 'new') { const ser = seriesOf(block().networks[d.ni].root, d.slot[0]), i = Math.min(+d.slot[1], t.s === d.slot[0] ? t.i : Infinity); el = prepareNew(ser && ser.items[i] && ser.items[i].t !== 'P' && T.isOutput(ser.items[i]) ? { t: 'O', k: '=', op: '' } : { t: 'C', k: 'NO', op: '' }); }
      ok = branchOp(d, block().networks[d.ni].root, t, el);
    });
    if (!ok) { undo(); S.redo.pop(); toast('Ide nem köthető.', 'err'); return false; }
    S.selSlot = null;
    if (el) { S.sel = { net: d.ni, ids: [el.id] }; markSelection(); editFirst(d.ni, el); }
    else { refreshEditorLive(true); renderStatus(); }
    return true;
  }
  function editFirst(ni, el, text) {
    const k = firstEditKey(el);
    if (!k) return;
    const open = () => { const a = $(`#editor .network[data-net="${ni}"] [data-op="${CSS.escape(el.id + '|' + k)}"]`); if (a) { startOpEdit(ni, el.id + '|' + k, a); if (text && opEd) { opEd.input.value = text; opEd.input.dispatchEvent(new Event('input', { bubbles: true })); } } };
    // gépeléskor azonnal: a késleltetett megnyitás alatt érkező leütések elvesznének
    if (text) open(); else setTimeout(open, 30);
  }
  // Ág zárása billentyűvel / menüből: a kijelölt elem utáni pontra, különben a leágazás végéhez legközelebbi, fölötte lévő pontra
  function closeBranchCmd() {
    if (roStop()) return;
    if (!inCodeEditor() || block().lang === 'FBD') { toast('Leágazást LAD nézetben lehet bekötni.'); return; }
    const ni = targetNet(), root = block().networks[ni].root, box = $(`#editor .network[data-net="${ni}"]`);
    const open = T.netNodes(root).series.filter((x) => x.open);
    if (!open.length || !box) { toast('Ebben a hálózatban nincs nyitott leágazás.', 'err'); return; }
    const selId = S.sel.net === ni ? S.sel.ids[S.sel.ids.length - 1] : null, sid = S.selSlot && S.selSlot.net === ni ? S.selSlot.sid : null;
    const own = open.find((b) => b.id === sid || (selId && T.findNode(b, selId)));
    const br = own || open[open.length - 1];
    if (!br.items.length) { emptyBranchToast(); return; }
    const d = { kind: 'open', a: ['open', '', br.id], ni }, p = selId && !own && T.findParent(root, selId);
    const fits = (t) => branchOp(d, T.cloneTree(root), t);
    if (p && p.series) { const t = { s: p.series.id, i: p.index + 1 }; if (fits(t)) { runBranchOp(d, t); return; } }
    const bh = box.querySelector(`[data-bh="open|${CSS.escape(T.findParent(root, br.id).branchOf.id)}|${CSS.escape(br.id)}"]`).getBoundingClientRect();
    let best = null, bd = Infinity;
    box.querySelectorAll('[data-sv]').forEach((sv) => {
      const t = svTarget(sv.getAttribute('data-sv'), root);
      if (t.pin || t.rail) return;
      const r = svBox(sv), dx = Math.abs(r.left - bh.left), dy = bh.top - r.top, q = dx + dy / 2;
      if (dy > 8 && q < bd && fits(t)) { best = t; bd = q; }
    });
    if (best) runBranchOp(d, best); else toast('A leágazás nem köthető be: nincs fölötte olyan pont, ahová az áram balról jobbra eljuthatna.', 'err');
  }
  // Az ág végének lekötése: újra nyitott leágazás lesz, a nyilával máshová köthető
  function detachBranchUI(ni, brId) {
    let ok = false;
    mutate(() => { ok = T.detachBranchEnd(block().networks[ni].root, brId); });
    if (!ok) { undo(); S.redo.pop(); return; }
    toast('Az ág vége szabad: húzd a nyilat az új helyére (zöld pontok), vagy Shift+F9.', 'ok');
  }

  // Nyugalomban a létra vonalára mutatva az adott sor beszúrási pontjai jelennek meg; kattintással kijelölhetők
  function wireHover(list) { $$('#editor .sv.hov').forEach((x) => { if (!list || !list.includes(x)) x.classList.remove('hov'); }); if (list) list.forEach((x) => x.classList.add('hov')); }
  function onWireHover(e) {
    if (e.buttons || dragItem || branchDrag || elemDrag || lasso || !inCodeEditor() || block().lang === 'FBD' || S.toggleMode || activeRo()) return;
    const svg = e.target.closest && e.target.closest('.net-svg.lad');
    if (!svg) { wireHover(null); return; }
    const tol = 12 * S.zoom, row = [...svg.querySelectorAll('.sv:not(.sv-j):not(.sv-rail):not([data-sv^="pin|"])')].filter((x) => { const r = svBox(x); return Math.abs(r.top + r.height / 2 - e.clientY) <= tol; });
    wireHover(row.length ? row : null);
  }

  // ---------- kijelölés téglalappal (lasszó, mint a TIA-ban): üres helyről húzva ----------
  let lasso = null;
  function startLasso(e) {
    const netBox = e.target.closest('.network');
    lasso = { ni: +netBox.dataset.net, net: netBox, x0: e.clientX, y0: e.clientY, box: null, add: e.shiftKey || e.ctrlKey };
    document.addEventListener('mousemove', onLassoMove);
    document.addEventListener('mouseup', onLassoUp);
  }
  function lassoRect(e, d) { d = d || lasso; return { l: Math.min(d.x0, e.clientX), t: Math.min(d.y0, e.clientY), r: Math.max(d.x0, e.clientX), b: Math.max(d.y0, e.clientY) }; }
  function lassoHits(rc, d) {
    const ids = [];
    (d || lasso).net.querySelectorAll('.elem-bg').forEach((r) => {
      const b = r.getBoundingClientRect();
      // az elem közepe essen a téglalapba (mint a TIA-ban: nem elég súrolni)
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      if (cx >= rc.l && cx <= rc.r && cy >= rc.t && cy <= rc.b) ids.push(r.getAttribute('data-id'));
    });
    return ids;
  }
  function onLassoMove(e) {
    const d = lasso; if (!d) return;
    if (!d.box && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    if (!d.box) { closeOpEditor(); d.box = h('div', { class: 'lasso' }); document.body.append(d.box); }
    const rc = lassoRect(e);
    Object.assign(d.box.style, { left: rc.l + 'px', top: rc.t + 'px', width: (rc.r - rc.l) + 'px', height: (rc.b - rc.t) + 'px' });
    const hits = new Set(lassoHits(rc));
    d.net.querySelectorAll('.elem-bg').forEach((r) => r.classList.toggle('sel', hits.has(r.getAttribute('data-id')) || (d.add && S.sel.net === d.ni && S.sel.ids.includes(r.getAttribute('data-id')))));
  }
  function onLassoUp(e) {
    document.removeEventListener('mousemove', onLassoMove);
    document.removeEventListener('mouseup', onLassoUp);
    const d = lasso; lasso = null;
    if (!d || !d.box) return;
    d.box.remove();
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    const ids = lassoHits(lassoRect(e, d), d);
    const base = d.add && S.sel.net === d.ni ? S.sel.ids : [];
    S.sel = { net: d.ni, ids: Array.from(new Set(base.concat(ids))) };
    if (S.selSlot) { S.selSlot = null; refreshEditorLive(true); renderStatus(); }
    markSelection();
    if (ids.length) toast(`${S.sel.ids.length} elem kijelölve – húzással áthelyezheted (Ctrl: másolás), Ctrl+C/Del is működik.`, '', 3500);
  }

  // ---------- lerakott elemek húzása (TIA: áthelyezés; Ctrl-lal másolás) ----------
  let elemDrag = null;
  function startElemDrag(e, hit) {
    const netBox = hit.closest('.network');
    const ni = +netBox.dataset.net, id = hit.getAttribute('data-id');
    let ids = [id];
    if (S.sel.net === ni && S.sel.ids.length > 1 && S.sel.ids.includes(id)) {
      const cv = T.coverItems(block().networks[ni].root, S.sel.ids);
      if (cv) ids = cv.items.map((x) => x.id);
    }
    elemDrag = { ni, ids, box: netBox, copy: null, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
    document.addEventListener('mousemove', onElemMove);
    document.addEventListener('mouseup', onElemUp);
  }
  // Hová kerülne: { ni, s, i } pont, { pin }, { rail }, { newnet }, FBD-ben az elem is ({ ref }); null = ide nem köthető
  function dropTarget(e, catalog) {
    const at = document.elementFromPoint(e.clientX, e.clientY);
    if (!at || !at.closest('#editor')) return null;
    const nn = at.closest('.drop-new');
    if (nn) return { newnet: true, node: nn };
    const box = at.closest('.network');
    if (!box) return null;
    const ni = +box.dataset.net;
    if (block().lang !== 'FBD') return nearestPoint(box, e, 90, 24);
    const ps = at.closest('[data-pinslot]'), sl = at.closest('[data-slot]'), ref = at.closest('[data-id]:not(.gate)');
    if (ps) return { ni, pin: ps.getAttribute('data-pinslot').split('|'), node: ps };
    if (sl) { const [q, i] = sl.getAttribute('data-slot').split('|'); return { ni, s: q, i: +i, node: sl }; }
    return catalog ? { ni, ref: ref ? ref.getAttribute('data-id') : null } : null;
  }
  function hotTarget(t) {
    $$('.sv.hot,.slot.hot,.drop-new.hot').forEach((x) => x.classList.remove('hot'));
    if (t && t.node) t.node.classList.add('hot');
  }
  function markElemPoints(d, copy) {
    d.copy = copy;
    const els = d.ids.map((id) => T.findNode(block().networks[d.ni].root, id)).filter(Boolean), mov = new Set(d.ids);
    $$('#editor .network').forEach((box) => markPoints(box, (t, root) => elemsFit(root, els, t, !copy && +box.dataset.net === d.ni ? mov : null)));
  }
  function onElemMove(e) {
    const d = elemDrag; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    if (!d.moved) {
      d.moved = true; closeOpEditor(); document.body.classList.add('dragging');
      showPreview('');
      d.box.querySelectorAll('.elem').forEach((x) => x.classList.toggle('moving', d.ids.includes(x.getAttribute('data-id'))));
    }
    if (d.copy !== e.ctrlKey) markElemPoints(d, e.ctrlKey);
    const t = dropTarget(e); hotTarget(t);
    showGhost(t, e.ctrlKey ? 'copy' : 'move', (root, q) => {
      const r = placeMove(q.ni === d.ni ? root : T.cloneTree(block().networks[d.ni].root), root, q, d.ids, e.ctrlKey);
      return r.res && allIds(r.res);
    });
    const n = d.ids.length > 1 ? ` (${d.ids.length} elem)` : '';
    movePreview(e.clientX, e.clientY, !!t, (e.ctrlKey ? 'Másolás' : 'Áthelyezés') + n + (t && t.rail && block().networks[t.ni].root.items.length ? ' – új áramút a sínről' : t && t.newnet ? ' – új hálózatba' : ''));
  }
  function elemStop() {
    document.removeEventListener('mousemove', onElemMove);
    document.removeEventListener('mouseup', onElemUp);
    const d = elemDrag; elemDrag = null;
    document.body.classList.remove('dragging');
    clearPoints(); hidePreview();
    $$('#editor .elem.moving').forEach((x) => x.classList.remove('moving'));
    return d;
  }
  // Esc húzás közben: semmi sem változik
  function cancelDrag() {
    const d = branchDrag ? branchStop() : elemDrag ? elemStop() : null;
    if (d && d.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 300); }
    return !!d;
  }
  // Áthelyezés / másolás a megadott fákon (az előnézet egy másolaton hívja): { res } vagy { err }
  function placeMove(src, dst, t, ids, copy) {
    let { s, i } = t;
    // a bal sínre ejtve: új áramút (nyitott végű ág) a meglévők alatt
    if (t.rail && dst.items.length) { s = T.openBranchAt(dst, dst.id, 0).br.id; i = 0; }
    if (s) {
      const res = T.moveItems(src, ids, dst, s, i, copy);
      return res ? { res } : { err: ids.length > 1 ? 'Együtt csak egy soron belüli, egymás melletti elemek húzhatók (önmagába sem).' : 'Ide nem húzható (önmagába nem lehet).' };
    }
    // doboz Bool bemenetére: egyetlen érintkező / összehasonlító
    const el0 = T.findNode(src, ids[0]), box = T.findNode(dst, t.pin[0]);
    if (ids.length !== 1 || !el0 || !T.isLogicLeaf(el0) || !box) return { err: 'Doboz bemenetére csak egy érintkező vagy összehasonlító húzható.' };
    let el = el0;
    if (copy) el = T.reIdTree(T.cloneTree(el0)); else { const pp = T.findParent(src, el0.id); if (pp && pp.series) pp.series.items.splice(pp.index, 1); }
    attachPin(box, t.pin[1], el);
    T.normalize(src); if (dst !== src) T.normalize(dst);
    return { res: [el] };
  }
  function onElemUp(e) {
    const t = elemDrag && elemDrag.moved ? dropTarget(e) : null;
    const d = elemStop();
    if (!d || !d.moved) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    if (!t) return;
    const copy = e.ctrlKey;
    let r = null;
    mutate(() => {
      if (t.newnet) { block().networks.push(T.newNetwork([])); t.ni = block().networks.length - 1; t.s = block().networks[t.ni].root.id; t.i = 0; }
      r = placeMove(block().networks[d.ni].root, block().networks[t.ni].root, t, d.ids, copy);
      if (r.res && copy) r.res.forEach((x) => T.walk({ t: 'S', items: [x] }, (q) => { if (hasOwnInst(q)) q.inst = ''; prepareNew(q); }));
    });
    const { res, err } = r;
    if (err) { undo(); S.redo.pop(); toast(err, 'err'); return; }
    S.selSlot = null;
    S.sel = { net: t.ni, ids: res.map((x) => x.id) };
    markSelection();
  }

  // ---------- húzd és ejtsd ----------
  let dragItem = null;
  function catalogItemFromKey(k) {
    if (k.startsWith('blk:')) {
      const b = blockById(k.slice(4));
      return b ? { ready: true, call: b, name: b.name } : null;
    }
    if (k.startsWith('lib:')) {
      const [, id, nm] = k.split(':'), c = tddCatalog().find((x) => x.tdd.id === id), def = c && (c.tdd.blocks || []).find((x) => x.name === nm);
      return def ? { ready: true, lib: { tdd: c.tdd, def }, name: nm } : null;
    }
    const [c, i] = k.split(':').map(Number);
    return T.CATALOG[c] && T.CATALOG[c].items[i];
  }
  // „Általános” elemek: nem utasítások, hanem szerkesztőműveletek (kattintásra és – ahol van értelme – húzva is)
  const GENERAL = [['newnet', 'Új hálózat', 'Új, üres hálózat a kijelölt után'], ['emptybox', '??', 'Üres doboz: lerakáskor választod ki az utasítást (F8)'],
    ['openbranch', 'Ág nyitása', 'Nyitott leágazás egy pontból vagy a bal sínről (Shift+F8)'], ['closebranch', 'Ág zárása', 'A nyitott leágazás bekötése a legközelebbi megengedett pontra (Shift+F9)']];
  // a húzott katalóguselem, amelyből a megengedett pontok és az előnézet készül
  function dragSample(key) {
    if (key === 'openbranch') return { label: 'Ág nyitása' };
    if (key === 'newnet') return { label: 'Új hálózat' };
    if (key === 'emptybox') return { label: 'Üres doboz', el: { t: 'B', k: 'CALL', block: '??', pins: {} }, hide: true };
    const it = catalogItemFromKey(key);
    if (!it) return null;
    if (it.mk) return { label: it.name, el: it.mk() };
    return { label: it.name, el: { t: 'B', k: 'CALL', block: it.name, pins: {} }, hide: !!it.lib };
  }
  let dragOp = null, noImg = null, dragNew = null;
  function startDrag(e, key) {
    dragItem = key;
    e.dataTransfer.setData('text/plain', 'tplc:' + key);
    e.dataTransfer.effectAllowed = 'copy';
    document.body.classList.add('dragging');
    if (!inCodeEditor() || activeRo()) return;
    closeOpEditor();
    // a böngésző saját húzási képe helyett az előnézet a létrán belül látszik
    if (!noImg) { noImg = document.createElement('canvas'); noImg.width = noImg.height = 1; }
    if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(noImg, 0, 0);
    const q = dragSample(key) || { label: '' };
    showPreview(q.label);
    dragNew = q.el || null;
    $$('#editor .network').forEach((box) => markPoints(box, key === 'newnet' ? () => false : key === 'openbranch'
      ? (t, root) => !t.pin && !inPinLogic(root, t.s) && !!T.openBranchAt(T.cloneTree(root), t.s, t.i)
      : (t, root) => !!q.el && elemsFit(root, [q.el], t, null)));
  }
  function endDrag() { dragItem = null; dragOp = null; document.body.classList.remove('dragging'); clearPoints(); hidePreview(); $$('#editor .opnd.hot').forEach((x) => x.classList.remove('hot')); }
  // az előnézet az egész ablakban követi a mutatót
  function onDocDragOver(e) { if (dragItem && prev && !(e.target.closest && e.target.closest('#editor'))) { hotTarget(null); clearGhost(); movePreview(e.clientX, e.clientY, true); } }
  function onEditorDragOver(e) {
    if (dragOp) {
      const o = opDropAt(e);
      $$('#editor .opnd.hot').forEach((x) => { if (x !== o) x.classList.remove('hot'); });
      if (o) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; o.classList.add('hot'); }
      return;
    }
    if (!dragItem) return;
    e.preventDefault();
    const t = inCodeEditor() ? dropTarget(e, true) : null;
    hotTarget(t);
    showGhost(t, 'new', (root, q) => {
      if (dragItem === 'openbranch') { const r = T.openBranchAt(root, q.s, q.i); return r && [r.br.id]; }
      return dragNew && placeNew(root, q, T.cloneTree(dragNew));
    });
    e.dataTransfer.dropEffect = t || activeRo() ? 'copy' : 'none';
    movePreview(e.clientX, e.clientY, !!t, t && t.rail && block().networks[t.ni].root.items.length && dragItem !== 'openbranch' ? prev && prev.label + ' – új áramút a sínről' : '');
  }
  function onEditorDrop(e) {
    if (dragOp) { const o = opDropAt(e), text = dragOp; endDrag(); if (o) { e.preventDefault(); dropOperand(o, text); } return; }
    if (!dragItem) return;
    e.preventDefault();
    const key = dragItem, t = inCodeEditor() ? dropTarget(e, true) : null;
    endDrag();
    if (activeRo()) { roToast(); return; }
    if (!t) return;
    if (key === 'newnet') { if (t.newnet) addNetworkEnd(); else { S.sel = { net: t.ni, ids: [] }; addNetwork(); } return; }
    if (key === 'openbranch') {
      if (t.newnet || !t.s) { toast('A leágazást egy pontra húzd: két elem közé vagy a bal sínre.'); return; }
      openBranchAtUI(t.ni, t.s, t.i);
      return;
    }
    const it = key === 'emptybox' ? null : catalogItemFromKey(key);
    if (key !== 'emptybox' && (!it || !it.ready || (!it.mk && !it.call && !it.lib))) return;
    if (t.newnet) {
      if (it && it.call && it.call.id === block().id) { toast('Egy blokk nem hívhatja önmagát.', 'err'); return; }
      mutate(() => { block().networks.push(T.newNetwork([])); }, { render: !it });
      t.ni = block().networks.length - 1;
    }
    if (t.pin) { if (it && it.mk) insertPinLogic(t.ni, t.pin[0], t.pin[1], it.mk()); return; }
    const where = t.rail ? { rail: true } : t.s ? { slot: { seriesId: t.s, index: t.i } } : t.ref ? { ref: t.ref } : {};
    if (!it) boxPicker(t.ni, where);
    else if (it.lib) insertLibCall(t.ni, it.lib, where);
    else if (it.call) insertCall(t.ni, it.call, where);
    else insertElement(t.ni, it.mk(), where);
  }
  // Változó húzása a blokk-interfész sorának elejéről egy operandus helyére
  function startOpDrag(e, text) {
    dragOp = text;
    e.dataTransfer.setData('text/plain', text);
    e.dataTransfer.effectAllowed = 'copy';
  }
  function opDropAt(e) { const o = e.target.closest && e.target.closest('.network [data-op]'); return o && !activeRo() && !plainField(splitKey(o.dataset.op)[1]) && !/\|dt$/.test(o.dataset.op) ? o : null; }
  function dropOperand(o, text) {
    const ni = +o.closest('.network').dataset.net, [id, field] = splitKey(o.dataset.op);
    const el = T.findNode(block().networks[ni].root, id);
    if (!el) return;
    let adapted = null;
    mutate(() => { fieldSet(el, field, text); adapted = adaptBoxType(el, field, text); });
    if (adapted) toast(adapted, 'ok', 5000);
    S.sel = { net: ni, ids: [id] }; markSelection();
  }

  // ==================================================================
  // Változótábla
  // ==================================================================
  function tagErrors() {
    const m = new Map();
    if (S.compiled) S.compiled.errors.forEach((e) => { if (e.where === 'tag') m.set(e.index, e.msg); });
    return m;
  }
  // PLC-változók | Rendszerállandók fülek
  function tagTabs() {
    const n = T.hwConstsOf(S.sol, S.project).length, on = S.tagsTab === 'sys' ? 'sys' : 'tags';
    const b = (k, id, t) => h('button', { class: on === k ? 'on' : '', id, onclick: () => { S.tagsTab = k; renderEditor(); } }, t);
    return h('div', { class: 'seg', style: { marginRight: '10px' } }, b('tags', 'tab-tags', 'Változók'), b('sys', 'tab-sysc', `Rendszerállandók (${n})`));
  }
  // a rendszerállandókat a Studio adja: minden bekötött terepi eszköznek egy hardverazonosítója van (csak olvasható)
  function renderSysConsts(ed) {
    const list = T.hwConstsOf(S.sol, S.project);
    const io = (L, off, len) => (len ? `%${L}B${off}…%${L}B${off + len - 1} (${len} bájt)` : '–');
    ed.append(
      h('div', { class: 'edbar' }, tagTabs(), h('span', { class: 'hint' }, 'A hozzá kötött terepi eszközök hardverazonosítói. A funkcióblokkok LADDR bemenetére és a DPRD_DAT / DPWR_DAT utasításhoz valók; a nevük az eszköz nevét követi.')),
      h('div', { class: 'tblwrap' }, list.length ? sortT(h('table', { class: 'grid', id: 'sysc-tab' },
        h('thead', {}, h('tr', {}, ['Név', 'Adattípus', 'Érték', 'Eszköz', 'Bemenetek', 'Kimenetek'].map((t) => h('th', {}, t)))),
        h('tbody', {}, list.map((x) => h('tr', { 'data-hw': x.name },
          h('td', { class: 'mono' }, x.name), h('td', {}, 'HW_IO'), h('td', { class: 'mono' }, String(x.id)),
          h('td', {}, h('button', { class: 'linkbtn', onclick: () => { S.netSel = { kind: 'dev', id: x.dev }; openTab('net'); } }, `${x.devName} (${x.model})`)),
          h('td', { class: 'mono' }, io('I', x.iOff, x.iLen)), h('td', { class: 'mono' }, io('Q', x.qOff, x.qLen)))))), 'sysc')
        : h('p', { class: 'hint', style: { padding: '12px' } }, 'Ehhez a PLC-hez még nincs terepi eszköz kötve. Eszközt az „Eszközök és hálózatok” nézetben tudsz felvenni és bekötni.')));
  }
  function renderTagEditor(ed) {
    const errs = tagErrors();
    const types = Object.keys(T.TYPE_BY_NAME).filter((t) => t !== 'HW_IO');
    if (S.tagsTab === 'sys') { renderSysConsts(ed); return; }
    // a rendszer- és órajel-memória változói rejtve (az operandus-választóban látszanak), ha nem kérik a megjelenítésüket
    const sysN = S.project.tags.filter((t) => T.isSysTag(S.project, t)).length;
    const hideSys = !S.showSysTags;
    const rows = S.project.tags.map((t, i) => (hideSys && T.isSysTag(S.project, t)) ? null : h('tr', { class: errs.has(i) ? 'bad' : '', title: errs.get(i) || '', 'data-row': i, 'data-gk': 'tags', 'data-gi': i },
      h('td', { class: 'num' }, i + 1),
      h('td', {}, h('input', { value: t.name, 'data-c': 'name', onchange: (e) => tagSet(i, 'name', e.target.value.trim()) })),
      h('td', {}, h('select', { 'data-c': 'type', onchange: (e) => tagSet(i, 'type', e.target.value) }, types.map((x) => h('option', { value: x, selected: x === t.type }, x)))),
      h('td', { class: 'addr-td' }, h('div', { class: 'addr-wrap' }, h('input', { value: t.addr, 'data-c': 'addr', onchange: (e) => tagSet(i, 'addr', (T.parseAddress(e.target.value) || { text: e.target.value.trim() }).text) }),
        h('button', { class: 'g-dd', tabindex: '-1', title: 'Bemenet / kimenet / memória választása (Alt+Le)', html: triSvg(true), onmousedown: (e) => e.preventDefault(), onclick: (e) => tagAddrPicker(i, e.currentTarget) }))),
      h('td', { class: 'val', 'data-val': i }),
      h('td', {}, h('input', { value: t.comment || '', 'data-c': 'comment', onchange: (e) => tagSet(i, 'comment', e.target.value) })),
      h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => S.project.tags.splice(i, 1)) }, '✕'))));
    const newRow = h('tr', { class: 'new', 'data-gk': 'tags', 'data-gi': S.project.tags.length }, h('td', { class: 'num' }, '+'),
      h('td', { colspan: 6 }, h('input', { placeholder: '<Új változó – írd be a nevét>', 'data-c': 'name', onchange: (e) => {
        const name = e.target.value.trim();
        if (!name) return;
        mutate(() => S.project.tags.push({ name, type: 'Bool', addr: freeAddress(2, 'Bool'), comment: '' }));
        const r = $(`#editor tr[data-row="${S.project.tags.length - 1}"] input[data-c="addr"]`);
        if (r) r.focus();
      } })));
    const table = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Név'), h('th', {}, 'Adattípus'), h('th', {}, 'Cím'), h('th', {}, 'Megfigyelt érték'), h('th', {}, 'Megjegyzés'), h('th', {}))),
      h('tbody', {}, rows, newRow));
    sortT(table, 'tags');
    ed.append(
      h('div', { class: 'edbar' }, tagTabs(), h('b', { style: { color: 'var(--heading)', marginRight: '12px' } }, 'PLC-változók – Alapértelmezett változótábla'),
        h('span', { class: 'hint' }, 'Bool: %I0.0 / %Q0.0 / %M0.0 · Byte: %MB · Int/Word: %MW · DInt/Real/Time: %MD (big-endian, mint az S7-ben)'),
        h('div', { class: 'grow' }), G.toolbar('tags')),
      sysN ? h('div', { class: 'sys-note hint' }, `${sysN} rendszerváltozó (rendszer- és órajel-memória: FirstScan, Clock_1Hz …) ${hideSys ? 'rejtve – a programban a változóválasztóban érhetők el.' : 'látható.'} `,
        h('button', { class: 'linkbtn', id: 'sys-toggle', onclick: () => { S.showSysTags = !S.showSysTags; renderEditor(); } }, hideSys ? 'Megjelenítés' : 'Elrejtés')) : '',
      h('div', { class: 'tblwrap' }, table));
    G.attach(table, tagGridSpec());
    updateValueCells();
  }
  // a PLC-változók táblájának leírója a táblázat-modulhoz (vargrid.js)
  function tagGridSpec() {
    return {
      key: 'tags', list: () => S.project.tags, tsv: ['name', 'type', 'addr', 'comment'], fillCol: 'name',
      skip: (t) => !S.showSysTags && T.isSysTag(S.project, t),   // rejtett rendszerváltozó: nem másolódik, nem törlődik
      make: () => ({ name: 'Valtozo_1', type: 'Bool', addr: freeAddress(2, 'Bool'), comment: '' }),
      usedNames: () => new Set(S.project.tags.map((t) => String(t.name || '').toLowerCase())),
      fromObj: (o) => {
        const type = T.TYPE_BY_NAME[o.type] !== undefined ? o.type : 'Bool';
        const a = String(o.addr || '').trim();
        return { name: String(o.name || '').trim(), type, addr: a ? (T.parseAddress(a) || { text: a }).text : freeAddress(2, type), comment: o.comment || '' };
      },
      // a cím is lép: Bool bitenként (%I0.7 → %I1.0), a többi a mérete szerint (%MW10 → %MW12)
      fillExtra: (r, src, k) => {
        const a = T.parseAddress(src.addr);
        if (!a || a.area === undefined || a.area > 2) return;
        const L = 'IQM'[a.area];
        if (!a.width) { const b = a.offset * 8 + a.bit + k; r.addr = (b >> 3) < T.AREA_SIZE[a.area] ? `%${L}${b >> 3}.${b & 7}` : ''; }
        else { const off = a.offset + a.width * k; r.addr = off + a.width <= T.AREA_SIZE[a.area] ? `%${L}${{ 1: 'B', 2: 'W', 4: 'D' }[a.width]}${off}` : ''; }
      },
    };
  }
  // Cím választása: bemenet / kimenet / memória, bájt és bit, a PLC lábai (TIA: a cím cellájának lenyíló ablaka)
  function tagAddrPicker(i, anchor) {
    const t = S.project.tags[i];
    if (!t) return;
    const modName = (id) => { const k = S.project.device.modules.findIndex((m) => m.id === id); return `${k + 1}. hely`; };
    const pinLabel = (p) => (p.mod ? `${modName(p.mod)}, ${p.ch}. csatorna` : p.kind === 'AIX' ? `ADS1115 0x${(p.ads || 0x48).toString(16)} cs. ${p.ch}` : T.isMcp(p) ? `MCP23017 0x${(+p.mcp).toString(16)} ${T.mcpChName(+p.ch)}` : `GPIO${p.gpio}`) + ` · ${p.kind}`;
    const pins = S.project.device.pins.filter((p) => p.addr && T.parseAddress(p.addr)).map((p) => ({ addr: T.parseAddress(p.addr).text, label: pinLabel(p) }));
    const usedBy = (txt) => {
      const a = T.parseAddress(txt);
      if (!a) return '';
      const lo = a.offset * 8 + (a.width ? 0 : a.bit), hi = a.width ? (a.offset + a.width) * 8 - 1 : lo;
      const o = S.project.tags.find((x, k) => {
        if (k === i) return false;
        const b = T.parseAddress(x.addr);
        if (!b || b.area !== a.area) return false;
        const blo = b.offset * 8 + (b.width ? 0 : b.bit), bhi = b.width ? (b.offset + b.width) * 8 - 1 : blo;
        return blo <= hi && lo <= bhi;
      });
      return o ? o.name : '';
    };
    G.addrPicker(anchor, { addr: t.addr, type: t.type, pins, usedBy, free: (area, type) => freeAddress(area, type),
      onSet: (txt) => { tagSet(i, 'addr', txt); const c = $(`#editor tr[data-row="${i}"] input[data-c="addr"]`); if (c) c.value = txt; },
      onClose: () => { const c = $(`#editor tr[data-row="${i}"] input[data-c="addr"]`); if (c) G.focus(c); } });
  }
  function tagSet(i, f, v) {
    const old = S.project.tags[i][f];
    if (old === v) return;
    S.undo.push(snapUndo()); S.redo = [];
    S.project.tags[i][f] = v;
    // átnevezéskor a program hivatkozásait is frissítjük (mint a TIA)
    if (f === 'name' && old) {
      const from = '"' + old + '"', to = '"' + v + '"';
      replaceOperands((x) => (x === from ? to : x));
    }
    afterChange({ render: false });
    const errs = tagErrors();
    $$('#editor tr[data-row]').forEach((tr) => { const r = +tr.dataset.row; tr.classList.toggle('bad', errs.has(r)); tr.title = errs.get(r) || ''; });
  }
  function updateValueCells() {
    const ab = activeBlock();
    if (ab && S.compiled && S.compiled.dbs) {
      const mem = S.monitor && S.snap ? S.snap.mem : null;
      if (ab.type === 'DB') {
        const info = S.compiled.dbs.get(ab.name.toLowerCase());
        $$('#editor td[data-dbv]').forEach((td) => {
          const v = info && info.vars.get(td.dataset.dbv.toLowerCase());
          if (v && v.st) { setValCell(td, ''); return; }
          if (mem && v && v.arr && td.dataset.ai !== undefined) { setValCell(td, elemValueText(mem, 6, v.abs, v.bit, v.type, v.arr, +td.dataset.ai)); return; }
          if (mem && v && v.arr) { setValCell(td, arrayValueText(mem, 6, v.abs, v.bit, v.type, v.arr)); return; }
          setValCell(td, mem && v ? T.formatValue(T.readOperandValue(mem, { kind: 'mem', area: 6, offset: v.abs, bit: v.bit, type: v.type }), v.type) : '');
        });
        return;
      }
      const base = ab.type === 'FB' ? monDiBase(ab) : null;
      const ifc = S.compiled.ifaces[ab.id];
      $$('#editor td[data-ifv]').forEach((td) => {
        const loc = ifc && td.dataset.ifv && ifc.locals.get(td.dataset.ifv.toLowerCase());
        if (loc && loc.st) { setValCell(td, ''); return; }
        if (mem && loc && loc.arr && base !== null && td.dataset.ai !== undefined) { setValCell(td, elemValueText(mem, loc.area, loc.offset, loc.bit, loc.type, loc.arr, +td.dataset.ai, base)); return; }
        if (mem && loc && loc.arr && base !== null) { setValCell(td, arrayValueText(mem, loc.area, loc.offset, loc.bit, loc.type, loc.arr, base)); return; }
        setValCell(td, mem && loc && base !== null ? T.formatValue(T.readOperandValue(mem, { kind: 'mem', area: loc.area, offset: loc.offset, bit: loc.bit, type: loc.type }, base), loc.type) : '');
      });
    }
    const syms = symCtxFor(null);
    if (S.active === 'tags') {
      $$('#editor td[data-val]').forEach((td) => {
        const t = S.project.tags[+td.dataset.val];
        if (!t || !S.monitor || !S.snap) { td.textContent = ''; return; }
        const o = T.parseOperand('"' + t.name + '"', syms);
        td.textContent = o.error ? '' : T.formatValue(T.readOperandValue(S.snap.mem, o), o.type);
      });
    } else if (S.active && S.active.startsWith('watch:')) {
      const w = S.project.watch[+S.active.slice(6)];
      if (!w) return;
      $$('#editor td[data-wval]').forEach((td) => {
        const r = w.rows[+td.dataset.wval];
        if (!r || !S.monitor || !S.snap) { td.textContent = ''; return; }
        const o = T.parseOperand(r.op, syms);
        td.textContent = o.error ? '' : o.kind === 'const' ? '' : T.formatValue(T.readOperandValue(S.snap.mem, o), o.type, r.fmt === 'DEC' ? '' : r.fmt);
      });
    }
  }

  // ==================================================================
  // Eszközkonfiguráció
  // ==================================================================
  function renderDeviceEditor(ed) {
    const d = S.project.device;
    const prof = T.PROFILES[d.profile] || T.PROFILES['esp32c6-supermini'];
    const errs = new Map();
    if (S.compiled) S.compiled.errors.concat(S.compiled.warnings).forEach((e) => { if (e.where === 'device') errs.set(e.index, (errs.get(e.index) ? errs.get(e.index) + ' ' : '') + e.msg); });
    const kinds = { DI: 'Digitális bemenet (DI)', DO: 'Digitális kimenet (DO)', AI: 'Analóg bemenet (AI)', STATUS: 'Állapotjelző RGB LED', PFAIL: 'Tápkimaradás-érzékelő', AIX: 'Analóg be – ADS1115, 0–10 V' };
    const hasAix = d.pins.some((p) => p.kind === 'AIX');
    const i2c = T.i2cPinsOf(d), raw = T.isRaw(d), bus = T.busPinsOf(d, T.rtuUsed(S.sol, S.project));
    const aixOpts = (p) => { const out = []; for (let ad = 0x48; ad <= 0x4B; ad++) for (let ch = 0; ch < 4; ch++) out.push(h('option', { value: ad * 4 + ch, selected: (p.ads === undefined ? 0x48 : +p.ads) === ad && (p.ch | 0) === ch }, `ADS1115 0x${ad.toString(16)} – A${ch}`)); return out; };
    const setAix = (i, v) => { S.undo.push(snapUndo()); S.redo = []; d.pins[i].ads = v >> 2; d.pins[i].ch = v & 3; afterChange({ render: false }); renderEditor(); };
    const calCell = (p, i) => h('span', { class: 'cal', title: 'Kalibráció: mért = nyers × erősítés + nullpont. Két pont (0 V és 10 V) alapján állítsd be: ha 10 V-on 27648 helyett kevesebbet mutat, növeld az erősítést.' },
      h('input', { class: 'cal-g', value: String(p.gain === undefined ? 100 : p.gain).replace('.', ','), onchange: (e) => setPin(i, 'gain', parseFloat(e.target.value.replace(',', '.')) || 100) }), '% ',
      h('input', { class: 'cal-o', value: String(p.offsetMv | 0), onchange: (e) => setPin(i, 'offsetMv', Math.round(+e.target.value.replace(',', '.')) || 0) }), 'mV');
    const isIn = (p) => p.kind === 'DI' || p.kind === 'PFAIL', noHw = (p) => T.isMcp(p);   // I/O-bővítő csatornája: nincs szűrés és megszakítás
    const filterSel = (p, i) => h('select', { class: 'filt', title: 'Bemeneti szűrés (pergésmentesítés): az új jelszint csak ennyi ideig tartó stabil állapot után érvényes. S7-1200 alapérték: 6,4 ms.', onchange: (e) => setPin(i, 'filter', +e.target.value) },
      T.INPUT_FILTERS.map((v) => h('option', { value: v, selected: T.INPUT_FILTERS[T.filterIndex(p.filter)] === v }, v ? String(v).replace('.', ',') + ' ms' : 'nincs')));
    const gpioOpts = (cur) => {
      const all = new Set(prof.gpios.concat([+cur]));
      return Array.from(all).sort((a, b) => a - b).map((g) => {
        const tags = [];
        if (prof.reserved[g]) tags.push('foglalt: ' + prof.reserved[g]);
        if (prof.adc.indexOf(g) >= 0) tags.push('ADC');
        if (prof.strapping.indexOf(g) >= 0) tags.push('indító láb');
        if (prof.notes && prof.notes[g]) tags.push(prof.notes[g]);
        if (prof.bootNoise && prof.bootNoise[g]) tags.push('indításkor jelet ad');
        if (prof.inputOnly && prof.inputOnly.indexOf(g) >= 0) tags.push('csak bemenet');
        return h('option', { value: g, selected: +cur === g }, 'GPIO' + g + (tags.length ? '  (' + tags.join(', ') + ')' : ''));
      });
    };
    const setPin = (i, f, v) => {
      S.undo.push(snapUndo()); S.redo = [];
      d.pins[i][f] = v;
      afterChange({ render: false });
      renderEditor();
    };
    // hardveres megszakítás (az iparban a DI csatorna „felfutó / lefutó él észlelése” + hozzárendelt OB)
    const hwObs = S.project.blocks.filter((b) => T.obKindOf(b) === 'hw').sort((a, b) => a.number - b.number);
    const hwSel = (p, i, key, label) => h('select', { class: 'hw-sel', 'data-hw': key, title: label + ' észlelése: ennél az élnél a hozzárendelt hardveres megszakítás-OB fut (a ciklustól függetlenül)',
      onchange: (e) => {
        const v = e.target.value;
        if (v === 'new') {
          let n = 40; while (n <= 47 && S.project.blocks.some((x) => x.type === 'OB' && x.number === n)) n++;
          if (n > 47) { toast('Nincs szabad hardveres megszakítás-OB szám (OB40–47).', 'err'); renderEditor(); return; }
          mutate(() => { S.project.blocks.push({ id: T.newId(), name: uniqueBlockName('Hardveres_megszakítás'), type: 'OB', number: n, lang: 'LAD', networks: [T.newNetwork([])], iface: {} }); d.pins[i][key] = n; T.normalizeProject(S.project); });
          return;
        }
        setPin(i, key, v === '' ? undefined : +v);
      } },
      h('option', { value: '', selected: p[key] === undefined || p[key] === null || p[key] === '' }, label[0] + ' –'),
      ...hwObs.map((b) => h('option', { value: b.number, selected: +p[key] === b.number }, `${label[0]} ${b.name} [OB${b.number}]`)),
      p[key] !== undefined && p[key] !== null && p[key] !== '' && !hwObs.some((b) => b.number === +p[key]) ? h('option', { value: p[key], selected: true }, `${label[0]} OB${p[key]} (nincs ilyen)`) : null,
      h('option', { value: 'new' }, '+ új hardveres OB…'));
    const hwCell = (p, i) => p.kind === 'DI' && !noHw(p) ? h('span', { class: 'hw-cell' }, hwSel(p, i, 'hwRise', '↑ Felfutó él'), hwSel(p, i, 'hwFall', '↓ Lefutó él')) : null;
    const virt = !!prof.virtual;
    const rows = virt ? [] : d.pins.map((p, i) => h('tr', { class: errs.has(i) ? 'bad' : '', title: errs.get(i) || '' },
      h('td', { class: 'num' }, i + 1),
      h('td', {}, p.kind === 'STATUS' || p.kind === 'PFAIL' ? h('span', { class: 'hint', style: { padding: '0 6px' } }, '–') : h('input', { value: p.addr, onchange: (e) => setPin(i, 'addr', (T.parseAddress(e.target.value) || { text: e.target.value.trim() }).text) })),
      h('td', {}, h('select', { onchange: (e) => setPin(i, 'kind', e.target.value) }, Object.keys(kinds).filter((k) => !T.isMcp(p) || k === 'DI' || k === 'DO').map((k) => h('option', { value: k, selected: k === p.kind }, kinds[k])))),
      h('td', {}, p.kind === 'AIX' ? h('select', { class: 'aix-sel', onchange: (e) => setAix(i, +e.target.value) }, aixOpts(p)) : T.isMcp(p) ? h('span', { class: 'mcp-ch', title: 'Az I/O-bővítő csatornája' }, `0x${(+p.mcp).toString(16)} – ${T.mcpChName(+p.ch)}`) : h('select', { onchange: (e) => setPin(i, 'gpio', +e.target.value) }, gpioOpts(p.gpio))),
      h('td', { class: 'chk' }, p.kind === 'AIX' ? null : h('input', { type: 'checkbox', checked: !!p.invert, title: 'Negált logika', onchange: (e) => setPin(i, 'invert', e.target.checked) })),
      h('td', { class: 'chk' }, isIn(p) ? h('input', { type: 'checkbox', checked: !!p.pullup, title: 'Belső felhúzó ellenállás', onchange: (e) => setPin(i, 'pullup', e.target.checked) }) : null),
      h('td', {}, isIn(p) && !noHw(p) ? filterSel(p, i) : p.kind === 'AIX' ? calCell(p, i) : null),
      h('td', {}, hwCell(p, i)),
      h('td', {}, h('input', { value: p.comment || '', onchange: (e) => { S.undo.push(snapUndo()); d.pins[i].comment = e.target.value; afterChange({ render: false }); } })),
      h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => d.pins.splice(i, 1)) }, '✕'))));
    const byGpio = new Map(d.pins.filter((p) => p.kind !== 'AIX' && !T.isMcp(p)).map((p) => [+p.gpio, p]));
    for (const [g, t] of bus) byGpio.set(g, { kind: 'I2C', addr: t });
    const board = virt ? null : h('div', { class: 'board' }, h('h4', {}, prof.name + ' – kivezetések'),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' } }, prof.gpios.map((g) => {
        const p = byGpio.get(g);
        const col = !p ? 'rgba(127,140,155,.10)' : { DI: 'rgba(40,150,240,.20)', DO: 'rgba(245,160,30,.25)', AI: 'rgba(140,90,230,.22)', STATUS: 'rgba(30,180,90,.22)', PFAIL: 'rgba(220,60,60,.22)', I2C: 'rgba(140,90,230,.22)' }[p.kind];
        return h('div', { style: { background: col, borderRadius: '5px', padding: '4px 8px', fontSize: '12px', display: 'flex', justifyContent: 'space-between', border: '1px solid var(--line2)' } },
          h('b', {}, 'GPIO' + g), h('span', { style: { color: p ? 'var(--text)' : 'var(--muted)' } }, p ? (p.kind === 'STATUS' ? 'állapot LED' : p.kind === 'PFAIL' ? 'tápfigyelés' : p.addr) : (prof.strapping.indexOf(g) >= 0 ? 'indító láb' : 'szabad')));
      })),
      h('p', { class: 'hint' }, 'Kék: bemenet · narancs: kimenet · lila: analóg, busz, bővítő · zöld: állapotjelző · piros: tápkimaradás-érzékelő.' + (d.profile === 'esp32c6-supermini' ? ' A 21, 22, 23 a lap közepén lévő forrasztópont; a 12/13 az USB, nem használható.' : '')),
      h('p', { class: 'hint' }, 'A lapon lévő LED vagy gomb logikája lapgyártónként eltérhet; ha fordítva működik, kapcsold be a „Negált” jelölőt.'));
    ed.append(
      h('div', { class: 'edbar' }, h('b', { style: { color: 'var(--heading)' } }, 'Eszközkonfiguráció – ' + d.name)),
      h('div', { class: 'devwrap' + (virt ? ' one' : '') },
        h('div', {},
          h('div', { class: 'devform' },
            h('label', {}, 'PLC neve'), h('input', { value: d.name, onchange: (e) => { const n = e.target.value.trim(); if (!n || !DEV_NAME_RE.test(n) || deviceNameTaken(n, d)) { toast('Érvénytelen vagy foglalt név.', 'err'); renderEditor(); return; } mutate(() => { d.name = n; }); } }),
            h('label', { title: 'CPU-típus (mint a TIA hardverkatalógusában). A „C” változat (pl. Táltos C6C) RS485-ös ipari kommunikációval (Modbus RTU).' }, 'CPU típusa'), h('select', { id: 'cpu-sel', onchange: async (e) => {
              const k = e.target.value, c = T.catalogPlc(k);
              if (c.profile === d.profile) {
                // ugyanaz a lap: csak a típus változik (C6 ↔ C6C) – a C-változatnál felajánlja az RS485-lábak felszabadítását
                const free = c.comm ? await rs485PinsFree({ device: Object.assign({}, d, { cpu: k }) }) : [];
                mutate(() => { d.cpu = k; if (!c.raw) T.dropRawExts(d); if (free.length) d.pins = d.pins.filter((p) => free.indexOf(p) < 0); if (c.comm && !d.modbus) d.modbus = T.modbusDefaults(d.profile); });
                return;
              }
              const toSim = T.PROFILES[c.profile].virtual;
              const ok = await confirmBox('CPU típusának váltása', toSim ? `${c.name}: szimulált PLC, valódi lapra nem tölthető le. A program címei maradnak, a lábkiosztás helyére bővíthető modulsor kerül. Folytatod?`
                : `Másik lapra váltasz (${c.name}): a ${virt ? 'modulsor megszűnik, és ' : ''}lábkiosztás az új lap alapértelmezésére áll vissza. Folytatod?`, 'Váltás');
              if (!ok) { renderEditor(); return; }
              mutate(() => T.setCpu(S.project, k, ioAddrsOf(S.project)));
            } }, cpuCatalog().map((c) => h('option', { value: c.key, selected: c.key === T.cpuOf(d), disabled: !!c.planned && c.key !== T.cpuOf(d) }, c.name + (c.status ? ' – ' + c.status : '')))),
            h('label', { title: '0 = szabadon futó ciklus: amint egy ciklus kész, indul a következő (S7-1200 alapértelmezés). 1–100 ms: rögzített minimális ciklusidő.' }, 'Min. ciklusidő (ms, 0 = szabadon futó)'),
            h('input', { type: 'number', min: 0, max: 100, value: d.minCycleMs | 0, onchange: (e) => mutate(() => { d.minCycleMs = Math.max(0, Math.min(100, Math.round(+e.target.value) || 0)); }) }),
            h('label', { title: 'Ciklusidő-felügyelet: ha egy ciklus ennél tovább tart, a CPU HIBA állapotba lép és a kimenetek kikapcsolnak (S7-1200 alapérték: 150 ms).' }, 'Max. ciklusidő (ms, felügyelet)'),
            h('input', { type: 'number', min: 1, max: 6000, value: d.maxCycleMs || 150, onchange: (e) => mutate(() => { d.maxCycleMs = Math.max(1, Math.min(6000, Math.round(+e.target.value) || 150)); }) }),
            T.singleCore(d) ? h('label', { for: 'comm-load', title: 'A processzoridőnek ekkora része jut a hálózatnak (HMI, TáltosNet, online kapcsolat WiFin). Nagyobb értéknél gyorsabb a HMI, de ritkábban fut a program: a ciklus-ismétlődés = futásidő / (1 − terhelés), 20 %-nál 80 ms-ból 100 ms. Kikapcsolt hálózatnál nem lassít. A max. ciklusidőbe a hálózat ideje nem számít bele.' }, 'Kommunikációs terhelés (%)') : null,
            T.singleCore(d) ? h('input', { id: 'comm-load', type: 'number', min: T.COMM_LOAD.min, max: T.COMM_LOAD.max, value: T.commLoadOf(d), onchange: (e) => mutate(() => { d.commLoad = T.commLoadOf({ commLoad: +e.target.value }); }) }) : null,
            hasAix && !raw ? h('label', { title: 'Az ADS1115 analóg modul I2C-lábai' }, 'I2C SDA / SCL') : null,
            hasAix && !raw ? h('span', { class: 'i2c-pins' },
              h('select', { id: 'i2c-sda', onchange: (e) => mutate(() => { d.i2c = { sda: +e.target.value, scl: +i2c.scl }; }) }, prof.gpios.map((g) => h('option', { value: g, selected: g === +i2c.sda }, 'GPIO' + g))),
              h('select', { id: 'i2c-scl', onchange: (e) => mutate(() => { d.i2c = { sda: +i2c.sda, scl: +e.target.value }; }) }, prof.gpios.map((g) => h('option', { value: g, selected: g === +i2c.scl }, 'GPIO' + g)))) : null),
          T.pinsOutdated(d) ? h('div', { class: 'cat-warn', id: 'pins-outdated', style: { display: 'flex', gap: '10px', alignItems: 'center', margin: '8px 0' } },
            h('span', { style: { flex: 1 } }, 'A bemenetek még a régi sorrendben vannak (%I0.0 = GPIO14). A Táltos C6C nyákján fordított a sorrend: az első bemeneti kapocs (%I0.0) a GPIO17, az utolsó (%I0.6) a GPIO14.'),
            h('button', { class: 'btn pri', id: 'pins-fix', onclick: () => resetPins(prof) }, 'Átállás a nyák sorrendjére…')) : null,
          netIfSection(S.project),
          raw ? extSection(S.project, prof) : null,
          virt ? rackSection(d, hwCell) : sortT(h('table', { class: 'grid pin-t' },
            h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Cím'), h('th', {}, 'Típus'), h('th', {}, 'Láb'), h('th', {}, 'Negált'), h('th', {}, 'Felhúzó'), h('th', { title: 'Bemeneti szűrés (pergésmentesítés), ill. analóg kalibráció' }, 'Szűrés / kalibr.'), h('th', { title: 'Hardveres megszakítás: a bemenet élére a hozzárendelt OB (40–47) fut' }, 'Megszakítás'), h('th', {}, 'Megjegyzés'), h('th', {}))),
            h('tbody', {}, rows)), 'pins'),
          virt ? null : h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
            h('button', { class: 'btn', onclick: () => mutate(() => d.pins.push({ addr: nextPinAddr('DI'), kind: 'DI', gpio: freeGpio(prof), invert: true, pullup: true, comment: '' })) }, '+ Bemenet'),
            h('button', { class: 'btn', onclick: () => mutate(() => d.pins.push({ addr: nextPinAddr('DO'), kind: 'DO', gpio: freeGpio(prof), invert: false, pullup: false, comment: '' })) }, '+ Kimenet'),
            h('button', { class: 'btn', onclick: () => mutate(() => d.pins.push({ addr: nextPinAddr('AI'), kind: 'AI', gpio: prof.adc.find((g) => !d.pins.some((p) => +p.gpio === g)) || prof.adc[0], invert: false, pullup: false, comment: '' })) }, '+ Analóg bemenet'),
            raw ? null : h('button', { class: 'btn', id: 'add-aix', title: 'ADS1115 modul csatornája az I2C-n, 47k/10k osztóval 0–10 V', onclick: () => mutate(() => {
              const used = new Set(d.pins.filter((p) => p.kind === 'AIX').map((p) => (p.ads === undefined ? 0x48 : +p.ads) * 4 + (p.ch | 0)));
              let v = 0x48 * 4; while (used.has(v) && v < 0x4B * 4 + 3) v++;
              d.pins.push({ addr: nextPinAddr('AI'), kind: 'AIX', ads: v >> 2, ch: v & 3, gain: 100, offsetMv: 0, comment: '0–10 V' });
            }) }, '+ Analóg 0–10 V (ADS1115)'),
            h('button', { class: 'btn warn', onclick: () => resetPins(prof) }, 'Alapértelmezett kiosztás')),
          virt ? null : h('p', { class: 'hint' }, 'A DI bemenetek felhúzóval és negálással: a lábat GND-re kötve lesz 1 – így hardver nélkül, egy drótdarabbal is tesztelhetsz. Az analóg bemenet 0–3,3 V-ot 0–27648 közé skáláz (mint a Siemens analóg modulok).'),
          hasAix ? h('p', { class: 'hint' }, 'ADS1115 (0–10 V): a jel 47k–10k osztón át megy a modul A0…A3 bemenetére (a modul 3,3 V-ról jár, ADDR → GND = 0x48). 0 V = 0, 10 V = 27648, túlvezérlés 32511-ig; ha a modul nem válaszol vagy túlcsordul: 32767. Kb. 6 ms csatornánként, a ciklustól függetlenül.') : null,
          sysClockSection(d),
          clockSection(d),
          retainSection(d),
          modbusSection(d, prof),
          commSection(d)),
        board));
  }
  // ---------- Bővítők a nyers lapokon (0.26.0) ----------
  // Ugyanazok a kis modulok, amelyek a Táltos PLC-kben is vannak; felvételkor az ajánlott lábakra kerülnek.
  const extTitle = (x) => { const M = T.EXT_MODULES[x.t]; return M.name + (x.adr ? `, cím 0x${x.adr.toString(16)}` : ''); };
  async function addExtDialog(plc, t) {
    const d = plc.device, M = T.EXT_MODULES[t], pl = T.extPlan(d, t, T.rtuUsed(S.sol, plc));
    if (pl.clash.length) {
      const names = new Map(plc.tags.map((x) => [(T.parseAddress(x.addr) || {}).text, x.name]));
      const ok = await modal(`${M.name} felvétele`, h('div', { id: 'ext-clash' },
        h('p', { style: { marginTop: 0 } }, 'A bővítő ajánlott lábain most ezek vannak. Felvételkor kikerülnek a lábkiosztásból:'),
        h('div', { class: 'kv' }, pl.clash.flatMap((p) => [h('span', {}, 'GPIO' + p.gpio), h('span', {}, `${p.addr || (p.kind === 'STATUS' ? 'állapotjelző' : p.kind)}${names.get(p.addr) ? ' (' + names.get(p.addr) + ')' : ''}`)])),
        h('p', { class: 'hint' }, 'A program és a változók nem változnak: ha használják ezeket a címeket, helyezd át őket szabad lábra vagy I/O-bővítőre. Visszavonható (Ctrl+Z).')),
      [{ label: 'Mégse', value: false }, { label: 'Felvétel', value: true, cls: 'pri' }], { width: '520px' });
      if (!ok) return;
    }
    let done = false;
    mutate(() => { done = T.addExt(S.sol, plc, t); });
    if (done) log('ok', `${plc.device.name}: ${M.name} (${M.part}) felvéve.`); else toast('Ehhez a bővítőhöz nincs elég szabad láb vagy cím.', 'err', 6000);
  }
  async function removeExtDialog(plc, x) {
    if (x.t === 'rs485' && T.rtuUsed(S.sol, { id: plc.id, type: 'plc', device: Object.assign({}, plc.device, { modbus: null }) })) { toast('Az RS485-portra eszköz van kötve, vagy a PLC azon slave. Előbb azt bontsd le az Eszközök és hálózatok nézetben, illetve az Eszközök közti kommunikációnál.', 'info', 7000); return; }
    const used = x.ch.filter((p) => plc.tags.some((t) => (T.parseAddress(t.addr) || {}).text === p.addr)).length;
    if (used && !(await confirmBox('Bővítő eltávolítása', `A modul ${used} csatornájához PLC-változó tartozik. A változók megmaradnak, de nem lesz mögöttük be- vagy kimenet. Eltávolítod?`, 'Eltávolítás'))) return;
    mutate(() => T.removeExt(plc, x.t, x.adr));
  }
  function extSection(plc, prof) {
    const d = plc.device, rtu = T.rtuUsed(S.sol, plc), exts = T.extsOf(d, rtu), bus = T.busPinsOf(d, rtu), own = new Map(d.pins.filter((p) => p.kind !== 'AIX' && !T.isMcp(p)).map((p) => [+p.gpio, p.addr || p.kind]));
    const errs = S.compiled ? S.compiled.errors.filter((e) => e.ext === 'eth' || /^I2C /.test(e.msg)) : [];
    const sel = (cur, attr, set) => h('select', Object.assign({ onchange: (e) => mutate(() => set(+e.target.value)) }, attr), prof.gpios.map((g) => h('option', { value: g, selected: g === +cur }, 'GPIO' + g + (g !== +cur && (bus.get(g) || own.get(g)) ? `  (${bus.get(g) || own.get(g)})` : ''))));
    const pinSel = (x, [n, g]) => {
      if (x.t === 'eth') { const k = T.ETH_LINES.find((l) => l[1] === n)[0]; return sel(g, { 'data-eth': k }, (v) => { d.w5500[k] = v; }); }
      if (x.t === 'rs485') { const k = n.toLowerCase(); return sel(g, { 'data-ext485': k }, (v) => { d.modbus = Object.assign(T.modbusDefaults(d.profile), d.modbus || {}, { [k]: v }); }); }
      if (x.t === 'pfail') return sel(g, { 'data-extpf': '' }, (v) => { d.pins.find((p) => p.kind === 'PFAIL').gpio = v; });
      const k = n.toLowerCase(); return sel(g, { id: 'i2c-' + k }, (v) => { d.i2c = Object.assign({}, T.i2cPinsOf(d), { [k]: v }); });
    };
    const layoutOf = (x) => { const n = x.ch.filter((p) => p.kind === 'DI').length; return n === 0 ? 'dq' : n === 14 ? 'di' : n === 7 ? 'mix' : ''; };
    const range = (list) => (list.length ? `${list[0].addr} – ${list[list.length - 1].addr}` : '');
    let i2cSeen = false;
    const rows = exts.map((x) => {
      const M = T.EXT_MODULES[x.t], i2c = x.t === 'ai' || x.t === 'io', again = i2c && i2cSeen; if (i2c) i2cSeen = true;
      const di = x.ch.filter((p) => p.kind === 'DI'), dq = x.ch.filter((p) => p.kind === 'DO');
      return h('div', { class: 'ext', 'data-ext': x.t + (x.adr ? ':' + x.adr : '') },
        h('div', { class: 'ext-h' }, h('b', {}, extTitle(x)), h('span', { class: 'hint' }, M.part), T.extFw(x.t, d) ? null : h('span', { class: 'ext-plan', title: M.fw ? 'A meghajtója ennek a lapnak a firmware-ébe nem fér bele: a szimulátorban működik, valódi lapon ESP32-S3 vagy ESP32 (WROOM) kell hozzá.' : 'A firmware még nem kezeli: a szimulátorban működik, valódi lapon nem.' }, M.fw ? 'ezen a lapon csak a szimulátorban' : 'valódi lapon még nem működik'),
          h('span', { class: 'sp' }), h('button', { class: 'btn', 'data-extdel': x.t, onclick: () => removeExtDialog(plc, x) }, 'Eltávolítás')),
        h('div', { class: 'ext-pins' }, again ? h('span', { class: 'hint' }, 'Az előző modullal közös I2C-buszon.') : x.pins.map((p) => h('label', {}, p[0] || 'Jel', ' ', pinSel(x, p))),
          x.t === 'io' ? h('label', {}, 'Kiosztás ', h('select', { 'data-mcplay': x.adr, onchange: (e) => { const nw = T.mcpRows(S.sol, plc, x.adr, e.target.value); if (!nw) { toast('Nincs elég szabad cím ehhez a kiosztáshoz.', 'err'); renderEditor(); return; } mutate(() => { const at = d.pins.indexOf(x.ch[0]); d.pins = d.pins.filter((p) => !x.ch.includes(p)); d.pins.splice(at, 0, ...nw); }); } },
            layoutOf(x) ? null : h('option', { value: '', selected: true }, 'egyéni'), Object.entries(T.MCP_LAYOUTS).map(([k, t]) => h('option', { value: k, selected: k === layoutOf(x) }, t)))) : null),
        h('p', { class: 'hint' }, x.t === 'ai' ? `${range(x.ch)}. ${M.desc} Kalibráció a lenti táblázatban.`
          : x.t === 'io' ? [di.length ? `Bemenetek: ${range(di)}. ` : '', dq.length ? `Kimenetek: ${range(dq)}. ` : '', 'A GPA7 és a GPB7 csatorna csak kimenet lehet.'].join('')
            : x.t === 'eth' ? M.desc + (T.netIfOf(d).medium === 'eth' ? ' A projekt IP-címe (fent, a TáltosNet-interfésznél) ezen a porton él.' : ' A projekt IP-címe most a WiFi-porton él, az Ethernet DHCP-vel kap címet – fent, a TáltosNet-interfésznél váltható.')
              : x.t === 'rs485' ? M.desc + ' A sebesség és a formátum lent, az Ipari kommunikációnál állítható.' : M.desc));
    });
    return h('div', { class: 'syscard', id: 'ext-card' },
      h('h4', {}, 'Bővítők'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'Kis modulok a nyers lap mellé, ugyanazok, mint a Táltos PLC-kben. Felvételkor az ajánlott lábakra kerülnek, a lábak utána átírhatók.'),
      rows,
      errs.map((e) => h('p', { class: 'cat-warn' }, e.msg)),
      h('div', { class: 'ext-add' }, Object.entries(T.EXT_MODULES).map(([k, M]) => {
        const pl = T.extPlan(d, k, rtu); if (pl.full) return null;
        const pins = Object.entries(pl.pins).map(([n, g]) => (n === 'pfail' ? '' : n.toUpperCase() + ' ') + 'GPIO' + g).join(', ');
        return h('button', { class: 'btn', 'data-extadd': k, title: `${M.desc}\n${pins ? 'Ajánlott lábak: ' + pins : 'A meglévő I2C-buszra kerül'}`, onclick: () => addExtDialog(plc, k) }, '+ ' + M.name);
      })));
  }
  // ---------- Szimulált CPU (Táltos SIM, 0.18.0): modulsor ----------
  // a program és a változótábla által használt I/Q bitcímek (CPU-váltáskor a modulsor ezeket is lefedi)
  function ioAddrsOf(plc) {
    const out = new Set(), add = (s) => { const a = T.parseAddress(s); if (a && a.db === undefined && a.area < 2 && a.width === 0) out.add(a.text); };
    for (const t of plc.tags) add(t.addr);
    for (const b of plc.blocks) for (const n of b.networks || []) T.walk(n.root, (el) => { for (const x of [el.op, el.mem].concat(Object.values(el.pins || {}))) add(x); });
    return out;
  }
  const modRange = (d, m) => { const c = d.pins.filter((p) => p.mod === m.id); return c.length ? `${c[0].addr} – ${c[c.length - 1].addr}` : ''; };
  function rackSection(d, hwCell) {
    const M = T.SIM_MODULES, errs = new Map();
    if (S.compiled) for (const e of S.compiled.errors) if (e.mod) errs.set(e.mod, (errs.get(e.mod) ? errs.get(e.mod) + ' ' : '') + e.msg);
    const tagOf = new Map(); for (const t of S.project.tags) { const a = T.parseAddress(t.addr); if (a && !tagOf.has(a.text)) tagOf.set(a.text, t.name); }
    const sel = d.modules.find((m) => m.id === S.rackSel) || d.modules[0] || null;
    const add = (t) => {
      const u = T.usedIoBytes(S.sol, { id: S.project.id, device: Object.assign({}, d, { pins: [] }) });
      let m = null; mutate(() => { m = T.addModule(d, t, M[t].kind === 'DO' ? u.Q : u.I); if (m) S.rackSel = m.id; });
      if (!m) toast(`Nincs hely több ${M[t].name} modulnak: a ${M[t].kind === 'DO' ? 'kimeneti' : 'bemeneti'} terület 64 bájtja (512 bit) betelt.`, 'err', 6000);
    };
    const del = async (m) => {
      const used = d.pins.filter((p) => p.mod === m.id && tagOf.has(p.addr)).length;
      if (used && !(await confirmBox('Modul törlése', `A modul ${used} csatornájához PLC-változó tartozik. A változók megmaradnak, de nem lesz mögöttük csatorna. Törlöd a modult?`, 'Törlés'))) return;
      mutate(() => { d.modules = d.modules.filter((x) => x !== m); T.syncRack(d); });
    };
    const cnt = (k) => d.pins.filter((p) => p.kind === k).length;
    return h('div', { class: 'syscard', id: 'rack-card' },
      h('h4', {}, 'Modulsor (szimulált)'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, `${cnt('DI')} digitális bemenet, ${cnt('DO')} digitális kimenet` + (cnt('AI') ? `, ${cnt('AI')} analóg bemenet` : '') + '. A modulok címei a kezdőbájttól folytonosak; új modul az első szabad helyre kerül.'),
      h('div', { class: 'rack', role: 'listbox', 'aria-label': 'Modulsor' },
        h('div', { class: 'rk rk-cpu' }, h('b', {}, 'CPU'), h('span', {}, 'SIM')),
        d.modules.map((m, i) => h('button', { class: 'rk rk-' + M[m.t].kind + (m === sel ? ' on' : '') + (errs.has(m.id) ? ' bad' : ''), role: 'option', 'aria-selected': String(m === sel), 'data-rk': m.id, title: errs.get(m.id) || modRange(d, m), onclick: () => { S.rackSel = m.id; renderEditor(); } }, h('i', {}, i + 1), h('b', {}, M[m.t].name), h('span', {}, `%${M[m.t].kind === 'DO' ? 'Q' : 'I'}B${m.at}`)))),
      h('div', { class: 'rack-add' }, h('span', {}, 'Modul hozzáadása:'), Object.entries(M).map(([k, x]) => h('button', { class: 'btn', 'data-addmod': k, title: `${x.desc} (${x.order})`, onclick: () => add(k) }, '+ ' + x.name))),
      errs.size ? h('div', { id: 'rack-errs' }, [...errs.values()].map((t) => h('p', { class: 'cat-warn' }, t))) : null,
      sel ? h('div', { class: 'rack-mod' },
        h('div', { class: 'rack-h' }, h('b', {}, `${d.modules.indexOf(sel) + 1}. hely: ${M[sel.t].name}`), h('span', { class: 'hint' }, M[sel.t].desc),
          h('label', {}, 'Kezdőcím: %' + (M[sel.t].kind === 'DO' ? 'Q' : 'I') + 'B ', h('input', { type: 'number', id: 'rack-at', min: 0, max: 64 - M[sel.t].bytes, step: M[sel.t].kind === 'AI' ? 2 : 1, value: sel.at, onchange: (e) => mutate(() => { sel.at = Math.max(0, Math.min(63, Math.round(+e.target.value) || 0)); T.syncRack(d); }) })),
          h('span', { class: 'sp' }), h('button', { class: 'btn warn', id: 'rack-del', onclick: () => del(sel) }, 'Modul törlése')),
        h('div', { class: 'rack-ch' }, sortT(h('table', { class: 'grid' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Csatorna'), h('th', {}, 'Cím'), h('th', {}, 'PLC-változó'), M[sel.t].kind === 'DI' ? h('th', { title: 'Hardveres megszakítás: a bemenet élére a hozzárendelt OB (40–47) fut' }, 'Megszakítás') : null, h('th', {}, 'Megjegyzés'))),
          h('tbody', {}, d.pins.map((p, i) => (p.mod !== sel.id ? null : h('tr', { 'data-ch': p.addr }, h('td', { class: 'num' }, p.ch), h('td', { class: 'mono' }, p.addr), h('td', {}, tagOf.get(p.addr) || ''), p.kind === 'DI' ? h('td', {}, hwCell(p, i)) : null,
            h('td', {}, h('input', { value: p.comment || '', 'aria-label': p.addr + ' megjegyzése', onchange: (e) => { S.undo.push(snapUndo()); d.pins[i].comment = e.target.value; afterChange({ render: false }); } }))))))), 'rack:' + sel.id)))
        : h('p', { class: 'hint' }, 'A modulsor üres: adj hozzá legalább egy modult.'));
  }
  // ---------- Modbus RTU master (RS485) ----------
  // A tételek a háttérben futnak (mint az ADS1115): olvasás → %IW, írás ← %QW, tételenként állapotbájt (%IB).
  // RS485 nélküli CPU (Táltos C6 / S3): felajánlja a „C” (ipari kommunikációs) változatot; true = mehet tovább
  async function ensureCommCpu(d) {
    if (T.hasRs485(d)) return true;
    const c = T.catalogOf(d), pair = T.catalogPlc(T.COMM_PAIR[T.cpuOf(d)]);
    if (!pair) { toast(`A(z) ${c.name} típusnak nincs RS485-portja.`, 'err'); return false; }
    if (!(await confirmBox('Ipari kommunikáció', `A(z) ${d.name} ${c.name} típusú – ennek nincs RS485-portja. Átváltsam ${pair.name} típusra (ugyanaz a lap RS485-porttal, Modbus RTU)?`, pair.name + ' lesz'))) return false;
    mutate(() => { d.cpu = pair.key; });
    return true;
  }
  // régi kézi XY-MD02-tételek (04, reg 1, 2 db) → hálózati eszköz (beépített leíró), a címük és a változóik maradnak
  function convertLegacyModbus(d) {
    const plc = S.project;
    const tdd = T.BUILTIN_TDD.find((x) => x.id === 'xy-md02');
    let n = 0;
    mutate(() => {
      const keep = [];
      for (const it of d.modbus.items || []) {
        if (!(+it.fc === 4 && +it.reg === 1 && +it.qty === 2)) { keep.push(it); continue; }
        const fd = T.createFieldDevice(S.sol, tdd);
        Object.assign(fd, { master: plc.id, slave: +it.slave || 1, periodMs: +it.periodMs || 1000, iAddr: it.addr || '', statusAddr: it.status || '', statusFix: true, pos: { x: 40 + 220 * n, y: 300 } });
        S.sol.devices.push(fd);
        addFieldTags(fd, plc);
        n++;
      }
      d.modbus.items = keep;
      if (!keep.length) d.modbus.enabled = false;
    });
    toast(`${n} XY-MD02 hálózati eszközzé alakítva (Eszközök és hálózatok) – a régi címek és PLC-változók megmaradtak.`, 'ok', 6000);
  }
  async function toggleModbus(d, prof, on) {
    if (!on) { mutate(() => { d.modbus.enabled = false; }); return; }
    if (!(await ensureCommCpu(d))) { renderEditor(); return; }
    const m = d.modbus ? T.cloneTree(d.modbus) : T.modbusDefaults(d.profile);
    m.enabled = true;
    const want = [m.tx, m.rx].concat(m.de !== null && m.de !== undefined && +m.de >= 0 ? [m.de] : []).map(Number);
    const clash = d.pins.filter((p) => p.kind !== 'AIX' && !T.isMcp(p) && want.indexOf(+p.gpio) >= 0);
    if (clash.length) {
      const ok = await confirmBox('Lábak az RS485-höz', `Az RS485 alapértelmezett lábai (TX GPIO${m.tx}, RX GPIO${m.rx}) most foglaltak: ${clash.map((p) => (p.addr || p.kind) + ' = GPIO' + p.gpio).join(', ')}. Törlöm ezeket a sorokat a lábkiosztásból? (Ha nem, a Modbus beállításaiban másik lábat választhatsz.)`, 'Lábak felszabadítása');
      mutate(() => { if (ok) d.pins = d.pins.filter((p) => clash.indexOf(p) < 0); d.modbus = m; });
      if (ok) toast(`Felszabadítva: ${clash.map((p) => p.addr || p.kind).join(', ')} – ha a program használta őket, a fordító jelzi.`, 'ok', 6000);
      return;
    }
    mutate(() => { d.modbus = m; });
  }
  function modbusSection(d, prof) {
    const m = d.modbus || T.modbusDefaults(d.profile);
    const on = !!(d.modbus && d.modbus.enabled);
    const errs = new Map(), general = [];
    if (S.compiled && on) S.compiled.errors.concat(S.compiled.warnings).forEach((e) => { if (e.where !== 'modbus' || e.conn) return; if (e.index >= 0) errs.set(e.index, (errs.get(e.index) ? errs.get(e.index) + ' ' : '') + e.msg); else general.push(e.msg); });
    const setM = (f, v) => mutate(() => { if (!d.modbus) d.modbus = Object.assign(T.modbusDefaults(d.profile), { enabled: false }); d.modbus[f] = v; });
    const setIt = (k, f, v) => { S.undo.push(snapUndo()); S.redo = []; d.modbus.items[k][f] = v; afterChange({ render: false }); renderEditor(); };
    const gpioSel = (cur, f, allowNone) => h('select', { id: 'mb-' + f, onchange: (e) => setM(f, e.target.value === '' ? null : +e.target.value) },
      (allowNone ? [h('option', { value: '', selected: cur === null || cur === undefined || +cur < 0 }, 'nincs – automatikus irányváltású modul')] : [])
        .concat(prof.gpios.map((g) => h('option', { value: g, selected: cur !== null && cur !== undefined && +cur === g }, 'GPIO' + g + (d.pins.some((p) => p.kind !== 'AIX' && +p.gpio === g) ? '  (foglalt)' : '')))));
    const fds = fieldDevs().filter((x) => x.master === S.project.id && x.conn !== 'eth');
    // bekötött terepi eszköz mellett a port mindenképp él – a jelölő ilyenkor bekapcsolva, nem kapcsolható ki
    const head = h('label', { class: 'chk', title: fds.length && !on ? 'Bekötött terepi eszközök miatt a port be van kapcsolva – kikapcsoláshoz bontsd a kapcsolatukat az Eszközök és hálózatok nézetben.' : '' },
      h('input', { type: 'checkbox', id: 'mb-on', checked: on || fds.length > 0, disabled: fds.length > 0 && !on, onchange: (e) => toggleModbus(d, prof, e.target.checked) }), h('b', {}, 'Modbus RTU master (RS485)'));
    const fdNote = fds.length ? h('p', { class: 'ok-line', id: 'mb-fieldnote' }, `Az „Eszközök és hálózatok” nézetben ${fds.length} eszköz van erre a portra kötve (${fds.map((x) => x.name + ' – cím ' + x.slave).join(', ')}): a soros port ezért be van kapcsolva. A port beállításai (lábak, sebesség) itt és a PLC RS485-portjára kattintva is állíthatók.`, ' ', h('button', { class: 'btn', onclick: () => { S.netSel = { kind: 'plc', id: S.project.id }; openTab('net'); } }, 'Megnyitás')) : null;
    // 0.5.6 (a felhasználó kérésére): a PLC saját RS485-portjának beállításai itt maradnak, de terepi eszközt
    // (pl. XY-MD02) csak az Eszközök és hálózatok nézetben lehet felvenni. A régi projektek kézi tételei itt
    // még látszanak (szerkeszthetők, hálózati eszközzé alakíthatók, törölhetők), új tétel nem vehető fel.
    const items = m.items || [];
    const legacy = items.length > 0;
    const openNet = () => { S.netSel = { kind: 'plc', id: S.project.id }; openTab('net'); };
    const devHint = h('p', { class: 'hint', id: 'mb-devhint' }, 'A buszra kötött eszközöket (pl. XY-MD02 hőmérséklet/páratartalom-távadó) az „Eszközök és hálózatok” nézetben veheted fel: húzd be a hardverkatalógusból, és kösd a PLC RS485-portjára. Saját eszközhöz az Eszközleíró-szerkesztővel készíthetsz leírót.', ' ',
      h('button', { class: 'btn', id: 'mb-open-net', onclick: openNet }, 'Eszközök és hálózatok megnyitása'));
    const xyLike = (it) => +it.fc === 4 && +it.reg === 1 && +it.qty === 2;
    const nXy = items.filter(xyLike).length;
    const legacyNote = legacy ? h('p', { class: 'cat-warn', id: 'mb-legacy' }, `Régi, kézi Modbus-tételek (${items.length} db). Új eszközt az „Eszközök és hálózatok” nézetben vegyél fel.` + (nXy ? ` Az XY-MD02-szerű tételeket (${nXy} db) egy gombnyomással hálózati eszközzé alakíthatod – a címük és a PLC-változóik megmaradnak.` : '')) : null;
    const convertBtn = nXy ? h('button', { class: 'btn pri', id: 'mb-convert', onclick: () => convertLegacyModbus(d) }, `Átalakítás hálózati eszközzé (${nXy} db XY-MD02)`) : null;
    const rows = items.map((it, k) => {
      const wr = +it.fc === 6 || +it.fc === 16;
      return h('tr', { class: errs.has(k) ? 'bad' : '', title: errs.get(k) || '' },
        h('td', { class: 'num' }, k + 1),
        h('td', {}, h('input', { class: 'mb-n', type: 'number', min: 1, max: 247, value: it.slave, onchange: (e) => setIt(k, 'slave', +e.target.value) })),
        h('td', {}, h('select', { onchange: (e) => setIt(k, 'fc', +e.target.value) }, Object.entries(T.MB_FUNCS).map(([f, t]) => h('option', { value: f, selected: +f === +it.fc }, t)))),
        h('td', {}, h('input', { class: 'mb-n', value: it.reg, title: 'A protokollban küldött regisztercím (0-tól). Ha az eszköz leírása 30002 / 40002 formában adja meg, vonj le 30001-et / 40001-et.', onchange: (e) => { const t = e.target.value.trim(); setIt(k, 'reg', /^0x/i.test(t) ? parseInt(t, 16) : parseInt(t, 10)); } })),
        h('td', {}, +it.fc === 6 ? h('span', { class: 'hint' }, '1') : h('input', { class: 'mb-n', type: 'number', min: 1, max: +it.fc === 16 ? 16 : 32, value: it.qty || 1, onchange: (e) => setIt(k, 'qty', +e.target.value) })),
        h('td', {}, h('input', { class: 'mb-a', value: it.addr || '', placeholder: wr ? '%QW10' : '%IW20', title: wr ? 'Innen küldi (Q-terület, Int/Word big-endian)' : 'Ide olvassa (I-terület, regiszterenként egy szó)', onchange: (e) => setIt(k, 'addr', (T.parseAddress(e.target.value) || { text: e.target.value.trim() }).text) })),
        h('td', {}, h('input', { class: 'mb-a', value: it.status || '', placeholder: '%IB40', title: 'Állapotbájt: 0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = Modbus-kivétel, 16#FF = még nincs adat', onchange: (e) => setIt(k, 'status', e.target.value.trim() ? (T.parseAddress(e.target.value) || { text: e.target.value.trim() }).text : '') })),
        h('td', {}, h('input', { class: 'mb-p', type: 'number', min: 50, max: 60000, step: 50, value: it.periodMs || 1000, onchange: (e) => setIt(k, 'periodMs', +e.target.value) })),
        h('td', {}, h('input', { value: it.comment || '', onchange: (e) => { S.undo.push(snapUndo()); d.modbus.items[k].comment = e.target.value; afterChange({ render: false }); } })),
        h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => d.modbus.items.splice(k, 1)) }, '✕')));
    });
    const busForm = h('div', { class: 'devform', style: { marginTop: '8px' } },
      ...(prof.virtual ? [] : [h('label', {}, 'TX láb (→ modul TXD/DI)'), gpioSel(m.tx, 'tx'),
        h('label', {}, 'RX láb (← modul RXD/RO)'), gpioSel(m.rx, 'rx'),
        h('label', { title: 'MAX485-ös modulnál a DE (és RE) láb; az „SCM” típusú modul magától vált, ott nem kell.' }, 'DE láb (adás engedélyezése)'), gpioSel(m.de, 'de', true)]),
      h('label', {}, 'Átviteli sebesség'), h('select', { id: 'mb-baud', onchange: (e) => setM('baud', +e.target.value) }, T.MB_BAUDS.map((b) => h('option', { value: b, selected: +m.baud === b }, b + ' baud'))),
      h('label', {}, 'Keretformátum'), h('select', { onchange: (e) => setM('format', e.target.value) }, T.MB_FORMATS.map((f) => h('option', { value: f, selected: (m.format || '8N1') === f }, f))),
      h('label', { title: 'Ennyi ideig vár a válaszra (az adás után). Ha az eszköz nem válaszol, a kérés állapota 1 lesz, és a következő jön.' }, 'Válasz időtúllépés (ms)'),
      h('input', { type: 'number', min: 20, max: 5000, value: m.timeoutMs || 300, onchange: (e) => setM('timeoutMs', Math.max(20, Math.min(5000, Math.round(+e.target.value) || 300))) }));
    return h('div', { class: 'syscard', id: 'modbus-card' },
      h('h4', {}, 'Ipari kommunikáció'), legacyNote, fdNote, head,
      on || fds.length ? busForm : h('p', { class: 'hint' }, 'A PLC RS485-portja (Modbus RTU master) kikapcsolva. Ha bekapcsolod, itt állíthatod a lábait, a sebességét és a keretformátumát; ha az „Eszközök és hálózatok” nézetben eszközt kötsz rá, magától bekapcsol.'),
      general.length ? h('p', { class: 'cat-warn' }, general.join(' ')) : null,
      devHint,
      legacy ? sortT(h('table', { class: 'grid', id: 'mb-items', style: { marginTop: '8px' } },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Slave'), h('th', {}, 'Funkció'), h('th', {}, 'Regiszter'), h('th', {}, 'Db'), h('th', {}, 'PLC-cím'), h('th', {}, 'Állapot'), h('th', {}, 'Időköz (ms)'), h('th', {}, 'Megjegyzés'), h('th', {}))),
        h('tbody', {}, rows)), 'mb') : null,
      convertBtn ? h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' } }, convertBtn) : null,
      prof.virtual ? null : h('p', { class: 'hint' }, 'Bekötés: „SCM” TTL–RS485 modul (automatikus irányváltás): VCC → 3,3 V, TXD/RXD → a fenti TX/RX láb (ha nem válaszol, cseréld fel), A/B → az eszközök A+/B− kapcsa. MAX485 modul: 5 V-ról, a DE+RE lábbal, és az RO → RX ágba 10k/18k osztó kell (a C6 nem bírja az 5 V-ot). Több eszköz egy buszon: mindegyiknek más slave-cím kell.'));
  }
  // ---------- Eszközök közti kommunikáció (Studio 0.6.0): TáltosNet / TáltosBus – Modbus a gerinc ----------
  // A PLC mint eszköz (Modbus-szerver átadási területekkel, mint a PROFINET I-eszköz / PROFIBUS DP-slave), és a PUT/GET-
  // kapcsolatok táblája (a GET/PUT utasítás ID-je erre mutat). A PLC–PLC ciklikus kapcsolat az Eszközök és hálózatok nézetben jön létre.
  function commSection(d) {
    const p = S.project, srv = T.mbServerOf(d);
    const msgs = S.compiled ? S.compiled.errors.map((e) => Object.assign({ err: true }, e)).concat(S.compiled.warnings).filter((e) => e.where === 'comm' || e.conn) : [];
    const setS = (f, v) => mutate(() => { d.mbServer = Object.assign(T.mbServerOf(d), { [f]: v }); syncLink(p); });
    const setA = (k, f, v) => mutate(() => { d.mbServer = T.mbServerOf(d); d.mbServer.areas[k][f] = v; syncLink(p); });
    const rs485 = T.hasRs485(d);
    const areas = T.serverAreas(d);
    const master = d.mbLink && d.mbLink.master ? plcs().find((x) => x.id === d.mbLink.master) : null;
    const areaRows = areas.map((a, k) => h('tr', {},
      h('td', { class: 'num' }, k + 1),
      h('td', {}, h('input', { class: 'srv-name', value: a.name, onchange: (e) => setA(k, 'name', e.target.value.trim().replace(/[^A-Za-z0-9_áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/g, '_') || 'Terulet') })),
      h('td', {}, h('select', { class: 'srv-dir', onchange: (e) => setA(k, 'dir', e.target.value) },
        h('option', { value: 'out', selected: a.dir === 'out' }, 'Kiad (a master olvassa)'),
        h('option', { value: 'in', selected: a.dir === 'in' }, 'Fogad (a master írja)'))),
      h('td', {}, h('input', { class: 'mb-n srv-words', type: 'number', min: 1, max: T.MBS_MAX_WORDS, value: a.words, onchange: (e) => setA(k, 'words', Math.max(1, Math.min(T.MBS_MAX_WORDS, Math.round(+e.target.value) || 1))) })),
      h('td', {}, withSuggest(h('input', { class: 'mb-a srv-addr', value: a.addr, placeholder: a.dir === 'in' ? '%MW200' : '%MW100', title: 'A terület kezdete a PLC memóriájában: M-terület (%MW…) vagy adatblokk ("Adat".Valtozo, %DB1.DBW0). A fogadott terület csak M vagy DB lehet.', onchange: (e) => setA(k, 'addr', e.target.value.trim()) }), null)),
      h('td', { class: 'num', title: 'Modbus regisztercím (0-tól) – ezen éri el a master (FC03 olvasás / FC16 írás)' }, a.words > 1 ? `${a.reg}…${a.reg + a.words - 1}` : String(a.reg)),
      h('td', {}, h('input', { value: a.comment || '', onchange: (e) => setA(k, 'comment', e.target.value) })),
      h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => { d.mbServer = T.mbServerOf(d); d.mbServer.areas.splice(k, 1); syncLink(p); }) }, '✕'))));
    const addArea = () => mutate(() => {
      d.mbServer = T.mbServerOf(d);
      const n = d.mbServer.areas.length, out = !d.mbServer.areas.some((a) => a.dir === 'out');
      d.mbServer.areas.push({ name: out ? 'Kiad' : 'Fogad' + (n > 1 ? n : ''), dir: out ? 'out' : 'in', words: 2, addr: '', comment: '' });
      syncLink(p);
    });
    const conns = d.conns || [];
    const others = plcs().filter((x) => x !== p);
    const setC = (k, f, v) => mutate(() => { d.conns[k][f] = v; });
    const connRows = conns.map((c, k) => {
      const pp = c.partner ? others.find((x) => x.id === c.partner) : null;
      const ps = pp ? T.mbServerOf(pp.device) : null;
      return h('tr', { class: msgs.some((m) => m.err && m.conn === c.id) ? 'bad' : '' },
        h('td', {}, h('input', { class: 'mb-n pg-id', type: 'number', min: 1, max: 65535, value: c.id, title: 'Kapcsolat-azonosító (decimálisan) – a GET/PUT utasítás ID bemenetén hexában látszik', onchange: (e) => { const nv = Math.round(+e.target.value) || 1, old = +c.id; mutate(() => { d.conns[k].id = nv; for (const u of pgUsers(old)) u.el.pins.ID = T.connIdText(nv); }); } }), ' ', h('code', { class: 'hint' }, T.connIdText(c.id))),
        h('td', {}, h('input', { class: 'pg-name', value: c.name, onchange: (e) => setC(k, 'name', e.target.value.trim() || 'Kapcsolat_' + c.id) })),
        h('td', {}, h('select', { class: 'pg-conn', onchange: (e) => setC(k, 'conn', e.target.value) }, Object.entries(T.COMM_KINDS).map(([v, t]) => h('option', { value: v, selected: c.conn === v }, t)))),
        h('td', {}, h('select', { class: 'pg-partner', onchange: (e) => setC(k, 'partner', e.target.value) },
          [h('option', { value: '', selected: !pp }, 'Projekten kívüli eszköz')].concat(others.map((x) => h('option', { value: x.id, selected: pp === x }, x.device.name))))),
        h('td', {}, pp ? h('span', { class: 'hint', title: c.conn === 'rtu' || T.plcIpOf(pp.device) ? '' : 'A partner IP-címe nincs a projektben – a gépneve alapján (mDNS) keresi. Állítsd be a partner TáltosNet-interfészén.' }, c.conn === 'rtu' ? `slave-cím ${ps.unit}` : T.plcIpOf(pp.device) || `${pp.device.host || T.hostNameFor(pp.device.name)}.local`)
          : c.conn === 'rtu' ? h('input', { class: 'mb-n pg-unit', type: 'number', min: 1, max: 247, value: c.unit, title: 'A partner slave-címe a TáltosBus-on', onchange: (e) => setC(k, 'unit', Math.round(+e.target.value) || 1) })
            : h('input', { class: 'pg-host', value: c.ip || c.host, placeholder: 'gépnév vagy 192.168.1.20', title: 'A partner gépneve (mDNS: <név>.local) vagy fix IP-címe', onchange: (e) => { const v = e.target.value.trim().toLowerCase(); mutate(() => { if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) { d.conns[k].ip = v; d.conns[k].host = ''; } else { d.conns[k].host = v; d.conns[k].ip = ''; } }); } })),
        h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés', onclick: () => mutate(() => d.conns.splice(k, 1)) }, '✕')));
    });
    const addConn = () => mutate(() => {
      d.conns = d.conns || [];
      const id = T.nextConnId(d);
      const pp = others[0];
      d.conns.push({ id, name: pp ? pp.device.name : 'Kapcsolat_' + id, conn: pp && T.mbServerOf(pp.device).rtu && !T.mbServerOf(pp.device).tcp ? 'rtu' : 'wifi', partner: pp ? pp.id : '', host: '', ip: '', unit: 1 });
    });
    return h('div', { class: 'syscard', id: 'comm-card' },
      h('h4', {}, 'Eszközök közti kommunikáció (TáltosNet / TáltosBus)'),
      h('p', { class: 'hint' }, 'A gerinc mindkét úton a Modbus: a TáltosBus az RS485-ön (Modbus RTU), a TáltosNet WiFin vagy vezetékes Etherneten (Modbus TCP, 502-es port). Egy PLC lehet vezérlő (master), és lehet eszköz (slave): ilyenkor az alábbi átadási területeket kínálja fel a masternek.'),
      master ? h('p', { class: 'ok-line', id: 'srv-linked' }, `Ez a PLC eszközként (slave) a(z) ${master.device.name} PLC-hez kötve, ${T.COMM_KINDS[d.mbLink.conn]}, ${d.mbLink.periodMs} ms-onként.`, ' ',
        h('button', { class: 'btn', onclick: () => { S.netSel = { kind: 'link', id: p.id }; openTab('net'); } }, 'Megnyitás')) : null,
      h('h5', {}, 'A PLC mint eszköz (Modbus-szerver)'),
      h('label', { class: 'chk', style: { display: 'block', margin: '4px 0' } }, h('input', { type: 'checkbox', id: 'srv-tcp', checked: !!srv.tcp, onchange: (e) => setS('tcp', e.target.checked) }), h('b', {}, 'TáltosNet-szerver'), ' – Modbus TCP a hálózaton, WiFin vagy Etherneten (502-es port)'),
      h('label', { class: 'chk', style: { display: 'block', margin: '4px 0' }, title: rs485 ? '' : 'Ehhez RS485-port kell (a „C” változatú CPU)' }, h('input', { type: 'checkbox', id: 'srv-rtu', checked: !!srv.rtu, disabled: !rs485 && !srv.rtu, onchange: async (e) => { if (e.target.checked && !(await ensureCommCpu(d))) { e.target.checked = false; return; } setS('rtu', e.target.checked); } }), h('b', {}, 'TáltosBus-eszköz'), ' – Modbus RTU slave az RS485-ön (a port ilyenkor nem lehet master)'),
      srv.tcp || srv.rtu ? h('div', {},
        h('div', { class: 'devform', style: { marginTop: '6px' } },
          h('label', { title: 'A TáltosBus-on ez a PLC slave-címe; TáltosNet-en a kérés egységazonosítója (a PLC bármelyiket elfogadja).' }, 'Saját slave-cím (unit)'),
          h('input', { type: 'number', id: 'srv-unit', min: 1, max: 247, value: srv.unit, onchange: (e) => setS('unit', Math.max(1, Math.min(247, Math.round(+e.target.value) || 1))) }),
          h('label', { title: 'Ha a master ennyi ideig nem kérdez, az állapotbájt 1 lesz (a program ebből tudja, hogy a vezérlő kiesett). 0 = nincs felügyelet.' }, 'Felügyeleti idő (ms, 0 = nincs)'),
          h('input', { type: 'number', id: 'srv-wd', min: 0, max: 60000, step: 100, value: srv.wdMs || 0, onchange: (e) => setS('wdMs', Math.max(0, Math.min(60000, Math.round(+e.target.value) || 0))) }),
          h('label', { title: 'Állapotbájt az I-területen: 0 = a master a felügyeleti időn belül kérdezett, 1 = lejárt, 16#FF = még nem volt kérés' }, 'Állapotbájt (%IB)'),
          h('input', { id: 'srv-st', value: srv.statusAddr || '', placeholder: '%IB46', onchange: (e) => setS('statusAddr', e.target.value.trim() ? (T.parseAddress(e.target.value) || { text: e.target.value.trim() }).text : '') })),
        sortT(h('table', { class: 'grid', id: 'srv-areas', style: { marginTop: '8px' } },
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Név'), h('th', {}, 'Irány'), h('th', {}, 'Szavak'), h('th', {}, 'PLC-cím'), h('th', {}, 'Regiszter'), h('th', {}, 'Megjegyzés'), h('th', {}))),
          h('tbody', {}, areaRows)), 'srv'),
        h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } }, h('button', { class: 'btn', id: 'srv-add', onclick: addArea }, '+ Átadási terület')))
        : null,
      // TIA: Protection & Security → Connection mechanisms – a partner oldali engedély, a szerver-módtól függetlenül
      h('h5', { id: 'prot-conn' }, 'Védelem és biztonság – Kapcsolati mechanizmusok'),
      h('label', { class: 'chk', style: { display: 'block', margin: '4px 0' } }, h('input', { type: 'checkbox', id: 'srv-pg', checked: !!srv.putget, onchange: (e) => setS('putget', e.target.checked) }), h('b', {}, 'PUT/GET-hozzáférés engedélyezése a távoli partnereknek'), ' – más PLC-k GET utasítással olvashatják ennek a PLC-nek az I/Q/M/DB-területét, PUT-tal írhatják az M/DB-területét (a TáltosNeten az 502-es porton; csak szabványos elérésű DB-k)'),
      srv.putget ? h('p', { class: 'cat-warn' }, 'Figyelem: a Modbusnak nincs jelszava – a hálózaton bárki, aki eléri a PLC-t, olvashatja és (M/DB) írhatja a memóriáját. Csak zárt, saját hálózaton kapcsold be; programletöltés, RUN/STOP és a beállítások hálózatról továbbra sem érhetők el.') : null,
      h('h5', {}, 'PUT/GET-kapcsolatok (a GET/PUT utasítás ID-je)'),
      conns.length ? sortT(h('table', { class: 'grid', id: 'pg-conns' },
        h('thead', {}, h('tr', {}, h('th', {}, 'ID'), h('th', {}, 'Név'), h('th', {}, 'Út'), h('th', {}, 'Partner'), h('th', {}, 'Cím'), h('th', {}))),
        h('tbody', {}, connRows)), 'conns') : h('p', { class: 'hint' }, 'Nincs kapcsolat. A kapcsolatot legegyszerűbben a GET / PUT doboz konfigurációjában hozod létre (a doboz sarkában lévő ikon → Kapcsolati paraméterek → partner); ide is felveheted. A partneren engedélyezni kell a PUT/GET-hozzáférést.'),
      h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } }, h('button', { class: 'btn', id: 'pg-add', onclick: addConn }, '+ PUT/GET-kapcsolat'),
        h('button', { class: 'btn', id: 'pg-doc', title: 'Lépésről lépésre: két PLC adatcseréje GET/PUT utasítással', onclick: () => openDoc('putget') }, 'Kézikönyv…')),
      msgs.length ? h('div', { id: 'comm-msgs' }, msgs.map((m) => h('p', { class: m.err ? 'cat-warn bad' : 'cat-warn' }, m.msg))) : null);
  }
  // ---------- Remanens adatok (TIA: PLC-változók → Retain; DB tulajdonságai → Retain) ----------
  // Alapértelmezett lábkiosztás: ha a címek eltolódnak (pl. a 0.2.8-as 9 DI-s kiosztás), a program címei követhetik a lábakat
  async function resetPins(prof) {
    const p = S.project, d = p.device;
    // a CPU-típus alapkiosztása (a „C” változatnál az RS485 lábai nélkül, saját sorrenddel)
    // nyers lapon a felvett bővítők megmaradnak
    const defPins = T.defaultPins(d, T.rtuUsed(S.sol, p));
    // a bekapcsolt (opcionális) tápkimaradás-érzékelő megmarad, ha a lába szabad az alapkiosztásban
    const pfOn = T.pfailPinOf(d) && d.pins.find((x) => x.kind === 'PFAIL');
    if (pfOn && !defPins.some((x) => x.kind === 'PFAIL') && !defPins.some((x) => x.gpio != null && +x.gpio === +pfOn.gpio)) defPins.push(T.cloneTree(pfOn));
    const r = T.pinRemap(p, defPins);
    if (!r.changes && !r.gone.length) {
      if (await confirmBox('Alapértelmezés', 'Visszaállítod a lap alapértelmezett lábkiosztását?' + (T.isRaw(d) && T.extsOf(d).length ? ' A felvett bővítők a lábaikkal együtt megmaradnak.' : ''), 'Visszaállítás')) mutate(() => { d.pins = T.cloneTree(defPins); });
      return;
    }
    const pinOf = (a) => (d.pins.find((x) => x.addr === a) || {}).gpio;
    const outdated = T.pinsOutdated(d);
    const body = h('div', {},
      outdated ? h('p', { class: 'cat-warn', style: { marginTop: 0 } }, 'Nyák szerinti sorrend: ha a jeladókat a nyák feliratai szerint kötötted be (I0.0 = első kapocs), válaszd a „Csak a kiosztás” gombot – a program címei maradnak, és a nyák szerinti kapcsokat jelentik. Ha a régi Studio-kiosztás szerint kötötted (a vezetékek GPIO szerint maradnak), a „Kiosztás + címek átírása” megtartja a program működését.') : null,
      h('p', { style: { marginTop: 0 } }, 'Az alapértelmezett kiosztásban néhány láb másik címet kap. Ha kéred, a program, a változótábla, a megfigyelőtáblák és a HMI címeit is átírom, hogy ugyanazt a lábat jelentsék:'),
      r.changes ? h('div', { class: 'kv' }, Object.entries(r.map).filter(([, b]) => b).flatMap(([a, b]) => [h('span', {}, `${a} → ${b}`), h('span', {}, 'GPIO' + pinOf(a))])) : null,
      r.gone.length ? h('p', {}, `Megszűnik: ${r.gone.map((a) => a + ' (GPIO' + pinOf(a) + ')').join(', ')}` + (r.used.gone.length ? ` – a program használja: ${r.used.gone.join(', ')}. Átíráskor ezek címe törlődik (nem mutathatnak csendben más lábra) – a fordító jelzi, hol kell új bemenetet választani.` : ' – a program nem használja.')) : null,
      r.used.bytes ? h('p', { class: 'cat-warn' }, 'A program bájt/szó szélességű I/Q címet is használ (pl. %IB0) – ezt nem írom át, ellenőrizd kézzel.') : null);
    const v = await modal('Alapértelmezett kiosztás', body, [{ label: 'Mégse', value: 0 }, { label: 'Csak a kiosztás', value: 1 }, { label: 'Kiosztás + címek átírása', value: 2, cls: 'pri' }], { width: '560px' });
    if (!v) return;
    mutate(() => { if (v === 2) T.applyPinRemap(p, r.map); d.pins = T.cloneTree(defPins); });
    if (v === 2) log('ok', `Lábkiosztás visszaállítva, ${r.changes} cím átírva.`);
  }
  // Tápkimaradás-érzékelő a hordozólapon (Studio 0.5.3): opcionális, alapból KI – kész lap nélkül a lebegő láb hamis tápkimaradást jelezne
  function pfailToggle(d) {
    const pf = T.pfailPinOf(d);
    if (!pf) return null;
    const on = d.pins.some((x) => x.kind === 'PFAIL');
    const set = (e) => {
      const want = e.target.checked;
      if (want === on) return;
      if (want) {
        const busy = d.pins.find((x) => x.gpio != null && +x.gpio === +pf.gpio);
        if (busy) { toast(`A GPIO${pf.gpio} foglalt (${busy.addr || busy.kind}) – előbb szabadítsd fel a lábkiosztásban.`, 'err'); e.target.checked = false; return; }
        mutate(() => { d.pins.push(pf); });
        log('ok', `Tápkimaradás-érzékelő bekapcsolva (GPIO${pf.gpio}).`);
      } else {
        mutate(() => { d.pins = d.pins.filter((x) => x.kind !== 'PFAIL'); });
        log('ok', 'Tápkimaradás-érzékelő kikapcsolva.');
      }
    };
    return h('div', {},
      h('label', { class: 'chk', title: 'A hordozólap tápfigyelő optocsatolójának jele. Kapcsolás után töltsd le újra a programot.' },
        h('input', { type: 'checkbox', id: 'pfail-on', checked: on, onchange: set }),
        ` Tápkimaradás-érzékelő a hordozólapon (GPIO${pf.gpio})`),
      h('p', { class: 'hint' }, on
        ? 'Bekapcsolva: a 24 V eltűnésekor a PLC azonnal menti a remanens adatokat, és kikapcsolja a kimeneteket. Csak a kész hordozólappal használd – érzékelő nélkül a lebegő láb hamis tápkimaradást jelezhet.'
        : 'Kikapcsolva (alapállapot, amíg nincs kész hordozólap): a remanens adatokat a PLC a mentési időközönként, STOP-kor és letöltés előtt menti.'));
  }
  function retainSection(d) {
    const rdb = S.project.blocks.filter((b) => b.type === 'DB' && b.retain);
    const r = S.compiled && S.compiled.retain;
    const hasPf = d.pins.some((p) => p.kind === 'PFAIL');
    return h('div', { class: 'syscard', id: 'retain-card' },
      h('h4', {}, 'Remanens adatok (Retain)'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'A remanens adatok tápkimaradás, újraindítás és (változatlan elrendezésnél) letöltés után is megmaradnak. A PLC a flash-be menti őket: változáskor, legfeljebb a mentési időközönként, továbbá STOP-kor, letöltés előtt és a tápkimaradás-érzékelő jelére azonnal. MRES törli őket.'),
      h('div', { class: 'devform' },
        h('label', { title: 'Mint a TIA-ban: „Number of retentive bytes from MB0”' }, 'Remanens M-bájtok MB0-tól'),
        h('input', { type: 'number', id: 'retain-m', min: 0, max: 1024, value: d.retainM | 0, onchange: (e) => mutate(() => { d.retainM = Math.max(0, Math.min(1024, Math.round(+e.target.value) || 0)); }) }),
        h('label', { title: 'A flash kímélése: változás esetén legfeljebb ilyen gyakran ír. A tápkimaradás-érzékelő bemenet (lásd lent) ettől függetlenül azonnal ment.' }, 'Mentési időköz (s)'),
        h('input', { type: 'number', min: 1, max: 3600, value: d.retainSaveS || 10, onchange: (e) => mutate(() => { d.retainSaveS = Math.max(1, Math.min(3600, Math.round(+e.target.value) || 10)); }) })),
      h('p', { class: 'hint' }, (d.retainM | 0 ? `%MB0…%MB${(d.retainM | 0) - 1}` : 'Nincs remanens M-terület') + ' · Remanens DB-k: ' + (rdb.length ? rdb.map((b) => b.name).join(', ') : 'nincs (a DB szerkesztőjében: „Remanens (Retain)”)') + (r && r.bytes ? ` · összesen ${r.bytes} bájt` : '')),
      pfailToggle(d),
      (d.retainM | 0 || rdb.length) && !hasPf && !T.pfailPinOf(d) ? h('p', { class: 'hint' }, 'Tipp: tápkimaradás-érzékelővel (nyers lapon a Bővítők között, a 24 V-ot figyelő osztóról / optocsatolóról) a PLC a tápfeszültség eltűnésekor azonnal ment, és kikapcsolja a kimeneteket.') : null);
  }
  // ---------- Rendszer- és órajel-memória (TIA: CPU tulajdonságai → System and clock memory) ----------
  const SYS_TAGS = () => [['System_Byte', 'Byte', null, 'Rendszermemória-bájt']].concat(T.SYS_BITS.map(([n, c], i) => [n, 'Bool', i, c]));
  const CLK_TAGS = () => [['Clock_Byte', 'Byte', null, 'Órajel-memória-bájt']].concat(T.CLOCK_BITS.map((n, i) => [n, 'Bool', i, `Órajel ${n.slice(6)} (${T.CLOCK_PERIODS[i]} ms periódus, 50%)`]));
  function setSysTags(defs, byte) {
    for (const [name, type, bit, comment] of defs) {
      const addr = bit === null ? '%MB' + byte : `%M${byte}.${bit}`;
      const t = S.project.tags.find((x) => x.name === name);
      if (t) { t.addr = addr; t.type = type; } else S.project.tags.push({ name, type, addr, comment });
    }
  }
  function dropSysTags(defs) { const names = new Set(defs.map((x) => x[0])); S.project.tags = S.project.tags.filter((t) => !names.has(t.name)); }
  async function toggleSysMem(kind, on) {
    const d = S.project.device;
    const cfg = kind === 'sys' ? (d.sysMem = d.sysMem || { enabled: false, byte: 1 }) : (d.clockMem = d.clockMem || { enabled: false, byte: 0 });
    const defs = kind === 'sys' ? SYS_TAGS() : CLK_TAGS();
    if (!on) { mutate(() => { cfg.enabled = false; dropSysTags(defs); }); return; }
    // automatikusan az első szabad bájt (az alap MB1 / MB0, ha szabad) – a változók és a program M-címei mellé
    const byte = T.freeSysByte(S.sol, S.project, kind);
    if (byte < 0) { toast('Nincs szabad bájt az M-területen.', 'err'); renderEditor(); return; }
    mutate(() => { cfg.enabled = true; cfg.byte = byte; setSysTags(defs, byte); });
    toast((kind === 'sys' ? `Rendszermemória: MB${byte} – FirstScan, AlwaysTRUE …` : `Órajel-memória: MB${byte} – Clock_10Hz … Clock_0.5Hz`) + ' felvéve. A programban a változóválasztóban érhetők el (a változótáblában rejtve).', 'ok', 6000);
  }
  function setSysByte(kind, v) {
    const d = S.project.device;
    const cfg = kind === 'sys' ? d.sysMem : d.clockMem;
    const b = Math.max(0, Math.min(1023, Math.round(+v)));
    if (!cfg || isNaN(b)) return;
    mutate(() => { cfg.byte = b; if (cfg.enabled) setSysTags(kind === 'sys' ? SYS_TAGS() : CLK_TAGS(), b); });
  }
  // Haladó beállítások (Studio 0.6.3): összecsukható rész a ritkán állított (rendszer-)címeknek; újrarajzoláskor nyitva marad
  function advBox(key, title, ...kids) {
    const o = S.advOpen || (S.advOpen = new Set());
    return h('details', { class: 'adv', 'data-adv': key, open: o.has(key), ontoggle: (e) => { if (e.target.open) o.add(key); else o.delete(key); } }, h('summary', {}, title), ...kids);
  }
  // rendszercím a haladó részben: alapból automatikus (nem írható), „Fix cím” jelölővel kézi
  function fixAddrRow(attr, label, title, value, ph, fixed, setFixed, setValue) {
    return [h('label', { title }, label),
      h('span', { class: 'adv-addr' },
        h('input', { [attr.k]: attr.v, value: value || '', placeholder: ph, disabled: !fixed, title: fixed ? 'Fix cím: a Studio nem mozdítja el.' : 'Automatikus: magától az első szabad helyre kerül, ütközéskor áthelyeződik. Kézi címhez jelöld be a „Fix cím”-et.', onchange: (e) => setValue(e.target.value.trim()) }),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', [attr.k + 'fix']: attr.v, checked: !!fixed, onchange: (e) => setFixed(e.target.checked) }), ' Fix cím'))];
  }
  // ---------- TáltosNet-interfész (Studio 0.10.0; TIA: PROFINET-interfész [X1] → Ethernet-címek) ----------
  // IP-cím, alhálózati maszk, router és eszköznév a projektben – a programmal együtt töltődik a PLC-re (fw 0.8.0).
  // „Közvetlenül az eszközön”: a PLC a saját beállítását tartja (DHCP vagy online kiosztás: PLC → IP-cím és eszköznév kiosztása).
  function netIfSection(p) {
    const d = p.device, n = T.netIfOf(d), sol = S.sol;
    const set = (patch) => mutate(() => { d.netIf = Object.assign(T.netIfOf(d), patch); });
    const errs = S.compiled && S.project === p ? S.compiled.errors.concat(S.compiled.warnings).filter((e) => e.netIf) : [];
    const ipIn = (f, ph, dis) => h('input', { 'data-nif': f, value: n[f] || '', placeholder: ph, disabled: !!dis, maxlength: 15, style: { width: '140px' },
      onchange: (e) => { const v = e.target.value.trim(); if (v && !T.IPV4_RE.test(v)) { toast(`Érvénytelen cím: ${v} (pl. 192.168.0.1)`, 'err'); renderEditor(); return; } set({ [f]: v }); } });
    const proj = n.ipMode === 'project';
    const sn = T.subnetById(sol, n.subnet);
    const subnetSel = h('select', { 'data-nif': 'subnet', onchange: (e) => joinSubnet(p, e.target.value) },
      h('option', { value: '', selected: !n.subnet }, 'nincs hálózatba kötve'),
      T.subnetsOf(sol).map((x) => h('option', { value: x.id, selected: x.id === n.subnet }, x.name)),
      h('option', { value: '+new' }, '+ Új alhálózat hozzáadása'));
    const radio = (v, label) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'nif-mode-' + p.id, 'data-nif': 'mode-' + v, checked: n.ipMode === v, onchange: () => set({ ipMode: v, ip: v === 'project' && !n.ip ? T.freePlcIp(sol, p, n.subnet) : n.ip }) }), ' ', label);
    const netTxt = proj && T.IPV4_RE.test(n.ip) && T.maskBits(n.mask) > 0 ? `${T.intToIp((T.ipToInt(n.ip) & T.ipToInt(n.mask)) >>> 0)}/${T.maskBits(n.mask)}` : '';
    return h('div', { class: 'syscard', id: 'netif-card' },
      h('h4', {}, 'TáltosNet-interfész [X1] – Ethernet-/WiFi-címek'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'Mint az ipari PLC-knél: az IP-címet, a maszkot és az eszköznevet a projektben adod meg, és a programmal együtt töltődik a PLC-re (firmware 0.8.0-tól). Ugyanabban az alhálózatban két eszköznek nem lehet azonos a címe – ezt a fordító ellenőrzi.'),
      h('div', { class: 'devform' },
        h('label', { title: 'Az alhálózat (TIA: PN/IE_1) összeköti a hálózati interfészeket; az Eszközök és hálózatok nézetben zöld vonal.' }, 'Alhálózat'), subnetSel,
        T.hasEth(d) ? h('label', { title: 'Melyik porton él az interfész, vagyis hová tartozik az itt megadott IP-cím. A másik port, ha használod, DHCP-vel kap címet.' }, 'Port') : null,
        T.hasEth(d) ? h('select', { 'data-nif': 'medium', onchange: (e) => set({ medium: e.target.value }) }, h('option', { value: 'eth', selected: n.medium === 'eth' }, 'Ethernet (vezetékes)'), h('option', { value: 'wifi', selected: n.medium !== 'eth' }, 'WiFi')) : null,
        h('label', {}, 'IP-protokoll'), h('div', { class: 'nif-modes' },
          radio('project', 'IP-cím beállítása a projektben'),
          proj ? h('div', { class: 'devform nif-ip' },
            h('label', {}, 'IP-cím'), ipIn('ip', '192.168.0.1'),
            h('label', {}, 'Alhálózati maszk'), ipIn('mask', '255.255.255.0'),
            h('label', { class: 'chk', title: 'Ha a partner más alhálózatban van (pl. az iskolai hálózat másik szegmensében), a router továbbítja a csomagokat.' }, h('input', { type: 'checkbox', 'data-nif': 'gwOn', checked: n.gwOn, onchange: (e) => set({ gwOn: e.target.checked }) }), ' Router használata'),
            ipIn('gw', n.gwOn ? '192.168.0.254' : '', !n.gwOn),
            netTxt ? h('span', { class: 'hint', style: { gridColumn: '1 / -1' } }, `Hálózat: ${netTxt}` + (sn ? ` · ${sn.name}` : '')) : null) : null,
          radio('device', 'IP-cím közvetlenül az eszközön (DHCP vagy online kiosztás)')),
        h('label', { title: 'Tetszőleges elnevezés (kisbetű, szám, kötőjel): ezen a néven látszik az elérhető eszközök között, ez a saját WiFi-hálózat neve, és mDNS-en <név>.local. A partnereket a Studio az IP-cím alapján címzi.' }, 'Eszköznév'),
        h('span', { class: 'nif-name' },
          h('input', { 'data-nif': 'host', value: d.host || '', maxlength: 32, onchange: (e) => { const v = e.target.value.trim().toLowerCase(); if (!T.HOST_RE.test(v)) { toast('Az eszköznév csak kisbetű, szám és kötőjel lehet (pl. szerelo-allomas-1).', 'err'); renderEditor(); return; } mutate(() => { d.host = v; }); } }),
          h('label', { class: 'chk', title: 'Bejelölve az eszköznév a letöltéssel kerül a PLC-re (és ott online nem írható át). Kikapcsolva a PLC a saját nevét tartja (online kiosztás).' },
            h('input', { type: 'checkbox', 'data-nif': 'nameMode', checked: n.nameMode === 'project', onchange: (e) => set({ nameMode: e.target.checked ? 'project' : 'device' }) }), ' Eszköznév beállítása a projektben'))),
      errs.length ? h('div', {}, errs.map((e) => h('p', { class: 'cat-warn' }, e.msg))) : null);
  }
  // a PLC alhálózathoz kötése; ütköző (vagy más hálózatú) IP-nél a Studio az alhálózat első szabad címét ajánlja (TIA is így tesz)
  function joinSubnet(p, id) {
    const sol = S.sol;
    mutate(() => {
      let sid = id;
      if (id === '+new') sid = T.addSubnet(sol).id;
      const n = p.device.netIf = T.netIfOf(p.device);
      n.subnet = sid;
      if (sid && n.ipMode === 'project') {
        const others = T.subnetMembers(sol, sid).filter((x) => x !== p).map((x) => T.plcIpOf(x.device)).filter(Boolean);
        const ref = T.subnetMembers(sol, sid).find((x) => x !== p && T.plcIpOf(x.device));
        const bad = others.indexOf(n.ip) >= 0 || (ref && !T.sameSubnet(n.ip, T.plcIpOf(ref.device), T.netIfOf(ref.device).mask));
        if (bad) { const nip = T.freePlcIp(sol, p, sid); if (nip) { log('info', `${p.device.name}: új IP-cím a(z) ${T.subnetById(sol, sid).name} alhálózatban: ${nip} (a régi ${n.ip} ütközött vagy más hálózatba esett).`); n.ip = nip; if (ref) n.mask = T.netIfOf(ref.device).mask; } }
      }
    });
  }
  function sysClockSection(d) {
    const sm = d.sysMem || { enabled: false, byte: 1 }, cm = d.clockMem || { enabled: false, byte: 0 };
    const row = (kind, cfg, title, bits) => h('div', { class: 'sysmem' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-sysen': kind, checked: !!cfg.enabled, onchange: (e) => toggleSysMem(kind, e.target.checked) }), h('b', {}, title)),
      cfg.enabled ? h('span', { 'data-sysaddr': kind, title: cfg.fixed ? 'Fix cím (a haladó beállításokban)' : 'Automatikus cím' }, `%MB${cfg.byte} ${cfg.fixed ? '(fix)' : '(automatikus)'}`) : null,
      cfg.enabled ? advBox('sys-' + kind, 'Haladó',
        h('span', {}, 'Cím: %MB'), h('input', { type: 'number', min: 0, max: 1023, value: cfg.byte, 'data-sysbyte': kind, disabled: !cfg.fixed, style: { width: '70px' }, title: cfg.fixed ? 'Fix cím: a Studio nem mozdítja el.' : 'Automatikus: az első szabad bájt, ütközéskor magától áthelyeződik. Kézi címhez jelöld be a „Fix cím”-et.', onchange: (e) => setSysByte(kind, e.target.value) }),
        h('label', { class: 'chk', title: 'Bejelölve a címet te adod meg, és a Studio nem mozdítja el.' }, h('input', { type: 'checkbox', 'data-sysfix': kind, checked: !!cfg.fixed, onchange: (e) => mutate(() => { if (e.target.checked) cfg.fixed = true; else delete cfg.fixed; }) }), ' Fix cím')) : null,
      cfg.enabled ? h('div', { class: 'sysbits' }, bits.map((n, i) => h('span', {}, h('code', {}, `%M${cfg.byte}.${i}`), ' ', n))) : null);
    return h('div', { class: 'syscard' },
      h('h4', {}, 'Rendszer- és órajel-memória'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'Engedélyezéskor a bitek névvel bekerülnek a PLC-változók közé. A címet a Studio osztja ki (az első szabad bájt, ütközéskor magától áthelyeződik, a változók követik) – átírni a „Haladó” részben lehet.'),
      row('sys', sm, 'Rendszermemória-bájt', T.SYS_BITS.map((x) => x[0])),
      row('clk', cm, 'Órajel-memória-bájt', T.CLOCK_BITS));
  }
  // ---------- Pontos idő és időszinkronizálás (Studio 0.14.0, fw 0.12.0) ----------
  const TZ_LIST = [[-720, ''], [-660, ''], [-600, 'Hawaii'], [-540, 'Alaszka'], [-480, 'Csendes-óceáni idő (Los Angeles, Vancouver)'], [-420, 'Hegyvidéki idő (Denver)'],
    [-360, 'Középidő (Chicago, Mexikóváros)'], [-300, 'Keleti idő (New York, Toronto)'], [-240, 'Atlanti idő (Halifax)'], [-210, 'Új-Fundland'], [-180, 'Buenos Aires, Brazília'],
    [-120, ''], [-60, 'Azori-szigetek'], [0, 'Nyugat-európai idő (London, Lisszabon)'], [60, 'Közép-európai idő (Budapest, Bécs, Berlin, Pozsony)'],
    [120, 'Kelet-európai idő (Bukarest, Kijev, Athén, Helsinki)'], [180, 'Moszkva, Isztambul, Rijád'], [210, 'Teherán'], [240, 'Dubaj, Baku'], [270, 'Kabul'], [300, 'Taskent, Karacsi'],
    [330, 'India (Új-Delhi, Mumbai)'], [345, 'Katmandu'], [360, 'Almati, Dakka'], [390, 'Rangun'], [420, 'Bangkok, Jakarta'], [480, 'Peking, Szingapúr, Perth'], [540, 'Tokió, Szöul'],
    [570, 'Adelaide'], [600, 'Sydney, Melbourne'], [660, 'Salamon-szigetek'], [720, 'Auckland, Fidzsi'], [780, 'Tonga'], [840, 'Line-szigetek']];
  const TZ_EU = { dst: true, dstOff: 60, start: [3, 5, 1, 2, 0], end: [10, 5, 1, 3, 0] };
  const tzRules = (off) => ([0, 60, 120].indexOf(off) >= 0 ? TZ_EU : off === -60 ? { dst: true, dstOff: 60, start: [3, 5, 1, 0, 0], end: [10, 5, 1, 1, 0] }
    : [-480, -420, -360, -300, -240, -210, -540].indexOf(off) >= 0 ? { dst: true, dstOff: 60, start: [3, 2, 1, 2, 0], end: [11, 1, 1, 2, 0] }
    : off === 600 || off === 570 ? { dst: true, dstOff: 60, start: [10, 1, 1, 2, 0], end: [4, 1, 1, 3, 0] }
    : off === 720 ? { dst: true, dstOff: 60, start: [9, 5, 1, 2, 0], end: [4, 1, 1, 3, 0] } : { dst: false, dstOff: 60, start: TZ_EU.start, end: TZ_EU.end });
  const tzText = (off) => { const a = Math.abs(off); return `UTC ${off < 0 ? '−' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
  const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  const WEEKS = ['első', 'második', 'harmadik', 'negyedik', 'utolsó'];
  const WDAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
  function clockSection(d) {
    const c = T.clockCfgOf(d);
    const set = (o) => mutate(() => { d.clock = Object.assign(T.clockCfgOf(d), o); });
    const errs = T.checkClockCfg(c);
    const sel = (key, list, cur, on, first) => h('select', { 'data-clk': key, onchange: (e) => on(+e.target.value) }, list.map((t, i) => h('option', { value: i + (first || 0), selected: i + (first || 0) === cur }, t)));
    const rule = (nm, r) => h('span', { class: 'clk-rule', 'data-clkrule': nm },
      sel(nm + '-w', WEEKS, r[1], (v) => { const x = r.slice(); x[1] = v; set({ [nm]: x }); }, 1),
      sel(nm + '-d', WDAYS, r[2], (v) => { const x = r.slice(); x[2] = v; set({ [nm]: x }); }, 1),
      sel(nm + '-m', MONTHS, r[0], (v) => { const x = r.slice(); x[0] = v; set({ [nm]: x }); }, 1),
      h('span', {}, ' '), sel(nm + '-h', Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ':00'), r[3], (v) => { const x = r.slice(); x[3] = v; set({ [nm]: x }); }));
    const ntpIn = (i) => h('input', { 'data-clk': 'ntp' + i, value: c.ntpServers[i], placeholder: i ? '' : 'pl. 192.168.0.1', maxlength: 15, disabled: !c.ntp, style: { width: '130px' },
      onchange: (e) => { const v = e.target.value.trim(); const x = c.ntpServers.slice(); x[i] = v; set({ ntpServers: x }); } });
    return h('div', { class: 'syscard', id: 'clock-card' },
      h('h4', {}, 'Pontos idő'),
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'A CPU órája UTC-ben (rendszeridő) jár; a helyi időt (RD_LOC_T) az itt megadott időzóna és nyári időszámítás adja. A lapnak nincs elemes órája: tápkimaradás után az óra 2012-01-01-ről indul, amíg a Studio (PLC → Idő beállítása), az NTP vagy a program (WR_SYS_T) be nem állítja.'),
      h('div', { class: 'devform' },
        h('label', {}, 'Helyi idő – időzóna'),
        h('select', { 'data-clk': 'tz', onchange: (e) => { const off = +e.target.value; set(Object.assign({ off }, tzRules(off))); } },
          TZ_LIST.some((z) => z[0] === c.off) ? null : h('option', { value: c.off, selected: true }, tzText(c.off)),
          TZ_LIST.map(([off, nm]) => h('option', { value: off, selected: off === c.off }, `(${tzText(off)})` + (nm ? ' ' + nm : '')))),
        h('label', {}, 'Nyári időszámítás'),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-clk': 'dst', checked: c.dst, onchange: (e) => set({ dst: e.target.checked }) }), ' Nyári időszámítás engedélyezése'),
        c.dst ? h('label', {}, 'Eltolás') : null,
        c.dst ? h('span', {}, h('input', { type: 'number', 'data-clk': 'dstOff', min: 0, max: 120, step: 15, value: c.dstOff, style: { width: '70px' }, onchange: (e) => set({ dstOff: Math.round(+e.target.value) || 0 }) }), ' perc') : null,
        c.dst ? h('label', { title: 'Helyi téli időben' }, 'Nyári idő kezdete') : null, c.dst ? rule('start', c.start) : null,
        c.dst ? h('label', { title: 'Helyi nyári időben' }, 'Nyári idő vége') : null, c.dst ? rule('end', c.end) : null),
      h('h5', {}, 'Időszinkronizálás (NTP)'),
      h('div', { class: 'devform' },
        h('label', {}, 'NTP'),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-clk': 'ntp', checked: c.ntp, onchange: (e) => set({ ntp: e.target.checked }) }), ' Idő szinkronizálása NTP-kiszolgálóval'),
        h('label', {}, 'Kiszolgálók (IP-cím)'), h('span', { class: 'clk-ntp' }, [0, 1, 2].map(ntpIn)),
        h('label', {}, 'Frissítési idő'),
        h('span', {}, h('input', { type: 'number', 'data-clk': 'ntpInt', min: 10, max: 86400, value: c.ntpIntervalS, disabled: !c.ntp, style: { width: '90px' }, onchange: (e) => set({ ntpIntervalS: Math.round(+e.target.value) || 10 }) }), ' s')),
      c.ntp ? h('p', { class: 'hint' }, 'Az NTP csak akkor működik, ha a PLC meglévő hálózathoz kapcsolódik (WiFi-állomásként vagy Etherneten), és a kiszolgáló onnan elérhető. A firmware legfeljebb 15 s-onként kérdez.') : null,
      errs.length ? h('div', {}, errs.map((m) => h('p', { class: 'cat-warn' }, 'Pontos idő: ' + m))) : null);
  }
  // PLC → Idő beállítása (TIA: Online és diagnosztika → Funkciók → Idő beállítása): a PLC órája, beállítás a számítógép idejéről vagy kézzel
  async function timeDialog() {
    const sim = S.target === 'sim';
    if (sim ? !(S.sim && S.sim.vm) : !S.link) { toast(sim ? 'Előbb tölts le programot a szimulátorba.' : 'Nincs online kapcsolat.', 'err'); return; }
    if (!sim && S.plc && T.versionLess(S.plc.firmware, '0.12.0')) { toast('Az óra kezeléséhez 0.12.0-s vagy újabb firmware kell (most: ' + S.plc.firmware + ').', 'err', 6000); return; }
    const p2 = (v) => String(v).padStart(2, '0');
    const fmt = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`; };
    const SRC = ['nincs beállítva', 'Studio', 'NTP', 'program (WR_SYS_T / WR_LOC_T)', 'a rendszerórából (újraindulás előtt beállítva)'];
    const plcUtc = h('b', { id: 'tm-plc-utc' }), plcLoc = h('b', { id: 'tm-plc-loc' }), pcLoc = h('b', { id: 'tm-pc' }), src = h('span', { id: 'tm-src', class: 'hint' });
    const usePc = h('input', { type: 'checkbox', id: 'tm-usepc', checked: true });
    const dIn = h('input', { type: 'date', id: 'tm-date', disabled: true }), tIn = h('input', { type: 'time', id: 'tm-time', step: 1, disabled: true });
    usePc.onchange = () => { dIn.disabled = tIn.disabled = usePc.checked; };
    const msg = h('p', { class: 'hint', id: 'tm-msg' });
    let tz = null, last = null;
    const read = async () => {
      if (sim) { const vm = S.sim.vm, u = vm.clockUtc(Math.floor(performance.now())); tz = vm.tz; return { utc: u, local: T.tzLocal(vm.tz, u), src: 1, ntp: 0 }; }
      return S.link.timeGet();
    };
    const refresh = async () => {
      try {
        const t = await read(); last = t;
        plcUtc.textContent = fmt(t.utc) + ' UTC'; plcLoc.textContent = fmt(t.local) + (t.dst ? ' (nyári idő)' : '');
        src.textContent = sim ? 'Szimulátor: induláskor a számítógép ideje.' : 'Forrás: ' + (SRC[t.src] || '?') + (t.ntp === 1 ? ' · NTP: várakozás a kiszolgálóra' : t.ntp === 2 ? ` · NTP: szinkronban (${t.ntpAgeS} s-a)` : '');
        if (!tz && t.off !== undefined) tz = { off: t.off };
      } catch (e) { msg.textContent = 'Az óra nem olvasható: ' + e.message; }
      const n = new Date(); pcLoc.textContent = `${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())} ${p2(n.getHours())}:${p2(n.getMinutes())}:${p2(n.getSeconds())}`;
      if (!dIn.value && last) { const l = new Date(last.local); dIn.value = `${l.getUTCFullYear()}-${p2(l.getUTCMonth() + 1)}-${p2(l.getUTCDate())}`; tIn.value = `${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}:${p2(l.getUTCSeconds())}`; }
    };
    const apply = h('button', { class: 'btn pri', id: 'tm-apply', onclick: async () => {
      let utc;
      if (usePc.checked) utc = Date.now();
      else {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dIn.value), q = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(tIn.value);
        if (!m || !q) { msg.textContent = 'Adj meg dátumot és időt.'; return; }
        const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +q[1], +q[2], +(q[3] || 0));
        // helyi (a PLC időzónája szerinti) idő → UTC: az eltolás a megadott pillanatban (nyári idő is)
        const z = sim ? S.sim.vm.tz : T.clockCfgOf(S.project.device);
        utc = local - z.off * 60000;
        if (T.tzIsDst(z, utc - (z.dst ? z.dstOff * 60000 : 0))) utc -= z.dstOff * 60000;
      }
      try {
        if (sim) S.sim.vm.setClock(utc, Math.floor(performance.now()));
        else await S.link.timeSet(utc);
        log('ok', `${S.project.device.name}: a CPU órája beállítva (${fmt(utc)} UTC).`);
        msg.textContent = 'Beállítva.';
        await refresh();
      } catch (e) { msg.textContent = 'Nem sikerült: ' + e.message; }
    } }, 'Alkalmazás');
    const body = h('div', { class: 'tm-dlg' },
      h('div', { class: 'devform' },
        h('label', {}, 'A CPU ideje (helyi)'), plcLoc,
        h('label', {}, 'Rendszeridő'), plcUtc,
        h('label', {}, 'A számítógép ideje'), pcLoc),
      src,
      h('h5', {}, 'Beállítás'),
      h('label', { class: 'chk' }, usePc, ' A számítógép idejének átvétele'),
      h('div', { class: 'devform' }, h('label', {}, 'Dátum (helyi)'), dIn, h('label', {}, 'Idő (helyi)'), tIn),
      h('div', { style: { marginTop: '8px' } }, apply), msg);
    let timer = null;
    await modal('Idő beállítása – ' + S.project.device.name + (sim ? ' (szimulátor)' : ''), body, [{ label: 'Bezárás', value: null }], {
      onOpen: () => { refresh(); timer = setInterval(refresh, 1000); },
    });
    clearInterval(timer);
  }
  function freeGpio(prof) { const d = S.project.device, used = new Set(d.pins.map((p) => +p.gpio).concat([...T.busPinsOf(d, T.rtuUsed(S.sol, S.project)).keys()])); return prof.gpios.find((g) => !used.has(g) && !prof.reserved[g] && prof.strapping.indexOf(g) < 0 && !(prof.bootNoise && prof.bootNoise[g])) || prof.gpios[0]; }
  function nextPinAddr(kind) {
    const used = new Set(S.project.device.pins.map((p) => p.addr));
    if (kind === 'AI') { for (let o = 2; o < 64; o += 2) if (!used.has('%IW' + o)) return '%IW' + o; return '%IW2'; }
    const L = kind === 'DO' ? 'Q' : 'I';
    for (let i = 0; i < 16; i++) { const a = `%${L}${i >> 3}.${i & 7}`; if (!used.has(a)) return a; }
    return `%${L}0.0`;
  }

  // ==================================================================
  // Megfigyelőtábla
  // ==================================================================
  function addWatchTable() {
    mutate(() => S.project.watch.push({ name: 'Megfigyelőtábla_' + (S.project.watch.length + 1), rows: [] }));
    openTab('watch:' + (S.project.watch.length - 1));
  }
  function renderWatchEditor(ed, wi) {
    const w = S.project.watch[wi];
    if (!w) return;
    const syms = symCtxFor(null);
    const fmts = ['DEC', 'HEX', 'BIN', 'Bool', 'Time'];
    const setRow = (i, f, v, rerender) => { S.undo.push(snapUndo()); S.redo = []; w.rows[i][f] = v; afterChange({ render: false }); if (rerender) renderEditor(); };
    const rows = w.rows.map((r, i) => {
      const o = T.parseOperand(r.op, syms);
      const isIOBit = !o.error && o.kind === 'mem' && o.type === T.T.BOOL && (o.area === 0 || o.area === 1);
      return h('tr', { class: (o.error ? 'bad' : '') + (r.force ? ' forced' : ''), title: o.error || '' },
        h('td', { class: 'num' }, i + 1),
        h('td', {}, withSuggest(h('input', { value: r.op, onchange: (e) => setRow(i, 'op', normalizeOperand(e.target.value, 'op'), true) }))),
        h('td', { style: { padding: '0 6px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--muted)' } }, o.error ? '' : o.kind === 'mem' ? o.addr : 'állandó'),
        h('td', { style: { padding: '0 6px', fontSize: '12px', color: 'var(--muted)' } }, o.error ? '' : T.TYPE_NAME[o.type]),
        h('td', {}, h('select', { onchange: (e) => setRow(i, 'fmt', e.target.value) }, fmts.map((f) => h('option', { value: f, selected: f === r.fmt }, f === 'DEC' ? 'Alapértelmezett' : f)))),
        h('td', { class: 'val', 'data-wval': i }),
        h('td', {}, h('input', { value: r.modify || '', placeholder: o.type === T.T.BOOL ? 'TRUE / FALSE' : 'érték', onchange: (e) => setRow(i, 'modify', e.target.value.trim()) })),
        h('td', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!r.mod, title: 'Módosítás kijelölése', onchange: (e) => setRow(i, 'mod', e.target.checked) })),
        h('td', { class: 'chk' }, isIOBit ? h('input', { type: 'checkbox', checked: !!r.force, title: 'Kényszerítés (csak I/Q bitek)', onchange: (e) => setRow(i, 'force', e.target.checked, true) }) : null),
        h('td', { class: 'act' }, h('button', { class: 'del', onclick: () => mutate(() => w.rows.splice(i, 1)) }, '✕')));
    });
    const newRow = h('tr', { class: 'new' }, h('td', { class: 'num' }, '+'), h('td', { colspan: 9 }, withSuggest(h('input', { placeholder: '<Új sor – változónév vagy cím, pl. "Start" vagy %MW10>', onchange: (e) => {
      const v = normalizeOperand(e.target.value, 'op'); if (!v) return;
      e.target.value = '';   // egy beírás = egy sor
      mutate(() => w.rows.push({ op: v, fmt: 'DEC', modify: '' }));
    } }))));
    ed.append(
      h('div', { class: 'edbar' },
        h('input', { value: w.name, style: { fontWeight: 700, color: 'var(--heading)', border: '1px solid transparent', padding: '3px 6px', borderRadius: '4px' }, onchange: (e) => mutate(() => { w.name = e.target.value.trim() || w.name; }) }),
        h('div', { class: 'tsep' }),
        h('button', { class: 'tb' + (S.monitor ? ' active' : ''), html: IC.monitor + '<span>Megfigyelés</span>', onclick: toggleMonitor }),
        h('button', { class: 'tb', html: svgI('<path d="M4 20l4-1 11-11-3-3L5 16z"/>') + '<span>Kijelöltek módosítása most</span>', onclick: () => modifyNow(w) }),
        h('button', { class: 'tb', html: svgI('<path d="M12 3v18M5 10l7-7 7 7"/>') + '<span>Kényszerítés alkalmazása</span>', onclick: () => applyForces(w) }),
        h('button', { class: 'tb', html: svgI('<path d="M5 5l14 14M19 5L5 19"/>') + '<span>Kényszerítések megszüntetése</span>', onclick: () => clearForces(w) }),
        h('div', { class: 'grow' }),
        h('button', { class: 'tb', html: IC.trash + '<span>Tábla törlése</span>', onclick: async () => { if (await confirmBox('Megfigyelőtábla törlése', `Törlöd: ${w.name}?`, 'Törlés')) { closeTab('watch:' + wi); mutate(() => S.project.watch.splice(wi, 1)); } } })),
      h('div', { class: 'tblwrap' }, sortT(h('table', { class: 'grid' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Név / cím'), h('th', {}, 'Cím'), h('th', {}, 'Típus'), h('th', {}, 'Formátum'), h('th', {}, 'Megfigyelt érték'), h('th', {}, 'Módosító érték'), h('th', {}, h('span', { title: 'Módosításra kijelölve' }, '✎')), h('th', {}, 'Kényszerítés'), h('th', {}))),
        h('tbody', {}, rows, newRow)), 'watch:' + w.name)),
      h('div', { class: 'tblwrap hint' }, 'Módosítás: írd be az új értéket, pipáld ki a ✎ oszlopban, majd „Kijelöltek módosítása most”. Kényszerítés: bemenet/kimenet bitekre; a módosító érték (TRUE/FALSE) lesz a kényszerített érték – a PLC addig tartja, amíg meg nem szünteted.'));
    updateValueCells();
  }

  // ==================================================================
  // Kereszthivatkozások és programinformáció (Studio 0.11.0 – TIA: Cross-references, Program info)
  // ==================================================================
  const XREF_ACCESS = { R: 'Olvasás', W: 'Írás', RW: 'Olvasás és írás', call: 'Hívás' };
  // a kijelölt elem „fő” operandusa (a kereszthivatkozás szűrőjéhez)
  function xrefTextOf(el) {
    if (!el) return '';
    if (el.t === 'C' || el.t === 'O') { const cd = el.t === 'O' ? T.COILS[el.k] || {} : {}; if (cd.timer || cd.timerRef) return el.inst || ''; if (cd.label || cd.noOp || el.k === 'NOT') return ''; return String(el.op || '').trim(); }
    if (el.t === 'B') {
      if (el.k === 'CALL') return el.block || '';
      if (el.inst) return el.inst;
      const d = boxDefOf(el); if (!d) return '';
      const pins = el.pins || {};
      for (const p of [d.top].concat(d.out || [], d.in || [])) if (p && pins[p.n] && String(pins[p.n]).trim()) return String(pins[p.n]).trim();
    }
    return '';
  }
  function compiledForInfo() {
    if (!S.compiled) { try { recompile(); } catch (e) { /* a fordítási hibák a naplóban */ } }
    return S.compiled;
  }
  function openXref(filter) { S.xrefFilter = filter || ''; S.xrefOpen = null; openTab('xref'); }
  function openProgInfo(tab) { S.pinfoTab = tab || S.pinfoTab || 'calls'; openTab('pinfo'); }
  // csoportok: kulcs → { name, addr, type, refs[] }; a szűrő a névben, címben és az operandus szövegében keres
  function xrefGroups(filter) {
    const c = compiledForInfo();
    const refs = T.crossRefs(S.project, c);
    const map = new Map();
    for (const r of refs) {
      const key = r.kind === 'mem' && r.local ? r.blockId + '|' + r.key : r.key;
      if (!map.has(key)) map.set(key, { key, kind: r.kind, name: r.name, addr: r.addr, type: r.type, area: r.area, offset: r.offset, bit: r.bit, size: r.size, local: r.local, refs: [] });
      const g = map.get(key);
      if (!g.name.startsWith('"') && r.name.startsWith('"')) g.name = r.name;
      g.refs.push(r);
    }
    if (S.xrefUnused) {
      const used = new Set(refs.filter((r) => r.kind === 'mem' && !r.local).map((r) => r.key));
      for (const t of S.project.tags) {
        const a = T.parseAddress(t.addr); const ty = T.TYPE_BY_NAME[t.type];
        if (!a || !ty || !t.name) continue;
        const sz = T.TYPE_SIZE[ty] || 0, key = `${a.area}:${a.offset}:${sz ? '-' : a.bit}:${sz}`;
        if (!used.has(key) && !map.has(key)) map.set(key, { key, kind: 'mem', name: '"' + t.name + '"', addr: a.text, type: t.type, area: a.area, offset: a.offset, bit: a.bit, size: sz, refs: [] });
      }
    }
    const f = String(filter || '').trim().toLowerCase().replace(/^"|"$/g, '');
    let list = Array.from(map.values());
    if (f) list = list.filter((g) => [g.name, g.addr].concat(g.refs.map((r) => r.as)).some((x) => String(x || '').toLowerCase().replace(/"/g, '').indexOf(f) >= 0));
    const ord = (g) => (g.kind === 'block' ? 900 : g.kind === 'inst' ? 800 : g.local ? 700 : g.area === undefined ? 600 : g.area);
    list.sort((a, b) => (ord(a) - ord(b)) || ((a.offset || 0) - (b.offset || 0)) || ((a.bit || 0) - (b.bit || 0)) || String(a.name).localeCompare(String(b.name)));
    return list;
  }
  function xrefWarn(g) {
    // ugyanazt a bitet több tekercs is írja (TIA: többszörös hozzárendelés)
    const coils = g.refs.filter((r) => r.access === 'W' && g.kind === 'mem' && !g.size);
    return coils.length > 1 ? `${coils.length} helyen írja a program` : '';
  }
  function renderXref(ed) {
    if (!S.xrefOpenSet) S.xrefOpenSet = new Set();
    const list = xrefGroups(S.xrefFilter);
    const locText = (r) => `${r.block} [${r.blockType}${r.blockNum}] H${r.net + 1}`;
    const rows = [];
    for (const g of list) {
      const open = S.xrefOpenSet.has(g.key) || !!S.xrefFilter;
      const w = xrefWarn(g);
      rows.push(h('tr', { class: 'xr-obj' + (g.refs.length ? '' : ' unused'), 'data-xkey': g.key },
        h('td', { class: 'tw-cell' }, g.refs.length ? h('button', { class: 'tw', onclick: () => { if (S.xrefOpenSet.has(g.key)) S.xrefOpenSet.delete(g.key); else S.xrefOpenSet.add(g.key); renderEditor(); } }, open ? '▾' : '▸') : ''),
        h('td', { class: 'xr-name' }, g.name + (g.local ? ` (${g.refs[0].block})` : '')),
        h('td', { class: 'num' }, g.refs.length || '–'),
        h('td', {}, g.refs.length ? '' : 'Nincs használva'),
        h('td', {}, ''), h('td', {}, ''),
        h('td', { class: 'mono' }, g.addr || ''),
        h('td', {}, g.type || ''),
        h('td', { class: 'warn' }, w ? '⚠ ' + w : '')));
      if (open) for (const r of g.refs) rows.push(h('tr', { class: 'xr-ref', 'data-xref': r.elem },
        h('td', {}), h('td', {}),
        h('td', {}),
        h('td', {}, h('a', { href: '#', class: 'xr-loc', onclick: (e) => { e.preventDefault(); gotoMessage({ blockId: r.blockId, network: r.net, elem: r.elem }); } }, locText(r))),
        h('td', {}, XREF_ACCESS[r.access] || r.access),
        h('td', { class: 'mono' }, r.as),
        h('td', {}), h('td', {}), h('td', {})));
    }
    const fin = h('input', { id: 'xref-filter', value: S.xrefFilter || '', placeholder: 'Szűrés: név vagy cím (pl. "Start", %Q0.0, MW10)', style: { width: '320px' } });
    fin.addEventListener('input', () => { S.xrefFilter = fin.value; const pos = fin.selectionStart; renderEditor(); const n = $('#xref-filter'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
    ed.append(
      h('div', { class: 'edbar' },
        h('b', { style: { color: 'var(--heading)' } }, 'Kereszthivatkozások – ' + S.project.device.name),
        h('div', { class: 'tsep' }), fin,
        h('label', { class: 'chk-l' }, h('input', { type: 'checkbox', id: 'xref-unused', checked: !!S.xrefUnused, onchange: (e) => { S.xrefUnused = e.target.checked; renderEditor(); } }), ' Használaton kívüli PLC-változók is'),
        h('div', { class: 'grow' }),
        h('button', { class: 'tb', onclick: () => { list.forEach((g) => S.xrefOpenSet.add(g.key)); renderEditor(); } }, 'Mind kibontása'),
        h('button', { class: 'tb', onclick: () => { S.xrefOpenSet.clear(); renderEditor(); } }, 'Mind összecsukása'),
        h('button', { class: 'tb', onclick: () => { S.compiled = null; renderEditor(); } }, 'Frissítés')),
      h('div', { class: 'tblwrap' }, sortT(h('table', { class: 'grid xref-t', id: 'xref-table' },
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Objektum'), h('th', {}, 'Darab'), h('th', {}, 'Hely'), h('th', {}, 'Elérés'), h('th', {}, 'Mint'), h('th', {}, 'Cím'), h('th', {}, 'Típus'), h('th', {}, 'Megjegyzés'))),
        h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: 9, class: 'hint' }, S.xrefFilter ? 'Nincs találat.' : 'A program még nem hivatkozik változóra.'))])), 'xref', { only: ['Objektum', 'Darab', 'Cím', 'Típus', 'Megjegyzés'], child: '.xr-ref' })),
      h('div', { class: 'tblwrap hint' }, 'A hely nevére kattintva a szerkesztő a hivatkozó hálózatra ugrik. A kereszthivatkozást a programban egy elem jobb klikkes menüjéből vagy az F11 billentyűvel is megnyithatod.'));
  }

  // Hívási struktúra: OB-k → hívott FC/FB-k (példány-DB-vel), rekurzívan; a hívás helye (hálózat)
  function callStructure() {
    const p = S.project;
    const byName = new Map(p.blocks.map((b) => [b.name.toLowerCase(), b]));
    const callsOf = (b) => {
      const out = [];
      (b.networks || []).forEach((n, ni) => T.walk(n.root, (el) => { if (el.t === 'B' && el.k === 'CALL') { const cb = byName.get(String(el.block || '').toLowerCase()); out.push({ cb, name: el.block, inst: el.inst, net: ni, elem: el.id }); } }));
      return out;
    };
    const called = new Set();
    for (const b of p.blocks) if (b.type !== 'DB') for (const c of callsOf(b)) if (c.cb) called.add(c.cb.id);
    const roots = sortedBlocks().filter((b) => b.type === 'OB').concat(sortedBlocks().filter((b) => (b.type === 'FC' || b.type === 'FB') && !called.has(b.id)));
    return { roots, callsOf };
  }
  function renderProgInfo(ed) {
    const tab = S.pinfoTab || 'calls';
    const c = compiledForInfo();
    const tabs = [['calls', 'Hívási struktúra'], ['assign', 'Kiosztási lista'], ['res', 'Erőforrások']];
    const body = h('div', { class: 'tblwrap' });
    if (tab === 'calls') {
      const { roots, callsOf } = callStructure();
      const rows = [];
      const walkB = (b, depth, via, path) => {
        const loop = path.has(b.id);
        rows.push(h('tr', { class: 'cs-row' },
          h('td', { style: { paddingLeft: 6 + depth * 18 + 'px' } }, (depth ? '└ ' : '') + blockLabel(b) + (via && via.inst ? `, ${via.inst}` : '') + (loop ? ' (rekurzió!)' : '')),
          h('td', {}, via ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); gotoMessage({ blockId: via.from.id, network: via.net, elem: via.elem }); } }, `${via.from.name} H${via.net + 1}`) : ''),
          h('td', {}, b.type === 'OB' ? (b.number === 1 ? 'Főciklus' : b.number === 100 ? 'Indítás' : 'Szervezőblokk') : b.type === 'FB' ? 'Funkcióblokk' : 'Függvény'),
          h('td', {}, b.comment || '')));
        if (loop || depth > 15) return;
        const np = new Set(path); np.add(b.id);
        for (const cl of callsOf(b)) {
          if (!cl.cb) { rows.push(h('tr', {}, h('td', { style: { paddingLeft: 6 + (depth + 1) * 18 + 'px', color: 'var(--err)' } }, '└ ' + cl.name + ' (nem létezik)'), h('td', {}), h('td', {}), h('td', {}))); continue; }
          walkB(cl.cb, depth + 1, { from: b, net: cl.net, elem: cl.elem, inst: cl.inst }, np);
        }
      };
      roots.forEach((b) => walkB(b, 0, null, new Set()));
      body.append(h('table', { class: 'grid', id: 'calls-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Hívási struktúra'), h('th', {}, 'Hely'), h('th', {}, 'Fajta'), h('th', {}, 'Megjegyzés'))), h('tbody', {}, rows)));
    } else if (tab === 'assign') {
      body.append(assignmentView(c));
    } else {
      const img = c && c.image ? c.image.length : 0;
      const row = (n, used, max, unit) => h('tr', {}, h('td', {}, n), h('td', { class: 'num' }, used === null ? '–' : used + ' ' + (unit || 'bájt')), h('td', { class: 'num' }, max ? max + ' ' + (unit || 'bájt') : ''),
        h('td', {}, max && used !== null ? h('div', { class: 'res-bar' }, h('i', { style: { width: Math.min(100, Math.round(used * 100 / max)) + '%' } })) : ''), h('td', { class: 'num' }, max && used !== null ? Math.round(used * 100 / max) + ' %' : ''));
      body.append(h('table', { class: 'grid', id: 'res-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Erőforrás'), h('th', {}, 'Használt'), h('th', {}, 'Rendelkezésre áll'), h('th', {}), h('th', {}))),
        h('tbody', {},
          row('Programkép (betöltési memória)', c ? img : null, T.maxImageOf(S.project.device)),
          row('Kód', c ? c.codeSize : null, null),
          row('Adatblokkok (D)', c ? c.dSize : null, T.AREA_SIZE[T.AREA.D]),
          row('Bitmemória (M) – legmagasabb használt bájt', c ? c.maxM : null, T.AREA_SIZE[T.AREA.M]),
          row('Rejtett példánymemória (OB/FC)', c ? c.xSize : null, T.AREA_SIZE[T.AREA.X]),
          row('Bemenetek (I)', null, T.AREA_SIZE[T.AREA.I]), row('Kimenetek (Q)', null, T.AREA_SIZE[T.AREA.Q]),
          row('Blokkok száma', S.project.blocks.length, null, 'db'))),
        c && !c.ok ? h('p', { class: 'hint' }, 'A program fordítása hibás – az értékek az utolsó sikeres fordításéi lehetnek.') : null);
    }
    ed.append(
      h('div', { class: 'edbar' }, h('b', { style: { color: 'var(--heading)' } }, 'Programinformáció – ' + S.project.device.name), h('div', { class: 'tsep' }),
        ...tabs.map(([k, l]) => h('button', { class: 'tb' + (k === tab ? ' active' : ''), 'data-pitab': k, onclick: () => { S.pinfoTab = k; renderEditor(); } }, l)),
        h('div', { class: 'grow' }), h('button', { class: 'tb', onclick: () => { S.compiled = null; renderEditor(); } }, 'Frissítés')),
      body);
  }
  // Kiosztási lista (TIA: Assignment list): bájtonként a 8 bit és a B/W/D elérés
  function assignmentView(c) {
    const a = T.assignmentList(S.project, c);
    const pinBits = { I: new Set(), Q: new Set() };
    for (const pn of (S.project.device && S.project.device.pins) || []) { const pa = T.parseAddress(pn.addr || ''); if (pa && (pa.area === 0 || pa.area === 1) && !pa.width) pinBits[pa.area ? 'Q' : 'I'].add(pa.offset * 8 + pa.bit); }
    const area = S.assignArea || 'I';
    const m = a[area];
    const bytes = new Set(m.keys());
    if (area !== 'M') for (const v of pinBits[area]) bytes.add(v >> 3);
    const list = Array.from(bytes).sort((x, y) => x - y);
    const head = h('tr', {}, h('th', {}, 'Bájt'), ...[7, 6, 5, 4, 3, 2, 1, 0].map((i) => h('th', {}, String(i))), h('th', {}, 'B/W/D'), h('th', {}, 'PLC-változók'));
    const rows = list.map((b) => {
      const e = m.get(b) || { bits: Array.from({ length: 8 }, () => ({})), byte: { sizes: new Set() }, tags: [], sys: '' };
      const cells = [7, 6, 5, 4, 3, 2, 1, 0].map((i) => {
        const x = e.bits[i], hw = area !== 'M' && pinBits[area].has(b * 8 + i);
        const cls = (x.r || x.w ? 'used' : '') + (hw ? ' hw' : '');
        return h('td', { class: 'as-bit ' + cls, title: (hw ? 'Lábhoz rendelt bemenet/kimenet. ' : '') + (x.w ? 'Írja a program. ' : '') + (x.r ? 'Olvassa a program.' : '') }, x.w ? '■' : x.r ? '□' : hw ? '·' : '');
      });
      const sz = Array.from(e.byte.sizes || []).sort().map((z) => ({ 1: 'B', 2: 'W', 4: 'D' }[z])).join(' ');
      return h('tr', { 'data-abyte': b }, h('td', { class: 'mono' }, `%${area}B${b}`), ...cells, h('td', { class: 'mono' + (sz ? ' used' : '') }, sz),
        h('td', {}, (e.sys ? e.sys + (e.tags.length ? ', ' : '') : '') + Array.from(new Set(e.tags)).join(', ')));
    });
    return h('div', {},
      h('div', { class: 'seg', style: { margin: '6px 0' } }, ...['I', 'Q', 'M'].map((L) => h('button', { class: 'tb' + (L === area ? ' active' : ''), 'data-aarea': L, onclick: () => { S.assignArea = L; renderEditor(); } }, { I: 'Bemenetek (I)', Q: 'Kimenetek (Q)', M: 'Bitmemória (M)' }[L]))),
      sortT(h('table', { class: 'grid assign-t', id: 'assign-table' }, h('thead', {}, head), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: 11, class: 'hint' }, 'Ezen a területen nincs foglalt cím.'))])), 'assign', { only: ['Bájt', 'PLC-változók'] }),
      h('p', { class: 'hint' }, '■ = a program írja, □ = a program csak olvassa, · = lábhoz rendelt, de a program nem használja. A B/W/D oszlop a bájtos, szavas és duplaszavas elérést mutatja.'));
  }
  function onlineReady() {
    if (S.target === 'sim') { if (!S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba.', 'err'); return false; } return true; }
    if (!S.link) { toast('Nincs kapcsolat a PLC-vel.', 'err'); return false; }
    return true;
  }
  async function writeOperand(o, v) {
    if (o.type === T.T.BOOL) {
      if (S.target === 'sim') S.sim.vm.setBit(o.area, o.offset, o.bit, v);
      else await S.link.writeBit(o.area, o.offset, o.bit, v);
    } else {
      const bytes = T.encodeValue(o.type, v);
      if (S.target === 'sim') bytes.forEach((b, i) => { S.sim.vm.mem[o.area][o.offset + i] = b; });
      else {
        try { await S.link.write(o.area, o.offset, bytes); }
        catch (e) {   // a 0.16.4 előtti firmware csak az I, Q és M területet engedte írni
          if (o.area === T.AREA.D && /Hibás paraméter/.test(e.message)) throw new Error('adatblokk változójának módosításához 0.16.4-es vagy újabb firmware kell a PLC-n.');
          throw e;
        }
      }
    }
  }
  async function modifyNow(w) {
    if (!onlineReady()) return;
    const syms = symCtxFor(null);
    let n = 0;
    try {
      for (const r of w.rows) {
        if (!r.mod) continue;
        const o = T.parseOperand(r.op, syms);
        if (o.error || o.kind !== 'mem') continue;
        const v = T.parseValueFor(r.modify, o.type);
        if (v === null) { toast(`Érvénytelen módosító érték: ${r.op} = ${r.modify}`, 'err'); continue; }
        await writeOperand(o, v); n++;
      }
      toast(n ? `${n} érték módosítva.` : 'Nincs kijelölt (✎) sor érvényes értékkel.', n ? 'ok' : '');
      log('info', `Megfigyelőtábla: ${n} érték módosítva.`);
    } catch (e) { toast('Módosítási hiba: ' + e.message, 'err'); }
  }
  function forceKey(o) { return o.area + '|' + o.offset + '|' + o.bit; }
  // a szerkesztőben jelzett kényszerítések (szimulátorban a VM-ből, PLC-n a saját nyilvántartásunkból)
  function activeForces() {
    if (S.target === 'sim') {
      const vm = S.sim.vm; if (!vm) return null;
      const m = new Map();
      for (const a of [0, 1]) vm.forceMask[a].forEach((mask, off) => { for (let b = 0; b < 8; b++) if (mask & (1 << b)) m.set(a + '|' + off + '|' + b, (vm.forceVal[a][off] >> b) & 1); });
      return m;
    }
    return S.link ? S.forces : null;
  }
  // Kényszerítés közvetlenül a programszerkesztőből (jobb klikk az érintkezőn/tekercsen)
  async function forceFromEditor(opText, mode) {
    if (!onlineReady()) return;
    const o = T.parseOperand(opText, symCtxFor(block()));
    if (o.error || o.kind !== 'mem' || o.type !== T.T.BOOL || o.area > 1) { toast('Kényszeríteni csak bemeneti/kimeneti bitet lehet (%I, %Q).', 'err'); return; }
    try {
      await setForce(o, mode);
      const what = (o.tag ? '"' + o.tag + '" ' : '') + o.addr;
      if (mode) { log('warn', `Kényszerítés: ${what} = ${mode === 2 ? 1 : 0}`); toast(`${what} kényszerítve: ${mode === 2 ? 1 : 0}. Megszüntetés: jobb klikk → Kényszerítés megszüntetése, vagy Online eszközök → Kényszerítések törlése.`, 'ok', 6000); }
      else { log('info', `Kényszerítés megszüntetve: ${what}`); toast(`${what}: kényszerítés megszüntetve.`, 'ok'); }
      refreshEditorLive(true);
    } catch (e) { toast('Kényszerítési hiba: ' + e.message, 'err'); }
  }
  async function setForce(o, mode) {
    if (mode === 0) S.forces.delete(forceKey(o)); else S.forces.set(forceKey(o), mode === 2 ? 1 : 0);
    if (S.target === 'sim') {
      const vm = S.sim.vm;
      const bit = 1 << o.bit;
      if (mode === 0) vm.forceMask[o.area][o.offset] &= ~bit;
      else { vm.forceMask[o.area][o.offset] |= bit; if (mode === 2) vm.forceVal[o.area][o.offset] |= bit; else vm.forceVal[o.area][o.offset] &= ~bit; }
    } else await S.link.force(o.area, o.offset, o.bit, mode);
  }
  async function applyForces(w) {
    if (!onlineReady()) return;
    const syms = symCtxFor(null);
    let n = 0;
    try {
      for (const r of w.rows) {
        const o = T.parseOperand(r.op, syms);
        if (o.error || o.kind !== 'mem' || o.type !== T.T.BOOL || o.area > 1) continue;
        if (r.force) { const v = T.parseValueFor(r.modify || 'FALSE', T.T.BOOL); await setForce(o, v ? 2 : 1); n++; }
        else await setForce(o, 0);
      }
      toast(n ? `${n} bit kényszerítve.` : 'Kényszerítések frissítve.', 'ok');
      log('warn', `Kényszerítés aktív: ${n} bit.`);
    } catch (e) { toast('Kényszerítési hiba: ' + e.message, 'err'); }
  }
  async function clearForces(w) {
    if (!onlineReady()) return;
    try {
      if (S.target === 'sim') { S.sim.vm.forceMask[0].fill(0); S.sim.vm.forceMask[1].fill(0); } else await S.link.forceClear();
      S.forces.clear();
      refreshEditorLive(true);
      if (w) mutate(() => w.rows.forEach((r) => { r.force = false; }));
      toast('Minden kényszerítés megszüntetve.', 'ok');
      log('info', 'Kényszerítések megszüntetve.');
    } catch (e) { toast('Hiba: ' + e.message, 'err'); }
  }

  // ==================================================================
  // Alsó panel: tulajdonságok / info / diagnosztika
  // ==================================================================
  function renderInsp() {
    const el = $('#insp');
    // a görgetési pozíció megmarad, ha ugyanazt a fület rajzoljuk újra (pl. a ciklusszám frissítésekor)
    keepScrolls(el, () => renderInspBody(el), el.dataset.tab === S.insp);
  }
  function renderInspBody(el) {
    el.innerHTML = '';
    const errs = S.compiled ? S.compiled.errors.length : 0, warns = S.compiled ? S.compiled.warnings.length : 0;
    const tabs = h('div', { class: 'tabs2' },
      h('button', { class: S.insp === 'props' ? 'on' : '', onclick: () => { S.insp = 'props'; renderInsp(); } }, 'Tulajdonságok'),
      h('button', { class: S.insp === 'info' ? 'on' : '', onclick: () => { S.insp = 'info'; renderInsp(); } }, `Info${errs ? ' (' + errs + ' hiba)' : ''}`),
      h('button', { class: S.insp === 'diag' ? 'on' : '', onclick: () => { S.insp = 'diag'; renderInsp(); } }, 'Diagnosztika'));
    const body = h('div', { class: 'ibody' });
    if (S.insp === 'props') {
      body.append(S.project ? propsPanel() : h('div', { class: 'hint' }, 'Nincs kijelölés.'));
      if (activeRo()) for (const x of body.querySelectorAll('input, select, textarea')) x.disabled = true;
    }
    else if (S.insp === 'info') {
      for (const e of S.solErrs) body.append(h('div', { class: 'msg err', onclick: () => { if (e.plc) { activatePlc(e.plc); openTab('device'); } } }, h('span', { class: 'ic' }, '✕'), h('span', { class: 't' }, 'Projekt'), h('span', {}, e.msg)));
      if (!S.project) body.append(h('div', { class: 'msg info' }, h('span', { class: 'ic' }, 'i'), h('span', {}, plcs().length ? 'Válassz ki egy PLC-t a projektnavigátorban.' : 'A projektben még nincs eszköz – Új eszköz hozzáadása.')));
      if (S.compiled) {
        body.append(h('div', { class: 'msg ' + (errs ? 'err' : 'ok') }, h('span', { class: 'ic' }, errs ? '✕' : '✓'),
          h('span', {}, errs ? `Fordítás: ${errs} hiba, ${warns} figyelmeztetés.` : `Fordítás rendben – ${warns} figyelmeztetés · programkép ${S.compiled.image.length} bájt · ${S.compiled.instances.length} példány · CRC ${S.compiled.crc.toString(16).toUpperCase().padStart(8, '0')}`)));
        for (const e of S.compiled.errors) body.append(msgRow('err', e));
        for (const e of S.compiled.warnings) body.append(msgRow('warn', e));
      }
      if (S.hmiC) {
        const he = S.hmiC.errors.length;
        body.append(h('div', { class: 'msg ' + (he ? 'err' : 'ok') }, h('span', { class: 'ic' }, he ? '✕' : '✓'), h('span', {}, he ? `HMI: ${he} hiba.` : `HMI rendben – ${S.hmiC.model.screens.length} képernyő, ${S.hmiC.tags.length} változó (${S.hmiC.tags.filter((t) => t.w).length} írható).`)));
        for (const e of S.hmiC.errors) body.append(msgRow('err', e));
        for (const e of S.hmiC.warnings) body.append(msgRow('warn', e));
      }
      for (const { d, hc } of S.panelC || []) {
        const he = hc.errors.length;
        body.append(h('div', { class: 'msg ' + (he ? 'err' : 'ok') }, h('span', { class: 'ic' }, he ? '✕' : '✓'), h('span', {}, he ? `${d.name} (HMI-panel): ${he} hiba – a panel nem tölthető le.` : `${d.name} (HMI-panel) rendben – ${hc.model.screens.length} képernyő, ${hc.tags.length} változó (${hc.tags.filter((t) => t.w).length} írható).`)));
        // a hibák a fordítás figyelmeztetései között is ott vannak (a panel nevével) – itt nem ismételjük
      }
      if (S.log.length) body.append(h('div', { style: { margin: '8px 0 4px', color: 'var(--muted)', fontWeight: 600 } }, 'Napló'));
      for (const l of S.log.slice(0, 60)) body.append(h('div', { class: 'msg ' + l.type }, h('span', { class: 'ic' }, { err: '✕', warn: '!', ok: '✓', info: 'i' }[l.type] || 'i'), h('span', { class: 't' }, l.t), h('span', {}, l.msg)));
    } else body.append(S.project ? diagPanel() : h('div', { class: 'hint' }, 'Nincs aktív PLC.'));
    el.append(tabs, body);
    el.dataset.tab = S.insp;
  }
  function msgRow(kind, e) {
    return h('div', { class: 'msg ' + kind, onclick: () => gotoMessage(e) }, h('span', { class: 'ic' }, kind === 'err' ? '✕' : '!'), h('span', { class: 't' }, e.block || ''), h('span', {}, e.msg));
  }
  function gotoMessage(e) {
    if (e.where === 'hmi') { if (e.screen) openTab('hmi:' + e.screen); return; }
    if (e.where === 'udt' && e.udtId) { openTab('udt:' + e.udtId); return; }
    if (e.where === 'tag') { S.tagsTab = 'tags'; openTab('tags'); setTimeout(() => { const r = $(`#editor tr[data-row="${e.index}"] input`); if (r) r.focus(); }, 30); return; }
    if (e.where === 'device') { openTab('device'); return; }
    if (e.blockId && !(e.network !== undefined)) { const b = blockById(e.blockId); if (b) openTab(blockTab(b)); return; }
    if (e.network !== undefined) {
      const b = (e.blockId && blockById(e.blockId)) || mainBlock();
      openTab(blockTab(b));
      S.sel = { net: e.network, ids: e.elem ? [e.elem] : [] };
      renderEditor();
      const nb = $(`#editor .network[data-net="${e.network}"]`);
      if (nb) nb.scrollIntoView({ block: 'center' });
    }
  }
  function propsPanel() {
    const el = selectedElement();
    if (inCodeEditor() && S.sel.net >= 0 && !el) {
      const net = block().networks[S.sel.net];
      if (!net) return h('div', { class: 'hint' }, 'Nincs kijelölés.');
      return h('div', { class: 'props' },
        h('label', {}, 'Hálózat'), h('b', {}, `${S.sel.net + 1}. hálózat`),
        h('label', {}, 'Cím'), h('input', { value: net.title || '', onchange: (e) => mutate(() => { net.title = e.target.value; }) }),
        h('label', {}, 'Ugrási címke'), h('input', { value: net.label || '', maxlength: 4, onchange: (e) => mutate(() => { net.label = e.target.value.trim().toUpperCase(); }) }),
        h('label', {}, 'Megjegyzés'), h('textarea', { rows: 2, onchange: (e) => mutate(() => { net.comment = e.target.value; }) }, net.comment || ''));
    }
    if (!el || el.t === 'S') return h('div', { class: 'hint' }, 'Jelölj ki egy elemet a programszerkesztőben a tulajdonságai megtekintéséhez.');
    if (el.t === 'P') return h('div', { class: 'hint' }, `Párhuzamos ág (${el.branches.length} ággal). Az ágak elejét és végét a sarkuknál lévő körrel húzhatod át egy zölddel jelölt pontra; új ágat két pont között egérrel húzhatsz, vagy Shift+F8 (nyitás) és Shift+F9 (zárás).`);
    const rows = [];
    const ni = S.sel.net;
    const field = (label, key, ph) => {
      const inp = h('input', { value: fieldGet(el, key), placeholder: ph || '', onchange: (e) => { const v = normalizeOperand(e.target.value, key); let adapted = null; mutate(() => { fieldSet(el, key, v); adapted = adaptBoxType(el, key, v); }, { keepEditor: true }); if (adapted) { toast(adapted, 'ok', 5000); renderEditor(); } maybeDefineTag(ni, el.id, key, v); } });
      rows.push(h('label', {}, label), key === 'n' || key === 'inst' ? inp : withSuggest(inp, expectedType(el, key)));
    };
    if (el.t === 'C') {
      rows.push(h('label', {}, 'Utasítás'), h('select', { onchange: (e) => mutate(() => { el.k = e.target.value; }, { keepEditor: false }) }, Object.entries(T.CONTACTS).map(([k, d]) => h('option', { value: k, selected: k === el.k }, d.sym + '  ' + d.desc))));
      if (el.k !== 'NOT') field('Operandus', 'op', 'pl. "Start" vagy %I0.0');
      if (T.CONTACTS[el.k].mem) field('Élbit (memória)', 'mem', 'üres = automatikus');
    } else if (el.t === 'O') {
      rows.push(h('label', {}, 'Utasítás'), h('select', { onchange: (e) => mutate(() => {
        el.k = e.target.value;
        if (T.COILS[el.k].timer) { if (!el.inst) prepareNew(el); if (!el.pt) el.pt = 'T#1s'; }
      }) }, Object.entries(T.COILS).map(([k, d]) => h('option', { value: k, selected: k === el.k }, d.sym + '  ' + d.desc))));
      const d = T.COILS[el.k];
      if (d.label) field('Ugrási címke', 'op', 'pl. L1');
      else if (d.timer) { field('Időzítő példánya', 'inst'); field('Idő (PT)', 'pt', 'pl. T#5s'); }
      else if (d.pt) { field('Időzítő példánya', 'inst', 'pl. IEC_Timer_0_DB vagy #IEC_Timer_0_Instance'); field('Időtartam (PT)', 'pt', 'pl. T#5s'); }
      else if (d.timerRef) field('Nullázandó időzítő példánya', 'inst', 'pl. IEC_Timer_0_DB');
      else if (!d.noOp) field('Operandus', 'op', 'pl. "Motor" vagy %Q0.0');
      if (d.mem) field('Élbit (memória)', 'mem', 'üres = automatikus');
      if (d.count) field('Bitek száma (N)', 'n');
    } else if (el.t === 'B' && el.k === 'CALL') {
      const d = callDef(el);
      rows.push(h('label', {}, 'Hívott blokk'), h('b', {}, d.missing ? `${el.block} (nem létezik!)` : blockLabel(d.block)));
      if (d.inst) rows.push(h('label', {}, 'Példány-DB'), h('select', { onchange: (e) => mutate(() => { el.inst = e.target.value; }) }, fbInstances(d.block).map((x) => h('option', { selected: x.name === el.inst }, x.name))));
      for (const p of d.in) field(p.n + ' (' + p.t + ', bemenet)', 'pin:' + p.n);
      for (const p of d.out) field(p.n + ' (' + p.t + ', kimenet)', 'pin:' + p.n);
    } else if (el.t === 'B') {
      const b = boxDefOf(el);
      rows.push(h('label', {}, 'Utasítás'), h('b', {}, b.title + '  –  ' + b.desc));
      if (b.varPins) rows.push(h('label', {}, b.varPins.what), h('input', { type: 'number', min: b.varPins.min, max: b.varPins.max, value: b.n, 'data-varpins': '1',
        onchange: (e) => mutate(() => { el.n = Math.max(b.varPins.min, Math.min(b.varPins.max, parseInt(e.target.value, 10) || b.varPins.def)); }) }));
      if (el.k === 'CALCULATE') {
        const chk = T.parseCalc(el.expr, b.n, (el.dt || b.dt) === 'Real');
        rows.push(h('label', {}, 'Képlet (OUT :=)'), h('input', { value: el.expr || '', 'data-expr': '1', spellcheck: 'false', placeholder: 'pl. (IN1 + IN2) * 2',
          onchange: (e) => mutate(() => { el.expr = e.target.value.trim(); }) }));
        if (chk.error) rows.push(h('label', {}, ''), h('span', { class: 'err' }, chk.error));
      }
      if (el.k === 'SWITCH') for (let i = 0; i < b.n; i++) {
        rows.push(h('label', {}, `${i}. összehasonlítás (K … IN${i})`), h('select', { 'data-swcmp': i, onchange: (e) => mutate(() => {
          const c = Array.from({ length: b.n }, (_, j) => (Array.isArray(el.cmps) && el.cmps[j]) || '==');
          c[i] = e.target.value; el.cmps = c;
        }) }, T.SWITCH_CMPS.map((c) => h('option', { selected: c === ((Array.isArray(el.cmps) && el.cmps[i]) || '==') }, c))));
      }
      if (b.dtypes) rows.push(h('label', {}, b.dt2types ? 'Forrás típusa' : 'Adattípus'), h('select', { onchange: (e) => mutate(() => { el.dt = e.target.value; }) }, b.dtypes.map((t) => h('option', { selected: t === (el.dt || b.dt) }, t))));
      if (b.dt2types) rows.push(h('label', {}, 'Cél típusa'), h('select', { onchange: (e) => mutate(() => { el.dt2 = e.target.value; }) }, b.dt2types.map((t) => h('option', { selected: t === (el.dt2 || b.dt2) }, t))));
      if (b.inst) field('Példány (instance)', 'inst');
      for (const p of T.boxOperandPins(b)) field((p.label ? p.n + ' ' + p.label : p.n) + (p.t === 'Label' ? ' (ugrási címke)' : '') + (p.opt ? ' (opcionális)' : ''), 'pin:' + p.n);
      if (b.remote) rows.push(h('label', {}, 'Konfiguráció'), h('span', { class: 'pgp-row' },
        h('button', { class: 'btn', id: 'pgp-open', title: 'Partner, hálózat, kapcsolat-azonosító (ID) – a kapcsolat a PLC kapcsolattáblájába kerül', onclick: () => pgParamsDialog(el, 'conn') }, 'Kapcsolati paraméterek…'),
        h('button', { class: 'btn', id: 'pgp-open-blk', title: 'A távoli és a saját terület megadása mezőkben – a P#-mutatót a Studio rakja össze', onclick: () => pgParamsDialog(el, 'blk') }, 'Blokkparaméterek…')));
    }
    const key = el.t === 'B' ? el.k : null;
    const help = key ? BOX_HELP[key] : el.t === 'O' && T.COILS[el.k] && (T.COILS[el.k].timer || T.COILS[el.k].timerRef) ? COIL_HELP[el.k] : null;
    return h('div', { class: 'props' }, rows, help ? h('div', { class: 'desc' }, help) : null);
  }
  const COIL_HELP = {
    TON: 'Időzítő tekercsként: az áramút (RLO) a TON bemenete, a példány a fölötte megadott név. Az eredményt érintkezővel olvasd: "Példány".Q, az eltelt időt "Példány".ET-vel.',
    TOF: 'Kikapcsolás-késleltetés tekercsként. Az eredmény: "Példány".Q, az eltelt idő: "Példány".ET.',
    TP: 'Impulzus tekercsként. Az eredmény: "Példány".Q, az eltelt idő: "Példány".ET.',
    TONR: 'Tároló bekapcsolás-késleltetés tekercsként; nullázni a -(RT)- tekerccsel lehet. Az eredmény: "Példány".Q.',
    RT: 'Ha az áramút 1, a megadott időzítő példányát nullázza (ET = 0, Q = 0).',
    PT: 'Ha az áramút 1, az alul megadott időtartamot a fölötte megadott időzítő-példány PT tagjába írja (a futó időzítés az új idővel folytatódik). Csak látható példánnyal (példány-DB vagy multipéldány) működik.',
  };
  const BOX_HELP = {
    TON: 'Ha IN felfut, az időzítő elindul; Q akkor lesz 1, ha IN folyamatosan 1 legalább PT ideig. ET az eltelt idő.',
    TOF: 'IN=1 esetén Q azonnal 1. IN lefutása után Q még PT ideig 1 marad.',
    TP: 'IN felfutó élére Q pontosan PT ideig 1 (újraindítás nélkül).',
    TONR: 'Tároló bekapcsolás-késleltetés: az idő összeadódik több IN szakaszon át; R nullázza.',
    CTU: 'CU felfutó élére CV eggyel nő; R nullázza. Q = (CV >= PV).',
    CTD: 'CD felfutó élére CV eggyel csökken; LD betölti PV-t. Q = (CV <= 0).',
    CTUD: 'Fel-le számláló: CU növel, CD csökkent, R nulláz, LD betölt. QU = (CV >= PV), QD = (CV <= 0).',
    NORM_X: 'OUT = (VALUE − MIN) / (MAX − MIN) – az értéket 0,0..1,0 közé normálja.',
    SCALE_X: 'OUT = VALUE × (MAX − MIN) + MIN – a 0,0..1,0 értéket a kívánt tartományba skálázza.',
    MOVE: 'EN=1 esetén IN értékét OUT1-be másolja.',
    SR: 'Flip-flop: S beállít, R1 töröl – törlés az erősebb.',
    CALCULATE: 'A képletben IN1..INn a bemenetek; műveletek: + − * / MOD ** és zárójel; függvények: ABS, SQR, SQRT, EXP, LN, SIN, COS, TAN, ASIN, ACOS, ATAN, FRAC, TRUNC, MIN(a, b), MAX(a, b). Egész típusnál túlcsorduláskor vagy nullával osztáskor ENO = 0. A bemenetek száma fent állítható.',
    EXPT: 'OUT = IN1 az IN2-edik hatványon (Real). Érvénytelen eredménynél (pl. negatív alap tört kitevővel) ENO = 0.',
    OK: 'Akkor vezet, ha az IN érvényes, véges Real-szám (nem NaN és nem végtelen).',
    NOT_OK: 'Akkor vezet, ha az IN érvénytelen Real-érték (NaN vagy végtelen) – pl. egy hibás osztás eredménye.',
    MOVE_BLK: 'COUNT darab elemet másol az IN címtől kezdve az OUT címtől kezdve (tömbök helyett folytonos memóriaterület, pl. IN = %MW10, OUT = "Adat".Puffer). Ha a terület kilógna a memóriából, nem másol, ENO = 0.',
    UMOVE_BLK: 'Mint a MOVE_BLK; itt nincs megszakítás, így a kettő azonosan működik.',
    FILL_BLK: 'Az IN értéket COUNT-szor egymás után beírja az OUT címtől kezdve (pl. puffer nullázása).',
    UFILL_BLK: 'Mint a FILL_BLK; itt nincs megszakítás, így a kettő azonosan működik.',
    SWAP: 'Megfordítja a bájtok sorrendjét (Word: 16#1234 → 16#3412) – pl. más bájtsorrendű eszközök adataihoz.',
    SEL: 'G = 0 esetén IN0, G = 1 esetén IN1 kerül az OUT-ra.',
    MUX: 'A K-adik bemenet (IN0, IN1, …) kerül az OUT-ra. Ha K kívül esik, az ELSE (ha be van kötve) és ENO = 0. A bemenetek száma fent állítható.',
    DEMUX: 'Az IN értéke a K-adik kimenetre kerül, a többi kimenet nem változik. Ha K kívül esik, az ELSE kapja, és ENO = 0.',
    DECO: 'Az OUT-ban csak az IN-edik bit lesz 1 (Byte-nál 0..7, Word-nél 0..15, DWord-nél 0..31).',
    ENCO: 'Az IN legalacsonyabb 1-es bitjének sorszáma kerül az OUT-ra; ha IN = 0, akkor OUT = 0 és ENO = 0.',
    JMP_LIST: 'EN = 1 esetén a K-adik DEST lábon megadott címkéjű hálózatra ugrik. Ha K-hoz nincs cél, a következő hálózattal folytatja.',
    SWITCH: 'K-t sorban összeveti az IN0, IN1, … értékekkel (az összehasonlítás fajtája fent állítható), és az első teljesülő DEST címkéjére ugrik; ha egyik sem, az ELSE címkére.',
    RE_TRIGR: 'Újraindítja a ciklusidő-felügyeletet: a hosszú programrész után ettől számít újra a beállított legnagyobb ciklusidő.',
    STP: 'EN = 1 esetén a CPU a ciklus végén STOP állapotba vált (a kimenetek kikapcsolnak), mintha a Studióból állítottad volna le.',
    EXP: 'OUT = e az IN-ediken.', LN: 'OUT = ln(IN); IN ≤ 0 esetén ENO = 0.', FRAC: 'Az IN törtrésze (pl. 2,75 → 0,75; −1,5 → −0,5).',
    SIN: 'A szög radiánban: fok × 3,14159 / 180.', COS: 'A szög radiánban: fok × 3,14159 / 180.', TAN: 'A szög radiánban: fok × 3,14159 / 180.',
    ASIN: 'Eredmény radiánban; |IN| > 1 esetén ENO = 0.', ACOS: 'Eredmény radiánban; |IN| > 1 esetén ENO = 0.', ATAN: 'Eredmény radiánban.',
    RS: 'Flip-flop: R töröl, S1 beállít – beállítás az erősebb.',
  };
  // ---------- Diagnosztikai napló (tesztüzem, fw 0.3.4) ----------
  // Online kapcsolat alatt a Studio másodpercenként mintát vesz (ciklusidő, állapot, ugrások…), 2 s-onként letölti
  // a PLC eseménynaplóját, és mindezt egy JSON-fájlba menti, amiből a hibák utólag elemezhetők.
  // Laponként külön gyűjtés (MAC-cím, régi firmware-nél lapka + gépnév szerint): két felváltva csatlakoztatott PLC eseményei ne keveredjenek.
  const newDg = () => ({ events: [], samples: [], nextSeq: null, lost: 0, start: null, lastFetch: 0, reboots: 0, lastUp: 0, board: null });
  const DGS = new Map();
  let DG = newDg();   // a most (vagy legutóbb) csatlakoztatott lapé
  async function dgSelect(link, info) {
    let ni = null;
    if (!T.versionLess(info.firmware, '0.3.0')) { try { ni = await link.netInfo(); } catch (e) { /* nem olvasható: a lapka típusa dönt */ } }
    const mac = ni && /[1-9a-f]/.test(ni.mac) ? ni.mac : null;
    const key = mac || info.chip + '|' + (ni ? ni.host : '');
    if (!DGS.has(key)) DGS.set(key, newDg());
    DG = DGS.get(key);
    DG.board = { lapka: info.chip, mac, gepnev: ni ? ni.host : null, eszkoz: S.project ? S.project.device.name : null };
  }
  const leHex = (c) => [0, 8, 16, 24].map((sh) => ((c >>> sh) & 255).toString(16).padStart(2, '0')).join('');   // u32 (LE) → a bájtok hexában
  const RESET_REASONS = { 0: 'ismeretlen', 1: 'bekapcsolás', 2: 'külső reset (EN gomb)', 3: 'szoftveres újraindítás', 4: 'összeomlás (panic)', 5: 'megszakítás-watchdog', 6: 'feladat-watchdog', 7: 'egyéb watchdog', 8: 'mélyalvásból', 9: 'tápfeszültség-esés (brownout)', 10: 'SDIO', 11: 'USB', 12: 'JTAG', 13: 'eFuse', 14: 'tápzavar', 15: 'CPU-lefagyás' };
  const NET_ST = ['ki', 'kapcsolódik', 'kapcsolódva', 'saját hálózat'];
  const i8 = (v) => ((v & 255) << 24) >> 24;
  const DG_WHY = { 1: 'WiFi-átkapcsolás közben', 2: 'időhiba-OB (OB80) futott', 3: 'remanens mentés közben' };
  // időpont egy korábbi futásban, az akkori indulástól: „az akkori indulás után 57 min 32,241 s-mal”
  function runAt(ms) {
    const m = Math.floor(ms / 60000), hr = Math.floor(m / 60);
    return 'az akkori indulás után ' + (hr ? hr + ' h ' : '') + (m ? m % 60 + ' min ' : '') + (ms % 60000 / 1000).toLocaleString('hu-HU', { minimumFractionDigits: 3 }) + ' s-mal';
  }
  function dgText(e) {
    switch (e.type) {
      case 1: return 'Indulás – oka: ' + (RESET_REASONS[e.a] || e.a);
      case 2: return 'CPU-állapot: ' + (['STOP', 'RUN', 'HIBA'][e.a] || e.a) + (e.b === 1 ? ' (STP utasítás)' : '');
      case 3: { const dl = (e.d - e.c) | 0;
        if (e.a === 1) return `Rendszeróra-ugrás (esp_timer): vissza ${Math.abs(dl / 1000).toLocaleString('hu-HU')} ms – az óravédő visszaállította`;
        return `Rendszeróra-ugrás: ${dl < 0 ? 'vissza' : 'előre'} ${Math.abs(dl / 1000).toLocaleString('hu-HU')} ms (micros ${e.c} → ${e.d}) – kiszűrve`; }
      case 4: return `Hosszú ciklus: ${(e.c / 1000).toFixed(1)} ms (határ ${e.d / 1000} ms)` + (DG_WHY[e.a] ? ' – ' + DG_WHY[e.a] : '') + `, WiFi: ${NET_ST[e.b] || e.b}`;
      case 5: return `A loop ${(e.c / 1000).toFixed(1)} ms-ig nem futott` + (DG_WHY[e.a] ? ` (${DG_WHY[e.a]})` : '') + `, WiFi: ${NET_ST[e.b] || e.b}`;
      case 6: return 'WiFi: ' + ({ 1: `kapcsolódva, IP ${[e.c >>> 24, (e.c >> 16) & 255, (e.c >> 8) & 255, e.c & 255].join('.')}, jel ${i8(e.b)} dBm`, 2: 'kapcsolat megszakadt', 3: 'saját hálózat bekapcsolva', 4: 'saját hálózat kikapcsolva', 5: `saját hálózaton ${e.b} eszköz`, 6: 'keresés indul', 7: `keresés kész: ${e.b === 0xFFFF ? 'sikertelen' : e.b + ' hálózat'}, ${e.c} ms`, 8: `beállítás alkalmazva (jelzők 0x${e.b.toString(16)})`, 9: 'saját hálózat indítása SIKERTELEN',
        10: e.b === 1 ? `IP-cím a projektből: ${[e.c >>> 24, (e.c >> 16) & 255, (e.c >> 8) & 255, e.c & 255].join('.')}` : 'eszköznév a projektből',
        11: `online kiosztás: ${e.b & 1 ? 'IP-cím ' + (e.c ? [e.c >>> 24, (e.c >> 16) & 255, (e.c >> 8) & 255, e.c & 255].join('.') : 'DHCP') : ''}${e.b & 2 ? ' eszköznév' : ''}` }[e.a] || 'esemény ' + e.a);
      case 7: return `Remanens mentés: ${e.d} bájt, ${(e.c / 1000).toFixed(1)} ms` + (e.b === 1 ? ' (azonnali)' : e.b === 2 ? ' (a háttérben)' : '') + (e.a ? ' – SIKERTELEN' : '');
      case 8: return `30 s: CPU ${['STOP', 'RUN', 'HIBA'][e.a] || e.a}, ${Math.round(e.c / 30).toLocaleString('hu-HU')} ciklus/s, max. ciklus ${(e.d / 1000).toFixed(2)} ms, WiFi: ${NET_ST[e.b & 255] || e.b & 255}` + (e.b >> 8 ? `, ${e.b >> 8} eszköz a saját hálózaton` : '');
      case 11: {
        const L = { 1: 'soros parancs', 2: 'HMI-postafiók', 3: 'analóg (I2C)', 4: 'PLC-ciklus', 5: 'diagnosztika', 6: 'átadás a hálózatnak' };
        const N = { 1: 'WiFi-kezelés', 2: 'webszerver', 3: 'kérés feldolgozása', 4: 'válasz küldése', 5: 'alvás' };
        const P = { 1: '/', 2: 'hello', 3: 'nonce', 4: 'login', 5: 'logout', 6: 'hmi.json', 7: 'state', 8: 'read', 9: 'write', 10: 'egyéb', 11: 'mérnöki parancs' };
        const ns = e.b & 255, pa = e.b >> 8;
        // e.c / e.d: az előző futás üzemideje a szakasz kezdetén (nem a szakasz hossza)
        return `Újraindulás előtt utoljára – loop: ${L[e.a] || e.a || '?'} (${runAt(e.c)}), hálózat: ${N[ns] || ns || '?'}` + (pa ? ` [${P[pa] || pa}]` : '') + ` (${runAt(e.d)})`;
      }
      case 12: {
        if (e.a === 1) return `Hálózati taszk: ${e.b} s óta nem adott életjelet` + (e.c ? ` (utoljára: ${['', 'WiFi-kezelés', 'webszerver', 'kérés feldolgozása', 'válasz küldése', 'alvás'][e.c] || e.c})` : '');
        if (e.a === 2) return `Kevés szabad memória: ${e.c.toLocaleString('hu-HU')} B – a HMI-kéréseket a PLC átmenetileg elutasítja`;
        return `Taszkok: hálózati taszk életjele ${e.b} s, szabad verem: loop ${e.c.toLocaleString('hu-HU')} B, hálózat ${e.d.toLocaleString('hu-HU')} B`;
      }
      case 15: return 'Hálózat (mérnöki hozzáférés): ' + ({ 1: `programletöltés kezdődik (${e.c} bájt)`, 2: `firmware-frissítés kezdődik (${e.c.toLocaleString('hu-HU')} bájt)`, 3: `firmware-frissítés kész (${e.c.toLocaleString('hu-HU')} bájt) – újraindulás`, 4: `firmware-frissítés SIKERTELEN (${e.b === 4 ? 'hibás kép / CRC' : e.b === 5 ? 'flash-hiba' : 'hiba ' + e.b})`,
        5: `megbízható gép felvéve (${leHex(e.c)})`, 6: `megbízható gép visszavonva (${e.c === 0xFFFFFFFF ? 'mind' : leHex(e.c)})${e.b ? ' – hálózatról' : ''}` }[e.a] || 'esemény ' + e.a);
      case 16: return 'Ethernet: ' + LINK.ethStatusText(e.a) + (e.a === 5 ? `, IP ${[e.c >>> 24, (e.c >> 16) & 255, (e.c >> 8) & 255, e.c & 255].join('.')}` : '') + (e.a >= 4 && e.a <= 5 ? `, ${e.b & 0x7FFF} Mbit/s ${e.b & 0x8000 ? 'teljes' : 'fél'} duplex` : '');
      case 14: return `Tömbindex a tartományon kívül: ${e.c | 0} (${(e.b << 16) >> 16}..${e.d >> 16}) – a művelet elmaradt (ENO = 0), eddig ${(e.d & 0xFFFF) >= 0xFFFF ? '65535+' : e.d & 0xFFFF} alkalommal`;
      case 18: return 'Szimulált folyamat: ' + ({ 1: 'a bemeneteket a Táltos Gyár adja, a valódi kimenetek ' + (e.b ? 'is élnek' : 'tiltva'), 2: 'kilépés, a CPU STOP-ba került', 3: 'a gép elhallgatott, a bemenetei 0-k, a kimenetek tiltva', 4: 'a gép újra jelentkezik' }[e.a] || 'esemény ' + e.a);
      case 17: return 'USB: ' + ({ 1: `egy válasz eldobva (parancs 0x${e.b.toString(16)}, ${e.c} bájt), mert a számítógép nem vette át az adatot – szabad hely ${e.d} bájt`,
        2: `félbemaradt kérés eldobva (parancs 0x${e.b.toString(16)}, ${e.c} / ${e.d} bájt)`, 3: 'nincs jel a számítógép felől (kábel, leválasztó, alvó gép)', 4: `újra van jel, a kiesés ${(e.c / 1000).toLocaleString('hu-HU')} s volt` }[e.a] || 'esemény ' + e.a);
      // TCP-partner és -panel: d az IP-címe, nem számláló
      case 13: if (e.a >= 0x40) return `${e.a & 0x80 ? 'HMI-panel' : 'TáltosNet-partner'} ${(e.a & 0x3F) + 1}. (${[e.d & 255, (e.d >> 8) & 255, (e.d >> 16) & 255, e.d >>> 24].join('.')}): ${T.mbStatusText(e.b)}` + (e.c !== 0xFF ? ` (előtte: ${T.mbStatusText(e.c)})` : '');
        return `Modbus ${e.a + 1}. tétel: ${T.mbStatusText(e.b)}` + (e.c !== 0xFF ? ` (előtte: ${T.mbStatusText(e.c)})` : '') + `, sikeres kérések: ${e.d.toLocaleString('hu-HU')}`;
      case 9: return `Memória: szabad ${e.c.toLocaleString('hu-HU')} B, legkevesebb ${e.d.toLocaleString('hu-HU')} B` + (e.a ? `, jel ${i8(e.a)} dBm` : '') + `, bejelentkezve: ${e.b}`;
      default: return 'esemény ' + e.type;
    }
  }
  // az utolsó indulás oka szövegesen (fw 0.3.6, C_INFO @148), watchdog/összeomlás után az előző futás utolsó szakaszaival
  function bootText(p) {
    if (p.bootReason === null || p.bootReason === undefined) return null;
    let t = RESET_REASONS[p.bootReason] || String(p.bootReason);
    const c = p.bootCrumbs;
    if (c) t += ' – ' + dgText({ type: 11, a: c.loop, b: c.net | (c.path << 8), c: c.loopMs, d: c.netMs }).replace('Újraindulás előtt utoljára', 'előtte utoljára');
    return t;
  }
  function dgSample(p) {
    if (!DG.start) DG.start = new Date().toISOString();
    // Újraindulás: az üzemidő nagyot esett, vagy újra az elejéről indul. Az esp_timer kis visszaugrása (2026-12-09: 1,5 s)
    // NEM újraindulás – azt a PLC monoton órája kiszűri, és a napló „Rendszeróra-ugrás” eseményként mutatja.
    // A naplósorszámot itt nem nullázzuk: azt a dgPoll a PLC válaszából (sorszám visszaesése) maga ismeri fel.
    if (DG.lastUp && p.uptimeMs < DG.lastUp && (DG.lastUp - p.uptimeMs > 10000 || p.uptimeMs < 30000)) {
      DG.reboots++;
      DG.events.push({ src: 'studio', wall: new Date().toISOString(), text: 'Studio: a PLC újraindult (üzemidő visszaesett)' });
    } else if (DG.lastUp && p.uptimeMs < DG.lastUp) {
      DG.events.push({ src: 'studio', wall: new Date().toISOString(), text: `Studio: a PLC üzemideje ${DG.lastUp - p.uptimeMs} ms-ot visszalépett (óraugrás, nem újraindulás)` });
    }
    DG.lastUp = p.uptimeMs;
    DG.samples.push([Date.now(), p.uptimeMs, p.state, p.cycleUs, p.cycleMaxUs, p.scans, p.clockJumps || 0, p.sysOverruns || 0]);
    if (DG.samples.length > 20000) DG.samples.splice(0, 1000);
  }
  async function dgPoll(link, info) {
    DG.lastFetch = Date.now();
    for (let i = 0; i < 8; i++) {
      const r = await link.diagLog(DG.nextSeq || 0);
      if (DG.nextSeq !== null && r.first > DG.nextSeq) DG.lost += r.first - DG.nextSeq;
      if (DG.nextSeq !== null && r.seq < DG.nextSeq) { DG.nextSeq = 0; continue; }   // a PLC újraindult
      for (const e of r.recs) {
        // falióra-becslés: az utolsó INFO üzemidejéhez viszonyítva (óraugrásnál pontatlan – az ütemszámláló független)
        e.wall = new Date(Date.now() - Math.max(0, info.uptimeMs - e.ms)).toISOString();
        e.text = dgText(e);
        DG.events.push(e);
      }
      if (DG.events.length > 5000) DG.events.splice(0, DG.events.length - 5000);
      DG.nextSeq = r.first + r.recs.length;
      if (r.recs.length < 64) break;
    }
  }
  function dgSummary() {
    const ev = DG.events.filter((e) => e.type);
    const count = (t) => ev.filter((e) => e.type === t).length;
    return { esemenyek: ev.length, minta: DG.samples.length, oraugras: count(3), hosszuCiklus: count(4), loopSzunet: count(5), wifi: count(6), remanensMentes: count(7), ujraindulas: DG.reboots, elveszettBejegyzes: DG.lost };
  }
  // a TáltosBus beállítása és a PLC kéréseinek listája (a C_INFO tétel-sorszámai ehhez igazodnak: előbb a kézi, utána a terepi tételek)
  function diagModbus() {
    if (!S.project) return null;
    try {
      const mb = S.project.device.modbus || {}, ctx = T.plcContext(S.sol, S.project);
      const manual = (mb.items || []).map((it) => Object.assign({ eszkoz: '(kézi tétel)' }, it));
      const field = (ctx.fieldItems || []).map((it) => ({ eszkoz: it.devName || '', slave: it.slave, fc: it.fc, reg: it.reg, qty: it.qty, addr: it.addr, status: it.status, periodMs: it.periodMs }));
      const tcp = (ctx.tcpLinks || []).map((l) => ({ eszkoz: l.devName, ip: l.ip, nev: l.host, allapot: l.status, periodMs: l.periodMs, keresek: l.items }));
      return { keziTetelekBe: !!mb.enabled, tx: mb.tx, rx: mb.rx, de: mb.de, baud: mb.baud, format: mb.format, timeoutMs: mb.timeoutMs,
        tetelek: manual.concat(field).map((it, i) => Object.assign({ sorszam: i + 1 }, it)), tcp, hibak: (ctx.fieldErrors || []).map((e) => e.msg) };
    } catch (e) { return { hiba: e.message }; }
  }
  async function saveDiagFile() {
    let net = null;
    if (S.link && S.plc && !T.versionLess(S.plc.firmware, '0.3.0')) { try { net = await S.link.netInfo(); } catch (e) { /* */ } }
    const d = S.project ? S.project.device : null;
    const data = {
      tipus: 'TaltosPLC diagnosztikai napló', mentve: new Date().toISOString(), studio: T.VERSION, bongeszo: navigator.userAgent,
      gyujtesKezdete: DG.start, osszegzes: dgSummary(), inditasOka: S.plc ? bootText(S.plc) : null,
      lap: DG.board, plc: S.plc, wifi: net ? Object.assign({}, net, { mac: net.mac }) : null,
      eszkoz: d ? { nev: d.name, profil: d.profile, gepnev: d.host, minCiklusMs: d.minCycleMs, maxCiklusMs: d.maxCycleMs, kommTerheles: T.singleCore(d) ? T.commLoadOf(d) : null, remanensM: d.retainM, labak: d.pins } : null,
      program: S.compiled ? { crc: S.compiled.crc.toString(16), meret: S.compiled.image.length, hibak: S.compiled.errors.length } : null,
      hmi: S.project && S.project.hmi ? { kepernyok: S.project.hmi.screens.length } : null,
      modbus: diagModbus(),
      esemenyek: DG.events.map((e) => (e.src ? e : { sorszam: e.seq, ido: e.wall, uzemidoMs: e.ms, utem: e.tick, szoveg: e.text, nyers: [e.type, e.a, e.b, e.c, e.d] })),
      mintakOszlopai: ['idő (ms, PC)', 'üzemidő (ms)', 'állapot', 'ciklus (µs)', 'max. ciklus (µs)', 'ciklusok', 'óraugrás', 'eltűrt túllépés'],
      mintak: DG.samples,
      studioNaplo: S.log.slice().reverse(),
    };
    const nw = new Date(), z = (v) => String(v).padStart(2, '0');
    const stamp = `${nw.getFullYear()}${z(nw.getMonth() + 1)}${z(nw.getDate())}-${z(nw.getHours())}${z(nw.getMinutes())}`;   // helyi idő
    const name = `TaltosPLC-diag-${((DG.board && DG.board.eszkoz) || (d ? d.name : 'PLC')).replace(/[^\w.-]+/g, '_')}-${stamp}.json`;
    const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    log('ok', `Diagnosztikai fájl mentve: ${name} (${DG.events.length} esemény, ${DG.samples.length} minta)`);
    toast('Diagnosztikai fájl mentve: ' + name, 'ok');
  }
  function dgSection() {
    const sm = dgSummary();
    const fwOk = S.plc && !T.versionLess(S.plc.firmware, '0.3.4');
    return h('div', { class: 'dg', id: 'dg-sec' },
      h('div', { class: 'cat-lim-h' }, 'Diagnosztikai napló (tesztüzem)'),
      h('div', { class: 'hint' }, fwOk ? `Gyűjtés ${DG.start ? 'kezdete: ' + new Date(DG.start).toLocaleTimeString('hu-HU') : 'még nem indult'} · ${sm.esemenyek} esemény, ${sm.minta} minta · óraugrás ${sm.oraugras}, hosszú ciklus ${sm.hosszuCiklus}, loop-szünet ${sm.loopSzunet}` + (sm.elveszettBejegyzes ? ` · ${sm.elveszettBejegyzes} bejegyzés elveszett` : '')
        : (S.link ? 'A PLC eseménynaplója firmware 0.3.4-től érhető el; addig csak a Studio mintái gyűlnek.' : 'Online kapcsolat alatt gyűlik (USB).')),
      h('div', { class: 'dg-list' }, DG.events.slice(-8).reverse().map((e) => h('div', { class: 'dg-ev' + (e.type === 3 || e.type === 4 || e.type === 5 ? ' warn' : '') }, h('span', { class: 'muted' }, e.wall ? new Date(e.wall).toLocaleTimeString('hu-HU') : ''), ' ', e.text))),
      h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
        h('button', { class: 'btn pri', id: 'dg-save', onclick: saveDiagFile }, 'Diagnosztikai fájl mentése…'),
        h('button', { class: 'btn', onclick: () => { Object.assign(DG, { events: [], samples: [], lost: 0, start: null, reboots: 0 }); renderInsp(); } }, 'Napló ürítése')));
  }
  function fmtUptime(ms) { const t = Math.floor(ms / 1000), hh = Math.floor(t / 3600), mm = Math.floor(t / 60) % 60, ss = t % 60; return (hh ? hh + ' ó ' : '') + mm + ' p ' + ss + ' mp'; }
  function diagPanel() {
    const rows = [];
    if (S.target === 'sim') {
      rows.push(['Célrendszer', 'Beépített szimulátor'], ['CPU állapot', S.sim.vm ? S.sim.state : 'nincs program'], ['Utolsó ciklusidő', fmtUs(S.sim.cycleUs)], ['Ciklusok', S.sim.scans]);
      if (S.sim.fault) rows.push(['Hiba', S.sim.fault]);
    } else if (S.plc) {
      const p = S.plc;
      rows.push(['Célrendszer', S.link && S.link.kind === 'net' ? 'ESP32 (' + viaW() + ': ' + S.link.base + ')' : 'ESP32 (USB)'], ['Lapka', p.chipRev === null || p.chipRev === undefined ? p.chip : `${p.chip} v${Math.floor(p.chipRev / 100)}.${p.chipRev % 100}` + (/C6/.test(p.chip) && p.chipRev < 100 ? ' (ismert óra-hiba WiFi mellett – az óravédő javítja)' : '')], ['Firmware', p.firmware], ['CPU állapot', p.state], ['Program', p.hasProgram ? p.programName + ' (CRC ' + p.crc.toString(16).toUpperCase().padStart(8, '0') + ')' : '—'],
        ['Online ≡ offline', S.compiled && p.crc === S.compiled.crc ? 'igen' : 'NEM – töltsd le a programot'],
        ['Ciklusidő (utolsó / max.)', fmtUs(p.cycleUs) + ' / ' + fmtUs(p.cycleMaxUs) + (p.cycleMaxAtMs ? ` – a max. ${fmtUptime(p.cycleMaxAtMs)} üzemidőnél` + (p.cycleMaxNet ? ', WiFi-átkapcsolás közben' : '') : '')],
        ['Ciklusbeállítás', (S.project.device.minCycleMs | 0) ? `min. ${S.project.device.minCycleMs} ms` : 'szabadon futó'], ['Ciklus / másodperc', S.plcRate !== undefined && p.state === 'RUN' ? S.plcRate.toLocaleString('hu-HU') : '—'],
        ['Ciklusidő-felügyelet', (S.project.device.maxCycleMs || 150) + ' ms'], ...(T.singleCore(S.project.device) ? [['Kommunikációs terhelés', T.commLoadOf(S.project.device) + ' %']] : []), ['Ciklusok', p.scans], ['Üzemidő', Math.floor(p.uptimeMs / 1000) + ' s'],
        ['WiFi miatt eltűrt túllépés', T.versionLess(p.firmware, '0.3.3') ? '— (firmware 0.3.3-tól)' : p.sysOverruns ? p.sysOverruns + ' × – a WiFi-rádió indítása/átkapcsolása foglalta a processzort (1 s-ig nem állítja le a CPU-t)' : 'nem volt'],
        ['Óravédő javítások', p.clockFixes === null || p.clockFixes === undefined ? '— (firmware 0.3.7-től)' : String(p.clockFixes)],
        ['Utolsó indulás oka', p.bootReason === null || p.bootReason === undefined ? '— (firmware 0.3.6-tól)' : bootText(p)],
        ['Rendszeróra-ugrás', T.versionLess(p.firmware, '0.3.2') ? '— (firmware 0.3.2-től figyeli és szűri)' : p.clockJumps ? p.clockJumps + ' × – kiszűrve, a ciklusidő-felügyeletet és az időzítőket nem zavarja' : 'nem volt']);
      if (p.modbus) {
        const m = p.modbus;
        rows.push(['Modbus RTU', `${m.items} tétel · sikeres ${m.ok.toLocaleString('hu-HU')} · nem válaszolt ${m.timeouts.toLocaleString('hu-HU')} · hibás keret ${m.bad.toLocaleString('hu-HU')} · kivétel ${m.exc.toLocaleString('hu-HU')}`]);
        if (m.lastErrItem !== null) rows.push(['Modbus utolsó hiba', `${m.lastErrItem + 1}. tétel: ${T.mbStatusText(m.lastErr)}`]);
      }
      if (p.comm) {   // fw 0.5.0: eszközök közti kommunikáció
        const c = p.comm, sv = c.server, f = [];
        if (sv.flags & 1) f.push(`TáltosNet-szerver (${sv.clients} kliens)`);
        if (sv.flags & 2) f.push('TáltosBus-eszköz');
        if (sv.flags & 4) f.push('PUT/GET engedélyezve');
        if (sv.flags & 3) rows.push(['Modbus-szerver', `${f.join(' · ')} · kérés ${sv.requests.toLocaleString('hu-HU')} · kivétel ${sv.exc.toLocaleString('hu-HU')} · hibás keret ${sv.bad.toLocaleString('hu-HU')} · PUT/GET ${sv.putget.toLocaleString('hu-HU')} · felügyelet: ${sv.status === 0xFF ? 'még nem kérdezték' : sv.status ? 'lejárt' : 'rendben'}`]);
        if (c.partners.length) rows.push(['TáltosNet-partnerek', c.partners.map((v, i) => `${i + 1}: ${T.mbStatusText(v)}`).join(' · ')]);
        if (c.pgOk || c.pgErr) rows.push(['PUT/GET (saját)', `sikeres ${c.pgOk.toLocaleString('hu-HU')} · hibás ${c.pgErr.toLocaleString('hu-HU')}`]);
      }
      const et = S.ethInfo;   // fw 0.16.0: vezetékes Ethernet
      if (et && et.code && et.code !== 255) rows.push(['Ethernet', et.status + (et.code === 5 ? ` · IP ${et.ip}` : '') + (et.code >= 4 ? ` · ${et.speed} Mbit/s ${et.duplex ? 'teljes' : 'fél'} duplex` : '') + (et.primary ? ' · TáltosNet-interfész' : '')]);
      if (p.fault) rows.push(['Hiba', p.fault]);
    } else rows.push(['Célrendszer', 'ESP32 (USB) – nincs kapcsolat']);
    const kv = h('div', { class: 'kv', style: { maxWidth: '640px' } }, rows.flatMap(([a, b]) => [h('span', {}, a), h('span', {}, String(b))]));
    return S.target === 'plc' || DG.samples.length ? h('div', {}, kv, dgSection()) : kv;
  }

  // ==================================================================
  // Jobb oldali kártyák: utasítások / online eszközök
  // ==================================================================
  function renderCards() {
    const c = $('#cards');
    keepScrolls(c, () => renderCardsBody(c), c.dataset.tab === S.card);
  }
  function renderCardsBody(c) {
    c.innerHTML = '';
    // HMI-képernyő szerkesztésekor (0.5.7) a PLC-utasítások helyén a HMI-elemek katalógusa
    const hmiKind = !!(S.active && S.active.startsWith('hmi:'));
    c.dataset.kind = hmiKind ? 'hmi' : 'plc';
    c.append(h('div', { class: 'cards-tabs' },
      h('button', { class: S.card === 'instr' ? 'on' : '', onclick: () => { S.card = 'instr'; renderCards(); } }, hmiKind ? 'HMI-elemek' : 'Utasítások'),
      h('button', { class: S.card === 'online' ? 'on' : '', onclick: () => { S.card = 'online'; renderCards(); } }, 'Online eszközök')));
    const body = h('div', { class: 'cbody' });
    if (!S.project) body.append(h('div', { class: 'hint', style: { padding: '12px' } }, 'Az utasítások és az online eszközök egy PLC-hez tartoznak. Adj hozzá egy PLC-t, vagy válaszd ki a projektnavigátorban.'));
    else if (S.card === 'instr') { if (hmiKind) HE.renderPalette(body); else renderInstructions(body); } else renderOnlineCard(body);
    c.append(body);
    c.dataset.tab = S.card;
  }
  function renderInstructions(body) {
    const fbd = block().lang === 'FBD';
    const favDefs = fbd
      ? [['0:0', LADI.AND, 'ÉS bemenet'], ['0:1', LADI.NC, 'Negált bemenet'], ['0:3', LADI.ASSIGN, 'Hozzárendelés (=)'], ['1:1', LADI.BOX.replace('??', 'TON'), 'TON'], ['2:0', LADI.BOX.replace('??', 'CTU'), 'CTU'], ['5:0', LADI.BOX.replace('??', 'MOV'), 'MOVE']]
      : [['0:0', LADI.NO, 'Záróérintkező'], ['0:1', LADI.NC, 'Nyitóérintkező'], ['0:3', LADI.COIL, 'Tekercs'], ['0:6', LADI.COIL.replace('M16 5q', 'M16 5q').replace('</svg>', '<text x="20" y="16" font-size="9" text-anchor="middle" fill="currentColor">S</text></svg>'), 'Set'], ['0:5', LADI.COIL.replace('</svg>', '<text x="20" y="16" font-size="9" text-anchor="middle" fill="currentColor">R</text></svg>'), 'Reset'], ['1:1', LADI.BOX.replace('??', 'TON'), 'TON'], ['2:0', LADI.BOX.replace('??', 'CTU'), 'CTU'], ['openbranch', LADI.OPENBR, 'Leágazás nyitása (húzd egy pontra a sorban vagy a bal sínre)']];
    const search = h('input', { placeholder: 'Keresés az utasítások között…', value: S.search, oninput: (e) => { S.search = e.target.value; drawCats(); } });
    const favs = h('div', { class: 'favs' }, h('div', { style: { width: '100%', fontSize: '11px', color: 'var(--muted)', fontWeight: 600 } }, 'Kedvencek'),
      favDefs.map(([k, svg, title]) => h('div', { class: 'fav', draggable: 'true', title: title + ' – húzd a hálózatba, vagy kattints', html: svg, ondragstart: (e) => startDrag(e, k), ondragend: endDrag, onclick: () => clickInsert(k) })));
    const cats = h('div');
    function drawCats() {
      cats.innerHTML = '';
      const q = S.search.trim().toLowerCase();
      // az eszközblokkok lent, az eszközüknél vannak (itt csak akkor, ha a leírójuk nincs a katalógusban)
      const inCat = (b) => isLibBlock(b) && tddCatalog().some((c) => c.tdd.id === b.lib.tdd && (c.tdd.blocks || []).some((x) => x.name === b.lib.name));
      const callables = sortedBlocks().filter((b) => (b.type === 'FC' || b.type === 'FB') && !inCat(b) && (!q || b.name.toLowerCase().includes(q)));
      const bopen = q || !S.catOpen.has('blk-closed');
      cats.append(h('div', { class: 'cat' },
        h('div', { class: 'ch', onclick: () => { if (S.catOpen.has('blk-closed')) S.catOpen.delete('blk-closed'); else S.catOpen.add('blk-closed'); drawCats(); } }, h('span', { class: 'tw' }, bopen ? '▾' : '▸'), 'Projekt blokkjai (FC / FB)'),
        bopen ? (callables.length ? callables.map((b) => h('div', { class: 'ci', draggable: 'true', title: 'Húzd a hálózatba a blokk meghívásához, vagy dupla kattintás',
          ondragstart: (e) => startDrag(e, 'blk:' + b.id), ondragend: endDrag, ondblclick: () => clickInsert('blk:' + b.id) },
        h('span', { class: 'n' }, b.name), h('span', { class: 'd' }, `${b.type}${b.number}` + (b.comment ? ' – ' + b.comment : '')))) : h('div', { class: 'ci na', style: { cursor: 'default' } }, h('span', { class: 'd' }, 'Még nincs FC vagy FB – Projektnavigátor → Új blokk hozzáadása'))) : null));
      const gen = fbd ? [] : GENERAL.filter(([, n, d]) => !q || (n + ' ' + d).toLowerCase().includes(q));
      if (gen.length) {
        const gopen = q || S.catOpen.has('gen');
        cats.append(h('div', { class: 'cat', id: 'cat-gen' },
          h('div', { class: 'ch', onclick: () => { if (S.catOpen.has('gen')) S.catOpen.delete('gen'); else S.catOpen.add('gen'); drawCats(); } }, h('span', { class: 'tw' }, gopen ? '▾' : '▸'), 'Általános'),
          gopen ? gen.map(([k, n, d]) => h('div', { class: 'ci', 'data-gen': k, draggable: k === 'closebranch' ? 'false' : 'true', title: d + (k === 'closebranch' ? ' – dupla kattintás' : ' – húzd a hálózatba, vagy dupla kattintás'),
            ondragstart: (e) => startDrag(e, k), ondragend: endDrag, ondblclick: () => clickInsert(k) }, h('span', { class: 'n' }, n), h('span', { class: 'd' }, d))) : null));
      }
      T.CATALOG.forEach((c, ci) => {
        const items = c.items.map((it, ii) => [it, ii]).filter(([it]) => !q || it.name.toLowerCase().includes(q) || (it.desc || '').toLowerCase().includes(q) || (it.fbd || '').toLowerCase().includes(q));
        if (q && !items.length) return;
        const open = q || S.catOpen.has(ci);
        cats.append(h('div', { class: 'cat' },
          h('div', { class: 'ch', onclick: () => { if (S.catOpen.has(ci)) S.catOpen.delete(ci); else S.catOpen.add(ci); drawCats(); } }, h('span', { class: 'tw' }, open ? '▾' : '▸'), c.cat),
          open ? items.map(([it, ii]) => h('div', { class: 'ci' + (it.ready ? '' : ' na'), draggable: it.ready ? 'true' : 'false', title: it.ready ? it.desc + (it.key ? '  (' + it.key + ')' : '') + ' – húzd a hálózatba, vagy dupla kattintás' : it.desc + ' – hamarosan',
            ondragstart: (e) => startDrag(e, ci + ':' + ii), ondragend: endDrag, ondblclick: () => it.ready && clickInsert(ci + ':' + ii) },
          h('span', { class: 'n' }, fbd && it.fbd ? it.fbd : it.name), h('span', { class: 'd' }, it.desc))) : null));
      });
      // az eszközleírókkal szállított funkcióblokkok, eszközönként
      const libs = tddCatalog().map((c) => [c.tdd, (c.tdd.blocks || []).filter((b) => !q || (b.name + ' ' + c.tdd.model + ' ' + c.tdd.name + ' ' + (b.title || '')).toLowerCase().includes(q))]).filter(([, l]) => l.length);
      if (libs.length || !q) {
        const lopen = q || !S.catOpen.has('lib-closed');
        cats.append(h('div', { class: 'cat', id: 'cat-lib' },
          h('div', { class: 'ch', title: 'Az eszközleírókkal (.tdd) érkező blokkok – használatkor a másolatuk a Rendszerblokkok → Eszközblokkok mappába kerül', onclick: () => { if (S.catOpen.has('lib-closed')) S.catOpen.delete('lib-closed'); else S.catOpen.add('lib-closed'); drawCats(); } }, h('span', { class: 'tw' }, lopen ? '▾' : '▸'), 'Eszközök funkcióblokkjai'),
          lopen ? (libs.length ? libs.flatMap(([t, l]) => l.map((b) => { const k = `lib:${t.id}:${b.name}`; return h('div', { class: 'ci', 'data-lib': k, draggable: 'true', title: `${b.title || b.name}${b.comment ? ' – ' + b.comment : ''} Húzd a hálózatba, vagy dupla kattintás.`,
            ondragstart: (e) => startDrag(e, k), ondragend: endDrag, ondblclick: () => clickInsert(k) }, h('span', { class: 'n' }, b.name), h('span', { class: 'd' }, `${t.model} – ${b.title || t.name}`)); }))
            : h('div', { class: 'ci na', style: { cursor: 'default' } }, h('span', { class: 'd' }, 'A katalógus eszközleíróiban nincs blokk.'))) : null));
      }
    }
    drawCats();
    body.append(h('div', { class: 'search' }, search), favs, cats);
  }
  function clickInsert(k) {
    const gen = { openbranch: openBranchCmd, closebranch: closeBranchCmd, newnet: addNetwork, emptybox: () => quickInsert('BOX') }[k];
    if (gen) { gen(); return; }
    const it = catalogItemFromKey(k);
    if (!it || !it.ready || (!it.mk && !it.call && !it.lib)) return;
    if (!S.active || !S.active.startsWith('block:') || (activeBlock() && activeBlock().type === 'DB')) openTab(mainTab());
    if (it.lib) insertLibCall(targetNet(), it.lib, {});
    else if (it.call) insertCall(targetNet(), it.call, {});
    else insertElement(targetNet(), it.mk());
  }

  function cpuState() {
    if (S.target === 'sim') return S.sim.vm ? S.sim.state : 'STOP';
    return S.plc ? S.plc.state : null;
  }
  function canCpu() { return S.target === 'sim' ? !!S.sim.vm : !!S.link; }
  function renderOnlineCard(body) {
    const st = cpuState();
    const sim = S.target === 'sim';
    const cpu = h('div', { class: 'cpu' },
      h('div', { class: 'leds' },
        h('span', {}, h('span', { class: 'dotled ' + (st === 'RUN' ? 'run' : ''), id: 'led-run' }), 'RUN'),
        h('span', {}, h('span', { class: 'dotled ' + (st === 'STOP' ? 'stop' : ''), id: 'led-stop' }), 'STOP'),
        h('span', {}, h('span', { class: 'dotled ' + (st === 'HIBA' ? 'err' : ''), id: 'led-err' }), 'HIBA')),
      h('div', { class: 'btns' },
        h('button', { disabled: !canCpu(), onclick: () => cpuCmd('run') }, 'RUN'),
        h('button', { disabled: !canCpu(), onclick: () => cpuCmd('stop') }, 'STOP'),
        h('button', { disabled: !canCpu(), title: 'Memória törlése (M, időzítők, számlálók)', onclick: () => cpuCmd('mres') }, 'MRES')),
      h('div', { class: 'btns', style: { marginTop: '6px' } }, h('button', { disabled: !canCpu(), title: 'Minden I/Q kényszerítés megszüntetése', onclick: () => clearForces(null) }, 'Kényszerítések törlése'),
        S.target === 'sim' ? h('button', { id: 'btn-power', disabled: !canCpu(), title: 'Ki-be kapcsolás szimulálása: csak a remanens (Retain) adatok maradnak meg', onclick: () => cpuCmd('power') }, '⏻ Ki-be') : null),
      h('div', { class: 'kv', id: 'cpu-kv' }));
    body.append(
      h('div', { class: 'sect' }, h('h4', {}, 'Célrendszer'),
        practice() ? h('div', { class: 'hint' }, 'Szimulátor (Gyakorlótér)') : h('div', { class: 'target', style: { marginLeft: 0 } },
          h('button', { class: sim ? 'on' : '', onclick: () => setTarget('sim') }, 'Szimulátor'),
          h('button', { class: !sim ? 'on' : '', onclick: () => setTarget('plc') }, 'ESP32')),
        !sim ? h('div', { style: { marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          S.link ? h('button', { class: 'btn', onclick: disconnectPlc }, 'Kapcsolat bontása' + (S.link.kind === 'net' ? ` (${viaW()})` : '')) : h('button', { class: 'btn pri', onclick: connectPlc }, 'Kapcsolódás USB-n…'),
          !S.link ? h('button', { class: 'btn', id: 'btn-net-conn', onclick: () => connectNet() }, 'Kapcsolódás hálózaton…') : h('button', { class: 'btn', onclick: identifyPlc, title: 'Az állapotjelző LED 5 s-ig villog – így látod, melyik PLC-hez kapcsolódtál' }, 'LED villogtatása'),
          S.link && S.link.kind === 'net' ? h('button', { class: 'btn', onclick: otaDialog }, 'Firmware-frissítés hálózaton…') : h('button', { class: 'btn', onclick: firmwareHelp }, 'Firmware telepítése (USB)…'),
          S.link ? h('button', { class: 'btn', id: 'btn-assign-ip', onclick: assignNetDialog, title: 'TIA: Online és diagnosztika → Funkciók → IP-cím / eszköznév hozzárendelése' }, 'IP-cím és eszköznév…') : null) : null,
        (sim ? S.sim.vm : S.link) ? h('div', { style: { marginTop: '6px' } }, h('button', { class: 'btn', id: 'btn-compare', onclick: compareDialog, title: 'Blokkonként: azonos, eltér, csak offline, csak online' }, 'Összehasonlítás: online / offline…')) : null),
      h('div', { class: 'sect' }, h('h4', {}, 'CPU kezelőpanel'), cpu),
      ...(sim || S.link || gyReal() ? [gyarCard()] : []),
      h('div', { class: 'sect' }, h('h4', {}, sim ? 'Szimulált bemenetek és kimenetek' : 'Bemenetek és kimenetek (élő)'), ioPanel(sim)));
    updateCardsLive();
  }
  function ioPanel(sim) {
    const pins = S.project.device.pins.filter((p) => p.kind !== 'STATUS');
    const syms = symCtxFor(null);
    const nameFor = (addr) => { const t = S.project.tags.find((x) => (T.parseAddress(x.addr) || {}).text === addr); return t ? t.name : ''; };
    const wrap = h('div');
    if (!pins.length) wrap.append(h('div', { class: 'hint' }, 'Nincs bekötött láb az eszközkonfigurációban.'));
    // modulsornál (Táltos SIM) modulonként összecsukható, alapból csak a változóval rendelkező csatornák
    const root = wrap, d = S.project.device, mods = T.isVirtual(d) ? d.modules : null, body = new Map();
    const tagged = mods ? new Set(S.project.tags.map((t) => (T.parseAddress(t.addr) || {}).text)) : null;
    const only = mods && S.ioTagged !== false && pins.some((p) => tagged.has(p.addr));
    if (mods) {
      const closed = S.ioClosed || (S.ioClosed = new Set());
      root.append(h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'io-tagged', checked: S.ioTagged !== false, onchange: (e) => { S.ioTagged = e.target.checked; renderCards(); } }), ' Csak a változóval rendelkezők'));
      for (const m of mods) {
        const n = pins.filter((p) => p.mod === m.id && tagged.has(p.addr)).length;
        if (only && !n) continue;
        const el = h('details', { class: 'io-mod', 'data-iomod': m.id, open: !closed.has(m.id), ontoggle: (e) => { if (e.target.open) closed.delete(m.id); else closed.add(m.id); } }, h('summary', {}, h('b', {}, T.SIM_MODULES[m.t].name), ` ${modRange(d, m)}, ${n} változó`));
        body.set(m.id, el); root.append(el);
      }
    }
    for (const p of pins) {
      const a = T.parseAddress(p.addr);
      if (!a) continue;
      if (mods && (!body.has(p.mod) || (only && !tagged.has(p.addr)))) continue;
      const wrap = mods ? body.get(p.mod) : root;
      const nm = nameFor(a.text) || p.comment || '';
      if (p.kind === 'DI') {
        wrap.append(h('div', { class: 'io-row' },
          h('button', { class: 'sw', 'data-io': a.text, disabled: !sim || byGyar(a), title: byGyar(a) ? 'A Táltos Gyár érzékelője adja' : sim ? 'Kapcsoló' : 'Élő állapot', onclick: () => simToggle(a) }),
          h('span', { class: 'a' }, a.text), h('span', { class: 'n', title: nm }, nm),
          byGyar(a) ? h('span', { class: 'gy-tag', title: 'A Táltos Gyár érzékelője adja' }, 'Gyár') : sim ? h('button', { class: 'pb', title: 'Nyomógomb (tartsd lenyomva)', onpointerdown: (e) => { e.target.setPointerCapture(e.pointerId); simSet(a, 1); }, onpointerup: () => simSet(a, 0), onpointercancel: () => simSet(a, 0) }, 'nyom') : null));
      } else if (p.kind === 'DO') {
        wrap.append(h('div', { class: 'io-row' }, h('span', { class: 'led', 'data-io': a.text }), h('span', { class: 'a' }, a.text), h('span', { class: 'n', title: nm }, nm)));
      } else if (p.kind === 'AI' || p.kind === 'AIX') {
        wrap.append(h('div', { class: 'io-row' }, h('span', { class: 'a' }, a.text),
          h('input', { type: 'range', min: 0, max: 27648, step: 1, 'data-ai': a.text, disabled: !sim, oninput: (e) => simAnalog(a, +e.target.value) }),
          h('span', { class: 'v', 'data-aiv': a.text }, '0')));
      }
    }
    const mbc = S.project.device.modbus;
    const mbList = (mbc && mbc.enabled ? mbc.items || [] : []).concat(...(({ fieldItems, tcpLinks }) => [fieldItems, tcpLinks.filter((l) => !l.host).flatMap((l) => l.items.map((it) => Object.assign({ devName: l.devName }, it)))])(T.plcContext(S.sol, S.project)));
    mbList.forEach((it, k) => {
      if (+it.fc !== 3 && +it.fc !== 4) return;
      const a = T.parseAddress(it.addr);
      if (!a || a.area !== T.AREA.I) return;
      for (let r = 0; r < Math.min(+it.qty || 1, 8); r++) {
        const at = T.parseAddress('%IW' + (a.offset + r * 2));
        const nm = nameFor(at.text) || (it.devName ? `${it.devName}, ${(+it.reg || 0) + r}. regiszter` : `Modbus ${k + 1}. tétel, ${(+it.reg || 0) + r}. regiszter`);
        wrap.append(h('div', { class: 'io-row' }, h('span', { class: 'a' }, at.text), h('span', { class: 'n', title: nm }, nm),
          h('input', { type: 'number', class: 'mb-sim', 'data-mbv': at.text, disabled: !sim, style: { width: '80px' }, title: sim ? 'Szimulált Modbus-érték (Int)' : 'Élő érték',
            onchange: (e) => simAnalog(at, Math.max(-32768, Math.min(32767, Math.round(+e.target.value) || 0)) & 0xFFFF) })));
      }
    });
    void syms;
    return wrap;
  }
  function memNow() { return S.target === 'sim' ? (S.sim.vm ? S.sim.vm.mem : null) : (S.snap ? S.snap.mem : null); }
  function simSet(a, v) { if (!S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba (Letöltés).'); return; } S.sim.vm.setBit(a.area, a.offset, a.bit, v); updateCardsLive(); }
  function simToggle(a) { if (!S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba (Letöltés).'); return; } S.sim.vm.setBit(a.area, a.offset, a.bit, !S.sim.vm.getBit(a.area, a.offset, a.bit)); updateCardsLive(); }
  function simAnalog(a, v) { if (!S.sim.vm) return; const m = S.sim.vm.mem[0]; m[a.offset] = (v >> 8) & 0xFF; m[a.offset + 1] = v & 0xFF; const s = $(`[data-aiv="${a.text}"]`); if (s) s.textContent = v; }
  function updateCardsLive() {
    const st = cpuState();
    const set = (id, cls, on) => { const e = document.getElementById(id); if (e) e.className = 'dotled ' + (on ? cls : ''); };
    set('led-run', 'run', st === 'RUN'); set('led-stop', 'stop', st === 'STOP'); set('led-err', 'err', st === 'HIBA');
    const kv = $('#cpu-kv');
    if (kv) {
      const rows = [];
      if (S.target === 'sim') {
        rows.push(['Állapot', S.sim.vm ? S.sim.state : 'nincs program'], ['Ciklusidő', fmtUs(S.sim.cycleUs)], ['Ciklusok', S.sim.scans]);
        if (S.sim.fault) rows.push(['Hiba', S.sim.fault]);
        if (S.sim.vm) rows.push(['Online ≡ offline', S.compiled && S.sim.loadedCrc === S.compiled.crc ? '✓ egyezik' : '✗ eltér']);
      } else if (S.plc) {
        rows.push(['Állapot', S.plc.state], ['Lapka / FW', S.plc.chip + ' / ' + S.plc.firmware], ['Ciklusidő', fmtUs(S.plc.cycleUs) + ' (max ' + fmtUs(S.plc.cycleMaxUs) + ')'], ['Program', S.plc.hasProgram ? S.plc.programName : '—'], ['Online ≡ offline', S.compiled && S.plc.crc === S.compiled.crc ? '✓ egyezik' : '✗ eltér']);
        if (S.plc.clockJumps) rows.push(['Óraugrás', S.plc.clockJumps + ' × (kiszűrve, a PLC fut tovább)']);
        if (S.plc.fault) rows.push(['Hiba', S.plc.fault]);
      } else rows.push(['Kapcsolat', 'nincs']);
      kv.innerHTML = '';
      rows.forEach(([a, b]) => kv.append(h('span', {}, a), h('span', {}, String(b))));
    }
    const mem = memNow();
    $$('[data-io]').forEach((e) => {
      const a = T.parseAddress(e.dataset.io);
      const v = mem && a ? (mem[a.area][a.offset] >> a.bit) & 1 : 0;
      e.classList.toggle('on', !!v);
    });
    $$('[data-ai]').forEach((e) => {
      if (S.target === 'sim' || !mem) return;
      const a = T.parseAddress(e.dataset.ai);
      const v = (mem[0][a.offset] << 8 | mem[0][a.offset + 1]) << 16 >> 16;
      e.value = v; const s = $(`[data-aiv="${a.text}"]`); if (s) s.textContent = v;
    });
    $$('[data-mbv]').forEach((e) => {
      if (!mem || (S.target === 'sim' && document.activeElement === e)) return;
      const a = T.parseAddress(e.dataset.mbv);
      e.value = (mem[0][a.offset] << 8 | mem[0][a.offset + 1]) << 16 >> 16;
    });
  }

  // ---------------- Állapotsor ----------------
  function renderStatus() {
    const s = $('#status');
    s.innerHTML = '';
    // online állapot (TIA: narancs sáv): a felület szélei narancsszínűek, amíg él a kapcsolat a PLC-vel
    document.body.classList.toggle('plc-online', !!(S.link && S.target === 'plc'));
    if (!S.sol) return;
    const st = cpuState();
    const match = S.compiled && (S.target === 'sim' ? S.sim.vm && S.sim.loadedCrc === S.compiled.crc : S.plc && S.plc.crc === S.compiled.crc);
    s.append(...[
      h('span', { title: window.TPLC_BUILD ? 'Build: ' + window.TPLC_BUILD : '' }, 'TaltosPLC Studio ' + T.VERSION + (window.TPLC_BUILD ? ' · ' + window.TPLC_BUILD.split(' ')[0] : '')),
      h('span', {}, 'Projekt: ' + (S.sol.name || '') + (S.dirty ? ' *' : '') + (S.fileName ? '  (' + S.fileName + ')' : '')),
      S.project ? h('span', {}, 'Aktív: ' + S.project.device.name) : null,
      h('span', { class: 'sp' }),
      h('span', { class: S.link && S.target === 'plc' ? 'st-online' : '' }, S.target === 'sim' ? 'Cél: Szimulátor' : 'Cél: ESP32' + (S.link ? (S.link.kind === 'net' ? ` – ● Online, ${viaW()}: ` + S.link.base.replace(/^https?:\/\//, '') + (linkOpen() ? ' · VÉDELEM NÉLKÜL' : S.link.trusted ? ' · megbízható gép' : '') : ' – ● Online, USB' + (S.plc && S.plc.chip ? ': ' + S.plc.chip : '') + (linkOpen() ? ' · VÉDELEM NÉLKÜL' : '')) : (netReconnecting || reconnecting ? ' – visszakapcsolódás…' : ' – nincs kapcsolat'))),
      st ? h('span', {}, 'CPU: ' + st) : null,
      (S.target === 'sim' ? S.sim.vm : S.plc) ? h('span', {}, match ? 'Online ≡ offline ✓' : 'Online ≠ offline') : null,
      S.project && gyarLink() ? h('span', { id: 'st-gyar', style: { color: '#ffc861' }, title: 'A bemeneteket a Táltos Gyár gépe adja, a kimenetek azt mozgatják' }, '● Táltos Gyár: ' + gyarLink().scene + (gyReal() ? ' – valódi PLC' : '')) : null,
      S.selSlot ? h('span', { style: { color: '#9cc4ff' } }, `▼ Beszúrás: ${S.selSlot.net + 1}. hálózat, kijelölt pont (Esc: mégse)`) : null,
      S.monitor ? h('span', { style: { color: '#8ff0b0' } }, '● Megfigyelés') : null].filter(Boolean));
  }

  // ==================================================================
  // Táltos Gyár – élő kapcsolat (gyarlink.js): a szimulált PLC bemeneteit a Gyár gépe adja
  // ==================================================================
  let GY = null;
  const gyarLink = () => (GY && S.project ? GY.linkOf(S.project.id) : null);
  // valódi PLC a Gyárban (gyarreal.js, 0.30.0): az USB-n kapcsolt lap programja hajtja a gépet
  const GR = window.TPLC_GYARREAL.create({
    now: () => performance.now(), link: () => (S.link && S.link.kind === 'usb' && S.linkPlc === GR.plcId && (usbSel === realSel || (usbSel && realSel && realSel.mac && usbSel.mac === realSel.mac)) ? S.link : null),
    drive: () => (GY && GR.on() ? GY.linkOf(GR.plcId) : null), changed: () => { renderStatus(); renderCards(); if (GY) GY.info(); },
  });
  const gyReal = () => !!S.project && GR.is(S.project.id);
  const byGyar = (a) => (S.target === 'sim') !== gyReal() && !!GY && a.area === T.AREA.I && GY.driven(S.project.id, a.offset, a.bit);
  function openGyar() {
    // az asztali alkalmazásban, a letöltött egyfájlos változatnál és a weben más néven van
    const url = window.taltosDesktop ? 'gyar.html' : location.protocol === 'file:' ? 'TaltosGyar.html' : 'gyar/';
    const w = Math.min(1500, Math.round(screen.availWidth * 0.8)), ht = Math.round(screen.availHeight * 0.85);
    window.open(url, '_blank', `noopener,popup,width=${w},height=${ht}`);
  }
  function gyarCard() {
    const l = gyarLink();
    return h('div', { class: 'sect', id: 'gyar-card' }, h('h4', {}, 'Táltos Gyár (szimulált gép)'),
      l ? h('div', { class: 'kv' }, h('span', {}, 'Kapcsolat'), h('span', {}, '● élő'), h('span', {}, 'Jelenet'), h('span', {}, l.scene))
        : h('div', { class: 'hint' }, 'Nincs kapcsolódva. A Gyárban válaszd a „Studio (élő)” módot: a gép érzékelői adják a bemeneteket, a program kimenetei mozgatják a gépet.'),
      l ? null : h('button', { class: 'btn', id: 'btn-gyar', style: { marginTop: '6px' }, onclick: openGyar }, 'Táltos Gyár megnyitása…'),
      realPart());
  }
  // a kártya „valódi PLC” része: ki hajtja a gépet, a szimulátor vagy az USB-n kapcsolt lap
  function realPart() {
    if (practice() || (S.target === 'sim' && !gyReal())) return null;
    const gap = { style: { marginTop: '8px' } };
    if (gyReal()) return h('div', gap,
      h('div', { class: 'kv' }, h('span', {}, 'A gépet hajtja'), h('b', { id: 'gy-real' }, `valódi PLC (${S.plc ? S.plc.chip : 'nincs USB-kapcsolat'})`), h('span', {}, 'Valódi kimenetek'), h('span', {}, GR.outs ? 'kapcsolnak' : 'tiltva')),
      h('button', { class: 'btn', id: 'btn-real-off', style: { marginTop: '6px' }, onclick: () => realOff() }, 'Vissza a szimulátorra…'));
    if (!S.link) return h('div', { class: 'hint', style: { marginTop: '8px' } }, 'A gépet valódi PLC is hajthatja: kapcsolódj hozzá USB-n.');
    if (S.link.kind !== 'usb') return h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Valódi PLC csak USB-n kapcsolva hajthatja a gépet.');
    return h('div', gap, S.plc && S.plc.proc ? h('div', { class: 'cat-warn', id: 'gy-left' }, 'A PLC szimulált üzemben maradt: a bemeneteit nem a lábairól veszi, a valódi kimenetei tiltva vannak.') : null,
      h('button', { class: 'btn pri', id: 'btn-real-on', onclick: realOn }, 'A valódi PLC hajtsa a gépet…'),
      S.plc && S.plc.proc ? h('button', { class: 'btn', id: 'btn-real-end', style: { marginLeft: '6px' }, onclick: () => realOff() }, 'Kilépés a szimulált üzemből…') : null);
  }
  async function realOn() {
    const link = S.link, plc = S.project; if (!link || link.kind !== 'usb' || !plc) return;
    if (T.versionLess(S.plc.firmware, '0.18.0')) {
      if (await modal('Firmware-frissítés szükséges', h('div', {}, h('p', { style: { marginTop: 0 } }, `Ahhoz, hogy a valódi PLC hajtsa a Táltos Gyár gépét, 0.18.0-s vagy újabb firmware kell. A lapon ${S.plc.firmware} fut.`), h('p', {}, 'A lapon lévő program a frissítéskor megmarad.')),
        [{ label: 'Mégse', value: false }, { label: 'Firmware telepítése…', value: true, cls: 'pri' }])) firmwareHelp();
      return;
    }
    const outs = h('input', { type: 'checkbox', id: 'real-outs' });
    const go = await modal('Valódi PLC a Táltos Gyárban', h('div', {},
      h('p', { style: { marginTop: 0 } }, `A Gyár gépét a(z) ${plc.device.name} (${S.plc.chip}) lapon futó program vezérli majd, a Studio az USB-n közvetít.`),
      h('ul', {}, h('li', {}, 'A gép által használt bemeneteket a Gyár érzékelői adják, a lábakon lévő jel ezeknél nem számít. A többi bemenet a lábakról jön.'),
        h('li', {}, 'A lap valódi kimenetei tiltva vannak, a Modbus-írások és a PUT-kérések is.'),
        h('li', {}, 'Ha a Gyár vagy az USB elhallgat, a gép bemenetei 0-ra állnak, a kimenetek tiltva maradnak.'),
        h('li', {}, 'Kilépéskor a CPU STOP-ba kerül. A PLC újraindítása is kilép, utána a program már a valódi lábakkal fut.')),
      S.plc.hasProgram && S.compiled && S.plc.crc !== S.compiled.crc ? h('div', { class: 'cat-warn' }, 'A lapon lévő program eltér a nyitott projekttől. A megfigyeléshez töltsd le a projektet (Ctrl+L).') : null,
      h('label', { class: 'chk', style: { marginTop: '8px' } }, outs, ' A valódi kimenetek is kapcsoljanak (csak ha semmi veszélyes nincs a lapra kötve)')),
      [{ label: 'Mégse', value: false }, { label: 'Indítás', value: true, cls: 'pri' }]);
    if (!go || S.link !== link || S.project !== plc) return;
    GY.drop(plc.id);
    GR.start(plc.id, outs.checked); realSel = usbSel; GR.kick();
    log('ok', `Táltos Gyár: a gépet a valódi PLC hajtja (${plc.device.name}, ${S.plc.chip}); a valódi kimenetek ${outs.checked ? 'is kapcsolnak' : 'tiltva'}.`);
    GY.info(); renderAll(true);
  }
  let realSel = null;   // melyik lap hajtja a gépet: USB-hiba után csak ugyanaz folytathatja
  async function realOff(quiet) {
    if (!quiet && !(await confirmBox('Kilépés a szimulált üzemből', 'A CPU STOP-ba kerül, a bemenetek újra a PLC lábairól jönnek. RUN-ba kapcsolva a program már a valódi kimeneteket kapcsolja.', 'Kilépés'))) return;
    const link = S.link, id = GR.plcId; if (id) GY.drop(id);
    try {
      if (GR.on() ? !(await GR.stop()) : !link) {
        const m = 'A PLC-vel nincs USB-kapcsolat, ezért szimulált üzemben maradt. Kapcsolódás után az online kártyán lehet kilépni belőle, vagy indítsd újra a lapot.';
        log('warn', m); toast(m, 'err', 9000);
      } else {
        if (!id) await link.procOff();
        if (S.plc) S.plc.proc = 0;
        log('info', 'Táltos Gyár: a PLC kilépett a szimulált üzemből, a CPU STOP-ban van.');
      }
    } catch (e) { log('err', 'Kilépés a szimulált üzemből: ' + e.message); toast('A PLC nem lépett ki a szimulált üzemből: ' + e.message, 'err', 7000); }
    GY.info(); renderAll(true);
  }
  // A Gyárban lévő HMI-elemek képei: az a HMI-terv fut, amelyik a szimulátorba letöltött programhoz tartozik. Szerkesztés után a program
  // CRC-je eltér, ilyenkor a letöltéskori terv marad, amíg újra le nem töltöd (ahogy a valódi panelen is).
  const gyFresh = new Map(), gyKept = new Map();
  function gyarHmi(plcId, id) {
    const plc = plcById(plcId), sim = GR.is(plcId) ? (S.plc && S.plc.hasProgram ? { vm: GR.sim.vm, loadedCrc: S.plc.crc } : null) : S.sims[plcId]; if (!plc || !sim || !sim.vm) return { err: 'program' };
    const key = plcId + '|' + id; let f = gyFresh.get(key);
    if (!f) {
      try { const c = plc === S.project && S.compiled ? S.compiled : T.compileProject(plc, T.plcContext(S.sol, plc)); f = { crc: c.errors.length ? null : c.crc, hc: T.compileHmiOf(S.sol, plc, id, c) }; } catch (e) { console.error(e); f = { crc: null, hc: null }; }
      if (S.project) T.useTypes(S.project);
      gyFresh.set(key, f);
    }
    if (f.crc !== null && f.crc === sim.loadedCrc) {
      if (!f.hc) return { err: 'nincs' };
      if (!f.hc.ok) return { err: 'hiba: ' + f.hc.errors[0].msg };
      gyKept.set(key, f); return { hc: f.hc };
    }
    const k = gyKept.get(key); return k && k.crc === sim.loadedCrc ? { hc: k.hc } : { err: 'letoltes' };
  }
  // a lapon futó program Modbus-tételei (a Gyár érzékelőinek): csak ha a lapon a nyitott projekt programja fut
  function realVm(plc) {
    const c = plc === S.project ? S.compiled : null; if (!c || !c.image || !S.plc || S.plc.crc !== c.crc) return null;
    if (!c.gyHead) c.gyHead = { header: T.readImageHeader(c.image) };
    return c.gyHead;
  }
  function initGyar() {
    const simPins = (d) => d.pins.filter((p) => (p.kind === 'DI' || p.kind === 'DO') && p.addr).map((p) => T.parseAddress(p.addr)).filter(Boolean).map((a) => a.text);
    GY = window.TPLC_GYARLINK.create({
      now: () => performance.now(), tick: () => { simTick(); GR.kick(); }, project: () => (S.sol ? S.sol.name : ''),
      plcs: () => plcs().map((plc) => ({ plc, sim: GR.is(plc.id) ? GR.sim : S.sims[plc.id], real: GR.is(plc.id), active: plc === S.project, cpu: T.cpuOf(plc.device), pins: simPins(plc.device), tags: plc.tags.map((t) => ({ name: t.name, type: t.type, addr: t.addr })), hmis: T.hmisOf(S.sol, plc), bus: T.busOf(GR.is(plc.id) ? realVm(plc) : (S.sims[plc.id] || {}).vm, plcs().filter((q) => q !== plc).map((q) => (S.sims[q.id] || {}).vm)) })),
      hmi: gyarHmi, serve: (hc, vm, m) => (GR.on() && vm === GR.sim.vm ? GR.serve(hc, m) : T.hmiServe(hc, vm, m)),
      changed: (l, on) => {
        log(on ? 'ok' : 'info', on ? `Táltos Gyár kapcsolódott: ${l.scene}. A bemeneteket a gép érzékelői adják.` : `Táltos Gyár: a kapcsolat megszűnt (${l.scene}), a gép bemenetei 0-ra álltak.`);
        if (on) toast('Táltos Gyár kapcsolódott: ' + l.scene + (GR.on() ? '. A gépet a valódi PLC hajtja.' : S.target === 'sim' ? '' : '. A gépet a szimulátor vezérli, ezért a megfigyeléshez a célrendszer legyen Szimulátor.'), 'ok');
        renderCards(); renderStatus();
      },
      addTags: (id, list) => {
        const plc = plcById(id); if (!plc || !Array.isArray(list)) return { ok: false, msg: 'A PLC már nincs a projektben.' };
        const names = new Set(plc.tags.map((t) => t.name.toLowerCase())), addrs = new Set(plc.tags.map((t) => (T.parseAddress(t.addr) || {}).text)), add = [];
        for (const t of list.slice(0, 1024)) {
          const a = T.parseAddress(String(t.addr || ''));
          if (!a || a.width !== 0 || (a.area !== T.AREA.I && a.area !== T.AREA.Q) || addrs.has(a.text)) continue;
          const base = String(t.name || 'Jel').replace(/[".]/g, '_').slice(0, 60); let nm = base, k = 1;
          while (names.has(nm.toLowerCase())) nm = base + '_' + (++k);
          names.add(nm.toLowerCase()); addrs.add(a.text); add.push({ name: nm, type: 'Bool', addr: a.text, comment: String(t.comment || '').slice(0, 200) });
        }
        if (add.length) { mutate(() => { plc.tags.push(...add); }); log('ok', `Táltos Gyár: ${add.length} új PLC-változó (${plc.device.name}).`); }
        return { ok: true, msg: add.length ? `${add.length} változó felvéve a Studióban (${plc.device.name}).` : 'Minden jelnek van már változója.' };
      },
      // a Gyár gépe több I/O-t használ, mint amennyi a PLC-n van: váltás a szimulált CPU-ra, ill. a modulsor bővítése
      growCpu: async (id, addrs) => {
        const plc = plcById(id); if (!plc || !Array.isArray(addrs)) return { ok: false, msg: 'A PLC már nincs a projektben.' };
        const need = addrs.slice(0, 1024).map(String), virt = T.isVirtual(plc.device), c = T.catalogPlc(T.SIM_CPU);
        if (!virt && !(await confirmBox('Kérés a Táltos Gyárból', `A gép több be- és kimenetet használ, mint amennyi a(z) ${plc.device.name} (${(T.catalogOf(plc.device) || {}).name}) PLC-n van. Átváltasz ${c.name} típusra? Ez szimulált PLC: a program és a címek maradnak, de valódi lapra így nem tölthető le.` + (practice() ? '' : ' Szimulált PLC csak a Gyakorlótérben van, ezért a projekt másolata oda kerül át; a PLC-térben mentett fájl nem változik.'), 'Váltás'))) return { ok: false, msg: 'A Studióban nem váltottak CPU-típust.' };
        if (!virt && S.link && S.project === plc) await disconnectPlc();
        const moved = !virt && !practice(); if (moved) detachFile();
        mutate(() => { if (virt) T.growRack(plc.device, need); else T.setCpu(plc, T.SIM_CPU, [...ioAddrsOf(plc), ...need]); if (moved) { S.sol.space = 'sim'; enterSpace(); } });
        if (S.project === plc && S.target !== 'sim') setTarget('sim');
        log('ok', `Táltos Gyár: ${plc.device.name} – ${c.name}, ${plc.device.modules.length} modul. Töltsd le újra a szimulátorba.`);
        return { ok: true, msg: `A Studióban a(z) ${plc.device.name} már ${c.name}, elég be- és kimenettel. Ha a program futott, töltsd le újra (Ctrl+L).` };
      },
      openProject: async (raw) => {
        let sol; try { sol = T.normalizeSolution(raw); } catch (e) { return { ok: false, msg: 'A projekt nem nyitható meg: ' + e.message }; }
        if (!(await confirmBox('Projekt a Táltos Gyárból', `A Táltos Gyár átadta a(z) „${sol.name}” projektet. Megnyitod?` + (S.sol && S.dirty ? ' A jelenlegi projekt nem mentett változásai elvesznek.' : ''), 'Megnyitás'))) return { ok: false, msg: 'A Studióban nem nyitották meg a projektet.' };
        if (S.link) await disconnectPlc();
        loadProject(raw, '', null, 'sim'); S.dirty = true; if (S.target !== 'sim') setTarget('sim');
        S.card = 'online'; renderAll();
        toast('Projekt megnyitva. Letöltés a szimulátorba (Ctrl+L), és a gép elindul.', 'ok', 6000);
        return { ok: true, msg: 'A Studio megnyitotta a projektet. Ott töltsd le a szimulátorba (Ctrl+L).' };
      },
    });
    setInterval(() => { GY.poll(); stationWatch(); }, 500); setInterval(() => { if (GR.on() && !plcById(GR.plcId)) GR.plcId = null; GR.kick(); }, 20);
    window.addEventListener('pagehide', (e) => { if (!e.persisted) GY.close(); });
  }

  // ==================================================================
  // Szimulátor (PLCSIM)
  // ==================================================================
  let simTimer = null;
  function simEnsureTimer() {
    // szabadon futó ciklus: 4 ms-onként egy kb. 2 ms-os szeletben annyi ciklus, amennyi belefér
    // (a böngésző nem engedi a folyamatos futást); rögzített ciklusidőnél a saját ütemében, PLC-nként
    if (!simTimer) simTimer = setInterval(simTick, 4);
  }
  // Szimulációs eszközök (0.21.0): ha a Gyár nem hajtja őket, a Studio szimulátora játssza el a válaszaikat
  const simDevs = new Map();   // eszköz-azonosító → { d: simDevice, power, en }
  let simDevAt = 0;
  function simDevOf(d) {
    if (!T.SIM_DEVS[d.tdd]) return null;
    let x = simDevs.get(d.id); if (!x || x.d.id !== d.tdd) simDevs.set(d.id, x = { d: T.simDevice(d.tdd), power: true, en: true, di: 0, short: 0 });
    return x;
  }
  // a Gyár felel-e az eszköz helyett (az állapotbájtját ő írja)
  function gyarDrives(d) { const a = d.master && T.parseAddress(d.statusAddr || ''); return !!(GY && a && GY.driven(d.master, a.offset, 0)); }
  function simDevsOf(plc) { return fieldDevs().filter((d) => d.master === plc.id && T.SIM_DEVS[d.tdd] && !gyarDrives(d)).map((d) => ({ conn: d.conn, slave: +d.slave, ip: d.ip, name: d.phys ? d.phys.name : '', sim: simDevOf(d).d })); }
  function simDevTick() {
    const now = performance.now(), dt = Math.min(0.5, (now - simDevAt) / 1000); simDevAt = now;
    for (const d of fieldDevs()) { const x = simDevOf(d); if (x) T.simDevStep(x.d, dt, x); }
  }
  function simTick() {
    if (!S.sol) return;
    const run = plcs().filter((p) => { const x = S.sims[p.id]; return x && x.vm && x.state === 'RUN'; });
    const share = run.length ? 2 / run.length : 0;
    for (const p of run) simRun(p, share);
    // eszközök közti kommunikáció (TáltosBus / TáltosNet, PUT/GET) a szimulált PLC-k között – STOP-ban is (csak olvas)
    simDevTick();
    const live = plcs().map((p) => ({ plc: p, sim: S.sims[p.id] })).filter((x) => x.sim && x.sim.vm && x.sim.vm.header);
    if (live.some((x) => x.sim.vm.header.mbServer || x.sim.vm.header.tcpLinks || x.sim.vm.header.pgConns || (x.sim.vm.header.modbus && x.sim.vm.header.modbus.items.length))) {
      try { T.simComm(live.map((x) => ({ plc: x.plc, vm: x.sim.vm, run: x.sim.state === 'RUN', devs: simDevsOf(x.plc) })), Math.floor(performance.now())); } catch (e) { console.error(e); }
    }
  }
  function simRun(p, share) {
    const sim = S.sims[p.id], vm = sim.vm;
    const ms = p.device.minCycleMs | 0;
    const now = performance.now();
    sim.free = ms === 0;
    // megszakítás-OB-k (0.15.0): ciklus közben a VM a böngésző óráját kérdezi; rögzített ciklusidőnél a várakozás alatt is futnak
    vm.irqHook = () => Math.floor(performance.now()) >>> 0;
    if (!sim.free) {
      if (now < sim.next) {
        if (vm.irq && vm.irq.length && !vm.irqIdle(Math.floor(now) >>> 0)) simFault(p, sim);
        return;
      }
      sim.next = Math.max(sim.next + ms, now - ms);
    }
    const maxUs = (p.device.maxCycleMs || 150) * 1000;
    const slice = now + (sim.free ? share : 0);
    let ok = true;
    let wd0 = 0;
    vm.onRetrig = () => { wd0 = performance.now(); };   // RE_TRIGR: a ciklusidő-felügyelet innen számol újra
    do {
      const t0 = performance.now();
      wd0 = t0;
      ok = vm.scan(Math.floor(performance.now()) >>> 0, !!sim.first);
      sim.first = false;
      const t1 = performance.now();
      sim.cycleUs = Math.round((t1 - t0) * 1000);
      sim.scans++;
      const wdUs = Math.round((t1 - wd0) * 1000);
      if (ok && wdUs > maxUs) {
        // időhiba-OB (OB80): az első túllépésnél RUN marad és az OB80 fut; a kétszeres ciklusidőn túl leáll
        if (vm.irq && vm.irq.some((e) => e.kind === 4) && wdUs <= 2 * maxUs) { vm.timeError(1, 1); log('warn', `Szimulátor (${p.device.name}): ciklusidő-túllépés (${Math.round(wdUs / 1000)} ms) – az időhiba-OB fut, a CPU RUN-ban marad.`); }
        else { ok = false; vm.fault = `Ciklusidő-túllépés: ${Math.round(wdUs / 1000)} ms > ${maxUs / 1000} ms`; }
      }
      if (ok && vm.stopReq) break;
    } while (ok && sim.free && performance.now() < slice);
    if (vm.idxErrs !== (sim.idxSeen || 0)) {
      // tartományon kívüli tömbindex: a CPU RUN-ban marad, a művelet elmarad (ENO = 0) – a naplóba legfeljebb 10 s-onként
      const L = vm.idxLast, t = performance.now();
      if (!sim.idxLogAt || t - sim.idxLogAt > 10000) {
        if (!sim.idxLogAt) toast(`${p.device.name}: tömbindex a tartományon kívül (${L.ix}, megengedett ${L.lo}..${L.hi}) – a művelet elmaradt (ENO = 0). Részletek a naplóban.`, 'err', 6000);
        sim.idxLogAt = t; sim.idxSeen = vm.idxErrs;
        log('warn', `Szimulátor (${p.device.name}): tömbindex a tartományon kívül: ${L.ix} (${L.lo}..${L.hi}) – az elem olvasása 0, írása elmarad, a doboz ENO-ja 0; eddig ${vm.idxErrs} alkalommal.`);
      }
    }
    if (ok && vm.stopReq) {
      // STP utasítás: a ciklus végén STOP (a kimenetek kikapcsolnak)
      sim.state = 'STOP'; vm.mem[1].fill(0);
      log('warn', `Szimulátor (${p.device.name}): az STP utasítás STOP állapotba kapcsolta a CPU-t.`);
      toast(`${p.device.name}: STP utasítás – a CPU STOP állapotba váltott.`, 'ok', 5000);
      renderToolbar(); renderStatus();
      return;
    }
    if (!ok) simFault(p, sim);
  }
  function simFault(p, sim) {
    const vm = sim.vm;
    sim.state = 'HIBA'; sim.fault = vm.fault;
    vm.mem[1].fill(0);
    log('err', `Szimulátor (${p.device.name}): CPU hiba – ` + vm.fault);
    toast(`${p.device.name}: a CPU HIBA állapotba lépett: ` + vm.fault, 'err');
    renderToolbar(); renderStatus();
  }
  function simSnapshot() { return S.sim.vm ? { mem: S.sim.vm.mem, trace: S.sim.vm.trace } : null; }

  // ==================================================================
  // PLC kapcsolat (Web Serial)
  // ==================================================================
  // A Web Serial a Chromium-alapú böngészőkben (Chrome, Edge, Opera) és az asztali alkalmazásban kiforrott. A Firefox (151+)
  // saját megvalósítása még hiányos: 2026-12-15 a felhasználónál az Arduino-feltöltés Firefoxban nem ment, Chrome-ban igen.
  // Ezért a nem Chromium-alapú böngészőben az USB-s funkciók előtt egyértelmű figyelmeztetés jelenik meg.
  function serialBrowser(ua) {
    ua = ua == null ? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '') : ua;
    if (typeof window !== 'undefined' && window.taltosDesktop) return { ok: true, name: 'asztali alkalmazás' };
    const ff = /Firefox\/(\d+)/.exec(ua);
    if (ff) return { ok: false, name: 'Firefox ' + ff[1] };
    const m = /(Edg|OPR|Chrome|Chromium|Electron)\/(\d+)/.exec(ua);
    if (m) return { ok: true, name: (m[1] === 'Edg' ? 'Edge' : m[1] === 'OPR' ? 'Opera' : m[1]) + ' ' + m[2] };
    return { ok: false, name: /Safari\//.test(ua) ? 'Safari' : 'ez a böngésző' };
  }
  const SERIAL_ADVICE = 'Az USB-s funkciókhoz (firmware-feltöltés, PLC-kapcsolat, panel-letöltés) Google Chrome, Microsoft Edge vagy a TaltosPLC Studio asztali alkalmazása kell.';
  // figyelmeztető sáv az USB-s ablakokba (null, ha a böngésző rendben van)
  function browserWarn() {
    const b = serialBrowser();
    if (b.ok) return null;
    return h('div', { class: 'io-warn browser-warn', style: { marginBottom: '8px' } }, h('b', {}, `⚠ ${b.name} – az USB-kapcsolat itt nem megbízható.`), ' ',
      'Ebben a böngészőben a soros port kezelése hiányos (pl. az Arduino-feltöltés nem megy). ' + SERIAL_ADVICE);
  }
  let browserWarned = false;
  // USB-s művelet előtt: nem Chromium-alapú böngészőben egyszer (munkamenetenként) rákérdez – true = mehet tovább
  async function confirmSerialBrowser() {
    const b = serialBrowser();
    if (b.ok || browserWarned) return true;
    const go = await modal('Chrome vagy Edge ajánlott', h('div', {},
      h('p', {}, h('b', {}, b.name), ' böngészőben a soros (USB) kapcsolat még hiányosan működik – például az Arduino-feltöltés itt nem megy, Chrome-ban igen.'),
      h('p', {}, SERIAL_ADVICE)),
      [{ label: 'Mégse', value: false }, { label: 'Folytatás így is', value: true, cls: 'pri' }]);
    if (go) browserWarned = true;
    return !!go;
  }
  const USB_FILTERS = [{ usbVendorId: 0x303A }, { usbVendorId: 0x10C4 }, { usbVendorId: 0x1A86 }, { usbVendorId: 0x0403 }, { usbVendorId: 0x2341 }, { usbVendorId: 0x2A03 }];
  async function connectPlc() {
    if (S.link || simOnly()) return;
    if (S.target !== 'plc') setTarget('plc');
    if (!('serial' in navigator)) {
      modal('Az USB-kapcsolat nem érhető el', h('div', {}, h('p', {}, 'Ez a környezet nem támogatja a soros (USB) kapcsolatot.'), h('p', {}, 'Használd a TaltosPLC Studio asztali alkalmazást, vagy nyisd meg a programot Google Chrome vagy Microsoft Edge böngészőben.')), [{ label: 'OK', value: 1, cls: 'pri' }]);
      return;
    }
    if (!(await confirmSerialBrowser())) return;
    let port;
    try {
      port = await navigator.serial.requestPort({ filters: USB_FILTERS });
    } catch (e) {
      if (e.name === 'NotFoundError') {
        const again = await confirmBox('Nincs kiválasztott eszköz', 'Nem választottál portot. Ha az ESP32 nem jelenik meg a listában, megmutassam az összes soros portot?', 'Összes port');
        if (!again) return;
        try { port = await navigator.serial.requestPort(); } catch (e2) { return; }
      } else { toast('Port választási hiba: ' + e.message, 'err'); return; }
    }
    await connectPort(port);
  }
  // Egyszerre egy USB-s kapcsolódás futhat. A kézi elsőbbséget élvez: a háttérben futó visszakapcsolódás félbeszakad és elengedi a
  // portot – addig a kézi „The port is already open” hibát kapott (2026-12-27).
  let connecting = null, tryLink = null, yielding = 0;
  // a futó visszakapcsolódási próbálkozás leállítása; visszatéréskor a port szabad
  async function stopTrying() {
    yielding++;
    try {
      while (connecting) {
        if (tryLink) { tryLink.cancelled = true; tryLink.close(); }
        await connecting;
      }
    } finally { yielding--; }
  }
  // A kiválasztott lap. Web Serialon a port csak a gyártót és a típust árulja el, ami két ESP32-nél azonos, ezért megjegyezzük a
  // választáskor jelen lévő többi portot (azok biztosan mások), kapcsolódás után pedig a lap MAC-címét és a lapkát. 2026-12-27: a
  // választott C6C nem válaszolt, és a Studio magától a másik lapra (S3) kapcsolódott – a letöltés rossz lapra ment volna.
  let usbSel = null;   // { port, vid, pid, others: Set, mac, chip }
  const serialPorts = async () => { try { return await navigator.serial.getPorts(); } catch (e) { return []; } };
  async function chooseUsb(port) {
    const i = port.getInfo() || {};
    const same = usbSel && usbSel.port === port ? usbSel : null;
    const others = new Set((await serialPorts()).filter((p) => p !== port));
    usbSel = { port, vid: i.usbVendorId, pid: i.usbProductId, others, mac: same ? same.mac : null, chip: same ? same.chip : null };
    return usbSel;
  }
  // A kiválasztott lap portja most: ugyanaz a port, vagy (újraindulás után) az újonnan megjelent, azonos típusú. Ha nem dönthető el,
  // melyik az, akkor null – másik lapot nem nyitunk meg helyette.
  async function findUsb(u) {
    const ports = await serialPorts();
    if (ports.includes(u.port)) return u.port;
    const cand = ports.filter((p) => { const i = p.getInfo() || {}; return !u.others.has(p) && i.usbVendorId === u.vid && i.usbProductId === u.pid; });
    if (u.mac) return cand[0] || null;   // megnyitás után a MAC-cím dönt
    return cand.length === 1 && [...u.others].every((p) => ports.includes(p)) ? cand[0] : null;
  }
  async function waitUsb(u, ms) {
    for (const end = Date.now() + ms; ;) {
      const p = await findUsb(u);
      if (p || Date.now() > end) return p;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  const chipNorm = (x) => String(x || '').toUpperCase().replace(/^SIM-/, 'ESP32-');

  async function connectPort(port, silent, sel) {
    if (silent && (connecting || yielding)) return;
    await stopTrying();
    if (S.link) return;
    if (!sel) sel = await chooseUsb(port);
    connecting = connectPortNow(port, sel, silent, silent).catch((e) => { log('err', 'USB-kapcsolódás: ' + e.message); });
    try { await connecting; } finally { connecting = null; }
  }
  async function connectPortNow(port, sel, retried, silent) {
    if (!retried) toast('Kapcsolódás az ESP32-höz…');
    let link;
    try {
      link = await LINK.openWebSerial(port, (ev) => { if (ev === 'lost' && S.link === link) onLinkLost(); });
    } catch (e) {
      if (silent) return;
      if (e.stuck) { toast(e.message, 'err', 12000); log('err', e.message); return; }
      toast('Nem sikerült megnyitni a portot: ' + e.message + ' (Nyitva van máshol, pl. Arduino soros monitorban?)', 'err', 9000);
      return;
    }
    if (silent) { if (yielding) { await link.close(); return; } tryLink = link; }
    try {
      const info = await LINK.waitForPlc(link, 16);
      let mac = null;
      if (!T.versionLess(info.firmware, '0.3.0')) { try { link.ni = await link.netInfo(); mac = link.ni.mac; } catch (e) { /* nem olvasható */ } }
      if (!/[1-9a-f]/.test(mac || '')) mac = null;
      tryLink = null;
      if (link.cancelled || S.link) { await link.close(); return; }   // közben kézi vagy hálózati kapcsolódás indult
      // nem a kézzel választott port: csak akkor jó, ha bizonyítottan ugyanaz a lap
      if (silent || port !== sel.port) {
        const other = (sel.mac && mac && sel.mac !== mac) || (sel.chip && sel.chip !== info.chip);
        if (other || (sel.mac && !mac && port !== sel.port)) {
          await link.close();
          if (other) { sel.others.add(port); log('warn', `A megjelent USB-port másik lap (${info.chip}${mac ? ', ' + mac : ''}), nem az, amelyikkel dolgoztál – nem kapcsolódom rá.`); }
          if (!silent) usbMissing();
          return;
        }
      }
      const prof = S.project ? T.PROFILES[S.project.device.profile] || {} : {};
      if (!silent && prof.chip && chipNorm(prof.chip) !== chipNorm(info.chip)) {
        const msg = `Az aktív PLC (${S.project.device.name}) lapkája ${prof.chip}, a választott porton viszont ${info.chip} van – ez nem erre a lapra készült projekt.`;
        log('warn', msg);
        const go = await modal('Nem ez a lap tartozik a projekthez', h('div', {}, msg), [{ label: 'Kapcsolódás így is', value: true }, { label: 'Mégse', value: false, cls: 'pri' }]);
        if (!go || S.link) { await link.close(); return; }
      }
      sel.port = port; sel.mac = mac || sel.mac; sel.chip = info.chip; sel.flashed = false;
      S.link = link; S.port = port; S.plc = info; S.forces = new Map(); S.linkPlc = S.project ? S.project.id : null;
      log('ok', `Kapcsolódva: ${info.chip}, firmware ${info.firmware}, CPU ${info.state}.`);
      if (silent) {
        const bt = bootText(info);
        log(info.state === 'HIBA' ? 'err' : 'warn', 'Visszakapcsolódva a PLC-hez.' + (bt ? ' Utolsó indulás oka: ' + bt + '.' : '') + (info.state === 'HIBA' ? ' CPU HIBA: ' + info.fault : ''));
      }
      toast(`Kapcsolódva: ${info.chip} (${info.state})`, 'ok');
      pollLoop();
      renderAll(true);
    } catch (e) {
      tryLink = null;
      const reboot = async () => {
        log('info', 'A PLC nem válaszol – újraindítom a lapot és újrapróbálom…');
        toast('Nincs válasz – a lap újraindítása…');
        try {
          if (link.closed) link = await LINK.openWebSerial(port);
          await Promise.race([window.TPLC_FLASH.rebootPort(port), new Promise((r) => setTimeout(r, 4000))]);
        } catch (e2) { /* */ }
        await link.close();
        await new Promise((r) => setTimeout(r, 1800));
        const again = await waitUsb(sel, 6000);
        if (!again) { usbMissing(); return; }
        return connectPortNow(again, sel, true);
      };
      // Firmware-telepítés után a lap letöltő módban ragadhat: ilyenkor magától újraindítjuk. Máskor csak kérésre, mert a program az
      // USB-hiba alatt is futhat, és az újraindítás a kimeneteket is kikapcsolja.
      if (!retried && sel.flashed && window.TPLC_FLASH) return reboot();
      await link.close();
      if (silent) return;
      log('err', 'A PLC nem válaszol USB-n. A lapot nem indítottam újra.');
      modal('A PLC nem válaszol', h('div', {},
        h('p', {}, 'A port megnyílt, de a kiválasztott lapról nem jött válasz a TaltosPLC firmware-től. Másik lapra nem kapcsolódtam helyette.'),
        h('ul', {}, h('li', {}, 'Fel van töltve a TaltosPLC Runtime firmware az ESP32-re? Ha nem: PLC → Firmware telepítése… (egy gombnyomás).'),
          h('li', {}, 'A program közben futhat a lapon. Előbb húzd ki és dugd vissza az USB-kábelt (leválasztónál a számítógép felőli oldalon is), és próbáld újra.'),
          h('li', {}, 'Ha ez nem segít, a lap innen is újraindítható. Ekkor a program leáll, és a kimenetek kikapcsolnak.'))), [{ label: 'Firmware telepítése…', value: 'fw' }].concat(window.TPLC_FLASH ? [{ label: 'A lap újraindítása', value: 'rst' }] : [], [{ label: 'OK', value: 1, cls: 'pri' }]))
        .then((v) => { if (v === 'rst' && !S.link) { connecting = reboot().catch((e2) => log('err', 'USB-kapcsolódás: ' + e2.message)).finally(() => { connecting = null; }); } if (v === 'fw') { S.port = port; firmwareHelp(); } });
    }
  }
  function usbMissing() {
    log('err', 'A kiválasztott lap USB-portja eltűnt – nincs kapcsolat.');
    modal('A kiválasztott lap eltűnt', h('div', {},
      h('p', {}, 'A lap nem válaszolt, és az újraindítása után az USB-portja nem jött vissza (vagy nem dönthető el, melyik az). Másik lapra nem kapcsolódtam helyette.'),
      h('ul', {}, h('li', {}, 'Húzd ki és dugd vissza a lap USB-kábelét, vagy nyomd meg rajta a RESET gombot.'),
        h('li', {}, 'Utána kapcsolódj újra, és válaszd ki a portját a listából.'))), [{ label: 'OK', value: 1, cls: 'pri' }]);
  }
  function onLinkLost() {
    if (!S.link) return;
    const l = S.link;
    S.link = null; S.plc = null; S.snap = S.target === 'plc' ? null : S.snap;
    try { l.close(); } catch (e) { /* */ }
    if (l.kind === 'net') {
      log('err', `Megszakadt a hálózati kapcsolat (${viaW()}) a PLC-vel – visszakapcsolódás…`);
      toast(`Megszakadt a hálózati kapcsolat (${viaW()}) a PLC-vel – visszakapcsolódás…`, 'err', 6000);
      renderAll(true);
      autoReconnectNet();
      return;
    }
    log('err', 'Megszakadt a kapcsolat a PLC-vel (újraindult vagy kihúzták?) – visszakapcsolódás…');
    toast('Megszakadt a kapcsolat a PLC-vel – visszakapcsolódás…', 'err', 6000);
    renderAll(true);
    autoReconnect(usbSel);
  }
  // A PLC újraindulása után (watchdog, reset gomb) az USB-port újra megjelenik: 60 s-ig próbáljuk ugyanazt a lapot (findUsb, MAC-cím).
  // Visszakapcsolódás után a diagnosztikai napló az újraindulás okát és az előző futás utolsó szakaszait is beolvassa.
  let reconnecting = null;   // a lap (usbSel), amelyre várunk
  async function autoReconnect(sel) {
    if (!sel || reconnecting === sel || !('serial' in navigator)) return;
    reconnecting = sel;
    const live = () => reconnecting === sel && usbSel === sel && !S.link && !practice();   // másik lap kézi választása is leállítja
    try {
      for (const end = Date.now() + 60000; Date.now() < end && live();) {
        await new Promise((r) => setTimeout(r, 2000));
        if (!live()) break;
        if (avrBusy || connecting) continue;   // az Arduino-feltöltő / IO-N-beállító / firmware-telepítő vagy egy kézi kapcsolódás használja az USB-t: nem nyúlunk a portokhoz
        const p = await findUsb(sel);
        if (!p) continue;
        try { await connectPort(p, true, sel); } catch (e) { /* következő próbálkozás */ }
      }
      if (live()) log('warn', 'Nem sikerült visszakapcsolódni a PLC-hez – csatlakozz újra (PLC → Kapcsolódás).');
    } finally { if (reconnecting === sel) reconnecting = null; renderStatus(); }
  }
  // a kapcsolódott PLC állapotjelző LED-je 5 s-ig villog (fw 0.6.1) – TIA: „Flash LED”
  async function identifyPlc() {
    if (!S.link) return;
    if (S.plc && T.versionLess(S.plc.firmware, '0.6.1')) { toast('A LED villogtatásához 0.6.1-es vagy újabb firmware kell (most: ' + S.plc.firmware + ').', 'err', 6000); return; }
    try { await S.link.identify(); toast('A PLC LED-je 5 s-ig villog (fehér–kék).', 'ok'); } catch (e) { toast('LED villogtatása: ' + e.message, 'err'); }
  }
  async function disconnectPlc() {
    if (!S.link) return;
    const l = S.link;
    S.link = null; S.plc = null;
    if (S.target === 'plc') S.snap = null;
    if (GR.on()) {   // a lap ne maradjon szimulált üzemben: kilépés (STOP), mielőtt a port bezárul
      GY.drop(GR.plcId); GR.plcId = null;
      try { await l.procOff(); log('warn', 'Táltos Gyár: a PLC kilépett a szimulált üzemből, a CPU STOP-ban van.'); } catch (e) { log('err', 'A PLC szimulált üzemben maradt: ' + e.message); }
    }
    await l.close();
    log('info', 'Kapcsolat bontva.');
    renderAll(true);
  }
  // ==================================================================
  // Online kapcsolat WiFin (mérnöki hozzáférés, fw 0.6.0): ugyanazok a parancsok HTTP-n, mérnök szerepkörű bejelentkezéssel.
  // Mint a TIA-ban a PG/PC-interfész választása: USB helyett a PLC hálózati címe. A bekapcsolás (és a WiFi, a felhasználók
  // beállítása) csak USB-n lehetséges – a hálózatról senki nem nyithat új kaput.
  // ==================================================================
  const NET_KEY = 'taltosplc.net.v1';
  // védelem nélküli (oktatási / kísérleti) módban van-e a kapcsolódott PLC: hálózaton jelszó, megbízható gép nélkül is minden elérhető
  const linkOpen = () => !!(S.link && ((S.link.hello && S.link.hello.open) || (S.link.ni && S.link.ni.open)));
  let netCreds = null;   // { addr, user, pass } – csak a memóriában (a jelszót nem mentjük)
  const netSaved = () => { try { return JSON.parse(localStorage.getItem(NET_KEY) || '{}'); } catch (e) { return {}; } };
  const netKeyOf = () => (S.sol && S.sol.name ? S.sol.name : '') + '/' + (S.project ? S.project.device.name : '');
  async function lnaState() {
    try { return (await navigator.permissions.query({ name: 'local-network' })).state; } catch (e) { return ''; }
  }
  function netHelp(e, addr) {
    const items = [];
    if (e && e.engOff) {
      items.push(h('li', {}, 'Kapcsold be egyszer USB-n: PLC → Hálózati és biztonsági beállítások (online) → Védelem fül → ', h('b', {}, 'Mérnöki hozzáférés hálózaton'), ', és legyen ', h('b', {}, 'mérnök'), ' szerepkörű felhasználó (HMI-felhasználók fül).'));
      items.push(h('li', {}, 'Ehhez a 0.6.0-s vagy újabb firmware kell (PLC → Firmware telepítése USB-n).'));
      items.push(h('li', {}, 'Ha az USB-leválasztód nincs kéznél: húzd ki a C6-modult a hordozólapból (vagy kapcsold le róla a 24 V-ot és a terepi vezetékeket), és úgy dugd a géphez – egyszer kell, utána minden mehet hálózaton.'));
    } else if (e && e.unreachable) {
      items.push(h('li', {}, `A gép ugyanazon a hálózaton van, mint a PLC? Saját hálózatnál (AP) csatlakozz a PLC WiFi-jéhez, a cím: 192.168.4.1.`));
      items.push(h('li', {}, 'Vezetékes Ethernetnél: ég-e a kábel LED-je a modulon, és a géped IP-címe ugyanabban az alhálózatban van-e, mint a PLC-é (pl. PLC 192.168.0.1, gép 192.168.0.100, maszk 255.255.255.0)? Közvetlen kábelnél a gépnek kézzel kell fix címet adni.'));
      items.push(h('li', {}, 'Gépnévvel is mehet: ', h('code', {}, '<gépnév>.local'), ' (pl. taltos-plc-1.local).'));
      if (location.protocol === 'https:') items.push(h('li', {}, 'A böngésző engedélyt kér a ', h('b', {}, 'helyi hálózat'), ' elérésére – ezt engedélyezd. Ha korábban letiltottad: a címsor melletti lakat → Webhelybeállítások → Helyi hálózat → Engedélyezés.'));
      if (location.origin === new URL(FW_ONLINE).origin) items.push(h('li', {}, 'A weboldal címe 2027 januárjában megváltozott: innen csak a ', h('b', {}, '0.18.1-es vagy újabb'), ' firmware-ű PLC érhető el hálózaton. Régebbinél frissítsd a firmware-t (PLC → Firmware telepítése, USB-n), vagy használd az asztali alkalmazást.'));
      items.push(h('li', {}, 'A PLC saját hálózatán nincs internet: a Studiót előbb nyisd meg (vagy használd az asztali alkalmazást), utána válts a PLC WiFi-jére.'));
    }
    return h('div', {}, h('p', {}, h('b', {}, e ? e.message : 'Hiba'), addr ? h('span', { class: 'muted' }, ` (${addr})`) : null), items.length ? h('ul', {}, items) : null);
  }
  // Online kapcsolat – TIA „Go online / Extended download” mintájára: interfész választása (USB / WiFi – TáltosNet / Ethernet),
  // elérhető eszközök keresése a hálózaton (a nyilvános /api/hello-val, bejelentkezés nélkül), LED villogtatása az azonosításhoz,
  // utána kapcsolódás a kiválasztott PLC-hez. A böngésző nem tud mDNS-t böngészni és UDP-t küldeni, ezért a jelölt címeket
  // kérdezzük: 192.168.4.1 (a PLC saját hálózata), a projekt PLC-inek gépneve (.local), a korábban használt címek, és kérésre
  // egy teljes alhálózat (x.y.z.1–254).
  function netCandidates() {
    const out = [], seen = new Set();
    const add = (a, why) => { a = String(a || '').trim(); if (!a || seen.has(a.toLowerCase())) return; seen.add(a.toLowerCase()); out.push({ addr: a, why }); };
    const all = netSaved(), mine = all[netKeyOf()];
    if (mine && mine.addr) add(mine.addr, 'legutóbb használt');
    for (const d of (S.sol ? S.sol.devices : [])) if (d.type === 'plc' && d.device && T.plcIpOf(d.device)) add(T.plcIpOf(d.device), d.device.name + ' IP-címe a projektben');
    add('192.168.4.1', 'a PLC saját hálózata');
    for (const d of (S.sol ? S.sol.devices : [])) if (d.type === 'plc' && d.device && d.device.host) add(d.device.host + '.local', d.device.name + ' gépneve');
    for (const k of Object.keys(all)) if (all[k] && all[k].addr) add(all[k].addr, 'korábban használt');
    // ha a Studiót maga a PLC (vagy egy helyi híd) szolgálja ki, az is jelölt
    if (location.protocol === 'http:' && location.host) add(location.host, 'ez az oldal');
    return out;
  }
  function subnetGuess() {
    for (const c of netCandidates()) { const m = /^(\d+\.\d+\.\d+)\.\d+$/.exec(c.addr.replace(/:\d+$/, '')); if (m && m[1] !== '192.168.4') return m[1]; }
    return '192.168.1';
  }
  // a PLC a projekt melyik eszköze (gépnév szerint)
  // melyik hálózaton kapcsolódtunk: 'eth' | 'wifi' (fw 0.16.0-tól a PLC Ethernet-címéből ellenőrizve, addig a választott interfész)
  const viaW = () => (S.netVia === 'eth' ? 'Ethernet' : 'WiFi');
  const viaN = () => (S.netVia === 'eth' ? 'Etherneten' : 'WiFin');
  const plcOfHost = (host) => host && S.sol ? S.sol.devices.find((d) => d.type === 'plc' && d.device && (d.device.host || 'taltosplc') === host) : null;
  let netFound = [];   // a legutóbbi keresés eredménye (a párbeszéd újranyitásakor is látszik)
  async function connectNet(iface) {
    if (S.link || simOnly()) return;
    if (!S.project) { toast('Előbb nyiss meg vagy hozz létre egy projektet PLC-vel.', 'err'); return; }
    if (S.target !== 'plc') setTarget('plc');
    const saved = netSaved()[netKeyOf()] || {};
    const myHost = S.project.device.host || 'taltosplc';
    const ifSel = h('select', { id: 'net-iface' },
      h('option', { value: 'wifi' }, 'WiFi – TáltosNet (Modbus TCP / HTTP)'),
      h('option', { value: 'usb' }, 'USB – soros kapcsolat'),
      h('option', { value: 'eth' }, 'Ethernet – TáltosNet (Modbus TCP / HTTP)'));
    const ethPlc = T.hasEth(S.project.device) && T.netIfOf(S.project.device).medium === 'eth';
    ifSel.value = ['usb', 'eth', 'wifi'].includes(iface) ? iface : saved.via || (ethPlc ? 'eth' : 'wifi');
    const addr = h('input', { id: 'net-addr', value: saved.addr || (ethPlc && T.plcIpOf(S.project.device)) || '192.168.4.1', placeholder: '192.168.4.1 vagy ' + myHost + '.local', autocomplete: 'off', style: { width: '100%' } });
    const user = h('input', { id: 'net-user', value: saved.user || 'admin', maxlength: 16, autocomplete: 'username', style: { width: '100%' } });
    const pass = h('input', { id: 'net-pass2', type: 'password', maxlength: 64, autocomplete: 'current-password', style: { width: '100%' } });
    const subOn = h('input', { type: 'checkbox', id: 'net-sub-on' });
    const subIn = h('input', { id: 'net-sub', value: subnetGuess(), style: { width: '110px' }, title: 'Az alhálózat első három száma, pl. 192.168.1' });
    const scanBtn = h('button', { class: 'btn', id: 'net-scan' }, 'Keresés indítása');
    const identBtn = h('button', { class: 'btn', id: 'net-ident', disabled: true, title: 'A kiválasztott PLC állapotjelző LED-je 5 s-ig gyorsan villog (fehér–kék) – így látod, melyik eszköz az (firmware 0.6.1-től)' }, 'LED villogtatása');
    const scanInfo = h('span', { class: 'muted', id: 'net-scan-info' });
    const tbody = h('tbody');
    const lna = await lnaState();
    let picked = null, scanning = null, closeFn = null;
    const rowsOf = () => netFound;
    // védelem nélküli (oktatási / kísérleti) módban lévő PLC-hez nem kell név és jelszó
    const openNote = h('p', { class: 'cat-warn', id: 'net-open-note', style: { display: 'none' } }, 'Ez a PLC védelem nélküli (oktatási / kísérleti) módban van: név és jelszó nélkül is kapcsolódhatsz.');
    const showOpen = () => { const o = !!(picked && picked.open && picked.addr === addr.value.trim()); user.disabled = pass.disabled = o; openNote.style.display = o ? '' : 'none'; };
    addr.addEventListener('input', showOpen);
    function pick(r) {
      picked = r; addr.value = r.addr; identBtn.disabled = false; showOpen();
      for (const tr of tbody.children) tr.classList.toggle('sel', tr.dataset.addr === r.addr);
    }
    function drawRows() {
      tbody.innerHTML = '';
      const list = rowsOf();
      if (!list.length) { tbody.append(h('tr', {}, h('td', { colspan: 7, class: 'muted' }, scanning ? 'Keresés…' : 'Még nincs találat – indítsd a keresést, vagy írd be a címet lent.'))); return; }
      for (const r of list) {
        const pd = plcOfHost(r.host);
        const tr = h('tr', { 'data-addr': r.addr, class: (picked && picked.addr === r.addr ? 'sel' : '') + (r.host === myHost ? ' mine' : ''),
          onclick: () => pick(r), ondblclick: () => { pick(r); if (closeFn) closeFn(true); } },
          h('td', {}, h('span', { class: 'dot ' + (r.engMax ? 'ok' : 'warn'), title: r.engMax ? 'Mérnöki hozzáférés bekapcsolva' : 'A mérnöki hozzáférés ki van kapcsolva – USB-n kapcsold be' })),
          h('td', {}, h('b', {}, r.host || '(régi firmware)')),
          h('td', {}, r.chip || 'TaltosPLC'),
          h('td', {}, h('code', {}, r.base.replace(/^https?:\/\//, ''))),
          h('td', {}, r.firmware || '< 0.6.1'),
          h('td', {}, r.open ? 'be, jelszó nélkül' : r.engMax ? 'be' : h('span', { style: { color: 'var(--warn, #c77700)' } }, 'ki')),
          h('td', {}, pd ? pd.device.name + (pd === S.project ? ' (aktív)' : '') : h('span', { class: 'muted' }, '—')));
        tbody.append(tr);
      }
    }
    async function scan() {
      if (scanning) return;
      const cands = netCandidates();
      if (subOn.checked) {
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(subIn.value.trim());
        if (!m) { toast('Az alhálózatot így add meg: 192.168.1', 'err'); return; }
        for (let i = 1; i < 255; i++) { const a = `${m[1]}.${m[2]}.${m[3]}.${i}`; if (!cands.some((c) => c.addr === a)) cands.push({ addr: a, why: 'alhálózat' }); }
      }
      scanning = new AbortController();
      scanBtn.textContent = 'Keresés…'; scanBtn.disabled = true;
      const found = new Map();
      let done = 0;
      const local = location.protocol === 'https:';
      const upd = () => { scanInfo.textContent = `${done} / ${cands.length} cím megkérdezve, ${found.size} PLC`; };
      upd();
      const queue = cands.slice();
      const worker = async () => {
        while (queue.length && scanning && !scanning.signal.aborted) {
          const c = queue.shift();
          const r = await LINK.probe(c.addr, { local, timeoutMs: c.why === 'alhálózat' ? 1500 : 2500, parent: scanning });
          done++;
          // ugyanaz a PLC több címen (IP és .local): egyszer, a gyorsabb címmel
          if (r) { const key = r.host ? r.host + '|' + r.chip : r.base; const was = found.get(key); if (!was || r.ms < was.ms) found.set(key, r); netFound = Array.from(found.values()); drawRows(); }
          upd();
        }
      };
      await Promise.all(Array.from({ length: Math.min(12, cands.length) }, worker));
      netFound = Array.from(found.values());
      scanning = null;
      scanBtn.textContent = 'Keresés indítása'; scanBtn.disabled = false;
      drawRows();
      scanInfo.textContent = found.size ? `${found.size} PLC elérhető (${cands.length} cím)` : `Nincs elérhető PLC (${cands.length} cím megkérdezve).`;
      const mine = netFound.find((r) => r.host === myHost);
      if (mine && !picked) pick(mine);
      else if (netFound.length === 1 && !picked) pick(netFound[0]);
    }
    scanBtn.onclick = scan;
    identBtn.onclick = async () => {
      const a = (picked && picked.addr) || addr.value.trim();
      if (!a) return;
      try { await LINK.identify(a, { local: location.protocol === 'https:' }); toast('A PLC LED-je 5 s-ig villog (fehér–kék).', 'ok'); log('info', 'LED villogtatása: ' + a); }
      catch (e) { toast('LED villogtatása: ' + e.message, 'err', 6000); }
    };
    const ethNote = h('p', { class: 'hint', id: 'net-eth-note' }, 'Vezetékes Ethernet: a PLC a projektben megadott IP-címén (vagy DHCP-címén) érhető el, a gépednek ugyanabban az alhálózatban kell lennie. A valódi lapon W5500-as modul és 0.16.0-s vagy újabb firmware kell hozzá.');
    const wifiPart = h('div', { id: 'net-wifi-part' }, ethNote,
      h('div', { class: 'net-scanbar' }, scanBtn, h('label', { class: 'net-sub' }, subOn, 'Alhálózat átfésülése: ', subIn, '.1–254'), h('span', { class: 'sp' }), identBtn),
      h('div', { class: 'net-found' }, h('table', { class: 'net-tab' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Eszköz (gépnév)'), h('th', {}, 'Típus'), h('th', {}, 'Cím'), h('th', {}, 'Firmware'), h('th', {}, 'Mérnöki hozzáférés'), h('th', {}, 'A projektben'))),
        tbody)),
      scanInfo,
      h('div', { class: 'net-grid', style: { marginTop: '10px' } }, h('span', {}, 'A PLC címe'), addr, h('span', {}, 'Felhasználó (mérnök)'), user, h('span', {}, 'Jelszó'), pass),
      openNote,
      h('p', { class: 'hint' }, 'A projektben ez a PLC: ', h('b', {}, S.project.device.name), ' (gépnév: ', h('code', {}, myHost), '). Saját hálózatnál (AP) előbb csatlakozz a PLC WiFi-jéhez – ott a cím 192.168.4.1. Az első alkalommal a mérnöki hozzáférést USB-n kell bekapcsolni (Hálózati és biztonsági beállítások → Védelem).'),
      lna === 'denied' ? h('div', { class: 'cat-warn' }, 'A böngésző letiltotta a helyi hálózat elérését ennél az oldalnál. Engedélyezd: lakat ikon a címsorban → Webhelybeállítások → Helyi hálózat.') : null,
      h('p', { class: 'hint' }, 'Biztonság: a jelszót a Studio nem menti el; a bejelentkezés kihívás–válasz (a jelszó nem megy át a hálózaton). A PLC-t ne tedd ki az internetre.'));
    const usbPart = h('div', { id: 'net-usb-part' },
      h('p', {}, 'USB-n a böngésző portválasztója nyílik meg: válaszd ki az ESP32 soros portját. USB-n minden beállítás elérhető (WiFi, felhasználók, mérnöki hozzáférés).'),
      h('p', { class: 'hint' }, 'Tipp: ha a PLC terepi vezetékekhez is kötve van, USB-leválasztót használj – vagy kapcsolódj hálózaton, akkor a PC galvanikusan nem kötődik a PLC-hez.'));
    const showIface = () => { const w = ifSel.value !== 'usb'; ethNote.style.display = ifSel.value === 'eth' ? '' : 'none'; wifiPart.style.display = w ? '' : 'none'; usbPart.style.display = w ? 'none' : ''; };
    ifSel.onchange = () => { showIface(); if (ifSel.value !== 'usb' && !netFound.length && !scanning) scan(); };
    showIface();
    drawRows();
    const body = h('div', { class: 'net-conn' },
      h('div', { class: 'net-grid' }, h('span', {}, 'Interfész'), ifSel),
      h('hr', { class: 'net-hr' }),
      wifiPart, usbPart);
    const go = await modal('Online kapcsolat – elérhető eszközök', body, [{ label: 'Mégse', value: false }, { label: 'Kapcsolódás', value: true, cls: 'pri' }],
      { enter: true, width: '760px', onOpen: (m, cl) => { closeFn = cl; setTimeout(() => { if (ifSel.value !== 'usb') { (saved.addr ? pass : addr).focus(); scan(); } }, 40); } });
    if (scanning) scanning.abort();
    if (!go) return;
    if (ifSel.value === 'usb') { await connectPlc(); return; }
    if (!addr.value.trim()) { toast('Add meg a PLC címét.', 'err'); return; }   // név nélkül csak védelem nélküli (oktatási) módban lép be
    await connectNetWith({ addr: addr.value.trim(), user: user.value.trim(), pass: pass.value, via: ifSel.value });
  }
  async function connectNetWith(cfg, silent) {
    S.netVia = cfg.via || 'wifi';
    if (!silent) toast(`Kapcsolódás ${viaN()}: ` + cfg.addr + '…');
    let link;
    try {
      link = await LINK.openHttp(cfg.addr, { user: cfg.user, pass: cfg.pass, local: location.protocol === 'https:' });
      const info = await LINK.waitForPlc(link, 4);
      await attachTrust(link, info, silent);
      const at = link.base.replace(/^https?:\/\//, '').replace(/[:/].*$/, ''), le = link.ni && link.ni.eth;
      if (le && T.IPV4_RE.test(at)) S.netVia = le.code === 5 && le.ip === at ? 'eth' : 'wifi';
      S.link = link; S.port = null; S.plc = info; S.forces = new Map(); S.linkPlc = S.project ? S.project.id : null;
      netCreds = cfg;
      try { const all = netSaved(); all[netKeyOf()] = { addr: cfg.addr, user: cfg.user, via: S.netVia }; localStorage.setItem(NET_KEY, JSON.stringify(all)); } catch (e) { /* */ }
      log('ok', `Kapcsolódva ${viaN()} (${link.base}): ${info.chip}, firmware ${info.firmware}, CPU ${info.state}.`);
      // mint a TIA-ban az elvárt és a tényleges eszköz összevetése: más gépnevű PLC-hez kapcsolódtunk?
      const want = S.project && (S.project.device.host || 'taltosplc'), got = link.hello && link.hello.host;
      if (got && want && got !== want) log('warn', `A kapcsolódott PLC gépneve (${got}) eltér a projektben beállítottól (${S.project.device.name}: ${want}) – biztosan ezt a PLC-t akarod programozni?`);
      if (!silent) toast(`Kapcsolódva ${viaN()}: ${info.chip} (${info.state})`, 'ok');
      pollLoop();
      renderAll(true);
      return true;
    } catch (e) {
      if (link) { try { await link.close(); } catch (e2) { /* */ } }
      if (silent) return false;
      log('err', `${viaW()}-kapcsolat: ` + e.message);
      const v = await modal(`Nem sikerült ${S.netVia === 'eth' ? 'az Ethernet' : 'a WiFi'}-kapcsolat`, netHelp(e, cfg.addr), [{ label: 'Bezárás', value: 0 }].concat(e.auth || e.engOff ? [{ label: 'Másik eszköz / adatok…', value: 2 }] : [{ label: 'Újrapróbálás', value: 1, cls: 'pri' }]));
      if (v === 1) return connectNetWith(cfg);
      if (v === 2) { connectNet(); }
      return false;
    }
  }
  // Megbízható gép (fw 0.7.0): ha ez a böngésző USB-n párosítva van ezzel a PLC-vel (MAC szerint), a kéréseit aláírja – így WiFin
  // is elérhető a WiFi-, a felhasználó-beállítás és a firmware-frissítés. A kulcs érvényességét a lista lekérdezése ellenőrzi.
  // fw 0.16.0-ig a csak saját hálózatot adó PLC csupa nulla MAC-címet jelentett, így a kulcsa is ezen a néven van eltárolva. Ha ez a PLC
  // ismeri azt a kulcsot, a valódi címe alá kerül.
  async function trustMigrate(link, mac) {
    const Z = '00:00:00:00:00:00', st = LINK.trustStore, t = st.get(mac), old = mac === Z ? null : st.get(Z);
    if (t || !old) return t;
    const lost = link.onTrustLost; link.onTrustLost = null;
    try {
      link.setTrust(old);
      if ((await link.trustList()).some((x) => x.id === old.id)) { st.set(mac, old); st.del(Z); return old; }
    } catch (e) { /* másik PLC kulcsa */ } finally { link.onTrustLost = lost; }
    link.setTrust(null);
    return null;
  }
  async function attachTrust(link, info, silent) {
    if (T.versionLess(info.firmware, '0.7.0')) return;
    let mac = '';
    try { link.ni = await link.netInfo(); mac = link.ni.mac; } catch (e) { return; }
    link.mac = mac;
    link.onTrustLost = () => {
      LINK.trustStore.del(mac);
      log('warn', 'Ezt a gépet a PLC-n visszavonták a megbízható gépek közül – a WiFi, a felhasználók és a firmware-frissítés hálózaton nem érhető el (USB-n újra párosítható).');
      renderStatus();
    };
    const t = await trustMigrate(link, mac);
    if (!t) { if (!silent && !(link.hello && link.hello.open)) log('info', 'Ez a gép nincs párosítva a PLC-vel: hálózaton programot tölthetsz le, de a WiFi, a felhasználók és a firmware-frissítés csak USB-n párosított (megbízható) gépről állítható.'); return; }
    link.setTrust(t);
    try { await link.trustList(); if (!silent) log('ok', `Megbízható gép: ${t.name || t.id} – hálózaton is minden beállítás elérhető.`); } catch (e) { /* visszavont kulcsnál az onTrustLost jelzi */ }
  }
  let netReconnecting = false;
  async function autoReconnectNet(maxMs) {
    if (netReconnecting || !netCreds) return false;
    netReconnecting = true;
    renderStatus();
    try {
      const until = Date.now() + (maxMs || 60000);
      while (!S.link && !practice() && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 2000));
        if (S.link || practice()) break;
        if (await connectNetWith(netCreds, true)) { log('ok', `Visszakapcsolódva a PLC-hez ${viaN()}.`); return true; }
      }
      if (!S.link && !practice()) log('warn', `Nem sikerült visszakapcsolódni ${viaN()} – kapcsolódj újra (PLC → Online kapcsolat hálózaton).`);
      return !!S.link;
    } finally { netReconnecting = false; renderStatus(); }
  }
  // Firmware-frissítés WiFin (OTA): az új firmware a PLC másik alkalmazás-partíciójába kerül, a régi csak a sikeres
  // ellenőrzés után cserélődik – megszakadt átvitelnél a PLC a régi firmware-rel indul tovább.
  async function otaDialog() {
    if (!S.link || S.link.kind !== 'net') { toast('A hálózati firmware-frissítéshez hálózaton kell kapcsolódni (USB-n: Firmware telepítése).', 'err', 6000); return; }
    if (S.plc && !T.versionLess(S.plc.firmware, '0.7.0') && !S.link.trusted && !linkOpen()) {
      await modal('Firmware-frissítés hálózaton – csak megbízható gépről', h('div', {},
        h('p', { style: { marginTop: 0 } }, 'A 0.7.0-s firmware-től hálózaton csak USB-n párosított (megbízható) gépről lehet firmware-t frissíteni – így egy ellopott jelszóval sem lehet idegen firmware-t a PLC-re tölteni.'),
        h('ol', {}, h('li', {}, 'Kapcsold a PLC-t USB-n ehhez a géphez.'), h('li', {}, 'PLC → Hálózati és biztonsági beállítások (online) → Megbízható gépek → ', h('b', {}, 'Ez a gép legyen megbízható'), '.'), h('li', {}, 'Utána ebből a böngészőből hálózaton is frissíthetsz.'))),
        [{ label: 'Rendben', value: true, cls: 'pri' }]);
      return;
    }
    const FL = window.TPLC_FLASH;
    const board = { 'ESP32-C6': 'esp32c6', 'ESP32-C3': 'esp32c3', 'ESP32-S3': 'esp32s3', 'ESP32': 'esp32' }[S.plc && S.plc.chip];
    const info = h('div', { class: 'muted', id: 'ota-info' }, 'Firmware-csomag keresése…');
    const fileIn = h('input', { type: 'file', accept: '.bin', id: 'ota-file' });
    const runCb = h('input', { type: 'checkbox', checked: S.plc && S.plc.state === 'RUN', id: 'ota-run' });
    const body = h('div', {},
      h('p', { style: { marginTop: 0 } }, `PLC: ${S.plc.chip}, jelenlegi firmware: ${S.plc.firmware}.`),
      info,
      h('p', {}, 'Vagy saját fájl (TaltosPLC-<lap>.bin a kiadásból, vagy az Arduino „.ino.bin” alkalmazás-képe): ', fileIn),
      h('p', {}, 'A frissítés alatt a CPU STOP-ban van, a kimenetek kikapcsolnak; a végén a PLC újraindul (kb. 5–10 s), és STOP-ban indul.'),
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, runCb, 'Utána CPU indítása (RUN)'),
      h('p', { class: 'hint' }, 'Biztonságos: az új firmware a PLC másik partíciójába kerül, és csak hibátlan átvitel és ellenőrzés után vált rá. A program, a WiFi- és a felhasználói beállítás megmarad.'),
      h('div', { class: 'progress', id: 'ota-prog' }, h('div')));
    let man = null;
    fwManifest().then((m) => {
      man = m;
      const b = m && board && m.m.boards[board];
      info.textContent = b ? `Elérhető firmware: ${m.m.version}` + (m.m.rev ? ` (${m.m.rev})` : '') + ` · ${b.chip}` + (m.base === 'desktop' ? ' · az alkalmazásba csomagolva' : '')
        : 'A firmware-csomag nem érhető el (nincs internet? A PLC saját hálózatán nincs.) – válassz fájlt, vagy használd az asztali alkalmazást, abban benne van a firmware.';
    });
    const go = await modal('Firmware-frissítés hálózaton – ' + S.project.device.name, body, [{ label: 'Mégse', value: false }, { label: 'Frissítés', value: true, cls: 'pri' }], { width: '620px' });
    if (!go) return;
    let img;
    try {
      if (fileIn.files && fileIn.files[0]) img = new Uint8Array(await fileIn.files[0].arrayBuffer());
      else {
        if (!man) man = await fwManifest();
        const b = man && board && man.m.boards[board];
        if (!b) throw new Error('Nincs firmware ehhez a lapkához (' + (S.plc.chip || '?') + '). Válassz fájlt.');
        img = await fwFetch(man.base, b.file, true);
        if (b.md5 && FL.md5Hex(img) !== b.md5) throw new Error('A letöltött firmware sérült (MD5 eltérés). Próbáld újra.');
      }
      img = FL.appImage(img);
    } catch (e) { toast('Firmware: ' + e.message, 'err', 8000); return; }
    const wantRun = runCb.checked;
    const pm = h('div', {}, h('p', { id: 'ota-text' }, `Firmware küldése ${viaN()} (${Math.round(img.length / 1024)} kB)…`), h('div', { class: 'progress' }, h('div', { id: 'otap' })));
    let closeFn = null;
    modal('Firmware-frissítés hálózaton', pm, [], { noEsc: true, onOpen: (m, cl) => { closeFn = cl; } });
    const link = S.link;
    const t0 = Date.now();
    try {
      await link.ota(img, (x) => { const d = $('#otap'); if (d) d.style.width = Math.round(x * 100) + '%'; });
    } catch (e) {
      closeFn(null);
      log('err', 'Firmware-frissítés sikertelen: ' + e.message + ' – a PLC a régi firmware-rel fut tovább (STOP).');
      toast('Firmware-frissítés sikertelen: ' + e.message, 'err', 9000);
      return;
    }
    log('ok', `Firmware elküldve és ellenőrizve (${img.length.toLocaleString('hu-HU')} bájt, ${Math.round((Date.now() - t0) / 1000)} s) – a PLC újraindul.`);
    const tx = $('#ota-text'); if (tx) tx.textContent = 'A PLC újraindul, visszakapcsolódás…';
    // a PLC 1,5 s múlva újraindul: a kapcsolatot mi bontjuk, és újra bejelentkezünk
    S.link = null; S.plc = null; if (S.target === 'plc') S.snap = null;
    try { await link.close(); } catch (e) { /* */ }
    renderAll(true);
    await new Promise((r) => setTimeout(r, 4000));
    const ok = await autoReconnectNet(90000);
    closeFn(null);
    if (!ok) { toast('A PLC nem jelentkezett vissza a hálózaton – nézd meg az állapotjelző LED-et, és kapcsolódj újra.', 'err', 9000); return; }
    log('ok', `A PLC új firmware-rel fut: ${S.plc.firmware}.`);
    if (wantRun) { try { await S.link.run(); log('ok', 'CPU: RUN.'); } catch (e) { log('err', 'RUN nem sikerült: ' + e.message); } }
    toast(`Firmware-frissítés kész: ${S.plc.firmware}` + (wantRun ? ' – RUN' : ''), 'ok', 6000);
    renderAll(true);
  }
  let polling = false;
  let commErrors = 0, dgLink = null;
  async function pollLoop() {
    if (polling) return;
    commErrors = 0;
    polling = true;
    let lastInfo = 0;
    const mem = { 0: new Uint8Array(64), 1: new Uint8Array(64), 2: new Uint8Array(1024), 3: new Uint8Array(2048), 6: new Uint8Array(8192) };
    const trace = new Uint8Array(T.MAX_TRACE / 8);
    try {
      while (S.link) {
        const link = S.link;
        const now = Date.now();
        try {
          if (now - lastInfo > 1000) {
            const oldState = S.plc && S.plc.state;
            const prevInfo = S.plc;
            S.plc = await link.info();
            if (S.link !== link) break;
            if (S.plc.proc && !GR.on() && !link.procSeen) {
              link.procSeen = true; renderCards();
              log('warn', 'A PLC szimulált üzemben van (a bemeneteit legutóbb a Táltos Gyár adta), a valódi kimenetei tiltva. Folytatni vagy kilépni az online kártyán, a Táltos Gyár résznél lehet.');
            }
            if (link !== dgLink) { dgLink = link; await dgSelect(link, S.plc); }
            dgSample(S.plc);
            if (!T.versionLess(S.plc.firmware, '0.3.4') && now - DG.lastFetch > 2000) { try { await dgPoll(link, S.plc); } catch (e) { /* a következő körben újra */ } }
            // ciklus/másodperc a két legutóbbi INFO különbségéből
            if (prevInfo && S.plc.uptimeMs > prevInfo.uptimeMs && S.plc.scans >= prevInfo.scans) S.plcRate = Math.round((S.plc.scans - prevInfo.scans) * 1000 / (S.plc.uptimeMs - prevInfo.uptimeMs));
            lastInfo = now;
            if (oldState !== S.plc.state) { renderToolbar(); if (S.plc.state === 'HIBA') log('err', 'PLC hiba: ' + S.plc.fault); }
            renderStatus();
            if (S.insp === 'diag') { if (!T.versionLess(S.plc.firmware, '0.16.0')) { try { S.ethInfo = (await link.netInfo()).eth; } catch (e) { S.ethInfo = null; } } else S.ethInfo = null; renderInsp(); }
          }
          if (S.target === 'plc' && (S.monitor || S.card === 'online')) {
            const c = S.compiled;
            let mLen = Math.max(16, c ? c.maxM : 0);
            for (const t of S.project.tags) { const a = T.parseAddress(t.addr); if (a && a.area === 2) mLen = Math.max(mLen, a.offset + Math.max(1, a.width)); }
            for (const w of S.project.watch) for (const r of w.rows) { const a = T.parseAddress(r.op); if (a && a.area === 2) mLen = Math.max(mLen, a.offset + Math.max(1, a.width)); }
            mLen = Math.min(1024, mLen);
            const xLen = Math.min(2048, c ? c.xSize : 0);
            const tLen = c ? Math.ceil(c.traceCount / 8) : 0;
            const ranges = [{ area: 0, off: 0, len: 64 }, { area: 1, off: 0, len: 64 }, { area: 2, off: 0, len: mLen }];
            if (xLen) ranges.push({ area: 3, off: 0, len: xLen });
            const dLen = Math.min(8192, c ? c.dSize : 0);
            if (dLen) ranges.push({ area: 6, off: 0, len: dLen });
            if (tLen) ranges.push({ area: 5, off: 0, len: tLen });
            // legfeljebb ~1500 bájt kérésenként
            const groups = [[]]; let sum = 0;
            for (const r of ranges) {
              let off = r.off, left = r.len;
              while (left > 0) {
                const n = Math.min(left, Math.min(GR.on() ? 400 : 1500, link.chunk || 1500) - sum);   // a Gyár jelei ne várjanak a megfigyelésre
                if (n <= 0) { groups.push([]); sum = 0; continue; }
                groups[groups.length - 1].push({ area: r.area, off, len: n }); sum += n; off += n; left -= n;
              }
            }
            for (const g of groups) {
              if (!g.length) continue;
              const res = await link.read(g);
              g.forEach((r, i) => { if (r.area === 5) trace.set(res[i], r.off); else mem[r.area].set(res[i], r.off); });
            }
            S.snap = { mem, trace };
          }
          commErrors = 0;
        } catch (e) {
          if (!S.link) break;
          commErrors++;
          if (commErrors <= 3) log('warn', 'Kommunikációs hiba: ' + e.message);
          // Tartós hiba (pl. a PLC újraindult, és az USB-port eltűnt – Firefoxban a 'disconnect' esemény nem mindig jön):
          // a kapcsolatot megszakadtnak vesszük, így a felület nem mutat elavult RUN-t, és a Studio megpróbál visszakapcsolódni.
          if (commErrors >= 4 || /writ|closed|lost|disconnect/i.test(e.message || '')) { onLinkLost(true); break; }
        }
        await new Promise((r) => setTimeout(r, 180));
      }
    } finally { polling = false; }
  }

  // ==================================================================
  // Parancsok: fordítás, letöltés, RUN/STOP, megfigyelés
  // ==================================================================
  function compileCmd() {
    recompile();
    S.insp = 'info';
    renderAll(true);
    const c = S.compiled;
    if (c.errors.length) { toast(`Fordítás: ${c.errors.length} hiba – lásd az Info fület.`, 'err'); log('err', `Fordítás sikertelen: ${c.errors.length} hiba.`); }
    else { toast('Fordítás sikeres.', 'ok'); log('ok', `Fordítás sikeres (${c.image.length} bájt, ${c.warnings.length} figyelmeztetés).`); }
    return !c.errors.length;
  }
  async function downloadCmd() {
    closeOpEditor();
    if (!compileCmd()) return;
    const c = S.compiled;
    const sim = S.target === 'sim';
    if (!sim && simOnly()) return;
    if (!sim && !S.link) { await connectPlc(); if (!S.link) return; }
    // a program új utasításokat használ, amit a PLC régebbi firmware-je nem ismer → előbb frissíteni kell
    if (!sim && S.plc && c.minFirmware && T.versionLess(S.plc.firmware, c.minFirmware)) {
      const v = await modal('Firmware-frissítés szükséges', h('div', {},
        h('p', { style: { marginTop: 0 } }, `Ez a program a ${c.minFirmware}-s vagy újabb firmware-t igényli (pl. a rendszer- és órajel-memória miatt), a PLC-n ${S.plc.firmware} fut.`),
        h('p', {}, 'Telepítsd az új firmware-t (a lapon lévő program megmarad), utána töltsd le újra.')),
        [{ label: 'Mégse', value: false }, { label: 'Firmware telepítése…', value: true, cls: 'pri' }], { enter: true });
      if (v) firmwareHelp();
      return;
    }
    const startCb = h('input', { type: 'checkbox', checked: true, id: 'dl-start' });
    // TIA „Letöltés előnézete”: az elvárt (projekt) és a tényleges (vonalon lévő) eszköz összevetése
    const pre = sim ? { rows: [], block: false } : await downloadChecks(c);
    const body = h('div', {},
      pre.rows.length ? h('table', { class: 'grid dl-checks', id: 'dl-checks', style: { marginBottom: '10px' } },
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Ellenőrzés'), h('th', {}, 'Üzenet'))),
        h('tbody', {}, pre.rows.map((r) => h('tr', { class: 'dl-' + r.st, 'data-dlchk': r.k }, h('td', { class: 'dl-ic' }, { ok: '✓', warn: '⚠', err: '✕', info: 'ℹ' }[r.st]), h('td', {}, r.what), h('td', {}, r.msg))))) : null,
      h('div', { class: 'kv', style: { marginBottom: '10px' } },
        h('span', {}, 'Cél'), h('span', {}, sim ? 'Beépített szimulátor' : `${S.plc.chip} – ${S.link.kind === 'net' ? viaW() + ' (' + S.link.base.replace(/^https?:\/\//, '') + ')' : 'USB'}`),
        h('span', {}, 'PLC'), h('span', {}, S.project.device.name),
        h('span', {}, 'Program'), h('span', {}, `${c.image.length} bájt, ${block().networks.length} hálózat` + (S.project.hmi ? `, HMI: ${S.project.hmi.name}` : '')),
        h('span', {}, 'Figyelmeztetések'), h('span', {}, String(c.warnings.length))),
      h('p', {}, 'A letöltés idejére a CPU STOP állapotba kerül, a kimenetek kikapcsolnak.'),
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, startCb, 'CPU indítása (RUN) a letöltés után'),
      h('div', { class: 'progress', id: 'dl-prog' }, h('div')));
    let progEl = null;
    const res = await modal('Letöltés előnézet', body, [{ label: 'Mégse', value: false }].concat(pre.block ? [] : [{ label: 'Betöltés', value: true, cls: 'pri' }]), { enter: !pre.block, onOpen: (m) => { progEl = m.querySelector('#dl-prog > div'); } });
    if (!res) return;
    const start = startCb.checked;
    if (sim) {
      const prevI = S.sim.vm ? S.sim.vm.mem[0].slice() : null;
      const vm = new T.VM();
      vm.load(c.image);
      if (prevI) vm.mem[0].set(prevI);
      // a szimulált PLC órája: az első betöltéskor a számítógép ideje (UTC), utána megmarad (a program / „Idő beállítása” állíthatja)
      if (S.sim.vm) { vm.clkUtc = S.sim.vm.clkUtc; vm.clkAt = S.sim.vm.clkAt; } else vm.setClock(Date.now(), Math.floor(performance.now()));
      // a remanens adatok a letöltés után is megmaradnak, ha az elrendezésük nem változott (mint a PLC-n)
      const kept = S.sim.vm && S.sim.vm.header && vm.retainRestore(S.sim.vm.retainSnapshot());
      if (kept) log('info', 'Szimulátor: a remanens adatok megmaradtak.');
      S.sim.vm = vm; S.sim.loadedCrc = c.crc; S.sim.fault = ''; S.sim.scans = 0; S.sim.sig = T.projectSig(S.project, c);
      S.sim.state = start ? 'RUN' : 'STOP';
      S.sim.first = start; S.sim.next = 0;
      simEnsureTimer();
      log('ok', 'Letöltés a szimulátorba kész' + (start ? ', CPU: RUN.' : '.'));
      toast('Letöltve a szimulátorba' + (start ? ' – RUN' : ''), 'ok');
      S.snap = simSnapshot();
      renderAll(true);
      return;
    }
    const pm = h('div', {}, h('p', {}, 'Letöltés folyamatban…'), h('div', { class: 'progress' }, h('div', { id: 'dlp' })));
    let closeFn = null;
    modal('Letöltés a PLC-be', pm, [], { noEsc: true, onOpen: (m, cl) => { closeFn = cl; } });
    try {
      await S.link.download(c.image, (f) => { const d = $('#dlp'); if (d) d.style.width = Math.round(f * 100) + '%'; });
      // HMI (a programmal együtt, hogy a változócímek mindig egyezzenek)
      if (S.plc && !T.versionLess(S.plc.firmware, '0.3.0')) {
        const hr = await HE.downloadHmi(S.link, (t) => { const p0 = pm.querySelector('p'); if (p0) p0.textContent = 'Letöltés folyamatban: ' + t; });
        if (!hr.skipped) log('ok', `HMI letöltve: ${hr.screens} képernyő, ${hr.tags} változó.`);
      } else if (T.hmiHasContent(S.project)) log('warn', 'A HMI nem töltődött le: a PLC firmware-e régebbi a 0.3.0-snál.');
      // a projekt aláírásai (fw 0.8.0): ebből tud a Studio blokkonként online–offline összevetést adni
      if (S.plc && !T.versionLess(S.plc.firmware, '0.8.0')) {
        try { const sig = T.projectSig(S.project, c); await S.link.uploadFile(T.HMI_FILE.SIG, new TextEncoder().encode(JSON.stringify(sig))); S.onlineSig = { plc: S.project.id, sig }; }
        catch (e) { log('warn', 'A projekt aláírásai nem kerültek a PLC-re (az online–offline összevetés blokkonként nem lesz elérhető): ' + e.message); }
      }
      if (start) await S.link.run();
      S.plc = await S.link.info();
      closeFn(null);
      log('ok', `Letöltés kész (${c.image.length} bájt)` + (start ? ', CPU: RUN.' : '.'));
      toast('Letöltés kész' + (start ? ' – RUN' : ''), 'ok');
      // WiFin: ha a letöltés a PLC IP-címét is megváltoztatta, a régi címen bontunk, és az újon kapcsolódunk vissza
      if (pre.newIp && S.link && S.link.kind === 'net') await reconnectAtNewIp(pre.newIp);
    } catch (e) {
      closeFn(null);
      log('err', 'Letöltési hiba: ' + e.message);
      toast('Letöltési hiba: ' + e.message, 'err', 8000);
    }
    void progEl;
    renderAll(true);
  }
  // Letöltés előtti ellenőrzés (TIA: Load preview): lapka (hiba), CPU-típus, eszköznév, IP-cím, a PLC-n lévő program
  // → { rows: [{ k, st: ok|warn|err|info, what, msg }], block, newIp }
  async function downloadChecks(c) {
    const rows = [], d = S.project.device, n = T.netIfOf(d);
    let block = false, newIp = '';
    const prof = T.PROFILES[d.profile] || {}, cat = T.catalogOf(d);
    const want = chipNorm(prof.chip), got = chipNorm(S.plc && S.plc.chip);
    if (want && got && want !== got) { block = true; rows.push({ k: 'chip', st: 'err', what: 'CPU / lapka', msg: `A projektben ${cat ? cat.name : d.profile} (${prof.chip}) van, a vonalon ${S.plc.chip} – a letöltés nem lehetséges. Válaszd ki a megfelelő CPU-típust (Eszközkonfiguráció), vagy kapcsolódj a jó PLC-hez.` }); }
    else rows.push({ k: 'chip', st: 'ok', what: 'CPU / lapka', msg: `${cat ? cat.name : d.profile} · ${S.plc.chip} · firmware ${S.plc.firmware}` });
    // a PLC-n eddig futó projekt aláírásai (fw 0.8.0): CPU-típus (pl. C6 ↔ C6C) és a projekt neve
    let sig = null;
    if (!T.versionLess(S.plc.firmware, '0.8.0')) { try { const b = await S.link.readFile(T.HMI_FILE.SIG); sig = b ? JSON.parse(new TextDecoder().decode(b)) : null; } catch (e) { sig = null; } }
    if (sig && sig.cpu && d.cpu && sig.cpu !== d.cpu) {
      const a = T.catalogPlc(sig.cpu), b = T.catalogPlc(d.cpu);
      rows.push({ k: 'cpu', st: 'warn', what: 'CPU-típus', msg: `A PLC-n eddig ${a ? a.name : sig.cpu} konfiguráció futott, a projektben ${b ? b.name : d.cpu} van. Ellenőrizd, hogy a hordozólap valóban ilyen (pl. van-e RS485).` });
    }
    let ni = null;
    if (!T.versionLess(S.plc.firmware, '0.3.0')) { try { ni = await S.link.netInfo(); } catch (e) { ni = null; } }
    const onHost = (ni && ni.host) || (S.link.hello && S.link.hello.host) || '';
    if (onHost) {
      if (onHost === d.host) rows.push({ k: 'name', st: 'ok', what: 'Eszköznév', msg: onHost });
      else if (n.nameMode === 'project') rows.push({ k: 'name', st: 'info', what: 'Eszköznév', msg: `A PLC neve most „${onHost}”, a letöltés után „${d.host}” lesz (a projektből).` + (ni && ni.ipCfg && ni.ipCfg.nameLocked ? '' : ' Biztosan ezt a PLC-t akarod programozni?') });
      else rows.push({ k: 'name', st: 'warn', what: 'Eszköznév', msg: `A vonalon lévő PLC neve „${onHost}”, a projektben „${d.host}” – biztosan a jó PLC-re töltesz?` });
    }
    // melyik porton lesz a projekt címe, és melyiken vagyunk most
    const toEth = !!(c.eth && c.eth.primary), ethUp = ni && ni.eth && ni.eth.code === 5 ? ni.eth.ip : '', onWifi = S.link.kind === 'net' && S.netVia !== 'eth';
    if (c.eth && ni && T.versionLess(S.plc.firmware, '0.16.0')) rows.push({ k: 'eth', st: 'info', what: 'Ethernet', msg: 'A vezetékes Ethernethez 0.16.0-s vagy újabb firmware kell.' });
    else if (c.eth && ni && ni.eth && ni.eth.primary && ni.eth.code >= 2 && ni.eth.code <= 4) rows.push({ k: 'eth', st: 'warn', what: 'Ethernet', msg: `A PLC Ethernet-portja: ${ni.eth.status}.` });
    const curIp = S.link.kind === 'net' ? S.link.base.replace(/^https?:\/\//, '').replace(/[:/].*$/, '') : ni ? (toEth ? ethUp : ni.statusCode === 2 ? ni.ip : ni.apOn ? ni.apIp : '') : '';
    if (n.ipMode === 'project') {
      const ip = T.plcIpOf(d);
      const cfgSame = ni && ni.ipCfg && ni.ipCfg.fixed && ni.ipCfg.ip === ip && ni.ipCfg.mask === n.mask;
      if (S.link.kind === 'net' && onWifi === toEth) rows.push({ k: 'ip', st: ni && ni.ipCfg && ni.ipCfg.fixed && ni.ipCfg.ip === curIp ? 'warn' : 'info', what: 'IP-cím', msg: `A projekt címe (${ip}/${T.maskBits(n.mask)}) az ${toEth ? 'Ethernet' : 'WiFi'}-porté lesz.` + (ni && ni.ipCfg && ni.ipCfg.fixed && ni.ipCfg.ip === curIp ? ` Ez a kapcsolat (${curIp}) megszűnik, mert a másik port DHCP-re vált – utána az új címen kapcsolódj.` : ` A mostani ${viaW()}-kapcsolat címe nem változik.`) });
      else if (curIp && curIp !== ip && T.IPV4_RE.test(curIp)) {
        if (S.link.kind === 'net') newIp = ip;
        rows.push({ k: 'ip', st: 'warn', what: 'IP-cím', msg: `A PLC címe most ${curIp}, a letöltés után ${ip}/${T.maskBits(n.mask)} lesz (a projektből).` + (S.link.kind === 'net' ? ' A kapcsolat megszakad, a Studio az új címen kapcsolódik újra – a gépednek is ebben a hálózatban kell lennie.' : '') });
      } else if (!cfgSame && ni && ni.ipCfg) rows.push({ k: 'ip', st: 'info', what: 'IP-cím', msg: `A PLC fix címe ${ip}/${T.maskBits(n.mask)} lesz (a projektből)` + (n.gwOn ? `, router ${n.gw}.` : '.') });
      else rows.push({ k: 'ip', st: 'ok', what: 'IP-cím', msg: `${ip}/${T.maskBits(n.mask)}` + (n.gwOn ? `, router ${n.gw}` : '') });
    } else if (ni && ni.ipCfg) rows.push({ k: 'ip', st: 'info', what: 'IP-cím', msg: `Közvetlenül az eszközön: ${ni.ipCfg.fixed ? 'fix ' + ni.ipCfg.ip : 'DHCP'}` + (curIp ? ` (most: ${curIp})` : '') + '.' });
    const todo = T.extsOf(d).filter((x) => !T.extFw(x.t, d));
    if (todo.length) rows.push({ k: 'ext', st: 'warn', what: 'Bővítők', msg: `Ennek a lapnak a firmware-e nem kezeli: ${todo.map((x) => `${T.EXT_MODULES[x.t].name} (${T.EXT_MODULES[x.t].part})`).join(', ')}. A program letölthető, de ezek a valódi lapon nem működnek${todo.some((x) => x.t === 'io') ? ': a bemeneteik 0-t adnak, a kimeneteik nem kapcsolnak' : ''}.` });
    if (S.plc.hasProgram && S.plc.programName && sig && sig.name && sig.name !== d.name) rows.push({ k: 'prog', st: 'warn', what: 'Program a PLC-n', msg: `A PLC-n most a(z) „${sig.name}” PLC programja fut – a letöltés felülírja.` });
    return { rows, block, newIp };
  }
  // ---------- IP-cím és eszköznév kiosztása online (fw 0.8.0; TIA: Online és diagnosztika → Funkciók) ----------
  async function assignNetDialog() {
    if (!S.link) return;
    if (S.plc && T.versionLess(S.plc.firmware, '0.8.0')) { toast('Az IP-cím és az eszköznév online kiosztásához 0.8.0-s vagy újabb firmware kell (most: ' + S.plc.firmware + ').', 'err', 6000); return; }
    let ni;
    try { ni = await S.link.netInfo(); } catch (e) { toast('A hálózati adatok nem olvashatók: ' + e.message, 'err'); return; }
    const c = ni.ipCfg || { fixed: false, ip: '', mask: '255.255.255.0', gw: '' };
    const n = T.netIfOf(S.project.device);
    const dhcp = h('input', { type: 'radio', name: 'as-mode', id: 'as-dhcp', checked: !c.fixed });
    const fix = h('input', { type: 'radio', name: 'as-mode', id: 'as-fix', checked: c.fixed });
    const ipIn = h('input', { id: 'as-ip', value: c.fixed ? c.ip : '', placeholder: '192.168.0.1', maxlength: 15 });
    const maskIn = h('input', { id: 'as-mask', value: c.fixed ? c.mask : '255.255.255.0', maxlength: 15 });
    const gwIn = h('input', { id: 'as-gw', value: c.fixed ? c.gw : '', placeholder: 'nincs router', maxlength: 15 });
    const nameIn = h('input', { id: 'as-name', value: ni.host || '', maxlength: 32 });
    const msg = h('p', { class: 'hint', id: 'as-msg' });
    const fromProj = h('button', { class: 'btn', id: 'as-proj', title: 'A projektben beállított értékek a mezőkbe', onclick: () => {
      if (n.ipMode === 'project') { fix.checked = true; ipIn.value = n.ip; maskIn.value = n.mask; gwIn.value = n.gwOn ? n.gw : ''; }
      nameIn.value = S.project.device.host || '';
    } }, 'Értékek a projektből');
    const curIp = S.link.kind === 'net' ? S.link.base.replace(/^https?:\/\//, '').replace(/[:/].*$/, '') : '';
    const doIp = h('button', { class: 'btn pri', id: 'as-ip-go', disabled: c.ipLocked, onclick: async () => {
      const o = dhcp.checked ? { dhcp: true } : { ip: ipIn.value.trim(), mask: maskIn.value.trim(), gw: gwIn.value.trim() };
      if (!o.dhcp && (!T.IPV4_RE.test(o.ip) || T.maskBits(o.mask) < 0 || (o.gw && !T.IPV4_RE.test(o.gw)))) { msg.textContent = 'Érvénytelen IP-cím, maszk vagy router (pl. 192.168.0.10 / 255.255.255.0).'; return; }
      try {
        await S.link.ipSet({ ip: o });
        log('ok', 'IP-cím hozzárendelve: ' + (o.dhcp ? 'DHCP' : `${o.ip}/${T.maskBits(o.mask)}` + (o.gw ? ', router ' + o.gw : '')));
        msg.textContent = 'Kész – a PLC néhány másodperc múlva az új címmel indítja újra a hálózatot.';
        if (S.link.kind === 'net' && !o.dhcp && o.ip !== curIp) { closeIt(null); await reconnectAtNewIp(o.ip); }
        else if (S.link.kind === 'net' && o.dhcp) { closeIt(null); log('warn', 'A PLC DHCP-re váltott: az új címét az elérhető eszközök között keresd (PLC → Online kapcsolat hálózaton).'); await disconnectPlc(); }
      } catch (e) { msg.textContent = 'Nem sikerült: ' + e.message; }
    } }, 'IP-cím hozzárendelése');
    const doName = h('button', { class: 'btn pri', id: 'as-name-go', disabled: c.nameLocked, onclick: async () => {
      const v = nameIn.value.trim().toLowerCase();
      if (!T.HOST_RE.test(v)) { msg.textContent = 'Az eszköznév csak kisbetű, szám és kötőjel lehet (legfeljebb 32 karakter).'; return; }
      try { await S.link.ipSet({ name: v }); log('ok', 'Eszköznév hozzárendelve: ' + v); msg.textContent = 'Kész: az eszköznév „' + v + '”.'; }
      catch (e) { msg.textContent = 'Nem sikerült: ' + e.message; }
    } }, 'Eszköznév hozzárendelése');
    let closeIt = () => {};
    const body = h('div', { class: 'assign-net' },
      h('div', { class: 'kv', style: { marginBottom: '10px' } },
        h('span', {}, 'MAC-cím'), h('span', {}, ni.mac),
        h('span', {}, 'Eszköznév most'), h('span', {}, ni.host || '—'),
        h('span', {}, 'IP-cím most'), h('span', {}, (c.fixed ? `fix: ${c.ip}/${T.maskBits(c.mask)}` + (c.gw ? `, router ${c.gw}` : '') : 'DHCP') + (ni.eth && ni.eth.primary && ni.eth.code === 5 ? ` (Etherneten: ${ni.eth.ip})` : ni.statusCode === 2 ? ` (kapott: ${ni.ip})` : ni.apOn ? ` (saját hálózat: ${ni.apIp})` : ''))),
      c.ipLocked || c.nameLocked ? h('p', { class: 'cat-warn', id: 'as-locked' }, 'A PLC-n futó program a projektből adja ' + [c.ipLocked && 'az IP-címet', c.nameLocked && 'az eszköznevet'].filter(Boolean).join(' és ') + ' – ezt csak egy új letöltés változtatja meg (mint az ipari PLC-knél). Online kiosztáshoz a projektben válaszd a „közvetlenül az eszközön” beállítást, és töltsd le.') : null,
      h('h4', {}, 'IP-cím hozzárendelése'),
      h('div', { class: 'devform' },
        h('label', { class: 'chk' }, dhcp, ' DHCP (a címet a router osztja)'), h('span'),
        h('label', { class: 'chk' }, fix, ' Fix IP-cím'), h('span'),
        h('label', {}, 'IP-cím'), ipIn, h('label', {}, 'Alhálózati maszk'), maskIn, h('label', {}, 'Router (opcionális)'), gwIn),
      h('div', { style: { display: 'flex', gap: '8px', margin: '6px 0 12px' } }, doIp, fromProj),
      h('h4', {}, 'Eszköznév hozzárendelése'),
      h('div', { class: 'devform' }, h('label', {}, 'Eszköznév'), nameIn),
      h('div', { style: { display: 'flex', gap: '8px', margin: '6px 0' } }, doName),
      msg);
    await modal('IP-cím és eszköznév kiosztása (online)', body, [{ label: 'Bezárás', value: null }], { width: '560px', onOpen: (m, cl) => { closeIt = cl; } });
  }
  // ---------- Online–offline összehasonlítás blokkonként (TIA: Összehasonlítás → online/offline) ----------
  async function compareDialog() {
    if (!S.project) return;
    const sim = S.target === 'sim';
    const off = T.compileProject(S.project, T.plcContext(S.sol, S.project));
    const offSig = T.projectSig(S.project, off);
    let on = null, note = '';
    if (sim) { if (!S.sim.vm) { toast('A szimulátorban még nincs program.', 'err'); return; } on = S.sim.sig || null; }
    else {
      if (!S.link) { toast('Előbb kapcsolódj a PLC-hez.', 'err'); return; }
      try { S.plc = await S.link.info(); } catch (e) { /* */ }
      if (T.versionLess(S.plc.firmware, '0.8.0')) note = `A blokkonkénti összevetéshez 0.8.0-s vagy újabb firmware kell (most: ${S.plc.firmware}) – csak a teljes program hasonlítható össze.`;
      else {
        try { const b = await S.link.readFile(T.HMI_FILE.SIG); on = b ? JSON.parse(new TextDecoder().decode(b)) : null; } catch (e) { note = 'Az online aláírások nem olvashatók: ' + e.message; }
        if (!on && !note) note = 'A PLC-n nincs blokkonkénti aláírás (régebbi Studióval vagy firmware-rel töltötték le) – töltsd le egyszer a programot.';
        if (on && S.plc.hasProgram && on.crc !== S.plc.crc) { note = 'A PLC-n lévő aláírás nem az éppen futó programé – töltsd le újra a programot.'; on = null; }
      }
    }
    const crcOn = sim ? S.sim.loadedCrc : S.plc.hasProgram ? S.plc.crc : null;
    const all = crcOn !== null && crcOn === off.crc;
    const ST = { same: ['●', 'azonos', 'cmp-same'], diff: ['◐', 'eltér', 'cmp-diff'], offline: ['◀', 'csak offline (a PLC-n nincs)', 'cmp-off'], online: ['▶', 'csak online (a projektből törölve)', 'cmp-on'] };
    const rows = on ? T.compareSig(offSig, on) : [];
    const body = h('div', {},
      h('p', { style: { marginTop: 0 } }, h('b', {}, all ? '✓ Az online és az offline program azonos.' : '✗ Az online és az offline program eltér.'),
        ' ', on && on.studio ? h('span', { class: 'hint' }, `(letöltve: Studio ${on.studio}, ${on.name || ''})`) : null),
      !off.ok ? h('p', { class: 'cat-warn' }, `A projekt fordítási hibát tartalmaz (${off.errors.length}) – az offline oldal a hibás állapotot mutatja.`) : null,
      note ? h('p', { class: 'cat-warn', id: 'cmp-note' }, note) : null,
      rows.length ? h('table', { class: 'grid cmp-tab', id: 'cmp-tab' },
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Objektum'), h('th', {}, 'Állapot'))),
        h('tbody', {}, rows.map((r) => h('tr', { class: ST[r.st][2], 'data-cmp': r.kind === 'block' ? r.type + r.number : r.kind },
          h('td', { class: 'cmp-ic' }, ST[r.st][0]),
          h('td', {}, r.kind === 'block' ? `${r.name} [${r.type}${r.number}]` + (r.onName && r.onName !== r.name ? ` – online: ${r.onName}` : '') : r.name),
          h('td', {}, ST[r.st][1]))))) : null,
      rows.length ? h('p', { class: 'hint' }, '● azonos · ◐ eltér · ◀ csak offline · ▶ csak online. Az eltérő blokkokat letöltéssel hozod szinkronba.') : null);
    const v = await modal('Összehasonlítás: online / offline – ' + S.project.device.name, body, [{ label: 'Bezárás', value: false }].concat(all ? [] : [{ label: 'Letöltés a PLC-be…', value: true, cls: 'pri' }]), { width: '620px' });
    if (v) downloadCmd();
  }
  async function reconnectAtNewIp(ip) {
    if (!netCreds) return;
    const cfg = Object.assign({}, netCreds, { addr: ip });
    log('info', `A PLC új IP-címe: ${ip} – a kapcsolat a régi címen bontva, kapcsolódás az új címen…`);
    await disconnectPlc();
    netCreds = cfg;
    autoReconnectNet(60000);
  }
  async function cpuCmd(cmd) {
    if (S.target === 'sim') {
      if (!S.sim.vm) { toast('Előbb töltsd le a programot a szimulátorba.', 'err'); return; }
      if (cmd === 'run') { if (S.sim.state !== 'RUN') S.sim.first = true; S.sim.state = 'RUN'; S.sim.fault = ''; S.sim.idxLogAt = 0; S.sim.idxSeen = S.sim.vm.idxErrs; S.sim.vm.fault = ''; }
      else if (cmd === 'stop') { S.sim.state = 'STOP'; S.sim.vm.mem[1].fill(0); }
      else if (cmd === 'mres') {
        if (!(await confirmBox('Memória törlése', 'Törlöd a memóriát (M, Q, időzítők, számlálók, remanens adatok is)? A CPU STOP állapotba kerül.', 'Törlés'))) return;
        S.sim.state = 'STOP'; S.sim.vm.memReset();
      }
      else if (cmd === 'power') {
        // ki-be kapcsolás: a nem remanens adatok elvesznek; ha RUN-ban volt, újra RUN-ba indul (OB100 + FirstScan)
        const kept = S.sim.vm.powerCycle();
        if (S.sim.state === 'RUN') S.sim.first = true;
        log('info', 'Szimulátor: ki-be kapcsolás' + (kept ? ' – a remanens adatok megmaradtak.' : ' – nincs remanens adat.'));
        renderAll(true);
        return;
      }
      log('info', 'Szimulátor: ' + { run: 'RUN', stop: 'STOP', mres: 'memória törölve' }[cmd]);
      renderAll(true);
      return;
    }
    if (!S.link) { toast('Nincs kapcsolat a PLC-vel.', 'err'); return; }
    try {
      if (cmd === 'run') await S.link.run();
      else if (cmd === 'stop') await S.link.stop();
      else if (cmd === 'mres') {
        if (!(await confirmBox('Memória törlése', 'Törlöd a PLC memóriáját (M, Q, időzítők, számlálók, remanens adatok is)? A CPU STOP állapotba kerül.', 'Törlés'))) return;
        await S.link.stop(); await S.link.memReset();
      }
      S.plc = await S.link.info();
      log('info', 'PLC: ' + { run: 'RUN', stop: 'STOP', mres: 'memória törölve' }[cmd]);
    } catch (e) { toast('Hiba: ' + e.message, 'err'); }
    renderAll(true);
  }
  function toggleMonitor() {
    S.monitor = !S.monitor;
    if (S.monitor && S.target === 'sim') S.snap = simSnapshot();
    if (S.monitor && S.target === 'plc' && !S.link) toast('A megfigyeléshez kapcsolódj a PLC-hez (Online kapcsolat).');
    renderAll();
  }
  // a Gyakorlótérben nincs valódi PLC: letöltés, online kapcsolat helyett jelez (true = megállt)
  function simOnly() {
    if (!practice()) return false;
    toast('A Gyakorlótérben minden a szimulátorban fut. Valódi PLC-hez vidd át a projektet: Projekt → Átvitel a PLC-térbe…', 'err', 7000);
    return true;
  }
  function setTarget(t) {
    if (S.target === t || (t === 'plc' && simOnly())) return;
    S.target = t;
    S.snap = t === 'sim' ? simSnapshot() : null;
    renderAll();
  }

  // ==================================================================
  // Fájlműveletek
  // ==================================================================
  // A mentendő projekt (átmeneti jelzők nélkül)
  function solData() {
    return JSON.parse(JSON.stringify(S.sol, (k, v) => (k === 'converted' || k === 'cycleMigrated' || k === 'dbRefsFixed' || k === 'pinsMigrated' ? undefined : v)));
  }
  async function askDiscard(title) {
    return !S.sol || !S.dirty || confirmBox(title, 'A jelenlegi projekt nem mentett változásai elvesznek. Folytatod?', 'Folytatás');
  }
  async function newProject() {
    if (!(await askDiscard('Új projekt'))) return;
    const name = h('input', { value: 'Projekt1', style: { width: '100%' }, maxlength: 60 });
    const ok = await modal('Új projekt létrehozása', h('div', {},
      h('div', { class: 'row' }, h('label', {}, 'Projekt neve'), name),
      h('p', { class: 'hint' }, 'Az új projekt üres: a következő lépésben adhatsz hozzá PLC-t és HMI-t (később bármikor: Projektnavigátor → Új eszköz hozzáadása).')),
      [{ label: 'Mégse', value: false }, { label: 'Létrehozás', value: true, cls: 'pri' }], { enter: true });
    if (!ok) return;
    setSolution(Object.assign(T.createSolution(name.value.trim() || 'Projekt1'), { space: S.space || 'plc' }), '', null);
    S.tabs = ['net']; S.active = 'net';
    renderAll();
    addDeviceDialog('plc');
  }
  async function loadExample(ex) {
    if (S.sol && S.dirty && !(await confirmBox('Példaprojekt megnyitása', `Megnyitod a(z) „${ex.name}” példát? A jelenlegi projekt nem mentett változásai elvesznek.`, 'Megnyitás'))) return;
    const p = ex.make(); p.name = ex.name;
    loadProject(p, '');
    toast('Példa betöltve: ' + ex.name, 'ok');
  }
  // toChooser: a kezdőlap helyett a térválasztó nyílik meg
  function closeProject(toChooser) {
    (async () => {
      if (!(await askDiscard('Projekt bezárása'))) return;
      autosave();
      if (S.link) await disconnectPlc();
      S.sol = null; S.project = null; S.sims = {}; S.tabs = []; S.active = null; S.dirty = false; S.undo = []; S.redo = [];
      S.monitor = false;
      if (toChooser === true) S.space = null;
      renderAll();
    })();
  }
  // Átvitel a másik térbe: az átvitt projekt új, még nem mentett példány – az eredeti fájl és az előző tér utolsó mentése megmarad
  function detachFile() { clearTimeout(autosaveTimer); autosave(); S.fileHandle = null; S.fileName = ''; }
  async function moveToSpace(to) {
    if (!S.sol || S.sol.space === to) return;
    const keep = h('p', { class: 'hint' }, 'Az átvitt projekt új példány: a következő mentéskor új fájlt kérek, az eredeti fájl nem változik. Visszavonható (Ctrl+Z).');
    const buttons = [{ label: 'Mégse', value: false }, { label: 'Átvitel', value: true, cls: 'pri' }];
    if (to === 'sim') {
      if (!(await modal('Átvitel a Gyakorlótérbe', h('div', {},
        h('p', { style: { marginTop: 0 } }, 'A projekt innentől csak a szimulátorban fut, valódi PLC-re nem tölthető. Cserébe szimulált PLC-t és hálózati eszközöket is felvehetsz bele.' + (S.link ? ' Az online kapcsolatot bontom.' : '')), keep), buttons))) return;
      detachFile();
      mutate(() => { S.sol.space = 'sim'; enterSpace(); });
    } else {
      const fict = T.fictiveOf(S.sol), cpus = fict.filter((d) => d.type === 'plc'), rest = fict.filter((d) => d.type !== 'plc');
      const real = T.DEVICE_CATALOG.plc.filter((c) => !T.PROFILES[c.profile].virtual && !c.planned), pick = new Map();
      if (!(await modal('Átvitel a PLC-térbe', h('div', { id: 'move-plc' },
        h('p', { style: { marginTop: 0 } }, 'A PLC-térben csak valódi eszközök vannak, és a program valódi PLC-re tölthető.'),
        cpus.length ? h('p', {}, 'A szimulált PLC-k helyett válassz valódi CPU-t. A program, a változók és a címek maradnak; a modulsor helyére a lap lábkiosztása kerül. Amelyik címnek nincs lába, azt neked kell áthelyezned.') : null,
        cpus.length ? h('div', { class: 'devform' }, cpus.flatMap((p) => { const sel = h('select', { 'data-mvcpu': p.device.name }, real.map((c) => h('option', { value: c.key, selected: c.key === 'taltos-c6c' }, c.name + (c.status ? ' – ' + c.status : '')))); pick.set(p, sel); return [h('label', {}, p.device.name), sel]; })) : null,
        rest.length ? h('p', {}, 'Ezek kimaradnak, mert nincs valódi párjuk (a PLC-változóik megmaradnak): ', h('b', { id: 'move-drop' }, rest.map((d) => d.name).join(', ')), '.') : null,
        keep), buttons, { width: '560px' }))) return;
      detachFile();
      const gone = new Set(rest);
      mutate(() => {
        for (const [p, sel] of pick) { T.setCpu(p, sel.value, []); delete S.sims[p.id]; }
        S.sol.devices = S.sol.devices.filter((d) => !gone.has(d));
        S.netSel = null; S.sol.space = 'plc'; enterSpace();
      });
      S.snap = null;
    }
    log('ok', `A projekt átkerült ide: ${spaceName(to)}.`);
    toast(`A projekt átkerült ide: ${spaceName(to)}.`, 'ok');
  }
  function setSolution(sol, fileName, handle) {
    S.sol = sol; S.project = plcs()[0] || null; S.sims = {};
    enterSpace();
    S.fileName = fileName || ''; S.fileHandle = handle || null; S.dirty = false;
    S.undo = []; S.redo = []; S.sel = { net: -1, ids: [] }; S.selSlot = null;
    S.treeOpen = new Set(['proj']);
    for (const d of plcs()) openPlcTree(d);
    recompile();
  }
  // Másik PLC lesz aktív: ehhez tartozik a szerkesztő, a fordítás, a szimulátor és a megfigyelés
  function activatePlc(id, keepRender) {
    const p = plcById(id);
    if (!p || p === S.project) return;
    closeOpEditor();
    if (S.link && S.linkPlc && S.linkPlc !== id) {
      const was = plcById(S.linkPlc);
      disconnectPlc();
      log('info', `USB-kapcsolat bontva: ${was ? was.device.name : 'az előző PLC'} helyett most ${p.device.name} az aktív PLC.`);
    }
    S.project = p;
    S.sel = { net: -1, ids: [] }; S.selSlot = null;
    S.snap = S.target === 'sim' ? simSnapshot() : null;
    const own = S.tabs.filter((k) => splitTab(k)[0] === id);
    S.active = own.length ? splitTab(own[own.length - 1])[1] : null;
    if (!S.active) { S.active = mainTab(); if (S.tabs.indexOf(tabKey(S.active)) < 0) S.tabs.push(tabKey(S.active)); }
    recompile();
    if (!keepRender) renderAll();
    else { renderMenu(); renderToolbar(); renderCards(); renderStatus(); }
  }
  // space: a tér, ha a projekt nem mondja meg, és még nincs választva
  function loadProject(p, fileName, handle, space) {
    if (!p || p.format !== 'taltosplc-project') throw new Error('Ez nem TaltosPLC projektfájl.');
    const asked = p.space;   // a normalizálás helyben dolgozik
    const sol = T.normalizeSolution(p);
    const msgs = [];
    let changed = false;
    // a projekt a saját terében nyílik meg; a régi fájl (nincs `space`) ott, ahol a felhasználó épp van
    const forced = asked !== 'sim' && sol.space === 'sim', from = S.sol ? S.sol.space : S.space;
    if (!sol.space) sol.space = from || space || 'plc';
    if (from && from !== sol.space) msgs.push(forced ? `A projektben csak a szimulátorban létező eszköz van (${T.fictiveOf(sol).map((d) => (d.type === 'plc' ? d.device.name : d.name)).join(', ')}), ezért a Gyakorlótérben nyitottam meg. Minden eszköz megmaradt. Valódi PLC-hez: Projekt → Átvitel a PLC-térbe…`
      : `Ez a projekt ide tartozik: ${spaceName(sol.space)} – ott nyitottam meg.`);
    for (const d of T.plcsOf(sol)) {
      const fixed = T.repairTaps(d);
      if (fixed) { changed = true; msgs.push(`${d.device.name}: ${fixed} doboz-bemenet érvénytelen forráspontját (pl. a saját logikájába kötve) visszaállítottam a bal sínre.`); }
      if (d.cycleMigrated) { changed = true; msgs.push('A ciklus mostantól szabadon fut (Min. ciklusidő: 0), mint az S7-1200-on – a régi 5 ms-os alapértéket átállítottam. Eszközkonfigurációban módosítható.'); }
      if (d.pgBusyDropped) { changed = true; msgs.push(`${d.device.name}: a GET/PUT utasításnak (az ipari szabvány szerint) nincs BUSY kimenete, ezért a bekötését levettem (${d.pgBusyDropped.join('; ')}). A folyamatban lévő kérést a STATUS = 25 jelzi.`); }
      if (d.dbRefsFixed) { changed = true; msgs.push('Javítottam a globális DB-változókra mutató hibás hivatkozásokat (egy korábbi hiba miatt PLC-változóként jöttek létre) – most már a DB változóit használják.'); }
      if (T.pinsOutdated(d.device)) msgs.push(`${d.device.name}: a Táltos C6C bemenetei még a régi sorrendben vannak (%I0.0 = GPIO14) – a nyákon fordított a sorrend, az első bemeneti kapocs a GPIO17. Átállás: Eszközkonfiguráció → „Átállás a nyák sorrendjére…”.`);
      if (d.pinsMigrated) { changed = true; msgs.push('A projekt a régi lábkiosztást használta – átállítottam az újra: 10 bemenet (%I0.0–%I1.1 = GPIO9, 18, 19, 20, 14, 17, 0, 6, 7, 21), 6 kimenet (%Q0.0–%Q0.5 = GPIO15, 1–5). Részletek: Eszközkonfiguráció.'); }
    }
    if (sol.converted && fileName) { changed = true; msgs.push('A projektfájl a régebbi, egy-PLC-s formátumú – mentéskor az új, több eszközös formátumban kerül a fájlba (ezt a régebbi Studio már nem nyitja meg).'); }
    setSolution(sol, fileName, handle);
    S.dirty = changed && !!fileName;
    S.tabs = []; S.active = null;
    if (S.project) { S.active = mainTab(); S.tabs = [tabKey(S.active)]; } else { S.tabs = ['net']; S.active = 'net'; }
    msgs.forEach((m, i) => { log('info', m); setTimeout(() => toast(m, 'ok', 9000), 300 + i * 150); });
    renderAll();
    autosave();
  }
  async function projectSettings() {
    const nameI = h('input', { id: 'ps-name', value: S.sol.name, maxlength: 60 });
    const edit = h('input', { type: 'checkbox', id: 'ps-sysedit', checked: !!S.sol.sysEdit });
    const n = plcs().reduce((a, p) => a + p.blocks.filter(isLibBlock).length, 0);
    if (!(await modal('Projektbeállítások', h('div', { id: 'proj-settings' },
      h('div', { class: 'row' }, h('label', {}, 'Projekt neve'), nameI),
      h('div', { class: 'row' }, h('label', {}, 'Tér'), h('span', {}, spaceName(S.sol.space))),
      h('h3', {}, 'Rendszerblokkok'),
      h('label', { class: 'chk' }, edit, ' Eszközblokkok szerkesztésének engedélyezése'),
      h('p', { class: 'hint' }, `Az eszközleíróval érkezett blokkok (a projektben most ${n}) alapból írásvédettek: megnyithatók és megfigyelhetők, de nem módosíthatók. Engedélyezés után a projektbeli másolatuk átírható, az eszközleíró nem változik.`),
      h('p', { class: 'hint' }, 'Az időzítők, számlálók és élek példány-DB-inek szerkezete ettől függetlenül rögzített.')),
    [{ label: 'Mégse', value: false }, { label: 'OK', value: true, cls: 'pri' }], { enter: true, width: '520px' }))) return;
    const nm = nameI.value.trim() || S.sol.name, on = edit.checked;
    if (nm === S.sol.name && on === !!S.sol.sysEdit) return;
    mutate(() => { S.sol.name = nm; if (on) S.sol.sysEdit = true; else delete S.sol.sysEdit; });
  }
  async function renameProject() {
    const inp = h('input', { value: S.sol.name, style: { width: '100%' }, maxlength: 60 });
    if (!(await modal('Projekt átnevezése', h('div', { class: 'row' }, h('label', {}, 'Új név'), inp), [{ label: 'Mégse', value: false }, { label: 'Átnevezés', value: true, cls: 'pri' }], { enter: true }))) return;
    const n = inp.value.trim();
    if (n) mutate(() => { S.sol.name = n; });
  }
  const DEV_NAME_RE = /^[A-Za-z0-9_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\w áéíóöőúüűÁÉÍÓÖŐÚÜŰ.-]{0,23}$/;
  function deviceNameTaken(n, except) {
    const k = n.trim().toLowerCase();
    return plcs().some((d) => (d.device.name.toLowerCase() === k && except !== d.device) || (d.hmi && String(d.hmi.name).toLowerCase() === k && except !== d.hmi))
      || fieldDevs().some((d) => String(d.name).toLowerCase() === k && except !== d)
      || panelDevs().concat(switchDevs()).some((d) => String(d.name).toLowerCase() === k && except !== d);
  }
  async function renameDevice(p, kind) {
    const obj = kind === 'hmi' ? p.hmi : p.device;
    const inp = h('input', { value: obj.name, style: { width: '100%' }, maxlength: 24 });
    if (!(await modal(kind === 'hmi' ? 'HMI átnevezése' : 'PLC átnevezése', h('div', { class: 'row' }, h('label', {}, 'Új név'), inp), [{ label: 'Mégse', value: false }, { label: 'Átnevezés', value: true, cls: 'pri' }], { enter: true }))) return;
    const n = inp.value.trim();
    if (!n || n === obj.name) return;
    if (!DEV_NAME_RE.test(n)) { toast('Érvénytelen név (betű, szám, szóköz, _ . -; legfeljebb 24 karakter).', 'err'); return; }
    if (deviceNameTaken(n, obj)) { toast('Már van ilyen nevű eszköz a projektben.', 'err'); return; }
    mutate(() => { obj.name = n; });
  }
  async function deleteDevice(p, kind) {
    if (kind === 'hmi') {
      const n = p.hmi.screens.reduce((a, sc) => a + sc.objects.length, 0);
      if (!(await confirmBox('HMI törlése', `Törlöd a(z) ${p.hmi.name} HMI-t (${p.hmi.screens.length} képernyő, ${n} objektum)? A következő letöltéskor a PLC-ről is lekerül.`, 'Törlés'))) return;
      mutate(() => { p.hmi = null; });
      return;
    }
    if (!(await confirmBox('PLC törlése', `Törlöd a(z) ${p.device.name} PLC-t a programjával, változóival${p.hmi ? ' és a rajta futó HMI-vel (' + p.hmi.name + ')' : ''} együtt?`, 'Törlés'))) return;
    if (S.link && S.linkPlc === p.id) await disconnectPlc();
    delete S.sims[p.id];
    mutate(() => {
      S.sol.devices = S.sol.devices.filter((d) => d !== p);
      for (const fd of fieldDevs()) if (fd.master === p.id) fd.master = null;
      if (S.project === p) {
        S.project = plcs()[0] || null;
        S.active = S.project ? mainTab() : 'net';
        if (S.tabs.indexOf(tabKey(S.active)) < 0) S.tabs.push(tabKey(S.active));
      }
    });
  }

  // a felvehető CPU-típusok: szimulált PLC csak a Gyakorlótérben, ott az első helyen
  function cpuCatalog() {
    const v = (c) => !!T.PROFILES[c.profile].virtual, all = T.DEVICE_CATALOG.plc, real = all.filter((c) => !v(c));
    return practice() ? all.filter(v).concat(real) : real;
  }
  // ---------- Új eszköz hozzáadása (TIA: Add new device) ----------
  async function addDeviceDialog(kind) {
    if (!S.sol) return;
    const C = T.DEVICE_CATALOG;
    const hosts = () => plcs().filter((p) => !p.hmi);
    const CPUS = cpuCatalog();
    let sel = kind === 'hmi' ? C.hmi[0] : CPUS.find((c) => !c.planned);
    const nameInp = h('input', { maxlength: 24, style: { width: '100%' } });
    const hostSel = h('select', { style: { width: '100%' } });
    const list = h('div', { class: 'cat-list' });
    const info = h('div', { class: 'cat-info' });
    const addBtn = { el: null };
    // terepi eszközök (Modbus RTU) a leírókból – a vásznon is behúzhatók
    const FD = tddCatalog().map((c) => ({ key: 'tdd:' + c.tdd.id, group: c.tdd.category || 'Egyéb', name: c.tdd.model + (c.tdd.vendor ? ' (' + c.tdd.vendor + ')' : ''), order: 'leíró: ' + c.tdd.id, status: c.src === 'beépített' ? '' : c.src,
      desc: (c.tdd.name ? c.tdd.name + '. ' : '') + (c.tdd.desc || ''), specs: c.tdd.specs || [], tdd: c.tdd,
      limits: (c.tdd.sim ? ['Kitalált eszköz: a Studio szimulátorában és a Táltos Gyár Gyakorlófalán él, valódi készülék nincs mögötte.'] : []).concat(c.tdd.iface.tcp ? ['Etherneten (Modbus TCP) saját IP-címe van, ugyanabban az alhálózatban, mint a PLC-é.'] : [], 'Modbus RTU (RS485): a PLC RS485-portjára kell kötni (Eszközök és hálózatok), TTL–RS485 átalakítóval.', 'A PLC-n firmware 0.3.9 vagy újabb kell.', 'Egy buszon legfeljebb 16 lekérdezés; minden eszköznek más slave-címe legyen (gyárilag ' + c.tdd.iface.slave + ').') }));
    if (kind === 'field' && FD.length) sel = FD[0];
    // HMI-panelek (0.5.14): önálló HMI-eszközök, a PLC-hez RS485-ön vagy hálózaton kötve
    const PN = Object.entries(T.PANEL_MODELS).map(([k, m]) => ({ key: 'pnl:' + k, panel: k, group: 'Kezelőpanelek (saját képernyővel)', name: m.name, order: m.order, status: m.status, desc: m.desc, specs: m.specs, limits: m.limits }));
    if (kind === 'panel') sel = PN[0];
    const SW = Object.entries(T.SWITCH_MODELS).map(([k, m]) => ({ key: 'sw:' + k, sw: k, group: 'Ethernet-elosztók', name: m.name, order: m.order, status: '', desc: 'Az alhálózat Ethernet-eszközeit köti össze. A program nem látja, beállítani nem kell: egy kábel mindig csak két eszközt köt össze, ezért háromnál több vezetékes résztvevőhöz ilyen elosztó kell.',
      specs: [['Portok', m.ports + ' × RJ45'], ['Tápfeszültség', '24 V DC']], limits: ['Két switch összekötése mindkettőn elhasznál egy portot.'] }));
    const fconnSel = h('select', { id: 'cat-fconn', style: { width: '100%' } }, h('option', { value: 'rtu' }, 'RS485 – Modbus RTU'), h('option', { value: 'eth' }, 'Ethernet – Modbus TCP'));
    const connSel = h('select', { style: { width: '100%' } }, Object.entries(T.PANEL_CONNS).map(([k, t]) => h('option', { value: k }, t)));
    const defaultName = (c) => (c.tdd ? T.uniqueDeviceName(S.sol, c.tdd.model.replace(/[^A-Za-z0-9_]/g, '_')) : c.panel ? T.uniqueDeviceName(S.sol, 'Panel') : c.sw ? T.uniqueDeviceName(S.sol, 'Switch') : T.uniqueDeviceName(S.sol, C.hmi.indexOf(c) >= 0 ? 'HMI' : 'PLC'));
    const isHmi = (c) => C.hmi.indexOf(c) >= 0;
    function drawList() {
      list.innerHTML = '';
      for (const [title, items, icon] of [['Vezérlők (PLC)', CPUS, IC.plc], ['HMI', C.hmi.concat(PN), IC.hmi], ['Terepi eszközök (Modbus)', FD, IC.sensor], ...(practice() ? [['Hálózati eszközök', SW, IC.net]] : [])]) {
        list.append(h('div', { class: 'cat-h' }, h('span', { html: icon }), title));
        let grp = null;
        for (const c of items) {
          if (c.group !== grp) { grp = c.group; list.append(h('div', { class: 'cat-g' }, grp)); }
          list.append(h('div', { class: 'cat-it' + (c === sel ? ' on' : '') + (c.planned ? ' off' : ''), 'aria-disabled': c.planned ? 'true' : null, title: c.planned ? 'Tervezett hardver, még nem választható' : null, 'data-cat': c.key, onclick: () => { sel = c; nameInp.value = defaultName(c); drawList(); drawInfo(); } },
            c.name, c.status ? h('span', { class: 'cat-st' }, c.status) : null));
        }
      }
    }
    function drawInfo() {
      info.innerHTML = '';
      const hmi = isHmi(sel);
      const hs = sel.tdd || sel.panel ? plcs() : hosts();
      if (hmi || sel.tdd || sel.panel) {
        const want = hostSel.value || (S.project && (sel.tdd || sel.panel || !S.project.hmi) ? S.project.id : '');
        hostSel.innerHTML = '';
        if (sel.tdd || sel.panel) hostSel.append(h('option', { value: '', selected: !want }, 'nincs bekötve (később a vásznon)'));
        for (const p of hs) hostSel.append(h('option', { value: p.id, selected: p.id === want }, p.device.name + ' – ' + ((T.catalogOf(p.device) || {}).name || p.device.profile)));
      }
      const host = hmi ? plcById(hostSel.value) : null;
      const hostCat = host ? T.catalogOf(host.device) : null;
      const limits = sel.limits.concat(hmi && sel.hostLimits ? sel.hostLimits(host && T.PROFILES[host.device.profile], hostCat) : []);
      const blocked = (hmi && !hs.length) || !!sel.planned;
      info.append(...[
        h('h3', {}, sel.name),
        h('div', { class: 'cat-order' }, 'Típus: ' + sel.order),
        sel.planned ? h('p', { class: 'cat-warn', id: 'cat-planned' }, 'Tervezett hardver: az adatai megnézhetők, de projektbe még nem vehető fel.') : null,
        sel.planned ? null : h('div', { class: 'devform cat-form' },
          h('label', {}, 'Eszköz neve'), nameInp,
          sel.tdd ? h('label', {}, sel.tdd.iface.tcp ? 'Vezérlő (PLC)' : 'Hálózat (RS485)') : null,
          sel.tdd ? (hs.length ? hostSel : h('span', { class: 'hint' }, 'Nincs PLC – az eszköz bekötetlenül kerül a projektbe.')) : null,
          sel.tdd && sel.tdd.iface.tcp && hs.length ? h('label', {}, 'Kapcsolat') : null,
          sel.tdd && sel.tdd.iface.tcp && hs.length ? fconnSel : null,
          sel.panel ? h('label', {}, 'Vezérlő (PLC)') : null,
          sel.panel ? (hs.length ? hostSel : h('span', { class: 'hint' }, 'Nincs PLC – a panel bekötetlenül kerül a projektbe.')) : null,
          sel.panel && hs.length ? h('label', {}, 'Kapcsolat') : null,
          sel.panel && hs.length ? connSel : null,
          hmi ? h('label', {}, 'Melyik PLC-n fusson') : null,
          hmi ? (hs.length ? hostSel : h('span', { class: 'cat-warn' }, plcs().length ? 'Minden PLC-n fut már HMI (PLC-nként egy lehet).' : 'Előbb adj hozzá egy PLC-t – a webes HMI a PLC-n fut.')) : null),
        h('p', {}, sel.desc),
        h('div', { class: 'kv cat-specs' }, sel.specs.flatMap(([k, v]) => [h('span', {}, k), h('span', {}, v)])),
        sel.tdd && (sel.tdd.blocks || []).length ? h('p', { class: 'hint' }, h('b', {}, 'Funkcióblokk: '), sel.tdd.blocks.map((b) => `${b.name} – ${b.title}`).join(', ')) : null,
        h('div', { class: 'cat-lim-h' }, 'Korlátok – ezzel jár'),
        h('ul', { class: 'cat-lim' }, limits.map((l) => h('li', {}, l)))].filter(Boolean));
      if (addBtn.el) addBtn.el.disabled = blocked;
    }
    hostSel.onchange = drawInfo;
    nameInp.value = defaultName(sel);
    drawList(); drawInfo();
    const body = h('div', { class: 'cat-wrap' }, list, info);
    const ok = await modal('Új eszköz hozzáadása', body, [{ label: 'Mégse', value: false }, { label: 'Hozzáadás', value: true, cls: 'pri' }],
      { width: '860px', onOpen: (m) => { addBtn.el = m.querySelector('.mf .btn.pri'); drawInfo(); } });
    if (!ok) return;
    const name = nameInp.value.trim();
    if (!DEV_NAME_RE.test(name)) { toast('Érvénytelen eszköznév (betű, szám, szóköz, _ . -; legfeljebb 24 karakter).', 'err'); return; }
    if (deviceNameTaken(name)) { toast('Már van ilyen nevű eszköz a projektben.', 'err'); return; }
    if (sel.tdd) {
      const plc = plcById(hostSel.value);
      const dev = T.createFieldDevice(S.sol, sel.tdd, name);
      mutate(() => { tddToProject(sel.tdd); S.sol.devices.push(dev); });
      if (plc) await connectField(dev, plc, sel.tdd.iface.tcp ? fconnSel.value : 'rtu');
      S.netSel = { kind: 'dev', id: dev.id };
      openTab('net');
      log('ok', `${name} hozzáadva (${sel.tdd.model}${plc ? ', ' + plc.device.name + (dev.conn === 'eth' ? ' Ethernet' : ' RS485') : ''}).`);
    } else if (sel.sw) {
      const d = newSwitch(sel.sw); mutate(() => { d.name = name; }); openTab('net');
      log('ok', `${name} hozzáadva (${sel.name}).`);
    } else if (sel.panel) {
      const plc = plcById(hostSel.value);
      const d = newPanel(sel.panel);
      mutate(() => { d.name = name; d.host = T.hostNameFor(name); });
      if (plc) await connectPanel(d, plc, connSel.value);
      S.treeOpen.add('pn:' + d.id); S.treeOpen.add('pn:' + d.id + ':scrF');
      if (d.master) { activatePlc(d.master, true); openTab('hmi:' + d.hmi.screens[0].id); } else openTab('net');
      log('ok', `${name} hozzáadva (${sel.name}${d.master ? ', ' + plcById(d.master).device.name + ' – ' + T.PANEL_CONNS[d.conn] : ', bekötetlenül'}).`);
    } else if (isHmi(sel)) {
      const host = plcById(hostSel.value);
      if (!host || host.hmi) return;
      if (host !== S.project) activatePlc(host.id, true);
      mutate(() => { host.hmi = { name, size: '800x480', screens: [] }; T.normalizeHmi(host); });
      S.treeOpen.add(host.id + ':hmi'); S.treeOpen.add(host.id + ':scrF');
      openTab('hmi:' + host.hmi.screens[0].id);
      log('ok', `${name} hozzáadva (webes HMI, fut: ${host.device.name}).`);
    } else {
      const plc = T.createPlc(sel.key, name);
      const sol = S.sol;
      // TIA-szerűen: IP-cím a projektben, az első szabad 192.168.0.x (ütközés nélkül a többi eszközzel)
      plc.device.netIf.ip = T.freePlcIp(sol, plc) || plc.device.netIf.ip;
      mutate(() => { sol.devices.push(plc); T.normalizeSolution(sol); });
      openPlcTree(plc);
      activatePlc(plc.id, true);
      openTab('device');
      log('ok', `${name} hozzáadva (${sel.name}).`);
    }
  }

  // ---------- Eszközök és hálózatok (TIA: Devices & networks) ----------
  // PLC-k és terepi (Modbus RTU) eszközök egy vásznon: a katalógusból behúzható eszköz, a portjából húzott vonallal a PLC
  // RS485-portjára köthető; a busz beállításai a PLC-é, az eszköz tulajdonságai (cím, I/O-címek) lent.
  const TDD_LIB_KEY = 'taltosplc.tdd.lib.v1';
  function tddLibrary() { try { const a = JSON.parse(localStorage.getItem(TDD_LIB_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.format === T.TDD_FORMAT) : []; } catch (e) { return []; } }
  function saveTddLibrary(list) { try { localStorage.setItem(TDD_LIB_KEY, JSON.stringify(list)); } catch (e) { toast('Nem sikerült a böngészőben tárolni a leírót.', 'err'); } }
  // a katalógus: beépített + telepített (böngészőben) + a projektben lévő leírók; a projekt példánya az erősebb
  function tddCatalog() {
    const m = new Map();
    for (const d of T.BUILTIN_TDD) m.set(d.id, { tdd: d, src: 'beépített' });
    for (const d of tddLibrary()) m.set(d.id, { tdd: d, src: 'telepített' });
    for (const d of (S.sol && S.sol.descriptors) || []) m.set(d.id, { tdd: d, src: m.has(d.id) && m.get(d.id).src !== 'beépített' ? 'telepített' : 'a projektben' });
    // szimulációs eszköz csak a Gyakorlótérben van
    return Array.from(m.values()).filter((c) => practice() || !T.SIM_DEVS[c.tdd.id]);
  }
  function tddToProject(tdd) {
    if (tdd.builtin) return;
    S.sol.descriptors = S.sol.descriptors || [];
    const i = S.sol.descriptors.findIndex((x) => x.id === tdd.id);
    if (i >= 0) S.sol.descriptors[i] = T.cloneTree(tdd); else S.sol.descriptors.push(T.cloneTree(tdd));
  }
  const fieldDevs = () => (S.sol ? S.sol.devices.filter((d) => d.type === 'mbdev') : []);
  const fieldById = (id) => fieldDevs().find((d) => d.id === id) || null;
  // HMI-panelek (0.5.12): a PLC a vezérlő (master / kliens), a panel az eszköz – mint az IO controller és az IO device
  const panelDevs = () => (S.sol ? S.sol.devices.filter((d) => d.type === 'hmipanel') : []);
  const panelById = (id) => panelDevs().find((d) => d.id === id) || null;
  // ipari switchek (0.21.0): az alhálózat elosztói; a hálózati nézetben ETH-porttal köthetők
  const switchDevs = () => T.switchesOf(S.sol);
  const switchById = (id) => switchDevs().find((d) => d.id === id) || null;
  function newSwitch(model, pos) {
    const d = T.createSwitch(S.sol, model), sn = T.subnetsOf(S.sol); d.pos = pos || null;
    if (sn.length === 1) d.subnet = sn[0].id;
    mutate(() => { S.sol.devices.push(d); S.netSel = { kind: 'sw', id: d.id }; S.netMsg = d.subnet ? `${d.name} felvéve a(z) ${sn[0].name} alhálózatba.` : `${d.name} felvéve – húzd rá egy PLC ETH-portját, utána az eszközökét.`; });
    return d;
  }
  async function deleteSwitch(d) {
    if (!(await confirmBox('Switch törlése', `Törlöd a(z) ${d.name} switchet? Az eszközök az alhálózatban maradnak.`, 'Törlés'))) return;
    mutate(() => { S.sol.devices = S.sol.devices.filter((x) => x !== d); S.netSel = null; });
  }
  // PLC ETH-portja ↔ switch: egy alhálózatba kerülnek (ha még nincs, létrejön)
  function connectSwitch(d, plc) {
    if (!plcHasEth(plc.device)) { toast('Switchbe csak vezetékes Ethernet-port köthető, ennek a CPU-nak pedig csak WiFije van.', 'info', 6000); return; }
    setPlcMedium(plc, 'eth');
    const cur = T.netIfOf(plc.device).subnet, sid = T.subnetById(S.sol, d.subnet) ? d.subnet : T.subnetById(S.sol, cur) ? cur : '+new';
    if (sid !== cur) joinSubnet(plc, sid);
    mutate(() => { d.subnet = T.netIfOf(plc.device).subnet; S.netSel = { kind: 'sw', id: d.id }; S.netMsg = `${plc.device.name} → ${d.name} (${T.subnetById(S.sol, d.subnet).name})`; });
  }
  // terepi eszköz vagy panel ETH-portja → switch: a switch alhálózatának PLC-je lesz a vezérlője
  function switchMaster(d) {
    const m = d.subnet ? T.subnetMembers(S.sol, d.subnet) : [];
    if (m.length === 1) return m[0];
    toast(m.length ? `A(z) ${d.name} alhálózatában több PLC van – húzd az eszköz ETH-portját annak a PLC-nek az ETH-portjára, amelyik vezérli.` : `A(z) ${d.name} switchre előbb egy PLC ETH-portját kösd rá.`, 'info', 6000); return null;
  }
  function addPanelTags(d, plc) {
    let n = 0;
    for (const t of T.panelTags(d)) {
      const same = plc.tags.find((x) => x.name === t.name);
      if (same) { same.addr = t.addr; same.type = t.type; same.comment = t.comment; continue; }
      if (plc.tags.some((x) => (T.parseAddress(x.addr) || {}).text === (T.parseAddress(t.addr) || {}).text)) continue;
      plc.tags.push(t); n++;
    }
    return n;
  }
  function newPanel(model, pos) {
    const d = T.createPanel(S.sol, model);
    d.pos = pos || null;
    mutate(() => { S.sol.devices.push(d); S.netSel = { kind: 'pnl', id: d.id }; S.netMsg = `${d.name} felvéve – húzd az RS485-portját (●) a PLC RS485-portjára, vagy az ETH / WiFi-portját a PLC hálózati portjára.`; });
    return d;
  }
  // a panel bekötése: conn = 'rtu' (a PLC RS485-buszára) vagy 'wifi' / 'eth' (hálózat, Modbus TCP)
  async function connectPanel(d, plc, conn) {
    if (!d || !plc) return;
    if (conn === 'rtu') {
      if (!(await ensureCommCpu(plc.device))) { renderEditor(); return; }
    }
    const free = conn === 'rtu' ? await rs485PinsFree(plc) : [];
    mutate(() => {
      if (free.length) plc.device.pins = plc.device.pins.filter((p) => free.indexOf(p) < 0);
      if (conn === 'rtu' && !plc.device.modbus) plc.device.modbus = T.modbusDefaults(plc.device.profile);
      d.master = plc.id; d.conn = conn;
      // hálózati panel (TIA: két interfész összekötése alhálózatot hoz létre): a PLC alhálózatába kerül
      if (conn !== 'rtu') { const n = plc.device.netIf = T.netIfOf(plc.device); if (!n.subnet || !T.subnetById(S.sol, n.subnet)) n.subnet = T.addSubnet(S.sol).id; }
      if (!d.statusFix || !d.statusAddr) T.assignPanelAddr(S.sol, plc, d);
      const added = addPanelTags(d, plc);
      S.netSel = { kind: 'pnl', id: d.id };
      S.netMsg = `${d.name} → ${plc.device.name} (${T.PANEL_CONNS[conn]})${d.statusAddr ? ', állapot ' + d.statusAddr : ''}` + (added ? ' – PLC-változó felvéve' : '') + '. A panel képernyőit a fában, a panel alatt szerkesztheted.';
    });
    if (free.length) toast(`Felszabadítva: ${free.map((p) => p.addr || p.kind).join(', ')}`, 'ok', 5000);
  }
  function disconnectPanel(d) { mutate(() => { d.master = null; S.netSel = { kind: 'pnl', id: d.id }; }); }
  async function deletePanel(d) {
    const plc = d.master ? plcById(d.master) : null;
    const tags = plc ? T.panelTags(d).filter((t) => plc.tags.some((x) => x.name === t.name && x.addr === t.addr)) : [];
    if (!(await confirmBox('Panel törlése', `Törlöd a(z) ${d.name} panelt?` + (tags.length ? ` Az állapotbájt PLC-változója (${tags.map((t) => t.name).join(', ')}) is törlődik.` : ''), 'Törlés'))) return;
    mutate(() => {
      S.sol.devices = S.sol.devices.filter((x) => x !== d);
      if (plc) plc.tags = plc.tags.filter((x) => !tags.some((t) => t.name === x.name));
      S.netSel = null;
    });
  }
  // a panelre töltendő projekt (a panel-firmware ebből rajzolja a képernyőket) – egyelőre fájlba
  function savePanelProject(d) {
    const plc = d.master ? plcById(d.master) : null;
    const c = plc ? (plc === S.project ? S.compiled : null) || T.compileProject(plc, T.plcContext(S.sol, plc)) : null;
    const r = T.compilePanel(S.sol, d, c);
    if (!r.ok) { toast('A panel-projekt nem készíthető el: ' + r.errors.map((e) => e.msg).join(' · '), 'err', 8000); return; }
    downloadText(d.name + '.tpanel', JSON.stringify(r.project));
    toast(`${d.name}.tpanel mentve – ${r.project.tags.length} változó, ${r.project.regs} regiszter, aláírás ${r.project.sig.toString(16).toUpperCase().padStart(8, '0')}.`, 'ok', 6000);
  }
  // Letöltés a panelre USB-n (mint a PLC-nél: projekt és hálózati beállítás csak USB-n). A panel-firmware a PLC-protokoll
  // keretezését használja; a C_INFO-válasz @180-tól 'THMI' – így nem tölthető véletlenül PLC-re.
  async function downloadToPanel(d) {
    const plc = d.master ? plcById(d.master) : null;
    const c = plc ? (plc === S.project ? S.compiled : null) || T.compileProject(plc, T.plcContext(S.sol, plc)) : null;
    const r = T.compilePanel(S.sol, d, c);
    if (!r.ok) { toast('A panel-projekt nem készíthető el: ' + r.errors.map((e) => e.msg).join(' · '), 'err', 8000); return; }
    if (!('serial' in navigator)) { toast('Ez a böngésző nem támogatja az USB-s soros kapcsolatot (Chrome / Edge kell).', 'err', 8000); return; }
    let wifi = null;
    if (d.conn === 'wifi') {
      const ssid = h('input', { id: 'pn-ssid', maxlength: 32, placeholder: 'a hálózat neve' }), pass = h('input', { id: 'pn-pass', type: 'password', maxlength: 64, placeholder: 'üresen: marad a panelen tárolt' });
      const go = await modal(`Letöltés a panelre – ${d.name}`, h('div', {},
        h('p', {}, 'A panel WiFi-n csatlakozik ugyanarra a hálózatra, mint a PLC. Add meg a hálózatot (a jelszót a panel tárolja, a projektfájlba nem kerül):'),
        h('div', { class: 'devform' }, h('label', {}, 'Hálózat (SSID)'), ssid, h('label', {}, 'Jelszó'), pass),
        h('p', { class: 'hint' }, 'Ha az SSID üres, a panel megtartja a korábbi WiFi-beállítását.')),
      [{ label: 'Mégse', value: false }, { label: 'Letöltés', value: true, cls: 'pri' }], { enter: true });
      if (!go) return;
      if (ssid.value.trim()) wifi = { wifi: true, ssid: ssid.value.trim(), pass: pass.value, host: d.host, keepPass: !pass.value };
    }
    if (!(await confirmSerialBrowser())) return;
    let port;
    try { port = await navigator.serial.requestPort({ filters: USB_FILTERS }); }
    catch (e) { if (e.name !== 'NotFoundError') toast('Port választási hiba: ' + e.message, 'err'); return; }
    if (S.port === port) { toast('Ez a PLC portja – a panelt külön USB-kábellel csatlakoztasd.', 'err', 7000); return; }
    let link;
    try { link = await LINK.openWebSerial(port, () => {}); }
    catch (e) { toast('Nem sikerült megnyitni a portot: ' + e.message, 'err', 8000); return; }
    try {
      let raw = null;
      for (let i = 0; i < 12 && !raw; i++) { try { raw = await link.request(T.CMD.INFO, [], 400); } catch (e) { await new Promise((res) => setTimeout(res, 250)); } }
      if (!raw) throw new Error('A panel nem válaszol – fent van a Táltos HMI-panel firmware?');
      if (raw.length < 184 || String.fromCharCode(raw[180], raw[181], raw[182], raw[183]) !== 'THMI') throw new Error('Ez nem Táltos HMI-panel (talán a PLC-t választottad?).');
      const bytes = new TextEncoder().encode(r.json);
      toast(`Letöltés a panelre: ${d.name}…`);
      await link.uploadFile(1, bytes);
      if (wifi) await link.netSet(T.encodeNetCfg(wifi));
      log('ok', `${d.name}: panel-projekt letöltve (${r.project.tags.length} változó, ${(bytes.length / 1024).toFixed(1).replace('.', ',')} kB, aláírás ${r.project.sig.toString(16).toUpperCase().padStart(8, '0')})${wifi ? ', WiFi: ' + wifi.ssid : ''}. A panel újraindul. Ha a panel más PLC-változót használ, mint eddig, a PLC-t is töltsd le (a PLC a programmal együtt kapja a panel elvárt változótábláját).`);
      toast(`${d.name}: letöltve – a panel újraindul.`, 'ok', 6000);
    } catch (e) {
      toast(`${d.name}: a letöltés nem sikerült – ${e.message}`, 'err', 9000);
      log('err', `${d.name}: a letöltés nem sikerült – ${e.message}`);
    } finally { await link.close(); }
  }
  function busOf(plc) { return Object.assign(T.modbusDefaults(plc.device.profile), plc.device.modbus || {}); }
  // a terepi eszközre vonatkozó fordítási hibák (a PLC-jének fordításából)
  function fieldDevErrors(dev) {
    if (!dev.master) return [];
    const plc = plcById(dev.master);
    if (!plc) return [];
    let c = plc === S.project ? S.compiled : null;
    if (!c) try { c = T.compileProject(plc, T.plcContext(S.sol, plc)); } catch (e) { return []; }
    return c.errors.map((e) => Object.assign({ err: true }, e)).concat(c.warnings).filter((e) => e.device === dev.id);
  }
  async function installTddFile() {
    const inp = h('input', { type: 'file', accept: '.tdd,.json' });
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const r = T.validateTdd(await f.text());
      if (!r.ok) { await modal('Hibás eszközleíró', h('div', {}, h('p', {}, f.name + ':'), h('ul', {}, r.errors.map((x) => h('li', {}, x)))), [{ label: 'Bezárás', value: 1, cls: 'pri' }]); return; }
      await installTdd(r.tdd);
    };
    inp.click();
  }
  async function installTdd(tdd) {
    if (T.BUILTIN_TDD.some((x) => x.id === tdd.id)) { toast(`A(z) „${tdd.id}” azonosító egy beépített leíróé – adj másik azonosítót.`, 'err'); return false; }
    const lib = tddLibrary();
    const i = lib.findIndex((x) => x.id === tdd.id);
    if (i >= 0 && JSON.stringify(lib[i]) !== JSON.stringify(tdd) && !(await confirmBox('Eszközleíró cseréje', `Már van „${tdd.id}” azonosítójú leíró (${lib[i].model}). Lecseréled erre?`, 'Csere'))) return false;
    if (i >= 0) lib[i] = tdd; else lib.push(tdd);
    saveTddLibrary(lib);
    const used = fieldDevs().filter((d) => d.tdd === tdd.id);
    if (used.length) mutate(() => tddToProject(tdd)); else renderAll();
    toast(`Eszközleíró telepítve: ${tdd.model}` + (used.length ? ` – a projekt ${used.length} eszköze is frissült` : ''), 'ok');
    return true;
  }
  function downloadText(name, text) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); a.remove();
  }
  // RS485-lábak: ha a busz alapértelmezett lábai bemenetként foglaltak, felajánlja a felszabadításukat
  async function rs485PinsFree(plc) {
    const m = busOf(plc);
    const want = [m.tx, m.rx].concat(m.de !== null && m.de !== undefined && +m.de >= 0 ? [m.de] : []).map(Number);
    const clash = plc.device.pins.filter((p) => p.kind !== 'AIX' && !T.isMcp(p) && want.indexOf(+p.gpio) >= 0);
    if (!clash.length) return [];
    const ok = await confirmBox('RS485-lábak', `A(z) ${plc.device.name} RS485-portja a GPIO${m.tx} (TX) és GPIO${m.rx} (RX) lábat használja, de ezek most foglaltak: ${clash.map((p) => (p.addr || p.kind) + ' = GPIO' + p.gpio).join(', ')}. Törlöm ezeket a sorokat a lábkiosztásból? (Ha nem, az eszköz be lesz kötve, de a fordító hibát jelez, amíg az RS485-port beállításaiban másik lábat nem választasz.)`, 'Lábak felszabadítása');
    return ok ? clash : [];
  }
  // A címek, a skálázás vagy a név változása után a már meglévő PLC-változók követik az eszközt; újat ez nem vesz fel (0.32.0: a változót
  // a felhasználó adja az I/O-címhez, mint az iparban). was = fieldSnap() a változás előtt.
  function fieldSnap(dev) { return { master: dev.master, gen: new Map(dev.master ? T.fieldDeviceTags(S.sol, dev).map((t) => [t.name, t]) : []), i: dev.iAddr, q: dev.qAddr, st: dev.statusAddr }; }
  function syncFieldTags(dev, plc, was) {
    const tdd = T.findTdd(S.sol, dev.tdd); if (!plc || !tdd) return;
    const base = dev.name.replace(/[^A-Za-z0-9_]/g, '_'), now = new Map(T.fieldDeviceTags(S.sol, dev).map((t) => [t.name, t])), sz = T.tddIoSize(tdd);
    // a már nem skálázott pontok „_Nyers” változója megszűnik (a fő változó visszakapja a nyers címet)
    plc.tags = plc.tags.filter((t) => !(t.name.indexOf(base + '_') === 0 && /_Nyers$/.test(t.name) && !now.has(t.name)));
    const own = was.master === plc.id, at = (x) => T.parseAddress(x || ''), moves = own ? [[was.i, dev.iAddr, sz.iBytes], [was.q, dev.qAddr, sz.qBytes], [was.st, dev.statusAddr, was.st && T.fieldStatusCount(dev, tdd)]].map(([x, y, n]) => [at(x), at(y), n]).filter(([x, y]) => x && y && x.offset !== y.offset) : [];
    for (const t of plc.tags) {
      const g = now.get(t.name), o = was.gen.get(t.name);
      if (g) { if (!o || o.comment === t.comment || !t.comment) t.comment = g.comment; t.addr = g.addr; t.type = g.type; continue; }
      const x = at(t.addr); if (!x) continue;
      const m = moves.find(([f, , n]) => f.area === x.area && x.offset >= f.offset && x.offset < f.offset + n);
      if (m) { const n = m[1].offset + x.offset - m[0].offset; t.addr = x.width === 0 ? `%${x.text[1]}${n}.${x.bit}` : x.text.replace(/\d+$/, String(n)); }
    }
  }
  // egy eszköz módosítása visszavonható lépésként, a változói követik
  function changeField(dev, fn, opts) { mutate(() => { const w = fieldSnap(dev); fn(); if (dev.master) syncFieldTags(dev, plcById(dev.master), w); }, opts); }
  // Automatikus címzés (0.5.5, TIA-szerűen): a Studio által kiosztott rendszercímek (rendszer-/órajel-bájt, terepi eszközök
  // I/Q/állapot-címei és skálázott értékei) ütközéskor vagy hiányukban magától az első szabad helyre kerülnek, a PLC-változóik
  // követik őket – gombnyomás nélkül (a recompile előtt fut, a visszavonás a módosítással együtt viszi)
  const AUTO_KIND = { sys: 'Rendszermemória', clk: 'Órajel-memória', io: 'I/O-címek', scale: 'skálázott értékek' };
  function autoAddrsAll() {
    let n = 0;
    for (const p of plcs()) { const was = new Map(fieldDevs().filter((d) => d.master === p.id).map((d) => [d.id, fieldSnap(d)])); for (const ch of T.autoAddrs(S.sol, p)) {
      if (ch.link) addLinkTags(ch.dev, p);
      else if (ch.dev && ch.dev.type === 'hmipanel') addPanelTags(ch.dev, p);
      else if (ch.dev) syncFieldTags(ch.dev, p, was.get(ch.dev.id));
      n++;
      log('info', `${p.device.name}${ch.dev ? ' / ' + (ch.dev.device ? ch.dev.device.name : ch.dev.name) : ''}: ${AUTO_KIND[ch.kind]} ${ch.from ? ch.from + ' → ' : ''}${ch.to || 'nincs szabad hely'}${ch.from ? ' (ütközés miatt automatikusan áthelyezve)' : ' (automatikusan kiosztva)'}.`);
    } }
    return n;
  }
  // conn: 'rtu' (a PLC RS485-busza) vagy 'eth' (Modbus TCP, a PLC alhálózatában, saját IP-címmel); alap: ami az eszköznek és a PLC-nek is megvan
  async function connectField(dev, plc, conn) {
    const tdd = T.findTdd(S.sol, dev.tdd), tcp = !!(tdd && tdd.iface.tcp);
    if (!plc) return;
    conn = conn || (tcp && plcMedium(plc) === 'eth' ? 'eth' : 'rtu');
    if (dev.master === plc.id && dev.conn === conn) return;
    if (conn === 'eth' && !tcp) { toast(`A(z) ${dev.name} eszköznek csak RS485-portja van.`, 'info', 5000); renderEditor(); return; }
    if (conn === 'rtu' && !(await ensureCommCpu(plc.device))) { renderEditor(); return; }
    const free = conn === 'rtu' ? await rs485PinsFree(plc) : [];
    mutate(() => {
      if (free.length) plc.device.pins = plc.device.pins.filter((p) => free.indexOf(p) < 0);
      const same = dev.master === plc.id, was = fieldSnap(dev), old = [...was.gen.keys()].filter((x) => same && plc.tags.some((t) => t.name === x));
      dev.master = plc.id; dev.conn = conn;
      if (tdd) tddToProject(tdd);
      if (conn === 'eth') {
        const n = plc.device.netIf = T.netIfOf(plc.device);
        if (!n.subnet || !T.subnetById(S.sol, n.subnet)) n.subnet = T.addSubnet(S.sol).id;
        const used = (ip) => S.sol.devices.some((x) => x !== dev && (x.type === 'plc' ? T.plcIpOf(x.device) : T.usesIp(x) && x.ip) === ip);
        const good = (ip) => T.IPV4_RE.test(ip || '') && !used(ip) && !T.ipReach(plc.device, ip);
        if (!good(dev.ip)) dev.ip = good(tdd.iface.ip) ? tdd.iface.ip : T.freePlcIp(S.sol, dev, n.subnet);
      } else if (!plc.device.modbus) plc.device.modbus = T.modbusDefaults(plc.device.profile);
      // csak a hálózat változott: az adatcímek maradnak, az állapotbájtok száma viszont más
      if (same) {
        dev.statusAddr = ''; T.autoAddrs(S.sol, plc);
        const now = T.fieldDeviceTags(S.sol, dev), names = new Set(now.map((t) => t.name)), st = /_Allapot(_\d+)?$/;
        const had = old.some((x) => st.test(x)); plc.tags = plc.tags.filter((t) => old.indexOf(t.name) < 0 || names.has(t.name));
        if (had) for (const t of now) if (st.test(t.name) && !plc.tags.some((x) => x.name === t.name)) plc.tags.push(t);
      } else T.assignFieldAddrs(S.sol, plc, dev);
      syncFieldTags(dev, plc, was);
      S.netSel = { kind: 'dev', id: dev.id };
      S.netMsg = `${dev.name} → ${plc.device.name} (${conn === 'eth' ? 'Ethernet, ' + dev.ip : 'RS485'}): ${dev.iAddr || ''}${dev.qAddr ? ', ' + dev.qAddr : ''}${dev.statusAddr ? ', állapot ' + dev.statusAddr : ''}. A csatornáinak lent, a tulajdonságoknál adhatsz nevet.`;
    });
    if (free.length) toast(`Felszabadítva: ${free.map((p) => p.addr || p.kind).join(', ')}`, 'ok', 5000);
  }
  function disconnectField(dev) { mutate(() => { dev.master = null; S.netSel = { kind: 'dev', id: dev.id }; }); }
  // egy I/O-cím PLC-változója: név megadása = felvétel vagy átnevezés (a program követi), üres név = a változó törlése
  const tagAt = (plc, addr) => { const a = (T.parseAddress(addr) || {}).text; return a ? plc.tags.find((t) => (T.parseAddress(t.addr) || {}).text === a) : null; };
  function setIoTag(plc, addr, type, name) {
    name = name.trim(); const t = tagAt(plc, addr); if ((t ? t.name : '') === name) return true;
    if (/["\n\t]/.test(name)) { toast('A változó nevében nem lehet idézőjel.', 'err'); return false; }
    if (name && plc.tags.some((x) => x !== t && x.name.toLowerCase() === name.toLowerCase())) { toast(`Már van „${name}” nevű PLC-változó.`, 'err'); return false; }
    if (!name) plc.tags = plc.tags.filter((x) => x !== t);
    else if (t) { const from = '"' + t.name + '"', to = '"' + name + '"'; replaceOperands((x) => (x === from ? to : x), null, plc); t.name = name; }
    else plc.tags.push({ name, type, addr: (T.parseAddress(addr) || { text: addr }).text, comment: '' });
    return true;
  }
  // PLC-változók a terepi eszköz adatpontjaihoz (a meglévőt – azonos név – frissíti, foglalt címre nem tesz újat)
  function addFieldTags(dev, plc) {
    let n = 0;
    for (const t of T.fieldDeviceTags(S.sol, dev)) {
      const same = plc.tags.find((x) => x.name === t.name);
      if (same) { same.addr = t.addr; same.type = t.type; same.comment = t.comment; continue; }
      if (plc.tags.some((x) => (T.parseAddress(x.addr) || {}).text === (T.parseAddress(t.addr) || {}).text)) continue;
      plc.tags.push(t); n++;
    }
    return n;
  }
  function newFieldDevice(tdd, pos) {
    const dev = T.createFieldDevice(S.sol, tdd);
    dev.pos = pos || null;
    mutate(() => { tddToProject(tdd); S.sol.devices.push(dev); S.netSel = { kind: 'dev', id: dev.id }; S.netMsg = `${dev.name} felvéve – húzd ${tdd.iface.tcp ? 'az ETH-portját egy PLC ETH-portjára vagy egy switchre, vagy az RS485-portját (●) egy PLC RS485-portjára' : 'a portját (●) egy PLC RS485-portjára'}, vagy válaszd ki lent a hálózatot.`; });
    return dev;
  }
  async function deleteField(dev) {
    const plc = dev.master ? plcById(dev.master) : null;
    const tags = plc ? T.fieldDeviceTags(S.sol, dev).filter((t) => plc.tags.some((x) => x.name === t.name && x.addr === t.addr)) : [];
    if (!(await confirmBox('Eszköz törlése', `Törlöd a(z) ${dev.name} eszközt?` + (tags.length ? ` A hozzá felvett ${tags.length} PLC-változó (${tags.map((t) => t.name).join(', ')}) is törlődik.` : ''), 'Törlés'))) return;
    mutate(() => {
      S.sol.devices = S.sol.devices.filter((d) => d !== dev);
      if (plc) plc.tags = plc.tags.filter((x) => !tags.some((t) => t.name === x.name));
      S.netSel = null;
    });
  }
  // a PLC RS485-hálózatán (Modbus RTU) lévő eszközök: terepi eszközök és RS485-ös HMI-panelek
  const busMembers = (plcId) => fieldDevs().concat(panelDevs()).filter((d) => d.master === plcId && d.conn === 'rtu')
    .concat(T.linkSlavesOf(S.sol, plcId).filter((x) => x.device.mbLink.conn === 'rtu').map((x) => ({ name: x.device.name, plc: x })));
  // hálózat törlése: minden eszköz leválik a buszról (az eszközök a vásznon, a PLC-változóik a PLC-ben maradnak)
  async function deleteBus(plcId) {
    const p = plcById(plcId), list = busMembers(plcId);
    if (!p || !list.length) return;
    if (!(await confirmBox('Hálózat törlése', `Törlöd a(z) ${p.device.name} Modbus RTU hálózatát? Leválik róla: ${list.map((d) => d.name).join(', ')}. Az eszközök a vásznon maradnak (később újra beköthetők), a PLC-változóik is megmaradnak.`, 'Hálózat törlése'))) return;
    mutate(() => { for (const d of list) { if (d.plc) d.plc.device.mbLink.master = null; else d.master = null; } S.netSel = null; S.netMsg = `${p.device.name}: a Modbus RTU hálózat törölve (${list.length} eszköz levéve).`; });
  }
  // alhálózat törlése: a tagok „nincs hálózatba kötve” állapotba kerülnek (az IP-címük megmarad)
  async function deleteSubnet(id) {
    const sn = T.subnetById(S.sol, id); if (!sn) return;
    const list = T.subnetMembers(S.sol, id);
    if (list.length && !(await confirmBox('Alhálózat törlése', `Törlöd a(z) ${sn.name} alhálózatot? Leválik róla: ${list.map((p) => p.device.name).join(', ')}. Az IP-címük megmarad.`, 'Alhálózat törlése'))) return;
    mutate(() => { for (const p of list) p.device.netIf.subnet = ''; for (const d of T.switchesOf(S.sol, id)) d.subnet = ''; S.sol.subnets = S.sol.subnets.filter((x) => x.id !== id); S.netSel = null; });
  }
  function netDelete() {
    const s = S.netSel; if (!s) return;
    if (s.kind === 'bus') { deleteBus(s.id); return; }
    if (s.kind === 'subnet') { deleteSubnet(s.id); return; }
    if (s.kind === 'link') { const p = plcById(s.id); if (p) disconnectLink(p); return; }
    if (s.kind === 'pgc') { deletePgConn(pgConnOfSel(s)); return; }
    if (s.kind === 'plc') { const p = plcById(s.id); if (p) deleteDevice(p, 'plc'); return; }
    if (s.kind === 'sw') { const d = switchById(s.id); if (d) deleteSwitch(d); return; }
    if (s.kind === 'pnl' || s.kind === 'pwire') { const d = panelById(s.id); if (d) { if (s.kind === 'pwire') disconnectPanel(d); else deletePanel(d); } return; }
    const dev = s.kind === 'dev' || s.kind === 'wire' ? fieldById(s.id) : null;
    if (s.kind === 'wire' && dev) disconnectField(dev);
    else if (s.kind === 'dev' && dev) deleteField(dev);
  }

  // ---------- PLC–PLC kapcsolat (Studio 0.6.0): TáltosBus (RS485, Modbus RTU) / TáltosNet (WiFi, Modbus TCP) ----------
  // A slave PLC Modbus-szervere kínálja az átadási területeit; a master ciklikusan olvassa (→ %IW) és írja (← %QW), mint egy
  // PROFIBUS DP-slave-et / PROFINET I-eszközt. A kapcsolat a slave-en tárolódik (device.mbLink).
  const linkSlaves = (masterId) => T.linkSlavesOf(S.sol, masterId);
  function addLinkTags(slave, master) {
    let n = 0;
    for (const t of T.linkTags(S.sol, slave)) {
      const same = master.tags.find((x) => x.name === t.name);
      if (same) { same.addr = t.addr; same.type = t.type; same.comment = t.comment; continue; }
      if (master.tags.some((x) => (T.parseAddress(x.addr) || {}).text === (T.parseAddress(t.addr) || {}).text)) continue;
      master.tags.push(t); n++;
    }
    return n;
  }
  // a slave területeinek változása után: a master címei (ha nem férnek el) és PLC-változói követik
  function syncLink(slave) {
    const L = slave.device.mbLink, master = L && L.master ? plcById(L.master) : null;
    if (!master) return;
    if (L.autoAddr && !T.linkIoFree(S.sol, master, slave)) T.assignLinkAddrs(S.sol, master, slave);   // kézi címnél a hiányzót az autoAddrs tölti ki
    addLinkTags(slave, master);
  }
  // szabad M-szavak a slave alapterületeihez (a PLC-változók és a program címei mellé)
  function freeMWords(plc, n) {
    const used = T.programMBytes(plc);
    for (const t of plc.tags) { const a = T.parseAddress(t.addr || ''); if (a && a.area === T.AREA.M) for (let b = a.offset; b < a.offset + (a.width || 1); b++) used.add(b); }
    for (let o = 100; o + n * 2 <= 1000; o += 2) { let ok = true; for (let b = o; b < o + n * 2; b++) if (used.has(b)) { ok = false; break; } if (ok) return o; }
    return 100;
  }
  async function connectLink(slave, master, conn) {
    if (!slave || !master || slave === master) return;
    const L0 = T.mbLinkOf(slave.device);
    if (L0.master === master.id && L0.conn === conn) return;
    if (conn === 'rtu') {
      if (T.mbServerOf(master.device).rtu) { toast(`${master.device.name} RS485-portja eszköz (slave) módban van – egy port nem lehet egyszerre master és slave. A TáltosNet-et (WiFi) használd, vagy kapcsold ki a TáltosBus-eszköz módját.`, 'err', 7000); return; }
      if (linkSlaves(slave.id).some((x) => T.mbLinkOf(x.device).conn === 'rtu') || fieldDevs().some((d) => d.master === slave.id) || panelDevs().some((d) => d.master === slave.id && d.conn === 'rtu')) {
        toast(`${slave.device.name} RS485-portján már ő a master (eszközök vannak rajta) – így nem lehet egyben slave is. Köss inkább WiFi-n (TáltosNet).`, 'err', 7000); return;
      }
      if (!(await ensureCommCpu(master.device)) || !(await ensureCommCpu(slave.device))) { renderEditor(); return; }
    }
    const freeM = conn === 'rtu' ? await rs485PinsFree(master) : [];
    const freeS = conn === 'rtu' ? await rs485PinsFree(slave) : [];
    mutate(() => {
      if (freeM.length) master.device.pins = master.device.pins.filter((p) => freeM.indexOf(p) < 0);
      if (freeS.length) slave.device.pins = slave.device.pins.filter((p) => freeS.indexOf(p) < 0);
      if (conn === 'rtu' && !master.device.modbus) master.device.modbus = T.modbusDefaults(master.device.profile);
      if (conn === 'rtu' && !slave.device.modbus) slave.device.modbus = T.modbusDefaults(slave.device.profile);
      const srv = slave.device.mbServer = T.mbServerOf(slave.device);
      if (conn === 'rtu') { srv.rtu = true; if (slave.device.modbus) slave.device.modbus.enabled = false; } else srv.tcp = true;
      if (!srv.areas.length) {
        const o = freeMWords(slave, 4);
        srv.areas.push({ name: 'Kiad', dir: 'out', words: 2, addr: '%MW' + o, comment: 'a masternek' }, { name: 'Fogad', dir: 'in', words: 2, addr: '%MW' + (o + 4), comment: 'a mastertől' });
      }
      slave.device.mbLink = Object.assign(T.mbLinkOf(slave.device), { master: master.id, conn, periodMs: L0.periodMs || (conn === 'rtu' ? 100 : 200) });
      if (conn === 'wifi') linkSubnet(master, slave);
      T.assignLinkAddrs(S.sol, master, slave);
      const n = addLinkTags(slave, master);
      const L = slave.device.mbLink;
      S.netSel = { kind: 'link', id: slave.id };
      S.netMsg = `${slave.device.name} → ${master.device.name} (${T.COMM_KINDS[conn]}): ${[L.iAddr, L.qAddr, L.statusAddr && 'állapot ' + L.statusAddr].filter(Boolean).join(', ')}` + (n ? ` – ${n} PLC-változó felvéve a masterben` : '') + '. Az átadási területeket a slave Eszközkonfigurációjában (Ipari kommunikáció) állíthatod.';
    });
    const fr = freeM.concat(freeS);
    if (fr.length) toast(`Felszabadítva: ${fr.map((p) => p.addr || p.kind).join(', ')}`, 'ok', 5000);
  }
  // TáltosNet-kapcsolat: a két PLC közös alhálózatba kerül (ha egyik sincs, új alhálózat jön létre) – a mutate-en belül
  function linkSubnet(a, b) {
    const sol = S.sol, na = a.device.netIf = T.netIfOf(a.device), nb = b.device.netIf = T.netIfOf(b.device);
    if (na.subnet && na.subnet === nb.subnet) return;
    const sid = na.subnet || nb.subnet || T.addSubnet(sol).id;
    for (const p of [a, b]) {
      const n = p.device.netIf;
      if (n.subnet === sid) continue;
      n.subnet = sid;
      if (n.ipMode !== 'project') continue;
      const ref = T.subnetMembers(sol, sid).find((x) => x !== p && T.plcIpOf(x.device));
      const clash = T.subnetMembers(sol, sid).some((x) => x !== p && T.plcIpOf(x.device) === n.ip);
      if (clash || (ref && !T.sameSubnet(n.ip, T.plcIpOf(ref.device), T.netIfOf(ref.device).mask))) { const nip = T.freePlcIp(sol, p, sid); if (nip) { n.ip = nip; if (ref) n.mask = T.netIfOf(ref.device).mask; } }
    }
  }
  function disconnectLink(slave) { mutate(() => { slave.device.mbLink = Object.assign(T.mbLinkOf(slave.device), { master: null }); S.netSel = { kind: 'plc', id: slave.id }; }); }
  function linkProps(box, slave) {
    const L = T.mbLinkOf(slave.device), master = L.master ? plcById(L.master) : null;
    if (!master) { box.append(h('p', { class: 'hint' }, 'A kapcsolat már nem él.')); return; }
    const req = T.linkRequests(slave), srv = T.mbServerOf(slave.device);
    const set = (f, v) => mutate(() => { slave.device.mbLink = Object.assign(T.mbLinkOf(slave.device), { [f]: v }); syncLink(slave); });
    const ia = T.parseAddress(L.iAddr || ''), qa = T.parseAddress(L.qAddr || '');
    const errs = S.compiled && S.project === master ? S.compiled.errors.concat(S.compiled.warnings).filter((e) => e.device === slave.id) : [];
    const addrTxt = (v) => (v ? (T.parseAddress(v) || { text: v }).text : '');
    const addrIn = (f, ph) => h('input', { 'data-lkp': f, value: L[f] || '', placeholder: ph, title: L.autoAddr ? 'Automatikus címkiosztás: ütközéskor a Studio áthelyezi.' : 'Kézi cím: a Studio nem mozdítja el (ütközést a fordító jelzi).', onchange: (e) => set(f, addrTxt(e.target.value.trim())) });
    box.append(h('h4', {}, `Kapcsolat: ${master.device.name} (master) → ${slave.device.name} (slave) · ${T.COMM_KINDS[L.conn]}`),
      h('div', { class: 'nv-pcols' },
        h('div', {},
          h('div', { class: 'devform' },
            h('label', {}, 'Út'), h('select', { 'data-lkp': 'conn', onchange: (e) => connectLink(slave, master, e.target.value) }, Object.entries(T.COMM_KINDS).map(([v, t]) => h('option', { value: v, selected: L.conn === v }, t))),
            h('label', {}, 'Slave címe'), h('span', { 'data-lkaddr': 'ip' }, L.conn === 'rtu' ? `slave-cím ${srv.unit} (a slave Eszközkonfigurációjában)` : T.plcIpOf(slave.device) ? `${T.plcIpOf(slave.device)} (a slave TáltosNet-interfészéből)` : `nincs IP a projektben – ${slave.device.host || T.hostNameFor(slave.device.name)}.local` + (L.ip ? ' / ' + L.ip : '')),
            L.conn === 'wifi' && !T.plcIpOf(slave.device) ? h('label', { title: 'Régi projekt: ha a slave IP-címe nincs a projektben, itt megadhatod. Javasolt inkább a slave TáltosNet-interfészén beállítani (IP-cím a projektben).' }, 'IP-cím (ha nincs a projektben)') : null,
            L.conn === 'wifi' && !T.plcIpOf(slave.device) ? h('input', { 'data-lkp': 'ip', value: L.ip || '', placeholder: '192.168.0.2', onchange: (e) => set('ip', e.target.value.trim()) }) : null,
            h('label', { title: 'Ilyen időközönként kérdezi le a master a slave-et (egy kör = az összes terület olvasása és írása).' }, 'Frissítési idő (ms)'),
            h('input', { 'data-lkp': 'periodMs', type: 'number', min: 20, max: 60000, step: 10, value: L.periodMs, onchange: (e) => set('periodMs', Math.max(20, Math.min(60000, Math.round(+e.target.value) || 200))) }),
            h('label', { title: 'Ha ennyi ideig egyszer sem sikerül az adatcsere, az állapotbájt hibát jelez (a frissítési idő háromszorosa, legalább 1 s).' }, 'Felügyeleti idő'), h('span', {}, T.commWdMs(L.periodMs) + ' ms'),
            req.iBytes ? h('label', {}, `Bemeneti kezdőcím (${req.iBytes} bájt)`) : null, req.iBytes ? addrIn('iAddr', '%IW20') : null,
            req.qBytes ? h('label', {}, `Kimeneti kezdőcím (${req.qBytes} bájt)`) : null, req.qBytes ? addrIn('qAddr', '%QW10') : null,
            h('label', { title: 'Alapból te adod meg a kezdőcímeket. Bejelölve a Studio osztja ki őket, és ütközéskor áthelyezi (a PLC-változók követik).' }, 'Címzés'),
            h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-lkp': 'autoAddr', checked: !!L.autoAddr, onchange: (e) => set('autoAddr', e.target.checked) }), ' Automatikus címkiosztás'),
            h('label', {}, 'Állapotbájt'), h('span', { 'data-lkaddr': 'st' }, L.statusAddr || '—', L.statusFix ? ' (fix)' : ' (automatikus)'),
            advBox('lk-' + slave.id, 'Haladó: rendszercímek',
              h('div', { class: 'devform' }, fixAddrRow({ k: 'data-lkp', v: 'statusAddr' }, 'Állapotbájt', '0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat', L.statusAddr, '%IB40', L.statusFix,
                (v) => set('statusFix', v), (v) => set('statusAddr', addrTxt(v)))))),
          h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' } },
            h('button', { class: 'btn', onclick: () => { activatePlc(slave.id, true); openTab('device'); } }, 'Átadási területek (a slave-en)…'),
            h('button', { class: 'btn', id: 'nv-link-del', onclick: () => disconnectLink(slave) }, 'Kapcsolat bontása'))),
        h('div', {},
          h('table', { class: 'grid', id: 'nv-link-areas' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Terület'), h('th', {}, 'Irány'), h('th', {}, 'Slave'), h('th', {}, 'Regiszter'), h('th', {}, 'Master'), h('th', {}, 'Érték'))),
            h('tbody', {}, req.areas.map((a) => {
              const b = a.area === 'I' ? ia : qa, w = a.words;
              const mAddr = b ? `%${a.area}${w === 2 ? 'D' : 'W'}${b.offset + a.off}` : '—';
              return h('tr', {}, h('td', {}, a.name), h('td', {}, a.dir === 'out' ? 'slave → master' : 'master → slave'), h('td', {}, a.addr || '—'), h('td', { class: 'num' }, w > 1 ? `${a.reg}…${a.reg + w - 1}` : String(a.reg)), h('td', {}, mAddr),
                h('td', { class: 'num' }, b && w <= 2 ? h('span', { 'data-fdv': `${mAddr}|${w === 2 ? 'DWord' : 'Word'}|1||0` }, '—') : ''));
            }))),
          h('p', { class: 'hint' }, `Kérések körönként: ${req.reqs.map((r) => (r.write ? 'FC16 írás ' : 'FC03 olvasás ') + r.reg + (r.qty > 1 ? '…' + (r.reg + r.qty - 1) : '')).join(', ') || 'nincs (a slave-nek nincs átadási területe)'}. A master a CPU STOP állapotában csak olvas.`),
          errs.length ? h('div', {}, errs.map((e) => h('p', { class: 'cat-warn' }, e.msg))) : null)));
  }
  // ---- Eszközök és hálózatok: portok (Studio 0.10.1 – a felhasználó kérésére, 2026-12-18) ----
  // A PLC-nek külön vezetékes Ethernet- (ETH) és WiFi-portja van; a TáltosNet-interfész (IP-cím) egyszerre az egyiken
  // él (`netIf.medium`). Vezetékes Ethernet: `T.hasEth` (a szimulált PLC, vagy nyers lapon W5500-as bővítő; a
  // firmware az S3-on és a WROOM-on kezeli, a C6-ra és a C3-ra nem vehető fel). A rajzon a WiFi szaggatott, az Ethernet folytonos vonal.
  const IC_WIFI = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 6.2a8.5 8.5 0 0 1 12 0M4.3 8.8a5.2 5.2 0 0 1 7.4 0M6.5 11.3a2.1 2.1 0 0 1 3 0"/><circle cx="8" cy="13.3" r=".9" fill="currentColor" stroke="none"/></svg>';
  const plcHasEth = (dev) => T.hasEth(dev);
  const plcMedium = (p) => (plcHasEth(p.device) && T.netIfOf(p.device).medium === 'eth' ? 'eth' : 'wifi');
  const plcTcpPort = (p) => (plcMedium(p) === 'eth' ? 'plceth:' : 'plcnet:') + p.id;
  function plcPorts(p, pnls, lk, nDev) {
    const med = plcMedium(p), eth = plcHasEth(p.device);
    const tcpUsed = !!T.netIfOf(p.device).subnet || pnls.concat(fieldDevs()).some((d) => d.master === p.id && d.conn !== 'rtu') || lk.some((x) => x.conn === 'wifi');
    return [
      eth ? h('span', { class: 'nv-port eth' + (tcpUsed && med === 'eth' ? ' used' : ''), 'data-port': 'plceth:' + p.id, title: 'Ethernet (TáltosNet, Modbus TCP) – húzd egy másik PLC, HMI-panel vagy terepi eszköz ETH-portjára, egy switchre, vagy egy alhálózat zöld vonalára' }, h('i'), 'ETH')
        : h('span', { class: 'nv-port eth none', 'data-port': 'plceth:' + p.id, title: 'Vezetékes Ethernet: ennek a PLC-nek nincs. ' + (T.isRaw(p.device) && T.extOffered('eth', p.device) ? 'Az Eszközkonfiguráció „Bővítők” részében vehetsz fel Ethernet-modult.' : 'Használd a WiFi-portot.') }, h('i'), 'ETH –'),
      h('span', { class: 'nv-port wifi' + (tcpUsed && med === 'wifi' ? ' used' : ''), 'data-port': 'plcnet:' + p.id, title: 'WiFi (TáltosNet, Modbus TCP) – webes HMI; húzd egy másik PLC vagy egy HMI-panel hálózati portjára (innen húzva ez a PLC lesz a master), vagy egy alhálózat zöld vonalára' }, h('i', { html: IC_WIFI }), 'WiFi'),
      T.hasRs485(p.device) ? h('span', { class: 'nv-port rs' + (nDev || lk.some((x) => x.conn === 'rtu') ? ' used' : ''), 'data-port': 'plc:' + p.id, title: (T.mbServerOf(p.device).rtu ? 'RS485 (TáltosBus-eszköz: Modbus RTU slave)' : 'RS485 (TáltosBus, Modbus RTU master)') + ' – húzd ide egy eszköz portját; egy másik PLC RS485-portjára húzva ez a PLC lesz a master' }, h('i'), 'RS485')
        : h('span', { class: 'nv-port none', 'data-port': 'plc:' + p.id, title: 'Ennek a CPU-nak nincs RS485-portja – ha ide kötsz egy eszközt, felajánlja a „C” (ipari kommunikációs) változatot.' }, 'RS485 –')];
  }
  // ---- elrendezés (Studio 0.10.1): PLC-k felül, alattuk a hozzájuk kötött eszközök, köztük a hálózatok sávjai ----
  const NV_W = 200, NV_H = 130;
  const lowerDevs = () => fieldDevs().concat(panelDevs(), switchDevs());
  function nvRects() {
    return plcs().filter((p) => p.device.netPos).map((p) => p.device.netPos).concat(lowerDevs().filter((d) => d.pos).map((d) => d.pos));
  }
  // az alsó (eszköz-) sor magassága: a már elhelyezett, PLC-k alatti eszközök sora, különben a PLC-sor alatt a sávoknak hellyel
  function nvRowY() {
    const top = plcs().filter((p) => p.device.netPos).map((p) => p.device.netPos.y);
    const ys = lowerDevs().filter((d) => d.pos && d.pos.y > Math.max(30, ...top) + 100).map((d) => d.pos.y);
    return ys.length ? Math.min(...ys) : Math.max(30, ...top) + 280;
  }
  function nvFreeSpot(x, y, step) {
    const rs = nvRects(), hit = (px) => rs.some((r) => px < r.x + NV_W && r.x < px + NV_W && y < r.y + NV_H && r.y < y + NV_H);
    let px = Math.max(0, Math.round(x / 10) * 10);
    for (let k = 0; k < 200 && hit(px); k++) px += step;
    return { x: px, y };
  }
  function arrangeNet() {
    const canvas = $('#nv-canvas'); if (!canvas) return;
    const size = (sel) => { const el = canvas.querySelector(sel); return el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: NV_W, h: NV_H }; };
    const cr = canvas.getBoundingClientRect();
    const pt = (el, side) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - cr.left, y: (side === 'top' ? r.top : r.bottom) - cr.top }; };
    const nNets = netNetworks(canvas, pt).length;
    const M = 30, GAP = 24;
    // a slave PLC-k a masterük után (TIA: a vezérlő mellett az eszközei)
    const all = plcs(), order = [], seen = new Set();
    const visit = (p) => { if (seen.has(p.id)) return; seen.add(p.id); order.push(p); T.linkSlavesOf(S.sol, p.id).forEach(visit); };
    all.filter((p) => !(p.device.mbLink && p.device.mbLink.master && plcById(p.device.mbLink.master))).forEach(visit);
    all.forEach(visit);
    const topH = Math.max(NV_H, ...order.map((p) => size(`[data-plc="${p.id}"]`).h));
    const rowY = Math.round((M + topH + 40 + nNets * NV_LANE + 30) / 10) * 10;
    const posP = new Map(), posD = new Map();
    let x = M;
    for (const p of order) {
      const sid = T.netIfOf(p.device).subnet;
      const kids = switchDevs().filter((d) => d.subnet && d.subnet === sid && !posD.has(d)).map((d) => ({ d, w: size(`[data-sw="${d.id}"]`).w })).concat(fieldDevs().filter((d) => d.master === p.id).map((d) => ({ d, w: size(`[data-fd="${d.id}"]`).w })))
        .concat(panelDevs().filter((d) => d.master === p.id).map((d) => ({ d, w: size(`[data-pn="${d.id}"]`).w })));
      posP.set(p, { x, y: M });
      let kx = x;
      for (const k of kids) { posD.set(k.d, { x: kx, y: rowY }); kx += k.w + GAP; }
      x = Math.max(x + size(`[data-plc="${p.id}"]`).w + GAP + 30, kx + 30);
    }
    for (const d of lowerDevs()) if (!posD.has(d)) { posD.set(d, { x, y: rowY }); x += NV_W + GAP; }
    const r10 = (q) => ({ x: Math.round(q.x / 10) * 10, y: Math.round(q.y / 10) * 10 });
    mutate(() => {
      for (const [p, q] of posP) p.device.netPos = r10(q);
      for (const [d, q] of posD) d.pos = r10(q);
      S.netMsg = 'Elrendezve: a PLC-k felül, alattuk a hozzájuk kötött eszközök. (Visszavonás: Ctrl+Z)';
    });
  }
  function renderNetView(ed) {
    const sol = S.sol;
    const ps = plcs(), fds = fieldDevs();
    const pnls = panelDevs(), sws = switchDevs();
    if (S.netSel && (S.netSel.kind === 'dev' || S.netSel.kind === 'wire') && !fieldById(S.netSel.id)) S.netSel = null;
    if (S.netSel && (S.netSel.kind === 'pnl' || S.netSel.kind === 'pwire') && !panelById(S.netSel.id)) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'sw' && !switchById(S.netSel.id)) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'bus' && !busMembers(S.netSel.id).length) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'plc' && !plcById(S.netSel.id)) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'subnet' && !T.subnetById(sol, S.netSel.id)) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'pgc' && !pgConnOfSel(S.netSel)) S.netSel = null;
    if (S.netSel && S.netSel.kind === 'link' && !(plcById(S.netSel.id) && T.mbLinkOf(plcById(S.netSel.id).device).master)) S.netSel = null;
    const sel = S.netSel;
    // alapelhelyezés: PLC-k felül, terepi eszközök alul
    ps.forEach((p) => { if (!p.device.netPos) p.device.netPos = nvFreeSpot(30, 30, 260); });
    // a bekötött, még el nem helyezett eszköz a mastere alá, az alsó sor első szabad helyére kerül
    const rowY = nvRowY();
    fds.concat(pnls, sws).forEach((d) => { if (!d.pos) { const m = d.master ? plcById(d.master) : d.subnet ? T.subnetMembers(sol, d.subnet)[0] : null; d.pos = nvFreeSpot(m && m.device.netPos ? m.device.netPos.x : 30, rowY, 220); } });
    const canvas = h('div', { class: 'nv-canvas', id: 'nv-canvas' });
    const wires = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    wires.setAttribute('class', 'nv-wires');
    canvas.append(wires);
    const st = (p) => { const sim = S.sims[p.id]; return sim && sim.vm ? sim.state : null; };
    for (const p of ps) {
      const cat = T.catalogOf(p.device);
      const nDev = fds.filter((d) => d.master === p.id && d.conn !== 'eth').length;
      // PLC–PLC kapcsolatok, amelyekben ez a PLC részt vesz (masterként vagy slave-ként)
      const lk = ps.filter((x) => x.device.mbLink && x.device.mbLink.master && (x.device.mbLink.master === p.id || x === p)).map((x) => x.device.mbLink);
      const myL = p.device.mbLink && p.device.mbLink.master ? plcById(p.device.mbLink.master) : null;
      const s = st(p);
      const card = h('div', { class: 'nv-dev nv-abs nv-plc' + (sel && sel.kind === 'plc' && sel.id === p.id ? ' sel' : '') + (p === S.project ? ' on' : ''), 'data-plc': p.id, style: { left: p.device.netPos.x + 'px', top: p.device.netPos.y + 'px' } },
        h('div', { class: 'nv-ic', html: IC.plc }),
        h('div', { class: 'nv-n' }, p.device.name),
        h('div', { class: 'nv-t' }, cat ? cat.name : p.device.profile),
        h('div', { class: 'nv-a', 'data-plcip': p.id, title: 'TáltosNet-interfész: IP-cím és eszköznév' }, (T.plcIpOf(p.device) || 'IP az eszközön') + ' · ' + p.device.host),
        s ? h('div', { class: 'nv-st' }, h('span', { class: 'dotled ' + ({ RUN: 'run', STOP: 'stop', HIBA: 'err' }[s] || '') }), 'Szimulátor: ' + s) : null,
        p.hmi ? h('div', { class: 'nv-t', title: 'Webes HMI fut rajta' }, '🖥 ' + p.hmi.name) : null,
        myL ? h('div', { class: 'nv-t nv-lk', 'data-lksel': p.id, title: 'Ez a PLC eszközként (slave) egy másik PLC-hez kötve – kattints a kapcsolat tulajdonságaiért' }, '⇄ slave · ' + myL.device.name, h('span', { class: 'fd-st', 'data-lkst': p.id })) : null,
        h('div', { class: 'nv-ports' }, ...plcPorts(p, pnls, lk, nDev)));
      canvas.append(card);
    }
    for (const d of fds) {
      const tdd = T.findTdd(sol, d.tdd);
      const master = d.master ? plcById(d.master) : null, eth = d.conn === 'eth';
      const card = h('div', { class: 'nv-dev nv-abs nv-fd' + (sel && sel.kind === 'dev' && sel.id === d.id ? ' sel' : '') + (master ? '' : ' free'), 'data-fd': d.id, style: { left: d.pos.x + 'px', top: d.pos.y + 'px' } },
        h('div', { class: 'nv-ports top' }, h('span', { class: 'nv-port rs' + (master && !eth ? ' used' : ''), 'data-port': 'dev:' + d.id, title: master && !eth ? 'RS485 – bekötve: ' + master.device.name : 'RS485 – húzd egy PLC RS485-portjára' }, h('i'), 'RS485'),
          tdd && tdd.iface.tcp || eth ? h('span', { class: 'nv-port eth' + (master && eth ? ' used' : ''), 'data-port': 'dev:' + d.id + ':eth', title: master && eth ? 'Ethernet – vezérlő: ' + master.device.name : 'Ethernet (Modbus TCP) – húzd egy PLC ETH-portjára vagy egy switchre' }, h('i'), 'ETH') : null),
        h('div', { class: 'nv-ic', html: IC.sensor }),
        h('div', { class: 'nv-n' }, d.name, h('span', { class: 'fd-st', 'data-fdst': d.id, title: '' })),
        h('div', { class: 'nv-t' }, tdd ? tdd.model : '⚠ hiányzó leíró: ' + d.tdd),
        h('div', { class: 'nv-a' }, master ? `${eth ? (tdd && tdd.station ? d.host + ' · ' : '') + (d.ip || 'nincs IP-címe') : 'Modbus ' + d.slave} · ${master.device.name}` : 'nincs bekötve'));
      canvas.append(card);
    }
    for (const d of pnls) {
      const master = d.master ? plcById(d.master) : null, rtu = d.conn === 'rtu';
      const card = h('div', { class: 'nv-dev nv-abs nv-pn' + (sel && sel.kind === 'pnl' && sel.id === d.id ? ' sel' : '') + (master ? '' : ' free'), 'data-pn': d.id, style: { left: d.pos.x + 'px', top: d.pos.y + 'px' } },
        h('div', { class: 'nv-ports top' },
          h('span', { class: 'nv-port rs' + (master && rtu ? ' used' : ''), 'data-port': 'pnl:' + d.id + ':rtu', title: 'RS485 (Modbus RTU slave) – húzd a PLC RS485-portjára' }, h('i'), 'RS485'),
          h('span', { class: 'nv-port eth' + (master && d.conn === 'eth' ? ' used' : ''), 'data-port': 'pnl:' + d.id + ':eth', title: 'Ethernet (Modbus TCP szerver, W5500) – húzd a PLC hálózati portjára (a PLC-vel egy alhálózatba kerül)' }, h('i'), 'ETH'),
          h('span', { class: 'nv-port wifi' + (master && d.conn === 'wifi' ? ' used' : ''), 'data-port': 'pnl:' + d.id + ':wifi', title: 'WiFi (Modbus TCP szerver) – húzd a PLC hálózati portjára (a PLC-vel egy alhálózatba kerül)' }, h('i', { html: IC_WIFI }), 'WiFi')),
        h('div', { class: 'nv-ic', html: IC.hmi }),
        h('div', { class: 'nv-n' }, d.name, h('span', { class: 'fd-st', 'data-pnst': d.id, title: '' })),
        h('div', { class: 'nv-t' }, T.PANEL_MODELS[d.model].name),
        h('div', { class: 'nv-a' }, master ? (rtu ? `RTU ${d.slave} · ${master.device.name}` : `${d.ip || d.host + '.local'} · ${master.device.name}`) : 'nincs bekötve'));
      canvas.append(card);
    }
    for (const d of sws) {
      const sn = T.subnetById(sol, d.subnet), bad = sn ? T.switchProblem(sol, d.subnet) : '';
      canvas.append(h('div', { class: 'nv-dev nv-abs nv-sw' + (sel && sel.kind === 'sw' && sel.id === d.id ? ' sel' : '') + (sn ? '' : ' free'), 'data-sw': d.id, style: { left: d.pos.x + 'px', top: d.pos.y + 'px' } },
        h('div', { class: 'nv-ports top' }, h('span', { class: 'nv-port eth' + (sn ? ' used' : ''), 'data-port': 'sw:' + d.id, title: 'Ethernet – húzd rá egy PLC, terepi eszköz vagy HMI-panel ETH-portját' }, h('i'), 'ETH 1–' + T.SWITCH_MODELS[d.model].ports)),
        h('div', { class: 'nv-ic', html: IC.net }),
        h('div', { class: 'nv-n' }, d.name),
        h('div', { class: 'nv-t' }, T.SWITCH_MODELS[d.model].name),
        h('div', { class: 'nv-a' + (bad ? ' bad' : ''), title: bad }, sn ? `${sn.name} · ${T.wiredMembers(sol, sn.id).length} eszköz${bad ? ' ⚠' : ''}` : 'nincs bekötve')));
    }
    if (!ps.length && !fds.length && !pnls.length && !sws.length) canvas.append(h('div', { class: 'nv-empty' }, h('p', {}, 'A projektben még nincs eszköz.'), h('button', { class: 'btn pri', onclick: () => addDeviceDialog('plc') }, '+ PLC hozzáadása')));
    // katalógus
    const q = (S.netCatQ || '').toLowerCase();
    const cat = tddCatalog().filter((c) => !q || (c.tdd.model + ' ' + c.tdd.name + ' ' + c.tdd.vendor + ' ' + c.tdd.category).toLowerCase().indexOf(q) >= 0);
    const groups = new Map();
    for (const c of cat) { const g = c.tdd.category || 'Egyéb'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
    const side = h('div', { class: 'nv-side' },
      h('div', { class: 'nv-side-h' }, 'Hardverkatalógus'),
      h('input', { class: 'nv-q', placeholder: 'Keresés…', value: S.netCatQ || '', oninput: (e) => { S.netCatQ = e.target.value; const pos = e.target.selectionStart; renderEditor(); const n = $('.nv-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } }),
      h('div', { class: 'nv-cat-g' }, 'Vezérlők (PLC)'),
      h('div', { class: 'nv-cat-it', onclick: () => addDeviceDialog('plc') }, '+ PLC hozzáadása…'),
      h('div', { class: 'nv-cat-g' }, 'HMI-panelek'),
      ...Object.entries(T.PANEL_MODELS).map(([k, m]) => h('div', { class: 'nv-cat-it', 'data-pmodel': k, title: m.desc + '\nHúzd a vászonra, vagy kattints duplán.',
        onpointerdown: (e) => startCatDrag(e, { model: m.name, panel: k }), ondblclick: () => newPanel(k) },
        h('span', { class: 'nv-ic-s', html: IC.hmi }), h('span', {}, h('b', {}, m.name), h('small', {}, m.order + ' · ' + m.status)))),
      practice() ? h('div', { class: 'nv-cat-g' }, 'Hálózati eszközök') : null,
      ...(practice() ? Object.entries(T.SWITCH_MODELS) : []).map(([k, m]) => h('div', { class: 'nv-cat-it', 'data-swmodel': k, title: 'Ethernet-elosztó az alhálózat eszközeinek.\nHúzd a vászonra, vagy kattints duplán.',
        onpointerdown: (e) => startCatDrag(e, { model: m.name, sw: k }), ondblclick: () => newSwitch(k) },
        h('span', { class: 'nv-ic-s', html: IC.net }), h('span', {}, h('b', {}, m.name), h('small', {}, m.order)))),
      h('div', { class: 'nv-cat-g' }, 'Terepi eszközök – Modbus'),
      cat.length ? null : h('div', { class: 'hint' }, 'Nincs találat.'),
      ...Array.from(groups.entries()).flatMap(([g, list]) => [h('div', { class: 'nv-cat-sg' }, g), ...list.map((c) => h('div', { class: 'nv-cat-it', 'data-tdd': c.tdd.id, title: c.tdd.name + '\n' + (c.tdd.desc || '') + '\nHúzd a vászonra, vagy kattints duplán.',
        onpointerdown: (e) => startCatDrag(e, c.tdd), ondblclick: () => newFieldDevice(c.tdd) },
        h('span', { class: 'nv-ic-s', html: IC.sensor }), h('span', {}, h('b', {}, c.tdd.model), h('small', {}, c.tdd.sim ? c.tdd.name.replace(c.tdd.model + ' ', '') + ' · RS485, ETH' : c.tdd.vendor ? c.tdd.vendor + ' · ' + c.src : c.src))))]),
      h('div', { class: 'nv-side-f' },
        h('button', { class: 'btn', id: 'nv-tdd-install', onclick: installTddFile }, 'Eszközleíró telepítése…'),
        h('button', { class: 'btn', id: 'nv-tdd-edit', onclick: () => openTddEditor() }, 'Eszközleíró-szerkesztő…')));
    ed.append(
      h('div', { class: 'edbar' }, h('b', { style: { color: 'var(--heading)' }, title: 'Behúzás: katalógus → vászon · bekötés: port → port, vagy hálózati port → alhálózat (zöld vonal)' }, 'Eszközök és hálózatok – ' + sol.name), h('span', { class: 'grow' }),
        h('span', { class: 'nv-mode', id: 'nv-mode' },
          h('button', { class: S.netMode !== 'conn' ? 'on' : '', 'data-nvmode': 'net', title: 'Hálózati nézet: a fizikai hálózatok (alhálózatok, RS485-buszok)', onclick: () => { S.netMode = 'net'; renderEditor(); } }, 'Hálózat'),
          h('button', { class: S.netMode === 'conn' ? 'on' : '', 'data-nvmode': 'conn', title: 'Kapcsolatok: a logikai kapcsolatok (PLC–PLC, PLC–HMI-panel) narancs vonallal', onclick: () => { S.netMode = 'conn'; renderEditor(); } }, 'Kapcsolatok')),
        h('button', { class: 'btn', id: 'nv-arrange', title: 'Az eszközök rendezése: a PLC-k felül, alattuk a hozzájuk kötött eszközök, a hálózatok sávjainak hellyel', onclick: arrangeNet, disabled: !ps.length && !fds.length && !pnls.length }, 'Elrendezés'),
        h('button', { class: 'btn pri', onclick: () => addDeviceDialog() }, '+ Új eszköz hozzáadása')),
      h('div', { class: 'nv2' }, h('div', { class: 'nv-main' }, canvas, S.netMsg ? h('div', { class: 'nv-msg' }, S.netMsg) : null, netProps()), side));
    S.netMsg = '';
    // jobb klikk egy eszközön: leválasztás a hálózatról / törlés a projektből
    canvas.addEventListener('contextmenu', (e) => {
      const card = e.target.closest('.nv-abs'); if (!card) return;
      e.preventDefault();
      if (card.dataset.plc) {
        const p = plcById(card.dataset.plc); if (!p) return;
        S.netSel = { kind: 'plc', id: p.id }; renderEditor();
        ctxMenu(e.clientX, e.clientY, [{ l: 'Eszközkonfiguráció', f: () => { activatePlc(p.id, true); openTab('device'); } },
          { l: 'RS485-hálózat törlése…', f: () => deleteBus(p.id), dis: !busMembers(p.id).length },
          { l: 'Kapcsolat a masterrel: bontás', f: () => disconnectLink(p), dis: !(p.device.mbLink && p.device.mbLink.master && plcById(p.device.mbLink.master)) }, '-', { l: 'PLC törlése a projektből…', f: () => deleteDevice(p, 'plc') }]);
      } else if (card.dataset.pn) {
        const d = panelById(card.dataset.pn); if (!d) return;
        S.netSel = { kind: 'pnl', id: d.id }; renderEditor();
        ctxMenu(e.clientX, e.clientY, [{ l: 'Leválasztás a hálózatról', f: () => disconnectPanel(d), dis: !d.master }, '-', { l: 'Törlés a projektből…', f: () => deletePanel(d) }]);
      } else if (card.dataset.sw) {
        const d = switchById(card.dataset.sw); if (!d) return;
        S.netSel = { kind: 'sw', id: d.id }; renderEditor();
        ctxMenu(e.clientX, e.clientY, [{ l: 'Kivétel az alhálózatból', f: () => mutate(() => { d.subnet = ''; }), dis: !d.subnet }, '-', { l: 'Törlés a projektből…', f: () => deleteSwitch(d) }]);
      } else if (card.dataset.fd) {
        const d = fieldById(card.dataset.fd); if (!d) return;
        S.netSel = { kind: 'dev', id: d.id }; renderEditor();
        ctxMenu(e.clientX, e.clientY, [{ l: 'Leválasztás a hálózatról', f: () => disconnectField(d), dis: !d.master }, '-', { l: 'Törlés a projektből…', f: () => deleteField(d) }]);
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      const lk = e.target.closest('[data-lksel]');
      if (lk && e.button === 0) { e.stopPropagation(); S.netSel = { kind: 'link', id: lk.dataset.lksel }; renderEditor(); return; }
      const port = e.target.closest('[data-port]');
      if (port) { startWireDrag(e, port); return; }
      const card = e.target.closest('.nv-abs');
      if (card) { startCardDrag(e, card); return; }
      if (e.target === canvas || e.target === wires) { S.netSel = null; renderEditor(); }
    });
    requestAnimationFrame(() => { drawWires(); updateNetLive(); });
  }
  const escXml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // ---- Vonalvezetés (Studio 0.10.1, a TIA hálózati nézetének mintájára) ----
  // Minden hálózat (alhálózat, RS485-busz, közvetlen TCP-kapcsolat) egy vízszintes sín, a portokból függőleges leágazás fut rá.
  // A sínek külön sávokba kerülnek (`placeLanes`), így két hálózat soha nem fut egymáson; a leágazás alatti háttérszínű kontúr
  // („híd”) mutatja, hol keresztez egy másik sínt. Kapcsolatok nézetben (TIA: Connections) a logikai kapcsolatok (PLC–PLC,
  // PLC–panel) narancs vonalak, a hálózatok halványan látszanak.
  const NV_LANE = 18;
  const sameSel = (a, b) => !!(a && b && a.kind === b.kind && a.id === b.id);
  function netNetworks(canvas, pt) {
    const sol = S.sol, nets = [];
    // a leágazás a port alatti/fölötti kártyaszéltől indul (a kártya takarná a vonalat)
    const end = (key, side, med, sel) => {
      const e = canvas.querySelector(`[data-port="${key}"]`); if (!e) return null;
      const q = pt(e, side), c = e.closest('.nv-abs'), cy = c ? pt(c, side).y : q.y;
      return { x: q.x, y: cy, dir: side === 'bottom' ? 'down' : 'up', med, sel };
    };
    const pnlMed = (d) => (d.conn === 'eth' ? 'eth' : 'wifi');
    // TáltosNet-alhálózatok: a tagok hálózati portja + a tagokhoz hálózaton kötött HMI-panelek
    for (const sn of T.subnetsOf(sol)) {
      const mem = T.subnetMembers(sol, sn.id), sel = { kind: 'subnet', id: sn.id };
      const ends = mem.map((m) => end(plcTcpPort(m), 'bottom', plcMedium(m), sel));
      for (const d of panelDevs()) if (d.master && d.conn !== 'rtu' && mem.some((m) => m.id === d.master)) ends.push(end(`pnl:${d.id}:${pnlMed(d)}`, 'top', pnlMed(d), { kind: 'pwire', id: d.id }));
      for (const d of fieldDevs()) if (d.master && d.conn === 'eth' && mem.some((m) => m.id === d.master)) ends.push(end(`dev:${d.id}:eth`, 'top', 'eth', { kind: 'wire', id: d.id }));
      for (const d of T.switchesOf(sol, sn.id)) ends.push(end('sw:' + d.id, 'top', 'eth', { kind: 'sw', id: d.id }));
      const ref = mem.map((m) => T.netIfOf(m.device)).find((n) => n.ipMode === 'project' && T.IPV4_RE.test(n.ip) && T.maskBits(n.mask) > 0);
      const net = ref ? ` (${T.intToIp((T.ipToInt(ref.ip) & T.ipToInt(ref.mask)) >>> 0)}/${T.maskBits(ref.mask)})` : '';
      nets.push({ sel, color: 'g', cls: 'nv-subnet', ends: ends.filter(Boolean), label: sn.name + net, lcls: 'nv-subnet-l nv-subnet-t', ldata: `data-subnet="${sn.id}"` });
    }
    // közvetlen TCP-kapcsolat (régi projekt: a felek nincsenek közös alhálózatban)
    const sub = (p) => (p ? T.netIfOf(p.device).subnet : '');
    for (const d of panelDevs()) {
      if (!d.master || d.conn === 'rtu') continue;
      const m = plcById(d.master); if (!m || sub(m)) continue;
      const sel = { kind: 'pwire', id: d.id };
      nets.push({ sel, color: 'g', cls: 'nv-p2p', ends: [end(plcTcpPort(m), 'bottom', plcMedium(m), sel), end(`pnl:${d.id}:${pnlMed(d)}`, 'top', pnlMed(d), sel)].filter(Boolean), label: `Modbus TCP · ${d.name}`, lcls: 'nv-net-l g' });
    }
    for (const d of fieldDevs()) {
      const m = d.conn === 'eth' && d.master ? plcById(d.master) : null; if (!m || sub(m)) continue;
      const sel = { kind: 'wire', id: d.id };
      nets.push({ sel, color: 'g', cls: 'nv-p2p', ends: [end(plcTcpPort(m), 'bottom', plcMedium(m), sel), end(`dev:${d.id}:eth`, 'top', 'eth', sel)].filter(Boolean), label: `Modbus TCP · ${d.name}`, lcls: 'nv-net-l g' });
    }
    for (const x of T.linkSlavesOf(sol)) {
      const L = x.device.mbLink, m = plcById(L.master); if (L.conn !== 'wifi' || !m || (sub(m) && sub(m) === sub(x))) continue;
      const sel = { kind: 'link', id: x.id };
      nets.push({ sel, color: 'g', cls: 'nv-p2p', ends: [end(plcTcpPort(m), 'bottom', plcMedium(m), sel), end(plcTcpPort(x), 'bottom', plcMedium(x), sel)].filter(Boolean), label: `TáltosNet · ${m.device.name} → ${x.device.name}`, lcls: 'nv-net-l g' });
    }
    // TáltosBus (RS485, Modbus RTU): a master PLC RS485-portja + terepi eszközök, RTU-panelek, RTU-slave PLC-k
    for (const p of plcs()) {
      const sel = { kind: 'bus', id: p.id };
      const ends = fieldDevs().filter((d) => d.master === p.id && d.conn !== 'eth').map((d) => end(`dev:${d.id}`, 'top', 'rs', { kind: 'wire', id: d.id }))
        .concat(panelDevs().filter((d) => d.master === p.id && d.conn === 'rtu').map((d) => end(`pnl:${d.id}:rtu`, 'top', 'rs', { kind: 'pwire', id: d.id })))
        .concat(T.linkSlavesOf(sol, p.id).filter((x) => x.device.mbLink.conn === 'rtu').map((x) => end(`plc:${x.id}`, 'bottom', 'rs', { kind: 'link', id: x.id })))
        .filter(Boolean);
      if (!ends.length) continue;
      const own = end(`plc:${p.id}`, 'bottom', 'rs', sel); if (!own) continue;
      nets.push({ sel, color: 'v', cls: 'nv-bus2', ends: [own].concat(ends), label: `TáltosBus · ${p.device.name} (Modbus RTU)`, lcls: 'nv-bus-l nv-bus-t', ldata: `data-bus-plc="${p.id}"` });
    }
    return nets.filter((n) => n.ends.length);
  }
  // logikai kapcsolatok (Kapcsolatok nézet): a kártyák szélétől, kártyánként egymás mellett
  function netConnections(canvas, cr) {
    const out = [], cnt = new Map();
    const edge = (sel, side) => {
      const el = canvas.querySelector(sel); if (!el) return null;
      const r = el.getBoundingClientRect(), i = cnt.get(sel) || 0; cnt.set(sel, i + 1);
      return { x: r.right - cr.left + canvas.scrollLeft - 16 - i * 12, y: (side === 'bottom' ? r.bottom : r.top) - cr.top + canvas.scrollTop, dir: side === 'bottom' ? 'down' : 'up', med: 'conn' };
    };
    for (const x of T.linkSlavesOf(S.sol)) {
      const L = x.device.mbLink, m = plcById(L.master); if (!m) continue;
      const sel = { kind: 'link', id: x.id };
      const e = [edge(`[data-plc="${m.id}"]`, 'bottom'), edge(`[data-plc="${x.id}"]`, 'bottom')].filter(Boolean).map((q) => Object.assign(q, { sel }));
      if (e.length === 2) out.push({ sel, color: 'o', cls: 'nv-conn', ends: e, label: `${L.conn === 'rtu' ? 'TáltosBus' : 'TáltosNet'} · ${m.device.name} → ${x.device.name}`, lcls: 'nv-net-l o' });
    }
    // PUT/GET-kapcsolatok (TIA: S7-kapcsolat a Connections nézetben): a kliens → a partner
    for (const p of plcs()) for (const c of p.device.conns || []) {
      const pp = c.partner ? plcById(c.partner) : null; if (!pp || pp === p) continue;
      const sel = { kind: 'pgc', id: p.id + '~' + c.id };
      const e = [edge(`[data-plc="${p.id}"]`, 'bottom'), edge(`[data-plc="${pp.id}"]`, 'bottom')].filter(Boolean).map((q) => Object.assign(q, { sel }));
      if (e.length === 2) out.push({ sel, color: 'o', cls: 'nv-conn', ends: e, label: `PUT/GET · ${c.name} (ID ${T.connIdText(c.id)}) · ${p.device.name} → ${pp.device.name}`, lcls: 'nv-net-l o' });
    }
    for (const d of fieldDevs()) {
      const m = d.conn === 'eth' && d.master ? plcById(d.master) : null; if (!m) continue;
      const sel = { kind: 'wire', id: d.id };
      const e = [edge(`[data-plc="${m.id}"]`, 'bottom'), edge(`[data-fd="${d.id}"]`, 'top')].filter(Boolean).map((q) => Object.assign(q, { sel }));
      if (e.length === 2) out.push({ sel, color: 'o', cls: 'nv-conn', ends: e, label: `Modbus TCP · ${m.device.name} → ${d.name}`, lcls: 'nv-net-l o' });
    }
    for (const d of panelDevs()) {
      const m = d.master ? plcById(d.master) : null; if (!m) continue;
      const sel = { kind: 'pwire', id: d.id };
      const e = [edge(`[data-plc="${m.id}"]`, 'bottom'), edge(`[data-pn="${d.id}"]`, 'top')].filter(Boolean).map((q) => Object.assign(q, { sel }));
      if (e.length === 2) out.push({ sel, color: 'o', cls: 'nv-conn', ends: e, label: `HMI-kapcsolat · ${m.device.name} → ${d.name}`, lcls: 'nv-net-l o' });
    }
    return out;
  }
  // sávkiosztás: a sín a fölötte lévő portok alá (vagy, ha csak alulról érkeznek leágazások, a portok fölé) kerül; ha ott
  // már fut egy másik sín (vagy annak felirata), egy sávval lejjebb/feljebb lép
  function placeLanes(nets, placed) {
    for (const n of nets) {
      const xs = n.ends.map((e) => e.x);
      n.x1 = sx0(xs) - 14; n.x2 = Math.max(...xs) + 14;
      const xr = n.x2, xl = n.x1 - (n.label ? Math.round(n.label.length * 6.6) + 8 : 0); // a felirat a bal végén lehet
      const downs = n.ends.filter((e) => e.dir === 'down').map((e) => e.y), ups = n.ends.filter((e) => e.dir === 'up').map((e) => e.y);
      let y = downs.length ? Math.max(...downs) + 24 : Math.min(...ups) - 24;
      const step = downs.length ? NV_LANE : -NV_LANE;
      const clash = (yy) => placed.some((q) => q.x1 < xr && xl < q.x2 && Math.abs(q.y - yy) < NV_LANE);
      for (let k = 0; k < 60 && clash(y); k++) y += step;
      n.y = Math.round(y);
      placed.push({ x1: xl, x2: xr, y: n.y });
    }
  }
  const sx0 = (xs) => Math.min(...xs);
  // feliratok (TIA: „PN/IE_1”) a sín fölé: lehetőleg a bal végére, a leágazások elé; ha ott nincs hely (a vászon széle), az első
  // olyan helyre, ahol egyetlen függőleges vonal (a saját és a más hálózatok leágazásai) sem keresztezi
  function placeLabels(nets) {
    const vs = [];
    for (const m of nets) for (const e of m.ends) vs.push({ x: e.x, y1: Math.min(e.y, m.y), y2: Math.max(e.y, m.y) });
    for (const n of nets) {
      if (!n.label) continue;
      const lw = Math.round(n.label.length * 6.6) + 8, y1 = n.y - 16, y2 = n.y - 1;
      const free = (cx) => cx >= 4 && !vs.some((v) => v.x > cx - 6 && v.x < cx + lw + 6 && v.y2 > y1 && v.y1 < y2);
      const xs = n.ends.map((e) => e.x).sort((a, b) => a - b);
      const cand = [xs[0] - 14 - lw].concat(vs.filter((v) => v.x >= xs[0] && v.x < n.x2 && v.y2 > y1 && v.y1 < y2).map((v) => v.x + 8).sort((a, b) => a - b));
      let cx = cand.find((c) => free(c) && c + lw <= Math.max(n.x2, xs[0]));
      if (cx === undefined) cx = Math.max(4, xs[0] - 14 - lw);
      n.lx = cx;
      if (cx < n.x1) n.x1 = Math.max(4, cx - 4);
    }
  }
  function drawNets(nets, dim) {
    let lanes = '', drops = '';
    const sel = S.netSel;
    for (const n of nets) {
      const on = !dim && sameSel(sel, n.sel);
      const lane = `M${n.x1} ${n.y} H${n.x2}`;
      // a hálózathoz tartozó saját leágazások (a tagok portjai, a master RS485-portja) a sínnel együtt jelölhetők ki
      let hit = lane;
      for (const e of n.ends) if (sameSel(e.sel, n.sel)) hit += ` M${e.x} ${e.y} V${n.y}`;
      lanes += `<path class="${n.cls}${on ? ' sel' : ''}${dim ? ' dim' : ''}" d="${lane}"/>`;
      if (!dim) lanes += `<path class="nv-hit" data-wire="${n.sel.id}" data-wk="${n.sel.kind}" d="${hit}"/>`;
      // felirat a sín bal végén, fölötte (mint a TIA-ban a „PN/IE_1”); a háttérszínű kontúr a keresztező leágazásokon is olvashatóvá teszi
      if (n.label) lanes += `<text class="nv-lbl ${n.lcls}${dim ? ' dim' : ''}" ${n.ldata || ''} x="${n.lx}" y="${n.y - 5}">${escXml(n.label)}</text>`;
      for (const e of n.ends) {
        const own = sameSel(e.sel, n.sel);
        const back = e.dir === 'down' ? n.y - 7 : n.y + 7;
        if ((e.dir === 'down' && back > e.y) || (e.dir === 'up' && back < e.y)) drops += `<path class="nv-halo" d="M${e.x} ${e.y} V${back}"/>`;
        const s2 = !dim && (on || sameSel(sel, e.sel));
        const dd = `M${e.x} ${e.y} V${n.y}`;
        drops += `<path class="nv-drop ${n.color}${e.med === 'wifi' ? ' wifi' : ''}${s2 ? ' sel' : ''}${dim ? ' dim' : ''}" data-med="${e.med}" d="${dd}"/>`;
        drops += `<circle class="nv-dot ${n.color}${s2 ? ' sel' : ''}${dim ? ' dim' : ''}" cx="${e.x}" cy="${n.y}" r="3.2"/>`;
        if (!dim && !own) drops += `<path class="nv-hit" data-wire="${e.sel.id}" data-wk="${e.sel.kind}" d="${dd}"/>`;
      }
    }
    return lanes + drops;
  }
  function drawWires(temp) {
    const canvas = $('#nv-canvas'); if (!canvas) return;
    const svg = canvas.querySelector('.nv-wires');
    const cr = canvas.getBoundingClientRect();
    const pt = (el, side) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2 - cr.left + canvas.scrollLeft), y: Math.round((side === 'top' ? r.top : side === 'bottom' ? r.bottom : r.top + r.height / 2) - cr.top + canvas.scrollTop) }; };
    const conn = S.netMode === 'conn';
    const nets = netNetworks(canvas, pt), placed = [];
    placeLanes(nets, placed); placeLabels(nets);
    let out = drawNets(nets, conn);
    // a kapcsolatok saját sávokat kapnak (a halványan rajzolt hálózatok fölött futhatnak)
    if (conn) { const cs = netConnections(canvas, cr), pc = []; placeLanes(cs, pc); placeLabels(cs); placed.push(...pc); out += drawNets(cs, false); }
    if (temp) out += `<path class="nv-temp${temp.eth ? ' eth' : ''}" d="M${temp.x1} ${temp.y1} L${temp.x2} ${temp.y2}"/>`;
    // a vászon a tartalomhoz nő (a kártyák és a sínek alá is marad hely)
    let bottom = 0;
    canvas.querySelectorAll('.nv-abs').forEach((c) => { bottom = Math.max(bottom, c.offsetTop + c.offsetHeight); });
    for (const q of placed) bottom = Math.max(bottom, q.y);
    canvas.style.height = Math.max(440, bottom + 40) + 'px';
    const W = Math.max(canvas.scrollWidth, canvas.clientWidth), H = Math.max(canvas.scrollHeight, canvas.clientHeight);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.innerHTML = out;
    svg.querySelectorAll('.nv-hit').forEach((el) => el.addEventListener('pointerdown', (e) => { e.stopPropagation(); S.netSel = { kind: el.dataset.wk || 'wire', id: el.dataset.wire }; renderEditor(); }));
    svg.querySelectorAll('.nv-bus-t').forEach((el) => el.addEventListener('pointerdown', (e) => { e.stopPropagation(); S.netSel = { kind: 'bus', id: el.dataset.busPlc }; renderEditor(); }));
    svg.querySelectorAll('.nv-subnet-t').forEach((el) => el.addEventListener('pointerdown', (e) => { e.stopPropagation(); S.netSel = { kind: 'subnet', id: el.dataset.subnet }; renderEditor(); }));
  }
  function canvasPt(e) { const c = $('#nv-canvas'); const r = c.getBoundingClientRect(); return { x: e.clientX - r.left + c.scrollLeft, y: e.clientY - r.top + c.scrollTop }; }
  function startCardDrag(e, card) {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = canvasPt(e), x0 = card.offsetLeft, y0 = card.offsetTop;
    let moved = false;
    const mv = (ev) => {
      const p = canvasPt(ev), dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      card.style.left = Math.max(0, x0 + dx) + 'px'; card.style.top = Math.max(0, y0 + dy) + 'px';
      drawWires();
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      const pos = { x: Math.round(card.offsetLeft / 10) * 10, y: Math.round(card.offsetTop / 10) * 10 };
      if (card.dataset.plc) {
        const p = plcById(card.dataset.plc);
        if (moved) mutate(() => { p.device.netPos = pos; }); else { S.netSel = { kind: 'plc', id: p.id }; renderEditor(); }
      } else if (card.dataset.pn) {
        const d = panelById(card.dataset.pn);
        if (moved) mutate(() => { d.pos = pos; S.netSel = { kind: 'pnl', id: d.id }; }); else { S.netSel = { kind: 'pnl', id: d.id }; renderEditor(); }
      } else if (card.dataset.sw) {
        const d = switchById(card.dataset.sw); S.netSel = { kind: 'sw', id: d.id };
        if (moved) mutate(() => { d.pos = pos; }); else renderEditor();
      } else {
        const d = fieldById(card.dataset.fd);
        if (moved) mutate(() => { d.pos = pos; S.netSel = { kind: 'dev', id: d.id }; }); else { S.netSel = { kind: 'dev', id: d.id }; renderEditor(); }
      }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  function startWireDrag(e, port) {
    e.preventDefault(); e.stopPropagation();
    const k1 = port.dataset.port || '';
    if (k1.startsWith('plceth:') && port.classList.contains('none')) { toast('Ennek a CPU-nak nincs vezetékes Ethernet-portja. ESP32-S3 és ESP32 (WROOM) nyers lapon az Eszközkonfiguráció „Bővítők” részében vehetsz fel W5500-as modult, különben a WiFi-portot használd.', 'info', 6000); return; }
    const a = canvasPt(e);
    // hálózati port (Ethernet / WiFi, Modbus TCP): zöld húzott vonal, RS485: lila
    const tcp = (k) => /^plcnet:|^plceth:|^sw:|^(pnl|dev):.*:(eth|wifi|net)$/.test(k);
    const eth = tcp(k1);
    const mv = (ev) => { const p = canvasPt(ev); drawWires({ x1: a.x, y1: a.y, x2: p.x, y2: p.y, eth }); };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      drawWires();
      // PLC hálózati portja → alhálózat zöld vonala (TIA: interfész húzása a PN/IE-vonalra)
      if (k1.startsWith('sw:') && el && el.matches && el.matches('.nv-hit[data-wk="subnet"]')) { const d = switchById(k1.slice(3)); mutate(() => { d.subnet = el.dataset.wire; }); return; }
      const snEl = el && (el.closest('.nv-subnet-t') || (el.matches && el.matches('.nv-hit[data-wk="subnet"]') ? el : null));
      if (snEl && (k1.startsWith('plcnet:') || k1.startsWith('plceth:'))) {
        const p = plcById(k1.split(':')[1]), sid = snEl.dataset.subnet || snEl.dataset.wire;
        if (p && sid && T.netIfOf(p.device).subnet !== sid) { setPlcMedium(p, k1.startsWith('plceth:') ? 'eth' : 'wifi'); joinSubnet(p, sid); }
        return;
      }
      const tgt = el && (el.closest('[data-port]') || el.closest('.nv-abs'));
      if (!tgt) return;
      const netSide = tcp(k1);
      const key = (x) => (x.dataset.port ? x.dataset.port : x.dataset.plc ? (netSide ? (plcMedium(plcById(x.dataset.plc)) === 'eth' ? 'plceth:' : 'plcnet:') : 'plc:') + x.dataset.plc : x.dataset.sw ? 'sw:' + x.dataset.sw : x.dataset.fd ? 'dev:' + x.dataset.fd + (netSide ? ':eth' : '') : x.dataset.pn ? 'pnl:' + x.dataset.pn + (netSide ? (/:wifi$|^plcnet:/.test(k1) ? ':wifi' : ':eth') : ':rtu') : '');
      const k2 = key(tgt);
      if (!k2 || k1 === k2) return;
      if (k2.startsWith('plceth:') && tgt.classList && tgt.classList.contains('none')) { toast('Ennek a CPU-nak nincs vezetékes Ethernet-portja – a WiFi-portjára köss.', 'info', 6000); return; }
      // switch: PLC, terepi eszköz, panel vagy másik switch kerül rá
      const swK = [k1, k2].find((k) => k.startsWith('sw:'));
      if (swK) {
        const d = switchById(swK.slice(3)), o = swK === k1 ? k2 : k1, [ot, id, med] = o.split(':');
        if (ot === 'plceth' || ot === 'plcnet') { if (ot === 'plcnet' && plcHasEth(plcById(id).device)) toast('Switchbe az ETH-port köthető, ezért a PLC hálózati interfésze mostantól az Ethernet-porton él.', 'info', 5000); connectSwitch(d, plcById(id)); }
        else if (ot === 'sw') { const q = switchById(id), sid = d.subnet || q.subnet; if (!sid) toast('Előbb egy PLC ETH-portját kösd valamelyik switchre.', 'info', 5000); else mutate(() => { d.subnet = q.subnet = sid; }); }
        else if (med !== 'eth') toast('Switchbe csak Ethernet-port (ETH) köthető.', 'info', 5000);
        else { const m = switchMaster(d); if (m) { if (ot === 'dev') connectField(fieldById(id), m, 'eth'); else connectPanel(panelById(id), m, 'eth'); } }
        return;
      }
      const pnK = [k1, k2].find((k) => k.startsWith('pnl:'));
      if (pnK) {
        const [, pid, side] = pnK.split(':');
        const plcK = [k1, k2].find((k) => k.startsWith('plc:') || k.startsWith('plcnet:') || k.startsWith('plceth:'));
        const d = panelById(pid);
        if (!plcK) { toast('A panelt egy PLC-hez köss: az RS485-portját a PLC RS485-portjára, az ETH / WiFi-portját a PLC hálózati portjára.'); return; }
        const isNet = !plcK.startsWith('plc:');
        if ((side !== 'rtu') !== isNet) { toast(side !== 'rtu' ? 'A panel ETH / WiFi-portja a PLC hálózati (ETH / WiFi) portjára köthető (Modbus TCP).' : 'A panel RS485-portja a PLC RS485-portjára köthető (Modbus RTU).'); return; }
        connectPanel(d, plcById(plcK.split(':')[1]), side === 'rtu' ? 'rtu' : side === 'eth' ? 'eth' : 'wifi');
        return;
      }
      // két PLC: a húzás kezdete a master (TIA: a vezérlő), a cél a slave
      const pk = (k) => (k.startsWith('plc:') ? { id: k.slice(4), net: false } : k.startsWith('plcnet:') ? { id: k.slice(7), net: true, med: 'wifi' } : k.startsWith('plceth:') ? { id: k.slice(7), net: true, med: 'eth' } : null);
      const pa = pk(k1), pb = pk(k2);
      if (pa && pb) {
        if (pa.id === pb.id) return;
        if (pa.net !== pb.net) { toast('Két PLC-t azonos fajta portjukkal köss össze: RS485 ↔ RS485 (TáltosBus) vagy hálózati port ↔ hálózati port (TáltosNet: ETH / WiFi).'); return; }
        if (pa.net) { setPlcMedium(plcById(pa.id), pa.med); if (tgt.dataset.port) setPlcMedium(plcById(pb.id), pb.med); }
        connectLink(plcById(pb.id), plcById(pa.id), pa.net ? 'wifi' : 'rtu');
        return;
      }
      const devK = [k1, k2].find((k) => k.startsWith('dev:')), ethD = !!devK && devK.endsWith(':eth');
      if (ethD) {
        const nk = [k1, k2].map(pk).find((x) => x && x.net);
        if (!nk) { toast('Az eszköz ETH-portját egy PLC ETH-portjára vagy egy switchre kösd (Modbus TCP).'); return; }
        const pEl = [port, tgt].find((x) => /^plc(net|eth):/.test(x.dataset.port || '')); if (pEl) setPlcMedium(plcById(nk.id), nk.med);
        connectField(fieldById(devK.split(':')[1]), plcById(nk.id), 'eth'); return;
      }
      const plcK = [k1, k2].find((k) => k.startsWith('plc:'));
      if (devK && plcK) connectField(fieldById(devK.slice(4)), plcById(plcK.slice(4)), 'rtu');
      else toast('Egy eszköz RS485-portját egy PLC RS485-portjával köss össze (két eszköz közvetlenül nem köthető, mind a PLC buszára kerül).');
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  // melyik porton él a PLC TáltosNet-interfésze (csak Ethernetes CPU-n választható; a hívó mutate-je után kerül a projektbe)
  function setPlcMedium(p, med) {
    if (!p) return;
    const want = med === 'eth' && plcHasEth(p.device) ? 'eth' : 'wifi';
    const n = p.device.netIf = T.netIfOf(p.device);
    n.medium = want;
  }
  function startCatDrag(e, tdd) {
    if (e.button !== 0) return;
    e.preventDefault();
    const ghost = h('div', { class: 'nv-ghost' }, tdd.model);
    document.body.append(ghost);
    const mv = (ev) => { ghost.style.left = ev.clientX + 8 + 'px'; ghost.style.top = ev.clientY + 8 + 'px'; };
    mv(e);
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      ghost.remove();
      const c = $('#nv-canvas'); if (!c) return;
      const r = c.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
      const p = canvasPt(ev);
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const plcEl = el && el.closest('[data-plc]');
      const pos = { x: Math.max(0, Math.round((p.x - 90) / 10) * 10), y: Math.max(0, Math.round((p.y - 20) / 10) * 10) };
      if (tdd.panel) { const d = newPanel(tdd.panel, pos); if (plcEl) { d.pos = null; connectPanel(d, plcById(plcEl.dataset.plc), 'rtu'); } return; }
      if (tdd.sw) { const d = newSwitch(tdd.sw, plcEl ? null : pos); if (plcEl) connectSwitch(d, plcById(plcEl.dataset.plc)); return; }
      const swEl = el && el.closest('[data-sw]');
      const dev = newFieldDevice(tdd, pos);
      if (swEl && tdd.iface.tcp) { const m = switchMaster(switchById(swEl.dataset.sw)); if (m) { dev.pos = null; connectField(dev, m, 'eth'); } return; }
      if (plcEl) { dev.pos = null; connectField(dev, plcById(plcEl.dataset.plc)); }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  // élő állapot a vásznon és a tulajdonságokban (az aktív PLC memóriaképéből: szimulátor vagy online megfigyelés)
  function updateNetLive() {
    if (S.active !== 'net') return;
    const mem = S.project ? memNow() : null;
    const sim = S.target === 'sim';
    $$('[data-fdst]').forEach((el) => {
      const d = fieldById(el.dataset.fdst);
      const tdd = d && T.findTdd(S.sol, d.tdd);
      const sa = d && tdd ? T.fieldStatusAddrs(d, tdd)[0] : '';
      const a = sa ? T.parseAddress(sa) : null;
      let cls = '', tip = 'nincs adat (megfigyelés vagy szimulátor kell)';
      const card = el.closest('.nv-fd'), fl = d && simDevs.get(d.id); if (card) card.classList.toggle('flash', !!(fl && fl.flash > performance.now()));
      if (d && d.master && S.project && d.master === S.project.id && mem && a) {
        const v = mem[0][a.offset];
        const dead = sim && !T.SIM_DEVS[d.tdd] && !gyarDrives(d);
        cls = dead ? 'sim' : v === 0 ? 'ok' : v === 0xFF ? '' : 'bad';
        tip = (dead ? 'Szimulátor – a Modbus nem fut, az érték kézzel állítható (Online eszközök). ' : gyarDrives(d) ? 'Táltos Gyár. ' : sim ? 'Szimulált eszköz. ' : '') + 'Állapot: ' + T.mbStatusText(v);
        const pr = tdd.station && stationProblems(d); if (pr && pr.length) { cls = v ? 'bad' : 'diag'; tip = pr.join('\n'); }
      }
      el.className = 'fd-st ' + cls; el.title = tip;
    });
    $$('[data-stdiag]').forEach((el) => { const d = fieldById(el.dataset.stdiag), p = (d && stationProblems(d)) || [], k = p.join('|'); if (el.dataset.k === k) return; el.dataset.k = k; el.replaceChildren(...p.map((t) => h('li', { class: 'err' }, t))); });
    $$('[data-pnst]').forEach((el) => {
      const d = panelById(el.dataset.pnst);
      const a = d && d.statusAddr ? T.parseAddress(d.statusAddr) : null;
      let cls = '', tip = 'nincs adat (megfigyelés vagy szimulátor kell)';
      if (d && d.master && S.project && d.master === S.project.id && mem && a) {
        const v = mem[0][a.offset];
        cls = sim ? 'sim' : v === 0 ? 'ok' : v === 0xFF ? '' : 'bad';
        tip = (sim ? 'Szimulátor – a panellel nincs adatcsere. ' : '') + 'Állapot: ' + T.mbStatusText(v);
      }
      el.className = 'fd-st ' + cls; el.title = tip;
    });
    $$('[data-lkst]').forEach((el) => {
      const sp = plcById(el.dataset.lkst), L = sp ? T.mbLinkOf(sp.device) : null;
      const a = L && L.statusAddr ? T.parseAddress(L.statusAddr) : null;
      let cls = '', tip = 'a master megfigyelése vagy szimulátora kell';
      if (L && L.master && S.project && L.master === S.project.id && mem && a) { const v = mem[0][a.offset]; cls = v === 0 ? 'ok' : v === 0xFF ? '' : 'bad'; tip = (sim ? 'Szimulátor: ' : '') + 'Állapot: ' + T.mbStatusText(v); }
      el.className = 'fd-st ' + cls; el.title = tip;
    });
    $$('[data-simdev]').forEach((el) => {
      const d = fieldById(el.dataset.simdev), x = d && simDevOf(d); if (!x) return;
      const u = x.d.unit, on = Array.from({ length: 16 }, (_, k) => k).filter((k) => x.d.out >> k & 1), num = (v) => Math.round(v).toLocaleString('hu-HU');
      el.textContent = gyarDrives(d) ? 'A Táltos Gyár játssza el: a tápot és az engedélyező jelet a fal vezetékei adják.' : !x.power ? 'Nincs táp, nem válaszol.' : x.d.kind === 'io' ? (x.d.stop ? 'A PLC STOP-ban van. ' : '') + 'Bekapcsolt kimenetek: ' + (on.length ? on.map((k) => 'DQ' + k).join(', ') : 'egy sem') + (!x.power || x.en ? '' : ' · nincs terhelési táp') + (x.d.late ? ' · nem érkezik kimeneti adat' : '') : `Alapjel ${num(x.d.set)} ${u} · teljesítmény ${num(x.d.out)} ${u}` + (x.d.late ? ' · nem érkezik alapjel' : '');
    });
    $$('[data-fdv]').forEach((el) => {
      const [addr, type, scale, unit, offs] = el.dataset.fdv.split('|');
      const o = S.project ? T.parseOperand(addr, symCtxFor(null)) : null;
      if (!mem || !o || o.error) { el.textContent = '—'; return; }
      const raw = T.readOperandValue(mem, o);
      const sc = +scale, of = +offs || 0;
      el.textContent = T.formatValue(raw, o.type) + (sc !== 1 || of ? ' → ' + Math.fround(Math.fround(raw) * Math.fround(sc) + Math.fround(of)).toLocaleString('hu-HU', { maximumFractionDigits: 3 }) : '') + (unit ? ' ' + unit : '');
    });
  }
  // tulajdonságok (TIA: Inspector) – a kijelölt eszköz, kapcsolat vagy PLC-port
  function netProps() {
    const s = S.netSel;
    const box = h('div', { class: 'nv-props', id: 'nv-props' });
    if (!s) { box.append(h('div', { class: 'hint' }, 'Jelölj ki egy eszközt vagy kapcsolatot a tulajdonságaihoz. Új Modbus-eszköz: húzd be a jobb oldali katalógusból. Saját eszközhöz az „Eszközleíró-szerkesztő…”-vel adatlapból készíthetsz leírót.')); return box; }
    if (s.kind === 'plc') {
      const p = plcById(s.id);
      const m = busOf(p);
      const devs = fieldDevs().filter((d) => d.master === p.id);
      const ctx = T.plcContext(S.sol, p);
      const manual = p.device.modbus && p.device.modbus.enabled ? (p.device.modbus.items || []).length : 0;
      const setB = (f, v) => mutate(() => { p.device.modbus = Object.assign(busOf(p), p.device.modbus || {}, { [f]: v }); });
      const prof = T.PROFILES[p.device.profile] || T.PROFILES['esp32c6-supermini'];
      box.append(netIfSection(p));
      const gsel = (cur, f, none) => h('select', { 'data-bus': f, onchange: (e) => setB(f, e.target.value === '' ? null : +e.target.value) }, (none ? [h('option', { value: '', selected: cur === null || cur === undefined || +cur < 0 }, 'nincs – automatikus irányváltású modul')] : []).concat(prof.gpios.map((g) => h('option', { value: g, selected: cur !== null && cur !== undefined && +cur === g }, 'GPIO' + g))));
      box.append(h('h4', {}, `${p.device.name} – RS485-port (Modbus RTU master)`),
        h('div', { class: 'devform' },
          ...(prof.virtual ? [] : [h('label', {}, 'TX / RX láb'), h('span', { class: 'i2c-pins' }, gsel(m.tx, 'tx'), gsel(m.rx, 'rx')),
            h('label', {}, 'DE láb'), gsel(m.de, 'de', true)]),
          h('label', {}, 'Sebesség / formátum'), h('span', { class: 'i2c-pins' },
            h('select', { 'data-bus': 'baud', onchange: (e) => setB('baud', +e.target.value) }, T.MB_BAUDS.map((b) => h('option', { value: b, selected: +m.baud === b }, b + ' baud'))),
            h('select', { onchange: (e) => setB('format', e.target.value) }, T.MB_FORMATS.map((f) => h('option', { value: f, selected: m.format === f }, f)))),
          h('label', {}, 'Válasz időtúllépés (ms)'), h('input', { type: 'number', min: 20, max: 5000, value: m.timeoutMs, onchange: (e) => setB('timeoutMs', Math.max(20, Math.min(5000, +e.target.value || 300))) })),
        h('p', { class: 'hint' }, `A buszon: ${devs.length} eszköz (${ctx.fieldItems.length} lekérdezés)` + (manual ? ` + ${manual} kézi tétel az Eszközkonfigurációban` : '') + ' · legfeljebb 16 lekérdezés. Egy buszon minden eszköz ugyanazzal a sebességgel és keretformátummal megy, és mindegyiknek más slave-címe van.'),
        h('div', { class: 'nv-btns' },
          h('button', { class: 'btn', onclick: () => { activatePlc(p.id, true); openTab('device'); } }, 'Eszközkonfiguráció megnyitása'),
          busMembers(p.id).length ? h('button', { class: 'btn', onclick: () => deleteBus(p.id) }, 'RS485-hálózat törlése…') : null,
          h('button', { class: 'btn warn', id: 'nv-plc-del', onclick: () => deleteDevice(p, 'plc') }, 'PLC törlése a projektből…')));
      return box;
    }
    if (s.kind === 'bus') {
      const p = plcById(s.id), list = busMembers(s.id);
      box.append(h('h4', {}, `Hálózat: Modbus RTU (RS485) · ${p ? p.device.name : '?'}`),
        h('p', { class: 'hint' }, `A buszon: ${list.map((d) => d.name).join(', ') || 'nincs eszköz'}. A kijelölt hálózat a Delete billentyűvel vagy a gombbal törölhető: minden eszköz leválik róla, de a vásznon és a PLC-változók között megmarad.`),
        h('button', { class: 'btn warn', id: 'nv-bus-del', onclick: () => deleteBus(s.id) }, 'Hálózat törlése'));
      return box;
    }
    if (s.kind === 'subnet') {
      const sn = T.subnetById(S.sol, s.id), list = T.subnetMembers(S.sol, s.id);
      box.append(h('h4', {}, `Alhálózat: ${sn.name} (TáltosNet – Ethernet/WiFi)`),
        h('div', { class: 'devform' }, h('label', {}, 'Név'), h('input', { 'data-subnet-name': sn.id, value: sn.name, onchange: (e) => { const v = e.target.value.trim(); if (!v) { renderEditor(); return; } mutate(() => { sn.name = v; }); } })),
        h('table', { class: 'grid', id: 'nv-subnet-tab' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Eszköz'), h('th', {}, 'Eszköznév'), h('th', {}, 'IP-cím'), h('th', {}, 'Maszk'), h('th', {}, 'Router'))),
          h('tbody', {}, list.map((p) => { const n = T.netIfOf(p.device); return h('tr', {}, h('td', {}, p.device.name), h('td', {}, p.device.host),
            h('td', {}, n.ipMode === 'project' ? n.ip : 'az eszközön'), h('td', {}, n.ipMode === 'project' ? n.mask : '—'), h('td', {}, n.ipMode === 'project' && n.gwOn ? n.gw : '—')); })
            .concat(fieldDevs().concat(panelDevs()).filter((d) => d.conn !== 'rtu' && list.some((p) => p.id === d.master)).map((d) => h('tr', {}, h('td', {}, d.name), h('td', {}, d.host || '—'), h('td', {}, d.ip || 'névfeloldással'), h('td', {}, '—'), h('td', {}, '—'))),
              T.switchesOf(S.sol, sn.id).map((d) => h('tr', {}, h('td', {}, d.name), h('td', { colspan: 4 }, T.SWITCH_MODELS[d.model].name)))))),
        ...[T.switchProblem(S.sol, sn.id)].filter(Boolean).map((m) => h('p', { class: 'cat-warn', id: 'nv-subnet-warn' }, m[0].toUpperCase() + m.slice(1))),
        h('p', { class: 'hint' }, 'Egy PLC-t a tulajdonságainál (TáltosNet-interfész → Alhálózat) kötsz az alhálózathoz; két PLC WiFi-portját összehúzva a kapcsolat is ide kerül. Ugyanabban az alhálózatban minden címnek különbözőnek kell lennie.'),
        h('button', { class: 'btn warn', id: 'nv-subnet-del', onclick: () => deleteSubnet(sn.id) }, 'Alhálózat törlése'));
      return box;
    }
    if (s.kind === 'link') { linkProps(box, plcById(s.id)); return box; }
    if (s.kind === 'pgc') { pgConnProps(box, pgConnOfSel(s)); return box; }
    if (s.kind === 'sw') {
      const d = switchById(s.id), sn = T.subnetById(S.sol, d.subnet), bad = sn ? T.switchProblem(S.sol, d.subnet) : '', used = sn ? T.wiredMembers(S.sol, d.subnet) : [];
      box.append(h('h4', {}, `${d.name} – ${T.SWITCH_MODELS[d.model].name}`),
        h('div', { class: 'devform' },
          h('label', {}, 'Név'), h('input', { 'data-swp': 'name', value: d.name, maxlength: 24, onchange: (e) => { const n = e.target.value.trim(); if (!n || !DEV_NAME_RE.test(n) || deviceNameTaken(n, d)) { toast('Érvénytelen vagy foglalt név.', 'err'); renderEditor(); return; } mutate(() => { d.name = n; }); } }),
          h('label', {}, 'Típus'), h('select', { 'data-swp': 'model', onchange: (e) => mutate(() => { d.model = e.target.value; }) }, Object.entries(T.SWITCH_MODELS).map(([k, m]) => h('option', { value: k, selected: d.model === k }, m.name))),
          h('label', {}, 'Alhálózat'), h('select', { 'data-swp': 'subnet', onchange: (e) => mutate(() => { d.subnet = e.target.value; }) }, h('option', { value: '', selected: !sn }, 'nincs bekötve'), T.subnetsOf(S.sol).map((x) => h('option', { value: x.id, selected: x === sn }, x.name))),
          h('label', {}, 'Rákötött eszközök'), h('span', { 'data-swp': 'used' }, used.length ? `${used.length}: ${used.join(', ')}` : '—')),
        bad ? h('p', { class: 'cat-warn' }, bad[0].toUpperCase() + bad.slice(1)) : h('p', { class: 'hint' }, 'A switch az alhálózat Ethernet-eszközeit köti össze, beállítani és a programban kezelni nem kell.'),
        h('div', { class: 'nv-btns' }, h('button', { class: 'btn warn', id: 'nv-sw-del', onclick: () => deleteSwitch(d) }, 'Törlés a projektből…')));
      return box;
    }
    if (s.kind === 'pnl' || s.kind === 'pwire') { panelProps(box, panelById(s.id), s.kind === 'pwire'); return box; }
    const d = fieldById(s.id);
    const tdd = T.findTdd(S.sol, d.tdd);
    const master = d.master ? plcById(d.master) : null;
    if (s.kind === 'wire') {
      box.append(h('h4', {}, `Kapcsolat: ${d.name} ↔ ${master ? master.device.name : '?'} (${d.conn === 'eth' ? 'Ethernet, Modbus TCP' : 'RS485, Modbus RTU'})`),
        h('p', { class: 'hint' }, 'A kijelölt kapcsolat a Delete billentyűvel vagy a gombbal bontható. Az eszköz a vásznon marad, a PLC-változói is megmaradnak.'),
        h('button', { class: 'btn', id: 'nv-unlink', onclick: () => disconnectField(d) }, 'Kapcsolat bontása'));
      return box;
    }
    const set = (f, v) => mutate(() => { d[f] = v; });
    const errs = fieldDevErrors(d), eth = d.conn === 'eth', simx = simDevOf(d);
    const sz = tdd ? Object.assign(T.tddIoSize(tdd), { requests: T.fieldStatusCount(d, tdd) }) : null;
    const scaledList = tdd ? T.fieldScaledPoints(d, tdd) : [];
    const readPts = tdd ? T.fieldPointAddrs(d, tdd).filter((x) => x.area === 'I' && !Array.isArray(x.point.bits)) : [];
    const nScaled = scaledList.length;
    const setScale = (pt, f, v) => changeField(d, () => {
      d.scaling = d.scaling || {};
      d.scaling[pt.name] = Object.assign(T.fieldScaleOf(d, pt), d.scaling[pt.name] || {}, { [f]: v });
    });
    const numIn = (pt, f, cur, title) => h('input', { class: 'nv-sc', 'data-fsc': pt.name + '|' + f, value: String(cur).replace('.', ','), title,
      onchange: (e) => { const v = +String(e.target.value).trim().replace(',', '.'); if (!isFinite(v) || (f === 'mul' && v === 0)) { toast(f === 'mul' ? 'A szorzó szám legyen, és nem lehet 0.' : 'Az eltolás szám legyen.', 'err'); renderEditor(); return; } setScale(pt, f, v); } });
    const setAddr = (f, v) => changeField(d, () => { d[f] = v ? (T.parseAddress(v) || { text: v }).text : ''; });
    const setFlag = (f, v) => changeField(d, () => { if (v) d[f] = true; else delete d[f]; });
    const station = !!(tdd && tdd.station);
    const addrIn = (f, ph) => h('input', { 'data-fdp': f, value: d[f] || '', placeholder: ph, title: d.autoAddr ? 'Automatikus címkiosztás: ütközéskor a Studio áthelyezi.' : 'Kézi cím: a Studio nem mozdítja el (ütközést a fordító jelzi).', onchange: (e) => setAddr(f, e.target.value.trim()) });
    box.append(h('h4', {}, `${d.name} – ${tdd ? tdd.name : 'ismeretlen eszköz'}`),
      h('div', { class: 'nv-pcols' },
        h('div', {},
          h('div', { class: 'devform' },
            h('label', {}, 'Név'), h('input', { 'data-fdp': 'name', value: d.name, maxlength: 24, onchange: (e) => { const n = e.target.value.trim(); if (!n || !DEV_NAME_RE.test(n) || deviceNameTaken(n, d)) { toast('Érvénytelen vagy foglalt név.', 'err'); renderEditor(); return; } changeField(d, () => { renameHwConst(d.name, n); d.name = n; if (station && d.hostAuto) d.host = T.stationNameFor(n); }); } }),
            h('label', { title: 'A programban ezzel az azonosítóval hivatkozol az eszközre (rendszerállandó, HW_IO).' }, 'Hardverazonosító'), h('span', { id: 'nv-hwid' }, h('span', { class: 'mono' }, `${d.hwId || '–'}`), master ? h('button', { class: 'linkbtn', title: 'A PLC-változók Rendszerállandók füle', onclick: () => { activatePlc(master.id, true); S.tagsTab = 'sys'; openTab('tags'); } }, `"${T.hwConstName(d)}"`) : h('span', { class: 'hint' }, ' – a rendszerállandó bekötés után használható')),
            h('label', {}, 'Típus'), h('span', {}, tdd ? `${tdd.model}${tdd.vendor ? ' (' + tdd.vendor + ')' : ''} · leíró: ${tdd.id}` : d.tdd),
            h('label', {}, 'Hálózat'), h('select', { 'data-fdp': 'master', onchange: (e) => { const [id, c] = e.target.value.split('|'); if (id) connectField(d, plcById(id), c || 'rtu'); else disconnectField(d); } },
              h('option', { value: '', selected: !master }, 'nincs bekötve'), plcs().flatMap((p) => [h('option', { value: p.id, selected: master === p && !eth }, `${p.device.name} – RS485 (Modbus RTU)`)].concat(tdd && tdd.iface.tcp ? [h('option', { value: p.id + '|eth', selected: master === p && eth }, `${p.device.name} – Ethernet (Modbus TCP)`)] : []))),
            eth ? h('label', { title: station ? 'Ezt a címet a PLC adja az állomásnak, amikor a neve alapján megtalálta. Az állomáson nem kell beállítani.' : 'Az eszköz fix IP-címe. Ugyanezt kell beállítani az eszközön (a Gyakorlófalon az elem beállításai közt).' }, station ? 'IP-cím (a PLC adja)' : 'IP-cím') : null,
            eth ? h('input', { 'data-fdp': 'ip', value: d.ip, placeholder: '192.168.0.11', onchange: (e) => { const v = e.target.value.trim(); if (!T.IPV4_RE.test(v)) { toast('Érvénytelen IP-cím.', 'err'); renderEditor(); return; } changeField(d, () => { d.ip = v; }); } }) : null,
            eth ? null : h('label', { title: 'Az eszköz Modbus-címe a buszon. Gyárilag ' + (tdd ? tdd.iface.slave : 1) + ' – ha több egyforma eszköz van, előbb az eszközön kell átírni.' }, 'Slave-cím'),
            eth ? null : h('input', { 'data-fdp': 'slave', type: 'number', min: 1, max: 247, value: d.slave, onchange: (e) => set('slave', Math.max(1, Math.min(247, Math.round(+e.target.value) || 1))) }),
            ...(station ? stationForm(d) : []),
            h('label', {}, station ? 'Frissítési idő (ms)' : 'Lekérdezés (ms)'), h('input', { 'data-fdp': 'periodMs', type: 'number', min: 50, max: 60000, step: 50, value: d.periodMs, onchange: (e) => set('periodMs', Math.max(50, Math.min(60000, Math.round(+e.target.value) || 1000))) }),
            ...(station ? stationWdRows(d) : []),
            sz && sz.iBytes ? h('label', { title: 'Az olvasott adatpontok egymás után, innen kezdve kerülnek az I-területre (mint a TIA I-címei).' }, `Bemeneti kezdőcím (${sz.iBytes} bájt)`) : null,
            sz && sz.iBytes ? addrIn('iAddr', '%IW20') : null,
            sz && sz.qBytes ? h('label', {}, `Kimeneti kezdőcím (${sz.qBytes} bájt)`) : null,
            sz && sz.qBytes ? addrIn('qAddr', '%QW10') : null,
            master ? h('label', { title: 'Alapból te adod meg a bemeneti/kimeneti kezdőcímet (új eszköznél a Studio az első szabad helyet ajánlja). Bejelölve a Studio osztja ki őket, és ütközéskor áthelyezi (a PLC-változók követik).' }, 'Címzés') : null,
            master ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-fdp': 'autoAddr', checked: !!d.autoAddr, onchange: (e) => setFlag('autoAddr', e.target.checked) }), ' Automatikus címkiosztás') : null,
            h('label', { title: 'Lekérdezésenként egy bájt: 0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat' }, `Állapotbájt${sz && sz.requests > 1 ? 'ok (' + sz.requests + ')' : ''}`),
            h('span', { 'data-fdaddr': 'st' }, d.statusAddr || '—', d.statusFix ? ' (fix)' : ' (automatikus)'),
            nScaled ? h('label', { title: 'A skálázott (valós) értékek Real típusban, pontonként 4 bájton kerülnek az M-területre. A PLC minden ciklus elején, a program előtt számolja ki őket.' }, `Skálázott értékek (${nScaled * 4} bájt)`) : null,
            nScaled ? h('span', { 'data-fdaddr': 'sc' }, d.scaleAddr || '—', d.scaleFix ? ' (fix)' : ' (automatikus)') : null,
            master ? advBox('fd-' + d.id, 'Haladó: rendszercímek',
              h('p', { class: 'hint', style: { margin: '6px 0' } }, 'Ezeket a címeket a Studio magától osztja ki (az első szabad helyre, ütközéskor áthelyezi, a PLC-változók követik). Csak akkor írd át, ha tényleg kötött helyen kell lenniük.'),
              h('div', { class: 'devform' },
                fixAddrRow({ k: 'data-fdp', v: 'statusAddr' }, `Állapotbájt${sz && sz.requests > 1 ? 'ok' : ''}`, 'Lekérdezésenként egy bájt az I-területen', d.statusAddr, '%IB40', d.statusFix, (v) => setFlag('statusFix', v), (v) => setAddr('statusAddr', v)),
                nScaled ? fixAddrRow({ k: 'data-fdp', v: 'scaleAddr' }, 'Skálázott értékek', 'Kezdőcím (%MD…), pontonként 4 bájt', d.scaleAddr, 'automatikus', d.scaleFix, (v) => setFlag('scaleFix', v), (v) => setAddr('scaleAddr', v)) : null)) : null),
          station && master ? h('ul', { class: 'nv-errs nv-diag', 'data-stdiag': d.id }) : null,
          errs.length ? h('ul', { class: 'nv-errs' }, errs.map((e) => h('li', { class: e.err ? 'err' : 'warn' }, e.msg))) : master ? h('p', { class: 'ok-line' }, '✓ Rendben – a fordításkor ' + (sz ? sz.requests : 0) + ' Modbus-lekérdezés lesz belőle.') : null,
          h('div', { class: 'nv-btns' },
            master ? h('button', { class: 'btn', id: 'nv-fd-assign', title: 'Egyszeri kiosztás: a bemeneti/kimeneti kezdőcímet és a rendszercímeket az első szabad helyre teszi.', onclick: () => changeField(d, () => { T.assignFieldAddrs(S.sol, master, d); }) }, 'Szabad címek kiosztása most') : null,
            master && station && eth ? h('button', { class: 'btn pri', id: 'nv-name-assign', title: 'Az állomásba beírja a projektben beállított eszköznevet. Enélkül a PLC nem találja meg.', onclick: () => stationNameDialog(d) }, 'Eszköznév kiosztása (online)…') : null,
            master && !hasIoRows(tdd) ? h('button', { class: 'btn', id: 'nv-tags', title: 'Minden adatponthoz és állapotbithez felvesz egy PLC-változót, az eszköz nevéből képzett névvel.', onclick: () => { let n = 0; mutate(() => { n = addFieldTags(d, master); }); toast(n ? `${n} PLC-változó felvéve.` : 'A PLC-változók naprakészek.', 'ok'); } }, 'PLC-változók létrehozása') : null,
            tdd ? h('button', { class: 'btn', onclick: () => openTddEditor(tdd, true) }, 'Leíró megnyitása a szerkesztőben') : null,
            tdd && DEV_DOC[tdd.id] ? h('button', { class: 'btn', id: 'nv-komm-doc', title: 'Regiszterek, állapotszó, hibakódok, bekötés, és hogyan írj hozzá saját FB-t', onclick: () => openDoc('eszkozkomm', DEV_DOC[tdd.id]) }, 'Kommunikációs leírás…') : null,
            tdd && tdd.id === 'taltos-io-n' && !practice() ? h('button', { class: 'btn', id: 'nv-io-fw', title: 'A Táltos IO-N firmware az Arduino Unóra / Nanóra, USB-n (Arduino IDE nélkül).', onclick: () => ioFirmware(d) }, 'Firmware feltöltése (USB)…') : null,
            tdd && tdd.id === 'taltos-io-n' && !practice() ? h('button', { class: 'btn', id: 'nv-io-setup', title: 'Slave-cím, sebesség, felügyeleti idő beírása a modulba és élő I/O-próba, USB-n.', onclick: () => ioSetup(d) }, 'Beállítás és I/O-próba (USB)…') : null,
            master ? h('button', { class: 'btn', id: 'nv-fd-unlink', title: 'Az eszköz leválik a PLC RS485-buszáról, de a projektben (a vásznon) megmarad.', onclick: () => disconnectField(d) }, 'Leválasztás a hálózatról') : null,
            h('button', { class: 'btn warn', id: 'nv-fd-del', onclick: () => deleteField(d) }, 'Törlés a projektből…'))),
        tdd ? h('div', {},
          sortT(h('table', { class: 'grid nv-pts' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Adatpont'), h('th', {}, 'Modbus'), h('th', {}, 'Típus'), h('th', {}, 'PLC-cím'), h('th', {}, 'PLC-változó'), h('th', {}, 'Érték'))),
            h('tbody', {}, T.fieldPointAddrs(d, tdd).map((x) => {
              const pt = x.point, sc = x.area === 'I' ? T.fieldScaleOf(d, pt) : null, sp = sc && sc.on ? scaledList.find((y) => y.index === x.index) : null;
              const shown = sp && sp.out ? sp.out : x.addr;
              return h('tr', {}, h('td', {}, pt.label), h('td', { class: 'mono' }, `${String(pt.fc).padStart(2, '0')} · ${pt.reg}`), h('td', {}, sp ? pt.type + ' → Real' : pt.type),
                h('td', { class: 'mono' }, master ? (sp && sp.out ? `${x.addr} → ${sp.out}` : x.addr) : '—'),
                h('td', {}, master && shown ? ioTagIn(master, shown, sp && sp.out ? 'Real' : pt.type) : '—'),
                h('td', { class: 'mono', 'data-fdv': master ? `${x.addr}|${pt.type}|${sp ? sp.mul : 1}|${pt.unit}|${sp ? sp.off : 0}` : '' }, '—'));
            }).concat(master ? T.fieldStatusAddrs(d, tdd).filter(Boolean).map((a, k, all) => h('tr', {}, h('td', { title: '0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat' }, 'Állapotbájt' + (all.length > 1 ? ' ' + (k + 1) : '')), h('td', {}, '—'), h('td', {}, 'Byte'), h('td', { class: 'mono' }, a), h('td', {}, ioTagIn(master, a, 'Byte')), h('td', { class: 'mono', 'data-fdv': `${a}|Byte|1||0` }, '—'))) : []))), 'pts:' + d.id, { live: 'Érték' }),
          readPts.length ? h('table', { class: 'grid nv-pts nv-scale', id: 'nv-scale' },
            h('thead', {}, h('tr', {}, h('th', { colspan: 2, title: 'A PLC minden ciklus elején, a program előtt kiszámolja: valós érték = nyers × szorzó + eltolás (Real, az M-területen). A PLC-változó ezt kapja, a nyers érték „_Nyers” végű változó lesz.' }, 'Skálázás (valós érték)'), h('th', {}, '× szorzó'), h('th', {}, '+ eltolás'))),
            h('tbody', {}, readPts.map((x) => {
              const pt = x.point, sc = T.fieldScaleOf(d, pt);
              return h('tr', {},
                h('td', {}, h('input', { type: 'checkbox', 'data-fsc': pt.name + '|on', checked: sc.on, title: 'Skálázás be/ki', onchange: (e) => setScale(pt, 'on', e.target.checked) })),
                h('td', {}, pt.label + (pt.unit ? ` [${pt.unit}]` : '')),
                h('td', {}, sc.on ? numIn(pt, 'mul', sc.mul, 'Szorzó (pl. 0,1: a 235-ös nyers érték 23,5 lesz)') : h('span', { class: 'hint' }, 'nyers érték')),
                h('td', {}, sc.on ? numIn(pt, 'off', sc.off, 'Eltolás (nullpont-korrekció), a mértékegységben') : null));
            }))) : null,
          simx ? h('div', { class: 'nv-sim', id: 'nv-sim' }, h('b', {}, 'Szimuláció: '),
            h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-simin': 'power', checked: simx.power, onchange: (e) => { simx.power = e.target.checked; } }), ' 24 V táp'),
            h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-simin': 'en', checked: simx.en, onchange: (e) => { simx.en = e.target.checked; } }), simx.d.kind === 'io' ? ' Terhelési táp (2L+)' : ' Engedélyező jel (EN)'),
            simx.d.kind === 'io' ? h('div', { class: 'nv-di' }, h('span', {}, 'Bemenetek:'), Array.from({ length: 16 }, (_, k) => h('label', { class: 'chk', title: 'DI' + k }, h('input', { type: 'checkbox', 'data-simdi': k, checked: !!(simx.di >> k & 1), onchange: (e) => { simx.di = e.target.checked ? simx.di | 1 << k : simx.di & ~(1 << k); } }), ' ' + k))) : null,
            simx.d.kind === 'io' ? h('label', { title: 'Zárlatos kimenet szimulálása' }, 'Zárlat: ', h('select', { 'data-simin': 'short', onchange: (e) => { simx.short = +e.target.value; } }, h('option', { value: 0 }, 'nincs'), Array.from({ length: 16 }, (_, k) => h('option', { value: 1 << k, selected: simx.short === 1 << k }, 'DQ' + k)))) : null,
            h('span', { 'data-simdev': d.id }, '')) : null,
          (tdd.blocks || []).length ? h('p', { class: 'hint', id: 'nv-blocks' }, h('b', {}, 'Funkcióblokk: '), tdd.blocks.map((b) => b.name).join(', '), ' – az Utasítások kártya „Eszközök funkcióblokkjai” csoportjából húzhatod a programba.') : null,
          ...(hasIoRows(tdd) ? [advBox('fdm-' + d.id, 'Modbus-keretek, műszaki adatok', ...frames(d, tdd, eth))] : frames(d, tdd, eth))) : null),
      tdd && master ? ioChannels(d, tdd, master) : null);
    return box;
  }

  // mintakeretek és adatlap
  const frames = (d, tdd, eth) => [
    h('div', { class: 'nv-frames' }, h('b', {}, 'A PLC így kérdezi le: '), T.tddRequests(tdd).map((r) => eth ? h('code', { title: 'Modbus TCP: 2 bájt sorszám, 2 bájt protokoll (0), 2 bájt hossz, egységazonosító, utána ugyanaz a kérés, mint RS485-ön, CRC nélkül' }, '00 01 00 00 00 06 ' + T.modbusFrameHex(1, r.fc, r.reg, r.write ? 0 : r.qty).slice(0, -6)) : h('code', { title: `${d.slave} = slave-cím · ${String(r.fc).padStart(2, '0')} = funkció · ${r.reg} = kezdőregiszter · ${r.write ? 'érték' : r.qty + ' regiszter'} · utolsó két bájt = CRC` }, T.modbusFrameHex(d.slave, r.fc, r.reg, r.write ? 0 : r.qty)))),
    tdd.specs.length ? h('div', { class: 'kv cat-specs' }, tdd.specs.flatMap(([k, v]) => [h('span', {}, k), h('span', {}, v)])) : null].filter(Boolean);

  // ---- I/O-változók a hálózati nézetben (0.32.0) ----
  // névmező egy I/O-címhez; Enter / Le: a következő csatorna, több soros beillesztés: a nevek lefelé töltődnek
  function ioTagIn(plc, addr, type) {
    const t = tagAt(plc, addr), key = (el) => [...$('#nv-props').querySelectorAll('[data-iot]')].indexOf(el);
    const go = (el, by) => { const all = [...$('#nv-props').querySelectorAll('[data-iot]')], q = all[key(el) + by]; if (q) { q.focus(); q.select(); } else el.blur(); };
    const put = (el, a, ty, v) => { let ok = true; mutate(() => { ok = setIoTag(plc, a, ty, v); }, { render: false }); const x = tagAt(plc, a); el.value = x ? x.name : ''; return ok; };
    return h('input', { class: 'nv-iot', 'data-iot': addr, 'data-iotype': type, value: t ? t.name : '', placeholder: 'név', title: t && t.comment ? t.comment : `PLC-változó a(z) ${addr} címhez. Üresen hagyva nincs változó.`, 'aria-label': addr + ' PLC-változója', spellcheck: 'false',
      onchange: (e) => put(e.target, addr, type, e.target.value),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); go(e.target, 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); go(e.target, -1); } else if (e.key === 'Escape') { const x = tagAt(plc, addr); e.target.value = x ? x.name : ''; } },
      onpaste: (e) => {
        const rows = String((e.clipboardData && e.clipboardData.getData('text')) || '').replace(/\r/g, '').replace(/\n+$/, '').split('\n'); if (rows.length < 2) return; e.preventDefault();
        const tab = e.target.closest('tbody'), all = [...tab.querySelectorAll('[data-iot]')], at = all.indexOf(e.target);
        mutate(() => rows.forEach((r, k) => { const el = all[at + k]; if (el) setIoTag(plc, el.dataset.iot, el.dataset.iotype, r.split('\t')[0]); }), { render: false });
        all.forEach((el) => { const x = tagAt(plc, el.dataset.iot); el.value = x ? x.name : ''; });
      } });
  }
  const isIoPoint = (tdd, pt) => Array.isArray(pt.bits) && pt.bits.length >= 8;
  const hasIoRows = (tdd) => tdd.points.some((pt) => isIoPoint(tdd, pt));
  // csatornánként egy sor: cím, PLC-változó, élő érték, állomásnál a csatorna beállítása is
  function ioChannels(d, tdd, plc) {
    const st = tdd.station ? T.stationOf(d) : null, setCh = (f, k, v) => mutate(() => { const c = T.stationOf(d); if (k < 0) c[f].fill(v); else c[f][k] = v; d.station = c; });
    const opts = { delay: T.ST_DELAYS.map((x) => (x ? hu(x) + ' ms' : 'nincs')), stop: T.ST_STOP };
    const pick = (f, k, cur) => h('select', { 'data-stch': f + '|' + k, onchange: (e) => { if (e.target.value !== '') setCh(f, k, +e.target.value); } }, k < 0 && cur < 0 ? h('option', { value: '', selected: true }, 'csatornánként eltérő') : null, opts[f].map((t, i) => h('option', { value: i, selected: i === cur }, t)));
    const table = (x) => {
      const a = T.parseAddress(x.addr); if (!a) return null; const pt = x.point, f = !st ? '' : x.area === 'Q' ? 'stop' : isIoPoint(tdd, pt) ? 'delay' : '', all = f && st[f].every((v) => v === st[f][0]) ? st[f][0] : -1;
      return sortT(h('table', { class: 'grid nv-pts nv-ch', 'data-ioch': pt.name },
        h('thead', {}, h('tr', {}, h('th', {}, x.area === 'Q' ? 'Kimenet' : isIoPoint(tdd, pt) ? 'Bemenet' : pt.label), h('th', {}, 'Cím'), h('th', {}, 'PLC-változó'), f ? h('th', { title: f === 'stop' ? 'Mit tegyen a kimenet, ha a PLC STOP-ba megy, vagy megszakad a kapcsolat' : 'Ennél rövidebb jelet a bemenet nem vesz észre (zavar- és pergésszűrés)' }, f === 'stop' ? 'Reakció CPU STOP-ra' : 'Bemeneti késleltetés') : null, h('th', {}, 'Érték'))),
        h('tbody', {}, f ? h('tr', { class: 'nv-all' }, h('td', { colspan: 3 }, 'Minden csatorna'), h('td', {}, pick(f, -1, all)), h('td', {})) : null,
          pt.bits.map((bn, k) => { if (!bn) return null; const ad = `%${x.area}${a.offset + (k >> 3)}.${k & 7}`; return h('tr', {}, h('td', {}, bn), h('td', { class: 'mono' }, ad), h('td', {}, ioTagIn(plc, ad, 'Bool')), f ? h('td', {}, pick(f, k, st[f][k])) : null, h('td', { class: 'mono', 'data-fdv': `${ad}|Bool|1||0` }, '—')); }))), 'io:' + d.id + ':' + pt.name, { live: 'Érték' });
    };
    const pts = T.fieldPointAddrs(d, tdd).filter((x) => Array.isArray(x.point.bits) && x.point.type === 'Word' && x.addr), io = pts.filter((x) => isIoPoint(tdd, x.point)), rest = pts.filter((x) => io.indexOf(x) < 0);
    return h('div', {}, io.length ? h('h4', { class: 'nv-ioh' }, 'I/O-változók') : null, io.length ? h('p', { class: 'hint' }, 'Annak a csatornának adj nevet, amelyiket használod: ebből lesz a PLC-változó, és ugyanaz jelenik meg a PLC-változók táblájában. Több nevet táblázatkezelőből egyszerre is beilleszthetsz.') : null, io.length ? h('div', { class: 'nv-iot2' }, io.map(table)) : null,
      rest.length ? advBox('fdb-' + d.id, 'Állapotbitek', h('div', { class: 'nv-iot2' }, rest.map(table))) : null);
  }
  const hu = (v) => String(v).replace('.', ',');
  // ---- Távoli I/O-állomás: eszköznév, felügyelet, diagnosztika ----
  function stationForm(d) {
    if (d.conn !== 'eth') return [];
    return [h('label', { title: 'A PLC a hálózaton ezen a néven keresi az állomást. A nevet az állomásba is be kell írni: „Eszköznév kiosztása (online)…”.' }, 'Eszköznév'),
      h('span', { class: 'nif-name' }, h('input', { 'data-fdp': 'host', value: d.host, maxlength: 32, disabled: !!d.hostAuto, onchange: (e) => { const v = e.target.value.trim().toLowerCase(); if (!T.HOST_RE.test(v)) { toast('Az eszköznévben kisbetű, szám és kötőjel lehet, legfeljebb 32 karakter.', 'err'); renderEditor(); return; } mutate(() => { d.host = v; }); } }),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-fdp': 'hostAuto', checked: !!d.hostAuto, onchange: (e) => mutate(() => { d.hostAuto = e.target.checked; if (d.hostAuto) d.host = T.stationNameFor(d.name); }) }), ' az eszköz nevéből'))];
  }
  function stationWdRows(d) {
    const c = T.stationOf(d), set = (f, v) => mutate(() => { d.station = Object.assign(T.stationOf(d), { [f]: v }); }), wd = T.stationWdMs(d), raw = d.periodMs * c.miss;
    return [h('label', { title: 'Ennyi egymás utáni frissítés maradhat el, mielőtt az állomás és a PLC is kiesettnek veszi a kapcsolatot.' }, 'Elfogadott kimaradó frissítés'), h('input', { 'data-fdp': 'miss', type: 'number', min: 1, max: 255, value: c.miss, onchange: (e) => set('miss', Math.max(1, Math.min(255, Math.round(+e.target.value) || 3))) }),
      h('label', { title: 'Frissítési idő × elfogadott kimaradó frissítés. Ha ennyi ideig nincs kapcsolat, a kimenetek a beállított STOP-reakciót veszik fel, a bemenetek a PLC-ben 0-k.' }, 'Felügyeleti idő'), h('span', { 'data-fdaddr': 'wd' }, `${wd} ms` + (raw < wd ? ` (a szimulációban legalább ${T.ST_WD_MIN} ms)` : '')),
      h('label', { title: 'A bejelölt hibát az állomás jelenti: látszik a hálózati nézetben és a naplóban. Alapból ki van kapcsolva.' }, 'Diagnosztika'), h('span', { class: 'nv-dg' }, T.ST_DIAG.map((t, k) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-stdg': k, checked: c.diag[k], onchange: (e) => { const g = c.diag.slice(); g[k] = e.target.checked; set('diag', g); } }), ' ' + t)))];
  }
  // a PLC hálózatán most elérhető állomások: a Táltos Gyár gépén lévők, nélküle a Studio szimulált állomásai
  function stationsOn(plcId) {
    const l = GY && GY.linkOf(plcId), g = l && l.stations;
    if (g && (g.length || fieldDevs().some((d) => d.master === plcId && gyarDrives(d)))) return g.map((x) => Object.assign({ gyar: true }, x));
    return fieldDevs().filter((d) => d.master === plcId && d.phys && T.findTdd(S.sol, d.tdd).station).map((d) => {
      const x = simDevOf(d), v = x.d; return { id: d.id, label: d.name, eth: d.conn === 'eth', slave: +d.slave, mac: d.phys.mac, name: d.phys.name, type: T.findTdd(S.sol, d.tdd).model, ip: v.ip, power: x.power, en: x.en, short: v.short, diag: v.par ? v.par.diag : [false, false] };
    });
  }
  const stationOn = (d) => stationsOn(d.master).find((x) => x.power && x.eth === (d.conn === 'eth') && (x.eth ? x.name === d.host || (x.legacy && !x.name && x.ip === d.ip) : x.slave === +d.slave)) || null;
  // az állomás hibái a letöltött konfiguráció szerint; null = nincs mit mondani (nem fut szimulátor, még nincs adat)
  function stationProblems(d) {
    const sim = d.master && S.target === 'sim' && S.sims[d.master], tdd = T.findTdd(S.sol, d.tdd), a = tdd && T.parseAddress(T.fieldStatusAddrs(d, tdd)[0] || '');
    if (!sim || !sim.vm || !sim.vm.header || !a || !(sim.vm.header.stations || []).some((x) => (d.conn === 'eth' ? x.eth && x.ip === d.ip : !x.eth && x.unit === +d.slave))) return null;
    const v = sim.vm.mem[0][a.offset]; if (v === 0xFF) return null; const x = stationOn(d);
    if (v) return [d.conn === 'eth' && !x ? `Nem érhető el: nincs „${d.host}” nevű, bekapcsolt állomás a hálózaton. Ellenőrizd a tápját, és oszd ki neki az eszköznevet.` : `Nem érhető el (${T.mbStatusText(v)}). Ellenőrizd a tápot és a kábelt.`];
    if (!x) return []; const out = [], dq = Array.from({ length: 16 }, (_, k) => k).filter((k) => x.short >> k & 1);
    if (x.diag[0] && !x.en) out.push('Nincs terhelési táp (2L+): a kimenetek feszültségmentesek.');
    if (x.diag[1] && dq.length) out.push(`Zárlat a kimeneten: ${dq.map((k) => 'DQ' + k).join(', ')}.`);
    return out;
  }
  // hiba megjelenése és megszűnése a naplóba (fél másodpercenként)
  const stationSaid = new Map();
  function stationWatch() {
    if (!S.sol) return;
    for (const d of fieldDevs()) {
      const tdd = T.findTdd(S.sol, d.tdd); if (!tdd || !tdd.station) continue;
      const p = stationProblems(d), was = stationSaid.get(d.id) || ''; if (!p) { stationSaid.delete(d.id); continue; }
      const now = p.join(' '); if (now === was) continue; stationSaid.set(d.id, now);
      log(now ? 'err' : 'ok', `${d.name}: ${now || 'a hiba megszűnt, az állomás rendben működik.'}`);
    }
  }
  function flashStation(plcId, x) { if (x.gyar) GY.station(plcId, x.id, 'flash'); else { const d = fieldById(x.id); if (d) simDevOf(d).flash = performance.now() + 4000; } }
  function nameStation(plcId, x, name) { if (x.gyar) GY.station(plcId, x.id, 'name', name); else { const d = fieldById(x.id); if (d) mutate(() => { d.phys.name = name; }); } }
  // Eszköznév kiosztása: a projektben beállított név beírása a hálózaton talált állomásba
  async function stationNameDialog(dev) {
    const plcId = dev.master, list = fieldDevs().filter((d) => d.master === plcId && d.conn === 'eth' && (T.findTdd(S.sol, d.tdd) || {}).station);
    let cur = dev, picked = null, sig = null; const body = h('tbody', {}), info = h('p', { class: 'hint', id: 'sn-info' });
    const btn = (id, t, f, cls) => h('button', { class: 'btn ' + (cls || ''), id, onclick: f }, t), sel = () => stationsOn(plcId).find((x) => x.eth && x.power && x.id === picked);
    const bFlash = btn('sn-flash', 'LED villogtatása', () => { const x = sel(); if (x) flashStation(plcId, x); }), bClear = btn('sn-clear', 'Név törlése', () => { const x = sel(); if (x) { nameStation(plcId, x, ''); draw(); } }),
      bSet = btn('sn-assign', 'Név kiosztása', () => {
        const x = sel(); if (!x) return; const twin = stationsOn(plcId).find((y) => y !== x && y.eth && y.power && y.id !== x.id && y.name === cur.host);
        if (twin) { toast(`Ezt a nevet már egy másik állomás viseli (${twin.label}, ${twin.mac}). Előbb annak töröld a nevét.`, 'err', 7000); return; }
        nameStation(plcId, x, cur.host); log('ok', `Eszköznév kiosztva: ${cur.host} → ${x.label} (${x.mac}).`); draw();
      }, 'pri');
    const draw = () => {
      const all = stationsOn(plcId).filter((x) => x.eth && x.power), state = (x) => (x.name === cur.host ? 'ez az állomás, rendben' : !x.name ? 'nincs eszközneve' : list.some((d) => d.host === x.name) ? 'másik beállított állomás' : 'a projektben nem szereplő név');
      if (!all.some((x) => x.id === picked)) picked = null;
      const now = JSON.stringify([cur.id, cur.host, picked, all.map((x) => [x.id, x.name, x.ip, x.mac, x.label])]); if (now === sig) return; sig = now; body.innerHTML = '';
      body.append(...(all.length ? all.map((x) => h('tr', { 'data-sn': x.id, class: x.id === picked ? 'on' : '', onclick: () => { picked = x.id; draw(); } }, h('td', {}, h('input', { type: 'radio', name: 'sn-pick', checked: x.id === picked, 'aria-label': x.label })), h('td', { class: 'mono' }, x.name || '—'), h('td', { class: 'mono' }, x.ip || '0.0.0.0'), h('td', { class: 'mono' }, x.mac), h('td', {}, x.type), h('td', {}, x.label), h('td', {}, state(x))))
        : [h('tr', {}, h('td', { colspan: 7, class: 'hint' }, 'Most egyetlen állomás sem érhető el. Adj neki 24 V-ot, és kösd a hálózatra.'))]));
      for (const b of [bFlash, bClear, bSet]) b.disabled = !picked;
      info.textContent = all.some((x) => x.gyar) ? 'Az állomások a Táltos Gyár gépén vannak. A LED villogtatásával megkeresheted, melyik melyik.' : 'A Studio saját szimulált állomásai. Ha a Táltos Gyár hajtja a gépet, az ott lévők látszanak itt.';
    };
    const form = h('div', { class: 'devform' }, h('label', {}, 'Beállított állomás'), h('select', { id: 'sn-dev', onchange: (e) => { cur = fieldById(e.target.value); $('#sn-name').textContent = cur.host; draw(); } }, list.map((d) => h('option', { value: d.id, selected: d === dev }, d.name))), h('label', {}, 'Eszköznév'), h('b', { class: 'mono', id: 'sn-name' }, cur.host));
    draw(); const timer = setInterval(draw, 400);
    try { await modal('Eszköznév kiosztása (online)', h('div', {}, form, h('h4', {}, 'Elérhető állomások a hálózaton'), h('table', { class: 'grid', id: 'sn-tab' }, h('thead', {}, h('tr', {}, ['', 'Eszköznév', 'IP-cím', 'MAC-cím', 'Típus', 'Hol van', 'Állapot'].map((t) => h('th', {}, t)))), body), info, h('div', { class: 'nv-btns' }, bFlash, bClear, bSet)), [{ label: 'Bezárás', value: 1 }], { width: '860px' }); } finally { clearInterval(timer); }
    renderEditor();
  }

  // HMI-panel tulajdonságai (az ipari analógia a feliratokban: eszköznév, frissítési idő, felügyeleti idő, elvárt konfiguráció)
  function panelProps(box, d, wire) {
    const master = d.master ? plcById(d.master) : null;
    const m = T.PANEL_MODELS[d.model];
    const rtu = d.conn === 'rtu';
    if (wire) {
      box.append(h('h4', {}, `Kapcsolat: ${master ? master.device.name : '?'} → ${d.name} (${T.PANEL_CONNS[d.conn]})`),
        h('p', { class: 'hint' }, rtu ? 'A PLC a busz mestere: a frissítési időnként lekérdezi a panelt (slave), beírja neki a HMI-változók értékét, és kiolvassa a kezelő írásait.' : 'A PLC a kliens: a panel eszköznevét (vagy IP-címét) feloldva csatlakozik a panel Modbus TCP szerveréhez (502-es port), és a frissítési időnként adatot cserél vele.'),
        h('button', { class: 'btn', id: 'nv-unlink', onclick: () => disconnectPanel(d) }, 'Kapcsolat bontása'));
      return;
    }
    const set = (f, v) => mutate(() => { d[f] = v; });
    let errs = [];
    if (master) {
      let c = master === S.project ? S.compiled : null;
      if (!c) try { c = T.compileProject(master, T.plcContext(S.sol, master)); } catch (e) { c = null; }
      // a panel HMI-hibái a PLC-nek csak figyelmeztetések, a panelnek hibák (nem tölthető le)
      if (c) errs = c.errors.map((e) => Object.assign({ err: true }, e)).concat(c.warnings.map((w) => (w.where === 'hmi' ? Object.assign({ err: true }, w) : w))).filter((e) => e.device === d.id);
    }
    const pc = master && !errs.some((e) => e.err) ? T.compilePanel(S.sol, d, master === S.project ? S.compiled : null) : null;
    const wd = T.panelWdMs(d.periodMs);
    box.append(h('h4', {}, `${d.name} – ${m.name}`),
      h('div', { class: 'nv-pcols' },
        h('div', {},
          h('div', { class: 'devform' },
            h('label', {}, 'Név'), h('input', { 'data-pnp': 'name', value: d.name, maxlength: 24, onchange: (e) => { const n = e.target.value.trim(); if (!n || !DEV_NAME_RE.test(n) || deviceNameTaken(n, d)) { toast('Érvénytelen vagy foglalt név.', 'err'); renderEditor(); return; } set('name', n); } }),
            h('label', {}, 'Vezérlő (PLC)'), h('select', { 'data-pnp': 'master', onchange: (e) => { if (e.target.value) connectPanel(d, plcById(e.target.value), d.conn); else disconnectPanel(d); } },
              h('option', { value: '', selected: !master }, 'nincs bekötve'), plcs().map((p) => h('option', { value: p.id, selected: master === p }, p.device.name))),
            h('label', {}, 'Kapcsolat'), h('select', { 'data-pnp': 'conn', onchange: (e) => { if (master) connectPanel(d, master, e.target.value); else set('conn', e.target.value); } },
              Object.entries(T.PANEL_CONNS).map(([k, t]) => h('option', { value: k, selected: d.conn === k }, t))),
            rtu ? h('label', { title: 'A panel címe a PLC RS485-buszán (mint egy terepi eszközé). A panelen ugyanezt kell beállítani – a panel-projekt magával viszi.' }, 'Slave-cím') : null,
            rtu ? h('input', { 'data-pnp': 'slave', type: 'number', min: 1, max: 247, value: d.slave, onchange: (e) => set('slave', Math.max(1, Math.min(247, Math.round(+e.target.value) || 10))) }) : null,
            !rtu ? h('label', { title: 'Mint a terepi hálózatokon az eszköznév: a PLC ezen a néven keresi a panelt a helyi hálózaton (<név>.local, mDNS). A panel ezt a nevet kapja a panel-projektből.' }, 'Eszköznév') : null,
            !rtu ? h('input', { 'data-pnp': 'host', value: d.host, maxlength: 25, onchange: (e) => set('host', e.target.value.trim().toLowerCase()) }) : null,
            !rtu ? h('label', { title: 'Ha megadod, a PLC ezen a címen keresi a panelt (nem névfeloldással). Fix IP-hez a panelt is erre kell állítani.' }, 'IP-cím (nem kötelező)') : null,
            !rtu ? h('input', { 'data-pnp': 'ip', value: d.ip || '', placeholder: 'névfeloldással', onchange: (e) => set('ip', e.target.value.trim()) }) : null,
            h('label', { title: 'Ilyen időközönként cserél adatot a PLC a panellel (mint a terepi buszok frissítési ideje).' }, 'Frissítési idő (ms)'),
            h('input', { 'data-pnp': 'periodMs', type: 'number', min: 50, max: 20000, step: 50, value: d.periodMs, onchange: (e) => set('periodMs', Math.max(50, Math.min(20000, Math.round(+e.target.value) || 200))) }),
            h('label', { title: 'Ha ennyi ideig nincs sikeres adatcsere, a PLC „nem válaszol”-t jelez az állapotbájtban, a panel pedig letiltja a kezelőelemeit (biztonságos állapot).' }, 'Felügyeleti idő'), h('span', { 'data-pnwd': '' }, `${wd} ms (3 × frissítési idő, min. 1 s)`),
            h('label', { title: '0 = rendben, 1 = nem válaszol, 2 = hibás keret, 3 = eltérő HMI-terv a panelen, 4 = nem HMI-panel válaszol, 16#FF = még nincs adat' }, 'Állapotbájt (diagnosztika)'),
            h('span', { 'data-pnaddr': 'st' }, d.statusAddr || '—', d.statusFix ? ' (fix)' : ' (automatikus)'),
            master ? advBox('pn-' + d.id, 'Haladó: rendszercímek',
              h('div', { class: 'devform' }, fixAddrRow({ k: 'data-pnp', v: 'statusAddr' }, 'Állapotbájt', 'Az I-területen; alapból a Studio osztja ki.', d.statusAddr, '%IB40', d.statusFix,
                (v) => mutate(() => { if (v) d.statusFix = true; else delete d.statusFix; if (master) addPanelTags(d, master); }),
                (v) => mutate(() => { d.statusAddr = v ? (T.parseAddress(v) || { text: v }).text : ''; if (master) addPanelTags(d, master); })))) : null),
          errs.length ? h('ul', { class: 'nv-errs' }, errs.map((e) => h('li', { class: e.err ? 'err' : 'warn', style: e.screen ? { cursor: 'pointer' } : null, onclick: e.screen ? () => { activatePlc(master.id, true); openTab('hmi:' + e.screen); } : null }, e.msg))) : master ? h('p', { class: 'ok-line' }, rtu ? `✓ Rendben – a PLC a buszon, ${d.slave}. címen kérdezi a panelt.` : `✓ Rendben – a PLC a(z) ${d.ip || d.host + '.local'} címen keresi a panelt.`) : h('p', { class: 'hint' }, 'Kösd be egy PLC-hez: a panel RS485-portját a PLC RS485-portjára, vagy az ETH / WiFi-portját a PLC hálózati portjára.'),
          !rtu && master ? h('p', { class: 'hint' }, 'A PLC-nek és a panelnek ugyanazon a hálózaton kell lennie: a PLC WiFi-jét a PLC alatti „Hálózat és biztonság (online)”-ban állítod be. A PLC-n nem nyílik Modbus-port – a kapcsolatot mindig a PLC kezdeményezi.') : null,
          h('div', { class: 'nv-btns' },
            master && !practice() ? h('button', { class: 'btn pri', id: 'nv-pn-dl', disabled: !(pc && pc.ok), title: 'A panel-projekt (képernyők, változótábla, kapcsolat) és – WiFi-nél – a hálózat beállítása a panelre, USB-n.', onclick: () => downloadToPanel(d) }, 'Letöltés a panelre (USB)…') : null,
            practice() ? null : h('button', { class: 'btn', id: 'nv-pn-fw', title: 'A Táltos HMI-panel firmware-e a panelre (egyszer kell; a Studio USB-n tölti fel, Arduino IDE nélkül).', onclick: () => firmwareHelp('tpanel7') }, 'Panel-firmware telepítése…'),
            master ? h('button', { class: 'btn', id: 'nv-pn-save', disabled: !(pc && pc.ok), title: 'A panel-projekt fájlba (ugyanaz, mint amit a letöltés a panelre küld).', onclick: () => savePanelProject(d) }, 'Panel-projekt mentése…') : null,
            master ? h('button', { class: 'btn', id: 'nv-pn-scr', title: 'A panel saját HMI-képernyői (a fában a panel alatt is)', onclick: () => { activatePlc(master.id, true); openTab('hmi:' + (d.hmi.start || d.hmi.screens[0].id)); } }, 'Panel-képernyők szerkesztése') : null,
            master ? h('button', { class: 'btn', id: 'nv-pn-unlink', title: 'A panel leválik a PLC-ről, de a projektben (a vásznon, a képernyőivel) megmarad.', onclick: () => disconnectPanel(d) }, 'Leválasztás a hálózatról') : null,
            h('button', { class: 'btn warn', id: 'nv-pn-del', onclick: () => deletePanel(d) }, 'Törlés a projektből…'))),
        h('div', {},
          pc && pc.ok ? h('div', { class: 'kv cat-specs', id: 'nv-pn-cfg' },
            h('span', {}, 'Elvárt konfiguráció'), h('span', { class: 'mono' }, `${pc.project.tags.length} változó, ${pc.project.regs} regiszter, aláírás ${pc.project.sig.toString(16).toUpperCase().padStart(8, '0')}`),
            h('span', {}, 'Képernyők'), h('span', {}, `${d.hmi.screens.length} – a panel saját HMI-je`)) : null,
          pc && pc.ok ? h('table', { class: 'grid nv-pts', id: 'nv-pn-map' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Regiszter'), h('th', {}, 'HMI-változó'), h('th', {}, 'Típus'), h('th', {}, 'Irány'))),
            h('tbody', {}, pc.project.tags.slice(0, 64).map((t) => h('tr', {}, h('td', { class: 'mono' }, t.n === 2 ? `${100 + t.reg}–${101 + t.reg}` : String(100 + t.reg)), h('td', {}, t.name), h('td', {}, t.type), h('td', {}, t.w ? 'PLC ⇄ panel' : 'PLC → panel'))))) : null,
          h('div', { class: 'kv cat-specs' }, m.specs.flatMap(([k, v]) => [h('span', {}, k), h('span', {}, v)])))));
  }

  // ---------- Eszközleíró-szerkesztő (saját Modbus RTU eszköz adatlapból) ----------
  function emptyTdd() {
    return { format: T.TDD_FORMAT, version: 1, id: 'sajat.eszkoz-1', vendor: '', model: '', name: '', category: 'Érzékelők', desc: '', specs: [],
      iface: { type: 'modbus-rtu', slave: 1, baud: 9600, format: '8N1', bauds: [9600], responseMs: 200, pollMs: 1000 },
      points: [{ name: 'Ertek', label: 'Mért érték', fc: 4, reg: 0, type: 'Int', scale: 1, unit: '', comment: '' }], config: {} };
  }
  function openTddEditor(src, copy) {
    if (src) {
      const d = T.cloneTree(src); delete d.builtin;
      if (copy && T.BUILTIN_TDD.some((x) => x.id === d.id)) { d.id = 'sajat.' + d.id; d.name = d.name + ' (másolat)'; }
      S.tddDraft = d;
    } else if (!S.tddDraft) {
      try { const j = JSON.parse(localStorage.getItem('taltosplc.tdd.draft') || 'null'); if (j && j.format === T.TDD_FORMAT) S.tddDraft = j; } catch (e) { /* */ }
      if (!S.tddDraft) S.tddDraft = emptyTdd();
    }
    openTab('tdd');
  }
  // 4. kártya: a leíróval szállított funkcióblokkok – a nyitott projekt FB-iből / FC-iből
  function tddBlocksCard(d, upd) {
    const list = d.blocks || [], cand = plcs().flatMap((p) => p.blocks.filter((b) => (b.type === 'FB' || b.type === 'FC') && b.networks).map((b) => ({ p, b })));
    const sel = h('select', { id: 'tdd-blk-sel', onchange: (e) => {
      const c = cand[+e.target.value]; if (!c || e.target.value === '') return;
      const copy = T.libBlockFrom(c.b), why = T.libBlockProblem(copy);
      if (why) { modal('A blokk nem tehető a leíróba', h('p', {}, `${c.b.name}: ${why}`), [{ label: 'Bezárás', value: 1, cls: 'pri' }]); e.target.value = ''; return; }
      upd(() => { d.blocks = list.filter((x) => x.name.toLowerCase() !== copy.name.toLowerCase()).concat([copy]); });
      toast(`${copy.name} a leíróba másolva. A telepítés vagy a mentés után az eszközzel együtt jár.`, 'ok');
    } }, h('option', { value: '' }, cand.length ? 'Blokk hozzáadása a projektből…' : 'Nincs FB vagy FC a nyitott projektben'), cand.map((c, i) => h('option', { value: i }, `${c.p.device.name}: ${c.b.name} [${c.b.type}${c.b.number}]`)));
    return h('div', { class: 'syscard', id: 'tdd-blocks' }, h('h4', {}, 'Funkcióblokkok'),
      list.length ? h('table', { class: 'grid' }, h('tbody', {}, list.map((b, i) => h('tr', { 'data-tb': b.name }, h('td', {}, `${b.name} [${b.type}]`),
        h('td', {}, h('input', { value: b.title || '', placeholder: 'Rövid leírás', onchange: (e) => upd(() => { b.title = e.target.value; }) })),
        h('td', { style: { width: '56px' } }, h('input', { value: b.version || '1.0', title: 'A blokk verziója', onchange: (e) => upd(() => { b.version = e.target.value.trim() || '1.0'; }) })),
        h('td', { class: 'act' }, h('button', { class: 'del', title: 'Törlés a leíróból', onclick: () => upd(() => { list.splice(i, 1); if (!list.length) delete d.blocks; }) }, '✕'))))))
        : h('p', { class: 'hint' }, 'Nem kötelező. Az itt lévő blokkok az eszközzel együtt járnak, és az Utasítások kártyáról húzhatók a programba.'),
      h('div', { style: { marginTop: '8px' } }, sel),
      h('p', { class: 'hint' }, 'A blokk csak a saját (#) változóit használhatja; az eszközt a LADDR (HW_IO) bemenetén kapja meg, az adatait a DPRD_DAT és a DPWR_DAT utasítás viszi át.'));
  }
  const SPEC_TEXT = (specs) => specs.map(([k, v]) => k + ': ' + v).join('\n');
  function renderTddEditor(ed) {
    const d = S.tddDraft || (S.tddDraft = emptyTdd());
    d.iface = d.iface || {}; d.points = d.points || []; d.config = d.config || {};
    const r = T.validateTdd(d);
    const upd = (fn) => { fn(); try { localStorage.setItem('taltosplc.tdd.draft', JSON.stringify(d)); } catch (e) { /* */ } renderEditor(); };
    const fld = (label, el, tip) => [h('label', { title: tip || '' }, label), el];
    const inp = (obj, k, opts) => h('input', Object.assign({ 'data-tdd-f': k, value: obj[k] === undefined || obj[k] === null ? '' : obj[k], onchange: (e) => upd(() => { obj[k] = opts && opts.num ? (e.target.value.trim() === '' ? '' : +e.target.value) : e.target.value; }) }, opts && opts.attrs));
    const regIn = (pt) => h('input', { class: 'tdd-reg', value: pt.reg, title: 'A protokollban küldött regisztercím (0-tól). Adatlapi „30002” (bemeneti) / „40002” (tartó) jelölés esetén írd be úgy, ahogy az adatlapon van – átszámolom.',
      onchange: (e) => upd(() => { const t = e.target.value.trim(); let v = /^0x/i.test(t) ? parseInt(t, 16) : parseInt(t, 10);
        if (v >= 30001 && v <= 39999) { pt.fc = 4; v -= 30001; toast(`Adatlapi ${t} = 04-es funkció, ${v}. regiszter.`, 'ok'); } else if (v >= 40001 && v <= 49999) { if (pt.fc === 4) pt.fc = 3; v -= 40001; toast(`Adatlapi ${t} = tartóregiszter, ${v}. regiszter.`, 'ok'); }
        pt.reg = isNaN(v) ? 0 : v; }) });
    const ptRows = d.points.map((pt, i) => h('tr', { 'data-pt': i },
      h('td', {}, h('input', { class: 'tdd-n', value: pt.name, onchange: (e) => upd(() => { pt.name = e.target.value.trim(); }) })),
      h('td', {}, h('input', { value: pt.label || '', onchange: (e) => upd(() => { pt.label = e.target.value; }) })),
      h('td', {}, h('select', { onchange: (e) => upd(() => { pt.fc = +e.target.value; if (pt.fc === 6 && T.TDD_TYPES[pt.type] !== 1) pt.type = 'Int'; }) }, Object.entries(T.TDD_FUNCS).map(([f, t]) => h('option', { value: f, selected: +f === +pt.fc }, t)))),
      h('td', {}, regIn(pt)),
      h('td', {}, h('select', { onchange: (e) => upd(() => { pt.type = e.target.value; }) }, Object.keys(T.TDD_TYPES).map((t) => h('option', { value: t, selected: t === pt.type }, t + (T.TDD_TYPES[t] === 2 ? ' (2 reg.)' : ''))))),
      h('td', {}, h('input', { class: 'tdd-s', value: String(pt.scale === undefined ? 1 : pt.scale).replace('.', ','), title: 'Szorzó: valós érték = nyers × szorzó (pl. 0,1 → 235 = 23,5)', onchange: (e) => upd(() => { pt.scale = parseFloat(e.target.value.replace(',', '.')); }) })),
      h('td', {}, h('input', { class: 'tdd-u', value: pt.unit || '', onchange: (e) => upd(() => { pt.unit = e.target.value; }) })),
      h('td', {}, h('input', { value: pt.comment || '', onchange: (e) => upd(() => { pt.comment = e.target.value; }) })),
      h('td', { class: 'act' }, h('button', { class: 'del', title: 'Fel', disabled: !i, onclick: () => upd(() => { d.points.splice(i - 1, 0, d.points.splice(i, 1)[0]); }) }, '↑'), h('button', { class: 'del', title: 'Törlés', onclick: () => upd(() => d.points.splice(i, 1)) }, '✕'))));
    const reqs = r.ok || d.points.length ? (() => { try { return T.tddRequests(r.tdd || d); } catch (e) { return []; } })() : [];
    const sz = (() => { try { return T.tddIoSize(r.tdd || d); } catch (e) { return null; } })();
    const slave = +d.iface.slave || 1;
    const catSel = h('select', { id: 'tdd-from', onchange: (e) => { const c = tddCatalog().find((x) => x.tdd.id === e.target.value); if (c) openTddEditor(c.tdd, true); } },
      h('option', { value: '' }, 'Másolat a katalógusból…'), tddCatalog().map((c) => h('option', { value: c.tdd.id }, c.tdd.model + ' (' + c.src + ')')));
    ed.append(
      h('div', { class: 'edbar' }, h('b', { style: { color: 'var(--heading)' } }, 'Eszközleíró-szerkesztő – Modbus RTU eszköz'), h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Új leíró', 'Új, üres leírót kezdesz? A mostani vázlat elvész (ha nem mentetted fájlba vagy nem telepítetted).', 'Új leíró')) { S.tddDraft = emptyTdd(); renderEditor(); } } }, 'Új'),
        h('button', { class: 'btn', onclick: () => { const i = h('input', { type: 'file', accept: '.tdd,.json' }); i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (j.format !== T.TDD_FORMAT) throw new Error('ez nem eszközleíró'); S.tddDraft = j; renderEditor(); } catch (e) { toast('Nem sikerült megnyitni: ' + e.message, 'err'); } }; i.click(); } }, 'Megnyitás fájlból…'),
        catSel,
        h('button', { class: 'btn', id: 'tdd-save', disabled: !r.ok, onclick: () => downloadText((r.tdd.id || 'eszkoz') + '.tdd', JSON.stringify(r.tdd, null, 1)) }, 'Mentés fájlba (.tdd)'),
        h('button', { class: 'btn pri', id: 'tdd-install', disabled: !r.ok, onclick: () => installTdd(r.tdd) }, 'Telepítés a katalógusba')),
      h('div', { class: 'tdd-wrap' },
        h('div', { class: 'tdd-main' },
          h('div', { class: 'syscard' }, h('h4', {}, '1. Az eszköz'),
            h('div', { class: 'devform' },
              ...fld('Gyártó', inp(d, 'vendor', { attrs: { placeholder: 'pl. XY' } })),
              ...fld('Típus', inp(d, 'model', { attrs: { placeholder: 'pl. XY-MD02' } }), 'A katalógusban és a vásznon ez látszik.'),
              ...fld('Megnevezés', inp(d, 'name', { attrs: { placeholder: 'pl. Hőmérséklet-távadó' } })),
              ...fld('Azonosító', inp(d, 'id'), 'Egyedi, kisbetűs azonosító (pl. sajat.homero-1) – ez köti össze a projektben az eszközt a leíróval.'),
              ...fld('Kategória', h('select', { onchange: (e) => upd(() => { d.category = e.target.value; }) }, T.TDD_CATEGORIES.map((c) => h('option', { value: c, selected: c === d.category }, c)))),
              ...fld('Leírás', h('textarea', { rows: 2, onchange: (e) => upd(() => { d.desc = e.target.value; }) }, d.desc || '')),
              ...fld('Műszaki adatok', h('textarea', { rows: 3, placeholder: 'Tápfeszültség: 24 V DC\nMérési tartomány: 0…100 °C', onchange: (e) => upd(() => { d.specs = e.target.value.split('\n').map((l) => { const k = l.indexOf(':'); return k > 0 ? [l.slice(0, k).trim(), l.slice(k + 1).trim()] : null; }).filter(Boolean); }) }, SPEC_TEXT(d.specs || [])), 'Soronként „név: érték” – a katalógusban és a tulajdonságoknál látszik.'))),
          h('div', { class: 'syscard' }, h('h4', {}, '2. Kommunikáció (az adatlap „Communication” része)'),
            h('div', { class: 'devform' },
              ...fld('Gyári slave-cím', inp(d.iface, 'slave', { num: true, attrs: { type: 'number', min: 1, max: 247 } })),
              ...fld('Gyári sebesség', h('select', { onchange: (e) => upd(() => { d.iface.baud = +e.target.value; if ((d.iface.bauds || []).indexOf(d.iface.baud) < 0) d.iface.bauds = (d.iface.bauds || []).concat([d.iface.baud]).sort((a, b) => a - b); }) }, T.MB_BAUDS.map((b) => h('option', { value: b, selected: +d.iface.baud === b }, b + ' baud')))),
              ...fld('Támogatott sebességek', h('span', { class: 'tdd-bauds' }, T.MB_BAUDS.map((b) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: (d.iface.bauds || []).indexOf(b) >= 0, onchange: (e) => upd(() => { const s = new Set(d.iface.bauds || []); if (e.target.checked) s.add(b); else s.delete(b); d.iface.bauds = Array.from(s).sort((x, y) => x - y); }) }), String(b))))),
              ...fld('Keretformátum', h('select', { onchange: (e) => upd(() => { d.iface.format = e.target.value; }) }, T.MB_FORMATS.map((f) => h('option', { value: f, selected: d.iface.format === f }, f))), '8N1 = 8 adatbit, nincs paritás, 1 stopbit – a legtöbb eszközé.'),
              ...fld('Javasolt lekérdezés (ms)', inp(d.iface, 'pollMs', { num: true, attrs: { type: 'number', min: 50, max: 60000, step: 50 } })),
              ...fld('Ethernet-port', h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'tdd-tcp', checked: !!d.iface.tcp, onchange: (e) => upd(() => { d.iface.tcp = e.target.checked; }) }), ' Modbus TCP-n is elérhető'), 'Bejelölve az eszköz ETH-portot is kap a hálózati nézetben (502-es port).'),
              ...fld('Slave-cím regisztere', inp(d.config, 'slaveReg', { num: true, attrs: { placeholder: 'nem kötelező, pl. 257' } }), 'Ha az eszköz címe Modbus-on át is állítható (XY-MD02: 0x0101 = 257).'),
              ...fld('Sebesség regisztere', inp(d.config, 'baudReg', { num: true, attrs: { placeholder: 'nem kötelező' } })))),
          h('div', { class: 'syscard' }, h('h4', {}, '3. Adatpontok (az adatlap regisztertáblázata)'),
            h('table', { class: 'grid', id: 'tdd-points' },
              h('thead', {}, h('tr', {}, h('th', {}, 'Név (PLC-változó)'), h('th', {}, 'Felirat'), h('th', {}, 'Funkció'), h('th', {}, 'Regiszter'), h('th', {}, 'Típus'), h('th', {}, 'Szorzó'), h('th', {}, 'Egység'), h('th', {}, 'Megjegyzés'), h('th', {}))),
              h('tbody', {}, ptRows)),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
              h('button', { class: 'btn', id: 'tdd-addpt', onclick: () => upd(() => { const last = d.points[d.points.length - 1]; d.points.push({ name: 'Ertek' + (d.points.length + 1), label: '', fc: last ? last.fc : 4, reg: last ? last.reg + (T.TDD_TYPES[last.type] || 1) : 0, type: 'Int', scale: 1, unit: '', comment: '' }); }) }, '+ Adatpont')),
            h('p', { class: 'hint' }, 'Funkció: a 04 a csak olvasható bemeneti regiszter (adatlapon gyakran 3xxxx), a 03 a tartóregiszter (4xxxx) olvasása, a 06 egy tartóregiszter írása (pl. alapjel, relé). Regiszter: a protokollban küldött cím 0-tól – a 30001/40001 formát magától átszámolja. A 2 regiszteres típusoknál (DInt, Real) a felső szó jön először. Az egymás utáni regisztereket a PLC egyetlen kéréssel olvassa – ezért érdemes az adatlap sorrendjében felvenni őket.'))),
        h('div', { class: 'tdd-side' },
          tddBlocksCard(d, upd),
          h('div', { class: 'syscard' }, h('h4', {}, 'Ellenőrzés'),
            r.ok ? h('p', { class: 'ok-line', id: 'tdd-ok' }, '✓ A leíró rendben – telepíthető és fájlba menthető.') : h('ul', { class: 'nv-errs', id: 'tdd-errs' }, r.errors.map((x) => h('li', { class: 'err' }, x)))),
          h('div', { class: 'syscard' }, h('h4', {}, 'Így kérdezi le a PLC'),
            reqs.length ? h('div', {}, reqs.map((q, k) => h('div', { class: 'tdd-req' },
              h('div', {}, `${k + 1}. ${q.write ? 'írás' : 'olvasás'}: ${q.points.map((i) => d.points[i] && d.points[i].name).join(', ')}`),
              h('code', {}, T.modbusFrameHex(slave, q.fc, q.reg, q.write ? 0 : q.qty)),
              h('div', { class: 'tdd-bytes' }, `${slave} = slave-cím · ${String(q.fc).padStart(2, '0')} = funkció · ${q.reg} = kezdőregiszter · ${q.write ? 'az írt érték' : q.qty + ' regiszter'} · CRC`)))) : h('p', { class: 'hint' }, 'Nincs adatpont.'),
            sz ? h('p', { class: 'hint' }, `A PLC-ben: ${sz.iBytes} bájt bemenet (%IW…)` + (sz.qBytes ? `, ${sz.qBytes} bájt kimenet (%QW…)` : '') + `, ${sz.requests} állapotbájt (%IB…). A buszon legfeljebb 16 lekérdezés lehet összesen.`) : null),
          h('details', { class: 'syscard' }, h('summary', {}, 'A leíró fájl (JSON)'), h('pre', { class: 'tdd-json' }, JSON.stringify(r.tdd || d, null, 1))))));
  }

  // ---------- HMI-eszköz beállításai ----------
  function renderHmiDevice(ed) {
    const p = S.project, hm = p.hmi;
    const C = T.DEVICE_CATALOG.hmi[0];
    const cat = T.catalogOf(p.device);
    const limits = C.limits.concat(C.hostLimits ? C.hostLimits(T.PROFILES[p.device.profile], cat) : []);
    ed.append(
      h('div', { class: 'edbar' }, h('b', { style: { color: 'var(--heading)' } }, hm.name + ' – HMI-beállítások')),
      h('div', { class: 'devwrap' }, h('div', {},
        h('div', { class: 'devform' },
          h('label', {}, 'HMI neve'), h('input', { value: hm.name, onchange: (e) => { const n = e.target.value.trim(); if (!n || !DEV_NAME_RE.test(n) || deviceNameTaken(n, hm)) { toast('Érvénytelen vagy foglalt név.', 'err'); renderEditor(); return; } mutate(() => { hm.name = n; }); } }),
          h('label', {}, 'Típus'), h('span', {}, C.name),
          h('label', {}, 'Fut'), h('span', {}, `${p.device.name} (${cat ? cat.name : p.device.profile})`),
          h('label', {}, 'Elérés'), h('span', {}, `http://${p.device.host}.local`),
          h('label', {}, 'Képernyőméret'), h('select', { onchange: (e) => mutate(() => { hm.size = e.target.value; }) }, Object.keys(T.HMI_SIZES).map((k) => h('option', { value: k, selected: k === hm.size }, k.replace('x', ' × ')))),
          h('label', {}, 'Kezdőképernyő'), h('select', { onchange: (e) => mutate(() => { hm.start = e.target.value; }) }, hm.screens.map((sc) => h('option', { value: sc.id, selected: sc.id === hm.start }, sc.name)))),
        h('div', { style: { display: 'flex', gap: '8px', margin: '12px 0' } },
          h('button', { class: 'btn', onclick: () => HE.openPreview() }, '▶ Futtatás (előnézet)'),
          h('button', { class: 'btn', onclick: () => HE.netDialog('users') }, 'HMI-felhasználók (online)…'),
          h('button', { class: 'btn', onclick: () => deleteDevice(p, 'hmi') }, 'HMI törlése…')),
        h('div', { class: 'cat-lim-h' }, 'Korlátok'),
        h('ul', { class: 'cat-lim' }, limits.map((l) => h('li', {}, l))))));
  }

  // ---------- Kezdőlap (TIA: portálnézet) ----------
  function hideStart() { const st = $('#start'); if (st) st.remove(); document.body.classList.remove('start-mode'); }
  function renderStart() {
    document.body.classList.add('start-mode');
    let st = $('#start');
    if (!st) { st = h('div', { id: 'start' }); document.body.append(st); }
    st.innerHTML = '';
    if (!S.space) { renderChooser(st); return; }
    const sim = practice(), last = lastWork(S.space);
    const lastName = last ? (last.project.name || 'Projekt') : '';
    const lastPlcs = last ? (Array.isArray(last.project.devices) ? last.project.devices.length : 1) : 0;
    const act = (icon, title, sub, f, id) => h('button', { class: 'st-act', id, onclick: f }, h('span', { class: 'st-ic', html: icon }), h('span', {}, h('b', {}, title), h('small', {}, sub)));
    st.append(h('div', { class: 'st-box' },
      h('div', { class: 'st-head' }, h('span', { class: 'st-logo', html: IC.logo }), h('div', {}, h('h1', {}, 'TaltosPLC Studio'), h('div', { class: 'st-ver' }, 'Verzió ' + T.VERSION)),
        h('span', { class: 'grow' }), h('span', { class: 'space-tag ' + S.space, id: 'st-space' }, spaceName(S.space)),
        h('button', { class: 'btn', id: 'st-switch', onclick: () => { S.space = null; renderAll(); } }, 'Másik tér…')),
      h('div', { class: 'st-cols' },
        h('div', { class: 'st-col' },
          h('h2', {}, 'Kezdés'),
          act(IC.open, 'Meglévő projekt megnyitása', '.taltos projektfájl a gépedről', openProject, 'st-open'),
          act(IC.new, 'Új projekt létrehozása', sim ? 'üres projekt – szimulált PLC-vel, hálózati eszközökkel, HMI-vel' : 'üres projekt – utána PLC-t és HMI-t adhatsz hozzá', newProject, 'st-new'),
          last ? act(IC.folder, 'Legutóbbi munka folytatása', `${lastName} · ${lastPlcs} PLC` + (last.fileName ? ' · ' + last.fileName : '') + (last.at ? ' · ' + new Date(last.at).toLocaleString('hu-HU', { dateStyle: 'short', timeStyle: 'short' }) : ''), () => { try { loadProject(last.project, last.fileName); log('info', 'Az előző munkamenet projektje visszaállítva.'); } catch (e) { toast('Nem sikerült visszaállítani: ' + e.message, 'err'); } }, 'st-last') : null,
          sim ? act(IC.sim, 'Táltos Gyár megnyitása', 'szimulált gépek és a gyakorlófal, saját ablakban', openGyar, 'st-gyar') : null),
        h('div', { class: 'st-col' },
          h('h2', {}, 'Példaprojektek'),
          ...EXAMPLES.filter((ex) => !ex.space || ex.space === S.space).map((ex) => act(IC.book, ex.name, ex.desc || '', () => loadExample(ex))))),
      h('div', { class: 'st-foot' },
        sim ? null : h('button', { class: 'btn', onclick: () => firmwareHelp() }, 'Firmware telepítése az ESP32-re…'),
        h('button', { class: 'btn', onclick: gettingStarted }, 'Első lépések'),
        h('button', { class: 'btn', onclick: bugReport }, 'Hibajelentés…'),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: toggleTheme }, S.theme === 'dark' ? 'Világos mód' : 'Sötét mód'))));
  }
  // Térválasztó (0.22.0): induláskor ez az első kérdés
  function renderChooser(st) {
    const card = (k, icon, desc, list) => {
      const last = lastWork(k);
      return h('button', { class: 'sp-card ' + k, id: 'space-' + k, onclick: () => { S.space = k; renderAll(); } },
        h('span', { class: 'sp-ic', html: icon }), h('b', {}, spaceName(k)), h('span', { class: 'sp-d' }, desc),
        h('ul', {}, list.map((x) => h('li', {}, x))),
        h('small', {}, last ? 'Legutóbbi munka: ' + (last.project.name || 'Projekt') : 'Még nincs mentett munka'));
    };
    st.append(h('div', { class: 'st-box' },
      h('div', { class: 'st-head' }, h('span', { class: 'st-logo', html: IC.logo }), h('div', {}, h('h1', {}, 'TaltosPLC Studio'), h('div', { class: 'st-ver' }, 'Verzió ' + T.VERSION + ' · Hol szeretnél dolgozni?'))),
      h('div', { class: 'sp-cards' },
        card('sim', IC.sim, 'Tanuláshoz és kísérletezéshez, hardver nélkül.', ['Szimulált PLC (Táltos SIM) és hálózati eszközök', 'Minden a szimulátorban fut, a gépet a Táltos Gyár adja', 'Valódi PLC-re innen nem lehet letölteni']),
        card('plc', IC.plc, 'Valódi PLC-hez, amelyre fel is töltöd a programot.', ['Csak valódi, fizikai eszközök', 'Letöltés, online kapcsolat és firmware USB-n vagy hálózaton', 'A program a szimulátorban és a Táltos Gyárral is kipróbálható'])),
      h('div', { class: 'st-foot' }, h('span', { class: 'hint' }, 'A tér a projekttel együtt mentődik, és később is átviheted a másikba (Projekt menü).'), h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: toggleTheme }, S.theme === 'dark' ? 'Világos mód' : 'Sötét mód'))));
  }
  async function openProject() {
    if (!(await askDiscard('Projekt megnyitása'))) return;
    try {
      if (window.showOpenFilePicker) {
        const [hdl] = await window.showOpenFilePicker({ types: [{ description: 'TaltosPLC projekt', accept: { 'application/json': ['.taltos'] } }] });
        const f = await hdl.getFile();
        loadProject(JSON.parse(await f.text()), f.name, hdl);
      } else {
        const inp = h('input', { type: 'file', accept: '.taltos,.json' });
        inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { loadProject(JSON.parse(await f.text()), f.name); } catch (e) { toast('Nem sikerült megnyitni: ' + e.message, 'err'); } };
        inp.click();
        return;
      }
      toast('Projekt megnyitva.', 'ok');
    } catch (e) { if (e.name !== 'AbortError') toast('Nem sikerült megnyitni: ' + e.message, 'err'); }
  }
  async function saveProject(as) {
    if (!S.sol) return;
    const data = JSON.stringify(Object.assign(solData(), { saved: new Date().toISOString(), studio: T.VERSION }), null, 1);
    const suggested = (S.fileName || (S.sol.name || 'Projekt') + '.taltos').replace(/[^\p{L}\p{N} ._-]/gu, '_');
    try {
      if (window.showSaveFilePicker) {
        let hdl = S.fileHandle;
        if (as || !hdl) hdl = await window.showSaveFilePicker({ suggestedName: suggested, types: [{ description: 'TaltosPLC projekt', accept: { 'application/json': ['.taltos'] } }] });
        const w = await hdl.createWritable();
        await w.write(data); await w.close();
        S.fileHandle = hdl; S.fileName = hdl.name;
      } else {
        const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: suggested });
        document.body.append(a); a.click(); a.remove();
        S.fileName = suggested;
      }
      S.dirty = false;
      autosave();
      toast('Mentve: ' + S.fileName, 'ok');
      log('ok', 'Projekt mentve: ' + S.fileName);
      renderStatus();
    } catch (e) { if (e.name !== 'AbortError') toast('Mentési hiba: ' + e.message, 'err'); }
  }

  // ==================================================================
  // Súgó ablakok
  // ==================================================================
  // ==================================================================
  // Firmware telepítése (beépített feltöltő, Arduino IDE nélkül)
  // ==================================================================
  const FW_ONLINE = 'https://taltosmuvek.github.io/TaltosPLC/firmware/';
  async function fwFetch(base, name, bin) {
    if (base === 'desktop') {
      const buf = await window.taltosDesktop.readFirmware(name);
      return bin ? new Uint8Array(buf) : JSON.parse(new TextDecoder().decode(buf));
    }
    const r = await fetch(base + name, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return bin ? new Uint8Array(await r.arrayBuffer()) : r.json();
  }
  async function fwManifest() {
    const bases = [];
    if (window.taltosDesktop && window.taltosDesktop.readFirmware) bases.push('desktop');
    if (/^https?:$/.test(location.protocol)) bases.push(new URL('firmware/', location.href).href);
    bases.push(FW_ONLINE);
    for (const b of bases) {
      try { const m = await fwFetch(b, 'manifest.json'); if (m && m.boards) return { base: b, m }; } catch (e) { /* következő forrás */ }
    }
    return null;
  }
  function fwTrim(img) { // a 4 MB-ra kitöltött összefésült kép végéről az üres rész le (a PLC-program megmarad)
    let end = img.length;
    while (end > 0 && img[end - 1] === 0xFF) end--;
    return img.subarray(0, Math.min(img.length, Math.ceil(end / 4096) * 4096));
  }
  // ==================================================================
  // Táltos IO-N (Arduino Uno / Nano): firmware feltöltése és beállítás USB-n (avrflash.js)
  // ==================================================================
  const IO_BOARD_KEY = 'taltosplc.ion.board';
  let avrBusy = 0;   // > 0: Arduino-ablak nyitva – a PLC automatikus visszakapcsolódása addig nem nyit portot
  const d0Warn = () => h('div', { class: 'io-warn' }, h('b', {}, 'Bekötés (firmware 1.2-től): '), 'RS485-modul kimenete (RO, a buszról vett adat) → D11, bemenete (DI) → D12. Az USB (D0/D1) szabad, a busz bekötve maradhat. ',
    h('b', {}, 'Régi (1.1-es) modulnál'), ', ha az RS485-modul még a D0/D1-en van: előbb húzd ki a D0-t, és feltöltés után kösd át a D11/D12-re.');
  async function pickSerial(addLog) {
    try { return await navigator.serial.requestPort({ filters: USB_FILTERS }); }
    catch (e) {
      if (e.name === 'NotFoundError') { try { return await navigator.serial.requestPort(); } catch (e2) { addLog('Nem választottál portot.'); return null; } }
      throw e;
    }
  }
  // a frissen feltöltött modulba USB-n (szervizcím) beírja a slave-címet és a sebességet; true = sikerült
  async function ioWriteAddr(port, slave, baud, addLog) {
    const A = window.TPLC_AVR, R = A.CFG_REGS;
    const conn = await A.connectModule(port, { bauds: [9600, baud], log: addLog });
    try {
      const c = conn.info.cfg;
      if (c.slave !== slave) await conn.mb.writeReg(R.slave, slave);
      if (c.baud !== baud) await conn.mb.writeReg(R.baud100, baud / 100);   // utolsóként: utána a régi sebességen már nem válaszol
      addLog(c.slave === slave && c.baud === baud ? `A modul címe már ${slave}, sebessége ${baud} baud – nem kellett átírni.` : `Beírva (EEPROM): cím ${slave}, ${baud} baud.`);
      return true;
    } finally { await conn.io.close(); }
  }
  function ioFirmware(dev) {
    const A = window.TPLC_AVR;
    let man = null, busy = false, closeFn = null, customImg = null, customName = '';
    const sel = h('select', { id: 'io-fw-board', style: { minWidth: '240px' } },
      Object.entries(A.BOARDS).map(([k, b]) => h('option', { value: k, selected: k === (localStorage.getItem(IO_BOARD_KEY) || 'uno') }, b.name)),
      h('option', { value: '@file' }, 'Saját .hex fájl…'));
    const custom = h('input', { type: 'file', accept: '.hex', style: { display: 'none' } });
    // cím és sebesség: feltöltés után a Studio USB-n (szervizcím 248) beírja a modul EEPROM-jába
    const master = dev && dev.master ? plcs().find((p) => p.id === dev.master) : null;
    const bus = master ? Object.assign(T.modbusDefaults(master.device.profile), master.device.modbus || {}) : null;
    const cfgOn = h('input', { type: 'checkbox', id: 'io-fw-cfg', checked: true });
    const fSlave = h('input', { id: 'io-fw-slave', type: 'number', min: 1, max: 247, value: dev && dev.slave ? dev.slave : 1, style: { width: '80px' } });
    const fBaud = h('select', { id: 'io-fw-baud' }, T.MB_BAUDS.filter((b) => b >= 9600 && b <= 38400).map((b) => h('option', { value: b, selected: b === (bus ? +bus.baud : 9600) }, b + ' baud')));
    const syncCfg = () => { fSlave.disabled = fBaud.disabled = !cfgOn.checked; };
    cfgOn.addEventListener('change', syncCfg);
    const verLine = h('div', { class: 'hint' }, 'Firmware-lista betöltése…');
    const bar = h('div'), phase = h('div', { class: 'hint', style: { minHeight: '18px' } }, '');
    const logBox = h('pre', { class: 'fw-log', id: 'io-fw-log' });
    const addLog = (m) => { logBox.textContent += m + '\n'; logBox.scrollTop = logBox.scrollHeight; };
    const goBtn = h('button', { class: 'btn pri', id: 'io-fw-go' }, 'Feltöltés');
    const setupBtn = h('button', { class: 'btn', style: { display: 'none' }, onclick: () => { if (closeFn) closeFn(null); ioSetup(dev); } }, 'Beállítás és I/O-próba…');
    const closeBtn = h('button', { class: 'btn', onclick: () => { if (!busy && closeFn) closeFn(null); } }, 'Bezárás');
    const progress = (f, ph) => { bar.style.width = Math.round(f * 100) + '%'; if (ph) phase.textContent = ph + (f > 0 && f < 1 ? ' ' + Math.round(f * 100) + '%' : ''); };
    sel.addEventListener('change', () => { if (sel.value === '@file') custom.click(); else localStorage.setItem(IO_BOARD_KEY, sel.value); });
    custom.addEventListener('change', async () => {
      const f = custom.files[0]; if (!f) return;
      try { customImg = A.parseHex(await f.text()); customName = f.name; addLog(`Kiválasztott fájl: ${f.name} (${customImg.length} bájt).`); }
      catch (e) { customImg = null; addLog('Hibás .hex fájl: ' + e.message); }
    });
    goBtn.onclick = async () => {
      if (!('serial' in navigator)) { addLog('Ez a böngésző nem támogatja az USB (Web Serial) kapcsolatot. Használd a Chrome-ot, az Edge-et vagy az asztali alkalmazást.'); return; }
      if (cfgOn.checked && !(+fSlave.value >= 1 && +fSlave.value <= 247)) { addLog('A slave-cím 1…247 lehet.'); return; }
      let img, bauds = [115200, 57600], label;
      try {
        if (sel.value === '@file') {
          if (!customImg) { custom.click(); return; }
          img = customImg; label = customName;
        } else {
          const b = A.BOARDS[sel.value], m = man && man.m.avr && man.m.avr[sel.value];
          bauds = b.bauds;
          if (!m) { addLog('A kész firmware nem érhető el (nincs internet, vagy még nem készült el). Válassz egy .hex fájlt (Arduino IDE: Vázlat → Lefordított bináris exportálása).'); return; }
          addLog(`Firmware letöltése: ${m.file} (${m.version})…`);
          const raw = await fwFetch(man.base, m.file, true);
          if (m.md5 && window.TPLC_FLASH && window.TPLC_FLASH.md5Hex(raw) !== m.md5) throw new Error('A letöltött firmware sérült (MD5 eltérés). Próbáld újra.');
          img = A.parseHex(new TextDecoder().decode(raw)); label = `${b.name}, ${m.version}`;
        }
      } catch (e) { addLog('Hiba: ' + e.message); return; }
      busy = true; goBtn.disabled = closeBtn.disabled = sel.disabled = cfgOn.disabled = fSlave.disabled = fBaud.disabled = true; setupBtn.style.display = 'none';
      try {
        const port = await pickSerial(addLog); if (!port) return;
        if (S.link && port === S.port) { addLog('Ez a PLC portja – az Arduinót a saját USB-kábelén csatlakoztasd.'); return; }
        addLog(`Feltöltés: ${label} (${img.length} bájt)`);
        const r = await A.flashWebSerial(port, img, { bauds, log: addLog, onProgress: progress });
        progress(1, 'Kész!');
        log('ok', `Táltos IO-N firmware feltöltve (${label}${r.oldBootloader ? ', régi bootloader' : ''})`);
        let cfgDone = false;
        if (cfgOn.checked && sel.value !== '@file') {
          phase.textContent = 'Cím és sebesség beírása…';
          try { cfgDone = await ioWriteAddr(port, +fSlave.value, +fBaud.value, addLog); }
          catch (e) { addLog('A cím beírása nem sikerült: ' + e.message + ' – a „Beállítás és I/O-próba…” ablakban később is megadhatod.'); }
          if (cfgDone && dev && +dev.slave !== +fSlave.value) { mutate(() => { dev.slave = +fSlave.value; }); addLog(`A projektben is ${fSlave.value} lett a cím.`); }
          phase.textContent = 'Kész!';
        }
        addLog((cfgDone ? `Siker! A modul címe az RS485-ön: ${fSlave.value}, sebessége ${fBaud.value} baud.`
          : 'Siker! A modul az RS485-ön a beállított címen és sebességen válaszol (gyárilag 1-es cím, 9600 baud).') + ' A busz bekötése: modul kimenete (RO) → D11, bemenete (DI) → D12.');
        toast('Az Arduino firmware-e feltöltve.', 'ok');
        setupBtn.style.display = ''; setupBtn.className = 'btn pri'; goBtn.className = 'btn';
      } catch (e) {
        progress(0, 'Sikertelen');
        addLog('HIBA: ' + e.message);
        log('err', 'IO-N firmware-feltöltés: ' + e.message);
        if (!serialBrowser().ok) addLog('Tipp: ' + serialBrowser().name + ' böngészőben az Arduino-feltöltés nem megy – próbáld Chrome-ban vagy Edge-ben.');
      } finally { busy = false; goBtn.disabled = closeBtn.disabled = sel.disabled = cfgOn.disabled = false; syncCfg(); }
    };
    const body = h('div', {},
      browserWarn(),
      h('p', { style: { marginTop: 0 } }, 'A Táltos IO-N firmware-t a Studio közvetlenül USB-n tölti fel az Arduinóra – Arduino IDE nem kell.'),
      d0Warn(),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '8px' } }, h('b', {}, 'Lap:'), sel, custom),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '8px' } },
        h('label', { class: 'chk' }, cfgOn, ' Feltöltés után beállítás:'), h('span', {}, 'cím'), fSlave, fBaud),
      h('div', { class: 'hint' }, 'A címet és a sebességet a feltöltés után USB-n írja a modulba (EEPROM). Saját .hex fájlnál ez kimarad. Egy buszon minden eszköz címe különböző legyen.'),
      h('div', { class: 'hint' }, 'Nanónál az új és a régi bootloadert is kipróbálja. Ha a bootloader nem válaszol: nyomd meg a lap RESET gombját közvetlenül a Feltöltés után.'),
      verLine,
      h('div', { class: 'progress' }, bar), phase, logBox,
      h('div', { class: 'mf', style: { padding: '10px 0 0', borderTop: 'none' } }, closeBtn, setupBtn, goBtn));
    avrBusy++;
    modal('Firmware feltöltése – ' + (dev ? dev.name : 'Táltos IO-N'), body, [], { width: '640px', noEsc: true, onOpen: (m, c) => { closeFn = c; } }).finally(() => { avrBusy = Math.max(0, avrBusy - 1); });
    fwManifest().then((m) => {
      man = m;
      const a = m && m.m.avr;
      verLine.textContent = a ? `Elérhető: ${Object.values(a).map((x) => x.name.replace('Táltos IO-N – ', '') + ' ' + x.version).join(', ')}` + (m.base === 'desktop' ? ' · az alkalmazásba csomagolva' : '')
        : 'A kész firmware nem érhető el – válassz egy .hex fájlt („Saját .hex fájl…”).';
    });
  }

  // Beállítás és I/O-próba USB-n (a modul a 248-as szervizcímen válaszol)
  function ioSetup(dev) {
    const A = window.TPLC_AVR;
    const master = dev && dev.master ? plcs().find((p) => p.id === dev.master) : null;
    const bus = master ? Object.assign(T.modbusDefaults(master.device.profile), master.device.modbus || {}) : null;
    let conn = null, closeFn = null, live = false, dqMask = 0, stop = false, queue = Promise.resolve();
    const logBox = h('pre', { class: 'fw-log', style: { height: '90px' } });
    const addLog = (m) => { logBox.textContent += m + '\n'; logBox.scrollTop = logBox.scrollHeight; };
    const infoBox = h('div', { class: 'hint', id: 'io-info' }, 'Még nincs kapcsolat.');
    const num = (id, v, min, max) => h('input', { id, type: 'number', min, max, value: v, style: { width: '90px' } });
    const fSlave = num('io-slave', dev ? dev.slave : 1, 1, 247);
    const fBaud = h('select', { id: 'io-baud' }, T.MB_BAUDS.filter((b) => b >= 9600 && b <= 38400).map((b) => h('option', { value: b, selected: b === (bus ? +bus.baud : 9600) }, b + ' baud')));
    const fWd = num('io-wd', 1000, 0, 60000), fFilt = num('io-filt', 5, 0, 50);
    const fDiInv = h('input', { type: 'checkbox', id: 'io-diinv', checked: true }), fDqInv = h('input', { type: 'checkbox', id: 'io-dqinv' });
    const writeBtn = h('button', { class: 'btn', id: 'io-write', disabled: true }, 'Beírás a modulba');
    const connBtn = h('button', { class: 'btn pri', id: 'io-conn' }, 'Kapcsolódás USB-n');
    const liveBox = h('div', { class: 'io-live', id: 'io-live' });
    const liveBtn = h('button', { class: 'btn', id: 'io-livebtn', disabled: true }, 'Élő I/O-próba indítása');
    const run = (fn) => (queue = queue.then(fn, fn));   // egyszerre egy Modbus-kérés
    const fill = (info) => {
      const c = info.cfg;
      infoBox.textContent = `Táltos IO-N – ${info.board}, firmware ${info.fw} · ${info.nDi} DI / ${info.nDq} DQ / ${info.nAi} AI · most: cím ${c.slave}, ${c.baud} baud, felügyelet ${c.wdMs} ms`;
      fWd.value = c.wdMs; fFilt.value = c.filterMs; fDiInv.checked = c.diInv === 0xFF; fDqInv.checked = c.dqInv === 0xFF;
      if (dev && c.slave !== +dev.slave) addLog(`Figyelem: a modul címe ${c.slave}, a projektben ${dev.slave} – a „Beírás” a projekt szerintire állítja.`);
      if (bus && c.baud !== +bus.baud) addLog(`Figyelem: a modul ${c.baud} baudon fut, a PLC buszán ${bus.baud} – a „Beírás” átállítja.`);
    };
    const close = async () => {
      stop = true; live = false;
      if (conn) { const c = conn; conn = null; await run(async () => { try { await c.mb.writeReg(1, 0); } catch (e) { /* */ } }); await c.io.close(); }
    };
    connBtn.onclick = async () => {
      if (!('serial' in navigator)) { addLog('Ez a böngésző nem támogatja az USB (Web Serial) kapcsolatot.'); return; }
      connBtn.disabled = true;
      try {
        if (conn) await close();
        stop = false;
        const port = await pickSerial(addLog); if (!port) return;
        if (S.link && port === S.port) { addLog('Ez a PLC portja – az Arduinót a saját USB-kábelén csatlakoztasd.'); return; }
        addLog('A port megnyitása újraindítja az Arduinót – kb. 2 s…');
        conn = await A.connectModule(port, { bauds: [9600, bus ? +bus.baud : 9600], log: addLog });   // 1.2-től az USB mindig 9600
        fill(conn.info);
        writeBtn.disabled = liveBtn.disabled = false;
        const nDq = conn.info.nDq;
        liveBuilt = false; dqMask = 0;
        liveBox.replaceChildren(h('div', { class: 'hint' }, `${conn.info.nDi} bemenet, ${nDq} kimenet – indítsd az élő próbát.`));
      } catch (e) { addLog('HIBA: ' + e.message); conn = null; }
      finally { connBtn.disabled = false; }
    };
    writeBtn.onclick = () => run(async () => {
      if (!conn) return;
      const R = A.CFG_REGS, c = conn.info.cfg;
      const want = { wdMs: +fWd.value, filterMs: +fFilt.value, diInv: fDiInv.checked ? 0xFF : 0, dqInv: fDqInv.checked ? 0xFF : 0, slave: +fSlave.value, baud100: +fBaud.value / 100 };
      if (!(want.slave >= 1 && want.slave <= 247)) { addLog('A cím 1…247 lehet.'); return; }
      if (want.wdMs && (want.wdMs < 100 || want.wdMs > 60000)) { addLog('A felügyeleti idő 0 (ki) vagy 100…60000 ms.'); return; }
      try {
        for (const k of ['wdMs', 'filterMs', 'diInv', 'dqInv', 'slave']) if (want[k] !== (k === 'slave' ? c.slave : c[k])) await conn.mb.writeReg(R[k], want[k]);
        const baudChanged = want.baud100 * 100 !== c.baud;
        if (baudChanged) await conn.mb.writeReg(R.baud100, want.baud100);   // utolsóként: utána a régi sebességen már nem válaszol
        addLog(`Beírva (EEPROM): cím ${want.slave}, ${want.baud100 * 100} baud, felügyelet ${want.wdMs} ms.`);
        toast('A modul beállítása elmentve.', 'ok');
        if (dev && +dev.slave !== want.slave) { mutate(() => { dev.slave = want.slave; }); addLog(`A projektben is ${want.slave} lett a cím.`); }
        const usbFixed = !T.versionLess(conn.info.fw, '1.2');   // 1.2-től az USB sebessége nem változik a buszéval
        if (baudChanged && !usbFixed) { addLog('A sebesség változott – a kapcsolatot bontom; újra a „Kapcsolódás”-sal éred el.'); const cc = conn; conn = null; live = false; writeBtn.disabled = liveBtn.disabled = true; await cc.io.close(); }
        else { conn.info = await A.readInfo(conn.mb); fill(conn.info); }
      } catch (e) { addLog('HIBA: ' + e.message); }
    });
    // az élő kép egyszer épül fel, utána csak a lámpák és az értékek frissülnek (a kattintás nem vész el)
    let liveBuilt = false;
    const renderLive = (io) => {
      const n = conn ? conn.info : { nDi: 8, nDq: 8, nAi: 2 };
      if (!liveBuilt) {
        liveBuilt = true;
        liveBox.replaceChildren(
          h('div', {}, h('b', {}, 'Bemenetek: '), Array.from({ length: n.nDi }, (_, k) => h('span', { class: 'io-lamp', 'data-di': k }, 'DI' + k))),
          h('div', {}, h('b', {}, 'Analóg: '), Array.from({ length: n.nAi }, (_, k) => h('span', { class: 'io-ai', 'data-ai': k }, ''))),
          h('div', {}, h('b', {}, 'Kimenetek: '), Array.from({ length: n.nDq }, (_, k) => h('label', { class: 'io-dq' }, h('input', { type: 'checkbox', 'data-dq': k, onchange: (e) => { dqMask = e.target.checked ? dqMask | (1 << k) : dqMask & ~(1 << k); } }), 'DQ' + k))),
          h('div', { class: 'hint', 'data-st': 1 }, ''));
      }
      liveBox.querySelectorAll('[data-di]').forEach((el) => el.classList.toggle('on', !!((io.di >> +el.dataset.di) & 1)));
      liveBox.querySelectorAll('[data-ai]').forEach((el) => { const v = io.ai[+el.dataset.ai]; el.textContent = `AI${el.dataset.ai} = ${v} (${(v * 5 / 27648).toFixed(2).replace('.', ',')} V)`; });
      liveBox.querySelector('[data-st]').textContent = io.status & 1 ? '⚠ Felügyeleti idő lejárt – kimenetek 0.' : 'A próba alatt a Studio 300 ms-onként írja a kimeneteket (így a felügyelet nem old ki). Leállításkor és bezáráskor minden kimenet 0.';
    };
    liveBtn.onclick = async () => {
      if (live) { live = false; liveBtn.textContent = 'Élő I/O-próba indítása'; liveBox.querySelectorAll('[data-dq]').forEach((el) => { el.checked = false; }); await run(async () => { dqMask = 0; if (conn) try { await conn.mb.writeReg(1, 0); } catch (e) { /* */ } }); return; }
      live = true; liveBtn.textContent = 'Élő I/O-próba leállítása';
      let fails = 0;
      while (live && !stop && conn) {
        await run(async () => {
          if (!conn) return;
          try { await conn.mb.writeReg(1, dqMask); const io = await A.readIo(conn.mb); fails = 0; if (live) renderLive(io); }
          catch (e) { if (++fails >= 3) { addLog('A modul nem válaszol: ' + e.message); live = false; } }
        });
        await new Promise((r) => setTimeout(r, 300));
      }
      liveBtn.textContent = 'Élő I/O-próba indítása';
    };
    const body = h('div', {},
      browserWarn(),
      h('p', { style: { marginTop: 0 } }, 'A modul USB-n is Modbus-eszköz: a Studio a 248-as szervizcímen éri el, a beállított címtől és sebességtől függetlenül (a sebességet magától megkeresi).'),
      d0Warn(),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '8px 0' } }, connBtn, infoBox),
      h('div', { class: 'io-form' },
        h('label', {}, 'Slave-cím (TáltosBus)'), fSlave,
        h('label', {}, 'Sebesség'), fBaud,
        h('label', { title: 'Ennyi ideig nincs kimeneti írás a PLC-től (STOP, busz-szakadás) → minden kimenet 0. 0 = ki (nem ajánlott).' }, 'Felügyeleti idő (ms)'), fWd,
        h('label', {}, 'Bemeneti szűrés (ms)'), fFilt,
        h('label', {}, 'Bemenetek'), h('label', { class: 'chk' }, fDiInv, ' GND-re kötve = 1 (nyomógomb, optós modul)'),
        h('label', {}, 'Kimenetek'), h('label', { class: 'chk' }, fDqInv, ' aktív alacsony relémodul (invertálás)')),
      h('div', { style: { display: 'flex', gap: '8px', margin: '8px 0' } }, writeBtn, liveBtn),
      liveBox, logBox,
      h('div', { class: 'mf', style: { padding: '10px 0 0', borderTop: 'none' } }, h('button', { class: 'btn', id: 'io-close', onclick: async () => { await close(); if (closeFn) closeFn(null); } }, 'Bezárás')));
    avrBusy++;
    modal('Beállítás és I/O-próba USB-n – ' + (dev ? dev.name : 'Táltos IO-N'), body, [], { width: '680px', noEsc: true, onOpen: (m, c) => { closeFn = c; } }).finally(() => { avrBusy = Math.max(0, avrBusy - 1); });
  }
  // preselect: a lista előre kiválasztott eleme (pl. 'tpanel7' a HMI-panel tulajdonságaiból)
  function firmwareHelp(preselect) {
    const FL = window.TPLC_FLASH;
    if (typeof preselect !== 'string') preselect = null;   // menüből: esemény jön paraméterként
    const prof = preselect ? {} : T.PROFILES[S.project && S.project.device.profile] || {};
    let man = null, busy = false, closeFn = null, flashed = null, done = false;
    const sel = h('select', { style: { minWidth: '260px' } }, h('option', { value: '' }, 'Firmware-lista betöltése…'));
    const custom = h('input', { type: 'file', accept: '.bin', style: { display: 'none' } });
    const manual = h('input', { type: 'checkbox' });
    const verLine = h('div', { class: 'hint' }, '');
    const bar = h('div');
    const phase = h('div', { class: 'hint', style: { minHeight: '18px' } }, '');
    const logBox = h('pre', { class: 'fw-log' });
    const addLog = (m) => { logBox.textContent += m + '\n'; logBox.scrollTop = logBox.scrollHeight; };
    const goBtn = h('button', { class: 'btn pri' }, 'Telepítés');
    const connBtn = h('button', { class: 'btn', style: { display: 'none' } }, 'Kapcsolódás most');
    const closeBtn = h('button', { class: 'btn' }, 'Bezárás');
    let customImg = null, customName = '';
    const setBusy = (b) => { busy = b; goBtn.disabled = b; closeBtn.disabled = b; sel.disabled = b; manual.disabled = b; };
    const progress = (f, ph) => { bar.style.width = Math.round(f * 100) + '%'; if (ph) phase.textContent = ph + (f > 0 && f < 1 ? ' ' + Math.round(f * 100) + '%' : ''); };

    const fill = () => {
      sel.innerHTML = '';
      const boards = (man && man.m.boards) || {};
      const wanted = preselect && boards[preselect] ? preselect : Object.keys(boards).find((k) => S.project && (boards[k].profiles || []).includes(S.project.device.profile))
        || Object.keys(boards).find((k) => prof.chip && !boards[k].panel && boards[k].chip === prof.chip);   // hordozólapos CPU: a lapka dönt
      for (const [k, b] of Object.entries(boards)) sel.append(h('option', { value: k, selected: k === wanted }, b.name ? `${b.chip}  –  ${b.name} ${b.version || ''}` : `${b.chip}  –  TaltosPLC Runtime ${man.m.version}`));
      sel.append(h('option', { value: '@file' }, 'Saját firmware-fájl (.bin)…'));
      if (!man) { sel.value = '@file'; verLine.textContent = 'A firmware-lista nem érhető el (nincs internet?). Válassz egy TaltosPLC-<lap>.merged.bin fájlt.'; }
      else verLine.textContent = `Elérhető firmware: ${man.m.version}` + (man.m.rev ? ` (${man.m.rev})` : '') + (S.plc ? ` · a csatlakoztatott PLC-n: ${S.plc.firmware}` : '') + (man.base === 'desktop' ? ' · az alkalmazásba csomagolva' : '');
    };
    sel.addEventListener('change', () => { if (sel.value === '@file') custom.click(); });
    custom.addEventListener('change', async () => {
      const f = custom.files[0]; if (!f) return;
      customImg = fwTrim(new Uint8Array(await f.arrayBuffer())); customName = f.name;
      addLog(`Kiválasztott fájl: ${f.name} (${customImg.length} bájt a kitöltés levágása után).`);
    });

    const run = async () => {
      if (!FL) { toast('A feltöltő modul hiányzik.', 'err'); return; }
      if (!('serial' in navigator)) { addLog('Ez a böngésző nem támogatja az USB (Web Serial) kapcsolatot. Használd a Chrome-ot, az Edge-et vagy az asztali alkalmazást.'); return; }
      const own = sel.value === '@file' || !sel.value, board = own ? null : man.m.boards[sel.value];
      const expectChip = board ? board.chip : null, label = board ? board.file : customName, isPanel = !!(board && board.panel);
      if (own) {
        if (!customImg) { custom.click(); return; }
        if (customImg[0] !== 0xE9 && !(customImg.length > 0x1000 && customImg[0x1000] === 0xE9)) { addLog('Ez nem ESP32 firmware-kép (merged.bin kell, ami a 0x0 címtől indul).'); return; }
      }
      // a portot mindig a felhasználó választja: a legutóbb használt port másik lapé is lehet (két lapnál a rossz lap került letöltő módba).
      // Rögtön a kattintás után kérjük, mert a böngésző csak akkor engedi.
      let port;
      try {
        try { port = await navigator.serial.requestPort({ filters: USB_FILTERS }); }
        catch (e) { if (e.name !== 'NotFoundError') throw e; port = await navigator.serial.requestPort(); }
      } catch (e) { addLog(e.name === 'NotFoundError' ? 'Nem választottál portot.' : 'Hiba: ' + e.message); return; }
      // a panel külön eszköz: soha nem a PLC portjára (és a PLC-kapcsolat sem bomlik miatta)
      if (isPanel && S.link && port === S.port) { addLog('Ez a PLC portja – a panelt a saját USB-kábelén csatlakoztasd.'); return; }

      setBusy(true); done = false; connBtn.style.display = 'none'; goBtn.className = 'btn pri';
      avrBusy++;   // közben az automatikus visszakapcsolódás nem nyúl a portokhoz
      try {
        let img = customImg;
        if (board) {
          addLog(`Firmware letöltése: ${board.file}…`);
          img = await fwFetch(man.base, board.file, true);
          if (board.md5 && FL.md5Hex(img) !== board.md5) throw new Error('A letöltött firmware sérült (MD5 eltérés). Próbáld újra.');
        }
        if (S.link && !isPanel) { addLog('Az online kapcsolatot bontom (a port kell a feltöltéshez).'); await disconnectPlc(); }
        const vid = port.getInfo().usbVendorId;
        addLog(`Port: USB ${vid ? vid.toString(16).padStart(4, '0') : '?'} · ${label} (${img.length} bájt)`);
        await stopTrying(); await LINK.freePort(port);   // egy félbemaradt visszakapcsolódás még foghatja
        if (!isPanel) flashed = await chooseUsb(port);   // a feltöltés utáni újraindulás előtt, hogy a „Kapcsolódás most” ezt a lapot találja meg
        const r = await FL.flashWebSerial(port, img, { expectChip, manualBoot: manual.checked, offset: 0, log: addLog, onProgress: progress });
        progress(1, 'Kész!');
        addLog(`Siker: ${r.chip}, ${img.length} bájt felírva és ellenőrizve. ` + (isPanel ? 'A panelen tárolt panel-projekt megmaradt. Új projektet az Eszközök és hálózatok nézetben, a panel „Letöltés a panelre (USB)…” gombjával töltesz rá.' : 'A korábban letöltött PLC-program megmaradt.'));
        log('ok', `Firmware telepítve: ${label} → ${r.chip}`);
        done = true;
        if (isPanel) { toast('A panel firmware-e telepítve.', 'ok'); return; }
        S.port = port;
        connBtn.style.display = ''; connBtn.className = 'btn pri'; goBtn.className = 'btn';
        toast('Firmware telepítve.', 'ok');
      } catch (e) {
        progress(0, 'Sikertelen');
        addLog('HIBA: ' + e.message);
        if (/Failed to open|already open|InvalidState/i.test(e.message)) addLog('A port foglalt – zárd be az Arduino soros monitort vagy a másik Studio-ablakot.');
        log('err', 'Firmware-telepítés: ' + e.message);
      } finally { avrBusy = Math.max(0, avrBusy - 1); setBusy(false); }
    };
    goBtn.onclick = run;
    closeBtn.onclick = () => { if (!busy && closeFn) closeFn(null); };
    connBtn.onclick = async () => {
      if (closeFn) closeFn(null);
      setTarget('plc');
      toast('Várakozás az újraindult PLC-re…');
      await new Promise((r) => setTimeout(r, 1500));
      const p = await waitUsb(flashed, 10000);
      if (p) { flashed.flashed = true; await connectPort(p, false, flashed); } else usbMissing();
    };

    const body = h('div', {},
      browserWarn(),
      h('p', { style: { marginTop: 0 } }, 'A TaltosPLC Runtime firmware-t a Studio közvetlenül USB-n tölti fel – Arduino IDE nem kell. A korábban letöltött PLC-program a lapon marad.'),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, h('b', {}, 'Lap:'), sel, custom),
      verLine,
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '8px 0 2px' } }, manual, 'Kézi letöltési mód (ha az automatikus nem sikerül)'),
      h('div', { class: 'hint', style: { marginTop: 0 } }, 'Kézi mód: tartsd nyomva a BOOT gombot, nyomd meg és engedd el a RESET-et, majd engedd el a BOOT-ot – utána Telepítés.'),
      h('div', { class: 'progress' }, bar), phase,
      logBox,
      h('details', { class: 'fw-adv' }, h('summary', {}, 'Haladó: telepítés Arduino IDE-vel'),
        h('ol', {},
          h('li', {}, 'Arduino IDE 2 + Boards Manager: „esp32 by Espressif Systems” 3.x.'),
          h('li', {}, 'Nyisd meg: ', h('code', {}, 'firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino')),
          h('li', {}, 'Tools → Board: a lapod (pl. ESP32C6 Dev Module); C3/C6/S3-nál ', h('b', {}, 'USB CDC On Boot: Enabled'), '.'),
          h('li', {}, 'Upload.'))),
      h('div', { class: 'mf', style: { padding: '10px 0 0', borderTop: 'none' } }, closeBtn, connBtn, goBtn));
    modal('Firmware telepítése' + (prof.name ? ' – ' + prof.name : ''), body, [], { width: '640px', noEsc: true, onOpen: (m, c) => { closeFn = c; } });
    fwManifest().then((m) => { man = m; fill(); });
  }
  function shortcutsHelp() {
    const k = [['F9', 'Záróérintkező / ÉS bemenet'], ['F10', 'Nyitóérintkező / negált bemenet'], ['Shift+F7', 'Tekercs / hozzárendelés'], ['F8', 'Üres doboz (utasítás kiválasztása)'], ['Shift+F8', 'Ág nyitása a kijelölt elem után (LAD) / VAGY a kijelölés köré (FBD)'], ['Shift+F9', 'Ág zárása (bekötése)'], ['Nyilak, Home, End', 'Lépkedés az elemek között'], ['Enter vagy gépelés', 'A kijelölt elem operandusának beírása'], ['Húzás két pont között', 'Új párhuzamos ág (LAD)'], ['Húzás az ág elején / végén', 'Az ág átkötése egy zölddel jelölt pontra'], ['Ejtés a bal sínre', 'Új áramút a hálózatban'], ['Esc húzás közben', 'A húzás elvetése'], ['Érintkező a doboz bemenetére', 'Logika a doboz R / R1 / S1 … bemenete elé'],
      ['Del', 'Kijelölt elem / üres hálózat törlése'], ['Ctrl+A', 'A hálózat összes eleme'], ['Ctrl+X', 'Kivágás'], ['Ctrl+C / Ctrl+V', 'Elem vagy hálózat másolása / beillesztése'], ['Ctrl+Z / Ctrl+Y', 'Visszavonás / újra'], ['Ctrl+S', 'Mentés'], ['Ctrl+O', 'Megnyitás'],
      ['Ctrl+B', 'Fordítás'], ['F11', 'Kereszthivatkozások (a kijelölt operandusra)'], ['Ctrl+L', 'Letöltés'], ['Ctrl+K', 'Online kapcsolat'], ['Ctrl+M', 'Megfigyelés be/ki'], ['Ctrl+E', 'Kapcsolgatás kattintással be/ki'], ['Jobb klikk', 'Típus cseréje, adattípus, műveletek'], ['Tab', 'Operandus-szerkesztésnél: következő operandus'], ['Enter', 'Operandus-szerkesztésnél: rögzítés, ugrás a következő üres operandusra'], ['Shift+kattintás', 'Több elem kijelölése']];
    modal('Gyorsbillentyűk', h('div', { class: 'kbd-list' }, k.flatMap(([a, b]) => [h('kbd', {}, a), h('span', {}, b)])), [{ label: 'Bezárás', value: 1, cls: 'pri' }]);
  }
  function gettingStarted() {
    modal('Első lépések', h('div', {},
      h('ol', {},
        h('li', {}, 'A jobb oldali ', h('b', {}, 'Utasítások'), ' listából húzz elemeket a hálózatba (vagy jelölj ki egy elemet és használd az F9, F10, Shift+F7 és Shift+F8 billentyűket).'),
        h('li', {}, 'Kattints az operandus helyére (', h('span', { style: { color: 'var(--err)' } }, '<??.?>'), ') és írd be a változó nevét vagy a címet (pl. ', h('code', {}, '%I0.1'), '). Ismeretlen névnél a Studio felajánlja a változó létrehozását.'),
        h('li', {}, h('b', {}, 'Letöltés'), ' (Ctrl+L) – a PLC-térben a célrendszer a beépített szimulátor vagy a valódi PLC, a Gyakorlótérben mindig a szimulátor.'),
        h('li', {}, 'A jobb oldali ', h('b', {}, 'Online eszközök'), ' fülön kapcsolgathatod a szimulált bemeneteket, és láthatod a kimeneteket.'),
        h('li', {}, h('b', {}, 'Megfigyelés'), ' (Ctrl+M) – a hálózatokban zölden látszik az áramút, a dobozok mellett az aktuális értékek.')),
      h('p', { class: 'hint' }, 'Tipp: a Projektnavigátorban a Példaprojektek között kész feladatokat találsz.')), [{ label: 'Kezdjük!', value: 1, cls: 'pri' }], { width: '620px' });
  }
  const REPO = 'https://github.com/TaltosMuvek/TaltosPLC';
  // ---------- Kézikönyvek (docs/*.md): a build beágyazza (window.TPLC_DOCS), fejlesztői módban a ../docs/-ból töltődik ----------
  // A képek a GitHubról jönnek (a beágyazott Studio kicsi marad); internet nélkül a kép helyén a felirata látszik.
  const DOCS = { prog: { file: 'Programozas_kezikonyv.md', title: 'Programozási kézikönyv – adattípusok, példányok, megszakítások, idő' }, putget: { file: 'PUT_GET_kezikonyv.md', title: 'PUT/GET kézikönyv – adatcsere két PLC között' },
    eszkozblokk: { file: 'Eszkozblokkok_kezikonyv.md', title: 'Eszközök funkcióblokkjai – terepi eszköz vezérlése kész FB-vel' },
    eszkozkomm: { file: 'Eszkozkommunikacio_kezikonyv.md', title: 'Hálózati eszközök kommunikációs leírása – regiszterek, hibakódok, saját FB' } };
  // az eszközleíró azonosítója → a kommunikációs leírás fejezete (a címsorban szereplő típusnév)
  const DEV_DOC = Object.assign({ 'xy-md02': 'XY-MD02' }, Object.fromEntries(Object.entries(T.SIM_DEVS).map(([id, k]) => [id, k.model])));
  const DOC_RAW = 'https://raw.githubusercontent.com/TaltosMuvek/TaltosPLC/main/docs/';
  const docSlug = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');
  // egyszerű Markdown → DOM (címsor, bekezdés, lista, jelölőnégyzet, táblázat, idézet, kép, hivatkozás, kód, kiemelés)
  function mdToDom(md, onAnchor) {
    const root = h('div', { class: 'md-doc' });
    const inline = (txt) => {
      const out = [];
      const re = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*/g;
      let last = 0, m;
      while ((m = re.exec(txt))) {
        if (m.index > last) out.push(txt.slice(last, m.index));
        if (m[1] !== undefined) {
          const src = /^https?:/.test(m[2]) ? m[2] : DOC_RAW + m[2];
          const alt = m[1], img = h('img', { src, alt });
          const cap = h('figcaption', {}, alt);
          img.onerror = () => { img.remove(); cap.textContent = '[kép: ' + alt + ' – internetkapcsolattal látszik]'; };
          out.push(h('figure', {}, img, cap));
        } else if (m[3] !== undefined) {
          const href = m[4];
          out.push(href.startsWith('#') ? h('a', { href, onclick: (e) => { e.preventDefault(); onAnchor(href.slice(1)); } }, inline(m[3]))
            : h('a', { href: /^https?:/.test(href) ? href : REPO + '/blob/main/docs/' + href, target: '_blank', rel: 'noopener' }, inline(m[3])));
        } else if (m[5] !== undefined) out.push(h('code', {}, m[5]));
        else if (m[6] !== undefined) out.push(h('b', {}, inline(m[6])));
        else out.push(h('i', {}, inline(m[7])));
        last = re.lastIndex;
      }
      if (last < txt.length) out.push(txt.slice(last));
      return out;
    };
    const lines = String(md).replace(/\r/g, '').split('\n');
    let i = 0;
    const isBlockStart = (l) => /^(#{1,6} |> ?|\s*[-*] |\s*\d+\. |\||---\s*$|!\[)/.test(l) || !l.trim();
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { i++; continue; }
      let m;
      if ((m = /^(#{1,6}) (.*)$/.exec(l))) { root.append(h('h' + Math.min(6, m[1].length + 1), { id: docSlug(m[2]) }, inline(m[2]))); i++; continue; }
      if (/^---\s*$/.test(l)) { root.append(h('hr')); i++; continue; }
      if (/^> ?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^> ?/.test(lines[i])) buf.push(lines[i++].replace(/^> ?/, ''));
        root.append(h('blockquote', {}, inline(buf.join(' '))));
        continue;
      }
      if (/^\|/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const body = rows.filter((r, k) => k !== 1 || !/^\|[\s:|-]+\|?$/.test(r));
        root.append(h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, cells(body[0]).map((c) => h('th', {}, inline(c))))),
          h('tbody', {}, body.slice(1).map((r) => h('tr', {}, cells(r).map((c) => h('td', {}, inline(c))))))));
        continue;
      }
      if (/^\s*([-*]|\d+\.) /.test(l)) {
        const ordered = /^\s*\d+\. /.test(l);
        const list = h(ordered ? 'ol' : 'ul');
        // listaelemek: a folytatósorok az elem szövegéhez tartoznak (a kiemelés átnyúlhat a sorhatáron), a beljebb kezdett táblázat az elembe kerül
        const items = [];
        while (i < lines.length) {
          const cur = lines[i];
          const last = items.length ? items[items.length - 1] : null, part = last ? last.parts[last.parts.length - 1] : null;
          if (/^\s*([-*]|\d+\.) /.test(cur)) { items.push({ parts: [{ text: cur.replace(/^\s*([-*]|\d+\.) /, '') }] }); i++; }
          else if (last && /^\s+\|/.test(cur)) { if (part.table) part.table.push(cur.trim()); else last.parts.push({ table: [cur.trim()] }); i++; }
          else if (last && /^\s{2,}\S/.test(cur)) { if (part.table) last.parts.push({ text: cur.trim(), para: true }); else part.text += ' ' + cur.trim(); i++; }
          else if (items.length && !cur.trim() && /^\s{2,}\S/.test(lines[i + 1] || '')) i++;
          else break;
        }
        for (const it of items) {
          const chk = /^\[( |x)\] /.exec(it.parts[0].text);
          if (chk) it.parts[0].text = it.parts[0].text.slice(4);
          list.append(h('li', { class: chk ? 'md-check' : '' }, chk ? h('input', { type: 'checkbox' }) : null,
            it.parts.map((x) => (x.table ? mdToDom(x.table.join('\n'), onAnchor) : x.para ? h('p', {}, inline(x.text)) : inline(x.text)))));
        }
        root.append(list);
        continue;
      }
      const buf = [l]; i++;
      while (i < lines.length && !isBlockStart(lines[i])) buf.push(lines[i++]);
      root.append(h('p', {}, inline(buf.join(' '))));
    }
    return root;
  }
  // GET / PUT konfigurációja (Studio 0.10.5 – a mérnöki szoftverek „Properties → Configuration” lapja mintájára, két részben):
  //  • Kapcsolati paraméterek: helyi és partner végpont, interfész, alhálózat, cím, kapcsolat-azonosító (ID, 256-tól = W#16#100),
  //    kapcsolat neve – a kapcsolat a PLC kapcsolattáblájába (device.conns) kerül, az ID a dobozra;
  //  • Blokkparaméterek: olvasási / írási terület a partneren (ADDR_1: kezdőcím + hossz + típus → P#-mutató), tárolási /
  //    küldési terület a saját PLC-n (RD_1 / SD_1: változó szimbolikusan vagy kezdőcím + hossz), legfeljebb 4 területpár, ERROR / STATUS (BUSY nincs – TIA V20).
  // A kézi beírás a lábakon továbbra is megy.
  const PG_UNITS = ['BOOL', 'BYTE', 'WORD', 'INT', 'DWORD', 'DINT', 'REAL', 'CHAR', 'TIME'];
  // BOOL = egyetlen bit (ipari GET/PUT, bittömb nélkül): a kezdőcím bitje számít, a darabszám mindig 1
  const ptrBit = (a) => (a.unit === 'BOOL' ? a.bit || 0 : 0);
  function ptrText(a) {
    const n = a.unit === 'BOOL' ? 1 : a.n;
    return a.area === 'DB' ? `P#DB${a.db}.DBX${a.off}.${ptrBit(a)} ${a.unit} ${n}` : `P#${a.area}${a.off}.${ptrBit(a)} ${a.unit} ${n}`;
  }
  function ptrFields(text, def) {
    const m = /^P#\s?(?:DB(\d+)\.DBX|([IQM]))\s?(\d+)\.([0-7]) ([A-Z]+) (\d+)$/.exec(String(text || '').trim().toUpperCase().replace(/\s+/g, ' '));
    if (m && T.PTR_UNITS[m[5]] && (m[5] === 'BOOL' || m[4] === '0')) return { area: m[1] ? 'DB' : m[2], db: m[1] ? +m[1] : 1, off: +m[3], bit: m[5] === 'BOOL' ? +m[4] : 0, unit: m[5], n: m[5] === 'BOOL' ? 1 : +m[6] };
    const p = T.parsePtr(text);   // egyszerű cím: %MW100, %DB1.DBD0, %IW22, %M10.3 (bit)
    if (!p.error && String(text).trim()) {
      const unit = p.isBit ? 'BOOL' : p.len === 1 ? 'BYTE' : p.len === 2 ? 'WORD' : 'DWORD';
      const area = p.area === T.AREA.D ? 'DB' : p.area === T.AREA.I ? 'I' : p.area === T.AREA.Q ? 'Q' : 'M';
      return { area, db: p.db || 1, off: p.off, bit: p.bit || 0, unit, n: 1 };
    }
    return Object.assign({ area: 'DB', db: 1, off: 0, unit: 'BYTE', n: 1 }, def || {});
  }
  // a terület kezdőcíme szövegként (mint a blokkparaméterek „Kezdőcím” mezője): DB1.DBX0.0, M100.0, I2.0
  const startText = (a) => (a.area === 'DB' ? `DB${a.db}.DBX${a.off}.${ptrBit(a)}` : `${a.area}${a.off}.${ptrBit(a)}`);
  // a „Kezdőcím” mező értelmezése: DB1.DBX0.0, %DB1.DBB4, M100.0, %MB100, %MW100 (szó → hossz 1 WORD), I2.0 …
  function parseStart(text, areas) {
    const s = String(text || '').trim().toUpperCase().replace(/\s+/g, '').replace(/^P#/, '');
    if (!s) return { error: 'add meg a kezdőcímet (pl. DB1.DBX0.0 vagy M100.0)' };
    let m = /^%?DB(\d+)\.DB([XBWD])(\d+)(?:\.([0-7]))?$/.exec(s), r = null;
    if (m) r = { area: 'DB', db: +m[1], off: +m[3], bit: m[4] === undefined ? 0 : +m[4], w: m[2], bitForm: m[2] === 'X' };
    else if ((m = /^%?([IQM])([BWD]?)(\d+)(?:\.([0-7]))?$/.exec(s))) r = { area: m[1], db: 0, off: +m[3], bit: m[4] === undefined ? 0 : +m[4], w: m[2] || 'X', bitForm: !m[2] };
    if (!r) return { error: `érvénytelen kezdőcím: ${text} (pl. DB1.DBX0.0, M100.0)` };
    if (r.bitForm && m[4] === undefined) return { error: `a bitcímhez pont is kell (pl. ${r.area === 'DB' ? 'DB' + r.db + '.DBX' : r.area}${r.off}.0)` };
    if (r.area === 'DB' && !(r.db >= 1 && r.db <= 65535)) return { error: 'a DB száma 1…65535' };
    if (areas && !areas.includes(r.area)) return { error: `itt csak ${areas.join(', ')} terület adható meg` };
    if (r.off > 65535) return { error: 'túl nagy kezdőcím' };
    return r;
  }
  function pgParamsDialog(el, tab) {
    if (roStop()) return;
    const isGet = el.k === 'GET';
    const ni = S.sel.net;
    const me = S.project, dev = me.device;
    const pins = el.pins || {};
    const others = plcs().filter((x) => x !== me);
    const conns = dev.conns || [];
    const hasBus = T.hasRs485(dev);
    const pinRaw = String(pins.ID || '').trim(), pinId = T.connIdOf(pinRaw);
    const uniqName = () => { let k = conns.length + 1; while (conns.some((c) => c.name === 'Kapcsolat_' + k)) k++; return 'Kapcsolat_' + k; };
    const freshConn = (pp, id) => ({ id: id || T.nextConnId(dev), name: uniqName(), conn: pp && T.mbServerOf(pp.device).rtu && !T.mbServerOf(pp.device).putget && hasBus ? 'rtu' : 'wifi', partner: pp ? pp.id : '', host: '', ip: '', unit: 1 });
    let curConn = conns.find((c) => +c.id === pinId) || (!pinRaw ? conns[0] : null) || null;
    let draft = curConn ? Object.assign({}, curConn) : freshConn(others[0], pinId && pinId > 0 ? pinId : 0);

    // ---------------- Kapcsolati paraméterek ----------------
    const connSel = h('select', { id: 'pgp-conn' });
    const fillConnSel = () => {
      connSel.innerHTML = '';
      for (const c of conns) connSel.append(h('option', { value: 'c' + c.id, selected: curConn === c }, `${c.name} (ID ${T.connIdText(c.id)})`));
      connSel.append(h('option', { value: 'new', selected: !curConn }, '‹új kapcsolat›'));
    };
    fillConnSel();
    const nameIn = h('input', { id: 'pgp-name', oninput: (e) => { draft.name = e.target.value.trim(); } });
    const partnerSel = h('select', { id: 'pgp-partner' });
    const mediumSel = h('select', { id: 'pgp-medium' });
    const idIn = h('input', { id: 'pgp-idnum', type: 'number', min: 1, max: 65535, oninput: (e) => { draft.id = Math.round(+e.target.value) || 0; updConn(); } });
    const idHex = h('code', { id: 'pgp-idhex' });
    const addrIn = h('input', { id: 'pgp-paddr', oninput: (e) => { const v = e.target.value.trim().toLowerCase(); if (draft.conn === 'rtu') draft.unit = Math.round(+v) || 0; else if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) { draft.ip = v; draft.host = ''; } else { draft.host = v; draft.ip = ''; } updConn(true); } });
    const cell = (id) => h('td', { id });
    const cLocalEp = cell('pgp-l-ep'), cLocalIf = cell('pgp-l-if'), cLocalSn = cell('pgp-l-sn'), cLocalAd = cell('pgp-l-ad');
    const cPartIf = cell('pgp-p-if'), cPartSn = cell('pgp-p-sn'), cPartAd = cell('pgp-p-ad');
    const connMsgs = h('div', { id: 'pgp-conn-msgs' });
    const ipOf = (p) => (p ? T.plcIpOf(p.device) : '');
    const snName = (p) => { const n = p && T.netIfOf(p.device); const sn = n && n.subnet ? T.subnetById(S.sol, n.subnet) : null; return sn ? sn.name : 'nincs alhálózatban'; };
    const ifText = (p, kind) => (kind === 'rtu' ? 'RS485 [X2] – TáltosBus' : (p && plcMedium(p) === 'eth' ? 'Ethernet [X1]' : 'WiFi [X1]') + ' – TáltosNet');
    function updConn(keepAddr) {
      const pp = draft.partner ? plcById(draft.partner) : null;
      nameIn.value = draft.name;
      partnerSel.innerHTML = '';
      for (const x of others) partnerSel.append(h('option', { value: x.id, selected: pp === x }, `${x.device.name} [${(T.catalogOf(x.device) || {}).name || 'PLC'}]`));
      partnerSel.append(h('option', { value: '', selected: !pp }, 'Nem megadott (projekten kívüli eszköz)'));
      mediumSel.innerHTML = '';
      for (const [v, t] of Object.entries(T.COMM_KINDS)) mediumSel.append(h('option', { value: v, selected: draft.conn === v, disabled: v === 'rtu' && !hasBus && draft.conn !== 'rtu' }, t));
      idIn.value = draft.id || '';
      idHex.textContent = draft.id >= 1 && draft.id <= 65535 ? T.connIdText(draft.id) : '?';
      cLocalEp.textContent = `${dev.name} [${(T.catalogOf(dev) || {}).name || 'PLC'}]`;
      cLocalIf.textContent = ifText(me, draft.conn);
      cPartIf.textContent = pp ? ifText(pp, draft.conn) : draft.conn === 'rtu' ? 'RS485 – TáltosBus' : 'TáltosNet';
      cLocalSn.textContent = draft.conn === 'rtu' ? 'RS485-busz' : snName(me);
      cPartSn.textContent = draft.conn === 'rtu' ? 'RS485-busz' : pp ? snName(pp) : '–';
      cLocalAd.textContent = draft.conn === 'rtu' ? 'master' : ipOf(me) || 'az eszközön beállítva';
      cPartAd.innerHTML = '';
      if (pp) cPartAd.append(draft.conn === 'rtu' ? `slave-cím ${T.mbServerOf(pp.device).unit}` : ipOf(pp) || `nincs a projektben (${pp.device.host || T.hostNameFor(pp.device.name)}.local)`);
      else {
        if (!keepAddr) addrIn.value = draft.conn === 'rtu' ? String(draft.unit || 1) : draft.ip || draft.host || '';
        addrIn.placeholder = draft.conn === 'rtu' ? 'slave-cím 1…247' : 'IP-cím, pl. 192.168.0.20';
        cPartAd.append(addrIn);
      }
      const msgs = [];
      const W = (t, bad) => msgs.push(h('p', { class: bad ? 'cat-warn bad' : 'cat-warn' }, t));
      if (!(draft.id >= 1 && draft.id <= 65535)) W('A kapcsolat-azonosító 1…65535 lehet.', true);
      else if (conns.some((c) => c !== curConn && +c.id === +draft.id)) W(`A(z) ${T.connIdText(draft.id)} azonosítót már egy másik kapcsolat használja.`, true);
      if (pp) {
        const ps = T.mbServerOf(pp.device);
        if (!ps.putget) W(`A partneren (${pp.device.name}) nincs engedélyezve a PUT/GET-hozzáférés. Állítsd be ott: Eszközkonfiguráció → Védelem és biztonság → Kapcsolati mechanizmusok → „PUT/GET-hozzáférés engedélyezése a távoli partnereknek”. Enélkül a kérés ERROR = 1, STATUS 2-vel (negatív nyugta) tér vissza.`);
        if (draft.conn === 'rtu' && !ps.rtu) W(`A partneren (${pp.device.name}) nincs bekapcsolva a TáltosBus-eszköz mód (RS485 slave) – Eszközkonfiguráció → Eszközök közti kommunikáció.`);
        if (draft.conn !== 'rtu' && !ipOf(pp)) W(`A partner IP-címe nincs a projektben – állítsd be a partner TáltosNet-interfészén (IP-cím beállítása a projektben).`);
        if (draft.conn !== 'rtu' && ipOf(me) && ipOf(pp)) { const r = T.ipReach(dev, ipOf(pp)); if (r) W(r, true); }
        if (draft.conn !== 'rtu') { const a = T.netIfOf(dev).subnet, b = T.netIfOf(pp.device).subnet; if (!a || a !== b) msgs.push(h('p', { class: 'hint', id: 'pgp-nosubnet' }, 'A két PLC még nincs ugyanabban az alhálózatban. A kapcsolat így is működik, ha a címük egy hálózatba esik, de a projektben érdemes összekötni őket: Eszközök és hálózatok → a WiFi-portot húzd az alhálózat zöld vonalára (vagy TáltosNet-interfész → Alhálózat).')); }
      } else if (draft.conn !== 'rtu' && !draft.ip) W('Projekten kívüli partnernél add meg a partner IP-címét.');
      if (draft.conn === 'rtu' && !hasBus) W('Ennek a CPU-nak nincs RS485-portja (a „C” változat kell).', true);
      if (curConn) {
        const users = pgUsers(curConn.id).filter((u) => u.el !== el).length;
        if (users) msgs.push(h('p', { class: 'hint' }, `Ezt a kapcsolatot még ${users} GET/PUT utasítás használja – a módosítás azokra is vonatkozik.`));
      }
      connMsgs.replaceChildren(...msgs);
    }
    connSel.onchange = () => {
      const v = connSel.value;
      curConn = v === 'new' ? null : conns.find((c) => 'c' + c.id === v) || null;
      draft = curConn ? Object.assign({}, curConn) : freshConn(others[0]);
      updConn();
    };
    partnerSel.onchange = () => {
      draft.partner = partnerSel.value;
      const pp = draft.partner ? plcById(draft.partner) : null;
      if (pp && curConn === null && /^Kapcsolat_\d+$/.test(draft.name)) { /* a név marad */ }
      if (pp && draft.conn === 'rtu' && !T.mbServerOf(pp.device).rtu) draft.conn = 'wifi';
      updConn();
    };
    mediumSel.onchange = () => { draft.conn = mediumSel.value; updConn(); };
    updConn();
    const connPane = h('div', { class: 'pgp-pane', id: 'pgp-pane-conn' },
      h('div', { class: 'props' }, h('label', {}, 'Kapcsolat neve'), h('span', { class: 'pgp-row' }, connSel, nameIn)),
      h('table', { class: 'grid pgp-ct', id: 'pgp-ctab' },
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Helyi'), h('th', {}, 'Partner'))),
        h('tbody', {},
          h('tr', {}, h('th', {}, 'Végpont'), cLocalEp, h('td', {}, partnerSel)),
          h('tr', {}, h('th', {}, 'Interfész'), cLocalIf, cPartIf),
          h('tr', {}, h('th', {}, 'Hálózat'), h('td', { colspan: 2 }, mediumSel)),
          h('tr', {}, h('th', {}, 'Alhálózat'), cLocalSn, cPartSn),
          h('tr', {}, h('th', {}, 'Cím'), cLocalAd, cPartAd),
          h('tr', {}, h('th', {}, 'Kapcsolat-azonosító (ID)'), h('td', { colspan: 2 }, h('span', { class: 'pgp-row' }, idIn, '=', idHex, h('span', { class: 'hint' }, 'ez kerül a doboz ID bemenetére')))))),
      h('p', { class: 'hint' }, 'A kapcsolatot a saját PLC (kliens) kezdeményezi, a partner csak kiszolgál: a partner programjában nem kell utasítás, csak engedélyezni kell a PUT/GET-hozzáférést. Egy kapcsolatot több GET/PUT is használhat.'),
      connMsgs);

    // ---------------- Blokkparaméterek ----------------
    // TIA V20: legfeljebb 4 területpár (ADDR_1..4 ↔ RD_1..4 / SD_1..4); a mezők mindig a kiválasztott párt mutatják
    const remAreas = isGet ? ['DB', 'M', 'I', 'Q'] : ['DB', 'M'];
    const lpre = isGet ? 'RD_' : 'SD_';
    const mkArea = (k) => {
      const rt = String(pins['ADDR_' + k] || '').trim();
      const rem = ptrFields(rt);
      if (!remAreas.includes(rem.area)) rem.area = 'DB';
      const lt = String(pins[lpre + k] || '').trim();
      const lp = /^P#/i.test(lt);
      return { rem, rText: rt ? startText(rem) : '', loc: ptrFields(lp ? lt : '', { area: 'M', off: 100, unit: rem.unit, n: rem.n }), lText: lp ? startText(ptrFields(lt)) : lt, lAbs: lp };
    };
    const areasD = Array.from({ length: T.varPinCount(el) || 1 }, (_, i) => mkArea(i + 1));
    let ca = 0;
    let rem = areasD[0].rem, loc = areasD[0].loc;
    const unitSel = (id, get, f) => h('select', { id, onchange: (e) => { get().unit = e.target.value; f(); } }, PG_UNITS.map((u) => h('option', { value: u }, u)));
    const numIn = (id, get, f) => h('input', { id, type: 'number', min: 1, max: 200, oninput: (e) => { get().n = Math.max(0, parseInt(e.target.value, 10) || 0); f(); } });
    // távoli terület
    const rStart = h('input', { id: 'pgp-r-start', placeholder: isGet ? 'pl. DB1.DBX0.0' : 'pl. DB1.DBX0.0 vagy M200.0', oninput: () => updBlk() });
    const rN = numIn('pgp-r-n', () => rem, () => updBlk()), rUnit = unitSel('pgp-r-unit', () => rem, () => updBlk());
    const rPtr = h('code', { id: 'pgp-r-ptr' }), rMsg = h('div', { id: 'pgp-r-msg', class: 'hint' });
    // helyi terület: változó (szimbolikusan) vagy kezdőcím + hossz
    const lStart = h('input', { id: 'pgp-l-start', placeholder: isGet ? 'pl. "Adatok".Fogadott' : 'pl. "Kuldes"', oninput: () => updBlk() });
    lStart.addEventListener('change', () => updBlk());
    const lN = numIn('pgp-l-n', () => loc, () => updBlk()), lUnit = unitSel('pgp-l-unit', () => loc, () => updBlk());
    const lPtr = h('code', { id: 'pgp-l-ptr' }), lMsg = h('div', { id: 'pgp-l-msg', class: 'hint' });
    const outIn = (pn, ph) => withSuggest(h('input', { id: 'pgp-o-' + pn.toLowerCase(), value: pins[pn] || '', placeholder: ph }), null);
    const oErr = outIn('ERROR', 'nem kötelező'), oSt = outIn('STATUS', 'nem kötelező – a hibakereséshez ajánlott (Word)');
    const blkMsg = h('div', { id: 'pgp-check', class: 'hint' });
    const hRem = h('h5', { id: 'pgp-h-rem' }), hLoc = h('h5', { id: 'pgp-h-loc' });
    const areaSel = h('select', { id: 'pgp-area', onchange: (e) => selArea(+e.target.value) });
    const areaAdd = h('button', { class: 'btn', id: 'pgp-area-add', onclick: () => { saveArea(); if (areasD.length < 4) { areasD.push(mkArea(99)); selArea(areasD.length - 1); } } }, '+ Terület');
    const areaDel = h('button', { class: 'btn', id: 'pgp-area-del', onclick: () => { if (areasD.length > 1) { areasD.splice(ca, 1); selArea(Math.min(ca, areasD.length - 1), true); } } }, 'Terület törlése');
    let rRes = null, lRes = null;
    const localInfo = (s, lo) => {
      if (!s) return { error: `add meg a saját területet: egy változót, vagy egy kezdőcímet (pl. M100.0) a hosszal` };
      const st = parseStart(s, null);
      if (!st.error && st.bitForm) {
        if (!['DB', 'M'].includes(st.area)) return { error: 'a saját oldalon kezdőcímmel csak DB- vagy M-terület adható meg (vagy egy változó)' };
        if (st.bit && lo.unit !== 'BOOL') return { error: 'a terület csak bájthatáron kezdődhet (….0) – egy bithez a BOOL típust válaszd' };
        lo.area = st.area; lo.db = st.db || 1; lo.off = st.off; lo.bit = st.bit;
        if (lo.unit === 'BOOL') lo.n = 1;
        return { abs: true, bit: lo.unit === 'BOOL', bytes: lo.n * T.PTR_UNITS[lo.unit], text: ptrText(lo) };
      }
      const v = normalizeOperand(s, 'pin:' + lpre + '1');
      const ctx = symCtxFor(block());
      let o = T.parseOperand(v, ctx);
      if (o.error) { const w = T.parseOperandRaw(v, ctx); if (!w.error && w.arr && w.kind === 'mem') o = Object.assign({}, w, { bytes: (T.TYPE_SIZE[w.type] || 0) * w.arr.n, isArr: true }); }
      if (o.unknownTag || o.unknownLocal) return { sym: true, text: v, bytes: 0, note: `„${o.unknownTag || o.unknownLocal}” még nincs definiálva – OK után felveheted.` };
      if (o.error) return { error: o.error };
      if (o.kind !== 'mem') return { error: 'memóriaterület kell, nem állandó' };
      if (o.type === T.T.BOOL && o.isArr) return { error: 'Bool-tömb nem lehet (egyetlen Bool igen, vagy bájtos terület)' };
      if (o.area === T.AREA.L) return { error: 'ideiglenes (Temp) változó nem lehet – a kérés több cikluson át tart' };
      if (o.dyn) return { error: 'változó indexű tömbelem nem lehet' };
      if (o.type === T.T.BOOL) return { sym: true, bit: true, text: v, bytes: 1, type: 'Bool (1 bit)' };
      return { sym: true, text: v, bytes: o.isArr ? o.bytes : T.TYPE_SIZE[o.type] || 0, type: o.isArr ? 'tömb' : T.TYPE_NAME[o.type] };
    };
    const remoteInfo = (txt, rm) => {
      const st = parseStart(txt, remAreas);
      if (st.error) return { error: st.error };
      if (st.bit && rm.unit !== 'BOOL') return { error: 'a terület csak bájthatáron kezdődhet (….0) – egy bithez a BOOL típust válaszd' };
      rm.area = st.area; rm.db = st.db || 1; rm.off = st.off; rm.bit = st.bit;
      if (rm.unit === 'BOOL') rm.n = 1;
      return { text: ptrText(rm), bit: rm.unit === 'BOOL', bytes: rm.n * T.PTR_UNITS[rm.unit] };
    };
    function saveArea() { const d = areasD[ca]; d.rText = rStart.value; d.lText = lStart.value; }
    function selArea(k, noSave) {
      if (!noSave) saveArea();
      ca = k; const d = areasD[ca]; rem = d.rem; loc = d.loc;
      rStart.value = d.rText; rN.value = rem.n; rUnit.value = rem.unit;
      lStart.value = d.lText; lN.value = loc.n; lUnit.value = loc.unit;
      areaSel.replaceChildren(...areasD.map((_, i) => h('option', { value: i, selected: i === ca }, `${i + 1}. terület (ADDR_${i + 1} ↔ ${lpre}${i + 1})`)));
      areaAdd.disabled = areasD.length >= 4; areaDel.disabled = areasD.length <= 1;
      hRem.textContent = (isGet ? 'Olvasási terület a partneren' : 'Írási terület a partneren') + ` (ADDR_${ca + 1})`;
      hLoc.textContent = (isGet ? 'Tárolási terület a saját PLC-n' : 'Küldési terület a saját PLC-n') + ` (${lpre}${ca + 1})`;
      updBlk();
    }
    function updBlk() {
      rRes = remoteInfo(rStart.value, rem);
      const rb = rRes.error ? 0 : rRes.bytes;
      rPtr.textContent = rRes.error ? '–' : rRes.text;
      const umax1 = T.pgUserMax(isGet, [rb]);
      rMsg.textContent = rRes.error ? rRes.error : `= ${rb} bájt` + (rb > umax1 ? ` – egy területtel legfeljebb ${umax1} bájt!` : rem.n < 1 ? ' – a hossz legalább 1' : '');
      rMsg.className = rRes.error || rb > umax1 || rem.n < 1 ? 'err' : 'hint';
      lRes = localInfo(lStart.value.trim(), loc);
      const absL = !!(lRes && lRes.abs);
      lN.disabled = lUnit.disabled = !absL;
      lPtr.textContent = lRes.error ? '–' : lRes.text;
      lMsg.textContent = lRes.error ? lRes.error : lRes.abs ? `= ${lRes.bytes} bájt` : lRes.bytes ? `változó: ${lRes.type}, ${lRes.bytes} bájt (a hossz a változóból adódik)` : lRes.note || '';
      lMsg.className = lRes.error ? 'err' : 'hint';
      const msgs = [];
      rN.disabled = rem.unit === 'BOOL'; if (rem.unit === 'BOOL') rN.value = 1;
      if (absL && loc.unit === 'BOOL') { lN.disabled = true; lN.value = 1; }
      if (!rRes.error && !lRes.error && (lRes.bytes || lRes.abs) && !!rRes.bit !== !!lRes.bit) msgs.push(rRes.bit ? 'A partner területe egyetlen bit (BOOL), ezért a saját oldal is egy Bool legyen.' : 'A saját oldal egyetlen bit (Bool), ezért a partner területe is BOOL legyen (Hossz: 1 BOOL).');
      // ipari kézikönyv: GET – a tároló (RD_i) legalább akkora, mint a kiolvasott terület; PUT – a partner területe (ADDR_i) legalább akkora, mint a küldött
      if (!rRes.error && !lRes.error && lRes.bytes && isGet && lRes.bytes < rb) msgs.push(`A tárolási terület (${lRes.bytes} bájt) kisebb, mint a kiolvasandó terület (${rb} bájt).`);
      if (!rRes.error && !lRes.error && lRes.bytes && !isGet && lRes.bytes > rb) msgs.push(`A küldési terület (${lRes.bytes} bájt) nagyobb, mint a partner írási területe (${rb} bájt).`);
      let tot = 0; const lens = []; areasD.forEach((d, i) => { const r = i === ca ? rRes : remoteInfo(d.rText, Object.assign({}, d.rem)); if (!r.error) { tot += r.bytes; lens.push(r.bytes); } });
      const umax = T.pgUserMax(isGet, lens.length ? lens : [0]);
      if (tot > umax) msgs.push(`A területek együtt ${tot} bájtosak – ${areasD.length} területpárral egy kérés legfeljebb ${umax} bájt (páratlan hosszú területenként 1 bájttal kevesebb).`);
      blkMsg.textContent = msgs.length ? msgs.join(' ') : rRes.error || lRes.error ? '' : 'Rendben.';
      blkMsg.className = msgs.length ? 'err' : 'hint';
    }
    const fld = (lbl, ...c) => [h('label', {}, lbl), h('span', { class: 'pgp-row' }, ...c)];
    const blkPane = h('div', { class: 'pgp-pane', id: 'pgp-pane-blk' },
      h('h5', {}, 'Bemenetek'),
      h('div', { class: 'props' }, ...fld('Kérés indítása (REQ)', h('span', { class: 'hint' }, 'a doboz előtti logika (RLO) felfutó éle indít egy kérést – pl. egy órajelbit („Clock_1Hz”) vagy egy nyomógomb érintkezője'))),
      h('div', { class: 'props' }, ...fld('Területpár', areaSel, areaAdd, areaDel, h('span', { class: 'hint' }, 'legfeljebb 4 – a doboz ✱ jelével vagy jobb klikkel a lábon is bővíthető'))),
      hRem,
      h('div', { class: 'props pgp-area' },
        ...fld('Kezdőcím', rStart, h('span', { class: 'hint' }, isGet ? 'DB, M, I vagy Q – a partner abszolút címe' : 'DB vagy M – a partner abszolút címe')),
        ...fld('Hossz', rN, rUnit),
        ...fld('Mutató', rPtr), h('label', {}, ''), rMsg),
      h('p', { class: 'hint' }, 'A partner adatait csak abszolút címmel lehet elérni: DB-nél a partner DB-jének száma és a változó eltolása (a partner DB-szerkesztőjének Eltolás oszlopa – csak szabványos, nem optimalizált elérésű DB-nél látszik és érhető el).'),
      hLoc,
      h('div', { class: 'props pgp-area' },
        ...fld('Kezdőcím / változó', withSuggest(lStart, null)),
        ...fld('Hossz', lN, lUnit, h('span', { class: 'hint' }, 'csak kezdőcímnél (pl. M100.0)')),
        ...fld('Átadott érték', lPtr), h('label', {}, ''), lMsg),
      h('h5', {}, 'Kimenetek'),
      h('div', { class: 'props' },
        ...fld(isGet ? 'Új adat (NDR)' : 'Kész (DONE)', h('span', { class: 'hint' }, 'a doboz kimenete (áramút) – egy ciklusig 1, amikor ' + (isGet ? 'minden terület megérkezett' : 'a partner nyugtázta az írást'))),
        ...fld('Hiba (ERROR)', oErr), ...fld('Állapot (STATUS)', oSt, h('span', { class: 'hint' }, 'egy ciklusig érvényes; 25 = folyamatban, ERROR = 1 mellett a hibakód'))),
      blkMsg);
    selArea(0, true);

    // ---------------- Fülek ----------------
    let cur = tab || (curConn && pinRaw ? 'blk' : 'conn');
    const tabBtns = h('div', { class: 'tabs2 pgp-tabs' });
    const showTab = () => {
      tabBtns.replaceChildren(
        h('button', { class: cur === 'conn' ? 'on' : '', id: 'pgp-tab-conn', onclick: () => { cur = 'conn'; showTab(); } }, 'Kapcsolati paraméterek'),
        h('button', { class: cur === 'blk' ? 'on' : '', id: 'pgp-tab-blk', onclick: () => { cur = 'blk'; showTab(); } }, 'Blokkparaméterek'));
      connPane.style.display = cur === 'conn' ? '' : 'none';
      blkPane.style.display = cur === 'blk' ? '' : 'none';
    };
    showTab();
    const body = h('div', { class: 'pgp' },
      h('p', { class: 'hint' }, isGet ? 'GET: adat olvasása a partner PLC memóriájából a saját memóriába, a REQ felfutó élére.' : 'PUT: adat írása a saját memóriából a partner PLC memóriájába, a REQ felfutó élére.'),
      tabBtns, connPane, blkPane);
    modal(`${el.k} [${el.inst || el.k + '_DB'}] – konfiguráció`, body, [{ label: 'Mégse', value: null }, { label: 'OK', value: 'ok', cls: 'pri' }], { width: 'min(720px, 94vw)' }).then((v) => {
      if (v !== 'ok') return;
      saveArea();
      const res = areasD.map((d) => {
        const r = remoteInfo(d.rText, d.rem), l = localInfo(String(d.lText || '').trim(), d.loc);
        return { addr: !r.error ? r.text : String(d.rText || '').trim(), loc: l && (l.abs || l.text) ? l.text : String(d.lText || '').trim(), sym: l && l.sym };
      });
      const id = Math.round(+draft.id) || 0;
      mutate(() => {
        dev.conns = dev.conns || [];
        const c = Object.assign({}, draft, { id, name: draft.name || uniqName() });
        if (curConn) {
          const old = +curConn.id;
          Object.assign(curConn, c);
          // az azonosító változásakor a többi GET/PUT is a kapcsolatot követi (mint az iparban: az ID a kapcsolathoz tartozik)
          if (old !== id) for (const u of pgUsers(old)) u.el.pins.ID = T.connIdText(id);
        } else dev.conns.push(c);
        el.pins = el.pins || {};
        el.pins.ID = T.connIdText(id);
        for (let k = 1; k <= 4; k++) { delete el.pins['ADDR_' + k]; delete el.pins[lpre + k]; }
        el.n = res.length;
        res.forEach((r, i) => { if (r.addr) el.pins['ADDR_' + (i + 1)] = r.addr; if (r.loc) el.pins[lpre + (i + 1)] = r.loc; });
        delete el.pins.BUSY;
        for (const [pn, inp] of [['ERROR', oErr], ['STATUS', oSt]]) { const t = normalizeOperand(inp.value.trim(), 'pin:' + pn); if (t) el.pins[pn] = t; else delete el.pins[pn]; }
      });
      const symI = res.findIndex((r) => r.sym && r.loc);
      if (symI >= 0) maybeDefineTag(ni, el.id, 'pin:' + lpre + (symI + 1), res[symI].loc);
    });
  }
  // a PLC programjában a megadott azonosítójú kapcsolatot használó GET/PUT dobozok
  function pgUsers(id, plc) {
    const out = [];
    for (const b of (plc || S.project).blocks || []) for (const n of b.networks || []) T.walk(n.root, (x) => { if (x.t === 'B' && T.BOX[x.k] && T.BOX[x.k].remote && T.connIdOf((x.pins || {}).ID) === +id) out.push({ el: x, block: b }); });
    return out;
  }
  // Kapcsolatok nézet: egy PUT/GET-kapcsolat kijelölése ({ kind: 'pgc', id: '<plcId>~<ID>' })
  function pgConnOfSel(s) {
    const k = String(s.id).lastIndexOf('~'); const p = plcById(String(s.id).slice(0, k)); if (!p) return null;
    const c = (p.device.conns || []).find((x) => String(x.id) === String(s.id).slice(k + 1));
    return c ? { plc: p, c } : null;
  }
  function pgConnProps(box, x) {
    const { plc: p, c } = x, pp = c.partner ? plcById(c.partner) : null;
    const users = pgUsers(c.id, p);
    box.append(h('h4', {}, `PUT/GET-kapcsolat: ${c.name} · ${p.device.name} → ${pp ? pp.device.name : 'nem megadott partner'}`),
      h('table', { class: 'grid', id: 'nv-pgc-tab' },
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Helyi (kliens)'), h('th', {}, 'Partner (szerver)'))),
        h('tbody', {},
          h('tr', {}, h('th', {}, 'Végpont'), h('td', {}, p.device.name), h('td', {}, pp ? pp.device.name : 'nem megadott')),
          h('tr', {}, h('th', {}, 'Hálózat'), h('td', { colspan: 2 }, T.COMM_KINDS[c.conn] || c.conn)),
          h('tr', {}, h('th', {}, 'Cím'), h('td', {}, c.conn === 'rtu' ? 'master' : T.plcIpOf(p.device) || 'az eszközön'), h('td', {}, c.conn === 'rtu' ? `slave-cím ${pp ? T.mbServerOf(pp.device).unit : c.unit}` : (pp ? T.plcIpOf(pp.device) : c.ip) || '–')),
          h('tr', {}, h('th', {}, 'Kapcsolat-azonosító (ID)'), h('td', { colspan: 2 }, `${c.id} = ${T.connIdText(c.id)}`)),
          h('tr', {}, h('th', {}, 'PUT/GET a partneren'), h('td', { colspan: 2 }, pp ? (T.mbServerOf(pp.device).putget ? 'engedélyezve' : 'NINCS engedélyezve (STATUS 2)') : 'a partneren kell engedélyezni')))),
      h('p', { class: 'hint' }, users.length ? `Használja: ${users.map((u) => `${u.el.k} „${u.el.inst || ''}” (${u.block.name})`).join(', ')}.` : 'Egyik GET/PUT utasítás sem használja még.'),
      h('div', { class: 'nv-btns' },
        h('button', { class: 'btn', onclick: () => { activatePlc(p.id, true); openTab('device'); } }, 'Kapcsolattábla (Eszközkonfiguráció)'),
        h('button', { class: 'btn warn', id: 'nv-pgc-del', onclick: () => deletePgConn(x) }, 'Kapcsolat törlése…')));
  }
  async function deletePgConn(x) {
    if (!x) return;
    const users = pgUsers(x.c.id, x.plc);
    if (!(await confirmBox('PUT/GET-kapcsolat törlése', `Törlöd a(z) „${x.c.name}” (ID ${T.connIdText(x.c.id)}) kapcsolatot a(z) ${x.plc.device.name} kapcsolattáblájából?` + (users.length ? ` ${users.length} GET/PUT utasítás hivatkozik rá – azok fordítási hibát adnak, amíg másik kapcsolatot nem választasz.` : ''), 'Törlés'))) return;
    mutate(() => { x.plc.device.conns = x.plc.device.conns.filter((c) => c !== x.c); S.netSel = null; });
  }
  // chapter: annál a fejezetnél nyílik, amelynek a címében szerepel
  async function openDoc(key, chapter) {
    const d = DOCS[key];
    let md = window.TPLC_DOCS && window.TPLC_DOCS[key];
    if (!md) { try { const r = await fetch('../docs/' + d.file); if (r.ok) md = await r.text(); } catch (e) { /* nincs */ } }
    if (!md) { window.open(REPO + '/blob/main/docs/' + d.file, '_blank'); return; }
    let scroller = null;
    const goAnchor = (id) => { const t = scroller && scroller.querySelector('#' + CSS.escape(id)); if (t) t.scrollIntoView({ block: 'start' }); };
    const body = mdToDom(md, goAnchor);
    body.id = 'doc-' + key;
    modal(d.title, body, [{ label: 'Megnyitás a GitHubon', value: 'gh' }, { label: 'Bezárás', value: 1, cls: 'pri' }], {
      width: 'min(980px, 94vw)', focus: '.mb',   // nem a szöveg jelölőnégyzetére: az odagörgetné az ablakot
      onOpen: (m) => { m.style.maxWidth = '980px'; m.classList.add('doc-modal'); scroller = m.querySelector('.mb'); scroller.tabIndex = -1; scroller.style.outline = 'none'; const c = chapter && [...body.querySelectorAll('h3')].find((x) => x.textContent.includes(chapter)); if (c) requestAnimationFrame(() => c.scrollIntoView({ block: 'start' })); },
    }).then((v) => { if (v === 'gh') window.open(REPO + '/blob/main/docs/' + d.file, '_blank'); });
  }
  function diagText(withProject) {
    const c = S.compiled;
    const lines = [
      'TaltosPLC Studio ' + T.VERSION + (window.TPLC_BUILD ? ' (' + window.TPLC_BUILD + ')' : ''),
      'Környezet: ' + (window.taltosDesktop ? 'asztali alkalmazás' : location.protocol === 'file:' ? 'helyi fájl' : location.host) + ' | ' + navigator.userAgent,
      'Web Serial: ' + ('serial' in navigator ? 'van' : 'nincs') + ' | Téma: ' + S.theme + ' | Nyelv: ' + (S.project ? block().lang : '–'),
      'Cél: ' + (S.target === 'sim' ? 'Szimulátor, CPU ' + (S.sim.vm ? S.sim.state : 'nincs program') + (S.sim.fault ? ', hiba: ' + S.sim.fault : '') : 'ESP32, ' + (S.plc ? `${S.plc.chip} FW ${S.plc.firmware} CPU ${S.plc.state}${S.plc.fault ? ' hiba: ' + S.plc.fault : ''}` : 'nincs kapcsolat')),
      'Megfigyelés: ' + (S.monitor ? 'be' : 'ki') + ' | Kapcsolgatás: ' + (S.toggleMode ? 'be' : 'ki') + ' | Aktív fül: ' + S.active,
      'Projekt: ' + (S.sol ? S.sol.name : '–') + ' (' + plcs().length + ' PLC), aktív: ' + (S.project ? S.project.device.name : '–') + ', ' + (S.project ? block().networks.length : 0) + ' hálózat, ' + (S.project ? S.project.tags.length : 0) + ' változó',
      'Fordítás: ' + (c ? `${c.errors.length} hiba, ${c.warnings.length} figyelmeztetés, ${c.image.length} bájt, CRC ${c.crc.toString(16)}` : 'nincs'),
    ];
    if (c && c.errors.length) lines.push('Hibák:', ...c.errors.slice(0, 10).map((e) => '  - ' + e.msg));
    lines.push('Napló (legutóbbi):', ...S.log.slice(0, 25).map((l) => `  ${l.t} [${l.type}] ${l.msg}`));
    if (withProject) lines.push('', '--- PROJEKT (.taltos) ---', JSON.stringify(S.sol ? solData() : null));
    return lines.join('\n');
  }
  function bugReport() {
    const projCb = h('input', { type: 'checkbox' });
    const ta = h('textarea', { readonly: true, style: { width: '100%', height: '220px', fontFamily: 'var(--mono)', fontSize: '11.5px', border: '1px solid var(--line)', borderRadius: '5px', padding: '6px' } }, diagText(false));
    projCb.addEventListener('change', () => { ta.value = diagText(projCb.checked); });
    const copy = async () => {
      try { await navigator.clipboard.writeText(ta.value); toast('Vágólapra másolva – illeszd be a hibajelentésbe vagy a chatbe.', 'ok'); }
      catch (e) { ta.select(); document.execCommand('copy'); toast('Vágólapra másolva.', 'ok'); }
    };
    const body = h('div', {},
      h('p', { style: { marginTop: 0 } }, 'Ez a szöveg segít megtalálni a hibát. Másold ki, és illeszd be a GitHub hibajelentésbe (vagy a chatbe). Írd mellé, mit csináltál és mi történt.'),
      ta,
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' } }, projCb, 'A teljes projekt csatolása (ha a hiba egy adott programnál jön elő)'),
      h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
        h('button', { class: 'btn pri', onclick: copy }, 'Másolás a vágólapra'),
        h('button', { class: 'btn', onclick: async () => { await copy(); window.open(REPO + '/issues/new?template=hiba.yml', '_blank'); } }, 'Másolás és GitHub hibajelentés megnyitása')));
    modal('Hibajelentés', body, [{ label: 'Bezárás', value: 1 }], { width: '720px' });
  }
  function about() {
    modal('Névjegy', h('div', {}, h('p', {}, h('b', {}, 'TaltosPLC Studio ' + T.VERSION)), h('p', {}, 'Nyílt forráskódú, TIA Portal-szerű PLC programozó környezet ESP32 alapú vezérlőkhöz – oktatásra és otthoni automatizálásra.'),
      h('p', {}, 'Nyelvek: LAD, FBD · Célrendszer: beépített szimulátor, ESP32 (USB)'), h('p', {}, h('a', { href: REPO, target: '_blank' }, REPO)), h('p', { class: 'hint' }, 'A SIMATIC, STEP 7 és TIA Portal a Siemens AG védjegyei; a TaltosPLC független projekt, nem kapcsolódik a Siemenshez.')), [{ label: 'OK', value: 1, cls: 'pri' }]);
  }

  // ==================================================================
  // Billentyűzet
  // ==================================================================
  function onKey(e) {
    if (e.key === 'Escape' && cancelDrag()) { e.preventDefault(); return; }
    if ($('.modal-bg')) return;
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
    if (ctrl && e.key.toLowerCase() === 'o') { e.preventDefault(); openProject(); return; }
    if (S.active === 'net' && !inField && e.key === 'Delete') { e.preventDefault(); netDelete(); return; }
    if (!S.project) {
      if (S.sol && !inField && ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      if (S.sol && !inField && ctrl && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'b') { e.preventDefault(); compileCmd(); return; }
    if (ctrl && e.key.toLowerCase() === 'l') { e.preventDefault(); downloadCmd(); return; }
    if (ctrl && e.key.toLowerCase() === 'k') { e.preventDefault(); if (e.shiftKey) connectNet(); else connectPlc(); return; }
    if (ctrl && e.key.toLowerCase() === 'm') { e.preventDefault(); toggleMonitor(); return; }
    if (ctrl && e.key.toLowerCase() === 'e') { e.preventDefault(); setToggleMode(!S.toggleMode); return; }
    if (e.key === 'F11' && !ctrl) { e.preventDefault(); const sel = !inField && inCodeEditor() ? selectedElement() : null; openXref(sel ? xrefTextOf(sel) || '' : ''); return; }
    if (ctrl && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoom(0.1); return; }
    if (ctrl && e.key === '-') { e.preventDefault(); zoom(-0.1); return; }
    if (ctrl && e.key === '0') { e.preventDefault(); S.zoom = 1; renderEditor(); return; }
    if (inField) return;
    if (HE.onKey(e)) return;
    if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (ctrl && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (ctrl && e.key.toLowerCase() === 'c') { e.preventDefault(); copySel(); return; }
    if (ctrl && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteSel(); return; }
    if (e.key === 'Delete') { e.preventDefault(); deleteSel(); return; }
    if (e.key === 'Escape') { closeOpEditor(); closeMenus(); closeCtxMenu(); S.sel.ids = []; if (S.selSlot) { S.selSlot = null; refreshEditorLive(true); renderStatus(); } markSelection(); return; }
    if (e.shiftKey && e.key === 'F2') { e.preventDefault(); quickInsert('NO'); return; }
    if (e.shiftKey && e.key === 'F3') { e.preventDefault(); quickInsert('NC'); return; }
    if (e.shiftKey && e.key === 'F7') { e.preventDefault(); quickInsert('COIL'); return; }
    if (ctrl || e.altKey) {
      if (ctrl && inCodeEditor() && e.key.toLowerCase() === 'x' && S.sel.ids.length) { e.preventDefault(); cutSel(); }
      if (ctrl && inCodeEditor() && e.key.toLowerCase() === 'a' && S.sel.net >= 0) { e.preventDefault(); selectAllInNet(); }
      return;
    }
    const F = { F9: () => quickInsert('NO'), F10: () => quickInsert('NC'), F8: () => quickInsert('BOX'), 'S-F8': openBranchCmd, 'S-F9': closeBranchCmd }[(e.shiftKey ? 'S-' : '') + e.key];
    if (F) { e.preventDefault(); F(); return; }
    if (!inCodeEditor() || !S.sel.ids.length) return;
    if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) { e.preventDefault(); moveSel(e.key); return; }
    const el = S.sel.ids.length === 1 && !activeRo() && selectedElement();
    if (!el || el.t === 'P' || !firstEditKey(el)) return;
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); editFirst(S.sel.net, el); }
    else if (/^[\p{L}%"#]$/u.test(e.key)) { e.preventDefault(); editFirst(S.sel.net, el, e.key); }
  }

  // ==================================================================
  // Asztali alkalmazás (Electron) port-választó
  // ==================================================================
  function desktopHooks() {
    const D = window.taltosDesktop;
    if (!D || !D.onChoosePort) return;
    D.onChoosePort((ports) => {
      const body = h('div', {}, h('p', {}, 'Válaszd ki a lap soros portját:'),
        ports.length ? ports.map((p) => h('div', { class: 'msg', onclick: () => { D.choosePort(p.portId); closeFn(null); } }, h('b', {}, p.displayName || p.portName), h('span', { class: 't' }, p.portName))) : h('p', { class: 'hint' }, 'Nem található soros port. Csatlakoztasd a lapot USB-n.'));
      let closeFn = null;
      modal('Soros port kiválasztása', body, [{ label: 'Mégse', value: null }], { onOpen: (m, c) => { closeFn = c; } }).then((v) => { if (v === null) D.choosePort(''); });
    });
  }

  // ==================================================================
  // Átméretezhető panelek (Studio 0.6.8): projektnavigátor, jobb oldali kártyák, alsó (tulajdonságok) panel.
  // A határvonal húzható, dupla kattintás = alapméret; a méret a böngészőben megmarad.
  // ==================================================================
  const LAYOUT_KEY = 'taltosplc.layout.v1';
  const LAYOUT_DEF = { tree: 230, cards: 290, insp: 190 };
  function initSplitters() {
    const app = $('#app');
    let lay = {};
    try { lay = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') || {}; } catch (e) { lay = {}; }
    const lim = {
      tree: () => [140, Math.max(160, window.innerWidth * 0.45)],
      cards: () => [180, Math.max(200, window.innerWidth * 0.5)],
      insp: () => [70, Math.max(90, window.innerHeight - 220)],
    };
    const css = { tree: '--tree-w', cards: '--cards-w', insp: '--insp-h' };
    const apply = (k) => { const [lo, hi] = lim[k](); const v = Math.round(Math.max(lo, Math.min(hi, lay[k] || LAYOUT_DEF[k]))); app.style.setProperty(css[k], v + 'px'); return v; };
    const save = () => { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(lay)); } catch (e) { /* */ } };
    const bars = {};
    const place = () => {
      for (const k of Object.keys(bars)) {
        const el = $(k === 'tree' ? '#tree' : k === 'cards' ? '#cards' : '#insp');
        const r = el.getBoundingClientRect(), b = bars[k];
        b.style.display = r.width && r.height ? '' : 'none';
        if (k === 'tree') Object.assign(b.style, { left: (r.right - 3) + 'px', top: r.top + 'px', height: r.height + 'px' });
        else if (k === 'cards') Object.assign(b.style, { left: (r.left - 3) + 'px', top: r.top + 'px', height: r.height + 'px' });
        else Object.assign(b.style, { left: r.left + 'px', top: (r.top - 3) + 'px', width: r.width + 'px' });
      }
    };
    for (const k of ['tree', 'cards', 'insp']) {
      apply(k);
      const b = h('div', { class: 'splitter ' + (k === 'insp' ? 'sp-h' : 'sp-v'), id: 'split-' + k,
        title: 'Húzd az átméretezéshez · dupla kattintás: alapméret',
        ondblclick: () => { delete lay[k]; apply(k); save(); place(); },
        onmousedown: (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const x0 = e.clientX, y0 = e.clientY;
          const v0 = parseFloat(getComputedStyle(app).getPropertyValue(css[k])) || LAYOUT_DEF[k];
          b.classList.add('on'); document.body.classList.add(k === 'insp' ? 'resizing-h' : 'resizing-v');
          const mv = (ev) => {
            const d = k === 'tree' ? ev.clientX - x0 : k === 'cards' ? x0 - ev.clientX : y0 - ev.clientY;
            lay[k] = v0 + d; lay[k] = apply(k); place();
          };
          const up = () => {
            document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true);
            b.classList.remove('on'); document.body.classList.remove('resizing-h', 'resizing-v');
            save(); window.dispatchEvent(new Event('resize'));
          };
          document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
        } });
      bars[k] = b; document.body.append(b);
    }
    window.addEventListener('resize', () => { ['tree', 'cards', 'insp'].forEach(apply); place(); });
    if (window.ResizeObserver) { const ro = new ResizeObserver(place); ['#tree', '#cards', '#insp', '#app'].forEach((q) => ro.observe($(q))); }
    place();
  }

  // ==================================================================
  // Indítás
  // ==================================================================
  let HE = null;
  let SRT = null;   // rendezés az oszlopcímre kattintva (sorttab.js)
  const sortT = (table, key, opts) => SRT.attach(table, (S.project ? S.project.id : '') + '|' + key, opts);
  let G = null;   // változótáblák táblázatszerű szerkesztése (vargrid.js)
  function init() {
    HE = window.TPLC_HMIED({ h, $, $$, S, T, H: window.TPLC_HMI, mutate, toast, modal, withSuggest, openTab, log,
      renderEditor: () => { renderEditor(); }, renderInsp: () => renderInsp(), symCtx: () => symCtxFor(null), disconnect: () => disconnectPlc(), renderStatus: () => renderStatus() });
    SRT = window.TPLC_SORT({ T });
    G = window.TPLC_GRID({ h, S, T, mutate, toast, ctxMenu, undo, redo });
    window.TPLC_COLS({ h, ctxMenu, headMenu: SRT.menu });   // húzható oszlopszélességek (colsize.js)
    window.addEventListener('error', (e) => { try { log('err', 'Programhiba: ' + (e.message || e.error) + (e.filename ? ` (${String(e.filename).split('/').pop()}:${e.lineno})` : '')); } catch (x) { /* */ } });
    window.addEventListener('unhandledrejection', (e) => { try { log('err', 'Programhiba (async): ' + (e.reason && e.reason.message ? e.reason.message : e.reason)); } catch (x) { /* */ } });
    applyTheme();
    initSplitters();
    migrateAutosave();
    // indításkor a térválasztó, utána a kezdőlap (TIA: portálnézet): megnyitás, új projekt, legutóbbi munka, példák
    renderAll();
    const ed = $('#editor');
    ed.addEventListener('click', onEditorClick);
    ed.addEventListener('dblclick', onEditorDblClick);
    ed.addEventListener('mousedown', onEditorMouseDown);
    ed.addEventListener('dragover', onEditorDragOver);
    ed.addEventListener('drop', onEditorDrop);
    ed.addEventListener('mousemove', onWireHover);
    ed.addEventListener('mouseleave', () => wireHover(null));
    document.addEventListener('dragover', onDocDragOver);
    ed.addEventListener('contextmenu', onEditorContext);
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('.ctxmenu')) closeCtxMenu(); });
    window.addEventListener('blur', closeCtxMenu);
    ed.addEventListener('dragleave', (e) => { if (e.target.classList && e.target.classList.contains('drop-new')) e.target.classList.remove('hot'); });
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) closeMenus(); if (!e.target.closest('.popup,[data-op]')) $$('.popup').forEach((p) => p.remove()); });
    window.addEventListener('beforeunload', (e) => { autosave(); if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
    desktopHooks();
    simEnsureTimer();
    initGyar();
    // élő frissítés (megfigyelés)
    setInterval(() => {
      if (!S.project) return;
      if (S.target === 'sim') S.snap = simSnapshot();
      if (S.monitor && !opEd) refreshEditorLive(false);
      if (S.card === 'online') updateCardsLive();
      if (S.active === 'net') updateNetLive();
    }, 150);
    setInterval(() => { renderStatus(); }, 1000);
    // Korábban engedélyezett port automatikus felajánlása
    if ('serial' in navigator) navigator.serial.addEventListener('disconnect', (e) => { if (S.port && e.target === S.port) onLinkLost(); });
    window.TaltosStudio = { S, T, renderAll, mutate, loadProject, activatePlc, addDeviceDialog, newProject, closeProject, moveToSpace, connectField, newFieldDevice, openTddEditor, installTdd, tddLibrary, timeDialog, get HE() { return HE; } };
  }
  document.addEventListener('DOMContentLoaded', init);
})();
