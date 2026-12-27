const assert = require("node:assert/strict");
const test = require("node:test");
const electronShell = require("./electron-shell.cjs");
const { windowsRestartScript } = require("./windows-restart.cjs");

test("Windows update handoff waits for the app, installs the verified update, then relaunches it", () => {
  const script = windowsRestartScript(
    123,
    "C:\\Users\\Test\\AppData\\Roaming\\Smooth Orion\\updates\\Smooth-Orion.exe",
    "C:\\Users\\Test\\AppData\\Local\\Programs\\Smooth Orion\\SmoothOrion.exe",
  );
  const wait = script.indexOf("tasklist");
  const install = script.indexOf('"C:\\Users\\Test\\AppData\\Roaming\\Smooth Orion\\updates\\Smooth-Orion.exe" --updated /S');
  const relaunch = script.indexOf('start "" "C:\\Users\\Test\\AppData\\Local\\Programs\\Smooth Orion\\SmoothOrion.exe"');

  assert.ok(wait >= 0);
  assert.ok(install > wait);
  assert.ok(relaunch > install);
});

test("desktop packaging includes the Windows restart helper", () => {
  assert.ok(electronShell.files.includes("desktop/windows-restart.cjs"));
});
