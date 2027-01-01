"""Render ship decks and battle sheets without changing the source models."""
import argparse
import json
import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE = ROOT / "public/ui/battle/ships"
DECK = HERE / "deck"


def decks(name, work, dest):
    top = work / (name + ".png")
    (work / "top.png").rename(top)
    with Image.open(top) as image:
        alpha = image.getchannel("A")
        bounds = alpha.getbbox()
        if not bounds or min(*bounds[:2], image.width-bounds[2], image.height-bounds[3]) <= 0:
            raise ValueError(f"{name}: empty or clipped hull")
        width, height = alpha.crop(bounds).size
        area = sum(alpha.histogram()[128:])
    # Use class medians for capacity and deck count. Leave room for edge cells
    # lost to rasterization and the mandatory inset on successive decks.
    seed = work / "seed.json"
    seed.write_text(json.dumps({name: {}}))
    config = json.loads(subprocess.check_output(["node", DECK / "balance.mjs", seed]))
    hull = config[name]
    scale = math.sqrt(hull["decks"][1]["totalCells"] * 1.65 / area)
    settings = work / "balanced.json"
    for attempt in range(6):
        hull.update(width=math.ceil(width*scale), height=math.ceil(height*scale))
        settings.write_text(json.dumps(config, indent=2) + "\n")
        result = subprocess.run(["node", DECK / "generate.mjs", settings, work, dest],
                                stderr=subprocess.PIPE, text=True)
        if not result.returncode:
            shutil.copy2(settings, dest / "balanced.json")
            return
        if attempt == 5 or not any(s in result.stderr for s in ("cannot fit", "available ")):
            raise RuntimeError(result.stderr)
        scale *= 1.1


def pack_frames(name, work, dest):
    frames = work / "frames"
    for index in range(64):
        with Image.open(frames / f"{index:02}.png") as frame:
            bounds = frame.getchannel("A").getbbox()
            if not bounds or min(*bounds[:2], frame.width - bounds[2], frame.height - bounds[3]) <= 0:
                raise ValueError(f"{name}: empty or clipped battle frame {index}")
    subprocess.run(["node", HERE / "ship-sheets.mjs", frames, dest, name], check=True)


def write_catalog(path, data):
    # Keep the existing catalogs' short arrays on one line.
    text = re.sub(r"\[\n +[^\[\]{}]+?\]", lambda m: json.dumps(json.loads(m[0])),
                  json.dumps(data, indent=2)) + "\n"
    if path.read_text() != text:
        path.write_text(text)


def economy_strip(sheet, dest, key):
    """Fit each battle heading to the economy canvas, then crop all frames equally."""
    size = (225, 168)
    frames = []
    with Image.open(sheet) as image:
        if image.size != (3200, 2400):
            raise ValueError(f"{sheet}: expected an 8 by 8 sheet of 400 by 300 frames")
        for i in range(64):
            x, y = i % 8 * 400, i // 8 * 300
            frame = image.crop((x, y, x + 400, y + 300)).convert("RGBA")
            frames.append(frame.resize(size, Image.Resampling.LANCZOS))
    bounds = [frame.getchannel("A").getbbox() for frame in frames]
    if not all(bounds):
        raise ValueError(f"{sheet}: empty economy frame")
    left, top, right, bottom = (op(axis) for op, axis in zip((min, min, max, max), zip(*bounds)))
    w, h = right - left, bottom - top
    strip = Image.new("RGBA", (w * len(frames), h))
    for i, frame in enumerate(frames):
        strip.paste(frame.crop((left, top, right, bottom)), (i * w, 0))
    strip.save(dest / (key + ".png"))
    return dict(w=w, h=h, frames=len(frames), dx=left, dy=top, srcW=size[0], srcH=size[1])


def read_hulls():
    records = [dict(h, cells=path.name) for path in (ROOT / "public/json/design/cellinfo").glob("*.json")
               for h in json.loads(path.read_text())["hulls"]]
    return sorted(records, key=lambda h: h["order"])


def ship_stems():
    hulls = read_hulls()
    races = {h["race"]: h["cells"].split("-")[0] for h in hulls if h["typeNo"] == 0}
    classes = {h["step"]: Path(h["cells"]).stem.split("-")[1] for h in hulls if h["typeNo"] < 9}
    return {race + step: f"{species}-{kind}" for race, species in races.items() for step, kind in classes.items()}


def export(name, dest, output=None, preview_sheet=None):
    """Install game resources, or redirect everything to an isolated preview."""
    local = (output or HERE / "output") / name

    def copy(filename, folder=local):
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copy2(dest / filename, folder / filename)

    design = ROOT / "public/json/design"
    hulls = read_hulls()
    if not re.fullmatch("[A-Z][789]", name) and name != "L6":
        raise ValueError(f"Unknown race or hull step: {name}")
    fighter = next(h for h in hulls if h["race"] == name[0] and h["typeNo"] == 0)
    race = fighter["raceIndex"]
    kind = int(name[1]) - 1
    body = race * 16 + kind
    cells = name.lower() + ".json"
    key = f"E{race}{kind}ES"
    sheet = preview_sheet or dest / (name + "44.png")
    if preview_sheet or sheet.exists():
        spin = economy_strip(sheet, dest, key)
        if output is None:
            path = ROOT / "public/json/economy/ships.json"
            catalog = json.loads(path.read_text())
            catalog["table"][race * 11 + kind] = key
            catalog["sets"][key] = spin
            copy(key + ".png", ROOT / "public/ui/economy/ships")
            path.write_text(json.dumps(catalog, indent=1))

    if output is not None:
        for file in dest.iterdir():
            copy(file.name)
        return

    if (dest / cells).exists():
        grid = json.loads((dest / cells).read_text())
        record = next((h for h in hulls if h["id"] == body), None)
        if record is None:
            # The constructor and AI share the same per-class costs and multipliers.
            peer = next(h for h in hulls if h["typeNo"] == kind)
            race_name = fighter["cells"].split("-")[0]
            class_file = peer["cells"].split("-")[1]
            record = dict(peer, id=body, cells=f"{race_name}-{class_file}", race=name[0], raceIndex=race)
            record["order"] = max(h["order"] for h in hulls) + 1
            record.pop("adjustments", None)
        if record["race"] + record["step"] != name:
            raise ValueError(f"Body {body} already uses {record['cells']}")
        stem = Path(record["cells"]).stem
        pictures = [f"{stem}-{i + 1}" for i in range(len(grid["layers"]))]
        record.update(pictures=pictures, pic=[grid["w"] * 10, grid["h"] * 10])
        for i, picture in enumerate(pictures):
            shutil.copy2(dest / f"{name}_{i}.png", ROOT / "public/ui/design/pic" / f"{picture}.png")
        filename = record.pop("cells")
        data = {"hulls": [record], **grid}
        (design / "cellinfo" / filename).write_text(json.dumps(data, indent=2) + "\n")
        copy(name + ".png")
        copy("balanced.json")

    if (dest / (name + "44.png")).exists():
        path = ROOT / "public/json/battle/ships/manifest.json"
        manifest = json.loads(path.read_text())
        stem = ship_stems()[name]
        columns = manifest["bodies"].setdefault(str(body), {})
        for suffix in ("01", "44", "88"):
            key = name + suffix
            if suffix == "01":
                # Column 1 keeps the 384px battle report on the smaller sheets.
                template = dict(manifest["sets"]["S9844"], w=800, h=600, zoom=1.0,
                                column=manifest["zoomOfColumn"].index(1.0))
            else:
                template = manifest["sets"]["S98" + suffix]
            filename = f"{stem}-{suffix}.png"
            shutil.copy2(dest / (key + ".png"), SOURCE / filename)
            manifest["sets"][key] = dict(template, source=stem + "-Source.blend", file=filename,
                                          race=race, hull=kind, body=body)
            columns[str(template["column"])] = key
        write_catalog(path, manifest)
        subprocess.run(["node", HERE.parent / "hull-masks.mjs", str(body)], check=True)
    print(f"Installed {name}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ships", nargs="*")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--samples", type=int, default=8)
    parser.add_argument("--threads", type=int, default=16)
    parser.add_argument("--only", choices=["deck", "battle", "economy"], default="both")
    parser.add_argument("--output", type=Path, help="Write all files under DIR instead of installing PNGs")
    args = parser.parse_args()
    if args.all == bool(args.ships) or min(args.samples, args.threads) < 1:
        parser.error("Choose --all or hull names, and positive samples and threads")
    stems = ship_stems()
    models = {name: SOURCE / f"{stem}-Source.blend" for name, stem in stems.items()}
    models = {name: path for name, path in models.items() if path.is_file()}
    if not models or set(args.ships) - models.keys():
        parser.error(f"Available hulls: {', '.join(models)}")
    blender = ["blender"] if shutil.which("blender") else ["flatpak", "run", "org.blender.Blender"]
    scratch = HERE / "output"
    scratch.mkdir(exist_ok=True)
    for name in args.ships or models:
        # L6 retains the native battle zoom set and hand-authored constructor grids.
        preview_only = name == "L6"
        if preview_only and args.only in ("deck", "battle"):
            if args.all:
                continue
            parser.error("L6 uses the original decks and battle sheets. Use --only economy.")
        print(f"Rendering {name}", flush=True)
        with tempfile.TemporaryDirectory(dir=scratch) as tmp:
            work = Path(tmp)
            dest = work / "result"
            dest.mkdir()
            if args.only == "economy" and not preview_only:
                export(name, dest, args.output, preview_sheet=SOURCE / f"{stems[name]}-44.png")
                continue
            (work / "frames").mkdir()
            cmd = blender + ["-b", "--factory-startup", "--disable-autoexec", models[name],
                             "-t", str(args.threads), "--python-exit-code", "1", "-P",
                             HERE / "ship_scene.py", "--", work, str(args.samples), "battle" if preview_only else args.only]
            subprocess.run(cmd, check=True)
            if preview_only:
                pack_frames(name, work, work)
                export(name, dest, args.output, preview_sheet=work / (name + "44.png"))
                continue
            if args.only != "battle":
                decks(name, work, dest)
            if args.only != "deck":
                pack_frames(name, work, dest)
            export(name, dest, args.output)


if __name__ == "__main__":
    main()
