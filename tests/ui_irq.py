# Megszakítás-OB-k (Studio 0.15.0): új OB az „Új blokk” ablakban (fajta, szám, ciklusidő), az OB tulajdonságai (ciklusidő,
# fáziseltolás, prioritás), az indítási adatok (Input, csak olvasható), hardveres megszakítás a DI lábon, futás a szimulátorban.
# Futtatás: python3 tests/ui_irq.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate('() => window.TaltosStudio.loadProject(window.TPLC.createProject(), "")'); pg.wait_for_timeout(500)

    def add_ob(kind, cycle=None):
        pg.click('#tree .ti:has-text("Új blokk hozzáadása")'); pg.wait_for_timeout(300)
        pg.click('.modal .blk-card[data-t="OB"]'); pg.wait_for_timeout(100)
        pg.locator('#ob-kind').select_option(kind); pg.wait_for_timeout(100)
        if cycle is not None: pg.locator('#ob-cycle-new').fill(str(cycle))
        shot = pg.screenshot(path=f'{out}/irq_00_add_{kind}.png')
        pg.click('.modal .btn.pri:has-text("Létrehozás")'); pg.wait_for_timeout(400)

    add_ob('cyclic', 20)
    ok(S('return S.project.blocks.some((b) => b.type === "OB" && b.number === 30 && b.cyclic && b.cyclic.cycleMs === 20)') is True, 'új ciklikus megszakítás: OB30, 20 ms')
    ok(pg.locator('#ob-props #ob-cycle').input_value() == '20' and pg.locator('#ob-props #ob-prio').input_value() == '8', 'tulajdonságok: ciklusidő 20 ms, prioritás 8')
    ok(pg.locator('#editor tr[data-obinfo="Initial_Call"]').count() == 1 and pg.locator('#editor tr[data-obinfo="Event_Count"]').count() == 1, 'Input: Initial_Call, Event_Count (csak olvasható)') if pg.locator('#editor .iface-h').count() and pg.locator('#editor tr[data-obinfo]').count() else None
    if not pg.locator('#editor tr[data-obinfo]').count():
        pg.click('#editor .iface-h'); pg.wait_for_timeout(300)
        ok(pg.locator('#editor tr[data-obinfo="Initial_Call"]').count() == 1 and pg.locator('#editor tr[data-obinfo="Event_Count"]').count() == 1, 'Input: Initial_Call, Event_Count (csak olvasható)')
    pg.locator('#ob-props #ob-phase').fill('5'); pg.locator('#ob-props #ob-phase').press('Tab'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.number === 30 && b.type === "OB").cyclic.phaseMs') == 5, 'fáziseltolás: 5 ms')
    pg.screenshot(path=f'{out}/irq_01_ob30.png')
    add_ob('hw')
    ok(S('return S.project.blocks.some((b) => b.type === "OB" && b.number === 40)') is True, 'új hardveres megszakítás: OB40')
    ok('Nincs hozzárendelt esemény' in pg.locator('#ob-props').inner_text(), 'OB40: még nincs esemény')
    add_ob('delay')
    ok(S('return S.project.blocks.some((b) => b.type === "OB" && b.number === 20)') is True, 'új késleltetett megszakítás: OB20')
    add_ob('timeerr')
    ok(S('return S.project.blocks.some((b) => b.type === "OB" && b.number === 80)') is True, 'új időhiba-OB: OB80')
    pg.click('#tree .ti:has-text("Új blokk hozzáadása")'); pg.wait_for_timeout(300)
    pg.click('.modal .blk-card[data-t="OB"]'); pg.wait_for_timeout(100)
    ok(pg.locator('#ob-kind option[value="timeerr"]').is_disabled() and pg.locator('#ob-kind option[value="startup"]').is_enabled(), 'a foglalt fajta (OB80) nem választható, az OB100 igen')
    pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200)

    # hardveres esemény a DI lábon
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    sel = pg.locator('#editor select[data-hw="hwRise"]').first
    ok(sel.count() == 1, 'DI sor: „Megszakítás” oszlop')
    sel.select_option('40'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.pins.find((x) => x.kind === "DI").hwRise') == 40, 'az első DI felfutó éle → OB40')
    pg.screenshot(path=f'{out}/irq_02_devcfg.png')

    # programok: számlálók az OB-kben, SRT_DINT a főciklusban
    pg.evaluate('''() => { const S = window.TaltosStudio.S, T = window.TPLC;
      const inc = (a) => ({ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': a } });
      const ob = (n) => S.project.blocks.find((b) => b.type === 'OB' && b.number === n);
      ob(30).networks = [T.newNetwork([inc('%MW60')])]; ob(40).networks = [T.newNetwork([inc('%MW62')])]; ob(20).networks = [T.newNetwork([inc('%MW64')])];
      S.project.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'P', op: '%M10.0', mem: '%M10.1' }, { t: 'B', k: 'SRT_DINT', dt: '', dt2: '', inst: '', pins: { OB_NR: ob(20).name, DTIME: 'T#100ms', SIGN: '', RET_VAL: '%MW66' } }])];
      window.TaltosStudio.loadProject(JSON.parse(JSON.stringify(S.sol)), ''); }''')
    pg.wait_for_timeout(500)
    ok(S('return S.compiled.ok') is True, 'a projekt fordul: ' + str(S('return S.compiled.errors.map((e) => e.msg).join(" | ")')))
    ok(S('return S.compiled.minFirmware') == '0.13.0', 'minFirmware 0.13.0')
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ok(pg.locator('#editor svg text:has-text("SRT_DINT")').count() >= 1, 'a létrán SRT_DINT doboz')
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(600)
    pg.click('.modal .btn.pri:has-text("Betöltés")'); pg.wait_for_timeout(1000)
    w = lambda off: S(f'const m = S.sim.vm.mem[2]; return (m[{off}] << 8) | m[{off} + 1]')
    c1 = w(60); pg.wait_for_timeout(1000); c2 = w(60)
    ok(c2 - c1 >= 25, f'OB30 (20 ms) a szimulátorban: {c2 - c1} hívás 1 s alatt')
    ok(w(62) == 0 and w(64) == 0, 'OB40 / OB20 még nem futott')
    S('S.sim.vm.mem[0][0] |= 1; return 0'); pg.wait_for_timeout(200)
    S('S.sim.vm.mem[0][0] &= ~1; return 0'); pg.wait_for_timeout(200)
    S('S.sim.vm.mem[0][0] |= 1; return 0'); pg.wait_for_timeout(200)
    ok(w(62) == 2, 'OB40 a %I0.0 két felfutó élére: ' + str(w(62)))
    S('S.sim.vm.mem[2][10] |= 1; return 0'); pg.wait_for_timeout(50)
    ok(w(64) == 0, 'OB20 még vár (100 ms)')
    pg.wait_for_timeout(400)
    ok(w(64) == 1 and w(66) == 0, 'OB20 lefutott az SRT_DINT után, RET_VAL 0')
    pg.click('#tree .ti:has-text("Ciklikus_megszakítás")'); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{out}/irq_03_sim.png')

    ok(not errors, 'nincs konzolhiba: ' + '; '.join(errors))
    b.close()

if fails:
    print(f'\n{len(fails)} HIBA'); sys.exit(1)
print('Megszakítás-OB UI-teszt: minden rendben.')
