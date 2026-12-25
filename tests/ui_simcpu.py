# Szimulált CPU (Táltos SIM, Studio 0.18.0): eszközkatalógus, modulsor, címek, bemenetek modulonként, valódi letöltés tiltása, CPU-váltás
# Futtatás: python3 tests/ui_simcpu.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails, errors = [], []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000}, device_scale_factor=2)
    pg.set_default_timeout(6000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate('''() => { const T = TPLC, p = T.createProject(); p.tags = [{ name: 'Be', type: 'Bool', addr: '%I0.0' }, { name: 'Tavoli', type: 'Bool', addr: '%I12.3' }, { name: 'Ki', type: 'Bool', addr: '%Q0.0' }];
      p.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"Tavoli"' }, { t: 'O', k: '=', op: '"Ki"' }])]; TaltosStudio.loadProject(p, 's.taltos', null, 'sim'); }''')
    D = lambda e: pg.evaluate('() => { const d = TaltosStudio.S.project.device; return ' + e + '; }')
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(200)
    # CPU-váltás: a használt távoli cím is kap modult
    sel = pg.locator('#editor select').filter(has=pg.locator('option[value="taltos-sim"]')).first; sel.select_option('taltos-sim'); pg.wait_for_timeout(300)
    for t in ('Váltás', 'Átállítás', 'Igen'):
        if pg.locator(f'.modal button:has-text("{t}")').count(): pg.locator(f'.modal button:has-text("{t}")').first.click(); pg.wait_for_timeout(200)
    ok(D('TPLC.isVirtual(d)') and pg.locator('#rack-card').count() == 1, 'CPU-típus: Táltos SIM, látszik a modulsor')
    ok(D("d.pins.some((p) => p.addr === '%I12.3')") and pg.locator('[data-rk]').count() == 5, 'a használt %I12.3 miatt eggyel több modul')
    ok('GPIO' not in pg.inner_text('#editor'), 'a szimulált CPU-nál nincs GPIO a lapon')
    n = pg.locator('[data-rk]').count(); pg.click('[data-addmod="DQ16"]'); pg.wait_for_timeout(150)
    ok(pg.locator('[data-rk]').count() == n + 1 and D('d.modules[d.modules.length - 1].at') == 8, 'új modul az első szabad címre')
    pg.fill('#rack-at', '4'); pg.keyboard.press('Tab'); pg.wait_for_timeout(200); ok(pg.locator('#rack-errs').count() == 1, 'ütköző kezdőcím: hiba a modulsoron')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(200); ok(pg.locator('#rack-errs').count() == 0 and D('d.modules[d.modules.length - 1].at') == 8, 'visszavonható')
    pg.screenshot(path=f'{out}/simcpu_modulsor.png')
    # változótábla: a címválasztó a modul csatornáit adja
    pg.click('#tree .ti:has-text("Alapértelmezett változótábla")'); pg.wait_for_timeout(200); pg.locator('#editor tr[data-row="0"] .g-dd').click(); pg.wait_for_timeout(300)
    tx = pg.evaluate('document.body.innerText'); ok('undefined' not in tx and 'csatorna' in tx and not pg.locator('#editor').inner_text().count('null'), 'címválasztó: hely és csatorna'); pg.screenshot(path=f'{out}/simcpu_cim.png'); pg.keyboard.press('Escape')
    # szimulátor: bemenetek modulonként, a program fut
    pg.keyboard.press('Escape'); pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    if pg.locator('button:has-text("Betöltés")').count(): pg.locator('button:has-text("Betöltés")').first.click()
    pg.wait_for_function("TaltosStudio.S.sim && TaltosStudio.S.sim.state === 'RUN'"); pg.click('text=Online eszközök'); pg.wait_for_timeout(400)
    ok(pg.locator('details.io-mod').count() == 3, 'bemenetek és kimenetek modulonként csoportosítva: ' + str(pg.locator('details.io-mod').count()))
    pg.evaluate("document.querySelectorAll('details.io-mod').forEach((d) => { d.open = true; })"); pg.locator('[data-io="%I12.3"]').first.click()
    pg.wait_for_function('TaltosStudio.S.sim.vm.getBit(1, 0, 0) === 1', timeout=5000); ok(True, '%I12.3 kapcsolója működteti a kimenetet'); pg.screenshot(path=f'{out}/simcpu_io.png')
    # valódi PLC célrendszer nem választható
    pg.evaluate("() => { const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'plc')); if (s) { s.value = 'plc'; s.dispatchEvent(new Event('change', { bubbles: true })); } }"); pg.wait_for_timeout(300)
    ok(pg.evaluate('TaltosStudio.S.target') == 'sim', 'a célrendszer szimulátor marad')
    # új eszköz: a katalógusban külön csoport
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")') ; pg.wait_for_timeout(300); ok('Táltos SIM' in pg.inner_text('body'), 'a hálózati nézetben is látszik'); pg.screenshot(path=f'{out}/simcpu_halo.png')
    b.close()
print('JS-hibák:', errors) if errors else None
print('HIBÁK:', fails) if fails or errors else print('Szimulált CPU: rendben')
sys.exit(1 if fails or errors else 0)
