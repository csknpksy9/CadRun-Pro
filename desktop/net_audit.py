"""Which addresses do the installed program and its WebView2 reach? Windows only, as administrator, with Sysmon installed.
Usage: python net_audit.py <CADRUN.exe> <output folder> <idle|used|crash> <seconds> [extra browser arguments]
Sysmon tells every connection and every name asked for, with the program that did it; the net log of WebView2 tells what was sent."""
import base64
import collections
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

exe, out, mode, seconds, *extra = sys.argv[1:]
out = Path(out).resolve()
out.mkdir(parents=True, exist_ok=True)
HERE, ARGS = Path(__file__).resolve().parent, "CADRUN_TEST_WEBVIEW"
LOG = "Microsoft-Windows-Sysmon/Operational"
CRASH = """
const t = (await (await fetch("http://127.0.0.1:9222/json")).json()).find((x) => x.url.startsWith("http://127.0.0.1"));
const w = new WebSocket(t.webSocketDebuggerUrl); w.onopen = () => { w.send('{"id":1,"method":"Page.crash"}'); setTimeout(() => process.exit(0), 3000); };"""


def run(n, wait):
    env = {**os.environ, ARGS: " ".join([*extra, f'--log-net-log="{out / f"net-{n}.json"}"', "--net-log-capture-mode=Everything"])}
    if mode == "crash":
        env["CADRUN_DEBUG_PORT"] = "9222"
    p = subprocess.Popen(exe.split("|"), env=env)
    time.sleep(20)
    assert p.poll() is None, "the program did not start"
    if mode == "crash":
        time.sleep(40)
        subprocess.run(["node", "--input-type=module", "-e", CRASH], check=False)
    time.sleep(wait)
    assert p.poll() is None, "the program ended by itself"
    subprocess.run(["taskkill", "/PID", str(p.pid)], check=False)
    try:
        p.wait(30)
    except subprocess.TimeoutExpired:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], check=False)
    time.sleep(5)


subprocess.run(["wevtutil", "cl", LOG], check=True)
subprocess.run(["curl.exe", "-s", "-o", "NUL", "https://example.com"], check=True)  # proof that a connection is seen
if mode == "used":  # the whole trial of the program: drawing, solids, analysis, CAM, files, many starts
    env = {**os.environ, ARGS: " ".join(extra)}
    print("smoke:", subprocess.run(["node", "smoke.mjs", exe, str(out / "smoke")], cwd=HERE, env=env).returncode)
else:
    run(1, int(seconds))
    run(2, 60)  # a second start, with the settings of the first
time.sleep(5)
web = Path(os.environ["LOCALAPPDATA"]) / "CADRUN" / "web"
for d in (web, Path(os.environ["ProgramData"]) / "Microsoft" / "Windows" / "WER", Path(os.environ["LOCALAPPDATA"]) / "Microsoft" / "Windows" / "WER"):
    print(*[f"{f.stat().st_size:9} {f}" for f in d.rglob("*") if f.is_file() and f.suffix.lower() in (".dmp", ".wer", ".mdmp")], sep="\n")
print(subprocess.run(["wevtutil", "qe", "Application", "/q:*[System[Provider[@Name='Windows Error Reporting']]]", "/f:text", "/rd:true", "/c:4"], capture_output=True, text=True).stdout)

raw = subprocess.run(["wevtutil", "qe", LOG, "/f:xml", "/e:Events"], capture_output=True, check=True).stdout.decode("utf-8", "replace")
ns, seen, started = "{http://schemas.microsoft.com/win/2004/08/events/event}", collections.Counter(), {}
for e in ET.fromstring(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", raw)):
    kind = int(e.find(f"{ns}System/{ns}EventID").text)
    d = {x.get("Name"): x.text or "" for x in e.iter(f"{ns}Data")}
    who = os.path.basename(d.get("Image", ""))
    if kind == 1:
        if who.lower() in ("msedgewebview2.exe", "cadrun.exe", "werfault.exe", "wermgr.exe"):
            started.setdefault(re.sub(r"\d{3,}", "#", d["CommandLine"]), d["CommandLine"])
    elif kind == 22:
        seen[who, "DNS", d["QueryName"]] += 1
    elif kind == 3 and not d["DestinationIp"].startswith("127.") and d["DestinationIp"] != "0:0:0:0:0:0:0:1":
        seen[who, d["Protocol"], f'{d["DestinationIp"]}:{d["DestinationPort"]} {d["DestinationHostname"]}'] += 1
lines = [f"{n:4} {' | '.join(k)}" for k, n in sorted(seen.items(), key=lambda x: (x[0][0].lower(), x[0][1:]))]
print("\n===== SYSMON: connections and names, all programs of the computer =====", *lines, sep="\n")
assert any("curl" in k[0].lower() for k in seen), "Sysmon did not see the control connection"
print("\n===== COMMAND LINES =====", *[c for c in started.values() if "--type=" not in c or "crashpad" in c], sep="\n")
(out / "sysmon.txt").write_text("\n".join([*lines, "", *started.values()]), encoding="utf-8")
for f in sorted(out.glob("net-*.json")):
    text = f.read_text(encoding="utf-8", errors="replace")
    sent = [base64.b64decode(b) for b in re.findall(r'"bytes":"((?:[A-Za-z0-9+/]{4}){8,}(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)"', text)]
    for b in [b for b in sent if b.startswith(b'{"request"')][:2]:
        print("\nSENT:", b[:2500].decode("utf-8", "replace"))
    print("HEADERS:", *sorted(set(re.findall(r'"((?:cookie|x-|sec-mesh|user-agent)[^"]{0,200})"', text, re.I))), sep="\n  ")
    asked = collections.Counter(u for u in re.findall(r'"url":"([^"]+)"', text) if not u.startswith(("http://127.0.0.1", "data:", "blob:")))
    print(f"\n===== NET LOG {f.name}: {len(text)} bytes, own page seen: {'http://127.0.0.1' in text} =====", *[f"{n:4} {u[:600]}" for u, n in asked.most_common()], sep="\n")
