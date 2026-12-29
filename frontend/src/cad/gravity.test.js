import { GRAVITYMETALS, riserM, solidTime } from "./gravity";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { MOULDSAMPLE } from "./mould";
import { newDoc } from "./store";

const run = (v = {}) => solve("gravity", { ...fresh("gravity"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
// the sample with one side hole through its right wall
const HOLED = (way) => {
  const x = Math.max(...MOULDSAMPLE.outline[0].map((c) => c[0]));
  return { ...MOULDSAMPLE, slides: [{ way, y0: -7, y1: 9, top: 14, in: x - MOULDSAMPLE.s, out: x }] };
};
const CASES = {
  holed: { part: HOLED(1) },
  turned: { part: HOLED(-1) },
  one: {},
  side: { up: "x" },
  down: { up: "-y" },
  other: { up: "-x", metal: "44200" },
  thick: { s: 5 },
};

test("solidification follows wall, coating and die temperature", () => {
  const q = GRAVITYMETALS[42100];
  const t = solidTime(q, 2.5, 320, 0.2);
  expect(t).toBeGreaterThan(3);
  expect(t).toBeLessThan(20);
  expect(solidTime(q, 5, 320, 0.2)).toBeGreaterThan(2 * t);
  expect(solidTime(q, 2.5, 320, 0.5)).toBeGreaterThan(1.3 * t);
  expect(solidTime(q, 2.5, 400, 0.2)).toBeGreaterThan(t);
  // without a coating: gap·4459·t^0,56/0,56 is the heat of the wall
  const bare = solidTime(q, 2.5, 320, 0);
  expect((265 * 4459 * bare ** 0.56) / 0.56 / (q.rho * 2.5 * (q.L + q.c * 145) * 1000)).toBeCloseTo(1, 1);
  expect(riserM(40)).toBeCloseTo((40 * 60) / 280, 9);
});
test("the metal enters slowly and the risers outlast the wall", () => {
  const r = run();
  const [hg, tg] = r.out.gate;
  expect(row(r, "Yolluk ağzında hız")[1]).toBeLessThanOrEqual(0.51);
  expect(hg * tg).toBeGreaterThan(0);
  expect(row(r, "Besleyicinin katılaşması")[1]).toBeGreaterThan(1.44 * row(r, "Duvarın katılaşması")[1]);
  const { V } = r.out.risers;
  const beta = GRAVITYMETALS[42100].beta;
  expect(0.14 * V).toBeGreaterThanOrEqual(beta * (MOULDSAMPLE.V * r.out.k ** 3 + V) - 1e-6);
  expect(r.out.rt).toBeGreaterThan(r.out.rb);
  expect(run({ t: 0.3 }).warn.join()).toMatch(/oksit/);
  expect(run({ t: 30 }).warn.join()).toMatch(/donabilir/);
  expect(run({ s: 5, t: 3 }).warn.join()).not.toMatch(/donabilir|en az 3 mm/);
});
test("nothing in the halves meets, however the part stands", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { out: o } = run(v);
    const holes = [
      ...o.posts.map((c) => [...c, o.db / 2]),
      ...o.back.map((c) => [...c, o.rp / 2]),
      ...o.bolts.map((c) => [...c, 6]),
      ...o.pins.map((c, i) => [c[0], c[1], o.pinD[i] / 2]),
    ];
    holes.forEach((c, i) => {
      expect([k, i, Math.abs(c[0]) + c[2] < o.a / 2, Math.abs(c[1]) + c[2] < o.b / 2]).toEqual([k, i, true, true]);
      holes
        .slice(0, i)
        .forEach((g, j) =>
          expect([k, i, j, Math.hypot(c[0] - g[0], c[1] - g[1]) > c[2] + g[2] + 1]).toEqual([k, i, j, true]),
        );
    });
    o.pins.forEach((c) => expect([k, Math.abs(c[0]) + 8 < o.E / 2]).toEqual([k, true]));
    // the risers and the sprue end at the top of the die
    const tops = o.metalwork.filter((c) => c.t === "post").map((c) => c.y + c.h - o.shift[1]);
    tops.forEach((y) => expect(y).toBeLessThanOrEqual(o.b / 2 + 1e-3));
    expect(Math.max(...tops)).toBeCloseTo(o.b / 2, 3);
  }
});
test("a side hole gets a core that the cylinder draws before the die opens", () => {
  expect(run().out.side).toBeFalsy();
  for (const way of [1, -1]) {
    const c = run({ part: HOLED(way) }).out.side;
    expect(c.pulls).toBeCloseTo(((Math.PI * (c.B ** 2 - c.R ** 2)) / 4) * 10, 3); // 100 bar
    expect(c.pulls).toBeGreaterThanOrEqual(1.5 * c.Q);
    expect(c.S).toBeGreaterThanOrEqual(MOULDSAMPLE.s + 5);
    expect(c.long).toBeGreaterThanOrEqual(c.S + 20);
    expect(c.push).toBeLessThan(0.1 * c.pulls); // the metal does not move it
  }
  expect(run({ part: HOLED(1), ph: 40 }).out.side.B).toBeGreaterThanOrEqual(run({ part: HOLED(1) }).out.side.B);
});
test("what this die cannot do is said", () => {
  expect(() => run({ part: { ...MOULDSAMPLE, side: 1 } })).toThrow(/yan delikler yalnız bir yanda/);
  expect(() => run({ part: HOLED(1), up: "x" })).toThrow(/Yan delikli parça bu kalıpta/);
  expect(() => run({ part: HOLED(1), ph: 5 })).toThrow(/20 ile 250 bar/);
  expect(() => run({ s: 1 })).toThrow(/Et kalınlığı/);
  expect(() => run({ Td: 600 })).toThrow(/Kalıp sıcaklığı/);
  expect(() => run({ wall: 5 })).toThrow(/Kalıp duvarı/);
});
test("the die is complete and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "gravity", name: "K", v: { ...fresh("gravity"), ...v }, at: [0, 0, 0] };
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
      "Geri itme pimi",
      "Kılavuz sütun",
      "Ayak",
      "besleyicisiyle",
      ...(v.part ? ["Yan maça", "silindir"] : []),
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
  }
});
