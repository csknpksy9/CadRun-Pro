// Die for pressing metal powder ("Kalıp Araçları > Toz Metal"): the calculation; powdermodel.js builds the die from `out`.
// The part is one level or a hub on a flange, read by backend/powders.py: { loops: [outer, ...holes], hub: loop or null, h: [flange, hub] }. The flange lies
// above, the hub is pressed by a punch of its own from below. The die moves down to set the part free (withdrawal process).
import { need, num, roundUp, say, sel } from "./machfields";
import { circleLoop, inside, points, roundOf, toEdge, within } from "./dieshape";
import { fits, sampled } from "./extrusion";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const reach = (loop) => Math.max(...points(loop, 4).map((p) => Math.hypot(...p)));

// fill: density of the loose powder, full: without pores, P: [pressure MPa, density g/cm³]
export const POWDERS = {
  fe: {
    n: "Demir tozu (ASC100.29 türü)",
    fill: 2.98,
    full: 7.4,
    P: [
      [400, 6.75],
      [600, 7.13],
      [800, 7.29],
    ],
    rho: 7,
    s: 0.2,
  },
  fecu: {
    n: "Fe-2Cu-0,8C karışımı",
    fill: 3,
    full: 7.35,
    P: [
      [400, 6.7],
      [600, 7.06],
      [800, 7.2],
    ],
    rho: 6.9,
    s: 0.4,
  },
  316: {
    n: "Paslanmaz 316L tozu",
    fill: 2.7,
    full: 7.4,
    P: [
      [400, 6.05],
      [600, 6.5],
      [800, 6.75],
    ],
    rho: 6.5,
    s: -1.5,
  },
  cusn: {
    n: "CuSn10 bronz tozu",
    fill: 3.2,
    full: 8.2,
    P: [
      [200, 6.1],
      [300, 6.7],
      [400, 7.1],
    ],
    rho: 6.4,
    s: 0.5,
  },
};
export const PRESSES = [60, 150, 300, 600, 1000, 1600, 2000, 2500, 3500, 5000, 8000];
// Play between parts that slide in one another, on the diameter, in mm (Höganäs)
const PLAY = [
  [10, 0.012],
  [18, 0.015],
  [30, 0.018],
  [50, 0.022],
  [80, 0.026],
  [120, 0.031],
  [999, 0.036],
];
export const playOf = (d) => PLAY.find((q) => d <= q[0])[1];
const INSERTS = {
  carbide: { n: "Sert metal G40", mat: "Çelik", E: 540000, nu: 0.22, max: 600 },
  hss: { n: "1.3344 PM, 62 HRC", mat: "Çelik", E: 230000, nu: 0.3, max: 1500 },
};
const RING = { E: 210000, nu: 0.3, max: 950 }; // 1.2344, 44-46 HRC

// The pressure that brings the powder to a density: along straight lines between the points of the table and a little beyond them
export function pressureFor(P, rho) {
  let i = P.findIndex((q) => rho <= q[1]);
  i = i < 0 ? P.length - 1 : Math.max(1, i);
  const [a, b] = [P[i - 1], P[i]];
  return a[0] + ((rho - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
}
// A die insert (bore a, outside b) in a ring (outside c) that was made smaller by d on the radius, with the pressure p in the bore:
// { ps: pressure between them, bore: stress round the bore, ring: Tresca stress inside the ring }
export function shrunk({ a, b, c, d, p, ins }) {
  const w = b * b - a * a;
  const give =
    (b / ins.E) * ((b * b + a * a) / w - ins.nu) + (b / RING.E) * ((c * c + b * b) / (c * c - b * b) + RING.nu);
  const ps = (d + (b / ins.E) * ((2 * a * a * p) / w)) / give;
  return { ps, bore: (p * (b * b + a * a) - 2 * ps * b * b) / w, ring: (2 * ps * c * c) / (c * c - b * b) };
}

export const POWDERSAMPLE = {
  name: "Örnek flanşlı burç",
  powder: true,
  bends: 0,
  loops: [circleLoop([0, 0], 44), circleLoop([0, 0], 14)],
  hub: circleLoop([0, 0], 28),
  h: [7, 11],
};

export const POWDERDIES = {
  powder: {
    label: "Toz Presleme Kalıbı",
    group: "kalip",
    title: "Toz Metal Kalıpları",
    icon: "Boxes",
    // Source: Yoğunluk, boşluklar, dolum, nötr bölge, kalıp ölçüsü ve sıyırma kuvveti: Höganäs el kitabı ve AHC100.29 / ASC100.29 bilgi formu; en ince duvar: NPTEL ders notu; bilezik: kalın cidarlı silindir (Lamé); demir dışındaki tozların değerleri yaygın değerler
    note: "Metal tozunu parça biçiminde sıkıştıran kalıp. Toz kalıp boşluğuna dolar, üst ve alt zımbalar iki yandan bastırır; sonra kalıp aşağı iner ve parça alt zımbaların üstünde açıkta kalır. Göbek ve flanş için ayrı alt zımba vardır, çünkü toz yana akmaz: her basamak kendi yüksekliğiyle orantılı dolmalıdır.",
    inputs: [
      { k: "part", l: "Parça", t: "part", d: POWDERSAMPLE },
      sel(
        "metal",
        "Toz",
        "fe",
        Object.entries(POWDERS).map(([k, q]) => [k, q.n]),
      ),
      num("rho", "Pres yoğunluğu (0: toza göre)", "g/cm³", 0),
      num("e", "Kalıptan çıkınca genleşme", "%", 0.1),
      sel("fire", "Sinterlemede ölçü değişimi", "auto", [
        ["auto", "Toza göre"],
        ["own", "Yazılan"],
      ]),
      num("s", "Ölçü değişimi (küçülme eksi)", "%", 0, { when: (v) => v.fire === "own" }),
      num("fill", "Dolum yoğunluğu (0: toza göre)", "g/cm³", 0),
      num("mu", "Duvar sürtünmesi", "", 0.12),
      num("SF", "Pres emniyeti", "", 1.2),
      sel(
        "ins",
        "Kalıp göbeği",
        "carbide",
        Object.entries(INSERTS).map(([k, q]) => [k, q.n]),
      ),
    ],
    run(v) {
      const { part } = v;
      const q = POWDERS[v.metal];
      const ins = INSERTS[v.ins];
      const warn = [];
      need(part?.loops?.length && part.h, "Önce parçayı modelden okuyun");
      need(
        v.e >= 0 && v.e <= 1 && (v.fire === "auto" || Math.abs(v.s) <= 5),
        "Genleşme % 0 ile 1, ölçü değişimi % -5 ile 5 arasında olmalı",
      );
      need(v.SF >= 1 && v.mu > 0 && v.mu <= 0.3, "Pres emniyeti en az 1, sürtünme 0 ile 0,3 arasında olmalı");
      const rho = v.rho || q.rho;
      const rf = v.fill || q.fill;
      need(
        rho > q.P[0][1] - 0.5 && rho < q.full,
        `Bu tozla yaklaşık ${f2(q.P[0][1] - 0.5)} ile ${f2(q.full)} g/cm³ arası yoğunluğa basılabilir`,
      );
      need(rf > 1 && rf < rho / 1.2, "Dolum yoğunluğu pres yoğunluğundan belirgin küçük olmalı");
      const p = pressureFor(q.P, rho);
      if (p > 800)
        warn.push(`Bu yoğunluk ${say(p, 3)} MPa ister; 800 MPa'nın üstünde zımbalar çabuk yıpranır. Yoğunluğu düşürün`);
      // ---------- size of the tools: the part springs out of the die and changes in the furnace ----------
      const s = v.fire === "auto" ? q.s : v.s;
      const k = 1 / (1 + (v.e + s) / 100);
      const grow = (l) =>
        l.map((c) => ({
          ...c,
          ...(c.p1 ? { p1: c.p1.map((x) => x * k), p2: c.p2.map((x) => x * k) } : {}),
          ...(c.c ? { c: c.c.map((x) => x * k), r: c.r * k } : {}),
          ...(c.pts ? { pts: c.pts.map((w) => w.map((x) => x * k)) } : {}),
        }));
      const loops = part.loops.map(grow);
      const hub = part.hub ? grow(part.hub) : null;
      const [h2, h1] = part.h.map((x) => neat(x * k));
      const H = neat(h1 + h2);
      const [outer, ...holes] = loops;
      const Ah = holes.reduce((a, l) => a + inside(l).A, 0);
      const Ao = inside(outer).A - Ah;
      const inHub = hub ? holes.filter((l) => within(points(l, 30)[0], points(hub, 6))) : [];
      const Ai = hub ? inside(hub).A - inHub.reduce((a, l) => a + inside(l).A, 0) : 0;
      const V = Ao * h2 + Ai * h1;
      const beside = hub ? holes.filter((l) => !inHub.includes(l)) : [];
      const edge = (l, turn) => sampled(l).S.map((c) => (turn ? { ...c, u: [-c.u[0], -c.u[1]] } : c));
      const cut = (l) => fits([...edge(l), ...holes.flatMap((x) => edge(x, 1))]);
      const thin = Math.min(...cut(outer), ...(hub ? fits([...edge(hub), ...inHub.flatMap((x) => edge(x, 1))]) : []));
      const ledge = hub ? nearest(points(hub, 4), points(outer, 4)) : Infinity;
      need(thin >= 0.8, `En ince duvar ${f2(thin)} mm; toz bu kadar ince yere dolmaz (en az 1,5 mm)`);
      need(
        !beside.length || Math.min(...beside.map((l) => nearest(points(l, 6), points(hub, 4)))) >= 1.5,
        "Flanştaki delik göbeğe 1,5 mm'den yakın; zımbanın duvarı bu kadar ince olamaz",
      );
      if (thin < 1.5) warn.push(`En ince duvar ${f2(thin)} mm; toz 1,5 mm'den ince yerlere iyi dolmaz`);
      need(
        ledge >= 1.5,
        `Flanşın göbekten taşan yeri ${f2(ledge)} mm; dış alt zımbanın duvarı bu kadar ince olamaz (en az 1,5 mm)`,
      );
      if (H / thin > 6)
        warn.push(`Yükseklik en ince duvarın ${f2(H / thin)} katı; 6 katın üstünde orta kısım gevşek kalır`);
      const small = holes.map(
        (l) => 2 * Math.min(...points(l, 6).map((c) => Math.hypot(c[0] - mid(l)[0], c[1] - mid(l)[1]))),
      );
      if (small.some((d) => d < 1.5))
        warn.push("1,5 mm'den küçük delik için maça mili çok ince kalır; deliği sonradan delin");
      // ---------- filling and movement ----------
      const Q = rho / rf;
      const F = H * Q;
      const F2 = h2 * Q;
      const X = neat((F - H) / 2); // travel of the upper punch in the die; the lower ones come as far from below
      const slim = small.length ? F / Math.min(...small) : 0;
      if (slim > 5)
        warn.push(`En ince maça mili dolum derinliğinin 1/${f2(slim)}'i kadar; 1/5'ten ince mil eğilir ya da kopar`);
      need(F <= 220, `Dolum derinliği ${say(F, 3)} mm; bu kalıp tipi 220 mm'ye kadardır`);
      // ---------- forces ----------
      const N = (Ao * p) / 1000;
      const press = PRESSES.find((x) => x >= N * v.SF);
      need(press, `Pres kuvveti ${say(N / 1000, 3)} MN; listedeki en büyük pres yetmiyor`);
      const side = p / (1 + v.mu); // the powder is taken as fully plastic: the wall gets the most it can
      const rest = 0.2 * p; // pressure left on the wall when the punches are off
      const per = (l) => sampled(l).L;
      const out =
        (v.mu * rest * (per(outer) * h2 + (hub ? per(hub) * h1 : 0) + holes.reduce((a, l) => a + per(l) * H, 0))) /
        1000;
      const U = per(outer) + holes.reduce((x, l) => x + per(l), 0);
      const uneven = 1 - Math.exp((-v.mu * U * H) / 2 / Ao); // half way between the punches
      // ---------- die ----------
      const a = reach(outer);
      const wide = Math.max(8, 0.35 * a);
      const b = roundUp(a + wide, 2.5);
      const c = roundUp(Math.max(2.4 * b, b + 25), 5);
      need(c <= 260, "Kalıp bileziği 520 mm'yi aşıyor; parça bu kalıp tipi için çok büyük");
      let d = 0; // interference on the radius: until the bore is never pulled, as far as the ring can bear it
      for (let x = 0.002; x <= 0.008 * b; x += 0.002) {
        const t = shrunk({ a, b, c, d: x, p: side, ins });
        if (t.ring > RING.max) break;
        d = neat(x);
        if (t.bore <= 0) break;
      }
      const load = shrunk({ a, b, c, d, p: side, ins });
      const idle = shrunk({ a, b, c, d, p: 0, ins });
      if (load.bore > ins.max)
        warn.push(
          `Kalıp deliğinde ${say(load.bore, 3)} MPa çekme var (${ins.n} için en çok ${ins.max}); yoğunluğu düşürün ya da ${v.ins === "carbide" ? "takım çeliği göbek seçin" : "sert metal göbek seçin"}`,
        );
      if (idle.bore < -3000) warn.push("Bilezik göbeği boşta aşırı sıkıyor");
      if (!roundOf(outer))
        warn.push(
          "Hesap parçayı saran daireye göredir; köşeli boşlukta köşelerdeki gerilme daha büyüktür, köşelere en az R0,5 verin",
        );
      // ---------- how the tools are held ----------
      const Hd = roundUp(F + 30, 5);
      const E = roundUp(X + H + 2, 1); // the die goes down so far
      const pp = playOf(2 * a);
      const foot = (r) => {
        const M = r < 45 ? 6 : r < 90 ? 8 : 10;
        const [hd, hk] = { 6: [10, 6], 8: [13, 8], 10: [16, 10] }[M];
        const rb = roundUp(r + hd / 2 + 2.5, 0.5);
        return { M, hd, hk, rb, d: 2 * roundUp(rb + hd / 2 + 3, 1), t: hk + 8 };
      };
      const footI = foot(Math.max(reach(hub || outer), ...beside.map(reach)));
      const footO = hub ? foot(a) : null;
      const footU = foot(a);
      const cd = [20, 25, 32, 40, 50].find((x) => x >= 0.16 * c + 8) || 50;
      const db = cd + 10;
      const cover = c * 2 + 60; // of the ring that holds the die
      const xp = roundUp(cover / 2 + db / 2 + 5, 1);
      const W = 2 * roundUp(xp + db / 2 + 10, 5);
      const L = roundUp(Math.max(cover + 10, 2 * db + 60), 10);
      const kgs = (V * rho) / 1e6;
      // ---------- picture: half the die filled, half pressed ----------
      const R1 = hub ? reach(hub) : a;
      const central = holes.map(roundOf).find((x) => x && Math.hypot(...x.c) < 0.01);
      const r0 = central ? central.d / 2 : 0;
      const bx = (x0, x1, z0, z1) => [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ];
      const half = (m, top, z2, z1, kind) => [
        ...(r0 ? [[bx(0, m * r0, -Hd - 12, 0), "n"]] : []),
        [bx(m * a, m * b, -Hd, 0), "a"],
        [bx(m * b, m * c * 0.75 + (m * b) / 4, -Hd, 0), "g"],
        [bx(m * r0, m * (hub ? R1 : a), z1, top), kind],
        ...(hub
          ? [
              [bx(m * R1, m * a, z2, top), kind],
              [bx(m * R1, m * a, -Hd - 12, z2), "e"],
            ]
          : []),
        [bx(m * r0, m * R1, -Hd - 12, z1), "s"],
      ];
      return {
        warn,
        figure: {
          title: "Solda dolu, sağda preslenmiş",
          label: "Toz kalıbının kesiti",
          polys: [...half(-1, 0, -F2, -F, "w"), ...half(1, -X, -X - h2, -X - H, "p"), [bx(r0, a, -X, 14), "m"]],
          key: [
            ["w", "Dolan toz"],
            ["p", "Basılmış parça"],
            ["m", "Üst zımba"],
            ["s", hub ? "Göbek alt zımbası" : "Alt zımba"],
            ...(hub ? [["e", "Flanş alt zımbası"]] : []),
            ["a", "Kalıp göbeği ve bileziği"],
          ],
        },
        out: {
          name: part.name,
          powder: q.n,
          loops,
          hub,
          beside: beside.map((l) => holes.indexOf(l)),
          h1,
          h2,
          H,
          F,
          F2,
          X,
          E,
          Hd,
          a,
          b,
          c,
          d,
          cover,
          play: pp,
          rho,
          p,
          N,
          press,
          footI,
          footO,
          footU,
          cd,
          db,
          xp,
          W,
          L,
          insert: ins.n,
          k,
          e: v.e,
          s,
          bore: load.bore,
        },
        rows: [
          ["Kalıp seti", `${W}×${L}`, "mm"],
          ["Parça", kgs * 1000, `g, izdüşüm ${say(Ao / 100)} cm²`],
          ["Pres yoğunluğu", rho, `g/cm³, dolum ${f2(rf)} g/cm³`],
          ["Pres basıncı", p, "MPa (en çok 800)", p <= 800],
          ["Pres kuvveti", N, `kN (pres ${press} kN)`, press >= N * v.SF],
          ["Dolum oranı", Q, "kat"],
          ["Dolum derinliği", F, hub ? `mm, flanşta ${f2(F2)} mm` : "mm"],
          ["En ince duvar", thin / k, "mm (en az 1,5)", thin >= 1.5],
          ["Yükseklik / en ince duvar", H / thin, "(en çok 6)", H / thin <= 6],
          ...(slim ? [["Dolum derinliği / maça mili", slim, "(en çok 5)", slim <= 5]] : []),
          ["Ortadaki basınç düşüşü", uneven * 100, "%, iki yandan basarken"],
          ["Sıyırma kuvveti", out, "kN"],
          ["Kalıp boşluğu", `% ${f2((k - 1) * 100)}`, "parçaya göre"],
          ["Zımba boşluğu", pp * 1000, "µm, çapta"],
          ["Kalıp göbeği", `Ø${2 * b}×${Hd}`, `mm, bilezik Ø${2 * c}`],
          ["Sıkı geçme", 2 * d * 1000, "µm, çapta"],
          ["Kalıp deliğinde gerilme", load.bore, `MPa (en çok ${ins.max})`, load.bore <= ins.max],
          ["Bilezikte gerilme", load.ring, `MPa (en çok ${RING.max})`, load.ring <= RING.max],
        ],
        steps: [
          ["Basınç", "yoğunluk-basınç eğrisinden", `${f2(rho)} g/cm³ ; ${say(p, 3)} MPa`],
          ["Pres kuvveti", "F = p·A", `${say(p, 3)}·${say(Ao)} = ${say(N, 3)} kN`],
          ["Dolum oranı", "Q = ρpres / ρdolum", `${f2(rho)}/${f2(rf)} = ${f2(Q)}`],
          [
            "Dolum derinliği",
            "F = H·Q, her basamak ayrı",
            `${f2(H)}·${f2(Q)} = ${f2(F)} mm${hub ? ` ; flanşta ${f2(F2)} mm` : ""}`,
          ],
          ["Kalıp ölçüsü", "d = D / (1 + e + s)", `e = % ${f2(v.e)}, s = % ${f2(s)} ; ${say(k, 5)}`],
          ["Duvara basınç", "pr = p / (1 + μ)", `${say(side, 3)} MPa`],
          ["Sıyırma kuvveti", "K = μ·U·h·σkalan, σkalan = 0,2·p", `${say(out, 3)} kN`],
          [
            "Göbek ile bilezik arası",
            "kalın cidarlı silindir (Lamé), farklı E",
            `boşta ${say(idle.ps, 3)}, basarken ${say(load.ps, 3)} MPa`,
          ],
          ["Kalıp yüksekliği", "Hk = F + 25 mm kılavuz + 5 mm", `${Hd} mm`],
        ],
      };
    },
  },
};
const mid = (l) => {
  const P = points(l, 6);
  const X = P.map((c) => c[0]);
  const Y = P.map((c) => c[1]);
  return [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2];
};
// How near an outline inside another comes to it
const nearest = (P, Q) => Math.min(...P.map((p) => toEdge(p, Q)));
