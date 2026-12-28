// Bending dies: worked examples of the source, the bends of a part, and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { BENTSAMPLE, waysOf } from "./diebend";
import { circleLoop, plateLoop, points, sheetOf, turnedOver } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const G = 9.80665;
const mat = (n) => material(newDoc(), n);
const run = (v) => solve("diebend", { ...fresh("diebend"), ...v }, mat);
const value = (r, l) => r.rows.find(([n]) => n.startsWith(l))[1];
const fold = (x, h, o = {}) => ({ p1: [x, -h], p2: [x, h], angle: 90, r: 3, up: true, ...o });
const plate = (w, h, ...folds) => ({ name: "Parça", loops: [plateLoop(w, h, 1)], folds });
const CASES = {
  sample: {},
  one: { way: "V1" },
  ell: { way: "L1" },
  other: { way: "L2", other: 1 },
  plainell: {
    way: "L1",
    part: {
      name: "Köşebent",
      bends: 1,
      loops: [plateLoop(90, 50, 2)],
      folds: [{ p1: [15, -25], p2: [15, 25], angle: 90, r: 2, up: false }],
    },
    S: 1.5,
  },
  pins: { pad: "pin" },
  down: {
    S: 1,
    part: {
      ...plate(90, 60, fold(-10, 30, { angle: 60, up: false, r: 2 })),
      loops: [plateLoop(90, 60, 2), circleLoop([30, 0], 8)],
    },
  },
  long: { S: 3, part: plate(260, 200, fold(-60, 100, { r: 4 }), fold(50, 100, { r: 4 })) },
  narrow: { S: 1, part: plate(60, 20, fold(-9, 10, { r: 1 }), fold(9, 10, { r: 1 })) },
  thick: { S: 5, guide: "free", part: plate(180, 150, fold(10, 75, { r: 8 })) },
};

test("a V die agrees with the worked examples", () => {
  // 4 mm, 110 mm long, 37 kg/mm², mouth 85 mm, radius 20 mm: 920 kg, 1840 kg at the end, a stroke of 33.1 mm, 19.5 kgm
  const r = run({ mat: "", Rm: 37 * G, S: 4, wby: "own", W: 85, part: plate(260, 110, fold(0, 55, { r: 20 })) });
  expect(Math.abs((value(r, "Bükme kuvveti") * 1000) / G - 920)).toBeLessThan(10);
  expect(Math.abs((value(r, "Son bükme") * 1000) / G - 1840)).toBeLessThan(20);
  expect(r.out.stroke).toBeCloseTo(33.1, 1);
  expect(value(r, "Bükme işi") / G).toBeCloseTo(19.5, 0);
  // springback of 2 mm steel bent to 6 mm: a radius of 5.86 and 88° read from a diagram, which lies up to 2° beside the formula that is used here
  const s = run({ mat: "", Rm: 42 * G, S: 2, part: plate(120, 60, fold(0, 30, { r: 6 })) }).out.g;
  expect(Math.abs(s.r1 - 5.86)).toBeLessThan(0.15);
  expect(Math.abs(s.be - 88)).toBeLessThan(2);
});
test("a U die agrees with the worked example", () => {
  // 5 mm, 34 kg/mm², both bends together 1776 mm: 66422 kg, 86348 kg with the counter pressure
  const r = run({
    mat: "",
    Rm: 34 * G,
    S: 5,
    pad: "pin",
    part: plate(300, 888, fold(-90, 444, { r: 5 }), fold(90, 444, { r: 5 })),
  });
  expect(Math.abs((value(r, "Bükme kuvveti") * 1000) / G - 66422)).toBeLessThan(5);
  expect(Math.abs((value(r, "Son bükme") * 1000) / G - 86348)).toBeLessThan(10);
});
test("bends that one stroke can make are found", () => {
  expect(waysOf(BENTSAMPLE).map((w) => w.id)).toEqual(["U1-2", "V1", "V2", "L1", "L2"]);
  for (const o of [{ up: false }, { angle: 60 }, { p1: [-20, 40], p2: [20, 40] }, { r: 5 }])
    expect(
      waysOf(plate(200, 100, fold(-30, 20), fold(30, 20, o)))
        .map((w) => w.kind)
        .filter((k) => k !== "L"),
    ).toEqual(["V", "V"]);
  expect(waysOf(plate(90, 40, fold(0, 20, { angle: 180 }))).map((w) => w.kind)).toEqual(["L"]);
});
test("the bend lines stay with the sheet when it is centred and turned over", () => {
  const at = plateLoop(80, 40, 2).map((c) =>
    Object.fromEntries(
      Object.entries(c).map(([k, v]) => [k, ["p1", "p2", "c"].includes(k) ? [v[0] + 100, v[1] + 50] : v]),
    ),
  );
  const q = sheetOf(at, [{ p1: [110, 30], p2: [110, 70], angle: 90, r: 2, up: true }]);
  expect(q.folds[0].p1[0]).toBeCloseTo(10, 6);
  expect(q.folds[0].p1[1]).toBeCloseTo(-20, 6);
  const b = turnedOver(q).folds[0];
  expect(b.p1[0]).toBeCloseTo(-10, 6);
  expect(b.up).toBe(false);
});
test("each kind of die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h1", kind: "diebend", name: "K", v: { ...fresh("diebend"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const r = run(v);
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(r)]).toEqual([k, true]);
    for (const p of [
      "bottom",
      "punch",
      "top",
      "part",
      "gauge",
      ...(r.out.U ? ["jawr", "jawl", "cheek", "pad"] : ["die"]),
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect([k, K.includes("spring")]).toEqual([k, ["sample", "ell", "other", "plainell"].includes(k)]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    expect(JSON.stringify(r.section)).not.toMatch(/NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
test("a single square bend is made on one side against a heel", () => {
  const u = run({});
  const l = run({ way: "L1" });
  const o = run({ way: "L1", other: 1 });
  const b = (r) => {
    const X = points(r.out.loops[0]).map((p) => p[0]);
    return [Math.min(...X), Math.max(...X)];
  };
  expect(l.out.g.Pz * 2).toBeCloseTo(u.out.g.Pz, 6);
  expect(l.out.heel).toBeGreaterThan(l.out.S);
  expect(l.out.pegs.length).toBe(2);
  for (const r of [l, o]) {
    const [x0] = b(r);
    const { g, pegs, F, S, r: ri } = r.out;
    expect(x0).toBeGreaterThan(-g.back);
    expect(F[0].x - (Math.PI / 4) * (ri + 0.44 * S) + ri).toBeCloseTo(g.w / 2, 6);
    pegs.forEach((p) => expect(p.x).toBeLessThan(F[0].x - ri));
  } // the flat leg fits between the walls, the bent one runs up the punch
  expect(l.out.g.legs[0][1]).toBeLessThan(o.out.g.legs[0][1]);
});
test("what cannot be made is told", () => {
  expect(() => run({ part: plate(50, 50) })).toThrow(/büküm yok/);
  expect(() => run({ part: null })).toThrow(/modelden/);
  expect(() => run({ S: 20 })).toThrow(/kalınlığı/);
  expect(() => run({ part: plate(80, 40, fold(-5, 20), fold(5, 20)) })).toThrow(/yakın|dar|en az/);
  expect(run({ way: "V1" }).warn.join()).toMatch(/Kalan 1 büküm/);
});
