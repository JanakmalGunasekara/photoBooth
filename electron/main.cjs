// Electron main process: starts the Express backend and serves the built frontend.
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn, execFile } = require('child_process');
const net = require('net');

// Single instance lock: only one PhotoBooth instance may run.
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    app.quit();
    return;
}

let mainWindow = null;
let backendProcess = null;
let staticServer = null;
let quitting = false;
let backendStderr = '';

const isDev = !app.isPackaged;
const backendDir = isDev ? path.join(__dirname, '..', 'backend') : path.join(process.resourcesPath, 'backend');
const frontendDist = isDev ? path.join(__dirname, '..', 'frontend', 'dist') : path.join(process.resourcesPath, 'frontend', 'dist');

// Writable storage paths (packaged = userData)
const dataDir = isDev ? path.join(__dirname, '..', 'backend') : app.getPath('userData');
const configFilePath = path.join(dataDir, 'config.json');
const lutsFolder = path.join(dataDir, 'luts');
const thumbnailsFolder = path.join(dataDir, 'thumbnails');

function ensureDirs() {
    for (const dir of [dataDir, lutsFolder, thumbnailsFolder]) {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
}

function waitPort(port, timeout = 15000) {
    return new Promise((resolve, reject) => {
        const start = Date.now();
        const tryConnect = () => {
            if (Date.now() - start > timeout) {
                reject(new Error(`Backend port ${port} not ready after ${timeout}ms`));
                return;
            }
            const s = net.connect(port, '127.0.0.1');
            s.setTimeout(2000);
            s.on('connect', () => { s.destroy(); resolve(); });
            s.on('timeout', () => { s.destroy(); setTimeout(tryConnect, 250); });
            s.on('error', () => {
                s.destroy();
                setTimeout(tryConnect, 250);
            });
        };
        tryConnect();
    });
}

function startBackend() {
    return new Promise((resolve, reject) => {
        const env = {
            ...process.env,
            ELECTRON_RUN_AS_NODE: '1',
            PORT: '5000',
            CONFIG_PATH: configFilePath,
            LUTS_FOLDER: lutsFolder,
            THUMBNAILS_FOLDER: thumbnailsFolder
        };
        let settled = false;
        const done = (fn, val) => { if (!settled) { settled = true; fn(val); } };
        backendProcess = spawn(process.execPath, [path.join(backendDir, 'server.js')], {
            env,
            stdio: ['ignore', 'pipe', 'pipe']
        });
        backendProcess.stdout.on('data', d => process.stdout.write('[backend] ' + d));
        backendProcess.stderr.on('data', d => {
            backendStderr += d.toString();
            process.stderr.write('[backend] ' + d);
        });
        backendProcess.on('exit', (code, signal) => {
            if (!quitting) {
                if (!settled) {
                    const reason = backendStderr.trim() || `code ${code}, signal ${signal}`;
                    done(reject, new Error(`Backend exited early before port 5000 was ready (${reason})`));
                } else if (code !== 0) console.error('Backend exited with code', code);
            }
        });
        backendProcess.on('error', err => done(reject, err));
        waitPort(5000).then(() => done(resolve)).catch(err => done(reject, err));
    });
}

function startStaticServer() {
    const index = path.join(frontendDist, 'index.html');
    if (!fs.existsSync(index)) throw new Error('frontend/dist/index.html missing — run "npm run build" in frontend');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };
    staticServer = http.createServer((req, res) => {
        let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        if (urlPath === '/') urlPath = '/index.html';
        const filePath = path.join(frontendDist, path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, ''));
        if (!filePath.startsWith(frontendDist)) { res.writeHead(403); return res.end('Forbidden'); }
        fs.readFile(filePath, (err, data) => {
            if (err) {
                fs.readFile(index, (e2, html) => {
                    if (e2) { res.writeHead(404); return res.end('Not found'); }
                    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html);
                });
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
            res.end(data);
        });
    });
    return new Promise(resolve => staticServer.listen(5173, '127.0.0.1', resolve));
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280, height: 800, show: false,
        title: 'KOLOMPURE-PHOTOBOOTH',
        icon: path.join(__dirname, '../frontend/public/Logo.png'),
        webPreferences: { nodeIntegration: false, contextIsolation: true }
    });
    mainWindow.loadURL('http://127.0.0.1:5173/');
    mainWindow.once('ready-to-show', () => { mainWindow.show(); });
    mainWindow.on('page-title-updated', (e) => e.preventDefault());
    mainWindow.on('closed', () => { mainWindow = null; });
}

async function bootstrap() {
    ensureDirs();
    await startBackend();
    await startStaticServer();
    createWindow();
}

app.whenReady().then(bootstrap).catch(err => {
    console.error('Bootstrap failed:', err);
    const detail = [err && err.message ? err.message : String(err), backendStderr.trim()].filter(Boolean).join('\n\n');
    dialog.showErrorBox('Startup error', detail);
    app.exit(1);
});

app.on('before-quit', () => { quitting = true; });

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
    if (staticServer) staticServer.close();
    if (backendProcess) {
        backendProcess.kill();
        backendProcess = null;
    }
});

ipcMain.handle('restart-backend', async () => {
    if (backendProcess) backendProcess.kill();
    await startBackend();
    return { ok: true };
});
