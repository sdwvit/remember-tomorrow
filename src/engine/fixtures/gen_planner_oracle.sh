#!/bin/sh
# Regenerate planner_oracle.json: the REAL native g_00423800 called from gdb Python (planner_oracle.py) on hand-built planets inside the live game
# (KING.SCN New game, RT_SEED=1, stopped at the entry of g_0042f1e0). Native build only, ~12 s. The wrapper script gets the planner_oracle.gdb path baked in.
set -e
D=$(cd "$(dirname "$0")" && pwd); R=$(cd "$D/../../../.." && pwd)
mkdir -p /tmp/rtw2/g; ln -sfn "$R" /tmp/rtlink
cat > /tmp/rtw2/g/rungdb_or.sh <<EOS
#!/bin/sh
exec gdb -q -batch -x "$D/planner_oracle.gdb" --args /tmp/rtlink/build/out/remember "\$@" > /tmp/rtw2/g/gdb_or.log 2>&1
EOS
chmod +x /tmp/rtw2/g/rungdb_or.sh
cd "$R"
RT_ORACLE_OUT=/tmp/rtw2/oracle_raw.json RT_SEED=1 RT_GAME_CMD=/tmp/rtw2/g/rungdb_or.sh RT_GAME_TITLE=remember .venv/bin/pytest tests/e2e/core/test_planner_oracle.py --basetemp=/tmp/rtw2/bt -q
python3 - "$D" <<'EOP'
import json, sys
d = json.load(open("/tmp/rtw2/oracle_raw.json"))
d["note"] = ("Each case: planetBefore{rec = 0xb8 record hex with the pointer words +0,+4,+0x58,+0x78 zeroed, items[] head first: type, w8 (+8), w18 (+0x18), subs [kind, float, floatHex] head first, rawHex 0x30 with +0x10/+0x14/+0x20/+0x24 zeroed}, "
             "need{flags 90 bytes (DAT_00509770), valid 10 bytes (DAT_00509d9c), rows 90 floats hex (DAT_0050a908)}, env{local empire DAT_005a9bec, difficulty DAT_004dd17f, dv DAT_005097d0[9], mask608 = DAT_00608c80[owner*14], selSelf, recompute, ownerCounts}, "
             "needKindBefore = g_004231f0(owner) probed before the call (null for recompute / owner 9), planetAfter, flagsAfter, needAfter, ret (u32) / retSigned, stub4230e0Calls, calls = order of g_004231f0 / g_00422ef0 / g_00422ec0 / g_00422e80 / g_00424db0 / g_00422a10 / g_004234c0 reached. "
             "g_004230e0 is stubbed to return 0. The 'selected planet' DAT_0050aba8[DAT_005b43c8] read by g_00422ef0 is the case planet (put in slot 0, DAT_005b43c8 = 0) unless selSelf is false. "
             "All other tables are the real pre-tick state (king_pretick.json pre.tableHex). recompute cases have DAT_00509d9c cleared and use the real 50-planet array. The planet base record is real planet 1 (star pointer kept).")
for c in d["cases"]:
    rc = c["env"]["recompute"]
    if not rc: c["need"].pop("rows"); 
    c["needAfter"] = c["needAfter"] if rc else {"valid": c["needAfter"]["valid"]}
d["note"] += " rows are kept only in recompute cases (the other cases leave DAT_0050a908 at its pre-tick state, all zero but one word)."
json.dump(d, open(sys.argv[1] + "/planner_oracle.json", "w"), indent=0)
print(len(d["cases"]), "cases")
EOP
ls -la "$D/planner_oracle.json"
