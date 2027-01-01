import { readdirSync } from "node:fs";
import { resolve } from "node:path";

export const cellFiles = (publicDir = "public") =>
  readdirSync(resolve(publicDir, "json/design/cellinfo")).filter((file) => file.endsWith(".json")).sort();
