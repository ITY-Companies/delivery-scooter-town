// Icon Studio — renders the Delivery Scooter Town app icon with Three.js (toon shading + ink outlines)
// Open http://localhost:8123/tools/icon-studio.html, then "Save PNG" (needs tools/save_server.py running).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SIZE = 2048;
const INK = 0x1d2433;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();

// ---------- materials ----------
const ramp = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const cache = new Map();
const toon = (color, extra) => {
  const k = color + JSON.stringify(extra || {});
  if (!cache.has(k)) cache.set(k, new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra }));
  return cache.get(k);
};
const glow = (color) => new THREE.MeshBasicMaterial({ color });
const outlineMat = (t) => new THREE.ShaderMaterial({
  uniforms: { t: { value: t }, c: { value: new THREE.Color(INK) } },
  vertexShader: 'uniform float t; void main(){ vec3 p = position + normal * t; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
  fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.0); }',
  side: THREE.BackSide,
});
const OUTLINE = outlineMat(0.022), OUTLINE_THIN = outlineMat(0.012);

// ---------- helpers ----------
const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
const sph = (r, ws = 32, hs = 20, ...rest) => new THREE.SphereGeometry(r, ws, hs, ...rest);
const cyl = (rt, rb, h, s = 28) => new THREE.CylinderGeometry(rt, rb, h, s);
function add(parent, geo, mat, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], outline = OUTLINE, shadow = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
  m.castShadow = shadow; m.receiveShadow = true;
  if (outline) m.add(new THREE.Mesh(geo, outline));
  parent.add(m); return m;
}
// capsule limb between two points
function limb(parent, a, b, rad, mat, outline = OUTLINE) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), len = dir.length();
  const m = add(parent, new THREE.CapsuleGeometry(rad, len, 8, 16), mat, { outline });
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}
function emojiTex(emoji, bg) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill();
  g.lineWidth = 14; g.strokeStyle = '#1d2433'; g.stroke();
  g.font = '150px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 128, 140);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// =====================================================================
//  MODEL (local: +z forward, +y up). Built inside `pivot` so we can pop a wheelie.
// =====================================================================
const hero = new THREE.Group(); scene.add(hero);
const pivot = new THREE.Group(); hero.add(pivot);         // rotates around the rear tyre contact point
const W = new THREE.Group(); pivot.add(W);
pivot.position.set(0, 0, -0.72); W.position.set(0, 0, 0.72);

const RED = 0xff4757, RED_D = 0xd8364a, CREAM = 0xfff1db, DARK = 0x2b2d42, CHROME = 0xe3e8f0;

// wheels
for (const z of [0.72, -0.72]) {
  const g = new THREE.Group(); g.position.set(0, 0.34, z); W.add(g);
  add(g, new THREE.TorusGeometry(0.25, 0.1, 16, 40), toon(0x23252f), { r: [0, Math.PI / 2, 0] });
  add(g, cyl(0.19, 0.19, 0.16), toon(CHROME), { r: [0, 0, Math.PI / 2], outline: OUTLINE_THIN });
  add(g, cyl(0.08, 0.08, 0.2, 16), toon(RED), { r: [0, 0, Math.PI / 2], outline: OUTLINE_THIN });
}
// body
add(W, sph(1), toon(RED), { p: [0, 0.7, -0.4], s: [0.47, 0.42, 0.68] });
add(W, rbox(0.48, 0.13, 1.0, 0.05), toon(RED_D), { p: [0, 0.42, 0.12] });
add(W, rbox(0.6, 0.95, 0.16, 0.08), toon(RED), { p: [0, 0.86, 0.58], r: [-0.22, 0, 0] });
add(W, rbox(0.5, 0.12, 0.17, 0.04), toon(CREAM), { p: [0, 1.02, 0.62], r: [-0.22, 0, 0], outline: null });
add(W, sph(1), toon(RED), { p: [0, 0.74, 0.74], s: [0.2, 0.1, 0.3] });
add(W, cyl(0.06, 0.06, 0.62, 16), toon(CHROME), { p: [0, 1.36, 0.72], r: [-0.22, 0, 0], outline: OUTLINE_THIN });
add(W, new THREE.CapsuleGeometry(0.05, 0.82, 6, 12), toon(DARK), { p: [0, 1.66, 0.64], r: [0, 0, Math.PI / 2] });
add(W, sph(0.15), toon(RED), { p: [0, 1.44, 0.82] });
add(W, sph(0.105), glow(0xfff6b0), { p: [0, 1.44, 0.93], outline: OUTLINE_THIN });
add(W, rbox(0.44, 0.15, 0.78, 0.07), toon(DARK), { p: [0, 1.12, -0.34] });
add(W, rbox(0.86, 0.06, 0.86, 0.02), toon(DARK), { p: [0, 1.17, -1.0] });
for (const x of [-0.34, 0.34]) add(W, cyl(0.03, 0.03, 0.45, 8), toon(DARK), { p: [x, 0.95, -1.0], outline: OUTLINE_THIN });
add(W, rbox(0.22, 0.1, 0.06, 0.02), glow(0xff3344), { p: [0, 0.85, -1.08], outline: OUTLINE_THIN });

// ---------- rider (chunky + expressive) ----------
const R = new THREE.Group(); R.position.set(0, 1.18, -0.28); W.add(R);
const SKIN = 0xf8c08a, JACKET = 0xffc23d, PANTS = 0x2f4b7c;
add(R, rbox(0.44, 0.24, 0.38, 0.1), toon(PANTS), { p: [0, 0.08, 0] });
for (const x of [-0.15, 0.15]) {
  limb(R, [x, 0.1, 0.02], [x * 1.08, 0.08, 0.46], 0.1, toon(PANTS));            // thigh
  limb(R, [x * 1.08, 0.08, 0.46], [x * 1.08, -0.62, 0.6], 0.09, toon(PANTS));   // shin
  add(R, rbox(0.2, 0.15, 0.34, 0.07), toon(0xffffff), { p: [x * 1.08, -0.72, 0.68] });
  add(R, rbox(0.21, 0.05, 0.35, 0.02), toon(RED), { p: [x * 1.08, -0.8, 0.68], outline: null });
}
add(R, rbox(0.58, 0.64, 0.42, 0.16), toon(JACKET), { p: [0, 0.5, 0.06], r: [0.28, 0, 0] });
add(R, rbox(0.08, 0.5, 0.05, 0.02), toon(0xff8c1a), { p: [0, 0.5, 0.28], r: [0.28, 0, 0], outline: null });   // zip stripe
add(R, rbox(0.5, 0.52, 0.26, 0.1), toon(0x18b6a6), { p: [0, 0.56, -0.24], r: [0.28, 0, 0] });                 // delivery backpack
add(R, rbox(0.3, 0.12, 0.05, 0.03), toon(0xffffff), { p: [0, 0.62, -0.38], r: [0.28, 0, 0], outline: null });
for (const s of [-1, 1]) {
  const sh = [s * 0.32, 0.72, 0.14], el = [s * 0.42, 0.52, 0.5], hand = [s * 0.4, 0.48, 0.92];
  limb(R, sh, el, 0.085, toon(JACKET));
  limb(R, el, hand, 0.075, toon(JACKET));
  add(R, sph(0.09), toon(SKIN), { p: hand });
}
// head
const H = new THREE.Group(); H.position.set(0, 1.12, 0.22); H.rotation.set(-0.08, -0.32, 0.06); R.add(H);   // glancing back at the boxes
add(H, sph(0.34), toon(SKIN));
const helmet = add(H, sph(0.385, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), toon(0xff8c1a), { r: [-0.42, 0, 0] });
add(H, sph(0.392, 40, 24, -0.12, 0.24, 0, Math.PI * 0.5), toon(0xffffff), { r: [-0.42, 0, 0], outline: null });          // racing stripe
add(H, rbox(0.62, 0.07, 0.12, 0.03), toon(0x2b2d42), { p: [0, 0.22, 0.28], r: [-0.35, 0, 0] });                         // goggle strap
for (const s2 of [-1, 1]) {
  add(H, cyl(0.085, 0.085, 0.07, 24), toon(0x2b2d42), { p: [s2 * 0.12, 0.24, 0.31], r: [Math.PI / 2 - 0.35, 0, 0] });
  add(H, cyl(0.062, 0.062, 0.08, 24), toon(0x9feaff), { p: [s2 * 0.12, 0.245, 0.315], r: [Math.PI / 2 - 0.35, 0, 0], outline: null });
}
// face (+z)
for (const s of [-1, 1]) {
  add(H, sph(0.1), toon(0xffffff), { p: [s * 0.12, 0.04, 0.27], s: [1, 1.18, 0.55], outline: OUTLINE_THIN });
  add(H, sph(0.055), glow(0x1d2433), { p: [s * 0.12 + 0.028, 0.07, 0.315], outline: null });
  add(H, sph(0.02), glow(0xffffff), { p: [s * 0.12 + 0.045, 0.095, 0.34], outline: null });
  add(H, new THREE.CapsuleGeometry(0.018, 0.1, 4, 8), glow(0x1d2433), { p: [s * 0.13, 0.2, 0.3], r: [0, 0, Math.PI / 2 + s * 0.45], outline: null }); // worried brows
  add(H, sph(0.06), toon(0xff8fa3, { transparent: true, opacity: 0.7 }), { p: [s * 0.22, -0.08, 0.24], s: [1, 0.6, 0.4], outline: null });
}
add(H, sph(0.045), toon(0xf0a56c), { p: [0, -0.04, 0.33], outline: null });
add(H, sph(0.08), glow(0x5a1f2b), { p: [0.01, -0.16, 0.29], s: [1, 1.2, 0.5], outline: OUTLINE_THIN });       // "uh-oh" mouth
add(H, sph(0.045), toon(0xff6b81), { p: [0.01, -0.19, 0.31], s: [1, 0.6, 0.5], outline: null });

// ---------- the wobbly stack ----------
const BOX = [0.78, 0.46, 0.78];
const stackBase = new THREE.Group(); stackBase.position.set(0, 1.2, -1.0); W.add(stackBase);
const stickers = [['🍕', '#ffe08a'], ['🍔', '#ffd6e0'], ['🍜', '#d7f5ff'], ['🌮', '#e8ffd6'], ['🍩', '#fff']];
function makeBox(color, sticker) {
  const g = new THREE.Group();
  add(g, rbox(...BOX, 0.05), toon(color), { p: [0, BOX[1] / 2, 0] });
  add(g, rbox(0.2, BOX[1] + 0.012, BOX[2] + 0.012, 0.02), toon(0xffffff), { p: [0, BOX[1] / 2, 0], outline: null });
  if (sticker) {
    const s = new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), new THREE.MeshBasicMaterial({ map: emojiTex(...sticker), transparent: true }));
    s.position.set(-BOX[0] / 2 - 0.006, BOX[1] / 2, 0.18); s.rotation.y = -Math.PI / 2; g.add(s);
  }
  return g;
}
const colors = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xc77dff];
let parent = stackBase;
colors.forEach((c, i) => {
  const b = makeBox(c, stickers[i]);
  if (i > 0) b.position.y = BOX[1];
  b.position.x = [0, 0.05, -0.04, 0.07, -0.02][i]; b.position.z = [0, -0.03, 0.04, -0.05, 0][i];
  b.rotation.set(-0.06 - i * 0.025, [0.05, -0.12, 0.1, -0.08, 0.15][i], 0.045 + i * 0.02);
  parent.add(b); parent = b;
});
// flying box + coins + dust
const fly = makeBox(0xff9f1c, ['🍟', '#fff3c4']); scene.add(fly);
const coins = [];
for (let i = 0; i < 3; i++) {
  const c = new THREE.Group(); scene.add(c); coins.push(c);
  add(c, cyl(0.2, 0.2, 0.06, 32), toon(0xffd23f, { emissive: 0x7a4a00, emissiveIntensity: 0.25 }), { r: [Math.PI / 2, 0, 0] });
  add(c, cyl(0.12, 0.12, 0.07, 24), toon(0xffe98a), { r: [Math.PI / 2, 0, 0], outline: null });
}
const dust = [];
for (let i = 0; i < 6; i++) dust.push(add(scene, new THREE.IcosahedronGeometry(1, 1), toon(0xfff6ea), { outline: OUTLINE_THIN }));

// ground shadow catcher
const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.28 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xe6f6ff, 0x6a5a80, 0.95));
const key = new THREE.DirectionalLight(0xfff0dc, 2.35); key.position.set(5, 9, 7); key.castShadow = true;
key.shadow.mapSize.set(4096, 4096); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -3, near: 1, far: 30 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
scene.add(key);
const rim = new THREE.DirectionalLight(0x9feaff, 1.9); rim.position.set(-6, 4, -5); scene.add(rim);
const fill = new THREE.DirectionalLight(0xffd7f0, 0.35); fill.position.set(-2, 1, 6); scene.add(fill);

// ---------- pose + camera (tweakable) ----------
const P = {
  heroYaw: Math.PI / 2 - 0.42, wheelie: 0.24, bank: 0.06,
  cam: [3.4, 2.5, 8.9], look: [-0.5, 2.2, 0], fov: 31.5,
  fly: [-0.95, 4.0, 0.35], flyRot: [0.6, 0.5, -0.7],
  stars: [[1480, 640, 54, '#ffffff'], [1790, 960, 38, '#fff6b0'], [250, 520, 46, '#fff6b0']],
  arcs: [],
};
const camera = new THREE.PerspectiveCamera(P.fov, 1, 0.1, 100);
function pose() {
  hero.rotation.y = P.heroYaw;
  pivot.rotation.set(-P.wheelie, 0, P.bank);
  camera.fov = P.fov; camera.position.set(...P.cam); camera.lookAt(...P.look); camera.updateProjectionMatrix();
  fly.position.set(...P.fly); fly.rotation.set(...P.flyRot);
  [[0.55, 4.25, 0.5, 0.4], [1.45, 3.55, 0.3, -0.5], [-2.15, 3.1, 0.9, 1.1]].forEach(([x, y, z, r], i) => { coins[i].position.set(x, y, z); coins[i].rotation.set(0.3, r, 0.5); });
  [[-1.2, 0.2, -0.3, 0.26], [-1.65, 0.38, -0.55, 0.21], [-1.1, 0.12, 0.15, 0.17], [-2.05, 0.6, -0.65, 0.15], [-1.5, 0.12, 0.35, 0.13], [-2.4, 0.85, -0.8, 0.1]]
    .forEach(([x, y, z, s], i) => { dust[i].position.set(x, y, z); dust[i].scale.setScalar(s); dust[i].rotation.set(i, i * 2, i * 3); });
}

// ---------- 2D layers ----------
const out = document.getElementById('out'), ctx = out.getContext('2d');
function background(g) {
  const S = SIZE;
  const bg = g.createRadialGradient(S * 0.55, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.78);
  bg.addColorStop(0, '#8be9ff'); bg.addColorStop(0.45, '#2fa3f5'); bg.addColorStop(1, '#173fb3');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.save(); g.translate(S * 0.55, S * 0.46);
  for (let i = 0; i < 24; i++) {
    g.rotate(Math.PI * 2 / 24); g.fillStyle = 'rgba(255,255,255,0.075)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 1.2, -S * 0.11); g.lineTo(S * 1.2, S * 0.11); g.closePath(); g.fill(); g.rotate(Math.PI * 2 / 24);
  }
  g.restore();
  const halo = g.createRadialGradient(S * 0.55, S * 0.5, 0, S * 0.55, S * 0.5, S * 0.42);
  halo.addColorStop(0, 'rgba(255,255,255,0.45)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, S, S);
  // speed lines (behind the rider)
  g.lineCap = 'round';
  for (const [x, y, len, w, a] of [[260, 1230, 330, 34, 0.9], [160, 1380, 440, 40, 0.95], [300, 1530, 300, 30, 0.85], [300, 1080, 220, 24, 0.6], [380, 1680, 200, 22, 0.55]]) {
    g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
  }
  // soft vignette
  const v = g.createRadialGradient(S / 2, S / 2, S * 0.45, S / 2, S / 2, S * 0.75);
  v.addColorStop(0, 'rgba(8,20,70,0)'); v.addColorStop(1, 'rgba(8,20,70,0.45)');
  g.fillStyle = v; g.fillRect(0, 0, S, S);
}
function star(g, x, y, r, color) {
  g.save(); g.translate(x, y); g.fillStyle = color; g.strokeStyle = '#1d2433'; g.lineWidth = r * 0.16; g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.32 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  g.closePath(); g.stroke(); g.fill(); g.restore();
}
function overlay(g) {
  for (const [x, y, r, c] of P.stars) star(g, x, y, r, c);
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 22; g.lineCap = 'round';
  for (const [x, y, r, a0, a1] of P.arcs) { g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke(); }
}

function render() {
  pose();
  renderer.render(scene, camera);
  ctx.clearRect(0, 0, SIZE, SIZE);
  background(ctx);
  ctx.drawImage(renderer.domElement, 0, 0);
  overlay(ctx);
  // small previews (how it reads on a home screen)
  const small = document.getElementById('small'); small.innerHTML = '';
  for (const [px, round] of [[180, false], [120, false], [87, false], [48, false], [96, true]]) {
    const c = document.createElement('canvas'); c.width = c.height = px; if (round) c.className = 'round';
    c.getContext('2d').drawImage(out, 0, 0, px, px); small.appendChild(c);
  }
}

document.getElementById('save').onclick = async () => {
  const st = document.getElementById('status');
  try {
    await fetch('http://127.0.0.1:8124/save', { method: 'POST', mode: 'no-cors', body: out.toDataURL('image/png') });
    st.textContent = 'Saved tools/icon-render.png';
  } catch (e) { st.textContent = 'Save server not running: ' + e.message; }
};

await document.fonts.ready;
render();
window.studio = { P, render, scene, camera };
