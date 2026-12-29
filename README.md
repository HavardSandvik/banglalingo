# Banglalingo

Short lessons in Bengali for English speakers. A static site: no build step, no backend, no tracking. Progress stays in the browser.

- `course.json`: all words, sentences and letters as `[Bengali, romanised, English, [other accepted word orders]]`. Edit this to change the course. Add sentences to an older unit under `more`, so lessons people have finished stay as they are.
- `app.js`, `style.css`: the app.
- `audio/`: optional MP3 clips. Without them the app uses the device's own Bengali voice, if it has one.
- `#record`: page where family record the lines on a phone and send them as one zip.
- `tools/import_recordings.py`: turns that zip into trimmed, evened-out clips in `audio/`.
- `tools/make_audio.py`: makes the clips and `audio/manifest.json`.

Run locally with `python3 -m http.server`. After a change, raise the `?v=` numbers in `index.html` so browsers fetch the new files.

The course is a machine-written draft until a native speaker has been through "Check the Bengali" (`#check`).

Font: Baloo Da 2, SIL Open Font License (`fonts/OFL.txt`).
