"""TTS per scene memakai edge-tts.

Pakai: python tts.py storyboard.json folder_audio
Menghasilkan folder_audio/scene-001.mp3 dst. dan folder_audio/durations.json:
  [{"id":1,"audio_file":"scene-001.mp3","audio_duration":3.4,"scene_duration":3.7}]
Durasi scene = durasi audio + 0,3 detik (sesuai PROMPT 1).
Voice/rate/pitch diambil dari field "tts" storyboard.
"""

import argparse
import asyncio
import json
import os
import statistics
import subprocess
import sys

import edge_tts

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate import validate_storyboard  # noqa: E402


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
        if os.path.exists(fpath) and os.path.getsize(fpath) > 0:
            print(f"[TTS] {i}/{len(scenes)} {fname} (pakai cache)", flush=True)
        else:
            comm = edge_tts.Communicate(
                scene["narration"], tts_cfg["voice"],
                rate=tts_cfg["rate"], pitch=tts_cfg["pitch"],
            )
            await comm.save(fpath)
        dur = probe_duration(fpath)
        if dur is None or dur <= 0:
            dur = estimate_duration(scene["narration"])
            print(f"[TTS] {i}/{len(scenes)} {fname} (durasi estimasi {dur:.1f}s)", flush=True)
        else:
            print(f"[TTS] {i}/{len(scenes)} {fname} ({dur:.1f}s)", flush=True)
        durations.append({
            "id": scene["id"],
            "audio_file": fname,
            "audio_duration": round(dur, 3),
            "scene_duration": round(dur + 0.3, 3),
        })
    # Statistik kecil untuk log: laju kata aktual, berguna memeriksa estimasi.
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
    ap = argparse.ArgumentParser(description="TTS per scene (edge-tts)")
    ap.add_argument("storyboard")
    ap.add_argument("outdir")
    args = ap.parse_args()
    return asyncio.run(main_async(args.storyboard, args.outdir))


if __name__ == "__main__":
    sys.exit(main())
