// The script host of the engine: the race scripts (rtq.rtq) run by the VM (vm/interp.ts) over the galaxy (scriptbind.ts).
// Statements come in from the AI (ScriptHost.ask); Star / Fleet arguments become handles of the script world.
import { EMPIRE_COUNT } from "../races";
import { type Galaxy } from "./model";
import { FIRST_RACE_SCOPE, raceOfScript } from "../views/dialogView";
import { Handles, makeGalaxyScriptState, type ScriptStateEnv } from "./scriptbind";
import { unansweredScript, type ScriptArg, type ScriptDialog, type ScriptHost } from "./script";
import type { Dipsav } from "../nativeTypes";
import { Interpreter } from "./vm/interp";
import { loadSavedWorld, racesWithRules } from "./vm/loadworld";
import { parseRtqText } from "./vm/rtqtext";
import type { RtqGen } from "./vm/rtqgen";

/** The AI script text of the game (public/script/rtq.rtq, which replaces rtq.gen and rtq.pht); the host that loads the game files installs it once. */
export type ScriptData = { text: string };
let installed: ScriptData | null = null;
export const installScriptData = (data: ScriptData | null): void => {
  installed = data;
};
export const scriptDataInstalled = (): boolean => installed !== null;
/** The installed script parsed once more, for a restore that has to decode its trigger nodes before the engine (and its VM) exists; null without script data. */
export const parseInstalledScript = (): RtqGen | null => (installed ? parseRtqText(installed.text) : null);

/** Order the native new game registers the races with the scripts (king_galaxy.json scriptLog); the order only decides scope creation, not results. */
const REGISTRATION_ORDER = [8, 0, 1, 7, 6, 2, 5, 4, 3];

/**
 * The VM host of a galaxy, or the silent host when no script data is installed (the AI then falls back to its native defaults for unanswered statements).
 * `random` is the browser random source in [0, 1).
 */
export function makeVmScriptHost(
  g: Galaxy,
  env: Omit<ScriptStateEnv, "random"> | undefined,
  random: () => number,
  dialog?: ScriptDialog,
  saved?: Dipsav,
  /** A save of this engine's own world (RT-199): installed instead of the new-game statements / the native world. */
  restored?: { state: Record<string, unknown>; handles: object[]; gen: RtqGen },
): ScriptHost {
  if (!installed) {
    return unansweredScript;
  }
  const handles = new Handles();
  const vm = new Interpreter(
    restored?.gen ?? parseRtqText(installed.text),
    makeGalaxyScriptState(g, env && { ...env, random }, handles),
    random,
    dialog,
  );
  vm.initClasses();
  const cellOf = (a: ScriptArg) => ({
    cell: a.kind,
    value: typeof a.value === "object" ? handles.of(a.value) : a.value,
  });
  // Conversations only open when the player is a party (the first-contact rules branch on the player race, cell 22, SET PLAYER RACE; AI-vs-AI contacts just set the met flag).
  // Without a sync `dialog` the run parks on the conversation until answerDialog (see Interpreter.ask).
  // DELIBERATE RULE (user, not native order): the first line of a conversation marks its speaker as met, so the diplomacy screen already shows the contact while the dialog is open.
  const markSpeakerMet = (): void => {
    const dialog = vm.pendingDialog;
    const speaker = dialog ? raceOfScript(dialog.speaker) : null;
    if (speaker === null || speaker === g.player) {
      return;
    }
    g.races[speaker].knownBy.add(g.player);
    g.races[g.player].knownBy.add(speaker);
  };
  const afterRun = <T>(result: T): T => {
    markSpeakerMet();
    return result;
  };
  const host: ScriptHost = {
    ask: (statement, args = []) => afterRun(vm.ask(statement, args.map(cellOf))),
    tick: (units) => afterRun(vm.advanceTime(units)),
    pendingDialog: () => vm.pendingDialog,
    answerDialog: (choice) => afterRun(vm.answerDialog(choice)),
    debugVm: vm,
    world: { vm, handles },
    talkTo: (race) => afterRun(vm.callByName(race + FIRST_RACE_SCOPE, "MainConv")),
  };
  if (restored) {
    handles.load(restored.handles);
    vm.importState(restored.state);
  } else if (saved) {
    for (const race of racesWithRules(saved)) {
      host.ask(`REGISTER RACE ${race}`);
    }
    loadSavedWorld(vm, saved);
  } else {
    startNewGame(host, g.player);
  }
  return host;
}

/** The statements the native new game sends before the first tick (0044f210's siblings, see king_galaxy.json scriptLog). */
function startNewGame(host: ScriptHost, playerRace: number): void {
  for (const race of REGISTRATION_ORDER) {
    if (race < EMPIRE_COUNT) {
      host.ask(`REGISTER RACE ${race}`);
    }
  }
  host.ask("SET PLAYER RACE", [{ kind: 0, value: playerRace }]);
  host.ask("START NEW LOGANS");
}
