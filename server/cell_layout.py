#!/usr/bin/env python3
"""Cell bin layouts: where the pockets go for cells standing upright in a solid Gridfinity bin with the normal stacking
lip, and the hood lid clearance over them. Pure Python (no dependencies), shared by the bin scripts and the web app's
server; scad/battery_bin.scad cuts the pockets.

  python3 cell_layout.py <cell> <w>x<d> [<units>]     print the best layout, e.g. `18650 2x2`, `21.7x70.4 2x1 3`,
                                                      `26.5x17.5x48.5 2x1` (a block: width x depth x height)

A cell is round (diameter x length) or a block (width x depth x height), see PRESETS. The rules:
- pocket = cell + FIT (0.3 on the diameter or on each side; the Eneloop fit test held AA and AAA with it);
- RIB: at least 1.2 mm between two pockets (two lines of a 0.6 mm nozzle);
- EDGE: the cell's edge at least 4.0 mm in from the bin's outer face (the hood's ring reaches 3.6 mm in; a cell may
  lean FIT / 2 out in its pocket);
- floors: a pocket that lies inside one foot (its edge at least FOOT_WALL in from the foot's 37.2 mm wide middle, 16.2
  for a half foot) goes down to FLOOR_FOOT (1.0, 0.2 over the foot's bottom chamfer); any other pocket stands over the
  gaps between the feet at FLOOR_GAP (6.0: the feet join into one body at z 5.0). A floor is raised so that at least
  GRAB mm (or half the cell) sticks out over the rim;
- hood clearance = the highest cell top - the lip top (7 u + 3.74) + 1.5 mm air, rounded up to a whole Gridfinity unit
  (a multiple of 7 mm, as hood_u; since 2026-12-07, until then rounded up to 0.1), at least 2.0.
Packers tried, the best kept (most cells, then the lowest cell top, then the more regular layout, then the thickest rib): a square grid, a staggered
(hexagonal) grid both ways, the feet-aware grid (a grid inside each foot, then pockets over the gaps), and a greedy
bottom-left fill (blocks: both ways round, mixed). Whole and half cells; the feet are laid out as Gridfinity Extended
does (whole feet from the left and front, a half foot at the end).
"""
import math, sys
from functools import lru_cache

PITCH = 42.0
FIT = 0.3            # pocket over the cell: on the diameter (round) or on each side (block)
RIB = 1.2            # thinnest wall between two pockets
CARD_SIDE, CARD_RIB = 3.0, 3.0   # a block thinner than CARD_SIDE (a card) gets CARD_RIB between its slots, so one can be
                                 # pinched out between finger and thumb (2026-12-11)
EDGE = 4.0           # cell edge in from the bin's outer face
FOOT_HALF = 18.6     # half width of a whole foot from z 0.8 to 2.6 (37.2)
HALF_FOOT_HALF = 8.1  # the same for a half foot (16.2)
FOOT_WALL = 1.7      # wall round a pocket inside a foot
FLOOR_FOOT, FLOOR_GAP = 1.0, 6.0
GRAB = 10.0          # at least this much of a cell (or half of it) sticks out over the rim
LIP = 3.74           # stacking lip top over 7 * units
AIR = 1.5            # air over the cells under the hood
HOOD_MIN, HOOD_MAX = 2.0, 120.0
TOL = 0.002          # pockets are written to 0.001: keep the rules with this margin
UNITS = range(2, 13)

# name: (diameter, length) for round cells, (width, depth, height) for blocks
PRESETS = {
    "AA": (14.5, 50.5),
    "AAA": (10.5, 44.5),
    "18650": (18.6, 65.2),
    "21700": (21.7, 70.4),
    "CR123A": (17.0, 34.5),
    "C": (26.2, 50.0),
    "D": (34.2, 61.5),
    "9V": (26.5, 17.5, 48.5),
    # standing in slots, like the cells (2026-12-11): the inserts people print most after batteries
    "SD": (24.0, 2.1, 32.0),          # SD card, 24 x 32 x 2.1, standing on its short edge
    "microSD": (11.0, 1.0, 15.0),     # microSD card, 11 x 15 x 1.0
    "bit": (7.3, 25.0),               # 1/4" hex bit (6.35 across the flats, 7.3 across the corners), 25 mm long
    "bit50": (7.3, 50.0),             # the same, 50 mm long
}
# side from 1.0 mm (since 2026-12-11; 4.0 before): a microSD card stands in a 1.6 mm slot
LIMITS = {"diameter": (4.0, 60.0), "length": (5.0, 120.0), "side": (1.0, 80.0)}


def lip_top(u):
    return 7 * u + LIP


def hood_for(cell_top, u=3):
    """hood clearance over the lip top for cells whose tops reach cell_top (mm over the bin's bottom)"""
    # whole 7 mm units (since 2026-12-07; before: rounded up to 0.1 mm)
    return max(HOOD_MIN, 7 * math.ceil((cell_top - lip_top(u) + AIR) / 7 - 1e-6))


def fmt(v):
    return f"{float(v):g}"


def cell_spec(cell):
    """the cell as a tuple: a preset name ("18650"), "<d>x<l>" (round) or "<w>x<d>x<h>" (block), or a tuple"""
    if isinstance(cell, (tuple, list)):
        dims = tuple(float(v) for v in cell)
    elif str(cell).upper() in PRESETS or str(cell) in PRESETS:
        dims = PRESETS.get(str(cell)) or PRESETS[str(cell).upper()]
    else:
        try:
            dims = tuple(float(v) for v in str(cell).lower().split("x"))
        except ValueError:
            raise ValueError(f"unknown cell {str(cell)[:40]!r}: a preset ({', '.join(PRESETS)}), <diameter>x<length> "
                             "or <width>x<depth>x<height>") from None
    if len(dims) == 2:
        lo, hi = LIMITS["diameter"]
        if not lo <= dims[0] <= hi:
            raise ValueError(f"diameter {fmt(dims[0])} out of {fmt(lo)}..{fmt(hi)} mm")
    elif len(dims) == 3:
        lo, hi = LIMITS["side"]
        if not (lo <= dims[0] <= hi and lo <= dims[1] <= hi):
            raise ValueError(f"block sides out of {fmt(lo)}..{fmt(hi)} mm")
    else:
        raise ValueError("a cell is <diameter>x<length> or <width>x<depth>x<height>")
    lo, hi = LIMITS["length"]
    if not lo <= dims[-1] <= hi:
        raise ValueError(f"length {fmt(dims[-1])} out of {fmt(lo)}..{fmt(hi)} mm")
    return tuple(round(v, 2) for v in dims)


def spec_name(dims):
    """"14.5x50.5" or "26.5x17.5x48.5": the cell as file names write it"""
    return "x".join(fmt(v) for v in dims)


def feet(n):
    """(centre, half width) of the feet along an axis of n cells (whole and a half at the end), bin centred at 0"""
    L = PITCH * n
    out = [(-L / 2 + PITCH / 2 + PITCH * i, FOOT_HALF) for i in range(int(n + 1e-9))]
    if n - int(n + 1e-9) > 0.25:
        out.append((L / 2 - PITCH / 4, HALF_FOOT_HALF))
    return out


class Bin:
    def __init__(self, dims, w, d, u, fit, rib):
        self.dims, self.w, self.d, self.u, self.fit, self.rib = dims, w, d, u, fit, rib
        self.round = len(dims) == 2
        self.length = dims[-1]
        self.ox, self.oy = 21 * w - 0.25, 21 * d - 0.25   # outer half sizes
        self.top = 7 * u
        self.feet = [(cx, cy, hx, hy) for cx, hx in feet(w) for cy, hy in feet(d)]
        expose = min(GRAB, self.length / 2)
        self.raise_to = self.top - (self.length - expose)   # floor so that `expose` sticks out over the rim

    def half(self, rot):
        """(cell half x, cell half y, pocket half x, pocket half y) for an orientation (0 or 90)"""
        if self.round:
            c = self.dims[0] / 2
            return c, c, c + self.fit / 2, c + self.fit / 2
        a, b = (self.dims[0], self.dims[1]) if rot == 0 else (self.dims[1], self.dims[0])
        return a / 2, b / 2, a / 2 + self.fit / 2, b / 2 + self.fit / 2

    def box(self, rot):
        """centres allowed for an orientation: |x| <= bx, |y| <= by (None if the cell does not fit)"""
        cx, cy, _, _ = self.half(rot)
        bx, by = self.ox - EDGE - cx, self.oy - EDGE - cy
        return (bx, by) if bx >= -1e-9 and by >= -1e-9 else None

    def floor(self, x, y, rot):
        _, _, px, py = self.half(rot)
        inside = any(abs(x - fx) + px <= hx - FOOT_WALL + 1e-9 and abs(y - fy) + py <= hy - FOOT_WALL + 1e-9
                     for fx, fy, hx, hy in self.feet)
        return round(max(FLOOR_FOOT if inside else FLOOR_GAP, self.raise_to), 2)

    def gap(self, p, q):
        """wall between two pockets (x, y, rot)"""
        if self.round:
            return math.hypot(p[0] - q[0], p[1] - q[1]) - 2 * self.half(0)[2]
        _, _, ax, ay = self.half(p[2])
        _, _, bx, by = self.half(q[2])
        gx, gy = abs(p[0] - q[0]) - ax - bx, abs(p[1] - q[1]) - ay - by
        if gx > 0 and gy > 0:
            return math.hypot(gx, gy)
        return max(gx, gy)

    def inside(self, p):
        b = self.box(p[2])
        return b is not None and abs(p[0]) <= b[0] + 1e-6 and abs(p[1]) <= b[1] + 1e-6


def _centred(bn, pts):
    """the pockets moved so that their cells sit in the middle of the room they leave"""
    if not pts:
        return pts
    lo_x = min(bn.box(r)[0] + x for x, y, r in pts)   # room to the left of each pocket, the least
    hi_x = min(bn.box(r)[0] - x for x, y, r in pts)
    lo_y = min(bn.box(r)[1] + y for x, y, r in pts)
    hi_y = min(bn.box(r)[1] - y for x, y, r in pts)
    dx, dy = (hi_x - lo_x) / 2, (hi_y - lo_y) / 2
    return [(x + dx, y + dy, r) for x, y, r in pts]


def _line(n_max_span, pitch, n=None):
    """positions of n points at pitch, centred (n: as many as fit in [-span, span])"""
    if n is None:
        n = int(2 * n_max_span / pitch + 1e-9) + 1 if n_max_span >= 0 else 0
    return [(k - (n - 1) / 2) * pitch for k in range(n)]


def pack_grid(bn, rot):
    b = bn.box(rot)
    if not b:
        return []
    _, _, px, py = bn.half(rot)
    xs, ys = _line(b[0], 2 * px + bn.rib + TOL), _line(b[1], 2 * py + bn.rib + TOL)
    return [(x, y, rot) for y in ys for x in xs]


def pack_hex(bn, along_x, first_long):
    """round cells, rows along x (or y) at pitch p, every other row shifted p / 2, rows p * sqrt(3) / 2 apart"""
    b = bn.box(0)
    if not b or not bn.round:
        return []
    p = 2 * bn.half(0)[2] + bn.rib + TOL
    sx, sy = b if along_x else (b[1], b[0])
    step = p * math.sqrt(3) / 2
    rows = int(2 * sy / step + 1e-9) + 1
    pts = []
    for j in range(rows):
        shifted = (j % 2 == 1) == first_long
        x0 = -sx + (p / 2 if shifted else 0)
        n = int((sx - x0) / p + 1e-9) + 1 if sx >= x0 else 0
        pts += [(x0 + k * p, -sy + j * step) for k in range(n)]
    pts = [(x, y, 0) if along_x else (y, x, 0) for x, y in pts]
    return _centred(bn, pts)


def pack_feet(bn, rot):
    """a grid inside each foot (spread to the foot's edges), then pockets over the gaps (greedy)"""
    b = bn.box(rot)
    if not b:
        return []
    _, _, px, py = bn.half(rot)
    pts = []
    for fx, fy, hx, hy in bn.feet:
        # the centres that keep the pocket in the foot and the cell inside the bin's edge rule
        x0, x1 = max(fx - (hx - FOOT_WALL - px), -b[0]), min(fx + (hx - FOOT_WALL - px), b[0])
        y0, y1 = max(fy - (hy - FOOT_WALL - py), -b[1]), min(fy + (hy - FOOT_WALL - py), b[1])
        if x1 < x0 - 1e-9 or y1 < y0 - 1e-9:
            continue
        nx = int((x1 - x0) / (2 * px + bn.rib + TOL) + 1e-9) + 1
        ny = int((y1 - y0) / (2 * py + bn.rib + TOL) + 1e-9) + 1
        xs = [x0 + (x1 - x0) * k / (nx - 1) for k in range(nx)] if nx > 1 else [(x0 + x1) / 2]
        ys = [y0 + (y1 - y0) * k / (ny - 1) for k in range(ny)] if ny > 1 else [(y0 + y1) / 2]
        pts += [(x, y, rot) for y in ys for x in xs]
    return _greedy(bn, (rot,), "yx", pts, centre=False)


def _greedy(bn, rots, order, start=(), centre=True):
    """bottom-left fill on a fine grid: each candidate in order (rows by y, or columns by x) that keeps the rules"""
    pts = list(start)
    boxes = {r: bn.box(r) for r in rots if bn.box(r)}
    if not boxes:
        return pts
    span = max(max(b) for b in boxes.values())
    step = 0.25 if span < 45 else 0.5
    cell = 2 * max(max(bn.half(r)[2:]) for r in boxes) + bn.rib + 1
    grid = {}

    def key(x, y):
        return int(math.floor(x / cell)), int(math.floor(y / cell))

    def add(p):
        grid.setdefault(key(p[0], p[1]), []).append(p)

    def free(p):
        kx, ky = key(p[0], p[1])
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for q in grid.get((kx + i, ky + j), ()):
                    if bn.gap(p, q) < bn.rib + TOL:
                        return False
        return True
    for p in pts:
        add(p)
    bx = max(b[0] for b in boxes.values())
    by = max(b[1] for b in boxes.values())

    def axis(s):
        n = max(1, int(math.ceil(2 * s / step)))
        return [-s + 2 * s * k / n for k in range(n + 1)]
    xs, ys = axis(bx), axis(by)
    outer, inner = (ys, xs) if order == "yx" else (xs, ys)
    for a in outer:
        for c in inner:
            x, y = (c, a) if order == "yx" else (a, c)
            for r in rots:
                p = (x, y, r)
                if r in boxes and bn.inside(p) and free(p):
                    pts.append(p)
                    add(p)
                    break
    return _centred(bn, pts) if centre else pts


RANK = {"grid": 3, "staggered": 2, "feet": 1, "greedy": 0}   # a tie goes to the more regular layout


def _score(bn, pts, method):
    floors = [bn.floor(x, y, r) for x, y, r in pts]
    top = max(floors) + bn.length if pts else 0
    rib = min((bn.gap(p, q) for i, p in enumerate(pts) for q in pts[i + 1:]), default=99.0)
    return (len(pts), -round(top, 3), RANK[method], round(rib, 3)), floors, top, rib


@lru_cache(maxsize=256)
def rib_for(dims):
    """the thinnest wall between two pockets for a cell: CARD_RIB for cards, RIB for the rest"""
    return CARD_RIB if len(dims) == 3 and min(dims[0], dims[1]) < CARD_SIDE else RIB


def layout(cell, w, d, u=3, fit=FIT, rib=None):
    """the best layout: {count, method, pockets: [[x, y, floor] or [x, y, floor, rot]], cell_top, hood, rib, chamfer,
    cell: dims, round, w, d, u}; count 0 when no cell fits"""
    dims = cell_spec(cell)
    rib = rib_for(dims) if rib is None else rib
    w, d, u = float(w), float(d), int(u)
    if not (0.5 <= w <= 6 and 0.5 <= d <= 6 and (2 * w).is_integer() and (2 * d).is_integer()):
        raise ValueError("footprint: 0.5 to 6 cells in half steps")
    if u not in UNITS:
        raise ValueError(f"height: {UNITS[0]} to {UNITS[-1]} units")
    bn = Bin(dims, w, d, u, fit, rib)
    rots = (0,) if bn.round else (0, 90)
    cands = []
    for r in rots:
        cands += [("grid", pack_grid(bn, r)), ("feet", pack_feet(bn, r))]
    if bn.round:
        cands += [("staggered", pack_hex(bn, ax, fl)) for ax in (True, False) for fl in (True, False)]
    cands += [("greedy", _greedy(bn, rots, o)) for o in ("yx", "xy")]
    if not bn.round:
        cands += [("greedy", _greedy(bn, rots[::-1], o)) for o in ("yx", "xy")]
    best = None
    for method, pts in cands:
        pts = [(round(x, 3) + 0.0, round(y, 3) + 0.0, r) for x, y, r in pts]
        if not all(bn.inside(p) for p in pts):
            continue
        s, floors, top, rb = _score(bn, pts, method)
        if pts and rb < rib - 1e-6:
            continue
        if best is None or s > best[0]:
            best = (s, method, pts, floors, top, rb)
    s, method, pts, floors, top, rb = best
    pockets = [[x, y, f] + ([] if bn.round else [r]) for (x, y, r), f in zip(pts, floors)]
    pockets.sort(key=lambda p: (-p[1], p[0]))   # rows from the back, left to right
    return {"cell": list(dims), "round": bn.round, "w": w, "d": d, "u": u, "count": len(pts), "method": method,
            "pockets": pockets, "cell_top": round(top, 2), "hood": hood_for(top, u) if pts else None,
            "rib": round(rb, 2) if len(pts) > 1 else None, "chamfer": 0.6 if len(pts) < 2 or rb >= 2.4 else 0.3,
            "fit": fit}


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    w, d = argv[1].split("x")
    r = layout(argv[0], float(w), float(d), int(argv[2]) if len(argv) > 2 else 3)
    print(f"{spec_name(r['cell'])} in {fmt(w)}x{fmt(d)}x{r['u']}: {r['count']} cells ({r['method']}), rib {r['rib']}, "
          f"floors {sorted({p[2] for p in r['pockets']})}, cell top {r['cell_top']}, hood {r['hood']}")
    for p in r["pockets"]:
        print("  ", p)


if __name__ == "__main__":
    main(sys.argv[1:])
