# Táblázatok rendezése az oszlopcímre kattintva (Studio 0.35.0)
# Futtatás: python3 tests/ui_sort.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
LOAD = '''() => { const T = window.TPLC; const p = T.createProject();
  const t = (name, type, addr, comment) => ({ name, type, addr, comment });
  p.tags = [t('Motor_10', 'Bool', '%Q0.1', 'b'), t('Motor_2', 'Int', '%MW10', ''), t('Áram', 'Int', '%MW2', 'c'), t('Zár', 'Bool', '%I1.0', 'a'), t('Ajtó', 'Bool', '%I0.7', '')];
  const v = (name, type, start) => ({ name, type, start: start || '', default: '', comment: '' });
  p.blocks.push({ id: 'fbx', type: 'FB', num: 7, name: 'Teszt_FB', lang: 'LAD', networks: [], iface: { Input: [v('Zeta', 'Bool'), v('Alfa', 'Int')], Output: [v('Ki', 'Bool')], InOut: [], Static: [v('S2', 'Int'), v('S1', 'Int')], Temp: [] } });
  p.blocks.push({ id: 'dbx', type: 'DB', num: 9, name: 'Adatok', vars: [v('Szint', 'Int', '100'), v('Lista', 'Array[0..2] of Int'), v('Cel', 'Int', '20'), v('Ido', 'Time', 'T#5s'), v('Alap', 'Time', 'T#900ms')] });
  p.watch = [{ name: 'W1', rows: [{ op: '"Zár"', fmt: 'DEC' }, { op: '%MW10', fmt: 'DEC' }, { op: '"Ajtó"', fmt: 'DEC' }] }];
  window.TaltosStudio.loadProject(p, 'c.taltos'); }'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate(LOAD); pg.wait_for_timeout(300)
    def tree(txt): pg.locator('#tree .ti').filter(has_text=txt).first.click(click_count=2); pg.wait_for_timeout(300)
    def head(l, t='#editor table.grid'): pg.locator(t + ' thead th').filter(has_text=l).first.click(); pg.wait_for_timeout(100)
    def names(key): return pg.evaluate("(k) => [...document.querySelectorAll('#editor tr[data-gk=\"' + k + '\"]:not(.new) [data-c=name]')].map((i) => i.value)", key)
    def model(js): return pg.evaluate('() => { const p = window.TaltosStudio.S.project; return ' + js + '; }')
    def cell(key, name, c='name'): return pg.locator(f'#editor tr[data-gk="{key}"]').nth(names(key).index(name)).locator(f'[data-c={c}]')

    # --- PLC-változók
    tree('Alapértelmezett változótábla')
    orig = names('tags')
    head('Név'); ok(names('tags') == ['Ajtó', 'Áram', 'Motor_2', 'Motor_10', 'Zár'], 'név szerint növekvő, ékezettel és számmal is: %s' % names('tags'))
    ok(pg.locator('th.srt[aria-sort=ascending]').inner_text() == 'Név', 'nyíl a rendezett oszlopon')
    head('Név'); ok(names('tags') == ['Zár', 'Motor_10', 'Motor_2', 'Áram', 'Ajtó'], 'második kattintás: csökkenő')
    head('Név'); ok(names('tags') == orig and pg.locator('th.srt').count() == 0, 'harmadik kattintás: eredeti sorrend')
    head('Cím'); ok(names('tags') == ['Ajtó', 'Zár', 'Motor_10', 'Áram', 'Motor_2'], 'cím szerint: bemenet, kimenet, memória, azon belül számsorrend: %s' % names('tags'))
    pg.screenshot(path=f'{out}/rendezes_valtozok.png')
    ok(model('p.tags.map((t) => t.name)') == orig, 'a projektben a sorrend nem változott')
    ok(pg.locator('#editor tr.new').evaluate('(e) => e === e.parentElement.lastElementChild'), 'az „új változó” sor a végén marad')
    head('Megjegyzés'); ok(names('tags')[:3] == ['Zár', 'Motor_10', 'Áram'], 'üres megjegyzés a végén: %s' % names('tags'))
    head('Megjegyzés'); ok(names('tags')[:3] == ['Áram', 'Motor_10', 'Zár'], 'csökkenőnél is a végén')
    w = pg.locator('#editor table.grid thead th').filter(has_text='Megfigyelt').first
    ok(not w.evaluate("(e) => e.classList.contains('sortable')"), 'az élő érték oszlopa nem rendezhető')

    # szerkesztés és sorműveletek rendezett táblában
    head('Cím')
    cell('tags', 'Zár', 'comment').fill('átírva'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    ok(model("p.tags.find((t) => t.name === 'Zár').comment") == 'átírva', 'a szerkesztés a jó változóra megy')
    cell('tags', 'Áram', 'comment').fill('félbe'); head('Név')
    ok(model("p.tags.find((t) => t.name === 'Áram').comment") == 'félbe' and names('tags')[0] == 'Ajtó', 'a félbehagyott cella a fejlécre kattintva mentődik, és a tábla rendeződik: %s' % names('tags'))
    def num(name): return pg.locator('#editor tr[data-gk=tags]').nth(names('tags').index(name)).locator('td.num')
    num('Áram').click(); num('Motor_10').click(modifiers=['Shift']); pg.wait_for_timeout(100)
    sel = pg.evaluate("() => [...document.querySelectorAll('tr.gsel [data-c=name]')].map((i) => i.value)")
    ok(sel == ['Áram', 'Motor_2', 'Motor_10'], 'a kijelölés a látott sorokat követi: %s' % sel)
    pg.keyboard.press('Shift+ArrowUp'); pg.wait_for_timeout(50)
    ok(pg.locator('tr.gsel').count() == 2, 'Shift+Fel: eggyel kevesebb')
    pg.keyboard.press('Delete'); pg.wait_for_timeout(200)
    ok(model('p.tags.map((t) => t.name)') == ['Motor_10', 'Zár', 'Ajtó'], 'csak a kijelöltek törlődtek: %s' % model('p.tags.map((t) => t.name)'))
    ok(pg.evaluate("() => document.activeElement.closest('tr').querySelector('[data-c=name]').value") == 'Motor_10', 'utána a következő látott sor az aktuális')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(200)
    ok(model('p.tags.map((t) => t.name)') == orig and names('tags')[0] == 'Ajtó', 'visszavonás: a sorrend a modellben a régi, a nézet rendezett')

    # --- DB: a kezdőérték és az eltolás; a tömb elemei a változójukkal mennek
    tree('Adatok'); K = 'db:dbx'
    off0 = model("[...window.TaltosStudio.S.compiled.dbs.get('adatok').vars.values()].map((v) => v.rel)")
    pg.locator('#editor .arr-tw').first.click(); pg.wait_for_timeout(200)
    head('Név'); ok(names(K) == ['Alap', 'Cel', 'Ido', 'Lista', 'Szint'], 'DB név szerint: %s' % names(K))
    seq = pg.evaluate("() => [...document.querySelectorAll('#editor table.grid tbody tr')].map((r) => r.dataset.ael || (r.querySelector('[data-c=name]') || {}).value)")
    ok(seq[3:8] == ['Lista', 'Lista[0]', 'Lista[1]', 'Lista[2]', 'Szint'], 'a tömb elemei a változó alatt maradnak: %s' % seq)
    pg.screenshot(path=f'{out}/rendezes_db.png')
    head('Kezdőérték'); ok(names(K)[:4] == ['Cel', 'Szint', 'Alap', 'Ido'], 'kezdőérték szám és idő szerint: %s' % names(K))
    cell(K, 'Cel', 'start').fill('30'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    ok(model("p.blocks.find((x) => x.id === 'dbx').vars.map((v) => v.start)") == ['100', '', '30', 'T#5s', 'T#900ms'], 'a kezdőérték a jó változóra megy')
    ok(model("[...window.TaltosStudio.S.compiled.dbs.get('adatok').vars.values()].map((v) => v.rel)") == off0, 'az eltolások (memóriacímek) nem változtak')
    tree('Alapértelmezett változótábla'); ok(pg.locator('th.srt').inner_text() == 'Név', 'a tábla megjegyzi a rendezését')

    # --- blokk-interfész: szakaszonként
    tree('Teszt_FB'); head('Név', '#editor .iface-t')
    ok(names('if:fbx:Input') == ['Alfa', 'Zeta'] and names('if:fbx:Static') == ['S1', 'S2'], 'az interfész szakaszonként rendeződik')
    secs = pg.evaluate("() => [...document.querySelectorAll('.iface-t tr.sec b')].map((x) => x.textContent)")
    ok(secs == ['Input', 'Output', 'InOut', 'Static', 'Temp'], 'a szakaszok a helyükön: %s' % secs)
    ok(model("p.blocks.find((x) => x.id === 'fbx').iface.Input.map((v) => v.name)") == ['Zeta', 'Alfa'], 'a paraméterek sorrendje a blokkban változatlan')

    # --- megfigyelőtábla, lábkiosztás, helyi menü
    tree('W1'); head('Név / cím')
    ops = pg.evaluate("() => [...document.querySelectorAll('#editor tbody tr:not(.new)')].map((r) => r.querySelector('input').value)")
    ok(ops == ['%MW10', '"Ajtó"', '"Zár"'], 'megfigyelőtábla: %s' % ops)
    tree('Eszközkonfiguráció'); T = '#editor table.pin-t'
    def pins(): return pg.evaluate("() => [...document.querySelectorAll('table.pin-t tbody tr')].map((r) => (r.cells[1].querySelector('input') || {}).value).filter(Boolean)")
    p0 = pins()
    pg.locator(T + ' thead th').filter(has_text='Cím').first.click(button='right'); pg.wait_for_timeout(100)
    pg.get_by_text('Csökkenő', exact=True).click(); pg.wait_for_timeout(100)
    ok(pins() == sorted(p0, reverse=True) and pins() != p0, 'lábkiosztás a helyi menüből csökkenőre: %s' % pins())
    # az oszlophatár húzása nem rendez
    bb = pg.locator(T + ' thead th').filter(has_text='Megjegyzés').first.bounding_box()
    pg.mouse.move(bb['x'] + 1, bb['y'] + 10); pg.mouse.down(); pg.mouse.move(bb['x'] + 40, bb['y'] + 10, steps=3); pg.mouse.up(); pg.wait_for_timeout(100)
    ok(pg.locator(T + ' th.srt').inner_text() == 'Cím', 'oszlophatár húzása nem rendez')
    b.close()
ok(not errors, 'nincs JS-hiba: %s' % errors[:3])
print('HIBÁK: %d' % len(fails) if fails else 'Minden rendben.')
sys.exit(1 if fails else 0)
