// URL <-> screen mapping. Pure (no store import) so store.ts can read the initial screen from the address.
export type ScreenName = "menu" | "starmap" | "design" | "diplomacy" | "economy" | "tech";

const PATH: Record<ScreenName, string> = {
  menu: "/",
  starmap: "/starmap",
  design: "/design",
  diplomacy: "/diplomacy",
  economy: "/economy",
  tech: "/tech",
};
/** The sub-path the site is served from ("" at the root, "/repo" on GitHub Pages): Vite's `base` without the trailing slash. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
/** A route path as it appears in the address bar. */
export const withBase = (path: string): string => (path === "/" ? `${BASE}/` : BASE + path);
const withoutBase = (path: string): string =>
  BASE && (path === BASE || path.startsWith(`${BASE}/`)) ? path.slice(BASE.length) || "/" : path;
const BY_PATH = new Map(Object.entries(PATH).map(([s, p]) => [p, s as ScreenName]));
export const SETTINGS_PATH = "/settings"; // the menu with the settings overlay open
export const BATTLE_PATH = "/battle"; // an open tactical battle over the star map

// /economy/<planetId> is the economy screen of one planet (planetId only on the economy screen)
// /battle is the battle screen, which covers the star map; battle is set only there
export type Route = {
  screen: ScreenName;
  settings: boolean;
  planetId?: number;
  battle?: boolean;
};

const rawPathFor = (r: Route): string => {
  if (r.battle) {
    return BATTLE_PATH;
  }
  if (r.screen === "menu" && r.settings) {
    return SETTINGS_PATH;
  }
  if (r.screen === "economy" && r.planetId != null) {
    return `${PATH.economy}/${r.planetId}`;
  }
  return PATH[r.screen];
};
export const pathFor = (r: Route): string => withBase(rawPathFor(r));

/** Unknown paths fall back to the menu. A trailing slash is ignored. */
export const routeFor = (pathname: string | undefined): Route => {
  const p = withoutBase((pathname ?? "/").replace(/\/+$/, "") || "/");
  if (p === SETTINGS_PATH) {
    return { screen: "menu", settings: true };
  }
  if (p === BATTLE_PATH) {
    return { screen: "starmap", settings: false, battle: true };
  }
  const pl = /^\/economy\/(\d+)$/.exec(p);
  if (pl) {
    return { screen: "economy", settings: false, planetId: Number(pl[1]) };
  }
  return { screen: BY_PATH.get(p) ?? "menu", settings: false };
};

/** Screens that need a running game (anything but the menu). */
export const needsGame = (s: ScreenName) => s !== "menu";
