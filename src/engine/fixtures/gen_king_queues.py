#!/usr/bin/env python3
"""Build king_queues.json (KING.SCN after New game, RT_SEED=1): the per-planet build-queue chains (tests/e2e/core/test_scenario_queues.py,
RT_SEED=1 RT_QUEUES_OUT=<q.json>) and the rand() call log of New game (gdb on the native build, rand_log.gdb; run
`RT_NO_MEM=1 RT_SEED=1 RT_GAME_CMD=<wrapper running: gdb -q -batch -x rand_log.gdb --args build/out/remember "$@" > gdb.log> pytest tests/e2e/core/test_scenario_queues.py`).
The rand log has every rand() after New game's srand: caller address (return address in build/out/remember) and the value (MSVCR100 LCG replayed from the seed).
Usage: gen_king_queues.py <q.json> <gdb.log> [nm -n output of build/out/remember]"""
import bisect, json, os, subprocess, sys

q = json.load(open(sys.argv[1]))
calls = [int(l.split()[1], 16) for l in open(sys.argv[2]) if l.startswith("R ")]
seed = 1
nm = subprocess.run("nm -n '%s/build/out/remember' | grep -i ' t '" % os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../..")), shell=True, capture_output=True, text=True).stdout.split("\n")
tab = [(int(x.split()[0], 16), x.split()[2]) for x in nm if x.strip()]
addrs = [a for a, _ in tab]
func = lambda a: tab[bisect.bisect_right(addrs, a) - 1][1]
st, log = seed, []
for n, c in enumerate(calls):
    st = (st * 214013 + 2531011) & 0xffffffff
    log.append({"n": n, "caller": "0x%x" % c, "func": func(c), "value": (st >> 16) & 0x7fff})
out = {
    "_produced_by": "tests/e2e/core/test_scenario_queues.py (queues, /proc/<pid>/mem) + gdb rand log (rand_log.gdb) + gen_king_queues.py; KING.SCN, RT_SEED=1",
    "seed": {"RT_SEED": 1, "note": "srand(RT_SEED) replaces the seed given by New game (start_new_game: srand(DAT_005a9f28), a time-like counter, so the default seed is not fixed); "
             "the planet placement is seed-independent but planet f54/fac/fb0/fb4/stock and some f50/f5c are rand-driven (neutral normal planets: fac, fb0, fb4 in {0.95, 1.0, 1.05}, f54 = 0.5*fac)",
             "randCallsAfterSrand": len(calls), "callsPerFunction": {f: sum(1 for c in log if c["func"] == f) for f in sorted({c["func"] for c in log})},
             "callerOrder": "9 draws g_004a92c0, 48 draws g_0048b310 (8 x 6), then 428 draws g_00424250 (planet generation, ~9-14 draws per planet: 5 at +0x1e96, then 1ee9, 2827 or 2857, 1f1a, 1f4b, optionally 2887)"},
    "randLog": log,
    "planetQueues": q["planets"],
}
json.dump(out, open(os.path.join(os.path.dirname(__file__), "king_queues.json"), "w"), indent=0, ensure_ascii=False)
print(len(log), out["seed"]["callsPerFunction"])
