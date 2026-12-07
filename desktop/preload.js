// Biztonságos híd a felület és az asztali alkalmazás között
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('taltosDesktop', {
  isDesktop: true,
  onChoosePort: (cb) => ipcRenderer.on('choose-port', (e, ports) => cb(ports)),
  choosePort: (id) => ipcRenderer.send('port-chosen', id),
  info: () => ipcRenderer.invoke('app-info'),
  readFirmware: (name) => ipcRenderer.invoke('read-firmware', name),
});
