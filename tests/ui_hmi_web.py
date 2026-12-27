# A PLC által kiszolgált HMI-oldal valódi böngészőben, a PC-n futó firmware hálózati magjával (tests/hmi_bridge.js):
# bejelentkezés (rossz/jó jelszó), gomb → program → lámpa, beviteli mező, megfigyelő szerepkör (nem írhat), kilépés.
# Futtatás: python3 tests/ui_hmi_web.py [kimeneti_mappa]
import time
import sys, os, subprocess
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

br = subprocess.Popen(['node', os.path.join(here, 'hmi_bridge.js')], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
line = br.stdout.readline().strip()
port = int(line.split()[1]) if line.startswith('PORT') else None
ok(port is not None, 'teszthíd elindult (%s)' % line)
base = 'http://127.0.0.1:%d' % port
errors = []
def login(pg, u, pw):
    pg.fill('#lu', u); pg.fill('#lp', pw); pg.click('#lf button'); pg.wait_for_timeout(700)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_page(viewport={'width': 420, 'height': 800})
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(base + '/'); pg.wait_for_timeout(600)
        ok(pg.locator('#login').is_visible(), 'bejelentkező oldal')
        login(pg, 'kezelo', 'rossz')
        ok('Hibás' in pg.locator('#lm').inner_text(), 'rossz jelszó: %s' % pg.locator('#lm').inner_text())
        login(pg, 'kezelo', 'jelszo123')
        ok(not pg.locator('#login').is_visible() and pg.locator('.hmi-button').count() == 2, 'belépés után a HMI-képernyő látszik')
        ok('kezelő' in pg.locator('#who').inner_text(), 'felhasználó és szerepkör a fejlécben: %s' % pg.locator('#who').inner_text())
        lamp = pg.locator('.hmi-lamp').first
        c0 = lamp.evaluate('(e) => getComputedStyle(e).backgroundColor')
        pg.locator('.hmi-button').first.click(); pg.wait_for_timeout(900)
        c1 = lamp.evaluate('(e) => getComputedStyle(e).backgroundColor')
        ok(c0 != c1 and c1 == 'rgb(46, 204, 113)', 'gomb → PLC-program → lámpa zöld (%s → %s)' % (c0, c1))
        pg.locator('.hmi-input').click(); pg.keyboard.type('-321'); pg.keyboard.press('Enter'); pg.wait_for_timeout(900)
        ok('-321' in pg.locator('.hmi-input').inner_text(), 'beviteli mező: a PLC-ből visszaolvasva -321')
        # csépelés: 40 gyors kattintás → a felület a sűrű nyomásokat eldobja, nem gyűlnek fel (0.4.6)
        writes = []
        pg.on('request', lambda r: writes.append(time.time()) if r.url.endswith('/api/write') else None)
        t0 = time.time()
        for _ in range(40): pg.locator('.hmi-button').first.click(delay=5)
        dt = time.time() - t0
        pg.wait_for_timeout(800); n1 = len(writes)
        pg.wait_for_timeout(1500); n2 = len(writes)
        ok(1 <= n1 <= dt / 0.25 + 3 and n2 == n1, 'csépelés: 40 kattintás %.1f s alatt → %d írás, utána nincs lemaradás (%d)' % (dt, n1, n2))
        # vegyes csépelés a „KI” nyomógombon és a Motor gombon: az elengedés soha nem maradhat el (a KI nem ragadhat 1-ben)
        bk, bm = pg.locator('.hmi-button').nth(1), pg.locator('.hmi-button').first
        for i in range(60): (bk if i % 3 else bm).click(delay=8 + (i % 4) * 6)
        pg.wait_for_timeout(3500)
        ck = pg.locator('.hmi-lamp').nth(1).evaluate('(e) => getComputedStyle(e).backgroundColor')
        ok(ck == 'rgb(86, 96, 107)', 'csépelés után a „KI” nyomógomb elengedve (0), nem ragadt be (%s)' % ck)
        # háttérbe került lap: a lekérdezés szünetel, visszatéréskor azonnal folytatódik (0.4.9)
        reads = []
        pg.on('request', lambda r: reads.append(1) if r.url.endswith('/api/read') else None)
        pg.evaluate("() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }")
        pg.wait_for_timeout(300); n0 = len(reads); pg.wait_for_timeout(1500); n1 = len(reads)
        pg.evaluate("() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }")
        pg.wait_for_timeout(800); n2 = len(reads)
        ok(n1 == n0 and n2 > n1, 'háttérben nincs lekérdezés (%d → %d), visszatéréskor folytatódik (%d)' % (n0, n1, n2))
        # elveszett válasz (0.28.1): a képernyő nem állhat másodpercekig – a szokásos válaszidőhöz mért türelem után új kérés megy
        lost = []
        def swallow(route):
            if lost: route.fallback()
            else: lost.append(route)
        pg.evaluate('''() => { const f = window.fetch, g = window.__gap = { last: performance.now(), max: 0, busy: 0, par: 0 };
          window.fetch = async (u, o) => { const rd = String(u).includes('/api/read'); if (rd) g.par = Math.max(g.par, ++g.busy);
            try { const r = await f(u, o); if (rd) { const n = performance.now(); g.max = Math.max(g.max, n - g.last); g.last = n; } return r; }
            finally { if (rd) g.busy--; } }; }''')
        pg.route('**/api/read', swallow); pg.wait_for_timeout(3000)
        gap = pg.evaluate('() => window.__gap')
        ok(lost and gap['max'] < 1000 and not pg.locator('#conn').inner_text(), 'elveszett válasz: a kijelzés legfeljebb %d ms-ig állt' % gap['max'])
        pg.evaluate('() => { window.__gap.par = 0; }'); pg.wait_for_timeout(1500)
        ok(gap['par'] == 2 and pg.evaluate('() => window.__gap.par') == 1, 'késésnél legfeljebb két olvasás fut (%d), egyébként egy' % gap['par'])
        pg.unroute('**/api/read')
        # ingadozó WiFi (0.28.2): az első válasz késik (600 ms), a közben küldött második elvész – a késő válasz is számít
        pg.evaluate('''() => { const f = window.fetch, g = window.__gap; let k = 0; g.max = 0; g.last = performance.now();
          window.fetch = (u, o) => { if (!String(u).includes('/api/read') || ++k > 2) return f(u, o);
            return new Promise((ok, no) => { const s = o.signal; s.addEventListener('abort', () => no(new DOMException('', 'AbortError')));
              if (k === 1) setTimeout(() => f(u, o).then(ok, no), 600); }); }; }''')
        pg.wait_for_timeout(2500)
        gap = pg.evaluate('() => window.__gap')
        ok(500 < gap['max'] < 1000 and not pg.locator('#conn').inner_text(), 'ingadozó WiFi: a késő válasz nem vész el, a kijelzés %d ms-ig állt' % gap['max'])
        pg.wait_for_timeout(2200)
        ok('run' in pg.locator('#led').get_attribute('class'), 'CPU-állapot a fejlécben: RUN')
        pg.screenshot(path=f'{out}/hmi_web_01_operator.png')
        pg.click('#out'); pg.wait_for_timeout(400)
        ok(pg.locator('#login').is_visible(), 'kilépés → bejelentkező oldal')
        login(pg, 'nezo', 'nezo1234')
        ok('ro' in (pg.locator('.hmi-button').first.get_attribute('class') or ''), 'megfigyelő: a gomb tiltott')
        c2 = lamp.evaluate('(e) => getComputedStyle(e).backgroundColor')
        pg.locator('.hmi-button').first.click(force=True); pg.wait_for_timeout(700)
        ok(lamp.evaluate('(e) => getComputedStyle(e).backgroundColor') == c2, 'megfigyelő: a kattintás nem ír a PLC-be')
        pg.screenshot(path=f'{out}/hmi_web_02_viewer.png')
        # kísérleti (védelem nélküli) mód (0.29.0): név és jelszó nélkül magától belép, elveszett munkamenet után is folytatja
        pg.click('#out'); pg.wait_for_timeout(400)
        pg.request.post(base + '/__open', data='1')
        pg.reload(); pg.wait_for_timeout(1200)
        ok(not pg.locator('#login').is_visible() and pg.locator('.hmi-button').count() == 2, 'kísérleti mód: a HMI jelszó nélkül megnyílik')
        ok(pg.locator('#open').is_visible() and 'mérnök' in pg.locator('#who').inner_text(), 'kísérleti mód: „Védelem nélkül” jelzés a fejlécben')
        pg.screenshot(path=f'{out}/hmi_web_03_open.png')
        kick = lambda: pg.evaluate("async () => { await fetch('/api/logout', { method: 'POST', headers: { 'X-Taltos-Token': sessionStorage.getItem('tplc.tok') } }); }")
        pg.wait_for_timeout(9500); kick(); pg.wait_for_timeout(1500)
        ok(not pg.locator('#login').is_visible() and pg.locator('.hmi-button').count() == 2, 'elveszett munkamenet (a PLC újraindult): magától visszalép')
        kick(); pg.wait_for_timeout(1500)
        ok(pg.locator('#login').is_visible() and '6 képernyő' in pg.locator('#lm').inner_text(), 'gyors ismétlődésnél megáll (a képernyők nem lökdösik egymást)')
        pg.click('#lf button'); pg.wait_for_timeout(900)
        ok(not pg.locator('#login').is_visible(), 'a Belépés gomb üres mezőkkel is beenged')
        pg.request.post(base + '/__open', data='0'); pg.wait_for_timeout(1500)
        ok(pg.locator('#login').is_visible() and not pg.locator('#open').is_visible(), 'vissza teljes védelemre: újra bejelentkezés kell')
        pg.click('#lf button'); pg.wait_for_timeout(400)
        ok(pg.locator('#login').is_visible(), 'teljes védelemnél üres mezőkkel nem enged be')
        login(pg, 'kezelo', 'jelszo123')
        ok(not pg.locator('#login').is_visible(), 'a felhasználók megmaradtak: jelszóval újra be lehet lépni')
        b.close()
finally:
    br.kill()
ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
