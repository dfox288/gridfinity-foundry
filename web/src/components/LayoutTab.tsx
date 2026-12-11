import { useEffect, useMemo, useRef, useState } from "react";
import { type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { api, bambuProject, ensureShapes, download, fileName, type BinFile, type ParamValue } from "../api";
import { grid, PITCH } from "../lib/grid";
import { usePlate } from "../lib/usePlate";
import { platePieces } from "../lib/platePieces";
import { cost, fmtGrams, fmtMoney, fmtTime, grams, heights, metres, pricePerKg, printMinutes, useVolumes } from "../lib/filament";
import { meshVolume } from "../lib/stl";
import { fill } from "../lib/fill";
import { drawerMapHtml } from "../lib/drawerMap";
import { EXAMPLES, exampleProject } from "../lib/examples";
import { DEFAULT_LAYOUT, loadProject, newId, project, toProject, useStore, value, type PartLine, type Placed } from "../store";
import { FURNITURE } from "../lib/furniture";
import { BaseplatePicker } from "./BaseplatePicker";
import { DrawerTabs } from "./DrawerTabs";
import { BAMBU, filamentName, filamentOptions } from "../lib/bambu";
import { Select } from "./Select";
import { BinMesh } from "./BinMesh";
import { ParamPanel } from "./ParamPanel";
import { PlateMesh, plateLayout } from "./PlateMesh";
import { useT } from "../lib/i18n";
import { uploadBins } from "../lib/upload";
import { addPart, PART_DEFAULT, partName, PartRows, PartsLibrary } from "./Parts";
import { PresetBar } from "./PresetBar";
import { PrinterPicker } from "./PrinterPicker";
import { fitView, Scene, type Controls } from "./Scene";
import { ViewButtons } from "./ViewButtons";
import { FindBin } from "./FindBin";
import { MOD, Shortcuts } from "./Shortcuts";
import { arrowAxes, baseFor, baseOf, floating, footing, layerOf, stackTop, type Box, type Cand, copySpot, type Edge, fits, fp, resizeBox, sameKindSized, snap, whole } from "../lib/placement";

const FLEX_FIT = 0.2;   // flex label press fit (mm, total): holds in every groove bin width
import { binColor, PLATE_DEFAULT } from "../lib/colors";
import { GridLines, PointerBridge, SelectionFrame } from "./SceneParts";
import { Library } from "./Library";
import { Inventory } from "./Inventory";
import { pack } from "../lib/pack";
import type { InvRow } from "../lib/inventory";
import { lidFile, lidLines, lidRise, SEAT, type Lid } from "../lib/lids";
import { LidPicker } from "./LidPicker";
import { cellBinEntry } from "../lib/cells";
import { pocketBinEntry } from "../lib/pockets";
import { BinProposer } from "./BinProposer";
import type { Proposal } from "../lib/proposer";

const FLAT_LID_MSG = "A flat lid carries no bin: only a stacking lid or hood does (change the lid in the bin card)";

export function LayoutTab() {
  const { schema, bins: library, layout, layoutPreset, theme, selected, also, drawers, active, set, setLayoutPlate, editBins, undo, redo, toast } = useStore();
  // every selected bin: the one in the card plus those added with Shift-click or ⌘A
  const group = selected ? [selected, ...also.filter((id) => id !== selected && layout.bins.some((b) => b.id === id))] : [];
  const multi = group.length > 1;
  const inGroup = (id: string) => group.includes(id);
  const removeGroup = () => (editBins((b) => b.filter((x) => !inGroup(x.id))), set({ selected: null }));
  // the library, plus the battery bins for any cell that saved layouts name (they are made on demand, not listed)
  const lib = useMemo(() => {
    const m = new Map(library.map((b) => [b.file, b]));
    for (const b of [...layout.bins, ...drawers.flatMap((d) => d.layout.bins)])
      if (!m.has(b.file)) {
        const e = cellBinEntry(b.file) ?? pocketBinEntry(b.file);
        if (e) m.set(b.file, e);
      }
    return m;
  }, [library, layout.bins, drawers]);
  const t = useT();
  const lang = useStore((s) => s.lang);
  const fn = (f: string) => filamentName(f, lang);
  const [saved, setSaved] = useState(() => JSON.stringify(toProject(DEFAULT_LAYOUT).drawers.map((d) => d.layout)));
  const [scope, setScope] = useState<"drawer" | "all">("drawer");
  const [showLabels, setShowLabels] = useState(true);
  const [armed, setArmed] = useState<string | null>(null);
  const [armedRot, setArmedRot] = useState<0 | 1>(0);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [drag, setDragState] = useState<{ id: string; dx: number; dy: number; x: number; y: number; rot: 0 | 1 } | null>(null);
  // the newest drag and resize also in refs: a quick release can come before React has rendered the last move
  const dragRef = useRef(drag);
  const setDrag = (v: typeof drag) => ((dragRef.current = v), setDragState(v));
  const [hoverBin, setHoverBin] = useState<string | null>(null);
  // a bin being resized by one of its edge handles: the box as it would become
  const [resize, setResizeState] = useState<{ id: string; edge: Edge; start: Box; box: Box } | null>(null);
  const resizeRef = useRef(resize);
  const setResize = (v: typeof resize) => ((resizeRef.current = v), setResizeState(v));
  const [hoverEdge, setHoverEdge] = useState<Edge | null>(null);
  // a finger on a bin, waiting to see whether it is a tap, a hold (pick it up) or the start of turning the view
  const press = useRef<{ id: string; at: [number, number]; timer: number } | null>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.at[0], e.clientY - p.at[1]) > 8) (clearTimeout(p.timer), (press.current = null));
    };
    const up = () => {
      const p = press.current;
      if (!p) return;
      clearTimeout(p.timer);
      press.current = null;
      set({ selected: p.id });   // a tap
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => (window.removeEventListener("pointermove", move), window.removeEventListener("pointerup", up), window.removeEventListener("pointercancel", up));
  }, [set]);
  const resized = useRef(false);   // the click that ends a resize is not a click on the empty plate
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);   // the bin's right-click menu, at the pointer
  const [help, setHelp] = useState(false);
  const [plan, setPlan] = useState(false);
  const [layer, setLayer] = useState(0);   // the layer being edited: 0 the floor, 1 bins standing on the floor's, …   // the flat plan view (orthographic, from above)
  const [planZoom, setPlanZoom] = useState(1.8);   // screen pixels per mm: labels fit their bins (plan), thin out when small
  // a right click opens the bin menu, a right drag pans the view: the menu waits for the button to come up (Linux and
  // macOS fire contextmenu on the way down, Windows on the way up) and opens only if the pointer stayed put
  const right = useRef<{ down?: [number, number]; up?: [number, number]; held: boolean; pending?: { x: number; y: number; id: string } }>({ held: false });
  const [showOptions, setShowOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const controls = useRef<Controls>(null);
  const toPlane = useRef<((x: number, y: number) => THREE.Vector3 | null) | null>(null);

  const v = (n: string) => value(layout.plate, schema, n);
  const g = useMemo(() => grid(v), [layout.plate, schema]); // eslint-disable-line react-hooks/exhaustive-deps
  const plate = usePlate(layout.plate, schema.length > 0);
  const n4 = (name: string) => (v(name) as number[] | undefined) ?? [0, 0, 0, 0];
  const ea = n4("edge_adjust"), wall = n4("plate_wall_thickness");
  const pl = useMemo(
    () => plateLayout(plate.segments, [-(g.origin[0] + ea[3] + wall[3]), -(g.origin[1] + ea[2] + wall[2])]),
    [plate.segments, g, ea[3], ea[2], wall[3], wall[2]], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const top = pl.box.isEmpty() ? 4.65 : pl.box.max.z;
  const size = v("plate_size") as number[];
  const bed = v("bed_size") as number[];

  const frameBox = useMemo(() => {
    const b = pl.box.isEmpty() ? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(g.cellsX * PITCH, g.cellsY * PITCH, 5)) : pl.box.clone();
    return b.expandByPoint(new THREE.Vector3(b.max.x, b.max.y, 60));
  }, [pl.box, g]);
  // refit when the drawer size changes, and again when the new plate's mesh arrives (its box is then the new size)
  const sizeKey = `${size?.[0]}x${size?.[1]}|${Math.round(frameBox.max.x - frameBox.min.x)}x${Math.round(frameBox.max.y - frameBox.min.y)}`;
  useEffect(() => {
    const t = setTimeout(() => fitView(controls.current, frameBox, "iso"), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizeKey, plate.segments.length > 0]);

  const armedInfo = armed ? lib.get(armed) : undefined;
  const ghost: Cand | null = drag
    ? (() => {
        const b = layout.bins.find((x) => x.id === drag.id);
        return b ? { file: b.file, x: drag.x, y: drag.y, rot: drag.rot, z: b.z } : null;
      })()
    : armedInfo && hover
      ? (() => {
          const [x, y] = snap(hover[0], hover[1], armedInfo, armedRot, g);
          return { file: armedInfo.file, x, y, rot: armedRot, z: layer };
        })()
      : null;
  const ghostOk = ghost ? fits(ghost, lib.get(ghost.file)!, g, layout.bins, lib, drag?.id) : false;

  // a new bin gets the lid it comes with (the cell bins: their hood), a copy the lid of its original
  const place = (c0: Cand & { lid?: Lid }) => {
    const c = { ...c0, z: c0.z ?? layer };
    const info = lib.get(c.file);
    if (!info || !fits(c, info, g, layout.bins, lib)) return false;
    const id = Math.random().toString(36).slice(2, 9);
    const lid = "lid" in c0 ? c0.lid : info.lid;
    editBins((b) => [...b, { id, ...c, z: c.z || undefined, ...(lid ? { lid } : {}) }]);
    set({ selected: id });
    return true;
  };

  // where each bin stands (mm above the floor bins' bottom): 0 on the floor, the tops of the bins below when stacked
  const bases = useMemo(() => new Map(layout.bins.map((b) => [b.id, baseOf(b, layout.bins, lib)])), [layout.bins, lib]);
  const baseOfId = (id?: string) => (id ? bases.get(id) ?? 0 : 0);
  const ghostBase = ghost && layerOf(ghost) > 0 ? baseFor(ghost, lib.get(ghost.file)!, layout.bins, lib, drag?.id) ?? layerFloor(layerOf(ghost)) : 0;
  // the usual height of a layer (the most common top of the bins below), for the pointer plane and unsupported ghosts
  function layerFloor(l: number) {
    if (l === 0) return 0;
    const tops = layout.bins.filter((b) => layerOf(b) === l - 1).map((b) => stackTop(b, layout.bins, lib));
    if (!tops.length) return 0;
    const count = new Map<number, number>();
    tops.forEach((t) => count.set(t, (count.get(t) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  const editFloor = layerFloor(layer);

  const centre = (b: { x: number; y: number; rot: 0 | 1 }, info: BinFile, base = 0) => {
    const [w, d] = fp(info, b.rot);
    return new THREE.Vector3((b.x + w / 2) * PITCH, (b.y + d / 2) * PITCH, top - SEAT + base);
  };

  const selNow = () => layout.bins.find((b) => b.id === selected);
  const turn = () => {
    if (armed) return setArmedRot(armedRot ? 0 : 1);
    if (multi && !drag) return toast(t("Turn one bin at a time"));
    if (drag) {
      // turn the bin in hand about its footprint's centre, kept on the grid
      const b = layout.bins.find((x) => x.id === drag.id);
      const info = b && lib.get(b.file);
      if (!info) return;
      const rot = (drag.rot ? 0 : 1) as 0 | 1;
      const [w0, d0] = fp(info, drag.rot);
      const [x, y] = snap((drag.x + w0 / 2) * PITCH, (drag.y + d0 / 2) * PITCH, info, rot, g);
      return setDrag({ ...drag, rot, x, y });
    }
    const sel = selNow();
    if (!sel) return;
    const c = { ...sel, rot: (sel.rot ? 0 : 1) as 0 | 1 };
    if (fits(c, lib.get(sel.file)!, g, layout.bins, lib, sel.id)) editBins((b) => b.map((x) => (x.id === sel.id ? c : x)));
    else toast(t("No room to turn it here"));
  };
  const copy = () => {
    const sel = selNow();
    if (!sel) return;
    const spot = copySpot(sel, lib.get(sel.file)!, g, layout.bins, lib);
    if (spot && place({ ...spot, lid: sel.lid })) return;
    toast(t("No free spot for a copy"));
  };

  // Shift-click (on a bin or its label) adds the bin to the selection or takes it out; read from the store, as the
  // click may come before this component has re-rendered with the last one
  const toggleSelect = (id: string) => {
    const st = useStore.getState();
    const now = st.selected ? [st.selected, ...st.also.filter((x) => x !== st.selected)] : [];
    const rest = now.filter((x) => x !== id);
    if (now.includes(id)) set({ selected: rest[rest.length - 1] ?? null, also: rest.slice(0, -1) });
    else set({ selected: id, also: now });
  };

  // for poking at it from the browser console and tests, like window.studio
  (window as unknown as { foundryControls: typeof controls }).foundryControls = controls;

  // a bin chosen elsewhere (search, Find, the menu) on another layer: go to its layer
  useEffect(() => {
    const b = layout.bins.find((x) => x.id === selected);
    if (b && layerOf(b) !== layer) setLayer(layerOf(b));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Iso, Top and Front leave the plan view (its camera cannot turn)
  const view = (v: "iso" | "top" | "front") => {
    if (plan) {
      pendingView.current = v;
      return setPlan(false);
    }
    fitView(controls.current, frameBox, v);
  };
  const pendingView = useRef<"iso" | "top" | "front" | null>(null);
  // a new camera brings new controls: frame the drawer once they are there
  useEffect(() => {
    const t = setTimeout(() => fitView(controls.current, frameBox, plan ? "top" : pendingView.current ?? "iso", false), 60);
    pendingView.current = null;
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  // inventory rows to bins: packed into the free cells of this drawer (one undo step), the rest handed back
  const invBins = (rows: InvRow[], taken: { x: number; y: number; w: number; d: number }[]) => {
    const fit = rows.map((r) => ({ ...r, h: maxU !== undefined && maxU >= 3 ? Math.min(r.h, maxU) : r.h }));
    const file = (r: InvRow) => `groove/print-bin-groove_hex-${r.w}x${r.d}x${r.h}.stl`;
    const known = fit.filter((r) => lib.has(file(r)));
    const res = pack(g.cellsX, g.cellsY, taken, known);
    const placed = res.placed.map((p) => ({ id: newId(), file: file(known[p.index]), x: p.x, y: p.y, rot: p.rot, label: known[p.index].item || undefined }));
    return { placed, left: [...res.left.map((i) => known[i]), ...fit.filter((r) => !lib.has(file(r)))] };
  };
  const placeInventory = (rows: InvRow[]) => {
    const taken = layout.bins.filter((b) => layerOf(b) === 0).flatMap((b) => {
      const i = lib.get(b.file);
      if (!i) return [];
      const [w, d] = fp(i, b.rot);
      return [{ x: b.x, y: b.y, w, d }];
    });
    const { placed, left } = invBins(rows, taken);
    if (placed.length) editBins((bs) => [...bs, ...placed]);
    toast(t("{n} bins placed", { n: placed.length }));
    return left;
  };
  const inventoryDrawer = (rows: InvRow[]) => {
    const { placed, left } = invBins(rows, []);
    if (!placed.length) return left;
    const pr = project();
    const cur = pr.drawers[pr.active];
    pr.drawers.push({
      id: newId(),
      name: `${t("Drawer")} ${pr.drawers.length + 1}`,
      furniture: cur.furniture,
      layout: { ...DEFAULT_LAYOUT, plate: { ...cur.layout.plate }, plateFilament: cur.layout.plateFilament, height: cur.layout.height, bins: placed },
    });
    loadProject({ ...pr, active: pr.drawers.length - 1 });
    toast(t("{n} bins placed", { n: placed.length }));
    return left;
  };

  // a bin proposal (BinProposer): its bins packed into the free cells of this drawer (one undo step), labelled, with
  // their lids; a divided bin's dividers go to the print list
  const placeProposal = (p: Proposal, label: string) => {
    const file = p.files[0].file;
    const info = lib.get(file) ?? cellBinEntry(file) ?? pocketBinEntry(file);
    if (!info) return toast(t("There is no bin of that size"));
    if (!library.some((b) => b.file === file)) set({ bins: [...useStore.getState().bins, info] });
    const taken = layout.bins.filter((b) => layerOf(b) === 0).flatMap((b) => {
      const i = lib.get(b.file);
      if (!i) return [];
      const [w, d] = fp(i, b.rot);
      return [{ x: b.x, y: b.y, w, d }];
    });
    const res = pack(g.cellsX, g.cellsY, taken, Array.from({ length: p.bins }, () => ({ w: info.w, d: info.d })));
    const lid: Lid | undefined = p.hood ? { style: "flat", hood: p.hood } : p.lid ? { style: "flat" } : undefined;
    const placed = res.placed.map((q) => ({ id: newId(), file, x: q.x, y: q.y, rot: q.rot, label: label || undefined, ...(lid ? { lid } : {}) }));
    if (placed.length) editBins((bs) => [...bs, ...placed]);
    const div = p.files.find((f) => f.file.startsWith("dividers/"));
    if (div && placed.length) setParts(addPart(parts, div.file, div.count));
    toast(res.left.length ? t("{n} bins placed, {m} did not fit in this drawer", { n: placed.length, m: res.left.length }) : t("{n} bins placed", { n: placed.length }));
  };

  // the camera onto one bin (double-click, F), keeping the current viewing direction
  const frameBin = (b: Placed) => {
    const info = lib.get(b.file);
    const c = controls.current;
    if (!info || !c) return;
    const [w, d] = fp(info, b.rot);
    const z0 = top - SEAT + baseOfId(b.id);
    const box = new THREE.Box3(new THREE.Vector3(b.x * PITCH, b.y * PITCH, z0), new THREE.Vector3((b.x + w) * PITCH, (b.y + d) * PITCH, z0 + 7 * info.h + 4));
    // padding in world units: room around the bin, more on the right where the panels float over the view
    const m = Math.max(w, d) * PITCH;
    void c.fitToBox(box, true, { paddingTop: m * 0.8, paddingBottom: m * 0.8, paddingLeft: m * 0.8, paddingRight: m * 1.6 });
  };

  // the pointer says what a click does: grab a bin, grabbing while dragging, place while a size is armed
  useEffect(() => {
    const edgeCur = (e: Edge | null) => (e === "e" || e === "w" ? "ew-resize" : e ? "ns-resize" : "");
    const cur = resize ? edgeCur(resize.edge) : drag ? "grabbing" : armed ? "crosshair" : hoverEdge ? edgeCur(hoverEdge) : hoverBin ? "grab" : "";
    document.body.style.cursor = cur;
    return () => {
      document.body.style.cursor = "";
    };
  }, [drag, armed, hoverBin, resize, hoverEdge]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, select, textarea")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") return e.preventDefault(), e.shiftKey ? redo() : undo();
      if (mod && e.key.toLowerCase() === "y") return e.preventDefault(), redo();
      if (e.key === "4") return setPlan((p) => !p);
      if (e.key === "1" || e.key === "2" || e.key === "3") return view((["iso", "top", "front"] as const)[+e.key - 1]);
      if (e.key === "?") return setHelp((h) => !h);
      if (e.key === "Escape" && (menu || help)) return setMenu(null), setHelp(false);
      if (e.key === "Escape") return setArmed(null), set({ selected: null });
      if (mod && e.key.toLowerCase() === "a" && layout.bins.length) {
        e.preventDefault();
        const ids = layout.bins.filter((b) => layerOf(b) === layer).map((b) => b.id);
        if (!ids.length) return;
        return set({ selected: ids[ids.length - 1], also: ids.slice(0, -1) });
      }
      const sel = layout.bins.find((b) => b.id === selected);
      if (e.key === "r" || e.key === "R") return turn();
      if (!sel) return;
      if ((e.key === "f" || e.key === "F") && !mod) return frameBin(sel);
      if (e.key === "Delete" || e.key === "Backspace") return e.preventDefault(), removeGroup();
      const info = lib.get(sel.file)!;
      const step = whole(info) ? 1 : 0.5;
      // arrows move along the grid axis nearest to what is up and right on the screen, so they follow the camera
      const cam = controls.current?.camera;
      const dir = new THREE.Vector3();
      cam?.getWorldDirection(dir);
      if (Math.hypot(dir.x, dir.y) < 0.2 && cam) dir.set(0, 1, 0).applyQuaternion(cam.quaternion);   // looking down: its up
      const axes: Record<string, [number, number]> = cam ? arrowAxes(dir.x, dir.y) : arrowAxes(0, 1);
      const mv: Record<string, [number, number]> = Object.fromEntries(Object.entries(axes).map(([k, [x, y]]) => [k, [x * step, y * step]]));
      if (mv[e.key] && multi) {
        // the group moves together, half a cell if any of them is a half bin, or not at all
        e.preventDefault();
        const half = group.some((id) => {
          const b = layout.bins.find((x) => x.id === id);
          return b && !whole(lib.get(b.file)!);
        });
        const unit = half ? 0.5 : 1;
        const [dx, dy] = [Math.sign(mv[e.key][0]) * unit, Math.sign(mv[e.key][1]) * unit];
        const others = layout.bins.filter((b) => !inGroup(b.id));
        const moved = layout.bins.filter((b) => inGroup(b.id)).map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
        if (moved.every((m) => fits(m, lib.get(m.file)!, g, others, lib))) editBins((bs) => bs.map((b) => moved.find((m) => m.id === b.id) ?? b));
        return;
      }
      if (mv[e.key]) {
        e.preventDefault();
        const c = { ...sel, x: sel.x + mv[e.key][0], y: sel.y + mv[e.key][1] };
        if (fits(c, info, g, layout.bins, lib, sel.id)) editBins((b) => b.map((x) => (x.id === sel.id ? c : x)));
      }
      if (mod && e.key.toLowerCase() === "d") return e.preventDefault(), copy();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const r = right.current;
    const down = (e: PointerEvent) => {
      if (e.button === 2) Object.assign(r, { down: [e.clientX, e.clientY], held: true, pending: undefined });
      if (!(e.target instanceof Element && e.target.closest(".ctx-menu"))) setMenu(null);
    };
    const up = (e: PointerEvent) => {
      if (e.button !== 2) return;
      Object.assign(r, { up: [e.clientX, e.clientY], held: false });
      if (r.pending && r.down && Math.hypot(e.clientX - r.down[0], e.clientY - r.down[1]) <= 5) openMenu(r.pending);
      r.pending = undefined;
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    return () => (window.removeEventListener("pointerdown", down, true), window.removeEventListener("pointerup", up, true));
  }, []);

  function openMenu(at: { x: number; y: number; id: string }) {
    const st = useStore.getState();
    if (st.selected !== at.id && !st.also.includes(at.id)) set({ selected: at.id });
    setMenu({ x: at.x, y: at.y });
  }

  // the bin a resize would give: the library's bin of that size (same system, kind, height), whether it fits there
  const resizeOutcome = (r: typeof resize) => {
    if (!r) return null;
    const b = layout.bins.find((x) => x.id === r.id);
    const info = b && lib.get(b.file);
    if (!b || !info) return null;
    const hit = sameKindSized(library, info, r.box.w, r.box.d);
    const c = hit ? { file: hit.file.file, x: r.box.x, y: r.box.y, rot: hit.rot, z: b.z } : null;
    return { b, hit, c, ok: !!c && !!hit && fits(c, hit.file, g, layout.bins, lib, b.id) };
  };
  const resizeTo = resizeOutcome(resize);
  useEffect(() => {
    if (!resize) return;
    const up = () => {
      const r = resizeOutcome(resizeRef.current);
      const same = r && r.c && r.c.file === r.b.file && r.c.x === r.b.x && r.c.y === r.b.y && r.c.rot === r.b.rot;
      if (r && r.c && r.ok && !same) editBins((bs) => bs.map((x) => (x.id === r.b.id ? { ...x, ...r.c! } : x)));
      else if (r && !same) toast(t(r.hit ? "No room for that size here" : "There is no bin of that size"));
      setResize(null);
      resized.current = true;
      setTimeout(() => (resized.current = false), 0);
      if (controls.current) controls.current.enabled = true;
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  });

  // finish a drag anywhere
  useEffect(() => {
    if (!drag) return;
    const up = () => {
      const dr = dragRef.current ?? drag;
      const b = layout.bins.find((x) => x.id === dr.id);
      if (b && (b.x !== dr.x || b.y !== dr.y || b.rot !== dr.rot)) {
        const c = { ...b, x: dr.x, y: dr.y, rot: dr.rot };
        if (fits(c, lib.get(b.file)!, g, layout.bins, lib, b.id)) editBins((bs) => bs.map((x) => (x.id === b.id ? c : x)));
        else toast(t("No room there"));
      }
      setDrag(null);
      if (controls.current) controls.current.enabled = true;
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [drag, layout.bins, lib, g, editBins]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPlaneMove = (e: ThreeEvent<PointerEvent>) => {
    if (resize) {
      const r = resizeRef.current ?? resize;
      const box = resizeBox(r.start, r.edge, e.point.x / PITCH, e.point.y / PITCH, g.cellsX, g.cellsY);
      if (box.x !== r.box.x || box.y !== r.box.y || box.w !== r.box.w || box.d !== r.box.d) setResize({ ...r, box });
      return;
    }
    const dr = dragRef.current ?? drag;
    if (dr) {
      const b = layout.bins.find((x) => x.id === dr.id)!;
      const info = lib.get(b.file)!;
      const [x, y] = snap(e.point.x - dr.dx, e.point.y - dr.dy, info, dr.rot, g);
      if (x !== dr.x || y !== dr.y) setDrag({ ...dr, x, y });
    } else setHover([e.point.x, e.point.y]);
  };

  // bill of materials
  const exportBambu = async (split: boolean) => {
                setBusy(true);
                try {
                  const name = layoutPreset ?? "layout";
                  const r = await bambuProject({
                    name,
                    split,
                    printer: useStore.getState().printer,
                    bins: bom.map(({ file, count, filament, color }) => ({ file, count, filament: fn(filament || "Filament"), color })),
                    parts: [...allParts, ...lids].map((p) => ({ file: p.file, count: p.count, filament: fn(p.filament[0]), color: p.filament[1] })),
                    plate: null,
                    plates: plates.map((pl) => ({ ...pl, filament: fn(pl.filament) })),
                    labels: engraved.map((l) => ({ ...l, filament: fn(labelFilament[0]), color: labelFilament[1] })),
                  });
                  download(r.blob, fileName(layoutPreset, "layout", split ? "zip" : "3mf", split ? "bambu-plates" : ""));
                  toast(t("Bambu Studio project: {n} plates", { n: r.plates }));
                } catch (e) {
                  toast((e as Error).message, "error");
                } finally {
                  setBusy(false);
                }
  };

  // bill of materials: per bin file and colour
  // the drawers the print list and the downloads cover: this one, or all of the project
  const inScope = useMemo(
    () => (scope === "all" ? project().drawers : [{ ...drawers[active], layout }]),
    [scope, drawers, active, layout], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const bom = useMemo(() => {
    const m = new Map<string, { file: string; count: number; info?: BinFile; color: string; filament: string; labels: string[] }>();
    for (const d of inScope)
      for (const b of d.layout.bins) {
        const info = lib.get(b.file);
        const [color, filament] = binColor(b, info, d.layout.colorMode);
        const k = `${b.file}|${color}`;
        const e = m.get(k) ?? { file: b.file, count: 0, info, color, filament, labels: [] };
        e.count++;
        if (b.label) e.labels.push(b.label);
        m.set(k, e);
      }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [inScope, lib]);
  const allParts = useMemo(() => {
    const m = new Map<string, PartLine>();
    for (const d of inScope)
      for (const p of d.layout.parts ?? []) {
        const k = `${p.file}|${p.filament[0]}`;
        const e = m.get(k);
        m.set(k, e ? { ...e, count: e.count + p.count } : { ...p });
      }
    return [...m.values()];
  }, [inScope]);
  // the lids on the bins: one line per lid file and filament, printed in the bin's filament
  const lids = useMemo(
    () =>
      lidLines(inScope.flatMap((d) => d.layout.bins.map((b) => {
        const info = lib.get(b.file);
        const [color, filament] = binColor(b, info, d.layout.colorMode);
        return { lid: b.lid, info, color: filament ? color : PART_DEFAULT[1], filament: filament || PART_DEFAULT[0] };
      }))),
    [inScope, lib],
  );
  const [showLids, setShowLids] = useState(true);
  // engraved flex labels for the labelled flex bins: one each, text as on the bin (fit 0.2: holds in every width)
  const [engrave, setEngrave] = useState(true);
  const [price, setPrice] = useState(() => String(pricePerKg()));
  const engraved = useMemo(() => {
    const m = new Map<string, { w: number; fit: number; text: string; count: number }>();
    if (!engrave) return [];
    for (const d of inScope)
      for (const b of d.layout.bins) {
        const info = lib.get(b.file);
        if (!b.label || info?.system !== "groove") continue;
        const fit = FLEX_FIT;
        const k = `${info.w}|${fit}|${b.label}`;
        const e = m.get(k);
        m.set(k, e ? { ...e, count: e.count + 1 } : { w: info.w, fit, text: b.label, count: 1 });
      }
    return [...m.values()];
  }, [inScope, lib, engrave]);
  const labelFilament = PART_DEFAULT;
  const plates = inScope.map((d) => ({
    params: d.layout.plate as Record<string, ParamValue>,
    filament: (d.layout.plateFilament ?? PLATE_DEFAULT)[0],
    color: (d.layout.plateFilament ?? PLATE_DEFAULT)[1],
    label: inScope.length > 1 ? d.name : "",
  }));
  // filament estimate (solid volume -> grams); the baseplates of other drawers scale with their area from this one's
  const flexLabelFile = (w: number) => `labels/flex/print-flex-label-${w}_fit${FLEX_FIT}.stl`;
  const vols = useVolumes([...bom.map((b) => b.file), ...allParts.map((p) => p.file), ...lids.map((l) => l.file), ...engraved.map((l) => flexLabelFile(l.w))]);
  const plateVol = useMemo(() => plate.segments.reduce((a, sg) => a + meshVolume(sg.pos), 0), [plate.segments]);
  const area = (pl: Record<string, ParamValue>) => {
    const sz = (pl.plate_size as number[] | undefined) ?? size ?? [0, 0];
    return (sz[0] ?? 0) * (sz[1] ?? 0);
  };
  const plateGrams = (d: (typeof inScope)[number]) => {
    const own = area(layout.plate);
    if (!plateVol || !own) return 0;
    return grams((plateVol * area(d.layout.plate)) / own, (d.layout.plateFilament ?? PLATE_DEFAULT)[0]);
  };
  // drawer height check: a bin's top over the drawer floor = the plate's top - the seat + the bin's own height
  // (and its lids: a lid adds its height over the bin's rim)
  const lidOf = (b: Placed) => {
    const i = b.lid && lib.get(b.file);
    return i && b.lid ? lidFile(i, b.lid) : null;
  };
  useVolumes(layout.bins.flatMap((b) => [b.file, lidOf(b) ?? []].flat()));   // fills `heights` for this drawer's bins
  const topOf = (b: Placed) => {
    if (!heights.has(b.file)) return null;
    const lf = lidOf(b);
    return top - SEAT + baseOfId(b.id) + heights.get(b.file)! + (lf && heights.has(lf) ? lidRise(heights.get(lf)!) : 0);
  };
  const tooTall = layout.height
    ? layout.bins.filter((b) => {
        const z = topOf(b);
        return z !== null && z > layout.height! + 0.01;
      })
    : [];
  const tallest = Math.max(0, ...layout.bins.map((b) => topOf(b) ?? 0));
  // stacked bins that stand on a flat lid or flat hood (it carries nothing)
  const onFlat = (bins: Placed[]) => bins.filter((b) => layerOf(b) > 0 && lib.has(b.file) && footing(b, lib.get(b.file)!, bins, lib, b.id) === "flat-lid");
  const floats = floating(layout.bins, lib);
  const flatFloats = onFlat(layout.bins).length;
  // the tallest bin height (units) that fits under the drawer: 7 mm per unit plus the stacking lip, measured from a mesh
  const lip = (() => {
    for (const b of layout.bins) {
      const i = lib.get(b.file);
      if (i && heights.has(b.file)) return heights.get(b.file)! - 7 * i.h;
    }
    return 3.75;   // a 6U bin is 45.75 mm
  })();
  const maxU = layout.height ? Math.floor((layout.height - (top - SEAT) - editFloor - lip + 0.01) / 7) : undefined;   // on the layer being edited
  const est = (() => {
    let g = 0, mm3 = 0, missing = 0;
    const add = (file: string, count: number, filament?: string) => {
      const v = vols.get(file);
      if (v === undefined) return void missing++;
      g += grams(v, filament) * count;
      mm3 += v * count;
    };
    bom.forEach((b) => add(b.file, b.count, b.filament));
    allParts.forEach((p) => add(p.file, p.count, p.filament[0]));
    lids.forEach((p) => add(p.file, p.count, p.filament[0]));
    engraved.forEach((l) => add(flexLabelFile(l.w), l.count, labelFilament[0]));
    const own = area(layout.plate);
    for (const d of inScope) {
      if (!plateVol || !own) { missing++; continue; }
      const v = (plateVol * area(d.layout.plate)) / own;
      g += grams(v, (d.layout.plateFilament ?? PLATE_DEFAULT)[0]);
      mm3 += v;
    }
    // plates for the time: one per colour of the bins and parts (they pack onto few plates), plus every baseplate piece
    // of every drawer in scope, each by its own plate (the one on screen as rendered, the others as rendered before or
    // estimated from their size)
    const colours = new Set([...bom.map((b) => b.color), ...allParts.map((p) => p.filament[1]), ...lids.map((l) => l.filament[1]), ...(engraved.length ? [labelFilament[1]] : [])]);
    const pieces = inScope.reduce((n, d) => n + platePieces(d.layout.plate, (k) => value(d.layout.plate, schema, k)), 0);
    const plates = colours.size + pieces;
    return { g, m: metres(mm3), missing, min: printMinutes(mm3, plates), plates };
  })(); // cheap; recomputed each render so newly arrived volumes show
  const zipBins = useMemo(() => {
    const m = new Map<string, number>();
    bom.forEach((r) => m.set(r.file, (m.get(r.file) ?? 0) + r.count));
    return [...m.entries()].map(([file, count]) => ({ file, count }));
  }, [bom]);
  // the zip's parts: the loose parts as they are, then the lids on bins (one count per lid file, whatever the filament)
  const zipParts = useMemo(() => {
    const m = new Map<string, number>();
    lids.forEach((p) => m.set(p.file, (m.get(p.file) ?? 0) + p.count));
    return [...allParts.map((p) => ({ file: p.file, count: p.count })), ...[...m.entries()].map(([file, count]) => ({ file, count }))];
  }, [allParts, lids]);
  const [material, setMaterial] = useState("PLA Basic");
  const partLib = useMemo(() => library.filter((b) => b.type !== "bin"), [library]);
  const parts = layout.parts ?? [];
  const setParts = (lines: typeof parts) => set({ layout: { ...useStore.getState().layout, parts: lines } });
  // quick adds from the bin card: a divider per joint between cells (rib bins), the flex label of the bin's width
  const addDividers = () => {
    if (!selInfo) return;
    const joints = Math.max(0, Math.floor(selInfo.w - 1 + 1e-9));
    const div = partLib.find((p) => p.category === "Divider" && p.d === selInfo.d && p.h === selInfo.h);
    if (!joints || !div) return toast(t(joints ? "No divider for this size" : "A 1-cell bin has no joint for a divider"));
    setParts(addPart(parts, div.file, joints));
    toast(t(joints > 1 ? "{n} dividers {d}×{h}U added" : "1 divider {d}×{h}U added", { n: joints, d: selInfo.d, h: selInfo.h }));
  };
  const addLabel = () => {
    if (!selInfo) return;
    if (selInfo.system !== "groove") return toast(t("Click labels (Cullenect) come from MakerWorld (model 446624)"));
    const lab = partLib.find((p) => p.category === "Flex label" && p.w === selInfo.w && (p.fit ?? FLEX_FIT) === FLEX_FIT);
    if (!lab) return toast(t("No flex label for this width"));
    setParts(addPart(parts, lab.file));
    toast(t("Flex label {w} added", { w: selInfo.w }));
  };
  // lids on the selected bins (those of a size that has lids): drawn seated, printed with them
  const hasLid = (b: Placed) => {
    const i = lib.get(b.file);
    return !!i && lib.has(lidFile(i, { style: "flat" }));
  };
  const setLid = (lid: Lid | undefined) => {
    if (!group.some((id) => hasLid(layout.bins.find((b) => b.id === id)!))) return toast(t("No lid for this size"));
    const next = layout.bins.map((b) => (inGroup(b.id) && hasLid(b) ? { ...b, lid } : b));
    editBins(() => next);
    if (lid?.style === "flat" && onFlat(next).length) toast(t(FLAT_LID_MSG));
  };
  const addLid = () => {   // the menu's "+ Lid": the flat lid on every selected bin that has none
    const bare = group.map((id) => layout.bins.find((b) => b.id === id)!).filter((b) => b && !b.lid && hasLid(b));
    if (!bare.length) return toast(t(group.some((id) => layout.bins.find((b) => b.id === id)?.lid) ? "It has a lid already: change it in the bin card" : "No lid for this size"));
    const next = layout.bins.map((b) => (bare.includes(b) ? { ...b, lid: { style: "flat" as const } } : b));
    editBins(() => next);
    toast(t(onFlat(next).length ? FLAT_LID_MSG : "Flat lid put on; change it in the bin card"));
  };
  const used = layout.bins.filter((b) => layerOf(b) === 0).reduce((a, b) => {
    const i = lib.get(b.file);
    return a + (i ? i.w * i.d : 0);
  }, 0);
  const lidMesh = (b: Placed) => {
    const f = showLids ? lidOf(b) : null;
    return f && b.lid ? { file: f, lid: b.lid } : undefined;
  };
  const sel = layout.bins.find((b) => b.id === selected);
  const selInfo = sel ? lib.get(sel.file) : undefined;
  // what a bin is, under its size: label system and walls, or for the cell bins their name
  const kindOf = (i: BinFile) => (i.system === "batteries" ? `${t("batteries")} · ${i.name ?? ""}` : `${t(i.system ?? "")} · ${t(i.kind ?? "")}`);
  const dirty = JSON.stringify(project().drawers.map((d) => d.layout)) !== saved;

  return (
    <div className="workspace">
      <aside className="sidebar">
        <PresetBar<unknown>
          kind="layout"
          current={layoutPreset}
          dirty={dirty}
          getData={() => project()}
          onLoad={async (name, data) => {
            const pr = toProject(data);
            await ensureShapes(pr);
            loadProject(pr);
            set({ layoutPreset: name });
            setSaved(JSON.stringify(pr.drawers.map((d) => d.layout)));
          }}
          onNew={() => {
            const pr = toProject(DEFAULT_LAYOUT);
            loadProject(pr);
            set({ layoutPreset: null });
            setSaved(JSON.stringify(pr.drawers.map((d) => d.layout)));
          }}
        />
        <div className="card drawer">
          <h3>{t("Drawer")}</h3>
          <div className="furniture">
            <BaseplatePicker
              drawer={drawers[active]}
              plate={layout.plate}
              onPick={(p) => {
                const pr = project();
                const d = pr.drawers[pr.active];
                pr.drawers[pr.active] = { ...d, furniture: p.furniture, plateFrom: p.plateFrom, plateFromData: p.plateFromData, layout: { ...d.layout, plate: p.plate } };
                loadProject(pr);
              }}
            />
            {(() => {
              const f = FURNITURE.find((x) => x.id === drawers[active]?.furniture);
              if (!f || f.drawers < 2 || drawers.length >= f.drawers) return null;
              return (
                <button
                  className="ghost small"
                  onClick={() => {
                    const pr = project();
                    const cur = pr.drawers[pr.active];
                    const short = f.name.replace(/,.*/, "");
                    pr.drawers[pr.active] = { ...cur, name: `${short} 1` };
                    for (let i = pr.drawers.length; i < f.drawers; i++)
                      pr.drawers.push({ id: newId(), name: `${short} ${i + 1}`, furniture: f.id, plateFrom: cur.plateFrom, plateFromData: cur.plateFromData, layout: { ...DEFAULT_LAYOUT, plate: { ...cur.layout.plate }, plateFilament: cur.layout.plateFilament } });
                    loadProject(pr);
                  }}
                >
                  {t("Set up all {n} drawers", { n: f.drawers })}
                </button>
              );
            })()}
          </div>
          <div className="drawer-row">
            <label>
              <span>{t("Width")}</span>
              <input type="number" value={size?.[0] ?? 0} onChange={(e) => setLayoutPlate("plate_size", [+e.target.value, size[1]])} />
            </label>
            <span className="x">×</span>
            <label>
              <span>{t("Depth")}</span>
              <input type="number" value={size?.[1] ?? 0} onChange={(e) => setLayoutPlate("plate_size", [size[0], +e.target.value])} />
            </label>
            <span className="unit">mm</span>
          </div>
          <div className="drawer-row">
            <label title={t("Inside, from the drawer floor to what is above it; bins that stick out are marked")}>
              <span>{t("Height (optional)")}</span>
              <input
                type="number"
                placeholder="–"
                value={layout.height ?? ""}
                onChange={(e) => set({ layout: { ...layout, height: e.target.value === "" || +e.target.value <= 0 ? undefined : +e.target.value } })}
              />
            </label>
            <span className="unit">mm</span>
            <span className={`height-note ${tooTall.length ? "bad" : ""}`}>
              {layout.bins.length > 0 && tallest > 0 &&
                (tooTall.length
                  ? t("{n} too tall · tallest {h} mm", { n: tooTall.length, h: tallest.toFixed(0) })
                  : t("tallest bin {h} mm", { h: tallest.toFixed(0) }))}
            </span>
          </div>
          <PrinterPicker />
          <div className="drawer-row">
            <label>
              <span>{t("Print bed")}</span>
              <input type="number" value={bed?.[0] ?? 0} onChange={(e) => setLayoutPlate("bed_size", [+e.target.value, bed[1]])} />
            </label>
            <span className="x">×</span>
            <label>
              <span>&nbsp;</span>
              <input type="number" value={bed?.[1] ?? 0} onChange={(e) => setLayoutPlate("bed_size", [bed[0], +e.target.value])} />
            </label>
            <span className="unit">mm</span>
          </div>
          <p className="hint">
            {t("{x} × {y} cells · {n} plate pieces · {p}% filled", { x: g.cellsX, y: g.cellsY, n: plate.segments.length || "–", p: Math.round((used / Math.max(1, g.cellsX * g.cellsY)) * 100) })}
            {floats.length > flatFloats && <span className="bad"> · {t("{n} stacked bins have no level footing", { n: floats.length - flatFloats })}</span>}
            {flatFloats > 0 && <span className="bad"> · {t("{n} stacked bins stand on a flat lid", { n: flatFloats })}</span>}
          </p>
          <div className="row-btns">
            <button className="ghost small" onClick={() => setShowOptions(!showOptions)}>{t(showOptions ? "Hide plate options" : "All plate options")}</button>
            <button
              className="ghost small"
              onClick={() => {
                const d = drawers[active];
                const f = FURNITURE.find((x) => x.id === d?.furniture);
                set({ plate: { ...layout.plate }, platePreset: d?.plateFrom ?? (f ? t(f.name) : null), plateSaved: d?.plateFrom ? d.plateFromData ?? "{}" : JSON.stringify(layout.plate), tab: "plate" });
              }}
            >
              {t("Edit on the Baseplate tab →")}
            </button>
          </div>
        </div>
        {showOptions && <ParamPanel schema={schema} over={layout.plate} onChange={setLayoutPlate} hide={["plate_size", "bed_size"]} />}
        <div className="card">
          <h3>{t("Bins")}</h3>
          <Library
            maxU={maxU}
            armed={armed}
            onArm={(f) => (setArmed(f), set({ selected: null }))}
            onFill={(cands, max) => {
              if (layer > 0) return toast(t("Fill gaps fills the floor: switch to it"));
              const taken = layout.bins.filter((b) => layerOf(b) === 0).flatMap((b) => {
                const i = lib.get(b.file);
                if (!i) return [];
                const [w, d] = fp(i, b.rot);
                return [{ x: b.x, y: b.y, w, d }];
              });
              const add = fill(g.cellsX, g.cellsY, taken, cands, max);
              if (!add.length) return toast(t("No free spot for these bins"));
              editBins((b) => [...b, ...add.map((a) => ({ id: newId(), ...a }))]);
              set({ selected: null });
              toast(t("Added {n} bins (undo takes them back)", { n: add.length }));
            }}
          />
        </div>
        <div className="card">
          <h3>{t("From your inventory")}</h3>
          <Inventory onPlace={placeInventory} onNewDrawer={inventoryDrawer} />
        </div>
        <div className="card">
          <h3>{t("Bins for your things")}</h3>
          <BinProposer onPlace={placeProposal} />
        </div>
        <div className="card">
          <h3>{t("Lids, dividers & labels")}</h3>
          <PartsLibrary parts={partLib} onAdd={(f) => setParts(addPart(parts, f))} />
        </div>
      </aside>
      <main
        className={`stage ${armed ? "placing" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          const p = toPlane.current?.(e.clientX, e.clientY);
          if (p) setHover([p.x, p.y]);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) {
            // STL files dropped on the plate: upload them, put the first one where it was dropped
            const p = toPlane.current?.(e.clientX, e.clientY);
            uploadBins(e.dataTransfer.files).then((added) => {
              const b = added[0];
              if (!b || !p) return;
              const [x, y] = snap(p.x, p.y, b, 0, g);
              const id = Math.random().toString(36).slice(2, 9);
              const c = { file: b.file, x, y, rot: 0 as const };
              if (fits(c, b, g, useStore.getState().layout.bins, new Map([...lib, [b.file, b]]))) {
                editBins((bs) => [...bs, { id, ...c }]);
                set({ selected: id });
              }
            });
            return;
          }
          const f = e.dataTransfer.getData("text/bin") || armed;
          const p = toPlane.current?.(e.clientX, e.clientY);
          const info = f ? lib.get(f) : undefined;
          if (p && info) {
            const [x, y] = snap(p.x, p.y, info, armedRot, g);
            if (!place({ file: info.file, x, y, rot: armedRot })) toast(t("No room there"));
          }
          setArmed(null);
        }}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Scene theme={theme} controlsRef={controls} plan={plan} onZoom={setPlanZoom} onPointerMissed={() => !armed && !resized.current && set({ selected: null })}>
          <PointerBridge z={top + editFloor} onReady={(f) => (toPlane.current = f)} />
          {plate.segments.length > 0 && <PlateMesh segments={plate.segments} layout={pl} colorParts={false} hover={false} baseColor={(layout.plateFilament ?? PLATE_DEFAULT)[1]} />}
          <GridLines g={g} z={top + 0.05} dark={theme === "dark"} />
          <mesh
            position={[(g.cellsX * PITCH) / 2, (g.cellsY * PITCH) / 2, top + editFloor]}   // the pointer meets the layer being edited
            onPointerMove={onPlaneMove}
            onPointerOut={() => setHover(null)}
            onClick={(e) => {
              if (drag || resized.current) return;
              if (!armedInfo) return set({ selected: null });   // a click on the empty plate deselects
              e.stopPropagation();
              const [x, y] = snap(e.point.x, e.point.y, armedInfo, armedRot, g);
              const c = { file: armedInfo.file, x, y, rot: armedRot, z: layer };
              if (!place(c)) {
                const why = layer > 0 ? footing(c, armedInfo, layout.bins, lib) : 0;
                toast(t(why === "flat-lid" ? FLAT_LID_MSG : why === "level" ? "No level footing here: a stacked bin needs bins of equal height under all of it" : "No room there"));
              }
              if (!e.shiftKey) setArmed(null);
            }}
          >
            <planeGeometry args={[g.cellsX * PITCH + 400, g.cellsY * PITCH + 400]} />
            <meshBasicMaterial visible={false} />
          </mesh>
          {layout.bins.map((b) => {
            const info = lib.get(b.file);
            if (!info) return null;
            const moving = drag?.id === b.id;
            // bins of other layers: the ones below as they are, the ones above faded; neither can be picked
            if (layerOf(b) !== layer)
              return <BinMesh key={b.id} file={b.file} lid={lidMesh(b)} at={centre(b, info, baseOfId(b.id))} rot={b.rot} color={binColor(b, info, layout.colorMode)[0]} faded={layerOf(b) > layer} />;
            return (
              <BinMesh
                key={b.id}
                file={b.file}
                lid={lidMesh(b)}
                at={centre(b, info, baseOfId(b.id))}
                rot={b.rot}
                color={binColor(b, info, layout.colorMode)[0]}
                selected={inGroup(b.id)}
                hovered={b.id === hoverBin && !drag && !armed}
                onClick={(e) => e.stopPropagation()}   // not a click on the empty plate
                onDoubleClick={(e) => (e.stopPropagation(), frameBin(b))}
                onContextMenu={(e) => {
                  e.stopPropagation();
                  e.nativeEvent.preventDefault();
                  if (armed) return;
                  const r = right.current;
                  const at = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, id: b.id };
                  if (r.held) r.pending = at;   // decided when the button comes up
                  else if (!r.down || !r.up || Math.hypot(r.up[0] - r.down[0], r.up[1] - r.down[1]) <= 5) openMenu(at);
                }}
                onPointerOver={(e) => (e.stopPropagation(), setHoverBin(b.id))}
                onPointerOut={() => setHoverBin((h) => (h === b.id ? null : h))}
                onPointerDown={(e) => {
                  if (armed || e.button !== 0) return;
                  e.stopPropagation();
                  if (e.shiftKey) return toggleSelect(b.id);
                  const c = centre(b, info, baseOfId(b.id));
                  const start = () => {
                    set({ selected: b.id });
                    setDrag({ id: b.id, dx: e.point.x - c.x, dy: e.point.y - c.y, x: b.x, y: b.y, rot: b.rot });
                    if (controls.current) controls.current.enabled = false;
                  };
                  if (e.nativeEvent.pointerType !== "touch") return start();
                  // touch: a tap selects, holding still picks the bin up, moving first turns the view
                  clearTimeout(press.current?.timer);
                  press.current = {
                    id: b.id,
                    at: [e.nativeEvent.clientX, e.nativeEvent.clientY],
                    timer: window.setTimeout(() => {
                      press.current = null;
                      start();
                      navigator.vibrate?.(15);
                    }, 350),
                  };
                  void moving;
                }}
              />
            );
          })}
          {ghost && <BinMesh key={`ghost-${ghost.file}`} file={ghost.file} at={centre(ghost, lib.get(ghost.file)!, ghostBase)} rot={ghost.rot} color="#fff" ghost valid={ghostOk} />}
          {/* the drawer's inner height as a faint plane, bins that reach through it framed in red */}
          {layout.height && tooTall.length > 0 && (
            <mesh position={[(g.cellsX * PITCH) / 2, (g.cellsY * PITCH) / 2, layout.height]}>
              <planeGeometry args={[g.cellsX * PITCH + 20, g.cellsY * PITCH + 20]} />
              <meshBasicMaterial color="#ef4444" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          )}
          {tooTall.map((b) => {
            const i = lib.get(b.file);
            if (!i) return null;
            const [w, d] = fp(i, b.rot);
            return <SelectionFrame key={`tall-${b.id}`} x={b.x} y={b.y} w={w} d={d} z={top - SEAT + baseOfId(b.id)} h={heights.get(b.file) ?? 7 * i.h + 4} color="#ef4444" />;
          })}
          {/* stacked bins left without a level footing (the bin below moved or went) */}
          {floats.map((id) => {
            const b = layout.bins.find((x) => x.id === id)!;
            const i = lib.get(b.file)!;
            const [w, d] = fp(i, b.rot);
            return <SelectionFrame key={`float-${id}`} x={b.x} y={b.y} w={w} d={d} z={top - SEAT + baseOfId(id)} h={7 * i.h + 4} color="#f97316" />;
          })}
          {multi &&
            group.slice(1).map((id) => {
              const b = layout.bins.find((x) => x.id === id);
              const i = b && lib.get(b.file);
              if (!b || !i) return null;
              const [w, d] = fp(i, b.rot);
              return <SelectionFrame key={`also-${id}`} x={b.x} y={b.y} w={w} d={d} z={top - SEAT + baseOfId(id)} h={7 * i.h + 4} />;
            })}
          {sel && selInfo && !multi && !drag && !armed && !resize && (() => {
            // edge handles on the selected bin: drag one to make the bin longer or shorter
            const [w, d] = fp(selInfo, sel.rot);
            const z = top - SEAT + baseOfId(sel.id) + 7 * selInfo.h + 6;
            const handles: [Edge, number, number, number][] = [
              ["e", sel.x + w, sel.y + d / 2, 0],
              ["w", sel.x, sel.y + d / 2, 0],
              ["n", sel.x + w / 2, sel.y + d, 1],
              ["s", sel.x + w / 2, sel.y, 1],
            ];
            return handles.map(([edge, hx, hy, turn]) => (
              <mesh
                key={edge}
                position={[hx * PITCH, hy * PITCH, z]}
                rotation={[0, 0, turn ? Math.PI / 2 : 0]}
                onPointerOver={(e) => (e.stopPropagation(), setHoverEdge(edge))}
                onPointerOut={() => setHoverEdge((h) => (h === edge ? null : h))}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  const box = { x: sel.x, y: sel.y, w, d };
                  setResize({ id: sel.id, edge, start: box, box });
                  setHoverEdge(null);
                  if (controls.current) controls.current.enabled = false;
                }}
              >
                <boxGeometry args={[7, 22, 5]} />
                <meshBasicMaterial color={hoverEdge === edge ? "#ffffff" : "#f5a524"} toneMapped={false} />
              </mesh>
            ));
          })()}
          {resize && resizeTo && (() => {
            const i = lib.get(resizeTo.b.file)!;
            const { x, y, w, d } = resize.box;
            return (
              <>
                <SelectionFrame x={x} y={y} w={w} d={d} z={top - SEAT + baseOfId(resize.id)} h={7 * i.h + 4} color={resizeTo.ok ? "#4ade80" : "#f87171"} />
                <Html position={[(x + w / 2) * PITCH, (y + d / 2) * PITCH, top - SEAT + baseOfId(resize.id) + 7 * i.h + 12]} center zIndexRange={[20, 10]}>
                  <div className={`size-tag ${resizeTo.ok ? "" : "bad"}`}>{`${w}×${d}×${i.h}`}{!resizeTo.hit && ` · ${t("not in the library")}`}</div>
                </Html>
              </>
            );
          })()}
          {sel && selInfo && !drag && !resize && (() => {
            const [w, d] = fp(selInfo, sel.rot);
            return <SelectionFrame x={sel.x} y={sel.y} w={w} d={d} z={top - SEAT + baseOfId(sel.id)} h={7 * selInfo.h + 4} />;
          })()}
          {showLabels &&
            layout.bins.map((b) => {
              const info = lib.get(b.file);
              if (!b.label || !info || drag?.id === b.id || layerOf(b) !== layer) return null;   // labels of the layer being edited
              // zoomed out (a cell under 40 px) only the bins under the pointer or selected keep their label
              const far = PITCH * planZoom < 40;
              if (far && b.id !== hoverBin && !inGroup(b.id)) return null;
              const [w, d] = fp(info, b.rot);
              // on the front edge of the bin, at its top; in the plan view in its middle, no wider than the bin
              return (
                <Html
                  key={`label-${b.id}`}
                  position={[(b.x + w / 2) * PITCH, plan ? (b.y + d / 2) * PITCH : b.y * PITCH + 7, top - SEAT + baseOfId(b.id) + 7 * info.h + 5]}
                  center
                  zIndexRange={[10, 0]}
                  distanceFactor={plan || far ? undefined : 420}   // zoomed out: the few left keep a readable size
                >
                  <div
                    className={`bin-label ${inGroup(b.id) ? "on" : ""} ${plan ? "plan" : ""}`}
                    style={plan ? { width: "max-content", maxWidth: Math.max(24, w * PITCH * planZoom - 8) } : undefined}
                    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.shiftKey ? toggleSelect(b.id) : set({ selected: b.id }))}>
                    {b.label}
                  </div>
                </Html>
              );
            })}
        </Scene>
        {/* layers: the floor, every layer in use, and one more to start (up to four) */}
        <div className="layers" title={t("Bins can stand on bins: pick the layer to place and edit")}>
          <span>{t("Layer")}</span>
          {Array.from({ length: Math.min(4, Math.max(layer, ...layout.bins.map(layerOf)) + 2) }, (_, l) => (
            <button key={l} className={l === layer ? "on" : ""} onClick={() => (setLayer(l), set({ selected: null }), setArmed(null))}>
              {l === 0 ? t("Floor") : l + 1}
            </button>
          ))}
        </div>
        <ViewButtons onView={view} name={layoutPreset} fallback="layout" onHelp={() => setHelp(true)} plan={plan} onPlan={() => setPlan(!plan)} />
        {help && <Shortcuts onClose={() => setHelp(false)} />}
        {menu && sel && (
          <div className="ctx-menu card" style={{ left: Math.min(menu.x, innerWidth - 220), top: Math.min(menu.y, innerHeight - 300) }} onContextMenu={(e) => e.preventDefault()}>
            <div className="ctx-title">{multi ? t("{n} bins", { n: group.length }) : `${selInfo?.w}×${selInfo?.d}×${selInfo?.h}${sel.label ? ` · ${sel.label}` : ""}`}</div>
            {(
              [
                [t("Label…"), "", () => document.querySelector<HTMLInputElement>(".label-input")?.focus(), multi],
                [t("Turn"), "R", turn, multi],
                [t("Copy beside it"), `${MOD}D`, copy, multi],
                [t("Zoom to it"), "F", () => frameBin(sel), false],
                [t("+ Dividers"), "", addDividers, multi],
                [t("+ Label"), "", addLabel, multi],
                [t("+ Lid"), "", addLid, false],
                [multi ? t("Remove {n}", { n: group.length }) : t("Remove"), "Del", removeGroup, false],
              ] as [string, string, () => void, boolean][]
            ).map(([label, key, run, off]) => (
              <button key={label} disabled={off} className={label.startsWith(t("Remove")) ? "danger" : ""} onClick={() => (setMenu(null), run())}>
                <span>{label}</span>
                {key && <kbd>{key}</kbd>}
              </button>
            ))}
          </div>
        )}
        <DrawerTabs />
        {plate.loading && <div className="spinner" title={t("Rendering the plate…")} />}
        {plate.error && <div className="stage-error">{plate.error}</div>}
        {layout.bins.length === 0 && !armed && <div className="stage-tip">{t("Pick a bin size on the left, then click on the plate")}</div>}
        {layout.bins.length === 0 && !armed && drawers.length === 1 && (
          <div className="examples">
            <span>{t("Or start from an example:")}</span>
            {EXAMPLES.map((e) => (
              <button
                key={e.id}
                className="ghost small"
                title={e.blurb[lang === "de" ? 1 : 0]}
                onClick={() => {
                  loadProject(exampleProject(e, lang));
                  set({ layoutPreset: null });
                }}
              >
                {e.name[lang === "de" ? 1 : 0]}
              </button>
            ))}
          </div>
        )}
        <div className="hud">
          <FindBin />
          {/* the selected bin's card; greyed out while nothing is selected (2026-11-03) */}
          <div className={`card selected ${sel && selInfo ? "" : "idle"}`}>
            <div className="sel-head">
              {multi ? (
                <>
                  <b>{t("{n} bins", { n: group.length })}</b>
                  <span>{t("selected")}</span>
                </>
              ) : sel && selInfo ? (
                <>
                  <b>{selInfo.w}×{selInfo.d}×{selInfo.h}</b>
                  <span>{kindOf(selInfo)}</span>
                </>
              ) : (
                <span>{t("Click a bin to colour, turn or copy it")}</span>
              )}
            </div>
            <input
              key={multi ? "multi" : sel?.id ?? "none"}
              className="label-input"
              disabled={!sel || multi}
              placeholder={multi ? t("Labels one bin at a time") : t("Label, e.g. M3 screws")}
              defaultValue={multi ? "" : sel?.label ?? ""}
              maxLength={40}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (sel && v !== (sel.label ?? "")) editBins((b) => b.map((x) => (x.id === sel.id ? { ...x, label: v || undefined } : x)));
              }}
            />
            <div className="filament-row">
              <Select value={material} disabled={!sel} ariaLabel={t("Material")} onChange={setMaterial} options={Object.keys(BAMBU).map((m) => ({ value: m, label: m }))} />
              <span className="filament-name">{sel && selInfo ? fn(binColor(sel, selInfo, layout.colorMode)[1]) || "–" : ""}</span>
            </div>
            <div className="swatches">
              {BAMBU[material].map(([name, hex, code, nameDe]) => (
                <button
                  key={code}
                  style={{ background: hex }}
                  title={`${material} ${lang === "de" ? nameDe : name} (${code})`}
                  disabled={!sel}
                  className={sel && sel.color === hex && sel.filament === `${material} · ${name}` && layout.colorMode === "custom" ? "on" : ""}
                  onClick={() => {
                    if (!sel) return;
                    editBins((b) => b.map((x) => (inGroup(x.id) ? { ...x, color: hex, filament: `${material} · ${name}` } : x)));
                    if (layout.colorMode !== "custom") set({ layout: { ...useStore.getState().layout, colorMode: "custom" } });
                  }}
                />
              ))}
            </div>
            <div className="row-btns">
              <button className="ghost small" disabled={!sel || multi} onClick={turn}>{t("Turn (R)")}</button>
              <button className="ghost small" disabled={!sel || multi} onClick={copy}>{t("Copy (⌘D)")}</button>
              <button className="ghost small" disabled={!sel || multi} onClick={addDividers}>{t("+ Dividers")}</button>
              <button className="ghost small" disabled={!sel || multi} onClick={addLabel}>{t("+ Label")}</button>
              <button className="ghost small danger" disabled={!sel} onClick={removeGroup}>{multi ? t("Remove {n}", { n: group.length }) : t("Remove")}</button>
            </div>
            <LidPicker
              key={`lid-${sel?.id ?? "none"}`}
              lid={sel?.lid}
              disabled={!sel || !group.some((id) => hasLid(layout.bins.find((b) => b.id === id)!))}
              defaultHood={selInfo?.lid?.hood}
              onChange={setLid}
            />
          </div>
          <div className="card bom">
            <div className="bom-head">
              <h3>{t("Print list")}</h3>
            </div>
            {drawers.length > 1 && (
              <div className="seg small scope">
                <button className={scope === "drawer" ? "on" : ""} onClick={() => setScope("drawer")}>{t("This drawer")}</button>
                <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>{t("All drawers")} ({drawers.length})</button>
              </div>
            )}
            <label className="labels-toggle">
              <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> {t("Show labels on the bins")}
            </label>
            {layout.bins.some((b) => b.lid) && (
              <label className="labels-toggle">
                <input type="checkbox" checked={showLids} onChange={(e) => setShowLids(e.target.checked)} /> {t("Show the lids on the bins")}
              </label>
            )}
            <div className="colour-by">
              <span>{t("Colour by")}</span>
              <div className="seg small">
                {([["height", "height"], ["system", "label system"], ["custom", "own"]] as const).map(([m, label]) => (
                  <button key={m} className={layout.colorMode === m ? "on" : ""} onClick={() => set({ layout: { ...layout, colorMode: m } })}>{t(label)}</button>
                ))}
              </div>
            </div>
            {bom.length === 0 && allParts.length === 0 && <div className="empty">{t("No bins yet")}</div>}
            {bom.map(({ file, count, info, color, filament, labels }) => (
              <div key={`${file}|${color}`} className="bom-row">
                <span className="dot" style={{ background: color }} />
                <span className="bom-name">
                  {info ? `${info.name ? info.name + " · " : ""}${info.w}×${info.d}×${info.h}` : file}
                  <small>{info ? (info.system === "batteries" ? t("batteries") : `${t(info.system ?? "")} · ${t(info.kind ?? "")}`) : ""}{filament ? ` · ${fn(filament)}` : ""}</small>
                  {labels.length > 0 && (
                    <small className="bom-labels" title={labels.join(" · ")}>
                      {labels.slice(0, 4).join(" · ")}
                      {labels.length > 4 && ` · ${t("{n} more", { n: labels.length - 4 })}`}
                    </small>
                  )}
                </span>
                <b>
                  {count}×
                  {vols.has(file) && <small className="bom-g">{fmtGrams(grams(vols.get(file)!, filament) * count)}</small>}
                </b>
              </div>
            ))}
            {(allParts.length > 0 || lids.length > 0) && <div className="bom-sep">{t("Lids, dividers & labels")}</div>}
            {lids.map((l) => (
              <div key={`${l.file}|${l.filament[0]}`} className="bom-row lid-line">
                <span className="dot" style={{ background: l.filament[1] }} />
                <span className="bom-name">
                  {l.lid.hood ? t("Hood lid {w}×{d} · {h} mm", { w: l.w, d: l.d, h: l.lid.hood }) : `${t("Lid")} ${l.w}×${l.d}`} {t(l.lid.style)}
                  <small>{t("on the bins")} · {fn(l.filament[0])}</small>
                </span>
                <b>
                  {l.count}×
                  {vols.has(l.file) && <small className="bom-g">{fmtGrams(grams(vols.get(l.file)!, l.filament[0]) * l.count)}</small>}
                </b>
              </div>
            ))}
            {scope === "drawer" ? (
              <PartRows lines={parts} lib={lib} onChange={setParts} />
            ) : (
              allParts.map((l) => (
                <div key={`${l.file}|${l.filament[0]}`} className="bom-row">
                  <span className="dot" style={{ background: l.filament[1] }} />
                  <span className="bom-name">{partName(lib.get(l.file), l.file)}<small>{fn(l.filament[0])}</small></span>
                  <b>{l.count}×</b>
                </div>
              ))
            )}
            {inScope.some((d) => d.layout.bins.some((b) => b.label && lib.get(b.file)?.system === "groove")) && (
              <label className="labels-toggle">
                <input type="checkbox" checked={engrave} onChange={(e) => setEngrave(e.target.checked)} /> {t("Print flex labels with the text engraved")}
              </label>
            )}
            {engraved.map((l) => (
              <div key={`${l.w}|${l.fit}|${l.text}`} className="bom-row">
                <span className="dot" style={{ background: labelFilament[1] }} />
                <span className="bom-name">
                  {t("Flex label")} {l.w} · „{l.text}“<small>fit {l.fit} · {fn(labelFilament[0])}</small>
                </span>
                <b>
                  {l.count}×
                  {vols.has(flexLabelFile(l.w)) && <small className="bom-g">{fmtGrams(grams(vols.get(flexLabelFile(l.w))!, labelFilament[0]) * l.count)}</small>}
                </b>
              </div>
            ))}
            {scope === "all" ? (
              inScope.map((d) => {
                const sz = (d.layout.plate.plate_size as number[] | undefined) ?? size;
                const pf = d.layout.plateFilament ?? PLATE_DEFAULT;
                return (
                  <div key={d.id} className="bom-row plate-row">
                    <span className="dot" style={{ background: pf[1] }} />
                    <span className="bom-name">{t("Baseplate")} · {d.name}<small>{sz?.[0]} × {sz?.[1]} mm · {fn(pf[0])}</small></span>
                    <b>1×{plateGrams(d) > 0 && <small className="bom-g">{fmtGrams(plateGrams(d))}</small>}</b>
                  </div>
                );
              })
            ) : (
            <div className="bom-row plate-row">
              <span className="dot" style={{ background: (layout.plateFilament ?? PLATE_DEFAULT)[1] }} />
              <span className="bom-name">
                {t("Baseplate")}
                <small>
                  {size?.[0]} × {size?.[1]} mm ·{" "}
                  <Select
                    className="inline-select"
                    ariaLabel={t("Filament")}
                    value={(layout.plateFilament ?? PLATE_DEFAULT)[0]}
                    options={filamentOptions(lang)}
                    onChange={(v) => {
                      const [mat, name] = v.split(" · ");
                      const hit = BAMBU[mat]?.find((c) => c[0] === name);
                      if (hit) set({ layout: { ...layout, plateFilament: [v, hit[1]] } });
                    }}
                  />
                </small>
              </span>
              <b>
                {plate.segments.length || "–"} {t("pcs")}
                {plateGrams(inScope[0]) > 0 && <small className="bom-g">{fmtGrams(plateGrams(inScope[0]))}</small>}
              </b>
            </div>
            )}
            {(bom.length > 0 || allParts.length > 0 || plateVol > 0) && (
              <div className="bom-total" title={t("From the solid volume of each part; infill makes the real amount somewhat lower")}>
                <span>{t("Filament, about")}</span>
                <b>
                  {fmtGrams(est.g)} · {Math.round(est.m)} m{est.missing > 0 && " …"}
                </b>
              </div>
            )}
            {est.g > 0 && (
              <>
                <div className="bom-total sub" data-testid="print-time" title={t("Rough: 1.6 min per cm³ and {m} min per plate, from slicer times of earlier Gridfinity prints (P1S, 0.20 mm layers); about {n} plates", { m: 6, n: est.plates })}>
                  <span>{t("Print time, about")}</span>
                  <b>{fmtTime(est.min)}{est.missing > 0 && " …"}</b>
                </div>
                <div className="bom-total sub" data-testid="print-cost">
                  <span>
                    {t("Filament cost at")}{" "}
                    <input className="inline-num" inputMode="decimal" aria-label={t("Price per kg")} value={price} onChange={(e) => {
                      setPrice(e.target.value);
                      const v = parseFloat(e.target.value.replace(",", "."));
                      if (v >= 0 && v < 1000) localStorage.setItem("pricePerKg", String(v));
                    }} /> €/kg
                  </span>
                  <b>{fmtMoney(cost(est.g, Math.max(0, parseFloat(price.replace(",", ".")) || 0)), lang)}{est.missing > 0 && " …"}</b>
                </div>
              </>
            )}
            <div className="row-btns">
              <button className="ghost small" onClick={undo} disabled={!useStore.getState().past.length}>↶ {t("Undo")}</button>
              <button className="ghost small" onClick={redo} disabled={!useStore.getState().future.length}>↷ {t("Redo")}</button>
              <button className="ghost small danger" disabled={!layout.bins.length} onClick={() => confirm(t("Remove all bins?")) && editBins(() => [])}>{t("Clear")}</button>
            </div>
            <button className="primary" disabled={busy || (!bom.length && !allParts.length && !engraved.length)} onClick={() => exportBambu(false)}>
              {busy ? t("Packing…") : t("Bambu project, all plates (.3mf)")}
            </button>
            <button className="ghost" disabled={busy || (!bom.length && !allParts.length && !engraved.length)} onClick={() => exportBambu(true)}>
              {t("Bambu: one file per plate (.zip)")}
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const name = layoutPreset ?? "layout";
                  const blob = await api.zip({ name, bins: zipBins, parts: zipParts, labels: engraved, plate: null, plates: plates.map((pl) => ({ params: pl.params, label: pl.label })) });
                  download(blob, fileName(layoutPreset, "layout", "zip", "stl"));
                } catch (e) {
                  toast((e as Error).message, "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("STL files (.zip)")}
            </button>
            <button
              className="ghost"
              disabled={!inScope.some((d) => d.layout.bins.length)}
              title={t("A top view of each drawer with every bin's label, to print and stick inside the cabinet")}
              onClick={() => {
                // one page per drawer, and per layer when bins are stacked
                const maps = inScope.flatMap((d) => {
                  const dg = grid((n) => value(d.layout.plate, schema, n));
                  const layers = [...new Set(d.layout.bins.map(layerOf))].sort();
                  return (layers.length ? layers : [0]).map((l) => ({
                    name: layers.length > 1 ? `${d.name} · ${l === 0 ? t("Floor") : `${t("Layer")} ${l + 1}`}` : d.name,
                    cellsX: dg.cellsX,
                    cellsY: dg.cellsY,
                    sizeMm: dg.size,
                    bins: d.layout.bins.filter((b) => layerOf(b) === l).flatMap((b) => {
                      const info = lib.get(b.file);
                      if (!info) return [];
                      const [w, dd] = fp(info, b.rot);
                      const lid = b.lid && { text: b.lid.hood ? t("Hood {h} mm", { h: b.lid.hood }) : t("Lid"), stacking: b.lid.style === "stacking" };
                      return [{ x: b.x, y: b.y, w, d: dd, color: binColor(b, info, d.layout.colorMode)[0], text: b.label ?? "", size: `${info.w}×${info.d}×${info.h}`, ...(lid ? { lid } : {}) }];
                    }),
                  }));
                });
                const html = drawerMapHtml(layoutPreset ?? t("Drawer map"), maps, { front: t("front"), bins: t("bins"), empty: t("No bins yet"), cards: t("Cards for the drawer fronts") });
                const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
                if (!window.open(url, "_blank")) download(new Blob([html], { type: "text/html" }), fileName(layoutPreset, "layout", "html", "map"));
                setTimeout(() => URL.revokeObjectURL(url), 60000);
              }}
            >
              {t("Drawer map to print")}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
