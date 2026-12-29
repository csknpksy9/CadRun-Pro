import { keysOf, pinchZoom, pressed, zoomStep } from "./mac";

test("on a Mac the menus show its keys, and its delete key deletes", () => {
  expect(keysOf("Ctrl+Shift+C", true)).toBe("⇧⌘C");
  expect(keysOf("Ctrl+S", true)).toBe("⌘S");
  expect(keysOf("Ctrl+S", false)).toBe("Ctrl+S");
  expect(pressed({ key: "Backspace" }, true)).toBe("Delete");
  expect(pressed({ key: "Backspace" }, false)).toBe("Backspace");
});

test("small wheel events of a pad zoom a little, those of a mouse a whole step", () => {
  expect(zoomStep({ deltaY: -1 }, false)).toBe(1.18);
  expect(zoomStep({ deltaY: -1 }, true)).toBeCloseTo(1.0066, 3);
  expect(zoomStep({ deltaY: 400 }, true)).toBeCloseTo(1 / 1.18, 6);
  expect(zoomStep({ deltaY: 3, shiftKey: true }, true)).toBe(0);
});

test("a pinch becomes a wheel event with its own ratio", () => {
  const stop = pinchZoom(), got = [];
  window.addEventListener("wheel", (e) => got.push(e));
  const send = (type, scale) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { scale }));
  send("gesturestart", 1); send("gesturechange", 1.1); send("gesturechange", 1.21);
  expect(got.map((e) => e.pinch.toFixed(3))).toEqual(["1.100", "1.100"]);
  expect(got[0].deltaY).toBeLessThan(0);
  stop();
});
