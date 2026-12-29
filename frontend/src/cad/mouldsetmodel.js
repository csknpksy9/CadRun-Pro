// The parts that only moulds for thermosets have, from the answer of mouldset.js: loading plate, pot, plunger, heaters, insulating boards
import { place } from "./machasm";
import { axis, circle, line, outline } from "./machmodel";
import { box4, cylPart, platePart } from "./machparts";
import { sinkRound, upwards } from "./diemodel";
import { BOARD, HEATER, LOAD, POT } from "./mouldset";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const mid = { x: 0, y: 0 };
const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
const holes = (m, body, key, name, C, d, from, h) =>
  sinkRound(
    m,
    body,
    key,
    name,
    C.map((c) => ({ x: c.x, y: c.y, d })),
    neat(from),
    neat(h),
  );

// Compression: the plate that holds the loose compound, screwed to the cavity plate from the open side
export function loadModel(o, z, { pocket }) {
  const { Ts: T, W, L, cav, dp, load: g } = o;
  const [w, l] = g.size;
  const posts = o.posts.map(at);
  const xs = Math.max(...o.bolts.map((c) => c[0]));
  const ys = Math.max(...o.bolts.map((c) => c[1]));
  const screws = [-1, 1].flatMap((i) => [-1, 1].map((j) => at([i * xs, (j * ys) / 2])));
  const room = (e) => cav.map(([x, y]) => [x - w / 2 + e, y - l / 2 + e, x + w / 2 - e, y + l / 2 - e, LOAD.r]);
  // [sx, sy]: middle of the insert where the part stands at the origin; what lies round the force is cut away
  const force = (m, body, rim) => {
    const e = LOAD.play;
    pocket(
      m,
      body,
      "force",
      "Zımba çevresi",
      [
        [rim[0] - 1, rim[1] - 1, rim[2] + 1, rim[3] + 1],
        [-w / 2 + e, -l / 2 + e, w / 2 - e, l / 2 - e, LOAD.r - e],
      ],
      -T,
      T,
    );
  };
  const upper = (m, body) => holes(m, body, "ltaps", "Yükleme plakası dişleri", screws, 6.8, 0, 18);
  const add = (q, { screw }) => {
    const c = room(0)[0];
    q.add(
      platePart({
        key: "lplate",
        name: "Yükleme plakası",
        mat: STEEL,
        text: "1.2311, 1080 MPa",
        t: T,
        tolT: "±0,02",
        P: box4(-W / 2, -L / 2, W / 2, L / 2),
        loc: "±0,01",
        pos: "0,02",
        cutX: cav[0][0],
        dims: [
          { v: "front", k: "h", a: [c[0], c[3]], b: [c[2], c[3]], side: 1, tol: "H8" },
          { v: "front", k: "v", a: [c[2], c[1]], b: [c[2], c[3]], side: 1, tol: "H8" },
        ],
        holes: [
          ...posts.map((p) => ({ ...p, d: dp, fit: "H7" })),
          ...screws.map((p) => ({ ...p, d: 9, text: "Ø9, alttan havşa Ø15 derinlik 9" })),
        ],
        notes: [
          `Toz boşlukları ${f3(w)} × ${f3(l)} mm, köşeler R${LOAD.r}; zımbayla her yanda ${f3(LOAD.play)} mm boşluk`,
          "Zımbanın dört yanına 0,1 mm derin taşma kanalı taşlanacak; boşluk yüzeyleri Ra 0,2, sert krom",
        ],
        extra: (m, body) => {
          pocket(m, body, "rooms", "Toz boşlukları", room(0), 0, T);
          holes(m, body, "caps", "Cıvata havşaları", screws, 15, 0, 9);
        },
      }),
      place([0, 0, z.zp - T]),
    );
    screw(
      "boltp",
      8,
      T - 9 + 14,
      screws.map((p) => upwards([p.x, p.y, neat(z.zp - T + 9)])),
    );
  };
  return {
    upper,
    force,
    add,
    notesUp: ["Altta yükleme plakası için 4×M8, derinlik 16"],
    whole: ["boltp"],
  };
}

// Transfer: the pot in its own plate over the cavity plate, and the plunger on the plate of the press
export function potModel(o, z) {
  const { W, L, over, Tc, M, pot: g, n, spotZ, shankD, d0, dE, Dr, Dm } = o;
  const T = g.T;
  const bolts = o.bolts.map(at);
  const dowels = o.dowels.map(at);
  const zt = z.top + T; // top of the pot
  const outer = g.D + 2 * POT.wall;
  const flange = outer + 2 * POT.collar;
  const xh = outer / 2 + POT.play2;
  const wire = [-xh, xh];
  const [capD, capH] = o.head;
  const bushEnd = n === 1 ? z.zp + spotZ + 4 : z.zp;
  const Lb = neat(z.top + POT.floor - bushEnd);
  const r = g.D / 4;
  const four = [-1, 1].flatMap((i) => [-1, 1].map((j) => at([i * r, j * r])));
  const mb = g.D >= 60 ? 10 : 6;
  const [bh, bk] = mb === 10 ? [18, 11] : [11, 7];
  const upper = (m, body) => holes(m, body, "collar", "Yolluk burcu yuvası", [mid], shankD + 6, o.T1 - 6, 6);
  const add = (q, { screw }) => {
    q.add(
      platePart({
        key: "pplate",
        name: "Pota plakası",
        mat: STEEL,
        text: "1.1730",
        t: T,
        tolT: "±0,02",
        P: box4(-W / 2, -L / 2, W / 2, L / 2),
        cutX: 0,
        holes: [
          { ...mid, d: outer, fit: "H7", text: `Ø${f3(outer)}, alttan havşa Ø${f3(flange)} derinlik ${POT.collarH}` },
          ...bolts.map((c) => ({ ...c, d: M + 1, text: `Ø${M + 1}, üstten havşa Ø${capD + 2} derinlik ${capH + 1}` })),
        ],
        notes: [
          `Altta iki merkezleme pimi deliği Ø10 H7, derinlik 13`,
          `Isıtıcı delikleri 2×Ø${HEATER} H7, boydan boya; ortadan ${f3(xh)} mm, alttan ${f3(T / 2)} mm`,
        ],
        extra: (m, body) => {
          holes(m, body, "collar", "Pota flanşı yuvası", [mid], flange, 0, POT.collarH);
          holes(m, body, "caps", "Cıvata havşaları", bolts, capD + 2, T - capH - 1, capH + 1);
          holes(m, body, "dowels", "Pim delikleri", dowels, 10, 0, 13);
          m.add("wires", "extrude", "Isıtıcı delikleri", {
            sketch: m.sketch(
              "wiresk",
              "Isıtıcı taslağı",
              { std: "XZ", d: neat(-L / 2) },
              wire.map((x, i) => circle(`c${i}`, [neat(x), neat(T / 2)], HEATER / 2)),
            ),
            op: "cut",
            h: L,
            flip: 1,
            target: body,
          });
        },
      }),
      place([0, 0, z.top]),
    );
    const round = (key, name, S, more) => ({
      key,
      name,
      mat: STEEL,
      build: (m) =>
        m.add("body", "revolve", name.split(" Ø")[0], {
          sketch: m.sketch("sk", "Kesit", { std: "XY", d: 0 }, [
            ...outline(S.map((p, i) => ({ id: i, p: p.map(neat) }))),
            { ...axis(0, 0, 1), p1: [-5, 0], p2: [T + 100, 0] },
          ]),
          angle: 360,
          op: "new",
        }),
      ...more,
    });
    const up = (h) => place([0, 0, neat(h)], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
    q.add(
      round(
        "pot",
        `Pota Ø${f3(g.D)}×${f3(T - POT.floor)}`,
        [
          [0, shankD / 2],
          [0, flange / 2],
          [POT.collarH, flange / 2],
          [POT.collarH, outer / 2],
          [T, outer / 2],
          [T, g.D / 2],
          [POT.floor, g.D / 2],
          [POT.floor, shankD / 2],
        ],
        { text: "1.2379, 60 HRC", std: "Resme göre, iç yüzey parlatılmış" },
      ),
      up(z.top),
    );
    const S = [
      [0, d0 / 2],
      [0, shankD / 2],
      [neat(z.top - 6 - bushEnd), shankD / 2],
      [neat(z.top - 6 - bushEnd), shankD / 2 + 3],
      [neat(z.top - bushEnd), shankD / 2 + 3],
      [neat(z.top - bushEnd), shankD / 2],
      [Lb, shankD / 2],
      [Lb, dE / 2],
    ];
    const bush = round("sprue", `Yolluk burcu Ø${shankD}×${f3(Lb)}`, S, {
      text: "1.2826, 54 HRC",
      std: "Resme göre, geniş ucu potada",
    });
    const base = bush.build;
    bush.build = (m) => {
      const body = base(m);
      if (n > 1)
        m.add("run", "extrude", "Dağıtıcı ağzı", {
          sketch: m.sketch("runsk", "Dağıtıcı taslağı", { std: n === 4 ? "XZ" : "XY", d: -shankD }, [
            circle("c", [0, 0], (n === 4 ? Dm : Dr) / 2),
          ]),
          op: "cut",
          h: 2 * shankD,
          flip: 1,
          target: body,
        });
    };
    q.add(bush, up(bushEnd));
    const Lp = neat(T - POT.floor - POT.cull);
    q.add(
      {
        key: "plunger",
        name: `Pota zımbası Ø${f3(g.D)}×${f3(Lp)}`,
        mat: STEEL,
        text: "1.2379, 60 HRC",
        std: "Ucunda kırlangıç kanal, 3 mm",
        build: (m) => {
          const body = m.add("body", "extrude", "Zımba", {
            sketch: m.sketch("sk", "Zımba taslağı", { std: "XY", d: 0 }, [circle("c", [0, 0], g.D / 2 - POT.play)]),
            op: "new",
            h: Lp,
          });
          holes(
            m,
            body,
            "taps",
            "Bağlama dişleri",
            four,
            mb * 0.85,
            Lp - Math.min(2.2 * mb, Lp - 5),
            Math.min(2.2 * mb, Lp - 5),
          );
        },
      },
      place([0, 0, neat(z.top + POT.floor + POT.cull)]),
    );
    q.add(
      platePart({
        key: "clampt",
        name: "Zımba plakası",
        mat: STEEL,
        text: "1.1730",
        t: Tc,
        P: box4(-W / 2 - over, -L / 2, W / 2 + over, L / 2),
        holes: four.map((c) => ({ ...c, d: mb + 1, text: `Ø${mb + 1}, üstten havşa Ø${bh + 2} derinlik ${bk + 1}` })),
        notes: ["Presin üst tablasına bağlanır; zımba potaya presin kızağıyla merkezlenir"],
        extra: (m, body) => holes(m, body, "caps", "Cıvata havşaları", four, bh + 2, Tc - bk - 1, bk + 1),
      }),
      place([0, 0, zt]),
    );
    screw(
      "boltz",
      mb,
      Tc - bk - 1 + Math.min(1.6 * mb, Lp - 8),
      four.map((c) => [c.x, c.y, neat(zt + Tc - bk - 1)]),
    );
  };
  return {
    upper,
    add,
    wire: wire.map((x) => [x, neat(z.top + T / 2)]),
    top: zt,
    end: zt + Tc,
    notesUp: [`Ortada yolluk burcu için üstten havşa Ø${shankD + 6} derinlik 6`],
    whole: ["boltz"],
  };
}

// Heaters in the holes of the plates, and the boards that keep the heat from the press; wires: [x, z] of every hole
export function warmModel(q, o, z, wires) {
  const { W, L, over, heat } = o;
  const Lh = L - 10;
  q.add(
    {
      ...cylPart("heater", `Fişek rezistans Ø${HEATER}×${Lh}, ${heat.each} W`, HEATER, Lh, {
        mat: STEEL,
        text: "Paslanmaz kılıflı",
        std: "Satın alma, 230 V",
      }),
    },
    ...wires.map(([x, h]) => place([neat(x), neat(-Lh / 2), neat(h)], [0, 1, 0], [0, 0, 1], [1, 0, 0])),
  );
  const board = (key, name, hole) =>
    platePart({
      key,
      name,
      mat: "Naylon (PA)",
      text: "Cam elyaflı yalıtım levhası",
      t: BOARD,
      P: box4(-W / 2 - over, -L / 2, W / 2 + over, L / 2),
      holes: hole ? [{ ...mid, d: hole }] : [],
      notes: [
        "Bağlama plakasına 4 havşa başlı cıvatayla tutturulur; iki yüz birlikte taşlanacak, kalınlık farkı en çok 0,02",
      ],
    });
  q.add(board("boardb", `${o.load ? "Üst" : "Alt"} yalıtım levhası`, 40), place([0, 0, -BOARD]));
  q.add(board("boardt", `${o.load ? "Alt" : "Üst"} yalıtım levhası`, 0), place([0, 0, neat(z.end)]));
}
