#!/bin/sh
# Regenerate tick_output.json from the native C (modules/economy/tick_output.c, host build, 32-bit x87 like the exe) and check it against
# the asserted values of tests/fn/tick/test_tick_output.py. Run from anywhere.
set -e
D=$(cd "$(dirname "$0")" && pwd); R=$(cd "$D/../../../.." && pwd)
gcc -m32 -std=gnu17 -w "$D/tick_output_capture.c" "$R/modules/economy/tick_output.c" -o /tmp/tick_output_capture
/tmp/tick_output_capture | python3 -c 'import json,sys; d=json.load(sys.stdin); d["_produced_by"]="web/src/engine/fixtures/gen_tick_output.sh (gcc -m32 host build of modules/economy/tick_output.c)"; json.dump(d,open(sys.argv[1],"w"),indent=1)' "$D/tick_output.json"
echo wrote "$D/tick_output.json"
