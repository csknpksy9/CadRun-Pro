// The parts that only pressure die casting dies have, from the answer of cast.js: shot sleeve and plunger tip, or for zinc the sprue bush and the
// spreader with its water; what changes in the inserts and plates
import { place } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { SECTION, box4, cylPart } from "./machparts";
import { sinkRound, upwards } from "./diemodel";
import { PIPE, across, along, nipple } from "./mouldmodel";
import { CAST } from "./cast";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

// A turned part along X from the corners of its half section
const turnedPart = (S, name) => (m) =>
  m.add("body", "revolve", name, {
    sketch: m.sketch("sk", `${name} kesiti`, { std: "XY", d: 0 }, [
      ...outline(S.map((p, i) => ({ id: i, p: p.map(neat) }))),
      axis(0, -5, Math.max(...S.map((p) => p[0])) + 5),
    ]),
    angle: 360,
    op: "new",
  });
const LOOSE = ["Toleransı yazılmayan ölçüler: ISO 2768-mK", "Belirtilmeyen yüzeyler: Ra 3,2"];

// Hot chamber: the nozzle of the machine presses on the bush in the cover half; the metal runs down between its hole and the spreader, a cone in the
// moving half. Water crosses under the spreader; a strip in its bore sends it up to the tip.
function hotChamber(o, z) {
  const { x, y, aside, Ds, flange, hot: h, n, pitch, metal } = o.cast;
  const { flangeH, seat } = CAST;
  const { hl, T2 } = o;
  const [d, drop] = [o.d, 4]; // the channel lies 4 mm under the insert
  const [pipe, tap] = PIPE[d];
  const long = neat(o.T1 + flangeH);
  const foot = neat(T2 - hl); // floor of the pocket for the insert in its plate
  const zc = neat(foot - drop - d / 2);
  const collarH = 5;
  const wide = neat(2 * h.rb);
  const rise = Math.max(0, Math.min(h.hs - 6, ((h.rb - h.db / 2 - 3) / (h.rb - h.rt)) * h.hs));
  const top = Math.floor(hl + rise); // end of the bore, from the back of the spreader
  const all = neat(hl + h.hs);
  const mouth = neat(h.r0 + seat);
  const here = (c, dia) => [{ x: neat(x + c[0]), y: neat(y + c[1]), d: dia }];
  const mid = [0, 0];
  const B = [
    [0, h.Rb],
    [0, Ds / 2],
    [o.T1, Ds / 2],
    [o.T1, flange / 2],
    [long, flange / 2],
    [long, mouth],
    [long - seat, h.r0],
  ];
  const C = [
    [0, h.db / 2],
    [0, h.collar / 2],
    [collarH, h.collar / 2],
    [collarH, h.rb],
    [hl, h.rb],
    [all, h.rt],
    [all, 0],
    [top, 0],
    [top, h.db / 2],
  ];
  const od = h.db + 6;
  const strip = Math.floor(20 * Math.sqrt(h.db ** 2 - 2.25)) / 20;
  const stripL = neat(drop + d + top - h.db / 2 - 2);
  return {
    feature: { cast: { n, pitch, metal } },
    cavity: (m, body, [sx, sy]) => sinkRound(m, body, "sleeve", "Burç yuvası", here([sx, sy], Ds), 0, neat(o.hu)),
    core: (m, body, [sx, sy]) => {
      sinkRound(m, body, "spread", "Koni yuvası", here([sx, sy], wide), -hl, neat(hl + 0.2));
      sinkRound(m, body, "collar", "Koni flanşı yuvası", here([sx, sy], h.collar), -hl, collarH);
    },
    lower: (m, body, dn) => {
      // along Y, or along X when slides stand at both sides and the metal comes along Y
      const [bore, E] = aside ? [across, o.W / 2] : [along, o.L / 2];
      const c = [{ x, y, z: zc, d }];
      const wider = [{ x, y, z: zc, d: PIPE[d][1] }];
      bore(m, body, "cone", "Koninin su kanalı", c, -E, E);
      bore(m, body, "coneport1", "Rakor dişi", wider, E - dn, E);
      bore(m, body, "coneport2", "Rakor dişi", wider, -E, -E + dn);
      sinkRound(m, body, "conebore", "Koniye su", here(mid, h.db), neat(zc - d / 2), neat(foot - zc + d / 2));
      sinkRound(m, body, "coneseal", "O-ring yuvası", here(mid, od), neat(foot - 1.9), 1.9);
    },
    notesLow: [
      `Yolluk konisinin suyu: lokma yuvasının tabanından ${drop + d / 2} mm altta Ø${d}, ${aside ? `y = ${f3(y)}` : `x = ${f3(x)}`} mm, boydan boya, ağızlarında ${pipe} (Ø${f3(tap)}); ortasından yukarı Ø${h.db}, tabanda O-ring yuvası Ø${od}, derinlik 1,9`,
    ],
    hole: { x, y, d: Ds, fit: "H7", text: `Ø${f3(Ds)} H7, yolluk burcu` },
    front: { x, y, d: Ds + 2, text: `Ø${f3(Ds + 2)}, alttan havşa Ø${f3(flange)} H7 derinlik ${flangeH}` },
    seat: (m, body) => sinkRound(m, body, "seat", "Burç flanşı yuvası", here(mid, flange), 0, flangeH),
    notesIn: (upper) =>
      upper
        ? [`Yolluk burcu yuvası Ø${f3(Ds)} H7, boydan boya`]
        : [
            `Yolluk konisi yuvası Ø${f3(wide)} H7, boydan boya; arkadan havşa Ø${h.collar}, derinlik ${collarH}`,
            `Dağıtıcı ve taşma cepleri 3B modelden işlenir, duvarları ${CAST.side}°, köşeler R2; metalin aktığı yönde parlatılacak`,
            `Her taşma cebinden lokma kenarına hava kanalı: 15 mm geniş, ${f3(o.vent)} mm derin`,
          ],
    add(q) {
      q.add(
        {
          key: "sleeve",
          name: `Yolluk burcu Ø${f3(2 * h.r0)}/${f3(Ds)}×${f3(long)}`,
          mat: STEEL,
          text: "1.2343, 48 HRC, nitrürlü",
          build: turnedPart(B, "Yolluk burcu"),
          spec: {
            views: [{ ...SECTION }],
            datums: [{ v: "front", p: [neat(long * 0.4), neat(-Ds / 2)], dir: [0, -1], letter: "A" }],
            tols: [
              {
                v: "front",
                p: [neat(long * 0.6), neat(Ds / 2)],
                dir: [0, 1],
                rows: [{ c: "◎", v: "Ø0,02", d: ["A"] }],
              },
            ],
            rough: [
              { v: "front", p: [neat(long * 0.3), neat(h.Rb - ((h.Rb - h.r0) * long * 0.3) / h.L)], a: "Ra 0,2" },
            ],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "v", a: [0, -h.Rb], b: [0, h.Rb], side: -1, pre: "Ø" },
              { v: "front", k: "v", a: [0, -Ds / 2], b: [0, Ds / 2], side: -1, pre: "Ø", tol: "g6" },
              { v: "front", k: "v", a: [long, -mouth], b: [long, mouth], side: 1, pre: "Ø" },
              { v: "front", k: "v", a: [long, -flange / 2], b: [long, flange / 2], side: 1, pre: "Ø", tol: "g6" },
              { v: "front", k: "h", a: [0, -Ds / 2], b: [long, -flange / 2], side: -1, tol: "0/-0,03" },
              { v: "front", k: "h", a: [o.T1, flange / 2], b: [long, flange / 2], side: 1 },
            ],
            notes: [
              ...LOOSE,
              `Yolluk deliği memede Ø${f3(2 * h.r0)}, ayırma yüzeyinde Ø${f3(2 * h.Rb)}; boyuna parlatılacak`,
              `Memenin oturduğu havşa ${seat} mm derin, 90°; makinenin memesine alıştırılacak`,
              "Ön yüz ayırma yüzeyiyle aynı düzlemde",
            ],
          },
        },
        upwards([x, y, z.zp]),
      );
      q.add(
        {
          key: "spreader",
          name: `Yolluk konisi Ø${f3(wide)}×${f3(all)}`,
          mat: STEEL,
          text: "1.2343, 48 HRC, nitrürlü",
          build: turnedPart(C, "Yolluk konisi"),
          spec: {
            views: [{ ...SECTION }],
            datums: [{ v: "front", p: [neat((hl + collarH) / 2), -h.rb], dir: [0, -1], letter: "A" }],
            tols: [
              { v: "front", p: [0, neat(-h.collar / 2 + 1)], dir: [-1, 0], rows: [{ c: "⊥", v: "0,01", d: ["A"] }] },
            ],
            rough: [{ v: "front", p: [neat(hl + h.hs / 2), neat((h.rb + h.rt) / 2)], a: "Ra 0,2" }],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "v", a: [0, -h.db / 2], b: [0, h.db / 2], side: -1, pre: "Ø" },
              { v: "front", k: "v", a: [0, -h.collar / 2], b: [0, h.collar / 2], side: -1, pre: "Ø" },
              { v: "front", k: "v", a: [hl, -h.rb], b: [hl, h.rb], side: 1, pre: "Ø", tol: "g6" },
              { v: "front", k: "v", a: [all, -h.rt], b: [all, h.rt], side: 1, pre: "Ø" },
              { v: "front", k: "h", a: [0, -h.collar / 2], b: [hl, -h.rb], side: -1, tol: "0/-0,02" },
              { v: "front", k: "h", a: [0, -h.collar / 2], b: [all, -h.rt], side: -1 },
              { v: "front", k: "h", a: [0, h.collar / 2], b: [collarH, h.collar / 2], side: 1, tol: "0/-0,02" },
              { v: "front", k: "h", a: [0, h.db / 2], b: [top, h.db / 2], side: 1 },
            ],
            notes: [...LOOSE, "Koni boyuna parlatılacak; su deliğinin dibi yuvarlatılacak"],
          },
        },
        upwards([x, y, neat(z.zp - hl)]),
      );
      q.add(
        {
          key: "baffle",
          name: `Su perdesi ${f3(strip)}×1,5×${f3(stripL)}`,
          mat: "Pirinç",
          text: "CuZn37",
          build: (m) =>
            m.add("body", "extrude", "Su perdesi", {
              sketch: m.sketch(
                "sk",
                "Su perdesi taslağı",
                { std: "XY", d: 0 },
                box4(-strip / 2, -0.75, strip / 2, 0.75).map((c, i, L) => line(`b${i}`, c, L[(i + 1) % 4])),
              ),
              op: "new",
              h: stripL,
            }),
        },
        place([x, y, neat(z.core + zc - d / 2)], [1, 0, 0], [0, 1, 0], [0, 0, 1]),
      );
      q.add(
        cylPart("oringc", `O-ring ${h.db + 1}×2,5`, od, 1.9, {
          di: h.db + 1,
          mat: "Kauçuk",
          text: "FKM",
          std: "ISO 3601-1",
        }),
        upwards([x, y, neat(z.core + foot - 1.9)]),
      );
      const [E, up] = [(aside ? o.W : o.L) / 2 - 10, neat(z.core + zc)];
      q.add(
        nipple(d),
        ...[1, -1].map((i) =>
          aside ? place([i * E, y, up], [i, 0, 0], [0, i, 0]) : place([x, i * E, up], [0, i, 0], [-i, 0, 0]),
        ),
      );
    },
    whole: ["baffle", "oringc"],
    says: `Makinede ${o.cast.aside ? "üst" : "sağ"} yan yukarı gelir: metal memeden gelir, dağıtıcıdan yukarı, gözlere doğru akar`,
  };
}

export function castModel(o, z) {
  if (o.cast.hot) return hotChamber(o, z);
  const { x, y, D, Ds, Lb, flange, n, pitch, metal } = o.cast;
  const { flangeH } = CAST;
  const long = neat(z.end - z.zp);
  const up = (h) => place([x, y, neat(h)], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
  const here = (d) => [{ x, y, d }];
  return {
    feature: { cast: { n, pitch, metal } },
    // the hole for the sleeve through the insert of the cover half
    cavity: (m, body, [sx, sy]) =>
      sinkRound(m, body, "sleeve", "Kovan yuvası", [{ x: neat(x + sx), y: neat(y + sy), d: Ds }], 0, neat(o.hu)),
    hole: { x, y, d: Ds, fit: "H7", text: `Ø${f3(Ds)} H7, kovan` },
    front: { x, y, d: Ds + 1, text: `Ø${f3(Ds + 1)}, üstten havşa Ø${f3(flange)} H7 derinlik ${flangeH}` },
    seat: (m, body) => sinkRound(m, body, "seat", "Kovan flanşı yuvası", here(flange), o.Tc - flangeH, flangeH),
    notesIn: (upper) =>
      upper
        ? [`Kovan yuvası Ø${f3(Ds)} H7, boydan boya`]
        : [
            `Dağıtıcı, topuk yatağı ve taşma cepleri 3B modelden işlenir, duvarları ${CAST.side}°, köşeler R3; metalin aktığı yönde parlatılacak`,
            `Her taşma cebinden lokma kenarına hava kanalı: 15 mm geniş, ${f3(o.vent)} mm derin`,
          ],
    add(q) {
      const S = [
        [0, D / 2],
        [0, Ds / 2],
        [long - flangeH, Ds / 2],
        [long - flangeH, flange / 2],
        [long, flange / 2],
        [long, D / 2],
      ].map((c) => c.map(neat));
      q.add(
        {
          key: "sleeve",
          name: `Döküm kovanı Ø${D}/${f3(Ds)}×${f3(long)}`,
          mat: STEEL,
          text: "1.2343, 48 HRC, nitrürlü",
          build: (m) =>
            m.add("body", "revolve", "Döküm kovanı", {
              sketch: m.sketch("sk", "Kovan kesiti", { std: "XY", d: 0 }, [
                ...outline(S.map((p, i) => ({ id: i, p }))),
                axis(0, -5, long + 5),
              ]),
              angle: 360,
              op: "new",
            }),
          spec: {
            views: [{ ...SECTION }],
            datums: [{ v: "front", p: [neat(long * 0.4), neat(-Ds / 2)], dir: [0, -1], letter: "A" }],
            tols: [
              {
                v: "front",
                p: [neat(long * 0.7), neat(Ds / 2)],
                dir: [0, 1],
                rows: [{ c: "◎", v: "Ø0,02", d: ["A"] }],
              },
            ],
            rough: [{ v: "front", p: [neat(long * 0.3), neat(D / 2)], a: "Ra 0,4" }],
            cuts: [],
            thin: [],
            dims: [
              { v: "front", k: "v", a: [0, -D / 2], b: [0, D / 2], side: -1, pre: "Ø", tol: "H7" },
              { v: "front", k: "v", a: [0, -Ds / 2], b: [0, Ds / 2], side: -1, pre: "Ø", tol: "g6" },
              { v: "front", k: "v", a: [long, -flange / 2], b: [long, flange / 2], side: 1, pre: "Ø", tol: "g6" },
              { v: "front", k: "h", a: [0, -Ds / 2], b: [long, -flange / 2], side: -1, tol: "0/-0,03" },
              { v: "front", k: "h", a: [long - flangeH, flange / 2], b: [long, flange / 2], side: 1 },
            ],
            notes: [
              "Toleransı yazılmayan ölçüler: ISO 2768-mK",
              "Belirtilmeyen yüzeyler: Ra 3,2",
              "İç yüzey honlanacak; ön yüz ayırma yüzeyiyle aynı düzlemde",
              "Metalin döküldüğü ağız makinenin kovanındadır",
            ],
          },
        },
        up(z.zp),
      );
      const tip = neat(Math.max(0.9 * D, 40));
      q.add(
        cylPart("tip", `Piston ucu Ø${D}×${f3(tip)}`, D - 0.1, tip, {
          mat: "Pirinç",
          text: "Bakır-berilyum",
          std: "Makinenin parçası",
        }),
        up(z.zp + Lb),
      );
    },
    whole: ["tip"],
    says: `Makinede ${o.cast.aside ? "üst" : "sağ"} yan yukarı gelir: metal kovandan yukarı, gözlere doğru akar`,
  };
}
