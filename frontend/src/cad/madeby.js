// Whose name is it? What the user or an opened file named is shown as it is; what the program named by itself (parts of a project,
// machine elements, "Kuvvet 1", the layers a drawing starts with) is shown in the language of the interface.
// Each answers with the value of the translate attribute.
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
