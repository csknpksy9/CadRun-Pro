// The parts of a hot runner from the answer of mouldhot.js: manifold with its heating elements, nozzles, inlet bush, discs that carry the
// pressure, and the plate that surrounds them. The manifold is drawn as it is made, cold.
import { place } from "./machasm";
import { axis, line, outline } from "./machmodel";
import { GENERAL, TOP, box4, cylPart, platePart } from "./machparts";
import { sinkRound, upwards } from "./diemodel";
import { HOT, manifoldLine } from "./mouldhot";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const row = (c, v, ...d) => ({ c, v, d });
const DISC = 4; // how much smaller a pressure disc is than half the head of its nozzle
export const INLET = { d: 36, cable: 30 }; // inlet bush, width of the way for the cables
const CENTRE = { d: 30, in: 3 }; // the disc under the middle of the manifold and how far it reaches into its neighbours
const mid = { x: 0, y: 0 };

export function hotModel(o, z) {
  const { T1, W, L, hu, Tc, M, hot: g } = o;
  const { gap, side, sunk, coil, rim } = HOT;
  const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
  const drops = g.drops.map(at);
  const cold = g.drops.map((c) => at([c[0] * g.k, c[1] * g.k]));
  const bolts = o.bolts.map(at);
  const dowels = o.dowels.map(at);
  const zm = z.top + gap; // underside of the manifold
  const zf = z.top + g.Tf; // underside of the clamping plate
  const half = g.thick / 2;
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
  const poly = (P, k) => outline(P.map((p, i) => ({ id: `${k}${i}`, p: p.map(neat) })));
  const cut = (m, body, key, name, P, from, h) =>
    m.add(key, "extrude", name, {
      sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XY", d: neat(from) }, poly(P, "s")),
      op: "cut",
      h: neat(h),
      flip: 1,
      target: body,
    });
  // A level round hole of the radius r from a to b at the height h
  const drill = (m, body, key, name, a, b, r, h) => {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [u, v] = [(b[0] - a[0]) / w, (b[1] - a[1]) / w];
    const c = [a, b, [b[0] - v * r, b[1] + u * r], [a[0] - v * r, a[1] + u * r]];
    m.add(key, "revolve", name, {
      sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XY", d: neat(h) }, [
        ...c.map((p, i) => line(`l${i}`, p, c[(i + 1) % 4])),
        { ...axis(0, 0, 1), p1: c[0], p2: c[1] },
      ]),
      angle: 360,
      op: "cut",
      target: body,
    });
  };

  // The way through the insert of the cavity; [sx, sy]: where the part stands there
  const cavity = (m, body, [sx, sy]) => {
    const c = at([g.spot[0] + sx, g.spot[1] + sy]);
    holes(m, body, "point", "Yolluk ağzı", [c], g.gate, g.spot[2] - 0.3, HOT.land + 0.4);
    const p = [
      [c.x, g.z0],
      [c.x + g.gate / 2, g.z0],
      [c.x + g.seal / 2, g.z1],
      [c.x, g.z1],
    ].map((e) => e.map(neat));
    m.add("tip", "revolve", "Meme ucu konisi", {
      sketch: m.sketch("tipsk", "Meme ucu taslağı", { std: "XZ", d: neat(-c.y) }, [
        ...p.map((e, i) => line(`l${i}`, e, p[(i + 1) % 4])),
        { ...axis(0, 0, 1), p1: [c.x, neat(g.z0 - 5)], p2: [c.x, neat(g.z1 + 5)] },
      ]),
      angle: 360,
      op: "cut",
      target: body,
    });
    holes(m, body, "seal", "Meme ucu yatağı", [c], g.seal, g.z1, HOT.seal);
    holes(m, body, "room", "Meme boşluğu", [c], g.wide, g.z2, hu - g.z2);
  };
  const upper = (m, body) => {
    holes(m, body, "rooms", "Meme boşlukları", drops, g.wide, hu, T1 - hu);
    holes(m, body, "seats", "Meme başı yuvaları", drops, g.head, T1 - sunk, sunk);
    holes(m, body, "middle", "Orta pul yuvası", [mid], CENTRE.d, T1 - CENTRE.in, CENTRE.in);
    drops.forEach((c, i) => {
      const e = g.head / 2 + 8;
      cut(m, body, `wire${i}`, "Kablo oluğu", box4(c.x - 4, c.y, c.x + 4, c.y + e), T1 - sunk - 8, sunk + 8);
    });
  };
  const notesUp = [
    `Meme boşlukları Ø${g.wide}, üstte Ø${g.head} H7 derinlik ${sunk}; meme eksenleri lokmalardaki yataklarla birlikte işlenecek`,
    "Her memenin yanında 8 mm geniş kablo oluğu, kenarları yuvarlatılacak",
  ];
  const notesIn = ([sx, sy]) =>
    `Meme yatağı: göz ekseninden x = ${f3(g.spot[0] + sx)}, y = ${f3(g.spot[1] + sy)}; ağız Ø${f3(g.gate)}, boy ${f3(HOT.land)} mm, 90° koni, Ø${g.seal} H7 yatak ${HOT.seal} mm, sonra Ø${g.wide}`;

  const add = (q) => {
    const pocketLine = manifoldLine(g.form, side);
    q.add(
      platePart({
        key: "frame",
        name: "Dağıtıcı çerçeve plakası",
        mat: STEEL,
        text: "1.1730",
        t: g.Tf,
        tolT: "+0,01/0",
        P: box4(-W / 2, -L / 2, W / 2, L / 2),
        holes: bolts.map((c) => ({ ...c, d: M + 1 })),
        dims: [
          { v: "front", k: "h", a: pocketLine[0], b: pocketLine[1], side: -1, tol: "±0,1" },
          { v: "front", k: "v", a: pocketLine[1], b: g.form.y ? pocketLine[6] : pocketLine[2], side: 1, tol: "±0,1" },
          ...(g.form.y
            ? [
                { v: "front", k: "v", a: pocketLine[1], b: pocketLine[2], side: 1, tol: "±0,1" },
                { v: "front", k: "h", a: pocketLine[10], b: pocketLine[3], side: 1, tol: "±0,1" },
              ]
            : []),
        ],
        notes: [
          `Dağıtıcı boşluğu dağıtıcının çevresinden ${side} mm dışarıda, boydan boya; iç köşeler freze çapında`,
          `Kablo yolu ${INLET.cable} mm geniş, üstten 12 mm derin`,
          "İki yüzde 2'şer merkezleme pimi deliği Ø10 H7, derinlik 13",
        ],
        extra: (m, body) => {
          cut(m, body, "pocket", "Dağıtıcı boşluğu", pocketLine, 0, g.Tf);
          const edge = g.form.y + g.form.h + side - 1;
          cut(m, body, "cable", "Kablo yolu", box4(-INLET.cable / 2, edge, INLET.cable / 2, L / 2), g.Tf - 12, 12);
          holes(m, body, "dowl", "Pim delikleri", dowels, 10, 0, 13);
          holes(m, body, "dowu", "Pim delikleri", dowels, 10, g.Tf - 13, 13);
        },
      }),
      place([0, 0, z.top]),
    );
    // ---------- manifold ----------
    const line1 = manifoldLine(g.form).map((p) => p.map((c) => c * g.k));
    const { x: X, y: Y, h: Hh } = g.form;
    const plugD = g.main + 4;
    const plugL = 10;
    // every channel is drilled from outside and shut by a plug
    const ends = g.arms.map((a) => {
      const w = Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]);
      const u = [(a.to[0] - a.from[0]) / w, (a.to[1] - a.from[1]) / w];
      const t = (X * g.k - Math.abs(a.from[0])) / Math.abs(u[0]);
      return {
        from: a.from.map((c) => c * g.k),
        u,
        end: [a.from[0] * g.k + u[0] * t, a.from[1] * g.k + u[1] * t],
        r: g.bore / 2,
      };
    });
    if (Y) {
      const e = (Y + Hh) * g.k;
      [1, -1].forEach((j) => ends.push({ from: [0, 0], u: [0, j], end: [0, j * e], r: g.main / 2 }));
    }
    const loop = [rim, rim + coil].map((e) => manifoldLine(g.form, -e).map((p) => p.map((c) => c * g.k)));
    const ring = (m, key, name, from, op, body) =>
      m.add(key, "extrude", name, {
        sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "XY", d: neat(from) }, [
          ...poly(loop[0], "o"),
          ...poly(loop[1], "i"),
        ]),
        op,
        h: coil,
        ...(body ? { target: body, flip: 1 } : {}), // a cut goes up only when turned
      });
    const xs = line1.map((p) => p[0]);
    const ys = line1.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(neat);
    q.add(
      {
        key: "manifold",
        name: "Sıcak yolluk dağıtıcısı",
        mat: STEEL,
        text: "1.2311, 1080 MPa",
        build: (m) => {
          const body = m.add("body", "extrude", "Dağıtıcı", {
            sketch: m.sketch("sk", "Dağıtıcı taslağı", { std: "XY", d: 0 }, poly(line1, "b")),
            op: "new",
            h: g.thick,
          });
          ends.forEach((e, i) => drill(m, body, `run${i}`, "Akış kanalı", e.from, e.end, e.r, half));
          ends.forEach((e, i) =>
            drill(
              m,
              body,
              `plug${i}`,
              "Tapa yuvası",
              e.end.map((c, j) => c - e.u[j] * plugL),
              e.end,
              plugD / 2,
              half,
            ),
          );
          holes(m, body, "drops", "İniş kanalları", cold, g.bore, 0, half);
          holes(m, body, "inlet", "Giriş kanalı", [mid], g.main, half, half);
          holes(m, body, "seat", "Giriş burcu yuvası", [mid], INLET.d - 8, g.thick - 6, 6);
          holes(m, body, "centre", "Orta pul yuvası", [mid], CENTRE.d, 0, CENTRE.in);
          ring(m, "coilu", "Rezistans kanalı", g.thick - coil, "cut", body);
          ring(m, "coill", "Rezistans kanalı", 0, "cut", body);
        },
        spec: {
          views: [
            { ...TOP, id: "front", at: undefined, hidden: false },
            { id: "side", n: [0, -1, 0], x: [1, 0, 0], at: "below", cut: [0, neat(-Y * g.k), 0], hidden: false },
          ],
          datums: [{ v: "side", p: [neat(x1 * 0.8), 0], dir: [0, -1], letter: "A" }],
          tols: [{ v: "side", p: [neat(x1 * 0.55), g.thick], dir: [0, 1], rows: [row("∥", "0,01", "A")] }],
          rough: [{ v: "side", p: [neat(-x1 * 0.75), g.thick], dir: [0, 1], a: "Ra 0,8" }],
          cuts: [],
          thin: [],
          dims: [
            { v: "front", k: "h", a: [x0, y0], b: [x1, y0], side: -1 },
            { v: "front", k: "v", a: [x1, y0], b: [x1, y1], side: 1 },
            { v: "side", k: "v", a: [x0, 0], b: [x0, g.thick], side: -1, tol: "±0,01" },
            ...cold
              .filter((c) => c.y >= -1e-6 || !Y)
              .slice(0, 2)
              .map((c) => ({ v: "front", k: "h", a: [0, 0], b: [c.x, c.y], side: 1, tol: "±0,02" })),
          ],
          notes: [
            ...GENERAL.slice(0, 2),
            `Soğuk ölçüler: çalışma sıcaklığında en dıştaki memeler ${f3(g.move)} mm dışarı yürür, ölçülerden düşülmüştür`,
            `Kanallar Ø${g.bore}${Y ? `, orta kanal Ø${g.main}` : ""}, honlanmış, Ra 0,4; köşeler tapa uçlarıyla yuvarlatılacak`,
            `Rezistans kanalları iki yüzde, ${coil} × ${coil} mm, kenardan ${rim} mm`,
          ],
        },
      },
      place([0, 0, zm]),
    );
    q.add(
      {
        key: "coil",
        name: `Boru rezistans ${coil}×${coil}, ${f3(Math.ceil((g.power * 1000) / 2 / 10) * 10)} W`,
        mat: STEEL,
        text: "Paslanmaz kılıflı",
        std: "Satın alma",
        build: (m) => ring(m, "body", "Rezistans", 0, "new"),
      },
      place([0, 0, zm]),
      place([0, 0, neat(zm + g.thick - coil)]),
    );
    ends.forEach((e) => {
      const [u, v] = e.u;
      const start = e.end.map((c, j) => c - e.u[j] * plugL);
      const key = "plug";
      const part = q.parts.find((p) => p.key === key);
      const where = place([start[0], start[1], neat(zm + half)], [u, v, 0], [-v, u, 0]);
      q.add(
        part ||
          cylPart(key, `Kanal tapası Ø${plugD}×${plugL}`, plugD, plugL, {
            mat: STEEL,
            text: "1.2343, 52 HRC",
            std: "Sıkı geçme, pimle emniyetli",
          }),
        where,
      );
    });
    // ---------- nozzles ----------
    const top = T1 + gap;
    const xOf = (h) => neat(top - h);
    const r = g.gate / 2;
    const tipZ = g.spot[2] + 2.5;
    const flank = tipZ + g.seal / 2 - r - 1;
    q.add(
      {
        key: "nozzle",
        name: `Sıcak yolluk memesi Ø${g.body}×${f3(g.long)}`,
        mat: STEEL,
        text: "Isıtıcılı, ısıl çiftli",
        std: "Satın alma",
        build: (m) =>
          m.add("body", "revolve", "Meme", {
            sketch: m.sketch("sk", "Meme kesiti", { std: "XY", d: 0 }, [
              ...outline(
                [
                  [0, g.bore / 2],
                  [0, g.head / 2],
                  [gap + sunk, g.head / 2],
                  [gap + sunk, g.body / 2],
                  [xOf(g.z2 + 2), g.body / 2],
                  [xOf(g.z2 + 2), g.seal / 2],
                  [xOf(flank), g.seal / 2],
                  [xOf(tipZ), r + 1],
                  [xOf(tipZ), r],
                  [xOf(tipZ + g.bore), g.bore / 2],
                ].map((p, i) => ({ id: i, p: p.map(neat) })),
              ),
              axis(0, -5, neat(g.long + 5)),
            ]),
            angle: 360,
            op: "new",
          }),
      },
      ...drops.map((c) => place([c.x, c.y, zm], [0, 0, -1], [0, 1, 0], [1, 0, 0])),
    );
    // ---------- discs, inlet, plug ----------
    const disc = g.head - 2 * DISC;
    q.add(
      cylPart("disc", `Basınç pulu Ø${disc}×${gap}`, disc, gap, {
        mat: "Titanyum",
        text: "Titan alaşımı",
        std: `Soğukta ${f3(g.cold)} mm boşluk kalacak biçimde taşlanır`,
        di: 6,
      }),
      ...cold.map((c) => upwards([c.x, c.y, neat(zm + g.thick)])),
    );
    q.add(
      cylPart("centre", `Merkezleme pulu Ø${CENTRE.d}×${gap + 2 * CENTRE.in}`, CENTRE.d, gap + 2 * CENTRE.in, {
        mat: "Titanyum",
        text: "Titan alaşımı",
        std: "Dağıtıcıyı ortalar",
      }),
      upwards([0, 0, neat(z.top - CENTRE.in)]),
    );
    const Li = neat(gap + Tc + 2);
    q.add(
      {
        key: "inlet",
        name: `Isıtmalı giriş burcu Ø${INLET.d}×${f3(Li + 6)}`,
        mat: STEEL,
        text: "1.2343, 52 HRC",
        std: "Satın alma",
        build: (m) =>
          m.add("body", "revolve", "Giriş burcu", {
            sketch: m.sketch("sk", "Burç kesiti", { std: "XY", d: 0 }, [
              ...outline(
                [
                  [0, g.main / 2],
                  [0, INLET.d / 2 - 4],
                  [6, INLET.d / 2 - 4],
                  [6, INLET.d / 2],
                  [Li + 6, INLET.d / 2],
                  [Li + 6, g.main / 2 + 4],
                  [Li + 2, g.main / 2],
                ].map((p, i) => ({ id: i, p: p.map(neat) })),
              ),
              axis(0, -5, Li + 11),
            ]),
            angle: 360,
            op: "new",
          }),
      },
      place([0, 0, neat(zm + g.thick - 6)], [0, 0, 1], [1, 0, 0], [0, 1, 0]),
    );
    q.add(
      {
        key: "socket",
        name: "Bağlantı prizi",
        mat: "Alüminyum",
        text: "Döküm gövde",
        std: "Satın alma, cıvatalarıyla",
        build: (m) =>
          m.add("body", "extrude", "Priz", {
            sketch: m.sketch("sk", "Priz taslağı", { std: "XY", d: 0 }, poly(box4(-45, 0, 45, 40), "b")),
            op: "new",
            h: Math.min(43, g.Tf - 5),
          }),
      },
      place([0, L / 2, neat(zf - Math.min(43, g.Tf - 5) - 2)]),
    );
  };
  return { upper, cavity, add, notesUp, notesIn, end: zf + Tc, whole: ["nozzle", "inlet", "socket", "plug"] };
}
