// Abre as telas compiladas (dist/) SEM o preload.js, como num navegador comum:
// sem window.api e sem acesso ao banco de dados. Usado pelo cenário "navegador"
// de app.e2e.js para conferir que o app explica o que fazer em vez de quebrar.
const path = require('path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
