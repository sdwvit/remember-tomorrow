import type { BattleCommand, BattleShip, BattleSession, BattleView } from "../../src/game/engine/battle/types";

// A tiny stand-in for the engine battle session: two player ships against two enemies; a move order walks the ship, an attack order kills its target in 3 steps, retreat ends the fight.
export const stubBattle = (opts: { canRetreat?: boolean; deployment?: boolean } = {}): BattleSession => {
  const ship = (id: number, side: "player" | "enemy", x: number, y: number): BattleShip => ({
    id,
    side,
    race: 0,
    name: `${side}-${id}`,
    hullClass: "frigate",
    typeNo: 4,
    pos: { x, y },
    facing: side === "player" ? 0 : Math.PI,
    speed: 5,
    hp: 100,
    maxHp: 100,
    shield: 0,
    maxShield: 0,
    targetId: null,
    action: "idle",
    destination: null,
    carrierId: null,
  });
  let v: BattleView = {
    tick: 0,
    arena: { width: 1000, height: 600 },
    starName: "Sirius",
    projectiles: [],
    sides: { player: [0], enemy: [1] },
    selected: [],
    paused: true,
    deployment: opts.deployment,
    groups: [],
    canRetreat: opts.canRetreat ?? true,
    result: null,
    ships: [
      ship(1, "player", 100, 200),
      ship(2, "player", 100, 400),
      ship(3, "enemy", 900, 200),
      ship(4, "enemy", 900, 400),
    ],
  };
  const finishIfOver = () => {
    const alive = (s: "player" | "enemy") => v.ships.filter((x) => x.side === s && x.action !== "destroyed").length;
    if (!alive("enemy")) {
      v = {
        ...v,
        result: {
          outcome: "won",
          playerSurvivors: [],
          enemySurvivors: [],
          ticks: v.tick,
        },
      };
    } else if (!alive("player")) {
      v = {
        ...v,
        result: {
          outcome: "lost",
          playerSurvivors: [],
          enemySurvivors: [],
          ticks: v.tick,
        },
      };
    }
  };
  return {
    view: () => v,
    command(c: BattleCommand) {
      if (c.type === "select") {
        v = { ...v, selected: c.ships };
      } else if (c.type === "selectKind") {
        v = {
          ...v,
          selected: v.ships
            .filter(
              (x) =>
                x.side === "player" && (c.kind === "all" || (c.kind === "fighters") === ((x.typeNo ?? 0) < 4)),
            )
            .map((x) => x.id),
        };
      } else if (c.type === "createGroup") {
        const g = [...(v.groups ?? [])];
        g[c.slot - 1] = c.ships;
        v = { ...v, groups: g };
      } else if (c.type === "selectGroup") {
        const group = v.groups?.[c.slot - 1] ?? [];
        const selected = new Set(c.toggle ? v.selected : []);
        const remove = group.every((id) => selected.has(id));
        for (const id of group) {
          if (remove) {
            selected.delete(id);
          } else {
            selected.add(id);
          }
        }
        v = { ...v, selected: [...selected] };
      } else if (c.type === "start") {
        v = { ...v, deployment: false, paused: false };
      } else if (c.type === "wait") {
        v = {
          ...v,
          ships: v.ships.map((s) => (c.ships.includes(s.id) ? { ...s, order: "wait" } : s)),
        };
      } else if (c.type === "pause") {
        v = { ...v, paused: c.paused };
      } else if (c.type === "move") {
        v = {
          ...v,
          ships: v.ships.map((s) => (c.ships.includes(s.id) ? { ...s, action: "moving", destination: c.to } : s)),
        };
      } else if (c.type === "attack") {
        v = {
          ...v,
          ships: v.ships.map((s) => (c.ships.includes(s.id) ? { ...s, action: "attacking", targetId: c.target } : s)),
        };
      } else if (c.type === "hold") {
        v = {
          ...v,
          ships: v.ships.map((s) =>
            c.ships.includes(s.id) ? { ...s, action: "idle", destination: null, targetId: null } : s,
          ),
        };
      } else if (c.type === "retreat") {
        v = {
          ...v,
          result: {
            outcome: "retreated",
            playerSurvivors: [],
            enemySurvivors: [],
            ticks: v.tick,
          },
        };
      }
    },
    step(ticks: number) {
      if (v.result || v.paused) {
        return v;
      }
      v = {
        ...v,
        tick: v.tick + ticks,
        ships: v.ships.map((s) =>
          v.ships.some((a) => a.action === "attacking" && a.targetId === s.id)
            ? {
                ...s,
                hp: Math.max(0, s.hp - 34 * ticks),
                action: s.hp - 34 * ticks <= 0 ? "destroyed" : s.action,
              }
            : s,
        ),
      };
      finishIfOver();
      return v;
    },
  };
};
