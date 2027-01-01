// Bending dies ("Kalıp Araçları > Sac Metal"): the calculation; diebendmodel.js builds the die from `out`.
// V dies, U dies with a pressure pad and one-sided ones for a single square bend (L), after S. Ataşimşek, Sac Kalıpları (1977), chapter 2, which reckons in kilograms;
// here forces are newtons. The rates of the springs are those of a maker of ISO 10243 springs for light load.
import { word } from "@/i18n";
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { CAPS, PRESSES, SHANKS, TOOLS, between, plateFor, postFor, row } from "./diecalc";
import { boxOfPts, circleLoop, moved, plateLoop, points, roundOf, toEdge, turnedOver } from "./dieshape";

const G = 9.80665;
const PI = Math.PI;
const STEEL_E = 210000;
const rad = (a) => (a * PI) / 180;
const deg = (a) => (a * 180) / PI;
const NEUTRAL = 0.44; // the flat pattern is read with this K factor
// An edge folded over by 180° begins as a square bend of this radius: that of an open one, a small one where the layers will touch
export const isHem = (f) => f.angle >= 175 && f.angle <= 181;
export const firstRadius = (f, S) => (f.r >= 0.25 * S ? f.r : Math.max(0.4, 0.5 * S));
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");

// ---------- tables ----------
// Sheet up to, radius at the mouth of the die, least depth of a V, least height of its block
const MOUTH = [
  [1, 3, 4, 22],
  [2, 5, 7, 34],
  [3, 7, 11, 43],
  [4, 9, 15, 48],
  [5, 10, 18, 59],
  [6, 11, 22, 70],
  [7, 12, 25, 76],
  [8, 13, 28, 88],
  [10, 15, 35, 98],
];
const col = (S) => MOUTH.findIndex((q) => S <= q[0]);
// U dies: how far short legs go in beyond their end, how deep long ones go in, and the share of the thickness added to the gap
const BEYOND = [3, 4, 5, 6, 8, 10, 15, 20, 25];
const DEPTH = [
  [50, [15, 20, 25, 25]],
  [75, [20, 25, 30, 30, 35, 35]],
  [100, [25, 30, 35, 35, 40, 40, 40, 40]],
  [150, [30, 35, 40, 40, 50, 50, 50, 50, 60]],
  [200, [40, 45, 55, 55, 60, 64, 64, 64, 80]],
];
const GAP = [
  [25, [0.1, 0.08, 0.08, 0.07, 0.07, 0.06, 0.06, 0.05, 0.05]],
  [50, [0.15, 0.1, 0.1, 0.08, 0.08, 0.07, 0.07, 0.06, 0.06]],
  [100, [0.18, 0.15, 0.15, 0.1, 0.1, 0.09, 0.09, 0.08, 0.08]],
  [200, [0.2, 0.18, 0.18, 0.12, 0.12, 0.11, 0.11, 0.1, 0.1]],
];
// Least inside radius of steel by thickness, up to 400, 500, 660 MPa
const LEAST = [
  [1, 1, 1.2, 1.6],
  [1.5, 1.6, 2, 2.5],
  [2.5, 2.5, 3, 4],
  [3, 3, 4, 5],
  [4, 5, 5, 6],
  [5, 6, 8, 8],
  [6, 8, 10, 10],
  [7, 10, 12, 12],
  [8, 12, 16, 16],
  [10, 16, 20, 20],
];
// Where the neutral line runs, as a share of the thickness from the inside, by radius over thickness
const LINE = [
  [0.1, 0.3],
  [0.2, 0.33],
  [0.25, 0.35],
  [0.3, 0.36],
  [0.4, 0.37],
  [0.5, 0.38],
  [0.6, 0.385],
  [0.8, 0.405],
  [1, 0.42],
  [1.5, 0.435],
  [1.8, 0.45],
  [2, 0.455],
  [2.5, 0.46],
  [3, 0.47],
  [4, 0.475],
  [5, 0.48],
];
const BLOCKS = [22, 28, 34, 43, 48, 59, 70, 76, 88, 98, 110, 125, 140, 160, 180, 200];
// Springs: hole, rod, [free length, rate N/mm]
export const SPRINGS = [
  [
    10,
    5,
    [
      [25, 10],
      [38, 6.8],
      [51, 5],
      [76, 3.2],
    ],
  ],
  [
    12.5,
    6.3,
    [
      [25, 17.9],
      [38, 13.6],
      [51, 11.4],
      [76, 7.1],
    ],
  ],
  [
    16,
    8,
    [
      [25, 23.4],
      [38, 19.3],
      [51, 15.7],
      [76, 10],
      [102, 7.8],
    ],
  ],
  [
    20,
    10,
    [
      [25, 55.8],
      [38, 33.3],
      [51, 24.5],
      [76, 16],
      [102, 12],
      [127, 9.5],
      [152, 7.5],
    ],
  ],
  [
    25,
    12.5,
    [
      [25, 100],
      [38, 62],
      [51, 44],
      [64, 35.2],
      [76, 28],
      [89, 24],
      [102, 21.1],
      [127, 16.7],
      [152, 14],
      [178, 12.5],
    ],
  ],
  [
    32,
    16,
    [
      [38, 94],
      [51, 67],
      [64, 53],
      [76, 44],
      [102, 32],
      [127, 25],
      [152, 21.5],
      [203, 15.8],
    ],
  ],
  [
    40,
    20,
    [
      [51, 92],
      [76, 63],
      [102, 43],
      [127, 37],
      [152, 28],
      [203, 22.7],
    ],
  ],
  [
    50,
    25,
    [
      [64, 156],
      [89, 109],
      [115, 81],
      [139, 66.5],
      [178, 52],
    ],
  ],
];
// What the wall of a one-sided or U die goes by: radius at its mouth, gap beside the sheet for a leg of the length L, how far the leg springs open
export const mouthOf = (S) => MOUTH[col(S)][1];
export const wallGap = (S, L, tol) => S + tol + row(GAP, L)[1][col(S)] * S;
export const openBy = (S, r, rm, Rm, E) =>
  Math.atan((0.75 * (rm + r + 1.25 * S) * Rm) / ((1 - between(LINE, r / S)) * S * E));
export const leastRadius = (S, Rm, E) =>
  E > 150000
    ? between(
        LEAST.map((q) => [q[0], q[Rm <= 400 ? 1 : Rm <= 500 ? 2 : 3]]),
        S,
      ) * Math.min(1, S / LEAST[0][0])
    : S * (0.5 + (0.0085 * Rm) / G / 0.12);
const SMALLCAPS = { ...CAPS, 5: [8.5, 5] };

// ---------- the bends of a part ----------
export const lineOf = (q) => {
  const L = Math.hypot(q.p2[0] - q.p1[0], q.p2[1] - q.p1[1]);
  return {
    L,
    u: [(q.p2[0] - q.p1[0]) / L, (q.p2[1] - q.p1[1]) / L],
    m: [(q.p1[0] + q.p2[0]) / 2, (q.p1[1] + q.p2[1]) / 2],
  };
};
// Two bends that one stroke can make: along each other, both square, to the same side, facing each other
function pairs(a, b) {
  if (a.up !== b.up || Math.abs(a.r - b.r) > 1e-3 || [a, b].some((q) => Math.abs(q.angle - 90) > 0.5)) return false;
  const A = lineOf(a);
  const B = lineOf(b);
  if (Math.abs(A.u[0] * B.u[1] - A.u[1] * B.u[0]) > 1e-3) return false;
  const d = [B.m[0] - A.m[0], B.m[1] - A.m[1]];
  const off = Math.abs(d[0] * A.u[1] - d[1] * A.u[0]);
  const along = Math.abs(d[0] * A.u[0] + d[1] * A.u[1]);
  return off > 2 * a.r && along < (A.L + B.L) / 2 - 1;
}
// An edge rolled up: a bend past 180° with nothing behind it. Its outermost quarter is made first, as a square bend at the very edge
export const zone = (a, r, S) => a * (r + NEUTRAL * S);
export function isCurl(part, i, S) {
  const f = part.folds[i];
  if (!(S > 0 && f.angle > 181 && f.angle <= 340)) return false;
  const q = laid(part, [i]);
  const P = points(q.loops[0], 4);
  return Math.min(...[-1, 1].map((s) => reach(P, q.F[0], s)[1])) - zone(rad(f.angle), f.r, S) / 2 < 0.1 * S + 0.05;
}
export function waysOf(part, S) {
  const F = part?.folds || [];
  const out = [];
  F.forEach((a, i) =>
    F.slice(i + 1).forEach((b, j) => {
      if (pairs(a, b))
        out.push({
          id: `U${i + 1}-${i + j + 2}`,
          kind: "U",
          on: [i, i + j + 1],
          l: `U: ${i + 1}. ve ${i + j + 2}. büküm`,
        });
    }),
  );
  F.forEach((q, i) => {
    if (q.angle >= 15 && q.angle <= 120)
      out.push({ id: `V${i + 1}`, kind: "V", on: [i], l: `V: ${i + 1}. büküm (${f2(q.angle)}°)` });
  });
  F.forEach((q, i) => {
    if (Math.abs(q.angle - 90) <= 0.5)
      out.push({ id: `L${i + 1}`, kind: "L", on: [i], l: `L: ${i + 1}. büküm, tek yanlı` });
    else if (isHem(q)) out.push({ id: `L${i + 1}`, kind: "L", on: [i], l: `L: ${i + 1}. kıvırma, 1. operasyon (90°)` });
    else if (isCurl(part, i, S))
      out.push({ id: `L${i + 1}`, kind: "L", on: [i], l: `L: ${i + 1}. yuvarlama, 1. operasyon (uç bükme)` });
  });
  return out;
}
const longest = (part, W) =>
  W.reduce((m, w) => {
    const L = (q) => q.on.reduce((s, i) => s + lineOf(part.folds[i]).L, 0);
    return !m || L(w) > L(m) + 1e-6 ? w : m;
  }, null);
// The part laid out as the die sees it: bends along Y and folded upwards, the force at y = 0, the bend or the middle between two at x = 0
export function laid(part, on, about = 0) {
  const q = part.folds[on[0]].up ? part : turnedOver(part);
  const th = about + 90 - deg(Math.atan2(...lineOf(q.folds[on[0]]).u.slice().reverse()));
  const turn = (p) => {
    const a = rad(th);
    return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
  };
  const F = on
    .map((i) => {
      const f = q.folds[i];
      const a = turn(f.p1);
      const b = turn(f.p2);
      return {
        ...f,
        x: (a[0] + b[0]) / 2,
        y0: Math.min(a[1], b[1]),
        y1: Math.max(a[1], b[1]),
        L: Math.abs(a[1] - b[1]),
      };
    })
    .sort((a, b) => a.x - b.x);
  const sum = F.reduce((s, f) => s + f.L, 0);
  const o = [-(F[0].x + F.at(-1).x) / 2, -F.reduce((s, f) => s + (f.L * (f.y0 + f.y1)) / 2, 0) / sum];
  return {
    loops: q.loops.map((L) => moved(L, th, o)),
    F: F.map((f) => ({ ...f, x: f.x + o[0], y0: f.y0 + o[1], y1: f.y1 + o[1] })),
  };
}
// One square bend made on one side: the leg that is bent lies at +x (the shorter one, or the other when asked), and the flat one
// reaches under the punch as far as the heel block, so that x = 0 is the middle between the walls
function single(part, on, S, other) {
  const arm = (q) => [-1, 1].map((i) => reach(points(q.loops[0], 4), q.F[0], i)[1]);
  const first = laid(part, on);
  const A = arm(first);
  const q = A[0] < A[1] !== (!!other && !isCurl(part, on[0], S)) ? laid(part, on, 180) : first;
  const flat = arm(q)[0];
  const curl = isCurl(part, on[0], S);
  const f = curl
    ? { ...q.F[0], angle: 90, x: q.F[0].x + arm(q)[1] - zone(PI / 2, q.F[0].r, S) / 2, curl }
    : isHem(q.F[0])
      ? { ...q.F[0], angle: 90, r: firstRadius(q.F[0], S), hem: true }
      : q.F[0];
  const c = (PI / 4) * (f.r + NEUTRAL * S);
  const wide = Math.max(24, flat + f.x - q.F[0].x - c + f.r + 0.1);
  const x = wide / 2 - f.r + c; // from the bend line to the middle
  return { loops: q.loops.map((L) => moved(L, 0, [x, 0])), F: [{ ...f, x: f.x + x }] };
}
// Round holes of the flat leg that a peg in the pad can hold, clear of the push-off pins in the punch
function pegsIn(loops, f, clear, off) {
  const L = loops
    .slice(1)
    .map(roundOf)
    .filter(
      (q) =>
        q &&
        q.d >= 4 &&
        q.d <= 25 &&
        q.c[0] + q.d / 2 < f.x - clear &&
        off.every((y) => Math.hypot(q.c[0], q.c[1] - y) > q.d / 2 + 8),
    )
    .map((q) => ({ x: +q.c[0].toFixed(3), y: +q.c[1].toFixed(3), d: q.d }))
    .sort((p, q) => p.x - q.x);
  const p = L[0];
  const far =
    p &&
    L.slice(1).reduce(
      (m, q) => (!m || Math.hypot(q.x - p.x, q.y - p.y) > Math.hypot(m.x - p.x, m.y - p.y) ? q : m),
      null,
    );
  return [p, far].filter(Boolean);
}
// How far the sheet reaches from a bend line to one side: [least, most]
export function reach(P, f, side) {
  const D = [];
  let box = 0;
  for (let i = 1; i < 16; i++) {
    const y = f.y0 + ((f.y1 - f.y0) * i) / 16;
    let d = Infinity;
    P.forEach((a, j) => {
      const b = P[(j + 1) % P.length];
      if (a[1] > y !== b[1] > y) {
        const x = (a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) - f.x) * side;
        if (x > 0) d = Math.min(d, x);
      }
    });
    if (Number.isFinite(d)) D.push(d);
  }
  P.forEach((p) => {
    box = Math.max(box, (p[0] - f.x) * side);
  });
  return [Math.min(...D), box];
}
// A locating pin pushed against the outline from outside: from (x, y) along the step until it touches
export function touch(P, [x, y], [dx, dy], r) {
  for (let i = 0; i < 8000; i++) {
    const p = [x + dx * i, y + dy * i];
    if (toEdge(p, P) <= r + 0.05) return [+p[0].toFixed(2), +p[1].toFixed(2)];
  }
  return null;
}
export const BENTSAMPLE = {
  name: "Örnek köprü",
  bends: 2,
  loops: [plateLoop(110, 40, 3), circleLoop([-46, 0], 7), circleLoop([46, 0], 7), circleLoop([0, 0], 10)],
  folds: [-28, 28].map((x) => ({ p1: [x, -20], p2: [x, 20], angle: 90, r: 3, up: true })),
};

// The pad of a U or L die along x: from the heel to the other jaw, or to the foot of the jaw that forms the edge of a curl
export const padEnds = (g) => [-(g.xo - 0.02), g.foot ? g.w / 2 - g.r1 - 0.07 : g.xo - 0.02];
export const padWide = (g) => {
  const [a, b] = padEnds(g);
  return b - a;
};

export const BENDDIES = {
  diebend: {
    label: "Bükme Kalıbı",
    group: "kalip",
    icon: "CornerRightUp",
    // Source: S. Ataşimşek, Sac Kalıpları (1977), 2. bölüm; Sac Metal Kalıpları 10 (MEB, 2025), 8. bölüm; yaylar ISO 10243 hafif yük, üretici kataloğu (HPC)
    note: "Bükümler parçanın modelinden okunur. Karşılıklı iki 90° büküm karşı baskılı U kalıbıyla tek vuruşta, tek büküm V kalıbıyla ya da 90° ise tek yanlı L kalıbıyla yapılır. Kalıp kapalı konumda kurulur; parça kalıba açınımı kesilmiş olarak girer.",
    inputs: [
      { k: "part", l: "Bükülecek parça", t: "part", d: BENTSAMPLE },
      sel("way", "Bu kalıpta yapılacak büküm", "auto", (v) => [
        ["auto", "Kendiliğinden"],
        ...waysOf(v.part, v.S).map((w) => [w.id, w.l]),
      ]),
      num("S", "Sac kalınlığı", "mm", 2),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      sel("guide", "Kalıp tipi", "pillar", [
        ["pillar", "Sütun kayıtlı"],
        ["free", "Kayıtsız (serbest)"],
      ]),
      sel("wby", "V kalıbının ağzı", "auto", [
        ["auto", "Kendiliğinden"],
        ["own", "Ben vereceğim"],
      ]),
      num("W", "Ağız genişliği", "mm", 20, { when: (v) => v.wby === "own" }),
      { k: "other", l: "Öbür kolu bük (L)", t: "bool", d: 0, when: (v) => String(v.way).startsWith("L") },
      num("tol", "Sac kalınlık toleransı (artı)", "mm", 0.1),
      sel("pad", "Karşı baskı (U ve L)", "spring", [
        ["spring", "Kalıp içinde yaylarla"],
        ["pin", "Pres yastığından pimlerle"],
      ]),
      sel(
        "tool",
        "Zımba ve çene çeliği",
        "2842",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
    ],
    run(v) {
      const { S, part } = v;
      need(part?.loops?.length, "Önce bükülecek parçayı modelden okuyun");
      need(part.folds?.length, "Bu parçada büküm yok. Bükümlü sac parçanın 3B modelini açıp okutun");
      need(S >= 0.3 && S <= 10, "Sac kalınlığı 0,3 ile 10 mm arasında olmalı");
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(v.tol <= S / 2, "Kalınlık toleransı sac kalınlığının yarısından küçük olmalı");
      const ways = waysOf(part, S);
      need(ways.length, "Bu bükümler V ya da U kalıbıyla yapılamaz (V için açı 15° ile 120° arasında olmalı)");
      const pairsOnly = ways.filter((w) => w.kind === "U");
      const way =
        ways.find((w) => w.id === v.way) ||
        longest(
          part,
          pairsOnly.length ? pairsOnly : ways.some((w) => w.kind === "V") ? ways.filter((w) => w.kind === "V") : ways,
        );
      const one = way.kind === "L";
      const U = one || way.kind === "U";
      const { loops, F } = one ? single(part, way.on, S, +v.other) : laid(part, way.on);
      const P = points(loops[0], 4);
      const b = boxOfPts(P);
      const warn = [];
      const rows = [];
      const steps = [];
      const pass = (x) => x === true;
      const Rm = v.Rm;
      const E = v.E > 0 ? v.E : STEEL_E;
      const Re = v.Re > 0 && v.mat ? v.Re : 0.6 * Rm;
      const r = F[0].r;
      const sumL = F.reduce((s, f) => s + f.L, 0);
      const c = col(S);
      const [, rm, vh, vT] = MOUTH[c];
      const k = between(LINE, r / S);
      const stiff = STEEL_E / E;
      need(r > 0 && sumL > 1, "Büküm okunamadı");
      const least = leastRadius(S, Rm, E);
      const ds = S <= 3 ? 8 : S <= 6 ? 10 : 12;
      const [capD] = CAPS[ds];
      const pinD = S <= 3 ? 6 : 8;
      const Ymax = Math.max(-b[1], b[3]);
      let g;
      let Pb;
      let Pe;
      let stroke;
      let W; // the shape of the die, the forces, the way
      if (!U) {
        // springback: radius and angle of the punch, so that the part comes out as drawn
        const al = F[0].angle;
        const s = ((Re + Rm) / 2 / G) * stiff;
        const q = r / S;
        const r1 = Math.max(
          0.2,
          q > 10
            ? 1 / (1 / r + (3 * Re) / (E * S))
            : Math.max(0.6, 1 - (0.001 * s + 0.000015 * s * q * q)) * (r + 0.5 * S) - 0.5 * S,
        );
        const K = (r1 + 0.5 * S) / (r + 0.5 * S);
        const be = 180 - al / K;
        const h = rad(be / 2);
        const rg = r1 + S;
        const t = rm * Math.tan((PI / 2 - h) / 2);
        need(be > 20, "Bu açı geri yaylanmayla birlikte V kalıbı için çok dar");
        const sides = [-1, 1].map((i) => reach(P, F[0], i));
        const short = Math.min(...sides.map((x) => x[0]));
        const lo = Math.max(6 * S, r1 / 0.25, 2 * Math.sin(h) * (rg / Math.tan(h) + t + 1));
        const like = Math.max(lo, 2 * vh * Math.tan(h), r1 / 0.2);
        const room = 2 * (short - t - 1);
        W =
          v.wby === "own"
            ? v.W
            : like <= room
              ? roundUp(like, 0.5)
              : Math.max(roundUp(lo, 0.5), Math.floor(2 * room) / 2);
        need(
          W >= 2 * Math.sin(h) * (rg / Math.tan(h) + 0.2 * t) && W > 2 * S,
          `Kalıp ağzı bu yarıçap için çok dar; en az ${f2(lo)} mm olmalı`,
        );
        const cc = 1 + (4 * S) / W;
        Pb = (cc * Rm * S * S * sumL) / W;
        Pe = 2 * Pb;
        stroke = 0.5 * W - 0.35 * S - 0.4 * r;
        const apex = W / 2 / Math.tan(h);
        const deep = apex - rg / Math.sin(h) + rg;
        const T = upTo(Math.max(vT, deep + 16, 2.2 * ds + 14), BLOCKS);
        const tip = [0, 1].map((i) => sides[i][1]);
        const near = tip[0] <= tip[1] ? 0 : 1;
        const Xd = roundUp(Math.max(W / 2 + rm + 2 * ds + 10, tip[near] <= 130 ? tip[near] + pinD + 8 : 0), 5);
        const under = T - deep;
        const H = (Pe / 2) * (1 / Math.tan(h));
        const sig = (H * (deep / 2 + under / 2)) / ((sumL * under * under) / 6) + H / (sumL * under); // the wedge pushes the two sides of the block apart
        g = { al, K, r1, rg, be, h, W, rm, t, apex, deep, T, Xd, near, tip };
        steps.push(
          [
            "Geri yaylanma katsayısı",
            q > 10 ? "ri1 = 1/(1/ri2 + 3·σa/(E·S))" : "K = 1 − [0,001·σ + 0,000015·σ·(ri2/S)²], σ = (σa + σb)/2 kg/mm²",
            `K = ${f3(K)}`,
          ],
          ["Zımba yarıçapı", "ri1 = K·(ri2 + 0,5·S) − 0,5·S", `${f3(r1)} mm`],
          ["Kalıp ve zımba açısı", "β = 180° − α/K", `${f2(be)}°`],
          ["Kalıp ağzı", "ri1/0,25 ile ri1/0,15 arası, en az 6·S ve tablodaki derinlik", `${f2(W)} mm`],
          ["Bükme kuvveti", "Pb = c·σb·S²·b/W, c = 1 + 4·S/W", `c = ${f2(cc)} ; ${say(Pb / 1000)} kN`],
          ["Son bükme kuvveti", "Pe = 2·Pb (parça kalıba oturtulur)", `${say(Pe / 1000)} kN`],
          ["Bükme yolu", "h = 0,5·W − 0,35·S − 0,4·ri2", `${say(stroke)} mm`],
        );
        rows.push(
          ["Kalıp ve zımba açısı", be, "°"],
          ["Zımba yarıçapı", r1, `mm (parçada ${f2(r)})`],
          ["Kalıp ağzı", W, "mm"],
          [
            "En kısa kol, büküm ekseninden",
            short,
            `mm (en az ${f2(W / 2 + t + 1)})`,
            pass(short >= W / 2 + t + 1 - 0.02),
          ],
          ["Kalıp gövdesinde gerilme", sig, "MPa (en çok 294)", pass(sig <= 294)],
        );
        if (Math.max(...tip) > 3 * Math.min(...tip))
          warn.push(
            "Kolların boyu çok farklı; uzun kol büküm sırasında kayabilir. Parçada delik varsa merkezleme pimi düşünün",
          );
      } else {
        const w = one
          ? 2 * (F[0].x - (PI / 4) * (r + NEUTRAL * S) + r)
          : F[1].x - F[0].x - (PI / 2) * (r + NEUTRAL * S) + 2 * r;
        need(w > 2 * r, "İki büküm birbirine çok yakın; U kalıbına sığmaz");
        need(one || w >= 12, "U kalıbı için iç genişlik en az 12 mm olmalı");
        const legs = (
          one
            ? [[F[0], 1]]
            : [
                [F[0], -1],
                [F[1], 1],
              ]
        ).map(([f, i]) => reach(P, f, i).map((x) => x - (PI / 4) * (r + NEUTRAL * S) + r + S));
        const L = Math.max(...legs.map((x) => x[1]));
        const shortest = Math.min(...legs.map((x) => x[0]));
        const n = row(GAP, L)[1][c];
        const Z = wallGap(S, L, v.tol);
        const long = row(DEPTH, L)[1];
        const K = L <= 25.001 ? roundUp(+L.toFixed(2) + BEYOND[c], 1) : long[Math.min(c, long.length - 1)];
        Pb = 0.22 * S * sumL * Rm;
        const Pz = 0.3 * Pb;
        Pe = Pb + Pz;
        stroke = K + rm + 0.2;
        const l = rm + r + 1.25 * S;
        const da = openBy(S, r, rm, Rm, E);
        const xo = w / 2 + Z;
        const tip = [-b[0], b[2]];
        const near = one || tip[0] > tip[1] ? 1 : 0;
        need(L <= 250, "Kol boyu 250 mm'yi aşıyor; bu kalıp tipi uygun değil");
        g = {
          w,
          Z,
          K,
          L,
          rm,
          da,
          xo,
          tip,
          near,
          Pz,
          r1: r,
          legs,
          one,
          foot: F[0].curl ? r + S : 0,
          back: one ? xo - 0.02 : w / 2,
        };
        steps.push(
          ["Sac boşluğu", "Z = Smax + n·S", `n = ${f2(n)} ; ${f3(Z)} mm`],
          ["Bükme kuvveti", "Pb = 0,22·S·L·σb", `L = ${say(sumL)} mm ; ${say(Pb / 1000)} kN`],
          ["Karşı baskı", "Pz = 0,3·Pb", `${say(Pz / 1000)} kN`],
          ["Son bükme kuvveti", "Pe = Pb + Pz", `${say(Pe / 1000)} kN`],
          [
            "Çene derinliği",
            L <= 25.001 ? "K = kol + t (kısa kol)" : "K: kol boyu ve kalınlığa göre tablo",
            `${say(K)} mm`,
          ],
          ["Bükme yolu", "h = K + rm + 0,2", `${say(stroke)} mm`],
          [
            "Geri yaylanma",
            "tan Δα = 0,75·l·σb/(m·S·E), l = rm + rs + 1,25·S, m = 1 − k",
            `l = ${say(l)} ; k = ${f3(k)} ; Δα = ${f2(deg(da))}°`,
          ],
        );
        rows.push(
          ["Zımba genişliği", w, "mm"],
          ["Sac boşluğu, bir yan", Z, `mm (sac ${f2(S)})`],
          ["Zımba yanlarına verilecek açı", deg(da), "° (bir yan, geri yaylanma için)"],
          ["Karşı baskı kuvveti", Pz / 1000, "kN"],
          F[0].curl
            ? ["Uç bükme", "90°", `çenenin dibindeki R${f2(r + S)} oyuğa oturtulur; kalanını yuvarlama kalıbı yapar`]
            : ["En kısa kol, dıştan", shortest, `mm (en az ${f2(r + 2 * S)})`, pass(shortest >= r + 2 * S - 1e-6)],
        );
      }
      const need1 = v.eks * Pe;
      const press = PRESSES.find((p) => p * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const wp = U ? g.w / 2 + g.back : roundUp(Math.max(24, W + 2), 2);
      const dp = wp >= 24 ? ds : wp >= 18 ? 6 : 5;
      const capP = SMALLCAPS[dp];
      const a = roundUp(shank[0] / 2 + capP[0] / 2 + 2, 1);
      const Lp = roundUp(Math.max(2 * Ymax + 2 * (pinD + 5) + 4, 2 * (a + 25)), 5);
      const eject = wp >= 16;
      const t1 = plateFor(Math.max(28, 1.2 * Math.cbrt(Pe / G), CAPS[ds][1] + 14), "Alt taban", warn);
      const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, CAPS[ds][1] + 8), "Üst taban", warn);
      const tb = 8;
      const up = S + 4; // up: how far the locating pins stand out
      let rise;
      let extra = {};
      if (U) {
        // the pad: springs that give the counter pressure at the end of the stroke, or pins from the cushion of the press
        const { xo, K } = g;
        const T2 = stroke;
        const room = [padWide(g) - 6, Lp - 8];
        let pad = null;
        if (v.pad === "spring")
          for (const [D, rod, L] of SPRINGS)
            for (const [L0, R] of L) {
              const pre = Math.max(2, 0.05 * L0);
              const sum = T2 + pre;
              if (sum > 0.4 * L0) continue;
              const n = Math.max(2, Math.ceil(g.Pz / (R * sum)));
              const nx = Math.floor((room[0] + 4) / (D + 4));
              const ny = Math.floor((room[1] + 4) / (D + 4));
              if (nx < 1 || n > 10) continue;
              for (let i = 1; i <= Math.min(nx, 3); i++) {
                const j = Math.max(2, Math.ceil(n / i));
                if (j <= ny) {
                  const cost = L0 - sum + 4 * i * j + D * 0.3;
                  if (!pad || cost < pad.cost)
                    pad = { cost, D, rod, L0, R, nx: i, ny: j, len: L0 - sum, F: i * j * R * sum, F0: i * j * R * pre };
                  break;
                }
              }
            }
        if (v.pad === "spring" && !pad)
          warn.push("Karşı baskı için gereken yaylar kalıba sığmıyor; karşı baskı pres yastığından pimlerle verilecek");
        const hs = 12;
        const ps = pad ? Math.min(t1 - 10, pad.len - 6) : 0;
        const tp = roundUp(Math.max(24, hs + 10, pad ? pad.len - ps + 10 : 0), 1);
        const H = tp + K + g.rm;
        const thrust = one ? Pb : Pb / 2;
        const heel = one ? S + 10 : 0;
        const at = g.tip[g.near] - xo;
        let Tj = Math.max(25, 0.45 * H, 2 * ds + 14, at <= 120 ? at + pinD + 8 : 0);
        const bend = (t) => (thrust * (H - g.rm)) / ((Lp * t * t) / 6);
        while (bend(Tj) > 150 && Tj < 200) Tj += 5;
        Tj = roundUp(Tj, 5);
        extra = { pad, hs, ps, tp, H, Tj, te: 28, T2, heel };
        rise = H - tp - S; // from the underside of the punch to the top of the die
        rows.push(
          ["Çene derinliği / bükme yolu", `${f2(K)} / ${f2(T2)}`, "mm"],
          ["Çenede eğilme", bend(Tj), "MPa (en çok 150)", pass(bend(Tj) <= 150)],
        );
        if (one) {
          rows.push([
            "Karşı dayama",
            `${f2(heel)} mm yüksek`,
            "bükme çenesinden; zımba yan itmeye karşı bükmeden önce buna yaslanır",
          ]);
          steps.push(["Yan itme", "Tek yanlı bükmede Pb karşı dayamaya biner", `${say(Pb / 1000)} kN`]);
        }
        if (pad) {
          rows.push([
            "Karşı baskı yayları",
            `${pad.nx * pad.ny} × Ø${f2(pad.D)}×${pad.L0}`,
            `ISO 10243 hafif yük; başta ${say(pad.F0 / 1000)}, sonda ${say(pad.F / 1000)} kN`,
          ]);
          steps.push([
            "Yaylar",
            "F = n·R·s, s en çok 0,4·L0",
            `${pad.nx * pad.ny}·${f2(pad.R)}·${f2(pad.L0 - pad.len)} = ${say(pad.F / 1000)} kN`,
          ]);
        } else rows.push(["Karşı baskı", "pres yastığı", `${say(g.Pz / 1000)} kN, kurs ${f2(T2)} mm`]);
      } else rise = g.deep - S;
      const legTop = U ? g.L - S : Math.max(...g.tip) * Math.cos(g.h) + S;
      const sideAt = U ? 0 : wp / 2 / Math.tan(g.h);
      const Hp = roundUp(Math.max(55, legTop + 8 - tb, rise + Math.max(up, extra.heel || 0) + 12, sideAt + 40), 5);
      const low = U ? extra.tp + S : g.T - g.deep + S;
      const shut = t1 + low + Hp + tb + t2;
      if (Hp > 180) warn.push(`Uzun kollar yüzünden zımba ${Hp} mm yüksek; pres strokunu ve açıklığını denetleyin`);
      // where the sheet lies before the stroke: two pins at the end of the shorter side, one on each side of the other
      const pins = [];
      const s = g.near ? 1 : -1;
      const mouth = U ? g.xo + g.rm : W / 2 + g.rm;
      const plateX = U ? g.xo + extra.Tj : g.Xd;
      const R = pinD / 2;
      if (g.tip[g.near] + pinD + 4 <= plateX)
        for (const y of 0.3 * (b[3] - b[1]) >= pinD + 4 ? [-0.3 * -b[1], 0.3 * b[3]] : [0]) {
          const hit = touch(P, [s * (g.tip[g.near] + pinD), y], [-s * 0.05, 0], R);
          if (hit && Math.abs(hit[0]) >= mouth + R) pins.push(hit);
        }
      for (const y of [-1, 1])
        for (const i of [-s, s]) {
          const far = g.tip[i < 0 ? 0 : 1];
          const x = Math.min(mouth + R + 4, far - R - 1);
          if (x < mouth + R) continue;
          const hit = touch(P, [i * x, y * (Ymax + pinD)], [0, -y * 0.05], R);
          if (hit && Math.abs(hit[1]) > 2) {
            pins.push(hit);
            break;
          }
        }
      const pegs = one ? pegsIn(loops, F[0], r + 3 * S, eject ? (Lp > 180 && a > 30 ? [-15, 15] : [0]) : []) : [];
      if (one && !pegs.length)
        warn.push(
          "Düz kolda merkezlemeye uygun yuvarlak delik yok; tek yanlı bükmede sac kayabilir. Karşı baskıyı yüksek tutun ya da parçaya merkezleme deliği ekleyin",
        );
      const both = pins.some((p) => p[1] < 0) && pins.some((p) => p[1] > 0);
      if (one ? !pegs.length && !both : pins.length < 3 || !both)
        warn.push("Açınımı kalıpta üç yandan dayamak mümkün olmadı; elle ya da delikten merkezleyin");
      // holes that the bend would pull out of shape
      const clear = U ? r + 2 * S : Math.max(r + 2 * S, 0);
      const bad = loops.slice(1).filter((L) => {
        const q = boxOfPts(points(L, 10));
        return F.some((f) => q[3] > f.y0 && q[1] < f.y1 && f.x > q[0] - clear && f.x < q[2] + clear);
      }).length;
      if (bad)
        warn.push(
          `${bad} delik büküme çok yakın (${f2(clear)} mm içinde); bükülünce şekli bozulur. Deliği büküm sonrası delin ya da uzaklaştırın`,
        );
      const others = part.folds.length - way.on.length;
      if (others)
        warn.push(
          `Parçada ${part.folds.length} büküm var; bu kalıp ${U && !one ? "ikisini" : "birini"} yapar. Kalan ${others} büküm için ayrı kalıp gerekir; sıra, önce bükülen kollar kalıba çarpmayacak biçimde seçilmeli`,
        );
      if (press === 63 && need1 < 20000) steps.push(["Pres", "En küçük liste değeri", "63 kN"]);
      else steps.push(["Pres", `${f2(v.eks)}·Pe`, `${say(need1 / 1000)} kN`]);
      const x = U ? 0.63 : 0.32;
      const work = (Pe * x * stroke) / 1000;
      steps.push(["Bükme işi", `A = Pe·x·h, x = ${f2(x)}`, `${say(work)} J`]);
      const X = plateX;
      const Y = U ? Lp / 2 + 0.5 + extra.te : Lp / 2;
      const post = postFor(4 * X * Y);
      return {
        warn,
        section: { U, g, S, extra, wp, Hp, P: b },
        out: {
          U,
          one,
          pegs,
          S,
          r,
          loops,
          F,
          g,
          ...extra,
          wp,
          dp,
          capP,
          a,
          Lp,
          Hp,
          eject,
          t1,
          t2,
          tb,
          up,
          ds,
          CAP: CAPS[ds],
          capD,
          pinD,
          pins,
          shank,
          post,
          guide: v.guide,
          tool: TOOLS[v.tool],
          shut,
          press,
          Pe,
          stroke,
          X,
          Y,
          low,
          name: part.name,
        },
        rows: [
          [
            "Kalıp",
            one ? "L bükme, tek yanlı, karşı baskılı" : U ? "U bükme, karşı baskılı" : "V bükme",
            word(way.l).split(": ")[1],
          ],
          ["Büküm boyu", sumL, "mm (toplam)"],
          ["Bükme kuvveti", Pb / 1000, "kN"],
          ["Son bükme kuvveti", Pe / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Bükme işi", work, "J"],
          ...rows,
          [
            "Parçadaki iç yarıçap",
            r,
            F[0].hem ? "mm (kıvırmanın ilk bükümü; malzeme sünek olmalı)" : `mm (bu malzemede en az ${f2(least)})`,
            ...(F[0].hem ? [] : [pass(r >= least - 1e-6)]),
          ],
          ["Zımba", `${f2(wp)}×${Lp}×${Hp}`, "mm"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Pres stroku", stroke + legTop + 10, "mm (en az, parçayı çıkarabilmek için)"],
        ],
        steps: [
          [
            "En küçük büküm yarıçapı",
            E > 150000 ? "Çelik için kalınlık ve dayanıma göre tablo" : "rmin = S·(0,0085·σb/δ + 0,5), δ = 0,12 kabul",
            `${f2(least)} mm`,
          ],
          ...steps,
        ],
        table: {
          head: ["Büküm", "Açı °", "İç yarıçap", "Boy mm", "Yön", "Bu kalıpta"],
          rows: part.folds.map((f, i) => [
            String(i + 1),
            f2(f.angle),
            f2(f.r),
            f2(lineOf(f).L),
            f.up ? "yukarı" : "aşağı",
            way.on.includes(i) ? "evet" : "hayır",
          ]),
        },
      };
    },
  },
};
