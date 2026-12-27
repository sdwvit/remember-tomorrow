# Editing hull deck layouts

Use screenshots from the ship editor as reference images in [Pixelorama](https://orama-interactive.itch.io/pixelorama?utm_source=chatgpt.com) to refine the usable space on each deck.

1. Open the hull in the ship editor and take a screenshot of each deck you want to improve.
2. From `tools/cellinfo-sprites/`, run `npm run export`. This creates one BMP per hull in `output/`, with the decks arranged side by side from left to right. **Exporting again overwrites existing sheets.**
3. Open the matching BMP in Pixelorama, for example `output/Drils-Corvette.bmp`. Add the screenshots as reference images and compare each deck with its section of the sheet.
4. Edit the deck one pixel per cell. Sample colors from the sheet to preserve the exact cell palette. Keep the screenshots out of the exported BMP and preserve the filename, dimensions, and deck order.
5. Save the BMP back to `output/` and run `npm run import`. This validates all sheets and updates the matching JSON files in [public/json/design/cellinfo](../../public/json/design/cellinfo).
6. Reopen the hull in the editor and check the revised deck space against the original screenshots.

For repeated edits, run `npm run watch` after exporting. It imports the sheets whenever a BMP changes. Press Ctrl+C to stop.
