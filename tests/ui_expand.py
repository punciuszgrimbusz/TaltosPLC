# Bővíthető be- és kimenetek (Studio 0.7.0, fw 0.5.1 – TIA „Insert input / Insert output”):
# ADD/MUL/MIN/MAX/AND/OR/XOR több bemenettel, MOVE több kimenettel, MUX/DEMUX lábbeszúrás és -törlés (átszámozás),
# a csillag-jel kattintása, jobb klikkes menü, SR R1 elé VAGY-feltétel, FBD ÉS/VAGY kapu bővítése, szimulátor.
# Futtatás: python3 tests/ui_expand.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
  const nets = p.blocks[0].networks;
  nets.length = 0;
  nets.push(
    T.newNetwork([B('ADD', { IN1: '5', IN2: '6', OUT: '%MW10' })]),
    T.newNetwork([B('MOVE', { IN: '7', OUT1: '%MW20' })]),
    T.newNetwork([B('MUX', { K: '1', IN0: '10', IN1: '20', OUT: '%MW30' }, { n: 2 })]),
    T.newNetwork([B('SR', { R1: '%M1.0', OP: '%M0.0' })]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '%I0.0' }, { t: 'C', k: 'NO', op: '%I0.1' }, { t: 'O', k: '=', op: '%Q0.1' }]),
    T.newNetwork([B('OR_W', { IN1: '16#0001', IN2: '16#0002', OUT: '%MW40' })]),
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
    N = lambda i: f'.network[data-net="{i}"]'
    EL = lambda i: 'S.project.blocks[0].networks[%d].root.items[0]' % i

    # ADD: a csillag-jel új bemenetet szúr be (IN3)
    ok(pg.locator(f'{N(0)} [data-addpin]').count() == 1, 'ADD: látszik a „bemenet beszúrása” jel')
    pg.locator(f'{N(0)} [data-addpin]').click(); pg.wait_for_timeout(300)
    ok(S('return %s.n' % EL(0)) == 3 and pg.locator(f'{N(0)} .pin-n:text-is("IN3")').count() == 1, 'ADD: kattintásra IN3 láb')
    S('%s.pins.IN3 = "100"; window.TaltosStudio.renderAll()' % EL(0)); pg.wait_for_timeout(200)
    pg.locator(N(0)).screenshot(path=f'{out}/expand_01_add.png')

    # MOVE: jobb klikk a dobozon → kimenet hozzáadása (OUT2), üresen is fordul
    pg.locator(f'{N(1)} .box-title').first.click(button='right'); pg.wait_for_timeout(200)
    btn = pg.locator('.ctxmenu button:has-text("Kimenet hozzáadása")')
    ok(btn.count() == 1, 'MOVE helyi menü: „Kimenet hozzáadása”')
    if btn.count(): btn.click(); pg.wait_for_timeout(300)
    ok(pg.locator(f'{N(1)} .pin-n:text-is("OUT2")').count() == 1, 'MOVE: OUT2 megjelent')
    st = S('const c = T.compileProject(S.project); return { ok: c.ok, err: c.errors.map((e) => e.msg) }')
    ok(st['ok'], 'üres OUT2-vel is fordul ' + str(st['err'][:3]))
    S('%s.pins.OUT2 = "%%MW22"; window.TaltosStudio.renderAll()' % EL(1)); pg.wait_for_timeout(200)

    # MUX: jobb klikk az IN0 operanduson → beszúrás alá; az IN1 → IN2 lesz (átszámozás)
    pg.locator(f'{N(2)} [data-op$="|pin:IN0"]').first.click(button='right'); pg.wait_for_timeout(200)
    btn = pg.locator('.ctxmenu button:has-text("Bemenet beszúrása (IN0 alá)")')
    ok(btn.count() == 1, 'MUX helyi menü a lábon: „Bemenet beszúrása (IN0 alá)”')
    if btn.count(): btn.click(); pg.wait_for_timeout(300)
    pins = S('return Object.assign({ n: %s.n }, %s.pins)' % (EL(2), EL(2)))
    ok(pins['n'] == 3 and pins.get('IN0') == '10' and pins.get('IN2') == '20' and not pins.get('IN1'), 'MUX: új IN1 üres, a régi IN1 → IN2 (%s)' % pins)
    S('%s.pins.IN1 = "15"; window.TaltosStudio.renderAll()' % EL(2)); pg.wait_for_timeout(200)
    # törlés: IN2 törlése → n = 2
    pg.locator(f'{N(2)} [data-op$="|pin:IN2"]').first.click(button='right'); pg.wait_for_timeout(200)
    pg.locator('.ctxmenu button:has-text("IN2 törlése")').click(); pg.wait_for_timeout(300)
    pins = S('return Object.assign({ n: %s.n }, %s.pins)' % (EL(2), EL(2)))
    ok(pins['n'] == 2 and pins.get('IN1') == '15' and 'IN2' not in pins, 'MUX: IN2 törölve (%s)' % pins)
    pg.locator(N(2)).screenshot(path=f'{out}/expand_02_mux.png')

    # SR: R1 elé VAGY-feltétel (több reset-bemenet, TIA-ban párhuzamos ág)
    pg.locator(f'{N(3)} [data-op$="|pin:R1"]').first.click(button='right'); pg.wait_for_timeout(200)
    btn = pg.locator('.ctxmenu button:has-text("VAGY-feltétel hozzáadása")')
    ok(btn.count() == 1, 'SR helyi menü az R1-en: „VAGY-feltétel hozzáadása”')
    if btn.count(): btn.click(); pg.wait_for_timeout(300)
    # az új érintkező operandusa azonnal szerkeszthető
    pg.keyboard.type('%M1.1'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pn = S('const el = %s; const ps = el.pinNets && el.pinNets.R1; return ps && { k: ps.items[0].t, nb: ps.items[0].branches && ps.items[0].branches.length, first: ps.items[0].branches && ps.items[0].branches[0].items[0].op, pin: el.pins.R1 || "" }' % EL(3))
    ok(pn and pn['k'] == 'P' and pn['nb'] == 2 and pn['first'] == '%M1.0' and pn['pin'] == '', 'SR R1: párhuzamos ág, a régi operandus az első ágban (%s)' % pn)
    ok(S('return %s.pinNets.R1.items[0].branches[1].items[0].op' % EL(3)) == '%M1.1', 'SR R1: az új ág operandusa begépelve')
    pg.locator(N(3)).screenshot(path=f'{out}/expand_03_sr.png')

    st = S('const c = T.compileProject(S.project); return { ok: c.ok, err: c.errors.map((e) => e.msg), fw: c.minFirmware }')
    ok(st['ok'], 'a projekt hibátlanul fordul ' + str(st['err'][:3]))
    ok(st['fw'] == '0.5.1', 'legkisebb firmware a bővített dobozok miatt: 0.5.1 (%s)' % st['fw'])

    # szimulátor
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.click('.cards-tabs button:nth-child(2)')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(500)
    rd = lambda o: S('const c = S.compiled; return T.readOperandValue(S.sim.vm.mem, T.parseOperand(%r, c.symCtx))' % o)
    ok(S('return S.sim.state') == 'RUN', 'szimulátor RUN')
    ok(rd('%MW10') == 111, 'ADD 5 + 6 + 100 = %s' % rd('%MW10'))
    ok(rd('%MW20') == 7 and rd('%MW22') == 7, 'MOVE két kimenetre: %s, %s' % (rd('%MW20'), rd('%MW22')))
    ok(rd('%MW30') == 15, 'MUX K = 1 → 15 (%s)' % rd('%MW30'))
    S('S.sim.vm.mem[2][0] = 1'); pg.wait_for_timeout(300)   # %M0.0 = 1, mindkét reset 0
    S('S.sim.vm.mem[2][1] = 2'); pg.wait_for_timeout(300)   # %M1.1 = 1 → reset (a második feltétel)
    ok(rd('%M0.0') == 0, 'SR: a második reset-feltétel (%M1.1) is töröl')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(200)

    # FBD: az ÉS kapu bővítése (új érintkező sorba) – a 4. hálózat
    pg.click('.seg button:nth-child(2)'); pg.wait_for_timeout(500)
    ok(pg.locator(f'{N(4)} [data-addpin^="and|"]').count() == 1, 'FBD: az ÉS kapun is van beszúrás-jel')
    pg.locator(f'{N(4)} [data-addpin^="and|"]').click(); pg.wait_for_timeout(300)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    items = S('return S.project.blocks[0].networks[4].root.items.map((x) => x.t + ":" + (x.op || ""))')
    ok(items == ['C:%I0.0', 'C:%I0.1', 'C:', 'O:%Q0.1'], 'FBD ÉS: új (üres) érintkező a kimenet előtt (%s)' % items)
    pg.locator(N(4)).screenshot(path=f'{out}/expand_04_fbd_and.png')
    pg.locator(N(5)).screenshot(path=f'{out}/expand_05_fbd_or.png')
    pg.click('.seg button:nth-child(1)'); pg.wait_for_timeout(300)

    # ADD → MUL csere megtartja a bemenetszámot
    S('const el = %s; window.TaltosStudio.mutate(() => {}); return 0' % EL(0))
    pg.locator(f'{N(0)} .box-title').first.click(button='right'); pg.wait_for_timeout(200)
    pg.locator('.ctxmenu button:has-text("Szorzás")').click(); pg.wait_for_timeout(300)
    r = S('const el = %s; return { k: el.k, n: el.n, in3: el.pins.IN3 }' % EL(0))
    ok(r['k'] == 'MUL' and r['n'] == 3 and r['in3'] == '100', 'ADD → MUL: a 3 bemenet megmarad (%s)' % r)
    # SUB (nem bővíthető) → a lábszám eltűnik
    pg.locator(f'{N(0)} .box-title').first.click(button='right'); pg.wait_for_timeout(200)
    pg.locator('.ctxmenu button:has-text("Kivonás")').click(); pg.wait_for_timeout(300)
    r = S('const el = %s; return { k: el.k, n: el.n === undefined ? null : el.n, pins: Object.keys(el.pins).sort() }' % EL(0))
    ok(r['k'] == 'SUB' and r['n'] is None and r['pins'] == ['IN1', 'IN2', 'OUT'], 'MUL → SUB: két bemenet marad (%s)' % r)
    ok(pg.locator(f'{N(0)} [data-addpin]').count() == 0, 'SUB-on nincs beszúrás-jel')
    b.close()

print('Konzolhibák:', errors if errors else 'nincs')
if errors: fails.append('konzolhiba')
if fails:
    print('\n%d HIBA' % len(fails)); sys.exit(1)
print('\nBővíthető lábak UI-teszt: minden rendben.')
