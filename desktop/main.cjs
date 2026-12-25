const { app, BrowserWindow, ipcMain, nativeImage, safeStorage } = require("electron");
const { attachIdentity, attachSession } = require("./identity-store.cjs");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const port = 4317;
let server;
let window;

function bundleRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, "orion") : path.join(__dirname, "bundle");
}

function nodeBinary(root) {
  return process.platform === "win32" ? path.join(root, "node.exe") : path.join(root, "node");
}

function sessionSecret() {
  const file = path.join(app.getPath("userData"), "session-secret.bin");
  const legacy = path.join(app.getPath("userData"), "session-secret");
  if (safeStorage.isEncryptionAvailable() && fs.existsSync(file)) {
    const opened = safeStorage.decryptString(fs.readFileSync(file));
    if (opened.length < 16) throw new Error("The desktop session secret cannot be read.");
    return opened;
  }
  const plain = fs.existsSync(legacy) ? fs.readFileSync(legacy, "utf8").trim() : "";
  const next = plain.length >= 16 ? plain : crypto.randomBytes(32).toString("hex");
  if (!safeStorage.isEncryptionAvailable()) return next;
  const sealed = safeStorage.encryptString(next);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, sealed, { mode: 0o600 });
  if (safeStorage.decryptString(fs.readFileSync(tmp)) !== next) {
    fs.rmSync(tmp, { force: true });
    throw new Error("The desktop session secret cannot be saved.");
  }
  fs.renameSync(tmp, file);
  if (plain) fs.rmSync(legacy, { force: true });
  return next;
}

function startServer() {
  const root = bundleRoot();
  const binary = nodeBinary(root);
  server = spawn(binary, ["server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      SESSION_SECRET: sessionSecret(),
      DATABASE_PATH: path.join(app.getPath("userData"), "kodai.sqlite"),
    },
  });
  server.stdout?.on("data", (chunk) => process.stdout.write(chunk));
  server.stderr?.on("data", (chunk) => process.stderr.write(chunk));
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      fetch(`http://127.0.0.1:${port}/`)
        .then((response) => {
          if (response.status < 500) {
            clearInterval(timer);
            resolve();
          }
        })
        .catch(() => {
          if (tries > 80) {
            clearInterval(timer);
            reject(new Error("Smooth Orion did not start"));
          }
        });
    }, 250);
  });
}

function pageAllowed(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port === String(port);
  } catch {
    return false;
  }
}

function own(event) {
  try {
    return pageAllowed(event.senderFrame?.url || event.sender.getURL());
  } catch {
    return false;
  }
}

async function open() {
  startServer();
  await waitForServer();
  const icon = path.join(__dirname, "..", "build", "icon.png");
  window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1280,
    minHeight: 800,
    title: "Smooth Orion",
    backgroundColor: "#07131c",
    icon: fs.existsSync(icon) ? nativeImage.createFromPath(icon) : undefined,
    webPreferences: {
      preload: path.join(__dirname, "identity-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  const stay = (event, target) => {
    if (!pageAllowed(target)) event.preventDefault();
  };
  window.webContents.on("will-navigate", stay);
  window.webContents.on("will-redirect", stay);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.session.setPermissionRequestHandler((contents, permission, callback) => {
    callback(pageAllowed(contents.getURL()) && (permission === "media" || permission === "notifications" || permission === "fullscreen"));
  });
  window.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const headers = details.responseHeaders || {};
    headers["Content-Security-Policy"] = ["default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self' https: wss: ws:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"];
    callback({ responseHeaders: headers });
  });
  await window.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
  attachIdentity(ipcMain, app, safeStorage, own);
  attachSession(ipcMain, app, safeStorage, own);
  void open().catch((error) => {
    console.error(error);
    app.quit();
  });
});

app.on("window-all-closed", () => {
  if (server) server.kill();
  app.quit();
});

app.on("before-quit", () => {
  if (server) server.kill();
});
