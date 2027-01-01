#!/bin/bash
# Installs the package with the trial in its page on the running emulator and waits for what trial.js says
set -u
APP=io.github.csknpksy9.cadrun
picture() { adb exec-out screencap -p > shot.png; echo "PICTURE $1"; python3 -c "
import subprocess,sys,base64
try:
    from PIL import Image
    im=Image.open('shot.png').convert('RGB'); im.thumbnail((620,1100)); im.save('shot.jpg',quality=70); print(base64.b64encode(open('shot.jpg','rb').read()).decode())
except Exception as e: print('no picture',e)"; }
pip install -q --break-system-packages pillow 2>/dev/null || pip install -q pillow
adb shell dumpsys webviewupdate | grep -i "current webview" || true
adb install -r mobile/android/app/build/outputs/apk/debug/app-debug.apk || exit 1
# Touches what bears this text in the window in front
touch_text() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  local at; at=$(adb exec-out cat /sdcard/ui.xml | python3 -c "
import re,sys
for n in re.findall(r'<node [^>]*>', sys.stdin.read()):
    if re.search(r'(text|content-desc)=\"' + re.escape(sys.argv[1]) + r'\"', n):
        a,b,c,d=map(int,re.search(r'bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n).groups()); print((a+c)//2,(b+d)//2); break" "$1")
  [ -n "$at" ] && adb shell input tap $at
}
choose() { # a file in the window of the system
  for _ in 1 2 3 4 5 6; do
    sleep 2; touch_text "$1" && { echo "touched $1"; return; }
    touch_text "Show roots" && sleep 1 && touch_text "Downloads"
  done
  echo "$1 is not in the window"; picture window
}
adb root >/dev/null; sleep 3; adb wait-for-device
for f in mobile/trial-files/*; do adb push "$f" /sdcard/Download/ >/dev/null; done
adb push mobile/trial-files/kutu.step /sdcard/Download/verilen.step >/dev/null
adb shell content call --method scan_volume --uri content://media --arg external_primary >/dev/null
done_steps=" "
adb logcat -c; adb shell am start -W -n $APP/.MainActivity
for i in $(seq 1 200); do
  sleep 4
  [ "$i" = 3 ] && picture start
  said=$(adb logcat -d | grep -a -o 'TRIAL [^"]*' | awk '!s[$0]++')
  grep -qE 'PASSED|FAILED' <<< "$said" && break
  step=$(grep -oE '(PICK|HAND|END) \S+' <<< "$said" | tail -1)
  if [ -n "$step" ] && [[ "$done_steps" != *" $step;"* ]]; then
    done_steps="$done_steps $step;"; name=${step#* }
    case $step in
      PICK*) choose "$name" ;;
      HAND*) adb shell am start -a android.intent.action.VIEW_DOWNLOADS >/dev/null; choose "$name"; sleep 3 # in the program "Files"
        adb shell pidof $APP >/dev/null && adb shell dumpsys activity activities | grep -m1 topResumedActivity | grep -q $APP || { picture chooser; touch_text CADRUN; sleep 1; touch_text "Just once"; } ;;
      END*) sleep 3; adb shell "ps -A -o PID,NAME | grep sandboxed_process"; adb shell "kill -9 \$(pidof -s \$(ps -A -o NAME | grep webview.*sandboxed_process | head -1))"; sleep 2; choose "$name" ;;
    esac
  fi
  adb shell pidof $APP >/dev/null || { echo "the program has ended"; break; }
done
echo "$said"; picture end
adb shell dumpsys meminfo $APP | grep -E 'TOTAL|Native Heap' | head -4; adb shell dumpsys meminfo | grep -iE "webview|cadrun|sandboxed" | head
grep -q PASSED <<< "$said" || { adb logcat -d | grep -aiE 'chromium|capacitor|cadrun|lowmemory|FATAL' | tail -60 | cut -c1-400; exit 1; }
