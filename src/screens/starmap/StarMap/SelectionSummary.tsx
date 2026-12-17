import { numeral } from "../StarPanel/StarPanel";
import { Text } from "../../../ui/Text";
import type { FleetMark, StarSystem } from "../../../app/store";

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
  for (const s of systems) {
    // only the player's own planets (the star panel's test); index = the planet's place in the star, its numeral
    (s.planetList ?? []).forEach((pl, index) => {
      if (pl.owner !== playerRace || playerRace === "" || pl.id == null) {
        return;
      }
      const e = s.planetEcon?.find((q) => q.id === pl.id)?.econ;
      const status = !e ? "none" : e.orders > 0 ? "builds" : "idle";
      planets++;
      if (e) {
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
  return { planets, pop, production: Math.round(production), building, idle, own, enemy, rows };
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
      {line("Planets", sum.planets)}
      {line("Population", sum.pop)}
      {line("Production", sum.production)}
      {line("Planets building", sum.building)}
      {line("Planets idle", sum.idle, sum.idle > 0)}
      {line("Own fleets", sum.own)}
      {line("Enemy fleets", sum.enemy, sum.enemy > 0)}
      <div className="starmap__sum-list">
        {sum.rows.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`starmap__sum-star${r.danger ? " is-warn" : ""}`}
            onClick={() => onPick(r.starId)}
          >
            <span>{`${t(r.star)}-${numeral(r.index)}`}</span>
            <span>
              {r.danger ? t("Danger") : r.status === "builds" ? t("Builds") : r.status === "idle" ? t("Idle") : ""}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
