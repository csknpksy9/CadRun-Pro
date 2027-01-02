// Technical drawing symbols (entity type "sym"): geometrical tolerance frames and datums (ISO 1101, ISO 5459),
// surface texture (ISO 21920-1), welds (ISO 2553 system A), edges (ISO 13715), balloons (ISO 6433), section marks (ISO 128-3).
// Every symbol becomes plain lines, arcs, arrows, filled polygons and texts, so all renderers and exporters share one path.
import { add, sub, mul, dot, dist, norm, perp, polar, eff, gctx, TAU } from "./geom";
import { textWidth } from "./font";
import { dimGeom, leaderGeom } from "./dims";
import { valueOf } from "./gentol";

export const GEO = [["⏤", "Doğrusallık"], ["⏥", "Düzlemsellik"], ["○", "Dairesellik"], ["⌭", "Silindiriklik"], ["⌒", "Çizgi profili"], ["⌓", "Yüzey profili"], ["∥", "Paralellik"], ["⊥", "Diklik"], ["∠", "Açısallık"], ["⌖", "Konum"], ["◎", "Eş merkezlilik"], ["⌯", "Simetri"], ["↗", "Dairesel salgı"], ["⌰", "Toplam salgı"]];
export const NEEDS_NO_DATUM = new Set(["⏤", "⏥", "○", "⌭"]);
export const NEEDS_DATUM = new Set(["∥", "⊥", "∠", "◎", "⌯", "↗", "⌰"]);
export const WELDS = [["fillet", "Köşe kaynağı"], ["square", "Küt (I)"], ["V", "V"], ["bevel", "Yarım V"], ["Y", "Y"], ["U", "U"], ["J", "J (yarım U)"], ["plug", "Tapa"], ["spot", "Nokta"], ["seam", "Dikiş kaynağı"], ["surf", "Dolgu"]];

const empty = () => ({ lines: [], arcs: [], arrows: [], fills: [], texts: [], wide: [], center: [] });

// Leader from the arrow point p to a box; returns nothing when the symbol has no leader.
function leader(o, p, box, end = "arrow") {
  if (!p) return;
  const [x0, y0, x1, y1] = box, ym = (y0 + y1) / 2, left = p[0] <= (x0 + x1) / 2, a = [left ? x0 : x1, ym];
  if (p[0] > x0 && p[0] < x1) a.splice(0, 2, Math.min(Math.max(p[0], x0), x1), p[1] > ym ? y1 : y0);
  if (dist(p, a) < 1e-9) return;
  o.lines.push([p, a]);
  if (end === "arrow") o.arrows.push({ p, dir: norm(sub(p, a)) });
}

// Rows of a tolerance frame with its upper left corner at the origin of P(x, y); returns its width and height.
function frame(o, list, P, rot, h) {
  const H = 2 * h, pad = h * 0.5, tw = (s) => textWidth(s, h);
  const rows = list.map((r) => [r.c, r.v, ...(r.d || [])].filter((s) => s !== "" && s != null)), n = rows.length;
  // equal characteristic and value columns keep stacked frames aligned
  const wid = rows.map((r) => r.map((s) => Math.max(H, tw(s) + 2 * pad)));
  for (const c of [0, 1]) { const m = Math.max(...wid.map((r) => r[c] || 0)); wid.forEach((r) => (r[c] = m)); }
  rows.forEach((r, i) => {
    const y1 = -i * H, y0 = y1 - H;
    let cx = 0;
    r.forEach((s, j) => {
      const w = wid[i][j];
      o.lines.push([P(cx, y1), P(cx + w, y1), P(cx + w, y0), P(cx, y0), P(cx, y1)]);
      o.texts.push({ p: P(cx + (w - tw(s)) / 2, y0 + h / 2), s, h, rot });
      cx += w;
    });
  });
  return [Math.max(...wid.map((r) => r.reduce((a, b) => a + b, 0))), n * H];
}
const frameSize = (rows, h) => frame(empty(), rows, () => [0, 0], 0, h);
// A datum feature that the frame itself names: its triangle stands on the lower side of the frame
const under = (o, letter, P, H, h) => letter && datum(o, { p: P(h, -H), q: P(h, -H - 2.6 * h), letter }, h);

function fcf(o, e, h) {
  const [x, y] = e.q, P = (a, b) => [x + a, y + b], [W, H] = frame(o, e.rows, P, 0, h);
  if (e.note) o.texts.push({ p: [x, y + h * 0.5], s: e.note, h, rot: 0 });
  under(o, e.datum, P, H, h);
  o.gt = [[P(0, 0), P(W, 0), P(W, -H), P(0, -H)]];
  if (e.p) { leader(o, e.p, [x, y - 2 * h, x + W, y]); if (e.around) o.arcs.push({ c: o.lines[o.lines.length - 1][1], r: h * 0.5, a0: 0, a1: TAU }); }
}
// "4×" that the size already says is not written a second time
const counted = (e, note) => /^\d+×$/.test(note || "") && `${e.pre || ""}${e.text || ""}`.startsWith(note);
// Tolerance frames that belong to a size or a note (e.gt) stand under its text, on its one leader
function hang(o, e, h) {
  const { p, rot = 0, s } = o.foot, u = [Math.cos(rot), Math.sin(rot)], v = perp(u); let y = -0.35 * h;
  o.gt = e.gt.map((g) => {
    const W = frameSize(g.rows, h)[0], x = s ? (s > 0 ? 0 : -W) : -W / 2, note = !counted(e, g.note) && g.note; if (note) y -= 1.5 * h;
    const top = y, P = (a, b) => add(p, add(mul(u, x + a), mul(v, top + b))), H = frame(o, g.rows, P, rot, h)[1];
    if (note) o.texts.push({ p: P(0, 0.35 * h), s: note, h, rot });
    if (g.around) o.arcs.push({ c: P(s < 0 ? W : 0, 0), r: h * 0.5, a0: 0, a1: TAU });
    under(o, g.datum, P, H, h); y = top - H - (g.datum ? 5 * h : 0.35 * h);
    return [P(0, 0), P(W, 0), P(W, -H), P(0, -H)];
  });
}

function datum(o, e, h) {
  const d = dist(e.p, e.q) > 1e-9 ? norm(sub(e.q, e.p)) : [0, 1], n = perp(d), b = h * 0.75, tip = add(e.p, mul(d, h * 1.3)), S = Math.max(2 * h, textWidth(e.letter, h) + h);
  o.fills.push([add(e.p, mul(n, b)), sub(e.p, mul(n, b)), tip]);
  // the frame sits beyond q on the axis of the triangle
  const reach = Math.max(dot(sub(e.q, e.p), d), h * 2), a = add(e.p, mul(d, reach)), k = Math.abs(d[0]) > Math.abs(d[1]) ? S / 2 / Math.abs(d[0]) : h / Math.abs(d[1]), c = add(a, mul(d, k));
  o.lines.push([tip, a], [[c[0] - S / 2, c[1] - h], [c[0] + S / 2, c[1] - h], [c[0] + S / 2, c[1] + h], [c[0] - S / 2, c[1] + h], [c[0] - S / 2, c[1] - h]]);
  o.texts.push({ p: [c[0] - textWidth(e.letter, h) / 2, c[1] - h / 2], s: e.letter, h, rot: 0 });
}

// Surface texture symbol standing at q (or directly on the surface at p when there is no leader), turned by rot.
function surface(o, e, h) {
  const rot = e.q ? 0 : e.rot || 0, org = e.q || e.p, u = [Math.cos(rot), Math.sin(rot)], v = perp(u), P = (x, y) => add(org, add(mul(u, x), mul(v, y)));
  const H1 = 1.4 * h, k = 1 / Math.tan(Math.PI / 3), below = e.a2 ? 2 : 1, H2 = Math.max(3 * h, H1 + h * 0.4 + below * 1.5 * h), texts = [e.a, e.a2].filter(Boolean);
  const W = Math.max(textWidth(e.a || "", h), textWidth(e.a2 || "", h), textWidth(e.c || "", h)) + h * 0.8;
  o.lines.push([P(-H1 * k, H1), P(0, 0), P(H2 * k, H2)]);
  if (texts.length || e.c) o.lines.push([P(H2 * k, H2), P(H2 * k + W, H2)]);
  if (e.base === "mrr") o.lines.push([P(-H1 * k, H1), P(H1 * k, H1)]);
  if (e.base === "nmr") o.arcs.push({ c: P(0, H1 * 0.62), r: H1 * 0.31, a0: 0, a1: TAU });
  if (e.around) o.arcs.push({ c: P(H2 * k, H2), r: h * 0.45, a0: 0, a1: TAU });
  const put = (s, x, y) => s && o.texts.push({ p: P(x, y), s, h, rot });
  texts.forEach((s, i) => put(s, H2 * k + h * 0.4, H2 - 1.4 * h - i * 1.5 * h));
  put(e.c, H2 * k + h * 0.4, H2 + h * 0.4);
  put(e.lay, H1 * k + h * 0.3, h * 0.15);
  put(e.allow, -H1 * k - h * 0.4 - textWidth(e.allow || "", h), H1 * 0.4);
  if (e.q && e.p) { const a = org, s = e.p[0] <= org[0] ? -1 : 1, b = add(a, [s * h * 1.6, 0]); o.lines.push([add(a, [-s * h * 1.6, 0]), b], [b, e.p]); o.arrows.push({ p: e.p, dir: norm(sub(e.p, b)) }); }
}

// Elementary weld symbol on the line y = 0, drawn towards +y (s = 1) or -y (s = -1), centred on x = 0; returns half its width.
function weldShape(o, type, P, h, s) {
  const H = 1.6 * h, L = (...p) => o.lines.push(p.map(([x, y]) => P(x, s * y))), arc = (x, y, r, a, b) => { const n = 16; L(...Array.from({ length: n + 1 }, (_, i) => polar([x, y], r, a + ((b - a) * i) / n))); };
  switch (type) {
    case "fillet": L([-H / 2, 0], [-H / 2, H], [H / 2, 0], [-H / 2, 0]); return H / 2;
    case "square": L([-H * 0.18, 0], [-H * 0.18, H]); L([H * 0.18, 0], [H * 0.18, H]); return H * 0.3;
    case "V": L([-H / 2, H], [0, 0], [H / 2, H]); return H / 2;
    case "bevel": L([-H / 4, H], [-H / 4, 0], [H / 2, H]); return H / 2;
    case "Y": L([-H / 2, H], [0, H * 0.45], [H / 2, H]); L([0, 0], [0, H * 0.45]); return H / 2;
    case "U": L([0, 0], [0, H * 0.4]); arc(0, H * 0.9, H * 0.5, Math.PI, TAU); return H / 2;
    case "J": L([-H / 4, 0], [-H / 4, H]); arc(-H / 4, H, H * 0.6, 1.5 * Math.PI, TAU); return H / 2;
    case "plug": L([-H / 2, 0], [-H / 2, H * 0.6], [H / 2, H * 0.6], [H / 2, 0]); return H / 2;
    case "spot": arc(0, 0, H * 0.4, 0, TAU); return H * 0.45;
    case "seam": arc(0, 0, H * 0.4, 0, TAU); L([-H * 0.6, H * 0.12], [H * 0.6, H * 0.12]); L([-H * 0.6, -H * 0.12], [H * 0.6, -H * 0.12]); return H * 0.6;
    default: arc(-H * 0.3, 0, H * 0.3, 0, Math.PI); arc(H * 0.3, 0, H * 0.3, 0, Math.PI); return H * 0.6;
  }
}

function weld(o, e, h) {
  const s = e.p[0] <= e.q[0] ? 1 : -1, z = (t) => (t ? textWidth(t, h) : 0), wide = h * 3, tw1 = z(e.size), tw2 = z(e.len);
  const total = tw1 + wide + tw2 + h * 3, x0 = s > 0 ? e.q[0] : e.q[0] - total, y = e.q[1], cx = x0 + h + tw1 + wide / 2;
  o.lines.push([[x0, y], [x0 + total, y]], [e.p, e.q]);
  o.arrows.push({ p: e.p, dir: norm(sub(e.p, e.q)) });
  // System A: single-sided welds get a dashed identification line; a symbol on it means the other side of the joint.
  const both = e.side === "both", onDash = e.side === "other", gap = h * 0.45, yd = y - gap;
  if (!both && !["spot", "seam"].includes(e.weld)) for (let x = x0; x < x0 + total; x += h * 1.1) o.lines.push([[x, yd], [Math.min(x + h * 0.75, x0 + total), yd]]);
  const at = (yy) => (a, b) => [cx + a, yy + b];
  weldShape(o, e.weld, at(onDash ? yd : y), h, onDash ? -1 : 1);
  if (both) weldShape(o, e.weld, at(y), h, -1);
  for (const [sgn, on] of [[1, !onDash], [-1, both || onDash]]) if (on) {
    const ty = sgn > 0 ? y + h * 0.35 : (onDash ? yd : y) - h * 1.35;
    if (e.size) o.texts.push({ p: [cx - wide / 2 - tw1 + h * 0.4, ty], s: e.size, h, rot: 0 });
    if (e.len) o.texts.push({ p: [cx + wide / 2, ty], s: e.len, h, rot: 0 });
  }
  if (e.around) o.arcs.push({ c: e.q, r: h * 0.55, a0: 0, a1: TAU });
  if (e.site) { const t = add(e.q, [0, h * 2.6]); o.lines.push([e.q, t]); o.fills.push([t, add(t, [s * h * 1.3, -h * 0.55]), add(t, [0, -h * 1.1])]); }
  if (e.process) {
    const x = s > 0 ? x0 + total : x0;
    o.lines.push([[x + s * h, y + h], [x, y], [x + s * h, y - h]]);
    o.texts.push({ p: [s > 0 ? x + h * 1.2 : x - h * 1.2 - z(e.process), y - h / 2], s: e.process, h, rot: 0 });
  }
}

function balloon(o, e, h) {
  const H = h * 1.4, r = Math.max(H * 1.1, textWidth(e.text, H) / 2 + H * 0.4), d = norm(sub(e.p, e.q));
  o.arcs.push({ c: e.q, r, a0: 0, a1: TAU });
  o.texts.push({ p: [e.q[0] - textWidth(e.text, H) / 2, e.q[1] - H / 2], s: e.text, h: H, rot: 0 });
  if (dist(e.p, e.q) > r) {
    o.lines.push([e.p, add(e.q, mul(d, r))]);
    if (e.end === "arrow") o.arrows.push({ p: e.p, dir: d });
    else o.fills.push(Array.from({ length: 16 }, (_, i) => polar(e.p, h * 0.25, (i * TAU) / 16)));
  }
}

function edge(o, e, h) {
  const s = e.p[0] <= e.q[0] ? 1 : -1, w = Math.max(textWidth(e.text || "", h) + h, h * 2.2), c = e.q;
  o.lines.push([e.p, c], [add(c, [0, h * 2]), c, add(c, [s * w, 0])]);
  o.arrows.push({ p: e.p, dir: norm(sub(e.p, c)) });
  if (e.text) o.texts.push({ p: [s > 0 ? c[0] + h * 0.4 : c[0] - w + h * 0.4, c[1] + h * 0.45], s: e.text, h, rot: 0 });
  if (e.around) o.arcs.push({ c, r: h * 0.45, a0: 0, a1: TAU });
}

// Cutting plane from p to q: long-dashed dotted line, wide ends, viewing arrows on the given side and the section letter.
// pts: a line with corners (half, stepped, aligned sections); its corners are wide too, and a leg that runs towards the viewer has no arrow.
function cut(o, e, h) {
  const P = e.pts || [e.p, e.q], H = h * 1.4, w = h * 2.4, last = P.length - 1, leg = (i) => norm(sub(P[i + 1], P[i])), side = e.flip ? -1 : 1, look = mul(perp(leg(0)), side);
  o.center.push(P);
  for (let i = 1; i < last; i++) for (const [d, L] of [[mul(leg(i - 1), -1), dist(P[i - 1], P[i])], [leg(i), dist(P[i], P[i + 1])]]) o.wide.push([P[i], add(P[i], mul(d, Math.min(w * 0.6, L / 2)))]);
  for (const [a, d, v] of [[P[0], leg(0), leg(0)], [P[last], mul(leg(last - 1), -1), leg(last - 1)]]) {
    const n = mul(perp(v), side), t = add(a, mul(d, w * 0.35));
    o.wide.push([a, add(a, mul(d, w))]);
    if (e.half && a === P[last] && last > 1) { const c = add(a, mul(look, -h * 1.6)); o.texts.push({ p: [c[0] - textWidth(e.letter, H) / 2, c[1] - H / 2], s: e.letter, h: H, rot: 0 }); continue; }
    o.lines.push([sub(t, mul(n, h * 4)), t]); o.arrows.push({ p: t, dir: n });
    const c = add(sub(t, mul(n, h * 2.2)), mul(d, -h * 1.4));
    o.texts.push({ p: [c[0] - textWidth(e.letter, H) / 2, c[1] - H / 2], s: e.letter, h: H, rot: 0 });
  }
}

// Name of a section or detail view with its scale when that differs from the sheet; p is the view origin, q the label place.
function view(o, e, h) {
  if (!e.label) return;
  const H = h * 1.4, k = e.vs && (e.of || e.vs !== 1) ? e.vs / gctx.anno : 0, s = `${e.label}${k ? ` (${k >= 1 ? `${+k.toFixed(3)}:1` : `1:${+(1 / k).toFixed(3)}`})` : ""}`;
  o.texts.push({ p: [e.q[0] - textWidth(s, H) / 2, e.q[1]], s, h: H, rot: 0 });
}
// Circle around the area shown enlarged elsewhere, with its letter.
function detail(o, e, h) {
  const H = h * 1.4, d = Math.SQRT1_2 * e.r;
  o.arcs.push({ c: e.p, r: e.r, a0: 0, a1: TAU });
  o.texts.push({ p: [e.p[0] + d + h * 0.5, e.p[1] + d + h * 0.5], s: e.letter, h: H, rot: 0 });
}

// General tolerances as a table that hangs from its upper left corner p; equal groups that follow each other share one cell
function gentol(o, e, h) {
  const R = e.rows || [], V = R.map((r) => valueOf(r.v)), tw = (s) => textWidth(s || "", h), pad = 1.2 * h, tall = 3.2 * h, high = V.map((v) => (v.rough ? 4.2 * h : tall));
  const wide = (v) => (v.frame ? frameSize(v.frame, h)[0] : v.rough ? tw(v.rough) + 3.2 * h : tw(v.text)), most = (L) => Math.max(0, ...L);
  const gw = most(R.filter((r) => r.g && r.n).map((r) => tw(r.g) + 2 * pad)), nw = Math.max(most(R.map((r) => tw(r.n || (gw ? "" : r.g)) + 2 * pad)), most(R.filter((r) => !r.n).map((r) => tw(r.g) + 2 * pad - gw)), (e.head ? tw(e.head[0]) + 2 * pad : 0) - gw), vw = Math.max(most(V.map((v) => wide(v) + 2 * pad)), e.head ? tw(e.head[1]) + 2 * pad : 0);
  const n = Math.max(1, Math.min(e.cols || 1, R.length)), C = Math.max(gw + nw + vw, (e.title ? tw(e.title) + 2 * pad : 0) / n), vx = C - vw, [X, y] = e.p; let x = X, t = 0;
  const line = (a, b, c, d) => o.lines.push([[x + a, y + b], [x + c, y + d]]), put = (s, cx, cy) => s && o.texts.push({ p: [x + cx - tw(s) / 2, y + cy - h / 2], s, h, rot: 0 });
  if (e.title) { line(0, 0, n * C, 0); line(0, 0, 0, -tall); line(n * C, 0, n * C, -tall); put(e.title, (n * C) / 2, -tall / 2); t = -tall; }
  // side by side in n parts of about the same height
  const head = t, all = high.reduce((a, b) => a + b, 0), parts = Array.from({ length: n }, () => []); let sum = 0; R.forEach((_, i) => { parts[Math.min(n - 1, Math.floor((sum + high[i] / 2) / (all / n)))].push(i); sum += high[i]; });
  for (const L of parts) {
    if (!L.length) continue; const last = L[L.length - 1] + 1; t = head; line(0, t, C, t);
    if (e.head) { put(e.head[0], vx / 2, t - tall / 2); put(e.head[1], vx + vw / 2, t - tall / 2); line(vx, t, vx, t - tall); t -= tall; line(0, t, C, t); }
    for (let i = L[0]; i < last;) {
      let j = i + 1; if (R[i].g && R[i].n) while (j < last && R[j].g === R[i].g && R[j].n) j++;
      const split = R[i].g && R[i].n, top = t;
      for (let k = i; k < j; k++) {
        const m = t - high[k] / 2, v = V[k], c = vx + vw / 2; put(split ? R[k].n : R[k].n || R[k].g, split ? gw + (vx - gw) / 2 : vx / 2, m);
        if (v.frame) { const [w, q] = frameSize(v.frame, h); frame(o, v.frame, (a, b) => [x + c - w / 2 + a, y + m + q / 2 + b], 0, h); } else if (v.rough) surface(o, { p: [x + c - (tw(v.rough) + 1.4 * h) / 2, y + m - 1.5 * h], base: "mrr", a: v.rough }, h); else put(v.text, c, m);
        t -= high[k]; line(k < j - 1 ? gw : 0, t, C, t);
      }
      if (split) { put(R[i].g, gw / 2, (top + t) / 2); line(gw, top, gw, t); } line(vx, top, vx, t); i = j;
    }
    line(0, head, 0, t); line(C, head, C, t); x += C;
  }
}

const raw = (o, e) => Object.assign(o, e.geo); // lines and texts worked out elsewhere
const KIND = { raw, gentol, view, detail, fcf, datum, surface, weld, balloon, edge, cut };
const cache = new WeakMap();
export function annoGeom(ent) {
  const e = eff(ent), key = `${gctx.dec}${gctx.prec}|${gctx.anno}`, hit = cache.get(e);
  if (hit?.key === key) return hit;
  const o = Object.assign(empty(), e.type === "dim" ? dimGeom(e) : e.type === "leader" ? leaderGeom(e) : {});
  o.T = e.th || 2.5; o.key = key;
  if (e.type === "sym") KIND[e.kind]?.(o, e, o.T);
  if (e.gt?.length && o.foot) hang(o, e, o.T);
  cache.set(e, o);
  return o;
}
export const ARROW = 0.9; // arrowhead length in text heights
export function arrowPoly({ p, dir }, T) {
  const s = T * ARROW, b = sub(p, mul(dir, s)), n = mul(perp(dir), s * 0.17);
  return [p, add(b, n), sub(b, n)];
}
export const isAnno = (e) => e.type === "dim" || e.type === "leader" || e.type === "sym";

// ---------- dialog forms: field = [key, label, type, options/default] ----------
const MODS = [["", "yok"], ["Ⓜ", "Ⓜ en çok malzeme"], ["Ⓛ", "Ⓛ en az malzeme"], ["Ⓟ", "Ⓟ uzatılmış bölge"], ["Ⓕ", "Ⓕ serbest durum"]];
const row = (i) => [[`c${i}`, `${i}. karakteristik`, "select", [["", "yok"], ...GEO.map(([s, l]) => [s, `${s}  ${l}`])]], [`v${i}`, "Tolerans (mm)", "text"], [`z${i}`, "Bölge", "select", [["", "genişlik"], ["Ø", "Ø silindir"], ["SØ", "SØ küre"]]], [`m${i}`, "Belirteç", "select", MODS], [`d${i}`, "Referanslar (örn. A B C)", "text"]];
export const FORMS = {
  fcf: { title: "Geometrik tolerans (ISO 1101)", cols: 5, init: { c1: "⌖", v1: "0,1" }, fields: [...row(1), ...row(2), ...row(3), ["note", "Üst not (örn. 4×)", "text"], ["datum", "Çerçevenin altına referans harfi", "text"], ["around", "Tüm çevre", "check"]] },
  datum: { title: "Referans (ISO 5459)", cols: 1, init: { letter: "A" }, fields: [["letter", "Referans harfi", "text"]] },
  surface: { title: "Yüzey dokusu (ISO 21920-1)", cols: 2, init: { base: "mrr", a: "Ra 3,2" }, fields: [["base", "İşlem", "select", [["any", "Herhangi bir yöntem"], ["mrr", "Talaş kaldırılmalı"], ["nmr", "Talaş kaldırılmamalı"]]], ["a", "Parametre (örn. Ra 3,2)", "text"], ["a2", "İkinci parametre", "text"], ["c", "İmalat yöntemi", "text"], ["lay", "İz yönü", "select", [["", "yok"], ["=", "= paralel"], ["⊥", "⊥ dik"], ["X", "X çapraz"], ["M", "M çok yönlü"], ["C", "C dairesel"], ["R", "R radyal"]]], ["allow", "İşleme payı (mm)", "text"], ["around", "Tüm çevre", "check"]] },
  weld: { title: "Kaynak (ISO 2553, sistem A)", cols: 2, init: { weld: "fillet", side: "arrow", size: "a4" }, fields: [["weld", "Dikiş türü", "select", WELDS], ["side", "Taraf", "select", [["arrow", "Ok tarafı"], ["other", "Diğer taraf"], ["both", "İki taraf"]]], ["size", "Ölçü (örn. a4, z6, s8)", "text"], ["len", "Boy (örn. 3×50(100))", "text"], ["process", "Kuyruk (örn. 135)", "text"], ["around", "Çepeçevre", "check"], ["site", "Şantiyede", "check"]] },
  edge: { title: "Kenar durumu (ISO 13715)", cols: 1, init: { text: "-0,3" }, fields: [["text", "Değer (- pah/kırma, + çapak)", "text"], ["around", "Tüm çevre", "check"]] },
  balloon: { title: "Parça numarası (ISO 6433)", cols: 2, init: { text: "1", qty: "1" }, fields: [["text", "Poz no", "text"], ["qty", "Adet", "text"], ["name", "Tanım", "text"], ["ref", "Parça / standart no", "text"], ["material", "Malzeme", "text"], ["end", "Kılavuz ucu", "select", [["", "Nokta (yüzeyde)"], ["arrow", "Ok (kenarda)"]]]] },
  cut: { title: "Kesit çizgisi (ISO 128-3)", cols: 1, init: { letter: "A" }, fields: [["letter", "Kesit harfi", "text"]] },
};

// The form behind the rows of a frame that was not made in the dialog
export const formOf = (e) => Object.assign({ note: e.note, datum: e.datum, around: e.around }, ...(e.rows || []).slice(0, 3).map((r, i) => { const m = /^(SØ|Ø)?\s*([\d.,]+)\s*([ⓂⓁⓅⒻ])?/.exec(r.v) || []; return { [`c${i + 1}`]: r.c, [`v${i + 1}`]: m[2] || r.v, [`z${i + 1}`]: m[1] || "", [`m${i + 1}`]: m[3] || "", [`d${i + 1}`]: (r.d || []).map((x) => x.replace(/ /g, "")).join(" ") }; }));

// Turns a filled form into symbol fields, or returns { error } explaining what the standard still needs.
export function fromForm(kind, form) {
  if (kind !== "fcf") {
    const need = { datum: "letter", cut: "letter", balloon: "text" }[kind];
    return need && !String(form[need] || "").trim() ? { error: "Harf veya numara boş olamaz." } : { ...form };
  }
  const rows = [];
  for (const i of [1, 2, 3]) {
    const c = form[`c${i}`];
    if (!c) continue;
    const v = String(form[`v${i}`] || "").trim(), d = String(form[`d${i}`] || "").trim().split(/[\s,|]+/).filter(Boolean), name = GEO.find((g) => g[0] === c)[1];
    if (!/^\d+([.,]\d+)?$/.test(v) || !(+v.replace(",", ".") >= 0)) return { error: `${name}: tolerans değeri bir sayı olmalı.` };
    if (d.length > 3) return { error: `${name}: en çok üç referans yazılabilir.` };
    if (NEEDS_NO_DATUM.has(c) && d.length) return { error: `${name} bir biçim toleransıdır, referans almaz.` };
    if (NEEDS_DATUM.has(c) && !d.length) return { error: `${name} için en az bir referans gerekir.` };
    const z = form[`z${i}`] || "", m = form[`m${i}`] || "";
    rows.push({ c, v: `${z}${v.replace(".", gctx.dec)}${m && ` ${m}`}`, d: d.map((x) => x.replace(/^([A-Z](?:-[A-Z])?)([ⓂⓁ])$/, "$1 $2")) });
  }
  return rows.length ? { rows, note: form.note, ...(form.datum?.trim() ? { datum: form.datum.trim().toUpperCase() } : { datum: undefined }), around: form.around, form } : { error: "En az bir karakteristik seçin." };
}
