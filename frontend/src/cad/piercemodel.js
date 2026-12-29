// The parts of a piercing die for forgings and where they stand, from the answer of pierce.js. Shown at the end of the stroke: the punches have pushed the
// web out of the holes. The whole stands on the ground.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { capScrew, downwards, pin, sink, sinkRound, upwards } from "./diemodel";
import { boxOfPts, entities, points } from "./dieshape";
import { drawn } from "./forgemodel";
import { longest } from "./mouldmodel";
import { HEADS as SMALL } from "./mould";

const STEEL = "Çelik";
const HEADS = { ...SMALL, 20: [30, 20] };
const PLATE = { mat: "42CrMo4 (ıslah)", text: "42CrMo4, 1000 MPa" };
const TABLE = 22; // holes for the M20 screws to the table and the ram
const HEAD = 6; // of a punch
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const at = ([x, y], d, more) => ({ x: neat(x), y: neat(y), d, ...more });

export function pierce(o) {
  const q = set("Zar delme kalıbı");
  const { part: p, a, b, hb, zn, Hs, Ts, Tp, Tb, Tu, Tl, zp, zt, tip, zu, M, ds, legs, hold, W, L, dp, db, holes } = o;
  const [mx, my] = o.mid;
  const [capD, capH] = HEADS[M];
  const spot = place([neat(-mx), neat(-my), zp]);
  const caps = `Ø${M + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}`;
  const top = o.shut;
  const low = neat(o.size[4] - hb); // underside of the plate, in the heights of the forging
  const H = neat(zn - low);
  const inPlate = 2 * M + 2;
  const pins = [
    [hold[0][0], 0],
    [hold[3][0], 0],
  ];
  const box = [mx - a / 2, mx + a / 2, my - b / 2, my + b / 2].map(neat);
  const size = [...box, low, neat(o.size[5] + 2)];
  const piece = (loop, z, h) =>
    loop.length === 1 && loop[0].t === "circle"
      ? { t: "cyl", c: [neat(loop[0].c[0] + mx), neat(loop[0].c[1] + my)], r: loop[0].r, z, h }
      : { t: "prism", round: 1, P: points(loop, 5).map((c) => [neat(c[0] + mx), neat(c[1] + my)]), z, h };
  const B0 = boxOfPts(points(holes[0].nose, 5));
  const cutX = neat((B0[0] + B0[2]) / 2); // sections go through the first hole
  const mid = (c) => [neat(c[0] + mx), neat(c[1] + my)];
  const there = (C, d) => C.map((c) => at([c[0] + mx, c[1] + my], d));
  // how large the openings in a plate are and where they lie from its corner; off: the middle of the plate
  const spots = (key, [cx, cy], off = [0, 0], tol, loc) => {
    const [seenX, seenY] = [new Set(), new Set()];
    return holes.flatMap((h, i) => {
      const B = boxOfPts(points(h[key], 5)).map((c, j) => neat(c + off[j % 2]));
      const c = [neat((B[0] + B[2]) / 2), neat((B[1] + B[3]) / 2)];
      const own = h.d
        ? [{ v: "front", k: "dia", c, r: h[key][0].r, ang: [60, 120, 240, 300][i % 4], tol }]
        : [
            { v: "front", k: "h", a: [B[0], B[3]], b: [B[2], B[3]], side: 1, tol },
            { v: "front", k: "v", a: [B[2], B[1]], b: [B[2], B[3]], side: 1, tol },
          ];
      if (!seenX.has(c[0])) own.push({ v: "front", k: "h", a: [cx, cy], b: c, side: 1, tol: loc });
      if (!seenY.has(c[1])) own.push({ v: "front", k: "v", a: [cx, cy], b: c, side: -1, tol: loc });
      seenX.add(c[0]);
      seenY.add(c[1]);
      return own;
    });
  };

  // ---------- the plate that carries the forging ----------
  q.add(
    {
      key: "bed",
      name: "Taşıyıcı plaka",
      mat: STEEL,
      text: o.steel,
      build: (m) => {
        const src = drawn(m, p);
        const metal = [
          ...holes.map((h) => piece(h.pass, neat(low - 1), neat(H + 2))),
          ...(zn ? [piece(o.rim, 0, neat(zn + 1))] : []),
        ];
        const body = m.add("body", "mold", "Plaka, parçanın alt biçiminde", {
          target: src,
          shrink: o.sh,
          size,
          level: zn,
          keep: "low",
          cast: { n: 1, pitch: 0, metal },
          hide: 1,
        });
        sinkRound(m, body, "tapl", "Alt dişler", there(hold, 0.85 * M), low, inPlate);
        sinkRound(m, body, "tapu", "Üst dişler", there(legs, 0.85 * M), neat(zn - inPlate), inPlate);
        sinkRound(m, body, "pins", "Pim delikleri", there(pins, 10), low, 22);
      },
      spec: {
        views: [
          { ...TOP, id: "front", at: undefined, hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [neat(mx + cutX), 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [low, my + b * 0.3], dir: [-1, 0], letter: "A" }],
        tols: [],
        rough: [{ v: "side", p: [low, my - b * 0.3], dir: [-1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [box[0], box[2]], b: [box[1], box[2]], side: -1 },
          { v: "front", k: "v", a: [box[1], box[2]], b: [box[1], box[3]], side: 1 },
          { v: "side", k: "h", a: [low, box[2]], b: [zn, box[2]], side: -1, tol: "±0,05" },
          { v: "front", k: "h", a: [box[0], box[2]], b: mid(legs[0]), side: -1 },
          { v: "front", k: "h", a: [box[0], box[2]], b: mid(legs[3]), side: -1 },
          ...[legs[2], hold[2], hold[3], legs[3]].map((c) => ({
            v: "front",
            k: "v",
            a: [box[1], box[2]],
            b: mid(c),
            side: 1,
          })),
          ...spots("pass", [box[0], box[2]], [mx, my]),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir${o.sh ? `; ölçülere % ${f3(o.sh)} çekme payı eklidir` : ", soğuk ölçüdedir"}`,
          `Yuva ayırma düzleminin ${f3(zn)} mm üstüne çıkar; orada parçanın çevresinden 0,8 mm geniştir`,
          `Zarın düştüğü açıklık deliğin çevresinden ${[...new Set(holes.map((h) => f3(h.wide)))].join(" / ")} mm geniş`,
          `Üstte ayaklar için ${legs.length}×M${M}, altta ${hold.length}×M${M}, derinlik ${f3(inPlate - 2)}; altta 2 pim deliği Ø10 H7, derinlik 22`,
        ],
      },
    },
    spot,
  );

  // ---------- the forging and what falls out of it ----------
  q.add(
    {
      key: "part",
      name: p.name || "Dövme parça",
      mat: o.metal,
      text: o.alloy,
      std: "Ürün",
      build: (m) =>
        m.add("body", "mold", o.cold ? "Parça" : "Parça, sıcak ölçüde", {
          target: drawn(m, p),
          shrink: o.sh,
          size,
          level: zn,
          keep: "part",
          hide: 1,
        }),
    },
    spot,
  );
  holes.forEach((h, i) => {
    const no = holes.length > 1 ? ` ${i + 1}` : "";
    q.add(
      {
        key: `slug${i}`,
        name: `Zar${no}`,
        mat: o.metal,
        text: o.alloy,
        std: "Hurda",
        build: (m) =>
          m.add("body", "extrude", "Zar", {
            sketch: m.sketch("sk", "Zar taslağı", { std: "XY", d: 0 }, entities(h.nose, "e")),
            op: "new",
            h: o.tf,
          }),
      },
      place([0, 0, neat(tip - o.tf)]),
    );
    // ---------- punch ----------
    const B = boxOfPts(points(h.nose, 5));
    const D = boxOfPts(points(h.head, 5));
    q.add(
      {
        key: `punch${i}`,
        name: `Delme zımbası${no}`,
        mat: STEEL,
        text: o.punch,
        build: (m) => {
          const body = m.add("body", "extrude", "Zımba", {
            sketch: m.sketch("sk", "Zımba taslağı", { std: "XY", d: 0 }, entities(h.nose, "e")),
            op: "new",
            h: o.long,
          });
          m.add("head", "extrude", "Baş", {
            sketch: m.sketch("hsk", "Baş taslağı", { std: "XY", d: neat(o.long - HEAD) }, entities(h.head, "h")),
            op: "add",
            h: HEAD,
            target: body,
          });
        },
        spec: {
          views: [
            { id: "front", n: [0, 0, -1], x: [1, 0, 0], hidden: false },
            { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", hidden: false },
          ],
          datums: [],
          tols: [],
          rough: [{ v: "side", p: [o.long * 0.3, B[1]], dir: [0, -1], a: "Ra 0,8" }],
          cuts: [],
          thin: [],
          dims: [
            ...(h.d
              ? [
                  {
                    v: "front",
                    k: "dia",
                    c: [h.nose[0].c[0], -h.nose[0].c[1]],
                    r: h.nose[0].r,
                    ang: 120,
                    tol: "0/-0,05",
                  },
                ]
              : [
                  { v: "front", k: "h", a: [B[0], -B[1]], b: [B[2], -B[1]], side: -1, tol: "0/-0,05" },
                  { v: "front", k: "v", a: [B[2], -B[3]], b: [B[2], -B[1]], side: 1, tol: "0/-0,05" },
                ]),
            { v: "side", k: "h", a: [0, D[1]], b: [o.long, D[1]], side: -1, tol: "±0,05" },
            { v: "side", k: "h", a: [neat(o.long - HEAD), D[3]], b: [o.long, D[3]], side: 1 },
          ],
          notes: [
            ...GENERAL.slice(0, 2),
            `Baş her yanda 2,8 mm taşar, ${HEAD} mm yüksek`,
            "Ucu düz ve keskin; körelince uçtan taşlanır, en çok 3 mm",
            ...(h.d ? [] : ["Biçim 3B modelden tel erozyonla kesilir"]),
          ],
        },
      },
      place([0, 0, tip]),
    );
  });

  // ---------- stripper ----------
  const P = box4(-a / 2, -b / 2, a / 2, b / 2);
  q.add(
    cylPart("leg", `Sıyırıcı ayağı Ø${ds}×${Hs}`, ds, Hs, { di: M + 1, mat: STEEL, text: "C45" }),
    ...legs.map((c) => upwards([c[0], c[1], zt])),
  );
  q.add(
    platePart({
      key: "strip",
      name: "Sıyırıcı",
      ...PLATE,
      t: Ts,
      P,
      cutX,
      dims: spots("free", P[0]),
      holes: legs.map((c) => at(c, M + 1, { text: caps })),
      notes: ["Açıklıklar zımbalardan her yanda 1,2 mm geniş; geri dönen zımbadan parçayı bu plaka ayırır"],
      extra: (m, body) => {
        holes.forEach((h, i) => sink(m, body, `open${i}`, "Zımbanın geçişi", [h.free], 0, Ts));
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          legs.map((c) => at(c, capD + 2)),
          neat(Ts - capH - 1),
          capH + 1,
        );
      },
    }),
    place([0, 0, neat(zt + Hs)]),
  );

  // ---------- what holds the punches ----------
  const taps = Tp - 2;
  q.add(
    platePart({
      key: "grip",
      name: "Zımba plakası",
      ...PLATE,
      t: Tp,
      tolT: "±0,02",
      P,
      cutX,
      dims: spots("nose", P[0], [0, 0], "H7", "±0,02"),
      holes: [...hold.map((c) => at(c, 0.85 * M, { text: `M${M}` })), ...pins.map((c) => at(c, 10, { fit: "H7" }))],
      notes: [
        `Üstte zımba başları için her yanda 3,3 mm geniş, ${f3(HEAD)} mm derin yuva; başlar plakayla birlikte taşlanır`,
      ],
      extra: (m, body) =>
        holes.forEach((h, i) => {
          sink(m, body, `nose${i}`, "Zımba deliği", [h.nose], 0, Tp);
          sink(m, body, `head${i}`, "Baş yuvası", [h.recess], Tp - HEAD, HEAD);
        }),
    }),
    place([0, 0, zu]),
  );
  q.add(
    platePart({
      key: "back",
      name: "Basınç plakası",
      mat: STEEL,
      text: "1.2842, 54 HRC",
      t: Tb,
      tolT: "±0,02",
      P,
      cutX,
      holes: [...hold.map((c) => at(c, M + 1)), ...pins.map((c) => at(c, 11))],
    }),
    place([0, 0, neat(zu + Tp)]),
  );

  // ---------- shoes ----------
  const shoe = (up) =>
    platePart({
      key: up ? "shoeu" : "shoel",
      name: up ? "Üst pabuç" : "Alt pabuç",
      ...PLATE,
      t: up ? Tu : Tl,
      tolT: "±0,05",
      P: box4(-W / 2, -L / 2, W / 2, L / 2),
      cutX,
      dims: up ? [] : spots("drop", [-W / 2, -L / 2]),
      holes: [
        ...o.posts.map((c) => at(c, up ? db : dp, { fit: "H7" })),
        ...hold.map((c) => at(c, M + 1, { text: caps })),
        ...pins.map((c) => at(c, 10, { fit: "H7" })),
        ...o.bolts.map((c) => at(c, TABLE)),
      ],
      notes: [
        ...(up ? [] : ["Ortadaki açıklıklardan zar düşer; pres tablasında da karşılığı olmalı"]),
        "Sütun delikleri iki pabuçta birlikte işlenecek",
      ],
      extra: (m, body) => {
        if (!up) holes.forEach((h, i) => sink(m, body, `drop${i}`, "Zarın düştüğü yer", [h.drop], 0, Tl));
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          hold.map((c) => at(c, capD + 2)),
          up ? Tu - capH - 1 : 0,
          capH + 1,
        );
      },
    });
  q.add(shoe(false), place([0, 0, 0]));
  q.add(shoe(true), place([0, 0, neat(top - Tu)]));

  // ---------- screws, pins, pillars ----------
  const rows = new Map();
  const put = (len, S) => rows.set(len, [...(rows.get(len) || []), ...S]);
  put(
    longest(Tl - capH - 1 + inPlate - 2),
    hold.map((c) => upwards([c[0], c[1], capH + 1])),
  );
  put(
    longest(Tu - capH - 1 + Tb + taps),
    hold.map((c) => downwards([c[0], c[1], neat(top - capH - 1)])),
  );
  put(
    longest(Ts - capH - 1 + Hs + inPlate - 2),
    legs.map((c) => downwards([c[0], c[1], neat(zt + Hs + Ts - capH - 1)])),
  );
  for (const [len, S] of rows) q.add(capScrew(`bolt${len}`, M, len, HEADS[M]), ...S);
  q.add(
    pin("pin", 10, 40),
    ...pins.flatMap((c) => [upwards([c[0], c[1], Tl - 20]), upwards([c[0], c[1], neat(top - Tu - Tb - 15)])]),
  );
  const lp = neat(top - 5);
  q.add(
    cylPart("post", `Kılavuz sütun Ø${dp}×${f3(lp)}`, dp, lp, { mat: STEEL, text: "1.7131, 60 HRC", std: "ISO 9182" }),
    ...o.posts.map((c) => upwards([neat(c[0]), neat(c[1]), 0])),
  );
  q.add(
    cylPart("bush", `Kılavuz burç Ø${dp}/${db}×${Tu}`, db, Tu, {
      mat: "Pirinç",
      text: "CuSn12",
      di: dp,
      std: "ISO 9448",
    }),
    ...o.posts.map((c) => upwards([neat(c[0]), neat(c[1]), neat(top - Tu)])),
  );

  const whole = [
    ...[...rows.keys()].map((l) => `bolt${l}`),
    "post",
    "bush",
    "pin",
    "leg",
    ...holes.map((_, i) => `punch${i}`),
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-W / 2, 0], b: [W / 2, 0], side: -1 },
      { v: "front", k: "v", a: [-W / 2, 0], b: [-W / 2, neat(top)], side: -1 },
      { v: "left", k: "h", a: [-L / 2, 0], b: [L / 2, 0], side: -1 },
    ],
    notes: [
      "Kalıp kursun sonunda gösterildi: zımbalar zarı itmiş, zar düşmektedir",
      `Önce çapak kesilir, sonra zar ${o.cold ? "soğukken delinir" : `yaklaşık ${o.T} °C'de delinir`}`,
      `Parçanın plakaya konabilmesi için pres kursu en az ${f3(o.open)} mm olmalı`,
      "Bir sütun 4 mm kaçıktır; yarımlar ters takılamaz",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${o.press} kN`],
      ["Delme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Kapalı yükseklik", `${f3(top)} mm`],
    ],
  });
  return q;
}
