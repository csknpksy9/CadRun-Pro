// A plan that grows direction by direction: what stops it, what it cleans up first, and the holes in the face of a turned part
import axios from "axios";
import { haltPlan, makePlan, setCam } from "./commandsCam";
import { newSetup, newTilt, plan, newCam } from "./cam";
import { getState, newTab, setState } from "./store";
import { run } from "./engine";

const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), FRONT = { ref: ref("e/end"), n: [0, 0, 1], holes: 1 }, FLAT = { ref: ref("c/end"), n: [1, 0, 0], holes: 1 }, frame = { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] };
const hole = (id, o) => ({ k: "hole", d: 9, depth: 14, through: true, x: 19, y: 0, refs: [ref(`${id}/s/0`)], sink: null, bore: null, off: true, ...o });
const H = [hole("plain"), hole("sunk", { sink: { d: 17, a: 90 } }), hole("bored", { bore: { d: 15, depth: 6, refs: [ref("bored/cb")] } })];
const lost = () => Object.assign(new Error("400"), { response: { data: { detail: "Seçilen yüz artık modelde yok" } } });
const server = (asked, during) => async (url, { setup }) => {
  asked.push(setup.dir?.f || setup.id);
  if (setup.dir?.f === "jaw/end") throw lost();
  during?.(setup);
  if (!setup.base && setup.kind === "turn") return { data: { features: [{ k: "outside", d: 70, l: 22 }, ...structuredClone(H)], sides: [FRONT, FLAT], frame } };
  return { data: { features: structuredClone(setup.dir.f === "e/end" ? H : [hole("cross", { off: undefined, d: 5 })]), sides: [], frame: { ...frame, n: setup.dir.f === "e/end" ? [0, 0, 1] : [1, 0, 0] } } };
};
const L = () => getState().doc.cam.setups;
const start = (kind) => {
  let s;
  setState({ doc: { ...getState().doc, cam: undefined, features: [{ id: "e", type: "extrude", name: "e", params: {} }] }, bodies: [{ id: "e", solid: true, faces: [{ f: "e/end" }, { f: "c/end" }] }] });
  setCam((c) => { s = newSetup(c, "turn"); return { ...c, mach: { kind }, setups: [s] }; });
  return s;
};
let asked, post;
beforeEach(() => { asked = []; post = vi.spyOn(axios, "post").mockImplementation(server(asked)); });
afterEach(() => post.mockRestore());

test.each([["mt", "tap"], ["ty", "tap"], ["tc", "tap"]])("holes beside the axis get their countersink and counterbore in the same clamping (%s)", async (kind) => {
  const s = start(kind);
  await makePlan(s.id);
  const t = L().find((q) => q.dir?.f === "e/end"), of = (id) => t.ops.filter((o) => (o.refs || []).some((r) => r.f.startsWith(id)));
  expect(t.on).toBe(s.id);
  expect(of("sunk").some((o) => o.cycle === "sink" || o.k === "chamfer" || o.cycle === "spot")).toBe(true);
  expect(t.ops.some((o) => o.k === "drill" && o.cycle === "drill")).toBe(true);
  expect(of("plain")).toEqual([]); // the lathe drills it
  expect(L()[0].ops.some((o) => o.k === "drill" && o.refs.some((r) => r.f.startsWith("plain")))).toBe(true);
  expect(L()[0].ops.some((o) => o.k === "drill" && o.refs.some((r) => !r.f.startsWith("plain")))).toBe(false);
  await makePlan(s.id); // again: nothing is lost or doubled
  expect(L().filter((q) => q.dir?.f === "e/end")).toHaveLength(1);
  expect(L().find((q) => q.dir?.f === "e/end").ops).toHaveLength(t.ops.length);
});

test("a lathe without driven tools drills them and says what is missing", () => {
  const c = newCam("Çelik"), r = plan([{ k: "outside", d: 70, l: 22 }, ...H], newSetup(c, "turn"), c);
  expect(r.notes.some((n) => /canlı takımlı bir tezgah/.test(n))).toBe(true);
});

test("a thread is milled where the machine can not tap", () => {
  const c = newCam("Çelik"), features = [{ id: "m", type: "hole", params: { size: "M10", kind: "tap" } }], h = [hole("m", { d: 8.5 })], kinds = (o) => plan(h, newSetup(c, "mill"), c, { features, ...o }).ops.map((q) => q.cycle || q.k);
  expect(kinds({})).toContain("tap");
  expect(kinds({ tap: false })).toContain("threadmill"); expect(kinds({ tap: false })).not.toContain("tap");
  expect(kinds({ noY: true, tap: false })).not.toContain("threadmill");
});

test("directions on a face that is gone do not stop the plan: they are looked for anew", async () => {
  const s = start("mt");
  setCam((c) => ({ ...c, setups: [...c.setups, { ...newTilt(c, s, ref("jaw/end")), auto: 1 }] }));
  await makePlan(s.id);
  expect(L().map((q) => q.dir?.f).filter(Boolean).sort()).toEqual(["c/end", "e/end"]);
  setCam((c) => ({ ...c, setups: [...c.setups, { ...newTilt(c, s, ref("jaw/end")), name: "Benim yönüm" }] }));
  await expect(makePlan(s.id)).rejects.toThrow(/Benim yönüm.*yeniden seçin/); // one of the user's own stays and is named
  expect(L().some((q) => q.name === "Benim yönüm")).toBe(true);
});

test("a clamping that the machine can not take goes before the plan", async () => {
  const s = start("mt");
  setCam((c) => ({ ...c, setups: [{ ...newSetup(c, "mill"), id: "old" }, { ...c.setups[0], from: "old" }] }));
  await makePlan(s.id);
  expect(L().some((q) => q.id === "old")).toBe(false); expect(L()[0].from).toBeUndefined();
});

test("a plan stops when another tab is opened, and writes nothing there", async () => {
  const s = start("mt"); let n = 0;
  post.mockImplementation(server(asked, () => { if (++n === 2) newTab(); }));
  await expect(makePlan(s.id)).rejects.toThrow(/başka bir sekmeye/);
  expect(getState().doc.cam?.setups?.length || 0).toBe(0);
  await expect(makePlan(s.id)).rejects.not.toThrow(/zaten hesaplanıyor/);
});

const win = (id, o) => ({ k: "window", z: -6, h: 6, room: 13, corner: 3, thru: 0.5, refs: [ref(`${id}/s/0`), ref(`${id}/s/1`)], ...o });
test("an opening through a wall is cleared and finished from its own side, once", async () => {
  const s = start("mt"), UP = { ref: { e: ["a", "b"], i: 0, n: 1, p: [0, 9, 9] }, n: [0, 1, 0], holes: 1 }, DOWN = { ref: ref("c/end"), n: [0, -1, 0], holes: 1 };
  post.mockImplementation(async (url, { setup }) => (setup.kind === "turn"
    ? { data: { features: [{ k: "outside", d: 66, l: 50 }], sides: [DOWN, UP], frame } }
    : { data: { features: setup.dir.e ? [win("w1"), win("w2", { far: true })] : [win("w1", { far: true }), win("w2")], sides: [], frame: { ...frame, n: [0, setup.dir.e ? 1 : -1, 0] } } }));
  const check = () => {
    const T = L().filter((q) => q.on);
    expect(T).toHaveLength(2);
    for (const t of T) { expect(t.ops.map((o) => o.k)).toEqual(["pocket", "contour"]); expect(t.ops.every((o) => o.thru === 0.5 && o.refs.every((r) => r.f.startsWith(t.dir.e ? "w1" : "w2")))).toBe(true); }
  };
  await makePlan(s.id); check();
  setCam((c) => ({ ...c, setups: c.setups.map((q) => (q.on ? q : { ...q, found: undefined })).slice(0, 2) })); // a plan of an older version
  await makePlan(s.id); check();
});
test("without a Y axis an opening is named instead", () => {
  const c = newCam("Çelik"), r = plan([win("w")], newSetup(c, "mill"), c, { noY: true });
  expect(r.ops).toEqual([]); expect(r.notes[0]).toMatch(/Y ekseni ister/);
});

test("a simulation asked for while the plan grows opens when it is done", async () => {
  const s = start("mt"), inner = server(asked);
  setState({ ribbon: "cam", mode: "3d", camSim: null, camRes: {}, camSel: { setup: s.id } });
  post.mockImplementation(async (url, body) => {
    await new Promise((ok) => setTimeout(ok, 15));
    if (url.endsWith("/cam/paths")) return { data: { ops: Object.fromEntries(body.ops.map((o) => [o.id, { moves: [[0, 0, 0, 0]], notes: [] }])) } };
    if (url.endsWith("/cam/remain")) return { data: { left: [], ways: [] } };
    return inner(url, body);
  });
  run("CAMPLAN"); run("CAMSIM");
  expect(getState().camSim).toBeNull();
  await vi.waitFor(() => expect(getState().camSim?.setup).toBe(s.id), { timeout: 5000 });
  expect(L().length).toBeGreaterThan(1); expect(L()[0].ops.length).toBeGreaterThan(0);
});
test("the button in the panel stops a plan on its way; what the user has set by hand waits for the next one", async () => {
  const s = start("mt"), urls = [];
  post.mockImplementation(async (url, q) => { urls.push(url.replace(/.*api/, "")); return server(asked, (x) => { if (x.base) haltPlan(); })(url, q); });
  setCam((c) => ({ ...c, setups: [{ ...s, ops: [{ id: "old", k: "trough", aps: [1, 0.5], mine: ["aps"] }] }] }));
  run("CAMPLAN"); await vi.waitFor(() => expect(getState().log.at(-1).t ?? getState().log.at(-1).text).toMatch(/Durdurdunuz/), { timeout: 5000 });
  expect(getState().camStep).toBeNull();
  expect(urls).not.toContain("/cam/paths"); // no paths for a plan that is still growing
  const c = getState().doc.cam, kept = c.setups.flatMap((q) => q.ops).filter((o) => o.mine); expect(kept.length + (c.mine?.length || 0)).toBe(1);
  post.mockImplementation(server(asked)); await makePlan(s.id); // and a new one starts again
  expect(L()[0].ops.length).toBeGreaterThan(0);
});
