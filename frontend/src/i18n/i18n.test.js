import { readFileSync } from "fs";
import React from "react";
import { compare } from "../../scripts/texts.mjs";
import { locale, speak, tr, trHtml, word } from "./index";
import { answerOf, keyShown, optionOf } from "./answers";
import { jsx, jsxs, said } from "./jsx-runtime";
import { register, run, submitText } from "../cad/engine";
import { getState } from "../cad/store";

const D = Object.fromEntries(["en", "de"].map((l) => [l, JSON.parse(readFileSync(`src/i18n/${l}.json`, "utf8"))]));
const holes = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
afterEach(() => speak("tr", null));

test("every text of the interface and the server has an English and a German translation", () => {
  // A new text: node scripts/texts.mjs lists it, then it goes into src/i18n/en.json and de.json
  for (const [l, r] of Object.entries(compare())) { expect([l, r.missing]).toEqual([l, []]); expect([l, r.unused]).toEqual([l, []]); }
}, 60000);

test("the translations have the gaps of the Turkish texts and nothing is empty", () => {
  for (const [l, d] of Object.entries(D)) for (const [k, v] of Object.entries(d)) {
    if (!v.trim() || holes(v) !== holes(k)) throw new Error(`${l}: "${k}" → "${v}"`);
    if (/[ğışĞİŞ]/.test(v.replace(/"[^"]*"/g, "")) && !/Türkçe|AaBb|Ataşimşek|Kalıp/.test(v)) throw new Error(`${l}: still Turkish: "${v}"`);
  }
});

test("Turkish is left alone", () => {
  expect(tr("Dosya Aç...")).toBe("Dosya Aç..."); expect(locale()).toBe("tr-TR");
  const p = { children: "Parça" }; expect(said("b", p)).toBe(p);
});

test("texts, values in them and what stands around them", () => {
  speak("en", D.en);
  expect(tr("Parça")).toBe("Part"); expect(tr("  Parça: ")).toBe("  Part: ");
  expect(tr('"Parça" silinsin mi?')).toContain('"Parça"'); // a name in quotes is the user's
  expect(tr("Gövde3")).toBe("Body3"); expect(tr("12,5 mm")).toBe("12.5 mm"); expect(word("Ø12,5")).toBe("Ø12,5"); expect(tr("0,0")).toBe("0,0");
  expect(tr("42CrMo4 (ıslah) (7.85 g/cm³)")).not.toMatch(/ıslah/); expect(tr("%40")).toBe("40%"); expect(tr("Ahmet'in notu 7")).toBe("Ahmet'in notu 7");
  expect(trHtml('<html lang="tr"><style>a{b: c}</style><td>Parça</td>')).toBe('<html lang="en"><style>a{b: c}</style><td>Part</td>');
  speak("de", D.de);
  expect(tr("Parça")).toBe("Teil"); expect(tr("12,5 mm")).toBe("12,5 mm");
});

test("elements show the language, their values stay as they are", () => {
  speak("en", D.en);
  expect(jsx("option", { children: "Parça" }).props).toMatchObject({ children: "Part", value: "Parça" });
  expect(jsx("b", { children: "Parça", title: "Montaj" }).props).toEqual({ children: "Part", title: "Assembly" });
  expect(jsx("b", { children: "Parça", translate: "no" }).props.children).toBe("Parça");
  expect(jsx("span", { children: "Mil", translate: "no" }).props.children).toBe("Mil");
  expect(jsx("span", { children: "Kutu", translate: "no" }).props.children).toBe("Kutu");
  expect(jsxs("b", { children: ["Parça", React.createElement("i"), 3] }).props.children[0]).toBe("Part");
  expect(jsx(() => null, { title: "Montaj" }).props.title).toBe("Montaj"); // a component gives it to its own elements
});

test("homonyms are disambiguated across English and German", () => {
  speak("en", D.en);
  expect(tr("Dil")).toBe("Language");
  expect(tr("Kalıp dili")).toBe("Die tongue");
  expect(tr("Daire yayı")).toBe("Arc");
  expect(tr("Yay")).toBe("Spring");
  expect(tr("Yüzeyleri Dik")).toBe("Knit Surfaces");
  expect(tr("Dik")).toBe("Perpendicular");
  expect(tr("Kullanım kılavuzu")).toBe("User manual");
  speak("de", D.de);
  expect(tr("Dil")).toBe("Sprache");
  expect(tr("Kalıp dili")).toBe("Werkzeugzunge");
  expect(tr("Daire yayı")).toBe("Bogen");
  expect(tr("Yay")).toBe("Feder");
  expect(tr("Yüzeyleri Dik")).toBe("Flächen zusammenfügen");
  expect(tr("Dik")).toBe("Senkrecht");
  expect(tr("Kullanım kılavuzu")).toBe("Benutzerhandbuch");
});

test("answers in the language of the interface reach the command in its own", () => {
  const O = [{ key: "E", label: "Evet" }, { key: "H", label: "Hayır" }], Q = "Çizime tablo olarak konsun mu? [Evet/Hayır] <Hayır>";
  expect(optionOf(O, "yes")).toBeUndefined(); expect(answerOf(Q, "y")).toBe("y");
  speak("en", D.en);
  expect(O.map(keyShown)).toEqual(["Y", "N"]); expect(optionOf(O, "y").key).toBe("E"); expect(optionOf(O, "NO").key).toBe("H");
  expect(answerOf(Q, "y")).toBe("Evet"); expect(answerOf(Q, "Evet")).toBe("Evet"); expect(answerOf(Q, "")).toBe(""); expect(answerOf("Ad", "yes")).toBe("yes");
  const got = [];
  register("TESTASK", function* () { got.push((yield { kind: "point", msg: "Sürsün mü?", options: O }).key); got.push((yield { kind: "text", msg: Q }).s); });
  run("TESTASK"); submitText("n"); submitText("yes");
  expect(got).toEqual(["H", "Evet"]); expect(getState().prompt).toBeNull();
  speak("de", D.de); expect(answerOf(Q, "ja")).toBe("Evet"); expect(optionOf(O, "j").key).toBe("E");
});
