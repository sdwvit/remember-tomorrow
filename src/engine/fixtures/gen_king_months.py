#!/usr/bin/env python3
"""Build king_months.json from tests/e2e/core/test_scenario_months.py (RT_MONTHS_OUT=<raw.json>): KING.SCN, RT_SEED=1, the game runs at speed 7 under gdb (months.gdb +
months_dump.py), which dumps every planet (record + queue chains) at the ENTRY of g_004a0e50 when the tick counter DAT_005a7288 equals 10, 20, 30, 60, 120 (months 1, 2, 3, 6, 12:
10 steps of 3 days per month, so N complete steps; the economy runs in the step phases of g_0042ccf0(tick % 10)). Usage: gen_king_months.py <raw.json>"""
import json, os, struct, subprocess, sys, tempfile

raw = json.load(open(sys.argv[1]))
states = sorted(int(raw[k]["randState"]) for k in raw)
# rand draws since srand(1): steps of the MSVCR100 LCG s*214013+2531011 from 1 to each state (C, up to 2^32 steps)
src = r'''#include <stdio.h>
#include <stdlib.h>
int main(int c, char **v){ unsigned s = 1, n = 0; int k = c - 1; unsigned t[16]; long long res[16]; int i, left = k;
 for (i = 0; i < k; i++) { t[i] = strtoul(v[i + 1], 0, 10); res[i] = -1; if (t[i] == 1) { res[i] = 0; left--; } }
 while (left > 0 && n < 4000000000u) { s = s * 214013u + 2531011u; n++; for (i = 0; i < k; i++) if (res[i] < 0 && s == t[i]) { res[i] = n; left--; } }
 for (i = 0; i < k; i++) printf("%lld\n", res[i]); return 0; }'''
d = tempfile.mkdtemp()
open(d + "/s.c", "w").write(src)
subprocess.run(["gcc", "-O2", "-o", d + "/s", d + "/s.c"], check=True)
res = subprocess.run([d + "/s"] + [str(s) for s in states], capture_output=True, text=True, check=True).stdout.split()
draws = {s: int(r) for s, r in zip(states, res)}

def dec(p):
    b = bytes.fromhex(p["rawHex"])
    i = lambda o: struct.unpack_from("<i", b, o)[0]
    f = lambda o: round(struct.unpack_from("<f", b, o)[0], 9)
    return {"index": p["index"], "name": p["name"], "type": i(8), "empire": b[0xc],
            "stock": [f(0x34 + 4 * k) for k in range(5)], "food": f(0x48), "f4c": f(0x4c), "f50": f(0x50), "f54": f(0x54), "f5c": f(0x5c), "f60": f(0x60),
            "deficit": i(0x64), "i98": i(0x98), "fac": f(0xac), "fb0": f(0xb0), "fb4": f(0xb4), "w7c_88": [f(0x7c + 4 * k) for k in range(12)],
            "mode68": i(0x68), "w6c": i(0x6c), "mode70": i(0x70), "w74": i(0x74),
            "queueTypes": [q["type"] for q in p["queue"]], "rawHex": p["rawHex"], "queue": p["queue"]}

out = {"_produced_by": "tests/e2e/core/test_scenario_months.py + months.gdb + months_dump.py + gen_king_months.py; KING.SCN, RT_SEED=1, native build",
       "note": "Dumped at the entry of g_004a0e50 when DAT_005a7288 == tick (tick steps done, 10 per month). Same fields as king_pretick.json post, plus the planner words +0x68 / +0x6c / +0x70 / +0x74. "
               "rngDraws (= randDrawsSinceSrand) = LCG steps from srand(1) (the seed set at New game). The planet array order is the native one (reverse star order, see king_init.json).",
       "months": []}
pre = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "king_pretick.json")))
out["months"].append({"month": 0, "tick": 0, "dateFromTick": "2030-01-01", "rngDraws": pre["randDrawsSinceSrand"]["post"], "randDrawsSinceSrand": pre["randDrawsSinceSrand"]["post"], "planets": [{k: p[k] for k in ("index", "name", "rawHex", "queueTypes", "queue")} for p in pre["post"]["planets"]], "source": "king_pretick.json post (right after New game)"})
for k in sorted(raw, key=int):
    t = int(k)
    out["months"].append({"month": t // 10, "tick": t, "dateFromTick": "%04d-%02d-%02d" % (2030 + t // 120, (t // 10) % 12 + 1, (t % 10) * 3 + 1),
                        "rngDraws": draws[int(raw[k]["randState"])], "randDrawsSinceSrand": draws[int(raw[k]["randState"])], "planets": [dec(p) for p in raw[k]["planets"]]})
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, "king_months.json"), "w"), indent=0, ensure_ascii=False)
for m in out["months"]:
    k = m["tick"]
    pl = m["planets"]
    print(k, m["dateFromTick"], "draws", m["randDrawsSinceSrand"], "queue items", sum(len(p["queueTypes"]) for p in pl), "owned", sum(1 for p in pl if bytes.fromhex(p["rawHex"])[0xc] != 9))
