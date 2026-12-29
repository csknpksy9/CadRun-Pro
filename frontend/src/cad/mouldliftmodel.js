// The parts of the lifters of an injection mould, from the answer of mouldlift.js: the slanted bars with their sliding feet and the bronze
// guides under the core plate, and what the core plate and the ejector plate lose for them.
import { place } from "./machasm";
import { corners, outline } from "./machmodel";
import { FRONT, GENERAL, LEFT, TOP, box4 } from "./machparts";
import { blockPart } from "./diebendmodel";
import { sinkRound, upwards } from "./diemodel";
import { FOOT, GUIDE, faces, footRoom, guideRoom, moved, plan, slotRoom } from "./mouldlift";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

export function liftModel(o, z, { drawn, pocket }) {
  const g = o.lift;
  const [sx, sy] = o.shift;
  const D = g.D;
  const cuts = g.L.map((c) => [...c.cut, c.t, g.slope, c.top, -D].map((v) => +v.toFixed(8)));
  const everywhere = (f) => o.cav.flatMap((q) => g.L.map((c) => moved(f(c), q).map(neat)));
  const mid = (c) => {
    const [, y0, , y1] = guideRoom(g, c);
    const [a, b] = [faces(g, c, -g.under + GUIDE.t)[0] - GUIDE.end, faces(g, c, -g.under)[1] + GUIDE.end];
    return { x: (a + b) / 2, half: (b - a) / 2, y: (y0 + y1) / 2 };
  };
  const spotsOf = (c, h) =>
    o.cav.map(([cx, cy, t]) =>
      place([neat(cx + t * c.way * mid(c).x), neat(cy + t * c.y), neat(h)], [t * c.way, 0, 0], [0, t * c.way, 0]),
    );
  const screws = o.cav.flatMap(([cx, cy, t]) =>
    g.L.flatMap((c) =>
      [-1, 1].map((i) => ({
        x: neat(cx + t * c.way * mid(c).x),
        y: neat(cy + t * (c.y + i * (c.w / 2 + GUIDE.at))),
      })),
    ),
  );
  const deep = 12.5; // of the threads for the guides
  const angle = `${f3(g.al)}°`;

  // The core plate, z = 0 at its underside
  const lower = (m, body) => {
    pocket(
      m,
      body,
      "liftways",
      "Eğik itici boşlukları",
      everywhere((c) => [...slotRoom(g, c, o.hl)]),
      0,
      neat(o.T2 - o.hl),
    );
    pocket(
      m,
      body,
      "liftguides",
      "Kılavuz yuvaları",
      everywhere((c) => guideRoom(g, c)),
      0,
      GUIDE.t,
    );
    sinkRound(
      m,
      body,
      "guidetaps",
      "Kılavuz dişleri",
      screws.map((c) => ({ ...c, d: 0.85 * GUIDE.M })),
      GUIDE.t,
      deep,
    );
  };
  // The plate that holds the heads of the pins, z = 0 at its underside: the feet slide in it
  const keeper = (m, body) => {
    pocket(
      m,
      body,
      "liftfeet",
      "Eğik itici ayağı kanalları",
      everywhere((c) => footRoom(g, c, D)),
      0,
      FOOT.h,
    );
    pocket(
      m,
      body,
      "liftslots",
      "Eğik itici kanalları",
      everywhere((c) => plan(g, c, -D, -D + o.e1, FOOT.play, 1, g.go)),
      0,
      o.e1,
    );
  };

  const add = (q, { size, spots, screw }) => {
    g.L.forEach((c, i) => {
      const X = (h, face) => neat(c.way * (faces(g, c, h)[face] + c.off));
      const [y0, y1] = [c.y - c.w / 2 + sy, c.y + c.w / 2 + sy].map(neat);
      const footX = [X(-D, 0), X(-D, 1)].sort((a, b) => a - b);
      const s = c.way;
      q.add(
        {
          key: `lifter${i}`,
          name: g.L.length > 1 ? `Eğik itici ${i + 1}` : "Eğik itici",
          mat: STEEL,
          text: o.steel,
          build: (m) => {
            const body = m.add("body", "mold", "Eğik itici", {
              target: drawn(m, o.part),
              shrink: o.sh,
              size,
              level: 0,
              keep: `lift${i}`,
              lifts: cuts,
              hide: 1,
            });
            m.add("foot", "extrude", "Kayar ayak", {
              sketch: m.sketch(
                "footsk",
                "Ayak taslağı",
                { std: "XY", d: neat(-D) },
                outline(corners(box4(footX[0], neat(y0 - FOOT.arm), footX[1], neat(y1 + FOOT.arm)))),
              ),
              op: "add",
              h: FOOT.h,
              target: body,
            });
          },
          spec: {
            views: [
              { ...FRONT, hidden: false },
              { ...LEFT, hidden: false },
              { ...TOP, hidden: false },
            ],
            datums: [{ v: "front", p: [(footX[0] + footX[1]) / 2, neat(-D)], dir: [0, -1], letter: "A" }],
            tols: [],
            rough: [{ v: "front", p: [X(-D / 2, 1), neat(-D / 2)], dir: [s, 0], a: "Ra 0,4" }],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "v", a: [X(-D, 1), neat(-D)], b: [X(0, 1), 0], side: s, tol: "±0,02" },
              { v: "front", k: "h", a: [footX[0], neat(-D)], b: [footX[1], neat(-D)], side: -1, tol: "f7" },
              { v: "left", k: "h", a: [neat(-y1 - FOOT.arm), neat(-D)], b: [neat(-y0 + FOOT.arm), neat(-D)], side: -1 },
              {
                v: "left",
                k: "v",
                a: [neat(-y1 - FOOT.arm), neat(-D)],
                b: [neat(-y1 - FOOT.arm), neat(FOOT.h - D)],
                side: -1,
                tol: "-0,05/-0,1",
              },
              { v: "top", k: "v", a: [footX[0], y0], b: [footX[0], y1], side: -1, tol: "f7" },
            ],
            notes: [
              ...GENERAL.slice(0, 2),
              `Gövde ${angle} eğimli, kesiti ${f3(c.w)} × ${f3(c.t)} mm (yatay ölçü); erkek lokmadaki yoluna f7/H7 alıştırılacak`,
              `Üst ucu 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir, biçim yüzeyleri Ra 0,2`,
              "Üst yüz parça yüzeyinden 0,05 mm aşağıda kalabilir, yukarıda kalmamalı: parça yana kayarken takılır",
              "Nitrürlenecek; yan yüzeylere yağ kanalı açılacak",
            ],
          },
        },
        ...spots,
      );
    });
    const kinds = new Map();
    g.L.forEach((c) => {
      const key = [c.w, c.t].map(f3).join("|");
      kinds.set(key, [...(kinds.get(key) || []), c]);
    });
    [...kinds.values()].forEach((list, i) => {
      const c = list[0];
      const { x, half } = mid(c);
      const at = (h, face) => +(faces(g, c, h - g.under)[face] - x).toFixed(8);
      const hole = [
        [at(-1, 0), -1],
        [at(-1, 1), -1],
        [at(GUIDE.t + 1, 1), GUIDE.t + 1],
        [at(GUIDE.t + 1, 0), GUIDE.t + 1],
      ];
      const Y = neat(c.w / 2 + GUIDE.side);
      q.add(
        blockPart({
          key: `liftguide${i}`,
          name: `Eğik itici kılavuzu${kinds.size > 1 ? ` ${i + 1}` : ""}`,
          text: "Bronz CuSn12",
          prof: box4(neat(-half), 0, neat(half), GUIDE.t),
          y: [-Y, Y],
          holes: [-1, 1].flatMap((j) => {
            const y = neat(j * (c.w / 2 + GUIDE.at));
            return [
              { x: 0, y, d: GUIDE.M + 1, z: 0, h: GUIDE.t, text: "Ø7, alttan havşa Ø11 derinlik 7", label: "Delik" },
              { x: 0, y, d: 11, z: 0, h: 7, quiet: 1, label: "Havşa" },
            ];
          }),
          notes: [
            `Ortada ${angle} eğimli yol ${f3(c.w)} × ${f3(c.t)} mm H7; alt yüzde ortadan ${f3(Math.abs(at(0, 0)))} ve ${f3(at(0, 1))} mm`,
          ],
          extra: (m, b) =>
            m.add("way", "extrude", "Eğik yol", {
              sketch: m.sketch("waysk", "Eğik yol kesiti", { std: "XZ", d: neat(-c.w / 2) }, outline(corners(hole))),
              op: "cut",
              h: neat(c.w),
              flip: 1,
              target: b,
            }),
        }),
        ...list.flatMap((e) => spotsOf(e, z.core)),
      );
    });
    screw(
      "boltg",
      GUIDE.M,
      GUIDE.t - 7 + deep - 1.5,
      screws.map((c) => upwards([c.x, c.y, neat(z.core + 7)])),
    );
  };
  return {
    cuts,
    lower,
    keeper,
    add,
    whole: g.L.map((_, i) => `lifter${i}`).concat(["boltg"]),
    notesIn: [
      `Eğik itici yolları ${angle}, H7: ${g.L.map((c) => `${f3(c.w)} × ${f3(c.t)} mm`).join(" ; ")}; tel erozyonla kesilecek`,
    ],
    notesLow: [
      `Altta eğik itici kılavuzu yuvaları, derinlik ${GUIDE.t}; ${screws.length}×M${GUIDE.M} derinlik ${deep - 1.5}`,
    ],
    notesKeep: [`Altta eğik itici ayakları için kanal, derinlik ${FOOT.h} H8; ayak burada ${f3(g.go)} mm yürür`],
    says: `Eğik itici ${angle}: ${f3(g.travel)} mm itmede yana ${f3(g.go)} mm çekilir. Kalıp kapanmadan itici plaka tam geri gelmelidir`,
  };
}
