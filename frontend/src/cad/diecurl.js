// Curling dies ("Kalıp Araçları > Sac Metal"): the calculation; diecurlmodel.js builds the die from `out`.
// The sheet stands on edge in a slot between two blocks, its edge already bent by 90° (one-sided bending die, diebend.js). The punch
// comes down along the rear block and rolls the edge up in its groove. x = 0 is the face of the rear block, the curl goes to x > 0.
import { need, num, roundUp, say, sel } from "./machfields";
import { CAPS, PRESSES, SHANKS, TOOLS, between, plateFor, postFor } from "./diecalc";
import { boxOfPts, moved, plateLoop, points } from "./dieshape";
import { isCurl, laid, lineOf, reach, touch, zone } from "./diebend";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const rad = (a) => (a * PI) / 180;
// Where the neutral line of a curl runs, as a share of the thickness from the outside, by outer radius over thickness (steel up to C20)
const SHARE = [
  [1.6, 0.4],
  [1.8, 0.42],
  [2, 0.45],
  [2.2, 0.46],
  [2.4, 0.48],
  [2.6, 0.49],
  [2.8, 0.5],
];
export const neutral = (R, S) => R - between(SHARE, R / S) * S;
// Force that rolls an edge of the length b up, with the friction mu
export const curlForce = (Rm, b, S, rn, mu) => (Rm * b * S * S) / (4 * rn * (1 - mu));
export const CURLSAMPLE = {
  name: "Örnek menteşe",
  bends: 1,
  loops: [plateLoop(90, 60, 0)],
  folds: [
    { p1: [45 - zone(rad(300), 3, 1) / 2, -30], p2: [45 - zone(rad(300), 3, 1) / 2, 30], angle: 300, r: 3, up: true },
  ],
};
const curlsOf = (part, S) =>
  (part?.folds || []).flatMap((f, i) =>
    isCurl(part, i, S) ? [{ id: `C${i + 1}`, i, l: `${i + 1}. büküm (${f2(lineOf(f).L)} mm)` }] : [],
  );

// The section of the sheet, standing on z = foot: straight up to z = up, then round by `a` about (R, up)
function rolled(S, R, a, foot, up, from = 0) {
  const at = (q, t) => [R - q * Math.cos(t), up + q * Math.sin(t)];
  const arc = (q) => Array.from({ length: 37 }, (_, i) => at(q, from + ((a - from) * i) / 36));
  return [[0, foot], ...arc(R), ...arc(R - S).reverse(), [S, foot]];
}

export const CURLDIES = {
  diecurl: {
    label: "Yuvarlama Kalıbı",
    group: "kalip",
    icon: "Spline",
    src: "S. Ataşimşek, Sac Kalıpları (1977), 4. bölüm: yuvarlama kalıpları",
    note: "Menteşe gözü gibi yuvarlatılan kenar iki operasyonda yapılır. Önce kenarın ucu 90° bükülür (tek yanlı L kalıbı, aynı parçadan okunur). Sonra sac bu kalıbın yarığına dik konur; zımba inerken kenar zımbanın yuvarlak kanalında sarılır.",
    inputs: [
      { k: "part", l: "Kenarı yuvarlanacak parça", t: "part", d: CURLSAMPLE },
      sel("way", "Yuvarlanacak kenar", "auto", (v) => [
        ["auto", "Kendiliğinden (en uzun)"],
        ...curlsOf(v.part, v.S).map((w) => [w.id, w.l]),
      ]),
      num("S", "Sac kalınlığı", "mm", 1),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      num("mu", "Sürtünme katsayısı", "", 0.15),
      num("play", "Yarıkta sac boşluğu", "mm", 0.1),
      sel(
        "tool",
        "Zımba çeliği",
        "2842",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
    ],
    run(v) {
      const { S, part, play } = v;
      const warn = [];
      const pass = (x) => x === true;
      need(part?.loops?.length, "Önce parçayı modelden okuyun");
      need(S >= 0.3 && S <= 5, "Bu kalıp için sac kalınlığı 0,3 ile 5 mm arasında olmalı");
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(v.mu >= 0 && v.mu < 0.6, "Sürtünme katsayısı 0 ile 0,6 arasında olmalı");
      need(play > 0 && play <= S / 2, "Yarıktaki boşluk sıfırdan büyük, sac kalınlığının yarısından küçük olmalı");
      const curls = curlsOf(part, S);
      need(
        curls.length,
        "Bu parçada yuvarlatılmış kenar yok. Kenarı yuvarlak kıvrılmış (180° ile 340° arası, ucunda düz kol olmayan) sac parçanın 3B modelini açıp okutun",
      );
      const way =
        curls.find((w) => w.id === v.way) ||
        curls.reduce((m, w) => (lineOf(part.folds[w.i]).L > lineOf(part.folds[m.i]).L ? w : m));
      const arm = (q) => [-1, 1].map((i) => reach(points(q.loops[0], 4), q.F[0], i)[1]);
      const one = laid(part, [way.i]);
      const A1 = arm(one);
      const q = A1[0] < A1[1] ? laid(part, [way.i], 180) : one;
      const f = q.F[0];
      const a = rad(f.angle);
      const r = f.r;
      const R = r + S;
      const Z = zone(a, r, S);
      const xt = f.x - Z / 2;
      const loops = q.loops.map((L) => moved(L, 0, [-xt, 0]));
      const P = points(loops[0], 4);
      const b = boxOfPts(P);
      const len = -b[0];
      const L = f.L;
      const E = v.E > 0 ? v.E : 210000; // x = 0 of the flat sheet is now where the curl begins
      need(
        R * (1 - Math.cos(a)) >= S || a <= PI,
        "Yuvarlanan uç parçanın kendi koluna çarpıyor; açıyı küçültün ya da yarıçapı büyütün",
      );
      need(len >= R + 6, `Düz kol çok kısa: yarıkta tutulabilmesi için en az ${f2(R + 6)} mm olmalı`);
      need(len <= 200, "Düz kol 200 mm'yi aşıyor; bu kalıp tipi uygun değil");
      need(R <= 40, "Dış yarıçap 40 mm'yi aşıyor; bu kalıp tipi uygun değil");
      need(b[3] - b[1] <= 600, "Parça 600 mm'den geniş; bu kalıp tipi uygun değil");
      const rn = neutral(R, S);
      const F = curlForce(v.Rm, L, S, rn, v.mu);
      const need1 = v.eks * F;
      const press = PRESSES.find((p) => p * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      // heights from the shoe upwards: the ledge under the sheet, the top of the front block, the middle of the curl
      const ds = S <= 2 ? 8 : S <= 3 ? 10 : 12;
      const [capD] = CAPS[ds];
      const hf = roundUp(Math.max(8, 46 - len + R), 1);
      const zc = hf + len;
      const zA = +(zc - R - 0.1).toFixed(2);
      const hold = zA - hf;
      const rise = Z - zone(PI / 2, r, S);
      const stroke = rise;
      const Hb = roundUp(zc + rise + R + 8, 1);
      // the groove begins a little above the middle, or the lip of the punch would end in a knife edge
      const lip = Math.max(0.12 * R, 0.3);
      const cut = R * Math.sin(Math.acos(1 - lip / R));
      const W = roundUp(Math.max(2 * R + 8, 3 * ds), 1);
      const xm = +(S / 2).toFixed(2);
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const apart = (shank[0] + capD) / 2 + 3;
      const Ymax = Math.max(-b[1], b[3]);
      const pinD = 6;
      const zp = Math.max(5, Math.min(hold * 0.4, 25));
      const pins = [-1, 1].map((i) => touch(P, [zp - len, i * (Ymax + pinD)], [0, -i * 0.05], pinD / 2));
      const Yp = roundUp(
        Math.max(Ymax + 4, ...pins.map((p) => (p ? Math.abs(p[1]) + pinD / 2 + 4 : 0)), apart + 12 + (capD + ds) / 2),
        0.5,
      );
      need(pins.every(Boolean), "Sacın yan kenarları okunamadı");
      const Hp = roundUp(Math.max(45, R + 2.2 * ds + 10, Hb - zc + 6), 5);
      const xf = S + play;
      const bend = (T) => (F * Hb) / ((2 * Yp * T * T) / 6);
      let Ta = 2 * ds + 14;
      while (bend(xf + Ta) > 150 && Ta < 150) Ta += 5;
      const Tb = +(xf + Ta).toFixed(3);
      need(Tb >= W + 1, "Zımba gövdelere sığmıyor");
      // the sheet stands free between the slot and the punch when the punch arrives
      const free = rise + R;
      const crit = (PI * PI * E * L * S ** 3) / 12 / (0.7 * free) ** 2;
      const t1 = plateFor(Math.max(28, 1.2 * Math.cbrt(F / 9.80665), CAPS[ds][1] + 14), "Alt taban", warn);
      const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, CAPS[ds][1] + 8), "Üst taban", warn);
      const tb = 8;
      const X = Tb;
      const post = postFor(4 * X * Yp);
      const shut = t1 + zc + Hp + tb + t2;
      const own = rn * a - Z;
      if (r < S) warn.push(`İç çap en az 2·S = ${f2(2 * S)} mm olmalı; daha küçük gözde malzeme zorlanır`);
      if (R / S > 10)
        warn.push("Yarıçap sac kalınlığına göre büyük; geri yaylanma gözü açar. Kanal yarıçapını denemeyle küçültün");
      if (Math.abs(own) > 0.05)
        warn.push(
          `Açınım boyu yuvarlamada tarafsız eksene göre ${f2(Math.abs(own))} mm ${own > 0 ? "uzun" : "kısa"} olmalı (kaynak tablosu); sacı kesmeden önce deneyin`,
        );
      const others = part.folds.length - 1;
      if (others)
        warn.push(
          `Parçada başka ${others} büküm var. Yuvarlama onlardan önce yapılmalı; yarık yalnızca düz sac içindir`,
        );
      const bad = loops.slice(1).filter((l) => boxOfPts(points(l, 10))[2] > -(2 * S)).length;
      if (bad) warn.push(`${bad} delik yuvarlanan bölgede ya da ona çok yakın; şekli bozulur`);
      const low = Math.max(0, zc - 6 * R - 12);
      const foot = Math.max(hf, low);
      const rear = [
        [-Tb, low],
        [0, low],
        [0, Hb],
        [-Tb, Hb],
      ];
      const front = [
        [low < hf ? 0 : xf, low],
        [Tb, low],
        [Tb, zA],
        [xf, zA],
        ...(low < hf
          ? [
              [xf, hf],
              [0, hf],
            ]
          : []),
      ];
      const roof = Array.from({ length: 33 }, (_, i) => {
        const t = Math.asin(cut / R) + ((PI - Math.asin(cut / R)) * i) / 32;
        return [R - R * Math.cos(t), zc + R * Math.sin(t)];
      });
      return {
        warn,
        figure: {
          title: "Kalıp kesiti, kapalı (yarığın üst bölümü)",
          label: "Yuvarlama kalıbının kesiti",
          polys: [
            [rear, "a"],
            [front, "s"],
            [[[0, zc + cut], ...roof, [W, zc], [W, zc + Hp], [0, zc + Hp]], "p"],
            [rolled(S, R, a, foot, zc), "w"],
            [rolled(S, R, PI / 2, foot, zc + rise), "g"],
          ],
          key: [
            ["a", "Arka gövde"],
            ["s", "Ön gövde"],
            ["p", "Zımba"],
            ["w", "Parça"],
            ["g", "Vuruştan önce"],
          ],
        },
        out: {
          S,
          loops,
          f,
          a: f.angle,
          r,
          R,
          Z,
          len,
          hf,
          zc,
          zA,
          Hb,
          Hp,
          W,
          cut,
          lip,
          xf,
          Tb,
          xm,
          apart,
          pins,
          pinD,
          Yp,
          ds,
          CAP: CAPS[ds],
          tool: TOOLS[v.tool],
          press,
          F,
          shank,
          post,
          t1,
          t2,
          tb,
          X,
          Y: Yp,
          shut,
          stroke,
          play,
          name: part.name,
        },
        rows: [
          ["Yuvarlama", f.angle, `°, iç çap ${f2(2 * r)} mm (en az ${f2(2 * S)})`, pass(r >= S - 1e-6)],
          ["Kenar boyu", L, "mm"],
          ["Tarafsız eksen yarıçapı", rn, "mm"],
          ["Yuvarlamaya giren boy", rn * a, `mm (modelin açınımında ${f2(Z)})`],
          ["Yuvarlama kuvveti", F / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Dik duran sacda burkulma kuvveti", crit / 1000, `kN (en az ${say((2 * F) / 1000)})`, pass(crit >= 2 * F)],
          ["Yarıkta tutulan boy", hold, "mm"],
          ["Arka gövdede eğilme", bend(Tb), "MPa (en çok 150)", pass(bend(Tb) <= 150)],
          ["Zımba", `${W}×${f2(2 * Yp)}×${Hp}`, `mm, kanal R${f2(R)}`],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Pres stroku", stroke + R + hold + 10, "mm (en az, parça yarıktan çıkabilsin diye)"],
        ],
        steps: [
          ["Operasyonlar", "1: uç 90° bükülür (L kalıbı, R1 = R) ; 2: yuvarlama", "2. operasyon bu kalıpta"],
          ["Tarafsız eksen", "rn = R − y·S, y tablodan (R/S)", `y = ${f2(between(SHARE, R / S))} ; ${f2(rn)} mm`],
          ["Yuvarlama boyu", "Ln = π·rn·α/180", `${f2(rn * a)} mm`],
          ["Yuvarlama kuvveti", "Py = σb·b·S²/(4·rn·(1 − μ))", `${say(F / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·Py`, `${say(need1 / 1000)} kN`],
          ["Burkulma", "Fk = π²·E·I/(0,7·h)², h = serbest boy", `h = ${f2(free)} mm ; ${say(crit / 1000)} kN`],
          ["Arka gövde", "Yan itme en çok Py kabul edildi, gövde boyu kaldıraç", `${say(bend(Tb))} MPa`],
          ["Yuvarlama yolu", "Ln − ilk bükümün boyu", `${f2(rise)} mm`],
        ],
      };
    },
  },
};
