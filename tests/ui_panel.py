# HMI-panel az Eszközök és hálózatok nézetben (Studio 0.5.12, saját HMI: 0.5.13): katalógusból behúzás, bekötés RS485-ön (Modbus RTU, a PLC a
# master) és hálózaton (Modbus TCP, a PLC a kliens), állapotbájt + PLC-változó, felügyeleti idő, elvárt konfiguráció,
# panel-projekt mentése, programkép (MBR1 panel-tétel, HMP1 függelék), kapcsolat bontása, törlés.
# Futtatás: python3 tests/ui_panel.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def drag(pg, a, b):
    x1, y1 = center(a); pg.mouse.move(x1, y1); pg.mouse.down()
    if isinstance(b, tuple): x2, y2 = b
    else: x2, y2 = center(b)
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, accept_downloads=True)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    # álpanel a Web Serial helyén: a Táltos HMI-panel firmware USB-protokollja (C_INFO 'THMI', fájlfeltöltés, WiFi)
    pg.add_init_script("""(() => {
      window.__panel = { file: null, net: null, cmds: [] };
      let ctl = null, buf = [], up = [];
      const reply = (cmd, p) => setTimeout(() => ctl && ctl.enqueue(window.TPLC.frame(cmd | 0x80, p)), 5);
      const handle = (cmd, p) => {
        window.__panel.cmds.push(cmd);
        if (cmd === 1) { const o = new Array(208).fill(0); [...'0.1.0'].forEach((c, i) => o[24 + i] = c.charCodeAt(0)); [...'THMI'].forEach((c, i) => o[180 + i] = c.charCodeAt(0)); reply(cmd, o); }
        else if (cmd === 0x30) { up = []; reply(cmd, [0]); }
        else if (cmd === 0x31) { up.push(...p.slice(4)); reply(cmd, [0]); }
        else if (cmd === 0x32) { window.__panel.file = new TextDecoder().decode(new Uint8Array(up)); reply(cmd, [0]); }
        else if (cmd === 0x40) { window.__panel.net = Array.from(p); reply(cmd, [0]); }
        else reply(cmd, [6]);
      };
      const port = {
        readable: null, writable: null,
        async open() {
          this.readable = new ReadableStream({ start(c) { ctl = c; } });
          this.writable = new WritableStream({ write(chunk) {
            buf.push(...chunk);
            while (buf.length >= 6) {
              if (buf[0] !== 0xA5 || buf[1] !== 0x5A) { buf.shift(); continue; }
              const len = buf[2] | (buf[3] << 8);
              if (buf.length < len + 6) break;
              const f = buf.splice(0, len + 6);
              handle(f[4], f.slice(5, 4 + len));
            }
          } });
        },
        async close() { try { ctl.close(); } catch (e) {} ctl = null; },
        async setSignals() {}, getInfo() { return { usbVendorId: 0x1A86 }; },
      };
      Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [port], addEventListener() {} } });
    })()""")
    pg.goto(url); pg.wait_for_timeout(400)
    # Táltos C6C, két változóval (a panelnek saját HMI-je van, a PLC-nek nincs webes HMI-je)
    pg.evaluate("""() => {
      const T = window.TPLC; const sol = T.createSolution('Panelteszt'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      plc.tags.push({ name: 'Start', type: 'Bool', addr: '%M0.0', comment: '' }, { name: 'Homers', type: 'Real', addr: '%MD4', comment: '' });
      window.TaltosStudio.loadProject(sol, '');
    }"""); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-cat-it[data-pmodel="tpanel7"]').count() == 1, 'a katalógusban ott a Táltos Panel 7"')
    cv = pg.locator('#nv-canvas').bounding_box()
    drag(pg, pg.locator('.nv-cat-it[data-pmodel="tpanel7"]'), (cv['x'] + 360, cv['y'] + 330))
    pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.filter((d) => d.type === "hmipanel").length') == 1 and pg.locator('.nv-pn.free').count() == 1, 'panel a vásznon (bekötetlen)')
    ok(pg.locator('#tree .ti:has-text("Panel_1")').count() == 1, 'a panel a projektnavigátorban')
    # bekötés RS485-ön: a panel RS485-portjából a PLC RS485-portjára
    drag(pg, pg.locator('[data-port$=":rtu"]'), pg.locator('[data-port^="plc:"]'))
    pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)   # GPIO6/7 felszabadítása
    d = S('return S.sol.devices.find((d) => d.type === "hmipanel")')
    ok(d['master'] and d['conn'] == 'rtu' and d['statusAddr'] == '%IB40', 'bekötve RS485-ön, állapotbájt %IB40: ' + json.dumps({k: d[k] for k in ('conn', 'slave', 'statusAddr')}))
    ok(S('return !S.project.hmi'), 'a PLC nem kap webes HMI-t – a panelnek saját HMI-je van')
    ok(S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); return d.hmi.size === "800x480" && d.hmi.screens.length === 1'), 'a panel HMI-je: egy üres 800×480-as képernyő')
    ok(S('return S.project.tags.some((t) => t.name === "Panel_1_Allapot" && t.addr === "%IB40")'), 'PLC-változó az állapotbájtnak')
    ok(pg.locator('.nv-errs').count() == 0, 'üres panel-HMI: nincs hiba')
    # a panel képernyői a fában, a panel alatt
    pg.click('#tree .ti:has-text("Panel_1 [")'); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Képernyők") >> nth=-1'); pg.wait_for_timeout(200)
    ok(pg.locator('#tree .ti:has-text("Főképernyő")').count() == 1 and pg.locator('#tree .ti:has-text("Panel futtatása")').count() == 1, 'a fában: Panel_1 → Képernyők → Főképernyő, Panel futtatása')
    pg.click('#tree .ti:has-text("Főképernyő")'); pg.wait_for_timeout(300)
    ok(S('return S.active.startsWith("hmi:")') and 'Panel_1: Főképernyő' in pg.locator('#tabs').inner_text(), 'a panel képernyője megnyílt (fül: Panel_1: Főképernyő)')
    ok(pg.locator('#hmi-size-fixed').count() == 1 and pg.locator('#hmi-size').count() == 0 and pg.locator('#hmi-reflow').count() == 0, 'panelnél a képernyőméret rögzített, nincs telefonos átrendezés')
    pg.evaluate('() => window.TaltosStudio.HE.addObject("lamp")'); pg.wait_for_timeout(200)
    ok(S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); return d.hmi.screens[0].objects.length === 1 && !S.project.hmi'), 'új elem a panel képernyőjén (nem a PLC webes HMI-jén)')
    ok('nincs változó rendelve' in pg.locator('.nv-errs, #insp').first.inner_text() or S('return S.compiled.warnings.some((w) => w.where === "hmi" && /Panel_1/.test(w.msg))'), 'kötetlen panel-elem: a PLC fordításában figyelmeztetés')
    # a panel képernyőjének tartalma
    pg.evaluate("""() => { const st = window.TaltosStudio; st.mutate(() => { const sc = st.S.sol.devices.find((d) => d.type === 'hmipanel').hmi.screens[0];
      sc.objects.length = 0;
      sc.objects.push({ id: 'b1', type: 'button', x: 20, y: 20, w: 140, h: 56, tag: '"Start"', text: 'Start', mode: 'push' }, { id: 'v1', type: 'value', x: 20, y: 100, w: 170, h: 48, tag: '"Homers"', unit: '°C' }); }); }""")
    pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(out, 'panel_screen_edit.png'))
    ok(S('return S.compiled.ok && S.compiled.minFirmware === "0.8.0"'), 'fordítás rendben, firmware 0.8.0 (IP a projektben)')
    pt = S('return T.readImageHeader(S.compiled.image).panelTabs')
    ok(pt and len(pt) == 1 and pt[0]['tags'] == 2, 'HPT1: a panel elvárt változótáblája a programképben (2 változó)')
    # előnézet a szimulátorral
    pg.evaluate('() => window.TaltosStudio.HE.openPreview()'); pg.wait_for_timeout(300)
    ok(pg.locator('#hmi-pv').count() == 0 or 'Panel-futtatás' in pg.locator('#hmi-pv').inner_text(), 'előnézet: panel-futtatás')
    pg.evaluate('() => window.TaltosStudio.HE.closePreview()')
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(200)
    pg.evaluate("() => { const st = window.TaltosStudio; st.S.netSel = { kind: 'pnl', id: st.S.sol.devices.find((d) => d.type === 'hmipanel').id }; st.renderAll(); }"); pg.wait_for_timeout(200)
    h = S('return T.readImageHeader(S.compiled.image).modbus')
    ok(h and len(h['items']) == 1 and h['items'][0]['fc'] == 80 and h['items'][0]['slave'] == 10 and h['items'][0]['st'] == 40 and h['items'][0]['per'] == 200, 'MBR1: panel-tétel (fc 80, slave 10, IB40, 200 ms)')
    ok(pg.locator('.nv-wires .nv-drop.v').count() == 2 and pg.locator('.nv-wires .nv-bus2').count() == 1, 'a panel a PLC RS485-buszán')
    ok('3000' not in pg.locator('[data-pnwd]').inner_text() and '1000 ms' in pg.locator('[data-pnwd]').inner_text(), 'felügyeleti idő: 3 × 200 ms → legalább 1 s')
    ok(pg.locator('#nv-pn-cfg').count() == 1 and '2 változó, 3 regiszter' in pg.locator('#nv-pn-cfg').inner_text(), 'elvárt konfiguráció: 2 változó, 3 regiszter')
    ok(pg.locator('#nv-pn-map tbody tr').count() == 2 and '101–102' in pg.locator('#nv-pn-map').inner_text(), 'regisztertérkép (Real: 2 regiszter)')
    pg.fill('input[data-pnp="periodMs"]', '500'); pg.press('input[data-pnp="periodMs"]', 'Tab'); pg.wait_for_timeout(300)
    ok('1500 ms' in pg.locator('[data-pnwd]').inner_text(), 'felügyeleti idő követi a frissítési időt (1500 ms)')
    with pg.expect_download() as dl:
        pg.click('#nv-pn-save')
    pj = json.load(open(dl.value.path()))
    ok(pj['format'] == 'taltos-panel' and pj['conn']['slave'] == 10 and pj['watchdogMs'] == 1500 and len(pj['tags']) == 2 and pj['hmi']['screens'][0]['objects'][0]['tag'] == 0, 'panel-projekt: kapcsolat, felügyelet, változók, képernyők')
    ok(pj['sig'] == S('return T.crc32(T.compileHmi(T.panelHmiProject(S.project, S.sol.devices.find((d) => d.type === "hmipanel")), S.compiled).tagsBin)') and pj['sig'] == pt[0]['sig'], 'aláírás = a panel változótáblájának CRC32-je = a PLC programképében lévő elvárt tábláé')
    pg.screenshot(path=os.path.join(out, 'panel_rtu.png'))
    # hálózatra: kapcsolat → WiFi (Modbus TCP)
    pg.select_option('select[data-pnp="conn"]', 'wifi'); pg.wait_for_timeout(400)
    d = S('return S.sol.devices.find((d) => d.type === "hmipanel")')
    ok(d['conn'] == 'wifi' and d['host'] == 'taltos-panel-1', 'hálózaton, eszköznév: taltos-panel-1')
    ok(pg.locator('.nv-wires .nv-subnet').count() == 1 and pg.locator('.nv-wires .nv-drop.g.wifi').count() == 2 and pg.locator('.nv-wires .nv-bus2').count() == 0, 'Modbus TCP: a PLC és a panel egy alhálózatban, WiFi = szaggatott leágazás')
    hp = S('return T.readImageHeader(S.compiled.image)')
    ok(hp['panels'] and hp['panels'][0]['host'] == 'taltos-panel-1' and hp['panels'][0]['per'] == 500 and hp['panels'][0]['st'] == 40 and not hp.get('modbus'), 'HMP1: eszköznév, frissítési idő, állapotbájt; nincs RTU-tétel')
    pg.fill('input[data-pnp="ip"]', '192.168.1.300'); pg.press('input[data-pnp="ip"]', 'Tab'); pg.wait_for_timeout(300)
    ok('érvénytelen IP-cím' in pg.locator('.nv-errs').inner_text(), 'hibás IP-cím: hiba')
    pg.fill('input[data-pnp="ip"]', '192.168.1.50'); pg.press('input[data-pnp="ip"]', 'Tab'); pg.wait_for_timeout(300)
    ok(S('return T.readImageHeader(S.compiled.image).panels[0].ip') == '192.168.1.50', 'fix IP a programképben')
    pg.screenshot(path=os.path.join(out, 'panel_tcp.png'))
    # letöltés a panelre USB-n: WiFi-adatokkal
    pg.click('#nv-pn-dl'); pg.wait_for_timeout(300)
    ok(pg.locator('.modal #pn-ssid').count() == 1, 'letöltés: WiFi-hálózat bekérése')
    pg.fill('#pn-ssid', 'Muhely'); pg.fill('#pn-pass', 'titok1234'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(1500)
    pf = S('return window.__panel.file')
    pj2 = json.loads(pf) if pf else {}
    ok(pj2.get('format') == 'taltos-panel' and pj2['conn']['type'] == 'wifi' and pj2['conn']['ip'] == '192.168.1.50' and pj2['conn']['host'] == 'taltos-panel-1', 'letöltés: a panel-projekt a panelre került (WiFi, eszköznév, fix IP)')
    net = S('return window.__panel.net')
    ok(net and net[0] & 1 and bytes(net[1:7]) == b'Muhely' and bytes(net[34:43]) == b'titok1234' and bytes(net[99:113]) == b'taltos-panel-1', 'letöltés: WiFi (SSID, jelszó, eszköznév) a panelre')
    # kapcsolat kijelölése és bontása (Delete)
    pg.evaluate("() => { const st = window.TaltosStudio; st.S.netSel = { kind: 'pwire', id: st.S.sol.devices.find((d) => d.type === 'hmipanel').id }; st.renderAll(); }"); pg.wait_for_timeout(200)
    ok(pg.locator('#nv-unlink').count() == 1, 'a kapcsolat tulajdonságai')
    pg.click('#nv-unlink'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.find((d) => d.type === "hmipanel").master') is None and not S('return T.readImageHeader(S.compiled.image).panels'), 'kapcsolat bontva, a programképből is kikerült')
    # vonalhúzás a LAN-portból a PLC WiFi-portjára
    drag(pg, pg.locator('[data-port$=":eth"][data-port^="pnl:"]'), pg.locator('[data-port^="plcnet:"]'))
    pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.find((d) => d.type === "hmipanel").conn') == 'eth' and pg.locator('.nv-wires .nv-drop.g:not(.wifi)').count() == 1 and pg.locator('.nv-wires .nv-drop.g.wifi').count() == 1, 'ETH-port → PLC WiFi: újra bekötve (TCP), az Ethernet folytonos, a WiFi szaggatott vonal')
    pg.screenshot(path=os.path.join(out, 'panel_eth.png'))
    # rossz párosítás: RS485 → WiFi
    drag(pg, pg.locator('[data-port$=":rtu"]'), pg.locator('[data-port^="plcnet:"]'))
    pg.wait_for_timeout(200)
    ok(S('return S.sol.devices.find((d) => d.type === "hmipanel").conn') == 'eth', 'RS485-port a WiFi-portra: nem köt át')
    # mentés/betöltés: a panel megmarad
    js = S('return JSON.stringify(S.sol)')
    pg.evaluate('(j) => window.TaltosStudio.loadProject(JSON.parse(j), "")', js); pg.wait_for_timeout(300)
    ok(S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); return !!d && d.conn === "eth" && d.ip === "192.168.1.50" && d.hmi.screens[0].objects.length === 2'), 'projektfájlban megmarad (a panel képernyőivel)')
    # régi (0.5.12-es) projekt: a panel még a PLC webes HMI-jét mutatta → betöltéskor saját másolatot kap
    pg.evaluate("""() => {
      const T = window.TPLC; const sol = T.createSolution('Regi'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      plc.tags.push({ name: 'Start', type: 'Bool', addr: '%M0.0', comment: '' });
      plc.hmi = { name: 'HMI_1', size: '800x480', start: 's1', screens: [{ id: 's1', name: 'Fő', objects: [{ id: 'n1', type: 'nav', x: 0, y: 0, w: 100, h: 40, target: 's2' }] }, { id: 's2', name: 'Másik', objects: [{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, tag: '"Start"' }] }] };
      const pn = T.createPanel(sol); delete pn.hmi; pn.master = plc.id; sol.devices.push(pn);
      window.TaltosStudio.loadProject(JSON.parse(JSON.stringify(sol)), '');
    }"""); pg.wait_for_timeout(300)
    mig = S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); const s = d.hmi.screens; return { n: s.length, ids: s.map((x) => x.id), nav: s[0].objects[0].target, start: d.hmi.start, web: S.sol.devices[0].hmi.screens.length }')
    ok(mig['n'] == 2 and 's1' not in mig['ids'] and mig['nav'] == mig['ids'][1] and mig['start'] == mig['ids'][0] and mig['web'] == 2, 'régi projekt: a panel a PLC HMI-jének másolatát kapja (új azonosítók, képernyőváltó és kezdőképernyő átírva): ' + json.dumps(mig))
    # törlés
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(200)
    pg.evaluate("() => { const st = window.TaltosStudio; st.S.netSel = { kind: 'pnl', id: st.S.sol.devices.find((d) => d.type === 'hmipanel').id }; st.renderAll(); }"); pg.wait_for_timeout(200)
    pg.click('.nv-props .btn.warn'); pg.wait_for_timeout(200); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.some((d) => d.type === "hmipanel")') is False and S('return S.project.tags.some((t) => t.name === "Panel_1_Allapot")') is False, 'törölve, az állapotbájt változója is')
    # 0.5.14: panel az „Új eszköz hozzáadása” ablakból; webes HMI új képernyője a webes HMI-hez kerül; hálózat törlése
    pg.evaluate("""() => {
      const T = window.TPLC; const sol = T.createSolution('P2'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      plc.tags.push({ name: 'Start', type: 'Bool', addr: '%M0.0', comment: '' });
      plc.hmi = { name: 'HMI_1', size: '800x480', screens: [] }; T.normalizeHmi(plc);
      window.TaltosStudio.loadProject(sol, '');
    }"""); pg.wait_for_timeout(300)
    pg.evaluate('() => { window.TaltosStudio.addDeviceDialog(); }'); pg.wait_for_timeout(300)
    ok(pg.locator('.cat-it[data-cat="pnl:tpanel7"]').count() == 1, 'az „Új eszköz hozzáadása” ablakban ott a HMI-panel')
    pg.click('.cat-it[data-cat="pnl:tpanel7"]'); pg.wait_for_timeout(200)
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(500)
    for _ in range(3):
        if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pn = S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); return d && { name: d.name, master: !!d.master, conn: d.conn, act: S.active }')
    ok(pn and pn['name'] == 'Panel_1' and pn['master'] and pn['conn'] == 'rtu' and pn['act'].startswith('hmi:'), 'panel felvéve az ablakból, bekötve RS485-ön, a képernyője nyitva: ' + json.dumps(pn))
    ok(S('const d = S.sol.devices.find((d) => d.type === "hmipanel"); return S.active === "hmi:" + d.hmi.screens[0].id'), 'a nyitott képernyő a panelé')
    # a panel képernyője nyitva van – a webes HMI „Új képernyő”-je mégis a webes HMI-hez tesz képernyőt
    pg.evaluate("() => { const st = window.TaltosStudio; const id = st.S.project.id; st.S.treeOpen.add(id + ':hmi'); st.S.treeOpen.add(id + ':scrF'); st.renderAll(); }"); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Új képernyő") >> nth=0'); pg.wait_for_timeout(300)
    cnt = S('return [S.project.hmi.screens.length, S.sol.devices.find((d) => d.type === "hmipanel").hmi.screens.length]')
    ok(cnt == [2, 1], 'webes HMI alatti „Új képernyő”: a webes HMI-hez került (webes, panel): ' + json.dumps(cnt))
    # hálózat törlése: a buszt kijelölve Delete
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(400)
    ok(pg.locator('.nv-wires [data-wk="bus"]').count() == 1, 'a Modbus RTU busz kijelölhető')
    pg.evaluate("() => { const st = window.TaltosStudio; st.S.netSel = { kind: 'bus', id: st.S.project.id }; st.renderAll(); }"); pg.wait_for_timeout(300)
    ok(pg.locator('#nv-bus-del').count() == 1 and 'Panel_1' in pg.locator('#nv-props').inner_text(), 'a hálózat tulajdonságai: a buszon lévő eszközök, törlés gomb')
    pg.click('#nv-bus-del'); pg.wait_for_timeout(200); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.sol.devices.find((d) => d.type === "hmipanel").master') is None and pg.locator('.nv-wires .nv-bus2').count() == 0 and S('return S.sol.devices.some((d) => d.type === "hmipanel")'), 'hálózat törölve: a panel levált, de megmaradt')
    pg.screenshot(path=os.path.join(out, 'panel_bus_deleted.png'))
    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors))
    b.close()
if fails:
    print('\nHIBÁK:', len(fails)); sys.exit(1)
print('\nHMI-panel UI-teszt: minden rendben.')
