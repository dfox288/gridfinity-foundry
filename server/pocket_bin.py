"""Pocket bins (Reza 2026-12-08, Q20913 a): one fitted pocket per thing, cut into a solid bin with the stacking lip,
with finger notches; for things that should not rattle or scratch (the bin proposer offers them first for precious
things). Pure Python; catalog.py renders them with generator/scad/pocket_bin.scad into the battery bins' cup.

  pockets/print-pocket-bin-<shape>-<w>x<d>x<u>.stl     shape: <l>x<w>x<h> (a box, l >= w) or d<diameter>x<h> (round),
                                                       mm, as %g; any footprint of the light bins, 3 to 18 units

The rules are the bin proposer's (web/src/lib/proposer.ts, from makerlab gridfinity-bins/scripts/bin_proposer.py):
- a pocket is the thing + FIT (0.5 across each size), RIB (1.2) between pockets, EDGE (3.0) in from the outer face;
  the pockets in a grid, both ways round tried, the one with more kept (the long side along x on a tie), centred;
- the pocket floor is raised so the thing's top sits TOP_AIR (0.5) under the fill top (7 u, 3.74 under the lip top):
  a stacked bin never presses on it; at least FLOOR (5.69) + POCKET_FLOOR (1.2) over the bin's bottom;
- two notches per pocket, upright round scoops down to its floor, on its long sides at the middle (a pinch grip);
  radius a quarter of the pocket's long side, 2 to 9 mm, so the rib between two pockets keeps half its length; two
  pockets' notches on one rib become one notch centred on it.
"""
import math
import re

PITCH, UNIT = 42.0, 7.0
OUTER = 0.5
FIT, RIB, EDGE, POCKET_FLOOR, FLOOR = 0.5, 1.2, 3.0, 1.2, 5.69
TOP_AIR = 0.5
NOTCH_MIN, NOTCH_MAX = 2.0, 9.0
LIMIT = 250.0          # no side bigger than a 6x6 bin

SHAPE = re.compile(r"(?:(?P<l>[\d.]+)x(?P<w>[\d.]+)|d(?P<dia>[\d.]+))x(?P<h>[\d.]+)")


def fmt(v):
    return f"{float(v):g}"


def shape(text):
    """'65x36x10' -> (65, 36, 10, False), 'd6x3' -> (6, 6, 3, True); None for a name that is not one shape, one way
    of writing (l >= w, %g)"""
    m = SHAPE.fullmatch(text)
    if not m:
        return None
    try:
        h = float(m["h"])
        if m["dia"]:
            l = w = float(m["dia"])
            canon = f"d{fmt(l)}x{fmt(h)}"
        else:
            l, w = float(m["l"]), float(m["w"])
            canon = f"{fmt(l)}x{fmt(w)}x{fmt(h)}"
    except ValueError:
        return None
    if canon != text or w > l or min(l, w, h) <= 0 or max(l, h) > LIMIT:
        return None
    return l, w, h, bool(m["dia"])


def grid(l, w, cw, cd):
    """(count, nx, ny, turned) of pockets l x w (+ FIT) in a cw x cd bin"""
    x, y = PITCH * cw - OUTER - 2 * EDGE, PITCH * cd - OUTER - 2 * EDGE
    a, b = l + FIT, w + FIT
    best = (0, 0, 0, False)
    for p, q, turned in ((a, b, False), (b, a, True)):
        nx, ny = int((x + RIB) // (p + RIB)), int((y + RIB) // (q + RIB))
        if nx * ny > best[0]:
            best = (nx * ny, nx, ny, turned)
    return best


def floor_z(h, u):
    return UNIT * u - (h + TOP_AIR)


def fits(l, w, h, cw, cd, u):
    return grid(l, w, cw, cd)[0] > 0 and floor_z(h, u) >= FLOOR + POCKET_FLOOR - 1e-6


def plan(l, w, h, rnd, cw, cd, u):
    """the pockets (polygons), their floor and the notches for one bin; ValueError if the thing does not fit"""
    n, nx, ny, turned = grid(l, w, cw, cd)
    if not n:
        raise ValueError("the thing does not fit this footprint")
    fz = floor_z(h, u)
    if fz < FLOOR + POCKET_FLOOR - 1e-6:
        raise ValueError("the thing is too tall for this height")
    a, b = (w + FIT, l + FIT) if turned else (l + FIT, w + FIT)   # pocket size along x, y
    xs = [(i - (nx - 1) / 2) * (a + RIB) for i in range(nx)]
    ys = [(j - (ny - 1) / 2) * (b + RIB) for j in range(ny)]
    outlines, notches = [], []
    r = max(NOTCH_MIN, min(NOTCH_MAX, max(a, b) / 4))
    for y in ys:
        for x in xs:
            if rnd:
                rad = (l + FIT) / 2 / math.cos(math.pi / 64)   # the polygon's flats on the circle
                outlines.append([(x + rad * math.cos(2 * math.pi * k / 64), y + rad * math.sin(2 * math.pi * k / 64)) for k in range(64)])
            else:
                outlines.append([(x - a / 2, y - b / 2), (x + a / 2, y - b / 2), (x + a / 2, y + b / 2), (x - a / 2, y + b / 2)])
            if a >= b:   # notches on the long sides, across the short one
                notches += [(x, y - b / 2, r), (x, y + b / 2, r)]
            else:
                notches += [(x - a / 2, y, r), (x + a / 2, y, r)]
    merged = []   # two pockets' notches on the same rib: one notch centred on it
    for x, y, rr in notches:
        near = next((i for i, (a, b, _) in enumerate(merged) if math.hypot(a - x, b - y) <= RIB + 1e-6), None)
        if near is None:
            merged.append((x, y, rr))
        else:
            a, b, _ = merged[near]
            merged[near] = ((a + x) / 2, (b + y) / 2, rr)
    return {"count": n, "nx": nx, "ny": ny, "outlines": outlines, "floor_z": round(fz, 3), "notches": merged}


def scad_args(p):
    pts = lambda o: "[" + ",".join(f"[{x:.3f},{y:.3f}]" for x, y in o) + "]"   # noqa: E731
    return ["-D", "outlines=[" + ",".join(pts(o) for o in p["outlines"]) + "]", "-D", f"floor_z={p['floor_z']:.3f}",
            "-D", "notches=[" + ",".join(f"[{x:.3f},{y:.3f},{r:.3f}]" for x, y, r in p["notches"]) + "]"]
