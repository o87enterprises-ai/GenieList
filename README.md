# GenieList

Turns a listing's photos and floor plan into an interactive, Solenne-style tour: hover the building, step into the unit,
tap a room on the floor plan, and glide into its photos. Working name.

```
photos + floor plan --> ingest/  --> listing.json + review list --> editor/  --> listing.json --> template/ (the tour)
```

| Folder | What it is | State |
|---|---|---|
| `template/` | The tour viewer. Plain HTML/CSS/JS plus vendored three.js, no build. Everything comes from one `listing.json`. A 3D cutaway of the unit built from the real plan, with camera transitions between building, unit and room; optional per-step video clips; multi-unit; phone layouts; flat-plan fallback | working |
| `ingest/` | Prototype that builds `listing.json` from a folder of photos that includes the floor plan: reads rooms/sizes/hotspots and the wall layout from the plan (OCR + image analysis), sorts photos into rooms (CLIP), finds borders/watermark/gallery arrows. Runs locally | prototype, scored on one listing |
| `editor/` | Agent-facing editor: fix the unit zone, hotspots, room names/sizes and photo placement; preview at desktop/phone size; validate; export | working, no accounts yet |
| `db/` | Accounts, tours, usage ledger and the free-use / trial / credit / subscription rules, as Postgres (Supabase) migrations with tests. See `docs/entitlements.md` | rules written and tested locally; not applied to any project yet |
| `tests/` | Playwright smoke tests for the three tour modules above | working |
| `samples/king-city/` | A real active listing's photos (JPEG, 6 MB) used by the demos and tests | see note below |

## Try it

```
python3 -m http.server 8000        # from the repo root
# tour:    http://localhost:8000/template/
# editor:  http://localhost:8000/editor/        (edits the ingest output)
# ingest:  see ingest/README.md (Python, local models, no API keys)
```

## Decisions so far

- **A floor plan is required.** Photos alone can't give dimensions; ingest stops with `NO_PLAN` instead of guessing.
- **Real photos only.** No generated imagery or generated fly-throughs between photos: MLS and NAR rules (and California
  AB 723) push toward labelled, unaltered images, and invented rooms would be a liability. The generated page says
  rooms, sizes and hotspots were read from the plan by software and photos are unaltered. Have counsel confirm wording.
- **People stay in the loop.** Anything the software is unsure about becomes a task in the editor.

## What's not built

- Sign-in screens, taking payment, photo storage, and the public page per published tour. (The one-free-use, trial and credit rules exist in `db/` but are not connected to anything yet.)
- A hosted vision model for captions and for the photo-to-room mix-ups (dining vs living, entry vs hall).
- Ingest is tuned on one listing; generality is unproven. Reading the street number to place the unit zone is unreliable
  (worked once on a lossless PNG, not on the JPEGs), so the zone is usually a flagged guess the agent drags into place.
- Crop/mask editing, multi-unit editing, generating a rough layout when there is no plan.

## Sample data note

`samples/king-city/photos/` are the photos of one real, active listing (agent details replaced with a placeholder),
kept only for testing. They belong to the photographer/brokerage. Replace them with your own or licensed photos before
this repo or any demo built from it is made public or sold.
