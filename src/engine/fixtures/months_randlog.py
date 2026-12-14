# gdb Python (sourced by months_randlog.gdb): log every rand() after New game's srand until tick 120 is done: draw index, tick (DAT_005a7288), return addresses of the
# rand frame and up to 3 older frames. Writes $RT_MONTHS_OUT when the first rand with tick > 120 is seen.
import gdb, json, os, struct
inf = gdb.selected_inferior()
u32 = lambda a: struct.unpack("<I", inf.read_memory(a, 4).tobytes())[0]
TICK = 0x5a7288
log = []; state = {"srand": 0, "done": False}

class Rand(gdb.Breakpoint):
    def __init__(self): super().__init__("rand", internal=True); self.enabled = False
    def stop(self):
        if state["done"]: return False
        t = u32(TICK)
        if t > 120:
            state["done"] = True
            json.dump(log, open(os.environ["RT_MONTHS_OUT"], "w"))
            return False
        esp = int(gdb.parse_and_eval("$esp")) & 0xffffffff
        ret = [u32(esp)]
        try:
            f = gdb.newest_frame().older()
            for _ in range(3):
                f = f.older() if f is not None else None
                if f is None: break
                ret.append(f.pc())
        except Exception:
            pass
        log.append({"n": len(log) + 1, "tick": t, "caller": ret[0], "up": ret[1:]})
        return False

class Srand(gdb.Breakpoint):
    def __init__(self): super().__init__("srand", internal=True)
    def stop(self):
        state["srand"] += 1
        if state["srand"] >= 2: rb.enabled = True
        return False
rb = Rand(); Srand()
