// Travelling and slewing of cranes: resistance, motor, wheels, end carriages and the slewing ring. Calculations only;
// machcrane.js makes the parts. Forces N, lengths mm, masses kg, moments N·mm.
import { PI, rad, roundUp, say, upTo } from "./machfields";
import { toothForm } from "./machform";
import { BEARINGS } from "./machtables";
import { measuresOf, sizesOf } from "./profiles";

const G = 9.81;
export const WHEELS = [80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800];
// Diameter of a round part under bending and torque, rounded up to 5 mm
export const shaftFor = (M, T, s = 80) => roundUp(Math.cbrt((32 * Math.sqrt(M * M + 0.75 * T * T)) / (PI * s)), 5);

// ---------- geared motors ----------
const POWERS = [0.12, 0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132];
// Four pole motors: up to kW, frame size, diameter and length without the shaft, as makers list them
const FRAMES = [[0.18, 63, 126, 190], [0.37, 71, 142, 215], [0.75, 80, 158, 240], [1.5, 90, 178, 290], [3, 100, 198, 330], [4, 112, 220, 350], [7.5, 132, 260, 430], [15, 160, 315, 560], [22, 180, 350, 640], [30, 200, 390, 700], [45, 225, 440, 780], [55, 250, 490, 850], [90, 280, 550, 960], [132, 315, 620, 1100]];
// P: kW needed, n: speed of the output shaft. size: height of the housing, estimated from the torque
export function gearmotor(P, n) { const p = upTo(P, POWERS), [, frame, D, L] = FRAMES.find((f) => p <= f[0]) || FRAMES.at(-1), T = (9549.3 * P) / n; return { P: p, need: P, n, i: 1450 / n, T, frame, D, L, size: Math.max(roundUp(25 * Math.cbrt(T), 10), roundUp(1.1 * D, 10)) }; }

// Its outer sizes on a hollow shaft of this bore: s height, w length of the hollow shaft, low / high from the shaft down and up
export function motorSize(g, bore) { const s = Math.max(g.size, roundUp(2.6 * bore, 10)), w = roundUp(Math.max(0.55 * s, 1.5 * bore), 5); return { s, w, low: 0.45 * s, high: Math.max(0.95 * s, 0.5 * s + g.D / 2), side: Math.max(0.4 * s, g.D / 2), end: w + g.L, bore }; }
// Estimated mass of a geared motor in kg
export const motorMass = (g) => 0.3 * g.T ** 0.75 + 9 * g.P ** 0.9;

// ---------- travelling on rails ----------
// f 0.5 mm lever of the rolling friction, 0.02 of the bearings, twice that for the flanges (Rudenko); 15% grip on the rail
export function travel({ m, v, ta, D, d, wheels, driven, motors, eta = 0.85 }) {
  const W = (2 * m * G * (2 * 0.5 + 0.02 * d)) / D, vs = v / 60, Fa = (1.15 * m * vs) / ta, Ps = (W * vs) / 1000 / eta, Pa = ((W + Fa) * vs) / 1000 / eta / 1.7, n = (v * 1000) / (PI * D);
  return { W, Fa, Ps, Pa, n, a: vs / ta, grip: (0.15 * m * G * driven) / wheels / (W + Fa), T: ((W + Fa) * D) / 2 / motors, gm: gearmotor(Math.max(Ps, Pa) / motors, n), motors };
}
export const travelRows = (name, t, D) => [[`${name}: yürüme direnci`, t.W, "N"], [`${name}: hızlanma ivmesi`, t.a, "m/s²"], [`${name}: motor`, `${t.motors} × ${say(t.gm.P)} kW`, `(gereken ${say(t.gm.need)} kW, ${say(t.n)} dev/dk, i = ${say(t.gm.i, 3)})`], [`${name}: tekerlek tutunması`, t.grip, "(en az 1,2; boş araçla ayrıca bakın)", t.grip >= 1.2], ...(D ? [[`${name}: tekerlek çapı`, D, "mm"]] : [])];
// A ball bearing for the radial force R at n turns a minute: the smallest from the bore d that lives h hours (loads change: cubic mean 0.75)
export function rollerFor(d, R, n, h = 6300) { const life = (b) => ((b.C * 1000) / (0.75 * R)) ** 3 * (1e6 / (60 * n)), L = BEARINGS.filter((b) => b.d >= d).sort((a, b) => a.D - b.D || a.d - b.d), b = L.find((q) => life(q) >= h) || BEARINGS.at(-1); return { ...b, h: life(b) }; }

// ---------- end carriage of a bridge crane: two channels with two wheels between them ----------
// R: force of one girder on the carriage, gauge: distance of the girders, wide: flange of a girder, k: head of the rail
export function carriage({ R, gauge, wide, Ls, k, ss, m, v, ta, least = 140, buffer = 80 }) {
  const w = k + 40, gap = w + 44; // inside the channels: the wheel, 22 mm on each side for the nuts of the housings
  for (const size of sizesOf("UPN")) {
    const [h, b, tw, tf, r] = measuresOf("UPN", size); if (h < least) continue;
    const Rw = R + 1500, D = upTo(Math.max(Rw / (5.6 * k), h + 40), WHEELS), wb = roundUp(Math.max(Ls / 6, gauge + wide + D + 60), 100), A = 2 * b * tf + (h - 2 * tf) * tw, I = (b * h ** 3 - (b - tw) * (h - 2 * tf) ** 3) / 12, M = (Rw * (wb - gauge)) / 2, sg = M / ((4 * I) / h), n = (v * 1000) / (PI * D);
    const pre = travel({ m, v, ta, D, d: 60, wheels: 4, driven: 2, motors: 2 }), dmin = shaftFor((Rw * (gap + 30)) / 4, pre.T, 90) - 10, br = rollerFor(dmin, Rw / 2, n), house = br.D + 24, flange = house + 60, root = tf + (h > 300 ? 0.05 * ((b - tw) / 2) : 0.08 * (b / 2 - tw));
    if (sg > 0.7 * ss || flange > h - 2 * root - 2 * r + 2 || D < Rw / (5.6 * k)) continue;
    const t = travel({ m, v, ta, D, d: br.d, wheels: 4, driven: 2, motors: 2 });
    return { s: { k: "UPN", s: size, h, b, tw, tf, r, A }, w, gap, k, D, wb, gauge, Rw, sg, M, br, house, flange, L: wb + D + 160, t, buffer, ds: roundUp(br.d + 8, 5) };
  }
  throw new Error("Tekerlek yükü baş kiriş için çok büyük; ray başlığını genişletin veya açıklığı küçültün");
}

// ---------- slewing ring: four point ball bearing with outer teeth ----------
const RINGS = [[400, 20], [500, 22], [630, 25], [800, 30], [1000, 35], [1250, 40], [1600, 45], [2000, 50]];
const AS = { 12: 84.3, 16: 157, 20: 245, 24: 353 };
// M: tilting moment, V: weight, J: moment of inertia in kg·m², n: turns a minute, ta: time to full speed
export function slewing({ M, V, J, n, ta }) {
  const s45 = Math.sin(rad(45));
  for (const [D, Dw] of RINGS) {
    const Z = Math.floor((PI * D) / (1.12 * Dw)), Q = (4.37 * M) / (D * Z * s45) + V / (Z * s45), C = 40 * Dw * Dw; if (C < 1.45 * Q) continue;
    for (const db of [12, 16, 20, 24]) {
      const wall = roundUp(Dw / 2 + 2.9 * db, 2), pcd = [D - 2 * (Dw / 2 + 1.35 * db), D + 2 * (Dw / 2 + 1.35 * db)], nb = Math.floor((PI * pcd[0]) / (4 * db) / 4) * 4, Fb = (4 * M) / (nb * pcd[0]) - V / nb, sb = Fb / AS[db]; if (sb > 300) continue;
      const H = roundUp(2.4 * Dw + 10, 5), Mr = (0.006 / 2) * (4.4 * M + V * D), Ma = ((J * ((2 * PI * n) / 60)) / ta) * 1000, T = Mr + Ma, z1 = 17, Y = toothForm(z1, 0), b = H - 6;
      for (const m of [5, 6, 8, 10, 12]) {
        const z2 = Math.ceil((2 * (D / 2 + wall) + 2.5 * m) / m), d2 = m * z2, Ft = (2 * T) / d2, sF = ((1.5 * Ft) / (b * m)) * Y.YF * Y.YS; if (sF > 300) continue;
        const n1 = (n * z2) / z1, T1 = (T * z1) / z2, a = (m * (z1 + z2)) / 2 + 0.05 * m, d1 = m * z1, dp = Math.min(shaftFor(1.07 * Ft * (b / 2 + 45), T1, 90), Math.floor((0.55 * d1) / 5) * 5), bp = rollerFor(dp + 5, 2.4 * Ft, n1);
        return { D, Dw, Z, Q, safe: C / Q, wall, pcd, nb, db, sb, H, Mr, Ma, T, m, z: [z1, z2], b, sF, a, Ft, T1, n1, d: [d1, d2], dp, bp, gm: gearmotor((T1 * n1) / 9549300 / 0.8, n1), n };
      }
    }
  }
  throw new Error("Devrilme momenti döner tabla yatağı için çok büyük; kolu kısaltın veya döndürmeyi kapatın");
}
