#!/bin/bash
# Which addresses does the installed program reach on Linux and macOS? Seen by the kernel, beside net_audit.py for Windows.
# On a computer for trials only, with sudo: bash desktop/net_audit_unix.sh <program> <idle|used|crash|control> <seconds>
# Linux: the program runs as a user of its own, "auditor", and every packet of that user is written down.
# macOS: tcpdump writes the program behind every packet of the computer.
set -u
bad=0
exe=$1 mode=$2 wait=$3 here=$(cd "$(dirname "$0")" && pwd); out=$(mktemp -d); chmod 777 "$out"
mac=; [ "$(uname)" != Darwin ] || mac=1
crash='const t = (await (await fetch("http://127.0.0.1:9222/json")).json()).find((x) => x.url.startsWith("http://127.0.0.1"));
const w = new WebSocket(t.webSocketDebuggerUrl); w.onopen = () => { w.send(JSON.stringify({ id: 1, method: "Page.crash" })); setTimeout(() => process.exit(0), 3000); };'
as() { if [ $mac ]; then "$@"; else sudo -u auditor -H env PATH="$PATH" "$@"; fi; }

if [ $mac ]; then
  sudo tcpdump -i pktap,all -k INP -n -l > "$out/packets" 2> "$out/tcpdump" &
  (while sleep 1; do ps axo pid,comm; done | awk '!s[$0]++ { print; fflush() }' > "$out/all") & watcher=$!
  began=$(date '+%Y-%m-%d %H:%M:%S')
else
  id auditor >/dev/null 2>&1 || sudo useradd -m auditor
  sudo sed -i 's/^hosts:.*/hosts: files dns/' /etc/nsswitch.conf # names are asked for by packets, not through a service
  for t in iptables ip6tables; do
    sudo $t -I OUTPUT -m owner --uid-owner auditor -j LOG --log-prefix "CADRUN-NET "
    sudo $t -I OUTPUT -m owner --uid-owner auditor -o lo -p tcp ! --dport 53 -j ACCEPT
  done
  sudo dmesg -C; sudo dmesg -w > "$out/packets" &
  sudo tcpdump -i any -n -l udp port 53 > "$out/names" 2>/dev/null &
fi
sleep 4
as curl -s -o /dev/null https://example.com # proof that a connection is seen
sleep 6; cp "$out/packets" "$out/proof"
[ $mac ] || { echo BEGIN | sudo tee /dev/kmsg > /dev/null; sleep 1; }

start() { # what else it is given goes into its environment
  if [ $mac ]; then env "$@" "$exe" > "$out/program" 2>&1 &
  else as env "$@" xvfb-run -a -s "-screen 0 1600x1000x24" sh -c "openbox & sleep 1; exec '$exe'" > "$out/program" 2>&1 & fi
}
running() { pgrep -f "$(basename "$exe")" > /dev/null; }
end() { if [ $mac ]; then pkill -f "$exe"; else sudo pkill -u auditor; fi; sleep 5; }
case $mode in
  control) sleep "$wait" ;;
  idle) start A=1; sleep "$wait"; running || echo "FAILED: the program ended by itself"; end; start A=1; sleep 60; end ;;
  used) # a computer without a graphics card starts the program twice the first time, see watch() in linux.py
    start A=1; sleep 45; end
    if [ $mac ]; then (cd "$here" && node smoke.mjs "$exe" "$out/smoke") > "$out/program" 2>&1; else as sh "$here/smoke-linux.sh" "$exe" "$out/smoke" > "$out/program" 2>&1; fi
    echo "trial ended with $?"; grep '^ok ' "$out/program" | tail -4; grep -E 'FAILED|TIMEOUT|Error' "$out/program" | head ;;
  crash) start A=1; sleep 45; end; start CADRUN_DEBUG_PORT=9222; sleep 60
    ps axo pid,ppid,command | grep -iE 'webkit|webengine' | grep -v grep | cut -c1-160
    if [ $mac ]; then pkill -SEGV -f com.apple.WebKit.WebContent && echo crashed; else node --input-type=module -e "$crash" && echo crashed || { echo "FAILED: could not crash it"; bad=1; }; fi
    sleep "$wait"; end; start A=1; sleep 60; end ;;
esac
sudo pkill tcpdump; sudo pkill dmesg; sleep 2

if [ $mac ]; then
  kill $watcher; tail -2 "$out/tcpdump"
  echo "===== packets out of this computer, by program ($mode) ====="
  grep -v '(lo0' "$out/packets" | grep -oE 'proc [^,)]*.*' | sed -E 's/:[0-9]+//; s/(eproc [^:]*):[0-9]+/\1/' | awk '{
    who = $0; sub(/\).*/, "", who); to = "?"; if (match($0, /> [0-9a-fA-F.:]+/)) to = substr($0, RSTART + 2, RLENGTH - 2)
    name = ""; if (match($0, /(A|AAAA|HTTPS|PTR|SVCB|Type65)\?? [A-Za-z0-9_.-]+\./)) name = substr($0, RSTART, RLENGTH)
    print who " | " to " | " name }' | sort | uniq -c | sort -k2 | head -500
  grep -q curl "$out/proof" || { echo "FAILED: the control connection was not seen"; bad=1; }
  if grep -v '(lo0' "$out/packets" | grep -qiE 'proc[^)]*(cadrun|webkit)'; then echo "FAILED: CADRUN or its window reached outside"; bad=1; fi
  # macOS fetches its lists of dangerous web sites on its own time too. What counts is whether the program asks that service, see mac.py
  for p in $(log show --start "$began" --style compact --predicate 'process CONTAINS "SafeBrowsing"' | grep -oE 'SafeBrowsing.Service.peer\[[0-9]+' | grep -oE '[0-9]+$' | sort -u); do
    who=$(grep -E "^ *$p " "$out/all" | head -1); echo "asked the Safe Browsing service: $p $who"
    case $who in *CADRUN*) echo "FAILED: the program wakes the Safe Browsing service"; bad=1 ;; esac
  done
else
  echo "===== packets of the program out of this computer, and names it asked for ($mode) ====="
  sum() { grep CADRUN-NET "$1" | grep -oE 'OUT=\S*|DST=\S+|PROTO=\S+|DPT=\S+' | paste -sd' ' | sed 's/OUT=/\nOUT=/g' | sort | uniq -c; }
  sed '1,/BEGIN/d' "$out/packets" > "$out/after"; grep -q BEGIN "$out/packets" || { echo "FAILED: no mark"; bad=1; }
  echo "proof:"; sum "$out/proof"; echo "the program:"; sum "$out/after"; grep CADRUN-NET "$out/after" | head; echo "names asked for on this computer:"; grep -oE '(A|AAAA|HTTPS|PTR)\? \S+' "$out/names" | sort | uniq -c
  grep -q CADRUN-NET "$out/proof" || { echo "FAILED: the control connection was not seen"; bad=1; }
  ! grep -q CADRUN-NET "$out/after" || { echo "FAILED: the program reached outside"; bad=1; }
fi
tail -c 600 "$out/program" 2>/dev/null
log="$HOME/Library/Application Support/CADRUN/cadrun.log"; [ $mac ] || log=/home/auditor/.local/share/CADRUN/cadrun.log
[ "$mode" = control ] || { echo "pages the window asked its own program for: $(sudo grep -c 'HTTP/1.1" 200' "$log")"; }
exit $bad
