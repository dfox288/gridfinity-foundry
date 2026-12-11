// "Custom cells" in the batteries tab: a battery bin for any cell size. Pick a preset (AA, 18650, 9 V, …) or enter a
// round cell (diameter × length) or a block (width × depth × height), the footprint and the height; the server says how
// many fit and which hood they need (server/cell_layout.py). "Place" arms the bin like a library size: it is rendered
// when first drawn and comes with its flat hood.
import { useEffect, useState } from "react";
import { api } from "../api";
import { binAndHood, cellBinEntry, cellSpec, type CellLayout, type CellsCatalog } from "../lib/cells";
import { useT } from "../lib/i18n";
import { useStore } from "../store";
import { Select } from "./Select";

const ROUND = "round", BLOCK = "block";
// the presets' names on the page (server/cell_layout.py PRESETS); the others are their key
const PRESET_LABEL: Record<string, string> = { "9V": "9 V", SD: "SD card", microSD: "microSD card", bit: "Bit 1/4\" × 25 mm", bit50: "Bit 1/4\" × 50 mm" };

export function CustomCells({ armed, onArm }: { armed: string | null; onArm: (f: string | null) => void }) {
  const t = useT();
  const [cat, setCat] = useState<CellsCatalog | null>(null);
  const [kind, setKind] = useState("18650");
  const [dims, setDims] = useState<string[]>(["18.6", "65.2"]);
  const [size, setSize] = useState("2x2");
  const [h, setH] = useState(3);
  const [res, setRes] = useState<{ lay?: CellLayout; error?: string; busy?: boolean }>({ busy: true });

  useEffect(() => {
    api.catalog().then((c) => c.cells && setCat(c.cells)).catch(() => setRes({ error: "no catalog" }));
  }, []);

  const preset = cat && kind !== ROUND && kind !== BLOCK ? kind : undefined;
  const values = preset && cat ? cat.presets[preset] : dims.map((v) => parseFloat(v.replace(",", ".")));
  const valid = values.every((v) => Number.isFinite(v) && v > 0);
  const spec = valid ? cellSpec(values) : "";
  const [w, d] = size.split("x").map(Number);

  useEffect(() => {
    if (!spec) return setRes({ error: t("Enter the cell's size in mm") });
    const ac = new AbortController();
    setRes((r) => ({ ...r, busy: true }));
    const id = setTimeout(() => {
      api.cells(spec, w, d, h, ac.signal).then((lay) => setRes({ lay }), (e) => !ac.signal.aborted && setRes({ error: e.message }));
    }, 250);
    return () => (clearTimeout(id), ac.abort());
  }, [spec, w, d, h]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (k: string) => {
    setKind(k);
    if (k === ROUND) setDims(values.length === 2 ? values.map(String) : ["14.5", "50.5"]);
    else if (k === BLOCK) setDims(values.length === 3 ? values.map(String) : ["26.5", "17.5", "48.5"]);
  };

  const lay = res.lay;
  const place = () => {
    if (!lay?.file) return;
    const entry = cellBinEntry(lay.file, lay, preset && t(PRESET_LABEL[preset] ?? preset))!;
    const { bins, set } = useStore.getState();
    set({ bins: [...bins.filter((b) => b.file !== entry.file), entry] });
    onArm(armed === entry.file ? null : entry.file);
  };
  const fields = kind === ROUND ? [t("Diameter"), t("Length")] : kind === BLOCK ? [t("Width"), t("Depth"), t("Height")] : [];

  return (
    <div className="custom-cells" data-testid="custom-cells">
      <b>{t("Custom cells")}</b>
      <div className="cc-row">
        <Select
          className="inline-select"
          threshold={20}
          ariaLabel={t("Cell")}
          value={kind}
          onChange={pick}
          options={[
            ...Object.keys(cat?.presets ?? { "18650": [] }).map((k) => ({ value: k, label: t(PRESET_LABEL[k] ?? k) })),
            { value: ROUND, label: t("Round, own size") },
            { value: BLOCK, label: t("Block, own size") },
          ]}
        />
        <Select
          className="inline-select"
          threshold={30}
          ariaLabel={t("Footprint")}
          value={size}
          onChange={setSize}
          options={(cat?.sizes ?? [[2, 2]]).map(([a, b]) => ({ value: `${a}x${b}`, label: `${a}×${b}` }))}
        />
        <Select
          className="inline-select"
          ariaLabel={t("Height")}
          value={String(h)}
          onChange={(v) => setH(Number(v))}
          options={(cat?.heights ?? [3]).map((u) => ({ value: String(u), label: `${u}U` }))}
        />
      </div>
      {fields.length > 0 && (
        <div className="cc-row">
          {fields.map((f, i) => (
            <label key={f} className="cc-dim">
              <span>{f}</span>
              <input
                inputMode="decimal"
                aria-label={f}
                value={dims[i] ?? ""}
                onChange={(e) => setDims(dims.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          ))}
          <span className="cc-mm">mm</span>
        </div>
      )}
      <p className={`hint ${res.error || (lay && !lay.count) ? "bad" : ""}`} data-testid="custom-cells-result">
        {res.error
          ? res.error
          : !lay
            ? "…"
            : !lay.count
              ? t("No cell fits this footprint: pick a bigger one")
              : t("{n} cells · hood {hood} mm · bin with hood {total} mm high", { n: lay.count, hood: lay.hood!, total: binAndHood(lay.u, lay.hood!) })}
      </p>
      <button className={`small ${lay?.file && armed === lay.file ? "on" : ""}`} disabled={!lay?.file || res.busy} onClick={place}>
        {t("Place")}
      </button>
    </div>
  );
}
