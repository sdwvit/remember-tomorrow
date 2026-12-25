"""Battle platform. Coordinates are kilometres, including the 20 km docking span."""

from math import atan2, ceil, cos, sin, tau, pi, radians, tan
from random import Random

from mathutils import Vector


def linear_rgb(hex_color):
    # All components in these two swatches are above the linear sRGB toe.
    return tuple(((v/255 + .055)/1.055)**2.4 for v in bytes.fromhex(hex_color))


HULL = linear_rgb("3D3D29")
MINT = linear_rgb("96EFAE")


def plating(mat, color):
    """World-scale patchwork with nested shipyard panels and irregular lit decks."""
    tree = mat.node_tree
    link = tree.links.new
    mat.cycles.emission_sampling = "NONE"
    tree.nodes.clear()
    def node(kind, x, y):
        n = tree.nodes.new("ShaderNode"+kind)
        n.location = (x,y)
        return n

    pos = node("NewGeometry", -1600, 0).outputs["Position"]
    def grid(freq, y):
        mult = node("VectorMath", -1350, y)
        mult.operation = "MULTIPLY"
        link(pos, mult.inputs[0])
        mult.inputs[1].default_value = freq
        snap = node("VectorMath", -1130, y)
        snap.operation = "FLOOR"
        link(mult.outputs[0], snap.inputs[0])
        noise = node("TexWhiteNoise", -910, y)
        link(snap.outputs[0], noise.inputs[0])
        return noise.outputs[0]

    def math(op, left, right, x, y):
        n = node("Math", x, y)
        n.operation = op
        link(left, n.inputs[0])
        if isinstance(right, (int,float)):
            n.inputs[1].default_value = right
        else:
            link(right, n.inputs[1])
        return n.outputs[0]

    coarse = grid((3, 3, 6), 530)
    fine = grid((17, 17, 34), 200)
    micro = grid((73, 73, 160), -160)
    value = math("ADD", coarse, fine, -660, 460)
    value = math("MULTIPLY_ADD", value, .44, -445, 460)
    value.node.inputs[2].default_value = .48
    tint = node("VectorMath", -220, 490)
    tint.operation = "SCALE"
    tint.inputs[0].default_value = color
    link(value, tint.inputs["Scale"])
    bump = node("Bump", -220, 140)
    bump.inputs["Strength"].default_value = .27
    bump.inputs["Distance"].default_value = .003
    link(fine, bump.inputs["Height"])
    banks = math("LESS_THAN", fine, .22, -655, 10)
    cells = math("GREATER_THAN", micro, .68, -655, -190)
    lights = math("MULTIPLY", banks, cells, -410, -150)
    shader = node("BsdfPrincipled", 80, 350)
    shader.inputs["Metallic"].default_value = .32
    shader.inputs["Roughness"].default_value = .71
    shader.inputs["Emission Color"].default_value = (*[v*.0288 for v in MINT], 1)
    link(lights, shader.inputs["Emission Strength"])
    link(tint.outputs[0], shader.inputs["Base Color"])
    link(bump.outputs[0], shader.inputs["Normal"])
    link(shader.outputs[0], node("OutputMaterial", 420, 350).inputs[0])


def build(scene, paint, lathe, group, mesh):
    rng = Random(2048)
    metals = []
    for name, shade in [("Recessed olive", .42), ("Olive steel", .78),
                        ("Field olive", 1), ("Worn olive", 1.75)]:
        color = tuple(c*shade for c in HULL)
        mat = paint(name, color)
        plating(mat, color)
        metals.append(mat)
    gun, steel, grey, pale = metals
    black = paint("Hangars", (.008,.011,.016), .25, .64)
    import bpy as b

    # Pure emission avoids additive reflections washing the mint glass white.
    def mint_light(strength):
        mat = b.data.materials.new(f"Mint glass {strength:.0%}")
        mat.diffuse_color = (*[c*strength for c in MINT], 1)
        mat.use_nodes = True
        mat.cycles.emission_sampling = "NONE"
        tree = mat.node_tree
        tree.nodes.clear()
        emit = tree.nodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = (*MINT, 1)
        emit.inputs["Strength"].default_value = strength
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        output.location.x = 260
        tree.links.new(emit.outputs[0], output.inputs[0])
        return mat

    glass = [mint_light(level * 1.2) for level in (.04, .09, .16, .24, .34)]
    navigation = mint_light(.34)
    engines = mint_light(.16)
    red = paint("Mast beacons", (1,.06,.02), .2,.3,3)
    # Each batch is an editable mesh of disconnected plates and beams.
    verts, faces, ids, mats = [], [], [], []
    a = 0

    def flush(name, bevel=.09):
        obj = mesh(name, verts, faces, mats[0])
        for mat in mats[1:]:
            obj.data.materials.append(mat)
        obj.data.polygons.foreach_set("material_index", ids)
        if bevel:
            mod = obj.modifiers.new("Edge highlights", "BEVEL")
            mod.width = bevel
            mod.segments = 1
        for data in (verts, faces, ids, mats):
            data.clear()

    def block(points, mat, segments=1):
        if mat not in mats:
            mats.append(mat)
        base = len(verts)
        for x, y, z in points:
            verts.append(((x*cos(a)-y*sin(a)), (y*cos(a)+x*sin(a)), z))
        faces.append(tuple(base+i for i in (3,2,1,0)))
        for layer in range(segments):
            start = base + 4*layer
            for i in range(4):
                j = (i+1)%4
                faces.append((start+i, start+j, start+j+4, start+i+4))
        faces.append(tuple(range(base+4*segments, base+4*segments+4)))
        ids.extend([mats.index(mat)] * (4*segments+2))

    corners = [(-1,-1), (1,-1), (1,1), (-1,1)]

    def box(x, y, z, dx, dy, dz, mat, taper=1):
        block([(x+i*dx*k/2, y+j*dy*k/2, z+l*dz/2)
               for l,k in [(-1,1), (1,taper)] for i,j in corners], mat)

    def beam(p, q, w, mat):
        axis = (Vector(q)-Vector(p)).normalized()
        u = axis.orthogonal().normalized() * (w/2)
        v = axis.cross(u)
        block([Vector(end)+i*u+j*v for end in (p,q) for i,j in corners], mat)

    def sphere(name, x, y, z, radius, mat, stretch=1):
        # Rings follow latitude lines so the seams converge towards both poles.
        n = 64
        points, polys, slots = [], [], []
        for k in range(33):
            lat = pi*(k/32-.5)
            for j in range(n):
                angle = tau*j/n - a
                r = radius*cos(lat)
                u, v = x+stretch*r*cos(angle), y+r*sin(angle)
                points.append((u*cos(a)-v*sin(a), u*sin(a)+v*cos(a), z+radius*sin(lat)))
                if k:
                    p = (k-1)*n+j
                    q = (k-1)*n+(j+1)%n
                    polys.append((p,q,q+n,p+n))
                    slots.append(1 if k in (16,17) else rng.choices([0,1,2],[86,4,10])[0])
        obj = mesh(name, points, polys, mat)
        obj.data.materials.append(gun)
        obj.data.materials.append(steel)
        obj.data.polygons.foreach_set("material_index", slots)

    red.cycles.emission_sampling = "NONE"
    window_rng = Random(813)

    def window():
        # Adjacent cabins tend to share a power level, with individual variation.
        nonlocal bank
        if window_rng.random() < .2:
            bank = window_rng.randrange(1, 5)
        if window_rng.random() < .18:
            return black
        return glass[max(0, min(4, bank + window_rng.choice((-1, 0, 0, 1))))]

    bank = 3
    group("Four reactor spheres")
    core_radius = 1.77
    # Leave a 10 m seam between neighbouring spheres.
    core_offset = (2 * core_radius + .01) / (2 ** .5)
    for i in range(4):
        a = i*pi/2
        sphere("Reactor %d" % (i+1), core_offset, 0, 0, core_radius, grey)
        # Narrow groups of lit decks follow the spherical latitude lines.
        for band in (-.82, -.43, .43, .82):
            for row in range(-2, 3):
                z = band + row*.049
                r = (core_radius**2 - z**2)**.5
                for j in range(-61, 62):
                    if j % 9 == 0:
                        continue
                    lo = j*.026
                    block([(core_offset+d*cos(t), d*sin(t), h)
                           for h in (z-.011,z+.011)
                           for d,t in [(r-.014,lo),(r+.008,lo),
                                       (r+.008,lo+.017),(r-.014,lo+.017)]], window())
        for j in range(-10,11):
            t = j*.092
            box(core_offset+core_radius*cos(t), core_radius*sin(t), 0, .035, .056, .025, window())
        for s in (-1,1):
            box(core_offset,0,s*1.15,2.45,2.45,.36,steel)
    flush("Reactor mounts and window banks", 0)

    def wedge(r, outer, lo, hi, z, height, mat):
        # Give the bowed wall enough cross sections to follow the window rows.
        segments = ceil(height/.12)
        block([(d*cos(t), d*sin(t), z+height*k/segments) for k in range(segments+1)
               for d,t in [(r,lo),(outer,lo),(outer,hi),(r,hi)]], mat, segments)

    base_radius = 4.02
    deck_scale = .8
    deck_height = (3.05 - 1.21) * deck_scale
    slope = tan(radians(10))
    taper = slope * deck_height / base_radius
    roof_scale = 1 - taper
    cut_radius = .48

    def carve_sector(obj, angle):
        # Align a circular cutter with the generator of the tapered outer wall.
        radial = Vector((cos(angle), sin(angle), 0))
        axis = Vector((0, 0, 1)) - slope * radial
        center = (1 - taper/2) * base_radius * radial + Vector((0, 0, 1.21 + deck_height/2))
        b.ops.mesh.primitive_cylinder_add(vertices=96, radius=cut_radius, depth=4,
                                          location=center, rotation=axis.to_track_quat('Z', 'Y').to_euler())
        cutter = b.context.object
        mod = obj.modifiers.new("Sloping cylinder cut", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "MANIFOLD"
        mod.object = cutter
        obj.modifiers.move(len(obj.modifiers)-1, 0)
        with b.context.temp_override(object=obj, active_object=obj):
            b.ops.object.modifier_apply(modifier=mod.name)
        b.data.objects.remove(cutter, do_unlink=True)

    # The radial slots flare from a narrow root to a V at the city decks.
    root_gap, roof_gap = .028, .195
    group("Four city sectors")
    for i in range(4):
        a = i*pi/2
        start, end = roof_gap, pi/2-roof_gap
        step = (end-start)/32
        for j in range(32):
            t = start+j*step
            wedge(.39,3.91,t,t+step,1.21,1.79,gun)
            for z, depth in [(1.21,.22),(1.5,.53),(2.29,.51),(2.85,.18)]:
                wedge(3.87,4.02,t+.001,t+step-.001,z,depth,
                      rng.choice([grey,grey,steel,pale]))
            for k in range(4):
                u = t+k*step/4
                for h in (1.33, 1.62, 1.69, 1.76, 1.91, 2.4, 2.47, 2.54, 2.69, 2.92):
                    wedge(4.017,4.028,u+.0015,u+.008,h,.026,window())
                for h in (2.09,2.19):
                    wedge(3.91,3.946,u,u+.007,h,.021,window())
            for k in range(8):
                r = .41+k*.45
                wedge(r,r+.44,t+.001,t+step-.001,3,.05,rng.choice([grey,steel,grey]))
        flush(f"Sector {i+1} • armoured decks", .005)
        # Bridge walls span the entire sector height across the radial gaps.
        for r in (1.18, 2.57, 3.48):
            width = 2*tan(roof_gap)*(r+.28)+.08
            box(r,0,2.12,.48,width,1.82,steel)
            for z in (1.32,2.08,2.91):
                box(r,0,z,.56,width,.12,grey)
            for y in (-.26,.26):
                box(r+y,0,2.54,.028,width-.12,.038,window())
            for y in (-.14,0,.14):
                box(r+y,0,3.045,.06,width,.04,gun)
        flush(f"Full height bridges {i+1}", .009)
        for j in range(19):
            for k in range(19):
                x,y = .26+j*.19,.26+k*.19
                if x*x+y*y > 3.77**2 or min(x,y)<tan(roof_gap)*max(x,y)+.11:
                    continue
                # Keep whole building footprints clear of the mouth of the cut.
                along = roof_scale*((x+y)/2**.5 - base_radius)
                across = roof_scale*(x-y)/2**.5
                if along**2/(1+slope**2) + across**2 < (cut_radius+.12)**2:
                    continue
                if i%2==0 and abs(x-1.4)<.4 and abs(y-1.4)<.4:
                    continue
                if rng.random()<.18:
                    continue
                h = .065+rng.random()**3*.61
                w,d = rng.uniform(.086,.17),rng.uniform(.08,.175)
                box(x,y,3.05+h/2,w,d,h,rng.choice([steel,grey,gun,grey,pale]))
                if h>.26:
                    box(x,y,3.05+h,w*.78,d*.78,.08,steel)
                    for k2 in range(1,5):
                        box(x,y,3.05+h*k2/5,w+.004,d+.004,.012,
                            window())
                    if rng.random()<.3:
                        box(x,y,3.1+h,.018,.018,.18,grey)
                        box(x,y,3.19+h,.018,.018,.02,red)
        flush(f"City district {i+1}", .002)
        if i%2==0:
            for level in range(4):
                w = .57-.09*level
                z = 3.05+.37*level
                box(1.4,1.4,z+.185,w,w,.37,grey,.92)
                for k in range(6):
                    box(1.4,1.4,z+.04+k*.055,w+.005,w+.005,.017,
                        window() if k==4 else gun)
            for s in (-1,1):
                box(1.4+s*.105,1.4,4.65,.046,.058,.46,steel)
            box(1.4,1.4,4.74,.045,.045,.48,pale)
            box(1.4,1.4,4.98,.03,.03,.04,red)
            flush("Command spire", .003)

    # Reflect the completed districts, including the skyline and bridges.
    upper = b.data.collections["Four city sectors"]
    lower = b.data.collections.new("Lower city • linked reflection")
    scene.collection.children.link(lower)
    for obj in upper.objects:
        # Keep the core footprint fixed. Above the roof the skyline stays vertical.
        for vertex in obj.data.vertices:
            height = min(1, max(0, (vertex.co.z - 1.21) / (3.05 - 1.21)))
            factor = 1 - taper * height * (.16 + .84*height)
            if obj.name.startswith("Sector "):
                center = (int(obj.name.split()[1]) - 1)*pi/2 + pi/4
                offset = (atan2(vertex.co.y, vertex.co.x) - center + pi) % tau - pi
                turn = offset * (roof_gap-root_gap) * (1-height) / (pi/4-roof_gap)
                x, y = vertex.co.xy
                vertex.co.x = x*cos(turn) - y*sin(turn)
                vertex.co.y = x*sin(turn) + y*cos(turn)
            vertex.co.x *= factor
            vertex.co.y *= factor
            vertex.co.z -= height * (3.05 - 1.21) * (1 - deck_scale)
        obj.data.update()
        if obj.name.startswith("Sector "):
            index = int(obj.name.split()[1]) - 1
            carve_sector(obj, pi/4 + index*pi/2)
        mirrored = obj.copy()
        mirrored.scale.z = -1
        lower.objects.link(mirrored)

    def pod(x, y, side):
        # A launch cradle, twin engines and an outward-facing tapered bow.
        box(x,side*.34,0,.13,.29,.14,steel)
        box(x,y,0,.215,.49,.185,pale,.83)
        box(x,y+side*.12,.09,.155,.17,.062,gun,.65)
        box(x,y+side*.19,.118,.12,.035,.025,navigation)
        for s in (-1,1):
            box(x+s*.11,y-side*.09,0,.08,.32,.13,grey)
            box(x+s*.11,y-side*.255,0,.065,.025,.086,black)
            box(x+s*.11,y-side*.269,0,.04,.008,.043,engines)
        box(x,y+side*.281,0,.13,.105,.126,grey,.68)

    # S9844 frame 0 looks along +Y. Frame 8 puts the raised pair broadside.
    for angle in (135, 315, 0, 180, 90, 270):
        raised = angle in (135, 315)
        cross = angle in (0, 180)
        level = "Upper" if raised else "Core"
        kind = "cross" if cross else "straight"
        name = f"{level} arm • {kind} • {angle}°"
        group(name)
        a = angle*pi/180
        end = 9.46 if cross else 9.55
        radius = .54 if cross else .45
        sphere("Terminal bulb", end,0,0,radius,pale)
        if raised:
            box(3.43,0,0,1.80,.55,.42,gun)
            for z in (-.21,.21):
                box(3.44,0,z,1.84,.61,.07,steel)
        else:
            box(4.21,0,0,.44,.72,.72,gun,.91)
            for z in (-.35,.35):
                box(4.19,0,z,.51,.81,.08,grey)
        for side in (-1,1):
            for z in (-.21,.21):
                box((end+3.5)/2,side*.22,z,end-3.5,.065,.07,grey)
            for j in range(16):
                x = 3.63+j*.33
                beam((x,side*.22,-.21),(x+.33,side*.22,.21),.045,steel)
                beam((x,side*.22,.21),(x+.33,side*.22,-.21),.04,grey)
                beam((x,side*.22,.21),(x+.33,-side*.22,.21),.043,steel)
            for j in range(10):
                x = 4.55+j*.46
                if not (cross and abs(x-7.1)<.45):
                    pod(x,side*.58,side)
            if cross:
                sphere("Crossarm bulb",7.1,side*1.91,0,.4,grey)
                for x in (6.92,7.28):
                    box(x,side*.95,0,.09,1.9,.32,grey)
                for j in range(5):
                    y = side*(.22+j*.29)
                    beam((6.92,y,.15),(7.28,y+side*.29,.15),.061,steel)
                    beam((7.28,y,.15),(6.92,y+side*.29,.15),.061,steel)
        box((3.5+end)/2,0,0,end-3.5,.16,.16,gun)
        for j in range(6):
            x = 3.88+j*.95
            box(x,0,0,.128,.59,.55,steel)
            box(x,0,.283,.074,.38,.025,navigation)
        flush("Launch racks and vessels", .005)
        if raised:
            for obj in b.data.collections[name].objects:
                obj.location.z = 2.12
