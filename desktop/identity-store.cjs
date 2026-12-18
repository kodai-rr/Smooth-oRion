const fs = require("node:fs");
const path = require("node:path");
const { keygen, valid, sealAddresses, openAddresses, kem } = require("./address-seal.cjs");

function attachIdentity(ipcMain, app, safeStorage, own) {
  const file = () => path.join(app.getPath("userData"), "identity-vault.bin");
  const recoveryFile = () => path.join(app.getPath("userData"), "recovery-vault.bin");
  let held = null;

  function readSealed(target) {
    if (!safeStorage.isEncryptionAvailable()) return fs.existsSync(target) ? null : "";
    if (!fs.existsSync(target)) return "";
    try {
      return safeStorage.decryptString(fs.readFileSync(target));
    } catch {
      return null;
    }
  }

  function writeSealed(target, body) {
    if (!safeStorage.isEncryptionAvailable() || readSealed(target) === null) return false;
    let sealed;
    try {
      sealed = safeStorage.encryptString(body);
    } catch {
      return false;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, sealed, { mode: 0o600 });
    try {
      if (safeStorage.decryptString(fs.readFileSync(tmp)) !== body) {
        fs.rmSync(tmp, { force: true });
        return false;
      }
      fs.renameSync(tmp, target);
      return true;
    } catch {
      fs.rmSync(tmp, { force: true });
      return false;
    }
  }

  function remember() {
    const raw = readSealed(file());
    if (raw === null) return { ok: false };
    if (!raw) return { ok: true, empty: true, unsupported: !safeStorage.isEncryptionAvailable() };
    try {
      const parsed = JSON.parse(raw);
      if (!valid(parsed?.sk, parsed?.pk)) return { ok: false };
      held = { sk: parsed.sk, pk: parsed.pk };
      return { ok: true, pk: parsed.pk };
    } catch {
      return { ok: false };
    }
  }

  ipcMain.handle("orion-identity-load", (event) => (own(event) ? remember() : { ok: false }));

  ipcMain.handle("orion-identity-mint", (event) => {
    if (!own(event)) return { ok: false };
    const current = remember();
    if (!current.ok || !current.empty) return current.ok ? { ok: true, pk: current.pk } : current;
    if (current.unsupported) return current;
    const created = keygen();
    if (!writeSealed(file(), JSON.stringify({ v: 1, sk: created.sk, pk: created.pk }))) return { ok: false };
    held = created;
    return { ok: true, pk: created.pk };
  });

  ipcMain.handle("orion-identity-save", (event, payload) => {
    if (!own(event) || !valid(payload?.sk, payload?.pk)) return { ok: false };
    const current = remember();
    if (!current.ok || current.unsupported) return { ok: false };
    if (!current.empty && current.pk !== payload.pk) return { ok: false };
    if (!current.empty) return { ok: true, pk: current.pk };
    if (!writeSealed(file(), JSON.stringify({ v: 1, sk: payload.sk, pk: payload.pk }))) return { ok: false };
    held = { sk: payload.sk, pk: payload.pk };
    return { ok: true, pk: payload.pk };
  });

  ipcMain.handle("orion-identity-open", (event, text) => {
    if (!own(event) || typeof text !== "string" || text.length > 200_000) return "";
    if (!held?.sk) remember();
    if (!held?.sk) return "";
    return openAddresses(text, held.sk);
  });

  ipcMain.handle("orion-identity-kem", (event, op, hex) => {
    if (!own(event) || (op !== "enc" && op !== "dec") || typeof hex !== "string" || hex.length > 8000) return null;
    if (!held?.sk) remember();
    if (!held?.sk) return null;
    try {
      return kem(op, hex, held.sk);
    } catch {
      return null;
    }
  });

  ipcMain.handle("orion-recovery-load", (event) => {
    if (!own(event)) return null;
    const raw = readSealed(recoveryFile());
    return typeof raw === "string" ? raw : null;
  });

  ipcMain.handle("orion-recovery-save", (event, value) => {
    if (!own(event) || typeof value !== "string" || value.length > 8000) return false;
    return writeSealed(recoveryFile(), value);
  });
}

function attachSession(ipcMain, app, safeStorage, own) {
  const file = () => path.join(app.getPath("userData"), "session-vault.bin");
  ipcMain.handle("orion-session-load", (event) => {
    if (!own(event)) return "";
    const target = file();
    if (!fs.existsSync(target)) return "";
    if (!safeStorage.isEncryptionAvailable()) return "";
    try {
      return safeStorage.decryptString(fs.readFileSync(target));
    } catch {
      return "";
    }
  });
  ipcMain.handle("orion-session-save", (event, body) => {
    if (!own(event) || typeof body !== "string" || body.length > 200_000) return "0";
    if (!safeStorage.isEncryptionAvailable()) return "0";
    const target = file();
    if (fs.existsSync(target)) {
      try {
        safeStorage.decryptString(fs.readFileSync(target));
      } catch {
        return "0";
      }
    }
    try {
      const sealed = safeStorage.encryptString(body);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = `${target}.tmp`;
      fs.writeFileSync(tmp, sealed, { mode: 0o600 });
      if (safeStorage.decryptString(fs.readFileSync(tmp)) !== body) {
        fs.rmSync(tmp, { force: true });
        return "0";
      }
      fs.renameSync(tmp, target);
      return "1";
    } catch {
      return "0";
    }
  });
}

module.exports = { attachIdentity, attachSession };
