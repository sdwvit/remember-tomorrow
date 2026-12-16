import { NATIVE_TEXT } from "./nativeText";
import { LACKING, MONTHS_SUFFIX } from "../engine/nativeWords";

/** Native queue row text ("<name> <N>мес.", "Корабль <design> <N>мес.", "<name> (не хватает ресурсов)"): the project name, the word for months and the note are translated. */
export const queueText = (label: string, t: (s: string) => string): string => {
  const name = Object.keys(NATIVE_TEXT)
    .filter((k) => label.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return (name ? t(name) + label.slice(name.length) : label)
    .replace(MONTHS_SUFFIX, t("mo."))
    .replace(LACKING.trim(), t("(not enough resources)"));
};
