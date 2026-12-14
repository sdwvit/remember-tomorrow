#!/bin/sh
# Regenerate king_tick_output.json: the native C tick_planet_output (gcc -m32 host build, like gen_tick_output.sh) run planet by planet,
# in native index order, over data/economy_base.json + fixtures/king_start.json. Run tools/export_engine_data.py first.
set -e
D=$(cd "$(dirname "$0")" && pwd); R=$(cd "$D/../../../.." && pwd)
gcc -m32 -std=gnu17 -w "$D/king_tick_oracle.c" "$R/modules/economy/tick_output.c" -o /tmp/king_tick_oracle
python3 - "$D/../data/economy_base.json" "$D/king_start.json" <<'PY' | /tmp/king_tick_oracle > "$D/king_tick_output.json"
import json, sys
s = {**json.load(open(sys.argv[1])), **json.load(open(sys.argv[2]))}
print(s["localEmpire"], s["tables"]["base"]); print(s["tables"]["hex"])
ps = sorted(s["planets"], key=lambda p: p["index"]); print(len(ps))
for p in ps:
    print(p["rec"]); print(len(p["items"]))
    for it in p["items"]:
        c = it["costs"] or []
        print(it["type"], len(c), *[f"{k} {a!r}" for k, a in c])
PY
echo wrote "$D/king_tick_output.json"
