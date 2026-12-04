"""Checks every exported .glb for inside-out pieces (faces pointing inward).

Run:  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/check_models.py -- <project folder>

Each mesh is split into its separate closed pieces; a piece whose signed volume is negative is inside-out.
"""
import bpy, bmesh, os, sys

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
MODELS = os.path.join(ROOT, 'assets', 'models')
bad_total = 0
checked = 0
for f in sorted(os.listdir(MODELS)):
    if not f.endswith('.glb'):
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, f))
    for o in bpy.context.scene.objects:
        if o.type != 'MESH':
            continue
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.faces.ensure_lookup_table()
        seen, bad, pieces = set(), 0, 0
        for f0 in bm.faces:
            if f0.index in seen:
                continue
            stack, island = [f0], []
            seen.add(f0.index)
            while stack:                                   # flood-fill one connected piece
                fc = stack.pop(); island.append(fc)
                for e in fc.edges:
                    for nf in e.link_faces:
                        if nf.index not in seen:
                            seen.add(nf.index); stack.append(nf)
            pieces += 1
            vol = 0.0
            for fc in island:                              # signed volume (divergence theorem, fan triangulation)
                vs = [v.co for v in fc.verts]
                for i in range(1, len(vs) - 1):
                    vol += vs[0].dot(vs[i].cross(vs[i + 1])) / 6.0
            closed = all(len(e.link_faces) == 2 for fc in island for e in fc.edges)
            if closed:
                checked += 1
            if closed and vol < -1e-6:
                bad += 1
        bm.free()
        if bad:
            bad_total += bad
            print(f'INSIDE-OUT  {f}:{o.name}  {bad} of {pieces} pieces')
print('CHECK DONE, closed pieces checked:', checked, ' inside-out:', bad_total)
