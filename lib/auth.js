"use strict";

/**
 * Koneksi Claude memakai perintah resmi CLI `claude auth *` dari paket
 * @anthropic-ai/claude-code (dependency lokal proyek). Bot tidak membuat
 * OAuth sendiri, tidak membaca/menyimpan token, dan tidak meneruskan
 * ANTHROPIC_API_KEY — yang dipakai adalah akun yang login di mesin ini.
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { cleanEnv, config } = require("./config");

/**
 * Bangun perintah CLI `claude` dari paket @anthropic-ai/claude-code.
 * Postinstall paket itu menyalin binary native platform ke bin/claude.exe;
 * bila install script tersebut belum jalan (stub kecil), fallback resmi
 * paketnya adalah `node cli-wrapper.cjs` yang mencari binary yang sama.
 * Terakhir: `claude` dari PATH.
 */
function claudeCommand(args) {
  const pkgDir = path.join(config.projectRoot, "node_modules", "@anthropic-ai", "claude-code");
  const exeNames = process.platform === "win32" ? ["claude.exe", "claude"] : ["claude", "claude.exe"];
  for (const name of exeNames) {
    const exe = path.join(pkgDir, "bin", name);
    try {
      if (fs.existsSync(exe) && fs.statSync(exe).size > 4096) return [exe, args];
    } catch {
      /* lanjut */
    }
  }
  const wrapper = path.join(pkgDir, "cli-wrapper.cjs");
  if (fs.existsSync(wrapper)) return [process.execPath, [wrapper, ...args]];
  const cliJs = path.join(pkgDir, "cli.js");
  if (fs.existsSync(cliJs)) return [process.execPath, [cliJs, ...args]];
  return ["claude", args];
}

function claudeExecutable() {
  const [command, commandArgs] = claudeCommand([]);
  return commandArgs.length ? `${command} ${commandArgs[0]}` : command;
}

function runClaudeAuth(args, inherit) {
  const [command, commandArgs] = claudeCommand(args);
  const result = spawnSync(command, commandArgs, {
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    env: cleanEnv(),
  });
  return result;
}

/** Jalankan `claude auth login`. stdio inherit agar browser login resmi terbuka. */
function connectClaude() {
  const result = runClaudeAuth(["auth", "login"], true);
  return { code: result.status ?? 1, error: result.error?.message };
}

/** Jalankan `claude auth logout`. */
function disconnectClaude() {
  const result = runClaudeAuth(["auth", "logout"], true);
  return { code: result.status ?? 1, error: result.error?.message };
}

/**
 * Jalankan `claude auth status` dan tafsirkan hasilnya tanpa membaca token apa pun.
 * Mengembalikan { loggedIn: boolean|null, info: object|null, raw: string, code }.
 * loggedIn=null berarti format output tidak dikenali — pemanggil menampilkan raw.
 */
function authStatus() {
  const result = runClaudeAuth(["auth", "status"], false);
  const raw = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  let loggedIn = null;
  let info = null;
  try {
    info = JSON.parse(raw);
  } catch {
    info = null;
  }
  if (info && typeof info === "object") {
    if (typeof info.loggedIn === "boolean") loggedIn = info.loggedIn;
    else if (typeof info.isLoggedIn === "boolean") loggedIn = info.isLoggedIn;
    else if (typeof info.authenticated === "boolean") loggedIn = info.authenticated;
    else if (typeof info.logged_in === "boolean") loggedIn = info.logged_in;
    else if (info.email || info.user || info.account) loggedIn = true;
  }
  if (loggedIn === null && raw) {
    const lower = raw.toLowerCase();
    if (/not logged in|belum login|tidak terhubung|logged out/.test(lower)) loggedIn = false;
    else if (/logged in|terhubung/.test(lower)) loggedIn = true;
  }
  if (loggedIn === null && result.status === 0 && raw) loggedIn = true;
  if (loggedIn === null && result.status !== 0) loggedIn = false;
  return { loggedIn, info, raw, code: result.status ?? 1, error: result.error?.message };
}

module.exports = { connectClaude, disconnectClaude, authStatus, claudeExecutable };
