# HMI-tervező 0.5.7: elemkatalógus a jobb oldali panelen (behúzás), Ctrl+C/V, többes kijelölés, kijelző igazítása,
# kinézetek, nyomógomb visszajelző változója, villogó jelzőlámpa, telefonos automatikus átrendezés.
# Futtatás: python3 tests/ui_hmi2.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    objs = lambda: S('return S.project.hmi.screens[0].objects.map((o) => Object.assign({}, o))')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject();
      p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0' }, { name: 'Fut', type: 'Bool', addr: '%M10.1' }, { name: 'Szint', type: 'Int', addr: '%MW20' }];
      p.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"Start"' }, { t: 'O', k: '=', op: '%Q0.0' }])];
      window.TaltosStudio.loadProject(p, 'h.taltos'); }''')
    pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Új eszköz hozzáadása")'); pg.wait_for_timeout(300)
    pg.click('.cat-it[data-cat="webhmi"]'); pg.wait_for_timeout(200)
    pg.click('.modal .btn.pri:has-text("Hozzáadás")'); pg.wait_for_timeout(400)
    pg.locator('#tree .ti:has-text("Főképernyő")').click(); pg.wait_for_timeout(300)
    ok(pg.locator('.cards-tabs button.on').inner_text() == 'HMI-elemek' and pg.locator('[data-hmitype="button"]').count() == 1, 'jobb oldalt HMI-elemek a PLC-utasítások helyén')
    ok(pg.locator('.hmi-tb [data-add]').count() == 0, 'a szerkesztő eszköztárán nincs már gombsor')
    # behúzás
    cv = pg.locator('.hmi-canvas').bounding_box()
    pg.locator('[data-hmitype="button"]').drag_to(pg.locator('.hmi-canvas'), target_position={'x': 300, 'y': 200}); pg.wait_for_timeout(300)
    o = objs()
    ok(len(o) == 1 and o[0]['type'] == 'button' and abs(o[0]['x'] + o[0]['w'] / 2 - 300) <= 8 and abs(o[0]['y'] + o[0]['h'] / 2 - 200) <= 8, 'behúzott nyomógomb az ejtés helyén: %s' % ({k: o[0][k] for k in ('x', 'y')} if o else None))
    pg.locator('[data-hmitype="value"]').drag_to(pg.locator('.hmi-canvas'), target_position={'x': 120, 'y': 60}); pg.wait_for_timeout(300)
    pg.locator('[data-hmitype="lamp"]').drag_to(pg.locator('.hmi-canvas'), target_position={'x': 600, 'y': 60}); pg.wait_for_timeout(300)
    ok(len(objs()) == 3, 'három elem')
    # PLC-szerkesztőben újra az utasítások
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(250)
    ok(pg.locator('.cards-tabs button.on').inner_text() == 'Utasítások', 'a PLC-szerkesztőben újra az utasítások')
    pg.locator('#tree .ti:has-text("Főképernyő")').click(); pg.wait_for_timeout(300)
    # kijelző: igazítás
    pg.locator('.hmi-canvas .hmi-value').click(); pg.wait_for_timeout(200)
    pg.fill('#hmi-tag', '"Szint"'); pg.press('#hmi-tag', 'Tab'); pg.wait_for_timeout(200)
    pg.click('#hmi-align [data-align="center"]'); pg.wait_for_timeout(200)
    ok(S('return S.project.hmi.screens[0].objects.find((o) => o.type === "value").align') == 'center', 'kijelző igazítása: középre')
    ok(pg.locator('.hmi-canvas .hmi-value .hmi-val').evaluate('(e) => getComputedStyle(e).textAlign') == 'center', 'a rajzon is középen')
    # nyomógomb: parancs + visszajelzés
    pg.locator('.hmi-canvas .hmi-button').click(); pg.wait_for_timeout(200)
    pg.fill('#hmi-tag', '"Start"'); pg.press('#hmi-tag', 'Tab'); pg.wait_for_timeout(200)
    pg.fill('#hmi-fb', '"Fut"'); pg.press('#hmi-fb', 'Tab'); pg.wait_for_timeout(200)
    pg.locator('.hmi-props input').nth(3).fill('BE'); pg.locator('.hmi-props input').nth(3).press('Tab'); pg.wait_for_timeout(200)
    bt = S('return S.project.hmi.screens[0].objects.find((o) => o.type === "button")')
    ok(bt['fb'] == '"Fut"' and bt['onText'] == 'BE', 'nyomógomb visszajelzése: "Fut", felirat (1): BE')
    S('window.TaltosStudio.mutate(() => { const b = S.project.hmi.screens[0].objects.find((o) => o.type === "button"); b.mode = "toggle"; });')
    # lámpa: villogás
    pg.locator('.hmi-canvas .hmi-lamp').click(); pg.wait_for_timeout(200)
    pg.fill('#hmi-tag', '"Fut"'); pg.press('#hmi-tag', 'Tab'); pg.wait_for_timeout(200)
    pg.select_option('#hmi-blink', '2'); pg.wait_for_timeout(200)
    ok(S('return S.project.hmi.screens[0].objects.find((o) => o.type === "lamp").blink') == '2', 'lámpa villogása: 2 Hz')
    ok(S('return S.hmiC && S.hmiC.ok'), 'a HMI hibátlanul fordul')
    m = S('return T.compileHmi(S.project, S.compiled).model')
    bm = [x for x in m['screens'][0]['objects'] if x['type'] == 'button'][0]
    ok(bm['tag'] >= 0 and bm['fb'] >= 0 and bm['fb'] != bm['tag'] and not m['tags'][bm['fb']]['w'], 'fordítás: a visszajelzés külön, csak olvasott változó')
    # Ctrl+C / Ctrl+V, többes kijelölés
    pg.locator('.hmi-canvas .hmi-lamp').click(); pg.wait_for_timeout(150)
    pg.locator('.hmi-canvas .hmi-value').click(modifiers=['Control']); pg.wait_for_timeout(200)
    ok(S('return window.TaltosStudio.S.active') and pg.locator('.hmi-selbox').count() == 2, 'Ctrl+kattintás: két elem kijelölve')
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(150)
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    o = objs()
    ok(len(o) == 5 and o[3]['type'] == 'value' and o[4]['type'] == 'lamp' and o[4]['x'] == o[2]['x'] + 16, 'Ctrl+V: két másolat, 16 px-szel eltolva')
    ok(len(set(x['id'] for x in o)) == 5, 'a másolatok új azonosítót kaptak')
    # lasszó
    cv = pg.locator('.hmi-canvas').bounding_box()
    pg.mouse.move(cv['x'] + 5, cv['y'] + 300); pg.mouse.down(); pg.mouse.move(cv['x'] + 790, cv['y'] + 470, steps=5); pg.mouse.up(); pg.wait_for_timeout(250)
    ok(pg.locator('.hmi-selbox').count() == 0, 'lasszó üres területen: nincs kijelölés')
    pg.mouse.move(cv['x'] + 5, cv['y'] + 5); pg.mouse.down(); pg.mouse.move(cv['x'] + 795, cv['y'] + 150, steps=5); pg.mouse.up(); pg.wait_for_timeout(250)
    ok(pg.locator('.hmi-selbox').count() == 4, 'lasszó: a felső négy elem kijelölve (%d)' % pg.locator('.hmi-selbox').count())
    pg.keyboard.press('Delete'); pg.wait_for_timeout(200)
    ok(len(objs()) == 1, 'Del: a kijelöltek törölve')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    ok(len(objs()) == 5, 'Ctrl+Z visszahozta')
    # kinézet
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    for lk in ['classic', 'glossy', 'modern', 'dark']:
        pg.select_option('#hmi-look', lk); pg.wait_for_timeout(250)
        ok(pg.locator('.hmi-canvas .hmi-button.lk-' + lk).count() == 1, 'kinézet: ' + lk + ' ' + str(pg.locator('.hmi-canvas .hmi-button').first.get_attribute('class')) + ' ' + str(S('return S.project.hmi.look')))
        pg.locator('.hmi-cwrap').screenshot(path=f'{out}/hmi2_look_{lk}.png')
    pg.select_option('#hmi-look', 'glossy'); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{out}/hmi2_01_designer.png')
    # futtatás: a gomb a parancsot írja, a kinézetet a visszajelzés váltja
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    pg.locator('.modal .btn:has-text("Betöltés")').click(); pg.wait_for_timeout(400)
    pg.click('#hmi-preview'); pg.wait_for_timeout(600)
    btn = pg.locator('#hmi-pv .hmi-button')
    ok(btn.inner_text() == 'Start', 'visszajelzés 0: „Start” felirat')
    btn.click(); pg.wait_for_timeout(500)
    ok(S('return S.sim.vm.mem[2][10] & 1') == 1 and btn.inner_text() == 'Start', 'a parancs kiment (M10.0 = 1), de a visszajelzés még 0 → a gomb 0-s kinézetű')
    S('S.sim.vm.setBit(2, 10, 1, 1);'); pg.wait_for_timeout(500)
    ok(btn.inner_text() == 'BE', 'visszajelzés 1 (M10.1) → „BE” felirat, 1-es szín')
    lamp = pg.locator('#hmi-pv .hmi-lamp').first
    ok('blink' in (lamp.get_attribute('class') or ''), 'a lámpa villog (a böngésző villogtatja)')
    pg.screenshot(path=f'{out}/hmi2_02_preview.png')
    # telefon nézet: automatikus átrendezés
    pg.click('#hmi-pv-phone'); pg.wait_for_timeout(400)
    ok(pg.locator('#hmi-pv .hmi-pv-body.hmi-reflow').count() == 1, 'telefonon átrendezve')
    bx = pg.evaluate('''() => Array.from(document.querySelectorAll('#hmi-pv .hmi-o')).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.width]; })''')
    body = pg.locator('#hmi-pv .hmi-pv-body').bounding_box()
    ok(all(l >= body['x'] - 1 and r <= body['x'] + body['width'] + 1 for l, r, w in bx), 'minden elem kifér a telefon szélességében')
    ok(min(w for l, r, w in bx) >= 60, 'olvasható méret (a legkisebb elem %d px széles)' % min(w for l, r, w in bx))
    pg.locator('#hmi-pv').screenshot(path=f'{out}/hmi2_03_phone.png')
    pg.click('#hmi-pv-phone'); pg.wait_for_timeout(300)
    ok(pg.locator('#hmi-pv .hmi-pv-body.hmi-reflow').count() == 0, 'széles nézetben az eredeti elrendezés')
    pg.keyboard.press('Escape')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nHMI 0.5.7: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
