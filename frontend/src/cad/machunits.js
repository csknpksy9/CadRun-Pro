// The units a hoist is built from: sheaves on their pin, hook block, drum with shaft, bearings, covers, rope clamps and geared motor,
// dead ends of the rope. Each function puts its parts into the project q under the frame M: shafts and pins lie along X.
// Sizes come from machblock.js, standard parts from machhard.js.
import { axis, circle, corners, flatOf, keySeat, MODELS, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { motorSize } from "./machdrive";
import { leverArm } from "./machblock";
import { keyFor } from "./machtables";
import { ropeGroove } from "./machteeth";
import { hookBeam, hookNeed, hookPart, hookReach, nutPart, thrustPart } from "./machhook";
import { boltLen, boreRing, clear, endOf, endWasher, into, lidOf, lidPart, lockPart, ringIn, ringOn, rollerBearing, SCREWS, shaftRing, sheaveBearing, socketPart, spacer, through, tube } from "./machhard";
import { back, onto, put, shift } from "./machset";
import { bearingPart, box4, discPart, place, platePart, ropeRim, shaftPart, tapHole, TOP, under } from "./machparts";

const PI = Math.PI;
export const num = (v, n = 2) => String(+v.toFixed(n)).replace(".", ","), seat = (d, L, o) => ({ L, d, r: 0, fit: "", key: 0, ...o });
const revolved = (m, role, name, P, target, L) => m.add(role, "revolve", name, { sketch: m.sketch(`${role}sk`, `${name} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), axis(0, -5, L + 5)]), angle: 360, op: "cut", target });

// Widths and heights of a plate that is not a rectangle, corner by corner
export function shapeDims(P) {
  const x0 = Math.min(...P.map((p) => p[0])), y0 = Math.min(...P.map((p) => p[1])), y1 = Math.max(...P.map((p) => p[1])), mid = (x0 + Math.max(...P.map((p) => p[0]))) / 2, rows = new Map(), out = [], v = "front";
  P.forEach(([x, y]) => { const k = y.toFixed(2); rows.set(k, [...(rows.get(k) || []), x]); });
  for (const [k, X] of rows) { const y = +k, a = Math.min(...X), b = Math.max(...X), even = X.length > 1 && Math.abs(a + b - 2 * mid) < 0.02; if (y > y0 && y < y1) out.push({ v, k: "v", a: [x0, y0], b: [a, y], side: -1 }); if (even) { if (a > x0 + 0.01) out.push({ v, k: "h", a: [a, y], b: [b, y], side: y > (y0 + y1) / 2 ? 1 : -1 }); } else X.forEach((x) => { if (x > x0 + 0.01) out.push({ v, k: "h", a: [x0, y0], b: [x, y], side: y > (y0 + y1) / 2 ? 1 : -1 }); }); }
  return out;
}
// The smallest outline round some points, starting at the lowest one, corners rounded with r
export function hull(L, r = 0) { const P = [...L].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (Q) => { const H = []; for (const p of Q) { while (H.length > 1 && turn(H.at(-2), H.at(-1), p) <= 1e-6) H.pop(); H.push(p); } return H.slice(0, -1); }; return [...half(P), ...half([...P].reverse())].map(([x, y]) => [Math.round(x), Math.round(y), r]); }
const shaped = (o) => platePart({ ...o, dims: [...shapeDims(o.P), ...(o.dims || [])] });
export { shaped };

// ---------- geared motor with a hollow shaft and a torque arm, bought ----------
// The hollow shaft lies on X from 0 to w. dir: the motor points to +Y (1), -Y (-1) or +Z, away from the arm (0). arm: { r, d }: hole of the arm at (0, -r) in the
// frame, on the side where the shaft comes in; keyed: where the shaft has its key, seen in the frame of the motor
export function gearedPart(key, g, bore, name = "Redüktörlü motor", { keyed = [0, 1], arm, dir = 1 } = {}) {
  const { s, w } = motorSize(g, bore), D = g.D, h = 0.45 * s, Y = (y) => (dir ? { std: "XZ", d: -dir * y } : { std: "XY", d: y }), up = dir > 0 ? { flip: 1 } : {}, b0 = 0.4 * s, c = w / 2;
  return { key, name: `${name} ${num(g.P)} kW`, mat: "Dökme demir", text: `IEC ${g.frame}, ${num(g.n, 1)} dev/dk, frenli, tork kollu`, std: `Satın alma, i ≈ ${num(g.i, 0)}`, build: (m) => {
    const b = m.add("body", "extrude", "Redüktör gövdesi", { sketch: m.sketch("sk", "Gövde taslağı", { std: "YZ", d: 0 }, [...outline(corners(dir ? box4(-b0, -h, b0, h) : box4(-h, -b0, h, b0))), circle("c", [0, 0], bore / 2)]), op: "new", h: w });
    const k = keyFor(bore); if (k) m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("ksk", "Kama kanalı taslağı", { std: "YZ", d: 0 }, outline(corners(box4(-k.b / 2, 0, k.b / 2, bore / 2 + k.t2).map(([y, z]) => [y * keyed[1] + z * keyed[0], z * keyed[1] - y * keyed[0]])))), op: "cut", h: w, flip: 1, target: b });
    const cyl = (role, n, y, r, l) => m.add(role, "extrude", n, { sketch: m.sketch(`${role}sk`, `${n} taslağı`, Y(y), [circle("c", [c, 0], r)]), op: "add", h: l, target: b, ...up });
    cyl("cap", "Motor flanşı", b0, D / 2, 0.08 * g.L); cyl("motor", "Motor", b0 + 0.08 * g.L, 0.44 * D, 0.7 * g.L); cyl("fan", "Fan kapağı", b0 + 0.78 * g.L, 0.47 * D, 0.22 * g.L);
    m.add("box", "extrude", "Klemens kutusu", { sketch: m.sketch("bsk", "Klemens kutusu taslağı", Y(b0 + 0.2 * g.L), outline(corners(box4(c - 0.25 * D, 0.3 * D, c + 0.25 * D, 0.62 * D)))), op: "add", h: 0.28 * g.L, target: b, ...up });
    if (arm) { const e = arm.d * 0.5 + 14, t = Math.min(w / 3, 12 + arm.d / 3); m.add("arm", "extrude", "Tork kolu", { sketch: m.sketch("ask", "Tork kolu taslağı", { std: "YZ", d: 0 }, outline(corners([[-e, -arm.r - e], [e, -arm.r - e], [e + 0.1 * s, 1 - (dir ? h : b0)], [-e - 0.1 * s, 1 - (dir ? h : b0)]]))), op: "add", h: t, target: b }); m.add("eye", "extrude", "Tork kolu burcu", { sketch: m.sketch("esk", "Tork kolu deliği", { std: "YZ", d: 0 }, [circle("c", [0, -arm.r], arm.d / 2 + 0.5)]), op: "cut", h: t, flip: 1, target: b }); }
  } };
}
export const keyOf = (key, k) => ({ key, name: `Kama ${k.b}×${k.h}×${k.L}`, mat: "C45 çelik", text: "C45", std: "DIN 6885-1 A", build: (m, ref) => m.L.push(...MODELS.key({ d: 0, form: "A" }, { out: { ...k, t1: 0 } }, [0, 0, 0], ref).L) });
// The key of step i of a shaft that stands at M; low: the second one opposite to it
export function keyOn(q, key, seg, i, Ms, low) {
  const k = keySeat(seg[i]); if (!k) return; let x = 0; for (let j = 0; j < i; j++) x += seg[j].L; const a = x + flatOf(seg, i)[2] - k.L / 2, z = seg[i].d / 2 - k.t1;
  q.add(keyOf(key, k), ...Ms.flatMap((M) => [shift(M, a, 0, z), ...(low ? [under(M, place([a, 0, -z], [1, 0, 0], [0, -1, 0], [0, 0, -1]))] : [])]));
}
// The end of a shaft d at x (its face), a hub ends `beyond` it: washer and screw into the tapped centre
export function shaftEnd(q, pre, d, M, x, beyond) { const e = endOf(d); put(q, endWasher(`${pre}washer`, e), M, place([x + beyond, 0, 0])); put(q, into(`${pre}screw`, e.M, e.t + beyond, e.deep - 2), M, back(x + beyond + e.t)); return [e.M, e.deep]; }
// The cover of a bearing housing with its screws: x: outer face of the housing, s: 1 to the right, -1 to the left
export function lidOn(q, pre, D, wall, e, open, M, x, s, seal) { const L = lidOf(D, wall); if (seal) Object.assign(L, { seal, t: Math.max(L.t, seal.b + 3) }); const t = open ? L.t : L.t + 4, o = s > 0 ? place([x - e, 0, 0]) : back(x + e), pts = Array.from({ length: L.n }, (_, i) => PI / 2 + ((i + (L.n === 4 ? 0.5 : 0)) * 2 * PI) / L.n);
  const id = `${pre}${open ? "o" : "c"}${num(e, 1).replace(",", "")}`; put(q, lidPart(id, seal ? "Keçeli yatak kapağı" : open ? "Delikli yatak kapağı" : "Yatak kapağı", D, e, L, open), M, o);
  put(q, into(`${pre}s${t}`, L.M, t, 1.8 * L.M, {}), M, ...pts.map((a) => { const y = (L.pcd / 2) * Math.cos(a), z = (L.pcd / 2) * Math.sin(a); return s > 0 ? back(x + t, y, z) : place([x - t, y, z]); })); }
export const lidTaps = (D, wall, low) => { const L = lidOf(D, wall); return { n: L.n, pcd: L.pcd, M: L.M, depth: Math.ceil(1.8 * L.M) + 2, half: L.n === 4, low }; };

const grooveIn = (m, body, x, r, D, L) => m.add("ring", "revolve", "Segman kanalı", { sketch: m.sketch("ringsk", "Segman kanalı kesiti", { std: "XY", d: 0 }, [...outline(corners([[x, D / 2 - 1], [x + r.m, D / 2 - 1], [x + r.m, r.d2 / 2], [x, r.d2 / 2]])), axis(0, -5, L + 5)]), angle: 360, op: "cut", target: body });
// What a part with a groove for an inner ring at x says and does
export const innerRing = (x, r, D, L) => ({ extra: (m, body) => grooveIn(m, body, x, r, D, L), dims: [{ v: "front", k: "h", a: [x, -r.d2 / 2], b: [x + r.m, -r.d2 / 2], side: 1, tol: "H13" }], words: [{ v: "front", p: [x + r.m / 2, r.d2 / 2], text: `DIN 472 segman kanalı Ø${num(r.d2)} H12` }] });
// Two ball bearings in a welded tube from x0 on, with spacers between them and a ring at the outer end inside and on the shaft
export function tubeUnit(q, pre, b, M, x0, where, fit = "h9") {
  const Lt = 2 * b.B + 34, house = b.D + 20, rb = shaftRing(b.d), rt = boreRing(b.D), x1 = x0 + 4, gap = Lt - 4 - 2 * b.B - rt.m - 3, end = x1 + 2 * b.B + gap, g = innerRing(end - x0, rt, b.D, Lt);
  put(q, discPart({ key: `${pre}tube`, name: "Yatak kovanı, iki rulmanlı", bore: [{ L: 4, d: b.D - 10 }, { L: Lt - 4, d: b.D, fit: "H7" }], S: [{ L: Lt, d: house, fit }], faces: false, ...g, notes: [`${where} iki yandan çepeçevre köşe kaynak a5; yatak deliği kaynaktan sonra işlenir`] }), M, place([x0, 0, 0]));
  put(q, bearingPart(`${pre}bearing`, b), M, place([x1, 0, 0]), place([x1 + b.B + gap, 0, 0])); put(q, tube(`${pre}tubeo`, "Dış ara bilezik", b.D - 0.3, b.D - 8, gap), M, place([x1 + b.B, 0, 0])); put(q, spacer(`${pre}tubei`, "İç ara bilezik", b.d + 8, b.d + 0.2, gap), M, place([x1 + b.B, 0, 0]));
  put(q, ringIn(`${pre}tring`, rt), M, place([end, 0, 0])); put(q, ringOn(`${pre}bring`, rb), M, place([end, 0, 0])); return { Lt, house, x1, end, rb, rt };
}

// ---------- sheaves ----------
export function sheavePart(key, S) {
  const { d, Dm, w, b, Ro } = S, in1 = Dm / 2 - 1.6 * d, side = (w - b.Ca) / 2, hub = b.D / 2 + 20, tw = Math.min(b.Ca, Math.max(10, roundUp(0.3 * w, 2))), deep = (w - tw) / 2, thin = in1 > hub + 15 && deep > side + 3;
  return discPart({ key, name: "Makara", mat: "Dökme demir", text: "EN-GJS-500-7", bore: [{ L: side, d: 2 * in1, noDia: thin }, { L: b.Ca, d: b.D, fit: "P7" }, { L: side, d: 2 * in1 }], S: [{ L: w, d: 2 * Ro, prof: ropeRim(d, Dm, w) }], turn: 1, faces: false,
    extra: (m, body) => { if (thin) [[-1, deep], [w - deep, w + 1]].forEach(([a, e], i) => revolved(m, `web${i}`, "Hafifletme", [[a, hub], [e, hub], [e, in1], [a, in1]], body, w)); },
    dims: [{ v: "front", k: "v", a: [w / 2, -(Dm - d) / 2 - 0.03 * d], b: [w / 2, (Dm - d) / 2 + 0.03 * d], side: 0, pre: "Ø", tol: "h11" }, ...(thin ? [{ v: "front", k: "h", a: [deep, -(hub + in1) / 2], b: [w - deep, -(hub + in1) / 2], side: 1 }, { v: "front", k: "v", a: [side, -hub], b: [side, hub], side: -1, pre: "Ø" }] : [])],
    table: [["Halat çapı", `Ø${d}`], ["Halat ekseni çapı", `Ø${Dm}`], ["Kanal yarıçapı", `R${num(0.53 * d, 1)}`], ["Kanal açısı", "45°"]], notes: [`Göbek genişliği ${b.Ca} h11, rulman iki yandan DIN 471 ${b.D} segmanla tutulur`] });
}
// Sheaves, their bearings, rings, spacers and the pin with its lock plate; plates of thickness t stand outside the faces
export function sheaveSet(q, S, M, pre = "") {
  const { xs, faces, b, t, lock: k, w } = S, K = (s) => `${pre}${s}`, r = shaftRing(b.D), B2 = b.B / 2;
  put(q, sheavePart(K("sheave"), S), M, ...xs.map((x) => place([x - w / 2, 0, 0]))); put(q, sheaveBearing(K("sbearing"), b), M, ...xs.map((x) => place([x - B2, 0, 0])));
  put(q, ringOn(K("sring"), r, b.D1), M, ...xs.flatMap((x) => [place([x + b.C1 / 2 - r.s, 0, 0]), place([x - b.C1 / 2, 0, 0])]));
  // between the inner rings; the last one leaves half a millimetre
  const at = [faces[0], ...[...xs].sort((p, o) => p - o).flatMap((x) => [x - B2, x + B2]), faces[1]]; for (let i = 0; i < at.length; i += 2) { const L = +(at[i + 1] - at[i] - (i === at.length - 2 ? 0.5 : 0)).toFixed(2); if (L > 0.6) put(q, spacer(K(`sp${String(L).replace(".", "_")}`), "Ara bilezik", b.d + 14, b.d + 0.4, L), M, place([at[i], 0, 0])); }
  pinOn(q, K("pin"), "Makara pimi", b.d, faces, t, k, M, S.t2 ?? t, S.steel === "C45" ? undefined : "42CrMo4");
}
// A pin through two plates, held by one lock plate in its slot; the plate at the right carries the threads (lockTaps)
export function pinOn(q, key, name, d, faces, t, k, M, t2 = t, steel) {
  const x0 = faces[0] - t - 3, x1 = faces[1] + t2, L = x1 + k.b + 7 - x0;
  put(q, shaftPart({ key, name, ...(steel ? { mat: `${steel} (ıslah)`, text: `${steel}, ıslah edilmiş` } : {}), seg: [seat(d, L, { fit: "h6" })], bearings: [0, 0], slots: [{ x: +(x1 - x0).toFixed(3), w: k.b, f: k.f, dir: 1 }] }), M, place([x0, 0, 0]));
  put(q, lockPart("lock" + k.a, k), M, place([x1, 0, k.z])); put(q, into(`lockscrew${k.a}t${t2}`, k.M, k.b, t2), M, ...[-1, 1].map((i) => back(x1 + k.b, (i * k.c) / 2, k.z)));
}
export const lockTaps = (k, x = 0, y = 0) => [-1, 1].map((i) => ({ x: x + (i * k.c) / 2, y: y + k.z, M: k.M }));

// ---------- dead ends ----------
// The equalizing lever (two arms) or the link (one) on a pin; dir: -1 the sockets hang, 1 they stand. Middle of the lever at the origin
export function leverPart(key, lev, sock, link) {
  const { e, t, pin, H } = lev, p = sock.pin, r = Math.max(p, 0.8 * sock.w / 2), P = link ? [[-H / 2, -H / 2, 10], [H / 2, -H / 2, 10], [r, link + r, 8], [-r, link + r, 8]] : ((b, h) => [[-e - r, -r, 8], [-b - h + r, -r], [-b, -h, 8], [b, -h, 8], [b + h - r, -r], [e + r, -r, 8], [e + r, r, 8], [b + h - r, r], [b, h, 8], [-b, h, 8], [-b - h + r, r], [-e - r, r, 8]])(Math.max(0.6 * pin, Math.min(0.7 * pin, e - 0.58 * sock.w - Math.max(0, H / 2 - 0.8 * sock.w) - 2)), Math.max(H / 2, r + 1));
  return shaped({ key, name: link ? "Halat bağlama kulağı" : "Denge kolu", t, P, holes: [{ x: 0, y: 0, d: pin, fit: "H8", main: 1 }, ...(link ? [{ x: 0, y: link, d: p, fit: "H11" }] : [-1, 1].map((i) => ({ x: i * e, y: 0, d: p, fit: "H11" })))], notes: ["Delik kenarları 2×45° pahlı, pim gresle yağlanır"] });
}

// ---------- hook block ----------
export function hookBlock(q, B, M, pre = "") {
  const { d, Ro, faces, inner, t, pin, lock, hook: h, F, bar, sock } = B, K = (s) => `${pre}${s}`, tie = 16, TR = Ro + 42, c15 = Math.cos(PI / 12), s15 = Math.sin(PI / 12), T = [[TR * c15, TR * s15], [-TR * c15, TR * s15], [0, -Ro - 20]];
  const need = roundUp(F / (180 * t), 2), bm = hookBeam(h, F, inner, need), flat = bm.top, tr = bm.D, end = Math.max(need, Math.min(roundUp(0.6 * tr, 2), 2 * flat - 2)), drop = roundUp(Ro + 20 + 15 + 8 + h.nut + h.H + flat, 5), xm = (faces[0] + faces[1]) / 2;
  sheaveSet(q, B, M, pre);
  const W = roundUp(TR * c15 + 24, 1), side = Math.max(lock.z + lock.a / 2 + 10, TR * s15 + 24), W2 = roundUp(Math.max(tr / 2 + 6, end / 2 + 25), 1), low = roundUp(drop + Math.max(end / 2 + 25, 0.6 * tr), 1), top = bar ? roundUp(bar.z + bar.lock.z + bar.lock.a / 2 + 10, 1) : 0, wt = bar ? Math.max(bar.d, bar.lock.L / 2 + 8) : 0;
  const P = [[-W2, -low, 10], [W2, -low, 10], [W, -0.15 * Ro, 25], [W, side, 20], ...(bar ? [[wt, top, 10], [-wt, top, 10]] : []), [-W, side, 20], [-W, -0.15 * Ro, 25]].map((p) => p.map((v) => Math.round(v)));
  const cheek = (key, taps) => shaped({ key, name: taps.length ? "Yan sac, dişli" : "Yan sac", t, P, holes: [{ x: 0, y: 0, d: pin, fit: "H7", main: 1 }, { x: 0, y: -drop, d: end, fit: "H8" }, ...(bar ? [{ x: 0, y: bar.z, d: bar.d, fit: "H7" }] : []), ...T.map(([x, y]) => ({ x: +x.toFixed(2), y: +y.toFixed(2), d: clear(tie) }))], taps, notes: ["İki yan sac birlikte delinir"] });
  put(q, cheek(K("cheek"), []), M, onto([faces[0] - t, 0, 0])); put(q, cheek(K("cheekt"), [...lockTaps(lock), ...(bar ? lockTaps(bar.lock, 0, bar.z) : [])]), M, onto([faces[1], 0, 0]));
  put(q, through(K("tie"), tie, inner + 2 * t), M, ...T.map(([y, z]) => place([faces[0] - t, y, z]))); put(q, tube(K("tietube"), "Halat koruyucu boru", 27, clear(tie), inner), M, ...T.map(([y, z]) => place([faces[0], y, z])));
  // beam: a round bar with a flat for the thrust bearing, its journals turn in the cheeks
  const lj = t + 6, mid = lj + inner / 2 - 0.5, eye = h.d1 / 2 + 0.5;
  put(q, discPart({ key: K("beam"), name: "Kanca traversi", mat: "C45 çelik", text: "C45", bore: [], notes: ["Rulmanın oturduğu üst yüz düz işlenir, Ra 1,6"], S: [{ L: lj, d: end, fit: "f8" }, { L: inner - 1, d: tr }, { L: lj, d: end, fit: "f8" }],
    extra: (m, body) => { m.add("flat", "extrude", "Rulman yüzü", { sketch: m.sketch("flatsk", "Rulman yüzü taslağı", { std: "XY", d: flat }, outline(corners(box4(lj, -tr, lj + inner - 1, tr)))), op: "cut", h: tr, flip: 1, target: body }); m.add("eye", "extrude", "Kanca deliği", { sketch: m.sketch("eyesk", "Kanca deliği taslağı", { std: "XY", d: tr }, [circle("c", [mid, 0], eye)]), op: "cut", h: 2 * tr, target: body }); } }), M, place([faces[0] - t - 5.5, 0, -drop]));
  const beam = q.parts.find((p) => p.key === K("beam"));
  if (!beam.told) { beam.told = 1; beam.spec.views.push({ ...TOP, hidden: false }); beam.spec.dims = beam.spec.dims.filter((e) => !(e.k === "v" && Math.abs(e.b[1] - tr / 2) < 1e-6)); beam.spec.dims.push({ v: "top", k: "v", a: [lj + inner - 3, -tr / 2], b: [lj + inner - 3, tr / 2], side: 1, pre: "Ø" }, { v: "top", k: "dia", c: [mid, 0], r: eye, ang: 50, tol: "H11" }, { v: "top", k: "h", a: [0, 0], b: [mid, 0], side: -1, tol: "±0,2" }, { v: "front", k: "v", a: [lj + (inner - 2) * 0.8, -tr / 2], b: [lj + (inner - 2) * 0.8, flat], side: 0 }); }
  const sz = -drop + flat, neck = Math.max(hookNeed(h), tr / 2 + flat + hookNeed(h) - 5, low - drop + flat + 0.75 * h.a1);
  put(q, hookPart(K("hook"), h, neck), M, place([xm, 0, sz - neck])); put(q, thrustPart(K("thrust"), h), M, place([xm, 0, sz])); put(q, nutPart(K("hnut"), h), M, place([xm, 0, sz + h.H]));
  let ends = [];
  if (bar) { // the dead end stands on a second pin
    const x = B.R.end[0], lev = B.lev || { t: sock.plate, H: roundUp(2.2 * bar.d, 5), e: 0 }, L = { ...lev, pin: bar.d, H: Math.max(lev.H, roundUp(2.2 * bar.d, 5)) }, e = B.lev ? Math.max(lev.e, roundUp(leverArm(L.H, bar.d, sock.w), 1)) : 0; L.e = e;
    put(q, leverPart(K("deadarm"), L, sock, B.lev ? 0 : bar.g), M, onto([x - L.t / 2, 0, bar.z])); pinOn(q, K("deadpin"), "Halat ucu pimi", bar.d, faces, t, bar.lock, shift(M, 0, 0, bar.z));
    [[faces[0], x - L.t / 2 - 0.5], [x + L.t / 2, faces[1]]].forEach(([a, b], i) => { if (b - a > 1) put(q, tube(K(`deadtube${i}`), "Ara boru", bar.d + 14, bar.d + 0.4, +(b - a).toFixed(2)), M, place([a, 0, bar.z])); });
    const up = place([0, 0, 0], [1, 0, 0], [0, -1, 0], [0, 0, -1]); ends = (B.lev ? [-e, e] : [0]).map((y) => { const z = bar.z + (B.lev ? 0 : bar.g); put(q, socketPart("socket", sock), M, under(place([x, y, z]), up)); return [x, y, z + sock.reach]; });
  }
  return { drop, tip: drop - flat + neck + hookReach(h), top: Math.max(side, top), ends, tie: T };
}

// ---------- drum ----------
// at: places along X (drumAt), M: frame on the axis of the drum. stand(b): corners of a bearing plate round the axis; dir: side of the
// motor. The torque arm points towards the foot of the plates, -Z of M
export function drumUnit(q, D, at, M, { stand, dir = -1 } = {}) {
  const { d, Dt, p, zt, a, gap, ea, L, wall, tf, hk, A, B, dc, plain, r, pinT, g, z, dd, W, clampM: cm } = D, { xa, xA, xB } = at, x0 = xa - tf - hk, crest = plain ? Dt : Dt - 0.25 * d, inner = Dt - (plain ? 0 : d) - 2 * wall, Df = D.Df, hubA = roundUp(1.6 * A.d, 5), hubB = roundUp(1.6 * B.d, 5), xs = hk + tf, aw = Math.max(4, Math.round(0.5 * wall));
  const groups = plain ? [] : a === 2 ? [ea, ea + zt * p + gap] : [ea], sides = plain ? [] : a === 2 ? [-1, 1] : [-1], kA = keyFor(A.d);
  // rope clamps: a block over the outermost turn, screwed into the shell
  const high = crest / 2, bite = Math.min((plain ? tf : wall) - 1, cm), room = bite + 0.6, rr = Dt / 2 + d / 2 + 3, ro = d / 2 + cm / 2 + 3, CLAMPS = [1.1, 1.6, 2.1], least = (plain ? d : Dt / 2 + d / 2 - high) + 0.6 * cm, l = boltLen(least + SCREWS[cm][4] + bite), hb = l - SCREWS[cm][4] - bite, cx = ea + p / 2 - d / 2 - cm / 2 - 3, x1 = cx - 0.8 * cm, x2 = ea + p / 2 + 0.5 * d, wb = roundUp(2.4 * cm, 2);
  put(q, discPart({ key: "drum", name: "Tambur", keyed: true, bore: [{ L: B.l, d: B.d, fit: "H7" }, { L: W - A.l - B.l, d: inner }, { L: A.l, d: A.d, fit: "H7" }],
    S: [{ L: hk, d: hubB }, { L: tf, d: Df }, { L, d: crest, exact: 1, tolL: "±0,5" }, { L: tf, d: Df }, { L: hk, d: hubA }],
    extra: (m, body) => {
      if (B.l > xs + 1) revolved(m, "gapb", "Göbek boşluğu", [[xs, hubB / 2], [B.l + 1, hubB / 2], [B.l + 1, inner / 2], [xs, inner / 2]], body, W); if (A.l > xs + 1) revolved(m, "gapa", "Göbek boşluğu", [[W - A.l - 1, hubA / 2], [W - xs, hubA / 2], [W - xs, inner / 2], [W - A.l - 1, inner / 2]], body, W);
      if (kA) m.add("key2", "extrude", "Karşı kama kanalı", { sketch: m.sketch("key2sk", "Karşı kama kanalı taslağı", { std: "YZ", d: W - A.l }, outline(corners(box4(-kA.b / 2, -A.d / 2 - kA.t2, kA.b / 2, 0)))), op: "cut", h: A.l, flip: 1, target: body });
      sides.forEach((s, i) => { const x = s < 0 ? xs + cx : W - xs - cx, id = tapHole(m, `clamp${i}`, { std: "XY", d: high }, [[x, 0]], cm, body); m.add(`clamps${i}`, "circular", "Halat bağlama dişleri", { feats: [id], axis: { axis: "X" }, count: 3 }); });
      if (plain) { m.add("ropehole", "extrude", "Halat geçiş deliği", { sketch: m.sketch("ropeholesk", "Halat geçiş deliği", { std: "YZ", d: hk + tf }, [circle("c", [rr * Math.cos(0.6), rr * Math.sin(0.6)], d / 2 + 2)]), op: "cut", h: tf, target: body }); tapHole(m, "clamp", { std: "YZ", d: hk }, CLAMPS.map((w) => [(rr + ro) * Math.cos(w), (rr + ro) * Math.sin(w)]), cm, body, { flip: true }); }
      groups.forEach((from, i) => ropeGroove(m, i, { d, Dt, p, n: zt, x: xs + from, left: i === 1, body, crest: crest / 2 }));
    },
    dims: [{ v: "front", k: "v", a: [xs + tf / 2 - tf, -hubB / 2], b: [xs + tf / 2 - tf, hubB / 2], side: -1, pre: "Ø" }, ...sides.slice(0, 1).map(() => ({ v: "front", k: "h", a: [xs, crest / 2], b: [xs + cx, crest / 2], side: 1 })), ...(groups.length ? [{ v: "front", k: "h", a: [xs, crest / 2], b: [xs + ea + p / 2, crest / 2], side: 1 }] : [])],
    words: plain ? [{ v: "left", p: [-(rr + ro) * Math.cos(CLAMPS[1]), (rr + ro) * Math.sin(CLAMPS[1])], text: `3×M${cm}-6H, delik dairesi Ø${num(2 * (rr + ro))}` }, { v: "left", p: [-rr * Math.cos(0.6), rr * Math.sin(0.6)], text: `Halat geçişi Ø${d + 4}, delik dairesi Ø${num(2 * rr)}, kenarları R3` }] : sides.slice(0, 1).map(() => ({ v: "front", p: [xs + cx, crest / 2], text: `${3 * sides.length}×M${cm}-6H, 120° aralıkla` })),
    table: plain ? undefined : [["Halat çapı", `Ø${d}`], ["Kanal hatvesi", num(p)], ["Kanal yarıçapı", `R${num(0.53 * d, 1)}`], ["Sarım", a === 2 ? `2 × ${zt} (sağ ve sol helis)` : String(zt)], ["Halat ekseni çapı", `Ø${Dt}`]],
    notes: [`Kaynaklı yapı: ISO 13920-BF, gövde, yan saclar ve göbekler çepeçevre köşe kaynak a${aw}`, "Göbek delikleri ve halat kanalı kaynak ve gerilim giderme tavından sonra işlenir", "Tahrik göbeğinde kama kanalı karşılıklı iki tanedir (180°)", ...(plain ? [] : ["Halat kanalı helistir; resimde halka olarak gösterildi"])] }), M, place([x0, 0, 0]));
  const clampPart = (reach, a0, a1, up0) => platePart({ key: "clamp", name: `Halat bağlama pabucu Ø${d}`, t: +hb.toFixed(2), P: box4(a0, -wb / 2, a1, wb / 2), holes: [{ x: 0, y: 0, d: clear(cm) }], extra: (m, body) => m.add("bed", "extrude", "Halat yatağı", { sketch: m.sketch("bedsk", "Halat yatağı taslağı", { std: "XZ", d: 0 }, [circle("c", [reach, up0], d / 2)]), op: "cut", end: "sym", h: 2 * wb, target: body }), notes: [`Halat yatağı R${num(d / 2)}, halat ekseni alt yüzden ${num(up0)}, delikten ${num(reach)}`] }), clampAt = (F, part) => { q.add(part, F); q.add(into("clampscrew", cm, +hb.toFixed(2), room), under(F, place([0, 0, hb], [0, 0, -1], [0, 1, 0], [1, 0, 0]))); };
  sides.forEach((s) => { const x = s < 0 ? xa + cx : at.xb - cx; for (let i = 0; i < 3; i++) { const w = (i * 2 * PI) / 3, c = Math.cos(w), sn = Math.sin(w); clampAt(under(M, place([x, -sn * high, c * high], [-s, 0, 0], [0, -s * c, -s * sn], [0, -sn, c])), clampPart(ea + p / 2 - cx, x1 - cx, x2 - cx, Dt / 2 - high)); } });
  if (plain) CLAMPS.forEach((w) => { const c = Math.cos(w), sn = Math.sin(w); clampAt(under(M, place([xa - tf, (rr + ro) * c, (rr + ro) * sn], [0, -c, -sn], [0, -sn, c], [-1, 0, 0])), clampPart(ro, -0.8 * cm, ro + d / 2, d / 2 + 0.5)); });
  // shaft from the free end to the motor
  const bA = A.b, bB = B.b, rA = shaftRing(bA.d), rB = shaftRing(bB.d), rh = shaftRing(B.d), fA = xA + A.h / 2, tl = lidOf(bA.D, A.wall).t, xm = fA + Math.max(tl + 14, g.D / 2 - z.w / 2 + 12), s0 = xB - bB.B / 2 - rB.m - 5, lead = +(xA + bA.B / 2 + rA.m + 4 - (x0 + W + (xA - bA.B / 2 - x0 - W))).toFixed(3);
  const mid = B.l + rh.m + 4, seg = [seat(bB.d, xB + bB.B / 2 - s0, { fit: "k6" }), seat(B.d, x0 + mid - (xB + bB.B / 2), { fit: "h6" }), seat(A.d - 1, W - mid - A.l), seat(A.d, A.l, { fit: "k6", key: 1, kl: D.kl }), seat(dc, xA - bA.B / 2 - x0 - W), seat(bA.d, lead, { fit: "m6" }), seat(dd, xm - (xA + bA.B / 2 + rA.m + 4), { fit: "h6" }), seat(dd, z.w - 2, { fit: "h6", key: 1 })].map((s) => ({ ...s, L: +s.L.toFixed(3) })), SM = shift(M, s0), tap = shaftEnd(q, "h", dd, M, xm + z.w - 2, 2);
  q.add(shaftPart({ key: "shaft", name: "Tambur mili", seg, bearings: [0, 5], twin: [3], taps: { right: tap }, rings: [{ x: +(xB - bB.B / 2 - rB.m - s0).toFixed(3), r: rB, from: 0 }, { x: +(x0 + B.l - s0).toFixed(3), r: rh }, { x: +(xA + bA.B / 2 - s0).toFixed(3), r: rA }] }), SM);
  keyOn(q, "key", seg, 3, [SM], 1); keyOn(q, "hkey", seg, 7, [SM]);
  put(q, ringOn("ringb", rB), M, place([xB - bB.B / 2 - rB.s, 0, 0])); put(q, ringOn("ringh", rh), M, place([x0 + B.l, 0, 0])); put(q, ringOn("ringa", rA), M, place([xA + bA.B / 2, 0, 0]));
  put(q, rollerBearing("bearinga", bA), M, place([xA - bA.B / 2, 0, 0])); put(q, rollerBearing("bearingb", bB), M, place([xB - bB.B / 2, 0, 0]));
  const od = Math.max(bA.d, dd + 8), from = xA + bA.B / 2 + rA.m + 4; put(q, spacer("hspacer", "Ara bilezik", od, dd + 0.2, +(xm - from).toFixed(2)), M, place([from, 0, 0]));
  put(q, gearedPart("hmotor", g, dd, "Kaldırma motoru", { arm: { r, d: pinT }, dir }), M, place([xm, 0, 0]));
  // bearing plates with bolted covers on both sides
  const plate = (key, name, X, holes) => platePart({ key, name, t: X.wall, ...stand(X), holes: [{ x: 0, y: 0, d: X.b.D, fit: "H7", main: 1 }, ...holes], boss: { x: 0, y: 0, d: X.od, h: X.h, a: 8 }, taps: [0, 1].map((low) => ({ x: 0, y: 0, ...lidTaps(X.b.D, X.wall, low) })) });
  const withDims = (o) => { o.spec.dims.push(...shapeDims(stand(o.key === "standa" ? A : B).P)); return o; };
  put(q, withDims(plate("standa", "Yatak plakası, tahrik yanı", A, [{ x: 0, y: -r, d: pinT, fit: "H7" }])), M, onto([xA - A.wall / 2, 0, 0])); put(q, withDims(plate("standb", "Yatak plakası, boş uç", B, [])), M, onto([xB - B.wall / 2, 0, 0]));
  lidOn(q, "la", bA.D, A.wall, 6, dc, M, xA - A.h / 2, -1); lidOn(q, "lb", bA.D, A.wall, 6, od, M, fA, 1); lidOn(q, "lc", bB.D, B.wall, 4.5, B.d, M, xB + B.h / 2, 1); lidOn(q, "ld", bB.D, B.wall, 4.5, 0, M, xB - B.h / 2, -1);
  const pl = xm + Math.min(z.w / 3, 12 + pinT / 3) + 10 - (xA - A.wall / 2); put(q, discPart({ key: "torquepin", name: "Tork pimi", mat: "C45 çelik", text: "C45", bore: [], S: [{ L: roundUp(pl, 1), d: pinT, fit: "h6" }], notes: ["Yatak plakasına iki yandan köşe kaynak a6"] }), M, place([xA - A.wall / 2, 0, -r]));
  return { ends: [s0, xm + z.w + endOf(dd).t + SCREWS[endOf(dd).M][1] + 5], xm };
}

// ---------- rope ----------
// Pieces: corners in space, rounded with r where the rope lies on a sheave
export const ropeOf = (key, d, text, L) => ({ key, name: `Halat Ø${d}`, mat: "Çelik", text, std: "EN 12385-4", build: (m, ref) => L.forEach(({ pts, r }, i) => { m.add(`p${i}`, "path3d", "Halat ekseni", { pts, kind: "poly", ...(r ? { r } : {}) }); m.add(`r${i}`, "sweep", `Halat Ø${d}`, { round: 1, d, wall: 0, op: "new", path: ref(`p${i}`), frenet: 0 }); }) });
export const RTEXT = (v) => `${v.K === "0.33" ? "6×36 lif özlü" : "çelik özlü"} ${v.R} N/mm²`;
// The way of a rope round circles { x, y, z, R } that it passes one after the other, all in the same sense (down at their +Y side,
// up at the other), from the first one, where it winds off, to a point { x, y, z }. All sheaves have the radius R
export function ropeRound(C, r) {
  const dirs = C.slice(1).map((b, i) => { const a = C[i], dy = b.y - a.y, dz = b.z - a.z, t = Math.atan2(dz, dy) - Math.asin(((a.R || 0) - (b.R || 0)) / Math.hypot(dy, dz)); return [-Math.sin(t), Math.cos(t)]; }), on = (c, n, k = 1) => [c.x, c.y + c.R * k * n[0], c.z + c.R * k * n[1]], pts = [on(C[0], dirs[0])];
  // sideways the rope only turns behind the rim, so that it lies straight in its groove
  const free = (c, n, s, f = 0.05) => { const p = on(c, n), k = f * r + 10; return [p[0], p[1] + s * k * n[1], p[2] - s * k * n[0]]; };
  pts.push(free(C[0], dirs[0], 1, 0.3));
  for (let i = 1; i < C.length - 1; i++) { const a = dirs[i - 1], b = dirs[i], w = Math.atan2(a[1], a[0]); let s = w - Math.atan2(b[1], b[0]); while (s <= 0) s += 2 * PI; const N = s > 2 ? 2 : 1; pts.push(free(C[i], a, -1)); for (let j = 0; j < N; j++) { const q = w - ((j + 0.5) * s) / N; pts.push(on(C[i], [Math.cos(q), Math.sin(q)], 1 / Math.cos(s / N / 2))); } pts.push(free(C[i], b, 1)); }
  const e = C.at(-1); pts.push([e.x, e.y, e.z]); return { pts: pts.map((p) => p.map((v) => +v.toFixed(4))), r: +(0.996 * r).toFixed(4) };
}
