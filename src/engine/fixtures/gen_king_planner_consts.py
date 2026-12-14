#!/usr/bin/env python3
"""Build king_planner_consts.json from tests/e2e/core/test_scenario_planner_consts.py (RT_PLANNER_OUT=<raw.json>; gdb stop at entry of g_0042f1e0 via
planner_pre.gdb, KING.SCN, RT_SEED=1 = the START of the first tick). Usage: gen_king_planner_consts.py <raw.json>"""
import json, os, struct, sys

r = json.load(open(sys.argv[1]))
words = lambda h, fmt: list(struct.unpack("<%d%s" % (len(h) // 8, fmt), bytes.fromhex(h)))
f32 = lambda h: [round(x, 9) for x in struct.unpack("<%df" % (len(h) // 8), bytes.fromhex(h))]
base = 0x50a908
ints = words(r["ints_50a908_50aa70"], "i")
out = {"_produced_by": "tests/e2e/core/test_scenario_planner_consts.py + planner_pre.gdb + gen_king_planner_consts.py; KING.SCN, RT_SEED=1, at entry of g_0042f1e0 (before the first g_00425730)",
       "note": "types[i].hex128 = the first 0x80 bytes at the pointer DAT_00509e1c[i] (the record is malloc(0x70), so bytes 0x70..0x7f are heap padding / the next chunk header, ignore them). "
               "Word 0 is the name pointer (run-specific), see 'name'. Floats are also given raw (hex, little endian) because the game rewrites them.",
       "typeCount": r["typeCount"], "typeTableBase": r["typeTableBase"],
       "types": [{"type": t["type"], "name": t["name"].encode("cp1251", "replace").decode("cp866", "replace").strip(), "ptr": t["ptr"], "hex128": t["hex128"], "words": words(t["hex128"][:0x70 * 2], "i"), "floats": f32(t["hex128"][:0x70 * 2])} for t in r["types"]],
       "floats_4e1bd4_x5": {"hex": r["floats_4e1bd4_x5"], "values": f32(r["floats_4e1bd4_x5"])},
       "DAT_004dd17f_difficulty": r["DAT_004dd17f"] and int(r["DAT_004dd17f"], 16),
       "DAT_005097d0_9i": words(r["DAT_005097d0_9i"], "i"),
       "DAT_00608c80_empire_x14i": [words(r["DAT_00608c80_9x14i"], "i")[e * 14:(e + 1) * 14] for e in range(9)],
       "ints_50a908_50aa70": {"base": base, "hex": r["ints_50a908_50aa70"], "int": ints, "float": f32(r["ints_50a908_50aa70"]),
                              "addressOfIndex": "base + 4*i; the need rows are DAT_0050a908 + empire*9 + k (9 per empire)"},
       "DAT_00509770_flags_hex": r["DAT_00509770_flags"], "DAT_00509d9c_hex": r["DAT_00509d9c"]}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "king_planner_consts.json"), "w"), indent=0)
print(out["typeCount"], [(t["type"], t["name"].encode("cp1251","replace").decode("cp866","replace")) for t in out["types"]], out["floats_4e1bd4_x5"]["values"], out["DAT_004dd17f_difficulty"], out["DAT_005097d0_9i"])
print(out["DAT_00608c80_empire_x14i"][0], ints[:20], len(ints))
