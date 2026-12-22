#!/usr/bin/env node
"use strict";

/**
 * Script terminal Claude + pembuat video. Jalankan: node bot.js
 * Menu: 1 Connect Claude · 2 Status · 3 Buat video · 4 Chat ·
 *       5 Riwayat video · 6 Pemakaian token · 7 Disconnect ·
 *       8 Buat video (Mode Free) · 9 Keluar
 * Koneksi memakai `claude auth login` resmi (@anthropic-ai/claude-code);
 * ANTHROPIC_API_KEY tidak diteruskan — yang dipakai akun yang login.
 * Mode Free (menu 8) tidak login & tanpa API key: prompt disalin manual
 * ke claude.ai oleh pengguna sendiri, tanpa cookie/scraping/otomasi browser.
 */

const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline/promises");
const { spawn } = require("node:child_process");

const { config } = require("./lib/config");
const { connectClaude, disconnectClaude, authStatus } = require("./lib/auth");
const { chatWithClaude, storyboardWithClaude, buildStoryboardPrompt } = require("./lib/claude");
const { Store } = require("./lib/store");
const {
  formatStoryboard, slugForFile, dateStamp,
  validateStoryboard, parseStoryboardJson, combineJawabanParts,
} = require("./lib/storyboard");
const { checkPrerequisites, formatPrereqReport, runPipeline } = require("./lib/pipeline");
const { copyToClipboard } = require("./lib/clipboard");

const store = new Store();
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
let rlClosed = false;
// Antrean baris sendiri: baris yang datang (pipe/paste) sebelum prompt
// berikutnya tidak boleh hilang — rl.question() membuang baris seperti itu.
const lineQueue = [];
let lineWaiter = null;
rl.on("line", (line) => {
  if (lineWaiter) {
    const resolve = lineWaiter;
    lineWaiter = null;
    resolve(line);
  } else {
    lineQueue.push(line);
  }
});
rl.on("close", () => {
  rlClosed = true;
  if (lineWaiter) {
    const resolve = lineWaiter;
    lineWaiter = null;
    resolve(null);
  }
});
let activeAbort = null;
process.on("SIGINT", () => {
  if (activeAbort) {
    console.log("\nMembatalkan render...");
    activeAbort.abort();
  } else {
    rl.close();
  }
});

async function ask(prompt) {
  process.stdout.write(prompt);
  if (lineQueue.length) return lineQueue.shift().trim();
  if (rlClosed) return null; // Ctrl+C / EOF
  const line = await new Promise((resolve) => {
    lineWaiter = resolve;
  });
  return line === null ? null : line.trim();
}

const pad2 = (n) => String(n).padStart(2, "0");
const fmtDate = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const fmtNum = (n) => Number(n || 0).toLocaleString("id-ID");

function printMenu() {
  console.log("");
  console.log("=".repeat(52));
  console.log("  CLAUDE VIDEO — Script Terminal");
  console.log("=".repeat(52));
  console.log("  1. Connect Claude");
  console.log("  2. Cek status koneksi");
  console.log("  3. Buat video");
  console.log("  4. Chat dengan Claude");
  console.log("  5. Riwayat video");
  console.log("  6. Lihat pemakaian token");
  console.log("  7. Disconnect");
  console.log("  8. Buat video (Mode Free)");
  console.log("  9. Keluar");
  console.log("=".repeat(52));
}

/** Tampilkan hasil `claude auth status` secara manusiawi. */
function showStatus(st) {
  if (st.info && typeof st.info === "object") {
    const rows = [];
    if (typeof st.info.loggedIn === "boolean") rows.push(`Status login : ${st.info.loggedIn ? "TERHUBUNG" : "BELUM TERHUBUNG"}`);
    else if (st.loggedIn !== null) rows.push(`Status login : ${st.loggedIn ? "TERHUBUNG" : "BELUM TERHUBUNG"}`);
    for (const [label, key] of [
      ["Email/Akun", "email"],
      ["Metode auth", "authMethod"],
      ["Provider", "apiProvider"],
      ["Organisasi", "organization"],
      ["Subscription", "subscriptionType"],
    ]) {
      if (st.info[key] !== undefined && st.info[key] !== null) rows.push(`${label.padEnd(15)}: ${st.info[key]}`);
    }
    if (rows.length) {
      console.log(rows.join("\n"));
      return;
    }
  }
  if (st.loggedIn === true) console.log("Status: TERHUBUNG.");
  else if (st.loggedIn === false) console.log("Status: BELUM TERHUBUNG. Pilih menu 1 untuk login.");
  else if (st.raw) console.log(st.raw);
  else console.log(`Tidak ada respons status (kode ${st.code}).\nPilih menu 1 untuk login.`);
}

/** Menu 1: claude auth login (browser resmi terbuka, stdio inherit). */
async function doConnect() {
  console.log("\nMembuka login Claude resmi: `claude auth login`");
  console.log("(Browser akan terbuka — selesaikan login di sana, lalu kembali ke sini.)");
  const result = connectClaude();
  if (result.error) console.log(`Gagal menjalankan claude: ${result.error}`);
  console.log("\nMengecek status koneksi...");
  const st = authStatus();
  showStatus(st);
  if (st.loggedIn !== false) console.log("✅ Connect selesai.");
  else console.log("⚠️ Belum terhubung. Coba lagi menu 1, atau cek koneksi internet Anda.");
  return st.loggedIn === true;
}

/** Menu 2. */
function doStatus() {
  console.log("\nMengecek `claude auth status`...");
  showStatus(authStatus());
  console.log("\nPrasyarat pipeline video (Python/FFmpeg/Playwright):");
  console.log(formatPrereqReport(checkPrerequisites(), false));
}

/** Menu 3 & 4 mensyaratkan sudah terhubung. */
async function ensureConnected() {
  const st = authStatus();
  if (st.loggedIn === true) return true;
  console.log("\n⚠️ Anda belum terhubung ke Claude (menu 3 dan 4 butuh koneksi).");
  showStatus(st);
  const answer = await ask("Hubungkan sekarang dengan `claude auth login`? [y/n]: ");
  if (answer === null) return false;
  if (/^(y|ya|yes|s)$/i.test(answer)) return doConnect();
  console.log("Baik, kembali ke menu. Hubungkan kapan saja lewat menu 1.");
  return false;
}

function openTarget(target) {
  if (config.noOpenBrowser) {
    console.log("(membuka otomatis dilewati: NO_OPEN_BROWSER=1)");
    return;
  }
  try {
    const opts = { detached: true, stdio: "ignore" };
    let child;
    if (process.platform === "win32") child = spawn("cmd", ["/c", "start", "", target], opts);
    else if (process.platform === "darwin") child = spawn("open", [target], opts);
    else child = spawn("xdg-open", [target], opts);
    child?.unref();
  } catch {
    /* membuka otomatis gagal bukan masalah: lokasi sudah ditampilkan */
  }
}

function openFile(filePath) {
  openTarget(filePath);
}

/** Buka URL di browser default. Hanya membuka halaman; interaksi manual oleh pengguna. */
function openBrowserUrl(url) {
  openTarget(url);
}

/** Cek prasyarat pipeline Python; tampilkan laporan + cara instal bila kurang. */
function checkPipelineOrReport() {
  console.log("\nMengecek prasyarat pipeline (Python, FFmpeg, Playwright)...");
  const check = checkPrerequisites();
  console.log(formatPrereqReport(check));
  return check.ok;
}

/** Tanya topik dan durasi; durasi kosong = default, di-clamp 5..180 detik. */
async function askTopicDuration() {
  const topik = await ask("\nTopik video: ");
  if (topik === null || !topik) {
    console.log("Dibatalkan: topik kosong.");
    return null;
  }
  const raw = await ask(
    `Durasi dalam detik [Enter = ${config.defaultDurationSeconds}, maks ${config.maxVideoSeconds}]: `
  );
  if (raw === null) return null;
  let durationSeconds = config.defaultDurationSeconds;
  if (raw !== "") {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      durationSeconds = Math.round(n);
      const clamped = Math.min(Math.max(durationSeconds, config.minVideoSeconds), config.maxVideoSeconds);
      if (clamped !== durationSeconds) {
        console.log(`Durasi di-clamp ke ${clamped} detik (batas ${config.minVideoSeconds}-${config.maxVideoSeconds}).`);
        durationSeconds = clamped;
      }
    } else {
      console.log(`Durasi "${raw}" tidak valid; dipakai default ${config.defaultDurationSeconds} detik.`);
    }
  }
  return { topik, durationSeconds };
}

/**
 * Render storyboard yang sudah disetujui lewat pipeline Python
 * (tts.py + engine.html + render.py) lalu simpan MP4 ke hasil/.
 * Dipakai bersama mode terhubung (menu 3) dan Mode Free (menu 8).
 * Mencatat judul ke riwayat; mengembalikan path akhir atau null bila gagal.
 */
async function renderAndSaveVideo(sb, jobId, dir, meta = {}) {
  const storyboardPath = path.join(dir, "storyboard.json");
  fs.writeFileSync(storyboardPath, JSON.stringify(sb, null, 2), "utf8");
  const tmpOutput = path.join(dir, "video.mp4");
  const pipelineWork = path.join(dir, "pipeline");
  const maxAttempts = 1 + config.renderRetries;
  let lastError = null;
  let actualDuration = meta.durationSeconds || null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    activeAbort = new AbortController();
    let lastPct = -1;
    try {
      console.log(`\n🎬 Merender video "${sb.judul}" (${sb.scenes.length} scene) — percobaan ${attempt}/${maxAttempts}...`);
      await runPipeline({
        storyboardPath,
        outputPath: tmpOutput,
        workDir: pipelineWork,
        signal: activeAbort.signal,
        onLine: (line) => {
          const m = line.match(/\[RENDER\] (\d+)%/);
          if (m) {
            const pct = Number(m[1]);
            if (pct !== lastPct) {
              lastPct = pct;
              const filled = Math.round((pct / 100) * 30);
              process.stdout.write(`\rRender: ${"█".repeat(filled)}${"░".repeat(30 - filled)} ${pct}%`);
            }
            return;
          }
          const dm = line.match(/total durasi ([\d.]+) detik/);
          if (dm) actualDuration = parseFloat(dm[1]);
          process.stdout.write("\n" + line + "\n");
        },
      });
      lastError = null;
      break;
    } catch (e) {
      lastError = e;
      process.stdout.write("\n");
      console.error(`⚠️ Render percobaan ${attempt} gagal: ${e.message.split("\n")[0]}`);
      if (activeAbort.signal.aborted) break; // Ctrl+C: jangan coba lagi
      if (attempt < maxAttempts) console.log("Mencoba lagi...");
    } finally {
      activeAbort = null;
    }
  }
  if (lastError) {
    console.log(`\n❌ Video gagal dibuat setelah ${maxAttempts} percobaan.`);
    store.addVideo({
      id: jobId, title: sb.judul, template: "animasi-desa-3d",
      durationSeconds: actualDuration, ratio: "9:16", sceneCount: sb.scenes.length,
      status: "gagal", path: null,
    });
    return null;
  }

  fs.mkdirSync(config.outputDir, { recursive: true });
  const fileName = `${slugForFile(sb.judul)}-${dateStamp()}.mp4`;
  const finalPath = path.join(config.outputDir, fileName);
  fs.copyFileSync(tmpOutput, finalPath);

  store.addVideo({
    id: jobId, title: sb.judul, template: "animasi-desa-3d",
    durationSeconds: actualDuration, ratio: "9:16", sceneCount: sb.scenes.length,
    status: "selesai", path: finalPath,
  });
  console.log(`\n✅ Video selesai disimpan di:`);
  console.log(`   ${finalPath}`);
  openFile(finalPath);
  return finalPath;
}

/** Menu 3: Buat video. */
async function buatVideo() {
  if (!(await ensureConnected())) return;
  if (store.videosToday() >= config.maxVideosPerDay) {
    console.log(`\n⛔ Kuota video hari ini habis (${config.maxVideosPerDay}/hari). Naikkan MAX_VIDEOS_PER_DAY di .env bila perlu.`);
    return;
  }

  if (!checkPipelineOrReport()) return;
  const td = await askTopicDuration();
  if (!td) return;
  const description = td.topik;
  const durationSeconds = td.durationSeconds;

  const jobId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const dir = path.join(config.workDir, jobId);
  fs.mkdirSync(dir, { recursive: true });

  let props = null;
  let validation = null;
  let revision = null;
  let revisions = 0;
  // Langkah 1–3: storyboard -> tampilkan -> [s]etuju / [u]bah / [b]atal
  while (true) {
    if (rlClosed) return;
    console.log("\nClaude menyusun storyboard...");
    try {
      const result = await storyboardWithClaude(description, dir, {
        durationSeconds,
        judulTerpakai: store.listTitles(),
        revision,
      });
      props = result.storyboard;
      validation = result.validation;
      store.addUsage(result.usage.inputTokens, result.usage.outputTokens, result.usage.costUSD);
    } catch (e) {
      console.error(`\n❌ Storyboard gagal dibuat: ${e.message}`);
      store.addVideo({ id: jobId, title: description.slice(0, 60), template: "-", status: "gagal", path: null });
      return;
    }
    console.log("\n" + formatStoryboard(props, validation));
    const choice = await ask("Pilih: [s] setuju, [u] ubah dengan catatan, [b] batal: ");
    if (choice === null) return;
    const c = choice.toLowerCase();
    if (c === "s" || c === "setuju") break;
    if (c === "b" || c === "batal") {
      console.log("❌ Pembuatan video dibatalkan.");
      store.addVideo({
        id: jobId, title: props.judul, template: "animasi-desa-3d",
        durationSeconds: validation ? Math.round(validation.estimatedSeconds) : null,
        ratio: "9:16", sceneCount: props.scenes.length, status: "batal", path: null,
      });
      return;
    }
    if (c === "u" || c === "ubah") {
      if (revisions >= 10) {
        console.log("⚠️ Batas revisi storyboard tercapai. Silakan mulai lagi dari menu 3.");
        return;
      }
      const note = await ask("Catatan perubahan yang diinginkan: ");
      if (note === null || !note) {
        console.log("Perubahan dibatalkan, storyboard tetap.");
        continue;
      }
      revisions += 1;
      revision = { note, previousProps: props };
      continue;
    }
    console.log("Pilihan tidak dikenal. Ketik s, u, atau b.");
  }

  // Langkah 4–5: pipeline Python menulis storyboard.json, render, simpan ke hasil/.
  await renderAndSaveVideo(props, jobId, dir, { durationSeconds: validation ? Math.round(validation.estimatedSeconds) : null });
}

const CLAUDE_AI_NEW_URL = "https://claude.ai/new";

/**
 * Tampilkan prompt storyboard Mode Free, simpan ke work/prompt.txt,
 * salin ke clipboard, lalu buka https://claude.ai/new di browser.
 * Pengguna sendiri yang menempel prompt dan menyalin jawabannya —
 * script tidak mengakses claude.ai secara otomatis (tanpa cookie,
 * scraping, atau otomasi browser).
 */
function presentModeFreePrompt(promptText, promptPath) {
  fs.mkdirSync(path.dirname(promptPath), { recursive: true });
  fs.writeFileSync(promptPath, promptText, "utf8");
  console.log("\n--- Prompt storyboard (Mode Free) ---");
  console.log(promptText);
  console.log("--- akhir prompt ---");
  const cb = copyToClipboard(promptText);
  if (cb.ok) console.log(`✅ Prompt tersalin ke clipboard (${cb.method}).`);
  else console.log(`⚠️ Clipboard gagal (${cb.error}) — salin manual dari file di bawah.`);
  console.log(`💾 Prompt juga disimpan di: ${promptPath}`);
  console.log("\nLangkah Anda di browser:");
  console.log("  1. Tempel (Ctrl+V) prompt di atas ke kotak chat claude.ai, lalu kirim.");
  console.log("  2. Salin seluruh jawaban JSON dari claude.ai.");
  console.log(`  3. Simpan jawaban itu ke file: ${path.join(config.workDir, "jawaban.json")}`);
  console.log("     Bila jawaban terpotong, simpan sambungannya ke jawaban2.json,");
  console.log("     jawaban3.json, dst. — atau tempel potongannya di prompt terminal.");
  console.log("  4. Kembali ke terminal ini, lalu tekan Enter.");
  openBrowserUrl(CLAUDE_AI_NEW_URL);
}

/** Baca work/jawaban.json, jawaban2.json, jawaban3.json, ... beserta tanda tangannya. */
function readJawabanFiles(workDir) {
  let names = [];
  try {
    names = fs.readdirSync(workDir);
  } catch {
    return { parts: [], signature: "" };
  }
  const matched = names
    .map((n) => {
      const m = n.match(/^jawaban(\d*)\.json$/i);
      return m ? { name: n, num: m[1] === "" ? 1 : Number(m[1]) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.num - b.num);
  const parts = [];
  const sigParts = [];
  for (const { name } of matched) {
    const full = path.join(workDir, name);
    try {
      const st = fs.statSync(full);
      sigParts.push(`${name}:${st.size}:${st.mtimeMs}`);
      parts.push(fs.readFileSync(full, "utf8"));
    } catch {
      /* abaikan file yang gagal dibaca */
    }
  }
  return { parts, signature: sigParts.join("|") };
}

/**
 * Tunggu jawaban Mode Free dan validasi JSON-nya.
 * Mendukung jawaban terpotong dalam beberapa bagian:
 *  - simpan sambungan ke work/jawaban2.json, jawaban3.json, dst. lalu Enter, atau
 *  - tempel potongan lanjutan langsung sebagai jawaban prompt terminal.
 * JSON rusak dijelaskan salahnya; pengguna memperbaiki file / menambah potongan,
 * sampai valid atau mengetik "batal". Mengembalikan objek storyboard mentah.
 */
async function waitForValidJawaban(jawabanPath) {
  const workDir = path.dirname(jawabanPath);
  let fileParts = [];
  let pastedParts = [];
  let lastSignature = null;
  while (true) {
    if (rlClosed) return null;
    const input = await ask(
      `\nEnter = baca ${jawabanPath} (+ jawaban2.json dst.) · tempel sambungan di sini · ketik "batal": `
    );
    if (input === null) return null;
    if (input.toLowerCase() === "batal") return null;
    if (input === "") {
      const read = readJawabanFiles(workDir);
      if (read.signature !== lastSignature) {
        pastedParts = []; // file berubah: potongan tempel lama tidak lagi relevan
        lastSignature = read.signature;
      }
      fileParts = read.parts;
      if (!fileParts.length && !pastedParts.length) {
        console.log(`❌ Belum ada file jawaban di ${workDir}. Simpan jawaban JSON dari claude.ai ke ${jawabanPath} dulu, lalu Enter lagi.`);
        continue;
      }
    } else {
      pastedParts.push(input);
    }
    const combined = combineJawabanParts([...fileParts, ...pastedParts]);
    try {
      fs.writeFileSync(path.join(workDir, "jawaban-gabungan.json"), combined, "utf8");
    } catch { /* gabungan hanya alat bantu periksa */ }
    try {
      return parseStoryboardJson(combined);
    } catch (e) {
      console.log(`\n❌ Jawaban belum valid:`);
      console.log(`   ${e.message}`);
      console.log("   Bila jawaban terpotong: simpan sambungannya ke jawaban2.json/jawaban3.json lalu Enter,");
      console.log("   atau tempel potongan lanjutan berikutnya di prompt ini. Bila tidak, perbaiki file jawabannya.");
      continue;
    }
  }
}

/**
 * Menu 8: Buat video (Mode Free) — tanpa login, tanpa API key.
 * Prompt dikerjakan manual oleh pengguna di claude.ai; validasi,
 * persetujuan, render, dan penyimpanan MP4 tetap oleh script ini.
 */
async function buatVideoModeFree() {
  console.log("\n--- Buat video (Mode Free) ---");
  console.log("Mode ini tidak login dan tidak memakai API key. Anda yang menempel");
  console.log("prompt ke claude.ai dan menyalin jawabannya — script tidak");
  console.log("mengakses claude.ai secara otomatis.");
  if (store.videosToday() >= config.maxVideosPerDay) {
    console.log(`\n⛔ Kuota video hari ini habis (${config.maxVideosPerDay}/hari). Naikkan MAX_VIDEOS_PER_DAY di .env bila perlu.`);
    return;
  }

  if (!checkPipelineOrReport()) return;
  const td = await askTopicDuration();
  if (!td) return;
  const description = td.topik;
  const durationSeconds = td.durationSeconds;

  const jobId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const dir = path.join(config.workDir, jobId);
  fs.mkdirSync(dir, { recursive: true });
  const promptPath = path.join(config.workDir, "prompt.txt");
  const jawabanPath = path.join(config.workDir, "jawaban.json");

  let props = null;
  let validation = null;
  let revision = null;
  let revisions = 0;
  // Langkah 2–5 Mode Free, dengan putaran revisi [u] bila diminta.
  while (true) {
    if (rlClosed) return;
    const promptText = buildStoryboardPrompt(description, {
      durationSeconds,
      judulTerpakai: store.listTitles(),
      revision,
    });
    presentModeFreePrompt(promptText, promptPath);

    let parsed = await waitForValidJawaban(jawabanPath);
    if (parsed === null) {
      console.log("❌ Pembuatan video Mode Free dibatalkan.");
      store.addVideo({ id: jobId, title: description.slice(0, 60), template: "-", status: "batal", path: null });
      return;
    }
    validation = validateStoryboard(parsed);
    while (validation.errors.length) {
      console.log("\n❌ Storyboard belum valid:\n- " + validation.errors.join("\n- "));
      console.log("Perbaiki work/jawaban*.json (atau tempel sambungan yang benar), lalu Enter lagi di prompt berikutnya.");
      parsed = await waitForValidJawaban(jawabanPath);
      if (parsed === null) {
        console.log("❌ Pembuatan video Mode Free dibatalkan.");
        store.addVideo({ id: jobId, title: description.slice(0, 60), template: "-", status: "batal", path: null });
        return;
      }
      validation = validateStoryboard(parsed);
    }
    props = validation.storyboard;

    console.log("\n" + formatStoryboard(props, validation));
    let action = null;
    while (action === null) {
      const choice = await ask("Pilih: [s] setuju, [u] ubah dengan catatan, [b] batal: ");
      if (choice === null) return;
      const c = choice.toLowerCase();
      if (c === "s" || c === "setuju") action = "s";
      else if (c === "b" || c === "batal") action = "b";
      else if (c === "u" || c === "ubah") action = "u";
      else console.log("Pilihan tidak dikenal. Ketik s, u, atau b.");
    }
    if (action === "s") break;
    if (action === "b") {
      console.log("❌ Pembuatan video dibatalkan.");
      store.addVideo({
        id: jobId, title: props.judul, template: "animasi-desa-3d",
        durationSeconds: Math.round(validation.estimatedSeconds),
        ratio: "9:16", sceneCount: props.scenes.length, status: "batal", path: null,
      });
      return;
    }
    // action === "u": putaran prompt baru berisi catatan perubahan.
    if (revisions >= 10) {
      console.log("⚠️ Batas revisi storyboard tercapai. Silakan mulai lagi dari menu 8.");
      return;
    }
    const note = await ask("Catatan perubahan yang diinginkan: ");
    if (note === null || !note) {
      console.log("Perubahan dibatalkan, lanjut dengan storyboard terakhir saja.");
      break;
    }
    revisions += 1;
    revision = { note, previousProps: props };
  }

  await renderAndSaveVideo(props, jobId, dir, { durationSeconds: Math.round(validation.estimatedSeconds) });
}

/** Menu 4: Chat dengan Claude. */
async function chatLoop() {
  if (!(await ensureConnected())) return;
  const cwd = path.join(config.workDir, "chat");
  fs.mkdirSync(cwd, { recursive: true });
  console.log("\n--- Chat dengan Claude ---");
  console.log("(ketik /menu untuk kembali, /reset untuk menghapus riwayat chat)");
  while (true) {
    const text = await ask("\nKamu: ");
    if (text === null || text === "/menu") return;
    if (!text) continue;
    if (text === "/reset") {
      store.clearHistory();
      console.log("Riwayat chat dihapus.");
      continue;
    }
    console.log("Claude mengetik...");
    try {
      const { text: answer, usage } = await chatWithClaude(store.getHistory(10), text, cwd);
      store.addHistory("user", text);
      store.addHistory("assistant", answer);
      store.addUsage(usage.inputTokens, usage.outputTokens, usage.costUSD);
      process.stdout.write("\r");
      console.log(`\nClaude: ${answer}\n`);
    } catch (e) {
      console.error(`\n❌ Claude gagal menjawab: ${e.message}`);
    }
  }
}

/** Menu 5. */
function doHistory() {
  const videos = store.listVideos();
  console.log("\n--- Riwayat video ---");
  if (!videos.length) {
    console.log("Belum ada video. Buat lewat menu 3 atau 8.");
    return;
  }
  videos.slice(0, 50).forEach((v, i) => {
    const meta = [v.template, v.durationSeconds ? `${v.durationSeconds} dtk` : null, v.ratio]
      .filter(Boolean)
      .join(" · ");
    console.log(`${i + 1}. [${fmtDate(v.createdAt)}] ${v.title} — ${v.status}${meta ? ` (${meta})` : ""}`);
    if (v.path) console.log(`   ${v.path}`);
  });
}

/** Menu 6. */
function doUsage() {
  const u = store.getUsage();
  console.log("\n--- Pemakaian token ---");
  console.log(`Akun    : dari login Claude Code di mesin ini (claude auth login)`);
  console.log(`Model   : ${config.claudeModel}`);
  console.log(`Hari ini: ${fmtNum(u.today.requests)} permintaan, masuk ${fmtNum(u.today.inputTokens)} token, keluar ${fmtNum(u.today.outputTokens)} token, biaya ${Number(u.today.costUSD).toFixed(4)} USD`);
  console.log(`Total   : ${fmtNum(u.requests)} permintaan, masuk ${fmtNum(u.inputTokens)} token, keluar ${fmtNum(u.outputTokens)} token, biaya ${Number(u.costUSD).toFixed(4)} USD`);
  console.log("Catatan : pada mode login langganan, angka biaya adalah ekuivalen harga API sebagai referensi; pemotongan sebenarnya dari kuota langganan Anda.");
}

/** Menu 7. */
function doDisconnect() {
  console.log("\nMemutuskan koneksi: `claude auth logout`");
  const result = disconnectClaude();
  if (result.error) console.log(`Gagal menjalankan claude: ${result.error}`);
  console.log("\nStatus setelah disconnect:");
  showStatus(authStatus());
}

async function main() {
  console.log("Selamat datang di Claude Video (terminal).");
  console.log("Jalankan `node bot.js` lagi kapan saja untuk membuka menu ini.");
  while (!rlClosed) {
    printMenu();
    const choice = await ask("Pilih menu [1-9]: ");
    if (choice === null) break;
    switch (choice) {
      case "1":
        await doConnect();
        break;
      case "2":
        doStatus();
        break;
      case "3":
        await buatVideo();
        break;
      case "4":
        await chatLoop();
        break;
      case "5":
        doHistory();
        break;
      case "6":
        doUsage();
        break;
      case "7":
        doDisconnect();
        break;
      case "8":
        await buatVideoModeFree();
        break;
      case "9":
        console.log("\nSampai jumpa! 👋");
        rl.close();
        return;
      case "":
        break;
      default:
        console.log("Pilihan tidak dikenal. Ketik angka 1-9.");
    }
  }
}

main()
  .catch((e) => {
    console.error("\nTerjadi kesalahan:", e.message);
  })
  .finally(() => {
    if (!rlClosed) rl.close();
  });
