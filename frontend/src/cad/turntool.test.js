import { TurnStock, insertOf } from "./camsim";
import { INSERTS, LIBRARY, TOOL_KINDS, freshTool, kindOf } from "./camtools";
import { hull, rounded, turnTool } from "./turntool";

const min = (P, i) => Math.min(...P.map((p) => p[i])), max = (P, i) => Math.max(...P.map((p) => p[i]));
const LIB = LIBRARY.filter((t) => TOOL_KINDS[t.k].turn);
// inside a convex outline, with a little room
const within = (S, p, tol) => { let area = 0; S.forEach((a, i) => { const b = S[(i + 1) % S.length]; area += a[0] * b[1] - b[0] * a[1]; }); return S.every((a, i) => { const b = S[(i + 1) % S.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l < 1e-9 || (Math.sign(area) * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))) / l > -tol; }); };

test("every turning tool of the library has an insert and something that holds it", () => {
  expect(LIB.length).toBeGreaterThan(20);
  for (const t of LIB) {
    const T = turnTool(t);
    expect(T.insert.P.length).toBeGreaterThan(3);
    expect(T.solids.length + T.bars.length).toBeGreaterThan(0);
    for (const v of [T.insert, ...T.solids].flatMap((q) => q.P.flat())) expect(Number.isFinite(v)).toBe(true);
  }
});
test("the insert touches the programmed point and lies where the paths know the tool to be", () => {
  for (const t of LIB.filter((q) => q.k !== "gface")) {
    const T = turnTool(t), P = T.insert.P.map(([z, r]) => [z, T.inside ? -r : r]), S = insertOf(t, { inside: T.inside }).map(([z, r]) => [z, T.inside ? -r : r]);
    expect([t.k, t.ins, Math.abs(min(P, 1)) < 0.11]).toEqual([t.k, t.ins, true]);
    if (["tod", "tid"].includes(t.k) && t.ins !== "S") expect(Math.abs(min(P, 0))).toBeLessThan(0.02);
    if (t.ins !== "R" && kindOf(t) !== "thread") for (const p of P) expect([t.k, t.ins, p, within(S, p, 0.05)]).toEqual([t.k, t.ins, p, true]);
  }
});
test("the holder of an outside tool stays off the part: over the tip and behind the leading edge", () => {
  for (const t of LIB.filter((q) => ["tod", "groove", "cutoff"].includes(q.k))) for (const q of turnTool(t).solids) {
    expect([t.k, t.ins, min(q.P, 1) > 0]).toEqual([t.k, t.ins, true]);
    if (t.ins !== "S" && t.ins !== "R") { const S = insertOf(t, {}); for (const p of q.P) if (p[1] < 55) expect([t.k, t.ins, t.le, p, within(S, p, 0.05) || kindOf(t) === "groove"]).toEqual([t.k, t.ins, t.le, p, true]); }
  }
});
test("a longer edge makes a larger insert", () => {
  const size = (le) => { const P = turnTool({ ...freshTool("tod"), ins: "C", ang: INSERTS.C[1], lead: INSERTS.C[2], rc: 0.8, le }).insert.P; return max(P, 1) - min(P, 1); };
  expect(size(12)).toBeGreaterThan(11); expect(size(12)).toBeLessThan(16); expect(size(19) / size(12)).toBeGreaterThan(1.4);
});

describe("the holder in the simulation", () => {
  const box = { box: [-30, -30, -60, 30, 30, 1] }, far = 80, run = (S, t, op, P) => P.slice(1).reduce((m, p, i) => { const T = S.body({ a: [P[i][0], 0, P[i][1]], b: [p[0], 0, p[1]], rapid: false }, t, op); return { part: Math.max(m.part, T.part), chuck: Math.max(m.chuck, T.chuck) }; }, { part: 0, chuck: 0 });
  const od = LIB.find((t) => t.k === "tod"), slot = { k: "groove", w: 3, dep: 10, kw: "25x25" }, bar = (d) => ({ k: "tid", ins: "C", ang: 80, lead: 5, rc: 0.4, d });
  test("plain turning and facing are free", () => {
    const S = new TurnStock(box);
    expect(run(S, od, { k: "tface" }, [[far, 0], [32, 0], [-0.8, 0], [-0.8, 3], [far, 3]])).toEqual({ part: 0, chuck: 0 });
    for (const r of [28, 26, 24]) expect(run(S, od, { k: "trough" }, [[32, 2], [r, 2], [r, -40], [32, -40], [32, 2]])).toEqual({ part: 0, chuck: 0 });
  });
  test("a groove deeper than the blade: the shank meets the bar", () => {
    expect(run(new TurnStock(box), slot, { k: "groove" }, [[32, -30], [21, -30], [32, -30]]).part).toBe(0);
    const T = run(new TurnStock(box), slot, { k: "groove" }, [[32, -30], [12, -30], [32, -30]]); // 18 deep, the shank begins 12 above the tip
    expect(T.part).toBeCloseTo(6, 1);
  });
  test("a boring bar that is thicker than its hole", () => {
    const way = [[7, 3], [11, 3], [11, -20], [9, -20], [9, 3]];
    expect(run(new TurnStock(box, 20), bar(16), { k: "bore" }, way.map(([r, z]) => [r, z])).part).toBe(0);
    expect(run(new TurnStock(box, 20), bar(25), { k: "bore" }, way).part).toBeGreaterThan(2);
  });
  test("behind the stock is the chuck", () => {
    expect(run(new TurnStock(box), od, { k: "trough" }, [[32, 2], [28, 2], [28, -59]]).chuck).toBe(0);
    expect(run(new TurnStock(box), od, { k: "trough" }, [[32, 2], [28, 2], [28, -64]]).chuck).toBeCloseTo(4, 0);
  });
});

test("points that coincide or lie on one line do no harm", () => {
  const fine = (P) => P.every((p) => p.every(Number.isFinite)), sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  expect(rounded([[0, 0], [0, 0], [10, 0], [10, 10], [10, 10], [0, 10], [0, 0]], 1)).toHaveLength(rounded(sq, 1).length);
  for (const P of [[], [[1, 1]], [[1, 1], [1, 1], [1, 1]], [[0, 0], [5, 0]], [[0, 0], [5, 0], [10, 0]], [[0, 0], [10, 0], [0, 0], [10, 0]]]) { expect(fine(rounded(P, 1))).toBe(true); expect(fine(hull(P))).toBe(true); }
  expect(hull([[0, 0], [5, 0], [10, 0], [5, 0]])).toEqual([[0, 0], [10, 0]]);
  expect(hull([[2, 2], [2, 2]])).toEqual([[2, 2]]); expect(hull([...sq, [5, 5], ...sq])).toHaveLength(4);
  expect(fine(hull([[0, 0], [NaN, 1], [4, 0], [2, 3]]))).toBe(true);
});
