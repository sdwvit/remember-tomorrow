// monitor.st of a native save slot (decrypted text): the message log of the Monitor window (the event lines the player sees).
// Native reader 00490ea0 (modules/designs/parse_ship_design.c; writer in format_and_log_galaxy_data.c): `count`, then `count` x
// `kind aux "text"` (kind -> DAT_0059f900[i], the handler the line is drawn with, PTR table 004ddc34; aux is read and dropped, the writer always writes 0;
// the text goes into the 100-byte slot DAT_00586900 + i*100 through 004bb3a0), then one number -> DAT_004ddc60 (2147483647 in every save seen).
import { nativeText, Tokens } from "./tokens";

export type MonitorLine = { kind: number; aux: number; text: string }; // text as written: blanks are "_" in the file, kept as is
export type MonitorState = { lines: MonitorLine[]; tail: number };

export function parseMonitor(bytes: Uint8Array): MonitorState {
  const t = new Tokens(nativeText(bytes), "monitor.st");
  const n = t.int();
  const lines: MonitorLine[] = [];
  for (let i = 0; i < n; i++) {
    const kind = t.int(),
      aux = t.int();
    lines.push({ kind, aux, text: t.str() });
  }
  const tail = t.int();
  if (!t.done) {
    throw new Error(`monitor.st: unexpected ${t.peek()} after the last number`);
  }
  return { lines, tail };
}
