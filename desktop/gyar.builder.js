// A Táltos Gyár telepítőjének beállítása: npx electron-builder --config gyar.builder.js --win --x64 --publish never
// Közös mappa a Studióval (egy Electron-telepítés, közös bridge.js); a verzió a factory/package.json-ból jön.
const version = require('../factory/package.json').version;
module.exports = {
  appId: 'hu.taltosplc.gyar',
  productName: 'Taltos Gyar',
  extraMetadata: { name: 'taltos-gyar', productName: 'Taltos Gyar', version, main: 'gyar-main.js', description: 'Táltos Gyár – folyamatszimulátor PLC-programok kipróbálásához' },
  files: ['gyar-main.js', 'gyar-preload.js', 'bridge.js', 'gyar.ico', 'app/TaltosGyar.html'],
  directories: { output: 'dist-gyar' },
  win: { target: ['nsis', 'portable'], icon: 'gyar.ico' },
  fileAssociations: [
    { ext: 'tgyar', name: 'Taltos Gyar jelenet', description: 'Táltos Gyár jelenet', role: 'Editor' },
    { ext: 'tfal', name: 'Taltos Gyar gyakorlofal', description: 'Táltos Gyár gyakorlófal', role: 'Editor' },
    { ext: 'tmester', name: 'Taltos Gyar mester', description: 'Táltos Gyár Mester-gép', role: 'Editor' },
  ],
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, shortcutName: 'Táltos Gyár', artifactName: 'TaltosGyar-${version}-telepito.${ext}' },
  portable: { artifactName: 'TaltosGyar-${version}-hordozhato.${ext}' },
};
