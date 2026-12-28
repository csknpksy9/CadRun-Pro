import { insertOf } from "./camsim";
import { INSERTS, LIBRARY, TOOL_KINDS, freshTool, kindOf } from "./camtools";
import { turnTool } from "./turntool";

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
