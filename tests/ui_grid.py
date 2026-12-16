# Változótáblák táblázatszerű szerkesztése (Studio 0.6.6): Enter/nyilak, kitöltő fogantyú (BE_1 → BE_2 …), sorok
# másolása/beillesztése, beszúrás fölé/alá, címválasztó (bemenet/kimenet), hierarchikus operandus-választó.
# Futtatás: python3 tests/ui_grid.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    ctx = b.new_context(viewport={'width': 1500, 'height': 1000})
    ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(300)
    S("window.TaltosStudio.mutate(() => { S.project.tags = [{ name: 'BE_1', type: 'Bool', addr: '%I0.0', comment: 'elso' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0', comment: '' }]; })")
    pg.click('#tree .ti:has-text("Alapértelmezett változótábla")'); pg.wait_for_timeout(300)
    tags = lambda: S('return S.project.tags.map((t) => t.name + "=" + t.addr)')
    cell = lambda r, c: f'#editor tr[data-gk="tags"][data-gi="{r}"] [data-c="{c}"]'
    act = lambda: pg.evaluate('() => { const a = document.activeElement; const tr = a && a.closest("tr[data-gk]"); return a && a.dataset.c ? [tr.dataset.gi, a.dataset.c, a.dataset.gm || ""] : null; }')

    # --- Enter kilép, nyilak navigálnak
    pg.click(cell(0, 'comment')); pg.keyboard.type(' bemenet')
    ok(act() == ['0', 'comment', 'edit'], 'kattintás: szerkesztés')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    ok(act() == ['0', 'comment', 'nav'], 'Enter: kilépés a cellából (navigációs mód): %s' % act())
    ok(S('return S.project.tags[0].comment') == 'elso bemenet', 'a megjegyzés elmentve')
    pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft')
    ok(act() == ['0', 'type', 'nav'], 'balra nyíl ×2 → adattípus (a választó értéke nem változik): %s' % act())
    ok(S('return S.project.tags[0].type') == 'Bool', 'a típus nem változott')
    pg.keyboard.press('ArrowDown')
    ok(act() == ['1', 'type', 'nav'], 'le nyíl → következő sor')
    pg.keyboard.press('ArrowLeft'); pg.keyboard.type('Szivattyu'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    ok(tags()[1].startswith('Szivattyu='), 'navigációs módban gépelés felülírja a nevet: %s' % tags())
    pg.keyboard.press('F2'); pg.keyboard.type('X'); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    ok(tags()[1].startswith('Szivattyu=') and act()[2] == 'nav', 'F2 + Esc: elvetés')
    pg.screenshot(path=f'{out}/grid_01_nav.png')

    # --- kitöltő fogantyú: BE_1 → BE_2 … BE_4, a cím is lép
    pg.click(cell(0, 'name')); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    ok(pg.locator('.g-fill').count() == 1, 'a név cellán megjelent a kitöltő fogantyú')
    fb = pg.locator('.g-fill').bounding_box()
    rh = pg.locator(f'#editor tr[data-gk="tags"][data-gi="0"]').bounding_box()['height']
    pg.mouse.move(fb['x'] + 4, fb['y'] + 4); pg.mouse.down()
    pg.mouse.move(fb['x'] + 4, fb['y'] + 4 + rh * 1.5, steps=4)
    pg.mouse.move(fb['x'] + 4, fb['y'] + 4 + rh * 3, steps=4); pg.wait_for_timeout(100)
    ok('BE_2' in pg.locator('.g-fill-label').inner_text() and 'BE_4' in pg.locator('.g-fill-label').inner_text(), 'húzás közben előnézet: ' + pg.locator('.g-fill-label').inner_text())
    pg.screenshot(path=f'{out}/grid_02_fill.png')
    pg.mouse.up(); pg.wait_for_timeout(300)
    ok(tags()[:4] == ['BE_1=%I0.0', 'BE_2=%I0.1', 'BE_3=%I0.2', 'BE_4=%I0.3'], 'sorszámozott másolatok, lépő címmel: %s' % tags())
    ok(S('return S.project.tags[2].comment') == 'elso bemenet', 'a megjegyzés is másolódott')

    # --- sorok kijelölése, másolás / beillesztés
    pg.click(f'#editor tr[data-gk="tags"][data-gi="1"] td.num')
    pg.click(f'#editor tr[data-gk="tags"][data-gi="2"] td.num', modifiers=['Shift'])
    ok(pg.locator('#editor tr.gsel').count() == 2, 'két sor kijelölve (sorszám + Shift)')
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(100)
    clip = pg.evaluate('() => navigator.clipboard.readText()')
    ok(clip.split('\n')[0].split('\t')[:3] == ['BE_2', 'Bool', '%I0.1'], 'a vágólapon tabulátoros sorok (Excelbe is): %r' % clip[:40])
    pg.click(cell(4, 'name')); pg.keyboard.press('Escape'); pg.wait_for_timeout(50)
    pg.keyboard.press('Enter'); pg.keyboard.press('Escape')
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    t = tags()
    ok(len(t) == 7 and t[5].startswith('BE_5=') and t[6].startswith('BE_6='), 'beillesztés az aktuális sor alá, egyedi nevekkel: %s' % t)
    # Excelből érkező szöveg
    pg.evaluate("() => navigator.clipboard.writeText('Lampa_1\\tBool\\t%Q0.3\\tpiros\\nLampa_2\\tBool\\t%Q0.4\\tzold')")
    pg.click(cell(0, 'name')); pg.keyboard.press('Enter'); pg.wait_for_timeout(50)
    pg.keyboard.press('Control+v'); pg.wait_for_timeout(300)
    t = tags()
    ok(t[1] == 'Lampa_1=%Q0.3' and t[2] == 'Lampa_2=%Q0.4', 'táblázatból (Excel) beillesztett sorok: %s' % t[:3])

    # --- beszúrás fölé / alá, törlés
    n0 = len(tags())
    pg.click(cell(0, 'comment')); pg.keyboard.press('Enter'); pg.wait_for_timeout(50)
    pg.keyboard.press('Insert'); pg.wait_for_timeout(300)
    t = tags()
    ok(len(t) == n0 + 1 and t[1].startswith('BE_1='), 'Insert: új sor fölé: %s' % t[:2])
    pg.click(f'#editor tr[data-gk="tags"][data-gi="0"] td.num', button='right'); pg.wait_for_timeout(100)
    ok(pg.locator('.ctxmenu button:has-text("Sor beszúrása alá")').count() == 1, 'jobb klikk: helyi menü (beszúrás fölé/alá, másolás…)')
    pg.screenshot(path=f'{out}/grid_03_menu.png')
    pg.click('.ctxmenu button:has-text("Sor beszúrása alá")'); pg.wait_for_timeout(300)
    ok(len(tags()) == n0 + 2 and tags()[2].startswith('BE_1='), 'beszúrás alá')
    pg.click(f'#editor tr[data-gk="tags"][data-gi="0"] td.num')
    pg.click(f'#editor tr[data-gk="tags"][data-gi="1"] td.num', modifiers=['Shift'])
    pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    ok(len(tags()) == n0 and tags()[0].startswith('BE_1='), 'Delete: a kijelölt sorok törölve')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    ok(len(tags()) == n0 + 2, 'Ctrl+Z navigációs módban: visszavonás')
    pg.keyboard.press('Control+y'); pg.wait_for_timeout(300)

    # --- címválasztó: bemenet / kimenet
    pg.hover(cell(0, 'addr'))
    pg.click('#editor tr[data-gk="tags"][data-gi="0"] .g-dd'); pg.wait_for_timeout(200)
    ok(pg.locator('.addr-pop').count() == 1, 'a cím lenyíló ablaka megnyílt')
    ok(pg.locator('.addr-pop .ap-pin').count() >= 6, 'a PLC bemenetei listázva (%d)' % pg.locator('.addr-pop .ap-pin').count())
    pg.click('.addr-pop [data-area="Q"]'); pg.wait_for_timeout(100)
    ok(pg.locator('.addr-pop .ap-ph').inner_text().lower().startswith('a plc kimenetei'), 'Kimenet választva: a kimeneti lábak')
    pg.screenshot(path=f'{out}/grid_04_addr.png')
    pg.click('.addr-pop .ap-pin[data-addr="%Q0.5"]'); pg.click('.addr-pop .ap-ok'); pg.wait_for_timeout(200)
    ok(S('return S.project.tags[0].addr') == '%Q0.5', 'a cím kimenetre állt: %s' % S('return S.project.tags[0].addr'))
    ok(pg.locator(cell(0, 'addr')).input_value() == '%Q0.5', 'a cella is frissült')

    # --- globális DB: nyilak és kitöltés
    S("window.TaltosStudio.mutate(() => { S.project.blocks.push({ id: 'dbx', type: 'DB', name: 'Adatok', number: 5, vars: [{ name: 'Ertek_01', type: 'Int', start: '3', comment: '' }, { name: 'Kesz', type: 'Bool', start: '', comment: '' }], networks: [] }); })")
    pg.click('#tree .ti:has-text("Adatok")'); pg.wait_for_timeout(300)
    dcell = lambda r, c: f'#editor tr[data-gk="db:dbx"][data-gi="{r}"] [data-c="{c}"]'
    pg.click(dcell(0, 'start')); pg.keyboard.press('Control+a'); pg.keyboard.type('7'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    ok(S('return S.project.blocks.find((b) => b.id === "dbx").vars[0].start') == '7' and act() == ['0', 'start', 'nav'], 'DB: Enter ment és kilép (újrarajzolás után is a cellán marad): %s' % act())
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft')
    ok(act() == ['1', 'name', 'nav'], 'DB: nyilakkal a név cellára: %s' % act())
    pg.keyboard.press('ArrowUp')
    fb = pg.locator('.g-fill').bounding_box()
    pg.mouse.move(fb['x'] + 4, fb['y'] + 4); pg.mouse.down(); pg.mouse.move(fb['x'] + 4, fb['y'] + 4 + rh * 2, steps=5); pg.mouse.up(); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.id === "dbx").vars.map((v) => v.name).join(",")') == 'Ertek_01,Ertek_02,Ertek_03,Kesz', 'DB: kitöltés a nullával kezdődő számozást megtartja')
    pg.screenshot(path=f'{out}/grid_05_db.png')

    # --- FB-interfész: sor beszúrása, nyilak
    S("window.TaltosStudio.mutate(() => { S.project.blocks.push({ id: 'fbx', type: 'FB', name: 'Szelep', number: 3, iface: { Input: [{ name: 'Nyit', type: 'Bool', default: '', comment: '' }], Output: [], InOut: [], Static: [], Temp: [] }, networks: [{ title: '', comment: '', root: { t: 'S', id: 'r1', items: [] } }] }); })")
    pg.click('#tree .ti:has-text("Szelep")'); pg.wait_for_timeout(300)
    icell = '#editor tr[data-gk="if:fbx:Input"][data-gi="0"] [data-c="name"]'
    pg.click(icell); pg.keyboard.press('Enter'); pg.keyboard.press('Insert'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.id === "fbx").iface.Input.length') == 2, 'FB-interfész: Insert új sort szúr be')
    fb = pg.locator('.g-fill').bounding_box()
    pg.mouse.move(fb['x'] + 4, fb['y'] + 4); pg.mouse.down(); pg.mouse.move(fb['x'] + 4, fb['y'] + 4 + rh, steps=4); pg.mouse.up(); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.id === "fbx").iface.Input.length') == 3, 'FB-interfész: kitöltő fogantyú')

    # --- hierarchikus operandus-választó a programban
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    pg.click('.network[data-net="0"] .net-body', position={'x': 5, 'y': 5})
    pg.keyboard.press('Shift+F2'); pg.wait_for_timeout(300)
    ok(pg.locator('.op-dd').count() == 1, 'az operandusmezőn lenyíló gomb')
    ok(pg.locator('.op-suggest').count() == 1, 'üres mezőnél a lista magától nyílik')
    heads = pg.locator('.op-suggest .sg-head').all_inner_texts()
    ok(heads[0].upper().startswith('PLC-V') and heads[-1].upper().startswith('ADATBLOKK'), 'felül a PLC-változók, alul az adatblokkok: %s' % heads)
    ok(pg.locator('.op-suggest .sg-item.folder[data-folder="Adatok"]').count() == 1, 'az adatblokk mappaként látszik')
    ok(pg.locator('.op-suggest .sg-item:has-text("Ertek_02")').count() == 0, 'a DB elemei a felső szinten nem látszanak')
    pg.screenshot(path=f'{out}/grid_06_ops_root.png')
    pg.click('.op-suggest .sg-item.folder[data-folder="Adatok"]'); pg.wait_for_timeout(200)
    ok(pg.locator('.op-editor').input_value() == '"Adatok".', 'belépés az adatblokkba: "Adatok".')
    ok(pg.locator('.op-suggest .sg-item:has-text("Kesz")').count() == 1 and pg.locator('.op-suggest .sg-item:has-text("BE_1")').count() == 0, 'csak a DB elemei látszanak')
    pg.screenshot(path=f'{out}/grid_07_ops_db.png')
    pg.click('.op-suggest .sg-item:has-text("Kesz")'); pg.wait_for_timeout(300)
    ok('Adatok\\".Kesz' in S('return JSON.stringify(S.project.blocks.find((b) => b.name === "Main").networks)'), 'a kiválasztott DB-elem bekerült: "Adatok".Kesz')
    # vissza a felső szintre billentyűzettel
    pg.keyboard.press('Shift+F2'); pg.wait_for_timeout(300)
    pg.keyboard.type('"Adatok".'); pg.wait_for_timeout(100)
    ok(pg.locator('.op-suggest .sg-item.back').count() == 1, 'beírt "DB". → a DB tartalma, vissza-sorral')
    pg.keyboard.press('Backspace'); pg.wait_for_timeout(100)
    ok(pg.locator('.op-suggest .sg-item.folder').count() >= 1 and pg.locator('.op-editor').input_value() == '', 'Backspace: vissza a felső szintre')
    pg.keyboard.type('kes'); pg.wait_for_timeout(100)
    ok(pg.locator('.op-suggest .sg-item:has-text("Kesz")').count() == 1, 'gépeléskor a DB-elemek között is keres')
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape')

    ok(not errors, 'nincs JS-hiba: %s' % errors)
    b.close()
print('ÖSSZESEN: %d hiba' % len(fails))
sys.exit(1 if fails else 0)
