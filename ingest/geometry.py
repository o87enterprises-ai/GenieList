"""Floor plan image -> simple 3D geometry (wall boxes + floor boxes), all in percent of the plan image.

The plan's walls are thick black bars; text, door swings, window ticks and the little arrow marks are thin strokes.
So: threshold the dark pixels, drop everything thinner than a wall (morphological opening), and what is left is the
wall layout. The floor is whatever lies inside the walls once door gaps are bridged (closing, then flood-fill the
outside). Both are returned as lists of axis-aligned rectangles, which is all a 3D viewer needs to extrude.

Only rectilinear plans are handled well: slanted or curved walls come out as staircases of rectangles.
Nothing here is measured; positions are as accurate as the plan image is.
"""
import numpy as np
from scipy import ndimage as ndi
from PIL import Image


def _rects(mask, step):
    """merge a boolean mask into rectangles: runs along x, then stack identical runs along y. Returns pixel rects."""
    H, W = mask.shape
    out, open_runs = [], {}                       # open_runs[(x0, x1)] = y where the run started
    for y in range(H + 1):
        runs = set()
        if y < H:
            row = np.concatenate(([0], mask[y].astype(np.int8), [0]))
            d = np.diff(row)
            starts, ends = np.where(d == 1)[0], np.where(d == -1)[0]
            runs = set(zip(starts.tolist(), ends.tolist()))
        for run in list(open_runs):
            if run not in runs:                   # this run ended on the previous row
                y0 = open_runs.pop(run)
                out.append((run[0] * step, y0 * step, (run[1] - run[0]) * step, (y - y0) * step))
        for run in runs:
            open_runs.setdefault(run, y)
    return out


def plan_model(path, crop=None, masks=(), wall_dark=100, wall_min=7, bridge=260, step=3):
    """returns {size: [W, H], walls: [[x, y, w, h], ...], floor: [...], stats} with rects in percent of the image.
    crop / masks are the plan's own crop and arrow masks, in percent; pixels outside the crop or under a mask are ignored.
    wall_min: strokes thinner than this many pixels are not walls. bridge: gaps up to this many pixels along a wall
    (windows, doors, sliders) are treated as sealed when working out what is inside."""
    im = Image.open(path).convert('L')
    W, H = im.size
    g = np.asarray(im)
    inside_crop = np.ones_like(g, bool)
    if crop:
        inside_crop[:] = False
        x0, y0 = int(crop['x'] / 100 * W), int(crop['y'] / 100 * H)
        inside_crop[y0:int((crop['y'] + crop['h']) / 100 * H) + 1, x0:int((crop['x'] + crop['w']) / 100 * W) + 1] = True
    keep = inside_crop.copy()                     # where walls may be detected: not under the gallery-arrow masks
    for m in masks:
        keep[int(m['y'] / 100 * H):int((m['y'] + m['h']) / 100 * H) + 1, int(m['x'] / 100 * W):int((m['x'] + m['w']) / 100 * W) + 1] = False

    dark = (g < wall_dark) & keep
    walls = ndi.binary_opening(dark, structure=np.ones((wall_min, wall_min), bool))
    lab, n = ndi.label(walls)                     # drop specks and stray fragments
    if n:
        sizes = ndi.sum(walls, lab, range(1, n + 1))
        walls = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 400])

    # Bridge gaps ALONG each wall only (long thin line elements), so a window or door in an outer wall doesn't stop the
    # outline closing, and neighbouring wings of the plan are not merged into each other.
    closed = (ndi.binary_closing(walls, structure=np.ones((bridge, 1), bool), border_value=0) |
              ndi.binary_closing(walls, structure=np.ones((1, bridge), bool), border_value=0) | walls)
    closed = ndi.binary_closing(closed, structure=np.ones((9, 9), bool), border_value=0)
    # Seal small leaks (a window symbol next to a wall block leaves a gap of a few pixels), find what is outside, then give the
    # sealing band back to the outside so the floor does not grow past the outer walls.
    seal = 14
    sealed = ndi.binary_dilation(closed, iterations=seal)
    outside_lab, _ = ndi.label(~sealed)
    border = set(np.unique(np.concatenate([outside_lab[0], outside_lab[-1], outside_lab[:, 0], outside_lab[:, -1]])).tolist()) - {0}
    outside = ndi.binary_dilation(np.isin(outside_lab, list(border)), iterations=seal)
    floor = ~outside & ~walls & inside_crop
    floor = ndi.binary_opening(floor, structure=np.ones((5, 5), bool))      # trim slivers along wall edges

    def to_pct(rs):                                # compact [x, y, w, h] in percent of the image
        return [[round(x / W * 100, 2), round(y / H * 100, 2), round(w / W * 100, 2), round(h / H * 100, 2)] for x, y, w, h in rs]

    def small(m):                                  # work at 1/step resolution: far fewer rectangles, edges still straight
        hh, ww = (m.shape[0] // step) * step, (m.shape[1] // step) * step
        return m[:hh, :ww].reshape(hh // step, step, ww // step, step).mean(axis=(1, 3)) >= 0.5

    wr, fr = _rects(small(walls), step), _rects(small(floor), step)
    stats = dict(image=[W, H], wall_rects=len(wr), floor_rects=len(fr), wall_px=int(walls.sum()), floor_px=int(floor.sum()))
    return dict(size=[W, H], walls=to_pct(wr), floor=to_pct(fr), stats=stats), dict(walls=walls, floor=floor, closed=closed)
