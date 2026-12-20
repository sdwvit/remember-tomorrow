import { useGame } from "../app/store";
import { NATIVE_TEXT } from "./nativeText";
import { customNameUk } from "../game/scenarioNames";
import { assetUrl } from "./assetUrl";

// UI copy lives in public/json/lang/{en,uk}.json: "ui.<English text>" gives the Ukrainian (English is the key itself),
// "say.<key>" a text of the AI script (public/script/rtq.rtq), "outcome.<victory|failure>" the game-over story, in both languages. Missing entries fall back to English.
// main.tsx loads them before the first render (loadLang); tests set them from disk (test/setup.ts).
let en: Record<string, string> = {},
  uk: Record<string, string> = {};
export const setLang = (e: Record<string, string>, u: Record<string, string>) => {
  en = e;
  uk = u;
};
/** Fetches both tables; on a failure the UI stays English (keys) and the script keys show as written. */
export const loadLang = () =>
  Promise.all(["en", "uk"].map((l) => fetch(assetUrl(`/json/lang/${l}.json`)).then((r) => r.json() as Promise<Record<string, string>>)))
    .then(([e, u]) => setLang(e, u))
    .catch((err) => console.error("json/lang not loaded", err));
const get = (t: Record<string, string>, k: string) => (Object.hasOwn(t, k) ? t[k] : undefined);
/** The Ukrainian of an English UI text, undefined when it has none. */
export const ukOf = (s: string) => get(uk, `ui.${s}`);
/** A keyed text ("say.<key>", "outcome.<outcome>") in a language, undefined when the key is unknown. */
export const keyText = (key: string, lang: "en" | "uk") => get(lang === "en" ? en : uk, key);
/** A text of the AI script by its key, undefined when the key is unknown. */
export const dialogText = (key: string, lang: "en" | "uk") => keyText(`say.${key}`, lang);

// A text the engine took from the native game (Russian) is translated from nativeText.ts, in both languages; a key of the AI script uses the say.* entries; the others the ui.* ones (English keys).
export const tr = (lang: "en" | "uk", s: string) => {
  const key = s.trim(),
    native = Object.hasOwn(NATIVE_TEXT, key) ? NATIVE_TEXT[key] : undefined;
  if (native) {
    return native[lang];
  }
  const said = dialogText(key, lang);
  if (said !== undefined) {
    return s.slice(0, s.length - s.trimStart().length) + said + s.slice(s.trimEnd().length);
  } // the script glues pieces: keep their spaces
  return lang === "en" ? s : (ukOf(s) ?? customNameUk(s) ?? s);
};
// Hook: re-renders on a language change. Use t("English text") for every visible string.
export const useT = () => {
  const lang = useGame((g) => g.settings.language);
  return (s: string) => tr(lang, s);
};
