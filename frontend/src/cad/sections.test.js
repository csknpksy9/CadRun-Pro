import { localOf, moved, placeOn, rim, sectionOf, square, stepLine } from "./sections";

const top = { kind: "view", view: "T", p: [100, 100], k: 2, x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, box = [60, 60, 140, 140];

test("a stepped line goes through every picked point and steps half way between them", () => {
  const L = stepLine([[80, 90], [120, 110], [100, 90]], box, 8); expect(L).toEqual([[52, 90], [110, 90], [110, 110], [148, 110]]);
  expect(stepLine([[80, 90], [120, 90]], box, 8)).toHaveLength(2); // all on one line: nothing to step
  expect(stepLine([[80, 90], [90, 120]], box, 8, "h")).toEqual([[52, 90], [85, 90], [85, 120], [148, 120]]);
});
test("nearly straight lines become straight", () => { expect(square([0, 0], [50, 2])).toEqual([50, 0]); expect(square([0, 0], [50, 30])).toEqual([50, 30]); });
test("the cut of a half and of a stepped section is told in model units", () => {
  const h = sectionOf("half", top, [[152, 100], [100, 100], [100, 52]], [0, 1]); expect(h.cut).toMatchObject({ kind: "half", along: "x", side: 1 }); expect(h.n.map((v) => v + 0)).toEqual([0, -1, 0]);
  const s = sectionOf("step", top, stepLine([[80, 90], [120, 110]], box, 8), [0, 1]), w = s.cut.line.map((p) => p[1]); expect(s.cut).toMatchObject({ kind: "step", along: "x" }); expect(Math.abs(w[0] - w[3])).toBeCloseTo(10); expect(w[0]).toBeCloseTo(w[1]);
});
test("a moved cutting line gives its view a new cut, an unmoved one nothing; the view moved as a whole stays as it is", () => {
  const pts = [[52, 100], [148, 100]], f = sectionOf("full", top, pts, [0, 1]), line = { id: "l", kind: "cut", p: pts[0], q: pts[1] }, v = { kind: "view", view: "S", line: "l", on: "T", at: placeOn(top, pts), ...f };
  expect(moved(v, [top, line])).toBeNull();
  const m = moved(v, [top, { ...line, p: [52, 110], q: [148, 110] }]); expect(m.cut[1]).toBeCloseTo(5);
  const by = (p) => [p[0] + 30, p[1]]; expect(moved(v, [{ ...top, p: by(top.p) }, { ...line, p: by(line.p), q: by(line.q) }])).toBeNull();
});
test("a local section: a closed rim around the picked points at the depth of the cut", () => {
  const P = [[80, 80], [120, 80], [120, 120], [80, 120]]; expect(rim(P)).toHaveLength(32); expect(rim(P.slice(0, 2))).toEqual([]);
  const c = localOf(top, P, [0, 0, 7]); expect(c.o).toEqual([-10, -10, 7]); expect(c.loop[2]).toEqual([20, 20]);
});
