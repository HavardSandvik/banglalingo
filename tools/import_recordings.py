#!/usr/bin/env python3
"""Turn a zip from the app's Record page into lesson clips. Needs ffmpeg.

  python3 tools/import_recordings.py banglalingo-voice-Name.zip            # keeps clips that exist
  python3 tools/import_recordings.py banglalingo-voice-Name.zip --replace  # overwrites them

Each clip is trimmed, brought to the same level and saved as audio/<hash>.mp3.
"""
import hashlib, json, pathlib, re, subprocess, sys, tempfile, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
AUDIO = ROOT / "audio"
TRIM = "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08"

def ff(*args):
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)], capture_output=True, text=True)

def main():
    args = [a for a in sys.argv[1:] if a != "--replace"]
    if len(args) != 1:
        sys.exit(__doc__)
    course = json.loads((ROOT / "course.json").read_text(encoding="utf-8"))
    known = {i[0]: i[2] for u in course["units"] for i in u["words"] + u["sentences"] + u.get("more", [])}
    added = kept = 0
    with zipfile.ZipFile(args[0]) as z, tempfile.TemporaryDirectory() as tmp:
        for entry, bn in json.loads(z.read("lines.json")).items():
            if bn not in known:
                print("skipped, no longer in the course:", bn); continue
            out = AUDIO / (hashlib.sha1(bn.encode()).hexdigest()[:12] + ".mp3")
            if out.exists() and "--replace" not in sys.argv:
                kept += 1; continue
            if z.getinfo(entry).file_size > 5_000_000:
                print("skipped, too large:", known[bn]); continue
            src = pathlib.Path(tmp) / "clip"
            src.write_bytes(z.read(entry))
            m = re.search(r"max_volume: (-?[\d.]+) dB", ff("-i", src, "-af", "highpass=f=80,volumedetect", "-f", "null", "-").stderr)
            if not m or float(m[1]) < -45:
                print("skipped, silent or unreadable:", known[bn]); continue
            chain = f"highpass=f=80,volume={-2 - float(m[1])}dB,{TRIM},areverse,{TRIM},areverse,apad=pad_dur=0.05"
            made = pathlib.Path(tmp) / "clip.mp3"
            r = ff("-i", src, "-af", chain, "-ac", 1, "-ar", 44100, "-b:a", "64k", "-map_metadata", -1, made)
            if r.returncode:
                print("skipped, could not convert:", known[bn]); continue
            out.write_bytes(made.read_bytes()); added += 1
    have = {bn: n for bn in known if (AUDIO / (n := hashlib.sha1(bn.encode()).hexdigest()[:12] + ".mp3")).exists()}
    (AUDIO / "manifest.json").write_text(json.dumps(have, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{added} added, {kept} already there. {len(have)} of {len(known)} phrases have audio.")

main()
