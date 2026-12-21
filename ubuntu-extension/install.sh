#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="gnex-grammar-assistant@bhupinder1151.github.io"
TARGET_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"

echo "========================================================"
echo "Installing GNEX Grammar Assistant Extension"
echo "UUID: ${UUID}"
echo "Target: ${TARGET_DIR}"
echo "========================================================"

# 1. Compile GSettings schemas
echo "[1/4] Compiling GSettings schema..."
glib-compile-schemas "${SCRIPT_DIR}/schemas/"

# 2. Prepare extension directory
echo "[2/4] Preparing local extension directory..."
mkdir -p "${TARGET_DIR}"

# 3. Copy files
echo "[3/4] Copying extension files..."
cp -r \
    "${SCRIPT_DIR}/metadata.json" \
    "${SCRIPT_DIR}/extension.js" \
    "${SCRIPT_DIR}/prefs.js" \
    "${SCRIPT_DIR}/stylesheet.css" \
    "${SCRIPT_DIR}/schemas" \
    "${SCRIPT_DIR}/lib" \
    "${SCRIPT_DIR}/ui" \
    "${SCRIPT_DIR}/icons" \
    "${TARGET_DIR}/"

# 4. Enable / Reload the extension
echo "[4/4] Reloading extension via gnome-extensions CLI..."
gnome-extensions disable "${UUID}" 2>/dev/null || true
sleep 0.5
gnome-extensions enable "${UUID}" || true

echo "========================================================"
echo "Installation complete!"
echo ""
echo "Note: If this is the first time installing on Wayland, you may"
echo "need to log out and log back in (or restart your session) for"
echo "GNOME Shell to discover the newly registered extension."
echo ""
echo "To open the extension settings directly:"
echo "  gnome-extensions prefs ${UUID}"
echo "========================================================"
