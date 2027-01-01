// The cranes of "Projelerim": bridge crane, monorail, jib, tackle, hoist of a tower crane, pulling winch and the traction sheave of a lift.
// They are put together from the units of machunits.js and the carriages of machcrane.js; all sizes come from machlift.js and machblock.js.
import { circle, corners, outline } from "./machmodel";
import { roundUp } from "./machfields";
import { footOf } from "./machblock";
import { motorSize, shaftFor } from "./machdrive";
import { endCarriages, slewingGear, stub } from "./machcrane";
import { boreRing, clear, endOf, lidOf, ringIn, ringOn, rollerBearing, rollerFor2, SCREWS, shaftRing, socketPart, spacer, through } from "./machhard";
import { asmSpec, onto, OPEN, put, set, shift } from "./machset";
import { drumUnit, gearedPart, hookBlock, hull, innerRing, keyOn, leverPart, lidOn, lidTaps, lockTaps, num, pinOn, ropeOf, ropeRound, RTEXT, seat, shaftEnd, shaped, sheaveSet, tubeUnit } from "./machunits";
import { beamPart, bearingPart, boltPart, box4, cylPart, discPart, place, platePart, shaftPart, TOP, under } from "./machparts";

const flatBar = (key, name, w, h, L, text) => ({ ...beamPart({ key, name, s: { k: "FLAT", s: `${h}x${w}`, h, b: w, tw: w, tf: h }, L }), spec: null, std: `EN 10058 ${w}×${h}`, text });
// Holes in the flanges of a beam along X: [{ x, y, d }] through the lower (low) or the upper flange, with their sizes on the drawing
function drilled(beam, s, L, H, low = 1) {
  if (!H.length) return beam; const plain = beam.build, v = "top", xs = [...new Set(H.map((h) => +h.x.toFixed(2)))], ys = [...new Set(H.map((h) => +Math.abs(h.y).toFixed(2)))];
  beam.build = (m, ref) => { plain(m, ref); m.add("holes", "extrude", "Bağlantı delikleri", { sketch: m.sketch("holesk", "Bağlantı delikleri", { std: "XY", d: 0 }, H.map((h, i) => circle(`h${i}`, [h.x, h.y], h.d / 2))), op: "cut", h: s.h, ...(low ? {} : { flip: 1 }), target: ref("body") }); };
  beam.spec.views.push({ ...TOP, hidden: true }); beam.spec.dims.push(...xs.map((x) => ({ v, k: "h", a: [0, -s.b / 2], b: [x, -ys[0]], side: -1 })), ...ys.map((y) => ({ v, k: "v", a: [L, -y], b: [L, y], side: 1 })), { v, k: "dia", c: [H[0].x, H[0].y], r: H[0].d / 2, ang: 50, pre: `${H.length}×` }); beam.spec.notes.push(low ? "Bağlantı delikleri alt başlıktadır" : "Bağlantı delikleri üst başlıktadır"); return beam;
}
// Plates across a frame between the backs of two channels at y = -yc and yc; seen from the side, thickness along X
const across = (o) => shaped({ ...o, notes: [...(o.notes || []), o.own || "İki yan kenarı profil gövdelerine çepeçevre köşe kaynak a6"] });
// What hangs in the frame of a trolley: fixed sheaves with their two plates and the dead ends of the rope. f: { yr, yf, yu, y1 } (frameOf),
// M: frame at the height of the sheaves; the plates reach hz up and down; returns where the ropes end
function fixedSheaves(q, U, M, f, hz, up, own) {
  const { R, sock } = U, { yr, yf, yu, y1 } = f, ends = [], w = sock.w / 2, fix = (P) => P.map((p) => p.map((v) => +v.toFixed(2))), box = (z0, z1) => fix(box4(yr, z0, yf, z1)), lev = U.lev, dead = !U.none && U.a === 1 && R.dead === "top", e = 1.6 * sock.pin;
  if (!U.none) {
    const { faces, t, lock: k, pin } = U, down = dead ? roundUp(Math.sqrt(Math.max(0, (U.Ro + w + 8) ** 2 - (y1 - yu) ** 2)), 1) : 0, low = Math.max(hz, down + e), top = up ?? Math.max(hz, k.z + k.a / 2 + 8), P = dead && low > hz ? fix([[yr, -hz], ...(y1 - e - 40 > yr ? [[y1 - e - 40, -hz]] : []), [Math.max(yr, y1 - e), -low, 8], [y1 + e, -low, 8], [y1 + e + 40, -hz], [yf, -hz], [yf, top], [yr, top]]) : box(-hz, top);
    const t2 = dead ? Math.min(t, sock.plate) : t, cheek = (key, name, P1, taps, more, th = t) => across({ key, name, t: th, P: P1, own, holes: [{ x: yu, y: 0, d: pin, fit: "H7", main: 1 }, ...more], taps });
    sheaveSet(q, { ...U, t2 }, shift(M, 0, yu), "u"); put(q, cheek("ucheek", "Üst makara sacı", box(-hz, top), [], []), M, onto([faces[0] - t, 0, 0])); put(q, cheek("ucheekt", "Üst makara sacı, dişli", P, lockTaps(k, yu), dead ? [{ x: y1, y: -down, d: sock.pin, fit: "H11" }] : [], t2), M, onto([faces[1], 0, 0]));
    if (dead) { put(q, socketPart("socket", sock), M, place([faces[1] + t2 / 2, y1, -down])); ends.push([faces[1] + t2 / 2, y1, -down - sock.reach]); }
  } else if (U.a === 1 && R.dead === "top") { put(q, across({ key: "deadplate", name: "Halat ucu sacı", t: sock.plate, P: box(-hz, up ?? hz), own, holes: [{ x: y1, y: -hz / 2, d: sock.pin, fit: "H11" }] }), M, onto([R.end[0] - sock.plate / 2, 0, 0])); put(q, socketPart("socket", sock), M, place([R.end[0], y1, -hz / 2])); ends.push([R.end[0], y1, -hz / 2 - sock.reach]); }
  if (U.a === 2 && R.dead === "top") { // the lever between two plates of its own
    // with sheaves up here the lever hangs under their pin, which passes through its two plates
    const g = sock.wide / 2 + 8, k = lev.lock, F = [-g, g], up1 = Math.max(lev.H / 2, k.z + k.a / 2), z1 = U.none ? 0 : -roundUp(U.pin / 2 + 11 + up1, 1), room = U.none ? Math.max(hz, k.z + k.a / 2 + 8) : Math.max(hz, U.pin / 2 + 25), low = Math.max(hz, 1.6 * lev.pin - z1), W2 = Math.max(1.6 * lev.pin, k.L / 2 + 6);
    const P = low > hz ? fix([[yr, -hz], [Math.max(yr + 1, y1 - W2 - 40), -hz], [Math.max(yr + 2, y1 - W2), -low, 8], [Math.min(yf - 2, y1 + W2), -low, 8], [Math.min(yf - 1, y1 + W2 + 40), -hz], [yf, -hz], [yf, room], [yr, room]]) : box(-hz, room);
    const pl = (key, name, taps) => across({ key, name, t: lev.th, P, holes: [{ x: y1, y: z1, d: lev.pin, fit: "H7", main: 1 }, ...(U.none ? [] : [{ x: yu, y: 0, d: U.b.d + 18 }])], taps, notes: ["Denge kolunun pimi iki sacta birlikte delinir"] });
    put(q, pl("hang", "Askı sacı", []), M, onto([-g - lev.th, 0, 0])); put(q, pl("hangt", "Askı sacı, dişli", lockTaps(k, y1, z1)), M, onto([g, 0, 0])); put(q, leverPart("lever", lev, sock), M, onto([-lev.t / 2, y1, z1]));
    pinOn(q, "leverpin", "Denge kolu pimi", lev.pin, F, lev.th, k, shift(M, 0, y1, z1)); const a = +(g - lev.t / 2 - 0.5).toFixed(2); put(q, spacer("levertube", "Ara bilezik", lev.pin + 14, lev.pin + 0.4, a), M, place([-g, y1, z1]), place([lev.t / 2, y1, z1]));
    put(q, socketPart("socket", sock), M, ...[-1, 1].map((i) => place([0, y1 + i * lev.e, z1]))); ends.push(...[-1, 1].map((i) => [0, y1 + i * lev.e, z1 - sock.reach]));
  }
  return ends;
}
// Ropes of a hoist: from the drum (axis at yd, zd) to the block at zb and round the fixed sheaves at yu, zu to the dead ends
function ropeWay({ D, B, at, yd, zd, yu, zu, zb, ends }) {
  const R = B.Dm / 2;
  return Array.from({ length: B.a }, (_, c) => { const h = B.R.h.filter((e) => e.rope === c), u = B.R.u.filter((e) => e.rope === c), E = ends[Math.min(c, ends.length - 1)]; return ropeRound([{ x: B.a === 2 && !c ? -at.lead : at.lead, y: yd, z: zd, R: D.Dt / 2 }, ...h.flatMap((e, i) => [{ x: e.x, y: 0, z: zb, R }, ...(u[i] ? [{ x: u[i].x, y: yu, z: zu, R }] : [])]), { x: E[0], y: E[1], z: E[2] }], R); });
}
// A bearing plate that stands on two channels (backs at yr and yf, flanges b), the axis of the drum at yd, foot above them
const standOn = (f, b, yd, foot, note) => (X) => { const w = X.od / 2 + 20, y0 = f.yr - b + 6 - yd, y1 = f.yf + b - 6 - yd; return { P: [[y0, -foot], [y1, -foot], [y1, -foot + 60], [Math.min(w, y1), X.od / 2 - 10, 20], [w - 20, X.od / 2 + 15, 15], [-w + 20, X.od / 2 + 15, 15], [-w, X.od / 2 - 10, 20], [y0, -foot + 60]].map((p) => p.map((n) => Math.round(n))), notes: [note, "Yataklar kaynaktan sonra iki plakada tek kurulumda işlenir"] }; };
const UP7 = "Alt kenarı araba kirişlerinin üst başlığına iki yandan köşe kaynak a7";

// ---------- bridge crane ----------
// Girders along Y, the trolley rolls along them on rails; the hook hangs at the origin of the trolley
function bridge(v, o) {
  const q = set("Köprülü vinç"), { girder: g, trolley: T, carriage: c, drum: D, block: B, upper: U } = o, s = g.s, hr = 40, Lg = g.L, gauge = T.gauge, Lk = Lg + c.gap + 2 * c.s.b, x0 = -T.mid, M0 = place([x0, 0, 0]), kb = c.s.b >= 85 ? 20 : 16, ub = Math.round(0.53 * c.s.b), yb = Math.round(0.28 * s.b), bolts = [-1, 1].flatMap((e) => [-1, 1].map((i) => [e, i]));
  // girders on the end carriages, four bolts at each joint
  const at = (e, i) => Lk / 2 + (e * Lg) / 2 + i * (c.gap / 2 + ub), H = [-1, 1].flatMap((e) => [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: at(e, i), y: j * yb, d: clear(kb) }))));
  const beam = drilled(beamPart({ key: "girder", name: `Ana kiriş ${s.k} ${s.s}`, s, L: Lk, notes: ["Araba rayı üst başlığa kesikli köşe kaynak a5, 60 (120), iki yandan", "Uçlara araba durdurucusu kaynakla bağlanır"] }), s, Lk, H);
  const down = (o1) => place(o1, [0, 1, 0], [-1, 0, 0]); q.add(beam, ...[-1, 1].map((i) => down([(i * gauge) / 2, -Lk / 2, -s.h / 2])));
  q.add(flatBar("rail", `Araba rayı ${T.c.k}×${hr}`, T.c.k, hr, Lk - 60, "S355"), ...[-1, 1].map((i) => down([(i * gauge) / 2, -Lk / 2 + 30, hr / 2])));
  const e = endCarriages(q, c, Lg, -s.h, { holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: (i * gauge) / 2 + j * yb, u: ub, d: clear(kb) }))) });
  const slope = c.s.h > 300 ? 0.05 : 0.08, under = c.s.tf + ((c.s.h > 300 ? (c.s.b + c.s.tw) / 2 : c.s.b / 2) - ub) * slope; // the flange of a channel gets 8% thinner towards its edge
  q.add(through("gbolt", kb, +(s.tf + under).toFixed(2), { taper: -slope }), ...[-1, 1].flatMap((i) => bolts.flatMap(([f, k]) => [-1, 1].map((j) => place([(i * gauge) / 2 + j * yb, (f * Lg) / 2 + k * (c.gap / 2 + ub), -s.h + s.tf], [0, 0, -1], [0, k, 0], [k, 0, 0])))));
  // trolley: two carriages along the girders and two channels across them
  const h = T.s.h, wr = T.c.D / 2, zt = hr + wr + h / 2, zm = hr + wr, zd = zt + T.foot, yd = B.Dm / 2 - D.Dt / 2, Lc = T.Lc, FT = place([0, T.ym, 0], [0, 1, 0], [-1, 0, 0]);
  const t = endCarriages(q, T.c, gauge, zt, { F: FT, pre: "t", out: 1, stiff: [T.yr - T.ym, T.yf - T.ym], names: ["Araba baş kirişi", "Araba tekerleği", "Araba yürütme motoru"] });
  q.add(beamPart({ key: "cross", name: `Araba kirişi UPN ${T.s.s}`, s: T.s, L: +Lc.toFixed(1), notes: ["Uçları araba baş kirişlerine çepeçevre köşe kaynak a6"] }), ...[-1, 1].map((i) => place([(-i * Lc) / 2, (i > 0 ? T.yf : T.yr) + (i * T.s.b) / 2, zm], [i, 0, 0], [0, i, 0], [0, 0, 1])));
  const ends = fixedSheaves(q, { ...U, a: B.a, lev: B.lev }, shift(M0, 0, 0, zm), T, h / 2 - 10);
  drumUnit(q, D, T.at, shift(M0, 0, yd, zd), { stand: standOn(T, T.s.b, yd, T.foot, UP7), dir: -1 });
  const zb = Math.min(-s.h - 260, zm - o.high), k = hookBlock(q, B, shift(M0, 0, 0, zb)), W = ropeWay({ D, B, at: T.at, yd, zd, yu: T.yu, zu: zm, zb, ends: k.ends.length ? k.ends.map(([x, y, z]) => [x, y, z + zb]) : ends.map(([x, y, z]) => [x, y, z + zm]) });
  q.add(ropeOf("rope", D.d, RTEXT(v), W), M0);
  // stops for the trolley
  const hs = roundUp(zm + 50, 10); q.add(platePart({ key: "stop", name: "Araba durdurucusu", t: 20, P: box4(-60, 0, 60, hs, 10), notes: ["Alt kenarı ana kirişin üst başlığına çepeçevre köşe kaynak a8"] }), ...[-1, 1].flatMap((i) => [-1, 1].map((j) => place([(i * gauge) / 2, j * (Lk / 2 - 5) + (j < 0 ? 20 : 0), 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]))));
  q.asm = asmSpec(q, { views: OPEN, dims: [{ v: "front", k: "h", a: [-gauge / 2, 0], b: [gauge / 2, 0], side: 1 }, { v: "front", k: "h", a: [-c.wb / 2, e.bottom], b: [c.wb / 2, e.bottom], side: -1 }, { v: "front", k: "v", a: [-c.wb / 2, e.bottom], b: [-c.wb / 2, zd], side: -1 }, { v: "left", k: "h", a: [-Lg / 2, e.bottom], b: [Lg / 2, e.bottom], side: -1 }, { v: "left", k: "h", a: [-T.ym - T.c.wb / 2, zm], b: [-T.ym + T.c.wb / 2, zm], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Açıklık (ray ekseni)", `${Lg} mm`], ["Araba ray açıklığı", `${gauge} mm`], ["Tekerlek aralığı", `${c.wb} mm`], ["Yürütme", `2 × ${num(c.t.gm.P)} kW`], ["Araba yürütme", `2 × ${num(T.c.t.gm.P)} kW`]], notes: ["Vinç yolu rayı, elektrik donanımı ve sınır anahtarları gösterilmedi", `Kiriş bağlantı cıvatalarında eğik başlık yüzü için DIN 434 pul kullanılır`] });
  q.info = { zb, zd, zm, tip: k.tip, t }; return q;
}
// ---------- monorail trolley ----------
const wheelRow = (w, D, kt) => [{ L: kt, d: D, fit: "h9" }, { L: w - kt, d: D + 16 }];
// One hand of the trolley: driven wheel at y = yd, free wheel at y = -yd, outside is +X of M. in0: inner face of the side plate
function monoSide(q, T, M, { xw, kt, wt, in0, t, yd }) {
  const { D, br: b, free: f, ds, t: tr } = T, dd = stub(b.d), g = tr.gm, z = motorSize(g, dd), Lt = 2 * b.B + 34, house = b.D + 20, W = (y) => shift(M, 0, y);
  // free wheel on a stub axle that is clamped to the side plate
  const ri = boreRing(f.D), ra = shaftRing(f.d), xb = xw + 3 + ri.m, F = W(-yd), bore = 3 + ri.m + f.B;
  put(q, discPart({ key: "wheel", name: "Araba tekerleği", mat: "C45 çelik", text: "C45, 250 HB", bore: [{ L: bore, d: f.D, fit: "N7" }, { L: wt - bore, d: f.D - 10 }], S: wheelRow(wt, D, kt), faces: false,
    ...innerRing(3, ri, f.D, wt) }), F, place([xw, 0, 0]));
  put(q, ringIn("wring", ri), F, place([xb - ri.s, 0, 0])); put(q, bearingPart("wbearing", f), F, place([xb, 0, 0])); put(q, ringOn("aring", ra), F, place([xb - ra.s, 0, 0]));
  const xa = xb - ra.m - 3, tap = shaftEnd(q, "a", f.d, F, in0 + t - 1, 1);
  put(q, shaftPart({ key: "axle", name: "Tekerlek mili", seg: [seat(f.d, +(xb + f.B - xa).toFixed(2), { fit: "h6" }), seat(f.d + 10, +(in0 - xb - f.B).toFixed(2)), seat(f.d, t - 1, { fit: "h6" })], bearings: [0, 0], rings: [{ x: 3, r: ra, from: 0 }], taps: { right: tap } }), F, place([xa, 0, 0]));
  // driven wheel, its shaft in a housing welded into the side plate
  const G = W(yd), hub = in0 - xw - wt - 4, w = wt + hub, rd = shaftRing(ds), { x1, end, rb } = tubeUnit(q, "d", b, G, in0, "Araba yan sacına"), arm = roundUp(house / 2 + 26, 5), pinT = Math.max(16, shaftFor(((1000 * g.T) / arm) * 60, 0, 140)), xm = Math.max(in0 + Lt + Math.max(14, g.D / 2 - z.w / 2 + 6), end + rb.m + 12), low = xw - rd.m - 3;
  put(q, discPart({ key: "dwheel", name: "Tahrikli araba tekerleği", mat: "C45 çelik", text: "C45, 250 HB", keyed: true, bore: [{ L: w, d: ds, fit: "H7" }], S: [...wheelRow(wt, D, kt), { L: hub, d: roundUp(1.5 * ds, 5) }] }), G, place([xw, 0, 0])); put(q, ringOn("dring", rd), G, place([xw - rd.s, 0, 0]));
  const seg = [seat(ds, rd.m + 3, { fit: "h6" }), seat(ds, w, { fit: "h6", key: 1 }), seat(ds + 8, x1 - xw - w), seat(b.d, end - x1 + rb.m + 3, { fit: "k6" }), seat(dd, xm - end - rb.m - 3), seat(dd, z.w - 2, { fit: "h6", key: 1 })].map((e) => ({ ...e, L: +e.L.toFixed(3) })), S = shift(G, low), tap2 = shaftEnd(q, "d", dd, G, xm + z.w - 2, 2);
  put(q, shaftPart({ key: "dshaft", name: "Tahrik mili", seg, bearings: [3, 3], rings: [{ x: +(xw - rd.m - low).toFixed(3), r: rd, from: 0 }, { x: +(end - low).toFixed(3), r: rb }], taps: { right: tap2 } }), S, place([0, 0, 0])); keyOn(q, "dkey", seg, 1, [S]); keyOn(q, "dmkey", seg, 5, [S]);
  put(q, spacer("dspacer", "Ara bilezik", dd + 9, dd + 0.2, +(xm - end - rb.m - 3).toFixed(2)), G, place([end + rb.m + 3, 0, 0]));
  put(q, gearedPart("dmotor", g, dd, "Araba yürütme motoru", { arm: { r: arm, d: pinT }, dir: 0, keyed: [-1, 0] }), G, place([xm, 0, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]));
  put(q, discPart({ key: "dpin", name: "Tork pimi", mat: "C45 çelik", text: "C45", bore: [], S: [{ L: roundUp(xm + Math.min(z.w / 3, 12 + pinT / 3) + 8 - in0 - t, 1), d: pinT, fit: "h9" }], notes: ["Araba yan sacına çepeçevre köşe kaynak a5"] }), G, place([in0 + t, -arm, 0]));
  return { house, out: xm + z.w };
}
function mono(v, o) {
  const q = set("Monoray vinç"), { girder: g, trolley: T, frame: f, drum: D, block: B, upper: U } = o, s = g.s, Lg = g.L, root = s.tw / 2 + s.r + 3, kt = Math.min(T.k, Math.floor(s.b / 2 + 3 - root)), wt = kt + 10, xw = s.b / 2 + 3 - kt, in0 = roundUp(s.b / 2 + 19, 1), t = 14, wr = T.D / 2, zw = -s.h / 2 + s.tf + wr, house = T.br.D + 20, h = f.s.h, zl = Math.floor(Math.min(-s.h / 2 - 60, zw - house / 2 - 20, U.none ? 0 : -s.h / 2 - 12 - U.Ro + h / 2)), hb = f.s.b, zm = zl - h / 2, zd = zl - h - f.foot, yd = f.base / 2;
  if (kt < 12) throw new Error(`${s.k} ${s.s} başlığı araba tekerlekleri için dar; daha büyük açıklık veya yük için kiriş büyür`);
  const down = (o1) => place(o1, [0, 1, 0], [-1, 0, 0]);
  q.add(beamPart({ key: "girder", name: `Monoray ${s.k} ${s.s}`, s, L: Lg, notes: ["Uçlarına araba durdurucusu kaynakla bağlanır", "Askı bağlantıları kurulacağı yapıya göre ayrıca hesaplanır"] }), down([0, -Lg / 2, 0]));
  const M = [place([0, 0, 0]), place([0, 0, 0], [-1, 0, 0], [0, -1, 0])]; let side; M.forEach((m) => { side = monoSide(q, T, shift(m, 0, 0, zw), { xw, kt, wt, in0, t, yd }); });
  // side plates, one for each hand, on two channels across
  const y0 = Math.min(f.ya - hb, -yd - 80), y1 = Math.max(f.yb + hb, yd + 80), top = roundUp(house / 2 + 18, 5), low = zl - zw, sideP = (key, k) => shaped({ key, name: `Araba yan sacı, ${k > 0 ? "sağ" : "sol"}`, t, P: box4(y0, low, y1, top, 15), holes: [{ x: k * yd, y: 0, d: house, fit: "H8", main: 1 }, { x: -k * yd, y: 0, d: T.free.d, fit: "H7" }], notes: ["Alt kenarı araba kirişlerine iki yandan köşe kaynak a6"] });
  q.add(sideP("cheekm", 1), onto([in0, 0, zw])); q.add(sideP("cheekm2", -1), onto([-in0 - t, 0, zw]));
  const x0 = Math.min(-in0 - t - 30, f.at.xB - D.B.h / 2 - 20, f.cw && f.side < 0 ? -f.arm - 80 : 0), x1 = Math.max(in0 + t + 30, f.at.xA + D.A.h / 2 + 20, f.cw && f.side > 0 ? f.arm + 80 : 0), Lc = roundUp(x1 - x0, 10), F = { yr: f.ya, yf: f.yb, yu: 0, y1: U.none ? -B.Dm / 2 : B.a === 2 ? 0 : -0.35 * B.Dm };
  // the wedge washer lies between the rounding at the web and the edge of the flange
  const cwM = 16, aside = Math.max(0, f.s.tw + f.s.r + cwM - hb / 2), hole = f.cw ? [-1, 1].map((i) => ({ x: f.side * f.arm + i * 40, d: clear(cwM) })) : [], ch = (key, k) => drilled(beamPart({ key, name: `Araba taşıyıcısı UPN ${f.s.s}${hole.length ? (k > 0 ? ", ön" : ", arka") : ""}`, s: f.s, L: Lc, notes: ["Yan saclar ve yatak plakaları kaynakla bağlanır"] }), f.s, Lc, hole.map((e) => ({ x: k > 0 ? x0 + Lc - e.x : e.x - x0, y: aside, d: e.d })), 0);
  q.add(ch("cross", 1), place([x0 + Lc, f.yb + hb / 2, zm], [-1, 0, 0], [0, -1, 0])); q.add(ch(hole.length ? "cross2" : "cross", -1), place([x0, f.ya - hb / 2, zm]));
  // UPN backs look at each other: the profile has its back at -y
  q.places.slice(-2).forEach((p, i) => { p.m = i ? place([x0 + Lc, f.ya - hb / 2, zm], [-1, 0, 0], [0, -1, 0]) : place([x0, f.yb + hb / 2, zm]); });
  const ends = fixedSheaves(q, { ...U, a: B.a, lev: B.lev }, shift(M[0], 0, 0, zm), F, h / 2 - 8), MD = place([0, f.y1, zd], [1, 0, 0], [0, -1, 0], [0, 0, -1]);
  drumUnit(q, D, f.at, MD, { stand: standOn({ yr: -f.yb, yf: -f.ya }, hb, -f.y1, f.foot, "Üst kenarı araba taşıyıcılarının alt başlığına iki yandan köşe kaynak a7"), dir: -1 });
  if (f.cw) { const a = 120, b = f.yb - f.ya + 2 * hb, th = Math.max(10, Math.ceil(f.cw / 7.85e-6 / a / b)); q.add(platePart({ key: "counter", name: `Karşı ağırlık ${f.cw} kg`, t: th, P: box4(-a / 2, -b / 2, a / 2, b / 2), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * 40, y: j * ((b - hb) / 2 + aside), d: clear(cwM) }))), text: "S235" }), place([f.side * f.arm, (f.ya + f.yb) / 2, zl])); q.add(through("cbolt", cwM, +(th + f.s.tf - 0.08 * aside).toFixed(2), { taper: -0.08 }), ...[-1, 1].flatMap((i) => [-1, 1].map((k) => place([f.side * f.arm + i * 40, k < 0 ? f.ya - hb / 2 - aside : f.yb + hb / 2 + aside, zl + th], [0, 0, -1], [0, k, 0], [k, 0, 0])))); }
  const zb = Math.floor(zd - Math.max(o.high, D.Df / 2 + B.Ro + 120)), k = hookBlock(q, B, place([0, 0, zb])), W = ropeWay({ D: { ...D, Dt: -D.Dt }, B, at: f.at, yd: f.y1, zd, yu: 0, zu: zm, zb, ends: k.ends.length ? k.ends.map(([x, y, z]) => [x, y, z + zb]) : ends.map(([x, y, z]) => [x, y, z + zm]) });
  q.add(ropeOf("rope", D.d, RTEXT(v), W), place([0, 0, 0]));
  // stops with rubber buffers at both ends of the beam
  const ws = in0 + t, zs = zw - 30, hs = 60 + wr, bp = in0 + t / 2 - 2; q.add(shaped({ key: "stop", name: "Araba durdurucusu", t: 15, P: box4(-ws, -hs / 2, ws, hs / 2, 8), holes: [-1, 1].map((i) => ({ x: i * bp, y: 0, d: 11 })), notes: ["Kiriş ucuna çepeçevre köşe kaynak a5"] }), ...[-1, 1].map((j) => place([0, j * (Lg / 2) + (j < 0 ? 0 : 15), zs + hs / 2], [1, 0, 0], [0, 0, 1], [0, -1, 0])));
  q.add(cylPart("bumper", "Tampon Ø40×40", 40, 40, { mat: "POM", text: "Kauçuk 70 Shore A", std: "Satın alma, M10 saplamalı ve somunlu" }), ...[-1, 1].flatMap((j) => [-1, 1].map((i) => place([i * bp, j * (Lg / 2), zs + hs / 2], [0, -j, 0], [j, 0, 0]))));
  q.asm = asmSpec(q, { views: OPEN, dims: [{ v: "left", k: "h", a: [-Lg / 2, s.h / 2], b: [Lg / 2, s.h / 2], side: 1 }, { v: "left", k: "h", a: [-yd, zw], b: [yd, zw], side: 1 }, { v: "front", k: "h", a: [-side.out, zw], b: [side.out, zw], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Açıklık", `${Lg} mm`], ["Yürütme", `2 × ${num(T.t.gm.P)} kW`], ["Karşı ağırlık", `${f.cw} kg`]], notes: ["Elektrik donanımı ve sınır anahtarları gösterilmedi"] });
  return q;
}

// ---------- drum on a skid: hoist of a tower crane, pulling winch ----------
function skid(name, v, o) {
  const q = set(name), { drum: D, block: B, upper: U, skid: K } = o, s = K.s, h = s.h, x0 = -K.mid, M0 = place([x0, 0, 0]), yd = B ? B.Dm / 2 - D.Dt / 2 : 0, zc = -h / 2, tb = 20, ya = 40, M = K.anchor, L = K.L, wide = s.b + 2 * ya + 40;
  const pos = [[K.yf, 1], [K.yr, -1]]; q.add(beamPart({ key: "cross", name: `Şasi kirişi UPN ${s.s}`, s, L, notes: ["Uç saclarına ve ayaklara çepeçevre köşe kaynak a5"] }), ...pos.map(([y, i]) => place([(-i * L) / 2, y + (i * s.b) / 2, zc], [i, 0, 0], [0, i, 0])));
  const W = K.yf - K.yr; q.add(platePart({ key: "endtie", name: "Şasi uç sacı", t: 15, P: box4(-W / 2 - s.b, -h / 2, W / 2 + s.b, h / 2), notes: ["Kiriş uçlarına çepeçevre köşe kaynak a5"] }), onto([L / 2, (K.yf + K.yr) / 2, zc]), onto([-L / 2 - 15, (K.yf + K.yr) / 2, zc]));
  const foot = [140, wide]; q.add(platePart({ key: "foot", name: "Şasi ayağı", t: tb, P: box4(-foot[0] / 2, -foot[1] / 2, foot[0] / 2, foot[1] / 2, 10), holes: [-1, 1].map((j) => ({ x: 0, y: j * (foot[1] / 2 - 25), d: clear(M) })), notes: ["Şasi kirişinin alt başlığına çepeçevre köşe kaynak a6"] }), ...[-1, 1].flatMap((i) => pos.map(([y, k]) => place([i * (L / 2 - 75), y + (k * s.b) / 2, -h - tb]))));
  const spots = [-1, 1].flatMap((i) => pos.flatMap(([y, k]) => [-1, 1].map((j) => [i * (L / 2 - 75), y + (k * s.b) / 2 + j * (foot[1] / 2 - 25)]))), la = 12 * M, nut = SCREWS[M][2];
  q.add({ ...boltPart("anchor", M, la, { nut: la - nut - 8, head: false, cls: "8.8" }), name: `Ankraj saplaması M${M}×${la}, somun`, std: "EN 1992-4'e göre seçilir" }, ...spots.map(([x, y]) => place([x, y, -h - (la - nut - 8)], [0, 0, 1], [0, 1, 0], [-1, 0, 0])));
  drumUnit(q, D, K.at, shift(M0, 0, yd, K.foot), { stand: standOn(K, s.b, yd, K.foot, "Alt kenarı şasi kirişlerinin üst başlığına iki yandan köşe kaynak a7"), dir: -1 });
  let R, k;
  if (B) { const ends = fixedSheaves(q, { ...U, a: B.a, lev: B.lev }, shift(M0, 0, 0, zc), K, h / 2 - 8), zb = -h - B.Ro - Math.max(700, D.Dt); k = hookBlock(q, B, shift(M0, 0, 0, zb)); R = ropeWay({ D, B, at: K.at, yd, zd: K.foot, yu: K.yu, zu: zc, zb, ends: k.ends.length ? k.ends.map(([x, y, z]) => [x, y, z + zb]) : ends.map(([x, y, z]) => [x, y, z + zc]) }); }
  else { const c = K.at.xa + (D.zt / 2) * D.d, r = (D.Dt + D.d) / 2; R = [{ pts: [[c, 0, K.foot + r + 0.1], [c, D.Df / 2 + 900, K.foot + r + 0.1]] }]; }
  q.add(ropeOf("rope", D.d, RTEXT(v), R), M0);
  q.asm = asmSpec(q, { views: OPEN, dims: [{ v: "front", k: "h", a: [-L / 2, -h], b: [L / 2, -h], side: -1 }, { v: "front", k: "v", a: [-L / 2, -h - tb], b: [-L / 2, K.foot], side: -1 }, { v: "left", k: "h", a: [-K.yf - s.b, -h], b: [-K.yr + s.b, -h], side: -1 }], table: [...(o.m ? [["Kaldırma yükü", `${o.m} kg`]] : []), ["Halat kuvveti", `${Math.round(o.S)} N`], ["Ankraj", `8 × M${M}`]], notes: ["Döner parçaların koruyucu kapağı ve elektrik donanımı gösterilmedi"] });
  return q;
}
// ---------- tackle ----------
function tackle(v, o) {
  const q = set("Palanga"), { block: B, top: U } = o, w = B.sock.w / 2, e = 1.6 * B.sock.pin, y1 = -0.35 * B.Dm, W = roundUp(Math.max(U.none ? w + 10 : 0, (U.lock?.L || 0) / 2 + 12, 1.4 * (U.pin || 0), -y1 + e + 2), 5), up = U.none ? 60 : roundUp(U.Ro + 25, 5), f = { yr: -W, yf: W, yu: 0, y1: U.none ? -B.Dm / 2 : y1 }, hz = U.none ? 40 : Math.max(Math.round(1.4 * U.pin), 40), lift = U.none ? { yr: -B.Dm / 2 - W, yf: -B.Dm / 2 + W } : {};
  const ends = fixedSheaves(q, { ...U, a: 1 }, place([0, 0, 0]), { ...f, ...lift }, hz, up, "Üst kenarı askı sacına iki yandan köşe kaynak a8, sonra delikler işlenir"), H = up + 700 + B.Dm, M = [[16, 157], [20, 245], [24, 353], [30, 561], [36, 817]].find(([, A]) => U.F / 4 / A <= 110)?.[0] || 36, F = U.none ? [0, 40] : U.faces, m = (F[0] + F[1]) / 2, wy = W + 3 * M, lx = Math.max((F[1] - F[0]) / 2 + (U.t || 20) + 2.6 * M, 60 + M), yo = U.none ? -B.Dm / 2 : 0;
  q.add(platePart({ key: "hang", name: "Askı sacı", t: 25, P: box4(-lx, -wy, lx, wy, 10).map((p) => p.map(Math.round)), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: Math.round(i * (lx - 1.4 * M)), y: Math.round(j * (wy - 1.4 * M)), d: clear(M) }))), notes: [`Taşıyıcı yapıya 4 × M${M} 8.8 cıvatayla bağlanır`] }), place([m, yo, up]));
  const k = hookBlock(q, B, place([0, 0, -H])), R = B.Dm / 2, h = B.R.h, u = B.R.u, g = U.guides && U.xs?.[0], E = k.ends.length ? k.ends.map(([x, y, z]) => [x, y, z - H]) : ends, start = U.guides ? [{ x: g, y: -R - 250, z: -H, R: 0 }, { x: g, y: 0, z: 0, R }] : [{ x: h[0].x, y: R, z: up + 300, R: 0 }];
  q.add(ropeOf("rope", B.d, RTEXT(v), [ropeRound([...start, ...h.flatMap((c, i) => [{ x: c.x, y: 0, z: -H, R }, ...(u[i] ? [{ x: u[i].x, y: 0, z: 0, R }] : [])]), { x: E[0][0], y: E[0][1], z: E[0][2] }], R)]), place([0, 0, 0]));
  q.asm = asmSpec(q, { whole: ["pin", "upin", "sbearing", "usbearing", "hook", "hnut", "thrust", "rope", "tie", "lockscrew"], dims: [{ v: "front", k: "h", a: [m - lx, up], b: [m + lx, up], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Halat kuvveti", `${Math.round(o.S)} N`]], notes: v.ng > 1 ? ["Öteki yönlendirme makaraları yapıya göre yerleştirilir; hesapta verimleri sayıldı"] : [] });
  return q;
}

// ---------- jib ----------
const MY = (x, z) => place([x, 0, z], [0, -1, 0], [1, 0, 0]); // pins across the boom; the rope runs down at the side of +X
function jib(v, o) {
  const q = set("Kollu döner vinç"), { boom, mast, hm, dx, Lb, al, slew, top: T, end: E, drum: D, block: B } = o, plate = slew ? Math.max(o.plate, roundUp(2 * (o.platform.b + 75 + o.bolt), 20)) : o.plate, a = (al * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], tan = u[1] / u[0], tb = 30, Ro = T.Ro, hx = mast.h / 2, nrm = [-u[1], u[0]], R1 = T.Dm / 2;
  const width = (arm) => Math.max(T.lock.L / 2 + 14, 1.4 * T.pin, roundUp(Math.sqrt((3 * T.F * arm) / (100 * T.t)), 10) / 2), reach = (f) => f / u[0] - hx * tan - boom.h / 2 / u[0], miss = (f) => reach(f) < Math.max(Ro + 30, (f - boom.h / 2) * u[0] + width(f - boom.h / 2) * u[1]) - 1e-6, first = roundUp(boom.h / 2 + Ro + 40, 5), off = Array.from({ length: 80 }, (_, i) => first + 5 * i).find((f) => !miss(f)) || first;
  // X along the boom, the mast at x = 0, the drum behind it at x = -dx; the ropes run in the plane y = 0; the deck or the floor at z = 0
  const tq = 25, hd = Math.max(o.hd, footOf(D) + tq), zp = hd + hm, root = [-nrm[0] * off, zp - nrm[1] * off]; // the sheave stands above the upper flange of the boom
  const cutX = (z) => (hx - root[0] + z * u[1]) / u[0], X0 = cutX(-boom.h / 2), Hm = Math.floor((zp - off / u[0] + hx * tan + boom.h / 2 / u[0] - tb) / 5) * 5; // the boom is mitred to the face of the mast
  q.add(beamPart({ key: "mast", name: `Direk HEB ${mast.s}`, s: mast, L: Hm, notes: ["Alt ucu direk taban sacına çepeçevre köşe kaynak a8", "Üst ucu kapak sacıyla kapatılır"] }), place([0, 0, tb], [0, 0, 1], [0, 1, 0], [-1, 0, 0]));
  q.add(platePart({ key: "cap", name: "Direk kapak sacı", t: 10, P: box4(-mast.h / 2, -mast.b / 2, mast.h / 2, mast.b / 2), notes: ["Direğin üst ucuna çepeçevre köşe kaynak a5"] }), place([0, 0, tb + Hm]));
  // boom head: the end sheave hangs beyond the boom, so that the ropes fall clear of it
  const many = E.xs.length, dead = B && E.R.dead === "top", sock = E.sock, lift = Math.max(0, boom.h / 2 + 15 - R1), gone = (dead ? Math.max(R1, 0.35 * E.Dm + 0.6 * sock.w) : R1) + E.d + 15, arm = roundUp(Math.max(Ro + 30, B ? (gone + u[1] * (lift + boom.h / 2 + 10)) / u[0] : 0), 5), Lend = Lb - arm - 20, tip = [root[0] + u[0] * Lb + nrm[0] * lift, root[1] + u[1] * Lb + nrm[1] * lift], along = [u[0], 0, u[1]], normal = [nrm[0], 0, nrm[1]], on = (x, z = 0) => [root[0] + u[0] * x + nrm[0] * z, 0, root[1] + u[1] * x + nrm[1] * z];
  const boomP = beamPart({ key: "boom", name: `Kol HEB ${boom.s}`, s: boom, L: Math.floor((Lend - X0) * 10) / 10, notes: [`Dip ucu direk başlığına göre ${num(90 - al, 1)}° kesilir, tam nüfuziyetli kaynak`, "Direkte kol başlıklarının karşısına berkitme sacları kaynatılır"] }), plain = boomP.build;
  boomP.build = (m) => { const body = plain(m), z = boom.h / 2 + 1; if (u[1] > 1e-6) m.add("mitre", "extrude", "Dip kesimi", { sketch: m.sketch("mitresk", "Dip kesimi", { std: "XZ", d: 0 }, outline(corners([[-5, -z], [cutX(-z) - X0, -z], [cutX(z) - X0, z], [-5, z]]))), op: "cut", end: "sym", h: 2 * boom.b, target: body }); };
  if (u[1] > 1e-6) boomP.spec.dims.push({ v: "front", k: "h", a: [0, -boom.h / 2], b: [cutX(boom.h / 2) - X0, boom.h / 2], side: 1 });
  q.add(boomP, place(on(X0), along, [0, 1, 0], normal));
  // plates in the mast across from the flanges of the boom
  const ws = Math.floor((mast.b - mast.tw) / 2 - 2), hs = Math.floor(mast.h - 2 * mast.tf - 2), sn = mast.r + 3; [boom.h / 2 - boom.tf / 2, -boom.h / 2 + boom.tf / 2].forEach((zb, i) => { const z = root[1] + (hx - root[0]) * tan + zb / u[0]; if (z < tb + Hm - 14 && z > tb + 20) q.add(platePart({ key: "mstiff", name: "Direk berkitme sacı", t: Math.max(12, Math.round(boom.tf)), P: [[-hs / 2, sn], [-hs / 2, ws], [hs / 2, ws], [hs / 2, sn], [hs / 2 - sn, 0], [-hs / 2 + sn, 0]].reverse(), notes: ["Gövdeye ve başlıklara iki yandan köşe kaynak a6"] }), place([0, mast.tw / 2 + 0.5, z - 6]), place([0, -mast.tw / 2 - 0.5, z - 6], [-1, 0, 0], [0, -1, 0])); return i; });
  q.add(platePart({ key: "head", name: "Kol ucu sacı", t: 20, P: box4(-boom.b / 2 - 10, -boom.h / 2 - 10, boom.b / 2 + 10, boom.h / 2 + Math.max(10, lift + width(arm) - boom.h / 2 + 10), 10).map((p) => p.map(Math.round)), notes: ["Kol ucuna ve makara yan saclarına çepeçevre köşe kaynak a8"] }), place(on(Lend), [0, 1, 0], normal, along));
  const e = plate / 2 - 60, spots = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * e, j * e]));
  q.add(platePart({ key: "foot", name: "Direk taban sacı", t: tb, P: box4(-plate / 2, -plate / 2, plate / 2, plate / 2), holes: spots.map(([x, y]) => ({ x, y, d: clear(o.bolt) })) }), place([0, 0, 0]));
  const gs = Math.min(200, roundUp((plate - mast.h) / 2 - 20, 5)); if (gs > 40) q.add(shaped({ key: "gusset", name: "Direk dip berkitmesi", t: 15, P: [[0, 0], [gs, 0], [gs, 25], [25, 1.5 * gs], [0, 1.5 * gs]].map((p) => p.map(Math.round)), notes: ["Direğe ve taban sacına iki yandan köşe kaynak a7"] }), place([hx, 7.5, tb], [1, 0, 0], [0, 0, 1], [0, -1, 0]), place([-hx, -7.5, tb], [-1, 0, 0], [0, 0, 1], [0, 1, 0]));
  const stay = (M, z, list) => { const la = 12 * M, n = SCREWS[M][2]; q.add({ ...boltPart("anchor", M, la, { nut: la - n - 8, head: false, cls: "8.8" }), name: `Ankraj saplaması M${M}×${la}, somun`, std: "EN 1992-4'e göre seçilir" }, ...list.map(([x, y]) => place([x, y, z - (la - n - 8)], [0, 0, 1], [0, 1, 0], [-1, 0, 0]))); };
  if (!slew) stay(o.bolt, tb, spots);
  // sheave on the mast: its frame is turned so that the plates point to the boom; the end sheaves the same way along the boom
  const turn = ([x, z], up) => place([x, 0, z], [0, -1, 0], [up[1], 0, -up[0]], [up[0], 0, up[1]]), TM = turn([0, zp], nrm), EM = turn(tip, u), wt = Math.round(width(off - boom.h / 2)), bt = +(off - boom.h / 2).toFixed(2), upT = Math.round(Math.max(1.4 * T.pin, T.lock.z + T.lock.a / 2 + 10));
  sheaveSet(q, T, TM, "t"); const tc = (key, taps) => platePart({ key, name: `Direk makarası yan sacı${taps.length ? ", dişli" : ""}`, t: T.t, P: [[10 - wt, -bt], [wt - 10, -bt], [wt, 10 - bt], [wt, upT, 10], [-wt, upT, 10], [-wt, 10 - bt]], holes: [{ x: 0, y: 0, d: T.pin, fit: "H7", main: 1 }], taps, notes: ["Alt kenarı kolun üst başlığına iki yandan köşe kaynak a8"] });
  put(q, tc("tcheek", []), TM, onto([T.faces[0] - T.t, 0, 0])); put(q, tc("tcheekt", lockTaps(T.lock)), TM, onto([T.faces[1], 0, 0]));
  const mid = -(E.faces[0] + E.faces[1]) / 2, ME = under(EM, place([mid, 0, 0])), te = dead ? Math.min(E.t, sock.plate) : E.t, we = Math.round(Math.max(width(arm), E.lock.L / 2 + 14)), up = Math.round(Math.max(1.4 * E.pin, E.lock.z + E.lock.a / 2 + 10));
  // the dead end hangs at the plate of the threads, below the sheaves: its hole in the frame of the plate
  const y1 = -0.35 * E.Dm, down = Math.sqrt((E.Ro + sock.w / 2 + 8) ** 2 - y1 * y1), at = [y1 * u[1] + down * u[0], y1 * u[0] - down * u[1]], ep = 1.7 * sock.pin, P0 = [[-we, -arm], [we, -arm], [we, up], [-we, up]], PE = dead ? hull([...P0, [at[0] + ep, at[1] - ep], [at[0] + ep, at[1] + ep], [at[0] - ep, at[1] - ep]].map(([x, y]) => [x, Math.max(-arm, y)])) : P0.map((p) => p.map(Math.round));
  // The jaw of the socket goes 0.825 of its width past the pin and hangs straight down: the plate ends before that. A steep boom would lose its weld
  const past = (tan) => ([x, y]) => { const a = x - at[0], b = y - at[1]; return a * u[0] - b * u[1] + tan * (a * u[1] + b * u[0] + sock.w / 2 + 3) - 0.825 * sock.w + 2; }; let PC = PE;
  if (dead) { const footOk = (P) => { const X = P.filter(([, y]) => y < 1 - arm).map(([x]) => x); return Math.max(...X) - Math.min(...X) > 1.2 * we; }, cutBy = (h) => PE.flatMap((p, i) => { const r = PE[(i + 1) % PE.length], a = h(p), b = h(r); return [...(a <= 0 ? [p] : []), ...(a * b < 0 ? [[p[0] + ((r[0] - p[0]) * a) / (a - b), p[1] + ((r[1] - p[1]) * a) / (a - b)]] : [])]; }).map((p) => p.map((c) => +c.toFixed(1)));
    PC = [0, 0.3, 0.6].map((t) => cutBy(past(t))).find(footOk); if (!PC) throw new Error("Kol bu açıda halatın sabit ucuna çarpıyor; kol açısını küçültün veya sabit ucu kanca bloğuna alın"); }
  sheaveSet(q, { ...E, t2: te }, ME, many > 1 ? "u" : "e");
  const ec = (key, taps, more, th = te) => shaped({ key, name: `Kol ucu yan sacı${taps.length ? ", dişli" : ""}`, t: th, P: PC, holes: [{ x: 0, y: 0, d: E.pin, fit: "H7", main: 1 }, ...more], taps, notes: ["Dip kenarı kol ucu sacına iki yandan köşe kaynak a8"] });
  put(q, ec("arm", [], [], E.t), ME, onto([E.faces[0] - E.t, 0, 0])); put(q, ec("armt", lockTaps(E.lock), dead ? [{ x: +at[0].toFixed(2), y: +at[1].toFixed(2), d: sock.pin, fit: "H11" }] : []), ME, onto([E.faces[1], 0, 0]));
  // drum on its plate behind the mast
  const xa = -D.L / 2, xb = D.L / 2, A0 = { xa, xb, xB: xa - D.tf - D.hk - D.B.off, xA: xb + D.tf + D.hk + D.A.off }, bw = roundUp(Math.max(0.36 * D.Df, D.A.od / 2 + 40), 5), foot = hd - tq, MD = MY(-dx, hd), turns = Math.round((0 - xa - D.ea) / D.p), lead = xa + D.ea + turns * D.p + D.p / 2 - D.p / 2;
  drumUnit(q, D, A0, MD, { stand: (X) => ({ P: [[-bw, -foot], [bw, -foot], [bw, -foot + 60], [X.od / 2 + 18, X.od / 2 - 10, 20], [X.od / 2, X.od / 2 + 15, 15], [-X.od / 2, X.od / 2 + 15, 15], [-X.od / 2 - 18, X.od / 2 - 10, 20], [-bw, -foot + 60]].map((p) => p.map(Math.round)), notes: ["Alt kenarı taban sacına iki yandan köşe kaynak a7", "Yataklar kaynaktan sonra iki plakada tek kurulumda işlenir"] }), dir: -1 });
  const b0 = A0.xB - 100, b1 = A0.xA + 100, bm = (b0 + b1) / 2, bl = roundUp(b1 - b0, 10), Mb = D.S > 40000 ? 24 : 20, bs = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (bl / 2 - 40), j * (bw + 35)])), wb = 2 * (bw + 75);
  put(q, platePart({ key: "base", name: "Tambur taban sacı", t: tq, P: box4(-bl / 2, -wb / 2, bl / 2, wb / 2), holes: bs.map(([x, y]) => ({ x, y, d: clear(Mb) })) }), MD, place([bm, 0, -hd]));
  const floorAt = bs.map(([x, y]) => [-dx + y, -(bm + x)]); if (!slew) q.add({ ...boltPart("anchorb", Mb, 12 * Mb, { nut: 12 * Mb - SCREWS[Mb][2] - 8, head: false, cls: "8.8" }), name: `Ankraj saplaması M${Mb}×${12 * Mb}, somun`, std: "EN 1992-4'e göre seçilir" }, ...floorAt.map(([x, y]) => place([x, y, tq - (12 * Mb - SCREWS[Mb][2] - 8)], [0, 0, 1], [0, 1, 0], [-1, 0, 0])));
  // rope: drum, mast, boom head, hook
  const zh = Math.max(900, tip[1] - 3000), R = [{ x: lead, y: -dx, z: hd, R: D.Dt / 2 }, { x: 0, y: 0, z: zp, R: R1 }, { x: mid + E.xs[0], y: tip[0], z: tip[1], R: R1 }], M0 = MY(0, 0);
  if (B) { const k = hookBlock(q, B, under(M0, place([mid, tip[0], zh]))), us = E.xs.slice(1), dy = dead ? [E.faces[1] + te / 2, y1, -down - sock.reach] : null; if (dead) q.add(socketPart("socket", sock), under(M0, place([mid + dy[0], tip[0] + y1, tip[1] - down])));
    B.R.h.forEach((h, i) => { R.push({ x: mid + h.x, y: tip[0], z: zh, R: R1 }); if (us[i] != null) R.push({ x: mid + us[i], y: tip[0], z: tip[1], R: R1 }); }); const Z = dead ? [mid + dy[0], tip[0] + dy[1], tip[1] + dy[2]] : [mid + k.ends[0][0], tip[0] + k.ends[0][1], zh + k.ends[0][2]]; R.push({ x: Z[0], y: Z[1], z: Z[2] });
  } else { q.add(socketPart("socket", sock), under(M0, place([mid + E.xs[0], tip[0] + R1, zh], [1, 0, 0], [0, -1, 0], [0, 0, -1]))); R.push({ x: mid + E.xs[0], y: tip[0] + R1, z: zh + sock.reach }); }
  q.add(ropeOf("rope", D.d, RTEXT(v), [ropeRound(R, R1)]), M0);
  let floor = 0;
  if (slew) {
    const pf = o.platform, td = 25, x0 = Math.floor(-dx - wb / 2 - 40), x1 = plate / 2 + 20, y = Math.round(Math.max(plate / 2, -Math.min(...floorAt.map((p) => p[1])) + 60, Math.max(...floorAt.map((p) => p[1])) + 60) + 20), yb = Math.min(Math.max(mast.b / 2, pf.b / 2 + 10), Math.max(pf.b / 2 + 10, e - o.bolt - pf.b / 2));
    const hb = floorAt.filter(([, w]) => Math.abs(Math.abs(w) - yb) > pf.b / 2 + Mb + 6); // a beam under a bolt would be in its way
    q.add(platePart({ key: "deck", name: "Platform sacı", t: td, P: box4(x0, -y, x1, y, 20), holes: [...spots.map(([x, w]) => ({ x, y: w, d: clear(o.bolt) })), ...hb.map(([x, w]) => ({ x: +x.toFixed(2), y: +w.toFixed(2), d: clear(Mb) }))], notes: ["Platform kirişlerine kesikli köşe kaynak a6, 100 (200)", ...(hb.length < 4 ? ["Tambur taban sacı ayrıca çepeçevre köşe kaynak a6 ile bağlanır"] : [])] }), place([0, 0, -td]));
    const dn = (list, z) => list.map(([x, w]) => place([x, w, z], [0, 0, -1], [0, 1, 0], [1, 0, 0]));
    q.add(through("mbolt", o.bolt, tb + td), ...dn(spots, tb)); if (hb.length) q.add(through("dbolt", Mb, tq + td), ...dn(hb, tq));
    const g = slewingGear(q, slew, { zt: -td, beam: pf, yb, x0, bolt: o.anchor }); floor = g.floor; stay(o.anchor, floor + 40, [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (g.e - 60), j * (g.e - 60)])));
  }
  q.asm = asmSpec(q, { views: OPEN, dims: [{ v: "front", k: "h", a: [-dx, hd], b: [0, floor], side: -1 }, { v: "front", k: "h", a: [0, floor], b: [tip[0], tip[1]], side: -1 }, { v: "front", k: "v", a: [-dx, floor], b: [0, zp], side: -1 }, ...(slew ? [{ v: "front", k: "v", a: [-dx, floor], b: [-dx, hd], side: -1 }] : [])], table: [["Kaldırma yükü", `${o.m} kg`], ["Kol boyu / açısı", `${Lb} mm / ${al}°`], ...(slew ? [["Kol döndürme", `${num(slew.n)} dev/dk, ${num(slew.gm.P)} kW`]] : [])], notes: slew ? ["Halatlar ve kablolar dönmeyi sınırlar; dönüş açısı durdurucularla sınırlandırılır"] : ["Direk dönmez; döndürme hesapta kapatıldı"] });
  return q;
}

// ---------- traction sheave of a lift ----------
function elevator(v, o) {
  const q = set("Asansör tahrik kasnağı"), { d, n, Dt, p } = o, B = roundUp(o.B, 5), W = (n - 1) * p + 2 * (d + 8), be = (o.be * Math.PI) / 180, r = d / 2, c0 = (W - (n - 1) * p) / 2, rc = Dt / 2;
  const rim = (x) => { const Ro = rc + 0.15 * d, h = r * Math.sin(be / 2), dy = r * Math.cos(be / 2), P = [[x, Ro]]; for (let i = 0; i < n; i++) { const c = x + c0 + i * p; P.push([c - r, Ro], { p: [c - r, rc], arc: [[c, rc], r, Math.PI, 1.5 * Math.PI - be / 2] }, [c - h, rc - dy], [c - h, rc - r - 0.15 * d], [c + h, rc - r - 0.15 * d], { p: [c + h, rc - dy], arc: [[c, rc], r, 1.5 * Math.PI + be / 2, 2 * Math.PI] }, [c + r, rc], [c + r, Ro]); } P.push([x + W, Ro]); return P; };
  const hub = roundUp(1.7 * B, 5), Lh = Math.max(W, roundUp(1.2 * B, 5)), b = rollerFor2(Math.max(40, B - 15), o.F / 2, o.rpm, 20000), wall = b.D < 60 ? 20 : 24, h = b.B + 12, dc = B + 10, rB = shaftRing(B), rb = shaftRing(b.d), M = place([0, 0, 0]); if (b.d >= B) throw new Error("Kasnak mili bu kuvvetin istediği yatak için ince; mil çapını büyütün");
  q.add(discPart({ key: "sheave", name: "Tahrik kasnağı", mat: "Dökme demir", text: "EN-GJS-600-3", keyed: true, bore: [{ L: Lh, d: B, fit: "H7" }], S: [...(Lh > W ? [{ L: (Lh - W) / 2, d: hub }] : []), { L: W, d: Dt + 0.3 * d, prof: rim }, ...(Lh > W ? [{ L: (Lh - W) / 2, d: hub }] : [])], table: [["Halat", `${n} × Ø${d}`], ["Kanal aralığı", `${p} mm`], ["Alt kesik açısı", `${o.be}°`], ["Halat ekseni çapı", `Ø${Dt}`]], notes: ["Kanal sertliği 200 HB ile 240 HB arasında, kanallar arası fark en çok 20 HB", "Kanal dipleri arasında çap farkı en çok 0,05"] }), place([-Lh / 2, 0, 0]));
  const xA = Lh / 2 + 24 + h / 2 + 14, xB = -Lh / 2 - 24 - h / 2 - 14, s0 = xB - b.B / 2 - rb.m - 5, dd = stub(b.d), a1 = xA + b.B / 2 + rb.m + 4, L = lidOf(b.D, wall), foot = roundUp(Dt / 2 + 60, 10), tb = 25;
  const seg = [seat(b.d, xB + b.B / 2 - s0, { fit: "k6" }), seat(B, -Lh / 2 - xB - b.B / 2, { fit: "h6" }), seat(B, Lh, { fit: "k6", key: 1 }), seat(dc, xA - b.B / 2 - Lh / 2), seat(b.d, a1 - (xA - b.B / 2), { fit: "m6" }), seat(dd, xA + h / 2 + L.t + 12 - a1), seat(dd, roundUp(1.6 * dd, 5), { fit: "k6", key: 1 })].map((s) => ({ ...s, L: +s.L.toFixed(3) }));
  q.add(shaftPart({ key: "shaft", name: "Kasnak mili", seg, bearings: [0, 4], taps: { right: [endOf(dd).M, endOf(dd).deep] }, rings: [{ x: +(xB - b.B / 2 - rb.m - s0).toFixed(3), r: rb, from: 0 }, { x: +(-Lh / 2 - rB.m - s0).toFixed(3), r: rB }, { x: +(xA + b.B / 2 - s0).toFixed(3), r: rb }], spec: {} }), place([s0, 0, 0])); q.parts.at(-1).spec.notes.push("Tahrik ucu redüktörün kaplinine göre bağlanır");
  q.add(ringOn("ringh", rB), place([-Lh / 2 - rB.s, 0, 0])); q.add(ringOn("ringb", rb), place([xB - b.B / 2 - rb.s, 0, 0]), place([xA + b.B / 2, 0, 0])); q.add(rollerBearing("bearing", b), place([xA - b.B / 2, 0, 0]), place([xB - b.B / 2, 0, 0])); keyOn(q, "key", seg, 2, [place([s0, 0, 0])]); keyOn(q, "dkey", seg, 6, [place([s0, 0, 0])]);
  const od = b.D + 2 * wall, w = roundUp(Math.max(od / 2 + 60, 0.45 * Dt), 5), pl = shaped({ key: "stand", name: "Yatak plakası", t: wall, P: [[-w, -foot], [w, -foot], [w, -foot + 50], [od / 2 + 18, od / 2 - 10, 20], [od / 2, od / 2 + 15, 15], [-od / 2, od / 2 + 15, 15], [-od / 2 - 18, od / 2 - 10, 20], [-w, -foot + 50]].map((q1) => q1.map(Math.round)), holes: [{ x: 0, y: 0, d: b.D, fit: "H7", main: 1 }], boss: { x: 0, y: 0, d: od, h, a: 8 }, taps: [0, 1].map((low) => ({ x: 0, y: 0, ...lidTaps(b.D, wall, low) })), notes: ["Alt kenarı taban sacına iki yandan köşe kaynak a7", "Yataklar kaynaktan sonra iki plakada tek kurulumda işlenir"] });
  q.add(pl, onto([xA - wall / 2, 0, 0]), onto([xB - wall / 2, 0, 0]));
  lidOn(q, "la", b.D, wall, 6, dc, M, xA - h / 2, -1); lidOn(q, "lb", b.D, wall, 6, b.d, M, xA + h / 2, 1); lidOn(q, "lc", b.D, wall, 4.5, B, M, xB + h / 2, 1); lidOn(q, "ld", b.D, wall, 4.5, 0, M, xB - h / 2, -1);
  const LB = roundUp(xA - xB + wall + 160, 10), wb = 2 * (w + 60), Ma = 20, slot = [Math.ceil(W / 2 + 15), Math.ceil(Dt / 2 + d + 20)], S2 = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (LB / 2 - 40), j * (wb / 2 - 30)]));
  q.add(platePart({ key: "base", name: "Taban sacı", t: tb, P: box4(-LB / 2, -wb / 2, LB / 2, wb / 2), holes: S2.map(([x, y]) => ({ x, y, d: clear(Ma) })), extra: (m, body) => m.add("slot", "extrude", "Halat açıklığı", { sketch: m.sketch("slotsk", "Halat açıklığı", { std: "XY", d: 0 }, [-1, 1].flatMap((i) => outline(corners(box4(-slot[0], i * rc - d - 15, slot[0], i * rc + d + 15)), `s${i + 1}`))), op: "cut", h: tb, flip: 1, target: body }), dims: [{ v: "front", k: "h", a: [-slot[0], rc + d + 15], b: [slot[0], rc + d + 15], side: 1 }, { v: "front", k: "v", a: [slot[0], rc - d - 15], b: [slot[0], rc + d + 15], side: 1 }, { v: "front", k: "v", a: [-slot[0], -rc - d - 15], b: [-slot[0], rc + d + 15], side: -1 }], notes: ["Halat açıklıklarının köşeleri R10"] }), place([0, 0, -foot - tb]));
  q.add(ropeOf("rope", d, `${n} halat`, Array.from({ length: n }, (_, i) => { const x = -W / 2 + c0 + i * p; return { pts: [[x, -rc, -foot - 200], [x, -rc, rc], [x, rc, rc], [x, rc, -foot - 200]], r: +(0.998 * rc).toFixed(3) }; })), M);
  q.asm = asmSpec(q, { whole: ["shaft", "bearing", "key", "dkey", "rope"], dims: [{ v: "front", k: "v", a: [-LB / 2, -foot - tb], b: [s0, 0], side: -1 }, { v: "front", k: "h", a: [-LB / 2, -foot - tb], b: [LB / 2, -foot - tb], side: -1 }], fits: [{ v: "front", a: [0, -B / 2], b: [0, B / 2], text: `Ø${B} H7/k6` }] });
  return q;
}
export const HOISTS = { bridge, mono, tackle, jib, elevator, tower: (v, o) => skid("Kule vinç kaldırma takımı", v, o), winch: (v, o) => skid("Çekme vinci", v, o) };
