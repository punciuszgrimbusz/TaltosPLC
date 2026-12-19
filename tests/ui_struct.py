# Struktúrák (Studio 0.13.0): PLC-adattípus (UDT) a projektfában és szerkesztője, Struct és DTL a DB-ben és az FB-ben,
# tagok lenyitása, kezdőérték tagonként, hivatkozás "DB".Változó.Tag, struktúra MOVE-ja, megfigyelt érték.
# Futtatás: python3 tests/ui_struct.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: 'Int', dt2: '', inst: '', pins }, x || {});
  p.types = [{ id: 'u1', name: 'Motor', comment: 'motor adatai', members: [{ name: 'Be', type: 'Bool', start: '', comment: 'bekapcsolva' }, { name: 'Fordulat', type: 'Int', start: '1500', comment: '' }, { name: 'Indult', type: 'DTL', start: '', comment: '' }] }];
  p.blocks.push({ name: 'Adat', type: 'DB', number: 1, vars: [{ name: 'M1', type: '"Motor"', start: '', comment: '' }, { name: 'M2', type: '"Motor"', start: '', comment: '' }, { name: 'Most', type: 'DTL', start: '', comment: '' }] });
  p.blocks[0].networks = [
    T.newNetwork([B('ADD', { IN1: '"Adat".M1.Fordulat', IN2: '10', OUT: '"Adat".M1.Fordulat' })]),
    T.newNetwork([B('MOVE', { IN: '"Adat".M1', OUT1: '"Adat".M2' })]),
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
    ok(S('return S.compiled.ok') is True, 'a struktúrás projekt hibátlanul fordul: ' + str(S('return S.compiled.errors.map((e) => e.msg).join(" | ")')))

    # projektfa: PLC-adattípusok mappa
    ok(pg.locator('#tree .ti:has-text("PLC-adattípusok")').count() == 1, 'a fában van „PLC-adattípusok” mappa')
    pg.click('#tree .ti:has-text("PLC-adattípusok")'); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Motor")'); pg.wait_for_timeout(300)
    ok(pg.locator('#udt-name').input_value() == 'Motor', 'a típus szerkesztője megnyílt')
    ok(pg.locator('#editor tbody tr[data-gk="udt:u1"]').count() == 4, 'három tag + új sor')
    pg.screenshot(path=f'{out}/struct_00_udt.png')
    # új tag a típusban
    pg.locator('#editor tr.new input').fill('Hiba'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(S('return S.project.types[0].members.length') == 4, 'új tag felvéve a típusba')
    ok(S('return S.compiled.ok') is True, 'a projekt továbbra is fordul (a M1/M2 mérete együtt változott)')

    # DB-szerkesztő: a struktúra lenyitható, a tagok sorai látszanak
    pg.click('#tree .ti:has-text("Adat")'); pg.wait_for_timeout(300)
    pg.locator('#editor button[data-tw="M1"]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('#editor tr[data-stm^="M1."]').count() == 4, 'M1 lenyitva: 4 tag látszik')
    pg.locator('#editor button[data-tw="M1.Indult"]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('#editor tr[data-stm^="M1.Indult."]').count() == 8, 'a beágyazott DTL is lenyitható (8 tag)')
    # kezdőérték tagonként
    inp = pg.locator('#editor input[data-stv="Fordulat"]').first
    ok('1500' in (inp.get_attribute('placeholder') or ''), 'a tag kezdőértékének helyén a típus alapértéke látszik')
    inp.fill('900'); inp.press('Tab'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[0].starts.Fordulat') == '900', 'a kezdőérték a DB változójában tárolódik')
    pg.screenshot(path=f'{out}/struct_01_db.png')

    # helyben megadott Struct: típusváltás, tag hozzáadása
    pg.locator('#editor tr.new input').fill('Sajat'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    row = pg.locator('#editor tbody tr[data-gk="db:%s"][data-gi="3"]' % S('return S.project.blocks.find((b) => b.name === "Adat").id'))
    row.locator('select').first.select_option('Struct'); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[3].members.length') == 1, 'Struct: egy kezdő taggal jön létre')
    pg.locator('#editor button[data-tw="Sajat"]').click(); pg.wait_for_timeout(300)
    pg.locator('#editor button[data-stadd="Sajat"]').click(); pg.wait_for_timeout(300)
    ok(S('return S.project.blocks.find((b) => b.name === "Adat").vars[3].members.length') == 2, '„+ új tag”: második tag')
    ok(S('return S.compiled.ok') is True, 'a Struct-os DB fordul')

    # szimuláció: tagok értéke a DB-ben, MOVE a teljes struktúrával
    v = S('''const c = S.compiled; const vm = new T.VM(); vm.load(c.image); for (let i = 0; i < 3; i++) vm.scan(i * 10, i === 0);
      const g = (t) => T.readOperandValue(vm.mem, T.parseOperand(t, c.symCtx)); return [g('"Adat".M1.Fordulat'), g('"Adat".M2.Fordulat'), g('"Adat".M2.Indult.YEAR')];''')
    ok((v[0] == 930 and v[1] == 930 and v[2] == 1970), 'szimulátorban: M1.Fordulat 900+3×10, M2 = M1 (MOVE), DTL alap 1970: ' + str(v))

    # hiba: nem létező tag
    S('S.project.blocks[0].networks[0].root.items[0].pins.IN1 = \'"Adat".M1.Nincs\'; window.TaltosStudio.recompile ? window.TaltosStudio.recompile() : 0; return 1')
    msg = S('const c = T.compileProject(S.project); return c.errors.map((e) => e.msg).join(" | ")')
    ok('Motor' in msg and 'Nincs' in msg, 'ismeretlen tag: érthető hibaüzenet: ' + msg[:120])

    # típus törlése: a felhasználók listája
    pg.locator('#tree .ti:has-text("Motor")').click(button='right'); pg.wait_for_timeout(200)
    pg.locator('.ctxmenu button:has-text("Törlés")').first.click(); pg.wait_for_timeout(300)
    ok('Adat.M1' in pg.locator('.modal-bg').first.text_content(), 'törléskor felsorolja, ki használja a típust')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)

    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
    b.close()
print('Struktúra UI-teszt: ' + ('minden rendben.' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
