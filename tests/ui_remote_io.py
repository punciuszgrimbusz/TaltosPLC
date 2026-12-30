# Táltos IO-N (Arduino Nano/Uno távoli I/O): behúzás a katalógusból, bekötés a PLC RS485-portjára, bitenkénti
# PLC-változók (%I20.0 = DI0, %Q10.0 = DQ0), program a távoli I/O-val, futás a szimulátorban.
# Futtatás: python3 tests/ui_remote_io.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("() => { window.TaltosStudio.loadProject(window.TPLC.createProject(), ''); }"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    it = pg.locator('.nv-cat-it[data-tdd="taltos-io-n"]')
    ok(it.count() == 1, 'a katalógusban ott az IO-N (Arduino Nano/Uno)')
    cv = pg.locator('#nv-canvas').bounding_box()
    drag(pg, it, (cv['x'] + 160, cv['y'] + 330)); pg.wait_for_timeout(300)
    drag(pg, pg.locator('.nv-fd [data-port^="dev:"]'), pg.locator('[data-port^="plc:"]')); pg.wait_for_timeout(300)
    for _ in range(2):
        if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    d = S('return S.sol.devices.find((d) => d.type === "mbdev")')
    ok(d['master'] and d['iAddr'] == '%IW20' and d['qAddr'] == '%QW10' and d['statusAddr'] == '%IB40', 'bekötve: ' + json.dumps({k: d[k] for k in ('iAddr', 'qAddr', 'statusAddr', 'slave')}))
    ok(S('return S.project.tags.filter((t) => t.name.startsWith("IO_N")).length') == 0, 'bekötéskor nincs automatikus változó')
    for a, n in (('%I20.0', 'IO_N_1_DI0'), ('%I20.7', 'IO_N_1_DI7'), ('%Q10.0', 'IO_N_1_DQ0'), ('%IW22', 'IO_N_1_AI0')): pg.fill(f'[data-iot="{a}"]', n); pg.keyboard.press('Tab'); pg.wait_for_timeout(200)
    tg = S('return Object.fromEntries(S.project.tags.map((t) => [t.name, t.type + "@" + t.addr]))')
    ok(tg.get('IO_N_1_DI0') == 'Bool@%I20.0' and tg.get('IO_N_1_DI7') == 'Bool@%I20.7' and tg.get('IO_N_1_DQ0') == 'Bool@%Q10.0' and tg.get('IO_N_1_AI0') == 'Int@%IW22', 'bitenkénti PLC-változók')
    pg.locator('#nv-props').screenshot(path=f'{out}/rio_01_props.png')
    pg.screenshot(path=f'{out}/rio_02_netview.png')
    # program: távoli DI0 → távoli DQ0, a szimulátorban
    pg.evaluate('''() => { const st = window.TaltosStudio, T = window.TPLC; st.mutate(() => {
      st.S.project.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"IO_N_1_DI0"' }, { t: 'O', k: '=', op: '"IO_N_1_DQ0"' }])]; }); st.renderAll(); }'''); pg.wait_for_timeout(300)
    ok(S('return S.compiled.ok && S.compiled.minFirmware === "0.3.9"'), 'fordítás rendben')
    h = S('return T.readImageHeader(S.compiled.image).modbus')
    ok(h and [(x['fc'], x['reg'], x['qty'], x['off']) for x in h['items']] == [(4, 0, 4, 20), (6, 0, 1, 10)], 'Modbus-tételek: 04 reg 0..3 → %IW20, 06 reg 0 ← %QW10')
    # diagnosztikai fájl: a busz beállítása és a tételek listája (a PLC tétel-sorszámaihoz)
    with pg.expect_download() as dl:
        pg.click('#menubar .menu > button:has-text("PLC")'); pg.wait_for_timeout(100)
        pg.click('#menubar .menu.open .drop button:has-text("Diagnosztikai fájl mentése")')
    dj = json.load(open(dl.value.path()))
    mbd = dj.get('modbus') or {}
    ok([(t['sorszam'], t['eszkoz'], t['fc']) for t in mbd.get('tetelek', [])] == [(1, 'IO_N_1', 4), (2, 'IO_N_1', 6)] and mbd.get('baud') == 9600, 'diagnosztikai fájl: Modbus-tételek és busz ' + json.dumps(mbd, ensure_ascii=False)[:200])
    if fails or errors: print('HIBÁK:', fails, errors); sys.exit(1)
    print('\nTáltos IO-N UI: minden rendben.')
