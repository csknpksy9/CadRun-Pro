import { SolidStock, profileDistance, rawOf } from "./camsolid";
import { TurnStock } from "./camsim";

const block = { box: [0, 0, 0, 40, 30, 20], outline: [[0, 0, 40, 0, 40, 30, 0, 30, 0, 0]] }, of = (r, n = 3e5) => new SolidStock(r.box, rawOf(r), n);
const volume = (S) => { let v = 0; for (let b = 0; b < S.dirty.length; b++) { S.dirty[b] = 1; const { P, I } = S.mesh(b); for (let i = 0; i < I.length; i += 3) { const [a, c, d] = [I[i], I[i + 1], I[i + 2]].map((k) => P.slice(3 * k, 3 * k + 3)); v += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6; } } return v; };

test("the raw block has its volume, with the faces turned outwards", () => {
  const S = of(block); expect(volume(S) / 24000).toBeGreaterThan(0.985); expect(volume(S) / 24000).toBeLessThan(1.005);
  expect(S.at([20, 15, 19])).toBeCloseTo(-1, 1); expect(S.at([20, 15, 20.4])).toBeCloseTo(0.4, 1);
});
test("a slot, and under it a T-slot whose roof stays", () => {
  const S = of(block), v0 = volume(S);
  S.cut({ a: [-10, 15, 8], b: [50, 15, 8] }, { k: "flat", d: 8, l: 40 });
  expect((v0 - volume(S)) / (8 * 12 * 40)).toBeCloseTo(1, 1);
  S.cut({ a: [-15, 15, 8], b: [55, 15, 8] }, { k: "tslot", d: 18, w: 5, dn: 6, l: 30 });
  expect(S.at([20, 22, 10])).toBeGreaterThan(0.5); expect(S.at([20, 22, 15])).toBeLessThan(-0.5); expect(S.at([20, 15, 15])).toBeGreaterThan(0.5);
});
test("a leaning tool cuts where it leans, and a rapid move tells how deep it went", () => {
  const S = of(block), d = [Math.SQRT1_2, 0, Math.SQRT1_2];
  expect(S.cut({ a: [20, 15, 30], b: [30, 15, 30], rapid: true, da: d, db: d }, { k: "ball", d: 6, l: 20 })).toBe(0);
  expect(S.cut({ a: [20, 15, 12], b: [20, 15, 12], rapid: true, da: d, db: d }, { k: "ball", d: 6, l: 20 })).toBeGreaterThan(1);
  expect(S.at([26, 15, 18])).toBeGreaterThan(0.5); expect(S.at([20, 15, 19])).toBeLessThan(-0.5);
});
test("on a turned part: its outline, a hole beside the axis, a groove in the face", () => {
  const T = new TurnStock({ box: [-20, -20, -30, 20, 20, 0] }), S = new SolidStock([-20, -20, -30, 20, 20, 0], (() => { const D = profileDistance(T, 0.4); return (x, y, z) => D(Math.hypot(x, y), z); })(), 4e5), full = Math.PI * 400 * 30;
  expect(volume(S) / full).toBeGreaterThan(0.985); expect(volume(S) / full).toBeLessThan(1.005);
  S.cut({ a: [12, 0, 2], b: [12, 0, -10] }, { k: "drill", d: 5, ang: 118, l: 30 });
  expect(S.at([12, 0, -5])).toBeGreaterThan(1); expect(S.at([-12, 0, -5])).toBeLessThan(-1);
  S.ring(5, 8, -4, 5); expect(S.at([0, 6.5, -2])).toBeGreaterThan(1); expect(S.at([0, 3, -2])).toBeLessThan(-1); expect(S.at([0, 6.5, -6])).toBeLessThan(-1);
  T.cut({ a: [18, 0, 2], b: [18, 0, -15], rapid: false }, { k: "tod", rc: 0.4, ang: 80, lead: 5 }, { k: "trough" }); S.turned(T);
  expect(S.at([0, 19, -8])).toBeGreaterThan(0.5); expect(S.at([0, 19, -20])).toBeLessThan(-0.5); expect(S.at([12, 0, -5])).toBeGreaterThan(1);
});
