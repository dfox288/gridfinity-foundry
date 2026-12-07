import { describe, expect, it } from "vitest";
import cells from "../../../library/cells/cells.json";
import { HOOD_MAX, HOOD_MIN, hoodMm, lidFile } from "./lids";

// library/cells/cells.json: the ready-made battery and coin cell bins, each with the hood clearance its cells need
// (rebuilt from the bin generator's data by a sync script; the server lists the bins whose file is there)
const bins = cells.bins;

describe("cells.json", () => {
  it("lists every bin once, with a file name that says what the entry says", () => {
    expect(typeof cells.about).toBe("string");
    expect(bins.length).toBeGreaterThan(0);
    expect(new Set(bins.map((b) => b.file)).size).toBe(bins.length);
    for (const b of bins) {
      expect(Object.keys(b).sort()).toEqual(["d", "file", "h", "hood", "kind", "name", "w"]);
      const m = /^print-(battery|coin-cell)-bin-([a-z0-9]+)-(\d+)-(\d+)x(\d+)x(\d+)\.stl$/.exec(b.file);
      expect(m, b.file).not.toBeNull();
      const [, , kind, n, w, d, h] = m!;
      expect(b.kind).toBe(kind);
      expect([b.w, b.d, b.h]).toEqual([Number(w), Number(d), Number(h)]);
      expect(b.name).toBe(`${kind.toUpperCase()} × ${n}`);
      expect(b.h).toBe(3);
    }
  });

  it("gives each bin a hood the server makes: 2-120 mm in 0.1 mm steps", () => {
    for (const b of bins) {
      expect(b.hood).toBeGreaterThanOrEqual(HOOD_MIN);
      expect(b.hood).toBeLessThanOrEqual(HOOD_MAX);
      expect(hoodMm(b.hood)).toBe(b.hood);
      expect(lidFile(b, { style: "flat", hood: b.hood })).toBe(`lids/hood/print-hood-lid-${b.w}x${b.d}-${b.hood}mm-flat.stl`);
    }
  });

  it("is sorted by cell, then count, and has the AA 22 option with its 33.3 mm hood", () => {
    const key = (b: (typeof bins)[number]) => [b.kind, Number(b.name.split(" × ")[1])] as const;
    const sorted = [...bins].sort((a, b) => key(a)[0].localeCompare(key(b)[0]) || key(a)[1] - key(b)[1]);
    expect(bins.map((b) => b.file)).toEqual(sorted.map((b) => b.file));
    expect(bins.find((b) => b.name === "AA × 22")).toEqual({
      file: "print-battery-bin-aa-22-2x2x3.stl", kind: "aa", name: "AA × 22", w: 2, d: 2, h: 3, hood: 33.3,
    });
  });
});
