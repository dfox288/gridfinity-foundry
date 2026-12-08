// Pocket bins (server/pocket_bin.py, rendered on demand by server/catalog.py): one fitted pocket per thing, with finger
// notches, in a solid bin with the stacking lip. The file name carries the thing's size, the footprint and the height,
// so a saved layout finds its bin again; the bin proposer (lib/proposer.ts) names them.
import type { BinFile } from "../api";

export const POCKET_FILE = /^pockets\/print-pocket-bin-(d?)([\d.]+)x([\d.]+)(?:x([\d.]+))?-([\d.]+)x([\d.]+)x(\d+)\.stl$/;

// a library entry for a pocket bin file ("65 × 36 × 10 mm", "Ø6 × 3 mm"), or null for another file
export function pocketBinEntry(file: string): BinFile | null {
  const m = POCKET_FILE.exec(file);
  if (!m) return null;
  const round = m[1] === "d";
  if (round === (m[4] !== undefined)) return null;   // d<D>x<H> or <L>x<W>x<H>
  const name = round ? `Ø${m[2]} × ${m[3]} mm` : `${m[2]} × ${m[3]} × ${m[4]} mm`;
  return { file, type: "bin", system: "pockets", kind: "fitted", w: Number(m[5]), d: Number(m[6]), h: Number(m[7]), name, bytes: 0 };
}
