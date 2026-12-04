// =====================================================================
//  Stack & Dash app icons, rendered from the GAME'S OWN models (rider, rides, boxes).
//  How to use: open the game (http://localhost:8123), wait for the menu, then run this file in the page
//  (e.g. paste it into the browser console). It defines:
//    ICON_DESIGNS               the icon designs (A-E) to choose from
//    renderIcon(design, size)   -> a canvas with that design
//    saveIcon(design)           posts a 2048 px PNG to tools/save_server.py (python tools/save_server.py),
//                               which writes tools/icon-render.png. Then: python tools/export_icons.py
// =====================================================================
(() => {
  const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const toonCache = new Map();
  function toonify(root) {                                               // the game's colours with crisp 3-step cartoon shading
    root.traverse(o => {
      if (!o.isMesh || o.userData.keepMat) return;
      const src = o.material;
      if (!toonCache.has(src)) toonCache.set(src, new THREE.MeshToonMaterial({ color: src.color, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity ?? 1,
        vertexColors: !!src.vertexColors, gradientMap: ramp, map: src.map || null, transparent: src.transparent, opacity: src.opacity }));
      o.material = toonCache.get(src); o.castShadow = true; o.receiveShadow = true;
    });
    return root;
  }
  const toon = (c, extra) => new THREE.MeshToonMaterial({ color: c, gradientMap: ramp, ...extra });
  const rnd = a => () => (a = (a * 16807) % 2147483647) / 2147483647;

  // ---------- backgrounds (2D canvas) ----------
  function background(S, B) {
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const cx = S * (B.cx ?? 0.55), cy = S * (B.cy ?? 0.42);
    const rg = g.createRadialGradient(cx, cy, S * 0.02, cx, cy, S * 0.9);
    B.stops.forEach(([t, col]) => rg.addColorStop(t, col)); g.fillStyle = rg; g.fillRect(0, 0, S, S);
    if (B.rays) {
      g.save(); g.translate(cx, cy); g.globalAlpha = B.rays; g.fillStyle = B.rayColor || '#fff';
      for (let i = 0; i < 16; i++) { g.rotate(Math.PI * 2 / 16); g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 1.3, -S * 0.1); g.lineTo(S * 1.3, S * 0.1); g.closePath(); g.fill(); }
      g.restore();
    }
    B.paint?.(g, S);
    if (B.bokeh) {
      const r = rnd(B.seed || 7);
      for (let i = 0; i < 24; i++) { g.globalAlpha = 0.06 + r() * B.bokeh; g.fillStyle = B.bokehColor || '#fff'; g.beginPath(); g.arc(r() * S, r() * S, S * (0.01 + r() * 0.035), 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
    const vg = g.createRadialGradient(S / 2, S / 2, S * 0.42, S / 2, S / 2, S * 0.76);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, B.vignette || 'rgba(5,20,70,.5)'); g.fillStyle = vg; g.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const skyline = (g, S) => {                                            // neon night city along the bottom
    const r = rnd(11);
    for (let layer = 0; layer < 2; layer++) {
      let x = -S * 0.05;
      while (x < S) {
        const w = S * (0.07 + r() * 0.09), h = S * (layer ? 0.2 + r() * 0.22 : 0.28 + r() * 0.3), y = S - h;
        g.fillStyle = layer ? '#1a1240' : '#2a1d5e'; g.fillRect(x, y, w, h);
        for (let wy = y + S * 0.025; wy < S - S * 0.02; wy += S * 0.035) for (let wx = x + S * 0.015; wx < x + w - S * 0.02; wx += S * 0.03)
          if (r() < 0.45) { g.fillStyle = r() < 0.5 ? '#ff6ad5' : (r() < 0.5 ? '#4ff0ff' : '#ffd23f'); g.globalAlpha = 0.55 + r() * 0.45; g.fillRect(wx, wy, S * 0.012, S * 0.016); g.globalAlpha = 1; }
        x += w + S * 0.006;
      }
    }
  };
  const dunes = (g, S) => {                                              // sun + sand dunes
    g.fillStyle = '#fff3b0'; g.globalAlpha = 0.95; g.beginPath(); g.arc(S * 0.74, S * 0.26, S * 0.12, 0, 7); g.fill(); g.globalAlpha = 1;
    [['#f7b05b', 0.7, 0.08], ['#e98a3c', 0.8, 0.1], ['#d16a2a', 0.9, 0.06]].forEach(([col, base, amp], i) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, S);
      for (let x = 0; x <= S; x += S / 40) g.lineTo(x, S * base - Math.sin(x / S * Math.PI * (1.6 + i) + i) * S * amp);
      g.lineTo(S, S); g.closePath(); g.fill();
    });
  };
  const clouds = (g, S) => {
    g.fillStyle = '#ffffff'; g.globalAlpha = 0.9;
    for (const [x, y, k] of [[0.18, 0.2, 1], [0.82, 0.14, 0.8], [0.7, 0.8, 1.2], [0.12, 0.74, 0.9]])
      for (const [dx, dy, rr] of [[0, 0, 0.07], [0.07, -0.03, 0.06], [-0.07, 0.01, 0.05], [0.13, 0.01, 0.045]]) { g.beginPath(); g.arc(S * (x + dx * k), S * (y + dy * k), S * rr * k, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  };

  const sunsetTown = (g, S) => {                                         // big low sun with stripes + town silhouette
    const sx = S * 0.5, sy = S * 0.62, sr = S * 0.34;
    const c = document.createElement('canvas'); c.width = c.height = S; const h = c.getContext('2d');   // the sun on its own layer so the stripes cut only the sun
    const sg = h.createLinearGradient(0, sy - sr, 0, sy + sr); sg.addColorStop(0, '#fff27a'); sg.addColorStop(1, '#ff7a3d');
    h.fillStyle = sg; h.beginPath(); h.arc(sx, sy, sr, 0, 7); h.fill();
    for (let i = 0; i < 6; i++) h.clearRect(sx - sr, sy + sr * (0.1 + i * 0.16), sr * 2, S * (0.008 + i * 0.006));
    g.drawImage(c, 0, 0);
    const r = rnd(5); let x = -S * 0.03;
    while (x < S) { const w = S * (0.06 + r() * 0.08), h = S * (0.12 + r() * 0.16); g.fillStyle = '#3b1450'; g.fillRect(x, S - h, w, h); x += w + S * 0.004; }
  };
  const halftone = (g, S) => {                                           // comic pop: white burst + dot pattern
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath();
    for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2, rr = S * (i % 2 ? 0.3 : 0.42); g.lineTo(S * 0.5 + Math.cos(a) * rr, S * 0.47 + Math.sin(a) * rr); }
    g.fill();
    g.fillStyle = 'rgba(255,80,140,.35)';
    for (let y = 0; y < S; y += S * 0.035) for (let x = (y / (S * 0.035)) % 2 ? S * 0.0175 : 0; x < S; x += S * 0.035) {
      const d = Math.hypot(x - S / 2, y - S * 0.47) / S; if (d < 0.36) continue;
      g.beginPath(); g.arc(x, y, S * 0.004 + S * 0.01 * Math.min(1, (d - 0.36) * 3), 0, 7); g.fill();
    }
  };
  const speedLines = (g, S) => {                                         // anime speed lines rushing at the camera
    const r = rnd(9); g.save(); g.translate(S * 0.5, S * 0.46);
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2, r0 = S * (0.3 + r() * 0.15), w = S * (0.002 + r() * 0.007);
      g.globalAlpha = 0.25 + r() * 0.5; g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a + w / S * 8) * S, Math.sin(a + w / S * 8) * S); g.lineTo(Math.cos(a - w / S * 8) * S, Math.sin(a - w / S * 8) * S); g.fill();
    }
    g.restore(); g.globalAlpha = 1;
  };
  const checkerRoad = (g, S) => {                                        // finish-line checker floor fading into the sky
    const top = S * 0.58, n = 12;
    for (let row = 0; row < 8; row++) {
      const y0 = top + (S - top) * Math.pow(row / 8, 1.6), y1 = top + (S - top) * Math.pow((row + 1) / 8, 1.6);
      for (let c = -n; c < n; c++) {
        if ((c + row) % 2) continue;
        const k0 = 0.3 + row / 8 * 1.6, k1 = 0.3 + (row + 1) / 8 * 1.6, cw = S / n;
        g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath();
        g.moveTo(S / 2 + c * cw * k0, y0); g.lineTo(S / 2 + (c + 1) * cw * k0, y0); g.lineTo(S / 2 + (c + 1) * cw * k1, y1); g.lineTo(S / 2 + c * cw * k1, y1); g.fill();
      }
    }
  };

  // ---------- small 3D props ----------
  function star(size, color) {
    const s = new THREE.Shape(), k = 0.22;
    s.moveTo(0, size); s.quadraticCurveTo(size * k, size * k, size, 0); s.quadraticCurveTo(size * k, -size * k, 0, -size);
    s.quadraticCurveTo(-size * k, -size * k, -size, 0); s.quadraticCurveTo(-size * k, size * k, 0, size);
    return new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color }));
  }
  function coin() {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 40), toon(0xf2a900)), face = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.1, 40), toon(0xffd23f, { emissive: 0x7a5200 }));
    rim.rotation.x = face.rotation.x = Math.PI / 2; g.add(rim, face); return g;
  }
  const BOX_COLORS = [0xff5a5f, 0xffd23f, 0x2ec27e, 0x3fa7ff, 0x9b5de5, 0xff8c1a, 0xff6fb5];
  const box = c => makeBoxMesh({ color: c, mat: mat(c) });

  // the rider on a ride, seated by the game's own code
  function riderOnRide(D) {
    const vk = D.ride, def = VEHICLES[vk];
    const R = { vk, get def() { return def; }, yawRate: D.yawRate ?? 0.4, lean: D.lean ?? 0.2, eatT: 0, thr: D.thr ?? 1, steerVis: D.steer ?? -0.1, vf: 12, crankPh: 1,
      poseLean: D.bodyLean ?? 0.6, tilt: new THREE.Group(), rack: new THREE.Group(), riderGroup: new THREE.Group() };
    R.tilt.add(R.rack, R.riderGroup);
    R.vmesh = makeVehicleMesh(vk, D.paint ?? def.color); R.tilt.add(R.vmesh);
    R.rider = makeRiderParts({ ...PLAYER_COLORS[0], ...(D.look || {}) }); Object.values(R.rider).forEach(m => R.riderGroup.add(m));
    R.rack.position.set(...def.rack); R.riderGroup.position.set(...def.rider);
    const L = riderLayout(def.leg);
    for (const [n, m] of Object.entries(R.rider)) if (L[n]) { m.position.set(...L[n][0]); m.rotation.set(L[n][1], 0, 0); }
    Player.prototype.poseRider.call(R, 0);
    R.riderGroup.rotation.z = D.riderTilt ?? 0.05;
    R.rider.head.rotation.set(D.headX ?? 0.1, D.headY ?? -0.5, 0);
    let x = 0, y = 0, z = 0;                                             // the stack bends with roll (sideways) and pitch (back)
    const n = D.boxes ?? 4;
    for (let i = 0; i < n; i++) {
      const m = box(BOX_COLORS[(i + (D.colorShift || 0)) % BOX_COLORS.length]), f = (i + 1) / n;
      const a = (D.roll ?? 0.07) * (0.2 + 1.3 * f * f), p = (D.pitch ?? -0.2) * (0.2 + 1.3 * f * f), hh = BOX_H / 2;
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
      m.position.set(x, y, z); m.rotation.set(p, (i % 2 ? 0.12 : -0.1), a); R.rack.add(m);
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
    }
    (D.flyers || []).forEach(([fx, fy, fz, rx, ry, rz], i) => {
      const m = box(BOX_COLORS[(n + i + (D.colorShift || 0)) % BOX_COLORS.length]); m.position.set(x + fx, y + fy, z + fz); m.rotation.set(rx, ry, rz); R.rack.add(m);
    });
    // wheelie: tip back round the rear tyre; stoppie (hard braking): tip forward onto the front tyre
    const wz = R.vmesh.userData.wheels.map(w => w.piv.getWorldPosition(new THREE.Vector3()).z);
    const pz = D.stoppie ? Math.max(...wz) : Math.min(...wz), pivot = new THREE.Group();
    R.tilt.position.z = -pz; pivot.position.z = pz; pivot.add(R.tilt);
    pivot.rotation.x = D.stoppie ? D.stoppie : -(D.wheelie ?? 0); pivot.rotation.z = D.bank ?? 0.08;
    const hero = new THREE.Group(); hero.add(pivot); hero.rotation.y = D.heading ?? 1.8; hero.position.y = D.air ?? 0;
    return { hero, R };
  }
  // just the rider standing, hands up steadying a box tower on the helmet (close-up design)
  function riderBalancing(D) {
    const W = makeWalker({ ...PLAYER_COLORS[0], ...(D.look || {}) }), hero = new THREE.Group(); hero.add(W.root);
    W.armL.rotation.set(-2.75, 0, -0.25); W.armR.rotation.set(-2.75, 0, 0.25); W.elbowL.rotation.x = -0.5; W.elbowR.rotation.x = -0.5;
    W.legL.rotation.x = 0.25; W.legR.rotation.x = -0.15;
    let y = 1.44 + 0.36, x = 0;
    for (let i = 0; i < (D.boxes ?? 3); i++) {
      const m = box(BOX_COLORS[(i + (D.colorShift || 0)) % BOX_COLORS.length]), a = (D.roll ?? 0.1) * (i + 1) * (i % 2 ? -0.6 : 1);
      y += BOX_H / 2; m.position.set(x, y, 0); m.rotation.set(0.05 * i, i % 2 ? 0.25 : -0.2, a); W.root.add(m); y += BOX_H / 2; x += Math.sin(a) * 0.12;
    }
    W.root.rotation.z = 0.06;
    hero.rotation.y = D.heading ?? 0.5;
    return { hero, R: null };
  }

  // ---------- the designs ----------
  window.ICON_DESIGNS = {
    A: { name: 'Wheelie Hero', ride: 'moto', paint: 0xff3b4e, boxes: 4, roll: 0.07, pitch: -0.2, wheelie: 0.32, bank: 0.1, heading: 1.8, headY: -0.55,
      flyers: [[0.1, 0.62, -0.05, -0.6, 0.5, 0.5]], camDir: [6.4, 1.1, 5.4], fit: 0.79,
      bg: { stops: [[0, '#bff3ff'], [0.22, '#45c4ff'], [0.6, '#1c78e8'], [1, '#0b2f8f']], rays: 0.13, bokeh: 0.12, cx: 0.56, cy: 0.42 },
      key: 0xfff0d8, rim: 0x9fe8ff, coins: 3, puff: 0xf2f7ff, streaks: true },
    B: { name: 'Big Air', ride: 'moto', paint: 0x18b6d6, boxes: 4, roll: 0.05, pitch: -0.12, wheelie: 0.32, air: 1.4, bank: 0.18, heading: 1.75,
      flyers: [[-0.2, 0.6, -0.5, -0.4, 0.5, 0.6], [0.5, 1.2, -0.9, 0.7, -0.3, 0.2]], camDir: [6, -0.8, 4.4], fit: 0.82, look: { shirt: 0xff5a5f, helmet: 0xffd23f },
      bg: { stops: [[0, '#e8fbff'], [0.3, '#7fd6ff'], [0.7, '#2b8cff'], [1, '#1546b8']], paint: clouds, bokeh: 0.05, cx: 0.5, cy: 0.35 },
      key: 0xffffff, rim: 0xbff4ff, coins: 2, puff: null, streaks: false, noGround: true },
    C: { name: 'Head Stack', standing: true, boxes: 3, roll: 0.16, heading: 0.35, camDir: [1.2, 0.35, 6], fit: 0.9, noGround: true,
      bg: { stops: [[0, '#ffd1f2'], [0.3, '#ff7ad9'], [0.7, '#a23be0'], [1, '#4b1690']], rays: 0.14, bokeh: 0.14, vignette: 'rgba(40,0,70,.5)', cx: 0.5, cy: 0.38 },
      key: 0xfff2ee, rim: 0xffb3f0, coins: 3, puff: null, streaks: false },
    D: { name: 'Night Rush', ride: 'scooter', paint: 0xff3b8d, boxes: 4, roll: 0.12, pitch: -0.18, wheelie: 0.12, bank: 0.12, heading: 1.75,
      flyers: [[0.1, 0.55, -0.2, -0.5, 0.4, 0.5]], camDir: [6, 1.2, 5], fit: 0.7, look: { shirt: 0x4ff0ff, helmet: 0xff6ad5 },
      bg: { stops: [[0, '#6a3fd0'], [0.4, '#3a1f8a'], [1, '#120a33']], paint: skyline, bokeh: 0.18, bokehColor: '#ff9df0', vignette: 'rgba(5,0,25,.55)', cx: 0.5, cy: 0.35 },
      key: 0xc9b8ff, keyI: 1.6, rim: 0xff4fd8, rim2: 0x40f0ff, hemi: [0x8f7bff, 0x1a0b3d, 1.1], coins: 2, puff: 0xb9a8ff, streaks: true, streakColor: 0x4ff0ff },
    E: { name: 'Dune Dash', ride: 'dirt', paint: 0x2ec27e, boxes: 4, roll: -0.12, pitch: -0.22, wheelie: 0.22, bank: -0.1, heading: 1.95,
      flyers: [[0.3, 0.55, -0.3, 0.6, -0.4, -0.5]], camDir: [6.2, 0.9, 5], fit: 0.74, sand: true,
      bg: { stops: [[0, '#fff6cf'], [0.35, '#ffcf6b'], [0.75, '#ff9a3c'], [1, '#d9562a']], paint: dunes, vignette: 'rgba(120,40,0,.4)', cx: 0.74, cy: 0.26 },
      key: 0xffe7c2, rim: 0xffd27a, coins: 2, puff: 0xf2c98a, streaks: true, streakColor: 0xfff1d0 },
    F: { name: 'Hard Brake', ride: 'moto', paint: 0xff3b4e, boxes: 1, roll: 0, pitch: 0, stoppie: 0.34, flyers: [], bank: -0.04, heading: -0.38,
      thr: -1, bodyLean: 0.25, steer: 0.05, yawRate: 0, lean: 0, headX: -0.12, headY: 0.55, riderTilt: 0,
      // boxes flying everywhere, placed on screen round the rider so the face stays clear: [x, y (-1..1 of the icon), rotation x/y/z, size]
      screenBoxes: [[-0.6, 0.6, 0.5, 0.6, 0.4, 1], [0.02, 0.8, -0.4, 0.9, -0.3, 0.9], [0.6, 0.56, 0.9, -0.3, 0.5, 1],
                    [-0.74, -0.02, -0.6, 0.3, 0.9, 0.95], [0.72, -0.08, 0.3, -0.8, -0.4, 1.05], [-0.48, -0.58, 0.7, 0.5, -0.3, 0.8]],
      puffs: [[0.55, 0.2, 1.0, 0.24], [-0.55, 0.18, 1.1, 0.22], [0.85, 0.32, 0.6, 0.18], [-0.85, 0.3, 0.5, 0.16], [0.3, 0.12, 1.4, 0.14], [-0.3, 0.1, 1.5, 0.13]],
      camDir: [2.0, 0.95, 6], fit: 1.12, lookDown: 0.02, shadow: 0.16,
      bg: { stops: [[0, '#bff3ff'], [0.22, '#45c4ff'], [0.6, '#1c78e8'], [1, '#0b2f8f']], rays: 0.13, bokeh: 0.12, cx: 0.5, cy: 0.45 },
      key: 0xfff0d8, rim: 0x9fe8ff, coins: 0, puff: 0xf2f7ff, streaks: false },
  };

  // F with other backgrounds, to choose from
  const Fv = (name, bg, more) => ({ ...ICON_DESIGNS.F, name, bg, ...more });
  ICON_DESIGNS.F1 = Fv('Hard Brake · Sunset Town', { stops: [[0, '#ffb3d9'], [0.4, '#ff5fa2'], [0.75, '#8a2be2'], [1, '#2b0d5e']], paint: sunsetTown, vignette: 'rgba(40,0,60,.5)', cx: 0.5, cy: 0.6 }, { key: 0xffe2c8, rim: 0xffb0e0, puff: 0xfff0f6 });
  ICON_DESIGNS.F2 = Fv('Hard Brake · Comic Pop', { stops: [[0, '#fff7a8'], [0.5, '#ffd23f'], [1, '#ff9f1c']], paint: halftone, vignette: 'rgba(160,60,0,.35)', cx: 0.5, cy: 0.47 }, { key: 0xfff4e0, rim: 0xffffff, puff: 0xffffff });
  ICON_DESIGNS.F3 = Fv('Hard Brake · Mint Rush', { stops: [[0, '#eafff6'], [0.3, '#5ef0c4'], [0.7, '#12b59a'], [1, '#05554f']], paint: speedLines, vignette: 'rgba(0,40,40,.5)', cx: 0.5, cy: 0.46 }, { key: 0xfff6e8, rim: 0xc8fff0, puff: 0xffffff });
  ICON_DESIGNS.F4 = Fv('Hard Brake · Purple Finish', { stops: [[0, '#f0d9ff'], [0.35, '#b46bff'], [0.75, '#5a22c9'], [1, '#22085e']], rays: 0.1, paint: checkerRoad, bokeh: 0.1, vignette: 'rgba(20,0,50,.55)', cx: 0.5, cy: 0.42 }, { key: 0xfff0e0, rim: 0xe2b8ff, puff: 0xffffff });

  window.renderIcon = function (design, S = 1024) {
    const D = typeof design === 'string' ? ICON_DESIGNS[design] : design;
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(S, S, false); r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = new THREE.Scene(); sc.background = background(S, D.bg);
    const [hs, hg, hi] = D.hemi || [0xeaf6ff, 0x2a4fa0, 1.5];
    sc.add(new THREE.HemisphereLight(hs, hg, hi));
    const key = new THREE.DirectionalLight(D.key, D.keyI ?? 2.6); key.position.set(5, 8, 7); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -3, near: 1, far: 30 }); key.shadow.bias = -0.0006;
    const rim = new THREE.DirectionalLight(D.rim, 2.4); rim.position.set(-6, 4, -6); sc.add(key, rim);
    if (D.rim2) { const r2 = new THREE.DirectionalLight(D.rim2, 2.2); r2.position.set(6, 2, -6); sc.add(r2); }

    const { hero, R } = D.standing ? riderBalancing(D) : riderOnRide(D);
    sc.add(hero); toonify(hero);
    if (D.headlight && R) {                                               // a soft beam ahead of the ride
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      beam.userData.keepMat = true; beam.rotation.x = -Math.PI / 2; beam.position.set(0, 1.0, 2.6); R.tilt.add(beam);
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: D.shadow ?? 0.25 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; if (!D.noGround) sc.add(ground);
    if (D.puff && R) {                                                   // dust / sand kicked up behind
      const pm = toon(D.puff);
      (D.puffs || [[0.25, 0.18, -1.35, 0.22], [-0.1, 0.26, -1.75, 0.26], [0.35, 0.34, -2.05, 0.2], [0, 0.16, -2.35, 0.16], [0.3, 0.5, -2.5, 0.13], ...(D.sand ? [[-0.35, 0.42, -2.2, 0.24], [0.1, 0.7, -2.7, 0.18]] : [])])
        .forEach(([px, py, pz, s]) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), pm); m.position.set(px, py, pz); hero.add(m); });
    }
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);             // frame the hero from the design's direction
    hero.updateMatrixWorld(true);
    const bs = new THREE.Box3().setFromObject(hero).getBoundingSphere(new THREE.Sphere());
    const dir = new THREE.Vector3(...D.camDir).normalize(), dist = bs.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * D.fit;
    cam.position.copy(bs.center).addScaledVector(dir, dist); cam.lookAt(bs.center.x, bs.center.y - bs.radius * (D.lookDown ?? 0.08), bs.center.z);
    const fill = new THREE.DirectionalLight(0xfff4e8, 0.9); fill.position.copy(cam.position); sc.add(fill);
    const fx = new THREE.Group(); fx.position.copy(cam.position); fx.quaternion.copy(cam.quaternion); sc.add(fx);   // flat effects, screen-facing
    const at = (o, sx, sy, d = 10) => { o.position.set(sx * d * 0.27, sy * d * 0.27, -d); fx.add(o); return o; };
    if (D.streaks) for (const [sx, sy, len, th] of [[-0.78, -0.12, 0.9, 0.05], [-0.86, -0.32, 1.3, 0.06], [-0.7, -0.5, 0.7, 0.05], [-0.9, 0.12, 0.6, 0.04]]) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(th, len, 4, 12), new THREE.MeshBasicMaterial({ color: D.streakColor || 0xffffff, transparent: true, opacity: 0.85 }));
      m.rotation.z = Math.PI / 2 + 0.12; at(m, sx, sy, 12);
    }
    (D.screenBoxes || []).forEach(([sx, sy, rx, ry, rz, k], i) => {                  // flying boxes, placed on screen
      const m = toonify(box(BOX_COLORS[(i + 3) % BOX_COLORS.length])); m.scale.setScalar(k * 0.88); m.rotation.set(rx, ry, rz); m.traverse(o => { o.castShadow = false; }); at(m, sx, sy, dist * 0.8);
    });
    [[0.7, 0.62, 1, 0.3, -0.5], [0.88, 0.2, 0.75, -0.2, 0.7], [0.1, 0.84, 0.6, 0.2, 0.9], [-0.72, 0.55, 0.65, 0.1, -0.8]].slice(0, D.coins ?? 2)
      .forEach(([sx, sy, k, rx, ry]) => { const c = at(coin(), sx, sy); c.scale.setScalar(k); c.rotation.set(rx, ry, 0); });
    at(star(0.32, 0xffffff), 0.42, 0.86); at(star(0.22, 0xfff3a0), 0.9, 0.5); at(star(0.18, 0xffffff), -0.88, 0.42);
    fx.add(new THREE.AmbientLight(0xffffff, 0.6));
    r.render(sc, cam);
    return r.domElement;
  };
  window.saveIcon = async function (design) {
    await fetch('http://127.0.0.1:8124/', { method: 'POST', body: renderIcon(design, 2048).toDataURL('image/png') });
    return 'saved';
  };
})();
