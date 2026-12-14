import { assetUrl } from "../lib/assetUrl";
// THE race table: one row per native empire slot (exe table 0x4dda20, the order of the [Relations] section and of every
// per-empire native array). Nothing else in the web code may declare race names, photos, colours or the empire count;
// import from here. `code` is the asset code (public/ui/races/<CODE>.*, public/diplomacy/<CODE>.webm) and the menu race id.
export type RaceCode =
  | "SHARA"
  | "ERIAN"
  | "DRIL"
  | "GAVAK"
  | "LOGAN"
  | "MAGEL"
  | "HUMAN"
  | "VAGAL"
  | "URGAN";

export interface Race {
  readonly slot: number;
  readonly nativeName: string; // identifier scenario and save files write (cp1251 text); never shown to the player
  readonly name: string; // i18n key (shown only through t() / the D table, which carries the translations)
  readonly code: RaceCode;
  readonly photo: string;
  readonly track:
    | "shara"
    | "erian"
    | "drill"
    | "gavak"
    | "logan"
    | "magel"
    | "earth"
    | "vagal"
    | "urgan"; // diplomacy theme (0x4e1558)
  readonly color: string; // map owner colour
  readonly playable: boolean; // offered by the scenario menu ("allow" lines)
}

const row = (
  slot: number,
  nativeName: string,
  name: string,
  code: RaceCode,
  ext: string,
  track: Race["track"],
  color: string,
  playable: boolean,
): Race => ({
  slot,
  nativeName,
  name,
  code,
  photo: assetUrl(`/ui/races/${code}.${ext}`),
  track,
  color,
  playable,
});

export const RACES: readonly Race[] = [
  row(0, "Шаратары", "Sharatars", "SHARA", "jpg", "shara", "#ff6a6a", true),
  row(1, "Эрианцы", "Erians", "ERIAN", "jpg", "erian", "#6ab0ff", true),
  row(2, "Дрилы", "Drils", "DRIL", "jpg", "drill", "#c58bff", false),
  row(3, "Гавакены", "Gavakens", "GAVAK", "jpg", "gavak", "#ffd24a", true),
  row(4, "Логане", "Loganes", "LOGAN", "jpg", "logan", "#ff9a4a", false),
  row(5, "Магеланцы", "Magellanians", "MAGEL", "png", "magel", "#5ee0d0", true),
  row(6, "Чуловеки", "Humans", "HUMAN", "jpg", "earth", "#7dff7d", true),
  row(7, "Вагалары", "Vagalars", "VAGAL", "jpg", "vagal", "#ff7ad9", true),
  row(8, "Урганы", "Urgans", "URGAN", "jpg", "urgan", "#b0e060", false),
];

/** Number of native empire slots (DAT_00608c80 rows, per-empire arrays). */
export const EMPIRE_COUNT = RACES.length;
/** Native names in slot order. */
export const EMPIRE_RACES: readonly string[] = RACES.map((r) => r.nativeName);

export const raceByNativeName = (nativeName: string): Race | undefined =>
  RACES.find((r) => r.nativeName === nativeName);
export const raceByCode = (code: string): Race | undefined =>
  RACES.find((r) => r.code === code);
/** Native slot of a scenario race name, -1 when it names no empire (e.g. the neutral owner). */
export const slotOfNativeName = (nativeName: string): number =>
  EMPIRE_RACES.indexOf(nativeName);
