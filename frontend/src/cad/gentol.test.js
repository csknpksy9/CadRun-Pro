import { gctx } from "./geom";
import { annoGeom } from "./symbols";
import { startRows, valueOf } from "./gentol";

test("what a value of the table is shown as", () => {
  expect(valueOf("⌓ 0,5 A B C")).toEqual({ frame: [{ c: "⌓", v: "0,5", d: ["A", "B", "C"] }] }); expect(valueOf("⌖ Ø 1 | A | B")).toEqual({ frame: [{ c: "⌖", v: "Ø1", d: ["A", "B"] }] });
  expect(valueOf("Ra 3,2")).toEqual({ rough: "Ra 3,2" }); expect(valueOf("±0,5")).toEqual({ text: "±0,5" }); expect(valueOf("⌓")).toEqual({ text: "⌓" }); expect(valueOf(undefined)).toEqual({ text: "" });
});
test("the start rows end with the size of the part and name the datums of the sheet", () => {
  const R = startRows("m", 280, ["A"]), lin = R.filter((r) => r.g === "Doğrusal ölçüler"); expect(lin.map((r) => r.v)).toEqual(["±0,1", "±0,1", "±0,2", "±0,3", "±0,5"]); expect(R.find((r) => r.n === "Delik konumu").v).toBe("⌖ Ø0,2 A");
  expect(startRows("v", 20)[0]).toMatchObject({ n: "3 – 6", v: "±0,5" }); expect(startRows("c", 9999).filter((r) => r.g === "Doğrusal ölçüler").length).toBe(8);
});
test("the table is drawn with every text inside its lines, equal groups once", () => {
  gctx.anno = 1; const rows = startRows("m", 400), g = annoGeom({ type: "sym", kind: "gentol", th: 2.5, p: [10, 100], title: "Genel toleranslar", head: ["Unsur", "Tolerans (mm)"], rows }), L = g.lines.flat(), X = L.map((p) => p[0]), Y = L.map((p) => p[1]);
  expect(Math.min(...X)).toBe(10); expect(Math.max(...Y)).toBe(100); expect(g.texts.filter((t) => t.s === "Doğrusal ölçüler").length).toBe(1); for (const t of g.texts) { expect(t.p[0]).toBeGreaterThan(10); expect(t.p[0]).toBeLessThan(Math.max(...X)); expect(t.p[1]).toBeGreaterThan(Math.min(...Y)); }
  expect(g.texts.filter((t) => t.s === "⌓").length).toBe(4);
  const two = annoGeom({ type: "sym", kind: "gentol", th: 2.5, p: [10, 100], title: "G", head: ["Unsur", "Tolerans (mm)"], rows, cols: 2 }), low = (q) => Math.min(...q.lines.flat().map((p) => p[1])); expect(100 - low(two)).toBeLessThan((100 - low(g)) * 0.65); for (const r of rows) expect(two.texts.filter((t) => t.s === r.n).length).toBeGreaterThanOrEqual(r.n ? 1 : 0);
});
