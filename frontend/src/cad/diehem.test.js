// Hemming dies: the presses, the two stations and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { HEMSAMPLE, pressOf } from "./diehem";
import { waysOf } from "./diebend";
import { circleLoop, plateLoop } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v, kind = "diehem") => solve(kind, { ...fresh(kind), ...v }, mat);
const value = (r, l) => r.rows.find(([n]) => n.startsWith(l))[1];
const part = (w, h, x, r, up, ...H) => ({
  name: "Kapak",
  bends: 1,
  loops: [plateLoop(w, h, 2), ...H.map(([a, b, d]) => circleLoop([a, b], d))],
  folds: [{ p1: [x, -h / 2], p2: [x, h / 2], angle: 180, r, up }],
});
const CASES = {
  sample: {},
  open: { part: part(120, 60, -50, 1, false, [20, 0, 10]), S: 1.5 },
  long: { part: part(200, 400, 85, 0.005, true), S: 1 },
  small: { part: part(40, 30, 14, 0.005, true), S: 0.5 },
  thick: { part: part(200, 200, 80, 0.005, true), S: 3 },
};

test("pressing an edge flat takes the force of the table, more than one with a gap", () => {
  expect(pressOf(1.519, false)).toBeCloseTo(95 * 9.80665, 3);
  expect(pressOf(1.519, true)).toBeCloseTo(38 * 9.80665, 3);
  const r = run({ mat: "", Rm: 415, S: 1.519, part: part(120, 100, 48, 0.005, true) });
  expect(value(r, "Ezme kuvveti")).toBeCloseTo(9.5 * 9.80665, 2);
  expect(pressOf(0.3, false)).toBeLessThan(pressOf(0.607, false) / 2);
});
test("the first step is a square bend in the one-sided die", () => {
  expect(waysOf(HEMSAMPLE).map((w) => w.id)).toEqual(["L1"]);
  const r = run({ part: HEMSAMPLE, S: 1 }, "diebend");
  expect(r.out.one).toBe(true);
  expect(r.out.F[0].angle).toBe(90);
  expect(r.out.r).toBeCloseTo(run({}).out.r0, 9);
  expect(passes(r)).toBe(true);
});
test("the hem lies on the sheet and the punches clear it", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { S, gap, thick, zr, xrA, xf, zf, top, xlB, xrB, g, side, open } = run(v).out;
    expect([k, open]).toEqual([k, k === "open"]);
    expect(thick).toBeCloseTo(2 * S + gap, 1);
    expect(zr).toBeGreaterThan(S);
    expect((zf - zr) / (xrA - xf)).toBeCloseTo(1, 3);
    expect(top).toBeGreaterThan(zf + 10);
    expect(xrB - xlB).toBeGreaterThanOrEqual(33.9);
    expect(2 * (g - Math.max(side, xrA, xrB))).toBeGreaterThan(0);
  }
});
test("each die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h1", kind: "diehem", name: "K", v: { ...fresh("diehem"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const r = run(v);
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(r)]).toEqual([k, true]);
    for (const p of [
      "bottom",
      "anvil",
      "stop",
      "fold",
      "press",
      "backing",
      "top",
      "shank",
      "rest",
      "part1",
      "part2",
      "post1",
      "boltl",
      "boltt",
      "pinl",
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    expect(JSON.stringify(r.figure)).not.toMatch(/null|NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
test("parts without a hem are told", () => {
  expect(() => run({ part: { ...HEMSAMPLE, folds: [{ ...HEMSAMPLE.folds[0], angle: 90 }] } })).toThrow(/180°/);
  expect(() => run({ part: part(400, 60, 190, 0.005, true) })).toThrow(/300 mm/);
});
