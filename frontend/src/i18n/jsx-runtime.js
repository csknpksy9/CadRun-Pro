// React's own runtime, with the texts of the elements in the language of the user (see index.js). translate="no" keeps what the user wrote as it is.
import * as R from "react/jsx-runtime";
import { foreign, tr } from "./index";

export const Fragment = R.Fragment;
const own = (t) => typeof t === "string" || t === Fragment || /^Dialog(Title|Description)$/.test(t?.displayName); // these two hand their text to a package
const SAID = ["title", "placeholder", "aria-label", "alt", "label"], word = (c) => typeof c === "string" || typeof c === "number", gone = (c) => c == null || typeof c === "boolean";

// Text around a value is several children; it is put together first, because the order of words changes
function join(list) {
  const out = [...list];
  for (let i = 0; i < out.length; i++) {
    if (!word(out[i])) continue;
    let end = i, n = 1;
    for (let j = i + 1; j < out.length && (word(out[j]) || gone(out[j])); j++) if (word(out[j])) { end = j; n++; }
    if (n > 1) {
      const all = out.slice(i, end + 1).filter(word).join(""), t = tr(all);
      if (t !== all) { out[i] = t; for (let j = i + 1; j <= end; j++) out[j] = null; }
    } else out[i] = typeof out[i] === "string" ? tr(out[i]) : out[i];
    i = end;
  }
  return out;
}
export function said(type, props) {
  if (!foreign() || !own(type) || type === "style" || type === "textarea" || props.translate === "no") return props;
  let p = props;
  const put = (k, v) => { if (v !== props[k]) { if (p === props) p = { ...props }; p[k] = v; } };
  for (const k of SAID) if (typeof props[k] === "string") put(k, tr(props[k]));
  const c = props.children;
  if (type === "option" && props.value === undefined && c != null) put("value", Array.isArray(c) ? c.join("") : c); // its text is its value otherwise
  if (typeof c === "string") put("children", tr(c));
  else if (Array.isArray(c) && c.some(word)) put("children", join(c));
  return p;
}
export const jsx = (type, props, key) => R.jsx(type, said(type, props), key);
export const jsxs = (type, props, key) => R.jsxs(type, said(type, props), key);
