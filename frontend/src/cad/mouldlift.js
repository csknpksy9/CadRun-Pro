// Lifters ("eğik itici") of an injection mould: slanted bars that push the part out together with the pins and thereby move sideways out
// of its inward hooks. Calculation only; mouldliftmodel.js builds them. The places come from backend/mouldpart.py, see lifts_of there.
// A lifter stands in the axes of its insert: q runs along X out to the wall with the hook, z is 0 where the halves meet.
import { need, roundUp, say } from "./machfields";

const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
export const PROUD = 0.5; // it reaches so far into the wall before the part is taken away from it (molds.py)
export const FOOT = { h: 6, arm: 5, play: 0.5 }; // the foot slides in the ejector plate: height, how far it stands out on both sides, play
export const GUIDE = { t: 16, side: 15, end: 10, M: 6, at: 8 }; // bronze guide under the core plate: height, how far it reaches beyond the lifter, screws
const GO = 1.3; // it moves this far beyond the hook
const STEEP = 12; // degrees; more makes it jam
const BEND = 150; // MPa

// travel: way of the ejector plate without lifters. The lifters are as steep as that way asks for, or it becomes longer.
export function liftSizes(list, { k, shift, travel }) {
  const L = list.map((c) => ({
    way: c.way,
    y: ((c.y0 + c.y1) / 2) * k - shift[1],
    w: (c.y1 - c.y0) * k,
    tip: c.tip * k,
    root: c.root * k,
    low: c.low * k,
    top: c.top * k,
    off: c.way * shift[0], // from the middle of the part to the middle of the insert
    cut: [c.way, c.y0 * k, c.y1 * k, c.root * k],
  }));
  const go = Math.max(...L.map((c) => c.root - c.tip)) + GO;
  const way = Math.max(travel, roundUp(go / Math.tan((STEEP * Math.PI) / 180), 1));
  const al = roundUp((Math.atan(go / way) * 180) / Math.PI, 0.1);
  const slope = Math.tan((al * Math.PI) / 180);
  L.forEach((c) => (c.t = roundUp(Math.max(c.root - c.tip + PROUD + 3 + (c.top - c.low) * slope, 8), 0.5)));
  return { L, al, slope, travel: way, go: way * slope, hook: go - GO };
}
// How far out its two faces are at a height
export const faces = (g, c, z) => {
  const out = c.root + PROUD + (c.top - z) * g.slope - c.off;
  return [out - c.t, out];
};
// What it needs seen from above between two heights: [x0, y0, x1, y1] in the axes of the insert. wide: beyond its sides
export const plan = (g, c, z0, z1, wide = 0, play = 0, back = 0) => {
  const [a, b] = [faces(g, c, z1)[0] - play - back, faces(g, c, z0)[1] + play];
  return [c.way > 0 ? a : -b, c.y - c.w / 2 - wide, c.way > 0 ? b : -a, c.y + c.w / 2 + wide];
};
export const off = ([x0, y0, x1, y1], [x, y]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
export const moved = ([x0, y0, x1, y1], [cx, cy, t]) =>
  t > 0 ? [cx + x0, cy + y0, cx + x1, cy + y1] : [cx - x1, cy - y1, cx - x0, cy - y0];
const gap = (p, q) => Math.hypot(Math.max(p[0] - q[2], 0, q[0] - p[2]), Math.max(p[1] - q[3], 0, q[1] - p[3]));

// What stands in the way of an upright pin of the diameter d with a head hd
export const pinClear = (g, D, x, d, hd) =>
  g.L.every(
    (c) =>
      off(plan(g, c, -D, c.top + g.travel + 1), x) >= d / 2 + 2 &&
      off(footRoom(g, c, D), x) >= hd / 2 + 1.5 &&
      off(guideRoom(g, c), x) >= d / 2 + 1.5,
  );
export const footRoom = (g, c, D) => plan(g, c, -D, -D + FOOT.h, FOOT.arm + FOOT.play, 1, g.go);
// The guide hangs under the core plate; its place there is known once the thickness of that plate is: g.under
export const guideRoom = (g, c) => plan(g, c, -g.under, -g.under + GUIDE.t, GUIDE.side, GUIDE.end);
export const slotRoom = (g, c, hl) => plan(g, c, -g.under, -hl, 0.5, 1);

// Channels along Y in the core, beside the lifters: as many pairs as fit. z: their height, least: first place from the middle
export function channelsBeside(g, { z, d, least, last }) {
  const free = (x) =>
    [-x, x].every((q) =>
      g.L.every((c) => {
        const [x0, , x1] = plan(g, c, z - d / 2, z + d / 2);
        return Math.max(x0 - q, q - x1) >= d / 2 + 3;
      }),
    );
  const S = [];
  for (let x = Math.max(least, 1.2 * d); x <= last; x += 0.5)
    if (free(x) && (!S.length || x - S.at(-1) >= 2.4 * d)) S.push(x);
  return S;
}

// Whether the lifters fit between everything else that stands in the mould. D: from the parting plane down to the foot
export function liftsFit(g, { cav, D, E, hl, a, b, inM, inD, hold, points, centre }) {
  for (const c of g.L) {
    const [x0, , x1] = plan(g, c, -hl, c.top);
    if (Math.max(-x0, x1) > a / 2 - 3) return false;
    const r = guideRoom(g, c);
    if (hold.some((h) => off(r, h) < inD / 2 + 2 || off(plan(g, c, -hl, 0), h) < inM / 2 + 3)) return false;
    if (Math.max(-r[1], r[3]) > b / 2 + 12) return false;
  }
  const rooms = cav.flatMap((q) => g.L.map((c) => [moved(guideRoom(g, c), q), moved(footRoom(g, c, D), q)]));
  return rooms.every(
    ([r, f], i) =>
      Math.max(-f[0], f[2]) <= E / 2 - 4 &&
      points.every((p) => Math.min(off(f, p), off(r, p)) >= p[2] + 2) &&
      (!centre || Math.min(off(f, [0, 0]), off(r, [0, 0])) >= centre) &&
      rooms.slice(i + 1).every((q) => gap(q[0], r) >= 3 && gap(q[1], f) >= 4),
  );
}
// The same places as discs, for the support columns that look for a place
export const liftDiscs = (g, { cav, T, D }) =>
  cav.flatMap((q) =>
    g.L.flatMap((c) =>
      [guideRoom({ ...g, under: T }, c), footRoom(g, c, D)].flatMap((r) => {
        const [x0, y0, x1, y1] = moved(r, q);
        const [nx, ny] = [x1 - x0, y1 - y0].map((v) => Math.ceil(v / 8));
        return Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => [
          x0 + ((x1 - x0) * (i % (nx + 1))) / nx,
          y0 + ((y1 - y0) * Math.floor(i / (nx + 1))) / ny,
          6,
        ]);
      }),
    ),
  );
// F: force that pushes the part off, D: see above. The push leans by the angle and bends the bar between its guide and its foot.
export function liftForce(g, F, D) {
  const free = D - g.under - FOOT.h; // shut, the longest free length
  const each = (F / g.L.length) * g.slope;
  const bent = g.L.map((c) => (6 * each * free) / (c.w * (c.t * Math.cos((g.al * Math.PI) / 180)) ** 2));
  return { free, each, stress: Math.max(...bent), most: BEND };
}
export const liftRows = (g, count) => [
  [
    "Eğik itici",
    count,
    `adet, ${g.L.map((c) => `${f2(c.w)}×${f2(c.t)}`)
      .filter((x, i, A) => A.indexOf(x) === i)
      .join(" ve ")} mm`,
  ],
  ["Eğik iticinin açısı", g.al, `° (en çok ${STEEP})`, g.al <= STEEP + 1e-9],
  ["Tırnaktan çekilme", g.go, `mm (tırnak ${f2(g.hook)} mm)`, g.go > g.hook + 1],
  ["Eğik iticide eğilme", g.force.stress, `MPa (en çok ${BEND})`, g.force.stress <= BEND],
];
export const liftSteps = (g) => [
  ["Eğik iticinin yolu", "s = H·tan α", `${f2(g.travel)} · tan ${f2(g.al)}° = ${say(g.go)} mm`],
  [
    "Eğik iticinin eğilmesi",
    "σ = 6·F·tan α·l/(b·t²)",
    `F·tan α = ${say(g.force.each)} N, l = ${f2(g.force.free)} mm ; ${say(g.force.stress)} MPa`,
  ],
];
export function liftsAsked(p, { plated, set, n, above }) {
  need(!plated, "İçe bakan tırnaklı parçada sıyırıcı plaka kurulmaz; itici pim seçin");
  need(!set, "İçe bakan tırnaklı parçada sıkıştırma ve transfer kalıbı kurulmaz");
  need(!p.slides?.length, "Hem yan maça hem eğik itici isteyen parça için kalıp kurulmaz");
  need(
    n === 1 || above || p.lifts.every((c) => c.way > 0 || c.y0 > 8 || c.y1 < -8),
    "Yolluğun girdiği duvarda içe bakan tırnak var; tek göz ya da üstten yolluk seçin",
  );
}
