// Real teeth, rope grooves, the hook, and what makes a hoist a crane: end carriages, travelling and slewing drives
import { fresh, solve } from "./machcalc";
import { projectFor } from "./machproj";
import { partFeatures } from "./machproj";
import { asDrawn, wheelSection } from "./machteeth";
import { hookFor, hookLoad, hookBeam } from "./machhook";
import { gearmotor, rollerFor, slewing, travel } from "./machdrive";
import { MATERIALS } from "./featuredefs";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n), made = (k, v = {}) => projectFor(newDoc(), { kind: k, v: { ...fresh(k), ...v } }), part = (q, key) => partFeatures(q.parts.find((p) => p.key === key), "p"), of = (L, role) => L.find((f) => f.id === `p_${role}`), count = (q, key) => q.places.filter((p) => p.key === key).length;
const rows = (k, v) => solve(k, { ...fresh(k), ...v }, mat).rows, row = (R, l) => R.find(([a]) => a.startsWith(l));

test("bevel and worm gears have as many gaps as teeth, and drawings leave them out", () => {
  const b = made("bevel"), w = made("worm"), o = solve("bevel", fresh("bevel"), mat).out, z2 = solve("worm", fresh("worm"), mat).out.z2;
  [0, 1].forEach((i) => { const L = part(b, `g${i}`); expect(of(L, "teeth").params.count).toBe(o.z[i]); expect(asDrawn(L).some((f) => /(teeth|gap)$/.test(f.id))).toBe(false); });
  expect(of(part(w, "wheel"), "teeth").params.count).toBe(z2); expect(of(part(w, "worm"), "cut").params).toMatchObject({ starts: solve("worm", fresh("worm"), mat).out.z1 });
  expect(asDrawn(part(w, "worm")).some((f) => f.type === "thread")).toBe(false);
});
test("in its middle plane a worm wheel has the tooth gap of a rack: width at the pitch circle half the pitch", () => {
  const m = 5, z2 = 40, r1 = 25, a = r1 + (m * z2) / 2, r2 = (m * z2) / 2, [A] = wheelSection({ mod: m, z1: 1, r1, a, z2, w: 0, out: r2 + 1.5 * m, play: 0 });
  const at = A.map(([u, v]) => [Math.hypot(u, v), Math.atan2(u, -v)]).sort((p, q) => p[0] - q[0]), i = at.findIndex(([r]) => r >= r2), [p, q] = [at[i - 1], at[i]], half = Math.abs(p[1] + ((q[1] - p[1]) * (r2 - p[0])) / (q[0] - p[0])) * r2;
  expect(half).toBeCloseTo((Math.PI * m) / 4, 1);
});
test("drum grooves are helices, right and left handed on a double drum, and rings in drawings", () => {
  const L = part(made("bridge"), "drum"); expect([of(L, "helix0").params.left, of(L, "helix1").params.left]).toEqual([0, 1]);
  const D = asDrawn(L); expect(D.some((f) => f.type === "helix")).toBe(false); expect(D.filter((f) => f.name === "Halat kanalları").length).toBe(2);
  const plain = [{ id: "a", type: "extrude", params: {} }]; expect(asDrawn(plain)).toBe(plain);
});
test("the hook follows load, group and class", () => {
  const no = (m, c, g) => hookFor(m, c, g).no;
  expect(hookLoad(hookFor(5000, "P", 5), "P", 5)).toBeGreaterThanOrEqual(5000); expect(no(10000, "P", 5)).toBe(6); expect(no(10000, "V", 5)).toBeLessThan(no(10000, "M", 5)); expect(no(10000, "P", 7)).toBeGreaterThan(no(10000, "P", 3));
  expect(hookFor(20000, "V", 3)).toMatchObject({ no: 4, load: 20000 }); expect(() => hookFor(300000, "V", 3)).toThrow(/kanca/);
  const h = hookFor(10000, "P", 5), b = hookBeam(h, 120000, 150, 50); expect(b.top * 2).toBeGreaterThanOrEqual(52); expect(b.sg).toBeLessThanOrEqual(120);
  expect(row(rows("bridge"), "Kanca")[1]).toBe("no. 6 P");
});
test("travelling: resistance, motor and grip", () => {
  const t = travel({ m: 10000, v: 60, ta: 5, D: 250, d: 60, wheels: 4, driven: 2, motors: 2 });
  expect(t.W).toBeCloseTo((2 * 98100 * (1 + 1.2)) / 250, 3); expect(t.Fa).toBeCloseTo(2300, 6); expect(t.n).toBeCloseTo(76.39, 1); expect(t.gm.P).toBeGreaterThanOrEqual(t.gm.need); expect(t.grip).toBeCloseTo(7357.5 / (t.W + 2300), 3);
  const g = gearmotor(1.2, 30); expect(g).toMatchObject({ P: 1.5, frame: 90 }); expect(g.i).toBeCloseTo(48.33, 1);
  expect(rollerFor(50, 10000, 60).d).toBeGreaterThanOrEqual(50); expect(rollerFor(50, 10000, 60).h).toBeGreaterThanOrEqual(6300);
});
test("slewing ring: more moment asks for a larger ring, pinion and ring share one module", () => {
  const S = (M) => slewing({ M, V: 80000, J: 80000, n: 1, ta: 5 }), a = S(5e7), b = S(5e8);
  expect(b.D).toBeGreaterThan(a.D); expect(a.safe).toBeGreaterThanOrEqual(1.45); expect(a.a).toBeCloseTo((a.m * (a.z[0] + a.z[1])) / 2 + 0.05 * a.m, 6); expect(a.sF).toBeLessThanOrEqual(300); expect(() => S(5e10)).toThrow(/Devrilme/);
});
test("cranes have their carriages and drives", () => {
  const b = made("bridge"), j = made("jib"), m = made("mono"), still = made("jib", { slew: "0" });
  expect(["channel", "channel2", "ewheel", "emotor", "buffer", "temotor", "hmotor", "rail"].map((k) => count(b, k))).toEqual([2, 2, 4, 2, 4, 2, 1, 2]);
  expect(["dmotor", "dwheel", "hmotor"].map((k) => count(m, k))).toEqual([2, 2, 1]); expect(["ring", "pinion", "smotor", "pbeam", "anchor"].map((k) => count(j, k))).toEqual([1, 1, 1, 2, 4]);
  expect(count(still, "ring") + count(still, "smotor")).toBe(0); expect(count(still, "anchor")).toBe(4);
  const c = solve("bridge", fresh("bridge"), mat).out.carriage; expect(c.wb).toBeGreaterThanOrEqual(12000 / 6); expect(c.sg).toBeLessThanOrEqual(0.7 * 157); expect(c.D).toBeGreaterThan(c.s.h);
});
test("cranes of other sizes stand too, and every part has a known material", () => {
  const V = [["bridge", { m: 3200, mh: 80, dh: "10", Dt: 280, Dm: 300, Ls: 8000, mt: 700 }], ["bridge", { m: 16000, mh: 450, rv: "82", mt: 2500, Ls: 10000 }], ["mono", { m: 1000, dh: "8", Dt: 160, Dm: 180, mt: 120 }], ["jib", { al: 0 }], ["jib", { al: 45 }], ["jib", { al: 60, dead: "block" }], ["jib", { nf: "0" }], ["jib", { nf: "3", dead: "block" }], ["jib", { m: 1000, dh: "8", Dt: 200, Dm: 200, Lb: 3000, hm: 3500 }], ["tackle", { m: 500, nf: "1", dh: "6", Dt: 125, Dm: 125 }]];
  for (const [k, v] of V) { const q = made(k, v); expect([k, v, /null|NaN/.test(JSON.stringify(q.places))]).toEqual([k, v, false]); for (const p of q.parts) { expect([p.name, p.mat in MATERIALS]).toEqual([p.name, true]); expect(JSON.stringify(partFeatures(p, "p"))).not.toMatch(/null|NaN/); } }
});
test("a steep boom would hit the dead end of the rope, and the program says so", () => {
  expect(() => made("jib", { al: 75 })).toThrow(/sabit ucuna/); expect(made("jib", { al: 75, dead: "block" }).parts.length).toBeGreaterThan(20);
});
