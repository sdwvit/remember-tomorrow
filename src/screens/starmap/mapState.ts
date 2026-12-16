import { HOME, type Cam } from "../battle/camera";

// The real star map's camera and selection, kept while the map is not shown (settings preview, the economy screen and back).
// `star` is the starting star the view was centred on: a map that comes back for the same game takes view/sel as they were.
// The host resets it when a game starts, loads or ends, so a new game or a load always starts fresh.
export const mapState: {
  view: Cam;
  sel: number[];
  star: number | null;
  focusFleet: number | null;
  focusStar: number | null;
} = { view: HOME, sel: [], star: null, focusFleet: null, focusStar: null }; // focusFleet: a one-shot request from another screen (spaceport fleet row): the map opens centred on that fleet with it selected
export const resetMapState = () => {
  mapState.view = HOME;
  mapState.sel = [];
  mapState.star = null;
  mapState.focusFleet = null;
  mapState.focusStar = null;
};
