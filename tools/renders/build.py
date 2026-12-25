"""Generate editable Blender models. Run via render.py."""

import json
import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bpy as b

HERE = Path(__file__).resolve().parent
LAYOUT = json.loads((HERE / "layout.json").read_text())


def group(name):
    global collection
    collection = b.data.collections.new(name)
    scene.collection.children.link(collection)


def finish(name, obj, mat):
    obj.data.materials.append(mat)
    collection.objects.link(obj)
    return obj


def mesh(name, vertices, faces, mat):
    data = b.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    return finish(name, b.data.objects.new(name, data), mat)


def box(name, x, y, z, w, d, h, mat, angle=0, bevel=0.025, taper=1):
    """Bottom anchored. Taper affects only the top perimeter."""
    points = [
        (i * w * k / 2, j * d * k / 2, height)
        for k, height in [(1, 0), (taper, h)]
        for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ]
    sides = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
    obj = mesh(name, points, [(3, 2, 1, 0), (4, 5, 6, 7)] + sides, mat)
    obj.location = (x, y, z)
    obj.rotation_euler.z = angle
    if bevel:
        mod = obj.modifiers.new("Machined edges", "BEVEL")
        mod.width = min(bevel, min(w, d, h) * 0.21)
        mod.segments = 2
    return obj


def radial(name, x, y, z, radius, a, length, width, height, mat, **kw):
    return box(
        name, x + radius * cos(a), y + radius * sin(a), z, length, width, height, mat, a, **kw
    )


def lathe(name, x, y, profile, mat, n=48, closed=False):
    """Profile runs upwards along the outside and optionally down the bore."""
    v = [
        (r * cos((i + 0.5) * tau / n), r * sin((i + 0.5) * tau / n), z)
        for r, z in profile
        for i in range(n)
    ]
    faces = []
    for j in range(len(profile) if closed else len(profile) - 1):
        k = (j + 1) % len(profile)
        for i in range(n):
            m = (i + 1) % n
            faces.append((j * n + i, j * n + m, k * n + m, k * n + i))
    if not closed:
        faces += [tuple(reversed(range(n))), tuple(range(len(v) - n, len(v)))]
    obj = mesh(name, v, faces, mat)
    obj.location = (x, y, 0)
    if n >= 32:
        for p in obj.data.polygons:
            p.use_smooth = len(p.vertices) == 4 and abs(p.normal.z) < 0.98
        mod = obj.modifiers.new("Crisp rims", "EDGE_SPLIT")
        mod.split_angle = 0.45
    return obj


def drum(x, y, z, r, h, mat, top=None, n=48, name="Drum"):
    return lathe(name, x, y, [(r, z), (top if top is not None else r, z + h)], mat, n)


def ring(x, y, z, r, w, h, mat, n=48):
    return lathe("Collar", x, y, [(r, z), (r, z + h), (r - w, z + h), (r - w, z)], mat, n, True)


def dome(x, y, z, r, h, mat):
    return lathe(
        "Radome",
        x,
        y,
        [(r * cos(i * pi / 16), z + h * sin(i * pi / 16)) for i in range(8)] + [(0.025 * r, z + h)],
        mat,
    )


def tube(name, paths, r, mat):
    data = b.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = r
    data.bevel_resolution = 1
    for path in paths:
        line = data.splines.new("POLY")
        line.points.add(len(path) - 1)
        for p, xyz in zip(line.points, path):
            p.co = (*xyz, 1)
    return finish(name, b.data.objects.new(name, data), mat)


def label(txt, x, y, z, size, mat, a=0):
    data = b.data.curves.new(txt, "FONT")
    data.body = txt
    data.size = size
    data.align_x = data.align_y = "CENTER"
    data.offset = 0.006
    data.extrude = 0.002
    obj = finish(txt, b.data.objects.new(txt, data), mat)
    obj.location = (x, y, z)
    obj.rotation_euler.z = a


def paint(name, c, metal=0.25, rough=0.4, light=0):
    mat = b.data.materials.new(name)
    mat.diffuse_color = (*c, 1)
    mat.use_nodes = True
    t = mat.node_tree
    p = t.nodes.get("Principled BSDF").inputs
    p["Metallic"].default_value = metal
    p["Roughness"].default_value = rough
    p["Base Color"].default_value = (*c, 1)
    if light:
        p["Emission Color"].default_value = (*c, 1)
        p["Emission Strength"].default_value = light
        return mat

    def node(kind, x, y):
        a = t.nodes.new("ShaderNode" + kind)
        a.location = (x, y)
        return a

    uv = node("TexCoord", -1050, 0)
    noise = node("TexNoise", -820, 0)
    noise.inputs["Scale"].default_value = 9
    ramp = node("ValToRGB", -570, 180)
    for e, k in zip(ramp.color_ramp.elements, [0.53, 1.38]):
        e.color = (*[v * k for v in c], 1)
    bump = node("Bump", -300, -180)
    bump.inputs["Strength"].default_value = 0.23
    bump.inputs["Distance"].default_value = 0.022
    t.links.new(uv.outputs["Object"], noise.inputs[0])
    t.links.new(noise.outputs[0], ramp.inputs[0])
    t.links.new(ramp.outputs[0], p["Base Color"])
    t.links.new(noise.outputs[0], bump.inputs["Height"])
    t.links.new(bump.outputs[0], p["Normal"])
    if metal == 0:
        # Long rain streaks above the finer pores in the cast material.
        stretch = node("VectorMath", -850, 510)
        stretch.operation = "MULTIPLY"
        stretch.inputs[1].default_value = (5, 5, 0.32)
        weather = node("TexNoise", -630, 550)
        weather.inputs["Scale"].default_value = 1.9
        weather.inputs["Detail"].default_value = 4
        mix = node("Math", -400, 530)
        mix.operation = "MULTIPLY"
        t.links.new(uv.outputs["Object"], stretch.inputs[0])
        t.links.new(stretch.outputs[0], weather.inputs[0])
        t.links.new(weather.outputs[0], mix.inputs[0])
        t.links.new(noise.outputs[0], mix.inputs[1])
        t.links.new(mix.outputs[0], ramp.inputs[0])
        ramp.color_ramp.elements[1].position = 0.53
        bump.inputs["Distance"].default_value = 0.034
    return mat


def palette():
    global ivory, steel, dark, blue, glass, rust, gold, moss, teal, amber, ice, tile, stone
    ivory = paint("Precast limestone", (0.49, 0.463, 0.404), 0, 0.87)
    steel = paint("Galvanized steel", (0.225, 0.234, 0.238), 0.48, 0.51)
    dark = paint("Blackened iron", (0.042, 0.045, 0.048), 0.37, 0.59)
    blue = paint("Slag concrete", (0.176, 0.19, 0.183), 0, 0.88)
    glass = paint("Smoke glass", (0.035, 0.064, 0.073), 0.42, 0.21)
    rust = paint("Red oxide primer", (0.245, 0.048, 0.027), 0.11, 0.69)
    gold = paint("Patinated bronze", (0.269, 0.164, 0.081), 0.52, 0.53)
    moss = paint("Steppe grass", (0.092, 0.125, 0.055), 0, 0.88)
    teal = paint("Oxidized copper", (0.069, 0.13, 0.119), 0.38, 0.49)
    amber = paint("Tungsten", (0.88, 0.51, 0.24), 0, 0.37, 0.72)
    ice = paint("Fluorescent", (0.36, 0.52, 0.51), 0, 0.37, 0.63)
    tile = paint("Bitumen", (0.09, 0.094, 0.099), 0, 0.82)
    stone = paint("Board formed concrete", (0.32, 0.297, 0.258), 0, 0.92)


def podium():
    group("Service podium")
    box("Undercroft", 0, 0, -0.47, 9.84, 9.84, 0.37, dark)
    box("Footing", 0, 0, -0.52, 10, 10, 0.091, steel)
    for i in range(4):
        a = i * pi / 2
        for j in range(-6, 7):
            x, y = 4.935 * cos(a) - j * 0.756 * sin(a), 4.935 * sin(a) + j * 0.756 * cos(a)
            box("Retaining panel", x, y, -0.422, 0.105, 0.716, 0.246, blue if j % 3 else steel, a)
            if j % 3:
                for h in [-0.36, -0.29]:
                    box(
                        "Vent",
                        x + 0.054 * cos(a),
                        y + 0.054 * sin(a),
                        h,
                        0.025,
                        0.565,
                        0.036,
                        dark,
                        a,
                        0,
                    )
            else:
                box(
                    "Guide",
                    x + 0.057 * cos(a),
                    y + 0.057 * sin(a),
                    -0.32,
                    0.029,
                    0.26,
                    0.04,
                    steel,
                    a,
                )


def pad(code, base=None):
    podium()
    group("Landing deck")
    box("Foundation", 0, 0, -0.19, 10, 10, 0.13, dark)
    for i in range(5):
        for j in range(5):
            box("Panel", 2 * i - 4, 2 * j - 4, -0.06, 1.976, 1.976, 0.06, base or tile)
    for k in (-1, 1):
        box("Edge", 0, k * 4.89, 0.002, 9.8, 0.044, 0.012, steel)
        box("Edge", k * 4.89, 0, 0.002, 0.044, 9.8, 0.012, steel)
        for side in (-1, 1):
            x, y = k * 4.61, side * 4.61
            box("Guide", x, y, 0.003, 0.55, 0.23, 0.058, dark)
            box("Marker", x, y, 0.061, 0.21, 0.05, 0.017, amber)
            for j in range(3):
                box("Caution", k * (3.4 + j * 0.26), y, 0.003, 0.13, 0.34, 0.012, rust, -0.42, 0)
    label(code, 0, -4.58, 0.02, 0.21, steel)
    label(code, 0, 4.58, 0.02, 0.21, steel, pi)


def block(x, y, z, w, d, h, levels=2, a=0, mat=None):
    """Ribbon windows wrap all four faces of a modular service block."""
    mat = mat or ivory
    dh = h / levels
    for i in range(levels):
        u = z + i * dh
        box("Fascia", x, y, u, w, d, dh * 0.41, mat, a)
        box("Windows", x, y, u + dh * 0.41, w * 0.93, d * 0.93, dh * 0.46, glass, a)
        box("Eaves", x, y, u + dh * 0.87, w, d, dh * 0.13, steel, a)
    for side in range(4):
        width, depth = (w, d) if side % 2 == 0 else (d, w)
        count = max(1, round(width / 0.31))
        r = a + side * pi / 2
        for j in range(count + 1):
            dx = (j / count - 0.5) * (width - 0.09)
            dy = (depth - 0.07) / 2
            box(
                "Mullion",
                x + dx * cos(r) - dy * sin(r),
                y + dx * sin(r) + dy * cos(r),
                z,
                0.042,
                0.16,
                h,
                steel,
                r,
                0,
            )


def mast(x, y, z, h):
    drum(x, y, z, 0.085, h, steel, 0.034)
    drum(x, y, z + h, 0.046, 0.085, amber)


def tank(x, y, r, h, mat=None, z=0):
    mat = mat or steel
    drum(x, y, z, r, h, mat, name="Storage silo")
    for t in (0.08, 0.82):
        ring(x, y, z + h * t, r + 0.016, 0.045, 0.064, dark)
    drum(x, y, z + h, r, 0.10, mat, r * 0.82)
    ring(x, y, z + h + 0.1, r * 0.73, 0.05, 0.035, gold)
    drum(x, y, z + h + 0.1, r * 0.32, 0.052, dark)


def academy():
    pad("AC   01", moss)
    group("Quadrangle")
    box("Paving", 0, 0, 0.01, 8.5, 8.5, 0.056, stone)
    for k in (-1, 1):
        for j in (-1, 1):
            x, y = k * 1.15, j * 1.15
            box("Garden curb", x, y, 0.066, 1.58, 1.58, 0.06, ivory)
            box("Lawn", x, y, 0.126, 1.48, 1.48, 0.018, moss)
            for u, v in [(1.5, 1.48), (0.77, 1.52), (1.52, 0.73)]:
                drum(k * u, j * v, 0.14, 0.035, 0.29, stone)
                for n in range(3):
                    drum(
                        k * u,
                        j * v,
                        0.31 + n * 0.135,
                        0.226 - n * 0.043,
                        0.25,
                        moss,
                        0.046,
                        12,
                        "Cypress",
                    )
    drum(0, 0, 0.067, 0.71, 0.086, ivory)
    drum(0, 0, 0.153, 0.62, 0.022, teal)
    ring(0, 0, 0.175, 0.61, 0.034, 0.045, gold)
    drum(0, 0, 0.175, 0.21, 0.12, steel)
    drum(0, 0, 0.295, 0.13, 0.72, gold, 0.024, 6, "Gnomon")

    # Each storey spans the four sides only. The courtyard is open to ground level.
    for i, name in enumerate(["East", "North", "West", "South"]):
        group(name + " cloister")
        a = i * pi / 2

        def wing(name, r, t, z, d, w, h, m, a=a):
            return box(name, r * cos(a) - t * sin(a), r * sin(a) + t * cos(a), z, d, w, h, m, a)

        width = 7.84 if i % 2 else 4.44
        for level in range(3):
            z = 0.066 + level * 0.413
            wing("Stone course", 3.07, 0, z, 1.70, width, 0.148, stone)
            wing("Ribbon glazing", 3.07, 0, z + 0.148, 1.66, width, 0.206, glass)
            wing("Cornice", 3.07, 0, z + 0.354, 1.81, width, 0.059, ivory)
        for r, w, n in [(3.932, 7.8, 30), (2.21, 4.41, 17)]:
            for j in range(n + 1):
                wing(
                    "Pier",
                    r,
                    w * (j / n - 0.5),
                    0.066,
                    0.093,
                    0.079 if j % 3 == 0 else 0.036,
                    1.24,
                    ivory if j % 3 == 0 else steel,
                )
        wing("Roof", 3.07, 0, 1.305, 1.7, width, 0.093, tile)
        for r, w in [(3.94, 7.95), (2.20, 4.42)]:
            wing("Parapet", r, 0, 1.398, 0.09, w, 0.104, blue)
            wing("Coping", r, 0, 1.502, 0.11, w, 0.024, gold)
        if i != 1:
            for k in [-1, 1]:
                wing("Skylight frame", 3.07, k * 1.44, 1.398, 0.59, 1.21, 0.057, steel)
                for j in range(6):
                    wing(
                        "Skylight",
                        3.07,
                        k * 1.44 + (j - 2.5) * 0.19,
                        1.455,
                        0.49,
                        0.157,
                        0.028,
                        glass,
                    )
        if i % 2:
            for j in range(7):
                wing("Stair", 4.86 - 0.119 * j, 0, 0.022, 0.12, 2.18, 0.047 + 0.024 * j, ivory)
            wing("Portal", 3.985, 0, 0.195, 0.112, 1.89, 0.553, dark)
            for j in range(8):
                wing("Door", 4.05, (j - 3.5) * 0.196, 0.207, 0.03, 0.171, 0.29, glass)
                wing("Transom", 4.06, (j - 3.5) * 0.196, 0.53, 0.032, 0.162, 0.046, amber)
            for j in [-3, -2, 2, 3]:
                wing("Portico", 4.17, j * 0.32, 0.192, 0.155, 0.147, 0.721, ivory)
            wing("Canopy", 4.13, 0, 0.913, 0.64, 2.32, 0.137, blue)
            wing("Frieze", 4.46, 0, 0.971, 0.03, 2.31, 0.054, gold)

    group("Corner stair cores")
    for x in [-3.54, 3.54]:
        for y in [-3.54, 3.54]:
            box("Stair core", x, y, 0.067, 0.97, 0.97, 1.607, ivory)
            box("Cap", x, y, 1.674, 1.01, 1.01, 0.082, stone)
            box("Shaft", x, y, 1.756, 0.81, 0.81, 0.051, tile)
            for j in [-1, 0, 1]:
                box("Light slit", x + j * 0.18, y * 1.138, 0.24, 0.055, 0.025, 1.28, dark)
                box("Light slit", x * 1.138, y + j * 0.18, 0.24, 0.025, 0.055, 1.28, dark)
    group("Great hall")
    y = 3.04
    drum(0, y, 1.398, 1.34, 0.17, blue)
    for i in range(3):
        z = 1.568 + i * 0.416
        drum(0, y, z, 1.27, 0.313, glass)
        drum(0, y, z + 0.313, 1.35, 0.103, blue)
    for i in range(40):
        radial("Sun screen", 0, y, 1.568, 1.295, tau * i / 40, 0.18, 0.085, 1.248, ivory)
    ring(0, y, 2.816, 1.42, 0.36, 0.119, stone)
    drum(0, y, 2.816, 1.22, 0.186, steel, 0.98)
    drum(0, y, 3.002, 0.62, 0.457, ivory, 0.431)
    ring(0, y, 3.459, 0.44, 0.108, 0.062, gold)
    dome(0, y, 3.459, 0.324, 0.13, glass)


def reactor(fuel):
    pad("PU   07" if fuel else "FE   03", blue if fuel else stone)
    group("Containment")
    m = teal if fuel else gold
    shell = ivory if fuel else stone
    x = -0.26 if fuel else 0.26
    for r, z, h, t, material in [
        (3.04, 0, 0.35, 3.04, dark),
        (3.1, 0.35, 0.32, 2.8, shell),
        (2.75, 0.67, 0.55, 2.75, m),
        (2.93, 1.22, 0.42, 2.75, shell),
        (2.75, 1.64, 0.68, 2.43, m),
        (2.45, 2.32, 0.24, 2.24, shell),
    ]:
        drum(x, 0, z, r, h, material, t, 8, "Shield course")
    for i in range(8):
        a = tau * i / 8
        radial("Intake", x, 0, 1.11, 2.7, a, 0.45, 0.76, 0.53, dark)
        radial("Indicator", x, 0, 1.32, 2.935, a, 0.025, 0.53, 0.074, ice if fuel else amber)
        radial("Lock", x, 0, 1.72, 2.4, a, 0.31, 0.62, 0.53, shell, taper=0.75)
    ring(x, 0, 2.56, 2.05, 0.61, 0.19, m)
    h = 4.14 if fuel else 3.39
    lathe(
        "Open furnace",
        x,
        0,
        [(1.7, 2.56), (1.39, h), (1.11, h), (1.04, 2.57)],
        dark if fuel else gold,
        64,
        True,
    )
    ring(x, 0, h, 1.4, 0.28, 0.09, teal if fuel else stone)
    drum(x, 0, 2.57, 1.08, 0.02, dark)
    ring(x, 0, 2.595, 0.82, 0.115, 0.028, ice if fuel else amber)
    for i in range(8):
        a = (i + 0.5) * tau / 8
        radial("Abutment", x, 0, 0.026, 2.913, a, 1.14, 0.63, 1.94, stone, taper=0.49)
        radial("Dorsal plate", x, 0, 1.966, 2.913, a, 0.58, 0.33, 0.082, steel)
    ring(x, 0, 2.534, 2.24, 0.16, 0.128, ivory, 8)
    group("Refinery")
    k = 1 if fuel else -1
    block(k * 3.65, 1.48, 0, 1.89, 3.36, 1.31)
    block(k * 3.65, 1.62, 1.31, 1.52, 2.24, 0.77, 1)
    box("Stack", k * 3.65, 1.65, 2.08, 1.36, 1.44, 1.96, shell, taper=0.58)
    box("Cap", k * 3.65, 1.65, 4.04, 0.87, 0.87, 0.18, steel)
    mast(k * 3.65, 1.65, 4.22, 0.67)
    for y in [-0.51, -1.06, -1.61]:
        box("Heat sink", k * 3.62, y, 0, 1.64, 0.5, 0.64, steel)
    for j in (-1, 1):
        tank(j * 3.23, -3.5, 0.69, 1.28, m)
    tank(-k * 3.23, 3.5, 0.69, 1.28, m)
    tank(-k * 4.02, 2.26, 0.66, 1.19, m)
    tank(k * 2.04, -4.05, 0.56, 1.07, m)
    for y in [-1, 1]:
        box("Feed", x, y * 3.63, 0.013, 1.35, 1.78, 0.21, dark)
        for j in [-1, 1]:
            box("Rail", x + j * 0.54, y * 3.63, 0.223, 0.08, 1.78, 0.057, m)


def extra():
    pad("EX   02")
    group("Exchange hall")
    for k in [-1, 1]:
        box("Overhang", 0, k * 1.99, 1.762, 4.98, 0.93, 0.328, ivory)
        for j in [-1, 1]:
            box("Gate pier", 1.19 * j, k * 1.98, 0, 0.69, 1.27, 1.762, stone, taper=0.68)
    box("Hall", 0, 0, 0.1, 5.75, 3.91, 1.78, blue, taper=0.84)
    block(0, 0, 1.86, 4.93, 3.47, 0.63, 1, mat=steel)
    for k in (-1, 1):
        box("Ramp", 0, k * 2.15, 0.04, 1.22, 1.1, 0.8, steel, taper=0.72)
        box("Gate", 0, k * 1.92, 0.75, 1, 0.13, 0.8, dark)
        box("Gate light", 0, k * 2, 1.49, 0.88, 0.06, 0.08, amber)
        box("Spine", 0, k * 0.76, 2.49, 5.09, 0.41, 0.3, steel)
    for i in range(12):
        box("Radiator", -2.2 + i * 0.4, 0, 2.5, 0.18, 0.93, 0.13, dark)
    for k in (-1, 1):
        for j in (-1, 1):
            x, y = k * 3.13, j * 2.81
            group(f"Fractionator {k} {j}")
            drum(x, y, 0, 1.53, 0.42, steel, n=8)
            drum(x, y, 0.42, 1.31, 1.6, blue, 1.12, 12)
            drum(x, y, 2.02, 1.16, 1.46, steel, 0.71, 12)
            drum(x, y, 3.48, 0.75, 0.32, rust, 0.62)
            drum(x, y, 3.8, 0.61, 0.51, dark, 0.39)
            ring(x, y, 4.31, 0.41, 0.11, 0.09, gold)
            for h, r in [(0.47, 1.49), (1.52, 1.53), (2.08, 1.18), (3.39, 0.8)]:
                ring(x, y, h, r, 0.12, 0.098, steel if h < 2 else dark, 12)
            paths = []
            for i in range(8):
                a = i * pi / 4
                c, s = cos(a), sin(a)
                paths.append(
                    [
                        (x + 1.48 * c, y + 1.48 * s, 0.39),
                        (x + 1.48 * c, y + 1.48 * s, 1.6),
                        (x + 0.74 * c, y + 0.74 * s, 3.58),
                        (x + 0.43 * c, y + 0.43 * s, 4.31),
                    ]
                )
                paths.append(
                    [
                        (x + 1.48 * c, y + 1.48 * s, 0.54),
                        (x + 1.48 * cos(a + pi / 4), y + 1.48 * sin(a + pi / 4), 1.53),
                    ]
                )
                radial("Indicator", x, y, 1.72, 1.22, a, 0.075, 0.25, 0.105, amber)
            tube("External frame", paths, 0.065, stone)


def factory():
    pad("MF   05")
    for k in (-1, 1):
        group("Fabricator " + str(k))
        x, y = 1.84, k * 2.37
        drum(x, y, 0, 2.25, 0.34, steel, n=8)
        drum(x, y, 0.34, 2.08, 1.26, ivory, 1.77, 8)
        for i in range(3):
            drum(x, y, 1.6 + i * 0.36, 1.73, 0.19, glass, n=8)
            drum(x, y, 1.79 + i * 0.36, 1.75, 0.17, ivory, n=8)
        drum(x, y, 2.68, 1.65, 0.37, steel, 1.26, 8)
        drum(x, y, 3.05, 1.17, 1.19, ivory, 0.82, 8)
        ring(x, y, 4.24, 0.87, 0.24, 0.16, steel, 8)
        drum(x, y, 4.24, 0.62, 0.03, dark)
        for i in range(8):
            a = i * pi / 4
            radial("Buttress", x, y, 0.28, 1.93, a, 0.89, 0.76, 1.56, stone, taper=0.54)
            radial("Stripe", x, y, 1.26, 1.73, a, 0.12, 0.69, 0.16, rust)
            tube(
                "Duct",
                [
                    [
                        (x + 1.12 * cos(a), y + 1.12 * sin(a), 3.05),
                        (x + 0.81 * cos(a), y + 0.81 * sin(a), 4.24),
                    ]
                ],
                0.069,
                steel,
            )
    block(1.84, 0, 1.12, 2.29, 2.18, 1.34, 2, mat=steel)
    for k in [-1, 1]:
        box("Bridge beam", 1.84 + 1.12 * k, 0, 0.92, 0.37, 2.69, 0.5, stone)
        box("Truss seat", 1.84 + 1.12 * k, 0, 0, 0.72, 1.39, 0.93, ivory, taper=0.64)
    group("Workshops")
    for i in range(3):
        block(-3.1, 2.65, i * 0.78, 2.68 - 0.56 * i, 3.03 - 0.61 * i, 0.78, 1)
    box("Penthouse", -3.1, 2.65, 2.34, 1.24, 1.51, 0.67, steel, taper=0.77)
    mast(-3.1, 2.65, 3.01, 0.38)
    for y in [-0.34, -1.92, -3.5]:
        tank(-3.32, y, 0.716, 1.11)
        ring(-3.32, y, 0.91, 0.74, 0.055, 0.11, rust)
        dome(-3.32, y, 1.21, 0.52, 0.31, ivory)
    for j in range(5):
        box("Track", -1.6, -3.68 + 0.95 * j, 0.015, 0.82, 0.72, 0.075, dark)
        box("Guide", -1.6, -3.68 + 0.95 * j, 0.09, 0.68, 0.083, 0.04, amber)


def laboratory():
    pad("LAB   06", steel)
    group("Research gardens")
    for x, y, r in [(2.25, 2.44, 1.6), (2.58, -0.61, 1.23), (-0.53, 2.67, 1.04)]:
        drum(x, y, 0.004, r, 0.051, moss)
        ring(x, y, 0.055, r, 0.038, 0.026, ivory)
    for i, (x, y, w, d) in enumerate([(1, -2.99, 5.27, 1.55), (-2.97, 0.64, 1.55, 5.06)]):
        box("Verge", x, y, 0.01, w + 0.54, d + 0.54, 0.12, moss)
        block(x, y, 0.13, w, d, 1.55, 2)
        box("Roof", x, y, 1.68, w + 0.07, d + 0.07, 0.12, ivory)
        box("Vent", x, y, 1.8, w * 0.52, d * 0.52, 0.21, steel)
        for j in range(5):
            box(
                "Grille",
                x + (j - 2) * 0.33 * (1 - i),
                y + (j - 2) * 0.33 * i,
                2.01,
                0.18 if not i else 0.61,
                0.61 if not i else 0.18,
                0.063,
                ivory,
            )
    group("Observatory")
    x, y = -2.24, -2.24
    a = -pi / 4
    block(x, y, 0, 4.1, 2.4, 1.62, 2, a)
    for i in range(10):
        z = 1.62 + i * 0.51
        d = 2.06 - 0.10 * i
        block(x, y, z, 3.46 - 0.045 * i, d, 0.51, 1, a, steel if i in (0, 4, 9) else ivory)
    for k in [-1, 1]:
        radial(
            "End cap",
            x,
            y,
            1.62,
            1.52,
            a + (pi if k < 0 else 0),
            0.51,
            2.13,
            5.1,
            ivory,
            taper=0.56,
        )
    for k in [-1, 1]:
        radial(
            "Stair shaft",
            x,
            y,
            0.02,
            1.72,
            a + (pi if k < 0 else 0),
            0.71,
            1.83,
            6.69,
            stone,
            taper=0.73,
        )
    box("Crown", x, y, 6.72, 4.36, 1.92, 0.28, ivory, a)
    for j in [-0.65, 0.18]:
        dome(x + j * cos(a), y + j * sin(a), 7, 0.37, 0.37, ivory)
    mast(x + 0.81, y - 0.81, 7, 1.02)


def organic():
    pad("BIO   08")
    group("Synthesis column")
    drum(0, 0, 0, 3.34, 0.42, blue)
    ring(0, 0, 0.42, 3.28, 1.01, 0.31, steel)
    for i in range(16):
        a = tau * i / 16
        radial("Port", 0, 0, 0.3, 3.28, a, 0.21, 0.76, 0.27, glass)
        radial("Cover", 0, 0, 0.73, 2.84, a, 0.89, 0.8, 0.12, ivory)
    drum(0, 0, 0.42, 2.12, 0.82, teal, 1.77)
    drum(0, 0, 1.24, 1.68, 0.38, steel, 1.38)
    drum(0, 0, 1.62, 1.29, 4.91, teal, 1.02)
    drum(0, 0, 6.53, 1.07, 0.76, steel, 0.68)
    drum(0, 0, 7.29, 0.69, 0.98, blue, 0.58)
    for i in range(8):
        a = i * pi / 4
        radial("Flying pier", 0, 0, 0.82, 1.65, a, 0.96, 0.48, 2.68, stone, taper=0.29)
        radial(
            "Shield", 0, 0, 1.62, 1.15, a, 0.65, 0.73, 4.98, ivory if i % 2 else blue, taper=0.81
        )
        radial("Strip", 0, 0, 6.61, 0.97, a, 0.12, 0.36, 0.12, ice)
        radial("Crown fin", 0, 0, 7.19, 0.68, a, 0.18, 0.21, 1.09, teal, taper=0.46)
    ring(0, 0, 8.27, 0.59, 0.15, 0.085, steel)
    group("Control arc")
    for i in range(5):
        a = pi - i * pi / 8
        block(3.98 * cos(a), 3.98 * sin(a), 0, 1.58, 1.21, 1.35, 2, a - pi / 2)
    mast(-3.98, 0, 1.35, 1.08)
    for x, y in [(3.66, -2.9), (2.46, -3.86), (3.6, 2.96), (-3.5, -3.47)]:
        tank(x, y, 0.66, 1.03, teal)


def riidium():
    pad("RI   09", dark)
    group("Perimeter")
    for x in [-4.49, 4.49]:
        for y in [-4.49, 4.49]:
            box("Post", x, y, 0, 0.62, 0.62, 1.11, ivory)
            box("Marker", x, y, 1.11, 0.35, 0.35, 0.09, amber)
    for i in range(4):
        a = i * pi / 2
        for j in range(7):
            x, y = 4.58 * cos(a) - (j - 3) * 1.18 * sin(a), 4.58 * sin(a) + (j - 3) * 1.18 * cos(a)
            box("Blast wall", x, y, 0, 0.38, 1.15, 0.77, stone, a)
            box("Coping", x, y, 0.77, 0.43, 1.16, 0.09, ivory, a)
    group("Separation tower")
    for k in [-1, 1]:
        box("Lift shaft", 3.45 + 0.768 * k, -0.99, 0.01, 0.45, 1.64, 5.67, stone, taper=0.52)
    box("Transfer floor", 3.45, -0.99, 2.64, 2.32, 2.18, 0.28, ivory)
    block(3.28, -2.83, 0, 2.25, 2.7, 1.98, 3)
    block(3.28, -1.28, 1.98, 1.34, 1.48, 0.92, 1)
    box("Riser", 3.45, -0.99, 0, 1.45, 1.66, 4.03, steel, taper=0.65)
    for i in range(8):
        z = 2.82 + 0.414 * i
        w = 1.46 - 0.092 * i
        block(3.45, -0.99, z, w, w, 0.414, 1, mat=ivory if i % 3 else rust)
    mast(3.45, -0.99, 6.132, 0.58)
    block(-2.82, 3.44, 0, 2.69, 1.44, 1.38, 2)
    block(-3.61, 2.07, 0, 1.16, 1.3, 0.8, 1)
    group("Feed lines")
    for k in [-1, 1]:
        path = [
            (-2.3, 3.44, 1.18),
            (-1.43, 2.59, 1.18),
            (-0.37, 1.15, 0.81),
            (1.59, 0.42, 0.81),
            (2.29, -0.95, 1.39),
            (3.38, -1.15, 1.39),
        ]
        tube("Conduit", [[(x + k * 0.116, y + k * 0.122, z) for x, y, z in path]], 0.139, steel)
    for x, y in [(-0.37, 1.15), (1.59, 0.42)]:
        box("Trestle", x, y, 0, 0.52, 0.5, 0.74, rust)
    for x in [-2.17, -0.66]:
        for y in [-3.6, -2.58, -1.56]:
            o = drum(0, 0, -0.68, 0.41, 1.36, steel, name="Pressure vessel")
            o.location = (x, y, 0.49)
            o.rotation_euler.y = pi / 2
            for k in [-1, 1]:
                band = drum(0, 0, -0.065, 0.43, 0.13, blue)
                band.location = (x + k * 0.39, y, 0.49)
                band.rotation_euler.y = pi / 2
    for x in [1.14, 2.68]:
        tank(x, 3.18, 0.69, 1.54)


def spaceport():
    pad("SP   10")
    group("Taxiways")
    for y in [-2.34, 2.34]:
        box("Lane", 0, y, 0.005, 5, 0.73, 0.04, steel)
    for x in [-2.34, 2.34]:
        box("Lane", x, 0, 0.005, 0.73, 5, 0.04, steel)
    for n, (x, y) in enumerate([(-2.34, -2.34), (2.34, -2.34), (2.34, 2.34)]):
        group("Landing pad " + str(n + 1))
        drum(x, y, 0, 1.52, 0.78, blue)
        for i in range(24):
            a = tau * i / 24
            radial("Fin", x, y, 0.06, 1.59, a, 0.56, 0.163, 0.71, stone)
        drum(x, y, 0.78, 1.87, 0.23, steel, 1.96)
        drum(x, y, 1.01, 1.96, 0.12, dark)
        ring(x, y, 1.13, 1.81, 0.054, 0.014, ivory)
        ring(x, y, 1.13, 1.19, 0.057, 0.014, gold)
        for i in range(16):
            a = tau * i / 16
            radial("Pad light", x, y, 1.134, 1.89, a, 0.068, 0.14, 0.025, amber)
        label("0" + str(n + 1), x, y, 1.14, 1.05, ivory, pi / 2)
        for k in [-1, 1]:
            box(
                "Chevron", x - 0.82, y + k * 0.43, 1.14, 0.56, 0.138, 0.015, rust, pi / 2 - k * 0.51
            )
    group("Traffic control")
    x, y = -2.34, 2.34
    block(x, y, 0, 2.29, 2.49, 1.22, 2)
    for i in range(7):
        block(
            x, y, 1.22 + 0.544 * i, 1.63 - 0.094 * i, 1.29, 0.544, 1, mat=steel if i % 3 else ivory
        )
    block(x, y, 5.028, 2.53, 2.07, 0.81, 1)
    for k in [-1, 1]:
        box("Lift bank", x + k * 0.81, y, 1.22, 0.64, 1.73, 3.807, stone, taper=0.62)
    box("Control deck", x, y, 4.839, 2.74, 2.23, 0.189, ivory)
    for k in [-1, 1]:
        box("Aerial", x + k * 0.54, y, 5.838, 0.26, 0.62, 0.93, steel, taper=0.41)
        mast(x + k * 0.54, y, 6.768, 0.4 if k == 1 else 0.74)
    for k in [-1, 1]:
        for j in [-1, 1]:
            for a, c in [(k * 0.51, j * 4.03), (j * 4.03, k * 0.51)]:
                dome(a, c, 0.012, 0.45, 0.31, ivory)


def transfer():
    pad("TR   11", blue)
    group("Transit hub")
    drum(0, 0, 0, 3.11, 0.41, steel)
    drum(0, 0, 0.41, 3.25, 0.73, ivory, 3.02)
    drum(0, 0, 1.14, 3.06, 0.42, glass)
    ring(0, 0, 1.56, 3.17, 0.4, 0.16, steel)
    lathe(
        "Glass canopy",
        0,
        0,
        [(2.98, 1.72), (2.72, 2.19), (2.24, 2.61), (1.53, 2.96), (0.78, 3.11)],
        glass,
        64,
    )
    for r, z in [(2.75, 2.17), (2.25, 2.59), (1.58, 2.93)]:
        ring(0, 0, z, r, 0.085, 0.082, steel)
    for i in range(24):
        a = tau * i / 24
        radial("Panel", 0, 0, 0.21, 3.14, a, 0.73, 0.64, 0.87, stone, taper=0.76)
        radial("Column", 0, 0, 1.14, 3.05, a, 0.16, 0.1, 0.45, ivory)
        if not i % 3:
            radial("Light", 0, 0, 1.22, 3.08, a, 0.18, 0.4, 0.083, ice)
        tube(
            "Meridian",
            [
                [
                    (r * cos(a), r * sin(a), z)
                    for r, z in [(3, 1.72), (2.73, 2.19), (2.24, 2.61), (1.53, 2.96), (0.78, 3.11)]
                ]
            ],
            0.046,
            ivory,
        )
    drum(0, 0, 3.11, 1.23, 0.14, steel)
    drum(0, 0, 3.25, 0.8, 0.75, ivory, 0.51)
    drum(0, 0, 4, 0.49, 0.9, blue)
    for i in range(4):
        ring(0, 0, 4.06 + 0.23 * i, 0.55, 0.14, 0.113, steel)
    dome(0, 0, 4.9, 0.43, 0.18, ice)
    for i in range(8):
        radial("Vault support", 0, 0, 0, 3.26, i * pi / 4, 0.94, 0.49, 1.74, ivory, taper=0.46)
    group("Arrivals")
    block(0, -3.44, 0, 2.28, 1.14, 1.26, 2)
    block(-3.93, 1.33, 0, 1.33, 4.15, 1.23, 2)
    block(-2.75, 3.67, 0, 3.68, 1.31, 0.96, 1)
    for i in range(4):
        box(
            "Stepped terminal",
            -3.83,
            3.42,
            i * 0.56,
            1.77 - 0.29 * i,
            1.78 - 0.24 * i,
            0.56,
            ivory if i % 2 else steel,
        )
    for x, y in [
        (-3.94, -3.82),
        (-2.72, -3.91),
        (-4.09, -2.56),
        (3.96, 3.74),
        (2.73, 3.93),
        (4.02, 2.49),
        (4.06, -2.58),
        (3.88, -3.83),
    ]:
        tank(x, y, 0.56, 0.78, steel)


def orbital():
    import orbital

    orbital.build(scene, paint, lathe, group, mesh)


def main():
    global scene
    sys.path.insert(0, str(HERE))
    import camera

    slug, tmp, samples, mode = sys.argv[sys.argv.index("--") + 1 :]
    folder = Path(tmp)
    if mode == "build":
        b.ops.wm.read_factory_settings(use_empty=True)
        scene = b.context.scene
        palette()
        if slug in ("iron", "plutonium"):
            reactor(slug == "plutonium")
        else:
            globals()[slug]()
        camera.setup(scene, slug, LAYOUT[slug])
        b.ops.wm.save_as_mainfile(filepath=str(folder / f"{slug}.blend"))
    camera.render_spin(b.context.scene, slug, folder, int(samples))


if __name__ == "__main__":
    main()
