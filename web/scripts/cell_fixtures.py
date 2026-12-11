#!/usr/bin/env python3
"""Fixtures for src/lib/cellLayout.test.ts: server/cell_layout.py's answers for a spread of cells, footprints and
heights, so the browser port (src/lib/cellLayout.ts) is checked against the server that renders the bins.

  python3 -I web/scripts/cell_fixtures.py > web/src/lib/cellLayout.fixtures.json
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "server"))
import cell_layout as cl   # noqa: E402

CASES = [((14.5, 50.5), 2, 2, 3), ((10.5, 44.5), 1, 1, 3), ((18.6, 65.2), 2, 2, 3), ((26.5, 17.5, 48.5), 2, 1, 4),
         ((8, 60), 1, 1, 6), ((8, 60), 1, 1.5, 5), ((8, 21), 1, 1, 2), ((8, 30), 1, 0.5, 3), ((6, 21), 1.5, 1.5, 2),
         ((10, 110), 1, 1, 6), ((20, 10, 60), 2, 1, 6), ((17, 12, 40), 1, 1, 4), ((40, 100), 2, 2, 6), ((34.2, 61.5), 3, 2, 5),
         ((24, 2.1, 32), 2, 1, 3), ((11, 1, 15), 1, 1, 3), ((7.3, 25), 2, 1, 3)]

out = []
for cell, w, d, u in CASES:
    r = cl.layout(cell, w, d, u)
    out.append({"cell": list(cell), "w": w, "d": d, "u": u,
                **{k: r[k] for k in ("count", "method", "cell_top", "hood", "rib", "chamfer", "pockets")}})
print(json.dumps(out))
