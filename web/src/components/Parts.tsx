import { useState } from "react";
import type { BinFile } from "../api";
import { BAMBU, filamentOptions } from "../lib/bambu";
import { Select } from "./Select";
import { translate, useT } from "../lib/i18n";
import { HeightPicker } from "./HeightPicker";
import { useStore } from "../store";
import type { PartLine } from "../store";
import { HOOD_MAX, HOOD_MIN, hoodMm, lidFile } from "../lib/lids";

export const PART_DEFAULT: [string, string] = ["PLA Basic · Jade White", "#FFFFFF"];
const CATEGORIES = ["Lid", "Hood lid", "Divider", "Tab divider", "Flex label", "Corner label", "Lip plug (v1 bins)", "Glue label (v1 bins)"];

// a loose hood lid: not in the library (any height is made on demand), so its entry comes from its file name
const HOOD_FILE = /^lids\/hood\/print-hood-lid-([\d.]+)x([\d.]+)-(\d+(?:\.\d)?)mm-(flat|stacking)\.stl$/;
export function hoodPart(file: string): BinFile | undefined {
  const m = HOOD_FILE.exec(file);
  return m ? { file, type: "part", category: "Hood lid", style: m[4], w: +m[1], d: +m[2], h: +m[3], bytes: 0 } : undefined;
}

export function partName(p: BinFile | undefined, file = "") {
  p ??= hoodPart(file);
  if (!p) return file.split("/").pop() ?? file;
  const t = (en: string, vars?: Record<string, string | number>) => translate(useStore.getState().lang, en, vars);
  switch (p.category) {
    case "Lid": return `${t("Lid")} ${p.w}×${p.d} ${t(p.style ?? "")}`;
    case "Hood lid": return `${t("Hood lid {w}×{d} · {h} mm", { w: p.w, d: p.d, h: p.h })} ${t(p.style ?? "")}`;
    case "Divider": return `${t("Divider")} ${p.d}×${p.h}U`;
    case "Tab divider": return `${t("Tab divider")} ${p.d}×${p.h}U`;
    case "Flex label": return `${t("Flex label")} ${p.w} · fit ${p.fit}`;
    case "Corner label": return `${t("Corner label")} ${p.w} ${t(p.side ?? "")}`;
    case "Lip plug (v1 bins)": return `${t("Lip plug")} ${p.w} · fit ${p.fit}`;
    case "Glue label (v1 bins)": return `${t("Glue label")} ${p.w} ${t(p.side ?? "")}`;
    default: return p.name ?? file;
  }
}

// the library of loose parts: pick a category, add one with +
export function PartsLibrary({ parts, onAdd }: { parts: BinFile[]; onAdd: (file: string) => void }) {
  const t = useT();
  const cats = CATEGORIES.filter((c) => parts.some((p) => p.category === (c === "Hood lid" ? "Lid" : c)));
  const [cat, setCat] = useState(cats[0] ?? "Divider");
  const [h, setH] = useState<number | null>(6);
  const [hood, setHood] = useState(7);   // the hood lids' clearance over the bin's rim, mm
  const tall = cat.includes("ivider");
  // hood lids: one per lid footprint and style at the height typed in
  const hoods = cat === "Hood lid"
    ? parts.filter((p) => p.category === "Lid").map((p) => hoodPart(lidFile(p, { style: p.style === "stacking" ? "stacking" : "flat", hood })) as BinFile)
    : [];
  const list = [...parts.filter((p) => p.category === cat && (!tall || h === null || p.h === h)), ...hoods]
    .sort((a, b) => (a.w ?? 0) - (b.w ?? 0) || (a.d ?? 0) - (b.d ?? 0) || (a.h ?? 0) - (b.h ?? 0) || (a.fit ?? 0) - (b.fit ?? 0) || (a.side ?? "").localeCompare(b.side ?? ""));
  return (
    <div className="library">
      <div className="lib-filters">
        <Select className="part-cat" ariaLabel={t("Parts")} value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: t(c) }))} />
        {tall && (
          <HeightPicker value={h} onChange={setH} toggle />
        )}
        {cat === "Hood lid" && (
          <label className="hood-part-h">
            <input
              key={hood}
              type="number"
              aria-label={t("Hood height")}
              title={t("Room under the hood over the bin's rim ({min} to {max} mm)", { min: HOOD_MIN, max: HOOD_MAX })}
              step={0.1}
              min={HOOD_MIN}
              max={HOOD_MAX}
              defaultValue={hood}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              onBlur={(e) => {
                const v = parseFloat(e.target.value.replace(",", "."));
                if (Number.isFinite(v) && v > 0) setHood(hoodMm(v));
                else e.target.value = String(hood);
              }}
            />
            <span className="unit">mm</span>
          </label>
        )}
      </div>
      <div className="part-list">
        {list.map((p) => (
          <button key={p.file} className="part-item" onClick={() => onAdd(p.file)} title={p.file}>
            <span>{partName(p)}</span>
            <b>+</b>
          </button>
        ))}
      </div>
      {cat.includes("v1") && <p className="hint">{t("For the old light bins without ribs or groove.")}</p>}
      {cat === "Lid" && <p className="hint">{t("Fits every light bin of that size. Lift it at the finger hole in the front right corner.")}</p>}
      {cat === "Hood lid" && <p className="hint">{t("A lid with a hood over what sticks out of the bin: the height is the room over the bin's rim.")}</p>}
      {cat === "Tab divider" && <p className="hint">{t("With a corner label in bins 3+ cells wide.")}</p>}
    </div>
  );
}

// the parts rows of the print list
export function PartRows({ lines, lib, onChange }: { lines: PartLine[]; lib: Map<string, BinFile>; onChange: (l: PartLine[]) => void }) {
  const lang = useStore((s) => s.lang);
  return (
    <>
      {lines.map((l, i) => (
        <div key={l.file} className="bom-row">
          <span className="dot" style={{ background: l.filament[1] }} />
          <span className="bom-name">
            {partName(lib.get(l.file), l.file)}
            <small>
              <Select
                className="inline-select"
                ariaLabel={translate(lang, "Filament")}
                value={l.filament[0]}
                options={filamentOptions(lang)}
                onChange={(v) => {
                  const [mat, name] = v.split(" · ");
                  const hit = BAMBU[mat]?.find((c) => c[0] === name);
                  if (hit) onChange(lines.map((x, j) => (j === i ? { ...x, filament: [v, hit[1]] } : x)));
                }}
              />
            </small>
          </span>
          <span className="stepper">
            <button onClick={() => onChange(l.count > 1 ? lines.map((x, j) => (j === i ? { ...x, count: x.count - 1 } : x)) : lines.filter((_, j) => j !== i))}>−</button>
            <b>{l.count}×</b>
            <button onClick={() => onChange(lines.map((x, j) => (j === i ? { ...x, count: x.count + 1 } : x)))}>+</button>
          </span>
        </div>
      ))}
    </>
  );
}

export function addPart(lines: PartLine[], file: string, n = 1): PartLine[] {
  const i = lines.findIndex((l) => l.file === file);
  if (i >= 0) return lines.map((l, j) => (j === i ? { ...l, count: l.count + n } : l));
  return [...lines, { file, count: n, filament: PART_DEFAULT }];
}
