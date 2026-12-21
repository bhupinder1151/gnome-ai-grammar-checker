#!/usr/bin/env bash
# Runs inside the container: install the extension, start a session, then run
# the tests, or the desktop in a window if the first argument is --app.
set -euo pipefail
export XDG_RUNTIME_DIR=/tmp/run XDG_CURRENT_DESKTOP=GNOME
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
mkdir -p ~/output

uuid=gnex-grammar-assistant@bhupinder1151.github.io
target=~/.local/share/gnome-shell/extensions/$uuid
mkdir -p "$target"
(cd /src && cp -r metadata.json extension.js prefs.js stylesheet.css schemas lib ui icons "$target"/)
glib-compile-schemas --strict "$target/schemas"

if [ "${1:-}" != --app ]; then
    for test in /src/tests/*.test.js; do gjs -m "$test"; done
fi

# GNOME Shell will not start without a system bus; an empty private one will do.
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/system_bus
dbus-daemon --session --address="$DBUS_SYSTEM_BUS_ADDRESS" --fork --nopidfile

inside() {
    # The keyring starts empty, with a throwaway password.
    printf test | gnome-keyring-daemon --unlock --components=secrets > /dev/null
    if [ "${1:-}" != --app ]; then
        exec python3 -B /src/tests/test_extension.py "$@"
    fi
    if [ -n "${OPENROUTER_API_KEY:-}" ]; then
        printf %s "$OPENROUTER_API_KEY" | secret-tool store --label='Grammar Assistant API Key (openrouter)' \
            xdg:schema org.gnome.shell.extensions.bhupinder1151.grammar_assistant provider openrouter
        gsettings --schemadir "$target/schemas" set org.gnome.shell.extensions.bhupinder1151.grammar-assistant active-provider openrouter
        unset OPENROUTER_API_KEY
    fi
    gsettings set org.gnome.shell enabled-extensions "['$uuid']"
    gsettings set org.gnome.shell welcome-dialog-last-shown-version 999
    exec env MUTTER_DEBUG_DUMMY_MODE_SPECS="${APP_SIZE:-1200x660}" gnome-shell --nested --wayland
}
export -f inside
export uuid target
# Test results go to stdout; noise from the desktop services goes to a log.
exec dbus-run-session -- bash -c 'inside "$@"' inside "$@" 2> ~/output/session.log
