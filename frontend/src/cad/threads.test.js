import { THREADS, coreOf, matching, sizesOf, threadOf } from "./threads";

test("threads are found by the names people write", () => {
  for (const [w, n] of [["g3/8", "G 3/8"], ['G 3/8"', "G 3/8"], ["3/8 BSP", "G 3/8"], ["G1 1/4", "G 1 1/4"], ["g 1-1/4", "G 1 1/4"], ["M10x1", "M10×1"], ["M8", "M8"], ["M8x1.25", "M8"], ["m10×0,75", "M10×0.75"], ["tr20x4", "Tr 20×4"], ["Tr20", "Tr 20×4"], ["Pg 13,5", "Pg 13.5"], ["1/4-20 UNC", "1/4-20 UNC"], ["UNC 1/4", "1/4-20 UNC"], ["1/4 unf", "1/4-28 UNF"], ["#10-24 unc", "#10-24 UNC"], ["1/2-14 NPT", "NPT 1/2"], ["npt3/8", "NPT 3/8"], ["Rc 1/2", "Rc 1/2"], ["W 3/8", "BSW 3/8"], ["1 1/8-7 UNC", "1 1/8-7 UNC"]]) expect([w, threadOf(w)?.n]).toEqual([w, n]);
  for (const w of ["", "10", "G 3/7", "M11", "1/4-19 UNC", "abc", "M8x6"]) expect([w, threadOf(w)]).toEqual([w, null]);
  THREADS.forEach((t) => expect(threadOf(t.n)).toBe(t)); expect(new Set(THREADS.map((t) => t.n)).size).toBe(THREADS.length);
});
test("sizes are those of the standards, and every drill lies between core and outer diameter", () => {
  const g = threadOf("G 3/8"); expect(g).toMatchObject({ d: 16.662, P: 1.3368, drill: 15.25, a: 55, t: 0 }); expect(coreOf(g)).toBeCloseTo(14.95, 2); // ISO 228-1
  expect(threadOf("1/4-20 UNC")).toMatchObject({ d: 6.35, P: 1.27, drill: 5.1, a: 60 }); expect(threadOf("NPT 1/2").t).toBe(1 / 16);
  const tr = threadOf("Tr 20×4"); expect(coreOf(tr)).toBe(16); expect(tr.d - 2 * tr.ho).toBeCloseTo(15.5, 6);
  THREADS.forEach((t) => { expect([t.n, t.drill < t.d && t.drill > t.d - 2 * t.hi - (t.t ? 1.6 : 0.35)]).toEqual([t.n, true]); });
  expect(sizesOf("R", true)).toEqual([]);
});
test("a hole or shaft without a name is recognised by its size", () => {
  expect(matching(15.25, true)[0].n).toBe("G 3/8"); expect(matching(14.95, true)[0].n).toMatch(/G 3\/8|M16×1/); expect(matching(8.5, true)[0].n).toBe("M10"); expect(matching(16.662, false)[0].n).toBe("G 3/8"); expect(matching(20, false)[0].n).toBe("M20"); expect(matching(200, true)).toEqual([]);
});
