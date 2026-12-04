const { app, BrowserWindow, nativeImage } = require("electron");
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
  const file = path.join(app.getPath("userData"), "session-secret");
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
  if (current.length >= 16) return current;
  const next = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next, { mode: 0o600 });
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

async function open() {
  startServer();
  await waitForServer();
  const icon = path.join(__dirname, "..", "build", "icon.png");
  window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: "Smooth Orion",
    backgroundColor: "#07131c",
    icon: fs.existsSync(icon) ? nativeImage.createFromPath(icon) : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  await window.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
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
