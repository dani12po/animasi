"use strict";

// Validator + utilitas storyboard format baru (PROMPT 2).
// Cermin dari validate.py — keduanya harus memberi hasil yang sama:
// validateStoryboard(data) -> { storyboard, errors, warnings, estimatedSeconds }
// errors bersifat fatal; warnings ditampilkan tapi tetap boleh render.

const LATAR_VALID = new Set(["sawah", "jalan_desa", "halaman", "kebun", "dalam_rumah", "cutaway"]);
const WAKTU_VALID = new Set(["pagi", "siang", "sore", "hujan"]);
const KAMERA_JENIS = new Set(["wide", "medium", "closeup", "macro"]);
const KAMERA_GERAK = new Set(["zoom_in", "zoom_out", "orbit", "pan", "diam"]);
const AKSI_VALID = new Set([
  "diam", "jalan", "menunjuk", "tertawa", "menggaruk_kepala",
  "memanjat", "memanen", "jongkok", "lari",
]);
const EKSPRESI_VALID = new Set(["netral", "senyum_sinis", "tertawa", "kaget", "marah", "sedih", "bangga"]);
const ANIMASI_VALID = new Set(["diam", "jatuh", "tumbuh", "berayun", "bergerombol", "berjalan"]);
const BENTUK_VALID = new Set(["sphere", "box", "cylinder", "cone"]);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const RATE_RE = /^[+-]?\d+%$/;
const PITCH_RE = /^[+-]?\d+Hz$/;

function isNumList(v, len) {
  return Array.isArray(v) && v.length === len && v.every((x) => typeof x === "number" && Number.isFinite(x));
}
function numList(v, len, fallback) {
  return isNumList(v, len) ? v.map(Number) : fallback ? [...fallback] : null;
}
const str = (v, fallback = "") => (typeof v === "string" ? v.trim() : fallback);
const hex = (v, fallback) => (typeof v === "string" && HEX_RE.test(v.trim()) ? v.trim() : fallback);

const fmtSigned = (n, suffix) => `${n >= 0 ? "+" : ""}${n}${suffix}`;

function parsePct(v, fallback, label, warnings) {
  const m = typeof v === "string" ? v.trim().match(/^([+-]?\d+)%$/) : null;
  if (!m) { warnings.push(`${label}: format "${v}" tidak valid; dipakai ${fmtSigned(fallback, "%")}.`); return fmtSigned(fallback, "%"); }
  const n = Number(m[1]);
  const clamped = Math.min(20, Math.max(-20, n));
  if (clamped !== n) warnings.push(`${label}: nilai ${n}% di luar rentang -20..+20%; di-clamp ke ${fmtSigned(clamped, "%")}.`);
  return fmtSigned(clamped, "%");
}
function parseHz(v, label, warnings) {
  const m = typeof v === "string" ? v.trim().match(/^([+-]?\d+)Hz$/) : null;
  if (!m) { warnings.push(`${label}: format "${v}" tidak valid; dipakai +0Hz.`); return "+0Hz"; }
  const n = Number(m[1]);
  const clamped = Math.min(20, Math.max(-15, n));
  if (clamped !== n) warnings.push(`${label}: nilai ${n}Hz di luar rentang -15..+20Hz; di-clamp ke ${fmtSigned(clamped, "Hz")}.`);
  return fmtSigned(clamped, "Hz");
}
function parseJeda(v, label, warnings) {
  if (typeof v !== "number" || !Number.isFinite(v)) { warnings.push(`${label}: jeda_ms tidak valid; dipakai 200.`); return 200; }
  const n = Math.round(v);
  const clamped = Math.min(1200, Math.max(0, n));
  if (clamped !== n) warnings.push(`${label}: jeda_ms ${n} di luar rentang 0..1200; di-clamp ke ${clamped}.`);
  return clamped;
}

function validateFrasa(frasaIn, narration, label, errors, warnings) {
  if (!Array.isArray(frasaIn) || frasaIn.length === 0) {
    errors.push(`${label}: "frasa" harus array berisi minimal 1 frasa.`);
    return null;
  }
  const out = [];
  const teksParts = [];
  let prevSetting = null;
  frasaIn.forEach((f, fi) => {
    const flabel = `${label} frasa ${fi + 1}`;
    if (!f || typeof f !== "object") { errors.push(`${flabel} bukan objek.`); return; }
    const teks = str(f.teks);
    if (!teks) errors.push(`${flabel}: "teks" kosong.`);
    else if (teks.split(/\s+/).filter(Boolean).length < 3) {
      warnings.push(`${flabel}: hanya ${teks.split(/\s+/).filter(Boolean).length} kata (sebaiknya minimal 3 kata).`);
    }
    teksParts.push(teks);
    const rate = parsePct(f.rate ?? "+0%", 0, `${flabel} rate`, warnings);
    const pitch = parseHz(f.pitch ?? "+0Hz", `${flabel} pitch`, warnings);
    const volume = parsePct(f.volume ?? "+0%", 0, `${flabel} volume`, warnings);
    const jeda = parseJeda(f.jeda_ms ?? 200, flabel, warnings);
    const setting = `${rate}|${pitch}|${volume}`;
    if (prevSetting !== null && setting === prevSetting) {
      warnings.push(`${flabel}: setelan sama persis dengan frasa sebelumnya (sebaiknya dibedakan).`);
    }
    prevSetting = setting;
    out.push({ teks, rate, pitch, volume, jeda_ms: jeda });
  });
  const gabungan = teksParts.join(" ").split(/\s+/).filter(Boolean).join(" ");
  const naskah = narration.split(/\s+/).filter(Boolean).join(" ");
  if (gabungan && gabungan !== naskah) {
    errors.push(`${label}: gabungan teks frasa tidak sama dengan "narration". Gabungan: "${gabungan.slice(0, 80)}…" vs narration: "${naskah.slice(0, 80)}…"`);
  }
  return out;
}

function validateStoryboard(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { storyboard: null, errors: ["Storyboard harus berupa objek JSON {...}."], warnings, estimatedSeconds: 0 };
  }
  const sb = {};

  const judul = str(data.judul);
  if (!judul) errors.push('Judul wajib diisi ("judul" kosong).');
  sb.judul = judul || "Video Tanpa Judul";
  sb.peringatan = typeof data.peringatan === "string" && data.peringatan.trim() ? data.peringatan.trim() : null;

  const ttsIn = data.tts && typeof data.tts === "object" ? data.tts : {};
  let rate = str(ttsIn.rate) || "+8%";
  let pitch = str(ttsIn.pitch) || "-2Hz";
  if (!RATE_RE.test(rate)) { warnings.push(`tts.rate "${rate}" tidak berbentuk persen (mis. "+8%"); dipakai +8%.`); rate = "+8%"; }
  if (!PITCH_RE.test(pitch)) { warnings.push(`tts.pitch "${pitch}" tidak berbentuk Hz (mis. "-2Hz"); dipakai -2Hz.`); pitch = "-2Hz"; }
  sb.tts = { voice: str(ttsIn.voice) || "id-ID-ArdiNeural", rate, pitch };

  let karakterIn = data.karakter;
  if (!Array.isArray(karakterIn) || karakterIn.length === 0) {
    errors.push('"karakter" wajib berupa array berisi minimal 1 karakter.');
    karakterIn = [];
  }
  const karakter = [];
  karakterIn.forEach((k, i) => {
    if (!k || typeof k !== "object") { warnings.push(`karakter[${i}] bukan objek; dilewati.`); return; }
    karakter.push({
      id: str(k.id) || `karakter${i + 1}`,
      nama: str(k.nama) || `Karakter ${i + 1}`,
      baju: hex(k.baju, "#3b82f6"),
      penutup_kepala: str(k.penutup_kepala),
    });
  });
  sb.karakter = karakter;
  const karakterIds = new Set(karakter.map((k) => k.id));

  if (data.props !== undefined && data.props !== null && !Array.isArray(data.props)) {
    warnings.push('"props" bukan array; dianggap kosong.');
  }
  const props = [];
  (Array.isArray(data.props) ? data.props : []).forEach((p, i) => {
    if (!p || typeof p !== "object") { warnings.push(`props[${i}] bukan objek; dilewati.`); return; }
    const bentukOut = [];
    (Array.isArray(p.bentuk) ? p.bentuk : []).forEach((b, j) => {
      if (!b || typeof b !== "object" || !BENTUK_VALID.has(b.tipe)) {
        warnings.push(`props[${i}].bentuk[${j}] tipe tidak dikenal; dilewati.`);
        return;
      }
      let ukuran;
      if (Array.isArray(b.ukuran) && b.ukuran.length > 0 && b.ukuran.every((x) => typeof x === "number")) {
        ukuran = b.ukuran.map(Number);
      } else {
        ukuran = [0.3, 0.3, 0.3];
        warnings.push(`props[${i}].bentuk[${j}] ukuran tidak valid; dipakai [0.3,0.3,0.3].`);
      }
      const item = {
        tipe: b.tipe,
        ukuran,
        posisi: numList(b.posisi, 3, [0, 0, 0]),
        warna: hex(b.warna, "#9ca3af"),
      };
      const rotasi = numList(b.rotasi, 3, null);
      if (rotasi) item.rotasi = rotasi;
      bentukOut.push(item);
    });
    props.push({ id: str(p.id) || `prop${i + 1}`, bentuk: bentukOut });
  });
  sb.props = props;
  const propIds = new Set(props.map((p) => p.id));

  let scenesIn = data.scenes;
  if (!Array.isArray(scenesIn) || scenesIn.length === 0) {
    errors.push('"scenes" wajib berupa array berisi minimal 1 scene.');
    scenesIn = [];
  }
  const scenes = [];
  let estimasi = 0;
  scenesIn.forEach((s, si) => {
    const label = `scene ${si + 1}`;
    if (!s || typeof s !== "object" || Array.isArray(s)) {
      errors.push(`${label} bukan objek; periksa kembali JSON-nya.`);
      return;
    }
    const narration = str(s.narration);
    if (!narration) errors.push(`${label}: "narration" kosong (TTS butuh teks).`);

    let latar = str(s.latar) || "sawah";
    if (!LATAR_VALID.has(latar)) { warnings.push(`${label}: latar "${latar}" tidak dikenal; dipakai "sawah".`); latar = "sawah"; }
    let waktu = str(s.waktu) || "pagi";
    if (!WAKTU_VALID.has(waktu)) { warnings.push(`${label}: waktu "${waktu}" tidak dikenal; dipakai "pagi".`); waktu = "pagi"; }

    const kameraIn = s.kamera && typeof s.kamera === "object" ? s.kamera : {};
    let jenis = str(kameraIn.jenis) || "medium";
    if (!KAMERA_JENIS.has(jenis)) { warnings.push(`${label}: kamera.jenis "${jenis}" tidak dikenal; dipakai "medium".`); jenis = "medium"; }
    let gerak = str(kameraIn.gerak) || "diam";
    if (!KAMERA_GERAK.has(gerak)) { warnings.push(`${label}: kamera.gerak "${gerak}" tidak dikenal; dipakai "diam".`); gerak = "diam"; }

    const aktorIn = Array.isArray(s.aktor) ? s.aktor : [];
    if (aktorIn.length > 2) warnings.push(`${label}: aktor lebih dari 2 (maksimal 2 karakter aktif per shot).`);
    const aktorOut = [];
    aktorIn.forEach((a, ai) => {
      if (!a || typeof a !== "object") return;
      const aid = str(a.id);
      if (aid && karakterIds.size && !karakterIds.has(aid)) {
        warnings.push(`${label}: aktor "${aid}" tidak ada di daftar karakter; tetap digambar dengan warna default.`);
      }
      let aksi = str(a.aksi) || "diam";
      if (!AKSI_VALID.has(aksi)) { warnings.push(`${label}: aksi "${aksi}" tidak dikenal; dipakai "diam".`); aksi = "diam"; }
      let ekspresi = str(a.ekspresi) || "netral";
      if (!EKSPRESI_VALID.has(ekspresi)) { warnings.push(`${label}: ekspresi "${ekspresi}" tidak dikenal; dipakai "netral".`); ekspresi = "netral"; }
      aktorOut.push({ id: aid || `karakter${ai + 1}`, posisi: numList(a.posisi, 3, [0, 0, 0]), aksi, ekspresi });
    });

    const objekOut = [];
    (Array.isArray(s.objek) ? s.objek : []).forEach((o, oi) => {
      if (!o || typeof o !== "object") return;
      const propId = str(o.prop);
      if (propId && propIds.size && !propIds.has(propId)) {
        warnings.push(`${label}: objek memakai prop "${propId}" yang tidak terdaftar; digambar kotak abu-abu.`);
      }
      let animasi = str(o.animasi) || "diam";
      if (!ANIMASI_VALID.has(animasi)) { warnings.push(`${label}: animasi "${animasi}" tidak dikenal; dipakai "diam".`); animasi = "diam"; }
      const jumlah = typeof o.jumlah === "number" && o.jumlah > 0 ? Math.trunc(o.jumlah) : 1;
      objekOut.push({ prop: propId || `prop${oi + 1}`, posisi: numList(o.posisi, 3, [0, 0, 0]), jumlah: Math.min(jumlah, 30), animasi });
    });

    let sfx = s.sfx;
    if (sfx !== null && sfx !== undefined && typeof sfx !== "string") {
      warnings.push(`${label}: sfx harus string atau null; diabaikan.`);
      sfx = null;
    }

    const sceneOut = {
      id: si + 1,
      narration,
      latar,
      waktu,
      kamera: { jenis, gerak, target: str(kameraIn.target) },
      aktor: aktorOut,
      objek: objekOut,
      sfx: typeof sfx === "string" && sfx.trim() ? sfx.trim() : null,
    };
    if (s.frasa !== undefined && s.frasa !== null) {
      const frasaOut = validateFrasa(s.frasa, narration, label, errors, warnings);
      if (frasaOut !== null) sceneOut.frasa = frasaOut;
    }
    scenes.push(sceneOut);
    if (narration) estimasi += narration.split(/\s+/).filter(Boolean).length / 2.3 + 0.3;
  });
  sb.scenes = scenes;
  return { storyboard: sb, errors, warnings, estimatedSeconds: estimasi };
}

/**
 * Parse teks jawaban storyboard. Menghapus pagar kode bila ada, memastikan
 * objek berisi "judul" dan/atau "scenes". Error berisi penjelasan perbaikan.
 */
function parseStoryboardJson(text) {
  const jsonText = String(text ?? "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  if (!jsonText) {
    throw new Error("Jawaban kosong. Salin seluruh JSON storyboard dari claude.ai, lalu coba lagi.");
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(
      `JSON tidak valid: ${e.message}. ` +
        `Bila jawaban terpotong, simpan sambungannya ke work/jawaban2.json, jawaban3.json, dst. ` +
        `atau tempelkan potongan lanjutannya di prompt berikutnya.`
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON harus berupa satu objek storyboard {...}, bukan array/teks lain. Salin ulang jawaban JSON-nya.");
  }
  const hasContent =
    (typeof parsed.judul === "string" && parsed.judul.trim().length > 0) ||
    (Array.isArray(parsed.scenes) && parsed.scenes.length > 0);
  if (!hasContent) {
    throw new Error(
      'JSON valid secara teknis, tapi tidak berisi storyboard: tidak ada "judul" atau "scenes". ' +
        "Minta claude.ai menjawab dengan JSON storyboard sesuai prompt, lalu salin ulang."
    );
  }
  return parsed;
}

/**
 * Gabungkan potongan jawaban Mode Free yang terpotong (beberapa bagian).
 * Pagar kode di batas potongan dibuang; teks JSON disambung apa adanya.
 */
function combineJawabanParts(parts) {
  return (parts || [])
    .map((p) =>
      String(p ?? "")
        .replace(/^\s*```(?:json)?\s*/i, "")
        .replace(/\s*```\s*$/, "")
    )
    .join("");
}

/** Tampilan storyboard baru untuk persetujuan: judul, jumlah scene, peringatan. */
function formatStoryboard(sb, validation) {
  const est = validation && validation.estimatedSeconds ? `±${validation.estimatedSeconds.toFixed(0)} detik (estimasi narasi)` : "-";
  const lines = [
    "🎬 STORYBOARD VIDEO",
    "─".repeat(56),
    `Judul        : ${sb.judul}`,
    `Peringatan   : ${sb.peringatan || "-"}`,
    `Jumlah scene : ${sb.scenes.length}`,
    `Estimasi     : ${est}`,
    `TTS          : ${sb.tts.voice} (rate ${sb.tts.rate}, pitch ${sb.tts.pitch})`,
    `Karakter     : ${sb.karakter.map((k) => `${k.nama} (${k.penutup_kepala || "tanpa penutup"})`).join(", ") || "-"}`,
    "─".repeat(56),
    "Scene:",
  ];
  sb.scenes.slice(0, 40).forEach((s, i) => {
    const narr = s.narration.length > 72 ? s.narration.slice(0, 72) + "…" : s.narration;
    lines.push(`  ${i + 1}. [${s.latar}/${s.waktu}/${s.kamera.jenis}] ${narr}`);
  });
  if (sb.scenes.length > 40) lines.push(`  … dan ${sb.scenes.length - 40} scene lagi`);
  if (validation && validation.warnings && validation.warnings.length) {
    lines.push("─".repeat(56), `Peringatan validator (${validation.warnings.length}):`);
    validation.warnings.slice(0, 12).forEach((w) => lines.push(`  ⚠️ ${w}`));
    if (validation.warnings.length > 12) lines.push(`  … dan ${validation.warnings.length - 12} peringatan lagi`);
  }
  lines.push("─".repeat(56));
  return lines.join("\n");
}

/** Nama file aman dari judul: slug huruf/angka/strip, maks 50 karakter. */
function slugForFile(title) {
  const slug = String(title || "video")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug || "video";
}

/** Cap tanggal untuk nama file: YYYYMMDD-HHmmss (waktu lokal). */
function dateStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

module.exports = {
  validateStoryboard,
  parseStoryboardJson,
  combineJawabanParts,
  formatStoryboard,
  slugForFile,
  dateStamp,
};
