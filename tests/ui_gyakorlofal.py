# Gyakorlófal – valódi egér és billentyűzet: letevés, cső és vezeték bekötése, kezelés, rendezés, séta, élő kapcsolat a Studióval.
# Futtatás: node tools/build.js && (cd factory && npm run build) && python3 tests/ui_gyakorlofal.py [kimeneti_mappa]
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist'))
errors = []
def check(c, m):
    print(('  ok  ' if c else ' HIBA ') + m)
    if not c: errors.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    cx = b.new_context(viewport={'width': 1500, 'height': 900})
    def watch(pg):
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    pg = watch(cx.new_page()); pg.goto('file://' + dist + '/TaltosGyar.html#gyakorlofal'); pg.wait_for_function('window.TaltosGyar', timeout=60000)
    ev = pg.evaluate
    check(ev('TaltosGyar.A.world') == 'fal' and ev('TaltosGyar.fal.doc.items.length') > 10, 'a #gyakorlofal cím a falat nyitja, a mintakapcsolással')
    ev('TaltosGyar.fal.mouse = true')   # egérmutatós szerelés; a séta módot lejjebb külön nézzük
    ev('TaltosGyar.freeze(true)')   # a képeket és a szimulációt a teszt lépteti
    ev('''() => { const F = TaltosGyar.fal, G = TaltosGyar; window.F = F; window.go = (s) => { for (let i = 0; i < s * 20; i++) F.pump(0.05); G.draw(0.01); F.refresh(); };
      window.it = (n) => F.doc.items.find((i) => i.name === n); window.st = (n) => F.sim.st.get(it(n).id);
      window.scr = (x, y, z) => { const r = document.querySelector('#stage canvas').getBoundingClientRect(), [u, v] = F.view.screenOf(x, y, z || 0); return [r.left + u * r.width, r.top + v * r.height]; };
      window.prt = (n, k) => { const p = F.model.portPos(F.doc, [it(n).id, k], 0); return scr(p.x, p.y, p.z); };
      window.opp = (n, k) => { const i = it(n), o = F.parts[i.type].ops(i.p).find((o) => o.k === k), [x, y] = F.model.toWall(i, o.x, o.y); return scr(x, y, o.z || 40); }; }''')
    def draw(): ev('go(0.02)')
    def to(q): pg.mouse.move(q[0], q[1]); draw()
    def click(q): to(q); pg.mouse.down(); pg.mouse.up(); draw()
    def plug(a, b): click(ev('([n, k]) => prt(n, k)', a)); click(ev('([n, k]) => prt(n, k)', b))
    cables = lambda: ev('F.doc.cables.length')
    # üres fal, elemek a katalógusból: kattintással és behúzással
    ev("() => { F.load(F.model.createDoc()); F.home(); }"); draw()
    def place(t, x, y, drag=False):
        card = pg.locator(f'#cat [data-type="{t}"]'); q = ev('([x, y]) => scr(x, y)', [x, y]); card.scroll_into_view_if_needed()
        if drag: r = card.bounding_box(); pg.mouse.move(r['x'] + 20, r['y'] + 20); pg.mouse.down(); pg.mouse.move(q[0] - 30, q[1]); to(q); pg.mouse.up(); draw()
        else: card.click(); click(q)
        return ev('F.doc.items.length ? F.doc.items[F.doc.items.length - 1].name : ""')
    z, v, a = place('tapegyseg', -650, 600), place('sz52tek', 0, 700, True), place('henger2', 0, 1050)
    g, s = place('tap', -650, 1000), place('gomb', 350, 700)
    check(ev('F.doc.items.length') == 5 and ev('it(%s).y' % json.dumps(v)) == 700, f'öt elem a falon: {z}, {v}, {a}, {g}, {s}')
    n = ev('F.doc.items.length'); place('lampa', 0, 700); check(ev('F.doc.items.length') == n, 'foglalt helyre nem tehető'); pg.keyboard.press('Escape'); draw()
    r = place('reed', 60, 1050); check(ev('it(%s).host === it(%s).id' % (json.dumps(r), json.dumps(a))), 'a hengerérzékelő a hengerre pattan: ' + r)
    # csövek
    plug([z, '1'], [v, '1']); plug([v, '4'], [a, 'A']); plug([v, '2'], [a, 'B']); check(cables() == 3, 'három cső bekötve')
    plug([v, 'Y1+'], [a, 'B']); check(cables() == 3 and ev('!!F.wire'), 'vezeték levegőcsatlakozóba nem megy'); to([700, 500]); pg.mouse.down(button='right'); pg.mouse.up(button='right'); draw(); check(not ev('!!F.wire'), 'jobb gomb: mégse')
    plug([g, 'L1'], [s, '13']); plug([s, '14'], [v, 'Y1+']); plug([v, 'Y1-'], [g, 'M1']); check(cables() == 6 and ev('F.sim.problems().filter((p) => p.err).length') == 0, 'vezetékek: ' + str(ev('F.sim.problems().map((p) => p.text)')))
    # kezelés: táp és levegő be, nyomógomb nyomva tartva
    for q in (z, g): click(ev('(n) => opp(n, "be")', q))
    ev('go(1)'); check(ev('it(%s).sw.be && it(%s).sw.be' % (json.dumps(z), json.dumps(g))), 'a kapcsolók átváltanak')
    to(ev('(n) => opp(n, "be")', s)); pg.mouse.down(); ev('go(1.5)'); x1 = ev('(n) => st(n).x', a); pg.screenshot(path=out + '/fal_epites.png'); pg.mouse.up(); ev('go(1.5)'); check(x1 == 100 and ev('(n) => st(n).x', a) == 0, f'nyomva kitolja ({x1}), elengedve visszahúzza a hengert')
    # cső kihúzása, visszavonás; áthelyezés; bilincs; hossz; rendezés
    click(ev('([n, k]) => prt(n, k)', [a, 'A'])); check(cables() == 5 and ev('!!F.wire'), 'bedugott csőre kattintva a vége a kézben'); pg.keyboard.press('Escape'); draw(); check(cables() == 6 and not ev('!!F.wire'), 'Esc: visszadugva')
    q0 = ev('(n) => scr(it(n).x + 14, it(n).y, 60)', v); to(q0); hit = ev('F.aim && F.aim.k'); pg.mouse.down(); q1 = ev('(n) => scr(it(n).x + 14, it(n).y - 200, 60)', v); to([(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2]); to(q1); pg.mouse.up(); draw(); check(ev('(n) => it(n).y', v) in range(470, 531), f'áthelyezés egérrel ({hit}): ' + str(ev('(n) => it(n).y', v)))
    q0 = ev('(n) => scr(it(n).x + 14, it(n).y, 60)', v); to(q0); pg.mouse.down(); q1 = ev('(n) => scr(it(n).x, it(n).y, 60)', a); to([(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2]); to(q1); pg.mouse.up(); draw(); check(ev('!F.model.clashAll(F.doc, F.doc.items.map((i) => i.id))'), 'egymásba nem húzható')
    pg.keyboard.press('Control+z'); draw(); pg.keyboard.press('Control+z'); draw(); check(ev('(n) => it(n).y', v) == 700, 'visszavonás')
    ev('F.ropes.settle(300)'); draw(); mid = '''() => { const c = F.doc.cables[0], r = F.ropes.map.get(c.id), i = Math.round(r.n * 0.45) * 3; return scr(r.pos[i], r.pos[i + 1], r.pos[i + 2]); }'''
    q0 = ev(mid); to(q0); check(ev('F.aim && F.aim.k') == 'kabel', 'cső eltalálva: ' + str(ev('F.aim && F.aim.k'))); sl = ev('F.doc.cables[0].slack'); pg.mouse.wheel(0, -200); draw(); check(ev('F.doc.cables[0].slack') > sl, 'görgő: hosszabb cső')
    to(ev(mid)); q0 = ev(mid); pg.mouse.down(); to([q0[0] + 20, q0[1] + 30]); to([q0[0] + 30, q0[1] + 60]); pg.mouse.up(); draw(); check(ev('F.doc.cables[0].clips.length') == 1, 'húzás: bilincs a csövön')
    ev('F.ropes.settle(300)'); to(ev(mid)); pg.keyboard.press('t'); draw(); pg.keyboard.press('t'); draw(); check(ev('F.doc.cables[0].clips.length') > 1, 'T: elrendezve'); ev('F.ropes.settle(300)'); draw(); pg.screenshot(path=out + '/fal_rendezve.png')
    # bilincs: a szélét megfogva is áthúzható
    ev("() => { F.sel = null; }"); b0 = ev('F.doc.cables[0].clips.map((c) => c.slice())'); i = ev('() => { const c = F.doc.cables[0].clips, far = (q) => Math.min(...F.doc.items.map((o) => Math.hypot(q[0] - o.x, q[1] - o.y))); return c.map((q, i) => [far(q), i]).sort((a, b) => b[0] - a[0])[0][1]; }'); q0 = ev('([x, y]) => scr(x + 9, y + 6, 10)', b0[i]); to(q0); hit = ev('F.aim.k'); pg.mouse.down(); to([q0[0] + 12, q0[1] + 10]); to([q0[0] + 25, q0[1] + 20]); pg.mouse.up(); draw(); b1 = ev('F.doc.cables[0].clips'); check(hit == 'bilincs' and len(b1) == len(b0) and b1 != b0, f'bilincs áthúzva ({hit}): {b0[i]} → {b1[i] if i < len(b1) else None}'); pg.keyboard.press('Control+z'); draw()
    # végálláskapcsoló a henger közelében: zöld löketmező és felirat; távolabb nincs
    pg.locator('#cat [data-type="vegallas"]').click(); w = ev('(n) => F.model.portPos(F.doc, [it(n).id, "B"], 0).x - it(n).x + 15', a); c = ev('(n) => [it(n).x, it(n).y]', a); L = ev('(n) => it(n).p.stroke', a)
    to(ev('([x, y]) => scr(x, y)', [c[0] + w + 20 + L, c[1] - 80])); t = pg.inner_text('#hud'); check('kitolt végállásban' in t and f'{L} mm' in t and ev('!!F.hint && F.view.strk.g.visible'), 'löketjelző: ' + t.replace('\n', ' | ')); pg.screenshot(path=out + '/fal_loket.png')
    to(ev('([x, y]) => scr(x, y)', [c[0] + w + 20 + L, c[1] - 420])); check(not ev('!!F.hint && F.view.strk.g.visible') and 'lökete' not in pg.inner_text('#hud'), 'távolabb nincs löketjelző'); pg.keyboard.press('Escape'); draw()
    # forgatás, törlés
    click(ev('(n) => scr(it(n).x + 30, it(n).y + 22, 30)', s)); pg.keyboard.press('r'); draw(); check(ev('(n) => it(n).rot', s) == 3, 'R: forgatás'); pg.keyboard.press('Control+z'); draw()
    # másolás: a kijelölt elem a beállításaival a kézbe kerül, többször is; üresen csak szól
    ev("(n) => { it(n).p.color = 'red'; F.sel = { k: 'elem', id: it(n).id }; F.render(); }", s); pg.keyboard.press('Control+c'); m = ev('F.doc.items.length')
    for k in (0, 1): pg.keyboard.press('Control+v'); draw(); click(ev('([x, y]) => scr(x, y)', [500 + k * 120, 1150]))
    check(ev("F.doc.items.slice(-2).every((i) => i.type === 'gomb' && i.p.color === 'red')") and ev('F.doc.items.length') == m + 2 and ev("new Set(F.doc.items.map((i) => i.name)).size") == m + 2, 'Ctrl+C / Ctrl+V: két másolat a beállításokkal, saját névvel'); pg.keyboard.press('Control+z'); pg.keyboard.press('Control+z'); draw(); check(ev('F.doc.items.length') == m, 'visszavonva')
    to(ev("(n) => prt(n, '22')", s)); check('nyitó (NC)' in pg.inner_text('#stage'), 'a célkereszt kiírja az érintkező fajtáját')
    # aktív vezeték: a saját színe megmarad, világos csíkok jelzik; áram nélkül nincs csík
    keep = ev('JSON.stringify(F.doc)'); ev("() => { const e = F.examples.find((x) => x.id === 'reles').make(); F.load(e); go(0.5); }")
    wires = "() => { const o = { piros: 0, kek: 0, fekete: 0, szin: true }; for (const c of F.doc.cables) { if (F.model.isAir(F.doc, c)) continue; const m = F.view.cables.get(c.id).mat, h = F.model.cableColor(F.doc, c), k = { '#d23a30': 'piros', '#2f62c8': 'kek', '#22272b': 'fekete' }[h], v = m.userData.live.value; if (F.sim.flow().has(c.id) && v.x === 1) o[k]++; if ('#' + m.color.getHexString() !== h) o.szin = false; } return o; }"
    r0 = ev(wires); click(ev("opp('S1', 'be')")); ev('go(1)'); on = ev(wires); pg.screenshot(path=out + '/fal_feszultseg.png'); y = "F.view.cables.get([...F.sim.flow().keys()][0]).mat.userData.live.value.y"; y0 = ev(y); ev('go(0.2)'); y1 = ev(y)
    # az áramjelzés a V billentyűvel és a Tulajdonságok lapon kapcsolható, a nyomás színe ettől független, és megjegyzi
    lit = "[...F.view.cables.values()].some((o) => !o.air && o.mat.userData.live.value.x)"; pg.keyboard.press('v'); draw(); v0 = ev(lit); mem = ev("localStorage.getItem('taltosgyar.fal.aram.v1')"); ev('() => { F.sel = null; F.tab = "elem"; F.render(); }'); box = pg.is_checked('#fal-amps'); pg.screenshot(path=out + '/fal_aram_ki.png')
    pg.click('#fal-amps'); draw(); check(not v0 and mem == '0' and not box and ev(lit) and ev('F.show'), 'V: áramjelzés ki, a jelölővel vissza')
    ev("() => { it('G1').sw.be = false; go(0.2); }"); off = ev(wires); any_ = ev('[...F.view.cables.values()].some((o) => !o.air && o.mat.userData.live.value.x)')
    check(on['piros'] and on['kek'] and on['fekete'] > r0['fekete'] and on['szin'] and y0 != y1, f'áramjárta vezetékek csíkosak, a színük megmarad: {r0} → {on}'); check(not (off['piros'] or off['kek'] or off['fekete'] or any_), 'táp nélkül nincs csík'); ev('(j) => { F.load(F.model.normalizeDoc(JSON.parse(j))); go(0.1); }', keep)
    # nyomás alatti cső kihúzása: a vége csapkod, levegő jön belőle, folyamatosan sziszeg; visszadugva abbamarad
    keep = ev('JSON.stringify(F.doc)'); ev("() => { F.load(F.examples.find((e) => e.id === 'gorgos').make()); F.home(); go(1); }")
    live = '(n) => { for (let i = 0; i < n; i++) { F.pump(0.05); TaltosGyar.draw(0.05); } }'
    end = "(() => { const r = F.ropes.map.get('*'), k = (r.n - 1) * 3; return [...r.pos.slice(k, k + 3)]; })()"; c = ev("(() => { const c = F.doc.cables.find((c) => [c.a, c.b].some((r) => F.model.itemOf(F.doc, r[0]).type === 'eloszto' && r[1] !== 'P') && [c.a, c.b].some((r) => /^sz/.test(F.model.itemOf(F.doc, r[0]).type))), r = [c.a, c.b].find((r) => /^sz/.test(F.model.itemOf(F.doc, r[0]).type)); return [F.model.itemOf(F.doc, r[0]).name, r[1]]; })()")
    q = ev('([n, k]) => prt(n, k)', c); click(q)
    for dy in (130, 170, 210, 250, 90):
        to([q[0] + 40, q[1] + dy])
        if ev('F.aim.k') != 'port': break
    ev(live, 40); pts = [ev('F.ropes.run(0.03), ' + end) for _ in range(12)]; far = max(max(p[0] for p in pts) - min(p[0] for p in pts), max(p[1] for p in pts) - min(p[1] for p in pts)); w = ev('F.wire.to'); lk = ev('F.sim.leaks.find((l) => l.loose)'); pg.screenshot(path=out + '/fal_kihuzott_cso.png')
    check(lk and lk['q'] > 0.5 and ev('F.view.puff.count') > 20, f"az elosztóból jövő cső folyamatosan fúj: {lk and round(lk['q'], 2)}, {ev('F.view.puff.count')} részecske"); check(20 < far < 110 and all(abs(p[0] - w[0]) < 60 and abs(p[1] - w[1]) < 60 for p in pts), f'a vége csapkod a kéz körül ({far:.0f} mm)')
    click(q); ev(live, 40); check(not ev('!!F.wire') and not ev('F.sim.leaks.some((l) => l.loose)') and ev('F.view.puff.count') == 0, 'visszadugva csend'); ev('(j) => { F.load(F.model.normalizeDoc(JSON.parse(j))); go(0.1); }', keep)
    # séta: a billentyűk mozgatnak, az egér a nézetet forgatja
    pg.evaluate('() => { F.mouse = false; TaltosGyar.freeze(false); }'); m0 = ev('Object.assign({}, F.me)'); pg.mouse.move(700, 450); pg.click('#walk'); pg.wait_for_timeout(400); lock = ev('document.pointerLockElement && F.walk'); check(bool(lock), 'Séta: az egér a nézetet irányítja')
    pg.keyboard.down('w'); pg.wait_for_timeout(600); pg.keyboard.up('w'); m1 = ev('Object.assign({}, F.me)'); pg.keyboard.down('d'); pg.wait_for_timeout(600); pg.keyboard.up('d'); m2 = ev('Object.assign({}, F.me)'); check(m1['z'] < m0['z'] - 0.15 and m2['x'] > m1['x'] + 0.15, f"W előre ({m0['z']:.2f} → {m1['z']:.2f}), D jobbra ({m1['x']:.2f} → {m2['x']:.2f})")
    pg.keyboard.down('w'); pg.keyboard.down('Shift'); pg.wait_for_timeout(2500); pg.keyboard.up('Shift'); pg.keyboard.up('w'); check(ev('F.me.z') >= 0.39, 'a falon nem lehet átmenni'); pg.keyboard.press('Space'); pg.wait_for_timeout(150); check(ev('F.me.y') > 1.63, 'ugrás'); pg.screenshot(path=out + '/fal_seta.png')
    # guggolás: a C egy nyomásra le, a következőre fel; Ctrl + S hátra lép, nem ment
    def until(js):
        try: pg.wait_for_function(js, timeout=15000); return True
        except Exception: return False
    LOW, UP = 'F.me.y < 1', 'F.me.y > 1.6'; ev('Object.assign(F.me, { x: 0, z: 2.5, yaw: 0, pitch: 0 })'); pg.keyboard.press('c'); a = until(LOW); z1 = ev('F.me.z'); pg.keyboard.down('s'); a = a and until(f'F.me.z > {z1 + 0.1}'); pg.keyboard.up('s'); check(a and ev(LOW), 'C: guggolás, elengedve is, közben járás'); pg.keyboard.press('c'); check(until(UP), 'még egyszer C: feláll')
    pg.keyboard.down('Control'); pg.wait_for_timeout(400); check(ev(UP), 'a Ctrl nem guggol'); pg.keyboard.up('Control')
    # fel az asztalra ugrással, majd le
    ev('Object.assign(F.me, { x: 0, z: 0.75 })'); pg.keyboard.down('w'); until('F.me.z < 0.551'); z1 = ev('F.me.z'); pg.keyboard.press('Space'); a = until('F.me.z < 0.3 && F.me.vy === 0'); pg.keyboard.up('w'); y1 = ev('F.me.y'); pg.screenshot(path=out + '/fal_asztalon.png'); check(a and z1 > 0.549 and abs(y1 - 2.06) < 0.03, f'az asztalon áll: {y1:.2f}')
    pg.keyboard.down('s'); a = until('F.me.y < 1.63 && F.me.z > 0.55'); pg.keyboard.up('s'); check(a, 'lelépve a padlón')
    # egér: nézelődés; Q: közelítés; görgő: nem közelít; paletta a fal mellett
    y0 = ev('F.me.yaw'); pg.mouse.move(700, 450); pg.wait_for_timeout(200); y0 = ev('F.me.yaw')
    for i in range(1, 6): pg.mouse.move(700 + i * 40, 450); pg.wait_for_timeout(120)
    check(ev('F.me.yaw') < y0 - 0.3, f"egér: fordul ({y0:.2f} → {ev('F.me.yaw'):.2f})")
    ev('Object.assign(F.me, { x: 0.3, y: 1.62, z: 2.6, yaw: 0, pitch: 0 })'); pg.mouse.wheel(0, 300); pg.wait_for_timeout(300); check(ev('F.me.fov') == 58, 'a görgő nem közelít')
    pg.mouse.down(button='right'); pg.wait_for_timeout(500); check(ev('F.me.fov') == 58, 'a jobb gomb sem'); pg.mouse.up(button='right'); pg.keyboard.down('q'); pg.wait_for_timeout(900); check(ev('F.me.fov') < 25, 'Q: ráközelítés'); pg.keyboard.up('q'); pg.wait_for_timeout(900); check(ev('F.me.fov') > 55, 'elengedve vissza')
    look = '''([x, y, z]) => { const m = F.me, p = [x / 1000 - m.x, y / 1000 + 0.6 - m.y, z / 1000 - m.z]; m.yaw = Math.atan2(-p[0], -p[2]); m.pitch = Math.atan2(p[1], Math.hypot(p[0], p[2])); }'''
    tile = "(t) => { const e = F.view.tiles.find((v) => v.type === t), x = (e.x0 + e.x1) / 2, a = -F.view.pal.rotation.y; return [F.view.pal.position.x + x * Math.cos(a), (e.y0 + e.y1) / 2, x * Math.sin(a)]; }"
    ev('Object.assign(F.me, { x: 1.4, z: 2.4 })'); ev(look, ev(tile, 'lampa')); pg.wait_for_timeout(300); check(ev('F.aim.k') == 'paletta' and ev('F.aim.type') == 'lampa', 'célkereszt a paletta lámpáján: ' + str(ev('[F.aim.k, F.aim.type]'))); pg.screenshot(path=out + '/fal_paletta.png')
    n = ev('F.doc.items.length'); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(150); check(ev('F.place && F.place.type') == 'lampa', 'kattintás: kézben'); ev(look, [1200, 1400, 0]); pg.wait_for_timeout(300); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(200); check(ev('F.doc.items.length') == n + 1 and not ev('!!F.place'), 'és a falra téve'); pg.keyboard.press('Control+z')
    ev(look, ev(tile, 'es')); pg.wait_for_timeout(300); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(150); pg.mouse.down(button='right'); pg.mouse.up(button='right'); pg.wait_for_timeout(150); check(not ev('!!F.place') and ev('F.walk'), 'jobb gomb: mégse')
    ev('() => { F.me.x = 2.4; F.me.z = 0.5; }'); pg.wait_for_timeout(200); check(ev('F.me.z') > 0.9, 'a palettán nem lehet átmenni')
    # kattintás egy beállítható elemre: kis ablak a képen, a nézet marad
    aim = lambda n: (ev('([n]) => { const i = it(n); Object.assign(F.me, { x: i.x / 1000, z: 1.1 }); }', [n]), ev(look, ev('(n) => [it(n).x + 20, it(n).y + 45, 0]', n)), pg.wait_for_timeout(300))
    def tap(): pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(300)
    aim(z); hit = ev('F.aim.id === it(%s).id && F.aim.k' % json.dumps(z)); tap(); check(hit == 'elem' and pg.locator('#pop').is_visible() and ev('F.walk && !document.pointerLockElement'), 'kattintás a levegő-előkészítőre: beállítóablak, szabad egér'); pg.screenshot(path=out + '/fal_beallitas.png')
    q = ev('JSON.stringify([F.me.x, F.me.z, F.me.yaw])'); pg.keyboard.type('3'); pg.mouse.move(300, 300); pg.keyboard.press('Enter'); pg.wait_for_timeout(400); check(ev('(n) => it(n).p.p', z) == 3 and pg.locator('#pop').count() == 0 and ev('F.walk && !!document.pointerLockElement'), 'Enter: a nyomás beállítva, a séta folytatódik'); check(ev('JSON.stringify([F.me.x, F.me.z, F.me.yaw])') == q, 'a nézet közben nem mozdult')
    aim(z); tap(); pg.keyboard.type('7'); pg.keyboard.press('Escape'); pg.wait_for_timeout(400); check(ev('(n) => it(n).p.p', z) == 3 and ev('F.walk') and pg.locator('#pop').count() == 0, 'Esc: a félbehagyott érték elvetve')
    aim(z); tap(); pg.locator('#pop [data-name]').fill('Levegő'); pg.mouse.click(200, 700); pg.wait_for_timeout(400); check(ev("!!it('Levegő')") and ev('F.walk && !!document.pointerLockElement') and pg.locator('#pop').count() == 0, 'képre kattintva bezárul, az új név megmarad'); pg.keyboard.press('Control+z'); pg.wait_for_timeout(100)
    aim(g); ev(look, ev('(n) => [it(n).x - 30, it(n).y + 45, 0]', g)); pg.wait_for_timeout(300); tap(); check(pg.locator('#pop').count() == 0 and ev('F.walk'), 'beállítás nélküli elemnél nincs ablak')
    # sebesség: álló képnél az árnyék nem készül újra
    ev('TaltosGyar.freeze(true)'); ev('() => { F.ropes.settle(900); go(0.1); go(0.1); }'); pg.wait_for_timeout(50); ev('go(0.02)'); check(ev('() => { go(0.02); go(0.02); return !F.view.dirty && !F.view.sun.shadow.needsUpdate; }'), 'álló képnél nincs árnyékszámolás')
    calls = ev('() => { const i = F.view.r.info; i.autoReset = false; i.reset(); F.view.render(); const n = i.render.calls; i.autoReset = true; return n; }'); check(calls < 220, f'rajzolási hívások: {calls}')
    # a kép mindig a képernyő felbontásával készül, bármilyen lassú a gép; helyette az árnyék takarékosabb, és visszaáll, ha az nem segít
    px = '() => { const c = F.view.r.domElement, b = c.getBoundingClientRect(), d = devicePixelRatio; return [c.width - Math.round(b.width * d), c.height - Math.round(b.height * d)]; }'; sh = 'F.view.sun.shadow.mapSize.x'; slow = '(f) => { F.leave(); F.enter(); const g = eval(f); for (let i = 0; i < 400; i++) F.tune(g()); return F.view.sun.shadow.mapSize.x; }'
    check(ev(px) == [0, 0], 'a kép felbontása a képernyőé'); a = ev(slow, '() => 60'); check(a == 4096 and ev(px) == [0, 0], f'ha a takarékos árnyék nem segít, visszaáll ({a}), a felbontás marad'); ev("() => { F.sel = null; F.setWalk(false); F.render(); }"); pg.select_option('#fal-fine', 'finom')
    check(ev('F.view.r.domElement.width / F.view.r.domElement.clientWidth') > 1.95, 'Képélesség: extra finom'); pg.select_option('#fal-fine', 'kepernyo'); a = ev(slow, '() => 0.01 * F.view.sun.shadow.mapSize.x + 12'); check(a == 1024 and ev(px) == [0, 0], f'késő képkockáknál takarékos árnyék ({a}), a felbontás marad')
    ev('() => { TaltosGyar.freeze(false); }'); pg.wait_for_timeout(200)
    if not ev('F.walk'): pg.click('#walk'); pg.wait_for_timeout(400)
    pg.keyboard.press('Tab'); pg.wait_for_timeout(300); check(not ev('F.walk') and pg.locator('#cat').is_visible(), 'Tab: vissza a szereléshez')
    # mentés / visszatöltés, világváltás
    saved = ev('JSON.stringify([F.doc.items.length, F.doc.cables.length])'); pg.wait_for_timeout(600); pg.reload(); pg.wait_for_function('window.TaltosGyar', timeout=60000); check(ev('JSON.stringify([TaltosGyar.fal.doc.items.length, TaltosGyar.fal.doc.cables.length])') == saved, 'újratöltés után megmarad')
    pg.click('#w-gyar'); check(ev('TaltosGyar.A.world') == 'gyar' and pg.locator('#play').is_visible(), 'átváltás a gyárra'); pg.click('#w-fal'); check(pg.locator('#walk').is_visible(), 'és vissza')
    # élő kapcsolat: a falon lévő PLC-t a Studio szimulátora futtatja
    st = watch(cx.new_page()); st.goto('file://' + dist + '/TaltosPLC.html'); st.wait_for_function('window.TaltosStudio')
    ev("() => { const F = window.F = TaltosGyar.fal; F.load(F.examples.find((e) => e.id === 'harom').make()); }"); pg.click('#m-studio'); pg.wait_for_selector('#st-project'); pg.click('#st-project')
    st.wait_for_selector('text=A Táltos Gyár átadta'); st.click('.modal-bg button:has-text("Megnyitás"), .modal button:has-text("Megnyitás")'); pg.wait_for_function("TaltosGyar.A.link.cur && TaltosGyar.A.link.state === 'NINCS PROGRAM'"); check(True, 'a fal projektje a Studióban')
    st.keyboard.press('Control+l'); st.click('button:has-text("Betöltés")'); pg.wait_for_function("TaltosGyar.A.link.state === 'RUN'"); st.wait_for_function('TaltosStudio.S.sim.vm.getBit(0, 0, 2) === 1'); check(True, 'RUN, a fal érzékelői a Studio bemenetein')
    ev("() => { window.st = (n) => F.sim.st.get(F.doc.items.find((i) => i.name === n).id); st('S1').press.be = true; }"); st.wait_for_function('TaltosStudio.S.sim.vm.getBit(1, 0, 0) === 1', timeout=10000); ev("() => { st('S1').press = {}; }")
    pg.wait_for_function("st('A1').x > 95 && st('A2').x > 95 && st('A3').x > 95", timeout=60000); check(True, 'Start: a Studio programja sorban kitolja a hengereket')
    if not st.evaluate('TaltosStudio.S.monitor'): st.keyboard.press('Control+m')
    st.wait_for_timeout(500); check('Gyakorlófal' in st.inner_text('#status') and 'Megfigyelés' in st.inner_text('#status'), 'Studio: megfigyelés, állapotsor: ' + st.inner_text('#status')[:160]); st.screenshot(path=out + '/fal_studio.png'); pg.screenshot(path=out + '/fal_elo.png')
    # a lekötött tápvezeték a Studióbeli PLC bemeneteit is elejti
    ev("() => { F.doc.items.find((i) => i.type === 'tap').sw.be = false; }"); st.wait_for_function('TaltosStudio.S.sim.vm.mem[0][0] === 0 && !TaltosStudio.S.sim.vm.getBit(0, 1, 0)', timeout=10000); check(ev("F.sim.st.get(F.model.plcItem(F.doc).id).power") is False, 'táp nélkül minden bemenet 0')
    pg.click('#w-gyar'); st.wait_for_timeout(500); check(ev('TaltosGyar.A.world') == 'gyar', 'gyárba váltva a kapcsolat a gyáré'); cx.close(); b.close()
print('HIBÁK:', errors) if errors else print('Gyakorlófal: rendben')
sys.exit(1 if errors else 0)
