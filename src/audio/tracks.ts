// Which music plays where. The tracks are the game's own game/SONGS/*.LW (decoded by tools/assets/extract_music.py into web/public/audio/music/<key>.ogg).
// The assignment of lists is the USER's (it wins over our reading of the native tables), the rules follow the native song player (Remember.exe 0x004896a0,
// end-of-song callback DAT_005b4544, pump 0x00489560):
//  - every ordinary screen (main menu, star map, tech, constructor, economy, diplomacy list): ONE continuous list ORDINARY_TRACKS = rif11, rif12, rif16, rif18, rif20,
//    random, never the same track twice in a row (the native game-start pick 0x004aa0c0), the next pick starts when a song ends; it goes on across screens.
//  - a battle: BATTLE_TRACKS = rif06, earth, intro2, rif07, rif09, rif21, rif22; ONE random track for the whole battle, looped, never the same as the previous battle's.
//  - an open diplomatic audience: that empire's theme (table RACE_TRACK; native 0x00433320 / 0x00433690, table 0x4e1558), looped; the list goes on afterwards.
//  - game over: "failure" / "victory", looped until a click (native 0x004bf75b / 0x004bf898).
//  - a new song replaces the old at once (0x00489630 stops it first): no crossfade. Gap 5 s: user request, native has none (TRACK_GAP_SECONDS, after a track that
//    ended by itself in the list; not for looped tracks; a mode change plays at once).
// Note: natively rif06..rif21 of BATTLE_TRACKS are the main menu's shuffle (table 0x4defd4, rand among those not yet played, 0x00469c60) and there is no battle music;
// the user calls them the battle list, so that is what they are here.
// The rng is injectable (Math.random by default) so tests are deterministic.
import { RACES } from "../game/engine/races";
import { assetUrl } from "../resources/assetUrl";
export const TRACK_KEYS = [
  "intro2",
  "earth",
  "shara",
  "erian",
  "gavak",
  "magel",
  "vagal",
  "logan",
  "drill",
  "urgan",
  "rif06",
  "rif07",
  "rif09",
  "rif21",
  "rif22",
  "rif11",
  "rif12",
  "rif16",
  "rif18",
  "rif20",
  "victory",
  "failure",
] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];

// rif22 is a user-added track, shipped as .opus (Ogg Opus); the rest are .ogg
const TRACK_EXT: Partial<Record<TrackKey, string>> = { rif22: "opus" };
export const trackUrl = (key: TrackKey): string =>
  assetUrl(`/audio/music/${key}.${TRACK_EXT[key] ?? "ogg"}`);

// race name as the scenarios write it (cp1251 names, store.playerRace) -> its theme; Humans play the Earth theme
export const RACE_TRACK: Record<string, TrackKey> = Object.fromEntries(
  RACES.map((r) => [r.name, r.track]),
);

/** Silence after a list track that ended by itself (user request; native has none). */
export const TRACK_GAP_SECONDS = 5;

// the lists (see the header)
export const ORDINARY_TRACKS: readonly TrackKey[] = [
  "rif11",
  "rif12",
  "rif16",
  "rif18",
  "rif20",
];
export const BATTLE_TRACKS: readonly TrackKey[] = [
  "rif06",
  "earth",
  "intro2",
  "rif07",
  "rif09",
  "rif21",
  "rif22",
];

/** The ordinary list (native 0x004aa0c0): a random track of `keys`, never the same as the one before. Decided one step ahead, so it can be preloaded. */
export const createNoRepeatPick = <K extends string>(
  keys: readonly K[],
  rng: () => number = Math.random,
) => {
  const pick = (not: K | null): K => {
    const from = keys.filter((k) => k !== not);
    return from[Math.min(from.length - 1, Math.floor(rng() * from.length))];
  };
  let now = pick(null),
    next = pick(now);
  return {
    current: () => now,
    upcoming: () => next,
    advance: () => {
      now = next;
      next = pick(now);
    },
  };
};

// game over plays victory or failure
export type GameOver = "victory" | "failure";
export const gameOverTrack = (outcome: GameOver): TrackKey => outcome;

/** A battle's track: random from BATTLE_TRACKS, not `previous` (the last battle's). */
export const pickBattleTrack = (
  previous: TrackKey | null,
  rng: () => number = Math.random,
): TrackKey => {
  const from = BATTLE_TRACKS.filter((k) => k !== previous);
  return from[Math.min(from.length - 1, Math.floor(rng() * from.length))];
};

// 3. a diplomatic audience: the empire's own race music (same table as the player's race), see useMusic(raceTrack(empire)) in Diplomacy.tsx
export const raceTrack = (raceName: string): TrackKey | undefined =>
  RACE_TRACK[raceName];
