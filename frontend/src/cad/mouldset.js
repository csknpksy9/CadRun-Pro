// What a mould for thermosets needs beside the injection mould of mould.js: resins, loading chamber (compression), pot and plunger (transfer),
// heating. mouldsetmodel.js builds the parts.
// Pressure 138 to 207 bar on part and land, and 41 bar more for each inch of depth over the first one: Crescent Institute, module IV, "Compression
// molding processes". Bulk factors, curing times and the 15 % by which a pot exceeds the cavities are common values.
import { need, roundUp } from "./machfields";

const PI = Math.PI;
// Tw: temperature of the mould, bulk: volume of the loose compound to that of the part, cure: seconds for each mm of wall; the rest as in PLASTICS
export const RESINS = {
  PF: { n: "Fenolik (PF)", sh: 0.7, K: 1, rho: 1.4, E: 1500, g: 0.4, w: 0.7, v: 0.05, Tw: 170, bulk: 2.5, cure: 15 },
  UF: { n: "Üre (UF)", sh: 0.8, K: 1, rho: 1.5, E: 1500, g: 0.4, w: 0.7, v: 0.05, Tw: 150, bulk: 2.5, cure: 15 },
  MF: { n: "Melamin (MF)", sh: 0.8, K: 1, rho: 1.5, E: 1500, g: 0.4, w: 0.7, v: 0.05, Tw: 160, bulk: 2.3, cure: 18 },
  EP: { n: "Epoksi (EP)", sh: 0.4, K: 1, rho: 1.8, E: 1500, g: 0.4, w: 0.7, v: 0.03, Tw: 165, bulk: 2, cure: 18 },
  DAP: {
    n: "Dialil ftalat (DAP)",
    sh: 0.5,
    K: 1,
    rho: 1.6,
    E: 1500,
    g: 0.4,
    w: 0.7,
    v: 0.04,
    Tw: 160,
    bulk: 2.2,
    cure: 15,
  },
  UP: {
    n: "Polyester hamuru (BMC)",
    sh: 0.2,
    K: 1,
    rho: 1.85,
    E: 1500,
    g: 0.4,
    w: 0.7,
    v: 0.04,
    Tw: 150,
    bulk: 1.2,
    cure: 12,
  },
};
// land: rim round the part on which the force closes, r: corners of the chamber, play: gap of the force on each side, spare: height kept over the
// powder, over: excess of compound that becomes flash
export const LOAD = { land: 4, r: 5, play: 0.05, spare: 5, over: 1.05 };
// floor: bottom of the pot, wall and collar of its liner, cull: what is left between plunger and pot, more: area of the pot to that of the cavities
export const POT = { floor: 16, wall: 15, collar: 5, collarH: 8, cull: 3, more: 1.15, play: 0.05, play2: 14 };
export const BOARD = 10; // insulating board on both ends of the mould
export const HEATER = 12;

export const deepPressure = (P1, deep) => P1 / 10 + (Math.max(0, deep - 25.4) * 4.1) / 25.4; // MPa

// The chamber over one cavity. V: part, room: what the open cavity holds
export function chamber({ V, bulk, room, w, l, plates }) {
  const size = [w + 2 * LOAD.land, l + 2 * LOAD.land];
  const area = size[0] * size[1] - (4 - PI) * LOAD.r ** 2;
  const powder = V * bulk * LOAD.over;
  const least = Math.max(0, powder - room) / area + LOAD.spare;
  const T = plates.find((t) => t >= least);
  need(T, "Toz bu kalıba sığmıyor; tozu ön tablet yapıp toz hacim oranını küçültün");
  return { size, area, powder, room, least, T };
}
// The pot over all cavities; area: of parts and runners seen from above
export const potSize = (area) => roundUp(Math.sqrt((4 * POT.more * area) / PI), 1);
export function pot({ D, area, V, bulk, plates }) {
  const A = (PI * D * D) / 4;
  const charge = V + A * POT.cull;
  const T = plates.find((t) => t >= (charge * bulk) / A + LOAD.spare + POT.floor);
  need(T, "Bir baskılık toz potaya sığmıyor; tozu ön tablet yapıp toz hacim oranını küçültün");
  return { D, A, charge, T, ratio: A / area, cull: A * POT.cull };
}
// Heating of a steel block: kW to reach the temperature in the wanted minutes, with 20 % for losses, shared among heaters of the length L
export function heaters({ kg, rise, minutes, count, L }) {
  const power = (1.2 * kg * 0.5 * rise) / (minutes * 60);
  const each = roundUp((power * 1000) / count, 50);
  return { power, count, each, load: each / ((PI * HEATER * L) / 100) };
}
