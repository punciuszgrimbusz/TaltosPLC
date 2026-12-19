# Kereszthivatkozások, hívási struktúra, kiosztási lista, erőforrások (Studio 0.11.0)
# Futtatás: python3 tests/ui_xref.py [kimeneti_mappa]
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
errors = []
def check(c, msg):
    if not c: raise SystemExit('HIBA: ' + msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950})
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500)
    # „Motorvezérlés FB-vel” példa: OB1 → FB hívások, PLC-változók
    pg.evaluate("""() => { const ex = window.TPLC_EXAMPLES.find((e) => /FB-vel/.test(e.name)); window.TaltosStudio.loadProject(ex.make(), ''); }""")
    pg.wait_for_timeout(300)
    pg.keyboard.press('F11'); pg.wait_for_timeout(300)
    check(pg.locator('#xref-table').count() == 1, 'nem nyílt meg a kereszthivatkozás (F11)')
    n_obj = pg.locator('#xref-table tr.xr-obj').count()
    check(n_obj >= 5, f'kevés objektum: {n_obj}')
    pg.screenshot(path=f'{out}/xref_01_lista.png')
    # szűrés
    pg.fill('#xref-filter', '%Q0.0'); pg.wait_for_timeout(250)
    objs = pg.locator('#xref-table tr.xr-obj')
    check(objs.count() >= 1, 'a szűrés nem talált Q0.0-t')
    check(pg.locator('#xref-table tr.xr-ref').count() >= 1, 'a szűrt objektum hivatkozásai nem látszanak')
    pg.screenshot(path=f'{out}/xref_02_szures.png')
    # ugrás a helyre
    pg.locator('#xref-table a.xr-loc').first.click(); pg.wait_for_timeout(300)
    check(pg.locator('#editor .network').count() >= 1, 'a hely nem a blokkszerkesztőt nyitotta meg')
    # jobb klikk egy érintkezőn → kereszthivatkozás
    el = pg.locator('#editor .network g[data-id]').first
    if el.count():
        el.click(button='right'); pg.wait_for_timeout(200)
        it = pg.locator('.ctxmenu button', has_text='Kereszthivatkozások')
        check(it.count() >= 1, 'nincs Kereszthivatkozások a helyi menüben')
        it.first.click(); pg.wait_for_timeout(250)
        check(pg.locator('#xref-table').count() == 1, 'a helyi menüből nem nyílt meg')
    # nem használt változók
    pg.keyboard.press('Escape'); pg.evaluate("() => document.activeElement && document.activeElement.blur()")
    if pg.locator('#xref-filter').count() == 0: pg.keyboard.press('F11'); pg.wait_for_timeout(250)
    pg.fill('#xref-filter', ''); pg.wait_for_timeout(200)
    pg.check('#xref-unused'); pg.wait_for_timeout(200)
    # Programinformáció
    pg.evaluate("() => { document.querySelectorAll('#tree .ti').forEach((t) => { if (t.textContent.includes('Programinformáció')) t.click(); }); }")
    pg.wait_for_timeout(300)
    check(pg.locator('#calls-table').count() == 1, 'nincs hívási struktúra')
    txt = pg.inner_text('#calls-table')
    check('Main' in txt and 'FB' in txt, 'a hívási struktúrában nincs OB1 → FB: ' + txt[:200])
    pg.screenshot(path=f'{out}/xref_03_hivasi.png')
    pg.click('[data-pitab="assign"]'); pg.wait_for_timeout(250)
    check(pg.locator('#assign-table tr[data-abyte="0"]').count() == 1, 'a kiosztási listában nincs %IB0')
    pg.click('[data-aarea="Q"]'); pg.wait_for_timeout(200)
    check(pg.locator('#assign-table td.as-bit.used').count() >= 1, 'a kimeneteken nincs foglalt bit')
    pg.screenshot(path=f'{out}/xref_04_kiosztas.png')
    pg.click('[data-pitab="res"]'); pg.wait_for_timeout(200)
    check('Programkép' in pg.inner_text('#res-table'), 'nincs erőforrás-tábla')
    pg.screenshot(path=f'{out}/xref_05_eroforras.png')
    b.close()
if errors: raise SystemExit('Konzolhibák: ' + '; '.join(errors[:5]))
print('ui_xref: rendben')
