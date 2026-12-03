#!/usr/bin/env python3
"""Photos (+ optional floor plan) -> listing.json for the Solenne-style tour template (schema v2).

Prototype. Every step is local and deterministic enough to score against a hand-built listing (see score.py):

  1. find the floor plan among the photos           CLIP zero-shot
  2. detect the gallery UI baked into the photos     consensus of near-white pixels across all photos
  3. detect borders and watermarks                   row/column statistics + OCR of the corners
  4. read the plan: room names, sizes, hotspots      OCR (RapidOCR)
  5. sort photos into plan rooms                     CLIP zero-shot against room descriptions
  6. place the unit zone on the building photo       OCR for the street number on the facade

Agent / property facts (address, price, beds ...) are form fields, not inferred: pass them with --meta.
Anything the pipeline is unsure about is written to the "review" list in the report so a person can fix it.
"""
import argparse, glob, json, os, re, sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # lets `import geometry` work even under python -I
from geometry import plan_model

PROMPTS = {  # several descriptions per class; their embeddings are averaged (standard CLIP prompt ensembling)
    'living': ['a photo of a living room with chairs, a lamp and carpet', 'a photo of a living room interior with a large window', 'a photo of a sitting room with armchairs and a side table'],
    'dining': ['a photo of a dining area with a small table and chairs', 'a photo of a dining table with chairs under a chandelier', 'a photo of a small dining nook next to a window'],
    'kitchen': ['a photo of a kitchen with wood cabinets, a stove and a sink', 'a photo of a kitchen counter with a dishwasher and a refrigerator', 'a photo of a galley kitchen'],
    'bedroom': ['a photo of a bedroom with a bed and closets', 'a photo of a bedroom with a bed, a window and carpet', 'a photo of a guest room with a bed'],
    'bath': ['a photo of a bathroom with a toilet, a sink and a shower curtain', 'a photo of a bathroom vanity and mirror', 'a photo of a bathroom with a bathtub'],
    'foyer': ['a photo of a front door entryway', 'a photo of a front door with potted plants', 'a photo of an entry hall inside a home'],
    'hall': ['a photo of a narrow hallway with closet doors', 'a photo of a corridor inside a home', 'a photo of a hallway with doors and carpet'],
    'laundry': ['a photo of a laundry room with a washer and dryer', 'a photo of a utility room'],
    'closet': ['a photo of a walk-in closet', 'a photo of a closet with shelves'],
    'office': ['a photo of a home office with a desk', 'a photo of a study with a desk and bookshelf'],
    'exterior': ['a photo of the front of a brick apartment building seen from the street', 'a photo of a brick building exterior with shrubs and trees', 'a photo of a house from outside with a walkway and landscaping'],
    'patio': ['a photo of a covered patio with outdoor chairs', 'a photo of a porch or deck with a view of a garden'],
    'grounds': ['a photo of a green lawn, garden or pond with trees', 'a photo of a community garden with patio tables and umbrellas'],
    'plan': ['an architectural floor plan drawing in black and white', 'a floor plan with room labels and measurements'],
}
ROOM_KINDS = {  # plan label keyword -> kind
    'living': 'living', 'dining': 'dining', 'kitchen': 'kitchen', 'bed': 'bedroom', 'bath': 'bath', 'foyer': 'foyer',
    'entry': 'foyer', 'hall': 'hall', 'laundry': 'laundry', 'closet': 'closet', 'office': 'office',
}


def pct(v, total):
    return round(float(v) / total * 100, 1)


def load_photos(folder):
    files = sorted(f for f in glob.glob(os.path.join(folder, '*')) if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')))
    return files


# ---------------------------------------------------------------- CLIP
class Clip:
    def __init__(self):
        from fastembed import ImageEmbedding, TextEmbedding
        self.img = ImageEmbedding('Qdrant/clip-ViT-B-32-vision')
        self.txt = TextEmbedding('Qdrant/clip-ViT-B-32-text')

    @staticmethod
    def _norm(a):
        a = np.array(list(a), dtype=np.float32)
        return a / np.linalg.norm(a, axis=1, keepdims=True)

    def images(self, paths):
        return self._norm(self.img.embed(paths))

    def texts(self, classes):
        """one embedding per class: the normalised mean of that class's prompts"""
        out = []
        for prompts in classes:
            e = self._norm(self.txt.embed(prompts)).mean(axis=0)
            out.append(e / np.linalg.norm(e))
        return np.stack(out)


def classify(img_emb, txt_emb):
    """softmax over prompts (CLIP's usual temperature of 100); returns (n_images, n_prompts) probabilities."""
    logits = 100.0 * img_emb @ txt_emb.T
    logits -= logits.max(axis=1, keepdims=True)
    p = np.exp(logits)
    return p / p.sum(axis=1, keepdims=True)


# ---------------------------------------------------------------- borders, watermark, gallery UI
def border_fractions(arr):
    """fraction of the image that is a flat (white/grey) border on each side. arr: HxWx3 uint8"""
    g = arr.mean(axis=2)
    H, W = g.shape
    flat_row = g[:, int(W * .1):int(W * .9)].std(axis=1) < 6
    top = 0
    while top < H and flat_row[top]:
        top += 1
    bot = 0
    while bot < H and flat_row[H - 1 - bot]:
        bot += 1
    inner = g[top:H - bot] if top + bot < H else g
    flat_col = inner.std(axis=0) < 9
    left = 0
    while left < W and flat_col[left]:
        left += 1
    right = 0
    while right < W and flat_col[W - 1 - right]:
        right += 1
    return dict(top=top / H * 100, bottom=bot / H * 100, left=left / W * 100, right=right / W * 100)


def gallery_ui(arrs):
    """The photos were saved from a gallery viewer, so every one carries the same prev/next arrows. Near-white
    pixels that repeat across (almost) all photos, inside the mid-height edge strips, are that overlay."""
    h, w = arrs[0].shape[:2]
    acc = np.zeros((h, w), np.float32)
    for a in arrs:
        acc += (a.min(axis=2) >= 170)
    frac = acc / len(arrs)
    y0, y1 = int(h * .38), int(h * .62)
    boxes = {}
    for side, (x0, x1) in {'left': (int(w * .015), int(w * .10)), 'right': (int(w * .90), int(w * .985))}.items():
        m = frac[y0:y1, x0:x1] >= 0.9
        ys, xs = np.where(m)
        if len(xs) < 30:
            continue
        boxes[side] = dict(x=pct(x0 + xs.min(), w), y=pct(y0 + ys.min(), h), w=pct(xs.max() - xs.min() + 1, w), h=pct(ys.max() - ys.min() + 1, h))
    return boxes


def ink_bbox(arr, thresh=90, min_run=0.08):
    """bounding box of the plan's walls: rows/columns holding at least min_run (fraction of the other side) dark pixels"""
    g = arr.mean(axis=2)
    H, W = g.shape
    dark = g < thresh
    rows = np.where(dark.sum(axis=1) >= W * min_run)[0]
    cols = np.where(dark.sum(axis=0) >= H * min_run)[0]
    return cols.min() / W * 100, rows.min() / H * 100, (cols.max() + 1) / W * 100, (rows.max() + 1) / H * 100


def parse_dim(text):
    """'7'10" x 8'0"' -> (7'10" x 8'0", repaired?). Repairs OCR dropping a foot mark: 143 -> 14'3 (inches must be < 12)."""
    parts = re.split(r'\s*[xX×]\s*', text.strip())
    if len(parts) != 2:
        return None
    out, repaired = [], False
    for p in parts:
        m = re.fullmatch(r"\s*(\d+)\s*['’′]\s*(\d+)?\s*[\"”″']*\s*", p)
        if m:
            out.append(f"{int(m.group(1))}'{int(m.group(2) or 0)}\""); continue
        d = re.sub(r'\D', '', p)
        if 2 <= len(d) <= 4:
            for k in (2, 1):  # try 2-digit feet first, then 1
                if len(d) > k and int(d[k:]) < 12:
                    out.append(f"{int(d[:k])}'{int(d[k:])}\""); repaired = True; break
            else:
                return None
        else:
            return None
    return f"{out[0]} x {out[1]}", repaired


# ---------------------------------------------------------------- OCR
_ocr = None


def ocr(path_or_arr):
    global _ocr
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr = RapidOCR()
    res, _ = _ocr(path_or_arr)
    out = []
    for box, text, conf in (res or []):
        xs = [p[0] for p in box]; ys = [p[1] for p in box]
        out.append(dict(text=text.strip(), conf=float(conf), x0=min(xs), x1=max(xs), y0=min(ys), y1=max(ys)))
    return out


def read_plan(path):
    """room labels + their printed sizes + hotspot positions (all percent of the plan image)"""
    W, H = Image.open(path).size
    items = ocr(path)
    labels, dims = [], []
    for it in items:
        t = it['text'].lower()
        cx, cy = (it['x0'] + it['x1']) / 2, (it['y0'] + it['y1']) / 2
        pd = parse_dim(it['text']) if re.search(r'\d', t) else None
        if pd:
            dims.append(dict(text=pd[0], repaired=pd[1], cx=cx, cy=cy, y1=it['y1']))
            continue
        for key, kind in ROOM_KINDS.items():
            if re.fullmatch(r'(' + key + r')[a-z ]*', t) and len(t) <= 14:
                t = re.sub(r'^(dining|living|laundry|family|great|utility|powder)(room|area)$', r'\1 \2', t)  # OCR often drops this space
                labels.append(dict(name=' '.join(w.capitalize() for w in t.split()), kind=kind, cx=cx, cy=cy, y1=it['y1']))
                break
    rooms = []
    for lb in sorted(labels, key=lambda l: (round(l['cy'] / (H * .12)), l['cx'])):
        near = [d for d in dims if abs(d['cx'] - lb['cx']) < W * .07 and 0 < d['cy'] - lb['cy'] < H * .09]
        d = min(near, key=lambda d: d['cy'] - lb['cy']) if near else None
        bottom = (d['y1'] if d else lb['y1'])
        rooms.append(dict(name=lb['name'], kind=lb['kind'], size=d['text'] if d else '', repaired=bool(d and d['repaired']),
                          x=pct(lb['cx'], W), y=pct(bottom + H * .045, H)))
    return rooms


# ---------------------------------------------------------------- main
def find_number(path, number):
    """OCR the building photo at 3x (house numbers are tiny) and return the centre of the street number, in percent.
    OCR often drops a digit ("11490" -> "1490"), so any run of 3+ digits contained in the number counts."""
    im = Image.open(path).convert('RGB')
    W, H = im.size
    big = np.asarray(im.resize((W * 3, H * 3), Image.LANCZOS))
    for it in ocr(big):
        d = re.sub(r'\D', '', it['text'])
        if len(d) >= 3 and (d in number or number in d):
            return pct((it['x0'] + it['x1']) / 2, W * 3), pct((it['y0'] + it['y1']) / 2, H * 3)
    return None


def build(photo_dir, meta, plan_path=None, prefix=''):
    report = dict(review=[], notes=[], items=[])

    def flag(kind, step, text, **kw):
        """a thing for a person to check. `items` is the structured form the editor reads; `review` is the same in plain text."""
        report['review'].append(text)
        report['items'].append(dict(id=kind + ':' + str(kw.get('file') or kw.get('room') or ''), type=kind, step=step, text=text, **kw))
    files = load_photos(photo_dir)
    clip = Clip()
    img_emb = clip.images(files)

    # 1. the plan
    if plan_path:
        plan = plan_path
    else:
        p = classify(img_emb, clip.texts([PROMPTS['plan'], ['a photograph of a room', 'a photograph of a building or garden']]))[:, 0]
        # a black-and-white line plan is mostly white and nearly colourless; photographs of white rooms are neither.
        # (Coloured or furnished plans fail this gate; pass those with --plan.)
        for i, f in enumerate(files):
            a = np.asarray(Image.open(f).convert('RGB')).astype(int)
            if not ((a.min(axis=2) > 200).mean() >= 0.6 and (a.max(axis=2) - a.min(axis=2)).mean() < 8):
                p[i] = 0.0
        if p.max() < 0.5:
            sys.exit(f"NO_PLAN: none of the {len(files)} images looks like a floor plan (best p={p.max():.2f}). Pass --plan, or add a plan image. "
                     "(Generating a schematic layout from photos alone is not implemented.)")
        plan = files[int(p.argmax())]
        report['notes'].append(f"plan found automatically: {os.path.basename(plan)} (p={p.max():.2f})")
    photos = [f for f in files if os.path.abspath(f) != os.path.abspath(plan)]
    idx = {f: i for i, f in enumerate(files)}
    arrs = {f: np.asarray(Image.open(f).convert('RGB')) for f in files}

    # photo resolution: small sources look soft on large and high-density screens, and nothing downstream can fix that
    narrow = sorted((arrs[f].shape[1], os.path.basename(f)) for f in photos if arrs[f].shape[1] < 1600)
    if narrow:
        flag('low-res', 'photos', f"{len(narrow)} of {len(photos)} photos are narrower than 1600 px (smallest {narrow[0][0]} px, {narrow[0][1]}). "
             "They will look soft on large and retina screens. If you have the original full-size photos, use those.")

    # 2-3. gallery overlay, borders, watermark
    ui = gallery_ui([arrs[f] for f in photos])
    fr = [border_fractions(arrs[f]) for f in photos]
    med = {k: float(np.median([x[k] for x in fr])) for k in ('top', 'bottom', 'left', 'right')}
    wm_bottom = 0.0
    for f in photos:
        H, W = arrs[f].shape[:2]
        for it in ocr(arrs[f][:int(H * .12), :int(W * .22)]):
            if re.search(r'©|\b20\d\d\b', it['text']):
                wm_bottom = max(wm_bottom, it['y1'] / H * 100)
    pad = 0.6
    left = max(med['left'], (ui['left']['x'] + ui['left']['w']) if 'left' in ui else 0) + pad
    right = max(med['right'], 100 - ui['right']['x'] if 'right' in ui else 0) + pad
    top = max(med['top'], wm_bottom) + pad
    bottom = med['bottom'] + pad
    photo_crop = dict(x=round(left, 1), y=round(top, 1), w=round(100 - left - right, 1), h=round(100 - top - bottom, 1))
    report['notes'].append(f"borders {({k: round(v, 1) for k, v in med.items()})}; gallery overlay {ui or 'not found'}; watermark ends at {wm_bottom:.1f}%")

    # 4. the plan
    x0, y0, x1, y1 = ink_bbox(arrs[plan])
    m = 1.5
    plan_crop = dict(x=round(max(0, x0 - m), 1), y=round(max(0, y0 - m), 1))
    plan_crop['w'] = round(min(100, x1 + m) - plan_crop['x'], 1)
    plan_crop['h'] = round(min(100, y1 + m) - plan_crop['y'], 1)
    # the detected box is the bright core of the arrow; the glyph is wider. Pad sideways freely but barely
    # vertically: on this plan the arrow overlaps the corner of a wall, and a taller mask would erase it.
    px_, py_ = 1.5, 0.6
    masks = [dict(x=round(max(0, b['x'] - px_), 1), y=round(max(0, b['y'] - py_), 1), w=round(b['w'] + 2 * px_, 1), h=round(b['h'] + 2 * py_, 1)) for b in ui.values()]
    # 3D cutaway: walls and floor read off the plan's own wall lines. If the result looks implausible, leave it out
    # (the tour then shows the flat plan) and say so, rather than ship a broken model.
    model, _ = plan_model(plan, plan_crop, masks)
    crop_px = plan_crop['w'] / 100 * plan_crop['h'] / 100 * model['size'][0] * model['size'][1]
    floor_share = model['stats']['floor_px'] / crop_px if crop_px else 0
    plan_model_json = None
    if model['stats']['wall_rects'] >= 4 and floor_share >= 0.25:
        plan_model_json = {k: model[k] for k in ('size', 'walls', 'floor')}
        report['notes'].append(f"3D model: {model['stats']['wall_rects']} wall boxes, {model['stats']['floor_rects']} floor boxes, floor covers {floor_share:.0%} of the plan area")
    else:
        flag('model-weak', 'plan', "The 3D model could not be built reliably from this plan (too little floor or too few walls found), so the tour will show the flat plan.")
    plan_rooms = read_plan(plan)
    if not plan_rooms:
        flag('plan-unreadable', 'plan', 'No room labels could be read from the plan', blocking=True)
    for r in plan_rooms:
        if not r['size']:
            flag('size-missing', 'plan', f"{r['name']}: no printed size found next to the label", room=r['kind'])
        elif r['repaired']:
            flag('size-repaired', 'plan', f"{r['name']}: size {r['size']} was reconstructed from a misread; please check it", room=r['kind'])

    # 5. photos -> rooms. Classes are the plan's room kinds plus exterior / patio / grounds.
    kinds = []
    for r in plan_rooms:
        if r['kind'] not in kinds:
            kinds.append(r['kind'])
    labels = kinds + ['exterior', 'patio', 'grounds']
    probs = classify(img_emb[[idx[f] for f in photos]], clip.texts([PROMPTS[k] for k in labels]))
    assign, margin = {}, {}
    for f, p in zip(photos, probs):
        order = np.argsort(-p)
        assign[f] = (labels[int(order[0])], float(p[order[0]]))
        margin[f] = float(p[order[0]] - p[order[1]])
        if margin[f] < 0.25:
            flag('photo-unsure', 'photos', f"{os.path.basename(f)}: unsure between {labels[int(order[0])]} and {labels[int(order[1])]}", file=os.path.basename(f), options=[labels[int(order[0])], labels[int(order[1])]])

    def rel(f):
        return prefix + os.path.basename(f)

    # 6. building photo: the exterior shots, best first; prefer the one where the street number can be read
    ext = sorted([f for f in photos if assign[f][0] == 'exterior'], key=lambda f: -assign[f][1])
    num = re.match(r'\d+', meta['property']['address'])
    hero, centre = None, None
    for f in ext[:4]:
        c = find_number(f, num.group(0)) if num else None
        if c:
            hero, centre = f, c
            break
    if hero is None:
        hero = ext[0] if ext else photos[0]
        if not ext:
            flag('building-photo', 'building', 'No exterior photo found; used the first photo as the building')
        flag('zone-guess', 'building', 'Street number not found on any building photo; the zone is a guess. Drag it onto the unit.')
        centre = (photo_crop['x'] + photo_crop['w'] / 2, photo_crop['y'] + photo_crop['h'] / 2)
    zone = dict(x=round(max(0, centre[0] - 18.5), 1), y=round(max(0, centre[1] - 22), 1), w=37, h=44)

    rooms = []
    for r in plan_rooms:
        ph = [f for f in photos if assign[f][0] == r['kind']]
        if not ph:
            flag('room-empty', 'photos', f"Plan room '{r['name']}' has no photos", room=r['kind'])
            continue
        rooms.append(dict(id=r['kind'], name=r['name'], size=r['size'], plan=dict(x=r['x'], y=r['y']), photos=[dict(src=rel(f)) for f in ph]))
    for key, name in (('patio', 'Patio'), ('grounds', 'Grounds')):
        ph = [f for f in photos if f != hero and (assign[f][0] == key or (key == 'grounds' and assign[f][0] == 'exterior'))]
        if ph:
            rooms.append(dict(id=key, name=name, size='', plan=None, photos=[dict(src=rel(f)) for f in ph]))

    uid = 'u1'
    listing = dict(
        schemaVersion=2, agent=meta['agent'], theme=meta.get('theme', {}), property=meta['property'],
        viewer=dict(photoCrop=photo_crop, hint='Hover the home to explore', hintTouch='Tap the home to explore'),
        building=dict(image=rel(hero), alt='Front of ' + meta['property']['address'], crop=photo_crop,
                      zones=[dict(unit=uid, label='Unit', rect=zone)]),
        units={uid: dict(name='Unit', plan=dict(image=rel(plan), crop=plan_crop, mask=masks, **({'model': plan_model_json} if plan_model_json else {})), rooms=rooms)},
        clips={}, tour=meta.get('tour', {'type': 'rooms'}),
        disclaimer='Rooms, sizes and hotspot positions were read from the floor plan by software. Photos are unaltered.')
    report['assign'] = {os.path.basename(f): dict(room=assign[f][0], p=round(assign[f][1], 2), margin=round(margin[f], 2)) for f in photos}
    report['plan'] = os.path.basename(plan)
    report['hero'] = os.path.basename(hero)
    report['plan_rooms'] = plan_rooms
    return listing, report


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('photos', help='folder of listing photos (the floor plan may be among them)')
    ap.add_argument('--meta', required=True, help='JSON with agent, property (and optional theme, tour)')
    ap.add_argument('--plan', help='floor plan image, if it is not among the photos')
    ap.add_argument('--out', required=True, help='output listing.json')
    ap.add_argument('--prefix', default='', help='path prefix for image paths in the output, e.g. ../samples/king-city/photos/')
    ap.add_argument('--report', help='write the full report here (JSON)')
    a = ap.parse_args()
    meta = json.load(open(a.meta))
    listing, report = build(a.photos, meta, a.plan, a.prefix)
    json.dump(listing, open(a.out, 'w'), indent=2, ensure_ascii=False)
    if a.report:
        json.dump(report, open(a.report, 'w'), indent=2, ensure_ascii=False)
    print(f"wrote {a.out}: {len(listing['units']['u1']['rooms'])} rooms, plan={report['plan']}, building={report['hero']}")
    for line in report['notes']:
        print('  note:', line)
    for line in report['review']:
        print('  REVIEW:', line)


if __name__ == '__main__':
    main()
