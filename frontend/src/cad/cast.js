// Pressure die casting dies ("Kalıp Araçları > Basınçlı Döküm"), for cold chamber machines and, for zinc, hot chamber ones: the calculation; mouldmodel.js builds the die from `out`,
// castmodel.js adds what only these dies have. The part is read as for an injection mould (backend/mouldpart.py): it opens along +Z, the halves meet at
// z = 0. One insert holds all cavities and the runner. In the machine +X looks up: the shot sleeve, or the sprue of a hot
// chamber die, lies below the castings.
import { HEADS, LONG, LONGER, MOULDSAMPLE, PLATES, RISERS, SAG, UNITS, WIDER, farthest, stiffen } from "./mould";
import {
  HEEL,
  cylinderRows,
  cylinderSteps,
  facesOf,
  placeSlides,
  seen,
  slideInputs,
  slideSizes,
  windows,
} from "./mouldslide";
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { points } from "./dieshape";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const pass = (x) => !!x;
const rad = (a) => (a * PI) / 180;
const neat = (v) => +v.toFixed(3);
// rho: g/cm³, Q: latent heat kJ/kg, cp kJ/kgK, Ti, Tf, Td, Te: metal at the gate, least temperature to flow, die, ejection, K s/mm and Z °C/%: constants
// of the fill time, S: solid metal allowed when the cavity is full, by wall [mm, %], vg: gate speed m/s, beta: cooling s/mm², sh: shrinkage %,
// P: pressure MPa, mu, grip: friction and pressure MPa of the casting on its core, push: pressure of a pin on the hot casting
const AL = {
  rho: 2.65,
  Q: 389,
  cp: 0.963,
  Ti: 660,
  Tf: 590,
  Td: 200,
  Te: 350,
  K: 0.0346,
  Z: 4.8,
  S: [
    [1.2, 15],
    [2, 25],
    [3, 35],
    [99, 50],
  ],
  vg: 40,
  beta: 0.47,
  sh: 0.6,
  P: 50,
  mu: 0.25,
  grip: 12,
  push: 50,
  idle: 25,
  gate: [0.8, 2.5, 3], // thickness of the gate mm: least, usual most, most
  hog: [0.6, 1.2], // of the gates of overflows
  vent: 0.12,
  mat: "Alüminyum",
};
const MG = {
  ...AL,
  rho: 1.8,
  Q: 373,
  cp: 1.05,
  Ti: 640,
  Tf: 595,
  Td: 220,
  Te: 330,
  K: 0.0252,
  Z: 3.7,
  S: [
    [1.2, 10],
    [2, 15],
    [3, 25],
    [99, 35],
  ],
  vg: 50,
  beta: 0.31,
  sh: 0.6,
  P: 40,
  push: 30,
  mat: "Magnezyum AZ91D",
};
// Zinc: hot is the angle of the sprue ° per side
const ZN = {
  ...AL,
  hot: 2,
  rho: 6.6,
  Q: 110,
  cp: 0.419,
  Ti: 410,
  Tf: 387,
  Td: 200,
  Te: 170,
  K: 0.0312,
  Z: 2.5,
  S: [
    [0.8, 10],
    [1.25, 15],
    [2, 22],
    [3, 28],
    [99, 35],
  ],
  beta: 0.6,
  sh: 0.5,
  P: 20,
  grip: 10,
  push: 40,
  idle: 8,
  gate: [0.35, 1.2, 1.2],
  hog: [0.3, 0.8],
  vent: 0.07,
  mat: "Zamak (çinko)",
};
export const METALS = {
  46000: { ...AL, n: "EN AC-46000 (AlSi9Cu3)" },
  47100: { ...AL, n: "EN AC-47100 (AlSi12Cu1)", Tf: 580 },
  44300: { ...AL, n: "EN AC-44300 (AlSi12)", Tf: 577 },
  43400: { ...AL, n: "EN AC-43400 (AlSi10Mg)", Tf: 595 },
  AZ91: { ...MG, n: "AZ91D" },
  AM60: { ...MG, n: "AM60B", Tf: 615, Ti: 660 },
  ZP3: { ...ZN, n: "Zamak 3 (ZP3)" },
  ZP5: { ...ZN, n: "Zamak 5 (ZP5)", rho: 6.76, Tf: 386 },
};
const PRESSES = [900, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6300, 8000, 10000, 12500, 16000];
const HOTPRESSES = [200, 300, 500, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000]; // hot chamber machines, kN
const STROKES = [250, 280, 300, 330, 360, 400, 450, 500, 550, 600, 680, 760, 850]; // way of the plunger while it pushes metal, by press
const PLUNGERS = [30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150];
const PINS = [4, 5, 6, 8, 10, 12, 14, 16];
// wall: of the sleeve, flange, flangeH: its collar, seat: depth of the seat of the nozzle, land: of the gate, lap: how far a gate lies over its runner, side: slope of runners °, apart: water
export const CAST = { flange: 10, flangeH: 12, land: 2, lap: 4, side: 10, water: 10, near: 20, seat: 5 };
export const sleeveWall = (D) => roundUp(Math.max(12, 0.18 * D), 1);
// Fill time s (NADCA): t = K·s·(Ti − Tf + S·Z)/(Tf − Td)
export const fillTime = (q, s) => {
  const S = q.S.find((c) => s <= c[0] + 1e-9)[1];
  return { S, t: (q.K * s * (q.Ti - q.Tf + S * q.Z)) / (q.Tf - q.Td) };
};
// Overflows: share of the casting by its wall, [mm, for high, for usual surface quality] and straight lines between
const SPILL = [
  [0.9, 1.5, 0.75],
  [1.3, 1, 0.5],
  [1.8, 0.5, 0.25],
  [2.5, 0.25, 0.25],
];
export const overflowShare = (s, high) => {
  const at = (r) => (high ? r[1] : r[2]);
  if (s <= SPILL[0][0]) return at(SPILL[0]);
  for (let i = 1; i < SPILL.length; i++) {
    const [a, b] = [SPILL[i - 1], SPILL[i]];
    if (s <= b[0]) return at(a) + ((at(b) - at(a)) * (s - a[0])) / (b[0] - a[0]);
  }
  return at(SPILL.at(-1));
};
// A runner of the area A: twice as wide as deep at the parting plane, its walls slope by CAST.side
export const channel = (A) => {
  const h = Math.sqrt(A / (2 - Math.tan(rad(CAST.side))));
  return { h, w: 2 * h };
};
const cone = (r1, r2, h) => (PI * h * (r1 * r1 + r1 * r2 + r2 * r2)) / 3;
// The sprue of a hot chamber die, of the length L for a runner of the area A: a hole that widens from the nozzle (r0) to the parting plane (Rb), and
// the spreader in it (rb at the parting plane, rt at its tip, hs high). Everywhere between them the metal finds at least 1,1·A.
export function sprue(A, L, angle = 2) {
  const up1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;
  const down1 = (x) => Math.floor(x * 10 + 1e-9) / 10;
  const r0 = Math.max(4, Math.ceil(2 * Math.sqrt((1.1 * A) / PI)) / 2);
  const Rb = up1(Math.max(r0 + L * Math.tan(rad(angle)), Math.hypot(8, r0)));
  const rb = down1(Math.sqrt(Rb * Rb - r0 * r0));
  const hs = Math.floor(Math.min(0.6 * L, 40));
  const Rt = Rb - ((Rb - r0) * hs) / L;
  const rt = Math.max(1, down1(Math.min(Math.sqrt(Rt * Rt - r0 * r0), rb - hs * Math.tan(rad(3)))));
  const db = Math.min(10, Math.floor(2 * rb - 7)); // the water hole in the spreader
  return { r0, Rb, rb, rt, hs, L, db, V: cone(Rb, r0, L) - cone(rb, rt, hs) };
}
const areaOf = (P) =>
  Math.abs(P.reduce((x, c, i) => x + c[0] * P[(i + 1) % P.length][1] - c[1] * P[(i + 1) % P.length][0], 0)) / 2;
const round = (P) => P.reduce((x, c, i) => x + Math.hypot(c[0] - P.at(i - 1)[0], c[1] - P.at(i - 1)[1]), 0);
// Where the outline is met by the line y: the leftmost and the rightmost x
export const edgeAt = (P, y) => {
  const X = [];
  P.forEach(([a, b], i) => {
    const [c, d] = P[(i + 1) % P.length];
    if (b > y !== d > y) X.push(a + ((c - a) * (y - b)) / (d - b));
  });
  return X.length ? [Math.min(...X), Math.max(...X)] : null;
};
// How far up and down from y = y0 the edge stays within `far` of its place there
const reachOf = (P, side, y0, far) => {
  const x0 = edgeAt(P, y0)?.[side];
  if (x0 === undefined) return 0;
  let r = 0;
  while (r < 400) {
    const E = [-1, 1].map((i) => edgeAt(P, y0 + i * (r + 1))?.[side]);
    if (E.some((x) => x === undefined || Math.abs(x - x0) > far)) break;
    r++;
  }
  return r;
};
const bar = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const move = (P, x, y) => P.map((c) => [c[0] + x, c[1] + y]);

export const CASTS = {
  diecast: {
    label: "Basınçlı Döküm Kalıbı",
    group: "kalip",
    title: "Metal Döküm Kalıpları",
    icon: "Boxes",
    // Source: Dolum süresi, yolluk ağzı, dağıtıcı ve taşma cebi: MM Science Journal 2024 (NADCA ve CSN 22 8601); çinko: zinc.org, IS 1655; ısı yükü: plaka ve gizli ısı bağıntısı; soğuma katsayısı, büzülme basıncı ve pim basıncı yaygın değerler; yan maça: IJERT CONV3IS26021 (takozun açma kuvveti, açılar)
    note: "Alüminyum ve magnezyumda soğuk kamaralı makine için: erimiş metal kovana dökülür, piston onu dağıtıcı ve ince yolluk ağzından çok kısa sürede kalıba basar. Yan delikli parçada kalıba eğik pimli ya da hidrolik silindirli yan maçalar eklenir ve metal, maçaların yoluna çıkmayacak yandan gelir. Çinkoda (Zamak) sıcak kamaralı makine için: metal potadan memeyle, yolluk burcu ve suyla soğuyan yolluk konisinden gelir. Taşma cepleri ilk gelen soğuk metali ve havayı alır. Gözler ve dağıtıcı aynı sıcak iş çeliği lokmada işlenir.",
    inputs: [
      { k: "part", l: "Döküm parça", t: "part", d: MOULDSAMPLE },
      sel(
        "metal",
        "Alaşım",
        "46000",
        Object.entries(METALS).map(([k, q]) => [k, q.n]),
      ),
      sel("n", "Göz sayısı", "1", [
        ["1", "1"],
        ["2", "2"],
        ["4", "4"],
        ["6", "6"],
      ]),
      sel("face", "Yüzey kalitesi", "usual", [
        ["usual", "Normal"],
        ["high", "Yüksek (kaplanacak, görünen)"],
      ]),
      num("sh", "Çekme payı (0: alaşıma göre)", "%", 0),
      num("s", "Et kalınlığı (0: modelden)", "mm", 0),
      num("Pm", "Döküm basıncı (0: alaşıma göre)", "MPa", 0),
      num("vg", "Yolluk ağzında hız (0: alaşıma göre)", "m/s", 0),
      num("SF", "Kapama emniyeti", "", 1.2),
      num("idle", "Döküm, açma, çıkarma ve yağlama süresi (0: alaşıma göre)", "s", 0),
      num("dT", "Suyun ısınması", "°C", 8),
      ...slideInputs(18),
      sel("steel", "Lokma çeliği", "2344", [
        ["2344", "1.2344, 46 HRC"],
        ["2343", "1.2343, 46 HRC"],
        ["2367", "1.2367, 48 HRC"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const q = METALS[v.metal];
      const n = +v.n;
      const many = n > 2;
      const warm = !!q.hot;
      const idle = v.idle || q.idle;
      const warn = [];
      need(p?.box && p.outline?.length, "Önce parçayı modelden okuyun");
      need(
        !p.side,
        `Parçada tek eksende çalışan yan maçalarla çıkmayan ${p.side} yer var (içe bakan tırnak, iki eksende yan delik gibi); o yerleri değiştirin ya da açılma yönünü elle seçin`,
      );
      // Slides move along X. A part that needs them is filled along Y, so that neither the gate nor the overflows stand in their way: all that has to
      // do with the metal is calculated with the part turned by a quarter and turned back at the end.
      const aside = !!p.slides?.length;
      const turn = aside ? ([x, y, ...c]) => [y, -x, ...c] : (c) => c;
      const back0 = aside ? ([x, y, ...c]) => [-y, x, ...c] : (c) => c;
      const entry = aside ? p.across && { x: p.across.y, s: p.across.s } : p.gate;
      need(!aside || n === 1, "Yan maçalı döküm kalıbı tek gözlüdür; göz sayısını 1 seçin");
      need(!aside || p.across !== undefined, "Bu parça eski sürümde okunmuş; modelden yeniden okuyun");
      need(entry, "Ayırma düzeyinde yolluğun gireceği kenar bulunamadı; açılma yönünü elle seçin");
      need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
      need(v.Pm === 0 || (v.Pm >= 10 && v.Pm <= 120), "Döküm basıncı 10 ile 120 MPa arasında olmalı");
      need(v.vg === 0 || (v.vg >= 15 && v.vg <= 90), "Yolluk ağzında hız 15 ile 90 m/s arasında olmalı");
      need(v.SF >= 1.1, "Kapama emniyeti en az 1,1 olmalı");
      need(v.dT > 0 && v.idle >= 0, "Suyun ısınması ve süreler sıfırdan küçük olamaz");
      const sh = v.sh || q.sh;
      const k = 1 + sh / 100;
      const s = v.s || p.s;
      need(s >= 0.6 && s <= 10, `Et kalınlığı ${f2(s)} mm; bu hesap 0,6 ile 10 mm arası içindir`);
      const box = p.box.map((c) => c * k);
      const [z0, z1] = [box[2], box[5]];
      const [x0, y0, x1, y1] = aside ? [box[1], -box[3], box[4], -box[0]] : [box[0], box[1], box[3], box[4]];
      const l = y1 - y0;
      const V = p.V * k ** 3;
      const proj = p.proj * k * k;
      const lines = p.outline.map((P) => P.map((c) => turn(c.map((x) => x * k))));
      const rim = lines.reduce((a, P) => (areaOf(P) > areaOf(a) ? P : a));
      const up = entry.s > 0; // the edge of the part lies over the parting plane: gates are cut into the cover half
      // ---------- gate ----------
      const fill = fillTime(q, s);
      const vg = v.vg || q.vg;
      const share = overflowShare(s, v.face === "high");
      const Vo = share * V;
      const Ag = (V + Vo) / (fill.t * vg * 1000);
      const reach = reachOf(rim, 0, 0, 4);
      const widest = Math.min(2 * reach, 0.9 * l);
      need(widest >= 6, "Parçanın yolluk giren kenarı çok kıvrık; açılma yönünü değiştirin");
      const thick = Math.min(Math.max(0.5 * s, q.gate[0]), q.gate[1]);
      const most = Math.max(thick, Math.min(0.8 * s, q.gate[2]));
      const hg = neat(Math.min(most, Math.max(thick, Ag / widest)));
      const wg = neat(Math.min(widest, Math.max(6, Ag / hg)));
      const speed = (V + Vo) / (fill.t * hg * wg * 1000);
      if (speed > 60)
        warn.push(
          `Yolluk ağzı parçanın kenarına sığdığı kadar geniş, hız yine ${say(speed, 3)} m/s; kalıp aşınır. Parçayı yolluk geniş kenara gelecek biçimde çevirin`,
        );
      // ---------- runner: a fan at each gate, a trapezoid to the biscuit ----------
      const least = warm ? 37 : 0; // room for the ejector pin beside the sprue
      const one = channel(Math.max(least, 1.5 * Math.max(Ag, hg * wg)));
      const fed = (c) => channel(Math.max(many ? 46 : least, c * 1.5 * Math.max(Ag, hg * wg) * 1.1)); // for so many cavities; wide enough for the ejector pins under it
      const main = n === 1 ? one : fed(n);
      // four or six castings stand in a row: on each side of the middle the runner grows narrower behind every casting, arms[i] feeds i + 1 of them
      const arms = many ? Array.from({ length: n / 2 }, (_, i) => fed(i + 1)) : [];
      const hf = neat(Math.min(one.h, Math.max(1.3 * hg, 2)));
      const gx = entry.x * k;
      const fan = roundUp(Math.max(12, (wg - one.w) / 2, 1.5 * one.h), 1);
      const xf = gx - CAST.land; // end of the fan at the gate
      const xm = xf - fan; // the fan begins
      // ---------- overflows at the far edge ----------
      const far = reachOf(rim, 1, 0, 0.12 * (x1 - x0) + 3);
      const room = Math.min(2 * far, 0.9 * l);
      const count = Math.max(1, Math.min(4, Math.floor(room / 26)));
      const wo = Math.min(30, Math.max(10, room / count - 6));
      const ho = Math.min(10, Math.max(5, roundUp(Math.cbrt(Vo / count / 2.5), 0.5)));
      const slim = 2 * ho * Math.tan(rad(CAST.side)) * 0.5; // mean loss by the slope of the walls
      const lo = Math.min(32, Math.max(10, Vo / count / (ho * (wo - slim)) + slim));
      const spill = count * ho * (wo - slim) * (lo - slim);
      const hog = neat(Math.max(q.hog[0], Math.min(0.5 * hg + 0.2, q.hog[1])));
      const spots = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * (room / count));
      const xo = Math.max(...spots.map((y) => edgeAt(rim, y)?.[1] ?? x1)) + CAST.land; // all of them in one row
      if (spill < 0.8 * Vo)
        warn.push(
          `Taşma cepleri ${say(spill / 1000, 3)} cm³; tablo ${say(Vo / 1000, 3)} cm³ istiyor. Yanlara da cep ekleyin`,
        );
      // ---------- plunger, biscuit and the press depend on one another ----------
      const P = v.Pm || q.P;
      const d = CAST.water;
      const m = roundUp(Math.max(20, 14 + 0.3 * Math.max(z1, -z0)), 1);
      const pitch = roundUp(Math.max(l + 2 * m, n > 1 ? wg + 30 : 0), 1);
      const zu = roundUp(Math.max(z1, 0) + CAST.near, 0.5);
      const zl = -roundUp(Math.max(-z0, 0, main.h, one.h, ho) + CAST.near, 0.5);
      // ---------- slides ----------
      const wins = aside ? windows(p.slides, k, [0, 0]) : [];
      const al1 = rad(1); // draft of the moulding faces
      const loosen = q.mu * Math.cos(al1) - Math.sin(al1);
      const pulls = wins.map((w) => q.grip * 2 * (w.win + w.top) * Math.max(w.out - w.in, 1) * loosen);
      const gear = aside
        ? slideSizes(wins, { al: v.al, pull: () => Math.max(...pulls), Pc: P, drive: v.drive, ph: v.ph })
        : null;
      const wedge = wins.reduce((g, w) => g + w.win * w.top * P * Math.tan(rad(gear.be)), 0); // the heels push the die open
      const hu = roundUp(Math.max(zu + 1.5 * d, gear ? gear.hb + HEEL.gap : 0), 1);
      const hl = roundUp(-zl + 1.5 * d, 1);
      const T1 = PLATES.find((t) => t >= Math.max(hu + 20, gear ? gear.hb + HEEL.gap + 38 : 0, gear?.head || 0));
      const slot = gear && gear.tip < 0 ? 4 - gear.tip : 0; // the angle pin reaches into the lower plate
      const T20 = PLATES.find((t) => t >= Math.max(hl + 25, slot + 10, gear ? 51 : 0));
      need(T1 && T20, "Parça bu kalıp tipi için çok yüksek");
      const along = (size) => 2 * pitch * arms.reduce((g, c, i) => g + (i === n / 2 - 1 ? 0.5 : 1) * size(c), 0);
      const row = many ? along((c) => c.w) : main.w * pitch; // the runner along the castings, in plan
      const runs = (foot) =>
        many
          ? 0.91 * (foot * main.h * main.w + along((c) => c.w * c.h))
          : n === 1
            ? (one.w - 1.4 * one.h * 0.13) * one.h * foot
            : (pitch + foot) * main.h * 0.91 * main.w;
      let shot = null;
      let sp = null; // hot chamber: the sprue
      if (warm) {
        const deep = n === 1 ? one.h : main.h;
        sp = sprue(
          n === 1 ? one.h * (one.w - deep * 0.1763) : main.h * (main.w - deep * 0.1763),
          T1 + CAST.flangeH - CAST.seat,
          q.hot,
        );
        sp.collar = Math.ceil(Math.max(2 * sp.rb + 6, sp.db + 11));
        sp.deep = neat(deep);
        sp.pin = Math.ceil(Math.max(sp.Rb + 7, sp.collar / 2 + 5.5)); // from the sprue to the first ejector pin
        const foot = neat(sp.pin + 7 + (n === 1 ? 0 : main.w));
        const Vr =
          runs(foot - sp.rb) +
          n * fan * ((one.h * one.w + hf * wg) / 2) * 0.93 +
          PI * (sp.Rb ** 2 - sp.rb ** 2) * deep * 0.7;
        const all = n * (V + spill) + Vr + sp.V;
        const flat =
          n * (proj + count * wo * lo + (fan * (one.w + wg)) / 2) +
          (n === 1 ? one.w * (foot - sp.Rb) : row + main.w * (foot - main.w - sp.Rb)) +
          PI * sp.Rb ** 2;
        const F = P * flat + wedge;
        const press = HOTPRESSES.find((x) => x * 1000 >= F * v.SF);
        if (press) shot = { D: 2 * sp.Rb, Lb: 0, xs: neat(xm - foot), foot, all, flat, F, press };
      } else
        for (const D of PLUNGERS) {
          const Lb = roundUp(Math.max(20, 0.35 * D), 1); // biscuit
          const gap = n === 1 ? 12 : main.w + 14; // from the fan to the edge of the biscuit
          const xs = neat(xm - gap - D / 2);
          const foot = xm - xs;
          const Vr = runs(foot) + n * fan * ((one.h * one.w + hf * wg) / 2) * 0.93;
          const A = (PI * D * D) / 4;
          const all = n * (V + spill) + Vr + A * Lb;
          const flat =
            n * (proj + count * wo * lo + (fan * (one.w + wg)) / 2) +
            (n === 1 ? one.w * Math.max(0, foot - D / 2) : row + main.w * gap) +
            A;
          const F = P * flat + wedge;
          const i = PRESSES.findIndex((x) => x * 1000 >= F * v.SF);
          if (i < 0) continue;
          const level = all / (A * STROKES[i]);
          const v2 = (n * hg * wg * Math.min(speed, vg * 1.5)) / A;
          const c = { D, Lb, xs, foot, Vr, A, all, flat, F, press: PRESSES[i], stroke: STROKES[i], level, v2, gap };
          if (level <= 0.6 && v2 <= 5) {
            shot = c;
            break;
          }
        }
      need(shot, "Dökümün kapama kuvveti ya da metali listedeki en büyük makineyi aşıyor; göz sayısını azaltın");
      if (!warm && shot.level < 0.15)
        warn.push(
          `Kovan yalnız % ${say(shot.level * 100, 2)} doluyor; metal soğur, hava karışır. İki göz ya da kısa kovan seçin`,
        );
      const { D, Lb, xs, foot, press, F } = shot;
      const wall = warm ? 12 : sleeveWall(D);
      const Ds = warm ? roundUp(D + 2 * wall, 1) : D + 2 * wall;
      // ---------- the insert ----------
      const left = xs - Ds / 2 - 18;
      const right = xo + lo + 18;
      const long = 2 * roundUp((right - left) / 2, 1); // along the metal
      const wide = n === 1 ? 2 * roundUp(Math.max(l / 2 + m, Ds / 2 + (aside ? 42 : 18)), 1) : n * pitch; // beside a sleeve between slides runs water
      const [a, b] = aside ? [wide, long] : [long, wide];
      const cell = b / n;
      const shift0 = [neat((left + right) / 2), neat((n - 1) * (cell / 2))];
      const shift = back0(shift0).map(neat);
      wins.forEach((w) => (w.y = neat(w.y - shift[1])));
      const at = Array.from({ length: n }, (_, i) => neat(i * cell));
      const inM = Math.min(a, b) >= 100 ? 10 : 8;
      const hold = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * (a / 2 - 1.5 * inM), j * (b / 2 - 1.5 * inM)]));
      // ---------- pins that have to be: under the biscuit, the runner and the overflows ----------
      const dp0 = 8;
      const must = [
        [xs + (warm ? sp.pin : 0), shift0[1], -(n === 1 ? one.h : main.h)],
        ...at.flatMap((y) => spots.map((c) => [xo + lo / 2, y + c, -ho])),
        ...(n === 1
          ? []
          : at.map((y, i) => [xm - (many ? arms[0] : main).w / 2, y, -(many ? arms[Math.min(i, n - 1 - i)] : main).h])),
      ].map(back0);
      // ---------- cooling: holes along Y between those pins and beside the sleeve ----------
      const free = (x) =>
        must.every((c) => Math.abs(x - c[0]) >= dp0 / 2 + d / 2 + 3) &&
        (aside || Math.abs(x - xs) >= Ds / 2 + d / 2 + 5) &&
        Math.abs(x - shift[0]) <= a / 2 - 2.2 * inM - d / 2 - 2;
      const holes = (gap, from = 0) => {
        const C = [];
        for (let x = Math.ceil(aside ? -a / 2 : left) + from; x <= (aside ? a / 2 : right); x++)
          if (free(x) && (!C.length || x - C.at(-1) >= gap * d)) C.push(x);
        return C;
      };
      need(holes(2.8).length, "Parça soğutma kanalları için çok dar");
      // Between slides the sleeve stands in the way of the water in the cover half, which has channels of its own there
      const upper = [];
      if (aside)
        for (let x = Math.ceil(Ds / 2 + d / 2 + 5); x <= a / 2 - 2.2 * inM - d / 2 - 2; x += Math.ceil(2.8 * d))
          upper.push(-x, x);
      upper.sort((g, c) => g - c);
      need(!aside || upper.length, "Dişi lokmada kovanın yanına soğutma kanalı sığmıyor");
      // ---------- ejector pins ----------
      const height = Math.max(0, ...p.cores) * k;
      const inner = lines.filter((c) => c !== rim).reduce((x, c) => x + round(c), 0) || 0.8 * round(rim);
      const hug = height * (p.cores.length ? inner : 0) || 0.15 * p.A * k * k;
      const al = rad(1);
      const Fe = q.grip * hug * (q.mu * Math.cos(al) - Math.sin(al));
      const clearOf = (e, cool) =>
        p.pins
          .map((c) => c.map((x) => x * k))
          .filter(
            (c) =>
              c[3] >= e / 2 + 0.3 &&
              cool.every((x) => Math.abs(c[0] - x) >= e / 2 + d / 2 + 3) &&
              hold.every((h) =>
                at.every((y) => Math.hypot(c[0] - shift[0] - h[0], c[1] + y - shift[1] - h[1]) >= e / 2 + inM / 2 + 4),
              ),
          );
      const want = Math.min(12, Math.max(4, Math.ceil(proj / 1500)));
      const load1 = (e) => Fe / ((e.C.length * PI * e.d ** 2) / 4);
      let pins = null;
      let cool = null;
      const ways = [2.8, 3.4, 4, 4.8].flatMap((gap) => [0, 0.25, 0.5, 0.75].map((c) => [gap, Math.round(c * gap * d)]));
      for (const [gap, from] of ways) {
        // wider apart until enough pins fit between the holes
        const C0 = holes(gap, from);
        if (!C0.length) continue;
        const sets = [];
        for (const e of PINS) {
          const C = clearOf(e, C0);
          let g = null;
          for (let i = want; i <= 24 && (!g || (load1(g) > q.push && g.C.length === i - 1)); i++)
            g = { d: e, C: farthest(C, i, e + 8) };
          if (g.C.length >= 3) sets.push(g);
        }
        const good = sets.filter((e) => load1(e) <= q.push);
        const best =
          good.find((e) => e.d >= 6) || good.at(-1) || sets.reduce((g, e) => (!g || load1(e) < load1(g) ? e : g), null);
        if (best && (!pins || load1(best) < load1(pins))) [pins, cool] = [best, C0];
        if (good.length) break;
      }
      need(pins, "İtici pim için yeterince düz ve geniş yer bulunamadı; açılma yönünü değiştirin");
      const rel = cool.map((x) => neat(x - shift[0]));
      const sigma = load1(pins);
      const dpin = pins.d;
      const pinHead = dpin + (dpin <= 5 ? 4 : 5);
      const local = (c) => [c[0] - shift[0], c[1] - shift[1], c[2]].map((x) => +x.toFixed(4));
      const every = [...at.flatMap((y) => pins.C.map((c) => local([c[0], c[1] + y, c[2]]))), ...must.map(local)];
      // ---------- plates ----------
      const [Xs, Ys] = back0([xs, 0]).map((c, i) => neat(c - shift[i] * (aside || !i)));
      const Xi = a / 2;
      const Yi = b / 2;
      const flange = Ds + 2 * CAST.flange;
      const travel = roundUp(Math.max(...p.cores.map((h) => h * k), 5, main.h, ho, warm ? sp.hs : 0) + 10, 1);
      const rest = 3;
      const stand = ([W, R, dp, M, rp], L) => {
        const E = W - 2 * R - 4;
        const db = dp + 8;
        const corner = db / 2 + 8;
        const posts = [1, -1].flatMap((i) =>
          [1, -1].map((j) => [i * (W / 2 - corner), j * (L / 2 - corner) + (i > 0 && j > 0 ? 2 : 0)]),
        );
        const ys = L / 2 - corner - db / 2 - HEADS[M][0] / 2 - 6;
        const X = W / 2 - R / 2;
        const bolts = [-X, X].flatMap((x) => (L >= 296 ? [-ys, 0, ys] : [-ys, ys]).map((y) => [x, y]));
        const dowels = [
          [-X, ys / 2],
          [X, -ys / 2],
        ];
        const rx = E / 2 - Math.max(rp / 2 + 5, 11);
        const back = [-rx, rx].flatMap((x) => [-1, 1].map((j) => [x, j * (L / 2 - 20)]));
        const tie = [-rx, rx].flatMap((x) => [-1, 1].map((j) => [x, j * (L / 2 - 46)]));
        return { E, db, posts, bolts, dowels, back, tie };
      };
      const inserts = facesOf(wins, [[0, 0, 1]], a, b);
      const slidesIn = (u, c) => {
        const f = stand(u, c);
        const [, , dp, M, rp] = u;
        return placeSlides(gear, inserts, {
          W: u[0],
          L: c,
          T1,
          hu,
          high: [
            ...f.bolts.map((e) => [...e, HEADS[M][0] / 2 + 1]),
            ...f.dowels.map((e) => [...e, 5]),
            ...f.posts.map((e) => [...e, dp / 2 + 3]),
            [Xs, Ys, Ds / 2 + 2],
          ],
          through: [...f.posts.map((e) => [...e, f.db / 2]), ...f.back.map((e) => [...e, rp / 2])],
          own: (t) => hold.map((e) => [...seen(t, e), HEADS[inM][0] / 2 + 1]),
        });
      };
      // The water of the spreader runs along X between slides: past the screws, pins and columns
      const passes = (u, c) => {
        const f = stand(u, c);
        const [, , dp, M, rp] = u;
        const by = (C, r) => C.every((e) => Math.abs(e[1] - Ys) >= r + d / 2 + 3);
        return by(f.bolts, M / 2) && by(f.back, rp / 2) && by(f.posts, dp / 2 + 5) && by(f.dowels, 5);
      };
      let slide = null;
      let unit = null;
      let L = null;
      for (const u of [...UNITS, ...(many ? WIDER : [])]) {
        const [W, R, dp, M, rp] = u;
        const E = W - 2 * R - 4;
        const rx = E / 2 - Math.max(rp / 2 + 5, 11);
        const ok =
          rx - rp / 2 - 3 >= Math.max(...every.map((c) => Math.abs(c[0]))) + pinHead / 2 &&
          W / 2 - (dp + 8) - 8 >= Xi + 6 &&
          (W - R) / 2 - HEADS[M][0] / 2 - 2 >= Math.abs(Xs) + flange / 2 &&
          rx - rp / 2 - 3 >= Xi - 30 &&
          (!warm || aside || rx - rp / 2 - d / 2 - 4 >= Math.abs(Xs)); // the water of the spreader passes the return pins
        const len = [...LONG, ...(many ? LONGER : [])].find(
          (c) =>
            c >= 0.55 * W &&
            c / 2 >= Yi + 22 &&
            c / 2 >= dp + HEADS[M][0] / 2 + 55 &&
            // return pins stand beyond the insert unless they pass beside it
            (rx - rp / 2 - 3 >= Xi || c / 2 - 20 - rp / 2 - 3 >= Yi) &&
            ok &&
            (!aside || !warm || passes(u, c)) &&
            (!gear || (slide = slidesIn(u, c))),
        );
        if (ok && len) {
          unit = u;
          L = len;
          break;
        }
      }
      need(
        unit,
        many
          ? "Lokma 796×896 mm'ye kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın"
          : "Lokma 596×696 mm'ye kadar olan kalıp setlerine sığmıyor; göz sayısını azaltın",
      );
      const [W, R, dp, M, rp, e1, e2, Tc, over] = unit;
      const { E, db, posts, bolts, dowels, back, tie } = stand(unit, L);
      const H = RISERS.find((t) => t >= e1 + e2 + travel + rest);
      need(H, "İtme yolu bu kalıp setleri için çok uzun");
      const plate = stiffen({
        T0: T20,
        F,
        W,
        R,
        L,
        beside: Yi,
        many,
        blocked: [
          ...every.map((c) => [c[0], c[1], Math.max(pinHead, dp0 + 5) / 2 + 2]),
          [0, 0, 24],
          ...back.map((c) => [...c, rp / 2 + 5]),
          ...tie.map((c) => [...c, 8]),
        ],
      });
      if (plate.sag > 5 * SAG)
        warn.push(`Hareketli plaka ${f2(plate.sag)} mm esniyor; destek kolonlarını artırın ya da kalın plaka seçin`);
      // ---------- time and water ----------
      const eq = (c) => (2 * c.h * (c.w - 0.18 * c.h)) / (c.w + 2.03 * c.h); // a wall that cools as fast as the runner
      const tc = q.beta * Math.max(s, eq(main), eq(one)) ** 2;
      const cycle = tc + idle;
      const mass = (shot.all * q.rho) / 1000;
      const heat = (mass / 1000) * (q.Q + q.cp * (q.Ti - q.Te));
      const power = heat / cycle;
      const water = (power / (4.186 * v.dT)) * 60;
      const tubes = cool.length + (aside ? upper : cool).length;
      const re = ((10000 * PI * d * 0.8) / 4 / 1e6) * 60;
      const each = Math.max(re, water / tubes);
      // ---------- the metal round the castings, for the model ----------
      const lean = CAST.side;
      const cut = Math.tan(rad(lean));
      const trapezoid = (x, y, w, h) => [
        [x, y - w / 2, 0],
        [x, y + w / 2, 0],
        [x, y + w / 2 - h * cut, -h],
        [x, y - w / 2 + h * cut, -h],
      ];
      const gateZ = up ? 1 : -1;
      const edge = (side, half, y) =>
        Array.from({ length: 9 }, (_, i) => {
          const t = y - half + (i * half) / 4;
          return [neat((edgeAt(rim, t)?.[side] ?? (side ? x1 : x0)) + (side ? -0.3 : 0.3)), t];
        });
      const door = (side, half, y, x) => {
        const E = edge(side, half, y);
        return [[x, y - half], ...E, [x, y + half]].map((c) => c.map(neat));
      };
      const prism = (P1, h, taper = 0) => ({ t: "prism", P: P1.map((c) => c.map(neat)), z: 0, h: neat(h), taper });
      const mid = [xs, shift0[1]];
      const metal = [
        ...(warm
          ? [
              { t: "cone", c: mid, r1: sp.Rb, r2: sp.r0, z: 0, h: sp.L },
              { t: "cone", c: mid, r1: neat(sp.Rb - sp.deep * cut * 0.5), r2: sp.Rb, z: -sp.deep, h: sp.deep },
              { t: "cone", c: mid, r1: sp.rb, r2: sp.rt, z: 0, h: sp.hs, cut: true },
              { t: "cyl", c: mid, r: sp.rb, z: -sp.deep - 1, h: sp.deep + 1, cut: true },
            ]
          : [{ t: "cyl", c: mid, r: D / 2, z: 0, h: Lb }]),
        n === 1
          ? prism(bar(xs - (warm ? 0 : 10), -one.w / 2, xm + 0.5, one.w / 2), -one.h, lean)
          : prism(
              bar(xs - (warm ? 0 : 10), shift0[1] - main.w / 2, xm - main.w / 2, shift0[1] + main.w / 2),
              -main.h,
              lean,
            ),
        ...(n === 1 || many ? [] : [prism(bar(xm - main.w, -main.w / 2, xm + 0.5, at[1] + main.w / 2), -main.h, lean)]),
        // the piece that feeds i + 1 castings on a side lies under those nearer to the middle too, where it is the narrower one
        ...arms.map((c, i) => prism(bar(xm - c.w, at[i] - c.w / 2, xm + 0.5, at[n - 1 - i] + c.w / 2), -c.h, lean)),
        ...at.flatMap((y) => [
          {
            t: "loft",
            A: trapezoid(xm - (n === 1 ? 1.5 : 4), y, one.w, one.h).map((c) => c.map(neat)),
            B: trapezoid(xf, y, wg, hf).map((c) => c.map(neat)),
          },
          prism(move(door(0, wg / 2, 0, xf - (up ? CAST.lap : 0.5)), 0, y), gateZ * hg),
          ...spots.flatMap((c) => [
            prism(bar(xo, y + c - wo / 2, xo + lo, y + c + wo / 2), -ho, lean),
            prism(move(door(1, 0.3 * wo, c, xo + (up ? CAST.lap : ho * cut + 0.5)), 0, y), gateZ * hog),
          ]),
        ]),
      ].map((c) =>
        c.t === "loft"
          ? { ...c, A: c.A.map(back0), B: c.B.map(back0) }
          : c.t === "prism"
            ? { ...c, P: c.P.map(back0) }
            : { ...c, c: back0(c.c) },
      );
      // ---------- picture ----------
      const shown = (P1, y = 0) => move(P1, -shift[0], y - shift[1]);
      const dot = (c, r) => points([{ t: "circle", c, r }], 15);
      const flat = (c) =>
        c.t === "cyl" || c.t === "cone"
          ? dot([0, 0], c.r || c.r1).map((g) => [g[0] + c.c[0], g[1] + c.c[1]])
          : c.t === "loft"
            ? [c.A[0], c.A[1], c.B[1], c.B[0]].map((g) => g.slice(0, 2))
            : c.P;
      return {
        warn,
        figure: {
          title: `Hareketli taraf, ayırma yüzeyinden; makinede ${aside ? "üst" : "sağ"} yan yukarı gelir`,
          label: "Basınçlı döküm kalıbının yerleşimi",
          polys: [
            [bar(-W / 2, -L / 2, W / 2, L / 2), "g"],
            [bar(-a / 2, -b / 2, a / 2, b / 2), "a"],
            ...rel.map((x) => [bar(x - d / 2, -L / 2, x + d / 2, L / 2), "p"]),
            ...metal.filter((c) => !c.cut).map((c) => [shown(flat(c)), "w"]),
            ...at.flatMap((y) => lines.map((c) => [shown(c.map(back0), y), c === rim ? "s" : "g"])),
            ...(slide?.faces || []).map((f) => {
              const X = [f.x, f.x + f.u * slide.xb].sort((g, c) => g - c);
              return [bar(X[0], f.y - slide.sw / 2, X[1], f.y + slide.sw / 2), "m"];
            }),
            ...every.map((c, i) => [dot(c, (i < n * pins.C.length ? dpin : dp0) / 2), "e"]),
            ...posts.map((c) => [dot(c, dp / 2), "g"]),
          ],
          key: [
            ["s", "Parça"],
            ["a", "Lokma"],
            ["w", warm ? "Yolluk, dağıtıcı ve taşma cepleri" : "Topuk, dağıtıcı ve taşma cepleri"],
            ["p", "Soğutma kanalı"],
            ["e", "İtici pim"],
            ...(slide ? [["m", "Yan maça kızağı"]] : []),
            ["g", "Plaka ve sütun"],
          ],
        },
        out: {
          part: p,
          cast: {
            n,
            pitch: cell,
            metal,
            D,
            Ds,
            Lb,
            wall,
            flange,
            x: neat(Xs),
            y: neat(Ys),
            aside,
            fill: fill.t,
            dp0,
            press,
            P,
            hot: sp,
          },
          k,
          sh,
          s,
          n: 1,
          a,
          b,
          m,
          shift,
          box,
          d,
          zu,
          zl,
          hu,
          hl,
          T1,
          T2: plate.T,
          cool: rel,
          coolUp: aside ? upper.map((x) => neat(x - shift[0])) : undefined,
          slide: slide && { ...slide, slot, wins },
          Xc: 0,
          Yc: 0,
          cav: [[0, 0, 1]],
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
          Tt: Tc,
          head: HEADS[M],
          over,
          ring: 0,
          E,
          posts,
          bolts,
          dowels,
          back,
          tie,
          inM,
          hold,
          Ts: 0,
          spotZ: 0,
          pins: every,
          dpin,
          pinD: every.map((c, i) => (i < n * pins.C.length ? dpin : dp0)),
          pinHead,
          travel,
          rest,
          H,
          sup: plate.sup,
          dsup: plate.dsup,
          press,
          F,
          steel: { 2344: "1.2344, 46 HRC", 2343: "1.2343, 46 HRC", 2367: "1.2367, 48 HRC" }[v.steel],
          name: p.name,
          plastic: q.n,
          metal: q.mat,
          vent: q.vent,
          cycle,
          nu: 0.8,
        },
        rows: [
          ["Kalıp seti", `${W}×${L}`, "mm"],
          ["Göz sayısı", n, ""],
          ["Lokma", `${f2(a)}×${f2(b)}`, `mm, yükseklik ${f2(hu)} ve ${f2(hl)}`],
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          ["Bir parça", (V * q.rho) / 1e6, "kg"],
          ["Bir baskının metali", mass / 1000, `kg (parça % ${say((n * V * 100) / shot.all, 2)})`],
          ["Dolum süresi", fill.t * 1000, `ms (dolunca % ${fill.S} katı)`],
          ["Yolluk ağzı", `${f2(wg)}×${f2(hg)}`, `mm, ${f2(hg * wg)} mm² (gereken ${f2(Ag)})`],
          ["Yolluk ağzında hız", speed, "m/s (en çok 60)", pass(speed <= 60)],
          [
            "Dağıtıcı",
            `${f2(main.w)}×${f2(main.h)}`,
            `mm, duvarlar ${lean}°${
              many
                ? ` ; gözler boyunca ${arms
                    .map((c) => `${f2(c.w)}×${f2(c.h)}`)
                    .reverse()
                    .join(", ")} mm`
                : n > 1
                  ? ` ; kollar ${f2(one.w)}×${f2(one.h)} mm`
                  : ""
            }`,
          ],
          [
            "Taşma cepleri",
            `${count}×${f2(wo)}×${f2(lo)}×${f2(ho)}`,
            `mm, parçanın % ${say((spill / V) * 100, 2)} kadarı`,
          ],
          ["Döküm basıncı", P, "MPa"],
          ["Ayırma yüzeyindeki alan", shot.flat / 100, "cm², dağıtıcı ve topukla"],
          ["Açma kuvveti", F / 1000, "kN"],
          ["Seçilen makine", press, `kN (gereken ${say((F * v.SF) / 1000)} kN)`],
          ...(warm
            ? [
                ["Yolluk burcu", `Ø${f2(2 * sp.r0)}`, `mm memede, ayırma yüzeyinde Ø${f2(2 * sp.Rb)}`],
                ["Yolluk konisi", `Ø${f2(2 * sp.rb)}×${sp.hs}`, `mm, içinden Ø${sp.db} su deliği`],
              ]
            : [
                ["Piston ve kovan", `Ø${D}`, `mm, kovanın dışı Ø${f2(Ds)}, topuk ${Lb} mm`],
                [
                  "Kovanın doluluğu",
                  shot.level * 100,
                  `% (${shot.stroke} mm yolda ; 15 ile 60 arası)`,
                  pass(shot.level >= 0.15),
                ],
                ["Dolumda piston hızı", shot.v2, "m/s (en çok 5)", pass(shot.v2 <= 5)],
              ]),
          ["Katılaşma süresi", tc, "s"],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor((3600 / cycle) * n), "parça"],
          ["Isı yükü", power, "kW"],
          ["Soğutma suyu", each, `l/dk her kanalda, ${tubes} kanal (Re en az 10000)`],
          ["Parçayı itme kuvveti", Fe / 1000, "kN, bir göz"],
          ["İtici pimler", `${pins.C.length}×Ø${f2(dpin)}`, `bir gözde ; dağıtıcı ve ceplerde ${must.length}×Ø${dp0}`],
          ["Pimin sıcak parçaya basıncı", sigma, `MPa (en çok ${q.push})`, pass(sigma <= q.push)],
          ["İtme yolu", travel, "mm"],
          ...(slide
            ? [
                ["Yan maça", inserts.length, `kızak, ${f2(slide.sw)} mm geniş, ${f2(slide.xb)} mm boyunda`],
                ["Kızak yolu", slide.S, "mm"],
                ...(slide.hyd
                  ? cylinderRows(slide)
                  : [["Eğik pim", `Ø${slide.d}`, `mm, ${f2(slide.al)}° (gereken Ø${f2(slide.least)})`]]),
                ["Yan maçayı çekme kuvveti", slide.Q / 1000, "kN"],
                ["Metalin kızağı itmesi", slide.push / 1000, `kN, takoz açısı ${f2(slide.be)}°`],
                ["Takozda yüzey basıncı", slide.bearing, "MPa (en çok 80)", pass(slide.bearing <= 80)],
                ...(slide.hyd ? [] : [["Kızağın çekildiği açılma", slide.open, "mm"]]),
              ]
            : []),
          [
            "Hareketli plakada esneme",
            plate.sag,
            `mm (en çok ${f2(5 * SAG)})${plate.sup.length ? `, ${plate.sup.length} destek kolonuyla` : ""}`,
            pass(plate.sag <= 5 * SAG),
          ],
          ["Kapalı kalıp yüksekliği", T1 + plate.T + H + 2 * Tc, "mm"],
        ],
        steps: [
          [
            "Dolum süresi",
            "t = K·s·(Ti − Tf + S·Z)/(Tf − Td)",
            `${String(q.K).replace(".", ",")}·${f2(s)}·(${q.Ti} − ${q.Tf} + ${fill.S}·${f2(q.Z)})/(${q.Tf} − ${q.Td}) = ${say(fill.t * 1000, 3)} ms`,
          ],
          [
            "Yolluk ağzı",
            "A = (V + Vt)/(t·v)",
            `(${say(V)} + ${say(Vo)})/(${say(fill.t, 3)}·${f2(vg * 1000)}) = ${f2(Ag)} mm²`,
          ],
          ["Dağıtıcı", "C = √(1,5·A/(2 − tan 10°)), en 2·C", `${f2(one.h)} mm derin, ${f2(one.w)} mm geniş`],
          [
            "Açma kuvveti",
            aside ? "F = p·A + Σ p·Am·tan β" : "F = p·A",
            `${f2(P)} MPa · ${say(shot.flat / 100)} cm²${aside ? ` + ${say(wedge / 1000)} kN (kilit takozlarından)` : ""} = ${say(F / 1000)} kN`,
          ],
          ...(warm
            ? [
                [
                  "Yolluk burcu",
                  "π·r² ≥ 1,1·Adağıtıcı",
                  `r = ${f2(sp.r0)} mm ; koni ile burç arasındaki kesit her yükseklikte bundan küçük değil`,
                ],
              ]
            : [
                [
                  "Kovanın doluluğu",
                  "φ = V/(A·S)",
                  `${say(shot.all / 1000)} cm³ / (${say(shot.A / 100)} cm² · ${shot.stroke / 10} cm) = % ${say(shot.level * 100, 3)}`,
                ],
                ["Piston hızı", "v = Ay·vy/Ap", `${f2(shot.v2)} m/s`],
              ]),
          ["Katılaşma", "t = β·s²", `${f2(q.beta)} s/mm² · en yavaş soğuyan kesit = ${say(tc, 3)} s`],
          [
            "Isı yükü",
            "P = m·(L + c·(Ti − Te))/t",
            `${say(mass / 1000)}·(${q.Q} + ${f2(q.cp)}·${q.Ti - q.Te})/${say(cycle)} = ${say(power)} kW ; su ${say(water)} l/dk`,
          ],
          [
            "İtme",
            "F = p·A·(μ·cos α − sin α)",
            `${q.grip} MPa · ${say(hug / 100)} cm² ; μ = ${f2(q.mu)}, α = 1° ; ${say(Fe / 1000)} kN`,
          ],
          ...(slide
            ? [
                [
                  "Yan maçayı çekme",
                  "Q = p·A·(μ·cos α − sin α) + 100 N",
                  `${q.grip} MPa ; burnun çevresi · derinliği ; ${say(slide.Q)} N`,
                ],
                ...(slide.hyd
                  ? cylinderSteps(slide)
                  : [
                      [
                        "Eğik pim",
                        "d = ∛(Q·h/(0,1·σ·cos²α))",
                        `h = ${f2(slide.lever)} mm, σ = 300 MPa ; Ø${f2(slide.least)}`,
                      ],
                      [
                        "Kızağın açılması",
                        "H = S/tan α",
                        `${f2(slide.S)}/tan ${f2(slide.al)}° = ${say(slide.open)} mm`,
                      ],
                    ]),
              ]
            : []),
          ["Plaka", "f = 5·F·l³/(384·E·I), cep için I yarıya iner", `${f2(plate.sag * 1000)} µm`],
        ],
      };
    },
  },
};
