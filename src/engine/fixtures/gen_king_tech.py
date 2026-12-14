#!/usr/bin/env python3
"""Build king_tech.json from tests/e2e/core/test_scenario_tech.py (RT_TECH_OUT=<raw.json>; KING.SCN New game, RT_SEED=1, at entry of g_0042f1e0 via planner_pre.gdb).
Usage: gen_king_tech.py <raw.json>   (regenerate: see gen_king_tech.sh)"""
import json, os, sys

r = json.load(open(sys.argv[1]))
slot = r["slot"]
byptr = {t["entry"]: t for t in r["techs"]}
core = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"]
w = r["window"]
weights = {byptr[e]["id"]: f for e, f in zip(w.get("entries", []), w.get("flags", []))}
techs = {t["id"]: {"open": t["flagD8"][slot], "scientists": t["scientists"][slot], "points": t["points"][slot], "weight": weights.get(t["id"], 0)} for t in r["techs"]}
disc = {d: {"points": techs[d]["points"], "scientists": techs[d]["scientists"]} for d in core}
applied = sum(v["scientists"] for k, v in techs.items() if k not in core)
out = {
    "_produced_by": "tests/e2e/core/test_scenario_tech.py + planner_pre.gdb + gen_king_tech.py; KING.SCN, RT_SEED=1, at entry of g_0042f1e0 (first tick start)",
    "note": "Native tech state of the local race slot. techs[id] = {open: byte +0xd8[slot] (1 = the tech is open for research), scientists: +0x90[slot], points: +0xb4[slot], weight: the AppTechWindow row flag +0x868+i (0 off, 1..20 research weight; only rows that exist, i.e. windowRows)}. "
            "disciplines = the four root sciences' scientists/points. appliedPool = AppTechWindow +0xa6c (scientists for the funded applied rows). share = core scientists / (core + appliedPool); the native SABar value is share*10000, New-game default 5000 (g_0048c040).",
    "slot": slot, "techOrder": [t["id"] for t in r["techs"]], "techs": techs, "disciplines": disc,
    "windowRows": [byptr[e]["id"] for e in w.get("entries", [])], "appliedPool": w.get("pool"),
    "share": sum(d["scientists"] for d in disc.values()) / (sum(d["scientists"] for d in disc.values()) + w.get("pool", 0)),
    "openIds": [k for k, v in techs.items() if v["open"]],
}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "king_tech.json"), "w"), indent=1)
print(slot, len(techs), out["windowRows"], out["appliedPool"], out["share"], disc, len(out["openIds"]), "applied scientists on techs:", applied)
