'use strict';
// =====================================================================
//  TOWN
// =====================================================================
const lots = new Map();         // "cx,cz" -> lot
const nodes = new Set();        // "x,z" intersections
const restaurants = [];
const ramps = [];
const potholes = [];
const barriers = DISTRICTS.map(() => []);
const treePos = [];
const propPos = { bench: [], bush: [], hydrant: [], cactus: [], rock: [], palm: [], barrel: [] };   // [x, y, z, scale, rotY]
const inDistrictRect = (d, x, z, m = 6) => x >= d.xs[0] - m && x <= d.xs[1] + m && z >= d.zs[0] - m && z <= d.zs[1] + m;
// a district can own open land around its streets ("area": Dune Town's dunes), drivable once it's unlocked
const inArea = (D, x, z) => !!D.area && x >= D.area.xs[0] && x <= D.area.xs[1] && z >= D.area.zs[0] && z <= D.area.zs[1]
  && (!D.shaped || !DUNE || duneEdge(x, z) > DUNE_EDGE);                  // Dune Town: inside the wobbly outline, short of the ridge
const DUNE_EDGE = 26;                                                      // metres inside the outline you can drive (then the ridge)
const districtOf = (x, z) => {
  for (let i = 0; i < DISTRICTS.length; i++) if (inDistrictRect(DISTRICTS[i], x, z, 0)) return i;
  for (let i = 0; i < DISTRICTS.length; i++) if (inArea(DISTRICTS[i], x, z)) return i;
  return 0;
};
// The playable area ends exactly where you can SEE it end: the outer hedges' inner face (EDGE_M + 0.3 past the outermost
// road centre) and the tape fence of a locked district (same line). Nothing invisible stops you before that.
const EDGE_M = 6.5;
function isAllowed(x, z) {
  for (let i = 0; i < DISTRICTS.length; i++) if (save.districts[i] && (inDistrictRect(DISTRICTS[i], x, z, EDGE_M) || inArea(DISTRICTS[i], x, z))) return true;
  return false;
}
// nearest spot inside the districts you own (a bit in from the edge): where you get back up after flying out of bounds
function nearestAllowed(x, z, m = EDGE_M - 2) {
  let best = null, bd = Infinity;
  DISTRICTS.forEach((D, i) => {
    if (!save.districts[i]) return;
    const R = D.area ? { xs: [D.area.xs[0] + 3, D.area.xs[1] - 3], zs: [D.area.zs[0] + 3, D.area.zs[1] - 3] } : { xs: [D.xs[0] - m, D.xs[1] + m], zs: [D.zs[0] - m, D.zs[1] + m] };
    let cx = clamp(x, R.xs[0], R.xs[1]), cz = clamp(z, R.zs[0], R.zs[1]);
    if (D.shaped && DUNE) {                                                // wobbly edge: walk in toward the town until it's drivable
      const tx = (D.xs[0] + D.xs[1]) / 2, tz = (D.zs[0] + D.zs[1]) / 2;
      for (let k = 0; k < 60 && duneEdge(cx, cz) < DUNE_EDGE + 6; k++) { cx += (tx - cx) * 0.06; cz += (tz - cz) * 0.06; }
    }
    const dd = d2(x, z, cx, cz);
    if (dd < bd) { bd = dd; best = { x: cx, z: cz }; }
  });
  return best;
}
// a ride is ~2 m long: its nose and tail must fit too, so the front wheel stops at the hedge instead of sinking into it
const rideAllowed = (x, z, yaw, vk) => {
  const [f, b] = vk && VEHICLES[vk]?.wheels4 ? RIDE_EXTENT[vk].map(v => v - 0.3) : [0.9, 0.9], s = Math.sin(yaw), c = Math.cos(yaw);
  return isAllowed(x, z) && isAllowed(x + s * f, z + c * f) && isAllowed(x - s * b, z - c * b);
};
// 🏜️ sand: fine grain speckles + soft wind ripples (multiplies the sand colours; tiles seamlessly)
let _sandCanvas = null; const _sandTex = new Map();
function sandTexture(repeat = 1) {
  if (_sandTex.has(repeat)) return _sandTex.get(repeat);
  if (!_sandCanvas) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const img = g.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = 2 * Math.PI / S;                                        // ripples (whole waves per tile = seamless)
      const rip = 0.5 + 0.5 * Math.sin((x * 3 + y * 5) * a + 1.6 * Math.sin((x * 2 - y) * a));
      const v = 222 + rip * 18 + (Math.random() - 0.5) * 30 + (Math.random() < 0.015 ? -60 : 0);   // grain + odd dark pebble
      const i = (y * S + x) * 4; d[i] = Math.min(255, v + 12); d[i + 1] = Math.min(255, v); d[i + 2] = Math.min(255, v - 18); d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); _sandCanvas = c;
  }
  const t = new THREE.CanvasTexture(_sandCanvas); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  _sandTex.set(repeat, t); return t;
}
let _tapeTex = null;
function tapeTexture() {                                                 // red / white diagonal hazard stripes
  if (_tapeTex) return _tapeTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 16; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 16); g.fillStyle = '#e63946';
  for (let x = -16; x < 64; x += 32) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, 16); g.fill(); }
  _tapeTex = new THREE.CanvasTexture(c); _tapeTex.colorSpace = THREE.SRGBColorSpace; _tapeTex.wrapS = THREE.RepeatWrapping;
  return _tapeTex;
}
const lotAt = (x, z) => lots.get(`${Math.floor(x / BLOCK) * BLOCK + 24},${Math.floor(z / BLOCK) * BLOCK + 24}`);

// window texture for towers
const winCanvas = document.createElement('canvas'); winCanvas.width = winCanvas.height = 64;
{
  const c = winCanvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#5b6b85'; c.fillRect(10, 12, 18, 22); c.fillRect(36, 12, 18, 22);
  c.fillStyle = '#c9d3e3'; c.fillRect(0, 50, 64, 4);
}
function towerMaterials(color, w, h) {
  const t = new THREE.CanvasTexture(winCanvas); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
  const side = new THREE.MeshLambertMaterial({ color, map: t });
  const top = mat(new THREE.Color(color).multiplyScalar(0.75).getHex());
  return [side, side, top, top, side, side];
}

let solidOnly = false;   // true while a Blender model supplies the visuals: addBuilding then only adds collision
function addBuilding(x, z, w, d, h, color, materials, y0 = 0.3) {
  addStaticBox(x, h / 2 + y0, z, w / 2, h / 2, d / 2);
  regWall(x, z, w, d, y0, y0 + h);
  if (solidOnly) return null;
  const m = new THREE.Mesh(boxGeo(w, h, d), materials || mat(color));
  m.position.set(x, h / 2 + y0, z); m.castShadow = m.receiveShadow = true; scene.add(m);
  return m;
}
function addRoof(x, z, w, h, y, color) {
  const r = mesh(new THREE.ConeGeometry(w * 0.75, h, 4), color);
  r.position.set(x, y + h / 2, z); r.rotation.y = Math.PI / 4; scene.add(r);
}

// ---------- walls (for walking + camera) / roofs that hide when you go inside ----------
const walls = new Map();  // lotKey -> [{x0,x1,z0,z1,y0,y1}]
const roofs = [];         // {x0,x1,z0,z1,meshes}
const zones = [];         // interaction spots
const gasStations = [], stalls = [], gasLots = [];   // gasLots: station layout for traffic cars that stop for gas
const lotKey = (x, z) => `${Math.floor(x / BLOCK) * BLOCK + 24},${Math.floor(z / BLOCK) * BLOCK + 24}`;
function regWall(x, z, w, d, y0, y1, veh = false) {   // veh: invisible, only stops rides (doorways)
  const wall = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1, veh };
  // file it under every grid cell it touches (+ a small margin), so things near a cell border still collide with it
  const keys = new Set();
  for (const px of [wall.x0 - 1, wall.x1 + 1]) for (const pz of [wall.z0 - 1, wall.z1 + 1]) keys.add(lotKey(px, pz));
  for (const k of keys) { if (!walls.has(k)) walls.set(k, []); walls.get(k).push(wall); }
  return wall;
}
// Is a circle at (x, z) touching any solid (walkable-height) wall? Used to keep props, people and trees out of buildings.
function blockedAt(x, z, r = 0.5) {
  for (const rp of ramps) {                                           // keep props / customers off the jump ramps (+ their run-up and landing)
    const rx = x - rp.x, rz = z - rp.z, along = rx * rp.dx + rz * rp.dz, lat = Math.abs(rx * -rp.dz + rz * rp.dx);
    if (along > -rp.L / 2 - 3 - r && along < rp.L / 2 + 8 + r && lat < rp.W / 2 + r) return true;
  }
  const list = walls.get(lotKey(x, z)); if (!list) return false;
  return list.some(w => !w.veh && w.y0 < 1.5 && x > w.x0 - r && x < w.x1 + r && z > w.z0 - r && z < w.z1 + r);
}
// A small solid thing (tree trunk, lamp post, bench...): blocks walking, riding and ragdolls.
function solidProp(x, z, w, d, h, y0 = 0) {
  regWall(x, z, w, d, y0, y0 + h);
  addStaticBox(x, y0 + h / 2, z, w / 2, h / 2, d / 2);
}
function collideWalls(pos, r) {
  const list = walls.get(lotKey(pos.x, pos.z)); if (!list) return;
  for (const w of list) {
    if (w.y0 > 1.5 || w.veh) continue;
    const cx = clamp(pos.x, w.x0, w.x1), cz = clamp(pos.z, w.z0, w.z1);
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-4) { pos.x = cx + dx / d * r; pos.z = cz + dz / d * r; }
    else {
      const l = pos.x - w.x0, rr = w.x1 - pos.x, t = pos.z - w.z0, b = w.z1 - pos.z, m = Math.min(l, rr, t, b);
      if (m === l) pos.x = w.x0 - r; else if (m === rr) pos.x = w.x1 + r; else if (m === t) pos.z = w.z0 - r; else pos.z = w.z1 + r;
    }
  }
}
function pointInWall(x, y, z) {
  const list = walls.get(lotKey(x, z)); if (!list) return false;
  return list.some(w => !w.veh && x > w.x0 - 0.2 && x < w.x1 + 0.2 && z > w.z0 - 0.2 && z < w.z1 + 0.2 && y > w.y0 - 0.2 && y < w.y1 + 0.3);
}
const onSlab = (x, z) => { const l = lotAt(x, z); return l && Math.abs(x - l.cx) < 18 && Math.abs(z - l.cz) < 18; };

const HOME_LOT = [24, 24];
const GAS_LOTS = [[-24, 72, -1], [216, 24, -1], [24, -216, 1], [648, 72, -1], [1080, 24, -1]];          // [cx, cz, side toward road (z)]
const STALL_SPOTS = [[24, -24, 0, 1, '🌭', 'Hot Dog Hut', 0xe63946], [-72, -24, 1, 0, '🌯', 'Wrap Cart', 0x2a9d8f],
  [120, 72, 0, -1, '🥟', 'Dumpling Cart', 0xf4a261], [-72, -216, 1, 0, '🦐', 'Shrimp Shack', 0x457b9d],
  [648, -24, 0, 1, '🍉', 'Melon Stand', 0x52b788], [744, 24, 1, 0, '🥤', 'Lemonade Shack', 0xffd60a],
  [600, -216, 0, 1, '🍦', 'Ice Cream Hut', 0xffafcc]];
// Snacks you can buy for your 🎒 bag (food stalls + gas station mini marts) and eat any time, even while riding.
const SNACKS = [
  { id: 'hotdog', icon: '🌭', name: 'Hot dog', cost: 6, hunger: 30, energy: 0 },
  { id: 'sandwich', icon: '🥪', name: 'Sandwich', cost: 9, hunger: 50, energy: 0 },
  { id: 'choco', icon: '🍫', name: 'Chocolate bar', cost: 4, hunger: 15, energy: 10 },
  { id: 'drink', icon: '🥤', name: 'Energy drink', cost: 7, hunger: 0, energy: 35 },
  { id: 'coffee', icon: '☕', name: 'Iced coffee', cost: 5, hunger: 5, energy: 20 },
  { id: 'chips', icon: '🍟', name: 'Bag of chips', cost: 3, hunger: 12, energy: 0 },
];
const snackById = id => SNACKS.find(s => s.id === id);
const STALL_MENU = [
  { label: 'Hot snack', icon: '🌭', cost: 8, hunger: 35, energy: 0 },
  { label: 'Big meal', icon: '🍜', cost: 15, hunger: 75, energy: 5 },
  { label: 'Energy drink', icon: '🥤', cost: 9, hunger: 5, energy: 35 },
];
const HOME_MENU = [
  { label: 'Cook a meal', icon: '🍳', cost: 4, hunger: 55, energy: 0 },
  { label: 'Make coffee', icon: '☕', cost: 2, hunger: 0, energy: 25 },
];
const GAS_PRICE = 1.5;

function buildHome(lot) {
  lot.type = 'home';
  const { cx, cz } = lot;
  const x0 = cx - 12, x1 = cx + 6, z0 = cz - 8, z1 = cz + 8, H = 4.5, WC = 0xffe8d6;
  const useM = !!(MODELS.Home && MODELS.HomeRoof);
  solidOnly = useM;
  addBuilding((x0 + x1) / 2, z0 + 0.25, x1 - x0, 0.5, H, WC);
  addBuilding((x0 + x1) / 2, z1 - 0.25, x1 - x0, 0.5, H, WC);
  addBuilding(x1 - 0.25, cz, 0.5, z1 - z0, H, WC);
  addBuilding(x0 + 0.25, (z0 + cz - 1.6) / 2, 0.5, cz - 1.6 - z0, H, WC);   // west wall, doorway in the middle
  addBuilding(x0 + 0.25, (z1 + cz + 1.6) / 2, 0.5, z1 - cz - 1.6, H, WC);
  addBuilding(x0 + 0.25, cz, 0.5, 3.2, 1.3, WC, null, 3.5);
  regWall(x0 + 0.25, cz, 0.5, 3.2, 0.3, 3.5, true);                        // doorway: no riding into the living room
  addBuilding((x0 + x1) / 2 + 1, cz + 2, 0.3, 1, H, WC);                    // little room divider
  addBuilding(x1 - 1, z0 + 1.1, 1.3, 1.2, 2.3, 0xdfe6ee);                  // fridge
  addBuilding(x1 - 3.6, z0 + 0.9, 3.2, 1.1, 1.0, 0x6c757d);                 // stove + counter
  solidOnly = false;
  const sign = makeLabel('🏠 HOME', { scale: 1.8, bg: '#ff8c1a' }); sign.position.set((x0 + x1) / 2, H + 6.5, cz); scene.add(sign);
  if (useM) {
    placeModel('Home', cx, 0.3, cz, 0, { Wall: WC });
    for (const s of [-1, 1]) solidProp(x0 - 1.5, cz + s * 4.4, 1.2, 4.4, 0.7, 0.3);   // flower beds
    solidProp(x0 - 3, cz + 3, 0.6, 0.8, 1.4, 0.3);                                       // mailbox
    const roof = placeModel('HomeRoof', cx, 0.3, cz, 0, { Wall: WC }, scene);
    roofs.push({ x0, x1, z0, z1, meshes: [roof, sign], keep: true, lamps: [[cx - 6, 3.9, cz], [cx + 2, 3.9, cz]] });
  } else {
  const floor = mesh(boxGeo(x1 - x0 - 0.6, 0.04, z1 - z0 - 0.6), 0xc68b59, false); floor.position.set((x0 + x1) / 2, 0.36, cz); scene.add(floor);
  const rug = mesh(boxGeo(4, 0.03, 3), 0x9b5de5, false); rug.position.set(cx - 5, 0.39, cz); scene.add(rug);
  for (const [wx, wz, rot] of [[cx - 3, z1 + 0.02, 0], [cx - 3, z0 - 0.02, 0], [cx + 1, z1 + 0.02, 0]]) {
    const w = mesh(boxGeo(2.4, 1.6, 0.08), 0x9fd3ff); w.position.set(wx, 2.4, wz); w.rotation.y = rot; scene.add(w);
  }
  // bedroom (north-east corner)
  const bed = new THREE.Group();
  const frame = mesh(boxGeo(2.6, 0.5, 3.8), 0x8d5524); frame.position.y = 0.55; bed.add(frame);
  const mattress = mesh(boxGeo(2.4, 0.3, 3.6), 0xffffff); mattress.position.y = 0.92; bed.add(mattress);
  const blanket = mesh(boxGeo(2.5, 0.12, 2.4), 0x4d96ff); blanket.position.set(0, 1.1, -0.55); bed.add(blanket);
  const pillow = mesh(boxGeo(1.6, 0.25, 0.7), 0xfff3b0); pillow.position.set(0, 1.15, 1.3); bed.add(pillow);
  bed.position.set(x1 - 2.2, 0, z1 - 2.6); scene.add(bed);
  const lamp = mesh(new THREE.CylinderGeometry(0.25, 0.35, 0.5, 8), 0xffd60a); lamp.position.set(x1 - 4.2, 1.1, z1 - 0.9); scene.add(lamp);
  // kitchen (south-east corner)
  const pan = mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.12, 10), 0x222222); pan.position.set(x1 - 3.2, 1.45, z0 + 0.9); scene.add(pan);
  const table = mesh(new THREE.CylinderGeometry(1, 1, 0.12, 12), 0xf6bd60); table.position.set(x1 - 5.5, 1.1, z0 + 3.3); scene.add(table);
  const leg = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 6), 0x8d5524); leg.position.set(x1 - 5.5, 0.7, z0 + 3.3); scene.add(leg);
  const sofa = mesh(boxGeo(1.2, 0.9, 3.4), 0xe07a5f); sofa.position.set(x0 + 2, 0.75, cz + 4.6); scene.add(sofa);
  // roof
  const roofSlab = mesh(boxGeo(x1 - x0 + 1, 0.4, z1 - z0 + 1), 0xb23a48); roofSlab.position.set((x0 + x1) / 2, H + 0.5, cz); scene.add(roofSlab);
  const peak = mesh(new THREE.ConeGeometry(13, 4.5, 4), 0xc1121f); peak.rotation.y = Math.PI / 4; peak.scale.set(1, 1, 0.75); peak.position.set((x0 + x1) / 2, H + 2.9, cz); scene.add(peak);
  roofs.push({ x0, x1, z0, z1, meshes: [roofSlab, peak, sign] });
  const mb = mesh(boxGeo(0.5, 0.5, 0.7), 0x264653); mb.position.set(x0 - 3, 1.4, cz + 3); scene.add(mb);
  const post = mesh(boxGeo(0.12, 1.1, 0.12), 0x6b4226); post.position.set(x0 - 3, 0.85, cz + 3); scene.add(post);
  const path = mesh(boxGeo(6, 0.03, 2.4), 0xd9c5a0, false); path.position.set(x0 - 3, 0.37, cz); scene.add(path);
  }
  // garden + parking spot on the road
  for (const [tx, tz] of [[cx + 12, cz - 12], [cx + 12, cz + 12], [cx - 15, cz - 14]]) treePos.push([tx, tz, 1.1]);
  const park = { x: cx - 21.5, z: cz };
  const pring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.3, 28), new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.75 }));
  pring.rotation.x = -Math.PI / 2; pring.position.set(park.x, 0.07, park.z); scene.add(pring);
  home.park = park; home.door = { x: x0 - 1, z: cz };
  zones.push({ type: 'park', x: park.x, z: park.z, r: 4, mode: 'ride', title: '🏠 Home sweet home', hint: 'Press [F] to hop off, then walk inside to sleep or cook' });
  zones.push({ type: 'bed', x: x1 - 2.2, z: z1 - 2.6, r: 2.6, mode: 'foot', title: '🛏️ Your bed', menu: [{ label: 'Sleep until rested', icon: '💤', cost: 0, sleep: true }] });
  zones.push({ type: 'kitchen', x: x1 - 3.4, z: z0 + 2.8, r: 2.4, mode: 'foot', title: '🍳 Your kitchen', menu: HOME_MENU });
  home.bed = { x: x1 - 2.2, z: z1 - 2.6 };
}
const home = {};

function buildGas(lot, s) {
  // Lot space (road side = +z, flipped when s = -1): mini mart at the back, canopy + pumps inside the lot,
  // two lanes parallel to the road, sloped driveways in / out at both ends of the road side.
  lot.type = 'gas';
  const { cx, cz } = lot, L = (x, z) => [cx + s * x, cz + s * z];
  const box = (x, z, w, d, h, color) => { const [wx, wz] = L(x, z); return addBuilding(wx, wz, w, d, h, color); };
  const sign = (x, y, z, text, opts) => { const l = makeLabel(text, opts), [wx, wz] = L(x, z); l.position.set(wx, y, wz); scene.add(l); };
  sign(0, 6, -3.8, '🏪 Mini Mart', { scale: 1.2, bg: '#e63946' });
  solidOnly = !!MODELS.GasStation;
  box(0, -9, 16, 10, 4.5, 0xf8f9fa);                                 // mart
  box(0, 7, 16, 1.8, 0.25, 0x9aa0a8);                                // pump island kerb
  for (const px of [-3, 3]) box(px, 7, 0.9, 1.1, 1.7, 0xe63946);     // pumps
  for (const px of [-7.5, 7.5]) box(px, 7, 0.5, 0.5, 5.6, 0xdee2e6); // canopy pillars
  box(17.4, 17.4, 0.4, 0.4, 6.5, 0xdee2e6);                          // price sign pole (corner, clear of the ramps + sidewalk)
  box(-10.5, -3.2, 0.6, 0.5, 1.3, 0x3fa7ff);                         // air pump by the mart
  box(5, -2.8, 1.6, 0.9, 1.1, 0xffffff);                             // ice box
  box(-7.6, -3.2, 0.7, 0.7, 0.9, 0x2a9d8f);                          // trash bin
  solidOnly = false;
  if (MODELS.GasStation) placeModel('GasStation', cx, 0.3, cz, s > 0 ? 0 : Math.PI);
  else {
    const [mx, mz] = L(0, -9), [kx, kz] = L(0, 7);
    const stripe = mesh(boxGeo(16.3, 0.9, 10.3), 0xe63946); stripe.position.set(mx, 4.4, mz); scene.add(stripe);
    const canopy = mesh(boxGeo(20, 0.6, 12), 0xf8f9fa); canopy.position.set(kx, 6.1, kz); scene.add(canopy);
    const band = mesh(boxGeo(20.2, 0.5, 12.2), 0xffb703); band.position.set(kx, 5.7, kz); scene.add(band);
  }
  // ride in from any road that touches the forecourt: the whole front, plus both sides lined up with the lanes
  { const [wx, wz] = L(0, 18); addDriveway(wx, wz, 0, s, 26); }
  for (const sx of [-1, 1]) { const [wx, wz] = L(sx * 18, 7); addDriveway(wx, wz, s * sx, 0, 11); }
  sign(0, 8.2, 7, `⛽ GAS  $${GAS_PRICE}/L`, { scale: 1.6, bg: '#ffb703', fg: '#1d2433' });
  gasLots.push({ cx, cz, s, busy: null, di: lot.di });
  { const [mx, mz] = L(-6, -2.6); zones.push({ type: 'mart', x: mx, z: mz, r: 2.6, mode: 'any', title: '🏪 Mini Mart', shop: SNACKS.map(k => k.id) }); }   // snacks for your bag
  lotRamp(cx, cz, 12.5, -8, 0, -1, s);                                  // jump ramp beside the mini mart
  { const [ax, az] = L(-10, 1), [bx, bz] = L(10, 13);                  // canopy keeps the pumps dry
    shelters.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz), top: 5.6 }); }
  let g = null;
  for (const lane of [10.4, 3.6]) {                                  // road-side lane first (map icon + tow drop-off)
    const [x, z] = L(0, lane);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.7, 32), new THREE.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.37, z); scene.add(ring);
    const lg = { x, z, di: lot.di, ring };
    if (!g) { g = lg; gasStations.push(g); }
    zones.push({ type: 'gas', x, z, r: 3, mode: 'ride', title: '⛽ Gas station', gas: lg });
  }
}

function buildStall([cx, cz, sx, sz, emoji, name, color], di) {
  const x = cx + sx * 16.4, z = cz + sz * 16.4, along = sx !== 0;
  solidOnly = !!MODELS.Stall;
  addBuilding(x, z, along ? 1.6 : 3.2, along ? 3.2 : 1.6, 1.1, color);
  solidOnly = false;
  const g = new THREE.Group(); g.position.set(x, 0.3, z); scene.add(g);
  if (MODELS.Stall) placeModel('Stall', 0, 0, 0, Math.atan2(sx, sz), { Accent: color }, g);
  else for (const k of [-1, 1]) { const w = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.15, 10), 0x222222); w.rotation.x = along ? 0 : Math.PI / 2; w.rotation.z = along ? Math.PI / 2 : 0; w.position.set(along ? sx * 0.85 : k * 1.2, 0.3, along ? k * 1.2 : sz * 0.85); g.add(w); }
  if (!MODELS.Stall) {
    const pole = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), 0xdddddd); pole.position.y = 2.1; g.add(pole);
    const umb = mesh(new THREE.ConeGeometry(2.2, 0.9, 8), color); umb.position.y = 3.5; g.add(umb);
    const stripeTop = mesh(new THREE.ConeGeometry(1.1, 0.45, 8), 0xffffff); stripeTop.position.y = 3.95; g.add(stripeTop);
  }
  const vendor = makeCustomer(false); vendor.position.set(-sx * 1.12, 0, -sz * 1.12); vendor.rotation.y = Math.atan2(sx, sz); g.add(vendor);
  const sign = makeLabel(`${emoji} ${name}`, { scale: 1.3, bg: '#' + new THREE.Color(color).getHexString() }); sign.position.y = 5; g.add(sign);
  const zx = cx + sx * 19.6, zz = cz + sz * 19.6;
  const st = { x: zx, z: zz, di, emoji };
  stalls.push(st);
  zones.push({ type: 'stall', x: zx, z: zz, r: 3.8, mode: 'any', title: `${emoji} ${name}`, menu: STALL_MENU, shop: ['hotdog', 'sandwich', 'drink', 'choco'] });
}

const FOODS = [['🍕', 'Pizza Palace', 0xe63946], ['🍔', 'Burger Barn', 0xf4a261], ['🍜', 'Noodle Nook', 0x2a9d8f],
  ['🌮', 'Taco Tower', 0xe9c46a], ['🍣', 'Sushi Spot', 0x457b9d], ['🐟', 'Chippy Dock', 0x1d3557], ['🍩', 'Donut Dome', 0xf15bb5],
  ['🌯', 'Burrito Barn', 0xe76f51], ['🌵', 'Cactus Cantina', 0x2a9d8f], ['🥩', 'Desert BBQ', 0x9d0208],
  ['🍹', 'Mirage Café', 0x4cc9f0], ['🌶️', 'Canyon Grill', 0xd00000], ['🥞', 'Dune Diner', 0xf4a261], ['🍗', 'Ranch Kitchen', 0x9c6644], ['🥪', 'Nomad Deli', 0x6a994e]];
const REST_LOTS = [[0, -72, 24], [0, 24, -72], [0, 72, 72], [1, 168, -24], [1, 264, 72], [2, -24, -168], [2, 72, -264],
  [3, 600, -72], [3, 696, 24], [3, 744, -72],
  [3, 984, 168], [3, 984, -168], [3, 792, 216], [3, 792, -216], [3, 504, 168]];     // Dune Town outposts out in the dunes
// lots built out in the dunes on their own flattened pads (match OUTPOSTS in tools/blender/build_dunes.py):
// 5 restaurants, a gas station and a little hamlet with an ice cream hut
const OUTPOST_LOTS = [[984, 168], [984, -168], [792, 216], [792, -216], [504, 168], [1080, 24], [600, -216]];

function buildTown() {
  // base ground
  const g = mesh(new THREE.PlaneGeometry(934, 1400), 0x6fae5c, false);   // grass up to x = 330, where the desert begins
  g.rotation.x = -Math.PI / 2; g.position.set(-137, -0.01, -96); scene.add(g);
  // water south of harbor
  const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 400), new THREE.MeshLambertMaterial({ color: 0x3a86c8 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.02, -510); scene.add(water);
  // 🏜️ Dune Town: a sea of sand all round it, with big soft dunes on the horizon
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1600), new THREE.MeshLambertMaterial({ color: 0xd9b27a, map: sandTexture(220), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
  sand.rotation.x = -Math.PI / 2; sand.position.set(1030, -0.02, 0); sand.receiveShadow = true; scene.add(sand);
  const duneMat = mat(0xe2bb7c), duneGeo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  duneMat.map = sandTexture(18);
  for (let i = 0; i < 110; i++) {                                          // far-off dunes on the horizon (outside the drivable land)
    const x = rand(340, 1700), z = rand(-780, 780);
    if (x < 1320 && z > -460 && z < 460) continue;
    const d = new THREE.Mesh(duneGeo, duneMat); d.scale.set(rand(24, 60), rand(8, 26), rand(16, 40));
    d.position.set(x, -0.5, z); d.rotation.y = rand(0, 6.3); d.receiveShadow = true; scene.add(d);
  }
  // the drivable dune country (terrain mesh from Blender: vertex-coloured sand, crests, troughs, rocky hills, mesa, oasis)
  const dunes = MODELS.dunes;
  if (dunes && DUNE) {
    const terr = dunes.getObjectByName('DuneTerrain');
    terr.traverse(o => { if (o.isMesh) {
      o.material = o.material.clone(); o.material.map = sandTexture(1); o.material.color.setHex(0xe9c9a0);   // warm golden sand, not white
      o.receiveShadow = true; o.castShadow = false;
    } });
    terr.removeFromParent(); scene.add(terr);
    const water = dunes.getObjectByName('OasisWater');
    if (water) { water.removeFromParent(); water.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.82; } }); scene.add(water); }
    // physics: ragdolls, fallen boxes and wrecks land ON the dunes (cannon heightfield, rows along x, columns along -z)
    const data = [];
    for (let i = 0; i < DUNE.nx; i++) { const col = []; for (let j = DUNE.nz - 1; j >= 0; j--) col.push(DUNE.h[j * DUNE.nx + i]); data.push(col); }
    const hf = new CANNON.Body({ mass: 0, collisionFilterGroup: G_STATIC });
    hf.addShape(new CANNON.Heightfield(data, { elementSize: DUNE.step }));
    hf.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    hf.position.set(DUNE.x0, 0, DUNE.z0 + (DUNE.nz - 1) * DUNE.step);
    world.addBody(hf);
  }

  const roadMat = mat(0x4a4e5a), dirtMat = new THREE.MeshLambertMaterial({ color: 0xb59570, map: sandTexture(5) }), dashGeo = new THREE.PlaneGeometry(0.35, 2.2), roadKeys = new Set();
  const dashes = [];
  DISTRICTS.forEach((D, di) => {
    const tint = mesh(new THREE.PlaneGeometry(D.xs[1] - D.xs[0] + 12, D.zs[1] - D.zs[0] + 12), D.tint, false);
    tint.rotation.x = -Math.PI / 2; tint.position.set((D.xs[0] + D.xs[1]) / 2, 0.012, (D.zs[0] + D.zs[1]) / 2);
    if (!(D.style === 'desert' && MODELS.dunes && DUNE)) scene.add(tint);   // (Dune Town: the terrain is the ground)
    // roads: full-length east-west strips, north-south strips only BETWEEN them (no overlapping planes = no flicker);
    // neighbouring districts share their border road, so skip strips another district already laid
    const road = (x, z, w, d) => {
      const k = `${x},${z},${w},${d}`; if (roadKeys.has(k)) return; roadKeys.add(k);
      const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), D.style === 'desert' ? dirtMat : roadMat);   // Dune Town: packed-dirt roads
      r.rotation.x = -Math.PI / 2; r.position.set(x, 0.03, z); r.receiveShadow = true; scene.add(r);
    };
    for (let x = D.xs[0]; x <= D.xs[1]; x += BLOCK) for (let z = D.zs[0]; z <= D.zs[1]; z += BLOCK) nodes.add(`${x},${z}`);
    for (let x = D.xs[0]; x <= D.xs[1]; x += BLOCK) for (let z = D.zs[0]; z <= D.zs[1]; z += BLOCK) {
      road(x, z, 12, 12);                                                                       // crossing
      if (x < D.xs[1]) road(x + BLOCK / 2, z, BLOCK - 12, 12);                                   // east-west between crossings
      if (z < D.zs[1]) road(x, z + BLOCK / 2, 12, BLOCK - 12);                                   // north-south between crossings
    }
    // lots
    for (let cx = D.xs[0] + 24; cx < D.xs[1]; cx += BLOCK) for (let cz = D.zs[0] + 24; cz < D.zs[1]; cz += BLOCK) buildLot(di, cx, cz);
    // barriers for locked districts
    if (di > 0) {
      const mk = (x, z, rotY) => {
        const grp = new THREE.Group();
        for (let i = 0; i < 4; i++) { const s = mesh(boxGeo(2.8, 0.5, 0.4), i % 2 ? 0xffffff : 0xe63946); s.position.set(-4.5 + i * 3, 1, 0); grp.add(s); }
        for (const px of [-5.8, 5.8]) { const p = mesh(boxGeo(0.3, 1.6, 0.3), 0x333333); p.position.set(px, 0.8, 0); grp.add(p); }
        const lbl = makeLabel(`🔒 ${D.name} · $${D.cost} in shop`, { scale: 1.3 }); lbl.position.set(0, 3.2, 0); grp.add(lbl);
        grp.position.set(x, 0, z); grp.rotation.y = rotY; scene.add(grp); barriers[di].push(grp);
      };
      // big road blocks on every road, and a waist-high tape fence along the whole border in between, both on the line where
      // you're actually stopped (EDGE_M + 0.3 past the shared road) so there's no invisible wall anywhere
      const B = 96 + EDGE_M + 0.45;
      const tapeTex = tapeTexture();
      const fence = (along, a0, a1, at, rotY) => {
        const len = a1 - a0, mid = (a0 + a1) / 2, grp = new THREE.Group();
        const t = tapeTex.clone(); t.needsUpdate = true; t.repeat.set(len / 1.2, 1);
        const tm = new THREE.MeshLambertMaterial({ map: t });
        for (const y of [0.55, 1.0]) { const r = new THREE.Mesh(boxGeo(len, 0.14, 0.08), tm); r.position.set(0, y, 0); grp.add(r); }
        const n = Math.max(2, Math.round(len / 4));
        for (let i = 0; i <= n; i++) { const p = mesh(boxGeo(0.12, 1.15, 0.12), 0x333333); p.position.set(-len / 2 + len * i / n, 0.575, 0); grp.add(p); }
        if (along === 'z') grp.position.set(at, 0, mid); else grp.position.set(mid, 0, at);
        grp.rotation.y = rotY; scene.add(grp); barriers[di].push(grp);
      };
      if (di === 1) {
        for (let z = D.zs[0]; z <= D.zs[1]; z += BLOCK) mk(B, z, Math.PI / 2);
        for (let z = D.zs[0]; z < D.zs[1]; z += BLOCK) fence('z', z + 6.3, z + BLOCK - 6.3, B, Math.PI / 2);
      }
      if (di === 2) {
        for (let x = D.xs[0]; x <= D.xs[1]; x += BLOCK) mk(x, -B, 0);
        for (let x = D.xs[0]; x < D.xs[1]; x += BLOCK) fence('x', x + 6.3, x + BLOCK - 6.3, -B, 0);
      }
    }
  });

  // 🏜️ Dune Town outposts: lots out in the dunes on their own flat pads (restaurants, gas station, a hamlet)
  if (DUNE) for (const [cx, cz] of OUTPOST_LOTS) buildLot(3, cx, cz);
  for (const sp of STALL_SPOTS) buildStall(sp, districtOf(sp[0], sp[1]));

  // road dashes + potholes + traffic graph edges
  const seen = new Set();
  for (const k of nodes) {
    const [x, z] = k.split(',').map(Number);
    for (const [nx, nz] of [[x + BLOCK, z], [x, z + BLOCK]]) {
      if (!nodes.has(`${nx},${nz}`)) continue;
      const ek = `${x},${z}|${nx},${nz}`; if (seen.has(ek)) continue; seen.add(ek);
      const horiz = nz === z;
      if (worldOf(districtOf(x, z)) === 0) for (let t = 9; t <= 39; t += 5) dashes.push(horiz ? [x + t, z, Math.PI / 2] : [x, z + t, 0]);   // (dirt roads have no lines)
      if (Math.random() < 0.22) {
        const t = rand(14, 34), off = pick([-3, 3]);
        const px = horiz ? x + t : x + off, pz = horiz ? z + off : z + t;
        const ph = mesh(new THREE.CircleGeometry(0.95, 7), 0x2b2d33, false);
        ph.rotation.x = -Math.PI / 2; ph.position.set(px, 0.045, pz); scene.add(ph);
        potholes.push({ x: px, z: pz });
      }
    }
  }
  const dm = new THREE.InstancedMesh(dashGeo, mat(0xf1f1f1), dashes.length);
  const o = new THREE.Object3D();
  dashes.forEach(([x, z, r], i) => { o.position.set(x, 0.04, z); o.rotation.set(-Math.PI / 2, 0, r); o.updateMatrix(); dm.setMatrixAt(i, o.matrix); });
  scene.add(dm);

  // (jump ramps are placed on the lots themselves: parks, house gardens and gas stations — see buildLot / buildGas)

  // trees outside town
  for (let i = 0; i < 260; i++) {
    const x = rand(-230, 315), z = rand(-330, 230);                         // (east of x = 330 is the desert)
    let inside = false; for (const D of DISTRICTS) if (inDistrictRect(D, x, z, 14)) inside = true;
    if (!inside && z > -300) treePos.push([x, z, rand(1, 1.8)]);
  }
  if (MODELS.TreeRound && MODELS.TreePine) {
    // ---- prop audit: nothing may stand inside a building, on a customer's doorstep, on a driveway, or in another prop ----
    const keepOut = [];   // [x, z, r]
    for (const l of lots.values()) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) keepOut.push([l.cx + sx * 16, l.cz + sz * 16, 2.2]);
    for (const z of zones) keepOut.push([z.x, z.z, Math.min(z.r, 3)]);
    const placed = [];    // [x, z, r] of props accepted so far
    const free = (x, z, r) => !blockedAt(x, z, r) && drivewayH(x, z) === null
      && !keepOut.some(([a, b, kr]) => d2(a, b, x, z) < (kr + r) ** 2) && !placed.some(([a, b, pr]) => d2(a, b, x, z) < (pr + r) ** 2);
    const accept = (list, r, solid) => list.filter(p => {
      if (!free(p[0], p[2], r)) return false;
      placed.push([p[0], p[2], r]); if (solid) solid(p); return true;
    });
    // street lamps on the lot corners at intersections, arm reaching over the road
    const lampList = [];
    for (const k of nodes) {
      const [x, z] = k.split(',').map(Number);
      if (lots.has(`${x + 24},${z + 24}`)) lampList.push([x + 6.8, 0.3, z + 6.8, 1, Math.PI]);
      if (lots.has(`${x - 24},${z - 24}`)) lampList.push([x - 6.8, 0.3, z - 6.8, 1, 0]);
    }
    const lampsKept = accept(lampList, 0.4, ([x, , z]) => solidProp(x, z, 0.4, 0.4, 5.5, 0.3));
    instanceModel('Lamp', lampsKept);
    for (const [x, y, z, , r] of lampsKept) lampHeads.push([x + Math.cos(r) + Math.sin(r), y + 5.4, z - Math.sin(r) + Math.cos(r)]);   // lamp head (for night lights)
    instanceModel('Hydrant', accept(propPos.hydrant, 0.4, ([x, , z]) => solidProp(x, z, 0.5, 0.5, 0.9, 0.3)));
    instanceModel('Bench', accept(propPos.bench, 1.1, ([x, , z, , r]) => {
      const along = Math.abs(Math.sin(r)) > 0.5; solidProp(x, z, along ? 0.7 : 2, along ? 2 : 0.7, 1.0, 0.3);
    }));
    instanceModel('Bush', accept(propPos.bush, 0.9, ([x, y, z, s]) => solidProp(x, z, 1.3 * s, 1.3 * s, 1.1 * s, y)));
    const round = [], pine = [];
    treePos.forEach(([x, z, s], i) => ((i % 3 === 0) ? pine : round).push([x, onSlab(x, z) ? 0.3 : 0, z, s * 0.95, rand(0, 6.3)]));
    const trunk = ([x, y, z, s]) => solidProp(x, z, 0.6 * s, 0.6 * s, 3 * s, y);
    instanceModel('TreeRound', accept(round, 1.2, trunk)); instanceModel('TreePine', accept(pine, 1.2, trunk));
    // 🌵 Dune Town props on the lots (solid), and scattered over the sand outside town (scenery)
    if (MODELS.Cactus) {
      // out on the dunes (drivable!): standing on the terrain, solid, never on steep slopes, in town, in the pond or on a camp pad
      const D3 = DISTRICTS[3], A = D3.area;
      const okSpot = (x, z) => {
        if (inDistrictRect(D3, x, z, 16) || duneEdge(x, z) < DUNE_EDGE + 4) return false;
        if (OUTPOST_LOTS.some(([cx, cz]) => Math.abs(x - cx) < 30 && z > cz - 30 && z < cz + 36)) return false;   // keep the outposts clear
        const t = duneSample(x, z); if (!t || Math.hypot(t.gx, t.gz) > 0.42) return false;
        if (DUNE?.oasis && Math.hypot(x - DUNE.oasis.x, z - DUNE.oasis.z) < DUNE.oasis.r + 2) return false;
        return !(DUNE?.camps || []).some(c => Math.hypot(x - c.x, z - c.z) < 17);
      };
      const scatter = (list, n, r) => { for (let i = 0; i < n; i++) { const x = rand(A.xs[0], A.xs[1]), z = rand(A.zs[0], A.zs[1]); if (okSpot(x, z)) list.push([x, duneH(x, z) - 0.05, z, rand(0.7, 1.35) * r, rand(0, 6.3)]); } };
      scatter(propPos.cactus, 460, 1); scatter(propPos.rock, 260, 1.15); scatter(propPos.palm, 50, 1); scatter(propPos.barrel, 320, 1);
      if (DUNE?.oasis) for (let k = 0; k < 9; k++) {                       // palms round the oasis pond
        const a = k * 2 * Math.PI / 9 + rand(-0.2, 0.2), d = DUNE.oasis.r + rand(3, 6), x = DUNE.oasis.x + Math.cos(a) * d, z = DUNE.oasis.z + Math.sin(a) * d;
        propPos.palm.push([x, duneH(x, z) - 0.05, z, rand(1, 1.3), rand(0, 6.3)]);
      }
      instanceModel('Cactus', accept(propPos.cactus, 0.7, ([x, y, z, s]) => solidProp(x, z, 0.8 * s, 0.8 * s, 4 * s, y)));
      instanceModel('Rock', accept(propPos.rock, 1.6, ([x, y, z, s]) => solidProp(x, z, 3.2 * s, 2.2 * s, 1.1 * s, y)));
      instanceModel('Palm', accept(propPos.palm, 0.8, ([x, y, z, s]) => solidProp(x, z, 0.6 * s, 0.6 * s, 5 * s, y)));
      instanceModel('CactusBarrel', accept(propPos.barrel, 0.6, ([x, y, z, s]) => solidProp(x, z, 1.0 * s, 1.0 * s, 1.1 * s, y)));
      // ⛺ desert camps on their level pads, facing town: customers out in the dunes order from Dune Town too
      if (MODELS.Camp) for (const c of DUNE?.camps || []) {
        c.rot = Math.atan2(672 - c.x, 0 - c.z);
        const at = (lx, lz) => campLocal(c, lx, lz);
        placeModel('Camp', c.x, c.y, c.z, c.rot);
        const [tx, tz] = at(0, -1.5); solidProp(tx, tz, 4.2, 4.2, 3.2, c.y);           // tent
        const [fx, fz] = at(3.6, 2.2); solidProp(fx, fz, 1.6, 1.6, 0.5, c.y);          // fire pit
        const [bx, bz] = at(-3.0, 1.3); solidProp(bx, bz, 1.8, 1.8, 0.9, c.y);         // crates
        const lbl = makeLabel(`⛺ ${c.name}`, { scale: 1.5, bg: '#e76f51' }); lbl.position.set(c.x, c.y + 6.2, c.z); scene.add(lbl);
      }
    }
  } else {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1.6, 6), mat(0x8b5a2b), treePos.length);
    const top = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 3.4, 7), mat(0x3f8f3a), treePos.length);
    treePos.forEach(([x, z, s], i) => {
      o.rotation.set(0, 0, 0); o.scale.setScalar(s);
      o.position.set(x, 0.8 * s, z); o.updateMatrix(); trunk.setMatrixAt(i, o.matrix);
      o.position.set(x, 3.1 * s, z); o.updateMatrix(); top.setMatrixAt(i, o.matrix);
    });
    trunk.castShadow = top.castShadow = true; scene.add(trunk, top);
  }
  bakeBatches();
  // hedges around the outer edge of the playable area (the invisible wall gets a visible reason)
  const hedgeMat = mat(0x2f7a32), adobeWallMat = mat(0xc9915c);
  const hedge = (x1, z1, x2, z2, m0 = hedgeMat) => {
    const len = Math.hypot(x2 - x1, z2 - z1), m = new THREE.Mesh(boxGeo(len, 1.6, 1.4), m0);
    m.position.set((x1 + x2) / 2, 0.8, (z1 + z2) / 2); m.rotation.y = Math.atan2(-(z2 - z1), x2 - x1); m.castShadow = true; scene.add(m);
    // no physics wall: the ride is stopped by the edge check, but a flying body (or box) sails on over it
  };
  const E = 7.5;
  hedge(-96 - E, 96 + E, 288 + E, 96 + E);       // north edge of downtown + suburbs
  hedge(288 + E, 96 + E, 288 + E, -96 - E);      // east of suburbs
  hedge(96 + E, -96 - E, 288 + E, -96 - E);      // south of suburbs
  hedge(-96 - E, 96 + E, -96 - E, -288 - E);     // west of downtown + harbor
  hedge(96 + E, -96 - E, 96 + E, -288 - E);      // east of harbor
  // (Dune Town has no wall: its streets open straight into the dunes; the high sand ridge round the terrain is the edge)
  if (!DUNE) { const D = DISTRICTS[3], [a, b] = D.xs, [c, d] = D.zs;     // (no terrain file: fall back to a low wall)
    hedge(a - E, d + E, b + E, d + E, adobeWallMat); hedge(a - E, c - E, b + E, c - E, adobeWallMat);
    hedge(a - E, c - E, a - E, d + E, adobeWallMat); hedge(b + E, c - E, b + E, d + E, adobeWallMat); }
  // harbor quay wall
  const quay = mesh(boxGeo(200, 1, 2), 0x8d99ae); quay.position.set(0, 0.5, -288 - E); scene.add(quay);
  addStaticBox(0, 0.5, -288 - E, 100, 0.5, 1);
}

// Jump ramps live on lots (plazas, house gardens, gas stations) — never on the roads where traffic would drive through them.
function addRamp(x, z, dx, dz, y0 = SLAB_H) {
  const L = 7, H = 1.9, W = 5;
  const shape = new THREE.Shape(); shape.moveTo(-L / 2, 0); shape.lineTo(L / 2, H); shape.lineTo(L / 2, 0); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }); geo.translate(0, 0, -W / 2);
  const m = mesh(geo, 0xffb703); m.position.set(x, y0, z); m.rotation.y = Math.atan2(-dz, dx); scene.add(m);
  for (let i = 0; i < 3; i++) {                                         // hazard chevrons up the slope
    const c = mesh(boxGeo(0.5, 0.04, W * 0.8), 0x1d2433, false);
    const u = -L / 2 + L * (0.3 + i * 0.22); c.position.set(u, H * (u + L / 2) / L + 0.03, 0); c.rotation.z = Math.atan2(H, L); m.add(c);
  }
  const stripe = mesh(boxGeo(0.3, 0.05, W), 0xffffff); stripe.position.set(L / 2 - 0.2, H + 0.02, 0); m.add(stripe);
  ramps.push({ x, z, dx, dz, L, H, W, y0 });
}
// lot-space helper: ramp at (lx, lz) in a lot, pointing (dx, dz)
const lotRamp = (cx, cz, lx, lz, dx, dz, s = 1) => addRamp(cx + s * lx, cz + s * lz, s * dx, s * dz);

// Lot floor: a 1.5 m sidewalk ring + the inner area, all with their top exactly at SLAB_H (0.3) and no overlapping faces,
// so models placed at y = 0.3 sit flush and nothing flickers.
function lotFloor(cx, cz, innerColor, border = 0xc9ccd3, sandy = false) {
  const add = (x, z, w, d, color) => {
    const m = sandy ? new THREE.Mesh(boxGeo(w, 0.3, d), new THREE.MeshLambertMaterial({ color, map: sandTexture(Math.max(1, Math.round(Math.max(w, d) / 6))) }))
      : mesh(boxGeo(w, 0.3, d), color, false);
    m.receiveShadow = true; m.position.set(cx + x, 0.15, cz + z); scene.add(m);
  };
  add(0, 0, 33, 33, innerColor);
  add(0, 17.25, 36, 1.5, border); add(0, -17.25, 36, 1.5, border);
  add(17.25, 0, 1.5, 33, border); add(-17.25, 0, 1.5, 33, border);
}
function buildLot(di, cx, cz) {
  const D = DISTRICTS[di];
  const gl = GAS_LOTS.find(g => g[0] === cx && g[1] === cz);
  addStaticBox(cx, 0.15, cz, 18, 0.15, 18);
  const lot = { cx, cz, di, type: 'house' };
  lots.set(`${cx},${cz}`, lot);
  const rl = REST_LOTS.find(r => r[1] === cx && r[2] === cz);
  const desert = D.style === 'desert';
  const inner = (color) => lotFloor(cx, cz, desert && color !== 0xe8dcc4 ? 0xe3b77a : color, desert ? 0xc99a62 : 0xc9ccd3, desert);   // textured sand + sandstone kerbs

  if (cx === HOME_LOT[0] && cz === HOME_LOT[1]) { inner(0x8fd46a); buildHome(lot); return; }
  if (gl) { buildGas(lot, gl[2]); buildLotSurface(cx, cz, 0x9ea3ab); return; }   // ramps are part of the lot surface

  if (rl) {
    lot.type = 'restaurant';
    const [emoji, name, color] = FOODS[restaurants.length % FOODS.length];
    inner(0xe8dcc4);
    // walk-in shop: four walls with a doorway, a counter inside, roof hides when you walk in
    const x0 = cx - 13, x1 = cx + 13, zb = cz - 14, zf = cz + 8, H = 7, WC = desert ? 0xf0cf9a : 0xfff1e0;
    const useM = !!(MODELS.Restaurant && MODELS.RestaurantRoof);
    solidOnly = useM;
    addBuilding(cx, zb + 0.3, 26, 0.6, H, WC);
    addBuilding(x0 + 0.3, (zb + zf) / 2, 0.6, zf - zb, H, WC);
    addBuilding(x1 - 0.3, (zb + zf) / 2, 0.6, zf - zb, H, WC);
    addBuilding(cx - 8, zf - 0.3, 10, 0.6, H, WC);
    addBuilding(cx + 8, zf - 0.3, 10, 0.6, H, WC);
    addBuilding(cx, zf - 0.3, 6, 0.6, H - 4, WC, null, 4.3);
    regWall(cx, zf - 0.3, 6, 0.6, 0.3, 4.3, true);                          // doorway: walk in, don't ride in
    addBuilding(cx, cz - 2, 12, 1.2, 1.1, color);                          // counter
    for (let i = 0; i < 3; i++) addBuilding(cx - 9 + i * 2, zb + 1.5, 1.6, 1.6, 2 + i * 0.4, 0xb0b7c3); // ovens/shelves
    solidOnly = false;
    const menu = makeLabel(`${emoji} MENU`, { scale: 1.6, bg: '#1d2433' }); menu.position.set(cx, 4.5, zb + 0.8); scene.add(menu);
    const sideMeshes = [];
    if (useM) {
      solidOnly = true;
      for (const s of [-1, 1]) addBuilding(cx + s * 7, cz + 3, 1.5, 1.5, 1.0, 0);   // café tables inside
      addBuilding(cx + 10.8, zb + 1.2, 1.8, 1.0, 2.6, 0);                        // drinks fridge
      solidOnly = false;
      placeModel('Restaurant', cx, 0.3, cz, 0, { Wall: WC, Accent: color });
      for (const s of [-1, 1]) {
        solidProp(cx + s * 9, cz + 13, 3.2, 3.2, 1.1, 0.3);              // outdoor table + chairs (+ umbrella pole)
        solidProp(cx + s * 4.3, cz + 9.2, 0.9, 0.9, 1.8, 0.3);           // potted plants by the door
      }
      sideMeshes.push(placeModel('RestaurantRoof', cx, 0.3, cz, 0, { Accent: color }, scene));
      for (let i = 0; i < 5; i++) placeModel('box', cx - 4 + i * 0.9, 1.78, cz - 2, rand(-0.2, 0.2), { BoxColor: pick(ORDER_COLORS) });
    } else {
      for (const wx of [-8, 8]) { const w = mesh(boxGeo(6, 2.4, 0.1), 0x9fd3ff); w.position.set(cx + wx, 2.8, zf + 0.02); scene.add(w); }
      const floor = mesh(boxGeo(25, 0.04, 21), 0xf4e1c1, false); floor.position.set(cx, 0.36, (zb + zf) / 2); scene.add(floor);
      const top = mesh(boxGeo(12.2, 0.12, 1.4), 0xffffff); top.position.set(cx, 1.47, cz - 2); scene.add(top);
      for (let i = 0; i < 5; i++) { const b = mesh(boxGeo(BOX_W, BOX_H, BOX_W), pick(ORDER_COLORS)); b.position.set(cx - 4 + i * 0.9, 1.78, cz - 2); scene.add(b); }
      const roof = mesh(boxGeo(27, 0.6, 23), 0xe9e2d6); roof.position.set(cx, H + 0.6, cz - 3); scene.add(roof);
      const roofTrim = mesh(boxGeo(27.4, 1.2, 23.4), color); roofTrim.position.set(cx, H + 1.2, cz - 3); scene.add(roofTrim);
      const awn = mesh(boxGeo(26, 0.4, 4), color); awn.position.set(cx, 5.5, cz + 9.5); awn.rotation.x = 0.25; scene.add(awn);
      for (const tx of [-9, 9]) { const t = mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.1, 10), 0xffffff); t.position.set(cx + tx, 1.1, cz + 13); scene.add(t); }
      sideMeshes.push(roof, roofTrim);
    }
    roofs.push({ x0, x1, z0: zb, z1: zf, meshes: [...sideMeshes, menu], keep: useM,
      lamps: [[cx, 5.2, cz + 1], [cx, 5.2, cz - 8]] });
    const chef = makeCustomer(false); chef.position.set(cx + 2, 0.3, cz - 4); scene.add(chef);
    const hat = mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.35, 8), 0xffffff); hat.position.y = 2.05; chef.add(hat);
    const sign = makeLabel(`${emoji} ${name}`, { scale: 2.6, bg: '#' + new THREE.Color(color).getHexString() });
    sign.position.set(cx, 11.5, cz + 6); scene.add(sign);
    const counter = { x: cx, z: cz + 0.4 };
    const cring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 24), new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.9 }));
    cring.rotation.x = -Math.PI / 2; cring.position.set(counter.x, 0.4, counter.z); scene.add(cring);
    const pickup = { x: cx, z: cz + 21.5 };
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.3, 32), new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(pickup.x, 0.07, pickup.z); scene.add(ring);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 40, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.FrontSide }));
    col.position.set(pickup.x, 20, pickup.z); scene.add(col);
    const lbl = makeLabel('', { scale: 1.3 }); lbl.position.set(pickup.x, 8.5, pickup.z); scene.add(lbl);
    const r = { lot, emoji, name, color, pickup, counter, cring, ring, col, lbl, di };
    restaurants.push(r);
    zones.push({ type: 'park', x: pickup.x, z: pickup.z, r: 4.6, mode: 'ride', title: `${emoji} ${name}`, hint: 'Park here, press [F] to hop off and walk inside to the counter', rest: r });
    zones.push({ type: 'counter', x: counter.x, z: counter.z, r: 2.2, mode: 'foot', title: `${emoji} Pickup counter`, rest: r });
    return;
  }

  if (desert) {
    // 🏜️ Dune Town lots: a sand park with a jump ramp, a western saloon, or four adobe houses, with cacti / rocks / palms
    inner(0xe2bd82);
    const r = Math.random();
    if (r < 0.22) {
      lot.type = 'park';
      lotRamp(cx, cz, -6, 12.5, 1, 0); lotRamp(cx, cz, 6, -12.5, -1, 0);     // two sand jumps facing each other
      propPos.palm.push([cx, 0.3, cz, rand(1, 1.2), rand(0, 6)]);
      for (let i = 0; i < 5; i++) { const a = rand(0, 6.28), d = rand(5, 9); propPos.cactus.push([cx + Math.cos(a) * d, 0.3, cz + Math.sin(a) * d, rand(0.8, 1.15), rand(0, 6)]); }
      for (let i = 0; i < 3; i++) propPos.rock.push([cx + rand(-10, 10), 0.3, cz + rand(-10, 10), rand(0.7, 1.2), rand(0, 6)]);
    } else if (r < 0.45 && MODELS.Saloon) {
      const c = pick([0xb07845, 0x9c6644, 0xc08552]);
      solidOnly = true; addBuilding(cx, cz - 1, 26, 14, 10, c); addBuilding(cx, cz + 6.5, 27, 0.6, 10.5, c); solidOnly = false;
      placeModel('Saloon', cx, 0.3, cz - 1, 0, { Wall: c, Accent: pick([0xe63946, 0x2a9d8f, 0xe9c46a]) });
      for (const s of [-1, 1]) { solidProp(cx + s * 7.5, cz + 10.2, 4.2, 0.4, 1.1, 0.3); solidProp(cx + s * 11.5, cz + 9.9, 1.1, 1.1, 1.1, 0.3); }   // hitching rails, barrels
      for (let i = 0; i < 9; i++) if (i !== 4) solidProp(cx - 13 + i * 3.25, cz + 8.8, 0.35, 0.35, 3.6, 0.3);   // porch posts (door gap in the middle)
      propPos.cactus.push([cx + pick([-15, 15]), 0.3, cz + rand(-12, 0), rand(0.8, 1.1), rand(0, 6)]);
    } else {
      const walls = [0xe0b07a, 0xd99a6c, 0xedc9a0, 0xc97c5d, 0xf2d6a8];
      const accents = [0x2a9d8f, 0x3a86ff, 0xe63946, 0x1d7874, 0xf4a261];
      for (const [ox, oz] of [[-8.5, -8.5], [8.5, -8.5], [-8.5, 8.5], [8.5, 8.5]]) {
        if (MODELS.AdobeA) {
          const [name, h] = pick([['AdobeA', 4.6], ['AdobeB', 6.8], ['AdobeC', 6.3]]);
          solidOnly = true; addBuilding(cx + ox, cz + oz, 10, 10, h, 0); solidOnly = false;
          placeModel(name, cx + ox, 0.3, cz + oz, oz > 0 ? 0 : Math.PI, { Wall: pick(walls), Accent: pick(accents) });
          if (name === 'AdobeC') for (const s of [-1, 1]) solidProp(cx + ox + Math.sign(oz) * s * 2.3, cz + oz + Math.sign(oz) * 6.6, 0.6, 0.6, 3, 0.3);   // porch pillars
          propPos.cactus.push([cx + ox + Math.sign(ox) * 6.5, 0.3, cz + oz - Math.sign(oz) * 2, rand(0.7, 1.0), rand(0, 6)]);
        } else addBuilding(cx + ox, cz + oz, 10, 10, 4.5, pick(walls));
      }
      if (Math.random() < 0.5) lotRamp(cx, cz, 0, 11.5, 0, -1);
      else propPos.palm.push([cx, 0.3, cz, rand(0.9, 1.2), rand(0, 6)]);
    }
    return;
  }
  if (D.style === 'city') {
    if (Math.random() < 0.18) { // park
      inner(0x74b95c); lot.type = 'park';
      for (let i = 0; i < 7; i++) {
        const a = rand(0, Math.PI * 2), d = rand(9, 14.5);
        treePos.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, rand(0.9, 1.4)]);
      }
      addStaticBox(cx, 0.8, cz, 3, 0.5, 3); regWall(cx, cz, 6, 6, 0.3, 1.3);
      lotRamp(cx, cz, -6, 12.5, 1, 0);                                   // jump ramp along the plaza's edge
      if (MODELS.Fountain) {
        placeModel('Fountain', cx, 0.3, cz);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          propPos.bench.push([cx + dx * 6, 0.3, cz + dz * 6, 1, Math.atan2(-dx, -dz)]);
          propPos.bush.push([cx + dx * 6 + dz * 2, 0.3, cz + dz * 6 + dx * 2, rand(0.8, 1.1), rand(0, 6)]);
        }
      } else {
        const f = mesh(new THREE.CylinderGeometry(3, 3.4, 1, 10), 0xd0d4dc); f.position.set(cx, 0.8, cz); scene.add(f);
        const w = mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.1, 10), 0x58a6e8); w.position.set(cx, 1.3, cz); scene.add(w);
      }
    } else {
      inner(0xb9bcc4);
      const colors = [0xf4f1de, 0xe07a5f, 0x81b29a, 0xf2cc8f, 0x8ecae6, 0xcdb4db, 0xffafcc];
      const tower = (x, z, w, variants, hMin, hMax) => {
        const c = pick(colors);
        if (MODELS[variants[0][0]]) {
          const [name, h] = pick(variants);
          solidOnly = true; addBuilding(x, z, w, w, h, c); solidOnly = false;
          placeModel(name, x, 0.3, z, randi(0, 3) * Math.PI / 2, { Wall: c });
        } else { const h = rand(hMin, hMax); addBuilding(x, z, w, w, h, c, towerMaterials(c, w, h)); }
      };
      if (Math.random() < 0.5) tower(cx, cz, 28, [['TowerL18', 18], ['TowerL26', 26], ['TowerL34', 34]], 14, 34);
      else for (const [ox, oz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) tower(cx + ox, cz + oz, 13, [['TowerS9', 9], ['TowerS13', 13], ['TowerS17', 17], ['TowerS20', 20]], 8, 20);
      if (Math.random() < 0.6) propPos.hydrant.push([cx + pick([-16.5, 16.5]), 0.3, cz + rand(-10, 10), 1, rand(0, 6)]);
    }
  } else if (D.style === 'burbs') {
    inner(0x8fd46a);
    const colors = [0xfff3b0, 0xe09f3e, 0xffcad4, 0xb8e0d2, 0xd6eadf, 0xf6bd60];
    const roofCols = [0xc1121f, 0x6d597a, 0x386641, 0x8d5524, 0x3d5a80];
    for (const [ox, oz] of [[-8.5, -8.5], [8.5, -8.5], [-8.5, 8.5], [8.5, 8.5]]) {
      if (MODELS.HouseA) {
        const [name, h] = pick([['HouseA', 5], ['HouseB', 4.6], ['HouseC', 6.5]]);
        solidOnly = true; addBuilding(cx + ox, cz + oz, 10, 10, h, 0); solidOnly = false;
        placeModel(name, cx + ox, 0.3, cz + oz, oz > 0 ? 0 : Math.PI, { Wall: pick(colors), Roof: pick(roofCols) });
        const f = Math.sign(oz);   // the house faces the road on its side of the lot
        solidProp(cx + ox + f * 3.8, cz + oz + f * 7.2, 0.6, 0.8, 1.5, 0.3);                     // mailbox
        if (name === 'HouseB') for (const px of [-1.5, 1.5]) solidProp(cx + ox + f * px, cz + oz + f * 6.3, 0.3, 0.3, 3, 0.3); // porch posts
        propPos.bush.push([cx + ox + Math.sign(ox) * 6.5, 0.3, cz + oz - Math.sign(oz) * 2, rand(0.8, 1.2), rand(0, 6)]);
      } else {
        const h = rand(4.5, 6.5);
        addBuilding(cx + ox, cz + oz, 10, 10, h, pick(colors));
        addRoof(cx + ox, cz + oz, 10, rand(3, 4.5), h + 0.3, pick(roofCols));
        const door = mesh(boxGeo(1.6, 2.6, 0.2), 0x6b4226); door.position.set(cx + ox, 1.6, cz + oz + Math.sign(oz) * 5.05); scene.add(door);
      }
    }
    if (Math.random() < 0.5) lotRamp(cx, cz, 0, 11.5, 0, -1);           // garden jump between the houses
    else treePos.push([cx, cz, 1.2]);
  } else {
    inner(0x9ea3ab);
    if (Math.random() < 0.5) {
      const c = pick([0x6c757d, 0x9d0208, 0x386fa4, 0x5f0f40]);
      solidOnly = !!MODELS.Warehouse;
      addBuilding(cx, cz, 30, 18, 9, c);
      solidOnly = false;
      if (MODELS.Warehouse) placeModel('Warehouse', cx, 0.3, cz, pick([0, Math.PI]), { Wall: c, Roof: darken(c, 0.7) });
      else {
        const roof = mesh(new THREE.CylinderGeometry(9, 9, 30, 8, 1, false, 0, Math.PI), new THREE.Color(c).multiplyScalar(0.8).getHex());
        roof.rotation.z = Math.PI / 2; roof.rotation.y = 0; roof.position.set(cx, 9.3, cz); roof.scale.set(1, 1, 0.35); scene.add(roof);
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const ox = -10 + (i % 3) * 10, oz = i < 3 ? -6 : 6, n = randi(1, 3);
        for (let k = 0; k < n; k++) {
          const c = pick([0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xffb703]);
          solidOnly = !!MODELS.Container;
          addBuilding(cx + ox, cz + oz, 8, 3, 2.8, c, null, 0.3 + k * 2.9);
          solidOnly = false;
          if (MODELS.Container) placeModel('Container', cx + ox, 0.3 + k * 2.9, cz + oz, pick([0, Math.PI]), { Wall: c });
        }
      }
    }
  }
}
