// The parts of a closed forging die and where they stand, from the answer of forge.js. Shown shut, with the forging and its flash between the
// blocks; z = 0 is the underside of the lower shoe. The blocks keep the drawing of the part: their shape comes from the part itself (feature "mold").
import { asmSpec, place, set } from "./machasm";
import { line, outline } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { capScrew, downwards, headed, sinkRound, upwards } from "./diemodel";
import { HEADS as SMALL } from "./mould";
import { longest } from "./mouldmodel";

const STEEL = "Çelik";
const HEADS = { ...SMALL, 20: [30, 20] };
const TABLE = 22; // holes for the M20 screws to the table and the ram
const RELIEF = 12; // round corners of the pockets
const NAMES = { block: "Ön dövme kalıbı", bar: "Ön şekil kalıbı" };
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

// The part as it was read, or the sample hub turned from its profile
export function drawn(m, p) {
  if (p.brep) return m.add("src", "imported", "Parça", { brep: p.brep, format: "BREP" });
  if (p.bar) {
    const { along, mid, prof } = p.bar;
    const at = (x, r) => (along ? [mid - r, x] : [x, mid + r]);
    const P = [at(prof[0][0], 0), ...prof.map((c) => at(...c)), at(prof.at(-1)[0], 0)];
    return m.add("src", "revolve", "Ön şekil", {
      sketch: m.sketch("srcsk", "Ön şeklin kesiti", { std: "XY", d: 0 }, [
        ...outline(P.map((c, i) => ({ id: i, p: c }))),
        { ...line("ax", at(prof[0][0] - 20, 0), at(prof.at(-1)[0] + 20, 0)), layer: "Konstrüksiyon" },
      ]),
      angle: 360,
      op: "new",
    });
  }
  return m.add("src", "revolve", "Parça", {
    sketch: m.sketch("srcsk", "Parça kesiti", { std: "XZ", d: 0 }, [
      ...outline(p.prof.map((c, i) => ({ id: i, p: c }))),
      { ...line("ax", [0, -50], [0, 60]), layer: "Konstrüksiyon" },
    ]),
    angle: 360,
    op: "new",
  });
}

export function forge(o) {
  const q = set(NAMES[o.stage] || "Dövme kalıbı");
  const early = o.early ? { early: o.early } : {};
  const { part: p, a, b, hu, hl, seat, T, M, deep, W, L, dp, db, tf, zf, mid, eject: e, posts, bolts } = o;
  const [mx, my] = mid;
  const [capD, capH] = HEADS[M];
  const zl = T - seat; // the lower block stands on this
  const zp = neat(zl + hl - zf); // z = 0 of the part
  const top = o.shut;
  const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
  const hold = o.hold.map(at);
  const cut = (metal) => ({ cast: { n: 1, pitch: 0, metal } });
  const size = [mx - a / 2, mx + a / 2, my - b / 2, my + b / 2, zf - hl, zf + tf + hu].map(neat);
  const here = (d, h = [[0, 0]]) => h.map((c) => ({ x: neat((c.x ?? c[0]) + mx), y: neat((c.y ?? c[1]) + my), d }));

  const block = (up) => {
    const [back, face] = up ? [size[5], neat(zf + tf)] : [size[4], neat(zf)];
    const s = up ? -1 : 1;
    const c0 = [size[0], up ? -size[3] : size[2]];
    const c1 = [size[1], up ? -size[2] : size[3]];
    const low = Math.min(back, face);
    const high = Math.max(back, face);
    const foot = up ? high : low;
    return {
      key: up ? "upper" : "lower",
      name: up ? "Üst kalıp lokması" : "Alt kalıp lokması",
      mat: STEEL,
      text: o.steel,
      build: (m) => {
        const src = drawn(m, p);
        const body = m.add("body", "mold", up ? "Üst boşluk" : "Alt boşluk", {
          target: src,
          ...early,
          shrink: o.sh,
          size,
          level: 0,
          keep: up ? "up" : "low",
          ...cut([o.slab, o.gutter]),
          hide: 1,
        });
        sinkRound(m, body, "taps", "Bağlama dişleri", here(0.85 * M, hold), up ? neat(back - deep) : back, deep);
        if (e && !up) {
          const c = [{ x: e.x, y: e.y }];
          sinkRound(m, body, "eject", "İtici deliği", [{ ...c[0], d: e.d }], back, neat(e.z - back + 0.2));
          sinkRound(m, body, "ejecthead", "İtici başı yuvası", [{ ...c[0], d: e.head + 1 }], back, e.he + e.lift);
        }
      },
      spec: {
        views: [
          up
            ? { id: "front", n: [0, 0, -1], x: [1, 0, 0], hidden: false }
            : { ...TOP, id: "front", at: undefined, hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [e && !up ? e.x : mx, 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [foot, s * my + b * 0.3], dir: [up ? 1 : -1, 0], letter: "A" }],
        tols: [
          {
            v: "side",
            p: [face, s * my - b * 0.42],
            dir: [up ? -1 : 1, 0],
            rows: [{ c: "∥", v: "0,02", d: ["A"] }],
          },
        ],
        rough: [{ v: "side", p: [face, s * my + b * 0.42], dir: [up ? -1 : 1, 0], a: "Ra 0,8" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: c0, b: [c1[0], c0[1]], side: -1, tol: "h7" },
          { v: "front", k: "v", a: [c1[0], c0[1]], b: c1, side: 1, tol: "h7" },
          {
            v: "side",
            k: "h",
            a: [low, s * my - b / 2],
            b: [high, s * my - b / 2],
            side: -1,
            tol: "±0,05",
          },
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir`,
          `Çapak köprüsü ${f3(o.wf)} mm geniş, ${f3(tf)} mm kalın; dışında ${o.wg} mm geniş, toplam ${f3(o.tg)} mm yüksek çapak odası`,
          o.stage === "block"
            ? `Boşluğun köşeleri en az R${f3(o.early.r)}; bitirme kalıbının yuvarlatılmış köşeleri burada 1,2·R + 3,2 mm olacak`
            : "Boşluğun köşeleri en az R2, 50 mm'den derinse R5; metalin aktığı yönde parlatılacak, Ra 0,4",
          `Arkada ${hold.length}×M${M}, derinlik ${f3(deep - 2)}, köşelerden ${f3(neat(a / 2 - Math.abs(o.hold[0][0])))} mm`,
          ...(e && !up
            ? [
                `İtici deliği Ø${e.d} H7, ortadan x = ${f3(e.x - mx)}, y = ${f3(e.y - my)} mm; arkadan havşa Ø${e.head + 1}, derinlik ${e.he + e.lift}`,
              ]
            : []),
          "Dövmeden önce 150-250 °C'ye ısıtılacak",
        ],
      },
    };
  };
  const spot = place([neat(-mx), neat(-my), zp]);
  q.add(block(false), spot);
  q.add(block(true), spot);
  q.add(
    {
      key: "part",
      name:
        o.stage === "block"
          ? `${o.name || "Dövme parça"}, ön dövülmüş`
          : o.stage === "bar"
            ? `${o.name || "Dövme parça"}, ön şekil`
            : `${p.name || "Dövme parça"}, çapağıyla`,
      mat: o.metal,
      text: o.alloy,
      std: "Ürün",
      build: (m) => {
        const src = drawn(m, p);
        m.add("body", "mold", "Parça, sıcak ölçüde", {
          target: src,
          ...early,
          shrink: o.sh,
          size,
          level: 0,
          keep: "part",
          ...cut([o.land]),
          hide: 1,
        });
      },
    },
    spot,
  );

  // ---------- shoes ----------
  const nest = (m, body, z, h) => {
    m.add("nest", "extrude", "Lokma yuvası", {
      sketch: m.sketch(
        "nestsk",
        "Lokma yuvası taslağı",
        { std: "XY", d: neat(z) },
        box4(-a / 2, -b / 2, a / 2, b / 2).map((c, i, C) => line(`n${i}`, c, C[(i + 1) % 4])),
      ),
      op: "cut",
      h,
      flip: 1,
      target: body,
    });
    const C = [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: (i * a) / 2, y: (j * b) / 2, d: RELIEF })));
    sinkRound(m, body, "relief", "Köşe boşlukları", C, z, h);
  };
  const shoe = (up) =>
    platePart({
      key: up ? "shoeu" : "shoel",
      name: up ? "Üst pabuç" : "Alt pabuç",
      mat: "42CrMo4 (ıslah)",
      text: "42CrMo4, 1000 MPa",
      t: T,
      tolT: "±0,05",
      P: box4(-W / 2, -L / 2, W / 2, L / 2),
      cutX: hold[0].x,
      dims: [
        { v: "front", k: "h", a: [-a / 2, b / 2], b: [a / 2, b / 2], side: 1, tol: "H7" },
        { v: "front", k: "v", a: [a / 2, -b / 2], b: [a / 2, b / 2], side: 1, tol: "H7" },
      ],
      holes: [
        ...posts.map((c) => ({ ...at(c), d: up ? db : dp, fit: "H7" })),
        ...hold.map((c) => ({ ...c, d: M + 1, text: `Ø${M + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}` })),
        ...bolts.map((c) => ({ ...at(c), d: TABLE })),
        ...(e && !up ? [{ x: neat(e.x - mx), y: neat(e.y - my), d: e.d + 2 }] : []),
      ],
      notes: [
        `Lokma yuvası ortada, derinlik ${seat} mm; köşelerde Ø${RELIEF} boşluk`,
        "Sütun delikleri iki pabuçta birlikte işlenecek",
      ],
      extra: (m, body) => {
        nest(m, body, up ? 0 : T - seat, seat);
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          hold.map((c) => ({ ...c, d: capD + 2 })),
          up ? T - capH - 1 : 0,
          capH + 1,
        );
      },
    });
  q.add(shoe(false), place([0, 0, 0]));
  q.add(shoe(true), place([0, 0, neat(top - T)]));
  const len = longest(T - seat - capH - 1 + deep - 2);
  q.add(
    capScrew("bolt", M, len, HEADS[M]),
    ...hold.map((c) => upwards([c.x, c.y, capH + 1])),
    ...hold.map((c) => downwards([c.x, c.y, neat(top - capH - 1)])),
  );

  // ---------- pillars ----------
  const lp = neat(top - 5);
  q.add(
    cylPart("post", `Kılavuz sütun Ø${dp}×${f3(lp)}`, dp, lp, { mat: STEEL, text: "1.7131, 60 HRC", std: "ISO 9182" }),
    ...posts.map((c) => upwards([neat(c[0]), neat(c[1]), 0])),
  );
  q.add(
    cylPart("bush", `Kılavuz burç Ø${dp}/${db}×${T}`, db, T, {
      mat: "Pirinç",
      text: "CuSn12",
      di: dp,
      std: "ISO 9448",
    }),
    ...posts.map((c) => upwards([neat(c[0]), neat(c[1]), neat(top - T)])),
  );
  if (e) {
    const le = neat(zp + e.z - zl - e.he);
    q.add(
      headed("eject", `İtici Ø${e.d}×${f3(le)}`, e.d, [e.head, e.he], le, {
        text: "1.2344, 50 HRC",
        std: "Presin iticisi basar",
      }),
      upwards([neat(e.x - mx), neat(e.y - my), neat(zl + e.he)]),
    );
  }

  const whole = ["bolt", "post", "bush", "eject"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-W / 2, 0], b: [W / 2, 0], side: -1 },
      { v: "front", k: "v", a: [-W / 2, 0], b: [-W / 2, neat(top)], side: -1 },
      { v: "left", k: "h", a: [-L / 2, 0], b: [L / 2, 0], side: -1 },
    ],
    notes: [
      `Kalıp kapalı gösterildi; lokmalar birbirine değmez, aralarında ${f3(tf)} mm çapak kalır. Aralık presin kapalı yüksekliğiyle ayarlanır`,
      `Malzeme ${o.alloy}, dövme sıcaklığı ${o.T0[0]}-${o.T0[1]} °C, çekme payı % ${f3(o.sh)}`,
      `Takoz Ø${o.stock.d}×${f3(Math.ceil(o.stock.L * 10) / 10)} mm`,
      "Bir sütun 4 mm kaçıktır; yarımlar ters takılamaz",
      o.stage === "bar"
        ? "Çubuk birkaç vuruşta, her vuruştan sonra 90° çevrilerek biçimlenir; sonra ön dövme ya da bitirme kalıbına yatık konur"
        : o.stage === "block"
          ? "Ön dövülen parça çapağıyla birlikte, soğumadan bitirme kalıbına konur"
          : "Çapak ayrı bir kesme kalıbında alınır",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Pres", `${o.press} kN`],
      ["Dövme kuvveti", `${Math.round(o.F / 1000)} kN`],
      ["Kapalı yükseklik", `${f3(top)} mm`],
    ],
  });
  return q;
}
