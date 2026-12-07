# Lerakott elemek húzása (áthelyezés, Ctrl = másolás), csomópont kijelölése és célzott beillesztés,
# rendszer- és órajel-memória az eszközkonfigurációban.
# Futtatás: python3 tests/ui_move.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def mdrag(pg, a, b, ctrl=False):
    x0, y0 = center(a); x1, y1 = center(b)
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 8, y0 + 8, steps=3)
    if ctrl: pg.keyboard.down('Control')
    pg.mouse.move(x1, y1, steps=8); pg.mouse.up()
    if ctrl: pg.keyboard.up('Control')
    pg.wait_for_timeout(350)
def ops(pg, n):  # az n. hálózat gyökérsorának elemei
    return pg.evaluate('''(n) => { const S = window.TaltosStudio.S; const r = S.project.blocks[0].networks[n].root;
      return r.items.map((x) => x.t === 'P' ? 'P' : (x.op || x.k).replace(/"/g, '')); }''', n)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.keyboard.press('Escape')
    N = '.network[data-net="1"]'
    root = lambda: pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    ok(ops(pg, 1) == ['Motor', 'TON', 'Lampa'], 'kiinduló sor: %s' % ops(pg, 1))

    # 1. Motor érintkező áthúzása a TON után
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{N} [data-slot="{root()}|2"]:not(.rail-slot)'))
    ok(ops(pg, 1) == ['TON', 'Motor', 'Lampa'], 'áthelyezés a TON utánra: %s' % ops(pg, 1))
    # 2. Ctrl-lal húzva: másolat a sor elejére
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{N} [data-slot="{root()}|0"]:not(.rail-slot)'), ctrl=True)
    ok(ops(pg, 1) == ['Motor', 'TON', 'Motor', 'Lampa'], 'Ctrl-lal másolás a sor elejére: %s' % ops(pg, 1))
    # 3. áthúzás másik hálózatba (1. hálózat elejére)
    O = '.network[data-net="0"]'
    oroot = pg.locator(f'{O} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{O} [data-slot="{oroot}|0"]:not(.rail-slot)'))
    ok(ops(pg, 0)[0] == 'Motor' and ops(pg, 1) == ['TON', 'Motor', 'Lampa'], 'áthelyezés másik hálózatba')
    pg.locator(N).screenshot(path=f'{out}/move_01.png')

    # 4. csomópont kijelölése + Ctrl+C / Ctrl+V célzottan
    pg.locator(f'{N} .elem.contact').first.click(); pg.wait_for_timeout(150)
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(100)
    pg.locator(f'{N} [data-slot="{root()}|0"]:not(.rail-slot)').click(); pg.wait_for_timeout(150)
    ok(pg.locator(f'{N} .slot.picked').count() == 1, 'a csomópont kijelölve (kiemelve)')
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    ok(ops(pg, 1) == ['Motor', 'TON', 'Motor', 'Lampa'], 'Ctrl+V a kijelölt pontra: %s' % ops(pg, 1))
    # 5. jobb klikk a ponton → Tekercs ide
    pg.locator(f'{N} [data-slot="{root()}|4"]:not(.rail-slot)').click(button='right'); pg.wait_for_timeout(150)
    ok(pg.locator('.ctxmenu button:has-text("Beillesztés ide")').count() == 1, 'jobb klikk a ponton: helyi menü')
    pg.click('.ctxmenu button:has-text("Tekercs ide")'); pg.wait_for_timeout(300)
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    ok(len(ops(pg, 1)) == 5 and ops(pg, 1)[4] == '=', 'tekercs a kijelölt pontra (párhuzamos kimenet helyett a sor végére): %s' % ops(pg, 1))
    pg.locator(N).screenshot(path=f'{out}/move_02.png')

    # 6. rendszer- és órajel-memória
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.locator('.sysmem input[type=checkbox]').nth(0).check(); pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.locator('.sysmem input[type=checkbox]').nth(1).check(); pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    names = [t['name'] for t in pg.evaluate('window.TaltosStudio.S.project.tags')]
    ok('FirstScan' in names and 'Clock_1Hz' in names, 'FirstScan, Clock_1Hz … felvéve a PLC-változók közé')
    pg.locator('.syscard').screenshot(path=f'{out}/move_03_sysmem.png')
    b.close()

ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
