"""Automated trial on macOS: the window there has no debugging port, so this opens one. Only with CADRUN_DEBUG_PORT set, see main.py.
Clicks and keys go through the event queue of the program like those of a user. smoke-mac.mjs is the other end."""
import base64
import json
import queue
import socketserver
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CODES = dict(zip("asdfghzxcvbqweryt123465=97-80]ou[ip", (*range(10), *range(11, 36)))) | dict(zip("lj'k;\\,/nm.", range(37, 48))) | {" ": 49}
NAMED = {"Enter": (36, "\r"), "Escape": (53, "\x1b"), "Backspace": (51, "\x7f"), "Tab": (48, "\t")}


def serve(port, window):
    import AppKit
    import WebKit
    from PyObjCTools import AppHelper

    app = AppKit.NSApplication.sharedApplication()

    def on_main(fn, wait=120):
        """Runs fn(done) on the thread of the window and waits until done(value) is called"""
        got = queue.Queue()

        def go():
            try:
                fn(got.put)
            except Exception as e:
                got.put({"error": repr(e)})
        AppHelper.callAfter(go)
        return got.get(timeout=wait)

    def view():
        from webview.platforms.cocoa import BrowserView
        return next(iter(BrowserView.instances.values())).webview

    def evaluate(q, done):
        def told(value, error):
            done({"error": str(error.userInfo().get("WKJavaScriptExceptionMessage") or error)} if error else {"value": value})
        view().callAsyncJavaScript_arguments_inFrame_inContentWorld_completionHandler_(q["js"], None, None, WebKit.WKContentWorld.pageWorld(), told)

    def click(q, done):
        v, w = view(), window.native
        at = v.convertPoint_toView_(AppKit.NSMakePoint(q["x"], q["y"] if v.isFlipped() else v.bounds().size.height - q["y"]), None)
        for kind in (AppKit.NSEventTypeMouseMoved, AppKit.NSEventTypeLeftMouseDown, AppKit.NSEventTypeLeftMouseUp):
            app.postEvent_atStart_(AppKit.NSEvent.mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure_(
                kind, at, 0, AppKit.NSProcessInfo.processInfo().systemUptime(), w.windowNumber(), None, 0, 1, 1.0), False)
        done({"value": True})

    def key(q, done):
        k, flags = q["key"], AppKit.NSEventModifierFlagCommand if q.get("cmd") else 0
        code, chars = NAMED.get(k) or (CODES[k.lower()], k)
        if len(k) == 1 and k.isupper():
            flags |= AppKit.NSEventModifierFlagShift
        for kind in (AppKit.NSEventTypeKeyDown, AppKit.NSEventTypeKeyUp):
            app.postEvent_atStart_(AppKit.NSEvent.keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode_(
                kind, AppKit.NSMakePoint(0, 0), flags, AppKit.NSProcessInfo.processInfo().systemUptime(), window.native.windowNumber(), None, chars, chars, False, code), False)
        done({"value": True})

    def shot(q, done):
        def told(image, error):
            if error:
                return done({"error": str(error)})
            png = AppKit.NSBitmapImageRep.imageRepWithData_(image.TIFFRepresentation()).representationUsingType_properties_(AppKit.NSBitmapImageFileTypePNG, {})
            done({"value": base64.b64encode(bytes(png)).decode()})
        view().takeSnapshotWithConfiguration_completionHandler_(None, told)

    def close(q, done):
        done({"value": True})  # first: the program may be gone after it
        AppHelper.callAfter(window.native.performClose_, None)

    def state(q, done):
        done({"value": {"dialog": app.modalWindow() is not None, "active": bool(app.isActive())}})

    ops = {"eval": evaluate, "click": click, "key": key, "shot": shot, "close": close, "state": state}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if self.headers.get("Origin") or self.headers.get("X-Cadrun-Trial") != "1":  # no web page may ask
                return self.send_error(403)
            q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            try:
                out = on_main(lambda done: ops[q["op"]](q, done))
            except Exception as e:
                out = {"error": repr(e)}
            body = json.dumps(out).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    class Server(ThreadingHTTPServer):
        server_bind = socketserver.TCPServer.server_bind  # its own also asks the network for the name of this computer, for half a minute

    threading.Thread(target=Server(("127.0.0.1", port), Handler).serve_forever, daemon=True).start()
