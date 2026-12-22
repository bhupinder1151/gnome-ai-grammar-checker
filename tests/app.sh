#!/usr/bin/env bash
# Opens a small GNOME desktop in a window, with the extension running in it.
# Nothing is installed on this machine, and everything is gone when you close it.
#   ./tests/app.sh                                add an API key in the extension's settings
#   OPENROUTER_API_KEY=... ./tests/app.sh         start with OpenRouter set up
#   APP_SIZE=1600x900 ./tests/app.sh              use another window size
# Needs an X11 display (or Xwayland).
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
ubuntu=24.04  # newer versions cannot open the desktop in a window like this
image=ai-grammar-checker-test:$ubuntu
docker build -q -t "$image" "$repo/tests" >/dev/null

# Lets the container open a window. The copy is needed because the user inside
# the container cannot read ~/.Xauthority. Its folder is closed to other users.
private=$(mktemp -d)
cookie=$private/xauthority
trap 'rm -rf "$private"' EXIT
touch "$cookie"
xauth nlist "$DISPLAY" | sed 's/^..../ffff/' | xauth -f "$cookie" nmerge - 2>/dev/null
chmod 644 "$cookie"
number=${DISPLAY#*:}; number=${number%%.*}

# --ipc=host: the window is drawn through memory shared with the X server.
docker run --rm --init --ipc=host --name ai-grammar-checker-app \
    -e DISPLAY=":$number" -e XAUTHORITY=/tmp/xauthority -e OPENROUTER_API_KEY -e APP_SIZE \
    -v "/tmp/.X11-unix/X$number:/tmp/.X11-unix/X$number" -v "$cookie":/tmp/xauthority:ro \
    -v "$repo":/src:ro "$image" bash /src/tests/session.sh --app
