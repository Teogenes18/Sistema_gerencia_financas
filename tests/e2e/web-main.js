// Abre as telas como num navegador comum: sem o preload.js, sem window.api e sem
// acesso ao banco de dados do desktop. Usado pelo teste de interface:
// - cenário "navegador": as telas do desktop (dist/) fora do Electron, que devem
//   explicar o que fazer em vez de quebrar;
// - cenário "web": a versão web (dist-web/, servida em WEB_URL por um servidor local).
// WEB_USER_DATA isola o IndexedDB e o resto dos dados do "navegador" numa pasta temporária.
const path = require('path');
const { app, BrowserWindow } = require('electron');

if (process.env.WEB_USER_DATA) app.setPath('userData', process.env.WEB_USER_DATA);

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  if (process.env.WEB_URL) win.loadURL(process.env.WEB_URL);
  else win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
