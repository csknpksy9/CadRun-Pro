// What the journal may say of a message: only words of the program itself. Every text of the interface stands in the dictionaries with
// gaps for what is put into it, and those are names, paths and sizes of the user's. So a message is looked up, its gaps stay empty, and what
// is in no dictionary is left out altogether.
import { gaps, patternsOf } from "./index";
import { strip } from "./key";

const GAP = "…", SPLIT = [/(\. )/, /(: )/, /(, )/, /( \()/];
// What browsers say about an error in the code. The words in quotes are names in the code, unless the drawing has the same one.
const NATIVE = /^(Cannot (read|set) propert(y|ies) .*|Cannot (access|destructure|convert) .*|[\w$.()[\]]+ is (not (a function|iterable|defined|a constructor|an object).*|undefined|null)|(undefined|null) is not .*|Assignment to constant variable\.?|Maximum call stack size exceeded\.?|Invalid (array|typed array|string) length.*|Array buffer allocation failed|out of memory|Out of memory|memory access out of bounds|unreachable|Failed to fetch|Load failed|Network Error|(Request failed with status code|HTTP) \d+|timeout of \d+ms exceeded)$/;
export function native(s, names = []) {
  if (!NATIVE.test(s) || names.some((n) => n.length > 1 && s.includes(n))) return null;
  return s.replace(/(["'])(.*?)\1/g, (m, q, t) => (/^[A-Za-z_$][\w$]*$/.test(t) ? m : GAP));
}

export function hider(dict) {
  const words = new Set(Object.keys(dict)), patterns = patternsOf(Object.entries(dict));
  const look = (s, names, deep) => {
    const [a, k, b] = strip(s), edge = (t) => `${a}${t}${b}`;
    if (!k) return s;
    if (words.has(s) || words.has(k)) return deep && names.includes(k) ? edge(GAP) : s; // a part may be called "Kanca", which the program knows as well
    const own = native(s, names);
    if (own) return own;
    for (const p of deep < 4 ? patterns : []) if (k.includes(p.probe)) {
      const g = gaps(p.lit, k);
      if (g) return edge(p.lit.reduce((t, l, i) => t + look(g[i - 1], names, deep + 1) + l));
    }
    for (const cutAt of deep < 4 ? SPLIT : []) {
      const L = s.split(cutAt);
      if (L.length < 3) continue;
      const T = L.map((x, i) => (i % 2 ? x : look(x, names, deep + 1)));
      if (T.some((x, i) => !(i % 2) && /\p{L}/u.test(x))) return T.join("");
    }
    return s.includes("(") || !s.endsWith(")") ? GAP : `${GAP})`; // the end of a bracket that was cut open
  };
  return (s, names = []) => (typeof s === "string" ? look(s.slice(0, 600), names, 0).replace(/…(?:[\s,;:]*…)+/g, GAP) : GAP);
}
