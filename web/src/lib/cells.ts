// Battery bins for any cell (server/cell_layout.py, rendered on demand by server/catalog.py): the cell is round
// (diameter × length) or a block (width × depth × height, e.g. a 9 V battery). The server picks the layout (most cells,
// walls of 1.2 mm or more, pockets down in the feet where they fit) and the hood its cells need; the file name carries
// the cell, the footprint and the height, so a saved layout finds its bin again.
import type { BinFile } from "../api";
import type { Lid } from "./lids";

export interface CellLayout {
  cell: number[];        // [diameter, length] or [width, depth, height]
  round: boolean;
  w: number;
  d: number;
  u: number;             // height units (7 mm)
  count: number;         // 0: no cell fits this footprint
  method: string;        // "grid", "staggered", "feet", "greedy"
  pockets: number[][];   // [x, y, floor] (+ turn for blocks), mm from the bin's centre
  cell_top: number;      // the highest cell top over the bin's bottom, mm
  hood: number | null;   // the hood clearance over the lip top, mm
  rib: number | null;    // the thinnest wall between two pockets, mm
  file: string | null;   // the catalog file (null when no cell fits)
}

export interface CellsCatalog {
  presets: Record<string, number[]>;
  limits: { diameter: [number, number]; length: [number, number]; side: [number, number] };
  sizes: [number, number][];
  heights: number[];
  fit: number;
}

export const CELL_FILE = /^batteries\/print-cell-bin-([\d.]+x[\d.]+(?:x[\d.]+)?)-([\d.]+)x([\d.]+)x(\d+)\.stl$/;

const g = (v: number) => String(Number(v.toFixed(2)));

// "Ø18.6 × 65.2" for a round cell, "26.5 × 17.5 × 48.5" for a block
export const cellLabel = (dims: number[]) => (dims.length === 2 ? `Ø${g(dims[0])} × ${g(dims[1])}` : dims.map(g).join(" × "));

// the cell as the server and the file names write it: "18.6x65.2", "26.5x17.5x48.5"
export const cellSpec = (dims: number[]) => dims.map(g).join("x");

// the preset a cell is, if any
export function presetOf(dims: number[], presets: Record<string, number[]>) {
  return Object.entries(presets).find(([, v]) => v.length === dims.length && v.every((x, i) => Math.abs(x - dims[i]) < 1e-6))?.[0];
}

// the bin height and the hood's top: lip top 7 mm × u + 3.74, the hood's clearance, its 1.6 mm roof
export const binAndHood = (u: number, hood: number) => Math.round((7 * u + 3.74 + hood + 1.6) * 10) / 10;

// a library entry for a battery bin file: from the server's layout (name with the count, the hood it comes with), or
// from the file name alone (a saved layout: the placed bin carries its own lid)
export function cellBinEntry(file: string, lay?: CellLayout, preset?: string): BinFile | null {
  const m = CELL_FILE.exec(file);
  if (!m) return null;
  const dims = m[1].split("x").map(Number);
  const what = preset ?? cellLabel(dims);
  const lid: Lid | undefined = lay?.hood ? { style: "flat", hood: lay.hood } : undefined;
  return {
    file, type: "bin", system: "batteries", kind: "custom", w: Number(m[2]), d: Number(m[3]), h: Number(m[4]),
    name: lay ? `${what} × ${lay.count}` : what, ...(lid ? { lid } : {}), bytes: 0,
  };
}
