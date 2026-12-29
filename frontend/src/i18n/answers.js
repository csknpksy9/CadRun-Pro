// What is typed at a prompt in another language, as the command expects it: commands know only their Turkish answers.
import { foreign, tr } from "./index";

const same = (a, b) => a.toUpperCase() === b.toUpperCase(), YES = { E: "Evet", H: "Hayır" };
const yesNo = (o) => YES[o.key] === o.label;
// The key shown for an option: the first letter of Yes and No, else the letter the command listens to
export const keyShown = (o) => (foreign() && yesNo(o) ? tr(o.label)[0].toUpperCase() : o.key);
export function optionOf(options, t) {
  if (!foreign()) return undefined;
  return options.find((o) => same(tr(o.label), t)) || options.find((o) => yesNo(o) && same(keyShown(o), t));
}
// "[Evet/Hayır]" and "[A: Adım / M: Mesafe]" at the end of a question that takes free text
const listOf = (msg) => (msg.match(/\[([^\]]+\/[^\]]+)\](?!.*\])/)?.[1] || "").split(/\s*\/\s*/).filter(Boolean).map((x) => { const m = x.match(/^(\S{1,3}):\s*(.+)$/); return m ? { key: m[1], label: m[2] } : { key: null, label: x }; });
export function answerOf(msg, raw) {
  const t = raw.trim();
  if (!foreign() || !t) return raw;
  const own = listOf(msg), said = listOf(tr(msg));
  if (!own.length || own.length !== said.length || own.some((o) => same(o.key || o.label, t))) return raw;
  const at = said.findIndex((o) => same(o.label, t)), hits = said.map((o, i) => i).filter((i) => said[i].label.toUpperCase().startsWith(t.toUpperCase())), i = at >= 0 ? at : hits.length === 1 && !own[hits[0]].key ? hits[0] : -1;
  return i < 0 ? raw : own[i].key || own[i].label;
}
