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
| `units.*.plan.model` | Optional 3D cutaway of the unit: `{size:[W,H], walls:[[x,y,w,h]...], floor:[[x,y,w,h]...]}`, rectangles in percent of the plan image. Made by `ingest/geometry.py`. With it (and WebGL) the unit view is a 3D model; without it the flat plan is used |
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

## The 3D unit view

`unit3d.js` builds a cutaway from `plan.model` with three.js r128 (`vendor/three.min.js`, MIT, licence alongside). The
camera is a rig (look-at point, yaw, pitch, distance); every move is an animation of those four numbers:

- entering the unit: the camera swoops down from overhead into a three-quarter view while the building fades out
- entering a room: it glides toward that room, and the room's photo fades in over the last part of the move
- coming back: it starts inside the room and pulls out to the model
- drag the model to look around; hotspots float above the walls and follow it

It is a bare cutaway (extruded walls, a wood floor, soft shadows), not a furnished render. Windows and doors are simply
gaps in the walls. Without WebGL, or with `?flat=1`, or when the plan has no model, the tour falls back to the flat plan.

## Walking through the whole home

In a room, **next** and **previous** (buttons, arrow keys, or swiping) move through that room's photos. On the last photo
the button reads "Next: <area>"; pressing it:

1. fades the photo out while the camera pulls back to the whole plan
2. lights up the next area's hotspot for a beat
3. zooms into that area while its photos fade in

**Previous** retraces this, landing on the last photo of the earlier area. After the last area it loops to the first.
Areas with no spot on the plan (patio, grounds) are entered with a dissolve instead of a zoom. The flat-plan fallback
does the same with its 2D dive. Presses during a transition are ignored.

The order is `units.*.tourOrder` (a list of room ids) if given. Otherwise it starts at the entry (the room whose id or
name contains "foyer" or "entry", else the first one on the plan), always moves to the nearest room next so the camera
never jumps across the plan, then ends with the areas that have no spot on the plan.

## Autoplay

**Play tour** (on the unit panel, and **Pause** in the room bar) runs the same walk on a timer: each photo stays up for
4.5 seconds (`viewer.autoplayMs`, at least 500), a thin bar along the bottom counts it down, and it crosses between areas
exactly as above. It goes once around the whole home, then returns to the 3D plan and stops.

- Pause holds the current photo; Play carries on from there.
- Pressing next/previous (or swiping) while it plays keeps it playing, with a fresh countdown.
- Back, Esc, or tapping a room chip stops it (Esc or Back mid-move finishes the move first, then returns to the plan).
- Starting it from the middle of a tour plays one full lap from that room.
- It waits while the browser tab is hidden. `?dwell=NNN` overrides the time (the tests use it).

## Known quirk: opaque panels over the 3D canvas

A fully opaque element overlapping the full-screen WebGL canvas can make the browser drop the whole canvas (the model
vanished behind the backdrop on narrow and phone layouts). The info panel is therefore 99% opaque, which looks the same.
`tests/layout.e2e.cjs` checks the model is visible at six window sizes by reading real screenshots.

## How the motion is kept continuous

Nothing cuts, flashes or sits dead still:

- **Photo to photo:** the next photo fades in on top of the current one, which stays fully visible until the new one is
  fully there (fading both at once dips the picture toward black half-way). Two image slots swap roles each time. Quick
  presses are coalesced: the latest one wins.
- **Settling:** every photo arrives slightly pushed in, with a hint of sideways drift, and eases back to its frame over
  several seconds (about the length of its stay in autoplay), so a still picture always has a little life in it.
- **Area to area (next, previous, a room chip, autoplay):** one move, about 3.4 s. The camera lifts over the whole plan
  and comes back down into the next area without stopping on the overview. The old photo starts to dissolve once the camera
  is already rising, the next area's hotspot lights as the camera passes over, and the new photo dissolves in before the
  camera has landed.
- **On the plan:** the model turns very slowly while you look at it, easing in and out so it never jerks.
- **Words:** the caption fades between photos instead of snapping.
- With `prefers-reduced-motion` the drift, sway and long moves are switched off.

`tests/smooth.e2e.cjs` checks this: brightness through a photo change must not dip, the photo keeps drifting, and during an
area change the camera arcs without stalling and the photo layers overlap with the camera move.

## Picture quality

The tour can only be as sharp as the photos it is given. The sample photos are 1363 px wide (they came from gallery
screenshots), so on a large or retina screen they are stretched to about twice their size and look soft. Two things help:

- **Start from the originals.** MLS photos are normally 2000-4000 px wide. `ingest` flags any photo narrower than 1600 px
  (the editor shows it on the Photos step).
- **Resize once, properly.** `python ingest/webphotos.py SRC_DIR DST_DIR` enlarges small photos (up to 2x, to about 2700 px)
  with Lanczos resampling and a light sharpen, caps very large ones at 3200 px, and saves 4:4:4 progressive JPEG at
  quality 90. On the sample this measured about +30% edge sharpness at normal pixel density and +24% on retina, against
  the browser stretching the small file. It cannot add detail the photo does not contain. A higher JPEG quality on its own
  made no difference, and neither did removing `will-change` from the photo layers. Keep the untouched originals.

`?check=1` makes the page fetch every image and clip to prove they exist and show the green "valid" pill. It is off by
default so a visitor's browser does not download every photo up front; the tests and the editor's validation turn it on.
