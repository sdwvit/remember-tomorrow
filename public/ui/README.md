# Remember Tomorrow equipment rendering

## Ship and building assets

Start with [tools/renders](../../tools/renders/README.md) for ship and building exports. Keep the asset-specific cameras, dimensions and frame counts from those tools. The camera table below applies to equipment.

- For constructor decks in `design/pic`, follow the [ship runner](../../tools/renders/README.md#regenerate-ships) and [deck compositor](../../tools/renders/deck/README.md). The top render supplies the hull. The compositor adds deck surfaces, inset edges and shadows using masks aligned to the 10 px cell grid. For an art-only refresh, compare generated grids with `public/json/design/cellinfo` before replacing the numbered PNGs.
- For `battle/ships`, use the ship runner’s 64 headings and zoom layouts. Use `--output DIR` to stage ship exports without updating game catalogs.
- For `economy/buildings`, follow the [building renderer](../../tools/renders/README.md#economy-building-renders) for map crops and turntables. Run `python3 tools/renders/check.py` from the repository root to check the installed sprites.

For the indexed style, apply the sharpening, light spill and palette steps below after compositing each deck or resizing each frame. Index frames separately before packing sheets. Keep the full-color renders outside the asset directories.

## Equipment reference

Use the [Satellite Bay comparison sheet](design/pic/SatelliteBay-Comparison.png) as the visual target for DOS-style equipment. Judge the silhouette and highlights at native size. The narrow bright edges, dark recesses and small pools of colored light should survive the reduction to 256 colors.

## Blender setup

Start from [SatelliteBay.blend](design/pic/SatelliteBay.blend) to reuse its materials, four area lights and animated turntable. Keep the dark gunmetal base, brighter segmented armour and polished bevels separate. Give each module a distinct light color. Colony uses blue, Descent uses amber and Satellite Bay uses cyan-green.

Use Cycles, transparent film, three maximum bounces, AgX and Medium High Contrast. Apply the camera overrides below when exporting. The saved inspection camera has a different elevation from the final equipment icon.

| Output relative to this directory | Blender frame | Elevation | Ortho scale | Shift Y | Samples | Render → final pixels |
| --- | --- | --- | --- | --- | --- | --- |
| [Top sprite](design/pic/SATBAY.png) | 58 | 90° | 9.7 | 0 | 8 | 360×360 → 90×90 |
| [Equipment icon](design/pic/LPSATBAY.png) | 1 | 8° | 10.5 | 0.008 | 16 | 240×166 → 120×83 |
| [Research strip](research/tech/SCSATBAY.png) | 1–60 | 17.35° | 10.5 | −0.023 | 4 | 420×290 → 210×145 per frame |
| Large comparison view | 1 | 8° | 10.5 | 0.015 | 16 | 420×290 → 210×145 |
| [Beauty render](design/pic/SatelliteBay-Beauty.png) | 4 | 8° | 10.5 | 0.015 | 32 | 1800×1800 → 450×450 → 1800×1800 |

For 8° above horizontal, place the camera at `(0, -16, 16 × tan(8°))` with X rotation 82°. For the strip use `(0, -16, 5)` looking at the origin. For the top sprite use `(0, 0, 16)` with zero rotation. The turntable starts at 18° and advances 6° per frame. Omit frame 61, which repeats the start.

## Resize and light spill

Keep full-color RGBA intermediates outside the asset directories. Apply these steps before indexing.

1. Resize the top sprite directly to 90×90. Resize the icon to exactly 97×81, center on a transparent 120×83 canvas and shift down 3 px. Resize each research frame to 176×145, center on 210×145 and shift down 5 px. The large comparison view uses the same framing with no pixel shift.
2. Sharpen with ImageMagick `-unsharp 0x0.6+0.65+0.015`. For cyan-green lamps, use normalized channels to isolate the glow with `alpha × clamp((green − red − 0.14) × 6, 0, 1)`. Tint this layer `#00FAC2`, blur its alpha with Gaussian sigma 2 px for the top, 3 for the icon or 5 for the larger frames. Multiply the blurred alpha by 3.1 and screen it over the sprite.
3. For the beauty render skip sharpening and glow. Reduce to 450×450 with Lanczos, index at that size, then enlarge 4× with nearest-neighbor sampling to retain the pixel texture.

## Shared palette and light dithering

Use one 8-bit indexed PNG palette across all views and frames. Index 255 is transparent. The other 255 entries are available for opaque colors. Individual images can use fewer entries.

The palette combines the 145 most frequent opaque RGB colors across [Colony](design/pic/COLONY.png), [its icon](design/pic/LPCOLN.png), [the Descent icon](design/pic/LPDEST.png) and [Descent](design/pic/BDESANT.png), followed by a cyan-green ramp and colors from a 128-color quantization of the full-color strip. Remove duplicates in insertion order and keep the first 255 colors. The last entry duplicates the first RGB value with zero opacity.

For an exact match, read the palette directly from the shipped icon. Run this Python helper from the repository root with Pillow and NumPy. Pass one resized RGBA frame at a time. The fixed seed keeps the grain stationary and prevents random flicker.

```python
import numpy as np
from PIL import Image

palette = Image.open("public/ui/design/pic/LPSATBAY.png")

def index_frame(image, *, top=False):
    pixels = np.asarray(image.convert("RGBA"), dtype=np.float32)
    alpha = pixels[..., 3] / 255
    y, x = np.indices(alpha.shape)
    parity = (x + y) % 2
    grain = (parity - 0.5) * 10 + np.random.default_rng(12).normal(0, 3, alpha.shape)
    rgb = pixels[..., :3] * alpha[..., None] ** 0.85
    weight = np.minimum(rgb.mean(axis=2) / 32, 1)
    rgb = rgb * (1.21 if top else 1.01) + (grain * weight)[..., None]
    source = Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))
    result = source.quantize(palette=palette, dither=Image.Dither.FLOYDSTEINBERG)
    mask = np.where(alpha > 0.035 + parity * 0.045, 0, 255).astype("uint8")
    result.paste(255, mask=Image.fromarray(mask))
    result.info["transparency"] = 255
    return result
```

Save with `result.save(path, transparency=255)`. For the strip, index each frame separately so error diffusion stops at each boundary. Paste the 60 frames left to right into a 12600×145 mode P image with the same palette. Check the loop from frame 60 back to frame 1 against [SCCOLONY.png](research/tech/SCCOLONY.png).

## Visual check

Compare the top and equipment views beside the reference pairs on `#191922` at 1× and 2× nearest-neighbor zoom. Check that the outer lights remain separate, the cradle reads clearly and the darkest pixels blend into the game background. The comparison sheet uses the lower 8° view in its last row. The actual research strip retains the steeper camera angle.
