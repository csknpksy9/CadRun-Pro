// Trimming die for forgings ("Kalıp Araçları > Dövme"): the calculation; trimmodel.js builds the die from `out`. The forging lies on the cutting plate
// with its flash, its upper side up; the punch presses it through the opening, the flash stays on the plate. The part is read by backend/forgings.py.
import { need, num, roundUp, say, sel } from "./machfields";
import { FORGED, FORGES, HUBSAMPLE, areaOf, circular, grown, round } from "./forge";
import { circleLoop, points } from "./dieshape";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
// T: trimming temperature °C, hot, cold: tensile strength there MPa, sh: shrinkage from T %, coldOk: may be trimmed cold
export const TRIMMED = {
  C45: { T: 900, hot: 77, cold: 700, sh: 1.2, coldOk: 1 },
  42: { T: 900, hot: 90, cold: 950, sh: 1.2 },
  16: { T: 900, hot: 77, cold: 600, sh: 1.2, coldOk: 1 },
  1.4301: { T: 950, hot: 130, cold: 620, sh: 1.7 },
  6082: { T: 420, hot: 35, cold: 200, sh: 1, coldOk: 1 },
  cuzn: { T: 600, hot: 50, cold: 420, sh: 1.2, coldOk: 1 },
};
export const PRESSES = [250, 400, 630, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000];
// Clearance on a side by how deep the punch holds the forging, mm
const PLAYS = [
  [5, 0.3],
  [10, 0.5],
  [19, 0.8],
  [24, 1],
  [30, 1.2],
];
export const playAt = (h) => PLAYS.find((c) => h < c[0])?.[1] ?? 1.5;

// Whether points lie on one arc: its middle and radius
function arcOf(P) {
  const [a, b, c] = [P[0], P[P.length >> 1], P.at(-1)];
  const d = 2 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  if (Math.abs(d) < 1e-6) return null;
  const B = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const C = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2;
  const m = [a[0] + ((c[1] - a[1]) * B - (b[1] - a[1]) * C) / d, a[1] + ((b[0] - a[0]) * C - (c[0] - a[0]) * B) / d];
  const r = Math.hypot(a[0] - m[0], a[1] - m[1]);
  if (r > 5000) return null;
  const chords = P.slice(1).map((q, i) => Math.hypot(q[0] - P[i][0], q[1] - P[i][1]));
  const [most, next] = chords.sort((x, y) => y - x);
  if (most > 3 * next) return null; // a straight side that ends in the arc
  let way = 0;
  for (let i = 0; i < P.length; i++) {
    if (Math.abs(Math.hypot(P[i][0] - m[0], P[i][1] - m[1]) - r) > 0.02) return null;
    if (!i) continue;
    const [p, q] = [P[i - 1], P[i]];
    const t = Math.atan2(
      (p[0] - m[0]) * (q[1] - m[1]) - (p[1] - m[1]) * (q[0] - m[0]),
      (p[0] - m[0]) * (q[0] - m[0]) + (p[1] - m[1]) * (q[1] - m[1]),
    );
    if (Math.abs(t) > 0.3 || t * way < 0) return null;
    way += t;
  }
  return Math.abs(way) < 5 ? { c: m, r, way } : null;
}
// An outline read in coarse steps, larger or smaller by d: the arcs in it are found first, so that they stay round
export function shifted(P, d) {
  const L = smooth(P);
  if (!d) return L;
  const Q = grown(points(L, 1.5), d);
  return Q.length > 5 ? smooth(Q) : null;
}
// A closed line of many points as few lines and arcs
export function smooth(P0) {
  const n = P0.length;
  const len = P0.map((c, i) => Math.hypot(c[0] - P0.at(i - 1)[0], c[1] - P0.at(i - 1)[1]));
  const k = len.indexOf(Math.max(...len)); // begins behind the longest side, so that no arc is cut there
  const P = Array.from({ length: n + 1 }, (_, i) => P0[(i + k) % n].map(neat));
  const flat = (i, j) => {
    const [a, b] = [P[i], P[j]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let m = i + 1; m < j; m++)
      if (Math.abs((b[0] - a[0]) * (P[m][1] - a[1]) - (b[1] - a[1]) * (P[m][0] - a[0])) / (l || 1) > 0.01) return false;
    return l > 0;
  };
  const out = [];
  let i = 0;
  while (i < n) {
    let a = i + 3;
    let arc = null;
    while (a <= n) {
      const q = arcOf(P.slice(i, a + 1));
      if (!q) break;
      arc = [q, a];
      a += 1;
    }
    let b = i + 1;
    while (b < n && flat(i, b + 1)) b += 1;
    if (arc && arc[1] > b) {
      const [{ c, way }, j] = arc;
      const [s, e] = way > 0 ? [P[i], P[j]] : [P[j], P[i]];
      const A = [s, e].map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]));
      out.push({ t: "arc", c, r: arc[0].r, a0: A[0], a1: A[1], ...(way < 0 ? { rev: 1 } : {}) });
      i = j;
    } else {
      out.push({ t: "line", p1: P[i], p2: P[b] });
      i = b;
    }
  }
  return out;
}

export const TRIMS = {
  trim: {
    label: "Çapak Kesme Kalıbı",
    group: "kalip",
    title: "Dövme Kalıpları",
    icon: "Scissors",
    // Source: Kesme kuvveti (1,5-1,8·L·t·Rm, kapanmama payı, 900 °C'de 77 MPa): dövme projesi, bibliofond.ru 8376; boşluk 0,3-1,5 mm, ağız yüksekliği 5-8 mm, sabit sıyırıcı: bibt.ru; aşınma payı ve sıcak kesme sınırı: VUT Brno tezi 18927; boşluğun derinliğe göre dağılımı ve öteki malzemelerin dayanımı yaygın değerler
    note: "Dövülen parçanın çevresindeki çapağı alır. Parça çapağıyla kesme plakasına oturur, zımba onu plakanın ağzından aşağı iter; çapak plakanın üstünde kalır, zımbaya sarılanı sıyırıcı ayırır. Dövme kalıbında okunan parça ve aynı çapak değerleri kullanılır.",
    inputs: [
      { k: "part", l: "Dövme parça", t: "part", d: HUBSAMPLE },
      sel(
        "metal",
        "Malzeme",
        "C45",
        Object.entries(FORGED).map(([k, q]) => [k, q.n]),
      ),
      sel("heat", "Kesme", "auto", [
        ["auto", "Ağırlığa ve malzemeye göre"],
        ["hot", "Sıcak, dövmenin ardından"],
        ["cold", "Soğuk"],
      ]),
      num("tf", "Çapak kalınlığı (0: dövme kalıbındaki)", "mm", 0),
      num("wf", "Çapak köprüsünün eni (0: dövme kalıbındaki)", "mm", 0),
      num("play", "Zımba boşluğu, tek yanda (0: hesapla)", "mm", 0),
      num("land", "Kesme ağzının yüksekliği", "mm", 8),
      num("SF", "Aşınma ve pres payı", "", 1.25),
    ],
    run(v) {
      const p = v.part;
      const q = FORGED[v.metal];
      const g = TRIMMED[v.metal];
      const warn = [];
      const base = Object.fromEntries(FORGES.forge.inputs.map((i) => [i.k, i.d]));
      const F0 = FORGES.forge.run({ ...base, part: p, metal: v.metal, tf: v.tf, wf: v.wf }).out; // the flash that the forging die leaves
      need(v.land >= 5 && v.land <= 15, "Kesme ağzı 5 ile 15 mm arasında olmalı");
      need(v.SF >= 1, "Aşınma ve pres payı en az 1 olmalı");
      const Q = (p.V * q.rho) / 1e6;
      const cold = v.heat === "cold" || (v.heat === "auto" && !!g.coldOk && Q <= 0.5);
      if (cold && !g.coldOk)
        warn.push(`${q.n} soğukken çatlayabilir; çapağı dövmenin ardından sıcakken kesin ya da parçayı önce tavlayın`);
      const T = cold ? 20 : g.T;
      const Rm = cold ? g.cold : g.hot;
      const sh = cold ? 0 : g.sh;
      const k = 1 + sh / 100;
      const [x0, y0, z0, x1, y1, z1] = p.box.map((c) => c * k);
      const { tf, wf, wg } = F0;
      const zf = F0.zf; // underside of the flash
      const [up, down] = [Math.max(0, z1 - zf - tf), Math.max(0, zf - z0)];
      const mid = [neat((x0 + x1) / 2), neat((y0 + y1) / 2)];
      const big = p.outline.reduce((a, P) => (Math.abs(areaOf(P)) > Math.abs(areaOf(a)) ? P : a));
      const here = (P) => P.map((c) => [c[0] * k - mid[0], c[1] * k - mid[1]]);
      const rim = here(big);
      const inner = p.outline.filter((P) => P !== big).map(here);
      const disc = circular(rim);
      const around = disc ? 2 * PI * disc.r : round(rim);
      // the rim made larger or smaller by d, as lines and arcs
      const edge = (d) => {
        if (disc) return circleLoop(disc.c.map(neat), neat(2 * (disc.r + d)));
        const l = shifted(rim, d);
        need(l, "Zımbanın çevresi çizilemedi; parçanın dış çevresi çok dar ya da girintili");
        return l;
      };
      // ---------- force ----------
      const miss = Q < 1 ? 0.5 : Q < 5 ? 1 : 1.6; // the forging die may not close fully
      const t = tf + miss;
      const F = 1.65 * around * t * Rm;
      const press = PRESSES.find((c) => c * 1000 >= F * v.SF);
      need(press, `Kesme kuvveti ${say(F / 1e6, 3)} MN; listedeki en büyük pres yetmiyor`);
      // ---------- punch ----------
      const norm = playAt(up);
      const play = neat(v.play || (cold ? Math.min(norm, Math.max(0.1, 0.08 * tf)) : norm));
      need(play < tf, "Zımba boşluğu çapak kalınlığından küçük olmalı");
      const least = Math.min(x1 - x0, y1 - y0);
      const wall = (p.skirt || 0) * k + 0.5;
      const inset = neat(wall < 0.15 * least ? Math.max(play, wall) : play); // it bears inside the walls of the rim, so that it has no sharp lip there
      const nose = edge(-inset);
      const Ap = Math.abs(areaOf(points(nose, 4))) - inner.reduce((s, P) => s + Math.abs(areaOf(P)), 0);
      need(Ap > 0, "Zımbanın basacağı yer kalmıyor");
      const press1 = F / Ap;
      if (press1 > Rm)
        warn.push(
          `Zımba parçaya ${say(press1, 3)} MPa ile basıyor; parça bu sıcaklıkta ${say(Rm, 3)} MPa'da ezilir. Çapağı inceltin ya da ${cold ? "sıcak" : "soğuk"} kesin`,
        );
      if (inner.length)
        warn.push(
          `Delikleri kapatan ${f2(tf)} mm'lik zar bu kalıpta kesilmez; ${inner.length} delik için zar delme kalıbını kurun (ZARDELMEKALIBI)`,
        );
      const holes = inner.map((P) => {
        const c = circular(P);
        return c ? circleLoop(c.c.map(neat), neat(2 * (c.r + 1.5))) : shifted(P, 1.5);
      });
      // ---------- plate and stripper ----------
      const M = F < 6e5 ? 12 : F < 2.5e6 ? 16 : 20;
      const ds = 2.5 * M; // spacers under the stripper
      const H = F < 6e5 ? 45 : F < 2.5e6 ? 55 : 70;
      const ring = wf + wg;
      const a = roundUp(x1 - x0 + 2 * (ring + ds + 14), 10);
      const b = roundUp(Math.max(y1 - y0 + 2 * Math.max(ring + 8, 45), 2 * (ds + 4 + 3.2 * M + 10)), 10); // room for legs, screws and pins
      need(Math.max(a, b) <= 900, "Kesme plakası 900 mm'yi aşıyor; parça bu kalıp tipi için çok büyük");
      const Hs = roundUp(z1 - zf + 20, 5); // free height for laying the forging in
      const Ts = M === 12 ? 20 : M === 16 ? 25 : 32;
      const push = v.land + 2; // how far the parting plane goes below the edge
      // ---------- heights, from the top of the cutting plate ----------
      const low = neat(up ? tf - push : -zf - push); // about where the punch begins
      const ft = roundUp(2.2 * M + 6, 1); // flange of the punch
      const zu = Hs + Ts + 15; // underside of the flange
      const seat = 8;
      const fa = roundUp(x1 - x0 + 5.2 * M, 5);
      const fb = roundUp(y1 - y0 + 5.2 * M, 5);
      const Tu = roundUp(Math.max(45, seat + 2 * M + 8), 5);
      const Tl = roundUp(Math.max(45, 2 * M + 15), 5);
      const top = neat(zu + ft - seat + Tu);
      const shut = Tl + H + top;
      const open = neat(z1 - zf + 10 - low); // the punch has to clear the forging that is laid in
      // ---------- die set ----------
      const dp = Math.max(a, b) <= 260 ? 40 : Math.max(a, b) <= 420 ? 50 : 63;
      const db = dp + 15;
      const xp = roundUp(Math.max(a, fa) / 2 + db / 2 + 10, 1);
      const W = 2 * roundUp(xp + db / 2 + 45, 5);
      const L = 2 * roundUp(Math.max(b / 2 + 15, db + 30), 5);
      const yp = L / 2 - db / 2 - 10;
      const posts = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * xp, j * yp + (i > 0 && j > 0 ? -4 : 0)]));
      const bolts = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (W / 2 - 22), j * (L / 2 - 45)]));
      const four = (x, y) => [-1, 1].flatMap((i) => [-1, 1].map((j) => [neat(i * x), neat(j * y)]));
      const legs = four(a / 2 - ds / 2 - 4, b / 2 - ds / 2 - 4);
      const hold = four(a / 2 - 1.6 * M, Math.max(0, b / 2 - ds - 4 - 1.6 * M));
      const box = (X, Y) => [
        [-X, -Y],
        [X, -Y],
        [X, Y],
        [-X, Y],
      ];
      const seen = (l) => points(l, 6);
      const scrap = (around * (wf * tf + 0.5 * wg * tf) * q.rho) / 1e6;
      return {
        warn,
        figure: {
          title: "Alt yarı, üstten",
          label: "Çapak kesme kalıbının yerleşimi",
          polys: [
            [box(W / 2, L / 2), "g"],
            [box(a / 2, b / 2), "a"],
            [seen(edge(ring)), "p"],
            [seen(edge(0)), "s"],
            [seen(nose), "w"],
            ...[...posts.map((c) => [c, dp]), ...legs.map((c) => [c, ds])].map(([c, d]) => [
              seen(circleLoop(c, d)),
              "g",
            ]),
          ],
          key: [
            ["s", "Kesme ağzı"],
            ["w", "Zımba"],
            ["p", "Çapak"],
            ["a", "Kesme plakası"],
            ["g", "Pabuç, sütun ve ayaklar"],
          ],
        },
        out: {
          part: p,
          name: p.name,
          metal: q.mat,
          alloy: q.n,
          cold,
          T,
          sh,
          mid,
          size: [x0, x1, y0, y1, z0, z1].map(neat),
          zf,
          tf,
          up,
          down,
          open0: edge(0),
          relief: edge(2),
          drop: edge(4),
          nose,
          free: edge(1.5 - Math.min(inset, 1)),
          flash: edge(ring),
          holes,
          play,
          inset,
          land: v.land,
          push,
          a,
          b,
          H,
          Hs,
          Ts,
          zu,
          ft,
          fa,
          fb,
          seat,
          Tu,
          Tl,
          top,
          shut,
          open,
          M,
          ds,
          legs,
          hold,
          grip: four(fa / 2 - 1.2 * M, fb / 2 - 1.2 * M),
          W,
          L,
          dp,
          db,
          posts,
          bolts,
          F,
          press,
          steel: cold ? "1.2379, 60 HRC" : "1.2344, 52 HRC",
          punch: cold ? "1.2842, 54 HRC" : "1.2344, 46 HRC",
        },
        rows: [
          ["Kalıp seti", `${W}×${L}`, "mm"],
          ["Kesme plakası", `${a}×${b}×${H}`, "mm"],
          ["Parça", Q, "kg"],
          ["Kesme", cold ? "soğuk" : "sıcak", cold ? "oda sıcaklığında" : `yaklaşık ${T} °C'de`],
          ["Çapak köprüsü", `${f2(wf)}×${f2(tf)}`, "mm, en×kalınlık"],
          ["Kesilen çevre", around, "mm"],
          ["Kesilen kalınlık", t, `mm (${f2(miss)} mm'si kapanmama payı)`],
          ["Kesme kuvveti", F / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say((F * v.SF) / 1000)} kN)`, press * 1000 >= F * v.SF],
          ["Kesme boşluğu", play, "mm, tek yanda"],
          ["Zımba kenardan içeride", inset, "mm"],
          ["Zımbanın parçaya basıncı", press1, `MPa (en çok ${say(Rm, 3)})`, press1 <= Rm],
          ["Kesme ağzı", v.land, "mm, altında 2 mm genişler"],
          ["Sıyırıcının altı", Hs, "mm açık"],
          ["En az kurs", open, "mm"],
          ["Çapak hurdası", scrap, "kg, bir parçada"],
          ["Kapalı kalıp yüksekliği", shut, "mm"],
        ],
        steps: [
          ["Kesilen kalınlık", "t = tçapak + n", `${f2(tf)} + ${f2(miss)} = ${f2(t)} mm`],
          [
            "Kesme kuvveti",
            "F = 1,65·L·t·Rm",
            `1,65·${say(around)}·${f2(t)}·${say(Rm)} = ${say(F / 1000)} kN ; ${T} °C`,
          ],
          ["Pres", "Fp ≥ pay·F", `${f2(v.SF)}·${say(F / 1000)} = ${say((F * v.SF) / 1000)} kN ; ${press} kN`],
          [
            "Kesme boşluğu",
            cold ? "δ = 0,08·t" : "δ, zımbanın kavradığı yüksekliğe göre",
            `h = ${f2(up)} mm ; ${f2(play)} mm`,
          ],
          ["Zımba basıncı", "p = F/A", `${say(F / 1000)} kN / ${say(Ap / 100)} cm² = ${say(press1, 3)} MPa`],
          ["Ölçüler", cold ? "Soğuk ölçü" : "Lsıcak = L·(1 + çekme)", cold ? "ek pay yok" : `% ${f2(sh)} eklenir`],
        ],
      };
    },
  },
};
