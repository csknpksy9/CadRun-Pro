// Tilt casting: a gravity die with a basin fixed to its upper side. The metal is poured into the basin while the die lies, its mouth a little raised;
// then the die is tilted upright about a level axis and the metal runs over into it slowly, with no sprue to fall through. The wide mouth is the
// feeder: the hottest metal comes last and stays there. Feeder, basin, the filling angle by angle, the programme of the tilt and the torque are found
// here; gravitymodel.js builds the parts. Axes as in gravity.js: Y is up when the die stands, z = 0 the parting plane, the moving half lies below it
// at the start. Angles: 0 when the die lies level, 90 when it stands.
import {
  AIR,
  GATESPEED,
  GRAVITIES,
  GRAVITY,
  GRAVITYMETALS,
  PUSH,
  bar,
  castPins,
  coreBeside,
  frameOf,
  neat,
  pass,
  solidTime,
  standing,
} from "./gravity";
import { need, num, roundUp, say } from "./machfields";
import { RISERS } from "./mould";
import { sideRows, sideStep } from "./sidecore";

const PI = Math.PI;
const f2 = (x) => String(+(+x).toFixed(2)).replace(".", ",");
const rad = (a) => (a * PI) / 180;
const G = 9810; // mm/s²
const EFF = 0.14; // the share of its metal that an open feeder gives
export const BASIN = { fall: 45, wall: 12, ear: 28, bolt: 10, side: 5, spare: 15, bar: 20, gap: 10, slit: 0.3 }; // fall: slope of its floor
export const STAGES = 5;
// A step of the programme as it is written
export const turnOf = (c) => [c.from, c.to].map((a) => `${String(Math.round(a)).replace("-", "−")}°`).join(" → ");
export const QUICK = 30; // °/s, no faster than this

// How the metal goes over while the die tilts from -raise to 90°. boxes: of the cavity, { y0, y1, z0, z1, V } from the mouth inwards, y below 0;
// lip: z of the edge over which the metal runs; cup: { L, W, top } of the basin; V: all the metal. Calm levels are assumed.
// → for every angle: what is in the cavity, how far the metal falls behind the lip, how high it stands over the lip
export function pouring({ boxes, lip, cup, V, raise, step = 1.5 }) {
  const fill = (b, ny, nz) => {
    const [dy, dz] = [(b.y1 - b.y0) / ny, (b.z1 - b.z0) / nz];
    return Array.from({ length: ny * nz }, (_, i) => [
      b.y0 + ((i % ny) + 0.5) * dy,
      b.z0 + (Math.floor(i / ny) + 0.5) * dz - lip,
      b.V / (ny * nz),
    ]);
  };
  const inside = boxes.flatMap((b) => fill(b, 24, 12));
  const deep = cup.L * Math.tan(rad(BASIN.fall));
  const box = { y0: 0, y1: cup.L, z0: lip - deep, z1: cup.top, V: cup.L * (cup.top - lip + deep) * cup.W };
  const basin = fill(box, 30, 30).filter(([y, z]) => z >= -y * Math.tan(rad(BASIN.fall)));
  const out = [];
  let most = 0;
  const n = Math.ceil((90 + raise) / step);
  for (let i = 0; i <= n; i++) {
    const a = -raise + ((90 + raise) * i) / n;
    const [c, s] = [Math.cos(rad(a)), Math.sin(rad(a))];
    const level = (L) => L.map(([y, z, w]) => [z * c + y * s, w]).sort((g, j) => g[0] - j[0]);
    const into = level(inside);
    const held = level(basin);
    const below = (L) => L.reduce((t, [e, w]) => t + (e < 0 ? w : 0), 0);
    const over = V - below(held);
    let got = 0;
    let fall = 0;
    let high = 0;
    if (over > 0 && over < below(into)) {
      got = over;
      let t = 0;
      fall = -(into.find((q) => (t += q[1]) >= over)?.[0] ?? 0);
    } else if (over > 0) {
      // one level in the basin and in the die
      let t = 0;
      for (const [e, w, m] of [...into.map((q) => [...q, 1]), ...held].sort((g, j) => g[0] - j[0])) {
        if (t >= V) break;
        t += w;
        high = Math.max(0, e);
        if (m) got += w;
      }
    }
    most = Math.max(most, got);
    out.push({ a, V: most, fall, high });
  }
  return out;
}
// The tilt in equal steps of angle, so timed that the metal goes over evenly, and never quicker than QUICK. t: for the whole way, s
export function programme(path, t) {
  const at = (a) => path.reduce((g, q) => (Math.abs(q.a - a) < Math.abs(g.a - a) ? q : g));
  const [a0, a1] = [path[0].a, path.at(-1).a];
  const wide = (a1 - a0) / STAGES;
  const S = Array.from({ length: STAGES }, (_, i) => {
    const [from, to] = [a0 + i * wide, a0 + (i + 1) * wide];
    const L = path.filter((q) => q.a >= from - 1e-6 && q.a <= to + 1e-6);
    // greatest mm³ for a degree, over about six degrees, as the grid is coarse
    const steep = Math.max(
      ...L.map((q) => {
        const [x, y] = [at(q.a - 3), at(q.a + 3)];
        return (y.V - x.V) / (y.a - x.a);
      }),
    );
    return { from, to, steep };
  });
  // the same flow in every step, as far as the greatest speed allows
  const times = (Q) => S.map((c) => Math.max((c.steep * wide) / Q, wide / QUICK));
  let [lo, hi] = [path.at(-1).V / t / 10, (path.at(-1).V / t) * 1e3];
  for (let i = 0; i < 60; i++) {
    const Q = Math.sqrt(lo * hi);
    if (times(Q).reduce((g, c) => g + c, 0) > t) lo = Q;
    else hi = Q;
  }
  const T = times(hi);
  const spare = t / T.reduce((g, c) => g + c, 0);
  return S.map(({ from, to, steep }, i) => ({ from, to, t: T[i] * spare, Q: (steep * wide) / (T[i] * spare) }));
}

const base = GRAVITIES.gravity.inputs;
export const TILTS = {
  tilt: {
    label: "Devirmeli Döküm Kalıbı",
    group: "kalip",
    title: "Metal Döküm Kalıpları",
    icon: "Boxes",
    // Source: 0,5 m/s and a start above the level: Campbell; Mi et al. (at most 10°), Ransing et al. (16°), Arch. Foundry Eng. 2023/4 (20°); solidification and the die as in gravity.js. Slope of the basin 45°, its walls and allowances, feeder yield 14 %, time of the tilt from the wall and the safety 1,5 are common values or own choice
    note: "Metal, kalıp yatıkken üstüne bağlı potaya dökülür; kalıp yavaşça dikilirken potadan geniş ağızdan içeri akar. Düşey yolluk yoktur, metal yüksekten düşmez, hava aynı ağızdan çıkar. Ağız aynı zamanda besleyicidir: en sıcak metal orada kalır ve parçayı besler. Başlangıç eğimi, süreler ve paylar yaygın değerlerdir; imalattan önce bir kalıpçı denetlemelidir.",
    inputs: [
      ...base
        .filter((c) => c.k !== "t")
        .map((c) => (c.k === "up" ? { ...c, l: "Dikilince yukarı bakan yan (ağız burada)" } : c)),
      num("t", "Devirme süresi (0: ete göre)", "s", 0),
      num("raise", "Başlangıçta ağzın yukarı eğimi", "°", 10),
    ],
    run(v) {
      const p = v.part;
      const q = GRAVITYMETALS[v.metal];
      const warn = [];
      const S0 = standing(v, q, warn);
      const { k, sh, s, turn, to, aside, x0, x1, y0, y1, z0, z1, h, V, lines, rim, face, topAt, e0, e1 } = S0;
      need(v.raise >= 0 && v.raise <= 20, "Ağzın başlangıç eğimi 0 ile 20° arasında olmalı");
      const quickest = roundUp((90 + v.raise) / QUICK, 0.5);
      need(
        v.t === 0 || (v.t >= quickest && v.t <= 120),
        `Devirme süresi ${f2(quickest)} ile 120 s arasında olmalı (en çok ${QUICK} °/s)`,
      );
      // ---------- the mouth, which is the feeder ----------
      const Mc = s / 2;
      const want = (q.beta * V) / (EFF - q.beta);
      let F0 = null;
      for (let T = 16; T <= 120 && !F0; T += 2) {
        const W = roundUp(Math.max(T, Math.min(300, Math.max(40, 0.5 * (e1 - e0), e1 - e0 - 8 * s))), 2);
        const d = Math.min(8, T / 4); // its sides lean, to come out of both halves
        const H = roundUp(Math.max(30, 1.2 * T), 2);
        const A = T * (W - d);
        const M = (A * H) / (2 * (W + T) * H + A);
        if (M >= 1.2 * Mc && A * H >= want) F0 = { T, W, d, H, A, M };
      }
      need(F0, "Parça bu kalıp tipi için çok ağır; besleyici ağız 120 mm'den kalın olmalı");
      if (F0.W + 8 * s < e1 - e0)
        warn.push(
          "Ağız üst kenarın bütününü beslemiyor; uçlarda çekme boşluğu kalabilir, eti kalınlaştırın ya da parçayı çevirin",
        );
      const mid = neat((e0 + e1) / 2);
      const seat = Math.max(...[-1, 0, 1].map((i) => topAt(mid + (i * F0.W) / 4) ?? y1)) + GRAVITY.neck;
      let core = null;
      if (aside) {
        core = coreBeside(aside, v, {
          k,
          s,
          x: Math.max(x1, mid + F0.W / 2),
          dies: q.rho * 9.81 * (h + GRAVITY.neck + F0.H),
        });
        F0.H = Math.max(F0.H, roundUp(core.y + core.clear - seat, 1)); // the pillars stand above and below it
      }
      const Vf = F0.A * F0.H;
      const ytop = neat(seat + F0.H);
      const neckW = Math.min(0.9 * (F0.W - 2 * F0.d), 0.9 * (x1 - x0));
      const neckT = Math.min(1.5 * s, 0.9 * F0.T);
      const Vn = neckW * neckT * GRAVITY.neck;
      const poured = V + Vf + Vn;
      // ---------- basin ----------
      const lip = -F0.T / 2;
      const Wb = roundUp(F0.W + 2 * BASIN.side, 5);
      const [down, up] = [Math.tan(rad(BASIN.fall)), Math.tan(rad(v.raise))];
      const Lb = roundUp(Math.sqrt((2 * 1.1 * poured) / (Wb * (down + up))), 5);
      const stop = F0.T / 2 + BASIN.gap; // here a bar on the fixed half closes the basin
      const rimZ = neat(Math.max(stop + BASIN.bar, lip + Lb * up) + BASIN.spare);
      const path = pouring({
        boxes: [
          { y0: y0 - ytop, y1: y1 - ytop, z0, z1, V },
          { y0: seat - ytop, y1: 0, z0: lip, z1: -lip, V: Vf + Vn },
        ],
        lip,
        cup: { L: Lb, W: Wb, top: rimZ + 200 },
        V: poured,
        raise: v.raise,
      });
      // how high the metal stands at the bar on the fixed half
      const bar1 = Math.max(
        ...path.filter((c) => c.a > 20).map((c) => (c.high - (stop - lip) * Math.cos(rad(c.a))) / Math.sin(rad(c.a))),
      );
      const barH = roundUp(Math.max(15, bar1 + 10), 5);
      need(barH <= Lb, "Metal dikilirken potadan taşar; parçayı alçak kenarı yukarı gelecek biçimde çevirin");
      // ---------- time of the tilt ----------
      const room = (neckW * neckT) / 2; // the air goes out over the metal
      const swift = (t) => Math.max(...programme(path, t).map((c) => c.Q)) / room;
      const tw = solidTime(q, Mc, v.Td, v.w);
      let t = v.t || Math.max(quickest, roundUp(Math.min(1.5 * s, 0.5 * tw), 0.5));
      while (!v.t && t < 120 && swift(t) > GATESPEED) t += 0.5;
      const S = programme(path, t);
      const speed = swift(t);
      if (speed > 1.02 * GATESPEED)
        warn.push(`Ağızda hız ${say(speed / 1000, 3)} m/s; oksit karışır. Devirme süresini uzatın`);
      const fall = Math.max(...path.map((c) => c.fall));
      const drop = Math.sqrt(2 * G * fall);
      const Hs = ytop - y0 - Math.max(2, 0.04 * h);
      const plain = Math.sqrt(2 * G * Hs); // at the foot of the sprue of an upright die
      if (v.raise < 5)
        warn.push("Ağız başlangıçta en az 5° yukarı baksın; yoksa metal dökülürken potadan kalıba kaçar");
      // ---------- halves ----------
      const wall = v.wall || Math.min(50, Math.max(25, roundUp(3 * s, 5)));
      const ear = neat(Wb / 2 + BASIN.wall + BASIN.ear / 2);
      const [left, right] = [
        Math.min(x0, mid - F0.W / 2),
        Math.max(x1, mid + F0.W / 2, core ? core.x + core.long - GRAVITY.edge : -1e9),
      ];
      const half = ear + 10 + GRAVITY.guide + 20 + (core?.into || 0); // the basin is screwed on between the pillars
      const [l, r] = [Math.min(left - GRAVITY.edge, mid - half), Math.max(right + GRAVITY.edge, mid + half)];
      const a = roundUp(r - l, 10);
      let b = Math.max(200, roundUp(ytop - y0 + Math.max(wall, 45), 10));
      if (core) b = Math.max(b, roundUp(ytop - core.y + core.clear, 10));
      const shift = [neat((l + r) / 2), neat(ytop - b / 2)];
      const hu = roundUp(Math.max(z1 + wall, F0.T / 2 + Math.max(wall, 35), core?.need || 0), 5);
      const hl = Math.max(45, roundUp(Math.max(-z0, F0.T / 2) + wall, 5));
      need(a <= 900 && b <= 900 && hu <= 300, "Kalıp 900 mm'yi aşıyor; bu tip için parça çok büyük");
      const frame = frameOf(a, b, core?.into);
      // ---------- ejection ----------
      const { pins, height, Fe, press } = castPins({ p, k, to, s, lines, rim, span: Math.min(x1 - x0, h) });
      const sigma = press(pins);
      if (sigma > PUSH) warn.push("İtici pimler sıcak parçaya fazla basıyor; eğimi artırın ya da düz yerleri büyütün");
      const out = F0.W > 80 ? [-0.3, 0.3] : [0];
      const must = out.map((i) => [mid + i * F0.W, seat + 0.5 * Math.min(F0.H, 40), lip]);
      const local = ([x, y, z]) => [neat(x - shift[0]), neat(y - shift[1]), neat(z)];
      const every = [...pins.C, ...must].map(local);
      const pinD = every.map((_, i) => (i < pins.C.length ? pins.d : 8));
      const travel = roundUp(Math.max(height, F0.T / 2, 5) + 10, 1);
      const [e1p, e2p, rest] = [16, 20, 3];
      const Hr = RISERS.find((x) => x >= e1p + e2p + travel + rest);
      need(Hr, "İtme yolu bu kalıp için çok uzun");
      // ---------- time, heat and force ----------
      const tf = solidTime(q, F0.M, v.Td, v.w, Math.min(q.Ts, 540));
      const mass = (poured * q.rho) / 1e6;
      const heat = mass * (q.L + q.c * (q.Tp - q.Te)); // kJ
      const skin = (2 * (a * b + (a + b) * (hu + hl))) / 1e6; // m²
      const loses = (AIR * skin * (v.Td - 30)) / 1000; // kW
      const back = Math.max(4, t / 2); // the empty die is laid down again
      const work = t + tf + v.idle + back;
      const cycle = Math.max(work, heat / loses);
      if (heat / loses > 1.3 * work)
        warn.push(
          `Kalıp ısısını ${say(heat / loses, 3)} s'de havaya verebilir, iş ise ${say(work, 3)} s sürüyor; arkadan hava üflenirse çevrim kısalır`,
        );
      if (t > 0.6 * tw)
        warn.push(
          `Devirme ${say(t, 3)} s, ince duvar ${say(tw, 3)} s'de donuyor; metal yarı yolda donabilir. Kalıbı ısıtın, kaplamayı kalınlaştırın ya da daha hızlı devirin`,
        );
      const flat = p.proj * k * k + F0.W * F0.H;
      const F = ((q.rho / 1e6) * 9.81 * (ytop - y0) * flat * 1.5 * 2) / 3; // N
      const Tb = 30;
      const dead = ((a * b * (hu + hl) + 2 * (a + 50) * b * Tb + 2 * GRAVITY.leg * b * Hr) * 7.85) / 1e6; // kg
      const pot = (BASIN.wall * (Wb * Lb * 1.42 + 2 * Lb * (rimZ - lip + Lb / 2) + Wb * Lb) * 7.85) / 1e6;
      const arm = b / 2 + 0.6 * Lb;
      const torque = (1.5 * 9.81 * (mass + pot) * arm) / 1000; // N·m about the middle of the die, in which the machine turns it
      // ---------- the metal round the casting ----------
      const ring = (y) => {
        const [w, n, g] = [F0.W / 2, F0.W / 2 - F0.d, F0.T / 2];
        return [
          [mid - w, y, 0],
          [mid - n, y, g],
          [mid + n, y, g],
          [mid + w, y, 0],
          [mid + n, y, -g],
          [mid - n, y, -g],
        ].map((c) => c.map(neat));
      };
      const metal = [
        { t: "loft", A: ring(seat), B: ring(ytop) },
        {
          t: "prism",
          P: [
            [mid - neckW / 2, seat + 8],
            ...Array.from({ length: 13 }, (_, i) => mid + ((i - 6) * neckW) / 12).map((c) => [
              c,
              (topAt(c) ?? y1) - 0.3,
            ]),
            [mid + neckW / 2, seat + 8],
          ].map((c) => c.map(neat)),
          z: neat(face > 0 ? 0 : -neckT),
          h: neat(neckT),
          taper: 0,
        },
      ];
      const shown = (P) => P.map((c) => [c[0] - shift[0], c[1] - shift[1]]);
      const dot = ([x, y], e) =>
        Array.from({ length: 24 }, (_, i) => [x + e * Math.cos((i * PI) / 12), y + e * Math.sin((i * PI) / 12)]);
      return {
        warn,
        figure: {
          title: "Hareketli yarım, ayırma yüzeyinden; kalıp dikildiğinde böyle durur, dökümün başında yatıktır",
          label: "Devirmeli kalıbın yerleşimi",
          polys: [
            [bar(-a / 2, -b / 2, a / 2, b / 2), "a"],
            [bar(mid - shift[0] - Wb / 2, b / 2, mid - shift[0] + Wb / 2, b / 2 + Lb), "p"],
            [shown(bar(mid - F0.W / 2, seat, mid + F0.W / 2, ytop)), "w"],
            [shown(metal[1].P), "w"],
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
            ["p", "Döküm potası"],
            ["w", "Ağız (besleyici)"],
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
          Tb,
          Tf: 30,
          over: 25,
          coat: v.w,
          Td: v.Td,
          q,
          F,
          mass,
          cycle,
          steel: { 2344: "1.2344, 44 HRC", 2343: "1.2343, 44 HRC", GJL: "EN-GJL-250" }[v.steel],
          tilt: {
            x: neat(mid - shift[0]),
            W: Wb,
            L: Lb,
            lip,
            top: rimZ,
            ear,
            stop,
            barH,
            S,
            t,
            raise: v.raise,
            torque,
            path,
          },
        },
        rows: [
          ["Kalıp yarımları", `${f2(a)}×${f2(b)}`, `mm, kalınlık ${f2(hu)} ve ${f2(hl)}`],
          ["Kalıp duvarı", wall, "mm"],
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          ["Bir parça", (V * q.rho) / 1e6, "kg"],
          ["Potaya dökülecek metal", mass, `kg (parça % ${say((V / poured) * 100, 2)})`],
          ["Pota", `${f2(Wb)}×${f2(Lb)}`, `mm içten, tabanı ${BASIN.fall}° eğimli`],
          ["Ağız (besleyici)", `${f2(F0.W)}×${f2(F0.T)}×${f2(F0.H)}`, "mm"],
          ["Ağzın modülü", F0.M, `mm (en az ${f2(1.2 * Mc)})`, pass(F0.M >= 1.2 * Mc)],
          ["Devirme", `−${f2(v.raise)}° → 90°`, `${say(t, 3)} s`],
          ...S.map((c, i) => [`${i + 1}. adım`, turnOf(c), `${say(c.t, 2)} s, ${say((c.to - c.from) / c.t, 2)} °/s`]),
          ["Ağızda hız", speed / 1000, "m/s (en çok 0,5)", pass(speed <= 1.02 * GATESPEED)],
          [
            "Kalıpta en büyük düşüş",
            fall,
            `mm, ${say(drop / 1000, 2)} m/s (dik kokilde yolluk dibinde ${say(plain / 1000, 2)} m/s)`,
          ],
          ["Duvarın katılaşması", tw, "s"],
          ["Ağzın katılaşması", tf, "s", pass(tf > tw)],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor(3600 / cycle), "parça"],
          ["Kalıba geçen ısı", heat, `kJ her dökümde, havaya ${say(loses, 3)} kW`],
          ["Metalin kalıbı açma kuvveti", F / 1000, "kN (1,5 emniyetle)"],
          ["Devrilen kütle", dead + pot + mass, "kg"],
          ["Devirme momenti", torque, "N·m, kalıbın ortasından geçen eksende (1,5 emniyetle)"],
          ["Parçayı itme kuvveti", Fe / 1000, "kN"],
          ["İtici pimler", `${pins.C.length}×Ø${pins.d}`, `ağızda ${must.length}×Ø8`],
          ["Pimin sıcak parçaya basıncı", sigma, `MPa (en çok ${PUSH})`, pass(sigma <= PUSH)],
          ["İtme yolu", travel, "mm"],
          ...(core ? sideRows(core) : []),
        ],
        steps: [
          ["Ağız, ısı", "Mb ≥ 1,2·s/2", `A·H/(U·H + A) = ${f2(F0.M)} mm`],
          [
            "Ağız, hacim",
            "Vb ≥ β·V/(0,14 − β)",
            `β = % ${f2(q.beta * 100)} ; ${say(want / 1000)} cm³ gerek, ${say(Vf / 1000)} cm³ var`,
          ],
          [
            "Potanın boyu",
            "L = √(2·1,1·V/(b·(tan β + tan α)))",
            `${say(poured / 1000)} cm³, b = ${f2(Wb)} mm, ${BASIN.fall}° ve ${f2(v.raise)}° ; ${f2(Lb)} mm`,
          ],
          [
            "Devirme süresi",
            "v = Q/(A/2) ≤ 0,5 m/s",
            `boğaz ${f2(neckW)}×${f2(neckT)} mm, yarısı havaya kalır ; ${say(t, 3)} s'de en çok ${say(speed / 1000, 2)} m/s`,
          ],
          ["Düşüş hızı", "v = √(2·g·h)", `h = ${f2(fall)} mm ; ${say(drop / 1000, 2)} m/s`],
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
          [
            "Devirme momenti",
            "M = 1,5·g·(mm + mp)·r",
            `metal ${say(mass, 3)} kg, pota ${say(pot, 3)} kg, r = ${f2(arm)} mm ; ${say(torque, 3)} N·m`,
          ],
          ...(core ? [sideStep(core)] : []),
        ],
      };
    },
  },
};
