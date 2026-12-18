const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("OrionIdentity", {
  load: () => ipcRenderer.invoke("orion-identity-load"),
  mint: () => ipcRenderer.invoke("orion-identity-mint"),
  save: (payload) => ipcRenderer.invoke("orion-identity-save", payload),
  open: (text) => ipcRenderer.invoke("orion-identity-open", String(text || "")),
  kem: (op, hex) => ipcRenderer.invoke("orion-identity-kem", op, String(hex || "")),
  recoveryLoad: () => ipcRenderer.invoke("orion-recovery-load"),
  recoverySave: (value) => ipcRenderer.invoke("orion-recovery-save", String(value || "")),
});

const platform = process.platform === "win32" ? "windows" : process.arch === "arm64" ? "mac-arm64" : "mac-x64";

contextBridge.exposeInMainWorld("SmoothOrion", {
  platform: () => platform,
  version: () => ipcRenderer.sendSync("orion-version"),
  openUrl: (url) => { ipcRenderer.send("orion-open", String(url || "")); },
  beginInstall: (url) => { ipcRenderer.send("orion-install", String(url || "")); },
  downloadUpdate: (tag) => { ipcRenderer.send("orion-update-download", String(tag || "")); },
  restartToUpdate: () => { ipcRenderer.send("orion-update-restart"); },
  notify: (title, body) => { ipcRenderer.send("orion-notify", String(title || ""), String(body || "")); },
  setThreadOpen: () => {},
  setWide: (on) => { ipcRenderer.send("orion-wide", Boolean(on)); },
  httpGet: (url) => ipcRenderer.invoke("orion-get", String(url || "")),
  httpPost: (url, body, contentType, authorization, apiKey) => ipcRenderer.invoke("orion-post", {
    url: String(url || ""),
    body: String(body || ""),
    contentType: String(contentType || ""),
    authorization: String(authorization || ""),
    apiKey: String(apiKey || ""),
    b64: false,
  }),
  sessionLoad: () => ipcRenderer.invoke("orion-session-load"),
  sessionSave: (body) => ipcRenderer.invoke("orion-session-save", String(body || "")),
  httpPostB64: (url, body, contentType, authorization, apiKey) => ipcRenderer.invoke("orion-post", {
    url: String(url || ""),
    body: String(body || ""),
    contentType: String(contentType || ""),
    authorization: String(authorization || ""),
    apiKey: String(apiKey || ""),
    b64: true,
  }),
});
