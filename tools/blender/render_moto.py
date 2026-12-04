"""Renders a lit showcase of the motorcycle (assets/models/moto.glb), with the rider on it, in Cycles.

Run:  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/render_moto.py -- <project folder>
Writes tools/blender/previews/moto_showcase.png
"""
import bpy, math, os, sys
from mathutils import Vector

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT = os.path.join(ROOT, 'tools', 'blender', 'previews')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1,)


def load(path):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return {o.name.split('.')[0]: o for o in scene.objects if o not in before and o.type == 'MESH'}


def G(x, y, z): return Vector((x, -z, y))


def paint(objs, colors):
    for o in objs:
        for i, m in enumerate(o.data.materials):
            if m and m.name.split('.')[0] in colors:
                nm = m.copy(); nm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(colors[m.name.split('.')[0]])
                o.data.materials[i] = nm


def bike(base, yaw, with_rider):
    parts = load(os.path.join(ROOT, 'assets', 'models', 'moto.glb'))
    paint(parts.values(), {'Paint': 0x3a3d5c, 'PaintDark': 0x2d2f47})            # the game's navy motorcycle
    for o in parts.values():
        p = Vector(o.location); o.location = Vector((base[0], base[1], 0)) + Vector((p.x * math.cos(yaw) - p.y * math.sin(yaw), p.x * math.sin(yaw) + p.y * math.cos(yaw), p.z))
        o.rotation_mode = "XYZ"; o.rotation_euler.z += yaw
    if not with_rider:
        return
    R = load(os.path.join(ROOT, 'assets', 'models', 'rider.glb'))
    R['HeadPed'].hide_render = True
    rid = (0, 0.62, -0.3)                                                         # VEHICLES.moto.rider in the game
    UPPER, FORE_C = 0.26, 0.12
    def put(o, pos, rx=0.0):
        x, y, z = pos[0] + rid[0], pos[1] + rid[1], pos[2] + rid[2]
        v = G(x, y, z); c, s = math.cos(yaw), math.sin(yaw)
        o.location = Vector((base[0] + v.x * c - v.y * s, base[1] + v.x * s + v.y * c, v.z))
        o.rotation_mode = 'XYZ'; o.rotation_euler = (rx, 0, yaw)
    put(R['Torso'], (0, 0.94, 0)); put(R['Head'], (0, 1.44, 0))
    a, e = -0.85, -0.8
    for side, x in (('L', 0.31), ('R', -0.31)):
        put(R['Arm' + side], (x, 1.18 - UPPER / 2 * math.cos(a), -UPPER / 2 * math.sin(a)), a)
        ey, ez = 1.18 - UPPER * math.cos(a), -UPPER * math.sin(a)
        put(R['Fore' + side], (x, ey - FORE_C * math.cos(a + e), ez - FORE_C * math.sin(a + e)), a + e)
    la = -1.25
    for side, x in (('L', 0.12), ('R', -0.12)):
        put(R['Leg' + side], (x, 0.64 - 0.32 * math.cos(la), -0.32 * math.sin(la)), la)


bike((-1.5, 0.3), math.radians(-35), False)         # 3/4 front, exhaust side
bike((1.4, 0.0), math.radians(125), False)          # bare bike from the other side (chain side)

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
fm = bpy.data.materials.new('Floor'); fm.use_nodes = True
fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0x8f97a6)
bpy.context.active_object.data.materials.append(fm)
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = lin(0xbcd7f5)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
def light(kind, loc, energy, size=1.0, rot=None, color=(1, 1, 1)):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = color
    if kind == 'AREA': d.size = size
    if kind == 'SUN': d.angle = math.radians(5)
    o = bpy.data.objects.new(kind, d); scene.collection.objects.link(o); o.location = loc
    if rot: o.rotation_euler = rot
light('SUN', (3, -4, 6), 3.4, rot=(math.radians(48), 0, math.radians(30)), color=(1, 0.96, 0.9))
light('AREA', (-4, -3, 2.5), 300, size=4, rot=(math.radians(70), 0, math.radians(-50)), color=(0.85, 0.9, 1))
light('AREA', (0, 4, 3), 400, size=4, rot=(math.radians(-60), 0, 0))
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 64; scene.cycles.use_denoising = True
eye, target = Vector((0.0, -6.2, 1.9)), Vector((0.0, 0.1, 0.65))
cam.location = eye; cam.data.lens = 40
cam.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.render.filepath = os.path.join(OUT, 'moto_showcase.png')
bpy.ops.render.render(write_still=True)
print('RENDERED moto_showcase.png')
