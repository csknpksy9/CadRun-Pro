import { sceneExtras, stepExtras } from "./stepfile";
import { paintsOf } from "./looks";
import { closePart, freshIds, openPart } from "./parts";

const m = [0, -1, 0, 100, 1, 0, 0, 0, 0, 0, 1, 0]; // a quarter turn, then 100 along X
const hole = (id, x, y) => ({ id: id.split("/")[0], faces: [{ f: `${id}/x1`, i: 0, n: 1, t: "cylinder", r: 5, s: 0, c: 3, p: [x, y, 0], ax: { o: [x, y, 0], n: [0, 0, 1] } }], edgeGroups: [], indices: [0, 1, 2], positions: [x + 5, y, 0, x - 5, y, 0, x, y + 5, 10] });
const ref = { f: "b/x1", i: 0, n: 1, p: [10, 0, 0] };
const part = { name: "P", features: [{ id: "b", type: "imported", params: {} }], pmi: [{ id: "1", k: "dia", refs: [ref], v: 10, at: [30, 0, 5], tol: { t: "fit", code: "H7" } }], paint: [{ ref, k: "paint", color: "#112233" }], looks: { b: { k: "gloss", color: "#abcdef" } } };

test("sizes of a part alone and of one placed twice", () => {
  const one = stepExtras({ features: part.features, pmi: part.pmi, paint: part.paint, looks: part.looks }, [hole("b", 10, 0)]);
  expect(one.pmi[0]).toMatchObject({ v: 10, up: 0.015, lo: 0, name: "Ø10 H7" });
  expect([one.looks.b, one.paint[0].color]).toEqual(["#abcdef", "#112233"]);
  const c = (id) => ({ id, type: "component", params: { part: "p", m } }), two = stepExtras({ features: [c("c1"), c("c2")], parts: { p: part } }, [hole("c1/b", 100, 10)]);
  expect(two.pmi).toHaveLength(1);
  expect(two.lost).toBe(1); // c2 is not among the bodies
  expect(two.pmi[0]).toMatchObject({ refs: [{ f: "c1/b/x1" }], at: [100, 30, 5] });
  expect(two.looks["c1"]).toBe("#abcdef");
});
test("a face keeps its colour in its part and shows it where the part is placed", () => {
  const top = { features: [{ id: "c1", type: "component", params: { part: "p", m } }], parts: { p: part } };
  expect(paintsOf(top)[0].ref).toMatchObject({ f: "c1/b/x1", p: [100, 10, 0] });
  const open = openPart(top, "p");
  expect(open.paint).toBe(part.paint);
  expect(closePart(open).paint).toBeUndefined();
  let n = 0;
  const got = freshIds({ features: part.features, paint: part.paint }, () => `n${n++}`);
  expect(got.paint[0].ref.f).toBe(`${got.features[0].id}/x1`);
});
test("a scene file gets whole looks: chosen, given colour, material, then the colour on the screen", () => {
  const P = (id, more = {}) => ({ name: id, features: [{ id: `b${id}`, type: "box", params: {} }], ...more }), C = (id, part) => ({ id, type: "component", params: { part, m } });
  const doc = {
    features: ["a", "s", "r", "g", "n", "sub"].map((p) => C(`c${p}`, p)), mats: { bs: "Çelik", br: "Çelik", bg: "Çelik" }, paint: [{ ref: { f: "x", i: 0, n: 1 }, k: "chrome" }],
    parts: { a: P("a", { looks: { ba: { k: "glass" } } }), s: P("s"), r: P("r", { color: "#ff0000" }), g: P("g", { color: "#c0c0c0" }), n: P("n"), in: P("in", { color: "#00ff00" }), sub: { name: "sub", features: [C("i", "in")] } },
  };
  const { looks, paint } = sceneExtras(doc, ["ca", "cs", "cr", "cg", "cn", "csub"].map((id) => ({ id })));
  expect(looks.ca).toMatchObject({ name: "Cam", clear: 0.92, metal: 0 });
  expect(looks.cs).toMatchObject({ name: "Çelik, parlak", color: "#c4c9cf", metal: 1 });
  expect(looks.cr).toMatchObject({ color: "#ff0000", metal: 0.1 }); // paint on steel
  expect(looks.cg).toMatchObject({ color: "#c0c0c0", metal: 1 });
  expect(looks.cn.color).toMatch(/^#/);
  expect(looks.csub.color).toBe("#00ff00"); // the colour of a part deeper inside
  expect(paint).toEqual([{ ref: { f: "x", i: 0, n: 1 }, look: { name: "Krom", color: "#e8ebee", metal: 1, rough: 0.04 } }]);
});
