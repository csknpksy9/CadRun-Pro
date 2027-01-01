import { FORGES, HUBSAMPLE, circular, flashOf, grown, pressureOf, wallAt } from "./forge";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { toEdge } from "./dieshape";
import { newDoc } from "./store";

const run = (v = {}) => solve("forge", { ...fresh("forge"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
// a flat bar 160 × 36 × 20 with a thicker head
const BAR = {
  ...HUBSAMPLE,
  name: "Kol",
  prof: null,
  brep: "x",
  box: [-80, -18, -10, 80, 18, 10],
  V: 100000,
  proj: 5760,
  outline: [
    [
      [-80, -18],
      [80, -18],
      [80, 18],
      [-80, 18],
    ],
  ],
  spread: { way: "x", step: 16, A: [720, 720, 500, 500, 500, 500, 500, 500, 720, 720] },
};

test("flash, walls and pressure follow the published values", () => {
  const { t, w } = flashOf(1); // 1.13 + 0.89 − 0.017
  expect(t).toBeCloseTo(2.003, 3);
  expect(w / t).toBeCloseTo(3 + 1.2 * Math.exp(-1.09), 9);
  expect([wallAt(3), wallAt(25), wallAt(51.5), wallAt(160)]).toEqual([12, 40, 68, 160]);
  expect(pressureOf(true, 1)).toBeCloseTo(347.2, 1);
  expect(pressureOf(false, 1)).toBeGreaterThan(pressureOf(true, 1));
});
test("an outline grows by the same distance everywhere, also into a corner", () => {
  const L = [
    [0, 0],
    [60, 0],
    [60, 20],
    [20, 20],
    [20, 60],
    [0, 60],
  ];
  for (const d of [5, 12, 30])
    for (const P of [grown(L, d), grown([...L].reverse(), d)]) {
      expect(P.length).toBeGreaterThan(6);
      for (const q of P) expect(Math.abs(toEdge(q, L) - d)).toBeLessThan(0.04 * d);
    }
  expect(circular(L)).toBeNull();
  expect(circular(HUBSAMPLE.outline[0]).r).toBeCloseTo(40, 6);
});
test("force, press and stock belong together", () => {
  const r = run();
  const F = r.out.F;
  expect(r.out.press * 1000).toBeGreaterThanOrEqual(1.25 * F);
  expect(F).toBeGreaterThan(300 * HUBSAMPLE.proj);
  const { d, L } = r.out.stock;
  const kg = (((Math.PI * d * d) / 4) * L * 7.85) / 1e6;
  expect(kg).toBeGreaterThan(row(r, "Parça")[1] * 1.1); // flash and scale come on top
  expect(L / d).toBeLessThanOrEqual(2.5);
  expect(row(run({ metal: "1.4301" }), "Dövme kuvveti")[1]).toBeGreaterThan(1.3 * row(r, "Dövme kuvveti")[1]);
});
test("a long part lies in the die and is told when its metal must be spread first", () => {
  const r = run({ part: BAR });
  expect(row(r, "Takoz")[2]).toMatch(/yatık/);
  expect(row(r, "Kesit değişimi")[1]).toBeGreaterThan(1);
  const heavy = {
    ...BAR,
    V: 80000,
    spread: { ...BAR.spread, A: [1400, 1400, 300, 300, 300, 300, 300, 300, 300, 300] },
  };
  expect(run({ part: heavy }).warn.join()).toMatch(/haddeleyerek/);
});
test("what cannot be forged is said", () => {
  expect(() => run({ part: { ...HUBSAMPLE, side: 1 } })).toThrow(/Yan delik/);
  expect(() => run({ part: { ...HUBSAMPLE, V: 1e7 } })).toThrow(/45 kg/);
  expect(run({ part: { ...HUBSAMPLE, steep: 0.4 } }).warn.join()).toMatch(/eğimsiz/);
  expect(FORGES.forge.group).toBe("kalip");
});
test("the die is complete, the blocks do not touch and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({
    hub: {},
    bar: { part: BAR, metal: "6082" },
    plain: { eject: "no" },
    block: { stage: "block" },
    rolled: { part: BAR, stage: "bar" },
  })) {
    let n = 0;
    const e = { id: "h1", kind: "forge", name: "K", v: { ...fresh("forge"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    for (const what of ["Üst kalıp lokması", "Alt kalıp lokması", "Alt pabuç", "Kılavuz sütun"])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    expect(/çapağıyla|ön dövülmüş|ön şekil/.test(names)).toBe(true);
    expect(names.includes("İtici Ø")).toBe(!["plain", "rolled"].includes(k));
    const { out: o } = run(v);
    expect(o.slab.h).toBe(o.tf);
    expect(o.a / 2).toBeGreaterThan((o.part.box[3] - o.part.box[0]) / 2 + o.wf + o.wg);
    for (const [x, y] of o.bolts) {
      expect(Math.abs(y)).toBeGreaterThan(15); // the holes to the table keep apart from one another and from the bushes
      for (const c of o.posts) expect(Math.hypot(x - c[0], y - c[1])).toBeGreaterThan(o.db / 2 + 14);
    }
    for (const [x] of o.posts) expect(Math.abs(x) - o.db / 2).toBeGreaterThan(o.a / 2);
  }
});
test("the blocker is narrower and higher, and its die keeps the stock of the finisher", () => {
  const [last, r] = [run(), run({ stage: "block" })];
  const { early, part, stock, tf } = r.out;
  expect(stock).toEqual(last.out.stock);
  expect(tf).toBeCloseTo(1.5 * last.out.tf, 0);
  const [a, b] = [HUBSAMPLE.box, part.box];
  for (const i of [0, 1]) {
    expect((a[i + 3] - a[i] - b[i + 3] + b[i]) / 2).toBeGreaterThanOrEqual(0.5);
    expect((a[i + 3] - a[i] - b[i + 3] + b[i]) / 2).toBeLessThanOrEqual(1);
  }
  expect(early.k[2]).toBeGreaterThan(1);
  expect(early.k[2]).toBeLessThanOrEqual(1.15);
  expect(part.V).toBeGreaterThan(HUBSAMPLE.V);
  expect(part.V).toBeLessThan(HUBSAMPLE.V + last.out.Vf); // what is left becomes flash
  expect(r.rows.some((c) => c[0] === "Çapak")).toBe(false);
});
test("the rolled bar has the metal where the forging needs it, along X and along Y", () => {
  const uneven = {
    ...BAR,
    V: 110080,
    spread: { ...BAR.spread, A: [1000, 1000, 1000, 500, 500, 500, 500, 500, 500, 880] },
  };
  const swap = (P) => P.map(([x, y]) => [y, x]).reverse();
  const turned = {
    ...uneven,
    box: [-18, -80, -10, 18, 80, 10],
    outline: uneven.outline.map(swap),
    spread: { ...uneven.spread, way: "y" },
  };
  const last = run({ part: uneven }).out;
  for (const part of [uneven, turned]) {
    const o = run({ part, stage: "bar" }).out;
    const { prof, along } = o.part.bar;
    expect(along).toBe(part === uneven ? 0 : 1);
    const at = (x) => Math.max(...prof.filter((q) => Math.abs(q[0] - x) < 30).map((q) => q[1]));
    expect(at(-50)).toBeGreaterThan(at(20));
    expect(Math.max(...prof.map((q) => q[1]))).toBeLessThanOrEqual(o.stock.d / 2 + 0.01);
    expect(Math.abs(o.part.V / (uneven.V + last.Vf) - 1)).toBeLessThan(0.12);
    expect(o.eject).toBeNull();
    for (let i = 1; i < prof.length; i++) expect(prof[i][0]).toBeGreaterThan(prof[i - 1][0]);
  }
  expect(() => run({ stage: "bar" })).toThrow(/2,2 katını/);
});
