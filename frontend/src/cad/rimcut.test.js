import { BOWLSAMPLE, BROW, FOOT, springs, spread } from "./rimcut";
import { rimCut } from "./rimcutmodel";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";
import { box4 } from "./machparts";
import { boxOfPts, points, toEdge, within } from "./dieshape";

const run = (v = {}) => solve("rimcut", { ...fresh("rimcut"), ...v }, (q) => material(newDoc(), q));
const size = (l) => {
  const b = boxOfPts(points(l, 2));
  return [b[2] - b[0], b[3] - b[1]];
};
const TRAY = {
  ...BOWLSAMPLE,
  name: "Tepsi",
  prof: null,
  brep: "x",
  S: 1.5,
  depth: 20,
  outline: box4(-20, -35, 140, 65),
  wells: [box4(5, -10, 115, 40)],
};

test("the force is the length of the cut edge times thickness and shear strength", () => {
  const o = run({ part: TRAY, mat: "", Rm: 400 }).out;
  expect(o.F).toBeCloseTo(520 * 1.5 * 0.8 * 400, 3);
  expect(o.press * 1000).toBeGreaterThanOrEqual(1.5 * o.F);
});
test("ring, punch, ejector and stripper follow the outline with their plays", () => {
  const o = run().out;
  const [d] = o.size;
  expect(size(o.die)[0]).toBeCloseTo(d - o.es, 2);
  expect(size(o.blade)[0]).toBeCloseTo(d - o.es - 2 * o.Sp, 2);
  expect(size(o.nose)[0]).toBeLessThan(size(o.die)[0]);
  expect(size(o.open)[0]).toBeGreaterThan(size(o.blade)[0]);
  expect(size(o.blank)[0]).toBeCloseTo(d + 2 * o.w, 2);
  expect(size(o.shelf)[0]).toBeGreaterThan(size(o.brow)[0]);
  expect(size(o.brow)[0] - size(o.nose)[0]).toBeGreaterThan(2 * BROW - 0.01);
  expect(size(o.bed)[0]).toBeGreaterThan(size(o.foot)[0]);
});
test("the springs fill exactly the room between the plates and lie clear of the punch", () => {
  for (const part of [BOWLSAMPLE, TRAY]) {
    const o = run({ part }).out;
    const { z, pad, kick } = o;
    // stripper springs: from the holder, over the blocks, to the stripper
    expect(z.strip - o.t1 - o.a1 - o.riser).toBeCloseTo(pad.len, 3);
    expect(o.riser === 0 || o.riser >= 6).toBe(true); // no paper thin blocks
    // open, the stripper stands above the punch
    expect(z.strip + o.ts + o.way).toBeGreaterThan(z.punch);
    expect(pad.pre + o.way).toBeLessThanOrEqual(0.4 * pad.L0);
    expect(kick.pre + o.way).toBeLessThanOrEqual(0.4 * kick.L0);
    const cut = points(o.foot, 2);
    for (const c of pad.spots) {
      expect(within(c, cut)).toBe(false);
      expect(toEdge(c, points(o.blade, 2))).toBeGreaterThan(pad.D / 2);
    }
    const nose = points(o.nose, 2);
    for (const c of kick.kicks) expect(within(c, nose) && toEdge(c, nose) >= kick.D / 2).toBe(true);
    // the bowl has solid steel under it
    expect(o.hp - part.depth).toBeGreaterThan(FOOT);
  }
});
test("few springs suffice inside the ring, around the punch there are at least four", () => {
  expect(springs(200, 5, () => 9, 63, true).n).toBe(1);
  expect(springs(200, 5, () => 9, 63).n).toBeGreaterThanOrEqual(4);
  expect(springs(1e9, 5, () => 9)).toBe(null);
  const [m] = spread(box4(0, 0, 60, 60), 1, 5, 5);
  expect(Math.hypot(m[0] - 30, m[1] - 30)).toBeLessThan(1);
});
test("a scrap ring too narrow and a rim too narrow for the punch are told", () => {
  expect(run({ w: 1 }).warn.join(" ")).toMatch(/dar halka/);
  expect(run({ part: { ...TRAY, wells: [box4(-18, -33, 138, 63)] } }).warn.join(" ")).toMatch(/çakı çatlayabilir/);
  expect(() => run({ part: null })).toThrow(/modelden okuyun/);
  expect(() => run({ part: { ...TRAY, depth: 200 } })).toThrow(/çok derin/);
});
test("the die is built with every part once in the parts list and dimensioned openings", () => {
  const e = { id: "h1", kind: "rimcut", name: "Kalıp", v: fresh("rimcut"), at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  let n = 0;
  const w = withProject(d, e, projectFor(d, e), (x) => `${x}${++n}`);
  const names = Object.values(w.doc.parts).map((p) => p.name);
  for (const s of ["Alt çakı", "Dişi halka", "Sıyırıcı plaka", "İtici", "Çakı tutucu plaka", "Yay yuvası plakası"])
    expect(names.filter((q) => q === s)).toHaveLength(1);
  expect(rimCut(run().out).asm.table[1][1]).toMatch(/kN/);
});
