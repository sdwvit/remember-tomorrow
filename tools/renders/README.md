# Rendering tools

[Ship decks and editable masks](deck/README.md) · [Battle sprite sheets](#battle-sprite-sheets)

## Regenerate ships

Run from the repository root after saving the models in `public/ui/battle/ships/`. Use `Race-Hull-Source.blend` for models. Installed sheets use `Race-Hull-Fidelity.png`, where fidelity is the original two-digit zoom code. The runner uses Python 3 with Pillow, Node.js 20.9+ with Sharp (`npm ci --prefix tools`), and either native Blender or the Blender Flatpak with checkout access.

```sh
python3 tools/renders/ships.py --all
python3 tools/renders/ships.py L7 L9
python3 tools/renders/ships.py L8 --only deck
python3 tools/renders/ships.py L8 --only battle
python3 tools/renders/ships.py --all --only economy
```

By default, the runner installs finished files and updates the game catalogs. Use `--output DIR` for an isolated preview under `DIR/<hull>/` with no changes to game data. Matching files are replaced. Blender sources stay unchanged.

| Files | Destination |
| --- | --- |
| Numbered decks, e.g. Loganes-HeavyCruiser-1.png | public/ui/design/pic/ |
| CELLINFO, e.g. Loganes-HeavyCruiser.json | public/json/design/cellinfo/ |
| Battle sheets, e.g. Loganes-HeavyCruiser-01.png, Loganes-HeavyCruiser-44.png and Loganes-HeavyCruiser-88.png | public/ui/battle/ships/ |
| Economy strips, e.g. Loganes-HeavyCruiser.png | public/ui/economy/ships/ |
| Normalized hull and balanced.json | tools/renders/output/<hull>/ |

Deck exports store hull metadata and deck masks together in `public/json/design/cellinfo/<ship>.json`. Shared maps have multiple entries in the `hulls` array, one per race. The `order` field preserves the designer list order. New entries inherit the class, cost and multipliers of a same-type hull. Battle exports update `public/json/battle/ships/manifest.json` and rebuild the affected entries in `src/game/engine/battle/hullMasks.json`. Generated masks stay in memory. The [deck renderer](deck/README.md) also accepts hand-drawn SVGs.

- **Decks** start with a transparent 2160 px orthographic render. The runner derives a 10 px grid from the visible area and aspect ratio. Filenames ending in 7, 8 and 9 select heavy cruisers, battlecruisers and dreadnoughts. Same-class medians determine capacity, mounts and deck count. Inner deck weights decrease by 40% per step. The runner retries larger grids when necessary. The runner derives its settings from the model and game data. The engine uses turret slots for muzzle positions. The legacy firing-arc arrays remain empty.
- **Battle** generates 64 transparent views at 30° elevation and packs three sheets per hull. For L7 these are Loganes-HeavyCruiser-01.png, Loganes-HeavyCruiser-44.png and Loganes-HeavyCruiser-88.png. Frames 0, 16, 32 and 48 face down, right, up and left. Individual frames are temporary.
- **Economy** uses all 64 headings from the 400 × 300 battle sheet, with a shared crop across frames. Full and battle runs refresh the strip and its entry in `public/json/economy/ships.json`. For L7–L9, `--only economy` reuses the installed sheets. L6 has its own Blender model for the economy preview. Run `python3 tools/renders/ships.py L6 --only economy` to refresh Loganes-LightCruiser. Full runs also render this preview. L6 keeps its original battle sheets and constructor decks.
- **Scene setup** assumes the bow points along +Y with +Z up. Keep the renderable geometry limited to the ship and keep its lights in the scene. The worker creates a temporary camera and uses Cycles. Defaults are 8 samples and 16 threads. Override with `--samples` and `--threads`.

## Economy building renders

[Reconstruction prompt](PROMPT.md) · [Editable models and sprites](../../public/ui/economy/buildings/)

Run from the repository root. Tested with Blender 5.3, Python 3 and Pillow. The runner uses the `blender` executable when available, otherwise the `org.blender.Blender` Flatpak. Blender needs read and write access to the checkout. The runner creates a temporary directory there for each building.

## Shared map scene

Open [colony.blend](../../public/ui/economy/buildings/colony.blend) for the complete settlement. Each building has a named collection and a parent empty. Use the Outliner eye for viewport visibility and its camera toggle for render visibility. The scene opens with everything on. The ground is a separate object named `Ground`.

```sh
# Render the twelve map PNGs from the shared scene
python3 tools/renders/render.py --still

# Update one still and also save a full scene preview
python3 tools/renders/render.py --still academy --preview /tmp/colony.png

# Regenerate the shared scene and all map PNGs after editing individual models
python3 tools/renders/render.py --assemble

# Refresh an individual turntable and its still using the individual source models
python3 tools/renders/render.py laboratory

# Verify all sprites and compare the stills with frames 0, 8 and 32
python3 tools/renders/check.py --preview /tmp/economy-buildings.png
npm run test:economy
```

**Use `--still` for edits made in colony.blend.** The renderer reopens that file, hides the ground and switches on one collection at a time. Camera, Sun and object transforms stay fixed. Only the render border changes to isolate each transparent sprite. The renderer leaves the saved visibility settings and rotation strips untouched.

**Use `--assemble` to replace colony.blend from the individual models.** The shared scene contains local copies of all geometry and materials. Save any edits specific to that file before reassembling. The default command without either flag renders the requested turntables and assembles a temporary colony to render their stills. It preserves existing Blender files. Agrarian requires its hand-edited model.

**Rebuilding replaces the selected models and their PNGs.** Use this after editing the geometry in [build.py](build.py). Save any manual changes separately first.

```sh
python3 tools/renders/render.py --rebuild orbital spaceport
```

## How it works

- [build.py](build.py) runs inside Blender. It creates the geometry, collections and procedural materials. Iron and Plutonium share a configurable reactor. Agrarian has its own existing scene.
- [colony.py](colony.py) reads the hub positions from [buildingSprites.json](../../src/screens/starmap/buildingSprites.json). Optional `crop` pairs retain the Blender border’s x coordinate and width when the browser grid changes. The browser applies the shared 25-pixel vertical offset after cropping. It positions the lots side by side on a level plane and places Orbital along the distant sight line. The fixed perspective camera is 200 m above the deck. The map pass adjusts lot widths and vertical relief at assembly time to match the original silhouettes. Academy occupies a 119×84 slot with a 126×86 source canvas. Orbital uses 960×960 spin frames and fourfold map resolution per axis before Lanczos downsampling.
- [camera.py](camera.py) sets up the standalone cameras and renders the individual Cycles turntables. Frame 65 closes the orbit and only frames 1 through 64 are exported.
- [layout.json](layout.json) records each slug's original map size, visible bounds (left, top, exclusive right and bottom), spin cell size and clockwise map azimuth.
- [footprints.json](footprints.json) holds reference measurements for the separate study cameras in the individual files. The colony uses one camera for every map PNG.
- [agrarian.py](agrarian.py) documents the one-time conversion of the earlier greenhouse model. The included model already contains this retrofit. It is not part of normal regeneration.
- [render.py](render.py) exports the calibrated map view on a 4× canvas. It uses one crop across all rotation frames, centered on the orbit axis. Each strip stays compatible with `BUILDING_SPIN` in [Economy.tsx](../../src/screens/economy/Economy/Economy.tsx). The default is 8 Cycles samples per rotation frame and 24 for the map. Use `--samples 16` for 16 and 48, or `--threads 8` to limit CPU use.
- [check.py](check.py) verifies model presence, PNG sizes, alpha, clear strip edges and 64 distinct cells for every building.

## Physical scale

Standalone ground models occupy 100 m squares. The shared map uses an approximately 68 m lot pitch to reproduce the original perspective from 200 m up. The Academy orbit is 200 m above the deck. Its four three-storey wings enclose a 44 m garden and the lecture hall sits on the north wing. The individual source files retain their turntable scale.

Orbital uses 60 m per modelling unit. The six-port station spans about 860 m. Each of the two residential rings has nine levels at 3.6 m spacing, divided into sixteen sectors. The 10,000-person brief informs the exterior scale. Interiors and life support have not been engineered.

## Map stills

| Academy | Agrarian | Extra |
| --- | --- | --- |
| ![Academy](../../public/ui/economy/buildings/academy.png) | ![Agrarian](../../public/ui/economy/buildings/agrarian.png) | ![Extra](../../public/ui/economy/buildings/extra.png) |
| Factory | Iron | Laboratory |
| ![Factory](../../public/ui/economy/buildings/factory.png) | ![Iron](../../public/ui/economy/buildings/iron.png) | ![Laboratory](../../public/ui/economy/buildings/laboratory.png) |
| Orbital | Organic | Plutonium |
| ![Orbital](../../public/ui/economy/buildings/orbital.png) | ![Organic](../../public/ui/economy/buildings/organic.png) | ![Plutonium](../../public/ui/economy/buildings/plutonium.png) |
| Riidium | Spaceport | Transfer |
| ![Riidium](../../public/ui/economy/buildings/riidium.png) | ![Spaceport](../../public/ui/economy/buildings/spaceport.png) | ![Transfer](../../public/ui/economy/buildings/transfer.png) |

## Orbital station

[orbital.py](orbital.py) builds a 20 × 20 × 9.264 km platform at one kilometre per Blender unit. The arm layout follows S9844 frame 0, with the diagonal pair 2.12 km above the four equatorial arms. The lower districts share the upper meshes with a mirrored Z scale. The turntable and **Orbital - Top** scenes share geometry and procedural materials. Select the latter and press F12 for the 1600×1600 orthographic view. The colony uses a reduced copy to fit its camera range.

## Battle sprite sheets

Run from the repository root with the shared Sharp dependency installed (`npm ci --prefix tools`).

```sh
node tools/renders/ship-sheets.mjs /path/to/frames /tmp/ship-sheets L7
```

Supply a directory containing exactly 64 same-size transparent PNGs, numbered in heading order. Use a fixed canvas and rotation center throughout. The packer sorts filenames numerically, fits each frame without cropping, pads with transparency and fills rows left to right. The final argument is the filename prefix.

| Reference | Frame | Sheet | Example output |
| --- | --- | --- | --- |
| Close zoom (input at least 800 × 600) | 800 × 600 | 6400 × 4800 | L701.png |
| S9844 | 400 × 300 | 3200 × 2400 | L744.png |
| S9888 | 200 × 150 | 1600 × 1200 | L788.png |

For the two smaller sheets the packer reads dimensions from the battle manifest. It replaces matching PNGs in the output directory. Use ships.py for automatic rendering and registration.
