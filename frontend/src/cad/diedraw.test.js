// Drawing dies: the blank, the number of draws, the forces and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import {
  blankOf,
  cupArea,
  drawForce,
  drawsOf,
  gapOf,
  heightOf,
  highest,
  holderPressure,
  trimFlange,
  trimOf,
} from "./diedraw";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("diedraw", { ...fresh("diedraw"), ...v }, mat);
const deep = { d: 80, h: 100, S: 1.5, r: 8 };
const CASES = {
  sample: {},
  small: { d: 25, h: 12, S: 0.5, r: 3 },
  flange: { d: 60, h: 20, S: 1, r: 6, dfl: 95, rf: 6 },
  first: deep,
  second: { ...deep, stage: "2" },
  third: { d: 60, h: 130, S: 1.2, r: 6, stage: "3" },
  big: { d: 220, h: 110, S: 2, r: 15 },
  pinch: { rim: "pinch", h: 25 },
  thick: { rim: "pinch", d: 120, h: 40, S: 2, r: 10 },
  deeper: { rim: "pinch", h: 45, stage: "2" },
  deep1: { ...deep, rim: "pinch", stage: "1" },
  deep2: { ...deep, rim: "pinch", stage: "3" },
  deep3: { d: 60, h: 130, S: 0.8, r: 6, rim: "pinch", stage: "4" },
  slim: { rim: "pinch", d: 26, h: 6, S: 0.5, r: 2 },
};

test("the blank has the area of the cup, and the cup that comes out of a blank has its height", () => {
  expect(blankOf({ d: 99, h: 49.5, S: 1, r: 0 })).toBeCloseTo(Math.sqrt(100 ** 2 + 4 * 100 * 49.5), 0); // nearly the plain formula √(d² + 4·d·h)
  const c = { d: 80, h: 50, S: 1.5, r: 6 };
  expect(heightOf(blankOf(c), 80, 1.5, 6)).toBeCloseTo(50, 9);
  expect(blankOf({ d: 60, h: 20, S: 1, r: 6, dfl: 95, rf: 6 })).toBeCloseTo(
    Math.sqrt(95 ** 2 + 4 * 61 * 20 - 3.45 * 61 * 6.5),
    0,
  ); // the source's formula for one radius
  expect([trimOf(40, 80), trimOf(100, 80), trimFlange(95, 60)]).toEqual([2, 3.8, 3]);
});
test("the draws, forces and gaps agree with the examples of the source", () => {
  const q = drawsOf({ ...deep, dfl: 0 });
  expect(q.L.length).toBe(2);
  expect(Math.abs(q.D - 196)).toBeLessThan(4);
  expect(Math.abs(q.L[0].d - 104)).toBeLessThan(4); // example 57
  const w = drawsOf({ d: 100, h: 182, S: 1.6, r: 5, dfl: 0 });
  expect(w.L.length).toBe(3);
  expect(Math.abs(w.D - 293)).toBeLessThan(6); // example 58, whose 190 mm already hold the allowance
  const L = w.L.map((s) => s.d);
  expect(L[0]).toBeGreaterThan(L[1]);
  expect(L[2]).toBe(100);
  expect((Math.PI / 4) * (600 ** 2 - 450 ** 2) * holderPressure(600, 450, 1.5, 11.5)).toBeGreaterThan(5500);
  expect((Math.PI / 4) * (600 ** 2 - 450 ** 2) * holderPressure(600, 450, 1.5, 11.5)).toBeLessThan(6500); // examples 53 and 54, in kilograms
  expect(drawForce(100, 1, 400, 0.5)).toBeCloseTo(Math.PI * 100 * 400, 6);
  expect(gapOf(1, 210000)).toBeCloseTo(1 + 0.07 * Math.sqrt(10), 9);
  expect(highest(2, 0.8)).toBeCloseTo(0.32, 9);
});
test("what this die cannot make is refused", () => {
  expect(() => run({ d: 60, h: 60, S: 1, r: 6, dfl: 120, rf: 6 })).toThrow(/tek çekmede/);
  expect(() => run({ r: 38 })).toThrow(/sığmıyor/);
  expect(() => run({ d: 15 })).toThrow(/20 mm/);
  expect(() => run({ d: 30, h: 400, r: 4 })).toThrow(/beşten çok/);
  expect(run({ stage: "9" }).out.stage).toBe(1);
  expect(run({ part: { name: "K", cup: true, holes: 2 } }).warn.join()).toMatch(/2 delik/);
});
test("a cup can be cut to its height at the end of the draw", () => {
  const plain = run({ h: 25 });
  const r = run(CASES.pinch);
  const o = r.out;
  expect(o.hs).toBe(25); // the cup has its own depth, the flange is the scrap
  expect(o.D).toBeGreaterThan(plain.out.D); // which costs sheet
  expect(o.zp - 25).toBeCloseTo(o.zr + o.rd + 1, 9); // the shoulder stands 1 mm inside the straight bore of the ring
  expect(o.bore - o.pinch.d).toBeCloseTo(2 * o.pinch.c, 9);
  expect(o.pinch.d).toBeGreaterThanOrEqual(o.dp + 2 * o.S);
  expect(o.hole).toBeGreaterThan(o.pinch.d); // the holder strips the scrap over the shoulder
  expect(o.pinch.dfl / 2).toBeGreaterThan(o.bore / 2 + o.rd + 3);
  expect(o.Pc).toBeCloseTo(Math.PI * 82 * 0.8 * 360, 6);
  expect(plain.out.pinch).toBe(false);
  for (const k of ["deeper", "deep2", "deep3"]) {
    const q = run(CASES[k]).out;
    const { prev, pinch } = q;
    expect([k, q.stage, q.hs]).toEqual([k, q.n, CASES[k].h]);
    // the sheet of the blank is the cup, what stands over the ring and the wall round the sleeve
    const a = prev.r + q.S / 2;
    const all =
      cupArea({ d: q.dp, h: q.zp - q.zh, S: q.S, r: q.r, dfl: prev.d - 2 * prev.r, rf: q.rd }) +
      Math.PI ** 2 * a * ((prev.d + q.S) / 2 - a + (2 * a) / Math.PI) +
      Math.PI * (prev.d + q.S) * (pinch.tail - prev.r);
    expect([k, Math.abs((Math.PI / 4) * q.D ** 2 - all) / all < 0.003]).toEqual([k, true]);
    expect([k, prev.d / 2 - prev.r > q.bore / 2 + q.rd]).toEqual([k, true]); // flat between the two roundings
    expect([k, prev.r >= 2 * q.S]).toEqual([k, true]);
  }
  expect(() => run({ d: 60, h: 130, S: 1.2, r: 6, rim: "pinch" })).toThrow(/çapa göre kalın/);
  expect(run(CASES.deep1).out.pinch).toBe(false); // the first die only draws, from the same blank
  expect(run(CASES.deep1).out.D).toBe(run(CASES.deep2).out.D);
  expect(run({ rim: "pinch", dfl: 120, rf: 5, h: 25 }).out.pinch).toBe(false); // a flanged cup keeps its flange
});
test("the parts of the die fit into one another", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const r = run(v);
    const o = r.out;
    expect([k, passes(r)]).toEqual([k, true]);
    expect(o.bore - o.dp).toBeGreaterThan(2 * o.S);
    expect(o.Dr).toBeGreaterThan(o.cave + 2 * o.CAP[0]);
    if (o.stage === 1) expect(o.Dr).toBeGreaterThan(o.D + 12);
    expect(o.zp - o.hs + (o.dfl ? o.S : 0)).toBeGreaterThanOrEqual(o.zr);
    expect(o.lift + o.brow).toBeLessThan(o.Hu);
    expect(o.low).toBeGreaterThan(o.t1);
    if (o.prev) {
      expect(o.sleeve).toBeLessThan(o.prev.d);
      expect(o.Hh).toBeGreaterThan(o.prev.h + o.lip);
    }
  }
});
test("each die is complete", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h1", kind: "diedraw", name: "K", v: { ...fresh("diedraw"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const r = run(v);
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    for (const p of [
      "bottom",
      "punch",
      "holder",
      "cushion",
      "ring",
      "ubody",
      "ejector",
      "rod",
      "top",
      "shank",
      "rest",
      "part",
      "post1",
      "bush1",
      "boltr",
      "pinr",
      "pinu",
      ...(r.out.prev ? [] : ["locate"]),
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect(K.includes("backing") || K.includes("pinl")).toBe(false);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    expect(JSON.stringify(r.figure)).not.toMatch(/null|NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
