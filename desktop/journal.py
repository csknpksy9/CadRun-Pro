"""The journal: what the program did and what went wrong, in a file on this computer that a user may hand on when something does not work.
Nothing sends it anywhere. It may end up on a public page, so nothing personal gets into it in the first place: no names of files, folders,
parts or people, and nothing out of a drawing. Of an error it keeps the kind and the places in the program; of its text only what comes from
Python or from OpenCASCADE, never what our own messages say, since they name the user's things. The page does the same, see cad/journal.js."""
import getpass
import logging
import os
import platform
import re
import socket
import threading
import time
import traceback
from pathlib import Path

NAME, BEFORE, FULL = "cadrun-gunluk.txt", "cadrun-gunluk-onceki.txt", 1_000_000
HIDDEN = "…"
# these speak of the code, not of what it works on
PLAIN = (AttributeError, TypeError, IndexError, NameError, ArithmeticError, MemoryError, RecursionError, ImportError)
PATHS = re.compile(r"(?:[A-Za-z]:[\\/]|\\\\|file:|(?<![\w.])/(?=[^\s/]+/)).*")  # to the end of the line: folders have spaces in their names

SERVING = re.compile(r"(^|[\\/])(anyio|starlette|fastapi|uvicorn|asyncio|concurrent)[\\/]")  # how a question reaches the engine says nothing about the fault


def own_names():
    """What tells whose computer this is."""
    got = {Path.home().name}
    for ask in (getpass.getuser, socket.gethostname):
        try:
            got.add(ask())
        except Exception:  # an account without a name
            pass
    return sorted((n for n in got if len(n) > 2), key=len, reverse=True)


def quoted(text):
    """Words in quotes stay when they can only be a name in the code."""
    return re.sub(r"(['\"])(.*?)\1", lambda m: m[0] if re.fullmatch(r"[A-Za-z_][\w.]*(\(\))?", m[2], re.ASCII) else HIDDEN, text)


def frames(tb, most=14):
    rows = [f"{os.path.basename(f.filename.replace(chr(92), '/'))}:{f.lineno} {f.name}" for f in traceback.extract_tb(tb) if not SERVING.search(f.filename)]
    return rows[-most:]


def told(e):
    """An exception without the user's things: its kind, its text where that is harmless, and where it happened."""
    kind, rows, text = type(e), frames(e.__traceback__), ""
    if isinstance(e, OSError):
        text = e.strerror or ""
    elif isinstance(e, PLAIN) or kind.__module__.startswith("OCP") or (rows and rows[-1].startswith("gmsh.py")):
        text = quoted((str(e).strip().splitlines() or [""])[0][:300])
    out = [f"{kind.__name__}: {text}" if text else kind.__name__, *rows]
    before = e.__cause__ or (None if e.__suppress_context__ else e.__context__)
    return out + (["sebep olan:", *told(before)] if before is not None and before is not e else [])


def fallen(trace):
    """What faulthandler wrote when the program was brought down: the reason and the places in the program."""
    why, threads = [], [[]]
    for line in trace.splitlines():
        place = re.match(r'\s*File "(.*)", line (\d+) in (\S+)', line)
        if place:
            threads[-1].append(f"{re.split(r'[\\/]', place[1])[-1]}:{place[2]} {place[3]}")
        elif re.match(r"(Fatal Python error|Windows fatal exception): [\w .:()-]+$", line, re.ASCII):
            why.append(line)
        elif " thread 0x" in f" {line.lower()}":  # the one that fell goes first
            threads.append(["düşen iş parçacığı:" if line.startswith("C") else "öteki iş parçacığı:"])
    return (why + [x for t in sorted(threads, key=lambda t: t[:1] != ["düşen iş parçacığı:"]) for x in t])[:80] if why else []


class Journal(logging.Handler):
    def __init__(self, folder):
        super().__init__(logging.WARNING)
        self.folder, self.names, self.last, self.gate, self.crashed = Path(folder), own_names(), None, threading.Lock(), False
        self.folder.mkdir(parents=True, exist_ok=True)
        self._trace = None

    # ---------- writing ----------
    def clean(self, line):
        line = PATHS.sub(HIDDEN, str(line))
        for n in self.names:
            line = re.sub(rf"(?<!\w){re.escape(n)}(?!\w)", HIDDEN, line, flags=re.I)
        return "".join(c for c in line if c.isprintable() or c == " ")[:600]

    def _put(self, text):
        with self.gate:
            try:
                path = self.folder / NAME
                if path.exists() and path.stat().st_size > FULL:
                    os.replace(path, self.folder / BEFORE)
                with open(path, "a", encoding="utf-8") as f:
                    f.write(text)
            except OSError:  # a full disk, or another window at the same moment: the program goes on without
                pass

    def note(self, kind, lines):
        head, *rest = [self.clean(x) for x in lines]
        self._put("".join([f"{time.strftime('%Y-%m-%d %H:%M:%S')} [{kind}] {head}\n", *(f"    {x}\n" for x in rest)]))

    def page(self, lines):
        """Lines the page has put together, with their time."""
        self._put("".join(f"{self.clean(x)}\n" for x in lines[:200] if isinstance(x, str)))

    def emit(self, record):
        try:
            what = getattr(record, "what", "")
            what = f" ({what})" if re.fullmatch(r"[\w.+-]{1,24}", str(what), re.ASCII) else ""
            e = record.exc_info[1] if record.exc_info else None
            # the text of the program line, with its gaps empty: what would be put in them may be a name
            said = re.sub(r"%[-\d.]*[a-z]", HIDDEN, record.msg) if isinstance(record.msg, str) and record.name.split(".")[0] in ("root", "uvicorn", "native_cad") else ""
            lines = [f"{'' if record.name == 'root' else record.name + ': '}{quoted(said) or record.levelname}{what}", *(told(e) if e else [])]
            if lines != self.last:  # the same again and again, as when a model is built anew at every step
                self.last = lines
                self.note("motor", lines)
        except Exception:
            self.handleError(record)

    # ---------- the program itself ----------
    def begin(self, version):
        """Starts a session, and tells of earlier ones that did not come to their end."""
        import faulthandler
        for f in self.folder.glob("acik-*.txt"):
            self._look_back(f)
        self.note("program", [f"CADRUN {version} başladı. {platform.system()} {platform.release()} {platform.version() if os.name == 'nt' else ''} {platform.machine()}, {os.cpu_count()} çekirdek"])
        try:
            self._trace = open(self.folder / f"acik-{os.getpid()}-{int(time.time())}.txt", "w", encoding="utf-8")
            if os.name != "nt":
                import fcntl
                fcntl.flock(self._trace, fcntl.LOCK_EX | fcntl.LOCK_NB)
            # Windows: only the thread that fell. There the window also reports faults that it then deals with by itself.
            faulthandler.enable(self._trace, all_threads=os.name != "nt")
        except OSError:
            logging.exception("journal")

    def _look_back(self, f):
        try:
            if os.name != "nt":
                import fcntl
                with open(f) as held:
                    fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)  # refused while its program is open
            trace = f.read_text(encoding="utf-8", errors="replace")
            f.unlink()  # Windows refuses this while its program is open
        except OSError:
            return
        why = fallen(trace)
        self.crashed = self.crashed or bool(why)
        self.note("program", ["Önceki oturum beklenmedik biçimde kapandı", *why] if why else ["Önceki oturum kapanışını bildirmedi (bilgisayar kapanmış ya da program sonlandırılmış olabilir)"])

    def end(self):
        """The session ends as it should."""
        import faulthandler
        if not self._trace:
            return
        self.note("program", ["Kapandı"])
        faulthandler.disable()
        name, self._trace = self._trace.name, self._trace.close()
        try:
            os.unlink(name)
        except OSError:
            pass

    # ---------- reading ----------
    def text(self, most=150_000):
        out = ""
        for name in (BEFORE, NAME):
            try:
                out += (self.folder / name).read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
        return out if len(out) <= most else out[-most:].split("\n", 1)[-1]
