#!/usr/bin/env python3
"""Build king_planets.json from the raw memory dump of tests/e2e/core/test_scenario_dump.py (RT_DUMP_OUT=<raw.json>): all 50 native planet records
after New game on KING.SCN (paused, tick 0) and after the first game tick, the planet->star link (+0x78 = star record pointer, star index = position in the
star list from DAT_005b456c) and the economy tables. Usage: gen_king_planets.py <raw.json>"""
import json, os, struct, sys

raw = json.load(open(sys.argv[1]))
stars = {p: i for i, p in enumerate(raw["starPtrs"])}
here = os.path.dirname(os.path.abspath(__file__))
king = json.load(open(os.path.join(here, "king_init.json")))

def dec(h):
    b = bytes.fromhex(h)
    u = lambda o: struct.unpack_from("<I", b, o)[0]
    i = lambda o: struct.unpack_from("<i", b, o)[0]
    f = lambda o: round(struct.unpack_from("<f", b, o)[0], 9)
    return {
        "type": i(8), "empire": b[0xc], "star": stars.get(u(0x78), -1),
        "stock": [f(0x34 + 4 * k) for k in range(9)],           # stock[kind]: kinds 5.. alias the fields below
        "food": f(0x48), "f4c": f(0x4c), "f50": f(0x50), "f54": f(0x54), "f5c": f(0x5c), "f60": f(0x60),
        "deficit": i(0x64), "i98": i(0x98), "fac": f(0xac), "fb0": f(0xb0) if False else f(0xb0), "fb4": f(0xb4),
        "stock13": f(0x68), "queueHead": u(0x58) != 0,
        "rawHex": h,
    }

def planets(key):
    out, slot = [], {}
    for n, h in enumerate(raw[key]):
        d = dec(h)
        s = d["star"]
        d["slot"] = slot.get(s, 0); slot[s] = d["slot"] + 1
        d["index"] = n
        out.append(d)
    return out

before, after = planets("planetsBefore"), planets("planetsAfter")
# the file's planets per star, in file order
fp = king["parsed"]["planets"]
file_by_star = {}
for p in fp:
    file_by_star.setdefault(p["starId"], []).append(p)
rule = {"starsOfNativeIndex": [p["star"] for p in before]}
nat_by_star = {}
for p in before:
    nat_by_star.setdefault(p["star"], []).append(p)
rule["countsPerStarMatch"] = all(len(nat_by_star.get(s, [])) == len(v) for s, v in file_by_star.items())
rule["nativeStarSequenceNonincreasing"] = all(a >= b for a, b in zip(rule["starsOfNativeIndex"], rule["starsOfNativeIndex"][1:]))
rule["text"] = ("native planet index order = stars in REVERSE file order (star 40 first .. star 0 last); within a star the planets keep the file order as far as the data can tell "
                "(types agree; multi-planet stars are symmetric, so a reversed in-star order is not excluded). So nativeIndex = (sum of planet counts of stars above s) + slot. "
                "The earlier 'planet order differs after planet 12' came from comparing the two orders by type string; they are different orders, not an insertion.")
home = {p["star"]: p["empire"] for p in before if p["empire"] != 9}
rule["empireIdByFileOwner"] = {p["owner"]: home.get(p["starId"]) for p in fp if p["owner"] != "Ничья"}
t = bytes.fromhex(raw["tables"]["lo_idx_hi_idx_rows_etc_0x5099d4"]["hex"])
base = raw["tables"]["lo_idx_hi_idx_rows_etc_0x5099d4"]["base"]
def ints(addr, n): return list(struct.unpack_from("<%di" % n, t, addr - base))
def floats(addr, n): return [round(x, 9) for x in struct.unpack_from("<%df" % n, t, addr - base)]
out = {
    "_produced_by": "tests/e2e/core/test_scenario_dump.py (native /proc/<pid>/mem read through the Test API session) + gen_king_planets.py; scenario KING.SCN, see king_init.json for the sha256",
    "time": {"before": raw["timeBefore"], "after": raw["timeAfter"]},
    "planetArray": {"addr": "DAT_0050aba8", "count": raw["count"], "record": "0xb8 bytes; +0x78 star record pointer; star index = position in the star list DAT_005b456c (+0x78 next)"},
    "rule": rule,
    "planetsAfterNewGame": before,
    "planetsAfterFirstTick": after,
    "tables": {
        "note": "addresses are Remember.exe virtual addresses; lo_idx index = type + empire*12 (see modules/economy/tick_output.h); regions overlap in the original, so raw ints/floats are given per base",
        "rawBase": base, "rawHex": raw["tables"]["lo_idx_hi_idx_rows_etc_0x5099d4"]["hex"],
        "DAT_005099d4_hi_idx_int32": ints(0x5099d4, 19),
        "DAT_00509a20_rows_float32_9x9": floats(0x509a20, 81),
        "DAT_00509b90_lo_idx_int32_120": ints(0x509b90, 120),
        "DAT_00509de4_hi_val_float32_" + "n": floats(0x509de4, 216),
        "DAT_00509fa0_lo_val_float32_" + "n": floats(0x509fa0, 432),
        "DAT_0050abd0_prod_b_float32_9x9": floats(0x50abd0, 81),
    },
}
json.dump(out, open(os.path.join(here, "king_planets.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps(rule)[:600]); print(out["time"])
