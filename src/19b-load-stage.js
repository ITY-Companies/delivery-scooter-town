'use strict';
// =====================================================================
//  Loading screen stage: YOUR rider (helmet, suit, paint) on the game's motorcycle, riding down a street with a
//  wobbling box stack, while the rest of the town loads. boot.js loads the rider + motorcycle + box models first,
//  starts this, loads everything else, then stops it. Tap / click to bump the stack.
// =====================================================================
const LOAD_STAGE = { on: false };

function startLoadStage() {
  const S = LOAD_STAGE; if (S.on) return;
  const sc = new THREE.Scene();
  // sky: a soft vertical gradient (+ fog so the street fades into it)
  const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
  const g = sky.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#3f8fe8'); gr.addColorStop(0.55, '#8fd3ff'); gr.addColorStop(1, '#ffe7b0');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  sc.background = new THREE.CanvasTexture(sky); sc.background.colorSpace = THREE.SRGBColorSpace;
  sc.fog = new THREE.Fog(0xcdeaff, 22, 62);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x7aa860, 1.7));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(6, 12, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 }); sun.shadow.bias = -0.0008;
  sc.add(sun, sun.target);

  // the street (stands still) and the things that scroll past (wrap round from behind the camera to far ahead)
  const flat = (w, d, color, x, y, z) => { const m = mesh(new THREE.BoxGeometry(w, 0.1, d), color); m.position.set(x, y, z); m.castShadow = false; sc.add(m); return m; };
  flat(200, 200, 0x7ccf6a, 0, -0.06, 0);                                 // grass
  flat(8.4, 200, 0x4a4f5c, 0, -0.04, 0);                                 // road
  flat(2.4, 200, 0xc9ced8, 5.4, 0.06, 0); flat(2.4, 200, 0xc9ced8, -5.4, 0.06, 0);   // sidewalks
  const movers = [], SPAN = 96;
  const add = (o, z) => { o.position.z = z; sc.add(o); movers.push(o); return o; };
  for (let z = -SPAN / 2; z < SPAN / 2; z += 4) add(mesh(boxGeo(0.16, 0.02, 1.8), 0xffd23f, false), z).position.x = -1.6;   // lane dashes
  for (let z = -SPAN / 2; z < SPAN / 2; z += 12) {                       // street lamps
    const l = new THREE.Group(), pole = mesh(boxGeo(0.12, 3.2, 0.12), 0x3a3d5c); pole.position.y = 1.6;
    const arm = mesh(boxGeo(0.9, 0.08, 0.08), 0x3a3d5c); arm.position.set(-0.4, 3.15, 0);
    const lamp = mesh(boxGeo(0.34, 0.14, 0.24), 0xfff3b0); lamp.position.set(-0.8, 3.08, 0);
    l.add(pole, arm, lamp); l.position.x = 4.6; add(l, z);
  }
  for (let z = -SPAN / 2; z < SPAN / 2; z += 8) {                        // trees on the far side
    const t = new THREE.Group(), trunk = mesh(boxGeo(0.22, 1, 0.22), 0x8a5a2b); trunk.position.y = 0.5;
    const top = mesh(new THREE.ConeGeometry(0.9, 2.2, 7), 0x2a9d6f); top.position.y = 2;
    t.add(trunk, top); t.position.x = -5.6; add(t, z + 3);
  }
  const BLD = [0xf4a261, 0xe76f51, 0x7d8fb3, 0x2a9d8f, 0xffd6a5, 0x9b5de5, 0x5c6f91, 0xf6bd60];
  for (const side of [1, -1]) {                                          // shops + houses
    const row = [];
    let z = -SPAN / 2;
    for (let i = 0; z < SPAN / 2; i++) {
    const w = 4 + Math.random() * 3, h = 3 + Math.random() * 6, d = 4 + Math.random() * 2, b = new THREE.Group();
    const body = mesh(boxGeo(d, h, w), BLD[(i * 3 + (side > 0 ? 0 : 5)) % BLD.length]); body.position.y = h / 2;
    const roof = mesh(boxGeo(d + 0.3, 0.3, w + 0.3), 0x3a3d5c); roof.position.y = h + 0.15;
    b.add(body, roof);
    for (let wy = 1.4; wy < h - 0.8; wy += 1.6) for (let wz = -w / 2 + 0.9; wz < w / 2 - 0.5; wz += 1.3) {
      const win = mesh(boxGeo(0.06, 0.8, 0.7), 0xbfe3ff, false); win.position.set(-side * d / 2 - 0.02, wy, wz); b.add(win);
    }
    b.position.x = side * (8.5 + d / 2); row.push(add(b, z + w / 2)); z += w + 0.6 + Math.random() * 1.5;
    }
    // the row loops round by its OWN length, so a wrapped building never lands inside its neighbour
    for (const b of row) b.userData.span = z + SPAN / 2;
  }
  // scenery doesn't take part in the (small, rider-only) shadow map: no shadow stripes on the walls
  for (const o of movers) o.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });

  // the rider on the motorcycle (built exactly like the player's: same meshes, same seating code)
  const vk = 'moto', def = VEHICLES[vk];
  const R = {
    vk, get def() { return def; }, yawRate: 0, lean: 0, eatT: 0, thr: 0.7, steerVis: 0, vf: 9, crankPh: 0, poseLean: undefined,
    root: new THREE.Group(), tilt: new THREE.Group(), rack: new THREE.Group(), riderGroup: new THREE.Group(),
  };
  R.root.add(R.tilt); R.tilt.add(R.rack, R.riderGroup); sc.add(R.root);
  R.vmesh = makeVehicleMesh(vk, save.cos.paint ?? def.color); R.tilt.add(R.vmesh);
  R.rider = makeRiderParts(lookFor(0)); Object.values(R.rider).forEach(m => R.riderGroup.add(m));
  R.rack.position.set(...def.rack); R.riderGroup.position.set(...def.rider);
  const L = riderLayout(def.leg);
  for (const [n, m] of Object.entries(R.rider)) if (L[n]) { m.position.set(...L[n][0]); m.rotation.set(L[n][1], 0, 0); }
  const COLORS = [0xff5a5f, 0x3fa7ff, 0xffd23f, 0x2a9d8f, 0x9b5de5, 0xff8c1a];
  const stack = [];
  for (let i = 0; i < 5; i++) {
    const c = COLORS[i % COLORS.length], m = makeBoxMesh({ color: c, mat: mat(c) });
    stack.push({ mesh: m, jx: (Math.random() - 0.5) * 0.06, jz: (Math.random() - 0.5) * 0.06, jr: (Math.random() - 0.5) * 0.3 }); R.rack.add(m);
  }
  const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
  shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.scale.set(0.5, 1.4, 1); shadowBlob.position.y = 0.02; sc.add(shadowBlob);

  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  // wobble state: the stack rolls, the rider leans against it, bumps in the road kick it
  const W = { roll: 0, rollV: 0, pitch: 0, pitchV: 0, y: 0, vy: 0, bumpT: 1.6, t: 0 };
  S.bump = (k = 1) => {
    W.rollV += (Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random()) * k; W.pitchV += 1.2 * k;
    if (W.y < 0.01) W.vy = 2.4 * Math.min(k, 1.4);
  };
  let last = performance.now();
  const frame = now => {
    if (!S.on) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; W.t += dt;
    const speed = 9;
    for (const o of movers) { o.position.z -= speed * dt; if (o.position.z < -SPAN / 2) o.position.z += o.userData.span || SPAN; }
    // road bumps + the wobble
    W.bumpT -= dt; if (W.bumpT <= 0) { S.bump(0.8 + Math.random() * 0.5); W.bumpT = 2.2 + Math.random() * 2.6; }
    W.rollV += (-7 * W.roll - 1.5 * W.rollV + R.lean * 2.2 + Math.sin(W.t * 2.3) * 0.5) * dt;
    W.roll = clamp(W.roll + W.rollV * dt, -0.45, 0.45);
    W.pitchV += (-11 * W.pitch - 2.2 * W.pitchV) * dt; W.pitch = clamp(W.pitch + W.pitchV * dt, -0.3, 0.3);
    R.lean = lerp(R.lean, clamp(-W.roll * 3.2, -1, 1), 1 - Math.exp(-5 * dt));   // the rider fights the wobble
    if (W.y > 0 || W.vy > 0) {
      W.vy -= 14 * dt; W.y += W.vy * dt;
      if (W.y <= 0) { W.y = 0; W.vy = 0; W.pitchV -= 0.9; W.rollV += (Math.random() - 0.5) * 1.2; }
    }
    // the ride (same banking + rider lean as in the game)
    R.root.position.set(0, W.y, 0);
    R.tilt.rotation.z = lerp(R.tilt.rotation.z, R.lean * 0.32 * 0.7, 1 - Math.exp(-8 * dt));
    R.tilt.rotation.x = lerp(R.tilt.rotation.x, W.y > 0 ? -W.vy * 0.04 : 0, 1 - Math.exp(-8 * dt));
    R.riderGroup.rotation.z = R.lean * 0.18 + W.roll * 0.25;
    R.yawRate = Math.sin(W.t * 0.9) * 0.15; R.steerVis = -R.yawRate * 0.3;
    Player.prototype.poseRider.call(R, dt);
    for (const w of R.vmesh.userData.wheels || []) w.piv.rotation.x += speed / w.r * dt;
    let x = 0, y = 0, z = 0;                                             // the stack, box by box (as in updateVisuals)
    stack.forEach((b, i) => {
      const f = (i + 1) / stack.length, a = W.roll * (0.35 + 1.1 * f), p = W.pitch * (0.35 + 1.1 * f), hh = BOX_H / 2;
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
      b.mesh.position.set(x + b.jx, y, z + b.jz); b.mesh.rotation.set(p, b.jr, a);
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
    });
    shadowBlob.scale.set(0.5 * (1 - W.y * 0.3), 1.4 * (1 - W.y * 0.3), 1);
    // camera: a slow swing round the front three-quarter view
    const w = viewW(), h = viewH(), a = 0.85 + Math.sin(W.t * 0.22) * 0.45, Rd = w < h ? 10 : 7.6;
    cam.position.set(Math.cos(a) * Rd, 2.3 + Math.sin(W.t * 0.31) * 0.3, Math.sin(a) * Rd);
    cam.aspect = w / h; cam.updateProjectionMatrix(); cam.lookAt(0, 1.75, -0.3);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.render(sc, cam);
  };
  S.on = true; S.scene = sc;
  requestAnimationFrame(frame);
  const el = document.getElementById('loader');
  if (el) {
    el.classList.add('live'); document.body.classList.add('ldlive');
    el.addEventListener('pointerdown', S.onTap = () => { S.bump(1.3); el.classList.add('tapped'); });
  }
}
function stopLoadStage() {
  const S = LOAD_STAGE; if (!S.on) return;
  S.on = false; S.scene = null;
  document.getElementById('loader')?.removeEventListener('pointerdown', S.onTap);
}
