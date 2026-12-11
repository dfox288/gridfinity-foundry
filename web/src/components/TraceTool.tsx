// Photo trace (Reza 2026-12-08, Q20915 a, Q20914): a thing on a white A4 sheet, photographed from above, becomes its
// outline in mm, in the browser: lib/cvtrace.js (the pipeline of makerlab gridfinity-bins/web/trace/, as it is) over
// OpenCV.js, which is loaded only when this opens (/vendor/opencv-4.10.0.js, 10 MB; the Docker build fetches it).
// The result goes to the bin proposer as a line (the thing's box grown by the clearance, "precious": a pocket bin
// first); the traced outline downloads as JSON (format gridfinity-trace/1) and SVG. "Shaped pocket" (2026-12-11) keeps
// the outline on the server (POST /api/shapes) and hands the proposer a line with shape:<id>: the pocket bin then has
// pockets in the thing's own shape.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, download } from "../api";
import { useT } from "../lib/i18n";
import type { CvTraceApi, Thing } from "../lib/cvtrace";

type P = [number, number];
const OPENCV = "/vendor/opencv-4.10.0.js";
const MAX_SIDE = 4096;     // photos are scaled down to this
const CAMERA_MM = 450;     // assumed phone height for the parallax warning
const POCKET_FIT = 0.5;    // the proposer's pocket play (lib/proposer.ts): the line carries the rest of the clearance

let cvPromise: Promise<{ cv: unknown; T: CvTraceApi }> | null = null;

// OpenCV.js once per page: a script tag, then its runtime (a bare emscripten Module can be a thenable)
function loadCv() {
  cvPromise ??= (async () => {
    await import("../lib/cvtrace.js");
    await new Promise<void>((resolve, reject) => {
      if (document.querySelector(`script[src="${OPENCV}"]`)) return resolve();
      const s = document.createElement("script");
      s.src = OPENCV;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("OpenCV.js could not be loaded"));
      document.head.appendChild(s);
    });
    // resolved wrapped: the Module has a then() of its own, so resolving with it would loop for ever
    const { cv } = await new Promise<{ cv: unknown }>((resolve, reject) => {
      const t0 = Date.now();
      let hooked = false;
      const poll = () => {
        const c = window.cv as { Mat?: unknown; then?: (f: (m: { Mat?: unknown }) => void) => void } | undefined;
        if (c && c.Mat) return resolve({ cv: c });
        if (c && !hooked && typeof c.then === "function") {
          hooked = true;
          c.then((m) => {
            if (m && m.Mat) window.cv = m;
          });
        }
        if (Date.now() - t0 > 60000) return reject(new Error("OpenCV.js did not start"));
        setTimeout(poll, 100);
      };
      poll();
    });
    return { cv, T: window.CvTrace! };
  })();
  cvPromise.catch(() => (cvPromise = null));
  return cvPromise;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const up1 = (v: number) => Math.ceil(v * 10 - 1e-6) / 10;

interface State {
  img: ImageData;
  imgCanvas: HTMLCanvasElement;
  file: string;
  corners: P[];
  found: boolean;
  refined: boolean;
  sheetWarn: string[];
  warped: { mat: { delete(): void; rows: number; cols: number; data: Uint8Array }; W: number; H: number };
  contrast: unknown;
  sheetCanvas: HTMLCanvasElement;
  things: Thing[];
  mc?: Uint8Array;
}

export default function TraceTool({ onClose, onUse }: { onClose: () => void; onUse: (line: string) => void }) {
  const t = useT();
  const [cv, setCv] = useState<{ cv: unknown; T: CvTraceApi } | null>(null);
  const [status, setStatus] = useState("Loading the image tools…");
  const [busy, setBusy] = useState(false);
  const [st, setSt] = useState<State | null>(null);
  const [sel, setSel] = useState(0);
  const [name, setName] = useState("");
  const [height, setHeight] = useState("10");
  const [count, setCount] = useState("1");
  const [clearance, setClearance] = useState("1.0");
  const [threshold, setThreshold] = useState(0.3);
  const photo = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const scale = useRef({ photo: 1, sheet: 1 });
  const drag = useRef(-1);

  useEffect(() => {
    loadCv().then((c) => (setCv(c), setStatus("Ready: take or choose a photo.")), (e) => setStatus(`${t("Something went wrong:")} ${e.message}`));
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => st?.warped.mat.delete(), [st?.warped]);

  const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  // the corners (found or dragged) to the flattened sheet and the things on it
  async function sheetFrom(base: Omit<State, "corners" | "refined" | "sheetWarn" | "warped" | "contrast" | "sheetCanvas" | "things">, corners: P[], refine: boolean, found: boolean) {
    const { cv: c, T } = cv!;
    let cs = T.orderCorners(corners), refined = false;
    if (refine) {
      base.mc ??= T.minChannel(base.img);
      const r = T.refineCorners(base.img, cs, base.mc);
      cs = T.orderCorners(r.corners);
      refined = r.refined;
    }
    const sheetWarn = T.sheetChecks(base.img, cs);
    if (!found) sheetWarn.unshift("The sheet was not found cleanly: drag the four blue dots onto its corners.");
    setStatus("Flattening the sheet…");
    await tick();
    const warped = T.warpSheet(c, base.img, cs);
    const contrast = T.contrastMap(c, warped.mat);
    const sc = document.createElement("canvas");
    sc.width = warped.mat.cols;
    sc.height = warped.mat.rows;
    sc.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(warped.mat.data), warped.mat.cols, warped.mat.rows), 0, 0);
    setStatus("Looking for the thing…");
    await tick();
    const things = T.findThings(c, warped.mat, { threshold, contrast });
    setSel(0);
    setSt({ ...base, corners: cs, refined, found, sheetWarn, warped, contrast, sheetCanvas: sc, things });
    setStatus(things.length ? "" : "No thing found on the sheet. Move the shadow filter to the left, or take the photo again with more light.");
  }

  async function loadFile(f: File) {
    if (!cv) return;
    setBusy(true);
    try {
      setStatus("Reading the photo…");
      await tick();
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
      const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const cnv = document.createElement("canvas");
      cnv.width = Math.round(bmp.width * s);
      cnv.height = Math.round(bmp.height * s);
      const ctx = cnv.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0, cnv.width, cnv.height);
      const img = ctx.getImageData(0, 0, cnv.width, cnv.height);
      setStatus("Finding the sheet…");
      await tick();
      const sh = cv.T.findSheet(cv.cv, img);
      if (!name) setName(f.name.replace(/\.[^.]+$/, "").slice(0, 30));
      await sheetFrom({ img, imgCanvas: cnv, file: f.name || "photo", found: sh.found }, sh.corners, true, sh.found);
    } catch (e) {
      setStatus(`${t("Something went wrong:")} ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  // a new shadow filter: the things again
  useEffect(() => {
    if (!st || !cv) return;
    const things = cv.T.findThings(cv.cv, st.warped.mat, { threshold, contrast: st.contrast });
    setSel(0);
    setSt({ ...st, things });
  }, [threshold]); // eslint-disable-line react-hooks/exhaustive-deps

  // the outline of the picked thing, in mm on the sheet (y up, seen from above)
  const th = st?.things[sel];
  const clr = Math.max(0, parseFloat(clearance.replace(",", ".")) || 0);
  const hgt = Math.max(0, parseFloat(height.replace(",", ".")) || 0);
  const out = (() => {
    if (!st || !th || !cv) return null;
    const PX = cv.T.PXMM;
    const o = cv.T.outlines(cv.cv, th, clr);
    const W = st.warped.W / PX, H = st.warped.H / PX;
    const mm = (pts: P[]) => pts.map((p) => [r2(p[0] / PX), r2(H - p[1] / PX)] as P);
    const traced = mm(o.traced), pocket = mm(o.pocket);
    const r = cv.T.minRect(traced), rp = cv.T.minRect(pocket);
    const far = Math.max(...traced.map((p) => Math.hypot(p[0] - W / 2, p[1] - H / 2)));
    return { o, traced, pocket, r, rp, W, H, parallax: cv.T.parallaxMm(hgt, far, CAMERA_MM) };
  })();

  // cvtrace's warnings are English sentences: the known ones translated with their numbers
  const sheetWarn = (w: string) => {
    let m;
    if ((m = w.match(/^The sheet is small in the photo \((\d+) % of it, (\d+) px per mm\)/)))
      return t("The sheet is small in the photo ({p} % of it, {px} px per mm): come closer or zoom in so the sheet fills most of the picture.", { p: m[1], px: m[2] });
    if ((m = w.match(/opposite sides differ by (\d+) %/)))
      return t("The photo is taken at an angle (opposite sides differ by {p} %): hold the phone flat, straight over the sheet.", { p: m[1] });
    return t(w);
  };
  const warnings = (st?.sheetWarn ?? []).map(sheetWarn);
  if (th?.touches) warnings.push(t("The thing touches the sheet's edge: move it to the middle of the sheet and take the photo again."));
  if (th && th.core < 0.3) warnings.push(t("The thing is hard to tell from the paper (pale or shiny): check the green line; more side light or a darker thing helps."));
  if (out && out.parallax > 1) warnings.push(t("Tall thing: its top edge looks up to {mm} mm further out than it is. Keep it under the lens and hold the phone higher.", { mm: f1(out.parallax) }));

  // drawing
  const fit = (cnv: HTMLCanvasElement, w: number, h: number) => {
    const cssW = cnv.parentElement?.clientWidth || 600, dpr = devicePixelRatio || 1;
    const s = Math.min((cssW * dpr) / w, 1400 / Math.max(w, h));
    cnv.width = Math.round(w * s);
    cnv.height = Math.round(h * s);
    return s;
  };
  const drawPhoto = (corners = st?.corners) => {
    const cnv = photo.current;
    if (!cnv || !st || !corners) return;
    const s = (scale.current.photo = fit(cnv, st.img.width, st.img.height));
    const ctx = cnv.getContext("2d")!;
    ctx.drawImage(st.imgCanvas, 0, 0, cnv.width, cnv.height);
    const c = corners.map((p) => [p[0] * s, p[1] * s]), lw = Math.max(2, cnv.width / 400);
    ctx.lineWidth = lw;
    ctx.strokeStyle = "#1f6feb";
    ctx.beginPath();
    c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    for (const p of c) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], lw * 5, 0, 2 * Math.PI);
      ctx.fillStyle = "rgba(31,111,235,0.35)";
      ctx.fill();
      ctx.stroke();
    }
  };
  useEffect(() => {
    drawPhoto();
    const cnv = sheet.current;
    if (!cnv || !st) return;
    const s = (scale.current.sheet = fit(cnv, st.warped.W, st.warped.H));
    const ctx = cnv.getContext("2d")!;
    ctx.drawImage(st.sheetCanvas, 0, 0, cnv.width, cnv.height);
    const lw = Math.max(2, cnv.width / 350);
    const poly = (pts: P[], color: string, dash: number[], width: number) => {
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0] * s, p[1] * s) : ctx.moveTo(p[0] * s, p[1] * s)));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    };
    st.things.forEach((x, i) => i !== sel && poly(x.contour, "rgba(80,80,80,0.8)", [lw * 2, lw * 2], lw * 0.7));
    if (out) {
      poly(out.o.pocket, "#d9822b", [lw * 3, lw * 2], lw);
      poly(out.o.traced, "#1a7f37", [], lw);
    }
  });

  const point = (cnv: HTMLCanvasElement, e: React.PointerEvent | React.MouseEvent): P => {
    const r = cnv.getBoundingClientRect();
    return [((e.clientX - r.left) * cnv.width) / r.width, ((e.clientY - r.top) * cnv.height) / r.height];
  };

  // the line for the proposer: the thing's box grown so its pocket gets the clearance chosen here
  const line = out
    ? `${(name.trim() || t("thing")).replace(/\s+/g, " ")} ${f1(up1(out.r.l + 2 * clr - POCKET_FIT))}x${f1(up1(out.r.w + 2 * clr - POCKET_FIT))}x${f1(Math.max(0.5, hgt))} x${Math.max(1, Math.round(+count) || 1)} precious`
    : "";

  const result = () => ({
    format: "gridfinity-trace/1",
    name: name.trim() || "thing",
    height: hgt,
    clearance: clr,
    outline_mm: out!.pocket,
    traced_mm: out!.traced,
    size_mm: [r2(out!.r.l), r2(out!.r.w)],
    angle_deg: r2(out!.r.angle),
    pocket_size_mm: [r2(out!.rp.l), r2(out!.rp.w)],
    sheet_mm: [out!.W, out!.H],
    frame: "mm on the sheet, x right, y up, seen from above; outline_mm = the pocket (traced + clearance)",
    source: { image: st!.file, px_per_mm: cv!.T.PXMM, corners_px: st!.corners.map((p) => p.map(r2)), refined: st!.refined, threshold, warnings },
    created: new Date().toISOString(),
  });
  // the outline kept on the server; the proposer's line names it (the box the server measured after turning it)
  const [shaping, setShaping] = useState(false);
  const useShape = async () => {
    if (!out) return;
    setShaping(true);
    try {
      const nm = (name.trim() || t("thing")).replace(/\s+/g, " ");
      const rec = await api.shape(out.pocket, Math.max(0.5, hgt), nm);
      onUse(`${nm} ${f1(rec.l)}x${f1(rec.w)}x${f1(rec.h)} x${Math.max(1, Math.round(+count) || 1)} shape:${rec.id}`);
    } catch (e) {
      setStatus(`${t("Something went wrong:")} ${(e as Error).message}`);
    } finally {
      setShaping(false);
    }
  };
  // the drawing is the sheet at 1:1: printed at 100 % the thing lies on its outline (a check before printing the bin);
  // the 100 mm bar says whether the printer scaled it
  const scaleBar = (H: number, nm: string) => {
    const x = 10, y = H - 8;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    return `  <g font-family="sans-serif" font-size="3" fill="#333">\n    <path d="M${x},${y} h100 M${x},${y - 2} v4 M${x + 100},${y - 2} v4" stroke="#333" stroke-width="0.3" fill="none"/>\n    <text x="${x}" y="${y - 3}">${esc(t("100 mm: print at 100 % and measure this bar; then lay the thing on its outline"))}</text>\n    <text x="${x}" y="${y + 5}">${esc(nm)} · ${esc(t("green: the thing, orange: the pocket"))}</text>\n  </g>\n`;
  };
  const base = () => (name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "thing") + "-outline";
  const svg = () => {
    const res = result();
    const [W, H] = res.sheet_mm;
    const path = (pts: P[]) => "M" + pts.map((p) => `${r2(p[0])},${r2(H - p[1])}`).join(" L") + " Z";
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">\n  <rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#999" stroke-width="0.3"/>\n  <path d="${path(res.traced_mm)}" fill="none" stroke="#1a7f37" stroke-width="0.3"/>\n  <path d="${path(res.outline_mm)}" fill="none" stroke="#d9822b" stroke-width="0.3" stroke-dasharray="1.5 1"/>\n${scaleBar(H, res.name)}</svg>\n`;
  };

  return createPortal(
    <div className="legal-backdrop" onClick={onClose}>
      <div className="trace-page" role="dialog" aria-label={t("Trace a thing on A4")} data-testid="trace-tool" onClick={(e) => e.stopPropagation()}>
        <button className="ghost small legal-close" onClick={onClose}>{t("Close")}</button>
        <h2>{t("Trace a thing on A4")}</h2>
        <p className="hint">{t("Lay the thing on a white A4 sheet on a darker table, take a photo from straight above (the whole sheet in the picture), and get its size for a fitted pocket bin.")}</p>
        <div className="row-btns">
          <label className={`primary small trace-pick ${!cv || busy ? "disabled" : ""}`}>
            {t("Take or choose a photo")}
            <input type="file" accept="image/*" capture="environment" hidden disabled={!cv || busy} onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadFile(f);
              e.target.value = "";
            }} />
          </label>
        </div>
        {status && <p className="hint" role="status" data-testid="trace-status">{t(status)}</p>}
        {warnings.length > 0 && <ul className="trace-warn">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        {st && (
          <div className="trace-grid">
            <div>
              <h4>{t("1. The sheet")}</h4>
              <p className="hint">{t("The blue dots should sit on the sheet's corners: drag them if they are off.")}</p>
              <canvas
                ref={photo}
                className="trace-canvas"
                onPointerDown={(e) => {
                  const p = point(e.currentTarget, e), s = scale.current.photo, hit = Math.max(24, e.currentTarget.width / 25);
                  let best = -1, bd = Infinity;
                  st.corners.forEach((c, i) => {
                    const d = Math.hypot(c[0] * s - p[0], c[1] * s - p[1]);
                    if (d < bd) (bd = d), (best = i);
                  });
                  if (bd <= hit) (drag.current = best), e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (drag.current < 0) return;
                  const p = point(e.currentTarget, e), s = scale.current.photo;
                  st.corners[drag.current] = [Math.min(st.img.width, Math.max(0, p[0] / s)), Math.min(st.img.height, Math.max(0, p[1] / s))];
                  drawPhoto();
                }}
                onPointerUp={() => {
                  if (drag.current < 0) return;
                  drag.current = -1;
                  setBusy(true);
                  void sheetFrom(st, st.corners.slice() as P[], true, true).finally(() => setBusy(false));
                }}
              />
            </div>
            <div>
              <h4>{t("2. The thing")}</h4>
              <p className="hint">{st.things.length > 1 ? t("{n} things found: the biggest is picked; click another to pick it.", { n: st.things.length }) : t("Green: the thing. Orange: its pocket with the clearance.")}</p>
              <canvas
                ref={sheet}
                className="trace-canvas"
                onClick={(e) => {
                  const p = point(e.currentTarget, e), s = scale.current.sheet, q: P = [p[0] / s, p[1] / s];
                  let best = 0, bd = Infinity;
                  st.things.forEach((x, i) => {
                    const d = Math.min(...x.contour.map((c) => Math.hypot(c[0] - q[0], c[1] - q[1])));
                    if (d < bd) (bd = d), (best = i);
                  });
                  setSel(best);
                }}
              />
              {out && <p className="trace-size" data-testid="trace-size">{t("Size {l} × {w} mm", { l: f1(out.r.l), w: f1(out.r.w) })}{clr > 0 ? ` · ${t("pocket {l} × {w} mm", { l: f1(out.rp.l), w: f1(out.rp.w) })}` : ""}</p>}
            </div>
          </div>
        )}
        {out && (
          <>
            <h4>{t("3. Height and name")}</h4>
            <div className="trace-form">
              <label>{t("Name")}<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
              <label>{t("Height (mm)")}<input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} /></label>
              <label>{t("How many")}<input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></label>
              <label>{t("Clearance (mm, each side)")}<input inputMode="decimal" value={clearance} onChange={(e) => setClearance(e.target.value)} /></label>
              <label className="wide">{t("Shadow filter")}<input type="range" min={0.12} max={0.6} step={0.02} value={threshold} onChange={(e) => setThreshold(+e.target.value)} />
                <small>{t("left: finds pale things; right: ignores darker shadows")}</small></label>
            </div>
            <p className="hint">{t("Shaped pocket: the bin gets pockets in the thing's own outline (orange). Rectangle: a box pocket round it.")}</p>
            <code className="trace-line" data-testid="trace-line">{line}</code>
            <div className="row-btns">
              <button className="primary small" disabled={shaping} onClick={() => void useShape()} data-testid="trace-shaped">{t("Shaped pocket bin")}</button>
              <button className="ghost small" onClick={() => onUse(line)}>{t("Rectangular pocket")}</button>
              <button className="ghost small" onClick={() => download(new Blob([JSON.stringify(result(), null, 1)], { type: "application/json" }), base() + ".json")}>{t("Outline (JSON)")}</button>
              <button className="ghost small" onClick={() => download(new Blob([svg()], { type: "image/svg+xml" }), base() + ".svg")}>{t("Check on paper, 1:1 (SVG)")}</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
