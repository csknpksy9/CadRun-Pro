// Kinds of section views (ISO 128-3): the cutting line on the paper and the section that belongs to it. Pure functions; backend/sections.py cuts the model.
//   cut = [x, y, z] (a full section) or { kind, o, along: "x"|"y", side, line: [[a, w], ...], loop: [[u, v], ...], n?, x? } in the frame of its view:
//   x to the right, y = n × x, w from o towards the viewer, a from o along `along`.
import { add, sub, mul, dist, dot, norm, perp } from "./geom";
import { sectionFrame } from "./views";

export const SECTION_NAMES = { full: "Tam Kesit", half: "Yarım Kesit", step: "Kademeli Kesit", aligned: "Döndürülmüş Kesit", local: "Kısmi Kesit", slice: "Profil Kesiti" };
const V3 = (view, d) => [0, 1, 2].map((i) => d[0] * view.x[i] + d[1] * view.y[i]);
const upright = (d) => Math.abs(d[1]) >= Math.abs(d[0]);
// Lines are horizontal or vertical unless clearly oblique
export const square = (p, c) => { const d = sub(c, p), k = 0.12; return Math.abs(d[1]) < k * Math.abs(d[0]) ? [c[0], p[1]] : Math.abs(d[0]) < k * Math.abs(d[1]) ? [p[0], c[1]] : c; };
// From a point inside a box straight out of it, and `more` further
export function outOf(box, p, u, more) {
  const t = [0, 1].flatMap((i) => (Math.abs(u[i]) < 1e-9 ? [] : [((u[i] > 0 ? box[i + 2] : box[i]) - p[i]) / u[i]]));
  return add(p, mul(u, Math.max(0, Math.min(...t)) + more));
}
// A cutting line with steps through the picked points: one leg for each, the steps half way between them. dir: "h" | "v" | null (as the points lie)
export function stepLine(P, box, more, dir = null) {
  const d = sub(P[P.length - 1], P[0]), h = dir ? dir === "h" : Math.abs(d[0]) >= Math.abs(d[1]), i = h ? 0 : 1, j = 1 - i, at = (a, b) => (h ? [a, b] : [b, a]);
  const L = [...P].sort((a, b) => a[i] - b[i]).reduce((l, p) => { const q = l[l.length - 1]; if (q && Math.abs(q[j] - p[j]) < 1e-6) q.end = p[i]; else l.push({ a: p[i], end: p[i], b: p[j] }); return l; }, []);
  const out = [at(Math.min(box[i], L[0].a) - more, L[0].b)];
  L.forEach((q, k) => { const next = L[k + 1]; if (next) { const m = (q.end + next.a) / 2; out.push(at(m, q.b), at(m, next.b)); } });
  out.push(at(Math.max(box[i + 2], L[L.length - 1].end) + more, L[L.length - 1].b));
  return out;
}
// The section of a cutting line pts on the view parent; look: the direction of the arrows on the paper. → { n, x, cut, upright } or null
//   half: pts = [outer end, middle, end towards the viewer]; aligned: [end of the leg that stays, corner, end of the leg that is turned]
export function sectionOf(kind, parent, pts, look) {
  if (kind === "full" || kind === "slice") return sectionFrame(parent, pts[0], pts[pts.length - 1], look);
  const k = parent.k || 1, main = kind === "step" ? sub(pts[pts.length - 1], pts[0]) : sub(pts[1], pts[0]), u0 = kind === "step" ? (upright(main) ? [0, 1] : [1, 0]) : norm(main), o2 = kind === "step" ? pts[0] : pts[1];
  if (Math.abs(dot(u0, look)) > 1e-6) return null;
  const f = sectionFrame(parent, o2, add(o2, u0), look), v = upright(u0), u = mul(u0, Math.sign(v ? u0[1] : u0[0]) || 1); // the way a grows
  const at = (p) => { const d = mul(sub(p, o2), 1 / k); return [dot(d, u), -dot(d, look)]; }, cut = { kind, o: f.cut, along: v ? "y" : "x" };
  if (kind === "half") cut.side = at(pts[0])[0] > 0 ? 1 : -1; else cut.line = pts.map(at);
  return { ...f, cut };
}
// A rounded, slightly uneven rim through the picked points, as a closed loop
export function rim(P, n = 8) {
  const m = P.length; if (m < 3) return [];
  return P.flatMap((p1, i) => { const p0 = P[(i + m - 1) % m], p2 = P[(i + 1) % m], p3 = P[(i + 2) % m]; return Array.from({ length: n }, (_, j) => { const t = j / n, c = (a, b, d, e) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3); return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]; }); });
}
// A local section on the view itself: loop on the paper, deep: a point of the model at the depth of the cut
export function localOf(view, loop, deep) {
  const k = view.k || 1, P = loop.map((p) => mul(sub(p, view.p), 1 / k)), c = P[0], n = view.n, w = deep[0] * n[0] + deep[1] * n[1] + deep[2] * n[2], base = V3(view, c);
  return { kind: "local", o: base.map((q, i) => q + n[i] * w), loop: P.map((p) => sub(p, c)) };
}
// A point of the model for a place on another view; null when that view shows nothing of the depth
export const deepFrom = (view, other, p) => { const e = V3(other, mul(sub(p, other.p), 1 / (other.k || 1))), n = view.n; return Math.abs(other.x[0] * n[0] + other.x[1] * n[1] + other.x[2] * n[2]) + Math.abs(other.y[0] * n[0] + other.y[1] * n[1] + other.y[2] * n[2]) < 0.05 ? null : e; };

// ---------- the line and its view stay together ----------
export const ptsOf = (e) => e.pts || [e.p, e.q];
export const lookOf = (e) => { const [a, b] = ptsOf(e); return mul(perp(norm(sub(b, a))), e.flip ? -1 : 1); };
const same = (a, b) => a.length === b.length && a.every((p, i) => dist(p, b[i]) < 1e-6);
// The view with its section anew after its line was moved by hand (against the view it stands on); null when nothing moved
export function moved(v, ents) {
  if (!v.line || !v.on) return null;
  const line = ents.find((e) => e.id === v.line), on = ents.find((e) => e.kind === "view" && e.view === v.on); if (!line || !on) return null;
  const k = on.k || 1, now = ptsOf(line).map((p) => mul(sub(p, on.p), 1 / k)); if (!v.at || same(now, v.at)) return null;
  const kind = v.slice ? "slice" : v.cut?.kind || "full", look = kind === "step" ? (upright(sub(ptsOf(line).at(-1), ptsOf(line)[0])) ? [Math.sign(lookOf(line)[0]) || 1, 0] : [0, Math.sign(lookOf(line)[1]) || 1]) : lookOf(line);
  const f = sectionOf(kind, on, ptsOf(line), look); if (!f) return null;
  const own = v.turned && !Array.isArray(f.cut) ? { ...f.cut, n: f.n, x: f.x } : f.cut;
  return { cut: own, n: f.n, x: v.turned ? f.x.map((c) => 0 - c) : f.x, at: now };
}
export const placeOn = (on, pts) => pts.map((p) => mul(sub(p, on.p), 1 / (on.k || 1)));
