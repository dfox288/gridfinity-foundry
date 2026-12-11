import { describe, expect, it, vi } from "vitest";
import { decodeOutline, encodeOutline, knownShape, rememberShape, rememberShapes, restoreShapes, shapeIds, shapesFor, type KeptShape } from "./shapes";

// the store reads the browser's settings when it is made: plain stand-ins (vitest runs in node)
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.matchMedia ??= () => ({ matches: false });
  g.navigator ??= { language: "en" };
  g.window ??= g;
});
const { loadProject, project, toProject } = await import("../store");

// an outline as the server keeps it (0.01 mm steps, centred, so negative values and whole numbers too)
const outline: [number, number][] = [[-71.25, -16], [-35.5, -5.49], [0, -5.5], [35.07, -5.49], [71.25, -16], [71.25, 16], [0.01, 5.5], [-71.25, 16]];
const rec: KeptShape = { id: "0123456789ab", name: "wrench", h: 8, outline };
const file = (id: string) => `pockets/print-shaped-bin-${id}-4x1x3.stl`;
const proj = (...files: string[]) => ({ drawers: [{ layout: { bins: files.map((f) => ({ file: f })), parts: [] } }] });

describe("traced shapes in a project", () => {
  it("the compact outline gives back the very same numbers", () => {
    const p = encodeOutline(outline);
    expect(p.every(Number.isInteger)).toBe(true);
    const back = decodeOutline(p);
    expect(back.length).toBe(outline.length);
    back.forEach(([x, y], i) => {
      expect(Object.is(x, outline[i][0] + 0)).toBe(true);   // bit-equal (the server hashes these), no -0
      expect(Object.is(y, outline[i][1] + 0)).toBe(true);
    });
    expect(JSON.stringify(p).length).toBeLessThan(JSON.stringify(outline).length);
  });

  it("names the shapes a project uses and carries the known ones", () => {
    rememberShape(rec);
    const p = proj(file("0123456789ab"), file("0123456789ab"), file("ffffffffffff"), "groove/print-bin-groove_hex-1x1x3.stl");
    expect(shapeIds(p).sort()).toEqual(["0123456789ab", "ffffffffffff"]);
    const s = shapesFor(p)!;
    expect(Object.keys(s)).toEqual(["0123456789ab"]);
    expect(s["0123456789ab"]).toMatchObject({ h: 8, n: "wrench" });
    expect(shapesFor(proj("groove/print-bin-groove_hex-1x1x3.stl"))).toBeUndefined();
  });

  it("a saved or shared project carries its shapes, and opening one remembers them", () => {
    rememberShape(rec);
    loadProject(toProject({ version: 2, active: 0, drawers: [{ id: "a", name: "A", layout: { plate: {}, bins: [{ id: "b", file: file(rec.id), x: 0, y: 0, rot: 0 }], colorMode: "height" } }] }));
    const p = project();
    expect(p.shapes?.[rec.id]?.p).toEqual(encodeOutline(outline));
    const other = { ...p.shapes![rec.id], n: "other" };
    rememberShapes({ abcdefabcdef: other, "not-an-id": other, bad0bad0bad0: { h: 1, p: [1.5, 2] } });
    expect(knownShape("abcdefabcdef")?.n).toBe("other");
    expect(knownShape("bad0bad0bad0")).toBeUndefined();
  });

  it("posts back what the server lacks, and says what it could not", async () => {
    rememberShape(rec);
    const put = vi.fn(async (id: string, o: [number, number][], h: number, name: string) => ({ id, name, h, outline: o }));
    const has = { ...rec, id: "aaaaaaaaaaaa" };
    const get = vi.fn(async (id: string) => (id === has.id ? has : null));
    const r = await restoreShapes(proj(file(rec.id), file(has.id), file("eeeeeeeeeeee")), { get, put });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(rec.id, decodeOutline(encodeOutline(outline)), 8, "wrench");
    expect(r.missing).toEqual(["eeeeeeeeeeee"]);   // an old link from another installation: nothing to send
    expect(knownShape(has.id)?.h).toBe(8);          // the server's record is remembered, so the next share carries it
    const refused = await restoreShapes(proj(file(rec.id)), { get, put: async () => Promise.reject(new Error("sign in")) });
    expect(refused).toEqual({ missing: [rec.id], error: "sign in" });
  });
});
