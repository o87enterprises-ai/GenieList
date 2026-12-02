# editor: agent-facing tour editor

Where an agent reviews what `../ingest/` produced and fixes it before the tour goes out. No build step.

```
python3 -m http.server            # from the repo root
open http://localhost:8000/editor/                               # edits ../ingest/out/listing.auto.json
open "http://localhost:8000/editor/?data=PATH.json&report=PATH.json"   # any other ingest output
```

## What the agent does

| Step | What they can fix |
|---|---|
| Details | Address, price, beds/baths, status, description, highlights, agent info, unit name, accent colour |
| Building | Drag the gold box onto the unit's entrance (corners resize); swap the building photo |
| Floor plan | Drag hotspots on the real plan; edit room names and sizes; add or remove rooms; show/hide a room on the plan |
| Photos | Drag photos between rooms (or use "Move to..."), reorder, caption, mark a photo as the building photo, set photos aside as "Not used" |
| Review & export | Checklist, the real template's validation, Preview (desktop or phone size), Download `listing.json` |

Every item the software was unsure about (`report.items` from ingest) shows up where it can be fixed, with a count on the
step, and clears when the agent fixes it or presses "Looks right". Edits autosave in the browser (localStorage) and survive
a reload; "Discard my edits" starts over.

## How it fits together

- **Contract with ingest:** `listing.auto.json` plus `report.json`. The report's `items[]` are structured
  (`{id, type, step, text, file?, room?}`); the types are `size-repaired`, `size-missing`, `photo-unsure`, `room-empty`,
  `zone-guess`, `building-photo`, `plan-unreadable`.
- **No second copy of the rules:** validation runs in a hidden frame of `../template/`, so what the editor accepts is
  exactly what the tour accepts. Preview is the same template, fed the unsaved edits through a blob URL.
- **Export:** rooms with no photos are dropped (the template needs at least one per room). The floor plan is required;
  ingest refuses to run without one.

## Tested

Browser test of every step (drag zone and resize, drag a hotspot, edit a size, move a photo, drop a photo into
"Not used", validate, export, preview at desktop and phone size, reload keeps edits) and a phone-width pass with no
horizontal overflow.

## Not built yet

- **No accounts or publishing.** "Download listing.json" is the hand-off; hosting, login, billing and the free-trial /
  one-free-use logic are separate work.
- **No crop/mask editing.** Border, watermark and arrow detection are trusted; if one is wrong the agent can't adjust it.
- **No captions suggestions or auto-fixes** for flagged photos (that wants a hosted vision model).
- **One unit, one zone.** Multi-unit buildings aren't editable here yet.
- Drag-and-drop between rooms was verified with synthesized drag events; "Move to..." is the main path (and the only one on phones).
