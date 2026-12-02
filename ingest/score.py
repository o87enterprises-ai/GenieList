#!/usr/bin/env python3
"""Score an auto-generated listing.json against a hand-built one for the same listing.

usage: score.py auto.json hand.json
Every number printed is a comparison against the hand-built file, so it is only as good as that file. The hand file
was made by looking at the photos, and a few of its choices are judgement calls (noted where they matter).
"""
import json, os, re, sys


def room_by_kind(d):
    out = {}
    for u in d['units'].values():
        for r in u['rooms']:
            out[r['id']] = r
    return out


def iou(a, b):
    ax1, ay1, bx1, by1 = a['x'] + a['w'], a['y'] + a['h'], b['x'] + b['w'], b['y'] + b['h']
    iw = max(0, min(ax1, bx1) - max(a['x'], b['x'])); ih = max(0, min(ay1, by1) - max(a['y'], b['y']))
    inter = iw * ih
    return inter / (a['w'] * a['h'] + b['w'] * b['h'] - inter)


def main(auto_p, hand_p):
    A, H = json.load(open(auto_p)), json.load(open(hand_p))
    ar, hr = room_by_kind(A), room_by_kind(H)
    # hand ids are 'dining', 'bedroom', ...; auto ids are the room kinds. 'patio' and 'grounds' are not plan rooms.
    plan_ids = [k for k, r in hr.items() if r.get('plan')]
    print('== floor plan reading ==')
    found = [k for k in plan_ids if k in ar]
    print(f'rooms found: {len(found)}/{len(plan_ids)}   missing: {[k for k in plan_ids if k not in ar] or "none"}   extra: {[k for k in ar if k not in hr] or "none"}')
    names = [k for k in found if ar[k]['name'] == hr[k]['name']]
    print(f'room names exact: {len(names)}/{len(found)}' + ('' if len(names) == len(found) else '   wrong: ' + ', '.join(f"{ar[k]['name']!r} vs {hr[k]['name']!r}" for k in found if k not in names)))
    sizes = [k for k in found if ar[k]['size'] == hr[k]['size']]
    print(f'printed sizes read exactly: {len(sizes)}/{len(found)}   wrong: ' + ', '.join(f"{k}: {ar[k]['size']!r} vs {hr[k]['size']!r}" for k in found if k not in sizes) if len(sizes) < len(found) else f'printed sizes read exactly: {len(sizes)}/{len(found)}')
    errs = {k: ((ar[k]['plan']['x'] - hr[k]['plan']['x']) ** 2 + (ar[k]['plan']['y'] - hr[k]['plan']['y']) ** 2) ** .5 for k in found}
    print('hotspot distance from hand-placed (percent of plan image): ' + ', '.join(f'{k} {v:.1f}' for k, v in errs.items()))
    ok = sum(1 for v in errs.values() if v <= 6)
    print(f'hotspots within 6 points of hand-placed: {ok}/{len(found)}  (hand placement is a judgement call, so read this as "lands in the right room")')

    print('\n== crops and masks ==')
    for name, a, h in (('photoCrop', A['viewer']['photoCrop'], H['viewer']['photoCrop']),
                       ('building.crop', A['building']['crop'], H['building']['crop']),
                       ('plan.crop', list(A['units'].values())[0]['plan']['crop'], list(H['units'].values())[0]['plan']['crop'])):
        print(f'{name}: IoU {iou(a, h):.2f}   auto {a}   hand {h}')
    am, hm = list(A['units'].values())[0]['plan'].get('mask', []), list(H['units'].values())[0]['plan'].get('mask', [])
    print(f'gallery-arrow masks: auto found {len(am)}, hand has {len(hm)}')

    print('\n== photos -> rooms ==')
    def room_of(d):
        m = {}
        for r in room_by_kind(d).values():
            for p in r['photos']:
                m[os.path.basename(p['src'])] = r['id']
        return m
    am_, hm_ = room_of(A), room_of(H)
    outdoor = {'patio', 'grounds'}
    hero_a, hero_h = os.path.basename(A['building']['image']), os.path.basename(H['building']['image'])
    strict = lenient = n = 0
    wrong = []
    for f, truth in hm_.items():
        if f == hero_h or f == os.path.basename(list(H['units'].values())[0]['plan']['image']):
            continue
        n += 1
        got = am_.get(f, '(building)' if f == hero_a else None)
        if got == truth:
            strict += 1; lenient += 1
        elif got in outdoor and truth in outdoor or (got == '(building)' and truth in outdoor):
            lenient += 1
        else:
            wrong.append(f'{f[8:10]}: {got} (hand: {truth})')
    print(f'exact room match: {strict}/{n}   counting outdoor-vs-outdoor as right: {lenient}/{n}')
    print('mismatches: ' + '; '.join(wrong))
    print(f'building photo: auto {hero_a}, hand {hero_h}')

    print('\n== unit zone on the building photo ==')
    za, zh = A['building']['zones'][0]['rect'], H['building']['zones'][0]['rect']
    ca, ch = (za['x'] + za['w'] / 2, za['y'] + za['h'] / 2), (zh['x'] + zh['w'] / 2, zh['y'] + zh['h'] / 2)
    print(f'zone centre auto ({ca[0]:.0f},{ca[1]:.0f}) vs hand ({ch[0]:.0f},{ch[1]:.0f}); IoU {iou(za, zh):.2f} (only comparable when both use the same building photo)')


if __name__ == '__main__':
    main(*sys.argv[1:3])
