"""Render one or more economy models without altering the UI layout."""

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "public/ui/economy/buildings"
LAYOUT = json.loads((HERE / "layout.json").read_text())


def fit(im, size, margin=0):
    scale = min((v - 2 * margin) / d for v, d in zip(size, im.size))
    part = im.resize(tuple(round(d * scale) for d in im.size), Image.Resampling.LANCZOS)
    result = Image.new("RGBA", size)
    result.paste(part, tuple((v - d) // 2 for v, d in zip(size, part.size)))
    return result


def export_spin(folder, slug):
    cell = LAYOUT[slug][2]
    frames = []
    for i in range(64):
        with Image.open(folder / f"{i:02}.png") as frame:
            frames.append(frame.convert("RGBA"))
    left, top, right, bottom = [
        fn(axis) for fn, axis in zip((min, min, max, max), zip(*(im.getbbox() for im in frames)))
    ]
    width, height = frames[0].size
    assert min(left, top, width - right, height - bottom) > 0, (slug, left, top, right, bottom)
    extent = max(width // 2 - left, right - width // 2)
    crop = (width // 2 - extent, top, width // 2 + extent, bottom)
    strip = Image.new("RGBA", (cell[0] * 64, cell[1]))
    for i, im in enumerate(frames):
        strip.paste(fit(im.crop(crop), tuple(cell), 2), (i * cell[0], 0))
    strip.save(folder / f"{slug}_spin.png")
    for name in (f"{slug}_spin.png", f"{slug}.blend"):
        if (folder / name).exists():
            (folder / name).replace(OUT / name)


def export_stills(folder, names):
    # Borders include an eight-pixel guard around the native game slot.
    # Academy uses a narrower slot than its source canvas. Orbital is supersampled.
    for slug in names:
        size, rect, *_ = LAYOUT[slug]
        with Image.open(folder / f"{slug}.png") as raw:
            guard = 128 if slug == "orbital" else 32
            bounds = raw.getbbox()
            if (
                not bounds
                or min(bounds[0], bounds[1], raw.width - bounds[2], raw.height - bounds[3]) < guard
            ):
                raise ValueError(f"{slug} extends beyond its native slot: {bounds}")
            still = raw.crop((guard, guard, raw.width - guard, raw.height - guard))
            still = still.resize(tuple(4 * v for v in size), Image.Resampling.LANCZOS)
            # Lanczos may leave sub-visible alpha outside the silhouette.
            still.putalpha(still.getchannel("A").point(lambda a: 0 if a < 5 else a))
            delta = max(abs(v / 4 - ref) for v, ref in zip(still.getbbox(), rect))
            if delta > 1:
                raise ValueError(f"{slug}: silhouette deviates by {delta} source pixels")
            still.save(folder / f"map-{slug}.png")
    for slug in names:
        (folder / f"map-{slug}.png").replace(OUT / f"{slug}.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*", help="Building slugs (default: all)")
    parser.add_argument(
        "--rebuild", action="store_true", help="Replace non-Agrarian models from geometry recipes"
    )
    parser.add_argument(
        "--still", action="store_true", help="Render only map PNGs from colony.blend"
    )
    parser.add_argument(
        "--assemble",
        action="store_true",
        help="Replace colony.blend from individual models and render map PNGs",
    )
    parser.add_argument("--preview", type=Path, help="Write an all-on overview PNG")
    parser.add_argument("--threads", type=int, default=16)
    parser.add_argument("--samples", type=int, default=8)
    args = parser.parse_args()
    names = args.names or list(LAYOUT)
    if args.still and (args.rebuild or args.assemble):
        parser.error("--still uses the saved colony. Omit --rebuild and --assemble.")
    if args.assemble and args.names:
        parser.error("--assemble recreates all buildings. Omit individual names.")
    for slug in names:
        if slug not in LAYOUT:
            parser.error(f"Unknown building: {slug}")
    blender = ["blender"] if shutil.which("blender") else ["flatpak", "run", "org.blender.Blender"]

    def run(script, source, *params):
        subprocess.run(
            [
                *blender,
                "-b",
                "--factory-startup",
                *([str(source)] if source else []),
                "-t",
                str(args.threads),
                "--python-exit-code",
                "1",
                "--python",
                str(HERE / script),
                "--",
                *map(str, params),
            ],
            check=True,
        )

    if not args.still and (not args.assemble or args.rebuild):
        for slug in names:
            source = OUT / f"{slug}.blend"
            rebuild = slug != "agrarian" and (args.rebuild or not source.exists())
            with tempfile.TemporaryDirectory(dir=ROOT, prefix=".render-") as tmp:
                run(
                    "build.py",
                    None if rebuild else source,
                    slug,
                    tmp,
                    args.samples,
                    "build" if rebuild else "load",
                )
                export_spin(Path(tmp), slug)

    colony = OUT / "colony.blend"
    with tempfile.TemporaryDirectory(dir=ROOT, prefix=".render-") as tmp:
        folder = Path(tmp)
        mode = "saved" if args.still else "assemble" if args.assemble else "temporary"
        run(
            "colony.py",
            colony if args.still else None,
            mode,
            tmp,
            max(24, args.samples * 3),
            "overview" if args.preview else "sprites",
            *names,
        )
        export_stills(folder, names)
        if args.assemble:
            (folder / "colony.blend").replace(colony)
        if args.preview:
            shutil.copyfile(folder / "overview.png", args.preview)


if __name__ == "__main__":
    main()
