"use strict";

// Penghubung bot.js -> pipeline Python (tts.py/engine.html/render.py).
// Mengecek prasyarat (Python, FFmpeg, Playwright + browser) dan menjalankan
// render.py sambil meneruskan progresnya ke terminal.

const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { config } = require("./config");

const ROOT = config.projectRoot;
let pythonCache = null;
let prereqCache = null;

function pythonCandidates() {
  if (config.pythonCmd) return [[config.pythonCmd, []]];
  if (process.platform === "win32") return [["py", ["-3"]], ["python", []], ["python3", []]];
  return [["python3", []], ["python", []]];
}

function findPython() {
  if (pythonCache) return pythonCache;
  for (const [cmd, pre] of pythonCandidates()) {
    try {
      const r = spawnSync(cmd, [...pre, "--version"], { encoding: "utf8", timeout: 15000 });
      const text = `${r.stdout || ""}${r.stderr || ""}`.trim();
      if (r.status === 0 && /Python\s+\d/.test(text)) {
        pythonCache = { cmd, pre, version: text.split("\n")[0] };
        return pythonCache;
      }
    } catch {
      /* coba kandidat berikutnya */
    }
  }
  pythonCache = { cmd: null, pre: [], version: null };
  return pythonCache;
}

function checkPrerequisites() {
  if (prereqCache) return prereqCache;
  const py = findPython();
  const check = {
    python: { ok: Boolean(py.cmd), cmd: py.cmd, version: py.version },
    ffmpeg: { ok: false, version: null },
    ffprobe: { ok: false },
    playwright: { ok: false, browserOk: false, detail: null },
    missing: [],
    hints: [],
  };
  try {
    const r = spawnSync("ffmpeg", ["-version"], { encoding: "utf8", timeout: 15000 });
    if (r.status === 0) {
      check.ffmpeg.ok = true;
      check.ffmpeg.version = String(r.stdout || "").split("\n")[0] || null;
    }
  } catch { /* tidak ada */ }
  try {
    const r = spawnSync("ffprobe", ["-version"], { encoding: "utf8", timeout: 15000 });
    check.ffprobe.ok = r.status === 0;
  } catch { /* tidak ada */ }

  if (py.cmd) {
    try {
      const r = spawnSync(py.cmd, [...py.pre, "-c", "import playwright, edge_tts; print('ok')"],
        { encoding: "utf8", timeout: 60000 });
      check.playwright.ok = r.status === 0;
      if (check.playwright.ok) {
        const rb = spawnSync(py.cmd, [...py.pre, "-c",
          "from playwright.sync_api import sync_playwright\np = sync_playwright().start()\nprint(p.chromium.executable_path)\np.stop()",
        ], { encoding: "utf8", timeout: 60000 });
        const exePath = String(rb.stdout || "").trim().split("\n").filter(Boolean).pop();
        check.playwright.browserOk = rb.status === 0 && Boolean(exePath) && fs.existsSync(exePath);
        check.playwright.detail = exePath || null;
      }
    } catch { /* tidak ada */ }
  }

  if (!check.python.ok) {
    check.missing.push("Python");
    check.hints.push("Instal Python: https://www.python.org/downloads/ (Windows: centang \"Add python.exe to PATH\"), atau: winget install Python.Python.3.12");
  }
  if (!check.ffmpeg.ok || !check.ffprobe.ok) {
    check.missing.push("FFmpeg");
    check.hints.push("Instal FFmpeg: winget install Gyan.FFmpeg (menyediakan ffmpeg + ffprobe di PATH), lalu buka terminal baru.");
  }
  if (!check.playwright.ok) {
    check.missing.push("Paket Python (playwright, edge-tts)");
    check.hints.push("Instal dependensi Python: py -m pip install -r requirements.txt");
  } else if (!check.playwright.browserOk) {
    check.missing.push("Browser Playwright (Chromium)");
    check.hints.push("Instal browser Playwright: py -m playwright install chromium");
  }
  if (check.python.ok && !check.playwright.ok) {
    // hints pip di atas tetap relevan; tidak perlu dobel
  }
  check.ok = check.missing.length === 0;
  prereqCache = check;
  return check;
}

function formatPrereqReport(check, withHints = true) {
  const mark = (ok) => (ok ? "✅" : "❌");
  const lines = [
    `Python     : ${mark(check.python.ok)}${check.python.version ? " " + check.python.version : ""}`,
    `FFmpeg     : ${mark(check.ffmpeg.ok)}${check.ffmpeg.version ? " " + check.ffmpeg.version : ""}`,
    `ffprobe    : ${mark(check.ffprobe.ok)}`,
    `Playwright : ${mark(check.playwright.ok)} (paket) · browser Chromium ${mark(check.playwright.browserOk)}`,
  ];
  if (withHints && check.hints.length) {
    lines.push("", "Cara memasang yang kurang (Windows):");
    check.hints.forEach((h) => lines.push(`  - ${h}`));
  }
  return lines.join("\n");
}

/**
 * Jalankan render.py. onLine menerima setiap baris output ([TTS]/[RENDER]...).
 * Mengembalikan Promise yang resolve bila exit 0, reject berisi ekor log bila gagal.
 */
function runPipeline({ storyboardPath, outputPath, workDir, onLine, signal }) {
  const py = findPython();
  if (!py.cmd) return Promise.reject(new Error("Python tidak ditemukan. " + formatPrereqReport(checkPrerequisites())));
  const script = path.join(ROOT, "render.py");
  const args = [...py.pre, script, storyboardPath, outputPath, "--workdir", workDir];
  return new Promise((resolve, reject) => {
    const child = spawn(py.cmd, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let tail = "";
    const pushText = (text) => {
      tail = (tail + text).slice(-4000);
      if (!onLine) return;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) onLine(line.replace(/\r$/, ""));
      }
    };
    child.stdout.on("data", (d) => pushText(d.toString()));
    child.stderr.on("data", (d) => pushText(d.toString()));
    const onAbort = () => { try { child.kill(); } catch { /* ignore */ } };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    child.on("error", (e) => reject(new Error(`Gagal menjalankan pipeline Python: ${e.message}`)));
    child.on("close", (code) => {
      if (signal) signal.removeEventListener?.("abort", onAbort);
      if (code === 0) resolve();
      else reject(new Error(`Pipeline gagal (exit ${code}).\n${tail.slice(-1200)}`));
    });
  });
}

module.exports = { findPython, checkPrerequisites, formatPrereqReport, runPipeline };
