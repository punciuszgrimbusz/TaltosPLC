// Táltos Gyár – önálló asztali alkalmazás (Electron). A telepített Studióval a bridge.js köti össze, a Gyár webes változata fut benne.
const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require('electron');
const path = require('path'), fs = require('fs');
const { createBridge } = require('./bridge');
const RELEASES = 'https://github.com/punciuszgrimbusz/TaltosPLC/releases/latest';
let win = null, bridge = null, ready = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('hu.taltosplc.gyar');
  app.commandLine.appendSwitch('force_high_performance_gpu');   // két videokártyás laptopon a nagyobb teljesítményű rajzoljon (a powerPreference itt nem elég)
  // a fájlkezelőből dupla kattintással megnyitott jelenet vagy gyakorlófal
  let pending = fileOf(process.argv);
  app.on('second-instance', (e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } pending = fileOf(argv) || pending; openPending(); });
  function fileOf(argv) { return argv.slice(1).find((a) => /\.(tgyar|tfal|tmester)$/i.test(a)) || null; }
  function openPending() {
    if (!pending || !ready || !win) return; const f = pending; pending = null;
    try { win.webContents.send('open-file', { name: path.basename(f), text: fs.readFileSync(f, 'utf8') }); }
    catch (e) { dialog.showErrorBox('Táltos Gyár', 'A fájl nem nyitható meg: ' + f + '\n' + e.message); }
  }
  ipcMain.on('page-ready', () => { ready = true; openPending(); });
  ipcMain.handle('open-studio', openStudio);
  ipcMain.on('gyar-bus', (e, m) => { if (bridge) bridge.send(m); });
  ipcMain.on('gyar-peers', (e) => { e.returnValue = !!(bridge && bridge.peers); });
  app.whenReady().then(() => {
    const tell = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };
    bridge = createBridge({ onMessage: (m) => tell('gyar-bus', m), onPeers: (p) => tell('gyar-peers', p) });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { if (bridge) bridge.close(); });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 920, minWidth: 900, minHeight: 600, title: 'Táltos Gyár', icon: path.join(__dirname, 'gyar.ico'), backgroundColor: '#1f2428',
    webPreferences: { preload: path.join(__dirname, 'gyar-preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  const OK = new Set(['pointerLock', 'keyboardLock', 'fullscreen', 'fileSystem', 'clipboard-sanitized-write']), ses = win.webContents.session;
  ses.setPermissionRequestHandler((wc, p, cb) => cb(OK.has(p)));
  ses.setPermissionCheckHandler((wc, p) => OK.has(p));
  win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.webContents.on('will-prevent-unload', (event) => {
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Bezárás mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1, title: 'Táltos Gyár', message: 'Nem mentett változások vannak. Biztosan bezárod?' });
    if (r === 0) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'app', 'TaltosGyar.html'));
}

// a telepített Studio indítása; ha nincs telepítve, a letöltési oldal nyílik meg
async function openStudio() {
  const exe = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles].filter(Boolean)
    .map((d) => path.join(d, 'TaltosPLC Studio', 'TaltosPLC Studio.exe')).find((f) => fs.existsSync(f));
  if (exe && !(await shell.openPath(exe))) return true;
  shell.openExternal(RELEASES); return false;
}
