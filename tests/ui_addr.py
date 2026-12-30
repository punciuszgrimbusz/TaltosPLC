# Címzés a hálózati eszközöknél (Studio 0.6.3, a felhasználó kérésére): az I/Q-kezdőcím alapból kézi (a Studio nem mozdítja,
# az ütközést a fordító jelzi), az „Automatikus címkiosztás” csak opció; az állapotbájt és a skálázott értékek rendszercímek –
# automatikusak, átírni a „Haladó” részben lehet, és a kézi I/Q-cím nem rögzíti őket. Görgetés: jelölő pipálásakor nem ugrik fel.
# Futtatás: python3 tests/ui_addr.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, json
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
    pg = b.new_page(viewport={'width': 1400, 'height': 800})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    # projekt: Táltos C6C + XY-MD02 bekötve (a Studio az első szabad helyet ajánlja)
    pg.evaluate("""() => { const T = window.TPLC, st = window.TaltosStudio;
      const sol = T.createSolution('Cimek'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      for (let i = 0; i < 2; i++) { const f = T.createFieldDevice(sol, T.BUILTIN_TDD[0]); f.master = plc.id; f.slave = i + 1; f.pos = { x: 40 + 240 * i, y: 300 }; sol.devices.push(f); T.assignFieldAddrs(sol, plc, f); }
      st.loadProject(sol, ''); }""")
    pg.wait_for_timeout(400)
    devs = S('return S.sol.devices.filter((d) => d.type === "mbdev").map((d) => [d.iAddr, d.statusAddr, d.scaleAddr, !!d.autoAddr])')
    ok(devs == [['%IW20', '%IB40', '%MD0', False], ['%IW24', '%IB41', '%MD8', False]], 'kezdőcímek javaslattal, kézi címzés az alap: ' + json.dumps(devs))
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.locator('.nv-fd').nth(1).click(); pg.wait_for_timeout(300); pg.click('#nv-tags'); pg.wait_for_timeout(300)
    ok(not pg.locator('input[data-fdp="iAddr"]').is_disabled(), 'a bemeneti kezdőcím közvetlenül írható')
    ok(not pg.locator('input[data-fdp="autoAddr"]').is_checked(), '„Automatikus címkiosztás” alapból ki')
    ok(not pg.locator('input[data-fdp="statusAddr"]').is_visible() and '%IB41' in pg.locator('[data-fdaddr="st"]').inner_text(), 'az állapotbájt csak kijelezve, a „Haladó” rész csukva')
    # kézi cím, ütközéssel: nem mozdul, a fordító jelzi; az állapotbájt (rendszercím) magától kitér
    pg.fill('input[data-fdp="iAddr"]', '%IW20'); pg.press('input[data-fdp="iAddr"]', 'Tab'); pg.wait_for_timeout(400)
    d = S('return S.sol.devices.filter((d) => d.type === "mbdev")[1]')
    ok(d['iAddr'] == '%IW20', 'a kézi cím megmaradt (nem helyezte át): ' + d['iAddr'])
    ok(S('return !S.compiled.ok && S.compiled.errors.some((e) => /foglalt|átfed|használja/.test(e.msg))'), 'a fordító jelzi az ütközést: ' + S('return S.compiled.errors.map((e) => e.msg).join(" | ")'))
    pg.fill('input[data-fdp="iAddr"]', '%IW30'); pg.press('input[data-fdp="iAddr"]', 'Tab'); pg.wait_for_timeout(400)
    d = S('return S.sol.devices.filter((d) => d.type === "mbdev")[1]')
    ok(d['iAddr'] == '%IW30' and not d.get('scaleFix') and not d.get('statusFix') and S('return S.compiled.ok'), 'kézi cím %IW30, a skálázás és az állapot automatikus maradt, fordítás rendben')
    ok(S('return S.project.tags.find((t) => t.name === "XY_MD02_2_Homerseklet_Nyers").addr') == '%IW30', 'a PLC-változó követi a kézi címet')
    # a skálázás továbbra is automatikus: foglalt helyre kerülő új változó elől kitér
    S('window.TaltosStudio.mutate(() => { S.project.tags.push({ name: "Sajat", type: "DInt", addr: "%MD8", comment: "" }); });'); pg.wait_for_timeout(300)
    d = S('return S.sol.devices.filter((d) => d.type === "mbdev")[1]')
    ok(d['scaleAddr'] != '%MD8' and d['iAddr'] == '%IW30', 'a skálázott értékek arrébb kerültek (%s), a kézi I-cím maradt' % d['scaleAddr'])
    # Haladó: rögzített állapotbájt
    pg.click('[data-adv^="fd-"] summary'); pg.wait_for_timeout(200)
    ok(pg.locator('input[data-fdp="statusAddr"]').is_visible() and pg.locator('input[data-fdp="statusAddr"]').is_disabled(), 'Haladó: az állapotbájt látszik, „Fix cím” nélkül nem írható')
    pg.click('input[data-fdpfix="statusAddr"]'); pg.wait_for_timeout(300)
    ok(pg.locator('[data-adv^="fd-"]').get_attribute('open') is not None and not pg.locator('input[data-fdp="statusAddr"]').is_disabled(), 'a „Haladó” rész nyitva maradt, a cím írható')
    pg.fill('input[data-fdp="statusAddr"]', '%IB50'); pg.press('input[data-fdp="statusAddr"]', 'Tab'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.filter((d) => d.type === "mbdev")[1].statusAddr') == '%IB50', 'fix állapotbájt: %IB50')
    pg.screenshot(path=f'{out}/addr_01_manual.png')
    # automatikus címkiosztás (opció): ütközéskor áthelyezi
    pg.click('input[data-fdp="autoAddr"]'); pg.wait_for_timeout(300)
    pg.fill('input[data-fdp="iAddr"]', '%IW20'); pg.press('input[data-fdp="iAddr"]', 'Tab'); pg.wait_for_timeout(400)
    d = S('return S.sol.devices.filter((d) => d.type === "mbdev")[1]')
    ok(d['autoAddr'] and d['iAddr'] != '%IW20' and S('return S.compiled.ok'), 'automatikus címkiosztásnál az ütköző cím arrébb került: ' + d['iAddr'])
    # régi projekt (0.5.6–0.6.2): a „Fix címek” jelölő → rögzített állapotbájt, kézi I/Q; a skálázás nem rögzül
    r = S('const s = T.createSolution("R"); const p = T.createPlc("taltos-c6c", "P"); s.devices.push(p); const f = T.createFieldDevice(s, T.BUILTIN_TDD[0]); Object.assign(f, { master: p.id, iAddr: "%IW20", statusAddr: "%IB40", scaleAddr: "%MD0", fixAddr: true }); s.devices.push(f); T.normalizeSolution(s); return [f.fixAddr, f.statusFix, f.scaleFix, !!f.autoAddr]')
    ok(r == [None, True, None, False], 'régi „Fix címek” átalakítva: ' + json.dumps(r))
    # görgetés: az Eszközkonfigurációban jelölő pipálásakor nem ugrik a lap tetejére
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.evaluate("() => { document.querySelector('#editor').scrollTop = 99999; }"); pg.wait_for_timeout(100)
    top = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    ok(top > 200, 'az Eszközkonfiguráció görgethető (%d px)' % top)
    # kommunikációs terhelés (0.27.9): egymagos lapkán állítható, a korlátok közé esik
    ok(pg.input_value('#comm-load') == '20', 'a kommunikációs terhelés alapja 20 %')
    pg.fill('#comm-load', '90'); pg.press('#comm-load', 'Tab'); pg.wait_for_timeout(200)
    ok(pg.input_value('#comm-load') == '50' and pg.evaluate('TaltosStudio.S.project.device.commLoad') == 50, 'legfeljebb 50 %')
    pg.fill('#comm-load', '20'); pg.press('#comm-load', 'Tab'); pg.wait_for_timeout(200)
    cb = pg.locator('[data-sysen="clk"]'); cb.scroll_into_view_if_needed(); pg.wait_for_timeout(100)
    before = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    cb.click(); pg.wait_for_timeout(400)
    after1 = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    pg.locator('[data-sysen="sys"]').click(); pg.wait_for_timeout(400)
    after2 = pg.evaluate("() => document.querySelector('#editor').scrollTop")
    ok(before > 100 and abs(after1 - before) < 5 and abs(after2 - before) < 5, 'görgetés a helyén maradt két pipálás után: %d → %d → %d' % (before, after1, after2))
    ok(S('return S.project.device.clockMem.enabled && S.project.device.sysMem.enabled'), 'mindkét jelölő hatott')
    pg.screenshot(path=f'{out}/addr_02_sysmem.png')
    # a hálózati nézet tulajdonság-paneljében is
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.locator('.nv-fd').nth(0).click(); pg.wait_for_timeout(300)
    pg.evaluate("() => { document.querySelector('.nv-main').scrollTop = 99999; }")
    pg.locator('input[data-fdp="autoAddr"]').scroll_into_view_if_needed(); pg.wait_for_timeout(100)
    sc = pg.evaluate("() => document.querySelector('.nv-main').scrollTop")
    pg.locator('input[data-fdp="autoAddr"]').click(); pg.wait_for_timeout(400)
    sc2 = pg.evaluate("() => document.querySelector('.nv-main').scrollTop")
    ok(sc > 50 and abs(sc2 - sc) < 5, 'hálózati nézet: a görgetés a helyén maradt (%d → %d)' % (sc, sc2))
    pg.screenshot(path=f'{out}/addr_03_net.png')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nCímzés / görgetés UI: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
