#!/bin/bash
# The reader for files of SolidWorks, CATIA, NX and others, compiled to WebAssembly into reader/: the program of backend/cadmpeg.sh, which
# runs inside the page on a phone or tablet (frontend/src/device/reader.js). Needs Rust 1.89 or later; takes 15 to 30 minutes.
set -e
cd "$(dirname "$0")"
rustup target add wasm32-wasip1
CARGO_BUILD_TARGET=wasm32-wasip1 CARGO_TARGET_WASM32_WASIP1_RUSTFLAGS="-C link-arg=-zstack-size=8388608" sh ../../backend/cadmpeg.sh
mkdir -p reader && mv ../../backend/bin/cadmpeg.wasm reader/
