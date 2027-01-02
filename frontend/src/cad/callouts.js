// A hole has one pointer: its number, size and tolerance, and under them the tolerance frames that speak of it. Which frame belongs
// to which size, taking it on and letting it go again. Pure functions.
//   a size (dim) or note (leader) carries its frames as gt: [{ rows, note?, around?, datum?, pmi?, pv?, was? }]
import { add, dist, pointInPoly, uid } from "./geom";
import { annoGeom } from "./symbols";

const NAMED = /[⌖◎⌯]/, OF_AXIS = /[⏤∥⊥∠]/;
// A tolerance of the axis of a hole, not of its surface: only that one may stand under the size (ISO 1101)
export const ofAxis = (rows) => { const r = rows?.[0]; return !!r && (NAMED.test(r.c) || (OF_AXIS.test(r.c) && /^Ø/.test(r.v))); };
export const canHang = (e) => (e?.type === "dim" && ["diameter", "radius", "linear", "aligned"].includes(e.kind)) || (e?.type === "leader" && !!e.text && e.pts?.length > 1);
export const frameOf = ({ rows, note, around, datum, form, pmi, pv, was }) => JSON.parse(JSON.stringify({ rows, note: note || undefined, around: around || undefined, datum, form, pmi, pv, was }));
// The ids of model entries that an object stands for, those of its frames too
export const bornOf = (e) => [e.pmi, ...(e.gt || []).map((g) => g.pmi)].filter(Boolean);
const counts = (note) => /^\d+×$/.test(note || "");
// host with one more frame; its number goes before the size when the size has none. even: the counted holes are all of this size
export function hung(host, sym, even = true) {
  const g = frameOf(sym), bare = host.type === "dim" && host.kind === "diameter" && !host.pre && !host.text;
  return { ...host, ...(bare && even && counts(g.note) ? { pre: `${g.note} ` } : {}), gt: [...(host.gt || []), g] };
}
// The frame taken off again, as a symbol with a pointer of its own
export function unhung(e, i) {
  const g = e.gt[i], at = annoGeom(e).gt[i], gt = e.gt.filter((_, j) => j !== i), tip = e.type === "leader" ? e.pts[0] : annoGeom(e).arrows[0]?.p, { gt: _, ...bare } = e;
  return [gt.length ? { ...e, gt } : bare, { type: "sym", kind: "fcf", anno: true, layer: e.layer, color: e.color, th: e.th, ...(e.vs ? { vs: e.vs } : {}), ...g, id: uid(), p: tip, q: add(at[0], [0, -(e.th || 2.5)]) }];
}
// Which frame of an object lies at a place, or -1
export const frameAt = (e, p) => (e?.type === "sym" ? (e.kind === "fcf" && pointInPoly(p, annoGeom(e).gt[0]) ? 0 : -1) : e?.gt ? annoGeom(e).gt.findIndex((b) => pointInPoly(p, b)) : -1);

// The size or note of the hole that a pointer touches at p: the size comes first, of several holes around one centre the one of that diameter
export function hostAt(ents, p, tol = 0.05) {
  const rings = ents.filter((e) => (e.type === "circle" || e.type === "arc" || (e.type === "dim" && e.kind === "diameter")) && Math.abs(dist(e.c, p) - e.r) < tol), same = (a, b) => dist(a, b) < tol;
  const D = ents.filter((e) => e.type === "dim" && e.kind === "diameter"), own = D.find((d) => rings.some((r) => same(r.c, d.c) && Math.abs(r.r - d.r) < tol)); if (own) return own;
  const notes = ents.filter((e) => canHang(e) && e.type === "leader"), L = notes.find((e) => rings.some((r) => { const c = ents.filter((x) => (x.type === "circle" || x.type === "arc") && same(x.c, r.c)); return c.some((x) => Math.abs(dist(x.c, e.pts[0]) - x.r) < tol); })); if (L) return L;
  return D.find((d) => rings.some((r) => same(r.c, d.c))) || null;
}
