import { fresh } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { newDoc } from "./store";
import { CUPSAMPLE, FORMERS, scattered, ventTime } from "./thermoform";

const run = (v) => FORMERS.thermoform.run({ ...fresh("thermoform"), ...v });
const row = (r, n) => r.rows.find((x) => x[0] === n);

test("places are spread as far from one another as asked, and from those already there", () => {
  const L = Array.from({ length: 400 }, (_, i) => [i % 20, Math.floor(i / 20), 0]);
  const A = scattered(L, 6);
  const B = scattered(L, 4, A);
  const all = [...A, ...B];
  for (const [i, p] of A.entries())
    for (const q of A.slice(i + 1)) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThanOrEqual(6);
  for (const p of L) expect(Math.min(...all.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))).toBeLessThan(4);
  expect(scattered([], 5)).toEqual([]);
});
test("air leaves faster through more holes", () => {
  expect(ventTime(1e6, 20)).toBeCloseTo((1.609 * 1e-3) / (0.6 * 198.5 * 20e-6), 6);
  expect(ventTime(1e6, 40)).toBeCloseTo(ventTime(1e6, 20) / 2, 9);
});
test("the sheet is as much thicker as its surface grows", () => {
  const r = run();
  const R = row(r, "Yüzey büyümesi")[1];
  expect(R).toBeGreaterThan(1.5);
  expect(r.out.t0).toBeGreaterThanOrEqual(CUPSAMPLE.s * R - 0.05);
  expect(r.out.mean * R).toBeCloseTo(r.out.t0, 9);
  expect(row(run({ t0: 2 }), "Ortalama duvar")[3]).toBe(false);
});
test("a deep cup gets a plug, a shallow one only when it is asked for", () => {
  expect(run().out.pushers).toHaveLength(0);
  const [c] = run({ plug: "yes" }).out.pushers;
  expect(c.k * c.size[0]).toBeLessThanOrEqual(82.2 * 1.006 - 12 + 1e-6);
  const P = CUPSAMPLE.female.pockets[0];
  const part = {
    ...CUPSAMPLE,
    female: { ...CUPSAMPLE.female, pockets: [{ ...P, depth: 80 }], box: [-60, -60, -80, 60, 60, 2] },
  };
  expect(run({ part }).out.pushers).toHaveLength(1);
  expect(run({ part, plug: "no" }).warn.join()).toMatch(/takoz/);
  expect(run({ part, tool: "male" }).out.pushers).toHaveLength(0);
});
test("vents, water and columns keep apart", () => {
  for (const v of [{}, { tool: "male" }, { n: "3" }]) {
    const { out: o } = run(v);
    for (const c of o.vents) for (const y of o.ways) expect(Math.abs(c[1] - y)).toBeGreaterThan(o.d / 2 + 3);
    for (const c of o.vents)
      for (let i = 0; i < o.n; i++)
        for (const e of o.islands)
          expect(Math.hypot(c[0] - e[0], c[1] + i * o.pitch - o.middle - e[1])).toBeGreaterThan(15.5);
    expect(o.H + o.zc - o.d / 2).toBeGreaterThanOrEqual(18); // the screws from below end under the water
    expect(o.b).toBeCloseTo(o.n * o.pitch + 2 * o.wing, 6);
  }
});
test("what cannot be formed is said", () => {
  expect(() => run({ part: { ...CUPSAMPLE, side: 1 } })).toThrow(/Yan delik/);
  expect(() => run({ part: { ...CUPSAMPLE, female: { ...CUPSAMPLE.female, pockets: [] } } })).toThrow(/boşluk/);
  expect(run({ part: { ...CUPSAMPLE, female: { ...CUPSAMPLE.female, steep: 0.5 } } }).warn.join()).toMatch(/eğim/);
});
test("the tool is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({ female: {}, male: { tool: "male" }, many: { n: "3", plug: "yes" } })) {
    let n = 0;
    const e = { id: "h1", kind: "thermoform", name: "K", v: { ...fresh("thermoform"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined|:null/.test(JSON.stringify([w.doc.features, w.doc.parts]))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    for (const what of [
      k === "male" ? "Erkek kalıp" : "Dişi kalıp",
      "Vakum kutusu",
      "Silikon conta",
      "Levha çerçevesi",
      "levhasıyla",
      "Vakum hortumu",
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    expect(names.includes("Takoz plakası")).toBe(k === "many");
  }
});
