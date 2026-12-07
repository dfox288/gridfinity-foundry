import { describe, expect, it } from "vitest";
import cells from "../../../library/cells/cells.json";
import { HOOD_MAX, HOOD_MIN, hoodMm, lidFile } from "./lids";
import { binAndHood, cellBinEntry, cellLabel, cellSpec, presetOf } from "./cells";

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

  it("is sorted by cell, then count, and has the AA 22 option with its 35 mm hood (whole 7 mm units)", () => {
    const key = (b: (typeof bins)[number]) => [b.kind, Number(b.name.split(" × ")[1])] as const;
    const sorted = [...bins].sort((a, b) => key(a)[0].localeCompare(key(b)[0]) || key(a)[1] - key(b)[1]);
    expect(bins.map((b) => b.file)).toEqual(sorted.map((b) => b.file));
    expect(bins.find((b) => b.name === "AA × 22")).toEqual({
      file: "print-battery-bin-aa-22-2x2x3.stl", kind: "aa", name: "AA × 22", w: 2, d: 2, h: 3, hood: 35,
    });
  });
});

describe("battery bins for any cell (lib/cells.ts)", () => {
  it("reads a bin's cell, footprint and height from its file name", () => {
    expect(cellBinEntry("batteries/print-cell-bin-18.6x65.2-2x2x3.stl")).toEqual({
      file: "batteries/print-cell-bin-18.6x65.2-2x2x3.stl", type: "bin", system: "batteries", kind: "custom",
      w: 2, d: 2, h: 3, name: "Ø18.6 × 65.2", bytes: 0,
    });
    expect(cellBinEntry("batteries/print-cell-bin-26.5x17.5x48.5-2x1.5x4.stl")).toMatchObject({ w: 2, d: 1.5, h: 4, name: "26.5 × 17.5 × 48.5" });
    expect(cellBinEntry("cells/print-battery-bin-aa-16-2x2x3.stl")).toBeNull();
    expect(cellBinEntry("batteries/print-cell-bin-18.6-2x2x3.stl")).toBeNull();
  });

  it("names a bin from the server's layout by its preset and count, with its flat hood", () => {
    const lay = { cell: [18.6, 65.2], round: true, w: 2, d: 2, u: 3, count: 12, method: "staggered", pockets: [], cell_top: 71.2, hood: 48, rib: 1.2,
                  file: "batteries/print-cell-bin-18.6x65.2-2x2x3.stl" };
    const preset = presetOf(lay.cell, { AA: [14.5, 50.5], "18650": [18.6, 65.2], "9V": [26.5, 17.5, 48.5] });
    expect(preset).toBe("18650");
    expect(cellBinEntry(lay.file, lay, preset)).toMatchObject({ name: "18650 × 12", lid: { style: "flat", hood: 48 } });
    expect(lidFile({ w: 2, d: 2 }, { style: "flat", hood: 48 })).toBe("lids/hood/print-hood-lid-2x2-48mm-flat.stl");
  });

  it("writes cells as the server does and adds up the bin with its hood", () => {
    expect(cellSpec([18.6, 65.2])).toBe("18.6x65.2");
    expect(cellSpec([26.5, 17.5, 48.5])).toBe("26.5x17.5x48.5");
    expect(cellSpec([14.50001, 50])).toBe("14.5x50");
    expect(cellLabel([26.2, 50])).toBe("Ø26.2 × 50");
    expect(binAndHood(3, 48)).toBe(74.3);   // lip top 24.74 + 48 + 1.6
  });
});
