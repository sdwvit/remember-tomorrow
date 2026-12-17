import { NATIVE_TEXT } from "./nativeText";
import { LACKING, MONTHS_SUFFIX, SHIP } from "../engine/nativeWords";

/** Native queue row text ("<name> <N>мес.", "Корабль <design> <N>мес.", "<name> (не хватает ресурсов)"): the project name, the word for months and the note are translated. */
export const queueText = (label: string, t: (s: string) => string): string => {
  const name = Object.keys(NATIVE_TEXT)
    .filter((k) => label.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  if (label.startsWith(SHIP + " ")) {
    // a ship order: the design name after "Корабль" is translated too
    const m = label.slice(SHIP.length + 1).match(/^(.*?)(\s*\d*мес\.|\s*\(не хватает ресурсов\))?$/);
    if (m) {
      label = `${SHIP} ${t(m[1])}${m[2] ?? ""}`;
    }
  }
  return (name ? t(name) + label.slice(name.length) : label)
    .replace(MONTHS_SUFFIX, t("mo."))
    .replace(LACKING.trim(), t("(not enough resources)"));
};
