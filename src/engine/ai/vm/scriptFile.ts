// Node-side access to the shipped AI script text (public/script/rtq.rtq), for the tests and tools; the browser fetches it (game/scriptData.ts).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const SCRIPT_TEXT_PATH = fileURLToPath(
  new URL("../../../../public/script/rtq.rtq", import.meta.url),
);
export const readScriptText = (): string =>
  readFileSync(SCRIPT_TEXT_PATH, "utf8");
