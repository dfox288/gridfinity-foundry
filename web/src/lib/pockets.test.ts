import { describe, expect, it } from "vitest";
import { pocketBinEntry } from "./pockets";

describe("pocket bins", () => {
  it("entries from file names", () => {
    expect(pocketBinEntry("pockets/print-pocket-bin-65x36x10-2x2x3.stl")).toEqual({
      file: "pockets/print-pocket-bin-65x36x10-2x2x3.stl", type: "bin", system: "pockets", kind: "fitted", w: 2, d: 2, h: 3, name: "65 × 36 × 10 mm", bytes: 0,
    });
    expect(pocketBinEntry("pockets/print-pocket-bin-d6x3-1x1x3.stl")).toMatchObject({ w: 1, d: 1, h: 3, name: "Ø6 × 3 mm" });
    expect(pocketBinEntry("pockets/print-pocket-bin-outlinex8-2x1x3.stl")).toBeNull();
    expect(pocketBinEntry("pockets/print-pocket-bin-d6x3x3-1x1x3.stl")).toBeNull();
    expect(pocketBinEntry("pockets/print-pocket-bin-65x36-2x2x3.stl")).toBeNull();
  });

  it("shaped pocket bins (a traced outline kept on the server)", () => {
    expect(pocketBinEntry("pockets/print-shaped-bin-0123456789ab-4x2x3.stl")).toMatchObject({ system: "pockets", kind: "shaped", w: 4, d: 2, h: 3 });
    expect(pocketBinEntry("pockets/print-shaped-bin-0123456789-4x2x3.stl")).toBeNull();
  });
});
