# A beépített firmware-telepítő végponttól végpontig: Studio (http-n kiszolgálva, firmware/manifest.json-nal)
# + ál Web Serial port, mögötte ál-ESP32-C6 ROM-bootloader a böngészőben.
# Futtatás: python3 tests/ui_flash.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, json, hashlib, threading, tempfile, shutil, functools, http.server
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
site = tempfile.mkdtemp(prefix='tplc_site_')
shutil.copy(os.path.join(root, 'dist', 'TaltosPLC.html'), os.path.join(site, 'index.html'))
os.makedirs(os.path.join(site, 'firmware'))
img = bytearray(os.urandom(200000))
img[0] = 0xE9
img += bytes([0xC0, 0xDB] * 3000) + bytes(20000)
img = bytes(img)
with open(os.path.join(site, 'firmware', 'TaltosPLC-esp32c6.bin'), 'wb') as f: f.write(img)
manifest = {'name': 'TaltosPLC Runtime', 'version': '9.9.9', 'rev': 'teszt', 'boards': {
    'esp32c6': {'chip': 'ESP32-C6', 'profiles': ['esp32c6-supermini'], 'file': 'TaltosPLC-esp32c6.bin', 'offset': 0, 'size': len(img), 'md5': hashlib.md5(img).hexdigest()},
    'esp32s3': {'chip': 'ESP32-S3', 'profiles': ['esp32s3-devkit'], 'file': 'TaltosPLC-esp32c6.bin', 'offset': 0, 'size': len(img), 'md5': hashlib.md5(img).hexdigest()},
    'esp32': {'chip': 'ESP32', 'profiles': ['esp32-devkit'], 'file': 'TaltosPLC-esp32c6.bin', 'offset': 0, 'size': len(img), 'md5': hashlib.md5(img).hexdigest()}}}
with open(os.path.join(site, 'firmware', 'manifest.json'), 'w') as f: json.dump(manifest, f)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=site))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

FAKE = r"""
(() => {
  const slipEnc = (a) => { const o = [0xC0]; for (const b of a) { if (b === 0xC0) o.push(0xDB, 0xDC); else if (b === 0xDB) o.push(0xDB, 0xDD); else o.push(b); } o.push(0xC0); return new Uint8Array(o); };
  const rom = window.__rom = { flash: new Uint8Array(1 << 20).fill(0xFF), inBoot: false, sawDtr: false, ops: [], ctrl: null, buf: null, esc: false, defl: null };
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const rd = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const reply = (op, val, data, st) => { const body = [...(data || []), ...(st || [0, 0, 0, 0])]; setTimeout(() => rom.ctrl && rom.ctrl.enqueue(slipEnc([1, op, body.length & 255, body.length >> 8, ...u32(val), ...body])), 1); };
  async function onPkt(p) {
    const op = p[1], d = p.subarray(8); rom.ops.push(op);
    if (op === 0x08) { for (let i = 0; i < 8; i++) reply(op, 0); return; }
    if (op === 0x14) return reply(op, 0, [...new Array(12).fill(0), 13, 0, 0, 0, 0, 0, 0, 0]);
    if (op === 0x0D || op === 0x0B) return reply(op, 0);
    if (op === 0x10) { rom.defl = { erase: rd(d, 0), blocks: rd(d, 4), off: rd(d, 12), chunks: [], ext: d.length }; return reply(op, 0); }
    if (op === 0x11) {
      const data = d.subarray(16); let c = 0xEF; for (const b of data) c ^= b;
      if (c !== rd(p, 4)) return reply(op, 0, [], [1, 7, 0, 0]);
      rom.defl.chunks.push(data.slice());
      if (rom.defl.chunks.length === rom.defl.blocks) {
        const raw = new Uint8Array(await new Response(new Blob(rom.defl.chunks).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
        rom.flash.set(raw, rom.defl.off); rom.written = raw.length;
      }
      return reply(op, 0);
    }
    if (op === 0x13) { const md5 = window.TPLC_FLASH.md5Hex(rom.flash.subarray(rd(d, 0), rd(d, 0) + rd(d, 4))); return reply(op, 0, [...md5].map((ch) => ch.charCodeAt(0))); }
    reply(op, 0, [], [1, 5, 0, 0]);
  }
  function feed(bytes) {
    if (!rom.inBoot) return;
    for (const b of bytes) {
      if (rom.buf === null) { if (b === 0xC0) rom.buf = []; continue; }
      if (rom.esc) { rom.esc = false; rom.buf.push(b === 0xDC ? 0xC0 : 0xDB); }
      else if (b === 0xDB) rom.esc = true;
      else if (b === 0xC0) { if (rom.buf.length) { onPkt(new Uint8Array(rom.buf)); rom.buf = null; } else rom.buf = []; }
      else rom.buf.push(b);
    }
  }
  class FakePort {
    getInfo() { return { usbVendorId: 0x303A, usbProductId: 0x1001 }; }
    async open() { this.readable = new ReadableStream({ start: (c) => { rom.ctrl = c; } }); this.writable = new WritableStream({ write: (ch) => feed(ch) }); rom.opened = (rom.opened || 0) + 1; }
    async close() { rom.ctrl = null; this.readable = null; this.writable = null; }
    async setSignals(s) { if (s.dataTerminalReady === true) rom.sawDtr = true; if (s.requestToSend === false && rom.sawDtr) { rom.inBoot = true; rom.sawDtr = false; rom.boots = (rom.boots || 0) + 1; } else if (s.requestToSend === false && rom.rts && rom.inBoot) { rom.inBoot = false; rom.appStarts = (rom.appStarts || 0) + 1; } if (s.requestToSend !== undefined) rom.rts = s.requestToSend; }
  }
  const port = new FakePort();
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => { rom.asked = (rom.asked || 0) + 1; return port; }, getPorts: async () => [port], addEventListener() {} }, configurable: true });
})();
"""

fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1400, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(FAKE)
    pg.goto(url)
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
    pg.click('#menubar .menu > button:has-text("PLC")')
    pg.click('#menubar .drop button:has-text("Firmware telepítése")')
    pg.wait_for_timeout(700)
    ok(pg.locator('.modal .mh:has-text("Firmware telepítése")').count() == 1, 'telepítő ablak megnyílt')
    ok('9.9.9' in pg.inner_text('.modal'), 'manifest betöltve (verzió látszik)')
    ok(pg.eval_on_selector('.modal select', 'e => e.value') == 'esp32c6', 'a projekt lapja (C6) előre kiválasztva')
    pg.screenshot(path=f'{out}/flash_01_ablak.png')
    pg.click('.modal .btn:has-text("Telepítés")')
    pg.wait_for_function('() => /Siker|HIBA/.test(document.querySelector(".fw-log").textContent)', timeout=30000)
    log = pg.inner_text('.fw-log')
    ok('Siker' in log, 'telepítés sikeres')
    ok('ESP32-C6' in log, 'lapka azonosítva')
    flashed = pg.evaluate('() => Array.from(window.__rom.flash.subarray(0, %d))' % len(img))
    ok(bytes(flashed) == img, 'a flash tartalma bájtra egyezik a firmware-rel')
    ok(pg.evaluate('() => window.__rom.defl.ext') == 20, 'ROM-hoz bővített FLASH_DEFL_BEGIN (titkosítás jelző)')
    ok(pg.locator('.modal button:has-text("Kapcsolódás most")').is_visible(), '„Kapcsolódás most” gomb megjelent')
    pg.screenshot(path=f'{out}/flash_02_kesz.png')
    # rossz lap kiválasztása: ESP32 firmware C6-ra -> hiba, nem ír
    pg.select_option('.modal select', 'esp32')
    pg.evaluate('() => { document.querySelector(".fw-log").textContent = ""; }')
    pg.click('.modal .btn:has-text("Telepítés")')
    pg.wait_for_function('() => /Siker|HIBA/.test(document.querySelector(".fw-log").textContent)', timeout=30000)
    ok('ESP32-C6, de a kiválasztott firmware ESP32' in pg.inner_text('.fw-log'), 'eltérő lapka felismerve, nincs írás')
    ok(pg.evaluate('() => window.__rom.inBoot') is False and 'újraindítottam' in pg.inner_text('.fw-log'), 'eltérő lapkánál a lap magától visszatér letöltő módból')
    ok(pg.evaluate('() => window.__rom.asked') == 2, 'minden telepítés külön kéri a portot')
    pg.screenshot(path=f'{out}/flash_03_rossz_lap.png')
    pg.click('.modal button:has-text("Bezárás")')
    ok(pg.locator('.modal').count() == 0, 'ablak bezárható')
    # hordozólapos S3 az aktív PLC (a profilja nincs a manifestben): a lapkája szerinti firmware az ajánlott
    pg.evaluate("() => { const p = window.TPLC.createProject(); window.TPLC.setCpu ? window.TPLC.setCpu(p, 'taltos-s3c', []) : 0; p.device.profile = 'taltos-s3'; p.device.cpu = 'taltos-s3c'; window.TaltosStudio.loadProject(p, ''); }"); pg.wait_for_timeout(300)
    pg.click('#menubar .menu > button:has-text("PLC")')
    pg.click('#menubar .drop button:has-text("Firmware telepítése")')
    pg.wait_for_timeout(700)
    ok(pg.eval_on_selector('.modal select', 'e => e.value') == 'esp32s3', 'Táltos S3 PLC-hez az S3 firmware van kiválasztva')
    pg.screenshot(path=f'{out}/flash_04_s3.png')
    pg.click('.modal button:has-text("Bezárás")')
    b.close()
srv.shutdown()
shutil.rmtree(site, ignore_errors=True)
ok(not errors, 'nincs JS-hiba' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print('\n' + ('MINDEN RENDBEN' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
