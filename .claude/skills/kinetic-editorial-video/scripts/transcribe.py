#!/usr/bin/env python3
"""Word-level transcript. Usage: transcribe.py input.mp4 words.json [--model small] [--lang id]"""
import argparse, json
from faster_whisper import WhisperModel
a = argparse.ArgumentParser()
a.add_argument("input"); a.add_argument("output")
a.add_argument("--model", default="small"); a.add_argument("--lang")
args = a.parse_args()
segs, _ = WhisperModel(args.model, compute_type="int8").transcribe(args.input, word_timestamps=True, language=args.lang)
words = [{"text": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)} for s in segs for w in s.words]
json.dump(words, open(args.output, "w"), ensure_ascii=False, indent=1)
print(len(words), "words")
