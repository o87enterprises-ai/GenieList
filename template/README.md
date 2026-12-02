# Listing tour template (Solenne-style)

A data-driven listing experience: **building → unit floor plan → room**. Hover the building, push into the unit, tap a
hotspot on the floor plan, and glide into that room's photos. Everything about a listing lives in `listing.json`;
`template.js` / `template.css` never change per listing.

Run: `python3 -m http.server` from the repo root, then open `http://localhost:8000/template/`.
`?data=other.json` loads a different listing file; a plain `#name` hash loads `name.json` (e.g. `index.html#multiunit`).

## How the transitions work

Each view is an image on a pixel-sized plane moved with CSS transforms.

| Step | With a clip | Without a clip (code fallback) |
|---|---|---|
| Building → unit | camera pushes into the zone, then the clip plays | push-in, then the plan dives in and dissolves |
| Unit → room | clip for that room plays | camera dives toward the hotspot while the photo settles in |
| Back | reverse clip (`rev`) | dissolve out / ease back |

Clips are optional per step. A real existing home normally uses no clips (real photos only). A pre-construction project
can add rendered fly-throughs the same way, one file per step.

## listing.json (schemaVersion 2)

| Key | Notes |
|---|---|
| `agent`, `property`, `theme.accent` | Header, hover card, panel, brand colour |
| `viewer.photoCrop` | `{x,y,w,h}` percent. Crops borders, watermarks and baked-in gallery arrows off every room photo |
| `building.image`, `building.crop`, `building.alt` | The "tower" layer: an exterior photo or render |
| `building.zones[]` | `{unit, label, rect:{x,y,w,h}}`, percent of the building image. One zone per unit (a tower has one per floor) |
| `units{id}` | `name`, optional `beds/baths/sqft/price/status/copy` (each falls back to `property`), `plan`, `rooms[]` |
| `units.*.plan` | `image`, `crop` (percent, trims the view), `mask[]` (percent rects painted white over artifacts), `note` |
| `units.*.rooms[]` | `{id, name, size, plan:{x,y}\|null, photos:[{src,caption}]}`. `x`/`y` are percent of the plan image. `plan: null` = no hotspot (patio, grounds) but still listed |
| `clips{}` | Optional. Keys: `<unitId>_enter` and `<unitId>_<roomId>`. Values: `{src, rev, rate}` |
| `tour.walkthroughUrl` / `tour.embedUrl` | "3D Walkthrough" link (any page that shows a 3D walkthrough) / "3D Scan" overlay (Matterport etc.) |

## Validation

On load the page checks the JSON (required fields, zone→unit links, rect and hotspot ranges, clip keys) and that every
image and clip file exists. A red box lists problems; a green pill means the listing is valid.

## New listing checklist

1. Copy `listing.json`; swap in the building photo, floor plan and room photos.
2. Draw the zone: set `building.zones[0].rect` around the unit's entrance or floor (percent of the building image).
3. Place hotspots: for each room set `plan.x` / `plan.y` (percent from the top-left of the plan image).
4. Set `building.crop`, `plan.crop`, `viewer.photoCrop` and `plan.mask` only as needed to hide borders and stray UI.
5. Optionally add clips. Load the page and fix whatever the validator reports.

## Multiple units

`multiunit.json` is a **test fixture**, not a real listing: Unit #2 is the real condo, and Test Unit #1 and #3 are
labelled placeholders that reuse its layout and photos with different specs, prices and statuses. It shows what a
multi-unit listing needs: one `building.zones[]` entry and one `units{}` entry per unit. Each unit can have its own
plan, rooms, price and status (Active / Reserved / Sold), and hovering a zone shows that unit's card. On touch devices
the first tap selects a zone and the second enters it. A tower works the same way, with one thin zone per floor.
The validator warns if two zones overlap.
