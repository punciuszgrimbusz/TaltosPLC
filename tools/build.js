// Egyfájlos változat készítése: dist/TaltosPLC.html (minden CSS és JS beágyazva)
// Futtatás: node tools/build.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const app = path.join(root, 'app');
let html = fs.readFileSync(path.join(app, 'index.html'), 'utf8');
html = html.replace(/<!-- BUILD:CSS -->[\s\S]*?<!-- \/BUILD:CSS -->/, () => {
  const css = fs.readFileSync(path.join(app, 'src', 'styles.css'), 'utf8');
  return '<style>\n' + css + '\n</style>';
});
html = html.replace(/<!-- BUILD:JS -->([\s\S]*?)<!-- \/BUILD:JS -->/, (m, block) => {
  const files = Array.from(block.matchAll(/src="([^"]+)"/g)).map((x) => x[1]);
  return files.map((f) => '<script>\n' + fs.readFileSync(path.join(app, f), 'utf8').replace(/<\/script/gi, '<\\/script') + '\n</script>').join('\n');
});
let rev = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : '';
if (!rev) { try { rev = require('child_process').execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch (e) { rev = 'helyi'; } }
const stamp = rev + ' · ' + new Date().toISOString().slice(0, 16).replace('T', ' ');
html = html.replace('<script>', '<script>window.TPLC_BUILD = ' + JSON.stringify(stamp) + ';</script>\n<script>');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
// A PLC által kiszolgált HMI-oldal (bejelentkezés + futtató): a Studio ezt tölti fel a PLC-re (gzip)
const zlib = require('zlib');
const hmiJs = fs.readFileSync(path.join(app, 'src', 'hmi.js'), 'utf8');
const hmiPage = fs.readFileSync(path.join(app, 'src', 'hmi_runtime.html'), 'utf8').replace('/*HMI_JS*/', () => hmiJs.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync(path.join(root, 'dist', 'hmi_runtime.html'), hmiPage);
const hmiGz = zlib.gzipSync(Buffer.from(hmiPage, 'utf8'), { level: 9 });
html = html.replace('<script>', '<script>window.TPLC_HMI_PAGE_GZ = ' + JSON.stringify(hmiGz.toString('base64')) + ';</script>\n<script>');
console.log('HMI-oldal: ' + Math.round(hmiPage.length / 1024) + ' kB, tömörítve ' + Math.round(hmiGz.length / 1024) + ' kB');
// Kézikönyvek (Súgó menü): a Markdown-szöveg beágyazva, a képek a GitHubról töltődnek
const docs = { putget: 'PUT_GET_kezikonyv.md', prog: 'Programozas_kezikonyv.md', eszkozblokk: 'Eszkozblokkok_kezikonyv.md', eszkozkomm: 'Eszkozkommunikacio_kezikonyv.md' };
const docText = {};
for (const [k, f] of Object.entries(docs)) docText[k] = fs.readFileSync(path.join(root, 'docs', f), 'utf8');
html = html.replace('<script>', () => '<script>window.TPLC_DOCS = ' + JSON.stringify(docText).replace(/<\//g, '<\\/') + ';</script>\n<script>');
fs.writeFileSync(path.join(root, 'dist', 'TaltosPLC.html'), html);
console.log('dist/TaltosPLC.html kész (' + Math.round(html.length / 1024) + ' kB)');
