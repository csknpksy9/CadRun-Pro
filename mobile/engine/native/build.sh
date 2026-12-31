#!/bin/bash
# What the engine for phones and tablets needs and nobody publishes for WebAssembly, built from its sources into native/out:
#   OCP       OpenCASCADE 7.9.3 with the Python bindings of the modules that the program uses
#   gmsh      the mesh of the analyses, for one thread
#   pyamg     the solver for large analyses
#   drop      the loops of backend/cam/drop.py
# bash mobile/engine/native/build.sh [folder for the work]    about an hour on four cores; needs cmake, ninja, cargo, git and uv.
# The outcome depends only on this folder and on which modules of OpenCASCADE the code names (.github/workflows/mobile.yml keeps it).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../.." && pwd); OUT=$HERE/out; W=${1:-$HERE/../cache/native}
mkdir -p "$OUT" "$W"; cd "$W"
EMSDK_VERSION=5.0.3 PYODIDE=314.0.8 PYTHON=3.14.2
FLAGS="-fPIC -fwasm-exceptions -sSUPPORT_LONGJMP=wasm"
JOBS=${JOBS:-$(nproc)}

got() { # file url sha256
  [ -f "$1" ] || { curl -fsSL --retry 5 -o "$1.part" "$2"; mv "$1.part" "$1"; }
  echo "$3  $1" | sha256sum -c --quiet
}
at() { # folder repository commit
  [ -d "$1/.git" ] && [ "$(git -C "$1" rev-parse HEAD)" = "$3" ] && return
  rm -rf "$1"; git init -q "$1"; git -C "$1" fetch -q --depth 1 "$2" "$3"; git -C "$1" checkout -q FETCH_HEAD
}

# ---------- tools ----------
[ -d emsdk ] || git clone -q --depth 1 https://github.com/emscripten-core/emsdk
(cd emsdk && ./emsdk install $EMSDK_VERSION >/dev/null && ./emsdk activate $EMSDK_VERSION >/dev/null)
set +u; source emsdk/emsdk_env.sh 2>/dev/null; set -u
[ -d py ] || { uv venv -q --python 3.14 py; uv pip install -q --python py/bin/python pyodide-build==0.39.4; }
py/bin/pyodide xbuildenv install --url "https://github.com/pyodide/pyodide/releases/download/$PYODIDE/xbuildenv-$PYODIDE.tar.bz2" >/dev/null
INCLUDE=$(py/bin/pyodide config get python_include_dir)
got pyodide.tar.bz2 "$(py/bin/python -c "import json;print(json.load(open('$HERE/../engine.lock.json'))['pyodide']['url'])")" "$(py/bin/python -c "import json;print(json.load(open('$HERE/../engine.lock.json'))['pyodide']['sha'])")"
[ -f pyodide/pyodide.asm.wasm ] || tar xjf pyodide.tar.bz2 pyodide/pyodide.asm.wasm
cargo build -q --release --manifest-path "$HERE/inner/Cargo.toml" --target-dir "$W/inner"

# A library of static ones: linked, bound inside (inner), and without what nothing asks for
library() { # name of the outcome, then what is linked
  local to=$1; shift
  em++ -sSIDE_MODULE=1 $FLAGS -O1 "$@" -o whole.wasm
  inner/release/inner whole.wasm bound.wasm pyodide/pyodide.asm.wasm
  "$EMSDK/upstream/bin/wasm-opt" bound.wasm -o "$OUT/$to" --remove-unused-module-elements --all-features
}

# ---------- small ones ----------
emcc -O3 -fPIC -sSIDE_MODULE=1 "$HERE/drop.c" -o "$OUT/drop.so"
if ! ls "$OUT"/pyamg-*.whl >/dev/null 2>&1; then
  got pyamg.tar.gz https://files.pythonhosted.org/packages/source/p/pyamg/pyamg-5.4.1.tar.gz b5829ce39687655ce68db4415c93ee171056bb4e41e7b798ef4e6e9f9f93beae
  rm -rf pyamg-5.4.1; tar xzf pyamg.tar.gz; (cd pyamg-5.4.1 && "$W/py/bin/pyodide" build . -o "$OUT" >"$W/pyamg.log" 2>&1) || { tail -30 "$W/pyamg.log"; exit 1; }
fi

# ---------- OpenCASCADE ----------
got occt.tar.gz https://github.com/Open-Cascade-SAS/OCCT/archive/refs/tags/V7_9_3.tar.gz "$(cat "$HERE/occt.sha256")"
[ -d OCCT-7_9_3 ] || tar xzf occt.tar.gz
py/bin/python "$HERE/occt.py" OCCT-7_9_3
OFF=$(for m in ApplicationFramework DETools DataExchange Draw Visualization; do printf -- '-DBUILD_MODULE_%s=OFF ' $m; done; for u in FFMPEG FREEIMAGE FREETYPE OPENVR TBB TCL XLIB; do printf -- '-DUSE_%s=OFF ' $u; done)
emcmake cmake -S OCCT-7_9_3 -B occt -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_LIBRARY_TYPE=Static -DBUILD_CPP_STANDARD=C++17 -DBUILD_RESOURCES=OFF \
  -DBUILD_RELEASE_DISABLE_EXCEPTIONS=ON -DBUILD_DOC_Overview=OFF -DBUILD_USE_PCH=OFF $OFF "-DBUILD_ADDITIONAL_TOOLKITS=TKDESTEP TKDEIGES TKXCAF TKDESTL" \
  -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG -DNo_Exception" -DCMAKE_CXX_FLAGS="$FLAGS" -DCMAKE_C_FLAGS="$FLAGS" >occt.log
ninja -C occt -j "$JOBS" >>occt.log || { grep -A20 FAILED occt.log | head -40; exit 1; }
LIBS=$(dirname "$(find occt -name libTKernel.a | head -1)")
rm -f "$LIBS/libTKXMesh.a" # an empty plugin with a name that TKMesh has too

# ---------- gmsh ----------
at gmsh https://github.com/live-clones/gmsh 29726e7237db13ff77ef3f2db2d7fb9499c4e65c # 5.0.0
git -C gmsh checkout -q -- . && git -C gmsh apply "$HERE/gmsh.patch"
ON=$(for o in ALGLIB ANN BLOSSOM BUILD_LIB EIGEN HXT MESH METIS NETGEN OCC OCC_STATIC OPTHOM PARSER POST QUADTRI TETGEN TINYOBJLOADER; do printf -- '-DENABLE_%s=ON ' $o; done)
emcmake cmake -S gmsh -B gmsh-b -G Ninja -DCMAKE_BUILD_TYPE=Release -DDEFAULT=OFF $ON -DOCC_INC="$W/occt/include/opencascade" \
  -DCMAKE_LIBRARY_PATH="$W/$LIBS" -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=BOTH -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=BOTH \
  -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DCMAKE_C_FLAGS_RELEASE="-O2 -DNDEBUG" -DCMAKE_CXX_FLAGS="$FLAGS" -DCMAKE_C_FLAGS="$FLAGS" >gmsh.log
ninja -C gmsh-b -j "$JOBS" lib >>gmsh.log || { grep -A20 FAILED gmsh.log | head -40; exit 1; }
library libgmsh.so.5.0 -Wl,--whole-archive gmsh-b/libgmsh.a -Wl,--no-whole-archive -Wl,--start-group "$LIBS"/*.a -Wl,--end-group
cp gmsh/api/gmsh.py "$OUT/"

# ---------- its bindings ----------
got ocp.zip https://github.com/CadQuery/OCP/releases/download/7.9.3.1.1/OCP_src_stubs_Linux.zip 2c5ecdb81bd74a96c024fbf148dd14b9367884063c37461b543f89f8d69ac00e
[ -d ocp ] || unzip -q ocp.zip -d ocp
SRC=$(dirname "$(find "$W/ocp" -name OCP_specific.inc | head -1)")
at pybind11 https://github.com/pybind/pybind11 "$(git ls-remote https://github.com/pybind/pybind11 'refs/tags/v3.0.1^{}' refs/tags/v3.0.1 | tail -1 | cut -f1)"
at fmt https://github.com/fmtlib/fmt "$(git ls-remote https://github.com/fmtlib/fmt 'refs/tags/11.2.0^{}' refs/tags/11.2.0 | tail -1 | cut -f1)"
mkdir -p own/o; uv pip install -q --python py/bin/python --target cq --no-deps cadquery==2.8.0
py/bin/python "$HERE/ocp.py" "$SRC" own "$ROOT/backend" cq/cadquery
{
  echo "rule cc"
  echo "  command = em++ -std=c++17 -Os -g0 -fvisibility=hidden $FLAGS -DFMT_HEADER_ONLY -DNo_Exception -w -I$SRC -I$W/pybind11/include -I$W/fmt/include -I$W/occt/include/opencascade -I$INCLUDE -c \$in -o \$out"
  echo "build o/OCP.o: cc OCP.cpp"
  while read -r m; do for x in "" _pre; do echo "build o/$m$x.o: cc $SRC/$m$x.cpp"; done; done <own/modules.txt
} >own/build.ninja
ninja -C own -j "$JOBS" >own.log || { grep -A20 FAILED own.log | head -40; exit 1; }
# -O1 above: more would put all registrations into one function of many megabytes, for which a browser needs gigabytes
library OCP.cpython-314-wasm32-emscripten.so own/o/*.o -Wl,--start-group "$LIBS"/*.a -Wl,--end-group
ls -la "$OUT"
