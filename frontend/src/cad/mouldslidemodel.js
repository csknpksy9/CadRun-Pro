// The parts of the slides of an injection mould, from the answer of mouldslide.js: slides with their noses, angle pins, heel blocks, guide
// strips, stops and catches, and what they need cut out of the two plates. Every slide has its own axes, see mouldslide.js.
import { place } from "./machasm";
import { axis, circle, corners, line, outline } from "./machmodel";
import { FRONT, GENERAL, LEFT, TOP, box4, under } from "./machparts";
import { blockPart } from "./diebendmodel";
import { capScrew, headed, pin, sinkRound, turned, upwards } from "./diemodel";
import { across } from "./dieframe";
import { BOLTS, CAPS } from "./diecalc";
import { ARM, GIB, HEEL, STOP, on } from "./mouldslide";

const STEEL = "Çelik";
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const sin = (a) => Math.sin((a * Math.PI) / 180);
const cos = (a) => Math.cos((a * Math.PI) / 180);
const tan = (a) => Math.tan((a * Math.PI) / 180);
const CATCH = { d: 8, l: 13, ball: 3.6, out: 0.9, back: 8 }; // spring catch: body, ball, how far the ball stands out, its place before the end of the slide
const HEAD = 8; // height of the head of an angle pin
const TAP6 = 14;

// A round hole along a slanting line in an upright plane along X, or along Y: from the point P in the direction [dx, dz]
const slant = (m, body, key, name, [x, y, z], [dx, dz], len, dia, byY = 0) => {
  const at = (l, r) => [(byY ? y : x) + dx * l - dz * r, z + dz * l + dx * r];
  const c = [at(0, 0), at(len, 0), at(len, dia / 2), at(0, dia / 2)];
  const ax = { ...axis(0, 0, 1), p1: at(-5, 0), p2: at(len + 5, 0) };
  return m.add(key, "revolve", name, {
    sketch: m.sketch(`${key}sk`, `${name} taslağı`, byY ? { std: "YZ", d: neat(x) } : { std: "XZ", d: neat(-y) }, [
      ...c.map((p, i) => line(`l${i}`, p, c[(i + 1) % 4])),
      ax,
    ]),
    angle: 360,
    op: "cut",
    target: body,
  });
};

export function slideModel(o, z, drawn) {
  const g = o.slide;
  const [ta, ca, sa] = [tan(g.al), cos(g.al), sin(g.al)];
  const lean = tan(g.be);
  const r = g.d / 2;
  const roof = g.hb + HEEL.gap;
  const width = g.sw / 2;
  const heelX = g.xb + HEEL.t;
  const zh = o.T1 - (r + 2.5) * sa - HEAD * ca; // underside of the head of the pin
  const pinL = neat((zh - g.tip) / ca);
  const xAt = (h) => g.x - h * ta;
  const h = g.hyd;
  const catches = h ? [] : [g.xb - CATCH.back, g.xb - CATCH.back - g.S].filter((x) => x > 5);
  const caught = width - 8;
  const gibY = [9, g.gl - 9];
  if (g.gl > 110) gibY.splice(1, 0, g.gl / 2);
  const all = (L) => g.faces.flatMap((f) => L.map(([xi, eta]) => on(f, xi, eta)));
  const rect = (f, x0, x1, y0, y1, R) => {
    const [p, q] = [on(f, x0, y0), on(f, x1, y1)];
    return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y), R];
  };
  const spot = (f, xi, eta, h) => {
    const c = on(f, xi, eta);
    return place([c.x, c.y, neat(z.zp + h)], [...f.e, 0], [-f.e[1] + 0, f.e[0], 0]);
  };
  const bolted = h ? [-1, 1].flatMap((i) => ARM.rows.map((q) => [i * h.wide, -q])) : []; // screws of the bracket: across, height
  const gibs = [-1, 1].flatMap((i) => gibY.map((y) => [y + 0.5, i * (width + GIB.screw)]));
  const stops = h ? [] : all([[g.stop, 0]]);
  const heelScrews = [-1, 1].map((i) => [heelX - HEEL.screw, i * (width - 10)]);

  // ---------- what the plates lose ----------
  // Upper plate, seen from its underside z = 0
  const upper = (m, body, pocket) => {
    const cut = (key, name, L, h) => pocket(m, body, key, name, L, 0, h);
    cut(
      "slides",
      "Kızak yuvaları",
      g.faces.map((f) => rect(f, -5, heelX, -width - 5.5, width + 5.5, 5)),
      roof,
    );
    [-1, 1].forEach((i) =>
      cut(
        `strips${i}`,
        "Kılavuz çıta yuvaları",
        g.faces.map((f) => rect(f, -5, g.gl + 1.5, i * (width - 1.5), i * (g.half + 1.5), 4)),
        GIB.h + 1,
      ),
    );
    if (h)
      cut(
        "rods",
        "Çekme mili boşlukları",
        g.faces.map((f) => rect(f, heelX - 1, g.wall + 1, -h.R / 2 - 2, h.R / 2 + 2, 0)),
        neat(h.zr + h.R / 2 + 2),
      );
    if (!h && g.stop + STOP / 2 + 0.5 > heelX)
      // else it stands in the room of the slide
      sinkRound(
        m,
        body,
        "stopholes",
        "Dayama pimi boşlukları",
        stops.map((c) => ({ ...c, d: STOP + 1 })),
        0,
        STOP + 1,
      );
    g.faces.forEach((f, j) =>
      g.eta.forEach((e, i) => {
        const c = on(f, xAt(roof - 3), e);
        const h = on(f, xAt(zh - 0.02), e);
        slant(
          m,
          body,
          `angle${j}${i}`,
          "Eğik pim deliği",
          [c.x, c.y, roof - 3],
          [-(f.e[0] + f.e[1]) * sa, ca],
          o.T1 / ca,
          g.d,
          f.ax,
        );
        slant(
          m,
          body,
          `anglehead${j}${i}`,
          "Eğik pim başı yuvası",
          [h.x, h.y, zh - 0.02],
          [-(f.e[0] + f.e[1]) * sa, ca],
          3 * HEAD,
          g.d + 6,
          f.ax,
        );
      }),
    );
    const C = all(heelScrews);
    sinkRound(
      m,
      body,
      "heelholes",
      "Takoz cıvatası delikleri",
      C.map((c) => ({ ...c, d: 9 })),
      roof - 1,
      o.T1 - roof + 1,
    );
    sinkRound(
      m,
      body,
      "heelcaps",
      "Takoz cıvatası havşaları",
      C.map((c) => ({ ...c, d: 15 })),
      o.T1 - 9,
      9,
    );
  };
  // Lower plate; its top is the parting plane
  const lower = (m, body, pocket) => {
    const T = o.T2;
    const at = (key, name, C, d, deep) =>
      sinkRound(
        m,
        body,
        key,
        name,
        C.map((c) => ({ ...c, d })),
        T - deep,
        deep,
      );
    at("gibtaps", "Çıta cıvatası dişleri", all(gibs), 5.1, TAP6);
    if (h) {
      g.faces.forEach((f, j) => {
        const deep = 2 * h.bolt + 4;
        const [u] = f.e; // cylinders stand only along X
        const X = f.x + u * g.wall;
        const C = bolted.map(([y, z1]) => ({ y: neat(f.y + u * y), z: neat(T + z1), d: neat(0.85 * h.bolt) }));
        across(m, body, `arm${j}`, "Silindir taşıyıcısı dişleri", u > 0 ? X - deep : X, C, deep);
      });
    } else {
      at("catches", "Bilyalı pim yuvaları", all([-1, 1].map((i) => [catches[0], i * caught])), CATCH.d, CATCH.l);
      at("stops", "Dayama pimi yuvaları", stops, STOP, 12);
    }
    if (g.slot)
      pocket(
        m,
        body,
        "pinslots",
        "Eğik pim boşlukları",
        g.faces.flatMap((f) =>
          g.eta.map((e) =>
            rect(f, g.x - r / ca - 1.5, xAt(g.tip) + r / ca + 1.5, e - r - 1.5, e + r + 1.5, neat(r + 1)),
          ),
        ),
        T - g.slot,
        g.slot,
      );
  };
  const notesUp = [
    `Kızak yuvaları derinlik ${f3(roof)} mm (${f3(2 * width + 11)} mm geniş), çıta yuvaları derinlik ${GIB.h + 1} mm`,
    h
      ? `Çekme mili için ayırma yüzeyinde dışarı açık kanal: ${f3(h.R + 4)} mm geniş, ${f3(h.zr + h.R / 2 + 2)} mm derin`
      : `Eğik pim delikleri Ø${g.d} H7, ${f3(g.al)}°; ayırma yüzeyinde lokma kenarından ${f3(g.x)} mm. Dişi plaka ile kızak birlikte delinecek`,
    `Kilit takozu cıvataları: Ø9, üstten havşa Ø15 derinlik 9`,
  ];
  const notesLow = [
    h
      ? `Kızaklar için üstte ${all(gibs).length}×M6 derinlik ${TAP6 - 2}; silindir taşıyıcısı için yan yüzde 4×M${h.bolt} derinlik ${2 * h.bolt}: kızak ekseninden ±${f3(h.wide)} mm, ayırma yüzeyinden ${ARM.rows.join(" ve ")} mm aşağıda`
      : `Kızaklar için üstte ${all(gibs).length}×M6 derinlik ${TAP6 - 2}, bilyalı pim için Ø${CATCH.d} H8 derinlik ${CATCH.l}, dayama pimi için Ø${STOP} H7 derinlik 12`,
    ...(g.slot ? [`Eğik pim boşlukları derinlik ${f3(g.slot)} mm`] : []),
  ];

  // where the shoulder of the pulling rod touches the leaning back of the slide
  const seat = h ? neat(Math.min(g.xb, g.xb - (h.zr - h.R / 2 - HEEL.z) * lean)) : 0;
  const cylinder = (q) => {
    const out = g.wall + h.t; // the face of the bracket that carries the cylinder
    const long = neat(out - g.S - 2 - seat); // the rod of the cylinder stands out by its stroke while the die is shut
    const [capB, capC] = [CAPS[h.bolt], CAPS[h.m]];
    const side = (f, xi, eta, up, way = 1) => {
      const c = on(f, xi, eta);
      return place([neat(c.x), neat(c.y), neat(z.zp + up)], [way * f.e[0], 0, 0], [0, way * f.e[0], 0]);
    };
    const turnedRod = turned({
      key: "rod",
      name: `Çekme mili Ø${h.R}×${f3(long)}, M${h.M}`,
      text: "42CrMo4",
      S: [
        { L: h.deep, d: h.M },
        { L: long, d: h.R },
      ],
      notes: [
        `Önde M${h.M} diş kızağa, arkada M${h.M} diş silindir miline; karşı somunla ya da yapıştırıcıyla kilitlenir`,
      ],
    });
    q.add(turnedRod, ...g.faces.map((f) => side(f, seat - h.deep, 0, h.zr)));
    const top = neat(h.zr + h.h / 2);
    const holes4 = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (h.w / 2 - h.m), neat(h.zr + j * (h.h / 2 - h.m))]));
    const flat = (L, d) => L.map(([y, z1]) => ({ y, z: z1, d }));
    q.add(
      blockPart({
        key: "arm",
        name: "Silindir taşıyıcısı",
        text: "S355",
        prof: [
          [0, -ARM.h],
          [h.t, -ARM.h],
          [h.t, top],
          [ARM.gap, top],
          [ARM.gap, 0],
          [0, 0],
        ],
        y: [-h.half, h.half],
        dims: [
          { v: "front", k: "v", a: [h.t, -ARM.h], b: [h.t, h.zr], side: 1, tol: "±0,05" },
          { v: "front", k: "v", a: [0, -ARM.h], b: [0, 0], side: -1, tol: "0/-0,1" },
        ],
        notes: [
          `Mil geçişi Ø${h.R + 2}; silindir için 4×Ø${h.m + 1}, iç yüzde havşa Ø${capC[0] + 2} derinlik ${capC[1] + 1}: mil ekseninden ±${f3(h.w / 2 - h.m)} ve ±${f3(h.h / 2 - h.m)} mm`,
          `Kalıba 4×Ø${h.bolt + 1}, dış yüzde havşa Ø${capB[0] + 2} derinlik ${capB[1] + 1}: mil ekseninden ±${f3(h.wide)} mm, ayırma yüzeyinden ${ARM.rows.join(" ve ")} mm aşağıda`,
        ],
        extra: (m, b) => {
          across(m, b, "bore", "Mil geçişi", 0, [{ y: 0, z: h.zr, d: h.R + 2 }], h.t);
          across(m, b, "ch", "Silindir cıvatası delikleri", 0, flat(holes4, h.m + 1), h.t);
          across(m, b, "cc", "Silindir cıvatası havşaları", 0, flat(holes4, capC[0] + 2), neat(capC[1] + 1 + ARM.gap));
          across(m, b, "bh", "Taşıyıcı cıvatası delikleri", 0, flat(bolted, h.bolt + 1), h.t);
          across(
            m,
            b,
            "bc",
            "Taşıyıcı cıvatası havşaları",
            neat(h.t - capB[1] - 1),
            flat(bolted, capB[0] + 2),
            capB[1] + 1,
          );
        },
      }),
      ...g.faces.map((f) => side(f, g.wall, 0, 0)),
    );
    q.add(
      {
        key: "cylinder",
        name: `Blok silindir Ø${h.B}/${h.R}×${f3(g.S)}`,
        mat: STEEL,
        text: "Satın alma",
        std: `En az ${f3(h.ph)} bar, uç konum anahtarlı`,
        build: (m) => {
          const b = m.add("body", "extrude", "Silindir gövdesi", {
            sketch: m.sketch(
              "sk",
              "Gövde taslağı",
              { std: "YZ", d: 0 },
              outline(corners(box4(-h.w / 2, -h.h / 2, h.w / 2, h.h / 2))),
            ),
            op: "new",
            h: neat(h.len),
          });
          m.add("rod", "extrude", "Silindir mili", {
            sketch: m.sketch("rsk", "Mil taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], h.R / 2)]),
            op: "add",
            h: neat(g.S + 2),
            flip: 1,
            target: b,
          });
          across(
            m,
            b,
            "taps",
            "Bağlama dişleri",
            0,
            holes4.map(([y, z1]) => ({ y, z: neat(z1 - h.zr), d: neat(0.85 * h.m) })),
            2 * h.m + 2,
          );
        },
      },
      ...g.faces.map((f) => side(f, out, 0, h.zr)),
    );
    const longest = (L) => BOLTS.filter((x) => x <= L).at(-1);
    q.add(
      capScrew("bolta", h.bolt, longest(h.t - capB[1] - 1 + 2 * h.bolt), capB),
      ...g.faces.flatMap((f) => bolted.map(([y, z1]) => side(f, out - capB[1] - 1, y, z1, -1))),
    );
    q.add(
      capScrew("boltc", h.m, longest(h.t - ARM.gap - capC[1] - 1 + 2 * h.m), capC),
      ...g.faces.flatMap((f) => holes4.map(([y, z1]) => side(f, g.wall + ARM.gap + capC[1] + 1, y, z1))),
    );
  };

  // ---------- parts ----------
  const add = (q, { size, spots, screw, cast }) => {
    const [sx, sy] = o.shift;
    g.wins.forEach((w, i) => {
      // one that moves along Y is made as if it moved along X, and turned when it is put in its place
      const F = w.ax ? sy + (w.way * o.b) / 2 : sx + (w.way * o.a) / 2;
      const X = (xi) => F + w.way * xi;
      const yc = w.ax ? w.y - sx : w.y + sy;
      const Y = [neat(yc - width), neat(yc + width)];
      const wide = [neat(Y[0] - GIB.lip), neat(Y[1] + GIB.lip)];
      const back = g.xb - (g.hb - HEEL.z) * lean;
      const flat = [X(0), X(g.xb)].sort((p, q2) => p - q2);
      const s = w.way;
      q.add(
        {
          key: `slide${i}`,
          name: g.wins.length > 1 ? `Yan maça ${i + 1}` : "Yan maça",
          mat: STEEL,
          text: o.steel,
          build: (m) => {
            const src = drawn(m, o.part);
            const body = m.add("body", "mold", "Yan maça burnu", {
              target: src,
              shrink: o.sh,
              size,
              level: 0,
              ...(cast?.feature || {}),
              keep: `slide${i}`,
              slides: g.wins.map((c) => c.cut),
              hide: 1,
            });
            const prof = [
              [X(0), 0],
              [X(g.xb), 0],
              [X(g.xb), HEEL.z],
              [X(back), g.hb],
              [X(0), g.hb],
            ];
            m.add("block", "extrude", "Kızak gövdesi", {
              sketch: m.sketch("blocksk", "Kızak kesiti", { std: "XZ", d: -Y[1] }, outline(corners(prof))),
              op: "add",
              h: g.sw,
              target: body,
            });
            m.add("foot", "extrude", "Kızak ayakları", {
              sketch: m.sketch(
                "footsk",
                "Ayak taslağı",
                { std: "XY", d: 0 },
                outline(corners(box4(flat[0], wide[0], flat[1], wide[1]))),
              ),
              op: "add",
              h: GIB.foot,
              target: body,
            });
            g.eta.forEach((e, j) =>
              slant(
                m,
                body,
                `angle${j}`,
                "Eğik pim deliği",
                [X(xAt(g.hb + 3)), neat(yc + s * e), g.hb + 3],
                [s * sa, -ca],
                (g.hb + 6) / ca,
                g.d + 1,
              ),
            );
            if (h) {
              const ends = [X(seat - h.deep - 2), X(g.xb + 1)].sort((p, q2) => p - q2);
              across(
                m,
                body,
                "rod",
                "Çekme mili dişi",
                ends[0],
                [{ y: yc, z: h.zr, d: neat(0.85 * h.M) }],
                ends[1] - ends[0],
              );
            } else
              sinkRound(
                m,
                body,
                "dimples",
                "Bilya çukurları",
                catches.flatMap((x) => [-1, 1].map((j) => ({ x: X(x), y: neat(yc + j * caught), d: 4 }))),
                0,
                1.2,
              );
          },
          spec: {
            views: [
              { ...FRONT, cut: [0, neat(yc + s * (g.eta[0] || 0)), 0], hidden: false },
              { ...TOP, hidden: false },
              { ...LEFT, hidden: true },
            ],
            datums: [{ v: "front", p: [X(g.xb * 0.6), 0], dir: [0, -1], letter: "A" }],
            tols: [{ v: "front", p: [X(back / 3), g.hb], dir: [0, 1], rows: [row("∥", "0,02", "A")] }],
            rough: [{ v: "front", p: [X(g.xb * 0.85), 0], dir: [0, -1], a: "Ra 0,8" }],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "h", a: [flat[0], 0], b: [flat[1], 0], side: -1 },
              { v: "front", k: "v", a: [X(g.xb), 0], b: [X(back), g.hb], side: s, tol: "-0,1/-0,2" },
              { v: "front", k: "h", a: [X(0), g.hb], b: [X(back), g.hb], side: 1 },
              { v: "top", k: "v", a: [X(g.xb), Y[0]], b: [X(g.xb), Y[1]], side: s, tol: "g6" },
              { v: "top", k: "v", a: [X(g.xb), wide[0]], b: [X(g.xb), wide[1]], side: s, tol: "-0,1/-0,2" },
              { v: "left", k: "v", a: [-wide[0], 0], b: [-wide[0], GIB.foot], side: 1, tol: "f7" },
            ],
            notes: [
              ...GENERAL.slice(0, 2),
              `Burun 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir, biçim yüzeyleri Ra ${cast ? "0,4, nitrürlü" : "0,2"}`,
              ...(cast ? ["Çalışma sıcaklığında kızak kılavuzda 0,05 ile 0,1 mm boşlukla yürüyecek"] : []),
              h
                ? `Arkada çekme mili için M${h.M}, derinlik ${h.deep}; ekseni alt yüzden ${f3(h.zr)} mm yukarıda`
                : `Eğik pim deliği Ø${f3(g.d + 1)}, ${f3(g.al)}°; altta lokma kenarından ${f3(g.x)} mm`,
              `Arka yüz ${f3(g.be)}° eğimli, kilit takozuna alıştırılacak`,
              ...(h ? [] : [`Altta bilya çukurları Ø4×1,2; araları kızak yolu kadar, ${f3(g.S)} mm`]),
              "Yan yüzeylere yağ kanalı açılacak",
            ],
          },
        },
        ...(w.ax ? spots.map((c) => under(c, place([0, 0, 0], [0, 1, 0], [-1, 0, 0]))) : spots),
      );
    });
    q.add(
      blockPart({
        key: "gib",
        name: "Kılavuz çıta",
        text: "1.2842",
        hard: "56-58 HRC",
        prof: [
          [0, GIB.foot],
          [GIB.lip, GIB.foot],
          [GIB.lip, 0],
          [GIB.w, 0],
          [GIB.w, GIB.h],
          [0, GIB.h],
        ],
        y: [neat(-(g.gl - 0.5) / 2), neat((g.gl - 0.5) / 2)],
        holes: gibY.flatMap((y) => [
          {
            x: GIB.screw,
            y: neat(y - g.gl / 2 + 0.25),
            d: 7,
            z: 0,
            h: GIB.h,
            text: "Ø7, üstten havşa Ø11 derinlik 7",
            label: "Delik",
          },
          { x: GIB.screw, y: neat(y - g.gl / 2 + 0.25), d: 11, z: GIB.h - 7, h: 7, quiet: 1, label: "Havşa" },
        ]),
        dims: [{ v: "front", k: "v", a: [GIB.lip, 0], b: [0, GIB.foot], side: -1, tol: "+0,02/0" }],
      }),
      ...g.faces.flatMap((f) =>
        [-1, 1].map((i) => {
          const c = on(f, g.gl / 2 + 0.25, i * width);
          return place([c.x, c.y, z.zp], [-i * f.e[1] + 0, i * f.e[0], 0], [-i * f.e[0] + 0, -i * f.e[1] + 0, 0]);
        }),
      ),
    );
    q.add(
      blockPart({
        key: "heel",
        name: "Kilit takozu",
        text: "1.2842",
        hard: "56-58 HRC",
        prof: [
          [g.xb, HEEL.z],
          [heelX, HEEL.z],
          [heelX, roof],
          [g.xb - (roof - HEEL.z) * lean, roof],
        ],
        y: [neat(0.5 - width), neat(width - 0.5)],
        holes: heelScrews.map(([x, y]) => ({
          x,
          y,
          d: 6.8,
          z: roof - HEEL.deep,
          h: HEEL.deep,
          text: `M8 üstten, derinlik ${HEEL.deep - 2}`,
          label: "Bağlama dişi",
        })),
        dims: [{ v: "front", k: "h", a: [g.xb, HEEL.z], b: [heelX, HEEL.z], side: -1 }],
        notes: [
          `Eğik yüz ${f3(g.be)}°; kapalı kalıpta kızağı 0,02 mm bastıracak biçimde alıştırılacak`,
          ...(h
            ? [
                `Ortada çekme mili için alttan açık yarık: ${f3(h.R + 4)} mm geniş, ${f3(h.zr + h.R / 2 + 2 - HEEL.z)} mm yüksek`,
              ]
            : []),
        ],
        extra: h
          ? (m, b) =>
              m.add("slot", "extrude", "Mil yarığı", {
                sketch: m.sketch(
                  "slotsk",
                  "Yarık taslağı",
                  { std: "YZ", d: 0 },
                  outline(corners(box4(-h.R / 2 - 2, 0, h.R / 2 + 2, neat(h.zr + h.R / 2 + 2)))),
                ),
                op: "cut",
                h: heelX + 1,
                flip: 1,
                target: b,
              })
          : undefined,
      }),
      ...g.faces.map((f) => spot(f, 0, 0, 0)),
    );
    if (h) cylinder(q);
    else {
      q.add(
        headed("anglepin", `Eğik pim Ø${g.d}×${f3(Math.round(pinL + HEAD))}`, g.d, [g.d + 5, HEAD], pinL, {
          text: "1.7131, 60 HRC",
          std: "ISO 8404",
        }),
        ...g.faces.flatMap((f) =>
          g.eta.map((e) => {
            const c = on(f, xAt(zh), e);
            const [p, t] = f.e;
            return place([c.x, c.y, z.zp + zh], [p * sa, t * sa, -ca], [-t + 0, p, 0], [p * ca, t * ca, sa]);
          }),
        ),
      );
      q.add(
        {
          ...turned({
            key: "catch",
            name: `Yaylı bilyalı pim Ø${CATCH.d}×${CATCH.l}`,
            text: "Satın alma",
            S: [
              { L: CATCH.l, d: CATCH.d },
              { L: CATCH.out, d: CATCH.ball },
            ],
          }),
          spec: undefined,
          std: "Gömme tip",
        },
        ...all([-1, 1].map((i) => [catches[0], i * caught])).map((c) => upwards([c.x, c.y, neat(z.zp - CATCH.l)])),
      );
      q.add(pin("slidestop", STOP, 20), ...stops.map((c) => upwards([c.x, c.y, neat(z.zp - 12)])));
    }
    screw("boltg", 6, 20, all(gibs), z.zp + GIB.h - 7);
    screw("bolth", 8, o.T1 - 9 - roof + HEEL.deep - 2, all(heelScrews), z.zp + o.T1 - 9);
  };
  return {
    upper,
    lower,
    add,
    notesUp,
    notesLow,
    whole: ["rod", "cylinder", "boltc", "bolta", "anglepin", "catch", "slidestop", "boltg", "bolth"],
  };
}
