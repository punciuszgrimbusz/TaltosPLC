# A táblázatok fejléce nem csúszhat rá az első sorra (Studio 0.27.5): minden példa minden nézete, az ablakok, görgetve is
# Futtatás: python3 tests/ui_tables.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
# az összes látható, fejléces táblázat, ahol a fejléc az első sorra lóg
OVER = '''() => { const bad = []; let n = 0;
  for (const t of document.querySelectorAll('table')) { const r = t.tBodies[0] && t.tBodies[0].rows[0];
    if (!t.tHead || !t.tHead.rows.length || !r || !t.offsetParent) continue; n++;
    const th = Math.max(...[...t.tHead.querySelectorAll('th')].map((c) => c.getBoundingClientRect().bottom)), top = r.getBoundingClientRect().top;
    if (th > top + 1.5) bad.push((t.id || t.className) + ': ' + Math.round(th - top) + ' px'); }
  return { n, bad }; }'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    seen, bad = 0, []
    def look(where):
        global seen
        r = pg.evaluate(OVER); seen += r['n']; bad.extend(where + ' – ' + x for x in r['bad'])
    for i in range(pg.evaluate('() => window.TPLC_EXAMPLES.length')):
        name = pg.evaluate('''(i) => { const e = window.TPLC_EXAMPLES[i], P = JSON.parse(JSON.stringify(typeof e.make === 'function' ? e.make() : typeof e.build === 'function' ? e.build() : e.project));
          window.TaltosStudio.loadProject(P, 'x.taltos'); return e.name || e.title || String(i); }''', i)
        pg.wait_for_timeout(120)
        for k in range(pg.locator('#tree .ti').count()):
            pg.evaluate('''(k) => { const e = document.querySelectorAll('#tree .ti')[k]; if (e && e.querySelector('.tw').textContent !== '▾') e.click(); }''', k)
            pg.wait_for_timeout(25)
            look(f'{name} / {k}')
            if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(30)
    ok(seen > 100 and not bad, 'a fejléc egyik nézetben sem takarja az első sort (%d táblázat): %s' % (seen, sorted(set(bad))[:8]))

    # hosszú változótábla görgetve: a fejléc a szerkesztő eszköztára alatt marad, nem mögötte
    pg.evaluate('''() => { const p = window.TPLC.createProject(); p.tags = Array.from({ length: 90 }, (_, i) => ({ name: 'V' + i, type: 'Bool', addr: '%M' + (100 + (i >> 3)) + '.' + (i & 7) })); window.TaltosStudio.loadProject(p, 'y.taltos'); }''')
    pg.locator('#tree .ti').filter(has_text='Alapértelmezett változótábla').first.click(click_count=2); pg.wait_for_timeout(300)
    pg.evaluate("() => { document.querySelector('#editor').scrollTop = 900; }"); pg.wait_for_timeout(100)
    g = pg.evaluate("() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); return [q('#editor .edbar').bottom, q('#editor table.grid th').top, q('#editor').top]; }")
    ok(abs(g[0] - g[1]) <= 2, 'görgetve a fejléc közvetlenül az eszköztár alatt áll: %s' % g)
    pg.screenshot(path=out + '/tables_scrolled.png')

    pg.evaluate("() => { document.querySelector('#editor').scrollTop = 0; }")
    # táblázat egy ablakban (a „Letöltés előnézet” kinézete)
    pg.evaluate('''() => { const m = document.createElement('div'); m.className = 'modal-bg'; m.innerHTML = '<div class="modal"><div class="mb"><table class="grid dl-checks"><thead><tr><th>Ellenőrzés</th><th>Projekt</th></tr></thead><tbody><tr><td>CPU</td><td>a</td></tr></tbody></table></div></div>'; document.body.append(m); }''')
    r = pg.evaluate(OVER); pg.screenshot(path=out + '/tables_modal.png'); ok(not any('dl-checks' in x for x in r['bad']), 'ablakban sem csúszik el a fejléc: %s' % r['bad'])
    b.close()
ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
