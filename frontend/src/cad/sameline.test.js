import { renewViews, viewEntities, viewSym } from "./views";
import { findRefs, syncDims } from "./assoc";
import { dimGeom } from "./dims";
import { asOneStep, getState, setEntities, undo } from "./store";

// A plate with a boss from the front; `open` cuts away the right corner, so lines come in another order and number
const ln = (a, b) => ({ t: "line", p1: a, p2: b });
const box = { hatches: [], hidden: [], axes: [], n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], bbox: [-60, 0, 60, 35] };
const whole = (w = 60) => ({ ...box, visible: [ln([-w, 0], [w, 0]), ln([-w, 0], [-w, 15]), ln([w, 0], [w, 15]), ln([-w, 15], [w, 15]), ln([-25, 15], [-25, 35]), ln([25, 15], [25, 35]), ln([-25, 35], [25, 35])] });
const cut = { ...box, visible: [ln([25, 35], [25, 15]), ln([-60, 15], [40, 15]), ln([40.5, 0], [40.5, 15]), ln([49.5, 0], [49.5, 15]), ln([40, 15], [60, 15]), ln([-25, 35], [25, 35]), ln([-60, 0], [60, 0]), ln([60, 15], [60, 0]), ln([-25, 15], [-25, 35]), ln([-60, 0], [-60, 15])] };
const dim = (id, p1, p2, o = {}) => ({ id, type: "dim", kind: "linear", rotated: p1[1] === p2[1] ? "h" : "v", p1, p2, off: [90, 50], h: 3.5, vs: 1, ...o });
const sheet = (v) => { const E = [...viewEntities("v", v, [0, 0], [], 1, 1), viewSym("v", v, [0, 0], 1, { k: 1 })]; return [...E, ...[dim("boss", [-25, 35], [25, 35]), dim("tall", [60, 15], [25, 35]), dim("all", [-60, 0], [60, 0]), dim("t", [60, 0], [60, 15])].map((d) => ({ ...d, ref: findRefs(d, E) }))]; };
const after = (E, v, how) => syncDims(E, renewViews(E, new Map([["v", v]]), [], 1, how)), says = (E) => ["boss", "tall", "all", "t"].map((i) => dimGeom(E.find((e) => e.id === i)).text.s);

test("opening and closing a local section leaves the dimensions on their lines", () => {
  const A = sheet(whole()), was = says(A), B = after(A, cut, { still: true }), C = after(B, whole(), { still: true });
  expect(says(B)).toEqual(was); expect(says(C)).toEqual(was); expect(B.filter((e) => e.type === "dim").map((e) => [e.p1, e.p2, e.off])).toEqual(A.filter((e) => e.type === "dim").map((e) => [e.p1, e.p2, e.off]));
  expect(new Set(B.map((e) => e.id)).size).toBe(B.length); expect(B.filter((e) => e.type === "dim").every((d) => Object.keys(d.ref).length === 2)).toBe(true);
});
test("a part that changed: the dimensions follow, also when a new edge puts the lines in another order", () => {
  const A = sheet(whole()); expect(says(after(A, whole(70)))).toEqual(["50", "20", "140", "15"]);
  const v = whole(70); v.visible = [ln([10, 35], [10, 30]), ln([18, 35], [18, 30]), ...v.visible]; const lost = [], B = after(A, v, { lost }); expect(says(B)).toEqual(["50", "20", "140", "15"]); expect(lost).toEqual([]);
});
test("a dimension whose line is gone keeps its place and is told", () => {
  const A = sheet(whole()), v = whole(); v.visible = v.visible.slice(0, 4); const lost = [], B = after(A, v, { lost }); expect(lost).toContain("boss"); expect(says(B)).toEqual(says(A));
});
test("a view turned by 180° takes its dimensions along", () => {
  const A = sheet(whole()), v = whole(); v.visible = v.visible.map((s) => ln([-s.p1[0], -s.p1[1]], [-s.p2[0], -s.p2[1]])).reverse();
  const E = A.map((e) => (e.kind === "view" ? { ...e, p: [0, 35] } : e)), B = syncDims(A, renewViews(E, new Map([["v", v]]), [], 1, { still: true, turn: [0, 35] }));
  expect(says(B)).toEqual(says(A)); expect(B.find((e) => e.id === "all").p1).toEqual([60, 35]);
});
test("what a step brings along later is undone with it", () => {
  const n = getState().doc.entities.length, add = (id) => setEntities((l) => [...l, { id, type: "point", p: [0, 0], layer: "0" }]);
  add("one"); const join = asOneStep(); add("two"); join(); undo(); expect(getState().doc.entities).toHaveLength(n);
});
