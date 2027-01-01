// The parts of an extrusion blow mould and where they stand, from the answer of blow.js. Shown closed: the bottle stands upright, the halves open
// along X, z = 0 is the underside of the mould. Each half is described in its own frame: x across, y up the bottle, z from the parting face to the back.
import { asmSpec, place, set } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, box4, cylPart, platePart, under } from "./machparts";
import { capScrew, downwards, pin, sinkRound, upwards } from "./diemodel";
import { BLOW } from "./blow";
import { HEADS } from "./mould";
import { PIPE, across, along, longest, nipple } from "./mouldmodel";

const STEEL = "Çelik";
const DN = 12;
const DW = 10;
const SEAT = 30; // depth of the holes for pillars and bushes
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const row = (c, v, ...d) => ({ c, v, d });

// The part as it was read, or the sample bottle turned from its profile
function drawn(m, p) {
  if (p.brep) return m.add("src", "imported", "Parça", { brep: p.brep, format: "BREP" });
  const turn = (key, name, P, more) =>
    m.add(key, "revolve", name, {
      sketch: m.sketch(`${key}sk`, `${name} kesiti`, { std: "YZ", d: 0 }, [
        ...outline(P.map((c, i) => ({ id: `${key}${i}`, p: c }))),
        axis(0, -5, 160),
      ]),
      angle: 360,
      ...more,
    });
  const src = turn("src", "Şişe", p.prof.out, { op: "new" });
  turn("srcin", "İç boşluk", p.prof.in, { op: "cut", target: src });
  return src;
}

export function blow(o) {
  const q = set(`Şişirme kalıbı, ${o.n} gözlü`);
  const { part: p, H, W, T, d, cav, base, yb, yn, lines, posts, pockets, db, bore, Lt } = o;
  const X = W / 2;
  const { M, plate, over, knife } = BLOW;
  const [capD, capH] = HEADS[M];
  const [pipe, tap] = PIPE[d];
  const right = place([0, 0, neat(-base)], [0, 1, 0], [0, 0, 1], [1, 0, 0]);
  const left = place([0, 0, neat(-base)], [0, -1, 0], [0, 0, 1], [-1, 0, 0]);
  const halves = [right, left];
  const both = (...P) => halves.flatMap((h) => P.map((c) => under(h, c)));
  const xs = X - 16;
  const xg = X - 18;
  const xd = X - 36;
  const zones = [
    ["base", "Dip bloğu", base, yb],
    ["body", "Gövde bloğu", yb, yn],
    ["neck", "Boyun bloğu", yn, H],
  ];
  // screws at the back of a block: two rows, one when it is low
  const levels = (a, b) => (b - a >= 46 ? [a + 14, b - 14] : [(a + b) / 2]);
  const screws = zones.flatMap(([, , a, b]) =>
    levels(a, b).flatMap((y) => [-1, 1].map((i) => ({ x: i * xs, y: neat(y) }))),
  );
  const dowels = zones.flatMap(([, , a, b]) => [-1, 1].map((i) => ({ x: i * xd, y: neat((a + b) / 2) })));
  const guides = posts.flatMap((y) => [-1, 1].map((i) => ({ x: i * xg, y })));
  const caps = [-1, ...(o.n > 1 ? [0] : []), 1].map((i) => ({ x: i * xs, z: 25 }));
  const within = (C, a, b) => C.filter((c) => c.y > a && c.y < b);
  const into = 2 * M;

  const block = (side, [zone, name, a, b]) => {
    const L = lines[zone];
    const S = within(screws, a, b);
    const D = within(dowels, a, b);
    const G = zone === "body" ? guides : [];
    const cuts = pockets.filter((c) => c[1] < b && c[3] > a);
    const dg = side > 0 ? BLOW.post : BLOW.bush;
    const metal = zone === "body" && o.metal === "al" ? ["Alüminyum", "7075-T6"] : [STEEL, "1.2311, 1080 MPa"];
    const seen = (c) => [-c[0], c[1]]; // the drawing looks at the parting face
    return {
      key: `${zone}${side > 0 ? "r" : "l"}`,
      name: `${name}, ${side > 0 ? "sütunlu" : "burçlu"} yarım`,
      mat: metal[0],
      text: metal[1],
      build: (m) => {
        const src = drawn(m, p);
        const body = m.add("body", "blow", name, {
          target: src,
          shrink: o.sh,
          size: [-X, X, a, b, T].map(neat),
          at: cav.map(neat),
          side,
          land: o.land,
          deep: neat(o.deep),
          pockets: cuts.map((c) => c.map(neat)),
          hide: 1,
        });
        const wet = L.map((c) => ({ ...c, d }));
        across(m, body, "water", "Soğutma kanalları", wet, -X, X);
        const ports = L.map((c) => ({ ...c, d: tap }));
        across(m, body, "port1", "Rakor dişleri", ports, X - DN, X);
        across(m, body, "port2", "Rakor dişleri", ports, -X, -X + DN);
        sinkRound(
          m,
          body,
          "taps",
          "Bağlama dişleri",
          S.map((c) => ({ ...c, d: neat(0.85 * M) })),
          T - into,
          into,
        );
        sinkRound(
          m,
          body,
          "dowels",
          "Pim delikleri",
          D.map((c) => ({ ...c, d: DW })),
          T - 13,
          13,
        );
        sinkRound(
          m,
          body,
          "guides",
          side > 0 ? "Sütun delikleri" : "Burç delikleri",
          G.map((c) => ({ ...c, d: dg })),
          0,
          SEAT,
        );
        if (zone === "neck")
          along(
            m,
            body,
            "ktaps",
            "Çakı plakası dişleri",
            caps.map((c) => ({ ...c, d: 5 })),
            neat(H - 14),
            neat(H),
          );
      },
      spec: {
        views: [
          { id: "front", n: [0, 0, -1], x: [-1, 0, 0], hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [neat(cav[0]), 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [T, neat(a + (b - a) * 0.3)], dir: [1, 0], letter: "A" }],
        tols: [{ v: "side", p: [0, neat(b - (b - a) * 0.08)], dir: [-1, 0], rows: [row("∥", "0,02", "A")] }],
        rough: [{ v: "side", p: [T, neat(b - (b - a) * 0.2)], dir: [1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [-X, a], b: [X, a], side: -1 },
          { v: "front", k: "v", a: [-X, a], b: [-X, b], side: -1, tol: "±0,02" },
          { v: "side", k: "h", a: [0, a], b: [T, a], side: -1, tol: "±0,02" },
          ...G.slice(0, 1).flatMap((c) => [
            { v: "front", k: "dia", c: seen([c.x, c.y]), r: dg / 2, ang: 40, pre: `${G.length}×`, tol: "H7" },
            { v: "front", k: "v", a: [X, a], b: seen([c.x, c.y]), side: 1, tol: "±0,01" },
          ]),
          ...(G.length
            ? [
                {
                  v: "front",
                  k: "h",
                  a: seen([xg, G[0].y]),
                  b: seen([-xg, G[0].y]),
                  side: 1,
                  tol: "±0,01",
                },
              ]
            : []),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Boşluk 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir`,
          `${o.plastic}: boşluk yüzeyi ince kumlanacak (hava kaçsın), ayırma yüzeyinde ${f3(o.vent)} mm derin hava kanalları, çevrenin yarısı boyunca`,
          ...(cuts.length
            ? [`Kesme kenarı ${f3(o.land)} mm geniş, 45° eğimle iner; çapak yuvası ${f3(o.deep)} mm derin`]
            : []),
          `Soğutma kanalı Ø${d}, boydan boya; ${L.map((c) => `alt kenardan ${f3(c.y - a)}, ayırma yüzeyinden ${f3(c.z)}`).join(" ; ")} mm`,
          `Kanal ağızlarında ${pipe}, derinlik ${DN}`,
          `Arkada ${S.length}×M${M}, derinlik ${into - 2}; eksenden ${f3(xs)} mm, alt kenardan ${levels(a, b)
            .map((y) => f3(y - a))
            .join(" ve ")} mm`,
          `Arkada 2×Ø${DW} H7, derinlik 13; eksenden ${f3(xd)} mm, blok yüksekliğinin ortasında`,
          ...(G.length ? [`${side > 0 ? "Sütun" : "Burç"} delikleri derinlik ${SEAT}`] : []),
          ...(zone === "neck"
            ? [`Üstte ${caps.length}×M6, derinlik 12; ayırma yüzeyinden 25 mm, eksenden ${f3(xs)} mm`]
            : []),
        ],
      },
    };
  };
  halves.forEach((h, i) => zones.forEach((c) => q.add(block(i ? -1 : 1, c), h)));

  q.add(
    {
      key: "part",
      name: p.name || "Şişe",
      mat: "ABS",
      text: o.plastic,
      std: "Ürün",
      build: (m) => {
        const src = drawn(m, p);
        m.add("body", "blow", "Parça, sıcak ölçüde", { target: src, shrink: o.sh, keep: "part", hide: 1 });
      },
    },
    ...cav.map((x) => under(right, place([neat(x), 0, 0]))),
  );

  // ---------- back plates ----------
  q.add(
    platePart({
      key: "backplate",
      name: "Arka plaka",
      mat: STEEL,
      text: "1.1730",
      t: plate,
      tolT: "±0,02",
      P: box4(-X - over, base, X + over, H),
      holes: [
        ...screws.map((c) => ({ ...c, d: M + 1, text: `Ø${M + 1}, arkadan havşa Ø${capD + 2} derinlik ${capH + 1}` })),
        ...dowels.map((c) => ({ ...c, d: DW, fit: "H7" })),
      ],
      notes: [`Makineye iki yandaki ${over} mm çıkıntıdan pabuçla bağlanır`],
      extra: (m, body) =>
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          screws.map((c) => ({ ...c, d: capD + 2 })),
          plate - capH - 1,
          capH + 1,
        ),
    }),
    ...both(place([0, 0, T])),
  );
  q.add(
    capScrew("bolt", M, longest(plate - capH - 1 + into - 2), HEADS[M]),
    ...both(...screws.map((c) => downwards([c.x, c.y, T + plate - capH - 1]))),
  );
  q.add(pin("dowel", DW, 24), ...both(...dowels.map((c) => upwards([c.x, c.y, T - 12]))));

  // ---------- guides ----------
  q.add(
    cylPart("post", `Kılavuz sütun Ø${BLOW.post}×${SEAT + 22}`, BLOW.post, SEAT + 22, {
      mat: STEEL,
      text: "1.7131, 60 HRC",
      std: "ISO 8017",
    }),
    ...guides.map((c) => under(right, downwards([c.x, c.y, SEAT]))),
  );
  q.add(
    cylPart("bush", `Kılavuz burç Ø${BLOW.post}/${BLOW.bush}×${SEAT - 5}`, BLOW.bush, SEAT - 5, {
      di: BLOW.post,
      mat: STEEL,
      text: "1.7131, 60 HRC",
      std: "ISO 8018",
    }),
    ...guides.map((c) => under(left, upwards([c.x, c.y, 0]))),
  );

  // ---------- striker plates and blow pin ----------
  const wide = Math.max(o.dp, db) + 8;
  q.add(
    platePart({
      key: "knife",
      name: "Çakı plakası",
      mat: STEEL,
      text: "1.2379, 60 HRC",
      t: knife,
      tolT: "±0,02",
      P: box4(-X, 0, X, BLOW.knifeDeep),
      cutX: cav[0],
      holes: caps.map((c) => ({ x: c.x, y: c.z, d: 7, text: "Ø7, üstten havşa Ø12 derinlik 7" })),
      notes: [
        `Ayırma kenarında ${o.n}×R${f3(db / 2)} H7 yarım delik; üstten 8 mm derinliğe kadar R${f3(wide / 2)}`,
        "İki yarım plaka birlikte işlenecek, alt kesme kenarı keskin bırakılacak",
      ],
      extra: (m, body) => {
        const C = (dia) => cav.map((x) => ({ x: neat(x), y: 0, d: neat(dia) }));
        sinkRound(m, body, "bore", "Kesme ağzı", C(db), 0, knife);
        sinkRound(m, body, "funnel", "Hortum ağzı", C(wide), 0, 8);
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          caps.map((c) => ({ x: c.x, y: c.z, d: 12 })),
          0,
          7,
        );
      },
    }),
    ...both(place([0, neat(H + knife), 0], [1, 0, 0], [0, 0, 1], [0, -1, 0])),
  );
  q.add(
    capScrew("kbolt", 6, 16, HEADS[6]),
    ...both(...caps.map((c) => place([c.x, neat(H + knife - 7), c.z], [0, -1, 0], [1, 0, 0], [0, 0, 1]))),
  );
  const air = Math.max(3, Math.round(0.4 * bore));
  const S = [
    [0, air / 2],
    [0, bore / 2 - 1],
    [1, bore / 2 - 0.02],
    [Lt, bore / 2 - 0.02],
    [Lt, db / 2 - 0.05],
    [Lt + 60, db / 2 - 0.05],
    [Lt + 60, db / 2 + 6],
    [Lt + 75, db / 2 + 6],
    [Lt + 75, air / 2],
  ].map((c) => c.map(neat));
  q.add(
    {
      key: "blowpin",
      name: `Üfleme pimi Ø${f3(bore)}`,
      mat: STEEL,
      text: "1.2379, 60 HRC",
      build: (m) =>
        m.add("body", "revolve", "Üfleme pimi", {
          sketch: m.sketch("sk", "Pim kesiti", { std: "XY", d: 0 }, [
            ...outline(S.map((c, i) => ({ id: i, p: c }))),
            axis(0, -5, Lt + 80),
          ]),
          angle: 360,
          op: "new",
        }),
      spec: {
        views: [{ ...SECTION }],
        datums: [{ v: "front", p: [neat(Lt + 30), neat(-db / 2 + 0.05)], dir: [0, -1], letter: "A" }],
        tols: [{ v: "front", p: [neat(Lt / 2), neat(bore / 2)], dir: [0, 1], rows: [row("◎", "Ø0,02", "A")] }],
        rough: [{ v: "front", p: [neat(Lt + 20), neat(db / 2)], a: "Ra 0,8" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "v", a: [0, neat(-bore / 2)], b: [0, neat(bore / 2)], side: -1, pre: "Ø", tol: "h7" },
          { v: "front", k: "v", a: [Lt + 75, -db / 2 - 6], b: [Lt + 75, db / 2 + 6], side: 1, pre: "Ø" },
          { v: "front", k: "h", a: [0, -bore / 2], b: [Lt, -bore / 2], side: -1, tol: "±0,05" },
          { v: "front", k: "h", a: [0, -bore / 2], b: [Lt + 75, -db / 2 - 6], side: -1 },
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Kesme bileziği Ø${f3(db - 0.1)} g6; çakı plakasıyla birlikte ağzı keser`,
          `Hava deliği Ø${air}, boydan boya; arka uçta ${pipe}`,
        ],
      },
    },
    ...cav.map((x) => under(right, place([neat(x), neat(H - Lt), 0], [0, 1, 0], [-1, 0, 0], [0, 0, 1]))),
  );
  q.add(
    nipple(d),
    ...both(
      ...Object.values(lines)
        .flat()
        .flatMap((c) => [
          place([X - DN + 2, c.y, c.z]),
          place([-X + DN - 2, c.y, c.z], [-1, 0, 0], [0, -1, 0], [0, 0, 1]),
        ]),
    ),
  );

  const whole = ["bolt", "dowel", "post", "kbolt", "nipple"];
  const top = H - base + knife;
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, cut: [0, neat(cav[0]), 0], whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-T - plate, 0], b: [T + plate, 0], side: -1 },
      { v: "front", k: "v", a: [-T - plate, 0], b: [-T - plate, neat(top)], side: -1 },
      { v: "left", k: "h", a: [-X - over, 0], b: [X + over, 0], side: -1 },
    ],
    notes: [
      "Kalıp kapalı, üfleme pimi içeride gösterildi",
      `Plastik ${o.plastic}, çekme payı % ${f3(o.sh)}; hortum Ø${f3(o.dp)}, et ${f3(o.tp)} mm`,
      ...(o.off ? [`Kafanın ekseni ağzın ekseninden ${f3(Math.abs(o.off))} mm kulpa doğru kaydırılır`] : []),
      "Hortumlar her blokta zikzak bağlanır; dip ve boyun kendi devresinde soğutulur",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Göz sayısı", `${o.n}`],
      ["Kapama", `${o.press} kN`],
      ["Kapalı kalıp", `${f3(2 * (T + plate))} mm`],
      ["Çevrim", `${f3(Math.round(o.cycle * 10) / 10)} s`],
    ],
  });
  return q;
}
