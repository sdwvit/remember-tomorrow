// The economy of TheKingOnAHill.SCN as captured from the original game (fixtures/king_start.json: its planets, rng draws and the hash of the
// file) on top of the shared economy data. The oracle the engine tests compare against; production constructs the same thing from the file.
import { economyBase } from "../economy/economyBase";
import type { EconSnapshot } from "../economy/state";
import startJson from "./king_start.json";

export const kingEconomy: EconSnapshot = { ...economyBase, ...(startJson as unknown as Pick<EconSnapshot, "localEmpire" | "planets" | "rngDraws" | "scenarioSha256">) };
