// Injection moulds: the numbers behind the mould, where its parts stand and what it refuses
import { fresh, passes, solve } from "./machcalc";
import { MOULDSAMPLE, PLASTICS, coolingTime, farthest, pushOff } from "./mould";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("mould", { ...fresh("mould"), ...v }, mat);
// An open box w x l x h with the wall s, standing on its core
const tray = (w, l, h, s) => {
  const [a, b, c] = [w / 2 - s, l / 2 - s, h - s];
  const R = (x, y) => [
    [-x, -y],
    [x, -y],
    [x, y],
    [-x, y],
  ];
  const pins = [];
  for (let i = -8; i <= 8; i++)
    for (let j = -6; j <= 6; j++) {
      const x = (i / 8.5) * a;
      const y = (j / 6.5) * b;
      pins.push([x, y, c, Math.min(12, a - Math.abs(x), b - Math.abs(y))]);
    }
  return {
    name: "Kutu",
    mould: true,
    box: [-w / 2, -l / 2, 0, w / 2, l / 2, h],
    V: w * l * h - (8 * a * b * c) / 2,
    A: 2 * w * l + 2 * h * (w + l) + 4 * c * (a + b),
    proj: w * l,
    s,
    sm: s,
    side: 0,
    cores: [c],
    gate: { x: -w / 2, s: 1 },
    top: [0, 0, h, 12],
    pins,
    outline: [R(w / 2, l / 2), R(a, b)],
    way: "z",
    box2: [a, b, c],
  };
};
const CASES = {
  sample: {},
  one: { n: "1" },
  four: { n: "4" },
  big: { part: tray(160, 100, 40, 3), n: "1", plastic: "PC" },
  pair: { part: tray(120, 80, 30, 2.5), plastic: "PP" },
  thick: { part: tray(90, 90, 30, 5), plastic: "POM" },
};
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("cooling time and ejection force follow their formulas", () => {
  expect(coolingTime(2, PLASTICS.ABS)).toBeCloseTo(
    (4 / (Math.PI ** 2 * 0.09)) * Math.log((4 / Math.PI) * (175 / 29)),
    9,
  );
  expect(coolingTime(4, PLASTICS.PP) / coolingTime(2, PLASTICS.PP)).toBeCloseTo(4, 9); // it grows with the square of the wall
  expect(pushOff(0.4, 900, 0.006, 2, 18)).toBeCloseTo(0.4 * 900 * 0.006 * 2 * 2 * Math.PI * 18, 9);
});
test("the locking force is pressure times the area of the part and its runner", () => {
  const one = run({ n: "1", sh: 1 }).out;
  const two = run({ sh: 1 }).out;
  expect(one.F).toBeCloseTo(2400 * 1.01 ** 2 * 25 * 1.5, 3);
  expect(two.F).toBeGreaterThan(2 * one.F);
  expect(two.press * 1000).toBeGreaterThanOrEqual(two.F * 1.1);
});
test("pins, channels, screws and columns keep clear of one another", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    ok("pins", o.pins.length >= 3);
    o.pins.forEach((p, i) => {
      ok("in a flat place", p[3] >= o.dpin / 2);
      o.cool.forEach((x) => ok("channel", Math.abs(p[0] - x) >= o.dpin / 2 + o.d / 2 + 2));
      o.hold.forEach((h) => ok("screw", far(p, h) > o.dpin / 2 + o.inM / 2));
      o.pins.slice(i + 1).forEach((q) => ok("pin", far(p, q) >= 2 * o.dpin));
    });
    o.cool.forEach((x) => {
      ok("channel in the insert", Math.abs(x) + o.d / 2 < o.a / 2);
      if (o.n === 1) ok("sprue bush", Math.abs(x) > o.shankD / 2 + o.d / 2);
      o.hold.forEach((h) => ok("channel and screw", Math.abs(x - h[0]) > o.d / 2 + o.inM / 2));
    });
    for (const s of o.sup)
      for (const [cx, cy, t] of o.cav)
        for (const p of o.pins) ok("support", far(s, [cx + t * p[0], cy + t * p[1]]) > o.dsup / 2 + o.pinHead / 2);
    for (const c of o.posts)
      ok("column beside the inserts", Math.abs(c[0]) - o.db / 2 > o.Xi || Math.abs(c[1]) - o.db / 2 > o.Yi);
    ok(
      "the part is over the lower channels and under the upper ones",
      o.zu - o.d / 2 > o.box[5] && o.zl + o.d / 2 < Math.min(0, o.box[2]),
    );
    ok("travel", o.travel > Math.max(...o.part.cores) && o.e1 + o.e2 + o.travel + o.rest <= o.H);
    ok("plates", o.T1 > o.hu && o.T2 > o.hl);
  }
});
test("cavities lie on both sides of the sprue and look at it", () => {
  expect(run({ n: "1" }).out.cav).toEqual([[0, 0, 1]]);
  for (const n of ["2", "4"]) {
    const { cav } = run({ n }).out;
    expect(cav).toHaveLength(+n);
    expect(cav.every(([x, , t]) => Math.sign(x) === t)).toBe(true);
    expect(cav.reduce((s, c) => s + c[0], 0)).toBeCloseTo(0, 9);
    expect(cav.reduce((s, c) => s + c[1], 0)).toBeCloseTo(0, 9);
  }
});
test("parts that this mould cannot make are refused with the reason", () => {
  expect(() => run({ part: { ...MOULDSAMPLE, side: 1 } })).toThrow(/yan maçasızdır/);
  expect(() => run({ part: { ...MOULDSAMPLE, gate: null } })).toThrow(/tek gözlü/);
  expect(() => run({ n: "1", part: { ...MOULDSAMPLE, top: null } })).toThrow(/2 gözlü/);
  expect(() => run({ part: { ...MOULDSAMPLE, pins: [] } })).toThrow(/sıyırıcı/);
  expect(() => run({ s: 20 })).toThrow(/0,4 ile 12/);
  expect(() => run({ n: "4", part: tray(400, 300, 40, 3) })).toThrow(/sığmıyor|makineyi aşıyor/);
});
test("a long way for the melt fails the check", () => {
  expect(passes(run({}))).toBe(true);
  expect(passes(run({ part: tray(260, 200, 30, 0.8), n: "1" }))).toBe(false);
});
test("points are spread as far from one another as can be", () => {
  expect(
    farthest(
      [
        [0, 0],
        [1, 0],
        [10, 0],
        [5, 0],
      ],
      3,
      0,
    ),
  ).toEqual([
    [10, 0],
    [0, 0],
    [5, 0],
  ]);
  expect(
    farthest(
      [
        [0, 0],
        [1, 0],
      ],
      5,
      3,
    ),
  ).toHaveLength(1);
});
test("the mould is complete and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "mould", name: "K", v: { ...fresh("mould"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    expect([k, w.doc.features.some((f) => JSON.stringify(f).includes(":null"))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    for (const what of [
      "Erkek lokma",
      "Dişi lokma",
      "Dişi plaka",
      "Erkek plaka",
      "Ayak",
      "İtici plaka",
      "İtici tutucu plaka",
      "Ön bağlama plakası",
      "Arka bağlama plakası",
      "Yolluk burcu",
      "Merkezleme bileziği",
      "Kılavuz sütun",
      "Kılavuz burç",
      "İtici pim",
      "Geri itme pimi",
      "O-ring",
      "Hortum rakoru",
      "Cıvata",
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
  }
});
