"""Rebuild the seven standalone scenes with blender -b -P tools/renders/planets.py."""
from math import pi, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

folder = Path(__file__).resolve().parents[2] / "public/ui/economy/planets"

# Noise scale, polar stretch, distortion and surface colors in sRGB.
surfaces = [
    (2, 9, 1.4, "490521 ac071b f42710 ff9626 ffe581"),
    (6, 1, .3, "1c111b 422932 876047 d4aa76 f6dfad"),
    (3, 5, 1.1, "906224 ddaa37 f6dc68 fff59e fffff1"),
    None,
    (2, 12, .65, "331825 663337 a96645 db9362 f7ca99"),
    (5, 1.5, .5, "242433 424750 737573 b4ad95 dedbcd"),
    (2, 1.4, 3, "050a39 07167c 133fca 59cdfb f2ffff"),
]


def earth_map():
    # Keep planet3.blend as the source for the Earth texture.
    with bpy.data.libraries.load(str(folder / "planet3.blend"), link=False) as (_, data):
        data.images = ["Earth surface"]
    image = data.images[0]
    if image is None or not image.packed_file:
        raise RuntimeError("planet3.blend must contain the packed Earth surface texture")
    return image


def build(index):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    name = f"planet{index}"
    scene.frame_end = 32 if index == 3 else 31
    render = scene.render
    render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    render.resolution_x = render.resolution_y = 160 if index == 3 else 57
    render.resolution_percentage = 100
    render.film_transparent = True
    render.image_settings.color_mode = "RGBA"
    render.filepath = f"//renders/{name}/"
    scene.view_settings.view_transform = "Standard"

    bpy.ops.object.camera_add(location=(0, -4, 0), rotation=(pi/2, 0, 0))
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 2.02
    bpy.ops.object.light_add(type="SUN", rotation=(.65, 0, -1.05))
    sun = bpy.context.object.data
    sun.energy = 4
    sun.angle = .25
    scene.world = bpy.data.worlds.new("Ambient")
    scene.world.color = (.13, .13, .16)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64)
    sphere = bpy.context.object
    sphere.name = name
    bpy.ops.object.shade_smooth()
    spin = sphere.driver_add("rotation_euler", 2)
    spin.driver.expression = f"(frame - 1) * {tau / scene.frame_end}"
    material = bpy.data.materials.new(name + " surface")
    material.use_nodes = True
    sphere.data.materials.append(material)
    tree = material.node_tree

    def node(kind, x, y=300):
        item = tree.nodes.new("ShaderNode" + kind)
        item.location = (x, y)
        return item

    link = tree.links.new
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .75
    coords = node("TexCoord", -1350)
    if index == 3:
        texture = node("TexImage", -650)
        texture.image = earth_map()
        link(coords.outputs["UV"], texture.inputs[0])
        color = texture.outputs["Color"]
    else:
        scale, stretch, distortion, colors = surfaces[index]
        mapping = node("VectorMath", -1140)
        mapping.operation = "MULTIPLY"
        mapping.inputs[1].default_value = (1, 1, stretch)
        link(coords.outputs["Generated"], mapping.inputs[0])
        noise = node("TexNoise", -930)
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Distortion"].default_value = distortion
        noise.inputs["Detail"].default_value = 7
        link(mapping.outputs[0], noise.inputs[0])
        ramp = node("ValToRGB", -660)
        link(noise.outputs["Fac"], ramp.inputs[0])
        stops = ramp.color_ramp.elements
        stops.remove(stops[1])
        positions = (.29, .46, .55, .59, .64) if index == 6 else (.29, .43, .5, .57, .71)
        for k, (position, rgb) in enumerate(zip(positions, colors.split())):
            stop = stops.new(position) if k else stops[0]
            stop.position = position
            stop.color = (*[(c/255)**2.2 for c in bytes.fromhex(rgb)], 1)
        color = ramp.outputs[0]
        if index in (1, 5):
            bump = node("Bump", -580, -80)
            bump.inputs["Strength"].default_value = .35
            bump.inputs["Distance"].default_value = .045
            link(noise.outputs["Fac"], bump.inputs["Height"])
            link(bump.outputs[0], shader.inputs["Normal"])
    link(color, shader.inputs["Base Color"])
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.type = "MATERIAL"
    bpy.context.preferences.filepaths.save_version = 0
    target = folder / f"{name}.blend"
    if index == 3:
        # Blender refuses to overwrite a library used during this session.
        with TemporaryDirectory(dir=folder) as tmp:
            staged = Path(tmp) / target.name
            bpy.ops.wm.save_as_mainfile(filepath=str(staged), relative_remap=False)
            staged.replace(target)
    else:
        bpy.ops.wm.save_as_mainfile(filepath=str(target))


for i in range(7):
    build(i)
