// The parts of a bending die and where they stand, from the answer of diebend.js. The die is shown closed, with the bent part in it.
// The bend runs along Y at x = 0 (U dies: the middle between the two bends); Z is up, z = 0 is the underside of the lower shoe.
import { asmSpec, place, set } from "./machasm";
import { circle, line, outline } from "./machmodel";
import { CAPS } from "./diecalc";
import { capScrew, downwards, pin, sinkRound, turned, upwards } from "./diemodel";
import { FRONT, GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, geoTol, platePart, rounded } from "./machparts";
import { roundUp } from "./machfields";
import { entities } from "./dieshape";
import { padEnds, padWide } from "./diebend";

const PI = Math.PI;
const STEEL = "Çelik";
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const half = (o) => place(o, [-1, 0, 0], [0, -1, 0]);
const PEG = 8;
const stem = (p) => +Math.min(12, p.d - 0.1).toFixed(2); // a peg that holds the sheet by a hole: how deep it sits in the pad, its shank
export const BOLTS = [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150];
export const PINS = [16, 20, 24, 28, 32, 36, 40, 45, 50, 55, 60, 70, 80, 90, 100, 120, 140, 160];
const HARD = "Sertleştirme sonrası çalışan yüzeyler taşlanıp parlatılacak";

// ---------- a block with one section along Y ----------
// prof: corners [x, z, r] of the section; y: [from, to]; holes: [{ x, y, d, z: where it starts, h: how far up it goes, fit, text }]
// low: the lowest point where a rounding cuts the lowest corner off
// The front view shows the section, the top view where the holes are, the left one the length
export function blockPart({
  key,
  name,
  text,
  prof,
  y: [y0, y1],
  holes = [],
  notes = [],
  dims = [],
  tols = [],
  rough = [],
  cutY,
  extra,
  hidden = true,
  hard,
  low,
}) {
  const xs = prof.map((p) => p[0]);
  const zs = prof.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = low ?? Math.min(...zs);
  const z1 = Math.max(...zs);
  const sizes = new Map();
  const seen = [new Set(), new Set()];
  const at = [];
  for (const h of holes) {
    [h.x, h.y].forEach((q, i) => {
      const s = q.toFixed(3);
      const a = [x0, y0];
      if (!seen[i].has(s)) {
        seen[i].add(s);
        at.push({ v: "top", k: i ? "v" : "h", a, b: [h.x, h.y], side: i ? 1 : -1, tol: h.fit ? "±0,02" : undefined });
      }
    });
    const s = `${h.d}${h.fit || ""}${h.text || ""}`;
    sizes.set(s, [...(sizes.get(s) || []), h]);
  }
  let j = 0;
  for (const L of sizes.values())
    if (!L[0].quiet)
      at.push({
        v: "top",
        k: "dia",
        c: [L[0].x, L[0].y],
        r: L[0].d / 2,
        ang: [130, 50, 230, 310][j++ % 4],
        pre: L.length > 1 ? `${L.length}×` : "",
        tol: L[0].fit,
        text: L[0].text,
      });
  return {
    key,
    name,
    mat: STEEL,
    text,
    build: (m) => {
      const b = m.add("body", "extrude", name, {
        sketch: m.sketch("sk", `${name} kesiti`, { std: "XZ", d: -y1 }, outline(rounded(prof))),
        op: "new",
        h: neat(y1 - y0),
      });
      extra?.(m, b);
      const G = new Map();
      holes.forEach((h) => {
        const s = `${h.z}|${h.h}|${h.label || "Delik"}`;
        G.set(s, [...(G.get(s) || []), h]);
      });
      let i = 0;
      for (const [s, L] of G) sinkRound(m, b, `h${i++}`, s.split("|")[2], L, L[0].z, L[0].h);
    },
    spec: {
      views: [
        { ...FRONT, ...(cutY != null ? { cut: [0, cutY, 0] } : {}), hidden: false },
        { ...TOP, hidden },
        { ...LEFT, hidden: true },
      ],
      datums: [{ v: "front", p: [x0 + (x1 - x0) * 0.25, z0], dir: [0, -1], letter: "A" }],
      tols,
      rough,
      cuts: [],
      thin: [],
      radii: [],
      dims: [
        { v: "front", k: "h", a: [x0, z0], b: [x1, z0], side: -1 },
        { v: "front", k: "v", a: [x0, z0], b: [x0, z1], side: -1, tol: "±0,05" },
        { v: "top", k: "v", a: [x0, y0], b: [x0, y1], side: -1 },
        ...at,
        ...dims,
      ],
      notes: [...GENERAL, ...(hard ? [`Sertleştirme: ${hard}`, HARD] : []), ...notes],
    },
  };
}

// Places along Y for the screws of a long block, the pins further out
export const spread = (Y, first, most = 130) => {
  const n = Math.max(2, Math.ceil((2 * (Y - first)) / most) + 1);
  return Array.from({ length: n }, (_, i) => +(-(Y - first) + (2 * (Y - first) * i) / (n - 1)).toFixed(2));
};

export function dieBend(o) {
  const { U, S, g, ds, dp, capP, t1, t2, tb, Lp, Hp, wp, X, Y, low, F, pinD } = o;
  const pillar = o.guide === "pillar";
  const q = set(o.one ? "L bükme kalıbı" : U ? "U bükme kalıbı" : "V bükme kalıbı");
  const [capD, capH] = o.CAP;
  const Yp = Lp / 2;
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const z = { die: t1, punch: t1 + low };
  z.back = z.punch + Hp;
  z.top = z.back + tb;
  z.end = z.top + t2;
  const top = U ? o.H : g.T;
  const tap = (d) => +(0.85 * d).toFixed(2);
  const into = 2.2 * ds;
  const drive = 2 * ds;
  const lower = [];
  const pinsAt = []; // lower: screws that come up through the shoe, pinsAt: its pins
  const locate = o.pins.map(([x, y]) => ({ x, y }));
  const long1 = PINS.find((l) => l >= 12 + o.up) || 40;
  const stand = long1 - o.up + 0.5;
  const gauge = (L) =>
    L.map((p) => ({ ...p, d: pinD, fit: "H7", z: top - stand, h: stand, label: "Dayama pimi deliği" }));
  const fasten = (sx, sy) => [...sx.flatMap((x) => sy.map((y) => ({ x, y })))];
  const tapped = (L) =>
    L.map((p) => ({
      ...p,
      d: tap(ds),
      text: `M${ds}, derinlik ${f3(into - 2)}`,
      z: 0,
      h: into,
      label: "Bağlama dişi",
    }));
  const dowel = (L) => L.map((p) => ({ ...p, d: ds, fit: "H7", z: 0, h: drive, label: "Pim deliği" }));

  // ---------- lower half ----------
  if (!U) {
    const { Xd, T, W, rm, rg, apex, be, deep } = g;
    const sx = Xd - ds - 4;
    const scr = fasten([-sx, sx], spread(Yp, 12));
    const dow = [
      { x: -sx, y: -Yp + 12 + 2.4 * ds },
      { x: sx, y: Yp - 12 - 2.4 * ds },
    ];
    lower.push(...scr);
    pinsAt.push(...dow);
    q.add(
      blockPart({
        key: "die",
        name: "V kalıp gövdesi",
        text: steel,
        hard,
        y: [-Yp, Yp],
        prof: [
          [-Xd, 0],
          [Xd, 0],
          [Xd, T],
          [W / 2, T, rm],
          [0, T - apex, rg],
          [-W / 2, T, rm],
          [-Xd, T],
        ],
        holes: [...tapped(scr), ...dowel(dow), ...gauge(locate)],
        dims: [
          { v: "front", k: "h", a: [-W / 2, T], b: [W / 2, T], side: 1, text: f3(W) },
          { v: "front", k: "v", a: [0, T - deep], b: [Xd, T], side: 1, tol: "±0,05" },
        ],
        tols: [{ v: "front", p: [-Xd * 0.98, T], dir: [0, 1], rows: [row("∥", geoTol(2 * Yp, 7), "A")] }],
        rough: [{ v: "front", p: [W * 0.2, T - apex + (W * 0.2) / Math.tan(g.h)], a: "Ra 0,8", inside: 1 }],
        notes: [
          `V açısı ${f3(be)}° ±0,1°, kanal ortalı`,
          `Ağız yarıçapı R${f3(rm)}, dip yarıçapı R${f3(rg)}`,
          "Ağız yarıçapları iki yanda eşit ve parlak",
        ],
      }),
      place([0, 0, z.die]),
    );
  } else {
    const { H, Tj, te, tp, hs, T2 } = o;
    const { xo, rm } = g;
    const Yj = Yp + 0.5;
    const sx = Tj / 2;
    const sy = spread(Yj, 13);
    const dy = Yj - 13 - 2.4 * ds;
    const jaw = sy.map((y) => ({ x: sx, y }));
    const jd = [
      { x: sx, y: -dy },
      { x: sx, y: dy },
    ];
    const right = locate.filter((p) => p.x > 0);
    const left = locate.filter((p) => p.x < 0);
    // the two jaws differ only by the pins that stand on them
    const jawPart = (key, name, L, T = 0) =>
      blockPart({
        key,
        name,
        text: steel,
        hard,
        y: [-Yj, Yj],
        prof: [
          [Tj, 0],
          [Tj, H + T],
          [0, H + T, T ? 3 : rm],
          ...(!T && g.foot
            ? [
                [0, tp + g.foot + 0.05],
                [S - g.Z, tp + g.foot + 0.05],
                [S - g.Z, tp, g.foot],
                [S - g.Z - g.foot - 0.05, tp],
                [S - g.Z - g.foot - 0.05, 0],
              ]
            : [[0, 0]]),
        ],
        holes: [...tapped(jaw), ...dowel(jd), ...gauge(L)],
        tols: [{ v: "front", p: [0, H * 0.45], dir: [-1, 0], rows: [row("⊥", geoTol(H, 6), "A")] }],
        rough: [{ v: "front", p: [0, H * 0.7], dir: [-1, 0], a: "Ra 0,4" }],
        notes: [
          ...(!T && g.foot ? [`Dipteki oyuk R${f3(g.foot)}, sacın ucunu 90° biçimlendirir; parlak`] : []),
          T
            ? "Zımba bu yüze yaslanarak iner; yüz yağ kanallı ve parlak"
            : `Büküm kenarı yarıçapı R${f3(rm)}, ${o.one ? "" : "iki çenede eşit ve "}parlak`,
        ],
      });
    q.add(
      jawPart(
        "jawr",
        o.one ? "Bükme çenesi" : "Bükme çenesi, sağ",
        right.map((p) => ({ x: +(p.x - xo).toFixed(3), y: p.y })),
      ),
      place([xo, 0, z.die]),
    );
    q.add(
      jawPart(
        "jawl",
        o.one ? "Karşı dayama" : "Bükme çenesi, sol",
        left.map((p) => ({ x: +(-p.x - xo).toFixed(3), y: -p.y })),
        o.heel,
      ),
      half([-xo, 0, z.die]),
    );
    lower.push(...[1, -1].flatMap((i) => jaw.map((p) => ({ x: i * (xo + p.x), y: i * p.y }))));
    pinsAt.push(...[1, -1].flatMap((i) => jd.map((p) => ({ x: i * (xo + p.x), y: i * p.y }))));
    // end plates: they close the well and hold the pad down by its shoulders
    const lip = 8.5;
    const my = (lip + te) / 2;
    const Xe = xo + Tj;
    const ex = [-(Xe - 14), Xe - 14];
    const es = ex.map((x) => ({ x, y: my }));
    const ed = ex.map((x) => ({ x: x - Math.sign(x) * 2.4 * ds, y: my }));
    const room = roundUp(hs + T2, 0.1);
    q.add(
      blockPart({
        key: "cheek",
        name: "Yan kapak",
        text: "C45",
        y: [0, te],
        cutY: null,
        prof: [
          [-Xe, 0],
          [Xe, 0],
          [Xe, H],
          [-Xe, H],
        ],
        holes: [...tapped(es), ...dowel(ed)],
        extra: (m, b) =>
          m.add("lip", "extrude", "Karşı baskı omuz yuvası", {
            sketch: m.sketch(
              "lipsk",
              "Omuz yuvası taslağı",
              { std: "XY", d: 0 },
              outline(rounded(box4(-xo - 0.5, 0, xo + 0.5, lip))),
            ),
            op: "cut",
            h: neat(room),
            flip: 1,
            target: b,
          }),
        dims: [
          { v: "front", k: "h", a: [-xo - 0.5, room], b: [xo + 0.5, room], side: 1 },
          { v: "front", k: "v", a: [xo + 0.5, 0], b: [xo + 0.5, room], side: 1, tol: "+0,1/0" },
          { v: "left", k: "h", a: [-lip, 0], b: [0, 0], side: -1 },
        ],
        notes: [
          "Omuz yuvası karşı baskı parçasının kalkışını sınırlar; parça açık kalıpta çene yüzeyinden 0,2 mm yukarıda durmalı",
        ],
      }),
      place([0, Yj, z.die]),
      half([0, -Yj, z.die]),
    );
    lower.push(...es.map((p) => ({ x: p.x, y: Yj + p.y })), ...es.map((p) => ({ x: -p.x, y: -Yj - p.y })));
    pinsAt.push(...ed.map((p) => ({ x: p.x, y: Yj + p.y })), ...ed.map((p) => ({ x: -p.x, y: -Yj - p.y })));
    // the pad, down on the shoe
    const [pl, pr] = padEnds(g);
    const wide = xo - 0.02;
    const long = Yp + 8;
    const spots = padSpots(o);
    const sd = o.pad ? o.pad.D : 0;
    q.add(
      blockPart({
        key: "pad",
        name: "Karşı baskı parçası",
        text: `${toolName}, 56 HRC`,
        hard: "56 HRC",
        y: [-long, long],
        prof: [
          [pl, 0],
          [pr, 0],
          [pr, tp],
          [pl, tp],
        ],
        holes: [
          ...(spots.length && o.pad
            ? spots.map((p) => ({
                ...p,
                d: sd + 0.5,
                z: 0,
                h: neat(o.pad.len - o.ps),
                text: `Ø${f3(sd + 0.5)}, derinlik ${f3(o.pad.len - o.ps)}`,
                label: "Yay yuvası",
              }))
            : []),
          ...o.pegs.map((p) => ({
            x: p.x,
            y: p.y,
            d: stem(p),
            fit: "H7",
            z: tp - PEG,
            h: PEG,
            label: "Merkezleme pimi deliği",
          })),
        ],
        extra: (m, b) =>
          m.add("step", "extrude", "Omuzlar", {
            sketch: m.sketch(
              "stepsk",
              "Omuz taslağı",
              { std: "XY", d: hs },
              [-1, 1].flatMap((i) =>
                outline(
                  rounded(i < 0 ? box4(-wide - 1, -long - 1, wide + 1, -Yp) : box4(-wide - 1, Yp, wide + 1, long + 1)),
                  `s${i + 1}_`,
                ),
              ),
            ),
            op: "cut",
            h: tp - hs + 1,
            flip: 1,
            target: b,
          }),
        dims: [
          { v: "left", k: "h", a: [-Yp, tp], b: [Yp, tp], side: 1, tol: "-0,1/-0,2" },
          { v: "left", k: "v", a: [long, 0], b: [long, hs], side: 1, tol: "0/-0,1" },
        ],
        tols: [{ v: "front", p: [0, tp], dir: [0, 1], rows: [row("∥", geoTol(2 * Yp, 6), "A")] }],
        rough: [{ v: "front", p: [pr * 0.6, tp], dir: [0, 1], a: "Ra 0,8" }],
        notes: ["Çeneler arasında kaygın alıştırılacak"],
      }),
      place([0, 0, z.die]),
    );
    new Map(o.pegs.map((p) => [p.d, p])).forEach((p, d) => {
      const n = q.parts.filter((w) => w.key.startsWith("peg")).length + 1;
      q.add(
        turned({
          key: `peg${n}`,
          name: `Merkezleme pimi Ø${f3(d - 0.1)}`,
          text: "1.2842, 58 HRC",
          grip: 0,
          tip: 1,
          notes: ["Karşı baskı parçasına çakılır, sacı bükme boyunca tutar", "Üst kenar yuvarlatılıp parlatılacak"],
          S: [
            { L: PEG, d: stem(p), fit: "m6" },
            { L: neat(S + 3), d: neat(d - 0.1), dia: `Ø${f3(d - 0.1)}`, fit: "h8" },
          ],
        }),
        ...o.pegs.filter((w) => w.d === d).map((w) => upwards([w.x, w.y, z.die + tp - PEG])),
      );
    });
    if (o.pad)
      q.add(
        cylPart("spring", `Kalıp yayı Ø${f3(sd)}×${o.pad.L0}`, sd, neat(o.pad.len), {
          di: o.pad.rod,
          mat: STEEL,
          text: "Yay çeliği, hafif yük",
          std: "ISO 10243",
        }),
        ...spots.map((p) => upwards([p.x, p.y, t1 - o.ps])),
      );
    else {
      const L = roundUp(t1 + T2 + 5, 1);
      const d = cushion(o);
      q.add(
        cylPart("cushion", `İtici pim Ø${d}×${L}`, d, L, {
          mat: STEEL,
          text: "1.2842, 56 HRC",
          std: "Pres yastığına göre",
        }),
        ...spots.map((p) => upwards([p.x, p.y, t1 - L])),
      );
    }
  }
  if (locate.length)
    q.add(pin("gauge", pinD, long1), ...locate.map((p) => upwards([p.x, p.y, z.die + top - (long1 - o.up)])));
  // ---------- shoes ----------
  const [d1, d2] = o.post;
  const D = (d) => roundUp(1.38 * d, 1);
  const Dm = D(d2);
  const yp = Y + Dm / 2 + 6;
  const xp = Math.max(0, X - Dm / 2);
  const posts = pillar
    ? [
        { x: -xp, y: -yp, d: d1 },
        { x: xp, y: yp, d: d2 },
      ]
    : [];
  const Xs = roundUp(Math.max(X + (pillar ? 10 : 30), xp + Dm / 2 + 10), 5);
  const Ys = pillar ? roundUp(yp + Dm / 2 + 10, 5) : roundUp(Y + 10, 5);
  const shoe = box4(-Xs, -Ys, Xs, Ys, 8);
  const head = capH + 1;
  const capText = (d, D2, h) => `Ø${d + 1}, havşa Ø${D2 + 2} derinlik ${h}`;
  const wells = U ? padSpots(o) : [];
  const well = U
    ? o.pad
      ? { d: o.pad.D + 0.5, text: `Ø${f3(o.pad.D + 0.5)}, üstten derinlik ${f3(o.ps)}` }
      : { d: cushion(o) + 0.5 }
    : null;
  q.add(
    platePart({
      key: "bottom",
      name: "Kalıp altlığı",
      t: t1,
      P: shoe,
      cutX: lower[0].x,
      holes: [
        ...lower.map((p) => ({ ...p, d: ds + 1, text: capText(ds, capD, head) })),
        ...pinsAt.map((p) => ({ ...p, d: ds, fit: "H7" })),
        ...posts.map((p) => ({ ...p, fit: "R7" })),
        ...(U && !o.pad ? wells.map((p) => ({ ...p, ...well })) : []),
      ],
      notes: [
        "Cıvata havşaları alt yüzde",
        "Pim delikleri üstteki parçalarla birlikte delinip raybalanacak",
        ...(U && o.pad ? [`Yay yuvaları üst yüzde: ${wells.length} × ${well.text}`] : []),
      ],
      dims:
        U && o.pad
          ? wells
              .slice(0, 1)
              .map((p) => ({
                v: "front",
                k: "dia",
                c: [p.x, p.y],
                r: well.d / 2,
                ang: 230,
                pre: `${wells.length}×`,
                text: well.text,
              }))
              .concat(
                [0, 1].flatMap((i) =>
                  [...new Set(wells.map((p) => (i ? p.y : p.x)))].map((q) => ({
                    v: "front",
                    k: i ? "v" : "h",
                    a: [-Xs, -Ys],
                    b: i ? [wells[0].x, q] : [q, wells[0].y],
                    side: i ? 1 : -1,
                  })),
                ),
              )
          : [],
      extra: (m, b) => {
        sinkRound(
          m,
          b,
          "caps",
          "Cıvata havşaları",
          lower.map((p) => ({ ...p, d: capD + 2 })),
          0,
          head,
        );
        if (U && o.pad)
          sinkRound(
            m,
            b,
            "wells",
            "Yay yuvaları",
            wells.map((p) => ({ ...p, d: well.d })),
            neat(t1 - o.ps),
            neat(o.ps),
          );
      },
    }),
    place([0, 0, 0]),
  );
  // ---------- punch ----------
  const rows2 = wp >= 70 ? [-(wp / 2 - 2 * dp), wp / 2 - 2 * dp] : [0];
  const sy = spread(Yp, Yp - Math.max(o.a, Yp - 10 - 2.6 * dp));
  const scr = fasten(rows2, sy);
  const dow = [
    { x: rows2[0], y: -(Yp - 10) },
    { x: rows2.at(-1), y: Yp - 10 },
  ];
  const free = eject(o);
  const holes = [
    ...scr.map((p) => ({
      ...p,
      d: tap(dp),
      text: `M${dp}, derinlik ${f3(2 * dp)}`,
      z: neat(Hp - 2.2 * dp),
      h: neat(2.2 * dp),
      label: "Bağlama dişi",
    })),
    ...dow.map((p) => ({ ...p, d: dp, fit: "H7", z: neat(Hp - 2 * dp), h: 2 * dp, label: "Pim deliği" })),
    ...(free
      ? free.at.flatMap((y) => [
          { x: 0, y, d: free.d + 0.5, z: -1, h: neat(Hp + 1), label: "Düşürme pimi deliği" },
          {
            x: 0,
            y,
            d: free.D + 0.5,
            z: neat(free.seat),
            h: neat(Hp - free.seat),
            text: `Ø${f3(free.D + 0.5)}, derinlik ${f3(Hp - free.seat)}`,
            label: "Düşürme pimi yayı yuvası",
          },
        ])
      : []),
    ...o.pegs.map((p) => ({
      x: p.x,
      y: p.y,
      d: neat(p.d + 0.5),
      z: 0,
      h: neat(S + 6),
      text: `Ø${f3(p.d + 0.5)}, alttan derinlik ${f3(S + 6)}`,
      label: "Merkezleme pimi boşluğu",
    })),
  ];
  const h2 = U ? g.w / 2 : wp / 2;
  const hb = U ? g.back : h2;
  const wedge = U ? null : g.r1 / Math.sin(g.h) - g.r1;
  const zs = U ? 0 : h2 / Math.tan(g.h) - wedge;
  const zt = U ? Math.min(Hp - 5, g.K + g.rm + 5) : 0;
  const lean = U ? neat(zt * Math.tan(g.da)) : 0;
  q.add(
    blockPart({
      key: "punch",
      name: "Bükme zımbası",
      low: 0,
      text: steel,
      hard,
      y: [-Yp, Yp],
      hidden: false,
      prof: o.one
        ? [
            [-hb, 0, 1],
            [h2, 0, g.r1],
            [h2 - lean, zt],
            [h2 - lean, Hp],
            [-hb, Hp],
          ]
        : U
          ? [
              [-h2, 0, g.r1],
              [h2, 0, g.r1],
              [h2 - lean, zt],
              [h2 - lean, Hp],
              [-h2 + lean, Hp],
              [-h2 + lean, zt],
            ]
          : [
              [0, -wedge, g.r1],
              [h2, zs],
              [h2, Hp],
              [-h2, Hp],
              [-h2, zs],
            ],
      holes,
      dims: U
        ? [{ v: "front", k: "h", a: [-hb + (o.one ? 0 : lean), Hp], b: [h2 - lean, Hp], side: 1 }]
        : [{ v: "front", k: "v", a: [h2, 0], b: [h2, zs], side: 1 }],
      tols: [
        {
          v: "front",
          p: [U ? 0 : h2, U ? 0 : zs + (Hp - zs) * 0.6],
          dir: U ? [0, -1] : [1, 0],
          rows: [row(U ? "∥" : "⊥", geoTol(U ? 2 * Yp : Hp, 6), "A")],
        },
      ],
      rough: [
        {
          v: "front",
          p: U ? [h2 * 0.4, 0] : [h2 * 0.5, (h2 * 0.5) / Math.tan(g.h) - wedge],
          dir: U ? [0, -1] : [0.7, -0.7],
          a: "Ra 0,4",
        },
      ],
      notes: o.one
        ? [
            `Büküm köşesi yarıçapı R${f3(g.r1)}`,
            `Büküm yanı alttan yukarı ${f3((g.da * 180) / PI)}° içeri eğimli (geri yaylanma payı); öbür yan karşı dayamaya alıştırılacak`,
          ]
        : U
          ? [
              `Köşe yarıçapları R${f3(g.r1)}`,
              `Yanlar alttan yukarı ${f3((g.da * 180) / PI)}° içeri eğimli (geri yaylanma payı)`,
            ]
          : [`Uç açısı ${f3(g.be)}° ±0,1°, uç yarıçapı R${f3(g.r1)}`],
    }),
    place([0, 0, z.punch]),
  );
  const spec = q.parts.at(-1).spec;
  spec.datums = [{ v: "front", p: [-h2 * 0.5, Hp], dir: [0, 1], letter: "A" }];
  if (free) {
    const L = neat(free.seat + 5 - free.lift);
    q.add(
      {
        key: "eject",
        name: `Düşürme pimi Ø${free.d}`,
        mat: STEEL,
        text: "1.2842, 56 HRC",
        build: (m) => {
          const b = m.add("body", "extrude", "Düşürme pimi", {
            sketch: m.sketch("sk", "Pim taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], free.d / 2)]),
            op: "new",
            h: L,
          });
          m.add("head", "extrude", "Pim başı", {
            sketch: m.sketch("hsk", "Baş taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], free.D / 2)]),
            op: "add",
            h: 4,
            flip: 1,
            target: b,
          });
        },
        spec: {
          views: [{ ...FRONT, hidden: false }],
          dims: [
            { v: "front", k: "h", a: [0, -free.d / 2], b: [L, -free.d / 2], side: -1, tol: "±0,05" },
            { v: "front", k: "h", a: [-4, free.D / 2], b: [0, free.D / 2], side: 1 },
            { v: "front", k: "v", a: [L, -free.d / 2], b: [L, free.d / 2], side: 1, pre: "Ø", tol: "f7" },
            { v: "front", k: "v", a: [-4, -free.D / 2], b: [-4, free.D / 2], side: -1, pre: "Ø" },
          ],
          datums: [],
          tols: [],
          rough: [{ v: "front", p: [L * 0.6, free.d / 2], a: "Ra 0,8" }],
          cuts: [],
          thin: [],
          notes: [
            ...GENERAL,
            "Kalıp açılınca uç, zımbadan 5 mm dışarı çıkar ve parçayı düşürür",
            "Sertleştirme: 56 HRC",
          ],
        },
      },
      ...free.at.map((y) => downwards([0, y, z.punch + free.seat + 5])),
    );
    q.add(
      cylPart("kick", `Düşürme yayı Ø${free.D}×25`, free.D, 18, {
        di: free.D / 2,
        mat: STEEL,
        text: "Yay çeliği, hafif yük",
        std: "ISO 10243",
      }),
      ...free.at.map((y) => upwards([0, y, z.punch + free.seat + 9])),
    );
  }
  // ---------- upper half ----------
  const above = [...scr.map((p) => ({ ...p, d: dp + 1 })), ...dow.map((p) => ({ ...p, d: dp, fit: "H7" }))];
  const [sd, , sth, sl1, , sl4] = o.shank;
  const sM = +sth.slice(1).split("×")[0];
  const capText2 = capText(dp, capP[0], capP[1] + 1);
  const bush = (d) => ({ D: D(d), L: roundUp(1.6 * d, 5) });
  q.add(
    platePart({
      key: "backing",
      name: "Baskı plakası",
      mat: STEEL,
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P: box4(o.one ? -hb : -h2 + lean, -Yp, h2 - lean, Yp),
      holes: above,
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
      cutX: 0,
      holes: [
        ...scr.map((p) => ({ ...p, d: dp + 1, text: capText2 })),
        ...dow.map((p) => ({ ...p, d: dp, fit: "H7" })),
        { x: 0, y: 0, d: +(sM * 0.94).toFixed(2), text: sth },
        ...posts.map((p) => ({ x: p.x, y: p.y, d: D(p.d), fit: "H7" })),
      ],
      notes: ["Bağlama sapı bükme kuvvetinin merkezinde", "Pim delikleri zımba ile birlikte delinip raybalanacak"],
      extra: (m, b) =>
        sinkRound(
          m,
          b,
          "caps",
          "Cıvata havşaları",
          scr.map((p) => ({ ...p, d: capP[0] + 2 })),
          t2 - capP[1] - 1,
          capP[1] + 1,
        ),
    }),
    place([0, 0, z.top]),
  );
  q.add(
    {
      key: "shank",
      name: `Bağlama sapı Ø${sd}`,
      mat: STEEL,
      text: "C45",
      std: `ISO 10242 ${sd}`,
      build: (m) => {
        const b = m.add("body", "extrude", "Bağlama sapı", {
          sketch: m.sketch("sk", "Sap taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], sd / 2)]),
          op: "new",
          h: sl1,
        });
        m.add("thread", "extrude", "Sap dişi", {
          sketch: m.sketch("tsk", "Sap dişi taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], (sM * 0.94) / 2)]),
          op: "add",
          h: Math.min(sl4 - sl1, t2),
          flip: 1,
          target: b,
        });
      },
    },
    upwards([0, 0, z.end]),
  );

  // ---------- the part, bent as far as the die bends it ----------
  const k = 0.44;
  const turnBy = U ? 90 : g.al / g.K;
  const a = (turnBy * PI) / 180;
  const r1 = g.r1;
  const bow = a * (r1 + k * S);
  const at = U ? (o.one ? [1] : [-1, 1]).map((i) => (i * (g.w - 2 * r1 + bow)) / 2 - (g.foot ? 0.02 : 0)) : [0];
  const bx = o.loops[0];
  const far = Math.max(...F.map((f) => f.y1)) + 5;
  const near = Math.min(...F.map((f) => f.y0)) - 5;
  const stay = U ? [0, 0, S] : [-bow / 2 - 0.5, (F[0].y0 + F[0].y1) / 2, S];
  q.add(
    {
      key: "part",
      name: "Bükülen parça",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Ürün",
      build: (m, ref) => {
        m.add("body", "extrude", "Açınım", {
          sketch: m.sketch(
            "sk",
            "Açınım taslağı",
            { std: "XY", d: 0 },
            [bx, ...o.loops.slice(1)].flatMap((L, i) => entities(L, `l${i}_`)),
          ),
          op: "new",
          h: S,
        });
        m.add("bend", "smbend", "Büküm", {
          sketch: m.sketch(
            "bsk",
            "Büküm çizgileri",
            { std: "XY", d: S },
            at.map((x, i) => line(`b${i}`, [neat(x), near], [neat(x), far])),
          ),
          face: { f: `${ref("body")}/end` },
          fix: stay.map(neat),
          angle: neat(turnBy),
          r: neat(r1),
          k,
          pos: "mid",
        });
      },
    },
    U
      ? place([0, 0, z.punch - S])
      : (() => {
          const t = a / 2;
          const C = [0, z.punch + r1];
          const c = Math.cos(t);
          const s = Math.sin(t);
          const p = [-bow / 2, S + r1];
          return place(
            [C[0] - (c * p[0] + s * p[1]), 0, C[1] - (-s * p[0] + c * p[1])],
            [c, 0, -s],
            [0, 1, 0],
            [s, 0, c],
          );
        })(),
  );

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
  const fitting = (from, most) => BOLTS.filter((x) => x <= from + most).at(-1);
  const pins = (r) => PINS.filter((x) => x <= r).at(-1);
  const xy = (L) => L.map((p) => [p.x, p.y]);
  const b1 = fitting(t1 - head, into - 2);
  const p1 = pins(t1 + drive - 2);
  const up2 = t2 - capP[1] - 1 + tb;
  const b2 = fitting(up2, 2 * dp);
  const p2 = pins(t2 + tb + 2 * dp - 2);
  q.add(capScrew("boltl", ds, b1, CAPS[ds]), ...xy(lower).map(([x, y]) => upwards([x, y, head])));
  q.add(pin("pinl", ds, p1), ...xy(pinsAt).map(([x, y]) => upwards([x, y, t1 + drive - 1 - p1])));
  const same = dp === ds;
  q.add(
    same && b1 === b2 ? q.parts.find((p) => p.key === "boltl") : capScrew("boltu", dp, b2, capP),
    ...xy(scr).map(([x, y]) => downwards([x, y, z.end - capP[1] - 1])),
  );
  q.add(
    same && p1 === p2 ? q.parts.find((p) => p.key === "pinl") : pin("pinu", dp, p2),
    ...xy(dow).map(([x, y]) => downwards([x, y, z.back - 2 * dp + 1 + p2])),
  );

  const whole = [
    "boltl",
    "boltu",
    "pinl",
    "pinu",
    "shank",
    "post1",
    "post2",
    "gauge",
    "eject",
    "cushion",
    ...q.parts.map((p) => p.key).filter((k) => /^peg/.test(k)),
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-Xs, 0], b: [Xs, 0], side: -1 },
      { v: "front", k: "v", a: [-Xs, 0], b: [-Xs, z.end], side: -1 },
      { v: "left", k: "h", a: [-Ys, 0], b: [Ys, 0], side: -1 },
      { v: "front", k: "v", a: [sd / 2, z.end], b: [sd / 2, z.end + sl1], side: 1 },
    ],
    notes: [
      "Kalıp kapalı konumda, parça bükülmüş olarak gösterildi",
      ...(U
        ? [`Sac boşluğu bir yanda ${f3(g.Z)} mm, karşı baskı ${f3(Math.round(g.Pz / 100) / 10)} kN`]
        : [`V açısı ${f3(g.be)}°, ağız ${f3(g.W)} mm`]),
      "Açınım dayama pimlerinin arasına, büküm yukarı gelecek biçimde konur",
      ...(pillar
        ? ["Sütun çapları farklıdır; üstlük ters takılamaz"]
        : ["Kalıbı prese bağlarken zımba ile kalıp ortalanacak"]),
    ],
    table: [
      ["Son bükme kuvveti", `${f3(Math.round(o.Pe / 100) / 10)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Bükme yolu", `${f3(Math.round(o.stroke * 10) / 10)} mm`],
    ],
  });
  return q;
}
// Where the springs or the pins under the pad stand
const cushion = (o) => (padWide(o.g) >= 26 ? 12 : 8);
function padSpots(o) {
  const [a, b] = padEnds(o.g);
  const xo = (b - a) / 2;
  const mid = (a + b) / 2;
  const even = (n, room) =>
    Array.from({ length: n }, (_, i) => (n > 1 ? +(-room / 2 + (room * i) / (n - 1)).toFixed(2) : 0));
  const [nx, ny, d] = o.pad ? [o.pad.nx, o.pad.ny, o.pad.D] : [2 * xo >= 60 ? 2 : 1, 2, cushion(o)];
  return even(nx, 2 * xo - 6 - d).flatMap((x) => even(ny, o.Lp - 12 - d).map((y) => ({ x: +(x + mid).toFixed(2), y })));
}
// The spring loaded pins that push the part off the punch: seat of the head when out, and how far the end stays back from the tip of a V
function eject(o) {
  if (!o.eject) return null;
  const { g } = o;
  const d = o.wp >= 22 ? 6 : 4;
  const D = o.wp >= 22 ? 10 : 8;
  const x = d / 2;
  const lift = o.U
    ? 0
    : (x <= g.r1 * Math.cos(g.h)
        ? g.r1 - Math.sqrt(g.r1 ** 2 - x * x)
        : x / Math.tan(g.h) - (g.r1 / Math.sin(g.h) - g.r1)) + 0.05;
  return { d, D, seat: o.Hp - 27, lift, at: o.Lp > 180 && o.a > 30 ? [-15, 15] : [0] };
}
