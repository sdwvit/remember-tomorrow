#!/bin/sh
# Regenerate king_tech.json (native build, ~5 s): the research state of KING.SCN right after New game.
set -e
D=$(cd "$(dirname "$0")" && pwd); R=$(cd "$D/../../../.." && pwd)
mkdir -p /tmp/rtw2/g; ln -sfn "$R" /tmp/rtlink
cat > /tmp/rtw2/g/rungdb_pre.sh <<EOS
#!/bin/sh
exec gdb -q -batch -x "$D/planner_pre.gdb" --args /tmp/rtlink/build/out/remember "\$@" > /tmp/rtw2/g/gdb_pre.log 2>&1
EOS
chmod +x /tmp/rtw2/g/rungdb_pre.sh
cd "$R"
RT_STOP_DIR=/tmp/rtw2/g RT_TECH_OUT=/tmp/rtw2/tech_raw.json RT_SEED=1 RT_GAME_CMD=/tmp/rtw2/g/rungdb_pre.sh RT_GAME_TITLE=remember .venv/bin/pytest tests/e2e/core/test_scenario_tech.py --basetemp=/tmp/rtw2/bt -q
python3 "$D/gen_king_tech.py" /tmp/rtw2/tech_raw.json
