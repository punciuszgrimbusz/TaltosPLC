// TaltosPLC Studio – asztali alkalmazás (Electron)
const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require('electron');
const path = require('path');

// Gyakori USB-soros átalakítók gyártókódjai (hex és decimális alakban is)
const KNOWN_VIDS = new Set(['303a', '10c4', '1a86', '0403', '2341', '12346', '4292', '6790', '1027', '9025']);
let win = null;
let pendingPort = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1100, minHeight: 700,
    title: 'TaltosPLC Studio',
    icon: path.join(__dirname, 'icon.ico'),
    backgroundColor: '#e9edf2',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null);
  const ses = win.webContents.session;

  // Soros port kiválasztása (Web Serial API)
  ses.on('select-serial-port', (event, portList, webContents, callback) => {
    event.preventDefault();
    const known = portList.filter((p) => KNOWN_VIDS.has(String(p.vendorId || '').toLowerCase()));
    if (known.length === 1) { callback(known[0].portId); return; }
    if (pendingPort) pendingPort('');
    pendingPort = callback;
    const list = (known.length ? known : portList).map((p) => ({ portId: p.portId, portName: p.portName, displayName: p.displayName || p.portName }));
    win.webContents.send('choose-port', list);
  });
  // helyi hálózat (WiFi-s online kapcsolat a PLC-vel, Studio 0.8.0): újabb Chromiumban engedélyhez kötött
  const LOCAL_NET = new Set(['local-network', 'local-network-access', 'loopback-network']);
  ses.setPermissionCheckHandler((wc, permission) => permission === 'serial' || permission === 'clipboard-sanitized-write' || permission === 'fileSystem' || LOCAL_NET.has(permission));
  ses.setDevicePermissionHandler((details) => details.deviceType === 'serial');

  // Nem mentett változások kilépéskor
  win.webContents.on('will-prevent-unload', (event) => {
    const r = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: ['Kilépés mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1,
      title: 'TaltosPLC Studio', message: 'A projektben nem mentett változások vannak. Biztosan kilépsz?',
    });
    if (r === 0) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
