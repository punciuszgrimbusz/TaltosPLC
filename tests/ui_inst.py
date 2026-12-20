# TIA-szerű példányok (Studio 0.16.0): „Hívási beállítások” ablak időzítő/számláló/él beszúrásakor (egyszeres példány =
# IEC_TIMER… példány-DB a Programerőforrások közt, többszörös = FB Static), mégse, FB az FB-ben (multipéldány), a példány-DB
# megjelenítése, beillesztés, -(PT)- tekercs, futás a szimulátorban.
# Futtatás: python3 tests/ui_inst.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    S('S.project.blocks[0].networks = [T.newNetwork([])]; window.TaltosStudio.renderAll()')   # a sablon régi (rejtett) TON-ja nélkül
    pg.click('.cards-tabs button:nth-child(1)'); pg.wait_for_timeout(200)
    ci = lambda name: pg.locator('#cards .cat .ci:has(.n:text-is("%s"))' % name).first
    def esc_editor():
        if pg.locator('.op-editor').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    def items(blk):
        return S('const b = S.project.blocks.find((x) => x.name === %r); const o = []; b.networks.forEach((n) => T.walk(n.root, (x) => { if (x.t === "B" || x.t === "O") o.push([x.k, x.inst || ""]); })); return o' % blk)

    # --- OB1: TON → Hívási beállítások, egyszeres példány ---
    ci('TON').dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('.modal .mh:text-is("Hívási beállítások")').count() == 1, 'TON beszúrása: „Hívási beállítások” ablak')
    ok(pg.locator('#co-single').is_checked() and pg.locator('#co-multi').is_disabled(), 'OB-ben: egyszeres példány, a többszörös tiltva')
    ok(pg.locator('#co-name').input_value() == 'IEC_Timer_0_DB', 'javasolt név: IEC_Timer_0_DB (%s)' % pg.locator('#co-name').input_value())
    pg.screenshot(path=f'{out}/inst_01_callopts.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    esc_editor()
    db = S('const d = S.project.blocks.find((x) => x.name === "IEC_Timer_0_DB"); return d && [d.type, d.instanceOf, d.number]')
    ok(db and db[0] == 'DB' and db[1] == 'IEC_TIMER', 'IEC_Timer_0_DB példány-DB (IEC_TIMER) létrejött: %s' % (db,))
    ok(['TON', 'IEC_Timer_0_DB'] in items('Main'), 'a TON példánya: IEC_Timer_0_DB')
    # mégse: nem kerül be semmi
    n0 = len(items('Main'))
    ci('TOF').dblclick(); pg.wait_for_timeout(300)
    pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(300)
    ok(len(items('Main')) == n0 and S('return S.project.blocks.filter((x) => x.type === "DB").length') == 1, 'Mégse: a TOF nem került be, DB sem jött létre')
    # számláló, él
    ci('CTU').dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('#co-name').input_value() == 'IEC_Counter_0_DB', 'CTU: IEC_Counter_0_DB')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(400); esc_editor()
    ci('R_TRIG').dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('#co-name').input_value() == 'R_TRIG_DB', 'R_TRIG: R_TRIG_DB')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(400); esc_editor()
    ok(S('return S.project.blocks.filter((x) => x.type === "DB").map((x) => x.instanceOf).join(",")') == 'IEC_TIMER,IEC_COUNTER,R_TRIG', 'példány-DB-k: IEC_TIMER, IEC_COUNTER, R_TRIG')

    # projektfa: Programblokkok → Rendszerblokkok → Programerőforrások
    ok(pg.locator('#tree .ti:has-text("Rendszerblokkok")').count() == 1, 'projektfa: Rendszerblokkok mappa')
    if not pg.locator('#tree .ti:has-text("IEC_Timer_0_DB")').count():
        pg.click('#tree .ti:has-text("Rendszerblokkok")'); pg.wait_for_timeout(200)
    if not pg.locator('#tree .ti:has-text("IEC_Timer_0_DB")').count():
        pg.click('#tree .ti:has-text("Programerőforrások")'); pg.wait_for_timeout(200)
    ok(pg.locator('#tree .ti:has-text("Programerőforrások")').count() == 1 and pg.locator('#tree .ti:has-text("IEC_Timer_0_DB")').count() == 1, 'Programerőforrások: IEC_Timer_0_DB')
    pg.click('#tree .ti:has-text("IEC_Timer_0_DB")'); pg.wait_for_timeout(400)
    ok(all(pg.locator('#editor tr[data-sysm="%s"]' % m).count() == 1 for m in ('PT', 'ET', 'IN', 'Q')), 'példány-DB: PT, ET, IN, Q tagok')
    ok('Main' in pg.locator('#sysdb-users').inner_text(), 'példány-DB: a használó hálózat látszik')
    pg.screenshot(path=f'{out}/inst_02_sysdb.png')
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)

    # beillesztés: a másolat új példányt kap (ablak nélkül)
    S('S.sel = { net: 0, ids: [] }')
    tid = S('let id = null; T.walk(S.project.blocks[0].networks[0].root, (x) => { if (x.k === "TON") id = x.id; }); return id')
    pg.locator('#editor .elem[data-id="%s"]' % tid).first.click(); pg.wait_for_timeout(150)
    pg.keyboard.press('Control+c'); pg.wait_for_timeout(100); pg.keyboard.press('Control+v'); pg.wait_for_timeout(400)
    ok(S('return !!S.project.blocks.find((x) => x.name === "IEC_Timer_1_DB" && x.instanceOf === "IEC_TIMER")') is True and ['TON', 'IEC_Timer_1_DB'] in items('Main'), 'beillesztett TON: új példány-DB (IEC_Timer_1_DB)')

    # --- FB: többszörös példány ---
    S('''const fb = { id: T.newId(), name: 'Motor', type: 'FB', number: 1, lang: 'LAD', networks: [T.newNetwork([])], iface: { Input: [{ name: 'Start', type: 'Bool' }], Output: [{ name: 'Fut', type: 'Bool' }] } };
         S.project.blocks.push(fb); window.TaltosStudio.renderAll()''')
    pg.click('#tree .ti:has-text("Motor")'); pg.wait_for_timeout(400)
    ci('TON').dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('#co-multi').is_checked(), 'FB-ben: többszörös példány az alap')
    ok(pg.locator('#co-mname').input_value() == 'IEC_Timer_0_Instance', 'javasolt név: IEC_Timer_0_Instance (%s)' % pg.locator('#co-mname').input_value())
    pg.screenshot(path=f'{out}/inst_03_multi.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400); esc_editor()
    st = S('return (S.project.blocks.find((x) => x.name === "Motor").iface.Static || []).map((v) => v.name + ":" + v.type)')
    ok(st == ['IEC_Timer_0_Instance:IEC_TIMER'], 'Motor Static: IEC_Timer_0_Instance : IEC_TIMER (%s)' % st)
    ok(['TON', '#IEC_Timer_0_Instance'] in items('Motor'), 'a TON példánya: #IEC_Timer_0_Instance')
    # a Static típuslistájában az időzítő-típusok
    ok(pg.locator('#editor select option[value="TON_TIME"]').count() >= 1, 'FB Static típusválasztó: TON_TIME is választható')
    S('''const b = S.project.blocks.find((x) => x.name === "Motor"); T.walk(b.networks[0].root, (x) => { if (x.k === "TON") { x.pins = Object.assign({}, x.pins, { PT: 'T#100ms' }); } });
         b.networks[0].root.items.unshift({ id: T.newId(), t: 'C', k: 'NO', op: '#Start' }); b.networks[0].root.items.push({ id: T.newId(), t: 'O', k: '=', op: '#Fut' }); window.TaltosStudio.renderAll()''')

    # --- FB az FB-ben: Gep hívja a Motort többszörös példánnyal ---
    S('''S.project.blocks.push({ id: T.newId(), name: 'Gep', type: 'FB', number: 2, lang: 'LAD', networks: [T.newNetwork([])], iface: {} }); window.TaltosStudio.renderAll()''')
    pg.click('#tree .ti:has-text("Gep")'); pg.wait_for_timeout(400)
    pg.locator('#cards .cat .ci:has(.n:text-is("Motor"))').first.dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('#ci-sel').input_value() == '__multi', 'FB hívása FB-ben: többszörös példány az alap')
    ok(pg.locator('#ci-mname').input_value() == 'Motor_Instance', 'javasolt név: Motor_Instance')
    pg.screenshot(path=f'{out}/inst_04_fbmulti.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400); esc_editor()
    st = S('return (S.project.blocks.find((x) => x.name === "Gep").iface.Static || []).map((v) => v.name + ":" + v.type)')
    ok(st == ['Motor_Instance:"Motor"'], 'Gep Static: Motor_Instance : "Motor" (%s)' % st)
    ok(['CALL', '#Motor_Instance'] in items('Gep'), 'a hívás példánya: #Motor_Instance')
    S('''const b = S.project.blocks.find((x) => x.name === "Gep"); T.walk(b.networks[0].root, (x) => { if (x.k === "CALL") x.pins = { Start: '%M5.0', Fut: '%M5.1' }; }); window.TaltosStudio.renderAll()''')

    # OB1: a Gep hívása a Gep_DB-vel (egyszeres példány)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    pg.locator('#cards .cat .ci:has(.n:text-is("Gep"))').first.dblclick(); pg.wait_for_timeout(300)
    ok(pg.locator('#ci-sel option[value="__multi"]').count() == 0, 'OB-ben az FB-hívásnak nincs többszörös példánya')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400); esc_editor()

    # -(PT)- tekercs a katalógusban
    ok(ci('-(PT)-').count() == 1, '-(PT)- tekercs a katalógusban')

    # fordítás + szimulátor: a Motor időzítője a Gep példány-DB-jében, a TON 100 ms után Fut = 1
    S('''const ob = S.project.blocks[0]; let call = null; ob.networks.forEach((n) => T.walk(n.root, (x) => { if (x.k === 'CALL') call = x; }));
         const n = T.newNetwork([]); n.root.items.push(call); ob.networks = [n]; window.TaltosStudio.renderAll()''')
    S('''T.walk(S.project.blocks.find((x) => x.name === "Motor").networks[0].root, (x) => { if (x.k === "TON") x.pins.PT = 'T#100ms'; });
         T.walk(S.project.blocks.find((x) => x.name === "Gep").networks[0].root, (x) => { if (x.k === "CALL") x.pins = { Start: '%M5.0', Fut: '%M5.1' }; }); window.TaltosStudio.renderAll()''')
    c = S('const c = T.compileProject(JSON.parse(JSON.stringify(S.project))); return [c.errors.map((e) => e.text || e.msg), c.minFirmware]')
    ok(c[0] == [] and c[1] == '0.14.0', 'fordítás hibátlan, minFirmware 0.14.0 (%s)' % (c,))
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300)
    if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    rd = lambda o: S('const c = S.compiled; return T.readOperandValue(S.sim.vm.mem, T.parseOperand(%r, c.symCtx))' % o)
    S('S.sim.vm.mem[2][5] = 1')   # %M5.0 = Start
    pg.wait_for_timeout(600)
    ok(S('return S.sim.state') == 'RUN' and rd('%M5.1') == 1, 'szimulátor: a Gep → Motor (multipéldány) TON-ja lejárt, Fut = 1')
    ok(rd('"Gep_DB".Motor_Instance.IEC_Timer_0_Instance.Q') == 1, '"Gep_DB".Motor_Instance.IEC_Timer_0_Instance.Q = 1')

    ok(not errors, 'nincs JS-hiba: %s' % errors[:3])
    b.close()

print('\n%d HIBA' % len(fails) if fails else '\nMinden rendben.')
sys.exit(1 if fails else 0)
