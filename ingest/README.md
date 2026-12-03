# ingest: listing photos -> tour listing.json (prototype)

Turns a folder of listing photos (the floor plan may be one of them) into the `listing.json` that `../template/` plays
as the Solenne-style tour. Agent and property facts (address, price, beds ...) are form fields passed with `--meta`;
everything else is read from the images. Runs locally, no API keys.

```
python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python ingest.py ../samples/king-city/photos --meta meta.example.json --out out/listing.auto.json \
    --prefix ../samples/king-city/photos/ --report out/report.json
.venv/bin/python score.py out/listing.auto.json ../template/listing.json      # compare with a hand-built listing
# view it: python3 -m http.server (repo root), open /template/index.html?data=../ingest/out/listing.auto.json
```

## What it does

| Step | How | Result on the King City listing |
|---|---|---|
| Find the floor plan | CLIP zero-shot + "mostly white and colourless" check | found `listing-32.jpg`; with the plan removed it stops with `NO_PLAN` instead of guessing |
| Gallery arrows baked into photos | near-white pixels that repeat across the photos | both arrows found; masked on the plan |
| Borders, watermark | row/column statistics, OCR of the corners | `photoCrop` overlap with the hand-built crop 0.98 |
| Read the plan | OCR (RapidOCR) of room labels + printed sizes | 7/7 rooms, 7/7 names, 7/7 sizes (1 repaired, flagged for review) |
| Hotspots | label position + a fixed offset below the size line | 6/7 within 6 points of the hand-placed ones; the 7th (hall) is a judgement call |
| 3D model of the unit | `geometry.py`: thick dark bars in the plan are walls (thin strokes are text), gaps along walls are bridged to find the floor | 44 wall boxes + 59 floor boxes for the sample plan; floor covers 71% of the plan area. If too little floor or too few walls are found the model is left out and flagged |
| Photos -> rooms | CLIP zero-shot, prompt ensembles, low-margin photos flagged | 26/30 exact (27/30 counting outdoor vs outdoor) |
| Building photo + unit zone | exterior shots ranked by CLIP; tries to read the street number from the facade to centre the zone | **Plate reading is unreliable**: found `1490` once on the original PNG, nothing on the JPEG samples. When it fails the zone is centred as a guess and flagged (`zone-guess`) for the agent to drag in the editor. The building photo choice (front-on shot) did not depend on it |

`out/` holds the generated listing, the full report and the score. The generated JSON loads in the template with
0 validation errors and the whole building -> unit -> room flow runs. (Re-run on the JPEG sample photos in this repo: same scores, except the street number is no longer found.)

## Read these numbers carefully

- **One listing, tuned in-sample.** The thresholds (arrow detection, plan-wall detection, OCR repair, prompt wording)
  were adjusted while looking at this listing, and a couple of prompts were worded after seeing its photos. Treat the
  scores as an upper bound. The only held-out checks so far: shuffled filenames give identical results (31/31), and a
  folder with no plan fails clearly. Generality needs 5-10 more real listings.
- **The reference is mine.** `../template/listing.json` was built by hand. Some photo-to-room calls (05 foyer vs
  living, 06 hall) are judgement calls, so 26/30 is not 26/30 of "truth".
- **Misses:** photos 08 and 10 (dining) land in the living room; photo 05 (foyer) too. The tool flags low-margin
  photos for review (`REVIEW:` lines) but does not catch all of them.

## Photo resolution

Ingest adds a review item when photos are narrower than 1600 px (the sample's are 1363 px). `webphotos.py` prepares photos for
the web (see `template/README.md`, "Picture quality"); run it on the originals, not on already compressed copies.

## About the 3D model

The model comes straight from the plan image: wall positions are only as accurate as the plan. It handles rectilinear
plans (slanted or curved walls become staircases of boxes) and has no measurements, furniture, doors or windows. There is
no ground truth for it, so the only check is that it looks like the plan; the sample matches by eye.

## Not built (and what that means for a product)

- **No plan, no tour.** Photos alone cannot give dimensions; there is no schematic fallback yet.
- **No captions.** A hosted vision model would write them (and could fix the dining/living mix-ups); this prototype
  stays local so it can be scored.
- **Coloured or furnished plans** fail the plan check; pass them with `--plan`.
- **Multi-unit buildings and towers** need one zone per unit; only one unit is produced.
- **Hand-off UI.** The report's `REVIEW:` items (low-confidence photos, a repaired size, an un-found street number)
  are what an agent-facing editor would show for a quick fix before publishing.
- **Compliance wording.** The generated page says rooms, sizes and hotspots were read from the plan by software and that
  photos are unaltered. Confirm the final wording with counsel before selling this.
