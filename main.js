const { app, BrowserWindow, protocol, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const SRC = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.data': 'application/octet-stream',
};
const TOP = new Set(['index.html', 'app.js', 'style.css', 'icon.png', 'link.html', 'link.js']);
// El modo cable (mGBA con hilos) necesita la página «aislada» (SharedArrayBuffer)
const ISO = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' };

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// El nombre con acento ("Poké GBA") se cuela en el user-agent y rompe las peticiones internas: se quita del user-agent
app.userAgentFallback = (app.userAgentFallback || '').split(' ').filter((t) => /^[\x20-\x7e]*$/.test(t)).join(' ');
app.setPath('userData', path.join(app.getPath('appData'), 'Poke GBA'));

let win = null;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 760, backgroundColor: '#120b22', autoHideMenuBar: true, title: 'Poké GBA',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('app://')) { ev.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.loadURL('app://gba/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', async (request) => {
    const u = new URL(request.url);
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const name = rel.replace(/^\/+/, '');
    const ok = TOP.has(name) || ((name.startsWith('emu/') || name.startsWith('link/')) && !name.includes('..') && !name.includes('\\'));
    if (!ok) return new Response('No encontrado', { status: 404 });
    try {
      const data = await fs.promises.readFile(path.join(SRC, name));
      return new Response(data, { status: 200, headers: Object.assign({ 'content-type': MIME[path.extname(name).toLowerCase()] || 'application/octet-stream' }, (name.startsWith('link') ? ISO : {})) });
    } catch (e) {
      return new Response('No encontrado', { status: 404 });
    }
  });
  ipcMain.handle('app-version', () => app.getVersion());
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
