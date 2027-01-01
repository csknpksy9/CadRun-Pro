// The parts of mouldkit.js and the holes that they need in the plates, called from mouldmodel.js
import { place } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { box4, cylPart } from "./machparts";
import { HEADS } from "./mould";
import { BAR, FOOT, LOCK } from "./mouldkit";
import { capScrew, downwards, sinkRound, upwards } from "./diemodel";

const STEEL = "Çelik";
const neat = (v) => +v.toFixed(4);
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const tan = Math.tan((LOCK.draft * Math.PI) / 180);
const turn = (key, name, P, more) => ({
  key,
  name,
  mat: STEEL,
  ...more,
  build: (m) => {
    m.add("body", "revolve", name, {
      sketch: m.sketch("sk", `${name} kesiti`, { std: "XY", d: 0 }, [
        ...outline(P.map((p, i) => ({ id: i, p: p.map(neat) }))),
        axis(0, -5, Math.max(...P.map((p) => p[0])) + 5),
      ]),
      angle: 360,
      op: "new",
    });
  },
});

// z: heights of the plates, tools: along, across and pocket of mouldmodel.js
export function kitModel(o, z, { along, across, pocket }) {
  const k = o.kit;
  const { T1, T2, W, L, Ts } = o;
  const X = W / 2;
  const Y = L / 2;
  const round = (C, d) => C.map(([x, y]) => ({ x: neat(x), y: neat(y), d }));
  const tap = (m) => 0.85 * m;
  const { lock, guide, bar, eye, foot, pry } = k;
  const M = LOCK.m;
  const head = (T) => T - (lock?.wall || 0) - (lock?.D || 0); // the head of its screw lies so deep in the back of the plate
  // what both plates have: s: 1 upper, -1 lower half; h: height of a place over the parting plane, in the plate
  const edges = (m, body, T, h) => {
    if (eye)
      along(
        m,
        body,
        "eyes",
        "Taşıma dişleri",
        eye.at.map((x) => ({ x, z: T / 2, d: tap(eye.m) })),
        Y - eye.deep,
        Y,
      );
    if (foot)
      along(
        m,
        body,
        "feet",
        "Ayak dişleri",
        foot.at.map((x) => ({ x, z: T / 2, d: tap(FOOT.m) })),
        -Y,
        -Y + FOOT.in + 3,
      );
    bar?.at.forEach(({ o: [x, y], n: [u] }, i) => {
      const name = "Taşıma kilidi dişleri";
      const deep = bar.into + 2;
      if (u)
        across(m, body, `bar${i}`, name, [{ y, z: h, d: tap(bar.m) }], u > 0 ? X - deep : -X, u > 0 ? X : deep - X);
      else along(m, body, `bar${i}`, name, [{ x, z: h, d: tap(bar.m) }], Y - deep, Y);
    });
  };
  const locks = (m, body, T, face, back) => {
    if (!lock) return;
    sinkRound(m, body, "locks", "Konik kilit yuvaları", round(lock.at, lock.D), face, lock.D);
    sinkRound(m, body, "locks2", "Kilit cıvatası delikleri", round(lock.at, M + 1), 0, T);
    sinkRound(m, body, "locks3", "Kilit cıvatası havşaları", round(lock.at, HEADS[M][0] + 1), back, head(T));
  };
  const words = (T, up) => [
    ...(lock
      ? [
          `Konik kilit yuvaları ${lock.at.length}×Ø${lock.D} H7, ayırma yüzeyinden derinlik ${lock.D}; x = ±${f3(Math.abs(lock.at[0][0]))}, y = ±${f3(Math.abs(lock.at[0][1]))} mm; iki plaka birlikte işlenecek. Arkadan Ø${M + 1}, havşa Ø${HEADS[M][0] + 1} derinlik ${f3(head(T))}`,
        ]
      : []),
    ...(eye
      ? [
          `Üst kenarda taşıma dişi M${eye.m}, derinlik ${f3(eye.deep)}; ortadan x = ${eye.at.map(f3).join(" ; ")} mm, kalınlığın ortasında`,
        ]
      : []),
    ...(foot ? [`Alt kenarda ayak dişleri M${FOOT.m}, derinlik ${FOOT.in}; x = ±${f3(foot.at[1])} mm`] : []),
    ...(bar
      ? [
          `${bar.at[0].n[0] ? "İki yanda" : "Üst kenarda"} taşıma kilidi dişi M${bar.m}, derinlik ${f3(bar.into)}; ${bar.at[0].n[0] ? "y" : "x"} = ${bar.at.map((c) => f3(c.o[c.n[0] ? 1 : 0])).join(" ; ")} mm, ayırma yüzeyinden ${f3(up ? bar.up : bar.low)} mm`,
        ]
      : []),
  ];
  return {
    notesUp: words(T1, true),
    notesLow: [
      ...words(T2, false),
      ...(pry ? [`Ayırma yüzeyinde dört köşede plakaları açma cebi ${pry}×${pry} mm, derinlik 6`] : []),
      ...(guide ? [`Altta itici kılavuzu delikleri Ø${guide.d} H7, derinlik ${guide.in}`] : []),
    ],
    upper: (m, body) => {
      edges(m, body, T1, bar?.up);
      locks(m, body, T1, 0, T1 - head(T1));
    },
    lower: (m, body) => {
      edges(m, body, T2, bar && T2 - bar.low);
      locks(m, body, T2, T2 - lock?.D, 0);
      if (guide) sinkRound(m, body, "guides", "İtici kılavuzu delikleri", round(guide.at, guide.d), 0, guide.in);
      if (pry)
        pocket(
          m,
          body,
          "pry",
          "Açma cepleri",
          [
            [-X, -Y, -X + pry, -Y + pry],
            [X - pry, -Y, X, -Y + pry],
            [X - pry, Y - pry, X, Y],
            [-X, Y - pry, -X + pry, Y],
          ],
          T2 - 6,
          6,
        );
    },
    clamp: (m, body) =>
      guide &&
      sinkRound(m, body, "guides", "İtici kılavuzu delikleri", round(guide.at, guide.d), o.Tc - guide.in, guide.in),
    notesClamp: guide ? [`Üstte itici kılavuzu delikleri Ø${guide.d} H7, derinlik ${guide.in}`] : [],
    bushes: guide ? round(guide.at, guide.D).map((c) => ({ ...c, fit: "H7" })) : [],
    add(q) {
      const on = (C, f) => C.map(([x, y]) => f([neat(x), neat(y)]));
      if (lock) {
        const { D, cone } = lock;
        const r = 0.4 * D; // of the cone at the parting plane
        const fit = r + 0.01;
        const t = tap(M) / 2;
        const std = "Konik kilit";
        q.add(
          turn(
            "lockpin",
            `Konik kilit Ø${D}, erkek`,
            [
              [0, t],
              [0, D / 2],
              [D, D / 2],
              [D, r],
              [D + cone, r - cone * tan],
              [D + cone, 0],
              [D - 3, 0],
              [D - 3, t],
            ],
            { text: "1.2379, 58 HRC", std },
          ),
          ...on(lock.at, ([x, y]) => upwards([x, y, z.zp - D])),
        );
        q.add(
          turn(
            "lockbush",
            `Konik kilit Ø${D}, dişi`,
            [
              [0, fit],
              [0, D / 2],
              [D, D / 2],
              [D, t],
              [cone + 1, t],
              [cone + 1, fit - (cone + 1) * tan],
            ],
            { text: "1.2379, 58 HRC", std },
          ),
          ...on(lock.at, ([x, y]) => upwards([x, y, z.zp])),
        );
        const s = capScrew("screwk", M, lock.screw, HEADS[M]);
        q.add(
          q.parts.find((c) => c.name === s.name) || s,
          ...on(lock.at, ([x, y]) => upwards([x, y, z.core + head(T2)])),
          ...on(lock.at, ([x, y]) => downwards([x, y, z.top - head(T1)])),
        );
      }
      if (guide) {
        const long = o.H + 2 * guide.in;
        q.add(
          cylPart("ejguide", `İtici kılavuzu Ø${guide.d}×${f3(long)}`, guide.d, long, {
            mat: STEEL,
            text: "1.7131, 60 HRC",
            std: "ISO 8017",
          }),
          ...on(guide.at, ([x, y]) => upwards([x, y, z.riser - guide.in])),
        );
        q.add(
          cylPart("ejbush", `İtici kılavuz burcu Ø${guide.d}/${guide.D}×${f3(guide.L)}`, guide.D, guide.L, {
            di: guide.d,
            mat: "Bronz",
            text: "Bronz",
            std: "ISO 8018",
          }),
          ...on(guide.at, ([x, y]) => upwards([x, y, z.base])),
        );
        if (guide.stop)
          q.add(
            cylPart("ejstop", `Durdurma bileziği ${f3(guide.stop)} mm`, guide.d + 8, guide.stop, {
              di: guide.d + 0.5,
              mat: STEEL,
              text: "C45, 50 HRC",
              std: "Dayama",
            }),
            ...on(guide.at, ([x, y]) => upwards([x, y, neat(z.core - guide.stop)])),
          );
      }
      if (bar) {
        const long = bar.up + bar.low + Ts + bar.w;
        const P = box4(-bar.w / 2, 0, bar.w / 2, long);
        const C = [bar.w / 2, long - bar.w / 2];
        q.add(
          {
            key: "lockbar",
            name: `Taşıma kilidi ${bar.w}×${BAR.t}×${f3(long)}`,
            mat: STEEL,
            text: "S355",
            std: "Kırmızıya boyanır",
            build: (m) => {
              const body = m.add("body", "extrude", "Taşıma kilidi", {
                sketch: m.sketch(
                  "sk",
                  "Lama taslağı",
                  { std: "XY", d: 0 },
                  P.map((p, i) => line(`l${i}`, p, P[(i + 1) % 4])),
                ),
                op: "new",
                h: BAR.t,
              });
              sinkRound(
                m,
                body,
                "holes",
                "Cıvata delikleri",
                C.map((y) => ({ x: 0, y, d: bar.m + 1 })),
                0,
                BAR.t,
              );
            },
          },
          ...bar.at.map(({ o: [x, y], n: [u, w] }) =>
            place([x, y, neat(z.zp - Ts - bar.low - bar.w / 2)], [-w, u, 0], [0, 0, 1], [u, w, 0]),
          ),
        );
        const s = capScrew("boltb", bar.m, { 8: 20, 10: 25, 12: 25 }[bar.m], HEADS[bar.m]);
        q.add(
          q.parts.find((c) => c.name === s.name) || s,
          ...bar.at.flatMap(({ o: [x, y], n: [u, w] }) =>
            [z.zp - Ts - bar.low, z.zp + bar.up].map((h) =>
              place([x + u * BAR.t, y + w * BAR.t, neat(h)], [-u, -w, 0], [w, -u, 0], [0, 0, 1]),
            ),
          ),
        );
      }
      if (foot) {
        const c = HEADS[FOOT.m][0] / 2 + 1;
        const h = (FOOT.m + 1) / 2;
        q.add(
          turn(
            "foot",
            `Ayak Ø${f3(foot.d)}×${FOOT.h}`,
            [
              [0, h],
              [0, foot.d / 2],
              [FOOT.h, foot.d / 2],
              [FOOT.h, c],
              [FOOT.grip, c],
              [FOOT.grip, h],
            ],
            { text: "C45", std: "Ayak takozu" },
          ),
          ...foot.at.flatMap((x) =>
            [z.core + T2 / 2, z.zp + T1 / 2].map((h2) => place([x, -Y, neat(h2)], [0, -1, 0], [1, 0, 0], [0, 0, 1])),
          ),
        );
        const s = capScrew("boltf", FOOT.m, FOOT.grip + FOOT.in, HEADS[FOOT.m]);
        q.add(
          q.parts.find((e) => e.name === s.name) || s,
          ...foot.at.flatMap((x) =>
            [z.core + T2 / 2, z.zp + T1 / 2].map((h2) =>
              place([x, -Y - FOOT.grip, neat(h2)], [0, 1, 0], [-1, 0, 0], [0, 0, 1]),
            ),
          ),
        );
      }
    },
    says: [
      ...(bar
        ? [
            `Taşıma kilitleri iki yarımı bir arada tutar; kalıp makineye bağlanınca sökülür, sökülürken geri takılır. Sökülmeden makine açılmaz`,
          ]
        : []),
      ...(eye ? [`Kalıp yaklaşık ${Math.round(k.mass)} kg; M${eye.m} halka cıvatalarla (DIN 580) kaldırılır`] : []),
      ...(foot ? ["Kalıp yerde ayaklarının üstünde durur; hortum rakorları ezilmez"] : []),
    ],
    whole: ["lockpin", "lockbush", "ejguide", "ejbush", "ejstop", "lockbar", "foot", "screwk", "boltb", "boltf"],
  };
}
