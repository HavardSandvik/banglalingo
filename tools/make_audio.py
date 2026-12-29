#!/usr/bin/env python3
"""Make the audio clips once, with Google Cloud Text-to-Speech (Indian Bengali).

  export GOOGLE_TTS_KEY=...          # never commit this
  python3 tools/make_audio.py        # makes only the clips that are missing
  python3 tools/make_audio.py --list # shows which file belongs to which phrase

To use a family recording, save it as audio/<name shown by --list>.mp3 and run
the script again: existing files are never overwritten.
"""
import base64, hashlib, json, os, pathlib, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
AUDIO = ROOT / "audio"
VOICE = os.environ.get("TTS_VOICE", "bn-IN-Chirp3-HD-Aoede")

def name(text):
    return hashlib.sha1(text.encode()).hexdigest()[:12] + ".mp3"

def synth(text, key):
    body = json.dumps({"input": {"text": text}, "voice": {"languageCode": "bn-IN", "name": VOICE},
                       "audioConfig": {"audioEncoding": "MP3"}}).encode()
    req = urllib.request.Request("https://texttospeech.googleapis.com/v1/text:synthesize", body,
                                 {"Content-Type": "application/json", "X-Goog-Api-Key": key})
    with urllib.request.urlopen(req, timeout=60) as r:
        return base64.b64decode(json.load(r)["audioContent"])

def main():
    course = json.loads((ROOT / "course.json").read_text(encoding="utf-8"))
    lines = [(i[0], i[1]) for u in course["units"] for i in u["words"] + u["sentences"] + u.get("more", [])]
    if "--list" in sys.argv:
        for bn, ro in lines:
            print(name(bn), "have" if (AUDIO / name(bn)).exists() else "----", bn, "|", ro)
        return
    key = os.environ.get("GOOGLE_TTS_KEY")
    try:
        for bn, ro in lines:
            f = AUDIO / name(bn)
            if not f.exists() and key:
                f.write_bytes(synth(bn, key))
                print("made", f.name, ro)
    finally:
        have = {bn: name(bn) for bn, _ in lines if (AUDIO / name(bn)).exists()}
        (AUDIO / "manifest.json").write_text(json.dumps(have, ensure_ascii=False, indent=0), encoding="utf-8")
        print(f"{len(have)} of {len(lines)} phrases have audio")
    if not key and len(have) < len(lines):
        print("Set GOOGLE_TTS_KEY to make the rest.")

main()
