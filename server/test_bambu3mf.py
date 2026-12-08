"""Unit tests for the baseplate pieces in the Bambu 3MF: every piece one closed body, no non-manifold edge.

Run: python3 -m unittest discover -s server -p 'test_*.py'
The GridFlock test renders the real test layout's plate (300 x 400 mm on the P1S bed; the makerlab repo's
gridfinity-foundry/tests/test-layout-bambu.3mf) and is skipped without OpenSCAD and GridFlock (GRIDFLOCK_DIR,
/opt/gridflock in the image); the fixture comparison is skipped where the makerlab repo is not around.
"""
import io, os, re, shutil, struct, subprocess, sys, tempfile, unittest, zipfile
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bambu3mf   # noqa: E402

GRIDFLOCK = Path(os.environ.get("GRIDFLOCK_DIR", "/opt/gridflock"))
OPENSCAD = os.environ.get("OPENSCAD") or shutil.which("openscad")
FIXTURE = Path(__file__).resolve().parents[2] / "tests" / "test-layout-bambu.3mf"   # makerlab-projects/gridfinity-foundry/tests
LAYOUT_PLATE = ["-D", "bed_size=[256.0, 256.0]", "-D", "plate_size=[300, 400]"]


def mesh_check(verts, faces):
    """bodies (faces joined by shared edges), non-manifold edges (not exactly one face each way), volume"""
    directed = Counter()
    for a, b, c in faces:
        directed.update(((a, b), (b, c), (c, a)))
    edges = {tuple(sorted(e)) for e in directed}
    bad = sum(1 for a, b in edges if directed[(a, b)] != 1 or directed[(b, a)] != 1)
    parent = list(range(len(faces)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    first = {}
    for i, (a, b, c) in enumerate(faces):
        for e in ((a, b), (b, c), (c, a)):
            j = first.setdefault(tuple(sorted(e)), i)
            parent[find(i)] = find(j)
    vol = 0.0
    for a, b, c in faces:
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = verts[a], verts[b], verts[c]
        vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
    return {"bodies": len({find(i) for i in range(len(faces))}), "nonmanifold": bad, "volume": vol}


def binary_stl(tris):
    out = bytearray(80) + struct.pack("<I", len(tris))
    for t in tris:
        out += struct.pack("<12fH", 0, 0, 0, *t[0], *t[1], *t[2], 0)
    return bytes(out)


def box(x0, y0, z0, x1, y1, z1):
    """a closed box as 12 outward triangles"""
    p = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    quads = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return [t for a, b, c, d in quads for t in ((p[a], p[b], p[c]), (p[a], p[c], p[d]))]


class DropSheets(unittest.TestCase):
    def test_pair_cancels(self):
        self.assertEqual(bambu3mf.drop_sheets([(0, 1, 2), (2, 1, 0), (0, 2, 3)]), [(0, 2, 3)])
        self.assertEqual(bambu3mf.drop_sheets([(1, 2, 0), (0, 2, 1)]), [])

    def test_odd_count_keeps_one_the_majority_way(self):
        self.assertEqual(bambu3mf.drop_sheets([(0, 1, 2), (1, 0, 2), (2, 0, 1)]), [(0, 1, 2)])
        self.assertEqual(bambu3mf.drop_sheets([(0, 1, 2), (1, 2, 0)]), [(0, 1, 2)])   # a plain duplicate: one kept

    def test_clean_mesh_unchanged(self):
        v, f = bambu3mf.read_stl(binary_stl(box(0, 0, 0, 10, 10, 5)))
        self.assertEqual(bambu3mf.drop_sheets(f), f)


class SyntheticSliver(unittest.TestCase):
    """Two boxes 0.000002 mm apart (a puzzle gap GridFlock leaves a few microns wide): welded at 5 decimals their
    facing walls share vertices and face opposite ways. Before the fix the sheet stayed as two faces, the edges
    around it were non-manifold and split_parts saw one part."""

    def test_two_pieces_closed(self):
        tris = box(0, 0, 0, 10, 10, 5) + box(10.000002, 0, 0, 20, 10, 5)
        verts, faces = bambu3mf.read_stl(binary_stl(tris))
        whole = mesh_check(verts, faces)
        self.assertEqual(whole["nonmanifold"], 0)
        self.assertAlmostEqual(whole["volume"], 1000, places=2)
        self.assertEqual(whole["bodies"], 1)   # the welded wall is gone, so the boxes are one solid now
        for v, f in bambu3mf.split_parts(verts, faces):
            self.assertEqual(mesh_check(v, f)["nonmanifold"], 0)

    def test_ascii_gap_kept_at_4_decimals(self):
        """a 0.2 micron gap read at 4 decimals: two pieces, each closed"""
        tris = box(0, 0, 0, 10, 10, 5) + box(10.0002, 0, 0, 20, 10, 5)
        text = "solid t\n" + "".join(
            "facet normal 0 0 0\nouter loop\n" + "".join(f"vertex {x!r} {y!r} {z!r}\n" for x, y, z in t) + "endloop\nendfacet\n"
            for t in tris) + "endsolid t\n"
        verts, faces = bambu3mf.read_stl(text.encode(), decimals=4)
        parts = bambu3mf.split_parts(verts, faces)
        self.assertEqual(len(parts), 2)
        for v, f in parts:
            check = mesh_check(v, f)
            self.assertEqual((check["bodies"], check["nonmanifold"]), (1, 0))
            self.assertAlmostEqual(check["volume"], 500, delta=0.02)


def fixture_pieces():
    """baseplate pieces of the test layout as exported 2026-11-03 (before the fix): name -> (verts, faces)"""
    z = zipfile.ZipFile(FIXTURE)
    cfg = z.read("Metadata/model_settings.config").decode()
    names = dict(re.findall(r'<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"', cfg))
    out = {}
    for n in z.namelist():
        m = re.match(r"3D/Objects/object_(\d+)\.model$", n)
        if m and "baseplate" in names.get(m[1], ""):
            s = z.read(n).decode()
            v = [tuple(map(float, t)) for t in re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', s)]
            f = [tuple(map(int, t)) for t in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', s)]
            out[names[m[1]]] = (v, f)
    return out


@unittest.skipUnless(OPENSCAD and (GRIDFLOCK / "gridflock.scad").is_file(), "needs OpenSCAD and GridFlock")
class TestLayoutPlate(unittest.TestCase):
    """The real test layout's plate, through the 3MF path (full-precision ASCII, welded at 4 decimals, split)."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.stl = {}
        for fmt in ("asciistl", "binstl"):
            out = Path(cls.tmp.name) / f"plate-{fmt}.stl"
            subprocess.run([OPENSCAD, "--backend", "Manifold", "--export-format", fmt, *LAYOUT_PLATE, "-o", str(out), "gridflock.scad"],
                           cwd=GRIDFLOCK, check=True, capture_output=True, timeout=600)
            cls.stl[fmt] = out.read_bytes()
        cls.pieces = bambu3mf.split_parts(*bambu3mf.read_stl(cls.stl["asciistl"], decimals=4))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_every_piece_closed(self):
        self.assertEqual(len(self.pieces), 4)
        for v, f in self.pieces:
            check = mesh_check(v, f)
            self.assertEqual((check["bodies"], check["nonmanifold"]), (1, 0), bambu3mf.bounds(v))
            self.assertGreater(check["volume"], 0)

    def test_written_3mf_keeps_them_closed(self):
        groups = [{"label": "baseplate", "filament": "PLA", "slot": 1,
                   "parts": [(f"baseplate piece {i + 1}", v, f) for i, (v, f) in enumerate(self.pieces)]}]
        data, _ = bambu3mf.build("t", groups, [256, 256])
        z = zipfile.ZipFile(io.BytesIO(data))
        for n in z.namelist():
            if n.startswith("3D/Objects/"):
                s = z.read(n).decode()
                v = [tuple(map(float, t)) for t in re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', s)]
                f = [tuple(map(int, t)) for t in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', s)]
                check = mesh_check(v, f)
                self.assertEqual((check["bodies"], check["nonmanifold"]), (1, 0), n)
                # as a slicer or checker sees it: vertices welded by position, in float32 (Bambu Studio's precision)
                pos = {}
                remap = [pos.setdefault(struct.unpack("<3f", struct.pack("<3f", *p)), len(pos)) for p in v]
                welded = [t for t in ((remap[a], remap[b], remap[c]) for a, b, c in f) if len(set(t)) == 3]
                self.assertEqual(len(welded), len(f), n)
                self.assertEqual(mesh_check(list(pos), welded)["nonmanifold"], 0, n)

    def test_binary_still_splits_into_one_body_each(self):
        """the float32 STL (preview, zip) with the sheets dropped: one body per piece, the volume unchanged"""
        pieces = bambu3mf.split_parts(*bambu3mf.read_stl(self.stl["binstl"]))
        self.assertEqual(len(pieces), 4)
        for (v, f), (av, af) in zip(pieces, self.pieces):
            check = mesh_check(v, f)
            self.assertEqual(check["bodies"], 1)
            self.assertAlmostEqual(check["volume"], mesh_check(av, af)["volume"], delta=0.5)

    @unittest.skipUnless(FIXTURE.is_file(), "test layout 3MF not here (makerlab repo)")
    def test_same_pieces_as_the_test_layout(self):
        old = fixture_pieces()
        self.assertEqual(len(old), len(self.pieces))
        before = []
        for name, (v, f) in sorted(old.items()):
            lo, hi = bambu3mf.bounds(v)
            match = [p for p in self.pieces if all(abs(a - b) < 0.01 for a, b in zip(bambu3mf.bounds(p[0])[0] + bambu3mf.bounds(p[0])[1], lo + hi))]
            self.assertEqual(len(match), 1, name)
            new, was = mesh_check(*match[0]), mesh_check(v, f)
            self.assertAlmostEqual(new["volume"], was["volume"], delta=0.5)
            before.append(was["nonmanifold"])
        self.assertGreater(sum(before), 0)   # the 2026-11-03 export had them


if __name__ == "__main__":
    unittest.main()
