import { describe, expect, it } from "vitest";
import { KINDS, cutting, fitted, forDrawing, goneAt, holding, leaned, lineThrough, reachOf } from "./section3d";
import { STD_FRAMES, fromFrame } from "./solid";

const B = [{ bbox: [0, 0, 0, 100, 60, 20] }], F = { ...STD_FRAMES.XZ, o: [50, 30, 10] }; // looks from the front, n = -y
const q = (x) => fitted({ F, d: 0, flip: false, ...x }, B), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const gone = (s, p) => goneAt(cutting(s, 1000).groups, p);

describe("3D sections", () => {
  it("full: the side of the viewer goes, turned over the other one", () => {
    expect([gone(q({}), [10, 10, 5]), gone(q({}), [10, 50, 5])]).toEqual([true, false]);
    expect([gone(q({ flip: true }), [10, 10, 5]), gone(q({ flip: true }), [10, 50, 5])]).toEqual([false, true]);
  });
  it("half and corner", () => {
    expect([[90, 10, 5], [10, 10, 5], [90, 50, 5]].map((p) => gone(q({ kind: "half" }), p))).toEqual([true, false, false]);
    expect(gone(q({ kind: "half", side: -1 }), [10, 10, 5])).toBe(true);
    expect([[90, 10, 15], [90, 10, 5], [10, 10, 15]].map((p) => gone(q({ kind: "corner" }), p))).toEqual([true, false, false]);
  });
  it("step: runs through every hole and turns halfway between them", () => {
    const R = reachOf(B, F), line = lineThrough("step", [[30, 0, 15], [-30, 0, -10]], R, 0), s = q({ kind: "step", line });
    expect(line).toEqual([[-50, -10], [0, -10], [0, 15], [50, 15]]);
    // hole at x 20, y 40 and at x 80, y 15
    expect([[20, 39, 5], [20, 41, 5], [80, 14, 5], [80, 16, 5]].map((p) => gone(s, p))).toEqual([true, false, true, false]);
  });
  it("aligned: opens up and down, to the left and the right", () => {
    const R = reachOf(B, F);
    for (const [b, inside, kept] of [[[30, 0, 20], [70, 5, 5], [90, 28, 5]], [[30, 0, -20], [70, 32, 5], [70, 55, 5]], [[-30, 0, 20], [30, 5, 5], [10, 28, 5]], [[0, 0, 20], [40, 20, 5], [60, 20, 5]]]) {
      const s = q({ kind: "aligned", line: lineThrough("aligned", [[0, 0, 0], b], R, 0) });
      expect([gone(s, inside), gone(s, kept)]).toEqual([true, false]);
    }
  });
  it("local and slice", () => {
    for (const round of [false, true]) expect([[50, 10, 10], [50, 40, 10], [90, 10, 10]].map((p) => gone(q({ kind: "local", size: [20, 20], round }), p))).toEqual([true, false, false]);
    expect([25, 31, 40].map((y) => gone(q({ kind: "slice", t: 4 }), [50, y, 5]))).toEqual([true, false, true]);
  });
  it("every opened face has the part taken away before it and the model behind it", () => {
    for (const { k } of KINDS) for (const flip of [false, true]) for (const along of ["x", "y"]) for (const round of [false, true]) {
      const { groups, faces } = cutting(q({ kind: k, flip, along, round }), 1000);
      for (const f of faces) {
        for (const p of f.poly) expect(Math.abs(dot(f.n, p) - dot(f.n, f.p))).toBeLessThan(1e-6);
        const m = [0, 1, 2].map((i) => f.poly.reduce((s, p) => s + p[i], 0) / f.poly.length), near = (e) => m.map((v, i) => v + f.n[i] * e);
        expect([k, goneAt(groups, near(0.01)), goneAt(groups, near(-0.01))]).toEqual([k, true, false]);
      }
    }
  });
  it("tells the drawing the same section", () => {
    for (const k of ["full", "half", "step", "aligned", "local"]) for (const flip of [false, true]) for (const along of ["x", "y"]) {
      const s = q({ kind: k, flip, along, d: 3 }), d = forDrawing(s), { o, line, side, loop } = d.cut, y = [d.n[1] * d.x[2] - d.n[2] * d.x[1], d.n[2] * d.x[0] - d.n[0] * d.x[2], d.n[0] * d.x[1] - d.n[1] * d.x[0]];
      for (let i = 0; i < 300; i++) {
        const p = [(i * 37.3) % 100, (i * 23.71 + 0.007) % 60, (i * 7.93 + 0.013) % 20], r = p.map((v, j) => v - o[j]), u = dot(r, d.x), v = dot(r, y), w = dot(r, d.n), a = d.cut.along === "y" ? v : u;
        let g = w > 0;
        if (k === "half") g = g && a * side > 0;
        if (k === "local") g = g && Math.abs(u) < Math.max(...loop.map((l) => l[0])) && Math.abs(v) < Math.max(...loop.map((l) => l[1]));
        if (k === "step") g = w > (a < line[1][0] ? line[0][1] : line[2][1]);
        if (k === "aligned") { const [, , [a2, w2]] = line; g = w > (a * a2 > 0 ? (a / a2) * w2 : 0); }
        expect([k, flip, along, i, gone(s, p)]).toEqual([k, flip, along, i, g]);
      }
      if (k === "step") expect(line[0][0]).toBeLessThan(line[3][0]);
    }
    expect(forDrawing(q({ kind: "corner" }))).toBe(null);
  });
  it("leans a plane and turns it to hold an axis", () => {
    const G = leaned(F, 30, 20);
    for (const [a, b, v] of [["x", "y", 0], ["y", "n", 0], ["x", "n", 0], ["n", "n", 1], ["x", "x", 1]]) expect(dot(G[a], G[b])).toBeCloseTo(v, 9);
    expect(holding(F, [0, 0, 1]).along).toBe("x");
    expect(holding(F, [1, 0, 0]).along).toBe("y");
    expect(holding(F, [0, 1, 0]).F.n).toEqual([1, 0, 0]);
    expect(fromFrame(holding(F, [0, 1, 0]).F, 0, 0)).toEqual([50, 30, 10]);
  });
});
