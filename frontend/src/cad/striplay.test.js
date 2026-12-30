// The part on the strip: along, across, at an angle, and the bend against the rolling direction
import { boxOfPts, circleLoop, moved, plateLoop, points } from "./dieshape";
import { fresh, solve } from "./machcalc";
import { material } from "./materials";
import { newDoc } from "./store";
import { grainOf, layOf } from "./striplay";

const mat = (n) => material(newDoc(), n);
const plate = { name: "P", loops: [plateLoop(80, 30, 2), circleLoop([20, 0], 8)] };
const margins = () => [3, 3];

test("flat and upright follow the longer side, also of a part that stands askew", () => {
  for (const turn of [0, 30]) {
    const part = { ...plate, loops: plate.loops.map((L) => moved(L, turn)) };
    const size = (lay) => {
      const q = layOf({ part, S: 1, margins, v: { lay } }).lay;
      const b = boxOfPts(points(moved(part.loops[0], q.th), 4));
      return [b[2] - b[0], b[3] - b[1]];
    };
    expect(size("flat")[0]).toBeCloseTo(80, 0);
    expect(size("up")[1]).toBeCloseTo(80, 0);
  }
});
test("a cross lies on its arms, not at 45°", () => {
  const P = [
    [-34, -12],
    [-7, -12],
    [-7, -27],
    [14, -27],
    [14, -12],
    [34, -12],
    [34, 12],
    [14, 12],
    [14, 27],
    [-7, 27],
    [-7, 12],
    [-34, 12],
  ];
  const cross = { name: "C", loops: [P.map((p, i) => ({ t: "line", p1: p, p2: P[(i + 1) % P.length] }))] };
  const { options, lay } = layOf({ part: cross, S: 1, margins, v: { lay: "flat" } });
  expect(lay.th).toBe(0);
  expect(options.find((q) => q.key === "up").l).toBe("Dikey, 90°");
  const round = { name: "R", loops: [circleLoop([0, 0], 40)] };
  expect(layOf({ part: round, S: 1, margins, v: { lay: "flat" } }).lay.use).toBeGreaterThan(0.5);
});
test("every choice says its use of the sheet, the automatic one is the best", () => {
  const { options, lay } = layOf({ part: plate, S: 1, margins, v: { lay: "own", th: 40 } });
  expect(options.map((q) => q.key)).toEqual(["auto", "flat", "up", "own"]);
  expect(options.filter((q) => q.on).map((q) => q.key)).toEqual(["own"]);
  expect(lay.th).toBe(40);
  options.forEach((q) => expect(q.use).toBeLessThanOrEqual(options[0].use + 0.5));
  for (const kind of ["diecut", "diecomp", "finecut"]) {
    const r = solve(kind, { ...fresh(kind), lay: "up" }, mat);
    expect([kind, r.options.find((q) => q.on).key]).toEqual([kind, "up"]);
  }
});
test("a bend along the rolling direction is told", () => {
  const part = { ...plate, folds: [{ p1: [0, -15], p2: [0, 15], angle: 90, r: 1, up: true }] };
  expect(grainOf(plate, 0)).toBeNull();
  expect(grainOf(part, 0)).toBeCloseTo(90);
  expect(grainOf(part, 90)).toBeCloseTo(0);
  expect(grainOf(part, 150)).toBeCloseTo(60);
  expect(layOf({ part, S: 1, margins, v: { lay: "flat" } }).say).toEqual([]);
  expect(layOf({ part, S: 1, margins, v: { lay: "up" } }).say.join()).toMatch(/hadde/);
});
