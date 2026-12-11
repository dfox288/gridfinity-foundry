// The bin proposer: the tests of makerlab's gridfinity-bins/scripts/test_bin_proposer.py (the Homebox ones stay
// there: Homebox is local only), plus a check against the Python's answers (proposer.fixtures.json).
import { describe, expect, it } from "vitest";
import fixtures from "./proposer.fixtures.json";
import { CELL_SIZES, CELL_UNITS, GRAB, HEIGHTS, SIZES, hoodFor, inner, lipTop, makeThing, parseThing, perPlate, propose, proposeMixed, type Proposal } from "./proposer";

// the catalog's names (server/catalog.py)
const CATALOG = [
  /^(?<system>[a-z]+)\/print-bin-\k<system>_(?<kind>hex|solid)-(?<w>[\d.]+)x(?<d>[\d.]+)x(?<h>\d+)\.stl$/,
  /^dividers\/print-divider-(?<d>[\d.]+)x(?<h>\d+)\.stl$/,
  /^lids\/print-lid-(?<w>[\d.]+)x(?<d>[\d.]+)-(?<style>flat|stacking)\.stl$/,
  /^lids\/hood\/print-hood-lid-(?<w>[\d.]+)x(?<d>[\d.]+)-(?<h>\d+(?:\.\d)?)mm-(?<style>flat|stacking)\.stl$/,
  /^batteries\/print-cell-bin-(?<cell>[\d.]+x[\d.]+(?:x[\d.]+)?)-(?<w>[\d.]+)x(?<d>[\d.]+)x(?<h>\d+)\.stl$/,
  /^pockets\/print-pocket-bin-(?<shape>d?[\d.]+x[\d.]+(?:x[\d.]+)?)-(?<w>[\d.]+)x(?<d>[\d.]+)x(?<h>\d+)\.stl$/,
  /^pockets\/print-shaped-bin-(?<id>[0-9a-f]{12})-(?<w>[\d.]+)x(?<d>[\d.]+)x(?<h>\d+)\.stl$/,
];

function inCatalog(f: string) {
  const m = CATALOG.map((r) => r.exec(f)).find(Boolean);
  if (!m) return false;
  const g = m.groups!;
  const has = (list: [number, number][], w: number, d: number) => list.some(([a, b]) => a === w && b === d);
  if (g.w && !has(SIZES, +g.w, +g.d)) return false;
  if (f.startsWith("batteries/")) return CELL_UNITS.includes(+g.h) && has(CELL_SIZES, +g.w, +g.d);
  if (g.h && !f.startsWith("lids/")) return HEIGHTS.includes(+g.h);
  return true;
}

const allFiles = (ps: Proposal[]) => ps.flatMap((p) => p.files);
const words = (p: Proposal) => p.why.map(([k]) => k).join(" | ");

describe("bin proposer", () => {
  it("inner sizes, plates", () => {
    expect(inner(1, 1)).toEqual([42 - 0.5 - 2 * 2.63, 42 - 0.5 - 2 * 2.63]);
    expect(inner(2, 1)[1]).toBeCloseTo(34.2, 2);
    expect(lipTop(3)).toBeCloseTo(24.74, 2);
    expect([perPlate(1, 1), perPlate(6, 6), perPlate(5, 5)]).toEqual([25, 1, 1]);
  });

  it("hoods in whole units", () => {
    expect([hoodFor(0.1), hoodFor(5.5), hoodFor(5.6)]).toEqual([7, 7, 14]);
  });

  it("parses a thing", () => {
    let t = parseThing("bar magnet 65x10x2 x12");
    expect([t.name, t.l, t.w, t.h, t.count, t.round]).toEqual(["bar magnet", 65, 10, 2, 12, false]);
    t = parseThing("disc d6x3 x100");
    expect([t.round, t.l, t.w, t.h, t.count]).toEqual([true, 6, 6, 3, 100]);
    t = parseThing("module 12x40x20 stand lid precious");
    expect([t.l, t.w, t.h, t.lie, t.lid, t.precious]).toEqual([40, 20, 12, "stand", true, true]);
    t = parseThing("Akku 65,5×18×18 x4 stehend deckel");
    expect([t.l, t.count, t.lie, t.lid]).toEqual([65.5, 4, "stand", true]);
    for (const bad of ["nothing here", "thing 10x10", "thing 10x10x10 wobbly"]) expect(() => parseThing(bad)).toThrow();
  });

  it("every file is in the catalog or marked new", () => {
    for (const s of ["bar 65x10x2 x12", "disc d6x3 x100", "nut 15x13x6.3 x60", "bottle d40x100 lid", "rod d8x60 x10", "pen 140x10x10 x8 stand lid", "lipo 65x36x10 x2 precious", "board 43x21x16 x4 lid"]) {
      const ps = propose(parseThing(s), 5);
      expect(ps.length, s).toBeGreaterThan(0);
      for (const f of allFiles(ps)) expect(f.new || inCatalog(f.file), `${s}: ${f.file}`).toBe(true);
    }
  });

  it("holds them all", () => {
    const best = propose(parseThing("bar magnet 65x10x2 x12"))[0];
    expect([best.bins, best.kind]).toEqual([1, "bin"]);
    expect(best.perBin).toBeGreaterThanOrEqual(12);
    expect(best.files[0].file.startsWith("groove/print-bin-groove_solid-")).toBe(true);   // thin: no hex holes
  });

  it("the thing fits the bin", () => {
    const t = parseThing("module 43x21x16 x4");
    for (const p of propose(t, 6)) {
      if (p.kind !== "bin" || p.hood) continue;
      const [x, y] = inner(p.w, p.d);
      expect(Math.min(x, y) >= t.h + 1 || Math.min(x, y) >= t.w + 1).toBe(true);
      expect(p.headroom!).toBeGreaterThanOrEqual(0.5);
    }
  });

  it("a hood for standing things with a lid", () => {
    const hoods = propose(parseThing("pen 140x10x10 x8 stand lid")).filter((p) => p.hood);
    expect(hoods.length).toBeGreaterThan(0);
    for (const p of hoods) {
      expect(p.hood! % 7).toBe(0);
      expect(-p.headroom!).toBeGreaterThan(0);
      expect(-p.headroom!).toBeLessThanOrEqual(2 * GRAB);
    }
    expect(allFiles(hoods).some((f) => f.file.includes("hood-lid"))).toBe(true);
  });

  it("precious things get the pocket bin first, made by the server", () => {
    const ps = propose(parseThing("lipo 65x36x10 x2 precious"));
    expect(ps[0].kind).toBe("pocket-bin");
    expect(ps[0].perBin).toBeGreaterThanOrEqual(2);
    expect(ps[0].files[0]).toMatchObject({ file: "pockets/print-pocket-bin-65x36x10-2x2x3.stl", new: false });
  });

  it("an outline is a thing (its pocket bin is not made yet)", () => {
    const t = makeThing({ name: "bracket", l: 0, w: 0, h: 8, count: 3, outline: [[0, 0], [60, 0], [60, 10], [10, 10], [10, 40], [0, 40]] });
    expect([t.l, t.w]).toEqual([60, 40]);
    const p = propose(t).find((x) => x.kind === "pocket-bin")!;
    expect(p.files[0].file).toContain("outline");
    expect(p.isNew).toBe(true);
  });

  it("stacks of discs in cell bins", () => {
    const cells = propose(parseThing("magnet d8x3 x100"), 6).filter((p) => p.kind === "cell-bin");
    expect(cells.length).toBeGreaterThan(0);
    expect(words(cells[0])).toContain("stacks of");
    expect(cells[0].perBin).toBeGreaterThanOrEqual(100);
  });

  it("too big", () => {
    expect(propose(parseThing("sheet 300x300x3"))).toEqual([]);
  });

  it("a divided bin for several things", () => {
    const p = proposeMixed(["nut 15x13x6.3 x60", "disc d6x3 x100", "module 34x17x14 x4"].map(parseThing))!;
    expect(p.kind).toBe("divided");
    const div = p.files.find((f) => f.file.startsWith("dividers/"))!;
    expect(div.count).toBe(p.w - 1);
    expect(div.count).toBeGreaterThanOrEqual(2);
    expect(p.files.every((f) => inCatalog(f.file))).toBe(true);
  });

  // the same answers as the Python it was ported from
  for (const c of fixtures.cases) {
    it(`as the Python: ${c.text}`, () => {
      const ps = propose(parseThing(c.text), 5);
      expect(ps.map((p) => [p.kind, p.w, p.d, p.u, p.perBin, p.bins, p.hood, p.headroom, p.fill, p.perPlate, p.files.map((f) => [f.file, f.count])])).toEqual(
        c.proposals.map((p) => [p.kind, p.w, p.d, p.u, p.per_bin, p.bins, p.hood, p.headroom, p.fill, p.per_plate, p.files]),
      );
    });
  }
  it("as the Python: the divided bin", () => {
    const p = proposeMixed(fixtures.mixed.things.map(parseThing))!;
    expect([p.w, p.d, p.u, p.files.map((f) => [f.file, f.count])]).toEqual([fixtures.mixed.w, fixtures.mixed.d, fixtures.mixed.u, fixtures.mixed.files]);
  });

  it("a traced shape kept on the server: a shaped pocket bin, its size as written", () => {
    // the line the photo trace writes for a wrench (server/test_shaped_bin.py: 142 x 32 box, l and w less the 0.5 play)
    const t = parseThing("wrench 141.6x31.6x8.0 x2 shape:0123456789ab");
    expect([t.l, t.w, t.h, t.count, t.shape, t.precious]).toEqual([141.6, 31.6, 8, 2, "0123456789ab", true]);
    const ps = propose(t, 3);
    const p = ps[0];
    expect(p.kind).toBe("pocket-bin");
    expect(p.isNew).toBe(false);
    // two in one 4x2 (161.5 x 77.5 inside, 142.1 + 1.2 + 32.1 ... both side by side), 3 units for 8 mm + floors
    expect(p.files[0].file).toBe("pockets/print-shaped-bin-0123456789ab-4x2x3.stl");
    expect(inCatalog(p.files[0].file)).toBe(true);
    expect(words(p)).toContain("traced shape");
    // the size stays as the trace wrote it (a thin thing is not turned on edge by sorting)
    expect(parseThing("comb 120x20x25 shape:0123456789ab").h).toBe(25);
    expect(() => parseThing("comb 20x120x5 shape:0123456789ab")).toThrow();
    expect(() => parseThing("comb 20x5 shape:0123456789ab")).toThrow();
    expect(() => parseThing("comb 120x20x5 shape:0123")).toThrow();
  });
});
