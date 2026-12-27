// TaltosPLC Studio – asztali alkalmazás (Electron)
const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { createBridge } = require('./bridge');

// Gyakori USB-soros átalakítók gyártókódjai (hex és decimális alakban is)
const KNOWN_VIDS = new Set(['303a', '10c4', '1a86', '0403', '2341', '12346', '4292', '6790', '1027', '9025']);
let win = null;
let pendingPort = null;

const GYAR_URL = pathToFileURL(path.join(__dirname, 'app', 'gyar.html')).href;
let gyar = null;
function createGyar() {
  gyar = new BrowserWindow({
    width: 1400, height: 880, minWidth: 900, minHeight: 600, title: 'Táltos Gyár', icon: path.join(__dirname, 'icon.ico'), backgroundColor: '#1f2428',
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  gyar.webContents.on('will-prevent-unload', (event) => {
    const r = dialog.showMessageBoxSync(gyar, { type: 'question', buttons: ['Bezárás mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1, title: 'Táltos Gyár', message: 'A jelenetben nem mentett változások vannak. Biztosan bezárod?' });
    if (r === 0) event.preventDefault();
  });
  gyar.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  gyar.on('closed', () => { gyar = null; });
  gyar.loadFile(path.join(__dirname, 'app', 'gyar.html'));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1100, minHeight: 700,
    title: 'TaltosPLC Studio',
    icon: path.join(__dirname, 'icon.ico'),
    backgroundColor: '#e9edf2',
    // a szimulátor és a Táltos Gyár háttérben is teljes sebességgel fut
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  const ses = win.webContents.session;

  // Soros port kiválasztása (Web Serial API)
  ses.on('select-serial-port', (event, portList, webContents, callback) => {
    event.preventDefault();
    const known = portList.filter((p) => KNOWN_VIDS.has(String(p.vendorId || '').toLowerCase()));
    // egyetlen portnál is a felhasználó választ: ha a keresett lap eltűnt, a megmaradt port egy másik lapé (2026-12-27)
    if (pendingPort) pendingPort('');
    pendingPort = callback;
    const list = (known.length ? known : portList).map((p) => ({ portId: p.portId, portName: p.portName, displayName: p.displayName || p.portName }));
    win.webContents.send('choose-port', list);
  });
  // helyi hálózat (WiFi-s online kapcsolat a PLC-vel, Studio 0.8.0): újabb Chromiumban engedélyhez kötött
  const LOCAL_NET = new Set(['local-network', 'local-network-access', 'loopback-network']);
  ses.setPermissionCheckHandler((wc, permission) => permission === 'serial' || permission === 'clipboard-sanitized-write' || permission === 'fileSystem' || permission === 'pointerLock' || LOCAL_NET.has(permission));
  ses.setDevicePermissionHandler((details) => details.deviceType === 'serial');

  // Nem mentett változások kilépéskor
  win.webContents.on('will-prevent-unload', (event) => {
    const r = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: ['Kilépés mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1,
      title: 'TaltosPLC Studio', message: 'A projektben nem mentett változások vannak. Biztosan kilépsz?',
    });
    if (r === 0) event.preventDefault();
  });
  // a Táltos Gyár saját ablakban nyílik (élő kapcsolat a szimulátorral), minden más hivatkozás a böngészőben
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === GYAR_URL && !(gyar && !gyar.isDestroyed())) createGyar(); else if (url === GYAR_URL) gyar.focus(); else shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; if (gyar && !gyar.isDestroyed()) gyar.close(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}

// Az alkalmazásba csomagolt firmware (app/firmware) a beépített feltöltőhöz
ipcMain.handle('read-firmware', (e, name) => {
  const fs = require('fs');
  const f = path.join(__dirname, 'app', 'firmware', path.basename(String(name)));
  return fs.readFileSync(f);
});
ipcMain.on('port-chosen', (e, id) => { if (pendingPort) { const cb = pendingPort; pendingPort = null; cb(id || ''); } });
ipcMain.handle('app-info', () => ({ version: app.getVersion(), firmwareDir: path.join(process.resourcesPath || __dirname, 'firmware') }));

// a külön telepített Táltos Gyár (gyar-main.js) élő kapcsolata a szimulátorral, ill. az USB-n kapcsolt PLC-vel
let bridge = null;
ipcMain.on('gyar-bus', (e, m) => { if (bridge) bridge.send(m); });
ipcMain.on('gyar-peers', (e) => { e.returnValue = !!(bridge && bridge.peers); });
app.on('will-quit', () => { if (bridge) bridge.close(); });

app.whenReady().then(() => {
  const tell = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };
  bridge = createBridge({ onMessage: (m) => tell('gyar-bus', m), onPeers: (p) => tell('gyar-peers', p) });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
