#!/usr/bin/env bash
# Runs all tests inside Docker. Nothing is installed on this machine.
#   ./tests/run.sh                        run everything, in parallel containers
#   ./tests/run.sh Popup                  run one group (or Group.test_name)
#   UBUNTU=26.04 ./tests/run.sh           use a newer GNOME: 24.10 has 47, 25.04 has 48, 25.10 has 49, 26.04 has 50
#   OPENROUTER_API_KEY=... ./tests/run.sh Live    ask a real free model
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
ubuntu=${UBUNTU:-24.04}
image=ai-grammar-checker-test:$ubuntu
output=$repo/tests/output
[ "$ubuntu" = 24.04 ] || output=$output-$ubuntu
prefix=ai-grammar-checker-test-$$

docker build -q --build-arg UBUNTU="$ubuntu" -t "$image" "$repo/tests" >/dev/null

# Each part gets its own container and its own GNOME Shell.
if [ $# -gt 0 ]; then parts=("$*"); else parts=("Settings FirstUse" "Popup Services" History "DamagedHistory SelectedText Package Errors Install RandomUse" "Robustness HistoryList" Look "SignIn MoreServices UnsafeAddress"); fi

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
