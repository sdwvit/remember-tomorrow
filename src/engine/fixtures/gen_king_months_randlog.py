#!/usr/bin/env python3
"""Build king_months_randlog.json from months_randlog.gdb (tests/e2e/core/test_scenario_months.py with RT_MONTHS_OUT=<raw.json>, RT_SEED=1): every rand() after New game's
srand(1) up to the end of tick 120, with the tick (DAT_005a7288) at the call, the caller (return address of rand, resolved with nm of build/out/remember) and up to three older
frames (gdb's heuristic unwind, may be unreliable). Values are replayed from the seed (MSVCR100 LCG). Usage: gen_king_months_randlog.py <raw.json>"""
import bisect, collections, json, os, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, "../../../.."))
raw = json.load(open(sys.argv[1]))
nm = subprocess.run("nm -n '%s/build/out/remember' | grep -i ' t '" % root, shell=True, capture_output=True, text=True).stdout.split("\n")
tab = sorted((int(x.split()[0], 16), x.split()[2]) for x in nm if x.strip())
addrs = [a for a, _ in tab]
def func(a):
    i = bisect.bisect_right(addrs, a) - 1
    return tab[i][1] if i >= 0 else "?"
st, log = 1, []
for r in raw:
    st = (st * 214013 + 2531011) & 0xffffffff
    v = (st >> 16) & 0x7fff
    log.append({"n": r["n"], "tick": r["tick"], "phase": r["tick"] % 10, "caller": "0x%x" % r["caller"], "func": func(r["caller"]), "value": v, "up": [func(a) for a in r["up"]]})
summ = collections.OrderedDict()
for e in log:
    summ.setdefault((e["tick"] % 10, e["func"]), 0)
    summ[(e["tick"] % 10, e["func"])] += 1
# per tick: which functions drew how many
per_tick = collections.OrderedDict()
for e in log:
    per_tick.setdefault(e["tick"], collections.OrderedDict())
    per_tick[e["tick"]][e["func"]] = per_tick[e["tick"]].get(e["func"], 0) + 1
# the g_0042ccf0 bonus: first rand of a phase-0 step, value % 100 == 11 -> the next rand picks the planet (value % planet count)
bonus, bonus_checks = [], []
for i, e in enumerate(log):
    if e["func"] == "g_0042ccf0":
        bonus_checks.append({"n": e["n"], "tick": e["tick"], "value": e["value"], "mod100": e["value"] % 100, "hit": e["value"] % 100 == 11})
        if e["value"] % 100 == 11:
            nxt = log[i + 1]
            bonus.append({"firstDraw": e["n"], "tick": e["tick"], "planetDraw": nxt["n"], "planetDrawFunc": nxt["func"], "planetIndex": nxt["value"] % 50})
out = {"_produced_by": "months_randlog.gdb + months_randlog.py + test_scenario_months.py + gen_king_months_randlog.py; KING.SCN, RT_SEED=1, native",
       "note": "n = 1-based draw index since srand(1) at New game (485 draws belong to New game, tick 0). phase = tick % 10 at the call (tick is the counter AFTER g_004a0e50's increment for that step). "
               "bonus: the g_0042ccf0(phase 0) draw whose value % 100 == 11, then the next draw % planet count (50) picks the planet array index (owner 9 planets get nothing).",
       "totalDraws": len(log),
       "perPhaseAndFunction": [{"phase": p, "func": f, "draws": n} for (p, f), n in sorted(summ.items())],
       "perTick": {str(t): d for t, d in per_tick.items()},
       "bonusChecks": bonus_checks, "bonusHits": bonus, "randLog": log}
json.dump(out, open(os.path.join(here, "king_months_randlog.json"), "w"))
print(len(log), "draws")
for x in out["perPhaseAndFunction"]: print(x)
print("bonus hits:", bonus)
print("bonus checks:", [(c["tick"], c["n"], c["mod100"]) for c in bonus_checks][:14])
print("per tick 1..11:", {t: dict(per_tick[t]) for t in list(per_tick)[:12]})
