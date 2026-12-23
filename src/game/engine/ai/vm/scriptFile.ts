// Node-side access to the shipped AI script text (public/script/rtq.rtq), for the tests and tools; the browser fetches it (host/scriptData.ts).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const SCRIPT_TEXT_PATH = resolve(__dirname, "../../../../../public/script/rtq.rtq");
export const readScriptText = (): string => readFileSync(SCRIPT_TEXT_PATH, "utf8");
