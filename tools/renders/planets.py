"""Run in Blender 5.3 to rebuild the seven packed planet scenes."""
from pathlib import Path

import bpy

folder = Path(__file__).resolve().parents[2] / "public/ui/economy/planets"


def build(index):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    name = f"planet{index}"
    strip = bpy.data.images.load(str(folder / f"{name}.png"))
    strip.pack()
    if index == 3:
        strip.alpha_mode = "CHANNEL_PACKED"
    width, size = strip.size
    frames = width // size
    scene.frame_end = frames
    render = scene.render
    render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    render.resolution_x = render.resolution_y = size
    render.resolution_percentage = 100
    render.dither_intensity = 0
    render.film_transparent = True
    render.image_settings.color_mode = "RGBA"
    render.filepath = f"//renders/{name}/"
    scene.view_settings.view_transform = "Standard"

    bpy.ops.object.camera_add(location=(0, 0, 4))
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    # Allow for edge pixels extending beyond the nominal sprite radius.
    scene.camera.data.ortho_scale = 1.76
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64)
    sphere = bpy.context.object
    sphere.name = name
    bpy.ops.object.shade_smooth()
    material = bpy.data.materials.new("Animated planet")
    material.use_nodes = True
    sphere.data.materials.append(material)
    tree = material.node_tree
    tree.nodes.clear()

    def node(kind, x, y):
        item = tree.nodes.new("ShaderNode" + kind)
        item.location = (x, y)
        return item

    link = tree.links.new
    coords = node("TexCoord", -900, 0)
    offset = node("VectorMath", -680, 0)
    offset.operation = "ADD"
    offset.inputs[1].driver_add("default_value", 0).driver.expression = "frame - 1"
    link(coords.outputs["Window"], offset.inputs[0])
    scale = node("VectorMath", -470, 0)
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = (1 / frames, 1, 1)
    link(offset.outputs[0], scale.inputs[0])
    texture = node("TexImage", -250, 0)
    texture.image = strip
    texture.interpolation = "Closest"
    link(scale.outputs[0], texture.inputs[0])
    emission = node("Emission", 100, 0)
    link(texture.outputs["Color"], emission.inputs[0])
    link(emission.outputs[0], node("OutputMaterial", 330, 0).inputs[0])

    # Preserve fractional coverage on Earth's rim even at one sample.
    mask = bpy.context.view_layer.aovs.add()
    mask.name = "Coverage"
    mask.type = "VALUE"
    output = node("OutputAOV", 100, -220)
    output.aov_name = mask.name
    link(texture.outputs["Alpha"], output.inputs["Value"])
    comp = bpy.data.node_groups.new("Sprite alpha", "CompositorNodeTree")
    scene.compositing_node_group = comp
    comp.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    layers = comp.nodes.new("CompositorNodeRLayers")
    alpha = comp.nodes.new("CompositorNodeSetAlpha")
    alpha.location.x = 300
    result = comp.nodes.new("NodeGroupOutput")
    result.location.x = 550
    comp.links.new(layers.outputs["Image"], alpha.inputs["Image"])
    comp.links.new(layers.outputs[mask.name], alpha.inputs["Alpha"])
    comp.links.new(alpha.outputs[0], result.inputs[0])
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / f"{name}.blend"))


for i in range(7):
    build(i)
