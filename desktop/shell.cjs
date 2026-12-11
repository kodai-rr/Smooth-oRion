const { app, BrowserWindow, ipcMain, Notification, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { createShellServer, postHttps, getHttps, downloadOfficial, SHELL_PORT } = require("./serve.cjs");
const { officialRelease, studioPage } = require("./release-check.cjs");

let window;
let server;

function bundleRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, "www") : path.join(__dirname, "..", "shell", "www");
}

function own(event) {
  try {
    const page = event.senderFrame?.url || event.sender.getURL();
    return page.startsWith("http://127.0.0.1:");
  } catch {
    return false;
  }
}

function report(payload) {
  if (!window || window.isDestroyed()) return;
  const json = JSON.stringify(payload);
  void window.webContents.executeJavaScript(`window.smoothOrionUpdate&&window.smoothOrionUpdate(${json})`);
}

function openExternal(raw) {
  if (!studioPage(raw) && !officialRelease(raw)) return false;
  void shell.openExternal(raw);
  return true;
}

async function open() {
  const root = bundleRoot();
  const started = await createShellServer(root, SHELL_PORT);
  server = started.server;
  const icon = path.join(__dirname, "..", "build", "icon.png");
  window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "Smooth Orion",
    backgroundColor: "#07131c",
    icon: fs.existsSync(icon) ? icon : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) openExternal(url);
    return { action: "deny" };
  });
  window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === "media" || permission === "notifications" || permission === "fullscreen");
  });
  await window.loadURL(`http://127.0.0.1:${started.port}/`);
}

const locked = app.requestSingleInstanceLock();
if (!locked) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    ipcMain.on("orion-version", (event) => {
      event.returnValue = own(event) ? app.getVersion() : "";
    });
    ipcMain.on("orion-open", (event, url) => {
      if (own(event)) openExternal(String(url || ""));
    });
    ipcMain.on("orion-install", (event, url) => {
      if (!own(event)) return;
      const target = String(url || "");
      if (!officialRelease(target)) {
        report({ progress: 100, log: "That download is not a Smooth Orion release.", error: true, done: true });
        return;
      }
      const name = path.basename(new URL(target).pathname);
      const dir = path.join(app.getPath("userData"), "updates");
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, name);
      report({ progress: 8, log: "Downloading the official package." });
      downloadOfficial(target, dest, (progress) => report({ progress, log: "Downloading the official package." }))
        .then(() => shell.openPath(dest))
        .then((opened) => {
          if (opened) {
            report({ progress: 100, log: opened, error: true, done: true });
            return;
          }
          report({ progress: 100, log: "The official package is ready to install.", done: true });
        })
        .catch((error) => {
          const message = error instanceof Error && error.message && error.message !== "fetch failed" ? error.message : "Could not reach GitHub";
          report({ progress: 100, log: message, error: true, done: true });
        });
    });
    ipcMain.on("orion-notify", (event, title, body) => {
      if (!own(event) || !Notification.isSupported()) return;
      const safeTitle = String(title || "Chat").trim().slice(0, 80) || "Chat";
      const safeBody = String(body || "").trim().slice(0, 180);
      new Notification({ title: safeTitle, body: safeBody }).show();
    });
    ipcMain.on("orion-wide", (event, on) => {
      if (own(event) && window && !window.isDestroyed()) window.setFullScreen(Boolean(on));
    });
    ipcMain.handle("orion-get", (event, url) => {
      if (!own(event)) return "403\ntext/plain\n";
      return getHttps(String(url || ""));
    });
    ipcMain.handle("orion-post", (event, payload) => {
      if (!own(event)) return "403\ntext/plain\n";
      const body = payload && payload.b64
        ? Buffer.from(String(payload.body || ""), "base64")
        : Buffer.from(String(payload && payload.body || ""), "utf8");
      if (body.length > 2_000_000) return "400\ntext/plain\n";
      return postHttps(
        String(payload && payload.url || ""),
        body,
        String(payload && payload.contentType || ""),
        String(payload && payload.authorization || ""),
        String(payload && payload.apiKey || ""),
      );
    });
  }).then(() => open()).catch((error) => {
    console.error(error);
    app.quit();
  });
}

app.on("window-all-closed", () => {
  if (server) server.close();
  app.quit();
});

app.on("before-quit", () => {
  if (server) server.close();
});
