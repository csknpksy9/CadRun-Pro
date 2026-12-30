import axios from "axios";
import { adapterOf, engineOf } from "./engine";
import { shellOf } from "./shell";

const enc = (o) => new TextEncoder().encode(JSON.stringify(o)).buffer;
class FakeWorker {
  constructor(made) { made.push(this); this.sent = []; }
  postMessage(m) { this.sent.push(m); }
  terminate() { this.dead = true; }
  say(data) { this.onmessage({ data }); }
}
const start = () => { const made = [], engine = engineOf(() => new FakeWorker(made), "x/"); return { made, engine, ask: axios.create({ adapter: adapterOf(engine) }) }; };
const until = async (f) => { for (let i = 0; i < 50 && !f(); i++) await new Promise((r) => setTimeout(r, 2)); expect(f()).toBeTruthy(); return f(); };

test("requests of the page reach the engine and its answers come back as axios gives them", async () => {
  const { made: [w], ask } = start(), got = ask.post("/api/cad/build", { a: 1 });
  const m = await until(() => w.sent[1]);
  expect([m.method, m.url, m.kind]).toEqual(["POST", "/api/cad/build", "application/json"]);
  expect(JSON.parse(new TextDecoder().decode(m.body))).toEqual({ a: 1 });
  w.say({ id: m.id, status: 200, headers: { "content-type": "application/json" }, body: enc({ ok: 2 }) });
  expect((await got).data).toEqual({ ok: 2 });
  const bad = ask.get("/api/x").catch((e) => e), n = await until(() => w.sent[2]);
  w.say({ id: n.id, status: 422, headers: {}, body: enc({ detail: "hayır" }) });
  expect((await bad).response.data.detail).toBe("hayır");
});
test("an analysis tells how far it is, and stopping it starts a new engine", async () => {
  const { made, ask } = start(), got = ask.post("/api/cae/run", {}), m = await until(() => made[0].sent[1]);
  made[0].say({ id: m.id, status: 200, headers: {}, body: enc({ job: "j1" }) });
  await got;
  made[0].say({ part: 0.4, text: "Ağ örülüyor" });
  expect((await ask.get("/api/cae/job/j1")).data).toEqual({ state: "running", part: 0.4, text: "Ağ örülüyor" });
  await ask.delete("/api/cae/job/j1");
  expect([made[0].dead, made.length]).toEqual([true, 2]);
});
test("when the engine falls what was asked is refused in words and a new one starts", async () => {
  const { made, ask, engine } = start();
  made[0].say({ ready: true });
  const got = ask.post("/api/cad/build", {}).catch((e) => e);
  await until(() => made[0].sent[1]);
  made[0].say({ dead: "bellek" });
  expect((await got).response.data.detail).toMatch("bellek");
  expect([made.length, engine.state.ready]).toEqual([2, false]);
});

const disk = () => {
  const files = new Map(), key = (o) => `${o.directory}:${o.path}`;
  return { files, Filesystem: {
    stat: async (o) => { if (!files.has(key(o))) throw new Error("yok"); return {}; },
    writeFile: async (o) => { files.set(key(o), o.data); return { uri: `file:///${o.path}` }; },
    deleteFile: async (o) => { files.delete(key(o)); },
    rename: async (o) => { const a = `${o.directory}:${o.from}`; files.set(`${o.toDirectory}:${o.to}`, files.get(a)); files.delete(a); },
    readdir: async () => ({ files: [...files.keys()].map((k, i) => ({ name: k.split("/").pop(), type: "file", mtime: i })) }),
  } };
};
test("drawings go to the folder of the program, never over another one, and are found again", async () => {
  const { files, Filesystem } = disk(), api = shellOf({ Filesystem });
  expect(await api.save_file("Parça1.cadrun", "QQ==", 1)).toEqual({ path: "CADRUN/Parça1.cadrun" });
  expect(await api.save_file("Parça1.cadrun", "Qg==", 1)).toEqual({ path: "CADRUN/Parça1 (2).cadrun" });
  expect(await api.save_to("CADRUN/Parça1.cadrun", "Qw==")).toEqual({ path: "CADRUN/Parça1.cadrun" });
  expect([...files]).toEqual([["DOCUMENTS:CADRUN/Parça1 (2).cadrun", "Qg=="], ["DOCUMENTS:CADRUN/Parça1.cadrun", "Qw=="]]);
  expect((await api.recent()).map((r) => r.path)).toEqual(["CADRUN/Parça1.cadrun", "CADRUN/Parça1 (2).cadrun"]);
  expect((await api.save_to("/etc/x.cadrun", "QQ==")).error).toBeTruthy();
});
test("other files go where the user says; leaving that question saves nothing", async () => {
  const { files, Filesystem } = disk(), shared = [];
  const api = shellOf({ Filesystem, Share: { share: async (o) => { shared.push(o); if (shared.length > 1) throw new Error("Share canceled"); } } });
  expect(await api.save_file("a.step", "QQ==", 1)).toEqual({ path: "a.step" });
  expect(shared).toEqual([{ files: ["file:///a.step"] }]);
  expect(await api.save_file("a.step", "QQ==", 1)).toEqual({ path: null });
  expect([...files.keys()]).toEqual(["CACHE:a.step"]);
  expect((await api.save_file("b.step", "", 0)).error).toBeTruthy();
});
