import { carried, loose } from "./carry";
import { dimGeom } from "./dims";
import { annoGeom } from "./symbols";
import { gripsOf } from "./grips";
import { dist, dot, sub } from "./geom";

const dia = (r, off) => ({ type: "dim", kind: "diameter", c: [0, 0], r, off, th: 2.5 }), heads = (e) => dimGeom(e).arrows.map((a) => dot(a.dir, a.p) > 0);
test("arrows that do not fit into a circle point at it from outside", () => {
  expect(heads(dia(10, [20, 10]))).toEqual([true, true]); // from inside outwards
  for (const e of [dia(2, [20, 10]), dia(0.4, [6, 3]), dia(2, [0.5, 0.2])]) {
    const g = dimGeom(e); expect(heads(e)).toEqual([false, false]); g.arrows.forEach((a) => expect(dist(a.p, e.c)).toBeCloseTo(e.r));
    expect(Math.hypot(...g.text.p)).toBeGreaterThan(e.r + 2); // the text is not in the hole either
  }
  const r = { ...dia(2, [20, 0]), kind: "radius" }; expect(heads(r)).toEqual([false]); expect(heads({ ...r, r: 8 })).toEqual([true]);
});
test("a tolerance frame, a leader and a diameter go along and still point at their hole", () => {
  const f = { type: "sym", kind: "fcf", p: [0, 0], q: [20, 20], rows: [{ c: "⌖", v: "0,1", d: ["A"] }] }, m = carried(f, [5, -3]); expect([m.p, m.q]).toEqual([[0, 0], [25, 17]]); expect(annoGeom(m).arrows[0].p).toEqual([0, 0]);
  const [tip, frame] = gripsOf(f); expect(frame.to([30, 30])).toMatchObject({ p: [0, 0], q: [30, 30] }); expect(tip.to([1, 1])).toMatchObject({ p: [1, 1], q: [20, 20] });
  expect(carried({ type: "leader", pts: [[0, 0], [10, 10]] }, [1, 2]).pts).toEqual([[0, 0], [11, 12]]); expect(carried(dia(5, [10, 10]), [1, 2])).toMatchObject({ c: [0, 0], off: [11, 12] });
  expect(loose(f)).toBe(true); expect(loose({ type: "line" })).toBe(false); expect(loose({ type: "sym", kind: "cut", p: [0, 0], q: [1, 1] })).toBe(false);
});
test("a linear dimension: across moves the line, along moves the text, past the end the line goes along", () => {
  const e = { type: "dim", kind: "linear", rotated: "h", p1: [0, 0], p2: [40, 0], off: [20, 10], th: 2.5 };
  expect(carried(e, [1, 5])).toEqual({ ...e, off: [20, 15] });
  const far = carried(e, [40, 0]), g = dimGeom(far); expect(g.text.p[0]).toBeCloseTo(60); expect(Math.max(...g.lines.flat().map((p) => p[0]))).toBeGreaterThan(60); expect(carried(far, [-39, 0]).tOff).toBeUndefined();
  const t = gripsOf(e)[3]; expect(sub(dimGeom(t.to([30, 20])).text.p, t.p).map((v, i) => +(v - [30 - t.p[0], 20 - t.p[1]][i]).toFixed(6))).toEqual([0, 0]);
});
