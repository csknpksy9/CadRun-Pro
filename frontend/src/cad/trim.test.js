import { HUBSAMPLE, areaOf } from "./forge";
import { playAt, shifted, smooth } from "./trim";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";
import { points, toEdge } from "./dieshape";

const run = (v = {}) => solve("trim", { ...fresh("trim"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
// a head Ø60 with a stem 24 wide, read in steps of 8°
const [half, r] = [12, 30];
const from = Math.asin(half / r);
const HEAD = Array.from({ length: 41 }, (_, i) => from + ((2 * Math.PI - 2 * from) * i) / 40).map((a) => [
  r * Math.cos(a),
  r * Math.sin(a),
]);
const KEY = [...HEAD, [100, -half], [100, half]];
const LEVER = {
  ...HUBSAMPLE,
  name: "Kol",
  prof: null,
  brep: "x",
  box: [-30, -30, -10, 100, 30, 10],
  outline: [KEY],
  proj: areaOf(KEY),
  V: 16 * areaOf(KEY),
};

test("the force follows the rim, the thickness of the flash and the strength at that temperature", () => {
  const o = run();
  const t = o.out.tf + 0.5; // under 1 kg
  const L = 2 * Math.PI * 40 * 1.012;
  expect(o.out.F).toBeCloseTo(1.65 * L * t * 77, 3);
  expect(o.out.press * 1000).toBeGreaterThanOrEqual(1.25 * o.out.F);
  expect(run({ heat: "cold" }).out.F / o.out.F).toBeCloseTo(700 / 77 / 1.012, 6);
  expect([3, 8.5, 18, 22, 28, 60].map(playAt)).toEqual([0.3, 0.5, 0.8, 1, 1.2, 1.5]);
});
test("arcs are found in an outline of many points and stay round when it is shifted", () => {
  expect(smooth(KEY).filter((c) => c.t === "arc").length).toBeLessThanOrEqual(2);
  for (const d of [-3, -1, 0.5, 2, 30]) {
    const l = shifted(KEY, d);
    expect([d, l.length < 14]).toEqual([d, true]);
    const fine = points(smooth(KEY), 1);
    for (const q of points(l, 5)) expect(Math.abs(toEdge(q, fine) - Math.abs(d))).toBeLessThan(0.04);
  }
});
test("a straight side between two arcs stays straight", () => {
  const arc = (x, from) =>
    Array.from({ length: 13 }, (_, i) => from + (i * Math.PI) / 12).map((a) => [
      x + 11 * Math.cos(a),
      11 * Math.sin(a),
    ]);
  const SLOT = [...arc(14, -Math.PI / 2), ...arc(-14, Math.PI / 2)];
  for (const d of [-0.2, 0, 1, 2.8, 3.3, 6]) {
    const l = shifted(SLOT, d);
    const Y = points(l, 2).map((c) => Math.abs(c[1]));
    expect([d, Math.max(...Y) < 11 + d + 0.02]).toEqual([d, true]);
  }
});
test("a light part of plain steel is trimmed cold, a tough one is not", () => {
  const small = { ...HUBSAMPLE, V: 40000 };
  expect(run({ part: small }).out.cold).toBe(true);
  expect(run({ part: small, metal: "42" }).out.cold).toBe(false);
  expect(run({ part: small, metal: "42", heat: "cold" }).warn.join()).toMatch(/çatlayabilir/);
});
test("what the die does not do is said", () => {
  const hole = Array.from({ length: 24 }, (_, i) => [
    8 * Math.cos((i * Math.PI) / 12),
    8 * Math.sin((i * Math.PI) / 12),
  ]);
  const o = run({ part: { ...HUBSAMPLE, outline: [...HUBSAMPLE.outline, hole] } });
  expect(o.warn.join()).toMatch(/1 delik/);
  expect(o.out.holes[0][0].r).toBeCloseTo(8 * 1.012 + 1.5, 3);
  expect(() => run({ play: 9 })).toThrow(/çapak kalınlığından/);
});
test("the die is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({ hub: {}, lever: { part: LEVER }, cold: { heat: "cold", metal: "16" } })) {
    let n = 0;
    const e = { id: "h1", kind: "trim", name: "K", v: { ...fresh("trim"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    const names = w.doc.features.map((f) => f.name).join("|");
    for (const what of ["Kesme zımbası", "Kesme plakası", "Sıyırıcı", "Çapak", "Üst pabuç", "Kılavuz burç"])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    const { out: o } = run(v);
    expect(o.inset).toBeGreaterThanOrEqual(o.play);
    const flash = points(o.flash, 5);
    for (const [x] of o.legs) for (const c of flash) expect(Math.abs(x) - o.ds / 2).toBeGreaterThan(Math.abs(c[0])); // the way in stays free
    expect(o.Hs).toBeGreaterThan(o.size[5] - o.zf);
    for (const c of o.legs) for (const h of o.hold) expect(Math.hypot(c[0] - h[0], c[1] - h[1])).toBeGreaterThan(o.M);
  }
});
