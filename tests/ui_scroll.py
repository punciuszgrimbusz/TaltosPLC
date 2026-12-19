# Görgetés megtartása kattintás / újrarajzolás után (Studio 0.10.4 – a felhasználó hibajelentése, 2026-12-19:
# a projektfában és máshol is kattintás után a görgető a tetejére ugrott)
# Futtatás: python3 tests/ui_scroll.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg = b.new_page(viewport={'width': 1300, 'height': 700})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject();
      for (let i = 1; i <= 40; i++) p.blocks.push({ name: 'Adat_' + i, type: 'DB', number: i, comment: '', vars: [{ name: 'X', type: 'Bool', init: '' }] });
      for (let i = 0; i < 60; i++) p.tags.push({ name: 'V' + i, type: 'Bool', addr: '%M' + (20 + (i >> 3)) + '.' + (i & 7) });
      window.TaltosStudio.loadProject(p, 'g.taltos'); }''')
    pg.wait_for_timeout(400)
    body = '#tree .body'
    sh = pg.evaluate(f"() => {{ const b = document.querySelector('{body}'); return [b.scrollHeight, b.clientHeight]; }}")
    ok(sh[0] > sh[1] + 200, 'a projektfa görgethető (%d > %d)' % tuple(sh))
    pg.evaluate(f"() => {{ document.querySelector('{body}').scrollTop = 400; }}"); pg.wait_for_timeout(100)
    pg.evaluate("() => [...document.querySelectorAll('#tree .ti')].find((x) => x.textContent.includes('Adat_25')).click()"); pg.wait_for_timeout(300)
    st = pg.evaluate(f"() => document.querySelector('{body}').scrollTop")
    ok(abs(st - 400) <= 2, 'a projektfa görgetése kattintás után megmarad: %d' % st)
    ok(pg.locator('#tree .ti.on', has_text='Adat_25').count() == 1, 'a kattintott DB megnyílt')
    # mappa becsukása/kinyitása is újrarajzol
    pg.evaluate(f"() => {{ document.querySelector('{body}').scrollTop = 300; }}"); pg.wait_for_timeout(100)
    # (JS-ből kattintunk: a Playwright kattintás előtt maga is görgetne)
    pg.evaluate("() => [...document.querySelectorAll('#tree .ti')].find((x) => x.textContent.includes('Megfigyelőtáblák')).click()"); pg.wait_for_timeout(300)
    st = pg.evaluate(f"() => document.querySelector('{body}').scrollTop")
    ok(abs(st - 300) <= 2, 'mappa nyitása után is megmarad: %d' % st)
    pg.screenshot(path=f'{out}/scroll_01_tree.png')

    # változótábla: a szerkesztő görgetése cella-kattintás / jelölő után marad
    pg.locator('#tree .ti', has_text='Alapértelmezett változótábla').click(); pg.wait_for_timeout(300)
    pg.evaluate("() => { document.querySelector('#editor').scrollTop = 500; }"); pg.wait_for_timeout(100)
    ed0 = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    pg.locator('#tree .ti', has_text='Alapértelmezett változótábla').click(); pg.wait_for_timeout(300)
    ed1 = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    ok(ed0 > 100 and abs(ed1 - ed0) <= 2, 'a változótábla görgetése újrarajzolás után megmarad: %d → %d' % (ed0, ed1))

    # utasításkatalógus (jobb oldali kártya)
    pg.locator('#tree .ti', has_text='Main').first.click(); pg.wait_for_timeout(300)
    cs = pg.evaluate("() => { const all = [document.querySelector('#cards .cbody'), ...document.querySelectorAll('#cards .cbody *')]; const x = all.find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible'); if (!x) return null; x.scrollTop = 250; x.dataset.t = '1'; return x.scrollTop; }")
    if cs:
        pg.locator('#tree .ti', has_text='Main').first.click(); pg.wait_for_timeout(300)
        cs1 = pg.evaluate("() => { const all = [document.querySelector('#cards .cbody'), ...document.querySelectorAll('#cards .cbody *')]; const x = all.find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible'); return x ? x.scrollTop : -1; }")
        ok(abs(cs1 - cs) <= 2, 'az utasításlista görgetése megmarad: %d → %d' % (cs, cs1))
    else:
        print('  (az utasításlista ebben a méretben nem görgethető – kihagyva)')
    b.close()
ok(not errors, 'nincs JS-hiba' + (': ' + '; '.join(errors) if errors else ''))
print('\n%d hiba' % len(fails) if fails else '\nminden rendben')
sys.exit(1 if fails else 0)
