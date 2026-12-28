// The hot runner of an injection mould: a heated manifold in its own plate over the cavity plate and one heated nozzle for each part, so that no
// runner is left over. mould.js calculates the rest of the mould, mouldhotmodel.js builds the parts.
// Shot weights of the nozzle sizes: guide values of a maker of mould components (Meusburger). Heat: mass · heat capacity · rise / time, with 20 %.
import { need, roundUp } from "./machfields";
import { pointGate } from "./mould3";

const PI = Math.PI;
// Bore, body, head and front seal of a nozzle in mm; most: greatest shot in g for plastics that flow easily, fairly and with difficulty
const NOZZLES = [
  { bore: 5, body: 19, head: 32, seal: 12, most: [30, 15, 8] },
  { bore: 7, body: 27, head: 40, seal: 16, most: [70, 35, 20] },
  { bore: 10, body: 37, head: 52, seal: 24, most: [500, 300, 150] },
  { bore: 14, body: 47, head: 64, seal: 30, most: [2000, 1200, 750] },
];
// gap: air under and over the manifold, side: beside it, sunk: how far the head of a nozzle sits in the cavity plate, air: round the body of a
// nozzle, land: length of the gate, seal: height of the front seal, coil and rim: width of the heating element and its place from the edge,
// minutes: time to heat up, press: how far the discs are squeezed in the hot state
export const HOT = {
  gap: 8,
  side: 10,
  sunk: 7,
  air: 3,
  land: 0.5,
  seal: 6,
  coil: 8,
  rim: 4,
  minutes: 20,
  press: 0.03,
  alpha: 12e-6,
};

export const nozzleFor = (grams, K) => {
  const i = K <= 1.3 ? 0 : K <= 1.5 ? 1 : 2;
  const size = NOZZLES.find((x) => grams <= x.most[i]);
  need(size, `Bir gözün ${Math.round(grams)} g'lık ağırlığı en büyük sıcak yolluk memesini aşıyor`);
  return { ...size, limit: size.most[i], wide: size.body + 2 * HOT.air };
};
export const heating = (kg, rise, minutes) => (1.2 * kg * 0.5 * rise) / (minutes * 60); // kW

// Outline of a manifold: a bar for one row of cavities, an H for two; x: half length, y: place of the rows, h: half height of a bar, w: half
// width of the web, e: how far outside it the wanted line lies
export function manifoldLine({ x, y, h, w }, e = 0) {
  const [X, H, B] = [x + e, h + e, w + e];
  if (!y)
    return [
      [-X, -H],
      [X, -H],
      [X, H],
      [-X, H],
    ];
  return [
    [-X, -y - H],
    [X, -y - H],
    [X, -y + H],
    [B, -y + H],
    [B, y - H],
    [X, y - H],
    [X, y + H],
    [-X, y + H],
    [-X, y - H],
    [-B, y - H],
    [-B, -y + H],
    [-X, -y + H],
  ];
}
// The size of the manifold, needed before the plates are chosen
export const manifoldOf = (nz, spot, cav) => {
  const half = nz.head / 2 + 1 + HOT.coil + HOT.rim;
  const x = Math.abs(cav[0][0] + cav[0][2] * spot[0]);
  return {
    x: roundUp(x + half + 4, 1),
    y: Math.abs(cav[0][1]),
    h: roundUp(half + Math.abs(spot[1]), 1),
    w: roundUp(half, 1),
  };
};

export function hotRunner({ q, factor, s, A, spot, cav, cool, d, hold, inM, capD, T1, hu, nz, form, V }) {
  const [gx, gy, gz] = spot;
  const gate = pointGate(factor, s, A);
  const other = "; yandan yolluğu seçin";
  need(
    cool.every((x) => Math.abs(gx - x) >= d / 2 + nz.wide / 2 + 2),
    `Sıcak yolluk memesi bir soğutma kanalına denk geliyor${other}`,
  );
  need(
    hold.every((h) => Math.hypot(gx - h[0], gy - h[1]) >= Math.max(inM / 2 + nz.wide / 2, capD / 2 + nz.head / 2) + 2),
    `Sıcak yolluk memesi bir lokma cıvatasına denk geliyor${other}`,
  );
  need(
    form.y === 0 || form.y - form.h > HOT.side + 5,
    `Gözler sıcak yolluk dağıtıcısı için birbirine çok yakın${other}`,
  );
  const r = gate / 2;
  const z0 = gz + HOT.land;
  const z1 = z0 + nz.seal / 2 - r; // the cone of the gate reaches the width of the seal
  const z2 = z1 + HOT.seal;
  need(z2 + 5 <= Math.min(hu, T1 - HOT.sunk), `Dişi plaka sıcak yolluk memesi için ince${other}`);
  const drops = cav.map(([cx, cy, t]) => [cx + t * gx, cy + t * gy]);
  const main = form.y ? roundUp(nz.bore * 2 ** (1 / 3), 1) : nz.bore;
  const thick = roundUp(main + 2 * (HOT.coil + 5), 5) + 1; // the heating elements lie in both faces
  const rise = q.Tm - q.Tw;
  const grow = HOT.alpha * rise;
  const arms = cav.map((c, i) => ({ from: [0, c[1]], to: drops[i] }));
  const length = arms.reduce((x, a) => x + Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]), 0);
  const area = form.y ? 2 * (4 * form.x * form.h) + 2 * form.w * 2 * (form.y - form.h) : 4 * form.x * form.h;
  const kg = area * thick * 7.85e-6;
  const long = T1 + HOT.gap - (gz + 2.5); // of a nozzle
  const melt = (PI / 4) * (nz.bore ** 2 * (length + cav.length * (long + thick / 2)) + main ** 2 * 2 * form.y);
  const stack = HOT.gap + HOT.sunk + thick + HOT.gap;
  return {
    ...nz,
    form,
    gate,
    spot,
    drops,
    arms,
    main,
    thick,
    kg,
    Tf: thick + 2 * HOT.gap,
    z0,
    z1,
    z2,
    long,
    power: heating(kg, rise, HOT.minutes),
    k: 1 - grow, // the manifold is made so much smaller
    move: grow * Math.max(...drops.map((c) => Math.hypot(...c))),
    tip: grow * (long - HOT.gap - HOT.sunk),
    rise: grow * stack,
    cold: Math.max(0, grow * stack - HOT.press),
    melt,
    shots: melt / (cav.length * V),
    width: 2 * (form.h + HOT.side),
  };
}
