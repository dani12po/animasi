"use strict";

// Menyalin teks ke clipboard OS. Dipakai Mode Free agar pengguna tinggal
// menempel prompt di claude.ai. Tidak ada otomasi browser apa pun di sini.
const { spawnSync } = require("node:child_process");

function tryRun(command, args, input) {
  try {
    const r = spawnSync(command, args, { input, encoding: "utf8" });
    return !r.error && r.status === 0;
  } catch {
    return false;
  }
}

/** @returns {{ok: boolean, method?: string, error?: string}} */
function copyToClipboard(text) {
  const data = String(text ?? "");
  if (process.platform === "win32") {
    // Baca seluruh stdin lalu Set-Clipboard -Value: bentuk `Set-Clipboard`
    // polos tidak membaca input pipeline dari proses non-interaktif.
    const psScript = "$v=[Console]::In.ReadToEnd(); Set-Clipboard -Value $v";
    if (tryRun("powershell.exe", ["-NoProfile", "-Command", psScript], data)) {
      return { ok: true, method: "PowerShell Set-Clipboard" };
    }
    if (tryRun("pwsh", ["-NoProfile", "-Command", psScript], data)) {
      return { ok: true, method: "pwsh Set-Clipboard" };
    }
    return { ok: false, error: "PowerShell tidak ditemukan/gagal. Salin manual dari work/prompt.txt." };
  }
  if (process.platform === "darwin") {
    if (tryRun("pbcopy", [], data)) return { ok: true, method: "pbcopy" };
    return { ok: false, error: "pbcopy gagal. Salin manual dari work/prompt.txt." };
  }
  // Linux: coba tool clipboard yang umum tersedia.
  const candidates = [
    ["xclip", ["-selection", "clipboard"]],
    ["wl-copy", []],
    ["xsel", ["--clipboard", "--input"]],
  ];
  for (const [cmd, args] of candidates) {
    if (tryRun(cmd, args, data)) return { ok: true, method: cmd };
  }
  return { ok: false, error: "Tidak ada xclip/wl-copy/xsel. Salin manual dari work/prompt.txt." };
}

module.exports = { copyToClipboard };
