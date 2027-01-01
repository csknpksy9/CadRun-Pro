import "./commands2d"; import "./commandsAnno";
import { wayOf, dimGeom } from "./dims";
import { drive } from "./drive";
import { run, respond } from "./engine";
import { getState, setEntities, setState } from "./store";

const way = (p1, p2, c, near) => { const w = wayOf(p1, p2, c, near); return w.rotated || "along"; }, A = [0, 0], B = [30, 40];
test("the place of the cursor says how a sloped line is measured, whichever way it was drawn", () => {
  for (const [p, q] of [[A, B], [B, A]]) {
    expect([[15, 70], [15, -30], [60, 20], [-40, 20], [10, 30], [-20, 60], [60, -20], [40, 90], [90, 50]].map((c) => way(p, q, c))).toEqual(["h", "h", "v", "v", "along", "along", "along", "h", "v"]);
  }
  expect(way([0, 0], [100, 10], [50, 12], 10)).toBe("along"); expect(way([0, 0], [100, 10], [50, 30], 10)).toBe("h"); // beside a flat slope, and further off
  expect(way([0, 0], [100, 0], [50, 30])).toBe("along"); expect(way([0, 0], [0, 50], [30, 20])).toBe("along");
});
const place = (...L) => { setState({ selection: [], valueEdit: null }); setEntities(() => [{ id: "a", type: "line", layer: "0", p1: A, p2: B }]); run("DIM"); respond({ type: "entity", id: "a", p: [15, 20] }); L.forEach((r) => respond(r)); const d = getState().doc.entities.find((e) => e.type === "dim"); respond({ type: "cancel" }); return d; };
test("DIM: across, upright and along, or fixed by a letter; the value moves the end in that direction", () => {
  const at = (p) => ({ type: "point", p }), key = (k) => ({ type: "keyword", key: k }), E = [{ id: "a", type: "line", layer: "0", p1: A, p2: B }];
  const says = (d) => dimGeom(d).text.s, to = (d, v) => drive(d, v, E).map.get("a").p2.map((x) => +x.toFixed(4));
  const h = place(at([15, 70])), v = place(at([60, 20])), a = place(at([-20, 60])), f = place(key("V"), at([15, 70]));
  expect([h, v, a, f].map(says)).toEqual(["30", "40", "50", "40"]);
  expect(to(h, 50)).toEqual([50, 40]); expect(to(v, 60)).toEqual([30, 60]); expect(to(a, 100)).toEqual([60, 80]);
});
test("in an outline the sloped side changes only across or only upright; a fixed length turns it instead", () => {
  const T = { id: "t", type: "polyline", layer: "0", closed: true, pts: [[0, 0], [100, 0], [60, 40], [0, 40]] }, d = (rotated, v) => drive({ id: "d", type: "dim", kind: "linear", rotated, p1: [100, 0], p2: [60, 40], off: [120, 20] }, v, [T]).map.get("t").pts.map((p) => p.map((x) => +x.toFixed(4)));
  expect(d("h", 30)).toEqual([[0, 0], [100, 0], [70, 40], [0, 40]]); expect(d("v", 50)).toEqual([[0, 0], [100, 0], [60, 50], [0, 50]]);
  const E = [{ id: "a", type: "line", layer: "0", p1: A, p2: B }, { id: "L", type: "dim", kind: "aligned", p1: A, p2: B, off: [-20, 60] }], p = drive({ id: "d", type: "dim", kind: "linear", rotated: "h", p1: A, p2: B, off: [15, 70] }, 40, E).map.get("a").p2;
  expect(p[0]).toBeCloseTo(40); expect(p[1]).toBeCloseTo(30, 1);
});
