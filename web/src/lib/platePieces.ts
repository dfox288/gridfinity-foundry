// How many pieces each drawer's baseplate prints as, for the print time (one plate per piece). The pieces of a plate
// rendered on this page are known exactly (usePlate notes them by its parameters); for a drawer whose plate was not
// rendered yet, a rough count from the plate and bed sizes (GridFlock splits at whole cells; it staggers the rows, so
// the real count can be a few more or less).
import type { ParamValue } from "../api";

const PITCH = 42;

const rendered = new Map<string, number>();

export const plateKey = (over: Record<string, ParamValue>) => JSON.stringify(over);

export function notePieces(over: Record<string, ParamValue>, pieces: number) {
  if (pieces > 0) rendered.set(plateKey(over), pieces);
}

// pieces along one side: whole cells per piece as the bed allows
function along(plate: number, bed: number, margin: number) {
  const perPiece = Math.max(1, Math.floor((bed - margin) / PITCH + 1e-9));
  return Math.max(1, Math.ceil(plate / PITCH / perPiece - 1e-9));
}

// margin: the bed's edge GridFlock keeps clear for the connectors (gridflock.scad connector_margin; 3.5 by default)
export function estimatePieces(plate: number[] | undefined, bed: number[] | undefined, margin = 3.5) {
  if (!plate || !bed || !(plate[0] > 0 && plate[1] > 0 && bed[0] > 0 && bed[1] > 0)) return 1;
  return along(plate[0], bed[0], margin) * along(plate[1], bed[1], margin);
}

function margin(get: (name: string) => ParamValue | undefined) {
  const dim = (get("edge_puzzle_dim") as number[] | undefined) ?? [10, 2.5];
  const dimC = (get("edge_puzzle_dim_c") as number[] | undefined) ?? [3, 1.2];
  return Math.max((get("connector_intersection_puzzle") ?? true) ? 3.5 : 0, get("connector_edge_puzzle") ? dimC[1] + dim[1] : 0);
}

// the pieces of one drawer's plate: over = its GridFlock overrides, get = an override or else the schema's default
export function platePieces(over: Record<string, ParamValue>, get: (name: string) => ParamValue | undefined) {
  return rendered.get(plateKey(over)) ?? estimatePieces(get("plate_size") as number[] | undefined, get("bed_size") as number[] | undefined, margin(get));
}
