# Browser smoke tests

Playwright scripts that drive the real pages. They print what they check and exit 1 on a page error or a failed
template validation.

```
npm i -D playwright && npx playwright install chromium     # once
python3 -m http.server 8765 &                              # from the repo root
node tests/template.e2e.js "?data=../ingest/out/listing.auto.json"   # building -> unit -> room -> back (2x), phone pass
node tests/multiunit.e2e.js                                # three zones: hover, enter, status, phone tap-then-tap
node tests/editor.e2e.js                                   # drag zone/hotspot, edit, move photos, validate, export, preview, reload
```

`BASE` (default `http://localhost:8765`) and `OUT` (screenshots, default the OS temp dir) can be set in the environment.
These are smoke tests, not assertions on every value; read the printed lines, especially after changing the editor.
