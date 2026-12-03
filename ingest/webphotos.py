#!/usr/bin/env python3
"""Prepare listing photos for the web: a sharper upscale for small sources, a size cap, and good JPEG settings.

The browser stretches a small photo with a fast, soft filter on every frame. Doing the enlargement once, offline, with
Lanczos resampling and a light sharpen gives a measurably crisper picture (about +25-30% edge sharpness on a 1363 px photo).
It cannot add detail the photo does not have, so the real fix is to start from the full-size originals; this just stops the
browser from making a small photo look softer than it has to. Resampling and a mild sharpen are ordinary photo prep (nothing
is added to or removed from the scene). Keep the untouched originals as the record.

usage: webphotos.py SRC_DIR DST_DIR
"""
import glob, os, sys
from PIL import Image, ImageFilter

TARGET_WIDTH = 2700      # sources narrower than this are enlarged, by at most 2x
MAX_LONG_EDGE = 3200     # larger sources are brought down to this
QUALITY = 90             # JPEG quality, 4:4:4 chroma (no colour subsampling), progressive


def web_photo(src, dst):
    im = Image.open(src).convert('RGB')
    w, h = im.size
    scale = min(2.0, TARGET_WIDTH / w) if w < TARGET_WIDTH else 1.0
    if max(w, h) * scale > MAX_LONG_EDGE:
        scale = MAX_LONG_EDGE / max(w, h)
    if abs(scale - 1) > 0.01:
        im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    if scale > 1.05:                                              # a light sharpen, only after enlarging
        im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=2))
    im.save(dst, quality=QUALITY, subsampling=0, optimize=True, progressive=True)
    return (w, h), im.size, os.path.getsize(dst)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src_dir, dst_dir = sys.argv[1:]
    os.makedirs(dst_dir, exist_ok=True)
    total = 0
    for f in sorted(glob.glob(os.path.join(src_dir, '*'))):
        if not f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
            continue
        a, b, n = web_photo(f, os.path.join(dst_dir, os.path.splitext(os.path.basename(f))[0] + '.jpg'))
        total += n
        print(f'{os.path.basename(f)}: {a[0]}x{a[1]} -> {b[0]}x{b[1]}  {n / 1e3:.0f} KB')
    print(f'total {total / 1e6:.1f} MB')
