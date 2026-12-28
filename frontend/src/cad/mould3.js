// The third plate of an injection mould: the runner lies on top of the cavity plate, drops through it and enters each part from above by a pin
// point. mould.js calculates the rest of the mould, mould3model.js builds the parts. What opens how far follows J. Fattori, Plastics Technology,
// "How to design three-plate molds": first the runner is freed by its whole length, then the runner plate strips it, then the parting plane opens.
import { need, roundUp } from "./machfields";

const PI = Math.PI;
export const DROP = Math.tan((1.5 * PI) / 180); // the drops widen by 1.5° on each side towards the runner
// T: runner plate, top: least clamping plate, advance: way of the runner plate, clear: room for the runner to fall, land: length of the gate,
// bolt: thread of the shoulder bolts with the thickness, diameter and height of their parts, ledge: what is left over their heads in the
// clamping plate, seat: the same in the cavity plate, sprue: length of the sprue, foot and body: the bush round it, nozzle: its bore
export const PLATE3 = {
  T: 26,
  top: 36,
  advance: 8,
  clear: 15,
  land: 1,
  bolt: 8,
  shoulder: 10,
  head: 16,
  headH: 6,
  thread: 10,
  ledge: 12,
  seat: 15,
  sprue: 12,
  foot: 41,
  body: 46,
  flange: 54,
  nozzle: 30,
  pin: 5,
};

// Diameter of a pin point gate: n·0,206·√s·⁴√A (s: wall, A: surface of the cavity, in mm), between 0.7 and 2.5 mm
export const pointGate = (n, s, A) => +Math.min(Math.max(n * 0.206 * Math.sqrt(s) * A ** 0.25, 0.7), 2.5).toFixed(1);

const toLine = ([x, y], [x0, y0], [x1, y1]) => {
  const [u, v] = [x1 - x0, y1 - y0];
  const t = Math.min(1, Math.max(0, ((x - x0) * u + (y - y0) * v) / (u * u + v * v)));
  return Math.hypot(x - x0 - t * u, y - y0 - t * v);
};

// Where columns and shoulder bolts stand along the two edges of a mould, or null where they find no room; ys: places of the lower screws
export function edges({ W, R, L, dp, db, M, ys }) {
  const x = W / 2 - R / 2;
  const col = ys - (dp / 2 + 3 + M / 2 + 3);
  const stop = col - db / 2 - PLATE3.head / 2 - 3.5;
  if (stop < (PLATE3.head / 2 + 6.5) * (L >= 296 ? 2 : 1)) return null; // room for a dowel of 10 mm beside each bolt
  const four = (y) => [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * x, j * y]));
  const y = L >= 296 ? stop / 2 : 0; // the dowels stand between the bolts, clear of a screw in the middle
  return {
    cols: four(col),
    stops: four(stop),
    dowels: [
      [-x, y],
      [x, -y],
    ],
  };
}

// spot: [x, y, z] of the gate on the part, in the axes of its cavity; cool: places of the channels; hold: screws of the insert; capD: heads of them
export function threePlates({ factor, s, A, spot, cav, cool, d, hold, inM, capD, T1, dp, Dr }) {
  const gate = pointGate(factor, s, A);
  const hr = roundUp(0.9 * Dr, 0.5);
  const [gx, gy, gz] = spot;
  const r0 = Math.max(1.25, gate / 2 + 0.5);
  const from = gz + PLATE3.land;
  const top = T1 - hr;
  const R = r0 + (top - from) * DROP;
  const other = "; yandan yolluklu iki plakalı kalıbı seçin";
  need(
    cool.every((x) => Math.abs(gx - x) >= d / 2 + R + 2),
    `Parçaya üstten giren yolluk bir soğutma kanalına denk geliyor${other}`,
  );
  need(
    hold.every((h) => Math.hypot(gx - h[0], gy - h[1]) >= inM + R + 3),
    `Parçaya üstten giren yolluk bir lokma cıvatasına denk geliyor${other}`,
  );
  const drops = cav.map(([cx, cy, t]) => [cx + t * gx, cy + t * gy]);
  const rows = [...new Set(cav.map((c) => c[1]))];
  // every row has its own runner through (0, y), and the rows hang on one along Y
  const arms = cav.map((c, i) => ({ from: [0, c[1]], to: drops[i] }));
  const caps = cav.flatMap(([cx, cy, t]) => hold.map((h) => [cx + t * h[0], cy + t * h[1]]));
  need(
    caps.every((c) => arms.every((a) => toLine(c, a.from, a.to) >= capD / 2 + Dr / 2 + 3)),
    `Dağıtıcı kanal bir lokma cıvatasının üstünden geçiyor${other}`,
  );
  need(
    drops.every((c) => Math.hypot(...c) >= PLATE3.flange / 2 + 8),
    `Parçalar yolluk burcuna çok yakın${other}`,
  );
  const length = arms.reduce((x, a) => x + Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]), 0);
  const main = rows.length > 1 ? Math.abs(rows[1] - rows[0]) : 0;
  const drop = T1 - gz;
  const S1 = roundUp(drop + PLATE3.sprue + PLATE3.clear, 5);
  const S2 = PLATE3.advance;
  return {
    gate,
    hr,
    r0,
    R,
    from,
    top,
    spot,
    drops,
    arms,
    rows,
    S1,
    S2,
    run: +(length + main).toFixed(1),
    area: (length + main) * Dr, // of the runner, seen from above
    V: (length + main) * Dr * hr + cav.length * ((PI * (top - from)) / 3) * (r0 * r0 + r0 * R + R * R),
    under: roundUp(Math.max(S1 + S2 + 1.5 * dp - T1, 25), 1), // so far the columns reach below the parting plane: the plate stays on them
    low: T1 - PLATE3.seat - S1 - PLATE3.headH, // underside of the heads of the lower bolts over the parting plane, mould closed
  };
}
