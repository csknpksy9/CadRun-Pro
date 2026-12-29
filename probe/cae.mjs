import { spawn } from "node:child_process";
const [exe, list, dbg] = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env, CADRUN_DEBUG_PORT: "9222" };
const bt = ["--batch", "-o", "breakpoint set -s libsystem_c.dylib -n exit", "-o", "breakpoint set -s libsystem_kernel.dylib -n __exit", "-o", "breakpoint set -s libsystem_c.dylib -n abort", "-o", "process handle SIGPIPE -s false -p true", "-o", "run", "-k", "bt all", "-k", "quit", "-o", "bt", "-o", "thread list", "-o", "quit"];
const p = dbg ? spawn("sudo", ["-E", "lldb", ...bt, "--", exe], { env, stdio: "inherit" }) : spawn(exe, [], { env, stdio: "inherit" });
let gone = false; p.once("exit", (c, s) => { gone = true; console.log(`EXIT code=${c} signal=${s} study=${list}`); });
let U; setTimeout(() => { console.log("TOO LONG"); if (!gone) p.kill("SIGKILL"); process.exit(0); }, 150000);
const find = async () => { for (let k = 48217; k < 48222; k++) if (await fetch(`http://127.0.0.1:${k}/api/`).catch(() => null)) return (U = `http://127.0.0.1:${k}/api/`); };
for (let i = 0; i < 240; i++) { await sleep(500); if (gone) process.exit(1); if (await find()) break; }
await sleep(4000);
const ask = async (path, body) => (await fetch(U + "cae/" + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
const line = (id, x1, y1, x2, y2) => ({ id, t: "line", p1: [x1, y1], p2: [x2, y2] });
for (const which of list.split(",")) {
const f = [{ id: "s", type: "sketch", params: { plane: { std: "XY" }, curves: [line("a", 0, 0, 100, 0), line("b", 100, 0, 100, 10), line("c", 100, 10, 0, 10), line("d", 0, 10, 0, 0)] } }, { id: "e", type: "extrude", params: { sketch: "s", h: which === "shell" ? 2 : 10, op: "new" } }];
const face = (x) => [{ f: x, i: 0, n: 1 }];
const study = { bodies: { e: { E: 210000, nu: 0.3, rho: 7.85, sy: 250, su: 400, el: 20 } }, mesh: { level: which === "solid" ? "medium" : "coarse", curved: 1 }, fixtures: [{ id: "x", name: "x", kind: "fixed", refs: face("e/s/d") }], loads: [{ id: "y", name: "y", kind: "force", refs: face("e/s/b"), v: which === "shell" ? 0.8 : which === "plastic" ? 550 : 100, how: "dir", dir: { axis: "Z" } }], type: "static", ...(which === "shell" ? { shell: 1 } : which === "plastic" ? { opts: { plastic: 1, steps: 2 } } : which === "drop" ? { type: "drop", fixtures: [], loads: [], opts: { way: "-x", how: "speed", speed: 1 } } : {}) };
try {
  const { job } = await ask("run", { features: f, study });
  for (let i = 0; i < 300; i++) { const j = await ask(`job/${job}`); if (i % 4 === 0 || j.state === "done") console.log("JOB", j.state, j.text, j.result?.summary?.disp); if (!["waiting", "running"].includes(j.state)) break; await sleep(250); }
  console.log(`SURVIVED ${which}`);
} catch (e) { console.log("LOST", which, e.cause?.code || e.message); await sleep(dbg ? 25000 : 3000); }
}
if (!gone) p.kill("SIGKILL"); await sleep(1500); process.exit(0);
