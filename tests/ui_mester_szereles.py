# Mester mód, szerelés: hengerérzékelő a löket mentén, kábelbilincs a kábelcsatornában, oldalára szerelt csatorna a falon, törlés séta közben, kiégett táp.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_mester_szereles.py [kimeneti_mappa]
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

    # hengerérzékelő: külön elem, a célzott helyre kerül, utána csúsztatható és levehető
    ev('(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === "kapcsoloszekreny"); G.touched(); })()')
    pg.click('[data-pal=gep]'); ev('cam([0, 3.2, 6.5], [0, 0.5, 3])'); e = place('henger', 0, 3); check(e['type'] == 'henger', 'henger lerakva'); hid = e['id']
    fit = lambda: ev('(i) => G.A.scene.elems.find((e) => e.id === i).fit', hid); spot = lambda p: ev('([i, p]) => at(...G.mester.sensorPos(G.A.scene.elems.find((q) => q.id === i), p))', [hid, p])
    pg.click('[data-unit=hengererz]'); draw(); shot('szer_1_horony'); click(spot(20)); f = fit(); check(len(f) == 1 and abs(list(f.values())[0] - 20) <= 8, 'az érzékelő oda került, ahová céloztam: ' + json.dumps(f)); click(spot(75)); f = fit(); check(len(f) == 2 and any(abs(v - 75) <= 8 for v in f.values()), 'a második is: ' + json.dumps(f)); draw(); shot('szer_2_erzekelok')
    pg.keyboard.press('Escape'); draw(); k = ([q for q in f if abs(f[q] - 75) <= 8] + ['elol'])[0]; drag(spot(f[k]), spot(45)); check(abs(fit()[k] - 45) <= 8, 'a felszerelt érzékelő a hengeren csúsztatható: ' + json.dumps(fit()))
    pg.keyboard.press('Control+z'); draw(); check(fit()[k] == f[k], 'a csúsztatás visszavonható'); go(spot(f[k])); check('löket' in hint(), 'célzáskor kiírja a helyét: ' + hint()); pg.keyboard.press('x'); draw(); check(k not in fit(), 'X: leszerelés')

    # oldalára szerelt csatorna: a falszakaszhoz igazodik
    w = place('falszakasz', 0, -1); check(w['type'] == 'falszakasz', 'falszakasz lerakva: ' + json.dumps([w['x'], w['z'], w['rot']])); ev('([x, z]) => cam([x + 0.6, 1.6, z + 3.4], [x, 0.9, z])', [w['x'], w['z']])
    on = lambda y: ev('([x, y, z]) => at(x, y, z)', [w['x'], y, w['z'] + 0.13]); pg.click('#cat [data-type=falcsatorna]'); go(on(1)); shot('szer_3_falra'); click(on(1)); t = ev(last); pg.keyboard.press('Escape')
    check(t['type'] == 'falcsatorna' and t['p'].get('tarto') == 'fal' and abs(t['p']['h'] + 0.25 - 1) < 0.15 and 0.1 < t['z'] - w['z'] < 0.4, 'a csatorna a falra került: ' + json.dumps([t['x'], t['z'], t['p']])); draw(); shot('szer_4_falon')
    drag(on(t['p']['h'] + 0.25), on(t['p']['h'] + 0.75)); t2 = ev(last); check(t2['p']['h'] > t['p']['h'] + 0.2 and abs(t2['z'] - t['z']) < 1e-6, 'a falon feljebb húzható: ' + json.dumps([t2['x'], t2['z'], t2['p']['h']]))

    # kábel bilincse a fekvő és az oldalára szerelt csatornában
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); way = lambda: ev('(c) => (G.mester.F.doc.cables.find((q) => q.id === c) || {}).way || null', c)
    def pull(target, name):
        P = ev('''(c) => { const F = G.mester.F, r = F.doc.routes.get(c + '~'), v = [], V3 = G.view.cam.position.constructor; for (let i = 4; i < r.n - 4; i++) { const w = F.view.root.localToWorld(new V3(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])); if (w.y < 0.3) v.push([w.x, w.y, w.z]); } return v[v.length >> 1]; }''', c)
        a = ev('(p) => at(...p)', P); go(a); print('   célpont:', hint(), P); shot(name + 'a'); drag(a, ev('(p) => at(...p)', target)); q = way(); print('   nyomvonal:', q); shot(name); return q
    def tray(t, p): ev('cam([3, 9, 11], [1, 0, 1])'); place(t, 2, 5); ev('(p) => { const e = G.A.scene.elems.at(-1); Object.assign(e.p, p); Object.assign(e, { x: 2, z: 5 }); G.touched(); }', p); draw(); return ev(last + '.type')
    check(tray('kabelcsatorna', { 'h': 0.75, 'len': 4 }) == 'kabelcsatorna', 'fekvő csatorna'); q = pull([2, 0.8, 5], 'szer_5_fekvo'); check(q and any(len(p) == 3 and abs(p[0] - 2) < 0.4 and abs(p[1] - 5) < 0.3 and abs(p[2] - 0.75) < 0.05 for p in q), 'a kábel bilincse a fekvő csatornában')
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); check(tray('falcsatorna', { 'h': 1, 'len': 4, 'tarto': 'allvany' }) == 'falcsatorna', 'álló csatorna állványon'); q = pull([2, 1.25, 5], 'szer_6_allo'); check(q and any(len(p) == 4 and abs(p[0] - 2) < 0.4 and p[3] % 10 == 1 for p in q), 'a kábel bilincse az oldalára szerelt csatornában'); ev('cam([3, 2.4, 9], [2, 0.8, 5])'); shot('szer_7_allo_kozel')

    # falszakasz: a kábel közvetlenül a falra is bilincselhető
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); check(tray('falszakasz', { 'len': 4, 'hgt': 1.5 }) == 'falszakasz', 'falszakasz a gép előtt'); q = pull([2, 1, 5.13], 'szer_8_fal'); check(q and any(len(p) == 4 and abs(p[2] - 1) < 0.2 and p[1] > 5.1 for p in q), 'a kábel bilincse a falszakaszon'); ev('cam([3, 2.4, 9], [2, 0.8, 5])'); shot('szer_8_fal_kozel')

    # a kijelölt kábel bármilyen kattintásra elereszt
    sel = lambda: ev('G.mester.F.sel && G.mester.F.sel.k'); load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); ev('cam([3, 9, 11], [1, 0, 1])'); mid = '(c) => { const F = G.mester.F, r = F.doc.routes.get(c + "~"), v = []; for (let i = 4; i < r.n - 4; i++) { const w = F.view.root.localToWorld(new (G.view.cam.position.constructor)(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])); if (true) v.push([w.x, w.y, w.z]); } return at(...v[v.length >> 1]); }'
    for name, xy in [('üres padlóra', 'at(4, 0, 4.5)'), ('gépelemre', '(() => { const e = G.A.scene.elems.find((q) => q.type === "szalag"); return at(e.x + 0.3, 1, e.z); })()'), ('még egyszer a kábelre', None)]:
        P = ev(mid, c); click(P); a = sel(); click(ev(xy) if xy else P); check(a == 'kabel' and sel() != 'kabel', f'kijelölt kábel, kattintás {name}: megszűnik a kijelölés ({a})'); pg.keyboard.press('Escape'); draw()

    # kiégett tápegység: sehol nincs áram, a táp jelölve, cserével helyreáll
    load('m-valogato'); r = ev('''() => { const F = G.mester.F, t = F.doc.items.find((i) => i.type === "tap"); t.sw.be = true; const go = () => { for (let i = 0; i < 5; i++) F.sim.step(); return F.sim.volt(t.id + '.L1'); }, a = go(); F.sim.burnt.add(t.id); const b = go(); G.draw(0.02); F.sel = { k: 'elem', id: t.id }; F.render(); return [a, b, F.view.items.get(t.id).soot.visible]; }'''); check(r[0] == 1 and r[1] != 1 and r[2], 'kiégett táp: nincs 24 V, és látszik rajta: ' + json.dumps(r))
    check('kiégett' in pg.inner_text('#io'), 'az Ellenőrzés megmondja az okát'); pg.click('#tap-new'); r = ev('''() => { const F = G.mester.F, t = F.doc.items.find((i) => i.type === "tap"); for (let i = 0; i < 5; i++) F.sim.step(); G.draw(0.02); return [F.sim.volt(t.id + '.L1'), F.view.items.get(t.id).soot.visible]; }'''); check(r == [1, False], 'csere után van áram: ' + json.dumps(r))

    # bekötött elem törlése séta közben: a kép nem áll meg
    ev('G.A.dirty = false'); pg.click('#walk'); pg.wait_for_function('G.walk.on && !!document.pointerLockElement', timeout=8000)
    look = '''([x, y, z]) => { const W = G.walk, c = G.view.cam.position; W.yaw = Math.atan2(c.x - x, c.z - z); W.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); }'''
    def frame(n=2):
        for _ in range(n): ev('G.draw(0.016)'); pg.wait_for_timeout(45)
    def face(w): frame(2); ev(look, w); frame(3)
    cab = ev('(() => { const c = G.A.scene.elems.find((e) => e.type === "kapcsoloszekreny"); return [c.x, c.z]; })()'); ev('([x, z]) => { Object.assign(G.walk.w.m, { x, z, feet: 0, vy: 0, ground: true }); }', [cab[0], cab[1] + 1.9]); frame(20)
    for typ in ['sorkapocs', 'plc', 'tap']:
        q = ev('''(t) => { const F = G.mester.F, i = F.doc.items.find((q) => q.type === t), v = F.view.root.localToWorld(new (G.view.cam.position.constructor)(i.x - 60, i.y + 26, 30)); return [i.id, v.x, v.y, v.z]; }''', typ); face(q[1:]); a = ev('G.mester.F.aim && [G.mester.F.aim.k, G.mester.F.aim.id]')
        if not a or a[1] != q[0] or a[0] != 'elem': print('   nem az elemre céloz:', a); ev('(i) => { G.mester.F.aim = { k: "elem", id: i }; G.mester.focus = true; }', q[0])
        pg.keyboard.press('x')
        try: frame(3); gone = ev('(i) => !G.mester.F.doc.items.some((q) => q.id === i)', q[0]); why = ''
        except Exception as x: gone, why = False, str(x)[:200]
        check(gone and ev('G.walk.on'), f'{typ} törölve a kábeleivel együtt, a séta megy tovább {why}')
    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
