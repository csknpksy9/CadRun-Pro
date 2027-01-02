import { added, byHand, byPass, given, putAside, putBack, stepped, total } from "./passes";
import { newCam, newSetup, ready } from "./cam";
import { lighter } from "./flex";
import { push } from "./fixture";

const op = (id, k, o = {}) => ({ id, k, tool: "t1", ...o }), ref = (f) => ({ f, i: 0 });
const cam = (ops, name) => { const c = { ...newCam("Çelik"), tools: [{ id: "t1", k: "flat", n: 1, d: 10, l: 20, z: 3 }, { id: "t2", k: "flat", n: 2, d: 6, l: 20, z: 3 }, { id: "o", k: "tod", n: 3, ins: "C", ang: 80, lead: 5, rc: 0.8, le: 12 }], setups: [] }, s = newSetup(c, "turn"); return { ...c, setups: [{ ...s, name: name || s.name, ops }] }; };

test("a button moves the pass by a hundredth", () => {
  expect([stepped(0.25, 1), stepped(1, -1), stepped(0.01, -1), stepped(0.333, 1), stepped(1.999, 10)]).toEqual([0.26, 0.99, 0.01, 0.34, 2.1]);
  expect(added([1, 0.5])).toEqual([1, 0.5, 0.25]); expect(total([0.1, 0.2])).toBe(0.3);
  expect(["trough", "tface", "bore", "tfinish", "borefin", "thread", "rough", "pocket", "contour", "helix", "drill", "tdrill"].map(byPass)).toEqual([true, true, true, true, true, true, true, true, true, false, false, false]);
});
test("passes given by hand are remembered as such, and forgotten when they are emptied", () => {
  const a = byHand(op("1", "trough"), { aps: [1, 0.6, 0.3, 0.1] }); expect(a.mine).toEqual(["aps"]); expect(given(a)).toBe(true);
  expect(byHand(a, { aps: undefined })).toEqual(op("1", "trough")); expect(byHand(op("1", "trough"), { f: 0.2 }).mine).toBeUndefined();
  const c = cam([a]), sent = ready({ ...a, tool: "o" }, c); expect(sent).toMatchObject({ aps: [1, 0.6, 0.3, 0.1], ap: 1 }); expect("mine" in sent).toBe(false);
});
test("the force comes from the deepest pass, and a plan does not change what the user has set", () => {
  const c = cam([]), t = c.tools[2], o = { ...op("1", "trough"), tool: "o", aps: [1, 0.3] };
  expect(push(o, t, c)).toBeCloseTo(push({ ...o, aps: undefined, ap: 1 }, t, c)); expect(lighter({ ...o, mine: ["aps"] }, t, c, 0.5)).toBeNull(); expect(lighter({ ...o, aps: undefined, ap: 1 }, t, c, 0.5)).not.toBeNull();
});
test("a new plan gets the passes back on the same faces, or on the same operation of the clamping", () => {
  const old = cam([op("1", "trough", { tool: "o", aps: [2, 1], mine: ["aps"] }), op("2", "pocket", { refs: [ref("a"), ref("b")], ap: 0.35, mine: ["ap"] }), op("3", "contour", { refs: [ref("x")], ap: 0.5, mine: ["ap"] })]), c = putAside(old);
  expect(c.mine).toHaveLength(3);
  const next = { ...c, setups: [{ ...c.setups[0], ops: [op("9", "trough", { tool: "o" }), op("8", "pocket", { refs: [ref("c")], ap: 4 }), op("7", "pocket", { refs: [ref("b"), ref("a")], ap: 4 }), op("6", "pocket", { refs: [ref("a")], tool: "t2", ap: 4 })] }] }, r = putBack(next);
  expect(r.cam.setups[0].ops.map((o) => [o.id, o.ap, o.aps, o.mine])).toEqual([["9", undefined, [2, 1], ["aps"]], ["8", 4, undefined, undefined], ["7", 0.35, undefined, ["ap"]], ["6", 4, undefined, undefined]]);
  expect(r.n).toBe(2); expect(r.lost.map((m) => m.k)).toEqual(["contour"]); expect(r.cam.mine).toHaveLength(1); // it waits for a plan that has the operation again
  const back = putBack({ ...putAside(r.cam), setups: [{ ...c.setups[0], ops: [op("5", "contour", { refs: [ref("x")] }), op("4", "trough", { tool: "o" })] }] });
  expect(back.cam.setups[0].ops.map((o) => o.ap ?? o.aps)).toEqual([0.5, [2, 1]]); expect(back.lost.map((m) => m.k)).toEqual(["pocket"]);
  expect(putBack(cam([]))).toMatchObject({ lost: [], n: 0 });
});
