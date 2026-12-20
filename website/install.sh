#!/usr/bin/env bash
# PAI One-Command Installer for Linux (x86_64) & macOS (Apple silicon / Intel)
set -euo pipefail

REPO="${PAI_REPO:-RiteshGmoger/PAI}"
OS="$(uname -s)"
ARCH="$(uname -m)"

fetch_file() {
  local url="$1" dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 2 "$url" -o "$dest"
  elif command -v wget >/dev/null 2>&1; then
    wget -O "$dest" "$url"
  else
    echo "  Install curl or wget first, then re-run this script." >&2
    exit 1
  fi
}

printf "\n  \033[1;36mPAI · Personal AI Assistant (v0.1.60)\033[0m\n"

if [ "$OS" = "Linux" ]; then
  if [ "$ARCH" != "x86_64" ]; then
    echo "  PAI Linux AppImage currently targets x86_64 (detected: $ARCH). Build from source with ./showcase/tauri/build.sh." >&2
    exit 1
  fi
  DEST_DIR="${HOME}/.local/bin"
  mkdir -p "$DEST_DIR"
  APP="${DEST_DIR}/PAI.AppImage"
  WRAPPER="${DEST_DIR}/pai"
  URL="${PAI_DOWNLOAD_URL:-https://github.com/${REPO}/releases/latest/download/PAI_0.1.60_amd64.AppImage}"
  echo "  Downloading PAI AppImage to ${APP}..."
  fetch_file "$URL" "${APP}.part"
  mv -f "${APP}.part" "$APP"
  chmod +x "$APP"
  # Ubuntu 24.04+ often omits libfuse2 by default; APPIMAGE_EXTRACT_AND_RUN works everywhere without FUSE.
  cat > "$WRAPPER" <<'EOF'
#!/usr/bin/env bash
if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
  export APPIMAGE_EXTRACT_AND_RUN=1
fi
exec "${HOME}/.local/bin/PAI.AppImage" "$@"
EOF
  chmod +x "$WRAPPER"
  DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$DESKTOP_DIR"
  cat > "${DESKTOP_DIR}/pai.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=PAI
Comment=Personal AI Assistant
Exec=${WRAPPER} --panel
Terminal=false
Categories=Utility;Development;
EOF
  echo "  Installed PAI to ${WRAPPER} (desktop entry added). Launching..."
  nohup "$WRAPPER" --panel >/dev/null 2>&1 &
elif [ "$OS" = "Darwin" ]; then
  TMP_DMG="$(mktemp -t pai-installer).dmg"
  SUFFIX="aarch64"
  [ "$ARCH" = "x86_64" ] && SUFFIX="x64"
  URL="${PAI_DOWNLOAD_URL:-https://github.com/${REPO}/releases/latest/download/PAI_0.1.60_${SUFFIX}.dmg}"
  echo "  Downloading PAI macOS disk image..."
  fetch_file "$URL" "$TMP_DMG"
  echo "  Opening PAI.dmg — drag PAI.app to Applications."
  open "$TMP_DMG"
else
  echo "  Unsupported OS: $OS. On Windows, run install.ps1 in PowerShell." >&2
  exit 1
fi
