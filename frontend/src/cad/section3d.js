// Sections of the 3D model: what each kind takes away, the faces it opens, and how the drawing is told about it.
// A section lies in the frame F of its plane: u and v along F.x and F.y, w along F.n. The plane is at w = d; q.line and q.c are measured from there.
import { STD_FRAMES, fromFrame, toFrame } from "./solid";

export const KINDS = [
  { k: "full", l: "Tam Kesit", label: "Tam Kesit", icon: "SquareSplitHorizontal", c: "SECTION3DFULL", tip: "Modeli bir düzlemle boydan boya keser" },
  { k: "half", l: "Yarım Kesit", label: "Yarım", icon: "ChartPie", c: "SECTION3DHALF", tip: "Bir çeyreği açar: bir yan kesit, öbür yan dış görünüş" },
  { k: "corner", l: "Köşe Kesiti", label: "Köşe", icon: "Box", c: "SECTION3DCORNER", tip: "Üç düzlemle bir köşeyi çıkarır" },
  { k: "step", l: "Kademeli Kesit", label: "Kademeli", icon: "ChartNoAxesColumnIncreasing", c: "SECTION3DSTEP", tip: "Aynı doğruda olmayan deliklerden basamaklı geçer" },
  { k: "aligned", l: "Döndürülmüş Kesit", label: "Döndürülmüş", icon: "RotateCw", c: "SECTION3DALIGNED", tip: "Kesişen iki düzlem: biri eksenden, öbürü açılı duran delikten geçer" },
  { k: "local", l: "Kısmi Kesit", label: "Kısmi", icon: "SquareDashed", c: "SECTION3DLOCAL", tip: "Yalnız seçilen bölgeyi istenen derinliğe kadar açar" },
  { k: "slice", l: "Profil Kesiti", label: "Profil", icon: "Layers", c: "SECTION3DSLICE", tip: "Yalnız kesilen yerdeki ince dilimi gösterir" },
];
export const kindOf = (q) => KINDS.find((x) => x.k === (q?.kind || "full"));
export const POINTS = new Set(["step", "aligned"]);

const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sideOf = (q) => (q.flip ? -1 : 1);
// The box of the bodies, seen from the plane: [least, most] along u, v and w
export function reachOf(bodies, F) {
  const R = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  for (const { bbox: b } of bodies) for (let i = 0; i < 8; i++) toFrame(F, [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]).forEach((v, k) => { R[k][0] = Math.min(R[k][0], v); R[k][1] = Math.max(R[k][1], v); });
  return R;
}
export const midOf = (bodies) => [0, 1, 2].map((i) => (Math.min(...bodies.map((b) => b.bbox[i])) + Math.max(...bodies.map((b) => b.bbox[i + 3]))) / 2);

// A plane leaned about its own two directions, in degrees
export function leaned(F, tilt = 0, turn = 0) {
  const spin = (p, q, deg) => { const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180); return [p.map((v, i) => v * c + q[i] * s), q.map((v, i) => v * c - p[i] * s)]; };
  const [y, n] = spin(F.y, F.n, tilt), [n2, x] = spin(n, F.x, turn);
  return { ...F, x, y, n: n2 };
}

// What a kind needs beside its plane, fitted to the model
export function fitted(q, bodies) {
  const R = reachOf(bodies, q.F), c = q.c || [(R[0][0] + R[0][1]) / 2, (R[1][0] + R[1][1]) / 2], along = q.along || "x", k = along === "x" ? 0 : 1, size = Math.max(R[0][1] - R[0][0], R[1][1] - R[1][0]) || 1, deep = R[2][1] - R[2][0];
  const out = { whole: [], side: 1, side2: 1, hatch: true, ...q, along, c };
  if (q.kind === "step" && !(q.line?.length >= 4)) out.line = [[R[k][0], 0], [c[k], 0], [c[k], (-sideOf(q) * deep) / 4], [R[k][1], (-sideOf(q) * deep) / 4]];
  if (q.kind === "aligned" && q.line?.length !== 3) out.line = [[R[k][0], 0], [c[k], 0], [c[k] + size / 2, (sideOf(q) * size) / 2]];
  if (q.kind === "local" && !q.size) out.size = [+(size * 0.4).toPrecision(2), +(size * 0.4).toPrecision(2)];
  if (q.kind === "slice" && !q.t) out.t = +(Math.max(size, deep) / 50).toPrecision(1);
  return out;
}

// The line of a stepped or an aligned section through places of the model
export function lineThrough(kind, P, R, k) {
  const A = P.map((p) => [p[k], p[2]]);
  if (kind === "aligned") {
    const [c, b = [c[0] + 1, c[1]]] = A, back = b[0] < c[0] - 1e-9;
    return [[back ? R[k][1] : R[k][0], c[1]], c, b];
  }
  const L = [];
  for (const p of A.sort((a, b) => a[0] - b[0])) if (!L.length || Math.abs(L[L.length - 1].w - p[1]) > 1e-6) L.push({ w: p[1], a: p[0], b: p[0] }); else L[L.length - 1].b = p[0];
  const out = [[Math.min(R[k][0], L[0].a), L[0].w]];
  for (let i = 1; i < L.length; i++) { const m = (L[i - 1].b + L[i].a) / 2; out.push([m, L[i - 1].w], [m, L[i].w]); }
  out.push([Math.max(R[k][1], L[L.length - 1].b), L[L.length - 1].w]);
  return out;
}

export function outline(q) {
  const [w, h] = q.size, n = 32;
  return q.round ? Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n; return [(Math.cos(t) * w) / 2, (Math.sin(t) * w) / 2]; }) : [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

/* What is taken away and the faces that open. big: farther than the model reaches.
   groups: each a list of { n, p }; a point is gone when for all of one group it lies on the side n of p.
   faces: { n, p, x, poly }: a cut face looks along n into the part taken away; poly are its corners. */
export function cutting(q, big) {
  const s = sideOf(q), F = q.F, ax = q.along === "y", k = ax ? 1 : 0, c = q.c || [0, 0], other = c[1 - k];
  // (a along the line, b across it, w from the plane)
  const at = (a, b, w) => fromFrame(F, ax ? b : a, ax ? a : b, q.d + w), way = (a, b, w) => add(add((ax ? F.y : F.x).map((v) => v * a), ax ? F.x : F.y, b), F.n, w);
  const H = (a, b, w, p) => ({ n: way(a, b, w), p }), front = H(0, 0, s, at(c[k], other, 0));
  const face = (h, x, poly) => ({ ...h, x, poly });
  const kind = q.kind || "full", X = way(1, 0, 0), W = way(0, 0, 1);
  if (kind === "slice") {
    const back = H(0, 0, -s, at(c[k], other, -s * q.t)), sheet = (w) => [at(-big, -big, w), at(big, -big, w), at(big, big, w), at(-big, big, w)];
    return { groups: [[front], [back]], faces: [face(front, X, sheet(0)), face(back, X, sheet(-s * q.t))] };
  }
  if (kind === "half" || kind === "corner") {
    const e = q.side || 1, e2 = q.side2 || 1, a = c[k], b = other, A = a + e * big, corner = kind === "corner", B0 = corner ? b : -big, B1 = corner ? b + e2 * big : big, mid = H(e, 0, 0, at(a, b, 0)), low = H(0, e2, 0, at(a, b, 0));
    const faces = [face(front, X, [at(a, B0, 0), at(A, B0, 0), at(A, B1, 0), at(a, B1, 0)]), face(mid, W, [at(a, B0, 0), at(a, B0, s * big), at(a, B1, s * big), at(a, B1, 0)])];
    if (corner) faces.push(face(low, X, [at(a, b, 0), at(A, b, 0), at(A, b, s * big), at(a, b, s * big)]));
    return { groups: [[front, mid, ...(corner ? [low] : [])]], faces };
  }
  if (kind === "step") {
    const L = [];
    for (let i = 0; i + 1 < q.line.length; i += 2) L.push({ a: i ? q.line[i][0] : -big, b: i + 2 < q.line.length ? q.line[i + 1][0] : big, w: q.line[i][1] });
    const groups = L.map((g, i) => [H(0, 0, s, at(g.a, 0, g.w)), ...(i ? [H(1, 0, 0, at(g.a, 0, g.w))] : []), ...(i < L.length - 1 ? [H(-1, 0, 0, at(g.b, 0, g.w))] : [])]);
    const faces = L.map((g) => face(H(0, 0, s, at(g.a, 0, g.w)), X, [at(g.a, -big, g.w), at(g.b, -big, g.w), at(g.b, big, g.w), at(g.a, big, g.w)]));
    for (let i = 1; i < L.length; i++) { const u = L[i - 1].w, w = L[i].w, a = L[i].a; if (u !== w) faces.push(face(H(s * (w - u) > 0 ? -1 : 1, 0, 0, at(a, 0, u)), W, [at(a, -big, u), at(a, big, u), at(a, big, w), at(a, -big, w)])); }
    return { groups, faces };
  }
  if (kind === "aligned") {
    const [, [a, w], [a2, w2]] = q.line, da = a2 - a, dw = w2 - w, l = Math.hypot(da, dw) || 1, t = da < 0 ? -1 : 1, one = H(0, 0, s, at(a, 0, w)), two = H((-t * s * dw) / l, 0, (t * s * da) / l || 0, at(a, 0, w));
    const far = [a + (da / l) * big, w + (dw / l) * big], quad = (p) => [at(a, -big, w), at(...p), at(p[0], big, p[2]), at(a, big, w)];
    const faces = [face(one, X, quad([a - t * big, -big, w])), face(two, way(da / l, 0, dw / l), quad([far[0], -big, far[1]]))];
    return { groups: s * dw > 0 ? [[one, two]] : [[one], [two]], faces };
  }
  if (kind === "local") {
    const L = outline(q).map(([u, v]) => [c[0] + u, c[1] + v]), P = (p, w) => fromFrame(F, p[0], p[1], q.d + w), walls = L.map((p, i) => {
      const r = L[(i + 1) % L.length], m = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1, n = add(F.x.map((v) => (-v * (r[1] - p[1])) / m), F.y, (r[0] - p[0]) / m);
      return { n, p: P(p, 0), x: F.n, poly: [P(p, 0), P(r, 0), P(r, s * big), P(p, s * big)], wall: true };
    });
    return { groups: [[front, ...walls.map(({ n, p }) => ({ n, p }))]], faces: [face(front, F.x, L.map((p) => P(p, 0))), ...walls] };
  }
  return { groups: [[front]], faces: [face(front, X, [at(-big, -big, 0), at(big, -big, 0), at(big, big, 0), at(-big, big, 0)])] };
}
export const goneAt = (groups, p, tol = 1e-6) => groups.some((g) => g.every((h) => dot(h.n, p) - dot(h.n, h.p) > tol));

// Pointed at a hole or a shaft: the plane has to hold its axis. Gives the frame and the direction the line runs in.
export function holding(F, axis) {
  if (!axis) return { F, along: null };
  const lies = (G) => Math.abs(dot(G.n, axis)) < 1e-3;
  if (!lies(F)) { const G = ["XZ", "YZ", "XY"].map((k) => STD_FRAMES[k]).find(lies); if (!G) return { F, along: null }; F = { ...G, o: F.o }; }
  return { F, along: Math.abs(dot(F.y, axis)) >= Math.abs(dot(F.x, axis)) ? "x" : "y" };
}

/* The same section for a drawing view: { n, x, cut, name, whole }. The view looks at the opened side, so a turned over section runs the other way in it. */
export function forDrawing(q) {
  const s = sideOf(q), n = q.F.n.map((v) => v * s || 0), x = q.F.x.map((v) => v * s || 0), kind = q.kind || "full", ax = q.along === "y", e = ax ? 1 : s, k = ax ? 1 : 0;
  if (kind === "corner") return null;
  const c = [...(q.c || [0, 0])], cut = { kind };
  if (q.line && POINTS.has(kind)) {
    const o = kind === "aligned" ? q.line[1] : [c[k], 0];
    c[k] = o[0];
    cut.o = fromFrame(q.F, c[0], c[1], q.d + o[1]);
    cut.line = q.line.map(([a, w]) => [e * (a - o[0]) || 0, s * (w - o[1]) || 0]);
    if (kind === "step" && e < 0) cut.line.reverse();
  } else cut.o = fromFrame(q.F, c[0], c[1], q.d);
  if (kind !== "full" && kind !== "slice" && kind !== "local") cut.along = ax ? "y" : "x";
  if (kind === "half") cut.side = (q.side || 1) * e;
  if (kind === "local") cut.loop = outline(q).map(([u, v]) => [s * u || 0, v]);
  return { n, x, cut, name: q.name, whole: q.whole || [] };
}
