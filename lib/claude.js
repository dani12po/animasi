"use strict";

// Koneksi Claude Agent SDK: chat + storyboard format baru (PROMPT 2).
const { query } = require("@anthropic-ai/claude-agent-sdk");
const { config, cleanEnv } = require("./config");
const { validateStoryboard, parseStoryboardJson } = require("./storyboard");

/** Perkiraan harga USD per 1 juta token bila SDK tidak melaporkan biaya. */
function estimateCostUSD(model, inputTokens, outputTokens) {
  const m = String(model).toLowerCase();
  const table = [
    ["opus", 15, 75],
    ["haiku", 1, 5],
    ["sonnet", 3, 15],
  ];
  const row = table.find(([k]) => m.includes(k)) || ["sonnet", 3, 15];
  return (inputTokens / 1000000) * row[1] + (outputTokens / 1000000) * row[2];
}

async function runQuery(prompt, cwd, maxTurns, timeoutMs) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let text = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let costUSD;

  const options = {
    model: config.claudeModel,
    cwd,
    maxTurns,
    // Keamanan: Claude tidak diberi tool tulis/shell pada jalur terminal ini.
    allowedTools: [],
    disallowedTools: ["Write", "Edit", "Bash", "NotebookEdit", "WebFetch", "WebSearch"],
    permissionMode: "dontAsk",
    // cleanEnv membuang ANTHROPIC_API_KEY: yang dipakai akun hasil login.
    env: cleanEnv(),
    abortController: abort,
    additionalDirectories: [],
  };

  try {
    for await (const message of query({ prompt, options })) {
      if (message.type === "assistant") {
        const blocks = message.message?.content ?? [];
        for (const b of blocks) {
          if (b?.type === "text" && typeof b.text === "string") text += b.text;
        }
        const usage = message.message?.usage;
        if (usage) {
          inputTokens += Number(usage.input_tokens ?? 0);
          outputTokens += Number(usage.output_tokens ?? 0);
        }
      } else if (message.type === "result") {
        if (typeof message.total_cost_usd === "number") costUSD = message.total_cost_usd;
        const usage = message.usage;
        if (usage) {
          inputTokens = Math.max(inputTokens, Number(usage.input_tokens ?? 0));
          outputTokens = Math.max(outputTokens, Number(usage.output_tokens ?? 0));
        }
        if (message.is_error) {
          throw new Error(
            typeof message.result === "string" ? message.result.slice(0, 500) : "Claude berhenti dengan error."
          );
        }
      }
    }
  } finally {
    clearTimeout(timer);
  }

  const isEstimate = costUSD === undefined;
  return {
    text: text.trim(),
    usage: {
      inputTokens,
      outputTokens,
      costUSD: isEstimate ? estimateCostUSD(config.claudeModel, inputTokens, outputTokens) : costUSD,
      costIsEstimate: isEstimate,
    },
  };
}

async function chatWithClaude(history, userText, cwd) {
  const context =
    history.length > 0
      ? "Riwayat percakapan (konteks):\n" +
        history.map((h) => `${h.role === "user" ? "Pengguna" : "Asisten"}: ${h.text}`).join("\n") +
        "\n\n"
      : "";
  const prompt =
    context +
    `Pengguna: ${userText}\n\n` +
    `Jawab dalam Bahasa Indonesia kecuali pengguna meminta bahasa lain. ` +
    `Jawaban ringkas dan jelas, format Markdown ringan (tebal/daftar) boleh dipakai.`;
  return runQuery(prompt, cwd, config.maxTurnsChat, config.chatTimeoutMs);
}

/**
 * Susun prompt penulis storyboard (isi PROMPT 2) dengan placeholder terisi:
 * {{TOPIK}}, {{DURASI}}, {{DAFTAR_JUDUL_LAMA}}. Dipakai mode terhubung
 * (dikirim ke SDK) dan Mode Free (work/prompt.txt + clipboard manual).
 * `revision` boleh berisi {note, previousProps} untuk pilihan [u] ubah.
 */
function buildStoryboardPrompt(topik, opts = {}) {
  const durationSeconds = opts.durationSeconds ?? config.defaultDurationSeconds;
  const judulTerpakai = Array.isArray(opts.judulTerpakai) && opts.judulTerpakai.length
    ? opts.judulTerpakai.map((j) => `- ${j}`).join("\n")
    : "(belum ada)";
  const lines = [
    `Kamu penulis naskah dan sutradara animasi edukasi pedesaan Indonesia untuk video vertikal pendek.`,
    ``,
    `INPUT:`,
    `- topik: ${topik}`,
    `- durasi_detik: ${durationSeconds} (default ${config.defaultDurationSeconds}, maksimum ${config.maxVideoSeconds})`,
    `- judul_terpakai:`,
    judulTerpakai,
    ``,
    `CERITA (urutan wajib):`,
    `1. Hook (0-8 detik): tokoh utama melakukan hal yang tampak aneh, tetangga mengejek. Langsung di kejadian, tanpa salam.`,
    `2. Ejekan memuncak, tokoh utama tetap tenang.`,
    `3. Langkah demi langkah yang ia kerjakan.`,
    `4. Penjelasan ilmiah sederhana, minimal 2 shot cutaway/macro.`,
    `5. Tetangga memakai cara instan atau meniru asal-asalan, lalu muncul masalah.`,
    `6. Payoff: hasil tokoh utama terlihat jelas.`,
    `7. Penutup: tetangga mengakui, pelajaran satu kalimat, ajakan follow.`,
    ``,
    `VARIASI: judul, topik, nama tokoh, warna baju, properti, lokasi, waktu, dan urutan sudut kamera harus berbeda dari judul_terpakai. Pola judul: "[Tokoh] Ini [Diejek/Ditertawakan] karena [tindakan aneh yang bikin penasaran]".`,
    ``,
    `NARASI:`,
    `- Bahasa Indonesia lisan, gaya pendongeng yang hangat dan bikin penasaran.`,
    `- Satu narator; ucapan tokoh dibawakan narator.`,
    `- Kalimat pendek, 8-16 kata. Sekitar 2,3 kata per detik.`,
    `- Sisipkan pemancing rasa penasaran tiap 25-30 detik ("Tapi tunggu dulu...").`,
    `- Tulis angka dengan huruf agar TTS membacanya benar.`,
    ``,
    `NARASI DAN INTONASI:`,
    `- Tulis seperti orang bercerita ke teman, bukan membaca berita. Pakai "nah", "lho", "eh", "coba tebak" secukupnya.`,
    `- Pecah narasi tiap scene menjadi 2-3 frasa utuh (minimal 3 kata). Gabungan teks semua frasa harus sama persis dengan "narration".`,
    `- Penasaran: rate -10%, pitch +4Hz, jeda 500 ms sebelum jawabannya.`,
    `- Ejekan: rate +8%, pitch +12Hz.`,
    `- Kejutan: rate +12%, pitch +15Hz, volume +10%.`,
    `- Penjelasan: rate -4%, pitch +0Hz.`,
    `- Penutup: rate -10%, pitch -4Hz.`,
    `- Dua frasa berurutan tidak boleh punya setelan yang sama persis.`,
    ``,
    `FAKTA: teknik yang dibahas harus benar dan aman. Jangan mengarang angka atau manfaat. Jika topik tidak terbukti, isi "peringatan" dan pilih sudut yang akurat.`,
    ``,
    `VISUAL: satu shot 3-5 detik, yang terlihat harus sama dengan yang diucapkan. Maksimal 2 karakter aktif per shot.`,
    ``,
    `OUTPUT: hanya JSON valid, tanpa teks lain.`,
    `{`,
    `  "judul": "",`,
    `  "peringatan": null,`,
    `  "tts": {"voice": "id-ID-ArdiNeural", "rate": "+8%", "pitch": "-2Hz"},`,
    `  "karakter": [{"id": "", "nama": "", "baju": "#hex", "penutup_kepala": ""}],`,
    `  "props": [{"id": "", "bentuk": [{"tipe": "sphere|box|cylinder|cone", "ukuran": [], "posisi": [], "warna": "#hex"}]}],`,
    `  "scenes": [{`,
    `    "id": 1,`,
    `    "narration": "",`,
    `    "frasa": [{ "teks": "", "rate": "+0%", "pitch": "+0Hz", "volume": "+0%", "jeda_ms": 200 }],`,
    `    "latar": "sawah|jalan_desa|halaman|kebun|dalam_rumah|cutaway",`,
    `    "waktu": "pagi|siang|sore|hujan",`,
    `    "kamera": {"jenis": "wide|medium|closeup|macro", "gerak": "zoom_in|zoom_out|orbit|pan|diam", "target": ""},`,
    `    "aktor": [{"id": "", "posisi": [0,0,0], "aksi": "", "ekspresi": ""}],`,
    `    "objek": [{"prop": "", "posisi": [0,0,0], "jumlah": 1, "animasi": "diam|jatuh|tumbuh|berayun|bergerombol|berjalan"}],`,
    `    "sfx": null`,
    `  }]`,
    `}`,
  ];
  if (opts.revision?.note) {
    lines.push(
      ``,
      `REVISI: Pengguna meminta perubahan pada storyboard sebelumnya. Terapkan catatan ini dan kembalikan JSON storyboard baru yang lengkap:`,
      `Catatan perubahan: ${opts.revision.note}`,
      `Storyboard sebelumnya: ${JSON.stringify(opts.revision.previousProps ?? {})}`
    );
  }
  return lines.join("\n");
}

/**
 * Storyboard format baru via SDK. Claude tidak menulis file;
 * bot memvalidasi dengan validator baru lalu menulis storyboard.json.
 */
async function storyboardWithClaude(topik, cwd, opts = {}) {
  const prompt = buildStoryboardPrompt(topik, opts);
  const { text, usage } = await runQuery(prompt, cwd, config.maxTurnsVideo, config.videoTimeoutMs);
  let parsed;
  try {
    parsed = parseStoryboardJson(text);
  } catch (e) {
    throw new Error(`${e.message} Potongan respons: ${String(text).slice(0, 300)}`);
  }
  const validation = validateStoryboard(parsed);
  if (validation.errors.length) {
    throw new Error("Storyboard tidak valid:\n- " + validation.errors.join("\n- "));
  }
  return { storyboard: validation.storyboard, validation, usage };
}

module.exports = { chatWithClaude, storyboardWithClaude, buildStoryboardPrompt, estimateCostUSD };
