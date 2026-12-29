"""Prototype: a window like CADRUN's with chosen WebView2 settings. Usage: net_audit_app.py (settings in AUDIT)"""
import json, os, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import webview, quiet

class H(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.end_headers()
        self.wfile.write(b"<title>x</title><input value='deneme yazisi'><p>CADRUN")
s = ThreadingHTTPServer(("127.0.0.1", 48217), H)
threading.Thread(target=s.serve_forever, daemon=True).start()
quiet.webview2(**json.loads(os.environ["AUDIT"]))
if os.environ.get("CADRUN_DEBUG_PORT"): webview.settings["REMOTE_DEBUGGING_PORT"] = 9222
webview.create_window("x", "http://127.0.0.1:48217/")
webview.start(private_mode=False, storage_path=os.path.join(os.environ["LOCALAPPDATA"], "CADRUN", "web"))
os._exit(0)
