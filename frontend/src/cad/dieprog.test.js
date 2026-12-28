// Progressive dies that bend: the strip, its stations and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { PROGSAMPLE, onStrip, waysHere } from "./dieprog";
import { boxOfPts, circleLoop, gap, inside, moved, plateLoop, points } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("dieprog", { ...fresh("dieprog"), ...v }, mat);
const fold = (w, y, r = 2, angle = 90) => ({ p1: [-w / 2, y], p2: [w / 2, y], angle, r, up: true });
const part = (w, h, R, F, ...H) => ({
  name: "Parça",
  bends: F.length,
  loops: [plateLoop(w, h, R), ...H.map(([x, y, d]) => circleLoop([x, y], d))],
  folds: F,
});
const CASES = {
  sample: { S: 1, part: PROGSAMPLE },
  bare: { S: 1, part: part(30, 80, 2, [fold(30, -20), fold(30, 20)]) },
  one: { S: 1.5, part: part(40, 70, 4, [fold(40, 10)], [-10, -20, 6], [10, -20, 6], [0, 24, 8]) },
  big: {
    S: 2,
    part: part(90, 160, 6, [fold(90, -45, 3), fold(90, 45, 3)], [-25, 0, 10], [25, 0, 10], [0, 65, 12], [0, -65, 12]),
  },
};

test("the strip loses exactly what the part is not", () => {
  for (const [k, v] of Object.entries(CASES)) {
    // a pitch of the strip = the part, its holes and the pieces that the notches and the last cut take out, with a little overlap
    const o = run(v).out;
    const A = (L) => inside(L).A;
    const over = 0.5 * 2 * (o.step - o.w) + 2 * 2 * (o.step - o.w);
    const cut = o.notch.reduce((s, L) => s + A(L), 0) + A(o.last);
    const waste = o.step * o.B - A(o.loops[0]);
    expect([k, cut > waste, cut - waste < over + 60]).toEqual([k, true, true]);
  }
});
test("holes come first, the bend after the notches and the last cut at the end, with enough die between the openings", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    const P = [
      ...o.punches.map((p) => points(moved(p.loop, 0, [p.st * o.step, 0]), 12)),
      ...o.notch.map((L) => points(moved(L, 0, [o.gn * o.step, 0]), 12)),
    ];
    P.forEach((p, i) => P.slice(i + 1).forEach((q) => expect([k, gap(p, q) >= 5 - 1e-6]).toEqual([k, true])));
    expect(Math.max(0, ...o.punches.map((p) => p.st))).toBeLessThanOrEqual(o.gn);
    expect(o.gn).toBeLessThan(o.Nb);
    expect(o.Nb).toBeLessThan(o.Nc);
    for (const p of o.pilots) expect(p.d).toBeLessThan(p.hole);
  }
});
test("the punch, the island and the plates leave room for the bent legs", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    for (const w of o.wall) {
      const f = o.legs.find((q) => q.s === w.s);
      expect([k, Math.abs(w.in - f.face)]).toEqual([k, expect.closeTo(o.gapW, 6)]);
      expect(o.gapW).toBeGreaterThan(o.S);
      expect(w.x0).toBeLessThan(o.Nb * o.step + f.x0);
      expect(f.H).toBeLessThan(o.h + o.S);
    }
    expect(o.T).toBeGreaterThan(o.S + o.Db);
    expect(o.l).toBeGreaterThan(o.a1 + o.Op + o.ts + o.S);
    expect(o.pad.F).toBeGreaterThan(0);
    expect(o.t2).toBeGreaterThan(o.lift + o.T);
    expect(o.y1 - o.y0).toBeGreaterThanOrEqual(6);
  }
});
test("a single bend lies on the upper side of the strip, the longer arm stays flat", () => {
  const o = run(CASES.one).out;
  const q = onStrip(CASES.one.part, [0]);
  const b = boxOfPts(points(q.loops[0], 4));
  expect(q.F).toHaveLength(1);
  expect(q.F[0].s).toBe(1);
  expect(b[3] - q.F[0].y).toBeLessThan(q.F[0].y - b[1]);
  expect(o.wall).toHaveLength(1);
});
test("parts that this die cannot make are refused with the reason", () => {
  expect(waysHere(part(40, 60, 2, [fold(40, 10, 2, 45)]), 1)).toEqual([]);
  expect(() => run({ part: part(40, 60, 2, [fold(40, 10, 2, 45)]) })).toThrow(/tek 90° büküm/);
  expect(() => run({ part: part(40, 60, 2, []) })).toThrow(/KESMEKALIBI/);
  expect(() => run({ S: 4 })).toThrow(/0,3 ile 3 mm/);
  expect(() => run({ part: part(16, 50, 0, [fold(16, -14, 1), fold(16, 14, 1)], [0, 0, 4]), S: 0.5 })).toThrow(
    /sığmıyor/,
  );
});
test("each die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h1", kind: "dieprog", name: "K", v: { ...fresh("dieprog"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const r = run(v);
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(r)]).toEqual([k, true]);
    for (const p of [
      "bottom",
      "die",
      "stop",
      "guide",
      "heel",
      "strip",
      "stripb",
      "part",
      "stripper",
      "rubber",
      "shoulder",
      "notch1",
      "notch2",
      "cutoff",
      "bend1",
      "holder",
      "backing",
      "top",
      "shank",
      "post1",
      ...(r.out.punches.length ? ["pierce1", "pilot1"] : []),
      ...(r.out.wall.length > 1 ? ["heel2", "bend2"] : []),
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    expect(JSON.stringify(r.figure)).not.toMatch(/null|NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
