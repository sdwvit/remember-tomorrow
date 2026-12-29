"""Blender worker. All changes live in the current process only."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

folder, samples, mode = sys.argv[sys.argv.index("--") + 1:]
folder = Path(folder)
scene = bpy.context.scene
r = scene.render
r.engine = "CYCLES"
scene.cycles.samples = int(samples)
scene.cycles.use_denoising = True
r.use_persistent_data = True
r.film_transparent = True
r.use_border = False
r.resolution_percentage = 100
r.pixel_aspect_x = r.pixel_aspect_y = 1
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
r.image_settings.color_depth = "8"

# Use evaluated geometry, including applied object transforms and modifiers.
deps = bpy.context.evaluated_depsgraph_get()
points = [obj.matrix_world @ v.co for obj in deps.objects
          if obj.type == "MESH" and not obj.hide_render for v in obj.data.vertices]
if not points:
    raise ValueError("No visible hull mesh")
extent = [(min(axis), max(axis)) for axis in zip(*points)]
center = Vector([(lo + hi) / 2 for lo, hi in extent])
radius = max(math.hypot(p.x-center.x, p.y-center.y) for p in points)
depth = extent[2][1] - extent[2][0]
cam = bpy.data.objects.new("Ship export", bpy.data.cameras.new("Ship export"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.type = "ORTHO"
cam.data.clip_start = .001
distance = (radius + depth) * 4
cam.data.clip_end = distance * 3
lights = [(o, o.matrix_world.copy()) for o in scene.objects if o.type == "LIGHT"]


def render(name):
    r.filepath = str(folder / name)
    bpy.ops.render.render(write_still=True)


if mode != "battle":
    r.resolution_x = r.resolution_y = 2160
    cam.data.ortho_scale = max(hi-lo for lo, hi in extent[:2]) * 1.04
    cam.location = center + Vector((0, 0, distance))
    render("top.png")

if mode != "deck":
    r.resolution_x, r.resolution_y = (400, 300) if Path(bpy.data.filepath).stem == "Loganes-LightCruiser-Source" else (800, 600)
    elevation = math.radians(30)
    height = 2 * radius * math.sin(elevation) + depth * math.cos(elevation)
    cam.data.ortho_scale = max(2*radius, height*4/3) * 1.05
    # Orbit about the same center for every heading. Keep lighting fixed in screen space.
    for index in range(64):
        angle = math.pi - index * math.tau / 64
        orbit = Matrix.Rotation(angle, 4, "Z")
        rotation = orbit @ Matrix.Rotation(math.pi/2 - elevation, 4, "X")
        cam.matrix_world = Matrix.Translation(center) @ rotation @ Matrix.Translation((0, 0, distance))
        turn = Matrix.Translation(center) @ orbit @ Matrix.Translation(-center)
        for light, initial in lights:
            light.matrix_world = turn @ initial
        render(f"frames/{index:02}.png")
