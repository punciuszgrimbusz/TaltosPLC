# Tömbök (Studio 0.5.9, fw 0.4.1): Array[alsó..felső] of Elemtípus a DB-ben és az FB/OB interfészében (Static/Temp),
# kezdőértékek elemenként, állandó és változó index (X[3], X[#i]), MOVE_BLK tömbelemekkel, megfigyelés (elemlista),
# tartományon kívüli index → a CPU RUN-ban marad, a művelet elmarad (ENO 0), figyelmeztetés a naplóban.
# Futtatás: python3 tests/ui_arrays.py [kimeneti_mappa]   (előtte: node tools/build.js)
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

PROJECT = r'''() => {
  const T = window.TPLC;
  const p = T.createProject();
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: 'Int', dt2: '', inst: '', pins }, x || {});
  p.tags.push({ name: 'Index', type: 'Int', addr: '%MW100', comment: '' });
  p.blocks.push({ name: 'Adat', type: 'DB', number: 1, vars: [{ name: 'Ertekek', type: 'Int', start: '', comment: '' }, { name: 'Cel', type: 'Array[0..7] of Int', start: '', comment: '' }] });
  p.blocks[0].networks = [
    T.newNetwork([B('MOVE', { IN: '"Adat".Ertekek["Index"]', OUT1: '%MW0' })]),
    T.newNetwork([B('MOVE_BLK', { IN: '"Adat".Ertekek[1]', COUNT: '3', OUT: '"Adat".Cel["Index"]' }), { t: 'O', k: '=', op: '%M4.0' }]),
  ];
  window.TaltosStudio.loadProject(p, '');
}'''

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate(PROJECT); pg.wait_for_timeout(500)

    # DB-szerkesztő: „Array” választásakor lenyíló ablak (elemtípus, határok); Mégse → marad az elemi típus
    pg.click('#tree .ti:has-text("Adat")'); pg.wait_for_timeout(300)
    DBT = lambda: S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].type')
    pg.locator('#editor tbody tr').first.locator('select').select_option('__arr'); pg.wait_for_timeout(200)
    ok(pg.locator('.arr-pop').count() == 1, '„Array” választásakor megnyílik a tömb beállító ablaka')
    pg.screenshot(path=f'{out}/arr_00_pop.png')
    pg.click('.arr-pop .btn:has-text("Mégse")'); pg.wait_for_timeout(200)
    ok(pg.locator('.arr-pop').count() == 0 and DBT() == 'Int', 'Mégse: a típus marad Int')
    pg.locator('#editor tbody tr').first.locator('select').select_option('__arr'); pg.wait_for_timeout(200)
    pg.select_option('.arr-pop .arr-elem', 'Int'); pg.fill('.arr-pop .arr-lo', '5'); pg.fill('.arr-pop .arr-hi', '1'); pg.wait_for_timeout(100)
    ok(pg.locator('.arr-pop .arr-info.err').count() == 1 and pg.locator('.arr-pop .btn.pri').is_disabled(), 'hibás határok: hibaüzenet, az OK tiltva')
    pg.fill('.arr-pop .arr-lo', '1'); pg.fill('.arr-pop .arr-hi', '5'); pg.wait_for_timeout(100)
    ok('5 elem' in pg.locator('.arr-pop .arr-info').text_content(), 'előnézet: 5 elem')
    pg.click('.arr-pop .btn.pri'); pg.wait_for_timeout(300)
    ok(DBT() == 'Array[1..5] of Int', 'a tömb létrejött: Array[1..5] of Int')
    # a típusgomb újra megnyitja; elemtípus-csere
    pg.locator('#editor tbody tr').first.locator('button.arr-type').click(); pg.wait_for_timeout(200)
    ok(pg.locator('.arr-pop').count() == 1 and pg.locator('.arr-pop .arr-lo').input_value() == '1', 'a típusgomb a meglévő beállításokkal nyílik')
    pg.select_option('.arr-pop .arr-elem', 'DInt'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(DBT() == 'Array[1..5] of DInt', 'Enter: elemtípus DInt-re cserélve')
    pg.locator('#editor tbody tr').first.locator('button.arr-type').click(); pg.wait_for_timeout(200)
    pg.select_option('.arr-pop .arr-elem', 'Int'); pg.click('.arr-pop .btn.pri'); pg.wait_for_timeout(300)
    # lenyitás: elemek egyenként, kezdőérték elemenként
    ok(pg.locator('tr.arr-el').count() == 0, 'alapból csukott tömb')
    pg.locator('#editor tbody tr').first.locator('button.arr-tw').click(); pg.wait_for_timeout(300)
    ok(pg.locator('tr.arr-el').count() == 5, 'lenyitva: 5 elemsor')
    ok(pg.locator('tr.arr-el').first.locator('td.arr-iname').text_content() == 'Ertekek[1]', 'elemsor neve: Ertekek[1]')
    for k, val in enumerate(['10', '20', '30', '40', '50']):
        inp = pg.locator('tr.arr-el').nth(k).locator('input')
        inp.fill(val); inp.dispatch_event('change'); pg.wait_for_timeout(150)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].start') == '10; 20; 30; 40; 50', 'a kezdőértékek elemenként: 10; 20; 30; 40; 50')
    inp = pg.locator('tr.arr-el').nth(2).locator('input'); inp.fill(''); inp.dispatch_event('change'); pg.wait_for_timeout(150)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].start') == '10; 20; ; 40; 50', 'egy elem törlése: a helye üres (0)')
    inp = pg.locator('tr.arr-el').nth(2).locator('input'); inp.fill('30'); inp.dispatch_event('change'); pg.wait_for_timeout(150)
    # valódi szerkesztés: mezőből mezőbe kattintás, Tab és Enter (a mentés újrarajzol, a fókusz nem veszhet el)
    el = lambda k: pg.locator('tr.arr-el').nth(k).locator('input')
    el(0).click(); pg.keyboard.press('Control+A'); pg.keyboard.type('11')
    el(1).click(); pg.wait_for_timeout(150)
    ok(S('return document.activeElement && document.activeElement.dataset.fk') and S('return document.activeElement.dataset.fk.endsWith("|1")'), 'kattintás a következő mezőbe: a fókusz ott marad mentés után')
    pg.keyboard.press('Control+A'); pg.keyboard.type('21'); pg.keyboard.press('Tab'); pg.wait_for_timeout(150)
    ok(S('return document.activeElement.dataset.fk || ""').endswith('|2'), 'Tab: a következő elem mezője')
    pg.keyboard.type('31'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    ok(S('return document.activeElement.dataset.fk || ""').endswith('|3'), 'Enter: a következő elem mezője')
    pg.keyboard.type('41'); pg.keyboard.press('Shift+Enter'); pg.wait_for_timeout(150)
    ok(S('return document.activeElement.dataset.fk || ""').endswith('|2'), 'Shift+Enter: az előző elem mezője')
    pg.keyboard.press('Escape'); el(4).click(); pg.wait_for_timeout(150)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].start') == '11; 21; 31; 41; 50', 'gyors gépelés után minden érték elmentve: 11; 21; 31; 41; 50')
    for k, val in enumerate(['10', '20', '30', '40']):
        el(k).fill(val); el(k).dispatch_event('change'); pg.wait_for_timeout(150)
    ok('10; 20; 30' in pg.locator('#editor tbody tr').first.locator('.arr-sum').text_content(), 'a fő sorban az értékek összefoglalója')
    ok(S('return S.compiled && S.compiled.ok') is True, 'a projekt hibátlanul fordul')
    ok(S('return T.compileProject(S.project).minFirmware') == '0.4.1', 'legkisebb firmware: 0.4.1')
    pg.screenshot(path=f'{out}/arr_01_db.png')

    # OB1 interfész: Temp-tömb választható, Input nincs az OB-ban; a rajzon a tömbelem érvényes operandus
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ok(pg.locator('.network[data-net="0"] .opnd.op-bad').count() == 0 and pg.locator('.network[data-net="1"] .opnd.op-bad').count() == 0, 'a tömbelemek érvényes operandusok a rajzon')

    # szimulátor + megfigyelés
    S('S.project.tags[0]; window.TaltosStudio.renderAll()')
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    S('S.sim.vm.mem[2][101] = 2')   # Index = 2
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(500)
    rd = lambda o: S('const c = S.compiled; return T.readOperandValue(S.sim.vm.mem, T.parseOperand(%r, c.symCtx))' % o)
    ok(S('return S.sim.state') == 'RUN', 'szimulátor RUN')
    ok(rd('%MW0') == 20, 'Ertekek["Index" = 2] = 20 (%s)' % rd('%MW0'))
    ok([rd('"Adat".Cel[%d]' % i) for i in range(2, 6)] == [10, 20, 30, 0], 'MOVE_BLK Ertekek[1..3] → Cel[2..4]')
    ok(rd('%M4.0') == 1, 'MOVE_BLK ENO = 1')
    pg.locator('.network[data-net="0"]').screenshot(path=f'{out}/arr_02_mon.png')
    S('S.sim.vm.mem[2][101] = 6'); pg.wait_for_timeout(400)
    ok(rd('%M4.0') == 0 or S('return S.sim.state') != 'RUN', 'Cel[6]-tól 3 elem kilógna → ENO 0')
    pg.click('#tree .ti:has-text("Adat")'); pg.wait_for_timeout(500)
    cell = pg.locator('#editor td[data-dbv="Ertekek"]:not([data-ai])')
    ok(cell.text_content().startswith('10, 20, 30, 40, 50'), 'megfigyelés a DB-ben: az elemek listája (%s)' % cell.text_content())
    ok('[3] 30' in (cell.get_attribute('title') or ''), 'buborék: elemenként, indexszel')
    ok(pg.locator('#editor td[data-dbv="Ertekek"][data-ai="4"]').text_content() == '40', 'lenyitva: elemenkénti megfigyelt érték (Ertekek[4] = 40)')
    pg.screenshot(path=f'{out}/arr_03_db_mon.png')
    # tartományon kívüli index → a CPU RUN-ban marad, figyelmeztetés
    S('S.sim.vm.mem[2][101] = 9'); pg.wait_for_timeout(500)
    ok(S('return S.sim.state') == 'RUN', 'tartományon kívüli index: a szimulátor RUN-ban marad')
    ok(S('return S.sim.vm.idxErrs') > 0 and S('return S.sim.vm.idxLast.ix') == 9, 'a VM számolja a hibás indexeket (utolsó: 9)')
    ok(S('return S.log.some((l) => /tömbindex a tartományon kívül/.test(l.msg))') or pg.locator('.toast:has-text("tömbindex")').count() > 0, 'figyelmeztetés a naplóban / felugró üzenetben')
    pg.screenshot(path=f'{out}/arr_04_index_err.png')

    # FB interfész: Static lehet tömb, Input nem kínál tömböt
    S('window.TaltosStudio.loadProject((() => { const p = T.createProject(); p.blocks.push({ name: "Gep", type: "FB", number: 1, lang: "LAD", iface: { Input: [{ name: "Be", type: "Bool" }], Output: [], InOut: [], Static: [{ name: "Tar", type: "Int" }], Temp: [] }, networks: [T.newNetwork([])] }); return p; })(), "")')
    pg.wait_for_timeout(400)
    pg.click('#tree .ti:has-text("Gep")'); pg.wait_for_timeout(300)
    ok(pg.locator('tr[data-if="Input:0"] select option[value="__arr"]').count() == 0, 'Input paraméter: nincs tömb-opció')
    pg.locator('tr[data-if="Static:0"] select').select_option('__arr'); pg.wait_for_timeout(200)
    pg.fill('.arr-pop .arr-lo', '0'); pg.fill('.arr-pop .arr-hi', '3'); pg.click('.arr-pop .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Gep").iface.Static[0].type') == 'Array[0..3] of Int', 'Static: tömb (Array[0..3] of Int)')
    pg.locator('tr[data-if="Static:0"] button.arr-tw').click(); pg.wait_for_timeout(300)
    ok(pg.locator('tr.arr-el').count() == 4, 'Static tömb lenyitva: 4 elem')
    inp = pg.locator('tr.arr-el').nth(1).locator('input'); inp.fill('7'); inp.dispatch_event('change'); pg.wait_for_timeout(200)
    ok(S('return S.project.blocks.find((b) => b.name === "Gep").iface.Static[0].default') == '; 7', 'Static alapérték elemenként (Tar[1] = 7)')
    pg.screenshot(path=f'{out}/arr_05_fb.png')
    b.close()

print('Konzolhibák:', errors if errors else 'nincs')
if errors: fails.append('konzolhiba')
if fails:
    print('\n%d HIBA' % len(fails)); sys.exit(1)
print('\nTömb UI-teszt: minden rendben.')
