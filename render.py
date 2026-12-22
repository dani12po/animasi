"""Render storyboard.json -> MP4 9:16 (720x1280, 30 fps).

Pakai: python render.py storyboard.json hasil/video.mp4 [--workdir DIR]
Alur: validasi -> TTS (tts.py) -> Playwright memotret tiap frame engine.html
      -> FFmpeg menggabung frame + narasi + musik latar (turun saat narator
      bicara, sidechain) + efek suara.
Musik/SFX: file bebas royalti dari assets/ bila ada, selain itu dibuat
sendiri oleh script ini secara deterministik (assets/music.mp3|wav,
assets/sfx/<nama>.mp3|wav).
Progres dicetak sebagai baris [TTS] / [RENDER] xx% agar bot.js bisa menampilkannya.
"""

import argparse
import json
import math
import os
import random
import struct
import subprocess
import sys
import urllib.request
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate import validate_storyboard  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(ROOT, "engine.html")
VENDOR_THREE = os.path.join(ROOT, "vendor", "three.module.js")
THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"
ASSETS = os.path.join(ROOT, "assets")
FPS_DEFAULT = 30
W_DEFAULT, H_DEFAULT = 720, 1280


def run(cmd, **kw):
    print("[RENDER] menjalankan: " + " ".join(cmd[:2]) + " ...", flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        tail = (r.stderr or r.stdout or "")[-1500:]
        raise RuntimeError(f"Perintah gagal ({r.returncode}): {' '.join(cmd)}\n{tail}")
    return r


def ensure_three_vendor():
    if os.path.exists(VENDOR_THREE) and os.path.getsize(VENDOR_THREE) > 100000:
        return
    print("[RENDER] mengunduh three.js ke vendor/three.module.js ...", flush=True)
    os.makedirs(os.path.dirname(VENDOR_THREE), exist_ok=True)
    urllib.request.urlretrieve(THREE_URL, VENDOR_THREE)


# --------------------------------------------------------------------------
# Audio buatan sendiri (musik & sfx deterministik)
# --------------------------------------------------------------------------
def _write_wav(path, samples, rate=22050):
    frames = b"".join(struct.pack("<h", max(-32767, min(32767, int(s * 32767)))) for s in samples)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(frames)


def generate_music(path, total_seconds, seed=20261223):
    """Melodi pentatonik lembut + bass pelan, deterministik."""
    rate = 22050
    n = int(total_seconds * rate)
    samples = [0.0] * n
    rng = random.Random(seed)
    scale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33]
    roots = [130.81, 98.00, 110.00, 98.00]  # C G A G
    melody_step = 0.5
    idx = 2
    t = 0.2
    while t < total_seconds - 0.2:
        idx = max(0, min(len(scale) - 1, idx + rng.choice([-2, -1, -1, 0, 1, 1, 2])))
        freq = scale[idx]
        start = int(t * rate)
        length = int(0.45 * rate)
        for i in range(length):
            pos = start + i
            if pos >= n:
                break
            tt = i / rate
            env = math.exp(-tt * 5.0)
            samples[pos] += 0.16 * env * (math.sin(2 * math.pi * freq * tt) + 0.3 * math.sin(2 * math.pi * freq * 2 * tt))
        t += melody_step
    chord_len = 2.0
    ci = 0
    t = 0.0
    while t < total_seconds:
        root = roots[ci % len(roots)]
        start = int(t * rate)
        length = min(int(chord_len * rate), n - start)
        for i in range(length):
            tt = i / rate
            env = min(1.0, tt * 2) * min(1.0, (chord_len - tt) * 1.5)
            samples[start + i] += 0.05 * env * math.sin(2 * math.pi * root * tt)
        ci += 1
        t += chord_len
    _write_wav(path, samples, rate)


def generate_sfx(path, kind, seed=7):
    """Efek suara pendek buatan sendiri berdasarkan kata kunci nama."""
    rate = 22050
    rng = random.Random(seed + hash(kind) % 10000)
    k = (kind or "").lower()
    samples = []
    if any(w in k for w in ("air", "gemercik", "sungai", "hujan", "ciprat")):
        dur = 0.9
        last = 0.0
        for _ in range(int(dur * rate)):
            white = rng.uniform(-1, 1)
            last = last * 0.82 + white * 0.18  # lowpass kasar ala gemercik
            samples.append(last * 0.5)
    elif any(w in k for w in ("makan", "patuk", "paruh", "keong", "klik")):
        dur = 0.5
        samples = [0.0] * int(dur * rate)
        for start_s in (0.02, 0.18, 0.34):
            start = int(start_s * rate)
            for i in range(int(0.06 * rate)):
                if start + i < len(samples):
                    tt = i / rate
                    samples[start + i] += 0.5 * math.exp(-tt * 60) * rng.uniform(-1, 1)
    elif any(w in k for w in ("tertawa", "tawa", "kaget")):
        dur = 0.6
        for i in range(int(dur * rate)):
            tt = i / rate
            freq = 500 - tt * 300
            samples.append(0.22 * math.exp(-tt * 4) * math.sin(2 * math.pi * freq * tt))
    else:  # pop lembut generik
        dur = 0.25
        for i in range(int(dur * rate)):
            tt = i / rate
            freq = 320 - tt * 600
            samples.append(0.3 * math.exp(-tt * 14) * math.sin(2 * math.pi * max(freq, 60) * tt))
    _write_wav(path, samples, rate)


def find_asset_music():
    for name in ("music.mp3", "music.wav", "musik.mp3", "musik.wav", "backsound.mp3", "backsound.wav"):
        p = os.path.join(ASSETS, name)
        if os.path.exists(p):
            return p
    return None


def find_asset_sfx(name):
    if not name:
        return None
    safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in name)
    for ext in (".wav", ".mp3", ".ogg"):
        p = os.path.join(ASSETS, "sfx", safe + ext)
        if os.path.exists(p):
            return p
    return None


# --------------------------------------------------------------------------
# Frame lewat Playwright
# --------------------------------------------------------------------------
def render_frames(sb, timeline, frames_dir, fps, width, height):
    from playwright.sync_api import sync_playwright

    os.makedirs(frames_dir, exist_ok=True)
    total = int(round(sum(t["duration"] for t in timeline) * fps))
    exe = os.environ.get("CHROMIUM_PATH") or None
    with sync_playwright() as p:
        # --allow-file-access-from-files: engine.html (file://) memuat
        # vendor/three.module.js sebagai module; tanpa flag ini CORS menolak.
        kwargs = {"args": ["--force-color-profile=srgb", "--allow-file-access-from-files"]}
        if exe:
            kwargs["executable_path"] = exe
        browser = p.chromium.launch(**kwargs)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        page.on("console", lambda m: print(f"[ENGINE] {m.text}", flush=True) if m.type == "error" else None)
        page.goto("file://" + ENGINE.replace("\\", "/"))
        page.wait_for_function("window.__ready === true", timeout=60000)
        page.evaluate("(args) => window.__setStoryboard(args.data, args.tl)",
                      {"data": sb, "tl": timeline})
        canvas = page.locator("canvas")
        last_pct = -1
        for i in range(total):
            frame_path = os.path.join(frames_dir, f"frame_{i:06d}.jpg")
            if os.path.exists(frame_path) and os.path.getsize(frame_path) > 0:
                continue  # lanjutkan render: frame ini sudah jadi dari run sebelumnya
            t = i / fps
            page.evaluate(f"window.renderFrame({t:.4f})")
            canvas.screenshot(path=frame_path, type="jpeg", quality=80)
            pct = int(i * 100 / max(total, 1))
            if pct != last_pct and (pct % 2 == 0 or i == total - 1):
                last_pct = pct
                print(f"[RENDER] {pct}% frame {i}/{total}", flush=True)
        browser.close()
    print(f"[RENDER] 100% frame {total}/{total}", flush=True)
    return total


# --------------------------------------------------------------------------
# Penggabungan FFmpeg
# --------------------------------------------------------------------------
def ffmpeg_concat_narration(sb, durations, audio_dir, workdir, total):
    seg_paths = []
    for scene, d in zip(sb["scenes"], durations):
        seg = os.path.join(workdir, f"narr-{scene['id']:03d}.wav")
        run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(audio_dir, d["audio_file"]),
             "-af", f"apad=whole_dur={d['scene_duration']:.3f}",
             "-t", f"{d['scene_duration']:.3f}", "-ar", "44100", "-ac", "1",
             "-c:a", "pcm_s16le", seg])
        seg_paths.append(seg)
    list_path = os.path.join(workdir, "narr-list.txt")
    with open(list_path, "w", encoding="utf-8") as f:
        for s in seg_paths:
            # Segmen sefolder dengan file daftar: tulis nama file saja.
            # (Path relatif di daftar concat dihitung dari folder file daftar,
            # dan backslash Windows terbaca FFmpeg sebagai escape.)
            entry = os.path.basename(s).replace(chr(39), chr(39) + chr(39) + chr(39))
            f.write(f"file '{entry}'\n")
    out = os.path.join(workdir, "narration.wav")
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list_path,
         "-c:a", "pcm_s16le", out])
    return out


def ffmpeg_prepare_music(total, workdir):
    src = find_asset_music()
    out = os.path.join(workdir, "music.wav")
    if src:
        print(f"[RENDER] memakai musik dari {src}", flush=True)
        run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-i", src,
             "-t", f"{total:.3f}", "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le", out])
    else:
        print("[RENDER] musik dibuat oleh script (taruh assets/music.mp3 untuk yang eksternal)", flush=True)
        gen = os.path.join(workdir, "music-gen.wav")
        generate_music(gen, total)
        run(["ffmpeg", "-y", "-v", "error", "-i", gen, "-ar", "44100", "-ac", "1",
             "-c:a", "pcm_s16le", out])
    return out


def ffmpeg_prepare_sfx(sb, timeline, workdir, total):
    cues = []
    for scene, tl in zip(sb["scenes"], timeline):
        name = scene.get("sfx")
        if not name:
            continue
        src = find_asset_sfx(name)
        if src:
            clip = src
        else:
            clip = os.path.join(workdir, f"sfx-gen-{scene['id']:03d}.wav")
            generate_sfx(clip, name)
        out = os.path.join(workdir, f"sfx-{scene['id']:03d}.wav")
        delay_ms = int((tl["start"] + 0.1) * 1000)
        run(["ffmpeg", "-y", "-v", "error", "-i", clip,
             "-af", f"adelay={delay_ms}|{delay_ms},apad=whole_dur={total:.3f}",
             "-t", f"{total:.3f}", "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le", out])
        cues.append(out)
    if not cues:
        return None
    if len(cues) == 1:
        return cues[0]
    inputs = []
    for c in cues:
        inputs += ["-i", c]
    mix = "".join(f"[{i}:a]" for i in range(len(cues)))
    graph = f"{mix}amix=inputs={len(cues)}:duration=longest:normalize=0[sfx]"
    out = os.path.join(workdir, "sfx-mix.wav")
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", graph,
         "-map", "[sfx]", "-c:a", "pcm_s16le", out])
    return out


def ffmpeg_final(frames_dir, fps, narration, music, sfx, output, total):
    inputs = ["-framerate", str(fps), "-i", os.path.join(frames_dir, "frame_%06d.jpg"),
              "-i", narration, "-i", music]
    n_inputs = 3
    if sfx:
        inputs += ["-i", sfx]
        n_inputs = 4
    # Musik diturunkan volumenya otomatis saat narator bicara (sidechain ducking).
    graph = (
        "[2:a]volume=0.5[mus];"
        "[1:a]asplit=2[narr_sc][narr_main];"
        "[mus][narr_sc]sidechaincompress=threshold=0.03:ratio=5:attack=60:release=280[mduck];"
        "[narr_main][mduck]amix=inputs=2:duration=longest:normalize=0[a1]"
    )
    if sfx:
        graph += ";[a1][3:a]amix=inputs=2:duration=longest:normalize=0[aout]"
        audio_map = "[aout]"
    else:
        audio_map = "[a1]"
    os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", graph,
         "-map", "0:v", "-map", audio_map,
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
         "-t", f"{total:.3f}", output])


def main():
    ap = argparse.ArgumentParser(description="Render storyboard -> MP4 (Playwright + FFmpeg)")
    ap.add_argument("storyboard")
    ap.add_argument("output")
    ap.add_argument("--workdir", default=os.path.join(ROOT, "work", "pipeline"))
    ap.add_argument("--fps", type=int, default=FPS_DEFAULT)
    ap.add_argument("--width", type=int, default=W_DEFAULT)
    ap.add_argument("--height", type=int, default=H_DEFAULT)
    ap.add_argument("--keep-frames", action="store_true")
    args = ap.parse_args()

    with open(args.storyboard, encoding="utf-8") as f:
        data = json.load(f)
    sb, errors, warnings, _est = validate_storyboard(data)
    for w in warnings:
        print(f"[VALIDASI] PERINGATAN: {w}", flush=True)
    if errors:
        for e in errors:
            print(f"[VALIDASI] ERROR: {e}", flush=True)
        return 1

    workdir = args.workdir
    os.makedirs(workdir, exist_ok=True)
    audio_dir = os.path.join(workdir, "audio")
    frames_dir = os.path.join(workdir, "frames")

    r = subprocess.run([sys.executable, os.path.join(ROOT, "tts.py"), args.storyboard, audio_dir])
    if r.returncode != 0:
        print("[RENDER] TTS gagal.", flush=True)
        return 1
    with open(os.path.join(audio_dir, "durations.json"), encoding="utf-8") as f:
        durations = json.load(f)
    timeline = []
    t = 0.0
    for d in durations:
        timeline.append({"start": round(t, 3), "duration": d["scene_duration"]})
        t += d["scene_duration"]
    total = t
    print(f"[RENDER] total durasi {total:.1f} detik, {len(timeline)} scene", flush=True)

    ensure_three_vendor()
    render_frames(sb, timeline, frames_dir, args.fps, args.width, args.height)

    narration = ffmpeg_concat_narration(sb, durations, audio_dir, workdir, total)
    music = ffmpeg_prepare_music(total, workdir)
    sfx = ffmpeg_prepare_sfx(sb, timeline, workdir, total)
    ffmpeg_final(frames_dir, args.fps, narration, music, sfx, args.output, total)
    print(f"[RENDER] selesai -> {args.output}", flush=True)
    if not args.keep_frames:
        import shutil
        shutil.rmtree(frames_dir, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
