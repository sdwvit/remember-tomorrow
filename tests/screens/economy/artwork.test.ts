import { expect, it } from "vitest";
import buildings from "../../../public/json/economy/buildings.json";
import ships from "../../../public/json/economy/ships.json";
import { BUILDING_SPRITES } from "../../../src/screens/starmap/buildingSprites";
import { checkStrip, pngSize } from "../../helpers/png";

it("has a colony image and turning preview for each building", () => {
  for (const { slug } of BUILDING_SPRITES) {
    const building = buildings.find((b) => b.slug === slug);
    expect(building, slug).toBeDefined();
    pngSize(`economy/buildings/${slug}.png`);
    checkStrip(`economy/buildings/${slug}_spin.png`, building!.spin);
  }
});

it("covers all nine races and eleven hull types with ship previews", () => {
  expect(ships.table).toHaveLength(9 * 11);
  for (const name of new Set(ships.table)) {
    expect(ships.sets).toHaveProperty(name);
    checkStrip(`economy/ships/${name}.png`, ships.sets[name as keyof typeof ships.sets]);
  }
});
