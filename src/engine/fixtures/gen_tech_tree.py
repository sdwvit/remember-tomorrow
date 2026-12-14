#!/usr/bin/env python3
"""Writes engine/data/tech_tree.json from game/TECH.ALL: {"techs": [[id, [[parent, requiredPoints], ...]], ...]} in file order.
A tech is available to an empire when the research value (+0xb4[slot]) of every parent has reached the required points
(native FUN_0048a150 notify_technology_unlocked). Run from the repo root: python3 web/src/engine/fixtures/gen_tech_tree.py"""
import json, re
txt = open('game/TECH.ALL', 'rb').read().decode('cp1251').replace('\r', '')
techs, cur = [], None
for raw in txt.split('\n'):
    line = re.sub(r'//.*$', '', raw).strip()
    if not line:
        continue
    m = re.match(r'\[TECHNOLOGY\]\s+"([^"]+)"', line, re.I)
    if m:
        cur = [m.group(1), []]
        techs.append(cur)
        continue
    m = re.match(r'"([^"]+)"\s+(\d+)', line)
    if cur and m:
        cur[1].append([m.group(1), int(m.group(2))])
json.dump({'techs': techs}, open('web/src/engine/data/tech_tree.json', 'w'), separators=(',', ':'))
print(len(techs), 'techs')
