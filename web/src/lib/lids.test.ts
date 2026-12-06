import { describe, expect, it } from "vitest";
import { hoodMm, lidFile, lidLines, lidRise, lidZ } from "./lids";

describe("lids", () => {
  it("names the catalog files the server renders", () => {
    expect(lidFile({ w: 2, d: 1 }, { style: "flat" })).toBe("lids/print-lid-2x1-flat.stl");
    expect(lidFile({ w: 1.5, d: 0.5 }, { style: "stacking" })).toBe("lids/print-lid-1.5x0.5-stacking.stl");
    expect(lidFile({ w: 2, d: 2 }, { style: "flat", hood: 28.3 })).toBe("lids/hood/print-hood-lid-2x2-28.3mm-flat.stl");
    expect(lidFile({ w: 1, d: 1 }, { style: "stacking", hood: 7 })).toBe("lids/hood/print-hood-lid-1x1-7mm-stacking.stl");
  });

  it("keeps hood heights in range and in 0.1 mm steps", () => {
    expect(hoodMm(28.26)).toBe(28.3);
    expect(hoodMm(0.5)).toBe(2);
    expect(hoodMm(500)).toBe(120);
    expect(lidFile({ w: 1, d: 1 }, { style: "flat", hood: 6.04 })).toBe("lids/hood/print-hood-lid-1x1-6mm-flat.stl");
  });

  it("seats a lid with its ring 2.95 under the lip top", () => {
    // a flat hood lies roof down from 0 to 32.85: turned over, its ring bottom (-32.85 after the turn) goes to 24.74 - 2.95
    expect(lidZ(24.74, { style: "flat", hood: 28.3 }, 0, 32.85)).toBeCloseTo(24.74 - 2.95 + 32.85);
    // a stacking lid stands on its ring at 0
    expect(lidZ(24.74, { style: "stacking" }, 0, 8.8)).toBeCloseTo(24.74 - 2.95);
    expect(lidRise(32.85)).toBeCloseTo(29.9);   // a flat 28.3 hood: 28.3 + 1.6 roof over the lip top
  });

  it("counts lids per file and filament", () => {
    const flat = { style: "flat" as const };
    const lines = lidLines([
      { lid: flat, info: { w: 2, d: 1 }, color: "#fff", filament: "PLA Basic · Jade White" },
      { lid: flat, info: { w: 2, d: 1 }, color: "#fff", filament: "PLA Basic · Jade White" },
      { lid: flat, info: { w: 2, d: 1 }, color: "#000", filament: "PLA Basic · Black" },
      { lid: { style: "flat", hood: 6.8 }, info: { w: 1, d: 1 }, color: "#fff", filament: "PLA Basic · Jade White" },
      { info: { w: 3, d: 1 }, color: "#fff", filament: "PLA Basic · Jade White" },
    ]);
    expect(lines.map((l) => [l.file, l.count, l.filament[0]])).toEqual([
      ["lids/print-lid-2x1-flat.stl", 2, "PLA Basic · Jade White"],
      ["lids/print-lid-2x1-flat.stl", 1, "PLA Basic · Black"],
      ["lids/hood/print-hood-lid-1x1-6.8mm-flat.stl", 1, "PLA Basic · Jade White"],
    ]);
  });
});
