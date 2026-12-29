import { fresh } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { newDoc } from "./store";
import { circleLoop, plateLoop, points, toEdge, within } from "./dieshape";
import {
  BARSAMPLE,
  EXTRUSIONS,
  arranged,
  band,
  cornered,
  flowStress,
  gapOf,
  hull,
  plainer,
  runsOf,
  sampled,
  tongueOf,
  walls,
} from "./extrusion";

const run = (v) => EXTRUSIONS.extrusion.run({ ...fresh("extrusion"), ...v });
const row = (r, n) => r.rows.find((x) => x[0] === n);
const bar = (...loops) => ({ name: "P", bar: true, bends: 0, loops });
const TEE = [
  [-20, 0, 0.5],
  [20, 0, 0.5],
  [20, 6, 0.5],
  [1.5, 6, 1],
  [1.5, 30, 0.5],
  [-1.5, 30, 0.5],
  [-1.5, 6, 1],
  [-20, 6, 0.5],
];
const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
const cuts = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

test("the flow stress of 6063 falls with heat and rises with speed", () => {
  // Z = 5·exp(141550 / (8.314·753.15)) = 3.27e10 ; (Z/A)^(1/n) = 1.374 ; asinh = 1.122 ; / 0.04
  expect(flowStress(480, 5)).toBeCloseTo(28, 0);
  expect(flowStress(520, 5)).toBeLessThan(flowStress(480, 5));
  expect(flowStress(480, 20)).toBeGreaterThan(flowStress(480, 5));
});
test("the wall is the circle that fits there, and tips are known", () => {
  const s = sampled(plateLoop(40, 3, 0));
  const W = walls(s);
  for (const w of W) expect(w.t).toBeCloseTo(3, 1);
  s.S.forEach((q, i) => {
    const x = Math.abs(q.m[0]);
    if (x < 17 || x > 18.5) expect([q.m, W[i].end]).toEqual([q.m, x > 17]);
  });
  expect(walls(sampled(plateLoop(20, 20, 0))).some((w) => w.end)).toBe(false);
  expect(walls(sampled(circleLoop([0, 0], 12))).every((w) => Math.abs(w.t - 12) < 0.1 && !w.end)).toBe(true);
  const tee = sampled(cornered(TEE));
  const T = walls(tee);
  tee.S.forEach((q, i) => {
    if (q.m[1] > 14) expect(T[i].t).toBeCloseTo(3, 1);
    if (Math.abs(q.m[0]) > 10) expect(T[i].t).toBeCloseTo(6, 1);
  });
});
test("the tongue of a channel is its inside, and a bar has none", () => {
  const s = sampled(BARSAMPLE.loops[0]);
  const t = tongueOf(s);
  expect(t.A / (46 * 27)).toBeCloseTo(1, 1);
  expect(t.w).toBeCloseTo(46, 0);
  expect(t.e).toBeCloseTo(13.5, 0);
  expect(gapOf(s)).toBeCloseTo(46, 1);
  expect(tongueOf(sampled(plateLoop(40, 3, 0.5)))).toBeNull();
});
test("short runs join their neighbours, and the area behind a run stays outside the profile", () => {
  const s = sampled(cornered(TEE));
  const B = s.S.map((q) => (q.m[1] > 6 ? 5 : 9));
  const R = runsOf(B, s.S, 3);
  expect(R.map((r) => r.b).sort()).toEqual([5, 9]);
  expect(R.reduce((n, r) => n + r.n, 0)).toBe(s.S.length);
  const area = (P) =>
    Math.abs(P.reduce((a, p, i) => a + p[0] * P[(i + 1) % P.length][1] - p[1] * P[(i + 1) % P.length][0], 0)) / 2;
  const crossed = (P) =>
    P.some((a, i) =>
      P.some((c, j) => j > i + 1 && (i || j < P.length - 1) && cuts(a, P[i + 1], c, P[(j + 1) % P.length])),
    );
  for (const r of R) expect(crossed(band(s, r, 1))).toBe(false);
  for (const r of R) expect(area(band(s, r, 1)) / r.l).toBeCloseTo(1.04, 0);
  for (const r of R)
    for (const p of band(s, r, 1)) {
      const d = toEdge(p, s.P);
      expect(d).toBeLessThan(1.01);
      expect(within(p, s.P) ? d : 0).toBeLessThan(0.05);
    }
});
test("the simplified hull has few corners and leaves nothing outside", () => {
  for (const L of [BARSAMPLE.loops[0], circleLoop([0, 0], 30), cornered(TEE)]) {
    const P = points(L, 6);
    const H = plainer(hull(P));
    expect(H.length).toBeLessThanOrEqual(20);
    for (const p of P) expect(within(p, H) || toEdge(p, H) < 1e-3).toBe(true);
  }
});
test("openings stand evenly round the middle with their web between them", () => {
  const H = hull(points(BARSAMPLE.loops[0], 6));
  for (const n of [2, 3, 4]) {
    const q = arranged(H, n, 20);
    expect(q.L).toHaveLength(n);
    expect(Math.hypot(...q.L.reduce((s, [, c]) => [s[0] + c[0], s[1] + c[1]], [0, 0]))).toBeLessThan(1e-6);
  }
});
test("press, ratio and force go together", () => {
  const r = run();
  const { out: o } = r;
  expect(r.warn).toEqual([]);
  expect(o.F).toBeLessThanOrEqual(o.MN);
  expect(row(r, "Ekstrüzyon oranı")[3]).toBe(true);
  expect(row(run({ LD: 5, press: String(o.MN) }), "Ekstrüzyon kuvveti")[1]).toBeGreaterThan(
    row(run({ LD: 2, press: String(o.MN) }), "Ekstrüzyon kuvveti")[1],
  );
  expect(run({ n: "2" }).out.lam).toBeGreaterThan(9);
  expect(run({ press: "35", n: "1" }).warn.join()).toMatch(/oran/);
});
test("thick walls get longer bearings than thin ones, and tips the shortest", () => {
  const { out: o } = run({ part: bar(cornered(TEE)) });
  const near = (x, y) =>
    o.runs.reduce((a, b) => (Math.hypot(b.at[0] - x, b.at[1] - y) < Math.hypot(a.at[0] - x, a.at[1] - y) ? b : a)).b;
  expect(near(0, -11)).toBeGreaterThan(near(1.5, 12));
  expect(o.bmin).toBe(o.runs.map((r) => r.b).sort((a, b) => a - b)[0]);
  expect(o.zones.every((z) => z.b < o.bmax && z.P.length > 3)).toBe(true);
  expect(
    run({ part: bar(circleLoop([0, 0], 20)) }).out.bmax - run({ part: bar(circleLoop([0, 0], 20)) }).out.bmin,
  ).toBeLessThan(1);
});
test("what this die cannot make is said", () => {
  expect(() => run({ part: bar(plateLoop(40, 40, 2), circleLoop([0, 0], 20)) })).toThrow(/porthole/);
  expect(() => run({ part: bar(plateLoop(400, 10, 1)) })).toThrow(/sığmıyor/);
  expect(() => run({ part: bar(plateLoop(40, 0.4, 0)) })).toThrow(/0,6/);
  const deep = cornered([
    [-6, 0, 0.5],
    [6, 0, 0.5],
    [6, 50, 0.5],
    [4, 50, 0.5],
    [4, 3, 0.5],
    [-4, 3, 0.5],
    [-4, 50, 0.5],
    [-6, 50, 0.5],
  ]);
  expect(run({ part: bar(deep) }).warn.join()).toMatch(/dil/i);
});
test("the die is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({
    one: {},
    two: { n: "2" },
    four: { n: "4", part: bar(circleLoop([0, 0], 16)) },
    flat: { hp: 0, part: bar(cornered(TEE)) },
  })) {
    let n = 0;
    const e = { id: "h1", kind: "extrusion", name: "K", v: { ...fresh("extrusion"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    expect([k, /NaN|undefined|:null/.test(JSON.stringify([w.doc.features, w.doc.parts]))]).toEqual([k, false]);
    const names = JSON.stringify([w.doc.features, w.doc.parts]);
    for (const x of ["Kalıp bileziği", "Destek plakası", "Yastık", "Profil açıklığı", "Kama yuvası"])
      expect(names).toContain(x);
    expect(names.includes("Besleme cebi")).toBe(k !== "flat");
  }
});
