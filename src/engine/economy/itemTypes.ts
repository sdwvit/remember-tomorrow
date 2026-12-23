// Item types of a planet's queue: below PROJECT_ORDER_TYPE a built building (type = building kind); from there on an order in progress.
export const LABORATORY_KIND = 6;
export const ACADEMY_KIND = 10;
/** A project order is PROJECT_ORDER_TYPE + building kind (native 0x6f). */
export const PROJECT_ORDER_TYPE = 0x6f;
/** A ship order is body id + SHIP_ORDER_TYPE. */
export const SHIP_ORDER_TYPE = 1000;

/** Any order in progress (native tests `type > 0x6e`): a project order or a ship order. */
export const isOrderType = (type: number): boolean =>
  type >= PROJECT_ORDER_TYPE;
export const isShipOrderType = (type: number): boolean =>
  type >= SHIP_ORDER_TYPE;
export const isProjectOrderType = (type: number): boolean =>
  type >= PROJECT_ORDER_TYPE && type < SHIP_ORDER_TYPE;
