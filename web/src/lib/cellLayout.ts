// Cell bin layouts in the browser: a line-by-line port of server/cell_layout.py (where the pockets go for cells
// standing upright in a solid bin, and the hood over them), so the bin proposer (lib/proposer.ts) can try every
// footprint and height without asking the server. The server stays the source of truth: it renders the bin from the
// file name with its own layout; cellLayout.test.ts checks both give the same answers (fixtures from the Python).
// Rules and packers: see the docstring of server/cell_layout.py.

export const PITCH = 42.0;
export const FIT = 0.3;
export const RIB = 1.2;
const EDGE = 4.0;
const FOOT_HALF = 18.6;
const HALF_FOOT_HALF = 8.1;
const FOOT_WALL = 1.7;
const FLOOR_FOOT = 1.0, FLOOR_GAP = 6.0;
const GRAB = 10.0;
export const LIP = 3.74;
export const AIR = 1.5;
const HOOD_MIN = 2.0;
const TOL = 0.002;
export const UNITS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const LIMITS = { diameter: [4.0, 60.0], length: [5.0, 120.0], side: [1.0, 80.0] } as const;

// Python's round(v, n) for the values met here (ties are rare and not exact in binary anyway)
export const pyRound = (v: number, n = 0) => {
  const f = 10 ** n;
  return Math.round(v * f) / f + 0;
};

export const lipTop = (u: number) => 7 * u + LIP;

// hood clearance over the lip top for cells whose tops reach cellTop: whole 7 mm units, at least HOOD_MIN
export const hoodFor = (cellTop: number, u = 3) => Math.max(HOOD_MIN, 7 * Math.ceil((cellTop - lipTop(u) + AIR) / 7 - 1e-6));

// Python's f"{v:g}" for sizes in mm (at most 6 significant digits)
export const fmt = (v: number) => String(Number(Number(v).toPrecision(6)));

// a cell as numbers: [diameter, length] (round) or [width, depth, height] (block); throws for what cannot be made
export function cellSpec(dims: number[]): number[] {
  if (dims.length === 2) {
    const [lo, hi] = LIMITS.diameter;
    if (!(lo <= dims[0] && dims[0] <= hi)) throw new Error(`diameter ${fmt(dims[0])} out of ${fmt(lo)}..${fmt(hi)} mm`);
  } else if (dims.length === 3) {
    const [lo, hi] = LIMITS.side;
    if (!(lo <= dims[0] && dims[0] <= hi && lo <= dims[1] && dims[1] <= hi)) throw new Error(`block sides out of ${fmt(lo)}..${fmt(hi)} mm`);
  } else throw new Error("a cell is <diameter>x<length> or <width>x<depth>x<height>");
  const [lo, hi] = LIMITS.length;
  const L = dims[dims.length - 1];
  if (!(lo <= L && L <= hi)) throw new Error(`length ${fmt(L)} out of ${fmt(lo)}..${fmt(hi)} mm`);
  return dims.map((v) => pyRound(v, 2));
}

export const specName = (dims: number[]) => dims.map(fmt).join("x");

// (centre, half width) of the feet along an axis of n cells (whole and a half at the end), bin centred at 0
function feet(n: number): [number, number][] {
  const L = PITCH * n;
  const whole = Math.floor(n + 1e-9);
  const out: [number, number][] = [];
  for (let i = 0; i < whole; i++) out.push([-L / 2 + PITCH / 2 + PITCH * i, FOOT_HALF]);
  if (n - whole > 0.25) out.push([L / 2 - PITCH / 4, HALF_FOOT_HALF]);
  return out;
}

type Pt = [number, number, number];   // x, y, rot (0 or 90)

class Bin {
  round: boolean;
  length: number;
  ox: number;
  oy: number;
  top: number;
  feet: [number, number, number, number][];
  raiseTo: number;
  constructor(public dims: number[], public w: number, public d: number, public u: number, public fit: number, public rib: number) {
    this.round = dims.length === 2;
    this.length = dims[dims.length - 1];
    this.ox = 21 * w - 0.25;
    this.oy = 21 * d - 0.25;
    this.top = 7 * u;
    this.feet = [];
    for (const [cx, hx] of feet(w)) for (const [cy, hy] of feet(d)) this.feet.push([cx, cy, hx, hy]);
    const expose = Math.min(GRAB, this.length / 2);
    this.raiseTo = this.top - (this.length - expose);
  }
  half(rot: number): [number, number, number, number] {
    if (this.round) {
      const c = this.dims[0] / 2;
      return [c, c, c + this.fit / 2, c + this.fit / 2];
    }
    const [a, b] = rot === 0 ? [this.dims[0], this.dims[1]] : [this.dims[1], this.dims[0]];
    return [a / 2, b / 2, a / 2 + this.fit / 2, b / 2 + this.fit / 2];
  }
  box(rot: number): [number, number] | null {
    const [cx, cy] = this.half(rot);
    const bx = this.ox - EDGE - cx, by = this.oy - EDGE - cy;
    return bx >= -1e-9 && by >= -1e-9 ? [bx, by] : null;
  }
  floor(x: number, y: number, rot: number) {
    const [, , px, py] = this.half(rot);
    const inside = this.feet.some(([fx, fy, hx, hy]) => Math.abs(x - fx) + px <= hx - FOOT_WALL + 1e-9 && Math.abs(y - fy) + py <= hy - FOOT_WALL + 1e-9);
    return pyRound(Math.max(inside ? FLOOR_FOOT : FLOOR_GAP, this.raiseTo), 2);
  }
  gap(p: Pt, q: Pt) {
    if (this.round) return Math.hypot(p[0] - q[0], p[1] - q[1]) - 2 * this.half(0)[2];
    const [, , ax, ay] = this.half(p[2]);
    const [, , bx, by] = this.half(q[2]);
    const gx = Math.abs(p[0] - q[0]) - ax - bx, gy = Math.abs(p[1] - q[1]) - ay - by;
    if (gx > 0 && gy > 0) return Math.hypot(gx, gy);
    return Math.max(gx, gy);
  }
  inside(p: Pt) {
    const b = this.box(p[2]);
    return b !== null && Math.abs(p[0]) <= b[0] + 1e-6 && Math.abs(p[1]) <= b[1] + 1e-6;
  }
}

function centred(bn: Bin, pts: Pt[]): Pt[] {
  if (!pts.length) return pts;
  const lo_x = Math.min(...pts.map(([x, , r]) => bn.box(r)![0] + x));
  const hi_x = Math.min(...pts.map(([x, , r]) => bn.box(r)![0] - x));
  const lo_y = Math.min(...pts.map(([, y, r]) => bn.box(r)![1] + y));
  const hi_y = Math.min(...pts.map(([, y, r]) => bn.box(r)![1] - y));
  const dx = (hi_x - lo_x) / 2, dy = (hi_y - lo_y) / 2;
  return pts.map(([x, y, r]) => [x + dx, y + dy, r]);
}

function line(span: number, pitch: number): number[] {
  const n = span >= 0 ? Math.floor((2 * span) / pitch + 1e-9) + 1 : 0;
  return Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * pitch);
}

function packGrid(bn: Bin, rot: number): Pt[] {
  const b = bn.box(rot);
  if (!b) return [];
  const [, , px, py] = bn.half(rot);
  const xs = line(b[0], 2 * px + bn.rib + TOL), ys = line(b[1], 2 * py + bn.rib + TOL);
  const out: Pt[] = [];
  for (const y of ys) for (const x of xs) out.push([x, y, rot]);
  return out;
}

function packHex(bn: Bin, alongX: boolean, firstLong: boolean): Pt[] {
  const b = bn.box(0);
  if (!b || !bn.round) return [];
  const p = 2 * bn.half(0)[2] + bn.rib + TOL;
  const [sx, sy] = alongX ? b : [b[1], b[0]];
  const step = (p * Math.sqrt(3)) / 2;
  const rows = Math.floor((2 * sy) / step + 1e-9) + 1;
  const pts: [number, number][] = [];
  for (let j = 0; j < rows; j++) {
    const shifted = (j % 2 === 1) === firstLong;
    const x0 = -sx + (shifted ? p / 2 : 0);
    const n = sx >= x0 ? Math.floor((sx - x0) / p + 1e-9) + 1 : 0;
    for (let k = 0; k < n; k++) pts.push([x0 + k * p, -sy + j * step]);
  }
  return centred(bn, pts.map(([x, y]) => (alongX ? [x, y, 0] : [y, x, 0])));
}

function packFeet(bn: Bin, rot: number): Pt[] {
  const b = bn.box(rot);
  if (!b) return [];
  const [, , px, py] = bn.half(rot);
  const pts: Pt[] = [];
  for (const [fx, fy, hx, hy] of bn.feet) {
    const x0 = Math.max(fx - (hx - FOOT_WALL - px), -b[0]), x1 = Math.min(fx + (hx - FOOT_WALL - px), b[0]);
    const y0 = Math.max(fy - (hy - FOOT_WALL - py), -b[1]), y1 = Math.min(fy + (hy - FOOT_WALL - py), b[1]);
    if (x1 < x0 - 1e-9 || y1 < y0 - 1e-9) continue;
    const nx = Math.floor((x1 - x0) / (2 * px + bn.rib + TOL) + 1e-9) + 1;
    const ny = Math.floor((y1 - y0) / (2 * py + bn.rib + TOL) + 1e-9) + 1;
    const xs = nx > 1 ? Array.from({ length: nx }, (_, k) => x0 + ((x1 - x0) * k) / (nx - 1)) : [(x0 + x1) / 2];
    const ys = ny > 1 ? Array.from({ length: ny }, (_, k) => y0 + ((y1 - y0) * k) / (ny - 1)) : [(y0 + y1) / 2];
    for (const y of ys) for (const x of xs) pts.push([x, y, rot]);
  }
  return greedy(bn, [rot], "yx", pts, false);
}

function greedy(bn: Bin, rots: number[], order: "yx" | "xy", start: Pt[] = [], centre = true): Pt[] {
  const pts = [...start];
  const boxes = new Map<number, [number, number]>();
  for (const r of rots) {
    const b = bn.box(r);
    if (b) boxes.set(r, b);
  }
  if (!boxes.size) return pts;
  const span = Math.max(...[...boxes.values()].map((b) => Math.max(...b)));
  const step = span < 45 ? 0.25 : 0.5;
  const cell = 2 * Math.max(...[...boxes.keys()].map((r) => Math.max(bn.half(r)[2], bn.half(r)[3]))) + bn.rib + 1;
  const grid = new Map<string, Pt[]>();
  const key = (x: number, y: number) => [Math.floor(x / cell), Math.floor(y / cell)];
  const add = (p: Pt) => {
    const [kx, ky] = key(p[0], p[1]);
    const k = `${kx},${ky}`;
    const l = grid.get(k);
    if (l) l.push(p);
    else grid.set(k, [p]);
  };
  const free = (p: Pt) => {
    const [kx, ky] = key(p[0], p[1]);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) for (const q of grid.get(`${kx + i},${ky + j}`) ?? []) if (bn.gap(p, q) < bn.rib + TOL) return false;
    return true;
  };
  for (const p of pts) add(p);
  const bx = Math.max(...[...boxes.values()].map((b) => b[0]));
  const by = Math.max(...[...boxes.values()].map((b) => b[1]));
  const axis = (s: number) => {
    const n = Math.max(1, Math.ceil((2 * s) / step));
    return Array.from({ length: n + 1 }, (_, k) => -s + (2 * s * k) / n);
  };
  const xs = axis(bx), ys = axis(by);
  const [outer, inner] = order === "yx" ? [ys, xs] : [xs, ys];
  for (const a of outer)
    for (const c of inner) {
      const [x, y] = order === "yx" ? [c, a] : [a, c];
      for (const r of rots) {
        const p: Pt = [x, y, r];
        if (boxes.has(r) && bn.inside(p) && free(p)) {
          pts.push(p);
          add(p);
          break;
        }
      }
    }
  return centre ? centred(bn, pts) : pts;
}

const RANK: Record<string, number> = { grid: 3, staggered: 2, feet: 1, greedy: 0 };

function score(bn: Bin, pts: Pt[], method: string) {
  const floors = pts.map(([x, y, r]) => bn.floor(x, y, r));
  const top = pts.length ? Math.max(...floors) + bn.length : 0;
  let rib = 99.0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) rib = Math.min(rib, bn.gap(pts[i], pts[j]));
  return { s: [pts.length, -pyRound(top, 3), RANK[method], pyRound(rib, 3)], floors, top, rib };
}

const greater = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
};

export interface CellLayoutResult {
  cell: number[];
  round: boolean;
  w: number;
  d: number;
  u: number;
  count: number;
  method: string;
  pockets: number[][];
  cell_top: number;
  hood: number | null;
  rib: number | null;
  chamfer: number;
  fit: number;
}

const memo = new Map<string, CellLayoutResult>();
const packed = new Map<string, [string, Pt[]][]>();

// the best layout of a cell in a w x d bin u units tall (count 0 when none fits); as cell_layout.layout
// a block thinner than CARD_SIDE (a card) gets CARD_RIB between its slots, so one can be pinched out (cell_layout.py)
export const CARD_SIDE = 3.0, CARD_RIB = 3.0;
export const ribFor = (dims: number[]) => (dims.length === 3 && Math.min(dims[0], dims[1]) < CARD_SIDE ? CARD_RIB : RIB);

export function layout(cell: number[], w: number, d: number, u = 3, fit = FIT, ribIn?: number): CellLayoutResult {
  const dims = cellSpec(cell);
  const rib = ribIn ?? ribFor(dims);
  const k = `${dims.join("x")}|${w}|${d}|${u}|${fit}|${rib}`;
  const hit = memo.get(k);
  if (hit) return hit;
  if (!(0.5 <= w && w <= 6 && 0.5 <= d && d <= 6 && Number.isInteger(2 * w) && Number.isInteger(2 * d))) throw new Error("footprint: 0.5 to 6 cells in half steps");
  if (!UNITS.includes(u)) throw new Error(`height: ${UNITS[0]} to ${UNITS[UNITS.length - 1]} units`);
  const bn = new Bin(dims, w, d, u, fit, rib);
  // the packers do not depend on the height (only the floors do): their pockets are kept per footprint
  const ck = `${dims.join("x")}|${w}|${d}|${fit}|${rib}`;
  let cands = packed.get(ck);
  if (!cands) {
    const rots = bn.round ? [0] : [0, 90];
    cands = [];
    for (const r of rots) cands.push(["grid", packGrid(bn, r)], ["feet", packFeet(bn, r)]);
    if (bn.round) for (const ax of [true, false]) for (const fl of [true, false]) cands.push(["staggered", packHex(bn, ax, fl)]);
    for (const o of ["yx", "xy"] as const) cands.push(["greedy", greedy(bn, rots, o)]);
    if (!bn.round) for (const o of ["yx", "xy"] as const) cands.push(["greedy", greedy(bn, [...rots].reverse(), o)]);
    packed.set(ck, cands);
  }
  let best: { s: number[]; method: string; pts: Pt[]; floors: number[]; top: number; rb: number } | null = null;
  for (const [method, raw] of cands) {
    const pts: Pt[] = raw.map(([x, y, r]) => [pyRound(x, 3) + 0, pyRound(y, 3) + 0, r]);
    if (!pts.every((p) => bn.inside(p))) continue;
    const { s, floors, top, rib: rb } = score(bn, pts, method);
    if (pts.length && rb < rib - 1e-6) continue;
    if (best === null || greater(s, best.s)) best = { s, method, pts, floors, top, rb };
  }
  const { method, pts, floors, top, rb } = best!;
  const pockets = pts.map(([x, y, r], i) => [x, y, floors[i], ...(bn.round ? [] : [r])]);
  pockets.sort((a, b) => -a[1] - -b[1] || a[0] - b[0]);
  const res: CellLayoutResult = {
    cell: dims, round: bn.round, w, d, u, count: pts.length, method, pockets,
    cell_top: pyRound(top, 2), hood: pts.length ? hoodFor(top, u) : null,
    rib: pts.length > 1 ? pyRound(rb, 2) : null, chamfer: pts.length < 2 || rb >= 2.4 ? 0.6 : 0.3, fit,
  };
  memo.set(k, res);
  return res;
}
