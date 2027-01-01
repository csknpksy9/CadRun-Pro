import { autoValues, newCam, newSetup, plan } from "./cam";
import { faulty, sentTool, toolName } from "./camtools";
import { allOf, caution, covers, plain, slender, softer } from "./toolfit";

const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), cam = newCam("Çelik"), mill = newSetup(cam, "mill");
const short = { d: 10, l: 25, ds: 10, out: 28, hd: 28, hl: 40, ld: 2.8 }, neck = { d: 4, l: 10, dn: 3.8, ln: 30, ds: 4, out: 33, hd: 28, hl: 40, ld: 8.3 };
const pocket = (id, fit) => ({ k: "pocket", z: -30, h: 30, room: 6, corner: null, refs: [ref(id)], fit });
const by = (r, o) => r.tools.find((t) => t.id === o.tool);

test("one tool for two places is as long and as thin as both ask", () => {
  expect(allOf([neck, { ...neck, dn: 3.5, ln: 20, out: 40, hd: 12 }])).toMatchObject({ dn: 3.5, ln: 30, out: 40, hd: 12 });
  expect(covers({ k: "flat", ...neck }, neck)).toBe(true);
  expect(covers({ k: "flat", d: 4, l: 10 }, neck)).toBe(false);
});
test("a deep narrow pocket gets a tool of its own, a shallow one a common tool with its length out of the holder", () => {
  const r = plan([pocket("a", { clear: neck, wall: neck, share: 1 }), pocket("b", { clear: short, wall: short, share: 1 })], mill, cam), long = r.tools.filter((t) => t.made), std = r.tools.filter((t) => t.d === 10);
  expect(long).toHaveLength(1); // the same tool clears and finishes
  expect(long[0]).toMatchObject({ k: "flat", d: 4, ln: 30, dn: 3.8 });
  expect(toolName(long[0])).toContain("boyunlu 30 mm");
  expect(faulty(long[0])).toBeFalsy();
  expect(sentTool(long[0]).rest).toBeTruthy(); // its holder is checked against the part
  expect(std).toHaveLength(1);
  expect(std[0]).toMatchObject({ out: 28, hd: 28 });
  expect(std[0].made).toBeUndefined();
  expect(r.left).toEqual([]);
});
test("a place that no tool gets to is named with its reason and leaves no operation behind", () => {
  const r = plan([pocket("a", { why: "derin", h: 26, d: 0.8, ld: 31.9 }), pocket("b", { why: "dar", room: 0.2, h: 11 }), pocket("c", { done: 1 })], mill, cam);
  expect(r.ops).toEqual([]);
  expect(r.left.map((q) => q.why)).toEqual(["derin", "dar"]);
  expect(r.left[0].t).toContain("31,9 katı");
  expect(r.left[1].t).toContain("0,2 mm");
});
test("slender tools are marked and cut more gently", () => {
  const t = { k: "flat", ...neck, z: 3, mat: "carb", made: 1 }, stout = { ...t, made: undefined, ln: undefined, dn: undefined, out: undefined };
  expect(slender(t)).toBeCloseTo(8.25);
  expect(plain("flat", neck)).toBe(false);
  expect(caution(t)).toContain("Uzun takım");
  expect(caution({ ...t, ln: 50, out: 53 })).toContain("Özel takım");
  expect(caution(stout)).toBeNull();
  expect(softer(stout)).toBeNull();
  const c = { ...cam, tools: [t] }, a = autoValues({ k: "pocket" }, t, c), b = autoValues({ k: "pocket" }, stout, c);
  expect(a.f).toBeLessThan(b.f);
  expect(a.ap).toBeLessThan(b.ap);
});
test("a small hole through two walls in line is drilled only as deep as the near one", () => {
  const drill = { d: 2, l: 12, out: 15, hd: 28, hl: 40, ld: 7.5 }, spot = { d: 3, l: 6, out: 9, hd: 28, hl: 40, ld: 3 };
  const h = { k: "hole", d: 2, depth: 50, through: true, x: 0, y: 0, refs: [ref("n"), ref("f")], sink: null, bore: null, fit: { drill, spot, near: [ref("n")], far: [ref("f")], depth: 7 } };
  const r = plan([h], mill, cam), o = r.ops.find((q) => q.cycle === "drill" || q.cycle === "peck");
  expect([o.depth, o.refs.map((q) => q.f), by(r, o).d]).toEqual([7, ["n"], 2]);
});
