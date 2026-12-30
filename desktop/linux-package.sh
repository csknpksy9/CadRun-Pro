#!/bin/bash
# Makes the Linux packages from dist/CADRUN (pyinstaller desktop/cadrun.spec): a .deb for Ubuntu, Debian, Pardus and Mint, an AppImage for the others.
# Usage: bash desktop/linux-package.sh [strip] [deb] [appimage]      Needs dpkg-dev, squashfs-tools and curl.
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(node -p "require('./frontend/package.json').version")
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT

desktop_file() { # $1: the program
  cat <<EOF
[Desktop Entry]
Type=Application
Name=CADRUN
GenericName=CAD, CAE, CAM
Comment=2D drafting, 3D design, analysis and manufacturing
Comment[tr]=2B çizim, 3B tasarım, analiz ve üretim
Comment[de]=2D-Zeichnen, 3D-Konstruktion, Berechnung und Fertigung
Exec=$1 %F
Icon=cadrun
Terminal=false
StartupWMClass=CADRUN
Categories=Graphics;Engineering;
MimeType=application/x-cadrun;application/x-cadrun-import;image/vnd.dwg;image/vnd.dxf;model/step;model/iges;model/stl;model/3mf;model/obj;model/mtl;
EOF
}
# .cadrun files belong to the program; other kinds only list it under "Open with", as in installer.iss: a type that the system knows wins by its weight
mime_file() {
  echo '<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/x-cadrun"><comment>CADRUN</comment><icon name="cadrun"/>'
  for e in cadrun kadran ocad; do echo "    <glob pattern=\"*.$e\"/>"; done
  echo '  </mime-type>
  <mime-type type="application/x-cadrun-import"><comment>CAD</comment>'
  for e in dwg dxf dwt step stp iges igs fcstd stl 3mf obj plt sldprt sldasm catpart prt x_t x_b; do echo "    <glob weight=\"20\" pattern=\"*.$e\"/>"; done
  echo '  </mime-type>
</mime-info>'
}

strip() { # names that only a debugger needs, some 200 MB
  find dist/CADRUN/_internal/{vtkmodules,OCP} -name '*.so*' -type f -print0 | xargs -0 -P"$(nproc)" -n10 strip --strip-unneeded
}

deb() {
  local r=$W/deb
  mkdir -p "$r"/{DEBIAN,opt,usr/bin,usr/share/{applications,doc/cadrun,icons/hicolor/512x512/apps,mime/packages}}
  cp -a dist/CADRUN "$r/opt/cadrun"
  ln -s /opt/cadrun/CADRUN "$r/usr/bin/cadrun"
  desktop_file /opt/cadrun/CADRUN > "$r/usr/share/applications/cadrun.desktop"
  mime_file > "$r/usr/share/mime/packages/cadrun.xml"
  cp desktop/cadrun.png "$r/usr/share/icons/hicolor/512x512/apps/"
  printf 'CADRUN %s\nhttps://github.com/csknpksy9/CadRun-Pro\n\nGPL-3.0, /opt/cadrun/_internal/LICENSE\n' "$V" > "$r/usr/share/doc/cadrun/copyright"
  # Ubuntu since 24.04 gives a program the closed rooms of its web engine only with a profile, see linux.py
  printf 'abi <abi/4.0>,\ninclude <tunables/global>\nprofile cadrun /opt/cadrun/{CADRUN,_internal/PySide6/Qt/libexec/QtWebEngineProcess} flags=(unconfined) {\n  userns,\n}\n' > "$r/opt/cadrun/apparmor"
  cat > "$r/DEBIAN/control" <<EOF
Package: cadrun
Version: $V
Architecture: amd64
Maintainer: CADRUN <noreply@github.com>
Installed-Size: $(du -sk "$r/opt" | cut -f1)
Depends: libc6 (>= 2.35), libstdc++6 (>= 12), libgcc-s1, libgl1, libegl1, libopengl0, libx11-6, libx11-xcb1, libxcb1, libxcb-dri3-0, libxcb-glx0, libdrm2, libgbm1, libexpat1, libfontconfig1, libfreetype6, zlib1g, libglib2.0-0t64 | libglib2.0-0, libasound2t64 | libasound2, libwayland-client0, libwayland-cursor0, libwayland-egl1, libwayland-server0, xdg-utils
Section: graphics
Priority: optional
Homepage: https://github.com/csknpksy9/CadRun-Pro
Description: CAD, CAE and CAM in one program
 2D drafting, 3D design, technical drawings, strength analysis, machine
 elements, die and mould design, and G-code. Works without the internet.
EOF
  cat > "$r/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
# systems whose AppArmor does not know this kind of profile do not need it
if [ "$1" = configure ] && command -v apparmor_parser >/dev/null && [ -d /etc/apparmor.d ] && apparmor_parser --skip-kernel-load --skip-cache /opt/cadrun/apparmor >/dev/null 2>&1; then
  cp /opt/cadrun/apparmor /etc/apparmor.d/cadrun
  apparmor_parser -r /etc/apparmor.d/cadrun 2>/dev/null || true
fi
EOF
  cat > "$r/DEBIAN/prerm" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = remove ] && [ -f /etc/apparmor.d/cadrun ]; then
  apparmor_parser -R /etc/apparmor.d/cadrun 2>/dev/null || true
  rm -f /etc/apparmor.d/cadrun
fi
EOF
  chmod 755 "$r"/DEBIAN/p*
  chmod -R u=rwX,go=rX "$r/opt" "$r/usr"
  dpkg-deb --root-owner-group -Zxz -z4 --build "$r" "dist/CADRUN-Kurulum-$V-Linux.deb"
}

appimage() {
  local r=$W/app
  mkdir -p "$r/usr/share/mime/packages"
  cp -a dist/CADRUN "$r/cadrun"
  desktop_file CADRUN > "$r/cadrun.desktop"
  mime_file > "$r/usr/share/mime/packages/cadrun.xml"
  cp desktop/cadrun.png "$r/cadrun.png"; ln -s cadrun.png "$r/.DirIcon"
  cat > "$r/AppRun" <<'EOF'
#!/bin/sh
# --install puts CADRUN into the menu of the user, --uninstall takes it out again; drawings and settings stay
here=$(dirname "$(readlink -f "$0")") share=${XDG_DATA_HOME:-$HOME/.local/share} app=$HOME/.local/bin/CADRUN.AppImage
fresh() { update-desktop-database "$share/applications" 2>/dev/null; update-mime-database "$share/mime" 2>/dev/null; true; }
case "$1" in
  --install)
    set -e
    mkdir -p "$HOME/.local/bin" "$share/applications" "$share/icons/hicolor/512x512/apps" "$share/mime/packages"
    [ "$(readlink -f "$APPIMAGE")" = "$(readlink -f "$app")" ] || cp "$APPIMAGE" "$app.new"
    [ ! -f "$app.new" ] || mv "$app.new" "$app"
    chmod +x "$app"
    sed "s|^Exec=CADRUN|Exec=\"$app\"|" "$here/cadrun.desktop" > "$share/applications/cadrun.desktop"
    cp "$here/cadrun.png" "$share/icons/hicolor/512x512/apps/"
    cp "$here/usr/share/mime/packages/cadrun.xml" "$share/mime/packages/"
    fresh; echo "CADRUN: $app"; exit ;;
  --uninstall)
    rm -f "$app" "$share/applications/cadrun.desktop" "$share/icons/hicolor/512x512/apps/cadrun.png" "$share/mime/packages/cadrun.xml"
    fresh; exit ;;
esac
exec "$here/cadrun/CADRUN" "$@"
EOF
  chmod 755 "$r/AppRun"
  curl -fsSL --retry 3 -o "$W/runtime" https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64
  echo "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d  $W/runtime" | sha256sum -c
  mksquashfs "$r" "$W/fs" -root-owned -noappend -comp zstd -Xcompression-level 16 -b 1M -no-progress -quiet
  cat "$W/runtime" "$W/fs" > "dist/CADRUN-Kurulum-$V-Linux.AppImage"
  chmod 755 "dist/CADRUN-Kurulum-$V-Linux.AppImage"
}

[ $# -gt 0 ] || set -- strip deb appimage
for k; do "$k"; done
