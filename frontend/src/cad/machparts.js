// Parts of the projects in "Projelerim": each one is a builder of ordinary features together with what its technical drawing
// must say (sizes, limits and fits, geometrical tolerances, surface texture). machasm.js puts them together, autodraw.js draws them.
//   part = { key, name, mat: material of the model, text: material in the title block, std?: bought part, no drawing,
//            build(m): features, spec: { views, dims, datums, tols, rough, cuts, thin, notes, table } }
// Places in a spec are millimetres of the model as seen in the named view, from the origin of the part. Turned parts lie along X.
import { fit } from "./iso286";
import { arc, at2, axis, circle, corners, flatOf, keySeat, line, MODELS, outline, slotEnts } from "./machmodel";
import { BEARINGS, keyFor } from "./machtables";
import { ready } from "./profiles";
import { threadData } from "./threads";

const PI = Math.PI, rad = (a) => (a * PI) / 180;
// The place of a part from its origin and the directions its own axes point in; under: a place given inside another one
export const place = (o, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]) => [0, 1, 2].flatMap((i) => [X[i], Y[i], Z[i], o[i]]);
export const under = (M, m) => [0, 1, 2].flatMap((i) => [0, 1, 2, 3].map((j) => M[4 * i] * m[j] + M[4 * i + 1] * m[4 + j] + M[4 * i + 2] * m[8 + j] + (j === 3 ? M[4 * i + 3] : 0)));
// Views by the direction they are seen from. front shows (x, z), top (x, y), left (-y, z), right (y, z)
export const FRONT = { id: "front", n: [0, -1, 0], x: [1, 0, 0] }, TOP = { id: "top", n: [0, 0, 1], x: [1, 0, 0], at: "below" }, LEFT = { id: "left", n: [-1, 0, 0], x: [0, -1, 0], at: "right" };
const cutAt = (p) => ({ cut: p, hidden: false });
export const SECTION = { ...FRONT, ...cutAt([0, 0, 0]) }, ISO = { id: "iso", n: [-1, -1, 1], x: [1, -1, 0], hidden: false, at: "iso" };
const PREF = [0.002, 0.003, 0.004, 0.005, 0.006, 0.008, 0.01, 0.012, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];
const txt = (v) => String(+v.toFixed(3)).replace(".", ",");
// A geometrical tolerance as a share of the standard tolerance grade IT of a diameter, from the preferred values
export const geoTol = (d, grade, share = 1) => { const t = -(fit(Math.min(500, Math.max(1, d)), `h${grade}`)?.[1] ?? -0.1) * share; return txt(PREF.reduce((a, b) => (Math.abs(Math.log(b / t)) < Math.abs(Math.log(a / t)) ? b : a))); };
const row = (c, v, ...d) => ({ c, v, d });
const STEEL = "S355 çelik", C45 = "C45 çelik";
export const GENERAL = ["Toleransı yazılmayan ölçüler: ISO 2768-mK", "Belirtilmeyen yüzeyler: Ra 6,3", "Keskin kenarlar 0,5×45° kırılacak"];

// ---------- keyways ----------
const WIDTHS = 0.2; // depth tolerance of keyways above a width of 6 mm (DIN 6885)
const deep = (k) => ({ t: "dev", up: k.b > 6 ? WIDTHS : 0.1, lo: 0 }), shallow = (k) => ({ t: "dev", up: 0, lo: k.b > 6 ? -WIDTHS : -0.1 });
// The section through a shaft keyway: width, depth, symmetry
const keySection = (letter, x, d, k, ref) => ({
  view: { id: `k${letter}`, n: [-1, 0, 0], x: [0, -1, 0], cut: [x, 0, 0], slice: 1, hidden: false, at: "free", label: `${letter}-${letter}` },
  cut: { v: "front", letter, p: [x, -d / 2 - 6], q: [x, d / 2 + 6], flip: 1 },
  dims: [{ v: `k${letter}`, k: "h", a: [-k.b / 2, d / 2 - k.t1], b: [k.b / 2, d / 2 - k.t1], side: 1, tol: "P9", name: `w${letter}` }, { v: `k${letter}`, k: "v", a: [0, -d / 2], b: [k.b / 2, d / 2 - k.t1], side: 1, tol: shallow(k) }],
  tols: [{ v: `k${letter}`, on: `w${letter}`, p: [k.b / 2, d / 2 - k.t1 / 2], rows: [row("⌯", geoTol(k.b, 8), ref)] }],
  rough: [{ v: `k${letter}`, p: [-k.b / 2, d / 2 - k.t1 / 2], a: "Ra 3,2" }],
});
// The bore of a hub with its keyway seen from the end
const holeEnts = (c, D, k) => { const R = D / 2; if (!k) return [circle("h0", c, R)]; const h = k.b / 2, w = Math.asin(h / R), top = R + k.t2, e = R * Math.cos(w); return [arc("h0", c, R, PI / 2 + w, 2.5 * PI - w), line("h1", [c[0] + h, c[1] + e], [c[0] + h, c[1] + top]), line("h2", [c[0] + h, c[1] + top], [c[0] - h, c[1] + top]), line("h3", [c[0] - h, c[1] + top], [c[0] - h, c[1] + e])]; };

// ---------- lengths and diameters of a stepped part ----------
const starts = (S) => { let x = 0; return S.map((s) => { const a = x; x += s.L; return a; }); };
function stepDims(S, X, { v = "front", side = -1, skipTotal = false } = {}) {
  const L = X[S.length - 1] + S.at(-1).L, big = S.reduce((m, s, i) => (s.L > S[m].L && !s.exact ? i : m), S.findIndex((s) => !s.exact)), at = (x, i) => [x, (side * S[Math.max(0, Math.min(S.length - 1, i))].d) / 2], out = [];
  // the longest step stays open, so that the chain of lengths is not closed
  if (S.length > 1) S.forEach((s, i) => { if (i !== big || s.tolL) out.push({ v, k: "h", a: at(X[i], i), b: at(X[i] + s.L, i), side, tol: s.tolL }); });
  return skipTotal ? out : [...out, { v, k: "h", a: at(0, 0), b: at(L, S.length - 1), side }];
}
function diaDims(S, X, v = "front") {
  const top = S.reduce((m, s, i) => (s.d > S[m].d ? i : m), 0), out = [], seen = new Set();
  S.forEach((s, i) => {
    const key = `${s.d}${s.fit || ""}${s.dia || ""}`; if (seen.has(key) || s.noDia) return; seen.add(key);
    const left = i <= top && S.slice(0, i).every((q) => q.d <= s.d), right = !left && S.slice(i + 1).every((q) => q.d <= s.d), x = left ? X[i] : X[i] + s.L, r = s.d / 2;
    out.push({ v, k: "v", a: [left || right ? x : X[i] + s.L / 2, -r], b: [left || right ? x : X[i] + s.L / 2, r], side: left ? -1 : right ? 1 : 0, pre: s.dia ? "" : "Ø", text: s.dia, tol: s.fit, name: `d${i}` });
  });
  return out;
}

// ---------- a shaft ----------
// seg: [{ L, d, r, fit, key, seat: "bearing" | "hub", thread }]; built like the shaft of the calculation
export function shaftSpec(seg, bearings) {
  const S = seg.map((s) => ({ ...s, L: +s.L, d: +s.d, r: +s.r || 0 })), X = starts(S), [A, B] = bearings, two = A !== B && B != null, ref = two ? "A-B" : "A", spec = { views: [{ ...FRONT, hidden: false }], dims: [...diaDims(S, X), ...stepDims(S, X)], datums: [], tols: [], rough: [], cuts: [], thin: [], notes: [...GENERAL, "Mil uçları 1×45° pahlı"], centre: 1 };
  const mid = (i) => X[i] + S[i].L / 2;
  spec.datums.push({ v: "front", p: [X[A] + S[A].L * 0.2, -S[A].d / 2], dir: [0, -1], letter: "A" }); if (two) spec.datums.push({ v: "front", p: [X[B] + S[B].L * 0.2, -S[B].d / 2], dir: [0, -1], letter: "B" });
  let n = 0;
  S.forEach((s, i) => {
    const seat = i === A || i === B, r = s.d / 2, big = Math.max(S[i - 1]?.d || 0, S[i + 1]?.d || 0) > s.d;
    if (seat) {
      spec.tols.push({ v: "front", p: [mid(i), r], dir: [0, 1], rows: [row("⌭", geoTol(s.d, 5, 0.5)), ...(two ? [row("↗", geoTol(s.d, 5), ref)] : [])] });
      const j = (S[i + 1]?.d || 0) > s.d ? i + 1 : (S[i - 1]?.d || 0) > s.d ? i - 1 : -1; // the shoulder the bearing leans on
      if (two && j >= 0) spec.tols.push({ v: "front", p: [j > i ? X[j] : X[i], (r + S[j].d / 2) / 2], dir: [j > i ? -1 : 1, 0], rows: [row("↗", geoTol(S[j].d, 5), ref)] });
    } else if (s.fit || s.key) spec.tols.push({ v: "front", p: [mid(i), r], dir: [0, 1], rows: [row("↗", geoTol(s.d, 6), ref)] });
    if (seat || s.fit) spec.rough.push({ v: "front", p: [X[i] + s.L * 0.25, r], span: [X[i], X[i] + s.L], a: seat ? "Ra 0,8" : "Ra 1,6" });
    if (s.r > 0 && big) spec.radii = [...(spec.radii || []), s.r];
    if (s.key) {
      const k = keySeat(s); if (!k) return;
      const letter = "CDEFGH"[n], c = X[i] + flatOf(S, i)[2], q = keySection(letter, c, s.d, k, ref); n += 1;
      spec.views.push(q.view); spec.cuts.push(q.cut); spec.dims.push(...q.dims); spec.tols.push(...q.tols); spec.rough.push(...q.rough);
      if (!spec.views.some((w) => w.id === "top")) spec.views.push({ ...TOP, hidden: false });
      spec.dims.push({ v: "top", k: "h", a: [c - k.L / 2, k.b / 2], b: [c + k.L / 2, k.b / 2], side: 1, tol: { t: "dev", up: k.L > 28 ? 0.3 : 0.2, lo: 0 } }, { v: "top", k: "h", a: [X[i], -r], b: [c - k.L / 2, 0], side: -1 });
    }
    if (s.thread) spec.thin.push(...threadLines(X[i], s));
  });
  if (spec.radii) spec.notes.push(`Kademe geçiş yarıçapları: ${[...new Set(spec.radii)].map((q) => `R${txt(q)}`).join(", ")}`);
  return spec;
}
const threadLines = (x, s) => [1, -1].map((q) => ({ v: "front", p: [x, (q * s.d3) / 2], q: [x + s.L, (q * s.d3) / 2] }));
// rings: [{ x: where the groove begins, r: row of the ring (machhard.js), from: what it is measured from }]; taps: { left, right: [size, depth] };
// slots: [{ x, w, f: depth from the round side, dir: 1 on top, -1 below }] for lock plates; twin: steps with a second key opposite the first
export function shaftPart({ key, name, seg, bearings, mat = C45, text = "C45", spec, rings = [], taps = {}, slots = [], twin = [] }) {
  const S = seg.map((s) => ({ r: 0, fit: "", key: 0, ...s })), X = starts(S), L = X.at(-1) + S.at(-1).L, own = { ...shaftSpec(seg, bearings), ...spec }, v = "front";
  const more = { dims: [], words: [], thin: [] };
  rings.forEach((g, i) => {
    const r = g.r.d2 / 2, a = g.from ?? X[X.findLastIndex((x) => x <= g.x + 1e-6)];
    if (Math.abs(g.x - a) > 1e-6) more.dims.push({ v, k: "h", a: [a, r], b: [g.x, r], side: 1, tol: "±0,1" });
    if (rings.findIndex((q) => q.r.d === g.r.d) === i) { more.dims.push({ v, k: "h", a: [g.x, r], b: [g.x + g.r.m, r], side: 1, tol: "H13" }); more.words.push({ v, p: [g.x + g.r.m / 2, -r], text: `DIN 471 segman kanalı Ø${txt(g.r.d2)} h12` }); }
  });
  Object.entries(taps).forEach(([side, [M, deep]]) => more.words.push({ v, p: [side === "left" ? 0 : L, 0], text: `M${M}-6H, derinlik ${deep}, merkez deliği DIN 332-2 D${M}` }));
  slots.forEach((q) => { const i = X.findLastIndex((x) => x <= q.x + 1e-6), r = S[i].d / 2; more.dims.push({ v, k: "h", a: [q.x, q.dir * r], b: [q.x + q.w, q.dir * r], side: q.dir, tol: "H11" }); more.words.push({ v, p: [q.x + q.w / 2, q.dir * (r - q.f)], text: `Pim kilidi yuvası, derinlik ${txt(q.f)}` }); });
  if (twin.length) own.notes = [...own.notes, "Kama yuvaları karşılıklı iki tanedir (180°)"];
  return { key, name, mat, text, spec: { ...own, dims: [...own.dims, ...more.dims], words: [...(own.words || []), ...more.words] }, build: (m, ref) => {
    m.L.push(...MODELS.shaft({ seg: S }, null, [0, 0, 0], ref).L); const target = ref("body");
    twin.forEach((i) => { const k = keySeat(S[i]); if (k) m.add(`twin${i}`, "extrude", "Karşı kama yuvası", { sketch: m.sketch(`twinsk${i}`, "Karşı kama yuvası taslağı", { std: "XY", d: -(S[i].d / 2 - k.t1) }, slotEnts(k, X[i] + flatOf(S, i)[2], 0)), op: "cut", h: k.t1 + 1, target }); });
    rings.forEach((g, i) => m.add(`ring${i}`, "revolve", "Segman kanalı", { sketch: m.sketch(`ringsk${i}`, "Segman kanalı kesiti", { std: "XY", d: 0 }, [...outline(corners([[g.x, g.r.d2 / 2], [g.x + g.r.m, g.r.d2 / 2], [g.x + g.r.m, g.r.d / 2 + 1], [g.x, g.r.d / 2 + 1]])), axis(0, g.x - 5, g.x + 5)]), angle: 360, op: "cut", target }));
    slots.forEach((q, i) => { const r = S[X.findLastIndex((x) => x <= q.x + 1e-6)].d / 2, z = q.dir * (r - q.f); m.add(`slot${i}`, "extrude", "Pim kilidi yuvası", { sketch: m.sketch(`slotsk${i}`, "Pim kilidi yuvası taslağı", { std: "XY", d: z }, outline(corners([[q.x, -r - 1], [q.x + q.w, -r - 1], [q.x + q.w, r + 1], [q.x, r + 1]]))), op: "cut", h: q.f + 1, target, ...(q.dir > 0 ? { flip: 1 } : {}) }); });
    Object.entries(taps).forEach(([side, [M, deep]]) => tapHole(m, `tap${side}`, { std: "YZ", d: side === "left" ? 0 : L }, [[0, 0]], M, target, { depth: deep, flip: side === "left" }));
  } };
}
// A threaded hole: points in the plane of a sketch, going against its normal (with flip along it). depth 0: right through
export function tapHole(m, role, plane, pts, M, target, { depth = 0, flip = false } = {}) { const th = threadData(`M${M}`); return m.add(role, "hole", `M${M} diş`, { sketch: m.sketch(`${role}sk`, `M${M} diş yerleri`, plane, pts.map((p, i) => circle(`c${i}`, p, th.drill / 2))), kind: "tap", d: th.drill, depth: depth ? depth + 1.5 * th.P : 0, tdepth: depth, th, target, ...(flip ? { flip: 1 } : {}) }); }

// ---------- a turned part with a bore: hub, pulley, sheave, drum, bush ----------
// taps: [{ n, pcd, M, depth, side: 1 from the right end, -1 from the left, half }]; blind: the bore ends inside
// S: outer steps [{ L, d, fit, tolL, prof(x): corners instead of a plain cylinder }]; bore: [{ L, d, fit }] from the left end;
// void: corners [x, r] of a closed hollow; holes: { n, pcd, d, fit } through the disc; key: keyway in the bore
export const around = (t, c = [0, 0]) => Array.from({ length: t.n }, (_, i) => at2(t.pcd / 2, PI / 2 + ((i + (t.half ? 0.5 : 0)) * 2 * PI) / t.n, c));
export function discPart({ key, name, S, bore = [], hollow, holes, keyed, mat = STEEL, text = "S355", dims = [], notes = [], tols = [], rough = [], faces = true, thin = [], turn, views, table, blind, taps = [], words = [], extra }) {
  const X = starts(S), L = X.at(-1) + S.at(-1).L, B = bore, XB = starts(B), main = B.reduce((m, b, i) => (b.fit && (!B[m].fit || b.L > B[m].L) ? i : m), 0), D = B[main]?.d, k = keyed ? keyFor(D) : null, top = Math.max(...S.map((s) => s.d)), ti = S.findIndex((s) => s.d === top);
  const build = (m) => {
    const P = []; let n = 0; const put = (p, a) => P.push({ id: n++, p, ...(a ? { arc: a } : {}) });
    S.forEach((s, i) => { if (s.prof) s.prof(X[i]).forEach((q) => put(q.p || q, q.arc)); else { put([X[i], s.d / 2]); put([X[i] + s.L, s.d / 2]); } });
    [...B].reverse().forEach((b, j) => { const i = B.length - 1 - j; put([Math.min(L, XB[i] + b.L), b.d / 2]); put([XB[i], b.d / 2]); });
    if (!B.length) { put([L, 0]); put([0, 0]); } else if (blind) { const cut = P.findIndex((q, i) => i && q.p[0] === XB.at(-1) + B.at(-1).L && P[i + 1]?.p[0] === XB.at(-1) && q.p[1] === P[i + 1].p[1]); P.splice(cut, 0, { id: "z0", p: [L, 0] }, { id: "z1", p: [XB.at(-1) + B.at(-1).L, 0] }); }
    const ents = [...outline(P), ...(hollow || []).flatMap((H, i) => outline(corners(H), `v${i}_`)), axis(0, -5, L + 5)], body = m.add("body", "revolve", name, { sketch: m.sketch("sk", `${name} kesiti`, { std: "XY", d: 0 }, ents), angle: 360, op: "new" });
    if (k) m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("keysk", "Kama kanalı taslağı", { std: "YZ", d: 0 }, holeEnts([0, 0], D, k)), op: "cut", h: L, flip: 1, target: body });
    if (holes) m.add("holes", "extrude", "Cıvata delikleri", { sketch: m.sketch("holesk", "Delik taslağı", { std: "YZ", d: 0 }, Array.from({ length: holes.n }, (_, i) => circle(`c${i}`, at2(holes.pcd / 2, PI / 2 + ((i + (holes.half ? 0.5 : 0)) * 2 * PI) / holes.n), holes.d / 2))), op: "cut", h: L, flip: 1, target: body });
    taps.forEach((t, i) => tapHole(m, `taps${i}`, { std: "YZ", d: t.side > 0 ? L : 0 }, around(t), t.M, body, { depth: t.depth || 0, flip: !(t.side > 0) }));
    extra?.(m, body);
  };
  const spec = { words: [...words, ...taps.map((t) => { const [y, z] = around(t)[0]; return { v: "left", p: [-y, z], text: `${t.n}×M${t.M}-6H${t.depth ? `, derinlik ${t.depth}` : ""}` }; })], views: views || [SECTION, ...(k || holes || taps.length ? [{ ...LEFT, hidden: false }] : [])], dims: [...diaDims(S, X).map((q) => ({ ...q, side: q.side || 1 })), ...stepDims(S, X), ...dims], datums: [], tols: [...tols], rough: [...rough], cuts: [], thin, notes: [...GENERAL, ...notes], table, turn };
  taps.forEach((t) => { spec.dims.push({ v: "left", k: "dia", c: [0, 0], r: t.pcd / 2, ang: 215, tol: "[]" }); spec.pitch = [...(spec.pitch || []), { v: "left", c: [0, 0], r: t.pcd / 2 }]; });
  B.forEach((b, i) => { if (!b.noDia && B.findIndex((q) => q.d === b.d) === i) spec.dims.push({ v: "front", k: "v", a: [XB[i] + (i === main ? 0 : b.L / 2), -b.d / 2], b: [XB[i] + (i === main ? 0 : b.L / 2), b.d / 2], side: i === main || !i ? -1 : 0, pre: "Ø", tol: b.fit, name: i === main ? "bore" : `b${i}` }); if (((B.length > 1 && i !== main) || (blind && i === B.length - 1)) && !b.open) spec.dims.push({ v: "front", k: "h", a: [XB[i], b.d / 2], b: [XB[i] + b.L, b.d / 2], side: 1 }); });
  if (B[main]?.fit) {
    const bx = XB[main] + B[main].L;
    spec.datums.push({ v: "front", on: "bore", letter: "A" });
    spec.rough.push({ v: "front", p: [Math.min(bx, L) - Math.min(B[main].L, L) * 0.3, -D / 2], a: "Ra 1,6", inside: 1 });
    if (faces && top > D * 1.2) spec.tols.push({ v: "front", p: [X[ti], (top / 2) * 0.92], dir: [-1, 0], rows: [row("↗", geoTol(top, 7), "A")] });
    spec.tols.push({ v: "front", p: [X[ti] + S[ti].L * 0.6, top / 2], dir: [0, 1], rows: [row("↗", geoTol(top, 8), "A")] });
    if (k) { spec.dims.push({ v: "left", k: "h", a: [-k.b / 2, D / 2 + k.t2], b: [k.b / 2, D / 2 + k.t2], side: 1, tol: "JS9" }, { v: "left", k: "v", a: [0, -D / 2], b: [k.b / 2, D / 2 + k.t2], side: 1, tol: deep(k) }); spec.tols.push({ v: "left", p: [k.b / 2, D / 2 + k.t2 / 2], rows: [row("⌯", geoTol(k.b, 8), "A")] }); }
    if (holes) spec.tols.push({ v: "left", p: at2(holes.d / 2, PI / 4, at2(holes.pcd / 2, PI / 2 + (((holes.half ? 0.5 : 0) + holes.n - 1) * 2 * PI) / holes.n).map((q, i) => (i ? q : -q))), rows: [row("⌖", `Ø${geoTol(holes.pcd, holes.fit ? 7 : 10)}`, "A")] });
  }
  if (holes) { spec.pitch = [...(spec.pitch || []), { v: "left", c: [0, 0], r: holes.pcd / 2 }]; const c = at2(holes.pcd / 2, PI / 2 + ((holes.half ? 0.5 : 0) * 2 * PI) / holes.n).map((q, i) => (i ? q : -q)); spec.dims.push({ v: "left", k: "dia", c, r: holes.d / 2, ang: 140, pre: `${holes.n}×`, tol: holes.fit }, { v: "left", k: "dia", c: [0, 0], r: holes.pcd / 2, ang: 215, tol: "[]" }); }
  return { key, name, mat, text, build, spec };
}

// ---------- a plate ----------
// P: corners [x, y] or [x, y, r]; holes: [{ x, y, d, fit, n: how many alike, main }]; lies in XY, t thick upwards
// loc, pos: how exact the places of fitted holes are, as size and as true position; cutX: where the side view is cut
export const rounded = (P) => { // corners with a radius become arcs
  const n = P.length, E = []; P.forEach((p, i) => { const r = p[2] || 0, a = P[(i + n - 1) % n], b = P[(i + 1) % n]; if (!r) return E.push({ id: `${i}`, p: [p[0], p[1]] });
    const u = unit(a, p), w = unit(b, p), h = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1]))) / 2, t = r / Math.tan(h), from = [p[0] + u[0] * t, p[1] + u[1] * t], to = [p[0] + w[0] * t, p[1] + w[1] * t], m = [u[0] + w[0], u[1] + w[1]], s = r / Math.sin(h) / Math.hypot(...m), c = [p[0] + m[0] * s, p[1] + m[1] * s], A = Math.atan2(from[1] - c[1], from[0] - c[0]), Z = Math.atan2(to[1] - c[1], to[0] - c[0]), ccw = u[0] * w[1] - u[1] * w[0] < 0;
    E.push({ id: `${i}r`, p: from, arc: ccw ? [c, r, A, Z] : [c, r, Z, A] }, { id: `${i}`, p: to }); }); return E; };
const unit = (a, p) => { const l = Math.hypot(a[0] - p[0], a[1] - p[1]); return [(a[0] - p[0]) / l, (a[1] - p[1]) / l]; };
export function platePart({ key, name, P, t, holes = [], mat = STEEL, text = "S355", notes = [], dims = [], tols = [], tolT, extra, loc = "±0,05", pos = "0,05", cutX, top = 0.4, taps = [], boss, words = [], welds = [] }) {
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), main = holes.find((h) => h.main), v = "front", base = main ? [main.x, main.y] : null, spec = { views: [{ ...TOP, id: "front", at: undefined, hidden: false }, { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", ...(main || cutX != null ? cutAt([cutX ?? main.x, 0, 0]) : { hidden: true }) }], dims: [{ v, k: "h", a: [x0, y0], b: [x1, y0], side: -1 }, { v, k: "v", a: [x0, y0], b: [x0, y1], side: -1 }, { v: "side", k: "h", a: [0, y0], b: [t, y0], side: -1, tol: tolT }, ...dims], datums: [], tols: [...tols], rough: [], cuts: [], thin: [], notes: [...GENERAL, ...notes] };
  // threads: single ones { x, y, M, depth, low: from below } or on a circle { x, y, M, n, pcd, half }; boss: { x, y, d, h }: a round one through the plate, h long, in its middle
  const tapPts = (q) => (q.n ? around(q, [q.x, q.y]) : [[q.x, q.y]]), kinds = new Map(); spec.words = [...words]; spec.welds = [...welds];
  taps.forEach((q) => { const id = `${q.M}|${q.depth || 0}|${q.pcd || 0}|${q.low ? 1 : 0}`; kinds.set(id, [...(kinds.get(id) || []), q]); });
  for (const L of kinds.values()) { const q = L[0], n = L.reduce((c, e) => c + (e.n || 1), 0), p = tapPts(q)[0]; spec.words.push({ v, p, text: `${n > 1 ? `${n}×` : ""}M${q.M}-6H${q.depth ? `, derinlik ${q.depth}` : ""}${q.low ? " (arka yüz)" : ""}` }); if (q.pcd) { spec.dims.push({ v, k: "dia", c: [q.x, q.y], r: q.pcd / 2, ang: 215, tol: "[]" }); L.forEach((e) => { (spec.pitch ||= []).push({ v, c: [e.x, e.y], r: e.pcd / 2 }); }); } }
  if (boss) { spec.dims.push({ v: "side", k: "h", a: [(t - boss.h) / 2, boss.y + boss.d / 2], b: [(t + boss.h) / 2, boss.y + boss.d / 2], side: 1, tol: "±0,1" }, { v, k: "dia", c: [boss.x, boss.y], r: boss.d / 2, ang: 65 }); spec.welds.push({ v: "side", p: [t, boss.y - boss.d / 2], size: `a${boss.a || 6}`, around: 1 }); }
  const seenX = new Set(), seenY = new Set(), sizes = new Map(), rs = [...new Set(P.map((p) => p[2]).filter(Boolean))];
  if (rs.length) spec.notes.push(`Köşe yarıçapları: ${rs.map((r) => `R${txt(r)}`).join(", ")}`);
  for (const h of [...holes, ...taps.filter((q) => !q.n || !holes.some((e) => e.x === q.x && e.y === q.y))]) { // each place is measured once, from the main hole or from the edges
    if (h !== main) { const fx = base ? base[0] : x0, fy = base ? base[1] : y0; if (Math.abs(h.x - fx) > 1e-6 && !seenX.has(h.x.toFixed(3))) { seenX.add(h.x.toFixed(3)); spec.dims.push({ v, k: "h", a: [fx, base ? fy : y0], b: [h.x, h.y], side: -1, tol: h.fit ? loc : undefined }); } if (Math.abs(h.y - fy) > 1e-6 && !seenY.has(h.y.toFixed(3))) { seenY.add(h.y.toFixed(3)); spec.dims.push({ v, k: "v", a: [base ? fx : x0, fy], b: [h.x, h.y], side: 1, tol: h.fit ? loc : undefined }); } }
    if (h.M) continue;
    const s = `${h.d}${h.fit || ""}`; sizes.set(s, [...(sizes.get(s) || []), h]);
  }
  if (main) spec.dims.push({ v, k: "h", a: [x0, y0], b: [main.x, main.y], side: -1 }, { v, k: "v", a: [x0, y0], b: [main.x, main.y], side: 1, tol: "±0,1" });
  let j = 0; for (const L of sizes.values()) { const h = L[0], ang = [130, 50, 230, 310][j++ % 4]; spec.dims.push({ v, k: "dia", c: [h.x, h.y], r: h.d / 2, ang, pre: L.length > 1 ? `${L.length}×` : "", tol: h.fit, text: h.text }); if (!h.main) spec.tols.push({ v, p: at2(h.d / 2, rad(ang + 180), [L.at(-1).x, L.at(-1).y]), rows: [row("⌖", `Ø${h.fit ? pos : "0,3"}`, ...(main ? ["A", "B"] : ["A"]))] }); }
  spec.datums.push({ v: "side", p: [0, y0 + (y1 - y0) * 0.2], dir: [-1, 0], letter: "A" });
  spec.tols.push({ v: "side", p: [t, y0 + (y1 - y0) * top], dir: [1, 0], rows: [row("∥", geoTol(Math.max(x1 - x0, y1 - y0), 9), "A")] });
  if (main) { spec.dims.push({ v: "side", k: "v", a: [boss ? (t + boss.h) / 2 : t, main.y - main.d / 2], b: [boss ? (t + boss.h) / 2 : t, main.y + main.d / 2], side: 1, pre: "Ø", tol: main.fit, name: "main" }); spec.datums.push({ v: "side", on: "main", letter: "B" }); spec.tols.push({ v: "side", p: [t * 0.6, main.y + main.d / 2], rows: [row("⊥", `Ø${geoTol(main.d, 7)}`, "A")] }); spec.rough.push({ v: "side", p: [t * 0.4, main.y - main.d / 2], a: "Ra 1,6", inside: 1 }); }
  spec.rough.push({ v: "side", p: [0, y0 + (y1 - y0) * 0.45], dir: [-1, 0], a: "Ra 3,2" });
  return { key, name, mat, text, spec, build: (m) => { const body = m.add("body", "extrude", name, { sketch: m.sketch("sk", `${name} taslağı`, { std: "XY", d: 0 }, outline(rounded(P))), op: "new", h: t });
    if (boss) m.add("boss", "extrude", "Yatak göbeği", { sketch: m.sketch("bosssk", "Göbek taslağı", { std: "XY", d: (t - boss.h) / 2 }, [circle("c", [boss.x, boss.y], boss.d / 2)]), op: "add", h: boss.h, target: body });
    const lo = boss ? Math.min(0, (t - boss.h) / 2) : 0, hi = t - lo;
    holes.forEach((h, i) => { if (h.sink) return m.add(`h${i}`, "hole", "Havşa başlı cıvata deliği", { sketch: m.sketch(`hsk${i}`, "Delik taslağı", { std: "XY", d: t }, [circle("c", [h.x, h.y], h.d / 2)]), kind: "csink", d: h.d, cd: h.sink, ca: 90, depth: 0, target: body }); m.add(`h${i}`, "extrude", "Delik", { sketch: m.sketch(`hsk${i}`, "Delik taslağı", { std: "XY", d: lo }, [circle("c", [h.x, h.y], h.d / 2)]), op: "cut", h: hi - lo, flip: 1, target: body }); });
    [...kinds.values()].forEach((L, i) => { const q = L[0], z = q.n && boss ? (q.low ? lo : hi) : q.low ? 0 : t; tapHole(m, `taps${i}`, { std: "XY", d: z }, L.flatMap(tapPts), q.M, body, { depth: q.depth || 0, flip: !!q.low }); });
    extra?.(m, body);
  } };
}
export const box4 = (x0, y0, x1, y1, r) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => (r ? [...p, r] : p));

// ---------- a rolled beam along X ----------
export function beamPart({ key, name, s, L, holes = [], notes = [] }) {
  return {
    key, name: name || `Kiriş ${s.k} ${s.s}`, mat: STEEL, text: `S355, ${s.k} ${s.s} EN 10365`,
    build: (m) => m.add("body", "extrude", `${s.k} ${s.s}`, { sketch: m.sketch("sk", `${s.k} ${s.s} kesiti`, { std: "YZ", d: 0 }, ready(s.k, s.s).map((c) => (c.t === "arc" ? arc(c.id, c.c, c.r, c.a0, c.a1) : c.t === "circle" ? circle(c.id, c.c, c.r) : line(c.id, c.p1, c.p2)))), op: "new", h: L }),
    spec: { views: [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }], dims: [{ v: "front", k: "h", a: [0, -s.h / 2], b: [L, -s.h / 2], side: -1, tol: "±2" }, { v: "left", k: "v", a: [s.b / 2, -s.h / 2], b: [s.b / 2, s.h / 2], side: 1 }, { v: "left", k: "h", a: [-s.b / 2, -s.h / 2], b: [s.b / 2, -s.h / 2], side: -1 }, { v: "left", k: "h", a: [-s.tw / 2, 0], b: [s.tw / 2, 0], side: 1 }, { v: "left", k: "v", a: [-s.b / 2, s.h / 2 - s.tf], b: [-s.b / 2, s.h / 2], side: -1 }], datums: [{ v: "front", p: [L * 0.2, -s.h / 2], dir: [0, -1], letter: "A" }], tols: [{ v: "front", p: [L * 0.45, s.h / 2], dir: [0, 1], rows: [row("⏤", txt(PREF.findLast((q) => q <= L / 1000) || 0.5)), row("∥", "0,5", "A")] }, { v: "front", p: [L, s.h * 0.2], dir: [1, 0], rows: [row("⊥", "0,5", "A")] }], rough: [], cuts: [], thin: [], notes: ["Hadde profili toleransları: EN 10034", "Kaynaklı yapı: ISO 13920-BF", ...notes], holes },
  };
}

// ---------- bought and simple parts ----------
export const bearingRow = (d) => BEARINGS.filter((b) => b.d === d).sort((a, b) => a.C - b.C)[1] || BEARINGS.find((b) => b.d === d);
export const boreUnder = (d) => [...new Set(BEARINGS.map((b) => b.d))].sort((a, b) => b - a).find((q) => q <= d) || 10;
export const bearingPart = (key, b) => ({ key, name: `Rulman ${b.name}`, mat: "Çelik", text: "Rulman çeliği", std: `DIN 625-1 ${b.name}`, build: (m, ref) => m.L.push(...MODELS.bearing(null, { out: b }, [0, 0, 0], ref).L) });
export const cylPart = (key, name, d, L, o = {}) => ({ key, name, mat: STEEL, text: "S355", ...o, build: (m) => { m.add("body", "extrude", name, { sketch: m.sketch("sk", `${name} taslağı`, { std: "YZ", d: 0 }, [circle("c", [0, 0], d / 2), ...(o.di ? [circle("i", [0, 0], o.di / 2)] : [])]), op: "new", h: L }); } });
// Hexagon bolt along X with its head at x < 0 and, when asked, a nut behind the clamped length
const HEX = { 8: [13, 5.3, 6.8], 10: [16, 6.4, 8.4], 12: [18, 7.5, 10.8], 16: [24, 10, 14.8], 20: [30, 12.5, 18], 24: [36, 15, 21.5], 30: [46, 18.7, 25.6], 36: [55, 22.5, 31], 42: [65, 26, 34], 48: [75, 30, 38] };
export const boltPart = (key, d, l, { nut, cls = "8.8", head = true } = {}) => ({
  key, name: `Cıvata M${d}×${l}${nut ? " ve somun" : ""}`, mat: "Çelik", text: `Çelik ${cls}`, std: `ISO 4014${nut ? " / ISO 4032" : ""}`,
  build: (m) => {
    const [s, k, h] = HEX[d] || [1.5 * d, 0.65 * d, 0.8 * d], hex = Array.from({ length: 6 }, (_, i) => at2(s / Math.sqrt(3), (i * PI) / 3)), b = m.add("body", "extrude", `Cıvata M${d}`, { sketch: m.sketch("sk", "Gövde taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], d / 2)]), op: "new", h: l });
    if (head) m.add("head", "extrude", "Cıvata başı", { sketch: m.sketch("hsk", "Baş taslağı", { std: "YZ", d: 0 }, outline(corners(hex))), op: "add", h: k, flip: 1, target: b });
    if (nut) m.add("nut", "extrude", `Somun M${d}`, { sketch: m.sketch("nsk", "Somun taslağı", { std: "YZ", d: nut }, [...outline(corners(hex)), circle("c", [0, 0], d / 2 + 0.02)]), op: "new", h });
  },
});
// Straight pieces of rope between two places, as one part
export const ropePart = (key, d, L, text) => ({ key, name: `Halat Ø${d}`, mat: "Çelik", text, std: "EN 12385-4", build: (m, ref) => L.forEach((P, i) => { m.add(`p${i}`, "path3d", "Halat ekseni", { pts: P, kind: "poly" }); m.add(`r${i}`, "sweep", `Halat Ø${d}`, { round: 1, d, wall: 0, op: "new", path: ref(`p${i}`), frenet: 0 }); }) });
// ---------- rims ----------
// Corners of a rope groove rim: rope d on the pitch diameter D, rim w wide from x
export const ropeRim = (d, D, w) => (x) => { const r = 0.53 * d, rc = D / 2, Ro = rc + d, c = x + w / 2, a = rad(22.5), px = r * Math.cos(a), py = rc - r * Math.sin(a), top = px + (Ro - py) * Math.tan(a); return [[x, Ro], [c - top, Ro], { p: [c - px, py], arc: [[c, rc], r, PI + a, 2 * PI - a] }, [c + px, py], [c + top, Ro], [x + w, Ro]]; };
// V grooves (ISO 4183): z grooves, e apart, f from the edge; w wide at the datum diameter dd, ha above and hd below it
export const veeRim = ({ dd, z, e, f, w, ha, hd, al }) => (x) => { const t = Math.tan(rad(al / 2)), Ro = dd / 2 + ha, Rb = dd / 2 - hd, P = [[x, Ro]]; for (let i = 0; i < z; i++) { const c = x + f + i * e, a = w / 2 + ha * t, b = w / 2 - hd * t; P.push([c - a, Ro], [c - b, Rb], [c + b, Rb], [c + a, Ro]); } P.push([x + (z - 1) * e + 2 * f, Ro]); return P; };
