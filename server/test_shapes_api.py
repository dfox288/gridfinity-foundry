"""POST /api/shapes through the server (app.py): a write like uploads and presets (with USER_HEADER set it needs the
sign-in header), and a kept record sent back with its id is taken only when the id matches it.

Run: python3 -m unittest discover -s server -p 'test_*.py'   (plain Python, no OpenSCAD needed)
"""
import json, os, sys, tempfile, threading, unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("GENERATOR_DIR", str(Path(__file__).resolve().parents[1] / "generator"))
os.environ["QUIET"] = "1"
import app          # noqa: E402
import catalog      # noqa: E402
import pocket_bin   # noqa: E402
from test_shaped_bin import wrench   # noqa: E402


class ShapesApi(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        catalog.SHAPES = Path(self.tmp.name) / "shapes"
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}/api/shapes"
        self.header = app.USER_HEADER

    def tearDown(self):
        app.USER_HEADER = self.header
        self.srv.shutdown()
        self.srv.server_close()
        self.tmp.cleanup()

    def post(self, body, headers=None):
        req = Request(self.url, json.dumps(body).encode(), {"Content-Type": "application/json", **(headers or {})}, method="POST")
        try:
            with urlopen(req) as r:
                return r.status, json.loads(r.read())
        except HTTPError as e:
            return e.code, json.loads(e.read())

    def test_open_without_sign_in(self):
        app.USER_HEADER = ""
        status, rec = self.post({"outline": wrench(), "h": 8, "name": "wrench"})
        self.assertEqual(status, 200)
        self.assertTrue((catalog.SHAPES / f"{rec['id']}.json").is_file())

    def test_needs_sign_in_when_on(self):
        app.USER_HEADER = "X-Auth-Request-User"
        status, _ = self.post({"outline": wrench(), "h": 8})
        self.assertEqual(status, 401)
        self.assertFalse(catalog.SHAPES.exists() and any(catalog.SHAPES.iterdir()))
        status, rec = self.post({"outline": wrench(), "h": 8}, {"X-Auth-Request-User": "reza"})
        self.assertEqual(status, 200)
        self.assertEqual(len(rec["id"]), 12)

    def test_restore_checks_the_id(self):
        app.USER_HEADER = ""
        rec = pocket_bin.make_shape(wrench(), 8, "wrench")
        status, err = self.post({"id": "0123456789ab", "outline": rec["outline"], "h": 8})
        self.assertEqual(status, 400)
        self.assertIn("id", err["error"])
        status, got = self.post({"id": rec["id"], "outline": rec["outline"], "h": 8, "name": "wrench"})
        self.assertEqual((status, got["id"]), (200, rec["id"]))
        with urlopen(f"{self.url}/{rec['id']}") as r:
            self.assertEqual(json.loads(r.read())["outline"], [list(p) for p in rec["outline"]])


if __name__ == "__main__":
    unittest.main()
