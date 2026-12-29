// Slides of an injection mould: the noses that close the side holes of a part, the angle pins that draw them out while the mould opens and
// the heel blocks that hold them against the melt. mould.js calculates the rest of the mould, mouldslidemodel.js builds the parts.
// Every slide is measured from the face of its insert: xi outwards from there, eta across from the middle of the slide, z up from the parting plane.
import { need, roundUp } from "./machfields";

const PI = Math.PI;
const rad = (a) => (a * PI) / 180;
export const GIB = { w: 19, h: 16, lip: 5, foot: 8, screw: 12 }; // the guide strip: its section, the foot of the slide under its lip, where its screws are
export const HEEL = { t: 16, z: 10, gap: 2, screw: 8, deep: 16 }; // the heel block: thickness at its lower end, where it starts, room over the slide, its screws
export const STOP = 8; // diameter and height of the stop pin
const PINS = [12, 16, 20, 25, 30];
const BENDING = 300; // MPa an angle pin of hardened steel may bear

// The least diameter of an angle pin: bent by the force Q that draws the slide, at the lever h, with a round section W = 0.1·d³
export const angleD = (Q, h, al, most = BENDING) => Math.cbrt((Q * h) / (0.1 * most * Math.cos(rad(al)) ** 2));

// Windows of the slides in the axes of the insert; k: shrinkage, shift: where the part is moved to
export function windows(slides, k, shift) {
  return slides.map((s) => ({
    way: s.way,
    y: +(((s.y0 + s.y1) / 2) * k - shift[1]).toFixed(4),
    win: (s.y1 - s.y0) * k,
    top: s.top * k,
    in: s.in * k,
    out: s.out * k,
    cut: [s.way, +(s.y0 * k).toFixed(4), +(s.y1 * k).toFixed(4), +(s.top * k).toFixed(4)],
  }));
}

// Sizes of the slides that do not depend on the mould unit. pull(depth): the force with which the plastic holds a nose; Pc: pressure in MPa
export function slideSizes(list, { al, pull, Pc }) {
  need(al >= 10 && al <= 25, "Eğik pim açısı 10° ile 25° arasında olmalı");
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
  need(
    d,
    "Yan maçayı çekecek eğik pim Ø30'dan kalın çıkıyor; bu parça hidrolik silindirli yan maça ister; daha kısa ya da küçük bir delik deneyin",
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

const apart = (r, [x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]));

// The places of the slides in a mould unit, or null when they do not fit.
// faces: [{ x: the face of the insert, y, u: 1 or -1 outwards }]; own: screws of the insert seen from its slide [xi, eta];
// high: [x, y, r] at the top of the A plate, through: what runs through the plates or stands on the parting plane
export function placeSlides(g, faces, { W, L, T1, hu, high, through, own }) {
  const abs = (f, xi, eta) => [f.x + f.u * xi, f.y + f.u * eta];
  const r = (g.d + 6) / 2 / Math.cos(rad(g.al)) + 1;
  const rect = (f, a, b, h) => [
    Math.min(f.x + f.u * a, f.x + f.u * b),
    f.y - h,
    Math.max(f.x + f.u * a, f.x + f.u * b),
    f.y + h,
  ];
  for (let x = roundUp(g.least0(hu), 0.5); x < 160; x += 2) {
    const xb = g.long(x);
    const gl = roundUp(Math.max(xb, 0.75 * xb + g.S), 1);
    const stop = xb + g.S + STOP / 2;
    const end = Math.max(gl + 1.5, xb + HEEL.t, stop + STOP / 2 + 0.5);
    if (faces.some((f) => Math.abs(f.x) + end > W / 2 - 6 || Math.abs(f.y) + g.half + 2 > L / 2 - 8)) return null;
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
