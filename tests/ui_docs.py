# Kézikönyv-néző (Studio 0.10.2): Súgó → PUT/GET kézikönyv – a beágyazott docs/PUT_GET_kezikonyv.md megjelenítése (címsorok,
# táblázatok, képek, belső hivatkozások), és a „Kézikönyv…” gomb az Eszközkonfiguráció PUT/GET-kapcsolatainál.
# A képek a GitHubról jönnének – a teszt a helyi docs/ mappából szolgálja ki őket.
# Futtatás: python3 tests/ui_docs.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, re
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
url = 'file://' + os.path.join(root, 'dist', 'TaltosPLC.html')
md = open(os.path.join(root, 'docs', 'PUT_GET_kezikonyv.md'), encoding='utf-8').read()
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1400, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    def img(route):
        f = os.path.join(root, 'docs', route.request.url.split('/main/docs/', 1)[1])
        if os.path.exists(f): route.fulfill(path=f, content_type='image/png')
        else: route.fulfill(status=404, body='')
    pg.route('https://raw.githubusercontent.com/**', img)
    pg.goto(url); pg.wait_for_timeout(400)
    ok(pg.evaluate('() => !!(window.TPLC_DOCS && window.TPLC_DOCS.putget && window.TPLC_DOCS.putget.length > 5000)'), 'a kézikönyv be van ágyazva a Studióba')
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(300)
    pg.click('#menubar .menu > button:has-text("Súgó")'); pg.wait_for_timeout(150)
    pg.click('#menubar .drop button:has-text("PUT/GET kézikönyv")'); pg.wait_for_timeout(600)
    doc = pg.locator('#doc-putget')
    ok(doc.count() == 1, 'a kézikönyv-ablak megnyílt')
    n_h2 = len(re.findall(r'^## ', md, re.M))
    ok(doc.locator('h3').count() == n_h2, f'minden fejezetcím megjelenik ({n_h2})')
    ok(doc.locator('table').count() >= 9, 'táblázatok: ' + str(doc.locator('table').count()))
    n_img = len(re.findall(r'!\[', md))
    ok(doc.locator('figure img').count() == n_img, f'képek: {n_img}')
    pg.wait_for_timeout(800)
    ok(pg.evaluate("() => Array.from(document.querySelectorAll('#doc-putget figure img')).every((i) => i.complete && i.naturalWidth > 100)"), 'a képek betöltődtek')
    ok(doc.locator('li.md-check input[type=checkbox]').count() >= 10, 'ellenőrzőlista jelölőnégyzetekkel')
    ok('**' not in doc.inner_text() and '](' not in doc.inner_text(), 'nem maradt nyers Markdown-jelölés')
    ok(doc.locator('code:has-text("P#DB1.DBX0.0 BYTE 4")').count() >= 1, 'kódrészlet (P#-mutató)')
    pg.screenshot(path=f'{out}/docs_01_top.png')
    # belső hivatkozás a tartalomjegyzékből
    pg.click('#doc-putget a[href="#13-hibakeresés"]'); pg.wait_for_timeout(300)
    top = pg.evaluate("() => { const m = document.querySelector('.doc-modal .mb'), t = document.getElementById('13-hibakeresés'); return t.getBoundingClientRect().top - m.getBoundingClientRect().top; }")
    ok(abs(top) < 40, f'a tartalomjegyzék hivatkozása a fejezethez görget ({top:.0f})')
    pg.screenshot(path=f'{out}/docs_02_hiba.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.locator('#doc-putget').count() == 0, 'Esc bezárja')
    # Eszközkonfiguráció → PUT/GET-kapcsolatok → Kézikönyv…
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.click('#pg-doc'); pg.wait_for_timeout(400)
    ok(pg.locator('#doc-putget').count() == 1, 'a „Kézikönyv…” gomb is megnyitja')
    # internet nélkül: a kép helyén a felirata
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.unroute('https://raw.githubusercontent.com/**'); pg.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
    pg.click('#pg-doc'); pg.wait_for_timeout(800)
    ok(pg.locator('#doc-putget figure img').count() == 0 and 'internetkapcsolattal látszik' in pg.locator('#doc-putget').inner_text(), 'kép nélkül a felirat látszik')
    # Programozási kézikönyv (Studio 0.16.0)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.click('#menubar .menu > button:has-text("Súgó")'); pg.wait_for_timeout(150)
    pg.click('#menubar .drop button:has-text("Programozási kézikönyv")'); pg.wait_for_timeout(500)
    md2 = open(os.path.join(os.path.dirname(__file__), '..', 'docs', 'Programozas_kezikonyv.md'), encoding='utf-8').read()
    n2 = len(re.findall(r'^## ', md2, re.M))
    ok(pg.locator('#doc-prog').count() == 1 and pg.locator('#doc-prog h3').count() == n2, f'Programozási kézikönyv: megnyílt, {n2} fejezet')
    pg.click('#doc-prog a[href="#5-megszakítás-ob-k"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("() => { const e = document.getElementById('5-megszakítás-ob-k'); const c = document.querySelector('#doc-prog .md-doc') || e.closest('.modal'); return !!e && e.getBoundingClientRect().top < 400; }"), 'a tartalomjegyzék hivatkozása a fejezetre ugrik')
    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
    b.close()
print('\nKézikönyv UI-teszt: ' + ('minden rendben.' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
