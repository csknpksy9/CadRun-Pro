// The parts of a powder pressing die and where they stand, from the answer of powder.js. Shown at the end of the stroke, with the pressed part between
// the punches. In `world` heights z = 0 is the top of the die; the whole is lifted at the end so that it stands on the ground.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, box4, cylPart, platePart } from "./machparts";
import { capScrew, downwards, pin, sink, sinkRound, upwards } from "./diemodel";
import { circleLoop, entities, mirrored, points, toEdge } from "./dieshape";
import { disk } from "./extrusionmodel";
import { longest } from "./mouldmodel";

const STEEL = "Çelik";
const TOOL = { mat: STEEL, text: "1.3344 PM, 62 HRC" };
const PLATE = { mat: "42CrMo4 (ıslah)", text: "42CrMo4, 1000 MPa" };
const LIP = 7; // shoulder of the die ring
const LIPH = 10;
const COVER = 12;
const HEAD = 8; // of a core rod
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const ring = (r, n, a0 = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = a0 + (2 * Math.PI * i) / n;
    return [neat(r * Math.cos(a)), neat(r * Math.sin(a))];
  });

export function powder(o) {
  const q = set("Toz presleme kalıbı");
  const { loops, hub, h1, h2, H, X, E, Hd, a, b, c, d, play, footI, footO, footU, cd, db, xp, W, L } = o;
  const [outer, ...holes] = loops;
  const inner = hub || outer;
  const beside = o.beside.map((i) => holes[i]); // holes in the flange alone
  const core = holes.filter((l) => !beside.includes(l));
  const half = neat(play / 2);
  const Tb = 35; // lower plate
  const Tc = HEAD + 14; // plate of the core rods
  const Tm = 30; // middle plate, carries the punch of the flange
  const Tu = 35;

  // ---------- heights ----------
  const under = neat(-Hd - COVER - E - 5); // the die comes down to here
  const oBase = hub ? neat(under - footO.t) : 0; // underside of the flange of the outer lower punch
  const mBase = hub ? neat(oBase - Tm) : 0;
  const iBase = neat((hub ? mBase - 6 : under) - footI.t); // and of the inner one: the top of the lower plate
  const bBase = neat(iBase - Tb);
  const cBase = neat(bBase - (holes.length ? Tc : 0));
  const lift = -cBase;
  const at = (x, y, z) => [x, y, neat(z + lift)];
  const uBase = 12; // underside of the flange of the upper punch
  const uTop = neat(uBase + footU.t);
  const top = neat(uTop + Tu);
  const posts = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * xp, j * (L / 2 - db / 2 - 8)]));
  const spots = (f) => ring(f.rb, 4, Math.PI / 4);
  const dowels = (f) => ring(f.rb, 2, 0.12);
  const hole = (C, dia, more) => C.map(([x, y]) => ({ x, y, d: dia, ...more }));

  // ---------- punches ----------
  // Lies with its flange down; `shape` is what it presses with, `gone` what goes through it
  const punch = ({ key, name, shape, gone, f, tall, notes = [], loose = [], past = [] }) => {
    const p = disk({
      key,
      name,
      ...TOOL,
      d: f.d,
      tol: "h9",
      t: f.t,
      tolT: "±0,02",
      holes: [
        ...hole(spots(f), f.M + 1, { text: `Ø${f.M + 1}, havşa Ø${f.hd + 1} derinlik ${f.hk + 1}` }),
        ...hole(dowels(f), 6, { fit: "H7" }),
      ],
      notes: [
        `Çalışan biçim kalıp boşluğundan çapta ${f3(play)} mm küçük, deliklerde ${f3(play)} mm büyük; 3B modelden tel erozyonla kesilir, sonra parlatılır, Ra 0,2`,
        `Toplam yükseklik ${f3(tall)} mm; basan yüz eksene 0,005 mm içinde dik`,
        ...notes,
      ],
      extra: (m, body) => {
        m.add("nose", "extrude", "Zımba gövdesi", {
          sketch: m.sketch("nosesk", "Zımba kesiti", { std: "XY", d: 0 }, entities(shape)),
          op: "add",
          h: neat(tall),
          off: -half,
          target: body,
        });
        if (gone.length) sink(m, body, "core", "Maça yuvaları", gone, 0, neat(tall), half);
        if (past.length) sink(m, body, "past", "Yan maçaların geçişi", past, 0, f.t, neat(half + 0.25));
        if (loose.length) sink(m, body, "free", "Maça boşluğu", loose, 0, neat(tall * 0.5), neat(half + 0.25));
        sinkRound(m, body, "caps", "Cıvata havşaları", hole(spots(f), f.hd + 1), neat(f.t - f.hk - 1), f.hk + 1);
      },
    });
    p.spec.dims.push({ v: "side", k: "h", a: [0, f.d / 2], b: [neat(tall), 0], side: 1, tol: "+0,1/0" });
    return p;
  };
  const flip = (l) => mirrored(l);
  q.add(
    punch({
      key: "upper",
      name: "Üst zımba",
      shape: flip(outer),
      gone: holes.map(flip),
      loose: holes.map(flip),
      f: footU,
      tall: uTop + X,
      notes: ["Yüze bakılarak çizildi"],
    }),
    place(at(0, 0, uTop), [1, 0, 0], [0, -1, 0], [0, 0, -1]),
  );
  q.add(
    punch({
      key: "inner",
      name: hub ? "Göbek alt zımbası" : "Alt zımba",
      shape: inner,
      gone: core,
      loose: core,
      past: beside,
      f: footI,
      tall: -X - H - iBase,
    }),
    place(at(0, 0, iBase)),
  );
  if (hub)
    q.add(
      punch({
        key: "outer",
        name: "Flanş alt zımbası",
        shape: outer,
        gone: [hub, ...beside],
        loose: [hub, ...beside],
        f: footO,
        tall: -X - h2 - oBase,
      }),
      place(at(0, 0, oBase)),
    );

  // ---------- die ----------
  q.add(
    disk({
      key: "insert",
      name: "Kalıp göbeği",
      mat: STEEL,
      text: o.insert,
      d: 2 * b,
      tol: `+${f3(2 * d)}`,
      t: Hd,
      tolT: "±0,02",
      notes: [
        `Boşluk son parçadan % ${f3(Math.abs(1 - o.k) * 100)} ${o.k < 1 ? "küçüktür" : "büyüktür"}; genleşme % ${f3(o.e)}, sinterleme % ${f3(o.s)}`,
        "Boşluk tel erozyonla kesilir ve basma yönünde parlatılır, Ra 0,1; ağzı R0,2",
        `Dış çap bilezikten ${f3(2 * d)} mm büyük taşlanır; bilezik 400 °C'ye ısıtılıp geçirilir`,
      ],
      extra: (m, body) => sink(m, body, "open", "Kalıp boşluğu", [outer], 0, Hd),
    }),
    place(at(0, 0, -Hd)),
  );
  const plateBolts = ring(c + LIP + 8 + 4, 6, Math.PI / 6);
  q.add(
    disk({
      key: "ring",
      name: "Kalıp bileziği",
      mat: "1.2344 sıcak iş çeliği",
      text: "1.2344, 45 HRC",
      d: 2 * c,
      tol: "g6",
      t: Hd,
      tolT: "±0,02",
      holes: [{ x: 0, y: 0, d: 2 * b, fit: "H6", main: 1 }],
      notes: [`Altta Ø${f3(2 * (c + LIP))}×${LIPH} omuz`],
      extra: (m, body) =>
        m.add("lip", "extrude", "Omuz", {
          sketch: m.sketch("lipsk", "Omuz taslağı", { std: "XY", d: 0 }, [
            ...entities(circleLoop([0, 0], 2 * (c + LIP)), "o"),
            ...entities(circleLoop([0, 0], 2 * b), "i"),
          ]),
          op: "add",
          h: LIPH,
          target: body,
        }),
    }),
    place(at(0, 0, -Hd)),
  );
  const square = (more) => platePart({ ...PLATE, P: box4(-W / 2, -L / 2, W / 2, L / 2), ...more });
  const main = (dia) => ({ x: 0, y: 0, d: neat(dia), fit: "H7", main: 1 });
  q.add(
    square({
      key: "table",
      name: "Kalıp plakası",
      t: Hd,
      holes: [main(2 * c), ...hole(posts, db, { fit: "H7" })],
      notes: [
        `Altta Ø${f3(2 * (c + LIP) + 1)}×${LIPH} omuz yuvası ve 6×M8, derinlik 18`,
        "Presin alt silindirine bağlanır; kalıbı doldurma ve sıyırma için indirip kaldırır",
      ],
      extra: (m, body) => {
        sinkRound(m, body, "lip", "Omuz yuvası", hole([[0, 0]], 2 * (c + LIP) + 1), 0, LIPH);
        sinkRound(m, body, "taps", "Dişler", hole(plateBolts, 6.8), 0, 20);
      },
    }),
    place(at(0, 0, -Hd)),
  );
  q.add(
    disk({
      key: "cover",
      name: "Kalıp tutucu bilezik",
      ...PLATE,
      d: 2 * (c + LIP + 20),
      t: COVER,
      holes: [
        { x: 0, y: 0, d: neat(2 * a + 4), main: 1 },
        ...hole(plateBolts, 9, { text: "Ø9, havşa Ø15 derinlik 9" }),
      ],
      extra: (m, body) => sinkRound(m, body, "caps", "Havşalar", hole(plateBolts, 15), 0, 9),
    }),
    place(at(0, 0, -Hd - COVER)),
  );
  q.add(capScrew("cbolt", 8, 16, [13, 8]), ...plateBolts.map(([x, y]) => upwards(at(x, y, -Hd - COVER + 9))));

  // ---------- plates ----------
  const rodR = holes.length ? Math.max(...holes.map(reachOf)) + 16 : 0;
  const rodBolts = holes.length ? ring(rodR, 4, 0) : [];
  const threads =
    (f, turn = 1) =>
    (m, body, z, h) => {
      sinkRound(m, body, "taps", "Dişler", hole(spots(f), 0.85 * f.M), z, h);
      sinkRound(
        m,
        body,
        "dowels",
        "Pim delikleri",
        hole(
          dowels(f).map(([x, y]) => [x, turn * y]),
          6,
        ),
        z,
        h,
      );
    };
  q.add(
    square({
      key: "plateu",
      name: "Üst zımba plakası",
      t: Tu,
      holes: hole(posts, db, { fit: "H7" }),
      cutX: 0,
      notes: [`Altta 4×M${footU.M} ve 2×Ø6 H7, derinlik 20; zımbayla birlikte işlenir`],
      extra: (m, body) => threads(footU, -1)(m, body, 0, 20),
    }),
    place(at(0, 0, uTop)),
  );
  q.add(
    square({
      key: "plateb",
      name: "Alt plaka",
      t: Tb,
      holes: hole(posts, cd, { fit: "H7" }),
      cutX: 0,
      notes: [
        `Üstte 4×M${footI.M} ve 2×Ø6 H7, derinlik 20; zımbayla birlikte işlenir`,
        ...(holes.length ? ["Maça milleri için geçiş delikleri 3B modelden"] : []),
      ],
      extra: (m, body) => {
        if (holes.length) sink(m, body, "pass", "Maça geçişleri", holes, 0, Tb, 0.5);
        threads(footI)(m, body, Tb - 20, 20);
        if (holes.length) sinkRound(m, body, "rtaps", "Maça plakası dişleri", hole(rodBolts, 6.8), 0, 18);
      },
    }),
    place(at(0, 0, bBase)),
  );
  const screw = (key, f, C) => q.add(capScrew(key, f.M, longest(f.t - f.hk - 1 + 17), [f.hd, f.hk]), ...C);
  const dowel = (key, f, C) => q.add(pin(key, 6, 10 * Math.floor((f.t + 18) / 10)), ...C);
  const pinLen = (f) => 10 * Math.floor((f.t + 18) / 10);
  // the upper punch lies the other way up: what is at y on it stands at -y
  screw(
    "bolt",
    footU,
    spots(footU).map(([x, y]) => upwards(at(x, y, uBase + footU.hk + 1))),
  );
  dowel(
    "dowel",
    footU,
    dowels(footU).map(([x, y]) => downwards(at(x, -y, uBase + pinLen(footU) + 1))),
  );
  const low = (key, f, base) => {
    screw(
      `${key}bolt`,
      f,
      spots(f).map(([x, y]) => downwards(at(x, y, base + f.t - f.hk - 1))),
    );
    dowel(
      `${key}pin`,
      f,
      dowels(f).map(([x, y]) => downwards(at(x, y, base + f.t - 1))),
    );
  };
  low("i", footI, iBase);

  // ---------- the punch of the flange has a plate of its own ----------
  if (hub) {
    const gap = neat(mBase - iBase);
    const stops = posts
      .map(([x, y]) => [neat(x - Math.sign(x) * (db / 2 + 16)), y])
      .filter(([x]) => Math.abs(x) > footI.d / 2 + 14);
    q.add(
      square({
        key: "platem",
        name: "Flanş zımbası plakası",
        t: Tm,
        holes: [
          ...hole(posts, db, { fit: "H7" }),
          { x: 0, y: 0, d: neat(2 * Math.max(...[hub, ...beside].map(reachOf)) + 2) },
        ],
        cutX: 0,
        notes: [
          `Üstte 4×M${footO.M} ve 2×Ø6 H7, derinlik 20; zımbayla birlikte işlenir`,
          `Dolumda ${f3(o.F - o.F2 - h1)} mm yukarıda durur, basarken alttaki takozlara oturur`,
        ],
        extra: (m, body) => threads(footO)(m, body, Tm - 20, 20),
      }),
      place(at(0, 0, mBase)),
    );
    low("o", footO, oBase);
    const S = stops.length ? stops : ring(footI.d / 2 + 16, 4, Math.PI / 2);
    q.add(
      cylPart("stop", `Takoz Ø24×${f3(gap)}`, 24, gap, { mat: STEEL, text: "C45, 50 HRC" }),
      ...S.map(([x, y]) => upwards(at(x, y, iBase))),
    );
  }

  // ---------- core rods ----------
  if (holes.length) {
    const r = rodR;
    const near = Math.min(6, ...holes.flatMap((x, i) => holes.slice(i + 1).map((y) => apart(x, y))));
    const head = neat(Math.min(2.5, near * 0.35));
    const long = neat(-bBase); // from the underside of the lower plate to the top of the die
    const rod = (l, i) => ({
      key: `rod${i}`,
      name: holes.length > 1 ? `Maça mili ${i + 1}` : "Maça mili",
      ...TOOL,
      std: `Parlatılmış, Ra 0,1; boy ${f3(long + HEAD)}`,
      build: (m) => {
        const body = m.add("body", "extrude", "Maça mili", {
          sketch: m.sketch("sk", "Maça kesiti", { std: "XY", d: 0 }, entities(l)),
          op: "new",
          h: neat(long + HEAD),
        });
        m.add("head", "extrude", "Baş", {
          sketch: m.sketch("hsk", "Baş taslağı", { std: "XY", d: 0 }, entities(l)),
          op: "add",
          h: HEAD,
          off: head,
          target: body,
        });
      },
    });
    holes.forEach((l, i) => q.add(rod(l, i), place(at(0, 0, bBase - HEAD))));
    q.add(
      disk({
        key: "platec",
        name: "Maça plakası",
        ...PLATE,
        d: 2 * roundTo(r + 12, 1),
        t: Tc,
        holes: hole(rodBolts, 9, { text: "Ø9, havşa Ø15 derinlik 9" }),
        notes: [`Üstte maça başları için yuva, derinlik ${HEAD} H7, 3B modelden`],
        extra: (m, body) => {
          sink(m, body, "heads", "Baş yuvaları", holes, Tc - HEAD, HEAD, neat(head + 0.05));
          sinkRound(m, body, "caps", "Havşalar", hole(rodBolts, 15), 0, 9);
        },
      }),
      place(at(0, 0, cBase)),
    );
    q.add(
      capScrew("rbolt", 8, longest(Tc - 9 + 16), [13, 8]),
      ...rodBolts.map(([x, y]) => upwards(at(x, y, cBase + 9))),
    );
  }

  // ---------- columns ----------
  const tall = neat(top - bBase - 4);
  q.add(
    cylPart("post", `Kılavuz sütun Ø${cd}×${f3(tall)}`, cd, tall, {
      mat: STEEL,
      text: "1.7131, 60 HRC",
      std: "ISO 9182",
    }),
    ...posts.map(([x, y]) => upwards(at(x, y, bBase))),
  );
  const bush = (key, t, z) =>
    q.add(
      cylPart(key, `Kılavuz burç Ø${cd}/${db}×${f3(t)}`, db, t, {
        mat: "Pirinç",
        text: "CuSn12",
        di: cd,
        std: "ISO 9448",
      }),
      ...posts.map(([x, y]) => upwards(at(x, y, z))),
    );
  bush("bushd", Hd, -Hd);
  bush("bushu", Tu, uTop);
  if (hub) bush("bushm", Tm, mBase);

  // ---------- the pressed part ----------
  q.add(
    {
      key: "part",
      name: `${o.name || "Parça"}, kalıptaki ölçüsüyle`,
      mat: STEEL,
      text: o.powder,
      std: "Ürün",
      build: (m) => {
        const body = m.add("body", "extrude", "Flanş", {
          sketch: m.sketch(
            "sk",
            "Kesit",
            { std: "XY", d: neat(h1) },
            loops.flatMap((l, i) => entities(l, `l${i}_`)),
          ),
          op: "new",
          h: neat(h2),
        });
        if (hub)
          m.add("hub", "extrude", "Göbek", {
            sketch: m.sketch(
              "hsk",
              "Göbek kesiti",
              { std: "XY", d: 0 },
              [hub, ...core].flatMap((l, i) => entities(l, `l${i}_`)),
            ),
            op: "add",
            h: neat(h1),
            target: body,
          });
      },
    },
    place(at(0, 0, -X - H)),
  );

  const whole = [
    "cbolt",
    "bolt",
    "dowel",
    "ibolt",
    "ipin",
    "obolt",
    "opin",
    "rbolt",
    "post",
    "bushd",
    "bushu",
    "bushm",
    "stop",
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-W / 2, 0], b: [W / 2, 0], side: -1 },
      { v: "front", k: "v", a: [-W / 2, 0], b: [-W / 2, neat(top + lift)], side: -1 },
      { v: "left", k: "h", a: [-L / 2, 0], b: [L / 2, 0], side: -1 },
    ],
    notes: [
      "Basma sonunda gösterildi; sıyırırken kalıp plakası " + f3(E) + " mm aşağı iner",
      `Dolum derinliği ${f3(o.F)} mm${hub ? `, flanşta ${f3(o.F2)} mm` : ""}; üst zımba kalıba ${f3(X)} mm girer`,
      `Pres yoğunluğu ${f3(o.rho)} g/cm³, basınç ${Math.round(o.p)} MPa`,
      "Basma yüksekliği presin mekanik dayamalarıyla ayarlanır",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${o.press} kN`],
      ["Pres kuvveti", `${Math.round(o.N)} kN`],
      ["Dolum oranı", f3(+(o.F / H).toFixed(2))],
    ],
  });
  return q;
}
const reachOf = (loop) => Math.max(...points(loop, 4).map((p) => Math.hypot(...p)));
const apart = (a, b) => Math.min(...points(a, 6).map((p) => toEdge(p, points(b, 6))));
const roundTo = (x, s) => Math.ceil(x / s - 1e-9) * s;
