// The side core of a die that is filled by gravity: a nose that closes a side hole, on a carrier that slides in the fixed half, and the cylinder on
// a stand beside the die that draws it out before the die opens. The metal presses on it only by its own height, so that no wedge has to hold it:
// the cylinder does. gravity.js calculates the rest of the die, sidecoremodel.js builds the parts; x runs across, y upwards, z the way the die opens, as in there.
import { CAPS } from "./diecalc";
import { CYL } from "./mouldslide";
import { need, roundUp } from "./machfields";

const PI = Math.PI;
const neat = (x) => +x.toFixed(4) + 0;
const f2 = (v) => String(+(+v).toFixed(2)).replace(".", ",");
const SAFE = 1.5;
export const RIB = { w: 6, z: 8, h: 8 }; // the ribs of the carrier, in grooves of the half
const LONG = 45; // how long the carrier is guided, at least
const FREE = 8; // between the drawn carrier and the stand
const CORE = { 8: 36.6, 10: 58, 12: 84.3, 16: 157 }; // mm², cross-section of a screw

export const oneSide = (p) => p.slides?.length === 1;
// win: the window as it stands { y0, y1, top, in, out }, grip: MPa with which the metal holds the nose, mu: share of it that resists the pull
export function sideCore(win, { grip, mu, ph, x, dies }) {
  need(ph >= 20 && ph <= 250, "Maça silindirinin basıncı 20 ile 250 bar arasında olmalı");
  const wide = win.y1 - win.y0;
  const depth = win.out - win.in;
  const S = Math.max(8, roundUp(depth + 5, 1));
  const Q = grip * mu * 2 * (wide + win.top) * Math.max(depth, 1) + 200; // 200 N for the coating that rubs in the guide
  const area = ([B, R]) => (PI * (B * B - R * R)) / 4;
  const c = CYL.find((q) => (area(q) * ph) / 10 >= SAFE * Q);
  need(c, "Yan maçayı çekecek silindir Ø80'den büyük çıkıyor; basıncı artırın ya da deliği kısaltın");
  const [B, R, w, h, L0, M, m] = c;
  const pulls = (area(c) * ph) / 10;
  const hb = roundUp(Math.max(win.top + 6, R + 10, RIB.z + RIB.h + 6), 1);
  const zr = neat(hb / 2);
  const sw = roundUp(Math.max(wide + 4, R + 16), 2);
  const y = neat((win.y0 + win.y1) / 2);
  const deep = Math.ceil(1.6 * M);
  const long = Math.max(LONG, deep + 10, roundUp(S + 20, 1)); // half of it stays guided when it is drawn
  // the stand: four sleeves with a screw through each carry the plate that bears the cylinder
  const bolt = [10, 12, 16].find((q) => pulls / 2 / CORE[q] <= 150);
  need(bolt, "Silindirin ayakları bu kuvveti taşımıyor; basıncı düşürün");
  const [cd] = CAPS[bolt];
  const sleeve = cd + 4;
  const off = neat(Math.max(sw / 2 + RIB.w + sleeve / 2 + 3, w / 2 + cd / 2 + 3)); // of the sleeves from the axis
  const span = 2 * off;
  const lift = Math.max(2 * (sleeve / 2 + 3), roundUp(h - 2 * m, 1)); // between their two rows
  const rows = [neat(Math.max(sleeve / 2 + 1, zr - lift / 2))];
  rows.push(neat(rows[0] + lift));
  const high = Math.max(h + 4, lift + sleeve + 4);
  const t = [16, 20, 25, 30, 35, 40].find(
    (q) => q >= CAPS[m][1] + 9 && (pulls * span) / 4 / ((high * q * q) / 6) <= 120,
  );
  need(t, "Silindirin plakası çok kalın çıkıyor; basıncı düşürün");
  const D = S + FREE;
  return {
    ...{ B, R, w, h, len: L0 + S, M, m, deep, S, Q, pulls, ph, hb, zr, sw, y, long, bolt, sleeve, off, rows, t, D, x },
    push: ((wide * win.top) / 1e6) * dies, // N, dies: pressure of the metal at the foot of the die in Pa
    need: Math.max(rows[1] + sleeve / 2 + 28, hb + 30, zr + h / 2 + 4), // thickness of the half, clear of its screws
    half: sw / 2 + RIB.w + 3,
    into: Math.max(0, 2 * bolt + 4 + 18 - 25), // by how much the pillars stand farther in, clear of its screws
    stands: neat(D + t + L0 + S), // out from the die
  };
}

export const sideRows = (c) => [
  ["Yan maça", `${f2(c.sw)}×${f2(c.hb)}×${f2(c.long)}`, `mm kızak, yolu ${f2(c.S)} mm`],
  ["Yan maçayı çekme kuvveti", c.Q / 1000, "kN"],
  ["Hidrolik silindir", `Ø${c.B}/${c.R}×${f2(c.S)}`, `mm, ${f2(c.ph)} bar, sabit yarımın yanında`],
  ["Silindirin çekme kuvveti", c.pulls / 1000, `kN (en az ${f2((SAFE * c.Q) / 1000)})`, { ok: c.pulls >= SAFE * c.Q }],
  ["Metalin maçayı itmesi", c.push, "N; silindir tutar"],
];
export const sideStep = (c) => [
  "Maça silindiri",
  "F = π·(D² − d²)/4·p, en az 1,5·Q",
  `${f2((PI * (c.B ** 2 - c.R ** 2)) / 4)} mm² · ${f2(c.ph / 10)} MPa = ${f2(c.pulls / 1000)} kN ; Q = ${f2(c.Q / 1000)} kN`,
];
