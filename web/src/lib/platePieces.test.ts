import { describe, expect, it } from "vitest";
import type { ParamValue } from "../api";
import { estimatePieces, notePieces, platePieces } from "./platePieces";

describe("baseplate pieces per drawer", () => {
  it("a rough count from the plate and bed sizes", () => {
    expect(estimatePieces([216, 342], [256, 256])).toBe(2);    // 5 x 8 cells, 6 cells a piece on a 256 bed: 1 x 2
    expect(estimatePieces([500, 400], [256, 256])).toBe(4);    // 11.9 x 9.5 cells: 2 x 2
    expect(estimatePieces([500, 400], [180, 180])).toBe(9);    // 4 cells a piece: 3 x 3
    expect(estimatePieces([100, 100], [256, 256])).toBe(1);
    expect(estimatePieces(undefined, [256, 256])).toBe(1);
  });

  it("each drawer by its own plate; a rendered plate's count wins", () => {
    const schema: Record<string, ParamValue> = { bed_size: [256, 256], plate_size: [371, 254] };
    const get = (over: Record<string, ParamValue>) => (n: string) => (n in over ? over[n] : schema[n]);
    const small = { plate_size: [216, 216] }, big = { plate_size: [800, 500] };
    expect(platePieces(small, get(small))).toBe(1);
    expect(platePieces(big, get(big))).toBe(8);    // 19 x 11.9 cells, 6 a piece: 4 x 2
    notePieces(big, 7);
    expect(platePieces(big, get(big))).toBe(7);
    expect(platePieces(small, get(small))).toBe(1);
    const edge = { plate_size: [252, 252], connector_edge_puzzle: true, edge_puzzle_dim: [10, 4], edge_puzzle_dim_c: [3, 2] };
    expect(platePieces(edge, get(edge))).toBe(4);   // a 6 mm margin: 5 cells a piece on a 256 bed
  });
});
