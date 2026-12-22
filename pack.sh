#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="ai-grammar-checker@bhupinder1151.github.io"

echo "========================================================"
echo "Packaging AI Grammar Checker for GNOME Extension Store"
echo "UUID: ${UUID}"
echo "========================================================"

cd "${SCRIPT_DIR}"

# 1. Compile schema to ensure validity
echo "[1/3] Validating GSettings schema..."
glib-compile-schemas "${SCRIPT_DIR}/schemas/"

# 2. Package into standard .shell-extension.zip
echo "[2/3] Building distribution zip package..."
gnome-extensions pack \
    --extra-source=lib \
    --extra-source=ui \
    --extra-source=icons \
    --extra-source=stylesheet.css \
    --extra-source=LICENSE \
    --force

ZIP_FILE="${SCRIPT_DIR}/${UUID}.shell-extension.zip"

echo "[3/3] Verifying package contents..."
unzip -l "${ZIP_FILE}"

echo "========================================================"
echo "Packaging Complete!"
echo "Ready for upload to: https://extensions.gnome.org/upload/"
echo "Zip package path: ${ZIP_FILE}"
echo "========================================================"
