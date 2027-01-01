"""Rebuild the seven standalone scenes with blender -b -P tools/renders/planets.py.

Run python tools/renders/planets.py --sheets with bpy, NumPy and Pillow
to also export the full-resolution 2× animation strips.
"""
import sys
from math import pi, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

folder = Path(__file__).resolve().parents[2] / "public/ui/economy/planets"

# Noise scale, polar stretch, distortion and surface colors in sRGB.
surfaces = [
    (4, 1.5, .6, "63002a de0009 ff1000 ff5004 ffbb17"),
    (16, 1, .4, "180f20 452632 977052 cda56b ffe6af"),
    (1.85, .62, .64, "e9b733 fff393 fff9cd dba743 f2b741 9d4017 af4918 ffbe37 fffad2 e5c557 fff9b4 ebbc38 b5621c ffb028 fff5a1"),
    None,
    (3, 4, .3, "57203a 9d5037 a76142 b77051 f5bf92"),
    (21, 1, .65, "272736 484941 616457 797866 999887"),
    (5, 1, 4.8, "00002c 00006e 040bc1 0034ff 81ecff"),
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
    render.resolution_x = render.resolution_y = 320 if index == 3 else 114
    render.resolution_percentage = 100
    render.film_transparent = True
    render.image_settings.color_mode = "RGBA"
    render.filepath = f"//renders/{name}/"
    scene.view_settings.view_transform = "Standard"

    bpy.ops.object.camera_add(location=(0, -4, 0), rotation=(pi/2, 0, 0))
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 2.02
    bpy.ops.object.light_add(type="SUN", rotation=(1.32, 0, -1.19))
    sun = bpy.context.object.data
    sun.energy = 3.6
    sun.angle = .55
    scene.world = bpy.data.worlds.new("Ambient")
    scene.world.color = (.065, .06, .18)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64)
    sphere = bpy.context.object
    sphere.name = name
    bpy.ops.object.shade_smooth()
    spin = sphere.driver_add("rotation_euler", 2)
    spin.driver.expression = f"{-.65 if index == 3 else 0} + (frame - 1) * {tau / scene.frame_end}"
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
    shader.inputs["Specular IOR Level"].default_value = .085
    coords = node("TexCoord", -1350)
    if index == 3:
        texture = node("TexImage", -1110)
        texture.image = earth_map()
        link(coords.outputs["UV"], texture.inputs[0])
        # Cool the sunlit terrain and keep the cloud cover bright.
        tint = node("MixRGB", -350)
        tint.blend_type = "MULTIPLY"
        tint.inputs[0].default_value = 1
        tint.inputs[2].default_value = (.75, .73, .95, 1)
        link(texture.outputs["Color"], tint.inputs[1])
        clouds = node("HueSaturation", -150)
        clouds.inputs["Saturation"].default_value = .38
        link(tint.outputs[0], clouds.inputs["Color"])
        # Weight the green tint by green minus blue in the original map.
        # Neutral clouds and blue water receive no tint.
        channels = node("SeparateColor", -770, -120)
        link(texture.outputs["Color"], channels.inputs[0])
        land = node("Math", -540, -120)
        land.operation = "SUBTRACT"
        land.use_clamp = True
        link(channels.outputs["Green"], land.inputs[0])
        link(channels.outputs["Blue"], land.inputs[1])
        greenery = node("MixRGB", -160, -120)
        greenery.blend_type = "MULTIPLY"
        greenery.inputs[2].default_value = (.5, 1.55, .65, 1)
        link(land.outputs[0], greenery.inputs[0])
        link(clouds.outputs[0], greenery.inputs[1])
        color = greenery.outputs[0]
    else:
        scale, stretch, distortion, colors = surfaces[index]
        mapping = node("VectorMath", -1140)
        mapping.operation = "MULTIPLY"
        mapping.inputs[1].default_value = (1, 1, stretch)
        link(coords.outputs["Generated"], mapping.inputs[0])
        noise = node("TexNoise", -930)
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Distortion"].default_value = distortion
        noise.inputs["Detail"].default_value = 5
        link(mapping.outputs[0], noise.inputs[0])
        ramp = node("ValToRGB", -660)
        link(noise.outputs["Fac"], ramp.inputs[0])
        stops = ramp.color_ramp.elements
        stops.remove(stops[1])
        positions = (.33, .455, .5, .54, .58) if index == 6 else (.34, .445, .5, .555, .66)
        if index == 2:
            # Trace narrow red veins with gold edges along warped noise contours.
            noise.inputs["Detail"].default_value = 2.4
            noise.inputs["Roughness"].default_value = .32
            positions = (.27, .382, .399, .411, .420, .429, .437, .448,
                         .456, .484, .496, .54, .567, .579, .68)
        for k, (position, rgb) in enumerate(zip(positions, colors.split())):
            stop = stops.new(position) if k else stops[0]
            stop.position = position
            stop.color = (*[(c/255)**2.2 for c in bytes.fromhex(rgb)], 1)
        color = ramp.outputs[0]
        if index in (0, 4):
            # A narrow dark belt just north of the equator.
            xyz = node("SeparateXYZ", -1120, -280)
            link(coords.outputs["Generated"], xyz.inputs[0])
            belt = node("ValToRGB", -870, -280)
            link(xyz.outputs["Z"], belt.inputs[0])
            edges = belt.color_ramp.elements
            edges[0].color = (1, 1, 1, 1)
            edges[0].position = .51
            edges[1].position = .62
            edges.new(.56).color = (.24, .09, .38, 1)
            mix = node("MixRGB", -320)
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1
            link(color, mix.inputs[1])
            link(belt.outputs[0], mix.inputs[2])
            color = mix.outputs[0]
        if index in (1, 5):
            bump = node("Bump", -580, -80)
            bump.inputs["Strength"].default_value = .24
            bump.inputs["Distance"].default_value = .018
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


def render_sheet(index):
    import numpy as np
    from PIL import Image

    scene = bpy.context.scene
    size = scene.render.resolution_x
    sheet = Image.new("RGBA", (size * scene.frame_end, size))
    # Keep the dither grid fixed across frames like the small UI sprites.
    y, x = np.indices((size, size))
    strength = 18 if index == 2 else 4
    threshold = (((x + y) % 2 - .5) * strength)[:, :, None]
    with TemporaryDirectory() as tmp:
        scene.render.filepath = str(Path(tmp) / "frame.png")
        for frame in range(scene.frame_end):
            scene.frame_set(frame + 1)
            bpy.ops.render.render(write_still=True)
            with Image.open(scene.render.filepath) as source:
                tile = source.convert("RGBA")
            if index != 3:
                pixels = np.array(tile)
                rgb = pixels[:, :, :3].astype(float)
                pixels[:, :, :3] = np.clip(np.round((rgb + threshold) / 16) * 16, 0, 255)
                tile = Image.fromarray(pixels)
            sheet.paste(tile, (frame * size, 0))
    sheet.save(folder / f"planet{index}.png")


for i in range(7):
    build(i)
    if "--sheets" in sys.argv:
        render_sheet(i)
