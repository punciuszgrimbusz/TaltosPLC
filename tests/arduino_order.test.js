// Az Arduino-előfeldolgozó minden függvényhez prototípust gyárt, és ezeket az ELSŐ függvénydefiníció elé teszi.
// Ha egy függvény szignatúrája olyan saját típust (struct/enum) használ, ami csak az első függvény után van
// deklarálva, a valódi ESP32-fordítás elhasal ('X does not name a type') – a PC-s fordítás ezt nem veszi észre.
// Futtatás: node tests/arduino_order.test.js
const fs = require('fs'), path = require('path');
let failed = false;
for (const sk of ['TaltosPLC_Runtime', 'TaltosHMI_Panel', 'TaltosIO_Nano']) {
const src = fs.readFileSync(path.join(__dirname, '..', 'firmware', sk, sk + '.ino'), 'utf8').split('\n');
const isFn = (l) => /^(static |void |bool |int |uint|float |double |size_t )[^;]*\)\s*(const\s*)?\{/.test(l) && !/^\s*(if|for|while|switch)\b/.test(l);
const first = src.findIndex(isFn);
const types = new Map();
src.forEach((l, i) => { const m = /^(?:struct|enum)\s+(\w+)/.exec(l); if (m && !types.has(m[1])) types.set(m[1], i); });
const bad = [];
src.forEach((l, i) => {
  if (!isFn(l)) return;
  const sig = l.split('{')[0];
  for (const [t, ti] of types) if (ti > first && new RegExp('\\b' + t + '\\b').test(sig)) bad.push(`${i + 1}. sor: '${t}' (deklarálva: ${ti + 1}. sor, első függvény: ${first + 1}. sor)`);
});
if (bad.length) { console.error(`HIBA (${sk}): az Arduino automatikus prototípusai miatt ezek a típusok túl későn vannak deklarálva:\n  ` + bad.join('\n  ')); failed = true; continue; }
console.log(`Arduino-sorrend (${sk}): rendben (első függvény: ${first + 1}. sor, ${types.size} saját típus).`);
}
if (failed) process.exit(1);
