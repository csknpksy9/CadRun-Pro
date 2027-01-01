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
  // Files of every way of reading, from the window of the system (trial-android.sh touches their names there), and one that no one reads
  const opened = (name) => until(`${name} opened`, () => { const e = $("open-note-ok"); if (e) { const t = $("open-note").innerText; e.click(); throw new Error(t); } return !$("open-note") && log().split("\n").some((l) => l.includes(name) && !/okunuyor/.test(l)); }, 240);
  const open = async () => {
    for (const name of ["cizim.dwg", "kutu.step", "kutu.igs", "plaka.sldprt", "pim.x_b"]) {
      const t = performance.now();
      say("PICK", name);
      await cmd("OPEN");
      await opened(name.replace(/\..*/, ""));
      say("opened", name, `${Math.round(performance.now() - t)} ms`);
    }
    // Another program hands a file over; then the system ends the page while its user is choosing
    say("HAND kutu.step");
    const n = log().length;
    await until("the file handed over", () => log().length > n && /kutu/.test(log().slice(n)) && !$("open-note"), 120);
    localStorage.setItem("trial", "ended");
    say("END cizim.dwg");
    await cmd("OPEN");
    await sleep(120000);
    throw new Error("the page was not ended");
  };
  try {
    if (localStorage.getItem("trial") === "ended") {
      localStorage.removeItem("trial");
      await until("the file chosen before the page was ended", () => /cizim\.dwg açıldı/.test(log()), 240);
      say("opened after the page was ended");
      return say("PASSED");
    }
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
    // An edge is touched: the fingers of a browser that nobody touches are made here
    const view = $("cad-viewport-3d"), tap = async (x, y) => {
      const at = { clientX: x, clientY: y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true };
      view.setPointerCapture = view.releasePointerCapture = () => {}; // refused for a finger that the system does not know
      for (const [kind, buttons] of [["pointermove", 0], ["pointerdown", 1], ["pointerup", 0]]) view.dispatchEvent(new PointerEvent(kind, { ...at, buttons }));
      await sleep(30);
    };
    await cmd("REFPOINT", "E");
    const r = view.getBoundingClientRect(), asks = () => $("command-prompt").innerText, edge = asks();
    for (let i = 1; i < 60 && asks() === edge; i++) await tap(r.left + r.width / 2, r.top + (r.height * i) / 60);
    if (asks() === edge) throw new Error(`no edge can be touched; the page asks: ${edge}`);
    await cmd("50");
    say("edge touched");
    await cmd("QSAVE");
    await until("the drawing saved", () => /\.cadrun kaydedildi/.test(log()), 20);
    say("saved", log().match(/\S*\.cadrun kaydedildi/)[0]);
    await cmd("SIMMESH");
    await until("the mesh of an analysis", () => /[\d.]+ eleman, /.test(log()), 180);
    say("mesh", log().match(/[\d.]+ eleman, .*/)[0]);
    if (/Android/.test(navigator.userAgent)) await open();
    say("PASSED");
  } catch (e) { say("FAILED", e.message); }
})();
