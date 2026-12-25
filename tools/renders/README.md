# Economy building renders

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
- [colony.py](colony.py) reads the hub positions from [buildingSprites.json](../../src/screens/starmap/buildingSprites.json). The browser applies the shared 25-pixel vertical offset after cropping. It positions the lots side by side on a level plane and places Orbital along the distant sight line. The fixed perspective camera is 200 m above the deck. The map pass adjusts lot widths and vertical relief at assembly time to match the original silhouettes. Academy occupies a 118×84 slot with a 126×86 source canvas. Orbital uses 960×960 spin frames and fourfold map resolution per axis before Lanczos downsampling.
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
