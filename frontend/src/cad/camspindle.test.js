import { fitsMachine, newCam, newSetup, newTilt, plan, spindleOf } from "./cam";

// A round bar along X as the backend sends it, with flat ends; `box` gives a plate with a large hole instead
function round(R, L, o = [0, 0, 0], corner = 0) {
  const positions = [], indices = [], faces = [], N = 48, put = (...P) => P.forEach((p) => { indices.push(positions.length / 3); positions.push(p[0] + o[0], p[1] + o[1], p[2] + o[2]); });
  const at = (x, r, i) => [x, r * Math.cos((i * 2 * Math.PI) / N), r * Math.sin((i * 2 * Math.PI) / N)], face = (f, more, fn) => { const s = indices.length; fn(); faces.push({ f, i: 0, n: 1, p: o, s, c: indices.length - s, ...more }); };
  face("r/s/a", { t: "cylinder", r: R, ax: { o, n: [-1, 0, 0] } }, () => { for (let i = 0; i < N; i++) put(at(0, R, i), at(L, R, i), at(L, R, i + 1), at(0, R, i), at(L, R, i + 1), at(0, R, i + 1)); });
  for (const x of [0, L]) face(`r/s/${x}`, { t: "plane", fr: { o, n: [1, 0, 0] } }, () => { for (let i = 0; i < N; i++) put(at(x, corner || R, i), at(x, corner || R, i + 1), corner ? at(x, R, i) : [x, 0, 0]); });
  return { positions, indices, faces };
}
test("the axis of a turned part is found wherever it lies", () => {
  expect(spindleOf(round(20, 240))).toMatchObject({ dir: { f: "r/s/a" }, flip: 1, say: "X" });
  expect(spindleOf(round(20, 10, [50, 30, 0]))).toMatchObject({ say: "X" }); // a disc
  expect(spindleOf(round(20, 10, [0, 0, 0], 60))).toBeNull(); // a hole in a plate
  expect(spindleOf({ faces: [] })).toBeNull();
});
test("a clamping has to suit the machine", () => {
  const c = { ...newCam(), mach: { kind: "ty" } }, m = newSetup(c, "mill"), t = newSetup(c, "turn"), a = newTilt(c, t, {}), d = { ...c, setups: [m, t, a, newTilt(c, m, {})] };
  const fit = (kind) => d.setups.map((s) => fitsMachine({ ...d, mach: { kind } }, s));
  expect([fit("ty"), fit("mt"), fit("t2"), fit("m3"), fit("m5"), fit()]).toEqual([[false, true, true, false], [false, true, true, false], [false, true, false, false], [true, false, false, false], [true, false, false, true], [true, true, true, true]]);
});
test("a keyway is finished with a cutter that has room in it", () => {
  const c = newCam(), r = plan([{ k: "pocket", z: -5, h: 5, room: 12, corner: 6, refs: [{ f: "K/start", i: 0, n: 1, p: [0, 0, 0] }] }], newSetup(c, "mill"), c), o = r.ops.find((q) => q.k === "contour");
  expect(r.tools.find((t) => t.id === o.tool).d).toBeLessThan(12);
});
test("without a Y axis only keyways are milled from the side, with a cutter of their width", () => {
  const c = { ...newCam(), mach: { kind: "tc" } }, t = newSetup(c, "turn"), ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), r = plan([{ k: "top", z: 0, h: 2, refs: [ref("flat")] }, { k: "pocket", z: -5, h: 5, room: 12, corner: 6, refs: [ref("a")] }, { k: "pocket", z: -5, h: 5, room: 30, corner: 4, refs: [ref("b")] }], newTilt(c, t, {}), { ...c, setups: [t] }, { noY: true });
  expect(r.ops.map((o) => [o.k, o.refs[0].f, r.tools.find((q) => q.id === o.tool).d])).toEqual([["slot", "a", 12]]);
  expect(r.notes.some((n) => n.includes("Y ekseni"))).toBe(true);
});
