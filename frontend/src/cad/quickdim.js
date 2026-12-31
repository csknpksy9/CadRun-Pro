// Quick dimensioning: which places of the picked objects are measured, and in which row each dimension line stands, so
// that no line or text lies on another. Also the dimension of a chamfer (1×45°).
import { add, sub, mul, dot, dist, norm, polySegs, polar, span, segInter, distToSeg } from "./geom";
import { dimGeom } from "./dims";
import { along, chamfersOf, isAxis, isHidden, isThread, keywaysOf, more, near, radiusDims, roundingsOf, spineOf } from "./features2d";

const DEG = Math.PI / 180;
// The straight pieces, small roundings and single places of an object
function partsOf(e) {
  const L = { lines: [], arcs: [], points: [] }, one = (s) => { if (s.t === "line") L.lines.push([s.p1, s.p2]); else if (span(s.a0, s.a1) > 170 * DEG) L.points.push(s.c); else L.arcs.push([polar(s.c, s.r, s.a0), polar(s.c, s.r, s.a1)]); };
  if (e.type === "line") L.lines.push([e.p1, e.p2]);
  else if (e.type === "arc") one({ t: "arc", ...e });
  else if (e.type === "polyline" && !e.view) {
    const S = polySegs(e).filter((s) => s.t !== "line" || dist(s.p1, s.p2) > 1e-9), smooth = S.length > 40; // a curve drawn as many short pieces only counts with its ends
    if (!smooth) S.forEach(one); else if (!e.closed) L.points.push(e.pts[0], e.pts[e.pts.length - 1]);
  } else if (e.pts?.length) L.points.push(e.pts[0], e.pts[e.pts.length - 1]);
  else if (e.c) L.points.push(e.c);
  return L;
}

// Where a curve goes on without a corner: exactly two pieces end there, in opposite directions
function smoothAt(ents) {
  const ends = [], put = (p, u) => ends.push([p, norm(u)]);
  const seg = (s) => { if (s.t === "line") { put(s.p1, sub(s.p2, s.p1)); put(s.p2, sub(s.p1, s.p2)); } else for (const [a, w] of [[s.a0, 1], [s.a1, -1]]) put(polar(s.c, s.r, a), [-Math.sin(a) * w, Math.cos(a) * w]); };
  for (const e of ents) {
    if (e.type === "line") seg({ t: "line", ...e });
    else if (e.type === "arc") seg({ t: "arc", ...e });
    else if (e.type === "polyline" && !e.view) polySegs(e).forEach((s) => (s.t !== "line" || dist(s.p1, s.p2) > 1e-9) && seg(s));
    else if (e.pts?.length > 1) { const P = e.pts, n = P.length; put(P[0], sub(P[1], P[0])); put(P[n - 1], sub(P[n - 2], P[n - 1])); }
  }
  return (p) => { const L = ends.filter(([q]) => near(q, p, 5e-3)); return L.length === 2 && dot(L[0][1], L[1][1]) < -0.95; };
}

// The places to measure in direction k (0 sideways, 1 upwards): [{ at, pts }], in order. Where a chamfer or rounding runs out is left out.
export function places(ents, k) {
  const P = ents.map(partsOf), lines = P.flatMap((x) => x.lines), arcs = P.flatMap((x) => x.arcs), smooth = smoothAt(ents);
  let pts = [...[...lines.flat(), ...arcs.flat()].filter((p) => !smooth(p)), ...P.flatMap((x) => x.points.filter((p) => !smooth(p)))];
  if (!pts.length) return [];
  // the curves of a view come in many pieces: there the faces across, slopes, centres and the two ends count
  if (ents.every((e) => e.view)) {
    const v = pts.map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), F = lines.filter((l) => dist(...l) > 0.05 && !along(l, k)).flat();
    pts = [...F, ...P.flatMap((x, i) => (ents[i].type === "polyline" ? [] : x.points)), ...pts.filter((p) => p[k] < lo + 5e-3 || p[k] > hi - 5e-3)];
  }
  const all = pts.map((p) => p[k]), size = Math.max(...all) - Math.min(...all), out = [], touches = (p, way, not) => lines.some((l) => l !== not && along(l, way) && (near(l[0], p) || near(l[1], p)));
  for (const s of [...lines.filter((l) => !along(l, 0) && !along(l, 1)), ...arcs]) {
    if (Math.abs(s[0][k] - s[1][k]) > size * 0.12) continue;
    const par = s.map((p) => touches(p, k, s)), perp = s.map((p) => touches(p, 1 - k, s)), i = par[0] !== par[1] ? (par[0] ? 0 : 1) : perp[0] !== perp[1] ? (perp[0] ? 1 : 0) : -1;
    if (i >= 0) out.push(s[i][k]);
  }
  const by = [];
  for (const p of pts.filter((q) => !out.some((v) => Math.abs(v - q[k]) < 5e-3)).sort((a, b) => a[k] - b[k])) { const last = by[by.length - 1]; if (last && p[k] - last.at < 0.01) last.pts.push(p); else by.push({ at: p[k], pts: [p] }); }
  return by;
}

// How far a dimension reaches along its line, and where its text lies: [from, to]
function reach(d, k) {
  const g = dimGeom(d), T = g.text.h || 1, ends = [g.dl[0][k], g.dl[1][k]], on = g.dl[0][1 - k], line = g.lines.filter((l) => l.every((p) => Math.abs(p[1 - k] - on) < 1e-6)).flat().map((p) => p[k]), txt = [g.text.p[k] - g.text.w / 2 - T * 0.2, g.text.p[k] + g.text.w / 2 + T * 0.2];
  return { a: Math.min(...ends, ...line, ...txt), b: Math.max(...ends, ...line, ...txt), txt, ends, on, outside: txt[1] > Math.max(...ends) + 1e-6 };
}
// Moves dimensions that measure in direction k into rows outwards from the first, past the ones already there
export function inRows(dims, k, side, gap, there = [], inner = null) {
  const rows = new Map(), old = there.map((d) => reach(d, k)), done = [], n = k ? [side, 0] : [0, side];
  const hits = (x, y) => x.a < y.b - 1e-6 && y.a < x.b - 1e-6;
  const L = dims.map((d) => ({ d, r: reach(d, k) }));
  // those with room for their text first, the others from the far end back, because their text stands beyond them
  L.sort((x, y) => inner ? inner(x.d) - inner(y.d) : x.r.outside - y.r.outside || (x.r.outside ? y.r.ends[1] - x.r.ends[1] : 0));
  for (const { d, r } of L) {
    let i = 0;
    for (; i < 200; i++) {
      const on = r.on + side * gap * i;
      if ((rows.get(i) || []).some((q) => hits(q, r)) || old.some((q) => Math.abs(q.on - on) < gap * 0.8 && hits(q, r))) continue;
      break;
    }
    rows.set(i, [...(rows.get(i) || []), r]);
    done.push({ ...d, off: add(d.off, mul(n, gap * i)) });
  }
  return done;
}

// ---------- holes in a section ----------
const known = (rounds, d) => { for (const q of rounds) if (Math.abs(q.d - d) < 1e-2) return q; return null; };
const levelsMeet = (a, b, k) => a.pts.some((p) => b.pts.some((q) => Math.abs(p[1 - k] - q[1 - k]) < 1e-2));
// The round places that stand across k, by their axes: [{ x, D: [{ q, s, d, n, hole }], R: how far they reach from the axis, own: places of S that belong to them }]
function holesOf2(ents, S, axes, k, rounds) {
  const vs = ents[0]?.vs || 1, all = ents.flatMap((e) => partsOf(e).lines), slopes = all.filter((l) => !along(l, 0) && !along(l, 1)), W = [];
  for (const l of all.filter((q) => along(q, 1 - k))) { const w = W.find((q) => Math.abs(q.at - l[0][k]) < 5e-3); if (w) w.pts.push(...l); else W.push({ at: l[0][k], pts: [...l] }); }
  return axes.map((x) => {
    const D = [], reach = [];
    for (const s of W.filter((q) => q.at > x + 1e-3)) {
      const q = W.find((o) => Math.abs(o.at + s.at - 2 * x) < 4e-3), r = q && levelsMeet(q, s, k) && known(rounds, (s.at - q.at) / vs); if (r) { D.push({ q, s, ...r }); reach.push(s.at - x); }
    }
    // the wide end of a countersink
    for (const l of slopes) for (const i of [0, 1]) if (D.some((h) => Math.abs(Math.abs(l[1 - i][k] - x) - (h.s.at - x)) < 5e-3) && (l[i][k] - x) * (l[1 - i][k] - x) > 0) reach.push(Math.abs(l[i][k] - x));
    // a half section shows a bore on one side only
    const lone = rounds.length ? W.filter((s) => Math.abs(s.at - x) > 1e-3 && !W.some((o) => Math.abs(o.at + s.at - 2 * x) < 4e-3)).map((s) => ({ s, ...known(rounds, (2 * Math.abs(s.at - x)) / vs) })).filter((h) => h.hole) : [];
    return { x, D, lone, R: Math.max(0, ...reach), own: new Set(S.filter((s) => reach.some((r) => Math.abs(Math.abs(s.at - x) - r) < 5e-3))) };
  }).filter((h) => h.D.length);
}
// Rows of dimensions, each group outside of the one before
function stacked(groups, k, side, gap, old) {
  const n = k ? [side, 0] : [0, side], out = []; let base = 0;
  for (const [L, inner] of groups) {
    if (!L.length) continue; const from = L.map((d) => ({ ...d, off: add(d.off, mul(n, gap * base)) })), got = inRows(from, k, side, gap, [...old, ...out], inner ? (d) => d.p2[k] - d.p1[k] : null);
    base = 1 + Math.max(...got.map((d) => Math.round(Math.abs(d.off[1 - k] - L[0].off[1 - k]) / gap))); out.push(...got);
  }
  return out;
}
// Across the axes of holes: their diameters, the places of their axes, what else stands there and the whole; for a turned part its
// diameters and the pitch circles of holes that lie opposite one another. null: there are no holes to tell apart
function holeDims({ H, S, y0, mine, k, c, side, gap, old, dim, line, at, deep, drawnAs }) {
  const lo = S[0], hi = S[S.length - 1], main = y0 !== null && H.find((h) => Math.abs(h.x - y0) < 4e-3 && h.D.some((q) => Math.abs(q.q.at - lo.at) < 5e-3 && Math.abs(q.s.at - hi.at) < 5e-3)), off = H.filter((h) => h !== main && h.D.every((q) => q.hole));
  if (main && !off.length && !main.lone.length) return null;
  const v = mine.flatMap((e) => { const P = partsOf(e); return [...P.lines.flat(), ...P.points]; }).map((p) => p[1 - k]), e0 = Math.min(...v), e1 = Math.max(...v), rim = side < 0 ? e0 : e1, far = side < 0 ? e1 : e0;
  // where the axes are measured on this side, holes open on both sides have their diameters on the other
  const only = !main && off.length && off.every((h) => Math.abs(h.x - (lo.at + hi.at) / 2) < 4e-3), marked = (h) => off.includes(h) && !only && (!main || off.some((o) => o !== h && Math.abs(o.x + h.x - 2 * y0) < 4e-3)), both = !main && off.some(marked);
  const near2 = [], back = [], told = new Set(), Ø = (h, q) => ({ pre: `${h !== main && q.hole && q.n > 1 ? `${q.n}× ` : ""}Ø` });
  // equal holes once; a diameter that only opens on the other side stands there, so that no line runs through the part
  for (const h of [...(main ? [] : H), ...(main ? off : [])]) for (const q of h.D) {
    const key = `${q.d.toFixed(2)}`; if (told.has(key)) continue; told.add(key);
    const P = [...q.q.pts, ...q.s.pts].map((p) => p[1 - k]), here = P.some((y) => Math.abs(y - rim) < 5e-3), there = P.some((y) => Math.abs(y - far) < 5e-3);
    if (!there || (here && !both)) near2.push(dim(q.q, q.s, { ...Ø(h, q), ...(marked(h) ? { out: 1 } : {}) })); // the line of the axis would run through its text
    else { const y = (s) => s.pts.reduce((a, b) => (Math.abs(b[1 - k] - far) < Math.abs(a[1 - k] - far) ? b : a)); back.push({ ...dim(q.q, q.s, Ø(h, q)), p1: y(q.q), p2: y(q.s), off: at(c[k], far - side * Math.max(gap, Math.min(Math.abs(c[1 - k] - rim), 3 * gap))) }); }
  }
  const own = new Set(H.flatMap((h) => [...h.own])); own.delete(lo); own.delete(hi);
  let chain = [], sum = [], wide = [];
  if (main) {
    wide = main.D.map((q) => dim(q.q, q.s, { pre: "Ø" }));
    for (const { s } of main.lone) { const y = s.pts.reduce((a, b) => (Math.abs(b[1 - k] - c[1 - k]) < Math.abs(a[1 - k] - c[1 - k]) ? b : a)), z = at(2 * main.x - s.at, y[1 - k]); wide.push(s.at > main.x ? line(z, y, { pre: "Ø", one: 1 }) : line(y, z, { pre: "Ø", one: 2 })); }
    for (const h of off.filter((o) => o.x > y0)) { const o = off.find((g) => Math.abs(g.x + h.x - 2 * y0) < 4e-3); if (o && !wide.some((d) => Math.abs(d.p2[k] - h.x) < 1e-3)) wide.push(line(at(o.x, rim), at(h.x, rim), { pre: "Ø" })); }
  } else {
    const P = [...S.filter((s) => !own.has(s)), ...(only ? [] : off.map((h) => ({ at: h.x, pts: [at(h.x, rim)] })))].sort((a, b) => a.at - b.at);
    chain = P.slice(1).map((s, i) => [P[i], s]).filter(([a, b]) => b.at - a.at > 1e-2).map(([a, b]) => dim(a, b)); if (chain.length > 1) sum = [dim(lo, hi, { text: "(<>)" })];
  }
  const fresh = (L) => L.filter((d) => !drawnAs(d));
  return [...stacked([[fresh([...near2, ...deep]), true], [fresh(wide), true], [fresh(chain), false], [fresh(sum), true]], k, side, gap, old), ...stacked([[fresh(back), true]], k, -side, gap, old)];
}
// Along the axes of holes: steps that lie inside a hole are its depths, measured from the side it opens to. → { S without them, dims: [[from, to]] }
function stepsOf(ents, S, k, rounds, turn, axes, c) {
  const cross = places(ents, 1 - k);
  const H = holesOf2(ents, cross, axes, 1 - k, rounds).filter((h) => (turn === null || Math.abs(h.x - turn) > 4e-3) && h.D.every((q) => q.hole)); if (!H.length) return { S, dims: [] };
  const lines = ents.flatMap((e) => partsOf(e).lines), dims = [], told = new Set(), lo = S[0].at, hi = S[S.length - 1].at;
  const out = S.filter((s) => {
    if (s.at < lo + 1e-3 || s.at > hi - 1e-3) return true;
    const own = s.pts.map((p) => H.find((h) => Math.abs(p[1 - k] - h.x) < h.R + 5e-3)); if (own.some((h) => !h)) return true;
    for (const h of [...new Set(own)].sort((a, b) => Math.abs(a.x - c[1 - k]) - Math.abs(b.x - c[1 - k]))) {
      const ends = lines.flatMap((l) => [0, 1].filter((i) => Math.abs(l[i][k] - s.at) < 5e-3 && Math.abs(l[i][1 - k] - h.x) < h.R + 5e-3 && Math.abs(l[1 - i][k] - s.at) > 1e-2).map((i) => ({ from: l[i], to: l[1 - i], r: Math.abs(l[1 - i][1 - k] - h.x) }))).sort((a, b) => b.r - a.r), w = ends[0];
      if (!w || !along([w.from, w.to], k)) continue; // a countersink has its width and angle instead
      const y = w.to[k] > s.at ? hi : lo; if (Math.abs(w.to[k] - y) > 1e-2) continue;
      const key = `${Math.abs(y - s.at).toFixed(2)}|${h.D.map((q) => q.d.toFixed(2)).sort().join()}`; if (told.has(key)) continue; told.add(key); dims.push([w.from, w.to]);
    }
    return false;
  });
  return { S: out, dims };
}

const boxFar = (L, c) => { const p = L.flatMap((e) => (e.type === "line" ? [e.p1, e.p2] : e.pts || (e.c ? [e.c] : []))), g = [0, 1].map((i) => Math.max(Math.min(...p.map((q) => q[i])) - c[i], c[i] - Math.max(...p.map((q) => q[i])), 0)); return Math.hypot(...g); };
// rounds: the round faces of the model by the way their axes run on the paper, { across, along (the measured direction): [{ d, n: how many equal holes, hole }] }; with them the holes of a view get their own sizes
// The quick dimensions of objects at place c. o: { mk makes a dimension, gap between rows, there: dimensions already drawn, round(d): is this the diameter of a round face }
export function quickDims(ents, vert, c, { mk, gap, there = [], round = () => false, rounds = null }) {
  const views = new Map(); // of several views the one next to the picked place is measured
  for (const e of ents) if (!["dim", "sym", "text", "leader", "hatch", "table"].includes(e.type) && !isThread(e)) views.set(e.view || "", [...(views.get(e.view || "") || []), e]);
  const groups = [...views.values()], mine = groups.length > 1 && !views.has("") ? groups.sort((a, b) => boxFar(a, c) - boxFar(b, c))[0] : groups.flat();
  const seen = mine.filter((e) => !isAxis(e) && !(e.view && isHidden(e)) && !(e.view && /:s\d+$/.test(e.id))), k = vert ? 1 : 0, y0 = spineOf(mine, k), turn = spineOf(mine, 1 - k), keys = keywaysOf(mine, k, y0), cuts = keywaysOf(mine, 1 - k, turn);
  // a keyway has its own sizes
  const slots = new Set([...keys, ...cuts].flatMap((q) => q.ids)), real = seen.filter((e) => !slots.has(e.id)), S = places(real.length ? real : mine, k);
  if (S.length < 2) return [];
  const mid = (Math.min(...S.flatMap((s) => s.pts.map((p) => p[1 - k]))) + Math.max(...S.flatMap((s) => s.pts.map((p) => p[1 - k])))) / 2, side = c[1 - k] < mid ? -1 : 1;
  const face = (s) => s.pts.reduce((a, b) => (Math.abs(b[1 - k] - c[1 - k]) < Math.abs(a[1 - k] - c[1 - k]) ? b : a)), near1 = (d) => d.kind !== "angular" && d.p1 && d.p2;
  const dim = (a, b, more) => mk({ kind: "linear", rotated: vert ? "v" : "h", p1: face(a), p2: face(b), off: c, ...more }), old = there.filter((d) => near1(d) && (() => { const g = dimGeom(d); return g.dl && Math.abs(g.dl[0][1 - k] - g.dl[1][1 - k]) < 1e-6; })());
  // a turned part measured across its axis has diameters, one outside the other
  const drawnAs = (d) => old.some((o) => [[o.p1, o.p2], [o.p2, o.p1]].some(([p, q]) => Math.abs(p[k] - d.p1[k]) < 1e-3 && Math.abs(q[k] - d.p2[k]) < 1e-3)), at = (x, y) => (vert ? [y, x] : [x, y]), line = (p1, p2, o) => mk({ kind: "linear", rotated: vert ? "v" : "h", p1, p2, off: c, ...o });
  // across the axis a keyway shows its width, or from its floor to the other side of the shaft
  const deep = cuts.map((q) => { const x = c[1 - k] < mid ? q.a : q.b, [lo, hi] = q.w || [Math.min(...q.floor), Math.max(...q.floor)]; return line(at(lo, x), at(hi, x)); }).filter((d) => !drawnAs(d));
  // seen from its end a turned part shows circles: what lies straight there (a keyway) is no diameter
  const cross = mine.filter((e) => isAxis(e) && e.type === "line"), hub = seen.find((e) => e.c && e.r && (e.type === "circle" || (e.type === "arc" && span(e.a0, e.a1) > 170 * DEG)) && !slots.has(e.id) && [0, 1].every((i) => cross.some((l) => along([l.p1, l.p2], 1 - i) && Math.abs(l.p1[i] - e.c[i]) < 1e-3 && Math.max(l.p1[1 - i], l.p2[1 - i]) > e.c[1 - i] + e.r && Math.min(l.p1[1 - i], l.p2[1 - i]) < e.c[1 - i] - e.r)) && spineOf(mine, 0) !== null && spineOf(mine, 1) !== null), endOn = !!hub;
  if (hub) { // the mouth of the keyway on the circle is no size, and its width is one size, not two halves
    const discs = seen.filter((e) => e.c && e.r), onRim = (L) => discs.some((e) => near(e.c, hub.c) && L.every((p) => Math.abs(Math.hypot(p[0] - e.c[0], p[1] - e.c[1]) - e.r) < 1e-3)), hole = (s) => s && discs.some((e) => !near(e.c, hub.c) && Math.abs(e.c[k] - s.at) < 1e-3);
    for (let i = S.length - 1; i >= 0; i--) if (Math.abs(S[i].at - hub.c[k]) > 1e-3 && S[i].pts.length && onRim(S[i].pts) && !hole(S[i])) S.splice(i, 1);
    const i = S.findIndex((s) => Math.abs(s.at - hub.c[k]) < 1e-3), [a, b] = [S[i - 1], S[i + 1]];
    if (i > 0 && b && !hole(a) && !hole(b) && !hole(S[i]) && Math.abs(a.at + b.at - 2 * hub.c[k]) < 2e-3) S.splice(i, 1);
    // a closed keyway is hidden from the end, its mouth is not: the width is given there
    const walls = mine.filter((e) => isHidden(e) && e.type === "line" && along([e.p1, e.p2], 1 - k)).map((e) => ({ at: e.p1[k], top: [e.p1, e.p2].sort((p, q) => dist(q, hub.c) - dist(p, hub.c))[0] })), pair = S.length < 2 && walls.flatMap((x) => walls.filter((y) => y.at > x.at + 1e-3 && Math.abs(x.at + y.at - 2 * hub.c[k]) < 2e-3 && Math.abs(x.top[1 - k] - y.top[1 - k]) < 2e-3).map((y) => line(x.top, y.top))).filter((d) => !drawnAs(d));
    if (pair) return inRows(pair.slice(0, 1), k, side, gap, old);
  }
  const axes = endOn ? [] : mine.filter((e) => isAxis(e) && e.type === "line" && along([e.p1, e.p2], 1 - k)).map((e) => e.p1[k]);
  const H = rounds && !hub ? holesOf2(real, S, [...new Set(axes.map((x) => +x.toFixed(4)))], k, rounds.across) : null;
  if (H?.length) { const D = holeDims({ H, S, y0: spineOf(mine, 1 - k), mine: real, k, c, side, gap, old, dim, line, at, deep, drawnAs }); if (D) return D; }
  for (const x of axes) {
    const pairs = S.filter((s) => s.at > x + 1e-3).map((s) => [S.find((q) => Math.abs(q.at + s.at - 2 * x) < 2e-3), s]).filter(([q]) => q), vs = real[0]?.vs || 1, dia = pairs.filter(([q, s]) => round((s.at - q.at) / vs));
    if (dia.length) return inRows([...dia.map(([q, s]) => dim(q, s, { pre: "Ø" })), ...deep], k, side, gap, old, (d) => d.p2[k] - d.p1[k]);
  }
  const T = rounds ? stepsOf(real, S, k, rounds.along, turn, [...new Set(mine.filter((e) => isAxis(e) && e.type === "line" && along([e.p1, e.p2], k)).map((e) => +e.p1[1 - k].toFixed(4)))], c) : { S, dims: [] }, chain = T.S.slice(1).map((s, i) => dim(T.S[i], s)), extra = [...deep];
  if (rounds && T.S.length > 2) { const d = dim(T.S[0], T.S[T.S.length - 1], { text: "(<>)" }); if (!drawnAs(d)) extra.push(d); } // ISO 129-1: the sum of a chain is an auxiliary size
  extra.push(...T.dims.map(([p, q]) => (p[k] < q[k] ? line(p, q) : line(q, p))));
  for (const q of keys) { // its length, and how far it is from the nearest step
    const by = S.flatMap((s) => (s.at < q.a - 1e-3 ? [[q.a - s.at, s, q.a]] : s.at > q.b + 1e-3 ? [[s.at - q.b, s, q.b]] : [])).sort((x, y) => x[0] - y[0])[0], own = line(at(q.a, q.y), at(q.b, q.y));
    extra.push(own); if (by) { const p = face(by[1]), z = at(by[2], q.y); extra.push(p[k] < z[k] ? line(p, z) : line(z, p)); }
  }
  if (turn !== null) return inRows([...chain, ...extra.filter((d) => !drawnAs(d))], k, side, gap, old); // chamfers and roundings of a turned part are measured along its axis
  const is = { y0, round: rounds ? (d) => round(d) || !!known(rounds.along, d) : round }, to = (f) => Math.abs(f.at[1 - k] - c[1 - k]);
  for (const g of chamfersOf(real, k, is)) {
    if (there.some((d) => d.ch && g.all.some((f) => (near(f.p1, d.p1) && near(f.p2, d.p2)) || (near(f.p1, d.p2) && near(f.p2, d.p1))))) continue;
    const f = g.all.reduce((a, b) => (to(b) < to(a) - 1e-3 || (to(b) < to(a) + 1e-3 && b.at[k] > a.at[k]) ? b : a)); // the last one: there is room for its text
    extra.push(line(f.p1, f.p2, { ch: 1, ...more(g) }));
  }
  const rows = inRows([...chain, ...extra.filter((d) => d.ch || !drawnAs(d))], k, side, gap, old), R = roundingsOf(real, k, is).filter((g) => !there.some((d) => d.kind === "radius" && g.all.some((f) => near(f.c, d.c) && Math.abs(f.r - d.r) < 1e-3)));
  return [...rows, ...radiusDims(R, seen, k, c, { mk, there: [...there, ...rows] })];
}

// ---------- chamfers ----------
// The lines that a sloped line runs into: { p1, p2, dirs } with the directions a chamfer there is measured in, or null when it is no chamfer
export function chamferAt([p1, p2], ents) {
  const L = ents.filter((e) => !isAxis(e)).flatMap((e) => partsOf(e).lines).filter((l) => !(near(l[0], p1) && near(l[1], p2)) && !(near(l[0], p2) && near(l[1], p1))), u = norm(sub(p2, p1)), dirs = [];
  if (dist(p1, p2) < 1e-6) return null;
  const next = L.filter((l) => [p1, p2].some((p) => near(l[0], p) || near(l[1], p)));
  if (next.length && next.every((l) => dist(...l) < dist(p1, p2))) return null; // the side between two chamfers
  for (const l of next) { const v = norm(sub(l[1], l[0])), c = Math.abs(dot(u, v)); if (c < 0.996 && c > 0.087 && !dirs.some((d) => Math.abs(dot(d, v)) > 0.9999)) dirs.push(v); }
  if (!dirs.length) for (const v of [[1, 0], [0, 1]]) if (Math.abs(dot(u, v)) < 0.996 && Math.abs(dot(u, v)) > 0.087) dirs.push(v);
  return dirs.length ? { p1, p2, dirs } : null;
}
// The chamfer next to a click: small ones are hard to hit, so any within `far` counts
export function chamferNear(p, ents, far) {
  const L = ents.filter((e) => !isAxis(e) && !isHidden(e)).flatMap((e) => partsOf(e).lines).map((l) => [distToSeg(p, ...l), l]).filter(([d]) => d <= far).sort((x, y) => x[0] - y[0]);
  for (const [, l] of L) { const c = !along(l, 0) && !along(l, 1) && chamferAt(l, ents); if (c) return c; }
  for (const [, l] of L) { const c = chamferAt(l, ents); if (c) return c; }
  return null;
}
// The dimension of a chamfer with its line at c: measured along the side whose dimension line lies further out there
export function chamferDim({ p1, p2, dirs }, c) {
  const out = (v) => { const n = [-v[1], v[0]], a = dot(p1, n), b = dot(p2, n), q = dot(c, n); return Math.max(Math.min(a, b) - q, q - Math.max(a, b), 0); }, v = [...dirs].sort((a, b) => out(b) - out(a))[0];
  const a = Math.atan2(v[1], v[0]), flat = Math.abs(Math.sin(a)) < 1e-6, up = Math.abs(Math.cos(a)) < 1e-6;
  return { kind: "linear", ch: 1, rotated: flat ? "h" : up ? "v" : a, p1, p2, off: c };
}
// The chamfer made larger or smaller at its corner, with its angle kept: map from id to the new object, or null
export function chamferTo(d, k, ents) {
  const { p1, p2 } = d, L = ents.filter((e) => (e.type === "line" || (e.type === "polyline" && !e.reg)) && !isAxis(e)), lines = L.flatMap((e) => partsOf(e).lines);
  const side = (p, o) => lines.find((l) => (near(l[0], p, 1e-5) || near(l[1], p, 1e-5)) && !near(l[0], o, 1e-5) && !near(l[1], o, 1e-5)), A = side(p1, p2), B = side(p2, p1);
  const X = A && B && segInter({ t: "line", a: A[0], b: A[1] }, { t: "line", a: B[0], b: B[1] }, true, true)[0];
  if (!X) return null;
  const n1 = add(X, mul(sub(p1, X), k)), n2 = add(X, mul(sub(p2, X), k)), left = (l, p, n) => { const o = near(l[0], p, 1e-5) ? l[1] : l[0]; return dot(sub(o, n), sub(o, p)) > 1e-9; };
  if (!left(A, p1, n1) || !left(B, p2, n2)) return { error: "Bu pah için kenarda yer yok" };
  const go = (p) => (near(p, p1, 1e-5) ? n1 : near(p, p2, 1e-5) ? n2 : p), map = new Map();
  for (const e of L) { const q = e.type === "line" ? { ...e, p1: go(e.p1), p2: go(e.p2) } : { ...e, pts: e.pts.map(go) }; if (e.type === "line" ? q.p1 !== e.p1 || q.p2 !== e.p2 : q.pts.some((p, i) => p !== e.pts[i])) map.set(e.id, q); }
  return { map, dim: { ...d, p1: n1, p2: n2 } };
}
