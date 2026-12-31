// The engine of the program on a phone or tablet: Python and OpenCASCADE as WebAssembly, in a thread of their own.
// Everything it loads lies in the program itself (engine/, put together by mobile/engine/build.py).
let device;

// The large libraries go from the file straight to the compiler: unpacked by Python they took four times the memory.
async function library(py, base, { file, path }) {
  const get = () => fetch(base + file), wasm = await WebAssembly.compileStreaming(get()).catch(async () => WebAssembly.compile(await (await get()).arrayBuffer()));
  py.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
  py.FS.writeFile(path, ""); // Python looks whether it is there, then asks the loader, which has it already
  py._module.preloadedWasm[path] = await py._module.loadWebAssemblyModule(wasm, { loadAsync: true, nodelete: true }, path, {});
}

async function start(base) {
  const list = await (await fetch(`${base}engine.json`)).json();
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`);
  const say = (step) => postMessage({ step });
  const py = await loadPyodide({ indexURL: base });
  say(1);
  await py.loadPackage(list.packages, { messageCallback() {}, checkIntegrity: false });
  say(2);
  for (const name of list.archives) py.unpackArchive(await (await fetch(base + name)).arrayBuffer(), "zip", { extractDir: list.site });
  say(3);
  for (const l of list.libraries) await library(py, base, l);
  say(4);
  device = await py.runPythonAsync(list.start);
  device.tell_page = (part, text) => postMessage({ part, text });
  postMessage({ ready: true });
}

let queue = Promise.resolve(); // one after the other: the engine keeps one model
async function answer({ id, method, url, kind, body }) {
  try {
    const got = await device.answer(method, url, kind || "", body ? new Uint8Array(body) : undefined), [status, headers, bytes] = got;
    const h = headers.toJs({ dict_converter: Object.fromEntries }), view = bytes.getBuffer ? bytes.getBuffer() : null, out = view ? view.data.slice() : bytes.toJs();
    view?.release();
    [headers, bytes, got].forEach((x) => x?.destroy?.());
    postMessage({ id, status, headers: h, body: out.buffer }, [out.buffer]);
  } catch (e) {
    postMessage({ id, status: 500, headers: { "content-type": "application/json" }, body: new TextEncoder().encode(JSON.stringify({ detail: String(e.message || e).trim().split("\n").pop() })).buffer });
    if (e.pyodide_fatal_error) return postMessage({ dead: String(e) });
  }
  device.work(); // an analysis that this request has started
  postMessage({ idle: true });
}

onmessage = ({ data }) => {
  if (data.base) queue = start(data.base).catch((e) => { postMessage({ dead: String(e.message || e).trim().split("\n").pop() }); throw e; });
  else queue = queue.then(() => answer(data));
};
