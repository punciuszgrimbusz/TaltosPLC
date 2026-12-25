# Eszközök saját funkcióblokkjai (Studio 0.23.0): blokk az eszközleíróból, hívási beállítások, hardverazonosító mint
# rendszerállandó, átnevezés, futás a szimulátorban, az eszközleíró-szerkesztő blokk-kártyája
# Futtatás: python3 tests/ui_devblocks.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, device_scale_factor=2)
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    msgs = lambda: S('return S.compiled.errors.concat(S.compiled.warnings).map((e) => e.msg).filter((x) => !x.includes("Üres hálózat"))')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("""() => { const T = TPLC, sol = T.createSolution('Futes'); sol.space = 'sim'; const plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.devices.push(plc);
      for (const id of ['taltos-sim-futes', 'xy-md02']) { const d = T.createFieldDevice(sol, T.findTdd(sol, id)); d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); }
      TaltosStudio.loadProject(sol, ''); }"""); pg.wait_for_timeout(300)
    # rendszerállandók a változótábla mellett
    pg.click('#tree .ti:has-text("Alapértelmezett változótábla")'); pg.wait_for_timeout(200)
    pg.click('#tab-sysc'); pg.wait_for_timeout(200); t = pg.inner_text('#sysc-tab')
    ok('SIM_F_1~IO' in t and '256' in t and 'HW_IO' in t and 'XY_MD02_1~IO' in t, 'Rendszerállandók fül: hardverazonosítók')
    pg.screenshot(path=f'{out}/devblk_allandok.png'); pg.click('#tab-tags'); pg.wait_for_timeout(150)
    # blokk behúzása az Utasítások kártyáról
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    it = '[data-lib="lib:taltos-sim-futes:SIMF_Futes"]'
    ok(pg.locator('#cat-lib [data-lib]').count() == 4, 'négy eszközblokk a Gyakorlótérben')
    pg.locator(it).scroll_into_view_if_needed(); pg.dblclick(it); pg.wait_for_timeout(300)
    ok('Hívási beállítások' in pg.inner_text('.modal'), 'hívási beállítások ablak')
    pg.click('.modal .btn:not(.pri)'); pg.wait_for_timeout(300)
    ok(not S('return S.project.blocks.some((b) => b.type === "FB")'), 'Mégse: a blokk nem marad a projektben')
    pg.locator(it).scroll_into_view_if_needed(); pg.dblclick(it); pg.wait_for_timeout(300); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.project.blocks.map((b) => b.name)') == ['Main', 'SIMF_Futes', 'SIMF_Futes_DB'], 'FB és példány-DB a programblokkok között')
    ok(any('hardverazonosító' in m for m in msgs()), 'bekötetlen LADDR: figyelmeztetés')
    # LADDR: a választó csak a rendszerállandókat kínálja
    pg.evaluate("() => { const el = [...document.querySelectorAll('#editor [data-op]')].find((x) => x.getAttribute('data-op').endsWith('pin:LADDR')); if (!el) throw new Error('nincs LADDR'); el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }"); pg.wait_for_timeout(200)
    if not pg.locator('.op-suggest').count(): pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(200)
    s = pg.inner_text('.op-suggest'); ok('RENDSZERÁLLANDÓK' in s.upper() and 'SIM_F_1~IO' in s, 'operandus-választó: rendszerállandók')
    pg.screenshot(path=f'{out}/devblk_laddr.png')
    pg.locator('.sg-item', has_text='SIM_F_1~IO').click(); pg.wait_for_timeout(300)
    ok(msgs() == [], 'bekötve: nincs hiba és figyelmeztetés ' + str(msgs()))
    pins = "S.project.blocks[0].networks.flatMap((n) => n.root.items).find((x) => x.k === 'CALL').pins"
    pg.evaluate("() => { const st = TaltosStudio, S = st.S; st.mutate(() => { Object.assign(" + pins + ", { Enged: 'TRUE', Alapjel: '40.0', Teljesitmeny: '%MD200', Allapot: '%MW204' }); }); st.renderAll(); }"); pg.wait_for_timeout(300)
    # eszköz átnevezése: a program követi, az azonosító marad
    pg.click('#tree .ti:has-text("SIM_F_1 [SIM-F")'); pg.wait_for_timeout(300)
    ok('256' in pg.inner_text('#nv-hwid') and 'SIMF_Futes' in pg.inner_text('#nv-blocks'), 'eszköz tulajdonságai: hardverazonosító és blokk')
    pg.fill('[data-fdp="name"]', 'Nappali'); pg.keyboard.press('Tab'); pg.wait_for_timeout(300)
    ok(S('return ' + pins + '.LADDR') == '"Nappali~IO"' and msgs() == [], 'átnevezés: a program követi ' + str(msgs()))
    # futás a szimulátorban
    pg.click('#tree .ti:has-text("Main")'); pg.keyboard.press('Control+l'); pg.wait_for_timeout(400)
    if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.evaluate("() => { const S = TaltosStudio.S; if (S.sim.state !== 'RUN') TaltosStudio.S.sim.state = 'RUN'; }")
    pg.wait_for_timeout(3500)
    v = S('const m = S.sim.vm.mem[2]; return [new DataView(m.buffer, m.byteOffset).getFloat32(200), m[204] << 8 | m[205]]'); ok(v == [1200, 0x7002], '40 % = 1200 W, állapot 16#7002 ' + str(v))
    pg.evaluate("() => { const S = TaltosStudio.S; if (!S.monitor) document.querySelector('.edbar .tb')?.click(); }"); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/devblk_hivas.png')
    if S('return !!S.monitor'): pg.locator('.edbar .tb').click(); pg.wait_for_timeout(200)
    pg.locator('#tree .ti', has_text='SIMF_Futes [FB').click(); pg.wait_for_timeout(400)
    ok('SIM-F' in pg.inner_text('#lib-tag') and pg.locator('#editor .network').count() == 16, 'az FB megnyitható, tizenhat hálózat')
    # Rendszerblokkok → Eszközblokkok, írásvédelem, dupla kattintás a híváson (0.24.0)
    tree = pg.inner_text('#tree').split('\n'); tree = [x.strip() for x in tree]
    ok('Eszközblokkok' in tree and tree.index('Eszközblokkok') > tree.index('Rendszerblokkok') > tree.index('Main [OB1]') and tree.index('SIMF_Futes [FB1]') > tree.index('Eszközblokkok') and tree.index('SIMF_Futes_DB [DB1]') > tree.index('Eszközblokkok'), 'fa: Rendszerblokkok → Eszközblokkok alatt az FB és a példány-DB')
    fb = "JSON.stringify(S.project.blocks.find((b) => b.lib))"
    was = S('return ' + fb); undo = S('return S.undo.length')
    ok(pg.locator('#ro-tag').count() == 1 and pg.locator('#editor .iface input:not([disabled]), #editor .iface .addrow, #editor .drop-new').count() == 0, 'írásvédett: jelölés, zárt mezők')
    pg.locator('#editor .network').nth(2).locator('[data-op]').first.click(); pg.wait_for_timeout(150)
    ok(pg.locator('.op-editor').count() == 0, 'operandusra kattintva nem nyílik szerkesztő')
    for k in ['Delete', 'Shift+F2', 'Shift+F7', 'Control+c', 'Control+v']: pg.keyboard.press(k); pg.wait_for_timeout(120)
    ok(pg.locator('.modal').count() == 0, 'billentyűk: nincs felugró ablak')
    pg.dblclick('#cards .ci:has-text("Összehasonlítás"), #cards .fav >> nth=0'); pg.wait_for_timeout(150)
    pg.evaluate("() => TaltosStudio.mutate(() => { TaltosStudio.S.project.blocks.find((b) => b.lib).networks.pop(); })"); pg.wait_for_timeout(200)
    ok(S('return ' + fb) == was and S('return S.undo.length') == undo, 'írásvédett blokk változatlan, a visszavonási lista is')
    ok('írásvédett' in pg.inner_text('body').lower(), 'üzenet az írásvédelemről')
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    pg.locator('#editor svg').get_by_text('SIMF_Futes', exact=True).dblclick(); pg.wait_for_timeout(300)
    ok(S('return S.active === "block:" + S.project.blocks.find((b) => b.lib).id') and S('return S.monInst[S.project.blocks.find((b) => b.lib).id]') == 'SIMF_Futes_DB', 'dupla kattintás a híváson: megnyílik, a hívás példányával')
    pg.screenshot(path=f'{out}/devblk_ro.png')
    pg.click('#ro-tag'); pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/devblk_beallitas.png')
    pg.check('#ps-sysedit'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.sol.sysEdit') is True and pg.locator('#ro-tag').count() == 0 and pg.locator('#editor .drop-new').count() == 1, 'Projektbeállítások: szerkesztés engedélyezve')
    pg.click('#editor .drop-new'); pg.wait_for_timeout(200)
    ok(S('return S.project.blocks.find((b) => b.lib).networks.length') == 17, 'feloldva szerkeszthető')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(200); pg.keyboard.press('Control+z'); pg.wait_for_timeout(200)
    ok(S('return !S.sol.sysEdit') and pg.locator('#ro-tag').count() == 1, 'visszavonva újra írásvédett')
    pg.screenshot(path=f'{out}/devblk_fb.png'); pg.locator('#editor .network').nth(3).scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/devblk_fb2.png')
    # eszközleíró-szerkesztő
    pg.click('#tree .ti:has-text("Eszközleíró-szerkesztő")'); pg.wait_for_timeout(300)
    pg.select_option('#tdd-blk-sel', label='PLC_1: SIMF_Futes [FB1]'); pg.wait_for_timeout(300)
    ok(pg.locator('#tdd-blocks [data-tb="SIMF_Futes"]').count() == 1 and pg.locator('#tdd-ok').count() == 0 or S('return T.validateTdd(S.tddDraft).errors.every((e) => !/blokk/.test(e))'), 'a projekt blokkja a leíróba tehető')
    pg.screenshot(path=f'{out}/devblk_leiro.png')
    # a példa, és a PLC-tér katalógusa
    pg.evaluate("() => { const ex = window.TPLC_EXAMPLES.find((x) => x.id === 'eszkozblokkok'); TaltosStudio.loadProject(ex.make(), ''); }"); pg.wait_for_timeout(400)
    ok(msgs() == [] and S('return S.compiled.minFirmware') == '0.15.0', 'példa: hibátlan ' + str(msgs()))
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/devblk_pelda.png')
    pg.evaluate("() => { const sol = TPLC.createSolution('V'); sol.space = 'plc'; sol.devices.push(TPLC.createPlc('taltos-c6c', 'PLC_1')); TaltosStudio.loadProject(sol, ''); }"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ok(pg.locator('#cat-lib [data-lib]').count() == 1 and pg.locator('#cat-lib [data-lib*="XYMD02"]').count() == 1, 'PLC-tér: csak a valódi eszköz blokkja')
    ok(errors == [], 'nincs JavaScript-hiba ' + str(errors[:3]))
    b.close()
print('\nEszközblokkok: ' + ('minden rendben.' if not fails else f'{len(fails)} hiba'))
sys.exit(1 if fails else 0)
