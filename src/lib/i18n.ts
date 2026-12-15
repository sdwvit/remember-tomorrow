import { useGame } from "../app/store";
import { NATIVE_TEXT } from "./nativeText";
import { D, DIALOG_TEXT } from "./dataText";
import { customNameUk } from "../game/scenarioNames";

// A text the engine took from the native game (Russian) is translated from nativeText.ts, in both languages; a key of the AI script uses DIALOG_TEXT; the others use D (English keys).
export { D };
export const tr = (lang: "en" | "uk", s: string) => {
  const key = s.trim(),
    native = Object.hasOwn(NATIVE_TEXT, key) ? NATIVE_TEXT[key] : undefined;
  if (native) {
    return native[lang];
  }
  const said = Object.hasOwn(DIALOG_TEXT, key) ? DIALOG_TEXT[key] : undefined;
  if (said) {
    return s.slice(0, s.length - s.trimStart().length) + said[lang] + s.slice(s.trimEnd().length);
  } // the script glues pieces: keep their spaces
  return lang === "en" ? s : (D[s]?.uk ?? customNameUk(s) ?? s);
};
// Hook: re-renders on a language change. Use t("English text") for every visible string.
export const useT = () => {
  const lang = useGame((g) => g.settings.language);
  return (s: string) => tr(lang, s);
};
