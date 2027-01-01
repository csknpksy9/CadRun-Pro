// Gravity (permanent mould) casting: the metal runs by its own weight into a standing two part iron die. From the part as it was read this finds how
// it stands, pouring time, sprue, gate and risers, solidification and cycle, and the halves with their ejection; gravitymodel.js builds the parts.
// Everything is calculated as the die stands: X across, Y upwards, Z the way it opens; z = 0 is the parting plane.
import { edgeAt } from "./cast";
import { areaOf, round } from "./forge";
import { MOULDSAMPLE, RISERS, farthest } from "./mould";
import { oneSide, sideCore, sideRows, sideStep } from "./sidecore";
import { need, num, roundUp, say, sel } from "./machfields";

const PI = Math.PI;
export const rad = (a) => (a * PI) / 180;
const f2 = (x) => String(+(+x).toFixed(2)).replace(".", ",");
export const neat = (x) => +x.toFixed(4) + 0;
export const pass = (ok) => ({ ok });
const G = 9810; // mm/s²

// rho: density g/cm³, L: heat of solidification kJ/kg, c: heat capacity kJ/(kg·K), Tp: pouring, Ts: middle of solidification, Te: taken out at °C,
// beta: how much the metal shrinks while it is liquid and solidifies, sh: shrinkage to room temperature %
const AL = { rho: 2.65, L: 390, c: 1.05, Tp: 730, Ts: 585, Te: 430, beta: 0.055, sh: 0.7, mat: "Alüminyum" };
export const GRAVITYMETALS = {
  42100: { ...AL, n: "EN AC-42100 (AlSi7Mg0,3)" },
  43300: { ...AL, n: "EN AC-43300 (AlSi9Mg)", L: 430, Ts: 580, beta: 0.05 },
  44200: { ...AL, n: "EN AC-44200 (AlSi12)", L: 500, Ts: 577, Tp: 720, beta: 0.045, sh: 0.6 },
  46200: { ...AL, n: "EN AC-46200 (AlSi8Cu3)", rho: 2.75, Ts: 570 },
  21100: { ...AL, n: "EN AC-21100 (AlCu4Ti)", rho: 2.8, L: 390, Ts: 610, Tp: 750, beta: 0.065, sh: 0.8 },
};
export const GRAVITY = { edge: 66, guide: 25, leg: 40, neck: 8, cup: 35, slip: 40 };
export const GATESPEED = 500; // mm/s: aluminium tears its oxide skin when it enters faster
const EFF = 0.14; // the share of its metal that a round open riser can give
const PINS = [6, 8, 10, 12, 16];
export const PUSH = 15; // MPa a hot casting bears under a pin
export const GRIP = 5; // MPa with which it holds the core at most: a thin wall yields before, at 40 MPa
export const AIR = 25; // W/(m²K) from the outside of the die to the air, radiation included

// How long a wall of the modulus M (mm) takes to solidify and to cool to Te. The metal gives its heat through the contact, h = 4459·t^-0,44 W/(m²K)
// as measured for A356 in a bare steel mould, and through the coating, w mm thick with 0,4 W/(m·K)
export function solidTime(q, M, Td, w, Te = q.Ts) {
  const heat = q.rho * M * (q.L + q.c * (q.Tp - Te)) * 1000; // J/m²
  const gap = (q.Ts + (Te < q.Ts ? (Te - q.Ts) / 2 : 0) - Td) * 1;
  const dt = 0.02;
  let sum = 0;
  let t = 0;
  while (sum < heat && t < 3600) {
    t += dt;
    sum += (gap * dt) / (1 / (4459 * (t - dt / 2) ** -0.44) + w / 1000 / 0.4);
  }
  return t;
}
// A round riser, open above and 1,5 times as high as wide: its modulus
export const riserM = (D, H = 1.5 * D) => (D * H) / (4 * H + D);

const TURNS = { y: 0, x: 90, "-y": 180, "-x": -90 };
export const turned = (a) => {
  const [c, s] = [Math.round(Math.cos(rad(a))), Math.round(Math.sin(rad(a)))];
  return ([x, y, ...r]) => [c * x - s * y, s * x + c * y, ...r];
};
export const bar = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const flip = (P) => P.map(([x, y]) => [y, x]);

// Pillars, screws, ejector plates and return pins of a die of two halves of the size a × b, seen from the parting plane
export function frameOf(a, b, into = 0) {
  const M = 12;
  const gx = a / 2 - GRAVITY.guide;
  const gy = b / 2 - GRAVITY.guide;
  const dp = a > 420 ? 24 : 20;
  const posts = [1, -1].flatMap((i) => [1, -1].map((j) => [i * (gx - into), j * gy + (i > 0 && j > 0 ? -3 : 0)]));
  const ys = b / 2 - 62;
  const bolts = [1, -1].flatMap((i) =>
    (b >= 320 ? [-ys, 0, ys] : [-ys, ys]).map((y) => [i * (a / 2 - GRAVITY.leg / 2), y]),
  );
  const E = a - 2 * GRAVITY.leg - 4; // width of the ejector plates
  const rp = 12;
  const back = [1, -1].flatMap((i) => [1, -1].map((j) => [i * (E / 2 - 10), j * (b / 2 - (into ? 50 : 35))]));
  const tie = [1, -1].flatMap((i) => [1, -1].map((j) => [i * (E / 2 - 10), j * (b / 2 - (into ? 75 : 62))]));
  return { M, dp, db: dp + 10, posts, bolts, E, rp, back, tie };
}
// The pins that push a hot casting off its core. to: how it was turned, lines: its outlines as it stands, span: the narrower side of the core
export function castPins({ p, k, to, s, lines, rim, span }) {
  const height = Math.max(0, ...p.cores) * k;
  const inner = lines.filter((c) => c !== rim).reduce((x, c) => x + round(c), 0) || 0.8 * round(rim);
  const hug = height * (p.cores.length ? inner : 0) || 0.15 * p.A * k * k;
  const grip = Math.min(GRIP, (2 * 40 * s) / span); // a ring round the core
  const Fe = grip * hug * (0.45 * Math.cos(rad(2)) - Math.sin(rad(2)));
  const least = Math.min(16, Math.max(4, Math.ceil((p.proj * k * k) / 2500)));
  const press = (g) => Fe / ((g.C.length * PI * g.d ** 2) / 4);
  let pins = null;
  for (const d of PINS) {
    const C = p.pins.map((c) => to(c.map((x) => x * k))).filter((c) => c[3] >= d / 2 + 0.5);
    for (let i = least; i <= 24; i++) {
      const g = { d, C: farthest(C, i, d + 10) };
      if (g.C.length >= 2 && (!pins || press(g) < press(pins))) pins = g;
      if (g.C.length < i || press(g) <= PUSH) break;
    }
    if (pins && press(pins) <= PUSH) break;
  }
  need(pins, "İtici pim için yeterince düz ve geniş yer bulunamadı; açılma yönünü değiştirin");
  return { pins, height, Fe, press };
}

// What was asked, checked, and the part as it stands in the die: its box x0 to y1, z0, z1, height h, outlines, and its upper edge from e0 to e1
export function standing(v, q, warn) {
  const p = v.part;
  need(p?.box && p.outline?.length, "Önce parçayı modelden okuyun");
  need(
    !p.side && !p.lifts?.length && (!p.slides?.length || oneSide(p)),
    "Bu kalıpta yan delikler yalnız bir yanda, tek maçayla çıkarılır; öteki delikleri ve girintileri modelden kaldırın ya da açılma yönünü değiştirin",
  );
  need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
  need(v.Td >= 150 && v.Td <= 450, "Kalıp sıcaklığı 150 ile 450 °C arasında olmalı");
  need(v.w >= 0 && v.w <= 1, "Kaplama kalınlığı 0 ile 1 mm arasında olmalı");
  need(v.t >= 0 && v.idle >= 0, "Süreler sıfırdan küçük olamaz");
  need(v.wall === 0 || (v.wall >= 18 && v.wall <= 80), "Kalıp duvarı 18 ile 80 mm arasında olmalı");
  const sh = v.sh || q.sh;
  const k = 1 + sh / 100;
  const s = v.s || p.s;
  need(s >= 2 && s <= 60, `Et kalınlığı ${f2(s)} mm; bu hesap 2 ile 60 mm arası içindir`);
  if (s < 3) warn.push(`Et ${f2(s)} mm; kokil dökümde en az 3 mm olmalı, ince duvar dolmadan donar`);
  // ---------- how the part stands ----------
  const wide = p.box[3] - p.box[0];
  const tall = p.box[4] - p.box[1];
  const aside = p.slides?.[0]; // its core leaves to the right, away from the sprue
  need(
    !aside || v.up === "auto" || v.up === (aside.way > 0 ? "y" : "-y"),
    `Yan delikli parça bu kalıpta yalnız ${aside?.way > 0 ? "+Y" : "−Y"} yukarı bakacak biçimde durur; Kendiliğinden seçin`,
  );
  const turn = aside ? (aside.way > 0 ? 0 : 180) : TURNS[v.up === "auto" ? (tall <= wide ? "y" : "x") : v.up];
  const to = turned(turn);
  const B = p.box.map((c) => c * k);
  const [c0, c1] = [to([B[0], B[1]]), to([B[3], B[4]])];
  const [x0, x1] = [Math.min(c0[0], c1[0]), Math.max(c0[0], c1[0])];
  const [y0, y1] = [Math.min(c0[1], c1[1]), Math.max(c0[1], c1[1])];
  const [z0, z1] = [B[2], B[5]];
  const h = y1 - y0;
  need(x1 - x0 >= 20 && h >= 15, "Parça bu kalıp için çok küçük");
  const V = p.V * k ** 3;
  const lines = p.outline.map((P) => P.map((c) => to(c.map((x) => x * k))));
  const rim = lines.reduce((g, P) => (Math.abs(areaOf(P)) > Math.abs(areaOf(g)) ? P : g));
  const face = p.gate?.s ?? (z1 > -z0 ? 1 : -1); // on which side of the parting plane the wall at the rim lies
  // the upper edge, where risers can stand
  const over = flip(rim);
  const topAt = (x) => edgeAt(over, x)?.[1];
  const X = Array.from({ length: 81 }, (_, i) => x0 + ((i + 0.5) * (x1 - x0)) / 81).filter(
    (x) => topAt(x) > y1 - 0.06 * h - 1,
  );
  const [e0, e1] = [X[0], X.at(-1)];
  return { k, sh, s, turn, to, aside, x0, x1, y0, y1, z0, z1, h, V, lines, rim, face, topAt, e0, e1 };
}

// The core of a side hole beside the die. x: how far the casting reaches, dies: pressure of the metal as sidecore.js takes it
export function coreBeside(aside, v, { k, s, x, dies }) {
  const [y0, y1] = [aside.y0, aside.y1].map((y) => y * k * aside.way).sort((c, g) => c - g);
  const win = { y0, y1, top: aside.top * k, in: aside.in * k, out: aside.out * k };
  const core = sideCore(win, {
    grip: Math.min(GRIP, (2 * 40 * s) / Math.min(y1 - y0, win.top)),
    mu: 0.45 * Math.cos(rad(2)) - Math.sin(rad(2)),
    ph: v.ph,
    x: neat(x + 8),
    dies,
  });
  core.tip = neat(win.in);
  core.cut = [1, neat(y0), neat(y1), neat(win.top)];
  core.clear = Math.max(core.half + GRAVITY.guide + 17, core.off + 10); // to the pillars
  return core;
}

export const GRAVITIES = {
  gravity: {
    label: "Kokil Döküm Kalıbı",
    group: "kalip",
    title: "Metal Döküm Kalıpları",
    icon: "Boxes",
    // Source: Yolluk ağzında en çok 0,5 m/s, kalıp ve döküm sıcaklığı: bruynseels.co.uk; dolum süresi: mm başına 1-2 s (zj-xfmac.com); kalıp duvarı 18-50 mm: MEGEP Kokil Kalıp; en az 3 kat et ve besleyici modülü 1,2 kat: huaxiao-alloy.com; ısı geçişi: IJMSE 413 (A356, basınçsız); kaplama, büzülme, besleyici verimi ve pim basıncı yaygın değerler
    note: "Erimiş alüminyum ağırlığıyla, ayakta duran iki parçalı kokile dökülür: havşadan aşağı daralan düşey yolluktan iner, yan yolluk ağzından yavaşça girip parçayı alttan yukarı doldurur. Üstteki açık besleyiciler, katılaşırken büzülen metali tamamlar. Kalıp yana açılır, itici pimler dökümü hareketli yarımdan iter.",
    inputs: [
      { k: "part", l: "Döküm parça", t: "part", d: MOULDSAMPLE },
      sel(
        "metal",
        "Alaşım",
        "42100",
        Object.entries(GRAVITYMETALS).map(([k, q]) => [k, q.n]),
      ),
      sel("up", "Dökümde yukarı bakan yan", "auto", [
        ["auto", "Kendiliğinden (en az yükseklik)"],
        ["y", "+Y"],
        ["x", "+X"],
        ["-y", "−Y"],
        ["-x", "−X"],
      ]),
      num("sh", "Çekme payı (0: alaşıma göre)", "%", 0),
      num("s", "Et kalınlığı (0: modelden)", "mm", 0),
      num("t", "Dolum süresi (0: ete göre)", "s", 0),
      num("Td", "Kalıp sıcaklığı", "°C", 320),
      num("w", "Kaplama kalınlığı", "mm", 0.2),
      num("wall", "Kalıp duvarı (0: ete göre)", "mm", 0),
      num("ph", "Maça silindirinin basıncı", "bar", 100, { when: (v) => !!v.part?.slides?.length }),
      num("idle", "Açma, çıkarma, kapama süresi", "s", 25),
      sel("steel", "Kalıp malzemesi", "2344", [
        ["2344", "1.2344, 44 HRC"],
        ["2343", "1.2343, 44 HRC"],
        ["GJL", "EN-GJL-250 (dökme demir)"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const q = GRAVITYMETALS[v.metal];
      const warn = [];
      const { k, sh, s, turn, to, aside, x0, x1, y0, y1, z0, z1, h, V, lines, rim, face, topAt, e0, e1 } = standing(
        v,
        q,
        warn,
      );
      // ---------- risers on the upper edge ----------
      const Mc = s / 2;
      const want = (q.beta * V) / (EFF - q.beta); // a riser gives EFF of its metal and shrinks itself
      let R = null;
      for (let D = 20; D <= 160 && !R; D += 2) {
        if (riserM(D) < 1.2 * Mc) continue;
        const reach = D + 2 * 4 * s; // each feeds four walls to both sides
        const room = Math.floor((x1 - x0 + 8) / (D + 8));
        const n = Math.max(1, Math.min(4, room, Math.ceil((e1 - e0) / reach)));
        const H = 1.5 * D;
        if ((n * PI * D * D * H) / 4 >= want) R = { D, H, n, reach, V: (n * PI * D * D * H) / 4 };
      }
      need(R, "Parça bu kalıp tipi için çok ağır; besleyici Ø160'ı aşıyor");
      if (R.n * R.reach < e1 - e0)
        warn.push(
          "Besleyiciler üst kenarın bütününü beslemiyor; aralarda çekme boşluğu kalabilir, eti kalınlaştırın ya da parçayı çevirin",
        );
      const spots = Array.from({ length: R.n }, (_, i) =>
        R.n === 1 ? (e0 + e1) / 2 : e0 + ((i + 0.5) * (e1 - e0)) / R.n,
      );
      const seat = Math.max(...spots.map(topAt)) + GRAVITY.neck; // the risers stand on one height
      // ---------- side core ----------
      let core = null;
      if (aside) {
        core = coreBeside(aside, v, {
          k,
          s,
          x: Math.max(x1, spots.at(-1) + R.D / 2),
          dies: q.rho * 9.81 * (y1 - y0 + 1.5 * R.D),
        });
        // the pillars stand above and below it, so that small parts get higher risers
        const H = Math.max(R.H, roundUp(core.y + core.clear - seat, 1));
        R = { ...R, H, V: (R.n * PI * R.D * R.D * H) / 4 };
      }
      const ytop = neat(seat + R.H);
      const neckW = Math.min(0.8 * R.D, 0.9 * (x1 - x0));
      const neckT = Math.min(1.2 * s, 0.8 * R.D);
      // ---------- sprue and gate ----------
      const poured0 = V + R.V;
      const t = v.t || Math.max(2, s);
      const Q = (poured0 * 1.08) / t; // mm³/s, sprue and runner run along
      const yb = y0 + Math.max(2, 0.04 * h); // underside of the gate
      const Hs = ytop - yb;
      const head = Hs - (y1 - yb) ** 2 / (2 * Hs); // the metal rises against the stream
      const choke = Q / (0.8 * Math.sqrt(2 * G * head));
      const rb = Math.max(5, roundUp(Math.sqrt(choke / PI), 0.5));
      const rt = roundUp(rb * (Hs / GRAVITY.slip) ** 0.25, 0.5);
      const rc = roundUp(Math.max(18, 2 * rt), 1);
      const Ag = Q / GATESPEED;
      const tg = neat(Math.min(0.8 * s, Math.max(0.5 * s, 2.5, Ag / (0.6 * h))));
      const hg = neat(Math.min(0.75 * h, Math.max(8, Ag / tg)));
      const speed = Q / (tg * hg);
      if (speed > 1.02 * GATESPEED)
        warn.push(
          `Yolluk ağzında hız ${say(speed / 1000, 3)} m/s; oksit karışır. Dolum süresini uzatın ya da parçayı yüksek kenarı yana gelecek biçimde çevirin`,
        );
      const Y = Array.from({ length: 13 }, (_, i) => yb + (i * hg) / 12);
      const door = Y.map((y) => [(edgeAt(rim, y)?.[0] ?? x0) + 0.3, y]);
      const land = Math.min(...door.map((c) => c[0])) - 4; // the runner ends here, the thin gate goes on
      const xs = neat(Math.min(land, x0) - 20 - rt);
      const tr = neat(Math.min(2.2 * tg + 2, 2 * rb));
      const gateZ = face > 0 ? 0 : -tg;
      const Vs =
        (PI * Hs * (rb * rb + rb * rt + rt * rt)) / 3 +
        ((rc * rc - rt * rt) * PI * GRAVITY.cup) / 3 +
        (land - xs) * hg * tr;
      const poured = V + R.V + Vs + R.n * neckW * neckT * GRAVITY.neck;
      // ---------- halves ----------
      const wall = v.wall || Math.min(50, Math.max(25, roundUp(3 * s, 5)));
      const [left, right] = [
        Math.min(xs - rc, spots[0] - R.D / 2),
        Math.max(x1, spots.at(-1) + R.D / 2, core ? core.x + core.long - GRAVITY.edge : -1e9),
      ];
      const a = roundUp(right - left + 2 * GRAVITY.edge, 10);
      let b = Math.max(200, roundUp(ytop - y0 + Math.max(wall, 45), 10)); // room for pillars and screws at the sides
      if (core) {
        b = Math.max(b, roundUp(ytop - core.y + core.clear, 10));
      }
      const shift = [neat((left + right) / 2), neat(ytop - b / 2)];
      const hu = roundUp(Math.max(z1 + wall, R.D / 2 + wall, rc + wall, core?.need || 0), 5);
      const hl = roundUp(Math.max(-z0, R.D / 2, rc) + wall, 5);
      need(a <= 900 && b <= 900 && hu <= 300, "Kalıp 900 mm'yi aşıyor; bu tip için parça çok büyük");
      const local = ([x, y, z]) => [neat(x - shift[0]), neat(y - shift[1]), neat(z)];
      const frame = frameOf(a, b, core?.into);
      // ---------- ejection ----------
      const { pins, height, Fe, press } = castPins({ p, k, to, s, lines, rim, span: Math.min(x1 - x0, h) });
      const sigma = press(pins);
      if (sigma > PUSH) warn.push("İtici pimler sıcak parçaya fazla basıyor; eğimi artırın ya da düz yerleri büyütün");
      const must = [
        ...spots.map((x) => [x, seat + 0.5 * R.D, -R.D / 2]),
        [neat((xs + rb + land) / 2), yb + hg / 2, -tr / 2],
      ];
      const every = [...pins.C, ...must].map(local);
      const pinD = every.map((_, i) => (i < pins.C.length ? pins.d : 8));
      const travel = roundUp(Math.max(height, R.D / 2, 5) + 10, 1);
      const [e1p, e2p, rest] = [16, 20, 3];
      const Hr = RISERS.find((x) => x >= e1p + e2p + travel + rest);
      need(Hr, "İtme yolu bu kalıp için çok uzun");
      // ---------- time and heat ----------
      const tw = solidTime(q, Mc, v.Td, v.w);
      const tf = solidTime(q, riserM(R.D), v.Td, v.w, Math.min(q.Ts, 540));
      const mass = (poured * q.rho) / 1e6;
      const heat = mass * (q.L + q.c * (q.Tp - q.Te)); // kJ
      const skin = (2 * (a * b + (a + b) * (hu + hl))) / 1e6; // m²
      const loses = (AIR * skin * (v.Td - 30)) / 1000; // kW
      const work = t + tf + v.idle;
      const cycle = Math.max(work, heat / loses);
      if (heat / loses > 1.3 * work)
        warn.push(
          `Kalıp ısısını ${say(heat / loses, 3)} s'de havaya verebilir, iş ise ${say(work, 3)} s sürüyor; arkadan hava üflenirse çevrim kısalır`,
        );
      if (t > 0.6 * tw)
        warn.push(
          `Dolum ${say(t, 3)} s, ince duvar ${say(tw, 3)} s'de donuyor; metal yarı yolda donabilir. Kalıbı ısıtın, kaplamayı kalınlaştırın ya da daha hızlı dökün`,
        );
      const flat = p.proj * k * k + R.n * R.D * R.H + (rb + rt) * Hs + (land - xs) * hg;
      const F = ((q.rho / 1e6) * 9.81 * Hs * flat * 1.5 * 2) / 3; // N; the pressure grows with the depth
      // ---------- the metal round the casting ----------
      const prism = (P, z, d) => ({ t: "prism", P: P.map((c) => c.map(neat)), z: neat(z), h: neat(d), taper: 0 });
      const post = (x, y, r1, r2, d) => ({ t: "post", c: [neat(x), 0], y: neat(y), r1, r2, h: neat(d) });
      const metal = [
        post(xs, yb - 8, rb, rt, ytop - yb + 8),
        post(xs, ytop - GRAVITY.cup, rt, rc, GRAVITY.cup),
        prism(bar(xs, yb, land + 0.01, yb + hg), -tr / 2, tr),
        prism([[land - 0.5, yb], ...door, [land - 0.5, yb + hg]], gateZ, tg),
        ...spots.flatMap((x) => [
          post(x, seat, R.D / 2, R.D / 2, ytop - seat),
          prism(
            [
              [x - neckW / 2, seat + 0.3 * R.D],
              // the underside follows the edge of the part
              ...Array.from({ length: 13 }, (_, i) => x + ((i - 6) * neckW) / 12).map((c) => [
                c,
                (topAt(c) ?? topAt(x)) - 0.3,
              ]),
              [x + neckW / 2, seat + 0.3 * R.D],
            ],
            face > 0 ? 0 : -neckT,
            neckT,
          ),
        ]),
      ];
      const shown = (P) => P.map((c) => [c[0] - shift[0], c[1] - shift[1]]);
      const dot = ([x, y], r) =>
        Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i * PI) / 12), y + r * Math.sin((i * PI) / 12)]);
      const side = (c) =>
        c.t === "post"
          ? [
              [c.c[0] - c.r1, c.y],
              [c.c[0] + c.r1, c.y],
              [c.c[0] + c.r2, c.y + c.h],
              [c.c[0] - c.r2, c.y + c.h],
            ]
          : c.P;
      return {
        warn,
        figure: {
          title: "Hareketli yarım, ayırma yüzeyinden; kalıp dökümde böyle durur",
          label: "Kokil kalıbın yerleşimi",
          polys: [
            [bar(-a / 2, -b / 2, a / 2, b / 2), "a"],
            ...metal.map((c) => [shown(side(c)), "w"]),
            ...lines.map((c) => [shown(c), c === rim ? "s" : "g"]),
            ...every.map((c, i) => [dot(c, pinD[i] / 2), "e"]),
            ...frame.posts.map((c) => [dot(c, frame.dp / 2), "g"]),
            ...(core
              ? [
                  [
                    bar(core.x - shift[0], core.y - shift[1] - core.sw / 2, a / 2, core.y - shift[1] + core.sw / 2),
                    "m",
                  ],
                  [bar(core.tip - shift[0], core.cut[1] - shift[1], core.x - shift[0], core.cut[2] - shift[1]), "m"],
                ]
              : []),
          ],
          key: [
            ["s", "Parça"],
            ["a", "Kalıp yarımı"],
            ["w", "Yolluk ve besleyiciler"],
            ["e", "İtici pim"],
            ["g", "Kılavuz sütun"],
            ...(core ? [["m", "Yan maça (karşı yarımda)"]] : []),
          ],
        },
        out: {
          part: p,
          turn,
          k,
          sh,
          s,
          a,
          b,
          hu,
          hl,
          shift,
          metalwork: metal,
          side: core,
          ...frame,
          leg: GRAVITY.leg,
          Hr,
          e1: e1p,
          e2: e2p,
          rest,
          travel,
          pins: every,
          pinD,
          Tb: 30,
          Tf: 30,
          over: 25,
          risers: R,
          rb,
          rt,
          rc,
          gate: [hg, tg],
          coat: v.w,
          Td: v.Td,
          q,
          F,
          mass,
          cycle,
          steel: { 2344: "1.2344, 44 HRC", 2343: "1.2343, 44 HRC", GJL: "EN-GJL-250" }[v.steel],
        },
        rows: [
          ["Kalıp yarımları", `${f2(a)}×${f2(b)}`, `mm, kalınlık ${f2(hu)} ve ${f2(hl)}`],
          ["Kalıp duvarı", wall, "mm"],
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          ["Bir parça", (V * q.rho) / 1e6, "kg"],
          ["Bir dökümün metali", mass, `kg (parça % ${say((V / poured) * 100, 2)})`],
          ["Dolum süresi", t, "s"],
          ["Metalin kalıpta yükselişi", h / t, "mm/s"],
          ["Düşey yolluk", `Ø${f2(2 * rt)}/Ø${f2(2 * rb)}`, `mm, ${f2(Hs)} mm yüksek (altta gereken ${f2(choke)} mm²)`],
          ["Yolluk ağzı", `${f2(hg)}×${f2(tg)}`, "mm"],
          ["Yolluk ağzında hız", speed / 1000, "m/s (en çok 0,5)", pass(speed <= 1.02 * GATESPEED)],
          ["Besleyici", `${R.n}×Ø${R.D}×${f2(R.H)}`, "mm, üstü açık"],
          ["Besleyicinin modülü", riserM(R.D), `mm (en az ${f2(1.2 * Mc)})`, pass(riserM(R.D) >= 1.2 * Mc)],
          ["Duvarın katılaşması", tw, "s"],
          ["Besleyicinin katılaşması", tf, "s"],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor(3600 / cycle), "parça"],
          ["Kalıba geçen ısı", heat, `kJ her dökümde, havaya ${say(loses, 3)} kW`],
          ["Metalin kalıbı açma kuvveti", F / 1000, "kN (1,5 emniyetle)"],
          ["Parçayı itme kuvveti", Fe / 1000, "kN"],
          ["İtici pimler", `${pins.C.length}×Ø${pins.d}`, `yolluk ve besleyicilerde ${must.length}×Ø8`],
          ["Pimin sıcak parçaya basıncı", sigma, `MPa (en çok ${PUSH})`, pass(sigma <= PUSH)],
          ["İtme yolu", travel, "mm"],
          ...(core ? sideRows(core) : []),
        ],
        steps: [
          ["Yolluk altı", "A = Q/(0,8·√(2·g·Ho))", `${say(Q / 1000)} cm³/s, Ho = ${f2(head)} mm ; ${f2(choke)} mm²`],
          [
            "Yolluğun daralması",
            "rü/ra = (H/h₀)^¼",
            `${f2(Hs)}/${GRAVITY.slip} ; Ø${f2(2 * rt)} → Ø${f2(2 * rb)} (en az Ø10)`,
          ],
          ["Yolluk ağzı", "A = Q/v", `${say(Q / 1000)} cm³/s / 0,5 m/s = ${f2(Ag)} mm²`],
          ["Besleyici, ısı", "Mb ≥ 1,2·s/2", `D·H/(4·H + D) = ${f2(riserM(R.D))} mm`],
          [
            "Besleyici, hacim",
            "Vb ≥ β·V/(0,14 − β)",
            `β = % ${f2(q.beta * 100)} ; ${say(want / 1000)} cm³ gerek, ${say(R.V / 1000)} cm³ var`,
          ],
          [
            "Katılaşma",
            "∫ ΔT/(1/h + w/λ) dt = ρ·M·(L + c·ΔTa)",
            `h = 4459·t^-0,44 ; kaplama ${f2(v.w)} mm, λ = 0,4 W/mK ; ${say(tw, 3)} s`,
          ],
          [
            "Isı dengesi",
            "t = E/(α·A·ΔT)",
            `${say(heat)} kJ / ${say(loses, 3)} kW = ${say(heat / loses, 3)} s ; α = ${AIR} W/m²K`,
          ],
          ...(core ? [sideStep(core)] : []),
        ],
      };
    },
  },
};
