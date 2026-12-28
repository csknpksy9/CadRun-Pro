// The parts of a hemming die and where they stand, from the answer of diehem.js: two stations with their hems towards the middle,
// the second one turned round. Shown closed, with the part in both.
import { asmSpec, place, set } from "./machasm";
import { line } from "./machmodel";
import { ISO, LEFT, SECTION, geoTol } from "./machparts";
import { PINS } from "./diecalc";
import { blockPart, spread } from "./diebendmodel";
import { WHOLE, across, fitting, frame, holding, seats } from "./dieframe";
import { capScrew, pin, upwards } from "./diemodel";
import { entities } from "./dieshape";

const STEEL = "Çelik";
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const half = (o) => place(o, [-1, 0, 0], [0, -1, 0]);
const xy = (L) => L.map((p) => [p.x, p.y]);

export function dieHem(o) {
  const q = set("Kenar kıvırma kalıbı");
  const { S, g, ds, t1, t2, tb, Ha, Lf, side, Tb, X, Y, thick, xm } = o;
  const [capD, capH] = o.CAP;
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const { into, drive, tap, tapped, dowel } = holding(ds);
  const head = capH + 1;
  const y = [-Y, Y];
  const z = { anvil: t1, bed: t1 + Ha };
  z.back = z.bed + o.top;
  z.top = z.back + tb;
  z.end = z.top + t2;
  const world = (s, L) => L.map((p) => ({ x: neat(s * (g - p.x) * -1), y: neat(s * p.y) }));
  const both = (L) => [...world(1, L), ...world(-1, L)]; // from a station to the die

  // ---------- lower half ----------
  const xa = [-Lf + 14, side - 14];
  const ax = xa[1] - xa[0] >= 3 * ds ? xa : [(side - Lf) / 2];
  const ay = spread(Y, 14);
  const scr = ax.flatMap((x) => ay.map((v) => ({ x, y: v })));
  const dow = [
    { x: ax[0], y: -Y + 14 + 2.4 * ds },
    { x: ax.at(-1), y: Y - 14 - 2.4 * ds },
  ];
  const ys = Array.from({ length: o.ns }, (_, i) => neat(-Y + 12 + ((2 * Y - 24) * i) / (o.ns - 1)));
  const long = PINS.find((l) => l >= 12 + S + 3) || 24;
  const stand = long - S - 3 + 0.5;
  const zt = Ha - o.zs;
  const tie = fitting(Tb - head, into - 2);
  const row1 = (d) => ys.map((v) => ({ y: v, z: zt, d }));
  q.add(
    blockPart({
      key: "anvil",
      name: "Altlık",
      text: steel,
      hard,
      y,
      prof: [
        [-Lf, 0],
        [side, 0],
        [side, Ha],
        [-Lf, Ha],
      ],
      holes: [
        ...tapped(scr, 0),
        ...dowel(dow, 0),
        ...o.pins.map(([x, v]) => ({
          x,
          y: v,
          d: o.pinD,
          fit: "H7",
          z: Ha - stand,
          h: stand,
          label: "Yan dayama pimi deliği",
        })),
      ],
      extra: (m, b) => across(m, b, "ties", "Dayama cıvatası dişleri", -Lf, row1(tap), into),
      dims: [
        {
          v: "left",
          k: "dia",
          c: [-ys[0], zt],
          r: tap / 2,
          ang: 130,
          pre: `${ys.length}×`,
          text: `M${ds}, derinlik ${f3(into - 2)}`,
        },
        { v: "left", k: "v", a: [Y, 0], b: [-ys[0], zt], side: 1, tol: "±0,1" },
      ],
      tols: [{ v: "front", p: [-Lf * 0.4, Ha], dir: [0, 1], rows: [row("∥", geoTol(Lf + side, 6), "A")] }],
      rough: [{ v: "front", p: [-Lf * 0.7, Ha], dir: [0, 1], a: "Ra 0,8" }],
      notes: ["İki altlık eştir ve birlikte taşlanıp aynı yüksekliğe getirilir"],
    }),
    place([-g, 0, z.anvil]),
    half([g, 0, z.anvil]),
  );
  const Hs = o.deep + o.up;
  const zh = o.deep - o.zs;
  q.add(
    blockPart({
      key: "stop",
      name: "Karşı dayama",
      text: "C45, 50 HRC",
      hard: "50 HRC",
      y,
      prof: [
        [-Tb, 0],
        [0, 0],
        [0, Hs, 1],
        [-Tb, Hs],
      ],
      extra: (m, b) => {
        across(
          m,
          b,
          "bores",
          "Cıvata delikleri",
          -Tb,
          ys.map((v) => ({ y: v, z: zh, d: ds + 1 })),
          Tb,
        );
        across(
          m,
          b,
          "caps",
          "Cıvata havşaları",
          -Tb,
          ys.map((v) => ({ y: v, z: zh, d: capD + 2 })),
          head,
        );
      },
      dims: [
        {
          v: "left",
          k: "dia",
          c: [-ys[0], zh],
          r: (capD + 2) / 2,
          ang: 130,
          pre: `${ys.length}×`,
          text: `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${head}`,
        },
        { v: "left", k: "v", a: [Y, 0], b: [-ys[0], zh], side: 1, tol: "±0,1" },
        ...ys.map((v) => ({ v: "left", k: "h", a: [Y, 0], b: [-v, zh], side: -1 })),
      ],
      rough: [{ v: "front", p: [0, Hs * 0.8], dir: [1, 0], a: "Ra 1,6" }],
      notes: ["Sacın arka kenarı bu yüze dayanır, yan itmeyi karşılar"],
    }),
    place([-g - Lf, 0, z.bed - o.deep]),
    half([g + Lf, 0, z.bed - o.deep]),
  );
  q.add(
    capScrew("boltt", ds, tie, o.CAP),
    ...ys.map((v) => place([-g - Lf - Tb + head, v, z.bed - o.zs])),
    ...ys.map((v) => half([g + Lf + Tb - head, -v, z.bed - o.zs])),
  );
  if (o.pins.length)
    q.add(
      pin("gauge", o.pinD, long),
      ...xy(both(o.pins.map(([x, v]) => ({ x, y: v })))).map(([a, b]) => upwards([a, b, z.bed + S + 3 - long])),
    );
  const lower = both(scr);
  const lowPins = both(dow);

  // ---------- punches ----------
  const seat = (xl, xr, s) => {
    const x = neat((xl + xr) / 2);
    return seats(x, s * (x - g) - xm, Y, ds, o.apart);
  };
  const sa = seat(o.xlA, o.xrA, 1);
  const sb = seat(o.xlB, o.xrB, -1);
  q.add(
    blockPart({
      key: "fold",
      name: "Yatırma zımbası, 45°",
      text: steel,
      hard,
      y,
      prof: [
        [o.xrA, 0],
        [o.xrA, o.HA],
        [o.xlA, o.HA],
        [o.xlA, neat(o.zf - o.zr)],
        ...(o.xlA < o.xf - 0.01 ? [[neat(o.xf), neat(o.zf - o.zr)]] : []),
      ].reverse(),
      holes: [...tapped(sa.scr, o.HA - into), ...dowel(sa.dow, o.HA - drive)],
      dims: [{ v: "front", k: "v", a: [o.xrA, 0], b: [Math.max(o.xlA, o.xf), o.zf - o.zr], side: 1 }],
      rough: [
        { v: "front", p: [(o.xrA + Math.max(o.xlA, o.xf)) / 2, (o.zf - o.zr) / 2], dir: [-0.7, -0.7], a: "Ra 0,4" },
      ],
      notes: ["Eğik yüz 45° ±0,2°, parlak"],
    }),
    place([-g, 0, z.bed + o.zr]),
  );
  q.add(
    blockPart({
      key: "press",
      name: "Ezme zımbası",
      text: steel,
      hard,
      y,
      prof: [
        [o.xlB, 0, 2],
        [o.xrB, 0],
        [o.xrB, o.Hb],
        [o.xlB, o.Hb],
      ],
      holes: [...tapped(sb.scr, o.Hb - into), ...dowel(sb.dow, o.Hb - drive)],
      tols: [
        { v: "front", p: [o.xlB + (o.xrB - o.xlB) * 0.6, 0], dir: [0, -1], rows: [row("∥", geoTol(2 * Y, 6), "A")] },
      ],
      rough: [{ v: "front", p: [o.xlB + (o.xrB - o.xlB) * 0.85, 0], dir: [0, -1], a: "Ra 0,4" }],
      notes: [`Kapanınca altlıktan ${f3(+thick.toFixed(1))} mm yukarıda durur`],
    }),
    half([g, 0, z.bed + thick]),
  );
  for (const p of q.parts.slice(-1)) p.spec.datums = [{ v: "front", p: [o.xlB + 8, o.Hb], dir: [0, 1], letter: "A" }];
  const upper = [...world(1, sa.scr), ...world(-1, sb.scr)];
  const upPins = [...world(1, sa.dow), ...world(-1, sb.dow)];
  const bx = [neat(-g + o.xlA), neat(g - o.xlB)];
  const { dims } = frame(q, {
    ...o,
    z,
    lower,
    lowPins,
    upper,
    upPins,
    bx,
    by: Y,
    shankNote: "Bağlama sapı iki istasyonun ortak basınç merkezinde",
  });

  // ---------- the part in both stations ----------
  const y0 = neat(o.f.y0 - 5);
  const y1 = neat(o.f.y1 + 5);
  const bent = (key, name, turn, r) => ({
    key,
    name,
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
      m.add("bend", "smbend", "Kıvırma", {
        sketch: m.sketch("bsk", "Büküm çizgisi", { std: "XY", d: S }, [line("b0", [0, y0], [0, y1])]),
        face: { f: `${ref("body")}/end` },
        fix: [neat(-Lf + 4), neat((o.f.y0 + o.f.y1) / 2), S],
        angle: turn,
        r: neat(r),
        k: 0.44,
        pos: "mid",
      });
    },
  });
  q.add(bent("part1", "Parça, 135° yatırılmış", 135, o.r0), place([-g, 0, z.bed]));
  q.add(bent("part2", "Parça, bitmiş", 180, o.rf), half([g, 0, z.bed]));

  const whole = [...WHOLE, "boltt", "gauge"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda; solda yatırma, sağda ezme istasyonu",
      "Parça kalıba kenarı 90° bükülmüş olarak girer (tek yanlı L kalıbı)",
      "Parça ikinci istasyona yatay düzlemde yarım tur döndürülerek konur",
      "Yükseklik kapanma takozlarıyla sınırlanır",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Yatırma / ezme kuvveti", `${f3(Math.round(o.Fa / 100) / 10)} / ${f3(Math.round(o.Fb / 100) / 10)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Ezilmiş kalınlık", `${f3(+thick.toFixed(1))} mm`],
    ],
  });
  return q;
}
