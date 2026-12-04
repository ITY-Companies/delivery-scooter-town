'use strict';
// =====================================================================
//  VEHICLE + RIDER MESHES
// =====================================================================
function makeVehicleMesh(key, color) {
  if (MODELS[key]) {
    const g = new THREE.Group(), m = cloneModel(key, { Paint: color, PaintDark: darken(color) }), wheels = [];
    m.traverse(o => {                                                      // the wheel node, not its per-material sub-meshes
      if (!o.name.startsWith('Wheel_') || o.parent?.name.startsWith('Wheel_')) return;
      const front = /^Wheel_F[LR]/.test(o.name); if (front) o.rotation.order = 'YXZ';   // steer (y) first, then spin (x)
      wheels.push({ piv: o, r: WHEEL_R[key], front });
    });
    m.traverse(o => { if (o.name.startsWith('Crank') && !o.parent?.name.startsWith('Crank')) g.userData.crank = o; });   // bicycle cranks + pedals
    m.traverse(o => { if (o.name.startsWith('Body') && !o.parent?.name.startsWith('Body') && !g.userData.body) g.userData.body = o; });   // sprung body (suspension)
    g.add(m); g.userData.wheels = wheels; return g;
  }
  const g = new THREE.Group(); const wheels = [];
  const wheel = (r, w, z) => {
    const piv = new THREE.Group(); piv.position.set(0, r, z);
    const t = mesh(new THREE.CylinderGeometry(r, r, w, 12), 0x1d1d1d); t.rotation.z = Math.PI / 2; piv.add(t);
    const hub = mesh(boxGeo(w + 0.02, r * 1.3, 0.12), 0xd9d9d9); piv.add(hub);
    g.add(piv); wheels.push({ piv, r }); return piv;
  };
  const part = (w, h, d, c, x, y, z, rx = 0) => { const m = mesh(boxGeo(w, h, d), c); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  if (key === 'scooter') {
    wheel(0.25, 0.16, 0.68); wheel(0.25, 0.16, -0.68);
    part(0.42, 0.12, 1.2, color, 0, 0.3, 0);
    part(0.55, 0.5, 0.55, color, 0, 0.55, -0.55);
    part(0.55, 0.75, 0.1, color, 0, 0.7, 0.5, -0.15);
    part(0.1, 0.9, 0.1, 0x555555, 0, 0.95, 0.62, -0.2);
    part(0.75, 0.07, 0.07, 0x222222, 0, 1.38, 0.52);
    part(0.2, 0.12, 0.08, 0xfff3a0, 0, 1.15, 0.7);
  } else if (key === 'bike') {
    wheel(0.42, 0.08, 0.78); wheel(0.42, 0.08, -0.78);
    part(0.08, 0.08, 1.3, color, 0, 0.85, 0, 0.12);
    part(0.08, 0.08, 1.0, color, 0, 0.6, 0.25, -0.75);
    part(0.08, 0.7, 0.08, color, 0, 0.75, -0.2);
    part(0.08, 0.8, 0.08, 0x555555, 0, 0.95, 0.75, -0.25);
    part(0.8, 0.06, 0.06, 0x222222, 0, 1.32, 0.66);
    part(0.3, 0.08, 0.4, 0x222222, 0, 1.12, -0.25);
    part(0.06, 0.6, 0.06, 0x555555, 0.35, 0.7, -0.98); part(0.06, 0.6, 0.06, 0x555555, -0.35, 0.7, -0.98);
  } else {
    wheel(0.4, 0.24, 0.9); wheel(0.4, 0.24, -0.9);
    part(0.45, 0.45, 1.3, color, 0, 0.72, 0);
    part(0.55, 0.32, 0.6, color, 0, 1.0, 0.3);
    part(0.42, 0.12, 0.7, 0x111111, 0, 0.98, -0.3);
    part(0.1, 0.6, 0.1, 0x777777, 0, 1.1, 0.75, -0.4);
    part(0.85, 0.08, 0.08, 0x222222, 0, 1.38, 0.66);
    part(0.3, 0.2, 0.08, 0xfff3a0, 0, 1.1, 0.95);
    const ex = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 8), 0xaaaaaa); ex.rotation.x = Math.PI / 2; ex.position.set(0.3, 0.45, -0.55); g.add(ex);
  }
  const def = VEHICLES[key];
  const rack = mesh(boxGeo(0.9, 0.07, 0.9), 0x333333); rack.position.set(def.rack[0], def.rack[1] - 0.04, def.rack[2]); g.add(rack);
  g.userData.wheels = wheels;
  return g;
}

// rider parts: geometry centred on each part's body centre (so ragdoll bodies line up)
function makeRiderParts(pc) {
  if (MODELS.rider) {
    const m = cloneModel('rider', { Shirt: pc.shirt, Helmet: pc.helmet, ...(pc.extra || {}) });
    const get = n => { const o = m.getObjectByName(n); o.removeFromParent(); o.position.set(0, 0, 0); return o; };
    // townsfolk get the head with real hair and a plain jacket (no delivery backpack); riders keep helmet + backpack
    const usePed = pc.ped && m.getObjectByName('HeadPed'), pedTorso = pc.ped && m.getObjectByName('TorsoPed');
    const parts = { torso: get(pedTorso ? 'TorsoPed' : 'Torso'), head: get(usePed ? 'HeadPed' : 'Head'), armL: get('ArmL'), armR: get('ArmR'), legL: get('LegL'), legR: get('LegR') };
    if (m.getObjectByName('ForeL')) { parts.foreL = get('ForeL'); parts.foreR = get('ForeR'); }
    if (m.getObjectByName('ThighL')) for (const s of ['L', 'R']) { parts['thigh' + s] = get('Thigh' + s); parts['shin' + s] = get('Shin' + s); }   // jointed legs for sitting
    else for (const s of ['L', 'R']) { parts['fore' + s] = mesh(new THREE.SphereGeometry(0.07, 8, 6), 0xf6c08c); }   // older model: just a hand
    return parts;
  }
  const skin = 0xf1c27d;
  const torso = mesh(boxGeo(0.46, 0.6, 0.3), pc.shirt);
  if (!pc.ped) { const bag = mesh(boxGeo(0.4, 0.4, 0.2), 0x161618); bag.position.set(0, 0.05, -0.24); torso.add(bag); }
  const head = new THREE.Group();
  head.add(mesh(new THREE.SphereGeometry(0.19, 10, 8), skin));
  const helmet = mesh(new THREE.SphereGeometry(0.215, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.9), pc.helmet); helmet.position.y = 0.03; head.add(helmet);
  for (const ex of [-0.07, 0.07]) { const e = mesh(boxGeo(0.05, 0.07, 0.03), 0x111111, false); e.position.set(ex, 0, 0.18); head.add(e); }
  const armL = mesh(boxGeo(0.14, 0.26, 0.14), pc.shirt), armR = mesh(boxGeo(0.14, 0.26, 0.14), pc.shirt);
  const foreL = mesh(boxGeo(0.12, 0.26, 0.12), skin), foreR = mesh(boxGeo(0.12, 0.26, 0.12), skin);
  const legL = mesh(boxGeo(0.17, 0.64, 0.17), 0x264653), legR = mesh(boxGeo(0.17, 0.64, 0.17), 0x264653);
  return { torso, head, armL, armR, foreL, foreR, legL, legR };
}
// Arm joints: shoulder -> (UPPER) -> elbow -> (FORE) -> hand. Angles are rotations about x (negative = forward).
const UPPER = 0.26, FORE_C = 0.12;
// local layout (feet at y=0). returns [pos, rotX] per part. arm = shoulder angle, elbowL/R = extra bend at each elbow
function riderLayout(legAngle, arm = -0.85, elbowL = -0.8, elbowR = -0.8) {
  const hipY = 0.64;
  const lo = [0, -0.32 * Math.cos(legAngle), -0.32 * Math.sin(legAngle)]; // leg centre relative to hip (Rx applied to (0,-0.32,0))
  const torsoY = hipY + 0.3, shY = torsoY + 0.24;
  const down = (len, a) => [-len * Math.cos(a), -len * Math.sin(a)];     // (dy, dz) of a bone hanging down, swung by a
  const armParts = (x, elbow) => {
    const [uy, uz] = down(UPPER / 2, arm), [ey, ez] = down(UPPER, arm), [fy, fz] = down(FORE_C, arm + elbow);
    return { upper: [[x, shY + uy, uz], arm], fore: [[x, shY + ey + fy, ez + fz], arm + elbow] };
  };
  const L = armParts(0.31, elbowL), R = armParts(-0.31, elbowR);
  return {
    torso: [[0, torsoY, 0], 0],
    head: [[0, torsoY + 0.5, 0], 0],
    armL: L.upper, foreL: L.fore, armR: R.upper, foreR: R.fore,
    legL: [[0.12, hipY + lo[1], lo[2]], legAngle],
    legR: [[-0.12, hipY + lo[1], lo[2]], legAngle],
  };
}
// a jointed arm for animated characters: a shoulder pivot holding the upper arm, and an elbow pivot holding the forearm
function makeArmRig(upper, fore, x, y) {
  const sh = new THREE.Group(); sh.position.set(x, y, 0);
  upper.position.set(0, -UPPER / 2, 0); sh.add(upper);
  const el = new THREE.Group(); el.position.set(0, -UPPER, 0); sh.add(el);
  fore.position.set(0, -FORE_C, 0); el.add(fore);
  return { sh, el };
}
// Physics skeleton of each ride when it crashes (body centre is 0.5 m above the ground):
// a frame box, a sphere per wheel (radius / distance from centre) and the handlebars.
const RIDE_SKELETON = {
  scooter: { mass: 6, frame: [0.22, 0.26, 0.62], frameY: 0.02, r: 0.26, wz: 0.68, barY: 0.82, barZ: 0.53 },
  bike: { mass: 5, frame: [0.12, 0.22, 0.8], frameY: 0.15, r: 0.42, wz: 0.78, barY: 0.8, barZ: 0.62 },
  moto: { mass: 9, frame: [0.22, 0.3, 0.85], frameY: 0.1, r: 0.4, wz: 0.9, barY: 0.82, barZ: 0.6 },
  dirt: { mass: 7, frame: [0.18, 0.28, 0.8], frameY: 0.12, r: 0.42, wz: 0.78, barY: 0.88, barZ: 0.42 },
  // 4-wheelers: chassis box, a wheel sphere at each corner (wx), and the cab / cage as a second box
  truck: { mass: 40, frame: [0.8, 0.28, 2.0], frameY: 0.35, r: 0.42, wz: 1.35, wx: 0.82, cab: [0.78, 0.5, 0.55, 1.4, 0.24] },
  buggy: { mass: 22, frame: [0.6, 0.18, 1.6], frameY: 0.1, r: 0.48, wz: 1.15, wx: 0.86, cab: [0.5, 0.55, 0.4, 1.0, -0.15] },
  pickup: { mass: 50, frame: [0.95, 0.35, 2.3], frameY: 0.65, r: 0.55, wz: 1.55, wx: 0.95, cab: [0.95, 0.55, 0.8, 1.6, 0.15] },
};
function addRideSkeleton(body, vk) {
  const S = RIDE_SKELETON[vk] || RIDE_SKELETON.scooter, wy = S.r - 0.5;
  body.addShape(new CANNON.Box(new CANNON.Vec3(...S.frame)), new CANNON.Vec3(0, S.frameY, 0));        // frame / seat
  if (S.wx) {                                                                // 4 wheels + cab, no handlebars
    for (const z of [S.wz, -S.wz]) for (const x of [S.wx, -S.wx]) body.addShape(new CANNON.Sphere(S.r), new CANNON.Vec3(x, wy, z));
    const [hx, hy, hz, cy, cz] = S.cab; body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(0, cy - 0.5, cz));
    return;
  }
  for (const z of [S.wz, -S.wz]) body.addShape(new CANNON.Sphere(S.r), new CANNON.Vec3(0, wy, z));     // wheels
  body.addShape(new CANNON.Box(new CANNON.Vec3(0.4, 0.04, 0.05)), new CANNON.Vec3(0, S.barY, S.barZ));  // handlebars
}
// ragdoll body sizes (half extents) / masses, shared by the player and pedestrians
const RAG_SIZES = { torso: [0.23, 0.3, 0.15], armL: [0.07, 0.13, 0.07], armR: [0.07, 0.13, 0.07], foreL: [0.065, 0.13, 0.065], foreR: [0.065, 0.13, 0.065],
  legL: [0.085, 0.32, 0.085], legR: [0.085, 0.32, 0.085] };
const RAG_MASS = { torso: 3, head: 1, armL: 0.35, armR: 0.35, foreL: 0.3, foreR: 0.3, legL: 1, legR: 1 };
// elbow = a hinge (bends one way like a real elbow, no twisting off)
function elbowJoint(parts, upper, fore) {
  const c = new CANNON.HingeConstraint(parts[upper].body, parts[fore].body, {
    pivotA: new CANNON.Vec3(0, -UPPER / 2, 0), axisA: new CANNON.Vec3(1, 0, 0),
    pivotB: new CANNON.Vec3(0, FORE_C, 0), axisB: new CANNON.Vec3(1, 0, 0) });
  world.addConstraint(c); return c;
}

// =====================================================================
//  BOXES
// =====================================================================
const boxGeom = boxGeo(BOX_W, BOX_H, BOX_W), tapeGeom = boxGeo(BOX_W + 0.02, 0.06, 0.18);
const fallen = []; // {box, body, t}
function makeBoxMesh(order) {
  if (MODELS.box) { const m = cloneModel('box', { BoxColor: order.color }).getObjectByName('Box'); m.removeFromParent(); m.position.set(0, 0, 0); return m; }
  const m = new THREE.Mesh(boxGeom, order.mat); m.castShadow = true;
  const tape = new THREE.Mesh(tapeGeom, mat(0xffffff)); tape.position.y = BOX_H / 2; m.add(tape);
  return m;
}
