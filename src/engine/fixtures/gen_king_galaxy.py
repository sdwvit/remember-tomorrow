#!/usr/bin/env python3
"""Build king_galaxy.json from tests/e2e/core/test_scenario_months.py run under galaxy.gdb + galaxy_dump.py (KING.SCN, RT_SEED=1, native build):
RT_GALAXY_OUT=<raw.json> RT_MONTHS_OUT=<raw.json> RT_GALAXY_TICKS=0,1,10 RT_GAME_CMD=<wrapper: gdb -q -batch -x galaxy.gdb --args build/out/remember "$@"> PYTHONPATH=tests/e2e/lib
pytest tests/e2e/core/test_scenario_months.py. Each snapshot is taken at the ENTRY of g_004a0e50 when DAT_005a7288 == that tick: the star list in native order
(DAT_005b456c, next +0x78) with the raw 200-byte record, the +0x80 link list (target = index in that list, dist) and the +0x88 fleet names, plus DAT_005a2cc0/5a2c34/5a2d48,
the race table 0x608c80 (9 rows x 0x38) and the link stats. Usage: gen_king_galaxy.py <raw.json>"""
import json, os, sys
raw = json.load(open(sys.argv[1]))
out = {"_produced_by": "galaxy.gdb + galaxy_dump.py + gen_king_galaxy.py; KING.SCN, RT_SEED=1, native build", "snapshots": raw}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "king_galaxy.json"), "w"), ensure_ascii=False)
