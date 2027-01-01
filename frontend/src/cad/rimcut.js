// Trimming die for the flat rim of drawn parts ("Kalıp Araçları > Sac Metal"): the calculation; rimcutmodel.js builds the die from `out`.
// The part hangs with its bowl in the lower punch, its rim lies on it. The die ring comes down with the ram and cuts the uneven edge off;
// the ejector inside it holds the rim down before. Rubber springs drive the ejector and the stripper that lifts the scrap ring.
import { need, num, roundUp, say, sel } from "./machfields";
import { CAPS, DIESCREWS, EDGE, PRESSES, PULL, SHANKS, TOOLS, clearance, plateFor, postFor, row } from "./diecalc";
import { BULGE, RUBBER, RUBBER_MOST, SCREWS, pushOf, wallOf } from "./diecomp";
import { trimFlange } from "./diedraw";
import { areaOf, circular, round } from "./forge";
import { shifted } from "./trim";
import { along, boxOfPts, circleLoop, points, toEdge, within } from "./dieshape";

const G = 9.80665;
const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
export const FOOT = 8; // height of the foot of the lower punch
export const BROW = 5; // how far the shoulder of the ejector stands out
export const SHOULDER = 6; // and its height
const PEN = 0.5; // how far the ring goes beyond the sheet

// A bowl Ø60 with sloping corners in a rim Ø100, 1.5 mm: half section [r, z]
const BOWL = [
  [0, -25],
  [27, -25],
  [31.5, -20.5],
  [31.5, -6],
  [36, -1.5],
  [50, -1.5],
  [50, 0],
  [35.379, 0],
  [30, -5.379],
  [30, -19.879],
  [26.379, -23.5],
  [0, -23.5],
];
const turn = (r) => Array.from({ length: 72 }, (_, i) => [r * Math.cos((i * PI) / 36), r * Math.sin((i * PI) / 36)]);
export const BOWLSAMPLE = {
  name: "Örnek flanşlı kap",
  rim: true,
  outline: [...turn(50)],
  wells: [turn(36)],
  holes: [],
  S: 1.5,
  depth: 25,
  V: 17000,
  prof: BOWL,
};

// few: one or three will do, else at least four. Rubber springs that together push with F while they are pressed by `way` more: the cheapest that `fits(D)` allows, { D, d, L0, pre, n, one }
export function springs(F, way, fits, longest = 100, few = false) {
  let best = null;
  for (const [D, d, Ls] of RUBBER) {
    const most = fits(D);
    for (const L0 of Ls.filter((l) => l <= longest)) {
      const pre = Math.max(1, 0.05 * L0);
      const s = (pre + way) / L0;
      if (s > RUBBER_MOST) continue;
      const one = pushOf(D, d, s);
      const ask = Math.ceil(F / one);
      const n = few && ask < 2 ? 1 : Math.max(few ? 3 : 4, ask);
      if (n > most) continue;
      const cost = n * (D * D * (L0 + 30) + 6e4); // every spring also wants its hole and its screw
      if (!best || cost < best.cost) best = { cost, D, d, L0, pre: neat(pre), n, one };
    }
  }
  return best;
}
// n places inside an outline, at least `edge` from it and `gap` from one another, as far apart as they get
export function spread(P, n, edge, gap, ok = () => true) {
  const b = boxOfPts(P);
  const g = Math.max(1, Math.max(b[2] - b[0], b[3] - b[1]) / 60);
  const C = [];
  for (let x = b[0] + g / 2; x < b[2]; x += g)
    for (let y = b[1] + g / 2; y < b[3]; y += g)
      if (within([x, y], P) && toEdge([x, y], P) >= edge && ok([x, y])) C.push([+x.toFixed(2), +y.toFixed(2)]);
  if (!C.length) return [];
  const m = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const far = (p, L) => Math.min(...L.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
  const one = n > 1 ? 1 : -1; // a single place lies in the middle
  const L = [C.reduce((a, p) => (one * far(p, [m]) > one * far(a, [m]) + 1e-6 ? p : a))];
  while (L.length < n) {
    const q = C.reduce((a, p) => (far(p, L) > far(a, L) + 1e-6 ? p : a));
    if (far(q, L) < gap) break;
    L.push(q);
  }
  return L;
}

export const RIMDIES = {
  rimcut: {
    label: "Flanş Kesme Kalıbı",
    group: "kalip",
    icon: "Scissors",
    // Source: Kesme kuvveti, boşluğu ve sıyırma: S. Ataşimşek, Sac Kalıpları (1977), 1. ve 7. bölüm; flanştaki kesme payı aynı kaynağın çekme bölümü; lastik yay kuvveti Gent bağıntısı, boyutları ISO 10069-1; çakıda en az et, itici kuvveti ve pay halkasının en az eni yaygın tasarım değerleri
    note: "Çekilen parçanın flanşında kalan düzensiz kenarı ölçüsüne keser. Parça gövdesiyle alt çakının yuvasına oturur; üstten inen dişi halka payı keser, halkanın içindeki itici flanşı önce bastırır, sonra parçayı halkadan çıkarır. Pay halkasını lastik yaylı sıyırıcı yukarı kaldırır.",
    inputs: [
      { k: "part", l: "Flanşı kesilecek parça", t: "part", d: BOWLSAMPLE },
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      num("w", "Kesilecek pay, bir yanda (0: hesapla)", "mm", 0),
      sel("gapby", "Kesme boşluğu", "clean", [
        ["clean", "Temiz kenar (c = 0,005)"],
        ["life", "Uzun kalıp ömrü (c = 0,01)"],
      ]),
      num("es", "Parçanın esneme payı", "mm", 0.015),
      sel(
        "tool",
        "Çakı ve dişi çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
    ],
    run(v) {
      const p = v.part;
      need(p?.rim && p.outline?.length, "Önce flanşı kesilecek parçayı modelden okuyun");
      const { S } = p;
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(p.depth <= 160, "Parçanın derinliği 160 mm'yi aşıyor; bu kalıp tipi için çok derin");
      const warn = [];
      const tau = 0.8 * v.Rm;
      const b0 = boxOfPts(p.outline);
      const mid = [neat((b0[0] + b0[2]) / 2), neat((b0[1] + b0[3]) / 2)];
      const here = (P) => P.map((c) => [c[0] - mid[0], c[1] - mid[1]]);
      const P = here(p.outline);
      const wells = p.wells.map(here);
      const [wx, wy] = [b0[2] - b0[0], b0[3] - b0[1]];
      const disc = circular(P);
      const edge = (d) => {
        if (disc) return circleLoop(disc.c.map(neat), neat(2 * (disc.r + d)));
        const l = shifted(P, d);
        need(l, "Flanşın çevresi ötelenemedi; çevre çok dar ya da girintili");
        return l;
      };
      const around = disc ? 2 * PI * disc.r : round(P);
      // ---------- the ring that is cut off ----------
      const body = Math.max(...wells.map((W) => Math.sqrt((4 * Math.abs(areaOf(W))) / PI)));
      const dfl = Math.sqrt((4 * Math.abs(areaOf(P))) / PI);
      const tight = Math.max(3, 2 * S);
      need(v.w >= 0, "Kesilecek pay sıfırdan küçük olamaz");
      const w = v.w || roundUp(Math.max(tight, trimFlange(dfl, dfl / Math.max(1, dfl / body)) / 2), 0.5);
      if (w < tight)
        warn.push(
          `Kesilecek pay ${f2(w)} mm; ${f2(tight)} mm'den dar halka kesilirken bükülür ve kenar bozuk çıkar. Açınımı büyütün`,
        );
      // ---------- forces ----------
      const Sp = clearance(S, tau, v.gapby === "life" ? 0.01 : 0.005);
      const F = around * S * tau;
      const [, k1] = row(PULL, S);
      const Fs = k1 * F;
      const Fk = 0.06 * F;
      const way = neat(S + PEN + 0.5); // of the stripper and of the ejector
      // ---------- lower punch ----------
      const apart = Math.min(...wells.flatMap((W) => W.map((c) => toEdge(c, P))));
      const wall = apart - Sp - v.es / 2;
      const least = wallOf(S);
      if (wall < least)
        warn.push(
          `Çakıda en ince et ${f2(wall)} mm; bu kalınlıkta en az ${f2(least)} mm önerilir. Flanş bu kalıp için dar, çakı çatlayabilir`,
        );
      const Aw = Math.abs(areaOf(P)) - wells.reduce((s, W) => s + Math.abs(areaOf(W)), 0);
      const crush = F / Aw;
      // ---------- stripper: springs on a line around the punch ----------
      const line = (D) => {
        const e = w + 3 + (D * BULGE) / 2;
        return [wx / 2 + e, wy / 2 + e];
      };
      const many = (D) => {
        const [x, y] = line(D);
        const step = D * BULGE + 4;
        return 2 * (Math.floor((2 * x) / step) + Math.floor((2 * y) / step));
      };
      const pad = springs(Fs, way, (D) => many(D));
      need(
        pad,
        "Pay halkasını sıyıracak lastik yaylar çakının çevresine sığmıyor; bu sac kalınlığı için parça çok küçük",
      );
      const wide = pad.D * BULGE;
      const [xc, yc] = line(pad.D).map((c) => roundUp(c, 0.5));
      const step = wide + 4;
      const most = [Math.floor((2 * xc) / step), Math.floor((2 * yc) / step)]; // gaps on a long and on a short side
      const n = [1, 1];
      while (2 * (n[0] + n[1]) < pad.n) {
        const i = n[1] >= most[1] || (n[0] < most[0] && xc / n[0] >= yc / n[1]) ? 0 : 1;
        n[i] += 1;
      }
      const spots = [
        ...Array.from({ length: n[0] }, (_, i) => -xc + (2 * xc * i) / n[0]).flatMap((x) => [
          [x, -yc],
          [-x, yc],
        ]),
        ...Array.from({ length: n[1] }, (_, i) => -yc + (2 * yc * i) / n[1]).flatMap((y) => [
          [xc, y],
          [-xc, -y],
        ]),
      ].map((c) => c.map((q) => +q.toFixed(2)));
      const screw = SCREWS.filter((q) => q[0] < pad.d).at(-1);
      const ts = plateFor(Math.max(16, Math.cbrt(Fs / G), 1.5 * screw[1] + 5), "Sıyırıcı plaka", warn);
      const len = neat(pad.L0 - pad.pre - way); // of the springs when the die is shut
      let ds = row(DIESCREWS, 2 * Math.max(xc, yc) + wide)[1];
      if (ds < 8) ds = 8;
      const [capD] = CAPS[ds];
      const off = (wide / 2 + capD / 2 + 3) / Math.SQRT2;
      const [X, Y] = [xc + off + EDGE, yc + off + EDGE].map((c) => roundUp(c, 5));
      const four = [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (X - EDGE), y: j * (Y - EDGE) })));
      const a1 = Math.max(22, roundUp(2.2 * ds + 2, 1)); // plate that holds the foot of the punch
      // punch: deep enough for the bowl and for the springs that stand beside it
      const low = p.depth - S + 12;
      let hp = roundUp(Math.max(low, a1 + FOOT), 1);
      const lift = () => neat(hp + 0.5 - ts - (pad.L0 - pad.pre) - a1); // of blocks under the springs
      if (lift() < 0) hp = neat(hp - lift());
      else if (lift() > 0 && lift() < 6) hp = neat(hp + 6 - lift()); // no slices
      const riser = lift();
      // ---------- ring and ejector ----------
      const pocket = neat(SHOULDER + way + 0.2);
      const h = plateFor(
        Math.max(16, Math.cbrt(F / G), pocket + Math.max(10, S + 6), 2.2 * ds + 1),
        "Dişi halka",
        warn,
      );
      const hl = neat(h - pocket);
      const nose = edge(-0.05 - v.es / 2);
      const inner = points(nose, 3);
      const kick = springs(Fk, way, (D) => spread(inner, 24, D / 2 + 1, D * BULGE + 4).length, 63, true);
      need(kick, "Parçayı itecek lastik yaylar halkanın içine sığmıyor; parça bu sac kalınlığı için çok küçük");
      const kicks = spread(inner, kick.n, kick.D / 2 + 1, kick.D * BULGE + 4);
      const th = Math.floor(kick.L0 - kick.pre - way - 0.2); // plate that houses them
      const klen = neat(th + 0.2);
      const kF = kicks.length * pushOf(kick.D, kick.d, 1 - klen / kick.L0);
      const sF = spots.length * pad.one;
      // ---------- press and set ----------
      const need1 = v.eks * (F + sF + kF);
      const press = PRESSES.find((q) => q * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const tb = 10;
      const [, , hd, hk] = screw;
      const t1 = plateFor(Math.max(28, hk + way + 14, 1.5 * ds + 10), "Kalıp altlığı", warn);
      const t2 = plateFor(Math.max(28, CAPS[ds][1] + 12), "Kalıp üstlüğü", warn);
      // shoulder screws: a stock length whose head rests inside the lower shoe
      const under = neat(a1 + riser + pad.L0 - pad.pre);
      const room = [hk + way + 2, t1 - 6];
      const sl = [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 140, 160, 180, 200]
        .map((L) => [L, neat(t1 + under - L)])
        .filter(([, q]) => q >= room[0] && q <= room[1])
        .at(-1) || [neat(t1 + under - room[1]), room[1]];
      const z = {};
      z.punch = t1 + hp; // top of the lower punch
      z.ring = neat(z.punch - PEN);
      z.house = neat(z.ring + h);
      z.back = neat(z.house + th);
      z.top = neat(z.back + tb);
      z.end = neat(z.top + t2);
      z.strip = neat(z.punch - PEN - S - ts); // underside of the stripper, pressed down
      const stroke = p.depth + 15;
      const post = postFor(4 * X * Y);
      const cop = along(edge(0)).c;
      const scrap = (around * w * S * (v.rho || 7.85)) / 1e3;
      const pass = (x) => x === true;
      const seen = (l) => points(l, 6);
      const box = (q, r) => [
        [-q, -r],
        [q, -r],
        [q, r],
        [-q, r],
      ];
      return {
        warn,
        figure: {
          title: "Alt yarı, üstten",
          label: "Flanş kesme kalıbının yerleşimi",
          polys: [
            [box(X, Y), "a"],
            [seen(edge(w)), "s"],
            [seen(edge(0)), "w"],
            ...wells.map((W) => [W, "n"]),
            ...spots.map((c) => [seen(circleLoop(c, pad.D)), "e"]),
          ],
          key: [
            ["s", "Kesilen pay"],
            ["w", "Flanş, altında çakı"],
            ["n", "Gövdenin yuvası"],
            ["e", "Lastik yaylar"],
            ["a", "Sıyırıcı"],
          ],
        },
        out: {
          part: p,
          name: p.name,
          S,
          depth: p.depth,
          mid,
          outline: edge(0),
          wells,
          size: [wx, wy],
          blade: edge(-(v.es / 2 + Sp)),
          foot: edge(4),
          bed: edge(4.3),
          open: edge(0.1),
          die: edge(-v.es / 2),
          nose,
          brow: edge(BROW),
          shelf: edge(BROW + 0.3),
          blank: edge(w),
          w,
          Sp,
          es: v.es,
          wall,
          way,
          X,
          Y,
          four,
          ds,
          CAP: CAPS[ds],
          pad: { ...pad, len, screw, spots },
          riser,
          sl,
          ts,
          a1,
          hp,
          h,
          hl,
          pocket,
          kick: { ...kick, len: klen, kicks },
          th,
          tb,
          t1,
          t2,
          z,
          post,
          shank,
          cop,
          stroke,
          shut: z.end,
          tool: TOOLS[v.tool],
          press,
          F,
        },
        rows: [
          ["Flanş", `${f2(wx)}×${f2(wy)}×${f2(S)}`, "mm"],
          ["Kesilen pay, bir yanda", w, `mm (en az ${f2(tight)})`, pass(w >= tight)],
          ["Kesilen çevre", around, "mm"],
          ["Kesme kuvveti", F / 1000, "kN"],
          ["Payı sıyırma kuvveti", Fs / 1000, `kN ; yaylar ${say(sF / 1000)} kN`, pass(sF >= Fs)],
          ["Parçayı itme kuvveti", Fk / 1000, `kN ; yaylar ${say(kF / 1000)} kN`, pass(kF >= Fk)],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Kesme boşluğu, bir yan", Sp, "mm"],
          ["Çakıda en ince et", wall, `mm (en az ${f2(least)})`, pass(wall >= least)],
          ["Çakıda basınç", crush, "MPa (en çok 1200)", pass(crush <= 1200)],
          [
            "Sıyırıcı yayları",
            `${spots.length} × Ø${pad.D}×${pad.L0}`,
            `sıkışma %${f2((100 * (pad.pre + way)) / pad.L0)} (en çok 30)`,
          ],
          [
            "İtici yayları",
            `${kicks.length} × Ø${kick.D}×${kick.L0}`,
            `sıkışma %${f2(100 * (1 - klen / kick.L0))} (en çok 30)`,
            pass(1 - klen / kick.L0 <= RUBBER_MOST + 0.012),
          ],
          ["Basınç merkezi, kalıp ortasından", `${f2(cop[0])} ; ${f2(cop[1])}`, "mm"],
          ["En az kurs", stroke, "mm; parça yuvasından kaldırılabilsin"],
          ["Pay hurdası", scrap, "g, bir parçada"],
          ["Kapalı kalıp yüksekliği", z.end, "mm (sap hariç)"],
        ],
        steps: [
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          ["Kesme kuvveti", "P = U·S·τ", `${say(around)}·${f2(S)}·${say(tau)} = ${say(F / 1000)} kN`],
          ["Kesme boşluğu", S <= 3 ? "Sp = c·S·√τ (τ kg/mm²)" : "2Sp = (1,5·0,01·S − 0,015)·√τ", `${f3(Sp)} mm`],
          ["Payı sıyırma", `Ps = %${say(k1 * 100)}·P`, `${say(Fs / 1000)} kN`],
          ["Parçayı itme", "Pk = %6·P", `${say(Fk / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(P + yaylar)`, `${say(need1 / 1000)} kN`],
          ["Sıyırıcı ve itici yolu", "S + dalma + 0,5", `${f2(way)} mm`],
          ["Dişi halka ölçüsü", "Parça − esneme payı", `−${f3(v.es)} mm`],
          ["Alt çakı ölçüsü", "Dişi − 2·Sp", `−${f3(v.es + 2 * Sp)} mm`],
          ["Çakıda basınç", "p = P/A", `${say(F / 1000)} kN / ${say(Aw / 100)} cm² = ${say(crush)} MPa`],
          ["Çakı boyu", "gövde derinliği + 12, en az yayların boyu", `${f2(hp)} mm`],
        ],
      };
    },
  },
};
