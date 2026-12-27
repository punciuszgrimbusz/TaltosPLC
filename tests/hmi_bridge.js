// Teszthíd: a PC-n futó firmware (fw_sim) hálózati magját HTTP-n teszi elérhetővé, mintha az ESP webszervere lenne.
// Előkészít egy programot, HMI-t és két felhasználót, majd kiírja: PORT <szám>
// Futtatás: node tests/hmi_bridge.js   (előtte: node tools/build.js és a fw_sim fordítása)
// --eng: mérnöki hozzáférés WiFin (fw 0.6.0) bekapcsolva, „mernok” felhasználóval; a Studio a /studio címen (ugyanaz az eredet)
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib');
const { spawn } = require('child_process');
const T = require('../app/src/core.js');
const H = require('../app/src/hmi.js');
const { PlcLink } = require('../app/src/link.js');
const ENG = process.argv.includes('--eng');
const fsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-web-'));
const p = spawn(path.join(__dirname, 'fw_sim', 'fw_sim'), [], { env: Object.assign({}, process.env, { TPLC_FS: fsDir }) });
p.stderr.on('data', (d) => { if (/OTA_RESTART/.test(String(d))) console.log('OTA_RESTART'); });
const L = new PlcLink({ write: (b) => new Promise((res) => p.stdin.write(Buffer.from(b), res)), close: async () => { p.kill(); } });
p.stdout.on('data', (d) => L.feed(d));
process.on('exit', () => p.kill());
(async () => {
  await new Promise((r) => setTimeout(r, 100));
  const pr = T.createProject(); pr.device.pins = [];
  pr.tags = [{ name: 'HmiStart', type: 'Bool', addr: '%M10.0' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0' }, { name: 'Alapjel', type: 'Int', addr: '%MW20' }, { name: 'HmiKi', type: 'Bool', addr: '%M10.1' }];
  pr.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"HmiStart"' }, { t: 'O', k: '=', op: '"Motor"' }])];
  pr.hmi = { name: 'HMI_1' }; T.normalizeHmi(pr);
  pr.hmi.screens[0].objects = [
    { id: 'b1', type: 'button', x: 40, y: 40, w: 160, h: 60, tag: '"HmiStart"', mode: 'toggle', text: 'Motor', color: '#2f6fde', onColor: '#1f9d55' },
    { id: 'l1', type: 'lamp', x: 240, y: 40, w: 60, h: 60, tag: '"Motor"', on: '#2ecc71', off: '#56606b', shape: 'circle', text: '' },
    { id: 'b2', type: 'button', x: 340, y: 40, w: 120, h: 60, tag: '"HmiKi"', mode: 'push', text: 'KI', color: '#c0392b', onColor: '#e74c3c' },
    { id: 'l2', type: 'lamp', x: 480, y: 40, w: 60, h: 60, tag: '"HmiKi"', on: '#e74c3c', off: '#56606b', shape: 'circle', text: '' },
    { id: 'i1', type: 'input', x: 40, y: 140, w: 200, h: 56, tag: '"Alapjel"', label: 'Alapjel', unit: '', dec: '', min: '', max: '' },
  ];
  const rc = T.compileProject(pr), hm = T.compileHmi(pr, rc);
  if (!rc.ok || !hm.ok) throw new Error('fordítási hiba');
  await L.download(rc.image); await L.run();
  const js = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'hmi.js'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'hmi_runtime.html'), 'utf8').replace('/*HMI_JS*/', () => js);
  await L.uploadFile(T.HMI_FILE.PAGE, zlib.gzipSync(Buffer.from(page)));
  await L.uploadFile(T.HMI_FILE.JSON, new TextEncoder().encode(hm.json));
  await L.uploadFile(T.HMI_FILE.TAGS, hm.tagsBin);
  const mk = (name, pw, role) => { const salt = H.hex(Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + role) & 255)); return { name, saltHex: salt, hashHex: H.passHash(salt, pw), role }; };
  await L.usersSet(T.encodeUsers([mk('kezelo', 'jelszo123', 2), mk('nezo', 'nezo1234', 1)].concat(ENG ? [mk('mernok', 'Titok123', 3)] : [])));
  if (ENG) await L.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', apPass: 'apjelszo1' }), { eng: true })));
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      try {
        // csak tesztben: megbízható gép párosítása „USB-n” (fw 0.7.0) – törzs: azonosító hex8 + kulcs hex64, szóközzel
        if (ENG && req.url.split('?')[0] === '/__pair') {
          const [id, key, name] = body.split(' ');
          await L.trustAdd(H.unhex(id), name || 'Tesztgep', H.unhex(key));
          res.writeHead(200); res.end('OK');
          return;
        }
        // csak tesztben: védelem nélküli (kísérleti) mód be / ki „USB-n” – törzs: 1 / 0
        if (req.url === '/__open') {
          await L.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', apPass: 'apjelszo1' }), { eng: ENG, open: body === '1' })));
          res.writeHead(200); res.end('OK');
          return;
        }
        if (ENG && req.url.split('?')[0] === '/studio') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(fs.readFileSync(path.join(__dirname, '..', 'dist', 'TaltosPLC.html')));
          return;
        }
        const r = await L.netSim(req.method === 'POST' ? 'P' : 'G', req.url.split('?')[0], req.headers['x-taltos-token'] || '', body);
        if (r.body.startsWith('FILE:')) {
          const f = path.join(fsDir, r.body.slice(5));
          const gz = f.endsWith('.gz');
          res.writeHead(200, Object.assign({ 'Content-Type': gz ? 'text/html; charset=utf-8' : 'application/json' }, gz ? { 'Content-Encoding': 'gzip' } : {}));
          res.end(fs.readFileSync(f));
        } else { res.writeHead(r.code, { 'Content-Type': r.body.startsWith('<!doctype') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8' }); res.end(r.body); }
      } catch (e) { res.writeHead(500); res.end(String(e.message)); }
    });
  });
  srv.listen(0, '127.0.0.1', () => console.log('PORT ' + srv.address().port));
})().catch((e) => { console.error(e); process.exit(1); });
