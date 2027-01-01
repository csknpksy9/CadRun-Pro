// The parts of an injection mould, of a mould for thermosets or of a pressure die casting die and where they stand, from the answer of mould.js. Shown closed; z = 0 is the underside of the
// clamping plate of the moving side. The inserts keep the drawing of the part: their shape comes from the part itself (feature "mold").
import { asmSpec, place, set } from "./machasm";
import { arc, axis, circle, line, outline } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart, under } from "./machparts";
import { located } from "./diecompmodel";
import { capScrew, downwards, headed, pin, sinkRound, turned, upwards } from "./diemodel";
import { HEADS } from "./mould";
import { stripModel } from "./mouldstripmodel";
import { loadModel, potModel, warmModel } from "./mouldsetmodel";
import { BOARD } from "./mouldset";
import { INLET, hotModel } from "./mouldhotmodel";
import { threeModel } from "./mould3model";
import { slideModel } from "./mouldslidemodel";
import { liftModel } from "./mouldliftmodel";
import { kitModel } from "./mouldkitmodel";
import { castModel } from "./castmodel";

const STEEL = "Çelik";
const PI = Math.PI;
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const at = ([x, y]) => ({ x: neat(x), y: neat(y) });
export const LEN = [
  12, 16, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260,
];
export const longest = (x) => LEN.filter((q) => q <= x).at(-1);
export const PIPE = { 8: ["G1/8", 8.8, 9.7, 14], 10: ["G1/4", 11.8, 13.2, 17], 12: ["G3/8", 15.2, 16.7, 22] };
const BODY = { POM: "POM", "PA 6": "Naylon (PA)", "PA 66": "Naylon (PA)" };
const bodyOf = (n) => BODY[n] || "ABS";
const RC = 8;
const ORING = 2.5;
const SQUEEZE = 1.9;

const DN = 12; // depth of the thread for a hose connector
// A hose connector along X; its thread ends at x = DN - 2
export const nipple = (d) => {
  const [pipe, , thread, hex] = PIPE[d];
  const dn = DN;
  return {
    key: "nipple",
    name: `Hortum rakoru ${pipe}`,
    mat: "Pirinç",
    text: "Pirinç",
    std: "ISO 228-1",
    build: (m) => {
      m.add("body", "revolve", "Rakor", {
        sketch: m.sketch("sk", "Rakor kesiti", { std: "XY", d: 0 }, [
          ...outline(
            [
              [0, d * 0.35],
              [0, thread / 2],
              [dn - 2, thread / 2],
              [dn - 2, hex / 2],
              [dn + 5, hex / 2],
              [dn + 5, d / 2 + 0.5],
              [dn + 25, d / 2 + 0.5],
              [dn + 25, d * 0.35],
            ].map((pt, i) => ({ id: i, p: pt })),
          ),
          axis(0, -5, dn + 30),
        ]),
        angle: 360,
        op: "new",
      });
    },
  };
};
// The part as it was drawn, standing in the mould: from its own shape, or the sample cover
export function drawn(m, p) {
  if (p.brep) return m.add("src", "imported", "Parça", { brep: p.brep, format: "BREP" });
  const [x0, y0, z0, x1, y1, z1] = p.box;
  const [a, b, h] = p.box2;
  const rect = (k, X0, Y0, X1, Y1) => box4(X0, Y0, X1, Y1).map((q, i, L) => line(`${k}${i}`, q, L[(i + 1) % 4]));
  const src = m.add("src", "extrude", "Parça", {
    sketch: m.sketch("srcsk", "Parça taslağı", { std: "XY", d: z0 }, rect("o", x0, y0, x1, y1)),
    op: "new",
    h: z1 - z0,
  });
  m.add("srcin", "extrude", "İç boşluk", {
    sketch: m.sketch("srcinsk", "İç boşluk taslağı", { std: "XY", d: z0 }, rect("i", -a, -b, a, b)),
    op: "cut",
    h,
    flip: 1,
    target: src,
  });
  return src;
}
// Level holes along Y, from y = to down to y = from
export const along = (m, b, key, name, C, from, to) =>
  C.length &&
  m.add(key, "extrude", name, {
    sketch: m.sketch(
      `${key}sk`,
      `${name} taslağı`,
      { std: "XZ", d: neat(-to) },
      C.map((c, i) => circle(`c${i}`, [neat(c.x), neat(c.z)], c.d / 2)),
    ),
    op: "cut",
    h: neat(to - from),
    flip: 1,
    target: b,
  });
// Level holes along X
export const across = (m, b, key, name, C, from, to) =>
  m.add(key, "extrude", name, {
    sketch: m.sketch(
      `${key}sk`,
      `${name} taslağı`,
      { std: "YZ", d: neat(from) },
      C.map((c, i) => circle(`c${i}`, [neat(c.y), neat(c.z)], c.d / 2)),
    ),
    op: "cut",
    h: neat(to - from),
    flip: 1,
    target: b,
  });
const pocket = (m, b, key, name, L, z, h) =>
  m.add(key, "extrude", name, {
    sketch: m.sketch(
      `${key}sk`,
      `${name} taslağı`,
      { std: "XY", d: neat(z) },
      L.flatMap(([x0, y0, x1, y1, r], j) => {
        const k = `p${j}_`;
        const l = (i, p, q) => line(k + i, p, q);
        const c = (i, x, y, a) => arc(k + i, [x, y], r, (a * PI) / 180, ((a + 90) * PI) / 180);
        return r
          ? [
              l("a", [x0 + r, y0], [x1 - r, y0]),
              c("b", x1 - r, y0 + r, 270),
              l("c", [x1, y0 + r], [x1, y1 - r]),
              c("d", x1 - r, y1 - r, 0),
              l("e", [x1 - r, y1], [x0 + r, y1]),
              c("f", x0 + r, y1 - r, 90),
              l("g", [x0, y1 - r], [x0, y0 + r]),
              c("h", x0 + r, y0 + r, 180),
            ]
          : [
              l("a", [x0, y0], [x1, y0]),
              l("b", [x1, y0], [x1, y1]),
              l("c", [x1, y1], [x0, y1]),
              l("d", [x0, y1], [x0, y0]),
            ];
      }),
    ),
    op: "cut",
    h: neat(h),
    flip: 1,
    target: b,
  });
// What a rounded pocket leaves of a square block has to go: the four corners of an insert
const corners = (m, b, [x0, y0, x1, y1], z, h) =>
  m.add("corners", "extrude", "Köşe yuvarlatmaları", {
    sketch: m.sketch(
      "cornersk",
      "Köşe taslağı",
      { std: "XY", d: neat(z) },
      [
        [x1, y1, 1, 1, 0],
        [x0, y1, -1, 1, 90],
        [x0, y0, -1, -1, 180],
        [x1, y0, 1, -1, 270],
      ].flatMap(([x, y, i, j, a], k) => [
        line(`a${k}`, [x - i * RC, y], [x, y]),
        line(`b${k}`, [x, y], [x, y - j * RC]),
        arc(`c${k}`, [x - i * RC, y - j * RC], RC, (a * PI) / 180, ((a + 90) * PI) / 180),
      ]),
    ),
    op: "cut",
    h: neat(h),
    flip: 1,
    target: b,
  });

export function mould(o) {
  const q = set(
    `${o.cast ? "Basınçlı döküm" : o.load ? "Sıkıştırma" : o.pot ? "Transfer" : "Enjeksiyon"} kalıbı, ${o.cast?.n || o.n} gözlü`,
  );
  const {
    part: p,
    n,
    a,
    b,
    shift,
    d,
    zu,
    zl,
    hu,
    hl,
    T1,
    T2,
    Xc,
    Yc,
    cav,
    W,
    L,
    R,
    dp,
    db,
    M,
    rp,
    e1,
    e2,
    Tc,
    over,
    ring,
    E,
    H,
    inM,
    Dr,
    Dm,
    k,
    dpin,
  } = o;
  const [capD, capH] = HEADS[M];
  const [inD, inH] = HEADS[inM];
  const [pipe, tap, thread, hex] = PIPE[d];
  const { Ts } = o; // thickness of the stripper plate between the halves, or 0
  const foot = hl - Ts; // height of the core insert inside its plate
  const z = { riser: Tc, core: Tc + H, zp: Tc + H + T2 + Ts };
  z.top = z.zp + T1;
  z.end = z.top + Tc;
  z.base = Tc + o.rest;
  z.keep = z.base + e2;
  z.up = z.keep + e1;
  const X = W / 2;
  const Y = L / 2;
  const slides = o.slide && slideModel(o, z, drawn);
  const lifts = o.lift && liftModel(o, z, { drawn, pocket });
  const strip = o.strip ? stripModel(o, z, { drawn, across, along, pocket, corners }) : null;
  const three = o.three ? threeModel(o, z) : null;
  const kit = o.kit ? kitModel(o, z, { along, across, pocket }) : null;
  const turnedPosts = strip || three; // the columns stand on the moving side
  const hot = o.hot ? hotModel(o, z) : null;
  const load = o.load ? loadModel(o, z, { pocket }) : null; // moulds for thermosets
  const pot = o.pot ? potModel(o, z) : null;
  if (pot) z.end = pot.end;
  const wet = o.set ? "Isıtıcı delikleri" : "Soğutma kanalları";
  if (three || hot) z.end = (three || hot).end;
  const cast = o.cast ? castModel(o, z) : null; // pressure die casting: the metal comes through a shot sleeve
  const holder = cast ? "1.2312" : "1.1730";
  const wideOf = (i) => o.pinD?.[i] ?? dpin; // pins of one mould may differ
  const capOf = (w) => ({ hd: w === dpin ? o.pinHead : w + 5, hk: w <= 5 ? 3 : 5 });
  const side = n > 1 && !three && !hot && !load; // the runner lies in the parting plane
  const plate = box4(-X, -Y, X, Y);
  const wide = box4(-X - over, -Y, X + over, Y);
  const into = 2.2 * M;
  const bore = neat(0.85 * M);
  const sunk = capH + 1;
  const bolts = o.bolts.map(at);
  const dowels = o.dowels.map(at);
  const posts = o.posts.map(at);
  const back = o.back.map(at);
  const tie = o.tie.map(at);
  const sup = o.sup.map(at);
  const spread = (P) => cav.flatMap(([cx, cy, t]) => P.map(([x, y]) => at([cx + t * x, cy + t * y])));
  const fixes = spread(o.hold);
  const pinsAll = spread(o.pins).map((c, i) => ({ ...c, d: wideOf(i % o.pins.length) }));
  const cols = o.cols || (n === 1 ? [0] : [Xc, -Xc]);
  const lines = cols.flatMap((c) => o.cool.map((x) => neat(c + x)));
  const linesUp = o.coolUp ? cols.flatMap((c) => o.coolUp.map((x) => neat(c + x))) : lines; // the cover half of a die casting die with slides has channels of its own
  const rows = o.rows || (n === 4 ? [-Yc, Yc] : [0]);
  const area = cav.map(([cx, cy]) => [cx - a / 2, cy - b / 2, cx + a / 2, cy + b / 2, RC]);
  const fine = { loc: "±0,01", pos: "0,02" };
  const dw = 10;
  const DOWEL = 30; // at least three times its diameter
  const DEEP = DOWEL / 2 + 1;
  const dn = DN;
  const corner = [-X, -Y];
  const tapped = (C, dia, name, deep) =>
    located(
      C.map((c) => ({ c: [c.x, c.y] })),
      corner,
      () => dia,
      "",
      { text: name },
    ).map((x) => (x.k === "dia" ? { ...x, text: `${name}, derinlik ${f3(deep)}` } : { ...x, tol: "±0,1" }));
  const boxes = [...new Map(area.map((c) => [c[0], c])).values()]
    .flatMap((c, i) => [
      { v: "front", k: "h", a: corner, b: [c[0], c[1]], side: -1, tol: "±0,01" },
      ...(i ? [] : [{ v: "front", k: "h", a: [c[0], c[3]], b: [c[2], c[3]], side: 1, tol: "H7" }]),
    ])
    .concat(
      [...new Map(area.map((c) => [c[1], c])).values()].flatMap((c, i) => [
        { v: "front", k: "v", a: corner, b: [c[0], c[1]], side: -1, tol: "±0,01" },
        ...(i ? [] : [{ v: "front", k: "v", a: [c[2], c[1]], b: [c[2], c[3]], side: 1, tol: "H7" }]),
      ]),
    );
  const water = (zc, C = lines) => [
    `${wet} Ø${d}, boydan boya; ortadan x = ${[...C]
      .sort((g, h) => g - h)
      .map(f3)
      .join(" ; ")} mm, ayırma yüzeyinden ${f3(Math.abs(zc))} mm`,
    ...(o.set ? [] : [`Kanal ağızlarında ${pipe}, derinlik ${dn}`]),
  ];
  // inside: cut into one insert for all cavities, which then holds the whole runner
  const runner = (m, body, z0, inside) => {
    if (side && (!o.cell || inside)) {
      // those of the same length are cut together, the thinnest first
      const alike = new Map();
      for (const c of [...o.run].reverse())
        alike.set(c.filter((_, i) => i !== 1).join(), [...(alike.get(c.filter((_, i) => i !== 1).join()) || []), c]);
      [...alike.values()].forEach((C, i) => {
        const [[ax, , from, to, D]] = C;
        const thin = D === Dr;
        (ax === "x" ? across : along)(
          m,
          body,
          i ? `run${i}` : "runner",
          thin ? "Dağıtıcı kanal" : "Ana dağıtıcı",
          C.map((c) => ({ [ax === "x" ? "y" : "x"]: c[1], z: z0, d: D })),
          from,
          to,
        );
      });
    }
  };
  const channels = (m, body, zc, C = lines) => {
    along(
      m,
      body,
      "water",
      wet,
      C.map((x) => ({ x, z: zc, d })),
      -Y,
      Y,
    );
    if (o.set) return;
    along(
      m,
      body,
      "port1",
      "Rakor dişleri",
      C.map((x) => ({ x, z: zc, d: tap })),
      Y - dn,
      Y,
    );
    along(
      m,
      body,
      "port2",
      "Rakor dişleri",
      C.map((x) => ({ x, z: zc, d: tap })),
      -Y,
      -Y + dn,
    );
  };
  const slug = side && !pot ? { d: [5, 6, 8, 10, 12].find((x) => x >= o.dE) || 12, h: Math.ceil(1.2 * o.dE) } : null;
  // ---------- inserts, drawn where the part stands at the origin ----------
  const [sx, sy] = shift;
  const size = [sx - a / 2, sx + a / 2, sy - b / 2, sy + b / 2, -hl, hu].map(neat);
  const { cell } = o; // of each cavity in one insert for all
  const near = cell
    ? [-1, 1]
        .flatMap((i) => [cell.shift[0] + (i * cell.a) / 2])
        .concat([-1, 1].map((i) => cell.shift[1] + (i * cell.b) / 2))
    : null;
  const own = cell ? [...near, -hl, hu].map(neat) : size; // the block round one part
  const home = ([cx, cy, t], [u, w] = (cell || o).shift) => [neat(cx - t * u), neat(cy - t * w), t];
  const rim = [size[0], size[2], size[1], size[3]];
  const local = (P) => P.map(([x, y]) => ({ x: neat(x + sx), y: neat(y + sy) }));
  const hold = local(o.hold);
  const eject = o.pins.map((c, i) => ({ x: neat(c[0] + sx), y: neat(c[1] + sy), z: neat(c[2]), d: wideOf(i) }));
  const od = d + 2 * ORING + 1;
  const inDeep = 2.2 * inM;
  const gate = [o.gx - o.landG - 0.3, -o.wg / 2, o.gx + 0.3, o.wg / 2];
  const insert = (up) => {
    const zc = up ? zu : zl;
    const wetAt = (up && o.coolUp) || o.cool;
    const start = up ? 0 : -hl;
    const level = up ? 0 : -Ts; // where its face is
    const tall = up ? hu : hl;
    const face = up ? { id: "front", n: [0, 0, -1], x: [1, 0, 0] } : { ...TOP, id: "front", at: undefined };
    const s = up ? -1 : 1;
    const c0 = [size[0], up ? -size[3] : size[2]];
    const c1 = [size[1], up ? -size[2] : size[3]];
    const seen = (c) => ({ c: [c.x, s * c.y] });
    return {
      key: up ? "cavity" : "core",
      name: up ? "Dişi lokma" : "Erkek lokma",
      mat: STEEL,
      text: o.steel,
      build: (m) => {
        const src = drawn(m, p);
        const body = m.add("body", "mold", up ? "Dişi biçim" : "Erkek biçim", {
          target: src,
          shrink: o.sh,
          size: own,
          level: 0,
          keep: up ? "up" : "low",
          ...(o.pads?.length ? { pads: o.pads } : {}),
          ...(cell ? { cells: cell.cav.map((c) => home(c)) } : {}),
          ...(strip && !up ? { strip: Ts } : {}),
          ...(cast?.feature || {}),
          ...(!up && lifts ? { lifts: lifts.cuts } : {}),
          ...(up && o.slide ? { slides: o.slide.wins.map((c) => c.cut) } : {}),
          hide: 1,
        });
        corners(m, body, rim, start - 1, tall + Math.max(2, o.box[5] + 2));
        sinkRound(
          m,
          body,
          "taps",
          "Bağlama dişleri",
          hold.map((c) => ({ ...c, d: inM * 0.85 })),
          up ? hu - inDeep : -hl,
          inDeep,
        );
        along(
          m,
          body,
          "water",
          wet,
          wetAt.map((x) => ({ x: x + sx, z: zc, d })),
          size[2],
          size[3],
        );
        if (!o.set) {
          along(
            m,
            body,
            "seal1",
            "O-ring yuvaları",
            wetAt.map((x) => ({ x: x + sx, z: zc, d: od })),
            size[3] - SQUEEZE,
            size[3],
          );
          along(
            m,
            body,
            "seal2",
            "O-ring yuvaları",
            wetAt.map((x) => ({ x: x + sx, z: zc, d: od })),
            size[2],
            size[2] + SQUEEZE,
          );
        }
        if (load && !up) load.force(m, body, rim);
        if (up) (three || hot || cast)?.cavity(m, body, shift);
        else cast?.core?.(m, body, shift);
        if (cell) {
          runner(m, body, 0, true);
          if (o.gateSide > 0 === up) {
            const doors = cell.cav.map((c) => {
              const [u, w, t] = home(c);
              const X2 = [u + t * gate[0], u + t * gate[2]].sort((g, h) => g - h);
              return [X2[0], w - o.wg / 2, X2[1], w + o.wg / 2].map(neat);
            });
            pocket(m, body, "gate", "Yolluk ağzı", doors, up ? 0 : -o.hg, o.hg);
          }
          if (up) sinkRound(m, body, "bush", "Yolluk burcu yuvası", [{ x: 0, y: 0, d: o.shankD }], 0, hu);
          else if (slug) sinkRound(m, body, "slug", "Yolluk çekici pim deliği", [{ x: 0, y: 0, d: slug.d }], -hl, hl);
        } else if (side && (up || !Ts)) {
          across(m, body, "runner", "Dağıtıcı kanal", [{ y: 0, z: 0, d: Dr }], size[0], o.gx - o.landG);
          if (o.gateSide > 0 === up) pocket(m, body, "gate", "Yolluk ağzı", [gate], up ? 0 : -o.hg, o.hg);
        }
        if (n === 1 && up && !load && !cast) {
          const x0 = o.spotZ;
          sinkRound(
            m,
            body,
            "bush",
            "Yolluk burcu yuvası",
            [{ x: sx, y: sy, d: o.shankD }],
            neat(x0 + 4),
            neat(hu - x0 - 4),
          );
          sinkRound(m, body, "sprue", "Yolluk ucu", [{ x: sx, y: sy, d: pot ? o.d0 : o.dE }], neat(x0 - 0.3), 5);
        }
        if (!up)
          for (const [i, h] of [...new Set(eject.map((c) => c.z))].entries())
            sinkRound(
              m,
              body,
              `eject${i}`,
              "İtici delikleri",
              eject.filter((c) => c.z === h),
              -hl,
              neat(h + hl + 0.2),
            );
      },
      spec: {
        views: [
          { ...face, hidden: false },
          {
            id: "side",
            n: [-s, 0, 0], // the same way up as the front
            x: [0, 0, 1],
            at: "right",
            cut: [neat(up || !eject.length ? sx : eject[0].x), 0, 0],
            hidden: false,
          },
        ],
        datums: [{ v: "side", p: [up ? hu : -hl, s * sy + b * 0.3], dir: [up ? 1 : -1, 0], letter: "A" }],
        tols: [{ v: "side", p: [level, s * sy - b * 0.42], dir: [up ? -1 : 1, 0], rows: [row("∥", "0,01", "A")] }],
        rough: [{ v: "side", p: [level, s * sy + b * 0.42], dir: [up ? -1 : 1, 0], a: "Ra 0,4" }],
        cuts: [],
        thin: [],
        dims: [
          { v: "front", k: "h", a: c0, b: [c1[0], c0[1]], side: -1, tol: "g6" },
          { v: "front", k: "v", a: [c1[0], c0[1]], b: c1, side: 1, tol: "g6" },
          {
            v: "side",
            k: "h",
            a: [start, s * sy - b / 2],
            b: [up ? tall : level, s * sy - b / 2],
            side: -1,
            tol: "+0,02/0",
          },
          ...(up
            ? located(hold.map(seen), c0, () => inM * 0.85, "", { text: `M${inM}, arkadan derinlik ${f3(inDeep - 2)}` })
            : [...new Set(eject.map((c) => c.d))].flatMap((w) =>
                located(eject.filter((c) => c.d === w).map(seen), c0, () => w, "H7", { text: `Ø${f3(w)}` }),
              )),
        ],
        notes: [
          ...GENERAL.slice(0, 2),
          `Biçim 3B modelden işlenir; ölçülere % ${f3(o.sh)} çekme payı eklidir`,
          `${o.plastic}: biçim yüzeyleri açılma yönünde parlatılacak, Ra 0,2`,
          ...(cast
            ? cast.notesIn(up)
            : [`Ayırma yüzeyinde hava kanalları: derinlik ${f3(o.vent)} mm, boy 1,5 mm, sonra 0,3 mm`]),
          `${wet} Ø${d}: ortadan x = ${wetAt.map(f3).join(" ; ")} mm, ayırma yüzeyinden ${f3(Math.abs(zc))} mm${o.set ? "" : `; ağızlarda O-ring yuvası Ø${f3(od)}, derinlik ${f3(SQUEEZE)}`}`,
          ...(o.pads?.length
            ? [
                `Ayırma yüzeyi ${o.pads.map((c) => f3(c.h)).join(" ; ")} mm basamaklı; basamağın yanları 7° eğimli, iki lokma birbirine alıştırılacak`,
              ]
            : []),
          ...(!up && lifts ? lifts.notesIn : []),
          ...(up ? [] : [`Arkada ${hold.length}×M${inM}, derinlik ${f3(inDeep - 2)}, köşelerden ${f3(1.5 * inM)} mm`]),
          ...(load && !up
            ? [`Zımba çevresi ${f3(Ts)} mm inik; zımba ${o.load.size.map(f3).join(" × ")} mm, her yanda 0,05 mm küçük`]
            : []),
          ...(strip && !up
            ? [
                `Sıyırıcının içinde kalan boyun ${f3(Ts)} mm; ayırma yüzeyinde 0,2 mm dışarıdan başlar, 5° genişler, sıyırıcı lokmaya alıştırılacak`,
              ]
            : []),
          ...(up && (three || hot) ? [(three || hot).notesIn(shift)] : []),
          ...(side && (up || !Ts) && o.gateSide > 0 === up
            ? [`Yolluk ağzı ${f3(o.wg)} × ${f3(o.hg)} mm, boy ${f3(o.landG)} mm`]
            : []),
          `Köşeler R${RC}`,
        ],
      },
    };
  };
  const posed = (c) => {
    const [x, y, t] = home(c);
    return place([x, y, z.zp], [t, 0, 0], [0, t, 0]);
  };
  const spots = cav.map((c) => (cell ? place([0, 0, z.zp]) : posed(c)));
  q.add(insert(false), ...spots);
  q.add(insert(true), ...spots);
  q.add(
    {
      key: "part",
      name: cast ? `${p.name || "Döküm"}, dağıtıcısıyla` : p.name || "Plastik parça",
      mat: cast ? o.metal : bodyOf(o.plastic),
      text: o.plastic,
      std: "Ürün",
      build: (m) => {
        const src = drawn(m, p);
        m.add("body", "mold", "Parça, sıcak ölçüde", {
          target: src,
          shrink: o.sh,
          size: own,
          level: 0,
          keep: "part",
          ...(cast?.feature || {}),
          hide: 1,
        });
      },
    },
    ...(cell ? cell.cav.map(posed) : spots),
  );

  // ---------- plates ----------
  const inCap = (C) => C.map((c) => ({ ...c, d: inM + 1, text: `Ø${inM + 1}, havşa Ø${inD + 2} derinlik ${inH + 1}` }));
  const cap = (C) => C.map((c) => ({ ...c, d: M + 1, text: `Ø${M + 1}, havşa Ø${capD + 2} derinlik ${sunk}` }));
  const dowel = (C) => C.map((c) => ({ ...c, d: dw }));
  q.add(
    platePart({
      key: "aplate",
      name: "Dişi plaka",
      mat: STEEL,
      text: holder,
      t: T1,
      tolT: "±0,02",
      P: plate,
      ...fine,
      cutX: area[0][0] + a / 2,
      dims: [...boxes, ...(three ? [] : tapped(bolts, bore, `M${M} üstten`, into - 2))],
      holes: [
        ...(turnedPosts
          ? []
          : posts.map((c) => ({ ...c, d: dp, fit: "H7", text: `Ø${dp}, üstten havşa Ø${dp + 5} derinlik 6` }))),
        ...inCap(fixes),
        ...(cast ? [cast.hole] : three || hot || load ? [] : [{ x: 0, y: 0, d: o.shankD, fit: "H7" }]),
      ],
      notes: [
        `Lokma yuvaları derinlik ${f3(hu)} mm, köşeler R${RC}`,
        ...water(zu, linesUp),
        ...(slides?.notesUp || []),
        ...(strip?.notesUp || []),
        ...((three || hot || load || pot)?.notesUp || []),
        ...(kit?.notesUp || []),
        ...(three ? [] : [`Üstte 2 merkezleme pimi deliği Ø${dw} H7, derinlik ${DEEP}`]),
      ],
      extra: (m, body) => {
        pocket(m, body, "nest", "Lokma yuvaları", area, 0, hu);
        if (turnedPosts) turnedPosts.upper(m, body);
        else
          sinkRound(
            m,
            body,
            "heads",
            "Sütun başı yuvaları",
            posts.map((c) => ({ ...c, d: dp + 5 })),
            T1 - 6,
            6,
          );
        sinkRound(
          m,
          body,
          "incaps",
          "Lokma cıvatası havşaları",
          fixes.map((c) => ({ ...c, d: inD + 2 })),
          T1 - inH - 1,
          inH + 1,
        );
        if (!three) {
          sinkRound(
            m,
            body,
            "taps",
            "Bağlama dişleri",
            bolts.map((c) => ({ ...c, d: bore })),
            neat(T1 - into),
            into,
          );
          sinkRound(m, body, "dowels", "Pim delikleri", dowel(dowels), T1 - DEEP, DEEP);
        }
        channels(m, body, zu, linesUp);
        runner(m, body, 0);
        (hot || load || pot)?.upper(m, body);
        slides?.upper(m, body, pocket);
        kit?.upper(m, body);
      },
    }),
    place([0, 0, z.zp]),
  );
  const Lb = Math.min(T2, 5 * Math.floor((2.2 * dp) / 5));
  q.add(
    platePart({
      key: "bplate",
      name: "Erkek plaka",
      mat: STEEL,
      text: holder,
      t: T2,
      tolT: "±0,02",
      P: plate,
      ...fine,
      cutX: area[0][0] + a / 2,
      dims: [...boxes, ...tapped(bolts, bore, `M${M} alttan`, into - 2)],
      holes: [
        ...posts.map((c) =>
          turnedPosts
            ? { ...c, d: dp, fit: "H7", text: `Ø${dp}, alttan havşa Ø${dp + 5} derinlik 6` }
            : { ...c, d: db, fit: "H7", text: Lb < T2 ? `Ø${db}, üstten derinlik ${Lb}` : undefined },
        ),
        ...inCap(fixes),
        ...pinsAll.map((c) => ({ ...c, d: c.d + 1 })),
        ...back.map((c) => ({ ...c, d: rp, fit: "H7" })),
        ...(slug ? [{ x: 0, y: 0, d: slug.d, fit: "H7" }] : []),
      ].filter((c) => c.d !== db || Lb === T2),
      notes: [
        `Lokma yuvaları derinlik ${f3(foot)} mm, köşeler R${RC}`,
        ...(Lb < T2 && !turnedPosts
          ? [
              `Burç yuvaları Ø${db} H7, üstten derinlik ${Lb}, köşelerden dişi plaka ile birlikte işlenecek; altı Ø${dp + 2}`,
            ]
          : []),
        ...water(zl),
        ...(slides?.notesLow || []),
        ...(lifts?.notesLow || []),
        ...((three || cast)?.notesLow || []),
        ...(kit?.notesLow || []),
        ...(o.home
          ? [
              `Altta geri itme pimlerinin çevresinde 4 yay yuvası Ø${f3(o.home.D)}, derinlik ${f3(o.home.sink)}, dibi düz`,
            ]
          : []),
        `Altta 2 merkezleme pimi deliği Ø${dw} H7, derinlik ${DEEP}`,
      ],
      extra: (m, body) => {
        if (turnedPosts) turnedPosts.lower(m, body);
        else if (Lb < T2) {
          sinkRound(
            m,
            body,
            "bushes",
            "Burç yuvaları",
            posts.map((c) => ({ ...c, d: db })),
            T2 - Lb,
            Lb,
          );
          sinkRound(
            m,
            body,
            "bushes2",
            "Sütun boşlukları",
            posts.map((c) => ({ ...c, d: dp + 2 })),
            0,
            T2 - Lb,
          );
        }
        pocket(m, body, "nest", "Lokma yuvaları", area, T2 - foot, foot);
        sinkRound(
          m,
          body,
          "incaps",
          "Lokma cıvatası havşaları",
          fixes.map((c) => ({ ...c, d: inD + 2 })),
          0,
          inH + 1,
        );
        sinkRound(
          m,
          body,
          "taps",
          "Bağlama dişleri",
          bolts.map((c) => ({ ...c, d: bore })),
          0,
          into,
        );
        sinkRound(m, body, "dowels", "Pim delikleri", dowel(dowels), 0, DEEP);
        channels(m, body, neat(T2 + Ts + zl));
        if (!strip) runner(m, body, T2);
        slides?.lower(m, body, pocket);
        lifts?.lower(m, body);
        cast?.lower?.(m, body, dn);
        kit?.lower(m, body);
        if (o.home)
          sinkRound(
            m,
            body,
            "nests",
            "Geri itme yayı yuvaları",
            back.map((c) => ({ ...c, d: o.home.D })),
            0,
            o.home.sink,
          );
      },
    }),
    place([0, 0, z.core]),
  );
  q.add(
    platePart({
      key: "riser",
      name: "Ayak",
      mat: STEEL,
      text: holder,
      t: H,
      tolT: "±0,02",
      P: box4(-R / 2, -Y, R / 2, Y),
      holes: [...[...new Set(bolts.map((c) => c.y))].map((y) => ({ x: 0, y, d: M + 1 }))],
      notes: [
        `İki uçta merkezleme pimi delikleri Ø${dw} H7, derinlik ${DEEP}; komşu plakalarla birlikte delinecek`,
        "İki ayak birlikte taşlanacak",
      ],
      extra: (m, body) => {
        [
          [0, "dowl"],
          [H - DEEP, "dowu"],
        ].forEach(([at0, key]) =>
          sinkRound(m, body, key, "Pim delikleri", [{ x: 0, y: dowels[0].y, d: dw }], at0, DEEP),
        );
        three?.riser(m, body);
      },
    }),
    place([-(X - R / 2), 0, z.riser]),
    place([X - R / 2, 0, z.riser], [-1, 0, 0], [0, -1, 0]),
  );
  const pushers = [
    ...pinsAll.map((c) => ({ ...c, ...capOf(c.d) })),
    ...back.map((c) => ({ ...c, d: rp, hd: rp + 4, hk: 5 })),
    ...(slug && !strip ? [{ x: 0, y: 0, d: slug.d, hd: slug.d + 4, hk: 5 }] : []),
  ];
  const ejBox = box4(-E / 2, -Y, E / 2, Y);
  const stand = sup.map((c) => ({ ...c, d: o.dsup + 2 }));
  const eM = 6;
  q.add(
    platePart({
      key: "ejector1",
      name: "İtici tutucu plaka",
      mat: STEEL,
      text: holder,
      t: e1,
      P: ejBox,
      holes: [
        ...pushers.map((c) => ({
          x: c.x,
          y: c.y,
          d: neat(c.d + 0.5),
          text: `Ø${f3(c.d + 0.5)}, alttan havşa Ø${c.hd + 1} derinlik ${c.hk}`,
        })),
        ...tie.map((c) => ({ ...c, d: eM * 0.85, text: `M${eM}` })),
        ...stand,
        ...(kit?.bushes || []),
      ],
      extra: (m, body) => {
        [3, 5].forEach((h) =>
          sinkRound(
            m,
            body,
            `heads${h}`,
            "İtici başı yuvaları",
            pushers.filter((c) => c.hk === h).map((c) => ({ x: c.x, y: c.y, d: c.hd + 1 })),
            0,
            h,
          ),
        );
        lifts?.keeper(m, body);
      },
      notes: lifts?.notesKeep,
    }),
    place([0, 0, z.keep]),
  );
  q.add(
    platePart({
      key: "ejector2",
      name: "İtici plaka",
      mat: STEEL,
      text: holder,
      t: e2,
      P: ejBox,
      holes: [
        ...tie.map((c) => ({ ...c, d: eM + 1, text: `Ø${eM + 1}, alttan havşa Ø12 derinlik 7` })),
        { x: 0, y: 0, d: 13.6, text: "M16, makinenin itici çubuğu" },
        ...stand,
        ...(kit?.bushes || []),
      ],
      extra: (m, body) =>
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          tie.map((c) => ({ ...c, d: 12 })),
          0,
          7,
        ),
    }),
    place([0, 0, z.base]),
  );
  const closed = (up) => up && load; // no way through the clamping plate
  const clamp = (key, name, up) =>
    platePart({
      key,
      name,
      mat: STEEL,
      text: holder,
      t: Tc,
      tolT: "±0,02",
      P: wide,
      holes: [
        ...cap(bolts),
        ...(closed(up)
          ? []
          : up && cast
            ? [cast.front]
            : up
              ? [
                  {
                    x: 0,
                    y: 0,
                    d: hot ? INLET.d + 6 : o.shankD + 1,
                    text: hot
                      ? `Ø${INLET.d + 6}, üstten havşa Ø${ring} derinlik 5`
                      : `Ø${o.shankD + 1}, üstten havşa Ø28 derinlik 15, Ø${ring} derinlik 5`,
                  },
                ]
              : [{ x: 0, y: 0, d: 36 }, ...sup.map((c) => ({ ...c, d: 9, text: "Ø9, alttan havşa Ø15 derinlik 9" }))]),
      ],
      notes: [
        `İki merkezleme pimi deliği Ø${dw} H7, derinlik ${DEEP}`,
        ...(up && !load && !cast
          ? [`Merkezleme bileziği yuvası Ø${ring} H7; dibinde 2×M6, derinlik 10, eksenden ${ring / 2 - 10} mm`]
          : []),
        ...((!up && kit?.notesClamp) || []),
      ],
      extra: (m, body) => {
        if (!up) kit?.clamp(m, body);
        sinkRound(
          m,
          body,
          "caps",
          "Cıvata havşaları",
          bolts.map((c) => ({ ...c, d: capD + 2 })),
          up ? Tc - sunk : 0,
          sunk,
        );
        sinkRound(m, body, "dowels", "Pim delikleri", dowel(dowels), up ? 0 : Tc - DEEP, DEEP);
        if (closed(up)) return;
        if (up && cast) cast.seat(m, body);
        else if (up) {
          sinkRound(m, body, "seat", "Bilezik yuvası", [{ x: 0, y: 0, d: ring }], Tc - 5, 5);
          if (!hot) sinkRound(m, body, "head", "Burç başı yuvası", [{ x: 0, y: 0, d: 28 }], Tc - 15, 10);
          sinkRound(
            m,
            body,
            "ringtaps",
            "Bilezik dişleri",
            [-1, 1].map((i) => ({ x: 0, y: i * (ring / 2 - 10), d: 5 })),
            Tc - 17,
            12,
          );
        } else
          sinkRound(
            m,
            body,
            "supcaps",
            "Destek cıvatası havşaları",
            sup.map((c) => ({ ...c, d: 15 })),
            0,
            9,
          );
      },
    });
  q.add(clamp("clampb", "Arka bağlama plakası", false), place([0, 0, 0]));
  if (!three && !pot) q.add(clamp("clampt", "Ön bağlama plakası", true), place([0, 0, z.end - Tc]));

  // ---------- sprue bush, locating ring ----------
  const bushEnd = n === 1 ? z.zp + o.spotZ + 4 : z.zp;
  const bushL = neat(z.end - 5 - bushEnd);
  const wideAt = (x) => o.d0 + 2 * x * Math.tan((1.25 * PI) / 180);
  cast?.add(q);
  if (!load && !pot && !cast && (side || n === 1))
    q.add(
      {
        key: "sprue",
        name: `Yolluk burcu Ø${o.shankD}×${f3(bushL)}`,
        mat: STEEL,
        text: "1.2826, 54 HRC",
        std: "ISO 10072",
        build: (m) => {
          const body = m.add("body", "revolve", "Yolluk burcu", {
            sketch: m.sketch("sk", "Burç kesiti", { std: "XY", d: 0 }, [
              ...outline(
                [
                  [0, o.d0 / 2],
                  [0, 14],
                  [10, 14],
                  [10, o.shankD / 2],
                  [bushL, o.shankD / 2],
                  [bushL, wideAt(bushL) / 2],
                ].map((pt, i) => ({ id: i, p: pt })),
              ),
              axis(0, -5, bushL + 5),
            ]),
            angle: 360,
            op: "new",
          });
          if (n > 1)
            m.add("run", "extrude", "Dağıtıcı ağzı", {
              sketch: m.sketch("runsk", "Dağıtıcı taslağı", { std: o.run[0][0] === "y" ? "XZ" : "XY", d: -o.shankD }, [
                circle("c", [bushL, 0], o.run[0][4] / 2),
              ]),
              op: "cut",
              h: 2 * o.shankD,
              flip: 1,
              target: body,
            });
        },
      },
      place([0, 0, z.end - 5], [0, 0, -1], [0, 1, 0], [1, 0, 0]),
    );
  if (!o.set && !cast)
    q.add(
      {
        key: "ring",
        name: `Merkezleme bileziği Ø${ring}`,
        mat: STEEL,
        text: "C45",
        std: "ISO 10907-1",
        build: (m) => {
          const body = m.add("body", "revolve", "Merkezleme bileziği", {
            sketch: m.sketch("sk", "Bilezik kesiti", { std: "XY", d: 0 }, [
              ...outline(
                [
                  [0, hot ? INLET.d / 2 + 0.25 : three ? 15 : 11],
                  [0, ring / 2],
                  [15, ring / 2],
                  [15, hot ? INLET.d / 2 + 0.25 : 18],
                ].map((pt, i) => ({ id: i, p: pt })),
              ),
              axis(0, -5, 20),
            ]),
            angle: 360,
            op: "new",
          });
          const two = [-1, 1].map((i) => ({ y: i * (ring / 2 - 10), z: 0 }));
          across(
            m,
            body,
            "holes",
            "Cıvata delikleri",
            two.map((c) => ({ ...c, d: 7 })),
            0,
            15,
          );
          across(
            m,
            body,
            "caps",
            "Cıvata havşaları",
            two.map((c) => ({ ...c, d: 12 })),
            8,
            15,
          );
        },
      },
      upwards([0, 0, z.end - 5]),
    );
  // ---------- guides, pins, springless return ----------
  const under2 = load ? Ts : 0; // the columns pass the loading plate
  const Lp = neat(T1 + under2 + T2 - 5);
  const head = (key, name, dia, hd, hk, len, { at: places, ...more }) =>
    q.add(headed(key, name, dia, [hd, hk], len, more), ...places);
  if (!turnedPosts)
    head("post", `Kılavuz sütun Ø${dp}×${f3(Lp)}`, dp, dp + 4.5, 6, Lp - 6, {
      std: "ISO 8017",
      text: "1.7131, 60 HRC",
      at: posts.map((c) => downwards([c.x, c.y, z.top - 6])),
    });
  if (!turnedPosts)
    q.add(
      cylPart("bush", `Kılavuz burç Ø${dp}/${db}×${Lb}`, db, Lb, {
        di: dp,
        mat: STEEL,
        text: "1.7131, 60 HRC",
        std: "ISO 8018",
      }),
      ...posts.map((c) => downwards([c.x, c.y, neat(z.zp - under2)])),
    );
  [...new Set(pinsAll.map((c, i) => `${o.pins[i % o.pins.length][2]}|${c.d}`))].forEach((key, i) => {
    const [zt, w] = key.split("|").map(Number);
    const { hd, hk } = capOf(w);
    const len = neat(z.zp + zt - z.keep - hk);
    const C = pinsAll.filter((c, g) => o.pins[g % o.pins.length][2] === zt && c.d === w);
    head(`pin${i + 1}`, `İtici pim Ø${f3(w)}×${f3(len + hk)}`, w, hd, hk, len, {
      std: "ISO 6751",
      text: "Nitrürlenmiş çelik",
      at: C.map((c) => upwards([c.x, c.y, z.keep + hk])),
    });
  });
  if (!strip)
    head(
      "return",
      `Geri itme pimi Ø${rp}×${f3(z.zp - under2 - z.keep)}`,
      rp,
      rp + 4,
      5,
      neat(z.zp - under2 - z.keep - 5),
      {
        std: "ISO 6751",
        text: "Nitrürlenmiş çelik",
        at: back.map((c) => upwards([c.x, c.y, z.keep + 5])),
      },
    );
  if (o.home)
    q.add(
      cylPart("homespring", `Geri itme yayı Ø${f3(o.home.D)}×${o.home.L0}`, neat(o.home.D - 0.5), o.home.len, {
        di: neat(Math.max(o.home.rod, rp) + 0.3),
        mat: STEEL,
        text: "Yay çeliği, hafif yük",
        std: "ISO 10243",
      }),
      ...back.map((c) => upwards([c.x, c.y, z.up])),
    );
  strip?.add(q, { head, spots, size, rim, slug });
  if (slug && !strip) {
    const len = neat(z.zp - slug.h - Dr / 2 - z.keep - 5);
    q.add(
      turned({
        key: "puller",
        name: `Yolluk çekici pim Ø${slug.d}`,
        text: "Nitrürlenmiş çelik",
        tip: 1,
        notes: ["Uçta 5° ters konik ya da Z kanca taşlanacak; yolluğu erkek tarafta tutar"],
        S: [
          { L: 5, d: slug.d + 4 },
          { L: len, d: slug.d, dia: `Ø${slug.d}`, fit: "g6" },
        ],
      }),
      upwards([0, 0, z.keep]),
    );
  }
  if (sup.length) {
    q.add(
      cylPart("support", `Destek kolonu Ø${o.dsup}×${H}`, o.dsup, H, { mat: STEEL, text: "C45", di: 6.8 }),
      ...sup.map((c) => upwards([c.x, c.y, z.riser])),
    );
    q.add(capScrew("supbolt", 8, longest(Tc - 9 + 20), HEADS[8]), ...sup.map((c) => upwards([c.x, c.y, 9])));
  }
  q.add(
    cylPart("rest", "Dayama pulu Ø14×3", 14, o.rest, { mat: STEEL, text: "C45, 50 HRC", std: "Dayama" }),
    ...back.map((c) => upwards([c.x, c.y, z.riser])),
  );
  // ---------- cooling: seals and connectors ----------
  if (!o.set)
    q.add(
      cylPart("oring", `O-ring ${d + 1}×${f3(ORING)}`, od, SQUEEZE, {
        di: d + 1,
        mat: "Kauçuk",
        text: "FKM",
        std: "ISO 3601-1",
      }),
      ...cav
        .flatMap(([, cy]) =>
          [zu, zl].flatMap((zc) =>
            (zc === zu ? linesUp : lines)
              .filter((x) => cy === rows[0] || n === 4)
              .flatMap((x) => [cy + b / 2 - SQUEEZE, cy - b / 2].map((y) => [x, y, zc])),
          ),
        )
        .filter((c, i, A) => A.findIndex((e) => e.every((v, j) => Math.abs(v - c[j]) < 1e-6)) === i)
        .map(([x, y, zc]) => place([x, neat(y), neat(z.zp + zc)], [0, 1, 0], [-1, 0, 0])),
    );
  if (!o.set)
    q.add(
      nipple(d),
      ...[zu, zl].flatMap((zc) =>
        (zc === zu ? linesUp : lines).flatMap((x) => [
          place([x, Y - dn + 2, neat(z.zp + zc)], [0, 1, 0], [-1, 0, 0]),
          place([x, -Y + dn - 2, neat(z.zp + zc)], [0, -1, 0], [1, 0, 0]),
        ]),
      ),
    );
  // ---------- screws and pins ----------
  const screw = (key, dia, len, H2, L2) => {
    const same = q.parts.find((x) => x.name === `Cıvata M${dia}×${len}`);
    q.add(same || capScrew(key, dia, len, H2), ...L2);
  };
  if (strip)
    screw(
      "bolts",
      6,
      16,
      HEADS[6],
      strip.screws.map((c) => downwards([c.x, c.y, z.zp - 7])),
    );
  lifts?.add(q, {
    size,
    spots,
    screw: (key, dia, len, C) => screw(key, dia, longest(len), HEADS[dia], C),
  });
  slides?.add(q, {
    cast,
    size,
    spots,
    screw: (key, dia, len, C, h) =>
      screw(
        key,
        dia,
        longest(len),
        HEADS[dia],
        C.map((c) => downwards([c.x, c.y, neat(h)])),
      ),
  });
  hot?.add(q);
  const fasten = {
    screw: (key, dia, len, L2) =>
      screw(
        key,
        dia,
        longest(len),
        HEADS[dia],
        L2.map((c) => (c.length === 3 ? downwards(c) : c)),
      ),
  };
  load?.add(q, fasten);
  pot?.add(q, fasten);
  three?.add(q, { screw: (key, dia, len, L2) => screw(key, dia, len, HEADS[dia], L2) });
  if (!three)
    screw(
      "boltu",
      M,
      longest((pot ? o.pot.T : Tc) + (hot ? hot.end - Tc - z.top : 0) - sunk + into - 2),
      HEADS[M],
      bolts.map((c) => downwards([c.x, c.y, (pot ? pot.top : z.end) - sunk])),
    );
  screw(
    "boltl",
    M,
    longest(z.core - sunk + into - 2),
    HEADS[M],
    bolts.map((c) => upwards([c.x, c.y, sunk])),
  );
  screw(
    "boltiu",
    inM,
    longest(T1 - hu - inH - 1 + inDeep - 2),
    HEADS[inM],
    fixes.map((c) => downwards([c.x, c.y, z.top - inH - 1])),
  );
  screw(
    "boltil",
    inM,
    longest(T2 - foot - inH - 1 + inDeep - 2),
    HEADS[inM],
    fixes.map((c) => upwards([c.x, c.y, z.core + inH + 1])),
  );
  screw(
    "bolte",
    eM,
    longest(e2 - 7 + e1),
    HEADS[6],
    tie.map((c) => upwards([c.x, c.y, z.base + 7])),
  );
  kit?.add(q);
  if (!o.set && !cast)
    screw(
      "boltr",
      6,
      16,
      HEADS[6],
      [-1, 1].map((i) => downwards([0, i * (ring / 2 - 10), z.end + 3])),
    );
  q.add(
    pin("dowel", dw, DOWEL),
    ...dowels.flatMap((c) =>
      [z.riser, z.core, ...(three ? [] : [z.top]), ...(hot ? [z.end - Tc] : [])].map((h) =>
        upwards([c.x, c.y, h - DOWEL / 2]),
      ),
    ),
  );

  if (o.set) {
    const wires = lines.flatMap((x) => [zu, zl].map((zc) => [x, z.zp + zc]));
    warmModel(q, o, z, [...wires, ...(pot?.wire || [])]);
  }
  if (load) {
    // the powder lies in the cavity: this mould stands with its core above
    const turn = place([0, 0, z.end], [1, 0, 0], [0, -1, 0], [0, 0, -1]);
    q.places.forEach((c) => (c.m = under(turn, c.m).map((v) => v + 0)));
  }

  const whole = [
    "post",
    "return",
    "homespring",
    "puller",
    "support",
    "supbolt",
    "boltu",
    "boltl",
    "boltiu",
    "boltil",
    "bolte",
    "boltr",
    "dowel",
    "rest",
    "nipple",
    ...(slides?.whole || []),
    ...(lifts?.whole || []),
    ...(strip?.whole || []),
    ...(three?.whole || []),
    ...(hot?.whole || []),
    ...((load || pot)?.whole || []),
    ...(cast?.whole || []),
    ...(kit?.whole || []),
    ...(o.set ? ["heater"] : []),
    ...q.parts.map((x) => x.key).filter((x) => /^pin\d/.test(x)),
  ];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims: [
      { v: "front", k: "h", a: [-X - over, 0], b: [X + over, 0], side: -1 },
      { v: "front", k: "v", a: [-X - over, o.set ? -BOARD : 0], b: [-X - over, z.end + (o.set ? BOARD : 0)], side: -1 },
      { v: "left", k: "h", a: [-Y, 0], b: [Y, 0], side: -1 },
    ],
    notes: [
      o.set
        ? "Kalıp kapalı konumda gösterildi; düşey preste çalışır"
        : "Kalıp kapalı konumda gösterildi; açılma yönü düşey çizildi, makinede yataydır",
      ...(o.set
        ? [`Kalıp sıcaklığı fişek rezistanslarla tutulur, toplam ${f3(o.heat.power)} kW; her plakaya bir ısıl çift`]
        : []),
      ...(cast ? [cast.says] : []),
      `${cast ? "Alaşım" : o.set ? "Reçine" : "Plastik"} ${o.plastic}, çekme payı % ${f3(o.sh)}`,
      `İtme yolu ${o.travel} mm`,
      ...(lifts ? [lifts.says] : []),
      ...(strip ? ["Sıyırıcı plaka itme çubuklarına bağlıdır; itici plaka makinenin çubuğuyla geri çekilir"] : []),
      ...(slides
        ? [
            ...(o.slide.hyd
              ? [
                  `Yan maçayı hidrolik silindir çeker, yolu ${f3(o.slide.S)} mm. Sıra: kalıp en az ${f3(o.slide.open)} mm açılır, maça çekilir, parça itilir; itici geri gelir, maça girer, kalıp kapanır. Son konumlar anahtarla denetlenir; maça yerinde değilken kalıp kapanırsa kırılır`,
                  "Kalıp makineye kızaklar yatay çalışacak biçimde bağlanacak",
                ]
              : [
                  o.slide.both
                    ? `Yan maçalar iki eksende: kızak yolu ${f3(o.slide.S)} mm, eğik pim ${f3(o.slide.al)}°, takoz ${f3(o.slide.be)}°; üstte kalan kızağın ağırlığını bilyalı pimler taşır, açık kalıpta yerinden düşmediği denenecek`
                    : `Yan maça: kızak yolu ${f3(o.slide.S)} mm, eğik pim ${f3(o.slide.al)}°, takoz ${f3(o.slide.be)}°; kalıp makineye kızaklar yatay çalışacak biçimde bağlanacak`,
                ]),
          ]
        : []),
      ...(three
        ? [
            `Açılma sırası: dişi plaka ile sıyırma plakası ${o.three.S1} mm, sıyırma plakası ${o.three.S2} mm, sonra ayırma yüzeyi; kilit burçları bu sırayı tutar`,
          ]
        : []),
      ...(hot
        ? [
            `Sıcak yolluk: basınç pulları soğukta ${f3(o.hot.cold)} mm boşlukla taşlanır; kalıp ${f3(o.hot.power)} kW dağıtıcı ısıtıcısıyla ısıl çiftle denetlenir`,
          ]
        : []),
      ...(!o.set && !cast && !hot
        ? [
            `Makine memesinin deliği yolluğun ağzından (Ø${f3(o.d0)}) küçük, ucunun küre yarıçapı burcunkinden küçük olacak; yoksa yolluk burçta kalır`,
          ]
        : []),
      "Pim delikleri plakalar bir arada bağlıyken delinip raybalanacak",
      ...(kit?.says || []),
      "Bir sütun 2 mm kaçıktır; yarımlar ters takılamaz",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Göz sayısı", `${o.cast?.n || n}`],
      ["Makine", `${o.press} kN`],
      ["Kalıp yüksekliği", `${f3(z.end + (o.set ? 2 * BOARD : 0))} mm`],
      ["Çevrim", `${f3(Math.round(o.cycle * 10) / 10)} s`],
    ],
  });
  return q;
}
