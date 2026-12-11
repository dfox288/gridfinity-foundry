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
import hashlib
import json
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


# Shaped pockets (2026-12-11): the photo trace's outline itself as the pocket, not a rectangle round it. The page posts
# the outline (the thing + its clearance, mm) once; the server keeps it under SHAPES (DATA/presets/shapes/<id>.json, the id a
# hash of the outline and the height), and the bin file names the id:
#   pockets/print-shaped-bin-<id>-<w>x<d>x<u>.stl
# The pockets are laid out like the box pockets (grid() on the outline's box), turned so the long side runs along x;
# the finger notches sit across the thing where it is narrowest near its middle (makerlab gen_pocket_bin.py).
SHAPE_POINTS = 600      # at most this many corners after simplifying
SHAPE_TOL = 0.05        # simplifying tolerance, mm
SHAPE_ID = re.compile(r"[0-9a-f]{12}")
PINCH_MAX = 80.0        # wider than this across the middle: the notches go to the two ends


def poly_area(p):
    return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2


def simplify(p, tol=SHAPE_TOL):
    """Douglas-Peucker on a closed outline (split at the two points furthest apart)"""
    def dp(pts):
        # iterative (an explicit stack): a long zigzag outline must not hit Python's recursion limit
        n = len(pts)
        if n < 3:
            return pts
        keep = [False] * n
        keep[0] = keep[-1] = True
        stack = [(0, n - 1)]
        while stack:
            s0, e0 = stack.pop()
            if e0 - s0 < 2:
                continue
            (ax, ay), (bx, by) = pts[s0], pts[e0]
            L = math.hypot(bx - ax, by - ay) or 1e-12
            far, at = -1.0, s0
            for i in range(s0 + 1, e0):
                x, y = pts[i]
                d = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L
                if d > far:
                    far, at = d, i
            if far > tol:
                keep[at] = True
                stack.append((s0, at))
                stack.append((at, e0))
        return [q for q, k in zip(pts, keep) if k]
    i = max(range(len(p)), key=lambda k: math.hypot(p[k][0] - p[0][0], p[k][1] - p[0][1]))
    a, b = p[:i + 1], p[i:] + p[:1]
    return dp(a)[:-1] + dp(b)[:-1]


def _cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def simple(p):
    """no two edges of the outline cross (neighbours share a corner)"""
    n = len(p)
    boxes = []
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        boxes.append((min(a[0], b[0]), max(a[0], b[0]), min(a[1], b[1]), max(a[1], b[1])))
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            bi, bj = boxes[i], boxes[j]
            if bi[1] < bj[0] or bj[1] < bi[0] or bi[3] < bj[2] or bj[3] < bi[2]:
                continue
            c, d = p[j], p[(j + 1) % n]
            if _cross(a, b, c) * _cross(a, b, d) < 0 and _cross(c, d, a) * _cross(c, d, b) < 0:
                return False
    return True


def normalise(outline):
    """the outline simplified, counter-clockwise, turned (whole degrees) to its smallest box with the long side along x,
    the box centred on 0; ValueError for what is not one simple outline of a size a bin can hold"""
    try:
        p = [(float(x), float(y)) for x, y in outline]
    except (TypeError, ValueError):
        raise ValueError("outline: a list of [x, y] in mm")
    if not 3 <= len(p) <= 20000 or not all(math.isfinite(v) for q in p for v in q):
        raise ValueError("outline: 3 to 20000 points")
    p = simplify(p)
    if len(p) > SHAPE_POINTS:
        p = simplify(p, 0.2)
    if not 3 <= len(p) <= SHAPE_POINTS:
        raise ValueError("outline: too detailed or too few points")
    if poly_area(p) < 0:
        p = p[::-1]
    if abs(poly_area(p)) < 4 or not simple(p):
        raise ValueError("outline: not one closed outline (it crosses itself)")
    best = None
    for deg in range(180):
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        q = [(x * c - y * s, x * s + y * c) for x, y in p]
        xs, ys = [v[0] for v in q], [v[1] for v in q]
        l, w = max(xs) - min(xs), max(ys) - min(ys)
        if w > l:
            continue
        if best is None or l * w < best[0] - 1e-9:
            best = (l * w, q, xs, ys)
    _, q, xs, ys = best
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    q = [(round(x - mx, 2) + 0.0, round(y - my, 2) + 0.0) for x, y in q]   # + 0.0: no -0.0 (JSON from a page writes 0)
    l, w = max(v[0] for v in q) - min(v[0] for v in q), max(v[1] for v in q) - min(v[1] for v in q)
    if l > LIMIT or w < 1:
        raise ValueError("outline: bigger than a 6x6 bin holds")
    return q


def shape_size(q):
    """the outline's box as the proposer's line writes the thing: the box less the pocket play (FIT), up to 0.1 mm;
    grid() adds FIT again, so the pockets' grid holds the whole outline"""
    l = max(v[0] for v in q) - min(v[0] for v in q)
    w = max(v[1] for v in q) - min(v[1] for v in q)
    up = lambda v: max(0.1, math.ceil((v - FIT) * 10 - 1e-6) / 10)   # noqa: E731
    return up(l), up(w)


def _height(h):
    try:
        h = round(float(h), 1)
    except (TypeError, ValueError):
        raise ValueError("height: a number in mm")
    if not 0.5 <= h <= 120:
        raise ValueError("height: 0.5 to 120 mm")
    return h


def shape_id(q, h):
    """the id of a kept outline: a hash of its points (floats, 0.01 mm) and its height"""
    key = json.dumps([[[float(x), float(y)] for x, y in q], float(h)], separators=(",", ":"))
    return hashlib.sha256(key.encode()).hexdigest()[:12]


def make_shape(outline, h, name=""):
    """the record kept for a shaped pocket and its id: {id, name, h, l, w, outline}"""
    h = _height(h)
    q = normalise(outline)
    l, w = shape_size(q)
    return {"id": shape_id(q, h), "name": str(name or "")[:40], "h": h, "l": l, "w": w, "outline": q}


def restore_shape(sid, outline, h, name=""):
    """a kept record brought back from a project or share link (another installation, or one that lost it): the outline
    as it was kept (normalised already, 0.01 mm), taken as it is when its id matches it; ValueError otherwise"""
    if not isinstance(sid, str) or not SHAPE_ID.fullmatch(sid):
        raise ValueError("id: 12 hex digits")
    h = _height(h)
    try:
        q = [(round(float(x), 2) + 0.0, round(float(y), 2) + 0.0) for x, y in outline]
    except (TypeError, ValueError):
        raise ValueError("outline: a list of [x, y] in mm")
    if not 3 <= len(q) <= SHAPE_POINTS or not all(math.isfinite(v) for p in q for v in p):
        raise ValueError("outline: too detailed or too few points")
    if shape_id(q, h) != sid:
        raise ValueError("outline: does not match its id")
    xs, ys = [p[0] for p in q], [p[1] for p in q]
    l, w = max(xs) - min(xs), max(ys) - min(ys)
    if poly_area(q) < 4 or not simple(q) or w > l + 1e-6 or l > LIMIT or w < 1:
        raise ValueError("outline: not a kept outline")
    l, w = shape_size(q)
    return {"id": sid, "name": str(name or "")[:40], "h": h, "l": l, "w": w, "outline": q}


def span(p, x=None, y=None):
    """where the line x = const (or y = const) crosses the outline: (lowest, highest) of the other coordinate"""
    hits = []
    for i in range(len(p)):
        a, b = p[i - 1], p[i]
        if x is not None and (a[0] - x) * (b[0] - x) <= 0 and a[0] != b[0]:
            hits.append(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))
        if y is not None and (a[1] - y) * (b[1] - y) <= 0 and a[1] != b[1]:
            hits.append(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
    return (min(hits), max(hits)) if hits else None


def shape_notches(p, r):
    """two finger notches on the outline (long side along x): across the thing where it is narrowest near its middle,
    or at its two ends when it is too wide to pinch"""
    xs, ys = [q[0] for q in p], [q[1] for q in p]
    L, W = max(xs) - min(xs), max(ys) - min(ys)
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    if W > PINCH_MAX:
        s = span(p, y=cy)
        return [(s[0], cy, r), (s[1], cy, r)]
    best = None
    for k in range(41):
        x = cx + (k / 40 - 0.5) * 0.5 * L
        s = span(p, x=x)
        if not s:
            continue
        score = (s[1] - s[0]) + 0.3 * abs(x - cx)
        if best is None or score < best[0]:
            best = (score, x, s)
    _, x, s = best
    return [(x, s[0], r), (x, s[1], r)]


def shape_plan(rec, cw, cd, u):
    """the pockets (the outline repeated in a grid), their floor and notches for one shaped bin; ValueError if it does
    not fit"""
    q, h = rec["outline"], rec["h"]
    n, nx, ny, turned = grid(rec["l"], rec["w"], cw, cd)
    if not n:
        raise ValueError("the thing does not fit this footprint")
    fz = floor_z(h, u)
    if fz < FLOOR + POCKET_FLOOR - 1e-6:
        raise ValueError("the thing is too tall for this height")
    a, b = rec["l"] + FIT, rec["w"] + FIT
    r = max(NOTCH_MIN, min(NOTCH_MAX, a / 4))
    base_n = shape_notches(q, r)
    if turned:   # the long side along y
        q = [(-y, x) for x, y in q]
        base_n = [(-y, x, rr) for x, y, rr in base_n]
        a, b = b, a
    xs = [(i - (nx - 1) / 2) * (a + RIB) for i in range(nx)]
    ys = [(j - (ny - 1) / 2) * (b + RIB) for j in range(ny)]
    outlines, notches = [], []
    for y in ys:
        for x in xs:
            outlines.append([(px + x, py + y) for px, py in q])
            notches += [(nx_ + x, ny_ + y, rr) for nx_, ny_, rr in base_n]
    return {"count": n, "nx": nx, "ny": ny, "outlines": outlines, "floor_z": round(fz, 3), "notches": notches}
