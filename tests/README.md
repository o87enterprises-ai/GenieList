# Browser smoke tests

Playwright scripts that drive the real pages. They print what they check and exit 1 on a page error or a failed
template validation.

```
npm i -D playwright && npx playwright install chromium     # once
python3 -m http.server 8765 &                              # from the repo root
node tests/template.e2e.cjs "?data=../ingest/out/listing.auto.json"   # building -> unit -> room -> back (2x), phone pass
node tests/multiunit.e2e.cjs                                # three zones: hover, enter, status, phone tap-then-tap
node tests/walk.e2e.cjs "?data=../ingest/out/listing.auto.json"   # next-photo walk through every area, loops, previous retraces; add &flat=1 for the 2D fallback
node tests/autoplay.e2e.cjs                                # Play tour: a full lap in order, finishes on the plan, pause/resume, manual step, Esc
node tests/smooth.e2e.cjs                                  # no dip to black between photos; area-to-area is one continuous arc (samples every frame)
node tests/breakdown.e2e.cjs                                # exploded view: captions, layers part, tap to skip, replay, quick second visit, phone
node tests/layout.e2e.cjs                                  # the 3D model is actually visible on screen at six window sizes (reads real screenshots)
node tests/editor.e2e.cjs                                   # drag zone/hotspot, edit, move photos, validate, export, preview, reload
node scripts/build.mjs && node tests/auth.e2e.cjs           # reset and invite links, choosing a password, sign-up with a taken email; serves dist/ itself
```

`BASE` (default `http://localhost:8765`) and `OUT` (screenshots, default the OS temp dir) can be set in the environment.
The 3D unit view needs WebGL; the scripts launch Chromium with software GL (`--use-angle=swiftshader`), so it renders in
headless runs but slowly, and screenshots of tall WebGL canvases in phone emulation can come out blank (the canvas
buffer is fine; use a `clip` of about 420 px for those).
These are smoke tests, not assertions on every value; read the printed lines, especially after changing the editor.
