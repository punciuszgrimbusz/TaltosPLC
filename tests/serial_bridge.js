// Teszthíd: a PC-n futó firmware (fw_sim) „soros portként” a böngészőnek. A Studiót is ez szolgálja ki (azonos eredet):
//   GET /       → dist/TaltosPLC.html
//   GET /gyar/  → dist/TaltosGyar.html
//   POST /w     → nyers bájtok a firmware bemenetére
//   GET /r      → a firmware azóta kiírt bájtjai
//   POST /w2, GET /r2 → a második lap (csak a `--two` kapcsolóval: két külön firmware fut)
// A böngészőben a tests/ui_wifi.py egy navigator.serial-utánzatot tesz e fölé. Kiírja: PORT <szám>
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
function startBoard() {
  const fsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-ser-'));
  const fw = spawn(path.join(__dirname, 'fw_sim', 'fw_sim'), [], { env: Object.assign({}, process.env, { TPLC_FS: fsDir }) });
  const bd = { fw, out: [] };
  fw.stdout.on('data', (d) => bd.out.push(d));
  return bd;
}
const boards = { '': startBoard() };
if (process.argv.includes('--two')) boards['2'] = startBoard();
process.on('exit', () => Object.values(boards).forEach((bd) => bd.fw.kill()));
process.on('SIGTERM', () => process.exit(0));
const html = path.join(__dirname, '..', 'dist', 'TaltosPLC.html');
const srv = http.createServer((req, res) => {
  const bd = boards[req.url.slice(2)];
  if (req.method === 'POST' && req.url.startsWith('/w') && bd) {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => { bd.fw.stdin.write(Buffer.concat(parts)); res.writeHead(200); res.end(); });
    return;
  }
  if (req.url.startsWith('/r') && bd) { const b = Buffer.concat(bd.out); bd.out = []; res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(b); return; }
  if (req.url === '/gyar/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(path.join(__dirname, '..', 'dist', 'TaltosGyar.html'))); return; }
  if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(html)); return; }
  res.writeHead(404); res.end();
});
srv.listen(0, '127.0.0.1', () => console.log('PORT ' + srv.address().port));
