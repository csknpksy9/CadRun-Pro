import { TurnStock, dents } from "./camsim";
import { milledRows, milledSkin, turnedSkin } from "./camskin";

const stock = () => { const T = new TurnStock({ box: [-20, -20, -100, 20, 20, 0] }, 0, 200); for (let k = 100; k <= 200; k++) T.out[k] = 15; return T; };
const far = (P) => { let r = 0, lo = 1e9, a = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i], P[i + 1]); r = Math.max(r, d); lo = Math.min(lo, P[i + 1]); if (P[i] > 1 && P[i + 1] < -1) a++; } return { r, lo, a }; };
test("the turned stock is shown round, and with a quarter taken out when asked", () => {
  const T = stock(), whole = far(turnedSkin(T, null, false).P), open = far(turnedSkin(T, null, true).P);
  expect(whole.r).toBeCloseTo(20, 3); expect(whole.lo).toBeCloseTo(-20, 1); expect(whole.a).toBeGreaterThan(100); expect(open.a).toBe(0);
});
test("a milled slot opens only its own rows, and a new cut looks only at what it reached", () => {
  const T = stock(), slot = (a, b) => (x, y, z) => x > 11 && Math.abs(y) < 4 && z > a && z < b, D = dents(T, slot(-40, -20)), rows = milledRows(D);
  expect([rows[20], rows[125], rows[195]]).toEqual([0, 1, 0]);
  const L = milledSkin(T, D, rows, 96, 192); let least = 1e9; for (let i = 0; i < L.P.length; i += 3) least = Math.min(least, Math.hypot(L.P[i], L.P[i + 1]));
  expect(least).toBeCloseTo(11, 1); expect(milledSkin(T, D, rows, 0, 96).P).toEqual([]);
  const both = (x, y, z) => slot(-40, -20)(x, y, z) || slot(-90, -80)(x, y, z), all = dents(T, both);
  dents(T, both, T.n, D.m, D, 15, 45);
  expect(D.D).toEqual(all.D); expect(milledRows(D, rows, 15, 45)).toEqual(milledRows(all));
});
