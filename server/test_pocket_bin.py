"""Pocket bins (server/pocket_bin.py, catalog kind pockets/): names, layouts, and one render through catalog.path.

Run: python3 -m unittest discover -s server -p 'test_*.py'
The render needs OpenSCAD and Gridfinity Extended (GFX_DIR); without them it is skipped.
"""
import os, shutil, struct, subprocess, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("GENERATOR_DIR", str(Path(__file__).resolve().parents[1] / "generator"))
import catalog      # noqa: E402
import pocket_bin   # noqa: E402

OPENSCAD = os.environ.get("OPENSCAD") or shutil.which("openscad")


def openscad(args, cwd):
    subprocess.run([OPENSCAD, "--backend", "Manifold", *args], cwd=cwd, check=True, capture_output=True, timeout=600)


class PocketNames(unittest.TestCase):
    def test_shapes(self):
        self.assertEqual(pocket_bin.shape("65x36x10"), (65, 36, 10, False))
        self.assertEqual(pocket_bin.shape("d6x3"), (6, 6, 3, True))
        for bad in ("36x65x10", "65.0x36x10", "65x36", "d6", "outline", "x6x3", "300x10x10"):
            self.assertIsNone(pocket_bin.shape(bad), bad)

    def test_catalog_names(self):
        self.assertIsNotNone(catalog.pocket_info("65x36x10", "2", "2", "3"))     # the proposer's lipo bin
        self.assertIsNone(catalog.pocket_info("65x36x10", "2.0", "2", "3"))      # one name per bin
        self.assertIsNone(catalog.pocket_info("65x36x10", "7", "1", "3"))        # no such footprint
        self.assertIsNone(catalog.pocket_info("65x36x10", "2", "1", "3"))        # does not fit (36.5 across in 35.5)
        self.assertIsNone(catalog.pocket_info("65x36x30", "2", "2", "3"))        # too tall for 3 units
        self.assertIsNone(catalog.path("pockets/print-pocket-bin-65x36x10-7x1x3.stl", Path("/nonexistent"), None))
        self.assertFalse(catalog.rendered("pockets/print-pocket-bin-65x36x10-2x2x3.stl", Path("/nonexistent")))

    def test_layout(self):
        p = pocket_bin.plan(65, 36, 10, False, 2, 2, 3)
        self.assertEqual((p["count"], p["nx"], p["ny"]), (2, 1, 2))   # as the proposer: 2 lipos in a 2x2x3
        self.assertAlmostEqual(p["floor_z"], 21 - 10.5)
        self.assertEqual(len(p["notches"]), 3)   # the two on the middle rib are one
        half = 42 - 0.25 - pocket_bin.EDGE
        for o in p["outlines"]:   # every pocket inside the edge
            self.assertTrue(all(abs(x) <= half + 1e-6 and abs(y) <= half + 1e-6 for x, y in o))
        p = pocket_bin.plan(6, 6, 3, True, 1, 1, 3)
        self.assertEqual(p["count"], 16)   # 6.5 mm pockets + 1.2 ribs in 35.5: 4 x 4
        self.assertEqual(len(p["outlines"][0]), 64)


GFX = Path(os.environ.get("GFX_DIR", "/opt/gfx"))


@unittest.skipUnless(OPENSCAD and (GFX / "gridfinity_basic_cup.scad").exists(), "needs OpenSCAD and GFX_DIR")
class PocketRender(unittest.TestCase):
    def test_render(self):
        catalog.GFX = GFX
        with tempfile.TemporaryDirectory() as root:
            f = catalog.path("pockets/print-pocket-bin-65x36x10-2x2x3.stl", Path(root), openscad)
            data = f.read_bytes()
            n = struct.unpack_from("<I", data, 80)[0]
            zs = [struct.unpack_from("<f", data, 84 + 50 * i + 12 + 12 * k + 8)[0] for i in range(n) for k in range(3)]
            self.assertGreater(n, 1000)
            from test_shaped_bin import closed_body
            _, closed, bodies, _ = closed_body(data)
            self.assertTrue(closed, "every edge in two triangles")   # the notches turned half a facet (2026-12-11)
            self.assertEqual(bodies, 1)
            self.assertAlmostEqual(min(zs), 0, delta=0.01)
            self.assertAlmostEqual(max(zs), 7 * 3 + 3.74, delta=0.3)   # the stacking lip's top


if __name__ == "__main__":
    unittest.main()
