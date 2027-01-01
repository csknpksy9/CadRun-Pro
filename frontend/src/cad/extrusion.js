// Extrusion die for solid aluminium profiles ("Kalıp Araçları > Ekstrüzyon"): the calculation; extrusionmodel.js builds the die from `out`.
// The profile comes as a closed loop, the way a cutting die reads its part (dieshape.js). The bearing of the die, the short land that shapes the metal, is
// longer where the wall is thick and near the middle of the container, so that the metal leaves everywhere at the same speed.
import { need, num, roundUp, say, sel } from "./machfields";
import { ccw, gap, inside, moved, points, toEdge, within } from "./dieshape";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// f: flow stress against that of 6063, T: temperature of the billet °C, max: largest extrusion ratio, v: speed of the ram mm/s, kb: bearing against 6063
export const ALLOYS = {
  6063: { n: "EN AW-6063 / 6060", f: 1, T: [460, 490], max: 150, v: [8, 15], kb: 1 },
  6005: { n: "EN AW-6005A", f: 1.2, T: [470, 500], max: 120, v: [6, 10], kb: 1.1 },
  6061: { n: "EN AW-6061", f: 1.4, T: [480, 510], max: 100, v: [4, 8], kb: 1.2 },
  6082: { n: "EN AW-6082", f: 1.5, T: [490, 520], max: 80, v: [3, 6], kb: 1.2 },
  7075: { n: "EN AW-7075", f: 2.4, T: [380, 420], max: 40, v: [1, 3], kb: 1.3 },
};
// Presses: force MN, container, billet, die, die ring (and bolster), thickness of die, backer and bolster
export const PRESSES = [
  [6.3, 107, 102, 150, 210, 30, 50, 80],
  [9, 132, 127, 180, 250, 35, 55, 90],
  [12.5, 158, 152, 210, 290, 40, 60, 100],
  [18, 184, 178, 240, 330, 45, 70, 110],
  [22, 210, 203, 270, 370, 50, 75, 120],
  [27.5, 237, 229, 300, 420, 55, 85, 130],
  [35, 262, 254, 330, 460, 60, 90, 140],
  [55, 315, 305, 390, 540, 70, 105, 160],
];
const COUNTS = [1, 2, 3, 4, 6];
export const REACH = 0.85; // of the container that the openings may use
export const HOTDIE = 650; // MPa that hot die steel may carry at 450-500 °C

// Flow stress of 6063 in MPa: T in °C, rate in 1/s
export function flowStress(T, rate) {
  const Z = rate * Math.exp(141550 / (8.314 * (T + 273.15)));
  return Math.asinh((Z / 5.90152e9) ** (1 / 5.385)) / 0.04;
}

// ---------- the outline of the profile ----------
// The outline, counterclockwise, in short pieces: { P corners, S: [{ m middle, u inward, l length, at place along it }] }
export function sampled(loop) {
  const C = points(ccw(loop), 6);
  const L = C.reduce((s, c, i) => s + dist(c, C[(i + 1) % C.length]), 0);
  const step = L / 400;
  const P = C.flatMap((a, i) => {
    const b = C[(i + 1) % C.length];
    const k = Math.max(1, Math.ceil(dist(a, b) / step));
    return Array.from({ length: k }, (_, j) => [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }).filter((c, i, A) => dist(c, A[(i + 1) % A.length]) > 1e-6);
  let at = 0;
  const S = P.map((a, i) => {
    const b = P[(i + 1) % P.length];
    const l = dist(a, b);
    const s = {
      m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      u: [(a[1] - b[1]) / l, (b[0] - a[0]) / l],
      l,
      at: at + l / 2,
    };
    at += l;
    return s;
  });
  return { P, S, L };
}
// How far it is from a place in a direction to the outline, and how squarely it is met
function ahead(o, u, P) {
  let best = [Infinity, 0];
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length];
    const d = [b[0] - a[0], b[1] - a[1]];
    const k = cross(u, d);
    if (Math.abs(k) < 1e-12) return;
    const w = [a[0] - o[0], a[1] - o[1]];
    const t = cross(w, d) / k;
    const s = cross(w, u) / k;
    if (t > 1e-6 && s >= 0 && s <= 1 && t < best[0]) best = [t, Math.abs(k) / Math.hypot(...d)];
  });
  return best;
}
// Wall thickness at every piece: the largest circle that fits between the outlines and reaches there
export function fits(S) {
  const R = S.map((a) => {
    let r = Infinity;
    for (const b of S) {
      const d = [b.m[0] - a.m[0], b.m[1] - a.m[1]];
      const k = d[0] * a.u[0] + d[1] * a.u[1];
      if (k > 1e-6) r = Math.min(r, (d[0] ** 2 + d[1] ** 2) / (2 * k));
    }
    return { r, c: [a.m[0] + r * a.u[0], a.m[1] + r * a.u[1]] };
  });
  const slack = Math.max(...S.map((q) => q.l));
  return S.map((a, i) =>
    R.reduce((t, q) => (2 * q.r > t && dist(q.c, a.m) <= 1.45 * q.r + slack ? 2 * q.r : t), 2 * R[i].r),
  );
}
// The same for a profile. end: the tip of a wall, held from three sides
export function walls({ P, S, L }) {
  const thick = fits(S);
  const turn = S.map((a, i) => Math.asin(Math.max(-1, Math.min(1, cross(S.at(i - 1).u, a.u)))));
  const far = (a, b) => Math.min(Math.abs(a - b), L - Math.abs(a - b));
  const out = S.map((a, i) => {
    const t = thick[i];
    let w = 0;
    S.forEach((b, j) => (w += far(b.at - b.l / 2, a.at) <= t ? turn[j] : 0));
    return { t, end: w > 2.6 && ahead(a.m, a.u, P)[0] > 1.8 * t };
  });
  const tips = S.filter((_, i) => out[i].end); // and the sides next to them
  return out.map((q, i) => ({ t: q.t, end: q.end || tips.some((b) => far(b.at, S[i].at) <= 0.75 * q.t) }));
}
// The narrowest gap that the outline leaves between two of its sides
export const gapOf = ({ P, S }) =>
  S.reduce((g, a) => {
    const [t, k] = ahead(a.m, [-a.u[0], -a.u[1]], P);
    return k > 0.7 ? Math.min(g, t) : g;
  }, Infinity);
// The tongue: the pocket of the outline with the largest area against the square of its mouth. { A, w, e: how far its middle is from the mouth }
export function tongueOf({ P }) {
  const k = Math.max(1, Math.round(P.length / 160));
  const Q = P.filter((c, i) => i % k === 0);
  const n = Q.length;
  const F = [0];
  for (let i = 0; i < 2 * n; i++) F.push(F[i] + cross(Q[i % n], Q[(i + 1) % n]) / 2);
  const all = [];
  for (let i = 0; i < n; i++)
    for (let d = 2; d < n - 1; d++) {
      const [a, b] = [Q[i], Q[(i + d) % n]];
      const A = -(F[i + d] - F[i] + cross(b, a) / 2);
      const w = dist(a, b);
      if (A > 1 && w > 1e-6 && A > 0.15 * w * w) all.push({ i, d, A, w, q: A / w / w });
    }
  all.sort((x, y) => y.q - x.q);
  for (const c of all.slice(0, 4000)) {
    const [a, b] = [Q[c.i], Q[(c.i + c.d) % n]];
    if (
      [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].some((s) =>
        within([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])], Q),
      )
    )
      continue;
    const Z = Array.from({ length: c.d + 1 }, (_, j) => Q[(c.i + j) % n]);
    const n0 = [(b[1] - a[1]) / c.w, (a[0] - b[0]) / c.w];
    const h = (p) => Math.abs((p[0] - a[0]) * n0[0] + (p[1] - a[1]) * n0[1]);
    let e = 0;
    Z.forEach((p, j) => {
      const q = Z[(j + 1) % Z.length];
      e += (-cross([p[0] - a[0], p[1] - a[1]], [q[0] - a[0], q[1] - a[1]]) / 2) * ((h(p) + h(q)) / 3);
    });
    return { A: c.A, w: c.w, q: c.q, e: Math.abs(e) / c.A, mouth: [a, b] };
  }
  return null;
}
// Stress in a tongue under the pressure p, MPa: die of the height h and backer HB carry it together, each cut back by its own play
export function heldTongue(t, p, h, HB, off, offB) {
  const [wd, wb] = [t.w - 2 * off, t.w - 2 * offB];
  const [Id, Ib] = [(wd * h ** 3) / 12, (wb * HB ** 3) / 12];
  const part = Id / (Id + Ib);
  const Q = p * t.A;
  return {
    s: (Q * t.e * part * h) / 2 / Id,
    tau: (1.5 * Q * part) / (wd * h),
    sb: (Q * t.e * (1 - part) * HB) / 2 / Ib,
  };
}
// Neighbouring pieces with the same bearing: [{ b, i: first piece, n: how many, l: length }]. Runs under `least` mm join their longer neighbour
export function runsOf(B, S, least) {
  const n = B.length;
  let out = [];
  const from = B.findIndex((b, i) => b !== B[(i + n - 1) % n]);
  if (from < 0) return [{ b: B[0], i: 0, n, l: S.reduce((s, q) => s + q.l, 0) }];
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    const last = out.at(-1);
    if (last && last.b === B[i]) Object.assign(last, { n: last.n + 1, l: last.l + S[i].l });
    else out.push({ b: B[i], i, n: 1, l: S[i].l });
  }
  while (least && out.length > 1) {
    const k = out.reduce((m, q, i) => (q.l < out[m].l ? i : m), 0);
    if (out[k].l >= least && out.length <= 24) break;
    const [p, q] = [out.at(k - 1), out[(k + 1) % out.length]];
    const C = [...B];
    const b =
      Math.abs(p.b - out[k].b) < Math.abs(q.b - out[k].b) ||
      (p.b !== q.b && p.l > q.l && Math.abs(p.b - out[k].b) === Math.abs(q.b - out[k].b))
        ? p.b
        : q.b;
    for (let j = 0; j < out[k].n; j++) C[(out[k].i + j) % n] = b;
    B = C;
    out = runsOf(B, S, 0);
  }
  return out;
}
// The area behind a run of the outline, from just inside it to `d` outside
export function band({ P, S }, run, d) {
  const side = (off, k) => {
    const Q = [];
    for (let j = 0; j < run.n; j++) {
      const i = (run.i + j) % S.length;
      const { u } = S[i];
      // the ends reach a little into the next run, so that two pockets never meet in a single edge
      const [e0, e1] = [j ? 0 : -0.05, j < run.n - 1 ? 0 : 0.05];
      for (const [p, e] of [
        [P[i], e0],
        [P[(i + 1) % P.length], e1],
      ])
        Q.push([p[0] - k * off * u[0] + e * u[1], p[1] - k * off * u[1] - e * u[0]]);
    }
    return Q.filter((q) => within(q, P) === k < 0 && toEdge(q, P) > off * 0.995);
  };
  const Q = [...side(0.04, -1), ...side(d, 1).reverse()].map((q) => q.map(neat));
  const A = Q.filter((q, i) => dist(q, Q.at(i - 1)) > 0.02);
  untangle(A);
  const keep = [];
  for (let i = 0; i < A.length;) {
    // on to the farthest corner that a straight line reaches without leaving the others behind
    keep.push(A[i]);
    let j = i + 1;
    while (j + 1 < A.length && A.slice(i + 1, j + 1).every((q) => offLine(q, A[i], A[j + 1]) < 0.003)) j++;
    i = j;
  }
  return keep;
}
// Where the outline crosses itself, the small loop is cut off
function untangle(A) {
  for (let i = 0; i < A.length; i++)
    for (let j = Math.min(A.length - 1, i + 24); j > i + 1; j--) {
      const [a, b, c, d] = [A[i], A[(i + 1) % A.length], A[j], A[(j + 1) % A.length]];
      if (c === a || d === a) continue;
      const [u, w, o] = [
        [b[0] - a[0], b[1] - a[1]],
        [d[0] - c[0], d[1] - c[1]],
        [c[0] - a[0], c[1] - a[1]],
      ];
      const k = cross(u, w);
      if (Math.abs(k) < 1e-9) continue;
      const [t, s] = [cross(o, w) / k, cross(o, u) / k];
      if (t < 0 || t > 1 || s < 0 || s > 1) continue;
      A.splice(i + 1, j - i, [neat(a[0] + t * u[0]), neat(a[1] + t * u[1])]);
      break;
    }
}
const offLine = (q, a, b) => {
  const d = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(...d) || 1;
  const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l / l));
  return dist(q, [a[0] + t * d[0], a[1] + t * d[1]]);
};
export function hull(P) {
  const Q = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (L) => {
    const H = [];
    for (const p of L) {
      while (
        H.length > 1 &&
        cross([H.at(-1)[0] - H.at(-2)[0], H.at(-1)[1] - H.at(-2)[1]], [p[0] - H.at(-1)[0], p[1] - H.at(-1)[1]]) <= 1e-6
      )
        H.pop();
      H.push(p);
    }
    return H.slice(0, -1);
  };
  return [...half(Q), ...half(Q.reverse())];
}
// The same with few corners: short sides go, their neighbours are drawn out until they meet
export function plainer(P) {
  let Q = P;
  const size = Math.max(...Q.map((a) => Math.max(...Q.map((b) => dist(a, b)))));
  for (;;) {
    const n = Q.length;
    const side = (i) => dist(Q[(i + n) % n], Q[(i + 1) % n]);
    let best = null;
    for (let i = 0; i < n && n > 4; i++) {
      const [a, b, c, d] = [Q.at(i - 1), Q[i], Q[(i + 1) % n], Q[(i + 2) % n]];
      const [u, w] = [
        [b[0] - a[0], b[1] - a[1]],
        [d[0] - c[0], d[1] - c[1]],
      ];
      const k = cross(u, w);
      if (side(i) > 0.12 * size || k < 0.02 * Math.hypot(...u) * Math.hypot(...w)) continue;
      const t = cross([c[0] - a[0], c[1] - a[1]], w) / k;
      const p = [a[0] + t * u[0], a[1] + t * u[1]];
      const grow = Math.max(dist(p, b), dist(p, c));
      if (t >= 1 && grow < 0.12 * size && (!best || grow < best.grow)) best = { i, p, grow };
    }
    if (!best) return Q;
    const j = (best.i + 1) % n;
    Q = Q.map((q, i) => (i === best.i ? best.p.map(neat) : q)).filter((_, i) => i !== j);
  }
}
export const middle = (P) => {
  let [A, x, y] = [0, 0, 0];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const k = cross(p, q);
    A += k;
    x += (p[0] + q[0]) * k;
    y += (p[1] + q[1]) * k;
  });
  return [x / A / 3, y / A / 3];
};
// n openings evenly round the middle of the container, as near to it as the web allows: { L: [[angle, [x, y]]], r: radius of the circle round them }
export function arranged(H, n, web) {
  const at = (th, R, i) =>
    moved([{ t: "poly", pts: [...H, H[0]] }], th + (360 * i) / n, [
      R * Math.cos((2 * PI * i) / n),
      R * Math.sin((2 * PI * i) / n),
    ])[0].pts.slice(0, -1);
  const round = (Q) => Math.max(...Q.map((p) => Math.hypot(...p)));
  if (n === 1) return { L: [[0, [0, 0]]], r: round(H) };
  let best = null;
  const size = round(H);
  for (const th of [0, 90, 180, 270]) {
    let [lo, hi] = [0, (size + web) / Math.sin(PI / n)];
    for (let k = 0; k < 14; k++) {
      const R = (lo + hi) / 2;
      if (gap(at(th, R, 0), at(th, R, 1)) >= web) hi = R;
      else lo = R;
    }
    const r = round(at(th, hi, 0));
    if (!best || r < best.r - 1e-6)
      best = {
        r,
        L: Array.from({ length: n }, (_, i) => [
          th + (360 * i) / n,
          [hi * Math.cos((2 * PI * i) / n), hi * Math.sin((2 * PI * i) / n)],
        ]),
      };
  }
  return best;
}
export const scaled = (loop, k, o) => {
  const f = ([x, y]) => [(x - o[0]) * k, (y - o[1]) * k];
  return loop.map((c) => ({
    ...c,
    ...(c.p1 ? { p1: f(c.p1), p2: f(c.p2) } : {}),
    ...(c.c ? { c: f(c.c), r: c.r * k } : {}),
    ...(c.pts ? { pts: c.pts.map(f) } : {}),
  }));
};

// ---------- a profile to begin with ----------
// Corners [x, y, r] joined by lines and arcs, counterclockwise
export const cornered = (P) => {
  const n = P.length;
  const ends = P.map((p, i) => {
    const [a, b] = [P[(i + n - 1) % n], P[(i + 1) % n]];
    const u = [(a[0] - p[0]) / dist(a, p), (a[1] - p[1]) / dist(a, p)];
    const w = [(b[0] - p[0]) / dist(b, p), (b[1] - p[1]) / dist(b, p)];
    const half = Math.acos(u[0] * w[0] + u[1] * w[1]) / 2;
    const t = p[2] / Math.tan(half);
    const m = [u[0] + w[0], u[1] + w[1]];
    const s = p[2] / Math.sin(half) / Math.hypot(...m);
    const c = [p[0] + m[0] * s, p[1] + m[1] * s];
    const [q0, q1] = [u, w].map((v) => [p[0] + v[0] * t, p[1] + v[1] * t]);
    const [a0, a1] = [q0, q1].map((q) => Math.atan2(q[1] - c[1], q[0] - c[0]));
    return {
      q0,
      q1,
      arc: cross(u, w) < 0 ? { t: "arc", c, r: p[2], a0, a1 } : { t: "arc", c, r: p[2], a0: a1, a1: a0, rev: 1 },
    };
  });
  return ends.flatMap((e, i) => [e.arc, { t: "line", p1: e.q1, p2: ends[(i + 1) % n].q0 }]);
};
export const BARSAMPLE = {
  name: "Örnek U profil",
  bar: true,
  bends: 0,
  loops: [
    cornered([
      [-25, -15, 1],
      [25, -15, 1],
      [25, 15, 0.8],
      [23, 15, 0.8],
      [23, -12, 0.8],
      [-23, -12, 0.8],
      [-23, 15, 0.8],
      [-25, 15, 0.8],
    ]),
  ],
};

export const EXTRUSIONS = {
  extrusion: {
    label: "Ekstrüzyon Kalıbı",
    group: "kalip",
    title: "Ekstrüzyon Kalıpları",
    icon: "Boxes",
    // Source: Akma gerilmesi: AA6063 sıcak basma sabitleri (Appl. Sci. 10, 263); sıcaklık, hız ve en büyük oran: üretici kılavuzları; açıklıkların yeri ve en kısa yatak: US 5870922 (Laue ve Stenger); öteki alaşımların dayanım oranları, pres ve takım ölçüleri yaygın değerler
    note: "Alüminyumdan dolu ve açık profiller için düz kalıp. Isıtılan takoz kovandan kalıba itilir, metal kalıptaki açıklıktan profil olarak çıkar. Açıklığı biçimlendiren kısa yatak, metalin yavaş aktığı ince ve dış yerlerde kısa, hızlı aktığı kalın ve ortadaki yerlerde uzundur; profil böylece bükülmeden çıkar.",
    inputs: [
      { k: "part", l: "Profil", t: "part", d: BARSAMPLE },
      sel(
        "metal",
        "Alaşım",
        "6063",
        Object.entries(ALLOYS).map(([k, q]) => [k, q.n]),
      ),
      sel("press", "Pres", "auto", [
        ["auto", "Profile göre"],
        ...PRESSES.map((p) => [String(p[0]), `${f2(p[0])} MN, kovan Ø${p[1]}`]),
      ]),
      sel("n", "Açıklık sayısı", "auto", [["auto", "Orana göre"], ...COUNTS.map((c) => [String(c), String(c)])]),
      num("LD", "Takozun boy/çap oranı", "", 3.5),
      num("ram", "İtme hızı (0: alaşıma göre)", "mm/s", 0),
      num("Kw", "Yatak boyu / et kalınlığı", "", 2),
      num("sh", "Çekme payı (0: ısıdan)", "%", 0),
      num("hp", "Besleme cebi derinliği (0: yok)", "mm", 10),
      sel("steel", "Kalıp çeliği", "2344", [
        ["2344", "1.2344, 48 HRC, nitrürlü"],
        ["2367", "1.2367, 50 HRC, nitrürlü"],
      ]),
    ],
    run(v) {
      const { part } = v;
      const q = ALLOYS[v.metal];
      const warn = [];
      need(part?.loops?.length, "Önce profili modelden okuyun");
      need(
        part.loops.length === 1,
        "Profilin içinde kapalı boşluk var. Boru ve kutu profiller köprülü (porthole) kalıp ister; KOPRULUKALIP komutunu kullanın",
      );
      need(v.LD >= 1 && v.LD <= 6, "Takozun boy/çap oranı 1 ile 6 arasında olmalı");
      need(v.Kw >= 0.5 && v.Kw <= 5, "Yatak boyu / et kalınlığı 0,5 ile 5 arasında olmalı");
      need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
      need(v.ram >= 0 && v.ram <= 50, "İtme hızı 0 ile 50 mm/s arasında olmalı");
      need(v.hp === 0 || (v.hp >= 3 && v.hp <= 25), "Besleme cebi 3 ile 25 mm arasında olmalı ya da 0 yazılmalı");
      // ---------- size of the opening ----------
      const T = (q.T[0] + q.T[1]) / 2;
      const Tout = v.metal === "7075" ? 440 : 520;
      const warm = (23.5e-6 * (Tout - 20) - 12.5e-6 * (450 - 20)) * 100; // the profile shrinks, the die was cold when it was made
      const sh = v.sh || neat(roundUp(warm + 0.25, 0.05)); // 0.25: pulled straight by 0.5 %
      const k = 1 + sh / 100;
      const cold = inside(part.loops[0]).A;
      const loop = scaled(ccw(part.loops[0]), k, middle(points(ccw(part.loops[0]), 3)));
      const out = sampled(loop);
      const A = cold * k * k;
      const W = walls(out);
      const thin = Math.min(...W.map((c) => c.t));
      const thick = Math.max(...W.map((c) => c.t));
      need(thin >= 0.6, `En ince et ${f2(thin)} mm; 0,6 mm'den ince etler bu hesabın dışındadır`);
      if (thick / thin > 4)
        warn.push(
          `Et kalınlığı ${f2(thin)} ile ${f2(thick)} mm arasında değişiyor; 4 kattan büyük fark profili çıkışta büker. Etleri birbirine yaklaştırın`,
        );
      const H = plainer(hull(out.P));
      const g = gapOf(out);
      need(g >= 1.5, `Profilin iki yanı arasında yalnız ${f2(g)} mm açıklık var; kalıpta kalan dil bu basıncı taşımaz`);
      // ---------- press and number of openings ----------
      const ram = v.ram || (q.v[0] + q.v[1]) / 2;
      const Cs = 0.98 + 0.02 * (out.L / (2 * Math.sqrt(PI * A))) ** 2.25;
      const tryOne = (P, n) => {
        const [MN, Dc, Db] = P;
        const Ac = (PI * Dc * Dc) / 4;
        const lam = Ac / (n * A);
        if (lam < 1.5) return null;
        const web = Math.max(20, 0.08 * Dc);
        const lay = arranged(H, n, web);
        const de = Dc / Math.sqrt(lam);
        const rate = (6 * ram * Dc * Dc * Math.log(lam)) / (Dc ** 3 - de ** 3);
        const s = q.f * flowStress(T, rate);
        const s0 = q.f * flowStress(T, Math.max(0.05, ram / Dc)); // along the wall of the container the billet is hardly worked
        const pd = s * (0.8 + 1.5 * Math.log(lam)) * Cs;
        const pf = ((4 * s0) / Math.sqrt(3)) * v.LD * (Db / Dc) ** 2; // the billet is upset to fill the container
        return {
          P,
          n,
          lam,
          lay,
          web,
          rate,
          s,
          s0,
          pd,
          pf,
          F: ((pd + pf) * Ac) / 1e6,
          Ac,
          fits: lay.r <= (REACH * Dc) / 2,
        };
      };
      const rows = v.press === "auto" ? PRESSES : PRESSES.filter((p) => String(p[0]) === v.press);
      const all = rows
        .flatMap((p, i) => (v.n === "auto" ? COUNTS : [+v.n]).map((n) => ({ ...tryOne(p, n), i })))
        .filter((c) => c.P && c.fits);
      need(
        all.length,
        `Profil ${v.press === "auto" ? "listedeki en büyük kovana" : "bu kovana"} sığmıyor; açıklıklar kovanın % 85'i içinde kalmalı`,
      );
      const good = all.filter((c) => c.F <= c.P[0] && c.lam <= q.max && c.lam >= 10);
      const best = (L, f) => L.reduce((a, b) => (f(b) < f(a) - 1e-9 ? b : a));
      const c = good.length
        ? best(good, (x) => Math.abs(Math.log(x.lam / Math.min(50, 0.6 * q.max))) + 0.15 * x.i)
        : best(
            all,
            (x) => Math.max(0, x.F / x.P[0] - 1) + Math.max(0, x.lam / q.max - 1) + Math.max(0, 10 / x.lam - 1),
          );
      const [MN, Dc, Db, D, DR, H0, HB, HS] = c.P;
      const { n, lam } = c;
      if (lam > q.max)
        warn.push(
          `Ekstrüzyon oranı ${f2(lam)}; bu alaşım için en çok ${q.max}. Açıklık sayısını artırın ya da küçük kovan seçin`,
        );
      if (lam < 10)
        warn.push(`Ekstrüzyon oranı ${f2(lam)}; 10'un altında metal yeterince yoğrulmaz. Daha büyük kovan seçin`);
      if (c.F > MN)
        warn.push(
          `Gereken kuvvet ${f2(c.F)} MN, pres ${f2(MN)} MN. Takozu kısaltın, yavaş itin ya da büyük pres seçin`,
        );
      // ---------- bearings ----------
      const place = c.lay.L;
      const places = out.S.map((s) => {
        const a = (place[0][0] * PI) / 180;
        return Math.hypot(
          s.m[0] * Math.cos(a) - s.m[1] * Math.sin(a) + place[0][1][0],
          s.m[0] * Math.sin(a) + s.m[1] * Math.cos(a) + place[0][1][1],
        );
      });
      const land = W.map((w, i) => {
        const b = v.Kw * q.kb * w.t * (1 + 0.3 * Math.max(0, 1 - places[i] / ((REACH * Dc) / 2))) - (w.end ? 1 : 0);
        return b > 4 ? Math.min(20, Math.round(b)) : Math.max(2, Math.round(b * 2) / 2);
      });
      const runs = runsOf(land, out.S, Math.max(5, 1.5 * thin, 0.03 * out.L));
      const bmax = Math.max(...runs.map((r) => r.b));
      const bmin = Math.min(...runs.map((r) => r.b));
      if (v.Kw * q.kb * thick > 20)
        warn.push("Kalın etlerde yatak 20 mm ile sınırlandı; akış farkını besleme cebiyle dengeleyin");
      // relief behind the bearings: three steps, each wider; narrow gaps leave less room
      const off = [1, 1.5, 3].map((x) => neat(Math.min(x, (x / 3) * 0.2 * g)));
      const offB = neat(Math.min(4.5, 0.25 * g)); // opening of the backer
      const zones = runs
        .filter((r) => r.b < bmax)
        .map((r) => ({ b: r.b, P: band(out, r, off[0]) }))
        .filter((z) => z.P.length > 3);
      // ---------- die, tongue ----------
      const tongue = tongueOf(out);
      const pt = c.pd;
      const strain = (h) => (tongue ? heldTongue(tongue, pt, h, HB, off[2], offB) : null);
      const least = roundUp(v.hp + bmax + 12, 5);
      let h = Math.max(H0, least);
      const top = Math.max(h, 5 * Math.floor((0.4 * D) / 5));
      while (tongue && h < top && (strain(h - v.hp).s > HOTDIE || strain(h - v.hp).sb > HOTDIE)) h += 5;
      const st = strain(h - v.hp);
      const okT = !st || (st.s <= HOTDIE && st.tau <= 0.58 * HOTDIE && st.sb <= HOTDIE);
      if (!okT)
        warn.push(
          `Kalıpta kalan dil ${say(Math.max(st.s, st.sb), 3)} MPa ile zorlanıyor (en çok ${HOTDIE}). Profilin ağzını genişletin ya da girintisini sığlaştırın`,
        );
      if (tongue?.q > 3) warn.push(`Dil oranı (alan / ağız²) ${f2(tongue.q)}; 3'ün üstünde kalıp kırılmaya yatkındır`);
      const press = (c.F * 1e6) / ((PI * D * D) / 4 - n * A);
      // ---------- screws and pins that hold die and backer together ----------
      const M = D < 200 ? 8 : D < 300 ? 10 : 12;
      const rs = neat((Dc / 2 + D / 2) / 2);
      const need2 = M / 2 + 4 + offB;
      const loops = place.map(([th, o]) => moved(loop, th, o));
      const seen = loops.map((l) => points(l, 6));
      const free = (a, r) => seen.every((Q) => toEdge([rs * Math.cos(a), rs * Math.sin(a)], Q) > r);
      const pick = (from) => {
        for (let d = 0; d <= 40; d += 5)
          for (const s of [1, -1]) if (free(((from + s * d) * PI) / 180, need2)) return ((from + s * d) * PI) / 180;
        return (from * PI) / 180;
      };
      const polar = (a) => [neat(rs * Math.cos(a)), neat(rs * Math.sin(a))];
      const screws = [pick(45), pick(225)].map(polar);
      const pins = [pick(135), pick(322)].map(polar);
      // ---------- what comes out ----------
      const Lb = roundUp(v.LD * Db, 10);
      const Vb = ((PI * Db * Db) / 4) * Lb;
      const butt = 0.12; // stays in the container
      const kgm = cold * 2.7e-3;
      const long = (Vb * (1 - butt)) / (n * A);
      const speed = (ram * lam * 60) / 1000;
      const circle = (r) => points([{ t: "circle", c: [0, 0], r }], 6);
      const tone = [...new Set(runs.map((r) => r.b))].sort((a, b) => a - b);
      const much = (b) => runs.reduce((x, q) => x + (q.b === b ? q.l : 0), 0);
      const colour = (b) =>
        tone.length < 2 ? "w" : ["p", "e", "s", "w"][Math.round(((b - bmin) / (bmax - bmin)) * 3)];
      const wide = Math.max(1.2, 0.012 * Dc);
      const strips = place.flatMap(([th, o]) =>
        runs.map((r) => [
          moved([{ t: "poly", pts: band(out, r, Math.min(wide, 0.4 * g)) }], th, o)[0].pts,
          colour(r.b),
        ]),
      );
      const kinds = [...new Set(strips.map((s) => s[1]))];
      const range = (x) => {
        const L = tone.filter((b) => colour(b) === x);
        return L.length > 1 ? `${f2(L[0])}-${f2(L.at(-1))}` : f2(L[0]);
      };
      return {
        warn,
        figure: {
          title: "Kalıp yüzü ve yatak boyları",
          label: "Ekstrüzyon kalıbında açıklıkların yeri",
          polys: [
            [circle(Dc / 2), "a"],
            [circle((REACH * Dc) / 2), "g"],
            ...seen.map((Q) => [Q, "n"]),
            ...strips.filter((s) => s[0].length > 3),
          ],
          key: [
            ["a", `Kovan Ø${Dc}`],
            ["g", "Açıklıkların sınırı, % 85"],
            ...["p", "e", "s", "w"].filter((x) => kinds.includes(x)).map((x) => [x, `Yatak ${range(x)} mm`]),
          ],
        },
        out: {
          name: part.name,
          alloy: q.n,
          loop,
          place: place.map(([th, o]) => [th, o.map(neat)]),
          H,
          k,
          sh,
          n,
          D,
          DR,
          Dc,
          Db,
          Lb,
          h,
          HB,
          HS,
          hp: v.hp,
          offP: v.hp ? neat(Math.max(4, Math.min(8, 0.35 * c.web))) : 0,
          bmax,
          bmin,
          runs: runs.map((r) => ({ b: r.b, at: out.S[(r.i + Math.floor(r.n / 2)) % out.S.length].m })),
          zones,
          usual: tone.reduce((a, b) => (much(b) > much(a) ? b : a)),
          off,
          offB,
          M,
          screws,
          pins,
          steel: { 2344: "1.2344, 48 HRC, nitrürlü", 2367: "1.2367, 50 HRC, nitrürlü" }[v.steel],
          MN,
          F: c.F,
          T: q.T,
          Tout,
          lam,
          speed,
        },
        rows: [
          ["Kalıp takımı", `Ø${DR}×${h + HB + HS}`, "mm"],
          ["Kalıp", `Ø${D}×${h}`, `mm, destek ${HB} mm, yastık ${HS} mm`],
          ["Profil", kgm, `kg/m, kesit ${say(cold)} mm²`],
          ["Et kalınlığı", `${f2(thin / k)}-${f2(thick / k)}`, "mm (oran en çok 4)", thick / thin <= 4],
          ["Çekme payı", sh, "%"],
          ["Açıklık sayısı", n, n > 1 ? `aralarında en az ${f2(c.web)} mm` : "ortada"],
          ["Açıklıkları saran çember", 2 * c.lay.r, `mm (en çok ${f2(REACH * Dc)})`, c.fits],
          ["Ekstrüzyon oranı", lam, `(10 ile ${q.max} arasında)`, lam >= 10 && lam <= q.max],
          ["Akma gerilmesi", c.s, `MPa, ${T} °C'de`],
          ["Kalıp basıncı", c.pd, "MPa"],
          ["Kovan sürtünmesi", c.pf, "MPa, takozun başında"],
          ["Ekstrüzyon kuvveti", c.F, `MN (pres ${f2(MN)} MN)`, c.F <= MN],
          ["Yatak boyu", bmin === bmax ? f2(bmin) : `${f2(bmin)}-${f2(bmax)}`, `mm, ${runs.length} bölge`],
          ...(st
            ? [
                ["Dil oranı", tongue.q, "alan / ağız² (en çok 3)", tongue.q <= 3],
                ["Dilin eğilme gerilmesi", Math.max(st.s, st.sb), `MPa (en çok ${HOTDIE}), kalıp ve destekte`, okT],
              ]
            : []),
          ["Kalıbın desteğe basıncı", press, "MPa (en çok 600)", press <= 600],
          ["Takoz", `Ø${Db}×${Lb}`, `mm, ${say((Vb * 2.7) / 1e6, 3)} kg, ${q.T[0]}-${q.T[1]} °C`],
          ["Profil boyu", long / 1000, "m, takoz başına her açıklıktan"],
          ["Çıkış hızı", speed, `m/dak, ${f2(ram)} mm/s itmeyle; çıkışta en çok ${Tout + 40} °C`],
        ],
        steps: [
          [
            "Çekme payı",
            "s = (αAl·ΔTAl − αçelik·ΔTkalıp) + gerdirme",
            v.sh ? `yazılan % ${f2(sh)}` : `${f2(warm)} + 0,25 ; % ${f2(sh)}`,
          ],
          ["Ekstrüzyon oranı", "λ = Akovan / (n·Aprofil)", `${say(c.Ac)} / (${n}·${say(A)}) = ${say(lam, 3)}`],
          ["Şekil değiştirme hızı", "ε̇ = 6·v·D²·lnλ / (D³ − d³)", `${say(c.rate, 3)} 1/s`],
          [
            "Akma gerilmesi",
            "σ = arsinh((Z/A)^(1/n)) / β, Z = ε̇·e^(Q/RT)",
            `${say(c.s, 3)} MPa${q.f !== 1 ? ` ; 6063'ün ${f2(q.f)} katı` : ""}`,
          ],
          ["Şekil katsayısı", "Cs = 0,98 + 0,02·(U/Udaire)^2,25", say(Cs, 3)],
          ["Kalıp basıncı", "p = σ·(0,8 + 1,5·lnλ)·Cs", `${say(c.pd, 3)} MPa`],
          ["Kovan sürtünmesi", "p = 4·(σ/√3)·L/D", `${say(c.pf, 3)} MPa`],
          ["Kuvvet", "F = (pkalıp + psürtünme)·Akovan", `${say(c.F, 3)} MN`],
          [
            "Yatak boyu",
            "b = K·t·(1 + 0,3·(1 − r/R)), et ucunda 1 mm kısa",
            `K = ${f2(v.Kw * q.kb)} ; ${f2(bmin)}-${f2(bmax)} mm`,
          ],
          ...(st
            ? [
                [
                  "Dilin dayanımı",
                  "σ = M·(h/2)/I, yük kalıp ile destek arasında paylaşılır",
                  `ağız ${f2(tongue.w)} mm, alan ${say(tongue.A)} mm² ; ${say(st.s, 3)} MPa`,
                ],
              ]
            : []),
        ],
      };
    },
  },
};
