import { readFileSync } from "fs";
import { hider, native } from "@/i18n/hide";
import { command, fault, handOver, hooks, message, places, read, request, step } from "./journal";

const hide = hider(JSON.parse(readFileSync("src/i18n/en.json", "utf8")));
const SECRET = /Kanca|Ahmet|gizli|C:\\|Users|47[.,]25|Zürafa/i;
const lines = async () => (await read()).text;
beforeEach(() => { localStorage.clear(); delete window.pywebview; hooks.names = () => []; hooks.fault = () => {}; command("TEST"); localStorage.clear(); });

test("a message keeps the program's words and loses the user's", () => {
  for (const [s, want] of [
    ['"Kanca 12" adı kullanılıyor', '"…" adı kullanılıyor'],
    ["Özellik hatası (Kanca gövdesi): Bu yarıçap bu kenarlara sığmıyor; daha küçük bir değer deneyin", "Özellik hatası (…): Bu yarıçap bu kenarlara sığmıyor; daha küçük bir değer deneyin"],
    ["Dosya açılamadı: gizli proje.step okunamadı", "Dosya açılamadı: … okunamadı"],
    ["Kanca gövdesi 47,25 mm", "…"],
    ["C:\\Users\\Ahmet\\gizli.cadrun kaydedildi", "… kaydedildi"],
    ["Model oluşturulamadı: Cannot read properties of undefined (reading 'shape')", "Model oluşturulamadı: Cannot read properties of undefined (reading 'shape')"],
  ]) expect(hide(s, ["Kanca", "Kanca 12"])).toBe(want);
});
test("whatever stands in the gaps of any message, it does not come through", () => {
  const all = new Set(Object.keys(JSON.parse(readFileSync("src/i18n/en.json", "utf8")))), P = [...all].filter((k) => /\{\d+\}/.test(k));
  expect(P.length).toBeGreaterThan(1000);
  for (const k of P) for (const name of ["Zürafa 47,25", "C:\\Users\\Ahmet\\Zürafa.step", "gizli: Zürafa (Ahmet), Zürafa", "Kanca"]) { if (all.has(k.replace(/\{\d+\}/g, name))) continue; const t = hide(k.replace(/\{\d+\}/g, name), ["Kanca"]).replace(/Kanca|Gizli/g, (w) => (k.includes(w) ? "" : w)); if (SECRET.test(t)) throw new Error(`"${k}" → "${t}"`); }
}, 60000);
test("errors of the browser", () => {
  expect(native("x is not a function")).toBe("x is not a function");
  expect(native("Cannot read properties of undefined (reading 'Kanca')", ["Kanca"])).toBeNull();
  expect(native("Cannot read properties of undefined (reading 'Kanca gövde')")).toBe("Cannot read properties of undefined (reading …)");
  expect(native(`Unexpected token 'K', "Kanca Ahmet" is not valid JSON`)).toBeNull();
  expect(places("TypeError: Kanca\n    at Xe (http://127.0.0.1:48217/static/index-aB_1.js:12:345)\n    at async http://127.0.0.1:48217/static/b.js:1:2\n    at C:\\Users\\Ahmet\\gizli.step:1:1")).toEqual(["index-aB_1.js:12:345 Xe", "b.js:1:2"]);
  expect(places("Xe@http://127.0.0.1:48217/static/index-a.js:12:345")).toEqual(["index-a.js:12:345 Xe"]);
});
test("commands, messages, errors and requests, in their order and without names", async () => {
  let told = 0;
  hooks.fault = () => { told++; }; hooks.names = () => ["Kanca"];
  command("EXTRUDE");
  message("Kanca gövdesi oluşturuldu", "result");
  message('"Kanca" adı kullanılıyor', "err");
  step("fillet"); step("Kanca gövdesi");
  await fault(new SyntaxError(`Unexpected token 'K', "Kanca" is not valid JSON`), "komut");
  await request({ config: { url: "/api/cad/import" }, response: { status: 400, data: { detail: "Dosya okunamadı: gizli Kanca" } } });
  expect(told).toBe(1);
  await request({ config: { url: "http://x/api/cae/job/0123456789abcdef0123456789abcdef" } });
  await request({ config: { url: "/api/cad/picture" }, response: { status: 428 } });
  expect(told).toBe(2);
  const t = await lines();
  expect(t).not.toMatch(SECRET);
  const heads = t.split("\n").filter((l) => /^\d/.test(l)).map((l) => l.slice(20));
  expect(heads).toEqual(expect.arrayContaining(["[komut] EXTRUDE", '[hata] "…" adı kullanılıyor', "[hata] model: fillet", "[hata] model: …", "[hata] komut: SyntaxError: …", "[hata] istek cad/import: 400: Dosya okunamadı: …", "[hata] istek cae/job/…: yanıt yok"]));
  expect(heads).toHaveLength(7);
});
test("the desktop program gets it into its file, with what came before its window was ready", async () => {
  command("LINE");
  const got = [];
  window.pywebview = { api: { journal: async (L) => { got.push(...L); }, journal_read: async () => ({ text: "x", crashed: true }) } };
  handOver(); command("CIRCLE");
  expect(got.map((l) => l.slice(20))).toEqual(["[komut] LINE", "[komut] CIRCLE"]);
  expect(localStorage.getItem("cadrun.journal")).toBeNull();
  expect(await read()).toEqual({ text: "x", crashed: true });
});
test("it does not grow without end", () => {
  for (let i = 0; i < 9000; i++) command(`C${i}`);
  expect(localStorage.getItem("cadrun.journal").length).toBeLessThan(121000);
  expect(localStorage.getItem("cadrun.journal")).toMatch(/^\d{4}-[^\n]+\n[\s\S]*C8999\n$/);
});
