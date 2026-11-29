const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

let mainWindow = null;
let localStaticServer = null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// Pastikan hanya satu jendela aplikasi berjalan agar penyimpanan data lokal tetap aman
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function resolveStaticRootDir() {
  const bundledDir = path.join(__dirname, 'web-dist');
  if (fs.existsSync(path.join(bundledDir, 'index.html'))) {
    return bundledDir;
  }
  return path.join(__dirname, '..', 'dist');
}

function startLocalStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const resolvedRoot = path.resolve(rootDir);
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        let relPath = decodeURIComponent(reqUrl.pathname || '/');
        if (relPath === '/' || relPath === '') {
          relPath = '/index.html';
        }
        const safeRel = relPath.replace(/^\/+/, '');
        let filePath = path.resolve(resolvedRoot, safeRel);
        if (!filePath.startsWith(resolvedRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(resolvedRoot, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1');
      } else {
        reject(err);
      }
    });

    server.once('listening', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 14567;
      localStaticServer = server;
      resolve(`http://localhost:${port}/`);
    });

    server.listen(14567, '127.0.0.1');
  });
}

async function resolveStartTarget() {
  if (process.env.ELECTRON_DEV_URL) {
    return { type: 'url', value: process.env.ELECTRON_DEV_URL };
  }

  const rootDir = resolveStaticRootDir();
  if (fs.existsSync(path.join(rootDir, 'index.html'))) {
    try {
      const localUrl = await startLocalStaticServer(rootDir);
      return { type: 'url', value: localUrl };
    } catch {
      return { type: 'file', value: path.join(rootDir, 'index.html') };
    }
  }

  return { type: 'file', value: path.join(rootDir, 'index.html') };
}

function isAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === 'accounts.google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host.endsWith('.googleapis.com') ||
      host === 'apis.google.com'
    );
  } catch {
    return false;
  }
}

async function saveCurrentPageAsPdf(win, defaultFileName) {
  if (!win) return { canceled: true };
  const safeName = (defaultFileName || 'SmartTransportir-Dokumen.pdf').replace(
    /[<>:"/\\|?*]+/g,
    '-'
  );
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Simpan Dokumen PDF',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [{ name: 'Dokumen PDF', extensions: ['pdf'] }],
  });

  if (canceled || !filePath) {
    return { canceled: true };
  }

  const pdfBuffer = await win.webContents.printToPDF({
    landscape: true,
    pageSize: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
  });

  fs.writeFileSync(filePath, pdfBuffer);
  return { canceled: false, filePath };
}

function createApplicationMenu() {
  const template = [
    {
      label: 'Aplikasi',
      submenu: [
        {
          label: 'Cetak / Print...',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.print({
                silent: false,
                printBackground: true,
                landscape: true,
                pageSize: 'A4',
              });
            }
          },
        },
        {
          label: 'Simpan Sebagai PDF...',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => {
            if (mainWindow) {
              saveCurrentPageAsPdf(mainWindow, 'SmartTransportir-Dokumen.pdf').catch(() => {});
            }
          },
        },
        {
          label: 'Muat Ulang',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) mainWindow.reload();
          },
        },
        { type: 'separator' },
        {
          label: 'Keluar',
          accelerator: 'Alt+F4',
          role: 'quit',
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Potong', role: 'cut' },
        { label: 'Salin', role: 'copy' },
        { label: 'Tempel', role: 'paste' },
        { label: 'Pilih Semua', role: 'selectAll' },
      ],
    },
    {
      label: 'Tampilan',
      submenu: [
        { label: 'Perbesar', accelerator: 'CmdOrCtrl+=', role: 'zoomIn' },
        { label: 'Perkecil', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: 'Ukuran Normal', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Layar Penuh', accelerator: 'F11', role: 'togglefullscreen' },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

ipcMain.handle('niaga:get-printers', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return [];
  try {
    const printers = await win.webContents.getPrintersAsync();
    return (printers || []).map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: Boolean(p.isDefault),
      status: p.status,
    }));
  } catch {
    return [];
  }
});

ipcMain.handle('niaga:print-page', async (event, options = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return { success: false, reason: 'No active window' };

  const deviceName =
    options && typeof options.deviceName === 'string' ? options.deviceName.trim() : '';
  const silent = Boolean(options && options.silent && deviceName);

  return new Promise((resolve) => {
    win.webContents.print(
      {
        silent,
        printBackground: true,
        landscape: true,
        pageSize: 'A4',
        ...(deviceName ? { deviceName } : {}),
      },
      (success, failureReason) => {
        resolve({ success, reason: failureReason || '' });
      }
    );
  });
});

ipcMain.handle('niaga:save-pdf', async (event, defaultFileName) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  return saveCurrentPageAsPdf(win, defaultFileName);
});

ipcMain.handle('niaga:save-file', async (event, payload) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return { canceled: true };

  const rawName = (payload && payload.defaultFileName) || 'backup-smarttransportir.json';
  const safeName = String(rawName).replace(/[<>:"/\\|?*]+/g, '-');
  const content = String((payload && payload.content) || '');
  const filterName = (payload && payload.filterName) || 'File Backup JSON';
  const extensions =
    Array.isArray(payload && payload.extensions) && payload.extensions.length > 0
      ? payload.extensions
      : ['json'];

  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Simpan File Backup Data',
    defaultPath: path.join(app.getPath('downloads'), safeName),
    filters: [{ name: filterName, extensions }],
  });

  if (canceled || !filePath) {
    return { canceled: true };
  }

  fs.writeFileSync(filePath, content, 'utf8');
  return { canceled: false, filePath };
});

async function createWindow() {
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  const hasIcon = fs.existsSync(iconPath);
  const preloadPath = path.join(__dirname, 'preload.cjs');

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    show: false,
    title: 'Smart Transportir — Operasional & Nota Transportasi Curah',
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    ...(hasIcon ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
  });

  // Izinkan popup login Google Firebase Auth di jendela internal, buka link luar lainnya di browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          center: true,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const target = await resolveStartTarget();
  if (target.type === 'url') {
    await mainWindow.loadURL(target.value);
  } else {
    await mainWindow.loadFile(target.value);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  createApplicationMenu();
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('will-quit', () => {
  if (localStaticServer) {
    try {
      localStaticServer.close();
    } catch {
      // ignore close errors
    }
    localStaticServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
