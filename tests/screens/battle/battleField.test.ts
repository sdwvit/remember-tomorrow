import { hpBarLayout, livePings, pingOf, PING_MS, strength, strengthBars } from "../../../src/screens/battle/battleField";
import { bodyOf, radiusOf, setFor } from "../../../src/screens/battle/hullSprites";
import { describe, expect, it } from "vitest";
import {
  radarView,
  drawField,
  drawMinimap,
  minimapToWorld,
  minimapScale,
  homeCam,
  orderForClick,
  orderForArmedClick,
  rightClick,
  projection,
  shipAt,
  shipsInBox,
  toScreen,
  toWorld,
  zoomCam,
  frameFor,
  nextSpriteScale,
  spriteScale,
  stepCam,
  SPRITE_S_MAX,
} from "../../../src/screens/battle/battleField";
import { stubBattle } from "../../helpers/stubBattle";
import type { BattleView } from "../../../src/game/engine/battle/types";

const view = (): BattleView => stubBattle().view();
const pr = (v: BattleView, w = 1000, h = 600) => projection(homeCam(v.arena), w, h, v.arena);

it("shows small enemies only within a live friendly scanner, including across the seam", () => {
  const v = view();
  const [first, scout, shuttle, large] = v.ships;
  first.scannerRange = 20;
  scout.scannerRange = 100;
  scout.pos = { x: 0, y: 200 };
  shuttle.typeNo = 3;
  v.selected = [shuttle.id];
  expect(radarView(v).ships).toContain(shuttle);
  scout.pos.x = 1;
  expect(radarView(v).ships).toEqual([first, scout, large]);
  expect(radarView(v).selected).toEqual([]);
  scout.pos.x = 0;
  scout.docked = true;
  expect(radarView(v).ships).not.toContain(shuttle);
});

describe("battle field camera and picking (the star map camera)", () => {
  it("world -> screen -> world round-trips, and zoom keeps the point under the cursor", () => {
    const v = view(),
      p = pr(v);
    const q = toScreen(p, 300, 250);
    const w = toWorld(p, q.sx, q.sy)!;
    expect(w.x).toBeCloseTo(300, 6);
    expect(w.y).toBeCloseTo(250, 6);
    const cam = zoomCam(p, 1.15 ** 3, 700, 120);
    const p2 = projection(cam, 1000, 600, v.arena);
    const before = toWorld(p, 700, 120)!,
      after = toWorld(p2, 700, 120)!;
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(p2.scale).toBeGreaterThan(p.scale);
    expect(zoomCam(projection({ ...homeCam(v.arena), zoom: 6 }, 1000, 600, v.arena), 2, 500, 300).zoom).toBe(6); // the star map's limit
  });

  it("the default zoom starts the camera closer, centred on the arena, no farther than the zoom limit", () => {
    const v = view();
    const near = homeCam(v.arena, 2);
    expect(near.zoom).toBe(2);
    expect(near.cx).toBe(v.arena.width / 2);
    expect(projection(near, 1000, 600, v.arena).scale).toBeCloseTo(2 * pr(v).scale, 9);
    expect(homeCam(v.arena, 0.1).zoom).toBe(0.5);
    expect(homeCam(v.arena).zoom).toBe(1);
  });

  it("zoom steps are whole, as the ship designer: S 1, 2, ... 8 up, 1/2, 1/3, ... down; any S snaps onto the ladder", () => {
    expect(nextSpriteScale(1, 1)).toBe(2);
    expect(nextSpriteScale(7, 1)).toBe(8);
    expect(nextSpriteScale(8, 1)).toBe(8);
    expect(nextSpriteScale(2.5, 1)).toBe(3);
    expect(nextSpriteScale(2.5, -1)).toBe(2);
    expect(nextSpriteScale(1, -1)).toBe(0.5);
    expect(nextSpriteScale(0.5, -1)).toBeCloseTo(1 / 3, 9);
    expect(nextSpriteScale(0.3, 1)).toBeCloseTo(1 / 3, 9);
    expect(nextSpriteScale(0.3, -1)).toBe(0.25);
    expect(nextSpriteScale(0.6, 1)).toBe(1);
  });

  it("zooming in reaches the fighter at its native size (S = 1: its 64 px frame on 64 device px) and stops at S = 8", () => {
    const v = view(),
      fs = 1 / 64,
      dpr = 1;
    let p = pr(v);
    const seen: number[] = [];
    for (let i = 0; i < 80; i++) {
      p = projection(stepCam(p, fs, dpr, 1, 500, 300), 1000, 600, v.arena);
      seen.push(spriteScale(p, fs, dpr));
    }
    expect(seen.some((s) => Math.abs(s - 1) < 1e-9)).toBe(true);
    expect(seen.at(-1)).toBeCloseTo(SPRITE_S_MAX, 9);
    for (const s of seen.filter((x) => x >= 1)) {
      expect(Math.abs(s - Math.round(s))).toBeLessThan(1e-9);
    }
    // and back out by whole divisions until the far limit
    p = projection(stepCam(p, fs, dpr, -1, 500, 300), 1000, 600, v.arena);
    expect(spriteScale(p, fs, dpr)).toBeCloseTo(SPRITE_S_MAX - 1, 9);
  });

  it("clicks: ships on either side are selected (shift toggles), empty space clears the selection (shift keeps it), nothing without a selection", () => {
    const v = view(),
      p = pr(v);
    const at = (x: number, y: number) => {
      const q = toScreen(p, x, y);
      return [q.sx, q.sy] as const;
    };
    expect(orderForClick(v, p, ...at(100, 200), false)).toEqual({
      type: "select",
      ships: [1],
    });
    expect(orderForClick({ ...v, selected: [2] }, p, ...at(100, 200), true)).toEqual({ type: "select", ships: [2, 1] });
    expect(orderForClick({ ...v, selected: [2, 1] }, p, ...at(100, 200), true)).toEqual({ type: "select", ships: [2] });
    expect(orderForClick({ ...v, selected: [1] }, p, ...at(100, 200), true)).toEqual({ type: "select", ships: [] });
    expect(orderForClick({ ...v, selected: [1] }, p, ...at(900, 400), false)).toEqual({
      type: "select",
      ships: [4],
    });
    expect(orderForClick({ ...v, selected: [1] }, p, ...at(500, 100), false)).toEqual({ type: "select", ships: [] });
    expect(orderForClick({ ...v, selected: [1] }, p, ...at(500, 100), true)).toBeNull();
    expect(orderForClick(v, p, ...at(500, 100), false)).toBeNull();
    expect(orderForClick({ ...v, selected: [1] }, p, ...at(900, 200), true)).toEqual({
      type: "select",
      ships: [1, 3],
    });
  });

  it("selects enemies from an empty, enemy-only or mixed selection", () => {
    const v = view(),
      p = pr(v);
    const at = (x: number, y: number) => {
      const q = toScreen(p, x, y);
      return [q.sx, q.sy] as const;
    };
    expect(orderForClick(v, p, ...at(900, 200), false)).toEqual({ type: "select", ships: [3] });
    expect(orderForClick({ ...v, selected: [3] }, p, ...at(900, 400), true)).toEqual({ type: "select", ships: [3, 4] });
    expect(orderForClick({ ...v, selected: [3] }, p, ...at(500, 100), false)).toEqual({ type: "select", ships: [] });
    expect(orderForClick({ ...v, selected: [1, 3] }, p, ...at(900, 400), false)).toEqual({
      type: "select",
      ships: [4],
    });
  });

  it("picking follows the zoom and tiny far ships are still hit; destroyed ships are not", () => {
    const v = view();
    const far = projection({ ...homeCam(v.arena), zoom: 0.5 }, 1000, 600, v.arena);
    const q = toScreen(far, 100, 200);
    expect(shipAt(v, far, q.sx + 4, q.sy)?.id).toBe(1); // 4 px away at a hull radius of ~10 px: hit
    const dead: BattleView = {
      ...v,
      ships: v.ships.map((s) => (s.id === 1 ? { ...s, action: "destroyed" as const } : s)),
    };
    expect(shipAt(dead, far, q.sx, q.sy)).toBeNull();
  });

  it("a depth tie goes to the ship nearer the viewer when positions carry z", () => {
    const v = view();
    const a = { ...v.ships[0], id: 10, pos: { x: 500, y: 300, z: -5 } };
    const b = { ...v.ships[0], id: 11, pos: { x: 500, y: 300, z: 5 } };
    const p = projection({ ...homeCam(v.arena), pitch: 0.4 }, 1000, 600, v.arena); // a tilted camera: the two ships separate on screen
    const q = toScreen(p, 500, 300, 5);
    expect(shipAt({ ...v, ships: [a, b] }, p, q.sx, q.sy)?.id).toBe(11);
  });

  it("a box over both sides selects only the player's ships; over enemies only, the enemies", () => {
    const v = view(),
      p = pr(v);
    const a = toScreen(p, 50, 150),
      b = toScreen(p, 950, 450),
      c = toScreen(p, 850, 150);
    expect(shipsInBox(v, p, a.sx, a.sy, b.sx, b.sy)).toEqual([1, 2]);
    expect(shipsInBox(v, p, c.sx, c.sy, b.sx, b.sy)).toEqual([3, 4]);
  });

  it("a box selects only the player's ships whose centre lies inside", () => {
    const v = view(),
      p = pr(v);
    const a = toScreen(p, 50, 150),
      b = toScreen(p, 950, 450);
    expect(shipsInBox(v, p, a.sx, a.sy, b.sx, b.sy)).toEqual([1, 2]);
    const c = toScreen(p, 50, 150),
      d = toScreen(p, 150, 250);
    expect(shipsInBox(v, p, c.sx, c.sy, d.sx, d.sy)).toEqual([1]);
  });

  it("adds a gold arrowhead at the move destination only for Keep straight", () => {
    const v = view(), p = pr(v);
    const destination = { x: 300, y: 200 };
    const { sx, sy } = toScreen(p, destination.x, destination.y);
    const render = (continueStraight: boolean) => {
      const ship = { ...v.ships[0], destination, continueStraight };
      const points: number[][] = [];
      const record = (x: number, y: number) => {
        if (ctx.fillStyle === "#d8c068") {
          points.push([x, y]);
        }
      };
      const ctx = new Proxy({ moveTo: record, lineTo: record }, {
        get: (target, key) => Reflect.get(target, key) ?? (() => {}),
      }) as unknown as CanvasRenderingContext2D;
      drawField(ctx, { ...v, ships: [ship], selected: [ship.id] }, p, 1);
      return points;
    };
    expect(render(false)).toEqual([]);
    expect(render(true)).toEqual(expect.arrayContaining([[sx, sy], [sx - 10, sy - 5], [sx - 10, sy + 5]]));
  });

  it("samples selected names across the field consistently and skips distant range rings", () => {
    const v = view();
    const ships = Array.from({ length: 200 }, (_, id) => ({
      ...v.ships[0], id, name: String(id), ranges: [5],
      pos: { x: 100 + (id % 20) * 40, y: 100 + Math.floor(id / 20) * 40 },
    }));
    const render = (list: typeof ships) => {
      const names: string[] = [];
      let rings = 0, drawingRanges = false;
      const ctx = new Proxy({
        fillText: (name: string) => names.push(name),
        setLineDash: (dash: number[]) => { drawingRanges = dash[0] === 1 && dash[1] === 4; },
        moveTo: () => { if (drawingRanges) { rings++; } },
      }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
      drawField(ctx, { ...v, ships: list, selected: list.map(s => s.id) }, pr(v), 1);
      expect(rings).toBe(Math.min(list.length, 32));
      return names;
    };
    const names = render(ships);
    expect(names).toHaveLength(64);
    expect(names.some(name => Number(name) >= 150)).toBe(true);
    expect(render([...ships].reverse())).toEqual(names);
    expect(render(ships.slice(0, 3))).toEqual(["0", "1", "2"]);
  });

  it("draws only ships inside the viewport (a thousand ships, zoomed into a corner)", () => {
    const v = view();
    const many: BattleView = {
      ...v,
      ships: Array.from({ length: 1000 }, (_, i) => ({
        ...v.ships[0],
        id: 100 + i,
        side: i % 2 ? ("enemy" as const) : ("player" as const),
        pos: { x: (i % 40) * 25, y: Math.floor(i / 40) * 24 },
      })),
    };
    const ctx = new Proxy(
      {},
      {
        get: (_t, k) => (k === "rect" || k === "moveTo" || k === "lineTo" ? () => {} : () => {}),
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    const all = drawField(ctx, many, pr(many), 1);
    expect(all).toBe(1000);
    const zoomed = drawField(
      ctx,
      many,
      projection({ ...homeCam(many.arena), zoom: 6, cx: 100, cy: 100 }, 1000, 600, many.arena),
      1,
    );
    expect(zoomed).toBeLessThan(200);
    expect(zoomed).toBeGreaterThan(0);
  });

  it("the minimap maps its pixels to the arena and draws every live ship once", () => {
    const v = view();
    const w = 200,
      h = 100;
    const k = minimapScale(v.arena, w, h);
    const p = minimapToWorld(
      v.arena,
      w,
      h,
      (w - v.arena.width * k) / 2 + 300 * k,
      (h - v.arena.height * k) / 2 + 250 * k,
    );
    expect(p.x).toBeCloseTo(300, 6);
    expect(p.y).toBeCloseTo(250, 6);
    let rects = 0;
    const ctx = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "rect"
            ? () => {
                rects++;
              }
            : () => {},
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    drawMinimap(ctx, view(), pr(v), w, h, 1);
    expect(rects).toBe(4); // the stub's four ships
  });

  it("hull art: ships with a sprite are drawn as pictures (any size), the rest as polygons", () => {
    const v = view();
    let images = 0;
    const ctx = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "drawImage"
            ? () => {
                images++;
              }
            : () => {},
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    const sprite = {
      img: {} as CanvasImageSource,
      w: 10,
      h: 8,
      cols: 8,
      frames: 64,
      zoom: 1,
    };
    drawField(ctx, v, pr(v), 1, null, { sprite: () => sprite });
    expect(images).toBe(4);
    images = 0;
    const far = drawField(ctx, v, projection({ ...homeCam(v.arena), zoom: 0.2 }, 1000, 600, v.arena), 1, null, {
      sprite: () => sprite,
    }); // even the smallest hulls get a picture; zoomed out the wrapping field is tiled, so each shows in several copies
    expect(far).toBe(4);
    expect(images).toBeGreaterThan(4);
  });

  it.each([0, 1])("culls offscreen sprites and keeps partially visible frames at z=%i", (z) => {
    const v = view();
    const p = projection(homeCam(v.arena, 4), 1000, 600, v.arena);
    const positions = [[-20, 300], [500, -6], [1009, 300], [500, 604]];
    // Each sprite is 20 x 10 CSS pixels. Only the last two overlap the viewport.
    v.ships = positions.map(([x, y], i) => ({
      ...v.ships[i],
      radius: 10 / p.scale,
      pos: { ...toWorld(p, x, y)!, z },
    }));
    let lookups = 0, draws = 0;
    const ctx = new Proxy({}, {
      get: (_, key) => key === "drawImage" ? () => draws++ : () => {},
      set: () => true,
    }) as CanvasRenderingContext2D;
    const drawn = drawField(ctx, v, p, 2, null, {
      sprite: () => {
        lookups++;
        return { img: {} as CanvasImageSource, w: 20, h: 10, cols: 8, frames: 64, zoom: 1 };
      },
    });
    expect(lookups).toBe(3);
    expect(draws).toBe(2);
    expect(drawn).toBe(2);
  });

  it("heading frames: 64 headings, frame 0 faces +y, 16 right, 32 up, 48 left (native 0044f790)", () => {
    const at = (deg: number) => frameFor((deg * Math.PI) / 180, 64);
    expect(at(90)).toBeLessThanOrEqual(1); // +y = down the screen
    expect(at(0)).toBe(17); // +x: the native rule adds one on the right half
    expect(Math.abs(at(-90) - 32)).toBeLessThanOrEqual(1);
    expect(at(180)).toBe(48);
    for (let d = -360; d <= 360; d += 7) {
      const f = at(d);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(64);
    }
  });
  it("sprite sets: body from race and type, types 9 / 10 the shared satellite / platform sheets, the column nearest the scale", () => {
    expect(bodyOf({ race: 2, hullClass: "fighter", bodyId: 40 })).toBe(40);
    expect(bodyOf({ race: 2, hullClass: "base", bodyId: 41 })).toBe(148);
    expect(bodyOf({ race: 5, hullClass: "base", bodyId: 90 })).toBe(152);
    expect(bodyOf({ race: 2, hullClass: "cruiser" })).toBe(37);
    const m = {
      zoomOfColumn: [0.5, 1, 1.6, 2, 2.4, 3, 4.4, 8.8],
      bodies: { "5": { "3": "A", "5": "B" } },
    };
    expect(setFor(m, 5, 2.9)).toBe("B");
    expect(setFor(m, 5, 0.3)).toBe("A");
    expect(setFor(m, 6, 1)).toBeNull();
  });
  it("ship radius follows the native class order: fighter < interceptor < heavy fighter < shuttle << corvette < light < heavy cruiser < battlecruiser < dreadnought", () => {
    const r = (type: number) => radiusOf({ race: 1, hullClass: "fighter", bodyId: 16 + type });
    const radii = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(r);
    for (let i = 1; i < radii.length; i++) {
      expect(radii[i]).toBeGreaterThan(radii[i - 1]);
    }
    expect(r(4) / r(3)).toBeGreaterThan(4); // a corvette dwarfs any small craft
    expect(r(9)).toBe(r(4));
    expect(r(10)).toBe(r(8)); // satellite = corvette, platform = dreadnought
    expect(radiusOf({ race: 0, hullClass: "base", bodyId: 3, radius: 7 })).toBe(7); // the engine's own radius wins
  });
  it("strength bars share one scale: the larger side's starting total", () => {
    const v = view();
    const ships = [
      { ...v.ships[0], side: "player" as const, hp: 4, maxHp: 4, id: 1 },
      { ...v.ships[0], side: "player" as const, hp: 2, maxHp: 4, id: 2 },
      { ...v.ships[0], side: "enemy" as const, hp: 4, maxHp: 4, id: 3 },
    ];
    const b = strengthBars({ ...v, ships, selected: [2] });
    expect(b.own).toBeCloseTo(6 / 8);
    expect(b.enemy).toBeCloseTo(4 / 8);
    expect(b.ownSel).toBeCloseTo(2 / 8);
    expect(b.enemySel).toBe(0);
    expect(strengthBars({ ...v, ships, selected: [3] }).enemySel).toBeCloseTo(4 / 8);
    expect(strength(ships)).toBe(10);
  });
});

describe("hpBarLayout", () => {
  it("keeps 15 px dashes 6 px tall in a wide bar", () => {
    expect(hpBarLayout(320 - 1)).toEqual({ n: 20, h: 6 });
  });
  it("keeps 10 dashes in a narrow bar and shrinks them and the height in proportion", () => {
    expect(hpBarLayout(159)).toEqual({ n: 10, h: 6 });
    expect(hpBarLayout(79)).toEqual({ n: 10, h: 3 });
    expect(hpBarLayout(29)).toEqual({ n: 10, h: 1 });
  });
  it("uses fewer dashes only when they would be under 1 px, and gives height 0 (not drawn) when too small to see", () => {
    expect(hpBarLayout(9)).toEqual({ n: 5, h: 0 });
  });
});

describe("rightClick", () => {
  const v = view(),
    p = pr(v);
  const at = (x: number, y: number) => {
    const q = toScreen(p, x, y);
    return [q.sx, q.sy] as const;
  };
  it("on one of the selected own ships does nothing", () => {
    expect(rightClick({ ...v, selected: [1, 2] }, p, ...at(100, 200))).toBeNull();
  });
  it("on an enemy ship puts an attack on top of the selected ships' orders", () => {
    expect(rightClick({ ...v, selected: [1] }, p, ...at(900, 400))).toEqual({
      type: "attack",
      ships: [1],
      target: 4,
      push: true,
    });
  });
  it("anchors both move controls at the visible ship across the seam", () => {
    const selected = { ...v, selected: [1] };
    const camera = projection({ ...homeCam(v.arena), cx: 800 }, 1000, 600, v.arena);
    const click = toScreen(camera, 400, 200);
    const expected = { origins: { 1: { x: 1100, y: 200 } }, to: { x: 400, y: 200 } };
    expect(rightClick(selected, camera, click.sx, click.sy)).toMatchObject(expected);
    expect(orderForArmedClick(selected, camera, click.sx, click.sy, "move")).toMatchObject(expected);
  });
  it("on empty space puts a move there on top of their orders", () => {
    const mv = rightClick({ ...v, selected: [1] }, p, ...at(500, 100));
    expect(mv).toMatchObject({ type: "move", ships: [1], push: true });
    expect((mv as { to: { x: number } }).to.x).toBeCloseTo(500, 6);
  });
  it("does nothing without own ships selected, or on an own ship that is not selected", () => {
    expect(rightClick(v, p, ...at(500, 100))).toBeNull();
    expect(rightClick({ ...v, selected: [4] }, p, ...at(900, 400))).toBeNull();
    expect(rightClick({ ...v, selected: [2] }, p, ...at(100, 200))).toBeNull();
  });
});

describe("order pings", () => {
  it("a move pings its point, an attack or escort its target ship, other orders nothing", () => {
    expect(pingOf({ type: "move", ships: [1], to: { x: 5, y: 6 } }, 100)).toEqual({ kind: "move", at: { x: 5, y: 6 }, t0: 100 });
    expect(pingOf({ type: "attack", ships: [1], target: 7, push: true }, 100)).toEqual({ kind: "attack", target: 7, t0: 100 });
    expect(pingOf({ type: "escort", ships: [1], target: 2 }, 100)).toEqual({ kind: "escort", target: 2, t0: 100 });
    expect(pingOf({ type: "hold", ships: [1] }, 100)).toBeNull();
  });
  it("a ping shows for PING_MS", () => {
    const p = pingOf({ type: "move", ships: [1], to: { x: 0, y: 0 } }, 0)!;
    expect(livePings([p], PING_MS - 1)).toEqual([p]);
    expect(livePings([p], PING_MS)).toEqual([]);
  });
  it("draws a ring at a move's point and around an attacked ship, gone once the ping ends", () => {
    const v = view(),
      calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_t, k) => () => calls.push(String(k)),
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    const pings = [pingOf({ type: "move", ships: [1], to: { x: 500, y: 300 } }, 0)!, pingOf({ type: "attack", ships: [1], target: 2 }, 0)!];
    drawField(ctx, v, pr(v), 1, null, { pings, now: 100 });
    expect(calls.filter((c) => c === "ellipse")).toHaveLength(2);
    const strokes = calls.filter((c) => c === "stroke").length;
    calls.length = 0;
    drawField(ctx, v, pr(v), 1, null, { pings: livePings(pings, PING_MS), now: PING_MS });
    expect(calls.filter((c) => c === "ellipse")).toHaveLength(0);
    expect(calls.filter((c) => c === "stroke").length).toBe(strokes - 2);
  });
});
