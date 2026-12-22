// Smoke test tanpa login Claude. Jalankan: npm run smoke
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claude-video-smoke-"));
process.env.DATA_DIR = tmp;
process.env.WORK_DIR = path.join(tmp, "work");
process.env.OUTPUT_DIR = path.join(tmp, "hasil");
process.env.ANTHROPIC_API_KEY = "sk-ant-palsu-untuk-smoke-test";
delete process.env.DEFAULT_DURATION_SECONDS;
delete process.env.MAX_VIDEO_SECONDS;

const require = createRequire(import.meta.url);
const { config, cleanEnv } = require("../lib/config.js");
assert.equal("ANTHROPIC_API_KEY" in cleanEnv(), false);
assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
assert.equal(config.defaultDurationSeconds, 160, "default durasi harus 160");
assert.equal(config.maxVideoSeconds, 180, "maksimum durasi harus 180");
assert.equal(config.videoTimeoutMs >= 600000, true);

const { validateStoryboard, parseStoryboardJson, combineJawabanParts, slugForFile, dateStamp, formatStoryboard } = require("../lib/storyboard.js");
const { Store } = require("../lib/store.js");
const { buildStoryboardPrompt } = require("../lib/claude.js");
const { authStatus } = require("../lib/auth.js");
const { checkPrerequisites, formatPrereqReport } = require("../lib/pipeline.js");

// 1) Validator format baru: contoh bebek valid
const contoh = JSON.parse(fs.readFileSync(path.join(config.projectRoot, "contoh-storyboard.json"), "utf8"));
const v = validateStoryboard(contoh);
assert.deepEqual(v.errors, []);
assert.equal(v.storyboard.judul, "Pak Dedi Dilepas Bebeknya di Sawah");
assert.equal(v.storyboard.scenes.length, 4);
assert.ok(v.estimatedSeconds > 10 && v.estimatedSeconds < 25, `estimasi ${v.estimatedSeconds}`);
assert.match(formatStoryboard(v.storyboard, v), /Jumlah scene : 4/);
assert.match(formatStoryboard(v.storyboard, v), /Peringatan   : -/);

// 2) Validator menolak yang rusak & memberi peringatan yang aman
const rusak = validateStoryboard({ judul: "", karakter: [], scenes: [{ narration: "", latar: "antariksa", aktor: [{ id: "hantu", aksi: "terbang", ekspresi: "bingung" }] }] });
assert.ok(rusak.errors.length >= 2, "judul/karakter/narration kosong harus error");
assert.ok(rusak.warnings.some((w) => w.includes("latar")), "latar liar harus jadi peringatan");
assert.ok(rusak.warnings.some((w) => w.includes("aksi")), "aksi liar harus jadi peringatan");

// 3) Prompt builder PROMPT 2: placeholder terisi otomatis
const prompt = buildStoryboardPrompt("Bebek di sawah", { durationSeconds: 15, judulTerpakai: ["Judul Lama X"] });
assert.match(prompt, /topik: Bebek di sawah/);
assert.match(prompt, /durasi_detik: 15/);
assert.match(prompt, /Judul Lama X/);
assert.match(prompt, /"narration"/);
assert.match(prompt, /"penutup_kepala"/);
assert.doesNotMatch(prompt, /\{\{(TOPIK|DURASI|DAFTAR_JUDUL_LAMA)\}\}/);
assert.doesNotMatch(prompt, /"template":|durationSeconds/);

// 4) Parser + sambungan jawaban terpotong (Mode Free multi-bagian)
const full = JSON.stringify(contoh);
const mid = Math.floor(full.length * 0.55);
const combined = combineJawabanParts([full.slice(0, mid), "```\n" + full.slice(mid)]);
assert.equal(parseStoryboardJson(combined).judul, contoh.judul);
assert.equal(parseStoryboardJson("```json\n" + full + "\n```").judul, contoh.judul);
assert.throws(() => parseStoryboardJson(full.slice(0, mid)), /JSON tidak valid/);
assert.throws(() => parseStoryboardJson('{"foo":1}'), /tidak berisi storyboard/);
assert.throws(() => parseStoryboardJson(""), /Jawaban kosong/);

// 5) Nama file hasil/
assert.equal(slugForFile("Pak Dedi Dilepas Bebeknya!"), "pak-dedi-dilepas-bebeknya");
assert.match(dateStamp(new Date(2026, 0, 2, 3, 4, 5)), /^20260102-030405$/);

// 6) Store: riwayat + judul terpakai untuk prompt berikutnya
const store = new Store();
store.addVideo({ id: "a", title: "Judul Lama X", template: "animasi-desa-3d", status: "selesai", path: "x.mp4" });
store.addVideo({ id: "b", title: "Belum Jadi", template: "animasi-desa-3d", status: "gagal", path: null });
assert.deepEqual(store.listTitles(), ["Judul Lama X"]);

// 7) authStatus + prerequisite check berbentuk benar (hasil apa pun di mesin ini)
const st = authStatus();
assert.ok([true, false, null].includes(st.loggedIn));
const pre = checkPrerequisites();
assert.equal(typeof pre.ok, "boolean");
assert.ok("python" in pre && "ffmpeg" in pre && "playwright" in pre);
assert.match(formatPrereqReport(pre, false), /Python/);
console.log(`[SMOKE] prasyarat pipeline ok=${pre.ok} (python=${pre.python.ok}, ffmpeg=${pre.ffmpeg.ok}, playwright=${pre.playwright.ok}/${pre.playwright.browserOk})`);

// 7b) Frasa intonasi: valid, clamp rentang, gabungan harus = narration, prompt memuat aturannya
assert.ok(validateStoryboard(contoh).storyboard.scenes[0].frasa?.length === 2, "contoh harus punya frasa");
const frasaClamp = validateStoryboard({
  judul: "Uji", karakter: [{ id: "a", nama: "A", baju: "#112233", penutup_kepala: "" }],
  scenes: [{
    id: 1, narration: "Satu dua tiga empat lima", latar: "sawah", waktu: "pagi",
    kamera: { jenis: "medium", gerak: "diam", target: "" }, aktor: [], objek: [], sfx: null,
    frasa: [
      { teks: "Satu dua tiga", rate: "+99%", pitch: "+99Hz", volume: "-99%", jeda_ms: 9999 },
      { teks: "empat lima", rate: "+99%", pitch: "+99Hz", volume: "-99%", jeda_ms: -5 },
    ],
  }],
});
assert.deepEqual(frasaClamp.errors, []);
const f0 = frasaClamp.storyboard.scenes[0].frasa;
assert.equal(f0[0].rate, "+20%"); assert.equal(f0[0].pitch, "+20Hz"); assert.equal(f0[0].volume, "-20%"); assert.equal(f0[0].jeda_ms, 1200);
assert.equal(f0[1].jeda_ms, 0);
assert.ok(frasaClamp.warnings.some((w) => w.includes("frasa 2") && w.includes("setelan sama")), "frasa berurutan setelan sama harus diperingatkan");
const frasaMismatch = validateStoryboard({
  judul: "Uji", karakter: [{ id: "a", nama: "A", baju: "#112233", penutup_kepala: "" }],
  scenes: [{ id: 1, narration: "Teks yang berbeda sama sekali", frasa: [{ teks: "Ini teks lain sama sekali", rate: "+0%", pitch: "+0Hz", volume: "+0%", jeda_ms: 200 }] }],
});
assert.ok(frasaMismatch.errors.some((e) => e.includes("gabungan teks frasa")), "gabungan frasa != narration harus error");
const promptIntonasi = buildStoryboardPrompt("Bebek di sawah", { durationSeconds: 15, judulTerpakai: [] });
assert.match(promptIntonasi, /NARASI DAN INTONASI/);
assert.match(promptIntonasi, /Penasaran: rate -10%/);
assert.match(promptIntonasi, /"frasa"/);

// 8) File pipeline ada; Remotion lama sudah hilang
for (const f of ["bot.js", "tts.py", "render.py", "validate.py", "engine.html", "requirements.txt", "contoh-storyboard.json", "lib/storyboard.js", "lib/pipeline.js"]) {
  assert.ok(fs.existsSync(path.join(config.projectRoot, f)), `hilang: ${f}`);
}
assert.equal(fs.existsSync(path.join(config.projectRoot, "remotion")), false);
assert.equal(fs.existsSync(path.join(config.projectRoot, "lib/templates.js")), false);

console.log("SMOKE OK");
