// Requests of the page go to the engine in worker.js instead of a server: axios asks as it always does.
import axios, { AxiosError, AxiosHeaders } from "axios";

const open = () => new Worker(new URL("./worker.js", import.meta.url), { type: "module" });

export function engineOf(make = open, base = new URL("engine/", document.baseURI).href) {
  const waiting = new Map(), heard = new Set();
  let worker, count = 0, running = null; // running: the analysis that keeps the engine busy
  const state = { ready: false, step: 0, error: null };
  const tell = (more) => { Object.assign(state, more); heard.forEach((f) => f({ ...state })); };

  function begin() {
    tell({ ready: false, step: 0, error: null });
    running = null;
    worker = make();
    worker.onmessage = ({ data }) => {
      if (data.step) tell({ step: data.step });
      else if (data.ready) tell({ ready: true });
      else if (data.dead) fall(data.dead);
      else if (data.idle) running = null;
      else if (data.id) { waiting.get(data.id)?.done(data); waiting.delete(data.id); }
      else if (running) Object.assign(running, { state: "running", part: data.part, text: data.text });
    };
    worker.onerror = (e) => { e.preventDefault?.(); fall(e.message || "Bellek yetmedi"); };
    worker.postMessage({ base });
  }
  // The engine is gone, most often because the memory of the device was not enough. What was asked is refused, a new one starts.
  function fall(why) {
    const again = state.ready;
    worker.terminate();
    for (const w of waiting.values()) w.done({ status: 500, headers: {}, body: new TextEncoder().encode(JSON.stringify({ detail: `3B motoru durdu: ${why}` })).buffer });
    waiting.clear();
    if (again) begin(); else tell({ error: why });
  }
  const post = ({ id, ask }) => worker.postMessage({ id, ...ask });
  const send = (ask) => new Promise((done) => { const w = { id: ++count, ask, done }; waiting.set(w.id, w); post(w); });
  // Ends an analysis: nothing reaches a busy engine, so a new one takes its place and gets what was still waiting
  function stop() {
    worker.terminate();
    begin();
    for (const w of waiting.values()) post(w);
  }

  async function request(method, url, kind, body) {
    const local = (data, status = 200) => ({ status, headers: { "content-type": "application/json" }, body: new TextEncoder().encode(JSON.stringify(data)).buffer });
    const job = /\/cae\/job\/(\w+)$/.exec(url)?.[1];
    if (job && running?.id === job) {
      if (method === "GET") return local({ state: running.state, part: running.part, text: running.text });
      if (method === "DELETE") { stop(); return local({ ok: true }); }
    }
    if (state.error) begin();
    const got = await send({ method, url, kind, body });
    if (method === "POST" && url.endsWith("/cae/run") && got.status === 200) running = { id: JSON.parse(new TextDecoder().decode(got.body)).job, state: "waiting", part: 0, text: "" };
    return got;
  }
  begin();
  return { request, state, listen: (f) => { heard.add(f); return () => heard.delete(f); } };
}

// What axios hands to its adapter → the engine → what axios expects back
export const adapterOf = (engine) => async (config) => {
  const method = (config.method || "get").toUpperCase(), raw = config.data;
  const own = raw == null ? null : raw instanceof FormData ? new Response(raw) : new Response(raw, { headers: { "content-type": String(config.headers?.get?.("Content-Type") || "application/json") } });
  const got = await engine.request(method, config.url, own?.headers.get("content-type"), own ? await own.arrayBuffer() : null);
  const kind = config.responseType, type = got.headers["content-type"] || "application/octet-stream";
  const data = kind === "arraybuffer" ? got.body : kind === "blob" ? new Blob([got.body], { type }) : new TextDecoder().decode(got.body);
  const response = { data, status: got.status, statusText: "", headers: AxiosHeaders.from(got.headers), config, request: null };
  if (got.status >= 200 && got.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${got.status}`, got.status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE, config, null, response);
};

export const engine = process.env.REACT_APP_DEVICE ? engineOf() : null;
if (engine) axios.defaults.adapter = adapterOf(engine);
