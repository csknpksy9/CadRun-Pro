// The parts of a vacuum forming tool and where they stand, from the answer of thermoform.js. Shown at the end of forming: the sheet lies on the tool
// between the two frames, the plugs are down. z = 0 is the underside of the vacuum box.
import { asmSpec, place, set } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, platePart } from "./machparts";
import { capScrew, downwards, sink, sinkRound, upwards } from "./diemodel";
import { HEADS } from "./mould";
import { PIPE, across, along, nipple } from "./mouldmodel";
import { FORM as F } from "./thermoform";

const AL = "Alüminyum";
const PORT = { thread: 26.4, tap: 24.1, bore: 19, z: F.box - F.room + 14, deep: 16 }; // G3/4
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const loopOf = (P) => P.map((c, i) => ({ t: "line", p1: c, p2: P[(i + 1) % P.length] }));
const rect = (x, y) => loopOf(box4(-x, -y, x, y));
const slabOf = (x, y, ym, z, h) => ({ t: "prism", P: box4(-x, ym - y, x, ym + y), z: neat(z), h: neat(h) });

// The part as it was read, in the place it has in a female tool, or the sample cup
function drawn(m, p) {
  if (p.brep) return m.add("src", "imported", "Parça", { brep: p.brep, format: "BREP" });
  return m.add("src", "revolve", "Parça", {
    sketch: m.sketch("srcsk", "Parça kesiti", { std: "XZ", d: 0 }, [
      ...outline(p.prof.map((c, i) => ({ id: i, p: c }))),
      { ...line("ax", [0, -60], [0, 20]), layer: "Konstrüksiyon" },
    ]),
    angle: 360,
    op: "new",
  });
}
const hose = {
  key: "vacuum",
  name: "Vakum hortumu rakoru G3/4",
  mat: "Pirinç",
  text: "Pirinç",
  std: "ISO 228-1",
  build: (m) =>
    m.add("body", "revolve", "Rakor", {
      sketch: m.sketch("sk", "Rakor kesiti", { std: "XY", d: 0 }, [
        ...outline(
          [
            [0, PORT.bore / 2],
            [0, PORT.thread / 2],
            [14, PORT.thread / 2],
            [14, 16],
            [22, 16],
            [22, 12.5],
            [52, 12.5],
            [52, PORT.bore / 2],
          ].map((p, i) => ({ id: i, p })),
        ),
        axis(0, -5, 57),
      ]),
      angle: 360,
      op: "new",
    }),
};

export function thermoform(o) {
  const q = set("Vakum kalıbı");
  const { part: p, a, b, H, n, pitch, middle, d, zc, ways, vents, dv, t0, pushers } = o;
  const zp = F.box + H; // z = 0 of the part
  const M = F.M;
  const each = Array.from({ length: n }, (_, i) => neat(i * pitch));
  const inTool = ([x, y]) => ({ x: neat(x), y: neat(y + middle) }); // from the middle of the tool to the place of the first part
  const [pipe, tap] = PIPE[d];
  const cast = (metal) => ({ cast: { n, pitch, ...(metal ? { metal } : { end: o.wing }) } });
  const feature = (keep, metal) => ({
    shrink: o.sh,
    size: o.size,
    level: 0,
    keep,
    hide: 1,
    ...(o.pose ? { pose: o.pose } : {}),
    ...cast(metal),
  });
  const spot = place([0, neat(-middle), zp]);
  // vents of nearly the same height are drilled together; the fine end runs a little into the open
  const groups = new Map();
  for (const c of vents) {
    const z = 2 * Math.floor(c[2] / 2 + 1e-6);
    groups.set(z, [...(groups.get(z) || []), ...each.map((y) => ({ x: neat(c[0]), y: neat(c[1] + y) }))]);
  }
  const face = o.male ? o.deep : 0;
  const Y0 = neat(middle - b / 2);
  const Y1 = neat(middle + b / 2);
  q.add(
    {
      key: "tool",
      name: o.male ? "Erkek kalıp" : "Dişi kalıp",
      mat: AL,
      text: o.text,
      build: (m) => {
        const body = m.add("body", "mold", o.male ? "Erkek" : "Boşluk", { target: drawn(m, p), ...feature("low") });
        const C = each.flatMap((e) => ways.map((y) => ({ y: neat(y + e), z: zc, d })));
        const T = C.map((c) => ({ ...c, d: tap }));
        across(m, body, "water", "Su kanalları", C, -a / 2, a / 2);
        across(m, body, "port1", "Rakor dişleri", T, a / 2 - 12, a / 2);
        across(m, body, "port2", "Rakor dişleri", T, -a / 2, -a / 2 + 12);
        [...groups].forEach(([z, L], i) => {
          sinkRound(
            m,
            body,
            `vb${i}`,
            "Vakum delikleri, arkadan",
            L.map((c) => ({ ...c, d: F.bore })),
            -H,
            neat(z - F.fine + H),
          );
          sinkRound(
            m,
            body,
            `vf${i}`,
            "Vakum delikleri",
            L.map((c) => ({ ...c, d: dv })),
            neat(z - F.fine - 0.1),
            F.fine + 3.1,
          );
        });
        sinkRound(
          m,
          body,
          "taps",
          "Bağlama dişleri",
          o.hold.map((c) => ({ ...inTool(c), d: 0.85 * M })),
          -H,
          16,
        );
      },
      spec: {
        views: [
          { ...TOP, id: "front", at: undefined, hidden: false },
          { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [0, 0, 0], hidden: false },
        ],
        datums: [{ v: "side", p: [-H, neat(Y0 + b * 0.8)], dir: [-1, 0], letter: "A" }],
        tols: [{ v: "side", p: [0, neat(Y0 + 6)], dir: [1, 0], rows: [{ c: "∥", v: "0,05", d: ["A"] }] }],
        rough: [{ v: "side", p: [0, neat(Y1 - 6)], dir: [1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [-a / 2, Y0], b: [a / 2, Y0], side: -1 },
          { v: "front", k: "v", a: [-a / 2, Y0], b: [-a / 2, Y1], side: -1 },
          { v: "side", k: "h", a: [-H, Y0], b: [0, Y0], side: -1, tol: "±0,05" },
          ...(face ? [{ v: "side", k: "h", a: [0, Y1], b: [neat(face), Y1], side: 1 }] : []),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir`,
          `${n * vents.length} vakum deliği Ø${f3(dv)}, boyu ${F.fine} mm; arkadan Ø${F.bore}. Yerleri 3B modelden, ağızları çapaksız`,
          "Parlak yüzey istenmez; ince kumlama havanın kaçmasını kolaylaştırır (parlak parça dışında)",
          `Su kanalları Ø${d}, alttan ${f3(H + zc)} mm yukarıda, boydan boya; ağızlarında ${pipe} (Ø${f3(tap)}), derinlik 12`,
          `Alttan ${o.hold.length}×M${M}, derinlik 14, kenarlardan ${F.inB} mm`,
        ],
      },
    },
    spot,
  );
  const wide = [neat(o.Sx / 2), neat(o.Sy / 2)];
  q.add(
    {
      key: "sheet",
      name: `${p.name || "Parça"}, levhasıyla`,
      mat: o.mat,
      text: o.plastic,
      std: "Ürün",
      build: (m) =>
        m.add("body", "mold", "Parça ve çevresindeki levha", {
          target: drawn(m, p),
          ...feature("part", [
            slabOf(...wide, middle, 0, Math.min(o.s, t0)),
            ...each.flatMap((e) =>
              o.rims.map((P) => ({
                t: "prism",
                round: 1,
                P: P.map((c) => [c[0], neat(c[1] + e)]),
                z: -1,
                h: o.s + 2,
                cut: 1,
              })),
            ),
          ]),
        }),
    },
    spot,
  );

  // ---------- vacuum box ----------
  const [W, L] = [a + 60, b];
  const floor = F.box - F.room;
  const [gx, gy] = [a / 2 - F.inS, b / 2 - F.inS];
  const half = F.seal / 2 + 0.5;
  const [capD, capH] = HEADS[M];
  const sunk = capH + 6;
  const X = [-1, 1].map((i) => i * (W / 2 - 13));
  q.add(
    platePart({
      key: "box",
      name: "Vakum kutusu",
      mat: AL,
      text: "EN AW-5083",
      t: F.box,
      tolT: "±0,05",
      P: box4(-W / 2, -L / 2, W / 2, L / 2),
      cutX: 0,
      dims: [
        { v: "front", k: "h", a: [-o.cx, o.cy], b: [o.cx, o.cy], side: 1 },
        { v: "front", k: "v", a: [o.cx, -o.cy], b: [o.cx, o.cy], side: 1 },
      ],
      holes: [
        ...o.hold.map((c) => ({
          x: c[0],
          y: c[1],
          d: M + 1,
          text: `Ø${M + 1}, alttan havşa Ø${capD + 2} derinlik ${sunk}`,
        })),
        ...X.flatMap((x) => [-1, 1].map((j) => ({ x, y: neat(j * (L / 2 - 25)), d: 11 }))),
      ],
      notes: [
        `Vakum odası ${F.room} mm derin; ${o.islands.length ? `içinde kalıbı taşıyan ${o.islands.length} sütun Ø${F.island} bırakılacak` : "içi boş"}`,
        `Conta kanalı ${2 * half}×4 mm, kalıbın kenarından ${F.inS} mm içeride`,
        `Önde vakum ağzı G3/4, derinlik ${PORT.deep}, alttan ${PORT.z} mm yukarıda; içeriye Ø${PORT.bore}`,
      ],
      extra: (m, body) => {
        sink(
          m,
          body,
          "room",
          "Vakum odası",
          [rect(o.cx, o.cy), ...o.islands.map((c) => [{ t: "circle", c, r: F.island / 2 }])],
          floor,
          F.room,
        );
        sink(m, body, "groove", "Conta kanalı", [rect(gx + half, gy + half), rect(gx - half, gy - half)], F.box - 4, 4);
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          o.hold.map((c) => ({ x: c[0], y: c[1], d: capD + 2 })),
          0,
          sunk,
        );
        along(m, body, "portin", "Vakum ağzı", [{ x: 0, z: PORT.z, d: PORT.bore }], -L / 2, -o.cy + 1);
        along(m, body, "port", "Vakum ağzı dişi", [{ x: 0, z: PORT.z, d: PORT.tap }], -L / 2, -L / 2 + PORT.deep);
      },
    }),
    place([0, 0, 0]),
  );
  const cord = (x, y) => box4(-x, -y, x, y).map((c, i, C) => line(`c${x}_${i}`, c, C[(i + 1) % 4]));
  q.add(
    {
      key: "cord",
      name: `Silikon conta Ø${F.seal}, ${Math.round(4 * (gx + gy))} mm`,
      mat: "Kauçuk",
      text: "Silikon, 60 Shore A",
      std: "Kordon conta",
      build: (m) =>
        m.add("body", "extrude", "Conta, sıkışmış", {
          sketch: m.sketch("sk", "Conta taslağı", { std: "XY", d: 0 }, [
            ...cord(gx + half - 0.5, gy + half - 0.5),
            ...cord(gx - half + 0.5, gy - half + 0.5),
          ]),
          op: "new",
          h: 4,
        }),
    },
    place([0, 0, F.box - 4]),
  );
  const len = 50; // reaches 14 mm into the tool
  q.add(capScrew("bolt", M, len, HEADS[M]), ...o.hold.map((c) => upwards([c[0], c[1], sunk])));
  q.add(hose, place([0, neat(-L / 2 + 14), PORT.z], [0, -1, 0], [1, 0, 0]));
  const zw = neat(zp + zc);
  q.add(
    nipple(d),
    ...each.flatMap((e) =>
      ways.flatMap((y) => [
        place([neat(a / 2 - 10), neat(y + e - middle), zw]),
        place([neat(-a / 2 + 10), neat(y + e - middle), zw], [-1, 0, 0], [0, -1, 0]),
      ]),
    ),
  );

  // ---------- frame ----------
  const [ix, iy] = [a / 2 + F.gap, b / 2 + F.gap];
  const [ox, oy] = [ix + F.frame, iy + F.frame];
  const t1 = Math.min(o.s, t0);
  const frame = platePart({
    key: "frame",
    name: "Levha çerçevesi",
    t: F.thick,
    P: box4(-ox, -oy, ox, oy),
    dims: [
      { v: "front", k: "h", a: [-ix, iy], b: [ix, iy], side: 1 },
      { v: "front", k: "v", a: [ix, -iy], b: [ix, iy], side: 1 },
    ],
    holes: [-1, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: neat(i * (ox - 5.5)), y: neat(j * (oy - 20)), d: 6.6 }))),
    notes: [
      "Levhaya bakan yüze 1 mm silikon ya da zımpara bandı yapıştırılır",
      "Kıskaçlar ve çerçevenin hareketi makineye göredir",
    ],
    cutX: 0,
    extra: (m, body) => sink(m, body, "window", "Pencere", [rect(ix, iy)], 0, F.thick),
  });
  q.add(frame, place([0, 0, neat(zp - F.thick)]), place([0, 0, neat(zp + t1)]));

  // ---------- plugs ----------
  let top = neat(Math.max(zp + t1 + F.thick, zp + o.top));
  if (pushers.length) {
    const under = neat(zp + t1 + F.thick + 20);
    const T = 20;
    const holes = [];
    pushers.forEach((c, i) => {
      const long = neat(under - zp + c.down);
      const f = c.k;
      const local = c.loop.map((w) => ({
        ...w,
        ...(w.p1
          ? { p1: w.p1.map((e, j) => neat((e - c.mid[j]) * f)), p2: w.p2.map((e, j) => neat((e - c.mid[j]) * f)) }
          : {}),
        ...(w.c ? { c: w.c.map((e, j) => neat((e - c.mid[j]) * f)), r: neat(w.r * f) } : {}),
      }));
      const [w, h] = c.size.map((e) => e * f);
      const far = neat(0.25 * Math.max(w, h));
      const S =
        w >= h
          ? [
              [-far, 0],
              [far, 0],
            ]
          : [
              [0, -far],
              [0, far],
            ];
      const at = each.map((e) => [neat(c.mid[0] * c.scale), neat(c.mid[1] * c.scale + e - middle)]);
      at.forEach((m) => S.forEach((k) => holes.push([neat(m[0] + k[0]), neat(m[1] + k[1])])));
      q.add(
        {
          key: `plug${i}`,
          name: `İtici takoz${pushers.length > 1 ? ` ${i + 1}` : ""}`,
          mat: "POM",
          text: "Sentaktik köpük ya da POM",
          build: (m) => {
            const body = m.add("body", "extrude", "Takoz", {
              sketch: m.sketch(
                "sk",
                "Takoz taslağı",
                { std: "XY", d: 0 },
                local.map((k, j) => entity(k, j)),
              ),
              op: "new",
              h: long,
            });
            sinkRound(
              m,
              body,
              "taps",
              "Bağlama dişleri",
              S.map((k) => ({ x: k[0], y: k[1], d: 8.5 })),
              neat(long - 24),
              24,
            );
          },
          spec: {
            views: [
              { ...TOP, id: "front", at: undefined, hidden: false },
              { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [S[1][0], 0, 0], hidden: false },
            ],
            datums: [],
            tols: [],
            rough: [{ v: "side", p: [0, neat(h * 0.2)], dir: [-1, 0], a: "Ra 0,8" }],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "h", a: [neat(-w / 2), neat(-h / 2)], b: [neat(w / 2), neat(-h / 2)], side: -1 },
              { v: "front", k: "v", a: [neat(-w / 2), neat(-h / 2)], b: [neat(-w / 2), neat(h / 2)], side: -1 },
              { v: "side", k: "h", a: [0, neat(-h / 2)], b: [long, neat(-h / 2)], side: -1 },
            ],
            notes: [
              ...GENERAL.slice(0, 1),
              "Alt kenar en az R6 yuvarlatılacak, yüzey parlatılacak",
              "Üstte 2×M10, derinlik 22",
            ],
          },
        },
        ...at.map((m) => place([...m, neat(under - long)])),
      );
    });
    q.add(
      platePart({
        key: "plate",
        name: "Takoz plakası",
        mat: AL,
        text: "EN AW-5083",
        t: T,
        P: box4(-a / 2, -b / 2, a / 2, b / 2),
        holes: [
          ...holes.map((c) => ({ x: c[0], y: c[1], d: 11, text: "Ø11, üstten havşa Ø18 derinlik 11" })),
          ...[-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (a / 2 - 15), y: neat(j * (b / 2 - 15)), d: 13 }))),
        ],
        notes: ["Köşedeki delikler üst silindirin tablasına bağlanır"],
        extra: (m, body) =>
          sinkRound(
            m,
            body,
            "caps",
            "Cıvata havşaları",
            holes.map((c) => ({ x: c[0], y: c[1], d: 18 })),
            T - 11,
            11,
          ),
      }),
      place([0, 0, under]),
    );
    q.add(capScrew("plugbolt", 10, 25, HEADS[10]), ...holes.map((c) => downwards([c[0], c[1], neat(under + T - 11)])));
    top = under + T;
  }
  const whole = ["bolt", "nipple", "vacuum", "plugbolt"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-ox, zp], b: [ox, zp], side: 1 },
      { v: "front", k: "v", a: [-W / 2, 0], b: [-ox, neat(top)], side: -1 },
      { v: "left", k: "h", a: [-oy, zp], b: [oy, zp], side: 1 },
    ],
    notes: [
      "Şekillendirmenin sonu gösterildi: levha çerçevede ve kalıbın üstünde, vakum açık",
      `Levha ${o.plastic}, ${o.Sx}×${f3(o.Sy)}×${f3(t0)} mm, ${o.Tf[0]}-${o.Tf[1]} °C; kalıp ${o.Tw} °C, su ${f3(+o.flow.toFixed(1))} l/dak`,
      "Çevredeki levha sonra ayrı bir kesme kalıbında ya da frezede alınır; parçanın delikleri de o zaman açılır",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Çerçeve açıklığı", `${2 * ix}×${f3(2 * iy)} mm`],
      ["Çevrim", `${Math.round(o.cycle)} s`],
      ["Kapalı yükseklik", `${f3(top)} mm`],
    ],
  });
  return q;
}
const entity = (c, i) => {
  const base = { id: `e${i}`, layer: "0", color: "BYLAYER" };
  return c.t === "line"
    ? { ...base, type: "line", p1: c.p1, p2: c.p2 }
    : c.t === "circle"
      ? { ...base, type: "circle", c: c.c, r: c.r }
      : { ...base, type: "arc", c: c.c, r: c.r, a0: c.a0, a1: c.a1 };
};
