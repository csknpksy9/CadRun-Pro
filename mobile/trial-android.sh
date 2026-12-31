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
adb logcat -c; adb shell am start -W -n $APP/.MainActivity
for i in $(seq 1 100); do
  sleep 4
  [ "$i" = 3 ] && picture start
  said=$(adb logcat -d | grep -a -o 'TRIAL [^"]*' | awk '!s[$0]++')
  grep -qE 'PASSED|FAILED' <<< "$said" && break
  adb shell pidof $APP >/dev/null || { echo "the program has ended"; break; }
done
echo "$said"; picture end
adb shell dumpsys meminfo $APP | grep -E 'TOTAL|Native Heap' | head -4; adb shell dumpsys meminfo | grep -iE "webview|cadrun|sandboxed" | head
grep -q PASSED <<< "$said" || { adb logcat -d | grep -aiE 'chromium|capacitor|cadrun|lowmemory|FATAL' | tail -60 | cut -c1-400; exit 1; }
