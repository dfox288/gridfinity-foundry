// "Bins for your things": type what you want to store with its size ("bar magnet 65x10x2 x12 flat lid", one thing per
// line) or trace it from a photo on A4, and get ranked bins the app can make (lib/proposer.ts, in a worker); "Place"
// puts the bins of a proposal into this drawer, labelled, with their lids (dividers go to the print list).
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { fmt, thingSize, type Proposal, type Thing, type Words } from "../lib/proposer";
import type { ProposeReply, ThingResult } from "../lib/proposer.worker";

const TraceTool = lazy(() => import("./TraceTool"));

export type PlaceProposal = (p: Proposal, label: string) => void;

const KIND: Record<Proposal["kind"], string> = { bin: "bin", "cell-bin": "cell bin", divided: "divided bin", "pocket-bin": "pocket bin" };

export function BinProposer({ onPlace }: { onPlace: PlaceProposal }) {
  const t = useT();
  const [text, setText] = useState("");
  const [mixed, setMixed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ProposeReply | null>(null);
  const [trace, setTrace] = useState(false);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  const run = (s: string, mix = mixed) => {
    const lines = s.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (!lines.length) return setRes(null);
    if (!worker.current) {
      worker.current = new Worker(new URL("../lib/proposer.worker.ts", import.meta.url), { type: "module" });
      worker.current.onmessage = (e: MessageEvent<ProposeReply>) => {
        if (e.data.id !== seq.current) return;
        setRes(e.data);
        setBusy(false);
      };
    }
    setBusy(true);
    worker.current.postMessage({ id: ++seq.current, lines, mixed: mix, limit: 3 });
  };

  // the texts of a proposal: i18n keys with values, the pose words translated too
  const say = ([k, v]: Words) => t(k, Object.fromEntries(Object.entries(v ?? {}).map(([a, b]) => [a, typeof b === "string" && a === "how" ? t(b) : b])));
  const title = (p: Proposal) =>
    `${fmt(p.w)}×${fmt(p.d)}×${p.u}U ${t(KIND[p.kind])}` +
    (p.walls ? ` · ${t(p.walls === "hex" ? "hex walls" : "solid walls")}` : "") +
    (p.hood ? ` · ${t("hood lid {h} mm", { h: fmt(p.hood) })}` : p.lid ? ` · ${t("flat lid")}` : "") +
    (p.dividers ? ` · ${t("{n} dividers", { n: p.dividers })}` : "");

  const card = (p: Proposal, label: string, i: number) => (
    <div key={i} className={`prop ${i === 0 ? "best" : ""}`} data-testid="proposal">
      <div className="prop-head">
        <b>{title(p)}</b>
        {p.bins > 1 && <span className="prop-n">× {p.bins}</span>}
      </div>
      <ul className="prop-why">
        {p.why.map((w, k) => <li key={k}>{say(w)}</li>)}
        <li className="muted">{p.perPlate ? t("{n} per plate (256 mm)", { n: p.perPlate }) : t("too big for a 256 mm plate")}</li>
      </ul>
      {p.isNew ? (
        <span className="hint">{t("Not made by this app yet")}</span>
      ) : (
        <button className="ghost small" onClick={() => onPlace(p, label)}>
          {p.bins > 1 ? t("Place {n} bins", { n: p.bins }) : t("Place in this drawer")}
        </button>
      )}
    </div>
  );

  const thing = (r: ThingResult, i: number) => (
    <div key={i} className="prop-thing" data-testid="proposal-thing">
      {r.thing ? (
        <div className="prop-title">
          <b>{r.thing.name}</b> <span className="muted">{thingSize(r.thing)} · {r.thing.count}×</span>
        </div>
      ) : (
        <p className="hint bad">{t(r.error![0], r.error![1])}</p>
      )}
      {r.thing && !r.proposals.length && <p className="hint bad">{t("Nothing fits: bigger than a 6×6 bin (246 mm inside) or taller than 18 units")}</p>}
      {r.thing && r.proposals.map((p, k) => card(p, labelOf(r.thing!), k))}
    </div>
  );

  return (
    <div className="proposer" data-testid="bin-proposer">
      <p className="hint">{t("One thing per line: name, size in mm, then how many and how it lies, e.g. “bar magnet 65x10x2 x12”. Round: “d8x3”. Words: flat, stand, lid, precious (one pocket each).")}</p>
      <textarea rows={4} value={text} placeholder={"bar magnet 65x10x2 x12\ndisc magnet d8x3 x100\nLiPo 65x36x10 x2 precious\npen 140x10x10 x8 stand lid"} onChange={(e) => setText(e.target.value)} />
      <div className="row-btns">
        <button className="ghost small" disabled={!text.trim() || busy} onClick={() => run(text)}>{t("Propose bins")}</button>
        <button className="ghost small" onClick={() => setTrace(true)}>{t("From a photo…")}</button>
        <label className="prop-mixed">
          <input type="checkbox" checked={mixed} onChange={(e) => (setMixed(e.target.checked), res && run(text, e.target.checked))} />
          {t("also one divided bin for all")}
        </label>
      </div>
      {busy && <p className="hint">{t("Trying every bin…")}</p>}
      {res && (
        <div className="prop-list">
          {res.results.map(thing)}
          {res.mixed && (
            <div className="prop-thing">
              <div className="prop-title"><b>{t("All together")}</b></div>
              {card(res.mixed, res.mixed.plan.map((p) => p.name).join(", ").slice(0, 40), 0)}
            </div>
          )}
        </div>
      )}
      {trace && (
        <Suspense fallback={null}>
          <TraceTool
            onClose={() => setTrace(false)}
            onUse={(line) => {
              const s = (text.trim() ? text.trim() + "\n" : "") + line;
              setText(s);
              setTrace(false);
              run(s);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

const labelOf = (t: Thing) => t.name.slice(0, 40);
