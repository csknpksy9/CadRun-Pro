// Vacuum forming tools ("Kalıp Araçları > Plastik"): the calculation; thermoformmodel.js builds the tool from `out`. The part is read by
// backend/thermoforms.py for both kinds of tool: the sheet lies flat at z = 0, a female tool takes the part in, a male one stands inside it.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { points } from "./dieshape";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(3);
const pass = (x) => !!x;
// rho g/cm³, sh: shrinkage %, T: forming °C, Tw: tool °C, Te: °C when the part is taken out, al: thermal diffusivity mm²/s, cp kJ/kgK,
// v: largest vent hole mm, heat: seconds per mm of sheet with heaters on one side
export const SHEETS = {
  PS: { n: "PS (HIPS)", rho: 1.05, sh: 0.5, T: [150, 175], Tw: 70, Te: 85, al: 0.09, cp: 2.1, v: 0.8, heat: 30 },
  ABS: { n: "ABS", rho: 1.05, sh: 0.6, T: [150, 180], Tw: 75, Te: 90, al: 0.09, cp: 2.1, v: 0.8, heat: 40 },
  PETG: { n: "PET-G", rho: 1.27, sh: 0.5, T: [100, 120], Tw: 40, Te: 65, al: 0.1, cp: 1.6, v: 0.8, heat: 30 },
  APET: { n: "A-PET", rho: 1.34, sh: 0.5, T: [100, 120], Tw: 30, Te: 65, al: 0.1, cp: 1.6, v: 0.8, heat: 30 },
  PVC: { n: "PVC-U", rho: 1.38, sh: 0.5, T: [140, 190], Tw: 40, Te: 65, al: 0.1, cp: 1.5, v: 0.8, heat: 30 },
  PP: { n: "PP", rho: 0.905, sh: 1.8, T: [150, 165], Tw: 80, Te: 100, al: 0.08, cp: 2.6, v: 0.6, heat: 50 },
  HDPE: { n: "PE-HD", rho: 0.955, sh: 3, T: [150, 180], Tw: 80, Te: 100, al: 0.09, cp: 2.9, v: 0.6, heat: 50 },
  PC: { n: "PC", rho: 1.2, sh: 0.7, T: [170, 205], Tw: 120, Te: 135, al: 0.12, cp: 1.7, v: 0.6, heat: 60 },
  PMMA: { n: "PMMA", rho: 1.18, sh: 0.6, T: [140, 170], Tw: 70, Te: 85, al: 0.1, cp: 2.0, v: 0.8, heat: 40 },
};
export const MATS = { PS: "PS", ABS: "ABS", PP: "PP", HDPE: "PE-HD", PC: "PC", PMMA: "PMMA" };
export const GAUGES = [0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
// What stands still in every tool, mm
export const FORM = {
  edge: 40, // tool beside the parts, along X and at both ends
  bore: 6, // of the vents behind their fine end
  fine: 5, // length of the fine end
  room: 34, // height of the vacuum chamber
  box: 50, // thickness of the plate that holds it
  seal: 5, // cord
  inS: 17, // from the edge of the tool to the middle of the cord
  inB: 8, // to the screws
  gap: 10, // from the tool to the clamping frame
  frame: 40, // its width
  thick: 12, // and thickness
  island: 25, // columns under the tool
  M: 8,
};
// Time in which air leaves a space through sharp holes into a vacuum, until a fifth of the pressure is left; choked flow, 20 °C. V mm³, A mm²
export const ventTime = (V, A) => (1.609 * V * 1e-9) / (0.6 * 198.5 * A * 1e-6);
// Places one after the other, each as far as possible from those before it, until none is `apart` from them
export function scattered(L, apart, have = []) {
  const near = L.map((p) => have.reduce((m, q) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])), Infinity));
  const out = [];
  let i = L.reduce(
    (b, p, j) => (Math.abs(p[0]) + Math.abs(p[1]) > Math.abs(L[b]?.[0] ?? 0) + Math.abs(L[b]?.[1] ?? 0) ? j : b),
    0,
  );
  if (have.length) i = near.indexOf(Math.max(...near));
  while (L.length && near[i] >= apart && out.length < 600) {
    const c = L[i];
    out.push(c);
    let far = 0;
    let next = i;
    L.forEach((p, j) => {
      near[j] = Math.min(near[j], Math.hypot(p[0] - c[0], p[1] - c[1]));
      if (near[j] > far) [far, next] = [near[j], j];
    });
    i = next;
  }
  return out;
}

// A round cup with a rim, for a dialog that is opened without a part: outer and inner corners of its half section, as it lies in a female tool
const CUP = [
  [0, -40],
  [42, -40],
  [48, 0],
  [60, 0],
  [60, 2],
  [46.1, 2],
  [40.2, -38],
  [0, -38],
];
const ring = (r, n = 72) =>
  Array.from({ length: n }, (_, i) => [r * Math.cos((2 * i * PI) / n), r * Math.sin((2 * i * PI) / n)]);
const discOf = (z, rs) => rs.flatMap((r) => ring(r, Math.max(1, Math.round((2 * PI * r) / 7))).map((c) => [...c, z]));
export const CUPSAMPLE = {
  name: "Örnek kap",
  mould: true,
  s: 2,
  V: CUP.reduce((V, [r, z], i) => {
    const [R, Z] = CUP[(i + 1) % CUP.length];
    return V + (PI / 3) * (r * Z - R * z) * (r + R);
  }, 0),
  proj: PI * 3600,
  side: 0,
  slides: [],
  way: "z",
  box: [-60, -60, -40, 60, 60, 2],
  prof: CUP,
  female: {
    box: [-60, -60, -40, 60, 60, 2],
    feet: discOf(-40, [41.3]),
    flats: discOf(-40, [0, 8, 16, 24, 32]),
    pockets: [
      {
        P: ring(46.4),
        depth: 40,
        wide: 92.8,
        foot: { loop: [{ t: "circle", c: [0, 0], r: 41.1 }], mid: [0, 0], size: [82.2, 82.2] },
      },
    ],
    air: 255000,
    steep: 0,
  },
  male: {
    box: [-60, -60, 0, 60, 60, 42],
    pose: { flip: 1, z: 2 },
    feet: discOf(0, [46.7]),
    flats: discOf(40, [0, 8, 16, 24, 32, 39]),
    pockets: [{ P: ring(46.1), depth: 40, wide: 92 }],
    air: 234000,
    steep: 0,
  },
};

export const FORMERS = {
  thermoform: {
    label: "Vakumla Şekillendirme Kalıbı",
    group: "kalip",
    title: "Plastik Kalıpları",
    icon: "Boxes",
    // Source: Sıcaklık, çekme, eğim ve ısıtma süresi: Formech vakum kılavuzu; vakum deliği, soğutma suyu ve ısı geçişi: Hanser, Thermoforming bölüm 3 ve 22; kanal ve toplayıcı ölçüleri: Ditaiplastic kılavuzu; derinlik oranı, itici takoz ve kalıp aralığı: plasticsmfg.net kılavuzu; boşalma süresi: boğulmuş akış denklemi; kalıptan çıkma sıcaklığı ve ısıl yayılım yaygın değerler
    note: "Isıtılan plastik levha çerçeveyle tutulur, kalıbın üstüne gelir; altındaki hava ince deliklerden emilince levha kalıbın biçimini alır. Dişi kalıpta parçanın dışı, erkek kalıpta içi kalıba değer; ölçüsü önemli olan yüzeyi kalıba verin.",
    inputs: [
      { k: "part", l: "Şekillendirilecek parça", t: "part", d: CUPSAMPLE },
      sel("tool", "Kalıp", "female", [
        ["female", "Dişi (parça kalıbın içinde)"],
        ["male", "Erkek (parça kalıbın üstünde)"],
      ]),
      sel(
        "plastic",
        "Levha malzemesi",
        "ABS",
        Object.entries(SHEETS).map(([k, q]) => [k, q.n]),
      ),
      sel("n", "Göz sayısı", "1", [
        ["1", "1"],
        ["2", "2"],
        ["3", "3"],
        ["4", "4"],
      ]),
      num("t0", "Levha kalınlığı (0: parçaya göre)", "mm", 0),
      num("sh", "Çekme payı (0: malzemeye göre)", "%", 0),
      sel(
        "plug",
        "İtici takoz",
        "auto",
        [
          ["auto", "Derinliğe göre"],
          ["yes", "Var"],
          ["no", "Yok"],
        ],
        { when: (v) => v.tool !== "male" },
      ),
      sel("heat", "Isıtma", "two", [
        ["two", "İki yüzden"],
        ["one", "Üstten"],
      ]),
      num("dt", "Soğutma suyunun ısınması", "°C", 4),
      sel("metal", "Kalıp malzemesi", "5083", [
        ["5083", "EN AW-5083"],
        ["6082", "EN AW-6082 T6"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const q = SHEETS[v.plastic];
      const male = v.tool === "male";
      const t = p?.[male ? "male" : "female"];
      const warn = [];
      const F = FORM;
      need(t?.feet, "Önce parçayı modelden okuyun");
      need(
        !p.side && !p.slides?.length,
        "Yan delik ya da girinti kalıptan çıkmaz; bunları modelden kaldırın, şekillendirmeden sonra açılır",
      );
      need(
        t.pockets.length,
        "Parçada kap gibi bir boşluk bulunamadı; vakum kalıbı ince duvarlı, bir yanı açık parçalar içindir. Açılma yönünü denetleyin",
      );
      need(v.sh >= 0 && v.sh <= 6, "Çekme payı % 0 ile 6 arasında olmalı");
      need(v.t0 === 0 || (v.t0 >= 0.2 && v.t0 <= 12), "Levha kalınlığı 0,2 ile 12 mm arasında olmalı");
      need(v.dt >= 1 && v.dt <= 10, "Suyun ısınması 1 ile 10 °C arasında olmalı");
      const sh = v.sh || q.sh;
      const k = 1 + sh / 100;
      const [x0, y0, z0, x1, y1, z1] = t.box.map((c) => c * k);
      const [lx, ly] = [x1 - x0, y1 - y0];
      const s = p.s;
      need(s <= 10, "Parçanın duvarı 10 mm'den kalın; vakumla şekillendirme ince levha içindir");
      const deep = Math.max(...t.pockets.map((c) => c.depth)) * k;
      const n = Number(v.n);
      const gap = male ? Math.max(20, roundUp(1.75 * deep, 5)) : 20;
      const pitch = neat(ly + gap);
      const a = roundUp(lx + 2 * F.edge, 10);
      const b = roundUp(n * pitch + 2 * Math.max(0, F.edge - gap / 2), 10);
      const wing = neat((b - n * pitch) / 2); // what the tool has at both ends besides the slabs of its parts
      need(Math.max(a, b) <= 1500, "Kalıp 1500 mm'yi aşıyor; göz sayısını azaltın");
      // ---------- sheet ----------
      const skin = p.V / s; // the middle surface of the part
      const open = (a + 2 * F.gap) * (b + 2 * F.gap);
      const R = male ? (open + n * (skin - p.proj)) / open : skin / p.proj;
      const want = s * R;
      const t0 = v.t0 || upTo(want - 0.03, GAUGES);
      const mean = t0 / R;
      const [Sx, Sy] = [a + 2 * F.gap + 2 * F.frame - 20, b + 2 * F.gap + 2 * F.frame - 20];
      const kg = (Sx * Sy * t0 * q.rho) / 1e6;
      if (want > 10.03) warn.push("Gereken levha 10 mm'yi aşıyor");
      // ---------- depth ----------
      const ratio = male ? deep / Math.min(lx, ly) : Math.max(...t.pockets.map((c) => c.depth / c.wide));
      const most = 0.7;
      const plugs = !male && (v.plug === "yes" || (v.plug !== "no" && ratio > most));
      const limit = male ? 2 : plugs ? 2 : most;
      if (ratio > limit)
        warn.push(
          !male && !plugs
            ? `Derinlik açıklığın ${f2(ratio)} katı; levhayı önce bir itici takozla gerin, yoksa dip köşeler çok incelir`
            : `Derinlik genişliğin ${f2(ratio)} katı; tek işlemde bu kadar derin çekilemez`,
        );
      const least = male ? 5 : 3;
      if (t.steep > 0.03)
        warn.push(
          `Yüzeyin % ${say(t.steep * 100, 2)} kadarının eğimi ${least}°'den az. ${male ? "Erkek kalıpta parça çekerken kalıbı sıkar" : "Parça kalıptan zor çıkar"}; duvarlara en az ${least}° eğim verin`,
        );
      // ---------- time ----------
      const Tf = (q.T[0] + q.T[1]) / 2;
      const heat = q.heat * t0 * (v.heat === "two" ? 0.7 : 1);
      const cool = ((4 * mean * mean) / (PI * PI * q.al)) * Math.log(((4 / PI) * (Tf - q.Tw)) / (q.Te - q.Tw)); // one side on the tool
      const cycle = Math.max(heat, cool) + 10;
      // ---------- cooling ----------
      const d = Math.max(a, b) <= 350 ? 8 : Math.max(a, b) <= 700 ? 10 : 12;
      const Q = (((a * b * t0 * q.rho) / 1e6) * q.cp * (Tf - q.Te)) / cycle; // kW, of the sheet over the tool
      const flow = (Q * 60) / (4.19 * v.dt); // l/min
      const Aw = (Q / (2.3 * 10)) * 1e6; // wetted wall, 10 K between tool and water
      const clear = d / 2 + F.bore / 2 + 1.5;
      const fits = Math.max(1, Math.floor((0.45 * ly) / (2 * clear))); // room for the vents must stay between them
      const lines = Math.min(fits, Math.max(1, Math.ceil(ly / (6 * d)), Math.ceil(Aw / (PI * d * a) / n)));
      const wet = (PI * d * a * lines * n) / Aw;
      // the lines keep away from the places where vents are needed most
      const feet = t.feet.map((c) => c.map((w) => w * k));
      const flats = t.flats.map((c) => c.map((w) => w * k));
      const ways = Array.from({ length: lines }, (_, i) => {
        const y = -ly / 2 + (ly * (i + 0.5)) / lines;
        const free = Math.max(0, Math.min(0.3 * (ly / lines), (ly / lines - 2.5 * d) / 2));
        const at = (w) => feet.filter((c) => Math.abs(c[1] - w) < clear).length;
        return neat(
          [0, 1, -1, 2, -2, 3, -3, 4, -4].map((j) => y + (j * free) / 4).reduce((m, w) => (at(w) < at(m) ? w : m), y),
        );
      });
      const dry = (L) => L.filter((c) => ways.every((y) => Math.abs(c[1] - y) >= clear));
      // ---------- vents ----------
      const dv = Math.floor(10 * Math.min(q.v, Math.max(0.5, 0.5 * mean)) + 1e-9) / 10;
      const Vair = male ? 0.5 * (a * b * deep - n * t.air * k ** 3) : n * t.air * k ** 3;
      let [vents, apart, time] = [[], 0, 0];
      for (const w of [20, 16, 13, 10, 8]) {
        const one = scattered(dry(feet), w);
        vents = [...one, ...scattered(dry(flats), 1.6 * w, one)];
        apart = w;
        time = ventTime(Vair, (n * vents.length * PI * dv * dv) / 4);
        if (time <= 1 || n * vents.length > 300) break;
      }
      need(vents.length > 3, "Vakum delikleri yerleştirilemedi; parça çok küçük");
      if (time > 2)
        warn.push(
          `Hava ${f2(time)} saniyede boşalıyor; levha soğumadan kalıba yapışmayabilir. Delik yerine 0,3-0,5 mm yarık kullanın`,
        );
      // ---------- tool ----------
      const zc = -neat(Math.max(male ? 0 : deep, 0) + 2 * d < 30 ? 30 : deep * (male ? 0 : 1) + 2 * d);
      const H = roundUp(-zc + d / 2 + 18, 5);
      const flux = (Q * 1e3) / ((a * b) / 1e6); // W/m²
      const lag = (flux * ((male ? deep : 0) - zc) * 1e-3) / 120; // K through the aluminium
      if (lag > 10)
        warn.push(
          `Kalıbın üstü sudan ${say(lag, 2)} °C daha sıcak kalır; yüksek erkek kalıbın içine ayrıca su kanalı açın`,
        );
      const middle = ((n - 1) * pitch) / 2;
      const [cx, cy] = [a / 2 - F.edge + 10, b / 2 - F.edge + 10]; // half the chamber
      const all = Array.from({ length: n }, (_, i) => vents.map((c) => [c[0], c[1] + i * pitch - middle])).flat();
      const islands = [];
      const [nx, ny] = [cx, cy].map((h) => Math.max(1, Math.round((2 * h) / 110) - 1));
      if (Math.min(cx, cy) > 45)
        for (let i = 1; i <= nx; i++)
          for (let j = 1; j <= ny; j++) {
            const c = [-cx + (2 * cx * i) / (nx + 1), -cy + (2 * cy * j) / (ny + 1)];
            const spot = [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, -20]
              .flatMap((x) => [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, -20].map((y) => [c[0] + x, c[1] + y]))
              .sort((e, f) => Math.hypot(e[0] - c[0], e[1] - c[1]) - Math.hypot(f[0] - c[0], f[1] - c[1]))
              .find(
                (e) =>
                  Math.abs(e[0]) < cx - 20 &&
                  Math.abs(e[1]) < cy - 20 &&
                  all.every((w) => Math.hypot(w[0] - e[0], w[1] - e[1]) > F.island / 2 + F.bore / 2 + 1),
              );
            if (spot) islands.push(spot.map(neat));
          }
      const span = islands.length ? Math.max((2 * cx) / (nx + 1), (2 * cy) / (ny + 1)) : 2 * Math.min(cx, cy);
      const under = H - (male ? 0 : deep);
      const sag = (0.00581 * 0.1 * span ** 4) / ((70000 * under ** 3) / 10.7);
      const force = 0.09 * 4 * cx * cy;
      const row = (h, m) => Array.from({ length: m + 1 }, (_, i) => -h + (2 * h * i) / m);
      const [hx, hy] = [a / 2 - F.inB, b / 2 - F.inB];
      const X = row(hx, Math.max(1, Math.round((2 * hx) / 130)));
      const Y = row(hy, Math.max(1, Math.round((2 * hy) / 130)));
      const hold = [
        ...X.flatMap((x) => [-hy, hy].map((y) => [x, y])),
        ...Y.slice(1, -1).flatMap((y) => [-hx, hx].map((x) => [x, y])),
      ].map((c) => c.map(neat));
      // ---------- plugs ----------
      const pushers = plugs
        ? t.pockets
            .filter((c) => c.foot && Math.min(...c.foot.size) * k >= 45)
            .map((c) => {
              const w = Math.min(...c.foot.size) * k;
              return {
                ...c.foot,
                k: neat(k * Math.min(0.85, (w - 12) / w)),
                scale: k,
                down: neat(0.85 * c.depth * k),
                size: c.foot.size,
              };
            })
        : [];
      if (plugs && !pushers.length) warn.push("Kabın dibi itici takoz için çok dar");
      const shut = F.box + H + (pushers.length ? t0 + F.thick + 20 + 20 : Math.max(0, male ? z1 : 0) + t0 + F.thick);
      // ---------- picture ----------
      const rect = (hw, hh) => [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      const each = Array.from({ length: n }, (_, i) => i * pitch - middle);
      const dot = (c, r) => points([{ t: "circle", c, r }], 45);
      return {
        warn,
        figure: {
          title: "Kalıp, üstten",
          label: "Vakum kalıbının yerleşimi",
          polys: [
            [rect(a / 2 + F.gap + F.frame, b / 2 + F.gap + F.frame), "g"],
            [rect(a / 2, b / 2), "a"],
            ...each.flatMap((m) => t.pockets.map((c) => [c.P.map((w) => [w[0] * k, w[1] * k + m]), "s"])),
            ...each.flatMap((m) => ways.map((y) => [rect(a / 2, d / 2).map((c) => [c[0], c[1] + y + m]), "p"])),
            ...all.map((c) => [dot(c, Math.max(1.2, a / 200)), "e"]),
          ],
          key: [
            ["s", "Parçanın kabı"],
            ["e", "Vakum deliği"],
            ["p", "Su kanalı"],
            ["a", "Kalıp"],
            ["g", "Levha çerçevesi"],
          ],
        },
        out: {
          part: p,
          name: p.name,
          male,
          pose: t.pose,
          plastic: q.n,
          mat: MATS[v.plastic] || "ABS",
          sh,
          s,
          t0,
          mean,
          n,
          pitch,
          wing,
          middle,
          a,
          b,
          size: [-a / 2, a / 2, -ly / 2 - gap / 2, ly / 2 + gap / 2, -H, Math.max(z1, 0) + 20].map(neat),
          top: neat(Math.max(z1, 0)),
          H,
          d,
          zc: neat(zc),
          ways,
          vents,
          dv,
          cx,
          cy,
          islands,
          hold,
          Sx,
          Sy,
          rims: t.pockets.map((c) => c.P.map((w) => w.map((e) => neat(e * k)))),
          pushers,
          text: { 5083: "EN AW-5083", 6082: "EN AW-6082 T6" }[v.metal],
          Tf: q.T,
          Tw: q.Tw,
          flow,
          cycle,
          low: neat(z0),
          deep: neat(deep),
          shut,
        },
        rows: [
          ["Kalıp", `${a}×${f2(b)}×${H}`, `mm${male ? `, çekirdek ${f2(deep)} mm yüksek` : ""}`],
          ["Göz", n, n > 1 ? `aralarında ${gap} mm` : ""],
          ["Levha", `${Sx}×${f2(Sy)}×${f2(t0)}`, `mm, ${say(kg, 3)} kg`],
          ["Çekme payı", sh, "%"],
          ["Yüzey büyümesi", R, "kat"],
          ["Ortalama duvar", mean, `mm (modelde ${f2(s)})`, pass(mean >= s - 0.05)],
          ["Derinlik oranı", ratio, `(en çok ${f2(limit)}${plugs ? ", itici takozla" : ""})`, pass(ratio <= limit)],
          ...(pushers.length ? [["İtici takoz", pushers.length * n, `adet, derinliğin % 85'ine iner`]] : []),
          ["Vakum deliği", `${n * vents.length}×Ø${f2(dv)}`, `mm, köşelerde ${apart} mm arayla`],
          ["Boşalan hava", Vair / 1e6, "litre"],
          ["Boşalma süresi", time, "s (en çok 2)", pass(time <= 2)],
          ["Şekillendirme sıcaklığı", `${q.T[0]}-${q.T[1]}`, `°C, kalıp ${q.Tw} °C`],
          ["Isıtma süresi", heat, `s, ${v.heat === "two" ? "iki yüzden" : "üstten"}`],
          ["Soğuma süresi", cool, "s"],
          ["Çevrim", cycle, "s (yaklaşık)"],
          ["Soğutma gücü", Q, "kW"],
          ["Su", flow, `l/dak, ${f2(v.dt)} °C ısınarak`],
          ["Su kanalı", `${n * lines}×Ø${d}`, "mm"],
          ["Kanal yüzeyi", wet * 100, "% (gerekenin)", pass(wet >= 1)],
          ["Kalıpta sıcaklık farkı", lag, "°C (en çok 10)", pass(lag <= 10)],
          ["Kalıba binen vakum kuvveti", force / 1000, "kN"],
          ["Kalıbın çökmesi", sag, "mm (en çok 0,05)", pass(sag <= 0.05)],
        ],
        steps: [
          [
            "Yüzey büyümesi",
            male ? "R = (Açerçeve + Aparça − Aizdüşüm)/Açerçeve" : "R = Aparça/Aizdüşüm",
            `${say(skin / 100)} cm² / ${say(p.proj / 100)} cm² ; R = ${f2(R)}`,
          ],
          ["Levha kalınlığı", "t = s·R", `${f2(s)}·${f2(R)} = ${f2(want)} mm ; seçilen ${f2(t0)} mm`],
          [
            "Boşalma süresi",
            "t = V·ln(p0/p1)/(0,6·198,5·A)",
            `${say(Vair / 1e6, 3)} l, ${n * vents.length} delik, p1 = 0,2·p0 ; ${f2(time)} s`,
          ],
          [
            "Soğuma süresi",
            "t = (2s)²/(π²·α)·ln(4/π·(Tf−Tk)/(Tç−Tk))",
            `Tf ${Tf} °C, Tk ${q.Tw} °C, Tç ${q.Te} °C ; ${say(cool, 3)} s`,
          ],
          ["Isıtma süresi", v.heat === "two" ? "t = 0,7·c·t0" : "t = c·t0", `c = ${q.heat} s/mm ; ${say(heat, 3)} s`],
          [
            "Soğutma gücü",
            "Q = m·cp·(Tf−Tç)/çevrim",
            `${say((a * b * t0 * q.rho) / 1e6, 3)} kg·${f2(q.cp)}·${Tf - q.Te} / ${say(cycle, 3)} s = ${say(Q, 3)} kW`,
          ],
          [
            "Kanal yüzeyi",
            "A = Q/(2,3·10)",
            `${say(Aw / 100, 3)} cm² gerekir ; ${n * lines} kanalda ${say((wet * Aw) / 100, 3)} cm²`,
          ],
        ],
      };
    },
  },
};
