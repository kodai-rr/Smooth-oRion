function windowsRestartScript(pid, installer, executable) {
  return [
    "@echo off",
    `set WAIT=${pid}`,
    ":loop",
    "tasklist /FI \"PID eq %WAIT%\" | find \"%WAIT%\" >nul",
    "if %ERRORLEVEL%==0 (",
    "  timeout /t 1 /nobreak >nul",
    "  goto loop",
    ")",
    `"${installer}" --updated /S`,
    `start "" "${executable}"`,
    "",
  ].join("\r\n");
}

module.exports = { windowsRestartScript };
