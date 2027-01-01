// Injection moulds: the numbers behind the mould, where its parts stand and what it refuses
import { HOT, heating, manifoldLine, nozzleFor } from "./mouldhot";
import { LOAD, RESINS, chamber, deepPressure, heaters, pot, potSize } from "./mouldset";
import { PLATE3, pointGate } from "./mould3";
import { fresh, passes, solve } from "./machcalc";
import { MOULDSAMPLE, PLASTICS, coolingTime, farthest, pushOff } from "./mould";
import { angleD, on } from "./mouldslide";
import { faces, plan } from "./mouldlift";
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
const HOLE = { way: 1, y0: -8, y1: 8, top: 18, in: 28, out: 30 };
const SIDED = { ...MOULDSAMPLE, slides: [HOLE] };
const SLIDES = {
  slide1: { part: SIDED, n: "1" },
  slide2: { part: SIDED },
  slide4: { part: SIDED, n: "4" },
  slides: { part: { ...MOULDSAMPLE, slides: [HOLE, { ...HOLE, way: -1, y0: -3, y1: 13 }] }, n: "1" },
  deep: { part: { ...tray(120, 120, 40, 3), slides: [{ way: 1, y0: -51, y1: 51, top: 36, in: 36, out: 60 }] } },
};
const HOOK = { way: 1, y0: -9, y1: 9, tip: 25, root: 28, low: 8, top: 18 };
const HOOKED = {
  hook1: { part: { ...MOULDSAMPLE, side: 1, lifts: [HOOK] }, n: "1" },
  hook2: { part: { ...MOULDSAMPLE, side: 1, lifts: [HOOK] } },
  hook4: { part: { ...MOULDSAMPLE, side: 1, lifts: [HOOK] }, n: "4" },
  hooks: { part: { ...MOULDSAMPLE, side: 2, lifts: [HOOK, { ...HOOK, way: -1 }] }, n: "1" },
};
const DRAWN = Object.fromEntries(Object.entries(SLIDES).map(([k, v]) => [`hyd${k}`, { ...v, drive: "hyd" }]));
const STRIPPED = {
  strip1: { eject: "plate", n: "1" },
  strip2: { eject: "plate" },
  strip4: { eject: "plate", n: "4", plastic: "PP" },
};
const THREE = {
  three2: { runner: "top" },
  three4: { runner: "top", n: "4", plastic: "PP" },
  threeBig: { runner: "top", part: tray(120, 80, 30, 2.5) },
  threeAside: { runner: "top", part: { ...MOULDSAMPLE, top: [10, 4, 20, 6] } }, // over a channel, unless that steps aside
};
const HEATED = {
  hot2: { runner: "hot" },
  hot4: { runner: "hot", n: "4", plastic: "PC" },
  hotBig: { runner: "hot", part: tray(120, 80, 30, 2.5) },
  hotAside: { runner: "hot", n: "4", part: { ...MOULDSAMPLE, top: [10, 4, 20, 6] } },
};
const WARM = {
  press1: { n: "1" },
  press2: { n: "2", part: tray(60, 100, 20, 2.5) },
  press4: { n: "4", plastic: "MF" },
  pot1: { n: "1", process: "transfer" },
  pot2: { n: "2", process: "transfer", part: tray(60, 100, 20, 2.5) },
  pot4: { n: "4", process: "transfer", plastic: "UP" },
};
const warm = (v) => solve("thermoset", { ...fresh("thermoset"), ...v }, mat);
const at = (v, key) => {
  const e = { id: "h", kind: "thermoset", name: "K", v: { ...fresh("thermoset"), ...v }, at: [0, 0, 0] };
  const spec = projectFor({ ...newDoc(), mech: [e] }, e);
  return spec.places.filter((p) => p.key === key).map((p) => p.m[11]);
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
  expect(() => run({ part: { ...MOULDSAMPLE, side: 1 } })).toThrow(/çıkmayan 1 yer/);
  expect(() => run({ part: { ...MOULDSAMPLE, gate: null } })).toThrow(/tek gözlü/);
  expect(() => run({ n: "1", part: { ...MOULDSAMPLE, top: null } })).toThrow(/2 gözlü/);
  expect(() => run({ part: { ...MOULDSAMPLE, pins: [] } })).toThrow(/sıyırıcı/);
  expect(() => run({ s: 20 })).toThrow(/0,4 ile 12/);
  expect(() => run({ n: "4", part: tray(400, 300, 40, 3) })).toThrow(/sığmıyor|makineyi aşıyor/);
});
test("the angle pin bears its load and lets go when the slide has gone its way", () => {
  const Q = 5000;
  const d = angleD(Q, 40, 20);
  const M = (Q * 40) / Math.cos((20 * Math.PI) / 180) ** 2;
  expect(M / (0.1 * d ** 3)).toBeCloseTo(300, 6);
  for (const v of Object.values(SLIDES)) {
    const { slide: g } = run(v).out;
    const t = Math.tan((g.al * Math.PI) / 180);
    expect(g.d).toBeGreaterThanOrEqual(g.least);
    expect((g.hb - g.tip) * t).toBeCloseTo(g.S + 1, 1); // 1 mm: the play of the pin in its hole
    expect(g.be).toBeGreaterThan(g.al);
    g.wins.forEach((w) => expect(g.S).toBeGreaterThanOrEqual(w.out - w.in + 3 - 1e-9));
  }
  expect(() => run({ ...SLIDES.slide1, al: 40 })).toThrow(/10° ile 25°/);
});
test("a cylinder draws the slide where it is chosen", () => {
  for (const [k, v] of Object.entries(SLIDES)) {
    const o = run({ ...v, drive: "hyd" }).out;
    const g = o.slide;
    const h = g.hyd;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    expect(h.pulls).toBeCloseTo((Math.PI / 4) * (h.B ** 2 - h.R ** 2) * 10, 6); // 100 bar = 10 MPa
    ok("pull", h.pulls >= 1.5 * g.Q);
    ok("no angle pin", g.eta.length === 0 && g.d === 0);
    ok("one slide for each window of each cavity", g.faces.length === o.n * g.wins.length);
    ok("below the clamping plate", o.T1 >= h.zr + h.h / 2 + 5);
    ok("the bracket hangs on the lower plate alone", o.T2 >= 46);
    ok("the drawn slide stays in the mould", g.xb + g.S < g.wall);
    ok("thread in the slide", h.deep + 8 < g.xb);
    for (const f of g.faces) ok("goes outwards", Math.abs(Math.abs(f.x) + g.wall - o.W / 2) < 1e-6);
  }
  const { slide } = run({ ...SLIDES.slide1, drive: "hyd", ph: 200 }).out;
  expect(slide.hyd.ph).toBe(200);
  expect(() => run({ ...SLIDES.slide1, drive: "hyd", ph: 5 })).toThrow(/20 ile 250 bar/);
  expect(run(SLIDES.slide1).out.slide.hyd).toBeUndefined();
});
test("lifters leave the hooks behind and stand clear of everything else", () => {
  for (const [k, v] of Object.entries(HOOKED)) {
    const o = run(v).out;
    const g = o.lift;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    expect(g.go).toBeCloseTo(g.travel * Math.tan((g.al * Math.PI) / 180), 9);
    ok("beyond the hook, but not farther than was looked at", g.go > g.hook + 1.2 && g.go < g.hook + 1.6);
    ok("angle", g.al <= 12);
    expect(o.travel).toBe(g.travel);
    expect(g.D).toBe(o.T2 + o.H - o.rest - o.e2);
    ok("upper channels as before", o.coolUp.length >= 2 && o.cool.length >= 2);
    for (const c of g.L) {
      const [low, high] = [faces(g, c, c.low), faces(g, c, c.top)];
      ok("the hook is inside", low[0] <= c.tip - c.off - 2.9 && high[1] >= c.root - c.off);
      ok("inside the insert", faces(g, c, -o.hl)[1] < o.a / 2 - 2);
      ok("foot inside the ejector plate", o.Xc + faces(g, c, -g.D)[1] < o.E / 2);
      for (const h of [0, g.travel]) {
        const [x0, x1] = [plan(g, c, -g.D, c.top + h)].map((r) => [r[0], r[2]])[0];
        for (const p of o.pins)
          ok("pin", p[0] < x0 - o.dpin / 2 || p[0] > x1 + o.dpin / 2 || Math.abs(p[1] - c.y) > c.w / 2 + o.dpin / 2);
      }
      const [x0, , x1] = plan(g, c, o.zl - o.d / 2, o.zl + o.d / 2);
      for (const x of o.cool) ok("channel", x + o.d / 2 < x0 || x - o.d / 2 > x1);
    }
  }
  expect(run(HOOKED.hook1).out.lift.L).toHaveLength(1);
  const deep = { ...HOOK, tip: 18 }; // 10 mm: the ejector plate has to go farther
  expect(run({ part: { ...MOULDSAMPLE, side: 1, lifts: [deep] }, n: "1" }).out.travel).toBeGreaterThan(50);
  expect(() => run({ ...HOOKED.hooks, n: "2" })).toThrow(/tek göz/);
  expect(() => run({ ...HOOKED.hook1, eject: "plate" })).toThrow(/sıyırıcı/);
  expect(() => run({ part: { ...SIDED, side: 1, lifts: [HOOK] }, n: "1" })).toThrow(/Hem yan maça/);
});
test("slides fit into the mould and move away from the sprue", () => {
  for (const [k, v] of Object.entries(SLIDES)) {
    const o = run(v).out;
    const g = o.slide;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    ok("one slide for each window of each cavity", g.faces.length === o.n * g.wins.length);
    for (const f of g.faces) {
      if (o.n > 1) ok("outwards", Math.sign(f.x) === f.u);
      ok("in the plate", Math.abs(f.x) + Math.max(g.gl, g.xb + g.S + 8) < o.W / 2);
      ok("in the plate across", Math.abs(f.y) + g.half < o.L / 2);
      const box = [f.x, f.x + f.u * g.gl].sort((a, b) => a - b);
      for (const [C, r] of [
        [o.posts, o.db / 2],
        [o.back, o.rp / 2],
      ])
        for (const [x, y] of C)
          ok("clear of columns and pins", x + r < box[0] || x - r > box[1] || Math.abs(y - f.y) > g.half + r);
    }
    g.faces.forEach((f, i) =>
      g.faces.slice(i + 1).forEach((e) => ok("apart", f.u !== e.u || Math.abs(f.y - e.y) >= 2 * g.half)),
    );
    ok("the pin stays behind the insert", g.x - o.hu * Math.tan((g.al * Math.PI) / 180) > g.d / 2);
    ok("room over the slide", o.hu >= g.hb && o.T1 >= g.hb + 20 && o.T2 >= g.slot + 10);
    for (const p of o.pins)
      for (const w of g.wins)
        ok("no ejector under a nose", !(w.way * (p[0] + o.shift[0]) > w.in && Math.abs(p[1] - w.y) < w.win / 2));
  }
  expect(() => run({ ...SLIDES.slides, n: "2" })).toThrow(/tek gözlü/);
});
test("a stripper plate replaces the ejector pins", () => {
  for (const [k, v] of Object.entries(STRIPPED)) {
    const o = run(v).out;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    ok("no pins", o.pins.length === 0);
    ok("stiff", o.strip.sag <= 0.05);
    ok("the lower channels run below the plate", o.zl + o.d / 2 < -o.Ts);
    ok("the foot of the core is held", o.T2 >= o.hl - o.Ts + 18);
    ok("the plate stays on its columns", o.T1 - 5 >= o.travel);
  }
  const { F, strip } = run({ eject: "plate", sh: 1 }).out;
  const force = pushOff(0.4, PLASTICS.ABS.E, 0.01, 2 * 1.01, 18 * 1.01);
  expect(F).toBeGreaterThan(0);
  expect(strip.sigma).toBeCloseTo(force / (184 * 1.01 * (2 - 0.2)), 0);
  const part = (rim) => ({ eject: "plate", part: { ...MOULDSAMPLE, rim } });
  expect(() => run(part(null))).toThrow(/ayırma düzleminde/);
  expect(() => run(part(undefined))).toThrow(/yeniden okuyun/);
  expect(() => run(part({ len: 300, n: 2, apart: 2 }))).toThrow(/Erkekler arasında/);
  expect(() => run({ eject: "plate", part: SIDED })).toThrow(/Yan maçalı/);
});
test("three plates open far enough for the runner and stay on their columns", () => {
  expect(pointGate(0.7, 2, 10000)).toBeCloseTo(0.7 * 0.206 * Math.SQRT2 * 10, 1);
  expect(pointGate(0.7, 0.5, 100)).toBe(0.7);
  for (const [k, v] of Object.entries(THREE)) {
    const o = run(v).out;
    const g = o.three;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    ok("one drop for each part", g.drops.length === o.n);
    ok("the whole runner falls out", g.S1 >= o.T1 - g.spot[2] + PLATE3.sprue + PLATE3.clear);
    ok("the cavity plate stays on the columns", g.under + o.T1 - g.S1 - g.S2 >= 1.5 * o.dp);
    ok("the columns end over the clamping plate", g.under + 2 <= o.T2 + o.H);
    ok("heads of the bolts in the lower plate", 2 - g.low <= o.T2);
    o.cool.forEach((x) => ok("channel", Math.abs(g.spot[0] - x) >= o.d / 2 + g.R + 2));
    o.hold.forEach((h) => ok("screw of the insert", far(g.spot, h) > o.inM + g.R));
    const all = [
      ...o.posts.map((c) => [...c, o.db / 2]),
      ...g.cols.map((c) => [...c, o.db / 2]),
      ...g.stops.map((c) => [...c, PLATE3.head / 2 + 0.5]),
    ];
    all.forEach(([x, y, r], i) => {
      ok("inside", Math.abs(x) + r < o.W / 2 && Math.abs(y) + r < o.L / 2);
      ok("beside the inserts", Math.abs(x) - r > o.Xi || Math.abs(y) - r > o.Yi);
      all.slice(i + 1).forEach(([u, w, q]) => ok("apart", Math.hypot(x - u, y - w) > r + q + 1));
    });
    g.dowels.forEach((c) => g.stops.forEach((q) => ok("pin and bolt", far(c, q) > 5 + PLATE3.head / 2 + 1)));
    ok("the runner lies on the cavity plate", g.top - o.hu > 0 && g.top < o.T1);
  }
  expect(run({ runner: "top", n: "1" }).out.three).toBe(null);
  expect(run({ runner: "top", part: { ...MOULDSAMPLE, gate: null } }).out.three.S2).toBe(8);
  expect(() => run({ runner: "top", part: { ...MOULDSAMPLE, top: null } })).toThrow(/yandan yolluk/);
  expect(() => run({ runner: "top", eject: "plate" })).toThrow(/sıyırıcı plaka kurulmaz/);
  expect(() => run({ runner: "top", part: SIDED })).toThrow(/yan maça kurulmaz/);
});
test("the nozzle fits the shot and the heat follows its formula", () => {
  expect(nozzleFor(20, 1).body).toBe(19);
  expect(nozzleFor(20, 1.8).body).toBe(27); // the same weight of a plastic that flows badly
  expect(() => nozzleFor(3000, 1)).toThrow(/aşıyor/);
  expect(heating(10, 200, 20)).toBeCloseTo(1, 9); // 1,2·10 kg·0,5 kJ/kgK·200 K in 1200 s
  expect(manifoldLine({ x: 50, y: 0, h: 20, w: 20 }, 10)[2]).toEqual([60, 30]);
  expect(manifoldLine({ x: 50, y: 60, h: 20, w: 15 }, -4)).toHaveLength(12);
});
test("a hot runner fits over the cavity plate and grows into its place", () => {
  for (const [k, v] of Object.entries(HEATED)) {
    const o = run(v).out;
    const g = o.hot;
    const ok = (what, x) => expect([k, what, x]).toEqual([k, what, true]);
    ok("one nozzle for each part", g.drops.length === o.n);
    o.cool.forEach((x) => ok("channel", Math.abs(g.spot[0] - x) >= o.d / 2 + g.wide / 2 + 2));
    o.hold.forEach((h) => ok("screw of the insert", far(g.spot, h) >= g.head / 2 + 2));
    ok(
      "the pocket keeps clear of the screws",
      g.form.x + HOT.side + o.M / 2 + 4 <= Math.max(...o.bolts.map((c) => c[0])),
    );
    ok("the pocket ends in the plate", g.form.y + g.form.h + HOT.side < o.L / 2);
    g.drops.forEach((c) => {
      const [x, y] = [Math.abs(c[0]), Math.abs(Math.abs(c[1]) - g.form.y)];
      ok("the head lies under the manifold", x + g.head / 2 < g.form.x && y + g.head / 2 < g.form.h);
      ok("grows to the nozzle", Math.abs(far([0, 0], c) * (1 - g.k)) <= g.move + 1e-9);
    });
    ok("the seal stands in the insert", g.z2 < o.hu && g.z1 > g.spot[2]);
    ok("only the parts push the mould open", o.F < run({ ...v, runner: "side" }).out.F);
  }
  expect(run({ runner: "hot", n: "1" }).out.hot).toBe(null);
  expect(() => run({ runner: "hot", eject: "plate" })).toThrow(/Sıcak yolluklu kalıpta sıyırıcı/);
  expect(() => run({ runner: "hot", part: SIDED })).toThrow(/yan maça kurulmaz/);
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
test("moulds for thermosets: pressure, powder, pot and heating follow their formulas", () => {
  expect(deepPressure(200, 20)).toBe(20);
  expect(deepPressure(200, 50.8)).toBeCloseTo(24.1, 6); // one inch deeper: 41 bar more
  const c = chamber({ V: 20000, bulk: 2.5, room: 10000, w: 92, l: 42, plates: [16, 26, 36] });
  expect(c.size).toEqual([100, 50]);
  expect(c.powder).toBeCloseTo(52500, 6);
  expect(c.least).toBeCloseTo(42500 / c.area + LOAD.spare, 9);
  expect(c.T).toBe(16);
  expect(() => chamber({ V: 20000, bulk: 9, room: 0, w: 20, l: 20, plates: [16, 26] })).toThrow(/sığmıyor/);
  const D = potSize(5000);
  const g = pot({ D, area: 5000, V: 30000, bulk: 2.5, plates: [36, 46, 56, 66] });
  expect(g.ratio).toBeGreaterThanOrEqual(1.15);
  expect(((g.T - 16) * Math.PI * D * D) / 4).toBeGreaterThan(g.charge * 2.5);
  const h = heaters({ kg: 100, rise: 150, minutes: 60, count: 8, L: 200 });
  expect(h.power).toBeCloseTo(2.5, 6); // 100 kg of steel by 150 K in an hour, 20 % lost
  expect(h.each).toBe(350);
});
test("moulds for thermosets are heated, hold their powder and close under a press", () => {
  for (const [k, v] of Object.entries(WARM)) {
    const { out: o } = warm(v);
    const q = RESINS[v.plastic || "PF"];
    expect([k, passes(warm(v))]).toEqual([k, true]);
    expect([k, o.set, o.heat.count]).toEqual([k, true, at(v, "heater").length]);
    if (o.load) expect([k, o.Ts, o.load.T * o.load.area + o.load.room > o.load.powder]).toEqual([k, o.load.T, true]);
    else expect([k, o.Ts, o.pot.ratio >= 1.1]).toEqual([k, 0, true]);
    expect([k, JSON.stringify(warm(v).rows).includes(`${q.cure} s/mm`)]).toEqual([k, true]);
  }
  expect(() => warm({ part: { ...MOULDSAMPLE, box: [-30, -20, -5, 30, 20, 15] } })).toThrow(/transfer/);
  expect(() => warm({ bf: 12 })).toThrow(/hacim oranı/);
});
test("the compression mould stands with its chamber below the force", () => {
  expect(at(WARM.press1, "clampb")[0]).toBeGreaterThan(at(WARM.press1, "lplate")[0]);
  expect(at(WARM.pot1, "pplate")[0]).toBeGreaterThan(at(WARM.pot1, "clampb")[0]);
});
test("the mould is complete and has no broken number", () => {
  for (const [k, v] of Object.entries({
    ...CASES,
    ...SLIDES,
    ...DRAWN,
    ...HOOKED,
    ...STRIPPED,
    ...THREE,
    ...HEATED,
    ...WARM,
  })) {
    const kind = k in WARM ? "thermoset" : "mould";
    let n = 0;
    const e = { id: "h", kind, name: "K", v: { ...fresh(kind), ...v }, at: [0, 0, 0] };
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
      ...(k.startsWith("pot") ? [] : ["Ön bağlama plakası"]),
      "Arka bağlama plakası",
      ...(k in HEATED
        ? [
            "Sıcak yolluk dağıtıcısı",
            "Sıcak yolluk memesi",
            "Dağıtıcı çerçeve plakası",
            "Boru rezistans",
            "Basınç pulu",
            "Isıtmalı giriş burcu",
            "Bağlantı prizi",
          ]
        : k.startsWith("press")
          ? ["Yükleme plakası"]
          : ["Yolluk burcu"]),
      ...(k in WARM
        ? ["Fişek rezistans", "Alt yalıtım levhası", "Üst yalıtım levhası"]
        : ["Merkezleme bileziği", "O-ring", "Hortum rakoru"]),
      ...(k.startsWith("pot") ? ["Pota plakası", "Pota Ø", "Pota zımbası", "Zımba plakası"] : []),
      "Kılavuz sütun",
      "Kılavuz burç",
      ...(k in STRIPPED ? ["Sıyırıcı plaka", "Sıyırıcı lokma", "İtme çubuğu"] : ["İtici pim", "Geri itme pimi"]),
      "Cıvata",
      ...(k in SLIDES ? ["Yan maça", "Eğik pim", "Kilit takozu", "Kılavuz çıta", "Yaylı bilyalı pim"] : []),
      ...(k in HOOKED ? ["Eğik itici", "Eğik itici kılavuzu"] : []),
      ...(k in DRAWN ? ["Yan maça", "Blok silindir", "Silindir taşıyıcısı", "Çekme mili", "Kilit takozu"] : []),
      ...(k in THREE
        ? ["Yolluk sıyırma plakası", "Taşıyıcı sütun", "Mesafe cıvatası", "Yolluk çekici pim", "Kilit burcu"]
        : []),
    ])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
  }
});

test("steels that the plastic wears and walls without draft are told", () => {
  const warn = (v) => solve("mould", { ...fresh("mould"), ...v }).warn.join();
  expect(warn({ plastic: "PVC" })).toMatch(/1\.2083/);
  expect(warn({ plastic: "PVC", steel: "2083" })).not.toMatch(/1\.2083/);
  expect(warn({ plastic: "PA6GF", steel: "2311" })).toMatch(/Cam elyafı/);
  expect(warn({})).not.toMatch(/eğim/);
  expect(warn({ part: { ...MOULDSAMPLE, steep: 6000 } })).toMatch(/60 cm².*eğim yok/);
  for (const plastic of ["SAN", "LDPE", "PVC", "PA6GF"])
    expect(solve("mould", { ...fresh("mould"), plastic }).rows.length).toBeGreaterThan(20);
});

test("the mould set has its locks, guides, lifting threads and bars, clear of everything else", () => {
  for (const v of [{}, { n: "1" }, { n: "4" }, { runner: "hot" }]) {
    const o = solve("mould", { ...fresh("mould"), ...v }).out;
    const k = o.kit;
    expect(k.guide && k.bar && k.foot && k.eye).toBeTruthy();
    expect(k.eye.load).toBeGreaterThanOrEqual(k.mass);
    // the plates stop exactly after the way that was reckoned
    expect(o.H - o.e1 - o.e2 - o.rest - k.guide.stop).toBeGreaterThanOrEqual(o.travel - 1e-9);
    if (k.guide.stop) expect(o.H - o.e1 - o.e2 - o.rest - k.guide.stop).toBeCloseTo(o.travel, 6);
    const far = (A, r, B, q) => A.every((a) => B.every((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) >= r + q));
    if (k.lock) {
      expect(far(k.lock.at, k.lock.D / 2, o.bolts, o.M / 2)).toBe(true);
      expect(far(k.lock.at, k.lock.D / 2, o.posts, o.db / 2)).toBe(true);
    }
    expect(far(k.guide.at, k.guide.D / 2, o.sup, o.dsup / 2)).toBe(true);
    expect(far(k.guide.at, k.guide.D / 2, o.back, o.rp / 2)).toBe(true);
  }
});

test("return springs push the plates home, are not overpressed and fit round the pins", () => {
  for (const v of [{}, { n: "1" }, { runner: "top" }]) {
    const o = solve("mould", { ...fresh("mould"), home: "spring", ...v }).out;
    const q = o.home;
    const kg = o.E * o.L * (o.e1 + o.e2) * 7.85e-6;
    expect(4 * q.R * q.pre).toBeGreaterThanOrEqual(1.5 * kg * 9.81 - 1e-6);
    expect(q.pre + o.travel).toBeLessThanOrEqual(0.35 * q.L0);
    expect(q.rod).toBeGreaterThanOrEqual(o.rp);
    // from the plate to the bottom of the pocket there is just the room it takes
    expect(o.H - o.e1 - o.e2 - o.rest + q.sink).toBeCloseTo(q.L0 - q.pre, 6);
    expect(o.T2 - q.sink).toBeGreaterThanOrEqual(1.5 * o.rp);
    for (const [x] of o.back) expect(Math.abs(x) + q.D / 2).toBeLessThanOrEqual(o.E / 2);
  }
  expect(() => solve("mould", { ...fresh("mould"), eject: "plate", home: "spring" })).not.toThrow();
});

test("slides along both axes stay apart, and the water passes beside their pins", () => {
  const y1 = MOULDSAMPLE.box[4];
  const along = (way) => ({ ...HOLE, way, ax: 1, in: y1 - 2, out: y1 });
  for (const slides of [
    [HOLE, along(1)],
    [HOLE, { ...HOLE, way: -1 }, along(1), along(-1)],
  ]) {
    const o = run({ part: { ...MOULDSAMPLE, slides }, n: "1" }).out;
    const g = o.slide;
    const R = g.faces.map((f) => {
      const c = [on(f, 0, -g.half), on(f, g.gl, g.half)];
      return [0, 1].map((i) => c.map((q) => Object.values(q)[i]).sort((p, q) => p - q));
    });
    R.forEach(([X, Y], i) => {
      expect(X[0] > -o.W / 2 && X[1] < o.W / 2 && Y[0] > -o.L / 2 && Y[1] < o.L / 2).toBe(true);
      for (const [P, Q] of R.slice(0, i)) expect(X[0] > P[1] || X[1] < P[0] || Y[0] > Q[1] || Y[1] < Q[0]).toBe(true);
      for (const [x, y] of o.posts)
        expect(Math.hypot(Math.max(X[0] - x, x - X[1], 0), Math.max(Y[0] - y, y - Y[1], 0))).toBeGreaterThan(o.db / 2);
    });
    expect(o.zu - o.d / 2).toBeGreaterThan(g.hb + 2);
    for (const f of g.faces.filter((c) => c.ax))
      for (const x of o.coolUp)
        for (const e of g.eta) expect(Math.abs(x - on(f, 0, e).x)).toBeGreaterThan((g.d + o.d) / 2 + 1);
  }
  expect(() => run({ part: { ...MOULDSAMPLE, slides: [HOLE, along(1)] }, n: "1", drive: "hyd" })).toThrow(/eğik pim/);
});

test("eight and sixteen cavities are filled over ways of the same length", () => {
  for (const n of [4, 8, 16]) {
    const o = run({ n: String(n) }).out;
    expect(o.cav).toHaveLength(n);
    // walk from the sprue along the runners; every branch is left at its ends
    const ways = [];
    const walk = ([x, y], i, length) => {
      const next = o.run.slice(i + 1).findIndex(([ax, c, from, to]) => {
        const [u, v] = ax === "x" ? [x, y] : [y, x];
        return Math.abs(v - c) < 1e-6 && Math.abs((from + to) / 2 - u) < 1e-6;
      });
      if (next < 0) return ways.push([x, y, length]);
      const k = i + 1 + next;
      const [ax, c, from, to] = o.run[k];
      return [from, to].forEach((e) => walk(ax === "x" ? [e, c] : [c, e], k, length + (to - from) / 2));
    };
    walk([0, 0], -1, 0);
    expect(ways).toHaveLength(n);
    for (const w of ways) expect(w[2]).toBeCloseTo(ways[0][2], 6);
    for (const [x, y] of o.cav)
      expect(ways.filter((w) => Math.abs(w[1] - y) < 1e-6 && Math.abs(w[0] - x) < o.a / 2)).toHaveLength(1);
    expect(o.run[0][4]).toBeGreaterThanOrEqual(o.Dr);
  }
  expect(() => run({ n: "8", runner: "hot" })).toThrow(/8 ve 16/);
  expect(() => run({ n: "8", eject: "plate" })).toThrow(/8 ve 16/);
});

test("one insert holds all cavities and the whole runner", () => {
  for (const n of ["2", "4", "8"]) {
    const [own, r] = [run({ n }), run({ n, insert: "one" })];
    const [a, o] = [own.out, r.out];
    expect(o.cell.cav).toHaveLength(+n);
    expect(o.cav).toEqual([[0, 0, 1]]);
    expect(o.W * o.L).toBeLessThanOrEqual(a.W * a.L);
    expect(o.pins).toHaveLength(+n * a.pins.length);
    for (const [ax, c, from, to, D] of o.run) {
      const [u, w] = ax === "x" ? [o.a, o.b] : [o.b, o.a];
      expect(Math.max(-from, to)).toBeLessThan(u / 2);
      expect(Math.abs(c) + D / 2).toBeLessThan(w / 2);
      // no channel of the water meets the sprue
      for (const x of o.cool) expect(Math.abs(x)).toBeGreaterThan(o.shankD / 2 + o.d / 2 + 2);
    }
    // the blocks round the parts touch and fill the insert
    expect(+n * o.cell.a * o.cell.b).toBeCloseTo(o.a * o.b, 3);
  }
  expect(() => run({ n: "2", insert: "one", eject: "plate" })).toThrow(/Tek lokma/);
  expect(run({ n: "1", insert: "one" }).out.cell).toBeUndefined();
});

test("a step in the rim moves the parting surface with it", () => {
  const P = [
    [20, 42],
    [-20, 42],
    [-20, 28],
    [20, 28],
  ];
  const part = { ...MOULDSAMPLE, steps: [{ h: 5, P }] };
  const r = run({ part, n: "2" });
  expect(r.out.pads).toHaveLength(1);
  expect(r.out.pads[0].h).toBeCloseTo(5 * r.out.k, 3);
  expect(r.rows.find((c) => c[0] === "Ayırma yüzeyinde basamak")).toBeTruthy();
  expect(run({ n: "2" }).out.pads).toEqual([]);
  expect(() => run({ part, n: "2", eject: "plate" })).toThrow(/basamaklı|kenarı/i);
  const x = MOULDSAMPLE.box[0];
  const near = {
    ...MOULDSAMPLE,
    steps: [
      {
        h: 5,
        P: [
          [x - 12, -20],
          [x + 1, -20],
          [x + 1, 20],
          [x - 12, 20],
        ],
      },
    ],
  };
  expect(() => run({ part: near, n: "2" })).toThrow(/basamakta/);
  expect(run({ part: near, n: "1" }).out.pads).toHaveLength(1);
});
