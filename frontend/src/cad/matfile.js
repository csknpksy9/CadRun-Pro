// The material that a part's file names (doc.info.mat, backend matdata.py) becomes the material of its bodies, with the values
// of the file, so that mass, analyses, costs and the title block follow.
import { fmt } from "./geom";
import { MATERIALS } from "./featuredefs";
import { MECH, PROPS } from "./materials";
import { cutName } from "./cam";
import { isComponent } from "./parts";

const KEYS = PROPS.map(([k]) => k);
const same = (a, b) => KEYS.every((k) => a?.[k] === b?.[k]);
const num = (v, n = 4) => fmt(v, n).replace(".", ",");
// Values for a material of the file: its own ones, or where it gives no density that of the like material here (like: its name)
export function valuesOf(mat) {
  const v = Object.fromEntries(KEYS.filter((k) => mat[k] > 0).map((k) => [k, mat[k]]));
  if (v.rho) return { v };
  const exact = mat.name in MATERIALS ? mat.name : null, like = exact || (/\bS355/i.test(mat.name) ? "S355 çelik" : /\bC45/i.test(mat.name) ? "C45 çelik" : cutName(mat.name));
  return like in MATERIALS ? { v: { rho: MATERIALS[like], ...v }, like, exact } : null;
}
// L: [{ mat, ids }], ids of the features that make the bodies → { d, said: [what was set, in words] }
export function withFileMaterials(d, L) {
  const mats = { ...d.mats }, props = { ...d.matprops }, said = new Set();
  for (const { mat, ids } of L) {
    const got = mat?.name && valuesOf(mat);
    if (!got || !ids.length) continue;
    let name = mat.name;
    if (!got.exact || Object.keys(got.v).length > 1) {
      for (let i = 2; props[name] ? !same(props[name], got.v) : name in MATERIALS && !same({ rho: MATERIALS[name], ...MECH[name] }, got.v); i++) name = `${mat.name} (${i === 2 ? "dosyadan" : `dosyadan ${i - 1}`})`;
      if (!(name in MATERIALS)) props[name] = got.v;
    }
    for (const id of ids) mats[id] = name;
    said.add(`Malzeme: ${name}, yoğunluk ${num(got.v.rho)} g/cm³${got.like && !got.exact ? ` (dosyada yoğunluk yok, ${got.like} değeri alındı)` : ""}`);
  }
  return said.size ? { d: { ...d, mats, ...(Object.keys(props).length ? { matprops: props } : {}) }, said: [...said] } : { d, said: [] };
}
// The materials of the parts that a document has and `before` had not
export function partMaterials(d, before) {
  return withFileMaterials(d, Object.entries(d.parts || {}).filter(([k, p]) => !before?.parts?.[k] && p.info?.mat).map(([, p]) => ({ mat: p.info.mat, ids: p.features.filter((f) => !isComponent(f)).map((f) => f.id) })));
}
// Rows for the list beside the model
export const materialRows = (m) => (m ? [{ n: "Malzeme", v: m.about ? `${m.name} (${m.about})` : m.name }, ...PROPS.filter(([k]) => m[k] > 0).map(([k, n, u]) => ({ n, v: `${num(m[k])}${u ? ` ${u}` : ""}` }))] : []);
// v: mm³ times g/cm³, that is milligrams
export const massText = (v) => (v >= 1e6 ? `${fmt(v / 1e6, 3)} kg` : `${fmt(v / 1000, 2)} g`);
export const weightText = (v) => `${fmt((v / 1e6) * 9.80665, 2)} N`;
