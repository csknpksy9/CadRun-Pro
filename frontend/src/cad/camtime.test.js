// What keeps the machining time of a plan short, and the order in which a clamping is run
import { Crib, autoValues, machining, newCam, newOp, newSetup, newTilt, plan } from "./cam";
import { groupsOf } from "./camleft";
import { reachOf } from "./commandsFix";
import { push } from "./fixture";
import { isMade } from "./toolfit";

const ref = (f) => ({ f, i: 0 }), op = (k, o = {}) => ({ ...newOp(k, { id: "t" }, o), id: `${k}${o.cycle || ""}` });
const tool = (d, o = {}) => ({ d, l: 2.5 * d, ds: d, out: 30, hd: 28, hl: 40, ld: 3, ...o }), cam = (o = {}) => ({ ...newCam("Çelik"), mach: { kind: "mt", smax: 8000, fmax: 5000, tmax: 3000 }, ...o });

test("all roughing of a clamping comes before its finishing, the cut off at the very end", () => {
  const c = cam(), t = { ...newSetup(c, "turn"), ops: ["trough", "tfinish", "borefin", "partoff"].map((k) => op(k)) }, a = { ...newTilt({ ...c, setups: [t] }, t, {}), id: "a", ops: [op("pocket"), op("contour"), op("drill"), op("drill", { cycle: "ream" })] }, b = { ...a, id: "b", ops: [op("pocket")] };
  const order = (L) => machining({ ...c, setups: L }, t.id).map((q) => [q.s.id, ...q.ops.map(([o]) => o.id)]);
  expect(order([t, a, b])).toEqual([[t.id, "trough"], ["a", "pocket", "drill"], ["b", "pocket"], [t.id, "tfinish", "borefin"], ["a", "contour", "drillream"], [t.id, "partoff"]]);
  expect(order([t])).toEqual([[t.id, "trough", "tfinish", "borefin", "partoff"]]);
});
const hole = { k: "inside", d: 12, big: 88, z: -160, l: 160, through: true, mouth: [[50, -120, 12], [40, -120, 12], [35, -120, 12], [30, -120, 12], [25, -120, 12]] }, rows = [{ k: "front" }, { k: "outside", d: 100, l: 160 }, hole];
test("a wide hole with a narrow end is opened with a large drill and a stout bar", () => {
  const c = cam(), s = newSetup(c, "turn"), { ops, tools, notes } = plan(rows, s, c), L = ops.filter((o) => ["tdrill", "bore", "borefin"].includes(o.k)).map((o) => { const t = tools.find((q) => q.id === o.tool); return [o.k, t.k, t.d, o.bot, o.top ?? null]; });
  expect(L).toEqual([["tdrill", "idrill", 40, -119.7, null], ["bore", "tid", 32, -120, null], ["tdrill", "drill", 12, -160, -120], ["borefin", "tid", 32, -120, null]]);
  expect(notes.join()).not.toMatch(/ön deliğe girmiyor/);
  const big = autoValues(ops.find((o) => o.k === "bore"), tools.find((t) => t.k === "tid" && t.ins === "C"), c), slim = autoValues(newOp("bore", { id: "x" }), { k: "tid", ins: "D", ang: 55, rc: 0.4, d: 8 }, c);
  expect(big.ap * big.f).toBeGreaterThan(3 * slim.ap * slim.f);
  // Mazatrol describes the hole with one bar
  expect(plan(rows, s, cam({ post: "pbq" })).ops.filter((o) => o.k === "bore")).toHaveLength(1);
});
test("stiff tools clear first, and the slender one is told what they have done", () => {
  const c = cam(), base = { ...newSetup(c, "turn"), ops: [] }, s = newTilt({ ...c, setups: [base] }, base, {}), fit = { clear: tool(4, { ld: 9, out: 40, ln: 36, dn: 3.8 }), wall: tool(4, { ld: 9, out: 40, ln: 36, dn: 3.8 }), share: 1, before: [tool(12, { left: 0.3, bot: null }), tool(8, { left: 0.3, bot: -12 })] };
  const { ops, tools } = plan([{ k: "pocket", z: -30, h: 30, room: 20, corner: 2, refs: [ref("a/x")], fit }], s, { ...c, setups: [base, s] }), P = ops.filter((o) => o.k === "pocket");
  expect(P.map((o) => [tools.find((t) => t.id === o.tool).d, o.bot, o.did])).toEqual([[12, undefined, undefined], [8, -12, [{ d: 12 }]], [4, undefined, [{ d: 12 }, { d: 8, bot: -12 }]]]);
});
test("half of a long opening says how far it goes", () => {
  const c = cam(), base = { ...newSetup(c, "turn"), ops: [] }, s = newTilt({ ...c, setups: [base] }, base, {}), r = { k: "window", z: -50, h: 100, room: 17, corner: 4, thru: 0.5, bot: -0.5, refs: [ref("w/x")], fit: { clear: tool(12), wall: tool(8), share: 1 } };
  const { ops } = plan([r], s, { ...c, setups: [base, s] });
  expect(ops.map((o) => [o.k, o.bot, o.half])).toEqual([["pocket", -0.5, 1], ["contour", -0.5, 1]]);
});
test("what no tool got to is told to the next clamping as not made", () => {
  const c = cam(), s = { ...newSetup(c, "turn"), ops: [op("drill")], later: [ref("m/x")], left: [{ refs: [ref("h/x")], why: "derin" }] }, t = { ...newTilt({ ...c, setups: [s] }, s, {}), ops: [op("pocket")], left: [{ refs: [ref("p/x")], why: "dar" }] };
  const [g] = groupsOf({ ...c, setups: [s, t] }, [s], (q) => q);
  expect(g.setup.later.map((q) => q.f)).toEqual(["m/x", "h/x", "p/x"]);
  expect(groupsOf({ ...c, setups: [{ ...s, later: undefined, left: [] }] }, [{ ...s, later: undefined, left: [] }], (q) => q)[0].setup.later).toBeUndefined();
});
test("a hole at the bottom of a deep part counts as far, also with a thin long holder", () => {
  const h = (drill) => reachOf({ k: "hole", fit: { drill } });
  expect(h({ ld: 7.9, hd: 28, hl: 40 })).toBeLessThan(1);
  expect(h({ ld: 16, hd: 28, hl: 40 })).toBeGreaterThan(1);
  expect(h({ ld: 8, hd: 11, hl: 160 })).toBeGreaterThan(1);
  expect(reachOf({ k: "hole", fit: { why: "derin" } })).toBe(Infinity);
});
test("a small hole with a wider mouth is drilled to its size, and a slim bar made for it bores the mouth", () => {
  const c = cam(), s = newSetup(c, "turn"), small = { k: "inside", d: 2, big: 3.6, z: -6, l: 6, slim: 5.2, through: false }, { ops, tools, notes } = plan([{ k: "front" }, { k: "outside", d: 7, l: 22 }, small], s, c), t = (o) => tools.find((q) => q.id === o.tool);
  expect(ops.filter((o) => ["tdrill", "bore", "borefin"].includes(o.k)).map((o) => [o.k, t(o).k, t(o).d, t(o).made, o.pilot])).toEqual([["tdrill", "drill", 2, undefined, undefined], ["bore", "tid", 1.1, 1, 2], ["borefin", "tid", 1.1, 1, 2]]);
  expect(notes.join()).not.toMatch(/girmiyor|çok dar/);
  expect(isMade(t(ops.find((o) => o.k === "bore")))).toBe(true); // it goes into the user's own library
  // where the bar would stand out more than eight times its diameter, the hole still gets its size
  const deep = plan([small].map((h) => ({ ...h, l: 30, slim: 5 })), s, c);
  expect(deep.ops.map((o) => [o.k, deep.tools.find((q) => q.id === o.tool).d])).toEqual([["tdrill", 2]]);
  expect(deep.notes.join()).toMatch(/daha ince bir bara/);
});
test("a thread that can not be cut is named in the panel and not left out in silence", () => {
  const c = cam(), s = newSetup(c, "turn"), th = { k: "thread", n: "M10", d: 10, pitch: 1.5, a: 60, h: 0.92, r: 5, z1: -2, z0: -12, refs: [ref("t/x")], clear: true, rear: false }, of = (o) => { const r = plan([{ ...th, ...o }], s, c); return [r.ops.map((q) => q.k), r.left.map((q) => [q.why, q.refs.length, q.t])]; };
  expect(of({})).toEqual([["thread"], []]);
  expect(of({ z0: -2.8 })).toEqual([[], [["dis", 0, expect.stringMatching(/hatveden kısa/)]]]);
  expect(of({ clear: false })).toEqual([[], [["dis", 0, expect.stringMatching(/hiçbir yönden/)]]]);
  expect(of({ clear: false, rear: true })).toEqual([[], [["dis", 1, expect.stringMatching(/ikinci bağlamada çekilir/)]]]); // its faces are left to the second clamping
});
test("small counterbores are not milled round with a needle: a drill or a cutter of their own size goes down", () => {
  const c = { ...newCam("Çelik") }, s = newSetup(c, "mill"), h = (d, D, depth) => ({ k: "hole", d, depth: 20, top: 0, bot: -20, through: true, x: 0, y: 0, refs: [ref(`h${D}`)], sink: null, bore: { d: D, depth, refs: [ref(`b${D}`)], floors: [] } });
  const { ops, tools } = plan([h(2.5, 2.6, 15), h(1.6, 2.6, 6), h(6.6, 11, 7)], s, c), L = ops.filter((o) => /Silindirik/.test(o.name)).map((o) => [o.k, tools.find((t) => t.id === o.tool).k, tools.find((t) => t.id === o.tool).d, o.depth]);
  expect(L).toEqual([["helix", "flat", expect.any(Number), 7], ["drill", "drill", 2.6, 15.751], ["drill", "flat", 2.6, 6]]);
});
test("a finishing cut pushes the part with the thin skin clearing leaves, not with a deep cut", () => {
  const t = { k: "flat", d: 12, z: 4, l: 30, mat: "carb" }, c = newCam("Çelik"), o = { k: "contour", ap: 4 };
  expect(push({ ...o, f: 500, skin: 0.3 }, t, c)).toBeLessThan(0.6 * push({ ...o, f: 500 }, t, c));
  expect(autoValues({ ...o, skin: 0.3 }, t, c).f).toBeCloseTo(1.8 * autoValues(o, t, c).f, -1);
});
test("a cutter set far out of its holder is not taken for the short one of the same size", () => {
  const f = { d: 12, l: 30, ds: 12, out: 70, hd: 28, hl: 40 }, c = new Crib([{ id: "a", n: 1, k: "flat", d: 12, l: 30, out: 33, hd: 28, hl: 40 }], [{ k: "flat", ...f, made: 1 }]), t = c.fit("flat", [f]);
  expect(t.out).toBe(70);
  expect(c.tools.length).toBe(2);
});
