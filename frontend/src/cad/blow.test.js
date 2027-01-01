import { BLOW, BLOWS, BOTTLE, RESINS } from "./blow";
import { blow } from "./blowmodel";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const run = (v = {}) => solve("blow", { ...fresh("blow"), ...v }, (q) => material(newDoc(), q));
const passes = (r) => r.rows.every((c) => c[3]?.ok !== false);
const CASES = {
  one: {},
  two: { n: "2" },
  wide: { dp: 30 },
  steel: { plastic: "PVC", steel: "st", n: "2" },
  thick: { plastic: "PP", s: 2 },
};

test("the sample bottle is described as the reading describes a part", () => {
  expect(BOTTLE.hold / 1000).toBeGreaterThan(300);
  expect(BOTTLE.hold / 1000).toBeLessThan(420); // less than its full cylinder
  expect(BOTTLE.V / BOTTLE.A).toBeCloseTo(BOTTLE.s, 1);
  for (const r of BOTTLE.rows) expect(r).toHaveLength(7);
});
test("parison, pinching and air follow their formulas", () => {
  const { out: o } = run();
  const k = 1 + RESINS.HDPE.sh / 100;
  expect(o.k).toBeCloseTo(k, 9);
  expect(o.inside).toBe(true);
  expect(o.tp).toBeCloseTo((o.s * 60 * k) / o.dp, 2); // the wall of the widest ring, drawn back to the parison
  expect(o.deep).toBeCloseTo(0.9 * o.tp, 6);
  const pinch = (v) => run(v).rows.find((c) => c[0] === "Sıkma kuvveti")[1];
  expect(pinch({ n: "2" })).toBeCloseTo(2 * pinch(), 9);
  // the larger of both forces counts: with high air pressure it is the air
  const air = run({ P: 15, n: "2" });
  const force = (1.5 * BOTTLE.proj * k * k * 2 * 1.2) / 1000;
  expect(air.out.press).toBeGreaterThanOrEqual(force);
  expect(run({ s: 2 }).out.cycle).toBeGreaterThan(run().out.cycle);
});
test("a thick wall gets a wider parison by itself", () => {
  const { out: o } = run({ plastic: "PP", s: 2 });
  expect(o.dp).toBeGreaterThan(run().out.dp);
  expect(o.tp).toBeLessThan(o.dp / 4);
});
test("a parison wider than the mouth is pinched at the shoulder too", () => {
  expect(run().out.pockets).toHaveLength(1);
  const { out: o } = run({ dp: 30 });
  expect([o.inside, o.pockets.length]).toEqual([false, 2]);
  expect(o.pockets[1][3]).toBeGreaterThan(o.H);
});
test("the blocks hold the bottle, its cooling and the screws", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const r = run(v);
    const o = r.out;
    expect([k, passes(r)]).toEqual([k, true]);
    expect([k, o.yb < o.yn && o.yn < o.H]).toEqual([k, true]);
    const half = 30 * o.k;
    for (const c of Object.values(o.lines).flat())
      expect([k, c.z + o.d / 2 < o.T - 2 * BLOW.M, c.y > o.base && c.y < o.H]).toEqual([k, true, true]);
    for (const c of o.lines.body) expect([k, c.z - o.d / 2 > half + 8]).toEqual([k, true]); // enough metal behind the cavity
    expect([k, o.W / 2 >= Math.max(...o.cav) + half + 30]).toEqual([k, true]);
  }
});
test("what cannot be built is said", () => {
  expect(() => run({ land: 5 })).toThrow(/Kesme kenarı/);
  expect(() => run({ dp: 70 })).toThrow(/geniş/);
  expect(() => run({ P: 40 })).toThrow(/Üfleme/);
  const low = { ...BOTTLE, rows: BOTTLE.rows.map((r) => [r[0] * 0.4, ...r.slice(1)]), box: [-30, 0, -30, 30, 60, 30] };
  expect(() => run({ part: low })).toThrow(/çok kısa/);
  expect(run({ part: { ...BOTTLE, stuck: 0.05 } }).warn.join()).toMatch(/ters/);
});
test("the mould is complete and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "blow", name: "K", v: { ...fresh("blow"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    for (const what of [
      "Dip bloğu, sütunlu yarım",
      "Dip bloğu, burçlu yarım",
      "Gövde bloğu",
      "Boyun bloğu",
      "Arka plaka",
      "Çakı plakası",
      "Üfleme pimi",
      "Kılavuz sütun",
      "Kılavuz burç",
      "Cıvata M10",
      "Pim Ø10",
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
  }
  const q = blow(run({ n: "2" }).out);
  expect(q.parts.find((p) => p.key === "blowpin")).toBeTruthy();
  expect(BLOWS.blow.group).toBe("kalip");
});
test("a parison for a handle is wide enough to cover it and moves towards it", () => {
  const rows = BOTTLE.rows.map((r) => (r[0] > 40 && r[0] < 100 ? [r[0], -55, ...r.slice(2)] : r));
  const jug = { ...BOTTLE, box: [-55, 0, -30, 30, 150, 30], rows, holes: [[-46, 50, -31, 90, 100]] };
  const [plain, r] = [run(), run({ part: jug })];
  const o = r.out;
  expect(o.dp).toBeGreaterThan(plain.out.dp);
  expect(o.off).toBeLessThan(0);
  const half = ((Math.PI * o.dp) / 2 + o.tp) / 2;
  expect(o.off - half).toBeLessThan(-55 * o.k);
  expect(o.off + half).toBeGreaterThan(o.neck / 2);
  for (const c of o.pockets) expect((c[0] + c[2]) / 2).toBeCloseTo(o.off, 6);
  expect(o.press).toBeGreaterThan(plain.out.press);
  const other = run({
    part: { ...jug, rows: rows.map((q) => [q[0], -q[2], -q[1], ...q.slice(3)]), holes: [[31, 50, 46, 90, 100]] },
  });
  expect(other.out.off).toBeCloseTo(-o.off, 6);
  expect(() => run({ part: jug, dp: 30 })).toThrow(/örtmüyor/);
  expect(run({ part: { ...jug, holes: [[-46, 50, -44, 90, 84]] } }).warn.join()).toMatch(/çok dar/);
});
