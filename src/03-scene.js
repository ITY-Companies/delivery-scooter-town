'use strict';
// ---------- phone or PC? (?touch=1 forces the phone controls, ?touch=0 the keyboard ones) ----------
// Phones and tablets (a finger is the main pointer) get the touch buttons; a PC with a mouse gets keyboard controls,
// no on-screen buttons and keyboard instructions. A touchscreen laptop counts as a PC (its main pointer is the mouse).
const touchParam = new URLSearchParams(location.search).get('touch');
const isPhoneLike = () => matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));   // iPads that say they're a Mac
const TOUCH = touchParam === '1' || (touchParam !== '0' && isPhoneLike());
const TAP = TOUCH ? 'Tap' : 'Click';                                    // instructions say tap on phones, click on PC
document.body.classList.toggle('touch', TOUCH);
if (TOUCH) document.getElementById('shopBtn').textContent = '🛒 Shop';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: !TOUCH || devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.5 : 2));
// ---------- always a landscape PHONE screen ----------
// Everything lives in #app, which is always laid out as a landscape phone: APP_H (390) units tall and between 16:9 and
// 19.5:9 wide. It is then scaled to fill the real screen (bars at the edges if the shape doesn't match), and turned
// sideways when the screen is upright. So the game looks the same on a phone, a tablet and a big monitor.
const APP_H = 390, APP_MIN_ASPECT = 16 / 9, APP_MAX_ASPECT = 19.5 / 9;
const appEl = document.createElement('div'); appEl.id = 'app';
for (const n of [...document.body.children]) if (n.tagName !== 'SCRIPT') appEl.appendChild(n);
document.body.prepend(appEl);
let ROTATED = false, APP_W = 844, APP_SCALE = 1, APP_X = 0, APP_Y = 0;
const viewW = () => APP_W, viewH = () => APP_H;
// screen point -> point inside #app (undoes the scaling and the sideways turn)
const toApp = (cx, cy) => (ROTATED ? [(cy - APP_Y) / APP_SCALE, (APP_X + APP_H * APP_SCALE - cx) / APP_SCALE]
  : [(cx - APP_X) / APP_SCALE, (cy - APP_Y) / APP_SCALE]);
function applyOrientation() {
  ROTATED = innerHeight > innerWidth;
  document.body.classList.toggle('rotated', ROTATED);
  const long = ROTATED ? innerHeight : innerWidth, short = ROTATED ? innerWidth : innerHeight;   // the screen, as landscape
  APP_W = Math.round(APP_H * clamp(long / short, APP_MIN_ASPECT, APP_MAX_ASPECT));
  APP_SCALE = Math.min(long / APP_W, short / APP_H);
  const w = APP_W * APP_SCALE, h = APP_H * APP_SCALE;                     // size on screen (before turning)
  APP_X = ((ROTATED ? innerWidth - h : innerWidth - w) / 2);
  APP_Y = ((ROTATED ? innerHeight - w : innerHeight - h) / 2);
  Object.assign(appEl.style, {
    width: APP_W + 'px', height: APP_H + 'px', transformOrigin: '0 0',
    transform: ROTATED ? `translate(${APP_X + h}px, ${APP_Y}px) rotate(90deg) scale(${APP_SCALE})`
      : `translate(${APP_X}px, ${APP_Y}px) scale(${APP_SCALE})`,
  });
  document.body.classList.add('short', 'small');                         // (always phone-sized)
  renderer.setSize(APP_W, APP_H);
}
applyOrientation();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
appEl.prepend(renderer.domElement);

const scene = new THREE.Scene();
const SKY = new THREE.Color(0x9ad8ff), RAIN_SKY = new THREE.Color(0x6c7a8a);
scene.background = SKY.clone();
scene.fog = new THREE.Fog(SKY.clone(), 70, 230);
const hemi = new THREE.HemisphereLight(0xffffff, 0x5c7a4f, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const matCache = new Map();
function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }));
  return matCache.get(key);
}
function mesh(geo, color, shadow = true) {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color) : color);
  m.castShadow = shadow; m.receiveShadow = true; return m;
}
const boxGeo = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// ---------- Blender models (assets/models/*.glb) — the built-in shapes below are the fallback ----------
const MODELS = {};
const WHEEL_R = { scooter: 0.26, bike: 0.42, moto: 0.4, dirt: 0.42, truck: 0.42, buggy: 0.48, pickup: 0.55 };
// ride footprint for collisions: [front of the front tyre, back of the rack] from the ride's centre, and half its width
const RIDE_EXTENT = { scooter: [0.95, 1.12], bike: [1.2, 1.4], moto: [1.3, 1.42], dirt: [1.25, 1.3], truck: [2.25, 2.2], buggy: [1.95, 1.8], pickup: [2.6, 2.6] }, RIDE_HALF_W = 0.36;
const RIDE_HALF = { truck: 0.95, buggy: 0.95, pickup: 1.08 };             // 4-wheelers are wide
const KIT_FILES = ['city', 'burbs', 'harbor', 'restaurant', 'home', 'gas', 'stall', 'props', 'desert'];   // each top-level node is a model
// ---------- Dune Town terrain: the height grid from tools/blender/build_dunes.py (same triangles as the mesh) ----------
let DUNE = null;
// exact height + slope (dh/dx, dh/dz) on the terrain's triangles; null outside the terrain
function duneSample(x, z) {
  const D = DUNE; if (!D) return null;
  const fx = (x - D.x0) / D.step, fz = (z - D.z0) / D.step;
  if (fx < 0 || fz < 0 || fx >= D.nx - 1 || fz >= D.nz - 1) return null;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = D.nx, H = D.h;
  const h00 = H[j * n + i], h10 = H[j * n + i + 1], h01 = H[(j + 1) * n + i], h11 = H[(j + 1) * n + i + 1];
  // the cell's diagonal runs from (i, j) to (i+1, j+1), like Blender's triangles
  let h, gx, gz;
  if (u >= v) { gx = h10 - h00; gz = h11 - h10; } else { gx = h11 - h01; gz = h01 - h00; }
  h = h00 + u * gx + v * gz;
  return { h, gx: gx / D.step, gz: gz / D.step };
}
const duneH = (x, z) => { const s = duneSample(x, z); return s ? s.h : 0; };
// metres inside Dune Town's outline (bilinear over the grid; negative = outside)
function duneEdge(x, z) {
  const D = DUNE; if (!D || !D.e) return -999;
  const fx = clamp((x - D.x0) / D.step, 0, D.nx - 1.001), fz = clamp((z - D.z0) / D.step, 0, D.nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = D.nx, E = D.e;
  return (E[j * n + i] * (1 - u) + E[j * n + i + 1] * u) * (1 - v) + (E[(j + 1) * n + i] * (1 - u) + E[(j + 1) * n + i + 1] * u) * v;
}
// a point in a desert camp's own space (+z = the tent's front, facing town) -> world [x, z]
const campLocal = (c, lx, lz) => { const s = Math.sin(c.rot), co = Math.cos(c.rot); return [c.x + lx * co + lz * s, c.z - lx * s + lz * co]; };
const ALL_MODELS = ['scooter', 'bike', 'moto', 'dirt', 'truck', 'buggy', 'pickup', 'rider', 'box', 'car', 'dunes', ...KIT_FILES];
const _toLambert = new Map(), modelsDone = new Set();
// Loads the 3D models (all of them, or just `only`, e.g. the loading screen's rider + motorcycle first). Skips ones already loaded.
async function loadModels(only) {
  const loader = new GLTFLoader(), toLambert = _toLambert;
  if (!only && !DUNE) try {                                                // Dune Town terrain heights (built in Blender with the mesh)
    const j = await (await fetch(`assets/models/dune_height.json?v=${DST_VERSION}`)).json();
    DUNE = { ...j, h: Float32Array.from(j.h) };
  } catch (e) { console.warn('dune_height.json not loaded: the desert stays flat', e.message); }
  await Promise.all((only || ALL_MODELS).filter(n => !MODELS[n]).map(async n => {
    try {
      const gltf = await loader.loadAsync(`assets/models/${n}.glb?v=${DST_VERSION}`);
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        const src = o.material;
        if (!toLambert.has(src)) {
          const m = new THREE.MeshLambertMaterial({ color: src.color, emissive: src.emissive, emissiveIntensity: Math.min(1, src.emissiveIntensity ?? 1), vertexColors: !!src.vertexColors });
          m.name = src.name; toLambert.set(src, m);
          if (src.name === 'Ceiling') { m.color.setHex(0xfff3e0); m.emissive.setHex(0xb8ab98); m.emissiveIntensity = 1; }   // faces down: lit by lamps, not the grass
          if (src.name === 'Glass') { m.transparent = true; m.opacity = 0.32; m.depthWrite = false; }   // see the driver through the cab windows
        }
        o.material = toLambert.get(src);
      });
      MODELS[n] = gltf.scene;
      if (KIT_FILES.includes(n) || n === 'dunes') for (const c of gltf.scene.children) MODELS[c.name] = c;
    } catch (e) { console.warn(`model ${n}.glb not loaded, using built-in shape`, e.message); }
    modelsDone.add(n); loadModels.onEach?.(modelsDone.size / ALL_MODELS.length);   // loading bar
  }));
}
const recolorCache = new Map();
function cloneModel(name, recolor = {}) {
  const root = MODELS[name].clone(true);
  root.traverse(o => {
    if (!o.isMesh || recolor[o.material.name] === undefined) return;
    const key = o.material.name + ':' + recolor[o.material.name];
    if (!recolorCache.has(key)) { const m = o.material.clone(); m.color.setHex(recolor[o.material.name]); recolorCache.set(key, m); }
    o.material = recolorCache.get(key);
  });
  return root;
}
const darken = (hex, k = 0.78) => new THREE.Color(hex).multiplyScalar(k).getHex();

// Static town models are collected per lot, then merged by material (few draw calls, still frustum-culled per lot).
const lotBatches = new Map();
function placeModel(name, x, y, z, rotY = 0, recolor = {}, parent = null) {
  if (!MODELS[name]) return null;
  const m = cloneModel(name, recolor); m.position.set(x, y, z); m.rotation.y = rotY;
  if (parent) { parent.add(m); return m; }
  const k = `${Math.floor(x / 48) * 48 + 24},${Math.floor(z / 48) * 48 + 24}`;
  if (!lotBatches.has(k)) lotBatches.set(k, new THREE.Group());
  lotBatches.get(k).add(m);
  return m;
}
// Plain coloured materials (walls, trims, doors, roofs... every recolour is its own material) share one material per lot:
// their colour moves into the vertices, which Lambert multiplies in exactly like the material colour, so it looks the same
// with far fewer draw calls. Glowing (night windows, lamps), see-through and textured materials stay as they are.
const KEEP_MAT = new Set(['LampGlow', 'WindowLit', 'Window']), sharedMats = new Map();
function sharedMatFor(m) {
  if (!m.isMeshLambertMaterial || KEEP_MAT.has(m.name) || m.transparent || m.vertexColors || m.map || m.alphaTest) return null;
  const key = `${m.emissive.getHex()}|${m.emissiveIntensity}|${m.side}|${m.flatShading}`;
  if (!sharedMats.has(key)) {
    const s = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, side: m.side, flatShading: m.flatShading });
    s.name = 'TownShared'; sharedMats.set(key, s);
  }
  return sharedMats.get(key);
}
function bakeBatches() {
  for (const g of lotBatches.values()) {
    g.updateMatrixWorld(true);
    const byMat = new Map();
    g.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const a of Object.keys(geo.attributes)) if (a !== 'position' && a !== 'normal') geo.deleteAttribute(a);
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      let m = o.material;
      const shared = sharedMatFor(m);
      if (shared) {                                                       // bake the colour (linear, as the shader uses it) into the vertices
        const n = geo.attributes.position.count, c = new Float32Array(n * 3), { r, g: gg, b } = m.color;
        for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
        geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); m = shared;
      }
      if (!byMat.has(m)) byMat.set(m, []);
      byMat.get(m).push(geo);
    });
    for (const [m, geos] of byMat) {
      const merged = new THREE.Mesh(mergeGeometries(geos), m);
      merged.castShadow = merged.receiveShadow = true; scene.add(merged);
    }
  }
  lotBatches.clear();
}
// The flat ground pieces (roads, sidewalks, lot floors, potholes, far dunes...) are hundreds of separate meshes that never
// move and cast no shadow. Merge them per 48 m square by material: same look, a few draw calls instead of hundreds.
function bakeGround() {
  const chunks = new Map(), drop = [];
  for (const o of scene.children) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || o.castShadow || !o.visible) continue;
    const m = o.material;
    if (Array.isArray(m) || m.transparent || !m.isMeshLambertMaterial || m.name === 'TownShared') continue;
    o.updateMatrixWorld();
    const k = `${Math.floor(o.position.x / 48)},${Math.floor(o.position.z / 48)}`;
    if (!chunks.has(k)) chunks.set(k, new Map());
    const byMat = chunks.get(k); if (!byMat.has(m)) byMat.set(m, []);
    byMat.get(m).push(o);
  }
  for (const byMat of chunks.values()) for (const [m, list] of byMat) {
    if (list.length < 2) continue;
    const keep = m.map ? ['position', 'normal', 'uv'] : ['position', 'normal'];
    if (list.some(o => keep.some(a => !o.geometry.attributes[a]))) continue;   // odd one out: leave the lot alone
    const geos = list.map(o => {
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const a of Object.keys(geo.attributes)) if (!keep.includes(a)) geo.deleteAttribute(a);
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      return geo;
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), m);
    merged.receiveShadow = list.some(o => o.receiveShadow); merged.castShadow = false; merged.renderOrder = list[0].renderOrder;
    scene.add(merged); drop.push(...list);
  }
  for (const o of drop) o.removeFromParent();
}
// instanced props (trees, lamps, benches...): one InstancedMesh per material part
function instanceModel(name, list) {   // list: [x, y, z, scale, rotY]
  if (!MODELS[name] || !list.length) return false;
  const root = MODELS[name]; root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), o = new THREE.Object3D(), tmp = new THREE.Matrix4();
  root.traverse(part => {
    if (!part.isMesh) return;
    const local = inv.clone().multiply(part.matrixWorld);
    const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
    list.forEach(([x, y, z, s = 1, r = 0], i) => {
      o.position.set(x, y, z); o.rotation.set(0, r, 0); o.scale.setScalar(s); o.updateMatrix();
      im.setMatrixAt(i, tmp.multiplyMatrices(o.matrix, local));
    });
    im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; scene.add(im);
  });
  return true;
}

// ---------- physics ----------
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -22, 0) });
// Broadphase made for a town: ~1,600 walls that never move and only a handful of things that do (fallen boxes, ragdolls,
// wrecks, cars). A general sweep compared every wall with its neighbours every step (~80% of the physics time, even with
// nothing moving), so the walls go in a grid once and each step only checks the moving things against the cells they're in.
// Same pairs, same bounding-sphere test as before, so collisions behave exactly the same.
class TownBroadphase extends CANNON.Broadphase {
  constructor(w) {
    super(); this.cell = 8; this.grid = new Map(); this.wide = []; this.movers = []; this.changed = true; this.mark = 1;   // (cannon sets .dirty every step; .changed is ours)
    w.addEventListener('addBody', () => { this.changed = true; });
    w.addEventListener('removeBody', () => { this.changed = true; });
  }
  rebuild(w) {
    const C = this.cell; this.grid.clear(); this.wide.length = 0; this.movers.length = 0;
    for (const b of w.bodies) {
      if (b.type !== CANNON.Body.STATIC) { this.movers.push(b); continue; }
      b.updateAABB();
      const lo = b.aabb.lowerBound, hi = b.aabb.upperBound;
      const x0 = Math.floor(lo.x / C), x1 = Math.floor(hi.x / C), z0 = Math.floor(lo.z / C), z1 = Math.floor(hi.z / C);
      if (!Number.isFinite(x0 + x1 + z0 + z1) || (x1 - x0 + 1) * (z1 - z0 + 1) > 64) { this.wide.push(b); continue; }   // ground plane, dunes, long walls
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = x * 100003 + z; let cellList = this.grid.get(k);
        if (!cellList) this.grid.set(k, cellList = []);
        cellList.push(b);
      }
    }
    this.changed = false;
  }
  collisionPairs(w, p1, p2) {
    if (this.changed) this.rebuild(w);
    const M = this.movers, n = M.length, C = this.cell, DYN = CANNON.Body.DYNAMIC;
    for (let i = 0; i < n; i++) {
      const a = M[i];
      for (let j = i + 1; j < n; j++) if (this.needBroadphaseCollision(a, M[j])) this.intersectionTest(a, M[j], p1, p2);
      if (a.type !== DYN || a.sleepState === CANNON.Body.SLEEPING) continue;   // only awake moving things can touch a wall
      for (const s of this.wide) if (this.needBroadphaseCollision(a, s)) this.intersectionTest(a, s, p1, p2);
      if (a.aabbNeedsUpdate) a.updateAABB();
      const lo = a.aabb.lowerBound, hi = a.aabb.upperBound, mark = ++this.mark;
      const x0 = Math.floor(lo.x / C), x1 = Math.floor(hi.x / C), z0 = Math.floor(lo.z / C), z1 = Math.floor(hi.z / C);
      if (x1 - x0 > 8 || z1 - z0 > 8) { for (const cl of this.grid.values()) for (const s of cl) this.test(a, s, mark, p1, p2); continue; }
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const cl = this.grid.get(x * 100003 + z); if (cl) for (const s of cl) this.test(a, s, mark, p1, p2);
      }
    }
  }
  test(a, s, mark, p1, p2) {                                             // each wall once per moving body, even if it spans several cells
    if (s._bpMark === mark) return; s._bpMark = mark;
    if (this.needBroadphaseCollision(a, s)) this.intersectionTest(a, s, p1, p2);
  }
  aabbQuery(w, aabb, result = []) {                                      // (raycasts) everything whose box overlaps
    for (const b of w.bodies) { if (b.aabbNeedsUpdate) b.updateAABB(); if (b.aabb.overlaps(aabb)) result.push(b); }
    return result;
  }
}
world.broadphase = new TownBroadphase(world);
world.allowSleep = true;
world.defaultContactMaterial.friction = 0.45;
world.defaultContactMaterial.restitution = 0.15;
{
  const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), collisionFilterGroup: G_STATIC, collisionFilterMask: G_RAG | G_BOX | G_WRECK });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);
}
function addStaticBox(x, y, z, hx, hy, hz) {
  const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), position: new CANNON.Vec3(x, y, z),
    collisionFilterGroup: G_STATIC, collisionFilterMask: G_RAG | G_BOX | G_WRECK });
  world.addBody(b); return b;
}
const dynObjs = []; // {body, obj, offset?}
function trackDyn(body, obj) { dynObjs.push({ body, obj }); }
function untrackDyn(body) { const i = dynObjs.findIndex(d => d.body === body); if (i >= 0) dynObjs.splice(i, 1); world.removeBody(body); }

// ---------- labels ----------
function drawLabel(ctx, w, h, text, bg, fg) {
  ctx.clearRect(0, 0, w, h);
  ctx.font = `700 ${Math.floor(h * 0.55)}px Fredoka, system-ui, sans-serif`;
  const tw = Math.min(w - 8, ctx.measureText(text).width + h * 0.6);
  const x = (w - tw) / 2, r = h * 0.3;
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x, h * 0.08, tw, h * 0.84, r); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2 + 2);
}
function makeLabel(text, { w = 512, h = 96, scale = 1, bg = 'rgba(29,36,51,.85)', fg = '#fff' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); drawLabel(ctx, w, h, text, bg, fg);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set((w / h) * 1.4 * scale, 1.4 * scale, 1);
  s.userData = { ctx, tex, w, h, text, bg, fg };
  return s;
}
function setLabel(s, text, bg) {
  const u = s.userData; if (u.text === text && (!bg || u.bg === bg)) return;
  u.text = text; if (bg) u.bg = bg;
  drawLabel(u.ctx, u.w, u.h, text, u.bg, u.fg); u.tex.needsUpdate = true;
}
