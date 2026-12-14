#!/usr/bin/env python3
"""Build king_fleets.json from tests/e2e/core/test_scenario_fleets.py (RT_FLEETS_EXTRA_S=45 RT_FLEETS_OUT=<raw.json>, native build, KING.SCN): New game creates
NO fleets (the scenario has no fleet lines); the first one appears when a planet finishes a ship. This keeps the state after New game, at the first fleet and at the end
of the run (Test API fleets part + raw records). Layout comes from src/runtime/testapi.c (fleets part). Usage: gen_king_fleets.py <raw.json>"""
import json, os, struct, sys

raw = json.load(open(sys.argv[1]))
here = os.path.dirname(os.path.abspath(__file__))
names = {s["id"]: s["name"] for s in json.load(open(os.path.join(here, "king_init.json")))["parsed"]["stars"]}

def fleet(api, r):
    b = bytes.fromhex(r["rawHex"])
    return {"name": api["name"], "owner": api["owner"], "star": api["star"], "moving": api["moving"], "listedAtStar": api["listed"],
            "pos": [struct.unpack_from("<i", b, 4)[0], struct.unpack_from("<i", b, 8)[0]], "screen": [api.get("sx"), api.get("sy")],
            "ships": [{"design": s["design"], "designName": s["dname"], "type": s["type"], "state": s["state"], "fuel": s["fuel"], "carried": s["carried"], "hangar": s["hangar"]} for s in api["ships"]],
            "rawHex": r["rawHex"], "shipRawHex": [x["rawHex"] for x in r["ships"]]}

snaps = []
for sn in raw["snaps"]:
    st = sn["state"]
    t = dict(st["time"]); k = t["tick"]   # the tick (DAT_005a7288) is authoritative: 1 step = 3 days, day = (tick % 10) * 3 + 1, month = (tick / 10) % 12, year = 2030 + tick / 120
    t["dateFromTick"] = "%04d-%02d-%02d" % (2030 + k // 120, (k // 10) % 12 + 1, (k % 10) * 3 + 1)
    t["apiDateNote"] = "date/day come from the clock object (DAT_00522ff2/3, DAT_005a7280) read at a different instant than the tick; use dateFromTick"
    snaps.append({"when": sn["when"], "time": t, "fleets": [fleet(a, r) for a, r in zip(st["fleets"], sn["raw"])]})
out = {
    "_produced_by": "tests/e2e/core/test_scenario_fleets.py + gen_king_fleets.py; native build, KING.SCN, game run at speed 7 until the first fleet appears (+45 s more)",
    "afterNewGame": {"fleets": len(snaps[0]["fleets"]), "note": "no fleets and no ships exist after New game; the star map starts without any fleet markers"},
    "firstFleetAt": snaps[1]["time"], "snapshots": snaps,
    "layout": {
        "fleetList": "DAT_005b4694, next +0x30", "fleet": {"+0x10": "name char[] ('N12'...)", "+0x04/+0x08": "interpolated map position while moving (0,0 = not computed: use the star)",
            "+0x30": "next fleet", "+0x34": "first ship", "+0x38": "star record pointer (0 = in transit)", "+0x3c": "destination link (non-zero = moving)", "+0x40": "next fleet in the star's own list (star +0x88)", "+0x4c": "owner empire byte (native empire ids, see king_planets.json rule.empireIdByFileOwner)"},
        "ship": {"+0x00": "type byte", "+0x02": "state byte", "+0x0c": "carried-ship list head (next +0x10)", "+0x10": "next ship", "+0x14": "design record pointer (design +4 name ptr, +0x40 design id, +0x60 hangar cap)",
                 "+0x18": "fuel int", "+0x20": "owner byte", "+0x2c": "hangar free"},
        "creator": "ships are created by the planet build queue finishing an item (fleet created on the planet's star); see src/runtime/testapi.c spawn_ship / queue_ship for the test hooks and modules/economy/fleet_list.c for the list code"},
    "starNames": names,
}
json.dump(out, open(os.path.join(here, "king_fleets.json"), "w"), indent=0, ensure_ascii=False)
print(out["firstFleetAt"], [(s["when"], len(s["fleets"])) for s in snaps])
