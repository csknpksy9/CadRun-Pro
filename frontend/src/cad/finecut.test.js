import { evenly, pressOf, ringOf, sharp } from "./finecut";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";
import { circleLoop, plateLoop, points, toEdge, within } from "./dieshape";

const run = (v = {}) => solve("finecut", { ...fresh("finecut"), mat: "", Rm: 400, ...v }, (q) => material(newDoc(), q));
const RING = { name: "Pul", loops: [circleLoop([0, 0], 60), circleLoop([0, 0], 30)] };

test("the V ring follows the table and thick sheet gets a second one", () => {
  expect(ringOf(1)).toEqual({ A: 1, h: 0.3, both: false });
  expect(ringOf(3)).toEqual({ A: 2.1, h: 0.6, both: false });
  expect(ringOf(4.5).both).toBe(false);
  expect(ringOf(6)).toEqual({ A: 3, h: 0.7, both: true });
  expect([100, 193, 486, 779, 1000].map(pressOf)).toEqual([2.4, 2.4, 3.4, 4.4, 4.4]);
});
test("forces of a washer by hand", () => {
  const { out: o } = run({ part: RING, S: 4 });
  expect(o.F).toBeCloseTo(0.9 * Math.PI * 90 * 4 * 400, -2);
  const f = 2.4 + (2 * (400 - 193)) / 586;
  expect(o.Fr / (f * Math.PI * (60 + 2 * 2.5) * 0.7 * 400)).toBeCloseTo(1, 2);
  expect(o.Fg).toBeCloseTo(0.2 * o.F, 6);
  expect(o.press * 1000).toBeGreaterThanOrEqual(1.2 * (o.F + o.Fr + o.Fg));
  expect(o.Sp).toBeCloseTo(0.02, 9);
});
test("the ridge stands around the cut, inside the web and clear of the pins of the strip", () => {
  for (const S of [1, 3, 6]) {
    const { out: o } = run({ part: RING, S });
    expect(o.web).toBeGreaterThan(o.vee.A + o.vee.h);
    const P = points(circleLoop([0, 0], 60 + 2 * (o.vee.A + o.vee.h)), 1);
    for (const q of [o.stop, ...o.guides]) expect(!within([q.x, q.y], P) && toEdge([q.x, q.y], P) > q.r).toBe(true);
    for (const p of o.base.spots) expect(toEdge(p, points(o.outer, 1)) >= o.base.d / 2 + 2.5).toBe(true);
    for (const p of o.kick.spots) expect(Math.hypot(...p) - 15 >= o.kick.d / 2).toBe(true);
  }
});
test("shut, punch and ring stand edge to edge; open, plate and counter punch stand out by 0.2", () => {
  const { out: o } = run({ part: RING });
  expect(o.t1 + o.Hp).toBeCloseTo(o.z.ring, 6);
  expect(o.z.sheet + o.way - o.z.ring).toBeCloseTo(0.2, 6);
  expect(o.hl + o.pocket).toBeCloseTo(o.h, 6);
  expect(o.pocket).toBeGreaterThan(5 + o.way);
});
test("sharp corners, narrow holes and thin walls are told", () => {
  expect(sharp(plateLoop(40, 20, 0))).toBe(4);
  expect(sharp(plateLoop(40, 20, 2))).toBe(0);
  expect(sharp(circleLoop([0, 0], 20))).toBe(0);
  const part = { name: "p", loops: [plateLoop(40, 20, 0), circleLoop([-18.5, 0], 1.5)] };
  const w = run({ part }).warn.join(" ");
  expect(w).toMatch(/keskin köşe/);
  expect(w).toMatch(/0,7 katından dar/);
  expect(w).toMatch(/en ince et/);
  expect(() => run({ S: 0.5 })).toThrow(/1 ile 8/);
});
test("places stand evenly on a closed line", () => {
  const L = evenly(
    [
      [0, 0],
      [30, 0],
      [30, 10],
      [0, 10],
    ],
    4,
  );
  expect(L).toEqual([
    [0, 0],
    [20, 0],
    [30, 10],
    [10, 10],
  ]);
});
test("the die is built", () => {
  const e = { id: "h1", kind: "finecut", name: "Kalıp", v: fresh("finecut"), at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  let n = 0;
  const names = Object.values(withProject(d, e, projectFor(d, e), (x) => `${x}${++n}`).doc.parts).map((p) => p.name);
  for (const s of ["Baskı plakası (ringzackeli)", "Dişi halka", "Karşı zımba", "Sert baskı plakası"])
    expect(names.filter((q) => q === s)).toHaveLength(1);
  expect(names.some((q) => /sapı/.test(q))).toBe(false);
});
