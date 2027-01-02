// Geometrical tolerances from the picked place in a plain 2D drawing. What a line or circle stands for is read from what is drawn
// around it: a centre line over the whole length makes a turned part with seats and shoulders, circles are holes, the rest are
// edges of flat faces. The rules and values are those of the 3D side (geotol.js). Pure functions.
import { add, dist, distToSeg, dimGeom, dot, entBox, mul, norm, perp, segs, sub, transform, gctx } from "./geom";
import { isAxis, isHidden, keywaysOf, spineOf } from "./features2d";
import { annotate } from "./autodraw";
import { onPaper } from "./pmiview";
import { geoTol } from "./machparts";
import { nextLetter } from "./pmi";

const SHAPES = new Set(["line", "arc", "circle", "polyline", "ellipse", "spline"]), FRAMES = /antet|çerçeve|frame|border|title/i, row = (c, v, ...d) => ({ c, v, d: d.filter(Boolean) });
const over = (a, b) => a[0] <= b[2] + 1e-3 && b[0] <= a[2] + 1e-3 && a[1] <= b[3] + 1e-3 && b[1] <= a[3] + 1e-3, inside = (a, b) => a[0] > b[0] && a[1] > b[1] && a[2] < b[2] && a[3] < b[3], close = (a, b, e = 2e-3) => Math.abs(a - b) < e;
const isDia = (e) => e.type === "dim" && e.kind === "linear" && /[Øø⌀]|%%c/i.test(`${e.pre || ""}${e.text || ""}`), tight = (e) => (e.tol && !["ted", "ref"].includes(e.tol.t)) || /\d\s*[A-Za-z]{1,2}\d|±/.test(e.text || "");

// The view that a drawn place belongs to: the outlines that hang together with it, lie around it or in it, and the centre lines over them
export function viewAt(ents, box) {
  const L = ents.filter((e) => SHAPES.has(e.type) && !FRAMES.test(e.layer || "")).map((e) => ({ e, b: entBox(e) })), wide = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const left = L.filter((q) => !isAxis(q.e)).sort((x, y) => x.b[0] - y.b[0]), open = new Set(), done = []; let parts = [];
  // outlines: what touches; sorted from left to right, so only the open ones are compared
  for (const q of left) {
    for (const c of open) if (c.b[2] < q.b[0] - 1e-3) { open.delete(c); done.push(c); }
    const hits = [...open].filter((c) => over(c.b, q.b) && c.L.some((x) => over(x.b, q.b))), n = { b: hits.reduce((s, c) => wide(s, c.b), q.b), L: [q, ...hits.flatMap((c) => c.L)] };
    hits.forEach((c) => open.delete(c)); open.add(n);
  }
  parts = [...done, ...open];
  // the border of a sheet is no part: proportions of drawing paper around several things that are no holes
  const paper = (c) => { const [w, h] = [c.b[2] - c.b[0], c.b[3] - c.b[1]], q = Math.max(w, h) / Math.min(w, h); return ((q > 1.4 && q < 1.42) || (q > 1.53 && q < 1.55)) && parts.filter((x) => x !== c && inside(x.b, c.b) && x.L.some((e) => e.e.type !== "circle")).length > 1; };
  const real = new Set(parts.filter((c) => !paper(c))), own = []; let b = [...box];
  for (let more = true; more;) { more = false; for (const c of real) if (over(c.b, b)) { b = wide(b, c.b); own.push(...c.L.map((q) => q.e)); real.delete(c); more = true; } }
  return { box: b, ents: [...own, ...L.filter((q) => isAxis(q.e) && over(q.b, b)).map((q) => q.e)] };
}
// What is there: { turned: { k, y0 }, seats: [{ r, lo, hi, dims, inner }], lines, circles }
export function readView(V, dims) {
  const shown = V.ents.filter((e) => !isAxis(e) && !isHidden(e)), S = shown.flatMap((e) => (e.type === "circle" ? [] : segs(e).filter((s) => s.t === "line" && dist(s.a, s.b) > 1e-3).map((s) => ({ t: "line", p1: s.a, p2: s.b, id: e.id }))));
  const circles = shown.filter((e) => e.type === "circle").map((e) => ({ t: "circle", c: e.c, r: e.r, id: e.id, dims: dims.filter((d) => d.kind === "diameter" && dist(d.c, e.c) < 1e-2 && close(d.r, e.r, 1e-2)) }));
  let turned = null; if (!circles.length) for (const k of [0, 1]) { const y0 = turned ? null : spineOf(V.ents, k); if (y0 !== null) turned = { k, y0 }; }
  const seats = [], slots = turned ? keywaysOf(V.ents, turned.k, turned.y0) : [];
  if (turned) {
    const { k, y0 } = turned, keys = new Set(slots.flatMap((q) => q.ids)), L = S.filter((s) => close(s.p1[1 - k], s.p2[1 - k]) && !keys.has(s.id)).map((s) => ({ r: s.p1[1 - k] - y0, lo: Math.min(s.p1[k], s.p2[k]), hi: Math.max(s.p1[k], s.p2[k]) }));
    const two = L.filter((a) => Math.abs(a.r) > 1e-3 && L.some((b) => close(a.r, -b.r) && b.lo < a.hi - 1e-3 && a.lo < b.hi - 1e-3)).map((a) => ({ ...a, r: Math.abs(a.r) })).sort((a, b) => a.lo - b.lo);
    for (const a of two) { const m = seats.find((s) => close(s.r, a.r) && (a.lo <= s.hi + 1e-3 || !two.some((q) => !close(q.r, a.r) && q.lo >= s.hi - 1e-3 && q.hi <= a.lo + 1e-3))); if (m) m.hi = Math.max(m.hi, a.hi); else seats.push({ t: "seat", r: a.r, lo: a.lo, hi: a.hi }); }
    for (const s of seats) {
      const mid = (s.lo + s.hi) / 2; s.inner = seats.some((q) => q.r > s.r + 1e-3 && q.lo < mid && q.hi > mid);
      s.dims = dims.filter((d) => isDia(d) && [d.p1, d.p2].every((p) => close(Math.abs(p[1 - k] - y0), s.r, 1e-2)) && close(d.p1[1 - k] + d.p2[1 - k], 2 * y0, 2e-2) && [d.p1, d.p2].some((p) => p[k] > s.lo - 1e-2 && p[k] < s.hi + 1e-2));
    }
  }
  return { turned, seats, slots, lines: S, circles };
}
// The thing that a pick means: e is the picked object (of a polyline its piece), p the place
function meant(R, e, p) {
  const { turned: t } = R;
  if (e.type === "dim") return (isDia(e) && R.seats.find((s) => s.dims.includes(e))) || (e.kind === "diameter" && R.circles.find((c) => c.dims.includes(e))) || null;
  if (e.type === "circle") return R.circles.find((c) => dist(c.c, e.c) < 1e-6 && close(c.r, e.r)) || null;
  if (e.type !== "line") return { t: "curve" };
  if (!t) return { t: "line", p1: e.p1, p2: e.p2 };
  const { k, y0 } = t, at = p[k], r = Math.abs(e.p1[1 - k] - y0);
  if (close(e.p1[1 - k], e.p2[1 - k])) {
    const q = R.slots.find((s) => s.w && s.w.some((w) => close(w, e.p1[1 - k], 6e-3)) && at > s.a - 1e-3 && at < s.b + 1e-3); if (q) return { t: "slot", q, w: q.w[1] - q.w[0], on: (q.a + q.b) / 2 };
    return R.seats.find((s) => close(s.r, r) && at > s.lo - 0.1 && at < s.hi + 0.1) || { t: "line", p1: e.p1, p2: e.p2 };
  }
  if (close(e.p1[k], e.p2[k])) return { t: "end", x: e.p1[k], r: Math.max(r, Math.abs(e.p2[1 - k] - y0)) };
  return { t: "cone", r: Math.max(r, Math.abs(e.p2[1 - k] - y0)) };
}
const length = (l) => dist(l.p1, l.p2), dirOf = (l) => norm(sub(l.p2, l.p1)), sameLine = (a, b) => [b.p1, b.p2].every((p) => distToSeg(p, add(a.p1, mul(dirOf(a), -1e4)), add(a.p2, mul(dirOf(a), 1e4))) < 1e-2);

// Does a datum stand on the face that is seen here from the front? It does on an edge of a view in line with this one, as wide or as high
function facesUs(ents, s, box) {
  if (!s.p) return false; const W = viewAt(ents, [...s.p, ...s.p]), i = [0, 1].find((k) => close(W.box[k], box[k], 1e-2) && close(W.box[k + 2], box[k + 2], 1e-2)); if (i === undefined) return false;
  return W.ents.some((e) => !isAxis(e) && !isHidden(e) && e.type !== "circle" && segs(e).some((l) => l.t === "line" && close(l.a[1 - i], l.b[1 - i]) && dist(l.a, l.b) > 0.1 * (box[i + 2] - box[i]) && distToSeg(s.p, l.a, l.b) < 0.1));
}

// → null, or { list: [{ rows, note?, datums: [{ letter, on }] }], thing, R, V }, the best first
export function suggest2d(ents, picked, p) {
  const box = picked.type !== "dim" ? entBox(picked) : (() => { const c = picked.kind === "diameter" ? add(picked.c, [picked.r, 0]) : picked.p1; return c ? [...c, ...c] : null; })(); if (!box) return null;
  const dims = ents.filter((e) => e.type === "dim"), V = viewAt(ents, box), R = readView(V, dims), f = meant(R, picked, p), signs = ents.filter((e) => e.type === "sym" && e.kind === "datum" && e.letter); if (!f) return null;
  const t = R.turned, size = Math.hypot(V.box[2] - V.box[0], V.box[3] - V.box[1]);
  // is this the thing that a datum on the drawing names? On a dimension line it names the axis of that size
  const names = (s, q) => {
    if (!s.p) return false; const onDim = (q.dims || []).some((d) => { const g = dimGeom(d); return (g.dl && distToSeg(s.p, ...g.dl) < 0.1) || [d.p1, d.p2].some((x) => x && dist(x, s.p) < 0.1); }); if (onDim) return true;
    if (q.t === "seat") return close(Math.abs(s.p[1 - t.k] - t.y0), q.r, 0.1) && s.p[t.k] > q.lo - 0.1 && s.p[t.k] < q.hi + 0.1;
    if (q.t === "circle") return close(dist(s.p, q.c), q.r, 0.1); return q.t === "line" && distToSeg(s.p, q.p1, q.p2) < 0.1;
  };
  const known = (q) => signs.find((s) => names(s, q)), option = (make, more = {}) => {
    const fresh = [], letter = (q) => { const s = q.letter || known(q)?.letter || fresh.find((d) => d.on === q)?.letter; if (s) return s; const l = nextLetter([...signs, ...ents.flatMap((e) => [e, ...(e.gt || [])]).filter((e) => e.datum).map((e) => ({ letter: e.datum })), ...fresh].map((d) => ({ k: "datum", letter: d.letter }))); fresh.push({ letter: l, on: q }); return l; };
    return { rows: make(letter), ...more, datums: fresh };
  };
  const seats = R.seats.filter((s) => !s.inner), mid = (s) => (s.lo + s.hi) / 2, biggest = (L, v) => L.reduce((m, q) => (!m || v(q) > v(m) + 1e-6 ? q : m), null), firm = (s) => s.dims.some(tight);
  const pair = (not) => {
    const T = seats.filter(firm), L = T.flatMap((a, i) => T.slice(i + 1).map((b) => [a, b])).sort((x, y) => (close(x[0].r, x[1].r) ? 0 : 1) - (close(y[0].r, y[1].r) ? 0 : 1) || Math.abs(mid(y[0]) - mid(y[1])) - Math.abs(mid(x[0]) - mid(x[1])))[0];
    if (L) return [...L].sort((a, b) => mid(a) - mid(b)); const one = T.find((q) => q !== not) || biggest(seats.filter((q) => q !== not), (q) => q.r * (q.hi - q.lo)); return one ? [one] : [];
  };
  const by = (P) => (l) => P.map(l).join("-"), done = (list) => ({ list, thing: f, R, V });
  if (f.t === "seat") {
    const d = 2 * f.r, P = f.inner ? [seats.find(firm) || biggest(seats, (q) => q.r * (q.hi - q.lo))].filter(Boolean) : pair(f), axis = by(P);
    if (P.includes(f) && P.length > 1) return done([option((l) => [row("⌭", geoTol(d, 5, 0.5)), row("↗", geoTol(d, 5), axis(l))]), option((l) => [row("⌰", geoTol(d, 5), axis(l))]), option((l) => [row("↗", geoTol(d, 5), axis(l))]), option(() => [row("⌭", geoTol(d, 5, 0.5))])]);
    // the only toleranced seat is what the others go by
    if (P.length && !f.inner && firm(f) && !firm(P[0])) return done([option(() => [row("⌭", geoTol(d, 5, 0.5))]), option((l) => [row("↗", geoTol(d, 6), axis(l))]), option((l) => [row("⌰", geoTol(d, 7), axis(l))])]);
    if (P.length) return done([option((l) => [row("↗", geoTol(d, f.inner ? 7 : 6), axis(l))]), ...(f.inner ? [] : [option((l) => [row("⌰", geoTol(d, 7), axis(l))])]), option((l) => [row("◎", `Ø${geoTol(d, f.inner ? 7 : 6)}`, axis(l))]), option(() => [row("⌭", geoTol(d, f.inner ? 7 : 6, 0.5))])]);
    return done([option(() => [row("⌭", geoTol(d, 7))]), option(() => [row("○", geoTol(d, 7))])]);
  }
  if (f.t === "slot") { const C = seats.find((s) => s.lo < f.on && s.hi > f.on), D = C ? [C] : pair(); return done([...(D.length ? [option((l) => [row("⌯", geoTol(f.w, 8), by(D)(l))]), option((l) => [row("∥", geoTol(f.q.b - f.q.a, 8), by(D)(l))])] : []), option(() => [row("⏥", geoTol(f.q.b - f.q.a, 7))])]); }
  if (f.t === "end" || f.t === "cone") {
    const P = pair(), axis = by(P), v = geoTol(2 * f.r, f.t === "end" ? 6 : 7), flat = option(() => [f.t === "end" ? row("⏥", geoTol(2 * f.r, 7)) : row("⌓", geoTol(size, 8))]);
    return done([...(P.length ? [option((l) => [row("↗", v, axis(l))]), ...(f.t === "end" ? [option((l) => [row("⊥", v, axis(l))])] : [])] : []), flat]);
  }
  const edges = R.lines.filter((l) => length(l) > 0.1 * size), free = signs.filter((s) => ![...R.lines, ...R.circles, ...R.seats].some((q) => names(s, q)) && facesUs(ents, s, V.box)).sort((a, b) => a.letter.localeCompare(b.letter))[0];
  // the edge that others go by: one with a datum first, then the longest, of equal ones the lowest or the left one
  const lead = (ok) => { const L = edges.filter((l) => !(f.t === "line" && sameLine(f, l)) && ok(l)); return L.find(known) || [...L].sort((a, b) => (close(length(a), length(b), 1e-2) ? 0 : length(b) - length(a)) || Math.min(a.p1[1], a.p2[1]) - Math.min(b.p1[1], b.p2[1]) || Math.min(a.p1[0], a.p2[0]) - Math.min(b.p1[0], b.p2[0]))[0] || null; };
  if (f.t === "circle") {
    const d = 2 * f.r, ring = R.circles.filter((c) => c !== f && dist(c.c, f.c) < 1e-2), whole = f.r > 0.49 * Math.max(V.box[2] - V.box[0], V.box[3] - V.box[1]), centre = ring.find((c) => c.dims.some(tight)) || (whole ? null : biggest(ring, (c) => c.r));
    if (whole && !centre) return done([option(() => [row("○", geoTol(d, 7))])]);
    if (centre && (centre.r > f.r || centre.dims.some(tight))) return done([option((l) => [row("↗", geoTol(d, 7), l(centre))]), option((l) => [row("◎", `Ø${geoTol(d, 7)}`, l(centre))]), option(() => [row("○", geoTol(d, 7, 0.5))])]);
    const round = R.circles.filter((c) => c.r > 0.49 * Math.max(V.box[2] - V.box[0], V.box[3] - V.box[1]))[0], B = round || lead(() => true), C = round || !B ? null : lead((l) => Math.abs(dot(dirOf(l), dirOf(B))) < 1e-3), D = [free, B, C].filter(Boolean), v = `Ø${geoTol(d, f.dims.some(tight) ? 8 : 11)}`, all = R.circles.filter((c) => close(c.r, f.r)).length;
    return done([...(D.length ? [...(all > 1 ? [option((l) => [row("⌖", v, ...D.map(l))], { note: `${all}×` })] : []), option((l) => [row("⌖", v, ...D.map(l))])] : []), ...(free ? [option(() => [row("⊥", `Ø${geoTol(d, 7)}`, free.letter)])] : []), option(() => [row("○", geoTol(d, 7))])]);
  }
  if (f.t === "curve") { const B = lead(() => true); return done([option(() => [row("⌓", geoTol(size, 9))]), ...(B ? [option((l) => [row("⌓", geoTol(size, 9), l(B))])] : [])]); }
  const u = dirOf(f), L = length(f), v = geoTol(L, 8), flat = option(() => [row("⏥", geoTol(L, 7))]), A = lead(() => true); if (!A) return done([flat]);
  const way = Math.abs(dot(u, dirOf(A))), sign = way > 1 - 1e-6 ? "∥" : way < 1e-3 ? "⊥" : "∠", to = option((l) => [row(sign, v, l(A))]);
  return done(L > length(A) + 1e-2 && !known(A) ? [flat, to] : [to, flat]);
}
// The size or edge that a sign for the axis of a thing stands on: { p, dir }
function onSize(d, flip) { const g = dimGeom(d), [a, b] = g.dl, low = a[0] + a[1] < b[0] + b[1] ? [a, b] : [b, a], [p, q] = flip ? [low[1], low[0]] : low; return { p, dir: norm(sub(p, q)) }; }

// Where the arrow of the tolerance points: a tolerance of an axis (Ø or ⌯) at the end of its size, all else at the picked place
export function arrowOf({ thing: f }, o, picked, p) {
  const d = f.dims?.find((q) => q.kind === "linear"); if (d && (/^Ø/.test(o.rows[0].v) || picked.type === "dim")) return onSize(d, true).p;
  const c = f.t === "circle" ? f : null; if (c) return add(c.c, mul(norm(dist(p, c.c) > 1e-6 ? sub(p, c.c) : [1, 1]), c.r));
  if (picked.type === "line") { const u = dirOf(picked), s = Math.max(0, Math.min(length(picked), dot(sub(p, picked.p1), u))); return add(picked.p1, mul(u, s)); }
  return p;
}
// The datums of an option as objects, clear of what is drawn; a diameter without a size gets one, because its datum stands on it
export function datumEnts({ R, V }, o, T, there) {
  const dims = [], datums = [], [cx, cy] = [(V.box[0] + V.box[2]) / 2, (V.box[1] + V.box[3]) / 2];
  o.datums.forEach(({ letter, on: q }, i) => {
    const base = { v: "v", letter };
    if (q.t === "seat") {
      const { k, y0 } = R.turned, d = q.dims[0], at = (x, y) => (k ? [y, x] : [x, y]), holes = R.slots.filter((x) => x.a < q.hi && x.b > q.lo), [x0, x1] = [q.lo, ...holes.flatMap((x) => [x.a, x.b]), q.hi].reduce((m, x, i, L) => (i % 2 && x - L[i - 1] > m[1] - m[0] ? [L[i - 1], x] : m), [0, 0]), m = (x0 + x1) / 2; // beside a keyway
      if (d) datums.push({ ...base, ...onSize(d, false) });
      else { dims.push({ v: "v", k: k ? "h" : "v", a: at(m, y0 - q.r), b: at(m, y0 + q.r), side: 0, clear: 1, pre: "Ø", name: `d${i}` }); datums.push({ ...base, on: `d${i}` }); }
    } else if (q.t === "circle") { const u = norm([q.c[0] <= cx ? -1 : 1, -1]); datums.push({ ...base, p: add(q.c, mul(u, q.r)), dir: u }); } else {
      const u = dirOf(q), m = mul(add(q.p1, q.p2), 0.5), n = perp(u), out = dot(sub(m, [cx, cy]), n) >= 0 ? n : mul(n, -1); datums.push({ ...base, p: add(q.p1, mul(sub(q.p2, q.p1), 0.3)), dir: out });
    }
  });
  if (!datums.length) return [];
  // the program that places them counts in millimetres on paper
  const A = gctx.anno, S = (k) => (e) => { const n = transform(e, [k, 0, 0, k, 0, 0]); return { ...n, ...(e.th ? { th: e.th } : {}), ...(e.anno && e.h ? { h: e.h } : {}), ...(e.tOff ? { tOff: e.tOff } : {}) }; }, small = (p) => mul(p, 1 / A);
  const r = onPaper(() => annotate({ dims: dims.map((d) => ({ ...d, a: small(d.a), b: small(d.b) })), datums: datums.map((d) => (d.p ? { ...d, p: small(d.p) } : d)) }, { id: "v" }, { bbox: V.box.map((x) => x / A), visible: [], hidden: [], hatches: [] }, 1, T, { there: there.map(S(1 / A)) }));
  return r.ents.map(({ vs, ...e }) => S(A)(e));
}
