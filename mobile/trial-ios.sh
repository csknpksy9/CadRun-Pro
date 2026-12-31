#!/bin/bash
# Builds the program with the trial in its page for the simulator, starts it there and waits for what trial.js says
set -u
APP=io.github.csknpksy9.cadrun; T=${RUNNER_TEMP:-/tmp}; cd "$(dirname "$0")/ios/App"
cp ../../trial.js App/public/trial.js; sed -i '' 's|</body>|<script src="trial.js"></script></body>|' App/public/index.html
xcodebuild -quiet -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -derivedDataPath "$T/sim" CODE_SIGNING_ALLOWED=NO build || exit 1
picture() { xcrun simctl io "$ID" screenshot -t jpeg "$T/shot.jpg" >/dev/null 2>&1; sips -Z 1000 "$T/shot.jpg" >/dev/null; echo "PICTURE $1"; base64 -i "$T/shot.jpg"; }
said=""
for kind in "iPhone" "iPad"; do
  ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys;print([d['udid'] for r,l in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in l if d['name'].startswith('$kind')][-1])")
  xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b >/dev/null
  xcrun simctl install "$ID" "$T"/sim/Build/Products/Debug-iphonesimulator/App.app || exit 1
  (xcrun simctl launch --console-pty "$ID" $APP > "$T/log.txt" 2>&1 &)
  for i in $(seq 1 75); do sleep 4; grep -aqE 'TRIAL.*(PASSED|FAILED)' "$T/log.txt" && break; done
  said=$(grep -a TRIAL "$T/log.txt" | cut -c1-500); echo "$kind"; echo "$said"; picture "$kind"
  grep -q PASSED <<< "$said" || { tail -60 "$T/log.txt" | cut -c1-400; exit 1; }
  xcrun simctl shutdown "$ID"
done
