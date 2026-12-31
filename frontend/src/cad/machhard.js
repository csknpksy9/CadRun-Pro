// Small standard parts that hold a machine together: retaining rings, screws of standard lengths with washers, lock plates, covers,
// sheave bearings, rope sockets. All are turned or stand along X, so that machhoist.js and machasm.js only have to place them.
// Sizes: DIN 471/472, ISO 4014/4017/4762/7089/4032, DIN 15058, EN 13411-6 and the crane sheave bearings of makers' lists.
import { arc, at2, circle, corners, line, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { threadData } from "./threads";
import { box4, discPart } from "./machparts";

const PI = Math.PI, YZ = (d = 0) => ({ std: "YZ", d }), num = (v, n = 2) => String(+v.toFixed(n)).replace(".", ",");
const rows = (s) => s.split("|").map((r) => r.split(" ").map(Number));
// ---------- retaining rings: size, diameter in the groove, thickness ----------
const SHAFT = rows("20 19 1.2|22 21 1.2|25 23.9 1.2|28 26.6 1.5|30 28.6 1.5|32 30.3 1.5|35 33 1.5|38 36 1.75|40 37.5 1.75|45 42.5 1.75|48 45.5 1.75|50 47 2|55 52 2|60 57 2|65 62 2.5|68 65 2.5|70 67 2.5|75 72 2.5|80 76.5 2.5|85 81.5 3|90 86.5 3|95 91.5 3|100 96.5 3|105 101 4|110 106 4|115 111 4|120 116 4|125 121 4|130 126 4|135 131 4|140 136 4|145 141 4|150 145 4|155 150 4|160 155 4|165 160 4|170 165 4|175 170 4|180 175 4|185 180 4|190 185 4|195 190 4|200 195 4");
const BORE = rows("26 27.2 1.2|28 29.4 1.2|30 31.4 1.2|32 33.7 1.2|35 37 1.5|37 39 1.5|40 42.5 1.75|42 44.5 1.75|47 49.5 1.75|50 53 2|52 55 2|55 58 2|62 65 2|65 68 2.5|68 71 2.5|72 75 2.5|75 78 2.5|80 83.5 2.5|85 88.5 3|90 93.5 3|95 98.5 3|100 103.5 3|110 114 4|115 119 4|120 124 4|125 129 4|130 134 4|140 144 4|150 155 4|160 165 4|170 175 4|180 185 4|190 195 4|200 205 4");
const SLOT = { 1: 1.1, 1.2: 1.3, 1.5: 1.6, 1.75: 1.85, 2: 2.15, 2.5: 2.65, 3: 3.15, 4: 4.15 };
const ringRow = (T, d) => { const r = T.find((q) => q[0] === d); if (!r) throw new Error(`Ø${d} için standart segman yok`); return { d, d2: r[1], s: r[2], m: SLOT[r[2]], b: Math.max(2.5, 0.062 * d + 2.6) }; };
export const shaftRing = (d) => ringRow(SHAFT, d), boreRing = (d) => ringRow(BORE, d), hasRing = (d) => SHAFT.some((q) => q[0] === d);
// An open ring from r0 to r1, s thick from x = 0
const openRing = (key, name, std, r0, r1, s, gap) => ({ key, name, mat: "Çelik", text: "Yay çeliği", std, build: (m) => m.add("body", "extrude", name, { sketch: m.sketch("sk", "Segman taslağı", YZ(), [arc("o", [0, 0], r1, -PI / 2 + gap, 1.5 * PI - gap), line("a", at2(r1, 1.5 * PI - gap), at2(r0, 1.5 * PI - gap)), arc("i", [0, 0], r0, -PI / 2 + gap, 1.5 * PI - gap), line("b", at2(r0, -PI / 2 + gap), at2(r1, -PI / 2 + gap))]), op: "new", h: s }) });
export const ringOn = (key, r, inside = r.d2) => openRing(key, `Segman ${r.d}×${num(r.s)}`, `DIN 471 ${r.d}×${num(r.s)}`, inside / 2, inside / 2 + r.b, r.s, 0.22);
export const ringIn = (key, r) => openRing(key, `İç segman ${r.d}×${num(r.s)}`, `DIN 472 ${r.d}×${num(r.s)}`, r.d2 / 2 - r.b, r.d2 / 2, r.s, 0.22);

// ---------- screws ----------
// across flats, head, nut, washer: outer diameter and thickness, clearance hole (ISO 273 medium), socket head: diameter, key
export const SCREWS = { 6: [10, 4, 5.2, 12, 1.6, 6.6, 10, 5], 8: [13, 5.3, 6.8, 16, 1.6, 9, 13, 6], 10: [16, 6.4, 8.4, 20, 2, 11, 16, 8], 12: [18, 7.5, 10.8, 24, 2.5, 13.5, 18, 10], 16: [24, 10, 14.8, 30, 3, 17.5, 24, 14], 20: [30, 12.5, 18, 37, 3, 22, 30, 17], 24: [36, 15, 21.5, 44, 4, 26, 36, 19], 30: [46, 18.7, 25.6, 56, 4, 33, 45, 22], 36: [55, 22.5, 31, 66, 5, 39, 54, 27], 42: [65, 26, 34, 78, 8, 45, 63, 32], 48: [75, 30, 38, 92, 8, 52, 72, 36] };
export const clear = (M) => SCREWS[M][5], pitchOf = (M) => threadData(`M${M}`).P;
const LENGTHS = [12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 380, 400, 420, 440, 460, 480, 500];
export const boltLen = (need) => LENGTHS.find((l) => l >= need - 1e-6) || roundUp(need, 20);
const hex = (s) => outline(corners(Array.from({ length: 6 }, (_, i) => at2(s / Math.sqrt(3), (i * PI) / 3))));
const disc = (m, role, name, x, D, h, op, target, hole) => m.add(role, "extrude", name, { sketch: m.sketch(`${role}sk`, `${name} taslağı`, YZ(x), [circle("c", [0, 0], D / 2), ...(hole ? [circle("i", [0, 0], hole / 2)] : [])]), op, h, ...(target ? { target } : {}) });
// A hexagon bolt through what is clamped from x = 0 to `clamp`, a washer on both sides and a nut.
// taper: slope of the face under the nut towards +Y (flange of a channel): a wedge washer DIN 434 instead of the second one
export function through(key, M, clamp, { cls = "8.8", washers = 2, taper = 0, fit = 0 } = {}) {
  const [s, k, n, D, h, dh] = SCREWS[M], wide = taper ? (M < 16 ? roundUp(2.1 * M, 2) : 2 * M) : 0, a = washers && !fit ? h : 0, b = taper ? Math.ceil(Math.abs(taper) * (wide / 2) + 3.5) : washers > 1 || (fit && washers) ? h : 0, l = boltLen(a + clamp + b + n + 2 * pitchOf(M));
  return { key, name: `${fit ? "Pasolu cıvata" : "Cıvata"} M${M}×${l}, somun${washers ? `, ${taper ? "düz ve eğik pul" : `${washers} pul`}` : ""}`, mat: "Çelik", text: `Çelik ${cls}`, std: `${fit ? "DIN 609" : "ISO 4014"} / ISO 4032${washers ? " / ISO 7089" : ""}${taper ? " / DIN 434" : ""}`, fix: { M, l, clamp, nut: l - a - clamp - b },
    build: (m) => {
      const body = disc(m, "body", `Cıvata M${M}`, -a, M, l, "new"); m.add("head", "extrude", "Cıvata başı", { sketch: m.sketch("hsk", "Baş taslağı", YZ(-a), hex(s)), op: "add", h: k, flip: 1, target: body });
      if (fit) disc(m, "shank", "Paso", 0, M + 1, clamp - 2, "add", body);
      if (a) disc(m, "w1", "Pul", -a, D, a, "new", null, dh);
      if (taper) { const e = wide / 2, w = m.add("w2", "extrude", "Eğik pul", { sketch: m.sketch("w2sk", "Eğik pul taslağı", { std: "XY", d: 0 }, outline(corners([[clamp - taper * e, -e], [clamp + b, -e], [clamp + b, e], [clamp + taper * e, e]]))), op: "new", end: "sym", h: wide }); disc(m, "w2h", "Pul deliği", clamp + b, dh, b + 5, "cut", w); }
      else if (b) disc(m, "w2", "Pul", clamp, D, b, "new", null, dh);
      m.add("nut", "extrude", `Somun M${M}`, { sketch: m.sketch("nsk", "Somun taslağı", YZ(clamp + b), [...hex(s), circle("c", [0, 0], M / 2 + 0.01)]), op: "new", h: n });
    } };
}
// A screw into a threaded hole behind the clamped thickness; `deep` is the length of the thread it may use.
// head: "hex" with a washer, "cap" (socket head), "sunk" (countersunk, its head lies in the clamped part)
export function into(key, M, clamp, deep, { head = "hex", cls = "8.8", washer = head === "hex" } = {}) {
  const [s, k, , D, h, dh, dk, sw] = SCREWS[M], a = washer ? h : 0, l = [...LENGTHS].reverse().find((q) => q <= a + clamp + deep - 0.5) || 12, grip = l - a - clamp, std = { hex: "ISO 4017", cap: "ISO 4762", sunk: "ISO 10642" }[head];
  if (grip < 0.75 * M) throw new Error(`M${M} cıvata ${num(clamp)} mm parçada yeterince tutunmuyor`);
  return { key, name: `Cıvata M${M}×${l}${washer ? " ve pul" : ""}`, mat: "Çelik", text: `Çelik ${cls}`, std: `${std}${washer ? " / ISO 7089" : ""}`, fix: { M, l, clamp, tap: grip },
    build: (m) => {
      const body = disc(m, "body", `Cıvata M${M}`, -a, M, l, "new");
      if (head === "hex") m.add("head", "extrude", "Cıvata başı", { sketch: m.sketch("hsk", "Baş taslağı", YZ(-a), hex(s)), op: "add", h: k, flip: 1, target: body });
      else if (head === "cap") { m.add("head", "extrude", "Cıvata başı", { sketch: m.sketch("hsk", "Baş taslağı", YZ(-a), [circle("c", [0, 0], dk / 2)]), op: "add", h: M, flip: 1, target: body }); m.add("key", "extrude", "Anahtar yuvası", { sketch: m.sketch("ksk", "Anahtar yuvası taslağı", YZ(-a - M), hex(sw)), op: "cut", end: "sym", h: M, target: body }); }
      else m.add("head", "revolve", "Havşa baş", { sketch: m.sketch("hsk", "Havşa baş kesiti", { std: "XY", d: 0 }, [...outline(corners([[0, 0], [0, M], [M / 2, M / 2], [M / 2, 0]])), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-5, 0], p2: [M, 0] }]), angle: 360, op: "add", target: body });
      if (a) disc(m, "w1", "Pul", -a, D, a, "new", null, dh);
    } };
}
// A headless set screw with a flat point, from x = 0 inwards
export const setScrew = (key, M, l) => ({ key, name: `Tespit vidası M${M}×${l}`, mat: "Çelik", text: "Çelik 45H", std: "ISO 4026", fix: { M, l, set: 1 }, build: (m) => { const b = disc(m, "body", `Tespit vidası M${M}`, 0, M, l, "new"); m.add("key", "extrude", "Anahtar yuvası", { sketch: m.sketch("ksk", "Anahtar yuvası", YZ(0), hex(M / 2)), op: "cut", end: "sym", h: Math.min(M, l * 0.8), target: b }); } });

// ---------- lock plate of a pin, DIN 15058: greatest pin, a × b, length, distance of the holes, hole, screw, depth of the slot ----------
const LOCKS = [[28, 20, 5, 60, 36, 9, 8, 4], [44, 25, 6, 80, 50, 11, 10, 5], [68, 30, 8, 100, 70, 13, 12, 7], [105, 40, 10, 140, 100, 17, 16, 10], [170, 50, 12, 190, 140, 21, 20, 14], [260, 60, 16, 250, 200, 25, 24, 18]];
export function lockOf(d) { const [, a, b, L, c, dh, M, f] = LOCKS.find((r) => d <= r[0]); return { a, b, L, c, dh, M, f, z: d / 2 - f + a / 2 }; }
// Its middle at the origin, lying on the plane x = 0, long side along Y
export const lockPart = (key, k) => ({ key, name: `Pim kilidi ${k.a}×${k.b}`, mat: "Çelik", text: "S235", std: `DIN 15058 ${k.a}×${k.b}`, build: (m) => m.add("body", "extrude", "Pim kilidi", { sketch: m.sketch("sk", "Pim kilidi taslağı", YZ(), [...outline(corners(box4(-k.L / 2, -k.a / 2, k.L / 2, k.a / 2))), ...[-1, 1].map((i) => circle(`c${i + 1}`, [(i * k.c) / 2, 0], k.dh / 2))]), op: "new", h: k.b }) });

// ---------- plain rings, washers at the end of a shaft ----------
export const tube = (key, name, D, di, L, o = {}) => ({ ...discPart({ key, name, bore: [{ L, d: di }], S: [{ L, d: D }], faces: false, ...o }) });
export const spacer = (key, name, D, di, L, fit) => discPart({ key, name, bore: [{ L, d: di, fit }], S: [{ L, d: D, tolL: "h9" }], faces: false });
// The washer that holds a hub on the end of a shaft d, with the screw it needs
export const endOf = (d) => { const M = d < 22 ? 6 : d < 31 ? 8 : d < 39 ? 10 : d < 51 ? 12 : d < 86 ? 16 : 20; return { M, D: roundUp(d + 2.2 * Math.sqrt(d), 5), t: M < 12 ? 6 : M < 20 ? 8 : 10, deep: roundUp(1.8 * M, 1) }; };
export const endWasher = (key, e) => discPart({ key, name: "Mil ucu pulu", bore: [{ L: e.t, d: clear(e.M) }], S: [{ L: e.t, d: e.D }], faces: false });

// ---------- covers of bearings ----------
// D: bore of the housing, od: its outer diameter, e: length of the spigot, open: diameter of the shaft that goes through
export const lidOf = (D, wall = 24) => { const M = D < 60 ? 6 : D < 170 ? 8 : 10; return { M, n: D < 170 ? 4 : 6, pcd: D + wall, od: D + 2 * wall, t: M < 8 ? 8 : 10 }; };
export function lidPart(key, name, D, e, L, open) {
  const dh = clear(L.M), relief = D - Math.max(8, 0.1 * D), t = open ? L.t : L.t + 4; // a closed one leaves room for the end of the shaft
  return discPart({ key, name, bore: L.seal ? [{ L: e, d: relief }, { L: t - L.seal.b, d: L.seal.D - 5 }, { L: L.seal.b, d: L.seal.D, fit: "H8" }] : open ? [{ L: e, d: relief }, { L: t, d: open + 0.6, open: 1 }] : [{ L: e + t - 6, d: relief }], blind: !open, S: [{ L: e, d: D, fit: "h8", tolL: "+0,1/0" }, { L: t, d: L.od }], faces: false, holes: { n: L.n, pcd: L.pcd, d: dh, half: L.n === 4 }, notes: L.seal ? ["Keçe yuvası girişi 1×20° pahlı, kapak altına sıvı conta sürülür"] : open ? ["Mil geçişi gresle doldurulur"] : [] });
}

// ---------- bearings of crane sheaves: d, D, B, C, dynamic and static load kN, groove distance, groove diameter, width of the hub ----------
export const SHEAVEB = rows("40 68 38 37 98 116 32.2 65.8 27|45 75 40 39 117 144 34.2 72.8 29|50 80 40 39 123 158 34.2 77.8 29|55 90 46 45 145 193 40.2 87.4 34|60 95 46 45 152 208 40.2 92.4 34|65 100 46 45 158 224 40.2 97.4 34|70 110 54 53 211 285 48.2 107.1 40|75 115 54 53 220 305 48.2 112.1 40|80 125 60 59 310 430 54.2 122.1 46|85 130 60 59 315 445 54.2 127.1 46|90 140 67 66 375 540 59.2 137 51|95 145 67 66 385 565 59.2 142 51|100 150 67 66 390 585 59.2 147 51|110 170 80 79 470 695 70.2 167 62|120 180 80 79 490 750 71.2 176 63|130 200 95 94 660 1000 83.2 196 75").map(([d, D, B, C, Cr, C0, C1, D1, Ca]) => ({ d, D, B, wide: C, C: Cr, C0, C1, D1, Ca, name: `SL04 50${d < 100 ? `0${d / 5}`.slice(-2) : d / 5}` }));
export const sheaveBearing = (key, b) => ({ key, name: `Makara rulmanı ${b.name}`, mat: "Çelik", text: "Rulman çeliği", std: `${b.name} (iki sıra, tam makaralı, kapaklı)`, build: (m) => {
  const t = (b.D - b.d) / 2, Dw = +(0.42 * t).toFixed(2), dm = (b.D + b.d) / 2, B = b.B, c = (B - b.wide) / 2, r = shaftRing(b.D), w = r.m, g = b.C1 / 2 - w, mid = B / 2, ax = { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-2, 0], p2: [B + 2, 0] }, out = b.D / 2, low = b.D1 / 2, ri = dm / 2 + Dw / 2, rim = (n, name, P) => m.add(n, "revolve", name, { sketch: m.sketch(`${n}sk`, `${name} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), ax]), angle: 360, op: "new" });
  rim("inner", "İç bilezik", [[0, b.d / 2], [B, b.d / 2], [B, dm / 2 - Dw / 2], [0, dm / 2 - Dw / 2]]);
  rim("outer", "Dış bilezik", [[c, ri], [B - c, ri], [B - c, out], [mid + g + w, out], [mid + g + w, low], [mid + g, low], [mid + g, out], [mid - g, out], [mid - g, low], [mid - g - w, low], [mid - g - w, out], [c, out]]);
  const roll = m.add("roll", "extrude", "Makaracık", { sketch: m.sketch("rsk", "Makaracık taslağı", YZ(2), [circle("c", [0, dm / 2], Dw / 2)]), op: "new", h: B - 4 }); m.add("rolls", "circular", "Makaracıklar", { feats: [roll], axis: { axis: "X" }, count: Math.floor((PI * dm) / (1.04 * Dw)) });
} });
// Spherical roller bearings for shafts between two plates: they allow the bores to be out of line
export const ROLLERB = rows("22208 40 80 23 96.5 90|22209 45 85 23 102 98|22210 50 90 23 104 108|22211 55 100 25 125 127|22212 60 110 28 156 166|22213 65 120 31 193 216|22214 70 125 31 208 228|22215 75 130 31 212 240|22216 80 140 33 236 270|22217 85 150 36 285 325|22218 90 160 40 325 375|22219 95 170 43 380 450|22220 100 180 46 425 490|22222 110 200 53 560 640|22224 120 215 58 630 765|22226 130 230 64 735 930|22228 140 250 68 830 1080").map(([name, d, D, B, C, C0]) => ({ name: String(name), d, D, B, C, C0 }));
export const rollerBearing = (key, b) => ({ key, name: `Oynak makaralı rulman ${b.name}`, mat: "Çelik", text: "Rulman çeliği", std: `DIN 635-2 ${b.name}`, build: (m) => {
  const dm = (b.D + b.d) / 2, t = (b.D - b.d) / 2, Dw = 0.5 * t, Rk = dm / 2 + Dw / 2 + 0.2, h = b.B / 2, y0 = Math.sqrt(Rk * Rk - h * h), ax = { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-2, 0], p2: [b.B + 2, 0] }, lr = 0.38 * b.B;
  m.add("outer", "revolve", "Dış bilezik", { sketch: m.sketch("osk", "Dış bilezik kesiti", { std: "XY", d: 0 }, [line("a", [0, y0], [0, b.D / 2]), line("b", [0, b.D / 2], [b.B, b.D / 2]), line("c", [b.B, b.D / 2], [b.B, y0]), arc("d", [h, 0], Rk, Math.atan2(y0, h), Math.atan2(y0, -h)), ax]), angle: 360, op: "new" });
  m.add("inner", "revolve", "İç bilezik", { sketch: m.sketch("isk", "İç bilezik kesiti", { std: "XY", d: 0 }, [...outline(corners([[0, b.d / 2], [b.B, b.d / 2], [b.B, dm / 2 - Dw / 2 - 0.12 * b.B - 0.2], [0, dm / 2 - Dw / 2 - 0.12 * b.B - 0.2]])), ax]), angle: 360, op: "new" });
  const r = Dw / 2 - 0.13 * b.B, roll = m.add("roll", "extrude", "Makaracık", { sketch: m.sketch("rsk", "Makaracık taslağı", YZ(h - lr - 0.5), [circle("c", [0, dm / 2 - 0.06 * b.B], Math.max(1.5, r))]), op: "new", h: 2 * lr + 1 }); m.add("rolls", "circular", "Makaracıklar", { feats: [roll], axis: { axis: "X" }, count: Math.max(8, Math.floor((0.75 * PI * dm) / Dw)) });
} });
// The smallest one from the bore d that carries R N at n turns a minute: rest 1.5 times, h hours with a cubic mean of 0.75
export function rollerFor2(d, R, n, h = 6300) { const life = (b) => ((b.C * 1000) / (0.75 * R)) ** (10 / 3) * (1e6 / (60 * n)), b = ROLLERB.find((q) => q.d >= d && q.C0 * 1000 >= 1.5 * R && life(q) >= h); if (!b) throw new Error("Tambur mili için tablodaki en büyük rulman da yetmiyor; yükü veya tambur çapını küçültün"); return { ...b, h: life(b) }; }

// ---------- wedge socket of a rope end (EN 13411-6): up to rope, jaw, thickness of the fork, pin, width of the eye, length ----------
const SOCKETS = [[8, 12, 4, 12, 37, 150], [11, 15, 6, 16, 48, 190], [14, 20, 8, 18, 58, 230], [17, 23, 10, 22, 70, 260], [20, 26, 12, 25, 82, 300], [24, 32, 14, 30, 98, 360], [28, 38, 17, 36, 115, 420], [32, 44, 19, 42, 132, 480], [40, 54, 24, 52, 164, 600]];
export function socketOf(d) { const [, jaw, s, pin, w, H] = SOCKETS.find((r) => d <= r[0]); return { d, jaw, s, pin, w, H, plate: Math.floor((jaw - 2) / 2) * 2, wide: jaw + 2 * s, reach: H - w / 2 }; }
// Origin: middle of the pin, which lies along X; the rope goes down along -Z
export const socketPart = (key, k) => ({ key, name: `Kamalı halat soketi, halat Ø${k.d}`, mat: "Çelik", text: "Döküm çelik, pimli", std: "EN 13411-6", build: (m) => {
  const W = k.wide, r = k.w / 2, low = -0.46 * k.H, P = [[-r, 0], [-r, low], [-1.15 * r, low - 0.1 * k.H], [-0.45 * k.d - 6, -k.reach], [0.45 * k.d + 6, -k.reach], [1.5 * r, low - 0.12 * k.H], [r, low], [r, 0]];
  const b = m.add("body", "extrude", "Soket gövdesi", { sketch: m.sketch("sk", "Soket taslağı", YZ(), [...P.slice(1).map((p, i) => line(`l${i}`, P[i], p)), arc("a", [0, 0], r, 0, PI)]), op: "new", end: "sym", h: W });
  m.add("jaw", "extrude", "Çatal ağzı", { sketch: m.sketch("jsk", "Çatal ağzı taslağı", YZ(), outline(corners(box4(-8 * r, -1.65 * r, 8 * r, 3 * r)))), op: "cut", end: "sym", h: k.jaw, target: b });
  m.add("way", "extrude", "Halat yolu", { sketch: m.sketch("wsk", "Halat yolu taslağı", { std: "XY", d: -k.reach }, [circle("c", [0, 0], k.d / 2 + 0.5)]), op: "cut", h: k.reach - 1.3 * r, flip: 1, target: b });
  m.add("eye", "extrude", "Pim deliği", { sketch: m.sketch("eyesk", "Pim deliği taslağı", YZ(), [circle("c", [0, 0], k.pin / 2)]), op: "cut", end: "sym", h: 2 * W, target: b });
  disc(m, "pin", "Soket pimi", -W / 2 - 4, k.pin, W + 10, "new");
  [-W / 2 - 4, W / 2 + 2].forEach((x, i) => m.add(`c${i}`, "extrude", "Kopilya pulu", { sketch: m.sketch(`csk${i}`, "Pul taslağı", YZ(x), [circle("c", [0, 0], k.pin * 0.72), circle("i", [0, 0], k.pin / 2)]), op: "new", h: 4 }));
} });

// ---------- shaft seals DIN 3760 ----------
const SEALS = rows("15 30 7|20 35 7|25 40 7|30 47 7|35 50 7|40 55 8|45 60 8|50 65 8|55 70 8|60 75 8|65 85 10|70 90 10|75 95 10|80 100 10|90 110 12");
export const sealOf = (d) => { const r = SEALS.find((q) => q[0] === d); if (!r) throw new Error(`Ø${num(d)} mil için standart keçe yok`); return { d, D: r[1], b: r[2] }; };
export const sealPart = (key, s) => ({ key, name: `Keçe ${s.d}×${s.D}×${s.b}`, mat: "NBR kauçuk (70 Shore A)", text: "NBR", std: `DIN 3760 A ${s.d}×${s.D}×${s.b}`, build: (m) => m.add("body", "extrude", "Keçe", { sketch: m.sketch("sk", "Keçe taslağı", YZ(), [circle("c", [0, 0], s.D / 2), circle("i", [0, 0], s.d / 2)]), op: "new", h: s.b }) });

// ---------- taper roller bearings: d, D, T, B, C, dynamic and static load kN, Y ----------
export const TAPERB = rows("30304 20 52 16.25 15 13 34.1 32.5 2|30205 25 52 16.25 15 13 30.8 33.5 1.6|30305 25 62 18.25 17 15 44.6 43 2|30206 30 62 17.25 16 14 40.2 44 1.6|30306 30 72 20.75 19 16 56.1 56 1.9|30207 35 72 18.25 17 15 51.2 56 1.6|30307 35 80 22.75 21 18 72.1 73.5 1.9|30208 40 80 19.75 18 16 61.6 68 1.6|30308 40 90 25.25 23 20 85.8 95 1.7|30209 45 85 20.75 19 16 66 76.5 1.5|30309 45 100 27.25 25 22 108 120 1.7|30210 50 90 21.75 20 17 76.5 91.5 1.4|30310 50 110 29.25 27 23 125 140 1.7|30211 55 100 22.75 21 18 89.7 106 1.5|30311 55 120 31.5 29 25 142 163 1.7|30212 60 110 23.75 22 19 99 114 1.5|30312 60 130 33.5 31 26 168 196 1.7|30213 65 120 24.75 23 20 114 134 1.5|30313 65 140 36 33 28 194 228 1.7|30214 70 125 26.25 24 21 125 156 1.4|30314 70 150 38 35 30 220 260 1.7|30215 75 130 27.25 25 22 140 176 1.4|30315 75 160 40 37 31 246 290 1.7|30216 80 140 28.25 26 22 151 183 1.4|30316 80 170 42.5 39 33 270 320 1.7|30218 90 160 32.5 30 26 194 245 1.4").map(([name, d, D, T, B, C, Cr, C0, Y]) => ({ name: String(name), d, D, T, B, w: C, C: Cr, C0, Y }));
// With bores from dmin to dmax and an outer ring wider than Dmin: the smallest one that runs h hours, or the one that lasts longest
export function taperFor(dmin, dmax, Fr, Fa, n, { Dmin = 0, h = 10000 } = {}) {
  const L = TAPERB.filter((b) => b.d >= dmin && b.d <= dmax && b.D > Dmin).map((b) => ({ ...b, h: ((b.C * 1000) / Math.max(1, Fa * b.Y > 0.6 * b.Y * Fr ? 0.4 * Fr + b.Y * Fa : Fr)) ** (10 / 3) * (1e6 / (60 * n)) }));
  if (!L.length) throw new Error("Bu mil çapına uyan konik makaralı rulman yok; mil çapını değiştirin");
  return L.sort((a, b) => a.D - b.D || b.d - a.d).find((b) => b.h >= h) || L.reduce((a, b) => (b.h > a.h ? b : a));
}
// The back of its inner ring lies on x = 0, the back of the outer ring on x = T
export const taperPart = (key, b) => ({ key, name: `Konik makaralı rulman ${b.name}`, mat: "Çelik", text: "Rulman çeliği", std: `DIN 720 ${b.name}`, build: (m) => {
  const dm = (b.D + b.d) / 2, t = (b.D - b.d) / 2, w = 0.44 * t, k = Math.tan(0.24), mid = b.B / 2, ax = { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-2, 0], p2: [b.T + 2, 0] }, on = (x, s) => dm / 2 - (x - mid) * k + (s * w) / 2 / Math.cos(0.24);
  const rev = (n, name, P) => m.add(n, "revolve", name, { sketch: m.sketch(`${n}sk`, `${name} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), ax]), angle: 360, op: "new" }), x0 = b.T - b.w;
  rev("inner", "İç bilezik", [[0, b.d / 2], [b.B, b.d / 2], [b.B, on(b.B, -1) - 0.1], [0, on(0, -1) - 0.1]]); rev("outer", "Dış bilezik", [[x0, on(x0, 1) + 0.1], [b.T, on(b.T, 1) + 0.1], [b.T, b.D / 2], [x0, b.D / 2]]);
  const a = 0.14 * b.B, l = 0.7 * b.B, c = Math.cos(0.24), s = Math.sin(0.24), o = [a, dm / 2 - (a - mid) * k], u = [c, -s], v = [s, c], at = (p, q) => [o[0] + u[0] * p + v[0] * q, o[1] + u[1] * p + v[1] * q], roll = m.add("roll", "revolve", "Makaracık", { sketch: m.sketch("rsk", "Makaracık kesiti", { std: "XY", d: 0 }, [...outline(corners([at(0, 0), at(l, 0), at(l, w / 2 - 0.1), at(0, w / 2 - 0.1)])), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: at(-2, 0), p2: at(l + 2, 0) }]), angle: 360, op: "new" });
  m.add("rolls", "circular", "Makaracıklar", { feats: [roll], axis: { axis: "X" }, count: Math.floor((PI * dm) / (1.25 * w)) });
} });

// ---------- screw plugs and breathers: DIN 910, with a sealing ring ----------
export const plugPart = (key, name, M, l = 14) => ({ key, name: `${name} M${M}`, mat: "Çelik", text: "Çelik 5.8", std: `DIN 910 M${M}, bakır pul DIN 7603`, build: (m) => { const d = parseFloat(M), b = disc(m, "body", name, 0, d, l, "new"); m.add("collar", "extrude", "Flanş", { sketch: m.sketch("csk", "Flanş taslağı", YZ(0), [circle("c", [0, 0], 0.7 * d)]), op: "add", h: 4, flip: 1, target: b }); m.add("head", "extrude", "Altı köşe", { sketch: m.sketch("hsk", "Altı köşe taslağı", YZ(-4), hex(d + 1)), op: "add", h: 8, flip: 1, target: b }); } });

// A nut with its washer, from x = 0 on
export const nutOn = (key, M) => { const [s, , n, D, h, dh] = SCREWS[M]; return { key, name: `Somun M${M} ve pul`, mat: "Çelik", text: "Çelik 8", std: "ISO 4032 / ISO 7089", build: (m) => { disc(m, "w", "Pul", 0, D, h, "new", null, dh); m.add("nut", "extrude", `Somun M${M}`, { sketch: m.sketch("nsk", "Somun taslağı", YZ(h), [...hex(s), circle("c", [0, 0], M / 2 + 0.01)]), op: "new", h: n }); } }; };
export const nutHigh = (M) => SCREWS[M][2] + SCREWS[M][4];
