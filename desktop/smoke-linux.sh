#!/bin/sh
# Tries the program on a screen of its own, as on a desktop: sh desktop/smoke-linux.sh <program> <output folder>
set -e
cd "$(dirname "$0")"
[ -d node_modules/puppeteer-core ] || npm install --no-save --no-package-lock puppeteer-core@24
exec xvfb-run -a -s "-screen 0 1600x1000x24" sh -c 'openbox & sleep 1; exec node smoke.mjs "$1" "$2"' sh "$1" "$2"
