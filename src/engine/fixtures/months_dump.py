# gdb Python, sourced by months.gdb: break at the ENTRY of g_004a0e50 (one game step; it bumps DAT_005a7288 first) and, when the tick counter equals one of
# TARGETS (= N steps are complete, ticks are 10 per month), dump all planets (record + queue chains) and the rand state to $RT_MONTHS_OUT (written after the last target).
import gdb, json, os, struct
TARGETS = [int(x) for x in os.environ.get("RT_MONTHS_TICKS", "10,20,30,60,120").split(",")]
inf = gdb.selected_inferior()
rd = lambda a, n: inf.read_memory(a, n).tobytes()
u32 = lambda a: struct.unpack("<I", rd(a, 4))[0]
PLANETS, COUNT, RAND, TICK = 0x50aba8, 0x5b43c4, 0x857b610, 0x5a7288
out = {}

def dump():
    arr, n = u32(PLANETS), u32(COUNT)
    planets = []
    for i in range(n):
        pl = u32(arr + 4 * i)
        nodes, nd = [], u32(pl + 0x58)
        while nd and len(nodes) < 400:
            costs, c = [], u32(nd + 0x10)
            while c and len(costs) < 200:
                costs.append({"kind": struct.unpack("<i", rd(c, 4))[0], "fHex": rd(c + 4, 4).hex()})
                c = u32(c + 8)
            nodes.append({"type": u32(nd + 4), "w8": u32(nd + 8), "rawHex": rd(nd, 0x30).hex(), "costs": costs})
            nd = u32(nd + 0x20)
        planets.append({"index": i, "name": rd(u32(pl + 4), 64).split(b"\0")[0].decode("cp1251", "replace"), "rawHex": rd(pl, 0xb8).hex(), "queue": nodes})
    return {"planets": planets, "randState": u32(RAND)}

class Step(gdb.Breakpoint):
    def __init__(self): super().__init__("g_004a0e50", internal=True)
    def stop(self):
        t = u32(TICK)
        if t in TARGETS and str(t) not in out:
            out[str(t)] = dump()
            out[str(t)]["tick"] = t
            if len(out) == len(TARGETS):
                json.dump(out, open(os.environ["RT_MONTHS_OUT"], "w"), ensure_ascii=False)
        return False
Step()
