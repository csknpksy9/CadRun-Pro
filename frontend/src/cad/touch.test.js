import { LIFT, fingers } from "./touch";

const hand = (aims = null) => {
  const done = [], say = (k) => (...a) => done.push([k, ...a]);
  let late = null, t = 0;
  const f = fingers({ aims: () => aims, ...Object.fromEntries(["tap", "aim", "place", "press", "move", "lift", "pan", "zoom", "drop"].map((k) => [k, say(k)])) }, { later: (g) => ((late = g), 1), stop: () => { late = null; }, now: () => t });
  return { f, done, wait: () => late?.(), at: (x) => { t = x; } };
};

test("a short touch is a click, a second one soon after a double click", () => {
  const { f, done, at } = hand();
  f.down([[10, 10]]); f.up([]); at(200); f.down([[12, 10]]); f.up([]); at(300); f.down([[12, 10]]); f.up([]);
  expect(done).toEqual([["tap", [10, 10], false], ["tap", [12, 10], true], ["tap", [12, 10], false]]);
});
test("one finger moves the drawing while nothing is asked, a held one draws the window that selects", () => {
  const { f, done, wait } = hand();
  f.down([[10, 10]]); f.move([[14, 10]]); f.move([[40, 30]]); f.move([[45, 30]]); f.up([]);
  expect(done).toEqual([["pan", [26, 20]], ["pan", [5, 0]]]);
  done.length = 0;
  f.down([[10, 10]]); wait(); f.move([[60, 70]]); f.up([]);
  expect(done).toEqual([["press", [10, 10]], ["move", [60, 70]], ["lift", [60, 70]]]);
});
test("while a point is asked, the cross goes above the finger and the point is given when it leaves", () => {
  const { f, done } = hand("point");
  f.down([[10, 100]]); f.move([[50, 100]]); f.up([]);
  expect(done).toEqual([["aim", [50, 100 - LIFT]], ["place", [50, 100 - LIFT]]]);
});
test("a second finger takes the aim back and moves and zooms; the one that stays does nothing", () => {
  const { f, done } = hand("point");
  f.down([[0, 100]]); f.move([[50, 100]]); f.down([[50, 100], [150, 100]]); f.move([[0, 100], [200, 100]]); f.up([[0, 100]]); f.move([[30, 100]]); f.up([]);
  expect(done.map((d) => d[0])).toEqual(["aim", "drop", "zoom", "pan"]);
  expect(done[2]).toEqual(["zoom", 2, [100, 100]]);
});
test("a stroke follows the finger from its first touch", () => {
  const { f, done } = hand("ink");
  f.down([[1, 1]]); f.move([[2, 2]]); f.up([]);
  expect(done.map((d) => d[0])).toEqual(["press", "move", "lift"]);
});
