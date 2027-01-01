// Closed gear units of "Projelerim": worm gear and bevel gear in a welded housing, ready to be made. Shafts run in taper roller
// bearings whose outer rings are held by the covers from outside (X arrangement), with shaft seals, screw plugs and a cover on top.
import { circle, corners, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { clear, into, lidOf, plugPart, SCREWS, sealOf, sealPart, spacer, taperFor, taperPart } from "./machhard";
import { keyOn, lidOn, lidTaps, seat, shaftEnd, shapeDims } from "./machunits";
import { back, onto, put, set } from "./machset";
import { box4, discPart, place, platePart, shaftPart, under } from "./machparts";

const PI = Math.PI, WALL = 24, E = 6, TOPT = 15; // WALL: ring of a bearing seat, E: spigot of a cover, TOPT: flange on top
const ends = (d) => ({ dd: d - 5, seal: sealOf(d - 5) }), bossOf = (b) => b.T + E + 2, standY = (y) => place([0, y, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
const round = (v, n = 2) => +v.toFixed(n);

// ---------- sizes, used by the calculation ----------
export function wormBox({ m, d1, d2, a, b2, L, bore, Fa, Fr, F2, n, n2 }) {
  const df1 = d1 - 2.4 * m, da1 = d1 + 2 * m, de = d2 + 3 * m, t = 16, dmax = Math.floor((df1 - 5) / 5) * 5;
  const b1 = taperFor(Math.min(20, dmax), dmax, Fr / 2, Fa, n, { Dmin: da1 + 1 }), Bw = taperFor(Math.min(bore - 5, 0.7 * bore), bore - 5, F2 / 2, F2 / 4, n2), h1 = bossOf(b1), o1 = b1.D + 2 * WALL, o2 = Bw.D + 2 * WALL;
  // the wheel must pass between the walls and beside the bosses of the worm bearings
  const low = Math.max(0, a - o1 / 2), chord = low < de / 2 ? Math.sqrt((de / 2) ** 2 - low ** 2) : 0, X = roundUp(Math.max(L / 2 - t / 2, de / 2 + 12, chord + 6 + (h1 - t) / 2), 1), hub = b2 + 20, Y = roundUp(Math.max(hub / 2 + 8 + (bossOf(Bw) - t) / 2, o1 / 2 + 4), 1);
  return { b1, b2: Bw, t, X, Y, hub, de, z0: -roundUp(Math.max(da1 / 2 + 25, o1 / 2 + 6), 1), z1: roundUp(a + Math.max(de / 2 + 12, o2 / 2 + 6), 1), span: 2 * X + t, dn: Math.min(Math.floor(df1) - 1, b1.d + 10) };
}
export const bevelBlank = (o, i) => { const D = o.d[i], g = o.dl[i], { R, b } = o, s = Math.sin(g), c = Math.cos(g), ha = o.m, hf = 1.25 * o.m, B = o.bore[i], hub = roundUp(1.7 * B, 5), out = [D / 2 + ha * c, R * c - ha * s], inn = [(R - b) * s + (ha * (R - b) * c) / R, (R - b) * c - (ha * (R - b) * s) / R], bot = [D / 2 - hf * c, R * c + hf * s], root = [(R - b) * s - (hf * (R - b) * c) / R, (R - b) * c + (hf * (R - b) * s) / R], bk = bot[1] + roundUp(0.8 * o.m * 2.25, 1), end = roundUp(bk + Math.max(10, 0.5 * B), 1); return { D, B, hub: Math.min(hub, 2 * bot[0]), out, inn, bot, root, back: bk, end, s, c, x0: round(Math.min(inn[1], root[1]), 3) }; };
export function bevelBox({ g, bore, F, n }) {
  const [P, W] = g, [Ft, Fr, Fa] = F, t = 16, rw = W.out[0], over = P.end - (P.out[1] + P.inn[1]) / 2, Q = Math.hypot(Ft, Fr);
  const b1 = taperFor(bore[0] + 5, bore[0] + 10, 1.8 * Q, Fa, n[0]), b2 = taperFor(Math.min(bore[1] - 5, 0.7 * bore[1]), bore[1] - 5, 0.7 * Q, Fr, n[1]), o1 = b1.D + 2 * WALL, o2 = b2.D + 2 * WALL, gap = roundUp(1.5 * b1.d, 5), p = (bossOf(b2) - t) / 2;
  return { b1, b2, t, o1, o2, gap, over, X0: -roundUp(Math.max(rw + 12, o2 / 2 + 4), 1), X1: roundUp(Math.max(P.end + 6, rw + 12, o2 / 2 + 4), 1), Y0: -roundUp(Math.max(P.out[0] + 10 + p, o1 / 2 + 4), 1), Y1: roundUp(Math.max(W.end + 6 + p, o1 / 2 + 4), 1), z0: -roundUp(Math.max(rw + 20, o1 / 2 + 31), 1), z1: roundUp(Math.max(rw + 12, o1 / 2 + 6, o2 / 2 + 6), 1) };
}

// ---------- the housing ----------
// Inner faces X0, X1, Y0, Y1, inside from z0 to z1; bores: { x0, x1, y0, y1 }: { at: [along the wall, z], b: bearing } or { at, d, flange: [n, pcd, M] }
function housing(q, { X0, X1, Y0, Y1, z0, z1, t }, bores, level) {
  const tb = 20, M = 8, lip = 8, z = z1 - TOPT, foot = 40, wide = [X0 - t, X1 + t, Y0 - t, Y1 + t], notes = ["Kaynaklı gövde: içten çepeçevre köşe kaynak a5, sızdırmaz; dıştan aralıklı a4", "Yatak delikleri kaynak ve gerilim giderme tavından sonra, gövde tek bağlamada işlenir"];
  const wall = (key, name, P, B, low, taps = []) => { const b = B?.b, o = B ? { x: B.at[0], y: B.at[1] } : null; return platePart({ key, name, t, P, dims: shapeDims(P), notes, holes: B ? [{ ...o, d: b ? b.D : B.d, fit: "H7", main: 1 }] : [], ...(b ? { boss: { ...o, d: b.D + 2 * WALL, h: bossOf(b), a: 6 } } : {}), taps: [...(b ? [{ ...o, ...lidTaps(b.D, WALL, low) }] : B ? [{ ...o, n: B.flange[0], pcd: B.flange[1], M: B.flange[2] }] : []), ...taps] }); };
  const Px = box4(wide[2], z0, wide[3], z), Py = box4(X0, z0, X1, z);
  put(q, wall("wallx0", "Gövde yan sacı, sol", Px, bores.x0, 1), place([0, 0, 0]), onto([X0 - t, 0, 0])); put(q, wall("wallx1", "Gövde yan sacı, sağ", Px, bores.x1, 0), place([0, 0, 0]), onto([X1, 0, 0]));
  // the plugs for oil sit in the front wall, clear of the bearing seat
  const px = X1 - 22, drain = { x: px, y: z0 + 20, M: "16×1.5" }, lev = { x: X0 + 22, y: level, M: "16×1.5" };
  put(q, wall("wally0", "Gövde ön sacı", Py, bores.y0, 0, [drain, lev]), place([0, 0, 0]), standY(Y0)); put(q, wall("wally1", "Gövde arka sacı", Py, bores.y1, 1), place([0, 0, 0]), standY(Y1 + t));
  const feet = [X0 + 10, X1 - 10].flatMap((x) => [wide[2] - foot / 2, wide[3] + foot / 2].map((y) => ({ x, y, d: 18 }))), Pb = box4(wide[0], wide[2] - foot, wide[1], wide[3] + foot, 10);
  put(q, platePart({ key: "bottom", name: "Taban sacı", t: tb, P: Pb, holes: feet, notes: ["Oturma yüzü kaynaktan sonra işlenir"] }), place([0, 0, 0]), place([0, 0, z0 - tb]));
  // flange and cover
  const L = [wide[1] - wide[0], wide[3] - wide[2]], c = t / 2 + 2, count = L.map((l) => Math.max(2, Math.ceil((l - 2 * c) / 130) + 1)), at = [], x = (i, n) => round(wide[0] + c + (i * (L[0] - 2 * c)) / (n - 1), 1), y = (i, n) => round(wide[2] + c + (i * (L[1] - 2 * c)) / (n - 1), 1);
  for (let i = 0; i < count[0]; i++) [0, 1].forEach((j) => at.push([x(i, count[0]), y(j, 2)])); for (let i = 1; i < count[1] - 1; i++) [0, 1].forEach((j) => at.push([x(j, 2), y(i, count[1])]));
  const P = box4(...[wide[0], wide[2], wide[1], wide[3]]), open = [X0 + lip, Y0 + lip, X1 - lip, Y1 - lip];
  put(q, platePart({ key: "rim", name: "Kapak flanşı", t: TOPT, P, taps: at.map((p) => ({ x: p[0], y: p[1], M })), notes: ["Gövdeye kaynatılır, üst yüz kaynaktan sonra işlenir"], extra: (m, body) => m.add("open", "extrude", "Kapak açıklığı", { sketch: m.sketch("opensk", "Kapak açıklığı taslağı", { std: "XY", d: 0 }, outline(corners(box4(...open)))), op: "cut", h: TOPT, flip: 1, target: body }), dims: [{ v: "front", k: "h", a: [open[0], open[1]], b: [open[2], open[1]], side: 1 }, { v: "front", k: "v", a: [open[0], open[1]], b: [open[0], open[3]], side: -1 }] }), place([0, 0, 0]), place([0, 0, z]));
  const mid = [round((X0 + X1) / 2, 1), round((Y0 + Y1) / 2, 1)]; put(q, platePart({ key: "top", name: "Üst kapak", t: 10, P, holes: at.map((p) => ({ x: p[0], y: p[1], d: clear(M) })), taps: [{ x: mid[0], y: mid[1], M: "16×1.5" }], notes: ["Flanş ile arasına sıvı conta sürülür"] }), place([0, 0, 0]), place([0, 0, z1]));
  put(q, into("topscrew", M, 10, TOPT), place([0, 0, 0]), ...at.map((p) => place([...p, z1 + 10], [0, 0, -1], [0, 1, 0], [1, 0, 0])));
  const plug = plugPart("plug", "Yağ tapası", "16×1.5", 12), front = (p) => place([p.x, Y0 - t, p.y], [0, 1, 0], [-1, 0, 0]); q.add(plug, front(drain), front(lev)); q.add(plugPart("vent", "Havalandırma tapası", "16×1.5", 10), place([...mid, z1 + 10], [0, 0, -1], [0, 1, 0], [1, 0, 0]));
  return { bottom: z0 - tb, feet };
}
// Bearing at s = 1 (right) or -1 (left): the outer face of its seat is x; gives the place of the back of the inner ring
const taperAt = (q, key, b, M, x, s) => { const i = x - s * (E + b.T); put(q, taperPart(key, b), M, s > 0 ? place([i, 0, 0]) : back(i)); return round(i, 3); };
const outEnd = (dd) => roundUp(1.6 * dd, 5); // length of a shaft end for a coupling
function sealed(q, pre, b, e, M, x, s) { const { seal } = e, t = Math.max(lidOf(b.D, WALL).t, seal.b + 3); lidOn(q, pre, b.D, WALL, E, e.dd, M, x, s, seal); put(q, sealPart(`seal${seal.d}`, seal), M, s > 0 ? place([x + t - seal.b, 0, 0]) : back(x - t + seal.b)); return x + s * t; }

// A shaft with one wheel between two walls: collar at the right of its hub, spacer at the left, shaft end at the right.
// xl, xr: outer faces of the bearing seats; hub: from h0 to h1 with the bore d
function wheelShaft(q, pre, name, { b, d, xl, xr, h0, h1 }, M) {
  const e = ends(b.d), il = taperAt(q, `${pre}bear`, b, M, xl, -1), ir = taperAt(q, `${pre}bear`, b, M, xr, 1), out = sealed(q, `${pre}lo`, b, e, M, xr, 1), x0 = round(xl + E + 1, 3); lidOn(q, `${pre}lc`, b.D, WALL, E, 0, M, xl, -1);
  const seg = [seat(b.d, il - 2 - x0, { fit: "k6" }), seat(d, h0 + 1 - (il - 2), { fit: "h6" }), seat(d, h1 - h0 - 1, { fit: "k6", key: 1 }), seat(d + 10, ir - h1), seat(b.d, b.T + 2, { fit: "k6" }), seat(e.dd, out + 4 - (ir + b.T + 2), { fit: "h11" }), seat(e.dd, outEnd(e.dd), { fit: "k6", key: 1 })].map((s) => ({ ...s, L: round(s.L, 3) }));
  // the left ring leans on the spacer, which reaches over the step of the shaft
  seg[0].L = round(il - x0 + 2, 3); seg[1].L = round(h0 + 1 - (il + 2), 3);
  const S = under(M, place([x0, 0, 0])), k = Math.min(20, SCREWS[8][0] + 7), tap = [e.dd < 31 ? 8 : e.dd < 51 ? 12 : 16, k];
  q.add(shaftPart({ key: `${pre}shaft`, name, seg, bearings: [0, 4], taps: { right: tap } }), S); keyOn(q, `${pre}key`, seg, 2, [S]); keyOn(q, `${pre}okey`, seg, 6, [S]);
  put(q, spacer(`${pre}spacer`, "Ara bilezik", d + 10, d + 0.2, round(h0 - il, 3)), M, place([il, 0, 0])); return { out, end: x0 + seg.reduce((s, g) => s + g.L, 0) };
}
const SHAFTNOTE = ["Keçe altı Ra 0,4, bükümsüz taşlanır", "Rulman boşluğu 0,05 ile 0,10 mm, kapak altına ayar pulu konarak verilir"];
const withNote = (q, ...keys) => q.parts.forEach((p) => { if (keys.includes(p.key)) p.spec.notes.push(...SHAFTNOTE); });

// ---------- worm gear unit ----------
// Worm along X below, wheel shaft along Y above it. worm, wheel: makers of the toothed parts (machasm.js)
export function wormUnit(o, parts) {
  const q = set("Sonsuz vida redüktörü"), B = o.box, { b1, X, Y, t } = B, M0 = place([0, 0, 0]), h1 = bossOf(b1), h2 = bossOf(B.b2), xo = X + t / 2 + h1 / 2, yo = Y + t / 2 + h2 / 2, e = ends(b1.d), da1 = o.d1 + 2 * o.m, L = roundUp(o.L0, 5);
  const box = housing(q, { X0: -X, X1: X, Y0: -Y, Y1: Y, z0: B.z0, z1: B.z1, t }, { x0: { at: [0, 0], b: b1 }, x1: { at: [0, 0], b: b1 }, y0: { at: [0, o.a], b: B.b2 }, y1: { at: [0, o.a], b: B.b2 } }, round(-0.1 * o.d1, 1));
  const il = taperAt(q, "vbear", b1, M0, -xo, -1), ir = taperAt(q, "vbear", b1, M0, xo, 1), out = sealed(q, "vlo", b1, e, M0, xo, 1), x0 = round(-xo + E + 1, 3); lidOn(q, "vlc", b1.D, WALL, E, 0, M0, -xo, -1);
  const seg = [seat(b1.d, il - x0, { fit: "k6" }), seat(B.dn, -L / 2 - il), seat(da1, L), seat(B.dn, ir - L / 2), seat(b1.d, b1.T + 2, { fit: "k6" }), seat(e.dd, out + 4 - (ir + b1.T + 2), { fit: "h11" }), seat(e.dd, outEnd(e.dd), { fit: "k6", key: 1 })].map((s) => ({ ...s, L: round(s.L, 3) }));
  const S = place([x0, 0, 0]); q.add(parts.worm(seg, round(-L / 2 - x0, 3), L, [e.dd < 31 ? 8 : 12, 20]), S); keyOn(q, "vkey", seg, 6, [S]);
  const W = place([0, 0, o.a], [0, 1, 0], [-1, 0, 0]), hub = B.hub; put(q, parts.wheel, W, place([-hub / 2, 0, 0])); wheelShaft(q, "w", "Çark mili", { b: B.b2, d: o.bore, xl: -yo, xr: yo, h0: -hub / 2, h1: hub / 2 }, W);
  withNote(q, "worm", "wshaft"); return { q, box, xo, yo, out: x0 + seg.reduce((s, g) => s + g.L, 0) };
}

// ---------- bevel gear unit ----------
// Pinion along +X in a cartridge that is set with shims, wheel shaft along Y; the cones meet at the origin
export function bevelUnit(o, gears) {
  const q = set("Konik dişli redüktörü"), B = o.box, { b1, b2, o1, gap, X0, X1, Y0, Y1, t } = B, [P, G] = o.g, M0 = place([0, 0, 0]), h2 = bossOf(b2), yl = Y0 - t / 2 - h2 / 2, yr = Y1 + t / 2 + h2 / 2, n = o1 > 160 ? 8 : 6, M = 10, pcd = o1 + 26, FL = o1 + 52, tf = 15, shim = 1;
  const box = housing(q, { X0, X1, Y0, Y1, z0: B.z0, z1: B.z1, t }, { x1: { at: [0, 0], d: o1, flange: [n, pcd, M] }, y0: { at: [0, 0], b: b2 }, y1: { at: [0, 0], b: b2 } }, round(-0.7 * G.out[0], 1));
  // cartridge: lip, bearing, distance, bearing, spigot of the cover
  const c0 = P.end + 6, lip = 5, i1 = round(c0 + lip + b1.T, 3), i2 = i1 + gap, c1 = round(i2 + b1.T + E, 3), xf = X1 + t + shim, e = ends(b1.d), L = c1 - c0;
  if (c1 < xf + tf + 4) throw new Error("Pinyon yatağı gövdeye sığmıyor; pinyon mil çapını büyütün");
  put(q, discPart({ key: "cartridge", name: "Pinyon yatak kovanı", bore: [{ L: lip, d: b1.D - 9 }, { L: L - lip, d: b1.D, fit: "H7" }], S: [{ L: xf - c0, d: o1, fit: "g6" }, { L: tf, d: FL }, { L: c1 - xf - tf, d: o1 - 1 }], holes: { n, pcd, d: clear(M) }, taps: [{ ...lidTaps(b1.D, WALL), side: 1 }], notes: ["Diş boşluğu ve temas izi flanş altındaki ayar pullarıyla ayarlanır"] }), M0, place([c0, 0, 0]));
  put(q, discPart({ key: "shim", name: "Ayar pulu takımı", text: "Çelik sac", bore: [{ L: shim, d: o1 + 0.5 }], S: [{ L: shim, d: FL }], faces: false, holes: { n, pcd, d: clear(M) }, notes: ["Takım: 0,1 + 0,2 + 0,2 + 0,5 mm, kalınlık montajda belirlenir"] }), M0, place([X1 + t, 0, 0]));
  put(q, into("cscrew", M, tf + shim, t), M0, ...Array.from({ length: n }, (_, i) => PI / 2 + (i * 2 * PI) / n).map((w) => back(xf + tf, round((pcd / 2) * Math.cos(w), 4), round((pcd / 2) * Math.sin(w), 4))));
  put(q, taperPart("pbear", b1), M0, back(i1), place([i2, 0, 0])); const out = sealed(q, "plo", b1, e, M0, c1, 1), x0 = P.x0 + 2;
  const seg = [seat(P.B, P.end - x0 + 1, { fit: "k6", key: 1 }), seat(b1.d, i1 - P.end - 1, { fit: "k6" }), seat(b1.d + 10, gap), seat(b1.d, b1.T + 2, { fit: "k6" }), seat(e.dd, out + 4 - (i2 + b1.T + 2), { fit: "h11" }), seat(e.dd, outEnd(e.dd), { fit: "k6", key: 1 })].map((s) => ({ ...s, L: round(s.L, 3) })), S = place([x0, 0, 0]);
  const tap = shaftEnd(q, "p", P.B, back(x0), 0, 2); q.add(shaftPart({ key: "pshaft", name: "Pinyon mili", seg, bearings: [1, 3], taps: { left: tap, right: [e.dd < 31 ? 8 : 12, 20] } }), S); keyOn(q, "pkey", seg, 0, [S]); keyOn(q, "pokey", seg, 5, [S]);
  put(q, spacer("pspacer", "Pinyon ara bileziği", b1.d + 10, b1.d + 0.2, round(i1 - b1.B - P.end, 3)), M0, place([P.end, 0, 0]));
  const W = place([0, 0, 0], [0, 1, 0], [-1, 0, 0]); q.add(gears[0], M0); put(q, gears[1], W, M0); wheelShaft(q, "w", "Çark mili", { b: b2, d: G.B, xl: yl, xr: yr, h0: G.x0, h1: G.end }, W);
  withNote(q, "pshaft", "wshaft"); return { q, box, yl, yr, out: x0 + seg.reduce((s, g) => s + g.L, 0) };
}
export const boxNotes = (vg) => [`Yağ: ISO VG ${vg}, seviye tapasına kadar`, "İlk 50 saat sonunda yağ değiştirilir", "Dönen mil uçları koruyucu ile kapatılır (ISO 14120)"];
