"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { config } = require("./config");

const emptyUsage = () => ({ requests: 0, inputTokens: 0, outputTokens: 0, costUSD: 0 });
const todayKey = () => new Date().toISOString().slice(0, 10);
const emptyState = () => ({ history: [], usage: emptyUsage(), usageByDay: {}, videos: [] });

/**
 * Migrasi best-effort dari format state lama {users:{...}, jobs:[...]}.
 * Mengambil satu-satunya pengguna lama agar riwayat tidak hilang.
 */
function migrateOld(raw) {
  const state = emptyState();
  const firstUser = raw.users && Object.values(raw.users)[0];
  if (firstUser) {
    if (Array.isArray(firstUser.history)) state.history = firstUser.history;
    if (firstUser.usage) state.usage = { ...emptyUsage(), ...firstUser.usage };
    if (firstUser.usageByDay) state.usageByDay = firstUser.usageByDay;
  }
  if (Array.isArray(raw.jobs)) {
    state.videos = raw.jobs
      .filter((j) => j && typeof j === "object")
      .map((j) => ({
        id: j.id,
        title: (j.storyboard && j.storyboard.title) || j.prompt || "Video",
        template: j.template || (j.storyboard && j.storyboard.template) || "teks-animasi",
        durationSeconds: (j.storyboard && j.storyboard.durationSeconds) || null,
        ratio: (j.storyboard && j.storyboard.ratio) || null,
        status: j.status === "done" ? "selesai" : j.status || "gagal",
        path: j.outputPath || null,
        createdAt: j.createdAt || Date.now(),
      }));
  }
  return state;
}

class Store {
  constructor() {
    fs.mkdirSync(config.dataDir, { recursive: true });
    this.file = path.join(config.dataDir, "state.json");
    this.state = emptyState();
    if (fs.existsSync(this.file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
        if (raw && Array.isArray(raw.videos) && Array.isArray(raw.history)) {
          this.state = { ...emptyState(), ...raw };
        } else if (raw && raw.users) {
          this.state = migrateOld(raw);
          this.save();
        }
      } catch (e) {
        console.warn(`[STORE] state.json rusak, mulai baru: ${e.message}`);
      }
    }
  }

  save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf8");
    fs.renameSync(tmp, this.file);
  }

  getHistory(limit = 10) {
    return this.state.history.slice(-limit);
  }

  addHistory(role, text) {
    this.state.history.push({ role, text, ts: Date.now() });
    if (this.state.history.length > 50) this.state.history = this.state.history.slice(-50);
    this.save();
  }

  clearHistory() {
    this.state.history = [];
    this.save();
  }

  addUsage(inputTokens, outputTokens, costUSD) {
    const day = todayKey();
    if (!this.state.usageByDay[day]) this.state.usageByDay[day] = emptyUsage();
    for (const bucket of [this.state.usage, this.state.usageByDay[day]]) {
      bucket.requests += 1;
      bucket.inputTokens += inputTokens;
      bucket.outputTokens += outputTokens;
      bucket.costUSD += costUSD;
    }
    this.save();
  }

  getUsage() {
    return {
      ...this.state.usage,
      today: this.state.usageByDay[todayKey()] ?? emptyUsage(),
    };
  }

  addVideo(video) {
    this.state.videos.push({ createdAt: Date.now(), ...video });
    if (this.state.videos.length > 200) this.state.videos = this.state.videos.slice(-200);
    this.save();
  }

  listVideos() {
    return [...this.state.videos].reverse();
  }

  videosToday() {
    const start = new Date(todayKey() + "T00:00:00Z").getTime();
    return this.state.videos.filter((v) => v.createdAt >= start && v.status !== "batal").length;
  }

  /** Judul video yang sudah selesai — diisi ke {{DAFTAR_JUDUL_LAMA}} prompt berikutnya. */
  listTitles() {
    return this.state.videos.filter((v) => v.status === "selesai" && v.title).map((v) => v.title);
  }
}

module.exports = { Store };
