import { quickDims } from "./quickdim";
import { dimGeom } from "./dims";
import { gctx } from "./geom";

const line = (id, p1, p2, o) => ({ id, type: "line", layer: "0", view: "S", p1, p2, ...o });
const axis = (id, x, y0, y1) => line(id, [x, y0 - 3], [x, y1 + 3], { layer: "Eksen" });
let n = 0; const mk = (e) => ({ id: `d${n++}`, type: "dim", th: 2.5, layer: "0", ...e }), texts = (D) => D.map((d) => dimGeom(d).text.s);
beforeEach(() => { gctx.anno = 1; gctx.prec = 2; gctx.dec = ","; });
const wall = (id, x, a, b) => line(id, [x, a], [x, b]);
// A plate 140 × 20, cut through two counterbored holes and one countersunk hole
const plate = () => [line("b", [0, 0], [140, 0]), line("t", [0, 20], [140, 20]), wall("l", 0, 0, 20), wall("r", 140, 0, 20),
  ...[15, 125].flatMap((x) => [wall(`a${x}`, x - 4.5, 0, 11.4), wall(`b${x}`, x + 4.5, 0, 11.4), wall(`c${x}`, x - 7.5, 11.4, 20), wall(`d${x}`, x + 7.5, 11.4, 20), line(`e${x}`, [x - 7.5, 11.4], [x + 7.5, 11.4]), axis(`x${x}`, x, 0, 20)]),
  wall("k1", 36.7, 0, 16.6), wall("k2", 43.3, 0, 16.6), line("k3", [36.7, 16.6], [33.3, 20]), line("k4", [43.3, 16.6], [46.7, 20]), line("k5", [36.7, 16.6], [43.3, 16.6]), axis("xk", 40, 0, 20)];
const R = [{ d: 9, n: 4, hole: true }, { d: 15, n: 4, hole: true }, { d: 6.6, n: 2, hole: true }];

test("a plate cut through its holes: distances of the axes, the whole, and each hole once with its number", () => {
  const D = quickDims(plate(), false, [70, -12], { mk, gap: 7.5, rounds: { across: R, along: [] } });
  expect(texts(D).sort()).toEqual(["(140)", "15", "15", "25", "2× Ø6,6", "4× Ø15", "4× Ø9", "85"].sort());
  // a counterbore that opens on the other side is measured there; nothing lies on anything
  const at = Object.fromEntries(D.map((d) => [dimGeom(d).text.s, d.off[1]])); expect(at["4× Ø15"]).toBeGreaterThan(20); expect(at["2× Ø6,6"]).toBeLessThan(0); expect(at["(140)"]).toBeLessThan(at["85"]); expect(at["85"]).toBeLessThan(at["2× Ø6,6"]);
  const again = quickDims(plate(), false, [70, -12], { mk, gap: 7.5, rounds: { across: R, along: [] }, there: D }); expect(again).toEqual([]);
});
test("upwards the depth of a counterbore is measured from the side it opens to, a countersink has none", () => {
  const D = quickDims(plate(), true, [-12, 10], { mk, gap: 7.5, rounds: { across: [], along: R } }); expect(texts(D).sort()).toEqual(["20", "8,6"]);
});
test("a flange cut through its bolt holes: diameters, the pitch circle and the bolt holes", () => {
  const E = [line("b", [-50, 0], [50, 0]), line("t1", [-50, 14], [-25, 14]), line("t2", [25, 14], [50, 14]), line("t", [-25, 44], [25, 44]), ...[-1, 1].flatMap((s) => [wall(`o${s}`, 50 * s, 0, 14), wall(`h${s}`, 25 * s, 14, 44), wall(`i${s}`, 13 * s, 0, 44), wall(`p${s}`, 33.5 * s, 0, 14), wall(`q${s}`, 42.5 * s, 0, 14), axis(`x${s}`, 38 * s, 0, 14)]), axis("m", 0, 0, 44)];
  const across = [{ d: 100, n: 1, hole: false }, { d: 50, n: 1, hole: false }, { d: 26, n: 1, hole: true }, { d: 9, n: 6, hole: true }];
  expect(texts(quickDims(E, false, [0, -12], { mk, gap: 7.5, round: () => true, rounds: { across, along: [] } })).sort()).toEqual(["6× Ø9", "Ø100", "Ø26", "Ø50", "Ø76"]);
  expect(texts(quickDims(E, true, [-60, 20], { mk, gap: 7.5, rounds: { across: [], along: across } })).sort()).toEqual(["(44)", "14", "30"]);
});
test("a half section: the bore is seen on one side only, its line ends past the middle with one arrow", () => {
  const E = [line("b", [-25, 0], [25, 0]), line("t", [-25, 30], [25, 30]), wall("o1", -25, 0, 30), wall("o2", 25, 0, 30), wall("i", 13, 0, 30), axis("m", 0, 0, 30)];
  const D = quickDims(E, false, [0, -12], { mk, gap: 7.5, round: () => true, rounds: { across: [{ d: 50, n: 1, hole: false }, { d: 26, n: 1, hole: true }], along: [] } });
  expect(texts(D)).toEqual(["Ø26", "Ø50"]); const g = dimGeom(D[0]); expect(g.arrows).toHaveLength(1); expect(Math.min(...g.lines.flat().map((p) => p[0]))).toBeGreaterThan(-13); expect(g.lines).toHaveLength(2);
});
