"""Renders the Dune Town rides (dirt bike, old truck, buggy, 4x4 pickup) side by side in Cycles.

Run:  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/render_rides.py -- <project folder>
Writes tools/blender/previews/dune_rides.png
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


def ride(name, base, yaw, paint):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'assets', 'models', name + '.glb'))
    for o in [o for o in scene.objects if o not in before and o.type == 'MESH']:
        for i, m in enumerate(o.data.materials):
            n = m.name.split('.')[0] if m else ''
            if n in ('Paint', 'PaintDark'):
                nm = m.copy(); col = paint if n == 'Paint' else tuple(int(((paint >> s) & 255) * 0.75) for s in (16, 8, 0))
                hx = col if isinstance(col, int) else (col[0] << 16) | (col[1] << 8) | col[2]
                nm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(hx); o.data.materials[i] = nm
            if n == 'Glass':
                bs = m.node_tree.nodes['Principled BSDF']; bs.inputs['Alpha'].default_value = 0.35
        p = Vector(o.location); o.rotation_mode = 'XYZ'
        o.location = Vector((base[0], base[1], 0)) + Vector((p.x * math.cos(yaw) - p.y * math.sin(yaw), p.x * math.sin(yaw) + p.y * math.cos(yaw), p.z))
        o.rotation_euler.z += yaw


ride('dirt', (-8.6, 0.2), math.radians(-55), 0xff6b00)
ride('truck', (-3.8, 0.8), math.radians(-35), 0x6d9dc5)
ride('buggy', (1.2, -0.3), math.radians(-35), 0x2a9d8f)
ride('pickup', (6.4, 0.7), math.radians(-35), 0xc1121f)

bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
fm = bpy.data.materials.new('Sand'); fm.use_nodes = True
fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0xe6c48a)
bpy.context.active_object.data.materials.append(fm)
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = lin(0xbfe3ff)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
def light(kind, loc, energy, size=1.0, rot=None, color=(1, 1, 1)):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = color
    if kind == 'AREA': d.size = size
    if kind == 'SUN': d.angle = math.radians(4)
    o = bpy.data.objects.new(kind, d); scene.collection.objects.link(o); o.location = loc
    if rot: o.rotation_euler = rot
light('SUN', (3, -4, 6), 3.6, rot=(math.radians(45), 0, math.radians(30)), color=(1, 0.95, 0.85))
light('AREA', (-6, -6, 4), 500, size=6, rot=(math.radians(60), 0, math.radians(-45)), color=(0.85, 0.9, 1))
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 48; scene.cycles.use_denoising = True
eye, target = Vector((-1.0, -16.5, 4.6)), Vector((-1.0, 0.0, 1.0))
cam.location = eye; cam.data.lens = 35
cam.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_x, scene.render.resolution_y = 1600, 760
scene.render.filepath = os.path.join(OUT, 'dune_rides.png')
bpy.ops.render.render(write_still=True)
print('RENDERED dune_rides.png')
