// The parts of a curling die and where they stand, from the answer of diecurl.js: the sheet stands in the slot between the two blocks.
// Shown closed, with the curled part in it; z = 0 is the underside of the lower shoe.
import { asmSpec, place, set } from "./machasm";
import { circle, line } from "./machmodel";
import { ISO, LEFT, SECTION, geoTol } from "./machparts";
import { PINS } from "./diecalc";
import { blockPart, spread } from "./diebendmodel";
import { WHOLE, across, frame, holding, seats } from "./dieframe";
import { pin } from "./diemodel";
import { entities } from "./dieshape";

const STEEL = "Çelik";
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

export function dieCurl(o) {
  const q = set("Yuvarlama kalıbı");
  const { S, R, ds, t1, t2, tb, Tb, xf, xm, hf, zc, zA, Hb, Hp, W, Y, pinD } = o;
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const body = "C60, 52 HRC";
  const { into, drive, tapped, dowel } = holding(ds);
  const y = [-Y, Y];
  const ys = spread(Y, 14);
  const z = { block: t1, back: t1 + zc + Hp };
  z.top = z.back + tb;
  z.end = z.top + t2;
  // ---------- the blocks: the sheet stands on the ledge of the front one, between two level pins ----------
  const base = (x) => ({
    scr: ys.map((v) => ({ x, y: v })),
    dow: [-1, 1].map((i) => ({ x, y: i * (Y - 14 - 2.4 * ds) })),
  });
  const A = base(neat(-Tb / 2));
  const B = base(neat((xf + Tb) / 2));
  const long = PINS.find((l) => l >= 12 + S + 5) || 40;
  const deep = long - S - 5;
  const side = o.pins.map((p) => ({ y: -p[1], z: neat(zc + p[0]) }));
  const level = (m, b, key, at, d, h) =>
    across(
      m,
      b,
      key,
      "Yan dayama pimi delikleri",
      at,
      side.map((p) => ({ ...p, d })),
      h,
    );
  const sizes = (text) => [
    { v: "left", k: "dia", c: [-side[0].y, side[0].z], r: pinD / 2, ang: 60, pre: "2×", text },
    { v: "left", k: "v", a: [Y, 0], b: [-side[0].y, side[0].z], side: 1, tol: "±0,05" },
    ...side.map((p) => ({ v: "left", k: "h", a: [Y, 0], b: [-p.y, p.z], side: -1, tol: "±0,05" })),
  ];
  q.add(
    blockPart({
      key: "rear",
      name: "Arka gövde",
      text: body,
      hard: "52 HRC",
      y,
      prof: [
        [-Tb, 0],
        [0, 0],
        [0, Hb, 1],
        [-Tb, Hb],
      ],
      holes: [...tapped(A.scr, 0), ...dowel(A.dow, 0)],
      extra: (m, b) => level(m, b, "level", -deep, pinD, deep + 1),
      dims: sizes(`Ø${pinD} H7, derinlik ${f3(deep)}`),
      tols: [{ v: "front", p: [0, Hb * 0.45], dir: [1, 0], rows: [row("⊥", geoTol(Hb, 6), "A")] }],
      rough: [{ v: "front", p: [0, Hb * 0.75], dir: [1, 0], a: "Ra 0,4" }],
      notes: ["Sac ve zımba bu yüzde kayar; yüz parlatılacak"],
    }),
    place([0, 0, z.block]),
  );
  q.add(
    blockPart({
      key: "front",
      name: "Ön gövde",
      text: body,
      hard: "52 HRC",
      y,
      prof: [
        [0, 0],
        [Tb, 0],
        [Tb, zA],
        [xf, zA, 0.5],
        [xf, hf],
        [0, hf],
      ],
      holes: [...tapped(B.scr, 0), ...dowel(B.dow, 0)],
      extra: (m, b) => level(m, b, "level", xf - 1, pinD + 0.5, 8),
      dims: [
        { v: "front", k: "v", a: [0, 0], b: [0, hf], side: -1, tol: "±0,02" },
        { v: "front", k: "h", a: [0, hf], b: [xf, zA], side: 1, tol: "+0,02/0" },
        ...sizes(`Ø${f3(pinD + 0.5)}, derinlik 7`),
      ],
      tols: [{ v: "front", p: [xf, (zA + hf) / 2], dir: [-1, 0], rows: [row("⊥", geoTol(zA, 6), "A")] }],
      rough: [{ v: "front", p: [xf, hf + (zA - hf) * 0.8], dir: [-1, 0], a: "Ra 0,8" }],
      notes: ["Sacın alt kenarı basamağa oturur"],
    }),
    place([0, 0, z.block]),
  );
  q.add(pin("gauge", pinD, long), ...side.map((p) => place([-deep + 0.5, p.y, z.block + p.z])));
  const lower = [...A.scr, ...B.scr];
  const lowPins = [...A.dow, ...B.dow];
  // ---------- punch ----------
  const s = seats(W / 2, W / 2 - xm, Y, ds, o.apart);
  q.add(
    blockPart({
      key: "punch",
      name: "Yuvarlama zımbası",
      text: steel,
      hard,
      y,
      prof: [
        [0, neat(o.cut)],
        [R, neat(o.cut)],
        [R, 0],
        [W, 0, 1],
        [W, Hp],
        [0, Hp],
      ],
      low: 0,
      holes: [...tapped(s.scr, Hp - into), ...dowel(s.dow, Hp - drive)],
      extra: (m, b) =>
        m.add("groove", "extrude", "Yuvarlama kanalı", {
          sketch: m.sketch("groovesk", "Kanal taslağı", { std: "XZ", d: -Y - 1 }, [circle("c", [neat(R), 0], neat(R))]),
          op: "cut",
          h: neat(2 * Y + 2),
          flip: 1,
          target: b,
        }),
      dims: [
        { v: "front", k: "h", a: [0, 0], b: [R, 0], side: -1, tol: "±0,02" },
        { v: "front", k: "v", a: [W, 0], b: [0, o.cut], side: 1, tol: "±0,05" },
      ],
      tols: [{ v: "front", p: [0, Hp * 0.6], dir: [-1, 0], rows: [row("⊥", geoTol(Hp, 6), "A")] }],
      rough: [{ v: "front", p: [R, R], dir: [0, -1], a: "Ra 0,2" }],
      notes: [
        `Kanal yarıçapı R${f3(R)}, merkezi alt yüzde; sürtünme az olsun diye aynalanacak`,
        "Kanal ağzı keskin bırakılmaz, düz yüz arka gövdeye alıştırılacak",
      ],
    }),
    place([0, 0, z.block + zc]),
  );
  q.parts.at(-1).spec.datums = [{ v: "front", p: [W * 0.75, Hp], dir: [0, 1], letter: "A" }];
  const { dims } = frame(q, {
    ...o,
    z,
    lower,
    lowPins,
    upper: s.scr,
    upPins: s.dow,
    bx: [0, W],
    by: Y,
    shankNote: "Bağlama sapı sacın ekseninde",
  });

  // ---------- the part: flat x goes up, its bent side to the front ----------
  const at = neat(o.Z / 2 - 0.02); // the bend needs a trace of sheet behind it
  q.add(
    {
      key: "part",
      name: "Yuvarlanmış parça",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Ürün",
      build: (m, ref) => {
        m.add("body", "extrude", "Açınım", {
          sketch: m.sketch(
            "sk",
            "Açınım taslağı",
            { std: "XY", d: 0 },
            o.loops.flatMap((L, i) => entities(L, `l${i}_`)),
          ),
          op: "new",
          h: S,
        });
        m.add("bend", "smbend", "Yuvarlama", {
          sketch: m.sketch("bsk", "Büküm çizgisi", { std: "XY", d: S }, [
            line("b0", [at, neat(o.f.y0 - 5)], [at, neat(o.f.y1 + 5)]),
          ]),
          face: { f: `${ref("body")}/end` },
          fix: [neat(-o.len + 4), neat((o.f.y0 + o.f.y1) / 2), S],
          angle: o.a,
          r: neat(o.r),
          k: 0.44,
          pos: "mid",
        });
      },
    },
    place([0, 0, z.block + zc], [0, 0, 1], [0, -1, 0], [1, 0, 0]),
  );

  const whole = [...WHOLE, "gauge"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda, parça yuvarlanmış olarak gösterildi",
      "Parça kalıba ucu 90° bükülmüş olarak, bükülü ucu öne bakacak biçimde yukarıdan konur",
      "Yuvarlama ekseni hadde yönüne dik olmalı",
      "Yarık ve kanal her vardiyada yağlanacak",
      "Yükseklik kapanma takozlarıyla sınırlanır",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Yuvarlama kuvveti", `${f3(Math.round(o.F / 100) / 10)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Yuvarlama yolu", `${f3(Math.round(o.stroke * 10) / 10)} mm`],
    ],
  });
  return q;
}
