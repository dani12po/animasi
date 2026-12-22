"use strict";

const fs = require("node:fs");
const path = require("node:path");

// Muat .env bila ada, tanpa dependency dotenv (Node >= 20.12).
try {
  if (fs.existsSync(path.resolve(process.cwd(), ".env")) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(path.resolve(process.cwd(), ".env"));
  }
} catch {
  /* .env tidak valid formatnya: abaikan, pakai default */
}

// PENTING: ANTHROPIC_API_KEY tidak boleh diteruskan ke Claude.
// Yang dipakai adalah akun hasil `claude auth login` di mesin ini.
// Mode Free sama sekali tidak butuh API key maupun login: config memang
// tidak pernah mewajibkan keduanya, jadi bot bisa jalan tanpanya.
delete process.env.ANTHROPIC_API_KEY;

function intEnv(name, fallback) {
  const v = Number(process.env[name]);
  return process.env[name] && Number.isFinite(v) ? Math.trunc(v) : fallback;
}

/** Env bersih untuk semua proses Claude (SDK maupun CLI `claude auth *`). */
function cleanEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  return env;
}

const defaultRatio = process.env.DEFAULT_RATIO?.trim() === "16:9" ? "16:9" : "9:16";

const config = {
  claudeModel: process.env.CLAUDE_MODEL?.trim() || "claude-sonnet-5",
  maxTurnsChat: intEnv("MAX_TURNS_CHAT", 1),
  maxTurnsVideo: intEnv("MAX_TURNS_VIDEO", 3),
  // Video cerita desa: default 160 detik, maksimum 180 (tidak lagi 60).
  maxVideoSeconds: Math.min(intEnv("MAX_VIDEO_SECONDS", 180), 180),
  minVideoSeconds: 5,
  maxVideosPerDay: intEnv("MAX_VIDEOS_PER_DAY", 10),
  renderRetries: intEnv("RENDER_RETRIES", 2),
  chatTimeoutMs: intEnv("CHAT_TIMEOUT_MS", 120000),
  videoTimeoutMs: intEnv("VIDEO_TIMEOUT_MS", 600000),
  defaultDurationSeconds: Math.min(Math.max(intEnv("DEFAULT_DURATION_SECONDS", 160), 5), 180),
  pythonCmd: process.env.PYTHON_CMD?.trim() || null,
  defaultRatio,
  dataDir: path.resolve(process.env.DATA_DIR ?? "./data"),
  workDir: path.resolve(process.env.WORK_DIR ?? "./work"),
  outputDir: path.resolve(process.env.OUTPUT_DIR ?? "./hasil"),
  // 1 = jangan buka browser/file otomatis (mis. untuk SSH/headless/tes).
  noOpenBrowser: process.env.NO_OPEN_BROWSER === "1",
  projectRoot: path.resolve(__dirname, ".."),
};

module.exports = { config, cleanEnv, intEnv };
