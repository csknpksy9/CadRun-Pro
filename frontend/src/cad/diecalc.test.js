// Cutting dies: worked examples of the sources, the strip, and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { clearance, webs } from "./diecalc";
import { along, circleLoop, gap, inside, loopsOf, moved, plateLoop, points, roundOf, stepOf, turnedOver } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const G = 9.80665, mat = (n) => material(newDoc(), n), KG = (tau) => ({ mat: "", Rm: (tau * G) / 0.8 }); // a shear strength of tau kg/mm²
const poly = (...P) => P.map((p, i) => ({ t: "line", p1: p, p2: P[(i + 1) % P.length] })), run = (v) => solve("diecut", { ...fresh("diecut"), ...v }, mat), value = (r, l) => r.rows.find(([n]) => n.startsWith(l))[1];
const PARTS = {
  ell: { part: { name: "L", bends: 1, loops: [poly([0, 0], [70, 0], [70, 25], [25, 25], [25, 60], [0, 60]), circleLoop([12, 12], 6.5), circleLoop([58, 12], 6.5), circleLoop([12, 48], 4.2), poly([32, 8], [44, 8], [44, 16], [32, 16])] }, S: 1.5, guide: "plate" },
  washer: { part: { name: "Pul", loops: [circleLoop([0, 0], 44), circleLoop([0, 0], 25)] }, S: 2, guide: "free" },
  plain: { part: { name: "Deliksiz", loops: [plateLoop(14, 8, 1)] }, S: 0.5 },
};

test("clearance and forces agree with the worked examples", () => {
  expect(2 * clearance(5, 25 * G)).toBeCloseTo(0.3, 3); expect(clearance(2, 36 * G)).toBeCloseTo(0.06, 3); expect(clearance(3.0001, 400)).toBeCloseTo(clearance(3, 400), 4);
  // 100 mm across, 2.5 mm thick, 40 kg/mm²: 31400 kg
  expect(value(run({ ...KG(40), part: { name: "", loops: [circleLoop([0, 0], 100)] }, S: 2.5 }), "Kesme kuvveti") * 1000 / G).toBeCloseTo(31416, -1);
  // a washer 44/25 of 2 mm stainless steel, 40 kg/mm²: both circles without the side cutter
  expect(value(run({ ...KG(40), ...PARTS.washer }), "Kesme kuvveti") * 1000 / G).toBeCloseTo((44 + 25) * Math.PI * 80, -1);
});
test("a thin punch buckles where Euler says so", () => { // Ø5 punch, 2 mm sheet, 30 kg/mm², free length 80.1 mm at E = 20000 kg/mm²
  const r = run({ ...KG(30), part: { name: "", loops: [plateLoop(40, 30, 2), circleLoop([0, 0], 5)] }, es: 0, guide: "free" }), l = r.out.l - r.out.a, E = 210000 / G / 20000;
  expect(value(r, "Burkulma")).toBeCloseTo((E * 80.1 ** 2) / l ** 2, 0);
});
test("the pressure centre lies where the cuts balance", () => {
  const r = run({ ...PARTS.washer, lay: "own" }), [a, b] = [25, 44], step = r.out.step; // hole first, outline one step later
  expect(r.out.cop[0]).toBeCloseTo((step * r.out.N * b) / (a + b), 3); expect(r.out.cop[1]).toBeCloseTo(0, 6);
});
test("webs grow with the thickness and the size", () => { expect(webs(2, 60, 60)[0]).toBeCloseTo(1.9, 6); expect(webs(1, 30, 150)[0]).toBeCloseTo(1.3, 6); expect(webs(5, 60, 60)[0]).toBeGreaterThan(webs(3, 60, 60)[0]); });
test("the step keeps the web, and the parts nest where they can", () => {
  const P = points(PARTS.ell.part.loops[0]), s = stepOf(P, 2), Q = P.map((p) => [p[0] + s, p[1]]); expect(gap(P, Q)).toBeCloseTo(2, 2);
  const r = run(PARTS.ell); expect(r.out.use).toBeGreaterThan(0.6); expect(r.table.rows.length).toBe(10);
  for (const [, , , use] of r.table.rows) expect(+use.replace(",", ".")).toBeLessThanOrEqual(r.out.use * 100 + 0.5);
});
test("loose curves become one outline with its holes, also seen from behind", () => {
  const L = plateLoop(40, 20, 4), mixed = [L[3], { t: "circle", c: [5, 0], r: 3 }, ...[L[0], L[5], L[1], L[7], L[2], L[6], L[4]].map((c) => (c.t === "line" ? { ...c, p1: c.p2, p2: c.p1 } : c))], got = loopsOf(mixed);
  expect(got.length).toBe(2); expect(inside(got[0]).A).toBeCloseTo(800 - (4 - Math.PI) * 16, 0); expect(roundOf(got[1])).toEqual({ c: [5, 0], d: 6 });
  const back = turnedOver({ loops: got }); expect(roundOf(back.loops[1]).c[0]).toBeCloseTo(-5, 6); expect(along(back.loops[0]).L).toBeCloseTo(along(got[0]).L, 6); expect(inside(back.loops[0]).A).toBeCloseTo(inside(got[0]).A, 6);
  expect(inside(moved(got[0], 33, [7, 1])).A).toBeCloseTo(inside(got[0]).A, 6);
  expect(() => loopsOf(L.slice(1))).toThrow(/kapalı/); expect(() => loopsOf([...L, { t: "circle", c: [90, 0], r: 3 }])).toThrow(/tek parça/);
});
test("holes too close for one station are spread over several", () => {
  const near = [-9, 0, 9].map((x) => circleLoop([x, 0], 6)), r = run({ part: { name: "", loops: [plateLoop(60, 30, 2), ...near] } });
  expect(new Set(r.out.punches.map((p) => p.st)).size).toBeGreaterThan(1);
});
test("each kind of die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries({ sample: {}, ...PARTS })) {
    let n = 0; const e = { id: "h1", kind: "diecut", name: "K", v: { ...fresh("diecut"), ...v }, at: [0, 0, 0] }, d = { ...newDoc(), mech: [e] }, q = projectFor(d, e), K = q.parts.map((p) => p.key), w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(run(v))]).toEqual([k, true]);
    for (const p of ["bottom", "die", "railb", "railf", "stripper", "strip", "part", "punch", "stop", "holder", "backing", "top", "shank", "boltl", "pinl"]) expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect([k, K.includes("post1")]).toEqual([k, !v.guide]); expect([k, K.some((p) => p.startsWith("pilot"))]).toEqual([k, k !== "plain"]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/); for (const p of q.parts) if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
test("what cannot be made is told", () => { expect(() => run({ S: 20 })).toThrow(/kalınlığı/); expect(() => run({ part: null })).toThrow(/modelden/); expect(() => run({ gapby: "own", pc: 60 })).toThrow(/boşluğu/); });
