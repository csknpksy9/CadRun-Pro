import { HUBSAMPLE } from "./forge";
import { RINGSAMPLE, stiffness } from "./pierce";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const run = (v = {}) => solve("pierce", { ...fresh("pierce"), ...v }, (q) => material(newDoc(), q));
const ring = (r, x = 0) =>
  Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
const two = (r, x) => ({
  ...RINGSAMPLE,
  outline: [RINGSAMPLE.outline[0], ring(r, -x), ring(r, x)],
  under: [1.1, 1.1],
});

test("the force follows the rims of the holes, the web and the strength at that temperature", () => {
  const o = run();
  const t = o.out.tf + 0.5; // under 1 kg
  expect(o.out.F).toBeCloseTo(1.65 * 2 * Math.PI * 16 * 1.012 * t * 77, 3);
  expect(o.out.press * 1000).toBeGreaterThanOrEqual(1.25 * o.out.F);
  expect(run({ heat: "cold" }).out.F / o.out.F).toBeCloseTo(700 / 77 / 1.012, 6);
  expect(run({ part: two(8, 22) }).out.F / o.out.F).toBeCloseTo(1, 2); // twice half the rim
});
test("the punch gives the hole its size and the plate lets the slug through", () => {
  const [h] = run().out.holes;
  expect(h.d).toBeCloseTo(2 * (16 * 1.012 - 0.2), 3);
  expect(h.pass[0].r).toBeCloseTo((16 + 1.1) * 1.012 + 0.5, 3);
});
test("the stiffness of a section does not depend on where it lies or how it is turned", () => {
  const box = [
    [0, 0],
    [30, 0],
    [30, 10],
    [0, 10],
  ];
  const turned = box.map(([x, y]) => [7 + 0.6 * x - 0.8 * y, -40 + 0.8 * x + 0.6 * y]);
  expect(stiffness(box)).toBeCloseTo(2500, 6);
  expect(stiffness(turned)).toBeCloseTo(2500, 6);
  expect(stiffness([...box].reverse())).toBeCloseTo(2500, 6);
});
test("what cannot be pierced is refused with a reason", () => {
  expect(() => run({ part: HUBSAMPLE })).toThrow(/delik yok/);
  expect(() => run({ part: { ...RINGSAMPLE, under: undefined } })).toThrow(/yeniden okuyun/);
  expect(() => run({ part: two(8, 10) })).toThrow(/birbirine çok yakın/);
  expect(() => run({ part: two(8, 33) })).toThrow(/4 mm'den dar/);
  expect(() => run({ part: two(2.5, 20), heat: "cold" })).toThrow(/Zımba/);
  expect(run({ metal: "42", heat: "cold" }).warn.join()).toMatch(/çatlayabilir/);
});
test("the die is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({ ring: {}, two: { part: two(8, 22) }, cold: { heat: "cold", metal: "16" } })) {
    let n = 0;
    const e = { id: "h1", kind: "pierce", name: "K", v: { ...fresh("pierce"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const w = withProject(d, e, projectFor(d, e), (x) => `${x}${++n}`);
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    const names = w.doc.features.map((f) => f.name).join("|");
    for (const what of ["Taşıyıcı plaka", "Delme zımbası", "Zar", "Sıyırıcı", "Zımba plakası", "Basınç plakası"])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    const { out: o } = run(v);
    expect(o.Hs).toBeGreaterThan(o.size[5] - o.size[4]); // the forging goes in below the stripper
    expect(o.zt + o.Hs + o.Ts).toBeLessThan(o.zu); // and the punch plate stops above it
    expect(o.tip).toBeLessThan(o.zp + o.zf); // the web is pushed right through
  }
});
