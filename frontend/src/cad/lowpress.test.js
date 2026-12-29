import { GRAVITYMETALS, solidTime } from "./gravity";
import { pressureOf } from "./lowpress";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { MOULDSAMPLE } from "./mould";
import { newDoc } from "./store";

const run = (v = {}) => solve("lowpress", { ...fresh("lowpress"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
const CASES = {
  one: {},
  thick: { s: 5 },
  aside: { part: { ...MOULDSAMPLE, top: [8, -4, 20, 8] } },
  other: { metal: "44200", u: 15 },
};

test("the pressure lifts the metal, fills the die and then holds", () => {
  expect(pressureOf(1000)).toBeCloseTo(2.4 * 9.81 * 1.2, 9); // kPa for one metre
  const r = run();
  const { p1, p2, p3 } = r.out.low;
  expect(p1).toBeCloseTo(pressureOf(900), 9);
  expect(p2).toBeGreaterThan(p1);
  expect(p3).toBeCloseTo(p2 + 25, 9);
  expect(p3).toBeGreaterThan(50); // as in the published example, 50 to 80 kPa
  expect(p3).toBeLessThan(80);
  expect(r.out.F).toBeGreaterThan((1.5 * p3 * r.out.part.proj) / 1000);
});
test("the sprue is slow enough and freezes after the wall", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const r = run(v);
    const { dg, dm, tg } = r.out.low;
    expect([k, row(r, "Yolluk ağzında hız")[1] <= 0.5005]).toEqual([k, true]);
    expect([k, tg > solidTime(r.out.q, r.out.s / 2, 340, 0.2)]).toEqual([k, true]);
    expect([k, dm > dg]).toEqual([k, true]);
    expect([k, row(r, "Çevrim")[1] > tg]).toEqual([k, true]);
  }
  expect(run({ u: 60 }).warn.join()).toMatch(/Yükselme hızı/);
  expect(run({ s: 2, w: 0, Td: 200, u: 5 }).warn.join()).toMatch(/donabilir/);
  expect(GRAVITYMETALS[42100].Tp).toBe(730); // the other die keeps its own
});
test("nothing in the halves meets", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { out: o } = run(v);
    const round = [
      ...o.posts.map((c) => [...c, o.db / 2]),
      ...o.back.map((c) => [...c, o.rp / 2]),
      ...o.bolts.map((c) => [...c, 6]),
      ...o.pins.map((c, i) => [c[0], c[1], o.pinD[i] / 2]),
    ];
    round.forEach((c, i) => {
      expect([k, i, Math.abs(c[0]) + c[2] < o.a / 2, Math.abs(c[1]) + c[2] < o.b / 2]).toEqual([k, i, true, true]);
      round
        .slice(0, i)
        .forEach((g, j) =>
          expect([k, i, j, Math.hypot(c[0] - g[0], c[1] - g[1]) > c[2] + g[2] + 1]).toEqual([k, i, j, true]),
        );
      for (const x of o.low.airLow) expect([k, i, x, Math.abs(c[0] - x) > c[2] + 5]).toEqual([k, i, x, true]);
    });
    for (const x of o.low.airUp) expect([k, x, Math.abs(x) > o.low.dm / 2 + 5]).toEqual([k, x, true]);
    expect(o.low.zUp + 5).toBeLessThan(o.hu - 5);
    expect(-o.low.zLow + 5).toBeLessThan(o.hl - 5);
  }
});
test("a side hole gets a core that a cylinder draws out of the fixed half", () => {
  const x = MOULDSAMPLE.box[3];
  for (const way of [1, -1]) {
    const slides = [{ way, y0: -7, y1: 9, top: 14, in: x - MOULDSAMPLE.s, out: x }];
    const { out: o } = run({ part: { ...MOULDSAMPLE, slides } });
    const c = o.side;
    expect(o.turn).toBe(way > 0 ? 0 : 180);
    expect(c.pulls).toBeGreaterThanOrEqual(1.5 * c.Q);
    expect(c.push).toBeLessThan(0.2 * c.pulls); // of the metal at its highest pressure
    expect(o.hu).toBeGreaterThanOrEqual(c.need);
    expect(o.a / 2).toBeGreaterThanOrEqual(c.x + c.long - o.shift[0] - 1e-6);
    o.posts.forEach((q) => expect(Math.abs(q[1] - (c.y - o.shift[1]))).toBeGreaterThan(c.half + o.db / 2));
  }
});
test("what this die cannot do is said", () => {
  expect(() => run({ part: { ...MOULDSAMPLE, side: 1 } })).toThrow(/yan delikler yalnız bir yanda/);
  expect(() => run({ part: { ...MOULDSAMPLE, top: null } })).toThrow(/düz bir yer/);
  expect(() => run({ s: 14 })).toThrow(/sığmıyor/);
  expect(() => run({ Td: 600 })).toThrow(/Kalıp sıcaklığı/);
  expect(() => run({ u: 0 })).toThrow(/Yükselme hızı/);
});
test("the die is complete, stands over the furnace and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "lowpress", name: "K", v: { ...fresh("lowpress"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    for (const what of [
      "Sabit kalıp yarımı",
      "Hareketli kalıp yarımı",
      "İtici pim",
      "Yolluk burcu",
      "Conta",
      "Hortum rakoru",
      "yolluğuyla",
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    expect([k, names.includes("besleyici")]).toEqual([k, false]);
    const height = (key) => spec.places.find((c) => c.key === key)?.m[11];
    expect(height("moving")).toBe(height("fixed")); // both are drawn from the parting plane
    expect(height("back")).toBeGreaterThan(height("fixed"));
    expect(height("front")).toBeLessThan(height("fixed"));
  }
});
