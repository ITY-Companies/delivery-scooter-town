'use strict';
// =====================================================================
//  EVENTS (rain, traffic jams, hangry customers, wind, rush, party)
// =====================================================================
const events = { rain: false, wind: false, windDir: 1, rush: false, jamDistrict: null, active: null, t: 0, next: 35 };
let rainFx = [];
// Rain = thin falling streaks (2 points per drop), not square dots (those looked like snow up close).
const RAIN_LEN = 0.75;
function makeRain() {
  const N = 2400, pos = new Float32Array(N * 6), fall = new Float32Array(N);   // fall = each drop's real height
  for (let i = 0; i < N; i++) {
    const x = rand(-45, 45), z = rand(-45, 45), y = rand(0, 30);
    pos.set([x, y, z, x + 0.06, y + RAIN_LEN, z + 0.03], i * 6); fall[i] = y;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.55, depthWrite: false }));
  lines.userData.fall = fall; lines.frustumCulled = false;
  scene.add(lines); return lines;
}
// Puddles appear on the roads while it rains (on the potholes + extra spots).
const puddles = [];
function showPuddles(on) {
  if (on && !puddles.length) {
    const spots = potholes.map(p => [p.x, p.z]);
    for (const k of nodes) {                                           // a couple more per crossing-to-crossing stretch
      const [x, z] = k.split(',').map(Number);
      if (Math.random() < 0.45 && nodes.has(`${x + BLOCK},${z}`)) spots.push([x + rand(12, 36), z + pick([-3, 3])]);
      if (Math.random() < 0.45 && nodes.has(`${x},${z + BLOCK}`)) spots.push([x + pick([-3, 3]), z + rand(12, 36)]);
    }
    const mat = new THREE.MeshLambertMaterial({ color: 0x6d8fb5, transparent: true, opacity: 0, emissive: 0x1d2a3a, depthWrite: false });
    for (const [x, z] of spots) {
      const r = rand(1.4, 2.4), m = new THREE.Mesh(new THREE.CircleGeometry(r, 14), mat);
      m.rotation.x = -Math.PI / 2; m.scale.set(1, rand(0.6, 1), 1); m.position.set(x, 0.05, z); m.receiveShadow = true; scene.add(m);
      puddles.push({ x, z, r: r * 0.85, mesh: m });
    }
    puddles.mat = mat;
  }
  if (puddles.mat) puddles.target = on ? 0.7 : 0;
}
// Roofs and canopies keep the rain off (and keep the floor under them dry). {x0, x1, z0, z1, top}
const shelters = [];
const shelteredAt = (x, z, y = 0) => shelters.some(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < s.top);
const wetAt = (x, z) => events.rain && !shelteredAt(x, z);
function startEvent() {
  const opts = [...(curWorld() === 1 ? [] : ['rain']), 'hangry', 'wind', 'rush'];   // (no rain in the desert; traffic jams removed)
  if (players.length > 1) opts.push('party', 'party');
  const e = pick(opts);
  events.active = e; sfx('event');
  if (e === 'rain') { events.rain = true; events.t = 45; rainFx = players.map(() => makeRain()); showPuddles(true); banner('🌧️ Rainstorm! Slippery roads — brake early, steer gently, dodge puddles', 4); }
  if (e === 'jam') {
    const ds = save.districts.map((u, i) => u ? i : -1).filter(i => i >= 0); events.jamDistrict = pick(ds); events.t = 40;
    for (let i = 0; i < 14; i++) spawnCar(events.jamDistrict, true);
    banner(`🚗 Traffic jam in ${DISTRICTS[events.jamDistrict].name}!`, 4);
  }
  if (e === 'hangry') { pendingAngry = 3; events.t = 1; const w = orders.find(o => !o.started); if (w) { w.angry = true; } banner('😡 Hangry customers! Double pay… but be quick', 4); }
  if (e === 'wind') { events.wind = true; events.windDir = pick([-1, 1]); events.t = 30; banner(`💨 Gusty wind from the ${events.windDir > 0 ? 'left' : 'right'}! Lean into it`, 4); }
  if (e === 'rush') { events.rush = true; events.t = 40; banner('💸 Lunch rush! Double pay for 40s', 4); }
  if (e === 'party') { spawnOrder(true); events.t = 1; banner('🎉 Party order! 8+ boxes — team up and split the stack', 5); }
}
function endEvent() {
  if (events.rain) { rainFx.forEach(r => r.removeFromParent()); rainFx = []; showPuddles(false); }
  if (events.jamDistrict != null) for (const c of [...cars]) if (c.jam) removeCar(c);
  Object.assign(events, { rain: false, wind: false, rush: false, jamDistrict: null, active: null, next: rand(40, 70) });
}
