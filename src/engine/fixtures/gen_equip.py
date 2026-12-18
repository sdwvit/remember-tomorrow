#!/usr/bin/env python3
"""Equipment table of the AI design generator: game/equip.all -> web/src/engine/data/equip.json.

Mirrors the native loader 0041b290 (modules/saveload/load_equipment_data.c): one record per `[KIND] "name"` block, kind -> class by the factory 0041acd0
(1 Weapon, 2 Engine, 3 Generator, 4 Armour, 5 Shield, 6 Special; stored at +0x80), every record read by the virtual parse at vtable +0x24.
Every field carries the native offset of the record it lands in.

Common properties, 0041bc90 (modules/designs/parse_ship_design_properties.c):
  name +0x04, POWER_CONS +0x68 (double of a float32), WEIGHT +0x70 (double of a float32), FOR_CLASS +0x78 (int), TECH +0x60 (lookup 0x489b80, kept as the name),
  CELLS_TYPE +0xa8 (index into the table at 004e2098), RES_REQ +0x28..+0x50 (six doubles of float32),
  SHADOW +0xa0 -> the picture's pixel size lands in +0x58 / +0x5c and in cells (px / 10, rounded half up) in +0x10 / +0x14.
Per class:
  Weapon 0041f200 (modules/battle/parse_ship_weapon_properties.c): kind +0xdc (LASER 0, IMPULSE 1, ROCKET 100, TURRET 200; init 0041af00), Range +0xb0, Damage +0xb4,
    ReloadTime +0xb8, Speed +0xbc, Range2 +0xc0, Damage2 +0xc4 (ints), WeightCapacity +0xc8 (double of a float32), AngleRange +0xd0, RangeEnhancement +0xd4,
    SpeedEnhancement +0xd8 (ints), ACAF +0x190 (int clamped 0..100); when ACAF is absent 0041f130 derives +0x190 from the kind, +0xe0 (reload class), +0xbc, +0xec, +0xc4;
    CWReg block 0041d600: BehType +0xe0 (index into the table at 004e20c8), Components +0xec (default 1 from 0041a7a0).
  Engine 0041feb0: Output +0xb0 (int).   Generator: common only.   Armour 004200c0: DamageCapacity +0xb0 (double of a float32).
  Shield 00420420: DamageCapacity +0xb0, ReloadInterval +0xb4, ReloadValue +0xb8 (ints), RocketsPass / RocketsPassOld +0xc0 (double of a float32, the later keyword wins).
  Special 00420af0: kind +0xb0 (HANGAR 0, SCANNER 1, FUEL 2, COLONY 3, DESCENT 4); +0xb8 = Range (int, SCANNER) or Capacity (double of a float32, HANGAR and FUEL).
Fields a class does not set stay None (0041a8b0 zeroes +0xb0..+0xc4, +0xdc, +0x190 of a weapon; the rest is never read for that kind)."""
import contextlib, io, json, math, os, re, runpy, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
OUT = os.path.join(HERE, '..', 'data', 'equip.json')

CLASS_OF = {'WEAPON': 1, 'ENGINE': 2, 'GENERATOR': 3, 'ARMOUR': 4, 'SHIELD': 5, 'SPECIAL': 6}   # 0041acd0
CELLS = ['None', 'Standart', 'Engine', 'Weapons360', 'WeaponsLug0', 'WeaponsLeft90', 'WeaponsRight90']   # 004e2098 (init 0041af00)
BEH = ['Normal', 'Homing', 'Random', 'RandomNormal', 'RandomHoming', 'MultiplyHoming']                  # 004e20c8
WEAPON_KIND = {'LASER': 0, 'IMPULSE': 1, 'ROCKET': 100, 'TURRET': 200}                                  # 0041af00
SPECIAL_KIND = {'HANGAR': 0, 'SCANNER': 1, 'FUEL': 2, 'COLONY': 3, 'DESCENT': 4}                          # 004e20b4
CELL_PX = 10   # DAT_004e2310 / DAT_004e2314


def f32(x):
    return struct.unpack('<f', struct.pack('<f', x))[0]


def atof(s):
    m = re.match(r'\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?', s)
    return float(m.group(0)) if m else 0.0


def atoi(s):
    m = re.match(r'\s*[-+]?\d+', s)
    return int(m.group(0)) if m else 0


def real(s):   # g_00486d70: atof, rounded to float32
    return f32(atof(s))


def round_half_up(x):   # 0041bc90: frac >= 0.5 -> ceil else floor
    return math.ceil(x) if x - math.floor(x) >= 0.5 else math.floor(x)


def sprite_sizes():
    argv = sys.argv; sys.argv = ['x']
    with contextlib.redirect_stdout(io.StringIO()):
        pk = runpy.run_path(os.path.join(ROOT, 're', 'scripts', 'picpkg.py'))
    sys.argv = argv
    idx = dict(pk['index']())
    sizes = {}
    with open(os.path.join(ROOT, 'game', 'PICTURE', 'PICTURE.PKG'), 'rb') as f:
        def get(name):
            if name not in sizes:
                w, h, _, _ = pk['entry'](f, idx[name]); sizes[name] = (w, h)
            return sizes[name]
        yield get


def acaf_default(r):   # 0041f130
    kind = r['kind']
    if kind == 0:
        return 0
    if kind != 1:
        if kind != 100:
            return 50
        if r['behType'] == 1:
            return 0 if r['speed'] >= 20 else 50
        return 100 if r['speed'] < 25 else 50   # ((speed < 25) - 1 & -50) + 100
    comps, dmg2, beh, speed = r['components'], r['damage2'], r['behType'], r['speed']
    if not ((comps < 2) or (dmg2 < 1)) or beh == 1 or beh == 5:
        return 0
    if speed < 15:
        return 100
    if speed <= 25:
        return int((25 - speed) * 100 / 10)
    return 0


def parse():
    text = open(os.path.join(ROOT, 'game', 'equip.all'), encoding='cp1251').read().replace('\r', '')
    blocks = []
    for raw in text.split('\n'):
        line = re.sub(r'//.*$', '', raw).strip()
        if not line:
            continue
        m = re.match(r'\[([A-Z]+)\](?:\s+"([^"]*)")?', line)
        if m:
            if m.group(1) == 'END':
                break
            blocks.append((m.group(1), m.group(2), []))
        elif blocks:
            blocks[-1][2].append(line)
    out = []
    for gen in sprite_sizes():
        get = gen
        for kind, name, lines in blocks:
            r = {'class': CLASS_OF[kind], 'name': name, 'powerCons': None, 'weight': None, 'forClass': None, 'tech': None, 'cellsType': None,
                 'resReq': None, 'shadow': None, 'shadowPx': None, 'cellsWH': None}
            kv = {}
            in_cw = False
            for line in lines:
                key, _, val = line.partition(' ')
                val = val.strip()
                if key == 'CWReg':
                    in_cw = True
                    continue
                if in_cw:
                    kv.setdefault('cw', {})[key] = val
                else:
                    kv[key] = val
            r['powerCons'] = real(kv['POWER_CONS'])
            r['weight'] = real(kv['WEIGHT'])
            r['forClass'] = atoi(kv['FOR_CLASS'])
            r['tech'] = kv['TECH'].strip('"')
            r['cellsType'] = CELLS.index(kv['CELLS_TYPE'])
            r['resReq'] = [real(t) for t in kv['RES_REQ'].split()]
            r['shadow'] = kv['SHADOW'].strip('"')
            w, h = get(r['shadow'])
            r['shadowPx'] = [w, h]
            r['cellsWH'] = [round_half_up(w / CELL_PX), round_half_up(h / CELL_PX)]
            if kind == 'WEAPON':
                kinds = [k for k in WEAPON_KIND if k in kv]
                assert len(kinds) == 1, (name, kinds)
                r['kind'] = WEAPON_KIND[kinds[0]]
                for key, f in (('Range', 'range'), ('Damage', 'damage'), ('ReloadTime', 'reload'), ('Speed', 'speed'), ('Range2', 'range2'), ('Damage2', 'damage2')):
                    r[f] = atoi(kv[key]) if key in kv else 0
                r['angleRange'] = atoi(kv['AngleRange']) if 'AngleRange' in kv else None
                r['rangeEnhancement'] = atoi(kv['RangeEnhancement']) if 'RangeEnhancement' in kv else None
                r['speedEnhancement'] = atoi(kv['SpeedEnhancement']) if 'SpeedEnhancement' in kv else None
                r['weightCapacity'] = real(kv['WeightCapacity']) if 'WeightCapacity' in kv else None
                cw = kv.get('cw', {})
                r['behType'] = BEH.index(cw['BehType']) if 'BehType' in cw else 0
                r['components'] = atoi(cw['Components']) if 'Components' in cw else 1
                if r['kind'] == 200:
                    r['acaf'] = None
                elif 'ACAF' in kv:
                    r['acaf'] = max(0, min(100, atoi(kv['ACAF'])))
                else:
                    r['acaf'] = acaf_default(r)
            elif kind == 'ENGINE':
                r['output'] = atoi(kv['Output'])
            elif kind == 'ARMOUR':
                r['damageCapacity'] = real(kv['DamageCapacity'])
            elif kind == 'SHIELD':
                r['damageCapacity'] = atoi(kv['DamageCapacity'])
                r['reloadInterval'] = atoi(kv['ReloadInterval'])
                r['reloadValue'] = atoi(kv['ReloadValue'])
                # the native parser reads RocketsPass, then RocketsPassOld, into the same slot: the old one wins when both exist
                r['rocketsPass'] = real(kv['RocketsPassOld']) if 'RocketsPassOld' in kv else (real(kv['RocketsPass']) if 'RocketsPass' in kv else None)
            elif kind == 'SPECIAL':
                kinds = [k for k in SPECIAL_KIND if k in kv]
                assert len(kinds) == 1, (name, kinds)
                r['kind'] = SPECIAL_KIND[kinds[0]]
                if r['kind'] == 1:
                    r['value'] = atoi(kv['Range'])
                elif r['kind'] in (0, 2):
                    r['value'] = real(kv['Capacity'])
                else:
                    r['value'] = None
            out.append(r)
    return out


def add_mount_classes(recs):
    """mountClass of a weapon loadout (not a mount): the class of the smallest mount of its hull class that takes at least one of it. A mount's class
    is its rank by WeightCapacity among the mounts of its own sort for that hull class: the square turrets (Class 1..4 turret) and the long pylons
    (Light, Medium, Heavy lug) rank apart. A mount takes a weapon when its capacity reaches the whole-number weight (00405a90). A weapon too heavy
    for every mount gets the largest class. Not a native field: the Constructor shows it as the loadout's N x N size."""
    for r in recs:
        if r['class'] != 1 or r['kind'] == 200:
            continue
        mounts = [m for m in recs if m['class'] == 1 and m['kind'] == 200 and m['forClass'] == r['forClass']]
        w = math.trunc(r['weight'])
        best, most = None, 1
        for square in (True, False):
            caps = sorted(m['weightCapacity'] for m in mounts if (m['cellsWH'][0] == m['cellsWH'][1]) == square)
            i = next((k for k, c in enumerate(caps) if c >= w), None)
            if i is not None:
                best = i + 1 if best is None else min(best, i + 1)
            most = max(most, len(caps))
        r['mountClass'] = best if best is not None else most
    return recs


if __name__ == '__main__':
    recs = add_mount_classes(parse())
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as fh:
        json.dump(recs, fh, indent=0)
        fh.write('\n')
    print(len(recs), 'records ->', os.path.relpath(OUT, ROOT))
