#!/usr/bin/env bash
# Installs the current code and shows recent messages from the extension.
# Style changes show at once. Changed JavaScript needs a GNOME Shell restart.
set -euo pipefail

"$(dirname "${BASH_SOURCE[0]}")/install.sh"

echo
echo 'Recent messages from GNOME Shell about the extension:'
journalctl /usr/bin/gnome-shell -n 50 --no-pager 2>/dev/null | grep -iE 'grammar' || echo '  none'
