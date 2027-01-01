// Progressive dies that also bend ("Kalıp Araçları > Sac Metal"): the calculation; dieprogmodel.js builds the die from `out`.
// The bends run along the strip. Holes are pierced first, then the legs are freed by two notches between neighbouring parts; the parts
// hang together by a web in their flat base. One stroke wipes the legs down beside an island of the die, the last one cuts the web.
// The strip runs towards +X, its middle is y = 0; the part at station i has its middle at x = i·step.
import { word } from "@/i18n";
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import {
  CAPS,
  EDGE,
  LAND,
  PINS,
  PRESSES,
  PULL,
  SHANKS,
  TOOLS,
  TRIM,
  clearance,
  factor,
  plateFor,
  postFor,
  row,
  webs,
} from "./diecalc";
import {
  along,
  boxOfPts,
  ccw,
  circleLoop,
  crest,
  gap,
  inside,
  layouts,
  mirrored,
  moved,
  plateLoop,
  points,
  roundOf,
  toEdge,
  turnedOver,
  within,
} from "./dieshape";
import { BULGE, RUBBER, RUBBER_MOST, SCREWS, pushOf } from "./diecomp";
import { laid, leastRadius, mouthOf, openBy, reach, touch, wallGap, waysOf, zone } from "./diebend";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const deg = (a) => (a * 180) / PI;
const seg = (p1, p2) => ({ t: "line", p1, p2 });
const chain = (...P) =>
  P.slice(1)
    .map((p, i) => seg(P[i], p))
    .filter((q) => Math.hypot(q.p2[0] - q.p1[0], q.p2[1] - q.p1[1]) > 1e-9);
const OVER = 2;
const HEEL = 8; // how far a side cutter reaches beyond the strip: there its heel stays in the die and takes the side thrust
const BLOCK = { w: 30, deep: 15 }; // the hard block that stops the strip behind the side cutter
const LAP = 0.5; // how far a notch reaches beyond the strip, how far the last cut reaches into the notches
export const PROGSAMPLE = {
  name: "Örnek köprü",
  bends: 2,
  loops: [
    plateLoop(44, 84, 3),
    circleLoop([-12, 0], 6),
    circleLoop([12, 0], 6),
    circleLoop([0, 34], 6),
    circleLoop([0, -34], 6),
  ],
  folds: [-22, 22].map((y) => ({ p1: [-22, y], p2: [22, y], angle: 90, r: 2, up: true })),
};
export const waysHere = (part, S) =>
  waysOf(part, S).filter((w) => w.kind === "U" || (w.kind === "L" && Math.abs(part.folds[w.on[0]].angle - 90) <= 0.5));

// The part on the strip: bends along X and downwards; a single one lies at y > 0, on the side of the shorter arm
export function onStrip(part, on) {
  const arm = (q) => [-1, 1].map((i) => reach(points(q.loops[0], 4), q.F[0], i)[1]);
  const one = laid(part, on);
  const A = arm(one);
  const q = on.length === 1 && A[0] < A[1] ? laid(part, on, 180) : one;
  const over = turnedOver({ loops: q.loops, folds: [] }).loops.map((L) => ccw(moved(L, -90))); // seen from below, x of the bend becomes y
  const b = boxOfPts(points(over[0], 3));
  const o = [-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2];
  return {
    loops: over.map((L) => moved(L, 0, o)),
    F: q.F.map((f) => ({ y: f.x + o[1], r: f.r, L: f.L, s: q.F.length === 1 || f.x > 0 ? 1 : -1 })),
    w: b[2] - b[0],
    h: b[3] - b[1],
  };
}
// The piece that a notch takes out above the height y between the part at 0 and the next one, and what of it is really cut. With `more` the punch
// is a side cutter too: it takes the strip off, `trim` wide, over the end of the next leg, so that it is as long as a step (and `ex` more)
function notchOf(loop, y, step, edge, more) {
  const c = crest(loop, y);
  if (!c) return null;
  const next = (L) => L.map((q) => moved([q], 0, [step, 0])[0]);
  const far = edge + OVER;
  const b = [c.b[0] + step, c.b[1]];
  const end = more && c.a[0] + step + more.ex;
  const top = more
    ? chain(c.a, [c.a[0], edge + more.trim + HEEL], [end, edge + more.trim + HEEL], [end, b[1]], b)
    : chain(c.a, [c.a[0], far], [b[0], far], b);
  const extra = more ? [...chain(c.a, [c.a[0], edge + more.trim]), ...chain([end, b[1]], b)] : [];
  const shape = [...c.up, ...top, ...next(c.down), ...chain([c.left[0] + step, y], c.right)];
  return {
    loop: shape,
    L: along([...c.up, ...extra, ...next(c.down), ...chain([c.left[0] + step, y], c.right)]),
    a: c.a,
    top: c.top,
    flat: c.flat,
  };
}
// The piece that the last cut takes out of the web, between the heights y0 and y1
function webOf(loop, y0, y1, step) {
  const Y = Array.from({ length: 13 }, (_, i) => y0 + ((y1 - y0) * i) / 12);
  const C = Y.map((y) => crest(loop, y));
  if (!C.every(Boolean)) return null;
  const slim = (P) => (P.every((p) => Math.abs(p[0] - P[0][0]) < 1e-6) ? [P[0], P.at(-1)] : P);
  const R = slim(C.map((c, i) => [c.right[0], Y[i]]));
  const L = slim(C.map((c, i) => [c.left[0] + step, Y[i]]).reverse());
  const long = (P) => P.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
  return { loop: chain(...R, ...L, R[0]), L: long(R) + long(L) };
}
// Places for n round things of the radius r: inside the plate, clear of everything else, as far from one another as they go
function places(n, r, inPlate, avoid, circles, box) {
  const C = [];
  for (let x = box[0]; x <= box[2]; x += 2)
    for (let y = box[1]; y <= box[3]; y += 2) {
      const p = [+x.toFixed(2), +y.toFixed(2)];
      if (
        inPlate(p, r) &&
        circles.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= r + q[2]) &&
        avoid.every((P) => !within(p, P) && toEdge(p, P) >= r + 2)
      )
        C.push(p);
    }
  if (C.length < n) return null;
  const out = [C.reduce((a, b) => (b[0] - Math.abs(b[1]) * 0.01 > a[0] - Math.abs(a[1]) * 0.01 ? b : a))]; // the one nearest to the bend first
  while (out.length < n) {
    let best = null;
    let far = 0;
    for (const p of C) {
      const m = Math.min(...out.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
      if (m > far) {
        far = m;
        best = p;
      }
    }
    if (far < 2 * r + 2) return null;
    out.push(best);
  }
  return out;
}

// Whether a pilot may go into this round hole: it lies in the flat base, clear of the bends
const forPilot = (q, { S, tall, r, up, dn, face }) =>
  q &&
  q.d >= Math.max(3, S) &&
  q.c[1] < (up ? face(up) - r - q.d / 2 - 2 : tall / 2 - q.d / 2 - 2) &&
  q.c[1] > (dn ? face(dn) + r + q.d / 2 + 2 : -tall / 2 + q.d / 2 + 2);

// The strip: its edges are the straight ends of the part where it has them; and what the notches and the last cut take out
function stripOf({ v, S, w, tall, outer, holes, r, Z, up, dn }) {
  const a = v.web > 0 ? v.web : Math.max(6, roundUp(2.5 * S + 2, 0.5));
  need(a >= 2 * S + 1 && a >= 4, `Parçalar arası en az ${f2(Math.max(4, 2 * S + 1))} mm olmalı`);
  const step = +roundUp(w + a, 0.1).toFixed(2);
  const probe = [crest(outer, tall / 2 - 0.02), crest(mirrored(outer), tall / 2 - 0.02)];
  const side = webs(S, w, tall)[1];
  const edge = probe.map((c) => (c?.flat ? tall / 2 : tall / 2 + side));
  const mid = (edge[0] - edge[1]) / 2;
  const B = edge[0] + edge[1];
  // the faces of the legs, inside: there the island of the die ends; the web keeps clear of the bends
  const face = (f) => f.y - (f.s * Z) / 2 + f.s * r;
  const keep = Math.max(5.5, r + 1);
  const rimWeb = Math.max(4, 0.12 * tall);
  const y1 = up ? face(up) - keep : tall / 2 - rimWeb;
  const y0 = dn ? face(dn) + keep : -tall / 2 + rimWeb;
  need(y1 - y0 >= Math.max(6, 3 * S), "Düz taban köprü için çok dar; bu kalıp tipi uygun değil");
  const cutter = v.stopby === "side";
  need(
    !cutter || (probe[0]?.flat && Math.abs(probe[0].a[0] - probe[0].b[0]) >= 4),
    "Yan çakı için kolun ucu düz olmalı; adımı sağlayan olarak dayama pimini seçin",
  );
  const led = holes.some((q) => forPilot(roundOf(q), { S, tall, r, up, dn, face }));
  const trim = cutter ? row(TRIM, S)[1] : 0;
  const ex = led ? 0.05 : 0; // with pilots the strip may come a little too far: they draw it back
  const notch = [
    notchOf(outer, y1, step, edge[0], cutter && { trim, ex }),
    notchOf(mirrored(outer), -y0, step, edge[1]),
  ];
  const lower = notch[1] && { ...notch[1], loop: mirrored(notch[1].loop) };
  const last = webOf(outer, y0 - LAP, y1 + LAP, step);
  need(notch[0] && lower && last, "Parçanın çevresi bant üstünde çözülemedi");
  const N2 = [notch[0], lower];
  return { a, step, probe, side, edge, mid, B, face, y1, y0, last, N2, trim, ex };
}

// The stations: where the holes, the notches, the stop, the pilots, the bend and the last cut stand
function stationsOf({ v, S, warn, tall, holes, r, up, dn, step, face, N2 }) {
  const at = (loop, i) => moved(loop, 0, [i * step, 0]);
  const set = [];
  const H = holes
    .map((loop) => ({ loop, round: roundOf(loop), ...along(loop), ...inside(loop) }))
    .sort((p, q) => q.A - p.A);
  const free = (P) => set.every((Q) => gap(P, Q) >= v.mw);
  H.forEach((q) => {
    let i = 0;
    while (i < 6 && !free(points(at(q.loop, i), 12))) i++;
    need(i < 6, "Delikler dişi plakada birbirine çok yakın; en az et değerini küçültün");
    q.st = i;
    const b = boxOfPts(points(q.loop, 5));
    q.w = q.round?.d || Math.min(b[2] - b[0], b[3] - b[1]);
    set.push(points(at(q.loop, i), 12));
  });
  let gn = H.length ? Math.max(...H.map((q) => q.st)) : 0;
  const late = v.notch === "same" ? 0 : 1; // the second notch comes a step after the first, or in the same station
  const cutHere = (g) => N2.every((q, i) => free(points(at(q.loop, g + i * late), 12)));
  while (gn < 9 && !cutHere(gn)) gn++;
  need(cutHere(gn), "Delik istasyonu ile çentik istasyonu arasında yeterli et kalmıyor");
  const Nb = gn + 3;
  const Nc = Nb + 1; // the stop stands behind the notches, where the die is still wide; then the bend and the last cut
  const inner = [up && face(up), dn && face(dn)];
  const rounds = H.filter((q) => forPilot(q.round, { S, tall, r, up, dn, face }));
  const pilots = [];
  if (rounds.length) {
    let best = [rounds[0]];
    let far = 0;
    rounds.forEach((p, i) =>
      rounds.slice(i + 1).forEach((q) => {
        const d = Math.hypot(p.round.c[0] - q.round.c[0], p.round.c[1] - q.round.c[1]);
        if (d > far) {
          far = d;
          best = [p, q];
        }
      }),
    );
    best.forEach((q) =>
      [gn + 1, Nb, Nc].forEach((i) =>
        pilots.push({
          c: [q.round.c[0] + i * step, q.round.c[1]],
          d: +(q.round.d - 0.05).toFixed(3),
          hole: q.round.d,
        }),
      ),
    );
  } else
    warn.push(
      "Tabanda arama pimi için uygun yuvarlak delik yok; adım yalnız dayamayla sağlanır. Tabana en az 3 mm çaplı bir delik ekleyin",
    );
  return { at, H, gn, late, Nb, Nc, inner, pilots };
}

// The forces of cutting, bending, stripping and holding, in N
function forcesOf({ S, Rm, F, tau, last, N2, H }) {
  const Sp = clearance(S, tau);
  H.forEach((q) => {
    q.F = q.L * S * tau * factor(q.w, S);
  });
  const Fn = N2.map((q) => q.L.L * S * tau);
  const Fc = last.L * S * tau;
  const Fcut = Fn[0] + Fn[1] + Fc + H.reduce((s, q) => s + q.F, 0);
  const sumL = F.reduce((s, f) => s + f.L, 0);
  const Pb = 0.22 * S * sumL * Rm;
  const hold = 0.3 * Pb;
  const [, k1, k2] = row(PULL, S);
  const Fs = Math.max(k1, k2) * Fcut;
  return { Sp, Fn, Fc, Fcut, sumL, Pb, hold, Fs };
}

// The bend: the legs that hang down, the radii and gaps, and the plates that follow from them
function bendOf({ v, S, Rm, warn, E, F, tall, outer, r, Z, P0, edge, B, face, inner, pilots, Fcut }) {
  const legs = F.map((f) => {
    const X = P0.filter((p) => (p[1] - f.y) * f.s > 0).map((p) => p[0]);
    const flat = tall / 2 - Math.abs(f.y);
    return { ...f, face: face(f), x0: Math.min(...X), x1: Math.max(...X), H: flat - Z / 2 + r + S };
  });
  const tallest = Math.max(...legs.map((q) => q.H));
  const rm = mouthOf(S);
  const gapW = +wallGap(S, tallest, v.tol).toFixed(3);
  const Db = roundUp(rm + r + 2 * S + 2, 0.5);
  const da = openBy(S, r, rm, Rm, E);
  const least = leastRadius(S, Rm, E);
  need(tallest <= 70, "Kol boyu 70 mm'yi aşıyor; bu kalıp tipi uygun değil");
  const shortest = Math.min(
    ...F.map(
      (f) =>
        reach(
          points(
            outer.map((q) => moved([q], -90)[0]),
            4,
          ),
          { ...f, x: f.y, y0: -legs.find((q) => q.s === f.s).x1, y1: -legs.find((q) => q.s === f.s).x0 },
          f.s,
        )[0] -
        Z / 2 +
        r +
        S,
    ),
  );
  const T = +(S + Db + 1).toFixed(2);
  const nose = Math.max(0, ...pilots.map((p) => 0.5 * p.d));
  const ds = B <= 110 && S <= 2 ? 8 : 10;
  const [capD, capH] = CAPS[ds];
  const h = plateFor(
    Math.max(22, Math.cbrt(Fcut / 9.80665), tallest - S + 3, Db + 4 + nose + 1, 2.2 * ds + 3),
    "Dişi plaka",
    warn,
  );
  const ts = plateFor(Math.max(18, Db + 4), "Sıyırıcı plaka", warn);
  const island = (inner[0] ?? edge[0]) - (inner[1] ?? -edge[1]);
  return { legs, rm, gapW, Db, da, least, shortest, T, ds, capD, capH, h, ts, island };
}

// The size of the plates and the rubber springs of the stripper: the cheapest pair that finds its place
function springsOf({
  v,
  up,
  dn,
  step,
  mid,
  B,
  y1,
  y0,
  last,
  N2,
  at,
  H,
  gn,
  late,
  edge,
  trim,
  block,
  Nb,
  Nc,
  inner,
  pilots,
  Fn,
  Fc,
  Fcut,
  sumL,
  Pb,
  hold,
  Fs,
  legs,
  gapW,
  T,
  ds,
  capD,
}) {
  const xl0 = Math.min(-step / 2, ...H.map((q) => boxOfPts(points(at(q.loop, q.st)))[0])) - 14;
  const stopGap = gn + 1;
  const xn0 = (Nb - 0.5) * step;
  const xr0 = Nc * step + boxOfPts(points(last.loop))[2] + Math.max(10, v.mw);
  const wall = legs.map((q) => {
    const y = Math.abs(q.face - mid) + gapW;
    const end = B / 2;
    return {
      s: q.s,
      in: q.face + q.s * gapW,
      y,
      t: roundUp(Math.max(20, end + 2 - y), 0.5),
      x0: Nb * step + q.x0 - 1,
      x1: Nb * step + q.x1 + 1,
    };
  });
  const Yw = Math.max(...wall.map((q) => q.y + q.t));
  const press0 = v.eks * (Fcut + Pb + Math.max(Fs, hold));
  const press1 = PRESSES.find((p) => p * 1000 >= press0);
  need(press1, "Gereken kuvvet listedeki en büyük presi aşıyor");
  const shank = SHANKS[press1 <= 100 ? 1 : press1 <= 250 ? 2 : press1 <= 800 ? 3 : 4];
  const C = [
    ...H.map((q) => [q.F, [q.c[0] + q.st * step, q.c[1]]]),
    ...N2.map((q, i) => [Fn[i], [q.L.c[0] + (gn + i * late) * step, i ? -q.L.c[1] : q.L.c[1]]]),
    [Fc, [(Nc + 0.5) * step, (y0 + y1) / 2]],
    ...legs.map((q) => [Pb * (q.L / sumL), [Nb * step, q.face + q.s * gapW]]),
  ];
  const sumF = C.reduce((s, q) => s + q[0], 0);
  const cop = [0, 1].map((i) => C.reduce((s, [f, p]) => s + f * p[i], 0) / sumF);
  const openings = [
    ...H.map((q) => points(at(q.loop, q.st), 12)),
    ...N2.map((q, i) => points(at(q.loop, gn + i * late), 8)),
    ...(block ? [block.P] : []),
    points(at(last.loop, Nc)),
  ];
  // pins beside the strip; behind the side cutter its block guides the strip
  const guidesAt = (x0) => [
    [x0 + 8, edge[0] + trim + 3.1],
    [x0 + 8, -edge[1] - 3.1],
    ...(block ? [] : [[(gn + 1) * step, edge[0] + 3.1]]),
    [(gn + 1) * step, -edge[1] - 3.1],
  ];
  let pad = null;
  const mx = (xl0 + xr0) / 2;
  const need2 = Math.max(Fs, hold);
  for (const [D, rodD, L] of RUBBER) {
    const screw = SCREWS.filter((q) => q[0] < rodD).at(-1);
    if (!screw) continue;
    for (const L0 of L) {
      const pre = Math.max(1, 0.04 * L0);
      const sum = T + pre;
      if (sum > RUBBER_MOST * L0) continue;
      const one = pushOf(D, rodD, sum / L0);
      const n = Math.max(4, Math.ceil(need2 / one));
      if (n > 14) continue;
      const Y = roundUp(
        Math.max(
          B / 2 + 9 + Math.max(D * BULGE + 4, 2 * EDGE),
          Yw + 8,
          shank[0] / 2 + capD + 12,
          block ? block.y1 - mid + 2 * EDGE : 0,
        ),
        5,
      );
      const X = roundUp((xr0 - xl0) / 2, 2.5);
      const box = [mx - X, mid - Y, mx + X, mid + Y];
      const cost = 4 * X * Y * 0.02 + n * D * 2 + 6 * L0;
      if (pad && pad.cost <= cost) continue;
      const xs = X - EDGE;
      const ys = Y - EDGE;
      const bolts = [-1, 1].flatMap((i) => (X > 90 ? [-1, 0, 1] : [-1, 1]).map((j) => [mx + j * xs, mid + i * ys]));
      const pinsU = [
        [mx - xs + 2.4 * ds, mid + ys],
        [mx + xs - 2.4 * ds, mid - ys],
      ];
      const narrow = [dn ? inner[1] - gapW + 0.5 : -Infinity, up ? inner[0] + gapW - 0.5 : Infinity];
      const inPlate = ([x, y], q) =>
        x - q >= box[0] + 4 &&
        x + q <= box[2] - 4 &&
        y - q >= box[1] + 4 &&
        y + q <= box[3] - 4 &&
        (x + q < xn0 - 2 || (y - q >= narrow[0] + 2 && y + q <= narrow[1] - 2));
      const rr = (D * BULGE) / 2 + 0.5;
      const spots = places(
        n,
        rr,
        inPlate,
        openings,
        [
          ...bolts.map((p) => [...p, capD / 2 + 2]),
          ...pinsU.map((p) => [...p, ds / 2 + 2]),
          ...pilots.map((p) => [...p.c, p.d / 2 + 3.5]),
          [...cop, shank[0] / 2 + 1],
          ...guidesAt(mx - X).map((p) => [...p, 5.5]),
        ],
        box,
      );
      if (!spots) continue;
      pad = {
        cost,
        D,
        rod: rodD,
        L0,
        n,
        len: +(L0 - sum).toFixed(2),
        F: n * one,
        F0: n * pushOf(D, rodD, pre / L0),
        screw,
        spots,
        X,
        Y,
        bolts,
        pinsU,
        narrow,
        guides: guidesAt(mx - X),
      };
    }
  }
  need(
    pad,
    "Sıyırıcı için gereken lastik yaylar kalıba sığmıyor; parçalar arasını büyütün ya da bükmeyi ayrı kalıpta yapın",
  );
  return { xl0, stopGap, xn0, wall, shank, cop, pad, mx, need2 };
}

// The press, the stop and the heights of the closed die
function heightsOf({
  v,
  S,
  warn,
  w,
  tall,
  P0,
  up,
  a,
  step,
  y1,
  pilots,
  Fcut,
  Pb,
  T,
  ds,
  capH,
  h,
  ts,
  stopGap,
  wall,
  shank,
  pad,
  block,
}) {
  const total = Fcut + Pb + pad.F;
  const need1 = v.eks * total;
  const press = PRESSES.find((p) => p * 1000 >= need1);
  need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
  // stop: in the notch behind the first one, against the leading edge of the part there
  const rs = +Math.min(3, (a - 0.8) / 2).toFixed(2);
  const ystop = up ? (Math.max(y1, up.y) + tall / 2) / 2 : (y1 + tall / 2) / 2;
  const hit = !block && touch(P0, [w / 2 + a / 2, ystop], [-0.02, 0], rs);
  const stop = hit && { x: +(hit[0] + stopGap * step + (pilots.length ? 0.05 : 0)).toFixed(3), y: hit[1], r: rs };
  need(stop || block, "Dayama pimi çentiğe sığmıyor");
  const hd = Math.max(...wall.map((q) => q.t));
  const a1 = upTo(Math.max(2.2 * ds + 1, 18), [18, 22, 28, 38]);
  const ps = Math.min(a1 - 4, Math.max(0, pad.len - 6));
  const Op = +(pad.len - ps).toFixed(2);
  const l = a1 + Op + ts + S + 1;
  const tb = Fcut > 250e3 ? 10 : 8;
  const lift = 6;
  const t1 = plateFor(Math.max(28, 1.25 * h * 0.8, capH + 14), "Alt taban", warn);
  const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, capH + 9, lift + T + pad.screw[3] + 2), "Üst taban", warn);
  const shut = +(t1 + h + S + ts + Op + a1 + tb + t2).toFixed(2);
  const post = postFor(4 * pad.X * pad.Y);
  const land = row(LAND, S)[1];
  return { total, need1, press, stop, hd, a1, ps, Op, l, tb, lift, t1, t2, shut, post, land };
}

export const PROGDIES = {
  dieprog: {
    label: "Bükmeli Adımlı Kalıp",
    group: "kalip",
    icon: "Workflow",
    // Source: S. Ataşimşek, Sac Kalıpları (1977), 1., 2. ve 7. bölüm; istasyon düzeni bu programın kuralıdır
    note: "Delme, çentik açma, bükme ve ayırma tek kalıpta, her vuruşta bir parça. Bükümler bant boyunca yatar ve aşağı yapılır; parçalar ayırma istasyonuna kadar tabanlarındaki köprüyle birbirine bağlı kalır.",
    inputs: [
      { k: "part", l: "Bükümlü parça", t: "part", d: PROGSAMPLE },
      sel("way", "Bu kalıpta yapılacak büküm", "auto", (v) => [
        ["auto", "Kendiliğinden"],
        ...waysHere(v.part, v.S).map((w) => [w.id, w.l]),
      ]),
      num("S", "Sac kalınlığı", "mm", 1),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      num("tol", "Sac kalınlık toleransı (artı)", "mm", 0.05),
      sel("notch", "Çentik zımbaları", "stag", [
        ["stag", "Şaşırtmalı (biri bir adım sonra)"],
        ["same", "Karşılıklı, aynı istasyonda"],
      ]),
      sel("stopby", "Adımı sağlayan", "pin", [
        ["pin", "Dayama pimi"],
        ["side", "Yan çakı (çentik zımbasıyla birlikte)"],
      ]),
      num("web", "Parçalar arası (0: kendiliğinden)", "mm", 0),
      num("es", "Deliğin esneme payı", "mm", 0.015),
      num("mw", "Dişide en az et", "mm", 5),
      sel(
        "tool",
        "Zımba ve dişi çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
      num("rate", "Vuruş sayısı", "1/dk", 40),
    ],
    run(v) {
      const { S, part, Rm } = v;
      const warn = [];
      const pass = (x) => x === true;
      const E = v.E > 0 ? v.E : 210000;
      need(part?.loops?.length, "Önce parçayı modelden okuyun");
      need(part.folds?.length, "Bu parçada büküm yok; düz parça için KESMEKALIBI yeterli");
      need(S >= 0.3 && S <= 3, "Bu kalıp için sac kalınlığı 0,3 ile 3 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(v.mw >= 2, "Dişide en az et 2 mm'den küçük olamaz");
      need(v.tol <= S / 2, "Kalınlık toleransı sac kalınlığının yarısından küçük olmalı");
      const ways = waysHere(part, S);
      need(ways.length, "Bu kalıp tek 90° büküm ya da karşılıklı iki 90° büküm içindir");
      const size = (w) =>
        w.on.length * 1e6 +
        w.on.reduce(
          (s, i) =>
            s + Math.hypot(part.folds[i].p2[0] - part.folds[i].p1[0], part.folds[i].p2[1] - part.folds[i].p1[1]),
          0,
        );
      const way = ways.find((w) => w.id === v.way) || ways.reduce((m, w) => (size(w) > size(m) ? w : m));
      const { loops, F, w, h: tall } = onStrip(part, way.on);
      const [outer, ...holes] = loops;
      const tau = 0.8 * Rm;
      const r = F[0].r;
      const Z = zone(PI / 2, r, S);
      const P0 = points(outer, 4);
      const up = F.find((f) => f.s > 0);
      const dn = F.find((f) => f.s < 0);
      const { a, step, probe, side, edge, mid, B, face, y1, y0, last, N2, trim, ex } = stripOf({
        v,
        S,
        w,
        tall,
        outer,
        holes,
        r,
        Z,
        up,
        dn,
      });
      const { at, H, gn, late, Nb, Nc, inner, pilots } = stationsOf({
        v,
        S,
        warn,
        tall,
        holes,
        r,
        up,
        dn,
        step,
        face,
        N2,
      });
      // the block that the shoulder of the strip meets, a step behind the shoulder that the side cutter leaves
      const block = trim
        ? { x: +(N2[0].a[0] + (gn + 1) * step + ex).toFixed(3), y0: edge[0] + 0.1, y1: edge[0] + trim + BLOCK.deep }
        : null;
      if (block) {
        block.x1 = block.x + BLOCK.w;
        block.P = [
          [block.x, block.y0],
          [block.x1, block.y0],
          [block.x1, block.y1],
          [block.x, block.y1],
        ];
        need(
          block.x1 < (Nb - 0.5) * step - 1,
          "Adım yan çakının dayamasına yetmeyecek kadar kısa; adımı sağlayan olarak dayama pimini seçin",
        );
      }
      const { Sp, Fn, Fc, Fcut, sumL, Pb, hold, Fs } = forcesOf({ S, Rm, F, tau, last, N2, H });
      const { legs, rm, gapW, Db, da, least, shortest, T, ds, capD, capH, h, ts, island } = bendOf({
        v,
        S,
        Rm,
        warn,
        E,
        F,
        tall,
        outer,
        r,
        Z,
        P0,
        edge,
        B,
        face,
        inner,
        pilots,
        Fcut,
      });
      const { xl0, stopGap, xn0, wall, shank, cop, pad, mx, need2 } = springsOf({
        v,
        up,
        dn,
        step,
        mid,
        B,
        y1,
        y0,
        last,
        N2,
        at,
        H,
        gn,
        late,
        edge,
        trim,
        block,
        Nb,
        Nc,
        inner,
        pilots,
        Fn,
        Fc,
        Fcut,
        sumL,
        Pb,
        hold,
        Fs,
        legs,
        gapW,
        T,
        ds,
        capD,
      });
      const { total, need1, press, stop, hd, a1, ps, Op, l, tb, lift, t1, t2, shut, post, land } = heightsOf({
        v,
        S,
        warn,
        w,
        tall,
        P0,
        up,
        a,
        step,
        y1,
        pilots,
        Fcut,
        Pb,
        T,
        ds,
        capH,
        h,
        ts,
        stopGap,
        wall,
        shank,
        pad,
        block,
      });
      // the block behind each bending punch takes its side thrust
      const heelH = h + S + rm + 5;
      const thrust = (Pb / F.length) * (heelH - 5);
      const heelL = Math.max(...wall.map((q) => q.x1 - q.x0), 2 * EDGE + 5 * ds);
      const bendAt = (t) => thrust / ((heelL * t * t) / 6);
      let th = Math.max(25, 2 * ds + 10);
      while (bendAt(th) > 150) th += 5;
      const lf = l - a1;
      const buckle = H.map((q) => {
        const d = q.round ? q.round.d + v.es : null;
        const I = d ? (PI * d ** 4) / 64 : q.I;
        return (2 * PI * PI * E * I) / (lf * lf) / q.F;
      });
      const worst = buckle.length ? Math.min(...buckle) : 0;
      const area = inside(outer).A - H.reduce((s, q) => s + q.A, 0);
      // the same strip for every bend that this die could make: each turns the part on it
      const options = ways.map((q) => {
        const o = { key: q.id, l: q.l, on: q === way, set: { way: q.id } };
        try {
          const n = onStrip(part, q.on);
          const [out0, ...in0] = n.loops;
          const st = stripOf({
            ...{ v, S, w: n.w, tall: n.h, outer: out0, holes: in0, r: n.F[0].r, Z: zone(PI / 2, n.F[0].r, S) },
            up: n.F.find((f) => f.s > 0),
            dn: n.F.find((f) => f.s < 0),
          });
          const net = inside(out0).A - in0.reduce((x, L) => x + inside(L).A, 0);
          const whole0 = st.B + st.trim;
          return { ...o, use: (net / (st.step * whole0)) * 100, t: `adım ${f2(st.step)}, bant ${f2(whole0)} mm` };
        } catch (x) {
          return { ...o, t: x.message, bad: true };
        }
      });
      // what a plain cutting die would make of the sheet with the part at any angle
      const margins = (x, y) => {
        const e = webs(S, x, y)[1];
        return [webs(S, y, y + 2 * e)[0], e];
      };
      const flat = layouts({ loops }, S, margins);
      const cross = layouts({ loops }, S, margins, [90])[0];
      options.push(
        {
          key: "cross",
          l: "Bükümler banda dik",
          use: cross.use * 100,
          t: "yalnız düz kesimde; bu kalıpta bükülen kol sonraki istasyona geçişi kapatır",
          bad: true,
        },
        {
          key: "best",
          l: `En az fire, ${f2(flat[0].th)}°`,
          use: flat[0].use * 100,
          t:
            flat[0].th % 180
              ? "yalnız düz kesimde; büküm ayrı kalıpta yapılır (KESMEKALIBI, sonra BUKMEKALIBI)"
              : "düz kesimde, bükümler yine bant boyunca",
          bad: true,
        },
      );
      const wide = B + trim; // the strip before the side cutter
      const use = area / (step * wide);
      const small = H.filter((q) => q.w < S).length;
      if (r < 1.5 * least)
        warn.push(
          `Büküm çizgisi bandın hadde yönüne paralel; iç yarıçap ${f2(r)} mm çatlamaya yakın olabilir (hadde yönüne dik bükümde en az ${f2(least)}). Bandı enine hadde yönlü kestirin ya da yarıçapı büyütün`,
        );
      if (small) warn.push(`Sac kalınlığından küçük ${small} delik var; zımba kırılabilir`);
      const near = H.filter((q) => {
        const b = boxOfPts(points(q.loop, 10));
        return F.some((f) => f.y > b[1] - r - 2 * S && f.y < b[3] + r + 2 * S);
      }).length;
      if (near) warn.push(`${near} delik büküme çok yakın (${f2(r + 2 * S)} mm içinde); bükülünce şekli bozulur`);
      const others = part.folds.length - way.on.length;
      if (others) warn.push(`Parçada başka ${others} büküm var; onlar bu kalıptan sonra ayrı kalıpta yapılmalı`);
      if (Math.abs(cop[0] - mx) > pad.X / 3)
        warn.push("Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu");
      if (island < 30)
        warn.push("Bükme adası dar olduğu için adada cıvataya yer kalmayabilir; dişi plaka geniş bölümünden bağlanır");
      const work = (Fcut * 0.5 * S + Pb * 0.63 * Db + ((pad.F + pad.F0) / 2) * T) / 1000;
      const shown = (q) => points(q, 6);
      const ghosts = [];
      const now = [];
      const first = xl0 - 6;
      const stations = Array.from({ length: Nc + 1 }, (_, i) => i);
      H.forEach((q) =>
        stations.forEach((i) => {
          if (i === q.st) now.push([shown(at(q.loop, i)), "p"]);
          else if (i > q.st) ghosts.push([shown(at(q.loop, i)), "n"]);
        }),
      );
      N2.forEach((q, i) => {
        const g0 = gn + i * late;
        now.push([shown(at(q.loop, g0)), "p"]);
        for (let g = g0 + 1; g <= Nc; g++) ghosts.push([shown(at(q.loop, g)), "n"]);
      });
      now.push([shown(at(last.loop, Nc)), "p"]);
      const xe = (Nc + 0.5) * step + a / 2;
      const blocks = wall.map((q) => {
        const f = legs.find((x) => x.s === q.s);
        const y = [f.y, f.s > 0 ? edge[0] : -edge[1]];
        return [
          [
            [q.x0, y[0]],
            [q.x1, y[0]],
            [q.x1, y[1]],
            [q.x0, y[1]],
          ],
          "s",
        ];
      });
      const gone = legs.map((f) => {
        const y = [f.face + f.s * S, f.s > 0 ? edge[0] + OVER : -edge[1] - OVER];
        const x = [(Nb + 0.5) * step - a / 2, xe];
        return [
          [
            [x[0], y[0]],
            [x[1], y[0]],
            [x[1], y[1]],
            [x[0], y[1]],
          ],
          "n",
        ];
      });
      const dots = [...(stop ? [[stop.x, stop.y, stop.r, "w"]] : []), ...pilots.map((p) => [...p.c, p.d / 2, "e"])].map(
        ([x, y, q, k]) => [points(circleLoop([x, y], 2 * q), 15), k],
      );
      return {
        warn,
        options,
        figure: {
          title: "Bant ve istasyonlar, üstten (besleme soldan sağa)",
          label: "Bükmeli adımlı kalıbın bant planı",
          polys: [
            [
              [
                [first, -edge[1]],
                [xe, -edge[1]],
                [xe, edge[0]],
                ...(trim
                  ? [
                      [N2[0].a[0] + gn * step, edge[0]],
                      [N2[0].a[0] + gn * step, edge[0] + trim],
                    ]
                  : []),
                [first, edge[0] + trim],
              ],
              "a",
            ],
            ...ghosts,
            ...gone,
            ...now,
            ...blocks,
            ...(block ? [[block.P, "w"]] : []),
            ...dots,
          ],
          key: [
            ["p", "Bu vuruşta kesilen"],
            ["s", "Bu vuruşta aşağı bükülen kol"],
            ["w", block ? "Yan çakı dayaması" : "Dayama pimi"],
            ...(pilots.length ? [["e", "Arama pimi"]] : []),
            ["a", "Bant"],
          ],
        },
        out: {
          S,
          r,
          loops,
          F,
          legs,
          w,
          tall,
          step,
          a,
          edge,
          mid,
          B,
          y0,
          y1,
          notch: N2.map((q) => q.loop),
          last: last.loop,
          punches: H.map((q) => {
            const d = q.round ? q.round.d + v.es : null;
            return {
              loop: q.loop,
              st: q.st,
              c: q.round ? [q.round.c[0] + q.st * step, q.round.c[1]] : [q.c[0] + q.st * step, q.c[1]],
              d,
              sh: d ? (d >= 6 ? d : upTo(d + 2, [5, 6, 8, 10])) : null,
            };
          }),
          pilots,
          gn,
          late,
          trim,
          ex,
          block,
          Nb,
          Nc,
          inner,
          wall,
          gapW,
          rm,
          Db,
          da,
          T,
          ds,
          CAP: CAPS[ds],
          h,
          ts,
          a1,
          ps,
          Op,
          l,
          tb,
          lift,
          t1,
          t2,
          xn: xn0,
          mx,
          pad,
          stop,
          heelH,
          heelL,
          th,
          cop,
          shank,
          post,
          land,
          Sp,
          es: v.es,
          tool: TOOLS[v.tool],
          shut,
          press,
          F0: total,
          use,
          name: part.name,
          LAP,
          hd,
        },
        rows: [
          ["Kalıp", way.on.length > 1 ? "U parça" : "L parça", word(way.l).split(": ")[1]],
          [
            "Bant genişliği",
            wide,
            trim
              ? `mm (yan çakı ${f2(trim)} mm keser)`
              : probe.every((c) => c?.flat)
                ? "mm (kolların ucu bandın kenarıdır)"
                : `mm (kenar payı ${f2(side)})`,
          ],
          ["Adım", step, "mm"],
          ...(trim
            ? [
                [
                  "Yan çakı boyu",
                  step + ex,
                  ex ? `mm (adım ${f2(step)} + 0,05; arama pimi bandı geri çeker)` : `mm (adım ${f2(step)})`,
                ],
              ]
            : []),
          ["Malzemeden yararlanma", use * 100, "%"],
          [
            "İstasyon sayısı",
            Nc + 1,
            late
              ? `çentik ${gn + 1}. ve ${gn + 2}., bükme ${Nb + 1}., ayırma ${Nc + 1}. istasyonda`
              : `çentik ${gn + 1}., bükme ${Nb + 1}., ayırma ${Nc + 1}. istasyonda`,
          ],
          ["Köprü genişliği", y1 - y0, `mm (en az ${f2(Math.max(6, 3 * S))})`, pass(y1 - y0 >= Math.max(6, 3 * S))],
          ["Kesme kuvveti", Fcut / 1000, "kN"],
          ["Bükme kuvveti", Pb / 1000, "kN"],
          [
            "Sıyırıcı yayları",
            `${pad.n} × Ø${pad.D}/${f2(pad.rod)}×${pad.L0}`,
            `poliüretan, 90 Shore A; sonda ${say(pad.F / 1000)} kN (en az ${say(need2 / 1000)})`,
            pass(pad.F >= need2 - 1e-6),
          ],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Bir vuruşun işi", work, "J"],
          ["Volan gücü", (work * v.rate) / 60000 / 0.7, "kW"],
          ["Kesme boşluğu, bir yan", Sp, "mm"],
          ["Bükmede sac boşluğu", gapW, `mm (sac ${f2(S)})`],
          ["Bükme adasının yan açısı", deg(da), "° (içeri, geri yaylanma için)"],
          ["Parçadaki iç yarıçap", r, `mm (en az ${f2(least)})`, pass(r >= least - 1e-6)],
          ["En kısa kol, dıştan", shortest, `mm (en az ${f2(r + 2 * S)})`, pass(shortest >= r + 2 * S - 1e-6)],
          ...(H.length ? [["Burkulma emniyeti (en ince zımba)", worst, "en az 1,78", pass(worst >= 1.78)]] : []),
          ["Arka dayamada eğilme", bendAt(th), "MPa (en çok 150)", pass(bendAt(th) <= 150)],
          ["Kalıp plakaları", `${f2(2 * pad.X)}×${f2(2 * pad.Y)}`, "mm"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Pres stroku", T + S + 15, "mm (en az)"],
          ["1 m banttan", Math.floor(1000 / step), "parça"],
        ],
        steps: [
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          [
            "Kesme kuvveti",
            "ΣU·S·τ: delikler, iki çentik, köprü",
            `${say(H.reduce((s, q) => s + q.F, 0) / 1000)} + ${say((Fn[0] + Fn[1]) / 1000)} + ${say(Fc / 1000)} kN`,
          ],
          ["Kesme boşluğu", "Sp = c·S·√τ, c = 0,005", `${f2(Sp)} mm`],
          ["Bükme kuvveti", "Pb = 0,22·S·L·σb", `L = ${say(sumL)} mm ; ${say(Pb / 1000)} kN`],
          ["Baskı", "Sıyırma ile 0,3·Pb değerinin büyüğü", `${say(Fs / 1000)} ; ${say(hold / 1000)} kN`],
          ["Sıyırıcı yolu", "S + bükme zımbasının dalması + 1", `${f2(T)} mm`],
          ["Bükme zımbasının dalması", "rm + r + 2·S + 2", `${f2(Db)} mm`],
          ["Geri yaylanma", "tan Δα = 0,75·l·σb/((1 − k)·S·E)", `${f2(deg(da))}°`],
          ["Pres", `${f2(v.eks)}·(kesme + bükme + yaylar)`, `${say(need1 / 1000)} kN`],
          [
            "Basınç merkezi",
            "Kuvvetlerin ağırlık merkezi, kalıp ortasından",
            `${f2(cop[0] - mx)} ; ${f2(cop[1] - mid)} mm`,
          ],
        ],
      };
    },
  },
};
