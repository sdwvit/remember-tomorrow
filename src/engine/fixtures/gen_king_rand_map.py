#!/usr/bin/env python3
"""Build king_rand_map.json: the rand draw -> planet field table of the planet constructor g_00424250 (modules/c03_shipclass/fn_00424250.c) on KING.SCN,
RT_SEED=1, replayed from king_pretick.json (constructor words and constants) and king_queues.json (rand log with callers), and verified against the
native records (multipliers and +0x7c..0xa8 words of all 50 planets). Usage: gen_king_rand_map.py (needs king_pretick.json and king_queues.json beside it)."""
import json, os, struct, sys

here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, "king_pretick.json")))
pre, cc = d["pre"]["planets"], d["pre"]["ctorConsts"]
c1c80 = struct.unpack("<24I", bytes.fromhex(cc["DAT_004e1c80_2x12w"]))
c1ce0 = struct.unpack("<12I", bytes.fromhex(cc["DAT_004e1ce0_12w"]))
log = json.load(open(os.path.join(here, "king_queues.json")))["randLog"]
st, n = [1], [0]

def rnd():
    st[0] = (st[0] * 214013 + 2531011) & 0xffffffff
    n[0] += 1
    return (st[0] >> 16) & 0x7fff

for _ in range(57):      # 9 draws g_004a92c0 + 48 draws g_0048b310, before any planet
    rnd()
F = lambda x: struct.unpack("<f", struct.pack("<I", x))[0]
BONUS = {0: (0x3fa66666, 0x3f99999a, 0x3f99999a), 1: (0x3f333333, 0x3f4ccccd, 0x3f4ccccd)}   # 1.3/1.2/1.2 and 0.7/0.8/0.8
rows, ok = [], True
for p in pre:
    t, f, draws = p["type"], [0] * 12, []

    def R(field, formula):
        i = n[0]
        v = rnd()
        draws.append({"draw": i, "caller": log[i]["caller"], "field": field, "value": v, "mod100": v % 100, "formula": formula})
        return v
    if t < 2:
        f = list(c1c80[t * 12:t * 12 + 12])
    else:
        for i in range(12):
            if i < 5:
                v = R("w%x" % (0x7c + 4 * i), "stock gate %d: r%%100<30 -> DAT_004e1ce0[%d] else 0" % (i, i))
                if v % 100 < 30:
                    if i != 4 or f[0] == 0:
                        f[i] = c1ce0[i]
                    else:
                        f[4] = 0
                else:
                    f[i] = 0
            else:
                f[i] = c1ce0[i]
    mult = [1.0, 1.0, 1.0]
    if t < 2:
        for k, nm in enumerate(("fac", "fb0", "fb4")):
            if R(nm, "r%100<50 -> bonus") % 100 < 50:
                mult[k] = F(BONUS[t][k])
    else:
        for k, nm in enumerate(("fac", "fb0", "fb4")):
            if R(nm, "r%100<30 -> 1.05") % 100 < 30:
                mult[k] = F(0x3f866666)
            elif R(nm + "2", "(first draw >=30) r%100<50 -> 0.95 else 1.0") % 100 < 50:
                mult[k] = F(0x3f733333)
    good = all(abs(a - b) < 1e-6 for a, b in zip(mult, (p["fac"], p["fb0"], p["fb4"]))) and [round(F(x), 6) for x in f] == [round(x, 6) for x in p["w7c_88"]]
    ok &= good
    rows.append({"planet": p["index"], "name": p["name"], "type": t, "draws": draws, "fac": mult[0], "fb0": mult[1], "fb4": mult[2], "w7c": [F(x) for x in f], "match": good})
assert ok and n[0] == len(log), (ok, n[0], len(log))
json.dump({"_note": "rand draw -> planet field table for the planet constructor g_00424250 on KING.SCN, RT_SEED=1. Draws 0..56 are g_004a92c0 (9) and g_0048b310 (48), not planets; "
           "'draw' indexes king_queues.json randLog. Types 0/1 copy 12 words from DAT_004e1c80+type*0x30 into +0x7c..0xa8 and draw fac/fb0/fb4 (r%100<50 -> 1.3/1.2/1.2 for type 0, "
           "0.7/0.8/0.8 for type 1, else 1.0). Type>=2: 5 stock gates (word i<5: r%100<30 -> DAT_004e1ce0[i] else 0; i==4 with word0 != 0 clears +0x8c instead), words 5..11 = DAT_004e1ce0, "
           "then per multiplier r%100<30 -> 1.05, else a second draw r%100<50 -> 0.95 else 1.0. The economy tick draws no rand.",
           "verified": ok, "planets": rows}, open(os.path.join(here, "king_rand_map.json"), "w"), indent=0, ensure_ascii=False)
print("ok", n[0])
