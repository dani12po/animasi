#!/usr/bin/env python3
"""Cut long pauses without dropping words. Usage: tighten.py in.mp4 words.json out.mp4 out_words.json"""
import json, subprocess, sys
src, wj, out, outj = sys.argv[1:5]
GAP, PAD = 0.45, 0.12
words = json.load(open(wj))
segs = []
for w in words:
    s, e = max(0, w["start"] - PAD), w["end"] + PAD
    if segs and s - segs[-1][1] <= GAP: segs[-1][1] = max(segs[-1][1], e)
    else: segs.append([s, e])
has_video = bool(subprocess.check_output(["ffprobe","-v","error","-select_streams","v","-show_entries","stream=index","-of","csv=p=0",src]).strip())
f, pads = [], ""
for i, (s, e) in enumerate(segs):
    if has_video: f.append(f"[0:v]trim={s}:{e},setpts=PTS-STARTPTS[v{i}]"); pads += f"[v{i}]"
    f.append(f"[0:a]atrim={s}:{e},asetpts=PTS-STARTPTS[a{i}]"); pads += f"[a{i}]"
f.append(f"{pads}concat=n={len(segs)}:v={int(has_video)}:a=1" + ("[v]" if has_video else "") + "[a]")
maps = (["-map","[v]"] if has_video else []) + ["-map","[a]"]
subprocess.run(["ffmpeg","-v","error","-y","-i",src,"-filter_complex",";".join(f),*maps,out], check=True)
new, offset = [], 0
for s, e in segs:
    new += [{**w, "start": round(w["start"]-s+offset,3), "end": round(w["end"]-s+offset,3)} for w in words if s <= w["start"] < e]
    offset += e - s
assert [w["text"] for w in new] == [w["text"] for w in words], "words changed"
json.dump(new, open(outj,"w"), ensure_ascii=False, indent=1)
print(f"{len(segs)} segments, {offset:.2f}s")
