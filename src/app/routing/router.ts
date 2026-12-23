// Client-side routing (History API). The store stays the source of truth: store -> URL via pushState, URL -> store on popstate and at load.
// A game screen with no game (no restored autosave) goes back to "/".
// An open battle is /battle: Back does not leave it (the result must be accepted), and /battle with no battle open is the star map.
import { host } from "../../host/host";
import { game, restored, useGame } from "../state/store";
import { BATTLE_PATH, needsGame, pathFor, routeFor, withBase } from "./routes";

export type RouterDeps = {
  restored: Promise<boolean>;
  hasEngine: () => boolean;
  startScenario: (file: string) => void;
};

const defaults = (): RouterDeps => ({
  restored,
  hasEngine: () => host.hasEngine(),
  startScenario: (file) => game.newGame({ scenario: file, race: "HUMAN", level: "easy" }),
});

// Dev links: ?scenario=TheKingOnAHill.SCN (and the old #starmap=TheKingOnAHill.SCN) start that scenario as Humans on the star map.
const devScenario = (): string | undefined =>
  new URLSearchParams(location.search).get("scenario")?.match(/^[\w.-]+\.scn$/i)?.[0] ??
  /^#starmap=([\w.-]+\.scn)$/i.exec(location.hash)?.[1];

/** Starts syncing the URL with the store. Returns a stop function. Resolves `ready` once the first route is settled. */
export function initRouter(over: Partial<RouterDeps> = {}) {
  const d = { ...defaults(), ...over };
  let applying = false; // true while a URL change is being applied to the store, so it is not pushed back
  let settled = false; // before the autosave is restored the URL is left alone

  const apply = (path: string) => {
    const r = routeFor(path);
    applying = true;
    useGame.setState((g) => ({
      screen: r.screen,
      economyPlanetId: r.screen === "economy" ? (r.planetId ?? null) : g.economyPlanetId,
      settingsOpen: r.settings,
      inGame: g.inGame || (needsGame(r.screen) && d.hasEngine()),
    }));
    applying = false;
  };
  const guard = () => {
    // No game to show: back to the menu, replacing the entry so Back does not bounce.
    const r = routeFor(location.pathname);
    if (needsGame(r.screen) && !d.hasEngine()) {
      history.replaceState(null, "", withBase("/"));
      apply("/");
    } else if (r.battle && !useGame.getState().battle) {
      // a battle is not saved: /battle after a reload, or Forward to a finished one, is the star map
      history.replaceState(null, "", withBase("/starmap"));
    }
  };

  const unsub = useGame.subscribe((g, prev) => {
    if (
      !settled ||
      applying ||
      (g.screen === prev.screen &&
        g.settingsOpen === prev.settingsOpen &&
        g.economyPlanetId === prev.economyPlanetId &&
        !g.battle === !prev.battle)
    ) {
      return;
    }
    const path = pathFor({
      screen: g.screen,
      settings: g.settingsOpen,
      planetId: g.economyPlanetId ?? undefined,
      battle: !!g.battle || undefined,
    });
    if (path !== location.pathname) {
      // a finished battle's entry becomes the screen after it, so Back does not reopen /battle
      if (prev.battle && !g.battle) {
        history.replaceState(null, "", path);
      } else {
        history.pushState(null, "", path);
      }
    }
  });
  const onPop = () => {
    if (!settled) {
      return;
    }
    if (useGame.getState().battle) {
      // Back during a battle stays in it
      if (!routeFor(location.pathname).battle) {
        history.pushState(null, "", withBase(BATTLE_PATH));
      }
      return;
    }
    apply(location.pathname);
    guard();
  };
  addEventListener("popstate", onPop);

  const ready = d.restored
    .catch(() => false)
    .then(() => {
      const scn = devScenario();
      if (scn) {
        history.replaceState(null, "", withBase("/starmap"));
        apply("/starmap");
        settled = true;
        d.startScenario(scn);
      } else {
        apply(location.pathname); // also marks inGame when a restored game is showing
        guard();
        // a legacy "#starmap" hash with a saved game is the same as /starmap
        if (location.hash.startsWith("#starmap") && d.hasEngine()) {
          (history.replaceState(null, "", withBase("/starmap")), apply("/starmap"));
        }
        settled = true;
      }
    });
  return {
    ready,
    stop: () => (unsub(), removeEventListener("popstate", onPop)),
  };
}
