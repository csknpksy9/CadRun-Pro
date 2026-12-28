// Sheet metal dies ("Kalıp Araçları > Sac Metal"): the calculation. Same form as in machcalc.js; diemodel.js builds the die from `out`.
// Rules and tables after S. Ataşimşek, Sac Kalıpları (1977), which gives forces in kilograms; here they are newtons.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import {
  SAMPLE,
  along,
  boxOfPts,
  gap,
  inside,
  layouts,
  moved,
  points,
  roundOf,
  toEdge,
  turnedOver,
  within,
} from "./dieshape";

const G = 9.80665;
const PI = Math.PI;
const E = 210000;
export const between = (T, x) => {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const [a, u] = T[i - 1];
      const [b, v] = T[i];
      return u + ((v - u) * (x - a)) / (b - a);
    }
  return T.at(-1)[1];
};
export const row = (T, x) => T.find((q) => x <= q[0]) || T.at(-1);

// ---------- tables ----------
// Web between two parts by thickness, for a length of < 10, 10-50, 50-100, > 100 mm along it: strips up to 100 mm, wider ones; second set: edge of the strip where it differs
const WEBS = [
  [0.1, [0.8, 1.6, 1.8, 2], [0.9, 1.8, 2, 2.2], [1, 1.9, 2.2, 2.4], [1.2, 2.2, 2.4, 2.7]],
  [0.3, [0.8, 1.2, 1.4, 1.6], [1, 1.4, 1.6, 1.8], [0.9, 1.5, 1.7, 1.9], [1.1, 1.7, 1.9, 2.2]],
  [0.5, [0.8, 0.9, 1, 1.2], [1, 1, 1.2, 1.4], [0.9, 1, 1.2, 1.5], [1.1, 1.2, 1.5, 1.7]],
  [0.75, [0.9, 1, 1.2, 1.4], [1, 1.2, 1.4, 1.6]],
  [1, [1, 1.1, 1.3, 1.5], [1.1, 1.3, 1.5, 1.7]],
  [1.25, [1.2, 1.4, 1.6, 1.8], [1.3, 1.6, 1.8, 2]],
  [1.5, [1.3, 1.4, 1.6, 1.8], [1.4, 1.6, 1.8, 2]],
  [1.75, [1.5, 1.6, 1.8, 2], [1.6, 1.8, 2, 2.2]],
  [2, [1.6, 1.7, 1.9, 2.1], [1.7, 1.9, 2.1, 2.3]],
  [2.5, [1.9, 2, 2.2, 2.4], [2, 2.2, 2.4, 2.6]],
  [3, [2.2, 2.3, 2.5, 2.7], [2.3, 2.5, 2.7, 2.9]],
];
export function webs(S, l, B) {
  const i = l < 10 ? 0 : l <= 50 ? 1 : l <= 100 ? 2 : 3;
  const j = B > 100 ? 2 : 1;
  const k = Math.max(1, S / 3);
  const at = (n) =>
    k *
    between(
      WEBS.map((r) => [r[0], (r[n] || r[n - 2])[i]]),
      S,
    );
  return [at(j), at(j + 2)].map((v) => Math.ceil(v * 10 - 1e-6) / 10);
}
// Distance from an opening to the edge of the die, as a share of the opening (read from the diagram of the book)
const SHARE = [
  [20, 1],
  [40, 0.67],
  [60, 0.55],
  [80, 0.47],
  [100, 0.41],
  [150, 0.31],
  [200, 0.25],
  [250, 0.2],
  [300, 0.16],
];
export const rimOf = (l) => Math.max(10, l * between(SHARE, l));
const CHANNEL = [
  [2, 3, 5],
  [3, 4, 7],
  [4, 5, 7],
  [6, 5.5, 9],
  [10, 9, 13],
]; // thickness up to, height of the stop, height of the channel
export const LAND = [
  [0.5, 4],
  [3, 6],
  [5, 8],
  [10, 14],
]; // straight part of the die opening
export const PULL = [
  [2, 0.15, 0.18],
  [3.5, 0.2, 0.25],
  [99, 0.2, 0.33],
]; // stripping force as a share of the cutting force: blanking, piercing
// Side cutter: strip that it takes off by thickness; width of the cutter by the length of the step
const TRIM = [
  [1, 1.5],
  [1.25, 1.8],
  [1.5, 2.2],
  [1.75, 2.5],
  [2, 3],
  [2.5, 3.5],
  [3, 4.5],
  [4, 5],
];
const CUTTER = [
  [10, 6],
  [16, 8],
  [26, 10],
  [40, 12],
  [Infinity, 16],
];
export const WORK = [
  [343, [0.67, 0.62, 0.55, 0.4]],
  [490, [0.575, 0.525, 0.46, 0.365]],
  [9999, [0.435, 0.4, 0.36, 0.27]],
]; // share of the thickness over which the full force acts, by shear strength
export const PLATES = [16, 18, 22, 28, 33, 38, 42, 48, 56, 66, 76, 86];
export const HOLDERS = [14, 18, 22, 28, 38, 42, 48];
export const LENGTHS = [50, 56, 63, 71, 80, 90, 100, 112, 125];
export const PRESSES = [63, 100, 160, 250, 400, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300];
// Shank: d1, neck d2, thread, l1, l3, l4
export const SHANKS = [
  [20, 15, "M16×1,5", 40, 12, 59],
  [25, 20, "M20×1,5", 45, 16, 68],
  [32, 25, "M24×1,5", 57, 16, 79],
  [40, 32, "M30×2", 70, 26, 93],
  [50, 42, "M36×2", 80, 26, 108],
  [64, 53, "M42×3", 100, 26, 128],
];
export const CAPS = { 6: [10, 6], 8: [13, 8], 10: [16, 10], 12: [18, 12], 16: [24, 16] }; // ISO 4762: head diameter and height
export const PINS = [16, 20, 24, 28, 32, 36, 40, 45, 50, 55, 60, 70, 80, 90, 100, 120, 140, 160];
export const BOLTS = [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150];
export const POSTS = [
  [6300, 18, 19],
  [12800, 24, 25],
  [40000, 30, 32],
  [100000, 38, 40],
  [Infinity, 48, 50],
]; // working area up to, the two pillar diameters
export const DIESCREWS = [
  [90, 6],
  [170, 8],
  [280, 10],
  [Infinity, 12],
]; // length of the die up to, screw
// The two pillar diameters for plates that cover an area in mm²
export function postFor(area) {
  need(area > 0 && Number.isFinite(area), "Kılavuz sütun seçilemedi: plaka ölçüleri hesaplanamadı");
  return row(POSTS, area).slice(1);
}
// The next plate of the list; where even the thickest is too thin, that is said instead of passed over
export function plateFor(least, what, warn) {
  const most = PLATES.at(-1);
  if (least > most + 1e-9)
    warn.push(
      `${what} en az ${Math.ceil(least)} mm olmalı; listedeki en kalın plaka ${most} mm. Kalıbı bu ölçüyle yapmadan önce plakayı ayrıca hesaplayın`,
    );
  return upTo(least, PLATES);
}
export const TOOLS = {
  2379: ["1.2379 (X153CrMoV12)", "60 ± 2 HRC"],
  2080: ["1.2080 (X210Cr12)", "60 ± 2 HRC"],
  2842: ["1.2842 (90MnCrV8)", "60 ± 2 HRC"],
  3343: ["1.3343 (HSS)", "62 ± 2 HRC"],
};
const GUIDES = [
  ["pillar", "Sütun kayıtlı"],
  ["plate", "Plaka kayıtlı"],
  ["free", "Kayıtsız (serbest)"],
];
const PLAY = { pillar: 0.1, plate: 0.01, free: 0.3 }; // around a punch in the stripper, each side

// Clearance of one side. c: 0.005 for clean edges, 0.01 for a long life of the die; tau MPa
export function clearance(S, tau, c = 0.005) {
  const q = Math.sqrt(tau / G);
  return S <= 3 ? c * S * q : ((c / 0.005) * (0.015 * S - 0.015) * q) / 2;
}
export const EDGE = 15; // of screws and pins from the edge of the die, at least
export const factor = (d, S) => (d > 2 * S ? 1 : d >= 1.6 * S ? 1.25 : d >= S ? 1.875 : 2.5); // small holes take more force: 0.8, 1, 1.5, 2 times the tensile strength
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");

// Side cutters: where they stand along the strip. The front edge of a new strip meets the shoulder between two parts, so that no
// part is cut in half; seen from there they go against the feed until the die keeps its wall. x: from the shoulder behind the cut to the stop
const rectLoop = (x0, y0, x1, y1) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ].map((p, i, L) => ({ t: "line", p1: p, p2: L[(i + 1) % 4] }));
function cuttersAt({ n, S, step, long, B, web, N, box, free }) {
  const trim = row(TRIM, S)[1];
  const wide = Math.max(row(CUTTER, step)[1], Math.ceil(trim + 4));
  const from = box[0] - N * step - web / 2 + step;
  const put = (s, x) => {
    const y = [B / 2, B / 2 + wide];
    const loop = rectLoop(x - long, s < 0 ? -y[1] : y[0], x, s < 0 ? -y[0] : y[1]);
    return { s, x, x0: x - long, loop, P: points(loop) };
  };
  const find = (s, J) => {
    for (const j of J) {
      const q = put(s, from + j * step);
      if (free(q.P)) return q;
    }
    return null;
  };
  const K = [find(-1, [0, -1, -2, -3])];
  need(K[0], "Yan çakı ile kesme ağızları arasında yeterli et kalmıyor");
  if (n > 1) {
    K.push(find(1, [...Array.from({ length: N }, (_, i) => N - i), 0, -1, -2, -3]));
    need(K[1], "İkinci yan çakıya yer kalmıyor");
  }
  return { trim, wide, long, K };
}

// Where the stop stands: a round head that lies in the opening of the part cut before, as far to the left as it goes
export function stopAt(P, r) {
  const b = boxOfPts(P);
  let best = null;
  for (let i = 1; i < 24; i++) {
    const y = b[1] + ((b[3] - b[1]) * i) / 24;
    for (let x = b[0] + r * 0.9; x < (b[0] + b[2]) / 2 + r; x += 0.05)
      if (within([x, y], P) && toEdge([x, y], P) >= r - 1e-3) {
        const cost = x + Math.abs(y) * 0.002;
        if (!best || cost < best.cost) best = { x, y, cost };
        break;
      }
  }
  return best;
}

export const DIES = {
  diecut: {
    label: "Kesme ve Delme Kalıbı",
    group: "kalip",
    icon: "Stamp",
    src: "S. Ataşimşek, Sac Kalıpları (1977), 1. ve 7. bölüm; Sac Metal Kalıpları 10 (MEB, 2025) ve Sac Metal Kalıp ve Mekanizmalar Resmi (MEB, 2011): pres emniyet katsayısı, kenar uzaklıkları; zımba başı basıncı ve arama pimi payı için açık kaynaklar",
    note: "Parça modelden okunur, banda en az fireyle yerleştirilir. Delikler önceki istasyonlarda delinir, çevre son istasyonda kesilir. Kalıp kapalı konumda kurulur.",
    inputs: [
      { k: "part", l: "Kesilecek parça", t: "part", d: SAMPLE },
      num("S", "Sac kalınlığı", "mm", 2),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      { k: "flip", l: "Parçayı ters çevir (çapak öbür yüze)", t: "bool", d: 0 },
      sel("guide", "Kalıp tipi", "pillar", GUIDES),
      sel("lay", "Banda yerleştirme", "auto", [
        ["auto", "En az fire"],
        ["own", "Açıyı ben vereceğim"],
      ]),
      num("th", "Yerleştirme açısı", "°", 0, { when: (v) => v.lay === "own" }),
      sel("gapby", "Kesme boşluğu", "clean", [
        ["clean", "Temiz kenar (c = 0,005)"],
        ["life", "Uzun kalıp ömrü (c = 0,01)"],
        ["own", "Yüzde vereceğim"],
      ]),
      num("pc", "Bir yandaki boşluk", "% kalınlık", 8, { when: (v) => v.gapby === "own" }),
      num("es", "Parçanın esneme payı", "mm", 0.015),
      sel("stopby", "Adımı sağlayan", "pin", [
        ["pin", "Dayama pimi"],
        ["side", "Tek yan çakı"],
        ["both", "Karşılıklı iki yan çakı"],
      ]),
      sel(
        "heel",
        "Yan çakı tipi",
        "auto",
        [
          ["auto", "Kendiliğinden (1 mm üstü ökçeli)"],
          ["heel", "Ökçeli"],
          ["flat", "Düz"],
        ],
        { when: (v) => v.stopby === "side" || v.stopby === "both" },
      ),
      sel(
        "tool",
        "Zımba ve dişi çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("mw", "Dişide en az et", "mm", 5),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
      num("rate", "Vuruş sayısı", "1/dk", 60),
    ],
    run(v) {
      const { S } = v;
      need(v.part?.loops?.length, "Önce kesilecek parçayı modelden okuyun");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      const part = +v.flip ? turnedOver(v.part) : v.part;
      need(S >= 0.1 && S <= 10, "Sac kalınlığı 0,1 ile 10 mm arasında olmalı");
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.mw >= 2, "Dişide en az et 2 mm'den küçük olamaz");
      const tau = 0.8 * v.Rm;
      const warn = [];
      const rho = v.rho || 7.85;
      const nc = { side: 1, both: 2 }[v.stopby] || 0;
      const extra = nc * row(TRIM, S)[1];
      const margins = (w, h) => {
        const e = webs(S, w, h)[1];
        return [webs(S, h, h + 2 * e)[0], e];
      };
      need(!nc || S <= 4, "4 mm'den kalın sacda yan çakı kullanılmaz; dayama pimini seçin");
      const real = (L) =>
        nc
          ? L.map((q) => ({ ...q, use: (q.use * q.B) / (q.B + extra) })).sort(
              (a, b) => Math.round(b.use * 250) - Math.round(a.use * 250),
            )
          : L; // the side cutters make waste too
      const all = real(layouts(part, S, margins));
      const lay = v.lay === "own" ? real(layouts(part, S, margins, [v.th % 360]))[0] : all[0];
      const { th, step, B, web } = lay;
      const at = (loop, i) => moved(loop, th, [lay.o[0] + i * step, lay.o[1]]);
      // stations: holes that come too close in the die go into different ones, and the outline waits until it has room
      const [outer, ...holes] = part.loops;
      const set = [];
      const H = holes
        .map((loop) => ({ loop, round: roundOf(loop), ...along(loop), ...inside(loop) }))
        .sort((a, b) => b.A - a.A);
      const free = (P) => set.every((Q) => gap(P, Q) >= v.mw);
      H.forEach((h) => {
        let i = 0;
        while (i < 8 && !free(points(at(h.loop, i), 12))) i++;
        need(i < 8, "Delikler dişi plakada birbirine çok yakın; en az et değerini küçültün");
        h.st = i;
        h.P = points(at(h.loop, i), 12);
        set.push(h.P);
      });
      let N = H.length ? Math.max(...H.map((h) => h.st)) + 1 : 0;
      const first = N;
      while (N < first + 6 && !free(points(at(outer, N), 12))) N++;
      need(free(points(at(outer, N), 12)), "Delik istasyonu ile kesme istasyonu arasında yeterli et kalmıyor");
      if (N > first)
        warn.push(
          `Kesme istasyonundan önce ${N - first} boş istasyon bırakıldı; dişide ${say(v.mw)} mm et kalması için gerekli`,
        );
      // forces, each at the middle of its cutting line
      const O = { ...along(outer), ...inside(outer) };
      const c = v.gapby === "own" ? null : v.gapby === "life" ? 0.01 : 0.005;
      const Sp = c ? clearance(S, tau, c) : (v.pc / 100) * S;
      need(Sp > 0 && Sp < S / 2, "Kesme boşluğu sıfırdan büyük, kalınlığın yarısından küçük olmalı");
      H.forEach((h) => {
        const b = boxOfPts(points(h.loop, 5));
        h.w = h.round?.d || Math.min(b[2] - b[0], b[3] - b[1]);
        h.F = h.L * S * tau * factor(h.w, S);
      });
      const rounds = H.filter((h) => h.round && h.round.d >= Math.max(3, S)).map((h) => ({
        h,
        c: along(at(h.loop, N)).c,
      }));
      const Pn = points(at(outer, N), 4);
      const pilots = []; // the two that lie farthest apart
      if (rounds.length) {
        let best = [rounds[0]];
        let far = 0;
        rounds.forEach((a, i) =>
          rounds.slice(i + 1).forEach((b) => {
            const d = Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]);
            if (d > far) {
              far = d;
              best = [a, b];
            }
          }),
        );
        pilots.push(...best.filter((p) => toEdge(p.c, Pn) > p.h.round.d / 2 + 2));
      }
      const more = pilots.length ? 0.05 : 0;
      const side = nc
        ? cuttersAt({
            n: nc,
            S,
            step,
            long: +(step + more).toFixed(2),
            B,
            web,
            N,
            box: boxOfPts(Pn),
            free: (P) => [...set, Pn].every((Q) => gap(P, Q) >= v.mw),
          })
        : null;
      const W0 = B + extra;
      if (side) {
        side.heel = v.heel === "heel" || (v.heel !== "flat" && S > 1) ? S + 3 : 0;
        side.F = (side.long + side.trim) * S * tau;
      }
      const Fo = O.L * S * tau;
      const Fh = H.reduce((s, h) => s + h.F, 0) + (side ? side.K.length * side.F : 0);
      const F = Fo + Fh;
      const [, k1, k2] = row(PULL, S);
      const Fs = k1 * Fo + k2 * Fh;
      const land = row(LAND, S)[1];
      const stuck = Math.ceil(land / S);
      const Fi = 0.05 * F * Math.min(stuck, 10);
      const need1 = v.eks * (F + Fi);
      const press = PRESSES.find((p) => p * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const mid = (loop, i) => along(at(loop, i)).c;
      const M = [
        [Fo, mid(outer, N)],
        ...H.map((h) => [h.F, mid(h.loop, h.st)]),
        ...(side
          ? side.K.flatMap((q) => [
              [side.long * S * tau, [(q.x0 + q.x) / 2, (q.s * B) / 2]],
              [side.trim * S * tau, [q.x0, (q.s * (B + side.trim)) / 2]],
            ])
          : []),
      ];
      const cop = [0, 1].map((i) => M.reduce((s, [f, q]) => s + f * q[i], 0) / F);
      const [, xs] = row(WORK, tau);
      const W = xs[S < 1 ? 0 : S <= 2 ? 1 : S <= 4 ? 2 : 3] * F * S * 1e-3;
      // stop: in the opening of the part cut before
      const [, hs, hz] = row(CHANNEL, S);
      const rs = Math.min(3, lay.w * 0.15, lay.h * 0.2);
      const rh = Math.min(Math.max(rs, rs + v.mw - web), Math.min(lay.w, lay.h) * 0.35);
      const q0 = side ? null : stopAt(Pn, rh);
      const over = 0.1;
      need(side || q0, "Bant dayaması parçanın açıklığına sığmıyor");
      const stop = side ? null : { x: q0.x + step + (pilots.length ? over : 0), y: q0.y, rs, rh, h: hs };
      if (stop) stop.wall = stop.x - rs - boxOfPts(Pn)[2] > 0 ? toEdge([stop.x, stop.y], Pn) - rs : 0;
      // plates
      const ds = row(DIESCREWS, Math.max(B, lay.w * 1.6 + N * step))[1];
      const xsAll = [...set, Pn].map(boxOfPts);
      const x0 = Math.min(...xsAll.map((b) => b[0]));
      const x1 = Math.max(...xsAll.map((b) => b[2]));
      const rim = rimOf(lay.w);
      const play = 0.2 + 0.002 * B;
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const rail = Math.max(
        2.8 * ds,
        2 * EDGE,
        rimOf(lay.h) - lay.edge,
        shank[0] + CAPS[ds][0] + 2 - B,
        side ? side.wide + 2 + EDGE + 1.2 * ds : 0,
      ); // the heads of the screws stay clear of the shank
      const right = Math.max(x1 + rim, stop ? stop.x + rh + 5 : 0, ...(side ? side.K.map((q) => q.x + 14 + 4) : []));
      const left = Math.min(
        x0 - Math.max(10, N ? rimOf(Math.max(...H.map((h) => h.w))) : rim),
        ...(side ? side.K.map((q) => q.x0 - Math.max(EDGE, rimOf(side.wide))) : []),
      );
      const LP = Math.max(roundUp(right - left, 5), roundUp(2 * EDGE + 6 * ds, 5));
      const WP = roundUp(B + 2 * play + 2 * rail, 5);
      const xm = (left + right) / 2; // xm: the middle of the die, counted from the first station
      const Fk = Math.cbrt(F / G);
      const lo = Math.min(lay.w, lay.h) + 3;
      let h = plateFor(Math.max(16, Fk), "Dişi plaka", warn);
      const bend = (t) => (Fo * lo) / 8 / (((WP - (lay.w > lay.h ? lay.h : lay.w)) * t * t) / 6);
      while (bend(h) > 294 && h < PLATES.at(-1)) h = PLATES[PLATES.indexOf(h) + 1];
      const ts = plateFor(
        Math.max(v.guide === "plate" ? 18 : 16, Math.cbrt(Fs / G), CAPS[ds][1] + 6),
        "Sıyırıcı plaka",
        warn,
      );
      const pen = 1;
      let a = HOLDERS[0];
      let l = 0;
      for (const q of HOLDERS) {
        a = q;
        l = upTo(q + 12 + ts + hz + pen, LENGTHS);
        if (a >= l / 3) break;
      }
      const open = l - a - ts - hz - pen;
      const t1 = plateFor(Math.max(22, 1.25 * h, 1.5 * ds + 6), "Alt taban", warn);
      const t2 = plateFor(Math.max(22, 0.8 * t1, shank[5] - shank[3] + 1, CAPS[ds][1] + 8), "Üst taban", warn);
      const tb = F > 250e3 ? 10 : 6;
      // punches: pressure on the tip and on the head, buckling between holder and strip
      const lf = l - a;
      const guided = v.guide === "plate" ? 2 : 1;
      const punches = H.map((q) => {
        const d = q.round ? q.round.d + v.es : null;
        const sh = q.round ? (d >= 6 ? d : upTo(d + 2, [5, 6, 8, 10])) : null;
        const A = d ? (PI * d * d) / 4 : q.A;
        const I = d ? (PI * d ** 4) / 64 : q.I;
        return {
          loop: q.loop,
          st: q.st,
          c: mid(q.loop, q.st),
          d,
          sh,
          F: q.F,
          tip: q.F / A,
          head: q.F / (sh ? (PI * sh * sh) / 4 : A),
          nb: (guided * PI * PI * E * I) / (lf * lf) / q.F,
          w: q.w,
        };
      });
      const worst = punches.reduce((m, p) => (!m || p.nb < m.nb ? p : m), null);
      const tip = Math.max(0, ...punches.map((p) => p.tip));
      const head = Math.max(Fo / O.A, ...punches.map((p) => p.head));
      const small = punches.filter((p) => p.w < S);
      const shut = t1 + h + hz + ts + open + a + tb + t2;
      const post = postFor(LP * WP);
      const sheet = W0 * step * S * rho * 1e-3; // grams for one part
      if (part.bends)
        warn.push(
          `Parçada ${part.bends} büküm var. Bu kalıp açınımı keser; büküm için ayrı bir bükme kalıbı gerekir (BUKMEKALIBI)`,
        );
      if (small.length)
        warn.push(
          `Sac kalınlığından küçük ${small.length} delik var; zımba kırılabilir. Deliği büyütmek ya da matkapla delmek daha güvenlidir`,
        );
      if (tip > 1200)
        warn.push(`Zımba ucunda basınç ${say(tip)} MPa. 1200 MPa üstünde yüksek alaşımlı çelik ya da HSS gerekir`);
      const by = side ? "yan çakıyla" : "dayamayla";
      if (!pilots.length)
        warn.push(
          H.length
            ? `Arama pimi için uygun yuvarlak delik yok; adım yalnız ${by} sağlanır`
            : `Parçada delik yok; adım yalnız ${by} sağlanır, arama pimi konmadı`,
        );
      if (Math.abs(cop[0] - xm) > LP / 6)
        warn.push(
          "Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu, kalıbı prese bağlarken buna dikkat edin",
        );
      if (stop && stop.wall < 2.5)
        warn.push(
          `Dayama pimi ile kesme ağzı arasında ${f2(stop.wall)} mm et kalıyor; daha büyük köprü ya da yan çakı düşünün`,
        );
      if (side && S > 3)
        warn.push("3 mm üstündeki sacda yan çakı bandı eğebilir; yan itme kuvveti büyüktür. Dayama pimini de deneyin");
      if (S < 0.3 && !side)
        warn.push(
          "0,3 mm altındaki sacda adımı yan çakı ile sağlamak önerilir; adımı sağlayan olarak yan çakıyı seçin",
        );
      const parts = part.loops.length - 1;
      const pass = (x) => x === true;
      return {
        warn,
        strip: {
          lay,
          N,
          at: { outer, holes: H.map((q) => ({ loop: q.loop, st: q.st })) },
          stop,
          side,
          xm,
          pilots: pilots.map((p) => ({ c: p.c, d: p.h.round.d })),
          LP,
          WP,
          cop,
        },
        out: {
          part,
          S,
          th,
          o: lay.o,
          step,
          B,
          web,
          edge: lay.edge,
          w: lay.w,
          hh: lay.h,
          N,
          outer,
          punches,
          pilots: pilots.map((p) => ({ c: p.c, d: +(p.h.round.d - 0.05).toFixed(3), hole: p.h.round.d })),
          stop,
          side,
          W0,
          EDGE,
          cop,
          xm,
          LP,
          WP,
          rail: (WP - B) / 2 - play,
          play,
          h,
          hz,
          ts,
          a,
          l,
          open,
          pen,
          t1,
          t2,
          tb,
          ds,
          shank,
          post,
          Sp,
          es: v.es,
          land,
          guide: v.guide,
          slack: PLAY[v.guide],
          tool: TOOLS[v.tool],
          shut,
          press,
          F,
          use: lay.use,
          CAPS: CAPS[ds],
          bolts: BOLTS,
          pins: PINS,
        },
        rows: [
          ["Bant genişliği", W0, side ? `mm (kesildikten sonra ${f2(B)})` : "mm"],
          ["Adım", step, "mm"],
          ["Köprü / kenar payı", `${f2(web)} / ${f2(lay.edge)}`, "mm"],
          ["Yerleştirme açısı", th, "°"],
          ...(side
            ? [
                [
                  "Yan çakı",
                  `${f2(side.long)}×${side.wide}`,
                  `mm, ${side.K.length} adet, ${side.heel ? "ökçeli" : "düz"}; kenardan ${f2(side.trim)} mm keser`,
                ],
              ]
            : []),
          ["Malzemeden yararlanma", lay.use * 100, "%"],
          ["İstasyon sayısı", N + 1, `${parts} delik, 1 çevre kesimi`],
          ["Kesme kuvveti", F / 1000, "kN"],
          ["Sıyırma kuvveti", Fs / 1000, "kN"],
          ["Parçayı dişiden itme kuvveti", Fi / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Kesme işi", W, "J"],
          ["Volan gücü", (W * v.rate) / 60000 / 0.7, "kW"],
          ["Kesme boşluğu, bir yan", Sp, `mm (kalınlığın %${f2((100 * Sp) / S)} kadarı)`],
          ["Basınç merkezi, kalıp ortasından", `${f2(cop[0] - xm)} ; ${f2(cop[1])}`, "mm"],
          ["Dişi plaka", `${LP}×${WP}×${h}`, "mm"],
          ["Dişi plakada eğilme", bend(h), "MPa (en çok 294)", pass(bend(h) <= 294)],
          ["Zımba boyu / raptiye", `${l} / ${a}`, "mm (raptiye en az üçte biri)", pass(a >= l / 3 - 1e-9)],
          ...(worst
            ? [
                ["Burkulma emniyeti (en ince zımba)", worst.nb, "en az 1,78", pass(worst.nb >= 1.78)],
                ["En küçük delik / sac kalınlığı", Math.min(...punches.map((p) => p.w)) / S, "en az 1", !small.length],
                ["Zımba ucunda basınç", tip, "MPa"],
              ]
            : []),
          ["Zımba başında basınç", head, head > 200 ? "MPa, 200 üstü: sert baskı plakası şart" : "MPa"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Bir parça için bant", sheet, "g"],
          ["1 m banttan", Math.floor(1000 / step), "parça"],
        ],
        steps: [
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          [
            "Kesme boşluğu",
            S <= 3 ? (c ? "Sp = c·S·√τ (τ kg/mm²)" : "Sp = %·S") : c ? "2Sp = (1,5·0,01·S − 0,015)·√τ" : "Sp = %·S",
            `${f3(Sp)} mm`,
          ],
          [
            "Kesme kuvveti",
            "P = ΣU·S·τ (küçük deliklerde τ artar)",
            `${say(O.L + H.reduce((s, q) => s + q.L, 0))}·${say(S)}·${say(tau)} → ${say(F / 1000)} kN`,
          ],
          ...(side
            ? [
                [
                  "Bant genişliği",
                  `B = parça + 2·kenar${nc > 1 ? " + 2·i" : " + i"}, i yan çakı payı`,
                  `${f2(lay.h)} + 2·${f2(lay.edge)} + ${nc > 1 ? "2·" : ""}${f2(side.trim)} = ${f2(W0)} mm`,
                ],
                [
                  "Yan çakı boyu",
                  more ? "l = adım + 0,05 (arama pimi bandı geri çeker)" : "l = adım",
                  `${f2(side.long)} mm`,
                ],
                ["Yan çakı kesme kuvveti", "P = (l + i)·S·τ", `${say(side.F / 1000)} kN (${side.K.length} adet)`],
              ]
            : []),
          ["Sıyırma", `Ps = %${say(k1 * 100)}·P çevre + %${say(k2 * 100)}·P delik`, `${say(Fs / 1000)} kN`],
          ["İtme", "Pi = 0,05·P·n, n: dişide kalan parça", `n = ${Math.min(stuck, 10)} ; ${say(Fi / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(P + Pi)`, `${say(need1 / 1000)} kN`],
          ["Kesme işi", "A = x·P·S", `${say(W)} J`],
          ["Dişi ölçüsü (çevre)", "Parça − esneme payı", `−${f3(v.es)} mm`],
          ["Erkek ölçüsü (çevre)", "Dişi − 2·Sp", `−${f3(v.es + 2 * Sp)} mm`],
          ["Zımba ölçüsü (delik)", "Delik + esneme payı", `+${f3(v.es)} mm`],
          ["Dişi ölçüsü (delik)", "Zımba + 2·Sp", `+${f3(v.es + 2 * Sp)} mm`],
          ["Dişi kalınlığı", "h = ∛P (kg), sonra eğilme denetimi", `${say(Fk)} → ${h} mm`],
          ["Dişi kenar payı", "a = l·k, en az 10 mm", `${say(rim)} mm`],
          ["Sıyırıcı kalınlığı", "t = ∛Ps (kg)", `${say(Math.cbrt(Fs / G))} → ${ts} mm`],
          ["Burkulma", v.guide === "plate" ? "Pk = 2·π²·E·J/l²" : "Pk = π²·E·J/l²", worst ? `l = ${say(lf)} mm` : "-"],
        ],
        table: {
          head: ["Açı °", "Adım mm", "Bant mm", "Yararlanma %"],
          rows: [lay, ...all.filter((q) => q !== lay)]
            .slice(0, 10)
            .map((q) => [String(q.th), f2(q.step), f2(q.B + extra), f2(q.use * 100)]),
        },
      };
    },
  },
};
