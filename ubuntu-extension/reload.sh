#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="gnex-grammar-assistant@bhupinder1151.github.io"
TARGET_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"

echo ">>> [1/3] Compiling schemas..."
glib-compile-schemas "${SCRIPT_DIR}/schemas/"

echo ">>> [2/3] Syncing files to extension directory..."
mkdir -p "${TARGET_DIR}"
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

echo ">>> [3/3] Reloading extension in GNOME Shell..."
gnome-extensions disable "${UUID}" 2>/dev/null || true
sleep 0.5
gnome-extensions enable "${UUID}"

STATUS=$(gnome-extensions info "${UUID}" | grep -i "State:" | tr -d '[:space:]')
echo ">>> Extension reloaded! Current status: ${STATUS}"
echo ""
echo ">>> Checking latest GNOME Shell logs for GNEX Grammar Assistant..."
journalctl /usr/bin/gnome-shell -n 15 --no-pager | grep -i -E "grammar|error|stentry|stscroll" || echo ">>> No errors found in recent logs!"
