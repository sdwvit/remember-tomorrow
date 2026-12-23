import type { QueueRow } from "../game/engine/economy/projects";

/** A build-queue row as the native list words it: "<name> <N>mo.", "Ship <design> <N>mo." or "<name> (not enough resources)", translated. */
export const queueText = (row: QueueRow | undefined, t: (s: string) => string): string => {
  if (!row) {
    return "";
  }
  const name = row.ship ? `${t("Ship")} ${t(row.name)}` : t(row.name);
  if (row.paused) {
    return `${name} ${t("(paused: enemy at star)")}`;
  }
  return row.lacking ? `${name} ${t("(not enough resources)")}` : `${name} ${row.monthsLeft ?? 0}${t("mo.")}`;
};
