// What the 3D model says of itself, brought onto its technical drawing: sizes with their tolerances, geometrical tolerances,
// datums, surface texture, welds and notes, each in the view that shows it best, clear of what is already there. Pure functions.
//   M = { pmi, info, marks, bodies } of what the sheet shows; a view is { id, role, n, x, y, p: origin on the paper, k: scale, got: its projection }
// An object made here knows its source: pmi (id of the 3D entry), pv (the view), was (what the model said, so that a change by hand is kept).
import { add, boxOf, dist, distToSeg, gctx, mul, norm, segInter, span, sub, transform, uid } from "./geom";
import { along, cross, dot, fullRound, holesOf, hollow, len, plus, refOf, sameAxis, sub as minus, unit } from "./bodyfaces";
import { DIMS, find, measure, touch } from "./pmi";
import { annotate, endOf, spot } from "./autodraw";
import { quickDims } from "./quickdim";
import { isAxis, isHidden, isThread, spineOf } from "./features2d";
import { sheetGeom, titleBlock } from "./sheet";
import { viewEntities } from "./views";
import { threadGroups, threadSpot, threadText } from "./threadnotes";
import { bornOf, canHang, hung, ofAxis } from "./callouts";
import { word } from "@/i18n";

const NONE = 9, HID = 4;
const to = (V, P) => [dot(P, V.x), dot(P, V.y)], flat = (V, n) => Math.abs(dot(n, V.n)) < 1e-6, faces = (V, n) => along(n, V.n);

// ---------- what is seen in a view ----------
const offCurve = (s, p) => {
  if (s.t === "line") return distToSeg(p, s.p1, s.p2);
  if (s.t === "poly") return Math.min(...s.pts.slice(1).map((q, i) => distToSeg(p, s.pts[i], q)));
  const a = Math.atan2(p[1] - s.c[1], p[0] - s.c[0]), on = s.t !== "arc" || span(s.a0, a) <= span(s.a0, s.a1) + 1e-3 || span(s.a0, a) > 2 * Math.PI - 1e-3;
  return on ? Math.abs(dist(p, s.c) - s.r) : Infinity;
};
// 0: on a visible line, 4: on a hidden one, 9: on none
const seen = (V, p) => { const t = 0.02 + 1e-4 * Math.max(V.got.bbox[2] - V.got.bbox[0], V.got.bbox[3] - V.got.bbox[1]); return V.got.visible.some((s) => offCurve(s, p) < t) ? 0 : V.got.hidden.some((s) => offCurve(s, p) < t) ? HID : NONE; };
// How many visible lines run across the stretch a-b, its ends apart
const crossed = (V, a, b) => V.got.visible.filter((s) => s.t === "line" && segInter({ t: "line", a, b }, { t: "line", a: s.p1, b: s.p2 }).some((p) => dist(p, a) > 0.05 && dist(p, b) > 0.05)).length;
const FR = [0.5, 0.35, 0.65, 0.2, 0.8, 0.08, 0.92, 0.04, 0.96];
// A round face seen from its side: places on it by t along the axis and s across
function sideOf(q, V) {
  if (!flat(V, q.n)) return null;
  const a = norm(to(V, q.n)), u = [-a[1], a[0]], c = to(V, q.o), D = q.pts.map((p) => sub(to(V, p), c)), T = D.map((d) => d[0] * a[0] + d[1] * a[1]);
  return { a, u, c, t0: Math.min(...T), t1: Math.max(...T), at: (t, s) => add(c, add(mul(a, t), mul(u, s))) };
}
const ringSeen = (V, c, r) => { const L = Array.from({ length: 12 }, (_, i) => seen(V, add(c, [r * Math.cos((i * Math.PI) / 6 + 0.1), r * Math.sin((i * Math.PI) / 6 + 0.1)]))); return L.filter((x) => !x).length >= 4 ? 0 : L.filter((x) => x < NONE).length >= 4 ? HID : NONE; };
const isRound = (q) => q.kind === "axis" && !!q.r;
const outer = (q) => q.f && q.f.t === "cylinder" && !hollow(q.b, q.f);

// ---------- one entry in one view: { score, el } or null ----------
const lie = (d) => (Math.abs(d[1]) < 1e-6 ? "h" : Math.abs(d[0]) < 1e-6 ? "v" : "al");
const text = (e) => ({ ...(e.pre ? { pre: e.pre } : {}), ...(e.suf ? { suf: e.suf } : {}), ...(e.tol ? { tol: e.tol } : {}) });
function diaIn(e, q, V) {
  if (faces(V, q.n)) { const c = to(V, q.o), d = sub(to(V, e.at), c); return { score: ringSeen(V, c, q.r) + (outer(q) ? 2 : 0), el: { k: "dia", c, r: q.r, ang: dist(d, [0, 0]) > 1e-6 ? (Math.atan2(d[1], d[0]) * 180) / Math.PI : 50, ...text(e) } }; }
  const s = q.f && fullRound(q.b, q.f) && sideOf(q, V); if (!s) return null;
  let best = null;
  for (const f of FR) { const t = s.t0 + (s.t1 - s.t0) * f, a = s.at(t, -q.r), b = s.at(t, q.r), w = Math.max(seen(V, a), seen(V, b)) + 0.04 * crossed(V, a, b); if (!best || w < best.w) best = { w, a, b }; }
  let { a, b } = best; const k = lie(sub(b, a)), i = k === "h" ? 0 : 1; if (a[i] > b[i]) [a, b] = [b, a];
  return { score: best.w + (outer(q) ? 0 : 1), el: { k, a, b, side: 0, clear: 1, ...text(e), pre: `${e.pre || ""}Ø`, range: [s.t0, s.t1].map((t) => s.at(t, 0)) } };
}
function radIn(e, q, V) {
  if (!faces(V, q.n)) return null;
  const c = to(V, q.o), m = q.pts.reduce((s, p) => add(s, mul(to(V, p), 1 / q.pts.length)), [0, 0]), d = sub(m, c), u = dist(d, [0, 0]) > 1e-6 ? norm(d) : [0.7, 0.7];
  return { score: seen(V, add(c, mul(u, q.r))), el: { k: "rad", c, r: q.r, ang: (Math.atan2(u[1], u[0]) * 180) / Math.PI, ...text(e) } };
}
function distIn(e, Q, V, m) {
  const [a2, b2] = m.lines[2], n = unit(minus(b2, a2)); if (!flat(V, n)) return null;
  const d = to(V, n), w = [-d[1], d[0]], box = V.got.bbox, mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], k = lie(d), up = k === "h" ? [0, 1] : k === "v" ? [1, 0] : w, near = sub(to(V, e.at), mid), side = near[0] * up[0] + near[1] * up[1] < 0 ? -1 : 1;
  const place = (q) => {
    if (isRound(q) && faces(V, q.n)) { const c = to(V, q.o); return { p: c, s: ringSeen(V, c, q.r) }; }
    const s = q.f && isRound(q) && sideOf(q, V), P = s ? [s.at(s.t0, 0), s.at(s.t1, 0)] : q.pts.map((p) => to(V, p)), L = P.map((p) => ({ p, h: side * (p[0] * up[0] + p[1] * up[1]), s: s ? 2 : seen(V, p) })).sort((x, y) => x.s - y.s || y.h - x.h);
    return L[0];
  };
  const [A, B] = Q.length > 1 ? Q.map(place) : [Q[0].pts[0], Q[0].pts[Q[0].pts.length - 1]].map((p) => { const q = to(V, p); return { p: q, s: seen(V, q) }; });
  let [a, b] = [A.p, B.p]; const i = k === "v" ? 1 : 0; if (k !== "al" && a[i] > b[i]) [a, b] = [b, a];
  if (k === "al") b = add(a, mul(d, (b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1])); // measured square to the faces
  return { score: A.s + B.s, el: { k, a, b, side, ...text(e) } };
}
function angleIn(e, Q, V) {
  if (Q.some((q) => !flat(V, q.n))) return null;
  const L = Q.map((q) => { const P = q.pts.map((p) => to(V, p)); let best = [P[0], P[0]]; for (const p of P) for (const r of [best[0], best[1]]) if (dist(p, r) > dist(...best)) best = [p, r]; return best; }), [u, v] = L.map(([p, q]) => sub(q, p)), det = u[0] * v[1] - u[1] * v[0]; if (Math.abs(det) < 1e-9) return null;
  const w = sub(L[1][0], L[0][0]), c = add(L[0][0], mul(u, (w[0] * v[1] - w[1] * v[0]) / det)), end = (l) => (dist(l[0], c) > dist(l[1], c) ? l[0] : l[1]);
  return { score: Math.max(...L.map((l) => seen(V, mul(add(...l), 0.5)))), el: { k: "ang", c, a: end(L[0]), b: end(L[1]), ...text(e) } };
}
// Where a sign can stand on a face or edge: { score, p, dir: away from the material, span: the whole of a level surface }
function spotIn(e, q, V, want, off = []) {
  const on = touch(q, e.on || q.p), o = to(V, on), pull = e.at ? sub(to(V, e.at), o) : [0, 0], box = V.got.bbox, mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], away = (p) => (dist(p, mid) > 1e-6 ? norm(sub(p, mid)) : [0, 1]);
  const first = (L) => L.reduce((a, b) => (b.score < a.score ? b : a));
  if (q.f && q.kind === "plane") {
    if (!flat(V, q.n)) return null;
    const dir = norm(to(V, q.n)), a = [-dir[1], dir[0]], T = q.pts.map((p) => { const d = sub(to(V, p), o); return d[0] * a[0] + d[1] * a[1]; }), t0 = Math.min(...T), t1 = Math.max(...T), at = (t) => add(o, mul(a, t)), L = [...(want ? [] : [0]), ...FR.map((f) => t0 + (t1 - t0) * f)].map((t) => ({ score: seen(V, at(t)), p: at(t), dir })), b = first(L);
    return { ...b, ...(dir[1] > 0.999 && L.every((x) => !x.score) ? { span: [at(t0)[0], at(t1)[0]].sort((x, y) => x - y) } : {}) };
  }
  if (q.f && isRound(q) && q.f.t === "cylinder") {
    if (faces(V, q.n)) { const c = to(V, q.o), u0 = dist(pull, [0, 0]) > 1e-6 ? norm(pull) : [0.6, 0.8], L = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, 3.1].map((w) => { const u = [u0[0] * Math.cos(w) - u0[1] * Math.sin(w), u0[0] * Math.sin(w) + u0[1] * Math.cos(w)], p = add(c, mul(u, q.r)); return { score: seen(V, p) + (outer(q) ? 1 : 0), p, dir: outer(q) ? u : mul(u, -1) }; }); return first(L); }
    const s = sideOf(q, V); if (!s) return null;
    // an arrow in line with the size would speak of the axis, so it keeps away from the middle, where sizes stand
    const mid1 = (s.t0 + s.t1) / 2, by = (p, x) => (e.k === "datum" ? 0 : (off.some((z) => dist(z, p) * V.k < 5) ? 0.4 : 0) + (Math.abs(x - mid1) * V.k < 5 ? 0.3 : 0));
    const t = (o[0] - s.c[0]) * s.a[0] + (o[1] - s.c[1]) * s.a[1], way = pull[0] * s.u[0] + pull[1] * s.u[1] < 0 ? -1 : 1, L = [want || way, -(want || way)].flatMap((w) => [t, ...FR.map((f) => s.t0 + (s.t1 - s.t0) * f)].map((x) => ({ score: seen(V, s.at(x, w * q.r)) + (outer(q) ? 0 : 0.5) + by(s.at(x, w * q.r), x) + (w === (want || way) ? 0 : 0.35), p: s.at(x, w * q.r), ...(outer(q) ? { dir: mul(s.u, w) } : {}) })));
    return first(L);
  }
  const P = q.pts.map((p) => to(V, p)).sort((x, y) => dist(x, o) - dist(y, o)), L = [o, ...P.slice(0, 12)].map((p) => ({ score: seen(V, p) + 0.5, p, dir: away(p) }));
  return first(L);
}

// ---------- every entry in its best view ----------
export const contentOf = (el) => { const { tol, pre, suf, sym = {}, rows, letter, text: t } = el; return JSON.parse(JSON.stringify(rows ? { rows, note: sym.note, around: sym.around } : letter ? { letter } : t != null && !el.k ? { text: t } : el.k ? { tol, pre, suf } : sym)); };
const key = (r) => `${r.f || r.e}|${r.i ?? 0}`;
// → { els: [{ id, kind, v, … }], left: entries that no view shows }. prefer: Map of id → the view it stands in now
export function elements(M, views, prefer = new Map()) {
  const els = [], left = [], flatViews = views.filter((V) => V.role !== "iso" && V.got), dims = new Map();
  const best = (e, f) => { let b = null; flatViews.forEach((V, i) => { const r = f(V); if (!r || r.score >= NONE) return; const score = r.score + i * 0.1 - (prefer.get(e.id) === V.id ? 100 : 0); if (!b || score < b.score) b = { ...r, score, V }; }); return b; };
  const L = (M.pmi || []).map((e) => ({ e, Q: e.refs.map((r) => find(M.bodies, r)) }));
  const put = (e, kind, V, el) => { const x = { ...el, id: e.id, kind, v: V.id }; x.tag = { pmi: e.id, pv: V.id, was: contentOf(x), ...(e.prec != null ? { prec: e.prec } : {}) }; els.push(x); return x; };
  for (const { e, Q } of L.filter(({ e }) => DIMS.has(e.k))) {
    const m = Q.every(Boolean) ? measure(e.k, Q, e.at) : { error: 1 }; if (m.error) { left.push(e.id); continue; }
    const b = best(e, (V) => (e.k === "dia" ? diaIn(e, Q[0], V) : e.k === "rad" ? radIn(e, Q[0], V) : e.k === "angle" ? angleIn(e, Q, V) : distIn(e, Q, V, m)));
    if (!b) { left.push(e.id); continue; }
    put(e, "dims", b.V, { ...b.el, name: e.id }); if (b.el.k !== "al") for (const r of e.k === "dist" ? [] : e.refs) dims.set(key(r), { V: b.V, name: e.id }); if (e.k === "dist" && b.el.k !== "al") dims.set(e.refs.map(key).sort().join(), { V: b.V, name: e.id });
  }
  for (const { e, Q } of L.filter(({ e }) => !DIMS.has(e.k))) {
    const q = Q[0]; if (!q) { left.push(e.id); continue; }
    // what speaks of an axis or a middle plane stands on the line of its size
    const row = e.rows?.[0], axis = isRound(q) && (e.k === "datum" || ofAxis(e.rows)), own = axis ? dims.get(key(e.refs[0])) : row?.c === "⌯" && e.refs.length > 1 ? dims.get(e.refs.map(key).sort().join()) : null;
    const extra = { note: e.note || (e.k === "gtol" && e.refs.length > 1 && row?.c === "⌖" ? `${e.refs.length}×` : undefined), around: e.around }, rings = (V) => { const L = e.k === "gtol" ? Q.filter((x) => x && isRound(x) && faces(V, x.n)) : []; return L.length ? { holes: L.map((x) => to(V, x.o)), r: L[0].r, even: L.length === Q.length && L.every((x) => Math.abs(x.r - L[0].r) < 1e-4) } : {}; };
    if (own) { put(e, e.k === "datum" ? "datums" : "tols", own.V, { on: own.name, ...(e.k === "datum" ? { letter: e.letter } : { rows: e.rows, sym: extra, ...rings(own.V) }) }); continue; }
    const b = best(e, (V) => spotIn(e, q, V, e.k === "datum" && isRound(q) ? -1 : 0, isRound(q) ? els.filter((x) => x.range && x.v === V.id).flatMap((x) => [x.a, x.b]) : [])); if (!b) { left.push(e.id); continue; }
    const at = { p: b.p, dir: b.dir };
    if (e.k === "datum") put(e, "datums", b.V, { ...at, dir: b.dir || [0, -1], letter: e.letter });
    else if (e.k === "gtol") put(e, "tols", b.V, { ...at, rows: e.rows, sym: extra, ...rings(b.V) });
    else if (e.k === "rough") put(e, "rough", b.V, { ...at, ...(b.span ? { span: b.span } : {}), a: e.a, sym: { base: e.base || "mrr", a: e.a, a2: e.a2, c: e.c, lay: e.lay, allow: e.allow, around: e.around } });
    else if (e.k === "weld") put(e, "welds", b.V, { ...at, sym: { weld: e.weld, side: e.side, size: e.size, len: e.len, process: e.process, around: e.around, site: e.site } });
    else if (e.k === "note") put(e, "words", b.V, { ...at, text: e.text });
    else left.push(e.id);
  }
  if (M.threads) for (const g of threadGroups(flatViews.find((V) => V.got.rows)?.got.rows || [])) {
    const e = { id: g.id }, b = best(e, (V) => threadSpot(g, V)); if (b) put(e, "words", b.V, { p: b.p, dir: b.dir, text: threadText(g.q, g.L.length), holes: (b.V.got.threads || []).filter((t) => g.L.includes(t.i) && t.k === "end").map((t) => t.p) });
  }
  return { els, left };
}

// ---------- what a file only draws on the model, and the notes of the part ----------
const GROUP = (i) => `draw:${i}`;
function planeOf(P) { const a = P[0]; let u = null, n = null; for (const p of P) { const d = minus(p, a); if (len(d) < 1e-6) continue; if (!u) { u = unit(d); continue; } const c = cross(u, d); if (len(c) > 1e-3 * len(d) && len(c) > 1e-6) { n = unit(c); break; } } return n && P.every((p) => Math.abs(dot(minus(p, a), n)) < 1e-3 * (1 + len(minus(p, a)))) ? n : null; }
export function drawnOn(M, views, has = () => false) {
  const out = [], left = [];
  (M.info?.draw || []).forEach((q, i) => {
    if (has(GROUP(i)) || !(q.l || q.f)) return;
    const n = planeOf([...(q.l || []), ...(q.f || [])].flat()), turn = (q.f || []).reduce((s, t) => plus(s, cross(minus(t[1], t[0]), minus(t[2], t[0]))), [0, 0, 0]);
    const V = n && views.filter((v) => v.role !== "iso" && along(n, v.n)).sort((a, b) => dot(turn, b.n) - dot(turn, a.n)).find((v) => !q.f || dot(turn, v.n) > -1e-9);
    if (!V) return left.push(GROUP(i));
    const P = (p) => add(mul(to(V, p), V.k), V.p), base = { layer: "Ölçü", color: "BYLAYER", vs: V.k, pmi: GROUP(i), pv: V.id, group: `${V.id}:${GROUP(i)}` };
    (q.l || []).forEach((l) => out.push({ ...base, id: uid(), type: "polyline", pts: l.map(P), closed: false, lw: 0.18 }));
    if (q.f) out.push({ ...base, id: uid(), type: "hatch", pattern: "SOLID", scale: 1, angle: 0, loops: q.f.map((t) => t.map(P)) });
  });
  return { ents: out, left };
}
export function notesOf(M) {
  const L = [...(M.info?.notes || []).map((q) => q.v), ...(M.info?.draw || []).map((q) => q.s), ...(M.marks || []).flatMap((m) => m.items.filter((i) => i.k === "note").map((i) => i.text))].map((s) => String(s || "").trim()).filter(Boolean), U = [...new Set(L)];
  return U.length ? `${word("Notlar")}:\n${U.map((s, i) => (U.length > 1 ? `${i + 1}. ${s}` : s)).join("\n")}` : "";
}
// The notes as a text in the first free place, or null when there is none. taken: boxes on the paper
export function noteText(s, sheet, taken, T) {
  const make = (wrap) => ({ id: uid(), type: "text", anno: true, layer: "Ölçü", color: "BYLAYER", h: T, rot: 0, p: [0, 0], wrap, text: s, pmi: "notes", was: { text: s } }), g = sheetGeom(sheet), f = g.frame, area = [f.x + 5, g.H - f.y - f.h + 5, f.x + f.w - 5, g.H - f.y - 5], tb = titleBlock(sheet);
  for (const wrap of [110, 170, 70]) { const e = make(wrap), b = boxOf(e), at = spot(b[2] - b[0] + 4, b[3] - b[1] + 4, area, sheet.frame === false ? taken : [...taken, [tb.x, g.H - tb.y - tb.h, tb.x + tb.w, g.H - tb.y]], "bl"); if (at) return { ...e, p: [at[0] + 2 - b[0], at[1] + 2 - b[1]] }; }
  return null;
}

// ---------- on the paper ----------
const specOf = (els) => { const s = {}; for (const e of els) (s[e.kind] ||= []).push(e); return s; }, move = (e, p) => transform(e, [1, 0, 0, 1, p[0], p[1]]);
export const wallsOf = (sheet) => { if (sheet.frame === false) return []; const g = sheetGeom(sheet), f = g.frame, x0 = f.x, x1 = f.x + f.w, y0 = g.H - f.y - f.h, y1 = g.H - f.y, tb = titleBlock(sheet), W = 200; return [[x0 - W, y0 - W, x0, y1 + W], [x1, y0 - W, x1 + W, y1 + W], [x0 - W, y0 - W, x1 + W, y0], [x0 - W, y1, x1 + W, y1 + W], [tb.x, g.H - tb.y - tb.h, tb.x + tb.w, g.H - tb.y]]; };
function placed(els, views, T, there = [], sheet = null) {
  return views.flatMap((V) => { const own = els.filter((e) => e.v === V.id); if (!own.length) return []; const back = mul(V.p, -1), r = annotate(specOf(own), { id: V.id }, V.got, V.k, T, { there: there.filter((e) => e.view !== V.id && e.type !== "viewport" && e.type !== "hatch" && !(e.type === "sym" && e.kind === "view")).map((e) => move(e, back)), walls: sheet ? wallsOf(sheet).map((b) => [b[0] + back[0], b[1] + back[1], b[2] + back[0], b[3] + back[1]]) : [] }); return r.ents.map((e) => move(e, V.p)); });
}

// ---------- the sizes that nobody wrote on the model ----------
// Diameters of round faces about the axis that the view shows in the middle: is v one of them?
export function roundIn(bodies, V, ents, k) {
  const y = spineOf(ents, k); if (y === null) return () => false;
  const R = bodies.flatMap((b) => b.faces || []).filter((f) => f.t === "cylinder" && flat(V, f.ax.n) && Math.abs(to(V, f.ax.n)[1 - k]) < 1e-6 && Math.abs(to(V, f.ax.o)[1 - k] * V.k + V.p[1 - k] - y) < 1e-2 * V.k + 1e-3).map((f) => 2 * f.r);
  return (v) => R.some((d) => Math.abs(d - v) < 1e-2);
}
const spineWay = (E) => [0, 1].map((k) => spineOf(E, k) !== null);
// The direction of the axis of a turned part seen from the side (0 sideways, 1 upwards), or -1
export const turnedAlong = (E) => { const [h, v] = spineWay(E); return h === v ? -1 : h ? 0 : 1; };
// One size for each diameter, in the middle of its longest step. have: values that are there already
export function diameters(V, E, bodies, have = [], tols = []) {
  const k = turnedAlong(E); if (k < 0) return [];
  const round = roundIn(bodies, V, E, k), c = k ? [0, 1e4] : [1e4, 0], L = quickDims(E, !k, c, { mk: (e) => e, gap: 1, round }).filter((d) => d.pre === "Ø");
  return L.flatMap((d) => {
    const v = dist2(d, 1 - k) / V.k; if (have.some((x) => Math.abs(x - v) < 1e-3)) return [];
    const y = d.p2[1 - k], S = E.filter((e) => e.type === "line" && !isAxis(e) && Math.abs(e.p1[1 - k] - y) < 1e-3 && Math.abs(e.p2[1 - k] - y) < 1e-3 && !/:s\d/.test(e.id) && !isThread(e)).sort((a, b) => dist(b.p1, b.p2) - dist(a.p1, a.p2))[0], x = S ? (S.p1[k] + S.p2[k]) / 2 : d.p2[k];
    const P = (z) => mul(sub(k ? [z, x] : [x, z], V.p), 1 / V.k), T = tols.filter((p) => Math.abs(p.v - v) < 1e-3), same = new Set(T.map((t) => JSON.stringify(t.tol)));
    return [{ kind: "dims", v: V.id, k: k ? "h" : "v", a: P(d.p1[1 - k]), b: P(y), side: 0, clear: 1, pre: "Ø", ...(T.length && same.size === 1 ? { tol: T[0].tol } : {}) }];
  });
}
// The projection of a view as far as its objects show it
export const gotOf = (E, V) => { const Q = (p) => mul(sub(p, V.p), 1 / V.k), S = (e) => (e.type === "line" ? { t: "line", p1: Q(e.p1), p2: Q(e.p2) } : e.pts ? { t: "poly", pts: e.pts.map(Q) } : e.r ? { t: e.type, c: Q(e.c), r: e.r / V.k, a0: e.a0, a1: e.a1 } : null), real = E.filter((e) => !isAxis(e) && !isThread(e) && e.type !== "sym"), b = real.map((e) => boxOf(e)).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])]); return { visible: real.filter((e) => !isHidden(e)).map(S).filter(Boolean), hidden: real.filter(isHidden).map(S).filter(Boolean), hatches: [], bbox: [...Q([b[0], b[1]]), ...Q([b[2], b[3]])] }; };
// The view of a sheet that an object belongs to, or null
export const viewOf = (ents, id) => { const s = ents.find((e) => e.type === "sym" && e.kind === "view" && e.view === id && e.n), E = s && ents.filter((e) => e.view === id && e.type !== "sym"); if (!E?.length) return null; const V = { id, role: s.role || "", n: s.n, x: s.x, y: s.y, p: s.p, k: s.k || 1 }; return { ...V, got: gotOf(E, V), ents: E }; };
const dist2 = (d, i) => Math.abs(d.p2[i] - d.p1[i]);
export const placeDiameters = (els, V, T, there, sheet) => placed(els, [V], T, there, sheet);
// vs: the scale of the view, without it a size would say its length on the paper
const base = (T, V) => (e) => ({ id: uid(), layer: "Ölçü", color: "BYLAYER", type: "dim", anno: true, th: T, vs: V.k, ...e });
// The round faces of the model whose axes lie in the view, for quickDims: vert, the measured direction is upwards
export function roundsIn(bodies, V, vert) {
  const of = (k) => { // axes along the paper direction k
    const L = []; for (const b of bodies) for (const f of b.faces || []) {
      if (f.t !== "cylinder" || !flat(V, f.ax.n) || Math.abs(to(V, f.ax.n)[1 - k]) > 1e-6 || !fullRound(b, f)) continue;
      const hole = hollow(b, f), o = f.ax.o, n = f.ax.n, t = dot(o, n), c = minus(o, n.map((v) => v * t)), q = L.find((x) => Math.abs(x.d - 2 * f.r) < 1e-3 && x.hole === hole); if (!q) L.push({ d: 2 * f.r, hole, at: [c] }); else if (!q.at.some((p) => dist3(p, c) < 1e-2)) q.at.push(c);
    }
    return L.map(({ d, hole, at }) => ({ d, hole, n: at.length }));
  };
  return { along: of(vert ? 1 : 0), across: of(vert ? 0 : 1) };
}
const dist3 = (a, b) => len(minus(a, b));
function lengths(V, E, bodies, T) {
  const k = turnedAlong(E), b = V.got.bbox.map((v) => v * V.k), run = (vert, there) => { const c = vert ? [b[2] + 9, b[3]] : [(b[0] + b[2]) / 2, b[1] - 9]; return quickDims(E, vert, c, { mk: base(T, V), gap: 3 * T, there, round: roundIn(bodies, V, E, vert ? 0 : 1), rounds: roundsIn(bodies, V, vert) }); };
  if (k >= 0) return run(k === 1, []);
  const H = run(false, []); return [...H, ...run(true, H)];
}

// Diameters that a thread note already says: of tapped holes, and of shafts threaded all along
const threadSizes = (M, views, inner) => (M.threads ? (views.find((V) => V.got.rows)?.got.rows || []).filter((q) => q.inner === inner && !q.placed && (inner || q.len > q.deep - 1e-2)).map((q) => 2 * q.r) : []);
// The holes of a turned part that have no diameter on the model: one size for each diameter, with their number, in the view that shows it best
function bores(M, views) {
  const own = threadSizes(M, views, true), has = (b, r) => own.some((d) => Math.abs(d / 2 - r) < 1e-3) || (M.pmi || []).some((e) => e.k === "dia" && e.refs.some((x) => { const q = find([b], x); return q && Math.abs((q.r || 0) - r) < 1e-4; }));
  const pmi = M.bodies.filter((b) => b.edgeGroups).flatMap((b) => { const G = []; for (const f of holesOf(b)) { const g = G.find((x) => Math.abs(x[0].r - f.r) < 1e-4); if (g) { if (!g.some((q) => sameAxis(q.ax, f.ax))) g.push(f); } else G.push([f]); } return G.filter((g) => !has(b, g[0].r)).map((g, i) => ({ id: `rest:${b.id}:${i}`, k: "dia", refs: [refOf(g[0])], at: g[0].p, ...(g.length > 1 ? { pre: `${g.length}× ` } : {}) })); });
  return elements({ pmi, bodies: M.bodies }, views).els.map(({ tag, id, name, ...e }) => e);
}

// ---------- a new sheet ----------
// All that belongs to the views at scale k, each around its own origin: { ents: { view: objects }, room: { view: [left, below, right, above] }, left, seen }
const kept = new WeakMap();
export function itemsFor(M, projected, k, T, { rest } = {}) {
  let C = kept.get(projected); if (!C) kept.set(projected, (C = new Map()));
  const id = JSON.stringify([k, T, !!rest, !!M.threads, M.pmi, M.info?.draw?.length || 0]), hit = C.get(id); if (hit && hit.bodies === M.bodies) return hit.r;
  const views = projected.map((got) => ({ id: got.id, role: got.id, n: got.n, x: got.x, y: got.y, p: [0, 0], k, got })), { els, left } = elements(M, views), art = drawnOn(M, views), ents = {}, room = {};
  const main = rest && views.find((V) => V.role === "front"), turned = main && turnedAlong(viewEntities(main.id, main.got, [0, 0], [], 1, k)) >= 0, holes = turned ? bores(M, views) : [];
  for (const V of views) {
    if (V.role === "iso") continue;
    const E = viewEntities(V.id, V.got, [0, 0], [], 1, k), more = [], own = els.filter((e) => e.v === V.id), lines = art.ents.filter((e) => e.pv === V.id);
    if (rest && V.role === "front") { more.push(...lengths(V, E, M.bodies, T)); own.push(...diameters(V, E, M.bodies, [...els.filter((e) => e.kind === "dims" && e.range).map((e) => dist(e.a, e.b)), ...threadSizes(M, views, true), ...threadSizes(M, views, false)])); }
    own.push(...holes.filter((e) => e.v === V.id)); const { fresh, ents: adopted } = adopt(own, V, more), L = [...adopted, ...lines, ...placed(fresh, [V], T, [...adopted, ...lines])];
    ents[V.id] = L; const b = V.got.bbox.map((v) => v * k), B = L.map((e) => boxOf(e)).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])], b);
    room[V.id] = L.length ? [b[0] - B[0], b[1] - B[1], B[2] - b[2], B[3] - b[3]] : [0, 0, 0, 0];
  }
  const r = { ents, room, left: [...left, ...art.left], seen: [...els.map((e) => e.id), ...new Set(art.ents.map((e) => e.pmi))], count: els.length + new Set(art.ents.map((e) => e.pmi)).size };
  C.set(id, { bodies: M.bodies, r }); return r;
}
// The model has something to say on a drawing
export const speaks = (M) => !!(M.pmi?.length || M.info?.draw?.length || notesOf(M));

// The `items` of drawingSheet (views.js) for a new sheet
export function newItems(M, projected, sheet, T, o) {
  const text = notesOf(M);
  return { at: (k) => onPaper(() => itemsFor(M, projected, k, T, o)), notes: (ents) => (text ? { ent: onPaper(() => noteText(text, sheet, takenBy(ents), T)) } : null) };
}
// Letters have their height in mm while a sheet is worked out, whatever is open now
export function onPaper(fn) { const was = gctx.anno; gctx.anno = 1; try { return fn(); } finally { gctx.anno = was; } }

// ---------- a sheet that is there already ----------
const near = (a, b, t = 5e-3) => Math.abs(a - b) < t;
// A size that is already drawn at the same place takes over what the model says, instead of a second one beside it
function adopt(els, V, ents) {
  const P = (p) => add(mul(p, V.k), V.p), out = [...ents], fresh = [];
  for (const el of els) {
    const i = el.kind !== "dims" ? -1 : out.findIndex((e) => {
      if (e.type !== "dim" || e.pmi || (e.vs && !near(e.vs, V.k, 1e-9))) return false;
      if (el.k === "dia") return e.kind === "diameter" && near(e.r, el.r * V.k) && dist(e.c, P(el.c)) < 5e-3;
      if (!["h", "v"].includes(el.k) || e.kind !== "linear" || e.rotated !== el.k || e.ch) return false;
      const j = el.k === "h" ? 0 : 1, [a, b] = [P(el.a), P(el.b)], [x, y] = [Math.min(e.p1[j], e.p2[j]), Math.max(e.p1[j], e.p2[j])];
      if (!near(x, a[j]) || !near(y, b[j])) return false;
      if (!el.range) return true;
      const R = el.range.map((p) => P(p)[1 - j]); return [e.p1, e.p2].some((p) => p[1 - j] > Math.min(...R) - 0.01 && p[1 - j] < Math.max(...R) + 0.01);
    });
    if (i < 0) { fresh.push(el); continue; }
    const e = out[i]; out[i] = { ...e, ...(el.tol && !e.tol ? { tol: el.tol } : {}), ...(el.pre && !e.pre ? { pre: el.pre } : {}), ...el.tag };
  }
  return { fresh, ents: out };
}
// A tolerance of the axis of a hole goes under the size or note of the hole that is on the sheet already
export const hostOn = (el, V, ents, by) => {
  if (el.kind !== "tols" || !ofAxis(el.rows) || !el.holes) return -1;
  const C = el.holes.map((c) => add(mul(c, V.k), V.p)), dia = ents.map((e, i) => [e, i]).filter(([e]) => e.type === "dim" && e.kind === "diameter" && C.some((c) => dist(c, e.c) < 5e-3)), own = dia.find(([e]) => near(e.r, el.r * V.k)); if (own) return own[1];
  const note = ents.findIndex((e) => canHang(e) && e.type === "leader" && e.pmi && by?.get(e.pmi)?.holes?.some((h) => el.holes.some((q) => dist(h, q) < 1e-3))); return note >= 0 ? note : dia.length ? dia[0][1] : -1;
};
function hangOn(els, V, ents, by) {
  const out = [...ents], coming = (e) => els.some((x) => (x.k === "dia" && (x.name === e.on || (!e.on && e.holes.some((h) => dist(h, x.c) < 1e-3) && Math.abs(x.r - e.r) < 1e-4)))), fresh = els.filter((el) => { if (el.kind !== "tols" || !el.holes || coming(el)) return true; const i = hostOn(el, V, out, by); if (i < 0) return true; out[i] = hung(out[i], { rows: el.rows, ...el.sym, ...el.tag }, el.even); return false; });
  return { ents: out, fresh };
}
const viewBox = (ents, id) => ents.filter((e) => e.view === id && e.type !== "sym").map((e) => boxOf(e)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
// The place on the line of a size where a datum (its low end) or a tolerance frame stands
const onSize = (src, datum, was) => { const hi = endOf(src), lo = datum && lowEnd(src); return !datum ? hi : was && !src.c && dist(was, hi) < dist(was, lo) ? hi : lo; };
const lowEnd = (src) => { if (src.c) return add(src.c, mul(norm(sub(src.c, src.off)), src.r)); return src.rotated === "v" ? [src.off[0], Math.min(src.p1[1], src.p2[1])] : [Math.min(src.p1[0], src.p2[0]), src.off[1]]; };
// Where an element that has no object yet points, on the paper: null when the size it belongs to is not on the sheet
export function anchorOf(el, V, ents) {
  if (!el.on) return add(mul(el.p, V.k), V.p);
  const d = ents.find((x) => x.pmi === el.on && x.type === "dim"); return d ? onSize(d, el.kind === "datums") : null;
}
// An object with what the model says now, at the place where it stands
const agreed = (e, was, says) => { const n = { ...e, was: says }; for (const k of new Set([...Object.keys(says), ...Object.keys(was || {})])) if (JSON.stringify(e[k]) === JSON.stringify(was?.[k])) { if (says[k] === undefined) delete n[k]; else n[k] = says[k]; } if (n.rows && n.rows !== e.rows) delete n.form; return n; };
function moved(e, el, V, was, now, by) {
  const P = (p) => add(mul(p, V.k), V.p), n = agreed(e, e.was, contentOf(el));
  if (e.type === "dim") {
    if (e.kind === "diameter" || e.kind === "radius") { const c = P(el.c), r = el.r * V.k, d = sub(e.off, e.c), l = dist(d, [0, 0]) || 1; return { ...n, c, r, off: add(c, mul(d, Math.max(1, l + r - e.r) / l)) }; }
    if (e.kind === "angular") { const c = P(el.c); return { ...n, c, p1: P(el.a), p2: P(el.b), off: add(e.off, sub(c, e.c)) }; }
    let p1 = P(el.a), p2 = P(el.b), i = e.rotated === "h" ? 1 : 0;
    if (el.range && i === 0 && dist(e.p1, p1) > 0) { const R = el.range.map((p) => P(p)[0]), x = e.p1[0]; if (x > Math.min(...R) + 0.01 && x < Math.max(...R) - 0.01 && !seen(V, mul(sub([x, p1[1]], V.p), 1 / V.k)) && !seen(V, mul(sub([x, p2[1]], V.p), 1 / V.k))) { p1 = [x, p1[1]]; p2 = [x, p2[1]]; } }
    const off = [...e.off], d = e.rotated === "h" || e.rotated === "v" ? (e.off[i] > was[i + 2] ? now[i + 2] - was[i + 2] : e.off[i] < was[i] ? now[i] - was[i] : p1[i] - e.p1[i]) : 0;
    off[i] += Number.isFinite(d) ? d : 0;
    return { ...n, p1, p2, off };
  }
  const p0 = e.type === "leader" ? e.pts[0] : e.p, src = el.on && by.get(el.on);
  const p = src ? onSize(src, e.kind === "datum", p0) : el.on ? p0 : seen(V, mul(sub(p0, V.p), 1 / V.k)) === 0 ? p0 : P(el.p), d = sub(p, p0);
  return e.type === "leader" ? { ...n, pts: [p, ...e.pts.slice(1).map((q) => add(q, d))] } : { ...n, p, ...(e.q ? { q: add(e.q, d) } : {}) };
}
// The objects of a sheet after its views were taken anew. was: before, now: with the new views, got: Map view → projection
//   seenIds: what was brought here before; what was erased on the sheet does not come back
// → { ents, seen, added, gone, left }
export function renewItems(was, now, got, M, { T, sheet, seen: before = [] }) {
  const views = now.filter((e) => e.type === "sym" && e.kind === "view" && e.n && got.has(e.view)).map((s) => ({ id: s.view, role: s.role || "", n: got.get(s.view).n, x: got.get(s.view).x, y: got.get(s.view).y, p: s.p, k: s.k || 1, got: got.get(s.view) })), old = new Set(before);
  const stand = new Map(now.flatMap((e) => [...(e.pmi && e.pv ? [[e.pmi, e.pv]] : []), ...(e.gt || []).filter((g) => g.pmi && g.pv).map((g) => [g.pmi, g.pv])])), { els, left } = elements(M, views, stand), by = new Map(els.map((e) => [e.id, e])), done = new Map(), V = new Map(views.map((v) => [v.id, v])), again = new Set(); let gone = 0;
  const boxes = new Map(views.map((v) => [v.id, [viewBox(was, v.id), viewBox(now, v.id)]])), step = (e) => { const el = by.get(e.pmi); if (!el || el.v !== e.pv) { if (el) again.add(el.id); else gone++; return null; } const n = moved(e, el, V.get(el.v), ...boxes.get(el.v), done); done.set(e.pmi, n); return n; };
  // the frames under a size follow the model too
  const frames = (e) => { if (!e?.gt) return e; const gt = e.gt.flatMap((g) => { if (!g.pmi) return [g]; const el = by.get(g.pmi); if (!el || el.v !== g.pv) { if (el) again.add(el.id); else gone++; return []; } return [agreed(g, g.was, contentOf(el))]; }), { gt: _, ...bare } = e; return gt.length ? { ...e, gt } : bare; };
  const text = notesOf(M), mine = (e) => e.pmi && e.pmi !== "notes" && !e.pmi.startsWith("draw:"), drawn = new Set((M.info?.draw || []).map((_, i) => GROUP(i)));
  const dims = new Map(now.filter((e) => mine(e) && e.type === "dim").map((e) => [e.id, step(e)]));
  let ents = now.flatMap((e) => {
    if (e.pmi === "notes") return !text ? [] : [e.text === e.was?.text ? { ...e, text, was: { text } } : e];
    if (e.pmi?.startsWith("draw:")) return drawn.has(e.pmi) && !V.has(e.pv) ? [] : drawn.has(e.pmi) ? [e] : [];
    if (!mine(e)) return [frames(e)];
    const n = dims.has(e.id) ? dims.get(e.id) : step(e); return n ? [frames(n)] : [];
  });
  const here = new Set(ents.flatMap(bornOf)), want = els.filter((e) => again.has(e.id) || (!old.has(e.id) && !here.has(e.id))), fresh = [];
  for (const v of views) { const r = adopt(want.filter((e) => e.v === v.id), v, ents), h = hangOn(r.fresh, v, r.ents, by); ents = h.ents; fresh.push(...h.fresh); }
  const art = drawnOn(M, views, (id) => old.has(id) || here.has(id)); ents = [...ents, ...art.ents];
  // a frame that belongs on the line of a size finds it also when that size was here before
  const loose = fresh.filter((e) => e.on && !fresh.some((f) => f.name === e.on)).map((e) => { const d = ents.find((x) => x.pmi === e.on && x.type === "dim"), v = V.get(e.v), q = anchorOf(e, v, ents); if (!q) return null; const u = d.c ? norm(sub(q, d.c)) : d.rotated === "v" ? [0, -1] : [-1, 0], { on, ...x } = e; return { ...x, p: mul(sub(q, v.p), 1 / v.k), dir: e.kind === "datums" ? u : undefined }; }).filter(Boolean), ready = [...fresh.filter((e) => !e.on || fresh.some((f) => f.name === e.on)), ...loose];
  ents = [...ents, ...placed(ready, views, T, ents, sheet)];
  let noRoom = false;
  if (text && !old.has("notes") && !here.has("notes")) { const e = noteText(text, sheet, takenBy(ents), T); if (e) ents.push(e); else noRoom = true; }
  const brought = new Set(ents.flatMap(bornOf));
  return { ents, seen: [...new Set([...before, ...brought])].filter((id) => id === "notes" || by.has(id) || drawn.has(id) || (M.pmi || []).some((p) => p.id === id)), added: want.length + new Set(art.ents.map((e) => e.pmi)).size + (brought.has("notes") && !here.has("notes") ? 1 : 0), gone, left: [...left, ...art.left], noRoom };
}
// Boxes that are taken on a sheet: one for each view and one for every other object
export function takenBy(ents) {
  const V = new Map(), out = []; for (const e of ents) { if (e.type === "viewport" || (e.type === "sym" && e.kind === "view")) continue; const b = boxOf(e); if (!b.every(Number.isFinite)) continue; const g = e.view; if (!g) { out.push(b); continue; } const o = V.get(g); V.set(g, o ? [Math.min(o[0], b[0]), Math.min(o[1], b[1]), Math.max(o[2], b[2]), Math.max(o[3], b[3])] : b); }
  return [...out, ...V.values()];
}

// ---------- which face lies under a place of a view ----------
export function faceUnder(bodies, V, p, far) {
  const q = mul(sub(p, V.p), 1 / V.k), r = far / V.k, L = [];
  for (const b of bodies) for (const f of b.faces) {
    const d = find([b], { f: f.f, i: f.i, n: f.n, p: f.p }); if (!d) continue;
    if (d.kind === "plane" && flat(V, d.n)) { const P = d.pts.map((x) => to(V, x)), u = norm(to(V, d.n)), a = [-u[1], u[0]], T = P.map((x) => x[0] * a[0] + x[1] * a[1]), t = q[0] * a[0] + q[1] * a[1], h = Math.abs((q[0] - P[0][0]) * u[0] + (q[1] - P[0][1]) * u[1]); if (h < r && t > Math.min(...T) - r && t < Math.max(...T) + r) L.push({ b, f, d: h, on: [t - Math.min(...T), Math.max(...T) - t] }); }
    else if (d.kind === "axis" && f.t === "cylinder") {
      if (faces(V, d.n)) { const h = Math.abs(dist(q, to(V, d.o)) - d.r), n = Math.min(...d.pts.map((x) => dist(to(V, x), q))); if (h < r && n < d.r * 0.6 + r) L.push({ b, f, d: h }); }
      else { const s = sideOf(d, V); if (!s) continue; const x = sub(q, s.c), t = x[0] * s.a[0] + x[1] * s.a[1], h = Math.abs(Math.abs(x[0] * s.u[0] + x[1] * s.u[1]) - d.r); if (h < r && t > s.t0 - r && t < s.t1 + r) L.push({ b, f, d: h }); }
    }
  }
  const got = L.sort((a, b) => a.d - b.d)[0]; if (!got) return null;
  // the place on the model: the face there, beside the picked place
  const P = plus(plus([0, 0, 0], V.x, q[0]), V.y, q[1]), F = find([got.b], { f: got.f.f, i: got.f.i, n: got.f.n, p: got.f.p }), c = F.kind === "plane" ? F.pts.reduce((m, x) => (dist(to(V, x), q) < dist(to(V, m), q) ? x : m)) : F.o, on = touch(F, plus(P, V.n, dot(minus(c, P), V.n)));
  return { body: got.b.id, ref: { f: got.f.f, i: got.f.i, n: got.f.n, p: got.f.p }, on };
}
