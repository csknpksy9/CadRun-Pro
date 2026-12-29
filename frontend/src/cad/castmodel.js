// The parts that only pressure die casting dies have, from the answer of cast.js: shot sleeve and plunger tip; what changes in the inserts and plates
import { place } from "./machasm";
import { axis, outline } from "./machmodel";
import { SECTION, cylPart } from "./machparts";
import { sinkRound } from "./diemodel";
import { CAST } from "./cast";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

export function castModel(o, z) {
  const { x, D, Ds, Lb, flange, n, pitch, metal } = o.cast;
  const { flangeH } = CAST;
  const long = neat(z.end - z.zp);
  const up = (h) => place([x, 0, neat(h)], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
  const here = (d) => [{ x, y: 0, d }];
  return {
    feature: { cast: { n, pitch, metal } },
    // the hole for the sleeve through the insert of the cover half
    cavity: (m, body, [sx, sy]) =>
      sinkRound(m, body, "sleeve", "Kovan yuvası", [{ x: neat(x + sx), y: sy, d: Ds }], 0, neat(o.hu)),
    hole: { x, y: 0, d: Ds, fit: "H7", text: `Ø${f3(Ds)} H7, kovan` },
    front: { x, y: 0, d: Ds + 1, text: `Ø${f3(Ds + 1)}, üstten havşa Ø${f3(flange)} H7 derinlik ${flangeH}` },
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
  };
}
