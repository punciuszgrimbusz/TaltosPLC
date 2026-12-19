# Pontos idő (Studio 0.14.0): az Eszközkonfiguráció „Pontos idő” kártyája (időzóna, nyári idő, NTP), a „Dátum és idő”
# utasítások a katalógusban, futás a szimulátorban (RD_LOC_T), és a PLC → „Idő beállítása” ablak.
# Futtatás: python3 tests/ui_clock.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
  p.blocks.push({ name: 'Ido', type: 'DB', number: 1, vars: [{ name: 'Most', type: 'DTL', start: '', comment: '' }, { name: 'Helyi', type: 'DTL', start: '', comment: '' }, { name: 'Holnap', type: 'DTL', start: '', comment: '' }] });
  p.blocks[0].networks = [
    T.newNetwork([B('RD_SYS_T', { OUT: '"Ido".Most' })]),
    T.newNetwork([B('RD_LOC_T', { OUT: '"Ido".Helyi' })]),
    T.newNetwork([B('T_ADD', { IN1: '"Ido".Helyi', IN2: 'T#1d', OUT: '"Ido".Holnap' }, { dt: 'DTL' })]),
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
    ok(S('return S.compiled.ok') is True, 'a dátum/idő utasításos projekt fordul: ' + str(S('return S.compiled.errors.map((e) => e.msg).join(" | ")')))
    ok(S('return S.compiled.minFirmware') == '0.12.0', 'minFirmware 0.12.0')
    ok(S('return T.CATALOG.some((c) => c.cat === "Dátum és idő" && c.items.length === 10)') is True, 'katalógus: „Dátum és idő” csoport, 10 utasítás')
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(400)
    ok(pg.locator('#editor svg text:has-text("RD_SYS_T")').count() >= 1, 'a létrán RD_SYS_T doboz')
    ok(pg.locator('#editor svg text:has-text("DTL + Time")').count() >= 1, 'a T_ADD dobozon a típusok: DTL + Time')
    pg.screenshot(path=f'{out}/clock_00_lad.png')

    # Eszközkonfiguráció → Pontos idő
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    card = pg.locator('#clock-card')
    ok(card.count() == 1, 'Pontos idő kártya')
    ok(card.locator('[data-clk="tz"]').input_value() == '60' and card.locator('[data-clk="dst"]').is_checked(), 'alap: UTC+1, nyári idő bekapcsolva')
    ok(card.locator('[data-clk="start-m"]').input_value() == '3' and card.locator('[data-clk="start-w"]').input_value() == '5' and card.locator('[data-clk="end-m"]').input_value() == '10', 'nyári idő: március utolsó vasárnapja – október utolsó vasárnapja')
    card.locator('[data-clk="tz"]').select_option('-300'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.clock.off') == -300 and S('return S.project.device.clock.start.join()') == '3,2,1,2,0', 'New York: UTC−5, nyári idő március második vasárnapján')
    card = pg.locator('#clock-card')
    card.locator('[data-clk="ntp"]').check(); pg.wait_for_timeout(300)
    card = pg.locator('#clock-card')
    ok('legalább egy kiszolgáló' in card.inner_text(), 'NTP kiszolgáló nélkül: a fordító jelzi a kártyán')
    card.locator('[data-clk="ntp0"]').fill('192.168.0.1'); card.locator('[data-clk="ntp0"]').press('Tab'); pg.wait_for_timeout(300)
    ok(S('return S.compiled.ok') is True and S('return S.project.device.clock.ntpServers[0]') == '192.168.0.1', 'NTP-kiszolgáló beírva, a projekt fordul')
    pg.screenshot(path=f'{out}/clock_01_devcfg.png')
    pg.locator('#clock-card [data-clk="tz"]').select_option('60'); pg.locator('#clock-card [data-clk="ntp"]').uncheck(); pg.wait_for_timeout(300)

    # szimulátor: letöltés, az óra a számítógép ideje, RD_LOC_T / T_ADD
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(600)
    pg.click('.modal .btn.pri:has-text("Betöltés")'); pg.wait_for_timeout(800)
    now = S('return Date.now()')
    utc = S('return S.sim.vm.clockUtc(Math.floor(performance.now()))')
    ok(abs(utc - now) < 3000, 'a szimulátor órája a számítógép ideje (UTC)')
    dtl = lambda n: S('const o = T.parseOperand(\'"Ido".' + n + '\', S.compiled.symCtx || S.compiled.symbols); return T.formatDtl(Array.from(S.sim.vm.mem[6].subarray(o.offset, o.offset + 12)))')
    pg.wait_for_timeout(300)
    ok(dtl('Most').startswith('DTL#20'), 'RD_SYS_T a szimulátorban: ' + dtl('Most'))

    # Idő beállítása (kézzel, helyi idő)
    pg.evaluate('() => { window.TaltosStudio.timeDialog(); }'); pg.wait_for_timeout(600)
    ok(pg.locator('#tm-plc-loc').inner_text().startswith('20'), 'Idő beállítása: a CPU helyi ideje látszik')
    pg.screenshot(path=f'{out}/clock_02_dialog.png')
    pg.locator('#tm-usepc').uncheck()
    pg.locator('#tm-date').fill('2026-07-01'); pg.locator('#tm-time').fill('12:00:00')
    pg.click('#tm-apply'); pg.wait_for_timeout(600)
    pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(300)
    pg.wait_for_timeout(300)
    loc = dtl('Helyi'); sysd = dtl('Most'); tom = dtl('Holnap')
    ok(loc.startswith('DTL#2026-07-01-12:00'), 'helyi idő a beállítás után: ' + loc)
    ok(sysd.startswith('DTL#2026-07-01-10:00'), 'rendszeridő (UTC, nyári időben −2 óra): ' + sysd)
    ok(tom.startswith('DTL#2026-07-02-12:00'), 'T_ADD DTL + T#1d: ' + tom)

    # online megfigyelés: a DB-ben a DTL tagjai értéket kapnak
    pg.click('#tree .ti:has-text("Ido")'); pg.wait_for_timeout(300)
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(800)
    pg.locator('#editor button[data-tw="Helyi"]').click(); pg.wait_for_timeout(600)
    ok(pg.locator('#editor tr[data-stm="Helyi.YEAR"]').count() == 1 and '2026' in pg.locator('#editor tr[data-stm="Helyi.YEAR"]').inner_text(), 'megfigyelés: a DTL YEAR tagja 2026')
    pg.screenshot(path=f'{out}/clock_03_watch.png')

    ok(not errors, 'nincs konzolhiba: ' + '; '.join(errors))
    b.close()

if fails:
    print(f'\n{len(fails)} HIBA'); sys.exit(1)
print('Pontos idő UI-teszt: minden rendben.')
