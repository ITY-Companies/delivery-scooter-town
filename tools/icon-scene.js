// =====================================================================
//  Stack & Dash app icon, rendered from the GAME'S OWN models (rider, motorcycle, boxes).
//  How to use: open the game (http://localhost:8123), wait for the menu, then run this file in the page
//  (e.g. paste it into the browser console). It defines window.renderIcon(size) -> canvas, and
//  window.saveIcon(), which posts a 2048 px PNG to tools/save_server.py (python tools/save_server.py),
//  writing tools/icon-render.png. Then: python tools/export_icons.py  -> every size in icon/.
// =====================================================================
(() => {
  const INK = '#13254f';
  // ---- toon look: the game's colours, crisp 3-step shading ----
  const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const toonCache = new Map();
  function toonify(root) {
    root.traverse(o => {
      if (!o.isMesh) return;
      const src = o.material;
      if (!toonCache.has(src)) {
        const m = new THREE.MeshToonMaterial({ color: src.color, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity ?? 1,
          vertexColors: !!src.vertexColors, gradientMap: ramp, map: src.map || null, transparent: src.transparent, opacity: src.opacity });
        toonCache.set(src, m);
      }
      o.material = toonCache.get(src); o.castShadow = true; o.receiveShadow = true;
    });
    return root;
  }
  // ---- background: deep blue to bright centre, sun rays, soft bokeh ----
  function background(S) {
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const cx = S * 0.56, cy = S * 0.42;
    const rg = g.createRadialGradient(cx, cy, S * 0.02, cx, cy, S * 0.85);
    rg.addColorStop(0, '#bff3ff'); rg.addColorStop(0.22, '#45c4ff'); rg.addColorStop(0.6, '#1c78e8'); rg.addColorStop(1, '#0b2f8f');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    g.save(); g.translate(cx, cy); g.globalAlpha = 0.13; g.fillStyle = '#ffffff';
    for (let i = 0; i < 18; i++) { g.rotate(Math.PI * 2 / 18); g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 1.2, -S * 0.09); g.lineTo(S * 1.2, S * 0.09); g.closePath(); g.fill(); }
    g.restore();
    const rnd = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(7);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * S, y = rnd() * S, r = S * (0.01 + rnd() * 0.035);
      g.globalAlpha = 0.08 + rnd() * 0.12; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    const vg = g.createRadialGradient(S / 2, S / 2, S * 0.45, S / 2, S / 2, S * 0.75);   // dark edges
    vg.addColorStop(0, 'rgba(5,20,70,0)'); vg.addColorStop(1, 'rgba(5,20,70,.55)'); g.fillStyle = vg; g.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const flatMat = c => new THREE.MeshBasicMaterial({ color: c });
  function star(size, color) {                                            // 4-point sparkle
    const s = new THREE.Shape(), k = 0.22;
    s.moveTo(0, size); s.quadraticCurveTo(size * k, size * k, size, 0); s.quadraticCurveTo(size * k, -size * k, 0, -size);
    s.quadraticCurveTo(-size * k, -size * k, -size, 0); s.quadraticCurveTo(-size * k, size * k, 0, size);
    return new THREE.Mesh(new THREE.ShapeGeometry(s), flatMat(color));
  }
  function coin() {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 40), new THREE.MeshToonMaterial({ color: 0xf2a900, gradientMap: ramp }));
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.1, 40), new THREE.MeshToonMaterial({ color: 0xffd23f, emissive: 0x7a5200, gradientMap: ramp }));
    rim.rotation.x = face.rotation.x = Math.PI / 2; g.add(rim, face); return g;
  }

  window.renderIcon = function (S = 2048) {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(S, S, false); r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = new THREE.Scene(); sc.background = background(S);
    sc.add(new THREE.HemisphereLight(0xeaf6ff, 0x2a4fa0, 1.5));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.position.set(5, 8, 7); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -3, near: 1, far: 30 }); key.shadow.bias = -0.0006;
    const rim = new THREE.DirectionalLight(0x9fe8ff, 2.2); rim.position.set(-6, 4, -6);
    sc.add(key, rim);

    // ---- the rider on the motorcycle, built and seated with the game's own code ----
    const vk = 'moto', def = VEHICLES[vk];
    const R = { vk, get def() { return def; }, yawRate: 0.5, lean: 0.25, eatT: 0, thr: 1, steerVis: -0.12, vf: 12, crankPh: 0, poseLean: 0.62,
      root: new THREE.Group(), tilt: new THREE.Group(), rack: new THREE.Group(), riderGroup: new THREE.Group() };
    R.tilt.add(R.rack, R.riderGroup);
    R.vmesh = makeVehicleMesh(vk, 0xff3b4e); R.tilt.add(R.vmesh);
    R.rider = makeRiderParts({ ...PLAYER_COLORS[0] }); Object.values(R.rider).forEach(m => R.riderGroup.add(m));
    R.rack.position.set(...def.rack); R.riderGroup.position.set(...def.rider);
    const L = riderLayout(def.leg);
    for (const [n, m] of Object.entries(R.rider)) if (L[n]) { m.position.set(...L[n][0]); m.rotation.set(L[n][1], 0, 0); }
    Player.prototype.poseRider.call(R, 0);
    R.rider.head.rotation.y = -0.55; R.rider.head.rotation.x = 0.1;       // grinning at you
    // a tall stack bending back in the wind, the top box flying off
    const COLORS = [0xff5a5f, 0xffd23f, 0x2ec27e, 0x3fa7ff];
    let x = 0, y = 0, z = 0;
    COLORS.forEach((c, i) => {
      const m = makeBoxMesh({ color: c, mat: mat(c) }), f = (i + 1) / COLORS.length;
      const a = 0.07 * (0.3 + 1.2 * f), p = -0.2 * (0.2 + 1.3 * f * f), hh = BOX_H / 2;
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
      m.position.set(x, y, z); m.rotation.set(p, (i % 2 ? 0.12 : -0.1), a); R.rack.add(m);
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
    });
    const flyer = makeBoxMesh({ color: 0x9b5de5, mat: mat(0x9b5de5) });
    flyer.position.set(x + 0.1, y + 0.62, z - 0.05); flyer.rotation.set(-0.6, 0.5, 0.5); R.rack.add(flyer);
    R.riderGroup.rotation.z = 0.06;
    // wheelie: tip the whole ride back round the rear tyre
    const pivot = new THREE.Group(), rearZ = Math.min(...R.vmesh.userData.wheels.map(w => w.piv.getWorldPosition(new THREE.Vector3()).z));
    R.tilt.position.z = -rearZ; pivot.position.z = rearZ; pivot.add(R.tilt); pivot.rotation.x = -0.32; pivot.rotation.z = 0.1;
    const hero = new THREE.Group(); hero.add(pivot); hero.rotation.y = 1.8; sc.add(hero);
    toonify(hero);
    // ground shadow catcher + dust puffs + speed streaks + coins + sparkles
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.28 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground);
    const puffMat = new THREE.MeshToonMaterial({ color: 0xf2f7ff, gradientMap: ramp });
    [[0.25, 0.18, -1.35, 0.22], [-0.1, 0.26, -1.75, 0.26], [0.35, 0.34, -2.05, 0.2], [0, 0.16, -2.35, 0.16], [0.3, 0.5, -2.5, 0.13]].forEach(([px, py, pz, s]) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), puffMat); m.position.set(px, py, pz); hero.add(m);
    });
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    // frame the hero (ride + rider + stack) from a low three-quarter angle, filling ~80% of the icon
    hero.updateMatrixWorld(true);
    const bs = new THREE.Box3().setFromObject(hero).getBoundingSphere(new THREE.Sphere());
    const dir = new THREE.Vector3(6.4, 1.1, 5.4).normalize(), dist = bs.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.79;
    cam.position.copy(bs.center).addScaledVector(dir, dist); cam.lookAt(bs.center.x, bs.center.y - bs.radius * 0.1, bs.center.z);
    // flat things live in a screen-facing layer in front of the background
    const fx = new THREE.Group(); fx.position.copy(cam.position); fx.quaternion.copy(cam.quaternion); sc.add(fx);
    const at = (o, sx, sy, d = 9) => { o.position.set(sx * d * 0.27, sy * d * 0.27, -d); fx.add(o); return o; };
    const streak = (sx, sy, len, thick) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(thick, len, 4, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
      m.rotation.z = Math.PI / 2 + 0.12; return at(m, sx, sy, 12);
    };
    streak(-0.78, -0.12, 0.9, 0.05); streak(-0.86, -0.32, 1.3, 0.06); streak(-0.7, -0.5, 0.7, 0.05); streak(-0.9, 0.12, 0.6, 0.04);
    const c1 = at(coin(), 0.62, 0.62, 10); c1.rotation.set(0.3, -0.5, 0.2);
    const c2 = at(coin(), 0.86, 0.22, 10); c2.scale.setScalar(0.75); c2.rotation.set(-0.2, 0.7, 0);
    const c3 = at(coin(), 0.08, 0.84, 10); c3.scale.setScalar(0.6); c3.rotation.set(0.2, 0.9, 0.3);
    at(star(0.32, 0xffffff), 0.42, 0.86, 10); at(star(0.22, 0xfff3a0), 0.9, 0.5, 10); at(star(0.18, 0xffffff), -0.88, 0.42, 10);
    const lc = new THREE.Group(); lc.add(new THREE.AmbientLight(0xffffff, 0.6)); fx.add(lc);
    const fill = new THREE.DirectionalLight(0xfff4e8, 0.9); fill.position.copy(cam.position); sc.add(fill);   // soft light from the viewer: bright face
    r.render(sc, cam);
    return r.domElement;
  };
  window.saveIcon = async function () {
    const url = renderIcon(2048).toDataURL('image/png');
    await fetch('http://127.0.0.1:8124/', { method: 'POST', body: url });
    return 'saved';
  };
})();
