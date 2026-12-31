// Bekötések: az összes elem minden csatlakozója egy listában – mi van beledugva, és a jel végig követve hová jut (csak megtekintés)
import { bitAddr } from '../scene.js';
import { PARTS, PINS, PLUG_SIG, contactKind } from './parts.js';
import { boardOf, cableOn, cablesAt, chanOf, itemOf, itemsOf, netsOf, pinPairs, portOf, sameRef } from './model.js';

const KIND = { air: 'cső', net: 'hálózat', bus: 'RS485', m8: 'M8', m12: 'M12', m23: 'M23', hc: '26 pólus', pwr: '24 V táp' };
export const GROUPS = { mind: 'Minden elem', io: 'Sorkapcsok, I/O szigetek', plc: 'PLC, távoli I/O', gep: 'Gépelemek', egyeb: 'Egyéb' };
const groupOf = (i, d) => (i.type === 'plc' || d.ios ? 'plc' : i.at ? 'gep' : d.joins && !d.supply && d.cat !== 'Levegőellátás' ? 'io' : 'egyeb');
const varOf = (tagAt, k) => (tagAt && /^[IQ]\d/.test(k) && tagAt.get(bitAddr('%' + k, k[0]).text)) || '';

// → [{ id, name, type, note, where, group, rows: [{ key, port, label, tag, kind, value: a mérhető pont, free, links: [{ id, k, text, cable }], ends: [{ id, k, text, tag }], rail }] }]
export function wiring(doc, tagAt) {
  const { find, nets } = netsOf(doc), all = itemsOf(doc), rails = new Map();
  for (const i of all) if (PARTS[i.type].supply) for (const [k, t] of [['L1', '+24 V'], ['M1', '0 V']]) rails.set(find(i.id + '.' + k), t);
  const nameOf = (i, k, t) => (i.type === 'plc' && /^[IQ]\d/.test(k) ? `${i.name} %${k}` : `${i.name} ${t}`.trim());
  // a kábel másik vége; pin: melyik ér érdekel minket (a sokpólusú csatlakozónál ezt is kiírjuk)
  const far = (c, ref, pin) => {
    const e = sameRef(c.a, ref) ? 'a' : 'b', o = e === 'a' ? 'b' : 'a', r = c[o], i = itemOf(doc, r[0]), q = portOf(doc, r); if (!i || !q) return null; let t = q.label || q.k; const n = pin && PINS[q.kind] ? (pinPairs(doc, c).find((x) => x[e === 'a' ? 0 : 1] === pin) || [])[o === 'a' ? 0 : 1] : '';
    if (q.pair) { const ch = chanOf(doc, c, o); t = ch === 2 ? (n ? q.pair[n === '2' ? 1 : 0] : q.pair.join(' + ')) : q.pair[ch]; } else if (n) t += q.names && q.names[n] ? ` (${q.names[n]})` : `, ${n}. ér`;
    return { id: r[0], k: r[1], text: nameOf(i, r[1], t), cable: c.id };
  };
  const trace = (me, key, links) => { const n = find(key), rail = rails.get(n) || ''; if (rail) return { rail, ends: [] };
    return { rail, ends: (nets.get(n) || []).filter(([i, t]) => i.id !== me.id && !links.some((l) => l.id === i.id && l.k === t.k)).map(([i, t]) => ({ id: i.id, k: t.k.split('.')[0], text: nameOf(i, t.k, t.label), tag: i.type === 'plc' ? varOf(tagAt, t.k) : '' })) }; };
  const out = all.map((i) => {
    const d = PARTS[i.type], rows = [], g = groupOf(i, d), b = i.at ? null : boardOf(doc, i.x);
    for (const p of d.ports(i.p)) {
      const ref = [i.id, p.k], base = { port: p.label || p.k, k: p.k, tag: (i.tags || {})[p.k] || '', kind: p.kind }, key = i.id + '.' + p.k, pinned = PINS[p.kind];
      const add = (o, cs, pin) => { const links = cs.map((c) => c && far(c, ref, pin)).filter(Boolean), at = pinned ? pin && key + '.' + pin : p.kind === 'el' || p.kind === 'air' ? key : ''; rows.push(Object.assign({}, base, { key: key + (pin ? '.' + pin : ''), links, free: !links.length, value: at || '', what: '' }, at && p.kind !== 'air' ? trace(i, at, links) : { ends: [], rail: '' }, o)); };
      if (p.pair) p.pair.forEach((t, ch) => { const c = cableOn(doc, ref, ch); add({ port: t }, c ? [c] : [], PLUG_SIG.m12[ch]); });
      else if (p.names && Object.keys(p.names).length) for (const n of PLUG_SIG[p.kind].filter((x) => p.names[x])) add({ port: p.k, what: p.names[n] }, cablesAt(doc, ref), n);
      else add({ what: { 'nyitó (NC)': 'nyitó (NC)', 'záró (NO)': 'záró (NO)', közös: 'közös' }[contactKind(i.type, p.k)] || (pinned || KIND[p.kind] ? KIND[p.kind] || '' : ''), port: i.type === 'plc' && /^[IQ]\d/.test(p.k) ? '%' + p.k : i.at && p.kind === 'air' ? p.k : base.port }, cablesAt(doc, ref));
      if (i.type === 'plc') rows[rows.length - 1].tagName = varOf(tagAt, p.k);
    }
    return { id: i.id, name: i.name, type: d.name.replace(/\u00AD/g, ''), note: i.note || '', where: i.at ? 'A gép elemei' : doc.boards ? (b && b.k && b.name) || 'Gépszekrény' : 'Fal', group: g, rows };
  }).filter((x) => x.rows.length);
  const w = [...new Set(out.map((x) => x.where))]; w.sort((a, b2) => (a === 'Gépszekrény' ? -1 : b2 === 'Gépszekrény' ? 1 : 0)); return out.sort((a, b2) => w.indexOf(a.where) - w.indexOf(b2.where) || a.name.localeCompare(b2.name, 'hu', { numeric: true }));
}
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// szűrés: csoport és keresőszó; ha az elem neve talál, minden sora marad
export function filterWiring(list, group, text, used) {
  const q = norm(text || '').split(/\s+/).filter(Boolean), hit = (s) => q.every((x) => s.includes(x));
  return list.filter((x) => group === 'mind' || !group || x.group === group).map((x) => { const head = norm([x.name, x.note, x.type].join(' ')); let rows = used ? x.rows.filter((r) => !r.free) : x.rows; if (q.length && !hit(head)) rows = rows.filter((r) => hit(head + ' ' + norm([r.port, r.what, r.tag, r.tagName || '', r.rail, ...r.links.map((l) => l.text), ...r.ends.map((l) => l.text + ' ' + l.tag)].join(' ')))); return Object.assign({}, x, { rows }); }).filter((x) => x.rows.length);
}

// ---- ablak ----
// env: { h, doc, tagAt, sim(), show(id), closed(shown) }
let last = { group: 'mind', text: '', used: false };
export function openWiring(env) {
  const { h } = env, prev = document.activeElement; let timer = 0, vals = [];
  const close = (shown) => { clearInterval(timer); m.remove(); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus(); env.closed(!!shown); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (find.value && document.activeElement === find) { find.value = last.text = ''; draw(); } else close(); } };
  const list = wiring(env.doc(), env.tagAt()), body = h('div', { class: 'bk-list', tabindex: '-1' }), nav = h('nav', { class: 'bk-nav', 'aria-label': 'Elemek' }), count = h('span', { class: 'dim', role: 'status' });
  const find = h('input', { id: 'bk-find', type: 'search', placeholder: 'Keresés: elem, kapocs, felirat, változó', 'aria-label': 'Keresés', value: last.text, oninput: (e) => { last.text = e.target.value; draw(); } });
  const go = (id, k) => { let c = body.querySelector(`[data-el="${id}"]`); if (!c || k && !c.querySelector(`[data-port="${k}"]`)) { last = { group: 'mind', text: '', used: false }; find.value = ''; draw(); c = body.querySelector(`[data-el="${id}"]`); } if (!c) return; const t = [...(k ? c.querySelectorAll(`[data-port="${k}"]`) : [])]; c.scrollIntoView({ block: 'start' }); if (t[0]) t[0].scrollIntoView({ block: 'nearest' }); for (const x of t.length ? t : [c]) { x.classList.remove('hit'); void x.offsetWidth; x.classList.add('hit'); } };
  const jump = (l, extra) => h('button', { class: 'lnk', title: 'Ugrás a másik végére', onclick: () => go(l.id, l.k) }, l.text, extra ? h('i', { class: 'dim' }, ' ' + extra) : null);
  const row = (r) => {
    const v = h('span', { class: 'val' }); if (r.value) vals.push([v, r]);
    const ends = r.rail ? r.rail : r.ends.length ? r.ends.map((l) => jump(l, l.tag)) : r.free ? '' : '–';
    return h('tr', { 'data-port': r.k, 'data-key': r.key, class: r.free ? 'free' : '' }, h('td', {}, r.port, r.what ? h('i', { class: 'dim' }, ' ' + r.what) : null), h('td', {}, r.tag || r.tagName || ''), h('td', {}, r.free ? h('i', { class: 'dim' }, 'szabad') : r.links.map((l) => jump(l))), h('td', {}, ends), h('td', {}, v));
  };
  const live = () => { const s = env.sim(); for (const [e, r] of vals) { const x = r.kind === 'air' ? Math.max(0, s.press(r.value)).toFixed(1).replace('.', ',') + ' bar' : { 1: '24 V', 0: '0 V' }[s.volt(r.value)] || '–'; if (e.textContent !== x) { e.textContent = x; e.className = 'val' + (x === '24 V' ? ' v1' : ''); } } };
  function draw() {
    vals = []; const l = filterWiring(list, last.group, last.text, last.used); let w = ''; const nv = [], bd = [];
    for (const x of l) {
      if (x.where !== w) { w = x.where; nv.push(h('h3', {}, w)); bd.push(h('h3', {}, w)); }
      nv.push(h('button', { 'data-nav': x.id, title: x.type, onclick: () => go(x.id) }, x.name, x.note ? h('i', { class: 'dim' }, ' ' + x.note) : null));
      bd.push(h('section', { 'data-el': x.id }, h('header', {}, h('b', {}, x.name), h('span', { class: 'dim' }, x.type + (x.note ? ` · ${x.note}` : '')), h('button', { 'data-show': x.id, onclick: () => { close(true); env.show(x.id); } }, 'Megmutatás')),
        h('table', {}, h('thead', {}, h('tr', {}, ['Csatlakozó', 'Felirat, változó', 'Ide van kötve', 'Végig követve', 'Érték'].map((t) => h('th', {}, t)))), h('tbody', {}, x.rows.map(row)))));
    }
    if (!l.length) bd.push(h('p', { class: 'dim' }, list.length ? 'Nincs találat.' : 'Még nincs bekötendő elem.'));
    nav.replaceChildren(...nv); body.replaceChildren(...bd); body.scrollTop = 0; count.textContent = `${l.length} elem`; for (const b of seg.children) b.className = b.dataset.group === last.group ? 'on' : ''; live();
  }
  const seg = h('span', { class: 'seg', role: 'group', 'aria-label': 'Mit mutasson' }, Object.entries(GROUPS).filter(([k]) => k === 'mind' || list.some((x) => x.group === k)).map(([k, t]) => h('button', { 'data-group': k, onclick: () => { last.group = k; draw(); } }, t))); if (last.group !== 'mind' && !list.some((x) => x.group === last.group)) last.group = 'mind';
  const m = h('div', { class: 'modal', id: 'bekotesek', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Bekötések', onpointerdown: (e) => { if (e.target === m) close(); } },
    h('div', { class: 'bk' }, h('div', { class: 'bk-top' }, h('h2', {}, 'Bekötések'), seg, find, h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'bk-used', checked: last.used, onchange: (e) => { last.used = e.target.checked; draw(); } }), 'Csak a bekötöttek'), count, h('button', { id: 'bk-x', title: 'Bezárás (Esc)', 'aria-label': 'Bezárás', onclick: () => close() }, '✕')), h('div', { class: 'bk-main' }, nav, body)));
  document.body.append(m); document.addEventListener('keydown', key, true); draw(); find.focus(); timer = setInterval(live, 200);
}
