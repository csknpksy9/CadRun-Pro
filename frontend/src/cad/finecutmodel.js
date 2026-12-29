// The parts of a fine blanking die and where they stand, from the answer of finecut.js. The die is shown shut: punch and die ring stand edge
// to edge, the part lies in the ring, the slugs in the punch. The middle of the part is at 0; Z is up.
import { asmSpec, place, set } from "./machasm";
import { line } from "./machmodel";
import { ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { EDGE } from "./diecalc";
import { SHARP, capScrew, downwards, gripsOf, placed, sink, sinkRound, sized, turned, upwards } from "./diemodel";
import { block, byKey, located, shoulderScrew } from "./diecompmodel";
import { WHOLE, fitting, frame, holding } from "./dieframe";
import { boxOfPts, entities, moved, points } from "./dieshape";
import { roundUp } from "./machfields";

const STEEL = "Çelik";
const XY = (d) => ({ std: "XY", d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const HEADS = { 5: [8.5, 5], 6: [10, 6], 8: [13, 8] };
const HEAD = 5; // of a piercing punch
const LIP = 2.5; // shoulder of the counter punch
const LIPH = 5;
const SLIDE = 0.01; // play of the counter punch in the ring and around the punches
const TILT = 44; // 45° would leave no tip at all

export function fineCut(o) {
  const q = set("Hassas kesme kalıbı");
  const {
    S,
    B,
    step,
    X,
    Y,
    four,
    ds,
    base,
    kick,
    hang,
    screw,
    sl,
    way,
    h,
    hl,
    tg,
    a1,
    a,
    tb,
    t1,
    t2,
    Hp,
    z,
    Sp,
    es,
    vee,
  } = o;
  const Pn = points(o.outer, 6);
  const b0 = boxOfPts(Pn);
  const round = o.punches.filter((p) => p.d);
  const shaped = o.punches.filter((p) => !p.d);
  const S0 = shaped.map((p) => p.loop);
  const off = { punch: -(es / 2 + Sp), die: -es / 2, pierce: es / 2, hole: es / 2 + Sp };
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const P = box4(-X, -Y, X, Y);
  const corner = [-X, -Y];
  const { tap } = holding(ds);
  const [sd, st, sh] = screw;
  const ends = [
    { x: -(X - EDGE), y: neat(0.2 * (Y - EDGE)) },
    { x: X - EDGE, y: neat(-0.2 * (Y - EDGE)) },
  ];
  const holesOf = (L, d, extra = {}) => L.map((p) => ({ ...p, d, ...extra }));
  const pts = (L) => L.map(([x, y]) => ({ x, y }));
  const pinned = holesOf(ends, ds, { fit: "H7" });
  const at = (L, d) => L.map((p) => ({ x: p.c[0], y: p.c[1], d: typeof d === "function" ? neat(d(p)) : d }));
  const fine = { loc: "±0,01", pos: "0,01" };
  const dieTol = { t: "dev", up: 0.005, lo: 0 };
  const punchTol = { t: "dev", up: 0, lo: -0.005 };
  const cutX = round[0]?.c[0] ?? (b0[0] + b0[2]) / 2;
  const bore = (p) => p.d + 2 * Sp;
  const profile = "Profil 2B çizimden aktarılıp tel erozyonla kesilir, Ra 0,4";
  const hardened = `Sertleştirme: ${hard}, sonra taşlama`;
  // the V ring: a ridge with flanks of 45° around the cut. up: +1 or -1 from the face at height d
  const ridge = (m, b, key, d, up, op) =>
    m.add(key, "extrude", op === "add" ? "Ringzacke" : "Ringzacke izi", {
      sketch: m.sketch(`${key}sk`, "Ringzacke taslağı", XY(neat(d)), [...entities(o.outer, "o")]),
      op,
      h: vee.h,
      band: [neat(vee.A - vee.h), neat(vee.A + vee.h)],
      taper: TILT,
      ...(up > 0 === (op === "add") ? {} : { flip: 1 }),
      target: b,
    });
  const veeNote = `Ringzacke: kesme çizgisinden ${f3(vee.A)} mm dışarıda, ${f3(vee.h)} mm yüksek, 90°, uç R0,1`;

  // ---------- grips: screws from below that hold the punch ----------
  const reach = (p) => Math.max(...points(p.loop, 12).map((k) => Math.hypot(k[0] - p.c[0], k[1] - p.c[1])));
  let tie = 0;
  let grips = [];
  for (const d of [8, 6, 5])
    if (!grips.length) {
      tie = d;
      grips = gripsOf(
        Pn,
        d,
        o.punches.map((p) => ({ c: p.c, r: reach(p) + Math.max(HEADS[d][0] / 2 + 2.5, d) })),
        { c: [0, 0], r: 0 },
      ).map(([x, y]) => ({ x, y }));
    }
  const TIE = HEADS[tie];
  const tieCap = TIE[1] + 1;
  const deep = 2 * tie;

  // ---------- lower half ----------
  q.add(
    platePart({
      key: "holder",
      name: "Zımba tutucu plaka",
      mat: "C45 çelik",
      text: "C45",
      t: a1,
      P,
      ...fine,
      cutX,
      dims: placed(Pn, corner, off.punch, "H6", "±0,01"),
      holes: [
        ...holesOf(four, tap, { text: `M${ds}` }),
        ...pinned,
        ...holesOf(pts(base.spots), base.d + 0.5),
        ...holesOf(pts(hang), sd + 0.5),
      ],
      notes: ["Zımba yuvaya sıkı geçer, alt yüzleri birlikte taşlanır"],
      extra: (m, b) => sink(m, b, "seat", "Zımba yuvası", [o.outer], 0, a1, off.punch),
    }),
    place([0, 0, t1]),
  );
  const own = [b0[0] - off.punch, b0[1] - off.punch];
  q.add(
    block({
      key: "punch",
      name: "Kesme zımbası (çevre erkeği, delik dişisi)",
      text: steel,
      T: Hp,
      P: Pn,
      cut: cutX,
      build: (m) => {
        const b = m.add("body", "extrude", "Kesme zımbası", {
          sketch: m.sketch("sk", "Zımba taslağı", XY(0), entities(o.outer, "o")),
          op: "new",
          h: Hp,
          off: neat(off.punch),
        });
        sinkRound(m, b, "holes", "Delik ağızları", at(round, bore), 0, Hp);
        sink(m, b, "forms", "Özel delik ağızları", S0, 0, Hp, off.hole);
        sinkRound(m, b, "taps", "Bağlama dişleri", holesOf(grips, tie * 0.85), 0, deep);
      },
      dims: [
        ...sized(Pn)(off.punch, punchTol),
        ...located(round, own, bore, "H5"),
        ...S0.flatMap((p) => placed(points(p, 6), own, off.hole, dieTol, "±0,005")),
        ...located(
          grips.map((p) => ({ c: [p.x, p.y] })),
          own,
          () => 1,
          "",
        )
          .filter((d) => d.k !== "dia")
          .map((d) => ({ ...d, tol: "±0,1" })),
        ...grips.slice(0, 1).map((c) => ({
          v: "front",
          k: "dia",
          c: [c.x, c.y],
          r: tie * 0.425,
          ang: 200,
          pre: "2×",
          text: `M${tie}`,
          tol: "[]",
        })),
      ],
      notes: [
        `Çevre parçadan çepeçevre ${f3(-off.punch)} mm küçük; kesme kenarı keskin`,
        "Pullar geri itildiği için deliklerde boşaltma yoktur",
        profile,
        hardened,
        grips.length
          ? `Alt yüzde bağlama dişleri M${tie}, derinlik ${deep}`
          : "Alt uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
      ],
    }),
    place([0, 0, t1]),
  );
  q.add(
    cylPart("base", `Baskı pimi Ø${base.d}×${f3(z.plate)}`, base.d, z.plate, { mat: STEEL, text: "1.2842, 58 HRC" }),
    ...base.spots.map(([x, y]) => upwards([x, y, 0])),
  );
  q.add(shoulderScrew("shoulder", screw, sl[0]), ...hang.map(([x, y]) => upwards([x, y, neat(z.plate - sl[0])])));
  const standing = [
    ["stop", "Dayama pimi", [o.stop]],
    ["guide", "Bant kılavuz pimi", o.guides],
  ];
  q.add(
    SHARP(
      platePart({
        key: "vring",
        name: "Baskı plakası (ringzackeli)",
        mat: STEEL,
        text: "1.2379, 58 HRC",
        t: tg,
        tolT: "±0,01",
        P,
        ...fine,
        cutX,
        dims: placed(Pn, corner, off.punch + SLIDE, dieTol, "±0,01"),
        holes: [
          ...holesOf(pts(hang), neat(0.85 * st), { text: `M${st}` }),
          ...standing.flatMap(([, , L]) =>
            L.map((p) => ({ x: p.x, y: p.y, d: neat(2 * p.r), fit: "H7", text: `Ø${f3(2 * p.r)}` })),
          ),
        ],
        notes: [veeNote, "Zımbaya kılavuzluk eder; açıkken üst yüzü zımbanın 0,2 mm üstündedir", profile],
        extra: (m, b) => {
          ridge(m, b, "vee", tg, 1, "add");
          sink(m, b, "win", "Zımba geçişi", [o.outer], 0, tg, off.punch + SLIDE);
        },
      }),
    ),
    place([0, 0, z.plate]),
  );
  for (const [key, name, L] of standing)
    q.add(
      cylPart(key, `${name} Ø${f3(2 * L[0].r)}`, neat(2 * L[0].r), neat(tg + S + 1.5), {
        mat: STEEL,
        text: "1.2842, 58 HRC",
      }),
      ...L.map((p) => upwards([p.x, p.y, z.plate])),
    );
  // pins that push the slugs back up out of the punch, with the V ring plate
  byKey(round, (p) => p.d.toFixed(3)).forEach((L, i) =>
    q.add(
      cylPart(`slug${i + 1}`, `Pul çıkarma pimi Ø${f3(neat(L[0].d - 0.02))}`, neat(L[0].d - 0.02), z.sheet, {
        mat: STEEL,
        text: "1.2842, 58 HRC",
      }),
      ...L.map((p) => upwards([p.c[0], p.c[1], 0])),
    ),
  );
  shaped.forEach((p, i) => {
    const F = points(p.loop, 6);
    q.add(
      block({
        key: `out${i + 1}`,
        name: `Pul çıkarma pimi, özel ${i + 1}`,
        text: "1.2842, 58 HRC",
        T: z.sheet,
        P: F,
        cut: p.c[0],
        build: (m) =>
          m.add("body", "extrude", "Pul çıkarma pimi", {
            sketch: m.sketch("sk", "Pim taslağı", XY(0), entities(p.loop, "o")),
            op: "new",
            h: z.sheet,
            off: neat(off.pierce - 0.01),
          }),
        dims: sized(F)(off.pierce - 0.01, { t: "dev", up: 0, lo: -0.01 }),
        notes: ["Zımbadaki özel delikte serbest kayar", profile],
      }),
      place([0, 0, 0]),
    );
  });

  // ---------- strip, part, slugs ----------
  const s1 = roundUp(Math.max(b0[2] + step + o.web, X + 5), 1);
  const s0 = -roundUp(Math.max(-b0[0] + step * 0.6, X + 15), 1);
  const next = moved(o.outer, 0, [step, 0]);
  const nb = boxOfPts(points(next, 6));
  q.add(
    {
      key: "strip",
      name: "Bant ve yerleştirme planı",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      build: (m) => {
        const b = m.add("body", "extrude", "Bant", {
          sketch: m.sketch(
            "sk",
            "Bant taslağı",
            XY(0),
            box4(s0, -B / 2, s1, B / 2).map((p, i, L) => line(`r${i}`, p, L[(i + 1) % 4])),
          ),
          op: "new",
          h: S,
        });
        ridge(m, b, "vee", 0, 1, "cut");
        if (vee.both) ridge(m, b, "veeu", S, -1, "cut");
        sink(m, b, "cut", "Kesilenler", [o.outer, next], 0, S, 0);
      },
      spec: {
        views: [{ ...TOP, id: "front", at: undefined, hidden: false }],
        dims: [
          { v: "front", k: "v", a: [s0, -B / 2], b: [s0, B / 2], side: -1, tol: "0/-0,2" },
          { v: "front", k: "h", a: [b0[0], b0[1]], b: [nb[0], b0[1]], side: -1 },
          { v: "front", k: "h", a: [b0[0], b0[3]], b: [b0[2], b0[3]], side: 1 },
          { v: "front", k: "v", a: [nb[2], nb[3]], b: [s1, B / 2], side: 1 },
        ],
        datums: [],
        tols: [],
        rough: [],
        cuts: [],
        thin: [],
        notes: [
          `Besleme yönü: soldan sağa, adım ${f3(step)} mm`,
          `Köprü en az ${f3(o.web)} mm, malzemeden yararlanma %${f3(Math.round(o.use * 1000) / 10)}`,
          "Bant kesmeden önce iki yüzünden yağlanır",
        ],
      },
    },
    place([0, 0, z.sheet]),
  );
  q.add(
    {
      key: "part",
      name: "Kesilen parça",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Ürün",
      build: (m) => {
        const b = m.add("body", "extrude", "Kesilen parça", {
          sketch: m.sketch("sk", "Parça taslağı", XY(0), entities(o.outer, "o")),
          op: "new",
          h: S,
          off: neat(off.die),
        });
        sink(
          m,
          b,
          "holes",
          "Delikler",
          o.punches.map((p) => p.loop),
          0,
          S,
          off.pierce,
        );
      },
    },
    place([0, 0, z.ring]),
  );
  o.punches.forEach((p, i) =>
    q.add(
      {
        key: `chip${i + 1}`,
        name: `Delik pulu ${i + 1}`,
        mat: STEEL,
        text: `Sac ${f3(S)} mm`,
        std: "Hurda",
        build: (m) =>
          m.add("body", "extrude", "Delik pulu", {
            sketch: m.sketch("sk", "Pul taslağı", XY(0), entities(p.loop, "o")),
            op: "new",
            h: S,
            off: neat(off.pierce),
          }),
      },
      place([0, 0, z.sheet]),
    ),
  );

  // ---------- upper half ----------
  const seatsOf = standing.flatMap(([, , L]) => L.map((p) => ({ x: p.x, y: p.y, d: neat(2 * p.r + 0.6) })));
  q.add(
    SHARP(
      platePart({
        key: "ring",
        name: "Dişi halka",
        mat: STEEL,
        text: steel,
        t: h,
        tolT: "±0,01",
        P,
        ...fine,
        cutX,
        dims: [...placed(Pn, corner, off.die, dieTol, "±0,005"), { v: "side", k: "h", a: [0, Y], b: [hl, Y], side: 1 }],
        holes: [...holesOf(four, tap, { text: `M${ds}` }), ...pinned],
        notes: [
          `Kesme ağzı parçadan çepeçevre ${f3(es / 2)} mm küçük, açısız; kenarı R${f3(neat(Math.min(0.2, 0.035 * S)))} yuvarlatılır`,
          `Karşı zımba yuvası çepeçevre ${f3(LIP + 0.3)} mm geniş, derinlik ${f3(o.pocket)} mm`,
          `Alt yüzde bant pimleri için Ø${f3(seatsOf[0].d)} ve Ø${f3(seatsOf[1].d)}, derinlik 2,5 mm; konumları baskı plakasındakilerle aynı`,
          ...(vee.both ? [veeNote] : []),
          profile,
          hardened,
        ],
        extra: (m, b) => {
          if (vee.both) ridge(m, b, "vee", 0, -1, "add");
          sink(m, b, "cut", "Kesme ağzı", [o.outer], 0, h, off.die);
          sink(m, b, "pocket", "Karşı zımba yuvası", [o.outer], hl, o.pocket, off.die + LIP + 0.3);
          sinkRound(m, b, "wells", "Bant pimi yuvaları", seatsOf, 0, 2.5);
        },
      }),
    ),
    place([0, 0, z.ring]),
  );
  const He = neat(hl + way + LIPH - S);
  const own2 = [b0[0] - off.die + SLIDE, b0[1] - off.die + SLIDE];
  q.add(
    block({
      key: "counter",
      name: "Karşı zımba",
      text: "1.2379, 58 HRC",
      T: He,
      P: Pn,
      cut: cutX,
      build: (m) => {
        const b = m.add("body", "extrude", "Karşı zımba", {
          sketch: m.sketch("sk", "Karşı zımba taslağı", XY(0), entities(o.outer, "o")),
          op: "new",
          h: neat(He - LIPH),
          off: neat(off.die - SLIDE),
        });
        m.add("lip", "extrude", "Dayama kenarı", {
          sketch: m.sketch("lsk", "Dayama kenarı taslağı", XY(neat(He - LIPH)), entities(o.outer, "o")),
          op: "add",
          h: LIPH,
          off: neat(off.die + LIP),
          target: b,
        });
        sinkRound(
          m,
          b,
          "holes",
          "Zımba kılavuzu",
          at(round, (p) => p.d + 2 * SLIDE),
          0,
          He,
        );
        sink(m, b, "forms", "Özel zımba kılavuzu", S0, 0, He, off.pierce + SLIDE);
      },
      dims: [
        ...sized(Pn)(off.die - SLIDE, { t: "dev", up: 0, lo: -0.005 }),
        ...located(round, own2, (p) => p.d + 2 * SLIDE, "H6"),
        ...S0.flatMap((p) => placed(points(p, 6), own2, off.pierce + SLIDE, dieTol, "±0,005")),
        { v: "side", k: "h", a: [neat(He - LIPH), b0[3] + LIP], b: [He, b0[3] + LIP], side: 1 },
      ],
      notes: [
        `Dişi halkada her yanda ${f3(SLIDE)} mm boşlukla kayar, delme zımbalarına kılavuzluk eder`,
        `Dayama kenarı çepeçevre ${f3(LIP)} mm; açıkken yüzü halkadan 0,2 mm çıkar`,
        profile,
      ],
    }),
    place([0, 0, neat(z.ring + S)]),
  );
  const top = neat(z.ring + S + He);
  q.add(
    cylPart("kick", `Karşı pim Ø${kick.d}×${f3(z.end - top)}`, kick.d, neat(z.end - top), {
      mat: STEEL,
      text: "1.2842, 58 HRC",
    }),
    ...kick.spots.map(([x, y]) => upwards([x, y, top])),
  );
  const headOf = (p) => neat(p.sh + 3);
  byKey(round, (p) => p.d.toFixed(3)).forEach((L, i) => {
    const p = L[0];
    const thin = p.sh > p.d;
    const tip = Math.min(o.long - a, h);
    q.add(
      SHARP(
        turned({
          key: `pierce${i + 1}`,
          name: `Delme zımbası Ø${f3(p.d)}`,
          text: steel,
          notes: [`Sertleştirme: ${hard}, baş 45 HRC`, "Kesme kenarı keskin, uç yüzü taşlanmış"],
          tip: thin ? 2 : 1,
          S: [
            { L: HEAD, d: headOf(p) },
            ...(thin
              ? [
                  { L: neat(o.long - HEAD - tip), d: p.sh, fit: "m6" },
                  { L: tip, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h5" },
                ]
              : [{ L: neat(o.long - HEAD), d: p.d, dia: `Ø${f3(p.d)}`, fit: "h5" }]),
          ],
        }),
      ),
      ...L.map((w) => downwards([w.c[0], w.c[1], z.back])),
    );
  });
  shaped.forEach((p, i) => {
    const F = points(p.loop, 6);
    q.add(
      block({
        key: `form${i + 1}`,
        name: `Delme zımbası, özel ${i + 1}`,
        text: steel,
        T: o.long,
        P: F,
        cut: p.c[0],
        build: (m) =>
          m.add("body", "extrude", "Delme zımbası", {
            sketch: m.sketch("sk", "Delme zımbası taslağı", XY(0), entities(p.loop, "o")),
            op: "new",
            h: o.long,
            off: neat(off.pierce),
          }),
        dims: sized(F)(off.pierce, dieTol),
        notes: [
          `Profil parçadaki delikten çepeçevre ${f3(off.pierce)} mm büyük, kesme kenarı keskin`,
          profile,
          hardened,
          "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
        ],
      }),
      place([0, 0, z.ring]),
    );
  });
  const kickHoles = holesOf(pts(kick.spots), kick.d + 0.5);
  q.add(
    platePart({
      key: "house",
      name: "Delme zımbası tutucusu",
      mat: "C45 çelik",
      text: "C45",
      t: a,
      P,
      ...fine,
      cutX,
      dims: S0.flatMap((p) => placed(points(p, 6), corner, off.pierce, "H6", "±0,005")),
      holes: [
        ...holesOf(four, ds + 1),
        ...pinned,
        ...kickHoles,
        ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: p.sh, fit: "H7", text: `Ø${f3(p.sh)}` })),
      ],
      notes: [`Zımba başı yuvaları derinlik ${HEAD}, üst yüz zımbalarla birlikte taşlanır`],
      extra: (m, b) => {
        sink(m, b, "seats", "Özel zımba yuvası", S0, 0, a, off.pierce);
        round.forEach((p, i) =>
          sinkRound(
            m,
            b,
            `hd${i}`,
            "Zımba başı yuvası",
            [{ x: p.c[0], y: p.c[1], d: headOf(p) + 0.5 }],
            a - HEAD,
            HEAD,
          ),
        );
      },
    }),
    place([0, 0, z.house]),
  );
  q.add(
    platePart({
      key: "backing",
      name: "Sert baskı plakası",
      mat: STEEL,
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P,
      holes: [...holesOf(four, ds + 1), ...pinned, ...kickHoles],
      notes: ["İki yüzü paralel taşlanacak"],
    }),
    place([0, 0, z.back]),
  );

  // ---------- shoes, pillars, screws ----------
  const { Xs, Ys, dims } = frame(q, {
    ds,
    CAP: o.CAP,
    shank: null,
    post: o.post,
    t1,
    t2,
    tb: a + tb,
    X,
    Y,
    z: { ...z, back: z.house },
    lower: four,
    lowPins: ends,
    upper: four,
    upPins: ends,
    xm: neat(cutX),
    guide: Math.min(z.end - t1 - 10, 2 * o.post[1]),
    base: {
      holes: [
        ...holesOf(pts(base.spots), base.d + 0.5),
        ...holesOf(pts(hang), sd + 0.5, { text: `Ø${f3(sd + 0.5)}, alttan Ø${sh + 1} derinlik ${f3(sl[1])}` }),
        ...holesOf(grips, tie + 1, { text: `Ø${tie + 1}, havşa Ø${TIE[0] + 2} derinlik ${tieCap}` }),
        ...at(round, (p) => p.d + 0.5),
      ],
      notes: ["Küçük delikler baskı pistonunun pimleri içindir; pimler alt yüzle aynı düzlemde biter"],
      extra: (m, b) => {
        sinkRound(m, b, "seats", "Dayamalı cıvata yuvaları", holesOf(pts(hang), sh + 1), 0, sl[1]);
        sinkRound(m, b, "ties", "Zımba cıvatası havşaları", holesOf(grips, TIE[0] + 2), 0, tieCap);
        sink(m, b, "outs", "Özel pim geçişi", S0, 0, t1, off.pierce + 0.25);
      },
    },
    lid: {
      holes: kickHoles,
      notes: ["Bağlama sapı yoktur; üstlük pres tablasına pabuçla bağlanır, karşı pimler pistona dayanır"],
    },
  });
  if (grips.length)
    q.add(
      capScrew("boltp", tie, fitting(t1 - tieCap, deep - 1), TIE),
      ...grips.map((p) => upwards([p.x, p.y, tieCap])),
    );

  const whole = [
    ...WHOLE,
    "shoulder",
    "base",
    "kick",
    "stop",
    "guide",
    "boltp",
    ...q.parts.map((p) => p.key).filter((k) => /^(pierce|form|slug|out)\d/.test(k)),
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda gösterildi; zımba ile dişi halkanın kesme kenarları aynı düzlemdedir, zımba halkaya girmez",
      `Kesme boşluğu bir yanda ${f3(Sp)} mm`,
      "Sıra: ringzacke ve karşı zımba sıkar, zımba keser; açılırken önce baskı plakası bandı ve pulları, sonra karşı zımba parçayı çıkarır",
      `Baskı pistonu ${Math.round(o.Fr / 1000)} kN, karşı piston ${Math.round(o.Fg / 1000)} kN, yolları ${f3(way)} mm`,
      "Parça ve pullar açıkken hava ya da toplayıcı kolla alınır",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Kesme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Pres", `${o.press} kN, üç etkili`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Tabla", `${f3(2 * Xs)} × ${f3(2 * Ys)} mm`],
      ["Bant / adım", `${f3(B)} × ${f3(S)} / ${f3(step)} mm`],
    ],
  });
  return q;
}
