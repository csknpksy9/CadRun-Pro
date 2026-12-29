import { circleLoop, plateLoop, points, within } from "./dieshape";
import { BOXSAMPLE, bridgeFor, bridgesOf, chamberAt } from "./porthole";
import { cornered, fits, sampled } from "./extrusion";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const bar = (...loops) => ({ name: "P", bar: true, bends: 0, loops });
const tube = (d, t) => bar(circleLoop([0, 0], d), circleLoop([0, 0], d - 2 * t));
const run = (v = {}) => solve("porthole", { ...fresh("porthole"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
const cell = (x0, x1) =>
  cornered([
    [x0, -18, 0.5],
    [x1, -18, 0.5],
    [x1, 18, 0.5],
    [x0, 18, 0.5],
  ]);
const TWIN = bar(plateLoop(100, 40, 1), cell(-48, -1), cell(1, 48));

test("the wall is measured between outside and hollow", () => {
  const r = run({ part: tube(40, 2) });
  expect(row(r, "Et kalınlığı")[1]).toBe("2-2");
  expect(row(r, "Profil")[1]).toBeCloseTo((Math.PI / 4) * (40 ** 2 - 36 ** 2) * 2.7e-3, 3);
  const [a, b] = tube(40, 2).loops.map(sampled);
  const t = fits([...a.S, ...b.S.map((s) => ({ ...s, u: s.u.map((x) => -x) }))]);
  for (const x of t) expect(Math.abs(x - 2)).toBeLessThan(0.05);
});
test("bridges carry the pressure and stand where the shape asks for them", () => {
  const h = bridgeFor(100, 400, 650);
  expect(h).toBeCloseTo(100 * Math.sqrt(400 / 1300), 6); // bending rules
  expect(bridgeFor(100, 900, 650)).toBeCloseTo((900 * 100) / (2 * (650 / Math.sqrt(3))), 6); // shear rules
  expect(bridgesOf(60, 60, 4)).toEqual([45, 135, 225, 315]);
  expect(bridgesOf(200, 20, 6)).toEqual([30, 90, 150, 210, 270, 330]);
  expect(bridgesOf(40, 40, 3)).toEqual([90, 210, 330]);
  expect([107, 184, 210, 262, 315].map(chamberAt)).toEqual([12, 15, 20, 25, 30]);
});
test("press, ratio, ports and force go together", () => {
  for (const part of [BOXSAMPLE, tube(40, 2), tube(80, 5), TWIN]) {
    const r = run({ part });
    expect([part.name, r.warn]).toEqual([part.name, []]);
    expect(r.rows.filter((c) => c[3] === false)).toEqual([]);
    const { out: o } = r;
    expect(o.K).toBeGreaterThanOrEqual(8);
    expect(2 * o.Ro).toBeLessThanOrEqual(0.9 * o.Dc + 1e-6);
    for (const p of points(o.loop, 6)) expect(Math.hypot(...p)).toBeLessThan(o.Ro);
    for (const c of [...o.screws, ...o.pins]) {
      expect(Math.hypot(...c) - o.Ro).toBeGreaterThan(o.M / 2 + 1);
      expect(o.D / 2 - Math.hypot(...c)).toBeGreaterThan(o.M / 2 + 1);
    }
  }
});
test("under a bridge the bearing is about half as long as under a port", () => {
  const { out: o } = run({ part: tube(60, 3), nb: "4" });
  const near = (a) => {
    const [x, y] = [30 * Math.cos((a * Math.PI) / 180), 30 * Math.sin((a * Math.PI) / 180)];
    return o.runs.reduce((p, q) =>
      Math.hypot(q.at[0] - x, q.at[1] - y) < Math.hypot(p.at[0] - x, p.at[1] - y) ? q : p,
    ).b;
  };
  expect(near(0) / near(45)).toBeGreaterThan(1.6);
  expect(near(0) / near(45)).toBeLessThan(2.4);
});
test("what this die cannot make is said", () => {
  expect(() => run({ part: bar(circleLoop([0, 0], 20)) })).toThrow(/EKSTRUZYONKALIBI/);
  expect(() => run({ part: tube(12, 4.5) })).toThrow(/5 mm/);
  expect(() => run({ part: tube(300, 5) })).toThrow(/sığmıyor/);
  expect(() => run({ part: tube(40, 0.5) })).toThrow(/0,8/);
  expect(run({ metal: "7075" }).warn.join()).toMatch(/birleşmez/);
  expect(run({ part: tube(12, 1) }).warn.join()).toMatch(/oran/);
});
test("the die is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({ box: {}, tube: { part: tube(40, 2) }, twin: { part: TWIN, metal: "6082" } })) {
    let n = 0;
    const e = { id: "h1", kind: "porthole", name: "K", v: { ...fresh("porthole"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const w = withProject(d, e, projectFor(d, e), (x) => `${x}${++n}`);
    const all = JSON.stringify([w.doc.features, w.doc.parts]);
    expect([k, /NaN|undefined|:null/.test(all)]).toEqual([k, false]);
    for (const x of ["Üst kalıp", "Alt kalıp", "Destek plakası", "Kalıp bileziği", "Kaynak odası", "Köprü 3", "Maça"])
      expect(all).toContain(x);
    expect(all.includes("Maça 2")).toBe(k === "twin");
    const { out: o } = run(v);
    for (const l of o.cores)
      for (const p of points(l, 8))
        expect(
          within(
            p.map((x) => 0.999 * x),
            points(o.loop, 4),
          ),
        ).toBe(true);
  }
});
