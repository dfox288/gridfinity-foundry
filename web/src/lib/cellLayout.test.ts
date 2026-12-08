// The browser's cell layouts agree with server/cell_layout.py (which renders the bins): fixtures written by
// web/scripts/cell_fixtures.py.
import { describe, expect, it } from "vitest";
import { cellSpec, hoodFor, layout, specName } from "./cellLayout";
import fixtures from "./cellLayout.fixtures.json";

describe("cell layout port", () => {
  for (const f of fixtures as { cell: number[]; w: number; d: number; u: number; count: number; method: string; cell_top: number; hood: number | null; rib: number | null; chamfer: number; pockets: number[][] }[]) {
    it(`${specName(f.cell)} in ${f.w}x${f.d}x${f.u}`, () => {
      const r = layout(f.cell, f.w, f.d, f.u);
      expect([r.count, r.method, r.cell_top, r.hood, r.rib, r.chamfer]).toEqual([f.count, f.method, f.cell_top, f.hood, f.rib, f.chamfer]);
      expect(r.pockets.length).toBe(f.pockets.length);
      r.pockets.forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(f.pockets[i][k], 2)));
    });
  }
  it("hood in whole units, limits", () => {
    expect(hoodFor(24.74 + 0.1)).toBe(7);
    expect(hoodFor(24.74 + 5.6)).toBe(14);
    expect(() => cellSpec([2, 50])).toThrow();
    expect(() => cellSpec([10, 130])).toThrow();
    expect(specName([26.5, 17.5, 48.5])).toBe("26.5x17.5x48.5");
  });
});
