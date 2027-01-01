// What a mould needs beside its shape: taper locks between the halves, guides of the ejector plates and their stop, the bars that keep
// the halves together on the way to the machine, threads for lifting, feet, and notches to part the plates. Places are found by looking
// for room between everything else that stands in the plates; what finds none is left out.
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");

export const LOCK = { m: 6, draft: 5 }; // its screw and its cone
const HOLD = { 16: [10, 16], 20: [12, 20] }; // steel under the head of that screw, its length: it must not reach the other cone
export const BAR = { t: 10, reach: 28 };
export const FOOT = { h: 50, m: 10, grip: 20, in: 15 };
const COLLAR = 8; // how much wider than its guide the stop is
// Source: DIN 580, C15E: what one eye bolt carries upright, and how long its thread is
const EYES = [
  [10, 230, 17],
  [12, 340, 20.5],
  [16, 700, 27],
  [20, 1200, 30],
  [24, 1800, 36],
  [30, 3200, 45],
];
const clear = (x, y, r, L, gap) => L.every((c) => Math.hypot(c[0] - x, c[1] - y) >= c[2] + r + gap);
const range = (from, to, step) =>
  Array.from({ length: Math.max(0, Math.floor((from - to) / step) + 1) }, (_, i) => +(from - i * step).toFixed(2));

// upright: [x, y, r] of what stands in the plates of the halves, under: what stands in the ejector plates, channels: x of the water
// lines, slides: [y, half width] on both long sides, ends: [x, half width] on the upper and lower edge, tall: height of the mould
export function kitOf(g) {
  const {
    W,
    L,
    E,
    T1,
    T2,
    Ts,
    H,
    e1,
    e2,
    rest,
    travel,
    Xi,
    Yi,
    upright,
    under,
    channels,
    slides,
    ends = [],
    tall,
    d,
  } = g;
  const X = W / 2;
  const Y = L / 2;
  const offSlides = (y, r) => slides.every(([c, h]) => Math.abs(y - c) >= h + r && Math.abs(y + c) >= h + r);
  const offEnds = (x, r) => ends.every(([c, h]) => Math.abs(x - c) >= h + r && Math.abs(x + c) >= h + r);
  const four = (x, y) => [-1, 1].flatMap((i) => (y ? [-1, 1] : [1]).map((j) => [i * x, j * y]));

  // ---------- threads in the upper edge, and feet under the lower one ----------
  const mass = W * L * tall * 7.85e-6;
  const edge = (x, r, deep, head, more = []) =>
    offEnds(x, Math.max(r, head)) &&
    [x, -x].every(
      (q) =>
        channels.every((c) => Math.abs(c - q) >= head + d) &&
        [...upright, ...more].every(
          (c) => Math.abs(c[1]) + c[2] + 2 < Y - deep || Math.abs(c[0] - q) >= c[2] + r + 2,
        ) &&
        (Y - deep - 2 >= Yi || Math.abs(q) - r - 2 >= Xi),
    ) &&
    (deep + 2 <= Y - Math.max(0, ...slides.map((c) => Math.abs(c[0]) + c[1])) || !slides.length);
  const size = EYES.find((e) => e[1] >= mass && e[0] + 12 <= Math.min(T1, T2));
  const ex =
    size &&
    range(X - size[0] - 4, 0, 1)
      .reverse()
      .find((x) => edge(x, size[0] / 2, size[2] + 3, size[0]));
  const eye = ex == null ? null : { m: size[0], load: size[1], deep: size[2] + 3, at: ex ? [-ex, ex] : [0] };
  const fd = Math.min(W < 346 ? 32 : 40, T1 - 4, T2 - 4);
  const fx = fd >= 24 ? range(X - fd / 2 - 4, fd, 1).find((x) => edge(x, FOOT.m / 2, FOOT.in + 3, fd / 2)) : null;
  const foot = fx ? { d: fd, at: [-fx, fx] } : null;
  // ---------- taper locks, far apart near the edges, outside the inserts ----------
  const taken = [
    ...(eye?.at || []).map((x) => [x, eye.m / 2, eye.deep]),
    ...(foot?.at || []).map((x) => [x, FOOT.m / 2, FOOT.in + 3]),
  ];
  const lockAt = (D) => {
    const e = D / 2 + 6;
    const C = [...range(Y - e, D, 2).map((y) => [X - e, y]), ...range(X - e, D, 2).map((x) => [x, Y - e])].filter(
      ([x, y]) =>
        (x - D / 2 - 3 >= Xi || y - D / 2 - 3 >= Yi) &&
        offSlides(y, D / 2 + 3) &&
        offEnds(x, D / 2 + 3) &&
        [x, -x].every((q) => channels.every((c) => Math.abs(c - q) >= D / 2 + d / 2 + 3)) &&
        four(x, y).every((c) => clear(c[0], c[1], D / 2, upright, 3)) &&
        taken.every(([q, r, deep]) => y + D / 2 + 2 < Y - deep || Math.abs(Math.abs(x) - Math.abs(q)) >= D / 2 + r + 3),
    );
    return C.sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0];
  };
  const lock = (W <= 346 ? [16] : [20, 16])
    .filter((D) => !Ts && Math.min(T1, T2) >= D + HOLD[D][0] + 7)
    .map((D) => ({ D, cone: D / 2, wall: HOLD[D][0], screw: HOLD[D][1], spot: lockAt(D) }))
    .filter((c) => c.spot)
    .map((c) => ({ ...c, at: four(...c.spot) }))[0];
  const held = lock ? lock.at.map((c) => [...c, lock.D / 2]) : [];

  // ---------- guides of the ejector plates ----------
  const dg = W < 246 ? 0 : W < 296 ? 12 : W < 396 ? 16 : 20;
  const slack = +(H - e1 - e2 - rest - travel).toFixed(2); // the plates may only go as far as was reckoned
  const wide = (slack >= 3 ? dg + COLLAR : dg + 6) / 2;
  const places = [];
  if (dg)
    for (const x of range(E / 2 - wide - 3, wide + 1, 2))
      for (const y of range(Y - wide - 6, 0, 2)) if (!y || y >= wide + 1) places.push([x, y]);
  places.sort((a, b) => !a[1] - !b[1] || Math.hypot(...b) - Math.hypot(...a)); // four of them, or two in the middle of the plate
  const spot = places.find(([x, y]) => four(x, y).every((c) => clear(c[0], c[1], wide, under, 2)));
  const guide = spot ? { d: dg, D: dg + 6, L: e1 + e2, in: 8, at: four(...spot), stop: slack >= 3 ? slack : 0 } : null;

  // ---------- bars across the parting plane: one on each long side, or both on the upper edge beside slides ----------
  const m = W < 296 ? 8 : W < 446 ? 10 : 12;
  const into = 1.5 * m;
  const near = [...upright, ...held].filter((c) => Math.abs(c[0]) + c[2] + 2 >= X - into);
  const sideways = (y, r) =>
    offSlides(y, r + 3) &&
    (X - into - 2 >= Xi || Math.abs(y) - r >= Yi + 2) &&
    near.every((c) => Math.abs(y - c[1]) >= c[2] + m / 2 + 2);
  const by = range(Y - m - 7, 0, 1)
    .reverse()
    .find((y) => sideways(y, m / 2 + 7) && sideways(-y, m / 2 + 7));

  const bx =
    by == null
      ? range(X - m - 7, m + 7, 1).find(
          (x) =>
            edge(x, m / 2, into + 2, m / 2 + 7, held) &&
            (eye?.at || []).every((c) => Math.abs(c - x) >= m + eye.m + 10),
        )
      : null;
  const bar =
    by == null && bx == null
      ? null
      : {
          m,
          into,
          w: m + 14,
          up: Math.min(T1 / 2, BAR.reach),
          low: Math.min(T2 / 2, BAR.reach),
          // where each one lies and which way it looks
          at:
            by == null
              ? [
                  { o: [bx, Y], n: [0, 1] },
                  { o: [-bx, Y], n: [0, 1] },
                ]
              : [
                  { o: [X, by], n: [1, 0] },
                  { o: [-X, -by], n: [-1, 0] },
                ],
        };
  return { mass, lock, guide, bar, eye, foot, pry: Ts ? 0 : g.db >= 32 ? 10 : 8 };
}

export const kitRows = (k) => [
  ["Kalıbın kütlesi", k.mass, "kg, yaklaşık (plakalar dolu sayıldı)"],
  ...(k.eye
    ? [["Taşıma dişi", `M${k.eye.m}`, `her yarımda ${k.eye.at.length}; halkası dik çekişte ${k.eye.load} kg taşır`]]
    : [["Taşıma dişi", "yer yok", "kenarda su kanallarından yer kalmadı; plakalarda ayrıca yer ayırın"]]),
  ...(k.lock ? [["Konik kilit", `${k.lock.at.length} × Ø${k.lock.D}`, `mm, ${LOCK.draft}° koni`]] : []),
  ...(k.guide
    ? [
        [
          "İtici plaka kılavuzu",
          `${k.guide.at.length} × Ø${k.guide.d}`,
          k.guide.stop ? `mm, ${f2(k.guide.stop)} mm durdurma bileziğiyle` : "mm",
        ],
      ]
    : []),
];
