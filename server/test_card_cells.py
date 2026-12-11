"""Cards and bits as cells (2026-12-11): the SD, microSD and hex bit presets, the wider ribs between card slots, and
their bins rendered through catalog.path as one closed body each.

Run: python3 -m unittest discover -s server -p 'test_*.py'
The renders need OpenSCAD and Gridfinity Extended (GFX_DIR); without them they are skipped.
"""
import os, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("GENERATOR_DIR", str(Path(__file__).resolve().parents[1] / "generator"))
import catalog       # noqa: E402
import cell_layout   # noqa: E402
from test_shaped_bin import GFX, OPENSCAD, closed_body, openscad   # noqa: E402


class CardPresets(unittest.TestCase):
    def test_presets(self):
        self.assertEqual(cell_layout.cell_spec("SD"), (24.0, 2.1, 32.0))
        self.assertEqual(cell_layout.cell_spec("microSD"), (11.0, 1.0, 15.0))
        self.assertEqual(cell_layout.cell_spec("bit"), (7.3, 25.0))

    def test_card_ribs(self):
        sd = catalog.cells_info("SD", 2, 1, 3)
        self.assertEqual(sd["rib"] >= cell_layout.CARD_RIB - 1e-6, True)   # room to pinch one card out
        self.assertGreaterEqual(sd["count"], 12)
        self.assertEqual(sd["file"], "batteries/print-cell-bin-24x2.1x32-2x1x3.stl")
        self.assertEqual(cell_layout.rib_for((26.5, 17.5, 48.5)), cell_layout.RIB)   # a 9 V block keeps the thin rib
        self.assertEqual(cell_layout.rib_for((14.5, 50.5)), cell_layout.RIB)
        bit = catalog.cells_info("bit", 2, 1, 3)
        self.assertGreaterEqual(bit["count"], 24)
        self.assertEqual(bit["hood"] % 7, 0)


@unittest.skipUnless(OPENSCAD and (GFX / "gridfinity_basic_cup.scad").exists(), "needs OpenSCAD and GFX_DIR")
class CardRender(unittest.TestCase):
    def test_render_closed(self):
        catalog.GFX = GFX
        with tempfile.TemporaryDirectory() as root:
            for cell in ("SD", "microSD", "bit"):
                info = catalog.cells_info(cell, 2, 1, 3)
                f = catalog.path(info["file"], Path(root), openscad)
                n, closed, bodies, (z0, z1) = closed_body(f.read_bytes())
                self.assertGreater(n, 1000, cell)
                self.assertTrue(closed, f"{cell}: every edge in two triangles")
                self.assertEqual(bodies, 1, cell)
                self.assertAlmostEqual(z0, 0, delta=0.01)


if __name__ == "__main__":
    unittest.main()
