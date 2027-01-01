"""The engine inside a phone or tablet: the program of backend/server.py, asked without a network and without threads.

worker.js calls `answer` for every request of the page. An analysis starts after the answer to its request has gone out
(`work`), and tells the page how far it is through `tell_page`; meanwhile nothing else is answered."""
import subprocess
import sys
import threading
from pathlib import Path
from urllib.parse import unquote

import absent  # noqa: F401  first: the imports below name what it stands in for
import anyio.to_thread
from OCP.TopoDS import TopoDS
from pyodide.ffi import to_js

for _n in ("Vertex", "Edge", "Wire", "Face", "Shell", "Solid", "CompSolid", "Compound"):  # this build of OCP leaves the "_s" out
    if not hasattr(TopoDS, _n + "_s"):
        setattr(TopoDS, _n + "_s", getattr(TopoDS, _n))

threading.current_thread().name = "mesher"  # meshing.meshes then works here, not on a thread of its own


async def _here(work, *a, **k):
    return work(*a)


anyio.to_thread.run_sync = _here  # before the server is loaded: everything it hands to a thread is done at once

from ezdxf.fonts import fonts as _fonts  # noqa: E402

_fonts.font_manager.build([str(Path(__file__).parents[1] / "fonts")])  # a device shows no fonts of its own: DXF R12 measures texts with ours

import jobs  # noqa: E402
import native_cad  # noqa: E402
import server  # noqa: E402
import simulate  # noqa: E402

_later = []


class _Later:
    """In place of threading.Thread in jobs.py"""

    def __init__(self, target, args=(), daemon=None):
        self.go = lambda: target(*args)

    def start(self):
        _later.append(self.go)


class _Threading:
    Lock, Thread = threading.Lock, _Later


jobs.threading = _Threading

reader = run_reader = None  # the program that reads files of SolidWorks, CATIA, NX and others, and how to run it: from worker.js


def _read(*args):
    """In place of native_cad._run, which starts a program of the system"""
    if reader is None:
        raise ValueError("bu dosyaları okuyan ek program (cadmpeg) yüklenemedi")
    path = Path(args[1])
    code, said, made = run_reader(reader, to_js(args), str(path.parent), path.name, to_js(memoryview(path.read_bytes())))
    for name, data in made:
        (path.parent / name).write_bytes(data.to_bytes())
    return subprocess.CompletedProcess(args, code, "", said)


native_cad._run = _read
_solve = simulate.solve
tell_page = None


def _solved(st, study, names=None, tell=lambda part, text: None):
    def told(part, text):
        for j in jobs._jobs.values():
            j["seen"] = float("inf")  # the page can not ask while this runs; it stops an analysis by ending the engine
        tell(part, text)
        if tell_page:
            tell_page(part, text)
    return _solve(st, study, names, told)


simulate.solve = _solved


def work():
    while _later:
        _later.pop(0)()


async def answer(method, url, kind, body):
    """→ (status, headers, body)"""
    path, _, query = url.partition("?")
    data, out, got = bytes(body) if body is not None else b"", {}, []
    headers = [(b"content-length", str(len(data)).encode())]
    if kind:
        headers.append((b"content-type", kind.encode()))

    async def receive():
        return {"type": "http.request", "body": data, "more_body": False}

    async def send(m):
        if m["type"] == "http.response.start":
            out.update(m)
        else:
            got.append(m.get("body", b""))

    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "scheme": "http", "path": unquote(path),
             "raw_path": path.encode(), "query_string": query.encode(), "root_path": "", "headers": headers, "client": ("device", 0), "server": ("device", 0)}
    await server.app(scope, receive, send)
    return out["status"], {k.decode(): v.decode("latin1") for k, v in out["headers"]}, b"".join(got)


def python():
    return sys.version.split()[0]
