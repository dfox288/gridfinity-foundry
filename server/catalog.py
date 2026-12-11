"""The bin catalog, rendered on demand: every light size (generator/presets/solid_light.json) at every height in HEIGHTS,
groove and click (the two label holders), hex and solid, plus the dividers and tab dividers for each depth and height. Nothing is shipped
pre-rendered: a file is made the first time it is asked for (about a second) and kept in CACHE/catalog. Also one lid per
footprint (flat or stacking) that fits every light bin of that footprint, and hood lids: the same seat with a hood of any
height over the lip, for what sticks out of a bin (the battery and coin cell bins).

  catalog()        what exists, compact: {heights, systems: {groove: {kinds, sizes}, ...}, divider_depths}
  path(rel)        the STL for a catalog file name (rendered if needed), or None if rel is not a catalog name
      <system>/print-bin-<system>_<kind>-<w>x<d>x<h>.stl   (groove, click; the old names flex, cullenect still work)
      dividers/print-divider-<d>x<h>.stl
      labels/flex/print-divider-tab-<d>x<h>.stl
      lids/print-lid-<w>x<d>-<style>.stl                    (flat, stacking; generator/scad/click_lid.scad, friction fit 0.10)
      lids/hood/print-hood-lid-<w>x<d>-<h>mm-<style>.stl    (the same with hood_h = h: the clearance over the bin's lip top
                                                             in mm, HOOD_MIN to HOOD_MAX, 0.1 steps, written as %g; seat
                                                             HOOD_FIT -0.05, a 0.05 gap at the lip; cached per seat)
      batteries/print-cell-bin-<cell>-<w>x<d>x<h>.stl      a battery bin for any cell: <cell> = <diameter>x<length> (round)
                                                             or <width>x<depth>x<height> (a block, e.g. 9 V), as %g;
                                                             pockets from server/cell_layout.py, cut by
                                                             generator/scad/battery_bin.scad into a solid-foot cup
                                                             (cells_info() says how many fit and which hood it needs)
      pockets/print-pocket-bin-<shape>-<w>x<d>x<h>.stl     a pocket bin: one fitted pocket per thing with finger notches
                                                             (server/pocket_bin.py, generator/scad/pocket_bin.scad, the
                                                             battery bins' cup); <shape> = <l>x<w>x<h> or d<diameter>x<h>
      pockets/print-shaped-bin-<id>-<w>x<d>x<h>.stl        a pocket bin whose pockets are a traced outline, kept under
                                                             SHAPES/<id>.json (POST /api/shapes, pocket_bin.make_shape)

A bin is a plain solid light bin from Gridfinity Extended (GFX_DIR), cut by generator/scad/rib_bin.scad (ribs, floor
ridge, per-cell honeycomb). Groove: the flex-label groove all round the lip. Click: Gridfinity Extended's Cullenect V2
label socket on a shelf in one corner (labels from MakerWorld 446624).
"""
import json, os, re, subprocess, threading
from pathlib import Path

import cell_layout
import pocket_bin

GEN = Path(os.environ.get("GENERATOR_DIR", "/app/generator")).resolve()
GFX = Path(os.environ.get("GFX_DIR", "/opt/gfx")).resolve()
HEIGHTS = list(range(3, 19))
SYSTEMS = {"groove": ["hex", "solid"], "click": ["hex", "solid"]}
OLD = re.compile(r"(flex|cullenect)/print-bin-\1_")   # the names before 2026-11-04
RENAMED = {"flex": "groove", "cullenect": "click"}
CULLENECT = {"label_style": "cullenect", "label_position": "left", "label_size": "[0.97, 14, 0, 0.6]",
             "label_relief": "[36.3, 0, 0, 0.6]"}
CACHE_MAX = int(os.environ.get("CACHE_MAX_MB", "2000")) * 1_000_000

BIN = re.compile(r"(?P<system>[a-z]+)/print-bin-(?P=system)_(?P<kind>[a-z]+)-(?P<w>[\d.]+)x(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
DIVIDER = re.compile(r"dividers/print-divider-(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
TAB = re.compile(r"labels/flex/print-divider-tab-(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
LID = re.compile(r"lids/print-lid-(?P<w>[\d.]+)x(?P<d>[\d.]+)-(?P<style>flat|stacking)\.stl")
HOOD = re.compile(r"lids/hood/print-hood-lid-(?P<w>[\d.]+)x(?P<d>[\d.]+)-(?P<h>\d+(?:\.\d)?)mm-(?P<style>flat|stacking)\.stl")
LID_FIT = 0.10   # the friction fit that held best in the test prints
# Hood lids (Reza 2026-12-08, Q18428 b): with LID_FIT they were far too tight (a stiff box cannot peel off like a flat lid),
# so the hood's ring sits 0.05 mm off the lip (the hood fit test's best, Reza 2026-12-08). Rendered hoods are cached under a folder named after it (_cached), so a new
# seat never serves an old file.
HOOD_FIT = -0.05
HOOD_SEAT = f"seat-{HOOD_FIT:.2f}"
CELLBIN = re.compile(r"batteries/print-cell-bin-(?P<cell>[\d.]+x[\d.]+(?:x[\d.]+)?)-(?P<w>[\d.]+)x(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
POCKET = re.compile(r"pockets/print-pocket-bin-(?P<shape>d?[\d.]+x[\d.]+(?:x[\d.]+)?)-(?P<w>[\d.]+)x(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
POCKET_REV = "notch-2"   # the cache folder of the box pocket bins: a new one when their geometry changes
SHAPED = re.compile(r"pockets/print-shaped-bin-(?P<id>[0-9a-f]{12})-(?P<w>[\d.]+)x(?P<d>[\d.]+)x(?P<h>\d+)\.stl")
SHAPES = Path(os.environ.get("SHAPES_DIR", "/data/presets/shapes"))   # app.py sets it (DATA/presets/shapes)
SHAPES_MAX = 5000   # outlines kept; the oldest (by last use) go first, never one a saved layout uses (shape_refs)
SHAPED_ID = re.compile(r"print-shaped-bin-([0-9a-f]{12})-")
REF_DIRS = []       # folders of saved layout presets (app.py: DATA/presets/layout)
HOOD_MIN, HOOD_MAX = 2.0, 120.0   # hood clearance, mm (click_lid.scad: at least its 45 deg step + 0.4)

_locks, _locks_lock = {}, threading.Lock()


def cells(v):
    return float(str(v).strip("[]").split(",")[0])


def _presets():
    sets = json.loads((GEN / "presets/solid_light.json").read_text())["parameterSets"]
    out = {}
    for k, p in sets.items():   # one preset per footprint; the height is set per render
        if not k.endswith("-flat"):
            out.setdefault((cells(p["width"]), cells(p["depth"])), p)
    return out


PRESETS = _presets()


def sizes(system):
    return sorted((w, d) for w, d in PRESETS if not (system == "click" and d == 0.5))   # no half-deep click bins (the shelf fills them)


def catalog():
    return {"heights": HEIGHTS,
            "systems": {s: {"kinds": k, "sizes": [[w, d] for w, d in sizes(s)]} for s, k in SYSTEMS.items()},
            "divider_depths": sorted({d for _, d in PRESETS}),
            "lid_sizes": [[w, d] for w, d in sorted(PRESETS)],
            "hood": {"min": HOOD_MIN, "max": HOOD_MAX},
            "cells": cells_catalog()}


CELL_SIZES = [(w, d) for w, d in sorted(PRESETS) if w <= 4]   # battery bin footprints (long side first, as the lids)


def cells_catalog():
    """what the battery bins for any cell can be: presets, limits, footprints, heights"""
    return {"presets": {k: list(v) for k, v in cell_layout.PRESETS.items()}, "limits": cell_layout.LIMITS,
            "sizes": [[w, d] for w, d in CELL_SIZES], "heights": list(cell_layout.UNITS)[:5], "fit": cell_layout.FIT}


def cell_file(dims, w, d, u):
    return f"batteries/print-cell-bin-{cell_layout.spec_name(dims)}-{w:g}x{d:g}x{u}.stl"


def cells_info(cell, w, d, u):
    """the layout of a battery bin (cell_layout.layout) and its file name; ValueError for what cannot be made"""
    w, d, u = float(w), float(d), int(u)
    if (w, d) not in CELL_SIZES:
        raise ValueError("footprint: one of the lid sizes up to 4 wide, long side first")
    if u not in list(cell_layout.UNITS)[:5]:
        raise ValueError("height: 2 to 6 units")
    lay = cell_layout.layout(cell, w, d, u)
    return {**lay, "file": cell_file(tuple(lay["cell"]), w, d, u) if lay["count"] else None}


def pocket_info(shape, w, d, u):
    """the plan of a pocket bin (pocket_bin.plan) with its footprint and height, or None for what cannot be made"""
    sh = pocket_bin.shape(shape)
    try:
        name = f"{w}x{d}x{u}"
        w, d, u = float(w), float(d), int(u)
    except ValueError:
        return None
    if not sh or (w, d) not in PRESETS or u not in HEIGHTS or name != f"{w:g}x{d:g}x{u}":   # one name per bin
        return None
    l, wd, h, rnd = sh
    if not pocket_bin.fits(l, wd, h, w, d, u):
        return None
    return {**pocket_bin.plan(l, wd, h, rnd, w, d, u), "w": w, "d": d, "u": u}


def shape_refs():
    """the shape ids that saved layout presets use (REF_DIRS, set by app.py): never evicted"""
    out = set()
    for d in REF_DIRS:
        for f in Path(d).glob("*.json"):
            try:
                out.update(SHAPED_ID.findall(f.read_text()))
            except OSError:
                pass
    return out


def _write_shape(f, rec):
    SHAPES.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(f".{threading.get_ident()}.tmp")
    tmp.write_text(json.dumps(rec))
    tmp.replace(f)


def save_shape(outline, h, name="", sid=None):
    """keep a traced outline for shaped pocket bins and return its record as kept. Without sid the outline is a fresh
    trace (pocket_bin.make_shape); with sid it is a kept record carried in a project or share link, taken as it is if
    its id matches its content (pocket_bin.restore_shape). A shape kept already keeps its record (a name is only filled
    in when it had none). Over SHAPES_MAX the least used go, but never one a saved layout preset uses."""
    rec = pocket_bin.restore_shape(sid, outline, h, name) if sid else pocket_bin.make_shape(outline, h, name)
    f = SHAPES / f"{rec['id']}.json"
    if f.exists():
        old = json.loads(f.read_text())
        if rec["name"] and not old.get("name"):
            old = {**old, "name": rec["name"]}
            _write_shape(f, old)
        else:
            os.utime(f)
        return old
    _write_shape(f, rec)
    old = sorted(SHAPES.glob("*.json"), key=lambda x: x.stat().st_mtime)
    excess = len(old) - SHAPES_MAX
    if excess > 0:
        keep = shape_refs() | {rec["id"]}
        for x in old:
            if excess <= 0:
                break
            if x.stem not in keep:
                x.unlink(missing_ok=True)
                excess -= 1
    return rec


def load_shape(sid):
    f = SHAPES / f"{sid}.json"
    if not pocket_bin.SHAPE_ID.fullmatch(sid) or not f.is_file():
        return None
    return json.loads(f.read_text())


def shaped_info(sid, w, d, u):
    """the plan of a shaped pocket bin with its footprint and height, or None for what cannot be made"""
    rec = load_shape(sid)
    try:
        name = f"{w}x{d}x{u}"
        w, d, u = float(w), float(d), int(u)
    except ValueError:
        return None
    if not rec or (w, d) not in PRESETS or u not in HEIGHTS or name != f"{w:g}x{d:g}x{u}":
        return None
    try:
        return {**pocket_bin.shape_plan(rec, w, d, u), "w": w, "d": d, "u": u}
    except ValueError:
        return None


def _lock(key):
    with _locks_lock:
        return _locks.setdefault(key, threading.Lock())


def _prune(root):
    # a file can vanish between rglob and stat (another prune, a test tidying up): skip it instead of failing
    files = []
    for f in root.rglob("*.stl"):
        try:
            st = f.stat()
        except FileNotFoundError:
            continue
        files.append((st.st_atime, st.st_size, f))
    files.sort(key=lambda t: t[0])
    total = sum(size for _, size, _ in files)
    for _, size, f in files:
        if total <= CACHE_MAX:
            break
        total -= size
        f.unlink(missing_ok=True)


def _render(openscad, args, out, cwd):
    """openscad: the server's runner (shares its job limit); writes out atomically"""
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.stl")
    openscad(["--export-format", "binstl", *args, "-o", str(tmp)], cwd=cwd)
    tmp.replace(out)


def _base(openscad, root, system, w, d, h):
    out = root / ".base" / system / f"solid_light-{w:g}x{d:g}x{h}.stl"
    with _lock(out):
        if not out.exists():
            p = {**PRESETS[(w, d)], "height": f"[{h}, 0]", **(CULLENECT if system == "click" else {})}
            preset = out.with_suffix(".json")
            preset.parent.mkdir(parents=True, exist_ok=True)
            preset.write_text(json.dumps({"fileFormatVersion": "1", "parameterSets": {"bin": p}}))
            _render(openscad, ["-p", str(preset), "-P", "bin", str(GFX / "gridfinity_basic_cup.scad")], out, GFX)
    return out


def _cached(rel, root):
    """where a catalog file lives in the cache: hoods under their seat (the URL name stays the same)"""
    if HOOD.fullmatch(rel):
        return root / "lids" / "hood" / HOOD_SEAT / rel[len("lids/hood/"):]
    if POCKET.fullmatch(rel):   # notches turned half a facet (2026-12-11): files rendered before are not served again
        return root / "pockets" / POCKET_REV / rel[len("pockets/"):]
    return root / rel


def rendered(rel, root):
    """True if a catalog name is already in the cache under root, False if it would have to be rendered, None if rel is
    not a catalog name at all"""
    rel = OLD.sub(lambda m: f"{RENAMED[m[1]]}/print-bin-{RENAMED[m[1]]}_", rel)
    if not (BIN.fullmatch(rel) or DIVIDER.fullmatch(rel) or TAB.fullmatch(rel) or LID.fullmatch(rel) or HOOD.fullmatch(rel)
            or CELLBIN.fullmatch(rel) or POCKET.fullmatch(rel) or SHAPED.fullmatch(rel)):
        return None
    return _cached(rel, root).exists()


def path(rel, root, openscad):
    """the file for a catalog name under root (the cache), rendered if missing; None if rel is not in the catalog"""
    rel = OLD.sub(lambda m: f"{RENAMED[m[1]]}/print-bin-{RENAMED[m[1]]}_", rel)
    if (m := BIN.fullmatch(rel)):
        system, kind, w, d, h = m["system"], m["kind"], float(m["w"]), float(m["d"]), int(m["h"])
        if kind not in SYSTEMS.get(system, []) or (w, d) not in sizes(system) or h not in HEIGHTS:
            return None
        def make(out):
            base = _base(openscad, root, system, w, d, h)
            _render(openscad, ["-D", 'part="bin"', "-D", f'bin="{base}"', "-D", f"cells_x={w:g}", "-D", f"cells_y={d:g}",
                               "-D", f"height={h}", "-D", f"pattern={'true' if kind == 'hex' else 'false'}",
                               "-D", f"flex={'true' if system == 'groove' else 'false'}", "scad/rib_bin.scad"], out, GEN)
    elif (m := DIVIDER.fullmatch(rel) or TAB.fullmatch(rel)):
        d, h, tab = float(m["d"]), int(m["h"]), rel.startswith("labels/")
        if d not in {d for _, d in PRESETS} or h not in HEIGHTS:
            return None
        def make(out):
            _render(openscad, [*(["-D", "tab=true"] if tab else []), "-D", 'part="divider"', "-D", f"cells_y={d:g}",
                               "-D", f"height={h}", "scad/rib_bin.scad"], out, GEN)
    elif (m := LID.fullmatch(rel)):
        w, d, style = float(m["w"]), float(m["d"]), m["style"]
        if (w, d) not in PRESETS:
            return None
        def make(out):
            _render(openscad, ["-D", f"cells_x={w:g}", "-D", f"cells_y={d:g}", "-D", 'bin_type="universal"', "-D", f"FIT={LID_FIT}",
                               "-D", f'style="{style}"', "-D", 'grip="hole"', "scad/click_lid.scad"], out, GEN)
    elif (m := HOOD.fullmatch(rel)):
        w, d, h, style = float(m["w"]), float(m["d"]), float(m["h"]), m["style"]
        if (w, d) not in PRESETS or not HOOD_MIN <= h <= HOOD_MAX or m["h"] != f"{h:g}":   # one name per lid
            return None
        def make(out):
            _render(openscad, ["-D", f"cells_x={w:g}", "-D", f"cells_y={d:g}", "-D", 'bin_type="universal"', "-D", f"FIT={LID_FIT}",
                               "-D", f"HOOD_FIT={HOOD_FIT}", "-D", f'style="{style}"', "-D", f"hood_h={h:g}",
                               "scad/click_lid.scad"], out, GEN)
    elif (m := CELLBIN.fullmatch(rel)):
        try:
            info = cells_info(m["cell"], m["w"], m["d"], m["h"])
        except ValueError:
            return None
        if info["file"] != rel:   # one name per bin
            return None
        def make(out):
            _render_cells(openscad, root, info, out)
    elif (m := POCKET.fullmatch(rel)) or (m := SHAPED.fullmatch(rel)):
        if "id" in m.groupdict():
            if (rec_f := SHAPES / f"{m['id']}.json").exists():
                os.utime(rec_f)   # last use
            if (out := _cached(rel, root)).exists():   # rendered already: served even if its record has gone
                os.utime(out)
                return out
        info = pocket_info(m["shape"], m["w"], m["d"], m["h"]) if "shape" in m.groupdict() else shaped_info(m["id"], m["w"], m["d"], m["h"])
        if not info:
            return None
        def make(out):
            w, d, u = info["w"], info["d"], info["u"]
            _render(openscad, ["-D", f'bin="{_cup(openscad, root, w, d, u)}"', "-D", f"cells_x={w:g}", "-D", f"cells_y={d:g}",
                               "-D", f"height={u}", *pocket_bin.scad_args(info), "scad/pocket_bin.scad"], out, GEN)
    else:
        return None
    out = _cached(rel, root)
    with _lock(out):
        if not out.exists():
            make(out)
            threading.Thread(target=_prune, args=(root,), daemon=True).start()
    os.utime(out)   # last use, for _prune
    return out


def _cup(openscad, root, w, d, u):
    """Gridfinity Extended basic cup with solid feet and the stacking lip, for the battery bins"""
    out = root / ".base" / "cells" / f"cup-{w:g}x{d:g}x{u}.stl"
    with _lock(out):
        if not out.exists():
            _render(openscad, ["-D", f"width=[{w:g},0]", "-D", f"depth=[{d:g},0]", "-D", f"height=[{u},0]", "-D", 'lip_style="normal"',
                               "-D", 'efficient_floor="off"', "-D", 'label_style="disabled"', "-D", 'fingerslide="none"',
                               str(GFX / "gridfinity_basic_cup.scad")], out, GFX)
    return out


def _render_cells(openscad, root, info, out):
    dims, w, d, u = info["cell"], info["w"], info["d"], info["u"]
    pts = "[" + ",".join("[" + ",".join(f"{v:.3f}" for v in p) + "]" for p in info["pockets"]) + "]"
    shape = ["-D", f"cell_d={dims[0]:g}"] if info["round"] else ["-D", f"block=[{dims[0]:g},{dims[1]:g}]"]
    _render(openscad, ["-D", f'bin="{_cup(openscad, root, w, d, u)}"', "-D", 'lip="normal"', "-D", f"cells_x={w:g}",
                       "-D", f"cells_y={d:g}", "-D", f"height={u}", "-D", 'cell="custom"', *shape, "-D", f"cell_l={dims[-1]:g}",
                       "-D", f"pockets={pts}", "-D", f"clr={info['fit']:g}", "-D", f"ch={info['chamfer']:g}", "scad/battery_bin.scad"], out, GEN)
