"""Assemble the economy hub, or render isolated map sprites from the saved scene."""

import json
import sys
from math import radians, sqrt
from pathlib import Path

import bpy as b
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "public/ui/economy/buildings"
LAYOUT = json.loads((HERE / "layout.json").read_text())
ROWS = [
    ("iron", "plutonium", "factory", "agrarian", "transfer"),
    ("riidium", "organic", "extra", "spaceport", "laboratory"),
    (None, None, None, "academy", None),
]
# Project a 10-unit lot to 122.4 hub pixels at the nearest edge.
# Its apparent width falls by a factor of 1.142 at the next grid line.
PITCH = 10
SPAN = 122.4
SINE = 0.475
COSINE = sqrt(1 - SINE**2)
DISTANCE = PITCH * COSINE / 0.142
FOCAL = SPAN * DISTANCE / PITCH
CX, CY = 351, 550.1
X_CENTER = (371 - CX) * PITCH / SPAN
GROUND = -0.125
WIDTH, HEIGHT, TOP = 800, 418, 182
SCALE = 4


def locations():
    # offsetY belongs to the browser. Crop stills at the camera's original coordinates.
    source = json.loads((ROOT / "src/screens/starmap/buildingSprites.json").read_text())
    # Preserve camera borders when fine-tuning horizontal placement in the browser.
    result = {}
    for sprite in source["sprites"]:
        x, width = sprite.get("crop", (sprite["x"], sprite["w"]))
        result[sprite["slug"]] = (x, sprite["y"], width, sprite["h"])
    if result.keys() != LAYOUT.keys():
        raise ValueError("Check the building positions against buildingSprites.json")
    return result


def load_model(scene, slug):
    with b.data.libraries.load(str(OUT / f"{slug}.blend"), link=False) as (src, dst):
        dst.objects = list(src.objects)
    group = b.data.collections.new(slug)
    scene.collection.children.link(group)
    pivot = b.data.objects.new(slug.title(), None)
    group.objects.link(pivot)
    pivot.empty_display_size = 0.35
    for obj in dst.objects:
        if obj.type not in {"MESH", "CURVE", "FONT"}:
            b.data.objects.remove(obj, do_unlink=True)
            continue
        group.objects.link(obj)
        obj.parent = pivot
    return pivot


def surface_lot(scene, slug, row, rect):
    pivot = load_model(scene, slug)
    x, y, w, h = rect
    (width, height), (left, roof, right, _), _, angle = LAYOUT[slug]
    top = y + roof * h / height

    # Invert the common perspective at the two extreme projected corners.
    # Adjacent parcels vary slightly in width in the original map.
    def edge(pixel, is_left):
        dx = x + pixel * w / width - CX
        far = (dx > 0) == is_left
        return dx * (DISTANCE + COSINE * PITCH * (row + far)) / FOCAL

    a, bound = edge(left, True), edge(right, False)
    pivot.location = ((a + bound) / 2, (row + 0.5) * PITCH, 0)
    pivot.rotation_euler.z = radians(angle)
    if slug == "spaceport":
        for obj in pivot.children:
            if obj.type == "FONT" and obj.data.body in {"01", "02", "03"}:
                obj.rotation_euler.z = -pivot.rotation_euler.z
    pivot.scale.x = pivot.scale.y = 0.998
    pivot.scale[int(angle % 180 != 0)] = (bound - a - 0.045) / PITCH
    b.context.view_layer.update()
    floors = []
    height = 10
    # Use the highest projected point to set map relief once, during assembly.
    up = CY - top
    for obj in pivot.children:
        if obj.type == "MESH":
            coords = (v.co for v in obj.data.vertices)
        elif obj.type == "CURVE":
            coords = (p.co.xyz for line in obj.data.splines for p in line.points)
        else:
            coords = (Vector(v) for v in obj.bound_box)
        ground_part = True
        matrix = obj.matrix_world
        for co in coords:
            _, y, z = matrix @ co
            if z <= 0.001:
                continue
            ground_part = False
            height = min(
                height,
                (up * (DISTANCE + COSINE * y) - FOCAL * SINE * y)
                / (z * (FOCAL * COSINE + up * SINE)),
            )
        if ground_part:
            floors.append(obj)
    pivot.scale.z = height
    for obj in floors:
        obj.location.z *= -GROUND / (0.52 * height)
        obj.scale.z *= -GROUND / (0.52 * height)


def station(scene, rect):
    pivot = load_model(scene, "orbital")
    x, y, w, h = rect
    # Use a reduced distant model to stay inside the map camera clip range.
    scale = 43 / scene.unit_settings.scale_length
    depth = FOCAL * scale * 20 / 55.4
    eye = scene.camera.location
    rotation = scene.camera.rotation_euler.to_matrix()
    pivot.location = eye + rotation @ Vector(
        ((x + w / 2 + 1 - CX) * depth / FOCAL, (CY - y - h / 2 - 3.0) * depth / FOCAL, -depth)
    )
    pivot.scale = (scale, scale, scale * 0.84)
    view = (pivot.location - eye).normalized().to_track_quat("-Z", "Y").to_matrix()
    pivot.rotation_euler = (view @ Matrix.Rotation(radians(-58), 3, "X")).to_euler()


def assemble(rects):
    b.ops.wm.read_factory_settings(use_empty=True)
    b.context.preferences.filepaths.save_version = 0
    scene = b.context.scene
    scene.name = "Colony"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 200 / (DISTANCE * SINE)
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = WIDTH * SCALE
    scene.render.resolution_y = HEIGHT * SCALE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.world = b.data.worlds.new("Sky fill")
    scene.world.color = (0.52, 0.62, 0.78)
    b.ops.object.camera_add(location=(0, -DISTANCE * COSINE, DISTANCE * SINE))
    cam = scene.camera = b.context.object
    cam.name = "Hub camera"
    cam.rotation_euler = Vector((0, COSINE, -SINE)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 36 * FOCAL / WIDTH
    cam.data.clip_end = 4000
    cam.data.shift_x = 0.5 - CX / WIDTH
    cam.data.shift_y = (CY - TOP - HEIGHT / 2) / WIDTH
    b.ops.object.light_add(type="SUN")
    sun = b.context.object
    sun.name = "Colony sun"
    direction = cam.rotation_euler.to_matrix() @ Vector((0.68, 0.46, 1))
    sun.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    sun.data.angle = 0.24
    sun.data.energy = 2.7
    sun.data.color = (1, 0.87, 0.72)
    b.ops.mesh.primitive_plane_add(size=2, location=(X_CENTER, 10, GROUND - 0.001))
    plane = b.context.object
    plane.name = "Ground"
    plane.scale = (36, 17, 1)
    mat = b.data.materials.new("Basalt")
    mat.diffuse_color = (0.083, 0.08, 0.073, 1)
    mat.use_nodes = True
    mat.node_tree.nodes.get("Principled BSDF").inputs[
        "Base Color"
    ].default_value = mat.diffuse_color
    plane.data.materials.append(mat)
    for row, names in enumerate(ROWS):
        for slug in names:
            if slug:
                surface_lot(scene, slug, row, rects[slug])
    station(scene, rects["orbital"])
    b.ops.object.select_all(action="DESELECT")
    for area in b.context.screen.areas:
        if area.type == "VIEW_3D":
            v = area.spaces.active
            v.clip_end = 4000
            v.region_3d.view_perspective = "CAMERA"
            v.overlay.show_overlays = False
            v.shading.color_type = "MATERIAL"
    scene.render.filepath = "//colony_preview"
    return scene


def render(scene, folder, names, rects, samples):
    r = scene.render
    scene.cycles.samples = samples
    r.film_transparent = True
    plane = scene.objects["Ground"]
    plane.hide_render = True
    groups = {n: scene.collection.children[n] for n in LAYOUT}
    r.use_border = r.use_crop_to_border = True
    for slug in names:
        for name, group in groups.items():
            group.hide_render = name != slug
        x, y, w, h = rects[slug]
        y -= TOP
        # This is a window on the full camera image. The camera never moves.
        pad = 8
        # Blender truncates the float border coordinates to integer pixels.
        epsilon = 0.1 / SCALE
        r.border_min_x = (x - pad + epsilon) / WIDTH
        r.border_max_x = (x + w + pad + epsilon) / WIDTH
        r.border_min_y = 1 - (y + h + pad - epsilon) / HEIGHT
        r.border_max_y = 1 - (y - pad - epsilon) / HEIGHT
        r.resolution_percentage = 400 if slug == "orbital" else 100
        r.filepath = str(folder / f"{slug}.png")
        b.ops.render.render(write_still=True)


def main():
    mode, output, samples, overview, *names = sys.argv[sys.argv.index("--") + 1 :]
    folder = Path(output)
    rects = locations()
    scene = b.context.scene if mode == "saved" else assemble(rects)
    if mode == "assemble":
        b.ops.wm.save_as_mainfile(filepath=str(folder / "colony.blend"))
    if overview == "overview":
        for name in LAYOUT:
            scene.collection.children[name].hide_render = False
        scene.objects["Ground"].hide_render = False
        scene.cycles.samples = 10
        scene.render.filepath = str(folder / "overview.png")
        b.ops.render.render(write_still=True)
    render(scene, folder, names or list(LAYOUT), rects, int(samples))


if __name__ == "__main__":
    main()
