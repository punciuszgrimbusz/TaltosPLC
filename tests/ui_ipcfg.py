# TáltosNet-interfész (Studio 0.10.0, fw 0.8.0 – TIA: PROFINET-interfész, Ethernet-címek): IP-cím, maszk, router és eszköznév
# a projektben, alhálózat a hálózati nézetben (zöld vonal), IP-ütközés a fordításban, letöltés előtti ellenőrzés (lapka: hiba,
# IP/név: figyelmeztetés), a cím a PLC-re kerül (zár), online kiosztás, online–offline összevetés blokkonként.
# A PC-n futó firmware ellen (tests/serial_bridge.js). Futtatás: python3 tests/ui_ipcfg.py [kimeneti_mappa]
import sys, os, subprocess, json
import re as _re
FW_VER = _re.search(r'TPLC_FW_VERSION "([^"]+)"', open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'firmware', 'TaltosPLC_Runtime', 'TaltosPLC_Runtime.ino'), encoding='utf-8').read()).group(1)
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

FAKE_SERIAL = """
(() => {
  class BridgePort {
    getInfo() { return { usbVendorId: 0x303A, usbProductId: 0x1001 }; }
    async open() {
      this.alive = true;
      this.readable = new ReadableStream({ start: (c) => {
        const pump = async () => { while (this.alive) { try { const r = new Uint8Array(await (await fetch('/r')).arrayBuffer()); if (r.length) c.enqueue(r); } catch (e) { /* */ } await new Promise((ok) => setTimeout(ok, 10)); } };
        pump();
      } });
      this.writable = new WritableStream({ write: (ch) => fetch('/w', { method: 'POST', body: ch }) });
    }
    async close() { this.alive = false; this.readable = null; this.writable = null; }
    async setSignals() {}
  }
  const port = new BridgePort();
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [port], addEventListener() {} }, configurable: true });
})();
"""
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def drag(pg, a, b):
    x1, y1 = center(a); pg.mouse.move(x1, y1); pg.mouse.down()
    x2, y2 = center(b)
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up()

br = subprocess.Popen(['node', os.path.join(here, 'serial_bridge.js')], stdout=subprocess.PIPE, text=True)
line = br.stdout.readline().strip()
port = int(line.split()[1]) if line.startswith('PORT') else None
ok(port is not None, 'teszthíd elindult (%s)' % line)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_page(viewport={'width': 1600, 'height': 1000})
        pg.add_init_script(FAKE_SERIAL)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
        pg.goto('http://127.0.0.1:%d/' % port); pg.wait_for_timeout(500)
        pg.evaluate("""() => { const T = window.TPLC; const sol = T.createSolution('IP'); const a = T.createPlc('esp32c6-supermini', 'PLC_1'), b = T.createPlc('taltos-c6c', 'PLC_2');
          a.device.netPos = { x: 40, y: 30 }; b.device.netPos = { x: 460, y: 30 }; a.device.pins = []; sol.devices.push(a); b.device.netIf.ip = T.freePlcIp(sol, b); sol.devices.push(b);
          window.TaltosStudio.loadProject(sol, ''); }""")
        pg.wait_for_timeout(300)
        ids = S('return T.plcsOf(S.sol).map((p) => p.id)')
        ok(S('return T.plcsOf(S.sol).map((p) => T.plcIpOf(p.device)).join()') == '192.168.0.1,192.168.0.2', 'új PLC: IP a projektben, az első szabad 192.168.0.x')
        # Eszközkonfiguráció: TáltosNet-interfész kártya
        S('window.TaltosStudio.activatePlc ? 0 : 0'); pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
        card = pg.locator('#netif-card')
        ok(card.count() == 1 and card.locator('[data-nif="mode-project"]').is_checked(), 'Eszközkonfiguráció: TáltosNet-interfész, „IP-cím beállítása a projektben”')
        ok(card.locator('[data-nif="ip"]').input_value() == '192.168.0.1' and card.locator('[data-nif="mask"]').input_value() == '255.255.255.0', 'IP-cím és maszk a mezőkben')
        ok(card.locator('[data-nif="host"]').input_value() == 'taltos-plc-1' and card.locator('[data-nif="nameMode"]').is_checked(), 'eszköznév a projektben (taltos-plc-1)')
        card.locator('[data-nif="gwOn"]').check(); pg.wait_for_timeout(150)
        pg.locator('#netif-card [data-nif="gw"]').fill('10.0.0.1'); pg.locator('#netif-card [data-nif="gw"]').press('Tab'); pg.wait_for_timeout(150)
        pg.keyboard.press('Control+b'); pg.wait_for_timeout(300)
        ok('router' in pg.locator('#netif-card').inner_text() and 'nincs a PLC alhálózatában' in pg.locator('#netif-card').inner_text(), 'hibás router: a kártyán jelzi a fordító')
        pg.locator('#netif-card [data-nif="gw"]').fill('192.168.0.254'); pg.locator('#netif-card [data-nif="gw"]').press('Tab'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{out}/ipcfg_01_card.png')
        # hálózati nézet: WiFi ↔ WiFi → közös alhálózat (zöld vonal), PLC-kártyán az IP
        pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
        ok('192.168.0.1' in pg.locator(f'[data-plcip="{ids[0]}"]').inner_text(), 'PLC-kártyán az IP-cím')
        drag(pg, pg.locator(f'[data-port="plcnet:{ids[0]}"]'), pg.locator(f'[data-port="plcnet:{ids[1]}"]'))
        pg.wait_for_timeout(400)
        sn = S('return T.plcsOf(S.sol).map((p) => p.device.netIf.subnet)')
        ok(sn[0] and sn[0] == sn[1] and S('return S.sol.subnets.length') == 1, 'a kapcsolat közös alhálózatba tette a két PLC-t')
        ok(pg.locator('.nv-wires .nv-subnet').count() == 1 and 'TaltosNet_1 (192.168.0.0/24)' in pg.locator('.nv-wires').inner_html(), 'alhálózat: zöld vonal „TaltosNet_1 (192.168.0.0/24)”')
        pg.screenshot(path=f'{out}/ipcfg_02_net.png')
        pg.locator('.nv-subnet-t').dispatch_event('pointerdown'); pg.wait_for_timeout(250)
        ok(pg.locator('#nv-subnet-tab tbody tr').count() == 2 and '192.168.0.2' in pg.locator('#nv-subnet-tab').inner_text(), 'alhálózat tulajdonságai: tagok IP-vel')
        # IP-ütközés: PLC_2 is 192.168.0.1
        S('T.plcsOf(S.sol)[1].device.netIf.ip = "192.168.0.1"; return 0')
        pg.evaluate(f"() => window.TaltosStudio.activatePlc && window.TaltosStudio.activatePlc('{ids[1]}')"); pg.wait_for_timeout(100)
        r = S('const p = T.plcsOf(S.sol)[1]; return T.compileProject(p, T.plcContext(S.sol, p)).errors.map((e) => e.msg)')
        ok(any('IP-cím ütközés' in m for m in r), 'IP-ütközés az alhálózatban: fordítási hiba ' + json.dumps(r, ensure_ascii=False))
        S('T.plcsOf(S.sol)[1].device.netIf.ip = "192.168.0.2"; return 0')
        # a PUT/GET- és TCP-partner az IP-címével (nem a gépnevével)
        tl = S('const p = T.plcsOf(S.sol)[0]; return T.plcContext(S.sol, p).tcpLinks.map((x) => x.ip)')
        ok(tl == ['192.168.0.2'], 'TáltosNet-partner címe a projektbeli IP: %s' % tl)
        # USB-kapcsolat a PC-s firmware-rel, PLC_1 aktív
        pg.evaluate(f"() => window.TaltosStudio.activatePlc && window.TaltosStudio.activatePlc('{ids[0]}')")
        S(f'return 0')
        pg.click('#tree .ti:has-text("PLC_1")'); pg.wait_for_timeout(200)
        ok(S('return S.project.device.name') == 'PLC_1', 'PLC_1 aktív')
        pg.evaluate("() => { const T = window.TPLC; const S = window.TaltosStudio.S; S.target = 'plc'; }")
        pg.keyboard.press('Control+k'); pg.wait_for_timeout(1500)
        ok(S('return !!S.link') and S('return S.plc.firmware') == FW_VER, 'online kapcsolat (USB), firmware ' + FW_VER)
        # letöltés előnézete
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(1500)
        chk = pg.locator('#dl-checks')
        ok(chk.count() == 1, 'letöltés előnézete: ellenőrzési táblázat')
        txt = chk.inner_text() if chk.count() else ''
        ok(pg.locator('#dl-checks tr[data-dlchk="chip"].dl-ok').count() == 1, 'CPU / lapka egyezik')
        ok(pg.locator('#dl-checks tr[data-dlchk="ip"]').count() == 1 and '192.168.0.1' in txt, 'IP-cím sor: a projektbeli 192.168.0.1 lesz')
        ok(pg.locator('#dl-checks tr[data-dlchk="name"]').count() == 1 and 'taltos-plc-1' in txt, 'eszköznév sor')
        gap = pg.evaluate("() => { const t = document.querySelector('#dl-checks'); return t.tBodies[0].rows[0].getBoundingClientRect().top - t.tHead.rows[0].cells[0].getBoundingClientRect().bottom; }")
        ok(gap > -1.5, 'a táblázat fejléce nem lóg az első sorra (%s px)' % gap)
        pg.screenshot(path=f'{out}/ipcfg_03_preview.png')
        pg.click('.modal .btn.pri:has-text("Betöltés")'); pg.wait_for_timeout(3500)
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(ni['ipCfg']['fixed'] and ni['ipCfg']['ip'] == '192.168.0.1' and ni['ipCfg']['gw'] == '192.168.0.254' and ni['ipCfg']['ipLocked'] and ni['host'] == 'taltos-plc-1', 'a PLC-n: fix 192.168.0.1, router, zárolva, eszköznév ' + json.dumps(ni['ipCfg']))
        # online kiosztás: a projektből adott címnél tiltva (a jobb oldali „Online eszközök” kártyáról)
        pg.click('.cards-tabs button:has-text("Online eszközök")'); pg.wait_for_timeout(300)
        pg.click('#btn-assign-ip'); pg.wait_for_timeout(600)
        ok(pg.locator('#as-locked').count() == 1 and pg.locator('#as-ip-go').is_disabled() and pg.locator('#as-name-go').is_disabled(), 'online kiosztás: a projektből adott IP/név zárolva')
        pg.screenshot(path=f'{out}/ipcfg_04_assign.png')
        pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(200)
        # online–offline összevetés
        pg.click('#btn-compare'); pg.wait_for_timeout(800)
        st = pg.evaluate("() => Array.from(document.querySelectorAll('#cmp-tab tbody tr')).map((r) => r.dataset.cmp + ':' + r.className)")
        ok(len(st) >= 3 and all('cmp-same' in x for x in st), 'összevetés: minden azonos ' + json.dumps(st))
        pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(200)
        S('S.project.blocks[0].comment = "módosítva"; S.project.blocks.push({ type: "FC", number: 5, name: "Uj", lang: "LAD", networks: [] }); T.normalizeProject(S.project); return 0')
        pg.click('#btn-compare'); pg.wait_for_timeout(800)
        ok(pg.locator('#cmp-tab tr[data-cmp="OB1"].cmp-diff').count() == 1, 'összevetés: a módosított OB1 eltér')
        ok(pg.locator('#cmp-tab tr[data-cmp="FC5"].cmp-off').count() == 1, 'összevetés: az új FC5 csak offline')
        ok(pg.locator('#cmp-tab tr[data-cmp="hw"].cmp-same').count() == 1, 'összevetés: a hardverkonfiguráció azonos')
        pg.screenshot(path=f'{out}/ipcfg_05_compare.png')
        pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(200)
        # „közvetlenül az eszközön” → letöltés után online kiosztható
        S('S.project.device.netIf.ipMode = "device"; S.project.device.netIf.nameMode = "device"; return 0')
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(1500)
        pg.click('.modal .btn.pri:has-text("Betöltés")'); pg.wait_for_timeout(3000)
        pg.click('#btn-assign-ip'); pg.wait_for_timeout(600)
        ok(pg.locator('#as-locked').count() == 0 and pg.locator('#as-ip-go').is_enabled(), 'IP az eszközön: online kiosztható')
        pg.fill('#as-ip', '192.168.0.50'); pg.click('#as-ip-go'); pg.wait_for_timeout(500)
        pg.fill('#as-name', 'szerelo-allomas'); pg.click('#as-name-go'); pg.wait_for_timeout(500)
        ok('Kész' in pg.locator('#as-msg').inner_text(), 'kiosztva: ' + pg.locator('#as-msg').inner_text())
        pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(200)
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(ni['ipCfg']['ip'] == '192.168.0.50' and ni['host'] == 'szerelo-allomas' and not ni['ipCfg']['ipLocked'], 'a PLC-n: 192.168.0.50, szerelo-allomas')
        # lapka-eltérés: S3 a projektben, C6 a vonalon → a letöltés nem indítható
        S('S.project.device.cpu = "taltos-s3"; S.project.device.profile = T.catalogPlc("taltos-s3").profile; S.project.device.pins = []; return 0')
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(1500)
        ok(pg.locator('#dl-checks tr[data-dlchk="chip"].dl-err').count() == 1 and pg.locator('.modal .btn:has-text("Betöltés")').count() == 0, 'eltérő lapka: hiba, nincs „Betöltés” gomb')
        pg.screenshot(path=f'{out}/ipcfg_06_chip.png')
        pg.click('.modal .btn:has-text("Mégse")')
        ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
        b.close()
finally:
    br.kill()
print('\nTáltosNet-interfész UI-teszt: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
