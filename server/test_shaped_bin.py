"""Shaped pocket bins (pocket_bin.make_shape, shape_plan; catalog kind pockets/print-shaped-bin-<id>-...): the outline
kept, turned and centred, its pockets laid out, and one render through catalog.path that must be one closed body.

Run: python3 -m unittest discover -s server -p 'test_*.py'
The render needs OpenSCAD and Gridfinity Extended (GFX_DIR); without them it is skipped.
"""
import json, math, os, shutil, struct, subprocess, sys, tempfile, unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("GENERATOR_DIR", str(Path(__file__).resolve().parents[1] / "generator"))
import catalog      # noqa: E402
import pocket_bin   # noqa: E402

OPENSCAD = os.environ.get("OPENSCAD") or shutil.which("openscad")
GFX = Path(os.environ.get("GFX_DIR", "/opt/gfx"))


def wrench(angle=30, n=24, r=16):
    """an open-end wrench seen from above, 142 x 32 mm, turned by angle: two round heads (r 16) joined by an 11 mm handle
    (the outline traced as the photo trace gives it, dense and turned on the sheet)"""
    pts = []
    for cx, a0 in ((-55, 0.35), (55, math.pi + 0.35)):   # the handle leaves each head at +-0.35 rad
        for k in range(n + 1):  # r 16 heads
            a = a0 + (2 * math.pi - 0.7) * k / n
            pts.append((cx + r * math.cos(a), r * math.sin(a)))
    pts = [(x, y) for x, y in pts]
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    return [(x * c - y * s + 100, x * s + y * c + 140) for x, y in pts]


def closed_body(data):
    """(triangles, every edge in exactly two triangles, bodies, z range) of a binary STL"""
    n = struct.unpack_from("<I", data, 80)[0]
    edges, zs, parent = Counter(), [], {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for i in range(n):
        v = [struct.unpack_from("<3f", data, 84 + 50 * i + 12 + 12 * k) for k in range(3)]   # exact: shared corners are bit-equal
        zs += [p[2] for p in v]
        for a, b in ((v[0], v[1]), (v[1], v[2]), (v[2], v[0])):
            edges[(a, b) if a < b else (b, a)] += 1
            parent[find(a)] = find(b)
    bodies = len({find(a) for a in list(parent)})
    return n, all(c == 2 for c in edges.values()), bodies, (min(zs), max(zs))


class ShapeRecord(unittest.TestCase):
    def test_normalise(self):
        rec = pocket_bin.make_shape(wrench(), 8, "wrench")
        q = rec["outline"]
        xs, ys = [p[0] for p in q], [p[1] for p in q]
        self.assertAlmostEqual(max(xs) - min(xs), 142, delta=0.6)    # the long side along x, whatever the photo's angle
        self.assertAlmostEqual(max(ys) - min(ys), 32, delta=0.6)
        self.assertAlmostEqual(max(xs) + min(xs), 0, delta=0.05)     # centred
        self.assertGreater(pocket_bin.poly_area(q), 0)                # counter-clockwise
        self.assertLessEqual(len(q), pocket_bin.SHAPE_POINTS)
        self.assertEqual(rec["l"], math.ceil((max(xs) - min(xs) - pocket_bin.FIT) * 10 - 1e-6) / 10)
        # the same outline at another angle and starting corner is the same shape (one id)
        w2 = wrench(angle=-70)
        self.assertEqual(len(rec["id"]), 12)
        self.assertEqual(pocket_bin.make_shape(w2[5:] + w2[:5], 8)["l"], rec["l"])

    def test_bad_outlines(self):
        for bad in ([], [[0, 0], [1, 1]], [[0, 0], [10, 10], [10, 0], [0, 10]], [[0, 0], [300, 0], [300, 20], [0, 20]], "x"):
            with self.assertRaises(ValueError, msg=str(bad)[:40]):
                pocket_bin.make_shape(bad, 5)
        with self.assertRaises(ValueError):
            pocket_bin.make_shape(wrench(), 0)

    def test_plan(self):
        rec = pocket_bin.make_shape(wrench(), 8)
        self.assertEqual(pocket_bin.grid(rec["l"], rec["w"], 3, 1)[0], 0)      # 142 + play does not go in a 3x1 (119.5 inside)
        p = pocket_bin.shape_plan(rec, 4, 1, 3)
        self.assertEqual(p["count"], 1)
        self.assertAlmostEqual(p["floor_z"], 21 - 8.5)
        (x1, y1, r1), (x2, y2, r2) = p["notches"]
        self.assertAlmostEqual(x1, x2)
        self.assertLess(abs(x1), 15)            # across the handle, near the middle
        self.assertAlmostEqual(abs(y1 - y2), 2 * 16 * math.sin(0.35), delta=1)   # the handle's width
        p = pocket_bin.shape_plan(rec, 4, 2, 3)
        self.assertEqual(p["count"], 2)          # two wrenches side by side
        half_x, half_y = 84 - 0.25 - pocket_bin.EDGE, 42 - 0.25 - pocket_bin.EDGE
        for o in p["outlines"]:
            self.assertTrue(all(abs(x) <= half_x + 1e-6 and abs(y) <= half_y + 1e-6 for x, y in o))
        p = pocket_bin.shape_plan(rec, 1, 4, 3)  # turned: the long side along y
        self.assertEqual(p["count"], 1)
        ys = [y for _, y in p["outlines"][0]]
        self.assertGreater(max(ys) - min(ys), 141)
        with self.assertRaises(ValueError):
            pocket_bin.shape_plan(rec, 4, 1, 2 if False else 1)   # 1 unit: too low (and not a height)

    def test_catalog_names(self):
        with tempfile.TemporaryDirectory() as d:
            catalog.SHAPES = Path(d)
            rec = catalog.save_shape(wrench(), 8, "wrench")
            self.assertTrue((Path(d) / f"{rec['id']}.json").is_file())
            self.assertEqual(catalog.save_shape(wrench(), 8)["id"], rec["id"])
            self.assertIsNotNone(catalog.shaped_info(rec["id"], "4", "1", "3"))
            self.assertIsNone(catalog.shaped_info(rec["id"], "4.0", "1", "3"))   # one name per bin
            self.assertIsNone(catalog.shaped_info(rec["id"], "3", "1", "3"))     # does not fit
            self.assertIsNone(catalog.shaped_info("0123456789ab", "4", "1", "3"))   # no such shape
            self.assertFalse(catalog.rendered(f"pockets/print-shaped-bin-{rec['id']}-4x1x3.stl", Path(d)))
            self.assertIsNone(catalog.path("pockets/print-shaped-bin-0123456789ab-4x1x3.stl", Path(d), None))

    def test_save_keeps_the_kept_name(self):
        # a shape kept already answers with its record as kept, not with the name of the new post (which was not written)
        with tempfile.TemporaryDirectory() as d:
            catalog.SHAPES = Path(d)
            rec = catalog.save_shape(wrench(), 8, "wrench")
            again = catalog.save_shape(wrench(), 8, "spanner")
            self.assertEqual(again["name"], "wrench")
            self.assertEqual(catalog.load_shape(rec["id"])["name"], "wrench")
            # a shape kept without a name gets the first name posted for it, written
            plain = catalog.save_shape(wrench(), 9)
            self.assertEqual(plain["name"], "")
            self.assertEqual(catalog.save_shape(wrench(), 9, "pliers")["name"], "pliers")
            self.assertEqual(catalog.load_shape(plain["id"])["name"], "pliers")

    def test_restore_from_a_page(self):
        # what a page sends back from a share link: the kept outline through JSON in a browser (whole numbers as 12,
        # -0 as 0) must give the same id; anything else is refused
        rec = pocket_bin.make_shape(wrench(), 8, "wrench")
        as_js = lambda v: int(v) if float(v).is_integer() else v   # noqa: E731
        sent = json.loads(json.dumps([[as_js(x), as_js(y)] for x, y in rec["outline"]]))
        back = pocket_bin.restore_shape(rec["id"], sent, as_js(rec["h"]), "wrench")
        self.assertEqual(back, {**rec, "outline": [tuple(p) for p in rec["outline"]]})
        self.assertFalse(any(math.copysign(1, v) < 0 and v == 0 for p in rec["outline"] for v in p))   # no -0.0 kept
        bad = [list(p) for p in rec["outline"]]
        bad[3][0] += 0.01
        for args in ((rec["id"], bad, 8), ("0123456789ab", sent, 8), (rec["id"], sent, 9), ("xyz", sent, 8), (rec["id"], "x", 8)):
            with self.assertRaises(ValueError):
                pocket_bin.restore_shape(*args)
        with tempfile.TemporaryDirectory() as d:
            catalog.SHAPES = Path(d)
            got = catalog.save_shape(sent, rec["h"], "wrench", rec["id"])
            self.assertEqual(got["id"], rec["id"])
            self.assertEqual(catalog.load_shape(rec["id"])["outline"], [list(p) for p in rec["outline"]])
            self.assertIsNotNone(catalog.shaped_info(rec["id"], "4", "1", "3"))

    def test_eviction_spares_saved_layouts(self):
        with tempfile.TemporaryDirectory() as d:
            catalog.SHAPES = Path(d) / "shapes"
            layouts = Path(d) / "layout"
            layouts.mkdir()
            old_max, old_refs = catalog.SHAPES_MAX, catalog.REF_DIRS
            catalog.SHAPES_MAX, catalog.REF_DIRS = 3, [layouts]
            try:
                used = catalog.save_shape(wrench(), 5, "used")
                os.utime(catalog.SHAPES / f"{used['id']}.json", (1, 1))   # the oldest of all
                (layouts / "Shop.json").write_text(json.dumps({"name": "Shop", "data": {"drawers": [{"layout": {"bins": [
                    {"file": f"pockets/print-shaped-bin-{used['id']}-4x1x3.stl"}]}}]}}))
                ids = []
                for k, h in enumerate((6, 7, 8, 9, 10)):
                    ids.append(catalog.save_shape(wrench(), h)["id"])
                    os.utime(catalog.SHAPES / f"{ids[-1]}.json", (10 + k, 10 + k))
                kept = {f.stem for f in catalog.SHAPES.glob("*.json")}
                self.assertEqual(len(kept), 3)
                self.assertIn(used["id"], kept)            # the saved layout's shape stays, oldest or not
                self.assertEqual(kept - {used["id"]}, set(ids[-2:]))   # the others: the newest
            finally:
                catalog.SHAPES_MAX, catalog.REF_DIRS = old_max, old_refs

    def test_rendered_bin_outlives_its_record(self):
        with tempfile.TemporaryDirectory() as d:
            catalog.SHAPES = Path(d) / "shapes"
            rel = "pockets/print-shaped-bin-0123456789ab-4x1x3.stl"
            f = catalog._cached(rel, Path(d))
            f.parent.mkdir(parents=True)
            f.write_bytes(b"solid")
            self.assertEqual(catalog.path(rel, Path(d), None), f)   # served from the cache, no record needed


def openscad(args, cwd):
    subprocess.run([OPENSCAD, "--backend", "Manifold", *args], cwd=cwd, check=True, capture_output=True, timeout=600)


@unittest.skipUnless(OPENSCAD and (GFX / "gridfinity_basic_cup.scad").exists(), "needs OpenSCAD and GFX_DIR")
class ShapedRender(unittest.TestCase):
    def test_render_closed(self):
        catalog.GFX = GFX
        with tempfile.TemporaryDirectory() as root:
            catalog.SHAPES = Path(root) / "shapes"
            # r 20: a notch corner fell on the handle's straight side before the notches were turned half a facet
            for r, fp in ((16, "4x2x3"), (20, "4x2x3")):
                rec = catalog.save_shape(wrench(r=r), 8, "wrench")
                f = catalog.path(f"pockets/print-shaped-bin-{rec['id']}-{fp}.stl", Path(root), openscad)
                if os.environ.get("KEEP_STL"):
                    shutil.copy(f, os.environ["KEEP_STL"])
                n, closed, bodies, (z0, z1) = closed_body(f.read_bytes())
                self.assertGreater(n, 1000)
                self.assertTrue(closed, f"r {r}: every edge in two triangles")
                self.assertEqual(bodies, 1)
                self.assertAlmostEqual(z0, 0, delta=0.01)
                self.assertAlmostEqual(z1, 7 * 3 + 3.74, delta=0.3)


if __name__ == "__main__":
    unittest.main()
