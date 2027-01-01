import { gctx } from "./geom";
import { itemsFor } from "./pmiview";
import { drawingSheet, refit } from "./views";
import { threadGroups, threadText } from "./threadnotes";
import { newCam, newSetup, plan, toolName } from "./cam";
import { threadOf } from "./threads";

const L = (a, b) => ({ t: "line", p1: a, p2: b });
const row = (o) => ({ id: "h", body: "b", face: "h/s", n: "G 3/8", inner: true, o: [20, 20, 30], dir: [0, 0, -1], len: 30, deep: 30, blind: false, r: 7.625, major: 16.662, minor: 14.95, P: 1.3368, a: 55, t: 0, g: 0, left: false, ...o });
// A plate of 100 × 60 × 30 with a G 3/8 through hole and two blind M8, seen from above and from the front
const ROWS = [row({}), ...[45, 65].map((x) => row({ id: "m", face: "m/s", n: "M8", o: [x, 20, 30], len: 16, deep: 20, blind: true, r: 3.4, major: 8, minor: 6.65, P: 1.25, a: 60 }))];
const arc = (c, r) => ({ t: "arc", c, r, a0: 1.69, a1: 6.16 });
const top = () => ({ id: "front", n: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], bbox: [0, 0, 100, 60], hidden: [], smooth: [], hatches: [], axes: [], rows: ROWS, visible: [L([0, 0], [100, 0]), L([100, 0], [100, 60]), L([100, 60], [0, 60]), L([0, 60], [0, 0]), ...ROWS.map((q) => ({ t: "circle", c: q.o.slice(0, 2), r: q.r }))],
  threads: ROWS.map((q, i) => ({ i, k: "end", p: q.o.slice(0, 2), d: [0, 0], vis: true, curves: [{ s: arc(q.o.slice(0, 2), q.major / 2), vis: true }] })) });
beforeEach(() => { gctx.anno = 1; });

test("the note of a thread names it, with the depth of the thread and of the hole where it ends", () => {
  gctx.dec = ",";
  expect(threadText(ROWS[0])).toBe("G 3/8"); expect(threadText(ROWS[1], 2)).toBe("2× M8 × 16 / Ø6,8 × 20"); expect(threadText(row({ left: true, len: 12 }))).toBe("G 3/8 LH × 12 / Ø15,25");
  expect(threadGroups(ROWS).map((g) => [g.id, g.L])).toEqual([["th:h", [0]], ["th:m", [1, 2]]]);
  expect(threadGroups(ROWS.map((q) => ({ ...q, placed: true })))).toEqual([]);
});
test("threads keep their size and their note at every scale of the sheet", () => {
  const M = { pmi: [], bodies: [], threads: true }, base = { layers: [], settings: { dimtxt: 2.5 } };
  const look = (E, k) => ({ r: E.filter((e) => e.thr).map((e) => +(e.r / k).toFixed(3)).sort(), text: E.filter((e) => /^th:/.test(e.pmi || "")).map((e) => e.text).sort(), wide: E.filter((e) => e.thr && !(e.lw < 0.35)).length });
  const want = { r: [4, 4, 8.331], text: ["2× M8 × 16 / Ø6,8 × 20", "G 3/8"], wide: 0 };
  for (const scale of [0.2, 0.5, 1, 2, 5]) {
    const got = [top()], l = drawingSheet({ id: "l", name: "R", scale, sheet: { paper: "A0", orient: "landscape", projection: 1 }, centers: true }, got, base, { at: (k) => itemsFor(M, got, k, 2.5, { rest: true }), notes: () => null }).layout;
    expect([scale, look(l.entities, scale)]).toEqual([scale, want]);
    for (const e of l.entities.filter((q) => /^th:/.test(q.pmi || ""))) { // the arrow stands on the thread line
      const n = Math.min(...l.entities.filter((q) => q.thr).map((q) => Math.abs(Math.hypot(e.pts[0][0] - q.c[0], e.pts[0][1] - q.c[1]) - q.r))); expect(n).toBeLessThan(1e-3 * scale + 1e-6);
    }
    for (const n of [0.5, 2, 10]) expect([scale, n, look(refit(l.entities, l.sheet, { ...l.sheet, scale: n }), n)]).toEqual([scale, n, want]);
  }
});

const cam = newCam("Çelik"), mill = newSetup(cam, "mill"), lathe = newSetup(cam, "turn"), th = (n, o = {}) => { const t = threadOf(n); return { n: t.n, d: t.d, pitch: t.P, a: t.a, t: t.t, h: t.hi, left: false, inner: true, r: t.drill / 2, z1: 0, z0: -20, part: false, blind: false, ...o }; };
const hole = (n, id, o) => { const t = th(n, o); return { k: "hole", d: 2 * t.r, depth: 20, top: 0, bot: -20, through: true, x: 0, y: 0, refs: [{ f: `${id}/s`, i: 0, n: 1, p: [0, 0, 0] }], sink: null, bore: null, th: t }; };
const ofKind = (r, k) => r.ops.filter((o) => o.k === k || o.cycle === k), toolOf = (r, o) => r.tools.find((t) => t.id === o.tool);

test("a tapped hole gets its drill and the tap of its own standard, a large one is milled", () => {
  const r = plan([hole("G 3/8", "a"), hole("1/4-20 UNC", "b"), hole("M8", "c", { part: true, z0: -12 }), hole("G 1 1/4", "d"), hole("NPT 1/2", "e")], mill, cam, { features: [] }), taps = ofKind(r, "tap");
  expect(taps.map((o) => toolName(toolOf(r, o))).sort()).toEqual(["Kılavuz 1/4-20 UNC", "Kılavuz G 3/8", "Kılavuz M8×1,25", "Kılavuz NPT 1/2"]);
  const g = toolOf(r, taps.find((o) => /G 3/.test(o.name))); expect(g).toMatchObject({ d: 16.662, pitch: 1.3368 });
  expect(ofKind(r, "drill").filter((o) => o.cycle === "drill").map((o) => toolOf(r, o).d)).toContain(15.25);
  expect(taps.find((o) => /M8/.test(o.name)).depth).toBe(12);
  const [m] = ofKind(r, "threadmill"); expect(m).toMatchObject({ std: "G 1 1/4", d: 41.91, a: 55 }); expect(toolOf(r, m)).toMatchObject({ k: "tmill", ang: 55 });
  expect(r.notes.join()).toContain("NPT 1/2 konik");
});
test("large tapered and trapezoidal threads are milled: one along its cone, the other in passes", () => {
  const r = plan([hole("NPT 2", "a"), hole("Tr 40×7", "b")], mill, cam, { features: [] }), [a, b] = ["NPT 2", "Tr 40×7"].map((n) => ofKind(r, "threadmill").find((o) => o.std === n));
  expect(a).toMatchObject({ t: 1 / 16, a: 60 }); expect(toolOf(r, a).rows || 1).toBe(1); expect(a.depth).toBeLessThanOrEqual(20);
  expect(b).toMatchObject({ a: 30, passes: 4 }); expect(toolOf(r, b)).toMatchObject({ k: "tmill", ang: 30 });
});
test("threads on the axis are cut on a lathe with the insert of their angle, from the side that is free", () => {
  const rows = [{ k: "thread", ...th("G 3/8"), clear: true, rear: true }, { k: "thread", ...th("Tr 20×4", { inner: false, r: 10, h: 2.25 }), clear: true, rear: true }, { k: "thread", ...th("M30", { inner: false, r: 15 }), clear: false, rear: true }];
  const r = plan(rows, lathe, cam, { features: [] }), T = ofKind(r, "thread");
  expect(T.map((o) => [o.std, !!o.inside, toolOf(r, o).ang, o.pitch])).toEqual([["G 3/8", true, 55, 1.3368], ["Tr 20×4", false, 30, 4]]);
  expect(T[0].pilot).toBe(15.25); expect(r.notes.join()).toContain("M30");
});
