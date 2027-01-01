// Slides of an injection mould: the noses that close the side holes of a part, the angle pins that draw them out while the mould opens and
// the heel blocks that hold them against the melt. mould.js calculates the rest of the mould, mouldslidemodel.js builds the parts.
// Every slide is measured from the face of its insert: xi outwards from there, eta across from the middle of the slide, z up from the parting plane.
import { need, num, roundUp, sel } from "./machfields";

import { CAPS } from "./diecalc";

const PI = Math.PI;
const rad = (a) => (a * PI) / 180;
export const GIB = { w: 19, h: 16, lip: 5, foot: 8, screw: 12 }; // the guide strip: its section, the foot of the slide under its lip, where its screws are
export const HEEL = { t: 16, z: 10, gap: 2, screw: 8, deep: 16 }; // the heel block: thickness at its lower end, where it starts, room over the slide, its screws
export const STOP = 8; // diameter and height of the stop pin
// Hydraulic block cylinders (usual sizes): bore, rod, width and height of the body, its length without the stroke, thread in the rod, screws in its face
export const CYL = [
  [25, 16, 65, 45, 60, 10, 8],
  [32, 20, 75, 55, 65, 12, 8],
  [40, 25, 85, 63, 75, 16, 10],
  [50, 32, 100, 75, 85, 20, 10],
  [63, 40, 125, 95, 100, 27, 12],
  [80, 50, 160, 120, 115, 36, 16],
];
export const ARM = { h: 38, rows: [12, 28], gap: 0.5 }; // the bracket: how far it reaches down the lower plate, its screws, its play beside the upper plate
const CORE = { [8]: 36.6, [10]: 58, [12]: 84.3, [16]: 157 }; // mm², cross-section of a screw
const PULLSF = 1.5;
const PINS = [12, 16, 20, 25, 30];
const BENDING = 300; // MPa an angle pin of hardened steel may bear

// The least diameter of an angle pin: bent by the force Q that draws the slide, at the lever h, with a round section W = 0.1·d³
export const angleD = (Q, h, al, most = BENDING) => Math.cbrt((Q * h) / (0.1 * most * Math.cos(rad(al)) ** 2));

// Windows of the slides in the axes of the insert; k: shrinkage, shift: where the part is moved to. One that moves along Y (ax) is described
// as if the insert were turned until it moves along X
export function windows(slides, k, shift) {
  return slides.map((s) => ({
    way: s.way,
    ax: s.ax || 0,
    y: +(((s.y0 + s.y1) / 2) * k - shift[s.ax ? 0 : 1]).toFixed(4) * (s.ax ? -1 : 1),
    win: (s.y1 - s.y0) * k,
    top: s.top * k,
    in: s.in * k,
    out: s.out * k,
    cut: [s.way, +(s.y0 * k).toFixed(4), +(s.y1 * k).toFixed(4), +(s.top * k).toFixed(4), ...(s.ax ? [1] : [])],
  }));
}
// The faces of the inserts that slides leave through: the middle of the slide there, e: its way out, at and way: the same seen from the insert
export const facesOf = (wins, cav, a, b) =>
  cav.flatMap(([cx, cy, t]) =>
    wins.map((c) => {
      const at = c.ax ? [-c.y, (c.way * b) / 2] : [(c.way * a) / 2, c.y];
      const e = c.ax ? [0, c.way] : [c.way, 0];
      return { x: cx + t * at[0], y: cy + t * at[1], u: t * c.way, e: e.map((q) => t * q + 0), ax: c.ax, at, way: e };
    }),
  );
// A place of a slide in the axes of the mould: xi outwards from its face, eta across
export const on = (f, xi, eta) => ({ x: f.x + f.e[0] * xi - f.e[1] * eta, y: f.y + f.e[1] * xi + f.e[0] * eta });
// What stands in the insert, seen from the slide
export const seen = (f, [x, y]) => {
  const d = [x - f.at[0], y - f.at[1]];
  return [d[0] * f.way[0] + d[1] * f.way[1], d[1] * f.way[0] - d[0] * f.way[1]];
};

// Sizes of the slides that do not depend on the mould unit. pull(depth): the force with which the plastic holds a nose; Pc: pressure in MPa
export function slideSizes(list, { al, pull, Pc, drive = "pin", ph = 100 }) {
  const both = list.some((s) => s.ax); // along X and Y
  need(
    !both || drive !== "hyd",
    "İki eksende yan maçada kızakları yalnız eğik pim çeker; Yan maçayı çeken seçeneğini değiştirin",
  );
  if (drive !== "hyd") need(al >= 10 && al <= 25, "Eğik pim açısı 10° ile 25° arasında olmalı");
  const depth = Math.max(...list.map((s) => s.out - s.in));
  const top = Math.max(...list.map((s) => s.top));
  const win = Math.max(...list.map((s) => s.win));
  const S = Math.max(5, roundUp(depth + 3, 0.5)); // 3 mm more than the plastic is deep
  const hb = roundUp(Math.max(top + 8, 30), 1);
  const Q = pull(depth) + 100; // 100 N: the ball catches and the weight
  const lever = hb + HEEL.gap;
  const fits = (x) => win > 80 && win / 4 >= x / 2 + 13; // room for a second pin
  const one = angleD(Q, lever, al);
  const pair = angleD(0.6 * Q, lever, al); // two pins never bear quite the same
  const shared = !PINS.some((x) => x >= one) && fits(PINS.find((x) => x >= pair));
  const least = shared ? pair : one;
  const d = PINS.find((x) => x >= least);
  if (drive === "hyd" || (drive === "auto" && !d && !both)) return cylinders({ S, hb, win, Q, ph, Pc, list });
  need(
    d,
    "Yan maçayı çekecek eğik pim Ø30'dan kalın çıkıyor; bu parça hidrolik silindirli yan maça ister, Yan maçayı çeken seçeneğini değiştirin",
  );
  const two = fits(d);
  const sw = roundUp(Math.max(win + 4, d + 36, 40), 2);
  const be = al + 3; // the heel must leave faster than the pin draws
  const t = Math.tan(rad(al));
  const c = Math.cos(rad(al));
  const hole = (d / 2 + 0.5) / c;
  const tip = +(hb - (S + 1) / t).toFixed(2); // the pin lets go when the slide has gone its way; 0.5 mm of play on each side of it
  const push = Math.max(...list.map((s) => s.win * s.top)) * Pc;
  const lean = Math.tan(rad(be));
  return {
    both,
    al,
    be,
    S,
    hb,
    d,
    least,
    Q,
    lever,
    sw,
    tip,
    push,
    eta: two ? [-sw / 4, sw / 4] : [0],
    half: sw / 2 + GIB.w, // from the middle to the outside of the strips
    open: S / t,
    bearing: push / (sw * (hb - HEEL.z)),
    // Where the pin crosses the parting plane, at least: clear of the insert and with a wall of 6 mm before it
    least0: (hu) => Math.max(6 + hb * t + hole, 3 + hu * t + d / 2 / c),
    // How long the slide is when its pin stands at x
    long: (x) => roundUp(Math.max(x + hole + 5, x - hb * t + hole + 5 + (hb - HEEL.z) * lean, hb), 1),
    headAt: (x, T1) => x - (T1 - ((d + 5) / 2) * Math.sin(rad(al))) * t,
  };
}

// The same for slides that a cylinder draws once the mould is open. The heel blocks still hold them against the melt, so that the cylinder is
// sized for drawing only: with the area beside its rod.
function cylinders({ S, hb: least, win, Q, ph, Pc, list }) {
  need(ph >= 20 && ph <= 250, "Maça silindirinin basıncı 20 ile 250 bar arasında olmalı");
  const area = ([B, R]) => (PI * (B * B - R * R)) / 4;
  const c = CYL.find((q) => (area(q) * ph) / 10 >= PULLSF * Q);
  need(c, "Yan maçayı çekecek silindir Ø80'den büyük çıkıyor; basıncı artırın ya da deliği kısaltın");
  const [B, R, w, h, L0, M, m] = c;
  const zr = Math.max(15, R / 2 + 4); // axis of the rod over the parting plane
  const hb = Math.max(least, 2 * zr);
  const sw = roundUp(Math.max(win + 4, R + 40, 40), 2);
  const be = 15;
  const deep = Math.ceil(1.6 * M); // thread of the rod in the slide
  const pulls = (area(c) * ph) / 10;
  // the bracket is held by two rows of screws and tips over the lower end of its foot
  const load = (pulls * (zr + ARM.h)) / (ARM.h - ARM.rows[0]) / 2;
  const bolt = [8, 10, 12, 16].find((q) => load / CORE[q] <= 400);
  need(bolt, "Silindirin taşıyıcısı bu kuvveti taşımıyor; basıncı düşürün");
  const wide = w / 2 + CAPS[bolt][0] / 2 + 3; // its screws stand beside the cylinder
  const half = Math.ceil(wide + CAPS[bolt][0] / 2 + 5);
  const t = [20, 25, 30, 35, 40].find(
    (q) => q >= Math.max(CAPS[m][1], CAPS[bolt][1]) + 10 && (pulls * zr) / ((2 * half * q * q) / 6) <= 120,
  );
  const push = Math.max(...list.map((s) => s.win * s.top)) * Pc;
  return {
    hyd: {
      B,
      R,
      w,
      h,
      len: L0 + S,
      M,
      m,
      deep,
      zr,
      bolt,
      wide,
      half,
      t,
      pulls,
      ph,
      sf: pulls / Q,
      stress: load / CORE[bolt],
    },
    head: zr + h / 2 + 5, // the cylinder stays below the clamping plate, which stands out over the sides
    be,
    al: 0,
    S,
    hb,
    d: 0,
    Q,
    sw,
    push,
    eta: [],
    half: sw / 2 + GIB.w,
    open: hb + 5, // the upper half has left the slide before it moves
    bearing: push / ((sw - R - 4) * (hb - HEEL.z)),
    xb: roundUp(Math.max(hb, deep + 12 + (hb - HEEL.z) * Math.tan(rad(be))), 1),
  };
}

const apart = (r, [x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]));

// The places of the slides in a mould unit, or null when they do not fit.
// faces: see facesOf; own: screws of the insert seen from its slide [xi, eta];
// high: [x, y, r] at the top of the A plate, through: what runs through the plates or stands on the parting plane
export function placeSlides(g, faces, { W, L, T1, hu, high, through, own }) {
  const abs = (f, xi, eta) => {
    const c = on(f, xi, eta);
    return [c.x, c.y];
  };
  const r = (g.d + 6) / 2 / Math.cos(rad(g.al)) + 1;
  const rect = (f, a, b, h) => {
    const [p, q] = [on(f, a, -h), on(f, b, h)];
    return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)];
  };
  const room = (f) => (f.ax ? L / 2 - Math.abs(f.y) : W / 2 - Math.abs(f.x)); // from the face to the side of the plates
  const aside = (f) => (f.ax ? W / 2 - Math.abs(f.x) : L / 2 - Math.abs(f.y));
  // slides of both axes must not meet at the corner of the insert
  const meet = (end) => {
    const R = faces.map((f) => rect(f, 0, end, g.half + 1.5));
    return R.some((p, i) =>
      R.slice(0, i).some((q) => p[0] < q[2] + 4 && q[0] < p[2] + 4 && p[1] < q[3] + 4 && q[1] < p[3] + 4),
    );
  };
  if (g.hyd) {
    const { xb, S, hyd } = g;
    const gl = roundUp(Math.max(xb, 0.75 * xb + S), 1);
    const end = Math.max(gl + 1.5, xb + HEEL.t);
    const wall = W / 2 - Math.abs(faces[0].x); // from the insert to the side of the plates
    const free = faces.every(
      (f) =>
        Math.max(end, xb + S + 4) <= wall - 6 &&
        Math.abs(f.y) + Math.max(g.half + 2, hyd.half) <= L / 2 - 8 &&
        [-1, 1].every((i) => {
          const [X, Y] = abs(f, xb + HEEL.t - 8, i * (g.sw / 2 - 10));
          return high.every((c) => Math.hypot(c[0] - X, c[1] - Y) >= c[2] + 10);
        }) &&
        through.every(
          (c) =>
            apart(rect(f, 0, end, g.half + 1.5), c) >= c[2] + 3 &&
            apart(rect(f, end, wall, hyd.R / 2 + 2), c) >= c[2] + 3,
        ),
    );
    const sides = new Set(faces.map((f) => f.e[0])).size;
    return free ? { ...g, x: xb / 2, gl, wall, faces, wide: W + sides * (hyd.t + hyd.len) } : null;
  }
  for (let x = roundUp(g.least0(hu), 0.5); x < 160; x += 2) {
    const xb = g.long(x);
    const gl = roundUp(Math.max(xb, 0.75 * xb + g.S), 1);
    const stop = xb + g.S + STOP / 2;
    const end = Math.max(gl + 1.5, xb + HEEL.t, stop + STOP / 2 + 0.5);
    if (faces.some((f) => end > room(f) - 6 || g.half + 2 > aside(f) - 8)) return null;
    if (g.both && meet(end)) return null;
    const head = g.headAt(x, T1);
    const ups = [...g.eta.map((e) => [head, e, r]), ...[-1, 1].map((i) => [xb + HEEL.t - 8, i * (g.sw / 2 - 10), 8])];
    const free = faces.every(
      (f) =>
        ups.every(([xi, e, q]) => {
          const [X, Y] = abs(f, xi, e);
          return (
            high.every((c) => Math.hypot(c[0] - X, c[1] - Y) >= c[2] + q + 2) &&
            own(f).every((c) => Math.hypot(c[0] - xi, c[1] - e) >= c[2] + q + 1)
          );
        }) && through.every((c) => apart(rect(f, 0, end, g.half + 1.5), c) >= c[2] + 3),
    );
    if (free) return { ...g, x, xb, gl, stop, faces };
  }
  return null;
}

// Slides that move along Y cross the water, which runs along Y too: where its channels lie in the upper half so that they pass beside the angle
// pins and the screws of the heel blocks. least: how near to the middle, last: how far from it
export function channelsPast(g, faces, { cool, d, least, last }) {
  const S = faces
    .filter((f) => f.ax)
    .flatMap((f) => [
      ...g.eta.map((e) => [on(f, 0, e).x, g.d / 2 + 1]),
      ...[-1, 1].map((i) => [on(f, 0, i * (g.sw / 2 - 10)).x, 5]),
    ]);
  const ok = (x, L) =>
    Math.abs(x) >= least - 1e-6 &&
    Math.abs(x) <= last + 1e-6 &&
    S.every(([c, r]) => Math.abs(x - c) >= r + d / 2 + 2) &&
    L.every((c) => Math.abs(x - c) >= 2.2 * d);
  const out = [];
  for (const x of [...cool].sort((p, q) => Math.abs(p) - Math.abs(q)))
    for (let i = 0; i <= 3 * d; i++) {
      const q = [x + i, x - i].find((c) => ok(c, out));
      if (q == null) continue;
      out.push(+q.toFixed(2));
      break;
    }
  return out.sort((p, q) => p - q);
}
// How far below the parting plane the water must stay there: screws of the strips, catches and the room of the angle pins
export const lowest = (g, d) => Math.max(14, g.tip < 0 ? 4 - g.tip : 0) + d / 2 + 3;

// What the calculations of the moulds say about their slides. kilo: forces in kN
const sided = (v) => !!v.part?.slides?.length;
export const slideInputs = (al) => [
  sel(
    "drive",
    "Yan maçayı çeken",
    "auto",
    [
      ["auto", "Eğik pim, yetmezse silindir"],
      ["pin", "Eğik pim"],
      ["hyd", "Hidrolik silindir"],
    ],
    { when: sided },
  ),
  num("al", "Eğik pim açısı", "°", al, { when: (v) => sided(v) && v.drive !== "hyd" }),
  num("ph", "Maça silindirinin basıncı", "bar", 100, { when: (v) => sided(v) && v.drive !== "pin" }),
];
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
export const cylinderRows = ({ hyd: c, S, Q, open, wide }) => [
  ["Hidrolik silindir", `Ø${c.B}/${c.R}×${f2(S)}`, `mm, ${f2(c.ph)} bar`],
  ["Silindirin çekme kuvveti", c.pulls / 1000, `kN (gereken ${f2(Q / 1000)})`, c.pulls >= PULLSF * Q],
  [
    "Silindir taşıyıcısı",
    `${c.t} mm, 4×M${c.bolt}`,
    `cıvatada ${Math.round(c.stress)} MPa (en çok 400)`,
    c.stress <= 400,
  ],
  ["Silindirlerle kalıp genişliği", Math.ceil(wide), "mm (makinenin kolonları arasına sığmalı)"],
  ["Silindirin çalışabileceği açılma", open, "mm"],
];
export const cylinderSteps = ({ hyd: c, Q }) => [
  [
    "Maça silindiri",
    "F = π·(D² − d²)/4·p, en az 1,5·Q",
    `${f2((Math.PI * (c.B ** 2 - c.R ** 2)) / 4)} mm² · ${f2(c.ph / 10)} MPa = ${f2(c.pulls / 1000)} kN ; Q = ${f2(Q / 1000)} kN`,
  ],
];
