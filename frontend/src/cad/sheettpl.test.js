import { addSheets, dropSheet, drawTemplate, formatOf, fromSLDDRT, massIn, renameSheet, sheetTemplates, sizeText, valuesOf } from "./sheettpl";
import { fieldsOf, keepTemplate, template } from "./titleblock";
import { freeAreas, sheetGeom, titleBlock } from "./sheet";
import { exportDoc } from "./exportdoc";
import { toDoc } from "./importdoc";
import { newDoc } from "./store";

const L = (x0, y0, x1, y1, w = 0) => ({ t: "line", p: [[x0, y0], [x1, y1]], w }), T = (s, x, y) => ({ t: "text", s, p: [x, y], h: 2 });
const F = (s, x, y, at = 0) => ({ s, p: [x, y], h: 2, size: 3, at, box: [0, 3] });
// a made-up A3 format: frame, a block of 120 × 30 in the corner, the sign of the third angle
const box = (x0, y0, x1, y1, w) => [L(x0, y0, x1, y0, w), L(x1, y0, x1, y1, w), L(x1, y1, x0, y1, w), L(x0, y1, x0, y0, w)];
const given = () => ({ W: 420, H: 297, items: [
  ...box(5, 5, 415, 292, 1), ...box(15, 15, 405, 282, 3), L(210, 5, 210, 15), T("A", 8, 100),
  ...box(285, 15, 405, 45), L(345, 15, 345, 45), T("TITLE:", 346, 40),
  { t: "circle", c: [300, 30], r: 5 }, { t: "circle", c: [300, 30], r: 3 }, L(312, 27, 312, 33), L(320, 25, 320, 35), L(312, 33, 320, 35), L(312, 27, 320, 25),
], fields: [F('$PRPSHEET:"Description"', 360, 30), F('$PRPSHEET:"Tanım"', 375, 36, 1), F('SCALE $PRP:"SW-Sheet Scale"', 346, 20), F('SHEET $PRP:"SW-Geçerli Sayfa(Current Sheet)" / $PRP:"SW-Total Sheets"', 380, 20), F('$PRPSHEET:"Özel İşlem"', 290, 42), F('$PRP:"DrawnDate"$PRP:"SW-Kısa Tarih(Short Date)"', 290, 20), F('$PRP:"SW-Folder Name"', 290, 25)] });
const ctx = () => { const out = []; return { out, lines: 0, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, fill() {}, save() {}, restore() {}, translate() {}, rotate() {}, stroke() { this.lines++; }, fillText(s, x, y) { out.push([s, x, y, this.textAlign]); } }; };

beforeEach(() => localStorage.clear());
test("a sheet format becomes a template: paper, frame, title block, linked values", () => {
  const t = fromSLDDRT(given(), "a3");
  expect([t.W, t.H]).toEqual([420, 297]); expect(t.frame).toEqual({ x: 15, y: 15, w: 390, h: 267 }); expect(t.tb).toEqual({ x: 285, y: 252, w: 120, h: 30 });
  expect(t.projection).toBe(3);
  // of two names for the title the one added last counts; what is not known is asked for by its own name
  expect(valuesOf(t)).toEqual([["title", undefined], ["f_ozelislem", "Özel İşlem"], ["date", undefined]]);
  expect(t.slots.map((s) => s.s)).toEqual(["{title}", "SCALE {scale}", "SHEET {page} / {pages}", "{f_ozelislem}", "{date}"]);
  expect(t.slots[0]).toMatchObject({ x: 375, y: 264, at: 1, w: 59 }); // twice the way to the nearer side of its cell
  expect(t.lines[0]).toEqual([0.25, 0, 5, 292, 415, 292, 415, 5, 5, 5, 5, 292]); // lines that go on are one
  expect(formatOf(215.9, 279.4)).toBe("A"); expect(sizeText(t)).toBe("A3 (420 × 297 mm)"); expect(formatOf(300, 200)).toBe("300×200");
  const other = given(); other.items = other.items.map((e) => (e.t === "line" && e.p[0][0] >= 312 && e.p[0][0] <= 320 && e.p[0][1] >= 25 && e.p[0][1] < 36 ? { ...e, p: e.p.map(([x, y]) => [600 - x, y]) } : e));
  expect(fromSLDDRT(other, "b").projection).toBe(1);
});
test("the template is drawn with the values of the sheet and takes its room", () => {
  const tpl = fromSLDDRT(given(), "a3"), sheet = { paper: "A4", tpl, scale: 0.5, sheetNo: "2/5", title: "Kapak", date: "2027-01-02", f_ozelislem: "Nitrür" }, c = ctx();
  drawTemplate(c, sheet, "1:2");
  expect(c.out.map((q) => q[0])).toEqual(["A", "TITLE:", "Kapak", "SCALE 1:2", "SHEET 2 / 5", "Nitrür", "2027-01-02"]); expect(c.out[2]).toEqual(["Kapak", 375, 264, "center"]);
  expect(sheetGeom(sheet)).toMatchObject({ W: 420, H: 297 }); expect(titleBlock(sheet)).toMatchObject({ x: 285, y: 252 });
  expect(freeAreas(sheet)[0]).toEqual({ x: 20, y: 20, w: 380, h: 227 });
  expect(fieldsOf(sheet)).toEqual([["number", "Belge no"], ["title", "Başlık"], ["f_ozelislem", "Özel İşlem"], ["date", "Yayın tarihi"], ["sheetNo", "Sayfa"]]);
});
test("the mass is written in the unit that the template names", () => {
  const made = (label, s = '$PRPSHEET:"Ağırlık"') => { const g = given(); g.items.push(T(label, 290, 17)); g.fields.push(F(s, 310, 20)); const c = ctx(); drawTemplate(c, { tpl: fromSLDDRT(g, "a"), mass: "1,2 kg" }, "1:1"); return c.out[c.out.length - 1][0]; };
  expect(made("AĞIRLIK(gr):")).toBe("1200"); expect(made("WEIGHT [kg]")).toBe("1,2"); expect(made("AĞIRLIK:")).toBe("1,2 kg"); const g = given(); g.fields.push(F('AĞIRLIK(gr): $PRPSHEET:"Weight"', 290, 20), F('$PRPSHEET:"Ağırlık"', 310, 20)); expect(fromSLDDRT(g, "a").slots.slice(-1)[0]).toMatchObject({ s: "{mass}", unit: "g" }); // the heading is a note whose own value is empty
  expect(made("X", 'MASS (g): $PRPSHEET:"Weight"')).toBe("MASS (g): 1200");
  expect([massIn("78,5 g", "kg"), massIn("78.5 g", "g"), massIn("7,85 kg", "g"), massIn("yaklaşık 2 kg", "g"), massIn(undefined, "g")]).toEqual(["0,0785", "78.5", "7850", "yaklaşık 2 kg", undefined]);
});
test("the list stays on this computer, and later drawings start with the template used last", () => {
  const a = fromSLDDRT(given(), "a10"), b = fromSLDDRT(given(), "a2");
  expect(addSheets([a, b])).toBe(true); expect(sheetTemplates().map((t) => t.name)).toEqual(["a2", "a10"]);
  addSheets([{ ...fromSLDDRT(given(), "a2"), W: 400 }]); expect(sheetTemplates().map((t) => [t.name, t.W])).toEqual([["a2", 400], ["a10", 420]]);
  keepTemplate({ owner: "X", tpl: a }); expect(localStorage.getItem("ocad.titleblock").length).toBeLessThan(80); expect(template().tpl).toEqual(a);
  renameSheet(a.id, "Büyük"); expect(template().tpl.name).toBe("Büyük");
  dropSheet(a.id); expect(template()).toEqual({ owner: "X" });
});
test("a drawing takes its template along in DXF and DWG, once", () => {
  const tpl = fromSLDDRT(given(), "a3"), doc = { ...newDoc(), sheet: { scale: 1, tpl } }, out = exportDoc(doc);
  expect([out.layouts[0].W, out.layouts[0].H]).toEqual([420, 297]); expect(out.layouts[0].furniture.length).toBeGreaterThan(10);
  expect(out.extra.sheet.tpl).toBe(0); expect(out.extra.tpls).toEqual([tpl]);
  const back = toDoc({ entities: [], blocks: {}, layouts: [], layers: out.layers, settings: {}, styles: {}, ltypes: {}, extra: out.extra, notes: [] }, "a").doc;
  expect(back.sheet.tpl).toEqual(tpl); expect(back.tpls).toBeUndefined();
});
