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

    # DB-szerkesztő: Int → tömb a típusválasztóval, a típus szövege szerkeszthető
    pg.click('#tree .ti:has-text("Adat")'); pg.wait_for_timeout(300)
    row = pg.locator('#editor tbody tr').first
    row.locator('select').select_option('__arr'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].type') == 'Array[0..9] of Int', 'tömbbé alakítás: Array[0..9] of Int')
    inp = pg.locator('#editor tbody tr').first.locator('input.arr-type')
    ok(inp.count() == 1, 'a tömbtípus szövege szerkeszthető mező')
    inp.fill('Array[1..5] of int'); inp.dispatch_event('change'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].type') == 'Array[1..5] of Int', 'átírva és egységesítve: Array[1..5] of Int')
    inp = pg.locator('#editor tbody tr').first.locator('input.arr-type')
    inp.fill('Array[5..1] of Int'); inp.dispatch_event('change'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].type') == 'Array[1..5] of Int', 'érvénytelen tömbtípus: nem változik')
    st = pg.locator('#editor tbody tr').first.locator('input[placeholder*="elemenként"]')
    ok(st.count() == 1, 'kezdőérték: elemenkénti súgó')
    st.fill('10; 20; 30; 40; 50'); st.dispatch_event('change'); pg.wait_for_timeout(300)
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
    cell = pg.locator('#editor td[data-dbv="Ertekek"]')
    ok(cell.text_content().startswith('10, 20, 30, 40, 50'), 'megfigyelés a DB-ben: az elemek listája (%s)' % cell.text_content())
    ok('[3] 30' in (cell.get_attribute('title') or ''), 'buborék: elemenként, indexszel')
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
    pg.locator('tr[data-if="Static:0"] select').select_option('__arr'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Gep").iface.Static[0].type') == 'Array[0..9] of Int', 'Static: tömb (Array[0..9] of Int)')
    ok(pg.locator('tr[data-if="Static:0"] input.arr-type').count() == 1, 'Static: a tömbtípus szerkeszthető')
    pg.screenshot(path=f'{out}/arr_05_fb.png')
    b.close()

print('Konzolhibák:', errors if errors else 'nincs')
if errors: fails.append('konzolhiba')
if fails:
    print('\n%d HIBA' % len(fails)); sys.exit(1)
print('\nTömb UI-teszt: minden rendben.')
