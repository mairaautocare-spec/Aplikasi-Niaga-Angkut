const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('niagaDesktop', {
  isElectron: true,
  getPrinters: () => ipcRenderer.invoke('niaga:get-printers'),
  printPage: (options) => ipcRenderer.invoke('niaga:print-page', options),
  savePdf: (defaultFileName) => ipcRenderer.invoke('niaga:save-pdf', defaultFileName),
  saveFile: (payload) => ipcRenderer.invoke('niaga:save-file', payload),
});
