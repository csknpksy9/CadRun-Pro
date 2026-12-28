// Keys and pads of a Mac. On other systems everything here leaves things as they are.
export const MAC = typeof navigator !== "undefined" && /^Mac/.test(navigator.platform || "");

export const keysOf = (k, mac = MAC) => (mac && k ? k.replace("Ctrl+Shift+", "⇧⌘").replace("Ctrl+", "⌘") : k);
// The key that Macs call "delete" is Backspace to a page
export const pressed = (e, mac = MAC) => (mac && e.key === "Backspace" ? "Delete" : e.key);

// How far one wheel event zooms. A pad sends dozens of small ones a second; a full step for each would run away. 0: the event moves the view.
export function zoomStep(ev, mac = MAC) {
  if (ev.pinch) return ev.pinch;
  if (!mac) return ev.deltaY < 0 ? 1.18 : 1 / 1.18;
  if (ev.shiftKey) return 0;
  return 1.18 ** Math.max(-1, Math.min(1, -ev.deltaY / 25));
}

// Two fingers apart or together, as WebKit tells it: goes on as a wheel event, which the drawing and the 3D view both know
export function pinchZoom() {
  let last = 1;
  const start = (e) => { e.preventDefault(); last = 1; };
  const change = (e) => {
    e.preventDefault();
    const by = e.scale / last;
    if (!(by > 0) || by === 1) return;
    last = e.scale;
    const w = new WheelEvent("wheel", { deltaY: (100 * Math.log(by)) / Math.log(0.95), clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true });
    w.pinch = by;
    e.target.dispatchEvent(w);
  };
  window.addEventListener("gesturestart", start); window.addEventListener("gesturechange", change);
  return () => { window.removeEventListener("gesturestart", start); window.removeEventListener("gesturechange", change); };
}
