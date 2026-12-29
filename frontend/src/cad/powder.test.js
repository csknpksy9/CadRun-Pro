import { fresh } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { newDoc } from "./store";
import { circleLoop, plateLoop } from "./dieshape";
import { POWDERDIES, POWDERS, POWDERSAMPLE, playOf, pressureFor, shrunk } from "./powder";

const run = (v) => POWDERDIES.powder.run({ ...fresh("powder"), ...v });
const row = (r, n) => r.rows.find((x) => x[0] === n);
const part = (loops, hub, h) => ({ name: "P", powder: true, bends: 0, loops, hub, h });
const PLATE = part(
  [plateLoop(60, 40, 6), circleLoop([0, 0], 12), circleLoop([-22, 12], 6), circleLoop([22, -12], 6)],
  plateLoop(26, 26, 4),
  [6, 8],
);

test("the pressure follows the curve of the powder", () => {
  const { P } = POWDERS.fe;
  for (const [p, rho] of P) expect(pressureFor(P, rho)).toBeCloseTo(p, 9);
  expect(pressureFor(P, 6.94)).toBeCloseTo(500, 9);
  expect(pressureFor(P, 7.4)).toBeGreaterThan(800);
  expect(pressureFor(P, 6.6)).toBeLessThan(400);
});
test("a ring of the same steel acts with the insert like one thick wall", () => {
  const ins = { E: 210000, nu: 0.3 };
  const q = shrunk({ a: 20, b: 40, c: 80, d: 0, p: 500, ins });
  expect(q.bore).toBeCloseTo((500 * (80 ** 2 + 20 ** 2)) / (80 ** 2 - 20 ** 2), 6);
  // radial stress of the one thick wall at r = 40
  expect(q.ps).toBeCloseTo((500 * 20 ** 2 * (80 ** 2 / 40 ** 2 - 1)) / (80 ** 2 - 20 ** 2), 6);
  expect(shrunk({ a: 20, b: 40, c: 80, d: 0.05, p: 500, ins }).bore).toBeLessThan(q.bore);
});
test("force, filling and movement of the sample", () => {
  const r = run();
  const { out: o } = r;
  expect(r.warn).toEqual([]);
  const k = 1 / 1.003;
  expect(o.k).toBeCloseTo(k, 9);
  expect(o.H).toBeCloseTo(18 * k, 3);
  expect(o.F).toBeCloseTo((o.H * 7) / 2.98, 6);
  expect(o.N).toBeCloseTo((o.p * Math.PI * (22 ** 2 - 7 ** 2) * k * k) / 1000, 0);
  expect(o.Hd - o.F).toBeGreaterThanOrEqual(30); // the lower punches stay guided when the die is full
  expect(o.X * 2 + o.H).toBeCloseTo(o.F, 3);
  expect(o.press).toBeGreaterThanOrEqual(1.2 * o.N);
  expect(o.play).toBe(playOf(44));
  expect(row(r, "Kalıp deliğinde gerilme")[3]).toBe(true);
});
test("what powder cannot do is said", () => {
  expect(() => run({ rho: 7.8 })).toThrow(/yoğunluğa/);
  expect(run({ rho: 7.35 }).warn.join()).toMatch(/800 MPa/);
  expect(() => run({ part: part([circleLoop([0, 0], 30)], circleLoop([0, 0], 28.5), [5, 5]) })).toThrow(/Flanş/);
  expect(() => run({ part: part([circleLoop([0, 0], 30), circleLoop([0, 0], 29)], null, [5, 0]) })).toThrow(/duvar/);
  expect(run({ part: part([circleLoop([0, 0], 24), circleLoop([0, 0], 20)], null, [30, 0]) }).warn.join()).toMatch(
    /gevşek/,
  );
  expect(() => run({ part: { ...PLATE, loops: [PLATE.loops[0], circleLoop([-17, 0], 7)] } })).toThrow(/göbeğe/);
});
test("holes of the flange alone go beside the punch of the hub", () => {
  const { out: o } = run({ part: PLATE });
  expect(o.beside).toEqual([1, 2]);
  expect(o.footI.rb).toBeGreaterThan(Math.hypot(22, 12) + 3);
});
test("the die is complete and nothing in it is a broken number", () => {
  for (const [k, v] of Object.entries({
    hub: {},
    plate: { part: part([plateLoop(40, 24, 4), circleLoop([-11, 0], 8), circleLoop([11, 0], 8)], null, [9, 0]) },
    disc: { ins: "hss", part: part([circleLoop([0, 0], 20)], null, [8, 0]) },
    both: { part: PLATE },
  })) {
    let n = 0;
    const e = { id: "h1", kind: "powder", name: "K", v: { ...fresh("powder"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const w = withProject(d, e, projectFor(d, e), (x) => `${x}${++n}`);
    const all = JSON.stringify([w.doc.features, w.doc.parts]);
    expect([k, /NaN|undefined|:null/.test(all)]).toEqual([k, false]);
    for (const x of ["Üst zımba", "Kalıp göbeği", "Kalıp bileziği", "Alt plaka"]) expect(all).toContain(x);
    expect(all.includes("Flanş alt zımbası")).toBe(!!(v.part || POWDERSAMPLE).hub);
    expect(all.includes("Maça mili")).toBe(k !== "disc");
  }
});
