// Firmware-csomag a Studio beépített feltöltőjéhez.
// Bemenet: a CI által fordított TaltosPLC-<lap>.merged.bin fájlok (4 MB-ra kitöltve, 0x0 címtől).
// A végéről levágja az üres (0xFF) részt, így a feltöltés NEM törli a LittleFS-en tárolt PLC-programot.
// Futtatás: node tools/fw_manifest.js <bemeneti mappa> <kimeneti mappa>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BOARDS = {
  esp32c6: { chip: 'ESP32-C6', profiles: ['esp32c6-supermini'] },
  esp32c3: { chip: 'ESP32-C3', profiles: ['esp32c3-supermini'] },
  esp32s3: { chip: 'ESP32-S3', profiles: ['esp32s3-devkit'] },
  esp32: { chip: 'ESP32', profiles: ['esp32-devkit'] },
};

// Nem PLC-firmware, hanem a hozzá tartozó eszközök (opcionális: ha a CI nem fordította le, kimarad)
const EXTRA = {
  tpanel7: { chip: 'ESP32-S3', profiles: [], src: 'TaltosHMI-panel7.merged.bin', file: 'TaltosHMI-panel7.bin', name: 'Táltos HMI-panel 7"', sketch: 'TaltosHMI_Panel', ver: 'THP_FW_VERSION', panel: true },
};

function trimImage(buf) {
  let end = buf.length;
  while (end > 0 && buf[end - 1] === 0xFF) end--;
  end = Math.ceil(end / 4096) * 4096; // teljes szektor (a ROM úgyis szektoronként töröl)
  return buf.subarray(0, Math.min(end, buf.length));
}

function main(inDir, outDir) {
  const core = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'core.js'), 'utf8');
  const fw = fs.readFileSync(path.join(__dirname, '..', 'firmware', 'TaltosPLC_Runtime', 'TaltosPLC_Runtime.ino'), 'utf8');
  const version = (fw.match(/TPLC_FW_VERSION\s+"([^"]+)"/) || [])[1] || '?';
  const studio = (core.match(/VERSION\s*=\s*'([^']+)'/) || [])[1] || '?';
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = { name: 'TaltosPLC Runtime', version, studio, built: new Date().toISOString(), rev: (process.env.GITHUB_SHA || '').slice(0, 7), boards: {} };
  for (const [key, b] of Object.entries(BOARDS)) {
    const src = path.join(inDir, `TaltosPLC-${key}.merged.bin`);
    if (!fs.existsSync(src)) { console.error('HIÁNYZIK: ' + src); process.exitCode = 1; continue; }
    const img = trimImage(fs.readFileSync(src));
    if (img[0] !== 0xE9 && key !== 'esp32') { console.error(`${key}: nem ESP-képfájl (első bájt ${img[0]})`); process.exitCode = 1; }
    const file = `TaltosPLC-${key}.bin`;
    fs.writeFileSync(path.join(outDir, file), img);
    manifest.boards[key] = { chip: b.chip, profiles: b.profiles, file, offset: 0, size: img.length, md5: crypto.createHash('md5').update(img).digest('hex') };
    console.log(`${key}: ${img.length} bájt (${b.chip})`);
  }
  for (const [key, b] of Object.entries(EXTRA)) {
    const src = path.join(inDir, b.src);
    if (!fs.existsSync(src)) { console.log(`${key}: nincs (${b.src}) – kimarad`); continue; }
    const img = trimImage(fs.readFileSync(src));
    const ino = fs.readFileSync(path.join(__dirname, '..', 'firmware', b.sketch, b.sketch + '.ino'), 'utf8');
    const ver = (ino.match(new RegExp(b.ver + '\\s+"([^"]+)"')) || [])[1] || '?';
    fs.writeFileSync(path.join(outDir, b.file), img);
    manifest.boards[key] = { chip: b.chip, profiles: b.profiles, file: b.file, offset: 0, size: img.length, md5: crypto.createHash('md5').update(img).digest('hex'), name: b.name, version: ver, panel: !!b.panel };
    console.log(`${key}: ${img.length} bájt (${b.name} ${ver})`);
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('manifest.json kész, firmware ' + version);
}

if (require.main === module) main(process.argv[2] || 'firmware-bin', process.argv[3] || 'site/firmware');
module.exports = { trimImage, BOARDS, EXTRA };
