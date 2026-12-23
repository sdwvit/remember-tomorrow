// Native placement of the building sprites on the economy hub (FUN_00428290): fixed per building type, top-left in 800x600 hub coordinates
// (tools/assets/web_buildings.py writes the same table to buildings.json). The planet view is the lower 418 rows of the hub (HUB_VIEW_TOP).
// order = native draw order, back to front. Kind 11 is the native "extra" group without a menu name.
export const HUB_VIEW_TOP = 182;
export const HUB_VIEW = { w: 800, h: 418 };
export const BUILDING_SPRITES: {
  kind: number;
  slug: string;
  x: number;
  y: number;
  w: number;
  h: number;
  order: number;
}[] = [
  { kind: 0, slug: "riidium", x: 96, y: 406, w: 131, h: 101, order: 1 },
  { kind: 1, slug: "plutonium", x: 186, y: 460, w: 134, h: 102, order: 6 },
  { kind: 2, slug: "iron", x: 59, y: 455, w: 149, h: 106, order: 7 },
  { kind: 3, slug: "organic", x: 192, y: 389, w: 137, h: 123, order: 2 },
  { kind: 4, slug: "transfer", x: 525, y: 460, w: 164, h: 102, order: 8 },
  { kind: 5, slug: "spaceport", x: 402, y: 405, w: 134, h: 105, order: 3 },
  { kind: 6, slug: "laboratory", x: 500, y: 393, w: 146, h: 114, order: 4 },
  { kind: 7, slug: "agrarian", x: 415, y: 474, w: 149, h: 82, order: 9 },
  { kind: 8, slug: "factory", x: 308, y: 468, w: 128, h: 93, order: 10 },
  { kind: 9, slug: "orbital", x: 360, y: 190, w: 64, h: 48, order: 11 },
  { kind: 10, slug: "academy", x: 404, y: 381, w: 118, h: 84, order: 12 },
  { kind: 11, slug: "extra", x: 315, y: 411, w: 113, h: 94, order: 5 },
];
