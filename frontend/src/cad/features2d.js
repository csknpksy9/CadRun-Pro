// What the lines of a drawing show besides steps: chamfers, roundings and keyways, for quick dimensioning.
import { add, sub, mul, dot, dist, norm, polySegs, polar, span, segInter } from "./geom";
import { dimGeom } from "./dims";

const DEG = Math.PI / 180;
export const near = (a, b, t = 1e-3) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t;
export const isAxis = (e) => e.layer === "Eksen" || e.layer === "Konstrüksiyon" || e.ltype === "Center";
// The fine lines of a thread, which are no edges of the part
export const isThread = (e) => !!e.thr;
export const isHidden = (e) => e.layer === "Gizli" || e.ltype === "Hidden";
export const along = ([p, q], k) => Math.abs(p[1 - k] - q[1 - k]) < 1e-3 && Math.abs(p[k] - q[k]) > 1e-3;
const ends = (a) => [polar(a.c, a.r, a.a0), polar(a.c, a.r, a.a1)];
const segs = (e) => (e.type === "line" ? [{ t: "line", p1: e.p1, p2: e.p2 }] : e.type === "arc" ? [{ t: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }] : e.type === "polyline" ? polySegs(e) : []).map((s) => ({ ...s, id: e.id }));
const linesOf = (ents) => ents.flatMap(segs).filter((s) => s.t === "line" && dist(s.p1, s.p2) > 1e-3).map((s) => Object.assign([s.p1, s.p2], { id: s.id }));

// The axis of a turned part along k: a centre line over the whole length with as much on one side as on the other (that of a hole in a
// plate is none). → its place across, or null
export function spineOf(ents, k) {
  const v = ents.filter((e) => !isAxis(e)).flatMap(segs).flatMap((s) => (s.t === "line" ? [s.p1[k], s.p2[k]] : ends(s).map((p) => p[k]))), lo = Math.min(...v), hi = Math.max(...v);
  const a = ents.find((e) => isAxis(e) && e.type === "line" && along([e.p1, e.p2], k) && Math.min(e.p1[k], e.p2[k]) < lo + 1e-3 && Math.max(e.p1[k], e.p2[k]) > hi - 1e-3 && even(ents, k, e.p1[1 - k]));
  return a ? a.p1[1 - k] : null;
}
const even = (ents, k, y) => { const real = ents.filter((e) => !isAxis(e) && !isThread(e)), w = [...real.flatMap(segs).flatMap((s) => (s.t === "line" ? [s.p1[1 - k], s.p2[1 - k]] : ends(s).map((p) => p[1 - k]))), ...real.filter((e) => e.c && e.r && (e.type === "circle" || span(e.a0, e.a1) > 170 * DEG)).flatMap((e) => [e.c[1 - k] - e.r, e.c[1 - k] + e.r])], a = y - Math.min(...w), b = Math.max(...w) - y; return Math.abs(a - b) < 0.02 * Math.max(a, b) + 0.02; };
// Is there a line straight across the axis from p to its mirror image, as the edge of a turned part is seen?
function across(p, y0, lines, k) {
  const h = Math.abs(p[1 - k] - y0), got = lines.filter((l) => along(l, 1 - k) && Math.abs(l[0][k] - p[k]) < 1e-3).reduce((s, l) => s + Math.max(0, Math.min(Math.max(l[0][1 - k], l[1][1 - k]), y0 + h) - Math.max(Math.min(l[0][1 - k], l[1][1 - k]), y0 - h)), 0);
  return h > 1e-3 && got > 1.9 * h;
}
// Equal ones together. On a turned part the two sides of the axis are one and the same: [{ n, all, ids }], n is how many there are
function grouped(L, k, y0) {
  const out = new Map();
  for (const f of L) {
    const g = out.get(f.size) || { ...f, all: [], keys: new Set(), ids: [] }, side = f.turned ? Math.abs(f.at[1 - k] - y0) : f.at[1 - k];
    if (![...g.keys].some(([x, y]) => Math.abs(x - f.at[k]) < 0.02 && Math.abs(y - side) < 0.02)) g.keys.add([f.at[k], side]); g.all.push(f); if (!g.ids.includes(f.id)) g.ids.push(f.id);
    out.set(f.size, g);
  }
  return [...out.values()].map(({ keys, ...g }) => ({ ...g, n: keys.size }));
}
const isRound = (p, y0, k, round, vs) => y0 !== null && round((2 * Math.abs(p[1 - k] - y0)) / vs);

// Short slopes at a corner of two sides: groups of { p1, p2, n, all }
export function chamfersOf(ents, k, { y0 = null, round = () => false } = {}) {
  const lines = linesOf(ents), v = lines.flat(), size = Math.max(...v.map((p) => p[k])) - Math.min(...v.map((p) => p[k])), vs = ents[0]?.vs || 1, L = [];
  const touches = (p, way, not) => lines.some((l) => l !== not && along(l, way) && (near(l[0], p) || near(l[1], p)));
  for (const l of lines) {
    const [p1, p2] = l, a = Math.atan2(Math.abs(p1[1 - k] - p2[1 - k]), Math.abs(p1[k] - p2[k])) / DEG;
    if (a < 14.9 || a > 75.1 || Math.abs(p1[k] - p2[k]) > size * 0.12 || !((touches(p1, k, l) && touches(p2, 1 - k, l)) || (touches(p1, 1 - k, l) && touches(p2, k, l)))) continue;
    const turned = y0 !== null && ([p1, p2].some((p) => isRound(p, y0, k, round, vs)) || [p1, p2].every((p) => across(p, y0, lines, k)));
    L.push({ p1, p2, at: mul(add(p1, p2), 0.5), id: l.id, turned, size: `${Math.abs(p1[k] - p2[k]).toFixed(3)}|${Math.abs(p1[1 - k] - p2[1 - k]).toFixed(3)}` });
  }
  return grouped(L, k, y0);
}
// Roundings between two sides: groups of { c, r, a0, a1, n, all }
export function roundingsOf(ents, k, { y0 = null, round = () => false } = {}) {
  const lines = linesOf(ents), v = lines.flat().map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), vs = ents[0]?.vs || 1, L = [];
  for (const s of ents.flatMap(segs)) {
    const w = s.t === "arc" ? span(s.a0, s.a1) / DEG : 0;
    if (w < 25 || w > 170) continue;
    // it runs on into a side without a corner
    const E = ends(s), smooth = E.some((p, i) => { const a = i ? s.a1 : s.a0, u = [-Math.sin(a), Math.cos(a)]; return lines.some((l) => (near(l[0], p, 5e-3) || near(l[1], p, 5e-3)) && Math.abs(dot(norm(sub(l[1], l[0])), u)) > 0.999); });
    if (!smooth) continue;
    const turned = y0 !== null && E.some((p) => isRound(p, y0, k, round, vs) || (p[k] > lo + 1e-3 && p[k] < hi - 1e-3 && across(p, y0, lines, k)));
    L.push({ c: s.c, r: s.r, a0: s.a0, a1: s.a1, at: s.c, id: s.id, turned, size: s.r.toFixed(3) });
  }
  return grouped(L, k, y0);
}
// Keyways of a turned part. Seen from above: two half circles joined by two sides; from the side: a floor of hidden lines.
// → [{ a, b from and to along k, y (the place of the ends), w: [low, high] of the width, floor, ids }]
export function keywaysOf(ents, k, y0) {
  if (y0 === null) return [];
  const real = ents.filter((e) => !isAxis(e)), out = [], P = (x, y) => (k ? [y, x] : [x, y]);
  const arcs = real.filter((e) => !isHidden(e)).flatMap(segs).filter((s) => s.t === "arc" && span(s.a0, s.a1) > 170 * DEG), lines = linesOf(real.filter((e) => !isHidden(e)));
  for (const a of arcs) for (const b of arcs) {
    if (b.c[k] - a.c[k] < 1e-3 || Math.abs(a.r - b.r) > 1e-3 || Math.abs(a.c[1 - k] - b.c[1 - k]) > 1e-3 || out.some((q) => near(q.c, a.c))) continue;
    const y = a.c[1 - k], sides = [-1, 1].map((s) => lines.find((l) => along(l, k) && Math.abs(l[0][1 - k] - y - s * a.r) < 5e-3 && Math.abs(Math.min(l[0][k], l[1][k]) - a.c[k]) < 5e-3 && Math.abs(Math.max(l[0][k], l[1][k]) - b.c[k]) < 5e-3));
    if (!sides[0] || !sides[1]) continue;
    out.push({ c: a.c, a: a.c[k] - a.r, b: b.c[k] + b.r, y, w: [y - a.r, y + a.r], ids: [...sides.map((l) => l.id), ...arcs.filter((q) => near(q.c, a.c) || near(q.c, b.c)).map((q) => q.id)] });
  }
  const dark = linesOf(real.filter(isHidden)), marks = ents.filter((e) => isAxis(e) && e.type === "line" && along([e.p1, e.p2], 1 - k)).map((e) => e.p1[k]);
  for (const f of dark.filter((l) => along(l, k))) {
    const [p, q] = f[0][k] < f[1][k] ? f : [f[1], f[0]], y = p[1 - k], up = (e) => dark.filter((l) => along(l, 1 - k)).map((l) => (near(l[0], e) ? l[1] : near(l[1], e) ? l[0] : null)).find(Boolean), u1 = up(p), u2 = up(q);
    if (!u1 || !u2 || Math.abs(u1[1 - k] - u2[1 - k]) > 1e-3 || Math.abs(u1[1 - k] - y0) < Math.abs(y - y0) || marks.some((m) => Math.abs(m - (p[k] + q[k]) / 2) < 1e-3)) continue; // a centre line in the middle: a hole
    out.push({ c: P(p[k], y), a: p[k], b: q[k], y: u1[1 - k], floor: [y, 2 * y0 - u1[1 - k]], ids: [] });
  }
  return out;
}

// ---------- radii around the part ----------
const boxHits = (b, [p, q]) => { let t0 = 0, t1 = 1; for (const i of [0, 1]) { const d = q[i] - p[i]; if (Math.abs(d) < 1e-12) { if (p[i] < b[i] || p[i] > b[i + 2]) return false; continue; } const u = (b[i] - p[i]) / d, v = (b[i + 2] - p[i]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t0 <= t1; };
const crosses = ([a, b], [c, d]) => !!segInter({ t: "line", a, b }, { t: "line", a: c, b: d }).length;
const drawn = (d) => { const g = dimGeom(d), t = g.text, u = [Math.cos(t.rot), Math.sin(t.rot)], n = [-u[1], u[0]], P = [[-0.5, -0.15], [0.5, -0.15], [0.5, 1.15], [-0.5, 1.15]].map(([x, y]) => add(t.p, add(mul(u, x * t.w), mul(n, y * t.h)))), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return { lines: g.lines.flatMap((l) => l.slice(1).map((p, i) => [l[i], p])), box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], h: t.h }; };
// One radius dimension for each group, outside the part and clear of its lines and the dimensions there. c: where the rows of dimensions go
export function radiusDims(groups, ents, k, c, { mk, there = [] }) {
  const S = ents.flatMap(segs).flatMap((s) => (s.t === "line" ? [[s.p1, s.p2]] : [ends(s)])), all = S.flat(), size = Math.max(...[0, 1].map((i) => Math.max(...all.map((p) => p[i])) - Math.min(...all.map((p) => p[i])))), mid = (Math.min(...all.map((p) => p[1 - k])) + Math.max(...all.map((p) => p[1 - k]))) / 2, side = Math.sign(c[1 - k] - mid) || 1;
  const taken = there.map(drawn), out = [];
  for (const g of groups) {
    let best = null;
    const far = [...g.all].sort((a, b) => side * (a.at[1 - k] - b.at[1 - k])).slice(0, 4); // beyond the part, away from the rows
    for (const [i, f] of far.entries()) for (const back of [0, 1]) for (const t of [0.5, 0.3, 0.7]) {
      const a = f.a0 + span(f.a0, f.a1) * t, v = mul([Math.cos(a), Math.sin(a)], back ? -1 : 1), tip = polar(f.c, f.r, a), from = add(tip, mul(v, f.r * 0.02));
      const shut = S.some((s) => crosses([from, add(tip, mul(v, 3 * size))], s)) ? 200 : 0; // looks into the part
      if (best && shut + i > best.cost) continue;
      for (const step of [2.5, 4, 6, 9, 13, 18]) {
        const h = best?.h || 2.5, off = add(back ? f.c : tip, mul(v, step * h)), d = mk({ kind: "radius", c: f.c, r: f.r, off, ...(back ? { back: 1 } : {}), ...more(g) }), q = drawn(d), L = [[from, off], q.lines[q.lines.length - 1]];
        const cost = shut + i + step + Math.abs(t - 0.5) * 4 + S.reduce((n, s) => n + (boxHits(q.box, s) ? 40 : 0) + (crosses(L[1], s) || crosses(L[0], s) ? 15 : 0), 0) + taken.reduce((n, o) => n + (q.box[0] < o.box[2] && o.box[0] < q.box[2] && q.box[1] < o.box[3] && o.box[1] < q.box[3] ? 60 : 0) + o.lines.reduce((m, l) => m + (boxHits(q.box, l) ? 40 : 0) + (L.some((x) => crosses(x, l)) ? 8 : 0), 0) + (L.some((x) => boxHits(o.box, x)) ? 40 : 0), 0);
        if (!best || cost < best.cost) best = { d, q, cost, h: q.h };
      }
    }
    if (best) { out.push(best.d); taken.push(best.q); }
  }
  return out;
}
// Several equal ones have one dimension: "2× ". same: the objects they belong to, so that a new value reaches all of them
export const more = (g) => (g.n > 1 ? { pre: `${g.n}× `, same: g.ids } : {});
// The other places that a dimension with "n× " speaks for
export function alike(d, ents) {
  const own = ents.filter((e) => d.same.includes(e.id)), v = d.ch && sub(d.p2, d.p1);
  if (d.ch) return linesOf(own).filter(([p, q]) => [0, 1].every((i) => Math.abs(Math.abs(p[i] - q[i]) - Math.abs(v[i])) < 1e-3) && !(near(p, d.p1) || near(q, d.p1))).map(([p1, p2]) => ({ p1, p2 }));
  return own.flatMap(segs).filter((s) => s.t === "arc" && Math.abs(s.r - d.r) < 1e-3 && !near(s.c, d.c)).map((s) => ({ c: s.c, r: s.r, off: add(s.c, sub(d.off, d.c)) }));
}
