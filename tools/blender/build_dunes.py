"""Builds the DUNE TOWN desert terrain: the big drivable sand country around Dune Town.

Run headless:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_dunes.py -- <project folder>

Writes
  assets/models/dunes.glb        terrain mesh "DuneTerrain" (vertex-coloured sand: crests, troughs, rock, oasis grass)
                                 + "OasisWater" pond surface + "Camp" (tent, fire pit, crates, flag) used at the camps
  assets/models/dune_height.json the same height grid the mesh is built from (the game walks / drives / does physics on it)
  tools/blender/previews/dunes.png

Game coordinates (x, y-up, z), y = 0 is road level. Dune Town's streets + lots (x 576..768, z -96..96) stay flat (height 0);
the land rolls up into dunes, a mesa, rocky hills and an oasis basin around it, and climbs to a high ridge at the edge.
"""
import bpy, bmesh, math, os, sys, json, random
from mathutils import Vector

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
MODELS = os.path.join(ROOT, 'assets', 'models')
PREV = os.path.join(ROOT, 'tools', 'blender', 'previews')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

X0, X1, Z0, Z1, STEP = 330.0, 1300.0, -440.0, 440.0, 5.0       # terrain extent (game metres) + grid spacing
NX, NZ = int((X1 - X0) / STEP) + 1, int((Z1 - Z0) / STEP) + 1
TOWN = (576 - 16, 768 + 16, -96 - 16, 96 + 16)                    # flat zone: the town + its kerbs
# The land is NOT square: an egg-shaped outline round (780, 0) with wobbly lobes (must match the game's map edge = 'e')
OC, RX_E, RX_W, RZ = (780.0, 0.0), 480.0, 400.0, 380.0
# Outposts out in the dunes (48 m lot grid, flattened to road level): 5 restaurants, a gas station, a small hamlet + stall.
# (These positions are also in game.js: REST_LOTS / GAS_LOTS / OUTPOST_LOTS.)
OUTPOSTS = [(984.0, 168.0), (984.0, -168.0), (792.0, 216.0), (792.0, -216.0), (504.0, 168.0), (1080.0, 24.0), (600.0, -216.0)]
CAMPS = [('Oasis Camp', 735.0, -120.0), ('Mesa Lookout', 905.0, 85.0), ('Dune Ranch', 1150.0, -110.0), ('Rock Garden', 505.0, -95.0),
         ('Sunset Point', 1080.0, 150.0), ('Scorpion Ridge', 695.0, -285.0), ('Cactus Flats', 895.0, 265.0), ('Nomad Tents', 505.0, 60.0)]
OASIS = (735.0, -170.0, 28.0)                                     # basin centre + radius (pond in the middle)
MESA = (905.0, 85.0, 34.0, 66.0, 16.0)                            # centre, flat-top radius, foot radius, height
HILLS = [(560.0, -170.0, 40.0, 13.0), (680.0, 170.0, 34.0, 9.0), (880.0, -230.0, 32.0, 11.0), (1180.0, 110.0, 38.0, 12.0),
         (450.0, -20.0, 30.0, 9.0), (1040.0, -40.0, 30.0, 8.0), (1100.0, -260.0, 34.0, 10.0), (620.0, 330.0, 30.0, 9.0)]


def outline(x, z):
    """Metres INSIDE the wobbly egg-shaped outline (negative outside)."""
    dx, dz = x - OC[0], z - OC[1]
    rx = RX_E if dx > 0 else RX_W
    th = math.atan2(dz, dx)
    f = 1 + 0.12 * math.sin(3 * th + 1) + 0.06 * math.sin(5 * th + 2.3) + 0.04 * math.sin(7 * th + 0.7)
    r = math.hypot(dx / rx, dz / RZ)
    R = 1 / math.hypot(math.cos(th) / rx, math.sin(th) / RZ)        # ellipse radius in this direction
    return (f - r) * R


def G(x, y, z):
    return Vector((x, -z, y))


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)


def rect_dist(x, z, r):                                          # distance from (x, z) to a rectangle (0 inside)
    dx = max(r[0] - x, 0, x - r[1]); dz = max(r[2] - z, 0, z - r[3]); return math.hypot(dx, dz)


def raw_height(x, z):
    # wind-shaped dunes: sharp crests running across the wind, a second smaller set, and gentle rolling noise
    u = x * 0.82 + z * 0.57; v = -x * 0.57 + z * 0.82
    crest = 1 - abs(math.sin(u * 0.034 + 0.9 * math.sin(v * 0.018)))
    h = 6.0 * crest ** 1.7 * (0.75 + 0.25 * math.sin(v * 0.013))   # big dune crests (taller in some places)
    crest2 = 1 - abs(math.sin(u * 0.071 + 1.7 + 0.6 * math.sin(v * 0.041)))
    h += 1.8 * crest2 ** 2.2
    h += 1.4 * math.sin(x * 0.051) * math.sin(z * 0.043) + 0.7 * math.sin(x * 0.11 + z * 0.07)
    h = max(0.0, h + 0.8)
    for cx, cz, r, hh in HILLS:                                  # rocky round hills
        d = math.hypot(x - cx, z - cz); h += hh * smooth(r, 0, d) ** 1.3
    mx, mz, rin, rout, mh = MESA                                 # flat-topped mesa with drivable slopes
    d = math.hypot(x - mx, z - mz); m = mh * smooth(rout, rin, d)
    h = max(h, m + (0.4 * math.sin(x * 0.2) * math.sin(z * 0.17) if d < rin else 0))
    ox, oz, orad = OASIS                                         # oasis basin: scoop down to a flat floor
    d = math.hypot(x - ox, z - oz); h = h * smooth(orad * 0.55, orad * 1.6, d) + 0.25
    return h


def flatten(x, z):
    """0 = flat at road level (town, outposts), 1 = free dunes."""
    k = smooth(0, 46, rect_dist(x, z, TOWN))
    for cx, cz in OUTPOSTS:                                      # each outpost lot (+ its parking ring in front) is flat
        k = min(k, smooth(0, 34, rect_dist(x, z, (cx - 22, cx + 22, cz - 22, cz + 28))))
    return k


def height(x, z):
    h = raw_height(x, z) * flatten(x, z)                         # the town + outposts stay flat; dunes rise beyond them
    for _, cx, cz in CAMPS:                                      # level pads for the camps
        d = math.hypot(x - cx, z - cz); pad = raw_height(cx, cz) * flatten(cx, cz)
        k = smooth(16, 9, d); h = h * (1 - k) + pad * k
    e = outline(x, z)                                            # a high, wobbly ridge along the outline (the map edge)
    h += (16.0 + 6.0 * math.sin(x * 0.047 + z * 0.039) + 3.0 * math.sin(x * 0.11 - z * 0.08)) * smooth(48, 4, e) ** 1.4
    if e < 0:
        h += min(-e, 60) * 0.12                                  # beyond it the land keeps rising a little
    return round(h, 3)


# ---------------------------------------------------------------- height grid + map edge (shared with the game)
for name, x, z in [('outpost', *p) for p in OUTPOSTS] + [(c[0], c[1], c[2]) for c in CAMPS]:
    e = outline(x, z)
    print(f'  {name:15s} ({x:6.0f},{z:6.0f})  {e:5.0f} m inside the edge' + ('   <-- TOO CLOSE' if e < 70 else ''))
H = [[height(X0 + i * STEP, Z0 + j * STEP) for i in range(NX)] for j in range(NZ)]   # H[j][i]
E = [[round(outline(X0 + i * STEP, Z0 + j * STEP)) for i in range(NX)] for j in range(NZ)]
camps_out = [{'name': n, 'x': x, 'z': z, 'y': height(x, z)} for n, x, z in CAMPS]
with open(os.path.join(MODELS, 'dune_height.json'), 'w') as f:
    json.dump({'x0': X0, 'z0': Z0, 'step': STEP, 'nx': NX, 'nz': NZ, 'h': [v for row in H for v in row],
               'e': [v for row in E for v in row],                    # metres inside the outline (drivable where e > 24)
               'oasis': {'x': OASIS[0], 'z': OASIS[1], 'r': OASIS[2] * 0.62, 'y': 0.25},
               'camps': camps_out, 'outposts': OUTPOSTS}, f, separators=(',', ':'))
print('WROTE dune_height.json', NX, 'x', NZ)


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(h):
    return [lin(((h >> s) & 255) / 255) for s in (16, 8, 0)]


def mix(a, b, t):
    return [a[k] + (b[k] - a[k]) * t for k in range(3)]


SAND, SAND_LIGHT, SAND_DARK = rgb(0xe3b878), rgb(0xf1d3a0), rgb(0xc8955a)
ROCK, ROCK_DARK, GRASS = rgb(0xb5714a), rgb(0x8f5638), rgb(0x8fae4e)
rnd = random.Random(7)


def colour(x, z, i, j):
    h = H[j][i]
    hx = (H[j][min(i + 1, NX - 1)] - H[j][max(i - 1, 0)]) / (2 * STEP)
    hz = (H[min(j + 1, NZ - 1)][i] - H[max(j - 1, 0)][i]) / (2 * STEP)
    slope = math.hypot(hx, hz)
    lee = max(0.0, -(hx * 0.82 + hz * 0.57)) / (slope + 1e-4) if slope > 0.02 else 0
    c = mix(SAND, SAND_LIGHT, max(0, min(1, (h % 6) / 6 * 0.5 + 0.35 * (1 - slope * 3))))    # sunny crests
    c = mix(c, SAND_DARK, min(0.55, lee * slope * 2.2 + 0.08 * math.sin(x * 0.6 + z * 0.9)))  # shaded lee sides + ripples
    rocky = smooth(0.45, 0.8, slope)                                                           # only really steep = bare rock
    for cx, cz, r, hh in HILLS:                                                                # rocky outcrops on the hill tops
        rocky = max(rocky, 0.6 * smooth(r * 0.45, r * 0.15, math.hypot(x - cx, z - cz)) * (0.6 + 0.4 * math.sin(x * 0.9) * math.sin(z * 0.8)))
    mx, mz, rin, rout, mh = MESA
    dm = math.hypot(x - mx, z - mz)
    rocky = max(rocky, 0.85 * smooth(rin * 0.95, rin * 1.25, dm) * smooth(rout, rout * 0.8, dm))  # mesa cliffs
    c = mix(c, mix(ROCK, ROCK_DARK, rnd.random() * 0.5), rocky)
    ox, oz, orad = OASIS
    c = mix(c, GRASS, 0.85 * smooth(orad * 1.05, orad * 0.65, math.hypot(x - ox, z - oz)))     # green around the oasis
    n = 0.94 + rnd.random() * 0.1
    return [min(1, v * n) for v in c]


# ---------------------------------------------------------------- terrain mesh (vertex colours + world-space UVs)
bm = bmesh.new()
verts = [[bm.verts.new(G(X0 + i * STEP, H[j][i], Z0 + j * STEP)) for i in range(NX)] for j in range(NZ)]
bm.verts.ensure_lookup_table()
uv_layer = bm.loops.layers.uv.new('UVMap')
col_layer = bm.loops.layers.color.new('Col')
cols = [[colour(X0 + i * STEP, Z0 + j * STEP, i, j) for i in range(NX)] for j in range(NZ)]
for j in range(NZ - 1):
    for i in range(NX - 1):
        # triangulate the same way the game interpolates heights: diagonal from (i, j) to (i+1, j+1)
        for tri in (((i, j), (i + 1, j + 1), (i + 1, j)), ((i, j), (i, j + 1), (i + 1, j + 1))):
            f = bm.faces.new([verts[b][a] for a, b in tri])
            for loop, (a, b) in zip(f.loops, tri):
                loop[uv_layer].uv = ((X0 + a * STEP) / 6.0, (Z0 + b * STEP) / 6.0)
                loop[col_layer] = (*cols[b][a], 1.0)
bm.normal_update()
me = bpy.data.meshes.new('DuneTerrain'); bm.to_mesh(me); bm.free()
terrain = bpy.data.objects.new('DuneTerrain', me); scene.collection.objects.link(terrain)
for p in me.polygons:
    p.use_smooth = True
if me.normals_domain if hasattr(me, 'normals_domain') else False:
    pass
up = sum(p.normal.z for p in me.polygons[:200])
if up < 0:                                                        # make sure the ground faces up
    bm2 = bmesh.new(); bm2.from_mesh(me); bmesh.ops.reverse_faces(bm2, faces=bm2.faces); bm2.to_mesh(me); bm2.free()


def material(name, hexcol, rough=0.9, vcol=False, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb(hexcol), 1); b.inputs['Roughness'].default_value = rough
    if vcol:                                                      # base colour from the vertex colours (so glTF exports them)
        a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb(hexcol), 1); b.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*rgb(hexcol), 1)
    return m


terrain.data.materials.append(material('DuneSand', 0xe3b878, vcol=True))

# ---------------------------------------------------------------- oasis pond surface
ox, oz, orad = OASIS
bpy.ops.mesh.primitive_circle_add(vertices=40, radius=orad * 0.62, fill_type='NGON', location=G(ox, 0.25 + 0.35, oz))
water = bpy.context.active_object; water.name = 'OasisWater'; water.data.name = 'OasisWater'
water.data.materials.append(material('Water', 0x3fa9d8, rough=0.08))

# ---------------------------------------------------------------- desert camp (tent, fire pit, crates, flag, rug); front +z
def cube(size, pos, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(*pos)); o = bpy.context.active_object
    o.scale = (size[0], size[2], size[1]); o.rotation_euler = (rot[0], -rot[2], rot[1]); o.data.materials.append(m); return o


def cyl(r, h, pos, m, verts=12, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=h, location=G(*pos))
    o = bpy.context.active_object; o.data.materials.append(m); return o


CANVAS, CANVAS2 = material('Canvas', 0xf2e6c9, 0.8), material('Accent', 0xe76f51, 0.7)
WOOD, STONE, FIRE = material('Wood', 0x8a5a33), material('Stone', 0x9c8f80), material('Fire', 0xff8c1a, 0.5, emit=2.0)
camp = []
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=3.0, radius2=0.05, depth=3.2, location=G(0, 1.6, -1.5))
t = bpy.context.active_object; t.rotation_euler = (0, 0, math.pi / 4); t.data.materials.append(CANVAS); camp.append(t)   # tent
camp.append(cube((1.0, 1.6, 0.05), (0, 0.8, 0.62), CANVAS2, rot=(0.0, 0, 0)))                   # door flap
camp.append(cyl(0.05, 4.2, (0, 2.1, -1.5), WOOD, 6))                                           # centre pole
for k in range(7):                                                                             # fire pit ring + fire
    a = k * 2 * math.pi / 7
    camp.append(cyl(0.22, 0.25, (3.6 + math.cos(a) * 0.7, 0.12, 2.2 + math.sin(a) * 0.7), STONE, 6))
camp.append(cyl(0.35, 0.7, (3.6, 0.35, 2.2), FIRE, 8, r2=0.02))
for dx, dz, s in ((-3.0, 1.8, 0.8), (-3.6, 1.0, 0.6), (-2.5, 0.8, 0.55)):                       # supply crates
    camp.append(cube((s, s, s), (dx, s / 2, dz), WOOD))
camp.append(cyl(0.04, 5.0, (2.6, 2.5, -2.8), WOOD, 6))                                         # flag pole + flag
camp.append(cube((1.1, 0.7, 0.03), (3.15, 4.6, -2.8), CANVAS2))
camp.append(cube((2.6, 0.03, 1.8), (0, 0.02, 2.0), CANVAS2))                                   # rug in front of the tent
for o in camp:
    o.select_set(True)
bpy.context.view_layer.objects.active = camp[0]
bpy.ops.object.join(); campo = bpy.context.active_object; campo.name = 'Camp'; campo.data.name = 'Camp'

# ---------------------------------------------------------------- export (+ vertex colours) and a preview
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in (terrain, water, campo):
    o.select_set(True)
bpy.context.view_layer.objects.active = terrain
kw = dict(filepath=os.path.join(MODELS, 'dunes.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print('EXPORTED dunes.glb  tris=%d' % sum(len(p.vertices) - 2 for p in me.polygons))

# preview: lit Cycles bird's-eye of the whole map
campo.location = G(CAMPS[1][1], camps_out[1]['y'], CAMPS[1][2])
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3.5
sun.rotation_euler = (math.radians(50), 0, math.radians(35)); scene.collection.objects.link(sun)
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.6, 0.78, 1.0, 1); world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
eye, target = G(800, 620, -980), G(800, 0, 0)
cam.location = eye; cam.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 30; cam.data.clip_end = 3000
scene.render.engine = 'CYCLES'; scene.cycles.samples = 24; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1400, 800
scene.render.filepath = os.path.join(PREV, 'dunes.png')
bpy.ops.render.render(write_still=True)
print('RENDERED dunes.png')
