# Séta a csarnokban, járószintek, állítható jelzőoszlop a csarnokban és a gyakorlófalon.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_walk.py [kimeneti_mappa]
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosGyar.html'))
errors = []
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_context(viewport={'width': 1280, 'height': 760}).new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(url); pg.wait_for_function('window.TaltosGyar', timeout=60000); ev = pg.evaluate
    ev("() => { const G = window.G = TaltosGyar; window.W = G.walk; window.m = W.w.m; window.el = (n) => G.A.scene.elems.find((e) => e.name === n); G.A.dirty = false; G.freeze(true); }")
    # kézzel léptetett képkockák, hogy a lassú gépen is ugyanaz történjen
    run = lambda s: ev('(s) => { for (let i = 0; i < s * 30; i++) W.step(1 / 30); G.draw(0); }', s)
    face = lambda x, y, z: ev('([x, y, z]) => { const c = G.view.cam.position; W.yaw = Math.atan2(c.x - x, c.z - z); W.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); }', [x, y, z])
    def aim(x, y, z): ev('G.draw(0)'); face(x, y, z); pg.wait_for_timeout(60); run(0.04)
    def shot(n): ev('G.draw(0)'); pg.screenshot(path=f'{out}/{n}.png')
    def put(x, z, feet=0): ev('([x, z, f]) => { Object.assign(m, { x, z, feet: f, vy: 0, ground: true }); }', [x, z, feet]); run(0.8)

    # jelzőoszlop a csarnokban: szín és darabszám, a címek a lámpák helyét követik
    pg.click('#ex-btn'); pg.click('[data-ex=setapalya]'); ev("G.draw(); G.select([el('Jelzo').id])"); io0 = ev("el('Jelzo').io"); shot('seta_1_csarnok')
    check(pg.locator('#side [data-p^=c]').count() == 4, 'négy lámpa színe állítható'); pg.select_option('#side [data-p=c1]', 'blue'); check(ev("el('Jelzo').io") == {'Kek': io0['Zold'], 'Piros': io0['Piros']}, 'színváltáskor a cím megmarad: ' + json.dumps(ev("el('Jelzo').io")))
    pg.fill('#side [data-p=n]', '5'); pg.keyboard.press('Enter'); io1 = ev("el('Jelzo').io"); check(len(io1) == 5 and pg.locator('#side [data-p^=c]').count() == 5 and io1['Kek'] == io0['Zold'], 'öt lámpa, az újak címet kaptak: ' + json.dumps(io1))
    pg.click('#play'); ev("(k) => { G.advance(0.05); for (const q of k) G.A.sim.manual.set(el('Jelzo').id + '.' + q, 1); G.advance(0.05); G.view.setCam({ pos: [-1, 2.8, 4.6], target: [-2.25, 2, 2.25] }); }", list(io1)); shot('seta_2_jelzo')
    lit = ev("(() => { const o = G.view.elems.get(el('Jelzo').id); return o.lamps.map((k) => o.nodes[k].material.emissiveIntensity > 0.5); })()"); check(lit == [True] * 5, 'mind az öt világít'); pg.click('#stop'); ev('G.view.home()')

    # séta: a gombbal, befogott egérrel
    pg.click('#walk'); pg.wait_for_function('W.on && !!document.pointerLockElement', timeout=8000); run(0.1); check(not pg.locator('#cat').is_visible() and 'walk' in pg.get_attribute('#hud', 'class') and ev('m.feet') == 0, 'Séta: panelek nélkül, a padlón')
    put(1, 7); face(1, 1.8, 0); y0 = ev('W.yaw'); pg.mouse.move(700, 400); pg.mouse.move(760, 400); check(ev('W.yaw') != y0, 'az egér a nézetet forgatja'); face(1, 1.8, 0); shot('seta_3_lepcso')
    pg.keyboard.down('w'); run(2.9); pg.keyboard.up('w'); check(ev('m.feet') == 2.5 and ev('m.on.name') == 'Hid_1', 'W: fel a lépcsőn a hídra: ' + json.dumps(ev('[m.x, m.z, m.feet]'))); face(-4, 1, 0); shot('seta_4_hidrol')
    pg.keyboard.press('c'); run(0.6); lo = ev('G.view.cam.position.y - m.feet'); pg.keyboard.press('c'); run(0.6); hi = ev('G.view.cam.position.y - m.feet'); pg.keyboard.down('Control'); run(0.4); c = ev('G.view.cam.position.y - m.feet'); pg.keyboard.up('Control'); check(lo < 1 and abs(hi - 1.78) < 0.01 and abs(c - hi) < 0.01, f'C: guggolás, újra C: felállás, Ctrl: nem ({lo:.2f}, {hi:.2f})')
    pg.keyboard.press('Space'); run(0.2); up = ev('m.feet'); run(1); check(up > 3 and ev('m.feet') == 2.5, 'Szóköz: ugrás'); pg.keyboard.down('q'); run(0.8); z = ev('G.view.cam.fov'); pg.keyboard.up('q'); run(0.8); check(z < 21 and ev('G.view.cam.fov') == 62, 'Q: ráközelítés')
    # beállítóablak kattintásra
    put(-1.5, 4.2); aim(-1.5, 1.2, 2.25); check('Start' in pg.inner_text('#hud'), 'célkereszt: ' + pg.inner_text('#hud').replace('\n', ' | ')); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(300); check(pg.locator('#pop').is_visible() and ev('W.on && !document.pointerLockElement'), 'álló gépnél kattintás: beállítóablak'); shot('seta_5_beallitas')
    pg.select_option('#pop [data-p=color]', 'blue'); check(ev("el('Start').p.color") == 'blue' and pg.locator('#pop').is_visible(), 'a szín azonnal változik'); pg.keyboard.press('Escape'); pg.wait_for_function('!!document.pointerLockElement', timeout=8000); check(ev('W.on') and pg.locator('#pop').count() == 0, 'Esc: vissza a sétához')
    # másolás, lerakás, törlés séta közben
    n = ev('G.A.scene.elems.length'); aim(-1.5, 1.2, 2.25); pg.keyboard.press('Control+c'); pg.keyboard.press('Control+v'); aim(-1.5, 0, 3.4); run(0.1); check(ev('!!G.A.place && !G.A.place.hit'), 'Ctrl+C, Ctrl+V: a kézben'); pg.mouse.down(); pg.mouse.up(); check(ev('G.A.scene.elems.length') == n + 1 and ev('G.A.scene.elems.at(-1).p.color') == 'blue', 'kattintás: lerakva')
    e = ev('(() => { const e = G.A.scene.elems.at(-1); return [e.x, e.z]; })()'); aim(e[0], 1.2, e[1]); pg.keyboard.press('Delete'); check(ev('G.A.scene.elems.length') == n, 'Delete: törölve')
    # elempaletta: E, választás, lerakás; kézben tartott elem áthelyezése, ütközés, forgatás, mégse
    pg.keyboard.press('e'); pg.wait_for_timeout(200); check(pg.locator('#pop.pal').is_visible() and pg.locator('#pop.pal .card').count() == ev('document.querySelectorAll("#cat .card").length') and ev('!document.pointerLockElement && W.on'), 'E: elempaletta'); shot('seta_5b_paletta')
    pg.click('#pop.pal [data-type=asztal]'); pg.wait_for_function('!!document.pointerLockElement', timeout=8000); put(6, 9); aim(6, 0, 6.5); check(ev('!!G.A.place && G.A.place.visible && !G.A.place.hit') and pg.locator('#pop').count() == 0, 'a kiválasztott elem a kézben'); pg.mouse.down(); pg.mouse.up(); check(ev('G.A.scene.elems.length') == n + 1, 'lerakva')
    last = lambda: ev('(() => { const e = G.A.scene.elems.at(-1); return [e.x, e.z, e.rot]; })()'); a = last(); aim(a[0], 0.9, a[1]); check('áthelyezés' in pg.inner_text('#hud'), 'súgó a célkeresztnél'); pg.mouse.down(); run(0.1); check(ev('!G.A.grab.on'), 'amíg nem mozdulsz, nem viszi'); aim(a[0] + 1, 0.9, a[1] + 0.2); shot('seta_5c_viszi'); pg.mouse.wheel(0, 100); pg.mouse.up(); c = last(); check(0.5 <= c[0] - a[0] <= 1.5 and c[2] != a[2] and ev('!G.A.grab.on') and pg.locator('#pop').count() == 0, f'nyomva tartva áthelyezve, görgővel forgatva: {a} → {c}')
    aim(c[0], 0.9, c[1]); pg.mouse.down(); aim(c[0] - 1, 0.9, c[1]); pg.mouse.down(button='right'); pg.mouse.up(button='right'); pg.mouse.up(); check(last() == c, 'jobb gomb: vissza a helyére'); pg.keyboard.press('Control+z'); check(last() == a, 'Ctrl+Z: az áthelyezés visszavonva')
    # robot: pontjai a megnézésre látszanak, húzhatók, állítható a beállítóablakban
    pg.keyboard.press('e'); pg.click('#pop.pal [data-type=scara]'); pg.wait_for_function('!!document.pointerLockElement', timeout=8000); aim(8.5, 0, 6.5); pg.mouse.down(); pg.mouse.up(); R = lambda: ev("G.A.scene.elems.find((e) => e.type === 'scara')"); r = R(); aim(r['x'], 1, r['z']); check(ev('!!G.view.marks'), 'a megnézett robot pontjai látszanak')
    P = lambda i: ev("(i) => { let m; G.view.marks.traverse((o) => { if (o.isSprite && o.userData.mark.n === i) m = o; }); const v = m.position.clone(); m.getWorldPosition(v); return v.toArray(); }", i); q = P(2); put(q[0], q[2] + 2.2); aim(*q); check('Lerakás' in pg.inner_text('#hud'), 'célkereszt a ponton: ' + pg.inner_text('#hud').replace('\n', ' | ')); shot('seta_5d_robotpont'); check(ev("(() => { const l = []; G.view.marks.traverse((o) => { if (o.userData.fat && o.visible) l.push(o.userData.fat); }); return l.length === 1 && l[0].endsWith('|2'); })()"), 'csak a célzott pont szára és talpa vastag')
    p0 = R()['p']['points'][1]; pg.mouse.down(); aim(q[0] - 0.5, q[1], q[2] - 0.2); shot('seta_5e_pont_huzas'); pg.keyboard.press('r'); pg.mouse.up(); p1 = R()['p']['points'][1]; check(p1['x'] < p0['x'] - 4 and p1['rot'] == 15, f'pont húzva és forgatva: {p0} → {p1}')
    q = P(2); aim(*q); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(200); f = pg.locator('#pop [data-point="2"] [data-k=h]'); check(f.count() == 1, 'kattintás a ponton: a robot beállításai'); f.fill('40'); f.press('Tab'); shot('seta_5f_robot_beallitas'); check(R()['p']['points'][1].get('h') == 40, 'magasság a beállítóablakban'); pg.keyboard.press('Escape'); pg.wait_for_function('!!document.pointerLockElement', timeout=8000)
    # futó gépnél is húzható; Shift+F5 leállít
    pg.keyboard.press('F5'); ev('G.advance(0.1)'); run(0.1); q = P(1); put(q[0], q[2] + 2.2); aim(*q); p0 = R()['p']['points'][0]; pg.mouse.down(); aim(q[0] - 0.4, q[1], q[2]); pg.mouse.up(); check(R()['p']['points'][0]['x'] != p0['x'] and ev('!!G.A.sim'), 'futó gépnél is húzható'); pg.keyboard.press('e'); check(pg.locator('#pop').count() == 0, 'futó gépnél nincs paletta'); pg.keyboard.press('Shift+F5'); check(ev('!G.A.sim && W.on'), 'Shift+F5: leállítás')
    ev("() => { G.A.scene.elems = G.A.scene.elems.slice(0, -2); G.A.sel = []; G.touched(); }"); run(0.1)
    # futó gép: gombnyomás, darab megfogása, utazás a szalagon
    pg.keyboard.press('F5'); ev("() => { G.A.playing = true; G.advance(0.1); for (const [n, k] of [['Szalag', 'Fut'], ['Adagolo', 'Adagol']]) G.A.sim.manual.set(el(n).id + '.' + k, 1); }"); put(-1.5, 4.2); aim(-1.5, 1.2, 2.25)
    val = lambda: ev("(() => { G.advance(0.05); return G.A.sim.value(el('Start').id + '.Jel'); })()"); pg.mouse.down(); v1 = val(); pg.mouse.up(); check([v1, val()] == [1, 0], 'gombnyomás a célkereszttel')
    ev("() => { for (let i = 0; i < 900 && !G.A.sim.parts.some((q) => q.pos.x > -0.3 && q.pos.x < 0.4); i++) G.advance(0.02); }"); q = ev("(() => { const q = G.A.sim.parts.find((q) => q.pos.x > -0.3); return [q.pos.x, q.pos.y, q.pos.z]; })()"); put(q[0], 2); aim(*q); shot('seta_6_darab'); pg.mouse.down(); run(0.04); g = ev('!!G.A.sim.grab'); face(q[0], 2.2, 0); run(0.1); ev('G.advance(0.6)'); y = ev('G.A.sim.grab && G.A.sim.grab.q.pos.y'); pg.mouse.up(); check(g and y > q[1] + 0.3 and not ev('!!G.A.sim.grab'), f'a darab megfogható és felemelhető ({q[1]:.2f} → {y})')
    put(-2, 0, 1); x0 = ev('m.x'); ev('for (let i = 0; i < 30; i++) { G.advance(1 / 30); W.step(1 / 30); }'); dx = ev('m.x') - x0; check(0.6 < dx < 1.2 and ev('m.feet') > 0.9, f'a futó szalag viszi a látogatót: {dx:.2f}, ' + str(ev('m.feet')))
    ev('G.freeze(false)'); pg.wait_for_timeout(400); pg.keyboard.press('Tab'); pg.wait_for_function('!W.on', timeout=8000); c1 = ev('G.view.getCam()'); yaw = lambda c: __import__('math').atan2(c['pos'][0] - c['target'][0], c['pos'][2] - c['target'][2]); near = lambda a, b, d: abs(a - b) < d
    check(pg.locator('#cat').is_visible() and ev('!document.pointerLockElement') and near(c1['pos'][0], ev('m.x'), 0.1) and near(c1['pos'][2], ev('m.z'), 0.1) and near(yaw(c1), ev('W.yaw'), 0.05), 'Tab: vissza az építéshez, a kamera ugyanott és ugyanarra néz: ' + json.dumps(c1))
    # oda-vissza váltva semmi nem ugrik el; új helyről indulva a látogató a kamera alá kerül
    tab = lambda on: (pg.wait_for_timeout(1400), pg.keyboard.press('Tab'), pg.wait_for_function('W.on' if on else '!W.on', timeout=8000)); w0 = ev('[m.x, m.z, W.yaw, W.pitch]'); tab(True); w1 = ev('[m.x, m.z, W.yaw, W.pitch]'); check(max(abs(a - b) for a, b in zip(w0, w1)) < 0.01, 'újra Tab: a séta ugyanonnan folytatódik'); tab(False)
    ev('G.view.setCam({ pos: [7, 6, 9], target: [1, 0.8, 0] })'); tab(True); q = ev('[m.x, m.z, W.yaw]'); check(near(q[0], 7, 0.4) and near(q[1], 9, 0.4) and near(q[2], __import__('math').atan2(6, 9), 0.06), 'a séta a kamera alól, ugyanarra nézve indul: ' + json.dumps(q)); tab(False); c2 = ev('G.view.getCam()'); check(c2 == {'pos': [7, 6, 9], 'target': [1, 0.8, 0]}, 'járás nélkül visszalépve a kamera pontosan a helyén: ' + json.dumps(c2))
    # W A S D a szabad kameránál is mozgat, a magasság marad
    ev('G.freeze(true)'); pg.keyboard.down('w'); ev('for (let i = 0; i < 20; i++) G.draw(1 / 30)'); pg.keyboard.up('w'); c3 = ev('G.view.getCam()'); pg.keyboard.down('d'); ev('for (let i = 0; i < 20; i++) G.draw(1 / 30)'); pg.keyboard.up('d'); c4 = ev('G.view.getCam()'); ev('G.draw(0.1)')
    check(c3['pos'][1] == 6 and c3['pos'][0] < 6 and c3['pos'][2] < 8 and near(yaw(c3), yaw(c2), 0.01) and c4['pos'][0] > c3['pos'][0] + 1 and c4['pos'][2] < c3['pos'][2] - 0.5 and ev('G.view.getCam()') == c4, 'W, D: a szabad kamera előre és jobbra megy: ' + json.dumps([c3['pos'], c4['pos']])); ev('G.freeze(false)'); pg.click('#stop'); shot('seta_7_vissza')

    # gyakorlófal: jelzőoszlop bekötve
    ev("""() => { G.setWorld('fal'); const F = window.F = G.fal, M = F.model, d = M.createDoc('Jelző'); const add = (t, n, x, y, p) => { const i = M.createItem(d, t, x, y, 0, p); i.name = n; d.items.push(i); return i; };
      const g = add('tap', 'G1', -400, 900), h = add('jelzo', 'H1', 100, 900, { n: 5 }), k = add('jelzo', 'H2', 350, 900, { n: 2, c1: 'white', c2: 'blue' }); add('jelzo', 'H3', 520, 900, { n: 1, c1: 'red' }); g.sw.be = true;
      for (const [a, b] of [['L1', 'X1'], ['L2', 'X3'], ['L3', 'X4'], ['M1', 'X0']]) M.connect(d, [g.id, a], [h.id, b]); M.tidy(d); d.cam = [0.1, 1.75, 1.35, 0, 0]; F.load(JSON.parse(JSON.stringify(d))); }"""); pg.wait_for_timeout(900)
    check(ev("(() => { const h = F.doc.items.find((i) => i.name === 'H1'); return Object.entries(F.sim.st.get(h.id).el).filter(([, v]) => v).map(([k]) => k).join(); })()") == 'X1,X3,X4', 'a bekötött lámpák világítanak'); pg.screenshot(path=f'{out}/seta_8_fal.png')
    ev("() => { F.sel = { k: 'elem', id: F.doc.items.find((i) => i.name === 'H2').id }; F.render(); }"); check(pg.locator('#side [data-p^=c]').count() == 2, 'csak a meglévő lámpák színe látszik'); pg.fill('#side [data-p=n]', '3'); pg.keyboard.press('Enter'); check(pg.locator('#side [data-p^=c]').count() == 3, 'három lámpa'); pg.screenshot(path=f'{out}/seta_9_fal_tul.png')
    ev("() => { Object.assign(F.me, { x: 1.9, y: 1.62, z: 1.9, yaw: -0.5, pitch: 0 }); }"); pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/seta_10_paletta.png'); b.close()
print('HIBÁK:', errors) if errors else print('Séta és jelzőoszlop: rendben')
sys.exit(1 if errors else 0)
