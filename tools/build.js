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
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'TaltosPLC.html'), html);
console.log('dist/TaltosPLC.html kész (' + Math.round(html.length / 1024) + ' kB)');
