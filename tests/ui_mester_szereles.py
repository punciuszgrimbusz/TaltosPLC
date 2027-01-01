# Mester mód, szerelés: hengerérzékelő a löket mentén, kábelbilincs a kábelcsatornában, oldalára szerelt csatorna a falon, kis szerelőlap más elemeken, törlés séta közben, kiégett táp.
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
    on = lambda y, x=0: ev('([x, y, z]) => at(x, y, z)', [w['x'] + x, y, w['z'] + 0.13]); aim = lambda y, x=0: (pg.click('#cat [data-type=kabelcsatorna]'), go(on(y, x))); check(pg.locator('#cat [data-type=falcsatorna]').count() == 0, 'egyetlen fajta kábelcsatorna van')
    host = lambda t: (t.get('on') or {}).get('id') == w['id'] and t['p']['tarto'] == 'fal' and 0.1 < t['z'] - w['z'] < 0.5
    aim(1); shot('szer_3_falra'); click(on(1)); t = ev(last); pg.keyboard.press('Escape'); check(t['type'] == 'kabelcsatorna' and host(t) and t['p']['mod'] == 'sik' and t['p']['irany'] == 'vizsz' and abs(t['p']['h'] + 0.25 - 1) < 0.15, 'falra célozva a csatorna laposan rátapad: ' + json.dumps([t['x'], t['z'], t['p']]))
    aim(1, 1.25); pg.keyboard.press('r'); draw(); click(on(1, 1.25)); q = ev(last); pg.keyboard.press('Escape'); check(q['id'] != t['id'] and host(q) and q['p']['irany'] == 'fugg', 'R: ugyanott függőlegesen: ' + json.dumps([q['x'], q['p']]))
    aim(2); pg.keyboard.press('r'); draw(); click(on(2)); k = ev(last); pg.keyboard.press('Escape'); check(host(k) and k['p']['mod'] == 'fekvo' and k['p']['h'] > 1, 'még egyszer R: vízszintesen, konzolon: ' + json.dumps([k['x'], k['p']])); draw(); shot('szer_4_falon')
    ev('(i) => { G.A.scene.elems.splice(G.A.scene.elems.findIndex((e) => e.id === i), 1); G.touched(); }', q['id']); get = lambda i: ev('(i) => G.A.scene.elems.find((e) => e.id === i)', i); drag(on(t['p']['h'] + 0.25), on(t['p']['h'] + 0.625)); t2 = get(t['id']); check(t2['p']['h'] > t['p']['h'] + 0.2 and host(t2) and abs(t2['z'] - t['z']) < 1e-6, 'a falon feljebb húzható: ' + json.dumps([t2['x'], t2['z'], t2['p']['h']]))
    click(on(t2['p']['h'] + 0.25)); draw(); pg.click('#plate-off'); draw(); check(not get(t['id']).get('on') and get(t['id'])['p']['tarto'] == 'allvany', 'leszerelve saját állványra áll')

    # kábel bilincse a fekvő és az oldalára szerelt csatornában
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); way = lambda: ev('(c) => (G.mester.F.doc.cables.find((q) => q.id === c) || {}).way || null', c)
    def pull(target, name):
        P = ev('''(c) => { const F = G.mester.F, r = F.doc.routes.get(c + '~'), v = [], V3 = G.view.cam.position.constructor; for (let i = 4; i < r.n - 4; i++) { const w = F.view.root.localToWorld(new V3(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])); if (w.y < 0.3) v.push([w.x, w.y, w.z]); } return v[v.length >> 1]; }''', c)
        a = ev('(p) => at(...p)', P); go(a); print('   célpont:', hint(), P); shot(name + 'a'); drag(a, ev('(p) => at(...p)', target)); q = way(); print('   nyomvonal:', q); shot(name); return q
    def tray(t, p): ev('cam([3, 9, 11], [1, 0, 1])'); place(t, 2, 5); ev('(p) => { const e = G.A.scene.elems.at(-1); Object.assign(e.p, p); Object.assign(e, { x: 2, z: 5 }); G.touched(); }', p); draw(); return ev(last + '.type')
    check(tray('kabelcsatorna', { 'h': 0.75, 'len': 4 }) == 'kabelcsatorna', 'fekvő csatorna'); q = pull([2, 0.8, 5], 'szer_5_fekvo'); check(q and any(len(p) == 3 and abs(p[0] - 2) < 0.4 and abs(p[1] - 5) < 0.3 and abs(p[2] - 0.75) < 0.05 for p in q), 'a kábel bilincse a fekvő csatornában')
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); check(tray('kabelcsatorna', { 'mod': 'sik', 'h': 1, 'len': 4 }) == 'kabelcsatorna', 'álló csatorna állványon'); q = pull([2, 1.25, 5], 'szer_6_allo'); check(q and any(len(p) == 4 and abs(p[0] - 2) < 0.4 and p[3] % 10 == 1 for p in q), 'a kábel bilincse az oldalára szerelt csatornában'); ev('cam([3, 2.4, 9], [2, 0.8, 5])'); shot('szer_7_allo_kozel')

    # falszakasz: a kábel közvetlenül a falra is bilincselhető
    load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); check(tray('falszakasz', { 'len': 4, 'hgt': 1.5 }) == 'falszakasz', 'falszakasz a gép előtt'); q = pull([2, 1, 5.13], 'szer_8_fal'); check(q and any(len(p) == 4 and abs(p[2] - 1) < 0.2 and p[1] > 5.1 for p in q), 'a kábel bilincse a falszakaszon'); ev('cam([3, 2.4, 9], [2, 0.8, 5])'); shot('szer_8_fal_kozel')

    # a kijelölt kábel bármilyen kattintásra elereszt
    sel = lambda: ev('G.mester.F.sel && G.mester.F.sel.k'); load('m-valogato'); c = ev('link(el("Szalag").id, "X1")[0].id'); ev('cam([3, 9, 11], [1, 0, 1])'); mid = '(c) => { const F = G.mester.F, r = F.doc.routes.get(c + "~"), v = []; for (let i = 4; i < r.n - 4; i++) { const w = F.view.root.localToWorld(new (G.view.cam.position.constructor)(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])); if (true) v.push([w.x, w.y, w.z]); } return at(...v[v.length >> 1]); }'
    for name, xy in [('üres padlóra', 'at(4, 0, 4.5)'), ('gépelemre', '(() => { const e = G.A.scene.elems.find((q) => q.type === "szalag"); return at(e.x + 0.3, 1, e.z); })()'), ('még egyszer a kábelre', None)]:
        P = ev(mid, c); click(P); a = sel(); click(ev(xy) if xy else P); check(a == 'kabel' and sel() != 'kabel', f'kijelölt kábel, kattintás {name}: megszűnik a kijelölés ({a})'); pg.keyboard.press('Escape'); draw()

    # kiégett tápegység: sehol nincs áram, a táp jelölve, cserével helyreáll
    load('m-valogato'); r = ev('''() => { const F = G.mester.F, t = F.doc.items.find((i) => i.type === "tap"); t.sw.be = true; const go = () => { for (let i = 0; i < 5; i++) F.sim.step(); return F.sim.volt(t.id + '.L1'); }, a = go(); F.sim.burnt.add(t.id); const b = go(); G.draw(0.02); F.sel = { k: 'elem', id: t.id }; F.render(); return [a, b, F.view.items.get(t.id).soot.visible]; }'''); check(r[0] == 1 and r[1] != 1 and r[2], 'kiégett táp: nincs 24 V, és látszik rajta: ' + json.dumps(r))
    check('kiégett' in pg.inner_text('#io'), 'az Ellenőrzés megmondja az okát'); pg.click('#tap-new'); r = ev('''() => { const F = G.mester.F, t = F.doc.items.find((i) => i.type === "tap"); for (let i = 0; i < 5; i++) F.sim.step(); G.draw(0.02); return [F.sim.volt(t.id + '.L1'), F.view.items.get(t.id).soot.visible]; }'''); check(r == [1, False], 'csere után van áram: ' + json.dumps(r))

    # kis szerelőlap: egy szalag lábára célozva odasimul, vele együtt mozog, és közvetlenül kábelezhető a mellette lévő gépelemhez
    ev('(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === "kapcsoloszekreny"); G.touched(); })()'); pg.click('[data-pal=gep]')
    ev('cam([0.4, 2.2, 7], [0, 0.6, 3])'); e = place('henger', 0, 3); hid = e['id']; got = lambda i: ev('(i) => G.A.scene.elems.find((e) => e.id === i)', i)
    face = '''(i) => { const e = G.A.scene.elems.find((q) => q.id === i), V3 = G.view.cam.position.constructor, r = G.view.r.domElement.getBoundingClientRect(), v = []; for (let y = 0.4; y < 0.9; y += 0.04) for (let x = -0.9; x < 0.9; x += 0.04) { const w = new V3(e.x + x, y, e.z + 0.2).project(G.view.cam), ev = { clientX: r.left + (w.x + 1) / 2 * r.width, clientY: r.top + (1 - w.y) / 2 * r.height }, a = G.view.pick(ev); if (a && a.id === i && a.n && a.n.z > 0.98) v.push([ev.clientX, ev.clientY]); } return v[v.length >> 1]; }'''
    P = ev(face, hid); pg.click('#cat [data-type=szerelolap]'); go(P); check('henger állványára' in hint(), 'súgó lerakáskor: ' + hint()); shot('szer_9_lap'); click(P); q = ev(last); pg.keyboard.press('Escape'); pid = q['id']
    check(q['type'] == 'szerelolap' and (q.get('on') or {}).get('id') == hid and q['p']['tarto'] == 'fal', 'a lap a henger állványára került: ' + json.dumps([q['x'], q['z'], q['rot'], q['p'], q.get('on')])); draw(); shot('szer_9_lap_fenn')
    ev('(i) => G.select([i])', pid); draw(); check(pg.is_visible('#plate-off'), 'a tulajdonságoknál látszik, mire van szerelve')
    # szelep rá, két cső a hengerhez
    r = ev('''([p, h]) => { const F = G.mester.F, Mo = F.model, e = G.A.scene.elems.find((q) => q.id === p), v = Object.assign(Mo.createItem(F.doc, 'sz32tek', e.slot * Mo.STRIDE, 190, 0), { name: 'V1' }); F.doc.items.push(v); Mo.connect(F.doc, [v.id, '2'], [h, 'A']); G.touched(); return [...F.doc.routes.values()].map((r) => { let m = 1e9; for (let i = 0; i < r.n; i++) m = Math.min(m, r.pos[i * 3 + 1]); return Math.round(m) + 600; }); }''', [pid, hid])
    check(len(r) == 1 and min(r) > 150, 'a cső a lapról közvetlenül a hengerre lóg, nem a padlón fut: ' + json.dumps(r)); draw(); ev('cam([1.4, 1.7, 5.4], [-0.1, 0.7, 3])'); shot('szer_9_csovek')
    # a hordozóval együtt mozog és fordul, visszavonható
    a = got(pid); ev('(i) => { G.select([i]); }', hid); pg.keyboard.press('ArrowRight'); draw(); h1, a1 = got(hid), got(pid); check(h1['x'] != e['x'] and abs((a1['x'] - a['x']) - (h1['x'] - e['x'])) < 1e-6, 'a henger tolásakor a lap vele megy')
    pg.keyboard.press('r'); draw(); a2 = got(pid); check(a2['rot'] == (a1['rot'] + 3) % 4 and a2.get('on'), 'elforgatáskor is rajta marad: ' + json.dumps([a2['x'], a2['z'], a2['rot']])); shot('szer_9_forgatva')
    pg.keyboard.press('Control+z'); pg.keyboard.press('Control+z'); draw(); check(got(pid)['x'] == a['x'] and got(pid)['rot'] == a['rot'], 'visszavonás: a lap is visszaáll')
    # húzás a síkban, majd el a hengertől: állványra kerül
    ev('cam([0.4, 2.2, 7], [0, 0.6, 3])'); mid = lambda: ev('(i) => { const q = G.A.scene.elems.find((e) => e.id === i); return at(q.x - q.p.w / 2 + 0.1, q.p.h + 0.12, q.z); }', pid); m = mid(); drag(m, [m[0] + 25, m[1]]); q1 = got(pid); check(q1.get('on') and q1['x'] > a['x'] and q1['z'] == a['z'], 'a síkjában tolható: ' + json.dumps([q1['x'], q1['p']['h']]))
    m = mid(); drag(m, ev('at(2.5, 0, 4)')); q2 = got(pid); check(not q2.get('on') and q2['p']['tarto'] == 'allvany', 'elhúzva a saját állványán áll: ' + json.dumps([q2['x'], q2['z'], q2['p']])); ev('cam([1.4, 2.2, 8], [1, 0.6, 3])'); shot('szer_9_allvany')
    pg.keyboard.press('Control+z'); draw(); check(bool(got(pid).get('on')), 'visszavonva újra a hengeren')
    n = ev('G.mester.F.doc.items.length'); ev('(i) => { G.select([i]); }', hid); pg.keyboard.press('Delete'); draw(); q3 = got(pid); check(q3 and not q3.get('on') and q3['p']['tarto'] == 'allvany' and ev('G.mester.F.doc.items.length') == n, 'a henger törlése után a lap a rajta lévő szeleppel állványon marad')
    # mentés és visszatöltés
    pg.keyboard.press('Control+z'); draw(); o = ev('(i) => { const s = G.mester.F.model; const j = JSON.parse(JSON.stringify(G.A.scene.elems.find((e) => e.id === i).on)); return j; }', pid); check(o['id'] == hid, 'a rögzítés megvan')

    # szalag lába: a lap a pálya alá fér
    ev('G.A.scene.elems = G.A.scene.elems.filter((e) => e.type === "kapcsoloszekreny"); G.touched()'); ev('cam([0.4, 2.2, 7], [0, 0.6, 3])'); e = place('szalag', 0, 3); P = ev(face.replace('0.2)', '0.45)'), e['id']); pg.click('#cat [data-type=szerelolap]'); click(P); q = ev(last); pg.keyboard.press('Escape'); check((q.get('on') or {}).get('id') == e['id'], 'a lap a szalagra került: ' + json.dumps([q['x'], q['z'], q['p']])); shot('szer_9_szalag')

    # bekötött elem törlése séta közben: a kép nem áll meg
    ev('G.A.dirty = false'); pg.click('#walk'); pg.wait_for_function('G.walk.on && !!document.pointerLockElement', timeout=8000)
    turn = '''([x, y, z]) => { const W = G.walk, c = G.view.cam.position; W.yaw = Math.atan2(c.x - x, c.z - z); W.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); }'''
    def frame(n=2):
        for _ in range(n): ev('G.draw(0.016)'); pg.wait_for_timeout(45)
    def face(w): frame(2); ev(turn, w); frame(3)
    cab = ev('(() => { const c = G.A.scene.elems.find((e) => e.type === "kapcsoloszekreny"); return [c.x, c.z]; })()'); ev('([x, z]) => { Object.assign(G.walk.w.m, { x, z, feet: 0, vy: 0, ground: true }); }', [cab[0], cab[1] + 1.9]); frame(20)
    for typ in ['sorkapocs', 'plc', 'tap']:
        q = ev('''(t) => { const F = G.mester.F, i = F.doc.items.find((q) => q.type === t), v = F.view.root.localToWorld(new (G.view.cam.position.constructor)(i.x - 60, i.y + 26, 30)); return [i.id, v.x, v.y, v.z]; }''', typ); face(q[1:]); a = ev('G.mester.F.aim && [G.mester.F.aim.k, G.mester.F.aim.id]')
        if not a or a[1] != q[0] or a[0] != 'elem': print('   nem az elemre céloz:', a); ev('(i) => { G.mester.F.aim = { k: "elem", id: i }; G.mester.focus = true; }', q[0])
        pg.keyboard.press('x')
        try: frame(3); gone = ev('(i) => !G.mester.F.doc.items.some((q) => q.id === i)', q[0]); why = ''
        except Exception as x: gone, why = False, str(x)[:200]
        check(gone and ev('G.walk.on'), f'{typ} törölve a kábeleivel együtt, a séta megy tovább {why}')
    # álló gép: a faltól átvett elemek is állnak, a szelep kézzel sem kapcsol; a paletta nem kínál fali hengert
    pg.keyboard.press('Tab'); draw(); load('m-valogato'); pg.click('[data-pal=panel]'); draw(); vid = ev('G.mester.F.doc.items.find((i) => /^sz/.test(i.type)).id'); r = ev('''(id) => { const F = G.mester.F, it = F.doc.items.find((i) => i.id === id), t0 = F.sim.ms; for (let i = 0; i < 20; i++) G.mester.idle(); return [F.sim.ms - t0, it.p.nagy, [...document.querySelectorAll('#cat [data-type]')].map((q) => q.dataset.type)]; }''', vid)
    check(r[0] == 0 and r[1] is True, 'leállítva nem telik a gépszekrény ideje, a szelep nagyobb: ' + json.dumps(r[:2])); check('sz52tek' in r[2] and not any(t in r[2] for t in ['henger1', 'henger2', 'vegallas']), 'a szekrény palettáján nincs fali henger'); pg.click('[data-pal=gep]')
    # kábel bilincse a henger állványán: vele megy, visszavonható
    cid = ev('(() => { const e = G.A.scene.elems.find((q) => q.name === "Henger"), c = link(e.id, "X1")[0]; delete c.way; G.touched(); return c.id; })()'); hx, hz = ev('(() => { const e = G.A.scene.elems.find((q) => q.name === "Henger"); return [e.x, e.z]; })()'); ev('([a, t]) => cam(a, t)', [[hx + 3.2, 2.6, hz - 3], [hx + 0.2, 0.3, hz]]); draw()
    leg = ev('''() => { const e = G.A.scene.elems.find((q) => q.name === "Henger"), b = G.view.r.domElement.getBoundingClientRect(); for (let y = b.top + 10; y < b.bottom - 10; y += 4) for (let x = b.left + 10; x < b.right - 10; x += 4) { const q = G.view.pick({ clientX: x, clientY: y }); if (q && q.id === e.id && q.n && Math.abs(q.n.y) < 0.1 && q.point.y > 0.3 && q.point.y < 0.6) return [x, y]; } }''')
    mid = ev('''(id) => { const r = G.mester.F.doc.routes.get(id + "~"), b = G.view.r.domElement.getBoundingClientRect(); for (let k = Math.round(r.n * 0.15); k < r.n; k++) { const p = pmm(r.pos[k * 3], r.pos[k * 3 + 1], r.pos[k * 3 + 2]); if (p[0] > b.left + 60 && p[0] < b.right - 60 && p[1] > b.top + 60 && p[1] < b.bottom - 60) { const q = G.view.pick({ clientX: p[0], clientY: p[1] }), c = G.view.cam.position, v = G.mester.F.view.root.localToWorld(new c.constructor(...r.pos.subarray(k * 3, k * 3 + 3))); if (!q || !q.id || q.dist > c.distanceTo(v) - 0.05) return p; } } }''', cid)
    way = lambda: [w for w in ev('(id) => G.mester.F.doc.cables.find((c) => c.id === id).way || []', cid) if len(w) == 4]
    drag(mid, leg); w0 = way(); check(len(w0) == 1 and 0.2 < w0[0][2] < 0.7, 'a bilincs a henger állványára került: ' + json.dumps(w0)); shot('szer_10_allvany')
    ev('(() => { const g = G.A.grab, e = G.A.scene.elems.find((q) => q.name === "Henger"); g.elems([e.id], { x: 0, z: 0 }); g.to({ x: 0, z: 1 }); g.end(true); })()'); draw(); w1, dz = way(), ev('G.A.scene.elems.find((q) => q.name === "Henger").z') - hz; check(len(w1) == 1 and dz and abs(w1[0][1] - w0[0][1] - dz) < 1e-6, f'a hengerrel együtt mozog ({dz}): ' + json.dumps(w1)); pg.keyboard.press('Control+z'); draw(); check(way() == w0, 'visszavonva a régi helyén')
    # egymásba csúsztatás: a lerakott csatornára keresztbe még egy, majd arrébb húzva is benne marad
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.mester.F.doc.cables.length = 0; G.touched(); })()"); ev('cam([0, 9, 10], [0, 0, 2])'); k1 = place('kabelcsatorna', 0, 3); pg.click('#cat [data-type=kabelcsatorna]'); go(ev('at(0, 0, 3.75)')); pg.keyboard.press('r'); draw(); click(ev('at(0, 0, 3.75)')); pg.keyboard.press('Escape'); draw(); k2 = ev(last); check(k2['id'] != k1['id'] and k2['rot'] % 2 != k1['rot'] % 2 and abs(k2['x']) < 0.5, 'a második csatorna keresztbe az elsőn: ' + json.dumps([k2['x'], k2['z'], k2['rot']])); shot('szer_10_kereszt')
    ev('(i) => { const g = G.A.grab; g.elems([i], { x: 0, z: 0 }); g.to({ x: 0.5, z: -0.5 }); g.end(true); }', k2['id']); draw(); k3 = ev(last); check(abs(k3['x'] - k2['x'] - 0.5) < 0.01, 'a másikban arrébb csúsztatható: ' + json.dumps([k3['x'], k3['z']]))
    # több szint: az alsó csatorna egérrel a felső alá tolható; a felsőt áthidalók tartják, a kereszteződő fali csatorna lába nem lóg át
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); })()"); ev('cam([0, 9, 10], [0, 0, 2])'); lo = place('kabelcsatorna', 0, 5)['id']; hi = place('kabelcsatorna', 0, 3)['id']
    ev('([a, b]) => { const f = (i) => G.A.scene.elems.find((e) => e.id === i), x = f(a), y = f(b); Object.assign(x.p, { h: 0.375, len: 3 }); Object.assign(y.p, { h: 1, len: 3 }); Object.assign(x, { x: 0, z: 4 }); Object.assign(y, { x: 0, z: 3 }); G.touched(); }', [lo, hi]); draw(); ev('cam([1.5, 3.2, 7], [0, 0.5, 3.3])')
    legs = lambda i: ev('(i) => { const o = G.view.elems.get(i), m = o.nodes.labak; if (!m) return null; m.geometry.computeBoundingBox(); return [m.geometry.boundingBox.min.y + m.position.y / 1, m.geometry.boundingBox.max.y]; }', i); print('   lábak:', legs(lo), legs(hi)); shot('szer_15_elotte')
    drag(ev('at(0.6, 0.5, 4.2)'), ev('at(0.6, 0.5, 3.2)'), 12); q = ev('(i) => G.A.scene.elems.find((e) => e.id === i)', lo); check(abs(q['z'] - 3) < 0.01 and q['x'] == 0, 'az alsó csatorna a felső alá tolható: ' + json.dumps([q['x'], q['z']])); pg.keyboard.press('Escape'); draw(); shot('szer_15_emelet')
    ev('''() => { const s = G.A.scene, a = s.elems.at(-1), mk = (id, o, p) => { const e = JSON.parse(JSON.stringify(a)); Object.assign(e, { id, name: id }, o); Object.assign(e.p, p); s.elems.push(e); }; mk('FV', { x: 4, z: 3 }, { mod: 'sik', h: 0.5, len: 3 }); mk('FF', { x: 4, z: 3 }, { mod: 'sik', irany: 'fugg', h: 0.625, len: 1.5 }); G.touched(); }'''); draw(); check(legs('FF') is None and legs('FV') is not None, 'a kereszteződő függőleges csatorna lába nem lóg át'); ev('cam([5, 1.6, 5.6], [4, 0.7, 3])'); shot('szer_15_falkereszt')
    # csatornára célozva a következő fölé kerül, R: keresztbe; a konvejor átvihető alatta, az útban lévő láb eltűnik, majd visszajön
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); })()"); ev('cam([1.5, 4, 8], [0, 0.4, 3])'); c1 = place('kabelcsatorna', 0, 3); pg.click('#cat [data-type=kabelcsatorna]'); go(ev('at(0, 0.05, 3)')); check('fölötte' in hint(), 'csatornára célozva kiírja, hová kerül: ' + hint()); shot('szer_16_fole')
    click(ev('at(0, 0.05, 3)')); pg.keyboard.press('Escape'); draw(); c2 = ev(last); check(c2['id'] != c1['id'] and c2['p']['h'] == 0.375 and [c2['x'], c2['z'], c2['rot']] == [c1['x'], c1['z'], c1['rot']], 'a második az első fölé került: ' + json.dumps([c2['x'], c2['z'], c2['p']['h']]))
    pg.click('#cat [data-type=kabelcsatorna]'); go(ev('at(0, 0.42, 3)')); pg.keyboard.press('r'); draw(); check('keresztben' in hint(), 'R: ' + hint()); shot('szer_16_keresztben'); click(ev('at(0, 0.42, 3)')); pg.keyboard.press('Escape'); draw(); c3 = ev(last); check(c3['p']['h'] == 0.75 and c3['rot'] % 2 != c1['rot'] % 2, 'a harmadik keresztben, még feljebb: ' + json.dumps([c3['p']['h'], c3['rot']]))
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); })()"); hc = place('kabelcsatorna', 0, 3)['id']; ev('(i) => { const e = G.A.scene.elems.find((q) => q.id === i); Object.assign(e.p, { h: 1.5, len: 4 }); G.touched(); }', hc); feet = lambda: ev('(i) => G.view.elems.get(i).nodes.labak.geometry.attributes.position.array.join()', hc); n0 = feet()
    sz = place('szalag', -1, 5)['id']; check(ev(last)['type'] == 'szalag', 'szalag a csatorna előtt'); mv = lambda dz: ev('([i, dz]) => { const g = G.A.grab; g.elems([i], { x: 0, z: 0 }); g.to({ x: 0, z: dz }); const bad = !!G.A.grab.on.bad; g.end(true); return bad; }', [sz, dz]); check(not mv(-2), 'a konvejor a csatorna alá tolható'); draw(); n1 = feet(); check(n1 != n0, 'az útban lévő láb elment'); shot('szer_16_konvejor'); mv(2); draw(); check(feet() == n0, 'a konvejor nélkül visszajön')
    ev("([a, b]) => { const s = G.A.scene; s.elems.find((q) => q.id === a).p.h = 0; s.elems = s.elems.filter((q) => q.id !== b); G.touched(); }", [hc, sz]); draw(); k2 = place('kabelcsatorna', 0, 5)['id']; hs = ev('(b) => { const g = G.A.grab, e = G.A.scene.elems.find((q) => q.id === b); g.elems([b], { x: 0, z: 0 }); const r = [e.p.h]; g.to({ x: 0, z: -2 }); r.push(e.p.h); g.to({ x: 0, z: -1 }); r.push(e.p.h); g.to({ x: 0, z: -2 }); g.end(true); r.push(e.p.h, e.z); return r; }', k2); check(hs == [0, 0.375, 0, 0.375, 3], 'csatornára húzva fölé emelkedik, onnan elhúzva visszaereszkedik: ' + json.dumps(hs))
    # falról elnézve a csatorna újra fekvő: lerakáskor és húzáskor is
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); })()"); draw(); fw = place('falszakasz', 0, 2)['id']; ev('cam([1.5, 3, 9], [0, 0.6, 3])'); st = "[G.A.place.p.mod, G.A.place.p.tarto, G.A.place.rot, !!G.A.place.on]"
    pg.click('#cat [data-type=kabelcsatorna]'); pg.keyboard.press('r'); go(ev('at(1.5, 0, 4.5)')); s0 = ev(st); go(ev('at(0, 0.8, 2.07)')); [pg.keyboard.press('r') for _ in range(4) if ev(st)[0] != 'sik']; s1 = ev(st); go(ev('at(1.5, 0, 4.5)')); s2 = ev(st); check(s0 == s2 and s1[3] and s1[0] == 'sik' and s0[0] == 'fekvo', 'lerakás, falról elnézve: ' + json.dumps([s0, s1, s2]))
    click(ev('at(0, 0, 4)')); pg.keyboard.press('Escape'); draw(); ks = ev(last)['id']; st = "(i) => { const e = G.A.scene.elems.find((q) => q.id === i); return [e.p.mod, e.p.tarto, e.rot, !!e.on]; }"; s0 = ev(st, ks); a = ev("(i) => { const e = G.A.scene.elems.find((q) => q.id === i), b = []; for (let x = -0.4; x <= 0.4; x += 0.01) { const p = at(e.x + (e.rot % 2 ? x : 0), 0.08, e.z + (e.rot % 2 ? 0 : x)), h = G.view.pick({ clientX: p[0], clientY: p[1] }); if (h && h.id === i) b.push(p); } return b[b.length >> 1]; }", ks)
    go(a); pg.mouse.down(); go(ev('at(0, 0.8, 2.07)')); s1 = ev(st, ks); go(ev('at(1.5, 0, 4.5)')); s2 = ev(st, ks); pg.mouse.up(); draw(); s3 = ev(st, ks); check(s0 == s2 == s3 and s1[3], 'húzás, falról elnézve: ' + json.dumps([s0, s1, s2, s3])); shot('szer_17_falrol')
    # M12-es aljzat két csatornája: ránézve választható, két gomb is mehet egy aljzatra
    ev("""() => { const s = G.A.scene, F = G.mester.F, Mo = F.model; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); F.doc.cables.length = 0; const st = s.elems[0].slot || 0; F.doc.items = F.doc.items.filter((i) => ['tap', 'legellato'].includes(i.type));
      for (const [t, n, x, y, q] of [['taviom12', 'RIO', -300, 700], ['m12sziget', 'IS', 200, 700, { mod: 'm23' }], ['m23kapocs', 'XR', -100, 450]]) F.doc.items.push(Object.assign(Mo.createItem(F.doc, t, st * Mo.STRIDE + x, y, 0, q), { name: n })); G.touched(); }""")
    pg.click('[data-pal=gep]'); ev('cam([0, 7, 9], [0, 0, 0])'); ga = place('gomb', 2, 1)['id']; gb = place('gomb', 3, 1)['id']; look = lambda: ev('(() => { const i = it("RIO"), j = it("IS"), q = G.mester.F.view.root.localToWorld(new (G.view.cam.position.constructor)((i.x + j.x) / 2, i.y, 0)); cam([q.x, q.y + 0.05, q.z + 1.1], [q.x, q.y - 0.02, q.z]); })()')
    # M8-as készülék az M12-es aljzatban: mindig a .0 csatorna, egy aljzatba egy kábel
    at = lambda n, k, dx=0, dy=0: ev('([n, k, dx, dy]) => { const i = it(n), F = G.mester.F, p = TaltosGyar.mester.ports(i).find((q) => q.k === k), [x, y] = F.model.toWall(i, p.x, p.y); return pmm(x + dx, y + dy, p.z); }', [n, k, dx, dy]); wire = lambda: ev('!!G.mester.F.wire'); n = lambda i: ev('(i) => link(i, "X1").length', i); ports = lambda i: click(ev('(i) => port(i, "X1")', i)); far = lambda: ev('cam([2.5, 3, 4], [2.5, 0.6, 1])')
    chips = lambda: ev("""(() => [...document.querySelectorAll('#hud .ch span')].filter((e) => e.offsetWidth).map((e) => e.innerText.replace(/\\s+/g, ' ').trim()))()""")
    look(); go(at('RIO', 'X1')); shot('szer_10_aljzatok'); check(len(chips()) == 2 and all('szabad' in q for q in chips()), 'az aljzatra nézve a két csatornája látszik: ' + str(chips())); seen = []
    for dx, dy in [(-16, 0), (16, 0), (0, 16), (0, -16)]: go(at('RIO', 'X1', dx, dy)); seen.append('RIO X1' in hint())
    check(all(seen), 'az aljzat bármely részén jó: ' + str(seen))
    far(); ports(ga); look(); click(at('RIO', 'X1')); check(n(ga) == 1 and not wire(), 'M8-as gomb kábele az M12-es aljzatban'); go(at('RIO', 'X1')); c = chips(); check('X1' in c[0] and 'szabad' not in c[0] and 'szabad' in c[1], 'a .0 csatornára került: ' + str(c)); go((5, 400)); shot('szer_10_m8_m12')
    far(); ports(gb); look(); click(at('RIO', 'X1')); check(n(gb) == 0, 'foglalt aljzatba második kábel nem dugható: ' + (pg.locator('.toast').last.inner_text() if pg.locator('.toast').count() else '')); pg.keyboard.press('Escape'); draw(); check(not wire(), 'mégse')
    # M12-ből két M8-as átalakító: két gomb egy aljzaton
    ev("""() => { const F = G.mester.F, Mo = F.model, st = G.A.scene.elems[0].slot || 0; F.doc.cables.length = 0; F.doc.items.push(Object.assign(Mo.createItem(F.doc, 'm12m8', st * Mo.STRIDE + 200, 450, 0, {}), { name: 'Y1' })); G.touched(); }"""); look(); ks = [q['k'] for q in ev('TaltosGyar.mester.ports(it("Y1"))') if q['kind'] == 'm8']; m12 = [q['k'] for q in ev('TaltosGyar.mester.ports(it("Y1"))') if q['kind'] == 'm12'][0]
    click(at('Y1', m12)); click(at('IS', 'X1')); check(not wire(), 'átalakító a szigetre dugva')
    for g, k in zip([ga, gb], ks): far(); ports(g); look(); click(at('Y1', k))
    check(n(ga) == 1 and n(gb) == 1, 'két gomb a két M8-as aljzaton'); go((5, 400)); shot('szer_10_atalakito')

    # érzékelő: előbb a fajtája, utána a rögzítése; a szalagon csúsztatható, a szalaggal mozog
    ev("(() => { const s = G.A.scene; s.elems = s.elems.filter((e) => e.type === 'kapcsoloszekreny'); G.touched(); })()"); ev('cam([0, 4, 7], [0, 0.8, 1])'); pg.click('[data-pal=gep]'); sz = place('szalag', 0, 1)['id']; H = ev('(i) => G.A.scene.elems.find((e) => e.id === i).p.h / 16', sz)
    pg.click('#cat [data-type=optikai]'); go(ev('(h) => at(-1, h, 1.3)', H)); check('szélére szerelve' in hint(), 'a szalagra mutatva a szélére kerül: ' + hint()); click(ev('(h) => at(-1, h, 1.3)', H)); o = ev(last); check(o['on']['id'] == sz and o['p']['tarto'] == 'szel' and 'Felszerelve erre' in pg.inner_text('#plate-on'), 'érzékelő a szalag szélén'); shot('szer_11_szel')
    head = lambda: ev('(i) => { const e = G.A.scene.elems.find((q) => q.id === i); return at(e.x + 0.08, (e.p.h + e.p.off + 2) / 16, e.z); }', o['id']); a = head(); d = ev('(h) => at(0.5, h, 1.6)', H); drag(a, d); o2 = get(o['id']); print('   cél:', ev('G.mester.F.wire && 1')); check(o2.get('on') and o2['x'] > o['x'] + 0.8 and o2['z'] == o['z'], 'a szalag szélén csúsztatható: ' + str([o['x'], o2['x']]))
    pg.keyboard.press('r'); draw(); o3 = get(o['id']); check(o3['p']['tarto'] == 'konzol' and o3['z'] > o2['z'], 'R: konzolon'); pg.select_option('#side [data-p=tarto]', 'szel'); draw(); check(get(o['id'])['p']['tarto'] == 'szel', 'a lapon is váltható')
    pg.select_option('#el-kind', 'induktiv'); draw(); q = get(o['id']); check(q['type'] == 'induktiv' and q['name'].startswith('Induktiv') and q['on']['id'] == sz, 'a fajtája a helyén cserélhető: ' + q['name'])
    ev('(i) => { G.select([i]); }', sz); draw(); pg.fill('#side [data-p=h]', '20'); pg.keyboard.press('Tab'); draw(); check(get(o['id'])['p']['h'] == 20 and bool(get(o['id']).get('on')), 'a szalag magasságát követi')
    ev('(i) => { G.select([i]); }', o['id']); draw(); pg.select_option('#side [data-p=tarto]', 'felul'); draw(); q = get(o['id']); check(not q.get('on') and q['p']['tarto'] == 'felul', 'karos állványra tehető'); shot('szer_11_felul'); o4 = place('optikai', 3.8, 0.5); ev('(i) => { G.select([i]); }', o4['id']); draw(); pg.select_option('#side [data-p=tarto]', 'szel'); draw(); check(get(o4['id'])['p']['tarto'] == 'allvany' and pg.input_value('#side [data-p=tarto]') == 'allvany', 'ha nincs mellette szalag, állványon marad')

    # vezetékcsatorna a szekrényben: a kilépés a fésű másik résébe húzható; átvezető szabadon húzható, második sorba is; a két feszesség külön
    load('m-valogato'); ev('G.mester.F.tidyAll()'); draw();
    r = ev('''() => { const F = G.mester.F; for (const c of F.doc.cables) for (const [key, r] of F.ropes.map) { if (!key.startsWith(c.id) || !r.marks) continue; const m = r.marks.find((q) => q[1] === -1 && q[3] === 1), run = m && r.plan[m[2]]; if (!run || Math.abs(run.raw.at(-1)[2] - 20) > 400) continue; const n = m[0], len = r.marks.find((q) => q[1] === -1 && q[2] === m[2] && q[3] === 0)[0]; if (n - len < 25) continue; return { id: c.id, key, at: [r.pos[n * 3], r.pos[n * 3 + 1], r.pos[n * 3 + 2]], clips: c.clips }; } return null; }'''); check(bool(r), 'vezeték a csatornában: ' + json.dumps(r))
    near = lambda q: ev('([x, y, z]) => { const v = (a, b, c) => { const w = G.mester.F.view.root.localToWorld(new (G.view.cam.position.constructor)(a, b, c)); return [w.x, w.y, w.z]; }; cam(v(x, y - 40, 900), v(x, y, 30)); }', q)
    near(r['at']); a = ev('(q) => pmm(...q)', r['at']); go(a); check(ev('G.mester.F.aim && G.mester.F.aim.k') in ('kabel', 'bilincs'), 'a csatornában futó vezeték célozható: ' + str(ev('G.mester.F.aim && [G.mester.F.aim.k, G.mester.F.aim.id]'))); shot('szer_12_csatorna')
    c = ev('G.mester.F.aim.id'); cl = lambda: ev('(c) => G.mester.F.doc.cables.find((q) => q.id === c).clips', c); c0 = cl(); q = r['at']; drag(a, ev('(q) => pmm(...q)', [q[0] + 100, q[1] + 6, q[2]])); c1 = cl(); check(c1 != c0, 'a kilépése húzással állítható: ' + json.dumps([c0, c1])); shot('szer_12_kihuzva'); pg.keyboard.press('Control+z'); draw(); check(cl() == c0, 'visszavonás')
    # átvezető
    g = ev('''() => { const F = G.mester.F; for (const c of F.doc.cables) for (const e of ['a', 'b']) { const b = F.model.sideOf(F.doc, c[e]), h = b && !b.in && F.model.leaves(F.doc, c) && F.doc.gland(c, e); if (h && h.wall === 'alul') return { id: c.id, e, at: h.at, z: h.z, x: b.x0 + h.at, y: b.inner }; } return null; }'''); check(bool(g), 'átvezető: ' + json.dumps(g)); hole = lambda: ev('([c, e]) => { const F = G.mester.F, h = F.doc.gland(F.doc.cables.find((q) => q.id === c), e); return [h.wall, Math.round(h.at), Math.round(h.z)]; }', [g['id'], g['e']])
    ev('([x, y, z]) => { const v = (a, b, c) => { const w = G.mester.F.view.root.localToWorld(new (G.view.cam.position.constructor)(a, b, c)); return [w.x, w.y, w.z]; }; cam(v(x, y + 700, 900), v(x, y, z)); }', [g['x'], g['y'], 160]); a = ev('(q) => pmm(...q)', [g['x'], g['y'], g['z']]); go(a); check(ev('G.mester.F.aim && G.mester.F.aim.k') == 'furat', 'az átvezető célozható'); gid = ev('[G.mester.F.aim.id, G.mester.F.aim.end]'); g['id'], g['e'] = gid; h0 = hole()
    go((5, 400)); shot('szer_13_atvezetok'); z = 300 if h0[2] < 200 else 60; drag(a, ev('(q) => pmm(...q)', [g['x'] + 130, g['y'], z]), 10); h1 = hole(); check(h1[0] == 'alul' and abs(h1[1] - h0[1] - 130) < 50 and abs(h1[2] - z) < 50, 'az átvezető szélességben és mélységben is húzható: ' + json.dumps([h0, h1])); shot('szer_13_huzva')
    ev('(c) => { const F = G.mester.F; F.sel = { k: "kabel", id: c }; F.render(); }', g['id']); draw(); sl = lambda: ev('(c) => { const q = G.mester.F.doc.cables.find((x) => x.id === c); return [q.slack, q.kint]; }', g['id']); s0 = sl(); pg.fill('#c-kint', '60'); draw(); s1 = sl(); pg.fill('#c-slack', '35'); draw(); s2 = sl(); check(s1 == [s0[0], 60] and s2 == [35, 60], 'a feszesség a szekrényen belül és kívül külön áll: ' + str([s0, s1, s2])); check('null' not in pg.inner_text('#side'), 'a kábel lapja rendben')

    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
