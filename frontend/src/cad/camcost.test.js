import { byQty, compared, estimate, ratesOf, toCsv } from "./costing";
import { cutClass } from "./cam";
import { lifeAt, planned, wearOf } from "./camcost";

const block = { ids: ["b"], src: "b", n: 1, V: 240000, A: 24800, box: [100, 60, 40], holes: [], ways: 3 };
const flat = { id: "t1", n: 1, k: "flat", d: 10, z: 3, l: 30, mat: "carb" }, drill = { id: "t2", n: 2, k: "drill", d: 10, l: 60, mat: "hss" }, tod = { id: "t3", n: 3, k: "tod", ang: 80, rc: 0.8, mat: "carb" }, off = { id: "t4", n: 4, k: "cutoff", w: 3, mat: "carb" };
const op = (id, k, tool, o) => ({ id, k, tool, ...o });
const mill = { id: "s1", name: "Bağlama 1", kind: "mill", stock: { k: "box" }, ops: [op("a", "rough", "t1"), op("b", "contour", "t1"), op("c", "drill", "t2"), op("x", "face", "t1", { off: 1 })] };
const res = { s1: { box: [0, 0, 0, 104, 64, 41], part: [2, 2, 0, 102, 62, 40], ops: { a: { time: 10, feed: 9 }, b: { time: 3, feed: 3 }, c: { time: 2, feed: 1 } } } };
const doc = (cam, cost) => ({ features: [], mats: { b: "Çelik" }, cost: { ...cost, rates: { over: 0, ...cost?.rates } }, cam: { mat: "Çelik", mach: {}, tools: [flat, drill, tod, off], ...cam } });
const one = doc({ setups: [mill] });

test("the times of the plan, tool changes, loading and stock", () => {
  const e = estimate(one, [block], res), r = e.rows[0];
  expect(r.how).toBe("cam");
  expect(r.ops.map((o) => o.time)).toEqual([10, 3, 2]); // what is switched off costs nothing
  expect(r.ops.map((o) => Math.round(o.change * 60))).toEqual([8, 0, 8]); // back to the first tool for the next part
  expect(r.min).toBeCloseTo(15 + 16 / 60 + 2, 9);
  expect(r.work).toBeCloseTo(((17 + 16 / 60) * 50) / 60, 9);
  expect(r.stock).toBeCloseTo((104 * 64 * 41 * 7.85) / 1e6, 9);
  expect(r.wear).toBeCloseTo((12 / 60) * 30 + (1 / 30) * 8, 6);
  expect(r.ops.reduce((a, o) => a + o.cost, 0) + r.loadMoney + r.material + r.prep).toBeCloseTo(e.one, 9);
});
test("the way chosen by hand and parts without a plan stay an estimate from the shape", () => {
  const e = estimate(doc({ setups: [mill] }, { how: { b: "mill" } }), [block], res);
  expect(e.rows[0].methods).toContain("cam");
  expect(e.rows[0].ops).toBeUndefined();
  expect(e.one).toBeCloseTo(estimate(doc({ setups: [] }), [block], res).one, 9);
  expect(e.sum.wear).toBe(0);
});
test("an operation without a path is said, not hidden", () => {
  const e = estimate(one, [block], { s1: { ...res.s1, ops: { ...res.s1.ops, c: { error: "olmadı" } } } });
  expect(e.rows[0].ops).toHaveLength(2);
  expect(e.warn.join()).toMatch(/Bağlama 1, .*maliyete girmedi/);
  expect(estimate(one, [block], { s1: { error: "x", ops: {} } }).warn).toHaveLength(3);
});
test("a bar that is parted off: only its own length, turret and bar feed", () => {
  const s = { id: "s1", name: "Bağlama 1", kind: "turn", stock: { k: "cyl" }, ops: [op("a", "trough", "t3"), op("b", "partoff", "t4")] }, r = { ...block, V: 20000 };
  const R = { s1: { box: [-15, -15, -60, 15, 15, 1], part: [-13, -13, -50, 13, 13, 0], ops: { a: { time: 4, feed: 4 }, b: { time: 1, feed: 1 } } } };
  const e = estimate(doc({ setups: [s], mach: { kind: "t2" } }), [r], R), x = e.rows[0];
  expect(x.stock).toBeCloseTo((Math.PI * 225 * 54 * 7.85) / 1e6, 6);
  expect(x.load).toBeCloseTo(0.25, 9);
  expect(x.min).toBeCloseTo(5 + 6 / 60 + 0.25, 9);
  expect(x.keys).toEqual(["turn"]);
  expect(estimate(doc({ setups: [s], mach: { kind: "mt" } }), [r], R).rows[0].ops[0]).toMatchObject({ rate: 95, change: 8 / 60 });
});
test("two clampings, other directions, copies and several parts", () => {
  const facts = [{ ...block, ids: ["b", "b2"], n: 2 }], tilt = { id: "s2", name: "Eğik düzlem 1", kind: "mill", on: "s1", ops: [op("d", "drill", "t2")] }, flip = { ...mill, id: "s3", name: "Bağlama 2", ops: [op("e", "face", "t1")] };
  const R = { ...res, s2: { ops: { d: { time: 1, feed: 1 } } }, s3: { ...res.s1, ops: { e: { time: 5, feed: 5 } } } };
  const own = (s) => ({ ...s, bodies: ["b"] }), e = estimate(doc({ setups: [own(mill), tilt, own(flip)] }), facts, R), x = e.rows[0];
  expect(x.min).toBeCloseTo(21 + 16 / 60 + 4, 9); // one copy is planned, every copy takes that long
  expect(x.setup).toBe(40);
  expect(x.stock).toBeCloseTo((104 * 64 * 41 * 7.85) / 1e6, 9); // bought once
  const both = estimate(doc({ setups: [mill] }), facts, res).rows[0]; // both in one clamping
  expect(both.min).toBeCloseTo((17 + 16 / 60) / 2, 9);
  const two = estimate(doc({ setups: [mill] }), [block, { ...block, ids: ["c"], src: "c" }], res);
  expect(two.sum.min).toBeCloseTo(17 + 16 / 60, 9);
});
test("a body that is the raw stock is not a product", () => {
  const e = estimate(doc({ setups: [{ ...mill, bodies: ["b"], stock: { k: "body", body: "raw" } }] }), [block, { ...block, ids: ["raw"], src: "raw", V: 300000 }], res);
  expect(e.rows).toHaveLength(1);
  expect(e.rows[0].stock).toBeCloseTo((300000 * 7.85) / 1e6, 9);
});
test("tools: faster cutting wears more, own prices win", () => {
  const cam = one.cam, usual = lifeAt(op("a", "rough", "t1"), flat, cam);
  expect(usual).toBeCloseTo(1, 2);
  expect(lifeAt(op("a", "rough", "t1", { s: 8912 }), flat, cam)).toBeCloseTo(1 / 16, 2); // twice the speed
  expect(lifeAt(op("a", "trough", "t3", { vc: 100 }), tod, cam)).toBe(2);
  expect(wearOf({ ...flat, k: "face", d: 50, z: 5 }).price).toBe(15);
  const e = estimate(doc({ setups: [mill] }, { tools: { t1: { price: 100, life: 12 } } }), [block], res);
  expect(e.rows[0].ops[0].wear + e.rows[0].ops[1].wear).toBeCloseTo(100, 9);
});
test("average at other numbers, other materials and the table", () => {
  const Q = byQty(one, [block], res), e = estimate(one, [block], res);
  expect(Q.map((q) => q.qty)).toEqual([1, 10, 50, 100, 500, 1000]);
  expect(Q[0].one).toBeCloseTo(e.one, 9);
  expect(Q[0].one - Q[1].one).toBeCloseTo((0.9 * 20 * 50) / 60, 6);
  const L = compared(one, [block], res), at = (n) => L.find((x) => x.name === n);
  expect(at("Çelik").cost).toBeCloseTo(e.one, 9);
  expect(at("Titanyum").cost).toBeGreaterThan(at("Çelik").cost);
  expect(toCsv(one, e, () => "P")).toMatch(/P: işlemler;Bağlama;Takım/);
  expect(cutClass("Ti-6Al-4V")).toBe("Titanyum");
  expect(estimate({ ...one, mats: { b: "Alüminyum 7075-T6" } }, [block], res).warn.join()).toMatch(/kesme değerleri Çelik için/);
  expect(planned({ features: [] }, {}, [block], ratesOf({})).rows.size).toBe(0);
});
