"""Validator storyboard format baru (PROMPT 2). Dipakai render.py sebelum render.

validate_storyboard(data) -> (storyboard_normalized, errors, warnings, estimasi_detik)
- errors bersifat fatal: render.py menolak jalan.
- warnings bersifat peringatan: tetap boleh render, ditampilkan ke pengguna.
"""

import re

LATAR_VALID = {"sawah", "jalan_desa", "halaman", "kebun", "dalam_rumah", "cutaway"}
WAKTU_VALID = {"pagi", "siang", "sore", "hujan"}
KAMERA_JENIS = {"wide", "medium", "closeup", "macro"}
KAMERA_GERAK = {"zoom_in", "zoom_out", "orbit", "pan", "diam"}
AKSI_VALID = {
    "diam", "jalan", "menunjuk", "tertawa", "menggaruk_kepala",
    "memanjat", "memanen", "jongkok", "lari",
}
EKSPRESI_VALID = {"netral", "senyum_sinis", "tertawa", "kaget", "marah", "sedih", "bangga"}
ANIMASI_VALID = {"diam", "jatuh", "tumbuh", "berayun", "bergerombol", "berjalan"}
BENTUK_VALID = {"sphere", "box", "cylinder", "cone"}
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
RATE_RE = re.compile(r"^[+-]?\d+%$")
PITCH_RE = re.compile(r"^[+-]?\d+Hz$")


def _num_list(v, length, default):
    if isinstance(v, (list, tuple)) and len(v) == length and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v):
        return [float(x) for x in v]
    return list(default) if default is not None else None


def _str(v, fallback=""):
    return v.strip() if isinstance(v, str) else fallback


def _hex(v, fallback):
    return v.strip() if isinstance(v, str) and HEX_RE.match(v.strip()) else fallback


def _fmt_signed(value, suffix):
    return f"{value:+d}{suffix}"


def _parse_pct(v, lo, hi, fallback, label, warnings):
    m = re.match(r"^([+-]?\d+)%$", v.strip()) if isinstance(v, str) else None
    if not m:
        warnings.append(f'{label}: format "{v}" tidak valid; dipakai {_fmt_signed(fallback, "%")}.')
        return _fmt_signed(fallback, "%")
    n = int(m.group(1))
    clamped = max(lo, min(hi, n))
    if clamped != n:
        warnings.append(f"{label}: nilai {n}% di luar rentang {lo}..{hi}%; di-clamp ke {_fmt_signed(clamped, '%')}.")
    return _fmt_signed(clamped, "%")


def _parse_hz(v, label, warnings):
    m = re.match(r"^([+-]?\d+)Hz$", v.strip()) if isinstance(v, str) else None
    if not m:
        warnings.append(f'{label}: format "{v}" tidak valid; dipakai +0Hz.')
        return "+0Hz"
    n = int(m.group(1))
    clamped = max(-15, min(20, n))
    if clamped != n:
        warnings.append(f"{label}: nilai {n}Hz di luar rentang -15..+20Hz; di-clamp ke {_fmt_signed(clamped, 'Hz')}.")
    return _fmt_signed(clamped, "Hz")


def _parse_jeda(v, label, warnings):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        warnings.append(f"{label}: jeda_ms tidak valid; dipakai 200.")
        return 200
    n = int(round(v))
    clamped = max(0, min(1200, n))
    if clamped != n:
        warnings.append(f"{label}: jeda_ms {n} di luar rentang 0..1200; di-clamp ke {clamped}.")
    return clamped


def _validate_frasa(frasa_in, narration, label, errors, warnings):
    """Validasi frasa opsional; mengembalikan daftar frasa ternormalisasi atau None."""
    if not isinstance(frasa_in, list) or not frasa_in:
        errors.append(f'{label}: "frasa" harus array berisi minimal 1 frasa.')
        return None
    out = []
    teks_parts = []
    prev_setting = None
    for fi, f in enumerate(frasa_in):
        flabel = f"{label} frasa {fi + 1}"
        if not isinstance(f, dict):
            errors.append(f"{flabel} bukan objek.")
            continue
        teks = _str(f.get("teks"))
        if not teks:
            errors.append(f'{flabel}: "teks" kosong.')
        elif len(teks.split()) < 3:
            warnings.append(f'{flabel}: hanya {len(teks.split())} kata (sebaiknya minimal 3 kata).')
        teks_parts.append(teks)
        rate = _parse_pct(f.get("rate", "+0%"), -20, 20, 0, f"{flabel} rate", warnings)
        pitch = _parse_hz(f.get("pitch", "+0Hz"), f"{flabel} pitch", warnings)
        volume = _parse_pct(f.get("volume", "+0%"), -20, 20, 0, f"{flabel} volume", warnings)
        jeda = _parse_jeda(f.get("jeda_ms", 200), flabel, warnings)
        setting = (rate, pitch, volume)
        if prev_setting is not None and setting == prev_setting:
            warnings.append(f"{flabel}: setelan sama persis dengan frasa sebelumnya (sebaiknya dibedakan).")
        prev_setting = setting
        out.append({"teks": teks, "rate": rate, "pitch": pitch, "volume": volume, "jeda_ms": jeda})
    gabungan = " ".join(" ".join(teks_parts).split())
    naskah = " ".join(narration.split())
    if gabungan and gabungan != naskah:
        errors.append(f'{label}: gabungan teks frasa tidak sama dengan "narration". Gabungan: "{gabungan[:80]}…" vs narration: "{naskah[:80]}…"')
    return out


def validate_storyboard(data):
    errors, warnings = [], []
    if not isinstance(data, dict):
        return None, ["Storyboard harus berupa objek JSON {...}."], warnings, 0.0

    sb = {}

    # --- judul & peringatan -------------------------------------------------
    judul = _str(data.get("judul"))
    if not judul:
        errors.append('Judul wajib diisi ("judul" kosong).')
    sb["judul"] = judul or "Video Tanpa Judul"
    peringatan = data.get("peringatan")
    sb["peringatan"] = peringatan.strip() if isinstance(peringatan, str) and peringatan.strip() else None

    # --- tts ----------------------------------------------------------------
    tts_in = data.get("tts") if isinstance(data.get("tts"), dict) else {}
    voice = _str(tts_in.get("voice")) or "id-ID-ArdiNeural"
    rate = _str(tts_in.get("rate")) or "+8%"
    pitch = _str(tts_in.get("pitch")) or "-2Hz"
    if not RATE_RE.match(rate):
        warnings.append(f'tts.rate "{rate}" tidak berbentuk persen (mis. "+8%"); dipakai +8%.')
        rate = "+8%"
    if not PITCH_RE.match(pitch):
        warnings.append(f'tts.pitch "{pitch}" tidak berbentuk Hz (mis. "-2Hz"); dipakai -2Hz.')
        pitch = "-2Hz"
    sb["tts"] = {"voice": voice, "rate": rate, "pitch": pitch}

    # --- karakter ------------------------------------------------------------
    karakter_in = data.get("karakter")
    karakter = []
    if not isinstance(karakter_in, list) or not karakter_in:
        errors.append('"karakter" wajib berupa array berisi minimal 1 karakter.')
        karakter_in = []
    for i, k in enumerate(karakter_in):
        if not isinstance(k, dict):
            warnings.append(f"karakter[{i}] bukan objek; dilewati.")
            continue
        karakter.append({
            "id": _str(k.get("id")) or f"karakter{i + 1}",
            "nama": _str(k.get("nama")) or f"Karakter {i + 1}",
            "baju": _hex(k.get("baju"), "#3b82f6"),
            "penutup_kepala": _str(k.get("penutup_kepala")),
        })
    sb["karakter"] = karakter
    karakter_ids = {k["id"] for k in karakter}

    # --- props ---------------------------------------------------------------
    props = []
    props_in = data.get("props") if isinstance(data.get("props"), list) else []
    if data.get("props") is not None and not isinstance(data.get("props"), list):
        warnings.append('"props" bukan array; dianggap kosong.')
    for i, p in enumerate(props_in):
        if not isinstance(p, dict):
            warnings.append(f"props[{i}] bukan objek; dilewati.")
            continue
        bentuk_out = []
        bentuk_in = p.get("bentuk") if isinstance(p.get("bentuk"), list) else []
        for j, b in enumerate(bentuk_in):
            if not isinstance(b, dict) or b.get("tipe") not in BENTUK_VALID:
                warnings.append(f'props[{i}].bentuk[{j}] tipe tidak dikenal; dilewati.')
                continue
            ukuran_in = b.get("ukuran") if isinstance(b, dict) else None
            if isinstance(ukuran_in, (list, tuple)) and ukuran_in and all(isinstance(x, (int, float)) for x in ukuran_in):
                ukuran = [float(x) for x in ukuran_in]
            else:
                ukuran = [0.3, 0.3, 0.3]
                warnings.append(f"props[{i}].bentuk[{j}] ukuran tidak valid; dipakai [0.3,0.3,0.3].")
            item = {
                "tipe": b["tipe"],
                "ukuran": ukuran,
                "posisi": _num_list(b.get("posisi"), 3, [0, 0, 0]),
                "warna": _hex(b.get("warna"), "#9ca3af"),
            }
            rotasi = _num_list(b.get("rotasi"), 3, None)
            if rotasi is not None:
                item["rotasi"] = rotasi
            bentuk_out.append(item)
        props.append({"id": _str(p.get("id")) or f"prop{i + 1}", "bentuk": bentuk_out})
    sb["props"] = props
    prop_ids = {p["id"] for p in props}

    # --- scenes --------------------------------------------------------------
    scenes_in = data.get("scenes")
    if not isinstance(scenes_in, list) or not scenes_in:
        errors.append('"scenes" wajib berupa array berisi minimal 1 scene.')
        scenes_in = []
    scenes = []
    estimasi = 0.0
    for si, s in enumerate(scenes_in):
        label = f"scene {si + 1}"
        if not isinstance(s, dict):
            errors.append(f"{label} bukan objek; periksa kembali JSON-nya.")
            continue
        narration = _str(s.get("narration"))
        if not narration:
            errors.append(f'{label}: "narration" kosong (TTS butuh teks).')
        latar = _str(s.get("latar")) or "sawah"
        if latar not in LATAR_VALID:
            warnings.append(f'{label}: latar "{latar}" tidak dikenal; dipakai "sawah".')
            latar = "sawah"
        waktu = _str(s.get("waktu")) or "pagi"
        if waktu not in WAKTU_VALID:
            warnings.append(f'{label}: waktu "{waktu}" tidak dikenal; dipakai "pagi".')
            waktu = "pagi"

        kamera_in = s.get("kamera") if isinstance(s.get("kamera"), dict) else {}
        jenis = _str(kamera_in.get("jenis")) or "medium"
        if jenis not in KAMERA_JENIS:
            warnings.append(f'{label}: kamera.jenis "{jenis}" tidak dikenal; dipakai "medium".')
            jenis = "medium"
        gerak = _str(kamera_in.get("gerak")) or "diam"
        if gerak not in KAMERA_GERAK:
            warnings.append(f'{label}: kamera.gerak "{gerak}" tidak dikenal; dipakai "diam".')
            gerak = "diam"

        aktor_out = []
        aktor_in = s.get("aktor") if isinstance(s.get("aktor"), list) else []
        if len(aktor_in) > 2:
            warnings.append(f"{label}: aktor lebih dari 2 (maksimal 2 karakter aktif per shot).")
        for ai, a in enumerate(aktor_in):
            if not isinstance(a, dict):
                continue
            aid = _str(a.get("id"))
            if aid and karakter_ids and aid not in karakter_ids:
                warnings.append(f'{label}: aktor "{aid}" tidak ada di daftar karakter; tetap digambar dengan warna default.')
            aksi = _str(a.get("aksi")) or "diam"
            if aksi not in AKSI_VALID:
                warnings.append(f'{label}: aksi "{aksi}" tidak dikenal; dipakai "diam".')
                aksi = "diam"
            ekspresi = _str(a.get("ekspresi")) or "netral"
            if ekspresi not in EKSPRESI_VALID:
                warnings.append(f'{label}: ekspresi "{ekspresi}" tidak dikenal; dipakai "netral".')
                ekspresi = "netral"
            aktor_out.append({
                "id": aid or f"karakter{ai + 1}",
                "posisi": _num_list(a.get("posisi"), 3, [0, 0, 0]),
                "aksi": aksi,
                "ekspresi": ekspresi,
            })

        objek_out = []
        objek_in = s.get("objek") if isinstance(s.get("objek"), list) else []
        for oi, o in enumerate(objek_in):
            if not isinstance(o, dict):
                continue
            prop_id = _str(o.get("prop"))
            if prop_id and prop_ids and prop_id not in prop_ids:
                warnings.append(f'{label}: objek memakai prop "{prop_id}" yang tidak terdaftar; digambar kotak abu-abu.')
            animasi = _str(o.get("animasi")) or "diam"
            if animasi not in ANIMASI_VALID:
                warnings.append(f'{label}: animasi "{animasi}" tidak dikenal; dipakai "diam".')
                animasi = "diam"
            jumlah = o.get("jumlah")
            jumlah = int(jumlah) if isinstance(jumlah, (int, float)) and jumlah > 0 else 1
            objek_out.append({
                "prop": prop_id or f"prop{oi + 1}",
                "posisi": _num_list(o.get("posisi"), 3, [0, 0, 0]),
                "jumlah": min(jumlah, 30),
                "animasi": animasi,
            })

        sfx = s.get("sfx")
        if sfx is not None and not isinstance(sfx, str):
            warnings.append(f"{label}: sfx harus string atau null; diabaikan.")
            sfx = None

        scene_out = {
            "id": si + 1,
            "narration": narration,
            "latar": latar,
            "waktu": waktu,
            "kamera": {"jenis": jenis, "gerak": gerak, "target": _str(kamera_in.get("target"))},
            "aktor": aktor_out,
            "objek": objek_out,
            "sfx": sfx.strip() if isinstance(sfx, str) and sfx.strip() else None,
        }
        if s.get("frasa") is not None:
            frasa_out = _validate_frasa(s.get("frasa"), narration, label, errors, warnings)
            if frasa_out is not None:
                scene_out["frasa"] = frasa_out
        scenes.append(scene_out)
        if narration:
            estimasi += len(narration.split()) / 2.3 + 0.3

    sb["scenes"] = scenes
    return sb, errors, warnings, estimasi


if __name__ == "__main__":
    import json
    import sys

    src = sys.argv[1] if len(sys.argv) > 1 else "storyboard.json"
    with open(src, encoding="utf-8") as f:
        data = json.load(f)
    sb, errs, warns, est = validate_storyboard(data)
    for w in warns:
        print(f"PERINGATAN: {w}")
    if errs:
        for e in errs:
            print(f"ERROR: {e}")
        sys.exit(1)
    print(f"OK: {sb['judul']} — {len(sb['scenes'])} scene, estimasi {est:.1f} detik.")
