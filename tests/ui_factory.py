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
    check(pg.locator('#cat .card').count() == 15 and pg.locator('#m-plc.on').count() == 1, 'katalógus és PLC-mód')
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
    c = pg.locator('#cat .card[data-type=gomb]').bounding_box()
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
    # 7. folyamatos futás: a valós idejű hurok is halad
    pg.click('#play'); pg.wait_for_timeout(1500); check(ev('TaltosGyar.A.sim.ms') > 200, 'valós idejű futás'); b.close()
print('HIBÁK:', errors) if errors else print('Táltos Gyár felület: rendben')
sys.exit(1 if errors else 0)
