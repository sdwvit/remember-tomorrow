# gdb Python (sourced by design_trace.gdb): trace of g_00406240 (create design) calls while the tick counter is <= $RT_TRACE_MAX_TICK (default 1): for every call the entry registers/stack args,
# every rand() draw inside it (order, caller), entry + exit (registers, return value) of the helpers 405610 4056c0 405710 405770 840 4058c0 4047d0 and 494df0 with any list reachable from a
# register/stack word walked as (node+0 next, node+4 item) with item name (string behind +4) and class (+0x80). Writes $RT_TRACE_OUT when the first tick beyond the maximum is seen.
import gdb, json, os, struct
inf = gdb.selected_inferior()
rd = lambda a, n: inf.read_memory(a, n).tobytes()
u32 = lambda a: struct.unpack("<I", rd(a, 4))[0]
TICK = 0x5a7288
GEN = 0x501328   # DAT_00501328[race*11+type]: the "G%d" design counter (record +0xf4)
MAXT = int(os.environ.get("RT_TRACE_MAX_TICK", "1"))
HELPERS = ["00431620", "00405610", "004056c0", "00405710", "00405770", "00405840", "004058c0", "004047d0", "00494df0", "00404be0", "00406240"]
log = []; st = {"depth": 0, "done": False, "n": 0}
reg = lambda n: int(gdb.parse_and_eval("$" + n)) & 0xffffffff

def cstr(a):
    try: return rd(a, 48).split(b"\0")[0].decode("cp1251", "replace")
    except Exception: return None

def item(p):
    try:
        raw = rd(p, 0x84)
        n = struct.unpack_from("<I", raw, 4)[0]
        nm = cstr(n) if n else None
        cls = struct.unpack_from("<i", raw, 0x80)[0]
        if not nm or not nm.isprintable() or not (0 <= cls < 64): return None
        return {"addr": p, "name": nm, "cls": cls}
    except Exception: return None

def walk(w):
    """w looks like a list head/node when each of up to 400 nodes has a readable item at +4 whose name is a string; returns [] otherwise."""
    if w < 0x10000: return []
    out, n = [], w
    try:
        while n and len(out) < 400:
            it = item(u32(n + 4))
            if it is None or not it["name"]: return out if out else []
            out.append(it); n = u32(n)
    except Exception: pass
    return out

def regs():
    r = {k: reg(k) for k in ("eax", "ecx", "edx", "ebx", "esi", "edi")}
    ebp = reg("ebp")   # the native build keeps a frame pointer and gdb stops after the prologue: C args (the registers of the exe are plain params here) at [ebp+8+4i]
    r["stack"] = [u32(ebp + 8 + 4 * i) for i in range(0, 7)]
    lists = {}
    for k, v in list(r.items()):
        if k == "stack":
            for i, w in enumerate(v):
                l = walk(w)
                if l: lists["stack%d" % i] = l
        else:
            l = walk(v)
            if l: lists[k] = l
    if lists: r["lists"] = lists
    return r

def add(ev):
    log.append(ev)
    if len(log) > 200000: st["done"] = True

class Fn(gdb.Breakpoint):
    def __init__(self, a):
        super().__init__("g_" + a, internal=True); self.a = a
    def stop(self):
        if st["done"]: return False
        t = u32(TICK)
        if t > MAXT:
            st["done"] = True
            json.dump(log, open(os.environ["RT_TRACE_OUT"], "w"), ensure_ascii=False); return False
        if self.a == "00406240": st["depth"] += 1
        if st["depth"] == 0: return False
        ebp = reg("ebp")
        ev = {"ev": "enter", "fn": self.a, "tick": t, "ret": u32(ebp + 4), **regs()}
        if self.a == "00406240":
            a = ev["stack"]
            ev["args"] = {"type": a[0], "code": a[1], "body": a[2], "race": a[3], "sum": a[4]}   # (ECX, EDX, then the three stack words of the __fastcall)
            ev["gen"] = list(struct.unpack("<99I", rd(GEN, 99 * 4)))
        add(ev)
        FinishBp(self.a, u32(ebp + 4), ebp + 8, ev["stack"])
        return False

class FinishBp(gdb.Breakpoint):
    def __init__(self, a, ret, esp, args):
        super().__init__("*0x%x" % ret, internal=True, temporary=True); self.a = a; self.esp = esp; self.args = args
    def stop(self):
        if reg("esp") != self.esp: return False
        self.enabled = False   # one exit per enter (a stale temporary breakpoint would log a bogus exit whenever the stack depth repeats)
        if st["done"]: return False
        r = regs()
        ev = {"ev": "exit", "fn": self.a, **r}
        if self.a == "00431620":   # (planet, int *min, int *max, race, flag): outputs through the pointers
            ev["out"] = [u32(self.args[1]), u32(self.args[2])]
        if self.a == "00404be0":   # (this, design/body, count byte, float *out): the float written through the pointer
            ev["outf"] = struct.unpack("<f", rd(self.args[3], 4))[0]; ev["outraw"] = u32(self.args[3])
        if self.a == "00406240":
            p = r["eax"]
            ev["gen"] = list(struct.unpack("<99I", rd(GEN, 99 * 4)))
            if p:
                try:
                    raw = rd(p, 0x100)
                    nm = struct.unpack_from("<I", raw, 4)[0]; hull = u32(u32(p + 0x74) + 0xe0) if u32(p + 0x74) else 0
                    ev["design"] = {"addr": p, "rawHex": raw.hex(), "name": cstr(nm) if nm else None, "hullHex": rd(hull, 0x40).hex() if hull else None}
                except Exception as x: ev["design_err"] = str(x)
        add(ev)
        if self.a == "00406240": st["depth"] -= 1
        return False

class RandRet(gdb.Breakpoint):
    """Return of rand(): the value (eax) goes into the draw's event."""
    def __init__(self, ret, esp, ev):
        super().__init__("*0x%x" % ret, internal=True, temporary=True); self.esp = esp; self.ev = ev
    def stop(self):
        if reg("esp") != self.esp: return False
        self.enabled = False
        self.ev["val"] = reg("eax")
        return False

class Rand(gdb.Breakpoint):
    def __init__(self): super().__init__("rand", internal=True)
    def stop(self):
        if st["done"]: return False
        if u32(TICK) > MAXT:
            st["done"] = True
            json.dump(log, open(os.environ["RT_TRACE_OUT"], "w"), ensure_ascii=False); return False
        if st["depth"] == 0: return False
        st["n"] += 1
        ev = {"ev": "rand", "n": st["n"], "caller": u32(reg("esp"))}
        add(ev)
        RandRet(ev["caller"], reg("esp") + 4, ev)
        return False

for a in HELPERS: Fn(a)
Rand()
