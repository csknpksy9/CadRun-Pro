// The parts of a stripper plate, from the answer of mouldstrip.js: the plate between the halves, the hardened ring round every core, the
// rods that push the plate, and the columns, which here stand on the moving side so that the plate stays on them while it moves.
import { place } from "./machasm";
import { box4, cylPart, platePart, TOP, GENERAL } from "./machparts";
import { located } from "./diecompmodel";
import { sinkRound, turned, upwards } from "./diemodel";
import { STRIP } from "./mouldstrip";

const STEEL = "Çelik";
const RC = 8;
const HEAD = 6; // head of a column
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

export function stripModel(o, z, { drawn, across, along, pocket, corners }) {
  const { Ts, T1, T2, W, L, n, a, b, cav, dp, db, rp, Xc, Yc, Dr, Dm, strip } = o;
  const sB = z.core + T2; // underside of the stripper plate
  const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
  const posts = o.posts.map(at);
  const rods = o.back.map(at);
  const cavities = (P) => cav.flatMap(([cx, cy, t]) => P.map(([x, y]) => at([cx + t * x, cy + t * y])));
  const e = 1.5 * STRIP.screw;
  const own = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (a / 2 - e), j * (b / 2 - e)]));
  const screws = cavities(own);
  const deep = Ts - STRIP.web; // height of the ring
  const up = Math.min(T1 - 5, 5 * Math.floor((2.2 * dp) / 5)); // bush of the upper plate
  const [x0, y0, , x1, y1] = o.box;
  const [sx, sy] = o.shift;
  const open = [x0 - sx - 3, y0 - sy - 3, x1 - sx + 3, y1 - sy + 3]; // the web keeps clear of the neck of the core
  const opens = cav.map(([cx, cy, t]) => {
    const p = at([cx + t * open[0], cy + t * open[1]]);
    const q = at([cx + t * open[2], cy + t * open[3]]);
    return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y), 5];
  });
  const nests = cav.map(([cx, cy]) => [cx - a / 2, cy - b / 2, cx + a / 2, cy + b / 2, RC]);
  const stud = Math.min(1.5 * strip.stud, Ts - 6);
  const holes = (m, body, key, name, C, d, from, h) =>
    sinkRound(
      m,
      body,
      key,
      name,
      C.map((c) => ({ ...c, d })),
      from,
      h,
    );

  // What the two plates of the mould set lose; upper: seen from z = 0, lower: from its underside
  const upper = (m, body) => {
    holes(m, body, "bushes", "Burç yuvaları", posts, db, 0, up);
    holes(m, body, "bushes2", "Sütun boşlukları", posts, dp + 2, up, T1 - up);
  };
  const lower = (m, body) => {
    holes(m, body, "heads", "Sütun başı yuvaları", posts, dp + 5, 0, HEAD);
    if (n > 1) holes(m, body, "plug", "Tapa dişi", [{ x: 0, y: 0 }], 20, 0, 15);
  };
  const notesUp = [
    `Burç yuvaları Ø${db} H7, alttan derinlik ${up}; üstü Ø${dp + 2}. Sıyırıcı ve erkek plaka ile birlikte işlenecek`,
  ];

  const add = (q, { head, spots, size, rim, slug }) => {
    const gate = [o.gx - o.landG - 0.3, -o.wg / 2, o.gx + 0.3, o.wg / 2];
    const hold = own.map(([x, y]) => ({ x: neat(x + sx), y: neat(y + sy) }));
    q.add(
      {
        key: "stripring",
        name: "Sıyırıcı lokma",
        mat: STEEL,
        text: "1.2842, 58 HRC",
        build: (m) => {
          const src = drawn(m, o.part);
          const body = m.add("body", "mold", "Sıyırıcı biçim", {
            target: src,
            shrink: o.sh,
            size,
            level: 0,
            keep: "strip",
            strip: Ts,
            hide: 1,
          });
          corners(m, body, rim, -Ts - 1, Ts + 2);
          pocket(m, body, "under", "Alt boşluk", [[rim[0] - 1, rim[1] - 1, rim[2] + 1, rim[3] + 1]], -Ts, STRIP.web);
          holes(m, body, "holes", "Cıvata delikleri", hold, 7, -deep, deep);
          holes(m, body, "caps", "Cıvata havşaları", hold, 11, -7, 7);
          if (n > 1) {
            across(m, body, "runner", "Dağıtıcı kanal", [{ y: 0, z: 0, d: Dr }], size[0], o.gx - o.landG);
            if (o.gateSide < 0) pocket(m, body, "gate", "Yolluk ağzı", [gate], -o.hg, o.hg);
          }
        },
        spec: {
          views: [
            { ...TOP, id: "front", at: undefined, hidden: false },
            { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [neat(sx), 0, 0], hidden: false },
          ],
          datums: [{ v: "side", p: [-deep, sy + b * 0.4], dir: [-1, 0], letter: "A" }],
          tols: [{ v: "side", p: [0, sy - b * 0.42], dir: [1, 0], rows: [row("∥", "0,01", "A")] }],
          rough: [{ v: "side", p: [0, sy + b * 0.42], dir: [1, 0], a: "Ra 0,4" }],
          cuts: [],
          thin: [],
          dims: [
            { v: "front", k: "h", a: [rim[0], rim[1]], b: [rim[2], rim[1]], side: -1, tol: "g6" },
            { v: "front", k: "v", a: [rim[2], rim[1]], b: [rim[2], rim[3]], side: 1, tol: "g6" },
            { v: "side", k: "h", a: [-deep, rim[1]], b: [0, rim[1]], side: -1, tol: "+0,02/0" },
            ...located(
              hold.map((c) => ({ c: [c.x, c.y] })),
              [rim[0], rim[1]],
              () => 7,
              "",
              { text: "Ø7, üstten havşa Ø11 derinlik 7" },
            ),
          ],
          notes: [
            ...GENERAL.slice(0, 2),
            "İç biçim 3B modelden işlenir; 5° koni erkek lokmaya alıştırılacak",
            `Köşeler R${RC}`,
          ],
        },
      },
      ...spots,
    );
    q.add(
      platePart({
        key: "splate",
        name: "Sıyırıcı plaka",
        mat: STEEL,
        text: "1.1730",
        t: Ts,
        tolT: "±0,02",
        P: box4(-W / 2, -L / 2, W / 2, L / 2),
        loc: "±0,01",
        pos: "0,02",
        cutX: nests[0][0] + a / 2,
        holes: [
          ...posts.map((c) => ({ ...c, d: db, fit: "H7" })),
          ...screws.map((c) => ({ ...c, d: 5.1, text: "M6" })),
          ...(slug ? [{ x: 0, y: 0, d: slug.d, fit: "H7" }] : []),
        ],
        notes: [
          `Lokma yuvaları ${f3(a)} × ${f3(b)} H7, üstten derinlik ${f3(deep)} mm, köşeler R${RC}; ortaları boydan boya açık, kenardan ${f3(e + 3)} mm'den içeride`,
          `Altta itme çubukları için ${rods.length}×M${strip.stud}, derinlik ${f3(stud)}`,
          "Burç yuvaları dişi ve erkek plaka ile birlikte işlenecek",
        ],
        extra: (m, body) => {
          pocket(m, body, "nest", "Lokma yuvaları", nests, Ts - deep, deep);
          pocket(m, body, "open", "Erkek boşlukları", opens, 0, STRIP.web);
          holes(m, body, "rods", "Çubuk dişleri", rods, strip.stud, 0, stud);
          if (n > 1) {
            const rows = n === 4 ? [-Yc, Yc] : [0];
            across(
              m,
              body,
              "runner",
              "Dağıtıcı kanal",
              rows.map((y) => ({ y, z: Ts, d: Dr })),
              -Xc + a / 2 - 1,
              Xc - a / 2 + 1,
            );
            if (n === 4) along(m, body, "mainrun", "Ana dağıtıcı", [{ x: 0, z: Ts, d: Dm }], -Yc, Yc);
          }
        },
      }),
      place([0, 0, sB]),
    );
    const Lp = neat(T2 + Ts + T1 - 5 - HEAD);
    head("post", `Kılavuz sütun Ø${dp}×${f3(Lp + HEAD)}`, dp, dp + 4.5, HEAD, Lp, {
      std: "ISO 8017",
      text: "1.7131, 60 HRC",
      at: posts.map((c) => upwards([c.x, c.y, z.core + HEAD])),
    });
    const bush = (key, h, zAt) =>
      q.add(
        cylPart(key, `Kılavuz burç Ø${dp}/${db}×${f3(h)}`, db, h, {
          di: dp,
          mat: STEEL,
          text: "1.7131, 60 HRC",
          std: "ISO 8018",
        }),
        ...posts.map((c) => upwards([c.x, c.y, zAt])),
      );
    bush("bush", up, z.zp);
    bush("bushs", Ts, sB);
    const shank = neat(sB - z.keep - 5);
    q.add(
      turned({
        key: "rod",
        name: `İtme çubuğu Ø${rp}×${f3(shank + 5)}`,
        text: "Nitrürlenmiş çelik",
        tip: 1,
        notes: [`Ucunda M${strip.stud}, boy ${f3(stud - 2)} mm; sıyırıcı plakaya vidalanır`],
        S: [
          { L: 5, d: rp + 4 },
          { L: shank, d: rp, dia: `Ø${rp}`, fit: "g6" },
          { L: neat(stud - 2), d: strip.stud },
        ],
      }),
      ...rods.map((c) => upwards([c.x, c.y, z.keep])),
    );
    if (slug) {
      const len = neat(z.zp - slug.h - Dr / 2 - z.core - 15);
      q.add(
        turned({
          key: "puller",
          name: `Yolluk çekici pim Ø${slug.d}`,
          text: "Nitrürlenmiş çelik",
          tip: 1,
          notes: [
            "Uçta 5° ters konik ya da Z kanca taşlanacak; erkek plakada durur, sıyırıcı plaka yolluğu ondan sıyırır",
          ],
          S: [
            { L: 5, d: slug.d + 4 },
            { L: len, d: slug.d, dia: `Ø${slug.d}`, fit: "g6" },
          ],
        }),
        upwards([0, 0, z.core + 10]),
      );
      q.add(
        cylPart("pullplug", "Vidalı tapa M20×10", 20, 10, { mat: STEEL, text: "Çelik 45H", std: "ISO 4026" }),
        upwards([0, 0, z.core]),
      );
    }
  };
  return { upper, lower, add, notesUp, screws, whole: ["rod", "pullplug"] };
}
