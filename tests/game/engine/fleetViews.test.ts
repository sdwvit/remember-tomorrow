import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createFleet } from "../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../src/game/engine/ai/galaxy";
import { fleetViews } from "../../../src/game/engine/fleetViews";
import { parseScenarioFull } from "../../../src/game/scenarios/scenarioFull";
import { makeShipDesign, makeShipGroup } from "../../helpers/ships";

it.each([0, NaN])("shows zero speed for an orbital platform with design speed %s", (speed) => {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
  const platform = makeShipDesign({ name: "Platform", sizeIndex: 10, speed, range: 0 });
  const fleet = createFleet(g, [makeShipGroup(platform, { owner: 1 })], g.stars[0]);
  const view = fleetViews(g).find((f) => f.id === fleet.id);
  expect(view?.designSpeed).toBe(0);
  expect(view?.cards?.[0].designSpeed).toBe(0);
});
