import { chamferAt, chamferNear, chamferDim, chamferTo, places, quickDims } from "./quickdim";
import { dimGeom } from "./dims";
import { drive } from "./drive";
import { gctx } from "./geom";
import keyed from "./testdata/keyed-shaft.json";

const line = (id, p1, p2, more) => ({ id, type: "line", layer: "0", p1, p2, ...more });
// Half outline of a turned part with its mirror image, faces drawn across: short steps, a groove and end chamfers, as in a view
const shaft = () => {
  const P = [[0, 14], [1, 15], [40, 15], [40, 20], [140, 20], [140, 17.5], [142, 17.5], [142, 16.5], [143.1, 16.5], [143.1, 17.5], [200, 17.5], [200, 15], [239, 15], [240, 14]], L = [];
  P.slice(1).forEach((p, i) => { L.push(line(`a${i}`, P[i], p, { view: "V" }), line(`b${i}`, [P[i][0], -P[i][1]], [p[0], -p[1]], { view: "V" })); });
  P.forEach(([x, y], i) => L.push(line(`f${i}`, [x, -y], [x, y], { view: "V" })));
  return [...L, line("ax", [-3, 0], [243, 0], { layer: "Eksen", view: "V" })];
};
let n = 0; const mk = (e) => ({ id: `d${n++}`, type: "dim", th: 2.5, layer: "0", ...e });
const o = { mk, gap: 7.5 }, val = (d) => +dimGeom(d).text.value.toFixed(3);
// No dimension line, arrow tail or text of one dimension lies on that of another
const apart = (D, k) => {
  const B = D.map((d) => { const g = dimGeom(d), on = g.dl[0][1 - k], l = g.lines.filter((q) => q.every((p) => Math.abs(p[1 - k] - on) < 1e-6)).flat().map((p) => p[k]); return { on, a: Math.min(...l, g.text.p[k] - g.text.w / 2), b: Math.max(...l, g.text.p[k] + g.text.w / 2) }; });
  B.forEach((x, i) => B.slice(i + 1).forEach((y) => expect(Math.abs(x.on - y.on) < 6 && x.a < y.b - 1e-6 && y.a < x.b - 1e-6).toBe(false)));
};
beforeEach(() => { gctx.anno = 1; gctx.prec = 2; gctx.dec = ","; });

test("steps are measured to the corners, chamfers once for all equal ones, and no dimension lies on another", () => {
  expect(places(shaft().slice(0, -1), 0).map((s) => s.at)).toEqual([0, 40, 140, 142, 143.1, 200, 240]);
  for (const c of [[100, -40], [100, 40]]) {
    const D = quickDims(shaft(), false, c, o);
    expect(D.map(val).sort((a, b) => a - b)).toEqual([1, 1.1, 2, 40, 40, 56.9, 100]);
    apart(D, 0);
    D.forEach((d) => expect(Math.sign(d.off[1])).toBe(Math.sign(c[1])));
  }
});
test("dimensions already drawn there are kept clear of", () => {
  const A = quickDims(shaft(), false, [100, -40], o), B = quickDims(shaft(), false, [100, -40], { ...o, there: A });
  apart([...A, ...B], 0);
});
test("across the axis of a turned part come diameters, one outside the other", () => {
  const D = quickDims(shaft(), true, [260, 0], { ...o, round: () => true });
  expect(D.map(val)).toEqual([30, 33, 35, 40]); expect(D.every((d) => d.pre === "Ø")).toBe(true); apart(D, 1);
  apart(quickDims(shaft(), true, [260, 0], o), 1); // not known to be round
});
test("of two views the one next to the picked place is measured", () => {
  const two = [...shaft(), line("z", [0, -80], [77, -80], { view: "W" })];
  expect(quickDims(two, false, [100, -95], o).map(val)).toEqual([77]);
});
test("a rounding is left out, a large slope is not", () => {
  const L = [line("a", [0, 0], [60, 0]), line("b", [60, 0], [60, 17]), { id: "r", type: "arc", c: [57, 17], r: 3, a0: 0, a1: Math.PI / 2 }, line("c", [57, 20], [20, 20]), line("d", [20, 20], [0, 0])];
  expect(places(L, 0).map((s) => +s.at.toFixed(6))).toEqual([0, 20, 60]);
});

const corner = () => [line("a", [0, 0], [48, 0]), line("c", [48, 0], [50, 2]), line("b", [50, 2], [50, 30])];
test("the pieces of an intersection curve in a view are not measured", () => {
  const k = [line("k1", [150, 18], [190, 18], { view: "V" }), { id: "k2", type: "polyline", view: "V", layer: "0", pts: [[190, 18], [192, 18.2], [195, 19]] }, { id: "k3", type: "polyline", view: "V", layer: "0", pts: [[193.7, 18.6], [193.5, 18.5]] }, { id: "k4", type: "arc", view: "V", layer: "0", c: [190, 35], r: 17, a0: -1.57, a1: -1.5 }, line("k5", [194.3, 18.8], [194.304, 18.801], { view: "V" })];
  expect(quickDims([...shaft(), ...k], false, [100, 40], o).map(val).sort((a, b) => a - b)).toEqual([1, 1.1, 2, 40, 40, 56.9, 100]);
});

test("a chamfer is written as size and angle", () => {
  const at = chamferAt([[48, 0], [50, 2]], corner()), d = mk(chamferDim(at, [49, -12]));
  expect(d.rotated).toBe("h"); expect(dimGeom(d).text.s).toBe("2×45°");
  expect(mk(chamferDim(at, [70, 1])).rotated).toBe("v");
  const steep = [line("a", [0, 0], [47, 0]), line("b", [50, 1.7320508], [50, 30])];
  expect(dimGeom(mk(chamferDim(chamferAt([[47, 0], [50, 1.7320508]], steep), [49, -12]))).text.s).toBe("3×30°");
  expect(chamferAt([[0, 0], [48, 0]], corner())).toBe(null);
  // a click beside a small chamfer finds it
  expect(chamferNear([46.5, 0], corner(), 4)).toMatchObject({ p1: [48, 0], p2: [50, 2] }); expect(chamferNear([20, 0], corner(), 4)).toBe(null);
});
test("another value resizes the chamfer and keeps its angle", () => {
  const E = corner(), d = mk(chamferDim(chamferAt(E[1].p1 && [E[1].p1, E[1].p2], E), [49, -12])), r = drive(d, 5, [...E, d]);
  expect(r.map.get("c")).toMatchObject({ p1: [45, 0], p2: [50, 5] }); expect(r.map.get("a").p2).toEqual([45, 0]); expect(r.map.get("b").p1).toEqual([50, 5]);
  expect(dimGeom(r.dim).text.s).toBe("5×45°");
  expect(chamferTo(d, 40, E).error).toBeTruthy();
  const p = [{ id: "p", type: "polyline", closed: true, layer: "0", pts: [[0, 0], [48, 0], [50, 2], [50, 30], [0, 30]] }];
  expect(drive(d, 4, [...p, d]).map.get("p").pts.slice(0, 4)).toEqual([[0, 0], [46, 0], [50, 4], [50, 30]]);
  expect(drive({ ...d, vs: 1 }, 5, [...E.map((e) => ({ ...e, view: "V" })), d]).error).toMatch(/modelde/);
});

// ---------- chamfers, roundings and keyways ----------
const texts = (D) => D.map((d) => dimGeom(d).text.s).sort(), rows = (D) => D.filter((d) => d.kind === "linear"), turned = { ...o, round: (v) => [28, 30, 35, 40, 10, 2].some((d) => Math.abs(d - v) < 1e-2) };
const view = (k) => keyed[k].map((e) => ({ ...e, id: `V:${e.id}`, view: "V" }));
// No text on another text, on a line of another dimension or on the part
const clear = (D, ents) => {
  const box = (g) => { const t = g.text, up = Math.abs(Math.sin(t.rot)) > 0.5; return up ? [t.p[0] - t.h, t.p[1] - t.w / 2, t.p[0], t.p[1] + t.w / 2] : [t.p[0] - t.w / 2, t.p[1], t.p[0] + t.w / 2, t.p[1] + t.h]; }, G = D.map((d) => dimGeom(d)), B = G.map(box);
  const on = (b, [p, q]) => Array.from({ length: 200 }, (_, i) => [0, 1].map((k) => p[k] + ((q[k] - p[k]) * i) / 199)).some((x) => x[0] > b[0] && x[0] < b[2] && x[1] > b[1] && x[1] < b[3]);
  B.forEach((b, i) => { G.forEach((g, j) => i !== j && g.lines.forEach((l) => D[i].kind === "radius" && expect(on(b, l)).toBe(false))); B.forEach((c, j) => i < j && expect(b[0] < c[2] && c[0] < b[2] && b[1] < c[3] && c[1] < b[3]).toBe(false)); ents.filter((e) => e.type === "line" && e.layer === "0").forEach((e) => expect(on(b, [e.p1, e.p2])).toBe(false)); });
};
test("a shaft with a keyway: its length and place, one chamfer and one radius for the equal ones", () => {
  for (const k of ["front", "top"]) for (const y of [245, 180]) {
    const E = view(k), D = quickDims(E, false, [155, y], turned);
    expect(texts(D)).toEqual(["100", "2× 1×45°", "3× R1", "4,5", "40", "40", "50", "60"]);
    apart(rows(D), 0); clear(D, E);
    // the radius stands on the other side of the part than the rows
    expect(Math.sign(D.find((d) => d.kind === "radius").off[1] - 212.14)).toBe(-Math.sign(y - 212.14));
    // once more: only the steps, which were always repeated
    expect(texts(quickDims(E, false, [155, y + Math.sign(y - 212) * 30], { ...turned, there: D }))).toEqual(["100", "40", "40", "60"]);
  }
});
test("across the shaft the keyway shows its width, or the size over its floor", () => {
  const A = quickDims(view("top"), true, [290, 212], turned), B = quickDims(view("front"), true, [290, 212], turned);
  expect(texts(A)).toEqual(["10", "Ø30", "Ø35", "Ø40"]); expect(texts(B)).toEqual(["30", "Ø30", "Ø35", "Ø40"]); apart(A, 1); apart(B, 1);
});
const Q = Math.PI / 2, arc = (id, c, r, q) => ({ id, type: "arc", layer: "0", c, r, a0: q * Q, a1: ((q + 1) % 4) * Q });
const plate = () => [line("a", [3, 0], [92, 0]), arc("r1", [92, 8], 8, 3), line("b", [100, 8], [100, 25]), line("c", [100, 25], [68, 25]), arc("r2", [68, 30], 5, 2), line("d", [63, 30], [63, 57]), line("e", [63, 57], [60, 60]), line("f", [60, 60], [8, 60]), arc("r3", [8, 52], 8, 1), line("g", [0, 52], [0, 3]), line("h", [0, 3], [3, 0])];
test("a plate: every corner counts, and a new value reaches all equal ones", () => {
  const E = plate(), D = quickDims(E, false, [50, -14], o);
  expect(texts(D)).toEqual(["2× 3×45°", "2× R8", "37", "63", "R5"]); clear(D, E);
  const R = D.find((d) => d.kind === "radius" && d.r === 8), a = drive(R, 10, [...E, ...D]);
  expect([a.map.get("r1").r, a.map.get("r3").r, a.map.get("r2")?.r ?? 5]).toEqual([10, 10, 5]); expect(dimGeom(a.dim || a.map.get(R.id)).text.s).toBe("2× R10");
  const C = D.find((d) => d.ch), b = drive(C, 5, [...E, ...D]);
  expect(dist(b.map.get("e"))).toBeCloseTo(5 * Math.SQRT2, 6); expect(dist(b.map.get("h"))).toBeCloseTo(5 * Math.SQRT2, 6); expect(dimGeom(b.dim).text.s).toBe("2× 5×45°");
  // across: what is there already does not come again
  expect(texts(quickDims(E, true, [114, 30], { ...o, there: D }))).toEqual(["25", "35"]);
});
const dist = (l) => Math.hypot(l.p1[0] - l.p2[0], l.p1[1] - l.p2[1]);
