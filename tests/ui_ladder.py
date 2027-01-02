# Létraszerkesztő (Studio 0.33.0): hosszú nevek helye, közös függőleges, csak a megengedett csatlakozási pontok látszanak,
# elem behúzása a listából és a felső sávból előnézettel, ejtés a legközelebbi pontra és a bal sínre, ágak nyitása / zárása /
# átkötése / bontása egérrel és billentyűvel, kivágás, léptetés nyilakkal, változó húzása az interfészből.
# Futtatás: python3 tests/ui_ladder.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

SETUP = '''() => { const T = window.TPLC, p = T.createProject(); p.tags = [];
  window.C = (op, k) => ({ t: 'C', k: k || 'NO', op }); window.O = (op, k) => ({ t: 'O', k: k || '=', op });
  window.Se = (...i) => ({ t: 'S', items: i }); window.P = (...b) => ({ t: 'P', branches: b });
  p.blocks.push({ id: 'dbx', type: 'DB', name: 'Data_block_1', number: 7, vars: [{ name: 'START_állapot', type: 'Bool' }, { name: 'STOP', type: 'Bool' }, { name: 'Szivattyu_inditas_engedelyezve_kezi', type: 'Bool' }, { name: 'Motor_fordulatszam_alapjel_hosszu', type: 'Int' }] });
  p.blocks[0].iface = { Input: [], Temp: [{ name: 'Seged', type: 'Bool' }] };
  p.blocks[0].networks = [T.newNetwork([])]; window.TaltosStudio.loadProject(p, '');
  window.show = (s) => s.items.map((x) => x.t === 'P' ? '(' + x.branches.map((b) => (b.open ? '>' : '') + show(b)).join('|') + ')' : x.t === 'B' ? x.k + Object.entries(x.pinNets || {}).map(([k, v]) => '[' + k + ':' + show(v) + ']').join('') : (x.k === 'NC' ? '/' : '') + (x.t === 'O' ? '=' : '') + (x.op || '?').replace('%', '')).join(' ');
  window.nets = () => window.TaltosStudio.S.project.blocks[0].networks;
  window.put = (...roots) => { window.TaltosStudio.S.callOpts = false; window.TaltosStudio.S.selSlot = null; window.TaltosStudio.S.sel = { net: -1, ids: [] }; window.TaltosStudio.mutate(() => { window.TaltosStudio.S.project.blocks[0].networks = roots.map((r) => T.newNetwork(r)); }); }; }'''

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.set_default_timeout(5000); pg.goto(url); pg.wait_for_timeout(400); pg.evaluate(SETUP); pg.wait_for_timeout(200)
    def put(js): pg.keyboard.press('Escape'); pg.evaluate('() => put(' + js + ')'); pg.wait_for_timeout(120)
    def tree(n=0): return pg.evaluate('(n) => show(nets()[n].root)', n)
    def box(sel):
        r = pg.locator(sel).first.bounding_box(); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    def elem(op, n=0): return box(f'.network[data-net="{n}"] .elem[data-id="{pg.evaluate("([n, op]) => { let r; window.TPLC.walk(nets()[n].root, (x) => { if (x.op === op) r = x.id; }); return r; }", [n, op])}"] .elem-bg')
    def at(a): pg.mouse.move(a[0], a[1], steps=6)
    def drag(a, z, hold=None):
        at(a); pg.mouse.down(); pg.mouse.move(a[0] + 9, a[1] + 9, steps=3); at(z); pg.wait_for_timeout(60); pg.mouse.move(z[0] + 1, z[1]); pg.wait_for_timeout(60)
        r = hold() if hold else None
        pg.mouse.up(); pg.wait_for_timeout(200); return r
    oks = lambda n=0: pg.locator(f'.network[data-net="{n}"] .sv.ok').count()
    esc = lambda: (pg.keyboard.press('Escape'), pg.wait_for_timeout(160))

    # --- 1. hosszú nevek: nem érnek rá a sínre, a szomszéd névre és a doboz lábaira ---
    L = lambda v: f"""'"Data_block_1".{v}'"""
    put(f"""[C({L('START_állapot')}), C({L('STOP')}, 'NC'), {{ t: 'B', k: 'CMP_GT', dt: 'Int', pins: {{ IN1: {L('Motor_fordulatszam_alapjel_hosszu')}, IN2: {L('Motor_fordulatszam_alapjel_hosszu')} }} }}, O({L('START_állapot')})],
      [C({L('START_állapot')}), {{ t: 'B', k: 'SR', pins: {{ OP: {L('Szivattyu_inditas_engedelyezve_kezi')}, R1: '%M10.0' }} }}, O('%Q0.1')],
      [{{ t: 'B', k: 'MOVE', dt: 'Int', pins: {{ IN: {L('Motor_fordulatszam_alapjel_hosszu')}, OUT1: {L('Motor_fordulatszam_alapjel_hosszu')} }} }}, C({L('START_állapot')}), O('%Q0.2')]""")
    CLASH = '''() => { const bad = []; document.querySelectorAll('#editor .net-svg').forEach((svg) => {
      const rail = svg.querySelector('.rail').getBoundingClientRect(), T = [...svg.querySelectorAll('.op-name,.op-addr,.op-value,.op-pill')].map((t) => [t, t.getBoundingClientRect()]);
      const V = [...svg.querySelectorAll('.sym,.box-r')].map((t) => [t, t.getBoundingClientRect()]);
      T.forEach(([t, r], i) => { if (r.left < rail.right + 1) bad.push('sín: ' + t.textContent);
        T.slice(i + 1).forEach(([u, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 4 && q.top < r.bottom - 4) bad.push(t.textContent + ' × ' + u.textContent); });
        V.forEach(([u, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 4 && q.top < r.bottom - 4) bad.push(t.textContent + ' × rajz'); }); }); }); return bad; }'''
    bad = pg.evaluate(CLASH); ok(not bad, 'a hosszú nevek nem takarnak semmit ' + str(bad))
    pg.screenshot(path=out + '/ladder_nevek.png')
    pg.evaluate("async () => { const S = window.TaltosStudio; S.S.monitor = true; S.renderAll(); }"); pg.wait_for_timeout(200)
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(500)
    if pg.locator('.modal .btn.pri').count(): pg.locator('.modal .btn.pri').first.click(); pg.wait_for_timeout(500)
    bad = pg.evaluate(CLASH); ok(not bad and pg.locator('.op-pill').count() > 3, 'megfigyelés közben sem (1/0 jelzők, értékek) ' + str(bad))
    pg.screenshot(path=out + '/ladder_megfigyeles.png')
    pg.evaluate("() => { window.TaltosStudio.S.monitor = false; window.TaltosStudio.renderAll(); }")

    # --- 2. közös függőleges: a második sorból indított ág is a fő vonalra zár, nincs lépcső ---
    put("[P(Se(C('%I0.0')), Se(C('%I0.1')), Se(C('%I0.2'), P(Se(C('%I0.3')), Se(C('%I0.4'))))), O('%Q0.0')]")
    xs = pg.evaluate('''() => { const s = new Set(); document.querySelectorAll('.network[data-net="0"] line.w').forEach((l) => { if (l.getAttribute('x1') === l.getAttribute('x2')) s.add(l.getAttribute('x1')); }); return [...s]; }''')
    ok(len(xs) == 2, 'egy záró és egy belső nyitó függőleges van ' + str(xs))
    ok(pg.locator('.network[data-net="0"] [data-bh^="par|"][data-bh$="|R"]').count() == 3, 'minden alsó ág végén külön fogantyú van')

    # közös oszlopok: különböző hosszú nevekkel is egymás alatt vannak a rajzjelek, egyforma közzel; a doboz bemenete előtti sor is
    put(f'''[P(Se(C({L('START_állapot')}), C('%I0.1'), C({L('Szivattyu_inditas_engedelyezve_kezi')})), Se(C('%I0.3'), P(Se(C('%I0.4')), Se(C({L('STOP')})))), Se(C('%I0.5'))), P(Se(C('%I0.6')), Se(C('%I0.7'))), C('%M0.1'), O('%Q0.0')],
      [C({L('START_állapot')}), C({L('STOP')}), C('%I0.1'), {{ t: 'B', k: 'SR', pins: {{ OP: '%M5.0' }}, pinNets: {{ R1: Se(C('%I0.2')) }} }}, O('%Q0.1')]''')
    COLS = '''(n) => [...document.querySelectorAll(`.network[data-net="${n}"] .elem.contact, .network[data-net="${n}"] .elem.coil`)].map((g) => { const r = g.querySelector('.sym').getBBox(); return Math.round((r.x - (g.classList.contains('coil') ? 2 : 0)) - 64); })'''
    c0, c1 = pg.evaluate(COLS, 0), pg.evaluate(COLS, 1)
    ok(all(x % 120 in (0, 1, 2, 119) for x in c0 + c1), f'minden rajzjel a 120-as oszlopokban áll {c0} {c1}')
    bad = pg.evaluate(CLASH); ok(not bad, 'a tört nevek így sem takarnak semmit ' + str(bad)); pg.screenshot(path=out + '/ladder_oszlopok.png')

    # --- 3. elem behúzása a listából: előnézet, csak a megengedett pontok, a legközelebbire ugrik ---
    put("[C('%I0.0'), C('%I0.1'), O('%Q0.0')]")
    ghosts = lambda: pg.locator('.ghost-net .elem.ghost-el').count()
    def look():
        return dict(prev=pg.locator('.ghost-net .elem.ghost-el').count(), ok=oks(), hot=pg.locator('.sv.hot').count(), vis=pg.evaluate("() => [...document.querySelectorAll('.sv')].filter((x) => +getComputedStyle(x).opacity > 0).length"))
    e1 = elem('%I0.1')
    r = drag(box('.fav[title^="Záró"]'), (e1[0] - 30, e1[1] + 25), lambda: (pg.screenshot(path=out + '/ladder_behuzas.png'), look())[1])
    ok(r['prev'] == 1 and r['hot'] == 1, 'húzás közben előnézet a létrán belül és egy kiszemelt pont ' + str(r))
    ok(r['ok'] == 5 and r['vis'] == r['ok'], 'csak a megengedett pontok látszanak (4 pont + a sín)')
    esc(); ok(tree() == 'I0.0 ? I0.1 =Q0.0', 'az elem a legközelebbi pontra került: ' + tree())
    ok(pg.locator('.drag-prev,.ghost-net,.previewing').count() == 0 and pg.locator('.sv.ok').count() == 0, 'ejtés után nem marad jel')
    # a felső sávból ugyanígy; SET_BF csak az áramút végére
    e1 = elem('%Q0.0'); drag(box('.edbar [data-drag="0:1"]'), (e1[0] + 30, e1[1] + 10)); esc()
    ok(tree() == 'I0.0 ? I0.1 =Q0.0 /?', 'behúzás a felső sávból: ' + tree())
    put("[C('%I0.0'), C('%I0.1')]")
    r = drag(box('.ci:has-text("SET_BF")'), elem('%I0.0'), lambda: oks()); esc()
    ok(r == 2 and tree() == 'I0.0 I0.1 =?', f'SET_BF csak a végére vagy új áramútba tehető ({r}): ' + tree())
    # a hálózaton kívül elengedve nem történik semmi
    t0 = tree(); drag(box('.fav[title^="Záró"]'), box('#insp')); ok(tree() == t0, 'a szerkesztőn kívül elengedve nem kerül be')
    # a bal sínre ejtve új áramút
    x, y = box('.network[data-net="0"] .rail-slot'); drag(box('.edbar [data-drag="0:3"]'), (x, y)); esc()
    ok(tree() == '(I0.0 I0.1 =?|>=?)', 'ejtés a bal sínre: új áramút: ' + tree())
    # üres doboz a helyére, ott választva
    put("[C('%I0.0'), O('%Q0.0')]"); e1 = elem('%Q0.0'); drag(box('.edbar [data-drag="emptybox"]'), (e1[0] - 45, e1[1])); pg.wait_for_timeout(200)
    pg.keyboard.type('MOVE'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250); esc()
    ok(tree() == 'I0.0 MOVE =Q0.0', 'üres doboz: utasítás a lerakás helyén: ' + tree())
    # doboz Bool bemenete: érintkezőnél megengedett, tekercsnél nem
    put("[C('%I0.0'), { t: 'B', k: 'SR', pins: { OP: '%M0.0' } }]")
    pin = lambda: pg.locator('.sv.ok[data-sv^="pin|"]').count()
    r = drag(box('.edbar [data-drag="0:3"]'), box('.network[data-net="0"] [data-pinslot]'), pin); r += tree() != 'I0.0 SR'; esc()
    r2 = drag(box('.edbar [data-drag="0:0"]'), box('.network[data-net="0"] [data-pinslot]'), lambda: pin() * ghosts()); esc()
    ok(r == 0 and r2 == 1 and tree() == 'I0.0 SR[R1:?]', f'doboz bemenete elé csak érintkező tehető ({r}/{r2}): ' + tree())

    # --- 4. meglévő elem áthelyezése; Esc elveti ---
    put("[C('%I0.0'), C('%I0.1'), C('%I0.2'), O('%Q0.0')]")
    e0, e2 = elem('%I0.0'), elem('%I0.2')
    g, r = drag(e0, (e2[0] + 30, e2[1]), lambda: (ghosts(), oks())); ok(g == 1, 'áthelyezéskor is a létrán belüli előnézet'); ok(r == 4, f'a saját helye nem cél ({r} pont)')
    ok(tree() == 'I0.1 I0.2 I0.0 =Q0.0', 'áthelyezés: ' + tree())
    e0 = elem('%I0.1'); at(e0); pg.mouse.down(); at((e0[0] + 150, e0[1])); pg.keyboard.press('Escape'); pg.mouse.up(); pg.wait_for_timeout(100)
    ok(tree() == 'I0.1 I0.2 I0.0 =Q0.0' and pg.locator('.drag-prev').count() == 0, 'Esc: a húzás elvetve')

    # --- 5. ágak: nyitás, zárás, átkötés, bontás ---
    put("[P(Se(C('%I0.0')), Se(C('%I0.1'))), C('%I0.2'), O('%Q0.0')]")
    x, y = box('.network[data-net="0"] .rail-slot'); drag(box('.edbar [data-drag="openbranch"]'), (x, y)); pg.keyboard.press('F9'); pg.wait_for_timeout(150); pg.keyboard.type('%I0.3'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    ok('>I0.3' in tree(), 'ág nyitása a sínről, F9: érintkező az ágban: ' + tree())
    h = '.network[data-net="0"] [data-bh^="open|"]'; e0 = elem('%I0.1')
    r = drag(box(h), (e0[0] + 45, e0[1] + 12), lambda: (pg.screenshot(path=out + '/ladder_agzaras.png'), oks(), pg.locator('.branch-ghost.ok').count()))
    ok(r[1] >= 2 and r[2] == 1, 'a megengedett pontok zöldek, a vezeték rájuk ugrik ' + str(r[1:]))
    ok(tree() == '(I0.0|I0.1|I0.3) I0.2 =Q0.0', 'a második sorhoz zárt ág közös blokkban van: ' + tree())
    # az utolsó ág végének átkötése I0.2 mögé: a többi a helyén marad
    e0 = elem('%Q0.0'); drag(box('.network[data-net="0"] [data-bh^="par|"][data-bh$="|R"] >> nth=-1'), (e0[0] - 48, e0[1] + 8))
    ok(tree() == '((I0.0|I0.1) I0.2|I0.3) =Q0.0', 'csak a megfogott ág vége költözött: ' + tree())
    # bekötés bontása, majd zárás billentyűvel
    hx = box('.network[data-net="0"] [data-bh^="par|"][data-bh$="|R"] >> nth=-1'); pg.mouse.click(hx[0], hx[1], button='right'); pg.wait_for_timeout(100)
    pg.click('.ctxmenu button:has-text("Bekötés bontása")'); pg.wait_for_timeout(200)
    ok('>I0.3' in tree(), 'bekötés bontása: újra nyitott ág: ' + tree())
    e0 = elem('%I0.2'); pg.mouse.click(e0[0], e0[1] + 14); pg.keyboard.press('Escape'); pg.mouse.click(e0[0], e0[1] + 14); pg.wait_for_timeout(100); pg.keyboard.press('Shift+F9'); pg.wait_for_timeout(200)
    ok(tree() == '((I0.0|I0.1) I0.2|I0.3) =Q0.0', 'Shift+F9: zárás a kijelölt elem után: ' + tree())
    # Shift+F8: ág nyitása a kijelölt elem után; üres ág nem köthető be
    put("[C('%I0.0'), C('%I0.1'), O('%Q0.0')]"); e0 = elem('%I0.0'); pg.mouse.click(e0[0], e0[1] + 14); pg.keyboard.press('Shift+F8'); pg.wait_for_timeout(150)
    ok(tree() == 'I0.0 (I0.1 =Q0.0|>)', 'Shift+F8: ' + tree())
    drag(box(h), elem('%I0.1')); ok(tree() == 'I0.0 (I0.1 =Q0.0|>)' and 'rövidzár' in pg.inner_text('body'), 'üres ág nem köthető be')
    # két pont között húzva: új ág
    put("[C('%I0.0'), C('%I0.1'), O('%Q0.0')]"); rid = pg.evaluate('() => nets()[0].root.id')
    s = lambda i: box(f'.network[data-net="0"] [data-slot="{rid}|{i}"]:not(.rail-slot)')
    drag(s(1), s(2)); esc(); ok(tree() == 'I0.0 (I0.1|?) =Q0.0', 'két pont közti húzás: ' + tree())

    # --- 6. billentyűk: nyilak, Enter / gépelés, Ctrl+A, Ctrl+X ---
    put("[C('%I0.0'), C('%I0.1'), O('%Q0.0')]"); e0 = elem('%I0.0'); pg.mouse.click(e0[0], e0[1] + 14); pg.wait_for_timeout(50)
    pg.keyboard.press('ArrowRight'); pg.keyboard.type('%I0.7'); pg.wait_for_timeout(100); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    ok(tree() == 'I0.0 I0.7 =Q0.0', 'nyíl, majd gépelés: operandus: ' + tree())
    pg.keyboard.press('F10'); pg.wait_for_timeout(150); esc(); esc(); ok(tree() == 'I0.0 I0.7 /? =Q0.0', 'F10: nyitó a kijelölt után: ' + tree())
    pg.keyboard.press('Home'); pg.keyboard.press('ArrowRight'); pg.keyboard.press('Control+x'); pg.wait_for_timeout(150)
    ok('I0.7' not in tree(), 'Ctrl+X: kivágás: ' + tree())
    e0 = elem('%I0.0'); pg.mouse.click(e0[0], e0[1] + 14); pg.keyboard.press('Control+a'); pg.wait_for_timeout(50)
    ok(pg.locator('.elem-bg.sel').count() == 3, 'Ctrl+A: a hálózat minden eleme')
    # utasításcsere háromszöge
    put("[C('%I0.0'), O('%Q0.0')]"); at(elem('%I0.0')); pg.locator('.network[data-net="0"] [data-repl]').first.click(); pg.wait_for_timeout(100)
    ok(pg.locator('.ctxmenu').count() == 1, 'háromszög: utasításcsere menüje'); pg.locator('.ctxmenu button').nth(1).click(); pg.wait_for_timeout(150)
    ok(tree() == '/I0.0 =Q0.0', 'az operandus cserekor megmaradt: ' + tree())
    # változó húzása a blokk-interfészből
    if not pg.locator('tr[data-if="Temp:0"]').is_visible(): pg.locator('.iface .tw, .iface button').first.click(); pg.wait_for_timeout(150)
    drag(box('tr[data-if="Temp:0"] td.num'), box('.network[data-net="0"] [data-op]')); ok('#Seged' in tree(), 'változó húzása az operandus helyére: ' + tree())
    # --- beszúrási pont: a vonalra mutatva megjelenik, kattintásra kijelölt marad, a felső sáv oda teszi; kijelölés nélkül a hálózat végére ---
    put("[C('%I0.0'), C('%I0.1'), O('%Q0.0')]"); rid = pg.evaluate('() => nets()[0].root.id'); hov = lambda: pg.locator('.sv.hov').count()
    at((700, 950)); pg.wait_for_timeout(50); ok(hov() == 0, 'nyugalomban nincs jel'); at(s(2)); pg.wait_for_timeout(50); ok(hov() == 4, f'a vonalra mutatva látszanak a pontok ({hov()})')
    pg.screenshot(path=out + '/ladder_ramutat.png'); pg.mouse.click(*s(2)); at((700, 950)); pg.wait_for_timeout(100)
    ok(pg.locator('.sv.picked').count() == 1 and 'ide' not in pg.locator('.net-svg text').all_text_contents(), 'a kijelölt pont zölden megmarad, nincs „ide” felirat'); pg.screenshot(path=out + '/ladder_pont.png')
    pg.click('.edbar [data-drag="0:0"]'); pg.wait_for_timeout(200); esc(); ok(tree() == 'I0.0 I0.1 ? =Q0.0', 'kattintás a felső sávon: a kijelölt pontra: ' + tree())
    put("[C('%I0.0'), O('%Q0.0')], [C('%I0.1')]"); pg.click('.network[data-net="0"] .net-h b'); pg.click('.edbar [data-drag="0:0"]'); pg.wait_for_timeout(200); esc()
    ok(tree() == 'I0.0 =Q0.0 ?' and tree(1) == 'I0.1', 'kijelölés nélkül a kiválasztott hálózat végére: ' + tree())
    # --- a doboz mezője nem nagyobb a kelleténél: a láb elé kötött logika az előző elemek alatt fut ---
    R = "{ t: 'S', items: [C('%M1.0')] }"; R2 = "{ t: 'S', items: [C('%M1.0'), C('%M1.1'), C('%M1.2')] }"
    sr = lambda r: f"{{ t: 'B', k: 'SR', pins: {{ OP: '%M5.0' }}, pinNets: {{ R1: {r} }} }}"
    put(f"[C('%I0.0'), C('%I0.1'), {sr(R)}], [C('%I0.0'), C('%I0.1'), {sr(R2)}], [{sr(R)}], [P(Se(C('%I0.0')), Se(C('%I0.1'))), {sr(R)}, O('%Q0.0')], [C('%I0.0'), {{ t: 'B', k: 'CTU', dt: 'Int', inst: 'Szamlalo', pins: {{ PV: '5' }}, pinNets: {{ R: {R} }} }}], [C('%I0.0'), {{ t: 'B', k: 'TON', inst: 'Ido', pins: {{ PT: 'T#1s' }} }}]")
    G = pg.evaluate('''() => [...document.querySelectorAll('#editor .network')].map((n) => { const f = n.querySelector('.elem.box .elem-bg').getBoundingClientRect(), b = n.querySelector('.box-r').getBoundingClientRect(); return [Math.round(b.left - f.left), Math.round(f.right - b.right)]; })''')
    ok(all(a < 60 for a, _ in G[:4]), 'az SR mezője szorosan a doboz körül: ' + str(G)); ok(not pg.evaluate(CLASH), 'a feliratok és a rajzjelek nem érnek egymásra ' + str(pg.evaluate(CLASH)))
    cl = pg.evaluate('''() => [...document.querySelectorAll('.network[data-net="0"] .elem:not(.box) .elem-bg')].map((e) => Math.round(e.getBoundingClientRect().left))''')
    ok(len(cl) == 3 and len(set(cl)) == 2, 'az R1 érintkezője az első oszlopban marad: ' + str(cl)); pg.evaluate('''() => { const S = window.TaltosStudio; S.S.sel = { net: 0, ids: [nets()[0].root.items[2].id] }; S.renderAll(); }'''); pg.screenshot(path=out + '/ladder_sr.png', full_page=True)
    # --- 7. Enter: ugrás a következő üres kötelező operandusra; részletnézet a projektfa alatt ---
    put("[C(''), C('%I0.1'), C(''), O('')]")
    pg.locator('.network[data-net="0"] [data-op].op-missing').first.click(); pg.wait_for_timeout(100)
    ins = lambda: pg.locator('.op-editor').count()
    pg.keyboard.type('%I0.0'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200); pg.keyboard.type('%I0.2'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    ok(tree() == 'I0.0 I0.1 I0.2 =?' and ins() == 1, 'Enter: a kitöltött operandust átugorva a következő üresre lép: ' + tree())
    pg.keyboard.press('Enter'); pg.wait_for_timeout(250); ok(tree() == 'I0.0 I0.1 I0.2 =?' and ins() == 0, 'üres mezőn az Enter bezár, nem tölt ki semmit')
    pg.locator('.network[data-net="0"] [data-op].op-missing').first.click(); pg.keyboard.type('%Q0.0'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    ok(tree() == 'I0.0 I0.1 I0.2 =Q0.0' and ins() == 0, 'az utolsó után nem nyílik újabb mező')
    pg.evaluate('''() => { window.TaltosStudio.mutate(() => { window.TaltosStudio.S.project.tags.push({ name: 'Inditas', type: 'Bool', addr: '%I0.5', comment: '' }); }); window.TaltosStudio.renderAll(); }'''); pg.wait_for_timeout(150)
    drag(box('#detail [data-dv=\'"Inditas"\']'), box('.network[data-net="0"] [data-op]'), lambda: pg.screenshot(path=out + '/ladder_reszletnezet.png'))
    ok(tree().startswith('"Inditas" I0.1'), 'PLC-változó a részletnézetből az operandus helyére: ' + tree())
    pg.select_option('#dv-src', 'Data_block_1'); pg.wait_for_timeout(100); drag(box('#detail .dv-row:has-text("STOP")'), box('.network[data-net="0"] [data-op] >> nth=1'))
    ok('"Data_block_1".STOP' in tree(), 'adatblokk eleme a részletnézetből: ' + tree())
    pg.click('#dv-tog'); ok(pg.locator('.dv-row').count() == 0, 'a részletnézet összecsukható'); pg.click('#dv-tog')
    b.close()

ok(not errors, 'nincs JS-hiba ' + str(errors))
print('\nVAN HIBA: ' + ', '.join(fails) if fails else '\nMinden létraszerkesztő-teszt sikeres.')
sys.exit(1 if fails else 0)
