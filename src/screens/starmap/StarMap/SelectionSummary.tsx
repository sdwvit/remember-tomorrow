import { numeral } from "../StarPanel/StarPanel";
import { Text } from "../../../components/Text/Text";
import { game, type FleetMark, type StarSystem } from "../../../app/state/store";
import { BODY_TYPE_NAMES } from "../../../game/ships/hulls";
import { queueText } from "../../../i18n/queueText";
import { compositionLines, idleText } from "../FleetPanel/FleetPanel";

export type PlanetRow = {
  id: number;
  starId: number;
  star: string;
  index: number;
  status: "builds" | "idle" | "none";
  danger: boolean;
};

// Totals of a selected set of stars: what the side panel shows instead of a bare count.
export const summarize = (
  systems: StarSystem[],
  fleets: FleetMark[],
  playerRace: string,
  canSee: (f: FleetMark) => boolean,
) => {
  let planets = 0,
    pop = 0,
    production = 0,
    building = 0,
    idle = 0;
  const rows: PlanetRow[] = [];
  const enemiesAt = new Map<number, number>();
  for (const s of systems) {
    enemiesAt.set(s.id, fleets.filter((f) => f.starId === s.id && f.owner !== playerRace && canSee(f)).length);
  }
  // an unexplored star tells nothing about its planets: they are not counted (nor looked up)
  const explored = systems.filter((s) => s.explored !== false);
  for (const s of explored) {
    // only the player's own planets (the star panel's test); index = the planet's place in the star, its numeral
    (s.planetList ?? []).forEach((pl, index) => {
      if (pl.owner !== playerRace || playerRace === "" || pl.id == null) {
        return;
      }
      const e = s.planetEcon?.find((q) => q.id === pl.id)?.econ;
      let status: PlanetRow["status"] = "none";
      planets++;
      if (e) {
        status = e.orders > 0 ? "builds" : "idle";
        pop += Math.trunc(e.stockTotal);
        production += e.production;
      }
      if (status === "builds") {
        building++;
      } else if (status === "idle") {
        idle++;
      }
      rows.push({ id: pl.id, starId: s.id, star: s.name, index, status, danger: !!enemiesAt.get(s.id) });
    });
  }
  const ids = new Set(systems.map((s) => s.id));
  const own = fleets.filter((f) => f.owner === playerRace && f.starId != null && ids.has(f.starId)).length;
  const enemy = [...enemiesAt.values()].reduce((n, c) => n + c, 0);
  return {
    explored: explored.length,
    planets,
    pop,
    production: Math.round(production),
    building,
    idle,
    own,
    enemy,
    rows,
  };
};

export const SelectionSummary = ({
  systems,
  fleets,
  playerRace,
  canSee,
  onPick,
  t,
}: {
  systems: StarSystem[];
  fleets: FleetMark[];
  playerRace: string;
  canSee: (f: FleetMark) => boolean;
  onPick: (id: number) => void;
  t: (s: string) => string;
}) => {
  const sum = summarize(systems, fleets, playerRace, canSee);
  const line = (label: string, value: string | number, warn = false) => (
    <Text key={label} size={16} className={warn ? "starmap__sum-row is-warn" : "starmap__sum-row"}>
      {t(label)}: {value}
    </Text>
  );
  return (
    <div className="starmap__sum">
      <Text size={16} className="starmap__hint">
        {systems.length} {t("systems selected")}
      </Text>
      {sum.explored < systems.length && line("Unexplored", systems.length - sum.explored)}
      {sum.explored > 0 && (
        <>
          {line("Planets", sum.planets)}
          {line("Population", sum.pop)}
          {line("Production", sum.production)}
          {line("Planets building", sum.building)}
          {line("Planets idle", sum.idle, sum.idle > 0)}
        </>
      )}
      {line("Own fleets", sum.own)}
      {line("Enemy fleets", sum.enemy, sum.enemy > 0)}
      {sum.rows.length > 0 && (
        <div className="starmap__sum-list">
          {sum.rows.map((r) => {
            let detail;
            if (r.danger) {
              detail = <span>{t("Danger")}</span>;
            } else if (r.status === "builds") {
              // the item being built (the top row of the planet's queue), as the star panel names it
              detail = <span className="starmap__sum-build">{queueText(game.planetQueue(r.id)[0], t)}</span>;
            } else {
              detail = <span>{r.status === "idle" ? t("Idle") : ""}</span>;
            }
            return (
              <button
                key={r.id}
                type="button"
                className={`starmap__sum-star${r.danger ? " is-warn" : ""}`}
                onClick={() => onPick(r.starId)}
              >
                <span>{`${t(r.star)}-${numeral(r.index)}`}</span>
                {detail}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

// Totals of a selected set of fleets: the player's own ones are counted, the others only number "Enemy fleets".
export const summarizeFleets = (fleets: FleetMark[], playerRace: string) => {
  const own = fleets.filter((f) => f.owner === playerRace && playerRace !== "");
  const perClass = new Map<number, number>();
  let ships = 0,
    colonyShips = 0,
    troopShips = 0;
  for (const f of own) {
    ships += f.shipCount;
    colonyShips += f.colonyShips ?? 0;
    troopShips += f.troopShips ?? 0;
    for (const h of f.hulls ?? []) {
      perClass.set(h.cls, (perClass.get(h.cls) ?? 0) + h.count);
    }
  }
  // one line per hull class (Fighter, Corvette, ...), smallest first
  const classes = [...perClass]
    .sort((a, b) => a[0] - b[0])
    .map(([cls, count]) => ({ label: BODY_TYPE_NAMES[cls], count }));
  const idle = own.filter((f) => !f.moving && f.starId != null); // idle: sits at a star, not moving
  return {
    own: own.length,
    enemy: fleets.length - own.length,
    ships,
    colonyShips,
    troopShips,
    classes,
    moving: own.filter((f) => f.moving).length,
    idle,
  };
};

// "loaded/capacity" of a fleet's modules, a dash when it has no ship that carries them
const modules = (ships: number | undefined, m: { loaded: number; capacity: number } | undefined) =>
  ships && m ? `${m.loaded}/${m.capacity}` : "-";

export const FleetSummary = ({
  fleets,
  playerRace,
  onPick,
  t,
}: {
  fleets: FleetMark[];
  playerRace: string;
  onPick: (id: number) => void;
  t: (s: string) => string;
}) => {
  const sum = summarizeFleets(fleets, playerRace);
  // the reason column shows only when an idle fleet is in an auto mode
  const reasons = sum.idle.some((f) => f.auto);
  const rowClass = "starmap__sum-fleet";
  // the colonists and troops columns show only when an idle fleet has room for them (not 0/0)
  const colonists = sum.idle.some((f) => (f.colonyShips ?? 0) > 0 && (f.colony?.capacity ?? 0) > 0);
  const troops = sum.idle.some((f) => (f.troopShips ?? 0) > 0 && (f.troops?.capacity ?? 0) > 0);
  const columns = [30, reasons && 30, troops && 18, colonists && 22]
    .filter(Boolean)
    .map((weight) => `minmax(0, ${weight}fr)`)
    .join(" ");
  const line = (label: string, value: string | number, warn = false) => (
    <Text key={label} size={16} className={warn ? "starmap__sum-row is-warn" : "starmap__sum-row"}>
      {t(label)}: {value}
    </Text>
  );
  return (
    <div className="starmap__sum">
      <Text size={16} className="starmap__hint">
        {fleets.length} {t("fleets selected")}
      </Text>
      {sum.own > 0 && line("Own fleets", sum.own)}
      {sum.enemy > 0 && line("Enemy fleets", sum.enemy, true)}
      {sum.own === 0 ? (
        compositionLines(fleets.flatMap((f) => f.ships)).map((key) => (
          <Text key={key} size={16} className="starmap__sum-row">
            {t(key)}
          </Text>
        ))
      ) : (
        <>
          {line("Ships", sum.ships)}
          {line("Colony ships", sum.colonyShips)}
          {line("Troop ships", sum.troopShips)}
          {sum.classes.map((c) => line(c.label, c.count))}
          {line("Fleets moving", sum.moving)}
          {line("Fleets idle", sum.idle.length, sum.idle.length > 0)}
        </>
      )}
      {sum.idle.length > 0 && (
        <div className="starmap__sum-list starmap__sum-fleets" style={{ gridTemplateColumns: columns }}>
          <div className={`${rowClass} starmap__sum-head`}>
            <span>{t("Fleet")}</span>
            {reasons && <span className="starmap__sum-reason">{t("Reason")}</span>}
            {troops && <span>{t("Troops")}</span>}
            {colonists && <span>{t("Colonists")}</span>}
          </div>
          {sum.idle.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`starmap__sum-star ${rowClass}`}
              title={`${t("Fleet")} ${f.name}`}
              onClick={() => onPick(f.id)}
            >
              <span>{f.topDesign ? `${f.topDesign.name} x${f.topDesign.count}` : f.name}</span>
              {reasons && <span className="starmap__sum-reason">{idleText(f, t) ?? ""}</span>}
              {troops && <span>{modules(f.troopShips, f.troops)}</span>}
              {colonists && <span>{modules(f.colonyShips, f.colony)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
