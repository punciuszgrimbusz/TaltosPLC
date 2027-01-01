# Bekötések ablak: minden csatlakozó és kötés listája a Mester módban és a Gyakorlófalon.
# Futtatás: (cd factory && npm ci && npm run build) && python3 tests/ui_bekotesek.py [kimeneti_mappa]
import sys, os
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
    pg = b.new_context(viewport={'width': 1440, 'height': 860}).new_page(); pg.set_default_timeout(12000)
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(url + '#mester'); pg.wait_for_function('window.TaltosGyar && TaltosGyar.A.mester', timeout=60000); pg.wait_for_timeout(1500)
    ev = pg.evaluate; ev('TaltosGyar.freeze(true)'); shot = lambda n: pg.screenshot(path=f'{out}/{n}.png')
    sec = lambda n: f'#bekotesek section:has(header b:text-is("{n}"))'
    row = lambda n, k: ' | '.join(pg.locator(f'{sec(n)} tr[data-key$="{k}"] td').all_inner_texts()).replace('\n', ', ')
    before = ev('JSON.stringify([TaltosGyar.mester.F.doc.items, TaltosGyar.mester.F.doc.cables])')
    pg.click('#bekot'); check(pg.locator('#bekotesek').is_visible(), 'a felső sávból nyílik'); pg.wait_for_timeout(300); shot('bekot_1')
    n = ev('TaltosGyar.mester.F.doc.items.length'); check(pg.locator('#bekotesek section').count() >= n - 6, f"minden bekötendő elem benne van: {pg.locator('#bekotesek section').count()}")
    r = row('XD1', '.4'); check('Hátul' not in r and 'PLC %I0.4' in r and 'Henger' in r, 'átalakító kapcsa: a PLC-láb és a henger érzékelője: ' + r)
    r = row('XD1', '.1'); check('+24 V' in r and '24 V' in r.split(' | ')[-1], 'a 24 V-os kapocs: ' + r)
    r = row('IS1', 'X1.4'); check('X1.0' in r and 'Start' in r and 'PLC %I0.0' in r, 'I/O sziget csatornája végig követve: ' + r)
    r = row('IS1', 'X1.2'); check('szabad' in r, 'szabad csatorna: ' + r)
    r = row('PLC', '.I0.0'); check('%I0.0' in r and 'XR1 X1.0' in r and 'Start' in r, 'PLC-láb a változójával: ' + r)
    r = row('Henger', '.A'); check('V1' in r and 'bar' in r, 'levegőcső: ' + r)
    # ugrás a másik végére, szűrés, keresés
    pg.locator(f'{sec("XD1")} tr[data-key$=".4"] button').first.click(); check(pg.locator('#bekotesek tr.hit').count() >= 1, 'a kötésre kattintva a másik végére ugrik'); shot('bekot_2')
    pg.click('#bekotesek [data-group=io]'); io = pg.locator('#bekotesek section header b').all_inner_texts(); check('XD1' in io and 'IS1' in io and 'XR1' in io and 'PLC' not in io and 'Henger' not in io, 'csak a sorkapcsok és szigetek: ' + str(io)); shot('bekot_3')
    pg.locator(f'{sec("IS1")} tr[data-key$="X1.4"] button').first.click(); check(pg.locator('#bekotesek [data-group=mind].on').count() == 1, 'szűrőn kívüli végpontra ugorva minden látszik')
    pg.fill('#bk-find', 'henger hatul'); t = pg.locator('#bekotesek section').all_inner_texts(); check(0 < len(t) < 6 and any('XD1' in x for x in t), f'keresés ékezet nélkül: {len(t)} elem'); pg.keyboard.press('Escape'); check(pg.input_value('#bk-find') == '' and pg.locator('#bekotesek').is_visible(), 'Esc előbb a keresőt üríti')
    pg.check('#bk-used'); check(pg.locator('#bekotesek tr.free').count() == 0, 'csak a bekötöttek'); pg.uncheck('#bk-used')
    # megmutatás a gépen
    for n in ['XD1', 'IS1', 'Henger']:
        if pg.locator('#bekotesek').count() == 0: pg.keyboard.press('b')
        pg.click(f'{sec(n)} [data-show]'); ev('for (let i = 0; i < 3; i++) TaltosGyar.draw(0.016)'); shot('bekot_mutat_' + n)
        check(pg.locator('#bekotesek').count() == 0 and pg.input_value('#el-name' if n != 'Henger' else '#side input') == n, f'{n}: kijelölve a gépen')
    check(ev('JSON.stringify([TaltosGyar.mester.F.doc.items, TaltosGyar.mester.F.doc.cables])') == before, 'az áttekintő semmit nem módosít')
    # séta közben: B, bezárva folytatódik
    ev('TaltosGyar.freeze(false)'); pg.click('#walk'); pg.wait_for_function('TaltosGyar.walk.on && !!document.pointerLockElement'); pg.keyboard.press('b'); pg.wait_for_selector('#bekotesek'); pg.wait_for_timeout(300); check(not ev('!!document.pointerLockElement'), 'séta közben B: szabad az egér'); pg.click('#bk-x'); pg.wait_for_function('TaltosGyar.walk.on && !!document.pointerLockElement'); check(True, 'bezárva a séta folytatódik'); pg.keyboard.press('Tab'); pg.wait_for_timeout(300)
    # Gyakorlófal
    pg.click('#w-fal', timeout=40000); pg.wait_for_timeout(1500); pg.click('#bekot'); check(pg.locator('#bekotesek section').count() > 2, 'a Gyakorlófalon is'); shot('bekot_fal'); pg.locator('#bekotesek [data-show]').first.click(); pg.wait_for_timeout(400); check(pg.locator('#bekotesek').count() == 0 and pg.locator('#el-name').count() == 1, 'megmutatva a falon'); shot('bekot_fal2')
    b.close()
print('\nHibák: ' + str(len(errors)) if errors else '\nMinden rendben.')
for e in errors: print(' - ' + e)
sys.exit(1 if errors else 0)
