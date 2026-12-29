// The parts of an extrusion die and where they stand, from the answer of extrusion.js. The metal flows downwards: z = 0 is the underside of the bolster,
// the profile comes out below it; on top is the face that seals against the container.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, box4, platePart } from "./machparts";
import { capScrew, pin, sink, sinkRound, upwards } from "./diemodel";
import { entities, moved } from "./dieshape";
import { HEADS } from "./mould";
import { longest } from "./mouldmodel";

export const HOT = "1.2344 sıcak iş çeliği";
export const KEY = { b: 14, h: 9, in: 5.5 }; // DIN 6885
const PLAY = 0.4; // between die and ring, on the diameter
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

// A round plate, drawn and measured as one
export function disk({ d, tol, dims = [], ...q }) {
  const r = d / 2;
  const p = platePart({ ...q, P: box4(-r, -r, r, r, r), cutX: 0, dims });
  const { spec } = p;
  spec.dims = [
    { v: "front", k: "h", a: [-r, 0], b: [r, 0], side: -1, pre: "Ø", tol },
    ...spec.dims.slice(2).filter((c) => c.v !== "front" || !c.b || c.b[0] || c.b[1]),
  ];
  spec.notes = spec.notes.filter((n) => !n.startsWith("Köşe yarıçapları"));
  return p;
}
export const slot = (m, body, y0, y1, t) =>
  sink(
    m,
    body,
    "key",
    "Kama yuvası",
    [
      [
        [-KEY.b / 2, y0],
        [KEY.b / 2, y0],
        [KEY.b / 2, y1],
        [-KEY.b / 2, y1],
      ].map((p, i, P) => ({ t: "line", p1: p, p2: P[(i + 1) % 4] })),
    ],
    0,
    t,
  );

// What stands behind and round a die of the height h: backer, bolster, ring and key
export function support(q, o, h, loops, hulls) {
  const { D, DR, HB, HS, offB, M } = o;
  const [capD, capH] = HEADS[M];
  const dp = M;
  const zb = HS;
  const at = (d) => (c) => ({ x: c[0], y: c[1], d });
  const cutKey = (m, body, t) => slot(m, body, D / 2 - KEY.in, D / 2 + 5, t);

  // ---------- backer and bolster ----------
  q.add(
    disk({
      key: "backer",
      name: "Destek plakası",
      mat: HOT,
      text: "1.2344, 44 HRC",
      d: D,
      tol: "h8",
      t: HB,
      tolT: "±0,05",
      notes: [
        `Açıklık kalıptaki profilden her yandan ${f3(offB)} mm büyüktür, 3B modelden kesilir`,
        `2×Ø${M + 1}, alttan havşa Ø${capD + 2} derinlik ${capH + 1}; 2×Ø${dp} H7 pim deliği kalıpla birlikte işlenir`,
        `Kama yuvası ${KEY.b} P9, derinlik ${f3(KEY.in)}`,
      ],
      extra: (m, body) => {
        sink(m, body, "open", "Çıkış açıklığı", loops, 0, HB, offB);
        sinkRound(m, body, "bolts", "Cıvata delikleri", o.screws.map(at(M + 1)), 0, HB);
        sinkRound(m, body, "caps", "Cıvata havşaları", o.screws.map(at(capD + 2)), 0, capH + 1);
        sinkRound(m, body, "pins", "Pim delikleri", o.pins.map(at(dp)), 0, HB);
        cutKey(m, body, HB);
      },
    }),
    place([0, 0, zb]),
  );
  q.add(
    disk({
      key: "bolster",
      name: "Yastık",
      mat: HOT,
      text: "1.2714, 42 HRC",
      d: DR,
      tol: "h9",
      t: HS,
      tolT: "±0,1",
      notes: [`Açıklık profilin çevresini saran çokgenden ${f3(offB + 2)} mm büyüktür, 3B modelden kesilir`],
      extra: (m, body) => sink(m, body, "open", "Çıkış açıklığı", hulls, 0, HS, offB + 2),
    }),
    place([0, 0, 0]),
  );

  // ---------- ring ----------
  const H = h + HB;
  q.add(
    disk({
      key: "ring",
      name: "Kalıp bileziği",
      mat: HOT,
      text: "1.2714, 42 HRC",
      d: DR,
      tol: "h9",
      t: neat(H - 0.5),
      tolT: "-0,1",
      holes: [{ x: 0, y: 0, d: neat(D + PLAY), fit: "H8", main: 1 }],
      notes: [
        "Bilezik kalıp yüzünden 0,5 mm geridedir; kovan yalnız kalıba basar",
        `Kama yuvası ${KEY.b} P9, delikten derinlik ${f3(KEY.h - KEY.in)}`,
      ],
      extra: (m, body) => slot(m, body, D / 2 - 8, D / 2 + KEY.h - KEY.in + 0.2, neat(H - 0.5)),
    }),
    place([0, 0, zb]),
  );
  const lk = 10 * Math.floor((H - 8) / 10);
  q.add(
    {
      ...platePart({
        key: "key",
        name: `Kama ${KEY.b}×${KEY.h}×${lk}`,
        t: lk,
        P: box4(-KEY.b / 2, 0, KEY.b / 2, KEY.h),
      }),
      spec: undefined,
      text: "C45",
      std: "DIN 6885 B",
    },
    place([0, neat(D / 2 - KEY.in), zb + 2]),
  );
}

export function extrusion(o) {
  const q = set("Ekstrüzyon kalıbı");
  const { D, DR, h, HB, HS, hp, off, offB, offP, bmax, M, n } = o;
  const [capD, capH] = HEADS[M];
  const zb = HS;
  const zd = HS + HB;
  const top = zd + h;
  const loops = o.place.map(([th, c]) => moved(o.loop, th, c));
  const hulls = o.place.map(([th, c]) => moved([{ t: "poly", pts: [...o.H, o.H[0]] }], th, c));
  const dp = M; // pins
  const inDie = Math.min(neat(h - hp - 6), Math.round(1.6 * dp)); // of the pins and the threads in the die
  const deep = neat(Math.min(h - hp - 4, 2 * M));
  const len = longest(HB - capH - 1 + deep - 2);
  // on which circle and at which angles from the X axis
  const where = (C) =>
    `Ø${f3(+(2 * Math.hypot(...C[0])).toFixed(2))} çemberinde ${C.map((c) => `${Math.round((Math.atan2(c[1], c[0]) * 180) / Math.PI + 360) % 360}°`).join(" ve ")}`;
  const at = (d) => (c) => ({ x: c[0], y: c[1], d });
  const land = neat(h - hp - bmax); // where the bearings end, from the back of the die
  const cutKey = (m, body, t) => slot(m, body, D / 2 - KEY.in, D / 2 + 5, t);
  const size = (P) => {
    const X = P.map((c) => c[0]);
    const Y = P.map((c) => c[1]);
    return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  };
  const b0 = size(hulls[0][0].pts);

  // ---------- die ----------
  const die = disk({
    key: "die",
    name: "Kalıp",
    mat: HOT,
    text: o.steel,
    d: D,
    tol: "h8",
    t: h,
    tolT: "±0,05",
    dims: [
      { v: "front", k: "h", a: [b0[0], b0[3]], b: [b0[2], b0[3]], side: 1, tol: "±0,03" },
      { v: "front", k: "v", a: [b0[2], b0[1]], b: [b0[2], b0[3]], side: 1, tol: "±0,03" },
    ],
    holes: [],
    notes: [
      `Açıklık soğuk profile göre % ${f3(o.sh)} büyüktür; biçim 3B modelden tel erozyonla kesilir, ±0,03`,
      `Yatak boyları (mm) açıklığın çevresinde yazılıdır, yazılmayan yerlerde ${f3(o.usual)}${hp ? `; besleme cebinin ${f3(hp)} mm derindeki tabanından ölçülür` : "; kalıp yüzünden ölçülür"}`,
      `Yatakların arkası her yandan ${f3(off[0])}, ${f3(off[1])} ve ${f3(off[2])} mm genişleyerek boşaltılır`,
      "Yataklar akış yönünde parlatılır, Ra 0,4; sonra nitrürlenir",
      `Arkada 2×M${M}, derinlik ${f3(deep - 2)}; 2×Ø${dp} H7 pim deliği, derinlik ${f3(inDie)}, destekle birlikte işlenir`,
      `Dişler ${where(o.screws)}, pimler ${where(o.pins)}, önden bakışta`,
      ...(hp ? ["Cebin köşeleri R5"] : []),
      `Kama yuvası ${KEY.b} P9, derinlik ${f3(KEY.in)}`,
    ],
    extra: (m, body) => {
      if (hp) sink(m, body, "pocket", "Besleme cebi", hulls, neat(h - hp), hp, offP);
      sink(m, body, "open", "Profil açıklığı", loops, 0, h);
      sink(m, body, "relief1", "Yatak arkası boşluk", loops, 0, land, off[1]);
      sink(m, body, "relief2", "Çıkış boşluğu", loops, 0, neat(land * 0.6), off[2]);
      const Z = [...new Set(o.zones.map((z) => z.b))];
      for (const b of Z)
        o.zones
          .filter((z) => z.b === b)
          .forEach((z, i) =>
            sink(
              m,
              body,
              `land${String(b).replace(".", "_")}_${i}`,
              `Yatak ${f3(b)} mm`,
              o.place.map(([th, c]) => moved([{ t: "poly", pts: [...z.P, z.P[0]] }], th, c)),
              land,
              neat(bmax - b),
            ),
          );
      sinkRound(m, body, "taps", "Bağlama dişleri", o.screws.map(at(0.85 * M)), 0, deep);
      sinkRound(m, body, "pins", "Pim delikleri", o.pins.map(at(dp)), 0, inDie);
      cutKey(m, body, h);
    },
  });
  // the length of the bearing, written beside the opening where it is not the usual one
  const [th, c0] = o.place[0];
  die.spec.marks = o.runs
    .filter((x) => x.b !== o.usual)
    .map((r) => ({
      v: "front",
      p: moved([{ t: "line", p1: r.at, p2: r.at }], th, c0)[0].p1,
      text: f3(r.b),
    }));
  q.add(die, place([0, 0, zd]));

  support(q, o, h, loops, hulls);

  // ---------- screws, pins ----------
  q.add(capScrew("bolt", M, len, HEADS[M]), ...o.screws.map((c) => upwards([c[0], c[1], zb + capH + 1])));
  const lp = 5 * Math.floor((inDie - 1 + Math.min(HB - 4, 2 * dp)) / 5);
  q.add(pin("pin", dp, lp), ...o.pins.map((c) => upwards([c[0], c[1], neat(zd + inDie - 1 - lp)])));

  // ---------- the profile as it leaves ----------
  const from = neat(zd + land);
  const past = 60;
  q.add(
    {
      key: "part",
      name: `${o.name || "Profil"}, sıcak ölçüde`,
      mat: "Alüminyum",
      text: o.alloy,
      std: "Ürün",
      build: (m) => {
        loops.forEach((l, i) =>
          m.add(i ? `body${i}` : "body", "extrude", n > 1 ? `Profil ${i + 1}` : "Profil", {
            sketch: m.sketch(`sk${i}`, "Profil kesiti", { std: "XY", d: 0 }, entities(l)),
            op: "new",
            h: neat(from + past),
          }),
        );
      },
    },
    place([0, 0, -past]),
  );

  const whole = ["bolt", "pin", "key"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-DR / 2, 0], b: [DR / 2, 0], side: -1, pre: "Ø" },
      { v: "front", k: "v", a: [-DR / 2, 0], b: [-DR / 2, top], side: -1 },
    ],
    notes: [
      "Metal yukarıdan aşağı akar; üstteki yüz kovana basar",
      `Alaşım ${o.alloy}, takoz Ø${o.Db}×${o.Lb} mm, ${o.T[0]}-${o.T[1]} °C; kalıp 450-480 °C'ye ısıtılır`,
      `Çekme payı % ${f3(o.sh)}; çıkış hızı yaklaşık ${Math.round(o.speed)} m/dak`,
      "Yatak boyları ilk denemeden sonra profilin çıkışına göre düzeltilir",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${f3(o.MN)} MN`],
      ["Ekstrüzyon kuvveti", `${f3(neat(+o.F.toFixed(1)))} MN`],
      ["Ekstrüzyon oranı", f3(+o.lam.toFixed(1))],
    ],
  });
  return q;
}
