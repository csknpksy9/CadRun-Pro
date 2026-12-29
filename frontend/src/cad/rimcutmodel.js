// The parts of a trimming die for flat rims and where they stand, from the answer of rimcut.js. Shown shut: the part hangs in the lower punch with its rim
// on it, the ring has just cut the edge off. The middle of the rim is at 0; Z is up.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { SHARP, sink, sinkRound, upwards } from "./diemodel";
import { boxOfPts, entities, points } from "./dieshape";
import { rubberSpring, shoulderScrew } from "./diecompmodel";
import { WHOLE, frame, holding } from "./dieframe";
import { drawn } from "./forgemodel";
import { BROW, FOOT, SHOULDER } from "./rimcut";
import { BULGE } from "./diecomp";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const at = ([x, y], d, more) => ({ x: neat(x), y: neat(y), d, ...more });

export function rimCut(o) {
  const q = set("Flanş kesme kalıbı");
  const { part: p, S, X, Y, four, ds, pad, kick, riser, sl, ts, a1, hp, h, hl, th, tb, t1, z, way } = o;
  const [mx, my] = o.mid;
  const [sd, st, sh] = pad.screw;
  const steel = `${o.tool[0].split(" ")[0]}, ${o.tool[1]}`;
  const P = box4(-X, -Y, X, Y);
  const { into, drive, tap } = holding(ds);
  const ends = [
    { x: -(X - 15), y: neat(0.3 * (Y - 15)) },
    { x: X - 15, y: neat(-0.3 * (Y - 15)) },
  ];
  const pinned = ends.map((c) => ({ ...c, d: ds, fit: "H7" }));
  const clear = four.map((c) => ({ ...c, d: ds + 1 }));
  const fine = { loc: "±0,01", pos: "0,02" };
  const wide = (loop, tol) => {
    const B = boxOfPts(points(loop, 5));
    return [
      { v: "front", k: "h", a: [B[0], B[3]], b: [B[2], B[3]], side: 1, tol },
      { v: "front", k: "v", a: [B[2], B[1]], b: [B[2], B[3]], side: 1, tol },
      // where the opening lies in the plate
      { v: "front", k: "h", a: [-X, B[3]], b: [B[0], B[3]], side: 1, tol: "±0,02" },
      { v: "front", k: "v", a: [B[2], -Y], b: [B[2], B[1]], side: 1, tol: "±0,02" },
    ];
  };
  // holes that do not go through are not dimensioned by platePart: from the left and the lower edge
  const from = (L, tol) => {
    const once = (k) => [...new Set(L.map((c) => neat(c[k])))].map((q) => L.find((c) => neat(c[k]) === q));
    return [
      ...once("x").map((c) => ({ v: "front", k: "h", a: [-X, -Y], b: [c.x, c.y], side: -1, tol })),
      ...once("y").map((c) => ({ v: "front", k: "v", a: [-X, -Y], b: [c.x, c.y], side: -1, tol })),
    ];
  };
  const shape = "Profil 3B modelden tel erozyonla kesilir";
  const hard = `Sertleştirme: ${o.tool[1]}, sonra taşlama`;

  // ---------- lower punch: the shape of the bowl in its top ----------
  const low = neat(-S - hp);
  const far = 3 * (o.size[0] + o.size[1]);
  const piece = (loop, from, hh) =>
    loop.length === 1 && loop[0].t === "circle"
      ? { t: "cyl", c: [neat(loop[0].c[0] + mx), neat(loop[0].c[1] + my)], r: loop[0].r, z: from, h: hh }
      : { t: "prism", round: 1, P: points(loop, 5).map((c) => [neat(c[0] + mx), neat(c[1] + my)]), z: from, h: hh };
  const round = (loop, from, hh) => ({
    t: "prism",
    P: box4(mx - far, my - far, mx + far, my + far),
    z: from,
    h: hh,
    inner: piece(loop, neat(from - 1), neat(hh + 2)),
  });
  const spot = place([neat(-mx), neat(-my), neat(z.punch + S)]);
  const half = [o.size[0] / 2 + 10, o.size[1] / 2 + 10];
  const B = boxOfPts(points(o.blade, 5)).map((c, i) => neat(c + [mx, my][i % 2]));
  const F = boxOfPts(points(o.foot, 5)).map((c, i) => neat(c + [mx, my][i % 2]));
  const W = o.wells.map((w) => boxOfPts(w).map((c, i) => neat(c + [mx, my][i % 2]))); // wells of the bowls
  const wc = W.map((w) => [neat((w[0] + w[2]) / 2), neat((w[1] + w[3]) / 2)]);
  const deep = neat(p.depth - S + 0.5);
  q.add(
    {
      key: "punch",
      name: "Alt çakı",
      mat: STEEL,
      text: steel,
      build: (m) =>
        m.add("body", "mold", "Çakı, üstünde gövdenin yuvası", {
          target: drawn(m, p),
          size: [mx - half[0], mx + half[0], my - half[1], my + half[1], low, 1].map(neat),
          level: -S,
          keep: "low",
          cast: {
            n: 1,
            pitch: 0,
            metal: [round(o.foot, neat(low - 1), FOOT + 1), round(o.blade, neat(low + FOOT), neat(hp - FOOT + 1 + S))],
          },
          hide: 1,
        }),
      spec: {
        views: [
          { ...TOP, id: "front", at: undefined, hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [wc[0][0], 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [low, my + (F[3] - F[1]) * 0.3], dir: [-1, 0], letter: "A" }],
        tols: [{ v: "side", p: [neat(low + hp * 0.5), B[3]], dir: [0, 1], rows: [{ c: "⊥", v: "0,01", d: ["A"] }] }],
        rough: [{ v: "side", p: [neat(low + hp * 0.7), B[1]], dir: [0, -1], a: "Ra 0,4" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [B[0], B[1]], b: [B[2], B[1]], side: -1, tol: { t: "dev", up: 0, lo: -0.01 } },
          { v: "front", k: "v", a: [B[2], B[1]], b: [B[2], B[3]], side: 1, tol: { t: "dev", up: 0, lo: -0.01 } },
          { v: "side", k: "h", a: [low, F[1]], b: [-S, F[1]], side: -1, tol: "+0,05/0" },
          { v: "side", k: "h", a: [low, F[3]], b: [neat(low + FOOT), F[3]], side: 1 },
          { v: "side", k: "h", a: [neat(-S - deep), wc[0][1]], b: [-S, B[3]], side: 1, tol: "+0,2/0" },
          ...wc.flatMap(([x, y]) => [
            { v: "front", k: "h", a: [B[0], B[3]], b: [x, y], side: 1, tol: "±0,02" },
            { v: "front", k: "v", a: [B[0], B[1]], b: [x, y], side: -1, tol: "±0,02" },
          ]),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Profil parçadan çepeçevre ${f3(o.es / 2 + o.Sp)} mm küçük, 3B modelden tel erozyonla kesilir; kesme kenarı keskin`,
          "Üstteki yuva parçanın dış biçimindedir; yan duvarlarında 0,1 mm boşluk bırakılır, taban değmesin diye 0,5 mm derinleştirilir",
          `Altta ayak: çevreden 4 mm geniş, ${FOOT} mm yüksek`,
          hard,
        ],
      },
    },
    spot,
  );

  // ---------- the part and what is cut off ----------
  q.add(
    {
      key: "part",
      name: p.name || "Çekilmiş parça",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Ürün",
      build: (m) => drawn(m, p),
    },
    spot,
  );
  q.add(
    {
      key: "scrap",
      name: "Kesilen pay",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Hurda",
      build: (m) =>
        m.add("body", "extrude", "Kesilen pay", {
          sketch: m.sketch("sk", "Pay taslağı", { std: "XY", d: 0 }, [
            ...entities(o.blank, "o"),
            ...entities(o.outline, "i"),
          ]),
          op: "new",
          h: S,
        }),
    },
    place([0, 0, neat(z.ring - S)]),
  );

  // ---------- lower half ----------
  q.add(
    platePart({
      key: "holder",
      name: "Çakı tutucu plaka",
      mat: "C45 çelik",
      text: "C45",
      t: a1,
      P,
      ...fine,
      cutX: 0,
      dims: wide(o.blade, "H7"),
      holes: [
        ...four.map((c) => ({ ...c, d: tap, text: `M${ds}` })),
        ...pinned,
        ...pad.spots.map((c) => at(c, sd + 1)),
      ],
      notes: [
        `Altta çakı ayağı için çevreden 4,3 mm geniş, ${FOOT} mm derin yuva; ayak plakayla birlikte taşlanır`,
        shape,
      ],
      extra: (m, b) => {
        sink(m, b, "seat", "Çakı deliği", [o.blade], 0, a1);
        sink(m, b, "foot", "Ayak yuvası", [o.bed], 0, FOOT);
      },
    }),
    place([0, 0, t1]),
  );
  if (riser)
    q.add(
      cylPart("riser", `Yay altlığı Ø${pad.D}×${f3(riser)}`, pad.D, riser, { di: sd + 1, mat: STEEL, text: "C45" }),
      ...pad.spots.map(([x, y]) => upwards([x, y, t1 + a1])),
    );
  q.add(rubberSpring("rubber", pad), ...pad.spots.map(([x, y]) => upwards([x, y, neat(t1 + a1 + riser)])));
  q.add(
    shoulderScrew("shoulder", pad.screw, sl[0]),
    ...pad.spots.map(([x, y]) => upwards([x, y, neat(z.strip - sl[0])])),
  );
  q.add(
    platePart({
      key: "strip",
      name: "Sıyırıcı plaka",
      mat: "C45 çelik",
      text: "C45",
      t: ts,
      P,
      cutX: 0,
      dims: wide(o.open, "+0,05/0"),
      holes: pad.spots.map((c) => at(c, neat(0.85 * st), { text: `M${st}` })),
      notes: ["Açıkken üst yüzü çakının 0,5 mm üstündedir; pay halkasını çakıdan kaldırır", shape],
      extra: (m, b) => sink(m, b, "open", "Çakının geçişi", [o.open], 0, ts),
    }),
    place([0, 0, z.strip]),
  );

  // ---------- upper half ----------
  q.add(
    SHARP(
      platePart({
        key: "ring",
        name: "Dişi halka",
        mat: STEEL,
        text: steel,
        t: h,
        tolT: "+0,05/0",
        P,
        ...fine,
        cutX: 0,
        dims: [
          ...wide(o.die, { t: "dev", up: 0.01, lo: 0 }),
          { v: "side", k: "h", a: [0, Y], b: [hl, Y], side: 1 },
          ...from(four),
          ...from(ends, "±0,01").slice(2),
        ],
        notes: [
          `Profil parçadan çepeçevre ${f3(o.es / 2)} mm küçük, 3B modelden tel erozyonla kesilir`,
          `Arkada itici yakası için profilden ${f3(BROW + 0.3)} mm geniş, ${f3(o.pocket)} mm derin yuva`,
          `Arkada ${four.length}×M${ds}, derinlik ${f3(into - 2)}; 2 pim deliği Ø${ds} H7, derinlik ${f3(drive)}`,
          hard,
        ],
        extra: (m, b) => {
          sink(m, b, "die", "Kesme ağzı", [o.die], 0, h);
          sink(m, b, "shelf", "İtici yakasının yuvası", [o.shelf], hl, o.pocket);
          sinkRound(
            m,
            b,
            "taps",
            "Bağlama dişleri",
            four.map((c) => ({ ...c, d: tap })),
            neat(h - into),
            into,
          );
          sinkRound(
            m,
            b,
            "pins",
            "Pim delikleri",
            ends.map((c) => ({ ...c, d: ds })),
            h - drive,
            drive,
          );
        },
      }),
    ),
    place([0, 0, z.ring]),
  );
  const Le = neat(z.house - 0.2 - z.punch - S);
  const E = boxOfPts(points(o.nose, 5));
  const C = boxOfPts(points(o.brow, 5));
  q.add(
    {
      key: "ejector",
      name: "İtici",
      mat: "C45 çelik",
      text: "C45, 45 HRC",
      build: (m) => {
        const b = m.add("body", "extrude", "İtici", {
          sketch: m.sketch("sk", "İtici taslağı", { std: "XY", d: 0 }, entities(o.nose, "e")),
          op: "new",
          h: Le,
        });
        m.add("brow", "extrude", "İtici yakası", {
          sketch: m.sketch("bsk", "Yaka taslağı", { std: "XY", d: neat(Le - SHOULDER) }, entities(o.brow, "b")),
          op: "add",
          h: SHOULDER,
          target: b,
        });
      },
      spec: {
        views: [
          { ...TOP, id: "front", at: undefined, hidden: true },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", hidden: false },
        ],
        datums: [{ v: "side", p: [0, E[1] + (E[3] - E[1]) * 0.7], dir: [-1, 0], letter: "A" }],
        tols: [],
        rough: [{ v: "side", p: [0, E[1] + (E[3] - E[1]) * 0.3], dir: [-1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [E[0], E[1]], b: [E[2], E[1]], side: -1, tol: "h8" },
          { v: "front", k: "v", a: [E[2], E[1]], b: [E[2], E[3]], side: 1, tol: "h8" },
          { v: "side", k: "h", a: [0, C[1]], b: [Le, C[1]], side: -1, tol: "±0,05" },
          { v: "side", k: "h", a: [neat(Le - SHOULDER), C[3]], b: [Le, C[3]], side: 1 },
        ],
        notes: [...GENERAL, `Yaka çevreden ${BROW} mm geniş; halkanın içinde ${f3(way)} mm oynar`, shape],
      },
    },
    place([0, 0, neat(z.punch + S)]),
  );
  q.add(rubberSpring("rubberu", kick), ...kick.kicks.map(([x, y]) => upwards([x, y, neat(z.house - 0.2)])));
  q.add(
    platePart({
      key: "house",
      name: "Yay yuvası plakası",
      mat: "C45 çelik",
      text: "C45",
      t: th,
      tolT: "±0,05",
      P,
      cutX: neat(kick.kicks[0][0]),
      holes: [...clear, ...pinned, ...kick.kicks.map((c) => at(c, Math.ceil(kick.D * BULGE + 1)))],
      notes: ["Büyük delikler lastik yayların yuvasıdır"],
    }),
    place([0, 0, z.house]),
  );
  q.add(
    platePart({
      key: "backing",
      name: "Baskı plakası",
      mat: STEEL,
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P,
      holes: [...clear, ...pinned],
      notes: ["İki yüzü paralel taşlanacak"],
    }),
    place([0, 0, z.back]),
  );

  const { Xs, Ys, dims } = frame(q, {
    ds,
    CAP: o.CAP,
    shank: o.shank,
    post: o.post,
    t1,
    t2: o.t2,
    tb: th + tb,
    X,
    Y,
    z: { ...z, back: z.house },
    lower: four,
    lowPins: ends,
    upper: four,
    upPins: ends,
    xm: neat(o.cop[0]),
    ym: neat(o.cop[1]),
    shankNote: "Bağlama sapı basınç merkezinde",
    guide: Math.min(o.stroke + 1.2 * o.post[1], z.end - t1 - 10),
    base: {
      holes: pad.spots.map((c) => at(c, sd + 1, { text: `Ø${sd + 1}, alttan havşa Ø${sh + 1} derinlik ${f3(sl[1])}` })),
      extra: (m, b) =>
        sinkRound(
          m,
          b,
          "seats",
          "Dayamalı cıvata yuvaları",
          pad.spots.map((c) => at(c, sh + 1)),
          0,
          sl[1],
        ),
    },
    lid: {},
  });

  const whole = [...WHOLE, "shoulder"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda gösterildi; açıkken sıyırıcı çakının 0,5 mm üstünde durur",
      `Kesme boşluğu bir yanda ${f3(o.Sp)} mm; bir yanda ${f3(o.w)} mm pay kesilir`,
      `Pres kursu en az ${f3(Math.ceil(o.stroke))} mm; parça yukarı çekilerek alınır`,
      "Halka biçimindeki pay sıyırıcının üstünden elle ya da kancayla alınır",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Kesme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Tabla", `${f3(2 * Xs)} × ${f3(2 * Ys)} mm`],
    ],
  });
  return q;
}
