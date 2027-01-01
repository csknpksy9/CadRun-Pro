// Phones and tablets: whether the screen is worked with fingers, whether it is small, and what fingers on a drawing mean.
// A device worked with fingers gets a layout of its own (TOUCH); a phone differs from a tablet only in width (useSmall).
// On a computer everything here leaves things as they are, also on one whose screen can be touched beside its mouse.
import { useSyncExternalStore } from "react";

const media = (q) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : { matches: false });
// The program on a phone or tablet always has it: an Android on a computer (BlueStacks) says that it has a mouse.
export const TOUCH = media("(pointer: coarse)").matches || (typeof window !== "undefined" && !!window.Capacitor?.isNativePlatform?.());
const SMALL = "(max-width: 899px), (max-height: 519px)", LOW = "(max-height: 519px)"; // LOW: a phone held sideways
const asked = {};
const listen = (q) => (f) => { const m = (asked[q] = asked[q] || media(q)); m.addEventListener?.("change", f); return () => m.removeEventListener?.("change", f); };
const seen = (q) => () => TOUCH && (asked[q] = asked[q] || media(q)).matches;
const [hearSmall, hearLow, isSmall, isLow] = [listen(SMALL), listen(LOW), seen(SMALL), seen(LOW)];
export const useSmall = () => useSyncExternalStore(hearSmall, isSmall);
export const useLow = () => useSyncExternalStore(hearLow, isLow);
export const reach = (px) => (TOUCH ? px * 2.2 : px); // a finger is wider than the arrow of a mouse

export const LIFT = 56; // how far above the finger the cross stands while a point is aimed at
const STILL = 9, HOLD = 420, TWICE = 320;

// Fingers on the 2D drawing. `on` carries out what they mean:
//   aims()            "point" while a command asks for a point, "ink" while it asks for a stroke, otherwise null
//   tap(p, twice)     a short touch: a click there
//   aim(p) / place(p) the cross goes along, and the point is given when the finger leaves
//   press(p) move(p) lift(p)  a button held down: a stroke, or the window that selects
//   pan(d) zoom(k, p) moving the drawing with one or two fingers
//   drop()            two fingers came down in the middle of something: it does not count
export function fingers(on, { later = setTimeout, stop = clearTimeout, now = Date.now } = {}) {
  let how = null, at = null, first = null, pair = null, timer = 0, last = { t: -Infinity, p: [0, 0] };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const above = (p) => [p[0], p[1] - LIFT];
  const middle = ([a, b]) => ({ c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.max(1, far(a, b)) });
  const end = () => { stop(timer); timer = 0; };
  return {
    down(P) {
      end();
      if (P.length > 1) { if (["aim", "press"].includes(how)) on.drop(); how = "pair"; pair = middle(P); return; }
      [at] = P; first = at;
      if (on.aims() === "ink") { how = "press"; on.press(at); return; }
      how = "touch";
      if (!on.aims()) timer = later(() => { if (how === "touch") { how = "press"; on.press(first); on.held?.(); } }, HOLD);
    },
    move(P) {
      if (how === "pair") {
        if (P.length < 2) return;
        const q = middle(P);
        on.zoom(q.d / pair.d, q.c); on.pan([q.c[0] - pair.c[0], q.c[1] - pair.c[1]]);
        pair = q;
        return;
      }
      const [p] = P;
      if (how === "touch" && far(p, first) > STILL) { end(); how = on.aims() === "point" ? "aim" : "pan"; }
      if (how === "aim") on.aim(above(p));
      else if (how === "pan") on.pan([p[0] - at[0], p[1] - at[1]]);
      else if (how === "press") on.move(p);
      at = p;
    },
    up(P) { // P: the fingers that stay
      end();
      if (P.length) { if (how === "pair" && P.length === 1) how = "done"; return; }
      if (how === "touch") { const t = now(), twice = t - last.t < TWICE && far(last.p, at) < STILL * 3; last = { t: twice ? -Infinity : t, p: at }; on.tap(at, twice); }
      else if (how === "aim") on.place(above(at));
      else if (how === "press") on.lift(at);
      how = null;
    },
    cancel() { end(); if (["aim", "press"].includes(how)) on.drop(); how = null; },
  };
}

// Brings the fingers on `canvas` to the mouse handlers it has. more: { aims, pan(d in pixels), zoom(k, p), drop }
export function touchCanvas(canvas, more) {
  const send = (type, p, detail = 1) => { const r = canvas.getBoundingClientRect(); canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mousedown" || type === "mousemove" ? 1 : 0, detail, clientX: r.left + p[0], clientY: r.top + p[1] })); };
  const click = (p, twice) => { send("mousemove", p); send("mousedown", p, twice ? 2 : 1); send("mouseup", p); if (twice) send("dblclick", p, 2); more.after(); };
  const f = fingers({
    ...more, tap: click, aim: (p) => send("mousemove", p), place: (p) => click(p),
    press: (p) => { send("mousemove", p); send("mousedown", p); }, move: (p) => send("mousemove", p), lift: (p) => { send("mouseup", p); more.after(); },
    held: () => navigator.vibrate?.(12),
  });
  const of = (ev) => { const r = canvas.getBoundingClientRect(); return [...ev.targetTouches].map((t) => [t.clientX - r.left, t.clientY - r.top]); };
  const on = { touchstart: (e) => { e.preventDefault(); if (canvas !== document.activeElement) canvas.focus({ preventScroll: true }); f.down(of(e)); }, touchmove: (e) => { e.preventDefault(); f.move(of(e)); }, touchend: (e) => { e.preventDefault(); f.up(of(e)); }, touchcancel: () => f.cancel() };
  for (const k in on) canvas.addEventListener(k, on[k], { passive: false });
  return () => { for (const k in on) canvas.removeEventListener(k, on[k]); };
}

if (TOUCH) document.documentElement.dataset.touch = "";
