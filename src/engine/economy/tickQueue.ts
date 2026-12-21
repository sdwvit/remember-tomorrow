// Ports of the queue phases of g_00425730 (modules/economy/tick_queue.c): 5a pays an item's sub-list from the planet stock,
// 5b shares stock between the planets of an empire. Phase 3/4 live in tick.ts: a paid project order (0x6f..) becomes its building item, a paid ship order
// (type >= 1000) is handed to `finishShip` (shiporders.ts finishShipOrder) and an order that cannot finish yet is only counted (`due`).
import { EconPlanet, type Item } from "./tickOutput";

// phase 5a: pay the sub-list of one item (tick_item_sublist). Nodes are in `item.sub`, head first.
export function payItemSublist(p: EconPlanet, item: Item, freePayment: boolean, localEmpire: number): void {
  const sub = item.sub;
  if (!sub) {
    return;
  }
  let i = 0;
  while (i < sub.length) {
    const n = sub[i];
    if (n.kind === 0x6f) {
      if (1.0 < n.amt) {
        n.amt = n.amt - 1.0;
        i++;
      } else {
        sub.splice(i, 1);
      }
      continue;
    }
    if (n.kind === 8 && (item.mark ?? 0) !== 0) {
      i++;
      continue;
    }
    if (freePayment && p.empire !== localEmpire && n.kind < 6 && p.stock(n.kind) < n.amt) {
      p.setStock(n.kind, n.amt);
    }
    const stock = p.stock(n.kind);
    if (!(n.amt <= stock)) {
      n.amt = n.amt - stock;
      p.setStock(n.kind, 0);
      i++;
    } else {
      p.setStock(n.kind, stock - n.amt);
      sub.splice(i, 1);
    }
  }
}

const countType5 = (p: EconPlanet) => p.items.filter((it) => it.type === 5).length;

// phase 5b (tick_share_stock): for each unpaid sub-list node take stock from another planet of the same empire at 1.2 per unit.
// flags[empire * 9 + kind] = 1 for nodes that could not be paid.
export function shareStock(planets: EconPlanet[], flags: Uint8Array, skip?: (item: Item) => boolean): void {
  planets.forEach((p, i) => {
    for (const item of p.items) {
      item.mark = 0;
      if (skip?.(item)) {
        continue;
      }
      const sub = item.sub ?? [];
      let k = 0;
      while (k < sub.length) {
        const n = sub[k];
        if (countType5(p) === 0 || n.kind === 8 || n.kind === 0x6f || n.kind === 7) {
          k++;
          continue;
        }
        let paid = false;
        for (let j = 0; j < planets.length; j++) {
          const o = planets[j];
          if (i === j || o.empire !== p.empire || countType5(o) === 0) {
            continue;
          }
          const stock = o.stock(n.kind);
          if (!(n.amt * 1.2 <= stock)) {
            n.amt = n.amt - stock / 1.2;
            o.setStock(n.kind, 0);
          } else {
            o.setStock(n.kind, stock - n.amt * 1.2);
            if (n.kind === 6) {
              n.amt = 5;
              n.kind = 0x6f;
              k++;
            } else {
              sub.splice(k, 1);
            }
            paid = true;
            break;
          }
        }
        if (!paid) {
          flags[p.empire * 9 + n.kind] = 1;
          item.mark = 1;
          k++;
        }
      }
    }
  });
}
