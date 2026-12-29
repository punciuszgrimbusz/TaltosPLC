# Klímavezérlők mint szimulációs eszközök (Studio 0.21.0): Ethernet a szimulált PLC-n, ipari switch, Modbus TCP-s terepi
# eszköz a hálózati nézetben, váltás RS485-re, a szimulátorban maguktól válaszolnak
# Futtatás: python3 tests/ui_simdev.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, json
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails, errors = [], []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def drag(pg, a, b):
    x1, y1 = center(a); pg.mouse.move(x1, y1); pg.mouse.down()
    x2, y2 = b if isinstance(b, tuple) else center(b)
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up(); pg.wait_for_timeout(250)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, device_scale_factor=2)
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("() => { const T = TPLC, sol = T.createSolution('Klíma'); sol.devices.push(T.createPlc(T.SIM_CPU, 'PLC_1')); TaltosStudio.loadProject(sol, ''); }"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-port.eth[data-port^="plceth:"]:not(.none)').count() == 1, 'a szimulált PLC-nek van élő ETH-portja')
    ok(pg.locator('.nv-cat-it[data-tdd^="taltos-sim-"]').count() == 4 and 'Szimulációs eszközök' in pg.inner_text('.nv-side'), 'négy szimulációs eszköz a katalógusban')
    cv = pg.locator('#nv-canvas').bounding_box()
    cat = lambda q: (pg.locator(q).scroll_into_view_if_needed(), pg.locator(q))[1]
    drag(pg, cat('.nv-cat-it[data-swmodel="sw8"]'), (cv['x'] + 500, cv['y'] + 60))
    ok(S('return S.sol.devices.filter((d) => d.type === "netsw").length') == 1 and pg.locator('.nv-sw.free').count() == 1, 'switch a vásznon, bekötetlenül')
    drag(pg, pg.locator('[data-port^="plceth:"]'), pg.locator('[data-port^="sw:"]'))
    ok(S('const sw = S.sol.devices.find((d) => d.type === "netsw"); return !!sw.subnet && sw.subnet === S.project.device.netIf.subnet && S.sol.subnets.length === 1'), 'PLC ETH → switch: közös alhálózat jött létre')
    # vezérlők a vászonra, ETH-porttal a switchre
    for i, k in enumerate(('futes', 'para', 'szell')):
        drag(pg, cat(f'.nv-cat-it[data-tdd="taltos-sim-{k}"]'), (cv['x'] + 120 + i * 220, cv['y'] + 330))
        d = pg.locator('.nv-fd.free'); ok(d.count() == 1 and d.locator('.nv-port').count() == 2, f'{k}: RS485- és ETH-port')
        drag(pg, d.locator('[data-port$=":eth"]'), pg.locator('[data-port^="sw:"]'))
    F = lambda: S('return S.sol.devices.filter((d) => d.type === "mbdev").map((d) => [d.name, d.conn, d.ip, !!d.master, d.iAddr, d.qAddr, d.statusAddr])')
    f = F(); ok([x[1:4] for x in f] == [['eth', f'192.168.0.{i}', True] for i in (11, 12, 13)], 'mindhárom Etherneten, saját IP-címmel ' + json.dumps(f))
    m = S('return S.compiled.errors.concat(S.compiled.warnings).map((e) => e.msg).filter((x) => !x.includes("Üres hálózat"))'); ok(m == [], 'fordítás hiba és figyelmeztetés nélkül ' + str(m))
    ok(S('return ["SIM_F_1_Alapjel", "SIM_F_1_Teljesitmeny", "SIM_F_1_Uzem", "SIM_V_1_Alapjel"].every((n) => S.project.tags.some((t) => t.name === n))'), 'PLC-változók felvéve')
    pg.click('#nv-arrange'); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/simdev_halozat.png')
    ok(pg.locator('.nv-wires .nv-drop.g').count() == 5, 'öt leágazás az alhálózaton')
    pg.click('[data-nvmode="conn"]'); pg.wait_for_timeout(200); ok(pg.locator('.nv-wires .nv-conn').count() == 3, 'Kapcsolatok nézet: három Modbus TCP-kapcsolat'); pg.click('[data-nvmode="net"]'); pg.wait_for_timeout(200)
    # azonos IP: hiba; a switch nélküli háló: figyelmeztetés
    pg.locator('.nv-fd', has_text='SIM_P_1').click(); pg.wait_for_timeout(200)
    pg.fill('[data-fdp="ip"]', '192.168.0.11'); pg.keyboard.press('Tab'); pg.wait_for_timeout(300)
    ok('SIM_F_1 is használja' in S('return S.compiled.errors.map((e) => e.msg).join("|")'), 'foglalt IP-cím: fordítási hiba')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300); ok(S('return S.compiled.errors.length') == 0, 'visszavonva rendben')
    pg.locator('.nv-sw').click(); pg.wait_for_timeout(200); ok('4: PLC_1' in pg.inner_text('[data-swp="used"]'), 'switch: négy rákötött eszköz')
    pg.click('#nv-sw-del'); pg.wait_for_timeout(200); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok('nincs switch' in S('return S.compiled.warnings.map((e) => e.msg).join("|")'), 'switch nélkül figyelmeztet'); pg.click('#editor .edbar b'); pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    # program és szimulátor: a vezérlők maguktól válaszolnak
    pg.evaluate('''() => { const st = TaltosStudio, T = TPLC; st.mutate(() => { st.S.project.blocks[0].networks = [['F', 2500], ['P', 1200], ['V', 400]].map(([k, v]) => T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: String(v), OUT1: `"SIM_${k}_1_Alapjel"` } }])); }); st.renderAll(); }'''); pg.wait_for_timeout(300)
    ok(S('return S.compiled.errors.map((e) => e.msg)') == [], 'a program lefordul')
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(400)
    if pg.locator('.modal .btn.pri').count(): pg.locator('.modal .btn.pri').click(); pg.wait_for_timeout(300)
    if S('return S.sims[S.project.id].state') != 'RUN': pg.evaluate('() => { TaltosStudio.S.sims[TaltosStudio.S.project.id].state = "RUN"; }')
    V = lambda n: S(f'const t = S.project.tags.find((x) => x.name === "{n}"), a = T.parseAddress(t.addr), m = S.sims[S.project.id].vm.mem[0]; return a.width === 0 ? m[a.offset] >> a.bit & 1 : m[a.offset] << 8 | m[a.offset + 1]')
    pg.wait_for_timeout(4500)
    ok([V(f'SIM_{k}_1_Teljesitmeny') for k in 'FPV'] == [2500, 1200, 400] and V('SIM_F_1_Uzem') == 1, 'Modbus TCP: alapjel ki, teljesítmény vissza')
    pg.click('#tree .ti:has-text("SIM_F_1")'); pg.wait_for_timeout(500)
    ok('teljesítmény 2' in pg.inner_text('[data-simdev]'), 'élő állapot a tulajdonságoknál: ' + pg.inner_text('[data-simdev]')); pg.screenshot(path=f'{out}/simdev_tulajdonsagok.png')
    pg.uncheck('[data-simin="en"]'); pg.wait_for_timeout(700); ok(V('SIM_F_1_Teljesitmeny') == 0 and V('SIM_F_1_Engedely') == 0, 'engedélyező jel nélkül áll')
    pg.uncheck('[data-simin="power"]'); pg.wait_for_timeout(1700); ok(S('const d = S.sol.devices.find((x) => x.name === "SIM_F_1"); return S.sims[S.project.id].vm.mem[0][T.parseAddress(d.statusAddr).offset]') == 1, 'táp nélkül az állapotbájt 1 (nem válaszol)')
    # átkötés RS485-re: az adatcímek maradnak, kérésenként egy állapotbájt lesz
    a = [x[4:6] for x in F()][0]
    pg.select_option('[data-fdp="master"]', S('return S.project.id')); pg.wait_for_timeout(400)
    f = F()[0]; ok(f[1] == 'rtu' and f[4:6] == a and S('return S.compiled.errors.length') == 0, 'átkötve RS485-re, a címek maradtak')
    ok(S('const n = S.project.tags.map((t) => t.name); return n.includes("SIM_F_1_Allapot_2") && !n.includes("SIM_F_1_Allapot")'), 'állapotváltozók átálltak'); ok(pg.locator('.nv-wires .nv-bus2').count() == 1, 'megjelent az RS485-busz')
    # mentés, visszatöltés
    n = S('const s = T.normalizeSolution(JSON.parse(JSON.stringify(S.sol))); return s.devices.filter((d) => d.conn === "eth").length + "/" + s.devices.filter((d) => d.type === "netsw" && d.subnet).length'); ok(n == '2/1', 'mentés után is megvan ' + n)
    # az „Új eszköz hozzáadása” ablakban is
    pg.click('#editor .edbar .btn.pri'); pg.wait_for_timeout(300); pg.click('.cat-it[data-cat="tdd:taltos-sim-futes"]'); pg.wait_for_timeout(200); pg.select_option('#cat-fconn', 'eth'); pg.screenshot(path=f'{out}/simdev_uj.png')
    pg.click('.modal .mf .btn.pri'); pg.wait_for_timeout(400); f = F(); ok(len(f) == 4 and f[3][1] == 'eth' and f[3][2] not in ('192.168.0.12', '192.168.0.13'), 'párbeszédből Ethernetre kötve ' + json.dumps(f[-1]))
    # távoli I/O-állomás: a bemenetei a tulajdonságoknál kapcsolhatók, a kimenetei látszanak
    pg.evaluate('''() => { const st = TaltosStudio, T = TPLC, sol = T.createSolution('RIO'), plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.space = 'sim'; sol.devices.push(plc); const d = T.createFieldDevice(sol, T.findTdd(sol, 'taltos-sim-io'), 'SIM_IO_1'); d.conn = 'eth'; d.ip = '192.168.0.21'; d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); plc.tags.push(...T.fieldDeviceTags(sol, d)); plc.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"SIM_IO_1_DI3"' }, { t: 'O', k: '=', op: '"SIM_IO_1_DQ9"' }])]; st.S.dirty = false; st.loadProject(sol, ''); }'''); pg.wait_for_timeout(400)
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(400)
    if pg.locator('.modal .btn.pri').count(): pg.locator('.modal .btn.pri').click(); pg.wait_for_timeout(300)
    if S('return S.sims[S.project.id].state') != 'RUN': pg.evaluate('() => { TaltosStudio.S.sims[TaltosStudio.S.project.id].state = "RUN"; }')
    pg.click('#tree .ti:has-text("SIM_IO_1")'); pg.wait_for_timeout(400); ok(pg.locator('[data-simdi]').count() == 16 and 'egy sem' in pg.inner_text('[data-simdev]'), 'SIM-IO: 16 kapcsolható bemenet')
    pg.check('[data-simdi="3"]'); pg.wait_for_timeout(900); ok('DQ9' in pg.inner_text('[data-simdev]'), 'DI3 → program → DQ9: ' + pg.inner_text('[data-simdev]')); pg.screenshot(path=f'{out}/simdev_io.png')
    pg.uncheck('[data-simin="en"]'); pg.wait_for_timeout(500); ok('nincs terhelési táp' in pg.inner_text('[data-simdev]'), 'terhelési táp nélkül nincs kimenet')
    b.close()
if errors: print('Lapfutási hibák:', errors)
print('HIBA' if fails or errors else 'UI szimulációs eszközök rendben.')
sys.exit(1 if fails or errors else 0)
