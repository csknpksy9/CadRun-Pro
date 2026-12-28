// The stock as a solid for the simulation: how far every place of a grid is from the surface (less than 0: material). Unlike a field of
// heights it can hold undercuts, cuts from all around, holes beside the axis of a lathe and grooves in a face. Pure, no drawing.
import { cutting } from "./camtools";
import { sharp } from "./camsim";

const BLOCK = 24, FULL = 32000;
// How far a place is from a closed outline [[u, v]], negative inside
export function outlineDistance(P, u, v) {
  let best = Infinity, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[j], [bx, by] = P[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l > 0 ? Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / l)) : 0, x = u - ax - t * dx, y = v - ay - t * dy, d = x * x + y * y;
    if (d < best) best = d;
    if (ay > v !== by > v && u < ax + ((v - ay) / (by - ay)) * dx) inside = !inside;
  }
  return (inside ? -1 : 1) * Math.sqrt(best);
}
// The cutting part of a tool as a table of distances over [from the axis, above the tip]
function tableOf(t, h) {
  const C = cutting(t), top = C[C.length - 1][1], P = [...C, [0, top]], O = [...P, ...P.slice(1, -1).reverse().map(([r, z]) => [-r, z])], R = Math.max(...C.map((p) => p[0])), s = h / 4, m = 4 * h, nr = Math.ceil((R + m) / s) + 2, nz = Math.ceil((top + 2 * m) / s) + 2, T = new Float32Array(nr * nz);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nz; j++) T[i * nz + j] = outlineDistance(O, i * s, j * s - m);
  return { T, s, m, nr, nz, R, top };
}
export class SolidStock {
  // box: [x0, y0, z0, x1, y1, z1]; raw(x, y, z): the distance from the surface of the raw stock; cells: how many places in all
  constructor(box, raw, cells = 2.2e6) {
    const L = [0, 1, 2].map((i) => box[i + 3] - box[i]), h = Math.max(0.08, Math.cbrt((L[0] * L[1] * L[2]) / cells), Math.max(...L) / 900), N = L.map((l) => Math.ceil(l / h) + 5);
    Object.assign(this, { h, N, O: [0, 1, 2].map((i) => box[i] - 2 * h - ((N[i] - 5) * h - L[i]) / 2), unit: FULL / (4 * h), tables: new Map() });
    const [nx, ny, nz] = N, [x0, y0, z0] = this.O; this.F = new Int16Array(nx * ny * nz); this.by = new Uint8Array(nx * ny * nz);
    for (let i = 0, k = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let m = 0; m < nz; m++, k++) this.F[k] = this.short(raw(x0 + i * h, y0 + j * h, z0 + m * h));
    this.B = N.map((n) => Math.ceil(n / BLOCK)); this.dirty = new Uint8Array(this.B[0] * this.B[1] * this.B[2]).fill(1);
  }
  short(d) { const v = d * this.unit; return v > FULL ? FULL : v < -FULL ? -FULL : v; }
  // The distance from the surface at a place, up to 4 cells
  at(q) {
    const { h, N: [nx, ny, nz], O, F } = this, u = (q[0] - O[0]) / h, v = (q[1] - O[1]) / h, w = (q[2] - O[2]) / h, i = Math.floor(u), j = Math.floor(v), m = Math.floor(w);
    if (i < 0 || j < 0 || m < 0 || i >= nx - 1 || j >= ny - 1 || m >= nz - 1) return 4 * h;
    const a = u - i, b = v - j, c = w - m, k = (i * ny + j) * nz + m, X = ny * nz, line = (p) => F[p] * (1 - c) + F[p + 1] * c;
    return ((1 - a) * ((1 - b) * line(k) + b * line(k + nz)) + a * ((1 - b) * line(k + X) + b * line(k + X + nz))) / this.unit;
  }
  // Takes away what lies less than 0 deep in dist(x, y, z), within a box of the grid. Returns how deep that went into material.
  take(lo, hi, dist, mark) {
    const { h, N, O, F, by, unit } = this, [, ny, nz] = N, a = lo.map((v, i) => Math.max(0, Math.floor((v - O[i]) / h) - 1)), b = hi.map((v, i) => Math.min(N[i] - 1, Math.ceil((v - O[i]) / h) + 1)), skin = 1.2 * h * unit;
    let deep = 0, any = false;
    for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let m = a[2], k = (i * ny + j) * nz + m; m <= b[2]; m++, k++) {
      const was = F[k];
      if (was >= FULL) continue;
      const d = -dist(O[0] + i * h, O[1] + j * h, O[2] + m * h) * unit;
      if (d <= was) continue;
      if (was < 0 && d > 0) deep = Math.max(deep, Math.min(-was, d));
      F[k] = d > FULL ? FULL : d; any = true;
      if (d > -skin) by[k] = mark;
    }
    if (any) this.touch(a, b);
    return deep / unit;
  }
  touch(a, b) { const { B } = this, lo = a.map((v) => Math.max(0, Math.floor((v - 2) / BLOCK))), hi = b.map((v, i) => Math.min(B[i] - 1, Math.floor((v + 2) / BLOCK))); for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) this.dirty[(i * B[1] + j) * B[2] + k] = 1; }
  // One straight piece with a tool; da, db: the directions from the tip to the holder at its ends. Returns the depth in material, mm.
  cut({ a, b, da = [0, 0, 1], db = da }, tool, mark = 1) {
    const { h } = this;
    let q = this.tables.get(tool);
    if (!q) this.tables.set(tool, (q = tableOf(tool, h)));
    const { T, s, m, nr, nz, R, top } = q, look = (d, t) => { const i = Math.round(d / s), j = Math.round((t + m) / s); return i >= nr || j < 0 || j >= nz ? 1e3 : T[i * nz + j]; };
    const l = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...l), up = l[0] * da[0] + l[1] * da[1] + l[2] * da[2], side = Math.sqrt(Math.max(0, L * L - up * up)), turn = Math.hypot(da[0] - db[0], da[1] - db[1], da[2] - db[2]);
    const box = (P, d) => { const e = P[0].map((_, i) => R * Math.sqrt(Math.max(0, 1 - d[i] * d[i])) + h); return [0, 1, 2].map((i) => [Math.min(...P.map((p) => Math.min(p[i], p[i] + d[i] * top))) - e[i], Math.max(...P.map((p) => Math.max(p[i], p[i] + d[i] * top))) + e[i]]); };
    if (turn < 1e-6 && Math.abs(up) < 1e-6 * Math.max(1, L) && side > 0 && (side < 6 * R || l.filter((v) => Math.abs(v) > h).length < 2)) { // sideways: the whole piece at once
      const B = box([a, b], da), L2 = L * L;
      return this.take(B.map((p) => p[0]), B.map((p) => p[1]), (x, y, z) => { x -= a[0]; y -= a[1]; z -= a[2]; const t = x * da[0] + y * da[1] + z * da[2], w = Math.max(0, Math.min(1, (x * l[0] + y * l[1] + z * l[2]) / L2)); x -= t * da[0] + w * l[0]; y -= t * da[1] + w * l[1]; z -= t * da[2] + w * l[2]; return look(Math.sqrt(x * x + y * y + z * z), t); }, mark);
    }
    const n = Math.max(1, Math.ceil(side / Math.sqrt(0.8 * h * Math.max(R, h))), Math.ceil(side > h ? Math.abs(up) / (0.4 * h) : (2 * Math.abs(up)) / top), Math.ceil((turn * top) / h));
    let deep = 0;
    for (let i = 0; i <= n; i++) {
      const f = i / n, p = a.map((v, k) => v + l[k] * f), e = da.map((v, k) => v + (db[k] - v) * f), g = Math.hypot(...e) || 1, d = e.map((v) => v / g), B = box([p], d);
      deep = Math.max(deep, this.take(B.map((c) => c[0]), B.map((c) => c[1]), (x, y, z) => { x -= p[0]; y -= p[1]; z -= p[2]; const t = x * d[0] + y * d[1] + z * d[2]; x -= t * d[0]; y -= t * d[1]; z -= t * d[2]; return look(Math.sqrt(x * x + y * y + z * z), t); }, mark));
    }
    return deep;
  }
  // A tool that stands still while the part turns: rect [r0, r1] on the radius, everything above z
  ring(r0, r1, z, top, mark = 1) {
    return this.take([-r1, -r1, z], [r1, r1, top], (x, y, w) => { const r = Math.sqrt(x * x + y * y), u = Math.max(r0 - r, r - r1), v = z - w; return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v); }, mark);
  }
  // Takes away what the turned shape no longer has
  turned(T, mark = 0) {
    const D = profileDistance(T, this.h / 2), R = Math.max(...T.out, T.R) + 3 * this.h;
    this.take([-R, -R, T.z0 - 3 * this.h], [R, R, T.z1 + 3 * this.h], (x, y, z) => -D(Math.sqrt(x * x + y * y), z), mark);
  }
  // The surface of one block as triangles: { P, N, by }, or null when nothing changed there
  mesh(b) {
    if (!this.dirty[b]) return null;
    this.dirty[b] = 0;
    const { N: [nx, ny, nz], O, h, F, by, B } = this, X = ny * nz, Y = nz, lo = [Math.floor(b / (B[1] * B[2])), Math.floor(b / B[2]) % B[1], b % B[2]].map((v) => v * BLOCK), hi = [nx, ny, nz].map((n, i) => Math.min(n - 1, lo[i] + BLOCK)), V = new Map(), P = [], M = [], C = [], I = [];
    const vert = (i, j, m) => { // the middle of the places where the edges of a cell meet the surface
      const k = i * X + j * Y + m, was = V.get(k);
      if (was !== undefined) return was;
      let n = 0, x = 0, y = 0, z = 0;
      const e = (p, q, di, dj, dm, ax) => { const u = F[p], v = F[q]; if (u < 0 === v < 0) return; const t = u / (u - v); n++; x += di + (ax === 0 ? t : 0); y += dj + (ax === 1 ? t : 0); z += dm + (ax === 2 ? t : 0); };
      for (let s = 0; s < 2; s++) for (let t = 0; t < 2; t++) { e(k + s * Y + t, k + X + s * Y + t, 0, s, t, 0); e(k + s * X + t, k + Y + s * X + t, s, 0, t, 1); e(k + s * X + t * Y, k + 1 + s * X + t * Y, s, t, 0, 2); }
      n = n || 1;
      const a = x / n, c = y / n, d = z / n, id = P.length / 3; P.push(O[0] + (i + a) * h, O[1] + (j + c) * h, O[2] + (m + d) * h);
      let gx = 0, gy = 0, gz = 0, tone = 0;
      for (let s = 0; s < 8; s++) { const di = s >> 2, dj = (s >> 1) & 1, dm = s & 1, q = k + di * X + dj * Y + dm, v = F[q]; gx += di ? v : -v; gy += dj ? v : -v; gz += dm ? v : -v; if (by[q] > tone) tone = by[q]; }
      const g = Math.hypot(gx, gy, gz) || 1; M.push(gx / g, gy / g, gz / g); C.push(tone); V.set(k, id);
      return id;
    };
    for (let i = Math.max(1, lo[0]); i < hi[0]; i++) for (let j = Math.max(1, lo[1]); j < hi[1]; j++) for (let m = Math.max(1, lo[2]), k = i * X + j * Y + m; m < hi[2]; m++, k++) {
      const s = F[k] < 0, quad = (p, q, r, t, flip) => (flip ? I.push(p, r, q, q, r, t) : I.push(p, q, r, q, t, r));
      if (s !== F[k + X] < 0) quad(vert(i, j - 1, m - 1), vert(i, j, m - 1), vert(i, j - 1, m), vert(i, j, m), !s);
      if (s !== F[k + Y] < 0) quad(vert(i - 1, j, m - 1), vert(i, j, m - 1), vert(i - 1, j, m), vert(i, j, m), s);
      if (s !== F[k + 1] < 0) quad(vert(i - 1, j - 1, m), vert(i, j - 1, m), vert(i - 1, j, m), vert(i, j, m), !s);
    }
    return { P, N: M, by: C, I };
  }
}
// The distance from the outline of a turned shape as a function of (r, z), negative in the material
export function profileDistance(T, s) {
  const live = (k) => k >= 0 && k <= T.n && T.out[k] > T.in[k] + 1e-6, L = [];
  for (let k = 0; k <= T.n; k++) {
    if (!live(k)) continue;
    let e = k; while (live(e + 1)) e++;
    const O = sharp(T.out.subarray(k, e + 1), T.z0 + k * T.dz, T.dz), I = sharp(T.in.subarray(k, e + 1), T.z0 + k * T.dz, T.dz);
    L.push([...O.map(([z, r]) => [r, z]), ...[...I].reverse().map(([z, r]) => [r > 1e-6 ? r : -r - 50, z])]); // solid in the middle: no wall there
    k = e;
  }
  const m = 4, z0 = T.z0 - m, nr = Math.ceil((T.R + 2 * m) / s) + 2, nz = Math.ceil((T.z1 - T.z0 + 2 * m) / s) + 2, D = new Float32Array(nr * nz);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nz; j++) { let d = 1e3; for (const P of L) d = Math.min(d, outlineDistance(P, i * s, z0 + j * s)); D[i * nz + j] = d; }
  return (r, z) => { const u = r / s, v = (z - z0) / s, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nr - 1 || j >= nz - 1) return 1e3; const a = u - i, b = v - j, k = i * nz + j; return (1 - a) * ((1 - b) * D[k] + b * D[k + 1]) + a * ((1 - b) * D[k + nz] + b * D[k + nz + 1]); };
}
// The raw stock of a milled setup, from its outline seen from above
export function rawOf(res) {
  const [, , z0, , , z1] = res.box, L = (res.outline || []).map((q) => { const P = []; for (let i = 0; i + 1 < q.length; i += 2) P.push([q[i], q[i + 1]]); return P; }), was = new Map();
  return (x, y, z) => { const key = `${x},${y}`; let d = was.get(key); if (d === undefined) { let n = 0, m = Infinity; for (const P of L) { const v = outlineDistance(P, x, y); if (v < 0) n++; m = Math.min(m, Math.abs(v)); } d = n % 2 ? -m : m; if (was.size > 4) was.clear(); was.set(key, d); } return Math.max(d, z - z1, z0 - z); };
}
