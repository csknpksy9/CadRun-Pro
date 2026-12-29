// The name of the part that is open, for the files that go out: a program at the machine must say which part it is for.
export const NEW_NAME = /^(Çizim|Parça|Montaj|Resim|Drawing|Part|Assembly|Sheet|Zeichnung|Teil|Baugruppe|Blatt)\d*$/i; // given by the program, see session.js
const NUMBER = /^(parça|resim|part|drawing|teile?|zeichnungs?)[ _-]*(no|nr|num|number|numarası|nummer)\.?$/i, NAME = /^(parça[ _-]*adı|part[ _-]*name|benennung|title|başlık)$/i;
export const safeName = (n) => n.replace(/[\\/:*?"<>|]/g, "_");
const ownName = (doc) => ((doc.part ? doc.parts?.[doc.part]?.name : doc.name) || "").trim(); // of the open part, also in an assembly
// What was typed for it (as long as the drawing is not saved under another name), the name of the file, or what the part's own
// properties say; empty when the drawing has only the name it was born with.
export function partName(doc) {
  const p = doc.cam?.prog, own = ownName(doc), props = doc.info?.props || [], says = (re) => props.find((q) => re.test(String(q.n).trim()) && String(q.v ?? "").trim() && !/^\$/.test(q.v));
  if (p?.part && p.of === own) return p.part;
  if (own && !NEW_NAME.test(own)) return own;
  return String((says(NUMBER) || says(NAME))?.v ?? "").trim();
}
export const givenName = (doc, prog, name) => ({ ...prog, part: name || undefined, of: name ? ownName(doc) : undefined });
