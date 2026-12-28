// What a three-plate mould has over its cavity plate, from the answer of mould3.js: runner plate, clamping plate, the columns that carry the
// two moving plates, the bolts that limit their ways, runner pins, and the locks that keep the parting plane shut until the runner is free.
import { place } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { box4, cylPart, platePart } from "./machparts";
import { downwards, headed, sinkRound, turned, upwards } from "./diemodel";
import { DROP, PLATE3 } from "./mould3";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const HEAD = 6; // head of a column
const PLUG = { d: 12, h: 10, hd: 9, hk: 5, into: 2 }; // plug over a runner pin, the head of the pin, how far the pin stands in the runner
const LOCK = { d: 16, h: 20, deep: 30, screw: 35, edge: 22 };
const mid = { x: 0, y: 0 };

export function threeModel(o, z) {
  const { T1, T2, H, W, L, over, dp, db, ring, Dr, hu, Tt, three: g } = o;
  const {
    T: Tr,
    shoulder,
    head,
    headH,
    bolt,
    thread,
    ledge,
    seat,
    foot,
    body: bushD,
    flange,
    nozzle,
    sprue,
    pin,
  } = PLATE3;
  const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
  const posts = o.posts.map(at);
  const cols = g.cols.map(at);
  const stops = g.stops.map(at);
  const drops = g.drops.map(at);
  const locks = [-1, 1].map((j) => ({ x: 0, y: neat(j * (L / 2 - LOCK.edge)) }));
  const up = Math.min(T1 - 5, 5 * Math.floor((2.2 * dp) / 5)); // length of the bushes in the cavity plate
  const hs = T1 - seat; // the heads of the lower bolts come to rest here
  const zc = z.top + Tr; // underside of the clamping plate
  const zEnd = zc + Tt;
  const radius = (h) => g.R + (h - g.top) * DROP;
  const holes = (m, body, key, name, C, d, from, h) =>
    h > 0 &&
    sinkRound(
      m,
      body,
      key,
      name,
      C.map((c) => ({ x: c.x, y: c.y, d })),
      neat(from),
      neat(h),
    );
  const cone = (m, body, key, name, [x, y], h0, r0, h1, r1) => {
    const c = [
      [x, h0],
      [x + r0, h0],
      [x + r1, h1],
      [x, h1],
    ].map((p) => p.map(neat));
    m.add(key, "revolve", name, {
      sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XZ", d: neat(-y) }, [
        ...c.map((p, i) => line(`l${i}`, p, c[(i + 1) % 4])),
        { ...axis(0, 0, 1), p1: [neat(x), neat(h0 - 5)], p2: [neat(x), neat(h1 + 5)] },
      ]),
      angle: 360,
      op: "cut",
      target: body,
    });
  };
  const channel = (m, body, key, [x0, y0], [x1, y1]) => {
    const w = Math.hypot(x1 - x0, y1 - y0);
    const [u, v] = [(x1 - x0) / w, (y1 - y0) / w];
    const p = (a, b) => [x0 + u * a - v * b, y0 + v * a + u * b].map(neat);
    const e = Dr / 2;
    m.add(key, "extrude", "Dağıtıcı kanal", {
      sketch: m.sketch(
        `${key}sk`,
        "Dağıtıcı taslağı",
        { std: "XY", d: T1 },
        outline([p(-e, -e), p(w + e, -e), p(w + e, e), p(-e, e)].map((q, i) => ({ id: i, p: q }))),
      ),
      op: "cut",
      h: g.hr,
      taper: 10,
      target: body,
    });
  };

  // The way through the insert of the cavity; [sx, sy]: where the part stands there
  const cavity = (m, body, [sx, sy]) => {
    const c = at([g.spot[0] + sx, g.spot[1] + sy]);
    holes(m, body, "point", "Nokta yolluk ağzı", [c], g.gate, g.spot[2] - 0.3, PLATE3.land + 0.3);
    cone(m, body, "drop", "Yolluk konisi", [c.x, c.y], g.from, g.r0, hu, radius(hu));
  };
  const upper = (m, body) => {
    holes(m, body, "bushes", "Burç yuvaları", posts, db, 0, up);
    holes(m, body, "bushes2", "Sütun boşlukları", posts, dp + 2, up, T1 - up);
    holes(m, body, "cols", "Burç yuvaları", cols, db, T1 - up, up);
    holes(m, body, "cols2", "Sütun boşlukları", cols, dp + 2, 0, T1 - up);
    holes(m, body, "stops", "Mesafe cıvatası yuvaları", stops, head + 1, 0, hs);
    holes(m, body, "stops2", "Mesafe cıvatası delikleri", stops, shoulder + 0.5, hs, seat);
    holes(m, body, "locks", "Kilit burcu yuvaları", locks, LOCK.d, 0, LOCK.deep);
    drops.forEach((c, i) => cone(m, body, `drop${i}`, "Yolluk konisi", [c.x, c.y], hu, radius(hu), g.top, g.R));
    holes(m, body, "pads", "Pim yuvarlakları", drops, pin + 3, g.top, g.hr);
    g.arms.forEach((a, i) => channel(m, body, `runner${i}`, a.from, a.to));
    if (g.rows.length > 1) channel(m, body, "mainrun", [0, g.rows[0]], [0, g.rows[1]]);
  };
  const lower = (m, body) => {
    const deep = g.under + 2;
    holes(m, body, "heads", "Sütun başı yuvaları", posts, dp + 5, 0, HEAD);
    holes(m, body, "cols", "Sütun boşlukları", cols, dp + 2, Math.max(0, T2 - deep), Math.min(T2, deep));
    holes(m, body, "stops", "Cıvata başı boşlukları", stops, head + 1, T2 + g.low - 2, 2 - g.low);
    holes(m, body, "locks", "Kilit cıvatası dişleri", locks, bolt * 0.85, T2 - 18, 18);
  };
  // The columns may reach through the lower plate into the risers
  const riser = (m, body) => {
    const deep = g.under + 2 - T2;
    holes(
      m,
      body,
      "cols",
      "Sütun boşlukları",
      [-1, 1].map((j) => ({ x: 0, y: j * Math.abs(cols[0].y) })),
      dp + 2,
      H - deep,
      deep,
    );
  };
  const deepLow = g.under + 2;
  const notesUp = [
    `Üst yüzde dağıtıcı ${f3(Dr)} × ${f3(g.hr)} mm, yanları 10° eğimli, parlatılacak; pimlerin altında Ø${pin + 3}; koni her yanda 1,5°, üstte Ø${f3(2 * g.R)}`,
    `Köşe burçları Ø${db} H7, alttan derinlik ${up}; kenardaki burçlar Ø${db} H7, üstten derinlik ${up}; kalanı Ø${dp + 2}`,
    `Mesafe cıvataları: 4×Ø${f3(shoulder + 0.5)}, alttan havşa Ø${head + 1} derinlik ${f3(hs)}`,
    `Kilit burçları: altta 2×Ø${LOCK.d} H8, derinlik ${LOCK.deep}, ağzı 1×45° yuvarlatılacak`,
  ];
  const notesLow = [
    `Üstte 4×Ø${dp + 2} sütun boşluğu, derinlik ${deepLow < T2 ? f3(deepLow) : "boydan boya"}; 4×Ø${head + 1} cıvata başı boşluğu, derinlik ${f3(2 - g.low)}`,
    `Kilit burçları için üstte 2×M${bolt}, derinlik 16; x = 0, kenardan ${LOCK.edge} mm`,
  ];

  const notesIn = ([sx, sy]) =>
    `Nokta yolluk: göz ekseninden x = ${f3(g.spot[0] + sx)}, y = ${f3(g.spot[1] + sy)}; ağız Ø${f3(g.gate)}, boy ${PLATE3.land} mm, koni her yanda 1,5°, arkada Ø${f3(2 * radius(hu))}`;

  const add = (q, { screw }) => {
    const topR = bushD / 2;
    q.add(
      platePart({
        key: "rplate",
        name: "Yolluk sıyırma plakası",
        mat: STEEL,
        text: "1.1730",
        t: Tr,
        tolT: "±0,02",
        P: box4(-W / 2, -L / 2, W / 2, L / 2),
        loc: "±0,01",
        pos: "0,02",
        holes: [
          ...cols.map((c) => ({ ...c, d: db, fit: "H7" })),
          ...stops.map((c) => ({ ...c, d: bolt * 0.85, text: `M${bolt}, iki yüzden derinlik ${thread}` })),
          ...drops.map((c) => ({ ...c, d: pin, fit: "H7" })),
          { ...mid, d: foot, text: `Ø${foot}, üstte Ø${bushD}; yolluk burcuna alıştırılacak koni` },
        ],
        notes: [`Ön bağlama plakasından ${g.S2} mm, dişi plakadan ${g.S1} mm açılır`],
        extra: (m, body) => cone(m, body, "seat", "Burç konisi", [0, 0], 0, foot / 2, Tr, topR),
      }),
      place([0, 0, z.top]),
    );
    const pinZ = Tt - 5 - PLUG.h - PLUG.hk; // underside of the heads of the runner pins in the clamping plate
    const taps = [-1, 1].map((i) => ({ x: 0, y: i * (ring / 2 - 10) }));
    q.add(
      platePart({
        key: "clampt",
        name: "Ön bağlama plakası",
        mat: STEEL,
        text: "1.1730",
        t: Tt,
        tolT: "±0,02",
        P: box4(-W / 2 - over, -L / 2, W / 2 + over, L / 2),
        holes: [
          ...cols.map((c) => ({ ...c, d: dp, fit: "H7", text: `Ø${dp}, üstten havşa Ø${dp + 5} derinlik ${HEAD}` })),
          ...stops.map((c) => ({
            ...c,
            d: shoulder + 0.5,
            text: `Ø${f3(shoulder + 0.5)}, üstten havşa Ø${head + 1} derinlik ${f3(Tt - ledge)}`,
          })),
          ...drops.map((c) => ({
            ...c,
            d: pin + 0.5,
            text: `Ø${f3(pin + 0.5)}, üstten M${PLUG.d} derinlik ${5 + PLUG.h + PLUG.hk}`,
          })),
          { ...mid, d: bushD, fit: "H7", text: `Ø${bushD}, üstten havşa Ø${flange} derinlik 13, Ø${ring} derinlik 5` },
        ],
        notes: [`Merkezleme bileziği yuvası Ø${ring} H7; dibinde 2×M6, derinlik 10, eksenden ${ring / 2 - 10} mm`],
        extra: (m, body) => {
          holes(m, body, "heads", "Sütun başı yuvaları", cols, dp + 5, Tt - HEAD, HEAD);
          holes(m, body, "caps", "Mesafe cıvatası yuvaları", stops, head + 1, ledge, Tt - ledge);
          holes(m, body, "pins", "Çekici pim yuvaları", drops, PLUG.d, pinZ, Tt - pinZ);
          holes(m, body, "seat", "Bilezik yuvası", [mid], ring, Tt - 5, 5);
          holes(m, body, "head", "Burç başı yuvası", [mid], flange, Tt - 13, 8);
          holes(m, body, "ringtaps", "Bilezik dişleri", taps, 5, Tt - 17, 12);
        },
      }),
      place([0, 0, zc]),
    );
    // ---------- sprue bush: a long nozzle enters it, so that the sprue stays short ----------
    const Lb = Tt + Tr - 5;
    const wideAt = o.d0 / 2 + sprue * Math.tan((1.25 * Math.PI) / 180);
    q.add(
      {
        key: "sprue",
        name: `Yolluk burcu Ø${bushD}×${f3(Lb)}`,
        mat: STEEL,
        text: "1.2826, 54 HRC",
        std: "Uzun memeli, resme göre",
        build: (m) =>
          m.add("body", "revolve", "Yolluk burcu", {
            sketch: m.sketch("sk", "Burç kesiti", { std: "XY", d: 0 }, [
              ...outline(
                [
                  [0, nozzle / 2],
                  [0, flange / 2],
                  [8, flange / 2],
                  [8, topR],
                  [Lb - Tr, topR],
                  [Lb, foot / 2],
                  [Lb, wideAt],
                  [Lb - sprue, o.d0 / 2],
                  [Lb - sprue, nozzle / 2],
                ].map((p, i) => ({ id: i, p: p.map(neat) })),
              ),
              axis(0, -5, Lb + 5),
            ]),
            angle: 360,
            op: "new",
          }),
      },
      place([0, 0, zEnd - 5], [0, 0, -1], [0, 1, 0], [1, 0, 0]),
    );
    // ---------- columns and their bushes ----------
    const Lp = neat(Tt - HEAD + Tr + T1 + g.under);
    q.add(
      headed("column", `Taşıyıcı sütun Ø${dp}×${f3(Lp + HEAD)}`, dp, [dp + 4.5, HEAD], Lp, {
        std: "ISO 8017",
        text: "1.7131, 60 HRC",
      }),
      ...cols.map((c) => downwards([c.x, c.y, neat(zEnd - HEAD)])),
    );
    const Lg = neat(T2 - HEAD + T1 - 5);
    q.add(
      headed("post", `Kılavuz sütun Ø${dp}×${f3(Lg + HEAD)}`, dp, [dp + 4.5, HEAD], Lg, {
        std: "ISO 8017",
        text: "1.7131, 60 HRC",
      }),
      ...posts.map((c) => upwards([c.x, c.y, z.core + HEAD])),
    );
    const bush = (key, h, places) =>
      q.add(
        cylPart(key, `Kılavuz burç Ø${dp}/${db}×${f3(h)}`, db, h, {
          di: dp,
          mat: STEEL,
          text: "1.7131, 60 HRC",
          std: "ISO 8018",
        }),
        ...places.map(upwards),
      );
    bush("bush", up, [...posts.map((c) => [c.x, c.y, z.zp]), ...cols.map((c) => [c.x, c.y, neat(z.top - up)])]);
    bush(
      "bushr",
      Tr,
      cols.map((c) => [c.x, c.y, z.top]),
    );
    // ---------- bolts that limit the ways ----------
    const limit = (key, long, places) =>
      q.add(
        turned({
          key,
          name: `Mesafe cıvatası Ø${shoulder}×${f3(long)}`,
          text: "Çelik 12.9",
          S: [
            { L: headH, d: head },
            { L: neat(long), d: shoulder, dia: `Ø${shoulder}`, fit: "h8" },
            { L: thread - 0.5, d: bolt },
          ],
          notes: [`Ucunda M${bolt}; başı altıgen oyuklu, ISO 7379 biçiminde, sıkıldıktan sonra yapıştırılacak`],
        }),
        ...places,
      );
    limit(
      "stopu",
      ledge + g.S2,
      stops.map((c) => downwards([c.x, c.y, neat(zc + ledge + g.S2 + headH)])),
    );
    limit(
      "stopl",
      seat + g.S1,
      stops.map((c) => upwards([c.x, c.y, neat(z.zp + g.low)])),
    );
    // ---------- runner pins ----------
    const Ls = neat(pinZ + Tr + PLUG.into);
    q.add(
      turned({
        key: "sucker",
        name: `Yolluk çekici pim Ø${pin}×${f3(Ls + PLUG.hk)}`,
        text: "Nitrürlenmiş çelik",
        tip: 1,
        notes: ["Ucuna ters konik çentik taşlanacak; yolluğu dişi plakadan çeker, sıyırma plakası onu pimden sıyırır"],
        S: [
          { L: PLUG.hk, d: PLUG.hd },
          { L: Ls, d: pin, dia: `Ø${pin}`, fit: "g6" },
        ],
      }),
      ...drops.map((c) => downwards([c.x, c.y, neat(zc + pinZ + PLUG.hk)])),
    );
    q.add(
      cylPart("pinplug", `Vidalı tapa M${PLUG.d}×${PLUG.h}`, PLUG.d, PLUG.h, {
        mat: STEEL,
        text: "Çelik 45H",
        std: "ISO 4026",
      }),
      ...drops.map((c) => upwards([c.x, c.y, neat(zEnd - 5 - PLUG.h)])),
    );
    // ---------- locks ----------
    q.add(
      cylPart("lock", `Kilit burcu Ø${LOCK.d}×${LOCK.h}`, LOCK.d, LOCK.h, {
        di: bolt,
        mat: "Naylon (PA)",
        text: "PA 6",
        std: "Satın alma; cıvatası sıkıldıkça genişler",
      }),
      ...locks.map((c) => upwards([c.x, c.y, z.zp])),
    );
    screw(
      "boltk",
      bolt,
      LOCK.screw,
      locks.map((c) => downwards([c.x, c.y, z.zp + LOCK.h])),
    );
  };
  return {
    upper,
    lower,
    riser,
    cavity,
    add,
    notesUp,
    notesLow,
    notesIn,
    end: zEnd,
    whole: ["column", "stopu", "stopl", "sucker", "pinplug", "lock", "boltk"],
  };
}
