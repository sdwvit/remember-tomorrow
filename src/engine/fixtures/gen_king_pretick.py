#!/usr/bin/env python3
"""Build king_pretick.json from tests/e2e/core/test_scenario_pretick.py (RT_PRETICK_OUT=<raw.json>): KING.SCN, RT_SEED=1, the 50 planet records with queue
chains right BEFORE the first economy tick of New game (entry of g_0042f1e0: constructors done, g_00425730 not run yet) and right AFTER it (entry of g_00425000).
The run is `RT_STOP_DIR=<dir> RT_SEED=1 RT_GAME_CMD=<wrapper: gdb -q -batch -x pretick.gdb --args build/out/remember "$@"> pytest tests/e2e/core/test_scenario_pretick.py`
(pretick.gdb touches <dir>/stop_pre / stop_post and waits for go_pre / go_post; edit the dir in it). Usage: gen_king_pretick.py <raw.json>"""
import json, os, struct, sys

raw = json.load(open(sys.argv[1]))
seed = 1

def steps(target):
    st, n = seed, 0
    while st != target and n < 5_000_000:
        st = (st * 214013 + 2531011) & 0xffffffff; n += 1
    return n if st == target else None

def dec(p):
    b = bytes.fromhex(p["rawHex"])
    i = lambda o: struct.unpack_from("<i", b, o)[0]
    f = lambda o: round(struct.unpack_from("<f", b, o)[0], 9)
    return {"index": p["index"], "name": p["name"], "type": i(8), "empire": b[0xc],
            "stock": [f(0x34 + 4 * k) for k in range(5)], "food": f(0x48), "f4c": f(0x4c), "f50": f(0x50), "f54": f(0x54), "f5c": f(0x5c), "f60": f(0x60),
            "deficit": i(0x64), "i98": i(0x98), "fac": f(0xac), "fb0": f(0xb0), "fb4": f(0xb4), "w7c_88": [f(0x7c + 4 * k) for k in range(12)],
            "queueTypes": [q["type"] for q in p["queue"]], "rawHex": p["rawHex"], "queue": p["queue"]}

out = {"_produced_by": "tests/e2e/core/test_scenario_pretick.py + pretick.gdb + gen_king_pretick.py; KING.SCN, RT_SEED=1",
       "randDrawsSinceSrand": {"pre": steps(raw["pre"]["randState"]), "post": steps(raw["post"]["randState"])},
       "note": "pre = entry of g_0042f1e0 (after g_004bdd10 created the planets, before g_00425730 = the full economy tick); post = entry of g_00425000 (right after the tick). "
               "The pre planet record is the constructor g_00424250 alone. Planet names are '<star name before the rename>-<n>'."}
for tag in ("pre", "post"):
    out[tag] = {"planets": [dec(p) for p in raw[tag]["planets"]], "tableBase": raw[tag]["tableBase"], "tableHex": raw[tag]["tableHex"], "ctorConsts": raw[tag]["ctorConsts"]}
pre, post = out["pre"]["planets"], out["post"]["planets"]
out["changedByTheTick"] = {"fields": sorted({k for a, b in zip(pre, post) for k in a if k not in ("rawHex", "queue") and a[k] != b[k]}),
                           "planetsChanged": sum(1 for a, b in zip(pre, post) if a["rawHex"] != b["rawHex"])}
here = os.path.dirname(os.path.abspath(__file__))
out["postEqualsKingPlanetsAfterNewGame"] = "compare with a RT_SEED=1 New-game dump, not with king_planets.json (default seed)"
json.dump(out, open(os.path.join(here, "king_pretick.json"), "w"), indent=0, ensure_ascii=False)
print(out["randDrawsSinceSrand"], out["changedByTheTick"], out["postEqualsKingPlanetsAfterNewGame"])
print({k: pre[0][k] for k in ("name", "type", "empire", "stock", "food", "f50", "f54", "f5c", "fac", "w7c_88")})
print({k: pre[1][k] for k in ("name", "type", "empire", "stock", "food", "f50", "f54", "f5c", "fac", "queueTypes")})
