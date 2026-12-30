// The battle session the screen talks to (types.ts BattleSession): arena setup, ships from the side lists, selection / pause / retreat orders, the frame step (sim.ts).
import type { BattleSides, SideEntry } from "./sides";
import { shipStrength, winProbability, type Strength } from "../ai/strength";
import { formationOffsets } from "./formation";
import { placeShips } from "./placement";
import { ARENA, createShip, delta, wrapPos, type BattleRng } from "./ship";
import { createSim, FIRST_LARGE_TYPE, fieldScaleOf, radiusOf, shipSpeedOf, type ShipOrder, type ShipTally, type SimShip } from "./sim";
import type {
  BattleCommand,
  BattleResult,
  BattleSession,
  BattleShip,
  BattleShipStats,
  BattleSide,
  BattleView,
  ShipId,
  Vec2,
} from "./types";

/** Real time a fight may run (paused and deployment time not counted): 20 minutes, then both sides disengage. There is no tick cap. */
export const BATTLE_MS = 20 * 60 * 1000;
/** Real time of fighting without any damage done (shield or hull) after which the fight is a stalemate and both sides disengage: 5 minutes. */
export const STALEMATE_MS = 5 * 60 * 1000;
/** The last-damage time moves at most this often (real ms), so a steady fight does not restart the stalemate clock on every hit. */
const DAMAGE_DEBOUNCE_MS = 1000;

/** `deployment`: the player was attacked and may arrange ships with the clock stopped until `start`.
 * `attacker`: the side that entered the star (default the player); it starts in the left half of the field, the defender in the right (placement.ts).
 * `now`: the real-time clock in ms for BATTLE_MS (default performance.now; a test passes its own). */
export type BattleSetup = {
  starName: string;
  sides: BattleSides;
  rng: BattleRng;
  canRetreat: boolean;
  deployment?: boolean;
  attacker?: BattleSide;
  now?: () => number;
};

const GROUP_SLOTS = 10;
/** 0045deb0: the opponent weighs its odds every frame once this many native frames (one tick each) of fighting have passed (DAT_005b4450 > 100). */
const ODDS_AFTER_TICKS = 100;
/** 0045deb0: the opponent's ships flee when the player's win chance (00499520, per mille) is above this. */
const HOPELESS_ODDS = 900;

/** The ships of both sides; a hangar child is created after its carrier so that it can name it. `fixed` gets the ships whose entry gives their spot. */
const spawnShips = (
  sides: BattleSides,
  rng: BattleRng,
  scale: number,
  fixed: Set<ShipId>,
  strengths: Map<ShipId, Strength>,
): SimShip[] => {
  const ships: SimShip[] = [];
  let nextId = 1;
  for (const side of ["player", "enemy"] as const) {
    const carrierIds = new Map<SideEntry["group"], ShipId>();
    const carrierPos = new Map<ShipId, Vec2>();
    for (const entry of sides[side]) {
      const ship = createShip(
        nextId++,
        side,
        entry,
        entry.carrier ? (carrierIds.get(entry.carrier) ?? null) : null,
        rng,
      );
      if (ship.carrierId !== null) {
        ship.docked = true; // hangar children start in their carrier's hangar
        ship.pos = {
          ...(carrierPos.get(ship.carrierId) ?? ship.pos),
        };
      }
      if (entry.pos) {
        fixed.add(ship.id);
      }
      strengths.set(ship.id, shipStrength(entry.design));
      carrierIds.set(entry.group, ship.id);
      carrierPos.set(ship.id, ship.pos);
      const stored = entry.design.combat ?? {
        hullPoints: 100,
        armour: 0,
        shield: 0,
        shieldInterval: 0,
        shieldReload: 0,
        shieldPass: 1,
        speed: 3,
        mounts: [],
      };
      // a design saved before combat carried +0x54 takes it from the design itself
      const combat = { ...stored, shieldReload: stored.shieldReload ?? entry.design.shieldReload ?? 0 };
      const radius = radiusOf(entry.design.sizeIndex, scale);
      ship.radius = radius; // the screen draws the sprite from the same number
      ship.scannerRange = (entry.design.scannerRange ?? 0x200) * scale; // base detection for older designs
      ship.ranges = [...new Set(combat.mounts.map((m) => m.range * scale + radius))].sort((a, b) => a - b); // the screen's range rings
      ships.push({
        ship,
        combat,
        pool: entry.count, // 004aae30 -> 0045bcc0: the group's +0x24 health is the ship record's hit points
        radius,
        reloads: combat.mounts.map(() => 0),
        shieldClock: combat.shieldInterval, // 0045bcc0 copies design +0x50 into the ship's countdown
        order: null,
        speedCap: null,
        typeNo: entry.design.sizeIndex,
        health: entry.design.health,
      });
    }
  }
  return ships;
};

const survivorsOf = (ships: BattleShip[], side: BattleSide): BattleResult["playerSurvivors"] => {
  const byName = new Map<string, number>();
  for (const s of ships) {
    if (s.side === side && s.action !== "destroyed") {
      byName.set(s.name, (byName.get(s.name) ?? 0) + Math.ceil(s.hp));
    }
  }
  return [...byName].map(([name, count]) => ({ name, count }));
};

/** Each ship's health left, in spawn order (= the side list's order, one ship per entry), 0 for a destroyed one. */
const healthOf = (ships: BattleShip[], side: BattleSide): number[] =>
  ships.filter((s) => s.side === side).map((s) => (s.action === "destroyed" ? 0 : Math.ceil(s.hp)));

const shipsIn = (hp: number, health?: number) => Math.ceil(Math.max(0, hp) / Math.max(1, health ?? 1));

/** The after-battle report: each ship's fate and what the sim counted for it. */
const statsOf = (sims: SimShip[], tallies: Map<ShipId, ShipTally>): BattleShipStats[] =>
  sims.map(({ ship, health, typeNo }) => {
    const t = tallies.get(ship.id)!;
    const destroyed = ship.action === "destroyed";
    let fate: BattleShipStats["fate"] = "intact";
    if (destroyed) {
      fate = "destroyed";
    } else if (ship.retreated) {
      fate = "retreated";
    } else if (ship.hp < ship.maxHp) {
      fate = "damaged";
    }
    return {
      id: ship.id,
      side: ship.side,
      race: ship.race,
      name: ship.name,
      hullClass: ship.hullClass,
      typeNo: typeNo ?? 0,
      start: shipsIn(ship.maxHp, health),
      left: destroyed ? 0 : shipsIn(ship.hp, health),
      hull: { start: ship.maxHp, left: destroyed ? 0 : ship.hp },
      fate,
      ...(t.fielded ? {} : { neverLaunched: true }),
      shots: t.shots,
      dealt: t.dealt,
      taken: t.taken,
      kills: t.kills,
      ...(t.killedBy === undefined ? {} : { killedBy: t.killedBy }),
    };
  });

const scatterSpot = (from: Vec2, rng: BattleRng): Vec2 => {
  const angle = ((rng() % 360) * Math.PI) / 180;
  const distance = (rng() % 45) + 15;
  return {
    x: from.x + Math.cos(angle) * distance,
    y: from.y + Math.sin(angle) * distance,
  };
};

export const createBattleSession = (setup: BattleSetup): BattleSession => {
  // One record per stack of both sides, hangar children included, as the native counts them (0045d970).
  const scale = fieldScaleOf(
    [...setup.sides.player, ...setup.sides.enemy].map((e) => ({
      typeNo: e.design.sizeIndex,
      mounts: e.design.combat?.mounts ?? [],
    })),
  );
  const fixed = new Set<ShipId>();
  const strengths = new Map<ShipId, Strength>();
  const simShips = spawnShips(setup.sides, setup.rng, scale, fixed, strengths);
  const attacker = setup.attacker ?? "player";
  placeShips(simShips, attacker, scale, setup.rng, fixed);
  const ships = simShips.map((s) => s.ship);
  const shipById = new Map(ships.map((s) => [s.id, s]));
  const sim = createSim(simShips, setup.rng, scale);
  // An AI that defends has had time to deploy: its carriers start with their hangars empty (00473800 launch).
  if (attacker === "player") {
    for (const s of simShips) {
      if (s.ship.side === "enemy" && s.ship.docked) {
        sim.launch(s);
      }
    }
  }
  let tick = 0;
  let selected: ShipId[] = [];
  let paused = false;
  let deployment = setup.deployment === true;
  /** The player's half of the field, where deployment may put its ships: the attacker's is the left half, the defender's the right (placement.ts bands). */
  const zone = attacker === "player" ? { x0: 0, x1: ARENA.width / 2 } : { x0: ARENA.width / 2, x1: ARENA.width };
  /** A deployment spot: wrapped into the arena, then its x kept inside the player's half (y is free). */
  const inZone = (p: Vec2): Vec2 => {
    const w = wrapPos(p);
    return { ...w, x: Math.min(zone.x1 - 1e-3, Math.max(zone.x0, w.x)) };
  };
  /** Deployment only: pushes the just-placed ships off each other and off the ships already there, so a group sent to one spot does not stack.
   * A moved ship gives way to an unmoved one; two moved ships each give half. Docked fighters follow their carrier. In the fight ships may overlap. */
  const spread = (moved: SimShip[]): void => {
    const live = simShips.filter(
      (s) => s.ship.side === "player" && s.ship.action !== "destroyed" && !s.ship.retreated && !s.ship.docked,
    );
    const free = new Set(moved.filter((s) => !s.ship.docked));
    for (let pass = 0; pass < 60; pass++) {
      let clear = true;
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i],
            b = live[j];
          const fa = free.has(a),
            fb = free.has(b);
          if (!fa && !fb) {
            continue;
          }
          let d = delta(a.ship.pos, b.ship.pos);
          let dist = Math.hypot(d.x, d.y);
          const gap = a.radius + b.radius - dist;
          if (gap <= 0) {
            continue;
          }
          clear = false;
          if (dist < 1e-6) {
            const ang = ((a.ship.id * 7 + b.ship.id * 13) % 360) * (Math.PI / 180); // same spot: a fixed direction per pair
            d = { x: Math.cos(ang), y: Math.sin(ang) };
            dist = 1;
          }
          const ux = d.x / dist,
            uy = d.y / dist;
          const push = fa && fb ? gap / 2 + 0.01 : gap + 0.01;
          const pa = fa ? push : 0;
          const pb = fb ? push : 0;
          a.ship.pos = inZone({ ...a.ship.pos, x: a.ship.pos.x - ux * pa, y: a.ship.pos.y - uy * pa });
          b.ship.pos = inZone({ ...b.ship.pos, x: b.ship.pos.x + ux * pb, y: b.ship.pos.y + uy * pb });
        }
      }
      if (clear) {
        break;
      }
    }
    for (const s of simShips) {
      const c = s.ship.docked && s.ship.carrierId !== null ? shipById.get(s.ship.carrierId) : undefined;
      if (c) {
        s.ship.pos = { ...c.pos };
      }
    }
  };
  const now = setup.now ?? (() => performance.now());
  let ran = 0; // real ms the fight has run
  let homingAt = 0; // `ran` at the last sim.checkHoming
  let damagedAt = 0; // `ran` when damage was last done (debounced to DAMAGE_DEBOUNCE_MS)
  let since: number | null = deployment ? null : now(); // when the clock last started, null while it is stopped
  /** Adds the real time since the last call to `ran` and restarts or stops the clock as the fight now runs or waits. */
  const clock = (): void => {
    const t = now();
    if (since !== null) {
      ran += t - since;
    }
    since = paused || deployment ? null : t;
  };
  const groups: ShipId[][] = Array.from({ length: GROUP_SLOTS }, () => []);
  let result: BattleResult | null = null;
  const races = (side: BattleSide) => [...new Set(ships.filter((s) => s.side === side).map((s) => s.race))];

  const playerRaces = races("player"), enemyRaces = races("enemy");

  const finish = (outcome: BattleResult["outcome"]): void => {
    result = {
      outcome,
      playerSurvivors: survivorsOf(ships, "player"),
      enemySurvivors: survivorsOf(ships, "enemy"),
      playerHealth: healthOf(ships, "player"),
      enemyHealth: healthOf(ships, "enemy"),
      ticks: tick,
      stats: statsOf(simShips, sim.tallies()),
    };
  };
  const view = (): BattleView => ({
    tick,
    arena: { ...ARENA },
    starName: setup.starName,
    ships: simShips.map(({ ship, health, typeNo, order }) => ({
      ...ship,
      moveDelta: order?.kind === "move" ? order.remaining : undefined,
      pos: { ...ship.pos },
      typeNo,
      shipCount: ship.action === "destroyed" ? 0 : shipsIn(ship.hp, health),
    })),
    projectiles: sim.projectiles(),
    effects: sim.effects(),
    fieldScale: scale,
    sides: { player: [...playerRaces], enemy: [...enemyRaces] },
    selected: [...selected],
    groups: groups.map((g) => [...g]),
    paused: paused || deployment,
    deployment,
    deployZone: deployment ? { ...zone } : null,
    canRetreat:
      setup.canRetreat &&
      result === null &&
      simShips.some((s) => s.ship.side === "player" && s.ship.action !== "destroyed" && !s.ship.retreated && canFlee(s)),
    timeLeft: Math.max(0, Math.min(BATTLE_MS - ran, STALEMATE_MS - (ran - damagedAt))),
    result,
  });

  /** The player's living ships among `ids`. */
  const mine = (ids: ShipId[]): SimShip[] => {
    const wanted = new Set(ids);
    return simShips.filter(
      (s) => s.ship.side === "player" && s.ship.action !== "destroyed" && !s.ship.retreated && wanted.has(s.ship.id),
    );
  };
  const playerIds = (pick: (s: SimShip) => boolean): ShipId[] =>
    simShips
      .filter((s) => s.ship.side === "player" && s.ship.action !== "destroyed" && !s.ship.retreated && pick(s))
      .map((s) => s.ship.id);

  /** 00472e00 case 2: a ship with the range to retreat (+0x68c), not a carrier's fighter (+0x684), not already on its way. */
  const canFlee = (s: SimShip): boolean =>
    s.ship.canRetreat === true && s.ship.carrierId === null && s.order?.kind !== "retreat";
  /** Enemy ships can be selected too (to look at them), but a selection is one side: when it would mix the two, only the player's ships stay. */
  const select = (ids: ShipId[], add: boolean): void => {
    const live = (add ? [...new Set([...selected, ...ids])] : ids).filter((id) => {
      const s = shipById.get(id);
      return s !== undefined && s.action !== "destroyed" && !s.retreated;
    });
    const own = live.filter((id) => shipById.get(id)?.side === "player");
    selected = own.length ? own : live;
  };
  const selectKind = (kind: "fighters" | "large" | "all", add: boolean): void =>
    select(
      playerIds(
        (s) => !s.ship.docked && (kind === "all" || (kind === "fighters") === ((s.typeNo ?? 0) < FIRST_LARGE_TYPE)),
      ),
      add,
    );

  /** Gives a ship an order: replacing its orders, or with `push` on top of them (the order it had waits first in its queue). */
  const give = (s: SimShip, order: Exclude<ShipOrder, null>, push: boolean): void => {
    if (push && s.order) {
      // After the detour, approach the old waypoint from the new position.
      if (s.order.kind === "move") {
        delete s.order.remaining;
      }
      s.queue = [s.order, ...(s.queue ?? [])];
    } else if (!push) {
      s.queue = undefined;
    }
    s.order = { ...order };
  };
  const moveOrder = (s: SimShip, point: Vec2, origin?: Vec2): Exclude<ShipOrder, null> => {
    const to = wrapPos(point);
    const remaining = origin && { x: point.x - origin.x, y: point.y - origin.y };
    return { kind: "move", to, vector: remaining ?? delta(s.ship.pos, to), remaining };
  };
  /** During deployment a move places the ship at once; during the fight it is an order. A plain move replaces the ship's orders;
   * `push` puts it on top: the ship goes there first, then carries on with the order it had (and the rest of its queue). */
  const move = ({ ships: ids, to, push = false, origins }: Extract<BattleCommand, { type: "move" }>): void => {
    const group = mine(ids);
    for (const s of group) {
      if (deployment) {
        s.ship.pos = inZone(to);
      } else {
        // Moving the whole group leaves its escorts free to intercept.
        if (s.order?.kind === "escort" && ids.includes(s.order.target)) {
          continue;
        }
        give(s, moveOrder(s, to, origins?.[s.ship.id]), push);
      }
    }
    if (deployment) {
      spread(group);
    }
  };
  const formation = (cmd: Extract<BattleCommand, { type: "formation" }>): void => {
    const group = mine(cmd.ships)
      .filter((s) => !s.ship.docked)
      .sort((a, b) => a.ship.id - b.ship.id);
    if (group.length === 0) {
      return;
    }
    // the mean position the short way round the wrapping field, measured from the first ship
    const first = group[0].ship.pos,
      offs = group.map((s) => delta(first, s.ship.pos));
    const centre = {
      x: first.x + offs.reduce((sum, o) => sum + o.x, 0) / group.length,
      y: first.y + offs.reduce((sum, o) => sum + o.y, 0) / group.length,
    };
    const spacing = (2 * group.reduce((sum, s) => sum + s.radius, 0)) / group.length; // 004773f0: twice the mean ship radius
    const offsets = formationOffsets(cmd.formation, group.length, spacing);
    group.forEach((s, i) => {
      // 004773f0 case 1 (Scatter): each ship goes to a random spot 15..59 units from where it is (00454220).
      const slot =
        cmd.formation === "scatter"
          ? scatterSpot(s.ship.pos, setup.rng)
          : { x: centre.x + offsets[i].x, y: centre.y + offsets[i].y };
      if (deployment) {
        s.ship.pos = inZone(slot);
      } else {
        s.order = moveOrder(s, slot);
        s.queue = undefined;
      }
    });
    if (deployment) {
      spread(group);
    }
  };
  /** Fighters of the given ships: the ships themselves when fighters, the hangar children when carriers. */
  const fightersOf = (ids: ShipId[]): SimShip[] => {
    const wanted = new Set(ids);
    return simShips.filter(
      (s) =>
        s.ship.side === "player" &&
        s.ship.action !== "destroyed" &&
        s.ship.carrierId !== null &&
        (ids.length === 0 || wanted.has(s.ship.id) || wanted.has(s.ship.carrierId)),
    );
  };
  const assignHangar = (fighter: ShipId, carrier: ShipId): void => {
    const f = mine([fighter])[0];
    const c = mine([carrier])[0];
    if (!deployment || !f || !c || f.ship.carrierId === null || c.ship.hullClass !== "carrier") {
      return;
    }
    f.ship.carrierId = c.ship.id;
    if (f.ship.docked) {
      f.ship.pos = { ...c.ship.pos };
    }
  };
  const setOrder = (ids: ShipId[], order: ShipOrder): void => {
    for (const s of mine(ids)) {
      s.order = order && { ...order };
      s.queue = undefined; // a new order replaces the queued ones
    }
  };
  const speedCommand = (ids: ShipId[], matched: boolean): void => {
    const group = mine(ids).filter((s) => !s.ship.docked);
    // a ship that cannot move (a satellite, a platform) does not hold the group still
    const slowest = Math.min(...group.map((s) => shipSpeedOf(s.combat, scale)).filter((v) => v > 0));
    for (const s of group) {
      s.speedCap = matched ? slowest : null;
    }
  };

  /** An order shows at once, paused or not: the ship's order kind and move destination or attack target (the screen's dashed order line) follow its new order
   * without waiting for the next sim step, which sets them the same way (sim act). */
  const showOrders = (): void => {
    for (const s of simShips) {
      if (s.ship.side !== "player" || s.ship.action === "destroyed") {
        continue;
      }
      s.ship.order = s.order?.kind ?? "none";
      if (deployment) {
        continue;
      }
      s.ship.destination = s.order?.kind === "move" ? s.order.to : null;
      s.ship.attackId = s.order?.kind === "attack" ? s.order.target : null;
    }
  };
  const command = (cmd: BattleCommand): void => {
    apply(cmd);
    showOrders();
  };
  const apply = (cmd: BattleCommand): void => {
    if (result !== null) {
      return;
    }
    switch (cmd.type) {
      case "select":
        return select(cmd.ships, false);
      case "selectKind":
        return selectKind(cmd.kind, cmd.add === true);
      case "createGroup":
        if (cmd.slot >= 1 && cmd.slot <= GROUP_SLOTS) {
          groups[cmd.slot - 1] = mine(cmd.ships).map((s) => s.ship.id);
        }
        return;
      case "selectGroup":
        if (cmd.slot >= 1 && cmd.slot <= GROUP_SLOTS) {
          const group = mine(groups[cmd.slot - 1]).map((s) => s.ship.id);
          if (cmd.toggle && group.every((id) => selected.includes(id))) {
            const members = new Set(group);
            select(selected.filter((id) => !members.has(id)), false);
          } else {
            select(group, cmd.toggle === true);
          }
        }
        return;
      case "pause":
        clock();
        paused = cmd.paused;
        clock();
        return;
      case "start":
        clock();
        deployment = false;
        clock();
        return;
      // 00472e00 case 2: each ship that can retreat (+0x68c) and is not a carrier's fighter (+0x684) starts its retreat (0045e760)
      case "retreat":
        if (setup.canRetreat) {
          for (const s of cmd.ships?.length ? mine(cmd.ships) : mine(playerIds(() => true))) {
            if (canFlee(s)) {
              sim.retreat(s);
            }
          }
        }
        return;
      case "move":
        return move(cmd);
      case "continueStraight": {
        const group = mine(cmd.ships).filter((s) => !s.ship.docked);
        const enabled = !group.every((s) => s.ship.continueStraight);
        for (const s of group) {
          s.ship.continueStraight = enabled;
          if (enabled) {
            s.ship.autonomy = "on-command";
          }
        }
        return;
      }
      case "attack":
        for (const s of mine(cmd.ships)) {
          give(s, { kind: "attack", target: cmd.target }, cmd.push === true);
        }
        return;
      case "cancelEscort":
        for (const s of mine(cmd.ships)) {
          if (s.order?.kind === "escort") {
            s.order = null;
            s.ship.targetId = null;
          }
        }
        return;
      // 00472e00 case 3: only small ships (class < 4) escort; the others ignore the command.
      case "escort": {
        const group = mine([...cmd.ships, cmd.target]).filter((s) => !s.ship.docked);
        const guards = group.filter((s) => (s.typeNo ?? 0) < FIRST_LARGE_TYPE);
        const wards = group.filter((s) => (s.typeNo ?? 0) >= FIRST_LARGE_TYPE).map((s) => s.ship.id);
        if (!wards.includes(cmd.target)) {
          return;
        }
        const members = new Set(group.map((s) => s.ship.id));
        guards.forEach((s, i) => give(s, { kind: "escort", target: wards[i % wards.length], wards, members }, false));
        return;
      }
      case "hold":
        return setOrder(cmd.ships, { kind: "hold" });
      // 00472e00 case 6: Wait stops the ship in place (0045e720), drops its target (+0x2c) and switches it to "act on command" (+0x2b = 0);
      // the ship still fires at what is in range
      case "wait":
        setOrder(cmd.ships, { kind: "wait" });
        for (const s of mine(cmd.ships)) {
          s.ship.autonomy = "on-command";
          s.ship.targetId = null;
          s.ship.attackId = null;
        }
        return;
      case "toHangars":
        return setOrder(cmd.ships.length ? fightersOf(cmd.ships).map((s) => s.ship.id) : [], { kind: "toHangars" });
      case "autonomy":
        for (const s of mine(cmd.ships)) {
          s.ship.autonomy = cmd.mode;
          if (cmd.mode === "independent") {
            s.ship.continueStraight = false;
            // Let chooseTarget find the nearest opponent immediately, bypassing its target cache.
            s.order = null;
            s.queue = undefined;
            s.ship.targetId = null;
          }
        }
        return;
      case "missiles":
        for (const s of mine(cmd.ships)) {
          s.ship.missiles = cmd.mode;
        }
        return;
      case "matchSpeed":
        return speedCommand(cmd.ships, true);
      case "normalSpeed":
        return speedCommand(cmd.ships, false);
      case "formation":
        return formation(cmd);
      case "launchFighters":
        for (const s of fightersOf(cmd.ships)) {
          if (s.ship.docked) {
            sim.launch(s);
          }
        }
        return;
      case "assignHangar":
        return assignHangar(cmd.fighter, cmd.carrier);
      case "speed":
        return;
    }
  };
  /** The opponent's retreat AI. 00457d40: an unarmed ship (design +0x7c = 0) that can retreat (+0x68c) starts its retreat at once.
   * 0045deb0, every frame after ODDS_AFTER_TICKS until it fires (then never again in the fight): the two sides' strengths (per ship the design's attack and its defence times the health left)
   * give the player's win chance (00499520); above HOPELESS_ODDS every opponent ship that can retreat and has no player ship within its reach starts its retreat. */
  let oddsWeighed = false;
  let lastOdds: number | null = null; // the last player win chance weighed (per mille), for debug()
  let lastOddsTick: number | null = null;
  const opponentRetreats = (): void => {
    const fleeing = (s: SimShip): boolean =>
      s.ship.side === "enemy" && s.ship.action !== "destroyed" && !s.ship.retreated && !s.ship.docked && canFlee(s);
    for (const s of simShips) {
      if (fleeing(s) && s.combat.mounts.length === 0) {
        sim.retreat(s);
      }
    }
    if (oddsWeighed || tick <= ODDS_AFTER_TICKS) {
      return;
    }
    const sum = { player: { attack: 0.1, defence: 1 }, enemy: { attack: 0.1, defence: 1 } }; // 0045deb0 starts the sums at 0.1 / 1.0
    for (const s of simShips) {
      if (s.ship.action === "destroyed" || s.ship.retreated) {
        continue;
      }
      const st = strengths.get(s.ship.id)!;
      sum[s.ship.side].attack += st.attack;
      sum[s.ship.side].defence += (st.defence * s.ship.hp) / Math.max(1, s.ship.maxHp);
    }
    lastOdds = winProbability(sum.player.attack, sum.player.defence, sum.enemy.attack, sum.enemy.defence);
    lastOddsTick = tick;
    if (lastOdds <= HOPELESS_ODDS) {
      return; // weighed again next frame
    }
    oddsWeighed = true; // 0045deb0 sets DAT_005b440f only when the retreat goes out: it happens once a fight
    for (const s of simShips) {
      if (!fleeing(s)) {
        continue;
      }
      const reach = Math.max(s.radius, ...(s.ship.ranges ?? []));
      const threatened = simShips.some(
        (o) =>
          o.ship.side === "player" &&
          o.ship.action !== "destroyed" &&
          !o.ship.retreated &&
          !o.ship.docked &&
          Math.hypot(delta(s.ship.pos, o.ship.pos).x, delta(s.ship.pos, o.ship.pos).y) <= reach + o.radius,
      );
      if (!threatened) {
        sim.retreat(s);
      }
    }
  };
  // After the result the sim still runs (shots in flight land, explosions play out) for the screen's linger, the result staying as it was;
  // a call that ends the fight stops at its end.
  const step = (ticks: number): BattleView => {
    const over = result !== null;
    clock();
    if (ran - homingAt >= 1000) {
      sim.checkHoming(); // once a real second
      homingAt = ran;
    }
    for (let i = 0; i < ticks && (over || result === null) && !paused && !deployment; i++) {
      tick++;
      sim.step();
      if (over) {
        continue;
      }
      opponentRetreats();
      if (sim.sideAlive("player") === 0) {
        finish(ships.some((s) => s.side === "player" && s.retreated) ? "retreated" : "lost");
      } else if (sim.sideAlive("enemy") === 0) {
        finish("won");
      } else {
        if (sim.sinceDamage() === 0 && ran - damagedAt >= DAMAGE_DEBOUNCE_MS) {
          damagedAt = ran;
        }
        if (ran >= BATTLE_MS || ran - damagedAt >= STALEMATE_MS) {
          finish("retreated");
        } // BATTLE_MS of real time, or STALEMATE_MS of it without damage: both sides disengage
      }
    }
    // a ship destroyed or gone from the field leaves the selection (no brackets or name left over where it was)
    if (
      selected.some(
        (id) => !shipById.get(id) || shipById.get(id)!.action === "destroyed" || shipById.get(id)!.retreated,
      )
    ) {
      select(selected, false);
    }
    const sounds = sim.takeSounds();
    return sounds.length ? { ...view(), sounds } : view();
  };
  return { view, command, step, debug: () => ({ oddsWeighed, lastOdds, lastOddsTick }) };
};
