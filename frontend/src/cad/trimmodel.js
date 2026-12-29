// The parts of a trimming die for forgings and where they stand, from the answer of trim.js. Shown at the end of the stroke: the forging has just left the
// opening, its flash lies on the cutting plate. In `at` heights z = 0 is the top of that plate; the whole stands on the ground.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, box4, cylPart, platePart } from "./machparts";
import { capScrew, downwards, pin, sink, sinkRound, upwards } from "./diemodel";
import { boxOfPts, entities, points } from "./dieshape";
import { drawn } from "./forgemodel";
import { longest } from "./mouldmodel";
import { HEADS as SMALL } from "./mould";

const STEEL = "Çelik";
const HEADS = { ...SMALL, 20: [30, 20] };
const PLATE = { mat: "42CrMo4 (ıslah)", text: "42CrMo4, 1000 MPa" };
const TABLE = 22; // holes for the M20 screws to the table and the ram
const RELIEF = 12;
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const at = ([x, y], d, more) => ({ x: neat(x), y: neat(y), d, ...more });

export function trim(o) {
  const q = set("Çapak kesme kalıbı");
  const { part: p, a, b, H, Hs, Ts, zu, ft, fa, fb, seat, Tu, Tl, M, ds, legs, hold, grip, W, L, dp, db, tf, zf } = o;
  const [mx, my] = o.mid;
  const [capD, capH] = HEADS[M];
  const lift = Tl + H;
  const zs = neat(-zf - o.push); // z = 0 of the forging at the end of the stroke
  const back = neat(zu + ft - zs); // of the punch, in the heights of the forging
  const spot = place([neat(-mx), neat(-my), neat(zs + lift)]);
  const caps = `Ø${M + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}`;
  const deep = neat(ft - 4); // threads in the flange of the punch
  const inPlate = Math.min(H - 6, 2 * M + 2);

  // ---------- punch ----------
  const far = 2 * Math.max(fa, fb);
  const [x0, x1, y0, y1] = [mx - fa / 2, mx + fa / 2, my - fb / 2, my + fb / 2].map(neat);
  const shift = (loop) => points(loop, 5).map((c) => [neat(c[0] + mx), neat(c[1] + my)]);
  const round = (loop) => loop.length === 1 && loop[0].t === "circle";
  const piece = (loop, z, h) =>
    round(loop)
      ? { t: "cyl", c: [neat(loop[0].c[0] + mx), neat(loop[0].c[1] + my)], r: loop[0].r, z, h }
      : { t: "prism", round: 1, P: shift(loop), z, h };
  const under = neat(o.size[4] - 10);
  const flange = neat(back - ft);
  const box = { t: "prism", P: box4(mx - far, my - far, mx + far, my + far), z: under, h: neat(flange - under) };
  const N = boxOfPts(points(o.nose, 5));
  q.add(
    {
      key: "punch",
      name: "Kesme zımbası",
      mat: STEEL,
      text: o.punch,
      build: (m) => {
        const src = drawn(m, p);
        const metal = [
          { ...box, inner: piece(o.nose, neat(under - 1), neat(flange - under + 2)) },
          ...o.holes.map((l) => piece(l, under, neat(o.size[5] + 2 - under))),
        ];
        const body = m.add("body", "mold", "Zımba, parçanın biçiminde", {
          target: src,
          shrink: o.sh,
          size: [x0, x1, y0, y1, under, back],
          level: 0,
          keep: "up",
          cast: { n: 1, pitch: 0, metal },
          hide: 1,
        });
        sinkRound(
          m,
          body,
          "taps",
          "Bağlama dişleri",
          grip.map((c) => at([c[0] + mx, c[1] + my], 0.85 * M)),
          neat(back - deep),
          deep,
        );
      },
      spec: {
        views: [
          { id: "front", n: [0, 0, -1], x: [1, 0, 0], hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [mx, 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [back, my + fb * 0.3], dir: [1, 0], letter: "A" }],
        tols: [],
        rough: [{ v: "side", p: [back, my - fb * 0.3], dir: [1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [x0, -y1], b: [x1, -y1], side: -1, tol: "h7" },
          { v: "front", k: "v", a: [x1, -y1], b: [x1, -y0], side: 1, tol: "h7" },
          { v: "front", k: "h", a: [N[0] + mx, -my - N[1]], b: [N[2] + mx, -my - N[1]], side: 1, tol: "0/-0,1" },
          { v: "side", k: "h", a: [flange, my - fb / 2], b: [back, my - fb / 2], side: -1 },
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir${o.sh ? `; ölçülere % ${f3(o.sh)} çekme payı eklidir` : ", soğuk ölçüdedir"}`,
          `Gövdenin çevresi parçanın çevresinden ${f3(o.inset)} mm içeride, kesme ağzıyla boşluğu her yanda en az ${f3(o.play)} mm`,
          "Yalnız düz üst yüzeyler basar; boşluğun yan duvarları 0,3-0,5 mm genişletilir",
          `Arkada ${grip.length}×M${M}, derinlik ${f3(deep - 2)}`,
        ],
      },
    },
    spot,
  );

  // ---------- the forging and what is cut from it ----------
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
          size: [o.size[0] - 10, o.size[1] + 10, o.size[2] - 10, o.size[3] + 10, under, back].map(neat),
          level: 0,
          keep: "part",
          hide: 1,
        }),
    },
    spot,
  );
  q.add(
    {
      key: "flash",
      name: "Çapak",
      mat: o.metal,
      text: o.alloy,
      std: "Hurda",
      build: (m) =>
        m.add("body", "extrude", "Çapak", {
          sketch: m.sketch("sk", "Çapak taslağı", { std: "XY", d: 0 }, [
            ...entities(o.flash, "o"),
            ...entities(o.open0, "i"),
          ]),
          op: "new",
          h: tf,
        }),
    },
    place([0, 0, lift]),
  );

  // ---------- cutting plate, spacers, stripper ----------
  const R = boxOfPts(points(o.open0, 5));
  const wide = (B, tol) => [
    { v: "front", k: "h", a: [B[0], B[3]], b: [B[2], B[3]], side: 1, tol },
    { v: "front", k: "v", a: [B[2], B[1]], b: [B[2], B[3]], side: 1, tol },
  ];
  const pins = [
    [hold[0][0], 0],
    [hold[3][0], 0],
  ];
  q.add(
    platePart({
      key: "die",
      name: "Kesme plakası",
      mat: STEEL,
      text: o.steel,
      t: H,
      tolT: "±0,02",
      P: box4(-a / 2, -b / 2, a / 2, b / 2),
      cutX: 0,
      dims: wide(R, "+0,1/0"),
      holes: pins.map((c) => at(c, 10, { fit: "H7" })),
      notes: [
        `Kesme ağzı 3B modelden tel erozyonla kesilir${o.sh ? `; ölçülere % ${f3(o.sh)} çekme payı eklidir` : ""}`,
        `Düz ağız ${f3(o.land)} mm yüksek, altında her yanda 2 mm genişler; ağız körelince üstten taşlanır`,
        ...(o.cold ? [] : ["Kesme kenarı istenirse stellit dolgulu yapılır; kesmeden önce 150-200 °C'ye ısıtılır"]),
        `Üstte ayaklar için ${legs.length}×M${M}, altta ${hold.length}×M${M}, derinlik ${f3(inPlate - 2)}`,
      ],
      extra: (m, body) => {
        sink(m, body, "open", "Kesme ağzı", [o.open0], neat(H - o.land), o.land);
        sink(m, body, "relief", "Ağzın altı", [o.relief], 0, neat(H - o.land));
        sinkRound(
          m,
          body,
          "tapl",
          "Alt dişler",
          hold.map((c) => at(c, 0.85 * M)),
          0,
          inPlate,
        );
        sinkRound(
          m,
          body,
          "tapu",
          "Üst dişler",
          legs.map((c) => at(c, 0.85 * M)),
          neat(H - inPlate),
          inPlate,
        );
      },
    }),
    place([0, 0, Tl]),
  );
  q.add(
    cylPart("leg", `Sıyırıcı ayağı Ø${ds}×${Hs}`, ds, Hs, { di: M + 1, mat: STEEL, text: "C45" }),
    ...legs.map((c) => upwards([c[0], c[1], lift])),
  );
  q.add(
    platePart({
      key: "strip",
      name: "Sıyırıcı",
      ...PLATE,
      t: Ts,
      P: box4(-a / 2, -b / 2, a / 2, b / 2),
      cutX: 0,
      dims: wide(boxOfPts(points(o.free, 5))),
      holes: legs.map((c) => at(c, M + 1, { text: caps })),
      notes: ["Açıklık zımbanın çevresini izler; zımba yukarı dönerken çapağı burada bırakır"],
      extra: (m, body) => {
        sink(m, body, "open", "Zımbanın geçişi", [o.free], 0, Ts);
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
    place([0, 0, neat(lift + Hs)]),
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
      cutX: 0,
      dims: up ? wide([-fa / 2, -fb / 2, fa / 2, fb / 2], "H7") : [],
      holes: [
        ...o.posts.map((c) => at(c, up ? db : dp, { fit: "H7" })),
        ...(up ? grip : hold).map((c) => at(c, M + 1, { text: caps })),
        ...(up ? [] : pins.map((c) => at(c, 10, { fit: "H7" }))),
        ...o.bolts.map((c) => at(c, TABLE)),
      ],
      notes: [
        up
          ? `Zımba yuvası ortada, derinlik ${seat} mm; köşelerde Ø${RELIEF} boşluk`
          : "Ortadaki açıklıktan parça düşer; pres tablasında da en az bu kadar açıklık olmalı",
        "Sütun delikleri iki pabuçta birlikte işlenecek",
      ],
      extra: (m, body) => {
        if (up) {
          sink(
            m,
            body,
            "nest",
            "Zımba yuvası",
            [
              box4(-fa / 2, -fb / 2, fa / 2, fb / 2).map((c, i, C) => ({
                t: "line",
                p1: c.slice(0, 2),
                p2: C[(i + 1) % 4].slice(0, 2),
              })),
            ],
            0,
            seat,
          );
          sinkRound(
            m,
            body,
            "relief",
            "Köşe boşlukları",
            [-1, 1].flatMap((i) => [-1, 1].map((j) => at([(i * fa) / 2, (j * fb) / 2], RELIEF))),
            0,
            seat,
          );
        } else sink(m, body, "drop", "Parçanın düştüğü yer", [o.drop], 0, Tl);
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          (up ? grip : hold).map((c) => at(c, capD + 2)),
          up ? Tu - capH - 1 : 0,
          capH + 1,
        );
      },
    });
  const top = o.shut;
  q.add(shoe(false), place([0, 0, 0]));
  q.add(shoe(true), place([0, 0, neat(top - Tu)]));

  // ---------- screws, pins, pillars ----------
  const screw = (len, ...where) => q.add(capScrew(`bolt${len}`, M, len, HEADS[M]), ...where);
  const L1 = longest(Tl - capH - 1 + inPlate - 2);
  const L2 = longest(Tu - capH - 1 - seat + deep - 2);
  const L3 = longest(Ts - capH - 1 + Hs + inPlate - 2);
  const rows = new Map();
  const put = (len, W1) => rows.set(len, [...(rows.get(len) || []), ...W1]);
  put(
    L1,
    hold.map((c) => upwards([c[0], c[1], capH + 1])),
  );
  put(
    L2,
    grip.map((c) => downwards([c[0], c[1], neat(top - capH - 1)])),
  );
  put(
    L3,
    legs.map((c) => downwards([c[0], c[1], neat(lift + Hs + Ts - capH - 1)])),
  );
  for (const [len, w] of rows) screw(len, ...w);
  q.add(pin("pin", 10, 40), ...pins.map((c) => upwards([c[0], c[1], Tl - 20])));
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

  const whole = [...[...rows.keys()].map((l) => `bolt${l}`), "post", "bush", "pin", "leg", "part"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-W / 2, 0], b: [W / 2, 0], side: -1 },
      { v: "front", k: "v", a: [-W / 2, 0], b: [-W / 2, neat(top)], side: -1 },
      { v: "left", k: "h", a: [-L / 2, 0], b: [L / 2, 0], side: -1 },
    ],
    notes: [
      "Kalıp kursun sonunda gösterildi: parça kesme ağzından çıkmış, çapak plakanın üstünde kalmıştır",
      o.cold ? "Çapak soğukken kesilir" : `Çapak dövmenin ardından, yaklaşık ${o.T} °C'de kesilir`,
      `Zımba ile kesme ağzı arasında her yanda en az ${f3(o.play)} mm boşluk; zımba ağza değmeden ortalanacak`,
      `Parçanın plakaya konabilmesi için pres kursu en az ${f3(o.open)} mm olmalı`,
      "Bir sütun 4 mm kaçıktır; yarımlar ters takılamaz",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${o.press} kN`],
      ["Kesme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Kapalı yükseklik", `${f3(top)} mm`],
    ],
  });
  return q;
}
