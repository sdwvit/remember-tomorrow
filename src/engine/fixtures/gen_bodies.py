# Generator: ship body table DAT_005094c8 (built by 004119d0 via 00409e40) -> web/src/engine/data/bodies.json.
# Constants come from module C modules/c02_specials/fn_004119d0.c (one g_00409e40 call per body), CLI tallies/turret slots from game/CELLINFO.
# Index = raceIndex(+0x154) * 11 + typeNo (Ship_Type +0x24); class = Ship_Type +0x20. Run: .venv/bin/python -I web/src/engine/fixtures/gen_bodies.py
import json, os, re, struct
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
src = open(os.path.join(ROOT, 'modules/c02_specials/fn_004119d0.c')).read().split('\n')
starts = [i for i, l in enumerate(src) if 'g_00409e40(' in l]
typ = {}  # line -> (class, typeNo) assignments of Ship_Type +0x20 / +0x24
cur = None
pend = {}
for i, l in enumerate(src):
    m = re.search(r'puVar3\[(8|9)\] = (\w+);', l) or re.search(r'local_14 \+ 0x(20|24)\) = (\w+);', l)
    if not m:  # Ghidra struct form: local_14->field_20 = class; local_14[1].vftable = typeNo
        m = re.search(r'local_14->field_(20) = (\w+);', l) or re.search(r'local_14\[1\]\.vftable = \(void \*\)(\w+);', l)
        if m and len(m.groups()) == 1: m = type('M', (), {'group': lambda self, k, _v=m.group(1): '24' if k == 1 else _v})()
    if m:
        k = 8 if m.group(1) in ('8', '20') else 9
        pend[k] = int(m.group(2), 0)
        if k == 9 and pend.get(8, 0) >= 1: typ[i] = (pend[8], pend[9])
        if k == 9 and pend.get(8, 0) == 0: pass
        if k == 9: pend = {}
types = sorted(typ.items())
def cli(name):
    b = open(os.path.join(ROOT, 'game/CELLINFO', name.upper() if not os.path.exists(os.path.join(ROOT, 'game/CELLINFO', name)) else name), 'rb').read()
    w, h, layers = struct.unpack_from('<3I', b, 0); o = 12 + layers * ((w * h >> 2) + 1)
    tal = list(struct.unpack_from('<7I', b, o)); o += 28
    nt, = struct.unpack_from('<I', b, o); o += 4
    slots = []
    for _ in range(nt):
        x, y = struct.unpack_from('<hh', b, o); slots.append({'x': x, 'y': y, 'a': b[o + 4], 'b': b[o + 5]}); o += 262
    assert o == len(b)
    # cell values as the native code reads them (421340 / 421de0): 2 bits per cell, the FIRST cell in the HIGH bits of each byte, shift (3 - (i & 3)) * 2
    per = (w * h >> 2) + 1
    cells = [''.join(str((b[12 + l * per + (i >> 2)] >> ((3 - (i & 3)) * 2)) & 3) for i in range(w * h)) for l in range(layers)]
    return w, h, layers, tal, slots, cells
def dbl(t):
    t = t.strip()
    return 0.0 if t == '0' else struct.unpack('<d', struct.pack('<Q', int(t, 0)))[0]  # +0xc0 / +0xc8 / +0x148 doubles of the body (read as owner->_unk_0x1c+0xa4 / +0xac and owner->_unk_0xe4+100 by 00406240)
out = {}
for n, s in enumerate(starts):
    e = starts[n + 1] if n + 1 < len(starts) else len(src)
    pre = '\n'.join(src[s - 4:s])
    gw = int(re.search(r'local_20 = (\w+);', pre).group(1), 0); gh = int(re.search(r'local_1c = (\w+);', pre).group(1), 0)
    f = {}
    for l in src[s:e]:
        m = re.match(r'\s*\*\(\w+(?: \*)?\s*\*?\)\(iVar8 \+ (\w+)\) = (.+);', l)
        if m: f[int(m.group(1), 0)] = m.group(2)
    # nearest class/typeNo assignment before this body (the Ship_Type object is created just before its bodies)
    kl, (klass, tno) = [t for t in types if t[0] < s][-1]
    name = f[8].strip('"'); race = int(f[0x154], 0)
    w, h, layers, tal, slots, cells = cli(name)
    assert (w, h) != (0, 0) and layers == int(f[0x18], 0)
    idx = race * 11 + tno
    assert idx not in out, idx
    out[idx] = {'index': idx, 'id': int(f[0x158], 0), 'race': race, 'typeNo': tno, 'class': klass, 'cli': name, 'gridW': gw, 'gridH': gh,
                'layers': layers, 'cost': int(f[0x150], 0), 'cliW': w, 'cliH': h, 'tallies': tal, 'slots': slots, 'cells': cells,
                'mulA': dbl(f[0xc0]), 'mulB': dbl(f[0xc8]), 'baseWeight': dbl(f[0x148])}
res = {'_produced_by': 'web/src/engine/fixtures/gen_bodies.py (004119d0 + game/CELLINFO)', 'bodies': [out.get(i) for i in range(max(out) + 1)]}
json.dump(res, open(os.path.join(ROOT, 'web/src/engine/data/bodies.json'), 'w'), separators=(',', ':'))
print(len(out), 'bodies ->', 'web/src/engine/data/bodies.json')
