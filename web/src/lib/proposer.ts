// Bin proposer: from the sizes of the things someone has, ranked bins that hold them, each a file of the catalog
// (server/catalog.py). A port of makerlab's gridfinity-bins/scripts/bin_proposer.py (Reza 2026-12-08, Q20913 a); the
// rules and numbers are the same, the texts are i18n keys (lib/i18n.ts) instead of English sentences.
//
//   parseThing("bar magnet 65x10x2 x12 flat lid")   a thing from one line (throws with a message key)
//   propose(thing, limit)                            ranked proposals for one thing
//   proposeMixed(things)                             one divided bin for several small things, or null
//
// A thing is a box (l x w x h mm, any order, kept as l >= w >= h), a round thing (round: l = w = diameter, h = height
// or length) or an outline (a traced polygon in mm, h its height). Sizes (from catalog.py, cell_layout.py and
// generator/scad/rib_bin.scad): grid 42, a bin 42 n - 0.5 outside, 7 mm units, the stacking lip top at 7 u + 3.74;
// things go in through the lip (its bulge 2.63 in from the outer face; bins 2+ cells wide have divider ribs 3.65 in on
// the front and back wall); the floor at 5.69 (7.29 over the divider ridges of bins 2+ wide); 1 mm play per row.
import { layout as cellLayout, cellSpec, specName, AIR, LIP as CELL_LIP } from "./cellLayout";

export const PITCH = 42.0, UNIT = 7.0, LIP = CELL_LIP;
const OUTER = 0.5;
const LIP_IN = 2.63;
const RIB_IN = 3.65;
const FLOOR = 5.69, FLOOR_RIDGE = 7.29;
const CLR = 1.0;
const HEX_MIN = 10.0;
const DIVIDER_T = 1.2;
const COMPARTMENT_X = PITCH - LIP_IN - DIVIDER_T / 2 - 0.5;
export const HEIGHTS = Array.from({ length: 16 }, (_, i) => i + 3);   // catalog.HEIGHTS: 3 to 18
export const SIZES: [number, number][] = [
  [1, 0.5], [1, 1], [1, 1.5], [1.5, 1.5], [2, 0.5], [2, 1], [2, 1.5], [2, 2], [3, 0.5], [3, 1], [3, 1.5], [3, 2], [3, 3],
  [4, 0.5], [4, 1], [4, 1.5], [4, 2], [4, 3], [4, 4], [5, 0.5], [5, 1], [5, 1.5], [5, 2], [5, 3], [5, 4], [5, 5],
  [6, 0.5], [6, 1], [6, 1.5], [6, 2], [6, 3], [6, 4], [6, 5], [6, 6],
];   // the light bin footprints (generator/presets/solid_light.json), long side first
export const CELL_SIZES = SIZES.filter(([w]) => w <= 4);
export const CELL_UNITS = [2, 3, 4, 5, 6];
const HOOD_STEP = 7.0;
export const GRAB = 10.0;
export const POCKET_FIT = 0.5, POCKET_RIB = 1.2, POCKET_EDGE = 3.0, POCKET_FLOOR = 1.2;
const MAX_LAYERS = 3, BIG = 25.0;
const TIPPY = 2.0;
const PLATE = 256.0, PLATE_GAP = 4.0;
export const SYSTEM = "groove";

export type Lie = "any" | "flat" | "stand";

export interface Thing {
  name: string;
  l: number;
  w: number;
  h: number;
  count: number;
  lie: Lie;
  lid: boolean;
  round: boolean;
  precious: boolean;
  outline?: [number, number][];
  shape?: string;   // a traced outline kept on the server (POST /api/shapes): its pockets take that shape; l, w its box
  fit?: number;   // pocket play across each size, both sides (default POCKET_FIT; a photo trace: 2 x its clearance)
}

// a text for the page: an i18n key and its values
export type Words = [string, Record<string, string | number>?];

export interface FileLine {
  file: string;
  count: number;
  new: boolean;   // not made by the server (yet): shown, not placed
}

export interface Proposal {
  kind: "bin" | "cell-bin" | "divided" | "pocket-bin";
  w: number;
  d: number;
  u: number;
  walls?: "hex" | "solid";
  perBin: number;
  bins: number;
  files: FileLine[];
  why: Words[];
  headroom: number | null;   // mm between the thing's top and the lip top (negative: it sticks out, under a hood)
  fill: number;
  hood: number | null;
  lid: boolean;              // a flat lid comes with it
  dividers: number;
  perPlate: number;
  isNew: boolean;
  score: number[];
}

export class ThingError extends Error {
  constructor(public key: string, public vars: Record<string, string | number> = {}) {
    super(key);
  }
}

export function makeThing(t: Partial<Thing> & { name: string; l: number; w: number; h: number }): Thing {
  const th: Thing = { count: 1, lie: "any", lid: false, round: false, precious: false, ...t };
  if (th.shape) th.precious = true;   // l >= w from the server; the height stays the height
  else if (th.outline?.length) {
    const xs = th.outline.map((p) => p[0]), ys = th.outline.map((p) => p[1]);
    const a = Math.max(...xs) - Math.min(...xs), b = Math.max(...ys) - Math.min(...ys);
    [th.l, th.w] = a >= b ? [a, b] : [b, a];
  } else if (th.round) th.w = th.l;
  else [th.l, th.w, th.h] = [th.l, th.w, th.h].sort((a, b) => b - a);
  if (!(Math.min(th.l, th.w, th.h) > 0) || !(th.count >= 1)) throw new ThingError("{name}: sizes and count must be positive", { name: th.name });
  return th;
}

export function area(t: Thing) {
  if (t.outline?.length) {
    const p = t.outline;
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + p.length - 1) % p.length];
      s += p[i][0] * q[1] - q[0] * p[i][1];
    }
    return Math.abs(s) / 2;
  }
  return t.round ? (Math.PI * t.l ** 2) / 4 : t.l * t.w;
}

const odd = (t: Thing) => !!t.outline?.length;

// Python's f"{v:g}"
export const fmt = (v: number) => String(Number(Number(v).toPrecision(6)));
// Python's round() to a whole number: halves to even
const roundEven = (v: number) => {
  const f = Math.floor(v), r = v - f;
  return r > 0.5 ? f + 1 : r < 0.5 ? f : f % 2 === 0 ? f : f + 1;
};
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

export const lipTop = (u: number) => UNIT * u + LIP;

// what a thing can use in a w x d bin, after the lip and the ribs
export function inner(w: number, d: number): [number, number] {
  return [PITCH * w - OUTER - 2 * LIP_IN, PITCH * d - OUTER - 2 * (w > 1 ? RIB_IN : LIP_IN)];
}

const floorZ = (w: number) => (w > 1 ? FLOOR_RIDGE : FLOOR);

// how many bins of a footprint fit on a 256 x 256 plate (Bambu P1S, X1, A1) with 4 mm gaps
export function perPlate(w: number, d: number) {
  const a = PITCH * w - OUTER, b = PITCH * d - OUTER;
  if (Math.max(a, b) > PLATE || Math.min(a, b) > PLATE) return 0;
  const n = (s: number) => Math.floor((PLATE + PLATE_GAP) / (s + PLATE_GAP));
  return n(a) * n(b);
}

// hood clearance over the lip top for a thing that sticks `stick` mm over it: whole 7 mm units
export const hoodFor = (stick: number) => Math.max(HOOD_STEP, HOOD_STEP * Math.ceil((stick + AIR) / HOOD_STEP - 1e-9));

const rows = (span: number, size: number) => (span - CLR >= size ? Math.floor((span - CLR) / size) : 0);

// most rectangles a x b in x by y, both ways round (one way per bin): [count, nx, ny]
function grid(x: number, y: number, a: number, b: number): [number, number, number] {
  let best: [number, number, number] = [0, 0, 0];
  for (const [p, q] of [[a, b], [b, a]]) {
    const nx = rows(x, p), ny = rows(y, q);
    if (nx * ny > best[0]) best = [nx * ny, nx, ny];
  }
  return best;
}

type Pose = { how: string; a: number; b: number; h: number; stack: boolean };

// each way the thing can go in: flat on its biggest face; on edge in a row (thin things); standing (long things);
// round things face down or on their side; `lie` flat or stand picks one
export function poses(t: Thing): Pose[] {
  if (t.round) {
    const up: Pose = { how: t.h <= t.l ? "lying flat" : "standing", a: t.l, b: t.l, h: t.h, stack: t.h < t.l && !t.precious };
    const side: Pose = { how: t.h <= t.l ? "on edge" : "lying on its side", a: Math.max(t.h, t.l), b: t.l, h: t.l, stack: t.h > t.l && !t.precious };
    const [low, high] = t.h <= t.l ? [up, side] : [side, up];
    return { flat: [low], stand: [high], any: [low, high] }[t.lie];
  }
  const flat: Pose = { how: "lying flat", a: t.l, b: t.w, h: t.h, stack: !t.precious };
  const edge: Pose = { how: "on edge in a row", a: t.l, b: t.h, h: t.w, stack: false };
  const stand: Pose = { how: "standing", a: t.w, b: t.h, h: t.l, stack: false };
  if (t.lie === "flat") return [flat];
  if (t.lie === "stand") return [stand];
  return [flat, ...(t.h <= t.w / 3 ? [edge] : []), ...(t.l >= 2 * t.w ? [stand] : [])];
}

const maxLayers = (t: Thing) => (t.l >= BIG ? MAX_LAYERS : 99);
export const walls = (t: Thing): "solid" | "hex" => (Math.min(t.l, t.w, t.h) < HEX_MIN ? "solid" : "hex");

export const binFile = (w: number, d: number, u: number, kind: string) => `${SYSTEM}/print-bin-${SYSTEM}_${kind}-${fmt(w)}x${fmt(d)}x${u}.stl`;
export const lidFile = (w: number, d: number, hood: number | null = null, style = "flat") =>
  hood ? `lids/hood/print-hood-lid-${fmt(w)}x${fmt(d)}-${fmt(hood)}mm-${style}.stl` : `lids/print-lid-${fmt(w)}x${fmt(d)}-${style}.stl`;

function score(bins: number, w: number, d: number, u: number, hood: number | null, fill: number, bonus = 0): number[] {
  const hu = (hood ?? 0) / UNIT;
  const tippy = UNIT * u + (hood ?? 0) > TIPPY * PITCH * Math.min(w, d) ? 1.3 : 1.0;
  return [Math.round(bins * w * d * (u + hu) * (1 + 0.1 * (bins - 1)) * tippy * (1 - bonus) * 1000) / 1000, bins, -fill, u];
}

const less = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
};

const binsWords = (count: number, per: number, bins: number): Words =>
  bins === 1 ? (per > count ? ["your {count} fit in one bin (room for {more} more)", { count, more: per - count }] : ["your {count} fit in one bin", { count }]) : ["your {count} need {bins} bins", { count, bins }];

function plain(t: Thing): Proposal[] {
  const out: Proposal[] = [];
  const kind = walls(t);
  for (const { how, a, b, h, stack } of poses(t))
    for (const [w, d] of SIZES) {
      const [x, y] = inner(w, d);
      const [n, nx, ny] = grid(x, y, a, b);
      if (!n) continue;
      const z0 = floorZ(w);
      let best: Proposal | null = null;
      for (const u of HEIGHTS) {
        const free = lipTop(u) - z0;
        if (free < h + 0.5) continue;
        const layers = stack ? Math.min(Math.floor((free - 0.5) / h), Math.ceil(t.count / n), maxLayers(t)) : 1;
        const p = plainProp(t, how, kind, w, d, u, n, nx, ny, layers, free - layers * h, null);
        if (!best || less(p.score, best.score)) best = p;
      }
      if (best) out.push(best);
      if (how === "standing" && (t.lid || h + z0 > lipTop(HEIGHTS[HEIGHTS.length - 1]))) {
        const u = Math.max(3, Math.min(HEIGHTS[HEIGHTS.length - 1], Math.floor((z0 + h - GRAB - LIP) / UNIT)));
        const stick = z0 + h - lipTop(u);
        if (stick > 0 && stick <= 2 * GRAB) out.push(plainProp(t, how, kind, w, d, u, n, nx, ny, 1, -stick, hoodFor(stick)));
      }
    }
  return out;
}

function plainProp(t: Thing, how: string, kind: "hex" | "solid", w: number, d: number, u: number, n: number, nx: number, ny: number, layers: number, room: number, hood: number | null): Proposal {
  const per = n * layers;
  const bins = Math.ceil(t.count / per);
  const files: FileLine[] = [{ file: binFile(w, d, u, kind), count: bins, new: false }];
  const [x, y] = inner(w, d);
  const vol = x * y * (lipTop(u) - floorZ(w));
  const fill = Math.min(1, ((t.count / bins) * area(t) * t.h) / vol);
  const why: Words[] = [layers > 1 ? ["holds {per} {how} ({nx} × {ny}, {layers} layers)", { per, how, nx, ny, layers }] : ["holds {per} {how} ({nx} × {ny})", { per, how, nx, ny }]];
  if (hood) {
    files.push({ file: lidFile(w, d, hood), count: bins, new: false });
    why.push(["it sticks {stick} mm over the lip to grab it; a {hood} mm hood lid covers it", { stick: Math.round(-room), hood: fmt(hood) }]);
  } else {
    why.push(["{room} mm headroom under the lid", { room: Math.round(room) }]);
    if (t.lid) files.push({ file: lidFile(w, d), count: bins, new: false });
  }
  why.push(binsWords(t.count, per, bins), ["fill {fill} %", { fill: Math.round(fill * 100) }]);
  return {
    kind: "bin", w, d, u, walls: kind, perBin: per, bins, files, why, headroom: r1(room), fill: r2(fill), hood, lid: !hood && t.lid, dividers: 0,
    perPlate: perPlate(w, d), isNew: false, score: score(bins, w, d, u, hood, fill),
  };
}

// round or block things standing in pockets: the battery bin for any cell (cellLayout), with its hood
function cells(t: Thing): Proposal[] {
  if (t.round && t.h < 5 && t.lie !== "stand") return stacks(t);
  if (t.lie === "flat" || odd(t)) return [];
  let spec: number[];
  if (t.round) {
    if (t.h < t.l && t.lie !== "stand") return [];
    spec = [t.l, t.h];
  } else {
    if (t.lie === "any" && t.l < 2 * t.w) return [];
    spec = [t.w, t.h, t.l];
  }
  try {
    cellSpec(spec);
  } catch {
    return [];
  }
  return cellProps(t, spec, 1);
}

function stacks(t: Thing): Proposal[] {
  const out: Proposal[] = [];
  const ns = [...new Set([Math.max(2, roundEven(20 / t.h)), Math.max(2, roundEven(30 / t.h))])].sort((a, b) => a - b);
  for (const n of ns) {
    const spec = [t.l, r2(n * t.h)];
    try {
      cellSpec(spec);
    } catch {
      continue;
    }
    out.push(...cellProps(t, spec, n));
  }
  return out;
}

function cellProps(t: Thing, spec: number[], stack: number): Proposal[] {
  const best = new Map<string, { sc: number[]; lay: ReturnType<typeof cellLayout>; u: number; per: number; bins: number; w: number; d: number }>();
  for (const [w, d] of CELL_SIZES) {
    if (w * d > 8) continue;
    for (const u of CELL_UNITS) {
      const lay = cellLayout(spec, w, d, u);
      if (!lay.count || lay.cell_top - lipTop(u) > 2 * GRAB) continue;
      const per = lay.count * stack;
      const bins = Math.ceil(t.count / per);
      const sc = score(bins, w, d, u, lay.hood, 0, 0.1);
      const k = `${w}x${d}`;
      if (!best.has(k) || less(sc, best.get(k)!.sc)) best.set(k, { sc, lay, u, per, bins, w, d });
    }
  }
  const out: Proposal[] = [];
  for (const { sc, lay, u, per, bins, w, d } of best.values()) {
    const name = specName(lay.cell);
    const files: FileLine[] = [
      { file: `batteries/print-cell-bin-${name}-${fmt(w)}x${fmt(d)}x${u}.stl`, count: bins, new: false },
      { file: lidFile(w, d, lay.hood), count: bins, new: false },
    ];
    const stick = lay.cell_top - lipTop(u);
    const why: Words[] = [
      stack > 1
        ? ["{n} stacks of {stack} standing in pockets (each for {cell} mm), {per} in all", { n: lay.count, stack, cell: name, per }]
        : ["{n} standing in pockets (each for {cell} mm)", { n: lay.count, cell: name }],
      ["they stick {stick} mm over the lip to grab; a {hood} mm hood lid covers them", { stick: Math.round(stick), hood: fmt(lay.hood!) }],
      binsWords(t.count, per, bins),
    ];
    const [x, y] = inner(w, d);
    const fill = Math.min(1, (Math.min(per, t.count) * area(t) * t.h) / (x * y * lay.cell_top));
    out.push({
      kind: "cell-bin", w, d, u, perBin: per, bins, files, why, headroom: r1(-stick), fill: r2(fill), hood: lay.hood, lid: false, dividers: 0,
      perPlate: perPlate(w, d), isNew: false, score: sc,
    });
  }
  return out;
}

export const pocketFit = (t: Thing) => t.fit ?? POCKET_FIT;

// the pocket bin: one fitted pocket per thing, lying flat, with finger notches: [count, nx, ny, turned]
export function pocketLayout(t: Thing, w: number, d: number): [number, number, number, boolean] {
  const x = PITCH * w - OUTER - 2 * POCKET_EDGE, y = PITCH * d - OUTER - 2 * POCKET_EDGE;
  const a = t.l + pocketFit(t), b = t.w + pocketFit(t);
  let best: [number, number, number, boolean] = [0, 0, 0, false];
  for (const [p, q, turned] of [[a, b, false], [b, a, true]] as [number, number, boolean][]) {
    const nx = Math.floor((x + POCKET_RIB) / (p + POCKET_RIB)), ny = Math.floor((y + POCKET_RIB) / (q + POCKET_RIB));
    if (nx * ny > best[0]) best = [nx * ny, nx, ny, turned];
  }
  return best;
}

// the thing as a pocket bin's file name writes it: "65x36x10", "d6x3" (round), "outline" (a traced shape)
export const pocketShape = (t: Thing) => (odd(t) ? "outline" : t.round ? `d${fmt(t.l)}` : `${fmt(t.l)}x${fmt(t.w)}`) + `x${fmt(t.h)}`;

// a fitted pocket bin (server/pocket_bin.py renders box and round pockets, and a traced outline kept on the server;
// an outline given only as points is not made)
export function pocket(t: Thing): Proposal[] {
  let best: { sc: number[]; w: number; d: number; u: number; n: number; nx: number; ny: number; bins: number; per: number } | null = null;
  for (const [w, d] of SIZES) {
    const [n, nx, ny] = pocketLayout(t, w, d);
    if (!n) continue;
    const top = POCKET_FLOOR + FLOOR + t.h + 0.5;
    const u = HEIGHTS.find((u) => UNIT * u >= top);
    if (u === undefined) continue;
    const per = Math.min(n, t.count);
    const bins = Math.ceil(t.count / n);
    const sc = score(bins, w, d, u, null, 0, t.precious || odd(t) ? 0.15 : -0.3);
    if (!best || less(sc, best.sc)) best = { sc, w, d, u, n, nx, ny, bins, per };
  }
  if (!best) return [];
  const { sc, w, d, u, n, nx, ny, bins, per } = best;
  const made = !odd(t) || !!t.shape;
  const file = t.shape ? `pockets/print-shaped-bin-${t.shape}-${fmt(w)}x${fmt(d)}x${u}.stl` : `pockets/print-pocket-bin-${pocketShape(t)}-${fmt(w)}x${fmt(d)}x${u}.stl`;
  const files: FileLine[] = [{ file, count: bins, new: !made }];
  if (t.lid) files.push({ file: lidFile(w, d), count: bins, new: false });
  const why: Words[] = [
    t.shape
      ? ["one pocket per thing in the traced shape ({nx} × {ny} = {n}), with finger notches where it is narrowest", { nx, ny, n }]
      : ["one fitted pocket per thing ({nx} × {ny} = {n}), {fit} mm bigger than the thing, with finger notches: nothing rattles or scratches", { nx, ny, n, fit: fmt(pocketFit(t)) }],
    binsWords(t.count, n, bins),
  ];
  if (!made) why.unshift(["the traced shape is not made by this app yet: download the outline"]);
  const [x, y] = inner(w, d);
  const fill = Math.min(1, (per * area(t) * t.h) / (x * y * (lipTop(u) - FLOOR)));
  return [{
    kind: "pocket-bin", w, d, u, perBin: n, bins, files, why, headroom: r1(UNIT * u - (POCKET_FLOOR + FLOOR + t.h)), fill: r2(fill), hood: null,
    lid: t.lid, dividers: 0, perPlate: perPlate(w, d), isNew: !made, score: sc,
  }];
}

// ranked proposals for one thing: the best plain bin per footprint, cell bins, the pocket bin
export function propose(t: Thing, limit = 4): Proposal[] {
  const cands = [...plain(t), ...cells(t)];
  if (t.precious || odd(t) || !cands.length) cands.push(...pocket(t));
  const first = (p: Proposal) => (t.precious && p.kind === "pocket-bin" ? 0 : 1);
  cands.sort((a, b) => first(a) - first(b) || (less(a.score, b.score) ? -1 : less(b.score, a.score) ? 1 : 0));
  const out: Proposal[] = [];
  const same = (p: Proposal, q: Proposal) => q.kind === p.kind && Math.min(q.w, q.d) === Math.min(p.w, p.d) && Math.max(q.w, q.d) === Math.max(p.w, p.d) && (q.hood === null) === (p.hood === null);
  for (const p of cands) {
    if (out.some((q) => same(p, q))) continue;
    out.push(p);
    if (out.length >= limit) break;
  }
  if ((t.precious || odd(t)) && !out.some((p) => p.kind === "pocket-bin")) out.push(...pocket(t).slice(0, 1));
  return out;
}

// how many of a thing fit in one compartment (one cell wide, d deep) of a divided bin u tall
export function compartmentFit(t: Thing, d: number, u: number) {
  const x = COMPARTMENT_X, y = inner(2, d)[1];
  const z = lipTop(u) - FLOOR_RIDGE;
  let best = 0;
  for (const { a, b, h, stack } of poses(t)) {
    if (h + 0.5 > z) continue;
    const n = grid(x, y, a, b)[0];
    const layers = stack ? Math.max(1, Math.floor((z - 0.5) / h)) : 1;
    best = Math.max(best, n * layers);
  }
  return best;
}

// one divided bin for several things: each gets whole compartments (one cell wide, between dividers at the joints)
export function proposeMixed(things: Thing[]): (Proposal & { plan: { name: string; compartments: number; room: number; count: number }[] }) | null {
  let best: { sc: number[]; w: number; d: number; u: number; caps: number[]; need: number[] } | null = null;
  const depths = [...new Set(SIZES.map(([, d]) => d))].sort((a, b) => a - b);
  for (const d of depths)
    for (const u of HEIGHTS) {
      const caps = things.map((t) => compartmentFit(t, d, u));
      if (!caps.every(Boolean)) continue;
      const need = things.map((t, i) => Math.ceil(t.count / caps[i]));
      const w = need.reduce((a, b) => a + b, 0);
      if (w < 2 || !SIZES.some(([a, b]) => a === w && b === d)) continue;
      const sc = [w * d * u, u];
      if (!best || less(sc, best.sc)) best = { sc, w, d, u, caps, need };
      break;
    }
  if (!best) return null;
  const { w, d, u, caps, need } = best;
  const plan = things.map((t, i) => ({ name: t.name, compartments: need[i], room: caps[i] * need[i], count: t.count }));
  const kind = things.some((t) => walls(t) === "solid") ? "solid" : "hex";
  const files: FileLine[] = [
    { file: binFile(w, d, u, kind), count: 1, new: false },
    { file: `dividers/print-divider-${fmt(d)}x${u}.stl`, count: w - 1, new: false },
  ];
  const lid = things.some((t) => t.lid);
  if (lid) files.push({ file: lidFile(w, d), count: 1, new: false });
  const why: Words[] = [["one bin with {n} dividers (one at every cell joint), compartments one cell wide", { n: w - 1 }]];
  for (const p of plan) why.push(["{name}: {c} compartments (room for {room}, you have {count})", { name: p.name, c: p.compartments, room: p.room, count: p.count }]);
  return {
    kind: "divided", w, d, u, walls: kind, perBin: things.reduce((s, t) => s + t.count, 0), bins: 1, files, why, headroom: null, fill: 0, hood: null,
    lid, dividers: w - 1, perPlate: perPlate(w, d), isNew: false, score: [w * d * u], plan,
  };
}

// words that may follow the size (English and German)
const WORDS: Record<string, [keyof Thing, unknown]> = {
  flat: ["lie", "flat"], flach: ["lie", "flat"], liegend: ["lie", "flat"],
  stand: ["lie", "stand"], stehend: ["lie", "stand"],
  lid: ["lid", true], deckel: ["lid", true],
  precious: ["precious", true], wertvoll: ["precious", true],
  round: ["round", true], rund: ["round", true],
};

const NUM = /^(\d+(\.\d*)?|\.\d+)$/;

function size(s: string): { round: boolean; dims: number[] } | null {
  const t = s.toLowerCase().replace(/,/g, ".").replace(/×/g, "x");
  const round = t.startsWith("d") || t.startsWith("ø");
  const parts = t.replace(/^[dø]+/, "").split("x");
  if (!parts.every((p) => NUM.test(p))) return null;
  const dims = parts.map(Number);
  return dims.length === 2 || dims.length === 3 ? { round, dims } : null;
}

// "name 65x10x2 x12 flat lid" -> a thing: sizes L x W x H (or d<diameter>x<height> for a round thing), then optional
// x<count>, flat|stand, lid, precious, round (or the German words)
export function parseThing(text: string): Thing {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const at = words.findIndex((s) => size(s));
  if (at < 0) throw new ThingError("No size in “{text}”: write e.g. “magnet 65x10x2 x12”", { text });
  const name = words.slice(0, at).join(" ") || "thing";
  const { round, dims } = size(words[at])!;
  const kw: Partial<Thing> = { count: 1, round };
  for (const raw of words.slice(at + 1)) {
    const s = raw.toLowerCase();
    if (/^[x×]\d+$/.test(s)) kw.count = Number(s.slice(1));
    else if (/^(shape|form):[0-9a-f]{12}$/.test(s)) kw.shape = s.split(":")[1];
    else if (WORDS[s]) (kw as Record<string, unknown>)[WORDS[s][0]] = WORDS[s][1];
    else throw new ThingError("Unknown word “{word}” in “{text}”", { word: raw, text });
  }
  if (kw.shape && (dims.length !== 3 || dims[1] > dims[0])) throw new ThingError("“{text}”: a traced shape keeps its size LxWxH as the trace wrote it", { text });
  if (kw.round && dims.length === 2) return makeThing({ ...kw, name, l: dims[0], w: dims[0], h: dims[1] });
  if (dims.length !== 3) throw new ThingError("“{text}”: a size is LxWxH, or d<diameter>x<height> for a round thing", { text });
  return makeThing({ ...kw, name, l: dims[0], w: dims[1], h: dims[2] });
}

// the thing's size as a line: "65 × 10 × 2 mm", "Ø6 × 3 mm"
export const thingSize = (t: Thing) => (t.round ? `Ø${fmt(t.l)} × ${fmt(t.h)} mm` : `${fmt(r1(t.l))} × ${fmt(r1(t.w))} × ${fmt(t.h)} mm`);
