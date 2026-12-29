# Mester mód: építés, egységek felszerelése, bekötés egérrel és séta közben, kábelrendezés, mentés, futtatás.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_mester.py [kimeneti_mappa]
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

    # világváltás: a csarnok jelenete megmarad
    hall = ev('TaltosGyar.A.scene.elems.length'); check(pg.locator('#w-mester').is_visible() and pg.locator('#cat [data-type=kapcsoloszekreny], #cat [data-type=kotodoboz]').count() == 0, 'a Csarnokban nincsenek Mester-elemek')
    pg.click('#w-mester'); pg.wait_for_timeout(300); ev(JS); draw(); check(ev('!!G.A.mester && G.A.scene.elems.some((e) => e.type === "kapcsoloszekreny")'), 'Mester mód a mintagéppel'); shot('mester_1')
    check(pg.locator('#m-kezi').count() == 0 and 'Ellenőrzés (0)' in pg.inner_text('#io'), 'a mintagépen nincs bekötési hiba')

    # új gép: építés, felszerelés, bekötés
    pg.click('#top button:has-text("Új")'); pg.wait_for_timeout(200); draw(); check(ev('G.A.scene.elems.length') == 1 and ev('G.mester.F.doc.items.length') == 3, 'az új gépben csak a szekrény van, benne a közös ellátással')
    ev('cam([0, 7, 9], [0, 0, 0])'); pg.click('#cat [data-type=szalag]'); click(ev('at(0, 0, 1)')); check(ev('G.A.scene.elems.length') == 2, 'a szalag lerakva')
    check('még nincs felszerelve: hajtómotor' in pg.inner_text('#io'), 'az Ellenőrzés jelzi a hiányzó motort'); pg.click('#cat [data-unit=motor]'); draw(); check(ev('G.A.unit') == 'motor', 'motor a kézben'); shot('mester_2_egyseg')
    m = ev('(() => { const q = M_().freeSlot(); return at(q.x, q.y, q.z); })()'.replace('M_()', 'G.mester')); click(m); check(ev('el("Szalag").fit.motor') is True and ev('G.A.unit') is None, 'a motor a helyére került')
    pg.keyboard.press('Control+z'); draw(); check(not ev('el("Szalag").fit.motor'), 'visszavonás'); pg.keyboard.press('Control+y'); draw(); check(ev('el("Szalag").fit.motor') is True, 'újra')
    # szekrény: M12-es blokk, kábel a motortól
    ev('cam([0, 2.2, -0.6], [0, 1.5, -5])'); pg.click('[data-pal=panel]'); check(pg.locator('#cat [data-type=m12blokk]').count() == 1 and pg.locator('#cat [data-type=radiator]').count() == 0, 'a Szekrény lapon a beépíthető elemek vannak')
    pg.click('#cat [data-type=m12blokk]'); click(ev('pmm(0, 500, 0)')); check(ev('G.mester.F.doc.items.length') == 4, 'az elosztó a szerelőlapon'); shot('mester_3_szekreny')
    sid = ev('el("Szalag").id'); blk = ev('G.mester.F.doc.items[3].id'); k = ev('TaltosGyar.mester.ports(G.mester.F.doc.items[3])')
    pk = next(q['k'] for q in k if q['kind'] == 'm12'); click(ev('([a, b]) => port(a, b)', [blk, pk])); check(ev('!!G.mester.F.wire'), 'kábel a kézben: ' + pk)
    ev('cam([1.5, 3, 6], [1, 0.4, 1])'); go([700, 400]); shot('mester_4_kabel'); click(ev('(a) => port(a, "X1")', sid)); check(ev('(a) => link(a, "X1").length', sid) == 1, 'a kábel a motor M12-es aljzatába dugva'); shot('mester_5_bekotve')
    # a padlón futó szakasz áthelyezése
    ev('cam([0, 9, 1.5], [0, 0, -1.5])'); r = ev('(() => { const F = G.mester.F, r = F.doc.routes.get(link(el("Szalag").id, "X1")[0].id + "~"); const n = Math.round(r.n * 0.5) * 3; return pmm(r.pos[n], r.pos[n + 1], r.pos[n + 2]); })()')
    go(r); check(ev('G.mester.F.aim && G.mester.F.aim.floor') is True, 'a padlón futó kábel célozható'); pg.mouse.down(); pg.mouse.move(r[0] - 60, r[1] - 10); draw(); pg.mouse.move(r[0] - 140, r[1] - 20); draw(); pg.mouse.up(); draw(); w = ev('link(el("Szalag").id, "X1")[0].way'); check(bool(w), 'a kábel oda kerül, ahová húzod: ' + json.dumps(w)); shot('mester_6_padlo')
    ev('G.mester.F.tidyAll()'); draw(); check(ev('link(el("Szalag").id, "X1")[0].way') is None and ev('link(el("Szalag").id, "X1")[0].clips.length') > 0, 'Elrendezés: a kábel újra a közös nyomvonalon, a szekrényben bilincsekkel')
    # mentés és visszatöltés
    pg.wait_for_timeout(500); s = ev('localStorage.getItem("taltosgyar.mester.v1")'); j = json.loads(s); check(j['format'] == 'taltos-mester' and len(j['panel']['cables']) == 3 and any(e.get('fit', {}).get('motor') for e in j['elems']), 'automatikus mentés a bekötéssel')
    pg.click('#w-gyar'); pg.wait_for_timeout(100); draw(); check(ev('G.A.scene.elems.length') == hall and pg.locator('#m-kezi').count() == 1, 'a Csarnok jelenete sértetlen'); pg.click('#w-fal'); pg.wait_for_timeout(300); pg.click('#w-mester'); pg.wait_for_timeout(100); draw(); check(ev('G.A.scene.elems.length') == 2 and ev('(a) => link(a, "X1").length', sid) == 1, 'a Mester-gép is megmaradt')
    # az elem mozgatásával a kábel vele megy; törlésével eltűnik
    ev('cam([0, 7, 9], [0, 0, 0])'); a = ev('at(0, el("Szalag").p.h / 16, 1)'); go(a); pg.mouse.down(); pg.mouse.move(a[0] + 60, a[1]); draw(); pg.mouse.move(a[0] + 120, a[1] + 10); draw(); pg.mouse.up(); draw(); check(ev('el("Szalag").x') > 0.4 and ev('(a) => link(a, "X1").length', sid) == 1, 'a szalag elmozdult, a kábel követi')
    pg.keyboard.press('Delete'); draw(); check(ev('G.A.scene.elems.length') == 1 and ev('G.mester.F.doc.cables.length') == 2, 'törléskor a kábele is eltűnik'); pg.keyboard.press('Control+z'); draw(); check(ev('G.mester.F.doc.cables.length') == 3, 'visszavonva a kábel is visszatér')

    # kész gép futtatása
    ev('G.A.dirty = false'); pg.click('#ex-btn'); pg.click('[data-ex=m-valogato]'); pg.wait_for_timeout(200); ev('G.A.dirty = false'); draw(); pg.click('#play'); ev('G.advance(0.5)'); draw(); st = ev('el("Start").id'); ev('(s) => { G.A.sim.press(s, true); G.advance(0.3); G.A.sim.press(s, false); G.advance(25); }', st)
    n = ev('G.A.sim.insts.filter((i) => i.e.type === "lada").map((i) => i.count)'); check(sum(n) >= 2, 'a bekötött gép válogat: ' + json.dumps(n)); ev('cam([1, 3.4, 6.5], [0, 0.8, 0])'); shot('mester_7_fut')
    # futás közben kihúzott kábel: megáll a szalag
    mv = 'G.A.sim.insts.find((i) => i.e.name === "Szalag").move'; c = ev('link(el("Szalag").id, "X1")[0].id'); ev('(c) => { const F = G.mester.F; F.sel = { k: "kabel", id: c }; }', c); pg.keyboard.press('Delete'); ev('G.advance(1)'); m0 = ev(mv); ev('G.advance(1)'); check(ev(mv) == m0, 'futás közben kihúzott motorkábel: a szalag megáll'); check(ev('G.A.sim !== null'), 'a gép közben fut tovább'); pg.keyboard.press('Control+z'); ev('G.advance(1)'); check(ev(mv) != m0, 'visszadugva újra jár'); pg.click('#stop'); draw()

    # séta: bekötés célkereszttel, beállítóablak, paletta
    ev('G.A.dirty = false'); pg.click('#ex-btn'); pg.click('[data-ex=m-felkesz]'); pg.wait_for_timeout(200); draw(); pg.click('#walk'); pg.wait_for_function('G.walk.on && !!document.pointerLockElement', timeout=8000)
    look = '''([x, y, z]) => { const W = G.walk, c = G.view.cam.position; W.yaw = Math.atan2(c.x - x, c.z - z); W.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); }'''
    run = lambda s=0.04: ev('(s) => { for (let i = 0; i < s * 30; i++) G.walk.step(1 / 30); G.draw(0.016); }', s)
    def stand(x, z): ev('([x, z]) => { Object.assign(G.walk.w.m, { x, z, feet: 0, vy: 0, ground: true }); }', [x, z]); run(0.5)
    def face(w): run(); ev(look, w); pg.wait_for_timeout(60); run(); pg.wait_for_timeout(60); run()
    cab = ev('(() => { const c = G.A.scene.elems.find((e) => e.type === "kapcsoloszekreny"); return [c.x, c.z]; })()'); stand(cab[0] - 1, cab[1] + 1.9)
    wp = lambda x, y, z: ev('([x, y, z]) => { const v = G.mester.F.view.root.localToWorld(new (G.view.cam.position.constructor)(x, y, z)); return [v.x, v.y, v.z]; }', [x, y, z])
    P = ev('(() => { const F = G.mester.F, x = it("X1"), q = F.model.portPos(F.doc, [x.id, TaltosGyar.mester.ports(x)[4].k]); return [q.x, q.y, 20]; })()'); face(wp(*P)); check(ev('G.mester.F.aim && G.mester.F.aim.k') == 'port', 'célkereszt a sorkapcson: ' + pg.inner_text('#hud').replace('\n', ' | ')); shot('mester_8_seta')
    pg.mouse.down(); pg.mouse.up(); run(); check(ev('!!G.mester.F.wire'), 'kattintásra vezeték a kézben'); pg.mouse.down(button='right'); pg.mouse.up(button='right'); run(); check(not ev('!!G.mester.F.wire'), 'jobb gomb: mégse')
    pg.keyboard.press('e'); pg.wait_for_timeout(200); check(pg.locator('#pop [data-type=m12blokk]').is_visible(), 'E a szekrénynél: a beépíthető elemek palettája'); shot('mester_9_paletta'); pg.click('#pop [data-pal=gep]'); check(pg.locator('#pop [data-unit=motor]').is_visible(), 'átváltható a gép elemeire'); pg.click('#pop [data-unit=erzekelo]') if not pg.locator('#pop [data-unit=erzekelo]').is_disabled() else None
    pg.wait_for_timeout(300); run(); check(ev('G.A.unit') == 'erzekelo' and ev('G.walk.on'), 'érzékelőfej a kézben: ' + pg.inner_text('#hud').replace('\n', ' | ')); q = ev('G.mester.freeSlot()'); stand(q['x'], q['z'] + 1.6); face([q['x'], q['y'], q['z']]); shot('mester_10_felszereles'); pg.mouse.down(); pg.mouse.up(); run(); check(ev('(q) => G.A.scene.elems.find((e) => e.id === q.id).fit[q.k]', q) is True, 'séta közben felszerelve'); pg.mouse.down(button='right'); pg.mouse.up(button='right')
    pg.keyboard.press('Tab'); pg.wait_for_timeout(300); draw(); check(not ev('G.walk.on'), 'Tab: kilépés')
    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
