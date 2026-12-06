// Lids on placed bins: the friction lid (flat or stacking) or a hood lid (the same seat with a hood of any height over
// the lip, for what sticks out: battery and coin cells). A bin's lid is drawn seated on it and printed with it; the files
// come from the catalog (server/catalog.py), rendered on demand, in print orientation (flat: top down; stacking and
// stacking hoods: on the ring).
import type { BinFile } from "../api";

export interface Lid {
  style: "flat" | "stacking";   // flat top, or a Gridfinity grid on top (a bin stands on it)
  hood?: number;                // a hood lid: clearance over the bin's lip top, mm
}

export const HOOD_MIN = 2;      // server/catalog.py HOOD_MIN, HOOD_MAX
export const HOOD_MAX = 120;
export const HOOD_U = 7;        // a Gridfinity height unit, mm
export const LID_BOTTOM = -2.95;   // the lid's ring bottom under the lip top (click_lid.scad BOTTOM, universal)

type Size = Pick<BinFile, "w" | "d">;

// a hood clearance as the server names it: HOOD_MIN to HOOD_MAX, 0.1 mm steps
export const hoodMm = (v: number) => Math.round(Math.min(HOOD_MAX, Math.max(HOOD_MIN, v)) * 10) / 10;

// the catalog file of a lid for a bin of this footprint
export function lidFile(info: Size, lid: Lid) {
  return lid.hood
    ? `lids/hood/print-hood-lid-${info.w}x${info.d}-${hoodMm(lid.hood)}mm-${lid.style}.stl`
    : `lids/print-lid-${info.w}x${info.d}-${lid.style}.stl`;
}

// a flat lid or hood lies top down in its file: turned over to sit on the bin
export const lidFlipped = (lid: Lid) => lid.style === "flat";

// where the lid mesh goes over the bin's bottom (z of its origin), with the bin's top (its lip top) at binTop and the
// lid file's own z range [min, max]; a flipped lid is turned about x first
export function lidZ(binTop: number, lid: Lid, min: number, max: number) {
  return binTop + LID_BOTTOM - (lidFlipped(lid) ? -max : min);
}

// how far a lid reaches over the bin's top, from the height of its file
export const lidRise = (fileHeight: number) => fileHeight + LID_BOTTOM;

// Bins on a lid. A stacking lid (and a stacking hood) has a baseplate grid on top: a bin stands in it as on the plate,
// its bottom SEAT under the grid's top. A flat lid or flat hood carries nothing (a bin would slide off).
export const SEAT = 4.4;          // a bin's bottom under the top of the grid it stands in (the baseplate, a lid's grid)
export const LIP = 3.75;          // a light bin's lip top over its 7 mm × h (a 6U bin is 45.75 mm)
const PLATE_STACK = 1.2, PLATE_FLAT = 1.6, GRID = 4.65;   // click_lid.scad PLATE (stacking, flat), GRID; HOOD_ROOF = 1.6

// the lid's top over the bin's lip top: the plate (and the grid), over the hood's clearance for a hood
export const lidTop = (lid: Lid) => (lid.hood ? hoodMm(lid.hood) : 0) + (lid.style === "stacking" ? PLATE_STACK + GRID : PLATE_FLAT);

// how much higher than on the bare bin (7 mm × h over its bottom) whatever is above a bin with this lid stands
export const lidRest = (lid?: Lid) => (lid ? LIP + lidTop(lid) - SEAT : 0);

// the same for a bin standing on it: 0 without a lid, the lid's rise for a stacking one, null for a flat one (no stacking)
export const lidStack = (lid?: Lid): number | null => (!lid ? 0 : lid.style === "stacking" ? lidRest(lid) : null);

// the print list's lines for the lids on bins: one per file and filament (a lid is printed in its bin's filament)
export interface LidLine {
  file: string;
  lid: Lid;
  w: number;
  d: number;
  count: number;
  filament: [string, string];   // [name, hex]
}

export function lidLines(bins: { lid?: Lid; info?: Size; color: string; filament: string }[]): LidLine[] {
  const m = new Map<string, LidLine>();
  for (const b of bins) {
    if (!b.lid || !b.info) continue;
    const file = lidFile(b.info, b.lid);
    const k = `${file}|${b.filament}`;
    const e = m.get(k);
    if (e) e.count++;
    else m.set(k, { file, lid: b.lid, w: b.info.w, d: b.info.d, count: 1, filament: [b.filament, b.color] });
  }
  return [...m.values()];
}
