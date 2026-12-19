// Test helper: the native saves keep the AI's designs without their engines and tanks (only the turrets are listed), so under "the tanks set the range" their ships
// cannot fly. Tests that need the save's AI to travel as it did natively give those designs the tanks their stored range implies, with full tanks.
import type { Design } from "../../game/designs";
import type { Galaxy, ShipDesign, ShipGroup } from "../ai/model";

export const fillNativeTanks = (g: Galaxy, designs: readonly Design[]): void => {
  const stored = new Map(designs.map((d) => [d.body[0], d.tail.w2c]));
  const fill = (d: ShipDesign | null): boolean => {
    const r = d === null ? 0 : (stored.get(d.id) ?? 0);
    if (d !== null && (d.range ?? 0) === 0 && r > 0) {
      d.range = r;
    }
    return d !== null && d.range === r && r > 0;
  };
  g.designs.forEach(fill);
  const groups = (l: readonly ShipGroup[]): void =>
    l.forEach((grp) => {
      if (fill(grp.design)) {
        grp.range = grp.design.range;
      }
      groups(grp.children);
    });
  g.fleets.forEach((f) => groups(f.groups));
};
