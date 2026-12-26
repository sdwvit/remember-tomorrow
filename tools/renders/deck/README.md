# Ship decks

For Blender models, use [the automated ship runner](../README.md#regenerate-ships) to produce decks and battle sheets in one command.

## Render existing SVGs

Supply **one transparent Blender PNG and one separate Plain SVG per deck**. No per-ship script, palette or backing image is needed. Run from `tools/renders/deck` with Node.js 20.9+ and the shared tools dependencies (`npm ci --prefix ../..` if missing).

```sh
node render.mjs output M9.png M9_0.svg M9_1.svg M9_2.svg
```

The first argument is the output directory, followed by the original hull and the SVGs in bottom-to-top order. Filenames are flexible. Argument order determines numbering, starting at zero. The command replaces matching output PNGs. Use a separate output directory.

| Output | Contents |
| --- | --- |
| output/M9_0.png | Blender hull with deck 0 |
| output/M9_1.png | Original Blender hull with deck 1 only |
| output/M9_2.png | Deck 1 result with deck 2 added |

## Draw each deck in Inkscape

1. Set page width and height in **px** to the exact Blender PNG dimensions. Place the reference at (0, 0) at native size and lock its layer.
2. Draw the new deck surfaces with the Bézier tool (B). Close the paths. Use opaque fill, no stroke and no background. Only alpha matters. Multiple shapes and curves are fine.
3. Use Path → Difference for openings around equipment. Black shapes also count as filled. From the third SVG onward, keep the entire shape strictly inside the preceding mask. Leave at least one full pixel of clearance, including around holes. Aim for a 10 px ledge.
4. Save a working copy with the reference. For each export remove the reference and all other decks, keeping the original page size. Save as Plain SVG. Do not crop the page to the drawing.
5. Supply one SVG per level, including only that level's additions. Repeating a previous shape applies the texture and shadow again.

The renderer samples midtones under the first mask on the original hull and reuses that tint. Each SVG adds its own 26 px contour shadow. The hull alpha is preserved. See [PROMPT.md](PROMPT.md) for rendering and review.

## Generate decks from capacity targets

Reuse the automatically generated L7 settings and normalized hull from an existing Blender run.

```sh
node generate.mjs ../output/L7/balanced.json ../output/L7 output
```

Use a separate output directory. Each key in balanced.json names a source PNG without its extension. Set width and height in cells. Omit matte for transparent PNGs. For opaque images with a uniform background, matte accepts an RGB triplet. The generator assumes bow up and uses 10 px per cell.

Deck 0 defaults to square weapon slots only. Omit totalCells and engineCells for that deck unless additional space is intentional. Inner decks use straight edges and 45-degree bevels.

List decks in render order. Each totalCells includes engineCells and weapon footprints. Turret counts use class keys 1 through 4 for sides 3 through 6. The generator favors solid compartments and reserves aft space for engines. It cannot distinguish machinery from opaque hull surfaces.

The generator passes masks to the renderer in memory. Inspect the numbered PNGs and lowercase cell JSON. Each layer uses spaces for empty cells, 1 for standard cells, 2 for engines and 3 for weapons. The turret firing arcs are empty and the inner weapon tally split is an estimate. The standalone Node commands leave game catalogs unchanged. Use ships.py for installation.

Generated decks from index 2 onward require a full one-cell ring in the preceding deck, including diagonals. The generator reports the available capacity if a target cannot fit. Move cells to earlier inner decks or increase grid dimensions.

Before adopting a hull, compare total, engine and weapon cells and mount counts with the same typeNo in public/json/design/hulls.json and its cellinfo files. Compare weapon-only hulls separately. These counts do not measure combat performance.

## Estimate balance from other races

From this directory, generate a separate candidate without replacing the original masks.

```sh
mkdir -p output/balanced
node balance.mjs ../output/L7/balanced.json > output/balanced.json
node generate.mjs output/balanced.json ../output/L7 output/balanced
```

The script takes grid dimensions, background settings and relative inner deck sizes from the input. Hull IDs ending in 7, 8 or 9 select heavy cruisers, battlecruisers or dreadnoughts respectively. Set typeNo explicitly to 6, 7 or 8 to override this. It excludes the target and hulls without standard cells. It computes rounded medians for total area, engine area and turret counts by physical footprint. Deck 0 gets the median external mounts. Inner capacity, engines and remaining mounts are distributed in proportion to the original inner deck sizes.

Review the generated grids for equipment fit. The medians are starting points and do not model technology, cost, maneuverability or combat results. Both scripts run locally without a language model.
