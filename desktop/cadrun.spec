# Build: pyinstaller desktop/cadrun.spec   (after `yarn build` in frontend/)
import json
import sys
from importlib.metadata import files
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files, collect_submodules, copy_metadata

ROOT = Path(SPECPATH).parent
reader = [(str(p), "bin") for p in (ROOT / "backend" / "bin").glob("cadmpeg*")]  # from backend/cadmpeg.sh; without it SolidWorks, CATIA and NX files do not open
# the mesher: gmsh.py looks for its library beside itself; the wheel keeps it outside the package, where PyInstaller does not look
LIB = {"win32": "gmsh-4.15.dll", "darwin": "libgmsh.4.15.dylib"}.get(sys.platform, "libgmsh.so.4.15")
mesher = [(str(Path(f.locate()).resolve()), ".") for f in files("gmsh") if f.name == LIB]
assert mesher, "the gmsh library was not found"
MAC, LINUX = sys.platform == "darwin", sys.platform.startswith("linux")
a = Analysis(
    [str(ROOT / "desktop" / "main.py")],
    pathex=[str(ROOT / "backend"), str(ROOT / "desktop")],
    binaries=reader + mesher,
    datas=[(str(ROOT / "frontend" / "build"), "frontend/build"), (str(ROOT / "frontend" / "src" / "fonts"), "fonts"), (str(ROOT / "LICENSE"), "."), (str(ROOT / "backend" / "cadmpeg-LICENSE"), "."), *collect_data_files("pdfminer"), *copy_metadata("pyamg"), *([(str(ROOT / "desktop" / "cadrun.png"), ".")] if LINUX else [])],
    hiddenimports=["server", "cad_engine", "clerk_auth", *(["mac", "mac_trial"] if MAC else ["linux", "webview.platforms.qt", *(f"PySide6.Qt{m}" for m in "Core Gui Widgets Network PrintSupport WebChannel WebEngineCore WebEngineWidgets".split())] if LINUX else []), *collect_submodules("uvicorn"), *collect_submodules("pyamg", filter=lambda n: ".tests" not in n)],
    excludes=["tkinter", "matplotlib", "IPython", "pytest", "PyQt5", "PyQt6", "gi" if LINUX else "PySide6"],
)
if LINUX:
    # These come from the user's computer (packages in desktop/linux-package.sh): its graphics drivers need them at least as new as they were built with
    HOST = ("libstdc++.so", "libgcc_s.so", "libdrm.so", "libgbm.so", "libwayland-", "libX11", "libxcb.so", "libxcb-dri", "libxcb-glx", "libexpat.so", "libfontconfig.so", "libfreetype.so", "libz.so", "libasound.so", "libglib-2", "libgobject-2", "libgio-2", "libgmodule-2", "libgthread-2")
    a.binaries = [b for b in a.binaries if not Path(b[0]).name.startswith(HOST)]
exe = EXE(PYZ(a.pure), a.scripts, exclude_binaries=True, name="CADRUN", console=False, icon=None if LINUX else str(ROOT / "desktop" / ("cadrun.icns" if MAC else "cadrun.ico")))
folder = COLLECT(exe, a.binaries, a.datas, name="CADRUN")
if MAC:
    version = json.loads((ROOT / "frontend" / "package.json").read_text())["version"]
    # .cadrun files belong to the program; other kinds only list it under "Open with" and keep the program they open in, as in installer.iss
    others = "dwg dxf dwt step stp iges igs fcstd stl 3mf obj plt sldprt sldasm catpart prt x_t x_b".split()
    BUNDLE(
        folder, name="CADRUN.app", icon=str(ROOT / "desktop" / "cadrun.icns"), version=version,
        bundle_identifier="io.github.csknpksy9.cadrun",  # the unsaved work and the settings are kept under this name: never change it
        info_plist={
            "CFBundleDevelopmentRegion": "tr", "LSMinimumSystemVersion": "14.0", "NSHighResolutionCapable": True, "LSApplicationCategoryType": "public.app-category.graphics-design",
            "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},
            "UTExportedTypeDeclarations": [{"UTTypeIdentifier": "io.github.csknpksy9.cadrun.drawing", "UTTypeDescription": "CADRUN", "UTTypeConformsTo": ["public.data"], "UTTypeTagSpecification": {"public.filename-extension": ["cadrun", "kadran", "ocad"]}}],
            "CFBundleDocumentTypes": [
                {"CFBundleTypeName": "CADRUN", "CFBundleTypeRole": "Editor", "LSHandlerRank": "Owner", "LSItemContentTypes": ["io.github.csknpksy9.cadrun.drawing"], "CFBundleTypeIconFile": "cadrun.icns"},
                {"CFBundleTypeName": "CAD", "CFBundleTypeRole": "Viewer", "LSHandlerRank": "Alternate", "CFBundleTypeExtensions": others},
            ],
        },
    )
