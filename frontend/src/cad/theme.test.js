// Colours of the screen: the grid switch, backgrounds that keep every line readable, and the light menus
import { getState, setState } from "./store";
import { BACKS, area, contrast, flipArrows, flipGrid, lightOf, lightRule, onMenu, seen, setLook, tone } from "./theme";
import { drawEntity, makeView, renderOpts } from "./render2d";
import { run } from "./engine";
import "./commandsApp";

const kept = () => JSON.parse(localStorage.getItem("ocad.look"));
afterEach(() => { setLook({ grid: true, arrows: true, back: "", ui: "dark" }); renderOpts.back = null; });

test("the grid button takes the arrows along, the arrows have a switch of their own, and both are remembered", () => {
  flipGrid(); expect(getState()).toMatchObject({ grid: false, arrows: false });
  flipArrows(); expect(getState()).toMatchObject({ grid: false, arrows: true }); expect(kept()).toMatchObject({ grid: false, arrows: true });
  flipGrid(); expect(getState()).toMatchObject({ grid: true, arrows: true });
  run("GRID"); expect(getState().grid).toBe(false);
  run("AXESSHOW"); expect(getState().arrows).toBe(true);
  run("SCREENLOOK"); expect(getState().dialog).toBe("look"); setState({ dialog: null });
});
test("without a choice every colour stays as it was; on every background each one can be read", () => {
  expect(area("").space).toBe("#12161f"); expect(tone("#ffd60a")).toBe("#ffd60a");
  for (const [k] of BACKS) if (k) {
    for (const c of ["#ffffff", "#64d2ff", "#30d158", "#ffd60a", "#ff3b30", "#0000ff", "#00e5ff", "#000000"]) expect(contrast(seen(c, k), k)).toBeGreaterThanOrEqual(2.6);
    expect(contrast(area(k).ink, k)).toBeGreaterThan(5);
  }
  expect(seen("#ffffff", "#ffffff")).toBe("#000000"); expect(seen("BYLAYER", "#ffffff")).toBe("BYLAYER");
});
test("a white line is drawn black on a light background, never on paper", () => {
  const used = [], ctx = new Proxy({}, { get: () => () => ({ width: 1 }), set: (o, k, v) => { if (k === "strokeStyle") used.push(v); return true; } });
  const v = makeView(0, 0, 1, 100, 100), e = { id: "a", type: "line", a: [0, 0], b: [9, 9], p1: [0, 0], p2: [9, 9], layer: "0" };
  drawEntity(ctx, v, getState().doc, e); expect(used.pop()).toBe("#ffffff");
  renderOpts.back = "#e4e7eb"; drawEntity(ctx, v, getState().doc, e); expect(used.pop()).toBe("#000000");
});
test("the light menus: pale panels, dark letters, and coloured buttons keep their colour", () => {
  const hex = (C) => `#${C.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const F = ["#C9D1D9", "#8C97A7", "#E6EDF3", "#00E5FF", "#FFB300", "#FF6B6B"], B = ["#0F1217", "#1A1E27", "#252B37", "#3A1518", "#33290F"];
  for (const f of F) for (const b of B) expect(contrast(hex(lightOf("color", rgb(f))), hex(lightOf("background-color", rgb(b))))).toBeGreaterThan(4);
  expect(lightOf("background-color", rgb("#00E5FF"))).toEqual([0, 229, 255]); expect(lightOf("color", rgb("#0B0D10"))).toEqual([11, 13, 16]);
  expect(lightRule(".a:hover, .b", "--tw-text-opacity: 1; color: rgb(255 255 255 / var(--tw-text-opacity, 1)); padding: 2px")).toMatch(/^:root\[data-ui="light"\] \.a:hover, :root\[data-ui="light"\] \.b \{ color: rgb\(\d+ \d+ \d+ \/ var\(--tw-text-opacity, 1\)\) \}$/);
  expect(lightRule(".c", "padding: 2px")).toBe("");
  expect(onMenu("#FFD60A", "dark")).toBe("#FFD60A"); expect(contrast(onMenu("#FFD60A", "light"), "#eef0f3")).toBeGreaterThan(4.5);
  setLook({ ui: "light" }); expect(document.documentElement.dataset.ui).toBe("light"); expect(kept().ui).toBe("light");
  setLook({ ui: "dark" }); expect(document.documentElement.dataset.ui).toBeUndefined();
});
