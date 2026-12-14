# gdb Python, sourced by galaxy.gdb: break at the ENTRY of g_004a0e50 (one game step) and, when the tick counter DAT_005a7288 equals one of TARGETS, dump the whole
# star graph (200-byte star records in native list order DAT_005b456c/+0x78, +0x80 link lists, +0x88 fleet lists) plus the per-empire AI arrays to $RT_GALAXY_OUT.
import gdb, json, os, struct
TARGETS = [int(x) for x in os.environ.get("RT_GALAXY_TICKS", "0,1,10").split(",")]
inf = gdb.selected_inferior()
rd = lambda a, n: inf.read_memory(a, n).tobytes()
u32 = lambda a: struct.unpack("<I", rd(a, 4))[0]
STARS, FLEETS, TICK = 0x5b456c, 0x5b4694, 0x5a7288
out = {}

def cstr(a):
    try: return rd(a, 48).split(b"\0")[0].decode("cp1251", "replace") if a else None
    except gdb.MemoryError: return "<unreadable>"

def designs():
    """The race design table DAT_005e13a0 (9 races x 0x2a pointers: race*0x2a + type*6 + sub): for each non-zero entry the raw 0xf8 design record, its name (string at *(+4)), the hull record *(*(+0x74)+0xe0) (0x30 bytes) and the record address."""
    tab = struct.unpack("<%dI" % (9 * 0x2a), rd(0x5e13a0, 9 * 0x2a * 4))
    res = {}
    for i, p in enumerate(tab):
        if not p: continue
        try:
            raw = rd(p, 0xf8)
            m = struct.unpack_from("<I", raw, 0x74)[0]
            hull = u32(m + 0xe0) if m else 0
            res[str(i)] = {"race": i // 0x2a, "type": (i % 0x2a) // 6, "sub": i % 6, "addr": p, "rawHex": raw.hex(), "name": cstr(struct.unpack_from("<I", raw, 4)[0]), "hullHex": rd(hull, 0x40).hex() if hull else None}
        except gdb.MemoryError:
            res[str(i)] = {"addr": p, "error": "unreadable"}
    return res


def item(p):
    """An item record: raw 0x84 bytes, name = string behind the pointer at +4, class = int at +0x80 (None when the address is not readable)."""
    if not p: return None
    try:
        raw = rd(p, 0x84)
        n = struct.unpack_from("<I", raw, 4)[0]
        return {"addr": p, "name": cstr(n), "cls": struct.unpack_from("<i", raw, 0x80)[0], "rawHex": raw.hex()}
    except gdb.MemoryError:
        return {"addr": p, "error": "unreadable"}

def bodies():
    """Ship body table DAT_005094c8 (9 races x 11 slots, index race*11+k) for every non-null body: body object 0x160, record *(b+0xe0) 0x80, slot array (*(b+0xb4) x 0x10c at *(b+0xb8)); the pointer tables
    DAT_005095d0/509520/5094f4 (11 ints), DAT_00509718 (4x4 item pointers) and the item lists DAT_005b49c4 / DAT_005b49d0 (node +0 next, +8 item)."""
    res = {}
    for i, b in enumerate(struct.unpack("<99I", rd(0x5094c8, 99 * 4))):
        if not b: continue
        try:
            raw = rd(b, 0x160)
            rec = struct.unpack_from("<I", raw, 0xe0)[0]
            cnt, arr = struct.unpack_from("<I", raw, 0xb4)[0], struct.unpack_from("<I", raw, 0xb8)[0]
            res[str(i)] = {"index": i, "race": i // 11, "k": i % 11, "addr": b, "rawHex": raw.hex(), "recHex": rd(rec, 0x80).hex() if rec else None,
                           "slotCount": cnt, "slotsHex": rd(arr, cnt * 0x10c).hex() if arr and cnt < 400 else None}
        except gdb.MemoryError:
            res[str(i)] = {"addr": b, "error": "unreadable"}
    def lst(head):
        r, n = [], u32(head)
        while n and len(r) < 2000:
            r.append({"node": n, "item": item(u32(n + 8))}); n = u32(n)   # list node: +0 next, +4 prev?, +8 item (as find_best_weapon 00404650 reads puVar6[2])
        return {"head": u32(head), "nodes": r}
    ints = lambda a, c: list(struct.unpack("<%dI" % c, rd(a, c * 4)))
    return {"bodies": res, "tab5095d0": ints(0x5095d0, 11), "tab509520": ints(0x509520, 11), "tab5094f4": ints(0x5094f4, 11),
            "classItems509718": [[item(p) for p in ints(0x509718 + 16 * c, 4)] for c in range(4)], "list5b49c4": lst(0x5b49c4), "list5b49d0": lst(0x5b49d0)}

def techflags():
    """Tech availability for the design creator at tick 0: for each item of the list DAT_005b49c4 (file order) the 9 bytes at *(item+0x60)+0xd8+race, and the body tech globals DAT_005868c4..e8: pointer to the tech object and its 9 per-race bytes at +0xd8."""
    items, n = [], u32(0x5b49c4)
    while n and len(items) < 2000:
        it = u32(n + 8); rec = u32(it + 0x60) if it else 0
        items.append({"item": it, "name": cstr(u32(it + 4)) if it else None, "rec": rec, "flags": list(rd(rec + 0xd8, 9)) if rec else None}); n = u32(n)
    return {"items": items, "bodyTech": {hex(a): {"ptr": u32(a), "flags": list(rd(u32(a) + 0xd8, 9)) if u32(a) else None} for a in range(0x5868c4, 0x5868ec, 4)}}

def dump():
    stars, p = [], u32(STARS)
    while p and len(stars) < 400:
        stars.append(p); p = u32(p + 0x78)
    idx = {a: i for i, a in enumerate(stars)}
    res = []
    for a in stars:
        links, n = [], u32(a + 0x80)
        while n and len(links) < 400:
            links.append({"to": idx.get(u32(n + 4), -1), "dist": struct.unpack("<i", rd(n + 8, 4))[0]}); n = u32(n)
        fl, f = [], u32(a + 0x88)
        while f and len(fl) < 200:
            fl.append(rd(f + 0x10, 16).split(b"\0")[0].decode("cp1251", "replace")); f = u32(f + 0x40)
        res.append({"i": len(res), "name": rd(a + 0x10, 32).split(b"\0")[0].decode("cp1251", "replace"), "rawHex": rd(a, 200).hex(), "links": links, "fleets": fl})
    return {"stars": res,
            "cooldown5a2cc0": rd(0x5a2cc0, 18).hex(), "due5a2c34": rd(0x5a2c34, 9).hex(), "strength5a2d48": rd(0x5a2d48, 36).hex(),
            "races608c80": rd(0x608c80, 0x38 * 9).hex(), "linkStats": {"min5a727c": rd(0x5a727c, 4).hex(), "max5a950c": rd(0x5a950c, 4).hex(), "mean5a9510": rd(0x5a9510, 8).hex()},
            "designs5e13a0": designs(), "bodies": bodies() if u32(TICK) == 0 else None, "techflags": techflags() if u32(TICK) == 0 else None, "flag51e18f": rd(0x51e18f, 1).hex(), "tick": u32(TICK),
            "globals": {"partnerMode4dd17f": rd(0x4dd17f, 1).hex(), "opt4dcf07": rd(0x4dcf07, 1).hex(), "player5a9bec": u32(0x5a9bec), "serial5b4588": u32(0x5b4588), "lists": [u32(a) for a in (0x5b4574, 0x5b4578, 0x5b457c, 0x5b4584)],
                        "script5b4b28": rd(0x5b4b28, 0x20).hex(), "rel5b4b38": rd(0x5b4b38, 0x48).hex(), "queues608bf0": rd(0x608bf0, 0x90).hex(), "speed5b4590": u32(0x5b4590)}}

class Step(gdb.Breakpoint):
    def __init__(self): super().__init__("g_004a0e50", internal=True)
    def stop(self):
        t = u32(TICK)
        if t in TARGETS and str(t) not in out:
            out[str(t)] = dump()
            if len([k for k in out if k != 'scriptLog']) == len(TARGETS):
                json.dump(out, open(os.environ["RT_GALAXY_OUT"], "w"), ensure_ascii=False)
        return False
Step()

scriptLog = []
class Script(gdb.Breakpoint):
    """entry of g_0044bdc0 (run one script statement): log the text and the answer cells DAT_005b4b28 (0 = answered) / 5b4b2c / 5b4b30 as they are BEFORE the call (= the result of the previous call)."""
    def __init__(self): super().__init__("g_0044bdc0", internal=True)
    def stop(self):
        if len(scriptLog) < 20000:
            try:
                p = u32((int(gdb.parse_and_eval("$ebp")) & 0xffffffff) + 8)   # the native build keeps a frame pointer: arg 1 = [ebp+8]
                txt = rd(p, 80).split(b"\0")[0].decode("cp1251", "replace") if p else None
            except gdb.MemoryError:
                txt = "<unreadable>"
            if not (txt or '').startswith('TECHNOLOGY AVAILABLE'):
                scriptLog.append([u32(TICK), txt, rd(0x5b4b28, 16).hex()])
        out["scriptLog"] = scriptLog
        return False
Script()
