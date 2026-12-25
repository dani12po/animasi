#!/usr/bin/env python3
"""Render a 3D toon story to MP4 (720x1280).
Usage: animate.py story.json out.mp4 [--stills DIR] [--range START END]"""
import argparse, json, mimetypes, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

a = argparse.ArgumentParser()
a.add_argument("story"); a.add_argument("out"); a.add_argument("--stills")
a.add_argument("--range", nargs=2, type=float)
args = a.parse_args()
base = Path(args.story).resolve().parent
P = json.load(open(args.story))
fps = P.get("fps", 30)
assets = Path(__file__).resolve().parent.parent / "assets"
audio = base / P["audio"] if P.get("audio") else None
words = json.load(open(base / P["words"])) if isinstance(P.get("words"), str) else P.get("words")

# Timing. With narration: each shot has "words": [first, last]. Without: each shot has "line".
t, used = 0.0, []
for s in P["shots"]:
    if words:
        i, j = s["words"]; used += range(i, j + 1)
        s["words"] = [dict(words[k]) for k in range(i, j + 1)]
    else:
        s["words"] = []; x = t + 0.15
        for w in s.get("line", "").split():
            d = 0.16 + 0.035 * len(w) + (0.25 if w[-1] in ".?!," else 0)
            s["words"].append({"text": w, "start": round(x, 3), "end": round(x + d, 3)}); x += d
        s["start"], s["end"] = t, max(x + s.get("hold", 0.35), t + s.get("min", 1.2)); t = s["end"]
    hl = {h.strip(".,?!").lower() for h in s.get("highlight", [])}
    for w in s["words"]: w["hl"] = w["text"].strip(".,?!").lower() in hl
if words:
    if used != list(range(len(words))): raise SystemExit("ERROR: shots must cover every word once, in order")
    end = words[-1]["end"] + 0.6
    if audio:
        end = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(audio)]))
    for n, s in enumerate(P["shots"]):
        s["start"] = 0 if n == 0 else s["words"][0]["start"]
        s["end"] = P["shots"][n+1]["words"][0]["start"] if n + 1 < len(P["shots"]) else end
duration = P["shots"][-1]["end"]

def serve(route):
    f = assets / route.request.url.split("http://app/", 1)[1]
    ctype = "text/javascript" if f.suffix == ".js" else mimetypes.guess_type(f.name)[0] or "application/octet-stream"
    route.fulfill(body=f.read_bytes(), content_type=ctype)

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 720, "height": 1280})
    errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("http://app/**", serve)
    page.goto("http://app/toon.html")
    page.wait_for_function("() => !!window.init", timeout=30000)
    page.evaluate("p=>init(p)", P)
    def frame(t):
        page.evaluate("t=>renderAt(t)", t)
        return page.screenshot(type="jpeg", quality=92)
    if args.stills:
        d = Path(args.stills); d.mkdir(parents=True, exist_ok=True)
        for n, s in enumerate(P["shots"]):
            (d / f"shot{n+1:02}.jpg").write_bytes(frame(s["start"] + (s["end"] - s["start"]) * 0.7))
    else:
        start, end = args.range or (0, duration)
        cmd = ["ffmpeg","-v","error","-y","-f","image2pipe","-framerate",str(fps),"-i","-"]
        if audio: cmd += ["-ss",str(start),"-i",str(audio),"-map","0:v","-map","1:a","-c:a","aac"]
        cmd += ["-c:v","libx264","-pix_fmt","yuv420p","-crf","20","-t",str(end-start),"-movflags","+faststart",args.out]
        enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for n in range(int((end - start) * fps)): enc.stdin.write(frame(start + n / fps))
        enc.stdin.close()
        if enc.wait(): raise SystemExit("ffmpeg failed")
    if errors: raise SystemExit("page errors: " + "; ".join(errors))
print(f"done: {args.stills or args.out} ({duration:.1f}s story)")
