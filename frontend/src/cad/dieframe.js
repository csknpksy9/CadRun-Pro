// What the dies with a pillar set have in common: shoes, shank, backing plate, pillars, stop blocks, and the screws and pins that hold
// the blocks of the die. A die puts its own blocks between them (diehemmodel.js, diecurlmodel.js, diedrawmodel.js).
import { place } from "./machasm";
import { circle } from "./machmodel";
import { box4, cylPart, platePart } from "./machparts";
import { PINS } from "./diecalc";
import { BOLTS, spread } from "./diebendmodel";
import { capScrew, downwards, pin, sinkRound, upwards } from "./diemodel";
import { roundUp } from "./machfields";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const pins = (r) => PINS.filter((x) => x <= r).at(-1);
const xy = (L) => L.map((p) => [p.x, p.y]);
export const fitting = (from, most) => BOLTS.filter((x) => x <= from + most).at(-1);
export const WHOLE = ["boltl", "boltu", "boltr", "pinl", "pinu", "shank", "post1", "post2", "rest"]; // never cut in a section

// The holes in a block that its screws and pins go into, from z = at upwards
export function holding(ds) {
  const into = 2.2 * ds;
  const drive = 2 * ds;
  const tap = neat(0.85 * ds);
  return {
    into,
    drive,
    tap,
    tapped: (L, at) =>
      L.map((p) => ({
        ...p,
        d: tap,
        text: `M${ds}, derinlik ${f3(into - 2)}`,
        z: neat(at),
        h: into,
        label: "Bağlama dişi",
      })),
    dowel: (L, at) => L.map((p) => ({ ...p, d: ds, fit: "H7", z: neat(at), h: drive, label: "Pim deliği" })),
  };
}
// Level holes into a block, from its side at x = at: C = [{ y, z, d }]
export const across = (m, b, key, name, at, C, h) =>
  m.add(key, "extrude", name, {
    sketch: m.sketch(
      `${key}sk`,
      `${name} taslağı`,
      { std: "YZ", d: neat(at) },
      C.map((c, i) => circle(`c${i}`, [c.y, c.z], c.d / 2)),
    ),
    op: "cut",
    h: neat(h),
    flip: 1,
    target: b,
  });
// Screws and pins of a punch along its middle x; away: how far it stands from the shank, whose thread the screws keep clear of
export function seats(x, away, Y, ds, apart) {
  const first = 12 + 2.6 * ds;
  const ok = spread(Y, first).filter((v) => Math.hypot(away, v) >= apart);
  const use = ok.length > 1 ? ok : [-1, 1].map((i) => i * Math.max(apart, Y - first));
  return {
    scr: use.map((v) => ({ x, y: neat(v) })),
    dow: [
      { x, y: -Y + 12 },
      { x, y: Y - 12 },
    ],
  };
}

// X, Y: half the room that the blocks take; z: heights of the backing plate, the upper shoe and its top; lower, upper: screws; lowPins, upPins: pins;
// bx: the backing plate along x, by: half its length (tb = 0: no backing plate); xm, ym: where the shank stands; base: what else the lower
// shoe has { holes, wells: [{ x, y, d }] sunk by `rec` from above, extra(m, body), notes }; rod: diameter of a knock-out rod through the shank;
// shank null: a press that has none (its upper shoe is clamped); lid: what else the upper shoe has { holes, extra(m, body), dims, notes }, and then the die brings its own backing plate; guide: the least length of the pillar bushes, which then stand out below the upper shoe
export function frame(
  q,
  {
    ds,
    CAP,
    shank,
    post,
    t1,
    t2,
    tb,
    X,
    Y,
    z,
    lower,
    lowPins,
    upper,
    upPins,
    bx,
    by,
    xm,
    ym = 0,
    shankNote,
    base = {},
    rec = 0,
    rod = 0,
    guide = 0,
    lid,
  },
) {
  const [capD, capH] = CAP;
  const { into, drive } = holding(ds);
  const head = capH + 1;
  const [sd, , sth, sl1, , sl4] = shank || [0, 0, "M0", 0, 0, 0];
  const sM = +sth.slice(1).split("×")[0];
  // ---------- shoes ----------
  const [d1, d2] = post;
  const D = (d) => roundUp(1.38 * d, 1);
  const Dm = D(d2);
  const yp = Y + Dm / 2 + 6;
  const rd = 30;
  const rs = 6;
  const xp = Math.max((Dm + rd) / 4 + 3, X - Dm / 2);
  const posts = [
    { x: -xp, y: -yp, d: d1 },
    { x: xp, y: yp, d: d2 },
  ];
  const Xs = roundUp(X + 10, 5);
  const Ys = roundUp(yp + Dm / 2 + 10, 5);
  const shoe = box4(-Xs, -Ys, Xs, Ys, 8);
  const bush = (d) => ({ D: D(d), L: roundUp(Math.max(1.6 * d, guide), 5) });
  const rest = [
    { x: -xp, y: yp },
    { x: xp, y: -yp },
  ];
  const capText = `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${head}`;
  const clear = (L) => L.map((p) => ({ ...p, d: ds + 1, text: capText }));
  const fitted = (L) => L.map((p) => ({ ...p, d: ds, fit: "H7" }));
  q.add(
    platePart({
      key: "bottom",
      name: "Kalıp altlığı",
      t: t1,
      P: shoe,
      cutX: lower[0].x,
      holes: [
        ...clear(lower),
        ...fitted(lowPins),
        ...posts.map((p) => ({ ...p, fit: "R7" })),
        ...rest.map((p) => ({ ...p, d: rs + 1 })),
        ...(base.holes || []),
      ],
      notes: [
        "Cıvata havşaları alt yüzde",
        ...(lowPins.length ? ["Pim delikleri üstteki parçalarla birlikte delinip raybalanacak"] : []),
        ...(base.notes || []),
      ],
      extra: (m, b) => {
        sinkRound(m, b, "wells", "Merkezleme yuvası", base.wells || [], t1 - rec, rec);
        base.extra?.(m, b);
        sinkRound(
          m,
          b,
          "caps",
          "Cıvata havşaları",
          lower.map((p) => ({ ...p, d: capD + 2 })),
          0,
          head,
        );
        sinkRound(
          m,
          b,
          "capr",
          "Takoz cıvatası havşaları",
          rest.map((p) => ({ ...p, d: 12 })),
          0,
          7,
        );
      },
    }),
    place([0, 0, 0]),
  );
  // ---------- upper half ----------
  const bore = shank ? [{ x: xm, y: ym, d: neat(sM * 0.94), text: sth }] : [];
  if (tb && !lid)
    q.add(
      platePart({
        key: "backing",
        name: "Baskı plakası",
        mat: STEEL,
        text: "1.2842, 56 HRC",
        t: tb,
        tolT: "±0,02",
        P: box4(bx[0], -by, bx[1], by),
        holes: [...upper.map((p) => ({ ...p, d: ds + 1 })), ...fitted(upPins)],
        notes: ["İki yüzü paralel taşlanacak"],
      }),
      place([0, 0, z.back]),
    );
  q.add(
    platePart({
      key: "top",
      name: "Kalıp üstlüğü",
      t: t2,
      P: shoe,
      cutX: xm,
      holes: [
        ...clear(upper),
        ...fitted(upPins),
        ...bore,
        ...(lid?.holes || []),
        ...posts.map((p) => ({ x: p.x, y: p.y, d: D(p.d), fit: "H7" })),
      ],
      notes: [
        ...(shankNote ? [shankNote] : []),
        ...(lid?.notes || []),
        "Pim delikleri zımba ile birlikte delinip raybalanacak",
      ],
      extra: (m, b) => {
        sinkRound(
          m,
          b,
          "caps",
          "Cıvata havşaları",
          upper.map((p) => ({ ...p, d: capD + 2 })),
          t2 - head,
          head,
        );
        lid?.extra?.(m, b);
      },
    }),
    place([0, 0, z.top]),
  );
  const round = (d) => [circle("c", [0, 0], d / 2), ...(rod ? [circle("i", [0, 0], rod / 2 + 0.25)] : [])];
  if (shank)
    q.add(
      {
        key: "shank",
        name: `Bağlama sapı Ø${sd}${rod ? ", delikli" : ""}`,
        mat: STEEL,
        text: "C45",
        std: `ISO 10242 ${sd}`,
        build: (m) => {
          const b = m.add("body", "extrude", "Bağlama sapı", {
            sketch: m.sketch("sk", "Sap taslağı", { std: "YZ", d: 0 }, round(sd)),
            op: "new",
            h: sl1,
          });
          m.add("thread", "extrude", "Sap dişi", {
            sketch: m.sketch("tsk", "Sap dişi taslağı", { std: "YZ", d: 0 }, round(sM * 0.94)),
            op: "add",
            h: Math.min(sl4 - sl1, t2),
            flip: 1,
            target: b,
          });
        },
      },
      upwards([xm, ym, z.end]),
    );
  // stop blocks that keep the height when the die is shut
  const Hr = neat(Math.floor((z.top - t1) * 20 + 0.01) / 20);
  q.add(
    cylPart("rest", `Kapanma takozu Ø${rd}×${f3(Hr)}`, rd, Hr, { di: rs * 0.85, mat: STEEL, text: "C45, 45 HRC" }),
    ...xy(rest).map(([a, b]) => upwards([a, b, t1])),
  );
  q.add(capScrew("boltr", rs, fitting(t1 - 7, 14), [10, 6]), ...xy(rest).map(([a, b]) => upwards([a, b, 7])));
  // ---------- pillars, screws, pins ----------
  const tall = Math.floor((z.end - 6) / 5) * 5;
  const foot = Math.max(2, Math.min(5, z.end - tall - 2));
  posts.forEach((p, i) => {
    const u = bush(p.d);
    q.add(
      cylPart(`post${i + 1}`, `Kılavuz sütun Ø${p.d}×${tall}`, p.d, tall, {
        mat: STEEL,
        text: "C15E, 60 HRC",
        std: "ISO 9182-2",
      }),
      upwards([p.x, p.y, foot]),
    );
    q.add(
      cylPart(`bush${i + 1}`, `Kılavuz burç Ø${p.d}/${u.D}×${u.L}`, u.D, u.L, {
        di: p.d,
        mat: STEEL,
        text: "Çelik, bronz kaplı",
        std: "ISO 9448",
      }),
      upwards([p.x, p.y, z.end - u.L]),
    );
  });
  const screw = (key, l, ...M) => {
    const same = q.parts.find((p) => p.name === `Cıvata M${ds}×${l}`);
    q.add(same || capScrew(key, ds, l, CAP), ...M);
  };
  const dowels = (key, l, ...M) => {
    const same = q.parts.find((p) => p.name === `Pim Ø${ds}×${l}`);
    q.add(same || pin(key, ds, l), ...M);
  };
  screw("boltl", fitting(t1 - head - rec, into - 2), ...xy(lower).map(([a, b]) => upwards([a, b, head])));
  screw("boltu", fitting(t2 - head + tb, into - 2), ...xy(upper).map(([a, b]) => downwards([a, b, z.end - head])));
  const p1 = pins(t1 + drive - 2);
  const p2 = pins(t2 + tb + drive - 2);
  if (lowPins.length) dowels("pinl", p1, ...xy(lowPins).map(([a, b]) => upwards([a, b, t1 + drive - 1 - p1])));
  dowels("pinu", p2, ...xy(upPins).map(([a, b]) => downwards([a, b, z.back - drive + 1 + p2])));
  return {
    Xs,
    Ys,
    dims: [
      { v: "front", k: "h", a: [-Xs, 0], b: [Xs, 0], side: -1 },
      { v: "front", k: "v", a: [-Xs, 0], b: [-Xs, z.end], side: -1 },
      { v: "left", k: "h", a: [-Ys, 0], b: [Ys, 0], side: -1 },
      ...(shank ? [{ v: "front", k: "h", a: [0, z.end], b: [xm, z.end + sl1], side: 1 }] : []),
    ],
  };
}
