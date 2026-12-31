#!/bin/bash
# Starts the program as from the menu, waits until its picture is on the screen, closes the window: bash desktop/start-linux.sh <program> <picture.png> [file]
# Needs xvfb, openbox, wmctrl and imagemagick.
set -u
[ -n "${INSIDE:-}" ] || INSIDE=1 exec xvfb-run -a -s "-screen 0 1600x1000x24" bash "$0" "$@"
log=${XDG_DATA_HOME:-$HOME/.local/share}/CADRUN/cadrun.log; rm -f "$log"
openbox >/dev/null 2>&1 & sleep 1
# the frame of the window alone has some hundred colours
t=$SECONDS; "$1" ${3:+"$3"} & p=$!
colours=0
until [ "$colours" -gt 1500 ] || [ $((SECONDS - t)) -gt 90 ] || ! kill -0 $p; do
  sleep 1; import -window root "$2" 2>/dev/null && colours=$(identify -format %k "$2")
done
echo "on the screen after $((SECONDS - t)) s, $colours colours"
grep -v 'HTTP/1.1\|^INFO' "$log" | sort | uniq -c | head -20
[ "$colours" -gt 1500 ] || { kill -9 $p; exit 1; }
sleep 3; wmctrl -c CADRUN
for i in $(seq 40); do kill -0 $p 2>/dev/null || { echo "closed"; exit 0; }; sleep 0.5; done
echo "does not close"; kill -9 $p; exit 1
