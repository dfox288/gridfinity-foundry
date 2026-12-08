"""Unit tests for the lid seats: a hood lid rendered by the app sits with its ring 0.05 mm off the bin's lip (HOOD_FIT -0.05, the hood fit test's best;
Reza 2026-12-08, Q18428 b: with the lids' 0.10 the hoods needed pliers), while flat lids still press 0.10 into it.

Run: python3 -m unittest discover -s server -p 'test_*.py'
The renders go through catalog.path (the app's own OpenSCAD arguments) and are skipped without OpenSCAD.

The lip's vertical face is 1.91 mm in from the bin's outer face (generator/scad/click_lid.scad, universal). On the
straight walls the ring's outer face is at u = 1.91 - fit, so the overlap with the lip is 1.91 - (the smallest u of the
ring's vertices there). Both renders are flat (printed upside down), so the ring's bottom is the highest point and the
lip's face is 0.4 to 2.95 mm below it in the print (between the lead-in and the lip top).
"""
import os, shutil, struct, subprocess, sys, tempfile, threading, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("GENERATOR_DIR", str(Path(__file__).resolve().parents[1] / "generator"))
import catalog   # noqa: E402

OPENSCAD = os.environ.get("OPENSCAD") or shutil.which("openscad")
LIP_FACE = 1.91   # u of the lip's vertical face (click_lid.scad)
R = 3.75          # the bin's corner radius: only the straight walls press


def openscad(args, cwd):
    subprocess.run([OPENSCAD, "--backend", "Manifold", *args], cwd=cwd, check=True, capture_output=True, timeout=600)


def stl_vertices(path):
    data = Path(path).read_bytes()
    n = struct.unpack_from("<I", data, 80)[0]
    return {struct.unpack_from("<3f", data, 84 + 50 * i + 12 + 12 * k) for i in range(n) for k in range(3)}


def overlap(path, w, d):
    """how far the ring reaches past the lip's vertical face on the side walls (mm; 0 = just touching)"""
    vs = stl_vertices(path)
    zmax = max(v[2] for v in vs)
    W, D = 42 * w - 0.5, 42 * d - 0.5
    u = [W / 2 - abs(x) for x, y, z in vs
         if 0.3 < zmax - z < 2.9 and abs(y) <= D / 2 - R - 1 + 0.01 and W / 2 - abs(x) < 2.5]   # the side walls' seat
    return LIP_FACE - min(u)


@unittest.skipUnless(OPENSCAD, "needs OpenSCAD")
class LidSeat(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)

    @classmethod
    def tearDownClass(cls):
        for t in threading.enumerate():   # catalog's cache pruning, started after each render
            if t is not threading.current_thread() and t.name.endswith("(_prune)"):
                t.join()
        cls.tmp.cleanup()

    def test_hood_seat_gap(self):
        self.assertEqual(catalog.HOOD_FIT, -0.05)
        f = catalog.path("lids/hood/print-hood-lid-2x1-7mm-flat.stl", self.root, openscad)
        self.assertIn(catalog.HOOD_SEAT, f.parts)   # cached per seat: an old seat is never served
        self.assertAlmostEqual(overlap(f, 2, 1), -0.05, places=3)

    def test_flat_lid_presses(self):
        f = catalog.path("lids/print-lid-2x1-flat.stl", self.root, openscad)
        self.assertAlmostEqual(overlap(f, 2, 1), catalog.LID_FIT, places=3)


class HoodCache(unittest.TestCase):
    def test_paths(self):
        root = Path("/cache")
        self.assertEqual(catalog._cached("lids/hood/print-hood-lid-2x1-7mm-flat.stl", root),
                         root / "lids/hood" / catalog.HOOD_SEAT / "print-hood-lid-2x1-7mm-flat.stl")
        self.assertEqual(catalog._cached("lids/print-lid-2x1-flat.stl", root), root / "lids/print-lid-2x1-flat.stl")


if __name__ == "__main__":
    unittest.main()
