// The parts of the side core of a gravity casting die, from the answer of sidecore.js: the core on its carrier, the rod, and the cylinder on its stand.
import { place } from "./machasm";
import { circle, corners, outline } from "./machmodel";
import { box4, cylPart } from "./machparts";
import { blockPart } from "./diebendmodel";
import { capScrew, turned } from "./diemodel";
import { across } from "./dieframe";
import { BOLTS, CAPS } from "./diecalc";
import { RIB } from "./sidecore";

const STEEL = "Çelik";
const neat = (x) => +x.toFixed(4) + 0;
const f2 = (v) => String(+(+v).toFixed(2)).replace(".", ",");

export const slab = (m, body, key, name, [x0, y0, x1, y1], z, h, op) =>
  m.add(key, "extrude", name, {
    sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XY", d: neat(z) }, outline(corners(box4(x0, y0, x1, y1)))),
    op,
    ...(op === "cut" ? { flip: 1 } : {}),
    h: neat(h),
    target: body,
  });
// What the fixed half loses; face: x of its side in the axes of the half
export function sideCuts(m, body, c, face) {
  const [x0, x1, r] = [neat(c.x), neat(face + 1), c.sw / 2];
  slab(m, body, "carrier", "Yan maça yuvası", [x0, neat(c.y - r), x1, neat(c.y + r)], 0, c.hb, "cut");
  slab(
    m,
    body,
    "grooves",
    "Kılavuz kanalları",
    [x0, neat(c.y - r - RIB.w), x1, neat(c.y + r + RIB.w)],
    RIB.z,
    RIB.h,
    "cut",
  );
  const L = [-1, 1].flatMap((i) => c.rows.map((z) => ({ y: neat(c.y + i * c.off), z, d: neat(0.85 * c.bolt) })));
  across(m, body, "stand", "Silindir ayağı dişleri", neat(face - 2 * c.bolt - 4), L, 2 * c.bolt + 4);
}
export const sideNote = (c) =>
  `Yan maça yuvası ${f2(c.sw)} H8 × ${f2(c.hb)} mm, iki yanda ${RIB.w}×${RIB.h} kılavuz kanalı, ayırma yüzeyinden ${RIB.z} mm; silindir ayakları için yan yüzde 4×M${c.bolt} derinlik ${2 * c.bolt}`;

// The parts beside the die. spot: place of the half, at: (x out from the side of the die, y from the axis of the core, z over the parting plane) → place
export function sideParts(q, o, { drawn, part, feature, spot, face, at }) {
  const c = o.side;
  const r = c.sw / 2;
  q.add(
    {
      key: "sidecore",
      name: "Yan maça",
      mat: STEEL,
      text: "1.2344, 44 HRC",
      build: (m) => {
        const src = drawn(m, part);
        const body = m.add("body", "mold", "Yan maça burnu", { target: src, ...feature, keep: "slide0", hide: 1 });
        slab(m, body, "block", "Kızak gövdesi", [neat(c.x), neat(c.y - r), neat(face), neat(c.y + r)], 0, c.hb, "add");
        slab(
          m,
          body,
          "ribs",
          "Kılavuz kulakları",
          [neat(c.x), neat(c.y - r - RIB.w), neat(face), neat(c.y + r + RIB.w)],
          RIB.z,
          RIB.h,
          "add",
        );
        across(
          m,
          body,
          "rod",
          "Çekme mili dişi",
          neat(face - c.deep - 2),
          [{ y: c.y, z: c.zr, d: neat(0.85 * c.M) }],
          c.deep + 3,
        );
      },
      spec: {
        views: [
          { id: "front", n: [0, -1, 0], x: [1, 0, 0], cut: [0, c.y, 0], hidden: false },
          { id: "left", n: [1, 0, 0], x: [0, 1, 0], at: "right", hidden: false },
        ],
        datums: [{ v: "front", p: [neat(c.x + c.long * 0.4), 0], dir: [0, -1], letter: "A" }],
        tols: [],
        rough: [{ v: "front", p: [neat(c.x + c.long * 0.7), 0], dir: [0, -1], a: "Ra 0,8" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: [neat(c.x), 0], b: [neat(face), 0], side: -1 },
          { v: "front", k: "v", a: [neat(face), 0], b: [neat(face), c.hb], side: 1, tol: "f8" },
          { v: "left", k: "h", a: [neat(c.y - r), c.hb], b: [neat(c.y + r), c.hb], side: 1, tol: "-0,1/-0,15" },
        ],
        notes: [
          `Burun 3B modelden işlenir; ölçülere % ${f2(o.sh)} çekme payı eklidir, çekme yönünde eğim en az 2°`,
          `Arkada çekme mili için M${c.M}, derinlik ${c.deep}; ekseni alt yüzden ${f2(c.zr)} mm yukarıda`,
          "Kızak yüzeyleri grafitle yağlanır; sıcakta yuvasında 0,1 mm boşlukla yürüyecek",
        ],
      },
    },
    spot,
  );
  const reach = neat(c.D + c.t - c.S - 2); // the rod of the cylinder stands out by its stroke while the core is in
  q.add(
    turned({
      key: "siderod",
      name: `Çekme mili Ø${c.R}×${f2(reach)}, M${c.M}`,
      text: "42CrMo4",
      S: [
        { L: c.deep, d: c.M },
        { L: reach, d: c.R },
      ],
      notes: [`Önde M${c.M} diş yan maçaya, arkada M${c.M} diş silindir miline; karşı somunla kilitlenir`],
    }),
    at(-c.deep, 0, c.zr),
  );
  const four = [-1, 1].flatMap((i) => c.rows.map((z) => [i * c.off, z]));
  const [capB, capC] = [CAPS[c.bolt], CAPS[c.m]];
  q.add(
    cylPart("sidesleeve", `Silindir ayağı Ø${c.sleeve}×${c.D}`, c.sleeve, c.D, {
      mat: STEEL,
      text: "S355",
      di: c.bolt + 1,
      notes: ["Dördü birlikte taşlanacak"],
    }),
    ...four.map(([y, z]) => at(0, y, z)),
  );
  const holes = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (c.w / 2 - c.m), neat(c.zr + j * (c.h / 2 - c.m))]));
  const flat = (L, d) => L.map(([y, z]) => ({ y, z, d }));
  const low = Math.min(c.rows[0] - c.sleeve / 2, c.zr - c.h / 2) - 2;
  const top = Math.max(c.rows[1] + c.sleeve / 2, c.zr + c.h / 2) + 2;
  const out = Math.max(c.off + c.sleeve / 2, c.w / 2) + 2;
  q.add(
    blockPart({
      key: "sideplate",
      name: "Silindir plakası",
      text: "S355",
      prof: [
        [0, low],
        [c.t, low],
        [c.t, top],
        [0, top],
      ].map((p) => p.map(neat)),
      y: [neat(-out), neat(out)],
      dims: [],
      notes: [
        `Mil geçişi Ø${c.R + 2}, alttan ${f2(c.zr - low)} mm; silindir için 4×Ø${c.m + 1}, kalıp yüzünde havşa Ø${capC[0] + 2} derinlik ${capC[1] + 1}: eksenden ±${f2(c.w / 2 - c.m)} ve ±${f2(c.h / 2 - c.m)} mm`,
        `Ayaklar için 4×Ø${c.bolt + 1}: eksenden ±${f2(c.off)} mm, alttan ${c.rows.map((z) => f2(z - low)).join(" ve ")} mm`,
      ],
      extra: (m, b) => {
        across(m, b, "bore", "Mil geçişi", 0, [{ y: 0, z: c.zr, d: c.R + 2 }], c.t);
        across(m, b, "ch", "Silindir cıvatası delikleri", 0, flat(holes, c.m + 1), c.t);
        across(m, b, "cc", "Silindir cıvatası havşaları", 0, flat(holes, capC[0] + 2), capC[1] + 1);
        across(m, b, "fh", "Ayak cıvatası delikleri", 0, flat(four, c.bolt + 1), c.t);
      },
    }),
    at(c.D, 0, 0),
  );
  q.add(
    {
      key: "sidecylinder",
      name: `Blok silindir Ø${c.B}/${c.R}×${f2(c.S)}`,
      mat: STEEL,
      text: "Satın alma",
      std: `En az ${f2(c.ph)} bar, sıcağa dayanıklı`,
      build: (m) => {
        const b = m.add("body", "extrude", "Silindir gövdesi", {
          sketch: m.sketch(
            "sk",
            "Gövde taslağı",
            { std: "YZ", d: 0 },
            outline(corners(box4(-c.w / 2, -c.h / 2, c.w / 2, c.h / 2))),
          ),
          op: "new",
          h: neat(c.len),
        });
        across(
          m,
          b,
          "taps",
          "Bağlama dişleri",
          0,
          holes.map(([y, z]) => ({ y, z: neat(z - c.zr), d: neat(0.85 * c.m) })),
          2 * c.m + 2,
        );
        m.add("rod", "extrude", "Silindir mili", {
          sketch: m.sketch("rsk", "Mil taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], c.R / 2)]),
          op: "add",
          h: neat(c.S + 2),
          flip: 1,
          target: b,
        });
      },
    },
    at(c.D + c.t, 0, c.zr),
  );
  const fit = (L) => BOLTS.filter((x) => x <= L).at(-1);
  q.add(
    capScrew("boltst", c.bolt, fit(c.t + c.D + 2 * c.bolt), capB),
    ...four.map(([y, z]) => at(c.D + c.t, y, z, -1)),
  );
  q.add(
    capScrew("boltcy", c.m, fit(c.t - capC[1] - 1 + 2 * c.m), capC),
    ...holes.map(([y, z]) => at(c.D + capC[1] + 1, y, z)),
  );
  return ["siderod", "sidesleeve", "sidecylinder", "boltst", "boltcy"];
}
export const placeAt =
  (origin) =>
  (x, y, z, way = 1) =>
    place([neat(origin[0] + x), neat(origin[1] + y), neat(origin[2] + z)], [way, 0, 0], [0, way, 0]);
