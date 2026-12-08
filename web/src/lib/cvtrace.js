/* Photo trace pipeline (Reza 2026-12-08, Q20914/Q20915): a thing on a white A4 sheet -> its outline in mm.
 * Plain functions over OpenCV.js (cv) and ImageData, no DOM: the Foundry port takes this file as it is.
 *
 *   findSheet(cv, img)              -> {corners: [[x, y] x4] (clockwise from top-left), found, why}
 *   refineCorners(img, corners)     -> corners moved onto the sheet's edges (sub-pixel line fits), or the same
 *   warpSheet(cv, img, corners)     -> {mat (RGBA, W x H), W, H, landscape}  W x H = 210 x 297 mm (or 297 x 210) at PXMM
 *   findThings(cv, warped, opts)    -> [{contour: [[x, y], ...] px, area_mm2, core, touches}], biggest first
 *   outlines(cv, warped, thing, clearance) -> {traced, pocket} polygons in px (warped frame)
 *   sheetChecks(img, corners)       -> warnings about the photo (sheet too small, too skewed)
 *
 * Coordinates: pixel (i, j) of an image sits at (i, j); the warped sheet spans 0..W x 0..H, mm = px / PXMM.
 */
(function (root) {
  'use strict';
  const PXMM = 10;                       // px per mm of the flattened sheet (0.1 mm)
  const A4 = [210, 297];
  const BORDER_MM = 2.0;                 // a strip round the sheet edge that is never "thing" (corner errors)

  // ---------- small helpers ----------
  function minChannel(img) {             // per pixel min(R, G, B): paper is bright in all three, wood is not
    const d = img.data, n = img.width * img.height, out = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const r = d[k], g = d[k + 1], b = d[k + 2];
      out[i] = r < g ? (r < b ? r : b) : (g < b ? g : b);
    }
    return out;
  }
  function median(a) {
    if (!a.length) return NaN;
    const s = Float64Array.from(a).sort();
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function polyArea(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return s / 2;
  }
  function orderCorners(pts) {           // clockwise on screen (y down) starting top-left
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const s = pts.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0, best = Infinity;          // start at the corner with the smallest x + y
    s.forEach((p, i) => { if (p[0] + p[1] < best) { best = p[0] + p[1]; k = i; } });
    return s.slice(k).concat(s.slice(0, k));
  }
  function matPoints(c) {                // cv contour Mat (CV_32SC2) -> [[x, y], ...]
    const d = c.data32S, out = [];
    for (let i = 0; i < d.length; i += 2) out.push([d[i], d[i + 1]]);
    return out;
  }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  // ---------- 1. the sheet ----------
  function findSheet(cv, img) {
    const long = Math.max(img.width, img.height), sc = Math.min(1, 1000 / long);
    const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
    const src = cv.matFromImageData(img), small = new cv.Mat(), gray = new cv.Mat(h, w, cv.CV_8UC1);
    cv.resize(src, small, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    src.delete();
    const sd = small.data, gd = gray.data;
    for (let i = 0, k = 0; i < w * h; i++, k += 4) gd[i] = Math.min(sd[k], sd[k + 1], sd[k + 2]);
    small.delete();
    const bin = new cv.Mat(), k7 = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(7, 7));
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    cv.threshold(gray, bin, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    cv.morphologyEx(bin, bin, cv.MORPH_OPEN, k7);
    cv.morphologyEx(bin, bin, cv.MORPH_CLOSE, k7);
    const cs = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(bin, cs, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    let bi = -1, ba = 0;
    for (let i = 0; i < cs.size(); i++) { const a = cv.contourArea(cs.get(i)); if (a > ba) { ba = a; bi = i; } }
    let res;
    if (bi < 0 || ba < 0.05 * w * h) {
      res = { found: false, why: 'no white sheet found', corners: defaultCorners(img) };
    } else {
      const hull = new cv.Mat(), ap = new cv.Mat();
      cv.convexHull(cs.get(bi), hull, false, true);
      const per = cv.arcLength(hull, true);
      let quad = null;
      for (let e = 0.01; e <= 0.1 && !quad; e += 0.005) {
        cv.approxPolyDP(hull, ap, e * per, true);
        if (ap.rows === 4) quad = matPoints(ap);
      }
      if (!quad) {                       // no clean quadrilateral: the min-area rectangle, user checks the corners
        const r = cv.minAreaRect(hull), pts = cv.RotatedRect.points(r);
        quad = pts.map(p => [p.x, p.y]);
      }
      res = { found: !!quad && ap.rows === 4, why: ap.rows === 4 ? '' : 'the sheet is not a clean four-cornered shape',
              corners: orderCorners(quad.map(p => [p[0] / sc, p[1] / sc])) };
      hull.delete(); ap.delete();
    }
    gray.delete(); bin.delete(); k7.delete(); cs.delete(); hier.delete();
    return res;
  }
  function defaultCorners(img) {
    const w = img.width, h = img.height, mx = w * 0.2, my = h * 0.15;
    return [[mx, my], [w - mx, my], [w - mx, h - my], [mx, h - my]];
  }

  // sub-pixel: sample across each side, find where the brightness crosses half-way from paper to table, fit lines
  function refineCorners(img, corners, mc) {
    mc = mc || minChannel(img);
    const W = img.width, H = img.height;
    const at = (x, y) => {               // bilinear sample of the min channel
      if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return NaN;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
      return (mc[i] * (1 - fx) + mc[i + 1] * fx) * (1 - fy) + (mc[i + W] * (1 - fx) + mc[i + W + 1] * fx) * fy;
    };
    const cx = corners.reduce((s, p) => s + p[0], 0) / 4, cy = corners.reduce((s, p) => s + p[1], 0) / 4;
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const a = corners[s], b = corners[(s + 1) % 4], L = dist(a, b);
      const tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L;
      let nx = -ty, ny = tx;             // outward normal
      if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
      const R = Math.max(12, Math.min(40, 0.03 * L)), pts = [];
      for (let k = 0; k < 60; k++) {
        const t = 0.06 + 0.88 * k / 59, px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
        const prof = [];
        for (let q = -R; q <= R; q += 0.5) prof.push(at(px + nx * q, py + ny * q));
        if (prof.some(Number.isNaN)) continue;
        const n = prof.length, inner = median(prof.slice(0, n / 4 | 0)), outer = median(prof.slice(n - (n / 4 | 0)));
        if (inner - outer < 25) continue;
        const mid = (inner + outer) / 2;
        let hit = -1;                     // the crossing nearest to the middle of the profile
        for (let i = 1; i < n; i++) if (prof[i - 1] >= mid && prof[i] < mid && (hit < 0 || Math.abs(i - n / 2) < Math.abs(hit - n / 2))) hit = i;
        if (hit < 0) continue;
        const f = (prof[hit - 1] - mid) / (prof[hit - 1] - prof[hit]);
        const q = -R + (hit - 1 + f) * 0.5;
        pts.push([px + nx * q, py + ny * q]);
      }
      if (pts.length < 12) return { corners, refined: false };
      lines.push(fitLine(pts));
    }
    const out = [];
    for (let s = 0; s < 4; s++) {
      const p = intersect(lines[(s + 3) % 4], lines[s]);
      if (!p || dist(p, corners[s]) > Math.max(30, 0.02 * Math.max(W, H))) return { corners, refined: false };
      out.push(p);
    }
    return { corners: out, refined: true };
  }
  function fitLine(pts) {                 // total least squares, dropping outliers (a thing over the edge, a shadow)
    let use = pts;
    let line = null;
    for (let it = 0; it < 4; it++) {
      const n = use.length, mx = use.reduce((s, p) => s + p[0], 0) / n, my = use.reduce((s, p) => s + p[1], 0) / n;
      let sxx = 0, sxy = 0, syy = 0;
      for (const p of use) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
      line = { p: [mx, my], d: [dx, dy] };
      const res = pts.map(p => Math.abs((p[0] - mx) * -dy + (p[1] - my) * dx));
      const mad = median(res);
      const keep = pts.filter((p, i) => res[i] <= Math.max(0.75, 3 * mad));
      if (keep.length < 8 || keep.length === use.length) break;
      use = keep;
    }
    return line;
  }
  function intersect(l1, l2) {
    const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den;
    return [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t];
  }

  function sheetChecks(img, corners) {
    const warn = [];
    const area = Math.abs(polyArea(corners)), share = area / (img.width * img.height);
    const sides = [0, 1, 2, 3].map(s => dist(corners[s], corners[(s + 1) % 4]));
    const longSide = Math.max(...sides);
    if (share < 0.12 || longSide < 1200)
      warn.push(`The sheet is small in the photo (${Math.round(share * 100)} % of it, ${Math.round(longSide / 297)} px per mm): ` +
                'come closer or zoom in so the sheet fills most of the picture.');
    const skew = Math.max(sides[0] / sides[2], sides[2] / sides[0], sides[1] / sides[3], sides[3] / sides[1]);
    if (skew > 1.15)
      warn.push(`The photo is taken at an angle (opposite sides differ by ${Math.round((skew - 1) * 100)} %): ` +
                'hold the phone flat, straight over the sheet. The sheet is corrected, but a thick thing is not.');
    const lng = (sides[0] + sides[2]) / 2, sht = (sides[1] + sides[3]) / 2;
    const ratio = Math.max(lng, sht) / Math.min(lng, sht);
    if (skew <= 1.15 && Math.abs(ratio - 297 / 210) > 0.12)
      warn.push('The sheet does not look like A4 (210 x 297 mm): check the four corners.');
    return warn;
  }

  // ---------- 2. flatten ----------
  function warpSheet(cv, img, corners) {
    const c = orderCorners(corners);
    const top = (dist(c[0], c[1]) + dist(c[3], c[2])) / 2, side = (dist(c[1], c[2]) + dist(c[0], c[3])) / 2;
    const landscape = top > side;
    const W = (landscape ? A4[1] : A4[0]) * PXMM, H = (landscape ? A4[0] : A4[1]) * PXMM;
    const src = cv.matFromImageData(img);
    const from = cv.matFromArray(4, 1, cv.CV_32FC2, c.flat());
    const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]);
    const M = cv.getPerspectiveTransform(from, to), dst = new cv.Mat();
    cv.warpPerspective(src, dst, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    src.delete(); from.delete(); to.delete(); M.delete();
    return { mat: dst, W, H, landscape, corners: c };
  }

  // ---------- 3. the things ----------
  // contrast per pixel against a smooth model of the paper (soft shadows and uneven light are smooth, things are not):
  // c = max(darkening share, colour distance / 60)
  function contrastMap(cv, warped) {
    const W = warped.cols, H = warped.rows;
    const rgb = new cv.Mat(), lab = new cv.Mat();
    cv.cvtColor(warped, rgb, cv.COLOR_RGBA2RGB);
    cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
    rgb.delete();
    const S = 8, w = Math.floor(W / S), h = Math.floor(H / S), sm = new cv.Mat();
    cv.resize(lab, sm, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    const sd = sm.data, n = w * h, b = Math.ceil(BORDER_MM * 2 * PXMM / S);
    const basis = (u, v) => [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v];
    let paper = new Uint8Array(n);
    for (let y = b; y < h - b; y++) for (let x = b; x < w - b; x++) paper[y * w + x] = 1;
    let coef = null, a0 = 128, b0 = 128;
    for (let it = 0; it < 5; it++) {
      const A = Array.from({ length: 10 }, () => new Float64Array(10)), r = new Float64Array(10);
      const as = [], bs = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!paper[i]) continue;
        const f = basis(x / w * 2 - 1, y / h * 2 - 1), L = sd[i * 3];
        for (let p = 0; p < 10; p++) { r[p] += f[p] * L; for (let q = 0; q < 10; q++) A[p][q] += f[p] * f[q]; }
        if ((i & 7) === 0) { as.push(sd[i * 3 + 1]); bs.push(sd[i * 3 + 2]); }
      }
      coef = solve(A, r);
      a0 = median(as); b0 = median(bs);
      const next = new Uint8Array(n);
      for (let y = b; y < h - b; y++) for (let x = b; x < w - b; x++) {
        const i = y * w + x, f = basis(x / w * 2 - 1, y / h * 2 - 1);
        let bg = 0; for (let p = 0; p < 10; p++) bg += coef[p] * f[p];
        const dl = (bg - sd[i * 3]) / bg, dc = Math.hypot(sd[i * 3 + 1] - a0, sd[i * 3 + 2] - b0);
        next[i] = dl < 0.07 && dc < 12 ? 1 : 0;
      }
      paper = next;
    }
    sm.delete();
    const ld = lab.data, c = new Float32Array(W * H), bp = BORDER_MM * PXMM;
    for (let y = 0; y < H; y++) {
      const v = y / H * 2 - 1;
      // the row's polynomial in u: bg = k0 + k1 u + k2 u^2 + k3 u^3
      const k0 = coef[0] + coef[2] * v + coef[5] * v * v + coef[9] * v * v * v;
      const k1 = coef[1] + coef[4] * v + coef[8] * v * v, k2 = coef[3] + coef[7] * v, k3 = coef[6];
      const edgeRow = y < bp || y >= H - bp;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (edgeRow || x < bp || x >= W - bp) { c[i] = 0; continue; }
        const u = x / W * 2 - 1, bg = k0 + u * (k1 + u * (k2 + u * k3));
        const dl = (bg - ld[i * 3]) / bg, dc = Math.hypot(ld[i * 3 + 1] - a0, ld[i * 3 + 2] - b0) / 60;
        c[i] = dl > dc ? dl : dc;
      }
    }
    lab.delete();
    return { c, W, H };
  }
  function solve(A, r) {                  // Gauss-Jordan with partial pivoting (10 x 10)
    const n = r.length, M = A.map((row, i) => Array.from(row).concat([r[i]]));
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      const d = M[i][i] || 1e-12;
      for (let k = i; k <= n; k++) M[i][k] /= d;
      for (let k = 0; k < n; k++) if (k !== i) { const f = M[k][i]; for (let q = i; q <= n; q++) M[k][q] -= f * M[i][q]; }
    }
    return M.map(row => row[n]);
  }

  // threshold: things are where c > t0 (0.3 default); each one is then re-cut at half its own contrast (its edge
  // half-way between thing and paper), but never lower than 0.7 t0 and never more than 1.5 mm outside the first cut
  function findThings(cv, warped, opts) {
    opts = opts || {};
    const t0 = opts.threshold || 0.3, minArea = (opts.minAreaMm2 || 4) * PXMM * PXMM;
    const cm = opts.contrast || contrastMap(cv, warped);
    const { c, W, H } = cm;
    const m0 = new cv.Mat(H, W, cv.CV_8UC1), md = m0.data;
    for (let i = 0; i < c.length; i++) md[i] = c[i] > t0 ? 255 : 0;
    const k3 = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
    const k5 = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5));
    cv.morphologyEx(m0, m0, cv.MORPH_OPEN, k3);
    cv.morphologyEx(m0, m0, cv.MORPH_CLOSE, k5);
    const cs = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(m0, cs, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    const seeds = [];
    for (let i = 0; i < cs.size(); i++) {
      const a = cv.contourArea(cs.get(i));
      if (a >= minArea) seeds.push({ i, a, r: cv.boundingRect(cs.get(i)) });
    }
    seeds.sort((p, q) => q.a - p.a);
    const things = [];
    const grow = Math.round(1.5 * PXMM), pad = grow + 4, edge = (BORDER_MM + 1.0) * PXMM;
    const kg = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * grow + 1, 2 * grow + 1));
    for (const s of seeds.slice(0, 12)) {
      const x0 = Math.max(0, s.r.x - pad), y0 = Math.max(0, s.r.y - pad);
      const x1 = Math.min(W, s.r.x + s.r.width + pad), y1 = Math.min(H, s.r.y + s.r.height + pad);
      const rw = x1 - x0, rh = y1 - y0;
      const seed = cv.Mat.zeros(rh, rw, cv.CV_8UC1), one = new cv.MatVector();
      one.push_back(cs.get(s.i));
      cv.drawContours(seed, one, 0, new cv.Scalar(255), -1, cv.LINE_8, new cv.Mat(), 0, new cv.Point(-x0, -y0));
      one.delete();
      const vals = [];
      const sdp = seed.data;
      for (let y = 0; y < rh; y += 2) for (let x = 0; x < rw; x += 2) if (sdp[y * rw + x]) vals.push(c[(y + y0) * W + x + x0]);
      vals.sort((p, q) => p - q);
      const core = vals.length ? vals[Math.floor(0.7 * (vals.length - 1))] : t0;
      const tc = Math.max(0.5 * core, 0.7 * t0);
      const near = new cv.Mat();
      cv.dilate(seed, near, kg);
      const m = new cv.Mat(rh, rw, cv.CV_8UC1), mdat = m.data, nd = near.data;
      for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
        const i = y * rw + x;
        mdat[i] = nd[i] && c[(y + y0) * W + x + x0] > tc ? 255 : 0;
      }
      cv.morphologyEx(m, m, cv.MORPH_OPEN, k3);
      cv.morphologyEx(m, m, cv.MORPH_CLOSE, k5);
      const cs2 = new cv.MatVector(), h2 = new cv.Mat();
      cv.findContours(m, cs2, h2, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bi = -1, ba = 0;
      for (let i = 0; i < cs2.size(); i++) { const a = cv.contourArea(cs2.get(i)); if (a > ba) { ba = a; bi = i; } }
      if (bi >= 0) {
        const pts = matPoints(cs2.get(bi)).map(p => [p[0] + x0, p[1] + y0]);
        const touches = pts.some(p => p[0] < edge || p[1] < edge || p[0] > W - edge || p[1] > H - edge);
        things.push({ contour: pts, area_mm2: ba / (PXMM * PXMM), core, threshold: tc, touches });
      }
      seed.delete(); near.delete(); m.delete(); cs2.delete(); h2.delete();
    }
    m0.delete(); k3.delete(); k5.delete(); kg.delete(); cs.delete(); hier.delete();
    things.sort((p, q) => q.area_mm2 - p.area_mm2);
    return things;
  }

  // ---------- 4. outlines ----------
  // traced: the thing's contour, simplified to 0.15 mm; pocket: grown by the clearance (round corners, a distance
  // field). Both pushed 0.5 px out: a contour runs through the centres of the edge pixels, half a pixel inside.
  function outlines(cv, thing, clearance) {
    const r = Math.max(0, clearance) * PXMM, pad = Math.ceil(r) + 6;
    const xs = thing.contour.map(p => p[0]), ys = thing.contour.map(p => p[1]);
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
    const w = Math.max(...xs) - x0 + pad + 1, h = Math.max(...ys) - y0 + pad + 1;
    const mask = cv.Mat.zeros(h, w, cv.CV_8UC1);
    const flat = [];
    thing.contour.forEach(p => flat.push(p[0] - x0, p[1] - y0));
    const cm = cv.matFromArray(thing.contour.length, 1, cv.CV_32SC2, flat), mv = new cv.MatVector();
    mv.push_back(cm);
    cv.drawContours(mask, mv, 0, new cv.Scalar(255), -1);
    const traced = simplify(cv, cm, x0, y0);
    let pocket = traced;
    if (r > 0) {
      const inv = new cv.Mat(), d = new cv.Mat();
      cv.bitwise_not(mask, inv);
      cv.distanceTransform(inv, d, cv.DIST_L2, 5);
      const g = new cv.Mat(h, w, cv.CV_8UC1), dd = d.data32F, gd = g.data;
      for (let i = 0; i < dd.length; i++) gd[i] = dd[i] <= r ? 255 : 0;
      const cs = new cv.MatVector(), hi = new cv.Mat();
      cv.findContours(g, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bi = 0, ba = 0;
      for (let i = 0; i < cs.size(); i++) { const a = cv.contourArea(cs.get(i)); if (a > ba) { ba = a; bi = i; } }
      pocket = simplify(cv, cs.get(bi), x0, y0);
      inv.delete(); d.delete(); g.delete(); cs.delete(); hi.delete();
    }
    mask.delete(); cm.delete(); mv.delete();
    return { traced, pocket };
  }
  function simplify(cv, c, x0, y0) {
    const ap = new cv.Mat();
    cv.approxPolyDP(c, ap, 0.15 * PXMM, true);
    const pts = matPoints(ap).map(p => [p[0] + x0, p[1] + y0]);
    ap.delete();
    return pushOut(pts, 0.5);
  }
  function pushOut(p, d) {               // move every vertex d px outward along its corner bisector
    const s = polyArea(p) > 0 ? 1 : -1, n = p.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      const e1 = norm([b[0] - a[0], b[1] - a[1]]), e2 = norm([c[0] - b[0], c[1] - b[1]]);
      // outward normal of an edge (y down, area > 0 means clockwise on screen): (ey, -ex) * s
      const n1 = [e1[1] * s, -e1[0] * s], n2 = [e2[1] * s, -e2[0] * s];
      const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), cosh = Math.max(0.5, m[0] * n1[0] + m[1] * n1[1]);
      out.push([b[0] + m[0] * d / cosh, b[1] + m[1] * d / cosh]);
    }
    return out;
  }
  function norm(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }

  // smallest rectangle round a polygon (rotating the convex hull edges): {l, w, angle (deg, of the long side)}
  function minRect(p) {
    const h = hull(p);
    let best = null;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], th = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const cs = Math.cos(th), sn = Math.sin(th);
      let ux0 = Infinity, ux1 = -Infinity, vy0 = Infinity, vy1 = -Infinity;
      for (const q of h) { const u = q[0] * cs + q[1] * sn, v = -q[0] * sn + q[1] * cs; ux0 = Math.min(ux0, u); ux1 = Math.max(ux1, u); vy0 = Math.min(vy0, v); vy1 = Math.max(vy1, v); }
      const A = (ux1 - ux0) * (vy1 - vy0);
      if (!best || A < best.A) best = { A, a: ux1 - ux0, b: vy1 - vy0, th };
    }
    if (!best) return { l: 0, w: 0, angle: 0 };
    const l = Math.max(best.a, best.b), w = Math.min(best.a, best.b);
    let ang = best.th * 180 / Math.PI + (best.a >= best.b ? 0 : 90);
    ang = ((ang % 180) + 180) % 180;
    return { l, w, angle: ang };
  }
  function hull(p) {                      // monotone chain
    const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of s) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of s.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  // the parallax rule: the top edge of a thing h mm high, r mm from the point under the lens, seen from H mm up,
  // lands r h / (H - h) further out
  function parallaxMm(h, r, camH) { return h > 0 && camH > h ? r * h / (camH - h) : 0; }

  root.CvTrace = { PXMM, A4, BORDER_MM, findSheet, refineCorners, minChannel, sheetChecks, warpSheet, contrastMap,
                   findThings, outlines, minRect, polyArea, orderCorners, parallaxMm, hull };
})(typeof window !== 'undefined' ? window : globalThis);
