#!/usr/bin/env bash
# Runs all tests inside Docker. Nothing is installed on this machine.
#   ./tests/run.sh                        run everything, in parallel containers
#   ./tests/run.sh Popup                  run one group (or Group.test_name)
#   UBUNTU=26.04 ./tests/run.sh           use a newer GNOME: 24.10 has 47, 25.04 has 48, 25.10 has 49, 26.04 has 50, 26.10 has 51
#   OPENROUTER_API_KEY=... ./tests/run.sh Live    ask a real free model
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
ubuntu=${UBUNTU:-24.04}
image=ai-grammar-checker-test:$ubuntu
output=$repo/tests/output
[ "$ubuntu" = 24.04 ] || output=$output-$ubuntu
prefix=ai-grammar-checker-test-$$

docker build -q --build-arg UBUNTU="$ubuntu" -t "$image" "$repo/tests" >/dev/null

# Each part gets its own container and its own GNOME Shell. The groups are read from the
# test file, so a new one always runs; the largest go first, each to the emptiest part.
# Live is left out: it asks a real AI, so it only runs by name.
PARTS=7
if [ $# -gt 0 ]; then
    parts=("$*")
else
    mapfile -t parts < <(
        awk '/^class /{ name = $2; sub(/[(:].*/, "", name) } /^    def test_/{ count[name]++ }
             END { for (name in count) if (name != "Live") print count[name], name }' "$repo/tests/test_extension.py" |
        sort -k1,1nr -k2 |
        awk -v parts="$PARTS" '{ best = 1; for (i = 2; i <= parts; i++) if (load[i] + 0 < load[best] + 0) best = i
                                 load[best] += $1; names[best] = names[best] " " $2 }
                               END { for (i = 1; i <= parts; i++) if (names[i]) print substr(names[i], 2) }')
    [ ${#parts[@]} -gt 0 ] || { echo 'No tests found' >&2; exit 1; }
fi

cleanup() { for i in "${!parts[@]}"; do docker rm -f "$prefix-$i" >/dev/null 2>&1 || true; done; }
trap cleanup EXIT
rm -rf "$output"
mkdir -p "$output"

run_part() {
    local status=0
    # The source is mounted read-only; no ports are published.
    # shellcheck disable=SC2086
    docker run --init --name "$prefix-$1" -e OPENROUTER_API_KEY -e MONKEY_SEED -v "$repo":/src:ro "$image" \
        timeout 180 bash /src/tests/session.sh $2 > "$output/results-$1.txt" 2>&1 || status=$?
    docker cp -q "$prefix-$1":/home/tester/output "$output/part-$1" 2>/dev/null || true
    return $status
}

pids=()
for i in "${!parts[@]}"; do
    [ "$i" = 0 ] || sleep 1.5  # starting several GNOME Shells at once makes them stall
    run_part "$i" "${parts[i]}" & pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done

cat "$output"/results-*.txt
echo
echo "Logs and screenshots: $output"
[ $status = 0 ] && echo 'ALL PASSED' || echo 'SOME TESTS FAILED'
exit $status
