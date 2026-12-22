<div align="center">

# 🎬 Animasi Desa 3D

**Script terminal pembuat video animasi cerita desa 3D vertikal — dari topik menjadi MP4, otomatis.**

Claude menulis storyboard JSON, narasi dibacakan TTS, dunianya digambar Three.js,
lalu setiap frame difoto Playwright dan digabung FFmpeg dengan musik + efek suara.

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)
![Python](https://img.shields.io/badge/Python-%3E%3D3.10-3776AB?logo=python&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r160-000000?logo=three.js&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-Chromium-2EAD33?logo=playwright&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-H.264-007808?logo=ffmpeg&logoColor=white)

<img src="docs/contoh.jpg" width="270" alt="Contoh frame: Pak Dedi dan Bu Sari di sawah" />

*Frame dari contoh `contoh-storyboard.json` — bebek di sawah.*

</div>

## Daftar Isi

- [Fitur](#fitur)
- [Cara Kerja](#cara-kerja)
- [Prasyarat & Instalasi (Windows)](#prasyarat--instalasi-windows)
- [Penggunaan](#penggunaan)
  - [Connect Claude (akun berbayar)](#connect-claude-akun-berbayar)
  - [Buat Video (mode terhubung)](#buat-video-mode-terhubung)
  - [Buat Video — Mode Free (salin-tempel)](#buat-video--mode-free-salin-tempel)
  - [Menu lainnya](#menu-lainnya)
- [Format Storyboard](#format-storyboard)
- [Musik & Efek Suara](#musik--efek-suara)
- [Konfigurasi](#konfigurasi)
- [Pengembangan & Pengujian](#pengembangan--pengujian)
- [Struktur Proyek](#struktur-proyek)
- [Keamanan](#keamanan)
- [Troubleshooting](#troubleshooting)

## Fitur

- 🎬 **Video cerita lengkap** — hook, ejekan, langkah demi langkah, penjelasan ilmiah
  (cutaway/macro), masalah cara instan, payoff, dan penutup berpelajaran.
- 🗣️ **Narasi TTS Bahasa Indonesia** (edge-tts `id-ID-ArdiNeural`), durasi scene mengikuti audio asli.
- 🌾 **Dunia desa Indonesia low-poly** — sawah beririgasi, jalan desa, halaman, kebun,
  interior rumah, dan shot cutaway; pagi/siang/sore/hujan.
- 🎭 **Karakter ekspresif** — kepala bulat besar, badan warna-warni, topi/caping/peci/kerudung,
  7 ekspresi, 9 aksi beranimasi halus (jalan, menunjuk, tertawa, memanen, memanjat, …).
- 🎵 **Musik & SFX otomatis** — dibuat script bila tidak menyediakan file sendiri di `assets/`;
  musik latar turun volumenya saat narator bicara.
- 🆓 **Mode Free** — tanpa login dan tanpa API key: prompt ditempel manual ke claude.ai,
  jawaban terpotong pun bisa disambung beberapa bagian.
- 🧾 **Judul anti-duplikat** — judul yang sudah dipakai selalu diumpankan ke prompt berikutnya.
- ✅ **Pemeriksaan prasyarat otomatis** — Python, FFmpeg, Playwright + browser, lengkap dengan
  perintah instalasinya.

## Cara Kerja

```mermaid
flowchart LR
    A["Topik + durasi<br/>(default 160 dtk)"] --> B["Storyboard JSON<br/>Claude / Mode Free"]
    B --> C["Validator"]
    C --> D["Persetujuan pengguna<br/>[s] [u] [b]"]
    D --> E["tts.py · edge-tts"]
    E --> F["engine.html · Three.js<br/>renderFrame(t) deterministik"]
    F --> G["render.py · Playwright"]
    G --> H["FFmpeg · video + narasi<br/>+ musik + SFX"]
    H --> I["hasil/&lt;judul&gt;-&lt;tanggal&gt;.mp4"]
```

## Prasyarat & Instalasi (Windows)

| Komponen | Versi | Cara memasang |
|---|---|---|
| Node.js | ≥ 20 | [nodejs.org](https://nodejs.org) atau `winget install OpenJS.NodeJS.LTS` |
| Python | ≥ 3.10 | [python.org](https://www.python.org/downloads/) — centang *“Add python.exe to PATH”* — atau `winget install Python.Python.3.12` |
| FFmpeg | terbaru | `winget install Gyan.FFmpeg` (menyediakan `ffmpeg` + `ffprobe`), lalu buka terminal baru |
| Paket Python + browser | — | perintah di bawah |

```powershell
npm install
py -m pip install -r requirements.txt
py -m playwright install chromium
node bot.js
```

Bot memeriksa ketiga prasyarat setiap membuka menu **2. Cek status koneksi** dan sebelum
membuat video — yang kurang akan ditunjukkan beserta perintah instalnya.

## Penggunaan

Jalankan `node bot.js`, lalu pilih menu:

```
  1. Connect Claude
  2. Cek status koneksi
  3. Buat video
  4. Chat dengan Claude
  5. Riwayat video
  6. Lihat pemakaian token
  7. Disconnect
  8. Buat video (Mode Free)
  9. Keluar
```

### Connect Claude (akun berbayar)

Menu 1 menjalankan `claude auth login` resmi — browser terbuka dan Anda login di sana.
Menu 2 menjalankan `claude auth status`; menu 7 menjalankan `claude auth logout`.
Tidak ada OAuth buatan sendiri, tidak ada token yang dibaca/dicopy script, dan
`ANTHROPIC_API_KEY` sengaja **tidak diteruskan** — yang dipakai adalah akun yang login.

### Buat Video (mode terhubung)

1. Ketik **topik** dan **durasi** (Enter = **160 detik**, maksimum **180 detik**).
2. Claude menyusun storyboard lengkap; judul lama diumpankan otomatis agar tidak mirip.
3. Script menampilkan judul, jumlah scene, estimasi durasi, dan **peringatan** bila ada.
   Pilih `[s]` setuju · `[u]` ubah dengan catatan · `[b]` batal.
4. TTS + render berjalan dengan progres di terminal (gagal dicoba ulang maks. 2×).
5. MP4 disimpan ke `hasil/<slug-judul>-<tanggal>.mp4`, dibuka otomatis, dan judulnya
   dicatat ke riwayat (menu 5).

### Buat Video — Mode Free (salin-tempel)

Tanpa login, tanpa API key, dan tanpa akses otomatis ke claude.ai (tidak ada cookie,
scraping, atau otomasi browser) — bisa dipakai walau status “Belum terhubung”:

1. Ketik topik dan durasi.
2. Prompt storyboard lengkap ditampilkan, **disalin ke clipboard**, disimpan ke
   `work/prompt.txt`, dan browser dibuka ke `https://claude.ai/new`.
   Anda sendiri yang menempel prompt dan menyalin jawabannya.
3. Simpan jawaban ke `work/jawaban.json`. Bila terpotong, simpan sambungannya ke
   `work/jawaban2.json`, `jawaban3.json`, dst. — atau tempel potongannya langsung
   di terminal; bot menggabungkannya menjadi satu JSON.
4. Tekan Enter. JSON divalidasi; bila rusak, bot menjelaskan salahnya dan meminta
   perbaikan. Bila valid, lanjut ke persetujuan (`[s]/[u]/[b]`) lalu render seperti biasa.

### Menu lainnya

| Menu | Fungsi |
|---|---|
| 4. Chat dengan Claude | Mengobrol bebas; riwayat tersimpan & dipakai sebagai konteks (`/menu` keluar, `/reset` hapus riwayat) |
| 5. Riwayat video | Judul, status, durasi, lokasi semua video yang pernah dibuat |
| 6. Lihat pemakaian token | Total token masuk/keluar + perkiraan biaya (mode login: ekuivalen harga API sebagai referensi) |
| 9. Keluar | Menutup script (Ctrl+C juga bisa; saat render, render dibatalkan) |

## Format Storyboard

Satu episode adalah satu objek JSON — contoh lengkapnya di
[`contoh-storyboard.json`](contoh-storyboard.json):

```json
{
  "judul": "Pak Dedi Dilepas Bebeknya di Sawah",
  "peringatan": null,
  "tts": { "voice": "id-ID-ArdiNeural", "rate": "+8%", "pitch": "-2Hz" },
  "karakter": [
    { "id": "dedi", "nama": "Pak Dedi", "baju": "#d64541", "penutup_kepala": "caping" }
  ],
  "props": [
    { "id": "bebek", "bentuk": [
      { "tipe": "sphere", "ukuran": [0.34, 0.26, 0.46], "posisi": [0, 0.38, 0], "warna": "#ffffff" }
    ] }
  ],
  "scenes": [
    {
      "id": 1,
      "narration": "Pak Dedi melepas bebek di sawah. Bu Sari terkikih melihatnya.",
      "latar": "sawah", "waktu": "pagi",
      "kamera": { "jenis": "wide", "gerak": "zoom_in", "target": "dedi" },
      "aktor": [{ "id": "dedi", "posisi": [-1.25, 0, 1.7], "aksi": "jongkok", "ekspresi": "netral" }],
      "objek": [{ "prop": "bebek", "posisi": [0.3, 0, 1.2], "jumlah": 3, "animasi": "berjalan" }],
      "sfx": "gemercik_air"
    }
  ]
}
```

Validator (`validate.py` ↔ `lib/storyboard.js`, hasil identik) memeriksa field wajib,
enum latar/waktu/kamera/aksi/ekspresi/animasi, bentuk props, dan batas 2 aktor per shot.
Enum tak dikenal menjadi *peringatan* dan dinormalisasi; field wajib yang kosong adalah *error*.

## Musik & Efek Suara

- Taruh file bebas royalti di `assets/music.mp3` (atau `.wav`) untuk musik latar dan
  `assets/sfx/<nama>.mp3|wav` untuk efek per scene (sesuai nilai `sfx` di JSON).
- Tanpa file apa pun, script membuat sendiri musik pentatonik lembut dan efek suara
  pendek secara deterministik.

## Konfigurasi

Semua opsional — tanpa `.env` pun jalan. Salin `.env.example` menjadi `.env` bila ingin mengubah:

| Variabel | Default | Keterangan |
|---|---|---|
| `CLAUDE_MODEL` | `claude-sonnet-5` | Model untuk chat & storyboard |
| `DEFAULT_DURATION_SECONDS` | `160` | Durasi bila tidak diisi |
| `MAX_VIDEO_SECONDS` | `180` | Batas atas durasi |
| `MAX_TURNS_VIDEO` / `VIDEO_TIMEOUT_MS` | `3` / `600000` | Turn & timeout generasi storyboard panjang |
| `MAX_VIDEOS_PER_DAY` | `10` | Kuota video per hari |
| `RENDER_RETRIES` | `2` | Percobaan ulang render |
| `PYTHON_CMD` | *(otomatis)* | Paksa perintah Python tertentu |
| `NO_OPEN_BROWSER` | `0` | `1` = jangan buka browser/file otomatis |
| `DATA_DIR` / `WORK_DIR` / `OUTPUT_DIR` | `./data` / `./work` / `./hasil` | Folder data, kerja, dan hasil |

## Pengembangan & Pengujian

```bash
npm run smoke          # validator, prompt, parser multi-bagian, store, cek prasyarat
npm run render:contoh  # render contoh bebek di sawah (±15 dtk) -> work/contoh-bebek.mp4
py validate.py contoh-storyboard.json
```

Render pertama mengunduh Three.js ke `vendor/` (sekali saja; perlu internet, sama seperti TTS).

## Struktur Proyek

```
bot.js                    menu terminal (mode terhubung + Mode Free)
lib/
  config.js               konfigurasi .env & durasi 160/180
  auth.js                 claude auth login/status/logout resmi
  claude.js               Agent SDK: prompt penulis storyboard + chat
  storyboard.js           validator JS, parser, penggabung jawaban terpotong
  pipeline.js             cek prasyarat Python/FFmpeg/Playwright + runner render
  store.js                riwayat chat/video & daftar judul terpakai
  clipboard.js            salin prompt Mode Free ke clipboard OS
tts.py                    TTS per scene (edge-tts)
engine.html               dunia Three.js deterministik — window.renderFrame(t)
render.py                 Playwright screenshot frame + FFmpeg gabung A/V
validate.py               validator storyboard (Python)
contoh-storyboard.json    contoh bebek di sawah ±15 detik
assets/                   musik & SFX bebas royalti Anda (opsional)
docs/contoh.jpg           frame contoh untuk README ini
requirements.txt          edge-tts + playwright
```

## Keamanan

- Login hanya lewat `claude auth login` resmi; token tidak pernah dibaca/disimpan bot,
  dan `ANTHROPIC_API_KEY` tidak diteruskan ke proses Claude mana pun.
- Mode Free tidak mengakses claude.ai secara otomatis — menempel & menyalin dilakukan Anda sendiri.
- Claude pada jalur bot tidak diberi tool tulis file/shell; semua penulisan & proses
  pipeline dijalankan kode bot dengan argumen tetap.
- Semua rahasia hanya lewat `.env` (sudah masuk `.gitignore`); data lokal di `data/`, `work/`, `hasil/`.

## Troubleshooting

| Gejala | Penyebab & penanganan |
|---|---|
| “Python/FFmpeg/Playwright tidak ditemukan” | Ikuti perintah instal pada laporan prasyarat (menu 2), lalu buka terminal baru |
| Browser Playwright belum terpasang | `py -m playwright install chromium` |
| Jawaban Mode Free terpotong | Simpan sambungan ke `work/jawaban2.json`, `jawaban3.json`, dst. lalu Enter — atau tempel potongannya di terminal |
| JSON ditolak validator | Pesan error menyebut field yang salah; perbaiki `work/jawaban*.json` lalu Enter lagi |
| Prompt tidak ter-tempel | Salin manual isi `work/prompt.txt` |
| Browser/file tidak membuka otomatis | Set `NO_OPEN_BROWSER=1` hanya bila memang diinginkan (SSH/server); cek aplikasi default Anda |
| Render gagal | Pesan error Python/FFmpeg ditampilkan apa adanya; coba lagi dari menu 3/8 |

---

<div align="center">
Dibuat dengan Claude Agent SDK · Three.js · Playwright · FFmpeg · edge-tts
</div>
