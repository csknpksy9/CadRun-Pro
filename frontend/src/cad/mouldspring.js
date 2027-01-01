// Springs round the return pins: they bring the ejector plates back before the mould closes. They stand on the upper ejector plate and reach
// into pockets in the back of the core plate.
// Source: ptonline.com, "Back to Basics on Die Springs" 1 and 2: at the back they push with 1,5 to 2 times the weight of the plates, and are
// pressed together by 25 to 35 % of their length at most; the pin inside keeps the long ones from buckling
import { SPRINGS } from "./diebend";
import { say } from "./machfields";

const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(3);
export const RETURN = { share: 0.35, weight: 1.5, least: 5 };

// [hole, rod, [[free length, rate], …]] of the spring that goes round a pin of this diameter
export const springRound = (pin) => SPRINGS.find((c) => c[1] >= pin);

// stack: both ejector plates and their rest, kg: their mass, plates: thicknesses that the core plate may have, left: how much of it stays above
// the pocket. The lowest mould that does, with the softest spring, or null
export function returnSprings({ pin, kg, travel, stack, plates, left, risers }) {
  const [D, rod, sizes] = springRound(pin);
  const F0 = RETURN.weight * kg * 9.81;
  let best = null;
  for (const T of plates)
    for (const H of risers.filter((h) => h >= stack + travel))
      for (const [L0, R] of sizes) {
        const least = Math.max(F0 / (4 * R), 0.05 * L0, L0 - (H - stack) - (T - left));
        const pre = Math.ceil(2 * least - 1e-6) / 2;
        const sink = neat(L0 - pre - (H - stack)); // what does not fit under the plate lies in it
        const F2 = 4 * R * (pre + travel);
        if (pre + travel > RETURN.share * L0 || sink < RETURN.least) continue;
        if (!best || H + T < best.H + best.T || (H + T === best.H + best.T && F2 < best.F2))
          best = { D, rod, L0, R, pre, sink, H, T, len: neat(L0 - pre), F0, F2, travel };
      }
  return best;
}

export const springRows = (q) => [
  ["Geri itme yayı", `4 × Ø${f2(q.D)}×${q.L0}`, `mm, ${f2(q.R)} N/mm, hafif yük; pimin çevresinde`],
  ["Yayın ön sıkışması", q.pre, "mm"],
  [
    "Yayın en çok sıkışması",
    (100 * (q.pre + q.travel)) / q.L0,
    `% (en çok ${100 * RETURN.share})`,
    q.pre + q.travel <= RETURN.share * q.L0,
  ],
  ["İtme sonunda yay kuvveti", q.F2, "N, makinenin iticisi bunu da yener"],
];

export const springSteps = (q) => [
  [
    "Geri itme yayı",
    "F0 = 1,5·m·g ; x0 = F0/(4·R) ; F = 4·R·(x0 + yol)",
    `F0 = ${say(q.F0)} N, x0 = ${f2(q.pre)} mm ; 4·${f2(q.R)}·(${f2(q.pre)} + ${f2(q.travel)}) = ${say(q.F2)} N`,
  ],
];
