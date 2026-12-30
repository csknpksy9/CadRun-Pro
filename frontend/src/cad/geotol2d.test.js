import { add, gctx } from "./geom";
import { arrowOf, datumEnts, suggest2d } from "./geotol2d";
import { said } from "./geotol";

const L = (id, p1, p2, o) => ({ id, type: "line", layer: "0", p1, p2, ...o }), C = (id, c, r) => ({ id, type: "circle", layer: "0", c, r });
// a shaft Ø30 k6 × 40, Ø40 × 100, Ø30 k6 × 40 with a keyway in the middle, and a second view far away
const shaft = (tol = { t: "fit", code: "k6" }) => [
  ...[[0, 40, 15], [40, 140, 20], [140, 180, 15]].flatMap(([a, b, r], i) => [L(`t${i}`, [a, r], [b, r]), L(`u${i}`, [a, -r], [b, -r])]), ...[[0, 15], [40, 20], [140, 20], [180, 15]].map(([x, r], i) => L(`e${i}`, [x, -r], [x, r])),
  L("ax", [-5, 0], [185, 0], { layer: "Eksen" }),
  L("k1", [70, 6], [100, 6]), L("k2", [70, -6], [100, -6]), { id: "k3", type: "arc", layer: "0", c: [70, 0], r: 6, a0: Math.PI / 2, a1: -Math.PI / 2 }, { id: "k4", type: "arc", layer: "0", c: [100, 0], r: 6, a0: -Math.PI / 2, a1: Math.PI / 2 },
  { id: "d0", type: "dim", kind: "linear", rotated: "v", p1: [20, -15], p2: [20, 15], off: [20, 0], pre: "Ø", th: 2.5, tol }, { id: "d2", type: "dim", kind: "linear", rotated: "v", p1: [160, -15], p2: [160, 15], off: [160, 0], pre: "Ø", th: 2.5, tol }, C("far", [400, 0], 20)];
const plate = [L("a", [0, 0], [120, 0]), L("b", [120, 0], [120, 80]), L("c", [120, 80], [0, 80]), L("d", [0, 80], [0, 0]), C("h1", [20, 20], 5), C("h2", [100, 60], 5), C("h3", [60, 40], 15)];
const ask = (E, id, p) => suggest2d(E, E.find((e) => e.id === id), p), first = (...a) => said(ask(...a).list[0]);
beforeEach(() => { gctx.anno = 1; });

test("a shaft: seats by their common axis, shoulders, keyway", () => {
  const E = shaft();
  expect(first(E, "t0", [10, 15])).toMatch(/^⌭ \S+ \| ↗ \S+ A-B$/); expect(first(E, "u1", [60, -20])).toMatch(/^↗ \S+ A-B$/);
  expect(first(E, "e1", [40, 18])).toMatch(/^↗ \S+ A-B$/); expect(first(E, "k1", [80, 6])).toMatch(/^⌯ \S+ A$/);
  expect(first(E, "d0", [20, 3])).toBe(first(E, "t0", [10, 15]));
  // the datums stand on the lines of the diameters
  const g = ask(E, "t1", [60, 20]), D = datumEnts(g, g.list[0], 2.5, E); expect(D.map((d) => [d.letter, d.p])).toEqual([["A", [20, -15]], ["B", [160, -15]]]);
  // and are used again the next time
  expect(ask([...E, ...D], "e2", [140, 18]).list[0]).toMatchObject({ rows: [{ d: ["A-B"] }], datums: [] });
  // the only toleranced seat is what the others go by
  const one = shaft().filter((e) => e.id !== "d2"); expect(first(one, "t0", [10, 15])).toMatch(/^⌭ \S+$/); expect(ask(one, "t1", [60, 20]).list[0].datums.map((d) => d.on.lo)).toEqual([0]);
  // an axis tolerance points at the end of its size
  const o = ask(E, "t0", [10, 15]); expect(arrowOf(o, { rows: [{ v: "Ø0,01" }] }, E[0], [10, 15])).toEqual([20, 15]); expect(arrowOf(o, o.list[0], E[0], [10, 15.2])).toEqual([10, 15]);
});

test("a diameter without a size gets one for its datum, also in a drawing with another paper scale", () => {
  const E = shaft().filter((e) => e.type !== "dim");
  for (const k of [1, 2]) { gctx.anno = k; const g = ask(E, "t0", [10, 15]), D = datumEnts(g, g.list[0], 2.5, E); expect(D.map((d) => d.type)).toEqual(["dim", "sym"]); expect(D[0]).toMatchObject({ pre: "Ø", th: 2.5 }); expect([D[0].p1, D[0].p2].map((p) => p[1])).toEqual([-20, 20]); expect(Math.abs(D[1].p[1])).toBeCloseTo(20, 6); expect(D[1].p[0]).toBeCloseTo(D[0].off[0], 6); }
});

test("a plate: holes by two edges, edges to each other", () => {
  expect(first(plate, "h1", [25, 20])).toMatch(/^2× ⌖ Ø\S+ A B$/); expect(first(plate, "h3", [75, 40])).toMatch(/^⌖ Ø\S+ A B$/);
  const g = ask(plate, "h3", [75, 40]); expect(g.list[0].datums.map((d) => d.on.id)).toEqual(["a", "d"]);
  expect(first(plate, "b", [120, 30])).toMatch(/^⊥ \S+ A$/); expect(first(plate, "c", [30, 80])).toMatch(/^∥ \S+ A$/);
  const D = datumEnts(g, g.list[0], 2.5, plate); expect(D[0].p[1]).toBe(0); expect(D[0].q[1]).toBeLessThan(0); expect(D[1].q[0]).toBeLessThan(0);
  // the face named as datum in another view comes first
const side = [L("s1", [0, -60], [120, -60]), L("s2", [120, -60], [120, -40]), L("s3", [120, -40], [0, -40]), L("s4", [0, -40], [0, -60])], sign = (p) => ({ id: "s", type: "sym", kind: "datum", letter: "A", p, q: add(p, [0, -10]) });
  expect(first([...plate, ...side, sign([60, -60])], "h3", [75, 40])).toMatch(/A B C$/);
  // a datum of something else is not
  expect(first([...plate, ...side.map((l) => ({ ...l, p1: add(l.p1, [7, 0]), p2: add(l.p2, [7, 0]) })), sign([60, -60])], "h3", [75, 40])).toMatch(/B C$/); expect(first([...plate, ...side, sign([120, -50])], "h3", [75, 40])).toMatch(/Ø\S+ B C$/);
});

test("rings run true to each other, a lone circle is only round", () => {
  const E = [C("o", [0, 0], 40), C("i", [0, 0], 15), C("b", [25, 0], 3)];
  expect(first(E, "i", [15, 0])).toMatch(/^↗ \S+ A$/); expect(first(E, "o", [40, 0])).toMatch(/^○/); expect(first(E, "b", [28, 0])).toMatch(/^⌖ Ø\S+ A$/);
});

test("the border of a sheet is not taken for the part", () => {
  const F = [[0, 0], [390, 0], [390, 277], [0, 277]], frame = F.map((p, i) => L(`f${i}`, add(p, [-100, -100]), add(F[(i + 1) % 4], [-100, -100]))), E = [...frame, ...plate, L("o1", [200, 0], [230, 0]), L("o2", [230, 0], [230, 30])];
  expect(ask(E, "h3", [75, 40]).V.box).toEqual([0, 0, 120, 80]);
});
