// The parts of a gravity casting die, of a low pressure casting die (o.low, from lowpress.js) or of a tilting one (o.tilt, from tilt.js), and where they stand, from the answer of gravity.js. Shown shut with the casting in it. As in the other dies z is
// the way it opens and z = 0 the underside of the back plate; at work the die stands upright, Y is up and the metal is poured in at the +Y end.
import { asmSpec, place, set } from "./machasm";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart, under } from "./machparts";
import { capScrew, downwards, headed, sinkRound, upwards } from "./diemodel";
import { HEADS } from "./mould";
import { PIPE, along, drawn, longest, nipple } from "./mouldmodel";
import { AIRWAY, BUSH } from "./lowpress";
import { BASIN, turnOf } from "./tilt";
import { basinCuts, basinNote, basinParts } from "./tiltmodel";
import { placeAt, sideCuts, sideNote, sideParts } from "./sidecoremodel";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4) + 0;

export function gravity(o) {
  const { low: air, tilt } = o; // low pressure, or a die that is tilted
  const q = set(air ? "Alçak basınçlı döküm kalıbı" : tilt ? "Devirmeli döküm kalıbı" : "Kokil döküm kalıbı");
  const { part: p, a, b, hu, hl, shift, dp, db, M, rp, E, leg, Hr, e1, e2, rest, Tb, Tf, over } = o;
  const [sx, sy] = shift;
  const [capD, capH] = HEADS[M];
  const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
  const z = { low: Tb + Hr, zp: Tb + Hr + hl };
  z.front = z.zp + hu;
  z.end = z.front + Tf;
  z.base = Tb + rest; // underside of the ejector plate
  z.keep = z.base + e2;
  const size = [sx - a / 2, sx + a / 2, sy - b / 2, sy + b / 2, -hl, hu].map(neat);
  const feature = {
    pose: { turn: o.turn },
    shrink: o.sh,
    size,
    level: 0,
    cast: { n: 1, pitch: 0, metal: o.metalwork },
    ...(o.side ? { slides: [o.side.cut] } : {}),
  };
  const inPart = (C, d) => C.map((c) => ({ x: neat(c[0] + sx), y: neat(c[1] + sy), d }));
  const deep = 24; // threads in the halves
  const spot = place([neat(-sx), neat(-sy), z.zp]);
  const pinHead = (d) => d + 6;

  const half = (up) => {
    const s = up ? -1 : 1;
    const c0 = [size[0], up ? -size[3] : size[2]];
    const c1 = [size[1], up ? -size[2] : size[3]];
    const [back, low, high] = up ? [hu, 0, hu] : [-hl, -hl, 0];
    const mark = (c) => [neat(c[0] + sx), neat(s * (c[1] + sy))];
    return {
      key: up ? "fixed" : "moving",
      name: up ? "Sabit kalıp yarımı" : "Hareketli kalıp yarımı",
      mat: o.steel.startsWith("EN-GJL") ? "Dökme demir" : STEEL,
      text: o.steel,
      build: (m) => {
        const src = drawn(m, p);
        const body = m.add("body", "mold", up ? "Sabit boşluk" : "Hareketli boşluk", {
          target: src,
          ...feature,
          keep: up ? "up" : "low",
          hide: 1,
        });
        sinkRound(
          m,
          body,
          "guides",
          up ? "Sütun yuvaları" : "Burç yuvaları",
          inPart(o.posts, up ? dp : db),
          low,
          high - low,
        );
        sinkRound(m, body, "taps", "Bağlama dişleri", inPart(o.bolts, 0.85 * M), up ? neat(back - deep) : back, deep);
        if (air) {
          const C = (up ? air.airUp : air.airLow).map((x) => ({ x: neat(x + sx), z: up ? air.zUp : air.zLow }));
          const [, tap] = PIPE[AIRWAY.d];
          const dia = (d) => C.map((c) => ({ ...c, d }));
          along(m, body, "air", "Hava kanalları", dia(AIRWAY.d), size[2], size[3]);
          along(m, body, "port1", "Rakor dişleri", dia(tap), size[3] - 12, size[3]);
          along(m, body, "port2", "Rakor dişleri", dia(tap), size[2], size[2] + 12);
        }
        if (tilt) basinCuts(m, body, o, up);
        if (up && o.side) sideCuts(m, body, o.side, size[1]);
        if (up) return;
        sinkRound(m, body, "returns", "Geri itme pimi delikleri", inPart(o.back, rp), -hl, hl);
        o.pins.forEach((c, i) =>
          sinkRound(m, body, `eject${i}`, "İtici deliği", inPart([c], o.pinD[i]), -hl, neat(c[2] + hl + 0.2)),
        );
      },
      spec: {
        views: [
          up
            ? { id: "front", n: [0, 0, -1], x: [1, 0, 0], hidden: false }
            : { ...TOP, id: "front", at: undefined, hidden: false },
          {
            id: "side",
            n: [-s, 0, 0],
            x: [0, 0, 1],
            at: "right",
            cut: [neat(o.pins[0][0] + sx), 0, 0],
            hidden: false,
          },
        ],
        datums: [{ v: "side", p: [back, s * sy + b * 0.3], dir: [up ? 1 : -1, 0], letter: "A" }],
        tols: [
          { v: "side", p: [0, s * sy - b * 0.44], dir: [up ? -1 : 1, 0], rows: [{ c: "∥", v: "0,03", d: ["A"] }] },
        ],
        rough: [{ v: "side", p: [0, s * sy + b * 0.44], dir: [up ? -1 : 1, 0], a: "Ra 1,6" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: c0, b: [c1[0], c0[1]], side: -1 },
          { v: "front", k: "v", a: [c1[0], c0[1]], b: c1, side: 1 },
          { v: "side", k: "h", a: [low, s * sy - b / 2], b: [high, s * sy - b / 2], side: -1, tol: "±0,05" },
          { v: "front", k: "dia", c: mark(o.posts[0]), r: (up ? dp : db) / 2, ang: 50, pre: "4×", tol: "H7" },
          ...(up
            ? []
            : [
                { v: "front", k: "dia", c: mark(o.back[0]), r: rp / 2, ang: 130, pre: "4×", tol: "H7" },
                { v: "front", k: "dia", c: mark(o.pins[0]), r: o.pinD[0] / 2, ang: 230, pre: "", tol: "F8" },
              ]),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir`,
          ...(air
            ? [
                ...(up ? [`Yolluk Ø${f3(air.dg)} / Ø${f3(air.dm)}, 5° koni; en kalın kaplama burada, 0,5 mm`] : []),
                `Hava kanalları Ø${AIRWAY.d}, uçlarda ${PIPE[AIRWAY.d][0]} derinlik 12; ortadan x = ${(up ? air.airUp : air.airLow).map(f3).join(" ; ")} mm, ayırma yüzeyinden ${f3(Math.abs(up ? air.zUp : air.zLow))} mm`,
              ]
            : [
                tilt
                  ? "Besleyici ağız iki yarımda birlikte 3B modelden işlenir; parçanın yüzeyleri Ra 1,6, eğim en az 2°"
                  : `Yolluk, yolluk ağzı ve besleyiciler iki yarımda birlikte 3B modelden işlenir; parçanın yüzeyleri Ra 1,6, eğim en az 2°`,
              ]),
          `Biçim yüzeyleri ${f3(o.coat)} mm yalıtkan kaplanır${air ? "" : tilt ? ", ağız daha kalın" : ", besleyiciler daha kalın"}; döküme ${f3(o.Td)} °C'de başlanır`,
          `Ayırma yüzeyinde boşluktan dışarı, ${air ? "" : "üstte ve "}son dolan köşelerde 10 mm geniş, 0,2 mm derin hava kanalları`,
          ...(tilt ? [basinNote(o, up)] : []),
          ...(up && o.side ? [sideNote(o.side)] : []),
          `Arkada ${o.bolts.length}×M${M}, derinlik ${deep - 2}; kenardan ${f3(leg / 2)} mm`,
          `Kılavuz delikleri kenarlardan 25 mm; biri 3 mm kaçık, yarımlar ters takılamaz`,
        ],
      },
    };
  };
  q.add(half(false), spot);
  q.add(half(true), spot);
  q.add(
    {
      key: "part",
      name: `${p.name || "Döküm"}, ${air ? "yolluğuyla" : tilt ? "besleyicisiyle" : "yolluğu ve besleyicisiyle"}`,
      mat: o.q.mat,
      text: o.q.n,
      std: "Ürün",
      build: (m) => {
        const src = drawn(m, p);
        m.add("body", "mold", "Döküm", { target: src, ...feature, keep: "part", hide: 1 });
      },
    },
    spot,
  );

  // ---------- plates ----------
  const wide = box4(-a / 2 - over, -b / 2, a / 2 + over, b / 2);
  const bolts = o.bolts.map(at);
  const sunk = bolts.map((c) => ({ ...c, d: M + 1, text: `Ø${M + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}` }));
  const caps = (z0) => (m, body) =>
    sinkRound(
      m,
      body,
      "caps",
      "Cıvata havşaları",
      bolts.map((c) => ({ ...c, d: capD + 2 })),
      z0,
      capH + 1,
    );
  const bushD = air ? 2 * Math.ceil(air.dm / 2 + BUSH.wall) : 0;
  const slots = "Uzun kenarlardaki 25 mm'lik çıkıntılardan makinenin tablasına pabuçla bağlanır";
  const mid = { x: 0, y: 0, d: 32, text: "Ø32, makinenin itici mili" };
  q.add(
    platePart({
      key: "back",
      name: "Arka bağlama plakası",
      text: "S355",
      P: wide,
      t: Tb,
      holes: [...sunk, mid],
      notes: [slots],
      extra: caps(0),
    }),
    place([0, 0, 0]),
  );
  q.add(
    platePart({
      key: "front",
      name: "Ön bağlama plakası",
      text: "S355",
      P: wide,
      t: Tf,
      holes: [...sunk, ...(air ? [{ x: 0, y: 0, d: bushD, fit: "H7", text: `Ø${f3(bushD)}` }] : [])],
      notes: [slots],
      extra: caps(Tf - capH - 1),
    }),
    place([0, 0, z.front]),
  );
  q.add(
    platePart({
      key: "leg",
      name: "Ayak",
      text: "S355",
      P: box4(-leg / 2, -b / 2, leg / 2, b / 2),
      t: Hr,
      tolT: "±0,03",
      holes: [...new Set(bolts.map((c) => c.y))].map((y) => ({ x: 0, y, d: M + 1 })),
      notes: ["İki ayak birlikte taşlanacak"],
    }),
    ...[-1, 1].map((i) => place([(i * (a - leg)) / 2, 0, Tb])),
  );
  const back = o.back.map(at);
  const tie = o.tie.map(at);
  const pins = o.pins.map((c, i) => ({ ...at(c), d: o.pinD[i] }));
  const plate = box4(-E / 2, -b / 2 + 5, E / 2, b / 2 - 5);
  q.add(
    platePart({
      key: "eject",
      name: "İtici plaka",
      text: "C45",
      P: plate,
      t: e2,
      holes: tie.map((c) => ({ ...c, d: 6.8, text: "M8" })),
      notes: ["Ortasına makinenin itici mili basar"],
    }),
    place([0, 0, z.base]),
  );
  q.add(
    platePart({
      key: "hold",
      name: "İtici tutucu plaka",
      text: "C45",
      P: plate,
      t: e1,
      holes: [
        ...pins.map((c) => ({ ...c, d: c.d + 1 })),
        ...back.map((c) => ({ ...c, d: rp + 1 })),
        ...tie.map((c) => ({ ...c, d: 9, text: "Ø9, üstten havşa Ø15 derinlik 9" })),
      ],
      notes: ["Pim başı yuvaları alttan, baş çapından 1 mm geniş, 5,1 mm derin"],
      extra: (m, body) => {
        sinkRound(
          m,
          body,
          "heads",
          "Pim başı yuvaları",
          [...pins, ...back.map((c) => ({ ...c, d: rp }))].map((c) => ({ ...c, d: pinHead(c.d) + 1 })),
          0,
          5.1,
        );
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          tie.map((c) => ({ ...c, d: 15 })),
          e1 - 9,
          9,
        );
      },
    }),
    place([0, 0, z.keep]),
  );

  // ---------- pins, pillars and screws ----------
  const from = neat(z.keep + 5);
  const kinds = new Map();
  o.pins.forEach((c, i) => {
    const len = neat(z.zp + c[2] - from);
    const key = `${o.pinD[i]}_${len}`;
    kinds.set(key, [...(kinds.get(key) || []), { c, d: o.pinD[i], len }]);
  });
  let j = 0;
  for (const L of kinds.values())
    q.add(
      headed(`pin${j++}`, `İtici pim Ø${L[0].d}×${f3(L[0].len)}`, L[0].d, [pinHead(L[0].d), 5], L[0].len, {
        text: "1.2344, nitrürlü",
        std: "ISO 6751",
      }),
      ...L.map(({ c }) => upwards([neat(c[0]), neat(c[1]), from])),
    );
  q.add(
    headed("return", `Geri itme pimi Ø${rp}×${f3(neat(z.zp - from))}`, rp, [pinHead(rp), 5], neat(z.zp - from), {
      text: "1.2344, nitrürlü",
      std: "ISO 6751",
    }),
    ...back.map((c) => upwards([c.x, c.y, from])),
  );
  q.add(
    cylPart("rest", `Dayama pulu Ø14×${rest}`, 14, rest, { mat: STEEL, text: "C45, 50 HRC", std: "Dayama" }),
    ...back.map((c) => upwards([c.x, c.y, Tb])),
  );
  const lp = neat(hu + hl - 10);
  q.add(
    cylPart("post", `Kılavuz sütun Ø${dp}×${f3(lp)}`, dp, lp, {
      mat: STEEL,
      text: "1.2344, nitrürlü",
      std: "ISO 8017",
    }),
    ...o.posts.map((c) => upwards([neat(c[0]), neat(c[1]), neat(z.front - lp)])),
  );
  q.add(
    cylPart("bush", `Kılavuz burç Ø${dp}/${db}×${f3(hl)}`, db, hl, {
      mat: "Dökme demir",
      text: "Grafitli demir",
      di: dp,
      std: "ISO 8018",
    }),
    ...o.posts.map((c) => upwards([neat(c[0]), neat(c[1]), z.low])),
  );
  const screw = (key, d, room, L) => {
    const len = longest(room);
    q.add(q.parts.find((x) => x.name === `Cıvata M${d}×${len}`) || capScrew(key, d, len, HEADS[d]), ...L);
  };
  screw(
    "boltl",
    M,
    Tb - capH - 1 + Hr + deep - 2,
    bolts.map((c) => upwards([c.x, c.y, capH + 1])),
  );
  screw(
    "boltu",
    M,
    Tf - capH - 1 + deep - 2,
    bolts.map((c) => downwards([c.x, c.y, neat(z.end - capH - 1)])),
  );
  screw(
    "bolte",
    8,
    e1 - 9 + e2 - 2,
    tie.map((c) => downwards([c.x, c.y, neat(z.keep + e1 - 9)])),
  );

  const beside = o.side
    ? sideParts(q, o, {
        drawn,
        part: p,
        feature,
        spot,
        face: size[1],
        at: placeAt([a / 2, neat(o.side.y - sy), z.zp]),
      })
    : [];
  if (tilt) basinParts(q, o, z.zp);
  if (air) {
    q.add(
      cylPart("spruebush", `Yolluk burcu Ø${f3(air.dm)}/${f3(bushD)}×${Tf + BUSH.out}`, bushD, Tf + BUSH.out, {
        mat: STEEL,
        text: "1.2344, 44 HRC",
        di: air.dm,
        notes: ["Fırının borusuna oturur; içi 0,5 mm yalıtkan kaplanır, dökümden önce 400 °C'ye ısıtılır"],
      }),
      upwards([0, 0, z.front]),
    );
    q.add(
      cylPart("seal", `Conta Ø${f3(bushD)}/${f3(bushD + 24)}×${BUSH.seal}`, bushD + 24, BUSH.seal, {
        mat: "Kauçuk",
        text: "Seramik elyaf",
        di: bushD,
        std: "Her kalıp bağlamada yenilenir",
      }),
      upwards([0, 0, z.end]),
    );
    q.add(
      nipple(AIRWAY.d),
      ...[
        [air.airUp, air.zUp],
        [air.airLow, air.zLow],
      ].flatMap(([L, h]) =>
        L.flatMap((x) => [
          place([x, neat(b / 2 - 10), neat(z.zp + h)], [0, 1, 0], [-1, 0, 0]),
          place([x, neat(10 - b / 2), neat(z.zp + h)], [0, -1, 0], [1, 0, 0]),
        ]),
      ),
    );
    // at work the moving half is above and the furnace below
    const turn = place([0, 0, z.end], [1, 0, 0], [0, -1, 0], [0, 0, -1]);
    q.places.forEach((c) => (c.m = under(turn, c.m).map((v) => v + 0)));
  }

  const whole = [
    ...(air ? ["nipple"] : []),
    ...(tilt ? ["boltp", "boltb"] : []),
    ...beside,
    "post",
    "bush",
    "return",
    "rest",
    "boltl",
    "boltu",
    "bolte",
    ...Array.from({ length: j }, (_, i) => `pin${i}`),
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [
      { ...SECTION, cut: [0, air ? 0 : neat(o.side ? o.side.y - o.shift[1] : o.pins[0][1]), 0], whole },
      { ...LEFT, hidden: false, ...(tilt ? { cut: [neat(tilt.x + 0.1), 0, 0], whole } : {}) },
      { ...ISO, ...(tilt ? { n: [-1, 1, 1], x: [-1, -1, 0] } : {}) },
    ],
    dims: [
      { v: "front", k: "h", a: [-a / 2 - over, 0], b: [a / 2 + over, 0], side: -1 },
      { v: "front", k: "v", a: [-a / 2 - over, 0], b: [-a / 2 - over, neat(z.end)], side: -1 },
      { v: "left", k: "h", a: [-b / 2, 0], b: [b / 2, 0], side: -1 },
      ...(tilt
        ? [
            {
              v: "left",
              k: "h",
              a: [neat(-b / 2 - tilt.L - BASIN.wall), neat(z.end)],
              b: [b / 2, neat(z.end)],
              side: 1,
            },
          ]
        : []),
    ],
    notes: [
      air
        ? "Kalıp çalıştığı gibi çizildi: altında fırın ve boru, üstünde makinenin kalkan tablası"
        : tilt
          ? `Kalıp metalin döküldüğü gibi yatık çizildi; tezgahta ağzı ${f3(tilt.raise)}° yukarı eğik başlar, sonunda ağız yukarı bakar`
          : "Kalıp yatık çizildi; dökümde ayakta durur, yolluk havşası ve besleyiciler üsttedir",
      ...(tilt
        ? [
            `Devirme: ${tilt.S.map((c) => `${turnOf(c)} ${f3(Math.round(c.t * 10) / 10)} s`).join(" ; ")}; duvar ve ağız katılaşınca açılır`,
            `Pota kalıptan ${f3(tilt.L + BASIN.wall)} mm dışarı taşar; kalıbın üst kenarı tablaların dışında kalacak biçimde bağlanır`,
          ]
        : []),
      ...(air
        ? [
            `Basınç: ${f3(Math.round(air.p1))} kPa'ya ${Math.round(air.t1)} s'de yükselt, ${f3(Math.round(air.p2))} kPa'ya ${Math.max(1, Math.round(air.t2))} s'de doldur, ${f3(Math.round(air.p3))} kPa'da ${Math.ceil(air.tg)} s tut, sonra boşalt`,
          ]
        : []),
      `Alaşım ${o.q.n}, döküm sıcaklığı ${o.q.Tp} °C, kalıp ${f3(o.Td)} °C, çekme payı % ${f3(o.sh)}`,
      `Bir dökümde ${f3(Math.ceil(o.mass * 100) / 100)} kg metal`,
      ...(o.side
        ? [
            `Yan maça, metal katılaşınca ve kalıp açılmadan önce ${f3(o.side.S)} mm çekilir; dökümden önce yerine sürülür`,
          ]
        : []),
      `İtme yolu ${o.travel} mm`,
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Kapama kuvveti", `en az ${f3(Math.ceil(o.F / 100) / 10)} kN`],
      ["Kapalı kalınlık", `${f3(z.end)} mm`],
      ["Çevrim", `${Math.ceil(o.cycle)} s`],
      ...(tilt ? [["Devirme momenti", `en az ${Math.ceil(tilt.torque)} N·m`]] : []),
    ],
  });
  return q;
}
