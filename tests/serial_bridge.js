// Teszthíd: a PC-n futó firmware (fw_sim) „soros portként” a böngészőnek. A Studiót is ez szolgálja ki (azonos eredet):
//   GET /       → dist/TaltosPLC.html
//   POST /w     → nyers bájtok a firmware bemenetére
//   GET /r      → a firmware azóta kiírt bájtjai
// A böngészőben a tests/ui_wifi.py egy navigator.serial-utánzatot tesz e fölé. Kiírja: PORT <szám>
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const fsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-ser-'));
const fw = spawn(path.join(__dirname, 'fw_sim', 'fw_sim'), [], { env: Object.assign({}, process.env, { TPLC_FS: fsDir }) });
let out = [];
fw.stdout.on('data', (d) => out.push(d));
process.on('exit', () => fw.kill());
const html = path.join(__dirname, '..', 'dist', 'TaltosPLC.html');
const srv = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/w') {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => { fw.stdin.write(Buffer.concat(parts)); res.writeHead(200); res.end(); });
    return;
  }
  if (req.url === '/r') { const b = Buffer.concat(out); out = []; res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(b); return; }
  if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(html)); return; }
  res.writeHead(404); res.end();
});
srv.listen(0, '127.0.0.1', () => console.log('PORT ' + srv.address().port));
