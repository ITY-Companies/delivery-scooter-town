"""Builds the TOWN kit for Delivery Scooter Town: buildings, restaurant, home, gas station, food stall,
trees and street props. Exports one .glb per kit to assets/models/ (each top-level node is one model).

Run headless:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_town.py -- <project folder>

Layout rules (must match game.js):
  * every model's origin is its footprint centre on the ground (y = 0 = top of the lot slab)
  * restaurant / home / gas station origins are the LOT centre, front (road side) facing +z
    (home's door faces -x, like the game); stall and houses face +z
  * recolourable material names: Wall, Roof, Accent
"""
import bpy, math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bkit import MB, mat, export, previews, tri_count

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
MODELS = os.path.join(ROOT, 'assets', 'models')
PREV = os.path.join(ROOT, 'tools', 'blender', 'previews')
os.makedirs(MODELS, exist_ok=True); os.makedirs(PREV, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
PI = math.pi

# ---------------------------------------------------------------- palette
WALL = mat('Wall', 0xf2cc8f)
TRIM = mat('WallTrim', 0xf8f4ec)
CEIL = mat('Ceiling', 0xfffaf0)          # game: casts no shadow, so interiors stay bright
BASE = mat('Base', 0x596273)
WIN = mat('Window', 0x7fb3e0, rough=0.15)
WIN2 = mat('WindowLit', 0xc4e6ff, rough=0.15)
FRAME = mat('Frame', 0x3d4452)
ROOF = mat('Roof', 0xc1121f)
ROOFTOP = mat('Rooftop', 0x8a8f99)
METAL = mat('Metal', 0xc3cad4, metal=0.5, rough=0.35)
STEEL = mat('Steel', 0xe3e8ee, metal=0.3, rough=0.3)
DOOR = mat('Door', 0x7a4a2a)
WOOD = mat('Wood', 0xb07845)
WOODL = mat('WoodLight', 0xd9a066)
WOODD = mat('WoodDark', 0x8a5a33)
BRICK = mat('Brick', 0xb5523b)
ACCENT = mat('Accent', 0xe63946)
YELLOW = mat('Yellow', 0xffb703)
WHITE = mat('White', 0xffffff)
CONC = mat('Concrete', 0xc4c8cf)
DARK = mat('Dark', 0x2b2d42)
LEAF = mat('Leaf', 0x5cb85c)
LEAF2 = mat('LeafDark', 0x2e8540)
PINE = mat('Pine', 0x2f6f3e)
TRUNK = mat('Trunk', 0x8b5a2b)
WATER = mat('Water', 0x58b4f0, rough=0.1)
SPRAY = mat('Spray', 0xbfe9ff, emit=0.4)
GLOW = mat('LampGlow', 0xfff1a8, emit=1.5)
TILE = mat('Tile', 0xf4e1c1)
TILE2 = mat('Tile2', 0xd9bf98)
FLOOR1 = mat('Plank', 0xc68b59)
FLOOR2 = mat('Plank2', 0xb47a4a)
RUG = mat('Rug', 0x9b5de5)
RUG2 = mat('Rug2', 0xf7d6ff)
SOFA = mat('Sofa', 0xe07a5f)
BLANKET = mat('Blanket', 0x4d96ff)
PILLOW = mat('Pillow', 0xfff3b0)
POT = mat('Pot', 0xc8553d)
FLOWERS = [mat('FlowerPink', 0xff6b9a), mat('FlowerYellow', 0xffd93d), mat('FlowerWhite', 0xfdfdfd), mat('FlowerViolet', 0xb388ff)]
FOODS = [mat('FoodRed', 0xe63946), mat('FoodGold', 0xf4a261), mat('FoodGreen', 0x8ac926), mat('FoodCream', 0xffe8b0)]

KITS = {}
def kit(name, *objs):
    KITS.setdefault(name, []).extend(objs)


# ---------------------------------------------------------------- face helpers (box sides of a w x d footprint)
def faces(w, d):
    for yaw, nx, nz in ((0, 0, 1), (PI / 2, 1, 0), (PI, 0, -1), (-PI / 2, -1, 0)):
        yield dict(yaw=yaw, nx=nx, nz=nz, L=w if nz else d, half=d / 2 if nz else w / 2,
                   tx=math.cos(yaw), tz=-math.sin(yaw))


def on_face(mb, f, t, y, size, m, out=0.0, pitch=0.0, bevel=0.0):
    x = f['nx'] * (f['half'] + out) + f['tx'] * t
    z = f['nz'] * (f['half'] + out) + f['tz'] * t
    mb.box(size, (x, y, z), m, rot=(pitch, f['yaw'], 0), bevel=bevel)


def window(mb, f, t, y, w=1.4, h=1.8, glass=WIN, frame=FRAME, sill=None):
    on_face(mb, f, t, y, (w + 0.3, h + 0.3, 0.1), frame, out=0.03)
    on_face(mb, f, t, y, (w, h, 0.1), glass, out=0.07)
    on_face(mb, f, t, y, (0.08, h, 0.06), frame, out=0.13)            # mullion
    if sill:
        on_face(mb, f, t, y - h / 2 - 0.2, (w + 0.5, 0.14, 0.3), sill, out=0.12)


def gable(mb, a, b, y0, rh, m_roof, m_wall, over=0.6, thick=0.28):
    """Gable roof with ridge along x over an (2a x 2b) box whose walls end at y0."""
    zE, yE = b + over, y0 - over * rh / b
    for s in (1, -1):
        mb.prism([(s * zE, yE), (0, y0 + rh), (0, y0 + rh + thick), (s * zE, yE + thick)], -a - over * 0.6, a + over * 0.6, m_roof)
    mb.prism([(-b, y0), (b, y0), (0, y0 + rh)], -a, a, m_wall)                   # gable-end walls
    mb.box((2 * a + over * 1.3, 0.22, 0.4), (0, y0 + rh + thick, 0), m_roof)       # ridge cap


def hip(mb, a, b, y0, h, m, ridge=None):
    """Hip roof (or pyramid when ridge=0) over 2a x 2b, eaves at y0."""
    r = max(0.01, a - b) if ridge is None else ridge
    v = [(-a, y0, -b), (a, y0, -b), (a, y0, b), (-a, y0, b), (-r, y0 + h, 0), (r, y0 + h, 0)]
    mb.solid(v, [(0, 1, 2, 3), (0, 4, 5, 1), (2, 5, 4, 3), (1, 5, 2), (3, 4, 0)], m)


def rooftop_stuff(mb, w, d, h, rnd, tall):
    for _ in range(rnd.randint(2, 4)):                          # AC units with fans
        x, z = rnd.uniform(-w / 2 + 2.5, w / 2 - 2.5), rnd.uniform(-d / 2 + 2.5, d / 2 - 2.5)
        mb.box((1.8, 1.0, 1.4), (x, h + 0.6, z), METAL, bevel=0.06)
        mb.cyl(0.45, 0.08, (x, h + 1.12, z), DARK, seg=10)
    hx, hz = rnd.uniform(-w / 4, w / 4), rnd.uniform(-d / 4, d / 4)  # stair hut
    mb.box((3, 2.6, 2.4), (hx, h + 1.4, hz), ROOFTOP)
    mb.box((3.3, 0.2, 2.7), (hx, h + 2.75, hz), FRAME)
    mb.box((1.0, 1.9, 0.08), (hx, h + 1.05, hz + 1.22), DOOR)
    if tall:
        mb.tube((-w / 2 + 3, h, -d / 2 + 3), (-w / 2 + 3, h + 7, -d / 2 + 3), 0.12, METAL, 6)
        mb.ball(0.25, (-w / 2 + 3, h + 7.1, -d / 2 + 3), mat('Beacon', 0xff3344, emit=1.0), sub=1)
    else:                                                       # wooden water tank
        tx, tz = rnd.uniform(-w / 2 + 2.5, w / 2 - 2.5), rnd.uniform(-d / 2 + 2.5, d / 2 - 2.5)
        for lx, lz in ((-0.8, -0.8), (0.8, -0.8), (0.8, 0.8), (-0.8, 0.8)):
            mb.tube((tx + lx, h, tz + lz), (tx + lx * 0.8, h + 1.6, tz + lz * 0.8), 0.07, FRAME, 5, smooth=False)
        mb.cyl(1.15, 2.0, (tx, h + 2.6, tz), WOOD, seg=12)
        mb.cyl(1.25, 0.9, (tx, h + 4.05, tz), WOODD, seg=12, r2=0.1)


# ---------------------------------------------------------------- downtown towers
def tower(name, w, d, h, style, seed):
    rnd = random.Random(seed)
    mb = MB()
    GF = 4.2
    mb.box((w, GF, d), (0, GF / 2, 0), BASE)
    mb.box((w, h - GF, d), (0, GF + (h - GF) / 2, 0), WALL)
    floors = int((h - GF - 0.8) // 3.4)
    for f in faces(w, d):
        L = f['L']
        # ground floor shops: glass + awnings + one door per side
        n = max(2, int(L // 4.2))
        step = L / n
        for i in range(n):
            t = -L / 2 + step * (i + 0.5)
            if i == n // 2:
                on_face(mb, f, t, 1.35, (1.8, 2.7, 0.12), DOOR, out=0.04)
                on_face(mb, f, t, 2.85, (2.3, 0.3, 0.12), TRIM, out=0.06)
            else:
                on_face(mb, f, t, 1.75, (step - 0.9, 2.5, 0.1), WIN2, out=0.04)
                on_face(mb, f, t, 0.35, (step - 0.6, 0.5, 0.18), TRIM, out=0.05)
            if i % 2 == 0:
                on_face(mb, f, t, 3.45, (step - 0.4, 0.14, 1.5), ACCENT, out=0.72, pitch=0.32)
        on_face(mb, f, 0, GF - 0.1, (L + 0.3, 0.35, 0.3), TRIM, out=0.05)
        # upper floors
        if style == 'glass':
            cols = max(2, int(L // 3.2)); cs = L / cols
            top = GF + floors * 3.4 + 0.3
            for i in range(cols):
                t = -L / 2 + cs * (i + 0.5)
                on_face(mb, f, t, (GF + 0.5 + top) / 2, (cs - 0.5, top - GF - 0.5, 0.1), WIN, out=0.05)
            for k in range(floors + 1):
                on_face(mb, f, 0, GF + 0.4 + k * 3.4, (L - 0.2, 0.16, 0.12), FRAME, out=0.1)
        else:
            cols = max(2, int(L // 3.4)); cs = L / cols
            for k in range(floors):
                y = GF + 1.9 + k * 3.4
                for i in range(cols):
                    window(mb, f, -L / 2 + cs * (i + 0.5), y, 1.4, 1.8, WIN if rnd.random() < 0.8 else WIN2)
                on_face(mb, f, 0, y - 1.25, (L + 0.24, 0.18, 0.2), TRIM, out=0.02)
    # cornice + parapet + roof
    mb.box((w + 0.6, 0.6, d + 0.6), (0, h, 0), TRIM)
    mb.box((w - 0.4, 0.1, d - 0.4), (0, h + 0.3, 0), ROOFTOP)
    for f in faces(w, d):
        on_face(mb, f, 0, h + 0.75, (f['L'] + 0.6, 0.9, 0.35), WALL, out=0.12)
    rooftop_stuff(mb, w, d, h + 0.3, rnd, h > 24)
    kit('city', mb.build(name))


for nm, w, h, st, sd in (('TowerL18', 28, 18, 'classic', 1), ('TowerL26', 28, 26, 'glass', 2), ('TowerL34', 28, 34, 'classic', 3),
                         ('TowerS9', 13, 9, 'classic', 4), ('TowerS13', 13, 13, 'glass', 5), ('TowerS17', 13, 17, 'classic', 6),
                         ('TowerS20', 13, 20, 'glass', 7)):
    tower(nm, w, w, h, st, sd)


# ---------------------------------------------------------------- suburb houses (10 x 10, door on +z)
def house(name, wh, roof, rh, upper=False, porch=False, seed=0):
    rnd = random.Random(seed)
    mb = MB()
    mb.box((10, wh, 10), (0, wh / 2, 0), WALL)
    mb.box((10.3, 0.45, 10.3), (0, 0.22, 0), CONC)
    for sx in (-1, 1):
        for sz in (-1, 1):
            mb.box((0.35, wh, 0.35), (sx * 5, wh / 2, sz * 5), TRIM)
    if upper:
        mb.box((10.2, 0.25, 10.2), (0, 3.3, 0), TRIM)
    for f in faces(10, 10):
        front = f['nz'] == 1
        ys = [2.4] + ([4.9] if upper else [])
        for y in ys:
            for t in ((-3, 3) if (front or y > 3) else (-2.2, 2.2)):
                window(mb, f, t, y, 1.3, 1.3, WIN, TRIM, sill=TRIM)
                for s in (-1, 1):
                    on_face(mb, f, t + s * 1.05, y, (0.5, 1.5, 0.08), ROOF, out=0.06)     # shutters
                if front and y < 3:
                    on_face(mb, f, t, y - 1.15, (1.5, 0.32, 0.4), WOOD, out=0.2)        # flower box
                    for k in range(5):
                        on_face(mb, f, t - 0.6 + k * 0.3, y - 0.9, (0.22, 0.22, 0.22), rnd.choice(FLOWERS), out=0.25)
        if upper and front:
            window(mb, f, 0, 4.9, 1.0, 1.3, WIN, TRIM, sill=TRIM)
    # door
    mb.box((2.0, 2.95, 0.12), (0, 1.48, 5.04), TRIM)
    mb.box((1.5, 2.6, 0.14), (0, 1.3, 5.08), DOOR)
    mb.ball(0.08, (0.5, 1.3, 5.18), METAL, sub=1)
    mb.box((2.6, 0.3, 1.0), (0, 0.15, 5.5), CONC)
    mb.box((1.6, 0.03, 1.0), (0, 0.32, 5.5), mat('Mat', 0x6b9080))
    # roof
    if roof == 'gable':
        gable(mb, 5, 5, wh, rh, ROOF, WALL)
    else:
        hip(mb, 5.7, 5.7, wh - 0.1, rh, ROOF, ridge=1.6)
        mb.box((11.4, 0.3, 11.4), (0, wh - 0.1, 0), TRIM)
    if porch:
        mb.box((3.4, 0.16, 1.7), (0, 3.05, 5.75), ROOF, rot=(0.25, 0, 0))
        for s in (-1, 1):
            mb.box((0.2, 3.0, 0.2), (s * 1.5, 1.5, 6.3), TRIM)
    else:
        mb.box((2.8, 0.14, 1.2), (0, 3.15, 5.6), ROOF, rot=(0.3, 0, 0))
    mb.box((0.9, 2.8, 0.9), (2.6, wh + rh * 0.55, -1.8), BRICK)          # chimney
    mb.box((1.1, 0.2, 1.1), (2.6, wh + rh * 0.55 + 1.45, -1.8), CONC)
    # mailbox + bushes by the path
    mb.box((0.12, 1.1, 0.12), (3.8, 0.55, 7.2), WOOD)
    mb.box((0.45, 0.45, 0.65), (3.8, 1.25, 7.2), mat('Mailbox', 0x264653), bevel=0.08)
    for x in (-3.6, -2.4, 2.5):
        mb.ball(0.6, (x, 0.45, 5.8), LEAF2, scale=(1, 0.8, 1), sub=1)
    kit('burbs', mb.build(name))


house('HouseA', 5.0, 'gable', 3.2, seed=11)
house('HouseB', 4.6, 'hip', 2.8, porch=True, seed=12)
house('HouseC', 6.5, 'gable', 3.4, upper=True, seed=13)


# ---------------------------------------------------------------- harbor
def warehouse():
    mb = MB()
    W, D, H = 30, 18, 9
    mb.box((W, H, D), (0, H / 2, 0), WALL)
    mb.box((W + 0.2, 0.9, D + 0.2), (0, 0.45, 0), CONC)
    mb.box((W + 0.2, 0.5, D + 0.2), (0, H - 1.2, 0), TRIM)
    for f in faces(W, D):
        L = f['L']
        n = int(L // 1.5)
        for i in range(n + 1):
            on_face(mb, f, -L / 2 + i * L / n, H / 2 + 0.3, (0.16, H - 1.6, 0.12), WALL, out=0.05)
        if f['nz']:
            for t in (-7.5, 7.5):                                           # roller doors
                on_face(mb, f, t, 2.9, (6.0, 5.8, 0.16), FRAME, out=0.09)
                on_face(mb, f, t, 2.8, (5.4, 5.4, 0.16), METAL, out=0.13)
                for k in range(9):
                    on_face(mb, f, t, 0.5 + k * 0.6, (5.4, 0.06, 0.06), FRAME, out=0.23)
                on_face(mb, f, t, 6.3, (6.2, 0.3, 0.8), YELLOW, out=0.4)
            on_face(mb, f, 0, 1.3, (1.3, 2.4, 0.14), DOOR, out=0.11)
            for t in range(-12, 13, 4):
                on_face(mb, f, t, 7.2, (2.6, 0.9, 0.1), WIN, out=0.11)
    # arched roof
    prof = [(9.3 * math.cos(a), H + 3.4 * math.sin(a)) for a in (PI * i / 12 for i in range(13))]
    mb.prism(prof, -W / 2 - 0.4, W / 2 + 0.4, ROOF)
    for x in (-8, 0, 8):
        mb.box((1.2, 0.8, 1.2), (x, H + 3.75, 0), METAL)
    kit('harbor', mb.build('Warehouse'))


def container():
    mb = MB()
    L, H, D = 8, 2.8, 3
    mb.box((L, H, D), (0, H / 2, 0), WALL)
    for s in (-1, 1):
        for i in range(17):
            mb.box((0.2, H - 0.3, 0.08), (-L / 2 + 0.25 + i * (L - 0.5) / 16, H / 2, s * (D / 2 + 0.03)), WALL)
        mb.box((L + 0.1, 0.15, 0.12), (0, H - 0.07, s * (D / 2 + 0.02)), FRAME)
        mb.box((L + 0.1, 0.15, 0.12), (0, 0.07, s * (D / 2 + 0.02)), FRAME)
    for z in (-0.75, -0.3, 0.3, 0.75):
        mb.tube((L / 2 + 0.06, 0.15, z), (L / 2 + 0.06, H - 0.15, z), 0.04, METAL, 6)
    mb.box((0.06, H - 0.2, 0.05), (L / 2 + 0.03, H / 2, 0), FRAME)
    kit('harbor', mb.build('Container'))


def crane_bollard():
    mb = MB()                      # dock bollard + rope coil (small prop)
    mb.cyl(0.28, 0.7, (0, 0.35, 0), DARK, seg=10)
    mb.cyl(0.38, 0.12, (0, 0.76, 0), DARK, seg=10)
    kit('harbor', mb.build('Bollard'))


warehouse(); container(); crane_bollard()


# ---------------------------------------------------------------- restaurant (lot centre origin, front +z)
def restaurant():
    mb = MB()
    H = 7
    # shell (matches the colliders in game.js)
    mb.box((26, H, 0.6), (0, H / 2, -13.7), WALL)
    for s in (-1, 1):
        mb.box((0.6, H, 20.8), (s * 12.7, H / 2, -3), WALL)                 # between back + front walls (no overlapping faces)
        mb.box((10, H, 0.6), (s * 8, H / 2, 7.7), WALL)
        mb.box((10.0, 1.1, 0.16), (s * 8, 0.55, 8.07), BRICK)                # brick wainscot (outside face only)
        mb.box((6.4, 2.8, 0.12), (s * 8, 2.6, 8.02), FRAME)                  # shop windows
        mb.box((6.0, 2.4, 0.12), (s * 8, 2.6, 8.06), WIN2)
        for k in (-1, 1):
            mb.box((0.08, 2.4, 0.08), (s * 8 + k * 1.5, 2.6, 8.13), FRAME)
        mb.box((0.5, 4.2, 0.9), (s * 3.2, 2.1, 7.7), ACCENT)                  # door pillars (stick out past the wall ends)
        mb.box((0.16, 0.3, 22.0), (s * 13.07, 0.15, -3), BRICK)
    mb.box((6, 3, 0.6), (0, 5.5, 7.7), WALL)
    mb.box((7, 0.4, 0.9), (0, 4.15, 7.75), ACCENT)
    mb.box((26.4, 0.5, 0.5), (0, H - 0.25, 8.0), ACCENT)
    # striped awning
    for i in range(13):
        mb.box((2.0, 0.18, 4.2), (-12 + i * 2, 5.5, 9.6), ACCENT if i % 2 == 0 else WHITE, rot=(0.25, 0, 0))
        mb.box((1.0, 0.45, 0.1), (-12 + i * 2 - 0.5, 4.75, 11.65), ACCENT if i % 2 == 0 else WHITE)
        mb.box((1.0, 0.3, 0.1), (-12 + i * 2 + 0.5, 4.83, 11.65), ACCENT if i % 2 == 0 else WHITE)
    # checker floor
    t = 1.25
    for i in range(20):
        for j in range(17):
            x0, z0 = -12.4 + i * t, -13.4 + j * t
            x1, z1 = min(x0 + t, 12.4), min(z0 + t, 7.4)
            mb.quad([(x0, 0.06, z0), (x0, 0.06, z1), (x1, 0.06, z1), (x1, 0.06, z0)], TILE if (i + j) % 2 == 0 else TILE2)
    # counter (collider 12 x 1.2 x 1.1 at z -2)
    mb.box((12, 1.1, 1.2), (0, 0.55, -2), ACCENT, bevel=0.05)
    mb.box((12.2, 0.12, 1.4), (0, 1.17, -2), WHITE)
    for x in range(-5, 6, 2):
        mb.box((0.9, 0.7, 0.04), (x, 0.55, -1.38), WHITE)
    mb.box((0.9, 0.5, 0.7), (4.6, 1.48, -2.1), DARK, bevel=0.05)            # register
    mb.box((0.7, 0.3, 0.05), (4.6, 1.85, -1.85), WIN2, rot=(-0.4, 0, 0))
    # ovens (colliders 1.6 x 1.6, heights 2, 2.4, 2.8 at x -9,-7,-5)
    for i in range(3):
        x, h = -9 + i * 2, 2 + i * 0.4
        mb.box((1.6, h, 1.6), (x, h / 2, -12.2), STEEL, bevel=0.06)
        mb.box((1.2, 0.8, 0.06), (x, h * 0.45, -11.38), DARK)
        mb.box((1.0, 0.5, 0.05), (x, h * 0.45, -11.33), mat('OvenGlow', 0xff9f45, emit=0.8))
        mb.tube((x - 0.5, h * 0.45 + 0.55, -11.3), (x + 0.5, h * 0.45 + 0.55, -11.3), 0.04, METAL, 6)
    mb.tube((-5, 2.8, -12.2), (-5, H, -12.2), 0.25, METAL, 10)                # chimney flue
    # shelves with jars + drinks fridge
    for k in range(3):
        y = 1.2 + k * 1.0
        mb.box((5, 0.1, 0.6), (5, y, -13.05), WOOD)
        for j in range(6):
            mb.cyl(0.17, 0.4, (3 + j * 0.8, y + 0.25, -13.05), FOODS[(j + k) % 4], seg=8)
    mb.box((1.8, 2.6, 1.0), (10.8, 1.3, -12.8), STEEL, bevel=0.05)
    mb.box((1.5, 2.2, 0.05), (10.8, 1.35, -12.28), WIN2)
    for k in range(3):
        for j in range(4):
            mb.cyl(0.1, 0.35, (10.3 + j * 0.33, 0.6 + k * 0.7, -12.5), FOODS[(j + k) % 4], seg=6)
    # customer tables inside (colliders added in game.js)
    for s in (-1, 1):
        x = s * 7
        mb.cyl(0.75, 0.08, (x, 0.95, 3), WOODL, seg=12)
        mb.cyl(0.08, 0.9, (x, 0.45, 3), FRAME, seg=6)
        for a in (0, PI):
            cx, cz = x + math.cos(a) * 1.15, 3 + math.sin(a) * 1.15
            mb.cyl(0.32, 0.1, (cx, 0.6, cz), ACCENT, seg=10)
            mb.cyl(0.06, 0.55, (cx, 0.28, cz), FRAME, seg=6)
    # plants by the door + outdoor tables with umbrellas
    for s in (-1, 1):
        mb.cyl(0.45, 0.8, (s * 4.3, 0.4, 9.2), POT, seg=10, r2=0.35)
        mb.ball(0.6, (s * 4.3, 1.2, 9.2), LEAF, sub=1)
        mb.ball(0.45, (s * 4.3, 1.7, 9.2), LEAF2, sub=1)
        x = s * 9
        mb.cyl(1.2, 0.1, (x, 1.05, 13), WHITE, seg=14)
        mb.cyl(0.1, 1.0, (x, 0.5, 13), FRAME, seg=6)
        mb.tube((x, 1.1, 13), (x, 3.4, 13), 0.05, METAL, 6)
        for k in range(8):
            a0, a1 = k * PI / 4, (k + 1) * PI / 4
            mb.solid([(x, 3.9, 13), (x, 3.7, 13), (x + 2 * math.cos(a0), 3.0, 13 + 2 * math.sin(a0)),
                      (x + 2 * math.cos(a1), 3.0, 13 + 2 * math.sin(a1))],
                     [(0, 2, 3), (1, 3, 2), (0, 1, 2), (0, 3, 1)], ACCENT if k % 2 == 0 else WHITE)
        for a in (0.3, PI - 0.3, PI + 0.6, -0.6):
            cx, cz = x + math.cos(a) * 1.7, 13 + math.sin(a) * 1.7
            mb.box((0.6, 0.08, 0.6), (cx, 0.62, cz), WOOD)
            mb.box((0.06, 0.6, 0.06), (cx, 0.31, cz), FRAME)
    # ceiling + pendant lamps (the roof stays on when you walk in)
    mb.box((24.8, 0.12, 20.8), (0, H - 0.08, -3), CEIL)
    for x, z in ((-4, -2), (4, -2), (-7, 3), (7, 3), (0, 3)):
        mb.tube((x, H - 0.1, z), (x, 5.3, z), 0.025, DARK, 4)
        mb.cyl(0.55, 0.45, (x, 5.15, z), ACCENT, seg=12, r2=0.15)
        mb.cyl(0.4, 0.06, (x, 4.92, z), GLOW, seg=12)
    base = mb.build('Restaurant')
    # roof
    r = MB()
    r.box((27.4, 1.0, 23.4), (0, H + 0.5, -3), ACCENT)
    r.box((26.6, 0.3, 22.6), (0, H + 1.1, -3), ROOFTOP)
    for f in faces(27.4, 23.4):
        x = f['nx'] * 13.55; z = f['nz'] * 11.55 - 3
        r.box((0.3 if f['nx'] else 27.4, 0.6, 0.3 if f['nz'] else 23.4), (x, H + 1.3, z), WHITE)
    for x, z in ((-8, -8), (6, -10)):
        r.box((2, 1.1, 1.6), (x, H + 1.8, z), METAL, bevel=0.06)
        r.cyl(0.5, 0.08, (x, H + 2.38, z), DARK, seg=10)
    r.tube((-5, H, -12.2), (-5, H + 3.2, -12.2), 0.25, METAL, 10)
    r.cyl(0.45, 0.3, (-5, H + 3.35, -12.2), DARK, seg=10, r2=0.1)
    kit('restaurant', base, r.build('RestaurantRoof'))


restaurant()


# ---------------------------------------------------------------- player home (lot centre origin, door on -x side)
def home():
    mb = MB()
    H, X0, X1, Z0, Z1 = 4.5, -12, 6, -8, 8
    cx = (X0 + X1) / 2
    mb.box((X1 - X0, H, 0.5), (cx, H / 2, Z0 + 0.25), WALL)
    mb.box((X1 - X0, H, 0.5), (cx, H / 2, Z1 - 0.25), WALL)
    mb.box((0.5, H, Z1 - Z0), (X1 - 0.25, H / 2, 0), WALL)
    for s in (-1, 1):
        mb.box((0.5, H, 6.4), (X0 + 0.25, H / 2, s * 4.8), WALL)
    mb.box((0.5, 1.3, 3.2), (X0 + 0.25, 3.85, 0), WALL)
    # foundation + corner trims
    for (x, z, w, d) in ((cx, Z0, X1 - X0 + 0.3, 0.7), (cx, Z1, X1 - X0 + 0.3, 0.7), (X1, 0, 0.7, Z1 - Z0 + 0.3),
                         (X0, -4.8, 0.7, 6.6), (X0, 4.8, 0.7, 6.6)):
        mb.box((w, 0.5, d), (x, 0.25, z), BRICK)
    for x in (X0, X1):
        for z in (Z0, Z1):
            mb.box((0.4, H, 0.4), (x, H / 2, z), TRIM)
    # windows with shutters + flower boxes (both long walls)
    for (x, z, s) in ((-3, Z1, 1), (1, Z1, 1), (-3, Z0, -1), (-8, Z0, -1)):
        mb.box((2.7, 1.9, 0.12), (x, 2.4, z + s * 0.04), TRIM)
        mb.box((2.4, 1.6, 0.14), (x, 2.4, z + s * 0.07), WIN)
        mb.box((0.08, 1.6, 0.16), (x, 2.4, z + s * 0.12), TRIM)
        for k in (-1, 1):
            mb.box((0.6, 1.8, 0.08), (x + k * 1.55, 2.4, z + s * 0.08), mat('Shutter', 0x2a9d8f))
        mb.box((2.6, 0.35, 0.4), (x, 1.35, z + s * 0.3), WOOD)
        for k in range(6):
            mb.ball(0.15, (x - 1.0 + k * 0.4, 1.6, z + s * 0.3), FLOWERS[k % 4], sub=1)
    # doorway: frame, opened door, step, little roof, lamp
    for s in (-1, 1):
        mb.box((0.62, 3.3, 0.22), (X0 + 0.25, 1.65, s * 1.7), TRIM)
    mb.box((0.62, 0.25, 3.6), (X0 + 0.25, 3.3, 0), TRIM)
    mb.box((1.5, 2.8, 0.12), (X0 + 1.25, 1.45, -1.55), DOOR)        # door swung open inside
    mb.box((1.4, 0.3, 3.4), (X0 - 0.8, 0.15, 0), CONC)
    mb.box((1.8, 0.14, 4.0), (X0 - 0.75, 3.75, 0), mat('Roof', 0xc1121f), rot=(0, 0, 0.3))
    mb.box((0.3, 0.45, 0.3), (X0 - 0.15, 3.0, 2.2), GLOW)
    # floor planks (inside 17 x 15)
    for i in range(25):
        z0 = Z0 + 0.5 + i * 0.6
        mb.quad([(X0 + 0.5, 0.06, z0), (X0 + 0.5, 0.06, min(z0 + 0.6, Z1 - 0.5)), (X1 - 0.5, 0.06, min(z0 + 0.6, Z1 - 0.5)), (X1 - 0.5, 0.06, z0)],
                FLOOR1 if i % 2 else FLOOR2)
    # rug
    mb.box((4.2, 0.03, 3.2), (-5, 0.09, 0), RUG)
    mb.box((3.2, 0.035, 2.2), (-5, 0.1, 0), RUG2)
    mb.box((2.4, 0.04, 1.4), (-5, 0.11, 0), RUG)
    # bed (centre 3.8, 5.4) with headboard toward the north wall
    bx, bz = X1 - 2.2, Z1 - 2.6
    mb.box((2.6, 0.5, 3.8), (bx, 0.3, bz), WOOD, bevel=0.06)
    mb.box((2.7, 1.5, 0.22), (bx, 0.75, bz + 1.95), WOODD, bevel=0.06)
    mb.box((2.4, 0.3, 3.6), (bx, 0.68, bz), WHITE, bevel=0.08)
    mb.box((2.55, 0.14, 2.4), (bx, 0.86, bz - 0.55), BLANKET, bevel=0.05)
    mb.box((1.6, 0.25, 0.7), (bx, 0.92, bz + 1.3), PILLOW, bevel=0.1)
    # nightstand + lamp
    mb.box((0.9, 0.8, 0.8), (X1 - 4.2, 0.4, Z1 - 0.9), WOODL, bevel=0.04)
    mb.cyl(0.08, 0.4, (X1 - 4.2, 1.0, Z1 - 0.9), METAL, seg=6)
    mb.cyl(0.35, 0.4, (X1 - 4.2, 1.35, Z1 - 0.9), GLOW, seg=10, r2=0.22)
    # bookshelf (the little divider)
    mb.box((0.4, 2.4, 1.0), (cx + 1, 1.2, 2), WOODD)
    for k in range(3):
        for j in range(4):
            mb.box((0.28, 0.5, 0.18), (cx + 1, 0.55 + k * 0.75, 1.65 + j * 0.23), FOODS[(j + k) % 4])
    # kitchen: fridge, stove counter, upper cabinets, pan
    mb.box((1.3, 2.3, 1.2), (X1 - 1, 1.15, Z0 + 1.1), STEEL, bevel=0.07)
    mb.box((0.06, 0.8, 0.06), (X1 - 1.5, 1.5, Z0 + 1.73), METAL)
    mb.box((3.2, 1.0, 1.1), (X1 - 3.6, 0.5, Z0 + 0.9), WOODL)
    mb.box((3.3, 0.1, 1.2), (X1 - 3.6, 1.05, Z0 + 0.9), DARK)
    for k in range(2):
        mb.cyl(0.22, 0.04, (X1 - 4.4 + k * 0.7, 1.12, Z0 + 0.9), FRAME, seg=10)
    mb.cyl(0.35, 0.12, (X1 - 3.2, 1.16, Z0 + 0.9), DARK, seg=12, r2=0.3)
    mb.box((3.2, 0.9, 0.5), (X1 - 3.6, 2.8, Z0 + 0.6), WOODL)
    # dining table + chairs
    tx, tz = X1 - 5.5, Z0 + 3.3
    mb.cyl(1.0, 0.12, (tx, 0.82, tz), WOODL, seg=14)
    mb.cyl(0.1, 0.8, (tx, 0.4, tz), WOODD, seg=6)
    for a in (0.4, PI - 0.4):
        x, z = tx + math.cos(a) * 1.3, tz + math.sin(a) * 1.3
        mb.box((0.55, 0.08, 0.55), (x, 0.55, z), WOOD)
        for lx in (-0.22, 0.22):
            for lz in (-0.22, 0.22):
                mb.box((0.06, 0.55, 0.06), (x + lx, 0.27, z + lz), WOODD)
    # sofa + coffee table + TV
    sx, sz = X0 + 2, 4.6
    mb.box((1.2, 0.5, 3.4), (sx, 0.45, sz), SOFA, bevel=0.1)
    mb.box((0.35, 0.9, 3.4), (sx - 0.45, 0.85, sz), SOFA, bevel=0.1)
    for s in (-1, 1):
        mb.box((1.2, 0.75, 0.3), (sx, 0.6, sz + s * 1.6), SOFA, bevel=0.1)
    for s in (-0.8, 0.8):
        mb.box((0.8, 0.18, 1.4), (sx + 0.1, 0.78, sz + s * 0.0 + s), PILLOW, bevel=0.06)
    mb.box((1.2, 0.5, 1.6), (sx + 2.2, 0.25, sz), WOODL, bevel=0.04)
    mb.box((0.7, 0.6, 2.0), (X0 + 6.8, 0.3, sz), WOODD)
    mb.box((0.12, 1.1, 1.9), (X0 + 6.8, 1.2, sz), DARK)
    mb.box((0.04, 0.95, 1.75), (X0 + 6.73, 1.2, sz), WIN)
    # plants
    for (x, z) in ((X0 + 1, Z0 + 1), (X1 - 0.8, -1.2)):
        mb.cyl(0.35, 0.6, (x, 0.3, z), POT, seg=10, r2=0.28)
        mb.ball(0.5, (x, 1.0, z), LEAF, sub=1)
    # garden path + mailbox + flower beds
    mb.box((6, 0.03, 2.4), (X0 - 3, 0.04, 0), mat('Path', 0xd9c5a0))
    mb.box((0.12, 1.1, 0.12), (X0 - 3, 0.55, 3), WOOD)
    mb.box((0.5, 0.5, 0.7), (X0 - 3, 1.1, 3), mat('Mailbox', 0x264653), bevel=0.08)
    for s in (-1, 1):                       # flower beds beside the step (clear of it: no overlapping faces)
        z = s * 4.4
        mb.box((1.2, 0.32, 4.4), (X0 - 1.5, 0.16, z), WOODD)
        for k in range(7):
            mb.ball(0.22, (X0 - 1.5 + (k % 2) * 0.4 - 0.2, 0.44, z - 1.7 + k * 0.55), FLOWERS[k % 4], sub=1)
    # ceiling + lamps (the roof stays on when you walk in)
    mb.box((X1 - X0 - 1.0, 0.1, Z1 - Z0 - 1.0), (cx, H - 0.07, 0), CEIL)
    for x, z in ((-6.5, 0), (1.5, -4.5), (2.5, 4.5)):
        mb.cyl(0.45, 0.25, (x, H - 0.24, z), WHITE, seg=12, r2=0.3)
        mb.cyl(0.32, 0.05, (x, H - 0.38, z), GLOW, seg=12)
    base = mb.build('Home')
    # roof
    # gable roof centred on the house (x from X0 to X1, NOT around x = 0), ridge running the long way
    r = MB()
    half, over, rh, th = (Z1 - Z0) / 2, 0.7, 3.6, 0.3
    xa, xb = X0 - over, X1 + over                                   # overhang past both gable ends
    zE, yE = half + over, H - over * rh / half                      # eaves dip just below the wall tops
    for s in (1, -1):                                               # the two roof slopes
        r.prism([(s * zE, yE), (0, H + rh), (0, H + rh + th), (s * zE, yE + th)], xa, xb, ROOF)
        r.box((xb - xa, 0.28, 0.14), (cx, yE + 0.05, s * (zE + 0.02)), TRIM)        # fascia board along the eaves
    r.prism([(-half, H), (half, H), (0, H + rh)], X0, X1, WALL)      # gable-end walls (fill the triangle under the roof)
    for x in (X0, X1):                                              # trim along the gable edges
        for s in (1, -1):
            r.prism([(s * (half + 0.05), H - 0.02), (0, H + rh + 0.02), (0, H + rh + 0.16), (s * (half + 0.05), H + 0.12)], x - 0.08, x + 0.08, TRIM)
    r.box((xb - xa + 0.1, 0.22, 0.5), (cx, H + rh + th + 0.05, 0), ROOF)               # ridge cap
    r.box((0.12, 0.6, 0.6), (X0 - 0.04, H + rh * 0.45, 0), WIN)                        # little attic window in each gable
    r.box((0.12, 0.6, 0.6), (X1 + 0.04, H + rh * 0.45, 0), WIN)
    r.box((1.0, 3.0, 1.0), (X1 - 4, H + 2.9, -3.2), BRICK)                            # chimney through the back slope
    r.box((1.2, 0.2, 1.2), (X1 - 4, H + 4.45, -3.2), CONC)
    kit('home', base, r.build('HomeRoof'))


home()


# ---------------------------------------------------------------- gas station (lot centre origin, pumps toward +z)
def gas_station():
    mb = MB()
    # mini mart (collider 16 x 10 x 4.5 at z -9)
    mb.box((16, 4.5, 10), (0, 2.25, -9), WHITE)
    mb.box((16.3, 0.9, 10.3), (0, 4.1, -9), ACCENT)
    mb.box((16.6, 0.3, 10.6), (0, 4.65, -9), FRAME)
    mb.box((12.5, 2.7, 0.12), (1, 1.65, -3.96), FRAME)
    mb.box((12.1, 2.4, 0.12), (1, 1.6, -3.92), WIN2)
    for x in range(-4, 8, 3):
        mb.box((0.1, 2.4, 0.08), (x, 1.6, -3.86), FRAME)
    mb.box((1.6, 2.6, 0.14), (-6, 1.3, -3.9), WIN)
    mb.box((0.1, 2.6, 0.18), (-6, 1.3, -3.85), FRAME)
    for x in (-3, 3):                                    # ice box + trash
        pass
    mb.box((1.6, 1.1, 0.9), (5, 0.55, -2.8), WHITE, bevel=0.06)
    mb.box((1.62, 0.25, 0.92), (5, 0.95, -2.8), mat('IceBlue', 0x4d96ff))
    mb.cyl(0.35, 0.9, (-7.6, 0.45, -3.2), mat('Bin', 0x2a9d8f), seg=10)
    # roof props
    mb.box((2, 1.0, 1.6), (3, 5.3, -10), METAL, bevel=0.06)
    # forecourt (inside the lot): pump island along x at z 7, a lane each side (z 3.6 and 10.4)
    PZ = 7
    mb.box((16, 0.25, 1.8), (0, 0.125, PZ), CONC, bevel=0.05)          # island kerb (collider 16 x 1.8)
    mb.box((15.6, 0.03, 1.4), (0, 0.26, PZ), mat('IslandPaint', 0xffd23f))
    for px in (-3, 3):                                                # pumps (colliders 0.9 x 1.1 x 1.7)
        mb.box((0.9, 1.7, 1.1), (px, 0.25 + 0.85, PZ), ACCENT, bevel=0.08)
        mb.box((0.95, 0.25, 1.15), (px, 2.05, PZ), WHITE, bevel=0.05)
        for sz in (-1, 1):
            mb.box((0.6, 0.42, 0.05), (px, 1.55, PZ + sz * 0.57), DARK)
            mb.box((0.48, 0.3, 0.05), (px, 1.57, PZ + sz * 0.6), mat('Screen', 0x8ee6a0, emit=0.6))
            mb.box((0.14, 0.3, 0.12), (px + 0.3, 1.0, PZ + sz * 0.6), DARK)
            mb.tube((px + 0.3, 1.1, PZ + sz * 0.62), (px + 0.45, 0.5, PZ + sz * 0.9), 0.035, DARK, 6)
            mb.tube((px + 0.45, 0.5, PZ + sz * 0.9), (px + 0.35, 0.4, PZ + sz * 0.62), 0.035, DARK, 6)
    mb.box((0.5, 1.0, 0.5), (0, 0.75, PZ), mat('Bin', 0x2a9d8f))      # trash can between the pumps
    for px in (-7.5, 7.5):                                            # pillars on the island ends
        mb.box((0.5, 5.6, 0.5), (px, 2.8, PZ), STEEL)
        mb.box((0.8, 0.6, 0.8), (px, 0.3, PZ), CONC)
    # canopy over the lanes (entirely inside the lot)
    mb.box((20, 0.6, 12), (0, 5.8, PZ), WHITE)
    mb.box((20.2, 0.5, 12.2), (0, 5.4, PZ), YELLOW)
    mb.box((20.3, 0.16, 12.3), (0, 5.12, PZ), ACCENT)
    for x in (-6, 0, 6):
        for z in (PZ - 3.4, PZ + 3.4):
            mb.box((2.0, 0.08, 0.6), (x, 5.12, z), GLOW)
    # lane markings + painted arrows (enter at -x, leave at +x)
    LINE = mat('RoadPaint', 0xf4f4f4)
    for z in (PZ - 6.2, PZ + 6.2):
        mb.box((24, 0.02, 0.18), (0, 0.06, z), LINE)
    for z in (PZ - 3.4, PZ + 3.4):
        for x in (-9.5, 9.5):
            mb.box((2.2, 0.02, 0.35), (x - 0.5, 0.06, z), LINE)
            mb.solid([(x + 0.6, 0.06, z - 0.6), (x + 0.6, 0.06, z + 0.6), (x + 1.6, 0.06, z),
                      (x + 0.6, 0.04, z - 0.6), (x + 0.6, 0.04, z + 0.6), (x + 1.6, 0.04, z)],
                     [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], LINE)
    # parking bays in front of the mart
    for x in (-6, -3, 3, 6):
        mb.box((0.15, 0.02, 3.5), (x, 0.06, -2.2), LINE)
    # air pump + price sign by the road (inside the lot corner)
    # (the road-facing edges are ramps in the game, so the air pump sits by the mart and the sign on the corner)
    mb.box((0.6, 1.3, 0.5), (-10.5, 0.65, -3.2), mat('AirBlue', 0x3fa7ff), bevel=0.06)
    mb.tube((-10.5, 1.0, -2.95), (-10.0, 0.2, -2.4), 0.03, DARK, 6)
    SX, SZ = 17.4, 17.4
    mb.tube((SX, 4.8, SZ), (SX, 0, SZ), 0.12, STEEL, 8)
    mb.box((1.8, 2.0, 0.3), (SX, 5.6, SZ), WHITE, bevel=0.05, rot=(0, PI / 4, 0))
    mb.box((1.6, 0.5, 0.32), (SX, 6.3, SZ), YELLOW, rot=(0, PI / 4, 0))
    for k in range(2):
        mb.box((1.3, 0.4, 0.33), (SX, 5.5 - k * 0.55, SZ), DARK, rot=(0, PI / 4, 0))
    base = mb.build('GasStation')
    kit('gas', base)


gas_station()


# ---------------------------------------------------------------- food stall cart (faces +z, vendor behind it)
def stall():
    mb = MB()
    mb.box((3.0, 0.8, 1.5), (0, 0.8, 0), ACCENT, bevel=0.08)
    mb.box((3.1, 0.12, 1.6), (0, 0.38, 0), FRAME)
    for x in range(-1, 2):
        mb.box((0.8, 0.5, 0.04), (x * 0.95, 0.82, 0.77), WHITE)
    mb.box((3.3, 0.1, 1.7), (0, 1.25, 0), WHITE)
    for s in (-1, 1):
        mb.tube((s * 1.0, 0.32, -0.82), (s * 1.0, 0.32, -0.7), 0.32, DARK, 12)
        mb.tube((s * 1.0, 0.32, 0.7), (s * 1.0, 0.32, 0.82), 0.32, DARK, 12)
        mb.tube((s * 1.0, 0.32, -0.85), (s * 1.0, 0.32, 0.85), 0.05, METAL, 6)
    mb.tube((-1.7, 1.0, -0.6), (-2.1, 1.1, -0.6), 0.04, METAL, 6)
    mb.tube((-2.1, 1.1, -0.9), (-2.1, 1.1, 0.4), 0.04, METAL, 6)
    # glass display with food
    mb.box((2.2, 0.5, 0.6), (0.2, 1.55, 0.35), WIN2)
    mb.box((2.3, 0.06, 0.7), (0.2, 1.83, 0.35), STEEL)
    for i in range(5):
        mb.ball(0.13, (-0.65 + i * 0.4, 1.42, 0.35), FOODS[i % 4], scale=(1.3, 0.6, 1), sub=1)
    mb.cyl(0.07, 0.25, (1.45, 1.43, 0.45), FOODS[0], seg=6)
    mb.cyl(0.07, 0.25, (1.62, 1.43, 0.45), FOODS[3], seg=6)
    # umbrella
    mb.tube((0, 1.3, -0.4), (0, 3.6, -0.4), 0.05, METAL, 6)
    for k in range(8):
        a0, a1 = k * PI / 4 + PI / 8, (k + 1) * PI / 4 + PI / 8
        mb.solid([(0, 3.95, -0.4), (0, 3.8, -0.4), (2.2 * math.cos(a0), 3.05, -0.4 + 2.2 * math.sin(a0)),
                  (2.2 * math.cos(a1), 3.05, -0.4 + 2.2 * math.sin(a1))],
                 [(0, 2, 3), (1, 3, 2), (0, 1, 2), (0, 3, 1)], ACCENT if k % 2 == 0 else WHITE)
    mb.ball(0.12, (0, 4.0, -0.4), WHITE, sub=1)
    kit('stall', mb.build('Stall'))


stall()


# ---------------------------------------------------------------- props (instanced in the game)
def props():
    t = MB()
    t.tube((0, 0, 0), (0, 2.4, 0), 0.26, TRUNK, 7, r2=0.16, smooth=False)
    t.tube((0, 1.6, 0), (0.6, 2.4, 0.2), 0.09, TRUNK, 5, smooth=False)
    t.ball(1.55, (0, 3.4, 0), LEAF, scale=(1, 0.9, 1), sub=1)
    t.ball(1.1, (0.85, 2.9, 0.35), LEAF2, sub=1)
    t.ball(1.05, (-0.75, 3.0, -0.4), LEAF, sub=1)
    t.ball(0.9, (0.1, 4.3, -0.2), LEAF2, sub=1)
    kit('props', t.build('TreeRound'))
    p = MB()
    p.tube((0, 0, 0), (0, 1.3, 0), 0.24, TRUNK, 7, r2=0.18, smooth=False)
    for y, r, h in ((1.9, 1.75, 2.0), (3.0, 1.4, 1.8), (4.0, 1.0, 1.6), (4.9, 0.6, 1.2)):
        p.cyl(r, h, (0, y, 0), PINE, seg=7, r2=0.05)
    kit('props', p.build('TreePine'))
    b = MB()
    b.ball(0.75, (0, 0.5, 0), LEAF2, scale=(1.2, 0.8, 1), sub=1)
    b.ball(0.55, (0.5, 0.65, 0.2), LEAF, sub=1)
    b.ball(0.15, (0.1, 1.0, 0.5), FLOWERS[0], sub=1); b.ball(0.15, (-0.5, 0.85, 0.3), FLOWERS[1], sub=1)
    kit('props', b.build('Bush'))
    l = MB()                                                   # street lamp, arm toward +x +z (the road)
    l.cyl(0.25, 0.4, (0, 0.2, 0), DARK, seg=8)
    l.tube((0, 0.3, 0), (0, 5.4, 0), 0.09, DARK, 8)
    l.tube((0, 5.3, 0), (0.9, 5.6, 0.9), 0.06, DARK, 6)
    l.box((0.6, 0.25, 0.6), (1.0, 5.55, 1.0), DARK, rot=(0, PI / 4, 0), bevel=0.04)
    l.box((0.45, 0.1, 0.45), (1.0, 5.4, 1.0), GLOW, rot=(0, PI / 4, 0))
    kit('props', l.build('Lamp'))
    be = MB()                                                  # park bench facing +z
    for k in range(3):
        be.box((1.9, 0.07, 0.17), (0, 0.5, -0.1 + k * 0.2), WOOD)
    for k in range(2):
        be.box((1.9, 0.15, 0.06), (0, 0.8 + k * 0.22, -0.28), WOOD, rot=(-0.15, 0, 0))
    for s in (-0.8, 0.8):
        be.box((0.08, 0.5, 0.5), (s, 0.25, 0.05), DARK)
        be.box((0.08, 0.65, 0.08), (s, 0.8, -0.3), DARK)
    kit('props', be.build('Bench'))
    f = MB()                                                   # fountain (collider r=3)
    f.cyl(3.2, 0.9, (0, 0.45, 0), CONC, seg=16)
    f.cyl(3.4, 0.15, (0, 0.95, 0), TRIM, seg=16)
    f.cyl(2.85, 0.1, (0, 0.85, 0), WATER, seg=16)
    f.cyl(0.45, 1.6, (0, 1.6, 0), CONC, seg=10)
    f.cyl(1.35, 0.35, (0, 2.45, 0), TRIM, seg=14, r2=0.6)
    f.cyl(1.2, 0.05, (0, 2.63, 0), WATER, seg=14)
    f.cyl(0.18, 0.9, (0, 3.05, 0), SPRAY, seg=8, r2=0.05)
    for k in range(6):
        a = k * PI / 3
        f.tube((0.4 * math.cos(a), 2.7, 0.4 * math.sin(a)), (1.6 * math.cos(a), 1.0, 1.6 * math.sin(a)), 0.07, SPRAY, 5)
    kit('props', f.build('Fountain'))
    h = MB()                                                   # fire hydrant
    h.cyl(0.18, 0.7, (0, 0.35, 0), ACCENT, seg=8)
    h.ball(0.19, (0, 0.72, 0), ACCENT, sub=1)
    h.tube((-0.28, 0.45, 0), (0.28, 0.45, 0), 0.07, ACCENT, 6)
    kit('props', h.build('Hydrant'))


props()


# ---------------------------------------------------------------- DUNE TOWN (desert): adobe houses, saloon, cacti, rocks, palms
# Adobe walls use the recolourable "Wall" material (sand / terracotta tints in the game), door + window frames "Accent".
SANDST = mat('Sandstone', 0xc9915c)
SANDST2 = mat('SandstoneDark', 0xa8743f)
CACTUS = mat('Cactus', 0x4f8a3a)
CACTUS2 = mat('CactusDark', 0x3b6e2c)
CHILE = mat('Chile', 0xc1121f)
PLASTER = mat('Plaster', 0xf3dcb4)


def adobe_door(mb, z, w=1.4, h=2.4, x=0.0):
    mb.box((w + 0.5, h + 0.3, 0.14), (x, (h + 0.3) / 2, z), PLASTER, bevel=0.06)          # plaster surround
    mb.box((w, h, 0.18), (x, h / 2, z + 0.02), ACCENT)                                      # door
    mb.ball(w / 2, (x, h, z + 0.02), ACCENT, scale=(1, 0.75, 0.09), sub=2)                  # round arch top
    mb.box((w * 0.86, 0.06, 0.04), (x, h * 0.5, z + 0.12), WOODD)                           # cross plank
    mb.ball(0.07, (x + w * 0.32, h * 0.48, z + 0.14), METAL, sub=1)                          # knob


def adobe_window(mb, f, t, y, w=1.0, h=1.0):
    on_face(mb, f, t, y, (w + 0.36, h + 0.36, 0.12), ACCENT, out=0.04)
    on_face(mb, f, t, y, (w, h, 0.1), WIN, out=0.08)
    on_face(mb, f, t, y - h / 2 - 0.16, (w + 0.6, 0.14, 0.3), PLASTER, out=0.12)           # sill
    on_face(mb, f, t, y + h / 2 + 0.2, (w + 0.7, 0.16, 0.22), WOODD, out=0.1)              # wooden lintel


def parapet(mb, w, d, y, t=0.45, hgt=0.55):
    for x, z, sw, sd in ((0, d / 2 - t / 2, w, t), (0, -d / 2 + t / 2, w, t), (w / 2 - t / 2, 0, t, d), (-w / 2 + t / 2, 0, t, d)):
        mb.box((sw, hgt, sd), (x, y + hgt / 2, z), WALL, bevel=0.14)


def vigas(mb, w, d, y, n=6):
    for i in range(n):                                                                      # roof beam ends poking out front and back
        x = -w / 2 + 1.2 + i * (w - 2.4) / (n - 1)
        for s in (1, -1):
            mb.tube((x, y, s * (d / 2 - 0.2)), (x, y, s * (d / 2 + 0.55)), 0.13, WOODD, 7, smooth=False)


def adobe(name, kind, seed):
    rnd = random.Random(seed)
    mb = MB()
    if kind == 'flat':                                                                      # one storey, flat roof, parapet
        mb.box((10, 4.0, 10), (0, 2.0, 0), WALL, bevel=0.35)
        parapet(mb, 10, 10, 4.0)
        vigas(mb, 10, 10, 3.45)
        mb.box((1.3, 1.6, 1.3), (3.2, 4.8, -3.0), WALL, bevel=0.3)                           # kiva chimney
        mb.box((0.7, 0.3, 0.7), (3.2, 5.7, -3.0), SANDST2, bevel=0.1)
        top = 4.0
    elif kind == 'pueblo':                                                                  # stepped two-level pueblo with a ladder
        mb.box((10, 3.4, 10), (0, 1.7, 0), WALL, bevel=0.32)
        mb.box((6.4, 3.0, 5.2), (-1.2, 3.4 + 1.5, -2.3), WALL, bevel=0.3)
        parapet(mb, 10, 10, 3.4, hgt=0.4)
        parapet(mb, 6.4, 5.2, 6.4, hgt=0.4)
        vigas(mb, 10, 10, 2.9)
        for i in range(4):
            mb.tube((-3.6 + i * 1.6, 5.9, 0.2), (-3.6 + i * 1.6, 5.9, 0.9), 0.11, WOODD, 7, smooth=False)
        for s in (-0.35, 0.35):                                                              # ladder up to the top level
            mb.tube((2.6 + s, 3.4, 1.4), (2.6 + s, 7.4, -0.1), 0.06, WOOD, 6, smooth=False)
        for k in range(6):
            y = 3.8 + k * 0.6; z = 1.25 - k * 0.22
            mb.tube((2.2, y, z), (3.0, y, z), 0.04, WOOD, 5, smooth=False)
        top = 6.4
    else:                                                                                   # domed house with an arched porch
        mb.box((10, 3.6, 10), (0, 1.8, 0), WALL, bevel=0.3)
        mb.ball(3.7, (0, 3.6, 0), PLASTER, scale=(1, 0.72, 1), sub=3, smooth=True)
        mb.ball(0.35, (0, 3.6 + 2.7, 0), ACCENT, sub=2, smooth=True)                         # finial
        mb.box((5.2, 0.3, 2.0), (0, 3.0, 5.9), WALL, bevel=0.12)                             # porch roof
        for s in (-1, 1):
            mb.box((0.55, 2.9, 0.55), (s * 2.3, 1.45, 6.6), WALL, bevel=0.15)                 # porch pillars
            mb.ball(1.0, (s * 1.25, 2.95, 6.6), WALL, scale=(1.1, 0.45, 0.28), sub=2)         # arch shoulders
        top = 3.6
    for f in faces(10, 10):                                                                 # small deep-set windows
        front = f['nz'] == 1
        ts = (-2.8, 2.8) if front else (-2.2, 2.2)
        for t in ts:
            adobe_window(mb, f, t, 2.2, 0.95, 1.0)
    adobe_door(mb, 5.02)
    mb.box((2.4, 0.22, 1.0), (0, 0.11, 5.6), SANDST)                                        # stone step
    for k in range(7):                                                                      # ristra (string of red chiles) by the door
        mb.ball(0.1, (1.25, 2.6 - k * 0.16, 5.2), CHILE, scale=(0.8, 1.3, 0.8), sub=1)
    for i, (x, z) in enumerate(((-2.4, 6.0), (-3.2, 5.7), (2.8, 6.0))):                     # clay pots with little cacti / flowers
        mb.cyl(0.32, 0.55, (x, 0.28, z), POT, seg=10, r2=0.24)
        if i % 2 == 0:
            mb.tube((x, 0.5, z), (x, 1.15, z), 0.12, CACTUS, 8)
            mb.ball(0.12, (x, 1.15, z), CACTUS, sub=1)
        else:
            mb.ball(0.3, (x, 0.65, z), LEAF2, sub=1)
            mb.ball(0.08, (x + 0.1, 0.9, z + 0.15), rnd.choice(FLOWERS), sub=1)
    kit('desert', mb.build(name))


adobe('AdobeA', 'flat', 31)
adobe('AdobeB', 'pueblo', 32)
adobe('AdobeC', 'dome', 33)


def saloon():                                                                               # 26 x 14 western saloon, front +z
    mb = MB()
    W, D, H = 26.0, 14.0, 7.0
    mb.box((W, H, D), (0, H / 2, 0), WALL)                                                  # plank building (Wall = wood tint)
    for i in range(int(H / 0.5)):                                                           # plank lines on the sides
        for s in (1, -1):
            mb.box((0.06, 0.06, D - 0.2), (s * (W / 2 + 0.03), 0.5 + i * 0.5, 0), WOODD)
    mb.box((W + 1.2, 10.5, 0.5), (0, 5.25, D / 2 + 0.25), WALL)                              # tall false front
    mb.box((W + 1.6, 0.5, 0.8), (0, 10.6, D / 2 + 0.3), WOODD)                              # cornice
    mb.box((12, 2.0, 0.3), (0, 8.7, D / 2 + 0.55), ACCENT)                                  # sign board
    mb.box((11, 1.4, 0.32), (0, 8.7, D / 2 + 0.6), PLASTER)
    for i, x in enumerate((-3.5, -1.2, 1.2, 3.5)):                                          # "letters" on the sign
        mb.box((1.3, 0.9, 0.36), (x, 8.7, D / 2 + 0.62), DARK if i % 2 == 0 else ACCENT)
    # balcony + porch
    mb.box((W + 1.0, 0.3, 2.4), (0, 3.6, D / 2 + 1.7), WOODD)                               # balcony floor = porch roof
    mb.box((W + 1.0, 0.25, 2.6), (0, 0.12, D / 2 + 1.7), WOOD)                              # boardwalk
    for i in range(9):
        x = -W / 2 + i * W / 8
        mb.box((0.28, 3.5, 0.28), (x, 1.85, D / 2 + 2.8), WOODD)                            # porch posts
        mb.box((0.12, 1.0, 0.12), (x, 4.25, D / 2 + 2.8), WOODD)                            # balcony rail posts
    mb.box((W + 1.0, 0.14, 0.14), (0, 4.75, D / 2 + 2.8), WOODD)                            # balcony rail
    mb.box((W + 1.0, 0.1, 0.1), (0, 4.25, D / 2 + 2.8), WOODD)
    front = next(f for f in faces(W, D) if f['nz'] == 1)
    for t in (-9.5, -5.5, 5.5, 9.5):
        window(mb, front, t, 2.0, 1.8, 1.8, WIN, WOODD)
        window(mb, front, t, 5.6, 1.4, 1.6, WIN2, WOODD)
    for s in (-1, 1):                                                                       # swinging saloon doors
        mb.box((1.1, 1.3, 0.1), (s * 0.6, 1.5, D / 2 + 0.6), WOODL, rot=(0, s * 0.15, 0))
    mb.box((3.0, 3.0, 0.1), (0, 1.5, D / 2 + 0.52), DARK)
    for s in (-1, 1):                                                                       # hitching rails + water barrels
        mb.box((4.0, 0.14, 0.14), (s * 7.5, 1.0, D / 2 + 4.2), WOOD)
        for k in (-1.8, 1.8):
            mb.box((0.18, 1.0, 0.18), (s * 7.5 + k, 0.5, D / 2 + 4.2), WOODD)
        mb.cyl(0.5, 1.1, (s * 11.5, 0.55, D / 2 + 3.9), WOOD, seg=12, r2=0.45)
        mb.cyl(0.52, 0.08, (s * 11.5, 0.35, D / 2 + 3.9), METAL, seg=12)
        mb.cyl(0.52, 0.08, (s * 11.5, 0.8, D / 2 + 3.9), METAL, seg=12)
    mb.box((W + 0.4, 0.4, D + 0.4), (0, H + 0.2, 0), WOODD)                                  # flat roof edge
    kit('desert', mb.build('Saloon'))


saloon()


def desert_props():
    c = MB()                                                                                # saguaro cactus (~4.6 m)
    c.tube((0, 0, 0), (0, 4.2, 0), 0.38, CACTUS, 12, r2=0.34)
    c.ball(0.34, (0, 4.2, 0), CACTUS, scale=(1, 0.9, 1), sub=2, smooth=True)
    for s, y0, y1, out in ((1, 1.6, 3.4, 1.0), (-1, 2.2, 3.7, 0.85)):                       # two arms: out, then up
        c.tube((0, y0, 0), (s * out, y0 + 0.2, 0), 0.24, CACTUS2, 10)
        c.ball(0.24, (s * out, y0 + 0.2, 0), CACTUS2, sub=2, smooth=True)
        c.tube((s * out, y0 + 0.2, 0), (s * out, y1, 0), 0.24, CACTUS2, 10)
        c.ball(0.24, (s * out, y1, 0), CACTUS2, sub=2, smooth=True)
    for k in range(10):                                                                     # vertical ribs
        a = k * 2 * PI / 10
        c.tube((math.cos(a) * 0.37, 0.1, math.sin(a) * 0.37), (math.cos(a) * 0.33, 4.1, math.sin(a) * 0.33), 0.035, CACTUS2, 4, smooth=False)
    c.ball(0.1, (0.1, 4.52, 0), FLOWERS[0], sub=1); c.ball(0.1, (-0.12, 4.5, 0.08), FLOWERS[2], sub=1)
    kit('desert', c.build('Cactus'))
    b = MB()                                                                                # barrel cactus with a flower crown
    b.ball(0.55, (0, 0.5, 0), CACTUS, scale=(1, 1.1, 1), sub=2, smooth=True)
    for k in range(8):
        a = k * 2 * PI / 8
        b.ball(0.09, (math.cos(a) * 0.3, 1.05, math.sin(a) * 0.3), FLOWERS[k % 2], sub=1)
    kit('desert', b.build('CactusBarrel'))
    r = MB()                                                                                # sandstone boulders
    r.ball(1.2, (0, 0.55, 0), SANDST, scale=(1.4, 0.75, 1.0), sub=1)
    r.ball(0.7, (1.2, 0.35, 0.5), SANDST2, scale=(1.0, 0.8, 1.2), sub=1)
    r.ball(0.45, (-1.1, 0.25, -0.4), SANDST, sub=1)
    kit('desert', r.build('Rock'))
    p = MB()                                                                                # palm tree with a curved trunk
    pts = [(0, 0, 0), (0.15, 1.6, 0.05), (0.45, 3.2, 0.1), (0.85, 4.6, 0.15), (1.2, 5.6, 0.2)]
    for i in range(len(pts) - 1):
        p.tube(pts[i], pts[i + 1], 0.26 - i * 0.03, WOODL if i % 2 else WOOD, 8, r2=0.24 - i * 0.03)
    top = pts[-1]
    for k in range(7):                                                                      # fronds drooping outwards
        a = k * 2 * PI / 7
        tip = (top[0] + math.cos(a) * 2.6, top[1] - 0.9, top[2] + math.sin(a) * 2.6)
        mid = ((top[0] + tip[0]) / 2, top[1] + 0.35, (top[2] + tip[2]) / 2)
        p.tube(top, mid, 0.2, LEAF, 4, r2=0.16)
        p.tube(mid, tip, 0.16, LEAF2, 4, r2=0.03)
    for k in range(3):
        p.ball(0.16, (top[0] + 0.15 * math.cos(k * 2.1), top[1] - 0.25, top[2] + 0.15 * math.sin(k * 2.1)), TRUNK, sub=1)   # coconuts
    kit('desert', p.build('Palm'))


desert_props()


# ---------------------------------------------------------------- export + previews
for name, objs in KITS.items():
    export(objs, os.path.join(MODELS, name + '.glb'))
    print(f'EXPORTED {name}.glb  nodes={[o.name for o in objs]}  tris={tri_count(objs)}')


def spread(objs):
    x = 0
    for o in objs:
        w = o.dimensions.x
        o.location.x = x + w / 2; x += w + 2


previews(KITS, PREV, layout={k: spread for k in ('city', 'burbs', 'harbor', 'props', 'desert')})
# interiors without their roofs
previews({'restaurant_inside': KITS['restaurant'][:1], 'home_inside': KITS['home'][:1]}, PREV)
