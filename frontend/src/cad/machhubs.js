// Belt drives, couplings, flywheel, disc springs and the plain bearing of "Projelerim", complete with what holds them: shaft ends,
// keys, washers, set screws, belts, bolts. Sizes come from machdrives.js; every hub sits with H7 on its shaft end (k6).
import { arc, circle, corners, line, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { keyFor } from "./machtables";
import { clear, endOf, endWasher, into, nutHigh, nutOn, plugPart, SCREWS, setScrew, spacer, through } from "./machhard";
import { keyOn, num, seat, shaftEnd } from "./machunits";
import { asmSpec, back, OPEN, put, set, shift } from "./machset";
import { around, box4, discPart, ISO, LEFT, place, platePart, SECTION, shaftPart, tapHole, under, veeRim } from "./machparts";

const PI = Math.PI, M0 = place([0, 0, 0]), YZ = (d = 0) => ({ std: "YZ", d }), rad = (a) => (a * PI) / 180;
const ax = (a, b) => ({ id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [a, 0], p2: [b, 0] });

// ---------- a hub on the end of a shaft ----------
// The hub reaches from x = 0 to L; the shaft comes from the right, its shoulder takes the hub, a washer holds it from the left
function shaftUnder(q, key, d, L, M, name) {
  const seg = [seat(d, L - 2, { fit: "k6", key: 1 }), seat(d + (d < 30 ? 6 : 10), roundUp(1.2 * d, 5))], S = shift(M, 2), tap = shaftEnd(q, key, d, under(M, back(2)), 0, 2);
  q.add({ ...shaftPart({ key, name, seg, bearings: [0, 0], taps: { left: tap } }), std: "Bağlanan mil" }, S); keyOn(q, `${key}key`, seg, 0, [S]);
}
export const hubLen = (B, bore) => Math.max(B, roundUp(1.3 * bore, 5));
// A wheel with rim, web and hub. rim: outer steps, all together B long; inside: radius under the rim
function wheelPart({ key, name, bore, rim, inside, holes = 0, tw, ...o }) {
  const B = rim.reduce((s, r) => s + r.L, 0), Lh = hubLen(B, bore), side = (Lh - B) / 2, hub = roundUp(1.7 * bore + 5, 5), web = Math.max(10, tw || roundUp(0.22 * B, 1)), dp = Math.floor((B - web) / 2), light = inside - hub / 2 > 18 && dp > 4, mid = (inside + hub / 2) / 2, dh = Math.min(roundUp(0.5 * (inside - hub / 2), 5), roundUp(0.5 * mid, 5)), top = Math.max(...rim.map((r) => r.d)), hl = light && holes && dh >= 25, steps = [...(side ? [{ L: side, d: hub }] : []), ...rim, ...(side ? [{ L: side, d: hub }] : [])];
  return discPart({ key, name, mat: "Dökme demir", text: "EN-GJL-250", keyed: true, bore: [{ L: Lh, d: bore, fit: "H7" }], S: steps, ...o,
    ...(hl ? { holes: { n: holes, pcd: 2 * mid, d: dh, half: 1 } } : {}),
    extra: (m, body) => { if (light) [[side, side + dp], [side + B - dp, side + B]].forEach(([a, e], i) => m.add(`web${i}`, "revolve", "Hafifletme", { sketch: m.sketch(`websk${i}`, "Hafifletme taslağı", { std: "XY", d: 0 }, [...outline(corners([[a, hub / 2], [e, hub / 2], [e, inside], [a, inside]])), ax(-5, Lh + 5)]), angle: 360, op: "cut", target: body })); o.extra?.(m, body); },
    dims: [...(light ? [{ v: "front", k: "v", a: [side + dp / 2, -inside], b: [side + dp / 2, inside], side: -1, pre: "Ø" }, { v: "front", k: "h", a: [side + dp, -mid], b: [side + B - dp, -mid], side: -1 }, ...(side ? [] : [{ v: "front", k: "v", a: [side + dp / 2, -hub / 2], b: [side + dp / 2, hub / 2], side: 1, pre: "Ø" }])] : []), ...(o.dims || [])],
    notes: [...(light ? ["Döküm yarıçapları R5, döküm eğimi 1:20"] : []), ...(o.notes || []), top > 250 ? "Dinamik balans: G 6,3" : "Statik balans: G 16"] });
}

// ---------- belts ----------
// The open belt round two circles, the first at the origin, the second at Y = a
const loop = (R1, R2, a, p = "") => { const w = Math.asin((R2 - R1) / a), n = [-Math.sin(w), Math.cos(w)], at = (c, R, s) => [c + R * n[0], s * R * n[1]]; return [arc(`${p}a`, [0, 0], R1, PI / 2 + w, PI), arc(`${p}b`, [0, 0], R1, PI, 1.5 * PI - w), line(`${p}c`, at(0, R1, -1), at(a, R2, -1)), arc(`${p}d`, [a, 0], R2, -PI / 2 - w, PI / 2 + w), line(`${p}e`, at(a, R2, 1), at(0, R1, 1))]; };
const flatBelt = (b, t, d, a, L) => ({ key: "belt", name: `Düz kayış ${b}×${num(t)}, boy ${Math.round(L)}`, mat: "NBR kauçuk (70 Shore A)", text: "Polyamid çekirdekli", std: "Düz kayış, sonsuz", build: (m) => m.add("body", "extrude", "Düz kayış", { sketch: m.sketch("sk", "Kayış taslağı", YZ(), [...loop(d[0] / 2 + t, d[1] / 2 + t, a, "o"), ...loop(d[0] / 2 + 0.02, d[1] / 2 + 0.02, a, "i")]), op: "new", h: b }) });
const HIGH = { SPZ: 8, SPA: 10, SPB: 13, SPC: 18 };
const veeBelt = (o) => ({ key: "belt", name: `V kayış ${o.pr} ${Math.round(o.Lb)}`, mat: "NBR kauçuk (70 Shore A)", text: "Aynı takımdan seçilmiş", std: `DIN 7753 ${o.pr} ${Math.round(o.Lb)}`, build: (m) => {
  const R = o.d[0] / 2, up = o.ha - 0.5, low = HIGH[o.pr] - up, half = (v) => o.w / 2 - 0.15 + v * Math.tan(rad(v > 0 ? 17 : 19)), P = [[-half(up), -R - up], [half(up), -R - up], [half(-low), -R + low], [-half(-low), -R + low]];
  m.add("body", "sweep", "V kayış", { path: m.sketch("way", "Kayış yolu", YZ(), loop(R, o.d[1] / 2, o.a)), sketch: m.sketch("sk", "Kayış kesiti", { std: "XY", d: 0 }, outline(corners(P))), op: "new", frenet: 0 });
} });
function pair(name, a, B, parts, bores, L, belts, more = {}) {
  const q = set(name), A = [0, a].map((y, i) => place([-(L[i] - B) / 2, y, 0])); parts.forEach((p, i) => { q.add(p, A[i]); shaftUnder(q, `s${i}`, bores[i], L[i], A[i], i ? "Döndürülen mil ucu" : "Döndüren mil ucu"); });
  belts.forEach(([b, ...x]) => q.add(b, ...x.map((v) => place([v, 0, 0]))));
  q.asm = asmSpec(q, { views: [{ ...SECTION, whole: ["s0", "s1"] }, { ...LEFT, hidden: false }, ISO], dims: [{ v: "left", k: "h", a: [-a, 0], b: [0, 0], side: -1, tol: "±1" }], notes: ["Kasnak kanalları veya yüzleri bir cetvelle aynı hizaya getirilir: en çok 2 mm / m", "Eksen aralığı kayış takmak ve germek için ayarlanabilir olmalı: −%2 / +%3", "Kayış ve kasnaklar koruyucu ile kapatılır (ISO 14120)"], ...more }); return q;
}
const CROWN = [[112, 0.3], [140, 0.4], [180, 0.5], [224, 0.6], [280, 0.8], [500, 1], [710, 1.2], [1000, 1.5], [9999, 2]]; // ISO 22
export function flat(v, o) {
  const crown = (d) => CROWN.find((r) => d <= r[0])[1], L = o.bore.map((b) => hubLen(o.B, b));
  const P = o.d.map((d, i) => { const h = crown(d), Rc = (o.B ** 2 / 4 + h * h) / (2 * h), w = Math.asin(o.B / 2 / Rc); return wheelPart({ key: `p${i}`, name: i ? "Döndürülen kasnak" : "Döndüren kasnak", bore: o.bore[i], holes: 4, inside: d / 2 - roundUp(0.02 * d + 5, 1), rim: [{ L: o.B, d, fit: "h9", prof: (x) => [{ p: [x, d / 2 - h], arc: [[x + o.B / 2, d / 2 - Rc], Rc, PI / 2 - w, PI / 2 + w] }, [x + o.B, d / 2 - h]] }], notes: [`Taç yüksekliği ${num(h)} mm (ISO 22), yüzey Ra 1,6`], rough: [{ v: "front", p: [L[i] / 2 + o.B * 0.2, d / 2 - 0.1], a: "Ra 1,6" }] }); });
  return pair("Düz kayış tahriki", o.a, o.B, P, o.bore, L, o.way === "cross" ? [] : [[flatBelt(o.b, o.t, o.d, o.a, o.Lb), (o.B - o.b) / 2]], { table: [["Kayış", `${o.b} × ${num(o.t)}, boy ${Math.round(o.Lb)}`], ["Eksen aralığı", `${num(o.a)} mm`]] });
}
export function vbelt(v, o) {
  const L = o.bore.map((b) => hubLen(o.B, b)), P = o.d.map((dd, i) => { const al = dd < 120 && o.pr === "SPA" ? 34 : dd < 80 && o.pr === "SPZ" ? 34 : dd < 190 && o.pr === "SPB" ? 34 : dd < 315 && o.pr === "SPC" ? 34 : 38; return wheelPart({ key: `p${i}`, name: `${i ? "Büyük" : "Küçük"} V kasnak ${o.pr}`, bore: o.bore[i], holes: 4, inside: dd / 2 - o.hd - roundUp(0.6 * o.hd + 2, 1), rim: [{ L: o.B, d: dd + 2 * o.ha, fit: "h11", prof: veeRim({ dd, z: o.z, e: o.e, f: o.f, w: o.w, ha: o.ha, hd: o.hd, al }) }], notes: ["Kanal yan yüzleri Ra 1,6, kanal salgısı en çok 0,1"], table: [["Profil", o.pr], ["Datum çapı", `Ø${num(dd)}`], ["Kanal sayısı", String(o.z)], ["Kanal aralığı", `${num(o.e)} ±0,3`], ["Kanal genişliği (datum)", num(o.w)], ["Datum altı derinlik", `${o.hd} (en az)`], ["Kanal açısı", `${al}° ±0,5°`]] }); });
  return pair("V kayış tahriki", o.a, o.B, P, o.bore, L, [[veeBelt(o), ...Array.from({ length: o.z }, (_, i) => o.f + i * o.e)]], { table: [["Kayış", `${o.z} adet ${o.pr} ${Math.round(o.Lb)}`], ["Eksen aralığı", `${num(o.a)} mm`]] });
}
export function steppulley(v, o) {
  const B = o.b * o.pairs.length, L = o.bore.map((b) => hubLen(B, b));
  const P = [0, 1].map((i) => wheelPart({ key: `p${i}`, name: i ? "Döndürülen kademeli kasnak" : "Döndüren kademeli kasnak", bore: o.bore[i], inside: 0, rim: o.pairs.map((p) => ({ L: o.b, d: +p[i].toFixed(2), fit: "h9" })), notes: ["Kademe yüzeyleri Ra 1,6"] }));
  const d = o.pairs[0], b = Math.max(10, Math.floor(o.b * 0.85)); return pair("Kademeli kasnak", o.a, B, P, o.bore, L, o.way === "cross" ? [] : [[flatBelt(b, 4, d, o.a, o.Lb), (o.b - b) / 2]], { table: [["Kayış boyu", `${Math.round(o.Lb)} mm`], ["Kademe sayısı", String(o.pairs.length)]] });
}
export function flywheel(v, o) {
  const q = set("Volan"), D = o.D + o.h, Lh = hubLen(o.b, o.d), hang = o.h >= 40 ? 16 : 0;
  q.add(wheelPart({ key: "wheel", name: "Volan", bore: o.d, holes: 6, inside: o.D / 2 - o.h / 2, tw: Math.max(15, roundUp(0.25 * o.b, 1)), rim: [{ L: o.b, d: D, fit: "h11" }], notes: ["Döküm kabuğu altında gözenek olmamalı; jant ultrasonla denetlenir"], ...(hang ? { taps: [{ n: 2, pcd: o.D, M: hang, depth: 32, side: 1 }] } : {}) }), M0);
  shaftUnder(q, "s0", o.d, Lh, M0, "Mil ucu"); q.asm = asmSpec(q, { whole: ["s0"], dims: [{ v: "front", k: "v", a: [0, -D / 2], b: [0, D / 2], side: -1, pre: "Ø" }], fits: [{ v: "front", a: [Lh * 0.7, -o.d / 2], b: [Lh * 0.7, o.d / 2], text: `Ø${o.d} H7/k6` }], notes: ["Volan sac koruyucu içinde çalışır (ISO 14120)", ...(hang ? [`Kaldırma için 2× M${hang} halkalı cıvata (DIN 580), çalışmadan önce sökülür`] : [])] }); return q;
}

// ---------- couplings ----------
const GRUB = (d) => (d < 22 ? 5 : d < 31 ? 6 : d < 46 ? 8 : d < 66 ? 10 : 12), GL = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40];
// A set screw through the wall of a hub onto the key: the thread, what the drawing says of it, and the screw itself. x: along the axis
const grubTap = (x, dh, d) => ({ dims: (Array.isArray(x) ? x : [x]).map((p) => ({ v: "front", k: "h", a: [0, dh / 2], b: [p, dh / 2], side: 1 })), extra: (m, body) => tapHole(m, "grub", { std: "XY", d: dh / 2 }, (Array.isArray(x) ? x : [x]).map((p) => [p, 0]), GRUB(d), body, { depth: +((dh - d) / 2).toFixed(2) }), words: [{ v: "front", p: [Array.isArray(x) ? x[0] : x, dh / 2], text: `${Array.isArray(x) ? `${x.length}×` : ""}M${GRUB(d)}-6H, kamanın üstüne` }] });
function grub(q, d, dh, M, ...X) { const k = keyFor(d), room = dh / 2 - (d / 2 + k.h - k.t1), l = [...GL].reverse().find((g) => g <= room - 0.5); if (!l) throw new Error("Göbek et kalınlığı tespit vidası için ince; göbek dış çapını büyütün"); const z = d / 2 + k.h - k.t1 + l; put(q, setScrew(`grub${l}`, GRUB(d), l), M, ...X.map((x) => place([x, 0, z], [0, 0, -1], [0, 1, 0], [1, 0, 0]))); }
// The shaft that is joined: its end at x = 0, the hub covers L of it
function joined(q, key, d, L, M) { const seg = [seat(d, L, { fit: "k6", key: 1 }), seat(d, roundUp(0.8 * d, 5), { fit: "k6" })]; q.add({ ...shaftPart({ key, name: `Mil ucu Ø${num(d)}`, seg, bearings: [0, 0] }), std: "Bağlanan mil" }, M); keyOn(q, `${key}key`, seg, 0, [M]); }
const HUB = { mat: "C45 çelik", text: "C45", keyed: true };
function halves(q, o, { t1, t2, gap, L1, L2, h1, h2, ds = 0 }) {
  const { d, D, dh } = o, rise = ds ? 3 : 0, deep = ds ? 4 : 0, x1 = (L1 - t1) / 2, x2 = L2 - (L2 - t2) / 2;
  q.add(discPart({ ...HUB, key: "h1", name: "Kaplin yarısı 1", bore: [{ L: L1 + rise, d, fit: "H7" }], S: [{ L: L1 - t1, d: dh }, { L: t1, d: D, fit: "h8" }, ...(ds ? [{ L: rise, d: ds, fit: "g6" }] : [])], holes: h1, ...grubTap(x1, dh, d) }), place([-L1, 0, 0]));
  q.add(discPart({ ...HUB, key: "h2", name: "Kaplin yarısı 2", bore: [...(ds ? [{ L: deep, d: ds, fit: "H7" }] : []), { L: L2 - deep, d, fit: "H7" }], S: [{ L: t2, d: D, fit: "h8" }, { L: L2 - t2, d: dh }], holes: h2, ...grubTap(x2, dh, d) }), place([gap, 0, 0]));
  joined(q, "s1", d, L1 - 1, back(-1)); joined(q, "s2", d, L2 - deep - 1, place([gap + deep + 1, 0, 0])); grub(q, d, dh, M0, x1 - L1, gap + x2);
}
const ringOf = (z, Db) => around({ n: z, pcd: Db }), H7K6 = (x, d) => ({ v: "front", a: [x, -d / 2], b: [x, d / 2], text: `Ø${num(d)} H7/k6` });
export function flange(v, o) {
  const q = set("Flanşlı kaplin"), M = o.bolt.d, L = Math.max(o.L, o.t + 25), hole = o.fitted ? M + 1 : clear(M), ds = 2 * Math.floor((o.dh + 0.6 * (o.Db - hole - o.dh)) / 2), h = { n: o.z, pcd: o.Db, d: hole, fit: o.fitted ? "H7" : undefined };
  if (o.Db - SCREWS[M][3] < o.dh + 2) throw new Error("Cıvata pulları göbeğe değiyor; cıvata dairesini büyütün");
  halves(q, o, { t1: o.t, t2: o.t, gap: 0, L1: L, L2: L, h1: h, h2: h, ds: ds > o.dh ? ds : 0 }); q.add(through("bolt", M, 2 * o.t, { cls: o.cls, washers: o.fitted ? 1 : 2, fit: o.fitted ? 1 : 0 }), ...ringOf(o.z, o.Db).map(([y, z]) => place([-o.t, y, z])));
  q.asm = asmSpec(q, { whole: ["bolt", "s1", "s2"], dims: [{ v: "front", k: "h", a: [-L, -o.dh / 2], b: [L, -o.dh / 2], side: -1 }, { v: "front", k: "v", a: [0, -o.D / 2], b: [0, o.D / 2], side: -1, pre: "Ø" }], fits: [H7K6(L * 0.8, o.d)], notes: [...(o.fitted ? [`Cıvata delikleri iki yarı birlikte Ø${hole} H7 raybalanır`] : ["Cıvatalar çapraz sırayla, hesaptaki ön gerilmeye sıkılır"]), "Miller arası kaçıklık en çok 0,05 mm"] }); return q;
}
export function pinbush(v, o) {
  const q = set("Pimli elastik kaplin"), M = [24, 20, 16, 12, 10, 8, 6].find((m) => m <= o.dp - 2) || 6, t1 = roundUp(1.2 * o.dp, 2), t2 = o.lb, L1 = Math.max(o.L, t1 + 25), L2 = Math.max(o.L, t2 + 25), e = endOf(o.dp), n = roundUp(nutHigh(M) + 3, 1), P = ringOf(+o.z, o.Db), col = +(o.c - 1.5).toFixed(2);
  if (o.c < 3) throw new Error("Flanş aralığı pim bileziği için en az 3 mm olmalı");
  halves(q, o, { t1, t2, gap: o.c, L1, L2, h1: { n: o.z, pcd: o.Db, d: o.dp, fit: "H7" }, h2: { n: o.z, pcd: o.Db, d: o.Do + 0.5 } });
  const seg = [seat(M, n, { thread: 1, d3: M - 1.2 * (M < 10 ? 1.25 : M < 12 ? 1.5 : M < 16 ? 1.75 : 2), dia: `M${M}-6g` }), seat(o.dp, t1, { fit: "m6" }), seat(o.dp + 6, col), seat(o.dp, o.lb + 2.5, { fit: "h8" })];
  q.add(shaftPart({ key: "pin", name: "Kaplin pimi", text: "C45, ıslah edilmiş", seg, bearings: [1, 1], taps: { right: [e.M, e.deep] } }), ...P.map(([y, z]) => place([-t1 - n, y, z])));
  q.add(nutOn("pinnut", M), ...P.map(([y, z]) => back(-t1, y, z))); const end = col + o.lb + 2.5; q.add(endWasher("pinwasher", e), ...P.map(([y, z]) => place([end, y, z]))); q.add(into("pinscrew", e.M, e.t, e.deep - 2), ...P.map(([y, z]) => back(end + e.t, y, z)));
  q.add({ ...spacer("bush", `Lastik burç ${num(o.Do)}×${num(o.dp)}×${num(o.lb)}`, o.Do, o.dp, o.lb), mat: "NBR kauçuk (70 Shore A)", text: "NBR 80 Shore A", std: "Lastik burç" }, ...P.map(([y, z]) => place([o.c, y, z])));
  q.asm = asmSpec(q, { whole: ["pin", "pinnut", "pinscrew", "s1", "s2"], dims: [{ v: "front", k: "h", a: [-L1, -o.dh / 2], b: [o.c + L2, -o.dh / 2], side: -1 }, { v: "front", k: "h", a: [0, o.D / 2], b: [o.c, o.D / 2], side: 1, tol: "±0,5" }, { v: "front", k: "v", a: [0, -o.D / 2], b: [0, o.D / 2], side: -1, pre: "Ø" }], fits: [H7K6(o.c + L2 * 0.8, o.d)], notes: ["Pim somunları yapıştırıcı ile emniyete alınır", "Miller arası kaçıklık en çok 0,3 mm, açı en çok 0,5°"] }); return q;
}
export function sleeve(v, o) {
  const q = set("Kovan kaplin"), h = o.L / 2, X = [h * 0.3, h * 0.72], at = [...X, ...X.map((x) => o.L - x)].sort((a, b) => a - b);
  q.add(discPart({ ...HUB, key: "sleeve", name: "Kovan", bore: [{ L: o.L, d: o.d, fit: "H7" }], S: [{ L: o.L, d: o.D }], ...grubTap(at, o.D, o.d) }), place([-h, 0, 0])); joined(q, "s1", o.d, h - 1, back(-1)); joined(q, "s2", o.d, h - 1, place([1, 0, 0])); grub(q, o.d, o.D, M0, ...at.map((x) => x - h));
  q.asm = asmSpec(q, { whole: ["s1", "s2"], dims: [], fits: [H7K6(h * 0.85, o.d)], notes: ["Tespit vidaları yapıştırıcı ile emniyete alınır"] }); return q;
}

// ---------- disc springs on a guide bolt ----------
const PLAY = [[16, 0.2], [20, 0.3], [26, 0.4], [31.5, 0.5], [50, 0.6], [80, 0.8], [140, 1], [999, 1.6]]; // DIN EN 16984: guide thinner than the hole
export function disc(v, o) {
  const q = set("Disk yay paketi"), H = o.t + o.h0, one = H + (o.np - 1) * o.t, x1 = o.ns * one, g = +(o.Di - PLAY.find((p) => o.Di <= p[0])[1]).toFixed(1), M = [48, 42, 36, 30, 24, 20, 16, 12, 10, 8, 6].find((m) => m <= g - 1.5); if (!M) throw new Error("Disk yayın deliği kılavuz cıvatası için çok küçük");
  const p = (key, dir) => ({ key, name: `Disk yay ${num(o.De)}×${num(o.Di)}×${num(o.t)}`, mat: "Çelik", text: "51CrV4", std: "DIN EN 16983", build: (m) => m.add("body", "revolve", "Disk yay", { sketch: m.sketch("sk", "Disk kesiti", { std: "XY", d: 0 }, [...outline(corners(dir > 0 ? [[0, o.De / 2], [o.h0, o.Di / 2], [H, o.Di / 2], [o.t, o.De / 2]] : [[H, o.De / 2], [H - o.h0, o.Di / 2], [0, o.Di / 2], [H - o.t, o.De / 2]])), ax(-2, H + 2)]), angle: 360, op: "new" }) }), A = [], B = [];
  for (let s = 0; s < o.ns; s++) for (let i = 0; i < o.np; i++) (s % 2 ? B : A).push(place([s * one + i * o.t, 0, 0]));
  const tw = Math.max(5, roundUp(1.5 * o.t, 1)), wide = roundUp(o.De + 4, 2), hh = Math.max(8, roundUp(0.5 * M, 1)), end = roundUp(2 * SCREWS[M][2] + 4, 1);
  q.add(p("a", 1), ...A); if (B.length) q.add(p("b", -1), ...B);
  // the ground washers take the edges of the outer discs; the smooth part ends below the upper one, so that the nut can press the pack
  const smooth = +(x1 + tw - o.h0 * o.ns * 0.75).toFixed(2), seg = [seat(roundUp(1.4 * g, 2), hh), seat(g, smooth + tw, { fit: "h9" }), seat(M, +(x1 + tw - smooth + end).toFixed(2), { thread: 1, d3: M - 1.2 * Math.max(1, M / 7), dia: `M${M}-6g` })];
  q.add(shaftPart({ key: "guide", name: "Kılavuz cıvatası", text: "C45, yüzey 55 HRC", seg, bearings: [1, 1] }), place([-tw - hh, 0, 0]));
  q.add(spacer("washer", "Baskı pulu", wide, +(o.Di + 0.3).toFixed(1), tw), place([-tw, 0, 0]), place([x1, 0, 0])); q.parts.at(-1).spec.notes.push("C45, 55 HRC, iki yüz taşlanır Ra 0,8"); q.add(nutOn("nut", M), place([x1 + tw, 0, 0]));
  q.asm = asmSpec(q, { whole: ["guide", "nut"], views: OPEN.map((w, i) => (i ? w : { ...SECTION, whole: ["guide", "nut"] })), dims: [{ v: "front", k: "h", a: [0, -o.De / 2], b: [x1, -o.De / 2], side: -1 }, { v: "front", k: "v", a: [0, -o.De / 2], b: [0, o.De / 2], side: -1, pre: "Ø" }], notes: ["Diskler MoS2 gresi ile yağlanır", "Yaylar düzleşene kadar sıkılmaz: en çok 0,75·h0"] }); return q;
}

// ---------- plain bearing in its block ----------
export function plain(v, o) {
  const q = set("Kaymalı yatak"), { d, Do, B } = o, wall = Math.max(12, roundUp(0.25 * Do, 1)), R = Do / 2 + wall, Mf = d < 40 ? 12 : d < 70 ? 16 : 20, ft = roundUp(1.3 * Mf, 1), W = roundUp(R + SCREWS[Mf][3] + 14, 5), high = roundUp(R + 8, 1), oil = Math.max(4, roundUp(0.08 * d, 1)), k = R * 0.41, gl = B - 2 * Math.max(4, roundUp(0.1 * B, 1)), r = d / 2 + Math.max(1, 0.03 * d);
  q.add(discPart({ key: "bush", name: "Yatak burcu", mat: "Pirinç", text: "CuSn8P", bore: [{ L: B, d, fit: "F7" }], S: [{ L: B, d: Do, fit: "s6" }], faces: false, rough: [{ v: "front", p: [B * 0.3, Do / 2], a: "Ra 1,6" }], notes: ["Kayma yüzeyi Ra 0,8", "İç çap ağızları 1×45°, dış çap girişi 2×15° pahlı"], words: [{ v: "front", p: [B / 2, Do / 2], text: `Yağ deliği Ø${oil}` }, { v: "front", p: [B / 2 + gl * 0.3, d / 2], text: `Yağ kanalı ${oil}×${num(r - d / 2, 1)}, boy ${gl}, kenarları yuvarlak` }],
    extra: (m, body) => { m.add("oil", "extrude", "Yağ deliği", { sketch: m.sketch("oilsk", "Yağ deliği taslağı", { std: "XY", d: 0 }, [circle("c", [B / 2, 0], oil / 2)]), op: "cut", h: Do, flip: 1, target: body }); m.add("way", "extrude", "Yağ kanalı", { sketch: m.sketch("waysk", "Yağ kanalı taslağı", { std: "XY", d: 0 }, outline(corners(box4((B - gl) / 2, -oil / 2, (B + gl) / 2, oil / 2)))), op: "cut", h: r, flip: 1, target: body }); } }), M0);
  const P = [[-W, -high], [W, -high], [W, -high + ft, 6], [R, -high + ft, 8], [R, k], [k, R], [-k, R], [-R, k], [-R, -high + ft, 8], [-W, -high + ft, 6]], y = W - SCREWS[Mf][3] / 2 - 5;
  q.add(platePart({ key: "block", name: "Yatak gövdesi", t: B, P, holes: [{ x: 0, y: 0, d: Do, fit: "H7", main: 1 }], tolT: "±0,1", mat: "Dökme demir", text: "EN-GJL-250", notes: ["Oturma yüzü Ra 1,6, delik eksenine paralel"], dims: [{ v: "front", k: "h", a: [-y, -high], b: [y, -high], side: -1 }, { v: "front", k: "v", a: [W, -high], b: [W, -high + ft], side: 1 }], words: [{ v: "front", p: [y, -high + ft], text: `2×Ø${clear(Mf)}, kalınlığın ortasında` }, { v: "front", p: [0, R], text: "M10×1-6H, burç deliğine kadar" }],
    extra: (m, body) => { m.add("feet", "extrude", "Bağlama delikleri", { sketch: m.sketch("feetsk", "Bağlama delikleri taslağı", { std: "XZ", d: high }, [-1, 1].map((s) => circle(`c${s + 1}`, [s * y, B / 2], clear(Mf) / 2))), op: "cut", h: ft, target: body }); tapHole(m, "nipple", { std: "XZ", d: -R }, [[0, B / 2]], "10×1", body, { depth: +(R - Do / 2).toFixed(2), flip: true }); } }), place([0, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]));
  q.add({ ...plugPart("nipple", "Gresörlük", "10×1", 8), std: "DIN 71412 A M10×1" }, place([B / 2, 0, R], [0, 0, -1], [0, 1, 0], [1, 0, 0]));
  q.add({ ...shaftPart({ key: "shaft", name: `Muylu Ø${num(d)}`, seg: [seat(d, B + 2 * roundUp(0.6 * d, 5), { fit: "f7" })], bearings: [0, 0] }), std: "Bağlanan mil" }, place([-roundUp(0.6 * d, 5), 0, 0]));
  q.asm = asmSpec(q, { whole: ["shaft", "nipple"], dims: [{ v: "left", k: "h", a: [-W, -high], b: [W, -high], side: -1 }, { v: "left", k: "v", a: [-W, -high], b: [0, 0], side: -1, tol: "±0,1" }], fits: [{ v: "front", a: [B * 0.8, -Do / 2], b: [B * 0.8, Do / 2], text: `Ø${num(Do)} H7/s6` }, { v: "front", a: [B * 0.2, -d / 2], b: [B * 0.2, d / 2], text: `Ø${num(d)} H8/f7` }], notes: ["Burç preslendikten sonra iç çap H8 raybalanır"] }); return q;
}
export const HUBS = { flat, vbelt, steppulley, flywheel, flange, pinbush, sleeve, disc, plain };
