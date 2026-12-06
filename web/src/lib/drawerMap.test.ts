import { describe, expect, it } from "vitest";
import { drawerMapHtml } from "./drawerMap";

describe("drawer map", () => {
  const map = (lid?: { text: string; stacking: boolean }) =>
    drawerMapHtml("t", [{ name: "D", cellsX: 3, cellsY: 2, sizeMm: [126, 84], bins: [{ x: 0, y: 0, w: 2, d: 1, color: "#3b82f6", text: "AA", size: "2×1×3", ...(lid ? { lid } : {}) }] }], { front: "front", bins: "bins", empty: "-", cards: "Cards" });
  it("marks a bin's lid, a hood with its height, a stacking one with a grid", () => {
    expect(map()).not.toContain("lid-mark");
    const flat = map({ text: "Lid", stacking: false });
    expect(flat).toContain('class="lid-mark"');
    expect(flat).toContain(">Lid</text>");
    const hood = map({ text: "Hood 28.3 mm", stacking: true });
    expect(hood).toContain(">Hood 28.3 mm</text>");
    expect(hood.split('fill="none" stroke="#fff"').length - 1).toBe(4);   // the 2×2 grid
  });
});
