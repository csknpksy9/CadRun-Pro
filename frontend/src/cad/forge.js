// Closed die forging ("Kalıp Araçları > Dövme"): the calculation; forgemodel.js builds the die from `out`. The part is the forging itself, read by
// backend/forgings.py: the dies open along +Z and part at z = 0. Two inserts hold the hot part, the flash land and the gutter; they never touch.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { points, toEdge, within } from "./dieshape";
import { barOf, blockerOf } from "./forgestage";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(3);
const pass = (x) => !!x;
// rho g/cm³ cold, sh: how much the hot part shrinks more than the die %, T: forging temperature °C, f: forging pressure against that of steel
export const FORGED = {
  C45: { n: "C45 (1.0503)", rho: 7.85, sh: 1.3, T: [1050, 1230], f: 1, mat: "C45 çelik" },
  42: { n: "42CrMo4 (1.7225)", rho: 7.85, sh: 1.3, T: [1050, 1220], f: 1.1, mat: "42CrMo4 (ıslah)" },
  16: { n: "16MnCr5 (1.7131)", rho: 7.85, sh: 1.3, T: [1050, 1230], f: 1, mat: "Çelik" },
  1.4301: { n: "X5CrNi18-10 (1.4301)", rho: 7.9, sh: 1.6, T: [1050, 1180], f: 1.5, mat: "Paslanmaz çelik" },
  6082: { n: "EN AW-6082", rho: 2.7, sh: 0.8, T: [440, 500], f: 0.5, mat: "Alüminyum", scale: 0 },
  cuzn: { n: "CuZn39Pb3", rho: 8.47, sh: 1.2, T: [650, 750], f: 0.5, mat: "Pirinç", scale: 0.5 },
};
const PRESSES = [
  1600, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000, 25000, 31500, 40000, 50000, 63000, 80000,
];
const BARS = [
  10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 42, 45, 48, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110,
  120, 130, 140, 150, 160, 180, 200,
];
// Steel between the impression and the outer edge by the depth of the impression (Uddeholm)
const WALLS = [
  [6, 12],
  [10, 20],
  [16, 32],
  [25, 40],
  [40, 56],
  [63, 80],
  [100, 110],
  [125, 130],
  [160, 160],
];
export function wallAt(h) {
  if (h <= WALLS[0][0]) return WALLS[0][1];
  for (let i = 1; i < WALLS.length; i++) {
    const [a, b] = [WALLS[i - 1], WALLS[i]];
    if (h <= b[0]) return a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
  }
  return h;
}
// Flash land for a forging of Q kg (Neuberger and Möckel): thickness and width mm
export function flashOf(Q) {
  const t = 1.13 + 0.89 * Math.sqrt(Q) - 0.017 * Q;
  return { t, w: t * (3 + 1.2 * Math.exp(-1.09 * Q)) };
}
// Gutter by the thickness of the flash: width, and how much higher than the flash it is
const GUTTERS = [
  [0.8, 25, 3],
  [1, 28, 4.5],
  [1.5, 32, 4.5],
  [2, 35, 4.5],
  [3, 40, 6.5],
  [99, 45, 8],
];
// Forging pressure on steel, N/mm² over the part and its flash land: r = width of the flash / (its thickness · mean height)
export const pressureOf = (simple, r) => 9806.65 * (simple ? 0.0354 * r ** 0.025 : 0.0538 * r ** 0.009);
export const areaOf = (P) =>
  P.reduce((x, c, i) => x + c[0] * P[(i + 1) % P.length][1] - c[1] * P[(i + 1) % P.length][0], 0) / 2;
export const round = (P) => P.reduce((x, c, i) => x + Math.hypot(c[0] - P.at(i - 1)[0], c[1] - P.at(i - 1)[1]), 0);
// A circle when the outline is one: its middle and radius
export function circular(P) {
  const X = P.map((c) => c[0]);
  const Y = P.map((c) => c[1]);
  const c = [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2];
  const R = P.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1]));
  const r = Math.max(...R);
  return P.length >= 12 && r - Math.min(...R) < 0.004 * r ? { c, r } : null;
}
// An outline grown by d, or made smaller when d is negative. Points on its shifted sides that come nearer than d to another side are left out; what stays, in order, is the new outline.
export function grown(P0, d) {
  const P = areaOf(P0) < 0 ? [...P0].reverse() : P0;
  const L = P.filter((c, i) => Math.hypot(c[0] - P.at(i - 1)[0], c[1] - P.at(i - 1)[1]) > 1e-6);
  const far = Math.abs(d);
  const step = Math.max(far / 3, round(L) / 400);
  const out = [];
  L.forEach((a, i) => {
    const b = L[(i + 1) % L.length];
    const c = L[(i + 2) % L.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    const k = Math.max(1, Math.ceil(l / step));
    for (let j = 0; j <= k; j++)
      out.push([a[0] + ((b[0] - a[0]) * j) / k + n[0] * d, a[1] + ((b[1] - a[1]) * j) / k + n[1] * d]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const n2 = [(c[1] - b[1]) / l2, (b[0] - c[0]) / l2];
    const turn = Math.atan2(n[0] * n2[1] - n[1] * n2[0], n[0] * n2[0] + n[1] * n2[1]);
    const m = turn * d > 0 ? Math.floor(Math.abs(turn) / 0.26) : 0; // round an outer corner
    for (let j = 1; j <= m; j++) {
      const t = Math.atan2(n[1], n[0]) + (turn * j) / (m + 1);
      out.push([b[0] + d * Math.cos(t), b[1] + d * Math.sin(t)]);
    }
  });
  const free = out.filter((q) => toEdge(q, L) > far - Math.max(0.02, 1e-3 * far) && within(q, L) === d < 0);
  const thin = free.filter((q, i) => Math.hypot(q[0] - free.at(i - 1)[0], q[1] - free.at(i - 1)[1]) > 0.05);
  // points along a straight side say nothing new: one stays when the line from the last one kept to the next would pass another by more than 0,004
  const kept = [];
  let from = 0;
  thin.forEach((q, i) => {
    if (!i) return kept.push(q);
    const [a, b] = [thin[from], thin[(i + 1) % thin.length]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const off = (c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l;
    if (l < 1e-9 || thin.slice(from + 1, i + 1).some((c) => off(c) > 0.004)) {
      kept.push(q);
      from = i;
    }
    return undefined;
  });
  return kept;
}

// A hub on a round flange, all walls 7°: half section [r, z]
const HUB = [
  [0, -10],
  [38.77, -10],
  [40, 0],
  [39.26, 6],
  [22.21, 6],
  [20, 24],
  [0, 24],
];
const slices = HUB.slice(1).map(([R, z], i) => [z - HUB[i][1], HUB[i][0], R]);
const ring = (r) => Array.from({ length: 72 }, (_, i) => [r * Math.cos((i * PI) / 36), r * Math.sin((i * PI) / 36)]);
export const HUBSAMPLE = {
  name: "Örnek göbekli flanş",
  mould: true,
  forge: true,
  box: [-40, -40, -10, 40, 40, 24],
  V: slices.reduce((V, [h, a, b]) => V + (PI * h * (a * a + a * b + b * b)) / 3, 0),
  A: 17000,
  proj: PI * 1600,
  s: 16,
  sm: 12,
  side: 0,
  cores: [],
  gate: { x: -40, s: 1 },
  pins: [[0, 0, -10, 12]],
  outline: [ring(40)],
  way: "z",
  steep: 0,
  spread: { way: "x", step: 80, A: [1900] },
  skirt: 0.74,
  prof: HUB,
};

// The die of one blow for the part `v.part`
function single(v) {
  const p = v.part;
  const q = FORGED[v.metal];
  const warn = [];
  need(p?.box && p.outline?.length, "Önce parçayı modelden okuyun");
  need(
    !p.side && !p.slides?.length,
    "Yan delik ya da girinti kalıptan çıkmaz; bunları modelden kaldırın, dövmeden sonra işlenir. Parça uygunsa açılma yönünü değiştirin",
  );
  need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
  need(v.SF >= 1, "Pres emniyeti en az 1 olmalı");
  need(v.tf === 0 || (v.tf >= 0.4 && v.tf <= 12), "Çapak kalınlığı 0,4 ile 12 mm arasında olmalı");
  need(v.loss >= 0 && v.loss <= 10 && v.wf >= 0, "Tufal kaybı % 0 ile 10 arasında olmalı");
  const sh = v.sh || q.sh;
  const k = 1 + sh / 100;
  const [x0, y0, z0, x1, y1, z1] = p.box.map((c) => c * k);
  const V = p.V * k ** 3;
  const Q = (p.V * q.rho) / 1e6;
  need(Q <= 45, "Bu hesap 45 kg'a kadar olan parçalar içindir");
  const rim = p.outline
    .reduce((a, P) => (Math.abs(areaOf(P)) > Math.abs(areaOf(a)) ? P : a))
    .map((c) => c.map((x) => x * k));
  const disc = circular(rim);
  const inside = disc ? PI * disc.r ** 2 : Math.abs(areaOf(rim));
  const At = p.proj * k * k;
  const web = Math.max(0, inside - At); // holes stay closed by a web as thin as the flash
  const around = disc ? 2 * PI * disc.r : round(rim);
  if (p.steep > 0.04)
    warn.push(
      `Yüzeyin % ${say(p.steep * 100, 2)} kadarı eğimsiz. Dövmede dış yüzeylere 5-7°, iç yüzeylere 7-10° eğim verin, yoksa parça kalıba yapışır`,
    );
  // ---------- flash and gutter ----------
  const norm = flashOf(Q);
  const tf = neat(v.tf || roundUp(norm.t, 0.1));
  const wf = neat(v.wf || roundUp((tf / norm.t) * norm.w, 0.5));
  const [, wg, dg] = GUTTERS.find((c) => tf <= c[0] + 1e-9);
  const tg = neat(tf + dg);
  const Vf = around * (wf * tf + 0.5 * wg * tf) + web * tf; // the gutter is reckoned half filled
  const flat = z0 > -0.2; // the parting plane is the underside: the flash lies in the upper die
  const zf = flat ? 0 : z1 < 0.2 ? -tf : -tf / 2; // and the same the other way round
  // ---------- force ----------
  const Qe = disc ? PI * disc.r ** 2 * (z1 - z0) : (x1 - x0) * (y1 - y0) * (z1 - z0);
  const S = V / Qe;
  const simple = S > 0.63;
  const hm = V / At;
  const Af = inside + around * wf;
  const pf = pressureOf(simple, wf / (tf * hm)) * q.f;
  const F = pf * Af;
  const press = PRESSES.find((x) => x * 1000 >= F * v.SF);
  need(press, `Dövme kuvveti ${say(F / 1e6, 3)} MN; listedeki en büyük pres yetmiyor`);
  // ---------- stock ----------
  const loss = v.loss || (q.scale ?? (Q < 4.5 ? 5 : Q < 11.5 ? 4 : 3));
  const Vs = ((V + Vf) / k ** 3) * (1 + loss / 100);
  const long = p.spread ? Math.max(x1 - x0, y1 - y0) / Math.min(x1 - x0, y1 - y0) : 1;
  const lie = long >= 2.2;
  const sides = 2 * (wf + 0.5 * wg) * tf; // section of the flash on both sides of a long part
  const Amax = Math.max(...(p.spread?.A || [0])) * k * k + sides;
  const mean = (V + Vf) / Math.max(x1 - x0, y1 - y0);
  const dia = upTo(lie ? 1.13 * Math.sqrt(Amax) : Math.cbrt((2 * Vs) / PI), BARS);
  const Ls = Vs / ((PI * dia * dia) / 4);
  const slim = Ls / dia;
  if (!lie && slim > 2.5)
    warn.push(`Takozun boyu çapının ${f2(slim)} katı; şişirirken bükülür. Daha kalın çubuk seçin`);
  const uneven = Amax / mean;
  const rough = lie && uneven > 1.25;
  if (rough)
    warn.push(
      `Kesit parça boyunca ${f2(uneven)} kat değişiyor; metali önce haddeleyerek ya da ön şekil kalıbında dağıtın, sonra bu kalıba koyun`,
    );
  else if (!simple && S < 0.35)
    warn.push(
      `Parça zarf hacminin yalnız % ${say(S * 100, 2)} kadarı; ince ve yüksek yerler tek vuruşta dolmayabilir. Önce ön dövme kalıbını kurun`,
    );
  // ---------- blocks ----------
  const [up, down] = [z1 - (zf + tf), zf - z0].map((h) => Math.max(0, h)); // depths of the impressions
  const side = Math.max(wallAt(Math.max(up, down)), wf + wg + 12);
  const mid = [neat((x0 + x1) / 2), neat((y0 + y1) / 2)];
  const a = roundUp(x1 - x0 + 2 * side, 10);
  const b = roundUp(y1 - y0 + 2 * side, 10);
  need(Math.max(a, b) <= 800, "Kalıp lokması 800 mm'yi aşıyor; parça bu kalıp tipi için çok büyük");
  const M = Math.min(a, b) < 180 ? 12 : Math.min(a, b) < 320 ? 16 : 20;
  const deep = 2.2 * M; // of the threads in the back of a block
  // the ejector stands under the most level place near the middle
  const spot =
    v.eject === "yes"
      ? (p.pins || [])
          .map((c) => c.map((x) => x * k))
          .filter((c) => c[3] >= 5)
          .sort((c, e) => Math.hypot(c[0], c[1]) - 0.5 * c[3] - Math.hypot(e[0], e[1]) + 0.5 * e[3])[0]
      : null;
  const de = spot ? [8, 10, 12, 16, 20, 25, 30, 40].filter((x) => x <= 2 * spot[3] - 1).at(-1) : 0;
  if (v.eject === "yes" && !spot)
    warn.push("Altta itici için yeterince düz yer yok; parça yalnız eğimleriyle ve maşayla kalıptan çıkar");
  const lift = de ? 8 : 0;
  const he = 10; // head of the ejector
  const height = (h) => roundUp(Math.max(60, 2.5 * h, h + deep + 12), 5);
  const hu = height(up);
  const hl = Math.max(height(down), de ? roundUp(down + he + lift + 20, 5) : 0);
  const seat = 5 * Math.round(0.4 * Math.min(hu, hl) * 0.2); // depth of the pockets in the shoes
  const T = roundUp(Math.max(55, seat + 2 * M + 8), 5);
  const bear = F / (a * b);
  if (bear > 300)
    warn.push(
      `Lokma pabuca ${say(bear, 3)} MPa ile basıyor; altına sertleştirilmiş dayama plakası koyun ya da lokmayı büyütün`,
    );
  // ---------- die set ----------
  const dp = Math.max(a, b) <= 220 ? 40 : Math.max(a, b) <= 380 ? 50 : 63;
  const db = dp + 15;
  const rimX = 45; // for the screws to the table of the press
  const xp = roundUp(a / 2 + db / 2 + 14, 1);
  const W = 2 * roundUp(xp + db / 2 + rimX, 5);
  const L = 2 * roundUp(Math.max(b / 2 + 15, db + 30), 5);
  const yp = L / 2 - db / 2 - 10;
  const in1 = 1.6 * M + 4;
  const hold = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (a / 2 - in1), j * (b / 2 - in1)]));
  const shut = 2 * (T - seat) + hu + hl + tf;
  const gapS = hu + hl - 2 * seat + tf; // between the shoes when shut
  // ---------- what is cut into the blocks besides the part ----------
  const local = (P) => P.map((c) => c.map(neat));
  const flash = disc ? null : local(grown(rim, wf));
  const wide = disc ? null : local(grown(rim, wf + wg));
  need(
    disc || (flash.length > 5 && wide.length > 5),
    "Çapak kanalının çevresi çizilemedi; parçanın dış çevresi çok girintili",
  );
  const ringOf = (r, P, z, h, inner) =>
    disc
      ? { t: "cyl", c: disc.c.map(neat), r: neat(r), z: neat(z), h: neat(h), ...(inner ? { inner } : {}) }
      : { t: "prism", round: 1, P, z: neat(z), h: neat(h), ...(inner ? { inner } : {}) };
  const zg = zf + tf / 2 - tg / 2;
  const far = Math.max(a, b);
  const slab = {
    t: "prism",
    P: [
      [-far, -far],
      [far, -far],
      [far, far],
      [-far, far],
    ],
    z: neat(zf),
    h: tf,
  };
  const gutter = ringOf((disc?.r || 0) + wf + wg, wide, zg, tg, ringOf((disc?.r || 0) + wf, flash, zg - 1, tg + 2));
  const land = ringOf((disc?.r || 0) + wf, flash, zf, tf);
  // ---------- picture ----------
  const dot = (c, r) => points([{ t: "circle", c, r }], 15);
  const box = (X, Y) => [
    [-X, -Y],
    [X, -Y],
    [X, Y],
    [-X, Y],
  ];
  const seen = (r, P) =>
    (disc ? dot([0, 0], r).map((c) => [c[0] + disc.c[0], c[1] + disc.c[1]]) : P).map((c) => [
      c[0] - mid[0],
      c[1] - mid[1],
    ]);
  const posts = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * xp, j * yp + (i > 0 && j > 0 ? -4 : 0)]));
  const bolts = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (W / 2 - 22), j * (L / 2 - 45)]));
  return {
    warn,
    figure: {
      title: "Alt kalıp, üstten",
      label: "Dövme kalıbının yerleşimi",
      polys: [
        [box(W / 2, L / 2), "g"],
        [box(a / 2, b / 2), "a"],
        [seen((disc?.r || 0) + wf + wg, wide), "p"],
        [seen((disc?.r || 0) + wf, flash), "w"],
        ...p.outline.map((P) => [P.map((c) => [c[0] * k - mid[0], c[1] * k - mid[1]]), "s"]),
        ...(de ? [[dot([spot[0] - mid[0], spot[1] - mid[1]], de / 2), "e"]] : []),
        ...posts.map((c) => [dot(c, dp / 2), "g"]),
      ],
      key: [
        ["s", "Parça"],
        ["w", "Çapak köprüsü"],
        ["p", "Çapak odası"],
        ["a", "Lokma"],
        ...(de ? [["e", "İtici"]] : []),
        ["g", "Pabuç ve sütun"],
      ],
    },
    out: {
      part: p,
      name: p.name,
      k,
      sh,
      metal: q.mat,
      alloy: q.n,
      tf,
      wf,
      wg,
      tg,
      zf: neat(zf),
      slab,
      gutter,
      land,
      mid,
      a,
      b,
      hu,
      hl,
      up,
      down,
      seat,
      T,
      M,
      deep,
      hold,
      W,
      L,
      dp,
      db,
      posts,
      bolts,
      gapS,
      shut,
      eject: de ? { x: neat(spot[0]), y: neat(spot[1]), z: neat(spot[2]), d: de, head: de + 8, he, lift } : null,
      steel: { 2344: "1.2344, 48 HRC", 2714: "1.2714, 42 HRC", 2367: "1.2367, 50 HRC" }[v.steel],
      press,
      F,
      T0: q.T,
      stock: { d: dia, L: Ls },
      need: { block: !simple, bar: rough, lie, uneven },
      // cold: metal over the land, all flash, its section on both sides of a long part
      Vl: (around * wf * tf) / k ** 3,
      Vf: Vf / k ** 3,
      sides: sides / k ** 2,
      loss,
    },
    rows: [
      ["Kalıp seti", `${W}×${L}`, "mm"],
      ["Lokma", `${a}×${b}`, `mm, yükseklik üst ${hu}, alt ${hl}`],
      ["Parça", Q, "kg"],
      ["Çekme payı", sh, "%"],
      ["Çapak köprüsü", `${f2(wf)}×${f2(tf)}`, `mm, en/kalınlık ${f2(wf / tf)}`],
      ["Çapak odası", `${wg}×${f2(tg)}`, "mm"],
      ["Çapak", (Vf * q.rho) / k ** 3 / 1e6, `kg (parçanın % ${say((Vf / V) * 100, 2)} kadarı)`],
      ["Karmaşıklık", S, simple ? "zarf hacmine oranı, yalın" : "zarf hacmine oranı, karmaşık (0,63 ve altı)"],
      ["Dövme alanı", Af / 100, "cm², çapak köprüsüyle"],
      ["Dövme basıncı", pf, "MPa"],
      ["Dövme kuvveti", F / 1000, "kN"],
      ["Seçilen pres", press, `kN (gereken ${say((F * v.SF) / 1000)} kN)`, pass(press * 1000 >= F * v.SF)],
      ["Takoz", `Ø${dia}×${f2(Ls)}`, `mm, ${say((Vs * q.rho) / 1e6, 3)} kg, ${lie ? "yatık" : "dik"} konur`],
      ...(lie
        ? [["Kesit değişimi", uneven, "en büyük / ortalama (en çok 1,25)", pass(!rough)]]
        : [["Takozun boy/çap oranı", slim, "(en çok 2,5)", pass(slim <= 2.5)]]),
      ["Malzemeden yararlanma", (p.V / Vs) * 100, "%"],
      [
        "Vuruş sırası",
        rough
          ? simple
            ? "ön şekil, bitirme"
            : "ön şekil, ön dövme, bitirme"
          : simple
            ? "yalnız bitirme"
            : "ön dövme, bitirme",
        "",
      ],
      ["Dövme sıcaklığı", `${q.T[0]}-${q.T[1]}`, "°C, kalıp 150-250 °C"],
      ["Kalıbın dış duvarı", side, `mm (en az ${f2(wallAt(Math.max(up, down)))})`],
      ["Lokmanın pabuca basıncı", bear, "MPa (en çok 300)", pass(bear <= 300)],
      ...(de ? [["Alt itici", `Ø${de}`, `mm, yolu ${lift} mm`]] : []),
      ["Kapalı kalıp yüksekliği", shut, "mm"],
    ],
    steps: [
      [
        "Çapak kalınlığı",
        "t = 1,13 + 0,89·√Q − 0,017·Q",
        `Q = ${say(Q)} kg ; ${f2(norm.t)} mm${v.tf ? ` ; yazılan ${f2(tf)} mm` : ""}`,
      ],
      ["Çapak eni", "w/t = 3 + 1,2·e^(−1,09·Q)", `${f2(norm.w / norm.t)} ; ${f2(wf)} mm`],
      ["Karmaşıklık", "S = V/Vzarf", `${say(V / 1000)}/${say(Qe / 1000)} = ${say(S, 3)}`],
      ["Ortalama yükseklik", "hm = V/A", `${say(V / 1000)} cm³ / ${say(At / 100)} cm² = ${f2(hm)} mm`],
      [
        "Dövme kuvveti",
        simple ? "F = 0,0354·(w/(t·hm))^0,025·A" : "F = 0,0538·(w/(t·hm))^0,009·A",
        `${say(pf, 3)} MPa · ${say(Af / 100)} cm² = ${say(F / 1000)} kN${q.f !== 1 ? ` ; çeliğe göre ${f2(q.f)} kat` : ""}`,
      ],
      [
        "Takoz",
        "V = (Vparça + Vçapak)·(1 + tufal)",
        `(${say(p.V / 1000)} + ${say(Vf / k ** 3 / 1000)})·${f2(1 + loss / 100)} = ${say(Vs / 1000)} cm³`,
      ],
      ["Çubuk çapı", lie ? "d = 1,13·√Aenbüyük" : "d = ∛(2·V/π), boy çapın iki katı", `Ø${dia} mm, boy ${f2(Ls)} mm`],
      ["Lokma yüksekliği", "H = 2,5·h, en az 60 mm", `h = ${f2(up)} ve ${f2(down)} ; ${hu} ve ${hl} mm`],
    ],
  };
}

// The finishing die, or the die of a blow before it: that one is reckoned for a part of its own, out of the finished one
function staged(v) {
  const last = single(v);
  const { need: why, stock, tf } = last.out;
  const p = v.part;
  const q = FORGED[v.metal];
  if (!v.stage || v.stage === "final") return last;
  const block = v.stage === "block";
  need(
    block || why.lie,
    "Ön şekil yalnız boyu eninin 2,2 katını geçen parçalarda gerekir; bu parçada takoz dik konup ezilir",
  );
  const early = block ? blockerOf(p, last.out) : barOf(p, last.out);
  const tb = neat(Math.min(12, roundUp(1.5 * tf, 0.5)));
  const r = single({ ...v, part: early, tf: tb, wf: 3 * tb, eject: block ? v.eject : "no" });
  const gone = [
    "Çapak",
    "Takoz",
    "Kesit değişimi",
    "Takozun boy/çap oranı",
    "Malzemeden yararlanma",
    "Vuruş sırası",
    "Parça",
  ];
  const kept = (L, out) => L.filter((c) => !out.includes(c[0]));
  const warn = r.warn.filter((w) => !/^(Kesit parça|Parça zarf|Takozun boyu)/.test(w));
  if (block && early.early.k[2] >= 1.15)
    warn.push("Ön dövme yüksekliği % 15 ile sınırlandı; kalan metal ön dövmenin çapağına gider");
  if (!block && !why.bar)
    warn.push("Kesit parça boyunca az değişiyor; ön şekil kalıbı gerekmeyebilir, takoz doğrudan dövülebilir");
  if (early.bent > 0.5)
    warn.push("Parçanın ekseni eğri; ön şekil verilmiş çubuk dövülmeden önce bükülmeli, bükme kalıbı burada kurulmaz");
  const [kx, ky, kz] = early.early?.k || [];
  const Vall = p.V + last.out.Vf;
  return {
    ...r,
    warn,
    out: { ...r.out, stage: v.stage, stock, early: early.early || { split: 1 }, name: p.name },
    rows: [
      ...last.rows.filter((c) => ["Parça", "Vuruş sırası", "Takoz"].includes(c[0])),
      ...(block
        ? [
            ["Planda dar", early.gap, "mm, her yandan (0,5 - 1)"],
            ["Bitirmeden yüksek", (kz - 1) * 100, "% (en çok 15)"],
            ["Ön dövmenin köşe yarıçapı", early.early.r, "mm"],
          ]
        : [
            ["Ön şeklin çapı", `Ø${f2(early.dmin)} - Ø${f2(early.dmax)}`, "mm"],
            ["Ön şeklin boyu", early.bar.prof.at(-1)[0] - early.bar.prof[0][0], "mm"],
            ["Kesit değişimi", why.uneven, "en büyük / ortalama"],
          ]),
      ["Ön biçimin ağırlığı", (early.V * q.rho) / 1e6, `kg (çapaklı parça ${say((Vall * q.rho) / 1e6, 3)} kg)`],
      ...kept(r.rows, gone),
    ],
    steps: [
      ...(block
        ? [
            [
              "Ön dövmenin eni",
              "kx = 1 − 2c/X ; ky = 1 − 2c/Y",
              `c = ${f2(early.gap)} mm ; ${say(kx, 4)} ; ${say(ky, 4)}`,
            ],
            [
              "Ön dövmenin yüksekliği",
              "kz = (V + Vköprü)/(V·kx·ky), en çok 1,15",
              `(${say(p.V / 1000)} + ${say(last.out.Vl / 1000)}) cm³ ; ${say(kz, 4)}`,
            ],
            ["Köşe yarıçapı", "r = 1,2·R + 3,2, en çok h/4", `R = 2 mm ; ${f2(early.early.r)} mm`],
          ]
        : [
            [
              "Ön şeklin çapı",
              "d = 2·√((A + Açapak)/π)",
              `her kesitte ayrı ; Ø${f2(early.dmin)} - Ø${f2(early.dmax)} mm`,
            ],
          ]),
      ["Ön vuruşun çapağı", "t = 1,5·t(bitirme) ; w = 3·t", `${f2(tf)} mm ; ${f2(tb)}×${f2(3 * tb)} mm`],
      ...kept(r.steps, ["Çapak kalınlığı", "Çapak eni", "Takoz", "Çubuk çapı"]),
    ],
  };
}

export const FORGES = {
  forge: {
    label: "Dövme Kalıbı",
    group: "kalip",
    title: "Dövme Kalıpları",
    icon: "Boxes",
    // Source: Çapak: Neuberger ve Möckel; dövme kuvveti, bozulma ve tufal: ODTÜ tezi 1060193 (DFRA ve NADF); blok duvarı ve yüksekliği: Uddeholm dövme kılavuzu; çapak odası: IOP MSE 149; akma oranları ve çekme payları yaygın değerler
    note: "Sıcak dövme için kapalı kalıp, krank ya da hidrolik preste. Isıtılan takoz iki kalıp lokmasının arasında ezilir; artan metal ince çapak köprüsünden geçip çapak odasına akar, köprü boşluğun dolmasını sağlar. Model, eğimleri ve köşe yarıçaplarıyla dövülmüş parçanın kendisi olmalıdır.",
    inputs: [
      { k: "part", l: "Dövme parça", t: "part", d: HUBSAMPLE },
      sel(
        "metal",
        "Malzeme",
        "C45",
        Object.entries(FORGED).map(([k, q]) => [k, q.n]),
      ),
      sel("stage", "Kurulacak kalıp", "final", [
        ["final", "Bitirme kalıbı"],
        ["block", "Ön dövme kalıbı"],
        ["bar", "Ön şekil kalıbı"],
      ]),
      num("sh", "Çekme payı (0: malzemeye göre)", "%", 0),
      num("tf", "Çapak kalınlığı (0: ağırlığa göre)", "mm", 0),
      num("wf", "Çapak köprüsünün eni (0: ağırlığa göre)", "mm", 0),
      num("SF", "Pres emniyeti", "", 1.25),
      num("loss", "Tufal kaybı (0: ağırlığa göre)", "%", 0),
      sel("eject", "Alt itici", "yes", [
        ["yes", "Var"],
        ["no", "Yok"],
      ]),
      sel("steel", "Lokma çeliği", "2344", [
        ["2344", "1.2344, 48 HRC"],
        ["2714", "1.2714, 42 HRC"],
        ["2367", "1.2367, 50 HRC"],
      ]),
    ],
    run: staged,
  },
};
