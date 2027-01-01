# Mester mód, kábelcsatornák: beállítás lerakás előtt, egy vonalba igazítás, átvezető, vezetékcsatorna kis szekrényben.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_csatorna.py [kimeneti_mappa]
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosGyar.html'))
errors = []
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
JS = '''() => { const G = window.G = TaltosGyar, A = G.A, M = G.mester, F = M.F; G.freeze(true); A.dirty = false; window.el = (n) => A.scene.elems.find((e) => e.name === n) || A.scene.elems.find((e) => e.name.startsWith(n)); window.it = (n) => F.doc.items.find((e) => e.name === n);
  const px = (v) => { G.view.cam.updateMatrixWorld(); const b = G.view.r.domElement.getBoundingClientRect(), p = v.clone().project(G.view.cam); return [b.left + (p.x + 1) / 2 * b.width, b.top + (1 - p.y) / 2 * b.height]; };
  const V3 = G.view.cam.position.constructor; window.at = (x, y, z) => px(new V3(x, y, z)); window.pmm = (x, y, z) => px(F.view.root.localToWorld(new V3(x, y, z)));
  window.port = (id, k) => { const q = F.model.portPos(F.doc, [id, k]); const i = F.doc.items.find((x) => x.id === id); return i ? pmm(q.x + (q.kind === 'air' ? -q.dir[0] * 8 : 0), q.y, q.kind === 'air' ? q.z : q.z - 16) : pmm(q.x, q.y, q.z); };
  window.cam = (p, t) => { G.view.setCam({ pos: p, target: t }); G.draw(0); G.draw(0); }; window.link = (id, k) => F.doc.cables.filter((c) => (c.a[0] === id && c.a[1] === k) || (c.b[0] === id && c.b[1] === k)); }'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_context(viewport={'width': 1440, 'height': 860}).new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(url); pg.wait_for_function('window.TaltosGyar', timeout=60000); pg.set_default_timeout(12000); pg.evaluate('TaltosGyar.freeze(true)'); ev = pg.evaluate
    def draw(n=2): ev('(n) => { for (let i = 0; i < n; i++) G.draw(0.016); }', n)
    def shot(n): draw(); pg.screenshot(path=f'{out}/{n}.png')
    def go(xy): pg.mouse.move(xy[0] - 6, xy[1]); pg.mouse.move(*xy); pg.wait_for_timeout(50); draw()
    def click(xy, button='left'): go(xy); pg.mouse.down(button=button); pg.mouse.up(button=button); draw()

    def load(x): ev('TaltosGyar.A.dirty = false'); pg.click('#ex-btn'); pg.click(f'[data-ex={x}]'); pg.wait_for_timeout(200); ev('TaltosGyar.A.dirty = false'); draw()
    def drag(a, b, n=6):
        go(a); pg.mouse.down()
        for i in range(1, n + 1): pg.mouse.move(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); pg.wait_for_timeout(20); draw(1)
        pg.mouse.up(); draw()
    pg.click('#w-mester'); pg.wait_for_timeout(300); ev(JS); draw(); last = 'G.A.scene.elems.at(-1)'; hint = lambda: pg.inner_text('#hint')
    def place(t, x, z): pg.click(f'#cat [data-type={t}]'); click(ev('([x, z]) => at(x, 0, z)', [x, z])); pg.keyboard.press('Escape'); draw(); return ev(last)

    # beállítás lerakás előtt: a Tulajdonságok lapon, billentyűvel és görgővel
    ev('(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === "kapcsoloszekreny"); G.touched(); })()'); pg.click('[data-pal=gep]'); ev('cam([0, 6, 9], [0, 0, 2.5])')
    held = lambda: ev('(() => { const g = G.A.place; return g && { x: g.x, z: g.z, p: g.p, ok: !g.hit, on: g.on }; })()'); at = lambda x, y, z: ev('(p) => at(...p)', [x, y, z])
    pg.click('#cat [data-type=kabelcsatorna]'); draw(); check(pg.is_visible('#place-info') and pg.is_visible('#side [data-p=len]'), 'a kézben lévő csatorna beállításai látszanak'); go(at(0, 0, 3))
    pg.keyboard.press('t'); check(ev('document.activeElement.dataset.p') is not None, 'T: az első beállításra ugrik'); pg.fill('#side [data-p=len]', '1.75'); pg.keyboard.press('Enter'); draw(); q = held(); check(q['p']['len'] == 1.75, 'a hossz lerakás előtt állítható: ' + json.dumps(q)); shot('csat_1_beallitas')
    pg.keyboard.press('Tab') if False else ev('document.activeElement.blur()'); go(at(0.3, 0, 3)); pg.keyboard.down('Shift'); pg.mouse.wheel(0, -100); pg.keyboard.up('Shift'); draw(); check(held()['p']['len'] == 2, 'Shift + görgő: negyed méterrel hosszabb: ' + str(held()['p']['len'])); h0 = held()['p']['h']; pg.keyboard.down('Control'); pg.mouse.wheel(0, -100); pg.mouse.wheel(0, -100); pg.keyboard.up('Control'); draw(); check(held()['p']['h'] > h0, 'Ctrl + görgő: magasabb: ' + str(held()['p']['h']))
    click(at(0.3, 0, 3)); q = ev(last); check(q['p']['len'] == 2 and q['p']['h'] > h0, 'a beállított csatorna kerül a helyére: ' + json.dumps(q['p'])); pg.keyboard.press('Escape'); draw()
    pg.click('#cat [data-type=szalag]'); go(at(0, 0, 5)); pg.keyboard.down('Shift'); pg.mouse.wheel(0, 100); pg.keyboard.up('Shift'); draw(); l = held()['p']['len']; check(l % 1 == 0.75, 'a szalag hossza is negyed méterenként: ' + str(l)); pg.keyboard.press('Escape'); draw(); check(held() is None and not pg.is_visible('#place-info') if pg.locator('#place-info').count() else held() is None, 'Esc: mégse')

    # oldalra szerelt és földről induló csatorna egy vonalban, köztük magától átvezető
    ev("""() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); }"""); ev('cam([0, 2.6, 8], [0, 0.4, 3])'); e = place('szalag', 0, 3); ev('() => { Object.assign(G.A.scene.elems.at(-1).p, { len: 2 }); G.touched(); }'); draw()
    face = """(i) => { const r = G.view.r.domElement.getBoundingClientRect(); for (let y = r.top + 5; y < r.bottom; y += 4) for (let x = r.left + 200; x < r.right - 200; x += 6) { const a = G.view.pick({ clientX: x, clientY: y }); if (a && a.id === i && a.n && a.n.z > 0.9 && a.point.y < 0.62 && a.point.y > 0.35) return [x, y]; } return null; }"""
    P = ev(face, e['id']); check(bool(P), 'a szalag oldala látszik'); pg.click('#cat [data-type=kabelcsatorna]'); go(P); click(P); t = ev(last); pg.keyboard.press('Escape'); draw(); check((t.get('on') or {}).get('id') == e['id'], 'a csatorna a szalag oldalára került: ' + json.dumps([t['x'], t['z'], t['p'].get('h'), t['p'].get('mod')]))
    ev('(i) => { const x = G.A.scene.elems.find((e) => e.id === i); G.select([]); }', t['id']); hh = t['p']['h'] - 0.125; L = t['p']['len']
    pg.click('#cat [data-type=kabelcsatorna]'); draw(); pg.fill('#side [data-p=len]', '2'); pg.keyboard.press('Enter'); pg.fill('#side [data-p=h]', str(hh)); pg.keyboard.press('Enter'); ev('document.activeElement.blur()'); X = t['x'] - t['p']['len'] / 2 - 1.05
    ev('cam([-1.6, 2.6, 8], [-1.6, 0.4, 3])'); go(at(X, 0, t['z'] + 0.08)); print('   súgó:', pg.inner_text('#hint')); q = held(); check(abs(q['z'] - t['z']) < 1e-6 and 'Egy vonalban ezzel' in pg.inner_text('#hint'), 'a földről induló csatorna a szalag oldalán lévővel egy vonalba ugrik: ' + json.dumps([q['x'], q['z'], t['z'], q['ok']])); shot('csat_2_vonal')
    click(at(X, 0, t['z'] + 0.08)); u = ev(last); pg.keyboard.press('Escape'); draw(); check(u['id'] != t['id'], 'lerakva: ' + str(ev('(() => { const g = G.A.place; return [G.A.scene.elems.map((e) => [e.name, e.x, e.z, e.rot, e.p]), g && [g.x, g.z, g.rot, g.p]]; })()'))); ev('([x, z]) => cam([x + 0.4, 1.6, z + 2], [x + 0.9, 0.2, z])', [u['x'], u['z']]); shot('csat_3_atvezeto')

    # kis szekrényben a nagyobb vezetékcsatorna akkora, amekkora elfér
    ev("""() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); }"""); ev('cam([0, 2, 7], [0, 0.8, 3])'); pg.click('[data-pal=gep]'); c = place('kisszekreny', 0, 3)
    f = ev("""(id) => { const F = G.mester.F, e = G.A.scene.elems.find((q) => q.id === id), b = F.model.boardsOf(F.doc).find((q) => q.id === id || q.elem === id || Math.abs(q.x0 - e.slot * F.model.STRIDE) < 1); return { x0: b.x0, w: b.w, h: b.h }; }""", c['id']); ev('([x, y, z]) => cam([x, y + 0.5, z + 1.9], [x, y, z])', [c['x'], 0.9, c['z']])
    pg.click('[data-pal=panel]'); pg.click('#cat [data-type=csatorna]'); P = [600, 250]; go(P); g = ev('(() => { const g = G.mester.F.place; return g && { ok: g.ok, len: g.p.len, x: g.x, y: g.y, rot: g.rot, why: g.why, want: g.want }; })()'); check(g and g['ok'] and f['w'] - 60 < g['len'] <= f['w'] < g['want'], 'a csatorna a szekrényhez igazodik: ' + json.dumps([g, f])); shot('csat_4_szekreny'); print('   súgó:', pg.inner_text('#hint'))
    click(P); it = ev('G.mester.F.doc.items.at(-1)'); check(it['type'] == 'csatorna' and it['p']['len'] == g['len'] and 'want' not in it and 'note' not in it, 'lerakva: ' + json.dumps(it)); pg.keyboard.press('Escape'); draw(); shot('csat_5_lerakva')

    # séta közben: T ablak és görgő
    ev('G.A.dirty = false'); pg.click('[data-pal=gep]'); pg.click('#walk'); pg.wait_for_function('G.walk.on && !!document.pointerLockElement', timeout=8000); run = lambda s=0.3: ev('(s) => { for (let i = 0; i < s * 30; i++) G.walk.step(1 / 30); G.draw(0.016); }', s)
    ev('() => { Object.assign(G.walk.w.m, { x: 0, z: 7.5, feet: 0, vy: 0, ground: true }); G.walk.yaw = 0; G.walk.pitch = -0.5; }'); run(); pg.keyboard.press('e'); pg.wait_for_timeout(300); run(); pg.click('#pop [data-type=kabelcsatorna]'); pg.wait_for_timeout(300); run(); check(bool(held()), 'csatorna a kézben')
    pg.keyboard.press('t'); pg.wait_for_timeout(300); run(); check(pg.is_visible('#pop [data-p=len]') and ev('G.walk.on'), 'T: beállítóablak séta közben'); pg.fill('#pop [data-p=len]', '1.25'); pg.keyboard.press('Enter'); run(); check(held()['p']['len'] == 1.25, 'a hossz beállítva'); shot('csat_6_seta')
    if pg.locator('#pop').count(): pg.mouse.click(700, 760)
    pg.wait_for_timeout(300); run(); check(bool(held()) and pg.locator('#pop').count() == 0, 'a csatorna a kézben marad'); l = held()['p']['len']; pg.keyboard.down('Shift'); pg.mouse.wheel(0, -100); pg.keyboard.up('Shift'); run(); check(held()['p']['len'] == l + 0.25, 'Shift + görgő séta közben: ' + str(held()['p']['len'])); print('   HUD:', pg.inner_text('#hud')); shot('csat_7_seta')
    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
