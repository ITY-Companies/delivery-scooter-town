"""Renders a lit showcase of the character from assets/models/rider.glb (Cycles), posed like in the game.

Run:  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/render_character.py -- <project folder>
Writes tools/blender/previews/character_showcase.png and character_face.png
"""
import bpy, math, os, sys
from mathutils import Vector

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT = os.path.join(ROOT, 'tools', 'blender', 'previews')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'assets', 'models', 'rider.glb'))
SRC = {o.name: o for o in scene.objects if o.type == 'MESH'}
for o in SRC.values():
    o.hide_render = True; o.hide_set(True)


def G(x, y, z):                       # game coords (y up, z forward) -> blender
    return Vector((x, -z, y))


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1,)


def recolored(obj, colors):
    """Copy of a part with some materials swapped for new colours (by material name)."""
    o = obj.copy(); o.data = obj.data.copy(); scene.collection.objects.link(o)
    for i, m in enumerate(o.data.materials):
        if m and m.name.split('.')[0] in colors:
            nm = m.copy(); nm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(colors[m.name.split('.')[0]])
            o.data.materials[i] = nm
    o.hide_render = False; o.hide_set(False)
    return o


UPPER, FORE_C = 0.26, 0.12
def place(o, pos, rx=0.0, ry=0.0, rz=0.0, base=(0, 0, 0), yaw=0.0):
    """Put a part at game-space pos (relative to the character), rotated about game x (rx) / z (rz), whole character turned by yaw."""
    c, s = math.cos(yaw), math.sin(yaw)
    x, y, z = pos
    wx, wz = x * c + z * s, -x * s + z * c
    o.location = G(base[0] + wx, base[1] + y, base[2] + wz)
    o.rotation_mode = 'YXZ'
    o.rotation_euler = (rx, -rz, ry + yaw)


def character(base, yaw, head='Head', colors=None, arm=(-0.25, -0.35), elbow=(-0.55, -0.4), legs=(0.08, -0.08), wave=False):
    colors = colors or {}
    def part(n): return recolored(SRC[n], colors)
    place(part('TorsoPed' if head == 'HeadPed' and 'TorsoPed' in SRC else 'Torso'), (0, 0.94, 0), base=base, yaw=yaw)   # townsfolk: no backpack
    place(part(head), (0, 1.44, 0), base=base, yaw=yaw)
    for side, x, a, e in (('L', 0.31, arm[0], elbow[0]), ('R', -0.31, arm[1], elbow[1])):
        if wave and side == 'R':
            a, e = -2.6, -0.6
        sy = 1.18
        up = (x, sy - UPPER / 2 * math.cos(a), -UPPER / 2 * math.sin(a))
        ex, ey, ez = x, sy - UPPER * math.cos(a), -UPPER * math.sin(a)
        fore = (ex, ey - FORE_C * math.cos(a + e), ez - FORE_C * math.sin(a + e))
        place(part('Arm' + side), up, rx=a, base=base, yaw=yaw)
        place(part('Fore' + side), fore, rx=a + e, base=base, yaw=yaw)
    for side, x, la in (('L', 0.12, legs[0]), ('R', -0.12, legs[1])):
        place(part('Leg' + side), (x, 0.64 - 0.32 * math.cos(la), -0.32 * math.sin(la)), rx=la, base=base, yaw=yaw)


# the rider (front 3/4), the rider from behind (backpack), and a townsperson waving (hair head, other colours)
character((-1.15, 0, 0), 0.35)
character((0.0, 0, -0.25), math.pi - 0.45)
character((1.15, 0, 0), -0.35, head='HeadPed', wave=True,
          colors={'Shirt': 0x2a9d8f, 'Helmet': 0x5a3825, 'Pants': 0x3a3a3a, 'Bag': 0xf4a261, 'Shoe': 0xffffff, 'Skin': 0xc68642})

# floor, lights, camera
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
floor = bpy.context.active_object
fm = bpy.data.materials.new('Floor'); fm.use_nodes = True
fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0xdfe7f2)
floor.data.materials.append(fm)
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = lin(0xbcd7f5)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
def light(kind, loc, energy, size=1.0, rot=None, color=(1, 1, 1)):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = color
    if kind == 'AREA': d.size = size
    if kind == 'SUN': d.angle = math.radians(6)
    o = bpy.data.objects.new(kind, d); scene.collection.objects.link(o); o.location = loc
    if rot: o.rotation_euler = rot
    return o
light('SUN', (3, -4, 6), 3.2, rot=(math.radians(50), 0, math.radians(35)), color=(1, 0.96, 0.9))
light('AREA', (-3, -3, 2.5), 250, size=3, rot=(math.radians(70), 0, math.radians(-45)), color=(0.85, 0.9, 1))
light('AREA', (0, 3, 3), 300, size=3, rot=(math.radians(-60), 0, 0))           # rim light from behind
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'; scene.cycles.samples = 64; scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'AgX' if 'AgX' in [v.identifier for v in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'


def shoot(name, eye, target, lens, w, h):
    cam.location = Vector(eye); cam.data.lens = lens
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name)


shoot('character_showcase.png', (0.3, -5.6, 1.55), (0.0, 0, 0.95), 42, 1600, 900)
shoot('character_face.png', (-1.15 + 0.22, -0.95, 1.5), (-1.15 + 0.05, 0.05, 1.44), 60, 900, 900)
