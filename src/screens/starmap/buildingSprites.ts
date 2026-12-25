import layout from "./buildingSprites.json";

// The colony camera uses 800×600 hub coordinates. The surface shows its bottom 418 rows.
export const HUB_VIEW_TOP = 182;
export const HUB_VIEW = { w: 800, h: 418 };

export interface BuildingSprite {
  kind: number;
  slug: string;
  x: number;
  y: number;
  w: number;
  h: number;
  order: number; // back to front
}

// Shift the entire colony down half a row without moving the Blender render borders.
export const BUILDING_SPRITES: BuildingSprite[] = layout.sprites.map((sprite) => ({
  ...sprite,
  y: sprite.y + layout.offsetY,
}));
