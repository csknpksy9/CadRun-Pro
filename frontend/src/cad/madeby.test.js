import { expect, test } from "vitest";
import { named, namedItem, namedLayer } from "./madeby";

test("names of the program follow the language, names of the user stay", () => {
  const doc = { mech: [{ roles: { body: "f1" } }, { asm: { jaw: "p1" }, comps: { jaw: ["f7", "f8"] } }] };
  expect(["f1", "p1", "f8", "p1_prof"].map((id) => named(doc, id))).toEqual([undefined, undefined, undefined, undefined]);
  expect(["f2", "p10", "p10_prof", undefined].map((id) => named(doc, id))).toEqual(["no", "no", "no", "no"]);
  expect(named({}, "f1")).toBe("no");
  expect(["Ölçü", "0", "Mil"].map(namedLayer)).toEqual([undefined, undefined, "no"]);
  expect([namedItem("Kuvvet 2", "Kuvvet"), namedItem("Mil", "Kuvvet"), namedItem("Kuvvet üst", "Kuvvet"), namedItem("Mil", undefined)]).toEqual([undefined, "no", "no", "no"]);
});
