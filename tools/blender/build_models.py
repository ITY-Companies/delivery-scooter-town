"""Builds Delivery Scooter Town's 3D models in Blender and exports them as .glb.

Run headless:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_models.py -- <project folder>

Writes  assets/models/*.glb  and  tools/blender/previews/*.png
Everything is authored in GAME coordinates (x, y-up, z-forward) via G(); the glTF exporter's +Y-up
conversion turns Blender's (x, -y, z) back into exactly those game coordinates.
Material names matter: the game recolours Paint / Shirt / Helmet / BoxColor at runtime.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
MODELS = os.path.join(ROOT, 'assets', 'models')
PREV = os.path.join(ROOT, 'tools', 'blender', 'previews')
os.makedirs(MODELS, exist_ok=True); os.makedirs(PREV, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------------------------------------------------------------- helpers
def G(x, y, z):            # game coords -> blender coords
    return Vector((x, -z, y))


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


MATS = {}
def mat(name, hexcol, rough=0.55, metal=0.0, emit=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    rgb = tuple(lin(((hexcol >> s) & 255) / 255) for s in (16, 8, 0))
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb, 1)
        b.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*rgb, 1)
    MATS[name] = m
    return m


def act():
    return bpy.context.view_layer.objects.active


def deselect():
    for o in bpy.context.selected_objects:
        o.select_set(False)


def finish(o, material, bevel=0.0, segs=2, smooth=False):
    deselect(); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(material)
    if bevel:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = segs
        md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
        bpy.ops.object.modifier_apply(modifier=md.name)
    if smooth:
        bpy.ops.object.shade_smooth()
    else:
        bpy.ops.object.shade_flat()
    o.select_set(False)
    return o


def grot(r):               # game euler (single-axis use) -> blender euler
    return (r[0], -r[2], r[1])


def cube(size, pos, m, rot=(0, 0, 0), bevel=0.02, segs=2):
    deselect(); bpy.ops.mesh.primitive_cube_add(size=1, location=G(*pos))
    o = act(); o.scale = (size[0], size[2], size[1]); o.rotation_euler = grot(rot)
    return finish(o, m, bevel, segs)


def ball(r, pos, m, scale=(1, 1, 1), seg=16, rings=10, smooth=True, rot=(0, 0, 0)):
    deselect(); bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=G(*pos))
    o = act(); o.scale = (scale[0], scale[2], scale[1]); o.rotation_euler = grot(rot)
    return finish(o, m, smooth=smooth)


def dome(r, pos, m, rot=(0, 0, 0), cut=0.0, scale=(1, 1, 1), seg=20, rings=12):
    """Upper part of a sphere (helmets, cowls). cut = height (fraction of r) below which verts are removed."""
    o = ball(r, (0, 0, 0), m, seg=seg, rings=rings)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut * r - 1e-4], context='VERTS')
    bm.to_mesh(o.data); bm.free()
    o.location = G(*pos); o.scale = (scale[0], scale[2], scale[1]); o.rotation_euler = grot(rot)
    deselect(); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.select_set(False)
    return o


def tube(a, b, r, m, verts=12, smooth=True, r2=None):
    A, B = G(*a), G(*b); d = B - A
    deselect()
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2 if r2 is not None else r, depth=d.length, location=(A + B) / 2)
    o = act(); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return finish(o, m, smooth=smooth)


def capsule(a, b, r, m, verts=12):
    parts = [tube(a, b, r, m, verts)]
    for p in (a, b):
        parts.append(ball(r, p, m, seg=verts, rings=8))
    return parts


def torus_x(center, major, minor, m, seg=28, mseg=10):
    deselect()
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=seg, minor_segments=mseg,
                                     location=G(*center), rotation=(0, math.pi / 2, 0))
    return finish(act(), m, smooth=True)


def join(objs, name, origin=(0, 0, 0)):
    objs = [o for o in objs if o]
    deselect()
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = act(); o.name = name; o.data.name = name
    scene.cursor.location = G(*origin)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.select_set(False)
    return o


ASSETS = {}
def asset(name, objs):
    ASSETS[name] = objs
    return objs


# ---------------------------------------------------------------- palette
PAINT = mat('Paint', 0xff4757, rough=0.35)
PAINT_DARK = mat('PaintDark', 0xc8323f, rough=0.4)
CREAM = mat('Cream', 0xfff1db)
DARK = mat('Dark', 0x2b2d42, rough=0.7)
RUBBER = mat('Rubber', 0x1f2129, rough=0.9)
CHROME = mat('Chrome', 0xdfe6ee, rough=0.2, metal=0.8)
GREY = mat('Grey', 0x6c7380, rough=0.6)
LIGHT = mat('Light', 0xfff3a0, emit=2.0)
TAIL = mat('TailLight', 0xff3344, emit=1.5)
GLASS = mat('Glass', 0x9fd8ff, rough=0.1)
SKIN = mat('Skin', 0xf6c08c, rough=0.7)
SHIRT = mat('Shirt', 0xffd23f)
HELMET = mat('Helmet', 0xff8c1a, rough=0.3)
PANTS = mat('Pants', 0x2f4b7c)
SHOE = mat('Shoe', 0xffffff)
SOLE = mat('Sole', 0xe63946)
BAG = mat('Bag', 0x161618)                          # black delivery backpack (white badge + black box icon on it)
INK = mat('Ink', 0x1d2433, rough=0.9)
LENS = mat('Lens', 0x9feaff, rough=0.1)
BOXC = mat('BoxColor', 0xff6b6b)
TAPE = mat('Tape', 0xf7f3ea)
LABEL = mat('Label', 0xffffff)


# ---------------------------------------------------------------- wheels
def wheel(name, z, r, width, style):
    c = (0, r, z)
    if style == 'scooter':
        parts = [torus_x(c, r - 0.075, 0.075, RUBBER), tube((-0.06, r, z), (0.06, r, z), r * 0.62, CHROME, 16),
                 tube((-0.075, r, z), (0.075, r, z), r * 0.22, PAINT, 10)]
    elif style == 'bike':
        parts = [torus_x(c, r - 0.04, 0.04, RUBBER, 36, 8), torus_x(c, r - 0.085, 0.015, CHROME, 36, 6),
                 tube((-0.05, r, z), (0.05, r, z), 0.05, GREY, 10)]
        for i in range(8):
            a = i * math.pi / 8
            parts.append(tube((0, r + math.cos(a) * (r - 0.09), z + math.sin(a) * (r - 0.09)),
                              (0, r - math.cos(a) * (r - 0.09), z - math.sin(a) * (r - 0.09)), 0.008, CHROME, 4))
    elif style == 'dirt':  # dirt bike: tall knobby tyre on a wire-spoked gold rim
        RIM = mat('RimGold', 0xd4a017, rough=0.3, metal=0.6)
        parts = [torus_x(c, r - 0.07, 0.07, RUBBER, 36, 10), torus_x(c, r - 0.13, 0.018, RIM, 36, 6),
                 tube((-0.07, r, z), (0.07, r, z), 0.05, GREY, 12),
                 tube((0.06, r, z), (0.075, r, z), 0.13, CHROME, 18)]                       # brake disc
        for i in range(12):                                                                 # wire spokes
            a = i * math.pi / 12
            parts.append(tube((0, r + math.cos(a) * (r - 0.14), z + math.sin(a) * (r - 0.14)),
                              (0, r - math.cos(a) * (r - 0.14), z - math.sin(a) * (r - 0.14)), 0.006, CHROME, 4))
        for i in range(20):                                                                 # knobby tread blocks
            a = i * 2 * math.pi / 20
            parts.append(cube((width * 0.95, 0.05, 0.07), ((0.03 if i % 2 else -0.03), r + math.cos(a) * (r - 0.005), z + math.sin(a) * (r - 0.005)), RUBBER, rot=(a, 0, 0), bevel=0.01))
    else:  # moto: fat tyre, cast 5-spoke rim, hub and a drilled-look brake disc
        RIM = mat('Rim', 0x23252b, rough=0.35, metal=0.4)
        parts = [torus_x(c, r - 0.1, 0.1, RUBBER, 36, 12),                                  # tyre
                 torus_x(c, r - 0.13, 0.03, RIM, 36, 8),                                    # rim lip
                 tube((-0.09, r, z), (0.09, r, z), 0.07, RIM, 16),                          # hub
                 tube((-0.1, r, z), (0.1, r, z), 0.03, CHROME, 10),                         # axle nut
                 tube((0.095, r, z), (0.11, r, z), 0.2, CHROME, 24),                         # brake disc
                 tube((0.112, r, z), (0.116, r, z), 0.1, GREY, 16)]                          # disc carrier
        for i in range(5):                                                                  # five cast spokes
            a = i * 2 * math.pi / 5
            mid = r * 0.0 + (r - 0.13 + 0.07) / 2
            parts.append(cube((0.05, r - 0.2, 0.05), (0, r + math.cos(a) * mid, z + math.sin(a) * mid), RIM, rot=(a, 0, 0), bevel=0.012))
        for i in range(8):                                                                  # disc holes (dark dots)
            a = i * math.pi / 4
            parts.append(tube((0.108, r + math.cos(a) * 0.15, z + math.sin(a) * 0.15), (0.113, r + math.cos(a) * 0.15, z + math.sin(a) * 0.15), 0.014, INK, 6))
    return join(parts, name, origin=c)


# ---------------------------------------------------------------- scooter
def build_scooter():
    body = [
        ball(1, (0, 0.56, -0.42), PAINT, scale=(0.27, 0.25, 0.44), seg=20, rings=12),
        cube((0.42, 0.08, 0.86), (0, 0.32, 0.06), PAINT_DARK, bevel=0.03),
        cube((0.5, 0.64, 0.09), (0, 0.68, 0.5), PAINT, rot=(-0.2, 0, 0), bevel=0.04, segs=3),
        cube((0.36, 0.07, 0.1), (0, 0.86, 0.535), CREAM, rot=(-0.2, 0, 0), bevel=0.02),
        ball(1, (0, 0.5, 0.68), PAINT, scale=(0.13, 0.08, 0.24)),
        ball(0.1, (0, 1.16, 0.63), PAINT),
        ball(0.065, (0, 1.16, 0.715), LIGHT, scale=(1, 1, 0.5)),
        tube((0, 0.62, 0.6), (0, 1.3, 0.54), 0.035, CHROME),
        tube((-0.38, 1.36, 0.53), (0.38, 1.36, 0.53), 0.03, DARK),
        tube((-0.4, 1.36, 0.53), (-0.3, 1.36, 0.53), 0.042, DARK), tube((0.3, 1.36, 0.53), (0.4, 1.36, 0.53), 0.042, DARK),
        cube((0.34, 0.1, 0.5), (0, 0.84, -0.36), DARK, bevel=0.045, segs=3),
        cube((0.8, 0.05, 0.8), (0, 0.79, -0.72), DARK, bevel=0.015),
        tube((0.32, 0.79, -0.42), (0.32, 0.79, -1.1), 0.02, CHROME), tube((-0.32, 0.79, -0.42), (-0.32, 0.79, -1.1), 0.02, CHROME),
        cube((0.16, 0.07, 0.04), (0, 0.6, -0.86), TAIL, bevel=0.01),
        cube((0.14, 0.03, 0.2), (0, 0.27, -0.98), DARK, bevel=0.0),
        # small muffler on the right of the rear wheel; the game puffs smoke from its tip at (0.22, 0.37, -0.95)
        tube((0.12, 0.3, -0.3), (0.2, 0.3, -0.46), 0.025, CHROME),
        tube((0.2, 0.3, -0.46), (0.22, 0.36, -0.88), 0.055, DARK, 14),
        tube((0.22, 0.36, -0.88), (0.22, 0.37, -0.95), 0.03, CHROME, 12),
    ]
    for s in (-1, 1):  # mirrors
        body.append(tube((s * 0.28, 1.36, 0.53), (s * 0.34, 1.55, 0.5), 0.012, CHROME, 6))
        body.append(ball(0.05, (s * 0.34, 1.58, 0.5), CHROME, scale=(1, 0.7, 0.35)))
    return asset('scooter', [join(body, 'Body'), wheel('Wheel_F', 0.68, 0.26, 0.15, 'scooter'), wheel('Wheel_R', -0.68, 0.26, 0.15, 'scooter')])


# ---------------------------------------------------------------- cargo bike
def build_bike():
    r = 0.42
    # sized for the rider: low saddle (top 0.935), swept-back bars (grips y 1.2, z 0.46), short cranks (0.13) on a raised
    # bottom bracket, so feet reach the pedals and hands reach the grips. The cranks + pedals are their own part ("Crank",
    # pivot on the bottom bracket) so the game can spin them while you pedal.
    BB, ST, HT, HB, RA, FA = (0, 0.5, -0.02), (0, 0.82, -0.24), (0, 1.12, 0.6), (0, 0.78, 0.68), (0, r, -0.78), (0, r, 0.78)
    CR = 0.13
    body = [
        tube(BB, ST, 0.035, PAINT), tube(BB, HB, 0.04, PAINT), tube((0, 0.8, -0.2), HT, 0.032, PAINT), tube(HB, HT, 0.04, PAINT),
        tube((0.05, ST[1] - 0.05, ST[2]), (0.05, r, -0.78), 0.018, PAINT), tube((-0.05, ST[1] - 0.05, ST[2]), (-0.05, r, -0.78), 0.018, PAINT),
        tube((0.05, BB[1], BB[2]), (0.05, r, -0.78), 0.02, PAINT), tube((-0.05, BB[1], BB[2]), (-0.05, r, -0.78), 0.02, PAINT),
        tube((0.05, HB[1], HB[2]), (0.05, r, 0.78), 0.02, CHROME), tube((-0.05, HB[1], HB[2]), (-0.05, r, 0.78), 0.02, CHROME),
        tube((0, 1.12, 0.6), (0, 1.2, 0.47), 0.03, CHROME),                                       # swept-back stem
        tube((-0.36, 1.2, 0.46), (0.36, 1.2, 0.46), 0.025, DARK),
        tube((-0.38, 1.2, 0.46), (-0.28, 1.2, 0.46), 0.036, DARK), tube((0.28, 1.2, 0.46), (0.38, 1.2, 0.46), 0.036, DARK),
        tube(ST, (0, 0.88, -0.27), 0.022, CHROME),                                                # seat post
        cube((0.18, 0.07, 0.3), (0, 0.9, -0.29), DARK, bevel=0.03),                              # saddle
        tube((0.06, 0.5 - 0.02, -0.02), (0.06, r + 0.02, -0.78), 0.008, GREY, 5),                # chain (top run)
        ball(0.06, (0, 1.12, 0.69), LIGHT, scale=(1, 1, 0.6)),
        # big cargo rack
        cube((0.86, 0.05, 0.86), (0, 0.97, -0.98), DARK, bevel=0.015),
        tube((0.36, 0.95, -0.62), (0.36, 0.95, -1.38), 0.018, CHROME), tube((-0.36, 0.95, -0.62), (-0.36, 0.95, -1.38), 0.018, CHROME),
        tube((0.3, 0.95, -0.7), (0.07, r, -0.78), 0.016, DARK), tube((-0.3, 0.95, -0.7), (-0.07, r, -0.78), 0.016, DARK),
        tube((0.3, 0.95, -1.3), (0.07, r, -0.78), 0.016, DARK), tube((-0.3, 0.95, -1.3), (-0.07, r, -0.78), 0.016, DARK),
        # fenders
        dome(1, (0, r, 0.78), PAINT, scale=(0.07, r + 0.06, r + 0.06), cut=0.1, seg=16, rings=10),
        dome(1, (0, r, -0.78), PAINT, scale=(0.07, r + 0.06, r + 0.06), cut=0.1, seg=16, rings=10),
    ]
    bx, by, bz = BB
    crank = [
        tube((-0.12, by, bz), (0.12, by, bz), 0.03, GREY),                                        # spindle
        tube((0.085, by, bz), (0.095, by, bz), 0.085, GREY, 18),                                  # chainring
        tube((0.14, by, bz), (0.14, by - CR, bz), 0.016, GREY), cube((0.1, 0.03, 0.07), (0.18, by - CR, bz), DARK, bevel=0.008),   # right crank + pedal (down)
        tube((-0.14, by, bz), (-0.14, by + CR, bz), 0.016, GREY), cube((0.1, 0.03, 0.07), (-0.18, by + CR, bz), DARK, bevel=0.008),  # left crank + pedal (up)
    ]
    return asset('bike', [join(body, 'Body'), join(crank, 'Crank', origin=BB),
                          wheel('Wheel_F', 0.78, r, 0.08, 'bike'), wheel('Wheel_R', -0.78, r, 0.08, 'bike')])


# ---------------------------------------------------------------- motorcycle
def build_moto():
    """Naked street bike with a delivery rack. Game coords: +z forward, wheels at z = ±0.9, radius 0.4.
    The exhaust tip is at (0.28, 0.68, -1.02): the game puffs smoke from there."""
    r = 0.4
    SIGNAL = mat('Signal', 0xffa31a, emit=0.6)
    CALIPER = mat('Caliper', 0xe63946, rough=0.4)
    SPRING = mat('Spring', 0xe63946, rough=0.4)
    CARBON = mat('Carbon', 0x2a2c33, rough=0.45, metal=0.3)
    body = [
        # --- fuel tank, racing stripe, filler cap, seat, tail
        ball(1, (0, 1.04, 0.24), PAINT, scale=(0.25, 0.17, 0.36), seg=24, rings=14),
        ball(1, (0, 1.045, 0.24), CREAM, scale=(0.075, 0.177, 0.345), seg=16, rings=12),          # stripe over the top
        tube((0, 1.2, 0.36), (0, 1.225, 0.37), 0.045, CHROME, 14),                                 # filler cap
        cube((0.3, 0.1, 0.6), (0, 1.0, -0.33), DARK, bevel=0.05, segs=3),                          # seat
        tube((-0.15, 0.995, -0.33), (0.15, 0.995, -0.33), 0.006, GREY, 4),                          # seat seam
        ball(1, (0, 0.97, -0.72), PAINT, scale=(0.17, 0.1, 0.3), seg=20, rings=12),                # tail cowl
        cube((0.07, 0.2, 0.36), (0.17, 0.82, -0.42), PAINT_DARK, bevel=0.03),                       # side panels
        cube((0.07, 0.2, 0.36), (-0.17, 0.82, -0.42), PAINT_DARK, bevel=0.03),
        cube((0.18, 0.05, 0.05), (0, 0.95, -1.02), TAIL, bevel=0.015),                             # tail light
        cube((0.22, 0.13, 0.012), (0, 0.76, -1.07), LABEL, rot=(0.25, 0, 0), bevel=0.0),           # licence plate
        cube((0.24, 0.15, 0.01), (0, 0.76, -1.064), DARK, rot=(0.25, 0, 0), bevel=0.0),
        # --- frame
        tube((0.12, 1.12, 0.56), (0.13, 0.86, -0.2), 0.03, GREY, 10), tube((-0.12, 1.12, 0.56), (-0.13, 0.86, -0.2), 0.03, GREY, 10),
        tube((0.13, 0.86, -0.2), (0.13, 0.55, -0.26), 0.03, GREY, 10), tube((-0.13, 0.86, -0.2), (-0.13, 0.55, -0.26), 0.03, GREY, 10),
        tube((0.13, 0.9, -0.3), (0.1, 0.95, -0.85), 0.02, GREY, 8), tube((-0.13, 0.9, -0.3), (-0.1, 0.95, -0.85), 0.02, GREY, 8),
        # --- engine: crankcase, finned cylinder, covers
        cube((0.3, 0.28, 0.42), (0, 0.56, 0.04), GREY, bevel=0.05, segs=2),
        cube((0.32, 0.22, 0.26), (0, 0.82, 0.2), GREY, rot=(-0.35, 0, 0), bevel=0.03),
        tube((0.15, 0.52, 0.08), (0.2, 0.52, 0.08), 0.13, CHROME, 20),                             # clutch cover
        tube((-0.15, 0.55, 0.0), (-0.19, 0.55, 0.0), 0.1, CHROME, 18),                            # ignition cover
        cube((0.34, 0.12, 0.3), (0, 0.4, 0.02), DARK, bevel=0.03),                                 # sump / bash plate
        # --- radiator
        cube((0.38, 0.32, 0.06), (0, 0.84, 0.52), DARK, rot=(-0.22, 0, 0), bevel=0.015),
    ]
    for k in range(5):                                                                              # cylinder cooling fins
        body.append(cube((0.36, 0.014, 0.3), (0, 0.76 + k * 0.03, 0.22 - k * 0.011), CHROME, rot=(-0.35, 0, 0), bevel=0.0))
    for k in range(6):                                                                              # radiator grille
        body.append(cube((0.34, 0.012, 0.012), (0, 0.72 + k * 0.045, 0.555 - k * 0.01), GREY, rot=(-0.22, 0, 0), bevel=0.0))
    body += [
        # --- exhaust: two chrome headers sweep down under the engine into a carbon muffler with a chrome tip
        tube((0.05, 0.78, 0.38), (0.06, 0.36, 0.34), 0.03, CHROME, 10), tube((-0.05, 0.78, 0.38), (-0.04, 0.36, 0.34), 0.03, CHROME, 10),
        ball(0.03, (0.06, 0.36, 0.34), CHROME, seg=10, rings=6), ball(0.03, (-0.04, 0.36, 0.34), CHROME, seg=10, rings=6),
        tube((0.06, 0.36, 0.34), (0.12, 0.3, -0.05), 0.03, CHROME, 10), tube((-0.04, 0.36, 0.34), (0.1, 0.3, -0.05), 0.03, CHROME, 10),
        ball(0.035, (0.12, 0.3, -0.05), CHROME, seg=10, rings=6),
        tube((0.12, 0.3, -0.05), (0.22, 0.48, -0.42), 0.035, CHROME, 10),
        tube((0.22, 0.48, -0.42), (0.27, 0.66, -0.96), 0.07, CARBON, 16, r2=0.085),                # muffler
        tube((0.27, 0.66, -0.96), (0.28, 0.68, -1.02), 0.06, CHROME, 16, r2=0.05),                  # tip
        tube((0.279, 0.678, -1.0), (0.281, 0.682, -1.025), 0.035, INK, 12),                         # tip opening
        # --- rear: swingarm, sprockets + chain, red coil-spring shock, hugger
        tube((0.12, 0.52, -0.26), (0.11, r, -0.9), 0.04, GREY, 10, r2=0.03), tube((-0.12, 0.52, -0.26), (-0.11, r, -0.9), 0.04, GREY, 10, r2=0.03),
        tube((-0.13, r, -0.9), (-0.15, r, -0.9), 0.12, DARK, 24),                                    # rear sprocket
        tube((-0.13, 0.5, -0.1), (-0.15, 0.5, -0.1), 0.05, DARK, 14),                                # front sprocket
        tube((-0.14, 0.55, -0.1), (-0.14, r + 0.12, -0.9), 0.012, INK, 5), tube((-0.14, 0.45, -0.1), (-0.14, r - 0.12, -0.9), 0.012, INK, 5),   # chain
        tube((0.12, 0.93, -0.45), (0.12, 0.6, -0.62), 0.022, CHROME, 8),                             # shock shaft
    ]
    for k in range(7):                                                                              # coil spring
        t0, t1 = 0.12 + k * 0.1, 0.12 + k * 0.1 + 0.06
        a, b = Vector((0.12, 0.93, -0.45)), Vector((0.12, 0.6, -0.62))
        pa, pb = a.lerp(b, t0), a.lerp(b, t1)
        body.append(tube(tuple(pa), tuple(pb), 0.045, SPRING, 12))
    body += [
        dome(1, (0, r, -0.9), PAINT_DARK, scale=(0.09, r + 0.06, r + 0.06), rot=(0.9, 0, 0), cut=0.55, seg=16, rings=10),   # rear hugger
        # --- front: forks, fork legs, brace, triple clamp, fender, brake caliper
        tube((0.11, 1.22, 0.58), (0.11, 0.78, 0.8), 0.032, CHROME, 12), tube((-0.11, 1.22, 0.58), (-0.11, 0.78, 0.8), 0.032, CHROME, 12),
        tube((0.11, 0.82, 0.78), (0.11, r, 0.9), 0.045, DARK, 12), tube((-0.11, 0.82, 0.78), (-0.11, r, 0.9), 0.045, DARK, 12),
        cube((0.3, 0.05, 0.12), (0, 1.22, 0.58), GREY, rot=(-0.45, 0, 0), bevel=0.015),             # top clamp
        dome(1, (0, r, 0.9), PAINT, scale=(0.08, r + 0.05, r + 0.05), rot=(-0.4, 0, 0), cut=0.6, seg=16, rings=10),       # slim front fender
        cube((0.05, 0.12, 0.08), (0.13, r + 0.1, 0.98), CALIPER, bevel=0.015),                       # brake caliper
        cube((0.05, 0.12, 0.08), (0.13, r + 0.1, -0.98), CALIPER, bevel=0.015),
        # --- cockpit: round headlight + flyscreen, gauge, bars, grips, levers, mirrors, signals
        tube((0, 1.12, 0.74), (0, 1.12, 0.84), 0.12, CHROME, 22),                                   # headlight bezel
        ball(0.105, (0, 1.12, 0.84), LIGHT, scale=(1, 1, 0.35), seg=20, rings=10),                  # lens
        cube((0.26, 0.16, 0.025), (0, 1.32, 0.74), GLASS, rot=(-0.55, 0, 0), bevel=0.01),           # flyscreen
        tube((0, 1.3, 0.6), (0, 1.33, 0.56), 0.065, DARK, 18),                                      # gauge
        tube((0, 1.33, 0.56), (0, 1.335, 0.553), 0.05, LABEL, 18),
        tube((-0.38, 1.3, 0.56), (0.38, 1.3, 0.56), 0.022, DARK, 10),                               # handlebar
        tube((-0.46, 1.3, 0.56), (-0.33, 1.3, 0.56), 0.036, RUBBER, 12), tube((0.33, 1.3, 0.56), (0.46, 1.3, 0.56), 0.036, RUBBER, 12),
        tube((0.32, 1.31, 0.59), (0.44, 1.3, 0.66), 0.01, CHROME, 5), tube((-0.32, 1.31, 0.59), (-0.44, 1.3, 0.66), 0.01, CHROME, 5),   # levers
        tube((0.27, 1.3, 0.56), (0.32, 1.5, 0.52), 0.011, CHROME, 6), tube((-0.27, 1.3, 0.56), (-0.32, 1.5, 0.52), 0.011, CHROME, 6),   # mirror stalks
        ball(0.06, (0.33, 1.53, 0.52), DARK, scale=(1.3, 0.7, 0.35), seg=14, rings=8), ball(0.06, (-0.33, 1.53, 0.52), DARK, scale=(1.3, 0.7, 0.35), seg=14, rings=8),
        ball(0.05, (0.33, 1.53, 0.505), GLASS, scale=(1.3, 0.7, 0.2), seg=14, rings=8), ball(0.05, (-0.33, 1.53, 0.505), GLASS, scale=(1.3, 0.7, 0.2), seg=14, rings=8),
        ball(0.03, (0.14, 1.08, 0.8), SIGNAL, scale=(1, 0.8, 1.3), seg=10, rings=6), ball(0.03, (-0.14, 1.08, 0.8), SIGNAL, scale=(1, 0.8, 1.3), seg=10, rings=6),
        ball(0.03, (0.13, 0.9, -1.05), SIGNAL, scale=(1, 0.8, 1.3), seg=10, rings=6), ball(0.03, (-0.13, 0.9, -1.05), SIGNAL, scale=(1, 0.8, 1.3), seg=10, rings=6),
        # --- footpegs
        tube((0.16, 0.56, -0.08), (0.27, 0.56, -0.1), 0.02, DARK, 6), tube((-0.16, 0.56, -0.08), (-0.27, 0.56, -0.1), 0.02, DARK, 6),   # (up where the rider's feet reach)
        tube((0.12, 0.5, -0.06), (0.17, 0.56, -0.08), 0.016, DARK, 5), tube((-0.12, 0.5, -0.06), (-0.17, 0.56, -0.08), 0.016, DARK, 5),  # peg brackets
        # --- delivery rack (boxes stack here: game rack at y 1.08, z -1.02)
        cube((0.8, 0.04, 0.8), (0, 1.05, -1.02), DARK, bevel=0.012),
        tube((0.38, 1.08, -0.64), (0.38, 1.08, -1.4), 0.018, CHROME, 8), tube((-0.38, 1.08, -0.64), (-0.38, 1.08, -1.4), 0.018, CHROME, 8),
        tube((-0.38, 1.08, -1.4), (0.38, 1.08, -1.4), 0.018, CHROME, 8),
        tube((0.12, 0.95, -0.75), (0.3, 1.04, -0.9), 0.016, GREY, 6), tube((-0.12, 0.95, -0.75), (-0.3, 1.04, -0.9), 0.016, GREY, 6),
    ]
    return asset('moto', [join(body, 'Body'), wheel('Wheel_F', 0.9, r, 0.22, 'moto'), wheel('Wheel_R', -0.9, r, 0.22, 'moto')])


# ---------------------------------------------------------------- rider (separate parts for the ragdoll)
def face(parts, brow):
    """Shared cartoon face (head centre at origin, r = 0.2): ears with inner shape, big eyes (white, coloured iris,
    pupil, two sparkles, lash line), arched brows, rounded nose, rosy cheeks and an open happy smile."""
    WHITE_EYE = mat('EyeWhite', 0xffffff, rough=0.3)
    IRIS = mat('Iris', 0x6b4226, rough=0.3)
    BLUSH = mat('Blush', 0xff9aa8)
    MOUTH = mat('Mouth', 0x6e2230)
    TONGUE = mat('Tongue', 0xff7a8a)
    EARIN = mat('EarInner', 0xe39a72)
    for s in (-1, 1):
        ex = s * 0.072
        parts += [
            ball(0.05, (s * 0.197, -0.01, -0.005), SKIN, scale=(0.5, 1, 0.8), seg=12, rings=8),                # ear
            ball(0.026, (s * 0.205, -0.01, 0.006), EARIN, scale=(0.35, 0.75, 0.55), seg=8, rings=6),           # inner ear
            ball(0.045, (ex, 0.01, 0.164), WHITE_EYE, scale=(1, 1.25, 0.55), seg=14, rings=10),               # eye white
            ball(0.03, (ex, 0.004, 0.183), IRIS, scale=(1, 1.15, 0.45), seg=12, rings=8),                     # iris
            ball(0.017, (ex, 0.002, 0.191), INK, scale=(1, 1.15, 0.45), seg=10, rings=6),                     # pupil
            ball(0.009, (ex - s * 0.009, 0.018, 0.197), WHITE_EYE, seg=8, rings=6),                           # big sparkle
            ball(0.005, (ex + s * 0.01, -0.01, 0.196), WHITE_EYE, seg=6, rings=4),                            # small sparkle
            ball(0.034, (s * 0.118, -0.062, 0.143), BLUSH, scale=(1, 0.6, 0.4), seg=10, rings=6),              # cheek
        ]
        lash = [(ex - s * 0.046, 0.03), (ex - s * 0.022, 0.058), (ex + s * 0.012, 0.062), (ex + s * 0.046, 0.04)]
        for (x0, y0), (x1, y1) in zip(lash, lash[1:]):                                                       # lash line
            parts.append(tube((x0, y0, 0.176), (x1, y1, 0.176), 0.006, INK, 6))
        bro = [(s * 0.034, 0.082), (s * 0.072, 0.094), (s * 0.108, 0.083)]
        for (x0, y0), (x1, y1) in zip(bro, bro[1:]):                                                         # arched brow
            parts.append(tube((x0, y0, 0.172), (x1, y1, 0.168), 0.014, brow, 6))
    parts.append(ball(0.031, (0, -0.032, 0.2), SKIN, scale=(1.05, 0.85, 0.8), seg=12, rings=8))              # nose
    # big happy "D" smile: straight-ish top, round bottom, laid onto the curve of the face, with a tongue inside
    top = [(-0.062 + i * 0.124 / 8, -0.078 - 0.006 * (1 - ((-0.062 + i * 0.124 / 8) / 0.062) ** 2)) for i in range(9)]
    bot = [(0.062 * math.cos(a), -0.08 - 0.05 * math.sin(a)) for a in [math.pi * k / 10 for k in range(1, 10)]]
    parts.append(face_patch(top + bot, 0.2, MOUTH))
    tongue = [(0.026 * math.cos(a), -0.112 + 0.012 * math.sin(a)) for a in [2 * math.pi * k / 12 for k in range(12)]]
    parts.append(face_patch(tongue, 0.2, TONGUE, lift=0.003))
    return parts


def face_patch(pts2d, r, m, lift=0.0):
    """A flat shape (game x,y points, CCW seen from the front) laid onto the front of a head sphere of radius r,
    as a thin shell, so mouths etc. hug the face instead of floating."""
    me = bpy.data.meshes.new('patch'); bm = bmesh.new()
    zs = lambda x, y: math.sqrt(max(r * r - x * x - y * y, 0.0))
    front = [bm.verts.new(G(x, y, zs(x, y) + 0.004 + lift)) for x, y in pts2d]
    back = [bm.verts.new(G(x, y, zs(x, y) - 0.012)) for x, y in pts2d]
    bm.faces.new(front); bm.faces.new(list(reversed(back)))
    n = len(pts2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('patch', me); scene.collection.objects.link(o)
    me.materials.append(m)
    for f in me.polygons:
        f.use_smooth = True
    return o


def build_rider():
    REFLECT = mat('Reflect', 0xe9f3ff, rough=0.25, emit=0.25)       # reflective safety stripes (catch the light at night)
    def jacket():                                                                           # the jacket on its own (townsfolk)
        return [
            cube((0.46, 0.58, 0.3), (0, 0.0, 0), SHIRT, bevel=0.09, segs=3),
            cube((0.5, 0.13, 0.31), (0, 0.23, 0), SHIRT, bevel=0.06, segs=2),
            tube((0, 0.27, 0), (0, 0.34, 0), 0.105, SHIRT, 16),
            tube((0, 0.3, 0), (0, 0.38, 0), 0.07, SKIN, 12),
            cube((0.03, 0.5, 0.02), (0, 0.0, 0.155), HELMET, bevel=0.0),
            ball(0.018, (0, 0.2, 0.17), CHROME, seg=8, rings=6),
            cube((0.1, 0.08, 0.02), (0.12, -0.08, 0.153), DARK, bevel=0.01),
            cube((0.1, 0.08, 0.02), (-0.12, -0.08, 0.153), DARK, bevel=0.01),
            cube((0.475, 0.07, 0.31), (0, -0.265, 0), DARK, bevel=0.02),
            cube((0.07, 0.05, 0.02), (0, -0.265, 0.158), CHROME, bevel=0.005),
        ]
    torso_ped = join(jacket(), 'TorsoPed')                                                  # no backpack, no reflective band
    torso = join([
        cube((0.46, 0.58, 0.3), (0, 0.0, 0), SHIRT, bevel=0.09, segs=3),                     # jacket
        cube((0.5, 0.13, 0.31), (0, 0.23, 0), SHIRT, bevel=0.06, segs=2),                     # shoulders
        tube((0, 0.27, 0), (0, 0.34, 0), 0.105, SHIRT, 16),                                   # high collar
        tube((0, 0.3, 0), (0, 0.38, 0), 0.07, SKIN, 12),                                      # neck
        cube((0.03, 0.5, 0.02), (0, 0.0, 0.155), HELMET, bevel=0.0),                          # zip
        ball(0.018, (0, 0.2, 0.17), CHROME, seg=8, rings=6),                                  # zip pull
        cube((0.47, 0.035, 0.305), (0, 0.06, 0), REFLECT, bevel=0.0),                         # reflective band
        cube((0.1, 0.08, 0.02), (0.12, -0.08, 0.153), DARK, bevel=0.01),                      # pockets
        cube((0.1, 0.08, 0.02), (-0.12, -0.08, 0.153), DARK, bevel=0.01),
        cube((0.475, 0.07, 0.31), (0, -0.265, 0), DARK, bevel=0.02),                          # belt
        cube((0.07, 0.05, 0.02), (0, -0.265, 0.158), CHROME, bevel=0.005),                     # buckle
        # insulated delivery backpack
        cube((0.42, 0.44, 0.23), (0, 0.05, -0.27), BAG, bevel=0.06, segs=3),
        cube((0.43, 0.04, 0.24), (0, 0.23, -0.27), REFLECT, bevel=0.0),
        cube((0.2, 0.2, 0.014), (0, 0.04, -0.388), LABEL, bevel=0.0),                          # logo badge
        cube((0.1, 0.08, 0.016), (0, 0.03, -0.393), BAG, bevel=0.0),                          #  (little black box icon on the white badge)
        cube((0.045, 0.4, 0.2), (0.16, 0.1, -0.12), DARK, bevel=0.0), cube((0.045, 0.4, 0.2), (-0.16, 0.1, -0.12), DARK, bevel=0.0),  # straps
    ], 'Torso')
    HAIR = mat('Hair', 0x3b2416, rough=0.8)
    SOCK = mat('Sock', 0xf4f4f4)
    head = join(face([
        ball(0.2, (0, 0, 0), SKIN, seg=18, rings=12),
        ball(0.05, (0.186, -0.045, 0.0), HAIR, scale=(0.3, 0.8, 0.6), seg=8, rings=6),             # sideburns under the helmet
        ball(0.05, (-0.186, -0.045, 0.0), HAIR, scale=(0.3, 0.8, 0.6), seg=8, rings=6),
        ball(0.1, (0, -0.03, -0.165), HAIR, scale=(1.45, 0.8, 0.55), seg=12, rings=8),               # hair at the back
        dome(0.225, (0, 0.025, -0.02), HELMET, rot=(-0.3, 0, 0), cut=-0.05, seg=20, rings=12),      # helmet shell
        ball(1, (0, 0.118, 0.17), DARK, scale=(0.16, 0.016, 0.075), rot=(-0.25, 0, 0), seg=20, rings=8),         # thin rounded visor brim
        tube((0, 0.2, -0.1), (0, 0.235, 0.05), 0.022, LABEL, 8),                                     # stripe over the top
        tube((-0.065, 0.165, 0.17), (-0.065, 0.165, 0.2), 0.045, DARK, 16), tube((0.065, 0.165, 0.17), (0.065, 0.165, 0.2), 0.045, DARK, 16),   # goggles up on the helmet
        tube((-0.065, 0.165, 0.199), (-0.065, 0.165, 0.207), 0.032, LENS, 16), tube((0.065, 0.165, 0.199), (0.065, 0.165, 0.207), 0.032, LENS, 16),
        tube((0.165, -0.02, 0.02), (0.02, -0.19, 0.07), 0.01, DARK, 5), tube((-0.165, -0.02, 0.02), (-0.02, -0.19, 0.07), 0.01, DARK, 5),       # chin strap
    ], HAIR), 'Head')
    # pedestrians: same face, real hair instead of a helmet (hair uses the Helmet material, recoloured per person)
    hair = [ball(0.2, (0, 0, 0), SKIN, seg=18, rings=12),
            dome(0.212, (0, 0.03, -0.03), HELMET, rot=(-0.55, 0, 0), cut=0.05, seg=18, rings=10)]
    for i in range(6):                                                                       # fringe
        x = -0.12 + i * 0.048
        hair.append(ball(0.05, (x, 0.13 - abs(x) * 0.3, 0.13), HELMET, scale=(1, 0.8, 0.8), seg=10, rings=8))
    for s in (-1, 1):
        hair.append(ball(0.06, (s * 0.17, 0.06, -0.02), HELMET, scale=(0.6, 1.2, 1), seg=10, rings=8))      # sides
    hair.append(ball(0.12, (0, 0.03, -0.14), HELMET, scale=(1.3, 1.1, 0.8), seg=12, rings=8))              # back
    head_ped = join(face(hair, HELMET), 'HeadPed')                                           # brows match their hair
    # arms in two pieces so they bend at the elbow: upper arm (shoulder -> elbow) and forearm + hand (elbow -> hand).
    # Both are centred on their own middle; the game hangs them from shoulder (0.13 above) / elbow (0.12 above) pivots.
    ELBOWPAD = DARK
    arms = []
    for side, sx in (('L', 1), ('R', -1)):
        arms.append(join([
            ball(0.086, (0, 0.105, 0), SHIRT, seg=14, rings=10),                                  # rounded shoulder
            tube((0, 0.1, 0), (0, -0.11, 0), 0.08, SHIRT, 14, r2=0.068),                          # sleeve, tapering to the elbow
            tube((0, -0.055, 0), (0, -0.082, 0), 0.077, REFLECT, 14, r2=0.074),                   # reflective band
            ball(0.068, (0, -0.125, 0), SHIRT, seg=12, rings=8),                                  # elbow
        ], 'Arm' + side))
        fingers = []
        for i in range(4):                                                                       # four fingers, slightly curled
            x = sx * (0.03 - i * 0.02)
            fingers += capsule((x, -0.168, 0.012), (x, -0.2, 0.03), 0.0125, SKIN, verts=6)
        arms.append(join([
            ball(0.07, (0, 0.105, -0.022), ELBOWPAD, scale=(1, 0.85, 0.9), seg=12, rings=8),      # elbow pad
            tube((0, 0.1, 0), (0, -0.05, 0), 0.066, SHIRT, 14, r2=0.058),                         # forearm sleeve
            tube((0, -0.045, 0), (0, -0.085, 0), 0.066, HELMET, 14),                              # cuff
            tube((0, -0.08, 0), (0, -0.105, 0), 0.04, SKIN, 10),                                  # wrist
            cube((0.086, 0.078, 0.05), (0, -0.135, 0.008), SKIN, bevel=0.022, segs=2),            # palm
            *capsule((sx * -0.044, -0.118, 0.022), (sx * -0.058, -0.158, 0.045), 0.014, SKIN, verts=6),   # thumb
            *fingers,
        ], 'Fore' + side))
    def leg_upper(o):                                                                        # hip ball, thigh, knee (o = y offset)
        return [
            ball(0.1, (0, 0.265 + o, 0), PANTS, seg=14, rings=10),                                # hip
            tube((0, 0.27 + o, 0), (0, 0.03 + o, 0), 0.1, PANTS, 14, r2=0.083),                   # thigh
            ball(0.083, (0, 0.022 + o, 0), PANTS, seg=12, rings=8),                               # knee
            ball(0.058, (0, 0.03 + o, 0.068), DARK, scale=(1, 1.1, 0.5), seg=10, rings=8),         # knee pad
        ]
    def leg_lower(o):                                                                        # shin, cuff, sock, sneaker
        return [
            tube((0, 0.02 + o, 0), (0, -0.165 + o, 0), 0.08, PANTS, 14, r2=0.066),                # shin
            tube((0, -0.155 + o, 0), (0, -0.19 + o, 0), 0.074, PANTS, 14),                        # turned-up cuff
            tube((0, -0.185 + o, 0), (0, -0.218 + o, 0), 0.052, SOCK, 10),                        # sock
            cube((0.15, 0.1, 0.27), (0, -0.264 + o, 0.055), SHOE, bevel=0.045, segs=3),           # sneaker upper
            cube((0.062, 0.05, 0.03), (0, -0.208 + o, 0.03), SHOE, bevel=0.012),                  # tongue
            ball(0.068, (0, -0.277 + o, 0.166), LABEL, scale=(1.1, 0.75, 0.75), seg=12, rings=8),  # rubber toe cap
            cube((0.006, 0.03, 0.13), (0.077, -0.258 + o, 0.05), SOLE, bevel=0.0),                # side stripes
            cube((0.006, 0.03, 0.13), (-0.077, -0.258 + o, 0.05), SOLE, bevel=0.0),
            cube((0.05, 0.07, 0.03), (0, -0.236 + o, -0.082), SOLE, bevel=0.01),                  # heel tab
            cube((0.07, 0.011, 0.012), (0, -0.214 + o, 0.065), INK, bevel=0.0),                    # laces
            cube((0.07, 0.011, 0.012), (0, -0.216 + o, 0.1), INK, bevel=0.0),
            cube((0.07, 0.011, 0.012), (0, -0.222 + o, 0.135), INK, bevel=0.0),
            cube((0.165, 0.04, 0.29), (0, -0.318 + o, 0.05), SOLE, bevel=0.012),                  # sole
        ]
    legs = []
    for s in ('L', 'R'):
        legs.append(join(leg_upper(0) + leg_lower(0), 'Leg' + s))                               # whole leg (walking, ragdoll): hip 0.32 above centre
        legs.append(join(leg_upper(-0.265), 'Thigh' + s))                                       # seated rider: thigh, pivot at the hip joint
        legs.append(join(leg_lower(-0.022), 'Shin' + s))                                        #   shin + foot, pivot at the knee
    return asset('rider', [torso, torso_ped, head, head_ped, *arms, *legs])


# ---------------------------------------------------------------- delivery box
def build_box():
    parts = [
        cube((0.75, 0.5, 0.75), (0, 0, 0), BOXC, bevel=0.035, segs=2),
        cube((0.17, 0.508, 0.758), (0, 0, 0), TAPE, bevel=0.0),
        cube((0.012, 0.2, 0.28), (0.376, 0.02, 0.12), LABEL, bevel=0.0), cube((0.012, 0.2, 0.28), (-0.376, 0.02, 0.12), LABEL, bevel=0.0),
        cube((0.014, 0.04, 0.18), (0.378, 0.06, 0.12), INK, bevel=0.0), cube((0.014, 0.04, 0.18), (-0.378, 0.06, 0.12), INK, bevel=0.0),
    ]
    return asset('box', [join(parts, 'Box')])


# ---------------------------------------------------------------- traffic car
def build_car():
    parts = [
        cube((2.0, 0.62, 3.9), (0, 0.72, 0), PAINT, bevel=0.14, segs=3),
        cube((1.72, 0.66, 2.0), (0, 1.36, -0.25), GLASS, bevel=0.12, segs=2),
        cube((1.78, 0.12, 1.86), (0, 1.72, -0.28), PAINT, bevel=0.06, segs=2),
        cube((2.04, 0.2, 0.2), (0, 0.5, 1.96), DARK, bevel=0.06), cube((2.04, 0.2, 0.2), (0, 0.5, -1.96), DARK, bevel=0.06),
        cube((0.36, 0.16, 0.06), (0.62, 0.84, 1.95), LIGHT, bevel=0.02), cube((0.36, 0.16, 0.06), (-0.62, 0.84, 1.95), LIGHT, bevel=0.02),
        cube((0.34, 0.14, 0.06), (0.66, 0.84, -1.95), TAIL, bevel=0.02), cube((0.34, 0.14, 0.06), (-0.66, 0.84, -1.95), TAIL, bevel=0.02),
        cube((0.5, 0.14, 0.04), (0, 0.66, 1.98), CHROME, bevel=0.02),
    ]
    for x, z in ((-0.94, 1.25), (0.94, 1.25), (-0.94, -1.25), (0.94, -1.25)):
        parts += [tube((x - 0.15, 0.38, z), (x + 0.15, 0.38, z), 0.38, RUBBER, 18), tube((x - 0.16 * math.copysign(1, -x), 0.38, z), (x + 0.16 * math.copysign(1, x), 0.38, z), 0.2, CHROME, 14)]
    for s in (-1, 1):
        parts.append(cube((0.08, 0.1, 0.16), (s * 1.02, 1.12, 0.62), PAINT, bevel=0.02))
    return asset('car', [join(parts, 'Car')])


# ---------------------------------------------------------------- DUNE TOWN rides (4 wheels, driver seat, cargo bed / carrier)
# Shared rules (match game.js): +z forward, ground y = 0. Wheels are Wheel_FL / FR / RL / RR with their pivot on the axle.
# The driver sits at the game's VEHICLES[..].rider + (0, 0.64, 0) (hips); steering wheel + pedals are where SEAT says.
WOOD = mat('Wood', 0xb07845)
WOODD = mat('WoodDark', 0x7a4f2c)
RUST = mat('Rust', 0x9a4a22, rough=0.9)
RIM = mat('Rim', 0x23252b, rough=0.35, metal=0.4)


def car_wheel(name, x, z, r, w, style):
    c = (x, r, z)
    parts = [torus_x(c, r - w / 2, w / 2, RUBBER, 32, 12),                                   # rounded tyre
             tube((x - w * 0.42, r, z), (x + w * 0.42, r, z), r - w * 0.48, RUBBER, 24)]      # tyre face
    s = 1 if x > 0 else -1
    if style == 'old':                                                                      # white-wall tyre + chrome hubcap
        parts += [tube((x + s * w * 0.4, r, z), (x + s * w * 0.46, r, z), r * 0.78, LABEL, 24),
                  tube((x + s * w * 0.42, r, z), (x + s * w * 0.5, r, z), r * 0.5, PAINT_DARK, 20),
                  ball(r * 0.3, (x + s * w * 0.5, r, z), CHROME, scale=(0.4, 1, 1), seg=16, rings=8)]
    else:                                                                                   # off-road: dark rim, spokes, knobby tread
        parts += [tube((x + s * w * 0.38, r, z), (x + s * w * 0.48, r, z), r * 0.62, RIM, 20),
                  ball(r * 0.16, (x + s * w * 0.5, r, z), CHROME, scale=(0.5, 1, 1), seg=12, rings=6)]
        for i in range(6):
            a = i * math.pi / 3
            parts.append(cube((0.04, r * 0.5, 0.06), (x + s * w * 0.5, r + math.cos(a) * r * 0.32, z + math.sin(a) * r * 0.32), RIM, rot=(a, 0, 0), bevel=0.01))
        for i in range(18):                                                                 # tread blocks
            a = i * 2 * math.pi / 18
            parts.append(cube((w * 0.9, 0.06, 0.12), (x + (w * 0.12 if i % 2 else -w * 0.12), r + math.cos(a) * (r - 0.01), z + math.sin(a) * (r - 0.01)), RUBBER, rot=(a, 0, 0), bevel=0.01))
    return join(parts, name, origin=c)


def wheels4(r, w, tx, wz, style, rear_w=None):
    return [car_wheel('Wheel_FL', tx, wz, r, w, style), car_wheel('Wheel_FR', -tx, wz, r, w, style),
            car_wheel('Wheel_RL', tx, -wz, r, rear_w or w, style), car_wheel('Wheel_RR', -tx, -wz, r, rear_w or w, style)]


def steering(c, r=0.19):                                                                    # steering wheel facing the driver
    deselect()
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.022, major_segments=24, minor_segments=8,
                                     location=G(*c), rotation=(-1.05, 0, 0))
    rim = finish(act(), DARK, smooth=True)
    x, y, z = c
    return [rim, tube((x, y - 0.02, z + 0.02), (x, y - 0.32, z + 0.32), 0.03, DARK, 8),       # column
            cube((0.08, 0.06, 0.2), (x, y, z), DARK, rot=(-1.05, 0, 0), bevel=0.01)]          # spokes / hub


def pedals(x, y, z):
    return [cube((0.08, 0.14, 0.03), (x + dx, y, z), CHROME, rot=(-0.5, 0, 0), bevel=0.008) for dx in (-0.12, 0.0, 0.12)]


def build_truck():
    """Slow old 1950s-style truck with a wooden flatbed. Wheels r 0.42 at x +-0.82, z +-1.35. Driver (left) hips at
    (0.42, 1.12, 0.2), wheel at (0.42, 1.5, 0.62), pedals y 0.85 z 0.72. Bed top y 1.02, centre z -1.15."""
    r = 0.42
    b = [cube((0.12, 0.14, 4.0), (s * 0.55, 0.5, -0.05), DARK, bevel=0.0) for s in (-1, 1)]   # chassis rails
    b += [
        cube((1.28, 0.62, 1.25), (0, 1.07, 1.45), PAINT, bevel=0.2, segs=4),                    # rounded hood
        cube((1.04, 0.56, 0.1), (0, 0.98, 2.08), CHROME, bevel=0.03),                           # grille
        *[cube((0.92, 0.035, 0.12), (0, 0.78 + k * 0.08, 2.12), DARK, bevel=0.0) for k in range(5)],
        cube((2.0, 0.16, 0.2), (0, 0.55, 2.18), CHROME, bevel=0.05),                            # front bumper
        cube((2.0, 0.16, 0.2), (0, 0.55, -2.12), CHROME, bevel=0.05),                           # rear bumper
        cube((1.7, 0.78, 1.15), (0, 1.22, 0.24), PAINT, bevel=0.1),                              # cab lower body (doors)
        cube((1.6, 0.12, 1.12), (0, 2.3, 0.24), PAINT, bevel=0.06),                             # cab roof
        cube((1.62, 0.16, 0.1), (0, 1.63, 0.8), PAINT, bevel=0.03),                              # windshield bottom
        cube((1.25, 0.6, 0.03), (0, 1.97, 0.78), GLASS, rot=(-0.12, 0, 0), bevel=0.0),          # windshield
        cube((1.2, 0.48, 0.03), (0, 1.97, -0.32), GLASS, bevel=0.0),                            # rear window
        *[cube((0.09, 0.72, 0.1), (sx * 0.77, 1.96, sz), PAINT, bevel=0.02) for sx in (-1, 1) for sz in (-0.3, 0.78)],   # pillars
        *[cube((0.1, 0.2, 1.1), (sx * 0.78, 1.72, 0.24), PAINT, bevel=0.02) for sx in (-1, 1)],                         # door tops
        cube((1.4, 0.2, 0.5), (0, 1.0, 0.18), DARK, bevel=0.06),                                # bench seat (top 1.1)
        cube((1.4, 0.62, 0.16), (0, 1.38, -0.12), DARK, bevel=0.06),                            # backrest
        cube((1.45, 0.26, 0.22), (0, 1.58, 0.68), DARK, bevel=0.04),                            # dashboard
        tube((0.25, 1.6, 0.6), (0.25, 1.6, 0.58), 0.05, CREAM, 12), tube((0.55, 1.6, 0.6), (0.55, 1.6, 0.58), 0.05, CREAM, 12),  # gauges
        cube((1.5, 0.05, 1.1), (0, 0.8, 0.24), DARK, bevel=0.0),                                 # cab floor
        *steering((0.42, 1.5, 0.62)), *pedals(0.42, 0.86, 0.72),
        # headlights on the fenders, mirrors, running boards
        *[tube((s * 0.62, 1.02, 1.82), (s * 0.62, 1.02, 1.95), 0.12, CHROME, 16) for s in (-1, 1)],
        *[ball(0.1, (s * 0.62, 1.02, 1.96), LIGHT, scale=(1, 1, 0.45)) for s in (-1, 1)],
        *[tube((s * 0.8, 1.75, 0.78), (s * 1.02, 1.9, 0.82), 0.015, CHROME, 5) for s in (-1, 1)],
        *[ball(0.08, (s * 1.04, 1.93, 0.82), CHROME, scale=(1.2, 1, 0.4)) for s in (-1, 1)],
        *[cube((0.26, 0.06, 1.3), (s * 0.95, 0.58, 0.5), DARK, bevel=0.01) for s in (-1, 1)],
        # wooden flatbed with low stake sides
        cube((1.82, 0.12, 2.0), (0, 0.96, -1.15), WOOD, bevel=0.01),
        *[cube((1.82, 0.02, 0.04), (0, 1.025, -2.05 + k * 0.25), WOODD, bevel=0.0) for k in range(8)],
        *[cube((0.08, 0.36, 2.0), (s * 0.9, 1.2, -1.15), WOOD, bevel=0.01) for s in (-1, 1)],
        cube((1.82, 0.36, 0.08), (0, 1.2, -2.13), WOOD, bevel=0.01),
        *[cube((0.1, 0.5, 0.1), (s * 0.92, 1.18, z), WOODD, bevel=0.0) for s in (-1, 1) for z in (-0.2, -1.15, -2.1)],
        *[cube((0.12, 0.06, 0.06), (s * 0.7, 0.9, -2.2), TAIL, bevel=0.0) for s in (-1, 1)],
        tube((0.55, 0.42, -1.6), (0.6, 0.4, -2.25), 0.04, CHROME, 8),                            # exhaust
        # rust spots: it's OLD
        ball(0.12, (0.86, 1.05, 0.05), RUST, scale=(0.1, 0.8, 1.4)), ball(0.1, (-0.86, 1.15, 0.5), RUST, scale=(0.1, 1, 1.2)),
        ball(0.1, (0.4, 1.38, 1.5), RUST, scale=(1.3, 0.1, 0.9)),
    ]
    for z in (1.35, -1.35):                                                                 # rounded fenders over the wheels
        for s in (-1, 1):
            b.append(dome(1, (s * 0.82, 0.46, z), PAINT_DARK, scale=(0.18, 0.6, 0.66), cut=0.0, seg=20, rings=10))
    return asset('truck', [join(b, 'Body'), *wheels4(r, 0.26, 0.82, 1.35, 'old')])


def build_buggy():
    """Dune buggy: tube roll cage, knobby tyres, engine at the back with a carrier rack on top. Wheels r 0.48 at x +-0.86,
    z +-1.15. Driver (centre) hips at (0, 0.82, -0.1), wheel at (0, 1.12, 0.38), pedals y 0.5 z 0.35. Rack top y 1.1."""
    r = 0.48
    cage = [((s * 0.55, 0.5, 0.6), (s * 0.5, 2.0, 0.12)) for s in (-1, 1)]
    cage += [((s * 0.5, 2.0, 0.12), (s * 0.5, 2.02, -0.5)) for s in (-1, 1)]
    cage += [((s * 0.5, 2.02, -0.5), (s * 0.58, 0.55, -0.75)) for s in (-1, 1)]
    cage += [((-0.5, 2.0, 0.12), (0.5, 2.0, 0.12)), ((-0.5, 2.02, -0.5), (0.5, 2.02, -0.5)), ((-0.5, 2.0, 0.12), (0.5, 2.02, -0.5))]
    cage += [((s * 0.55, 0.5, 0.6), (s * 0.4, 0.62, 1.65)) for s in (-1, 1)] + [((-0.4, 0.62, 1.65), (0.4, 0.62, 1.65))]   # front frame
    cage += [((s * 0.55, 1.1, 0.5), (s * 0.4, 0.75, 1.55)) for s in (-1, 1)]
    cage += [((s * 0.58, 0.55, -0.75), (s * 0.55, 0.6, -1.7)) for s in (-1, 1)] + [((-0.55, 0.6, -1.7), (0.55, 0.6, -1.7))]  # rear frame
    b = [tube(a, c, 0.045, PAINT_DARK, 10) for a, c in cage]
    b += [
        cube((1.1, 0.08, 2.4), (0, 0.46, -0.05), DARK, bevel=0.0),                              # floor pan
        cube((0.95, 0.24, 0.75), (0, 0.72, 1.3), PAINT, bevel=0.1),                              # nose panel
        cube((0.1, 0.4, 1.4), (0.6, 0.72, 0.1), PAINT, bevel=0.04), cube((0.1, 0.4, 1.4), (-0.6, 0.72, 0.1), PAINT, bevel=0.04),  # side panels
        tube((-0.55, 0.62, 1.85), (0.55, 0.62, 1.85), 0.06, DARK, 10),                           # nudge bar
        *[tube((s * 0.5, 0.62, 1.85), (s * 0.4, 0.62, 1.62), 0.05, DARK, 8) for s in (-1, 1)],
        cube((0.62, 0.14, 0.55), (0, 0.66, -0.12), DARK, bevel=0.06),                           # bucket seat (top ~0.73)
        cube((0.62, 0.7, 0.14), (0, 1.05, -0.42), DARK, bevel=0.06), cube((0.06, 0.5, 0.5), (0.3, 0.9, -0.15), DARK), cube((0.06, 0.5, 0.5), (-0.3, 0.9, -0.15), DARK),
        *[cube((0.06, 0.66, 0.04), (s * 0.12, 1.05, -0.35), mat('Harness', 0xe63946), bevel=0.0) for s in (-1, 1)],   # harness straps
        cube((0.7, 0.22, 0.24), (0, 0.95, 0.55), DARK, bevel=0.04),                              # little dash
        *steering((0, 1.12, 0.38), 0.16), *pedals(0, 0.5, 0.35),
        # engine + exhaust at the back, carrier rack on top
        cube((0.82, 0.5, 0.62), (0, 0.78, -1.1), GREY, bevel=0.06),
        *[cube((0.86, 0.04, 0.6), (0, 0.6 + k * 0.08, -1.1), DARK, bevel=0.0) for k in range(4)],
        tube((0.3, 0.7, -1.4), (0.32, 0.92, -1.72), 0.05, CHROME, 8), tube((-0.3, 0.7, -1.4), (-0.32, 0.92, -1.72), 0.05, CHROME, 8),
        cube((1.15, 0.05, 0.92), (0, 1.07, -1.25), DARK, bevel=0.01),                            # carrier deck (top 1.1)
        *[tube((s * 0.57, 1.12, -0.8), (s * 0.57, 1.12, -1.7), 0.022, CHROME, 8) for s in (-1, 1)],
        tube((-0.57, 1.12, -1.7), (0.57, 1.12, -1.7), 0.022, CHROME, 8),
        *[tube((s * 0.55, 1.07, z), (s * 0.5, 0.75, z), 0.02, DARK, 6) for s in (-1, 1) for z in (-0.85, -1.65)],
        # lights on the cage, tail lights, flag whip
        *[tube((s * 0.3, 2.05, 0.15), (s * 0.3, 2.05, 0.25), 0.09, DARK, 12) for s in (-1, 1)],
        *[ball(0.075, (s * 0.3, 2.05, 0.26), LIGHT, scale=(1, 1, 0.4)) for s in (-1, 1)],
        *[ball(0.07, (s * 0.25, 0.85, 1.68), LIGHT, scale=(1, 1, 0.4)) for s in (-1, 1)],
        *[cube((0.1, 0.06, 0.05), (s * 0.5, 0.75, -1.75), TAIL, bevel=0.0) for s in (-1, 1)],
        tube((-0.55, 2.02, -0.5), (-0.6, 3.2, -0.6), 0.008, DARK, 4),
        cube((0.02, 0.22, 0.32), (-0.6, 3.05, -0.75), mat('Flag', 0xff9f1c), bevel=0.0),
    ]
    for s in (-1, 1):                                                                       # suspension arms to the wheel hubs
        for z in (1.15, -1.15):
            b.append(tube((s * 0.5, 0.55, z * 0.85), (s * 0.72, r, z), 0.04, DARK, 6))
            b.append(tube((s * 0.5, 0.95, z * 0.8), (s * 0.7, r + 0.15, z), 0.035, mat('Spring', 0xe63946), 6))
    return asset('buggy', [join(b, 'Body'), *wheels4(r, 0.32, 0.86, 1.15, 'off', rear_w=0.42)])


def build_pickup():
    """Lifted 4x4 pickup: big knobby tyres, light bar, bull bar, open bed. Wheels r 0.55 at x +-0.95, z +-1.55. Driver
    (left) hips at (0.45, 1.45, 0.15), wheel (0.45, 1.8, 0.62), pedals y 1.12 z 0.62. Bed floor top y 1.24, centre z -1.45."""
    r = 0.55
    b = [cube((0.14, 0.18, 4.4), (s * 0.6, 0.82, -0.05), DARK, bevel=0.0) for s in (-1, 1)]   # frame
    b += [
        cube((1.95, 0.6, 1.35), (0, 1.33, 1.6), PAINT, bevel=0.1, segs=3),                      # hood + front
        cube((1.6, 0.46, 0.1), (0, 1.27, 2.28), DARK, bevel=0.02),                              # grille
        *[cube((1.5, 0.04, 0.12), (0, 1.12 + k * 0.1, 2.3), GREY, bevel=0.0) for k in range(4)],
        cube((0.5, 0.12, 0.13), (0, 1.32, 2.33), CHROME, bevel=0.02),                           # badge bar
        *[cube((0.34, 0.16, 0.1), (s * 0.72, 1.4, 2.29), LIGHT, bevel=0.02) for s in (-1, 1)],   # headlights
        cube((2.15, 0.32, 0.32), (0, 0.98, 2.38), DARK, bevel=0.04),                            # bumper
        *[tube((s * 0.7, 0.98, 2.45), (s * 0.6, 1.62, 2.42), 0.05, DARK, 10) for s in (-1, 1)],  # bull bar
        tube((-0.7, 1.62, 2.42), (0.7, 1.62, 2.42), 0.05, DARK, 10),
        cube((2.0, 0.72, 1.65), (0, 1.32, 0.18), PAINT, bevel=0.08),                            # cab lower (doors)
        cube((1.9, 0.12, 1.45), (0, 2.62, 0.12), PAINT, bevel=0.05),                            # roof
        cube((1.7, 0.62, 0.03), (0, 2.18, 0.96), GLASS, rot=(-0.35, 0, 0), bevel=0.0),          # windshield
        cube((1.6, 0.5, 0.03), (0, 2.18, -0.58), GLASS, bevel=0.0),                             # rear window
        *[cube((0.03, 0.5, 0.65), (s * 0.97, 2.18, sz), GLASS, bevel=0.0) for s in (-1, 1) for sz in (0.55, -0.15)],   # side windows
        *[cube((0.1, 0.95, 0.1), (s * 0.93, 2.15, sz), PAINT, bevel=0.02) for s in (-1, 1) for sz in (-0.6, 0.2, 0.98)],  # pillars
        *[cube((0.1, 0.12, 1.6), (s * 0.95, 1.73, 0.18), PAINT, bevel=0.02) for s in (-1, 1)],   # belt line
        cube((1.55, 0.12, 0.2), (0, 2.75, 0.55), DARK, bevel=0.02),                             # roof light bar
        *[cube((0.24, 0.1, 0.06), (-0.54 + k * 0.36, 2.75, 0.66), LIGHT, bevel=0.01) for k in range(4)],
        cube((1.7, 0.2, 0.55), (0, 1.3, 0.0), DARK, bevel=0.06),                                # seats (top 1.4)
        cube((1.7, 0.7, 0.16), (0, 1.72, -0.3), DARK, bevel=0.06),
        cube((1.8, 0.3, 0.3), (0, 1.86, 0.78), DARK, bevel=0.05),                               # dashboard
        cube((1.8, 0.05, 1.5), (0, 1.06, 0.15), DARK, bevel=0.0),                               # cab floor
        *steering((0.45, 1.8, 0.62)), *pedals(0.45, 1.13, 0.62),
        # bed
        cube((1.82, 0.1, 1.75), (0, 1.19, -1.45), DARK, bevel=0.0),
        *[cube((0.12, 0.52, 1.85), (s * 0.95, 1.46, -1.45), PAINT, bevel=0.03) for s in (-1, 1)],
        cube((1.95, 0.52, 0.12), (0, 1.46, -2.38), PAINT, bevel=0.03),                          # tailgate
        *[cube((0.12, 0.2, 0.08), (s * 0.85, 1.55, -2.45), TAIL, bevel=0.01) for s in (-1, 1)],
        cube((2.0, 0.26, 0.26), (0, 0.98, -2.45), DARK, bevel=0.03), cube((0.12, 0.12, 0.3), (0, 0.9, -2.65), CHROME, bevel=0.02),  # bumper + hitch
        *[cube((0.28, 0.07, 1.4), (s * 1.08, 0.88, 0.3), CHROME, bevel=0.02) for s in (-1, 1)],  # step bars
        *[tube((s * 1.0, 1.95, 0.9), (s * 1.18, 2.0, 0.92), 0.02, DARK, 5) for s in (-1, 1)],   # mirrors
        *[cube((0.06, 0.2, 0.28), (s * 1.2, 2.0, 0.9), DARK, bevel=0.02) for s in (-1, 1)],
        tube((0.7, 0.62, -1.9), (0.72, 0.6, -2.55), 0.05, CHROME, 8),                            # exhaust
    ]
    for z in (1.55, -1.55):                                                                 # chunky fender flares
        for s in (-1, 1):
            b.append(dome(1, (s * 0.95, 0.62, z), DARK, scale=(0.2, 0.72, 0.78), cut=0.05, seg=20, rings=10))
    return asset('pickup', [join(b, 'Body'), *wheels4(r, 0.42, 0.95, 1.55, 'off')])


build_scooter(); build_bike(); build_moto(); build_rider(); build_box(); build_car()
def build_dirt():
    """Dune Town dirt bike: tall and light, long-travel forks, high front fender, knobby tyres, flat seat, high pipe, and a
    small delivery rack. Wheels r 0.42 at z +-0.78. Rider hips at (0, 1.12, -0.05), grips (+-0.42, 1.38, 0.42),
    pegs y 0.57 z -0.05, rack top y 1.08 at z -0.92, exhaust tip (0.22, 0.98, -0.82)."""
    r = 0.42
    NUM = mat('NumberPlate', 0xf8f8f8)
    b = [
        # frame: steering head, top + down tubes, seat rails, swingarm
        tube((0, 1.12, 0.38), (0, 0.98, -0.2), 0.035, PAINT_DARK), tube((0, 1.06, 0.36), (0, 0.46, 0.05), 0.04, PAINT_DARK),
        tube((0, 0.46, 0.05), (0, 0.42, -0.25), 0.035, PAINT_DARK), tube((0, 0.42, -0.25), (0, 1.0, -0.22), 0.035, PAINT_DARK),
        tube((0.06, 0.98, -0.2), (0.06, 1.02, -0.85), 0.022, PAINT_DARK), tube((-0.06, 0.98, -0.2), (-0.06, 1.02, -0.85), 0.022, PAINT_DARK),
        tube((0.08, 0.45, -0.22), (0.07, r, -0.78), 0.032, GREY), tube((-0.08, 0.45, -0.22), (-0.07, r, -0.78), 0.032, GREY),   # swingarm
        tube((0, 0.95, -0.3), (0.04, 0.5, -0.5), 0.045, mat('Spring', 0xe63946)),                      # rear shock
        # engine (small single), tank + shrouds, flat seat, side plates
        cube((0.26, 0.32, 0.36), (0, 0.6, -0.05), GREY, bevel=0.04), tube((0, 0.78, 0.0), (0, 0.92, 0.12), 0.09, CHROME, 12),
        *[cube((0.28, 0.02, 0.3), (0, 0.66 + k * 0.05, 0.08), DARK, bevel=0.0) for k in range(4)],
        cube((0.36, 0.26, 0.5), (0, 1.1, 0.12), PAINT, bevel=0.08, segs=3),                           # tank
        *[cube((0.05, 0.3, 0.42), (s * 0.19, 1.02, 0.18), PAINT, rot=(0.25, 0, 0), bevel=0.03) for s in (-1, 1)],   # radiator shrouds
        cube((0.26, 0.1, 0.95), (0, 1.07, -0.35), DARK, bevel=0.04),                                 # long flat seat (top ~1.12)
        *[cube((0.03, 0.22, 0.3), (s * 0.14, 0.92, -0.62), NUM, bevel=0.02) for s in (-1, 1)],        # side number plates
        cube((0.2, 0.06, 0.55), (0, 1.0, -0.98), PAINT, rot=(-0.25, 0, 0), bevel=0.02),              # rear fender (up-swept)
        cube((0.1, 0.05, 0.03), (0, 0.98, -1.24), TAIL, bevel=0.005),
        # long-travel forks, triple clamps, wide bars, number plate, high front fender
        *[tube((s * 0.09, 1.3, 0.42), (s * 0.09, 0.62, 0.74), 0.034, CHROME) for s in (-1, 1)],
        *[tube((s * 0.09, 0.66, 0.72), (s * 0.09, r, 0.78), 0.04, DARK) for s in (-1, 1)],
        cube((0.26, 0.05, 0.12), (0, 1.3, 0.42), DARK, bevel=0.01), cube((0.26, 0.05, 0.12), (0, 1.1, 0.48), DARK, bevel=0.01),
        tube((-0.44, 1.38, 0.42), (0.44, 1.38, 0.42), 0.02, DARK), tube((0, 1.31, 0.42), (0, 1.38, 0.42), 0.02, DARK),
        *[tube((s * 0.34, 1.38, 0.42), (s * 0.46, 1.38, 0.42), 0.032, RUBBER) for s in (-1, 1)],
        *[cube((0.06, 0.1, 0.06), (s * 0.48, 1.38, 0.46), PAINT, bevel=0.02) for s in (-1, 1)],       # hand guards
        cube((0.3, 0.32, 0.04), (0, 1.2, 0.58), NUM, rot=(-0.3, 0, 0), bevel=0.03),                  # front number plate
        ball(0.06, (0, 1.22, 0.61), LIGHT, scale=(1, 0.7, 0.4)),                                     # small light
        cube((0.2, 0.05, 0.6), (0, 0.98, 0.82), PAINT, rot=(0.3, 0, 0), bevel=0.02),                 # high front fender
        # high pipe along the right side, footpegs, small delivery rack
        tube((0.08, 0.72, 0.18), (0.2, 0.9, -0.2), 0.035, CHROME), tube((0.2, 0.9, -0.2), (0.21, 0.96, -0.6), 0.06, mat('Carbon', 0x2b2b2e), r2=0.065),
        tube((0.21, 0.96, -0.6), (0.22, 0.98, -0.82), 0.03, CHROME),
        *[tube((s * 0.12, 0.57, -0.05), (s * 0.24, 0.57, -0.07), 0.022, DARK, 6) for s in (-1, 1)],
        cube((0.6, 0.04, 0.62), (0, 1.06, -0.92), DARK, bevel=0.01),                                 # rack (boxes sit at y 1.08)
        *[tube((s * 0.29, 1.09, -0.62), (s * 0.29, 1.09, -1.22), 0.016, CHROME, 6) for s in (-1, 1)],
        *[tube((s * 0.25, 1.05, -0.7), (s * 0.08, 0.98, -0.5), 0.015, DARK, 5) for s in (-1, 1)],
    ]
    return asset('dirt', [join(b, 'Body'), wheel('Wheel_F', 0.78, r, 0.14, 'dirt'), wheel('Wheel_R', -0.78, r, 0.16, 'dirt')])


build_truck(); build_buggy(); build_pickup(); build_dirt()


# ---------------------------------------------------------------- export
for name, objs in ASSETS.items():
    deselect()
    for o in objs:
        o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f'EXPORTED {name}.glb  objects={len(objs)}  tris={tris}')


# ---------------------------------------------------------------- previews (workbench, fast + reliable headless)
scene.render.engine = 'BLENDER_WORKBENCH'
sh = scene.display.shading
sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.show_shadows = True
sh.background_type = 'VIEWPORT' if hasattr(sh, 'background_type') else sh.background_type
scene.render.resolution_x = scene.render.resolution_y = 640
scene.render.film_transparent = False
world = bpy.data.worlds.new('W'); world.color = (0.55, 0.75, 0.95); scene.world = world
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.type = 'ORTHO'
for name, objs in ASSETS.items():
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.hide_render = o not in objs
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    center = (lo + hi) / 2; size = max(hi - lo)
    if name == 'rider':  # rider parts all sit at the origin: lay them out for the preview
        for i, o in enumerate(objs):
            o.location = Vector(((i - 2.5) * 0.55, 0, 0))
        center, size = Vector((0, 0, 0)), 3.6
    direction = G(1.1, 0.75, 1.3).normalized()
    cam.location = center + direction * 20
    cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = size * 1.35
    scene.render.filepath = os.path.join(PREV, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', name)
