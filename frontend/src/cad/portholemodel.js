// The parts of a porthole die and where they stand, from the answer of porthole.js. The metal flows downwards: z = 0 is the underside of the bolster, on top
// is the face of the upper die. The upper die holds the bridges and the mandrels, the lower die the welding chamber and the opening.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION } from "./machparts";
import { capScrew, pin, sink, sinkRound, upwards } from "./diemodel";
import { circleLoop, entities } from "./dieshape";
import { HOT, KEY, disk, slot, support } from "./extrusionmodel";
import { HEADS } from "./mould";
import { longest } from "./mouldmodel";

const LEAN = 30; // degrees: the bridges run out to an edge below, so that the metal closes behind them
const EDGE = 4; // width that is left there
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const closed = (P) => [{ t: "poly", pts: [...P, P[0]] }];

export function porthole(o) {
  const q = set("Köprülü ekstrüzyon kalıbı");
  const { D, DR, Ro, bb, H1, H2, HB, HS, hw, bmax, stick, off, offB, M, loop, cores, core } = o;
  const [, capH] = HEADS[M];
  const zl = HS + HB;
  const zu = zl + H2;
  const top = zu + H1;
  const dp = M;
  const inDie = Math.round(1.6 * dp);
  const deep = 2 * M + 2;
  const land = neat(H2 - hw - bmax); // where the bearings end, from the back of the lower die
  const at = (d) => (c) => ({ x: c[0], y: c[1], d });
  const cutKey = (m, body, t) => slot(m, body, D / 2 - KEY.in, D / 2 + 5, t);
  const hang = neat(hw + bmax + stick);
  const roof = neat(H1 - o.sink);
  const foot = neat(Math.min(0.3 * roof, (bb - EDGE) / 2 / Math.tan((LEAN * Math.PI) / 180)));
  // section of a bridge, upright: full width above, an edge below
  const section = [
    [-EDGE / 2, 0],
    [EDGE / 2, 0],
    [bb / 2, foot],
    [bb / 2, roof],
    [-bb / 2, roof],
    [-bb / 2, foot],
  ];
  const size = (P) => {
    const [X, Y] = [P.map((c) => c[0]), P.map((c) => c[1])];
    return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  };
  const b0 = size(o.H);
  const add = (m, body, key, name, l, z, h, more) =>
    m.add(key, "extrude", name, {
      sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XY", d: neat(z) }, entities(l)),
      op: "add",
      h: neat(h),
      target: body,
      ...more,
    });

  // ---------- upper die ----------
  q.add(
    disk({
      key: "upper",
      name: "Üst kalıp",
      mat: HOT,
      text: o.steel,
      d: D,
      tol: "h8",
      t: H1,
      tolT: "±0,05",
      dims: [{ v: "side", k: "h", a: [-hang, 0], b: [0, -D / 2], side: -1, tol: "+0,05/0" }],
      holes: [],
      notes: [
        `${o.ways.length} köprü, eni ${f3(bb)} mm; üst yüzden ${f3(o.sink)} mm geride, altta iki yandan ${LEAN}° ile ${EDGE} mm'ye iner`,
        `Portlar Ø${f3(2 * Ro)} içinde; köşeleri R5-R8, yüzeyleri akış yönünde parlatılır, Ra 0,8`,
        `Maça soğuk profile göre % ${f3(o.sh)} büyüktür; biçim 3B modelden işlenir, ±0,02. Son ${f3(neat(bmax + stick))} mm'si yataktır, Ra 0,4; sonra nitrürlenir`,
        `Arkada ${o.screws.length}×M${M}, derinlik ${f3(deep - 2)}; ${o.pins.length}×Ø${dp} H7 pim deliği, derinlik ${f3(inDie)}, alt kalıpla birlikte işlenir`,
        `Kama yuvası ${KEY.b} P9, derinlik ${f3(KEY.in)}`,
      ],
      extra: (m, body) => {
        sink(m, body, "ports", "Portlar", [circleLoop([0, 0], 2 * Ro)], 0, H1);
        o.ways.forEach((w, i) => {
          const plane = m.add(`way${i}`, "plane", `Köprü ${i + 1} düzlemi`, {
            kind: "angle",
            base: { std: "YZ", d: 0 },
            axis: { axis: "Z" },
            angle: w,
          });
          m.add(`arm${i}`, "extrude", `Köprü ${i + 1}`, {
            sketch: m.sketch(`arm${i}sk`, `Köprü ${i + 1} kesiti`, { plane }, entities(closed(section))),
            op: "add",
            h: neat(Ro + 3),
            h2: 2,
            target: body,
          });
        });
        add(m, body, "core", "Maça gövdesi", closed(core), 0, roof);
        cores.forEach((l, i) =>
          add(m, body, `mandrel${i}`, cores.length > 1 ? `Maça ${i + 1}` : "Maça", l, 0, hang, { flip: 1 }),
        );
        sinkRound(m, body, "taps", "Bağlama dişleri", o.screws.map(at(0.85 * M)), 0, deep);
        sinkRound(m, body, "pins", "Pim delikleri", o.pins.map(at(dp)), 0, inDie);
        cutKey(m, body, H1);
      },
    }),
    place([0, 0, zu]),
  );

  // ---------- lower die ----------
  const lower = disk({
    key: "lower",
    name: "Alt kalıp",
    mat: HOT,
    text: o.steel,
    d: D,
    tol: "h8",
    t: H2,
    tolT: "±0,05",
    dims: [
      { v: "front", k: "h", a: [b0[0], b0[3]], b: [b0[2], b0[3]], side: 1, tol: "±0,03" },
      { v: "front", k: "v", a: [b0[2], b0[1]], b: [b0[2], b0[3]], side: 1, tol: "±0,03" },
      { v: "side", k: "h", a: [H2 - hw, -Ro], b: [H2, -D / 2], side: -1 },
    ],
    holes: [],
    notes: [
      `Kaynak odası Ø${f3(2 * Ro)}, derinlik ${f3(hw)}, dip köşesi R5`,
      `Açıklık soğuk profile göre % ${f3(o.sh)} büyüktür; biçim 3B modelden tel erozyonla kesilir, ±0,03`,
      `Yatak boyları (mm) açıklığın çevresinde yazılıdır, yazılmayan yerlerde ${f3(o.usual)}; kaynak odasının tabanından ölçülür`,
      `Yatakların arkası her yandan ${f3(off[0])}, ${f3(off[1])} ve ${f3(off[2])} mm genişleyerek boşaltılır`,
      "Yataklar akış yönünde parlatılır, Ra 0,4; sonra nitrürlenir",
      `${o.screws.length}×Ø${M + 1} cıvata geçişi; iki yüzde ${o.pins.length}×Ø${dp} H7 pim deliği, derinlik ${f3(inDie)}`,
      `Kama yuvası ${KEY.b} P9, derinlik ${f3(KEY.in)}`,
    ],
    extra: (m, body) => {
      sink(m, body, "chamber", "Kaynak odası", [circleLoop([0, 0], 2 * Ro)], neat(H2 - hw), hw);
      sink(m, body, "open", "Profil açıklığı", [loop], 0, H2);
      sink(m, body, "relief1", "Yatak arkası boşluk", [loop], 0, land, off[1]);
      sink(m, body, "relief2", "Çıkış boşluğu", [loop], 0, neat(land * 0.6), off[2]);
      o.zones.forEach((z, i) =>
        sink(m, body, `land${i}`, `Yatak ${f3(z.b)} mm`, [closed(z.P)], land, neat(bmax - z.b)),
      );
      sinkRound(m, body, "bolts", "Cıvata delikleri", o.screws.map(at(M + 1)), 0, H2);
      sinkRound(m, body, "pinl", "Alt pim delikleri", o.pins.map(at(dp)), 0, inDie);
      sinkRound(m, body, "pinu", "Üst pim delikleri", o.pins.map(at(dp)), neat(H2 - inDie), inDie);
      cutKey(m, body, H2);
    },
  });
  lower.spec.marks = o.runs.filter((x) => x.b !== o.usual).map((r) => ({ v: "front", p: r.at, text: f3(r.b) }));
  q.add(lower, place([0, 0, zl]));

  support(q, o, H1 + H2, [loop], [closed(o.H)]);

  // ---------- screws, pins ----------
  const len = longest(HB - capH - 1 + H2 + deep - 2);
  q.add(capScrew("bolt", M, len, HEADS[M]), ...o.screws.map((c) => upwards([c[0], c[1], HS + capH + 1])));
  const lp = 2 * inDie - 2;
  q.add(pin("pin", dp, lp), ...[zl, zu].flatMap((z) => o.pins.map((c) => upwards([c[0], c[1], neat(z - inDie + 1)]))));

  // ---------- the profile as it leaves ----------
  const past = 60;
  q.add(
    {
      key: "part",
      name: `${o.name || "Profil"}, sıcak ölçüde`,
      mat: "Alüminyum",
      text: o.alloy,
      std: "Ürün",
      build: (m) =>
        m.add("body", "extrude", "Profil", {
          sketch: m.sketch("sk", "Profil kesiti", { std: "XY", d: 0 }, [
            ...entities(loop, "o"),
            ...cores.flatMap((l, i) => entities(l, `i${i}_`)),
          ]),
          op: "new",
          h: neat(zl + land + past),
        }),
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
      "Metal yukarıdan aşağı akar: köprülerde bölünür, kaynak odasında birleşir, maça ile alt kalıp arasından çıkar",
      `Alaşım ${o.alloy}, takoz Ø${o.Db}×${o.Lb} mm, ${o.T[0]}-${o.T[1]} °C; kalıp 450-480 °C'ye ısıtılır`,
      `Çekme payı % ${f3(o.sh)}; çıkış hızı yaklaşık ${Math.round(o.speed)} m/dak`,
      `Profilde boyuna ${o.ways.length} kaynak izi olur; yerleri köprülerin altıdır`,
      "Yatak boyları ilk denemeden sonra profilin çıkışına göre düzeltilir",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${f3(o.MN)} MN`],
      ["Ekstrüzyon kuvveti", `${f3(neat(+o.F.toFixed(1)))} MN`],
      ["Ekstrüzyon oranı", f3(+o.lam.toFixed(1))],
      ["Port oranı", f3(+o.K.toFixed(1))],
    ],
  });
  return q;
}
