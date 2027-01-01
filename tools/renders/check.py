"""Check sprite contracts and optionally make a contact sheet."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw
from render import LAYOUT, OUT


def load_sprite(path):
    with Image.open(path) as sprite:
        if sprite.mode == "P":
            assert sprite.info.get("transparency") == 255, path
            with Image.open(OUT.parents[1] / "design/pic/LPSATBAY.png") as palette:
                assert sprite.getpalette() == palette.getpalette(), path
        else:
            assert sprite.mode == "RGBA", path
        return sprite.convert("RGBA")


def check():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="Optional PNG contact sheet")
    args = parser.parse_args()
    sheet = Image.new("RGB", (1050, 180 * len(LAYOUT)), "#232635")
    for row, (slug, (size, bounds, cell, *rest)) in enumerate(LAYOUT.items()):
        assert (OUT / f"{slug}.blend").stat().st_size > 0
        still = load_sprite(OUT / f"{slug}.png")
        assert still.size == tuple(n * 4 for n in size), slug
        assert still.getchannel("A").getextrema() == (0, 255), slug
        # Compare outer silhouette extents in source pixels, allowing for edge filtering.
        delta = max(abs(v / 4 - ref) for v, ref in zip(still.getbbox(), bounds))
        assert delta <= 1, (slug, "map bounds", delta)
        strip = load_sprite(OUT / f"{slug}_spin.png")
        w, h = cell
        assert strip.size == (64 * w, h), slug
        frames = [strip.crop((i * w, 0, (i + 1) * w, h)) for i in range(64)]
        for i, im in enumerate(frames):
            a = im.getchannel("A")
            assert a.getextrema() == (0, 255), (slug, i)
            x, y, X, Y = a.getbbox()
            assert min(x, y, w - X, h - Y) > 0, (slug, i, "clipped")
        assert len({im.tobytes() for im in frames}) == 64, slug
        print(f"{slug:12} {still.width}x{still.height}   64 x {w}x{h}")
        ImageDraw.Draw(sheet).text((5, row * 180 + 80), slug)
        for col, im in enumerate([still, frames[0], frames[8], frames[32]]):
            im.thumbnail((232, 171), Image.Resampling.LANCZOS)
            sheet.paste(im, (195 + col * 239 - im.width // 2, row * 180 + 90 - im.height // 2), im)
    if args.preview:
        sheet.save(args.preview)


if __name__ == "__main__":
    check()
