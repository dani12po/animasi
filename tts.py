"""TTS per scene memakai edge-tts id-ID-ArdiNeural (atau voice dari JSON).

Pakai: python tts.py storyboard.json folder_audio
Menghasilkan folder_audio/scene-001.mp3 dst. dan folder_audio/durations.json:
  [{"id":1,"audio_file":"scene-001.mp3","audio_duration":3.4,"scene_duration":3.7}]
Durasi scene = durasi audio + 0,3 detik.

Bila scene punya "frasa" (teks + rate/pitch/volume/jeda_ms per frasa), tiap
frasa dibuat audionya sendiri dengan setelannya, hening di awal/akhirnya
dipangkas, lalu disambung dengan jeda_ms memakai FFmpeg menjadi satu file
per scene. Nama file cache frasa mengandung hash teks+setelan, jadi berubah
otomatis bila teks atau setelan berubah. Scene tanpa "frasa" memakai jalur
lama (satu panggilan TTS per scene dengan setelan field "tts").
"""

import argparse
import asyncio
import hashlib
import json
import os
import statistics
import subprocess
import sys

import edge_tts

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate import validate_storyboard  # noqa: E402

TRIM_FILTER = (
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.01,"
    "areverse,"
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.01,areverse"
)


def probe_duration(path):
    """Durasi detik file audio lewat ffprobe; None bila gagal."""
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "json", path],
            capture_output=True, text=True, timeout=30,
        )
        return float(json.loads(r.stdout)["format"]["duration"])
    except Exception:
        return None


def estimate_duration(text):
    return max(0.5, len(text.split()) / 2.3)


def run_ffmpeg(args):
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", *args],
                       capture_output=True, text=True, timeout=300)
    return r.returncode == 0


def phrase_cache_name(scene_id, idx, teks, voice, rate, pitch, volume):
    key = json.dumps([teks, voice, rate, pitch, volume], ensure_ascii=False)
    h = hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]
    return f"s{scene_id:02d}-f{idx:02d}-{h}.mp3"


async def build_phrase_audio(scene_id, idx, frasa, voice, cache_dir):
    """Audio satu frasa (ter-cache per hash teks+setelan), hening tertrim."""
    name = phrase_cache_name(scene_id, idx, frasa["teks"], voice,
                             frasa["rate"], frasa["pitch"], frasa["volume"])
    path = os.path.join(cache_dir, name)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    raw = path + ".raw.mp3"
    comm = edge_tts.Communicate(
        frasa["teks"], voice,
        rate=frasa["rate"], pitch=frasa["pitch"], volume=frasa["volume"],
    )
    await comm.save(raw)
    ok = run_ffmpeg(["-i", raw, "-af", TRIM_FILTER,
                     "-c:a", "libmp3lame", "-b:a", "128k", path])
    if not ok or not os.path.exists(path) or os.path.getsize(path) == 0:
        os.replace(raw, path)
    else:
        os.remove(raw)
    return path


def concat_phrases(phrase_files, jedas_ms, out_path, tmp_dir):
    """Sambung audio frasa dengan jeda antarfrasa (jeda_ms frasa sebelumnya)."""
    os.makedirs(tmp_dir, exist_ok=True)
    segments = []
    for i, pf in enumerate(phrase_files):
        wav = os.path.join(tmp_dir, f"seg-{i:02d}.wav")
        if not run_ffmpeg(["-i", pf, "-ar", "44100", "-ac", "1",
                            "-c:a", "pcm_s16le", wav]):
            raise RuntimeError(f"Gagal mengonversi audio frasa: {pf}")
        segments.append(os.path.basename(wav))
        if i < len(phrase_files) - 1:
            jeda_s = max(0, min(1200, int(jedas_ms[i]))) / 1000.0
            if jeda_s > 0:
                sil = os.path.join(tmp_dir, f"seg-silence-{i:02d}.wav")
                if not run_ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono",
                                    "-t", f"{jeda_s:.3f}", "-c:a", "pcm_s16le", sil]):
                    raise RuntimeError("Gagal membuat jeda hening antarfrasa.")
                segments.append(os.path.basename(sil))
    list_path = os.path.join(tmp_dir, "concat-list.txt")
    with open(list_path, "w", encoding="utf-8") as f:
        for name in segments:
            f.write(f"file '{name}'\n")
    if not run_ffmpeg(["-f", "concat", "-safe", "0", "-i", list_path,
                        "-c:a", "libmp3lame", "-b:a", "128k", out_path]):
        raise RuntimeError("Gagal menyambung audio frasa dengan FFmpeg.")


async def main_async(storyboard_path, outdir):
    with open(storyboard_path, encoding="utf-8") as f:
        data = json.load(f)
    sb, errors, _warnings, _est = validate_storyboard(data)
    if errors:
        for e in errors:
            print(f"[TTS] ERROR: {e}", flush=True)
        return 1
    tts_cfg = sb["tts"]
    os.makedirs(outdir, exist_ok=True)
    durations = []
    scenes = sb["scenes"]
    for i, scene in enumerate(scenes, 1):
        fname = f"scene-{i:03d}.mp3"
        fpath = os.path.join(outdir, fname)
        frasa_list = scene.get("frasa")
        if frasa_list:
            cache_dir = os.path.join(outdir, "frasa")
            os.makedirs(cache_dir, exist_ok=True)
            phrase_files = []
            jedas = []
            for j, fr in enumerate(frasa_list, 1):
                pf = await build_phrase_audio(scene["id"], j, fr, tts_cfg["voice"], cache_dir)
                phrase_files.append(pf)
                jedas.append(fr["jeda_ms"])
            tmp_dir = os.path.join(outdir, f"gabung-scene-{i:03d}")
            concat_phrases(phrase_files, jedas, fpath, tmp_dir)
            print(f"[TTS] {i}/{len(scenes)} {fname} (frasa x{len(frasa_list)})", flush=True)
        elif os.path.exists(fpath) and os.path.getsize(fpath) > 0:
            print(f"[TTS] {i}/{len(scenes)} {fname} (pakai cache)", flush=True)
        else:
            comm = edge_tts.Communicate(
                scene["narration"], tts_cfg["voice"],
                rate=tts_cfg["rate"], pitch=tts_cfg["pitch"],
            )
            await comm.save(fpath)
            print(f"[TTS] {i}/{len(scenes)} {fname}", flush=True)
        dur = probe_duration(fpath)
        if dur is None or dur <= 0:
            dur = estimate_duration(scene["narration"])
            print(f"[TTS] {i}/{len(scenes)} {fname} (durasi estimasi {dur:.1f}s)", flush=True)
        durations.append({
            "id": scene["id"],
            "audio_file": fname,
            "audio_duration": round(dur, 3),
            "scene_duration": round(dur + 0.3, 3),
        })
    rates = []
    for scene, d in zip(scenes, durations):
        rates.append(len(scene["narration"].split()) / max(d["audio_duration"], 0.1))
    if rates:
        print(f"[TTS] laju kata rata-rata: {statistics.mean(rates):.2f} kata/detik", flush=True)
    with open(os.path.join(outdir, "durations.json"), "w", encoding="utf-8") as f:
        json.dump(durations, f, indent=2, ensure_ascii=False)
    print("[TTS] selesai", flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser(description="TTS per scene (edge-tts, dukungan frasa)")
    ap.add_argument("storyboard")
    ap.add_argument("outdir")
    args = ap.parse_args()
    return asyncio.run(main_async(args.storyboard, args.outdir))


if __name__ == "__main__":
    sys.exit(main())
