# CADRUN on phones and tablets

One program for Android and iOS. The page is the one of the desktop program (`frontend`, built with `yarn build:device`); the engine is the one of the server (`backend`), run **inside the device** by Python compiled to WebAssembly. Nothing is asked of another computer: the Android package does not even have the permission to reach the internet.

| Folder | What it is |
|---|---|
| `engine/build.py` | Puts the engine together: Pyodide, the Python packages (`engine.lock.json`, each checked by its SHA-256) and the code of `backend` |
| `engine/native/build.sh` | Compiles what nobody publishes for WebAssembly: OpenCASCADE with its bindings, gmsh, pyamg (about an hour) |
| `engine/reader.sh` | Compiles the reader for files of SolidWorks, CATIA, NX and others (cadmpeg, as in `backend/cadmpeg.sh`) |
| `engine/shim` | Stands in for what a device does not have: threads, numba, the pictures of cadquery |
| `android`, `ios` | The native projects (Capacitor); `icons.mjs` draws their pictures from the logo |
| `trial.js`, `trial-*.sh` | The trial on a virtual phone, run by `.github/workflows/mobile.yml` |

In the page: `frontend/src/device` (engine in a worker, files of the device) and `frontend/src/cad/touch.js` (fingers, small screens).

## Building

Node 24, Python 3.14, and for the packages Android Studio (Java 21) or Xcode.

```sh
bash mobile/engine/native/build.sh                       # once
bash mobile/engine/reader.sh                             # once
(cd frontend && yarn install && yarn build:device)
python3 mobile/engine/build.py frontend/build-device/engine
cd mobile && npm ci && npx cap sync
cd android && ./gradlew assembleRelease                  # or open mobile/ios/App/App.xcodeproj in Xcode
```

## Limits

- One thing at a time: while an analysis runs, the 3D engine answers nothing else.
- The engine needs about 1 GB of memory; the system view of Android must be version 114 or later, iOS 17.4 or later.
- The key that signs packages is not in the repository. The workflow takes it from the secrets `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`; without them it signs with a test key, and such a package can not be updated by the next one.
