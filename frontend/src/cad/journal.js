// The journal of the page: commands, messages and errors, one after the other, for a user who wants to show us what went wrong.
// The desktop program keeps it in a file (desktop/journal.py), a browser or a phone in its own storage. It is never sent anywhere.
// Nothing of a drawing gets into it, see i18n/hide.js; the code of this file must not put in anything else.
import { hider, native } from "@/i18n/hide";

const KEY = "cadrun.journal", MOST = 120000, MANY = 200;
const shell = () => { const a = window.pywebview?.api; return a?.journal ? a : null; };
const kept = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
const two = (n) => String(n).padStart(2, "0");
const stamp = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

// Set by the program: names that stand in the open drawings, and what to do when something went wrong in the program itself
export const hooks = { names: () => [], fault: () => {} };
const names = () => { try { return hooks.names(); } catch (e) { return []; } };

function write(lines) {
  const api = shell();
  if (api) { Promise.resolve(api.journal(lines)).catch(() => {}); return; }
  try {
    const all = `${kept()}${lines.join("\n")}\n`;
    localStorage.setItem(KEY, all.length > MOST ? all.slice(-MOST / 2).replace(/^[^\n]*\n/, "") : all);
  } catch (e) { /* no room or a private window: the program goes on without */ }
}
// What was written before the desktop window was there for the page
export function handOver() {
  const t = kept();
  if (!t || !shell()) return;
  try { localStorage.removeItem(KEY); } catch (e) { return; }
  const L = t.split("\n").filter(Boolean);
  for (let i = 0; i < L.length; i += MANY) write(L.slice(i, i + MANY));
}

let last = "";
function put(kind, rows) {
  const same = `${kind} ${rows.join("\n")}`;
  if (same === last) return; // a model that is built anew says the same each time
  last = same;
  write([`${stamp()} [${kind}] ${rows[0]}`, ...rows.slice(1).map((r) => `    ${r}`)]);
}

// The words of the program are only loaded when there is something to look up
let hide = null, queue = Promise.resolve();
const ready = () => (hide ||= import("@/i18n/en.json").then((m) => hider(m.default)));
const later = (f) => { queue = queue.then(ready).then(f).catch(() => {}); return queue; };

export const command = (name) => put("komut", [name]);
export const message = (text, k) => (k === "err" || k === "warn" ? later((h) => { const t = h(text, names()); put(k === "err" ? "hata" : "uyarı", [t]); }) : null);

// The places in the program: "at Xe (address/static/index-abc.js:12:345)", or "Xe@address/..." in Safari
export const places = (stack) => String(stack || "").split("\n").map((l) => l.match(/^\s*(?:at )?(?:async |new )*(?:([\w$.]+)(?: \[as [\w$]+\])?(?:@| (?=\()))?\(?(?:[a-z]+:\/\/[^\s)]*\/)?([\w.-]+\.(?:m?js|jsx))(?:\?[\w=&.-]*)?:(\d+):(\d+)\)?$/)).filter(Boolean).slice(0, 15).map((m) => `${m[2]}:${m[3]}:${m[4]} ${m[1] || ""}`.trim());
const NOISE = /^ResizeObserver loop/;
// An error in the program itself. where: a fixed word of ours
export function fault(e, where = "sayfa") {
  const said = String(e?.message ?? "");
  if (NOISE.test(said)) return null;
  const kind = /^[A-Za-z]{1,30}$/.test(e?.name || "") ? e.name : "?", rows = places(e?.stack);
  const known = native(said, names());
  if (known) { put("hata", [`${where}: ${kind}: ${known}`, ...rows]); hooks.fault(); return null; }
  return later((h) => { put("hata", [`${where}: ${kind}: ${h(said, names())}`, ...rows]); hooks.fault(); });
}
// A request that the engine could not answer
export function request(e) {
  const c = e?.config, status = e?.response?.status;
  if (!c?.url || status === 428 || e.code === "ERR_CANCELED") return null;
  const way = c.url.replace(/^.*?\/api\//, "").split(/[/?]/).map((p) => (/^[a-z0-9]{1,12}$/.test(p) ? p : "…")).join("/"), d = e.response?.data, detail = typeof d?.detail === "string" ? d.detail : "";
  return later((h) => {
    put("hata", [`istek ${way}: ${status || "yanıt yok"}${detail ? `: ${h(detail, names())}` : ""}`]);
    if (!status || status >= 500) hooks.fault();
  });
}
// A step of the model that could not be made: its kind only
export const step = (type, warn) => put(warn ? "uyarı" : "hata", [`model: ${/^[a-z0-9_]{1,24}$/i.test(type || "") ? type : "…"}`]);

export function watch(axios) {
  window.addEventListener("error", (e) => { if (e.error || e.message) fault(e.error || { message: e.message }); });
  window.addEventListener("unhandledrejection", (e) => { if (!e.reason?.isAxiosError) fault(e.reason); });
  window.addEventListener("pywebviewready", handOver);
  axios.interceptors?.response.use((r) => r, (e) => { request(e); throw e; });
  setTimeout(() => { if (!shell()) put("program", [`CADRUN ${process.env.REACT_APP_VERSION}`]); }, 3000); // the desktop program writes this line itself
  handOver();
}

// ---------- the report ----------
export async function read() {
  await queue;
  const api = window.pywebview?.api;
  const got = api?.journal_read ? await api.journal_read().catch(() => null) : null;
  return got ? { text: got.text, crashed: !!got.crashed } : { text: kept(), crashed: false };
}
function graphics() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2"), x = gl?.getExtension("WEBGL_debug_renderer_info"), n = gl && String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return n || "-";
  } catch (e) { return "-"; }
}
// What stands above the journal. lang and counts come from the program; counts are numbers only.
export const head = ({ lang, counts = {} }) => [
  `CADRUN ${process.env.REACT_APP_VERSION}`,
  `${stamp()}, ${lang}`,
  navigator.userAgent,
  `GPU: ${graphics()}`,
  `${window.innerWidth}×${window.innerHeight} ×${window.devicePixelRatio || 1}, CPU ${navigator.hardwareConcurrency || "-"}, RAM ${navigator.deviceMemory ? `≥${navigator.deviceMemory} GB` : "-"}`,
  Object.entries(counts).map(([k, n]) => `${k}: ${Number(n)}`).join(", "),
].filter(Boolean).join("\n");
