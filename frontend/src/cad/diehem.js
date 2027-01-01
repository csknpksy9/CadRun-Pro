// Hemming dies ("Kalıp Araçları > Sac Metal"): the calculation; diehemmodel.js builds the die from `out`.
// The edge comes in bent up by 90° (made in a one-sided bending die, diebend.js). Two stations side by side finish it: the first lays it
// over to 135° with a 45° face, the second presses it flat or down to its gap. x = 0 is the bend line of a station, its sheet lies at x < 0.
import { need, num, roundUp, say, sel } from "./machfields";
import { CAPS, PRESSES, SHANKS, TOOLS, between, plateFor, postFor } from "./diecalc";
import { boxOfPts, moved, plateLoop, points } from "./dieshape";
import { firstRadius, isHem, laid, lineOf, reach, touch } from "./diebend";

const PI = Math.PI;
const K = 0.44;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
// Force that presses an edge over, by thickness: [mm, flat on itself, with a gap], kN per metre of cold rolled steel of about 415 MPa.
// Published table of tons by gauge (toolnddye.blogspot.com, "Sheet metal hems"), read as metric tons per metre
const PRESS = [
  [0.607, 35, 15],
  [0.759, 50, 20],
  [0.912, 60, 25],
  [1.214, 80, 26],
  [1.519, 95, 38],
  [1.897, 130, 50],
  [2.657, 180, 90],
  [3.416, 210, 100],
  [4.176, 280, 140],
].map(([t, a, b]) => [t, a * 9.80665, b * 9.80665]);
export const pressOf = (S, open) =>
  (S < PRESS[0][0] ? (S / PRESS[0][0]) ** 2 : 1) *
  between(
    PRESS.map((q) => [q[0], q[open ? 2 : 1]]),
    S,
  );
const STRESS = { 8: 36.6, 10: 58, 12: 84.3 }; // stress area of a screw, mm²
export const HEMSAMPLE = {
  name: "Örnek kapak",
  bends: 1,
  loops: [plateLoop(110, 80, 2)],
  folds: [{ p1: [43, -40], p2: [43, 40], angle: 180, r: 0.005, up: true }],
};
const hemsOf = (part) =>
  (part?.folds || []).flatMap((f, i) =>
    isHem(f) ? [{ id: `H${i + 1}`, i, l: `${i + 1}. büküm (${f2(lineOf(f).L)} mm)` }] : [],
  );

// The section of the sheet: flat to x = c, round by `a` about (c, S + r), then straight on for l
export const zone = (a, r, S) => a * (r + K * S);
function folded(S, r, a, flat, leg) {
  const c = -zone(a, r, S) / 2;
  const l = leg - zone(a, r, S) / 2;
  const at = (R, t) => [c + R * Math.sin(t), S + r - R * Math.cos(t)];
  const arc = (R) => Array.from({ length: 13 }, (_, i) => at(R, (a * i) / 12));
  const far = (R) => {
    const p = at(R, a);
    return [p[0] + l * Math.cos(a), p[1] + l * Math.sin(a)];
  };
  return {
    c,
    l,
    out: at(r + S, a),
    tip: far(r + S),
    poly: [[-flat, 0], ...arc(r + S), far(r + S), far(r), ...arc(r).reverse(), [-flat, S]],
  };
}

export const HEMDIES = {
  diehem: {
    label: "Kenar Kıvırma Kalıbı",
    group: "kalip",
    icon: "FoldVertical",
    // Source: S. Ataşimşek, Sac Kalıpları (1977), 2. bölüm: bükme kuvveti ve Şekil 370; ezme kuvveti için yayımlanmış tablo (toolnddye.blogspot.com, birimi ton/m kabul edildi)
    note: "Kenarı üst üste katlanan parça üç adımda yapılır: 90° büküm tek yanlı L kalıbında, 135°'ye yatırma ve ezme bu kalıbın yan yana iki istasyonunda. Her vuruşta iki istasyon birlikte çalışır; parça birinciden ikinciye elle alınır.",
    inputs: [
      { k: "part", l: "Kenarı kıvrılacak parça", t: "part", d: HEMSAMPLE },
      sel("way", "Kıvrılacak kenar", "auto", (v) => [
        ["auto", "Kendiliğinden (en uzun)"],
        ...hemsOf(v.part).map((w) => [w.id, w.l]),
      ]),
      num("S", "Sac kalınlığı", "mm", 1),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      sel(
        "tool",
        "Zımba ve altlık çeliği",
        "2842",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
    ],
    run(v) {
      const { S, part } = v;
      const warn = [];
      const pass = (x) => x === true;
      need(part?.loops?.length, "Önce parçayı modelden okuyun");
      need(S >= 0.3 && S <= 4, "Bu kalıp için sac kalınlığı 0,3 ile 4 mm arasında olmalı");
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      const hems = hemsOf(part);
      need(
        hems.length,
        "Bu parçada 180° katlanan kenar yok. Kenarı üst üste kıvrılmış sac parçanın 3B modelini açıp okutun",
      );
      const way =
        hems.find((w) => w.id === v.way) ||
        hems.reduce((m, w) => (lineOf(part.folds[w.i]).L > lineOf(part.folds[m.i]).L ? w : m));
      const arms = (q) => [-1, 1].map((i) => reach(points(q.loops[0], 4), q.F[0], i));
      const one = laid(part, [way.i]);
      const A1 = arms(one);
      const q = A1[0][1] < A1[1][1] ? laid(part, [way.i], 180) : one;
      const f = q.F[0];
      const loops = q.loops.map((L) => moved(L, 0, [-f.x, 0]));
      const P = points(loops[0], 4);
      const b = boxOfPts(P);
      const L = f.L;
      const Lb = b[2];
      const Lf = -b[0];
      const gap = f.r >= 0.1 * S ? 2 * f.r : 0;
      const open = gap > 0;
      const r0 = firstRadius(f, S);
      const rf = Math.max(gap / 2, 0.005);
      const R0 = r0 + S;
      const mid = folded(S, r0, (3 * PI) / 4, Lf, Lb);
      const end = folded(S, rf, PI, Lf, Lb);
      const first = folded(S, r0, PI / 2, Lf, Lb);
      const h = end.l + rf + S;
      const least = 4 * S;
      need(end.l > 0 && mid.l > 0, "Katlanan kenar bu kalınlık için çok kısa");
      need(Lf - Math.max(0, -end.tip[0]) > 12, "Katlanan kenarın arkasında dayama için yer yok");
      need(Lf <= 300, "Parça kıvrılan kenardan geriye 300 mm'den uzun; bu kalıp tipi uygun değil");
      need(b[3] - b[1] <= 700, "Kenar 700 mm'den uzun; abkant pres daha uygun");
      // forces: the 45° face pushes as much sideways as down
      const Fa = 0.22 * S * L * v.Rm;
      const Fb = (pressOf(S, open) * L * v.Rm) / 415;
      const F = Fa + Fb;
      const need1 = v.eks * F;
      const press = PRESSES.find((p) => p * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const ds = S <= 1.5 ? 8 : S <= 3 ? 10 : 12;
      const [capD, capH] = CAPS[ds];
      const pinD = 6;
      const thick = +(2 * S + 2 * rf).toFixed(3);
      const wide = Math.max(34, 2 * capD + 8);
      const crown = [first.c + R0, end.c + rf + S];
      const Pz = mid.out[1];
      const Px = mid.out[0];
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const apart = (shank[0] + capD) / 2 + 3; // of the screws from the shank
      // the two punches: where they begin and end along x, the slanting face of the first
      const xrA = +Math.min(crown[0] + 3, Px + (Pz - S) - 0.5).toFixed(3);
      const zr = +(Pz - (xrA - Px)).toFixed(3);
      const xf = mid.tip[0] - 3;
      const zf = Pz + (Px - xf);
      const xlA = Math.min(xf, xrA - wide);
      const xrB = crown[1] + 5;
      const xlB = Math.min(end.c - end.l - 5, xrB - wide);
      const side = roundUp(Math.max(...crown) + 6 + Lf, 0.5) - Lf;
      const g = roundUp(Math.max(xrA, xrB, side) + 2, 0.5);
      const Ha = 48;
      const Hb = roundUp(Math.max(50, zf + 16 - thick, first.tip[1] + 14 - thick), 5);
      const top = thick + Hb;
      const HA = +(top - zr).toFixed(3);
      const Ymax = Math.max(-b[1], b[3]);
      const Lp = roundUp(Math.max(2 * Ymax + 8, 2 * (apart + 14 + (capD + ds) / 2)), 5);
      // the stop behind the sheet is screwed to the anvil; its lower edge is the pivot
      const deep = 40;
      const Tb = roundUp(capH + 12, 2);
      const zs = 13;
      const up = S + 3;
      const pull = (Fa * (deep + S / 2)) / (deep - zs);
      const ns = Math.max(2, Math.ceil(pull / (STRESS[ds] * 250)), Math.ceil((Lp - 24) / 130) + 1);
      const pitch = (Lp - 24) / (ns - 1);
      const t1 = plateFor(Math.max(28, 1.2 * Math.cbrt(F / 9.80665), capH + 14), "Alt taban", warn);
      const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, capH + 8), "Üst taban", warn);
      const tb = 10;
      const X = g + Lf + Tb;
      const Y = Lp / 2;
      const post = postFor(4 * X * Y);
      const xm = +((Fa * (-g + Px) + Fb * (g - (end.c - end.l / 2))) / F).toFixed(2);
      const shut = t1 + Ha + top + tb + t2;
      const stroke = Math.max(first.tip[1] - zr, mid.tip[1] - thick) + 5;
      // pins at both sides of the sheet, in front of the punches
      const px = (-Lf + Math.min(xlA, xlB)) / 2;
      const pins =
        Math.min(xlA, xlB) + Lf >= pinD + 8
          ? [-1, 1]
              .map((i) => touch(P, [px, i * (Ymax + pinD)], [0, -i * 0.05], pinD / 2))
              .filter((p) => p && Math.abs(p[1]) + pinD / 2 + 3 < Lp / 2 + 6)
          : [];
      const Yp = Math.max(Lp / 2, ...pins.map((p) => Math.abs(p[1]) + pinD / 2 + 4));
      if (pins.length < 2) warn.push("Sacı yanlardan tutan pimlere yer kalmadı; parça yanlardan elle ortalanacak");
      if (!open)
        warn.push(
          "Tam kapalı kıvırmada dış yüzde çatlama olabilir; kırılgan ya da yüksek dayanımlı sacda aralıklı (açık) kıvırma seçin",
        );
      if (S > 2) warn.push("2 mm üstünde kapalı kıvırma kuvveti çok yükselir; deneme bükümü yapın");
      const others = part.folds.length - 1;
      if (others)
        warn.push(
          `Parçada başka ${others} büküm var. Kıvırma onlardan önce yapılmalı; kalıp yalnızca düz sac için boşluk bırakır`,
        );
      const placed = (Q, s) => Q.map(([x, y]) => [s * (x - g) + 0, y]);
      const A = (Q) => Q.map(([x, y]) => [x - g, y]);
      const B = (Q) => placed(Q, -1);
      const slab = [
        [-Lf, -Ha],
        [side, -Ha],
        [side, 0],
        [-Lf, 0],
      ];
      const back = [
        [-Lf - Tb, -deep],
        [-Lf, -deep],
        [-Lf, up],
        [-Lf - Tb, up],
      ];
      const punchA = [[xrA, zr], [xrA, top], [xlA, top], [xlA, zf], ...(xlA < xf ? [[xf, zf]] : [])];
      const punchB = [
        [xrB, thick],
        [xrB, top],
        [xlB, top],
        [xlB, thick],
      ];
      return {
        warn,
        figure: {
          title: "Kalıp kesiti, kapalı: solda yatırma, sağda ezme",
          label: "Kenar kıvırma kalıbının kesiti",
          polys: [
            [A(slab), "a"],
            [B(slab), "a"],
            [A(back), "s"],
            [B(back), "s"],
            [A(punchA), "p"],
            [B(punchB), "p"],
            [A(mid.poly), "w"],
            [B(end.poly), "w"],
            [A(first.poly), "g"],
            [B(mid.poly), "g"],
          ],
          key: [
            ["a", "Altlık"],
            ["s", "Karşı dayama"],
            ["p", "Zımba"],
            ["w", "Parça"],
            ["g", "Vuruştan önce"],
          ],
        },
        out: {
          S,
          loops,
          f,
          r0,
          rf,
          gap,
          open,
          Lf,
          thick,
          zr,
          xrA,
          xlA,
          xf,
          zf,
          xrB,
          xlB,
          side,
          g,
          Ha,
          Hb,
          HA,
          top,
          Lp: 2 * Yp,
          deep,
          Tb,
          zs,
          up,
          ns,
          pitch,
          t1,
          t2,
          tb,
          X,
          Y: Yp,
          post,
          shank,
          xm,
          pins,
          pinD,
          ds,
          CAP: CAPS[ds],
          tool: TOOLS[v.tool],
          apart,
          press,
          F,
          Fa,
          Fb,
          shut,
          stroke,
          c: { mid: mid.c, end: end.c },
          name: part.name,
        },
        rows: [
          ["Kıvırma", open ? "Aralıklı (açık)" : "Kapalı", open ? `aralık ${f2(gap)} mm` : "sac üst üste"],
          ["Kenar boyu", L, "mm"],
          ["Kıvrım genişliği, bittiğinde", h, `mm (en az ${f2(least)})`, pass(h >= least - 0.05)],
          ["İlk büküm yarıçapı (1. operasyon)", r0, "mm"],
          ["Yatırma kuvveti (135°)", Fa / 1000, "kN"],
          ["Ezme kuvveti", Fb / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Yan itme, dayamaya", Fa / 1000, "kN"],
          [
            "Dayama cıvataları",
            `${ns} × M${ds}`,
            `cıvatada ${say(pull / ns / STRESS[ds])} MPa (en çok 250)`,
            pass(pull / ns / STRESS[ds] <= 250),
          ],
          ["Ezilmiş kalınlık", +thick.toFixed(1), "mm (kapanma takozları bu ölçüyü verir)"],
          ["Altlıklar", `${f2(Lf + side)}×${f2(2 * Yp)}×${Ha}`, "mm"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Pres stroku", stroke + 10, "mm (en az)"],
        ],
        steps: [
          ["Operasyonlar", "1: L kalıbında 90° ; 2: 45° yüzle 135° ; 3: ezme", "2 ve 3 bu kalıpta"],
          ["İlk büküm yarıçapı", open ? "Aralığın yarısı" : "0,5·S, en az 0,4", `${f2(r0)} mm`],
          ["Yatırma kuvveti", "Pb = 0,22·S·L·σb", `${say(Fa / 1000)} kN`],
          ["Ezme kuvveti", "P = p(S)·L·σb/415, p tablodan", `p = ${say(pressOf(S, open))} kN/m ; ${say(Fb / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(Pb + P)`, `${say(need1 / 1000)} kN`],
          [
            "Dayama cıvataları",
            "Z = Pb·(a + S/2)/(a − b), 8.8 için 250 MPa",
            `a = ${deep}, b = ${zs} ; ${say(pull / 1000)} kN`,
          ],
          ["Basınç merkezi", "İki istasyonun kuvvetleri", `kalıp ortasından ${f2(xm)} mm`],
        ],
      };
    },
  },
};
