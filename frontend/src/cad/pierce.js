// Piercing die for forgings ("Kalıp Araçları > Dövme"): the calculation; piercemodel.js builds the die from `out`. The trimmed forging lies in a plate
// that has its lower shape; the punches push the web out of its holes, and the walls of the holes hold against them.
import { need, num, roundUp, say, sel } from "./machfields";
import { FORGED, FORGES, areaOf, circular, round } from "./forge";
import { PRESSES, TRIMMED, shifted } from "./trim";
import { circleLoop, points, toEdge } from "./dieshape";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const SLIP = 0.2; // the punch is smaller than the hole by this much on a side, so that it does not scrape its wall
const E = { hot: 1.8e5, cold: 2.1e5 };
const LIMIT = { hot: 900, cold: 1800 }; // pressure that the punch bears, MPa

// A ring with a hole, all walls 7°: half section [r, z]
const RING = [
  [17.1, -9],
  [43.9, -9],
  [45, 0],
  [43.9, 9],
  [17.1, 9],
  [16, 0],
];
const turn = (r) => Array.from({ length: 72 }, (_, i) => [r * Math.cos((i * PI) / 36), r * Math.sin((i * PI) / 36)]);
const cone = (a, b, h) => (PI * h * (a * a + a * b + b * b)) / 3;
export const RINGSAMPLE = {
  name: "Örnek halka",
  mould: true,
  forge: true,
  box: [-45, -45, -9, 45, 45, 9],
  V: 2 * (cone(43.9, 45, 9) - cone(16, 17.1, 9)),
  A: 14000,
  proj: PI * (45 ** 2 - 16 ** 2),
  s: 27,
  sm: 18,
  side: 0,
  cores: [],
  gate: { x: -45, s: 1 },
  pins: [[30, 0, -9, 12]],
  outline: [turn(45), turn(16)],
  way: "z",
  steep: 0,
  spread: { way: "x", step: 90, A: [1070] },
  skirt: 1.1,
  under: [1.1],
  prof: RING,
};

// The least second moment of the area inside an outline
export function stiffness(P0) {
  const P = areaOf(P0) < 0 ? [...P0].reverse() : P0;
  const A = areaOf(P);
  let [sx, sy, xx, yy, xy] = [0, 0, 0, 0, 0];
  P.forEach(([x0, y0], i) => {
    const [x1, y1] = P[(i + 1) % P.length];
    const c = x0 * y1 - x1 * y0;
    sx += ((x0 + x1) * c) / 6;
    sy += ((y0 + y1) * c) / 6;
    xx += ((x0 * x0 + x0 * x1 + x1 * x1) * c) / 12;
    yy += ((y0 * y0 + y0 * y1 + y1 * y1) * c) / 12;
    xy += ((x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c) / 24;
  });
  const [cx, cy] = [sx / A, sy / A];
  const [a, b, c] = [xx - A * cx * cx, yy - A * cy * cy, xy - A * cx * cy];
  return (a + b) / 2 - Math.hypot((a - b) / 2, c);
}

export const PIERCES = {
  pierce: {
    label: "Zar Delme Kalıbı",
    group: "kalip",
    title: "Dövme Kalıpları",
    icon: "CircleDot",
    // Source: Kesme kuvveti (1,5-1,8·L·t·Rm, kapanmama payı, 900 °C'de 77 MPa): dövme projesi, bibliofond.ru 8376; deliğin ölçüsünü zımbanın vermesi, boşluğun alttaki plakada bırakılması: elib.spbstu.ru s18-266; burkulma: Euler; zımba çeliğinin taşıdığı basınç ve öteki malzemelerin dayanımı yaygın değerler
    note: "Dövmede deliklerin içinde kalan ince zarı çıkarır. Çapağı alınmış parça, alt biçimine göre işlenmiş plakaya oturur; zımbalar zarı aşağı iter, geri dönerken parçayı sabit sıyırıcı tutar. Bütün delikler tek vuruşta açılır.",
    inputs: [
      { k: "part", l: "Dövme parça", t: "part", d: RINGSAMPLE },
      sel(
        "metal",
        "Malzeme",
        "C45",
        Object.entries(FORGED).map(([k, q]) => [k, q.n]),
      ),
      sel("heat", "Delme", "auto", [
        ["auto", "Ağırlığa ve malzemeye göre"],
        ["hot", "Sıcak, çapak kesmenin ardından"],
        ["cold", "Soğuk"],
      ]),
      num("tf", "Zar kalınlığı (0: dövme kalıbındaki çapak kadar)", "mm", 0),
      num("SF", "Aşınma ve pres payı", "", 1.25),
    ],
    run(v) {
      const p = v.part;
      const q = FORGED[v.metal];
      const g = TRIMMED[v.metal];
      const warn = [];
      const base = Object.fromEntries(FORGES.forge.inputs.map((i) => [i.k, i.d]));
      const F0 = FORGES.forge.run({ ...base, part: p, metal: v.metal, tf: v.tf }).out; // the web is as thick as the flash
      need(v.SF >= 1, "Aşınma ve pres payı en az 1 olmalı");
      need(
        p.outline.length > 1,
        "Parçada açılma yönünde delik yok; delinecek zar bulunmuyor. Çapak için CAPAKKALIBI komutunu kullanın",
      );
      need(p.under?.length === p.outline.length - 1, "Parça eski bir sürümde okunmuş; modelden yeniden okuyun");
      const Q = (p.V * q.rho) / 1e6;
      const cold = v.heat === "cold" || (v.heat === "auto" && !!g.coldOk && Q <= 0.5);
      if (cold && !g.coldOk)
        warn.push(`${q.n} soğukken çatlayabilir; zarı dövmenin ardından sıcakken delin ya da parçayı önce tavlayın`);
      const T = cold ? 20 : g.T;
      const Rm = cold ? g.cold : g.hot;
      const sh = cold ? 0 : g.sh;
      const k = 1 + sh / 100;
      const [x0, y0, z0, x1, y1, z1] = p.box.map((c) => c * k);
      const { tf, zf } = F0;
      const mid = [neat((x0 + x1) / 2), neat((y0 + y1) / 2)];
      const here = (P) => P.map((c) => [c[0] * k - mid[0], c[1] * k - mid[1]]);
      const big = p.outline.reduce((a, P) => (Math.abs(areaOf(P)) > Math.abs(areaOf(a)) ? P : a));
      const rim = here(big);
      const edge = (P, d) => {
        const c = circular(P);
        if (c) return circleLoop(c.c.map(neat), neat(2 * (c.r + d)));
        const l = shifted(P, d);
        need(l, "Zımbanın çevresi çizilemedi; delik çok dar ya da girintili");
        return l;
      };
      const hot = cold ? "cold" : "hot";
      const miss = Q < 1 ? 0.5 : Q < 5 ? 1 : 1.6; // the forging die may not close fully
      const t = tf + miss;
      const holes = p.outline
        .filter((P) => P !== big)
        .map(here)
        .map((P, i) => {
          const c = circular(P);
          const around = c ? 2 * PI * c.r : round(P);
          const wide = p.under[i] * k + 0.5; // the plate lets the slug through and bears on what lies further out
          const nose = edge(P, -SLIP);
          const fine = points(nose, 2);
          const A = Math.abs(areaOf(fine));
          const F = 1.65 * around * t * Rm;
          return { P, d: c && 2 * (c.r - SLIP), around, wide, nose, A, F, p: F / A, I: stiffness(fine) };
        });
      // ---------- what is left between the openings ----------
      const near = (A, B) => Math.min(...A.map((c) => toEdge(c, B)), ...B.map((c) => toEdge(c, A)));
      holes.forEach((h, i) => {
        need(
          near(h.P, rim) - h.wide >= 4,
          "Deliğin çevresinde parçanın oturacağı yer 4 mm'den dar; bu delik talaşlı imalatla açılmalı",
        );
        holes
          .slice(i + 1)
          .forEach((o) =>
            need(
              near(h.P, o.P) - h.wide - o.wide >= 5 && near(h.P, o.P) >= 12,
              "İki delik birbirine çok yakın; aralarında zımba başlarına ve plakaya yer kalmıyor. Delikleri iki ayrı işlemde açın",
            ),
          );
      });
      // ---------- force ----------
      const F = holes.reduce((s, h) => s + h.F, 0);
      const press = PRESSES.find((c) => c * 1000 >= F * v.SF);
      need(press, `Delme kuvveti ${say(F / 1e6, 3)} MN; listedeki en büyük pres yetmiyor`);
      const worst = holes.reduce((a, h) => (h.p > a.p ? h : a));
      need(
        worst.p <= LIMIT[hot],
        `Zımbaya ${say(worst.p, 3)} MPa basınç geliyor, çeliği ${LIMIT[hot]} MPa taşır. Zarı inceltin${cold ? ", sıcakken delin" : ""} ya da bu deliği talaşlı imalatla açın`,
      );
      const seat =
        p.proj * k * k -
        holes.reduce((s, h) => s + Math.abs(areaOf(points(edge(h.P, h.wide), 2))) - Math.abs(areaOf(h.P)), 0);
      const press1 = F / seat;
      if (press1 > Rm)
        warn.push(
          `Parça plakaya ${say(press1, 3)} MPa ile basıyor; bu sıcaklıkta ${say(Rm, 3)} MPa'da ezilir. Zarı inceltin`,
        );
      // ---------- plates ----------
      const M = F < 6e5 ? 12 : F < 2.5e6 ? 16 : 20;
      const ds = 2.5 * M;
      const a = roundUp(x1 - x0 + 2 * (10 + ds + 14), 10);
      const b = roundUp(Math.max(y1 - y0 + 90, 2 * (ds + 4 + 3.2 * M + 10)), 10);
      need(Math.max(a, b) <= 900, "Plaka 900 mm'yi aşıyor; parça bu kalıp tipi için çok büyük");
      const hb = F < 6e5 ? 35 : F < 2.5e6 ? 45 : 60; // plate under the forging
      const zn = z1 > 1 ? neat(Math.min(6, z1 / 2)) : 0; // the plate reaches this far over the parting plane, so that it holds the rim
      const Hs = roundUp(z1 - z0 + 10, 5);
      const Ts = M === 12 ? 20 : M === 16 ? 25 : 32;
      const Tp = M === 12 ? 30 : M === 16 ? 36 : 45;
      const Tb = 10; // hardened, behind the heads
      const Tu = roundUp(Math.max(40, 2 * M + 15), 5);
      const Tl = roundUp(Math.max(45, 2 * M + 15), 5);
      const zp = neat(Tl + hb - z0); // z = 0 of the forging
      const zt = neat(zp + zn); // top of the plate
      const tip = neat(zp + zf - 3); // the punches stop below the web
      const zu = neat(zt + Hs + Ts + 10); // underside of the punch plate
      const long = neat(zu + Tp - tip);
      const shut = neat(zu + Tp + Tb + Tu);
      const open = neat(zt + Hs - tip);
      const free = zu - tip;
      const bend = Math.min(...holes.map((h) => (2.05 * PI * PI * E[hot] * h.I) / free ** 2 / h.F)); // fixed above, held sideways by the hole below
      need(
        bend >= 2,
        `Zımba burkulur: emniyet ${say(bend, 2)}, en az 2 olmalı. Zarı inceltin${cold ? ", sıcakken delin" : ""} ya da bu deliği talaşlı imalatla açın`,
      );
      // ---------- die set ----------
      const most = Math.max(a, b);
      const dp = most <= 260 ? 40 : most <= 420 ? 50 : 63;
      const db = dp + 15;
      const xp = roundUp(a / 2 + db / 2 + 10, 1);
      const W = 2 * roundUp(xp + db / 2 + 45, 5);
      const L = 2 * roundUp(Math.max(b / 2 + 15, db + 30), 5);
      const yp = L / 2 - db / 2 - 10;
      const four = (x, y) => [-1, 1].flatMap((i) => [-1, 1].map((j) => [neat(i * x), neat(j * y)]));
      const posts = four(xp, yp).map((c) => (c[0] > 0 && c[1] > 0 ? [c[0], c[1] - 4] : c));
      const bolts = four(W / 2 - 22, L / 2 - 45);
      const legs = four(a / 2 - ds / 2 - 4, b / 2 - ds / 2 - 4);
      const hold = four(a / 2 - ds / 2 - 4, b / 2 - ds - 4 - 1.6 * M);
      const box = (X, Y) => [
        [-X, -Y],
        [X, -Y],
        [X, Y],
        [-X, Y],
      ];
      const seen = (l) => points(l, 6);
      const slug = (holes.reduce((s, h) => s + h.A, 0) * tf * q.rho) / 1e6;
      return {
        warn,
        figure: {
          title: "Alt yarı, üstten",
          label: "Zar delme kalıbının yerleşimi",
          polys: [
            [box(W / 2, L / 2), "g"],
            [box(a / 2, b / 2), "a"],
            [seen(edge(rim, 0)), "s"],
            ...holes.flatMap((h) => [
              [seen(edge(h.P, h.wide)), "p"],
              [seen(h.nose), "w"],
            ]),
            ...[...posts.map((c) => [c, dp]), ...legs.map((c) => [c, ds])].map(([c, d]) => [
              seen(circleLoop(c, d)),
              "g",
            ]),
          ],
          key: [
            ["s", "Parça"],
            ["w", "Zımba"],
            ["p", "Zarın düştüğü açıklık"],
            ["a", "Taşıyıcı plaka"],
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
          rim: edge(rim, 0.8),
          holes: holes.map((h) => ({
            d: h.d && neat(h.d),
            nose: h.nose,
            head: edge(h.P, 3 - SLIP),
            recess: edge(h.P, 3.3),
            free: edge(h.P, 1),
            pass: edge(h.P, h.wide),
            drop: edge(h.P, h.wide + 2),
            wide: neat(h.wide),
          })),
          a,
          b,
          hb,
          zn,
          Hs,
          Ts,
          Tp,
          Tb,
          Tu,
          Tl,
          zp,
          zt,
          tip,
          zu,
          long,
          shut,
          open,
          M,
          ds,
          legs,
          hold,
          W,
          L,
          dp,
          db,
          posts,
          bolts,
          F,
          press,
          steel: cold ? "1.2842, 54 HRC" : "1.2344, 48 HRC",
          punch: cold ? "1.3343, 60 HRC" : "1.2344, 52 HRC",
        },
        rows: [
          ["Kalıp seti", `${W}×${L}`, "mm"],
          ["Taşıyıcı plaka", `${a}×${b}×${f2(hb + zn - z0)}`, "mm"],
          ["Parça", Q, "kg"],
          ["Delme", cold ? "soğuk" : "sıcak", cold ? "oda sıcaklığında" : `yaklaşık ${T} °C'de`],
          ["Delik", holes.length, "tek vuruşta"],
          ["Kesilen çevre", holes.reduce((s, h) => s + h.around, 0), "mm"],
          ["Kesilen kalınlık", t, `mm (${f2(miss)} mm'si kapanmama payı)`],
          ["Delme kuvveti", F / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say((F * v.SF) / 1000)} kN)`, press * 1000 >= F * v.SF],
          ["Zımbadaki basınç", worst.p, `MPa (en çok ${LIMIT[hot]})`, worst.p <= LIMIT[hot]],
          ["Zımba boyu", long, `mm, ${f2(free)} mm'si serbest`],
          ["Burkulma emniyeti", bend, "en az 2", bend >= 2],
          ["Parçanın plakaya basıncı", press1, `MPa (en çok ${say(Rm, 3)})`, press1 <= Rm],
          ["En az kurs", open, "mm"],
          ["Zar hurdası", slug, "kg, bir parçada"],
          ["Kapalı kalıp yüksekliği", shut, "mm"],
        ],
        steps: [
          ["Kesilen kalınlık", "t = tzar + n", `${f2(tf)} + ${f2(miss)} = ${f2(t)} mm`],
          [
            "Delme kuvveti",
            "F = 1,65·ΣL·t·Rm",
            `1,65·${say(holes.reduce((s, h) => s + h.around, 0))}·${f2(t)}·${say(Rm)} = ${say(F / 1000)} kN ; ${T} °C`,
          ],
          ["Pres", "Fp ≥ pay·F", `${f2(v.SF)}·${say(F / 1000)} = ${say((F * v.SF) / 1000)} kN ; ${press} kN`],
          [
            "Zımba basıncı",
            "p = F/A",
            `${say(worst.F / 1000)} kN / ${say(worst.A / 100)} cm² = ${say(worst.p, 3)} MPa`,
          ],
          ["Zımba ölçüsü", "delik - 2·0,2 mm", `${holes.map((h) => (h.d ? `Ø${f2(h.d)}` : "biçimli")).join(" ; ")} mm`],
          ["Burkulma", "S = 2,05·π²·E·I/(l²·F)", `l = ${f2(free)} mm ; S = ${say(bend, 3)}`],
          ["Ölçüler", cold ? "Soğuk ölçü" : "Lsıcak = L·(1 + çekme)", cold ? "ek pay yok" : `% ${f2(sh)} eklenir`],
        ],
      };
    },
  },
};
