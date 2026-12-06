// The lid of the selected bin(s), in the bin card: none, the friction lid (flat or stacking) or a hood lid of any height
// over the lip (flat or stacking top), the height in mm or in 7 mm units
import { useState } from "react";
import { useT } from "../lib/i18n";
import { HOOD_MAX, HOOD_MIN, HOOD_U, hoodMm, type Lid } from "../lib/lids";
import { Select } from "./Select";

type Mode = "none" | "flat" | "stacking" | "hood-flat" | "hood-stacking";

const modeOf = (lid?: Lid): Mode => (!lid ? "none" : lid.hood ? (`hood-${lid.style}` as Mode) : lid.style);

export function LidPicker({ lid, onChange, disabled, defaultHood = 7 }: {
  lid?: Lid;
  onChange: (lid: Lid | undefined) => void;
  disabled?: boolean;
  defaultHood?: number;   // the hood height offered first (a cell bin's own)
}) {
  const t = useT();
  const [unit, setUnit] = useState<"mm" | "U">("mm");
  const mode = modeOf(lid);
  const hood = lid?.hood;
  const shown = hood === undefined ? "" : unit === "U" ? String(Math.round((hood / HOOD_U) * 100) / 100) : String(hood);
  const commit = (raw: string) => {
    const v = parseFloat(raw.replace(",", "."));
    if (!lid || !lid.hood || !Number.isFinite(v) || v <= 0) return;
    const mm = hoodMm(unit === "U" ? v * HOOD_U : v);
    if (mm !== lid.hood) onChange({ ...lid, hood: mm });
  };
  return (
    <div className="lid-row">
      <span className="lid-label">{t("Lid")}</span>
      <Select
        className="lid-select"
        ariaLabel={t("Lid")}
        disabled={disabled}
        value={mode}
        options={[
          { value: "none", label: t("No lid") },
          { value: "flat", label: t("Flat lid") },
          { value: "stacking", label: t("Stacking lid") },
          { value: "hood-flat", label: t("Hood lid, flat top") },
          { value: "hood-stacking", label: t("Hood lid, stacking top") },
        ]}
        onChange={(v) => {
          const m = v as Mode;
          if (m === "none") return onChange(undefined);
          const style = m.endsWith("stacking") ? "stacking" : "flat";
          onChange(m.startsWith("hood") ? { style, hood: hood ?? hoodMm(defaultHood) } : { style });
        }}
      />
      {hood !== undefined && (
        <>
          <input
            key={`${hood}|${unit}`}
            className="hood-h"
            type="number"
            aria-label={t("Hood height over the bin's rim")}
            title={t("Room under the hood over the bin's rim ({min} to {max} mm)", { min: HOOD_MIN, max: HOOD_MAX })}
            disabled={disabled}
            step={unit === "U" ? 1 : 0.1}
            min={unit === "U" ? 1 : HOOD_MIN}
            defaultValue={shown}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            onBlur={(e) => commit(e.target.value)}
          />
          <div className="seg small">
            {(["mm", "U"] as const).map((u) => (
              <button key={u} className={u === unit ? "on" : ""} disabled={disabled} onClick={() => setUnit(u)} title={u === "U" ? t("Gridfinity units of 7 mm") : undefined}>
                {u}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
