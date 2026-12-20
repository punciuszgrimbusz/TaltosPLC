# A létra-utasítások bővítése (Studio 0.5.8, fw 0.4.0): CALCULATE (képlet, bemenetszám), időzítő-tekercs + "Példány".Q,
# MUX/SWITCH/JMP_LIST (változó lábszám, címke-lábak), OK/NOT_OK, MOVE_BLK, STP a szimulátorban, LAD és FBD rajz.
# Futtatás: python3 tests/ui_instr.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: T.BOX[k].dt || '', dt2: T.BOX[k].dt2 || '', inst: '', pins }, x || {});
  p.tags.push({ name: 'Ugras', type: 'Int', addr: '%MW100', comment: '' }, { name: 'Leall', type: 'Bool', addr: '%M102.0', comment: '' });
  const nets = p.blocks[0].networks;
  nets.push(
    T.newNetwork([B('CALCULATE', { IN1: '6', IN2: '7', OUT: '%MW10' }, { n: 2, expr: '(IN1 + IN2) * 3' })]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Motor"' }, { t: 'O', k: 'TON', inst: 'Kesleltetes', pt: 'T#200ms' }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Kesleltetes".Q' }, { t: 'O', k: '=', op: '%M20.0' }]),
    T.newNetwork([B('MUX', { K: '2', IN0: '10', IN1: '20', IN2: '30', OUT: '%MW12' }, { n: 3 })]),
    T.newNetwork([B('OK', { IN: '%MD30' }), { t: 'O', k: '=', op: '%M20.1' }]),
    T.newNetwork([B('FILL_BLK', { IN: '5', COUNT: '4', OUT: '%MW40' })]),
    T.newNetwork([B('MOVE_BLK', { IN: '%MW40', COUNT: '4', OUT: '%MW50' })]),
    T.newNetwork([B('SWITCH', { K: '"Ugras"', IN0: '1', IN1: '5', DEST0: 'C1', DEST1: 'C2', ELSE: 'C3' }, { n: 2, cmps: ['==', '>='] })]),
    Object.assign(T.newNetwork([B('MOVE', { IN: '1', OUT1: '%MW60' })]), { label: 'C1' }),
    Object.assign(T.newNetwork([B('MOVE', { IN: '2', OUT1: '%MW62' })]), { label: 'C2' }),
    Object.assign(T.newNetwork([B('MOVE', { IN: '3', OUT1: '%MW64' })]), { label: 'C3' }),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Leall"' }, B('STP', {})]),
  );
  window.TaltosStudio.loadProject(p, '');
}'''

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate(PROJECT); pg.wait_for_timeout(500)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)

    st = S('const c = T.compileProject(S.project); return { ok: c.ok, err: c.errors.map((e) => e.msg), fw: c.minFirmware }')
    ok(st['ok'], 'a próbaprojekt hibátlanul fordul ' + str(st['err'][:3]))
    ok(st['fw'] == '0.4.0', 'legkisebb firmware: 0.4.0 (%s)' % st['fw'])

    # rajz: CALCULATE képlete, MUX IN2, SWITCH >= címke, címke-lábak nem „hibás operandus”-ként
    N = lambda i: f'.network[data-net="{i}"]'
    ok(pg.locator(f'{N(2)} .calc-expr').count() == 1 and 'OUT := (IN1 + IN2) * 3' in pg.locator(f'{N(2)} .calc-expr').text_content(), 'CALCULATE: a képlet a dobozban látszik')
    ok(pg.locator(f'{N(5)} .pin-n:text-is("IN2")').count() == 1, 'MUX: 3 bemenet (IN2 lába látszik)')
    ok(pg.locator(f'{N(9)} .pin-n:text-is(">=")').count() == 1 and pg.locator(f'{N(9)} .op-bad').count() == 0, 'SWITCH: ">=" összehasonlítás, a címke-lábak nem hibásak')
    ok(pg.locator(f'{N(3)} .sym-t:text-is("TON")').count() == 1 and '"Kesleltetes"' in pg.locator(f'{N(3)} svg').first.text_content(), 'időzítő-tekercs: TON felirat és a példány neve')
    ok(pg.locator(f'{N(4)} .opnd.op-bad').count() == 0, '"Kesleltetes".Q érvényes operandus')
    pg.locator(N(2)).screenshot(path=f'{out}/instr_01_calc.png')
    pg.locator(N(9)).screenshot(path=f'{out}/instr_02_switch.png')

    # tulajdonságok: CALCULATE bemenetszám és képlet
    pg.locator(f'{N(2)} .elem.box').first.click(position={'x': 120, 'y': 30}); pg.wait_for_timeout(200)
    S('S.insp = "props"; window.TaltosStudio.renderAll()'); pg.wait_for_timeout(300)
    vp = pg.locator('[data-varpins]')
    ok(vp.count() == 1, 'CALCULATE tulajdonságai: bemenetek száma mező')
    if vp.count():
        vp.fill('3'); vp.dispatch_event('change'); pg.wait_for_timeout(300)
        ok(pg.locator(f'{N(2)} .pin-n:text-is("IN3")').count() == 1, 'bemenetek száma 3 → IN3 láb megjelent')
        ex = pg.locator('[data-expr]')
        ex.fill('(IN1 + IN2) * 3 - IN3'); ex.dispatch_event('change'); pg.wait_for_timeout(300)
        S('const el = S.project.blocks[0].networks[2].root.items[0]; el.pins.IN3 = "4"; window.TaltosStudio.renderAll()')
        pg.wait_for_timeout(200)
        ex = pg.locator('[data-expr]')
        ex.fill('(IN1 + IN2 *'); ex.dispatch_event('change'); pg.wait_for_timeout(300)
        ok(pg.locator('.props .err').count() == 1, 'hibás képlet: hibaüzenet a tulajdonságoknál')
        ex = pg.locator('[data-expr]')
        ex.fill('(IN1 + IN2) * 3 - IN3'); ex.dispatch_event('change'); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{out}/instr_03_props.png')

    # időzítő-tekercs a katalógusból: automatikus példánynév
    pg.click('.drop-new'); pg.wait_for_timeout(200)
    nn = pg.locator('.network').count() - 1
    pg.locator('#cards .ci:has-text("-(TOF)-")').first.drag_to(pg.locator(f'{N(nn)} .empty-slot').first); pg.wait_for_timeout(300)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)   # Hívási beállítások: OK
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    coil = S('const it = S.project.blocks[0].networks[%d].root.items[0]; return it && { k: it.k, inst: it.inst, pt: it.pt }' % nn)
    ok(coil and coil['k'] == 'TOF' and coil['inst'], '-(TOF)- a katalógusból, példánynév: %s' % (coil and coil['inst']))
    S('S.project.blocks[0].networks.splice(%d, 1); window.TaltosStudio.renderAll()' % nn); pg.wait_for_timeout(200)

    # szimulátor
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    S('S.sim.vm.mem[2][101] = 5')   # "Ugras" = 5 → SWITCH: 5 >= 5 → C2
    pg.click('.cards-tabs button:nth-child(2)')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(500)
    rd = lambda o: S('const c = S.compiled; return T.readOperandValue(S.sim.vm.mem, T.parseOperand(%r, c.symCtx))' % o)
    ok(S('return S.sim.state') == 'RUN', 'szimulátor RUN')
    ok(rd('%MW10') == 35, 'CALCULATE (6 + 7) * 3 − 4 = %s' % rd('%MW10'))
    ok(rd('%MW12') == 30, 'MUX K = 2 → 30 (%s)' % rd('%MW12'))
    ok(rd('%MW56') == 5 and rd('%MW50') == 5, 'FILL_BLK + MOVE_BLK: %%MW50..56 = 5')
    ok(rd('%MW62') == 2 and rd('%MW60') == 0, 'SWITCH: K = 5 ≥ 5 → C2 (C1 kimarad)')
    ok(rd('%M20.1') == 1, 'OK: a 0,0 érvényes Real')
    pg.click('button.sw[data-io="%I0.0"]'); pg.wait_for_timeout(150); pg.click('button.sw[data-io="%I0.0"]')
    pg.wait_for_timeout(800)
    ok(rd('%M20.0') == 1, 'TON tekercs: 200 ms után "Kesleltetes".Q = 1')
    pg.locator(N(3)).screenshot(path=f'{out}/instr_04_coil_mon.png')
    pg.locator(N(2)).screenshot(path=f'{out}/instr_05_calc_mon.png')
    # FBD nézet
    pg.click('.seg button:nth-child(2)'); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/instr_06_fbd.png')
    ok(pg.locator(f'{N(2)} .calc-expr').count() == 1 and pg.locator(f'{N(6)} .elem').count() >= 1, 'FBD: CALCULATE és OK is kirajzolódik')
    pg.click('.seg button:nth-child(1)'); pg.wait_for_timeout(300)
    # STP → STOP
    S('S.sim.vm.mem[2][102] = 1'); pg.wait_for_timeout(400)
    ok(S('return S.sim.state') == 'STOP', 'STP utasítás: a szimulátor STOP állapotba vált')
    b.close()

print('Konzolhibák:', errors if errors else 'nincs')
if errors: fails.append('konzolhiba')
if fails:
    print('\n%d HIBA' % len(fails)); sys.exit(1)
print('\nUtasítás-bővítés UI-teszt: minden rendben.')
