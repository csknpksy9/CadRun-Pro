// The parts of a compound die and where they stand, from the answer of diecomp.js. The die is shown closed: the part lies on the
// lower punch inside the die ring, the strip has been pushed down around it. The middle of the part is at 0; Z is up.
import { asmSpec, place, set } from "./machasm";
import { circle, line } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { BOLTS, EDGE, PINS } from "./diecalc";
import { SHARP, capScrew, downwards, gripsOf, pin, placed, sink, sinkRound, sized, turned, upwards } from "./diemodel";
import { roundUp } from "./machfields";
import { boxOfPts, entities, moved, points } from "./dieshape";

const XY = (d) => ({ std: "XY", d });
const YZ = { std: "YZ", d: 0 };
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const STEEL = "Çelik";
const HEAD = 5;
const LIFT = 1.5; // LIFT: how far a strip pin stands above the strip
export const PITCH = { 6: 11, 8: 13, 10: 16, 12: 18, 16: 22 }; // thread length of a shoulder screw
// Hexagon socket shoulder screw along X, its head at x < 0: [shoulder, thread, head, its height], length of the shoulder
export const shoulderScrew = (key, [sd, st, sh, sk], sL) => ({
  key,
  name: `Dayamalı cıvata Ø${sd}×${f3(sL)}, M${st}`,
  mat: STEEL,
  text: "Çelik 12.9",
  std: "ISO 7379",
  build: (m) => {
    const b = m.add("body", "extrude", "Dayama boyu", {
      sketch: m.sketch("sk", "Gövde taslağı", YZ, [circle("c", [0, 0], sd / 2)]),
      op: "new",
      h: sL,
    });
    m.add("head", "extrude", "Cıvata başı", {
      sketch: m.sketch("hsk", "Baş taslağı", YZ, [circle("c", [0, 0], sh / 2)]),
      op: "add",
      h: sk,
      flip: 1,
      target: b,
    });
    m.add("thread", "extrude", "Diş", {
      sketch: m.sketch("tsk", "Diş taslağı", { std: "YZ", d: sL }, [circle("c", [0, 0], st / 2)]),
      op: "add",
      h: PITCH[st],
      target: b,
    });
  },
});
// A rubber spring of a free length, as it stands pressed to `len`: it grows wider
export const rubberSpring = (key, { D, d, L0, len }) =>
  cylPart(
    key,
    `Lastik yay Ø${D}/${d}×${L0}`,
    +(D * Math.sqrt(1 + ((1 - d ** 2 / D ** 2) * (L0 - len)) / len)).toFixed(2),
    len,
    { di: d, mat: "Kauçuk", text: "Poliüretan, 90 Shore A", std: "ISO 10069-1" },
  );
const fitting = (from, most) => BOLTS.filter((x) => x <= from + most).at(-1);
const pins = (room) => PINS.filter((x) => x <= room).at(-1);
const xy = (L) => L.map((p) => [p.x, p.y]);
export const byKey = (L, key) => {
  const M = new Map();
  L.forEach((p) => M.set(key(p), [...(M.get(key(p)) || []), p]));
  return [...M.values()];
};
// Round holes of a block: every place once, measured from a corner, and each size once
export function located(L, [x, y], d, tol, more = {}) {
  const once = (i) => [...new Map(L.map((p) => [p.c[i].toFixed(3), p])).values()];
  return [
    ...once(0).map((p) => ({ v: "front", k: "h", a: [x, y], b: p.c, side: -1, tol: "±0,01" })),
    ...once(1).map((p) => ({ v: "front", k: "v", a: [x, y], b: p.c, side: -1, tol: "±0,01" })),
    ...byKey(L, (p) => d(p).toFixed(3)).map((g, i) => ({
      v: "front",
      k: "dia",
      c: g[0].c,
      r: d(g[0]) / 2,
      ang: [130, 50, 230, 310][i % 4],
      pre: g.length > 1 ? `${g.length}×` : "",
      text: `Ø${f3(d(g[0]))}`,
      tol,
      ...more,
    })),
  ];
}
// A block with the outline of the part, lying in XY and T high
export const block = ({ key, name, text, T, P, dims, notes, build, face = 0, cut = 0 }) => {
  const b = boxOfPts(P);
  return {
    key,
    name,
    mat: STEEL,
    text,
    build,
    spec: {
      views: [
        { ...TOP, id: "front", at: undefined, hidden: false },
        { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [cut, 0, 0], hidden: false },
      ],
      dims: [...dims, { v: "side", k: "h", a: [0, b[1]], b: [T, b[1]], side: -1, tol: "+0,05/0" }],
      datums: [{ v: "side", p: [T - face, b[1] + (b[3] - b[1]) * 0.3], dir: [face ? -1 : 1, 0], letter: "A" }],
      tols: [{ v: "side", p: [T * 0.45, b[3]], dir: [0, 1], rows: [row("⊥", "0,01", "A")] }],
      rough: [{ v: "side", p: [face, b[1] + (b[3] - b[1]) * 0.6], dir: [face ? 1 : -1, 0], a: "Ra 0,4" }],
      cuts: [],
      thin: [],
      notes: [...GENERAL.slice(0, 2), ...notes],
    },
  };
};

export function dieComp(o) {
  const q = set("Kombine kesme kalıbı");
  const {
    S,
    B,
    step,
    X,
    Y,
    pad,
    kb,
    rod,
    ds,
    pen,
    Ts,
    Te,
    brow,
    h,
    hl,
    ts,
    a1,
    a,
    l,
    tb,
    kp,
    well,
    t1,
    t2,
    Hl,
    dk,
    cop,
    Sp,
    es,
    land,
  } = o;
  const [capD, capH] = o.CAPS;
  const Pn = points(o.outer, 6);
  const b0 = boxOfPts(Pn);
  const round = o.punches.filter((p) => p.d);
  const shaped = o.punches.filter((p) => !p.d);
  const S0 = shaped.map((p) => p.loop);
  const wallOff = 0.05;
  const slide = 0.02;
  const lip = 2.5; // play of the ejector in the ring and around the punches; its shoulder
  const off = { punch: -(es / 2 + Sp), die: -es / 2, pierce: es / 2, hole: es / 2 + Sp };
  const rel = Math.max(0.3, Math.min(1, 0.12 * (o.wall ?? 8)));
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const box = box4(-X, -Y, X, Y);
  const corner = [-X, -Y];
  const fine = { loc: "±0,01", pos: "0,02" };
  const dieTol = { t: "dev", up: 0.01, lo: 0 };
  const punchTol = { t: "dev", up: 0, lo: -0.01 };
  // heights, from the bottom of the lower shoe
  const z = { low: t1, rubber: t1 + a1, strip: t1 + a1 + pad.len, sheet: t1 + a1 + pad.len + ts, part: t1 + Hl };
  z.ring = z.part - pen;
  z.hold = z.ring + h;
  z.back = z.hold + a;
  z.top = z.back + tb;
  z.end = z.top + t2;
  const dx = X - EDGE;
  const dy = Y - EDGE;
  const four = [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: j * dx, y: i * dy })));
  const upper = [
    ...four,
    ...(X > 90
      ? [
          { x: 0, y: -dy },
          { x: 0, y: dy },
        ]
      : []),
    ...(Y > 90
      ? [
          { x: -dx, y: 0 },
          { x: dx, y: 0 },
        ]
      : []),
  ];
  const dowels = [
    { x: -dx + 2.2 * ds, y: dy },
    { x: dx - 2.2 * ds, y: -dy },
  ];
  const holesOf = (L, d, extra = {}) => L.map((p) => ({ ...p, d, ...extra }));
  const pinned = holesOf(dowels, ds, { fit: "H7" });
  const tap = ds * 0.85;
  const thread = { text: `M${ds}` };
  const capText = `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}`;
  const at = (L, d) => L.map((p) => ({ x: p.c[0], y: p.c[1], d: typeof d === "function" ? d(p) : d }));
  const all = (outer, hole, tol, loc) => [
    ...placed(Pn, corner, outer, tol, loc),
    ...S0.flatMap((p) => placed(points(p, 6), corner, hole, tol, loc)),
  ];
  const cutX = round[0]?.c[0] ?? (b0[0] + b0[2]) / 2;
  // screws from below that hold the lower punch
  const HEADS = { 5: [8.5, 5], 6: [10, 6], 8: [13, 8] };
  const reach = (p) => Math.max(...points(p.loop, 12).map((k) => Math.hypot(k[0] - p.c[0], k[1] - p.c[1])));
  let tie = 0;
  let grips = [];
  for (const d of [8, 6, 5])
    if (!grips.length) {
      tie = d;
      grips = gripsOf(
        Pn,
        d,
        o.punches.map((p) => ({ c: p.c, r: reach(p) + rel + Math.max(HEADS[d][0] / 2 + 2.5, d) })),
        { c: [0, 0], r: 0 },
      ).map(([x, y]) => ({ x, y }));
    }
  const TIE = HEADS[tie];
  const deep = 2 * tie;
  const tieCap = TIE[1] + 1;
  const bore = (p) => p.d + 2 * Sp;

  // ---------- pillars ----------
  const [d1, d2] = o.post;
  const D = (d) => roundUp(1.38 * d, 1);
  const Dm = D(d2);
  const xp = X + Dm / 2 + 14;
  const yp = Math.max(Y - Dm / 2 - 4, B / 2 + Dm / 2 + 6);
  const posts = [
    { x: -xp, y: -yp, d: d1 },
    { x: xp, y: yp, d: d2 },
  ];
  const Xs = roundUp(xp + Dm / 2 + 12, 5);
  const Ys = Math.max(Y, roundUp(yp + Dm / 2 + 10, 5));
  const shoe = box4(-Xs, -Ys, Xs, Ys, 8);
  const bush = (d) => ({ D: D(d), L: roundUp(1.6 * d, 5) });

  // ---------- lower half ----------
  const [sd, st, sh] = pad.screw;
  const [sL, seat] = o.sl;
  const spots = pad.spots;
  q.add(
    platePart({
      key: "bottom",
      name: "Kalıp altlığı",
      t: t1,
      P: shoe,
      cutX,
      holes: [
        ...holesOf(four, ds + 1, { text: capText }),
        ...pinned,
        ...holesOf(grips, tie + 1, { text: `Ø${tie + 1}, havşa Ø${TIE[0] + 2} derinlik ${tieCap}` }),
        ...holesOf(spots, sd + 0.5, { text: `Ø${f3(sd + 0.5)}, alttan Ø${sh + 1} derinlik ${f3(seat)}` }),
        ...at(round, (p) => Math.ceil(bore(p) + 2 * rel + 1)),
        ...posts.map((p) => ({ x: p.x, y: p.y, d: p.d, fit: "R7" })),
      ],
      notes: ["Pim delikleri alt çakı tutucu ile birlikte delinip raybalanacak", "Havşalar alt yüzden"],
      extra: (m, b) => {
        sinkRound(m, b, "caps", "Cıvata havşaları", holesOf(four, capD + 2), 0, capH + 1);
        sinkRound(m, b, "ties", "Çakı cıvatası havşaları", holesOf(grips, TIE[0] + 2), 0, tieCap);
        sinkRound(m, b, "wells", "Dayamalı cıvata yuvaları", holesOf(spots, sh + 1), 0, seat);
        sink(m, b, "drops", "Delik düşürme boşluğu", S0, 0, t1, off.hole + rel + 0.5);
      },
    }),
    place([0, 0, 0]),
  );
  q.add(
    platePart({
      key: "lowhold",
      name: "Alt çakı tutucu",
      text: "C45",
      mat: "C45 çelik",
      t: a1,
      P: box,
      ...fine,
      cutX,
      dims: placed(Pn, corner, off.punch, "H7", "±0,01"),
      holes: [...holesOf(four, tap, thread), ...pinned, ...holesOf(spots, sd + 0.5)],
      notes: ["Alt çakı yuvaya çakma geçirilip alt yüzü birlikte taşlanacak"],
      extra: (m, b) => sink(m, b, "seat", "Alt çakı yuvası", [o.outer], 0, a1, off.punch),
    }),
    place([0, 0, z.low]),
  );
  const low = Hl - land;
  const own = [b0[0] - off.punch, b0[1] - off.punch];
  q.add(
    block({
      key: "lowpunch",
      name: "Alt çakı (çevre erkeği, delik dişisi)",
      text: steel,
      T: Hl,
      P: Pn,
      cut: cutX,
      build: (m) => {
        const b = m.add("body", "extrude", "Alt çakı", {
          sketch: m.sketch("sk", "Alt çakı taslağı", XY(0), entities(o.outer, "o")),
          op: "new",
          h: Hl,
          off: +off.punch.toFixed(4),
        });
        sinkRound(
          m,
          b,
          "cut",
          "Delik ağzı",
          at(round, (p) => +bore(p).toFixed(4)),
          low,
          land,
        );
        sinkRound(
          m,
          b,
          "rel",
          "Delik boşaltması",
          at(round, (p) => +(bore(p) + 2 * rel).toFixed(4)),
          0,
          low,
        );
        sink(m, b, "cuts", "Özel delik ağzı", S0, low, land, off.hole);
        sink(m, b, "rels", "Özel delik boşaltması", S0, 0, low, off.hole + rel);
        sinkRound(m, b, "taps", "Bağlama dişleri", holesOf(grips, tie * 0.85), 0, deep);
      },
      dims: [
        ...sized(Pn)(off.punch, punchTol),
        ...located(round, own, bore, "H6"),
        ...S0.flatMap((p) => placed(points(p, 6), own, off.hole, dieTol, "±0,01")),
        { v: "side", k: "h", a: [low, b0[3]], b: [Hl, b0[3]], side: 1 },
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
        `Çevre parçadan çepeçevre ${f3(-off.punch)} mm küçük, delikler zımbadan ${f3(2 * Sp)} mm büyük; kesme kenarları keskin`,
        `Delik ağzı yüksekliği ${land} mm, altı çepeçevre ${f3(rel)} mm geniş`,
        "Profil 2B çizimden aktarılıp tel erozyonla kesilecek",
        `Sertleştirme: ${hard}, sonra taşlama`,
        grips.length
          ? `Alt yüzde bağlama dişleri M${tie}, derinlik ${deep}`
          : "Alt uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
      ],
    }),
    place([0, 0, z.low]),
  );
  // spring loaded pins that carry the strip along; the ring pushes them down until they are level with it
  const collar = 3;
  const room = collar + LIFT + 0.5;
  const pinsOf = [
    { key: "stop", name: "Dayama pimi, yaylı", L: [o.stop] },
    { key: "guide", name: "Bant kılavuz pimi, yaylı", L: o.guides },
  ];
  const broad = (p) => +(2 * (p.r + o.brim)).toFixed(3);
  const slack = Math.max(0.05, Sp);
  q.add(
    platePart({
      key: "stripper",
      name: "Sıyırıcı plaka, yaylı",
      text: "C45",
      mat: "C45 çelik",
      t: ts,
      tolT: "±0,05",
      P: box,
      loc: "±0,02",
      pos: "0,03",
      cutX,
      dims: placed(Pn, corner, off.punch + slack, dieTol, "±0,02"),
      holes: [
        ...holesOf(spots, st * 0.85, { text: `M${st}` }),
        ...pinsOf.flatMap(({ L }) =>
          L.map((p) => ({ x: p.x, y: p.y, d: +(2 * p.r).toFixed(3), fit: "H7", text: `Ø${f3(2 * p.r)}` })),
        ),
      ],
      notes: [
        `Alt çakının çevresinde ${f3(slack)} mm boşluk`,
        `Pim delikleri alttan Ø${f3(broad(o.stop) + 0.4)} (dayama) ve Ø${f3(broad(o.guides[0]) + 0.4)} (kılavuz) havşalı, derinlik ${f3(room)}`,
        "Banda bakan yüz taşlanacak",
      ],
      extra: (m, b) => {
        sink(m, b, "win", "Alt çakı geçişi", [o.outer], 0, ts, off.punch + slack);
        pinsOf.forEach(({ key, L }) =>
          sinkRound(
            m,
            b,
            `${key}c`,
            "Pim yakası yuvası",
            L.map((p) => ({ x: p.x, y: p.y, d: broad(p) + 0.4 })),
            0,
            room,
          ),
        );
      },
    }),
    place([0, 0, z.strip]),
  );
  q.add(rubberSpring("rubber", pad), ...xy(spots).map(([x, y]) => upwards([x, y, z.rubber])));
  q.add(shoulderScrew("shoulder", pad.screw, sL), ...xy(spots).map(([x, y]) => upwards([x, y, z.strip - sL])));
  for (const { key, name, L } of pinsOf) {
    const p = L[0];
    const wire = Math.max(0.4, Math.min(0.8, 0.2 * p.r));
    const D2 = broad(p);
    const tail = +(D2 - 2 * wire - 0.4).toFixed(2);
    const tl = Math.max(4, Math.round(pad.len * 0.5));
    const up = z.sheet + S;
    const foot = up - (ts + S + LIFT - (room - collar)) - collar; // at rest the collar lies against its seat
    const stem = +(up - foot - collar).toFixed(2);
    const sprung = +(foot - z.rubber).toFixed(2);
    q.add(
      turned({
        key,
        name,
        text: "1.2842, 58 HRC",
        grip: 0,
        tip: 0,
        notes: [`Bandın ${f3(LIFT)} mm üstünde durur; kalıp kapanırken dişi halka aşağı iter`],
        S: [
          { L: stem, d: +(2 * p.r).toFixed(2), fit: "g6" },
          { L: collar, d: D2 },
          { L: tl, d: tail },
        ],
      }),
      ...xy(L).map(([x, y]) => downwards([x, y, up])),
    );
    q.add(
      cylPart(`${key}s`, `Basma yayı Ø${f3(D2)}, tel ${f3(wire)}`, D2, sprung, {
        di: +(D2 - 2 * wire).toFixed(3),
        mat: STEEL,
        text: "Yay çeliği EN 10270-1 SH",
        std: "EN 13906-1",
      }),
      ...xy(L).map(([x, y]) => upwards([x, y, z.rubber])),
    );
  }

  // ---------- strip and part ----------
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
          "Tek istasyon: delikler ve çevre aynı vuruşta",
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
          off: +off.die.toFixed(4),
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
    place([0, 0, z.part]),
  );

  // ---------- upper half ----------
  const pocket = h - hl;
  const kicks = o.kicks.map(([x, y]) => ({ x, y }));
  const kickHoles = holesOf(kicks, dk + 0.5);
  q.add(
    SHARP(
      platePart({
        key: "ring",
        name: "Kesme plakası (çevre dişisi)",
        text: steel,
        t: h,
        tolT: "±0,05",
        P: box,
        ...fine,
        cutX,
        dims: [...placed(Pn, corner, off.die, dieTol, "±0,01"), { v: "side", k: "h", a: [0, Y], b: [hl, Y], side: 1 }],
        holes: [...holesOf(upper, tap, thread), ...pinned],
        notes: [
          `Kesme ağzı parçadan çepeçevre ${f3(es / 2)} mm küçük, açısız ve keskin; parça geri itildiği için boşaltma yok`,
          `İtici yuvası çepeçevre ${f3(lip + 0.3)} mm geniş, derinlik ${f3(pocket)} mm`,
          "Kesme profili 2B çizimden aktarılıp tel erozyonla kesilecek, Ra 0,8",
          `Sertleştirme: ${hard}, sonra taşlama`,
        ],
        extra: (m, b) => {
          sink(m, b, "cut", "Kesme ağzı", [o.outer], 0, h, off.die);
          sink(m, b, "pocket", "İtici yuvası", [o.outer], hl, pocket, off.die + lip + 0.3);
        },
      }),
    ),
    place([0, 0, z.ring]),
  );
  const He = hl + Te + brow - pen - S;
  const own2 = [b0[0] - off.die + wallOff, b0[1] - off.die + wallOff];
  const guideD = (p) => p.d + 2 * slide;
  q.add(
    block({
      key: "ejector",
      name: "İtici plaka",
      text: "1.2842, 54 HRC",
      T: +He.toFixed(3),
      P: Pn,
      cut: cutX,
      build: (m) => {
        const b = m.add("body", "extrude", "İtici", {
          sketch: m.sketch("sk", "İtici taslağı", XY(0), entities(o.outer, "o")),
          op: "new",
          h: +(He - brow).toFixed(4),
          off: +(off.die - wallOff).toFixed(4),
        });
        m.add("lip", "extrude", "Dayama kenarı", {
          sketch: m.sketch("lsk", "Dayama kenarı taslağı", XY(+(He - brow).toFixed(4)), entities(o.outer, "o")),
          op: "add",
          h: brow,
          off: +(off.die + lip).toFixed(4),
          target: b,
        });
        sinkRound(
          m,
          b,
          "holes",
          "Zımba kılavuzu",
          at(round, (p) => +guideD(p).toFixed(4)),
          0,
          He,
        );
        sink(m, b, "forms", "Özel zımba kılavuzu", S0, 0, He, off.pierce + slide);
      },
      dims: [
        ...sized(Pn)(off.die - wallOff, { t: "dev", up: 0, lo: -0.02 }),
        ...located(round, own2, guideD, "H7"),
        ...S0.flatMap((p) => placed(points(p, 6), own2, off.pierce + slide, dieTol, "±0,01")),
        { v: "side", k: "h", a: [He - brow, b0[3] + lip], b: [He, b0[3] + lip], side: 1 },
      ],
      notes: [
        `Kesme plakasında her yanda ${f3(wallOff)} mm boşlukla kayar`,
        "Delikler delme zımbalarına kılavuzluk eder",
        `Dayama kenarı çepeçevre ${f3(lip)} mm`,
        "Sertleştirme: 54 HRC, sonra taşlama",
      ],
    }),
    place([0, 0, z.part + S]),
  );
  const headOf = (p) => +(p.sh + 3).toFixed(3);
  let n = 0;
  for (const L of byKey(round, (p) => p.d.toFixed(3))) {
    const p = L[0];
    const thin = p.sh > p.d;
    const tip = Math.min(l - a, h);
    n += 1; // the ejector guides the punch over its whole free length
    q.add(
      SHARP(
        turned({
          key: `pierce${n}`,
          name: `Delme zımbası Ø${f3(p.d)}`,
          text: steel,
          notes: [`Sertleştirme: ${hard}, baş 45 HRC`, "Kesme kenarı keskin, uç yüzü taşlanmış"],
          tip: thin ? 2 : 1,
          S: [
            { L: HEAD, d: headOf(p) },
            ...(thin
              ? [
                  { L: +(l - HEAD - tip).toFixed(2), d: p.sh, fit: "m6" },
                  { L: tip, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" },
                ]
              : [{ L: l - HEAD, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" }]),
          ],
        }),
      ),
      ...L.map((w) => downwards([w.c[0], w.c[1], z.back])),
    );
  }
  shaped.forEach((p, i) => {
    const P = points(p.loop, 6);
    q.add(
      block({
        key: `form${i + 1}`,
        name: `Delme zımbası, özel ${i + 1}`,
        text: steel,
        T: l,
        P,
        cut: p.c[0],
        build: (m) =>
          m.add("body", "extrude", "Delme zımbası", {
            sketch: m.sketch("sk", "Delme zımbası taslağı", XY(0), entities(p.loop, "o")),
            op: "new",
            h: l,
            off: +off.pierce.toFixed(4),
          }),
        dims: sized(P)(off.pierce, dieTol),
        notes: [
          `Profil parçadaki delikten çepeçevre ${f3(off.pierce)} mm büyük, kesme kenarı keskin`,
          `Sertleştirme: ${hard}, sonra taşlama`,
          "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
        ],
      }),
      place([0, 0, z.back - l]),
    );
  });
  const clash = round.some((p, i) =>
    round.slice(i + 1).some((w) => Math.hypot(p.c[0] - w.c[0], p.c[1] - w.c[1]) < (headOf(p) + headOf(w)) / 2),
  );
  q.add(
    platePart({
      key: "holder",
      name: "Zımba tutucu plaka",
      text: "C45",
      mat: "C45 çelik",
      t: a,
      P: box,
      ...fine,
      cutX,
      dims: S0.flatMap((p) => placed(points(p, 6), corner, off.pierce, "H7", "±0,01")),
      holes: [
        ...holesOf(upper, ds + 1),
        ...pinned,
        ...kickHoles,
        ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: p.sh, fit: "H7", text: `Ø${f3(p.sh)}` })),
      ],
      notes: [
        `Zımba başı yuvaları derinlik ${HEAD}, üst yüz zımbalarla birlikte taşlanacak`,
        ...(clash ? ["Yakın zımbaların başları birbirine bakan yanda düzlenecek"] : []),
      ],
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
    place([0, 0, z.hold]),
  );
  q.add(
    platePart({
      key: "backing",
      name: "Baskı plakası",
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P: box,
      holes: [...holesOf(upper, ds + 1), ...pinned, ...kickHoles],
      notes: ["İki yüzü paralel taşlanacak"],
    }),
    place([0, 0, z.back]),
  );
  // knock-out: pins on the ejector, a plate in the top shoe, the rod through the shank
  const [sD, , sth, sl1, , sl4] = o.shank;
  const sM = +sth.slice(1).split("×")[0];
  const at0 = { x: +cop[0].toFixed(2), y: +cop[1].toFixed(2) };
  const plug = { x: at0.x - kb[0], y: at0.y - kb[1] };
  const kick = [kb[2] - kb[0], kb[3] - kb[1]];
  q.add(
    platePart({
      key: "top",
      name: "Kalıp üstlüğü",
      t: t2,
      P: shoe,
      cutX: at0.x,
      holes: [
        ...holesOf(upper, ds + 1, { text: capText }),
        ...pinned,
        { ...at0, d: +(sM * 0.94).toFixed(2), text: sth },
        ...posts.map((p) => ({ x: p.x, y: p.y, d: D(p.d), fit: "H7" })),
      ],
      dims: [{ v: "side", k: "h", a: [0, -Ys], b: [well, kb[1] - 0.5], side: 1 }],
      notes: [
        "Bağlama sapı basınç merkezinde",
        `Alttan itici köprüsü yuvası ${f3(kick[0] + 1)}×${f3(kick[1] + 1)}, derinlik ${f3(well)}`,
        "Pim delikleri tutucu plaka ve kesme plakası ile birlikte delinip raybalanacak",
      ],
      extra: (m, b) => {
        sinkRound(m, b, "caps", "Cıvata havşaları", holesOf(upper, capD + 2), t2 - capH - 1, capH + 1);
        m.add("well", "extrude", "İtici köprüsü yuvası", {
          sketch: m.sketch(
            "wsk",
            "Köprü yuvası taslağı",
            XY(0),
            box4(kb[0] - 0.5, kb[1] - 0.5, kb[2] + 0.5, kb[3] + 0.5).map((p, i, L) => line(`w${i}`, p, L[(i + 1) % 4])),
          ),
          op: "cut",
          h: well,
          flip: 1,
          target: b,
        });
      },
    }),
    place([0, 0, z.top]),
  );
  q.add(
    platePart({
      key: "bridge",
      name: "İtici köprüsü",
      text: "42CrMo4, 45 HRC",
      mat: STEEL,
      t: kp,
      P: box4(0, 0, kick[0], kick[1]).map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]),
      holes: [{ x: +plug.x.toFixed(2), y: +plug.y.toFixed(2), d: +(rod * 0.85).toFixed(2), text: `M${rod}` }],
      notes: [`Baskı plakasının üstünde ${f3(Te)} mm oynar`],
    }),
    place([kb[0], kb[1], z.top + Te]),
  );
  q.add(
    cylPart("kick", `İtici pim Ø${dk}×${f3(0.5 + a + tb + Te)}`, dk, +(0.5 + a + tb + Te).toFixed(2), {
      mat: STEEL,
      text: "1.2842, 54 HRC",
    }),
    ...xy(kicks).map(([x, y]) => upwards([x, y, z.hold - 0.5])),
  );
  const tube = (r1, r2) => [circle("c", [0, 0], r1), circle("i", [0, 0], r2)];
  q.add(
    {
      key: "shank",
      name: `Bağlama sapı Ø${sD}, delikli`,
      mat: STEEL,
      text: "C45",
      std: `ISO 10242 ${sD}`,
      build: (m) => {
        const b = m.add("body", "extrude", "Bağlama sapı", {
          sketch: m.sketch("sk", "Sap taslağı", YZ, tube(sD / 2, rod / 2 + 0.25)),
          op: "new",
          h: sl1,
        });
        m.add("thread", "extrude", "Sap dişi", {
          sketch: m.sketch("tsk", "Sap dişi taslağı", YZ, tube((sM * 0.94) / 2, rod / 2 + 0.25)),
          op: "add",
          h: +Math.min(sl4 - sl1, t2 - well - 0.5).toFixed(2),
          flip: 1,
          target: b,
        });
      },
    },
    upwards([at0.x, at0.y, z.end]),
  );
  const rodL = roundUp(z.end + sl1 + 25 - z.top - Te, 5);
  q.add(
    cylPart("rod", `Düşürücü çubuk Ø${rod}×${rodL}`, rod, rodL, { mat: STEEL, text: "42CrMo4, ıslah edilmiş" }),
    upwards([at0.x, at0.y, z.top + Te]),
  );

  // ---------- pillars, screws, pins ----------
  const long = Math.floor((z.end - 6) / 5) * 5;
  const foot = Math.max(2, Math.min(5, z.end - long - 2));
  posts.forEach((p, i) => {
    const u = bush(p.d);
    q.add(
      cylPart(`post${i + 1}`, `Kılavuz sütun Ø${p.d}×${long}`, p.d, long, {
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
  const b1 = fitting(t1 - capH - 1, a1 - 1);
  const b2 = fitting(t2 - capH - 1 + tb + a, Math.min(h - 2, 2 * ds));
  const p1 = pins(t1 + a1 - 2);
  const p2 = pins(t2 + tb + a + h - 2);
  q.add(capScrew("boltl", ds, b1, o.CAPS), ...xy(four).map(([x, y]) => upwards([x, y, capH + 1])));
  q.add(
    b1 === b2 ? q.parts.find((p) => p.key === "boltl") : capScrew("boltu", ds, b2, o.CAPS),
    ...xy(upper).map(([x, y]) => downwards([x, y, z.end - capH - 1])),
  );
  q.add(pin("pinl", ds, p1), ...xy(dowels).map(([x, y]) => upwards([x, y, t1 + a1 - 1 - p1])));
  q.add(
    p1 === p2 ? q.parts.find((p) => p.key === "pinl") : pin("pinu", ds, p2),
    ...xy(dowels).map(([x, y]) => downwards([x, y, z.end - 1])),
  );
  if (grips.length)
    q.add(
      capScrew("boltp", tie, fitting(t1 - tieCap, deep - 1), TIE),
      ...xy(grips).map(([x, y]) => upwards([x, y, tieCap])),
    );

  const whole = [
    "stop",
    "guide",
    "shoulder",
    "kick",
    "rod",
    "boltl",
    "boltu",
    "boltp",
    "pinl",
    "pinu",
    "post1",
    "post2",
    ...q.parts.map((p) => p.key).filter((k) => /^(pierce|form)/.test(k)),
  ];
  const tallest = z.top + Te + rodL;
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-Xs, 0], b: [Xs, 0], side: -1 },
      { v: "front", k: "v", a: [-Xs, 0], b: [-Xs, z.end], side: -1 },
      { v: "left", k: "h", a: [-Ys, 0], b: [Ys, 0], side: -1 },
      { v: "front", k: "h", a: [cop[0], tallest], b: [Xs, z.end], side: 1 },
    ],
    notes: [
      "Kalıp kapalı konumda gösterildi; parça itilmeden önce üst kalıptadır",
      `Kesme boşluğu bir yanda ${f3(Sp)} mm`,
      "Besleme yönü soldan sağa",
      `Presin düşürücüsü çubuğu ${f3(Te)} mm aşağı itecek biçimde ayarlanır`,
      "Parça basınçlı hava ya da eğik presle uzaklaştırılır",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Kesme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Bant / adım", `${f3(B)} × ${f3(S)} / ${f3(step)} mm`],
    ],
  });
  return q;
}
