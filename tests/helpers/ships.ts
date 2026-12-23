import { GroupKind, GroupState, type ShipDesign, type ShipGroup } from "../../src/game/engine/ai/model";

/** A complete synthetic design. Override the fields that matter to the test; optional stats are left unset. */
export const makeShipDesign = (overrides: Partial<ShipDesign> = {}): ShipDesign => ({
  id: 1,
  name: "Test ship",
  health: 10,
  shipClass: 2,
  sizeIndex: 0,
  invasionModules: 0,
  attack: 1,
  defence: 1,
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  ...overrides,
});

/** A free, full-health ship with no cargo or children. Set count explicitly for damaged ships or fighter stacks. */
export const makeShipGroup = (design: ShipDesign, overrides: Partial<Omit<ShipGroup, "design">> = {}): ShipGroup => ({
  kind: GroupKind.Fighter,
  state: GroupState.Free,
  target: null,
  design,
  count: design.health,
  modules: 0,
  loaded: 0,
  children: [],
  ...overrides,
});
