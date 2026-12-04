"""Shared helpers for the Blender build scripts (fast bmesh-based mesh builder).

Everything is authored in GAME coordinates (x, y-up, z-forward). G() converts to Blender's
(x, -z, y); the glTF exporter's +Y-up conversion turns that back into game coordinates.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler


def G(x, y, z):
    return Vector((x, -z, y))


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


MATS = {}
def mat(name, hexcol, rough=0.6, metal=0.0, emit=0.0):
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


def _xf(pos, size=(1, 1, 1), rot=(0, 0, 0)):
    """Blender-space matrix for a part placed at game pos, game size, game euler (x, y, z) in radians."""
    S = Matrix.Diagonal((size[0], size[2], size[1], 1))
    R = Euler((rot[0], -rot[2], rot[1]), 'YXZ').to_matrix().to_4x4()
    return Matrix.Translation(G(*pos)) @ R @ S


class MB:
    """Accumulates many primitives into ONE mesh with per-face materials. Much faster than bpy.ops."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _merge(self, tmp, m, smooth=False):
        mi = self._mi(m)
        for f in tmp.faces:
            f.material_index = mi
            f.smooth = smooth
        me = bpy.data.meshes.new('tmp')
        tmp.to_mesh(me); tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def box(self, size, pos, m, rot=(0, 0, 0), bevel=0.0):
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1.0)
        bmesh.ops.transform(t, matrix=Matrix.Diagonal((size[0], size[2], size[1], 1)), verts=t.verts)
        if bevel > 0:
            bmesh.ops.bevel(t, geom=list(t.edges) + list(t.verts), offset=min(bevel, min(size) * 0.45), segments=1,
                            affect='EDGES', profile=0.5)
        bmesh.ops.transform(t, matrix=_xf(pos, (1, 1, 1), rot), verts=t.verts)
        self._merge(t, m)

    def cyl(self, r, h, pos, m, seg=10, r2=None, rot=(0, 0, 0), smooth=False):
        """Vertical (game y) cylinder/cone centred at pos."""
        t = bmesh.new()
        bmesh.ops.create_cone(t, cap_ends=True, cap_tris=False, segments=seg, radius1=r,
                              radius2=r if r2 is None else r2, depth=h)
        bmesh.ops.transform(t, matrix=_xf(pos, (1, 1, 1), rot), verts=t.verts)
        self._merge(t, m, smooth)

    def tube(self, a, b, r, m, seg=8, r2=None, smooth=True):
        A, B = G(*a), G(*b); d = B - A
        t = bmesh.new()
        bmesh.ops.create_cone(t, cap_ends=True, cap_tris=False, segments=seg, radius1=r,
                              radius2=r if r2 is None else r2, depth=d.length)
        M = Matrix.Translation((A + B) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.transform(t, matrix=M, verts=t.verts)
        self._merge(t, m, smooth)

    def ball(self, r, pos, m, scale=(1, 1, 1), sub=1, smooth=False, uv=None):
        t = bmesh.new()
        if uv:
            bmesh.ops.create_uvsphere(t, u_segments=uv[0], v_segments=uv[1], radius=r)
        else:
            bmesh.ops.create_icosphere(t, subdivisions=sub, radius=r)
        bmesh.ops.transform(t, matrix=_xf(pos, scale), verts=t.verts)
        self._merge(t, m, smooth)

    def prism(self, profile, x0, x1, m, yaw=0.0, offset=(0, 0, 0)):
        """Extrude a convex 2D profile [(z, y), ...] (counter-clockwise seen from +x) along game x from x0 to x1."""
        t = bmesh.new()
        a = [t.verts.new(Vector((x0, z, y))) for z, y in profile]
        b = [t.verts.new(Vector((x1, z, y))) for z, y in profile]
        n = len(profile)
        t.faces.new(list(reversed(a)))
        t.faces.new(b)
        for i in range(n):
            j = (i + 1) % n
            t.faces.new((a[i], a[j], b[j], b[i]))
        # verts were authored in game coords: convert, then yaw + offset.
        # NOTE: this conversion is a mirror, so the faces must be pointed outward AFTER it (doing it before
        # left every roof / gable inside-out: you saw the inside of the far side).
        for v in t.verts:
            v.co = G(v.co.x, v.co.z, v.co.y)
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        bmesh.ops.transform(t, matrix=_xf(offset, (1, 1, 1), (0, yaw, 0)), verts=t.verts)
        self._merge(t, m)

    def solid(self, verts, faces, m, smooth=False):
        """Arbitrary closed solid from game-space verts + faces (normals recalculated)."""
        t = bmesh.new()
        vs = [t.verts.new(G(*v)) for v in verts]
        for f in faces:
            t.faces.new([vs[i] for i in f])
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        self._merge(t, m, smooth)

    def quad(self, pts, m):
        t = bmesh.new()
        t.faces.new([t.verts.new(G(*p)) for p in pts])
        self._merge(t, m)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        self.bm.to_mesh(me); self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


def tri_count(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def export(objs, path):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)


def previews(assets, out_dir, layout=None, res=640):
    """Workbench renders (fast + reliable headless). assets: {name: [objs]}"""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.show_shadows = True
    scene.render.resolution_x = scene.render.resolution_y = res
    if not scene.world:
        scene.world = bpy.data.worlds.new('W')
    scene.world.color = (0.55, 0.75, 0.95)
    cam = scene.camera
    if not cam:
        cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.type = 'ORTHO'
    for name, objs in assets.items():
        saved = [o.location.copy() for o in objs]
        if layout and name in layout:
            layout[name](objs)
        for o in bpy.data.objects:
            if o.type == 'MESH':
                o.hide_render = o not in objs
        lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
        bpy.context.view_layer.update()
        for o in objs:
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
        center = (lo + hi) / 2; size = max(hi - lo)
        direction = G(1.1, 0.8, 1.3).normalized()
        cam.location = center + direction * (size * 3 + 10)
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = size * 1.3
        cam.data.clip_end = size * 10 + 100
        scene.render.filepath = os.path.join(out_dir, name + '.png')
        bpy.ops.render.render(write_still=True)
        for o, l in zip(objs, saved):
            o.location = l
        print('PREVIEW', name)
