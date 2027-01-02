# Lerakott elemek húzása (áthelyezés, Ctrl = másolás), csomópont kijelölése és célzott beillesztés,
# rendszer- és órajel-memória az eszközkonfigurációban.
# Futtatás: python3 tests/ui_move.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
def mdrag(pg, a, b, ctrl=False):
    x0, y0 = center(a); x1, y1 = center(b)
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 8, y0 + 8, steps=3)
    if ctrl: pg.keyboard.down('Control')
    pg.mouse.move(x1, y1, steps=8); pg.mouse.up()
    if ctrl: pg.keyboard.up('Control')
    pg.wait_for_timeout(350)
def ops(pg, n):  # az n. hálózat gyökérsorának elemei
    return pg.evaluate('''(n) => { const S = window.TaltosStudio.S; const r = S.project.blocks[0].networks[n].root;
      return r.items.map((x) => x.t === 'P' ? 'P' : (x.op || x.k).replace(/"/g, '')); }''', n)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
    N = '.network[data-net="1"]'
    root = lambda: pg.locator(f'{N} [data-slot]').last.get_attribute('data-slot').split('|')[0]
    ok(ops(pg, 1) == ['Motor', 'TON', 'Lampa'], 'kiinduló sor: %s' % ops(pg, 1))

    # 1. Motor érintkező áthúzása a TON után
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{N} [data-slot="{root()}|2"]:not(.rail-slot)'))
    ok(ops(pg, 1) == ['TON', 'Motor', 'Lampa'], 'áthelyezés a TON utánra: %s' % ops(pg, 1))
    # 2. Ctrl-lal húzva: másolat a sor elejére
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{N} [data-slot="{root()}|0"]:not(.rail-slot)'), ctrl=True)
    ok(ops(pg, 1) == ['Motor', 'TON', 'Motor', 'Lampa'], 'Ctrl-lal másolás a sor elejére: %s' % ops(pg, 1))
    # 3. áthúzás másik hálózatba (1. hálózat elejére)
    # az 1. hálózat párhuzamos ággal kezdődik: előtte a sín van, külön pont nincs – a cél a P utáni pont
    O = '.network[data-net="0"]'
    oroot = pg.locator(f'{O} .rail-slot').get_attribute('data-slot').split('|')[0]
    ok(pg.locator(f'{O} [data-slot="{oroot}|0"]:not(.rail-slot)').count() == 0, 'a sínről induló ágak előtt nincs fölösleges pont')
    mdrag(pg, pg.locator(f'{N} .elem.contact').first, pg.locator(f'{O} [data-slot="{oroot}|1"]:not(.rail-slot)'))
    ok(ops(pg, 0)[:2] == ['P', 'Motor'] and ops(pg, 1) == ['TON', 'Motor', 'Lampa'], 'áthelyezés másik hálózatba')
    pg.locator(N).screenshot(path=f'{out}/move_01.png')

    # 4. csomópont kijelölése + Ctrl+C / Ctrl+V célzottan
    pg.locator(f'{N} .elem.contact').first.click(); pg.wait_for_timeout(150)
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(100)
    pg.locator(f'{N} [data-slot="{root()}|0"]:not(.rail-slot)').click(); pg.wait_for_timeout(150)
    ok(pg.locator(f'{N} .slot.picked').count() == 1, 'a csomópont kijelölve (kiemelve)')
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    ok(ops(pg, 1) == ['Motor', 'TON', 'Motor', 'Lampa'], 'Ctrl+V a kijelölt pontra: %s' % ops(pg, 1))
    # 5. jobb klikk a ponton → Tekercs ide
    pg.locator(f'{N} [data-slot="{root()}|4"]:not(.rail-slot)').click(button='right'); pg.wait_for_timeout(150)
    ok(pg.locator('.ctxmenu button:has-text("Beillesztés ide")').count() == 1, 'jobb klikk a ponton: helyi menü')
    pg.click('.ctxmenu button:has-text("Tekercs ide")'); pg.wait_for_timeout(300)
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    ok(len(ops(pg, 1)) == 5 and ops(pg, 1)[4] == '=', 'tekercs a kijelölt pontra (párhuzamos kimenet helyett a sor végére): %s' % ops(pg, 1))
    pg.locator(N).screenshot(path=f'{out}/move_02.png')

    # 5b. beszúrási jel: kijelölt pontnál kék „ide” jel + állapotsor
    pg.locator(f'{N} [data-slot="{root()}|1"]:not(.rail-slot)').click(); pg.wait_for_timeout(250)
    ok(pg.locator(f'{N} .pick-mark').count() == 1, 'kijelölt pont: látható „ide” jel')
    ok('Beszúrás' in pg.inner_text('#status'), 'állapotsor jelzi a beszúrási pontot')
    pg.mouse.move(5, 5); pg.locator(N).screenshot(path=f'{out}/move_04_ide.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.locator(f'{N} .pick-mark').count() == 0, 'Esc: beszúrási pont megszüntetve')
    # 5c. lasszó: üres helyről húzott téglalap az első két elem köré
    bb = pg.locator(f'{N} .net-body').bounding_box()
    e1 = pg.locator(f'{N} .elem-bg').nth(0).bounding_box(); e2 = pg.locator(f'{N} .elem-bg').nth(1).bounding_box()
    x0, y0 = e1['x'] + 6, e1['y'] + e1['height'] + 14
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x0 + 10, y0 - 10, steps=3)
    pg.mouse.move(e2['x'] + e2['width'] + 4, e1['y'] - 8, steps=8); pg.mouse.up(); pg.wait_for_timeout(300)
    nsel = pg.evaluate('window.TaltosStudio.S.sel.ids.length')
    ok(nsel == 2, 'lasszó: 2 elem kijelölve (%d)' % nsel)
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(100)
    pg.locator(f'{N} [data-slot]:not(.rail-slot)').last.click(); pg.wait_for_timeout(150)
    before = len(ops(pg, 1))
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    ok(len(ops(pg, 1)) == before + 2, 'a kijelölt 2 elem beillesztve a kijelölt pontra')

    # 5d. új leágazásnál is megjelenik az „ide” jel, és a Shift+F2 oda szúr be
    pg.locator('.fav[title^="Leágazás"]').first.drag_to(pg.locator(f'{N} [data-slot="{root()}|1"]:not(.rail-slot)'), force=True); pg.wait_for_timeout(400)
    ok(pg.locator(f'{N} .pick-mark').count() == 1, 'új leágazás: „ide” jel az üres helyén')
    pg.locator(N).screenshot(path=f'{out}/move_05_leagazas_ide.png')
    pg.mouse.move(5, 5); pg.keyboard.press('Shift+F2'); pg.wait_for_timeout(400)
    brs = pg.evaluate('''() => { const r = window.TaltosStudio.S.project.blocks[0].networks[1].root; const o = []; r.items.forEach((x) => { if (x.t === 'P') x.branches.forEach((b) => { if (b.open) o.push(b.items.length); }); }); return o; }''')
    ok(brs == [1], 'Shift+F2 a leágazásba szúrt be (%s)' % brs)

    # 5e. leágazás törlése: üres leágazás kijelölt pontja + Del; zárt ág jobb klikkel a függőleges vonalon
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.locator('.fav[title^="Leágazás"]').first.drag_to(pg.locator(f'{N} [data-slot="{root()}|1"]:not(.rail-slot)'), force=True); pg.wait_for_timeout(400)
    n_open = lambda: pg.evaluate('''() => { let n = 0; const sc = (s) => s.items.forEach((x) => { if (x.t === 'P') x.branches.forEach((b) => { if (b.open) n++; sc(b); }); }); sc(window.TaltosStudio.S.project.blocks[0].networks[1].root); return n; }''')
    before = n_open()
    pg.mouse.move(5, 5); pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    ok(n_open() == before - 1, 'üres leágazás törölve Del-lel (%d → %d)' % (before, n_open()))
    nb = lambda: pg.evaluate('''() => window.TaltosStudio.S.project.blocks[0].networks[0].root.items.filter((x) => x.t === 'P').length''')
    pb = nb()
    pg.locator('.network[data-net="0"] .par-hit').first.click(button='right'); pg.wait_for_timeout(200)
    ok(pg.locator('.ctxmenu button:has-text("2. ág törlése")').count() == 1, 'jobb klikk az ág vonalán: „2. ág törlése”')
    pg.click('.ctxmenu button:has-text("2. ág törlése")'); pg.wait_for_timeout(300)
    ok(nb() == pb - 1, 'zárt ág törölve, a felső ág megmaradt')
    # 5f. P érintkező: élbit nem kell (halvány „auto”), fordul
    pg.click('.drop-new'); pg.wait_for_timeout(200)
    nn = pg.locator('.network').count() - 1
    pg.locator('#cards .ci:has-text("Operandus felfutó éle")').first.drag_to(pg.locator(f'.network[data-net="{nn}"] .empty-slot').first); pg.wait_for_timeout(300)
    pg.keyboard.type('Start'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(pg.locator(f'.network[data-net="{nn}"] .op-auto').count() == 1 and pg.locator(f'.network[data-net="{nn}"] .op-missing').count() == 0, 'P érintkező: élbit „auto”, nincs piros hiányjel')
    pg.locator(f'.network[data-net="{nn}"]').screenshot(path=f'{out}/move_06_pelbit.png')

    # 6. rendszer- és órajel-memória
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.locator('[data-sysen="sys"]').check(); pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.locator('[data-sysen="clk"]').check(); pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    names = [t['name'] for t in pg.evaluate('window.TaltosStudio.S.project.tags')]
    ok('FirstScan' in names and 'Clock_1Hz' in names, 'FirstScan, Clock_1Hz … felvéve a PLC-változók közé')
    pg.locator('.syscard:not(#retain-card):not(#modbus-card):not(#comm-card):not(#netif-card):not(#clock-card):not(#ext-card)').screenshot(path=f'{out}/move_03_sysmem.png')
    # 0.5.5: automatikus címzés – saját változó az órajel-bájtra → az órajel-memória magától szabad bájtra kerül, a változói követik
    cb = pg.evaluate('window.TaltosStudio.S.project.device.clockMem.byte')
    pg.evaluate('(b) => { const st = window.TaltosStudio; st.mutate(() => { st.S.project.tags.push({ name: "Sajat_bajt", type: "Byte", addr: "%MB" + b, comment: "" }); }); st.renderAll(); }', cb); pg.wait_for_timeout(300)
    r = pg.evaluate('(() => { const p = window.TaltosStudio.S.project; return [p.device.clockMem.byte, p.device.sysMem.byte, p.tags.find((t) => t.name === "Clock_1Hz").addr, window.TaltosStudio.S.compiled.errors.filter((e) => e.where === "device").length]; })()')
    ok(r[0] != cb and r[0] != r[1] and r[2] == '%%M%d.5' % r[0] and r[3] == 0, 'ütköző változó → órajel-memória automatikusan áthelyezve, a Clock_1Hz követi ' + str(r) + ' (volt MB%d)' % cb)

    # 7. bemeneti szűrés és remanens adatok (0.2.6)
    ok(pg.locator('select.filt').count() >= 1 and pg.locator('select.filt').first.input_value() == '6.4', 'DI szűrés oszlop, alapérték 6,4 ms')
    pg.locator('select.filt').first.select_option('20'); pg.wait_for_timeout(300)
    ok(pg.evaluate('window.TaltosStudio.S.project.device.pins.find((p) => p.kind === "DI").filter') == 20, 'szűrési idő beállítva (20 ms)')
    pg.fill('#retain-m', '8'); pg.locator('#retain-m').press('Enter'); pg.wait_for_timeout(300)
    ok(pg.evaluate('window.TaltosStudio.S.project.device.retainM') == 8, 'remanens M-bájtok: 8')
    pg.locator('#retain-card').screenshot(path=f'{out}/move_07_retain.png')
    # 8. ADS1115 0–10 V analóg bemenet
    pg.click('[data-extadd=ai]'); pg.wait_for_timeout(300)
    ok(pg.locator('select.aix-sel').count() == 4 and pg.locator('#i2c-sda').count() == 1, 'ADS1115-modul (4 csatorna) felvéve, I2C lábak láthatók')
    ok(pg.locator('#i2c-sda').input_value() == '22' and pg.locator('#i2c-scl').input_value() == '23', 'I2C alap: SDA GPIO22, SCL GPIO23')
    res = pg.evaluate('(() => { const c = window.TPLC.compileProject(JSON.parse(JSON.stringify(window.TaltosStudio.S.project))); return [c.errors.filter((e) => e.where === "device").length, c.minFirmware]; })()')
    ok(res[0] == 0 and res[1] in ('0.2.7', '0.14.0'), 'eszközkonfiguráció hibátlan, minFirmware 0.2.7 (látható időzítő-példánnyal 0.14.0) ' + str(res))
    pg.locator('.devwrap').screenshot(path=f'{out}/move_08_device.png')
    b.close()

ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
