import { RACES } from "../../../game/engine/races";
import "./FleetPanel.css";
import { Text } from "../../../components/Text/Text";
import { useT } from "../../../i18n/i18n";
import { SHIP_CLASSES, type ShipClass } from "../../../game/ships/hulls";
import type { FleetMark } from "../../../app/state/store";
import type { FleetCard } from "../../../game/engine";

// Fleet details of the star map's right panel, worded as the original (json/lang/en.json entries "{s} fleet." .. "Speed {n}").
// Own fleet: hull class + hit points, a health bar, Model "..", Speed n. Other races' fleets are vague: a greeting, a refusal and one
// line per ship class ("One combat satellite", "Many small ships", ...). The class -> size mapping and the One/Several/Many
// thresholds are from the native FUN_004a1a40; the class -> size category mapping is still a guess (where the native counters are filled is not located).
// the owner is the game's Russian race name (or a demo name); the sentence takes the adjective of the race
const ADJ: Record<string, string> = {
  Humans: "Human",
  Vagals: "Vagal",
  Sharatars: "Sharatar",
  Magellans: "Magellan",
  Erians: "Erian",
  Gavaks: "Gavak",
  ...Object.fromEntries(
    RACES.map((r) => [
      r.name,
      (
        {
          Humans: "Human",
          Vagalars: "Vagalar",
          Sharatars: "Sharatar",
          Magellanians: "Magellanian",
          Erians: "Erian",
          Gavakens: "Gavaken",
          Drils: "Dril",
          Loganes: "Logan",
          Urgans: "Urgan",
        } as Record<string, string>
      )[r.name],
    ]),
  ),
};

// Native thresholds (FUN_004a1a40): [Several from, Many from, A great many from] per size category; Infinity = no such tier.
const TIERS: Record<ShipClass, [number, number, number]> = {
  satellite: [2, 4, Infinity],
  platform: [2, 4, Infinity],
  gigantic: [2, 4, Infinity],
  "very large": [2, 5, 9],
  large: [2, 5, 16],
  small: [2, 15, 80],
};
const ORDER = ["satellite", "platform", "gigantic", "very large", "large", "small"] as const; // native line order
const wordOf = (cls: number) => SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, cls))];

// "One" / "Several" / "Many" / "A great many" key for a count of ships of one size category
export const compositionKey = (cls: number, count: number): string => {
  const w = wordOf(cls),
    [sev, many, great] = TIERS[w];
  let tier = "A great many";
  if (count < sev) {
    tier = "One";
  } else if (count < many) {
    tier = "Several";
  } else if (count < great) {
    tier = "Many";
  }
  const one = tier === "One";
  if (w === "satellite") {
    return `${tier} combat satellite${one ? "" : "s"}`;
  }
  if (w === "platform") {
    return `${tier} battle platform${one ? "" : "s"}`;
  }
  return `${tier} ${w} ship${one ? "" : "s"}`;
};
// the lines of an enemy fleet: ship classes summed per size category, in the native order, empty categories skipped
export const compositionLines = (ships: { class: number; count: number }[]): string[] => {
  const n = new Map<string, number>();
  for (const sh of ships) {
    n.set(wordOf(sh.class), (n.get(wordOf(sh.class)) ?? 0) + sh.count);
  }
  return ORDER.filter((w) => (n.get(w) ?? 0) > 0).map((w) => compositionKey(SHIP_CLASSES.indexOf(w), n.get(w)!));
};

/** Why a fleet in an auto mode (auto-colonization, auto-scouting) stands still, translated; undefined for a fleet in no auto mode or with no reason known. */
export const idleText = (f: Pick<FleetMark, "auto" | "idleReason" | "idleStar">, t: (s: string) => string) =>
  f.auto && f.idleReason ? t(f.idleReason).replace("{star}", t(f.idleStar ?? "")) : undefined;

const OwnCard = ({
  f,
  hp,
  maxHp,
  model,
  speed,
  arrival,
  onStar,
}: {
  f: FleetMark & Pick<FleetCard, "hangar" | "hangarSpace">;
  hp: number;
  maxHp?: number;
  model?: string;
  speed?: number;
  arrival: boolean;
  onStar?: (name: string) => void;
}) => {
  const t = useT();
  const displaySpeed = speed ?? f.designSpeed ?? 0;
  const fuelTank = Math.round(f.fuelTank ?? 0);
  const fuelReserve = Math.round(f.fuelReserve ?? 0);
  let health = 1;
  if (maxHp != null) {
    health = maxHp > 0 ? Math.min(1, Math.max(0, hp / maxHp)) : 0;
  }
  let barClass = "fleetp__bar";
  if (health < 0.3) {
    barClass += " fleetp__bar--critical";
  } else if (health <= 0.7) {
    barClass += " fleetp__bar--damaged";
  }
  const idle = arrival && !f.moving ? idleText(f, t) : undefined;
  // the star the idle reason names is a link to it, split around "{star}"
  const [before, after] = idle && f.idleStar && onStar ? t(f.idleReason!).split("{star}") : [];
  return (
    <div className="fleetp fleetp--own">
      <div className="fleetp__head">
        <Text size={16}>{f.hullClass ? t(f.hullClass) : t("Fleet")}</Text>
        <Text size={16}>
          {hp}
          {maxHp != null && <> / {maxHp}</>}
        </Text>
      </div>
      <div className={barClass}>
        <i style={{ width: `${health * 100}%` }} />
      </div>
      {(model ?? f.model) != null && (
        <Text size={16}>
          {t("Model")} "{t(model ?? f.model ?? "")}"
          {f.shipCount > 1 && !/ x\d+/.test(model ?? f.model ?? "") && <> x{f.shipCount}</>}
        </Text>
      )}
      {displaySpeed > 0 && (
        <Text size={16}>
          {t("Speed")} {displaySpeed}
        </Text>
      )}
      {fuelTank > 0 && (
        <Text size={16}>
          {t("Fuel tank volume")} {fuelTank}
        </Text>
      )}
      {fuelReserve > 0 && (
        <Text size={16}>
          {t("Fuel reserve")} {fuelReserve}
        </Text>
      )}
      {f.hangar && f.hangarSpace && (
        <>
          <Text size={16}>{t("Hangar")} {f.hangarSpace.used}/{f.hangarSpace.capacity}</Text>
          {f.hangar.map(({ project, hullClass, count }) => (
            <Text className="fleetpanel__craft" key={project} size={16}>· {project} ({t(hullClass)}) x{count}</Text>
          ))}
        </>
      )}
      {idle && (
        <Text size={16}>
          {after !== undefined ? (
            <>
              {before}
              <button type="button" className="fleetp__link" onClick={() => onStar!(f.idleStar!)}>
                {t(f.idleStar!)}
              </button>
              {after}
            </>
          ) : (
            idle
          )}
        </Text>
      )}
      {f.colony != null && f.colony.capacity > 0 && (
        <Text size={16}>
          {t("Colony modules")} {f.colony.loaded}/{f.colony.capacity}
        </Text>
      )}
      {f.satellites && (
        <Text size={16}>
          {t("Satellite bays")} {f.satellites.loaded}/{f.satellites.capacity}
        </Text>
      )}
      {f.troops != null && f.troops.capacity > 0 && (
        <Text size={16}>
          {t("Troop modules")} {f.troops.loaded}/{f.troops.capacity}
        </Text>
      )}
      {arrival && f.moving && f.etaSteps != null && (
        <Text size={16}>
          {t("Arrives in")} {f.etaSteps * 3} {t("days")}
        </Text>
      )}
      {arrival && f.moving && f.routeStarIds && f.routeStarIds.length > 1 && f.etaStepsTotal != null && (
        <Text size={16}>
          {t("Whole route")} {f.etaStepsTotal * 3} {t("days")}
        </Text>
      )}
    </div>
  );
};

export const FleetPanel = ({
  f,
  own,
  model,
  speed,
  onStar,
}: {
  f: FleetMark;
  own: boolean;
  model?: string;
  speed?: number;
  /** goes to the star named in the idle reason */
  onStar?: (name: string) => void;
}) => {
  const t = useT();
  if (own) {
    // one card per project (design) name; the arrival lines sit on the first card only
    const cards: Partial<FleetCard>[] = f.cards && f.cards.length > 0 ? f.cards : [{ hp: f.shipCount }];
    return (
      <>
        <div className="fleetp fleetp--title">
          <Text size={16}>
            {t("Fleet")} {f.name}
          </Text>
        </div>
        {cards.map((c, i) => (
          <OwnCard
            key={c.model ?? i}
            f={{ ...f, ...c }}
            hp={c.hp ?? f.shipCount}
            maxHp={c.maxHp}
            model={model}
            speed={speed}
            arrival={i === 0}
            onStar={onStar}
          />
        ))}
      </>
    );
  }
  return (
    <div className="fleetp fleetp--enemy">
      <Text size={16}>{t("{race} fleet.").replace("{race}", t(ADJ[f.owner] ?? f.owner))}</Text>
      <Text size={16}>{t("The fleet does not respond to the request")}</Text>
      {compositionLines(f.ships).map((l) => (
        <Text key={l} size={16}>
          {t(l)}
        </Text>
      ))}
    </div>
  );
};
