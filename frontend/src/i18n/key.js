// The form in which a text of the interface stands in the dictionaries: without spaces and punctuation around it, neighbouring gaps as one.
// Used by the interface (index.js) and by scripts/texts.mjs, which reads the texts out of the source.
const LEAD = /^(?:[\s,;:·•|/+=×→←*.…]|[–—-](?=\s))+/, TAIL = /(?:[\s,;:·•|/=×→*…]|\.(?!\w))+$/;
export function strip(s) {
  let a = "", b = "";
  for (let go = true; go; ) {
    go = false;
    const l = s.match(LEAD), r = s.match(TAIL);
    if (l) { a += l[0]; s = s.slice(l[0].length); go = true; }
    if (r && s) { const n = Math.min(r[0].length, s.length); b = s.slice(-n) + b; s = s.slice(0, -n); go = true; }
    const pair = { "(": ")", "[": "]", '"': '"', "“": "”", "<": ">" }[s[0]];
    if (pair && s.length > 2 && s.indexOf(pair, 1) === s.length - 1) { a += s[0]; b = s[s.length - 1] + b; s = s.slice(1, -1); go = true; }
  }
  return [a, s, b];
}
export const keyOf = (s) => {
  let n = 0;
  return strip(strip(s.replace(/(?:\{\d+\})+/g, "{}"))[1].replace(/^(?:\{\}[\s,;:·•|/=×→.*…]*)+(?=\{\})|(?<=\{\})(?:[\s,;:·•|/=×→*…]*\{\})+$/g, ""))[1].replace(/\{\}/g, () => `{${n++}}`);
};
