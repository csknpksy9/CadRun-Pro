// Ropes, drums and sheaves of cranes, lifts and winches, with the steel parts that carry them. Same form as in machcalc.js.
// `out` holds what the project models are built from (machasm.js).
import { PI, deg, line, need, num, rad, roundUp, same, say, sel, upTo } from "./machfields";
import { HOOK_CLASSES, hookFor } from "./machhook";
import { clampsOf, drumOf, fleetOf, headOf, highest, hungFrame, sheaveRows, sheaves, skidOf, trolleyOf, upperOf, withTop } from "./machblock";
import { WHEELS, carriage, rollerFor, shaftFor, slewing, travel, travelRows } from "./machdrive";
import { measuresOf, sizesOf } from "./profiles";

const G = 9.81;
// ISO 4308-1 by group of the mechanism M1 … M8: [rope safety Zp, drum h1, sheave h2]
export const GROUPS_M = [[3.15, 11.2, 12.5], [3.35, 12.5, 14], [3.55, 14, 16], [4, 16, 18], [4.5, 18, 20], [5.6, 20, 22.4], [7.1, 22.4, 25], [9, 25, 28]];
const ROPES = [6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40], SIZES = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300];
const BUILD = [["0.33", "6×19, 6×36 lif özlü"], ["0.356", "6×19, 6×36, 8×19, 8×36 çelik özlü"], ["0.328", "18×7 dönmeye dayanıklı"], ["0.36", "35(W)×7 dönmeye dayanıklı"], ["0.293", "8×19, 8×36 lif özlü"], ["0.424", "Sıkıştırılmış 6×K36"]];
const rope = (d, R = 1770) => [sel("dh", "Halat çapı", String(d), ROPES.map((x) => [String(x), `Ø${x} mm`])), sel("R", "Tel dayanımı", String(R), same([1570, 1770, 1960, 2160])), sel("K", "Halat yapısı", "0.356", BUILD), num("Fk", "Katalog kopma kuvveti (0: hesapla)", "kN", 0)];
const group = (g) => sel("gr", "Mekanizma grubu", String(g), GROUPS_M.map((r, i) => [String(i + 1), `M${i + 1} (Zp = ${say(r[0])})`]));
const EM = sel("em", "Makara yatağı", "0.98", [["0.98", "Rulmanlı (0,98)"], ["0.96", "Kaymalı (0,96)"]]), ETA = num("ed", "Tahrik verimi", "", 0.9);
const LOAD = (m, mh, phi) => [num("m", "Kaldırılan yük", "kg", m), num("mh", "Kanca bloğu", "kg", mh), num("phi", "Dinamik katsayı", "", phi)];
const HOOK = sel("hc", "Kanca dayanım sınıfı", "P", HOOK_CLASSES);
const hookRows = (h, F, gr) => [["Kanca", `no. ${say(h.no)} ${h.cls}`, `(DIN 15401-1, M${Math.max(3, gr)} için en çok ${h.load} kg)`, true], ["Kanca rulmanı", h.bearing, `(durağan emniyet ${say(h.C0 / F)})`, h.C0 >= F]];
const DRUM = (Dt, Dm, H, vh) => [num("Dt", "Tambur çapı (halat ekseni)", "mm", Dt), num("Dm", "Makara çapı (halat ekseni)", "mm", Dm), num("H", "Kaldırma yüksekliği", "m", H), num("vh", "Kaldırma hızı", "m/dk", vh)];
const WALL = (s) => [num("sw", "Tambur et kalınlığı", "mm", s), num("sd", "Tambur basma sınırı", "MPa", 100)];
const STEEL = num("ss", "Çelik yapı gerilme sınırı", "MPa", 157);

// Efficiency of n parts of rope with k guide sheaves before them
export const tackleEff = (e, n, k = 0) => (e ** k * (1 - e ** n)) / (n * (1 - e));
function ropeCheck(v, S, gr) {
  const d = +v.dh, [Zp, h1, h2] = GROUPS_M[gr - 1], Fm = v.Fk > 0 ? 1000 * v.Fk : v.K * d * d * v.R, Z = Fm / S, want = d * Math.sqrt(Zp / Z);
  return { d, Z, rows: [["Halatta en büyük kuvvet", S, "N"], ["Halat emniyeti", Z, `(en az ${say(Zp)})`, Z >= Zp], ["Gereken halat çapı", want, `mm (Ø${upTo(want, ROPES)})`], ["Tambur / halat çapı", v.Dt / d, `(en az ${say(h1)})`, v.Dt / d >= h1], ...(v.Dm ? [["Makara / halat çapı", v.Dm / d, `(en az ${say(h2)})`, v.Dm / d >= h2]] : [])], steps: [["Kopma kuvveti", v.Fk > 0 ? "katalogdan" : "Fmin = K·d²·Rr", `${say(Fm / 1000)} kN`], ["Halat emniyeti", "Z = Fmin/S", say(Z)]] };
}
const drumWall = (D, lim) => [["Tambur cidarında basma", D.sd, `MPa (en çok ${say(lim)})`, D.sd <= lim]];
const motor = (F, vh, eta) => (F * vh) / 60000 / eta;

// ---------- rolled sections ----------
export function rolled(k, s) { const [h, b, tw, tf, r] = measuresOf(k, s), hi = h - 2 * tf, c = 0.2146 * r * r, y = h / 2 - tf - 0.2234 * r; return { k, s, h, b, tw, tf, r, A: 2 * b * tf + hi * tw + 4 * c, I: (b * h ** 3 - (b - tw) * hi ** 3) / 12 + 4 * c * y * y, get W() { return (2 * this.I) / h; }, get q() { return this.A * 7.85e-6 * G; } }; }
// The first size that meets test(section)
export function choose(k, test) { const s = sizesOf(k).map((q) => rolled(k, q)).find(test); need(s, `Bu yük ve açıklık için ${k} profillerinin en büyüğü de yetmiyor; açıklığı küçültün veya kutu kiriş kullanın`); return s; }
// Lateral torsional buckling of a beam held at its ends only (EN 1993-1-1, 6.3.2.2, S355): share of the resistance that is used
export function tilting(s, L, M) { const hi = s.h - 2 * s.tf, Iz = (2 * s.tf * s.b ** 3 + hi * s.tw ** 3) / 12, It = (2 * s.b * s.tf ** 3 + hi * s.tw ** 3) / 3, Iw = (Iz * (s.h - s.tf) ** 2) / 4, N = (PI * PI * 210000 * Iz) / (L * L), Mcr = 1.35 * N * Math.sqrt(Iw / Iz + (80770 * It) / N), l2 = (s.W * 355) / Mcr, a = s.h / s.b > 2 ? 0.34 : 0.21, f = 0.5 * (1 + a * (Math.sqrt(l2) - 0.2) + l2), x = Math.min(1, 1 / (f + Math.sqrt(f * f - l2))); return (1.5 * M) / ((x * s.W * 355) / 1.1); }
// Bending of the lower flange under a wheel (EN 1993-6, table 5.2): the greatest equivalent stress with that of the beam
export function flangeStress(s, R, sg, in0 = 15) { const l = (2 * in0) / (s.b - s.tw), e = Math.exp, q = R / (s.tf * s.tf), at = (cx, cy) => { const x = sg + cx * q, y = cy * q; return Math.max(Math.sqrt(x * x + y * y - x * y), Math.sqrt((sg - cx * q) ** 2 + y * y + (sg - cx * q) * y)); }; return Math.max(at(0.05 - 0.58 * l + 0.148 * e(3.015 * l), -2.11 + 1.977 * l + 0.0076 * e(6.53 * l)), at(2.23 - 1.49 * l + 1.39 * e(-18.33 * l), 10.108 - 7.408 * l - 10.108 * e(-1.364 * l))); }
export function girder(k, P, stat, L, ss, lim, wheel = 0) {
  const M = (s) => (P * L) / 4 + (s.q * L * L) / 8, y = (s) => (stat * L ** 3) / (48 * 210000 * s.I) + (5 * s.q * L ** 4) / (384 * 210000 * s.I), lt = (s) => tilting(s, L, M(s)), fl = (s) => (wheel ? flangeStress(s, wheel, M(s) / s.W) : 0), top = 1.35 * ss, s = choose(k, (q) => M(q) / q.W <= ss && y(q) <= L / lim && lt(q) <= 1 && fl(q) <= top);
  return { s, L, sg: M(s) / s.W, y: y(s), rows: [["Kirişte yanal burulma", lt(s), "(dayanım payı, en çok 1)", true], ...(wheel ? [["Tekerlek altında başlık gerilmesi", fl(s), `MPa (en çok ${say(top)})`, true]] : []), ["Seçilen kiriş", `${k} ${s.s}`, ""], ["Kiriş gerilmesi", M(s) / s.W, `MPa (en çok ${say(ss)})`, true], ["Kiriş sehimi", y(s), `mm (en çok ${say(L / lim)})`, true]] };
}

const REEV = [["21", "2/1: 2 kol, tek halat"], ["41", "4/1: 4 kol, tek halat"], ["42", "4/2: 4 kol, ikiz halat"], ["61", "6/1: 6 kol, tek halat"], ["62", "6/2: 6 kol, ikiz halat"], ["82", "8/2: 8 kol, ikiz halat"], ["122", "12/2: 12 kol, ikiz halat"]];
const hoist = (mono) => ({
  // Source: ISO 4308-1, Rudenko; EN 13001 ile ayrıca doğrulanmalı
  label: mono ? "Monoray Vinç" : "Köprülü Vinç", group: "vinc", icon: "Construction",
  note: "Halat, tambur, makara, kanca bloğu ve kiriş. Kaldırma makinesi yetkili kuruluş onayı ister; bu ön tasarımdır, EN 13001 ile ayrıca doğrulanmalıdır.",
  inputs: [...(mono ? LOAD(3200, 40, 1.15) : LOAD(10000, 250, 1.2)), sel("rv", "Halat düzeni", mono ? "41" : "42", REEV), EM, HOOK, ...rope(mono ? 14 : 16), group(mono ? 4 : 5), ...(mono ? DRUM(260, 260, 6, 5) : DRUM(400, 450, 10, 6)), ...WALL(mono ? 10 : 20), num("bm", "İkiz halatta iki sarım arası", "mm", mono ? 80 : 100), ETA, num("mt", "Araba kütlesi", "kg", mono ? 260 : 1800), num("kw", "Ray (başlık) temas genişliği", "mm", mono ? 30 : 45), num("Ls", "Kiriş açıklığı", "mm", mono ? 4000 : 12000), STEEL, num("lim", "Sehim sınırı L /", "", mono ? 500 : 750), num("vt", "Araba hızı", "m/dk", 20), ...(mono ? [] : [num("vk", "Vinç yürüme hızı", "m/dk", 40), num("kr", "Yol rayı başlık genişliği", "mm", 55), num("em2", "Arabanın raya en yakın uzaklığı", "mm", 1000)]), num("ta", "Hızlanma süresi", "s", 5)],
  run(v) {
    const a = +v.rv % 10, n = Math.floor(v.rv / 10), ns = n / a, e = +v.em, es = tackleEff(e, ns), F = (v.m + v.mh) * G * v.phi, S = F / (n * es), C = ropeCheck(v, S, +v.gr), nt = (v.vh * ns * 1000) / (PI * v.Dt), P = motor(F, v.vh, es * v.ed), D = drumOf({ d: C.d, Dt: v.Dt, S, a, len: v.H * ns, gap: v.bm, wall: v.sw, P, n: nt });
    const hook = hookFor(v.m, v.hc, +v.gr, F), k = mono ? 1 : 2, [B, U] = withTop({ d: C.d, Dm: v.Dm, n, a, F, hook, v: v.vh }, (q) => upperOf({ d: C.d, Dm: v.Dm, n, a, F, P: q.P, v: v.vh, mid: q.mid })), mt = v.m + v.mh + v.mt; 
    // the trolley: two carriages with channels between them, or side plates on the lower flange with a frame under them
    let T, tr0, tr, Rw, Dw, axle, g, share, frame;
    if (mono) {
      const first = (s) => { const base = Math.max(400, 3 * 80), f = hungFrame({ block: B, drum: D, F, b: s.b, ss: v.ss, base }); return { ...f, base }; }; let s0 = { b: 120 };
      for (let i = 0; i < 3; i++) { frame = first(s0); share = frame.share; Rw = (share * (F + Math.max(v.mt, frame.mass) * G)) / 2; g = girder("IPE", F + Math.max(v.mt, frame.mass) * G, (v.m + v.mh + Math.max(v.mt, frame.mass)) * G, v.Ls, v.ss, v.lim, Rw); s0 = g.s; }
      Dw = Math.max(80, upTo(Rw / (5.6 * v.kw), WHEELS)); axle = shaftFor(Rw * 40, 0, 100);
      tr0 = travel({ m: mt, v: v.vt, ta: v.ta, D: Dw, d: axle, wheels: 4, driven: 2, motors: 2 }); const tb = rollerFor(Math.max(25, shaftFor(Rw * 45, tr0.T, 90)), Rw * 2, tr0.n), fb = rollerFor(Math.max(20, axle), Rw * 1.3, tr0.n); Dw = upTo(Math.max(Dw, fb.D + 26, tb.d + 30), WHEELS); tr0 = travel({ m: mt, v: v.vt, ta: v.ta, D: Dw, d: axle, wheels: 4, driven: 2, motors: 2 }); tr = { D: Dw, k: v.kw, t: tr0, br: tb, ds: tb.d + 5, free: fb };
    } else {
      T = trolleyOf({ block: B, drum: D, F, mt: v.mt, m: mt, k: v.kw, v: v.vt, ta: v.ta, ss: v.ss }); share = T.share; tr0 = T.c.t; Rw = T.c.Rw; Dw = T.c.D;
      g = girder("HEB", share * (F + v.mt * G), share * (v.m + v.mh + v.mt) * G, v.Ls, v.ss, v.lim);
    }
    const gauge = mono ? 0 : T.gauge; let c = null;
    if (!mono) { need(v.em2 >= 0 && v.em2 < v.Ls / 2, "Arabanın raya en yakın uzaklığı açıklığın yarısından küçük olmalı"); const R = (share * (F + v.mt * G) * (v.Ls - v.em2)) / v.Ls + (g.s.q * v.Ls) / 2; c = carriage({ R, gauge, wide: g.s.b, Ls: v.Ls, k: v.kr, ss: v.ss, m: mt + (2 * g.s.q * v.Ls) / G + 900, v: v.vk, ta: v.ta }); }
    const z0 = highest(D, B.R, mono ? frame.at : T.at, mono ? 500 : 700), fleet = fleetOf(D, B.R, mono ? frame.at : T.at, v.H, z0), cl = clampsOf(S, D.clampM), tb = mono ? tr.br : T.c.br; D.clamps = cl.n;
    const grade = [["Halatın sapma açısı", fleet, "° (en çok 4)", fleet <= 4], ["Kanca makarasının tambura en yakın yeri", z0, "mm"], ["Halat bağlaması", `${cl.n} × M${D.clampM}`, `(kalan kuvvet ${say(cl.rest)} N)`, true], ["Araba şasisi", `2 × UPN ${(mono ? frame : T).s.s}`, `(${say((mono ? frame : T).sg)} MPa, en çok ${say(v.ss)})`, true], ...(mono ? [["Karşı ağırlık", frame.cw, "kg"]] : [["Araba ray açıklığı", gauge, "mm"], ["Araba tekerlek aralığı", T.c.wb, "mm"]]), ...travelRows("Araba", tr0), ["Araba tekerlek rulmanı", tb.name, `(${say(tb.h)} saat, en az 6300)`, tb.h >= 6300], ...(c ? [["Baş kiriş", `2 × UPN ${c.s.s}`, `(${say(c.sg)} MPa, en çok ${say(0.7 * v.ss)})`, true], ["Baş kiriş tekerlek aralığı", c.wb, `mm (açıklık / ${say(v.Ls / c.wb)})`], ["Baş kiriş tekerlek yükü", c.Rw, "N"], ...travelRows("Vinç", c.t, c.D), ["Vinç tekerlek rulmanı", c.br.name, `(${say(c.br.h)} saat, en az 6300)`, c.br.h >= 6300]] : [])];
    return {
      out: { high: z0, trolley: mono ? tr : T, frame, gauge, carriage: c, kind: mono ? "mono" : "bridge", drum: D, block: B, upper: U, wheel: { D: Dw, k: v.kw, axle, n: 4 }, girder: g, S, m: v.m },
      warn: [...(mono && frame.mass > v.mt ? [`Araba yaklaşık ${frame.mass} kg geliyor; hesap bu kütleyle yapıldı`] : []), ...(fleet > 4 ? ["Halat tamburda 4° üstünde sapıyor; tambur çapını büyütün veya iki sarım arasını değiştirin"] : [])],
      rows: [["Halat düzeni", `${n}/${a} (kancada ${B.R.h.length}, arabada ${B.R.u.length} makara${a === 2 ? ", denge kolu" : ""})`, ""], ["Palanga verimi", es, ""], ...hookRows(hook, F, +v.gr), ...sheaveRows("Kanca makarası", B), ...(U.none ? [] : sheaveRows("Üst makara", U)), ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", nt, "dev/dk"], ["Kaldırma motoru", P, `kW (motor ${say(D.g.P)} kW, i = ${say(D.g.i, 3)})`], ["Araba tekerlek yükü", Rw, "N"], ["Araba tekerlek çapı", Dw, "mm (5,6 MPa ile)"], ...g.rows, ...grade],
      steps: [["Kaldırılan kuvvet", "F = (m + mh)·g·φ", `${say(F)} N`], ["Palanga verimi", "ηs = (1 − η^n)/(n·(1 − η))", say(es)], ["Halat kuvveti", "S = F/(n·ηs)", `${say(S)} N`], ...C.steps, ["Tambur boyu", "Lt = a·z·p + aralık, z = H·n/(π·Dt) + 5", `${say(D.L)} mm`], ["Tambur cidarı", "σ = S/(s·p)", `${say(D.sd)} MPa`], ["Kiriş", "M = P·L/4 + q·L²/8", `${say(g.sg)} MPa`], ["Araba yürüme direnci", "W = 2·G·(2f + µ·d)/D", `${say(tr0.W)} N`], ["Yürütme motoru", "P = maks(W·v/η, (W + 1,15·m·a)·v/(1,7·η))", `${say(tr0.gm.need * tr0.motors)} kW`], ...(c ? [["Baş kirişte eğilme", "M = R·(wb − aralık)/2", `${say(c.M / 1e6)} kN·m`]] : [])],
    };
  },
});

export const LIFTS = {
  jib: {
    // Source: ISO 4308-1; kolda eğilme ve basma
    label: "Kollu Döner Vinç", group: "vinc", icon: "Construction",
    note: "Halat tamburdan direk başındaki makaraya, oradan kol ucundaki makaraya gider. Kaldırma makinesi yetkili kuruluş onayı ister; bu ön tasarımdır.",
    inputs: [num("m", "Yük (kanca bloğuyla)", "kg", 5000), num("phi", "Dinamik katsayı", "", 1.15), num("hd", "Tamburun yerden yüksekliği", "mm", 600), num("hm", "Direk makarasının tamburdan yüksekliği", "mm", 6000), num("dx", "Direk makarasının tamburdan uzaklığı", "mm", 1500), num("Lb", "Kol boyu", "mm", 5000), num("al", "Kol açısı", "°", 40), sel("nf", "Kancadaki makara", "1", same([0, 1, 2, 3])), sel("dead", "Halatın sabit ucu", "tip", [["tip", "Kol ucunda"], ["block", "Kanca bloğunda"]], { when: (v) => v.nf !== "0" }), EM, { ...HOOK, when: (v) => v.nf !== "0" }, ...rope(16), group(5), ...DRUM(320, 320, 8, 8), ...WALL(20), ETA, STEEL, sel("slew", "Kol döndürme", "1", [["1", "Motorlu, döner tabla yatağıyla"], ["0", "Yok, direk tabana sabit"]]), num("ns", "Döndürme hızı", "dev/dk", 1, { when: (v) => v.slew !== "0" }), num("ta", "Döndürmede hızlanma süresi", "s", 5, { when: (v) => v.slew !== "0" })],
    run(v) {
      const nf = +v.nf, n = nf === 0 ? 1 : v.dead === "tip" ? 2 * nf : 2 * nf + 1, e = +v.em, F = v.m * G * v.phi, ep = tackleEff(e, n, 2), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw, P: motor(F, v.vh, ep * v.ed), n: (v.vh * n * 1000) / (PI * v.Dt) }); D.clamps = clampsOf(S, D.clampM).n;
      const a = rad(v.al), P1 = [v.dx, v.hm], u = [Math.cos(a), Math.sin(a)], L1 = Math.hypot(...P1), back = P1.map((q) => -q / L1), S1 = S * e, R1 = [0, 1].map((i) => S * back[i] + S1 * u[i]), R2 = [-S1 * u[0], -S1 * u[1] - F], N = -(R2[0] * u[0] + R2[1] * u[1]), Q = -(R2[0] * -u[1] + R2[1] * u[0]), wrap = (p, q) => 180 - deg(Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1]))));
      const Mb = Q * v.Lb, boom = choose("HEB", (s) => N / s.A + Mb / s.W <= v.ss), Mm = F * v.Lb * u[0] + Math.abs(R1[0] + R2[0]) * v.hm, mast = choose("HEB", (s) => (F + S) / s.A + Mm / s.W <= v.ss && s.h >= boom.h), fleet = deg(Math.atan(D.L / 2 / L1)), y = (Q * v.Lb ** 3) / (3 * 210000 * boom.I);
      const hook = nf ? hookFor(v.m, v.hc, +v.gr, F) : null, least = roundUp(1.5 * mast.h + 260, 20), plate = Math.max(least, roundUp(Math.min(Mm / (2 * 150 * 1473) + 120, least + 500), 20)), Fa = Mm / (2 * (plate - 120)), bolt = [[16, 157], [20, 245], [24, 353], [30, 561], [36, 817], [42, 1121], [48, 1473]].find((b) => Fa / b[1] <= 150) || [48, 1473];
      // slewing: the platform, the mast, the boom and the drum turn with the load
      const Rl = (v.Lb * u[0]) / 1000, own = ((mast.q * v.hm + boom.q * v.Lb) / G + 1200), V = own * G + F, sl = v.slew === "0" ? null : slewing({ M: Mm, V, J: v.m * Rl * Rl + (((boom.q * v.Lb) / G) * Rl * Rl) / 3 + 900 * (v.dx / 1000) ** 2, n: v.ns, ta: v.ta }), pf = sl && choose("HEB", (s) => Mm / 2 / s.W <= v.ss && s.h >= 160), bed = sl ? sl.m * (sl.z[1] + 2) + 180 : 0, Fb = sl ? Mm / (2 * (bed - 120)) : 0, foot = [[16, 157], [20, 245], [24, 353], [30, 561], [36, 817], [42, 1121], [48, 1473]].find((b) => Fb / b[1] <= 150) || [48, 1473];
      const [B, end] = withTop({ d: C.d, Dm: v.Dm, n: nf ? n : 2, F: nf ? F : 2 * F, hook, v: v.vh }, (w) => headOf({ B: nf ? w : { ...w, R: { h: [], u: [] } }, S, q: Math.max(Math.hypot(...R2) / (nf || 1), 2 * S), F: Math.hypot(...R2), v: v.vh })), top = sheaves({ d: C.d, Dm: v.Dm, q: Math.hypot(...R1), n: D.n, places: (P, w) => ({ xs: [0], faces: [-w / 2 - 4, w / 2 + 4] }) }); top.t = Math.max(12, top.lock.M, roundUp(top.q / (2 * top.pin * 80), 2));
      const turn = sl ? [["Döner tabla yatağı", `Ø${sl.D}, ${sl.Z} × Ø${sl.Dw}`, `(durağan emniyet ${say(sl.safe)}, en az 1,45)`, true], ["Yatak cıvataları", `2 × ${sl.nb} × M${sl.db} 10.9`, `(${say(sl.sb)} MPa, en çok 300)`, true], ["Döndürme momenti", sl.T / 1e6, `kN·m (sürtünme ${say(sl.Mr / 1e6)}, ivme ${say(sl.Ma / 1e6)})`], ["Döndürme dişlisi", `m${sl.m}, ${sl.z[0]} / ${sl.z[1]}`, `(diş dibi ${say(sl.sF)} MPa, en çok 300)`, true], ["Döndürme motoru", sl.gm.P, `kW (gereken ${say(sl.gm.need, 2)} kW, i = ${say(sl.gm.i, 3)})`], ["Kanca ucunun hızı", (2 * PI * Rl * v.ns), "m/dk"], ["Platform kirişi", `2 × HEB ${pf.s}`, `(${say(Mm / 2 / pf.W)} MPa)`, true], ["Taban ankrajı", `4 × M${foot[0]}`, `${say(Fb / foot[1])} MPa (en çok 150)`, Fb / foot[1] <= 150]] : [];
      return {
        out: { slew: sl, platform: pf, anchor: foot[0], kind: "jib", drum: D, block: nf ? B : null, top: { ...top, F: Math.hypot(...R1), S }, end: { ...end, F: Math.hypot(...R2) }, boom, mast, plate, bolt: bolt[0], hd: v.hd, hm: v.hm, dx: v.dx, Lb: v.Lb, al: v.al, S, m: v.m },
        warn: y > v.Lb / 200 ? [`Kol ucu ${say(y)} mm çöküyor; kolu askı halatıyla destekleyin veya büyük profil seçin`] : [],
        rows: [["Taşıyan kol sayısı", n, ""], ["Palanga verimi", ep, ""], ...(hook ? [...hookRows(hook, F, +v.gr), ...sheaveRows("Kanca makarası", B)] : []), ...sheaveRows("Direk makarası", top), ...sheaveRows("Kol ucu makarası", end), ...C.rows, ["Direk makarasına gelen kuvvet", Math.hypot(...R1), `N (sarım ${say(wrap(back, u))}°)`], ["Kol ucu makarasına gelen kuvvet", Math.hypot(...R2), `N (sarım ${say(wrap(u.map((q) => -q), [0, -1]))}°)`], ["Kolda basma / dik kuvvet", `${say(N)} / ${say(Q)}`, "N"], ["Kol profili", `HEB ${boom.s}`, `${say(N / boom.A + Mb / boom.W)} MPa`, true], ["Direk profili", `HEB ${mast.s}`, `${say((F + S) / mast.A + Mm / mast.W)} MPa`, true], ["Kol ucu çökmesi", y, "mm"], [sl ? "Direk cıvatası" : "Ankraj cıvatası", `4 × M${bolt[0]}`, `${say(Fa / bolt[1])} MPa (en çok 150)`, Fa / bolt[1] <= 150], ["Halatın tamburdaki sapma açısı", fleet, "° (en çok 4)", fleet <= 4], ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", (v.vh * n * 1000) / (PI * v.Dt), "dev/dk"], ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"], ...turn],
        steps: [["Kaldırılan kuvvet", "F = m·g·φ", `${say(F)} N`], ["Palanga verimi", "ηp = η²·(1 − η^n)/(n·(1 − η))", say(ep)], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps, ["Kolda eğilme", "M = Q·Lb", `${say(Mb / 1e6)} kN·m`], ["Direk dibinde moment", "M = F·Lb·cos α + H·h", `${say(Mm / 1e6)} kN·m`], ...(sl ? [["En yüklü bilya", "Q = (4,37·M/D + V)/(z·sin 45°)", `${say(sl.Q)} N`], ["Yatak sürtünmesi", "Mr = µ/2·(4,4·M + V·D), µ = 0,006", `${say(sl.Mr / 1e6)} kN·m`]] : [])],
      };
    },
  },
  bridge: hoist(false),
  mono: hoist(true),
  tackle: {
    // Source: ISO 4308-1, makara verimleri
    label: "Palanga", group: "vinc", icon: "Link2",
    inputs: [num("m", "Yük (kanca bloğuyla)", "kg", 5000), num("phi", "Dinamik katsayı", "", 1.15), sel("nf", "Kancadaki makara", "2", same([1, 2, 3, 4, 5, 6])), sel("dead", "Halatın sabit ucu", "top", [["top", "Üst blokta"], ["block", "Kanca bloğunda"]]), num("ng", "Tambur yönünde ek makara", "", 1), EM, HOOK, ...rope(14), group(5), ...DRUM(320, 320, 8, 8), ...WALL(14), ETA],
    run(v) {
      const nf = +v.nf, n = v.dead === "top" ? 2 * nf : 2 * nf + 1, e = +v.em, F = v.m * G * v.phi, ep = tackleEff(e, n, v.ng), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw }), hook = hookFor(v.m, v.hc, +v.gr, F), [B, top] = withTop({ d: C.d, Dm: v.Dm, n, F, hook, v: v.vh }, (q) => headOf({ B: q, S, guides: Math.min(1, Math.max(0, Math.round(v.ng))), F: F + S, v: v.vh }));
      return { out: { kind: "tackle", drum: D, block: B, top: { ...top, F: F + S }, S, m: v.m }, warn: [], rows: [["Taşıyan kol sayısı", n, ""], ["Üst / alt makara", `${n - 1 - nf + Math.round(v.ng)} / ${nf}`, ""], ["Palanga verimi", ep, ""], ...hookRows(hook, F, +v.gr), ...sheaveRows("Kanca makarası", B), ...(top.none ? [] : sheaveRows("Üst makara", top)), ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", (v.vh * n * 1000) / (PI * v.Dt), "dev/dk"], ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"]],
        steps: [["Kaldırılan kuvvet", "F = m·g·φ", `${say(F)} N`], ["Palanga verimi", "ηp = η^k·(1 − η^n)/(n·(1 − η))", say(ep)], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps], charts: [{ title: "Kol sayısına göre halat kuvveti", unit: "N", xl: "kol", pts: line(1, 12, 11, (x) => F / (x * tackleEff(e, x, v.ng))) }] };
    },
  },
  tower: {
    // Source: ISO 4308-1, yük momenti sınırı
    label: "Kule Vinç Kaldırma Halatı", group: "vinc", icon: "TowerControl",
    inputs: [...LOAD(4000, 150, 1.2), num("R0", "Yükün kule ekseninden uzaklığı", "m", 30), num("Rk", "Kol boyu", "m", 50), num("Mz", "İzin verilen yük momenti", "kN·m", 1600), num("mz", "En büyük yük", "kg", 8000), sel("rv", "Kanca düzeni", "4", [["2", "2 kol"], ["4", "4 kol"]]), sel("ng", "Sapma makarası", "3", same([1, 2, 3, 4, 5, 6])), EM, HOOK, ...rope(14), group(5), ...DRUM(400, 400, 40, 30), ...WALL(16), ETA],
    run(v) {
      need(v.R0 > 0 && v.R0 <= v.Rk, "Yükün uzaklığı kol boyunu aşamaz"); const n = +v.rv, e = +v.em, F = (v.m + v.mh) * G * v.phi, ep = tackleEff(e, n, +v.ng), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw, P: motor(F, v.vh, ep * v.ed), n: (v.vh * n * 1000) / (PI * v.Dt) }), allow = (r) => Math.min(v.mz, (v.Mz * 1000) / (G * r) - v.mh), M = ((v.m + v.mh) * G * v.R0) / 1000, hook = hookFor(v.m, v.hc, +v.gr, F), [B, U] = withTop({ d: C.d, Dm: v.Dm, n, F, hook, v: v.vh }, (q) => upperOf({ d: C.d, Dm: v.Dm, n, F, P: q.P, v: v.vh })), sk = skidOf({ block: B, drum: D, F, S, ss: 157 }); D.clamps = clampsOf(S, D.clampM).n;
      return { out: { kind: "tower", drum: D, block: B, upper: U, skid: sk, S, m: v.m }, warn: ["Kule, kol, karşı ağırlık ve devrilme bu hesapta yoktur"], rows: [["Yük momenti", M, "kN·m"], ["Bu uzaklıkta izin verilen yük", allow(v.R0), "kg", v.m <= allow(v.R0)], ["Palanga verimi", ep, ""], ...hookRows(hook, F, +v.gr), ...sheaveRows("Kanca makarası", B), ...(U.none ? [] : sheaveRows("Üst makara", U)), ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Tambur şasisi", `2 × UPN ${sk.s.s}`, `(${say(sk.sg)} MPa, en çok 157)`, true], ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"], ["Yaklaşık halat boyu", 2 * v.Rk + v.H * n + 20, "m"]],
        steps: [["Kaldırılan kuvvet", "F = (m + mh)·g·φ", `${say(F)} N`], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps], charts: [{ title: "Uzaklığa göre izin verilen yük", unit: "kg", xl: "uzaklık m", min: 0, pts: line(Math.max(2, v.Rk / 20), v.Rk, 60, allow) }] };
    },
  },
  elevator: {
    // Source: EN 81-20 ve EN 81-50 (sadeleştirilmiş)
    label: "Asansör Tahrik Kasnağı", group: "vinc", icon: "ArrowUpDown",
    note: "Sürtünmeli tahrik, alttan kesik yarım daire kanal. Asansör onaylanmış kuruluş denetimi ister; bu ön tasarımdır.",
    inputs: [num("Pk", "Kabin kütlesi", "kg", 800), num("Q", "Beyan yükü", "kg", 630), num("psi", "Denge oranı", "", 0.5), sel("r", "Askı", "1", [["1", "1:1"], ["2", "2:1"]]), num("nr", "Halat sayısı", "", 4), num("dh", "Halat çapı", "mm", 10), num("Fb", "Bir halatın kopma kuvveti", "kN", 44.1), num("mr", "Halat kütlesi", "kg/m", 0.345), num("Dt", "Kasnak çapı", "mm", 400), num("al", "Sarım açısı", "°", 180), num("mu", "Halat sürtünmesi", "", 0.1), num("be", "Alt kesik açısı", "°", 95), num("v", "Beyan hızı", "m/s", 1), num("ab", "Acil fren ivmesi", "m/s²", 0.5), num("H", "Seyir yüksekliği", "m", 30), num("ed", "Tahrik verimi", "", 0.8), num("B", "Mil çapı", "mm", 80)],
    run(v) {
      need(v.nr >= 2 && v.dh > 0 && v.be < 160, "En az iki halat, uygun halat çapı ve kanal açısı yazın"); const r = +v.r, cw = v.Pk + v.psi * v.Q, mrc = v.nr * v.mr * v.H, T = (((v.Pk + v.Q) / r + mrc) * G) / v.nr, Sf = (1000 * v.Fb) / T, lim = v.nr >= 3 ? 12 : 16, b = rad(v.be), k = (4 * (1 - Math.sin(b / 2))) / (PI - b - Math.sin(b)), f = k * v.mu, wrap = rad(v.al), e1 = Math.exp(f * wrap), r1 = ((v.Pk + 1.25 * v.Q) / r + mrc) / (cw / r), e2 = Math.exp((f / (1 + v.v / 10)) * wrap), q = (((v.Pk + v.Q) / r + mrc) * (G + v.ab)) / ((cw / r) * (G - v.ab)), r2 = Math.max(q, 1 / q);
      const Fs = ((v.Pk + v.Q + cw) / r + mrc) * G, wd = Math.max(roundUp(1.6 * v.dh, 1), v.dh + 5);
      return { out: { kind: "elevator", d: v.dh, n: Math.round(v.nr), Dt: v.Dt, be: v.be, p: wd, B: v.B, F: Fs, rpm: (v.v * r * 60000) / (PI * v.Dt) }, warn: [], rows: [["Karşı ağırlık", cw, "kg"], ["Halat emniyeti", Sf, `(en az ${lim})`, Sf >= lim], ["Kasnak / halat çapı", v.Dt / v.dh, "(en az 40)", v.Dt / v.dh >= 40], ["Yüklemede T1/T2", r1, `(en çok ${say(e1)})`, r1 <= e1], ["Acil frende T1/T2", r2, `(en çok ${say(e2)})`, r2 <= e2], ["Kasnak miline gelen kuvvet", Fs, "N"], ["Kasnak devri", (v.v * r * 60000) / (PI * v.Dt), "dev/dk"], ["Motor gücü", ((1 - v.psi) * v.Q * G * v.v) / 1000 / v.ed, "kW"]],
        steps: [["Kanal katsayısı", "f = µ·4(1 − sin(β/2))/(π − β − sin β)", say(f)], ["Tutunma sınırı", "T1/T2 ≤ e^(f·α)", say(e1)], ["Bir halattaki kuvvet", "T = ((P + Q)/r + mh)·g/n", `${say(T)} N`]] };
    },
  },
  winch: {
    // Source: Çok katlı sarım, EN 14492-1'e göre pay
    label: "Çekme Vinci", group: "vinc", icon: "Anchor",
    inputs: [num("Fc", "Birinci katta çekme", "kN", 50), ...rope(20, 1960), num("Zp", "İstenen halat emniyeti", "", 5), num("Dt", "Tambur gövde çapı", "mm", 400), num("Lt", "Flanşlar arası", "mm", 500), num("Df", "Flanş çapı", "mm", 720), num("Lg", "Gereken halat boyu", "m", 150), num("Ls", "İlk makaraya uzaklık", "mm", 12000), num("v1", "Birinci katta hız", "m/dk", 20), num("kc", "Kat yükselme katsayısı", "", 0.866), num("sw", "Tambur et kalınlığı", "mm", 25)],
    run(v) {
      const d = +v.dh, D1 = v.Dt + d, M = (v.Fc * D1) / 2000, z = Math.floor(v.Lt / d), Fm = v.Fk > 0 ? v.Fk : (v.K * d * d * v.R) / 1000, Z = Fm / v.Fc, at = (i) => D1 + 2 * i * v.kc * d, one = (i) => (PI * at(i) * (z - (i % 2))) / 1000; need(z >= 3 && v.Fc > 0, "Tambur bu halat için çok kısa");
      const L = []; let sum = 0; while (sum < v.Lg && L.length < 30) { sum += one(L.length); L.push(sum); } let cap = 0, j = 0; while (at(j) + d <= v.Df - 3 * d && j < 60) cap += one(j++);
      const last = at(L.length - 1), free = (v.Df - last - d) / 2, fl = deg(Math.atan(v.Lt / 2 / v.Ls)), D = drumOf({ d, Dt: v.Dt, S: v.Fc * 1000, a: 1, len: 0, wall: v.sw, P: (v.Fc * v.v1) / 60 / 0.85, n: (v.v1 * 1000) / (PI * D1), plain: 1, L: v.Lt, Df: v.Df }), sk = skidOf({ drum: D, S: v.Fc * 1000, ss: 157 });
      return { out: { kind: "winch", drum: D, skid: sk, S: v.Fc * 1000 }, warn: [], table: { head: ["Kat", "Çap mm", "Toplam boy m", "Çekme kN", "Hız m/dk"], rows: L.map((q, i) => [String(i + 1), say(at(i)), say(q), say((v.Fc * D1) / at(i)), say((v.v1 * at(i)) / D1)]) },
        rows: [["Halat emniyeti", Z, `(en az ${say(v.Zp)})`, Z >= v.Zp], ["Kat sayısı", L.length, ""], ["Son katta çekme / hız", `${say((v.Fc * D1) / last)} kN / ${say((v.v1 * last) / D1)} m/dk`, ""], ["Flanş payı", free, `mm (en az ${say(1.5 * d)})`, free >= 1.5 * d], ["Tamburun aldığı halat", cap, "m", cap >= v.Lg], ["Halatın sapma açısı", fl, "° (en çok 1,25)", fl <= 1.25], ...D.rows.slice(2), ["Tambur şasisi", `2 × UPN ${sk.s.s}`, `(${say(sk.sg)} MPa, en çok 157)`, true], ["Şasi ankrajı", `8 × M${sk.anchor}`, `(${say(sk.sa)} MPa, en çok 100)`, sk.sa <= 100]],
        steps: [["Tambur torku", "M = F·(Dt + d)/2", `${say(M)} kN·m`], ["Kat çapı", "Di = Dt + d + 2(i − 1)·kc·d", `${say(last)} mm (son kat)`]] };
    },
  },
};
