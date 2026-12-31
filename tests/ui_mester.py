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
    hall = ev('TaltosGyar.A.scene.elems.length'); check(pg.locator('#w-mester').is_visible() and pg.locator('#cat [data-type=kapcsoloszekreny], #cat [data-type=kisszekreny]').count() == 0, 'a Csarnokban nincsenek Mester-elemek')
    pg.click('#w-mester'); pg.wait_for_timeout(300); ev(JS); draw(); check(ev('!!G.A.mester && G.A.scene.elems.some((e) => e.type === "kapcsoloszekreny")'), 'Mester mód a mintagéppel'); shot('mester_1')
    check(pg.locator('#m-kezi').count() == 0 and 'Ellenőrzés (0)' in pg.inner_text('#io'), 'a mintagépen nincs bekötési hiba')

    # új gép: építés, felszerelés, bekötés
    pg.click('#top button:has-text("Új")'); pg.wait_for_timeout(200); draw(); check(ev('G.A.scene.elems.length') == 1 and ev('G.mester.F.doc.items.length') == 3, 'az új gépben csak a szekrény van, benne a közös ellátással')
    ev('cam([0, 7, 9], [0, 0, 0])'); pg.click('#cat [data-type=szalag]'); click(ev('at(0, 0, 1)')); check(ev('G.A.scene.elems.length') == 2, 'a szalag lerakva')
    io = pg.inner_text('#io'); check('Szalag_1: nincs bekötve: X1 (motor' in io and 'felszerelve' not in io, 'a motor az elem része, csak a bekötése hiányzik'); check(pg.locator('#cat [data-unit]').count() == 2 and pg.locator('#cat [data-unit=motor]').count() == 0 and pg.locator('#side [data-fit]').count() == 0, 'csak a hengerre való egységek szerelhetők külön')
    mz = "(() => { const m = G.mester.F.model.portPos(G.mester.F.doc, [el('Szalag').id, 'X1']), v = G.mester.F.view.root.localToWorld(new (G.view.cam.position.constructor)(m.x, m.y, m.z)); return [Math.round(v.x * 100) / 100, Math.round(v.z * 100) / 100]; })()"; a = ev(mz); pg.select_option('#side [data-p=mhol]', 'eleje'); pg.select_option('#side [data-p=mold]', 'bal'); draw(); c = ev(mz); check(c[0] < a[0] - 1 and c[1] < a[1] - 0.8, 'a motor a szalag másik végére és oldalára tehető: ' + str([a, c])); shot('mester_2_motor'); pg.select_option('#side [data-p=mhol]', 'vege'); pg.select_option('#side [data-p=mold]', 'jobb'); draw(); check(ev(mz) == a, 'és vissza')
    pg.keyboard.press('Control+z'); draw(); check(ev('el("Szalag").p.mold') == 'bal', 'visszavonás'); pg.keyboard.press('Control+y'); draw()
    # szekrény: M12-es átalakító, kábel a motortól
    ev('cam([0, 2.2, -0.6], [0, 1.5, -5])'); pg.click('[data-pal=panel]'); check(pg.locator('#cat [data-type=m12bonto]').count() == 1 and pg.locator('#cat [data-type=m12blokk]').count() == 0 and pg.locator('#cat [data-type=radiator]').count() == 0, 'a Szekrény lapon a beépíthető elemek vannak')
    pg.click('#cat [data-type=m12bonto]'); click(ev('pmm(0, 500, 0)')); check(ev('G.mester.F.doc.items.length') == 4, 'az elosztó a szerelőlapon'); shot('mester_3_szekreny')
    sid = ev('el("Szalag").id'); blk = ev('G.mester.F.doc.items[3].id'); k = ev('TaltosGyar.mester.ports(G.mester.F.doc.items[3])')
    pk = next(q['k'] for q in k if q['kind'] == 'm12'); click(ev('([a, b]) => port(a, b)', [blk, pk])); check(ev('!!G.mester.F.wire'), 'kábel a kézben: ' + pk)
    ev('cam([1.5, 3, 6], [1, 0.4, 1])'); go([700, 400]); shot('mester_4_kabel'); click(ev('(a) => port(a, "X1")', sid)); check(ev('(a) => link(a, "X1").length', sid) == 1, 'a kábel a motor M12-es aljzatába dugva'); shot('mester_5_bekotve')
    # a padlón futó szakasz áthelyezése
    ev('cam([0, 9, 1.5], [0, 0, -1.5])'); r = ev('(() => { const F = G.mester.F, r = F.doc.routes.get(link(el("Szalag").id, "X1")[0].id + "~"); const n = Math.round(r.n * 0.5) * 3; return pmm(r.pos[n], r.pos[n + 1], r.pos[n + 2]); })()')
    go(r); check(ev('G.mester.F.aim && G.mester.F.aim.floor') is True, 'a padlón futó kábel célozható'); pg.mouse.down(); pg.mouse.move(r[0] - 60, r[1] - 10); draw(); pg.mouse.move(r[0] - 140, r[1] - 20); draw(); pg.mouse.up(); draw(); w = ev('link(el("Szalag").id, "X1")[0].way'); check(bool(w), 'a kábel oda kerül, ahová húzod: ' + json.dumps(w)); shot('mester_6_padlo')
    ev('G.mester.F.tidyAll()'); draw(); check(ev('JSON.stringify(link(el("Szalag").id, "X1")[0].way)') != json.dumps(w) and ev('link(el("Szalag").id, "X1")[0].way.length') > 0 and ev('link(el("Szalag").id, "X1")[0].clips.length') > 0, 'Elrendezés: a kábel derékszögű nyomvonalon a padlón, a szekrényben bilincsekkel')
    # mentés és visszatöltés
    pg.wait_for_timeout(500); s = ev('localStorage.getItem("taltosgyar.mester.v1")'); j = json.loads(s); check(j['format'] == 'taltos-mester' and len(j['panel']['cables']) == 3, 'automatikus mentés a bekötéssel')
    pg.click('#w-gyar'); pg.wait_for_timeout(100); draw(); check(ev('G.A.scene.elems.length') == hall and pg.locator('#m-kezi').count() == 1, 'a Csarnok jelenete sértetlen'); pg.click('#w-fal'); pg.wait_for_timeout(300); pg.click('#w-mester'); pg.wait_for_timeout(100); draw(); check(ev('G.A.scene.elems.length') == 2 and ev('(a) => link(a, "X1").length', sid) == 1, 'a Mester-gép is megmaradt')
    # az elem mozgatásával a kábel vele megy; törlésével eltűnik
    ev('cam([0, 7, 9], [0, 0, 0])'); a = ev('at(0, el("Szalag").p.h / 16, 1)'); go(a); pg.mouse.down(); pg.mouse.move(a[0] + 60, a[1]); draw(); pg.mouse.move(a[0] + 120, a[1] + 10); draw(); pg.mouse.up(); draw(); check(ev('el("Szalag").x') > 0.4 and ev('(a) => link(a, "X1").length', sid) == 1, 'a szalag elmozdult, a kábel követi')
    pg.keyboard.press('Delete'); draw(); check(ev('G.A.scene.elems.length') == 1 and ev('G.mester.F.doc.cables.length') == 2, 'törléskor a kábele is eltűnik'); pg.keyboard.press('Control+z'); draw(); check(ev('G.mester.F.doc.cables.length') == 3, 'visszavonva a kábel is visszatér')

    # kis szekrény: lerakás, alkatrész a szerelőlapjára, kábel a gépszekrénybe, a furat áthelyezése, feliratok
    pg.click('[data-pal=gep]'); pg.click('#cat [data-type=kisszekreny]'); ev('cam([5, 4, 7], [5, 0.5, 2])'); click(ev('at(5, 0, 2)')); check(ev('!!el("Kis") || G.A.scene.elems.some((e) => e.type === "kisszekreny")'), 'kis szekrény lerakva')
    ks = ev('G.A.scene.elems.find((e) => e.type === "kisszekreny").slot'); lap = '''([x, y, z]) => { const F = G.mester.F, b = F.doc.boards.find((q) => q.k === %d), q = b.out([b.x0 + x, y, z]); return pmm(...q); }''' % ks; ev('(() => { const e = G.A.scene.elems.find((q) => q.type === "kisszekreny"); cam([e.x, 1.35, e.z + 2], [e.x, 0.95, e.z]); })()')
    pg.click('[data-pal=panel]'); pg.click('#cat [data-type=m12sziget]'); click(ev(lap, [0, 400, 0])); isl = ev('(G.mester.F.doc.items.find((i) => i.type === "m12sziget") || {}).id'); check(bool(isl) and ev('(id) => Math.round(G.mester.F.doc.items.find((i) => i.id === id).x / 10000)', isl) == ks, 'I/O sziget a kis szekrény szerelőlapján'); shot('mester_11_kisszekreny')
    pq = '''([id, k]) => { const F = G.mester.F, q = F.model.portPos(F.doc, [id, k]), b = F.model.boardOf(F.doc, q.x); return pmm(...(b.out ? b.out([q.x, q.y, q.z - 16]) : [q.x, q.y, q.z - 16])); }'''
    click(ev(pq, [isl, 'X0'])); check(ev('!!G.mester.F.wire'), 'gyűjtőkábel a kézben'); pg.keyboard.press('Escape'); draw(); hc = ev('''(() => { const F = G.mester.F, i = F.model.createItem(F.doc, 'm23kapocs', 300, 900, 0); F.doc.items.push(i); G.mester.refresh(); return i.id; })()''')
    click(ev(pq, [isl, 'X0'])); ev('cam([0.4, 1.7, -3.2], [0.3, 1.5, -5])'); go(ev(pq, [hc, 'X'])); click(ev(pq, [hc, 'X'])); check(ev('(a) => link(a, "X0").length', isl) == 1, 'M23-as kábel a két szekrény között'); check(ev('(a) => { const s = G.mester.F.sim.st.get(a); return s.v("X0.1") === 1 && s.v("X0.2") === 0; }', isl) or ev('!G.mester.F.doc.items.find((i) => i.type === "tap").sw.be'), 'külön táp nélkül is megy a 24 V')
    cid = ev('(a) => link(a, "X0")[0].id', isl); gl = ev('''(c) => { const F = G.mester.F, q = F.doc.cables.find((x) => x.id === c), e = F.model.sideOf(F.doc, q.a).out ? 'a' : 'b', g = F.doc.gland(q, e); return [e, g.wall, g.at]; }''', cid); check(gl[1] == 'alul', 'a kábel alul lép ki: ' + json.dumps(gl))
    ev('''([c, e]) => { const F = G.mester.F; F.sel = { k: 'kabel', id: c }; F.render(); }''', [cid, gl[0]]); pg.select_option(f'[data-hole={gl[0]}]', 'jobb'); draw(); check(ev('''([c, e]) => { const F = G.mester.F; return F.doc.gland(F.doc.cables.find((x) => x.id === c), e).wall; }''', [cid, gl[0]]) == 'jobb', 'a furat a szekrény oldalára tehető'); ev('(() => { const e = G.A.scene.elems.find((q) => q.type === "kisszekreny"); cam([e.x + 2, 1.5, e.z + 2.4], [e.x, 0.8, e.z]); })()'); shot('mester_12_furat')
    ev('(a) => { const F = G.mester.F; F.sel = { k: "elem", id: a }; F.render(); }', isl); pg.fill('#el-note', 'Adagoló'); pg.keyboard.press('Tab'); pg.fill('[data-tag=X1]', 'Motor'); pg.keyboard.press('Tab'); draw(); check(ev('(a) => { const i = G.mester.F.doc.items.find((q) => q.id === a); return i.note + "|" + i.tags.X1; }', isl) == 'Adagoló|Motor', 'felirat a szigeten és az aljzatán')
    n0 = ev('G.A.scene.elems.length'); ev('(() => { const e = G.A.scene.elems.find((q) => q.type === "kisszekreny"); G.mester.F.sel = null; G.A.sel = [e.id]; G.A.tab = "elem"; G.render ? G.render() : 0; G.view.select([e.id]); })()')
    # munkahenger: állás, érzékelő helye, fojtás
    pg.click('[data-pal=gep]'); pg.click('#cat [data-type=henger]'); ev('cam([-5, 4, 8], [-5, 0.5, 4])'); click(ev('at(-5, 0, 4)')); check(ev('G.A.scene.elems.at(-1).type') == 'henger', 'henger lerakva')
    pg.fill('#side [data-p=szog]', '-90') if pg.locator('#side [data-p=szog]').count() else ev('0'); pg.keyboard.press('Tab'); draw(); check(ev('G.A.scene.elems.at(-1).p.szog') == -90, 'a henger lefelé áll'); pg.click('[data-fit=hatul]'); pg.click('[data-fit=fa]'); draw(); pg.fill('[data-num=fa]', '25'); pg.keyboard.press('Tab'); draw(); check(ev('JSON.stringify(G.A.scene.elems.at(-1).fit)') == '{"hatul":0,"fa":25}', 'érzékelő és fojtás külön felszerelve: ' + ev('JSON.stringify(G.A.scene.elems.at(-1).fit)')); shot('mester_13_henger')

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
    pg.keyboard.press('e'); pg.wait_for_timeout(200); check(pg.locator('#pop [data-type=m12bonto]').is_visible(), 'E a szekrénynél: a beépíthető elemek palettája'); shot('mester_9_paletta'); pg.click('#pop [data-pal=gep]'); check(pg.locator('#pop [data-type=optikai]').is_visible(), 'átváltható a gép elemeire'); pg.click('#pop [data-type=optikai]')
    pg.wait_for_timeout(300); run(); check(ev('!!G.A.place') and ev('G.walk.on'), 'érzékelő a kézben'); q = ev('(() => { const e = el("Szalag"); return [e.x - 0.5, e.p.h / 16, e.z + 0.3]; })()'); stand(q[0], q[2] + 1.6); face(q); shot('mester_10_felszereles'); t = pg.inner_text('#hud').replace('\n', ' | '); check('szélére szerelve' in t, 'séta közben a szalagra nézve a szélére kerül: ' + t); n = ev('G.A.scene.elems.length'); pg.mouse.down(); pg.mouse.up(); run(); check(ev('G.A.scene.elems.length') == n + 1 and ev('G.A.scene.elems.at(-1).p.tarto') == 'szel', 'lerakva'); pg.mouse.down(button='right'); pg.mouse.up(button='right')
    pg.keyboard.press('Tab'); pg.wait_for_timeout(300); draw(); check(not ev('G.walk.on'), 'Tab: kilépés')
    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
