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
