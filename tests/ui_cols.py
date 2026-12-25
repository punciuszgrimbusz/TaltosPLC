# Húzható oszlopszélességek minden táblázatban (Studio 0.24.1)
# Futtatás: python3 tests/ui_cols.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
  p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0', comment: 'x' }, { name: 'Egy_nagyon_hosszu_nevu_valtozo_a_tablaban', type: 'Int', addr: '%MW20' }];
  const v = (n) => ({ name: n, type: 'Int', comment: 'megjegyzés' });
  p.blocks.push({ id: 'fbx', type: 'FB', num: 7, name: 'Teszt_FB', lang: 'LAD', networks: [], iface: { Input: [v('Be1')], Output: [v('Ki1')], InOut: [], Static: [v('St1')], Temp: [] } });
  p.blocks.push({ id: 'dbx', type: 'DB', num: 9, name: 'Adatok', optimized: true, vars: [v('Szint'), v('Cel')] });
  window.TaltosStudio.loadProject(p, 'c.taltos'); }'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate(LOAD); pg.wait_for_timeout(300)

    def ths(t): return pg.evaluate("(q) => [...document.querySelector(q).tHead.rows[0].cells].map((c) => Math.round(c.getBoundingClientRect().width))", t)
    def edge(t, label):
        bb = pg.locator(t + ' thead th').filter(has_text=label).first.bounding_box()
        return bb['x'] + bb['width'] - 2, bb['y'] + bb['height'] / 2
    def drag(t, label, dx, shot=None):
        x, y = edge(t, label)
        pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + dx / 2, y + 30, steps=3); pg.mouse.move(x + dx, y + 30, steps=3)
        if shot: pg.screenshot(path=f'{out}/{shot}')
        pg.mouse.up(); pg.wait_for_timeout(150)
    def tree(txt): pg.locator('#tree .ti').filter(has_text=txt).first.click(click_count=2); pg.wait_for_timeout(300)

    # --- PLC-változók
    tree('Alapértelmezett változótábla')
    T = '#editor table.grid'
    w0 = ths(T)
    x, y = edge(T, 'Név'); pg.mouse.move(x, y); pg.wait_for_timeout(50)
    ok(pg.locator('.cw-line').count() == 1 and pg.evaluate("() => document.body.classList.contains('cw-over')"), 'az oszlophatár fölött látszik, hogy húzható')
    drag(T, 'Név', 120)
    w1 = ths(T)
    ok(abs(w1[1] - w0[1] - 120) <= 2, 'Név oszlop: %d → %d' % (w0[1], w1[1]))
    ok(all(abs(a - c) <= 1 for i, (a, c) in enumerate(zip(w0, w1)) if i != 1), 'a többi oszlop nem változott: %s → %s' % (w0, w1))
    drag(T, 'Adattípus', -2000)
    ok(ths(T)[2] == 28, 'van legkisebb szélesség: %d' % ths(T)[2])
    drag(T, 'Adattípus', 130); w2 = ths(T)
    # szerkesztés után (újrarajzolás) és a kitöltő fogantyú
    pg.locator('tr[data-gk="tags"] [data-c="comment"]').first.fill('új'); pg.keyboard.press('Tab'); pg.wait_for_timeout(300)
    ok(ths(T) == w2, 'újrarajzolás után megmarad')
    pg.locator('tr[data-gk="tags"] [data-c="name"]').first.click(); pg.wait_for_timeout(150)
    ok(pg.evaluate("() => { const f = document.querySelector('.g-fill'); if (!f) return false; const r = f.getBoundingClientRect(); return document.elementFromPoint(r.right - 2, r.bottom - 2) === f; }"), 'a kitöltő fogantyú nincs levágva')
    pg.keyboard.press('Escape')
    # dupla kattintás: a tartalomhoz
    x, y = edge(T, 'Név'); pg.mouse.dblclick(x, y); pg.wait_for_timeout(150)
    f = pg.evaluate("() => [...document.querySelectorAll('tr[data-gk=tags] [data-c=name]')].every((i) => i.scrollWidth <= i.clientWidth)")
    ok(f and ths(T)[1] < 400, 'dupla kattintás a tartalomhoz igazít: %d' % ths(T)[1])
    w3 = ths(T)

    # --- blokk-interfész (ezt a képet küldte a felhasználó)
    tree('Teszt_FB')
    I = 'table.iface-t'
    i0 = ths(I); drag(I, 'Alapérték', -90, 'cols_01_drag.png'); i1 = ths(I)
    ok(abs(i0[3] - i1[3] - 90) <= 2 and abs(i0[2] - i1[2]) <= 1, 'interfész, Alapérték: %d → %d' % (i0[3], i1[3]))
    drag(I, 'Név', 600); pg.wait_for_timeout(100)
    ok(pg.evaluate("() => { const e = document.querySelector('.iface'); const ed = document.querySelector('#editor'); return getComputedStyle(e).overflowX === 'auto' && e.scrollWidth > e.clientWidth && e.scrollHeight <= e.clientHeight && ed.scrollWidth <= ed.clientWidth; }"), 'széles interfész: a saját keretében görgethető vízszintesen')
    pg.screenshot(path=f'{out}/cols_02_iface.png')

    # --- optimalizált DB (elrejtett Eltolás oszlop)
    tree('Adatok')
    d0 = ths(T); drag(T, 'Kezdőérték', 70); d1 = ths(T)
    ok(abs(d1[4] - d0[4] - 70) <= 2 and d1[3] == 0, 'DB, Kezdőérték: %d → %d' % (d0[4], d1[4]))
    pg.click('#db-opt'); pg.wait_for_timeout(300); d2 = ths(T)
    ok(d2[3] > 20 and abs(d2[4] - d1[4]) <= 1 and abs(d2[1] - d1[1]) <= 1, 'előbukkanó Eltolás oszlop mellett is a helyén marad: %s' % d2)

    # --- újratöltés után
    pg.reload(); pg.wait_for_timeout(400); pg.evaluate(LOAD); pg.wait_for_timeout(300)
    tree('Alapértelmezett változótábla')
    ok(ths(T) == w3, 'újratöltés után is megmarad: %s' % ths(T))
    # --- fejléc helyi menüje
    pg.locator(T + ' thead th').nth(1).click(button='right'); pg.wait_for_timeout(100)
    pg.screenshot(path=f'{out}/cols_03_menu.png')
    pg.click('.ctxmenu button:has-text("Eredeti oszlopszélességek")'); pg.wait_for_timeout(150)
    ok(ths(T) == w0, 'eredeti szélességek visszaállítva: %s' % ths(T))

    # --- párbeszédablak táblázata: a húzás nem zárja be
    pg.evaluate("() => { const t = document.createElement('div'); t.className = 'modal-bg'; t.innerHTML = '<div class=\"modal\"><div class=\"mb\"><table class=\"grid\" id=\"mt\"><thead><tr><th colspan=\"2\">Kettős</th><th>Szöveg</th></tr></thead><tbody><tr><td>a</td><td>b</td><td>c</td></tr></tbody></table></div></div>'; document.body.append(t); }")
    m0 = ths('#mt'); drag('#mt', 'Kettős', 50); m1 = ths('#mt')
    ok(abs(m1[0] - m0[0] - 50) <= 2 and abs(m1[1] - m0[1]) <= 1, 'összevont fejléc is húzható: %s → %s' % (m0, m1))
    ok(not errors, 'nincs JS-hiba: %s' % errors)
    b.close()
print('ÖSSZESEN: %d hiba' % len(fails))
sys.exit(1 if fails else 0)
