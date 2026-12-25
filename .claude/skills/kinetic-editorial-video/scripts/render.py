#!/usr/bin/env python3
"""Render project.json to MP4. Usage: render.py project.json out.mp4 [--stills DIR]"""
import argparse, array, base64, json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

a = argparse.ArgumentParser()
a.add_argument("project"); a.add_argument("out"); a.add_argument("--stills")
args = a.parse_args()
base = Path(args.project).resolve().parent
P = json.load(open(args.project))
words = json.load(open(base / P["words"])) if isinstance(P["words"], str) else P["words"]
fps = P.get("fps", 30)
media = (base / P["source"]) if P.get("source") else None

def uri(name):
    f = base / name
    ext = f.suffix[1:].lower().replace("jpg", "jpeg").replace("svg", "svg+xml")
    return f"data:image/{ext};base64," + base64.b64encode(f.read_bytes()).decode()

def probe(path, *q):
    return subprocess.check_output(["ffprobe","-v","error",*q,"-of","csv=p=0",str(path)]).decode().strip()

duration = float(probe(media, "-show_entries","format=duration")) if media else words[-1]["end"] + 0.8
# scenes: "words": [first_index, last_index] inclusive
used = []
for s in P["scenes"]:
    i, j = s["words"]; used += range(i, j + 1)
    em = set(s.get("emphasis", [])); st = set(s.get("strike", []))
    s["words"] = [{**words[k], "em": k in em, "strike": k in st} for k in range(i, j + 1)]
    for key in ("image",):
        if s.get(key): s[key] = uri(s[key])
if used != list(range(len(words))):
    raise SystemExit("ERROR: scenes must cover every word exactly once, in order")
for n, s in enumerate(P["scenes"]):
    s["start"] = 0 if n == 0 else s["words"][0]["start"]
    s["end"] = P["scenes"][n+1]["words"][0]["start"] if n+1 < len(P["scenes"]) else duration
P["duration"] = duration
if P.get("cutout"): P["cutout"] = uri(P["cutout"])

tmp = Path(tempfile.mkdtemp()); raw = []
has = lambda t: bool(media and probe(media, "-select_streams", t, "-show_entries","stream=index"))
if has("v"):
    subprocess.run(["ffmpeg","-v","error","-i",str(media),"-vf",f"fps={fps},scale=620:-2",str(tmp/"%06d.jpg")], check=True)
    raw = sorted(tmp.glob("*.jpg"))
if has("a"):
    pcm = array.array("h", subprocess.check_output(["ffmpeg","-v","error","-i",str(media),"-ac","1","-ar","4000","-f","s16le","-"]))
    step = max(1, len(pcm)//300)
    P["peaks"] = [max(map(abs, pcm[i:i+step]))/32768 for i in range(0, len(pcm), step)]

enc = None
with sync_playwright() as pw:
    page = pw.chromium.launch().new_page(viewport={"width":1080,"height":1920})
    page.goto((Path(__file__).resolve().parent.parent/"assets/template.html").as_uri())
    page.evaluate("p=>init(p)", P)
    def frame(t):
        n = int(t*fps)
        src = None
        if raw: src = "data:image/jpeg;base64," + base64.b64encode(raw[min(n, len(raw)-1)].read_bytes()).decode()
        page.evaluate("([t,s])=>renderAt(t,s)", [t, src])
        return page.screenshot(type="jpeg", quality=92)
    if args.stills:
        d = Path(args.stills); d.mkdir(parents=True, exist_ok=True)
        for n, s in enumerate(P["scenes"]):
            (d/f"scene{n+1:02}.jpg").write_bytes(frame(max(s["start"], s["end"]-0.05)))
    else:
        cmd = ["ffmpeg","-v","error","-y","-f","image2pipe","-framerate",str(fps),"-i","-"]
        if has("a"): cmd += ["-i",str(media),"-map","0:v","-map","1:a","-c:a","aac","-b:a","192k"]
        cmd += ["-c:v","libx264","-pix_fmt","yuv420p","-crf","19","-t",str(duration),"-movflags","+faststart",args.out]
        enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for n in range(int(duration*fps)): enc.stdin.write(frame(n/fps))
        enc.stdin.close()
        if enc.wait(): raise SystemExit("ffmpeg failed")
print("done:", args.stills or args.out)
