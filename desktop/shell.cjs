const { app, BrowserWindow, ipcMain, Notification, shell } = require("electron");
const { spawn } = require("node:child_process");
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

function plainPath(value) {
  return typeof value === "string" && value.length > 0 && value.length < 400 && !/[\0\r\n"&|%<>^$`;]/.test(value);
}

function windowsInstalled() {
  return process.platform === "win32" && fs.existsSync(path.join(path.dirname(process.execPath), "Uninstall Smooth Orion.exe"));
}

function sameAppPackage(target) {
  if (process.platform !== "win32" || !windowsInstalled()) return target;
  const parsed = new URL(target);
  const name = path.basename(parsed.pathname);
  const exe = name.replace(/^Smooth-Orion-windows-(\d+\.\d+\.\d+)\.zip$/, "Smooth-Orion-windows-x64-$1.exe");
  if (exe === name) return target;
  parsed.pathname = parsed.pathname.slice(0, -name.length) + exe;
  const next = parsed.href;
  return officialRelease(next) ? next : target;
}

function macBundle() {
  const marker = ".app/Contents/MacOS/";
  const index = process.execPath.indexOf(marker);
  if (index < 0) return "";
  return process.execPath.slice(0, index + 4);
}

function writeRestart(file, body) {
  fs.writeFileSync(file, body, { mode: 0o700 });
}

function handOff(command, args) {
  const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  report({ progress: 100, log: "The update is installed. Smooth Orion is restarting.", done: true });
  setTimeout(() => app.quit(), 400);
}

function stageRestart(dest) {
  const updates = path.dirname(dest);
  if (process.platform === "win32" && dest.toLowerCase().endsWith(".exe") && windowsInstalled()) {
    const installDir = path.dirname(process.execPath);
    if (!plainPath(dest) || !plainPath(installDir) || !plainPath(process.execPath)) {
      throw new Error("The update could not be applied in place.");
    }
    const script = path.join(updates, "restart.bat");
    writeRestart(script, [
      "@echo off",
      `set WAIT=${process.pid}`,
      ":loop",
      "tasklist /FI \"PID eq %WAIT%\" | find \"%WAIT%\" >nul",
      "if %ERRORLEVEL%==0 (",
      "  timeout /t 1 /nobreak >nul",
      "  goto loop",
      ")",
      `"${dest}" /S`,
      `start "" "${process.execPath}"`,
      "",
    ].join("\r\n"));
    handOff("cmd.exe", ["/d", "/c", script]);
    return;
  }
  if (process.platform === "win32") {
    const installDir = path.dirname(process.execPath);
    if (!plainPath(dest) || !plainPath(installDir) || !plainPath(process.execPath)) {
      throw new Error("The update could not be applied in place.");
    }
    const script = path.join(updates, "restart.ps1");
    writeRestart(script, [
      "$ErrorActionPreference = 'Stop'",
      `$wait = ${process.pid}`,
      "while (Get-Process -Id $wait -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 400 }",
      `$stage = Join-Path $env:TEMP 'orion-stage'`,
      "if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }",
      "New-Item -ItemType Directory -Path $stage | Out-Null",
      `Expand-Archive -LiteralPath '${dest}' -DestinationPath $stage -Force`,
      "$root = $stage",
      "$exe = Get-ChildItem -LiteralPath $stage -Filter *.exe -Recurse | Where-Object { $_.Name -notlike 'Uninstall*' } | Select-Object -First 1",
      "if ($exe -and $exe.DirectoryName -ne $stage) { $root = $exe.DirectoryName }",
      `Copy-Item -Path (Join-Path $root '*') -Destination '${installDir}' -Recurse -Force`,
      `Start-Process -FilePath '${process.execPath}'`,
      "",
    ].join("\r\n"));
    handOff("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script]);
    return;
  }
  if (process.platform === "darwin") {
    const current = macBundle();
    const parent = current ? path.dirname(current) : "";
    let writable = false;
    try {
      if (parent) fs.accessSync(parent, fs.constants.W_OK);
      writable = Boolean(parent);
    } catch {
      writable = false;
    }
    const target = writable ? current : path.join("/Applications", path.basename(current || "SmoothOrion.app"));
    if (!plainPath(dest) || !plainPath(target)) throw new Error("The update could not be applied in place.");
    const script = path.join(updates, "restart.sh");
    writeRestart(script, [
      "#!/bin/sh",
      "set -e",
      `pid=${process.pid}`,
      `pkg='${dest}'`,
      `target='${target}'`,
      "while kill -0 \"$pid\" 2>/dev/null; do sleep 0.4; done",
      "stage=$(mktemp -d)",
      "ditto -x -k \"$pkg\" \"$stage\"",
      "app=$(find \"$stage\" -name '*.app' -maxdepth 3 -print -quit)",
      "test -n \"$app\"",
      "rm -rf \"$target\"",
      "ditto \"$app\" \"$target\"",
      "xattr -dr com.apple.quarantine \"$target\" 2>/dev/null || true",
      "open \"$target\"",
      "",
    ].join("\n"));
    handOff("/bin/sh", [script]);
    return;
  }
  throw new Error("This system cannot apply the update in place.");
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
      const requested = String(url || "");
      const target = officialRelease(requested) ? sameAppPackage(requested) : "";
      if (!target || !officialRelease(target)) {
        report({ progress: 100, log: "That download is not a Smooth Orion release.", error: true, done: true });
        return;
      }
      const name = path.basename(new URL(target).pathname);
      const dir = path.join(app.getPath("userData"), "updates");
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, name);
      report({ progress: 8, log: "Downloading the update." });
      downloadOfficial(target, dest, (progress) => report({ progress, log: "Downloading the update." }))
        .then(() => {
          report({ progress: 92, log: "Installing the update into this app." });
          stageRestart(dest);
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
