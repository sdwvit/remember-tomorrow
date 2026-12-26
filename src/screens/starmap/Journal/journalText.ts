import { tr } from "../../../i18n/i18n";
import { raceLabel } from "../../../i18n/raceLabel";

// The text of a journal row in the UI language. The engine posts the finished English line plus its arguments (star / building / race names, tech id);
// the line is rebuilt here from the kind and the arguments. Templates are ui.* entries of json/lang/uk.json keyed by the English line, {0} / {1} = the arguments.
// Kind 0 (research) is built by the Journal from the tech table. An unknown kind or a missing argument shows the engine's line unchanged.
const TEMPLATES: Record<number, string> = {
  3: "Not enough resources to keep the fleet.",
  4: "Fleet destroyed for lack of resources.",
  5: "Building built: {0}",
  6: "Fleet built: {0}",
  7: "Fleet reached its destination: {0}",
  8: "Race destroyed: {0}",
  9: "Planet captured: {0}",
  11: "{0} and {1} formed an alliance",
  12: "Battle at {0}",
};
const WAR_US = "{0} declared war on us!";
const WAR_BETWEEN = "{0} and {1} went to war!";

export const journalText = (
  lang: "en" | "uk",
  t: (s: string) => string,
  e: { kind: number; args: string[]; text: string },
): string => {
  let template;
  if (e.kind === 11 && e.args[2] === "merger") {
    template = "{0} joined {1}";
  } else if (e.kind === 10) {
    if (e.args.length === 1) {
      template = WAR_US;
    } else if (e.args.length === 2) {
      template = WAR_BETWEEN;
    } else {
      template = undefined;
    }
  } else {
    template = TEMPLATES[e.kind];
  }
  if (!template) {
    return e.text;
  }
  const arg = (a: string): string => {
    if (e.kind === 5) {
      return tr(lang, a);
    }
    if (e.kind === 8 || e.kind === 10 || e.kind === 11) {
      return raceLabel(t, a);
    }
    if (e.kind === 7 || e.kind === 9 || e.kind === 12) {
      return t(a); // a star name, translated like the star panel and the battle screen do
    }
    return a;
  };
  if (e.kind !== 3 && e.kind !== 4 && e.args.length === 0) {
    return e.text;
  }
  return t(template).replace(/\{(\d)\}/g, (_, i) => arg(e.args[Number(i)] ?? ""));
};
