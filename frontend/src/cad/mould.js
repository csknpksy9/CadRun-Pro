// Two-plate injection moulds ("Kalıp Araçları > Plastik"): the calculation; mouldmodel.js builds the mould from `out`.
// The part comes from backend/mouldpart.py: it opens along +Z, the halves meet at z = 0, the middle of its box is on the axis, and it
// shrinks onto the core below. In the mould the core is on the moving side, the gate of the part looks towards the sprue at x = 0.
import { BOARD, HEATER, LOAD, POT, RESINS, chamber, deepPressure, heaters, pot, potSize } from "./mouldset";
import { HOT, hotRunner, manifoldLine, manifoldOf, nozzleFor } from "./mouldhot";
import { PLATE3, edges, threePlates } from "./mould3";
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { points } from "./dieshape";
import { kitOf, kitRows } from "./mouldkit";
import { RETURN, returnSprings, springRound, springRows, springSteps } from "./mouldspring";
import { STRIP, strips } from "./mouldstrip";
import {
  ARM,
  HEEL,
  STOP,
  cylinderRows,
  cylinderSteps,
  channelsPast,
  facesOf,
  lowest,
  on,
  placeSlides,
  seen,
  slideInputs,
  slideSizes,
  windows,
} from "./mouldslide";

import {
  GUIDE,
  channelsBeside,
  liftForce,
  liftRows,
  liftSizes,
  liftSteps,
  liftsAsked,
  liftDiscs,
  liftsFit,
  moved as laid,
  pinClear,
  plan,
} from "./mouldlift";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const pass = (x) => !!x;
// al: thermal diffusivity mm²/s, Tm, Tw, Te: temperature of the melt, of the mould wall and when the part is pushed out, sh: shrinkage %, K: how much
// harder the melt flows than PE, rho: density, E: modulus when pushed out, cp: heat capacity kJ/kgK, g: gate depth to wall, n: gate width constant, v: vent depth,
// eats: what wears the steel. Melt and mould temperatures of SAN, PE-LD, PVC and PA 6 GF: published processing guides; their heat values, E, K: common values
export const PLASTICS = {
  ABS: {
    n: "ABS",
    al: 0.09,
    Tm: 235,
    Tw: 60,
    Te: 89,
    sh: 0.6,
    K: 1.5,
    rho: 1.05,
    E: 900,
    cp: 2.1,
    g: 0.55,
    w: 0.7,
    v: 0.05,
  },
  PP: {
    n: "PP",
    al: 0.095,
    Tm: 235,
    Tw: 40,
    Te: 80,
    sh: 1.5,
    K: 1,
    rho: 0.905,
    E: 400,
    cp: 2.6,
    g: 0.5,
    w: 0.7,
    v: 0.02,
  },
  HDPE: {
    n: "PE-HD",
    al: 0.12,
    Tm: 240,
    Tw: 40,
    Te: 75,
    sh: 2,
    K: 1,
    rho: 0.955,
    E: 250,
    cp: 2.8,
    g: 0.45,
    w: 0.6,
    v: 0.02,
  },
  PS: {
    n: "PS",
    al: 0.105,
    Tm: 220,
    Tw: 40,
    Te: 80,
    sh: 0.5,
    K: 1,
    rho: 1.05,
    E: 1300,
    cp: 1.9,
    g: 0.5,
    w: 0.6,
    v: 0.03,
  },
  PC: {
    n: "PC",
    al: 0.092,
    Tm: 300,
    Tw: 90,
    Te: 130,
    sh: 0.6,
    K: 1.8,
    rho: 1.2,
    E: 1300,
    cp: 1.9,
    g: 0.65,
    w: 0.8,
    v: 0.04,
  },
  PA6: {
    n: "PA 6",
    al: 0.085,
    Tm: 255,
    Tw: 75,
    Te: 130,
    sh: 1.3,
    K: 1.3,
    rho: 1.13,
    E: 600,
    cp: 2.4,
    g: 0.45,
    w: 0.7,
    v: 0.015,
  },
  PA66: {
    n: "PA 66",
    al: 0.082,
    Tm: 285,
    Tw: 75,
    Te: 150,
    sh: 2,
    K: 1.3,
    rho: 1.14,
    E: 600,
    cp: 2.5,
    g: 0.45,
    w: 0.7,
    v: 0.015,
  },
  POM: {
    n: "POM",
    al: 0.09,
    Tm: 210,
    Tw: 85,
    Te: 125,
    sh: 2.2,
    K: 1.5,
    rho: 1.41,
    E: 900,
    cp: 2.2,
    g: 0.6,
    w: 0.7,
    v: 0.015,
  },
  PMMA: {
    n: "PMMA",
    al: 0.105,
    Tm: 235,
    Tw: 65,
    Te: 90,
    sh: 0.3,
    K: 1.6,
    rho: 1.18,
    E: 1200,
    cp: 1.9,
    g: 0.65,
    w: 0.8,
    v: 0.04,
  },
  PBT: {
    n: "PBT",
    al: 0.08,
    Tm: 255,
    Tw: 65,
    Te: 135,
    sh: 1.3,
    K: 1.35,
    rho: 1.31,
    E: 800,
    cp: 2,
    g: 0.5,
    w: 0.7,
    v: 0.015,
  },
  SAN: {
    n: "SAN",
    al: 0.09,
    Tm: 235,
    Tw: 50,
    Te: 85,
    sh: 0.4,
    K: 1.3,
    rho: 1.08,
    E: 1300,
    cp: 1.9,
    g: 0.55,
    w: 0.65,
    v: 0.04,
  },
  LDPE: {
    n: "PE-LD",
    al: 0.11,
    Tm: 215,
    Tw: 30,
    Te: 65,
    sh: 2,
    K: 1,
    rho: 0.92,
    E: 120,
    cp: 2.7,
    g: 0.45,
    w: 0.6,
    v: 0.02,
  },
  PVC: {
    n: "PVC, sert",
    al: 0.08,
    Tm: 195,
    Tw: 35,
    Te: 65,
    sh: 0.2,
    K: 2,
    rho: 1.39,
    E: 1500,
    cp: 1.5,
    g: 0.65,
    w: 0.8,
    v: 0.04,
    eats: "gas",
  },
  PA6GF: {
    n: "PA 6, %30 cam elyaflı",
    al: 0.1,
    Tm: 275,
    Tw: 85,
    Te: 150,
    sh: 0.5,
    K: 1.5,
    rho: 1.36,
    E: 2500,
    cp: 1.8,
    g: 0.55,
    w: 0.8,
    v: 0.02,
    eats: "glass",
  },
};
// Mould units: width, risers, pillar, screw, return pin, the two ejector plates, clamping plate, how far it stands out, locating ring
export const UNITS = [
  [156, 31, 14, 8, 10, 10, 12, 20, 20, 90],
  [196, 31, 14, 8, 10, 10, 12, 20, 25, 90],
  [246, 36, 18, 10, 12, 12, 16, 26, 25, 100],
  [296, 46, 24, 12, 14, 12, 16, 26, 25, 100],
  [346, 46, 24, 12, 16, 16, 20, 26, 25, 125],
  [396, 56, 30, 16, 16, 16, 20, 36, 25, 125],
  [446, 56, 30, 16, 20, 20, 26, 36, 25, 125],
  [496, 56, 32, 16, 20, 20, 26, 36, 25, 160],
  [546, 56, 32, 16, 20, 20, 26, 36, 25, 160],
  [596, 56, 32, 16, 20, 20, 26, 36, 25, 160],
];
// Wider ones for 8 and 16 cavities
export const WIDER = [
  [696, 66, 32, 16, 20, 26, 36, 46, 25, 160],
  [796, 66, 32, 16, 20, 26, 36, 46, 25, 160],
];
export const LONGER = [746, 796, 846, 896];
export const LONG = [156, 196, 246, 296, 346, 396, 446, 496, 546, 596, 646, 696];
export const PLATES = [26, 36, 46, 56, 66, 76, 86, 96, 116, 136, 156, 196];
export const RISERS = [46, 56, 66, 76, 86, 96, 106, 126, 146, 166, 196];
const PRESSES = [250, 350, 500, 800, 1000, 1200, 1500, 1800, 2000, 2500, 3000, 3500, 4000, 5000, 6500, 8000, 10000];
const PINS = [2, 2.5, 3, 4, 5, 6, 8, 10, 12];
export const HEADS = { 6: [10, 6], 8: [13, 8], 10: [16, 10], 12: [18, 12], 16: [24, 16] };
export const coolingTime = (s, q) =>
  ((s * s) / (PI * PI * q.al)) * Math.log(((4 / PI) * (q.Tm - q.Tw)) / (q.Te - q.Tw));
// The force that pushes a shrunken sleeve off its core of the height L: friction · E · strain · wall · 2πL (Menges)
export const pushOff = (mu, E, strain, s, L) => mu * E * strain * s * 2 * PI * L;

const grid = () => {
  const P = [];
  for (let x = -24; x <= 24; x += 4)
    for (let y = -14; y <= 14; y += 4) P.push([x, y, 18, Math.min(12, 28 - Math.abs(x), 18 - Math.abs(y))]);
  return P;
};
const R4 = (x, y) => [
  [-x, -y],
  [x, -y],
  [x, y],
  [-x, y],
];
export const MOULDSAMPLE = {
  name: "Örnek kapak",
  mould: true,
  box: [-30, -20, 0, 30, 20, 20],
  V: 11712,
  A: 12112,
  proj: 2400,
  s: 2,
  sm: 1.934,
  side: 0,
  cores: [18],
  rim: { len: 184, n: 1, apart: null },
  gate: { x: -30, s: 1 },
  top: [0, 0, 20, 12],
  pins: grid(),
  outline: [R4(30, 20), R4(28, 18)],
  way: "z",
  box2: [28, 18, 18],
};
// The points of a list that lie farthest from one another
export function farthest(L, n, apart) {
  const out = L.length ? [L.reduce((a, b) => (Math.hypot(b[0], b[1]) > Math.hypot(a[0], a[1]) ? b : a))] : [];
  while (out.length < n) {
    let best = null;
    let far = apart;
    for (const p of L) {
      const d = Math.min(...out.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
      if (d > far) {
        far = d;
        best = p;
      }
    }
    if (!best) break;
    out.push(best);
  }
  return out;
}

// The plate under the core bends between the risers under the force F: support columns where nothing is in the way, then a thicker plate.
// beside: half length of the inserts, blocked: [x, y, r] of what the columns must not meet
export const SAG = 0.02;
export function stiffen({ T0, F, W, R, L, beside, blocked, many }) {
  const span = W - 2 * R;
  const bend = (T, ln) => (5 * F * ln ** 3) / (384 * 210000 * ((L * T ** 3) / 12) * 0.5);
  const dsup = W >= 296 ? 40 : 30;
  const sup = [];
  if (bend(T0, span) > SAG) {
    const C = [];
    for (let x = 0; x <= span / 6; x += 2)
      for (let y = 0; y <= L / 2 - dsup / 2 - 8; y += 2)
        if (
          [x, y].every((c) => !c || 2 * c >= dsup + 2) && // nor each other
          [1, -1].every((i) =>
            [1, -1].every((j) => blocked.every((c) => Math.hypot(c[0] - i * x, c[1] - j * y) >= c[2] + dsup / 2)),
          )
        )
          C.push([x, y]);
    C.sort((g, h) => g[0] - h[0] || Math.abs(g[1] - beside / 2) - Math.abs(h[1] - beside / 2));
    if (C.length) {
      const [x, y] = C[0];
      [1, -1].forEach((j) =>
        (x ? [1, -1] : [0]).forEach((i) => {
          if (!sup.some((c) => c[0] === i * x && c[1] === j * y)) sup.push([i * x, j * y]);
        }),
      );
    }
  }
  // wide moulds stand on two rows of columns, as near to a third of the span as the pins let them
  if (many) {
    const open = (x, y) =>
      [1, -1].every((i) =>
        [1, -1].every((j) => blocked.every((c) => Math.hypot(c[0] - i * x, c[1] - j * y) >= c[2] + dsup / 2)),
      );
    let best = null;
    for (let x = Math.ceil(dsup / 2 + 1); x <= span / 4; x++) {
      const Y = [];
      for (let y = 0; y <= beside && Y.length < 3; y += 2)
        if ((!y || 2 * y >= dsup + 2) && (!Y.length || y - Y.at(-1) >= beside / 2.5) && open(x, y)) Y.push(y);
      if (!Y.length || Y.at(-1) < beside / 3) continue; // one short row does not carry the length
      const ln = Math.max(2 * x, span / 2 - x);
      if (!best || ln < best.ln) best = { ln, x, Y };
    }
    if (best && bend(T0, span) > SAG) {
      sup.length = 0;
      for (const y of best.Y) for (const j of y ? [1, -1] : [1]) for (const i of [1, -1]) sup.push([i * best.x, j * y]);
      const T = PLATES.find((t) => t >= T0 && bend(t, best.ln) <= SAG) || PLATES.at(-1);
      return { T, T0, sag: bend(T, best.ln), sup, dsup, bend, free: best.ln };
    }
  }
  const free = sup.length ? span / 2 : span;
  const T = PLATES.find((t) => t >= T0 && bend(t, free) <= SAG) || PLATES.at(-1);
  return { T, T0, sag: bend(T, free), sup, dsup, bend, free };
}

// One insert for all cavities: what stands in the cell of each becomes one list about the middle of the mould, and `cell` keeps the cells
function joined({ a, b, shift, cav, cols, Xi, Yi, cool, hold, pins }) {
  const spread = (P) =>
    cav.flatMap(([cx, cy, t]) => P.map(([x, y, ...c]) => [cx + t * x, cy + t * y, ...c].map((v) => +v.toFixed(4))));
  return {
    cell: { a, b, shift, cav },
    a: 2 * Xi,
    b: 2 * Yi,
    shift: [0, 0],
    cav: [[0, 0, 1]],
    cols: [0],
    rows: [0],
    cool: cols.flatMap((c) => cool.map((x) => +(c + x).toFixed(2))).sort((g, h) => g - h),
    hold: spread(hold),
    pins: spread(pins),
  };
}

export const MOULDS = {
  mould: {
    label: "Plastik Enjeksiyon Kalıbı",
    group: "kalip",
    title: "Plastik Kalıpları",
    icon: "Boxes",
    // Source: Soğuma: plaka bağıntısı; itme: Menges; yolluk ağzı: w = n·√A/30; akış katsayıları ve ölçü kuralları yayımlanmış tasarım kılavuzlarından; kalıp seti ölçüleri yaygın sıralardan
    note: "İki ya da üç plakalı kalıp. Yan delikler için eğik pimli ya da hidrolik silindirli yan maçalar, içe bakan tırnaklar için eğik iticiler kurulur. Dişi ve erkek lokmalar parçanın çekme payı eklenmiş modelinden kesilir, plakalara gömülür. Parçayı itici pimler ya da sıyırıcı plaka iter. Tek gözde yolluk doğrudan parçaya, çok gözde ayırma yüzeyinden yandan ya da üç plakalı kalıpta üstten nokta yollukla ya da sıcak yollukla girer.",
    inputs: [
      { k: "part", l: "Plastik parça", t: "part", d: MOULDSAMPLE },
      sel(
        "plastic",
        "Plastik",
        "ABS",
        Object.entries(PLASTICS).map(([k, q]) => [k, q.n]),
      ),
      sel("n", "Göz sayısı", "2", [
        ["1", "1"],
        ["2", "2"],
        ["4", "4"],
        ["8", "8"],
        ["16", "16"],
      ]),
      sel("eject", "Parçayı iten", "pins", [
        ["pins", "İtici pimler"],
        ["plate", "Sıyırıcı plaka"],
      ]),
      sel(
        "home",
        "İticiyi geri getiren",
        "pins",
        [
          ["pins", "Geri itme pimleri"],
          ["spring", "Pimler ve yaylar"],
        ],
        { when: (v) => v.eject !== "plate" },
      ),
      sel(
        "runner",
        "Yolluk",
        "side",
        [
          ["side", "Yandan, iki plakalı"],
          ["top", "Üstten, üç plakalı"],
          ["hot", "Sıcak yolluk"],
        ],
        { when: (v) => v.n !== "1" },
      ),
      sel(
        "insert",
        "Lokmalar",
        "own",
        [
          ["own", "Her göze ayrı"],
          ["one", "Bütün gözlere tek"],
        ],
        { when: (v) => v.n !== "1" && v.runner === "side" && v.eject !== "plate" },
      ),
      num("sh", "Çekme payı (0: plastiğe göre)", "%", 0),
      num("s", "Et kalınlığı (0: modelden)", "mm", 0),
      num("P1", "Göz basıncı, kolay akan plastikte", "bar", 250),
      num("SF", "Kapama emniyeti", "", 1.1),
      num("mu", "Plastikle çelik arasında sürtünme", "", 0.4),
      num("idle", "Dolum, açma ve itme süresi", "s", 7),
      num("dT", "Suyun ısınması", "°C", 3),
      ...slideInputs(20),
      sel("steel", "Lokma çeliği", "2343", [
        ["2343", "1.2343, 52 HRC"],
        ["2311", "1.2311, ön sertleştirilmiş"],
        ["2083", "1.2083, 52 HRC (paslanmaz)"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const pressed = v.process === "press"; // compression of thermosets: the core closes a chamber of loose compound
      const moved = v.process === "transfer"; // the compound is pressed out of a pot
      const set = pressed || moved;
      const q = (set ? RESINS : PLASTICS)[v.plastic];
      need(q, "Reçineyi seçin");
      const n = +v.n;
      const third = n > 1 && v.runner === "top"; // three plates, pin points from above
      const heated = n > 1 && v.runner === "hot"; // a hot nozzle over each part
      const above = third || heated;
      const warn = [];
      need(p?.box, "Önce parçayı modelden okuyun");
      const hooks = !!p.lifts?.length;
      need(
        !p.side || hooks,
        `Parçada tek eksende çalışan yan maça ve eğik iticilerle çıkmayan ${p.side} yer var (iç kaburgada delik, iki eksende yan delik ya da tırnak gibi); o yerleri değiştirin ya da açılma yönünü elle seçin`,
      );
      need(n === 1 || !(p.slides?.length > 1), "Parçanın birden çok yanında maça var; tek gözlü kalıp seçin");
      const many = n > 4; // groups of four with a runner that branches evenly
      need(
        !many || (!set && !above && v.eject !== "plate" && !p.slides?.length && !hooks),
        "8 ve 16 göz yalnız yandan yolluklu, itici pimli, yan maçasız kalıpta kurulur; göz sayısını ya da seçenekleri değiştirin",
      );
      need(v.sh >= 0 && v.sh <= 5, "Çekme payı % 0 ile 5 arasında olmalı");
      need(v.P1 >= 50 && v.P1 <= 1500, "Göz basıncı 50 ile 1500 bar arasında olmalı");
      need(v.SF >= 1, "Kapama emniyeti 1 ya da daha büyük olmalı");
      need(v.mu > 0 && v.mu <= 1.5, "Sürtünme katsayısı 0 ile 1,5 arasında olmalı");
      need(v.dT > 0, "Suyun ısınması sıfırdan büyük olmalı");
      need(v.idle >= 0, "Süre eksi olamaz");
      const sh = v.sh || q.sh;
      const k = 1 + sh / 100;
      const s = v.s || p.s;
      need(s >= 0.4 && s <= 12, `Et kalınlığı ${f2(s)} mm; bu hesap 0,4 ile 12 mm arası içindir`);
      const [x0, y0, z0, x1, y1, z1] = p.box.map((c) => c * k);
      const w = x1 - x0;
      const l = y1 - y0;
      const V = p.V * k ** 3;
      const A = p.A * k * k;
      const proj = p.proj * k * k;
      // ---------- cooling channels and inserts ----------
      const d = set ? HEATER : s <= 2 ? 8 : s <= 4 ? 10 : 12;
      const near = 1.75 * d;
      const deep = Math.max(z1, -z0);
      const m = roundUp(Math.max(18, 12 + 0.3 * deep), 1);
      if (pressed)
        need(
          z0 > -0.5,
          "Parçanın kenarı ayırma düzleminin altına iniyor; zımba toz boşluğuna giremez, transfer kalıbını seçin",
        );
      else if (n === 1) need(p.top, "Yolluğun gireceği düz bir yer bulunamadı; 2 gözlü kalıp seçin");
      else if (!above && !pressed)
        need(
          p.gate,
          "Ayırma düzeyinde yolluğun gireceği yer bulunamadı; üstten ya da sıcak yolluk ya da tek gözlü kalıp seçin",
        );
      const spot = n === 1 && !pressed ? p.top.map((c) => c * k) : [0, 0];
      const half = [Math.max(x1 - spot[0], spot[0] - x0), Math.max(y1 - spot[1], spot[1] - y0)];
      const nozzle = heated ? nozzleFor((V * q.rho) / 1000, q.K) : null;
      const apart = d / 2 + (nozzle ? nozzle.wide / 2 + 2 : 6); // from the axis of a drop to the axis of a channel
      const beside = above && p.top ? Math.abs(p.top[0] * k) + apart + d / 2 + 18 : 0; // a channel fits between the drop and the screws
      const shift = [spot[0], spot[1]];
      const sprung = v.home === "spring" && v.eject !== "plate" && !set;
      need(
        !sprung || !hooks,
        "Geri itme yayı eğik iticiyle birlikte kurulmuyor; iticiyi geri getiren olarak pimleri seçin",
      );
      const round = (rp) => (sprung ? springRound(rp)[0] / 2 : rp / 2); // what stands round the axis of a return pin
      const aloof = (rp) => Math.max(rp / 2 + 5, 11, sprung ? round(rp) + 1 : 0); // from that axis to the edge of the ejector plates
      const way0 = roundUp(Math.max(...p.cores.map((h) => h * k), z1 > 0 ? 5 : 0, 5) + 8, 1); // of the ejector plate
      if (hooks) liftsAsked(p, { plated: v.eject === "plate", set, n, above });
      const under = roundUp(roundUp(Math.max(-z0, 0) + near, 0.5) + 1.5 * d, 1); // height of the core insert below the parting plane
      const lift = hooks ? liftSizes(p.lifts, { k, shift, travel: way0 }) : null;
      const lean = (lift?.L || []).map((c) => plan(lift, c, -under, c.top)).flatMap((c) => [-c[0], c[2]]);
      const inM0 = 8;
      const wins = windows(p.slides || [], k, shift);
      const crossing = wins.filter((c) => c.ax);
      const a =
        2 *
        roundUp(
          Math.max(
            half[0] + m,
            beside,
            ...lean.map((x) => x + 4),
            ...crossing.map((c) => Math.abs(c.y) + c.win / 2 + 20),
          ),
          1,
        );
      const b =
        2 *
        roundUp(
          Math.max(
            half[1] + m,
            ...wins.filter((c) => !c.ax).map((c) => Math.abs(c.y) + c.win / 2 + 20),
            ...(lift?.L || []).map((c) => Math.abs(c.y) + c.w / 2 + GUIDE.side + 2 + HEADS[inM0][0] / 2 + 1.5 * inM0),
          ),
          1,
        );
      const plated = v.eject === "plate";
      need(
        !set || !wins.length,
        "Yan delikli parçada sıkıştırma ve transfer kalıbı kurulmaz; delikleri modelden kaldırıp sonradan delin",
      );
      if (plated) {
        need(p.rim !== undefined, "Bu parça eski sürümle okunmuş; sıyırıcı plaka için modelden yeniden okuyun");
        need(p.rim, "Parçanın kenarı ayırma düzleminde bitmiyor; sıyırıcı plaka onu itemez, itici pim seçin");
        need(!wins.length, "Yan maçalı parçada sıyırıcı plaka kurulmaz; itici pim seçin");
        need(s >= STRIP.wall, `Sıyırıcı plaka için et en az ${f2(STRIP.wall)} mm olmalı; itici pim seçin`);
      }
      if (above) {
        need(p.top, "Parçanın üstünde yolluğun gireceği düz bir yer bulunamadı; yandan yolluk seçin");
        const kind = third ? "Üç plakalı" : "Sıcak yolluklu";
        need(!plated, `${kind} kalıpta sıyırıcı plaka kurulmaz; itici pim ya da yandan yolluk seçin`);
        need(!wins.length, `${kind} kalıpta yan maça kurulmaz; yandan yolluk seçin`);
      }
      const Pc = pressed ? deepPressure(v.P1, deep) : moved ? v.P2 / 10 : (v.P1 * q.K) / 10;
      const holds = (h) => pushOff(v.mu, q.E, sh / 100, Math.min(s, p.sm * k * 1.2), Math.max(h, 1));
      const gear = wins.length ? slideSizes(wins, { al: v.al, pull: holds, Pc, drive: v.drive, ph: v.ph }) : null;
      // where slides cross the water, it passes above their room
      const zu = +roundUp(
        Math.max(Math.max(z1, 0) + near, crossing.length ? gear.hb + HEEL.gap + d / 2 + 5 : 0),
        0.5,
      ).toFixed(2);
      const hu = roundUp(Math.max(zu + 1.5 * d, gear ? gear.hb + HEEL.gap : 0), 1);
      // channels three diameters apart, so that pins fit between them; the outer ones keep clear of the screws of the insert
      const inM = Math.min(a, b) >= 70 ? 8 : 6;
      const shankD = n === 1 ? 12 : 16;
      const pitch = 3 * d;
      const last = a / 2 - 1.5 * inM - inM / 2 - d / 2 - 2;
      const channels = (first) => {
        const S = [Math.min(last, first)];
        while (S.at(-1) + 2.2 * d <= last && S.at(-1) + pitch <= half[0] + d) S.push(Math.min(last, S.at(-1) + pitch));
        return S;
      };
      let side = channels(n === 1 ? Math.max(pitch / 2, shankD / 2 + d / 2 + 4) : pitch / 2);
      if (above) {
        // the drop of the runner passes between the channels: they start farther out where it would meet one
        const clear = (S) => S.every((x) => Math.abs(Math.abs(p.top[0] * k) - x) >= apart);
        for (let x = pitch / 2; x <= last && !clear(side); x++) side = channels(x);
      }
      const cool = side.flatMap((x) => [-x, x]).map((x) => +x.toFixed(2));
      need(
        side[0] >= d / 2 + 2 && (n > 1 || side[0] >= shankD / 2 + d / 2 + 2),
        "Parça soğutma kanalları için çok dar; et kalınlığını elle girin ya da göz sayısını değiştirin",
      );
      // the lifters cross the core, so that its channels lie beside them
      const coolLow = lift
        ? channelsBeside(lift, { z: -roundUp(Math.max(-z0, 0) + near, 0.5), d, least: d / 2 + 2, last }).flatMap(
            (x) => [-x, x],
          )
        : cool;
      need(
        coolLow.length,
        "Eğik iticilerin arasında erkek lokmayı soğutacak kanala yer kalmıyor; parçayı büyütün ya da tırnakları daraltın",
      );
      // ---------- places in the mould ----------
      const one = n > 1 && v.insert === "one" && !set; // all cavities in one insert: their cells touch, and the runner lies between the parts
      need(
        !one || !(above || plated || wins.length || hooks),
        "Tek lokma yalnız yandan yolluklu, itici pimli, yan maçasız ve eğik iticisiz kalıpta kurulur",
      );
      // where the rim lies higher or lower than the rest, the halves meet on pads that step up or down with it
      const pads = set
        ? []
        : (p.steps || []).map((c) => ({
            h: +(c.h * k).toFixed(4),
            P: c.P.map((e) => e.map((x) => +(x * k).toFixed(4))),
          }));
      need(!pads.length || !plated, "Kenarı basamaklı parçada sıyırıcı plaka kurulmaz; itici pim seçin");
      need(
        n === 1 ||
          above ||
          !pads.some((c) => {
            const Y0 = c.P.filter((e) => e[0] < x0 + 1).map((e) => e[1]);
            return Y0.length && Math.min(...Y0) < 8 && Math.max(...Y0) > -8;
          }),
        "Yandan yolluğun gireceği kenar basamakta kalıyor; üstten ya da sıcak yolluk seçin ya da parçayı çevirin",
      );
      const webX = one ? 0 : 34;
      const over3 = above ? p.top.slice(0, 3).map((c) => c * k) : null; // where the runner enters the part from above
      const bars = heated ? 2 * (manifoldOf(nozzle, over3, [[0, 0, 1]]).h + HOT.side + 6) - b : 0; // rows of a manifold stand apart
      const webY = one ? 0 : Math.max(26, bars, gear ? 2 * (gear.half + 3) - b : 0);
      const Xc = n === 1 ? 0 : a / 2 + webX / 2;
      const Yc = n >= 4 ? b / 2 + webY / 2 : 0;
      const Xm = many ? Xc + a / 2 + (one ? 0 : 16) : 0; // from the middle of the mould to the middle of a group of four
      const Ym = n === 16 ? 2 * Yc : 0;
      const [sideX, sideY] = [Xm ? [-Xm, Xm] : [0], Ym ? [-Ym, Ym] : [0]];
      const cols = n === 1 ? [0] : sideX.flatMap((x) => [x + Xc, x - Xc]);
      const rows = sideY.flatMap((y) => (Yc ? [y - Yc, y + Yc] : [y]));
      const cav = n === 1 ? [[0, 0, 1]] : rows.flatMap((y) => cols.map((x, i) => [x, y, i % 2 ? -1 : 1]));
      const Xi = Xm + Xc + a / 2;
      const faces = facesOf(wins, cav, a, b);
      const coolUp = crossing.length ? channelsPast(gear, faces, { cool, d, least: side[0], last }) : cool;
      need(
        coolUp.length > 1,
        "Y yönündeki kızakların eğik pimleri yanında soğutma kanalına yer kalmıyor; eğik pim açısını küçültün",
      );
      const Dr = n === 1 ? 0 : Math.min(10, Math.max(3, roundUp(s + 1.5, 0.5)));
      const wider = (D) => roundUp(D * 2 ** (1 / 3), 0.5); // the runner before it splits in two
      const Dm = n >= 4 ? Math.min(12, wider(Dr)) : Dr;
      const Dx = many ? wider(Dm) : Dm;
      const landG = 1;
      const gx = n === 1 || above || pressed ? 0 : p.gate.x * k;
      const xr = Xc + gx - landG; // xr: where the runner ends
      // the runner in the parting plane: along which axis, where across it, from, to, diameter; the sprue stands on the first
      const run =
        n === 1
          ? []
          : [
              ...(Ym ? [["y", 0, -Ym, Ym, wider(Dx)]] : []),
              ...(Xm ? sideY.map((y) => ["x", y, -Xm, Xm, Dx]) : []),
              ...(Yc ? sideX.flatMap((x) => sideY.map((y) => ["y", x, y - Yc, y + Yc, Dm])) : []),
              ...rows.flatMap((y) => sideX.map((x) => ["x", y, x - xr, x + xr, Dr])),
            ];
      const spread = run.reduce((q, [, , from, to, D]) => q + (to - from) * D, 0); // seen from above
      const potD = moved ? potSize(n * proj + spread) : 0;
      const potX = potD / 2 + POT.wall + POT.play2 + HEATER / 2 + 4;
      const load = pressed
        ? chamber({ V, bulk: v.bf || q.bulk, room: 0.9 * proj * Math.max(z1, 0), w, l, plates: PLATES })
        : null;
      const form = heated ? manifoldOf(nozzle, over3, cav) : null;
      const Yi = Ym + Yc + b / 2;
      const hold = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (a / 2 - 1.5 * inM), j * (b / 2 - 1.5 * inM)]));
      const reach = Math.max(Yi, ...faces.map((f) => (f.ax ? 0 : Math.abs(f.y) + gear.half)));
      const units = [...UNITS, ...(many ? WIDER : [])].filter(([W, R, dp, M, rp]) => {
        const E = W - 2 * R - 4;
        return (
          E / 2 - aloof(rp) >= Xi + round(rp) + 3 &&
          W / 2 - (dp + 8) - 8 >= Xi + 6 &&
          (!form || (W - R) / 2 - M / 2 - 4 >= form.x + HOT.side) &&
          (!moved || (W - R) / 2 - HEADS[M][0] / 2 - 2 >= potX)
        );
      });
      need(
        units.length,
        many
          ? "Lokmalar 796 mm genişliğe kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın"
          : "Lokmalar 596 mm genişliğe kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın",
      );
      // Where columns, screws and pins stand in a unit of the length L
      const frame = ([W, R, dp, M, rp], L) => {
        const E = W - 2 * R - 4;
        const db = dp + 8;
        const corner = db / 2 + 8;
        const posts = [1, -1].flatMap((i) =>
          [1, -1].map((j) => [i * (W / 2 - corner), j * (L / 2 - corner) + (i > 0 && j > 0 ? 2 : 0)]),
        );
        const [capD] = HEADS[M];
        const ys = L / 2 - corner - db / 2 - capD / 2 - 6;
        const xs = W / 2 - R / 2;
        const bolts = [-xs, xs].flatMap((x) => (L >= 296 ? [-ys, 0, ys] : [-ys, ys]).map((y) => [x, y]));
        const edge = third ? edges({ W, R, L, dp, db, M, ys }) : null;
        const dowels = edge?.dowels || [
          [-xs, ys / 2],
          [xs, -ys / 2],
        ];
        const rx = E / 2 - aloof(rp);
        const ry = L / 2 - Math.max(20, round(rp) + 2);
        const back = [-rx, rx].flatMap((x) => [-1, 1].map((j) => [x, j * ry]));
        const tie = [-rx, rx].flatMap((x) => [-1, 1].map((j) => [x, j * (L / 2 - 46)]));
        const over = gear ? gear.hb + HEEL.gap : 0; // above the slides: the threads of the clamping plate, the seat of the angle pin
        const T1 = upTo(
          Math.max(hu + (nozzle ? 20 : 14), gear ? over + Math.max(2.2 * M + 3, 1.5 * gear.d, 18) : 0, gear?.head || 0),
          PLATES,
        );
        return { W, L, E, db, posts, bolts, dowels, back, tie, T1, edge };
      };
      const slidesIn = (u, L) => {
        const f = frame(u, L);
        const [, , dp, M, rp] = u;
        return placeSlides(gear, faces, {
          ...f,
          hu,
          high: [
            ...f.bolts.map((c) => [...c, HEADS[M][0] / 2 + 1]),
            ...f.dowels.map((c) => [...c, 5]),
            ...f.posts.map((c) => [...c, dp / 2 + 3]),
            [0, 0, (n === 1 ? 12 : 16) / 2 + 2],
          ],
          through: [...f.posts.map((c) => [...c, f.db / 2]), ...f.back.map((c) => [...c, round(rp)])],
          own: (t) => hold.map((c) => [...seen(t, c), HEADS[inM][0] / 2 + 1]),
        });
      };
      const fits = ([W, , dp, M], q2) =>
        q2 >= 0.55 * W &&
        q2 / 2 >= Yi + 22 &&
        q2 / 2 >= dp + HEADS[M][0] / 2 + 55 &&
        q2 / 2 >= reach + 10 &&
        (!form || q2 / 2 >= form.y + form.h + HOT.side + 15) &&
        q2 / 2 >= potD / 2 + 30;
      // how deep the feet of the lifters stand in a unit whose core plate has the thickness T
      const depth = ([, , , , , e1, e2], T) => T + upTo(e1 + e2 + lift.travel + 3, RISERS) - 3 - e2;
      const liftsIn = (u, q2, T) => {
        const f = frame(u, q2);
        return liftsFit(
          { ...lift, under: T },
          {
            cav,
            D: depth(u, T),
            E: f.E,
            hl: under,
            a,
            b,
            inM,
            inD: HEADS[inM][0],
            hold,
            points: [
              ...f.posts.map((c) => [...c, f.db / 2]),
              ...f.back.map((c) => [...c, u[4] / 2 + 2]),
              ...f.tie.map((c) => [...c, 6]),
            ],
            centre: n > 1 && !above ? 10 : 0,
          },
        );
      };
      const T0 = upTo(under + GUIDE.t + 14, PLATES);
      const likely = PLATES.filter((T) => T >= T0).slice(0, 3); // the core plate may have to be thicker, see stiffen
      let unit = units[0];
      let L = null;
      let slide = null;
      for (const u of gear || lift ? units : [unit]) {
        unit = u;
        L = [...LONG, ...(many ? LONGER : [])].find(
          (q2) =>
            fits(u, q2) &&
            (!third || frame(u, q2).edge) &&
            (!gear || (slide = slidesIn(u, q2))) &&
            (!lift || likely.every((T) => liftsIn(u, q2, T))),
        );
        if (L) break;
      }
      need(
        L,
        lift
          ? "Lokmalar ve eğik iticiler 596×696 mm'ye kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın"
          : gear
            ? "Lokmalar ve kızaklar 596×696 mm'ye kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın"
            : many
              ? "Lokmalar 896 mm boya kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın"
              : "Lokmalar 696 mm boya kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın",
      );
      const [W, R, dp, M, rp, e1, e2, Tc, over, ring] = unit;
      const { E, db, posts, bolts, dowels, back, tie, T1, edge } = frame(unit, L);
      const core = p.cores.reduce((x, h) => x + h * k, 0);
      const Fe = holds(core);
      const strip = plated
        ? strips({ F: n * Fe, one: Fe, rim: p.rim, k, s, span: 2 * Math.abs(back[0][0]), L, rp, plates: PLATES })
        : null;
      const Ts = strip ? strip.T : load ? load.T : 0; // stripper or loading plate between the halves; the core stands below it
      const zl = -+roundUp(Math.max(Math.max(-z0, 0) + near + Ts, crossing.length ? lowest(gear, d) : 0), 0.5).toFixed(
        2,
      );
      const hl = roundUp(-zl + 1.5 * d, 1);
      const three = third
        ? {
            ...threePlates({
              factor: q.w,
              s,
              A,
              spot: over3,
              cav,
              cool,
              d,
              hold,
              inM,
              capD: HEADS[inM][0] + 2,
              T1,
              dp,
              Dr,
            }),
            ...edge,
          }
        : null;
      const hot = heated
        ? hotRunner({
            q,
            factor: q.w,
            s,
            A,
            spot: over3,
            cav,
            cool,
            d,
            hold,
            inM,
            capD: HEADS[inM][0] + 2,
            T1,
            hu,
            nz: nozzle,
            form,
            V,
          })
        : null;
      const Tt = three ? Math.max(Tc, PLATE3.top) : Tc;
      const slot = slide && slide.tip < 0 ? 4 - slide.tip : 0; // the pin reaches into the lower plate
      const T20 = upTo(
        Math.max(
          hl - Ts + 18,
          slide ? 2.2 * M + 16 : 0,
          slide?.hyd ? ARM.h + 8 : 0,
          slot + 10,
          three ? 2 - three.low : 0,
          lift ? T0 : 0,
        ),
        PLATES,
      );
      need(hu + 14 <= T1 && hl - Ts + 18 <= T20 && slot + 10 <= T20, "Parça bu kalıp tipi için çok yüksek");
      if (slide) need(slide.hb + HEEL.gap + 18 <= T1, "Yan maça bu kalıp tipi için çok yüksek");
      // ---------- runner, gate, sprue ----------
      const hg = +Math.min(Math.max(0.4, q.g * s), 0.8 * Dr || 9).toFixed(2);
      const wg = +Math.min(Math.max(1.5, 2 * hg, (q.w * Math.sqrt(A)) / 30), Dr || 9).toFixed(1);
      const d0 = 3.5;
      const zTop = moved ? T1 + POT.floor + 5 : T1 + Tc;
      const from = n === 1 ? z1 : 0;
      const Ls = hot || pressed ? 0 : three ? PLATE3.sprue : zTop - 5 - from;
      const dE = +(d0 + 2 * Ls * Math.tan((1.25 * PI) / 180)).toFixed(2);
      const Vs = hot ? 0 : ((PI * Ls) / 12) * (d0 * d0 + d0 * dE + dE * dE);
      const Vr =
        n === 1
          ? 0
          : three || hot || pressed
            ? three?.V || 0
            : run.reduce((q, [, , from, to, D]) => q + ((PI * D * D) / 4) * (to - from), 0);
      const potted = moved
        ? pot({ D: potD, area: n * proj + spread, V: n * V + Vs + Vr, bulk: v.bf || q.bulk, plates: PLATES })
        : null;
      const waste = pressed ? n * V * (LOAD.over - 1) : Vs + Vr + (potted?.cull || 0);
      const shot = n * V + waste;
      if (!three && !hot && dE > shankD - 3) need(false, "Yolluk burcu bu kalınlıkta plakalar için yetmiyor");
      const away = above
        ? Math.hypot(Math.max(x1 - over3[0], over3[0] - x0), Math.max(y1 - over3[1], over3[1] - y0))
        : Math.hypot(w, l / 2);
      const flow = (n === 1 ? Math.max(Math.hypot(half[0], half[1]), 1) : away) + deep;
      const ratio = flow / s;
      if (!pressed && ratio > 200)
        warn.push(
          `Akış yolu et kalınlığının ${say(ratio, 3)} katı; parça dolmayabilir, eti ya da yolluk sayısını artırın`,
        );
      // ---------- forces ----------
      const area = pressed
        ? n * load.area // the force closes on the rim of the chamber
        : potted
          ? potted.A
          : n * proj + (hot ? 0 : three ? three.area : spread);
      const F = Pc * area;
      const press = PRESSES.find((x) => x * 1000 >= F * v.SF);
      need(press, "Gereken kapama kuvveti listedeki en büyük makineyi aşıyor; göz sayısını azaltın");
      // ---------- ejector pins: clear of the channels, away from the screws of the insert ----------
      const all = p.pins.map((c) => [c[0] * k - shift[0], c[1] * k - shift[1], c[2] * k, c[3] * k]);
      const underNose = (c, r) =>
        wins.some((h) => {
          const [out, aside] = h.ax ? [c[1] + shift[1], -c[0]] : [c[0] + shift[0], c[1]];
          return h.way * out > h.in - r && Math.abs(aside - h.y) < h.win / 2 + r;
        });
      const clearOf = (dpin, T) =>
        all.filter(
          (c) =>
            !underNose(c, dpin / 2 + 1) &&
            (!lift || pinClear({ ...lift, under: T }, depth(unit, T), c, dpin, dpin + 5)) &&
            c[3] >= dpin / 2 + 0.3 &&
            coolLow.every((x) => Math.abs(c[0] - x) >= dpin / 2 + d / 2 + 2.5) &&
            hold.every((h) => Math.hypot(c[0] - h[0], c[1] - h[1]) >= dpin / 2 + inM / 2 + 3),
        );
      const want = Math.min(12, Math.max(4, Math.ceil(proj / 900)));
      const limit = set ? 30 : 15; // cured thermosets are stiff when they leave the mould
      const aim = Math.min(10, Math.max(3, Math.sqrt(proj) / 10));
      const press1 = (e) => Fe / ((e.C.length * PI * e.d ** 2) / 4);
      const pinsFor = (T) => {
        const sets = [];
        for (const dpin of PINS) {
          const C = clearOf(dpin, T);
          let e = null;
          for (let i = want; i <= 16 && (!e || (press1(e) > limit && e.C.length === i - 1)); i++)
            e = { d: dpin, C: farthest(C, i, 2 * dpin + 2) };
          if (e.C.length >= 3) sets.push(e);
        }
        if (plated) sets.splice(0, sets.length, { d: 6, C: [] });
        const good = sets.filter((e) => press1(e) <= limit);
        const best =
          good.filter((e) => e.d <= aim + 1e-9).at(-1) ||
          good[0] ||
          sets.reduce((e, x) => (!e || press1(x) < press1(e) ? x : e), null);
        need(best, "İtici pim için yeterince düz ve geniş yer bulunamadı; parçayı iten olarak sıyırıcı plakayı seçin");
        return { ...best, head: best.d + (best.d <= 5 ? 4 : 5) };
      };
      // ---------- ejector travel, risers, support ----------
      const travel = lift ? lift.travel : way0;
      const rest = 3;
      const home = sprung
        ? returnSprings({
            pin: rp,
            kg: E * L * (e1 + e2) * 7.85e-6,
            travel,
            stack: e1 + e2 + rest,
            plates: PLATES.filter((T) => T >= T20).slice(0, 4),
            left: Math.max(1.5 * rp, 15),
            risers: RISERS,
          })
        : null;
      need(
        !sprung || home,
        `${f2(travel)} mm itme yolu için uygun geri itme yayı yok (yay boyunun en çok % ${100 * RETURN.share} kadarı sıkışabilir); iticiyi geri getiren olarak pimleri seçin`,
      );
      const H = home ? home.H : upTo(e1 + e2 + travel + rest, RISERS);
      need(e1 + e2 + travel + rest <= H, "İtme yolu bu kalıp setleri için çok uzun");
      const held = (pins, T) =>
        stiffen({
          T0: T,
          F,
          W,
          R,
          L,
          beside: Yi,
          many,
          blocked: [
            ...cav.flatMap(([cx, cy, t]) => pins.C.map((c) => [cx + t * c[0], cy + t * c[1], pins.head / 2 + 2])),
            [0, 0, 24],
            ...back.map((c) => [...c, round(rp) + 5]),
            ...tie.map((c) => [...c, 8]),
            ...(lift ? liftDiscs(lift, { cav, T, D: depth(unit, T) }) : []),
          ],
        });
      const T21 = home?.T || T20;
      let pins = pinsFor(T21);
      let stiff = held(pins, T21);
      while (lift && stiff.T > stiff.T0) {
        // a thicker plate moves the feet of the lifters farther out
        pins = pinsFor(stiff.T);
        stiff = held(pins, stiff.T);
      }
      const { T: T2, sag, sup, dsup, bend, free } = stiff;
      if (lift) {
        lift.under = T2;
        lift.D = depth(unit, T2);
        lift.force = liftForce(lift, Fe, lift.D);
        need(liftsIn(unit, L, T2), "Eğik iticiler bu kalıp setine sığmıyor; göz sayısını değiştirin");
      }
      const pinHead = pins.head;
      const sigma = strip ? strip.sigma : Fe / (pins.C.length * PI * pins.d ** 2 * 0.25);
      const most = SAG;
      const hotSag = hot ? bend(T1, hot.width) : 0;
      if (sag > most)
        warn.push(`Erkek plaka ${f2(sag * 1000)} µm esniyor; parçada çapak kalabilir. Göz sayısını azaltın`);
      // ---------- time and water ----------
      const tc = set ? s * q.cure : coolingTime(s, q);
      const cycle = tc + v.idle;
      const mass = (shot * q.rho) / 1000;
      const heat = (mass / 1000) * q.cp * (q.Tm - q.Te);
      const power = heat / cycle;
      const water = (power / (4.186 * v.dT)) * 60;
      const tubes = (coolUp.length + coolLow.length) * cols.length;
      const nu = 0.8;
      const need1 = ((10000 * PI * d * nu) / 4 / 1000 / 1000) * 60;
      const each = Math.max(need1, water / tubes);
      const tall = T1 + Ts + T2 + H + 2 * Tc + (potted?.T || 0);
      const discs = lift ? liftDiscs(lift, { cav, T: T2, D: depth(unit, T2) }) : [];
      const pinned = cav.flatMap(([cx, cy, t]) => pins.C.map((c) => [cx + t * c[0], cy + t * c[1], pins.head / 2]));
      const kit = set
        ? null
        : kitOf({
            W,
            L,
            E,
            T1,
            T2,
            Ts,
            H,
            e1,
            e2,
            rest,
            travel,
            Xi,
            Yi,
            d,
            db,
            tall: tall + (three ? PLATE3.T : hot ? hot.Tf : 0),
            channels: cols.flatMap((c) => [...coolUp, ...cool, ...coolLow].map((x) => c + x)),
            slides: (slide?.faces || [])
              .filter((f) => !f.ax)
              .map((f) => [f.y, Math.max(slide.half, slide.hyd?.half || 0) + 2]),
            ends: (slide?.faces || []).filter((f) => f.ax).map((f) => [f.x, slide.half + 2]),
            upright: [
              ...bolts.map((c) => [...c, M / 2 + 1]),
              ...dowels.map((c) => [...c, 5]),
              ...posts.map((c) => [...c, db / 2 + 1]),
              ...back.map((c) => [...c, round(rp)]),
              ...(edge
                ? [...edge.cols.map((c) => [...c, db / 2 + 2]), ...edge.stops.map((c) => [...c, PLATE3.head / 2 + 1])]
                : []),
            ],
            under: [
              ...pinned,
              ...discs,
              [0, 0, 18],
              ...back.map((c) => [...c, round(rp) + 3]),
              ...tie.map((c) => [...c, 7]),
              ...sup.map((c) => [...c, dsup / 2 + 1]),
              ...cav.flatMap(([cx, cy, t]) => hold.map((c) => [cx + t * c[0], cy + t * c[1], HEADS[inM][0] / 2 + 1])),
            ],
          });
      const warmth = set
        ? heaters({
            kg: W * L * tall * 7.85e-6,
            rise: q.Tw - 20,
            minutes: v.warm,
            count: tubes + (moved ? 2 : 0),
            L: L - 10,
          })
        : null;
      if (!set && core && Math.max(...p.cores) * k > 3 * d)
        warn.push(
          "Erkek taraf kanallara göre yüksek; içine su köprüsü (baffle) ya da hava/su borusu koymak soğumayı kısaltır",
        );
      if (q.eats === "gas" && v.steel !== "2083")
        warn.push("PVC ısınınca aşındırıcı gaz çıkarır; lokmalar için paslanmaz çelik (1.2083) seçin");
      if (q.eats === "glass" && v.steel === "2311")
        warn.push("Cam elyafı çeliği aşındırır; lokmalar için sertleştirilmiş çelik (1.2343 ya da 1.2083) seçin");
      if (p.steep > 0.02 * p.A)
        warn.push(
          `Parçanın ${say(p.steep / 100, 2)} cm² yan yüzünde eğim yok; kalıptan çıkarken çizilir. Derinliğine göre 1/8° ile 4° arası, çoğunlukla 1° eğim verin`,
        );
      if (s > 1.6 * p.sm * k) warn.push("Et kalınlığı yer yer çok değişiyor; kalın yerlerde çöküntü olabilir");
      if (n > 1 && !above && !pressed && Math.abs(gx) < 0.2 * w)
        warn.push("Yolluk parçanın içine yakın bir yere giriyor; yerini denetleyin");
      const at = (P, [cx, cy, t]) => P.map(([x, y]) => [cx + t * (x * k - shift[0]), cy + t * (y * k - shift[1])]);
      const bar = (X0, Y0, X1, Y1) => [
        [X0, Y0],
        [X1, Y0],
        [X1, Y1],
        [X0, Y1],
      ];
      const dot = (c, r) => points([{ t: "circle", c, r }], 15);
      const runner =
        n === 1 || pressed
          ? []
          : hot
            ? hot.drops.map((c) => dot(c, hot.body / 2))
            : three
              ? [
                  ...(n === 4 ? [bar(-Dr / 2, -Yc, Dr / 2, Yc)] : []),
                  ...three.arms.map(({ from: [ax, ay], to: [bx, by] }) => {
                    const e = Dr / 2 / Math.hypot(bx - ax, by - ay);
                    const [u, t] = [(bx - ax) * e, (by - ay) * e];
                    return [
                      [ax - t, ay + u],
                      [ax + t, ay - u],
                      [bx + t, by - u],
                      [bx - t, by + u],
                    ];
                  }),
                  ...three.drops.map((c) => dot(c, three.R)),
                ]
              : [
                  ...run.map(([ax, c, from, to, D]) =>
                    ax === "x" ? bar(from, c - D / 2, to, c + D / 2) : bar(c - D / 2, from, c + D / 2, to),
                  ),
                  ...cav.map(([cx, cy, t]) => bar(cx + t * (gx - landG), cy - wg / 2, cx + t * gx, cy + wg / 2)),
                ];
      return {
        warn,
        figure: {
          title: hot
            ? "Erkek taraf, üstten; memeler dişi plakada"
            : three
              ? "Erkek taraf, üstten; yolluk dişi plakanın üstünde"
              : "Erkek taraf, üstten",
          label: "Kalıp yerleşimi",
          polys: [
            [bar(-W / 2, -L / 2, W / 2, L / 2), "g"],
            ...(one ? [[0, 0]] : cav).map(([cx, cy]) => {
              const [u, w1] = one ? [Xi, Yi] : [a / 2, b / 2];
              return [bar(cx - u, cy - w1, cx + u, cy + w1), "a"];
            }),
            ...cols.flatMap((c) => coolLow.map((x) => [bar(c + x - d / 2, -L / 2, c + x + d / 2, L / 2), "p"])),
            ...cav.flatMap((c) => p.outline.map((P, i) => [at(P, c), i ? "g" : "s"])),
            ...runner.map((P) => [P, "w"]),
            ...(pressed
              ? cav.map(([cx, cy]) => {
                  const [e, g] = load.size.map((c) => c / 2);
                  return [bar(cx - e, cy - g, cx + e, cy + g), "m"];
                })
              : []),
            ...(potted ? [[dot([0, 0], potD / 2), "m"]] : []),
            ...(pressed || potted ? [] : hot ? [[manifoldLine(form), "m"]] : [[dot([0, 0], dE / 2), "w"]]),
            ...cav.flatMap(([cx, cy, t]) => pins.C.map((c) => [dot([cx + t * c[0], cy + t * c[1]], pins.d / 2), "e"])),
            ...posts.map((c) => [dot(c, dp / 2), "g"]),
            ...(lift
              ? cav.flatMap((c) =>
                  lift.L.map((q) => {
                    const [X0, Y0, X1, Y1] = laid(plan(lift, q, q.low, q.top), c);
                    return [bar(X0, Y0, X1, Y1), "m"];
                  }),
                )
              : []),
            ...(slide?.faces || []).flatMap((f) => {
              const box = (x0, x1, y0, y1) => {
                const [q0, q1] = [on(f, x0, y0), on(f, x1, y1)];
                return [bar(q0.x, q0.y, q1.x, q1.y), "m"];
              };
              return [
                box(0, slide.xb, -slide.sw / 2, slide.sw / 2),
                ...[-1, 1].map((i) => box(0.5, slide.gl, (i * slide.sw) / 2, i * slide.half)),
                slide.hyd
                  ? box(slide.wall, slide.wall + slide.hyd.t, -slide.hyd.half, slide.hyd.half)
                  : [dot(Object.values(on(f, slide.stop, 0)), STOP / 2), "m"],
              ];
            }),
          ],
          key: [
            ["s", "Parça"],
            ["a", "Lokma"],
            ["p", set ? "Isıtıcı" : "Soğutma kanalı"],
            ...(pressed ? [] : [["w", "Yolluk"]]),
            ...(set ? [["m", pressed ? "Toz boşluğu" : "Pota"]] : []),
            ...(strip ? [] : [["e", "İtici pim"]]),
            ["g", "Plaka ve sütun"],
            ...(hot ? [["m", "Sıcak yolluk dağıtıcısı"]] : []),
            ...(lift ? [["m", "Eğik itici"]] : []),
            ...(slide ? [["m", "Kızak ve kılavuzları"]] : []),
          ],
        },
        out: {
          part: p,
          k,
          sh,
          s,
          n,
          a,
          b,
          m,
          shift,
          box: [x0, y0, z0, x1, y1, z1],
          d,
          zu,
          zl,
          hu,
          hl,
          T1,
          T2,
          cool: coolLow,
          coolUp: lift ? cool : crossing.length ? coolUp : undefined,
          lift,
          Xc,
          Yc,
          cav,
          Xi,
          Yi,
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
          Tt,
          three,
          hot,
          set,
          load,
          pot: potted,
          heat: warmth,
          head: HEADS[M],
          over,
          ring: three ? Math.max(ring, 100) : ring,
          E,
          posts,
          bolts,
          dowels,
          back,
          cols,
          rows,
          run,
          home,
          tie,
          inM,
          hold,
          Dr,
          Dm,
          hg,
          wg,
          landG,
          gx,
          xr,
          gateSide: p.gate?.s || 1,
          d0,
          dE,
          shankD,
          spotZ: n === 1 && !pressed ? z1 : 0,
          pins: pins.C.map((c) => c.map((x) => +x.toFixed(4))),
          dpin: pins.d,
          pinHead,
          travel,
          rest,
          H,
          sup,
          dsup,
          press,
          F,
          steel: { 2343: "1.2343, 52 HRC", 2311: "1.2311, 1080 MPa", 2083: "1.2083, 52 HRC" }[v.steel],
          name: p.name,
          plastic: q.n,
          vent: q.v,
          cycle,
          nu,
          strip,
          Ts,
          kit,
          slide: slide && { ...slide, slot, wins },
          pads,
          ...(one ? joined({ a, b, shift, cav, cols, Xi, Yi, cool, hold, pins: pins.C }) : {}),
        },
        rows: [
          ["Kalıp seti", `${W}×${L}`, "mm"],
          ["Göz sayısı", n, ""],
          ["Lokma", one ? `${f2(2 * Xi)}×${f2(2 * Yi)}` : `${f2(a)}×${f2(b)}`, `mm, yükseklik ${f2(hu)} ve ${f2(hl)}`],
          ...(pads.length
            ? [["Ayırma yüzeyinde basamak", pads.map((c) => f2(c.h)).join(" ; "), "mm, yanları 7° eğimli kapanır"]]
            : []),
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          ["Bir gözün hacmi", V / 1000, "cm³"],
          [
            hot || pressed ? "Bir baskı" : "Bir baskı, yollukla",
            mass,
            pressed
              ? `g (taşma ${say((waste / shot) * 100, 2)} %)`
              : hot
                ? "g, yolluk artığı yok"
                : `g (yolluk ${say((waste / shot) * 100, 2)} %)`,
          ],
          [moved ? "Pota basıncı" : "Göz basıncı", Pc * 10, "bar"],
          [set ? "Pres kuvveti" : "Kapama kuvveti", F / 1000, "kN"],
          [set ? "Seçilen pres" : "Seçilen makine", press, `kN (gereken ${say((F * v.SF) / 1000)} kN)`],
          ...(pressed ? [] : [["Akış yolu / et", ratio, "en çok 200", pass(ratio <= 200)]]),
          [set ? "Pişme süresi" : "Soğuma süresi", tc, set ? `s (${q.cure} s/mm)` : "s"],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor((3600 / cycle) * n), "parça"],
          ...(set
            ? [
                ["Isıtma gücü", warmth.power, `kW (${say(v.warm)} dakikada ${q.Tw} °C)`],
                ["Fişek rezistans", `${warmth.count} × ${warmth.each} W`, `Ø${HEATER}, boy ${L - 10} mm`],
                ["Rezistansta yüzey yükü", warmth.load, "W/cm² (en çok 10)", pass(warmth.load <= 10)],
              ]
            : [
                ["Soğutma gücü", power, "kW"],
                ["Soğutma kanalı", `Ø${d}`, `mm, yarım başına ${cool.length * (n === 1 ? 1 : 2)} hat`],
                ["Bir hattaki su", each, "l/dk (Re en az 10000)"],
              ]),
          ...(pressed
            ? [
                ["Bir göze konan toz", ((V * LOAD.over) / 1000) * q.rho, `g ; ${say(load.powder / 1000)} cm³`],
                [
                  "Toz boşluğu",
                  `${f2(load.size[0])}×${f2(load.size[1])}`,
                  `mm, derinlik ${load.T} (gereken ${say(load.least)})`,
                ],
              ]
            : potted
              ? [
                  ["Pota", `Ø${potD}`, `mm, derinlik ${potted.T - POT.floor}`],
                  ["Bir baskıda potaya konan toz", (potted.charge / 1000) * q.rho, "g"],
                  ["Pota alanı / göz ve dağıtıcı alanı", potted.ratio, "en az 1,1", pass(potted.ratio >= 1.1)],
                ]
              : []),
          ...(n === 1 || pressed
            ? []
            : hot
              ? [
                  [
                    "Sıcak yolluk memesi",
                    `Ø${hot.body}`,
                    `mm, kanal Ø${hot.bore}, boy ${f2(hot.long)}; en çok ${hot.limit} g`,
                  ],
                  ["Yolluk ağzı", `Ø${f2(hot.gate)}`, `mm, boy ${f2(HOT.land)}`],
                  ["Sıcak yolluk dağıtıcısı", hot.kg, `kg, ${hot.thick} mm kalın, ${q.Tm} °C`],
                  ["Dağıtıcının ısıtma gücü", hot.power, `kW (${HOT.minutes} dakikada ısınma, memeler ayrı)`],
                  ["Memelerin ısınınca yürümesi", hot.move, "mm; dağıtıcı bu kadar kısa yapılır"],
                  ["Basınç pulunda soğuk boşluk", hot.cold, `mm (yükseklik ${f2(hot.rise)} mm büyür)`],
                  ["Dağıtıcı ve memelerdeki plastik", hot.melt / 1000, `cm³, ${say(hot.shots, 2)} baskılık`],
                  [
                    "Dişi plakada esneme",
                    hotSag,
                    `mm, dağıtıcı boşluğu üstünde (en çok ${f2(most)})`,
                    pass(hotSag <= most),
                  ],
                ]
              : three
                ? [
                    ["Dağıtıcı", `${f2(Dr)} × ${f2(three.hr)}`, "mm, dişi plakanın üstünde"],
                    ["Nokta yolluk", `Ø${f2(three.gate)}`, `mm, boy ${PLATE3.land}; koni üstte Ø${f2(2 * three.R)}`],
                    ["Yolluğun açılması", three.S1, "mm, dişi plaka ile sıyırma plakası arası"],
                    ["Yolluğun sıyrılması", three.S2, "mm, sıyırma plakasının yolu"],
                    [
                      "Makine memesi",
                      `Ø${PLATE3.nozzle - 2}`,
                      `mm'den ince, kalıba ${f2(Tt + PLATE3.T - PLATE3.sprue)} mm girer`,
                    ],
                  ]
                : [
                    ["Dağıtıcı", n === 4 ? `Ø${f2(Dm)} / Ø${f2(Dr)}` : `Ø${f2(Dr)}`, "mm"],
                    ["Yolluk ağzı", `${f2(wg)} × ${f2(hg)}`, `mm, boy ${landG}`],
                  ]),
          ...(hot || pressed ? [] : [["Yolluk", `Ø${f2(d0)} → Ø${f2(dE)}`, `mm, boy ${f2(Ls)}`]]),
          ["İtme kuvveti, bir göz", Fe, "N"],
          strip
            ? ["Sıyırıcı plaka", Ts, `mm kalın, esneme ${f2(strip.sag * 1000)} µm`]
            : ["İtici pimler", `${pins.C.length} × Ø${f2(pins.d)}`, "bir gözde"],
          [
            strip ? "Plakanın parça kenarına basıncı" : "Pimin parçaya basıncı",
            sigma,
            `MPa (en çok ${limit})`,
            pass(sigma <= limit),
          ],
          ["İtme yolu", travel, "mm"],
          ...(home ? springRows(home) : []),
          [
            "Erkek plakada esneme",
            sag,
            `mm (en çok ${f2(most)})${sup.length ? `, ${sup.length} destek kolonuyla` : ""}`,
            pass(sag <= most),
          ],
          ["Hava kanalı derinliği", q.v, "mm"],
          ...(lift ? liftRows(lift, n * lift.L.length) : []),
          ...(slide
            ? [
                ["Yan maça", faces.length, `kızak, ${f2(slide.sw)} mm geniş, ${f2(slide.xb)} mm boyunda`],
                ["Kızak yolu", slide.S, "mm"],
                ...(slide.hyd
                  ? cylinderRows(slide)
                  : [["Eğik pim", `Ø${slide.d}`, `mm, ${f2(slide.al)}° (gereken Ø${f2(slide.least)})`]]),
                ["Yan maçayı çekme kuvveti", slide.Q, "N"],
                ["Kilit takozuna gelen kuvvet", slide.push / 1000, `kN, takoz açısı ${f2(slide.be)}°`],
                ["Takozda yüzey basıncı", slide.bearing, "MPa (en çok 80)", pass(slide.bearing <= 80)],
                ...(slide.hyd ? [] : [["Kızağın çekildiği açılma", slide.open, "mm"]]),
              ]
            : []),
          [
            "Kapalı kalıp yüksekliği",
            T1 +
              Ts +
              T2 +
              H +
              Tc +
              Tt +
              (potted?.T || 0) +
              (set ? 2 * BOARD : 0) +
              (three ? PLATE3.T : hot ? hot.Tf : 0),
            "mm",
          ],
          ...(kit ? kitRows(kit) : []),
          ...(three
            ? [
                [
                  "Makinede açılma",
                  three.S1 + three.S2 + roundUp(2 * deep + 20, 5),
                  "mm, en az (parçanın düşme payıyla)",
                ],
              ]
            : []),
        ],
        steps: [
          ...(set
            ? [
                [
                  "Pres kuvveti",
                  pressed ? "F = (p + 41 bar·(h − 25,4)/25,4)·A" : "F = p·A",
                  `${say(Pc * 10)} bar · ${say(area / 100)} cm² = ${say(F / 1000)} kN`,
                ],
                ["Pişme", "t = c·s", `${q.cure}·${f2(s)} ; ${say(tc)} s`],
                [
                  "Isıtma",
                  "P = 1,2·m·c·ΔT/t",
                  `1,2·${say(W * L * tall * 7.85e-6)}·0,5·${q.Tw - 20}/${say(v.warm * 60)} ; ${say(warmth.power)} kW`,
                ],
                pressed
                  ? [
                      "Toz boşluğu",
                      "h = (1,05·V·k − Vgöz)/A + 5",
                      `V = ${say(V / 1000)} cm³, k = ${f2(v.bf || q.bulk)}, Vgöz = ${say(load.room / 1000)} cm³ ; ${say(load.least)} mm`,
                    ]
                  : ["Pota", "A = 1,15·ΣA", `1,15·${say((n * proj + spread) / 100)} cm² ; Ø${potD} mm`],
              ]
            : [
                [
                  "Kapama kuvveti",
                  "F = p·K·A",
                  `${f2(v.P1)}·${f2(q.K)} bar · ${say(area / 100)} cm² = ${say(F / 1000)} kN`,
                ],
                [
                  "Soğuma",
                  "t = s²/(π²·a)·ln(4/π·(Tm − Tw)/(Te − Tw))",
                  `a = ${f2(q.al * 100)}·10⁻² mm²/s, ${q.Tm}/${q.Tw}/${q.Te} °C ; ${say(tc)} s`,
                ],
              ]),
          ["İtme", "F = μ·E·ε·s·2π·ΣL", `E = ${q.E} MPa (sıcakken, yaklaşık), L = ${f2(core)} mm ; ${say(Fe)} N`],
          ...(n === 1 || pressed
            ? []
            : hot
              ? [
                  ["Yolluk ağzı", "d = n·0,206·√s·⁴√A", `${f2(q.w)}·0,206·√${f2(s)}·⁴√${say(A)} ; ${f2(hot.gate)} mm`],
                  [
                    "Dağıtıcının ısınması",
                    "P = 1,2·m·c·ΔT/t",
                    `1,2·${say(hot.kg)}·0,5·${q.Tm - q.Tw}/${HOT.minutes * 60} ; ${say(hot.power)} kW`,
                  ],
                  [
                    "Isıl uzama",
                    "ΔL = α·ΔT·L",
                    `12·10⁻⁶·${q.Tm - q.Tw}·${say(hot.move / (HOT.alpha * (q.Tm - q.Tw)))} ; ${say(hot.move)} mm`,
                  ],
                ]
              : three
                ? [
                    [
                      "Nokta yolluk",
                      "d = n·0,206·√s·⁴√A",
                      `${f2(q.w)}·0,206·√${f2(s)}·⁴√${say(A)} ; ${f2(three.gate)} mm (0,7 ile 2,5 arasında)`,
                    ],
                    [
                      "Yolluğun açılması",
                      "S1 = koni + yolluk + düşme payı",
                      `${f2(T1 - three.spot[2])} + ${PLATE3.sprue} + ${PLATE3.clear} ; ${three.S1} mm`,
                    ],
                  ]
                : [["Yolluk ağzı", "h = oran·s, w = n·√A/30", `${f2(q.g)}·${f2(s)} ; ${f2(q.w)}·√${say(A)}/30`]]),
          ...(home ? springSteps(home) : []),
          ...(lift ? liftSteps(lift) : []),
          ...(slide?.hyd
            ? cylinderSteps(slide)
            : slide
              ? [
                  [
                    "Eğik pim",
                    "d = ³√(Q·h/(0,1·σ·cos²α))",
                    `Q = ${say(slide.Q)} N, h = ${f2(slide.lever)} mm, σ = 300 MPa ; Ø${f2(slide.least)}`,
                  ],
                  ["Kızağın açılması", "H = S/tan α", `${f2(slide.S)}/tan ${f2(slide.al)}° = ${say(slide.open)} mm`],
                ]
              : []),
          ...(set
            ? []
            : [["Soğutma", "P = m·c·(Tm − Te)/t ; su = P/(4,186·ΔT)", `${say(power)} kW ; ${say(water)} l/dk`]]),
          ["Plaka", "f = 5·F·l³/(384·E·I), cep için I yarıya iner", `l = ${f2(free)} mm ; ${f2(sag * 1000)} µm`],
        ],
      };
    },
  },
};
const own = (k) => MOULDS.mould.inputs.find((q) => q.k === k);
MOULDS.thermoset = {
  ...MOULDS.mould,
  label: "Sıkıştırma ve Transfer Kalıbı",
  // Source: Sıkıştırma basıncı ve derinlik payı: Crescent Institute ders notu; itme: Menges; toz hacim oranı, pişme süresi ve pota payı yaygın değerler
  note: "Isıyla sertleşen plastikler (fenolik, üre, melamin, epoksi, BMC) için. Sıkıştırmada toz ya da tablet alttaki dişinin üstündeki boşluğa konur, zımba onu parçaya basar; transferde üstteki potadan yollukla gözlere geçer. Kalıp fişek rezistanslarla ısıtılır, parçayı itici pimler iter.",
  inputs: [
    own("part"),
    sel(
      "plastic",
      "Reçine",
      "PF",
      Object.entries(RESINS).map(([k, q]) => [k, q.n]),
    ),
    sel("process", "Kalıp tipi", "press", [
      ["press", "Sıkıştırma"],
      ["transfer", "Transfer (potalı)"],
    ]),
    { ...own("n"), o: own("n").o.slice(0, 3) },
    num("sh", "Çekme payı (0: reçineye göre)", "%", 0),
    own("s"),
    num("bf", "Tozun hacim oranı (0: reçineye göre)", "", 0),
    num("P1", "Göz basıncı", "bar", 200, { when: (v) => v.process !== "transfer" }),
    num("P2", "Pota basıncı", "bar", 500, { when: (v) => v.process === "transfer" }),
    { ...own("SF"), l: "Pres emniyeti" },
    own("mu"),
    num("idle", "Doldurma, gaz alma, açma ve itme süresi", "s", 40),
    num("warm", "Kalıbın ısınma süresi", "dk", 90),
    own("steel"),
  ],
  run(v) {
    need(!v.bf || (v.bf >= 1 && v.bf <= 10), "Tozun hacim oranı 1 ile 10 arasında olmalı");
    need(v.warm >= 10, "Isınma süresi en az 10 dakika olmalı");
    need(v.process !== "transfer" || (v.P2 >= 100 && v.P2 <= 1500), "Pota basıncı 100 ile 1500 bar arasında olmalı");
    return MOULDS.mould.run({ ...v, eject: "pins", runner: "side", dT: 3, al: 20 });
  },
};
