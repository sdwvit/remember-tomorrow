# Render a ship's decks

For capacity-driven requests, use generate.mjs with the hull configuration and source PNG directory as described in README.md. It renders the masks in memory. Review the CELLINFO layers and check requested cell totals and turret sizes on each deck. The instructions below also cover reviewing or rerendering existing masks.
Keep deck 0 weapons-only by default. From deck 2 onward require a full cell of clearance inside the previous deck. Compare capacities and mounts against same-class hulls before recommending balance changes. Use simple, straight-sided inner compartments with 45-degree bevels and preserve square turret corners.
Use the supplied transparent Blender render and one user-drawn Inkscape SVG per deck. Work in tools/renders/deck. Keep the original artwork intact. Follow the supplied deck order from the lowest level up. If a level is missing or ambiguous, ask which SVG belongs there. Each page must match the PNG dimensions in pixels and include only its new filled deck surfaces on transparency.

Run `node render.mjs output/<hull> <hull>.png <deck-0>.svg <deck-1>.svg ...` with the actual filenames. Use a fresh output directory for review. Do not create a JavaScript profile or trace replacement paths. Inspect the masks for accidental reference images, stray strokes and filled openings.

Preserve the worn, hand-finished look of the approved M9_1 example. Let the renderer sample the original hull's midtones under deck 0 once. Reuse that tint throughout the stack. Render deck 0 separately. Start deck 1 on the original hull and overlay each subsequent deck on the preceding result. Apply these layers in order.

1. Scratched metal at 50%, aligned to the hull.
2. Grayscale 5 × 3 px tiles at 23% with the existing 15% contrast reduction, covering the whole mask.
3. Seeded tile and pixel noise at 7.5%.
4. Shared hull tint at 46%.
5. Pure black shadow at 80% opacity at the contour, fading linearly to transparent over 26 px inward, including along concave edges.

Inspect each PNG at native size. Compare decks 0 and 1 independently to the Blender render and each later output to its predecessor. Check that pixels outside the new mask, holes and hull transparency stay unchanged. Verify overlap and exposed shadows. Return all numbered PNGs and report the sampled tint. Leave game assets untouched unless explicitly asked to install the results.
