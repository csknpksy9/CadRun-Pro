// Fine blanking dies ("Kalıp Araçları > Sac Metal"): part with clean cut edges over the whole thickness, holes and outline in one stroke. The
// calculation; finecutmodel.js builds the die from `out`. A V ring pressed into the strip and a counter punch under pressure hold the sheet while it
// is cut with almost no clearance. For presses with three forces: the V ring from below, the counter punch from above, the main ram.
import { need, num, roundUp, say, sel } from "./machfields";
import { CAPS, DIESCREWS, EDGE, HOLDERS, PRESSES, TOOLS, plateFor, postFor, row, stopAt } from "./diecalc";
import {
  SAMPLE,
  along,
  boxOfPts,
  gap,
  inside,
  layouts,
  moved,
  points,
  roundOf,
  toEdge,
  turnedOver,
  within,
} from "./dieshape";
import { SCREWS } from "./diecomp";
import { spread } from "./rimcut";
import { shifted } from "./trim";

const G = 9.80665;
const PI = Math.PI;
const E = 210000;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);

// V ring by thickness of the sheet: up to, distance of its tip from the cut, its height (Machinery's Handbook 31, Table 9, p. 1415, in mm)
const ONE = [
  [1.6, 1, 0.3],
  [2.5, 1.4, 0.4],
  [3.2, 2.1, 0.6],
  [4, 2.5, 0.7],
  [4.5, 2.8, 0.8],
];
// Thicker sheet has a second one in the die ring; there with the same sizes
const BOTH = [
  [5, 2.5, 0.5],
  [6.3, 3, 0.7],
  [8, 3.5, 0.8],
];
export const ringOf = (S) => {
  const both = S > 4.5;
  const [, A, h] = row(both ? BOTH : ONE, S);
  return { A, h, both };
};
// Factor of the V ring's force by tensile strength (the same, p. 1416: 2.4 to 4.4 for 193 to 779 MPa)
export const pressOf = (Rm) => 2.4 + (2 * (Math.min(779, Math.max(193, Rm)) - 193)) / (779 - 193);
// Corners sharper than 20° between the pieces of a loop: they tear when fine blanked
export function sharp(loop) {
  const P = points(loop, 1);
  const n = P.length;
  let c = 0;
  if (loop.length < 2) return 0;
  for (let i = 0; i < n; i++) {
    const [a, b, d] = [P.at(i - 1), P[i], P[(i + 1) % n]];
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - b[1], d[0] - b[0]);
    const turn = Math.abs(((t + 3 * PI) % (2 * PI)) - PI);
    if (turn > 1) c += 1; // an arc in steps of 1 mm turns less, unless it is smaller than 1 mm
  }
  return c;
}
// n places on a closed line, evenly along it
export function evenly(P, n, from = 0) {
  const L = P.map((p, i) => Math.hypot(P[(i + 1) % P.length][0] - p[0], P[(i + 1) % P.length][1] - p[1]));
  const all = L.reduce((a, b) => a + b, 0);
  return Array.from({ length: n }, (_, k) => {
    let s = (all * (k + from)) / n;
    let i = 0;
    while (i < L.length - 1 && s > L[i]) s -= L[i++];
    const [a, b] = [P[i], P[(i + 1) % P.length]];
    const t = L[i] ? s / L[i] : 0;
    return [+(a[0] + (b[0] - a[0]) * t).toFixed(2), +(a[1] + (b[1] - a[1]) * t).toFixed(2)];
  });
}
const LEN = [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 140, 160, 180, 200];

export const FINEDIES = {
  finecut: {
    label: "Hassas Kesme Kalıbı",
    group: "kalip",
    icon: "Stamp",
    src: "Ringzacke ölçüleri, kesme ve baskı kuvveti: Machinery's Handbook 31, s. 1415-1416; kesme boşluğu ve ikinci ringzacke sınırı: Int. J. Adv. Manuf. Technol. (2022), s00170-022-10345-6; karşı kuvvet, sıyırma, köprü payı ve en az et yaygın tasarım değerleridir",
    note: "Kenarı bütün kalınlıkta düz ve parlak çıkan parçalar için. Ringzacke (V dişi) sacı kesme çizgisinin dışından, karşı zımba içeriden sıkar; boşluk çok küçüktür. Delikler ve çevre aynı vuruşta kesilir. Üç etkili hassas kesme presi ister: baskı pistonu alttan, karşı piston üstten çalışır.",
    inputs: [
      { k: "part", l: "Kesilecek parça", t: "part", d: SAMPLE },
      num("S", "Sac kalınlığı", "mm", 3),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      { k: "flip", l: "Parçayı ters çevir (çapak öbür yüze)", t: "bool", d: 0 },
      sel("lay", "Banda yerleştirme", "auto", [
        ["auto", "En az fire"],
        ["own", "Açıyı ben vereceğim"],
      ]),
      num("th", "Yerleştirme açısı", "°", 0, { when: (v) => v.lay === "own" }),
      num("pc", "Bir yandaki kesme boşluğu", "% kalınlık", 0.5),
      num("kc", "Karşı kuvvet, kesme kuvvetinin yüzdesi", "%", 20),
      num("es", "Parçanın esneme payı", "mm", 0.01),
      sel(
        "tool",
        "Zımba ve dişi çeliği",
        "3343",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.2),
    ],
    run(v) {
      const { S, Rm } = v;
      need(v.part?.loops?.length, "Önce kesilecek parçayı modelden okuyun");
      need(S >= 1 && S <= 8, "Sac kalınlığı 1 ile 8 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.pc >= 0.2 && v.pc <= 2, "Hassas kesmede boşluk kalınlığın %0,2 ile %2'si arasında olmalı");
      need(v.kc >= 5 && v.kc <= 60, "Karşı kuvvet kesme kuvvetinin %5 ile %60'ı arasında olmalı");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      const warn = [];
      const pass = (x) => x === true;
      const part = +v.flip ? turnedOver(v.part) : v.part;
      const ring = ringOf(S);
      // ---------- strip: room for the V ring on every side ----------
      const room = ring.A + ring.h + 1;
      const margins = () => [Math.max(2 * S, room), Math.max(1.5 * S, room)];
      const all = layouts(part, S, margins);
      const lay = v.lay === "own" ? layouts(part, S, margins, [v.th % 360])[0] : all[0];
      const { th, step, B, web } = lay;
      const at = (loop) => moved(loop, th, lay.o);
      const outer = at(part.loops[0]);
      const P = points(outer, 6);
      const b = boxOfPts(P);
      const O = { ...along(outer), ...inside(outer) };
      const H = part.loops.slice(1).map((q) => {
        const loop = at(q);
        const Q = points(loop, 8);
        const k = boxOfPts(Q);
        const R = roundOf(loop);
        return { loop, P: Q, round: R, ...along(loop), ...inside(loop), w: R?.d || Math.min(k[2] - k[0], k[3] - k[1]) };
      });
      const reach = (d) => {
        const l = shifted(points(outer, 1.5), d);
        need(l, "Parçanın çevresi ötelenemedi; çevre çok dar ya da girintili");
        return l;
      };
      const wall = H.length
        ? Math.min(
            ...H.map((h) => Math.min(...h.P.map((p) => toEdge(p, P)))),
            ...H.flatMap((h, i) => H.slice(i + 1).map((q) => gap(h.P, q.P))),
          )
        : null;
      const least = 0.7 * S;
      // ---------- forces ----------
      const Sp = (v.pc / 100) * S;
      const Fo = 0.9 * O.L * S * Rm;
      H.forEach((h) => (h.F = 0.9 * h.L * S * Rm));
      const Fh = H.reduce((s, h) => s + h.F, 0);
      const F = Fo + Fh;
      const Lr = along(reach(ring.A)).L;
      const f = pressOf(Rm);
      const Fr = f * Lr * ring.h * Rm;
      const Fs = 0.12 * F; // to strip the web off the punch
      const net = O.A - H.reduce((s, h) => s + h.A, 0);
      const Fg = (v.kc / 100) * F;
      const pg = Fg / net;
      const sum = v.eks * (F + Fr + Fg);
      const press = PRESSES.find((q) => q * 1000 >= sum);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const cop = [0, 1].map((i) => (Fo * O.c[i] + H.reduce((s, h) => s + h.F * h.c[i], 0)) / F);
      const way = neat(S + 0.2); // of the V ring plate and of the counter punch
      // ---------- pins of the strip, standing in the V ring plate ----------
      const rs = Math.min(3, lay.w * 0.15, lay.h * 0.2);
      const q0 = stopAt(P, rs);
      need(q0, "Bant dayaması parçanın açıklığına sığmıyor");
      const stop = { x: +(q0.x + step).toFixed(3), y: +q0.y.toFixed(3), r: rs };
      const rg = 3;
      const guides = [-1, 1].flatMap((i) =>
        [-1, 1].map((j) => ({
          x: +(j * Math.max(rg + 1, lay.w * 0.3)).toFixed(2),
          y: +(i * (B / 2 + rg + 0.1)).toFixed(2),
          r: rg,
        })),
      );
      // ---------- pressure pins below the V ring plate, all around the punch ----------
      let base = null;
      for (const d of [8, 10, 12, 16, 20, 25]) {
        const l = points(reach(d / 2 + 3), 2);
        const U = along(reach(d / 2 + 3)).L;
        const n = Math.max(4, Math.ceil(Fr / ((400 * PI * d * d) / 4)));
        if (n * (d + 4) > U) continue;
        // clear of the pins of the strip that stand in the same plate
        const own = Array.from({ length: 12 }, (_, i) => evenly(l, n, i / 12)).find((L) =>
          L.every((p) => [stop, ...guides].every((q) => Math.hypot(p[0] - q.x, p[1] - q.y) >= q.r + d / 2 + 1.5)),
        );
        if (!own) continue;
        base = { d, n, spots: own, p: Fr / ((n * PI * d * d) / 4) };
        break;
      }
      need(base, "Baskı pimleri parçanın çevresine sığmıyor; parça bu kalınlık için çok küçük");
      // ---------- counter punch and its pins ----------
      const clear = (d) => (p) => H.every((h) => !within(p, h.P) && toEdge(p, h.P) >= d / 2 + (h.round ? 3 : 1.5)); // clear of the heads of the punches
      let kick = null;
      for (const d of [20, 16, 12, 10, 8, 6, 5, 4]) {
        const spots = spread(P, 12, d / 2 + 0.5, 1.6 * d, clear(d));
        if (spots.length < 2) continue;
        const n = Math.max(Math.min(3, spots.length), Math.ceil(Fg / ((400 * PI * d * d) / 4)));
        const p = Fg / ((Math.min(n, spots.length) * PI * d * d) / 4);
        if (!kick || p < kick.p) kick = { d, spots: spots.slice(0, n), p };
        if (p <= 400) break;
      }
      need(kick, "Karşı zımbanın pimlerine yer kalmıyor; delikler parçayı dolduruyor");
      // ---------- plates ----------
      const reachX = Math.max(-b[0], b[2], stop.x + stop.r, ...base.spots.map((p) => Math.abs(p[0]) + base.d / 2));
      const reachY = Math.max(-b[1], b[3], B / 2 + 2 * rg, ...base.spots.map((p) => Math.abs(p[1]) + base.d / 2));
      let ds = row(DIESCREWS, 2 * Math.max(reachX, reachY) + 40)[1];
      if (ds < 8) ds = 8;
      const [capD] = CAPS[ds];
      const screw = SCREWS[ds <= 8 ? 0 : ds <= 10 ? 1 : 2];
      // screws in the corners, shoulder screws of the V ring plate beside them
      const [X, Y] = [reachX, reachY].map((c) => roundUp(c + capD / 2 + 4 + EDGE, 5));
      const four = [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (X - EDGE), y: j * (Y - EDGE) })));
      const beside = EDGE + capD / 2 + screw[2] / 2 + 3;
      const hang = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (X - EDGE), j * (Y - beside)]));
      need(
        Y - beside > screw[2] / 2 + 6,
        "Sıyırıcı plakanın dayamalı cıvataları sığmıyor; parça bu kalıp için çok küçük",
      );
      const pocket = neat(5 + way + 0.3); // shoulder of the counter punch and its way
      const h = plateFor(Math.max(22, Math.cbrt(F / G), pocket + S + 10, 2.2 * ds + 1), "Dişi halka", warn);
      const tg = plateFor(Math.max(18, Math.cbrt(Fr / G), 1.5 * screw[1] + 6), "Baskı plakası (ringzackeli)", warn);
      const a1 = Math.max(22, roundUp(2.2 * ds + 2, 1));
      const a = HOLDERS.find((q) => q >= Math.max(18, 1.5 * ds, h / 3)) || HOLDERS.at(-1);
      const tb = 12;
      const t1 = plateFor(Math.max(33, screw[3] + way + 14, 1.5 * ds + 10), "Kalıp altlığı", warn);
      const t2 = plateFor(Math.max(33, CAPS[ds][1] + 14), "Kalıp üstlüğü", warn);
      const free = 2; // between the holder and the V ring plate when the die is shut
      const z = {};
      z.plate = neat(t1 + a1 + free);
      z.sheet = neat(z.plate + tg);
      z.ring = neat(z.sheet + S); // cutting edges of punch and die ring, in one plane when shut
      z.house = neat(z.ring + h);
      z.back = neat(z.house + a);
      z.top = neat(z.back + tb);
      z.end = neat(z.top + t2);
      const Hp = neat(z.ring - t1); // of the punch
      const under = neat(a1 + free + way);
      const span = [screw[3] + way + 2, t1 - 6];
      const sl = LEN.map((L) => [L, neat(t1 + under - L)])
        .filter(([, q]) => q >= span[0] && q <= span[1])
        .at(-1) || [neat(t1 + under - span[1]), span[1]];
      // ---------- piercing punches and the pins that push their slugs back out ----------
      const long = neat(h + a);
      const punches = H.map((q) => {
        const d = q.round ? q.round.d + v.es : null;
        const A = d ? (PI * d * d) / 4 : q.A;
        const I = d ? (PI * d ** 4) / 64 : q.I;
        const l = t1; // of the slug pin where it is free: in the lower shoe; above, the punch guides it
        return {
          loop: q.loop,
          c: q.round?.c || q.c,
          d,
          sh: d ? (d >= 6 ? d : [5, 6, 8].find((x) => x >= d + 1.5)) : null,
          w: q.w,
          tip: q.F / A,
          nb: (2 * PI * PI * E * I) / (h * h) / q.F,
          slug: (PI * PI * E * I) / (l * l) / (0.12 * q.F),
        };
      });
      const tip = punches.length ? Math.max(...punches.map((p) => p.tip)) : 0;
      const nb = punches.length ? Math.min(...punches.map((p) => p.nb)) : Infinity;
      const nslug = punches.length ? Math.min(...punches.map((p) => p.slug)) : Infinity;
      const small = punches.filter((p) => p.w < 0.7 * S);
      const corners = part.loops.reduce((s, l) => s + sharp(l), 0);
      const post = postFor(4 * X * Y);

      if (part.bends)
        warn.push(`Parçada ${part.bends} büküm var. Bu kalıp açınımı keser; büküm için ayrı kalıp gerekir`);
      if (corners)
        warn.push(
          `Parçada ${corners} keskin köşe var. Hassas kesmede köşe yırtılır ve zımba kırılır; köşeleri en az ${f2(Math.max(0.5, 0.2 * S))} mm yuvarlatın`,
        );
      if (Rm > 779)
        warn.push(
          `Çekme dayanımı ${say(Rm)} MPa. Kaynaktaki değerler 779 MPa'da biter; malzemeyi yumuşatma tavından geçirin`,
        );
      if (small.length) warn.push(`Kalınlığın 0,7 katından dar ${small.length} delik var; zımba kırılabilir`);
      if (wall != null && wall < least)
        warn.push(`Zımbada en ince et ${f2(wall)} mm; en az ${f2(least)} mm (0,7·S) önerilir`);
      if (tip > 1500) warn.push(`Delme zımbası ucunda basınç ${say(tip)} MPa; 1500 MPa üstünde zımba ezilir`);
      if (kick.p > 600) warn.push(`Karşı pimlerde basınç ${say(kick.p)} MPa; karşı kuvvet yüzdesini düşürün`);

      const strip = {
        lay,
        N: 0,
        both: true,
        at: { outer: part.loops[0], holes: part.loops.slice(1).map((loop) => ({ loop, st: 0 })) },
        stop: { ...stop, rs, rh: rs },
        guides,
        side: null,
        xm: 0,
        pilots: [],
        LP: 2 * X,
        WP: 2 * Y,
        cop,
      };
      return {
        warn,
        strip,
        out: {
          S,
          B,
          step,
          web,
          use: lay.use,
          outer,
          vee: ring,
          punches,
          stop,
          guides,
          base,
          kick,
          X,
          Y,
          ds,
          CAP: CAPS[ds],
          four,
          hang,
          screw,
          sl,
          way,
          pocket,
          h,
          hl: neat(h - pocket),
          tg,
          a1,
          a,
          tb,
          t1,
          t2,
          free,
          Hp,
          long,
          z,
          Sp,
          es: v.es,
          cop,
          tool: TOOLS[v.tool],
          post,
          F,
          Fr,
          Fg,
          press,
        },
        rows: [
          ["Bant genişliği", B, "mm"],
          ["Adım", step, "mm"],
          [
            "Köprü / kenar payı",
            `${f2(web)} / ${f2(lay.edge)}`,
            `mm (ringzacke için en az ${f2(room)})`,
            pass(web >= room && lay.edge >= room - 1e-6),
          ],
          ["Malzemeden yararlanma", lay.use * 100, "%"],
          ["Kesme kuvveti", F / 1000, "kN"],
          ["Ringzacke baskı kuvveti", Fr / 1000, `kN (sıyırma için en az ${say(Fs / 1000)})`, pass(Fr >= Fs)],
          ["Karşı kuvvet", Fg / 1000, `kN ; parçada ${say(pg)} MPa`],
          ["Seçilen pres", press, `kN, üç etkili (gereken ${say(sum / 1000)} kN)`],
          ["Kesme boşluğu, bir yan", Sp, `mm (kalınlığın %${f2(v.pc)} kadarı)`],
          [
            "Ringzacke",
            `${f2(ring.h)} yüksek, kesmeden ${f2(ring.A)}`,
            `mm, 90° ; ${ring.both ? "baskı plakasında ve dişi halkada" : "baskı plakasında"}`,
          ],
          ...(punches.length
            ? [
                ["Zımbada en ince et", wall, `mm (en az ${f2(least)})`, pass(wall >= least)],
                ["En dar delik / sac kalınlığı", Math.min(...punches.map((p) => p.w)) / S, "en az 0,7", !small.length],
                ["Delme zımbası ucunda basınç", tip, "MPa (en çok 1500)", pass(tip <= 1500)],
                ["Delme zımbasında burkulma emniyeti", nb, "en az 1,78", pass(nb >= 1.78)],
                ["Pul çıkarma piminde burkulma emniyeti", nslug, "en az 1,78", pass(nslug >= 1.78)],
              ]
            : []),
          ["Baskı pimleri", `${base.n} × Ø${base.d}`, `${say(base.p)} MPa (en çok 400)`, pass(base.p <= 400.5)],
          ["Karşı pimler", `${kick.spots.length} × Ø${kick.d}`, `${say(kick.p)} MPa (en çok 600)`, pass(kick.p <= 600)],
          ["Keskin köşe", corners, "olmamalı", corners === 0],
          ["Basınç merkezi, kalıp ortasından", `${f2(cop[0])} ; ${f2(cop[1])}`, "mm"],
          ["Baskı ve karşı piston yolu", way, "mm"],
          ["Kapalı kalıp yüksekliği", z.end, "mm"],
          ["Plakalar", `${2 * X} × ${2 * Y}`, "mm"],
          ["1 m banttan", Math.floor(1000 / step), "parça"],
        ],
        steps: [
          ["Kesme boşluğu", "Sp = %·S", `${f3(Sp)} mm`],
          [
            "Kesme kuvveti",
            "P = 0,9·(U çevre + ΣU delik)·S·Rm",
            `${say(Fo / 1000)} + ${say(Fh / 1000)} = ${say(F / 1000)} kN`,
          ],
          ["Ringzacke katsayısı", "f = 2,4 … 4,4 (193 … 779 MPa)", f2(f)],
          ["Ringzacke kuvveti", "Pr = f·L·h·Rm", `${f2(f)}·${say(Lr)}·${f2(ring.h)}·${say(Rm)} = ${say(Fr / 1000)} kN`],
          ["Karşı kuvvet", "Pg = %·P", `${say(Fg / 1000)} kN`],
          ["Sıyırma", "Ps = 0,12·P", `${say(Fs / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(P + Pr + Pg)`, `${say(sum / 1000)} kN`],
          ["Dişi halka ölçüsü (çevre)", "Parça − esneme payı", `−${f3(v.es)} mm`],
          ["Zımba ölçüsü (çevre)", "Dişi − 2·Sp", `−${f3(v.es + 2 * Sp)} mm`],
          ["Delme zımbası ölçüsü", "Delik + esneme payı", `+${f3(v.es)} mm`],
          ["Zımbadaki delik ölçüsü", "Delme zımbası + 2·Sp", `+${f3(v.es + 2 * Sp)} mm`],
          [
            "Dişi halka kalınlığı",
            "h = ∛P (kg), en az karşı zımba yuvası + S + 10",
            `${say(Math.cbrt(F / G))} → ${h} mm`,
          ],
        ],
        table: {
          head: ["Açı °", "Adım mm", "Bant mm", "Yararlanma %"],
          rows: [lay, ...all.filter((q) => q !== lay)]
            .slice(0, 10)
            .map((q) => [String(q.th), f2(q.step), f2(q.B), f2(q.use * 100)]),
        },
      };
    },
  },
};
