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
// ---------- helmet styles (HATS in 01-core.js) ----------
// Built from simple shapes around the head: head centre at (0,0,0), skull radius ~0.21, face towards +z, top at y ~0.2.
const HELMET_MATS = new Set(['Helmet', 'Label', 'Lens', 'Dark']);      // the rider model's classic helmet, its stripe, goggles + strap
const GLASS = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, depthWrite: false });
const VISOR = new THREE.MeshPhongMaterial({ color: 0x1a2533, specular: 0x8899aa, shininess: 90 });
const GLINT = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
const glossyCache = new Map();                                           // smooth, shiny paint (a real helmet, not low-poly facets)
const glossy = c => { if (!glossyCache.has(c)) glossyCache.set(c, new THREE.MeshPhongMaterial({ color: c, specular: 0x666666, shininess: 70 })); return glossyCache.get(c); };
function makeHat(kind, col = 0xff8c1a) {
  const g = new THREE.Group();
  const add = (geo, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) => {
    const m = mesh(geo, c, shadow); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
  const dome = (r, frac = 0.5) => new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI * frac);
  const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);
  const box = boxGeo;
  const dark = 0x1d2433;
  switch (kind) {
    case 'cyclist': {                                                    // long aero shell with vents and a little peak
      add(new THREE.SphereGeometry(0.232, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), glossy(col), 0, 0.02, -0.02).scale.set(1, 0.92, 1.22);
      for (const x of [-0.085, 0, 0.085]) add(box(0.035, 0.03, 0.26), dark, x, 0.225, -0.03);
      add(box(0.3, 0.025, 0.08), col, 0, 0.1, 0.22, -0.35);
      add(box(0.02, 0.2, 0.02), dark, 0.19, -0.08, 0.05, 0, 0, 0.15); add(box(0.02, 0.2, 0.02), dark, -0.19, -0.08, 0.05, 0, 0, -0.15);
      break;
    }
    case 'moto': {                                                       // full-face helmet: glossy round shell, wide dark visor, rim
      const shell = new THREE.Group(); shell.position.y = 0.01; shell.scale.set(0.97, 1.0, 1.1); g.add(shell);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.255, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.8), glossy(col)); s1.castShadow = true; shell.add(s1);
      const v = new THREE.Mesh(new THREE.SphereGeometry(0.259, 24, 8, Math.PI / 2 - 0.95, 1.9, 1.12, 0.66), VISOR); shell.add(v);
      const vr = new THREE.Mesh(new THREE.SphereGeometry(0.261, 24, 2, Math.PI / 2 - 0.55, 0.5, 1.2, 0.08), GLINT); shell.add(vr);   // light glint on the visor
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.022, 8, 24), glossy(0x16161d)); rim.rotation.x = Math.PI / 2; rim.position.y = -0.195; shell.add(rim);
      for (const sd of [1, -1]) {                                        // visor hinges
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), glossy(0x2b2d42)); h.rotation.z = Math.PI / 2; h.position.set(sd * 0.248, 0.03, 0.06); shell.add(h);
      }
      const chin = new THREE.Mesh(boxGeo(0.12, 0.035, 0.03), glossy(0x16161d)); chin.position.set(0, -0.13, 0.225); chin.rotation.x = 0.5; shell.add(chin);   // chin vent
      const sp = new THREE.Mesh(boxGeo(0.16, 0.03, 0.07), glossy(col)); sp.position.set(0, 0.16, -0.235); sp.rotation.x = 0.6; shell.add(sp);   // rear spoiler
      break;
    }
    case 'bavarian': {                                                   // green felt alpine hat, cord band and a feather tuft
      const felt = 0x2f5d3a;
      add(cyl(0.32, 0.32, 0.02, 20), felt, 0, 0.095, 0).scale.set(1, 1, 1.08);
      add(cyl(0.155, 0.215, 0.19, 14), felt, 0, 0.19, 0);
      add(cyl(0.212, 0.218, 0.045, 14), 0x3b2a1a, 0, 0.12, 0);
      add(box(0.11, 0.02, 0.22), 0x264d30, 0, 0.285, 0);                       // the pinched top
      add(cone(0.04, 0.18, 6), 0xe8e0cf, 0.17, 0.24, -0.05, 0, 0, -0.35);      // gamsbart tuft
      add(cone(0.018, 0.2, 5), 0xd62828, 0.14, 0.25, -0.09, 0.2, 0, -0.5);     // red feather
      break;
    }
    case 'viking': {                                                     // iron dome, bronze bands, nose guard and two horns
      const iron = 0x8d99a6, bronze = 0xb07d3a, horn = 0xf3ead6;
      add(dome(0.226, 0.5), iron, 0, 0.03, 0);
      add(cyl(0.232, 0.232, 0.05, 14), bronze, 0, 0.05, 0);
      add(new THREE.TorusGeometry(0.228, 0.018, 4, 14, Math.PI), bronze, 0, 0.03, 0, 0, Math.PI / 2, 0);   // band over the top
      add(box(0.035, 0.13, 0.025), iron, 0, -0.02, 0.225);
      for (const sd of [1, -1]) {
        add(cone(0.055, 0.18, 7), horn, sd * 0.29, 0.18, 0, 0, 0, -sd * 1.05);
        add(cone(0.03, 0.12, 6), horn, sd * 0.38, 0.29, 0, 0, 0, -sd * 0.35);
      }
      break;
    }
    case 'scuba': {                                                      // wetsuit hood, mask with glass, snorkel
      const rub = 0x1e88e5;
      add(dome(0.214, 0.62), 0x16161d, 0, 0.0, -0.01);
      add(box(0.27, 0.028, 0.05), rub, 0, 0.088, 0.205); add(box(0.27, 0.028, 0.05), rub, 0, -0.03, 0.205);
      add(box(0.028, 0.13, 0.05), rub, 0.125, 0.03, 0.2); add(box(0.028, 0.13, 0.05), rub, -0.125, 0.03, 0.2);
      add(box(0.03, 0.1, 0.04), rub, 0, 0.03, 0.225);                           // nose pocket
      const gl = new THREE.Mesh(box(0.24, 0.1, 0.01), GLASS); gl.position.set(0, 0.03, 0.222); g.add(gl);
      add(new THREE.TorusGeometry(0.218, 0.014, 5, 18), rub, 0, 0.03, -0.01, Math.PI / 2 - 0.1);
      add(cyl(0.022, 0.022, 0.36, 8), 0xffd23f, 0.215, 0.08, 0.06);
      add(cyl(0.024, 0.024, 0.04, 8), 0xff5a5f, 0.215, 0.27, 0.06);
      add(box(0.14, 0.03, 0.03), 0xffd23f, 0.16, -0.1, 0.12, 0, 0.7, 0);       // tube to the mouth
      break;
    }
    case 'chef': {                                                       // tall puffy toque, band round the forehead
      const w = 0xf7f7f7;
      add(cyl(0.218, 0.214, 0.15, 16), w, 0, 0.11, 0);
      add(ball(0.21, 14, 10), w, 0, 0.28, 0).scale.set(1, 0.8, 1);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(ball(0.09, 8, 6), w, Math.cos(a) * 0.13, 0.35, Math.sin(a) * 0.13); }
      break;
    }
    case 'cowboy': {                                                     // brown hat, brim curled up at the sides
      const leather = 0x8b5a2b;
      add(cyl(0.32, 0.32, 0.022, 20), leather, 0, 0.095, 0).scale.set(1, 1, 1.05);
      for (const sd of [1, -1]) add(box(0.1, 0.022, 0.36), leather, sd * 0.345, 0.12, 0, 0, 0, sd * 0.6);
      add(cyl(0.16, 0.218, 0.21, 12), leather, 0, 0.2, 0);
      add(cyl(0.216, 0.222, 0.045, 12), 0x3b2418, 0, 0.125, 0);
      add(box(0.06, 0.03, 0.3), 0x6e4420, 0, 0.305, 0);                         // the crease on top
      break;
    }
    case 'pirate': {                                                     // tricorn with a skull, pulled down to the eyebrows
      add(dome(0.222, 0.5), 0x1d1d22, 0, 0.04, 0);
      add(cyl(0.36, 0.36, 0.09, 3), 0x1d1d22, 0, 0.13, 0);
      add(new THREE.TorusGeometry(0.355, 0.012, 4, 3), 0xffd23f, 0, 0.18, 0, Math.PI / 2, 0, Math.PI / 2);   // gold trim
      add(ball(0.045, 8, 6), 0xf4f4f4, 0, 0.2, 0.3);
      add(box(0.11, 0.02, 0.02), 0xf4f4f4, 0, 0.14, 0.31, 0, 0, 0.6); add(box(0.11, 0.02, 0.02), 0xf4f4f4, 0, 0.14, 0.31, 0, 0, -0.6);
      break;
    }
    case 'party': {                                                      // striped cone (base y 0.12, tip 0.5) with a pompom
      add(cone(0.15, 0.38, 14), col, 0, 0.31, 0);
      const r = y => 0.15 * (0.5 - y) / 0.38 + 0.006;
      for (const y of [0.21, 0.33]) add(cyl(r(y + 0.016), r(y - 0.016), 0.032, 14), 0xffffff, 0, y, 0);
      add(ball(0.05, 8, 6), 0xffffff, 0, 0.51, 0);
      add(box(0.01, 0.26, 0.01), 0xffffff, 0.15, -0.02, 0.08, 0, 0, 0.3);      // elastic
      break;
    }
    case 'astronaut': {                                                  // glass bubble with a white collar and a light
      const b = new THREE.Mesh(ball(0.31, 18, 12), GLASS); b.position.y = 0.01; b.renderOrder = 2; g.add(b);
      add(new THREE.TorusGeometry(0.24, 0.05, 8, 18), 0xeef1f5, 0, -0.2, 0, Math.PI / 2);
      add(box(0.06, 0.06, 0.06), 0x8d99a6, 0.22, -0.16, 0.12);
      add(cyl(0.012, 0.012, 0.16, 6), 0x8d99a6, -0.14, 0.32, -0.12);
      add(ball(0.03, 8, 6), 0xff5a5f, -0.14, 0.41, -0.12, 0, 0, 0, false);
      break;
    }
    case 'beanie': {                                                     // knitted ski beanie: red with a white band and pompom
      add(dome(0.222, 0.56), 0xd62828, 0, 0.0, -0.005);
      add(cyl(0.226, 0.226, 0.07, 16), 0xf4f4f4, 0, 0.06, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; add(box(0.03, 0.12, 0.02), 0xb5172a, Math.sin(a) * 0.205, 0.17, Math.cos(a) * 0.205, 0, a, 0, false); }
      add(ball(0.065, 10, 8), 0xf4f4f4, 0, 0.24, 0);
      break;
    }
    case 'crown': {                                                      // gold crown with jewels on a red velvet cap, sat down round the head
      const gold = 0xffc83d;
      add(dome(0.205, 0.5), 0xb5172a, 0, 0.05, 0);
      add(new THREE.CylinderGeometry(0.228, 0.218, 0.11, 16, 1, true), mat(gold, { side: THREE.DoubleSide }), 0, 0.1, 0);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        add(cone(0.045, 0.1, 5), gold, Math.sin(a) * 0.222, 0.2, Math.cos(a) * 0.222);
        add(ball(0.018, 6, 4), 0xffffff, Math.sin(a) * 0.222, 0.26, Math.cos(a) * 0.222, 0, 0, 0, false);
      }
      add(ball(0.032, 8, 6), 0xe63946, 0, 0.1, 0.235); add(ball(0.026, 8, 6), 0x3a86ff, 0.14, 0.1, 0.185); add(ball(0.026, 8, 6), 0x2a9d8f, -0.14, 0.1, 0.185);
      add(ball(0.035, 8, 6), gold, 0, 0.27, 0);
      break;
    }
  }
  return g;
}
// Suit pieces worn on the body (torso-local: shirt spans x ±0.25, y -0.29..0.34, z ±0.155, face towards +z, neck at y ~0.3,
// delivery bag on the back from z -0.155 to -0.4). One per suit in SKINS (01-core.js).
function makeSuitGear(kind) {
  const g = new THREE.Group();
  const add = (geo, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = mesh(geo, c, false); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  const box = boxGeo, ball = (r) => new THREE.SphereGeometry(r, 8, 6);
  const ring = (r, t, c, y) => add(new THREE.TorusGeometry(r, t, 6, 16), c, 0, y, 0, Math.PI / 2);
  const belt = (c, buckle) => { add(box(0.52, 0.07, 0.33), c, 0, -0.23, 0); add(box(0.09, 0.075, 0.02), buckle, 0, -0.23, 0.168); };
  const F = 0.16;                                                        // just in front of the shirt
  switch (kind) {
    case 'racer':                                                        // cycling jersey: blue and white chest bands, number on the back
      add(box(0.506, 0.06, 0.316), 0x3a86ff, 0, 0.13, 0); add(box(0.506, 0.025, 0.316), 0xf4f4f4, 0, 0.075, 0);
      add(box(0.04, 0.42, 0.01), 0x16161d, 0, -0.05, F);
      break;
    case 'biker':                                                        // leather jacket: shoulder armour, red race stripe, collar
      for (const sd of [1, -1]) add(box(0.15, 0.07, 0.27), 0x2b2b30, sd * 0.2, 0.32, 0, 0, 0, -sd * 0.3);
      add(box(0.06, 0.56, 0.01), 0xe63946, 0.09, 0.0, F); add(box(0.025, 0.56, 0.011), 0xf4f4f4, 0.135, 0.0, F);
      add(box(0.22, 0.06, 0.04), 0x2b2b30, 0, 0.33, 0.12);
      break;
    case 'lederhosen':                                                   // green braces with a bar across, leather bib
      for (const sd of [1, -1]) add(box(0.045, 0.6, 0.012), 0x2f6b3a, sd * 0.1, 0.03, F);
      add(box(0.25, 0.05, 0.014), 0x2f6b3a, 0, 0.12, F + 0.004); add(ball(0.025), 0xf4f4f4, 0, 0.12, F + 0.015);
      add(box(0.3, 0.13, 0.012), 0x7a4a24, 0, -0.21, F);
      break;
    case 'viking':                                                       // thick fur collar, leather belt with an iron buckle
      ring(0.17, 0.07, 0xd9d2c5, 0.29); belt(0x3b2418, 0xa8adb3);
      for (const sd of [1, -1]) add(ball(0.022), 0xa8adb3, sd * 0.17, -0.23, 0.16);
      break;
    case 'diver':                                                        // wetsuit: blue side stripes and zip, weight belt
      for (const sd of [1, -1]) add(box(0.02, 0.6, 0.32), 0x1e88e5, sd * 0.25, 0, 0);
      add(box(0.035, 0.5, 0.01), 0x1e88e5, 0, 0.03, F);
      add(box(0.52, 0.06, 0.33), 0x16161d, 0, -0.24, 0);
      for (const x of [-0.15, 0, 0.15]) add(box(0.07, 0.08, 0.03), 0xffd23f, x, -0.24, 0.17);
      break;
    case 'apron':                                                        // chef: white apron with a pocket, red neckerchief
      add(box(0.38, 0.46, 0.015), 0xffffff, 0, -0.07, F + 0.005);
      for (const sd of [1, -1]) add(box(0.03, 0.18, 0.012), 0xffffff, sd * 0.11, 0.22, F);
      add(box(0.15, 0.08, 0.01), 0xe6e6e6, 0, -0.15, F + 0.016);
      ring(0.085, 0.028, 0xe63946, 0.3);
      break;
    case 'cowboy':                                                       // leather vest, red bandana, big gold buckle
      for (const sd of [1, -1]) add(box(0.17, 0.52, 0.014), 0x6e4420, sd * 0.15, 0.02, F);
      add(new THREE.ConeGeometry(0.11, 0.14, 3), 0xe63946, 0, 0.23, F, Math.PI, 0, 0).scale.set(1, 1, 0.25);
      ring(0.09, 0.025, 0xe63946, 0.3);
      belt(0x3b2418, 0xffc83d);
      break;
    case 'pirate':                                                       // red coat panels, gold buttons, black belt
      for (const sd of [1, -1]) {
        add(box(0.13, 0.62, 0.016), 0xb5172a, sd * 0.19, -0.02, F);
        for (const y of [0.16, 0.04, -0.08]) add(ball(0.02), 0xffc83d, sd * 0.1, y, F + 0.01);
      }
      belt(0x1d1d22, 0xffc83d);
      break;
    case 'party':                                                        // yellow bow tie and confetti dots
      for (const sd of [1, -1]) add(new THREE.ConeGeometry(0.05, 0.09, 4), 0xffd23f, sd * 0.045, 0.27, F, 0, 0, sd * Math.PI / 2);
      add(ball(0.024), 0xff9f1c, 0, 0.27, F + 0.01);
      [[0.12, 0.12, 0x7ee081], [-0.14, 0.05, 0xffd23f], [0.06, -0.06, 0x3a86ff], [-0.08, -0.17, 0x7ee081], [0.16, -0.19, 0xffd23f], [-0.17, 0.2, 0x3a86ff]]
        .forEach(([x, y, c], i) => add(box(0.035, 0.035, 0.01), c, x, y, F, 0, 0, i));
      break;
    case 'space':                                                        // spacesuit: chest control box, neck ring, mission patch
      add(box(0.2, 0.13, 0.035), 0x8d99a6, 0, 0.08, F + 0.01);
      [[-0.05, 0xe63946], [0, 0x7ee081], [0.05, 0x3a86ff]].forEach(([x, c]) => add(ball(0.016), c, x, 0.1, F + 0.03));
      add(box(0.12, 0.02, 0.01), 0x1d2433, 0, 0.05, F + 0.03);
      ring(0.13, 0.035, 0x8d99a6, 0.32);
      add(box(0.08, 0.06, 0.01), 0x3a86ff, -0.17, 0.2, F - 0.005);
      break;
    case 'royal':                                                        // red cape with gold hem, ermine collar, gold medallion
      add(box(0.6, 0.72, 0.025), 0xb5172a, 0, -0.05, -0.425, -0.08);
      add(box(0.62, 0.045, 0.03), 0xffc83d, 0, -0.4, -0.4, -0.08);
      ring(0.17, 0.07, 0xf7f3ea, 0.29);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(ball(0.018), 0x1d1d22, Math.sin(a) * 0.17, 0.33, Math.cos(a) * 0.17); }
      for (const sd of [1, -1]) add(box(0.015, 0.16, 0.01), 0xffc83d, sd * 0.06, 0.18, F, 0, 0, sd * 0.45);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 14), 0xffc83d, 0, 0.09, F + 0.01, Math.PI / 2);
      break;
    case 'scarf':                                                        // arctic: striped red scarf with a hanging end
      ring(0.11, 0.045, 0xd62828, 0.3);
      add(box(0.075, 0.24, 0.03), 0xd62828, 0.08, 0.16, F + 0.01, 0, 0, 0.15);
      add(box(0.077, 0.03, 0.032), 0xf4f4f4, 0.07, 0.1, F + 0.01, 0, 0, 0.15);
      break;
  }
  return g;
}
// Townsfolk never change colour, so each body part's little meshes (one per colour: shirt, skin, shoes...) become one
// vertex-coloured mesh: same look, ~5x fewer draw calls per person (they're the busiest thing in the shadow pass).
function mergePartMeshes(part) {
  part.updateMatrixWorld(true);
  const inv = part.matrixWorld.clone().invert(), byMat = new Map(), drop = [], rel = new THREE.Matrix4();
  part.traverse(o => {
    if (!o.isMesh || o === part || o.children.length) return;
    let shown = true; for (let q = o; q && q !== part; q = q.parent) if (!q.visible) shown = false;
    const shared = sharedMatFor(o.material);
    if (!shared && shown) return;                                        // glowing / see-through bits stay as they are
    drop.push(o); if (!shown) return;                                    // hidden ones (e.g. a helmet under a hat) just go
    const geo = o.geometry.clone().applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    for (const a of Object.keys(geo.attributes)) if (a !== 'position' && a !== 'normal') geo.deleteAttribute(a);
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    const n = geo.attributes.position.count, c = new Float32Array(n * 3), { r, g, b } = o.material.color;
    for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!byMat.has(shared)) byMat.set(shared, []);
    byMat.get(shared).push(geo);
  });
  if (drop.length < 2) return;                                           // nothing to gain
  for (const o of drop) o.removeFromParent();
  for (const [m, geos] of byMat) { const merged = new THREE.Mesh(mergeGeometries(geos), m); merged.castShadow = merged.receiveShadow = true; part.add(merged); }
}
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
    if (pc.hat && !usePed) {                                            // a helmet style: hide the classic helmet + goggles, add the hat
      parts.head.traverse(o => { if (o.isMesh && HELMET_MATS.has(o.material.name)) o.visible = false; });
      parts.head.add(makeHat(pc.hat, pc.helmet));
    }
    if (pc.gear && !pc.ped) parts.torso.add(makeSuitGear(pc.gear));     // a suit's 3D pieces (apron, cape, vest...)
    if (pc.ped) for (const part of Object.values(parts)) mergePartMeshes(part);   // townsfolk: one mesh per body part
    return parts;
  }
  const skin = 0xf1c27d;
  const torso = mesh(boxGeo(0.46, 0.6, 0.3), pc.shirt);
  if (!pc.ped) { const bag = mesh(boxGeo(0.4, 0.4, 0.2), 0x161618); bag.position.set(0, 0.05, -0.24); torso.add(bag); }
  const head = new THREE.Group();
  head.add(mesh(new THREE.SphereGeometry(0.19, 10, 8), skin));
  if (pc.hat) head.add(makeHat(pc.hat, pc.helmet));
  else { const helmet = mesh(new THREE.SphereGeometry(0.215, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.9), pc.helmet); helmet.position.y = 0.03; head.add(helmet); }
  for (const ex of [-0.07, 0.07]) { const e = mesh(boxGeo(0.05, 0.07, 0.03), 0x111111, false); e.position.set(ex, 0, 0.18); head.add(e); }
  const armL = mesh(boxGeo(0.14, 0.26, 0.14), pc.shirt), armR = mesh(boxGeo(0.14, 0.26, 0.14), pc.shirt);
  const foreL = mesh(boxGeo(0.12, 0.26, 0.12), skin), foreR = mesh(boxGeo(0.12, 0.26, 0.12), skin);
  const legL = mesh(boxGeo(0.17, 0.64, 0.17), 0x264653), legR = mesh(boxGeo(0.17, 0.64, 0.17), 0x264653);
  if (pc.gear && !pc.ped) torso.add(makeSuitGear(pc.gear));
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
