# Táltos Gyár felületteszt: példa futtatása PLC-vel, építés egérrel, visszavonás, kézi vezérlés, kényszer, mentés, PLC-projekt.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_factory.py [kimeneti_mappa]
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
    cx = b.new_context(viewport={'width': 1500, 'height': 900}, accept_downloads=True)
    pg = cx.new_page()
    pg.add_init_script('delete window.showOpenFilePicker; delete window.showSaveFilePicker;')   # letöltés / fájlválasztó ág
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto(url); pg.wait_for_function('window.TaltosGyar', timeout=60000)
    ev = pg.evaluate
    ev('TaltosGyar.freeze(true)')
    def adv(s): ev('(s) => { const G = TaltosGyar; G.advance(s); G.refreshLive(); G.draw(); }', s)
    def at(name, dy=0, dx=0, dz=0):   # az elem képernyőpontja
        return ev('''([n, dy, dx, dz]) => { const G = TaltosGyar, e = G.A.scene.elems.find((x) => x.name === n), v = G.view.cam.position.clone(); v.set(e.x + dx, dy, e.z + dz).project(G.view.cam);
          const r = document.querySelector('#stage canvas').getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }''', [name, dy, dx, dz])
    def el(name): return ev('(n) => TaltosGyar.A.scene.elems.find((x) => x.name === n) || null', name)
    def io(tag): return pg.locator(f'#io tr[data-io="{tag}"]')

    # 1. példa PLC-vel: a Start gombot a 3D-képen nyomjuk meg
    check(pg.locator('#cat .card').count() == 27 and pg.locator('#m-plc.on').count() == 1, 'katalógus és PLC-mód')
    pg.click('#play'); adv(0.1)
    x, y = at('Start', 1.15, 0, 0.2); pg.mouse.move(x, y); pg.mouse.down(); adv(0.1); pg.mouse.up(); adv(25)
    n = ev('''() => { const A = TaltosGyar.A, k = (n) => A.sim.byId.get(A.scene.elems.find((e) => e.name === n).id).kinds; return [A.plc.state, k('Lada_magas'), k('Lada_alacsony'), A.sim.spawned]; }''')
    check(n[0] == 'RUN' and n[3] > 4 and not n[1].get('kicsi') and not n[2].get('magas'), 'a 3D-s Start gomb indítja a sort, a program válogat: ' + json.dumps(n))
    check(io('Szalag_Fut').locator('td').nth(4).inner_text() == 'Szalag', 'a PLC-változó neve látszik')
    pg.screenshot(path=f'{out}/gyar_1_futas.png')
    # kényszer: beragadt érzékelő
    io('Stop_Jel').locator('select').select_option('0'); adv(0.2)
    check(ev("() => { const A = TaltosGyar.A; return A.sim.value(A.scene.elems.find((e) => e.name === 'Szalag').id + '.Fut'); }") == 0, 'Stop kényszerítve: a szalag megáll')
    pg.click('#stop'); check(ev('TaltosGyar.A.sim') is None, 'leállítás')

    # 2. építés üres jelenetben
    pg.click('#top button:text-is("Új")'); ev('TaltosGyar.draw()')
    check(ev('TaltosGyar.A.scene.elems.length') == 0, 'új jelenet')
    check('null' not in pg.inner_text('#app'), 'nincs „null” a felületen')
    sb = pg.locator('#stage canvas').bounding_box(); mx, my = sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2
    pg.click('#cat .card[data-type=szalag]'); pg.mouse.move(mx, my + 40); ev('TaltosGyar.draw()'); pg.keyboard.press('r'); pg.mouse.click(mx, my + 40); ev('TaltosGyar.draw()')
    s = el('Szalag_1'); check(s and s['rot'] == 3 and s['io'] == {'Fut': '%Q0.0'}, 'szalag lerakva, elforgatva, szabad címmel: ' + json.dumps(s))
    pg.locator('#cat .card[data-type=gomb]').scroll_into_view_if_needed(); c = pg.locator('#cat .card[data-type=gomb]').bounding_box()
    pg.mouse.move(c['x'] + 20, c['y'] + 20); pg.mouse.down(); pg.mouse.move(mx - 100, my, steps=4); pg.mouse.move(mx - 220, my + 60, steps=3); pg.mouse.up(); ev('TaltosGyar.draw()')
    g = el('Gomb_1'); check(g and g['io'] == {'Jel': '%I0.0'}, 'gomb behúzva a katalógusból')
    check(ev('TaltosGyar.A.place') is None, 'a behúzás után nem marad elem a kurzoron')
    x, y = at('Gomb_1', 1.1); pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x - 60, y + 30, steps=5); pg.mouse.up(); g2 = el('Gomb_1')
    check((g2['x'], g2['z']) != (g['x'], g['z']) and (g2['x'] * 4) % 1 == 0, f"mozgatás egérrel: {g['x']},{g['z']} → {g2['x']},{g2['z']}")
    pg.keyboard.press('Control+z'); g3 = el('Gomb_1'); check(g3['x'] == g['x'], 'visszavonás'); pg.keyboard.press('Control+y'); check(el('Gomb_1')['x'] == g2['x'], 'újra')
    ev("TaltosGyar.select([TaltosGyar.A.scene.elems[0].id])")
    pg.fill('#side input[data-p=len]', '6'); pg.press('#side input[data-p=len]', 'Tab'); check(el('Szalag_1')['p']['len'] == 6, 'hossz a tulajdonságokban')
    pg.fill('#side input[data-p=len]', '99'); pg.press('#side input[data-p=len]', 'Tab'); check(el('Szalag_1')['p']['len'] == 12 and pg.input_value('#side input[data-p=len]') == '12', 'a tartományon kívüli érték levágva')
    pg.keyboard.press('Escape'); pg.mouse.click(mx, sb['y'] + 30); ev("TaltosGyar.select([TaltosGyar.A.scene.elems[1].id])")
    pg.keyboard.press('Control+d'); check(el('Gomb_2') and el('Gomb_2')['io']['Jel'] == '%I0.1', 'kettőzés új névvel és címmel')
    a = io('Gomb_2_Jel').locator('input'); a.fill('%I0.0'); a.press('Tab'); check('foglalt' in io('Gomb_2_Jel').inner_text(), 'címütközés jelezve')
    a = io('Gomb_2_Jel').locator('input'); a.fill('%QW2'); a.press('Tab'); check('Hibás cím' in io('Gomb_2_Jel').inner_text(), 'hibás cím jelezve')
    pg.keyboard.press('Escape'); ev("TaltosGyar.select([TaltosGyar.A.scene.elems[2].id])"); pg.keyboard.press('Delete'); check(el('Gomb_2') is None, 'törlés')
    ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_2_epites.png')

    # 2/b ütközés: a gomb nem húzható a szalagba, elengedéskor az utolsó szabad helyen marad; lerakni sem lehet rá
    def over(): return ev('() => { const G = TaltosGyar, E = G.A.scene.elems; return G.overlaps(E[0], E[1]); }')
    ev("() => { const G = TaltosGyar, E = G.A.scene.elems; Object.assign(E[0], { x: 0, z: 0, rot: 0 }); E[0].p.len = 4; Object.assign(E[1], { x: 0, z: 2.5, rot: 0 }); G.touched(); G.view.fit(); G.draw(); }")
    x, y = at('Gomb_1', 1.1); x2, y2 = at('Szalag_1', 1.1); pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x, (y + y2) / 2, steps=6); pg.mouse.move(x2, y2, steps=8); check(over(), 'húzás közben a szalag fölé ér'); ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_3_utkozes.png'); pg.mouse.up()
    q = el('Gomb_1'); check(not over() and q['z'] < 2.5 and 'egymásba lógna' in pg.inner_text('#toasts'), f"elengedéskor visszaugrik a szabad helyre: z = {q['z']}")
    for i in range(12): pg.keyboard.press('ArrowUp')
    q = el('Gomb_1'); check(not over() and q['z'] == 0.75, f"a nyilakkal is megáll a szalag mellett: z = {q['z']}")
    n0 = ev('TaltosGyar.A.scene.elems.length'); pg.keyboard.press('Escape'); pg.click('#cat .card[data-type=oszlop]'); x, y = at('Szalag_1', 0); pg.mouse.move(x, y); pg.mouse.click(x, y); check(ev('TaltosGyar.A.scene.elems.length') == n0 and 'nem fér el' in pg.inner_text('#toasts'), 'lerakás a szalagra: elutasítva'); pg.keyboard.press('Escape')
    ev("TaltosGyar.select([TaltosGyar.A.scene.elems[0].id])"); pg.keyboard.press('Control+d'); check(ev('() => { const G = TaltosGyar, E = G.A.scene.elems; return E.every((a) => E.every((b) => a === b || !G.overlaps(a, b))); }'), 'a kettőzött szalag szabad helyre kerül'); pg.keyboard.press('Delete')
    ev("() => { const G = TaltosGyar; G.A.scene.elems[0].p.len = 12; G.touched(); }")

    # 3. kézi vezérlés: a kimenetet az I/O-tábla kapcsolja
    pg.click('#play'); adv(0.1); io('Szalag_1_Fut').locator('button.val').click(); adv(1)
    check(ev('() => { const s = TaltosGyar.A.sim; return s.insts[0].move; }') > 0.7 and io('Szalag_1_Fut').locator('.v1').count() == 1, 'kézi vezérlés')
    check(pg.locator('#cat .card').first.is_disabled(), 'futás közben nem építhető'); pg.click('#stop')

    # 4. mentés és visszatöltés
    with pg.expect_download() as d: pg.click('#save')
    f = f'{out}/proba.tgyar'; d.value.save_as(f); j = json.load(open(f)); check(j['format'] == 'taltos-gyar' and len(j['elems']) == 2, '.tgyar mentés')
    # 5. PLC-projekt a Studióhoz, majd visszanyitás
    pg.click('#side [data-tab=plc]')
    with pg.expect_download() as d: pg.click('#plc-export')
    t = f'{out}/proba.taltos'; d.value.save_as(t); j = json.load(open(t)); tags = j['devices'][0]['tags']
    check([(q['name'], q['addr']) for q in tags] == [('Szalag_1_Fut', '%Q0.0'), ('Gomb_1_Jel', '%I0.0')], 'PLC-változók a mentett projektben')
    j['devices'][0]['blocks'][0]['networks'][0]['root']['items'] = [{'t': 'C', 'k': 'NO', 'op': '"Gomb_1_Jel"', 'id': 'q1'}, {'t': 'O', 'k': '=', 'op': '"Szalag_1_Fut"', 'id': 'q2'}]
    json.dump(j, open(t, 'w'))
    pg.click('#side [data-tab=plc]')
    with pg.expect_file_chooser() as fc: pg.click('#plc-open')
    fc.value.set_files(t); pg.wait_for_selector('#m-plc.on')
    check(ev('TaltosGyar.A.plc.errors') == [], 'a projekt fordul')
    pg.click('#play'); adv(0.1); ev("() => { const A = TaltosGyar.A; A.sim.press(A.scene.elems[1].id, true); }"); adv(1); m = ev('TaltosGyar.A.sim.insts[0].move'); check(m > 0.7, 'a megnyitott program vezérli a szalagot'); pg.click('#stop')
    with pg.expect_file_chooser() as fc: pg.click('#top button:text-is("Megnyitás")'); pg.wait_for_timeout(100); pg.locator('.modal button').first.click() if pg.locator('.modal').count() else None
    fc.value.set_files(f); pg.wait_for_function("TaltosGyar.A.scene.name === 'Új jelenet' && !TaltosGyar.A.plc"); check(el('Szalag_1')['p']['len'] == 12, '.tgyar megnyitás')
    # 6. az automatikus mentés újratöltés után visszajön
    pg.wait_for_timeout(600); pg.reload(); pg.wait_for_function('window.TaltosGyar', timeout=60000); check(ev('TaltosGyar.A.scene.elems.length') == 2, 'automatikus mentés')
    # 6/b saját darabok az adagolóban, majd futás közben a megadott darab jelenik meg
    ev("() => { const G = TaltosGyar; G.freeze(true); G.A.dirty = false; }"); pg.click('#top button:text-is("Új")'); pg.click('#cat .card[data-type=adagolo]'); pg.mouse.move(mx, my); pg.mouse.click(mx, my); check(pg.locator('.part').count() == 3, 'három alapdarab')
    pg.locator('.part').nth(2).locator('.del').click(); pg.locator('.part').nth(1).locator('.del').click(); check(pg.locator('.part').count() == 1 and pg.locator('.part .del').is_disabled(), 'az utolsó darab nem törölhető')
    pg.click('#part-add'); q = pg.locator('.part').nth(1); f1 = q.locator('[data-k=name]'); f1.fill('Kis hordó'); f1.press('Tab')
    pg.locator('.part').nth(1).locator('[data-k=shape]').select_option('henger'); pg.locator('.part').nth(1).locator('[data-k=metal]').select_option('1')
    for k, v in (('w', '6'), ('h', '99'), ('share', '3')): f1 = pg.locator('.part').nth(1).locator(f'[data-k={k}]'); f1.fill(v); f1.press('Tab')
    pg.locator('.part').nth(1).locator('[data-k=color]').evaluate("(e) => { e.value = '#c0a020'; e.dispatchEvent(new Event('change')); }")
    d = el('Adagolo_1')['p']['items']; check(d[1] == {'id': 'd1', 'name': 'Kis hordó', 'shape': 'henger', 'w': 6, 'h': 15, 'd': 6, 'color': '#c0a020', 'metal': True, 'share': 3}, 'saját darab: ' + json.dumps(d[1], ensure_ascii=False))
    f1 = pg.locator('.part').nth(1).locator('[data-k=name]'); f1.fill(d[0]['name']); f1.press('Tab'); check(el('Adagolo_1')['p']['items'][1]['name'] == 'Kis hordó', 'azonos név elutasítva')
    pg.select_option('#part-base', 'fem'); check(pg.locator('.part').count() == 3, 'alapdarab hozzáadása'); ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_4_darabok.png'); pg.keyboard.press('Escape')
    ev("() => { const G = TaltosGyar; G.A.scene.elems[0].p.mode = 'auto'; G.A.scene.elems[0].p.order = 'sor'; G.A.scene.elems[0].p.ival = 0.5; G.touched(); }"); pg.click('#play'); adv(2.5); check(ev('TaltosGyar.A.sim.parts.map((q) => q.spec.name).slice(0, 2)') == [d[0]['name'], 'Kis hordó'], 'a saját darab kijön az adagolóból'); pg.click('#stop')
    # 6/b2 döntött pálya és színérzékelő: a kimenetek beállítása a tulajdonságlapon, élő látott szín
    sc = {'format': 'taltos-gyar', 'version': 1, 'name': 'Lejtős', 'mode': 'kezi', 'elems': [dict(id=i, type=t, name=i, x=x, z=z, rot=r, p=p, io={}) for i, t, x, z, r, p in [
        ('Ad', 'adagolo', -3.5, 0, 0, {'mode': 'auto', 'order': 'sor', 'ival': 2}), ('Be', 'szalag', -3, 0, 0, {'len': 2}), ('Fel', 'lejto', 0, 0, 0, {'len': 4, 'rise': 22, 'rail': 'ket'}), ('Teto', 'gorgos', 3, 0, 0, {'len': 2, 'h': 38, 'legs': 'bak'}),
        ('Le', 'lejto', 6, 0, 0, {'kind': 'gorgos', 'h': 38, 'rise': -12, 'legs': 'bak'}), ('Szin_A', 'szin', 3, 0.75, 1, {'h': 38}), ('Szin_B', 'szin', -2.25, 0.75, 0, {'view': 'felul', 'top': 24})]]}
    ev("(s) => { const G = TaltosGyar; G.A.dirty = false; G.loadScene(s); G.view.setCam({ pos: [2.5, 6, 12], target: [1, 1, 0] }); G.select(['Fel']); G.draw(); }", sc)
    check('19°' in pg.inner_text('#el-info') and '38 voxel' in pg.inner_text('#el-info'), 'döntött pálya: dőlésszög és a csatlakozó szint')
    f1 = pg.locator('#side input[data-p=rise]'); f1.fill('70'); f1.press('Tab'); check(el('Fel')['p']['rise'] == 22, 'túl meredek pálya nem állítható be')
    pg.screenshot(path=f'{out}/gyar_8_lejto.png')
    ev("TaltosGyar.select(['Szin_A'])"); check(pg.locator('.part[data-color]').count() == 3 and pg.locator('.part[data-color="1"] [data-k=name]').input_value() == 'Kék', 'színérzékelő: három kimenet')
    pg.click('#color-add'); pg.locator('.part[data-color="4"] [data-k=color]').evaluate("(e) => { e.value = '#d0342c'; e.dispatchEvent(new Event('change')); }")
    d = el('Szin_A'); check(d['p']['colors'][3] == {'n': 4, 'name': 'Piros', 'color': '#d0342c', 'tol': 12} and d['io'].get('Szin4', '').startswith('%I'), 'új kimenet színnel, névvel, szabad címmel: ' + json.dumps(d['io']))
    pg.locator('.part[data-color="2"] .del').click(); d2 = el('Szin_A'); check('Szin2' not in d2['io'] and d2['io']['Szin4'] == d['io']['Szin4'], 'kimenet törlése a többi címét nem mozdítja')
    pg.locator('.part[data-color="4"] [data-k=from]').select_option('#e5761c'); check(el('Szin_A')['p']['colors'][2]['name'] == 'Narancs', 'szín átvétele az adagoló darabjáról')
    pg.click('#play'); ev("() => { const A = TaltosGyar.A; for (const n of ['Be', 'Fel', 'Teto', 'Le']) A.sim.manual.set(n + '.Fut', 1); }"); got = set()
    for i in range(110):
        adv(0.1); v = ev("() => { const s = TaltosGyar.A.sim; return ['Szin1', 'Szin3', 'Szin4'].filter((k) => s.input('Szin_A.' + k)).join(); }")
        if v and v not in got: got.add(v); txt = pg.inner_text('.part[data-color="1"]'); pg.screenshot(path=f'{out}/gyar_9_szin_{len(got)}.png')
    check(got == {'Szin1', 'Szin3', 'Szin4'} and 'eltérése' in txt, 'a lejtőn feljutó darabok színét külön kimenet jelzi: ' + str(got)); pg.click('#stop')
    # 6/c a kétszintes példa: emelő, ív, fordítóasztal
    ev("TaltosGyar.A.dirty = false"); pg.click('#ex-btn'); pg.click('[data-ex=ketszint]'); ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_5_ketszint.png'); pg.click('#play'); adv(0.2); ev("() => { const A = TaltosGyar.A, s = A.scene.elems.find((e) => e.name === 'Start'); A.sim.press(s.id, true); }"); adv(0.1); ev("() => { const A = TaltosGyar.A, s = A.scene.elems.find((e) => e.name === 'Start'); A.sim.press(s.id, false); }")
    seen = {'emel': 0, 'fordul': 0}
    ev("() => { const v = TaltosGyar.view; v.setCam({ pos: [4.5, 5.5, 7.5], target: [0.6, 1.4, 1] }); }")
    for i in range(400):      # a darabok sorrendje véletlen: néha sokáig nem jön olyan, amelyik elfordul
        adv(0.5); w = ev("() => { const G = TaltosGyar, k = (n) => G.view.elems.get(G.A.scene.elems.find((e) => e.name === n).id).carrier; return [k('Emelo').position.y, Math.abs(k('Asztal').rotation.y)]; }")
        if w[0] > 1.4 and not seen['emel']: seen['emel'] = 1; pg.screenshot(path=f'{out}/gyar_6_emelo.png')
        if w[1] > 0.5 and not seen['fordul']: seen['fordul'] = 1; pg.screenshot(path=f'{out}/gyar_7_fordito.png')
        if all(seen.values()): break
    check(all(seen.values()), 'a kocsi emelkedik, az asztal fordul a képen: ' + json.dumps(seen)); pg.click('#stop'); w = ev("() => { const G = TaltosGyar; return [...G.view.elems.values()].filter((o) => o.carrier).map((o) => [o.carrier.position.y, o.carrier.rotation.y]); }"); check(w == [[0, 0], [0, 0]], 'leállítás után alaphelyzet: ' + json.dumps(w))
    # 6/d SCARA robot: pontok a tulajdonságlapon, betanítás a képre kattintva (állva a talált helyre, futás közben a darab közepére), a kar mozog
    ev("TaltosGyar.A.dirty = false"); pg.click('#ex-btn'); pg.click('[data-ex=doboz]'); ev("() => { const G = TaltosGyar, e = G.A.scene.elems.find((q) => q.name === 'Robot'); G.view.setCam({ pos: [e.x + 3.5, 5, e.z + 4.5], target: [e.x + 0.3, 1.2, e.z] }); G.select([e.id]); G.draw(); }")
    pts = lambda: el('Robot')['p']['points']
    check(pg.locator('.part[data-point]').count() == 4 and ev('!!TaltosGyar.view.marks'), 'a robot négy pontja a lapon és a képen')
    pg.click('#point-add'); r = el('Robot'); check(len(r['p']['points']) == 5 and r['io'].get('P5', '').startswith('%Q') and r['io'].get('Ott5', '').startswith('%I'), 'új pont szabad címekkel: ' + json.dumps(r['io']))
    f1 = pg.locator('.part[data-point="5"] [data-k=x]'); f1.fill('70'); f1.press('Tab'); check('túl messze' in pg.inner_text('.part[data-point="5"]'), 'elérhetetlen pont jelzése')
    pg.click('[data-teach="5"]'); x, y = at('Szerelőasztal', 1.0); pg.mouse.click(x, y); ev('TaltosGyar.draw()'); q = pts()[4]; check(abs(q['x'] - 28) <= 2.5 and abs(q['z']) <= 2.5 and 'Nem érhető' not in pg.inner_text('.part[data-point="5"]'), 'betanítás a képre kattintva: ' + json.dumps(q))
    pg.click('[data-teach="5"]'); pg.keyboard.press('Escape'); check(ev('TaltosGyar.A.teach') is None, 'Esc: a betanítás elvetve')
    # pont húzása a képen: síkban, a magassága marad; Ctrl+Z egy lépésben visszavonja, Esc húzás közben elveti
    mk = lambda n: ev("(n) => { const G = TaltosGyar; G.draw(); let m; G.view.marks.traverse((o) => { if (o.isSprite && o.userData.mark.n === n) m = o; }); const v = G.view.cam.position.clone(); m.getWorldPosition(v); v.project(G.view.cam); const r = document.querySelector('#stage canvas').getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }", n)
    hf = pg.locator('.part[data-point="5"] [data-k=h]'); check(hf.input_value() == '16', 'a pont magassága alapból a munkamagasság'); hf.fill('30'); hf.press('Tab'); check(pts()[4].get('h') == 30, 'saját magasság'); ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_9_magassag.png')
    q0 = pts()[4]; x, y = mk(5); pg.mouse.move(x, y); check(pg.get_attribute('#stage', 'class') == 'hand', 'a pont megfogható'); pg.mouse.down(); pg.mouse.move(x + 30, y + 12, steps=4); ev('TaltosGyar.draw()'); pose = ev("(() => { const G = TaltosGyar, e = G.A.scene.elems.find((n) => n.name === 'Robot'); return !!G.view.elems.get(e.id).pose; })()"); v = pg.input_value('.part[data-point="5"] [data-k=x]'); pg.screenshot(path=f'{out}/gyar_9_pont_huzas.png'); pg.mouse.up(); q1 = pts()[4]
    check(pose and (q1['x'], q1['z']) != (q0['x'], q0['z']) and q1['h'] == 30 and float(v) == q1['x'], f'húzás síkban, a kar követi: {q0} → {q1}'); x, y = mk(5); pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x - 40, y, steps=3); pg.keyboard.press('r'); r1 = pts()[4]; pg.keyboard.press('Escape'); pg.mouse.up(); check(r1['rot'] == 15 and pts()[4] == q1, 'R: forgatás, Esc: vissza')
    pg.keyboard.press('Control+z'); check(pts()[4] == q0, 'Ctrl+Z: egy lépés'); pg.keyboard.press('Control+y')
    pg.locator('.part[data-point="5"] .del').click(); r = el('Robot'); check(len(r['p']['points']) == 4 and 'P5' not in r['io'] and 'Ott5' not in r['io'], 'pont törlése a címeivel')
    pg.click('#play'); adv(0.2); ev("(d) => { const A = TaltosGyar.A; A.sim.press(A.scene.elems.find((e) => e.name === 'Start').id, d); }", True); adv(0.1); ev("(d) => { const A = TaltosGyar.A; A.sim.press(A.scene.elems.find((e) => e.name === 'Start').id, d); }", False)
    rob = "TaltosGyar.A.sim.insts.find((i) => i.e.type === 'scara')"; ang = set()
    for i in range(60):
        adv(0.25); ang.add(round(ev("() => { const o = TaltosGyar.view.elems.get(TaltosGyar.A.scene.elems.find((e) => e.name === 'Robot').id); return o.arm[0].rotation.y; }"), 1))
        if ev(f'{rob}.held && {rob}.j[3] === 0 && {rob}.w > 0 && {rob}.held.spec.shape') == 'fedel': pg.screenshot(path=f'{out}/gyar_10_robot.png'); break
    adv(4); check(len(ang) > 4 and ev('TaltosGyar.A.sim.joined') >= 1, 'a kar a képen is mozog, a doboz összeáll')
    part = "TaltosGyar.A.sim.parts.find((q) => q.spec.shape === 'fedel' && q.pos.y < 1.3 && Math.hypot(q.body.linvel().x, q.body.linvel().z) < 0.01)"
    for i in range(40):
        if ev(f'!!{part}'): break
        adv(0.25)
    c = ev(f"() => {{ const G = TaltosGyar, q = {part}, e = G.A.scene.elems.find((n) => n.name === 'Robot'), v = G.view.cam.position.clone(); G.draw(); v.set(q.pos.x, q.pos.y + 0.12, q.pos.z).project(G.view.cam); const r = document.querySelector('#stage canvas').getBoundingClientRect(), L = G.A.sim.toLocal(e, q.pos); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, L.x * 16, L.z * 16]; }}")
    pg.click('[data-teach="2"]'); pg.mouse.click(c[0], c[1]); q = pts()[1]; check(abs(q['x'] - c[2]) <= 0.5 and abs(q['z'] - c[3]) <= 0.5, f'futás közben a darab közepére tanít: {q} / {c[2:]}')
    j0 = ev('TaltosGyar.A.sim.joined'); adv(12); check(ev('TaltosGyar.A.sim.joined') > j0 and pg.inner_text('#robot-err') == '', 'a betanított ponttal tovább dolgozik'); pg.click('#stop')
    ev("TaltosGyar.A.dirty = false"); pg.click('#ex-btn'); pg.click('[data-ex=dobozolo]'); ev('TaltosGyar.draw()'); pg.screenshot(path=f'{out}/gyar_11_dobozolo.png')
    ev("TaltosGyar.freeze(false)")
    # hang: a Jelenet lapon kapcsolható, és megjegyzi
    ev("TaltosGyar.select([])"); q = pg.locator('#sc-sound'); check(q.count() == 1 and q.is_checked() and ev('TaltosGyar.snd.ready'), 'hang bekapcsolva'); q.click(); check(ev("!TaltosGyar.snd.on && localStorage.getItem('taltosgyar.hang.v1')") == '0', 'hang ki, megjegyezve'); q.click()
    # 7. folyamatos futás: a valós idejű hurok is halad
    pg.click('#play'); pg.wait_for_timeout(1500); check(ev('TaltosGyar.A.sim.ms') > 200, 'valós idejű futás'); b.close()
print('HIBÁK:', errors) if errors else print('Táltos Gyár felület: rendben')
sys.exit(1 if errors else 0)
