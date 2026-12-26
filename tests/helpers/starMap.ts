import { act, fireEvent } from "@testing-library/react";
import { sceneOf, type Scene, type SceneFleet, type SceneStar } from "../../src/screens/starmap/StarMap/mapCanvas";

// The star map draws on one canvas, so tests read the scene it last drew and press at the coordinates of its marks.
// happy-dom has no layout: the viewport sits at (0, 0), so scene pixels are client pixels.

export const mapCanvas = (root: ParentNode = document) => root.querySelector(".starmap__canvas") as HTMLCanvasElement;
export const mapScene = (root: ParentNode = document): Scene => {
  const s = sceneOf(mapCanvas(root));
  if (!s) {
    throw new Error("the star map has not drawn a scene");
  }
  return s;
};
// a star as drawn, by its (translated) name or id; undefined when culled or hidden
export const sceneStar = (key: string | number, root: ParentNode = document): SceneStar | undefined =>
  mapScene(root).stars.find((y) => (typeof key === "number" ? y.id === key : y.label === key));
export const mapStar = (key: string | number, root: ParentNode = document): SceneStar => {
  const y = sceneStar(key, root);
  if (!y) {
    throw new Error(`star ${key} is not drawn`);
  }
  return y;
};
export const sceneFleet = (id: number, root: ParentNode = document): SceneFleet | undefined =>
  mapScene(root).fleets.find((f) => f.id === id);
// the names shown on the map
export const mapLabels = (root: ParentNode = document) =>
  mapScene(root)
    .stars.filter((y) => y.showLabel)
    .map((y) => y.label);

type Opts = { shiftKey?: boolean; pointerType?: string; root?: ParentNode };
const pt = (x: number, y: number, button: number, pointerType = "mouse") => ({
  button,
  clientX: x,
  clientY: y,
  pointerId: 1,
  pointerType,
});
// a click at a point of the canvas: press, release and, for the left button, the click that follows
export const clickAt = (x: number, y: number, button = 0, { pointerType, root, shiftKey }: Opts = {}) => {
  const c = mapCanvas(root);
  const event = { ...pt(x, y, button, pointerType), shiftKey };
  fireEvent.pointerDown(c, event);
  fireEvent.pointerUp(c, event);
  if (button === 0) {
    fireEvent.click(c, event);
  }
};
const at = (target: SceneStar | SceneFleet | string | number, root?: ParentNode) =>
  typeof target === "object" ? target : mapStar(target, root);
export const clickStar = (key: string | number | SceneStar, opts: Opts = {}) => {
  const y = at(key, opts.root);
  clickAt(y.px, y.py, 0, opts);
};
export const rightClickStar = (key: string | number | SceneStar, opts: Opts = {}) => {
  const y = at(key, opts.root);
  clickAt(y.px, y.py, 2, opts);
};
export const dblClickStar = (key: string | number | SceneStar, root?: ParentNode) => {
  const y = at(key, root);
  fireEvent.doubleClick(mapCanvas(root), { clientX: y.px, clientY: y.py });
};
export const clickFleet = (id: number, opts: Opts = {}) => {
  const f = sceneFleet(id, opts.root);
  if (!f) {
    throw new Error(`fleet ${id} is not drawn`);
  }
  clickAt(f.px, f.py, 0, opts);
};
export const hoverAt = (x: number, y: number, root?: ParentNode) =>
  fireEvent.pointerMove(mapCanvas(root), { clientX: x, clientY: y, pointerId: 1 });
export const hoverStar = (key: string | number, root?: ParentNode) => {
  const y = mapStar(key, root);
  hoverAt(y.px, y.py, root);
};
// a picture the canvas waits for: give it a size and fire its load
export const loadImage = (img: HTMLImageElement, w: number, h: number) => {
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: w });
  Object.defineProperty(img, "naturalHeight", { configurable: true, value: h });
  Object.defineProperty(img, "complete", { configurable: true, value: true });
  act(() => {
    img.dispatchEvent(new Event("load"));
  });
};
