// Parts that make a hoist a crane: geared motors, driven wheels, the end carriages of a bridge and the slewing gear of a jib.
// The sizes come from machdrive.js; each function puts its parts into the project q (see machasm.js) under the place M.
import { at2, axis, circle, corners, gearOutline, keySeat, flatOf, MODELS, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { keyFor } from "./machtables";
import { beamPart, bearingPart, boltPart, box4, cylPart, discPart, place, platePart, rounded, shaftPart, under } from "./machparts";

const PI = Math.PI, seat = (d, L, o) => ({ L, d, r: 0, fit: "", key: 0, ...o }), num = (v, n = 2) => String(+v.toFixed(n)).replace(".", ",");
const back = (x, y = 0, z = 0) => place([x, y, z], [-1, 0, 0], [0, -1, 0]); // turned half round about Z
const at = (M, x, y = 0, z = 0) => under(M, place([x, y, z]));
export const stub = (d) => Math.max(20, Math.floor((d - 4) / 5) * 5); // the shaft end behind a bearing seat
// Several equal parts at once
const put = (q, p, M, ...L) => q.add(p, ...L.map((m) => under(M, m)));

// ---------- geared motor with a hollow shaft, bought ----------
// The hollow shaft lies on X from 0 to w; the motor stands beside it towards +Z
export function motorSize(g, bore) { const s = Math.max(g.size, roundUp(2.6 * bore, 10)), w = roundUp(Math.max(0.55 * s, 1.5 * bore), 5); return { s, w, low: 0.45 * s, high: Math.max(0.95 * s, 0.5 * s + g.D / 2), side: Math.max(0.4 * s, g.D / 2), end: w + g.L, bore }; }
// keyed: where the shaft has its key, seen in the frame of the motor
export function gearedPart(key, g, bore, name = "Redüktörlü motor", keyed = [0, 1]) {
  const { s, w } = motorSize(g, bore), h = 0.4 * s, r = 0.06 * s, D = g.D;
  return { key, name: `${name} ${num(g.P)} kW`, mat: "Dökme demir", text: `IEC ${g.frame}, ${num(g.n, 1)} dev/dk`, std: `Satın alma, i ≈ ${num(g.i, 0)}`, build: (m) => {
    const b = m.add("body", "extrude", "Redüktör gövdesi", { sketch: m.sketch("sk", "Gövde taslağı", { std: "YZ", d: 0 }, [...outline(rounded(box4(-h, -0.45 * s, h, 0.95 * s, r))), circle("c", [0, 0], bore / 2)]), op: "new", h: w });
    const k = keyFor(bore); if (k) m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("ksk", "Kama kanalı taslağı", { std: "YZ", d: 0 }, outline(corners(box4(-k.b / 2, 0, k.b / 2, bore / 2 + k.t2).map(([y, z]) => [y * keyed[1] + z * keyed[0], z * keyed[1] - y * keyed[0]])))), op: "cut", h: w, flip: 1, target: b });
    m.add("cap", "extrude", "Motor flanşı", { sketch: m.sketch("csk", "Motor flanşı taslağı", { std: "YZ", d: w }, [circle("c", [0, 0.5 * s], D / 2)]), op: "add", h: 0.08 * g.L, target: b });
    m.add("motor", "extrude", "Motor", { sketch: m.sketch("msk", "Motor taslağı", { std: "YZ", d: w + 0.08 * g.L }, [circle("c", [0, 0.5 * s], 0.44 * D)]), op: "add", h: 0.7 * g.L, target: b });
    m.add("fan", "extrude", "Fan kapağı", { sketch: m.sketch("fsk", "Fan kapağı taslağı", { std: "YZ", d: w + 0.78 * g.L }, [circle("c", [0, 0.5 * s], 0.47 * D)]), op: "add", h: 0.22 * g.L, target: b });
    m.add("box", "extrude", "Klemens kutusu", { sketch: m.sketch("bsk", "Klemens kutusu taslağı", { std: "YZ", d: w + 0.2 * g.L }, outline(corners(box4(-0.25 * D, 0.5 * s + 0.3 * D, 0.25 * D, 0.5 * s + 0.62 * D)))), op: "add", h: 0.28 * g.L, target: b });
  } };
}
// The key of step i of a shaft that stands at M
export function keyOn(q, key, seg, i, ...Ms) {
  const k = keySeat(seg[i]); if (!k) return; let x = 0; for (let j = 0; j < i; j++) x += seg[j].L;
  q.add({ key, name: `Kama ${k.b}×${k.h}×${k.L}`, mat: "C45 çelik", text: "C45", std: "DIN 6885-1 A", build: (m, ref) => m.L.push(...MODELS.key({ d: 0, form: "A" }, { out: { ...k, t1: 0 } }, [0, 0, 0], ref).L) }, ...Ms.map((M) => at(M, x + flatOf(seg, i)[2] - k.L / 2, 0, seg[i].d / 2 - k.t1)));
}
// A rail wheel w wide that is keyed to its axle
const railWheel = (key, D, k, bore) => discPart({ key, name: "Tahrikli tekerlek", mat: "C45 çelik", text: "C45, 300 HB", keyed: true, bore: [{ L: k + 40, d: bore, fit: "H7" }], S: [{ L: 14, d: D + 20 }, { L: k + 12, d: D, fit: "h9" }, { L: 14, d: D + 20 }] });

// ---------- end carriages ----------
// Two channels back to back round two wheels; the axles turn in flanged housings. top: underside of the girders
export function endCarriages(q, c, Ls, top) {
  const { s, gap, w, wb, L, br: b, house, flange, k } = c, g2 = gap / 2, Lh = Math.max(s.tw + 16, 8 + b.B), M = [1, -1].map((i) => place([0, (i * Ls) / 2, top - s.h / 2], [0, -i, 0], [i, 0, 0])), all = (p, ...m) => M.forEach((f) => put(q, p, f, ...m)), dd = stub(b.d), wide = 2 * (g2 + s.b);
  const pat = (r) => Array.from({ length: 4 }, (_, i) => at2(r, PI / 4 + (i * PI) / 2)), pcd = house + 34, X = [L / 2 - wb / 2, L / 2 + wb / 2];
  const ch = beamPart({ key: "channel", name: `Baş kiriş ${s.k} ${s.s}`, s, L, notes: ["Yatak kovanı delikleri iki profil birlikte bağlandıktan sonra tek kurulumda işlenir"] }), plain = ch.build;
  ch.build = (m) => { const body = plain(m); m.add("bores", "extrude", "Yatak kovanı delikleri", { sketch: m.sketch("borsk", "Yatak kovanı delikleri", { std: "XZ", d: 0 }, X.flatMap((x, i) => [circle(`c${i}`, [x, 0], house / 2), ...pat(pcd / 2).map(([u, v], j) => circle(`b${i}${j}`, [x + u, v], 6.75))])), op: "cut", end: "sym", h: 3 * s.b, target: body }); };
  ch.spec.dims = [...ch.spec.dims.filter((d) => d.a[0] !== -s.tw / 2), { v: "left", k: "h", a: [s.b / 2 - s.tw, 0], b: [s.b / 2, 0], side: 1 }, { v: "front", k: "h", a: [0, -s.h / 2], b: [X[0], 0], side: -1 }, { v: "front", k: "h", a: [X[0], 0], b: [X[1], 0], side: -1, tol: "±0,5" }, { v: "front", k: "dia", c: [X[0], 0], r: house / 2, ang: 120, pre: "2×", tol: "H7" }, { v: "front", k: "dia", c: [X[1] + pat(pcd / 2)[0][0], pat(pcd / 2)[0][1]], r: 6.75, ang: 50, pre: "8×" }];
  ch.spec.notes[0] = "Hadde profili toleransları: EN 10279";
  all(ch, ...[1, -1].map((e) => place([e * (g2 + s.b / 2), -L / 2, 0], [0, 1, 0], [e, 0, 0], [0, 0, -e])));
  const upr = (x, y) => place([x, y, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]), hd = s.h - 20;
  all(platePart({ key: "web", name: "Baş kiriş perdesi", t: 12, P: box4(-g2, -hd / 2, g2, hd / 2), notes: ["Dört kenarı profillere köşe kaynak a5"] }), ...[1, -1].map((i) => upr(0, (i * c.gauge) / 2 + 6)));
  all(platePart({ key: "endplate", name: "Baş kiriş uç sacı", t: 15, P: box4(-wide / 2, -s.h / 2, wide / 2, s.h / 2), holes: [{ x: 0, y: 0, d: 18 }], notes: ["Profil uçlarına çepeçevre köşe kaynak a5"] }), upr(0, L / 2 + 15), upr(0, -L / 2));
  all({ ...cylPart("buffer", "Tampon Ø100×80", 100, 80, { mat: "POM", text: "Kauçuk 70 Shore A", std: "Satın alma, M16 saplamalı" }) }, place([0, L / 2 + 15, 0], [0, 1, 0], [-1, 0, 0]), place([0, -L / 2 - 15, 0], [0, -1, 0], [1, 0, 0]));
  const wheel = railWheel("ewheel", c.D, k, c.ds); wheel.name = "Vinç yürüme tekerleği"; all(wheel, ...[1, -1].map((i) => place([-w / 2, (i * wb) / 2, 0])));
  const hs = discPart({ key: "housing", name: "Yatak kovanı", bore: [{ L: 6, d: b.D - 10 }, { L: Lh - 6, d: b.D, fit: "H7" }], S: [{ L: s.tw, d: house, fit: "h7" }, { L: 14, d: flange }, { L: Lh - s.tw - 14, d: house + 12 }], holes: { n: 4, pcd, d: 13.5, half: true } }), H = [1, -1].flatMap((i) => [place([g2, (i * wb) / 2, 0]), back(-g2, (i * wb) / 2)]);
  all(hs, ...H); all(bearingPart("ebearing", b), ...[1, -1].flatMap((i) => [place([g2 + 6, (i * wb) / 2, 0]), place([-g2 - 6 - b.B, (i * wb) / 2, 0])]));
  all(boltPart("hbolt", 12, 14 + roundUp(s.tw + 11, 1), { nut: 14 + s.tw }), ...[1, -1].flatMap((i) => [1, -1].flatMap((e) => pat(pcd / 2).map(([u, v]) => (e > 0 ? place([g2 + s.tw + 14, (i * wb) / 2 + u, v], [-1, 0, 0], [0, -1, 0]) : place([-g2 - s.tw - 14, (i * wb) / 2 + u, v]))))));
  const lid = (key, name, o = {}) => discPart({ key, name, S: [{ L: 8, d: house + 12 }], faces: false, ...o, notes: ["4× M6 havşa başlı cıvata ile bağlanır, delikleri montajda açılır"] });
  all(lid("lid", "Yatak kapağı"), place([g2 + Lh, -wb / 2, 0]), back(-g2 - Lh, -wb / 2), back(-g2 - Lh, wb / 2)); all(lid("lidopen", "Delikli yatak kapağı", { bore: [{ L: 8, d: dd + 2 }] }), place([g2 + Lh, wb / 2, 0]));
  const xm = g2 + Math.max(s.b, Lh + 8) + 12, z = motorSize(c.t.gm, dd), seg = [seat(b.d, b.B, { fit: "k6" }), seat(c.ds + 10, g2 + 6 - w / 2), seat(c.ds, w, { fit: "p6", key: 1 }), seat(c.ds, g2 + 6 - w / 2), seat(b.d, b.B, { fit: "k6" })], long = [...seg, seat(dd, xm - (g2 + 6 + b.B)), seat(dd, z.w - 2, { fit: "h6", key: 1 })], S0 = (i) => place([-g2 - 6 - b.B, (i * wb) / 2, 0]);
  all(shaftPart({ key: "eaxle", name: "Avara tekerlek mili", seg, bearings: [0, 4] }), S0(-1)); all(shaftPart({ key: "edrive", name: "Tahrik tekerleği mili", seg: long, bearings: [0, 4] }), S0(1));
  keyOn(q, "ekey", seg, 2, ...M.flatMap((f) => [under(f, S0(1)), under(f, S0(-1))])); keyOn(q, "emkey", long, 6, ...M.map((f) => under(f, S0(1))));
  all(gearedPart("emotor", c.t.gm, dd, "Yürütme motoru", [-1, 0]), place([xm, wb / 2, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]));
  return { wide, bottom: top - s.h / 2 - c.D / 2, M };
}

// ---------- trolley of a bridge crane: two wheels on one shaft across the girders ----------
// The shaft lies on X through (0, y, z); above: height of the chassis over it, hw0 its half width
export function trolleyDrive(q, o, gauge, [y, z], above, hw0) {
  const { D, k, t, br: b, ds } = o, w = k + 40, M = place([0, y, z]), g = gauge / 2, x0 = g + w / 2 + 14, T = b.B + 4, dd = stub(b.d), z0 = motorSize(t.gm, dd), xm = Math.max(x0 + T + 14, z0.side + 8 > above ? hw0 + 10 : 0);
  const seg = [seat(b.d, b.B + 2, { fit: "k6" }), seat(ds + 10, 12), seat(ds, w, { fit: "p6", key: 1 }), seat(ds, 2 * g - w), seat(ds, w, { fit: "p6", key: 1 }), seat(ds, 12), seat(b.d, b.B + 2, { fit: "k6" }), seat(dd, xm - x0 - b.B), seat(dd, z0.w - 2, { fit: "h6", key: 1 })], S = at(M, -x0 - b.B);
  put(q, railWheel("dwheel", D, k, ds), M, place([-g - w / 2, 0, 0]), place([g - w / 2, 0, 0]));
  q.add(shaftPart({ key: "dshaft", name: "Araba tahrik mili", seg, bearings: [0, 6] }), S); keyOn(q, "dkey", seg, 2, S, at(S, 2 * g)); keyOn(q, "dmkey", seg, 8, S);
  put(q, bearingPart("dbearing", b), M, place([x0, 0, 0]), place([-x0 - b.B, 0, 0]));
  const hw = Math.max(b.D / 2 + 25, 0.35 * D), up = place([x0, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]);
  put(q, platePart({ key: "dplate", name: "Tahrik yatak sacı", t: T, P: [[-hw - 30, above], [-hw, -b.D / 2 - 15, 15], [hw, -b.D / 2 - 15, 15], [hw + 30, above]], holes: [{ x: 0, y: 0, d: b.D, fit: "H7", main: 1 }], notes: ["Üst kenar şasiye çepeçevre köşe kaynak a6", "Rulman iki yandan segmanla tutulur (DIN 472)"] }), M, up, place([-x0 - T, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]));
  put(q, gearedPart("dmotor", t.gm, dd, "Araba yürütme motoru", [-1, 0]), M, place([xm, 0, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]));
}
// ---------- underslung trolley: a driven wheel on each side of the beam, each with a small geared motor ----------
// in: inner face of the side plate from the middle; the wheel is w wide and starts at x
export function hungDrive(q, o, { x, w, y, z, inner, t }) {
  const { D, br: b, ds, t: tr } = o, dd = stub(b.d), hub = inner - x - w - 4, Lh = 2 * b.B + 30, house = b.D + 20, z0 = motorSize(tr.gm, dd), xm = inner + Lh + 6, seg = [seat(ds, w + hub, { fit: "p6", key: 1 }), seat(ds + 8, 8), seat(b.d, Lh - 8 + 4, { fit: "k6" }), seat(dd, xm - inner - Lh), seat(dd, z0.w - 2, { fit: "h6", key: 1 })];
  const F = [place([0, y, z]), back(0, y, z)], all = (p, ...m) => F.forEach((f) => put(q, p, f, ...m));
  all(discPart({ key: "dwheel", name: "Tahrikli araba tekerleği", mat: "C45 çelik", text: "C45", keyed: true, bore: [{ L: w + hub, d: ds, fit: "H7" }], S: [{ L: w, d: D, fit: "h9" }, { L: hub, d: roundUp(1.5 * ds, 5) }] }), place([x, 0, 0]));
  all(discPart({ key: "tube", name: "Tahrik yatak kovanı", bore: [{ L: 4, d: b.D - 10 }, { L: Lh - 4, d: b.D, fit: "H7" }], S: [{ L: Lh, d: house }], faces: false, notes: ["Araba yan sacına çepeçevre köşe kaynak a5; yatak deliği kaynaktan sonra işlenir", "Rulmanlar arasında ara bilezik, dışta segman (DIN 472)"] }), place([inner, 0, 0]));
  all(bearingPart("dbearing", b), place([inner + 4, 0, 0]), place([inner + Lh - b.B - 2, 0, 0]));
  all(shaftPart({ key: "dshaft", name: "Tahrik mili", seg, bearings: [2, 2] }), place([x, 0, 0])); keyOn(q, "dkey", seg, 0, ...F.map((f) => at(f, x))); keyOn(q, "dmkey", seg, 4, ...F.map((f) => at(f, x)));
  all(gearedPart("dmotor", tr.gm, dd, "Araba yürütme motoru"), place([xm, 0, 0]));
  return { house, end: xm + z0.end, low: z0.low, t };
}

// ---------- slewing gear of a jib ----------
// Fixed base plate, ring with outer teeth, turning ring plate on two beams, pinion with its geared motor. zt: top of the beams
export function slewingGear(q, sl, { zt, beam, yb, x0, bolt }) {
  const { D, Dw, wall, H, z: [z1, z2], m, b, a, d: [d1], pcd, nb, db } = sl, tp = 40, zp = zt - beam.h, z0 = zp - tp - H, zb = z0 - tp, R = D / 2, Ri = R - wall, Ro = R + wall, da = m * (z2 + 2), e = roundUp(da / 2 + 90, 10), dp = sl.dp;
  const X = (o) => place(o, [0, 0, 1], [0, 1, 0], [-1, 0, 0]), ring = (n, r, d, id) => Array.from({ length: n }, (_, i) => circle(`${id}${i}`, at2(r, ((i + 0.5) * 2 * PI) / n), d / 2));
  // base on the floor
  q.add(platePart({ key: "bed", name: "Sabit taban sacı", t: tp, P: box4(-e, -e, e, e), holes: [...[-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (e - 60), y: j * (e - 60), d: bolt + 4 })))], extra: (mm, body) => mm.add("taps", "extrude", "Yatak cıvata dişleri", { sketch: mm.sketch("tapsk", "Yatak cıvata dişleri", { std: "XY", d: 0 }, ring(nb, pcd[1] / 2, db, "h").map((c) => ({ ...c, c: [-c.c[1], c.c[0]] }))), op: "cut", h: tp, flip: 1, target: body }), notes: [`Döner tabla yatağı için ${nb}× M${db} diş, delik dairesi Ø${num(pcd[1])}`, "Yatak oturma yüzü düzlemselliği 0,2, tek kurulumda işlenir"] }), place([0, 0, zb]));
  q.add(boltPart("anchor", bolt, 12 * bolt, { nut: 10.5 * bolt, head: false, cls: "8.8" }), ...[-1, 1].flatMap((i) => [-1, 1].map((j) => place([i * (e - 60), j * (e - 60), zb + tp - 10.5 * bolt], [0, 0, 1], [0, 1, 0], [-1, 0, 0]))));
  const mid = H / 2, rg = 0.53 * Dw, groove = (mm, role, body) => mm.add(role, "revolve", "Bilya yolu", { sketch: mm.sketch(`${role}sk`, "Bilya yolu kesiti", { std: "XY", d: 0 }, [circle("c", [mid, R], rg), axis(0, -5, H + 5)]), angle: 360, op: "cut", target: body });
  q.add({ key: "ring", name: `Döner tabla yatağı Ø${D}`, mat: "42CrMo4 (ıslah)", text: `m${m} z${z2}, dış dişli`, std: "Satın alma", build: (mm) => {
    const G = gearOutline({ z: z2, x: 0, d: m * z2, db: m * z2 * Math.cos(PI / 9), da, df: m * (z2 - 2.5), at: PI / 9, m, turn: -PI / 2 + PI / z2 }).E, id = mm.id("outer"), sid = `${id}_r`, plate = [{ id: sid, type: "sketch", name: "Dış bilezik taslağı", params: { plane: { std: "YZ", d: 0 }, ents: [circle(`${sid}o`, [0, 0], (m * z2) / 2), circle(`${sid}i`, [0, 0], R + 2), ...ring(nb, pcd[1] / 2, db, `${sid}h`)] }, suppressed: false }, { id, type: "extrude", name: "Dış bilezik", params: { sketch: sid, op: "new", h: b }, suppressed: false }];
    const o = mm.add("outer", "extrude", "Dış bilezik, dişli", { sketch: mm.sketch("osk", "Dişli bilezik taslağı", { std: "YZ", d: 0 }, [...G, circle("i", [0, 0], R + 2), ...ring(nb, pcd[1] / 2, db, "h")]), op: "new", h: b, drawn: plate }); mm.L.find((f) => f.role === "osk").params.drawn = [];
    const i = mm.add("inner", "extrude", "İç bilezik", { sketch: mm.sketch("isk", "İç bilezik taslağı", { std: "YZ", d: H - b }, [circle("o", [0, 0], R - 2), circle("i", [0, 0], Ri), ...ring(nb, pcd[0] / 2, db, "h")]), op: "new", h: b });
    groove(mm, "og", o); groove(mm, "ig", i);
    const ball = mm.add("ball", "revolve", "Bilya", { sketch: mm.sketch("bsk", "Bilya kesiti", { std: "XY", d: 0 }, [{ id: "b0", type: "arc", layer: "0", color: "BYLAYER", c: [mid, R], r: Dw / 2, a0: 0, a1: PI }, { id: "b1", type: "line", layer: "0", color: "BYLAYER", p1: [mid - Dw / 2, R], p2: [mid + Dw / 2, R] }, axis(R, mid - Dw, mid + Dw)]), angle: 360, op: "new" });
    mm.add("balls", "circular", "Bilyalar", { feats: [ball], axis: { sketch: mm.sketch("axsk", "Yatak ekseni", { std: "XY", d: 0 }, [axis(0, -5, H + 5)]), line: `${mm.id("axsk")}ax` }, count: sl.Z, drawn: [] });
  } }, X([0, 0, z0]));
  // screws in both rings; those of the outer ring are sunk
  const spots = (r) => Array.from({ length: nb }, (_, i) => at2(r, ((i + 0.5) * 2 * PI) / nb));
  q.add({ ...boltPart("rbolto", db, b + roundUp(1.5 * db, 5), { head: false, cls: "10.9" }), name: `Cıvata M${db}, gömme başlı`, std: "ISO 4762" }, ...spots(pcd[1] / 2).map(([y, z]) => X([-z, y, z0 - roundUp(1.5 * db, 5)])));
  q.add({ ...boltPart("rbolti", db, b + roundUp(1.5 * db, 5), { head: false, cls: "10.9" }), name: `Cıvata M${db}, gömme başlı`, std: "ISO 4762" }, ...spots(pcd[0] / 2).map(([y, z]) => X([-z, y, zp - tp - b])));
  // turning ring plate with a nose for the pinion
  const bh = sl.bp, house = bh.D + 24, Lh = 2 * bh.B + 34, dd = stub(bh.d), gm = motorSize(sl.gm, dd), xe = a + house / 2 + 40;
  q.add(platePart({ key: "turn", name: "Döner taşıyıcı sac", t: tp, P: [[-Ro, -Ro, 30], [0.8 * Ro, -Ro, 30], [xe, -house, 30], [xe, house, 30], [0.8 * Ro, Ro, 30], [-Ro, Ro, 30]].map((c) => c.map(Math.round)), holes: [{ x: 0, y: 0, d: Math.round(D / 3), main: 1, fit: "H11" }, { x: a, y: 0, d: house, fit: "H7" }, ...[1, -1].map((i) => { const [u, v] = at2(pcd[1] / 2, PI / 2 + i * (((2 * Math.floor((3 * nb) / 8) + 1) * PI) / nb - PI / 2)); return { x: -v, y: u, d: roundUp(2.2 * db, 1) }; })], extra: (mm, body) => mm.add("rh", "extrude", "Yatak cıvata delikleri", { sketch: mm.sketch("rhsk", "Yatak cıvata delikleri", { std: "XY", d: 0 }, ring(nb, pcd[0] / 2, db, "h").map((c) => ({ ...c, c: [-c.c[1], c.c[0]] }))), op: "cut", h: tp, flip: 1, target: body }), notes: [`İç bilezik için ${nb}× M${db} diş, delik dairesi Ø${num(pcd[0])}`, "Dış bilezik cıvataları montaj deliklerinden sıkılır", "Pinyon ekseni aralığı diş boşluğu ölçülerek ayarlanır"] }), place([0, 0, zp - tp]));
  const beamP = beamPart({ key: "pbeam", name: `Platform kirişi ${beam.k} ${beam.s}`, s: beam, L: Math.floor(Math.min(Ro, a - house / 2) - 10 - x0), notes: ["Döner sac ve platform sacıyla çepeçevre kaynak a6"] }); q.add(beamP, ...[1, -1].map((i) => place([x0, i * yb, zt - beam.h / 2])));
  // pinion under the plate, its shaft in a welded housing, the motor on top
  const zh = zp - tp + 2, down = (o) => place(o, [0, 0, -1], [0, 1, 0], [1, 0, 0]), ztop = zh + Lh, pw = Math.min(b, H - 8), low = z0 + 2, seg = [seat(dd, gm.w - 2, { fit: "h6", key: 1 }), seat(dd, 6), seat(bh.d, Lh + 2, { fit: "k6" }), seat(dp, zh - 2 - low, { fit: "p6", key: 1 })], S = down([a, 0, ztop + 6 + gm.w - 2]);
  q.add(discPart({ key: "ptube", name: "Pinyon yatağı", bore: [{ L: 4, d: bh.D - 10 }, { L: Lh - 4, d: bh.D, fit: "H7" }], S: [{ L: Lh, d: house, fit: "h7" }], faces: false, notes: ["Döner taşıyıcı saca çepeçevre köşe kaynak a6; yatak deliği kaynaktan sonra işlenir"] }), X([a, 0, zh]));
  q.add(bearingPart("pbearing", bh), X([a, 0, zh + 4]), X([a, 0, zh + Lh - bh.B - 2]));
  q.add(shaftPart({ key: "pshaft", name: "Pinyon mili", mat: "42CrMo4 (ıslah)", text: "42CrMo4", seg, bearings: [2, 2] }), S); keyOn(q, "pkey", seg, 3, S); keyOn(q, "pmkey", seg, 0, S);
  const kp = keySeat(seg[3]);
  q.add({ key: "pinion", name: `Pinyon m${m} z${z1}`, mat: "42CrMo4 (ıslah)", text: "42CrMo4, dişler sertleştirilmiş", build: (mm) => {
    const G = gearOutline({ z: z1, x: 0, d: d1, db: d1 * Math.cos(PI / 9), da: d1 + 2 * m, df: d1 - 2.5 * m, at: PI / 9, m, turn: -PI / 2, play: 0.03 * m }).E, id = mm.id("body"), sid = `${id}_r`, o = mm.add("body", "extrude", `Pinyon m${m} z${z1}`, { sketch: mm.sketch("sk", "Pinyon diş profili", { std: "YZ", d: 0 }, G), op: "new", h: pw, drawn: [{ id: sid, type: "sketch", name: "Pinyon taslağı", params: { plane: { std: "YZ", d: 0 }, ents: [circle(`${sid}o`, [0, 0], d1 / 2 + m)] }, suppressed: false }, { id, type: "extrude", name: `Pinyon m${m} z${z1}`, params: { sketch: sid, op: "new", h: pw }, suppressed: false }] }); mm.L.find((f) => f.role === "sk").params.drawn = [];
    const h = kp ? kp.b / 2 : 0, r = dp / 2; mm.add("bore", "extrude", "Pinyon deliği", { sketch: mm.sketch("bsk", "Pinyon deliği taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], r)]), op: "cut", h: pw, flip: 1, target: o }); if (kp) mm.add("key", "extrude", "Kama kanalı", { sketch: mm.sketch("ksk", "Kama kanalı taslağı", { std: "YZ", d: 0 }, outline(corners([[-h, 0], [h, 0], [h, r + kp.t2], [-h, r + kp.t2]]))), op: "cut", h: pw, flip: 1, target: o });
  }, spec: discPart({ key: "pinion", name: "Pinyon", keyed: true, bore: [{ L: pw, d: dp, fit: "H7" }], S: [{ L: pw, d: d1 + 2 * m, fit: "h9" }], table: [["Modül", num(m)], ["Diş sayısı", String(z1)], ["Eş diş sayısı", String(z2)], ["Bölüm çapı", `Ø${d1}`], ["Kavrama açısı", "20°"], ["Eksen aralığı", num(a)], ["Kalite", "ISO 1328-1 - 9"]], notes: ["Dişler ISO 2203'e göre gösterilmedi; diş verileri tablodadır"] }).spec }, place([a, 0, low], [0, 0, 1], [0, -1, 0], [1, 0, 0]));
  q.add(gearedPart("smotor", sl.gm, dd, "Döndürme motoru"), place([a, 0, ztop + 6], [0, 0, 1], [0, -1, 0], [1, 0, 0]));
  return { floor: zb, e, zp, xe, gm };
}
