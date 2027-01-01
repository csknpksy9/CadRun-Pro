// Whose name is it? What the user or an opened file named is shown as it is; what the program named by itself (parts of a project,
// machine elements, "Kuvvet 1", the layers a drawing starts with) is shown in the language of the interface.
// Each answers with the value of the translate attribute.
import { word } from "@/i18n";
import { DEFAULT_LAYERS } from "./store";

const FREE = undefined, KEEP = "no", LAYERS = new Set(DEFAULT_LAYERS.map((l) => l.name)), known = new WeakMap();
const idsOf = (doc) => {
  const mech = doc.mech;
  if (!mech?.length) return null;
  if (!known.has(mech)) known.set(mech, { own: new Set(mech.flatMap((e) => [...Object.values(e.roles || {}), ...Object.values(e.asm || {}), ...Object.values(e.comps || {}).flat()])), parts: mech.flatMap((e) => Object.values(e.asm || {})) });
  return known.get(mech);
};
// A feature, a body or a part by its id; the features inside a part of a project are called <part>_<role>
export const named = (doc, id) => { const L = idsOf(doc); return L && id && (L.own.has(id) || L.parts.some((p) => id.startsWith(`${p}_`))) ? FREE : KEEP; };
export const namedLayer = (name) => (LAYERS.has(name) ? FREE : KEEP);
export const namedItem = (name, label) => (label && name.startsWith(`${label} `) && /^\d+$/.test(name.slice(label.length + 1)) ? FREE : KEEP);
// The document with the names the program gave in the language of the interface, for files that other programs read
export function inWords(doc) {
  if (!idsOf(doc)) return doc;
  const say = (id, name) => (name && named(doc, id) === FREE ? word(name) : name), list = (L) => L.map((f) => ({ ...f, name: say(f.id, f.name) })), taken = new Set();
  const once = (name) => { let n = name; for (let i = 2; taken.has(n); i++) n = `${name}_${i}`; taken.add(n); return n; };
  return { ...doc, features: list(doc.features), parts: doc.parts && Object.fromEntries(Object.entries(doc.parts).map(([id, p]) => [id, { ...p, name: once(say(id, p.name)), features: list(p.features) }])) };
}
