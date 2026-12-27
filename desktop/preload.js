// Biztonságos híd a felület és az asztali alkalmazás között
const { contextBridge, ipcRenderer } = require('electron');
// a külön telepített Táltos Gyár üzenetei: a lap BroadcastChannelje ↔ a másik alkalmazás (bridge.js)
const bus = new BroadcastChannel('taltos.gyar.v1');
let peers = ipcRenderer.sendSync('gyar-peers');
ipcRenderer.on('gyar-peers', (e, p) => { peers = p; });
ipcRenderer.on('gyar-bus', (e, m) => bus.postMessage(m));
bus.onmessage = (e) => { if (peers) ipcRenderer.send('gyar-bus', e.data); };
contextBridge.exposeInMainWorld('taltosDesktop', {
  isDesktop: true,
  onChoosePort: (cb) => ipcRenderer.on('choose-port', (e, ports) => cb(ports)),
  choosePort: (id) => ipcRenderer.send('port-chosen', id),
  info: () => ipcRenderer.invoke('app-info'),
  readFirmware: (name) => ipcRenderer.invoke('read-firmware', name),
});
