import { expect, test } from "vitest";
import en from "@/i18n/en.json";
import de from "@/i18n/de.json";
import { speak } from "@/i18n";
import { inWords, named, namedItem, namedLayer } from "./madeby";

test("names of the program follow the language, names of the user stay", () => {
  const doc = { mech: [{ roles: { body: "f1" } }, { asm: { jaw: "p1" }, comps: { jaw: ["f7", "f8"] } }] };
  expect(["f1", "p1", "f8", "p1_prof"].map((id) => named(doc, id))).toEqual([undefined, undefined, undefined, undefined]);
  expect(["f2", "p10", "p10_prof", undefined].map((id) => named(doc, id))).toEqual(["no", "no", "no", "no"]);
  expect(named({}, "f1")).toBe("no");
  expect(["Ölçü", "0", "Mil"].map(namedLayer)).toEqual([undefined, undefined, "no"]);
  expect([namedItem("Kuvvet 2", "Kuvvet"), namedItem("Mil", "Kuvvet"), namedItem("Kuvvet üst", "Kuvvet"), namedItem("Mil", undefined)]).toEqual([undefined, "no", "no", "no"]);
});

test.each([["en", ["Bolt M6×20 and washer", "Bolt M6×20 and washer_2", "Cıvata M6×20 ve pul"]], ["de", ["Schraube M6×20 und Scheibe", "Schraube M6×20 und Scheibe_2", "Cıvata M6×20 ve pul"]]])("files for other programs carry the names of the program in %s", (lang, names) => {
  const part = (name) => ({ name, features: [] });
  const doc = { features: [{ id: "f7", name: "Cıvata M6×20 ve pul" }, { id: "f9", name: "Benim parçam" }], parts: { p1: part("Cıvata M6×20 ve pul"), p2: part("Cıvata M6×20 ve pul"), p3: part("Cıvata M6×20 ve pul") }, mech: [{ asm: { a: "p1", b: "p2" }, comps: { a: ["f7"] } }] };
  expect(inWords(doc)).toMatchObject({ parts: { p1: { name: "Cıvata M6×20 ve pul" } } }); // Turkish: as made
  speak(lang, lang === "en" ? en : de);
  const got = inWords(doc);
  speak("tr", null);
  expect(Object.values(got.parts).map((p) => p.name)).toEqual(names);
  expect(got.features.map((f) => f.name)).toEqual([names[0], "Benim parçam"]);
});
