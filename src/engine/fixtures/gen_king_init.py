#!/usr/bin/env python3
"""Build king_init.json: KING.SCN parsed by an independent reference parser (the expected scenario reader output) plus the native build's
state right after New game (tests/e2e/core/test_scenario_reference.py with RT_CAPTURE_OUT=<raw.json>).
Usage: gen_king_init.py <raw.json from the native capture>   (RT_GAME_CMD must have no spaces: see the test)"""
import hashlib, json, re, sys, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
SCN = os.path.join(ROOT, "game/SCENARIO/KING.SCN")
raw = open(SCN, "rb").read()
text = raw.decode("cp1251")
lines = text.splitlines()

hdr = {}
m = re.match(r'Description\s+"([^"]*)"\s+"([^"]*)"', lines[1]); hdr["description"] = {"ru": m[1], "en": m[2]}
hdr["time"] = [int(x) for x in re.match(r"Time\s+(.*)", lines[2])[1].split()]
hdr["allow"] = re.findall(r"^allow\s+(\S+)", text, re.M)
stars, cur = [], None
for l in lines:
    s = l.strip()
    if s.startswith("star "):
        cur = {"name": re.match(r'star\s+"([^"]*)"', s)[1], "planets": []}; stars.append(cur); continue
    if cur is None: continue
    for key, pat in (("type", r'type\s+"([^"]*)"'), ("visited", r'visited\s+"([^"]*)"')):
        mm = re.match(pat, s)
        if mm: cur[key] = mm[1]
    mm = re.match(r"coord\s+(\S+),\s*(\S+),\s*(\S+)", s)
    if mm: cur["coord"] = [float(x) for x in mm.groups()]
    mm = re.match(r'planet\s+"([^"]*)",\s*(\d+),\s*"([^"]*)"', s)
    if mm: cur["planets"].append({"type": mm[1], "size": int(mm[2]), "owner": mm[3]})
tunnels = [[a, b, int(n)] for a, b, n in re.findall(r'^connect\s+"([^"]*)",\s*"([^"]*)",\s*(\d+)', text, re.M)]
sections = [l for l in lines if l.startswith("[")]
file_planets = [dict(p, starId=i, planetId=0) for i, s in enumerate(stars) for p in s["planets"]]
for i, p in enumerate(file_planets): p["planetId"] = i
player = re.search(r'^PlayerRace\s+"([^"]*)"', text, re.M)[1]

nat = json.load(open(sys.argv[1]))
out = {
    "_produced_by": "web/src/engine/fixtures/gen_king_init.py (reference parse of the file) + tests/e2e/core/test_scenario_reference.py (native build, Test API state after New game)",
    "source": {"file": "game/SCENARIO/KING.SCN", "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "encoding": "cp1251", "lineEndings": "LF", "sections": sections},
    "seed": {"note": "none needed: the native initial placement is identical for RT_SEED unset, 1 and 12345; KING.SCN has no Luck and the stars/planets are fixed by the file. The native new game calls srand(DAT_005a9f28) (start_new_game.c); RT_SEED overrides it (shim.c)."},
    "parsed": {
        "header": hdr,
        "playerRace": player,
        "counts": {"stars": len(stars), "planets": len(file_planets), "tunnels": len(tunnels),
                   "planetTypes": {t: sum(1 for p in file_planets if p["type"] == t) for t in sorted({p["type"] for p in file_planets})},
                   "ownedPlanets": sum(1 for p in file_planets if p["owner"] != "Ничья"), "starsVisitedByRace": sum(1 for s in stars if s["visited"] != "Ничья")},
        "stars": [{"id": i, "name": s["name"], "type": s["type"], "coord": s["coord"], "visited": s["visited"], "planetIds": [p["planetId"] for p in file_planets if p["starId"] == i]} for i, s in enumerate(stars)],
        "planets": file_planets,
        "tunnels": tunnels,
    },
    "native": {
        "note": "state after New game on KING.SCN, game paused (Test API state: time map fleets planets queue)",
        "time": nat["time"], "fleets": len(nat["fleets"]), "queue": len(nat["queue"]), "screen": nat["screen"]["id"],
        "counts": {"stars": len(nat["map"]), "planets": len(nat["planets"]), "ownedPlanets": sum(1 for p in nat["planets"] if p["owner"] != 9),
                   "neutralOwnerValue": 9, "planetTypeValues": {str(t): sum(1 for p in nat["planets"] if p["type"] == t) for t in sorted({p["type"] for p in nat["planets"]})}},
        "starCoords": [[s["x"], s["y"], s["z"]] for s in nat["map"]],
        "starNames": [s["name"] for s in nat["map"]],
        "planets": [{"index": p["index"], "type": p["type"], "owner": p["owner"], "f54": p["f54"], "f5c": p["f5c"], "f60": p["f60"]} for p in nat["planets"]],
    },
}
# native planet array order = stars in REVERSE file order, planets in file order within a star (see king_planets.json, gen_king_planets.py)
nat_order = [p for sid in range(len(stars) - 1, -1, -1) for p in file_planets if p["starId"] == sid]
out["nativeOrder"] = {"rule": "native planet index n = file planets taken star by star from the last star to the first, file order within a star",
                      "fileIdOfNativeIndex": [p["planetId"] for p in nat_order]}
home = {p["starId"]: n["owner"] for p, n in zip(nat_order, nat["planets"]) if p["owner"] != "Ничья"}
out["native"]["empireIdByFileOwner"] = {p["owner"]: n["owner"] for p, n in zip(nat_order, nat["planets"]) if p["owner"] != "Ничья"}
out["checks"] = {
    "starCoordsMatchNativeOrder": all(abs(a - b) < 0.01 for s, n in zip(stars, nat["map"]) for a, b in zip(s["coord"], (n["x"], n["y"], n["z"]))),
    "planetOrderMatchesNative": [(p["type"] == "Богатая") for p in nat_order] == [(p["type"] == 0) for p in nat["planets"]],
    "ownedPlanetsMatchNative": all((p["owner"] != "Ничья") == (n["owner"] != 9) for p, n in zip(nat_order, nat["planets"])),
}
assert all(out["checks"].values()), out["checks"]
json.dump(out, open(os.path.join(os.path.dirname(__file__), "king_init.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps(out["checks"]), out["parsed"]["counts"])
