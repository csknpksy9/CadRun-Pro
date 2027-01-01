// What the desktop window does for the page in the Windows, Mac and Linux programs, done by a phone or tablet: files, the manual,
// the way back. The functions have the names and answers of desktop/main.py, so that the page need not know where it runs.
// Everything stays on the device: drawings lie in the folder CADRUN of its documents; anything else is shown to the user, who
// says where it goes.
const OWN = /\.cadrun$/i, HOME = "CADRUN/", DIRECTORY = "DOCUMENTS";

export function shellOf({ Filesystem, Share, FileViewer, Files, App }, { ios = false, src = (path) => path, base64 = blob64, fetch: get = (u) => fetch(u) } = {}) {
  const inside = ios ? "" : HOME; // on iOS the documents of the program are a folder of their own already
  const place = (name) => ({ path: inside + name, directory: DIRECTORY });
  const nameOf = (path) => path.slice(HOME.length);
  const there = (name) => Filesystem.stat(place(name)).then(() => true, () => false);
  const free = async (name) => { // never writes over another file
    const [, stem, ext] = name.match(/^(.*?)(\.[^.]*)?$/s);
    let n = name;
    for (let i = 2; await there(n); i++) n = `${stem} (${i})${ext || ""}`;
    return n;
  };
  // First beside it, then in its place: a drawing is never left half written
  const write = async (name, data) => {
    const part = `${name}.part`;
    await Filesystem.writeFile({ ...place(part), data, recursive: true });
    if (await there(name)) await Filesystem.deleteFile(place(name));
    await Filesystem.rename({ from: inside + part, to: inside + name, directory: DIRECTORY, toDirectory: DIRECTORY });
  };
  const failed = (e) => ({ path: null, error: String(e?.message || e) });
  // On Android the program itself opens the window of the system and copies what was chosen (FilesPlugin.java): the page may be
  // ended meanwhile. On iOS the window of the page does.
  const given = ({ files }) => files.map(({ name, path, error }) => ({ name, error, url: path && src(path) }));
  const choose = (pictures, many) => (Files ? Files.pick({ pictures, many }).then(given) : new Promise((res) => {
    const i = document.createElement("input"), end = (F) => { i.remove(); res(F.map((file) => ({ name: file.name, file }))); };
    i.type = "file"; i.multiple = many; i.style.display = "none";
    if (pictures) i.accept = "image/*"; // endings that the system does not know, such as .step, could not be chosen
    i.onchange = () => end([...i.files]);
    i.oncancel = () => end([]);
    document.body.append(i);
    i.click();
  }));
  // Files opened with CADRUN in another program
  const came = [];
  Files?.addListener("came", () => window.cadrunFiles?.());
  if (!Files) App?.addListener("appUrlOpen", ({ url }) => { if (/^file:/.test(url)) { came.push({ name: decodeURIComponent(url.split("/").pop()), url: src(url) }); window.cadrunFiles?.(); } });
  const PICTURES = new Set(["png", "jpg", "jpeg", "jfif", "gif", "bmp", "webp", "svg", "avif", "ico", "tif", "tiff"]);
  return {
    async save_file(name, content, size) {
      try {
        if (!content || size === 0) throw new Error("Dosyanın içi boş ya da eksik geldi");
        if (!OWN.test(name) && Share) { // a drawing for others: the user says where it goes
          const { uri } = await Filesystem.writeFile({ path: name, directory: "CACHE", data: content });
          try { await Share.share({ files: [uri] }); } catch (e) { if (/cancel/i.test(e?.message || "")) return { path: null }; throw e; }
          return { path: name };
        }
        const own = await free(name);
        await write(own, content);
        return { path: HOME + own };
      } catch (e) { return failed(e); }
    },
    async save_to(path, content) {
      try {
        if (!path.startsWith(HOME) || !OWN.test(path)) throw new Error("Dosyanın yeri bilinmiyor");
        await write(nameOf(path), content);
        return { path };
      } catch (e) { return failed(e); }
    },
    open_files: () => choose(false, true),
    pick_files: (exts, many) => choose(exts.every((e) => PICTURES.has(e)), many),
    start_files: async () => (Files ? given(await Files.waiting()) : came.splice(0)),
    async recent() {
      const got = await Filesystem.readdir({ path: inside, directory: DIRECTORY }).catch(() => ({ files: [] }));
      return got.files.filter((f) => f.type === "file" && OWN.test(f.name)).sort((a, b) => b.mtime - a.mtime).slice(0, 30)
        .map((f) => ({ name: f.name, path: HOME + f.name, folder: "", when: f.mtime }));
    },
    async open_recent(path) {
      const name = nameOf(path), got = await Filesystem.readFile(place(name)).catch(() => null);
      return got && { name, path, url: URL.createObjectURL(new Blob([Uint8Array.from(atob(got.data), (c) => c.charCodeAt(0))])) };
    },
    async open_manual(lang) {
      try {
        const file = `cadrun-${lang}.pdf`, data = await base64(await (await get(`manual/${file}`)).blob());
        const { uri } = await Filesystem.writeFile({ path: file, directory: "CACHE", data });
        await FileViewer.openDocumentFromLocalPath({ path: uri });
        return {};
      } catch (e) { return { error: String(e?.message || e) }; }
    },
    unsaved() {}, close_heard() {}, quit() {},
  };
}

const blob64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

const native = typeof window !== "undefined" && window.Capacitor;
if (native?.isNativePlatform?.()) {
  window.pywebview = { api: shellOf(native.Plugins, { ios: native.getPlatform() === "ios", src: (path) => native.convertFileSrc(path) }) };
  // The back button of Android closes what is open, then ends the command; the program itself only goes to the background
  native.Plugins.App?.addListener("backButton", () => {
    if (window.cadrunBack?.()) return;
    const before = document.querySelector("[role=dialog]"), esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    if (before) return void (document.activeElement || document.body).dispatchEvent(esc);
    native.Plugins.App.minimizeApp();
  });
}
