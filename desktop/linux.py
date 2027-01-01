"""What the program needs on Linux beside main.py: Qt's window, the sandbox of its web engine, the programs of the computer."""
import ctypes
import os
import subprocess
import sys
import threading
from pathlib import Path

WORDS = {
    "global.quit": "Çık", "global.ok": "Tamam", "global.cancel": "Vazgeç", "global.saveFile": "Kaydet",
    "linux.openFile": "Dosya Aç", "linux.openFiles": "Dosya Aç",
}


def sandbox_works():
    """Whether this program may make the closed rooms in which the web engine keeps its pages. Ubuntu since 24.04 allows that only to
    programs it knows: the .deb package makes CADRUN known, an AppImage cannot. The engine would not start at all without them."""
    pid = os.fork()
    if not pid:
        try:
            c, uid, gid = ctypes.CDLL(None, use_errno=True), os.getuid(), os.getgid()
            ok = c.unshare(0x10000000) == 0  # CLONE_NEWUSER; Ubuntu lets this through and refuses what comes after it
            ok = ok and c.unshare(0x20000000 | 0x40000000) == 0  # CLONE_NEWPID, CLONE_NEWNET
            if ok:
                for name, line in (("setgroups", "deny"), ("uid_map", f"{uid} {uid} 1"), ("gid_map", f"{gid} {gid} 1")):
                    with open(f"/proc/self/{name}", "w") as f:
                        f.write(line)
            os._exit(0 if ok else 1)
        except BaseException:
            os._exit(1)
    return os.waitpid(pid, 0)[1] == 0


def prepare(data, version, debug_port):
    """Before the engine starts its threads, and before Qt is loaded."""
    if os.getuid() == 0 or not sandbox_works():
        # the page is the program's own and is served by the program; it cannot reach other addresses
        os.environ["QTWEBENGINE_DISABLE_SANDBOX"] = "1"
    # drivers the engine does not know well, such as those of virtual computers, are left without 3D otherwise, and the program needs it
    flags = [os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", ""), "--ignore-gpu-blocklist"]
    # only the program's own page from this computer: no errands of the engine and no search for a proxy, as in quiet.py
    flags += ["--disable-background-networking", "--disable-component-update", "--no-proxy-server", os.environ.get("CADRUN_TEST_WEBVIEW", "").replace('"', "")]
    if plain_graphics(data, version):
        flags.append("--disable-gpu-compositing")
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = " ".join(flags).strip()
    os.environ["QT_API"] = "pyside6"
    if debug_port:
        os.environ["QTWEBENGINE_REMOTE_DEBUGGING"] = debug_port
    from PySide6.QtGui import QGuiApplication
    QGuiApplication.setDesktopFileName("cadrun")  # the icon and the name in the dock come from cadrun.desktop


def plain_graphics(data, version):
    """Whether the window stayed empty on this computer with this version of the program, see watch()."""
    try:
        return (Path(data) / "graphics.txt").read_text() == version
    except OSError:
        return False


def empty(image):
    """Whether a picture has one colour only. The program always shows menus."""
    image = image.scaled(200, 125)
    return len({image.pixel(x, y) for x in range(image.width()) for y in range(image.height())}) < 2


def watch(window, data, version, ended):
    """Some graphics drivers, and computers without one, hand no picture to the window: the page works, and nobody sees it. Then the
    program starts once more and puts the picture together without the graphics card (only the 3D view uses it), and remembers that."""
    if plain_graphics(data, version):
        return
    from PySide6.QtCore import QTimer

    def look():
        if not window.native.isVisible() or window.native.isMinimized() or not empty(window.native.webview.grab().toImage()):
            return
        print("EMPTY-WINDOW", flush=True)  # for the log
        (Path(data) / "graphics.txt").write_text(version)
        ended()
        env = {**outside_env(), "PYINSTALLER_RESET_ENVIRONMENT": "1"}
        os.execve(sys.executable, [sys.executable, *(sys.argv[1:] if getattr(sys, "frozen", False) else sys.argv)], env)

    def loaded():
        window.events.loaded -= loaded
        # the first pictures come a moment after the page; the window belongs to the thread that made it
        threading.Timer(1.5, lambda: QTimer.singleShot(0, window.native, look)).start()

    window.events.loaded += loaded


def outside_env(env=os.environ):
    """The environment for programs of the computer: they must not find the libraries that CADRUN brings along."""
    out = {k: v for k, v in env.items() if not k.startswith(("QT_", "QTWEBENGINE_", "QML", "_PYI"))}
    before = out.pop("LD_LIBRARY_PATH_ORIG", None)  # PyInstaller keeps the user's own value here
    out.pop("LD_LIBRARY_PATH", None)
    if before:
        out["LD_LIBRARY_PATH"] = before
    return out


def show(path):
    """Opens a file in the program the user has for it."""
    subprocess.run(["xdg-open", str(path)], check=True, env=outside_env(), stdin=subprocess.DEVNULL, timeout=20)
