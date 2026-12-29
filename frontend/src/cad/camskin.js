// The surface of a turned stock for the simulation, also with what driven tools have milled into it: triangles as lists of places P,
// normals V and colours C, and the dark lines at the corners E. Pure, no drawing.
import { sharp } from "./camsim";

export const ROWS = 32; // rows of a milled block, which is renewed as a whole
const OUT = [0.553, 0.608, 0.69].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)), IN = [0.55, 0.6, 0.68], CUT = [0.45, 0.72, 0.85], LID = [0.82, 0.55, 0.3], M = 90;
const live = (S, k) => k >= 0 && k <= S.n && S.out[k] > S.in[k] + 1e-6;
const list = () => { const P = [], V = [], C = [], put = (p, v, q) => { P.push(...p); V.push(...v); C.push(...q); }; return { P, V, C, quad: (a, b, d, e, va, vb, vd, ve, q) => { put(a, va, q); put(b, vb, q); put(d, vd, q); put(b, vb, q); put(e, ve, q); put(d, vd, q); } }; };

// Where something was milled: 1 for every row between two places along the axis. old, k0, k1: only what changed is looked at again
export function milledRows({ D, n, m }, old = null, k0 = 0, k1 = n) {
  const R = old ? old.slice() : new Uint8Array(n), any = (k) => { for (let i = k * (m + 1), e = i + m; i <= e; i++) if (D[i] < 1e9) return true; return false; };
  const a = old ? Math.max(0, k0 - 1) : 0, b = old ? Math.min(n - 1, k1) : n - 1;
  for (let k = a, was = any(a); k <= b; k++) { const next = any(k + 1); R[k] = was || next ? 1 : 0; was = next; }
  return R;
}
// What is only turned, all around or with a quarter taken out. rows: which ones milledSkin draws
export function turnedSkin(S, rows, open) {
  const L = list(), { quad } = L, E = [], sw = Math.PI * (open ? 1.5 : 2), n = open ? (M * 3) / 4 | 0 : M;
  // a straight piece of the outline turned around the axis; every piece has its own shading, so that corners stay corners
  const turnOf = ([za, ra], [zb, rb], q, s) => { const l = Math.hypot(zb - za, rb - ra) || 1, nr = (s * (zb - za)) / l, nz = (-s * (rb - ra)) / l; for (let j = 0; j < n; j++) { const u = (sw * j) / n, w = (sw * (j + 1)) / n, pt = (r, x, z) => [r * Math.cos(x), r * Math.sin(x), z], n0 = pt(nr, u, nz), n1 = pt(nr, w, nz); quad(pt(ra, u, za), pt(ra, w, za), pt(rb, u, zb), pt(rb, w, zb), n0, n1, n0, n1, q); } };
  const edge = ([z, r]) => { for (let j = 0; j < n; j++) for (const x of [j, j + 1]) E.push(r * Math.cos((sw * x) / n), r * Math.sin((sw * x) / n), z); };
  for (let k = 0; k <= S.n;) { // stretches with material
    if (!live(S, k)) { k++; continue; }
    let e = k; const milled = !!rows?.[k];
    while (e < S.n && live(S, e + 1) && !!rows?.[e] === milled) e++;
    if (e === k) { k++; continue; }
    const z = S.z0 + k * S.dz, O = sharp(S.out.subarray(k, e + 1), z, S.dz), I = sharp(S.in.subarray(k, e + 1).map((r) => Math.min(r, S.R)), z, S.dz);
    if (!milled) { for (let i = 1; i < O.length; i++) turnOf(O[i - 1], O[i], OUT, 1); O.forEach((q, i) => { const [a, b] = [O[i - 1], O[i + 1]], w = (x, y) => Math.atan2(y[1] - x[1], y[0] - x[0]); if (a && b && Math.abs(w(q, b) - w(a, q)) > 0.35) edge(q); }); }
    for (let i = 1; i < I.length; i++) if (I[i][1] > 1e-6 || I[i - 1][1] > 1e-6) turnOf(I[i - 1], I[i], IN, -1);
    if (!milled) for (const [i, s] of [[k, -1], [e, 1]]) if (!live(S, i + s)) { turnOf([S.z0 + i * S.dz, S.in[i]], [S.z0 + i * S.dz, S.out[i]], OUT, -s); edge([S.z0 + i * S.dz, S.out[i]]); } // the ends
    if (open) { // the two faces of the open quarter
      const at = (Q, x) => { let i = 1; while (i < Q.length - 1 && Q[i][0] < x) i++; const [a, b] = [Q[i - 1], Q[i]], l = b[0] - a[0]; return l < 1e-9 ? b[1] : a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / l))); };
      const Z = [...new Set([...O, ...I].map((q) => q[0]))].sort((p, q) => p - q);
      for (const a of [0, sw]) for (let i = 1; i < Z.length; i++) { const x = Z[i - 1] + 1e-6, y = Z[i] - 1e-6, pt = (r, w) => [r * Math.cos(a), r * Math.sin(a), w], v = a ? [-Math.sin(a), Math.cos(a), 0] : [0, -1, 0]; quad(pt(at(I, x), Z[i - 1]), pt(at(O, x), Z[i - 1]), pt(at(I, y), Z[i]), pt(at(O, y), Z[i]), v, v, v, v, LID); }
    }
    k = e;
    if (!live(S, k + 1)) k++;
  }
  return { P: L.P, V: L.V, C: L.C, E };
}
// The milled rows from k0 up to k1: places on the turned surface shaded round, cut ones as they lie
export function milledSkin(S, dent, rows, k0, k1) {
  const L = list(), { quad } = L, { D, m } = dent, m1 = m + 1, W = (2 * Math.PI) / m, R = (k, j) => Math.min(S.out[k], Math.max(S.in[k], D[k * m1 + j])), pt = (k, j, r = R(k, j)) => [r * Math.cos(j * W), r * Math.sin(j * W), S.z0 + k * S.dz];
  for (let i = k0; i < k1; i++) {
    if (!rows[i] || !live(S, i) || !live(S, i + 1)) continue;
    const dug = (j) => D[i * m1 + j] < 1e9 || D[(i + 1) * m1 + j] < 1e9, ends = [[i, -1], [i + 1, 1]].filter(([k, s]) => !live(S, k + s));
    for (let j = 0; j < m;) {
      const deep = dug(j) || dug(j + 1); let g = j + 1;
      if (!deep) while (g < m && g % 4 && !dug(g + 1)) g++;
      const A = pt(i, j), B = pt(i, g), C = pt(i + 1, j), E = pt(i + 1, g);
      if (!deep) { const v = (x) => [Math.cos(x * W), Math.sin(x * W), 0]; quad(A, B, C, E, v(j), v(g), v(j), v(g), OUT); } else {
        const u = B.map((v, x) => v - A[x] + E[x] - C[x]), w = C.map((v, x) => v - A[x] + E[x] - B[x]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...c) || 1, v = c.map((x) => x / l);
        quad(A, B, C, E, v, v, v, v, CUT);
      }
      for (const [k, s] of ends) { const v = [0, 0, s]; quad(pt(k, j, S.in[k]), pt(k, g, S.in[k]), pt(k, j), pt(k, g), v, v, v, v, OUT); }
      j = g;
    }
  }
  return { P: L.P, V: L.V, C: L.C };
}
