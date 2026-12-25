---
name: kinetic-editorial-video
description: Use when asked to make a 9:16 narrated 3D cartoon story video (toon characters, village sets, camera moves, one-word captions), or to turn speech footage into a kinetic-typography edit, optionally inside an AI-editor mockup.
---

# Short-video maker

Two modes. Pick by what the user wants:
- **A. 3D toon story:** a narrated animated story with characters. Read "Mode A".
- **B. Kinetic edit:** real speech footage turned into typography. Read "Mode B".

## Mode A: 3D toon story

720x1280, 30 fps, rendered with three.js (bundled) in headless Chromium.

### Workflow
1. Write the narration, split into shots of one sentence or clause (1.5-5 s). Structure: hook, rivalry or problem, twist, consequence, lesson.
2. Narration audio is supplied by the user or their TTS service. Put its word timings in `words.json` (`scripts/transcribe.py narration.mp3 words.json --lang id`, then correct the text). Without audio, give each shot a `line` and timing is automatic (silent video).
3. Write `story.json` (copy `examples/story.json`).
4. `python scripts/animate.py story.json x.mp4 --stills stills/` and look at every shot: subject in frame, face visible, nothing blocking.
5. `python scripts/animate.py story.json final.mp4`. Use `--range 0 5` to preview motion.

### story.json
- Top level: `audio`, `words` (both optional), `ground` (colour), `characters`, `props`, `shots`.
- Characters: `id`, `at:[x,z]`, `shirt`, `pants`, `stripe`, `skin`, `hair: short|spiky|bun`, `hat: straw|cap|fez|veil`, `hatColor`, `mustache`, `glasses`, `size`. Colours are integers.
- Props: `type`, `at:[x,z]`, `rot` (degrees), `scale`, `shots` (indexes where visible). Types: `house pond deck fence palm tree grass rocks dirt bucket sacks sign truck fish`. `fish`: `kind: predator|pink|silver`, `n`, `r`, `jump`. `sign`/`sacks`: `text` (`\n` for a second line). `pond`: `w`, `d`, `color`.
- Shot: `line` or `words:[first,last]`; `highlight:[words]`; `talk` (character whose mouth moves); `time: day|sunset|night|murky`; `effects: stink|rain` with `effectAt:[x,z]`; `shake`.
- Camera: `shot: wide|medium|close|high|low`, `on` (character) or `target:[x,y,z]`, `angle`, `orbit`, `dist`, `height`, `push`, `whip:false`.
- Actions: `{who, to:[x,z], face, pose, emote, look}`. Faces: `neutral happy laugh shock angry sad smug`. Poses: `idle point hips cheer hold think wave`. Emotes: `! ? angry sweat love broke star idea`. Position, face and pose persist into later shots; emotes last one shot.

### Direction
- Change camera every shot; alternate wide and close. Close-up on every reaction.
- One emotion change per shot, with an emote on the big ones.
- Show what the line says: put the object in frame and use time of day for mood.
- +x is right, +z is toward the default camera. Keep characters off the ponds.

### Extending
New prop: add a function to `PROPS` in `assets/toon.js`. New pose or face: `POSES`, `drawFace`. Characters and sets should be the user's own designs; do not rebuild another creator's characters.

## Mode B: kinetic edit

Turns a recording of speech into a vertical 1080x1920, 30 fps video: words appear as they are spoken, a new designed scene every 1-3 s.

## Requirements
Python 3, ffmpeg, Playwright with Chromium, the Inter font. For transcription: `pip install faster-whisper` (downloads a model on first run). Optional subject cutout: `pip install "rembg[cpu]"`.

## Workflow
1. **Transcribe:** `python scripts/transcribe.py source.mp4 words.json --lang id`. Read the text against the audio and fix misheard words. No Whisper available: write `words.json` by hand as `[{"text","start","end"}]`.
2. **Cut pauses:** `python scripts/tighten.py source.mp4 words.json tight.mp4 tight_words.json`.
3. **Cutout (optional):** grab a clear frame, then `rembg i frame.png cutout.png`.
4. **Plan scenes** in `project.json` (see `examples/project.json`).
5. **Check stills:** `python scripts/render.py project.json x.mp4 --stills stills/`. Look at every image; fix overflow and weak emphasis.
6. **Render:** `python scripts/render.py project.json final.mp4`, then watch it for sync.

## Art direction
- Three colours only: paper `#efebe2`, near-black, one accent. Footage and photos in grayscale.
- 2-7 words per scene. Emphasise 1-2 meaning-carrying words (`emphasis`, word indexes).
- Alternate light and dark. Never use the same style three times running.
- The picture illustrates the words literally: a place gets a `card` image, a big number gets `swarm`, a negated idea gets `strike`, a turning point gets `red`.
- Open and close on the same composition (paper + accent disc + subject).

## project.json
| key | meaning |
|---|---|
| source | video or audio file (omit for a silent test) |
| words | path to words JSON |
| mode | `showcase` (monitor mockup) or `clean` (only the edit, full screen) |
| headline | top text in showcase; `\n` new line, `*word*` highlighted |
| app_name, prompt, speaker, topic, accent, highlight, cutout | labels and look |
| scenes[] | `words: [first,last]`, `style: paper\|dark\|red\|swarm`, `emphasis`, `strike`, `image`, `cutout: true`, `note` (chat line) |

`render.py` refuses to run unless scenes cover every word once and in order.

## Rules
- Never change, reorder or remove the speaker's words; only pauses are cut.
- Use footage and images the user has the right to use. Do not alter a real person's face or body, or attach them to words or endorsements they never gave.
- The mockup uses your own `app_name`; do not imitate another product's logo or claim a tool made something it did not.

## Limits of mode B
2D only: the spheres are CSS, not 3D renders, and there is no hoop or other modelled prop. For those, supply images per scene, or extend `assets/template.html` (for example with three.js).
