import { givenName, partName } from "./partname";

test("a program is named after the part, never after a drawing without a name", () => {
  expect([partName({ name: "Drawing1" }), partName({ name: "Parça2" }), partName({ name: "Mil" })]).toEqual(["", "", "Mil"]);
  const info = { props: [{ n: "Başlık", v: "Tahrik mili" }, { n: "Part Number", v: "050-1" }] };
  expect([partName({ name: "Drawing1", info }), partName({ name: "Mil", info }), partName({ name: "Drawing1", info: { props: [{ n: "Malzeme", v: "C45" }] } })]).toEqual(["050-1", "Mil", ""]);
  const d = { name: "Drawing1" }, typed = { ...d, cam: { prog: givenName(d, { no: 1000 }, "MIL-7") } };
  expect([partName(typed), typed.cam.prog.no]).toEqual(["MIL-7", 1000]);
  expect(partName({ ...typed, name: "Kapak" })).toBe("Kapak"); // saved as another part: the old name would mix them up
  expect(partName({ name: "Vinç", part: "a", parts: { a: { name: "Tambur mili" } } })).toBe("Tambur mili");
});
