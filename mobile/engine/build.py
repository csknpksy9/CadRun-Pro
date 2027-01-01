"""Puts the engine for phones and tablets together: python3 mobile/engine/build.py <folder>   (before `yarn build:device`)

Python itself (Pyodide) and the other packages are downloaded once, checked against engine.lock.json and kept in
mobile/engine/cache. What is not published anywhere for WebAssembly (OpenCASCADE with only the modules needed, gmsh, pyamg, the loops of cam/drop.py) comes from
native/build.sh. Needs Python 3.14, the version inside Pyodide, since the engine is delivered compiled."""
import compileall
import hashlib
import json
import shutil
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
CACHE, NATIVE = HERE / "cache", HERE / "native" / "out"
CORE = ("pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip")
SITE = "/lib/python3.14/site-packages"
START = """
import sys
sys._MEIPASS = "/engine"  # where lettering.py finds the fonts, as in the desktop package
sys.path[:0] = ["/engine/shim", "/engine"]
import device
device
"""
OCP = "OCP.cpython-314-wasm32-emscripten.so"
LEFT_OUT = ("/tests/", "/test/", "/docs/", "/examples/")


def fetched(name, url, sha):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        print("download", name, flush=True)
        part = path.with_suffix(".part")
        with urllib.request.urlopen(url) as r, open(part, "wb") as f:
            shutil.copyfileobj(r, f)
        part.rename(path)
    got = hashlib.sha256(path.read_bytes()).hexdigest()
    if got != sha:
        raise SystemExit(f"{name}: sha256 {got} is not the one in engine.lock.json")
    return path


def unpacked(archive):
    to = CACHE / "pyodide"
    if not (to / "whole").exists():  # reading single files out of the archive takes minutes
        with tarfile.open(archive) as t:
            t.extractall(CACHE, filter="data")
        (to / "whole").touch()
    return to


def needed(packages, first):
    """The packages named and all they need, in the words of Pyodide's own list"""
    out, todo = [], list(first)
    while todo:
        n = todo.pop().lower().replace("_", "-")
        if n not in out:
            out.append(n)
            todo += packages[n]["depends"]
    return sorted(out)


def main(target):
    assert sys.version_info[:2] == (3, 14), "Python 3.14 is needed"
    lock, out = json.loads((HERE / "engine.lock.json").read_text()), Path(target)
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    given = unpacked(fetched("pyodide.tar.bz2", **lock["pyodide"]))
    table = json.loads((given / "pyodide-lock.json").read_text())
    names = needed(table["packages"], lock["packages"])
    table["packages"] = {n: table["packages"][n] for n in names}
    for n in (*CORE, *(p["file_name"] for p in table["packages"].values())):
        shutil.copy(given / n, out / n)
    reader = HERE / "reader" / "cadmpeg.wasm"
    if reader.exists():
        shutil.copy(reader, out / reader.name)
    else:
        print("cadmpeg.wasm is missing, files of SolidWorks, CATIA and NX can not be read: bash mobile/engine/reader.sh", flush=True)
    (out / "pyodide-lock.json").write_text(json.dumps(table))
    with tempfile.TemporaryDirectory() as d:
        site, own = Path(d) / "site", Path(d) / "own"
        wheels = [fetched(n, **w) for n, w in lock["wheels"].items()] + sorted(NATIVE.glob("*.whl"))
        for w in wheels:
            with zipfile.ZipFile(w) as z:
                z.extractall(site, [n for n in z.namelist() if not any(x in f"/{n}" for x in LEFT_OUT)])
        shutil.copytree(ROOT / "backend", own, ignore=shutil.ignore_patterns("tests", "bin", "__pycache__", "*.ini", "*.txt", "*.sh", "clerk_auth.py", ".env"))
        shutil.copytree(HERE / "shim", own / "shim", ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copytree(ROOT / "frontend" / "src" / "fonts", own / "fonts")
        for lib, place in (("drop.so", own / "shim" / "numba"), ("gmsh.py", site)):
            if (NATIVE / lib).exists():
                shutil.copy(NATIVE / lib, place / lib)
            else:
                print(f"{lib} is missing: run native/build.sh", flush=True)
        for tree, to, name in ((site, SITE, "site"), (own, "/engine", "engine")):
            compileall.compile_dir(tree, quiet=2, legacy=True, stripdir=tree, prependdir=to, optimize=1)
            with zipfile.ZipFile(out / f"{name}.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
                for f in sorted(tree.rglob("*")):
                    if f.is_file() and not (f.suffix == ".py" and f.with_suffix(".pyc").exists()):
                        z.write(f, f"{to}/{f.relative_to(tree)}")
    libraries = []  # what the page compiles while it loads; both must be there
    for so in (OCP, "libgmsh.so.5.0"):
        if (NATIVE / so).exists():
            file = f"{so.split('.')[0]}.wasm"
            shutil.copy(NATIVE / so, out / file)
            libraries.append({"file": file, "path": f"{SITE}/{so}"})
    (out / "engine.json").write_text(json.dumps({"packages": lock["packages"], "archives": ["site.zip", "engine.zip"], "site": "/", "libraries": libraries, "start": START}))
    print(f"{sum(f.stat().st_size for f in out.iterdir()) / 1e6:.0f} MB in {out}")


if __name__ == "__main__":
    main(sys.argv[1])
