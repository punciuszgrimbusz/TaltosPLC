// Biztonságos híd a Gyár felülete és az asztali alkalmazás között
const { contextBridge, ipcRenderer } = require('electron');
// a Studio üzenetei: a lap BroadcastChannelje ↔ a másik alkalmazás (bridge.js). A saját üzenetét egy csatorna nem kapja vissza.
const bus = new BroadcastChannel('taltos.gyar.v1');
let peers = ipcRenderer.sendSync('gyar-peers');
ipcRenderer.on('gyar-peers', (e, p) => { peers = p; });
ipcRenderer.on('gyar-bus', (e, m) => bus.postMessage(m));
bus.onmessage = (e) => { if (peers) ipcRenderer.send('gyar-bus', e.data); };
contextBridge.exposeInMainWorld('taltosGyarDesktop', {
  openStudio: () => ipcRenderer.invoke('open-studio'),
  // a lap kész: innentől kapja a megnyitandó fájlokat ({ name, text })
  onOpenFile: (cb) => { ipcRenderer.on('open-file', (e, f) => cb(f)); ipcRenderer.send('page-ready'); },
});
