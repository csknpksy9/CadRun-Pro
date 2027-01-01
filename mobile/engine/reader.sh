#!/bin/bash
# The reader for files of SolidWorks, CATIA, NX and others, compiled to WebAssembly into reader/: the program of backend/cadmpeg.sh, which
# runs inside the page on a phone or tablet (frontend/src/device/reader.js). Needs Rust 1.89 or later; takes 15 to 30 minutes.
set -e
cd "$(dirname "$0")"
rustup target add wasm32-wasip1
export CARGO_BUILD_TARGET=wasm32-wasip1 CARGO_TARGET_WASM32_WASIP1_RUSTFLAGS="-C link-arg=-zstack-size=8388608"
# its library leaves the clock of the system out of WebAssembly, one of its commands asks for it all the same
(cd ../../backend && bash -c "$(sed '/^cargo install/i sed -i.old s/SystemClock/ManualClock/g src/inspect/features.rs' cadmpeg.sh)" ./cadmpeg.sh)
mkdir -p reader && mv ../../backend/bin/cadmpeg.wasm reader/
