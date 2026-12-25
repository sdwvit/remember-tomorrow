"""One-time concrete retrofit of the earlier hand-edited greenhouse scene."""

import sys
from pathlib import Path

import bpy as b

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build

scene = b.context.scene
if "Service podium" in b.data.collections:
    raise ValueError("The service podium is already installed")
build.scene = scene
build.palette()
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 10
for name, mat in {
    "Aluminium": build.ivory,
    "Light strips": build.stone,
    "Vermilion oxide": build.rust,
    "Bone enamel": build.ivory,
    "Petrol blue steel": build.blue,
    "Amber beacon": build.amber,
    "Phosphor": build.ice,
    "Anodized brass": build.steel,
    "Titanium 0": build.stone,
    "Titanium 1": build.blue,
    "Titanium 2": build.blue,
    "Leaf": build.moss,
    "New growth": build.moss,
    "Evergreen": build.teal,
}.items():
    b.data.materials[name].user_remap(mat)
for obj in scene.objects:
    if obj.type == "CURVE" and obj.name.startswith("Ribs"):
        obj.data.bevel_depth = 0.058
    if obj.name.startswith("Meadow") or obj.name.startswith("Bed"):
        obj.data.materials[0] = build.moss
build.podium()
build.group("Greenhouse abutments")
for obj in list(scene.objects):
    if obj.name.startswith("Bed"):
        x, y, _ = obj.location
        for k in [-1, 1]:
            for j in [-1, 1]:
                build.box(
                    "Corner pier",
                    x + k * 1.416,
                    y + j * 1.416,
                    0.29,
                    0.293,
                    0.293,
                    0.64,
                    build.ivory,
                    taper=0.56,
                )
        for j in [-1, 1]:
            build.box("Concrete spandrel", x, y + j * 1.505, 0.292, 2.71, 0.116, 0.292, build.stone)
            build.box("Concrete spandrel", x + j * 1.505, y, 0.292, 0.116, 2.71, 0.292, build.stone)
build.group("Air treatment")
for x, y, w, d in [(3, -0.75, 1.4, 2.7), (-2.6, 3.34, 3, 1.22), (-0.26, 3.34, 1.46, 1.22)]:
    for k in [-1, 1]:
        for j in [-1, 1]:
            build.box(
                "Vault",
                x + k * (w / 2 - 0.055),
                y + j * (d / 2 - 0.055),
                0.29,
                0.23,
                0.23,
                0.525,
                build.ivory,
            )
b.ops.wm.save_as_mainfile(filepath=sys.argv[-1])
