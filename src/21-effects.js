'use strict';
// ---------- interior lighting ----------
// The roof blocks the sun inside, so buildings get their own warm lamp light. Only two lights exist (cheap on phones);
// they move to the building(s) players are in or right at the door of, and fade in / out.
const INTERIOR_I = 9;
const interiorLights = [0, 1].map(i => {
  const l = new THREE.PointLight(0xffd8a8, 0, 19, 1); l.userData.want = 0;
  if (i === 0) {   // the main lamp casts its own shadows indoors (High quality only, re-rendered only while it's on)
    l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.004; l.shadow.radius = 4;
    Object.assign(l.shadow.camera, { near: 0.3, far: 19 }); l.shadow.autoUpdate = false;
  }
  scene.add(l); return l;
});
const nearInterior = (r, x, z, m) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
function updateInteriorLights(dt) {
  const hits = [];
  for (const p of players) {
    const f = p.focus();
    const r = roofs.find(r => r.lamps && nearInterior(r, f.x, f.z, 4));
    if (r && !hits.includes(r)) hits.push(r);
  }
  // one building: both lamps there; two buildings (co-op): one lamp each, centred
  const spots = hits.length === 1 ? hits[0].lamps.map(l => l) : hits.slice(0, 2).map(r => [(r.x0 + r.x1) / 2, r.lamps[0][1], (r.z0 + r.z1) / 2]);
  interiorLights.forEach((l, i) => {
    const s = spots[i];
    if (s) {
      if (l.intensity < 0.05) l.position.set(...s); else l.position.lerp(_v3.set(...s), 1 - Math.exp(-8 * dt));
      l.userData.want = hits.length === 1 ? INTERIOR_I : INTERIOR_I * 1.4;
    } else l.userData.want = 0;
    l.intensity = lerp(l.intensity, l.userData.want, 1 - Math.exp(-4 * dt));
    if (l.castShadow) l.shadow.autoUpdate = l.intensity > 0.05;
  });
}

// ---------------------------------------------------------------- exhaust smoke
// Soft puffs from the pipe tip (ride-local coords, matching the Blender models). They stay in world space, so at speed
// they stream out behind you; more with throttle and revs, a thick blue-grey cloud on a cold start, bursts on exhaust pops.
const EXHAUST = { moto: new THREE.Vector3(0.28, 0.68, -1.02), scooter: new THREE.Vector3(0.22, 0.37, -0.95),
  dirt: new THREE.Vector3(0.22, 0.98, -0.84), truck: new THREE.Vector3(0.6, 0.4, -2.27), buggy: new THREE.Vector3(0.32, 0.93, -1.74), pickup: new THREE.Vector3(0.72, 0.6, -2.57) };
const smoke = { pool: [], next: 0, tex: null };
function smokePuff(pos, vx, vy, vz, size, life, alpha, shade) {
  if (!smoke.tex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    smoke.tex = new THREE.CanvasTexture(c); smoke.tex.colorSpace = THREE.SRGBColorSpace;
  }
  const max = ({ low: 40, medium: 80, high: 120 })[settings.quality] || 80;
  let s = smoke.pool[smoke.next % max];
  if (!s) {
    s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke.tex, transparent: true, depthWrite: false, opacity: 0 }));
    s.renderOrder = 2; s.userData.v = new THREE.Vector3(); scene.add(s); smoke.pool[smoke.next % max] = s;
  }
  smoke.next = (smoke.next + 1) % max;
  s.position.copy(pos); s.userData.v.set(vx, vy, vz);
  Object.assign(s.userData, { age: 0, life, size, alpha, spin: (Math.random() - 0.5) * 1.2 });
  s.material.color.setScalar(shade); s.material.rotation = Math.random() * 6.28;
  s.scale.setScalar(size * 0.3); s.material.opacity = alpha; s.visible = true;
  return s;
}
function updateSmoke(dt) {
  const day = daylight(), shadeK = 0.3 + 0.7 * day;                      // smoke darkens at night instead of glowing
  for (const p of players) {                                              // 🏜️ sand dust kicked up behind the wheels
    if (p.state !== 'ride' || !p.onSand || Math.abs(p.vf) < 3.5 || p.y > groundHeight(p.pos.x, p.pos.z).h + 0.2) continue;
    p.dustT = (p.dustT || 0) + dt * Math.min(18, Math.abs(p.vf) * 0.9);
    const [, back] = RIDE_EXTENT[p.vk] || [1, 1], s = Math.sin(p.yaw), c = Math.cos(p.yaw), half = (RIDE_HALF[p.vk] || 0.2) * 0.8;
    while (p.dustT >= 1) {
      p.dustT -= 1;
      const side = p.def.wheels4 ? (Math.random() < 0.5 ? -half : half) : 0;
      _v3.set(p.pos.x - s * (back - 0.5) + c * side, p.y + 0.25, p.pos.z - c * (back - 0.5) - s * side);
      const d = smokePuff(_v3, -s * 1.5 + rand(-0.6, 0.6), rand(0.4, 1.1), -c * 1.5 + rand(-0.6, 0.6), 0.9 + Math.abs(p.vf) * 0.03, rand(0.9, 1.5), 0.3, 1);
      d.material.color.setHex(0xd9b77c).multiplyScalar(0.55 + 0.45 * day);
    }
  }
  for (const p of players) {
    const tip = EXHAUST[p.vk];
    if (!tip || p.state !== 'ride' || !p.vmesh || (p.def.tank && p.fuel <= 0.05)) { p.smokeT = 0; p.popPuff = 0; continue; }
    const thr = Math.max(0, p.thr || 0), sp = Math.abs(p.vf || 0);
    p.coldT = (p.coldT ?? 6) - dt;                                       // first seconds after spawning: a cold-start cloud
    const cold = clamp(p.coldT / 6, 0, 1), moto = p.vk === 'moto';
    const rate = (moto ? 7 : 5) + thr * (moto ? 22 : 14) + cold * 10 - Math.min(sp, 20) * 0.15;
    p.smokeT = (p.smokeT || 0) + dt * rate;
    const pops = p.popPuff || 0; p.popPuff = 0;
    if (p.smokeT < 1 && !pops) continue;
    p.vmesh.updateWorldMatrix(true, false);
    const w = p.vmesh.localToWorld(_v3.copy(tip));
    const yaw = p.yaw, bx = -Math.sin(yaw), bz = -Math.cos(yaw);          // backwards along the ride
    const wind = events.wind ? events.windDir * 1.5 : 0;
    const rx = -Math.cos(yaw) * wind, rz = Math.sin(yaw) * wind;        // gust from the left blows it to the right
    while (p.smokeT >= 1) {
      p.smokeT -= 1;
      const out = 1 + thr * 1.4 + Math.random() * 0.4;
      smokePuff(w, bx * out + p.vel.x * 0.15 + rx + (Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.25, bz * out + p.vel.y * 0.15 + rz + (Math.random() - 0.5) * 0.3,
        (0.5 + thr * 0.5 + cold * 0.6) * (moto ? 1 : 0.8), 1.1 + Math.random() * 0.8 + cold * 0.8,
        (0.12 + thr * 0.12 + cold * 0.16) * (moto ? 1 : 0.85), (0.78 + 0.08 * Math.random() - cold * 0.08) * shadeK);
    }
    for (let i = 0; i < Math.min(pops, 4); i++)                          // crackle/bang off the throttle: quick dark puffs
      smokePuff(w, bx * 2.5 + p.vel.x * 0.2 + (Math.random() - 0.5), 0.5, bz * 2.5 + p.vel.y * 0.2 + (Math.random() - 0.5),
        0.7 + Math.random() * 0.4, 0.7 + Math.random() * 0.3, 0.3, 0.45 * shadeK);
  }
  for (const s of smoke.pool) {
    if (!s || !s.visible) continue;
    const u = s.userData; u.age += dt;
    const k = u.age / u.life;
    if (k >= 1) { s.visible = false; continue; }
    u.v.multiplyScalar(Math.exp(-1.6 * dt)); u.v.y += 0.25 * dt;         // air drag slows it, warm smoke keeps rising
    s.position.addScaledVector(u.v, dt);
    s.scale.setScalar(u.size * (0.3 + 1.5 * Math.sqrt(k)));
    s.material.rotation += u.spin * dt;
    s.material.opacity = u.alpha * Math.min(1, k * 8) * (1 - k) * (1 - k);
  }
}
