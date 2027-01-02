# TIA-szerű szerkesztés tesztje: operandus-választó lista, doboz-bemenet elé logika (bal sín / megcsapolás),
# ág húzása két pont között és az ág végének áthelyezése, kényszerítés a szerkesztőből, 2s → T#2s, tizedesvessző.
# Futtatás: python3 tests/ui_tia.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
def mdrag(pg, a, b):
    x0, y0 = center(a); x1, y1 = center(b)
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 8, y0 + 8, steps=3); pg.mouse.move(x1, y1, steps=8); pg.mouse.up(); pg.wait_for_timeout(350)
def info(pg): return pg.inner_text('#insp').replace('\n', ' ')

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)

    # --- 1. ág húzása két pont között (2. hálózat: Motor érintkező köré) ---
    N = '.network[data-net="1"]'
    root = pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    mdrag(pg, pg.locator(f'{N} [data-slot="{root}|0"]:not(.rail-slot)'), pg.locator(f'{N} [data-slot="{root}|1"]:not(.rail-slot)'))
    ok(pg.locator('.op-editor').count() == 1, 'ág húzása: új érintkező, szerkesztő nyitva')
    ok(pg.locator('.op-suggest .sg-item').count() > 0, 'operandus-választó lista megjelent')
    pg.keyboard.type('sta'); pg.wait_for_timeout(150)
    names = [x.inner_text() for x in pg.locator('.op-suggest .sg-name').all()]
    ok('"Start"' in names, 'a lista név szerint szűr ("sta" → "Start")')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(pg.locator(f'{N} .par-hit').count() == 1, 'párhuzamos ág létrejött')
    pg.hover(N)
    mdrag(pg, pg.locator(f'{N} [data-bh$="|R"]').first, pg.locator(f'{N} [data-slot="{root}|2"]:not(.rail-slot)'))
    ok('Fordítás rendben' in info(pg), 'ág vége a TON utánra húzva, fordul')
    pg.mouse.move(5, 5); pg.locator(N).screenshot(path=f'{out}/tia_01_ag.png')

    # --- 2. SR doboz R1 bemenete elé logika ---
    pg.click('.drop-new'); pg.wait_for_timeout(200)
    n = pg.locator('.network').count() - 1
    N = f'.network[data-net="{n}"]'
    pg.locator('#cards .ci:has-text("Set/reset")').first.drag_to(pg.locator(f'{N} .empty-slot').first); pg.wait_for_timeout(300)
    pg.keyboard.type('Lampa'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').first.drag_to(pg.locator(f'{N} [data-slot$="|0"]:not(.rail-slot)').first, force=True); pg.wait_for_timeout(400)   # magára a sínre ejtve új áramút lenne
    pg.keyboard.type('Start'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').first.drag_to(pg.locator(f'{N} [data-slot$="|1"]:not(.rail-slot)').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Motor'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('.fav').nth(1).drag_to(pg.locator(f'{N} [data-pinslot$="|R1"]').first, force=True); pg.wait_for_timeout(400)
    ok(pg.locator('.op-editor').count() == 1, 'érintkező a doboz R1 bemenete elé, szerkesztő nyitva')
    pg.keyboard.type('Stop'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok('Fordítás rendben' in info(pg), 'SR + R1 logika (bal sínről) fordul')
    pg.mouse.move(5, 5); pg.locator(N).screenshot(path=f'{out}/tia_02_bemenet_sin.png')
    root = pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    pg.hover(N)
    mdrag(pg, pg.locator(f'{N} [data-bh^="tap|"]').first, pg.locator(f'{N} [data-slot="{root}|1"]:not(.rail-slot)'))
    ok('Fordítás rendben' in info(pg), 'bemenet forrása áthúzva a két érintkező közé, fordul')
    ok(pg.locator(f'{N} circle.dot').count() >= 1, 'csomópont-pötty a megcsapolásnál')

    # --- 3. letöltés, megfigyelés, kényszerítés a szerkesztőből ---
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(300)
    start = pg.locator(f'{N} .elem.contact').first
    start.click(button='right'); pg.wait_for_timeout(200)
    ok(pg.locator('.ctxmenu button:has-text("Kényszerítés 1-re")').count() == 1, 'jobb klikk: kényszerítés menü')
    pg.click('.ctxmenu button:has-text("Kényszerítés 1-re")'); pg.wait_for_timeout(500)
    ok(pg.locator(f'{N} .force-mark').count() >= 1, 'kényszerített bit piros F jellel')
    pg.mouse.move(5, 5); pg.wait_for_timeout(300)
    pg.locator(N).screenshot(path=f'{out}/tia_03_kenyszerites.png')
    start.click(button='right'); pg.wait_for_timeout(200)
    pg.click('.ctxmenu button:has-text("Kényszerítés megszüntetése")'); pg.wait_for_timeout(400)
    ok(pg.locator(f'{N} .force-mark').count() == 0, 'kényszerítés megszüntetve')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(200)

    # --- 3b. nyitott leágazás (TIA „ág nyitása”) ---
    # a) a sínről: CTU, rajta CU érintkező; leágazás a sínről (kedvencekből), rá érintkező, a vége a CTU R bemenetére
    pg.click('.drop-new'); pg.wait_for_timeout(200)
    n2 = pg.locator('.network').count() - 1
    M = f'.network[data-net="{n2}"]'
    pg.locator('#cards .ci:has-text("Felfelé számláló")').first.drag_to(pg.locator(f'{M} .empty-slot').first); pg.wait_for_timeout(300)
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)   # Hívási beállítások: egyszeres példány
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    pg.locator(f'{M} [data-op$="|pin:PV"]').first.click(); pg.wait_for_timeout(150)
    pg.keyboard.type('10'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.locator('.fav').first.drag_to(pg.locator(f'{M} [data-slot$="|0"]:not(.rail-slot)').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Start'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    mroot = pg.locator(f'{M} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    pg.locator('.fav[title^="Leágazás"]').first.drag_to(pg.locator(f'{M} [data-slot="{mroot}|0"]:not(.rail-slot)'), force=True); pg.wait_for_timeout(400)
    ok(pg.locator(f'{M} [data-bh^="open|"]').count() == 1, 'leágazás nyitva a sínről (kedvencekből húzva)')
    pg.locator('.fav').first.drag_to(pg.locator(f'{M} .empty-slot').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Stop'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok('nincs bekötve' in info(pg), 'bekötetlen leágazás: érthető hibaüzenet')
    pg.mouse.move(5, 5); pg.locator(M).screenshot(path=f'{out}/tia_05_leagazas_nyitott.png')
    pg.hover(M)
    mdrag(pg, pg.locator(f'{M} [data-bh^="open|"]').first, pg.locator(f'{M} [data-pinslot$="|R"]').first)
    ok('Fordítás rendben' in info(pg), 'leágazás vége a CTU R bemenetére húzva, fordul')
    ok(pg.locator(f'{M} [data-bh^="tap|"]').count() == 1, 'az R bemenet logikája lett (sínről)')
    pg.mouse.move(5, 5); pg.locator(M).screenshot(path=f'{out}/tia_06_leagazas_R.png')
    # b) pontból lefelé húzva (1. hálózat, a Start/Motor blokk után), vége a Stop utánra
    O = '.network[data-net="0"]'
    pg.locator(O).scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    oroot = pg.locator(f'{O} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    x0, y0 = center(pg.locator(f'{O} [data-slot="{oroot}|1"]:not(.rail-slot)'))
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 4, y0 + 10, steps=3); pg.mouse.move(x0 + 10, y0 + 80, steps=6); pg.mouse.up(); pg.wait_for_timeout(350)
    ok(pg.locator(f'{O} [data-bh^="open|"]').count() == 1, 'pontból lefelé húzva leágazás nyílt')
    pg.locator('.fav').first.drag_to(pg.locator(f'{O} .empty-slot').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Lampa'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    stop = pg.locator(f'{O} .elem.contact:has-text("Stop")').first.bounding_box()
    tgt = None
    for sl in pg.locator(f'{O} [data-slot]').all():
        bb = sl.bounding_box()
        if abs(bb['x'] + bb['width'] / 2 - (stop['x'] + stop['width'])) < 14 and abs(bb['y'] - stop['y']) < 60: tgt = sl
    pg.hover(O)
    mdrag(pg, pg.locator(f'{O} [data-bh^="open|"]').first, tgt)
    ok('Fordítás rendben' in info(pg) and pg.locator(f'{O} [data-bh^="open|"]').count() == 0, 'leágazás vége a Stop utánra húzva → zárt ág')
    pg.mouse.move(5, 5); pg.locator(O).screenshot(path=f'{out}/tia_07_leagazas_zart.png')

    # --- 4. 2s → T#2s és tizedesvessző ---
    pt = pg.locator('.network[data-net="1"] [data-op$="|pin:PT"]').first
    pt.click(); pg.wait_for_timeout(200)
    pg.keyboard.press('Control+a'); pg.keyboard.type('1,5s'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok('T#1s500ms' in (pg.locator('.network[data-net="1"] [data-op$="|pin:PT"]').first.text_content() or ''), '„1,5s” → T#1s500ms')
    pg.click('button:text-is("FBD")'); pg.wait_for_timeout(400)
    pg.locator(N).screenshot(path=f'{out}/tia_04_fbd.png')
    ok('nem ábrázolható' not in pg.inner_text(N), 'FBD nézet: a bemenet-logika kapukkal rajzolódik')
    pg.click('button:text-is("LAD")'); pg.wait_for_timeout(200)

    # --- 5. globális DB változója kontaktuson (a listából választva ne legyen belőle PLC-változó) ---
    pg.click('#tree .ti:has-text("Új blokk hozzáadása")'); pg.wait_for_timeout(200)
    pg.click('.blk-card[data-t="DB"]'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    nv = pg.locator('#editor tr.new input'); nv.fill('Számláló'); nv.press('Enter'); pg.wait_for_timeout(250)
    ok(pg.locator('#editor tbody tr:nth-child(1) select').first.input_value() == 'Bool', 'új DB-változó alapból Bool')
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ntags = len(pg.evaluate('window.TaltosStudio.S.project.tags'))
    pg.locator('.network[data-net="1"]').scroll_into_view_if_needed()
    pg.locator('.fav').first.drag_to(pg.locator('.network[data-net="1"] [data-slot]:not(.rail-slot)').first, force=True); pg.wait_for_timeout(400)
    pg.keyboard.type('Száml'); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    ok(pg.locator('.modal').count() == 0, 'DB-változó a listából: nincs „Változó definiálása” ablak')
    ok(len(pg.evaluate('window.TaltosStudio.S.project.tags')) == ntags, 'nem jött létre PLC-változó')
    gdb = pg.evaluate('window.TaltosStudio.S.project.blocks.filter((b) => b.type === "DB" && !b.instanceOf).pop().name')
    ok(pg.locator('.network[data-net="1"] .opnd:has-text("%s")' % gdb).count() >= 1, 'a kontaktus a "%s".Számláló változót kapta' % gdb)

    # --- 6. CTU DInt-tel: DInt változó a CV-re → a doboz magától DInt lesz ---
    pg.evaluate('''(() => { const S = window.TaltosStudio.S; S.project.tags.push({ name: 'Darab32', type: 'DInt', addr: '%MD40', comment: '' }); window.TaltosStudio.renderAll(); })()''')
    C = f'.network[data-net="{n2}"]'
    pg.locator(C).scroll_into_view_if_needed()
    pg.locator(f'{C} [data-op$="|pin:CV"]').first.click(); pg.wait_for_timeout(150)
    pg.keyboard.type('Darab32'); pg.keyboard.press('Escape'); pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    dts = pg.evaluate('''(() => { const S = window.TaltosStudio.S, T = window.TaltosStudio.T; const o = []; T.walk(S.project.blocks[0].networks[%d].root, (x) => { if (x.k === 'CTU') o.push(x.dt); }); return o; })()''' % n2)
    ok(dts == ['DInt'], 'CTU magától DInt-re váltott a DInt változó miatt (%s)' % dts)
    ok('típuseltérés' not in info(pg), 'nincs típuseltérés-hiba')
    b.close()

ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
