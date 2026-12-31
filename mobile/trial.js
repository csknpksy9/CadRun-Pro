// The trial of a package on a phone (.github/workflows/mobile.yml): put into the page there, never in a package that is given out.
// It works with the page as a user does and says in the log of the device how it went: lines that begin with TRIAL.
(async () => {
  const t0 = performance.now(), say = (...a) => console.log("TRIAL", `${((performance.now() - t0) / 1000).toFixed(1)}s`, ...a), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.querySelector(`[data-testid=${id}]`);
  const until = async (what, f, s = 60) => { for (const end = performance.now() + s * 1000; performance.now() < end; await sleep(100)) { const v = f(); if (v) return v; } throw new Error(`waited ${s} s for ${what}; the page says: ${document.querySelector("[data-testid=command-history]")?.innerText.slice(-300)}`); };
  const type = (v) => { const i = $("cmd-input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); return sleep(60).then(() => { i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); return sleep(250); }); };
  const cmd = async (...lines) => { for (const l of lines) await type(l); };
  const log = () => document.querySelector("[data-testid=command-history]").innerText;
  window.addEventListener("error", (e) => say("ERROR", e.message));
  window.addEventListener("unhandledrejection", (e) => say("ERROR", e.reason?.message || e.reason));
  try {
    (await until("the start screen", () => $("start-part"))).click();
    say("page", `${innerWidth}x${innerHeight}`, navigator.userAgent);
    await until("the note about the engine", () => $("engine-note"));
    await until("the engine", () => !$("engine-note"), 300);
    say("engine ready");
    const bodies = () => +($("status-counts")?.textContent.match(/(\d+) gövde/) || [])[1] || 0;
    let t = performance.now();
    await cmd("BOX", "0,0,0", "60", "40", "20");
    await until("a box", () => bodies() === 1);
    say("box", `${Math.round(performance.now() - t)} ms`);
    await cmd("CYLINDER", "100,0,0", "10", "30");
    await until("a cylinder", () => bodies() === 2);
    await cmd("QSAVE");
    await until("the drawing saved", () => /\.cadrun kaydedildi/.test(log()), 20);
    say("saved", log().match(/\S*\.cadrun kaydedildi/)[0]);
    await cmd("SIMMESH");
    await until("the mesh of an analysis", () => /[\d.]+ eleman, /.test(log()), 180);
    say("mesh", log().match(/[\d.]+ eleman, .*/)[0]);
    say("PASSED");
  } catch (e) { say("FAILED", e.message); }
})();
