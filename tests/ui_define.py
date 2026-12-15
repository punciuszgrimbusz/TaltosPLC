# „Változó definiálása” és automatikus címek (Studio 0.5.6): M-cím automatikus („Fix cím” opcióval), felvétel meglévő
# globális DB-be, FB-ben az FB saját adatai közé (Static); rendszer-/órajel-bájt automatikus, „Fix cím” jelölővel.
# Futtatás: python3 tests/ui_define.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg.evaluate("() => { const ex = window.TPLC_EXAMPLES.find((e) => e.id === 'fb-motor'); window.TaltosStudio.loadProject(ex.make(), ''); }"); pg.wait_for_timeout(400)

    def define(net, name):
        pg.click(f'.network[data-net="{net}"] .net-body', position={'x': 5, 'y': 5})
        pg.keyboard.press('Shift+F2'); pg.wait_for_timeout(200)
        pg.keyboard.type(name); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
        return pg.locator('.modal').count() == 1

    # OB1: memória (M) automatikus címmel
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ok(define(0, 'Segedbit'), 'OB1: „Változó definiálása” ablak')
    ok(pg.locator('.modal [data-dest="static"]').count() == 0 and pg.locator('.modal [data-dest="db"]').count() == 1, 'OB1-ben: globális DB választható, FB-adat nem')
    ok(pg.locator('.modal [data-dest="M"].pri').count() == 1, 'alapból memória (M)')
    ok(pg.locator('#def-addr').is_disabled() and pg.locator('#def-addr').input_value().startswith('%M'), 'a cím automatikus (nem írható): ' + pg.locator('#def-addr').input_value())
    pg.screenshot(path=f'{out}/def_01_auto.png')
    pg.click('.modal .btn.pri:has-text("Létrehozás")'); pg.wait_for_timeout(300)
    t = S('return S.project.tags.find((t) => t.name === "Segedbit")')
    ok(t and t['addr'].startswith('%M'), 'Segedbit létrejött automatikus M-címmel: %s' % (t and t['addr']))
    # M fix címmel
    ok(define(0, 'Fixbit'), 'második változó')
    pg.click('#def-fix'); pg.wait_for_timeout(100)
    ok(not pg.locator('#def-addr').is_disabled(), 'Fix cím: a cím írható')
    pg.fill('#def-addr', '%M50.3')
    pg.click('.modal .btn.pri:has-text("Létrehozás")'); pg.wait_for_timeout(300)
    ok(S('return (S.project.tags.find((t) => t.name === "Fixbit") || {}).addr') == '%M50.3', 'Fixbit a kézi címen: %M50.3')
    # globális DB-be
    ok(define(0, 'Beallitott'), 'harmadik változó')
    pg.click('.modal [data-dest="db"]'); pg.wait_for_timeout(100)
    ok(pg.locator('#def-db').is_visible() and pg.locator('#def-addr').is_hidden(), 'DB-nél: adatblokk-választó, nincs cím')
    pg.screenshot(path=f'{out}/def_02_db.png')
    pg.click('.modal .btn.pri:has-text("Létrehozás")'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Beallitas").vars.some((v) => v.name === "Beallitott" && v.type === "Bool")'), 'a változó a Beallitas DB-be került')
    ok(not S('return S.project.tags.some((t) => t.name === "Beallitott")'), 'nem lett belőle PLC-változó')
    ok(S('return JSON.stringify(S.project.blocks[0].networks[0].root).includes(\'"Beallitas\\\\".Beallitott\')'), 'az operandus: "Beallitas".Beallitott')
    # FB-ben: saját adatai (Static)
    pg.click('#tree .ti:has-text("Motor [FB1]")'); pg.wait_for_timeout(300)
    ok(define(0, 'Hibaszam'), 'FB: „Változó definiálása” ablak')
    ok(pg.locator('.modal [data-dest="static"].pri').count() == 1, 'FB-ben alapból az FB saját adatai (Static)')
    pg.screenshot(path=f'{out}/def_03_static.png')
    pg.click('.modal .btn.pri:has-text("Létrehozás")'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Motor").iface.Static.some((v) => v.name === "Hibaszam")'), 'Hibaszam a Motor FB Static szakaszában')
    ok(S('return JSON.stringify(S.project.blocks.find((b) => b.name === "Motor").networks[0].root).includes(\'"#Hibaszam"\')'), 'az operandus: #Hibaszam')
    ok(S('return S.compiled.ok'), 'fordítás rendben')

    # rendszer-/órajel-bájt: automatikus, „Fix cím” jelölővel (0.6.3-tól a „Haladó” részben)
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    S('window.TaltosStudio.mutate(() => { S.project.device.sysMem = { enabled: true, byte: 1 }; S.project.tags.push({ name: "Utkozo", type: "Byte", addr: "%MB1", comment: "" }); });')
    pg.wait_for_timeout(300)
    ok(pg.locator('[data-sysbyte="sys"]').is_disabled(), 'rendszerbájt címe alapból nem írható')
    ok(S('return S.project.device.sysMem.byte') != 1, 'ütközéskor a rendszerbájt magától áthelyeződött (%%MB%d)' % S('return S.project.device.sysMem.byte'))
    ok(pg.locator('[data-sysaddr="sys"]').is_visible() and not pg.locator('[data-sysfix="sys"]').is_visible(), 'a cím csak a „Haladó” részben írható át (alapból csukva)')
    pg.click('[data-adv="sys-sys"] summary'); pg.wait_for_timeout(200)
    pg.click('[data-sysfix="sys"]'); pg.wait_for_timeout(300)
    ok(pg.locator('[data-adv="sys-sys"]').get_attribute('open') is not None, 'a „Haladó” rész újrarajzolás után is nyitva')
    ok(S('return S.project.device.sysMem.fixed') == True and not pg.locator('[data-sysbyte="sys"]').is_disabled(), 'Fix cím: a cím írható')
    pg.fill('[data-sysbyte="sys"]', '7'); pg.press('[data-sysbyte="sys"]', 'Tab'); pg.wait_for_timeout(300)
    S('window.TaltosStudio.mutate(() => { S.project.tags.push({ name: "Utkozo2", type: "Byte", addr: "%MB7", comment: "" }); });'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.sysMem.byte') == 7, 'fix címet ütközéskor sem mozdítja')
    pg.locator('[data-sysfix="sys"]').scroll_into_view_if_needed()
    pg.screenshot(path=f'{out}/def_04_sysfix.png')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nVáltozó definiálása / címek UI: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
