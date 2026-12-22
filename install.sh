#!/usr/bin/env bash
# Installs the extension for the current user and turns it on.
set -euo pipefail

source=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
uuid=ai-grammar-checker@bhupinder1151.github.io
target=$HOME/.local/share/gnome-shell/extensions/$uuid
folders=(schemas lib ui icons)

glib-compile-schemas --strict "$source/schemas"

if [ "$source" -ef "$target" ]; then
    # Deleting old files here would delete the source.
    echo "$target is a link to this folder, so there is nothing to copy."
elif [ -L "$target" ]; then
    echo "$target is a link to another folder. Remove the link first." >&2
    exit 1
else
    mkdir -p "$target"
    # Files that no longer exist in the source must not stay behind.
    for folder in "${folders[@]}"; do rm -rf "${target:?}/$folder"; done
    for item in metadata.json extension.js prefs.js stylesheet.css LICENSE "${folders[@]}"; do
        cp -r "$source/$item" "$target/"
    done
    echo "Installed in $target"
fi

if [ "${XDG_SESSION_TYPE:-}" = x11 ]; then
    restart='press Alt+F2, type r and press Enter'
else
    restart='log out and log in again'
fi

gnome-extensions disable "$uuid" 2>/dev/null || true
sleep 0.5
if gnome-extensions enable "$uuid" 2>/dev/null; then
    echo "The extension is on. Restart GNOME Shell to load changed code: $restart."
    echo "Settings: gnome-extensions prefs $uuid"
else
    echo
    echo 'It is not running yet, because GNOME only finds new extensions when it starts.'
    echo "  1. Restart GNOME Shell: $restart."
    echo "  2. Run: gnome-extensions enable $uuid"
fi
