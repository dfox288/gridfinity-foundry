import { describe, expect, it } from "vitest";
import { cost, density, fmtGrams, fmtMoney, fmtTime, grams, metres, printMinutes } from "./filament";

describe("filament estimate", () => {
  it("weighs by material", () => {
    expect(density("PLA Basic · Cyan")).toBe(1.24);
    expect(density("PETG HF · Black")).toBe(1.27);
    expect(grams(10000, "PLA Basic")).toBeCloseTo(12.4);
  });
  it("turns volume into 1.75 mm filament length", () => {
    expect(metres(2405.28)).toBeCloseTo(1, 2);
  });
  it("formats grams and kilograms", () => {
    expect(fmtGrams(412.6)).toBe("413 g");
    expect(fmtGrams(1530)).toBe("1.53 kg");
  });
  it("print time from the solid volume, a few minutes per plate", () => {
    // the 2x2x3 battery bin: 61 g in the slicer, 98 min; about 72 g solid (58 cm³)
    expect(printMinutes(58_000, 1)).toBeGreaterThan(85);
    expect(printMinutes(58_000, 1)).toBeLessThan(110);
    expect(printMinutes(0, 3)).toBe(18);
    expect([fmtTime(42.4), fmtTime(60), fmtTime(135), fmtTime(60 * 30)]).toEqual(["42 min", "1 h", "2 h 15 min", "30 h"]);
  });
  it("money from grams and the price per kg", () => {
    expect(cost(500, 20)).toBe(10);
    expect(fmtMoney(7.5, "en")).toBe("€7.50");
    expect(fmtMoney(7.5, "de").replace(/\s/g, " ")).toBe("7,50 €");
  });
});
