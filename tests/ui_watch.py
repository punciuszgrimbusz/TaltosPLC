# Megfigyelőtábla: egy beírás = egy új sor (2026-12-27, a valódi lapok tesztjéből: Enterrel és Tabbal is kétszer került be).
# Futtatás: python3 tests/ui_watch.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
html = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails, errors = [], []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1400, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(html); pg.wait_for_timeout(500)
    pg.evaluate("""() => { const p = TPLC.createProject(); p.tags = [];
      ['Alfa', 'Beta', 'Gamma', 'Delta'].forEach((n, i) => p.tags.push({ name: n, type: 'Bool', addr: '%M10.' + i, comment: '' }));
      p.watch = [{ name: 'Teszt', rows: [] }]; TaltosStudio.loadProject(p, ''); TaltosStudio.S.undo.length = 0; }""")
    pg.wait_for_timeout(300)
    pg.locator('#tree :text("Teszt")').first.dblclick(); pg.wait_for_timeout(300)
    rows = lambda: pg.evaluate("() => TaltosStudio.S.project.watch[0].rows.map((r) => r.op)")
    undo = lambda: pg.evaluate("() => TaltosStudio.S.undo.length")
    new = 'tr.new input'
    def add(text, key, label, want):
        pg.click(new); pg.fill(new, ''); pg.type(new, text)
        if callable(key): key()
        else: pg.keyboard.press(key)
        pg.wait_for_timeout(300)
        pg.mouse.click(700, 700); pg.wait_for_timeout(200)   # a mező elhagyása se vegye fel még egyszer
        ok(rows() == want, f'{label}: {rows()}')
    add('Alfa', 'Enter', 'lista + Enter', ['"Alfa"'])
    add('Beta', 'Tab', 'lista + Tab', ['"Alfa"', '"Beta"'])
    def esc_enter(): pg.keyboard.press('Escape'); pg.keyboard.press('Enter')
    add('%MW20', esc_enter, 'kézi cím + Enter', ['"Alfa"', '"Beta"', '%MW20'])
    add('%MW22', 'Tab', 'kézi cím + Tab', ['"Alfa"', '"Beta"', '%MW20', '%MW22'])
    add('Gam', lambda: pg.click('.op-suggest .sg-item:has-text("Gamma")'), 'kattintás a listában', ['"Alfa"', '"Beta"', '%MW20', '%MW22', '"Gamma"'])
    ok(undo() == 5, f'soronként egy visszavonási lépés ({undo()})')
    # meglévő sor átírása a listából: egy lépés, és utána kézzel is módosítható
    first = 'table.grid tbody tr:nth-child(1) input >> nth=0'
    pg.click(first); pg.fill(first, ''); pg.type(first, 'Delta'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(rows()[0] == '"Delta"' and len(rows()) == 5 and undo() == 6, f'meglévő sor átírása: {rows()[0]}, {undo()} lépés')
    pg.screenshot(path=f'{out}/watch_01.png')
    b.close()
ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
