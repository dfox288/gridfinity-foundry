// Traced outlines of shaped pocket bins (server/pocket_bin.py) travel with the project. The bin's file names only the
// shape's id (pockets/print-shaped-bin-<id>-...), and the server keeps the outline under that id; a project, a saved
// preset, the draft and a share link also carry each outline they use, compact, so any installation (or one that lost
// it) can make the bin again: restoreShapes() posts it back with its id, and the server takes it only if the id is the
// hash of that outline and height.
//
// Compact form: { h, n, p }: the height (mm), the name, and the outline as the server kept it (0.01 mm steps) written
// as whole hundredths, the first point as it is and every other one as the step from the one before.
export interface ShapeData {
  h: number;
  n?: string;
  p: number[];
}

export interface KeptShape {
  id: string;
  name: string;
  h: number;
  outline: [number, number][];
}

const SHAPED_ID = /pockets\/print-shaped-bin-([0-9a-f]{12})-/;

export function encodeOutline(outline: [number, number][]): number[] {
  const out: number[] = [];
  let px = 0, py = 0;
  for (const [x, y] of outline) {
    const ix = Math.round(x * 100), iy = Math.round(y * 100);
    out.push(ix - px, iy - py);
    px = ix;
    py = iy;
  }
  return out;
}

// k / 100 is the same double as Python's round(v, 2) for the same hundredths: the server's hash sees the same numbers
export function decodeOutline(p: number[]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < p.length; i += 2) {
    x += p[i];
    y += p[i + 1];
    out.push([x / 100, y / 100]);
  }
  return out;
}

// the shapes this page knows: from the trace (the server's answer) and from every project it opened
const known = new Map<string, ShapeData>();

export function rememberShape(rec: KeptShape) {
  known.set(rec.id, { h: rec.h, ...(rec.name ? { n: rec.name } : {}), p: encodeOutline(rec.outline) });
}

function isShapeData(v: unknown): v is ShapeData {
  const d = v as ShapeData;
  return !!d && typeof d.h === "number" && Array.isArray(d.p) && d.p.length >= 6 && d.p.length % 2 === 0 && d.p.every(Number.isInteger);
}

// the shapes a project carries, remembered (what is not well formed is left out)
export function rememberShapes(shapes: unknown) {
  if (!shapes || typeof shapes !== "object") return;
  for (const [id, d] of Object.entries(shapes as Record<string, unknown>))
    if (/^[0-9a-f]{12}$/.test(id) && isShapeData(d)) known.set(id, { h: d.h, ...(typeof d.n === "string" && d.n ? { n: d.n } : {}), p: d.p });
}

export function knownShape(id: string) {
  return known.get(id);
}

interface HasFiles {
  drawers: { layout: { bins: { file: string }[]; parts?: { file: string }[] } }[];
}

// the shape ids a project's bins and parts use
export function shapeIds(p: HasFiles): string[] {
  const ids = new Set<string>();
  for (const d of p.drawers)
    for (const b of [...d.layout.bins, ...(d.layout.parts ?? [])]) {
      const m = SHAPED_ID.exec(b.file);
      if (m) ids.add(m[1]);
    }
  return [...ids];
}

// what goes into a saved project or a share link: the shapes it uses that this page knows
export function shapesFor(p: HasFiles): Record<string, ShapeData> | undefined {
  const out: Record<string, ShapeData> = {};
  for (const id of shapeIds(p)) {
    const d = known.get(id);
    if (d) out[id] = d;
  }
  return Object.keys(out).length ? out : undefined;
}

export interface ShapeServer {
  get: (id: string) => Promise<KeptShape | null>;   // null: the server does not know it (404)
  put: (id: string, outline: [number, number][], h: number, name: string) => Promise<KeptShape>;
}

// makes sure the server knows every shape a project uses: asks for each, and posts back the ones it does not know from
// what the project carried. Returns the ids it could not bring back (not carried: an older link from another
// installation; or refused, e.g. sign-in is on and nobody is signed in) and the first error.
export async function restoreShapes(p: HasFiles, server: ShapeServer): Promise<{ missing: string[]; error?: string }> {
  const missing: string[] = [];
  let error: string | undefined;
  await Promise.all(
    shapeIds(p).map(async (id) => {
      try {
        const rec = await server.get(id);
        if (rec) {
          if (!known.has(id)) rememberShape(rec);
          return;
        }
        const d = known.get(id);
        if (!d) return void missing.push(id);
        rememberShape(await server.put(id, decodeOutline(d.p), d.h, d.n ?? ""));
      } catch (e) {
        missing.push(id);
        error ??= (e as Error).message;
      }
    }),
  );
  return { missing, error };
}
