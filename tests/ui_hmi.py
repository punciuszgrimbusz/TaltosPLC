# HMI-tervező: képernyő, objektumok, változókötés, húzás, futtatás a szimulátorral (gomb → program → lámpa),
# beviteli mező írása, a PLC-n futó HMI-oldal betöltése.
# Futtatás: python3 tests/ui_hmi.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist'))
url = 'file://' + os.path.join(dist, 'TaltosPLC.html')
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
def objs(pg):
    return pg.evaluate('() => window.TaltosStudio.S.project.hmi.screens[0].objects.map((o) => ({ type: o.type, tag: o.tag || "", x: o.x, y: o.y }))')
def set_tag(pg, text):
    pg.fill('#hmi-tag', text); pg.locator('#hmi-tag').press('Tab'); pg.wait_for_timeout(250)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
    # program: HmiStart (M10.0) → Motor (Q0.0); Alapjel (MW20)
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject();
      p.tags = [{ name: 'HmiStart', type: 'Bool', addr: '%M10.0' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0' }, { name: 'Alapjel', type: 'Int', addr: '%MW20' }];
      p.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"HmiStart"' }, { t: 'O', k: '=', op: '"Motor"' }])];
      p.watch = [];
      window.TaltosStudio.loadProject(p, 'hmi.taltos'); }''')
    pg.wait_for_timeout(300)
    ok(pg.locator('#tree .ti:has-text("Webes HMI")').count() == 0, 'új projektben alapból nincs HMI')
    pg.click('#tree .ti:has-text("Új eszköz hozzáadása")'); pg.wait_for_timeout(300)
    pg.click('.cat-it[data-cat="webhmi"]'); pg.wait_for_timeout(200)
    lim = pg.locator('.cat-lim li').all_inner_texts()
    ok(len(lim) >= 7 and any('Egymagos' in x or '1 mag' in x for x in lim), 'HMI kiválasztásakor a korlátok látszanak (%d, C6: egymagos figyelmeztetés)' % len(lim))
    pg.screenshot(path=f'{out}/hmi_00_add_device.png')
    pg.click('.modal .btn.pri:has-text("Hozzáadás")'); pg.wait_for_timeout(400)
    ok(pg.locator('#tree .ti:has-text("HMI_1 [Webes HMI – PLC_1]")').count() == 1, 'HMI_1 eszköz a projektfában')
    pg.locator('#tree .ti:has-text("Főképernyő")').click(); pg.wait_for_timeout(300)
    ok(pg.locator('.hmi-ed').count() == 1, 'képernyőszerkesztő megnyílt')

    # objektumok
    pg.dblclick('[data-hmitype="button"]'); set_tag(pg, '"HmiStart"')
    pg.locator('.hmi-props select').first.select_option('toggle'); pg.wait_for_timeout(200)
    pg.dblclick('[data-hmitype="lamp"]'); set_tag(pg, '"Motor"')
    pg.dblclick('[data-hmitype="input"]'); set_tag(pg, '"Alapjel"')
    pg.dblclick('[data-hmitype="text"]')
    o = objs(pg)
    ok([x['type'] for x in o] == ['button', 'lamp', 'input', 'text'], 'négy objektum: %s' % [x['type'] for x in o])
    ok(pg.evaluate('() => !!window.TaltosStudio.S.hmiC && window.TaltosStudio.S.hmiC.ok'), 'a HMI hibátlanul fordul')
    ov = pg.evaluate('''() => { const o = window.TaltosStudio.S.project.hmi.screens[0].objects; let n = 0;
      for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) { const a = o[i], b = o[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) n++; } return n; }''')
    ok(ov == 0, 'az új objektumok nem takarják egymást')
    # hibás kötés: lámpa Int változóra → jelzés
    pg.click('.hmi-canvas [data-oid]:nth-child(2)'); pg.wait_for_timeout(200)
    set_tag(pg, '"Alapjel"')
    ok('Bool' in pg.locator('.hmi-props small').first.inner_text(), 'típushiba a tulajdonságoknál: %s' % pg.locator('.hmi-props small').first.inner_text())
    ok(pg.evaluate('() => window.TaltosStudio.S.hmiC.errors.length') == 1, 'Info: 1 HMI-hiba')
    set_tag(pg, '"Motor"')
    # húzás: a gomb 80 px-szel jobbra
    btn = pg.locator('.hmi-canvas [data-oid]').first
    bb = btn.bounding_box()
    x0 = objs(pg)[0]['x']
    pg.mouse.move(bb['x'] + 20, bb['y'] + 20); pg.mouse.down(); pg.mouse.move(bb['x'] + 60, bb['y'] + 20, steps=4); pg.mouse.move(bb['x'] + 100, bb['y'] + 20, steps=4); pg.mouse.up(); pg.wait_for_timeout(300)
    ok(objs(pg)[0]['x'] - x0 == 80, 'húzás rácsra: %d → %d' % (x0, objs(pg)[0]['x']))
    pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(150)
    ok(objs(pg)[0]['y'] == 25, 'nyíllal 1 px: y=%d' % objs(pg)[0]['y'])
    pg.screenshot(path=f'{out}/hmi_01_designer.png')

    # letöltés a szimulátorba, futtatás
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    pg.locator('.modal .btn:has-text("Betöltés")').click(); pg.wait_for_timeout(400)
    pg.click('#hmi-preview'); pg.wait_for_timeout(600)
    ok(pg.locator('#hmi-pv').count() == 1, 'futtatási előnézet megnyílt')
    lamp = pg.locator('#hmi-pv .hmi-lamp')
    off = lamp.evaluate('(e) => getComputedStyle(e).backgroundColor')
    pg.locator('#hmi-pv .hmi-button').click(); pg.wait_for_timeout(600)
    mem = pg.evaluate('() => { const vm = window.TaltosStudio.S.sim.vm; return [vm.mem[2][10] & 1, vm.mem[1][0] & 1]; }')
    ok(mem == [1, 1], 'gomb (váltó) → M10.0=1 → program → Q0.0=1: %s' % mem)
    on = lamp.evaluate('(e) => getComputedStyle(e).backgroundColor')
    ok(on != off, 'a lámpa színe változott: %s → %s' % (off, on))
    pg.locator('#hmi-pv .hmi-input').click(); pg.wait_for_timeout(150)
    pg.keyboard.type('1234'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
    mw = pg.evaluate('() => { const m = window.TaltosStudio.S.sim.vm.mem[2]; return (m[20] << 8) | m[21]; }')
    ok(mw == 1234, 'beviteli mező → MW20 = %d' % mw)
    ok('1234' in pg.locator('#hmi-pv .hmi-input').inner_text(), 'a mező a visszaolvasott értéket mutatja')
    pg.screenshot(path=f'{out}/hmi_02_preview.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.locator('#hmi-pv').count() == 0, 'Esc bezárja az előnézetet')

    # projekt mentés/visszatöltés: a HMI megmarad
    n = pg.evaluate('() => { const S = window.TaltosStudio.S; const j = JSON.parse(JSON.stringify(S.sol)); window.TaltosStudio.loadProject(j, "x.taltos"); return window.TaltosStudio.S.project.hmi.screens[0].objects.length; }')
    ok(n == 4, 'a HMI a projektfájlban marad (%d objektum)' % n)

    # a PLC-n futó oldal: bejelentkező űrlap, hiba nélkül
    pg2 = b.new_page(viewport={'width': 400, 'height': 800})
    pg2.on('pageerror', lambda e: errors.append('runtime: ' + str(e)))
    pg2.goto('file://' + os.path.join(dist, 'hmi_runtime.html')); pg2.wait_for_timeout(600)
    ok(pg2.locator('#login').is_visible() and pg2.locator('#lu').count() == 1, 'a PLC HMI-oldala: bejelentkezés')
    ok(pg2.evaluate('() => window.TPLC_HMI.sha256Hex("abc")') == 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'SHA-256 (szabványos tesztvektor)')
    pg2.screenshot(path=f'{out}/hmi_03_runtime_login.png')
    b.close()

ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
