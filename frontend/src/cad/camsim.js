// Cutting the raw stock along tool paths for the simulation: a field of heights for milling, an inner and an outer radius along
// the axis for turning. Everything in the coordinates of the setup. Pure, no drawing.

import { cutting, kindOf, widest } from "./camtools";
import { turnTool } from "./turntool";

// The points of an arc move that starts at a, without the first; turning: x is a radius and the arc lies in z and x.
export function arcPoints(m, a, turning, chord = 0.05) {
  if (turning) return arcPoints([m[0], m[3], m[1], 0, m[5], m[4], m[6]], [a[2], a[0], 0], false, chord).map((q) => [q[1], 0, q[0]]);
  const turn = m[0] === 3 ? 1 : -1, [, x, y, z, cx, cy] = m, r = Math.hypot(a[0] - cx, a[1] - cy), t0 = Math.atan2(a[1] - cy, a[0] - cx), W = 2 * Math.PI;
  let s = (((Math.atan2(y - cy, x - cx) - t0) * turn) % W + W) % W;
  if (s < 1e-9) s = W;
  const n = Math.max(2, Math.ceil(s / Math.max(0.05, 2 * Math.acos(Math.max(-1, 1 - chord / Math.max(r, chord))))), Math.ceil(s / 0.6)), out = [];
  for (let i = 1; i < n; i++) out.push([cx + r * Math.cos(t0 + (turn * s * i) / n), cy + r * Math.sin(t0 + (turn * s * i) / n), a[2] + ((z - a[2]) * i) / n]);
  return [...out, [x, y, z]];
}
export const LIVE = ["drill", "rotary", "rline"]; // done with a driven tool on a lathe
// The way from the tip to the holder at a place, for tools that point at an axis: { k: "x" | "y" | "z", c }
const pointing = ({ k, c = [0, 0, 0] }) => { const n = "xyz".indexOf(k); return (p) => { const v = p.map((x, i) => (i === n ? 0 : x - c[i])), l = Math.hypot(...v); return l > 1e-9 ? v.map((x) => x / l) : [n === 0 ? 0 : 1, 0, n === 0 ? 1 : 0]; }; };
// The moves of an operation as straight pieces: [{ a, b, rapid, l, t (min), i (move) }], with the directions da and db of a leaning tool
export function pieces(moves, op, turning, axis) {
  const out = [], per = turning && op.k !== "tdrill" && !LIVE.includes(op.k);
  const way = axis && pointing(axis), dirs = way ? (b) => way(b) : op.k === "five" ? (b, m) => (m[0] === 5 ? m.slice(4, 7) : [0, 0, 1]) : null;
  let at = null, was = null;
  moves.forEach((m, i) => {
    if (m[0] === "comp") return;
    const arc = m[0] === 2 || m[0] === 3, P = !at ? [] : arc ? arcPoints(m, at, turning) : [m.slice(1, 4)], rapid = m[0] === 0, f = m[0] === "thread" ? m[4] : m[m.length - 1];
    for (const b of P) {
      const l = Math.hypot(b[0] - at[0], b[1] - at[1], b[2] - at[2]), r = Math.max(0.5, (Math.abs(at[0]) + Math.abs(b[0])) / 2);
      const v = rapid ? 15000 : turning && !LIVE.includes(op.k) ? f * (per && op.vc ? Math.min((op.vc * 1000) / (2 * Math.PI * r), op.smax || 3000) : op.s || 1000) : f;
      const db = dirs?.(b, m);
      if (l > 1e-9) out.push({ a: at, b, rapid, l, t: l / Math.max(v, 1e-6), i, ...(dirs ? { da: was, db } : {}) });
      at = b; was = db;
    }
    if (!at) { at = m.slice(1, 4); was = dirs?.(at, m); }
  });
  return out;
}

// ---------- milling ----------
// How high the tool stands above its tip at a distance from its axis
export function profileOf(t) {
  const P = cutting(t), R = widest(t), N = 160, H = new Float64Array(N + 1).fill(Infinity);
  if (["flat", "hog"].includes(t.k)) return { R, h: () => 0 };
  if (t.k === "ball") return { R, h: (d) => R - Math.sqrt(Math.max(0, R * R - d * d)) };
  for (let i = 0; i <= N; i++) { // the lowest place of the outline that is at least this far from the axis
    const r = (R * i) / N;
    for (let k = 1; k < P.length; k++) { const [r0, z0] = P[k - 1], [r1, z1] = P[k]; if (Math.max(r0, r1) < r - 1e-9) continue; const z = r0 >= r - 1e-9 ? z0 : z0 + ((z1 - z0) * (r - r0)) / (r1 - r0); if (z < H[i]) H[i] = z; }
  }
  return { R, h: (d) => { const u = Math.min(N, (d / R) * N), i = Math.min(N - 1, Math.floor(u)); return H[i] + (H[i + 1] - H[i]) * (u - i); } };
}
export class MillStock {
  // res: what the server answered (box, outline), n × n cells in all
  constructor(res, n = 300) {
    const [x0, y0, z0, x1, y1, z1] = res.box, c = Math.max(Math.sqrt(((x1 - x0) * (y1 - y0)) / (n * n)), (x1 - x0) / (4 * n), (y1 - y0) / (4 * n), 0.05); // n²  places, also on a long shaft
    Object.assign(this, { x0: x0 - c / 2, y0: y0 - c / 2, z0, z1, c, nx: Math.ceil((x1 - x0) / c) + 2, ny: Math.ceil((y1 - y0) / c) + 2, worst: null });
    this.H = new Float32Array(this.nx * this.ny); this.by = new Uint8Array(this.nx * this.ny);
    const loops = res.outline || [];
    for (let i = 0; i < this.nx; i++) { // which cells lie in the stock, seen from above
      const x = this.x0 + i * c, cross = [];
      for (const L of loops) for (let k = 0; k + 3 < L.length; k += 2) if (L[k] > x !== L[k + 2] > x) cross.push(L[k + 1] + ((x - L[k]) / (L[k + 2] - L[k])) * (L[k + 3] - L[k + 1]));
      cross.sort((p, q) => p - q);
      for (let j = 0; j < this.ny; j++) { const y = this.y0 + j * c; let k = 0; while (k < cross.length && cross[k] < y) k++; this.H[i * this.ny + j] = k % 2 ? z1 : z0; }
    }
    this.clean();
  }
  clean() { this.dirty = [this.nx, this.ny, -1, -1]; }
  // Whether there is material at a place of this setup
  solid(q) { const u = (q[0] - this.x0) / this.c, v = (q[1] - this.y0) / this.c, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1 || q[2] < this.z0 - 1e-6) return false; const k = i * this.ny + j, a = u - i, b = v - j, G = this.H; return q[2] < (1 - a) * ((1 - b) * G[k] + b * G[k + 1]) + a * ((1 - b) * G[k + this.ny] + b * G[k + this.ny + 1]); }
  // Whether a tool has been at a place; the raw stock itself does not count
  gone(q) { const i = Math.round((q[0] - this.x0) / this.c), j = Math.round((q[1] - this.y0) / this.c), k = i * this.ny + j; return i >= 0 && j >= 0 && i < this.nx && j < this.ny && this.by[k] > 0 && q[2] > this.H[k]; }
  // What another setup of the same clamping has left, seen from here. there: this place → the place in the other setup
  seen(from, there) {
    const { nx, ny, x0, y0, c, z0, z1, H } = this, n = Math.ceil((z1 - z0) / Math.max((from.c || from.dz) * 0.8, (z1 - z0) / 400)), solid = (x, y, z) => from.solid(there(x, y, z));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const k = i * ny + j, x = x0 + i * c, y = y0 + j * c, top = H[k];
      if (top <= z0) continue;
      H[k] = z0;
      for (let m = 0; m <= n; m++) { let lo = top - ((top - z0) * m) / n; if (!solid(x, y, lo)) continue; if (m) { let hi = lo + (top - z0) / n; for (let b = 0; b < 6; b++) { const q = (lo + hi) / 2; if (solid(x, y, q)) lo = q; else hi = q; } } H[k] = lo; break; }
    }
    this.clean();
  }
  // One straight piece with a tool. Returns how much a rapid move cut into the material, mm.
  cut(q, prof, mark = 1) {
    const { x0, y0, c, nx, ny, H, by, z0 } = this, { R, h } = prof, { a, b, rapid } = q, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, most = 4 * R + 4 * c;
    if (L2 > most * most && Math.abs(dx) > c && Math.abs(dy) > c) { // long slanting ones in parts, so that the box around them stays small
      const n = Math.ceil(Math.sqrt(L2) / most), at = (k) => a.map((v, i) => v + ((b[i] - v) * k) / n);
      let bad = 0; for (let k = 0; k < n; k++) bad = Math.max(bad, this.cut({ a: at(k), b: at(k + 1), rapid }, prof, mark));
      return bad;
    }
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - R - x0) / c)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0]) + R - x0) / c)), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - R - y0) / c)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) + R - y0) / c));
    let bad = 0;
    const low = Math.min(a[2], b[2]);
    if (low > this.z1) return 0;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * ny + j;
      if (H[k] <= low || H[k] <= z0) continue;
      const px = x0 + i * c - a[0], py = y0 + j * c - a[1], u = L2 > 1e-12 ? (px * dx + py * dy) / L2 : 0;
      let z;
      if (L2 <= 1e-12) { const d = Math.hypot(px, py); if (d > R) continue; z = low + h(d); } else {
        // the lowest the tool gets here: at the nearest place, and for a sloping move at the lower end of its reach
        const t = Math.max(0, Math.min(1, u)), d = Math.hypot(px - t * dx, py - t * dy);
        if (d > R) continue;
        z = a[2] + (b[2] - a[2]) * t + h(d);
        if (a[2] !== b[2]) { const w = Math.sqrt(Math.max(0, (R * R - d * d) / L2)), e = Math.max(0, Math.min(1, b[2] < a[2] ? u + w : u - w)), g = Math.hypot(px - e * dx, py - e * dy); if (g <= R + 1e-9) z = Math.min(z, a[2] + (b[2] - a[2]) * e + h(Math.min(g, R))); }
      }
      if (z < H[k]) {
        if (rapid) bad = Math.max(bad, H[k] - z);
        H[k] = Math.max(z, z0); by[k] = mark;
        const D = this.dirty; if (i < D[0]) D[0] = i; if (j < D[1]) D[1] = j; if (i > D[2]) D[2] = i; if (j > D[3]) D[3] = j;
      }
    }
    return bad;
  }
  // The part seen from above on the same grid; tris: [x, y, z, …] in the coordinates of the setup
  part(tris) {
    const { x0, y0, c, nx, ny, z0 } = this, P = new Float32Array(nx * ny).fill(z0);
    for (let q = 0; q + 8 < tris.length; q += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(q, q + 9), D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(D) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / c - 1e-6)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c + 1e-6)), j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / c - 1e-6)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / c + 1e-6));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = x0 + i * c - ax, y = y0 + j * c - ay, u = (x * (cy - ay) - (cx - ax) * y) / D, v = ((bx - ax) * y - x * (by - ay)) / D;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const z = az + u * (bz - az) + v * (cz - az), k = i * ny + j;
        if (z > P[k]) P[k] = z;
      }
    }
    return P;
  }
  // How the stock differs from the part: the deepest gouge and the most that is left, away from the walls, where a cell says little
  // The lowest and highest place of the part around a cell; w: how many cells the edges of the two may be apart
  around(P, k, w = 1) { let lo = Infinity, hi = -Infinity; for (let i = -w; i <= w; i++) for (let j = -w; j <= w; j++) if (w > 1 || !i || !j) { const v = P[k + i * this.ny + j]; if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  compare(P, w = 1) {
    const { nx, ny, H, c, x0, y0 } = this; let gouge = 0, left = 0, at = null;
    for (let i = w; i < nx - w; i++) for (let j = w; j < ny - w; j++) {
      const k = i * ny + j, [lo, hi] = this.around(P, k, w);
      if (H[k] < lo - gouge) { gouge = lo - H[k]; at = [x0 + i * c, y0 + j * c, H[k]]; }
      if (H[k] > hi + left) left = H[k] - hi;
    }
    return { gouge, left, at };
  }
}

// ---------- turning ----------
// The cutting end of a turning tool as [z, r] points around the programmed tip; s: -1 when it works inside
export function insertOf(t, op) {
  if (t.d && ["drill", "spot", "tap", "ream", "flat"].includes(kindOf(t))) return null;
  const s = op.inside || op.k === "bore" || op.k === "borefin" ? -1 : 1, H = 60;
  if (kindOf(t) === "groove") { const w = t.w || 3; return [[0, 0], [w, 0], [w, s * H], [0, s * H]]; }
  if (t.k === "thread") { const w = Math.max(1, 0.75 * (+op.pitch || 1.5)); return [[0, 0], [w, (s * w) / 0.577], [w, s * H], [-w, s * H], [-w, (s * w) / 0.577]]; } // the tooth stands near the edge of its insert
  const rn = Math.max(t.rc || 0, 1e-3), lead = ((t.lead ?? 5) * Math.PI) / 180, e = lead + ((t.ang ?? 80) * Math.PI) / 180, P = [];
  // the nose from the flank at the left, under it, to the flank at the right
  for (let i = 0; i <= 12; i++) { const u = Math.PI - lead + ((Math.PI + lead - e) * i) / 12; P.push([rn + rn * Math.cos(u), rn + rn * Math.sin(u)]); }
  const a = P[0], b = P[P.length - 1];
  return [[a[0] + Math.sin(lead) * H, a[1] + Math.cos(lead) * H], ...P, [b[0] + Math.sin(e) * H, b[1] + Math.cos(e) * H]].map(([z, r]) => [z, s * r]);
}
// A place of one setup in the coordinates of another; both frames as the server gives them
export function between(A, B) {
  const axes = (F) => [F.x, [F.n[1] * F.x[2] - F.n[2] * F.x[1], F.n[2] * F.x[0] - F.n[0] * F.x[2], F.n[0] * F.x[1] - F.n[1] * F.x[0]], F.n], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const a = axes(A), d = A.o.map((v, i) => v - B.o[i]), M = axes(B).map((b) => [...a.map((q) => dot(q, b)), dot(d, b)]);
  const [[a0, a1, a2, a3], [b0, b1, b2, b3], [c0, c1, c2, c3]] = M; // written out, as it runs a million times
  return (x, y, z) => [a0 * x + a1 * y + a2 * z + a3, b0 * x + b1 * y + b2 * z + b3, c0 * x + c1 * y + c2 * z + c3];
}
// How far tools beside the axis have cut into the turned shape: the radius left at n + 1 places along it and m + 1 angles, Infinity
// where nothing was cut. gone: whether a place [x, y, z] of the turned setup was cut away. old, k0, k1: only these rows of it anew
export function dents(T, gone, n = T.n, m = 360, old = null, k0 = 0, k1 = n) {
  const D = old ? old.D : new Float32Array((n + 1) * (m + 1)).fill(Infinity);
  if (old) D.fill(Infinity, k0 * (m + 1), (k1 + 1) * (m + 1));
  for (let k = k0; k <= k1; k++) {
    const z = T.z0 + ((T.z1 - T.z0) * k) / n, i = Math.round((k * T.n) / n), R = T.out[i], r0 = T.in[i], st = Math.max(0.2, R / 60);
    if (R > r0) for (let j = 0; j <= m; j++) {
      const w = (2 * Math.PI * j) / m, at = (r) => gone(r * Math.cos(w), r * Math.sin(w), z);
      let hi = R - 0.02;
      if (!at(hi)) continue;
      let lo = hi - st;
      while (lo > r0 && at(lo)) { hi = lo; lo -= st; }
      lo = Math.max(lo, r0);
      for (let b = 0; b < 5; b++) { const q = (lo + hi) / 2; if (at(q)) hi = q; else lo = q; }
      D[k * (m + 1) + j] = hi;
    }
  }
  return { D, n, m };
}
// The turned shape as an outline [[z, r]] with sharp corners: a wall stands where the radius changes at once. R: radii at z0 + k dz
export function sharp(R, z0, dz, tol = 0.01) {
  const P = [], out = [];
  for (let k = 0; k < R.length; k++) {
    if (k && Math.abs(R[k] - R[k - 1]) > 2.5 * dz) { const z = z0 + (k - 0.5) * dz; P.push([z, R[k - 1], 1], [z, R[k], 1]); }
    P.push([z0 + k * dz, R[k]]);
  }
  for (let i = 0; i < P.length;) { // as few straight pieces as follow it
    out.push([P[i][0], P[i][1]]);
    if (i === P.length - 1) break;
    let j = i + 1, lo = -Infinity, hi = Infinity, last = j;
    for (; j < P.length; j++) {
      const l = P[j][0] - P[i][0];
      if (l < 1e-9) { if (j === i + 1) last = j; break; }
      const s = (P[j][1] - P[i][1]) / l;
      if (s >= lo - 1e-12 && s <= hi + 1e-12) last = j;
      lo = Math.max(lo, (P[j][1] - tol - P[i][1]) / l); hi = Math.min(hi, (P[j][1] + tol - P[i][1]) / l);
      if (lo > hi) break;
    }
    i = Math.max(last, i + 1);
  }
  return out;
}
export class TurnStock {
  constructor(res, hole = 0, n = 0) {
    const [x0, , z0, , , z1] = res.box;
    n ||= Math.round(Math.max(700, Math.min(1400, (z1 - z0) / 0.1)));
    Object.assign(this, { z0, z1, R: -x0, n, dz: (z1 - z0) / n, out: new Float32Array(n + 1).fill(-x0), in: new Float32Array(n + 1).fill(hole / 2), dirty: true });
    if (res.handed) this.fill(res.handed, this.out, this.in); // the part as another spindle has left it
    if (res.shape) { this.want = { out: new Float32Array(n + 1), in: new Float32Array(n + 1) }; this.fill(res.shape, this.want.out, this.want.in); }
    Object.assign(this, { bodyOut: this.out.slice(), bodyIn: this.in.slice() }); // what the real inserts leave, for the holders behind them
  }
  // Rings of z, r as the radii at every step
  fill(rings, out, into) {
    const { z0, dz, n } = this;
    out.fill(0); into.fill(1e9);
    for (const c of rings) for (let i = 0; i + 3 < c.length; i += 2) {
      const [za, ra, zb, rb] = c.slice(i, i + 4), lo = Math.min(za, zb), hi = Math.max(za, zb);
      for (let k = Math.max(0, Math.ceil((lo - z0) / dz - 1e-3)); k <= Math.min(n, Math.floor((hi - z0) / dz + 1e-3)); k++) { const r = hi - lo < 1e-9 ? Math.max(ra, rb) : ra + ((rb - ra) * (Math.min(hi, Math.max(lo, z0 + k * dz)) - za)) / (zb - za), r0 = hi - lo < 1e-9 ? Math.min(ra, rb) : r; out[k] = Math.max(out[k], r); into[k] = Math.min(into[k], r0); }
    }
    for (let k = 0; k <= n; k++) if (into[k] > out[k]) into[k] = out[k];
  }
  // How deep the last cut went into the finished part, away from its walls, where a step says little. A thread is deeper than the
  // drawn shape: there only what stands higher than the thread counts
  gouge(op) {
    const { want, seen, n } = this;
    if (!want || !seen || seen[0] > seen[1]) return 0;
    const inside = op.inside || op.k === "bore" || op.k === "borefin", d = op.k === "thread" ? +op.d / 2 || 0 : 0; let deep = 0;
    for (let k = Math.max(2, seen[0]); k <= Math.min(n - 2, seen[1]); k++) {
      const L = [k - 2, k - 1, k, k + 1, k + 2];
      if (inside) { const w = Math.max(...L.map((i) => want.in[i])); if (want.out[k] > w && Number.isFinite(w) && !(d && w > d - 1.5 * (+op.pitch || 1.5))) deep = Math.max(deep, Math.min(this.in[k], want.out[k]) - w); } else { const w = Math.min(...L.map((i) => want.out[i])); if (!(d && w < d + 0.1)) deep = Math.max(deep, w - this.out[k]); }
    }
    return deep > 0.1 ? deep : 0;
  }
  solid(q) { const k = Math.round((q[2] - this.z0) / this.dz), r = Math.hypot(q[0], q[1]); return k >= 0 && k <= this.n && r <= this.out[k] && r >= this.in[k]; }
  cut(q, tool, op) {
    const { z0, dz, n } = this, { a, b, rapid } = q, seen = (this.seen = [Infinity, -Infinity]), at = (k) => { if (k < seen[0]) seen[0] = k; if (k > seen[1]) seen[1] = k; };
    let bad = 0;
    const lower = (k, r) => { if (k >= 0 && k <= n && r < this.out[k]) { if (rapid && this.out[k] > this.in[k]) bad = Math.max(bad, this.out[k] - Math.max(r, this.in[k])); this.out[k] = Math.max(r, 0); this.dirty = true; at(k); } };
    const raise = (k, r) => { if (k >= 0 && k <= n && r > this.in[k]) { if (rapid && this.in[k] < this.out[k]) bad = Math.max(bad, Math.min(r, this.out[k]) - this.in[k]); this.in[k] = Math.min(r, this.R); this.dirty = true; at(k); } };
    if (LIVE.includes(op.k) || op.k === "fgroove") return 0; // a driven tool beside the axis: not to be seen in a turned shape
    const shape = insertOf(tool, op);
    if (!shape) { // a drill on the axis
      const R = (tool.d || 10) / 2, tip = R / Math.tan(((tool.ang || 118) * Math.PI) / 360), zt = Math.min(a[2], b[2]);
      for (let k = Math.max(0, Math.ceil((zt - z0) / dz)); k <= n; k++) { const r = Math.min(R, ((z0 + k * dz - zt) / tip) * R); raise(k, r); this.bodyIn[k] = Math.max(this.bodyIn[k], r); }
      return bad;
    }
    const inside = op.inside || op.k === "bore" || op.k === "borefin", steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[2] - a[2]) / dz, Math.abs(b[0] - a[0]) / 0.1) / (rapid ? 4 : 1)));
    if (inside ? Math.max(a[0], b[0]) <= 0 : Math.min(a[0], b[0]) > this.R) return 0;
    const lo = Math.min(...shape.map((p) => p[0])), hi = Math.max(...shape.map((p) => p[0])), E = shape.map((p, i) => [p, shape[(i + 1) % shape.length]]);
    const edge = (z) => { let v = inside ? -Infinity : Infinity; for (const [p, w] of E) if ((p[0] <= z) !== (w[0] <= z) || p[0] === z) { const r = p[0] === w[0] ? p[1] : p[1] + ((z - p[0]) / (w[0] - p[0])) * (w[1] - p[1]); v = inside ? Math.max(v, r) : Math.min(v, r); } return v; };
    for (let s = 0; s <= steps; s++) {
      const r = a[0] + ((b[0] - a[0]) * s) / steps, z = a[2] + ((b[2] - a[2]) * s) / steps;
      for (let k = Math.max(0, Math.ceil((z + lo - z0) / dz)); k <= Math.min(n, Math.floor((z + hi - z0) / dz)); k++) { const e = edge(z0 + k * dz - z); if (Number.isFinite(e)) (inside ? raise : lower)(k, r + e); }
    }
    return bad;
  }
  // How deep the insert's holder goes into the material on this piece of the way, and how far the tool goes behind the stock, where the
  // chuck is: { part, chuck } in mm. Keeps its own outline, cut by the insert in its real size: the endless edges of cut() would take
  // away what the holder runs into. To be called for every piece, in their order.
  body(q, tool, op) {
    const { z0, dz, n, bodyOut: O, bodyIn: I } = this, { a, b } = q, no = { part: 0, chuck: 0 };
    if (LIVE.includes(op.k) || op.k === "fgroove") return no;
    if (this.of?.tool !== tool || this.of.op !== op) { const T = turnTool(tool, op); this.of = { tool, op, T, tip: T && reach([T.insert.P], dz), hold: T && reach([...T.solids.map((p) => p.P), ...T.bars.map((p) => [[p.z0, p.r - p.R], [p.z1, p.r - p.R], [p.z1, p.r + p.R], [p.z0, p.r + p.R]])], dz) }; }
    const { T, tip, hold } = this.of;
    if (!T) return no;
    const over = Math.min(a[0], b[0]) > this.R || Math.min(a[2], b[2]) > this.z1 + 0.5; // on its way outside the stock only the chuck counts
    let part = 0;
    const steps = over ? 0 : Math.max(1, Math.ceil(Math.max(Math.abs(b[2] - a[2]) / dz, Math.abs(b[0] - a[0]) / 0.2) / (q.rapid ? 2 : 1)));
    for (let s = 0; s <= steps && !over; s++) {
      const r = a[0] + ((b[0] - a[0]) * s) / steps, z = a[2] + ((b[2] - a[2]) * s) / steps, at = Math.round((z - z0) / dz), on = (L, f) => { for (let i = Math.max(0, -(at + L.k)), e = Math.min(L.lo.length - 1, n - at - L.k); i <= e; i++) if (L.lo[i] < 1e9) f(at + L.k + i, r + L.lo[i], r + L.hi[i]); };
      on(tip, T.inside ? (k, lo, hi) => { if (hi > I[k]) I[k] = hi; } : (k, lo) => { if (lo < O[k]) O[k] = Math.max(0, lo); });
      if (s % 4 === 0 || s === steps) on(hold, T.inside ? (k, lo, hi) => { if (O[k] > I[k]) part = Math.max(part, Math.min(Math.max(hi, -lo), O[k]) - I[k]); } : (k, lo) => { if (O[k] > I[k]) part = Math.max(part, O[k] - Math.max(lo, I[k])); });
    }
    const back = T.inside ? 0 : z0 - Math.min(a[2], b[2]) - Math.min(tip.k, hold.k) * dz; // an inside tool may go into the bore of the chuck
    return { part: part > 0.05 ? part : 0, chuck: back > dz + 0.05 ? back : 0 };
  }
}
// The least and the greatest radius of outlines at every step of length: { k: first step, lo, hi }
function reach(L, dz) {
  const Z = L.flat().map((p) => p[0]), k = Math.floor(Math.min(...Z) / dz + 1e-6), m = Math.ceil(Math.max(...Z) / dz - 1e-6) - k, lo = new Float32Array(m + 1).fill(1e9), hi = new Float32Array(m + 1).fill(-1e9);
  for (const P of L) P.forEach((p, i) => {
    const q = P[(i + 1) % P.length], [u, v] = p[0] <= q[0] ? [p, q] : [q, p], put = (j, r) => { if (j >= 0 && j <= m) { lo[j] = Math.min(lo[j], r); hi[j] = Math.max(hi[j], r); } };
    for (let j = Math.ceil(u[0] / dz - 1e-6); j <= v[0] / dz + 1e-6; j++) put(j - k, v[0] - u[0] < 1e-9 ? u[1] : u[1] + ((Math.min(v[0], Math.max(u[0], j * dz)) - u[0]) / (v[0] - u[0])) * (v[1] - u[1]));
  });
  return { k, lo, hi };
}
