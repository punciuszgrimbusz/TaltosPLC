// Egyfájlos változat: dist/TaltosGyar.html (three.js, fizika és a PLC-motor beágyazva)
// Futtatás: cd factory && npm ci && npm run build
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url)), out = path.join(dir, '..', 'dist');
const r = await build({ entryPoints: [path.join(dir, 'src', 'ui.js')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'inline', logOverride: { 'empty-import-meta': 'silent' } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), css = fs.readFileSync(path.join(dir, 'src', 'style.css'), 'utf8');
// a beágyazott könyvtárak licencszövege a fájlban utazik (MIT, Apache 2.0)
const lic = ['three', '@dimforge/rapier3d-compat'].map((n) => n + '\n' + fs.readFileSync(path.join(dir, 'node_modules', n, 'LICENSE'), 'utf8')).join('\n\n').replace(/--/g, '- -');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js).replace('</html>', () => '</html>\n<!--\nFelhasznált könyvtárak\n\n' + lic + '\n-->');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'TaltosGyar.html'), html);
console.log('dist/TaltosGyar.html kész (' + Math.round(html.length / 1024) + ' kB)');
