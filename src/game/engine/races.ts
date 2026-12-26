import { assetUrl } from "../../resources/assetUrl";
// THE race table: one row per native empire slot (exe table 0x4dda20, the order of the [Relations] section and of every
// per-empire native array). Nothing else in the web code may declare race names, photos, colours or the empire count;
// import from here. `code` is the asset code (public/ui/common/races/<CODE>.*, public/diplomacy/<CODE>.webm) and the menu race id.
export type RaceCode = "SHARA" | "ERIAN" | "DRIL" | "GAVAK" | "LOGAN" | "MAGEL" | "HUMAN" | "VAGAL" | "URGAN";

export interface Race {
  readonly slot: number;
  readonly name: string; // the race word scenarios and saves write ("Sharatars"); also the i18n key (shown through t() / the ui.* entries of json/lang/uk.json)
  readonly code: RaceCode;
  readonly photo: string;
  readonly track: "shara" | "erian" | "drill" | "gavak" | "logan" | "magel" | "earth" | "vagal" | "urgan"; // diplomacy theme (0x4e1558)
  readonly color: string; // map owner colour
  readonly playable: boolean; // offered by the scenario menu ("allow" lines)
}

const row = (
  slot: number,
  name: string,
  code: RaceCode,
  ext: string,
  track: Race["track"],
  color: string,
  playable: boolean,
): Race => ({
  slot,
  name,
  code,
  photo: assetUrl(`/ui/common/races/${code}.${ext}`),
  track,
  color,
  playable,
});

export const RACES: readonly Race[] = [
  row(0, "Sharatars", "SHARA", "jpg", "shara", "#b70000", true),
  row(1, "Erians", "ERIAN", "jpg", "erian", "#30C7C7", true),
  row(2, "Drils", "DRIL", "jpg", "drill", "#B4905C", false),
  row(3, "Gavakens", "GAVAK", "jpg", "gavak", "#C86000", true),
  row(4, "Loganes", "LOGAN", "jpg", "logan", "#A08C28", false),
  row(5, "Magellanians", "MAGEL", "png", "magel", "#00C700", true),
  row(6, "Humans", "HUMAN", "jpg", "earth", "#6464B0", true),
  row(7, "Vagalars", "VAGAL", "jpg", "vagal", "#C49080", true),
  row(8, "Urgans", "URGAN", "jpg", "urgan", "#7000C8", false),
];

/** Number of native empire slots (DAT_00608c80 rows, per-empire arrays). */
export const EMPIRE_COUNT = RACES.length;
/** Race names in slot order. */
export const EMPIRE_RACES: readonly string[] = RACES.map((r) => r.name);

export const raceByName = (name: string): Race | undefined => RACES.find((r) => r.name === name);

/** Slot of a scenario race name, -1 when it names no empire (e.g. the neutral owner). */
export const slotOfName = (name: string): number => EMPIRE_RACES.indexOf(name);

const personalities = {
  Diplomatic: 10,
  Mercantile: 5,
  Pragmatic: 0,
  Militaristic: -10,
  Xenophobic: -20,
  "Fanatically independent": -30,
};
const personality: Record<RaceCode, keyof typeof personalities> = {
  SHARA: "Militaristic",
  ERIAN: "Diplomatic",
  DRIL: "Militaristic",
  GAVAK: "Mercantile",
  LOGAN: "Fanatically independent",
  MAGEL: "Diplomatic",
  HUMAN: "Pragmatic",
  VAGAL: "Pragmatic",
  URGAN: "Xenophobic",
};

export function racePersonality(code: RaceCode) {
  const name = personality[code];
  return { name, modifier: personalities[name] };
}
