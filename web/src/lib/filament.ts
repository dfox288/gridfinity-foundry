// Filament estimate: grams and metres from a part's solid volume (GET /api/volume). Gridfinity bins are mostly thin
// walls, which a slicer prints solid, so the solid volume is close; floors and the baseplate get infill, so the real
// number is somewhat lower. 1.75 mm filament.
import { useEffect, useState } from "react";

const DENSITY: [RegExp, number][] = [[/PETG/i, 1.27], [/ABS|ASA/i, 1.05], [/TPU/i, 1.21], [/PLA/i, 1.24]];
export const FILAMENT_MM2 = Math.PI * 0.875 ** 2;

export function density(filament?: string) {
  return DENSITY.find(([re]) => re.test(filament ?? ""))?.[1] ?? 1.24;
}

export const grams = (mm3: number, filament?: string) => (mm3 / 1000) * density(filament);
export const metres = (mm3: number) => mm3 / FILAMENT_MM2 / 1000;

const known = new Map<string, number>();     // volume, mm^3
export const heights = new Map<string, number>();   // overall height of the part, mm
const pending = new Set<string>();

// volumes (and heights, in `heights`) of library files; re-renders when new ones arrive
export function useVolumes(files: string[]): Map<string, number> {
  const [, bump] = useState(0);
  const key = [...new Set(files)].sort().join("|");
  useEffect(() => {
    const want = key ? key.split("|").filter((f) => !known.has(f) && !pending.has(f)) : [];
    if (!want.length) return;
    want.forEach((f) => pending.add(f));
    let alive = true;
    (async () => {
      // the server renders only a few new bins per request and leaves the rest out: ask again while that brings
      // new answers (files it does not know never come back, so this ends)
      let left = want;
      for (let round = 0; left.length && round < 30; round++) {
        const chunk = left.slice(0, 60);
        let got = 0;
        try {
          const r = await fetch(`/api/volume?${chunk.map((f) => `f=${encodeURIComponent(f)}`).join("&")}`);
          const d = (await r.json()) as Record<string, [number, number]>;
          for (const [f, [v, h]] of Object.entries(d)) {
            known.set(f, v);
            heights.set(f, h);
            got++;
          }
        } catch {
          /* no estimate then */
        }
        if (alive && got) bump((n) => n + 1);
        // nothing came back for this batch: those files are unknown, go on with the others
        left = left.filter((f) => !known.has(f) && (got > 0 || !chunk.includes(f)));
      }
      want.forEach((f) => pending.delete(f));
      if (alive) bump((n) => n + 1);
    })();
    return () => {
      alive = false;
    };
  }, [key]);
  return known;
}

// Print time, rough (2026-12-11): Bambu Studio 2.9.2 slices of makerlab's Gridfinity prints (P1S, 0.4 nozzle, PLA,
// 0.20 mm, 39 parts, 2026-12-08) took 1.3 to 1.7 min per gram the slicer counts, and the slicer counts about 0.85 of
// the solid volume's grams for thin-walled parts: about 1.6 min per cm³ of solid volume, plus a few minutes per plate
// (heating, levelling). Solid things (pocket bins, desk caddies) print faster per cm³ (infill), so this errs long.
export const MIN_PER_CM3 = 1.6;
export const PLATE_MIN = 6;
export const printMinutes = (mm3: number, plates = 1) => (mm3 / 1000) * MIN_PER_CM3 + Math.max(0, plates) * PLATE_MIN;

export function fmtTime(min: number) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return h >= 24 ? `${(m / 60).toFixed(0)} h` : r ? `${h} h ${r} min` : `${h} h`;
}

// filament price per kg (the page keeps it in localStorage), and the money for some grams
export const DEFAULT_PRICE = 20;
export function pricePerKg() {
  try {
    const v = parseFloat(localStorage.getItem("pricePerKg") ?? "");
    return v >= 0 && v < 1000 ? v : DEFAULT_PRICE;
  } catch {
    return DEFAULT_PRICE;
  }
}
export const cost = (g: number, perKg: number) => (g / 1000) * perKg;
export const fmtMoney = (v: number, lang: string) =>
  new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: v < 100 ? 2 : 0 }).format(v);

export function fmtGrams(g: number) {
  return g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${Math.round(g)} g`;
}
