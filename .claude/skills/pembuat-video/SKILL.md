---
name: pembuat-video
description: Membuat video animasi cerita desa 3D dari topik pengguna lewat script terminal node bot.js (menu 3 mode terhubung / menu 8 Mode Free). Dipakai saat pengguna meminta video animasi, cerita desa, atau video edukasi pedesaan vertikal.
---

# Pembuat Video Animasi Desa 3D

Pipeline resmi proyek ini: storyboard JSON (format PROMPT 2) → `tts.py` (edge-tts)
→ `engine.html` (Three.js deterministik, `window.renderFrame(t)`) → `render.py`
(Playwright screenshot per frame + FFmpeg gabung narasi, musik latar yang turun
saat narator bicara, dan efek suara) → MP4 720x1280 30 fps di folder `hasil/`.
Default durasi 160 detik, maksimum 180 detik.

## 1. Pahami permintaan

Ambil dari pengguna: **topik** dan **durasi** (default 160, maks 180).
Judul-judul yang sudah pernah jadi ada di riwayat — storyboard baru wajib berbeda
judul, nama tokoh, warna baju, properti, lokasi, waktu, dan urutan kamera.

## 2. Susun storyboard (instruksi penulis di lib/claude.js)

Di mode terhubung, Claude menyusunnya via Agent SDK memakai
`buildStoryboardPrompt(topik, {durationSeconds, judulTerpakai})` — teks lengkapnya
adalah instruksi penulis naskah pedesaan (hook → ejekan → langkah demi langkah →
penjelasan ilmiah dengan minimal 2 shot cutaway/macro → cara instan tetangga yang
gagal → payoff → penutup dengan pelajaran dan ajakan follow; narasi lisan 8–16 kata,
±2,3 kata/detik; angka ditulis huruf; fakta harus benar, bila tidak terbukti isi
`peringatan`). Output wajib hanya JSON valid sesuai skema di prompt itu.

Di Mode Free, prompt yang sama ditulis ke `work/prompt.txt` dan disalin ke clipboard;
pengguna menempelnya sendiri ke claude.ai dan menyimpan jawabannya ke
`work/jawaban*.json` (bisa beberapa bagian bila terpotong — bot menggabungkannya).

## 3. Validasi

Validator (`validate.py` dan cerminnya `lib/storyboard.js`) memeriksa: judul terisi,
karakter dan props berformat benar, setiap scene punya `narration`, enum
latar/waktu/kamera/aksi/ekspresi/animasi dikenal (yang tidak dikenal menjadi
peringatan dan dinormalisasi), maksimal 2 aktor aktif per shot. JSON rusak atau
field wajib kosong adalah error fatal dan harus diperbaiki/diminta ulang —
jangan diakali.

## 4. Tampilkan dan minta persetujuan

Tampilkan judul, jumlah scene, estimasi durasi, `peringatan` bila ada, dan
peringatan validator; minta pilihan `[s]` setuju, `[u]` ubah dengan catatan
(prompt revisi baru berisi catatan + storyboard sebelumnya), `[b]` batal.

## 5. Render, gabung audio, simpan

Jalankan pipeline Python lewat `lib/pipeline.js` (`render.py`): TTS per scene
(durasi scene = audio + 0,3 detik), screenshot tiap frame, lalu FFmpeg menggabungkan
frame dengan narasi, musik (file `assets/music.*` bila ada, selain itu dibuat script;
volumenya turun otomatis saat narator bicara), dan SFX (`assets/sfx/<nama>.*` bila ada,
selain itu dibuat script). Gagal render boleh dicoba ulang maksimal 2 kali.
Simpan MP4 ke `hasil/` dengan nama `<slug-judul>-<tanggal>.mp4`, tampilkan lokasinya,
buka otomatis, dan catat judulnya ke riwayat agar video berikutnya berbeda.

## Aturan keamanan (tidak boleh dilanggar)

- Agen tidak diberi tool `Write`/`Edit`/`Bash`; penulisan file dan proses Python
  dijalankan kode bot dengan argumen tetap.
- Login hanya lewat `claude auth login` resmi; `ANTHROPIC_API_KEY` tidak diteruskan.
- Mode Free tidak mengakses claude.ai secara otomatis sama sekali (tanpa cookie,
  scraping, atau otomasi browser) — pengguna sendiri yang menempel dan menyalin.
- Musik/SFX hanya dari file bebas royalti di `assets/` atau buatan script sendiri.
