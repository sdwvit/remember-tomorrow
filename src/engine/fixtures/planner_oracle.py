# gdb Python: run IN the live native game at the entry of g_0042f1e0 (KING.SCN New game, RT_SEED=1) and call the real g_00423800 on hand-built planets.
# Sourced by planner_oracle.gdb; output JSON path in $RT_ORACLE_OUT. See gen_planner_oracle.sh. Stubs: g_004230e0 is patched to `inc [counter]; xor eax,eax; ret`
# (returns 0, counted). The "selected planet" read by g_00422ef0 (DAT_0050aba8[DAT_005b43c8], DAT_005b43c8 = 0) is the CASE planet: it is put into slot 0 of the planet
# array for the call (restored after), except in the "recompute" cases that need the real array.
import gdb, json, os, random, struct

inf = gdb.selected_inferior()
rd = lambda a, n: inf.read_memory(a, n).tobytes()
wr = lambda a, b: inf.write_memory(a, bytes(b))
u32 = lambda a: struct.unpack("<I", rd(a, 4))[0]
w32 = lambda a, v: wr(a, struct.pack("<I", v & 0xffffffff))
fl = lambda a: struct.unpack("<f", rd(a, 4))[0]
sym = lambda n: int(gdb.parse_and_eval("(unsigned int)&" + n))
call = lambda fn, *a: int(gdb.parse_and_eval("((unsigned int(*)(%s))%s)(%s)" % (",".join(["unsigned int"] * len(a)), fn, ",".join(str(x) for x in a)))) & 0xffffffff

ARENA = call("malloc", 1 << 22)
top = [ARENA]
def alloc(n):
    p = top[0]; top[0] += (n + 15) & ~15; wr(p, b"\0" * n); return p

F_PLANETS, F_COUNT, F_SEL, F_LOCAL = 0x50aba8, 0x5b43c4, 0x5b43c8, 0x5a9bec
FLAGS, VALID, ROWS, DIFF, DIFFV, MASK608 = 0x509770, 0x509d9c, 0x50a908, 0x4dd17f, 0x5097d0, 0x608c80

# stub g_004230e0: inc dword [counter]; xor eax,eax; ret  (FF 05 <addr> 31 C0 C3)
counter = alloc(16)
a4230e0 = int(gdb.parse_and_eval("(unsigned int)&g_004230e0"))
orig4230e0 = rd(a4230e0, 9)
wr(a4230e0, b"\xff\x05" + struct.pack("<I", counter) + b"\x31\xc0\xc3")

trace = []
class Cnt(gdb.Breakpoint):
    def __init__(self, name): super().__init__(name, internal=True); self.n = name
    def stop(self): trace.append(self.n); return False
for n in ("g_004231f0", "g_00422ef0", "g_00422ec0", "g_00422e80", "g_00424db0", "g_00422a10", "g_004234c0"):
    Cnt(n)

planets = u32(F_PLANETS); count = u32(F_COUNT)
parr = [u32(planets + 4 * i) for i in range(count)]
base_rec = rd(parr[1], 0xb8)
star_ptr = struct.unpack_from("<I", base_rec, 0x78)[0]
saved_slot0 = parr[0]
MASKW = (0x00, 0x04, 0x58, 0x78)   # pointer words of the planet record, zeroed in the dumps

def mask_rec(b):
    b = bytearray(b)
    for o in MASKW: b[o:o + 4] = b"\0\0\0\0"
    return bytes(b).hex()

def build(case):
    if not case["items"]: case["items"] = [{"type": 119}]   # the real queue is never empty (the colonize item 119 is first); the append path walks from the head
    p = alloc(0xc0); rec = bytearray(base_rec)
    for off, v in case["rec"].items():
        if isinstance(v, float): rec[off:off + 4] = struct.pack("<f", v)
        else: rec[off:off + 4] = struct.pack("<i", v)
    wr(p, rec)
    prev = 0; head = 0
    for it in case["items"]:
        n = alloc(0x30)
        w32(n + 4, it["type"]); w32(n + 8, it.get("w8", 0)); w32(n + 0x18, it.get("w18", 0))
        sub_prev = 0; sub_head = 0
        for kind, f in it.get("subs", []):
            s = alloc(0x20); w32(s, kind); wr(s + 4, struct.pack("<f", f)); w32(s + 0xc, sub_prev)
            if sub_prev: w32(sub_prev + 8, s)
            else: sub_head = s
            sub_prev = s
        w32(n + 0x10, sub_head)
        w32(n + 0x24, prev)
        if prev: w32(prev + 0x20, n)
        else: head = n
        prev = n
    w32(p + 0x58, head)
    return p

def dump_items(p):
    out, n = [], u32(p + 0x58)
    while n and len(out) < 100:
        subs, s = [], u32(n + 0x10)
        while s and len(subs) < 100:
            subs.append([struct.unpack("<i", rd(s, 4))[0], round(fl(s + 4), 9), rd(s + 4, 4).hex()]); s = u32(s + 8)
        raw = bytearray(rd(n, 0x30))
        for o in (0x10, 0x14, 0x20, 0x24): raw[o:o + 4] = b"\0\0\0\0"
        out.append({"type": struct.unpack("<i", rd(n + 4, 4))[0], "w8": struct.unpack("<i", rd(n + 8, 4))[0], "w18": struct.unpack("<i", rd(n + 0x18, 4))[0], "hasStar": bool(u32(n + 0x14)), "subs": subs, "rawHex": bytes(raw).hex()})
        n = u32(n + 0x20)
    return out

def need_state():
    return {"flags": rd(FLAGS, 90).hex(), "valid": rd(VALID, 10).hex(), "rows": rd(ROWS, 90 * 4).hex()}

def planet_state(p):
    return {"rec": mask_rec(rd(p, 0xb8)), "items": dump_items(p)}

# ---------------------------------------------------------------- cases
rng = random.Random(20261212)
NEEDS = {"none": None, 0: 1, 1: 4, 2: 2, 3: 3, 4: 0, 7: 5}     # need kind -> flag index (see g_004231f0 return table)
def mk_case(name, **o):
    c = {"name": name, "rec": {}, "items": [], "need": "none", "local": 3, "diff": 1, "dv": [0] * 9, "mask608": 0, "selSelf": True, "recompute": False}
    c.update(o); return c
def rand_items(r, cnt):
    its = []
    for _ in range(cnt):
        t = r.choice([0, 1, 2, 3, 4, 5, 5, 5, 6, 6, 7, 8, 9, 10, 0x6f, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78])
        subs = [[r.choice([-1, 0, 1, 2, 3, 4, 5, 5, 6, 7, 8]), float(r.choice([0, 1, 2.5, 10, 25, 100, 400, 1200]))] for _ in range(r.randint(0, 4))]
        its.append({"type": t, "w8": r.choice([0, 1, 5, 20]), "w18": r.choice([0, 7]), "subs": subs})
    return its
cases = []
# hand-made early exits
cases += [mk_case("ret0: no mode, no sub", rec={0x68: 0, 0x6c: 0, 0x70: 0, 0xc: 1}), mk_case("ret1: mode b = 1", rec={0x68: 1, 0x70: 1, 0xc: 1}),
          mk_case("neutral owner 9 returns mode b", rec={0x68: 1, 0x70: 3, 0xc: 9}), mk_case("neutral owner 9 mode b 0", rec={0x68: 1, 0x70: 0, 0xc: 9})]
# mode b = 2 (planned kind +0x74): too poor / affordable / pool full
for k in (0, 3, 5, 8):
    for f50 in (0.0, 60.0, 5000.0):
        cases.append(mk_case("mode2 kind%d f50=%g" % (k, f50), rec={0x68: 1, 0x6c: 0, 0x70: 2, 0x74: k, 0xc: 2, 0x50: f50, 0x5c: 500.0, 0x54: 2.0}))
# +0x68 switch (modes 1..4) with planet +0x5c
for m in (1, 2, 3, 4):
    for f5c in (0.0, 100.0, 5000.0):
        for f50 in (0.0, 5000.0):
            for need in ("none", 7):
                cases.append(mk_case("switch%d f5c=%g f50=%g need=%s" % (m, f5c, f50, need), rec={0x68: m, 0x6c: 0, 0x70: 0, 0xc: 2, 0x50: f50, 0x5c: f5c, 0x54: 2.0, 0x7c: 3, 0x80: 3, 0x84: 3, 0x88: 3, 0x8c: 3, 0x94: 5, 0x98: 3, 0x9c: 4},
                                    items=[{"type": 6, "subs": [[5, 30.0]]}, {"type": 5, "subs": [[5, 20.0], [0, 4.0]]}], need=need))
# need kinds x item mixes: random coverage
r = rng
for i in range(480):
    need = r.choice(["none", 0, 1, 2, 3, 4, 7, 7, 4, 0])
    rec = {0x68: r.choice([0, 1, 1, 2, 3, 4]), 0x6c: r.choice([0, 1, 1, 2]), 0x70: r.choice([0, 0, 0, 2]), 0xc: r.choice([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 3, 3]), 0x50: float(r.choice([0, 5, 12, 50, 100, 500, 1000, 4000, 20000])),
           0x54: float(r.choice([0.5, 1, 2, 4, 5])), 0x5c: float(r.choice([0, 20, 400, 800, 4000, 60000])), 0x74: r.randint(0, 8), 0x8: r.choice([0, 1, 2, 2, 3, 4, 5]),
           0x94: r.choice([0, 3, 10, 100]), 0x9c: r.choice([0, 1, 3, 9])}
    for off in (0x7c, 0x80, 0x84, 0x88, 0x8c, 0x98, 0xa0, 0x90, 0xa4): rec[off] = r.choice([0, 1, 2, 3, 5, 6])
    if rec[0x68] == 0 and rec[0x6c] == 0: rec[0x6c] = 1
    cases.append(mk_case("rand%03d" % i, rec=rec, items=rand_items(r, r.choice([0, 1, 2, 3, 4, 6])), need=need, local=r.choice([0, 3, 5]), diff=r.choice([0, 1]),
                         dv=[r.choice([0, 1, 2]) for _ in range(9)], mask608=r.choice([0, 0, 0xffffffff])))
# targeted: type-5 item present (the need/cap/f50 gate), type-8 item (the g_004230e0 branch), cap +0x98, count of type 6/7 items, star mask vs DAT_00608c80
for i in range(240):
    r = rng
    items = [{"type": 5, "subs": [[5, float(r.choice([0, 30, 300, 3000]))], [0, 2.0]]}]
    items += [{"type": 8, "subs": [[1, 5.0]]}] * r.choice([0, 0, 1, 2])
    items += [{"type": 6, "subs": [[2, 4.0]]}] * r.choice([0, 1, 3])
    items += [{"type": 7, "subs": []}] * r.choice([0, 1, 2])
    items += [{"type": r.choice([0, 1, 2, 3, 4]), "subs": [[r.choice([0, 1, 2, 3, 4]), 50.0]]} for _ in range(r.choice([0, 1, 2]))]
    rec = {0x68: r.choice([0, 1]), 0x6c: 1, 0x70: 0, 0xc: r.choice([1, 2, 3, 4]), 0x50: float(r.choice([0, 40, 400, 5000])), 0x54: float(r.choice([1, 2, 5])), 0x5c: float(r.choice([100, 800, 8000])),
           0x98: r.choice([0, 1, 5]), 0x94: r.choice([1, 2, 10]), 0x9c: r.choice([0, 2, 9]), 0x8: r.choice([0, 1, 2, 3]), 0x7c: r.choice([0, 2, 5]), 0x80: r.choice([0, 2, 5]), 0x84: r.choice([0, 2, 5]),
           0x88: r.choice([0, 2, 5]), 0x8c: r.choice([0, 2, 5]), 0xa0: r.choice([0, 2])}
    cases.append(mk_case("target%03d" % i, rec=rec, items=items, need=r.choice(["none", "none", 0, 1, 2, 3, 4, 7]), local=r.choice([0, 3]), mask608=r.choice([0, 0, 0xffffffff])))
# need kind 6 (difficulty rule; the owner must hold > 2 planets and the local empire must be ahead): make the case planet owner = an empire with 3 planets in the array
owners = {}
for pp in parr: owners.setdefault(struct.unpack("<i", rd(pp + 0xc, 4))[0], []).append(pp)
rich = [e for e, l in owners.items() if len(l) > 2 and e != 9]
for j in range(4):
    e = rich[0] if rich else 0
    cases.append(mk_case("need6-%d owner%d" % (j, e), rec={0x68: 1, 0x6c: 1, 0x70: 0, 0xc: e, 0x50: 100.0, 0x5c: 400.0, 0x54: 2.0, 0x7c: 3, 0x80: 3, 0x84: 3, 0x88: 3, 0x8c: 3, 0x9c: 3, 0x94: 4},
                         items=rand_items(rng, 3), need="none", local=(e + 1) % 9, diff=1, dv=[0 if i == e else 2 for i in range(9)], selSelf=False))
# recompute of the need table (cache invalid), real planet array
for e in (1, 2, 3, 5):
    cases.append(mk_case("recompute owner%d" % e, rec={0x68: 1, 0x6c: 1, 0x70: 0, 0xc: e, 0x50: 100.0, 0x5c: 400.0, 0x54: 2.0, 0x7c: 3, 0x80: 3, 0x84: 3, 0x88: 3, 0x8c: 3, 0x9c: 3, 0x94: 4},
                         items=[{"type": 5, "subs": [[5, 10.0]]}], need="none", local=0, recompute=True, selSelf=False))

# ---------------------------------------------------------------- run
out = []
base_flags = rd(FLAGS, 90); base_valid = rd(VALID, 10); base_rows = rd(ROWS, 90 * 4); base_dv = rd(DIFFV, 36); base_608 = rd(MASK608, 9 * 56)
for c in cases:
    wr(FLAGS, base_flags); wr(ROWS, base_rows)
    p = build(c)
    emp = c["rec"].get(0xc, 0)
    fl_ = bytearray(90)
    if c["need"] != "none":
        fl_[emp * 9 + NEEDS[c["need"]] if emp < 10 else 0] = 1
    if emp < 10 and not c["recompute"]: wr(FLAGS, bytes(fl_))
    wr(VALID, b"\0" * 10 if c["recompute"] else b"\x01" * 10)
    wr(DIFF, bytes([c["diff"]])); wr(F_LOCAL, bytes([c["local"]]))
    wr(DIFFV, struct.pack("<9i", *c["dv"]))
    if emp < 9: w32(MASK608 + emp * 56, c["mask608"])
    if c["selSelf"]: w32(planets + 0, p)
    w32(F_SEL, 0)
    before = {"planet": planet_state(p), "need": need_state(), "local": c["local"], "difficulty": c["diff"], "dv": c["dv"], "mask608": c["mask608"], "selSelf": c["selSelf"], "recompute": c["recompute"],
              "ownerCounts": {str(e): sum(1 for q in ([p] if c["selSelf"] else [parr[0]]) + parr[1:] if struct.unpack("<i", rd(q + 0xc, 4))[0] == e) for e in range(10)}}
    w32(counter, 0); del trace[:]
    needkind = call("g_004231f0", emp & 0xff) if emp < 9 and not c["recompute"] else None
    if needkind is not None: needkind = struct.unpack("<i", struct.pack("<I", needkind))[0]
    del trace[:]   # the needKind probe above is ours
    if c["recompute"]: wr(VALID, b"\0" * 10); del trace[:]
    open("/tmp/rtw2/g/oracle_progress.txt", "w").write(c["name"] + " " + json.dumps(c["rec"]) + " " + json.dumps(c["items"]))
    ret = call("g_00423800", 0, 0, p)
    after = {"planet": planet_state(p), "need": need_state()}
    out.append({"name": c["name"], "needKindBefore": needkind, "planetBefore": before["planet"], "need": before["need"], "env": {k: before[k] for k in ("local", "difficulty", "dv", "mask608", "selSelf", "recompute", "ownerCounts")},
                "planetAfter": after["planet"], "flagsAfter": after["need"]["flags"], "needAfter": after["need"], "ret": ret, "retSigned": struct.unpack("<i", struct.pack("<I", ret))[0],
                "stub4230e0Calls": u32(counter), "calls": list(trace)})
    w32(planets + 0, saved_slot0)
for n in range(count): w32(planets + 4 * n, parr[n])
wr(a4230e0, orig4230e0)
json.dump({"_produced_by": "web/src/engine/fixtures/planner_oracle.py (gdb python in the live native game, g_0042f1e0 entry, KING.SCN RT_SEED=1); gen_planner_oracle.sh", "cases": out}, open(os.environ["RT_ORACLE_OUT"], "w"))
gdb.write("planner oracle: %d cases\n" % len(out))
