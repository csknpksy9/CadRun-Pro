// The program that reads the files of SolidWorks, CATIA, NX and others (cadmpeg, see backend/native_cad.py) on a phone or tablet:
// WebAssembly with a file system of its own, in which there is the folder of the file to be read and nothing else.
import { ConsoleStdout, Directory, File, OpenDirectory as DirectoryFd, OpenFile, PreopenDirectory, WASI } from "@bjorn3/browser_wasi_shim";

// A file written piece by piece would be copied whole at every piece
Object.defineProperty(File.prototype, "data", { get() { return this.room.subarray(0, this.used); }, set(d) { this.room = d; this.used = d.length; } });
OpenFile.prototype.fd_write = function write(data) {
  const f = this.file, at = Number(this.file_pos), end = at + data.length;
  if (f.readonly) return { ret: 8, nwritten: 0 };
  if (end > f.room.length) { const more = new Uint8Array(Math.max(end, f.room.length * 2, 1 << 16)); more.set(f.data); f.room = more; }
  f.used = Math.max(f.used, end);
  f.room.set(data, at);
  this.file_pos = BigInt(end);
  return { ret: 0, nwritten: data.length };
};

// Asked for the real place of a file it looks at every part of its path: none of them is a link
DirectoryFd.prototype.path_readlink = () => ({ ret: 28, data: null });

// args: as on a command line. folder: where they say the files are. files: { name: bytes } → { code, said, files: what is there afterwards }
export function runReader(module, args, folder, files) {
  const kept = new Map(Object.entries(files).map(([n, b]) => [n, new File(b)]));
  kept.set("tmp", new Directory(new Map()));
  const own = new Directory(kept), whole = folder.split("/").filter(Boolean).reduceRight((d, n) => new Directory(new Map([[n, d]])), own);
  const root = new PreopenDirectory("/", whole.contents), said = [], tell = () => ConsoleStdout.lineBuffered((l) => said.push(l));
  const wasi = new WASI(["cadmpeg", ...args], [["TMPDIR", `${folder}/tmp`].join("=")], [new OpenFile(new File([])), tell(), tell(), root], { debug: false });
  let code;
  try { code = wasi.start(new WebAssembly.Instance(module, { wasi_snapshot_preview1: wasi.wasiImport })); } catch (e) {
    code = 101; // it has stopped, or the memory was not enough
    said.push(String(e?.message || e));
  }
  return { code, said: said.join("\n"), files: Object.fromEntries([...own.contents].filter(([n, f]) => f instanceof File && !(n in files)).map(([n, f]) => [n, f.data])) };
}
