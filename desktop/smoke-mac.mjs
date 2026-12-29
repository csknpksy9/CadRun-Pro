// The part of puppeteer that smoke.mjs uses, for the window of macOS. The other end is mac_trial.py.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const URL_ = "http://127.0.0.1:9222", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function ask(op, more = {}) {
  const r = await fetch(URL_, { method: "POST", headers: { "X-Cadrun-Trial": "1" }, body: JSON.stringify({ op, ...more }) });
  const got = await r.json();
  if (got.error) throw new Error(`${op}: ${got.error}`);
  return got.value;
}
const evaluate = async (fn, ...args) => {
  const t = await ask("eval", { js: `const r = await (${fn})(...${JSON.stringify(args)}); return JSON.stringify(r === undefined ? null : r);` });
  return JSON.parse(t);
};
const S = JSON.stringify;
let cmd = false;
const page = {
  evaluate,
  url: () => "http://127.0.0.1",
  on() {}, // requests cannot be watched here; smoke.mjs reads the list the page keeps
  async reload() { await evaluate(() => { window.smokeOld = 1; setTimeout(() => location.reload(), 0); }); await page.wait("!window.smokeOld && window.pywebview?.api?.save_file", 30000); },
  async wait(js, timeout) {
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(200)) if (await ask("eval", { js: `return !!(${js})` }).catch(() => false)) return;
    throw new Error(`TIMEOUT: ${js}`);
  },
  waitForSelector: (sel, { timeout = 30000 } = {}) => page.wait(`document.querySelector(${S(sel)})`, timeout),
  $eval: (sel, fn) => evaluate(`(s) => (${fn})(document.querySelector(s))`, sel),
  $$eval: (sel, fn) => evaluate(`(s) => (${fn})([...document.querySelectorAll(s)])`, sel),
  async click(sel) {
    // where it is once it has stopped moving: windows of the program slide in
    const p = await evaluate(async (s) => {
      let was = "";
      for (let i = 0; i < 40; i++) {
        const e = document.querySelector(s);
        if (!e) return null;
        if (!i) e.scrollIntoView({ block: "nearest" });
        const r = e.getBoundingClientRect(), now = [r.x, r.y, r.width, r.height].join();
        if (now === was && r.width) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        was = now;
        await new Promise((f) => setTimeout(f, 60));
      }
      return null;
    }, sel);
    if (!p) throw new Error(`nothing to click: ${sel}`);
    await ask("click", p); await sleep(80);
  },
  async screenshot({ path }) { fs.writeFileSync(path, Buffer.from(await ask("shot"), "base64")); },
  keyboard: {
    async type(text) { for (const key of text) await ask("key", { key }); await sleep(50); },
    async press(key) { await ask("key", { key, cmd }); await sleep(50); },
    async down(key) { if (key === "Control") cmd = true; }, // Cmd is what Ctrl is on Windows
    async up(key) { if (key === "Control") cmd = false; },
  },
};
export default {
  async connect() { await ask("eval", { js: "return location.href.startsWith('http') || (() => { throw new Error('no page yet') })()" }); return { pages: async () => [page], disconnect: async () => {} }; },
};
export const closeWindow = () => ask("close");
export const outside = () => evaluate(() => performance.getEntriesByType("resource").map((e) => new URL(e.name)).filter((u) => u.protocol.startsWith("http") && u.hostname !== "127.0.0.1").map((u) => u.host));

// Answers the real "open file" window of macOS: goes to the path and presses Open, or cancels.
export async function answerDialog(file = "") {
  const open = async () => (await ask("state")).dialog;
  for (let i = 0; !(await open()); i++) { if (i > 100) return "no dialog"; await sleep(200); }
  await sleep(1500);
  const keys = (...lines) => execFileSync("osascript", lines.flatMap((l) => ["-e", `tell application "System Events" to ${l}`]), { stdio: "inherit" });
  if (!file) keys("key code 53");
  else {
    execFileSync("pbcopy", { input: file, env: { ...process.env, LC_CTYPE: "UTF-8" } });
    keys('keystroke "g" using {command down, shift down}'); await sleep(1200);
    keys('keystroke "a" using command down', 'keystroke "v" using command down'); await sleep(1500);
    keys("key code 36"); await sleep(1500);
    if (await open()) keys("key code 36");
  }
  for (let i = 0; i < 50; i++) { if (!(await open())) return "answered"; await sleep(100); }
  return "dialog stays open";
}
