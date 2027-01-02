// The hole callouts of a drawing put in order: each tolerance frame goes under the size or note of its hole, and the callouts are
// placed anew around their view, clear of each other and of what is drawn. Pure function.
import { dist, gctx, transform } from "./geom";
import { annotate } from "./autodraw";
import { canHang, hostAt, hung, ofAxis } from "./callouts";
import { viewAt } from "./geotol2d";
import { gotOf, onPaper, viewOf, wallsOf } from "./pmiview";

const ring = (e) => e.type === "circle" || e.type === "arc";
// ents: what lies on the sheet or in the drawing; T: height of letters; sheet: the paper, when there is one; free: may this object be moved?
// → { ents, joined, moved }
export function tidy(ents, T, sheet = null, free = () => true) {
  let out = [...ents], joined = 0;
  for (const s of ents) {
    if (s.type !== "sym" || s.kind !== "fcf" || !s.p || !ofAxis(s.rows) || !free(s)) continue;
    const h = hostAt(out, s.p); if (!h || !free(h)) continue;
    const n = parseInt(s.note, 10) || 0, r = h.r, alike = !r || out.filter((e) => ring(e) && Math.abs(e.r - r) < 1e-3 && !e.thr).length >= n;
    out = out.filter((e) => e !== s).map((e) => (e === h ? hung(h, s, alike) : e)); joined++;
  }
  // the callouts of each view: sizes that stand outside their circle, and notes that point at one
  const rings = out.filter(ring), groups = new Map(); let moved = 0;
  for (const e of out) {
    if (!free(e) || !canHang(e)) continue; const dia = e.type === "dim" && e.kind === "diameter"; if (!(dia ? dist(e.off, e.c) > e.r : e.type === "leader" && e.pts.length === 2)) continue;
    const c = rings.find((q) => (dia ? dist(q.c, e.c) < 0.01 && Math.abs(q.r - e.r) < 0.01 : Math.abs(dist(q.c, e.pts[0]) - q.r) < 0.02)); if (!c) continue;
    const V = c.view ? viewOf(out, c.view) : null, key = c.view || [...groups.keys()].find((k) => groups.get(k).box && inBox(c.c, groups.get(k).box)) || `p${groups.size}`; if (!groups.has(key)) { const W = V ? null : viewAt(out, [c.c[0] - c.r, c.c[1] - c.r, c.c[0] + c.r, c.c[1] + c.r]); groups.set(key, V ? { got: shown(V), L: [] } : { box: W.box, got: { ...gotOf(W.ents, { p: [0, 0], k: 1 }), bbox: W.box }, L: [] }); }
    groups.get(key).L.push(e);
  }
  const A = gctx.anno, small = (e) => { const n = transform(e, [1 / A, 0, 0, 1 / A, 0, 0]); return { ...n, ...(e.th ? { th: e.th } : {}), ...(e.h && e.anno ? { h: e.h } : {}), vs: (e.vs || 1) / A }; }, P = (p) => p.map((x) => x / A);
  for (const { got, L } of groups.values()) {
    const b = got.bbox.map((x) => x / A), mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], own = new Set(L.map((e) => e.id)), ang = (c) => (Math.atan2(c[1] - mid[1], c[0] - mid[0]) * 180) / Math.PI, S = (s) => (s.t === "poly" ? { ...s, pts: s.pts.map(P) } : s.t === "line" ? { ...s, p1: P(s.p1), p2: P(s.p2) } : { ...s, c: P(s.c), r: s.r / A });
    const spec = { dims: [], words: [] }; for (const e of L) { const q = small(e), { off, pts, ...rest } = q; if (e.type === "dim") spec.dims.push({ v: "v", k: "dia", c: q.c, r: q.r, ang: ang(q.c), tag: rest }); else spec.words.push({ v: "v", p: pts[0], text: e.text, tag: rest }); }
    // the outermost first, as their way out is the shortest, then those whose pointers still cross
    const there = out.filter((e) => !own.has(e.id) && e.type !== "viewport" && e.type !== "hatch" && !(e.type === "sym" && e.kind === "view")).map(small);
    const run = (dims) => { const E = onPaper(() => annotate({ ...spec, dims }, { id: "v" }, { bbox: b, visible: got.visible.map(S), hidden: [], hatches: [] }, 1, T, { there, walls: sheet ? wallsOf(sheet) : [] })).ents; return { ents: E, dims, x: crossed(E) }; };
    let r = run(spec.dims.sort((x, y) => dist(y.c, mid) - dist(x.c, mid)));
    for (let n = 0; n < 3 && r.x.length; n++) { const first = r, better = r.x[0].map((id) => { const d = first.dims.find((q) => q.tag.id === id); return d && run([d, ...first.dims.filter((q) => q !== d)]); }).filter((q) => q && q.x.length < first.x.length)[0]; if (!better) break; r = better; }
    const at = new Map(r.ents.map((e) => [e.id, e]));
    out = out.map((e) => { const n = own.has(e.id) && at.get(e.id); if (!n) return e; moved++; return e.type === "dim" ? { ...e, off: n.off.map((x) => x * A) } : { ...e, pts: n.pts.map((p, i) => (i ? p.map((x) => x * A) : e.pts[0])) }; });
  }
  return { ents: out, joined, moved };
}
// Pairs of callouts whose pointers cross
function crossed(E) { const W = E.map((e) => [e.id, ...(e.type === "dim" ? [e.c, e.off] : e.pts)]), s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); return W.flatMap(([i, a, b], n) => W.slice(n + 1).filter(([, p, q]) => s(a, b, p) * s(a, b, q) < 0 && s(p, q, a) * s(p, q, b) < 0).map(([j]) => [i, j])); }
const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
// The projection of a view in the coordinates of the paper
const shown = (V) => { const Q = (p) => [p[0] * V.k + V.p[0], p[1] * V.k + V.p[1]], S = (s) => (s.t === "poly" ? { ...s, pts: s.pts.map(Q) } : s.t === "line" ? { ...s, p1: Q(s.p1), p2: Q(s.p2) } : { ...s, c: Q(s.c), r: s.r * V.k }), b = V.got.bbox; return { visible: V.got.visible.map(S), bbox: [...Q([b[0], b[1]]), ...Q([b[2], b[3]])] }; };
