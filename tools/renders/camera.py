"""Camera setup and rendering, called inside Blender."""

from math import cos, radians, sin, sqrt, tau

import bpy as b
from mathutils import Vector


def aim(cam, distance, elevation, target, offset=0):
    angle = radians(elevation)
    cam.location = (offset, -distance * cos(angle), target + distance * sin(angle))
    cam.rotation_euler = Vector((0, cos(angle), -sin(angle))).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_x = -offset / distance * cam.data.lens / 36


def setup(scene, slug, layout):
    angle = layout[3]
    scene.world = b.data.worlds.new("Sky fill")
    scene.world.color = (0.52, 0.62, 0.78)
    scene.render.engine = "CYCLES"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.frame_end = 64
    scene.cycles.samples = 32
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    b.ops.object.light_add(type="SUN")
    sun = b.context.object
    sun.name = "Colony sun"
    sun.data.energy = 3.1
    sun.data.color = (1, 0.87, 0.72)
    sun.data.angle = 0.21
    sun.rotation_euler = Vector((0.44, 0.78, -0.86)).to_track_quat("-Z", "Y").to_euler()
    b.ops.object.empty_add()
    rig = b.context.object
    rig.name = "Camera orbit"
    b.ops.object.camera_add()
    cam = scene.camera = b.context.object
    cam.name = "Turntable"
    cam.parent = rig
    cam.data.lens = 44
    height = max(
        (o.matrix_world @ Vector(v)).z
        for o in scene.objects
        if o.type == "MESH"
        for v in o.bound_box
    )
    target = 0 if slug == "orbital" else height * 0.29
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1000 if slug == "orbital" else 10
    if slug == "academy":
        distance = (20 - target) / sin(radians(34))
        cam.data.lens = 44 * distance / 20
        aim(cam, distance, 34, target)
    else:
        aim(cam, 28 if slug == "orbital" else 20, 30, target)
    for i in range(65):
        rig.rotation_euler.z = -tau * i / 64
        rig.keyframe_insert(data_path="rotation_euler", frame=i + 1)
    scene.frame_set(1)
    b.ops.object.empty_add()
    base = b.context.object
    base.name = "Map view"
    base.rotation_euler.z = -radians(angle)
    b.ops.object.camera_add()
    still = b.context.object
    still.name = "Map camera"
    still.parent = base
    prepare_map_camera(scene, slug, layout)
    for area in b.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_perspective = "CAMERA"
            space.overlay.show_overlays = False
            space.shading.color_type = "MATERIAL"
    scene.render.filepath = "//" + slug + "_render_"
    if slug == "orbital":
        data = b.data.cameras.new("Plan")
        data.type = "ORTHO"
        data.ortho_scale = 22
        overhead = b.data.objects.new("Overhead", data)
        scene.collection.objects.link(overhead)
        overhead.location.z = 20
        plan = b.data.scenes.new("Orbital - Top")
        for collection in scene.collection.children:
            plan.collection.children.link(collection)
        plan.collection.objects.link(sun)
        plan.collection.objects.link(overhead)
        plan.world = scene.world
        plan.unit_settings.scale_length = scene.unit_settings.scale_length
        plan.render.engine = "CYCLES"
        plan.render.film_transparent = True
        plan.view_settings.view_transform = "Standard"
        plan.cycles.samples = 32
        plan.cycles.use_denoising = False
        plan.camera = overhead
        plan.render.resolution_x = 1600
        plan.render.resolution_y = 1600
        plan.render.filepath = "//orbital_top.png"


def prepare_map_camera(scene, slug, layout):
    """Solve a shifted perspective from the near and far edges of the original square lot."""
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parent
    (width, height), _, _, angle = layout
    cam = b.data.objects["Map camera"]
    if slug == "orbital":
        cam.data.lens = 80
        aim(cam, 52, 32, 0)
        return
    (left, right, top), (L, R, bottom) = json.loads((root / "footprints.json").read_text())[slug]
    far, near = right - left, R - L
    sine = 2 * (bottom - top) / (near + far)
    cosine = sqrt(1 - sine * sine)
    distance = 5 * cosine * (near + far) / (near - far)
    offset = 5 * (left + right - L - R) / (near - far)
    focal = far * (distance + 5 * cosine) / 10
    cx = (left + right) / 2 + offset * far / 10
    cy = top + far * sine / 2
    cam.parent.rotation_euler.z = -radians(angle)
    cam.location = (offset, -distance * cosine, distance * sine)
    cam.rotation_euler = Vector((0, cosine, -sine)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 36 * focal / width
    cam.data.shift_x = 0.5 - cx / width
    cam.data.shift_y = (cy - height / 2) / width
    cam.data.clip_end = 300
    b.context.view_layer.update()


def render_spin(scene, slug, folder, samples):
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    scene.render.use_persistent_data = True
    scene.render.resolution_x = scene.render.resolution_y = 960 if slug == "orbital" else 480
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    if slug == "agrarian":
        scene.camera.data.lens = 38
    for i in range(64):
        scene.frame_set(i + 1)
        scene.render.filepath = str(folder / f"{i:02}.png")
        b.ops.render.render(write_still=True)
