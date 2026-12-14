import { RACES } from "../../../engine/races";
import "./FleetPanel.css";
import { Text } from "../../../ui";
import { useT } from "../../../lib/i18n";
import type { FleetMark } from "../../../app/store";

// Fleet details of the star map's right panel, worded as the original (game/lang/en.tsv lines "{s} fleet." .. "Speed {n}").
// Own fleet: name + ship count, a full bar, Model "..", Speed n. Other races' fleets are vague: a greeting, a refusal and one
// line per ship class ("One combat satellite", "Many small ships", ...). The class -> size mapping and the One/Several/Many
// thresholds are from the native FUN_004a1a40; the class -> size category mapping is still a guess (where the native counters are filled is not located).
const CLASS_WORD = [
  "satellite",
  "platform",
  "small",
  "large",
  "very large",
  "gigantic",
] as const; // by ship class index, clamped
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
      r.nativeName,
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
const TIERS: Record<(typeof CLASS_WORD)[number], [number, number, number]> = {
  satellite: [2, 4, Infinity],
  platform: [2, 4, Infinity],
  gigantic: [2, 4, Infinity],
  "very large": [2, 5, 9],
  large: [2, 5, 16],
  small: [2, 15, 80],
};
const ORDER = [
  "satellite",
  "platform",
  "gigantic",
  "very large",
  "large",
  "small",
] as const; // native line order
const wordOf = (cls: number) =>
  CLASS_WORD[Math.max(0, Math.min(CLASS_WORD.length - 1, cls))];

// "One" / "Several" / "Many" / "A great many" key for a count of ships of one size category
export const compositionKey = (cls: number, count: number): string => {
  const w = wordOf(cls),
    [sev, many, great] = TIERS[w];
  const tier =
    count < sev
      ? "One"
      : count < many
        ? "Several"
        : count < great
          ? "Many"
          : "A great many";
  const one = tier === "One";
  return w === "satellite"
    ? `${tier} combat satellite${one ? "" : "s"}`
    : w === "platform"
      ? `${tier} battle platform${one ? "" : "s"}`
      : `${tier} ${w} ship${one ? "" : "s"}`;
};
// the lines of an enemy fleet: ship classes summed per size category, in the native order, empty categories skipped
export const compositionLines = (
  ships: { class: number; count: number }[],
): string[] => {
  const n = new Map<string, number>();
  for (const sh of ships)
    n.set(wordOf(sh.class), (n.get(wordOf(sh.class)) ?? 0) + sh.count);
  return ORDER.filter((w) => (n.get(w) ?? 0) > 0).map((w) =>
    compositionKey(CLASS_WORD.indexOf(w), n.get(w)!),
  );
};

export const FleetPanel = ({
  f,
  own,
  model,
  speed,
}: {
  f: FleetMark;
  own: boolean;
  model?: string;
  speed?: number;
}) => {
  const t = useT();
  if (own)
    return (
      <div className="fleetp fleetp--own">
        <div className="fleetp__head">
          <Text size={16}>{f.name || t("Fleet")}</Text>
          <Text size={16}>{f.shipCount}</Text>
        </div>
        <div className="fleetp__bar">
          <i />
        </div>
        {model != null && (
          <Text size={16}>
            {t("Model")} "{model}"
          </Text>
        )}
        {speed != null && (
          <Text size={16}>
            {t("Speed")} {speed}
          </Text>
        )}
        {f.speed != null && speed == null && (
          <Text size={16}>
            {t("Speed")} {Math.round(f.speed * 10) / 10}
          </Text>
        )}
        {f.range != null && (
          <Text size={16}>
            {t("Range")} {Math.round(f.range * 10) / 10}
          </Text>
        )}
        {f.moving && f.etaSteps != null && (
          <Text size={16}>
            {t("Arrives in")} {f.etaSteps * 3} {t("days")}
          </Text>
        )}
        {f.moving &&
          f.routeStarIds &&
          f.routeStarIds.length > 1 &&
          f.etaStepsTotal != null && (
            <Text size={16}>
              {t("Whole route")} {f.etaStepsTotal * 3} {t("days")}
            </Text>
          )}
      </div>
    );
  return (
    <div className="fleetp fleetp--enemy">
      <Text size={16}>
        {t("{race} fleet.").replace("{race}", t(ADJ[f.owner] ?? f.owner))}
      </Text>
      <Text size={16}>{t("The fleet does not respond to the request")}</Text>
      {compositionLines(f.ships).map((l) => (
        <Text key={l} size={16}>
          {t(l)}
        </Text>
      ))}
    </div>
  );
};
