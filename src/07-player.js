'use strict';
// =====================================================================
//  PLAYER
// =====================================================================
const players = [];
const _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _eul = new THREE.Euler();

const HOLD_MAX = 4;
const USE_KEYS = ['F', 'H'], MENU_KEYS = [['1', '2', '3'], ['8', '9', '0']];

// a standalone walking character with jointed limbs
// ---------- guide arrow: a chunky 3D arrow with a dark outline, and a road router so it never points through buildings ----------
const ARROW_SIZE = 0.55;   // overall size of the guide arrow above the rider
function makeGuideArrow(color) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.85); s.lineTo(0.7, 0.1); s.lineTo(0.26, 0.1); s.lineTo(0.26, -0.7); s.lineTo(-0.26, -0.7); s.lineTo(-0.26, 0.1); s.lineTo(-0.7, 0.1); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  geo.translate(0, 0, -0.08); geo.rotateX(Math.PI / 2);                 // lie flat, tip toward +z
  const g = new THREE.Group();
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
  const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1d2433, side: THREE.BackSide }));
  edge.scale.set(1.16, 1.5, 1.16);                                     // outline = slightly bigger back faces
  const tilt = new THREE.Group(); tilt.rotation.x = 0.35; tilt.add(fill, edge); g.add(tilt);   // nose dipped toward the road
  g.userData.fill = fill;
  return g;
}
// Shortest path over the road grid (only unlocked roads); returns the next point to head for.
function nodeAllowed(x, z) { return nodes.has(`${x},${z}`) && isAllowed(x, z); }
function nearestNode(x, z) {
  let best = null, bd = Infinity;
  for (const k of nodes) { const [a, b] = k.split(',').map(Number); if (!isAllowed(a, b)) continue; const d = d2(a, b, x, z); if (d < bd) { bd = d; best = [a, b]; } }
  return best;
}
// Full GPS route from `from` to target `t` along the roads: [[x, z], ...] starting at `from`. Close by -> straight line.
function routePoints(from, t) {
  const start = [from.x, from.z], end = [t.x, t.z];
  if (d2(from.x, from.z, t.x, t.z) < 30 * 30) return [start, end];
  const S = nearestNode(from.x, from.z), T = nearestNode(t.x, t.z); if (!S || !T) return [start, end];
  const key = ([a, b]) => `${a},${b}`, prev = new Map([[key(S), null]]), q = [S];
  while (q.length) {
    const c = q.shift(); if (c[0] === T[0] && c[1] === T[1]) break;
    for (const nb of neighbors(c[0], c[1])) if (nodeAllowed(nb[0], nb[1]) && !prev.has(key(nb))) { prev.set(key(nb), c); q.push(nb); }
  }
  if (!prev.has(key(T))) return [start, end];
  const path = []; for (let c = T; c; c = prev.get(key(c))) path.unshift(c);
  path.push(end);
  let i = 0;                                                            // drop crossings we're already past
  while (i < path.length - 1) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1];
    if (d2(from.x, from.z, ax, az) < 6 * 6 || d2(from.x, from.z, bx, bz) < d2(ax, az, bx, bz)) i++; else break;
  }
  return [start, ...path.slice(i)];
}
function routeStep(from, t) {
  if (d2(from.x, from.z, t.x, t.z) < 30 * 30) return t;
  const S = nearestNode(from.x, from.z), T = nearestNode(t.x, t.z); if (!S || !T) return t;
  const key = ([a, b]) => `${a},${b}`, prev = new Map([[key(S), null]]), q = [S];
  while (q.length) {                                                    // BFS (all road segments are the same length)
    const c = q.shift(); if (c[0] === T[0] && c[1] === T[1]) break;
    for (const nb of neighbors(c[0], c[1])) if (nodeAllowed(nb[0], nb[1]) && !prev.has(key(nb))) { prev.set(key(nb), c); q.push(nb); }
  }
  if (!prev.has(key(T))) return t;
  const path = []; for (let c = T; c; c = prev.get(key(c))) path.unshift(c);
  path.push([t.x, t.z]);
  // skip waypoints we're already at or already past (heading on toward the one after)
  let i = 0;
  while (i < path.length - 1) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1];
    if (d2(from.x, from.z, ax, az) < 9 * 9 || d2(from.x, from.z, bx, bz) < d2(ax, az, bx, bz)) i++; else break;
  }
  return { x: path[i][0], z: path[i][1] };
}

function makeWalker(pc) {
  const P = makeRiderParts(pc), root = new THREE.Group();
  P.torso.position.set(0, 0.94, 0); P.head.position.set(0, 1.44, 0); root.add(P.torso, P.head);
  const limb = (m, x, y, off) => { const g = new THREE.Group(); g.position.set(x, y, 0); m.position.set(0, off, 0); g.add(m); root.add(g); return g; };
  const hold = new THREE.Group(); hold.position.set(0, 0.95, 0.5); root.add(hold);
  const L = makeArmRig(P.armL, P.foreL, 0.31, 1.18), R = makeArmRig(P.armR, P.foreR, -0.31, 1.18);
  root.add(L.sh, R.sh);
  return { root, hold, armL: L.sh, armR: R.sh, elbowL: L.el, elbowR: R.el,
    legL: limb(P.legL, 0.12, 0.64, -0.32), legR: limb(P.legR, -0.12, 0.64, -0.32) };
}
// Natural arm swing for walkers: shoulder swings with the step, the elbow always keeps a soft bend
// and bends more on the forward swing (like a real arm). s = leg swing (-0.7..0.7), k = 0..1 how fast
function swingArms(W, s, k = 1) {
  W.armL.rotation.x = -s * 0.8; W.armR.rotation.x = s * 0.8;
  W.elbowL.rotation.x = -(0.2 + Math.max(0, s) * 0.9) * k - 0.08; W.elbowR.rotation.x = -(0.2 + Math.max(0, -s) * 0.9) * k - 0.08;
}

// ---------- camera views (🎥 button / C key) + free look (drag on the right side) ----------
const CAM_VIEWS = [
  { name: 'Normal', back: 1, up: 1 },
  { name: 'Far', back: 1.65, up: 1.55 },
  { name: 'Close', back: 0.55, up: 0.72 },
  { name: 'Top', top: true },
];
const camLook = { yaw: 0, pitch: 0, active: false, idle: 0 };   // player 1's free-look offsets
function cycleCamView() {
  settings.camView = ((settings.camView || 0) + 1) % CAM_VIEWS.length; saveSettings();
  const v = CAM_VIEWS[settings.camView];
  document.getElementById('camName').textContent = v.name.toLowerCase();
  if (players[0]) toast(players[0], `🎥 ${v.name} view`, true);
}
function updateCamLook(dt) {   // let go -> after a moment the camera swings back behind you
  if (camLook.active) return;
  camLook.idle += dt;
  if (camLook.idle > 1.2) { const k = 1 - Math.exp(-3 * dt); camLook.yaw -= camLook.yaw * k; camLook.pitch -= camLook.pitch * k; }
}

// ---------- camera vs buildings ----------
// walk from the look-at point toward the camera; the camera may not sit in (or within ~0.6 m of) any wall or building
const CAM_PAD = 0.6;
function camPointBad(x, y, z) {
  const list = walls.get(lotKey(x, z)); if (!list) return false;
  // buildings count all the way up (their roofs sit above the wall boxes); small things only up to their top
  // thin things (lamp posts, trunks, hydrants) don't hide anything: the camera looks past them instead of jumping in
  return list.some(w => !w.veh && (w.x1 - w.x0 >= 0.9 || w.z1 - w.z0 >= 0.9) && x > w.x0 - CAM_PAD && x < w.x1 + CAM_PAD && z > w.z0 - CAM_PAD && z < w.z1 + CAM_PAD
    && y > w.y0 - 0.3 && (w.y1 - w.y0 >= 2.5 || y < w.y1 + 0.6));
}
// Best camera spot when the usual one (straight behind) is blocked: swing round to the side, or go high overhead,
// rather than squashing up against the rider.
function pickCamera(look, want, yaw, back, up) {
  if (!camBlocked(look, want)) return want;
  const pulled = camClear(look, want).clone();
  if (pulled.distanceTo(look) > 3.2) return pulled;
  for (const a of [0.7, -0.7, 1.3, -1.3, 1.9, -1.9]) {
    const c = new THREE.Vector3(look.x - Math.sin(yaw + a) * back, look.y + up - 1.3, look.z - Math.cos(yaw + a) * back);
    if (!camBlocked(look, c)) return c;
  }
  const over = new THREE.Vector3(look.x - Math.sin(yaw) * 0.8, look.y + 7, look.z - Math.cos(yaw) * 0.8);   // high, looking down
  if (!camBlocked(look, over)) return over;
  return pulled;
}
// the first metre around the rider is skipped: a body lying right against a wall must not make the camera think the
// wall is between them (it used to snap the camera into the body and spin it)
const camStart = (look, cam) => Math.min(20, Math.ceil(24 * 1.0 / Math.max(0.5, look.distanceTo(cam))));
function camBlocked(look, cam) {
  for (let i = camStart(look, cam); i <= 24; i++) { const s = i / 24; if (camPointBad(lerp(look.x, cam.x, s), lerp(look.y, cam.y, s), lerp(look.z, cam.z, s))) return true; }
  return false;
}
const _camOut = new THREE.Vector3();
function camClear(look, cam) {
  const i0 = camStart(look, cam);
  let ok = (i0 - 1) / 24;
  for (let i = i0; i <= 24; i++) { const s = i / 24; if (camPointBad(lerp(look.x, cam.x, s), lerp(look.y, cam.y, s), lerp(look.z, cam.z, s))) break; ok = s; }
  ok = Math.max(0.12, ok - 0.04);
  _camOut.set(lerp(look.x, cam.x, ok), lerp(look.y, cam.y, ok) + (1 - ok) * 1.2, lerp(look.z, cam.z, ok));   // closer in, and a bit higher
  return _camOut;
}

class Player {
  constructor(idx) {
    this.idx = idx; this.pc = lookFor(idx);
    this.pos = new THREE.Vector3(3, 0, idx === 0 ? 18 : 30); this.y = 0; this.vy = 0;
    this.yaw = 0; this.vel = new THREE.Vector2(); this.vf = 0; this.yawRate = 0;
    this.roll = 0; this.rollV = 0; this.pitch = 0; this.pitchV = 0; this.lean = 0;
    this.stack = []; this.state = 'ride'; this.crashT = 0; this.stopT = 0; this.bumpCD = 0;
    this.lastSafe = this.pos.clone(); this.lockedHintT = 0;
    // needs + fuel
    this.svc = {};   // accepted "look after yourself" tasks: fuel / food / sleep
    this.hunger = 100; this.energy = 100; this.fuel = 0; this.fuelDebt = 0; this.fuelBill = 0; this.warnT = {}; this.eatT = 0;
    // walking
    this.held = []; this.wpos = new THREE.Vector3(); this.wy = 0; this.wyaw = 0; this.wv = 0; this.walkPhase = 0; this.sleeping = false;
    this.walker = makeWalker(this.pc); this.walker.root.visible = false; scene.add(this.walker.root);
    this.zone = null; this.crashFrom = 'ride'; this.crashYaw = 0;
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt); scene.add(this.root);
    this.rack = new THREE.Group(); this.tilt.add(this.rack);
    this.riderGroup = new THREE.Group(); this.tilt.add(this.riderGroup);
    this.rider = makeRiderParts(this.pc);
    Object.values(this.rider).forEach(m => this.riderGroup.add(m));
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.25, 600);
    this.camPos = new THREE.Vector3(); this.camLook = new THREE.Vector3();
    this.arrow = makeGuideArrow(this.pc.helmet); scene.add(this.arrow);
    // headlight (switches on as it gets dark)
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 45, 0.5, 0.55, 1);
    this.headlight.position.set(0, 1.05, 0.9); this.headlight.target.position.set(0, 0, 16);
    this.tilt.add(this.headlight, this.headlight.target);
    this.setVehicle(rideFor(idx, 0));                                    // you start in the first town, on your city ride
    this.snapCamera();
  }
  get def() { return VEHICLES[this.vk]; }
  cap() { return this.def.cap + save.up.rack; }
  tankCap() { return this.def.tank * (1 + 0.25 * save.up.tank); }
  setVehicle(k) {
    this.vk = k;
    if (this.vmesh) this.vmesh.removeFromParent();
    this.vmesh = makeVehicleMesh(k, this.idx === 0 && save.cos.paint != null ? save.cos.paint : this.def.color); this.tilt.add(this.vmesh);
    this.rack.position.set(...this.def.rack); this.rack.rotation.set(0, 0, 0); this.riderGroup.rotation.set(0, 0, 0);
    this.sus = { r: 0, rv: 0, p: 0, pv: 0 };                             // 4-wheelers: suspension state (body roll / pitch)
    this.riderGroup.position.set(...this.def.rider);
    const L = riderLayout(this.def.leg);
    for (const [n, m] of Object.entries(this.rider)) if (L[n]) { m.position.set(...L[n][0]); m.rotation.set(L[n][1], 0, 0); }
    this.poseLean = undefined; this.poseRider(0);                       // sit properly on the new ride straight away
    while (this.stack.length > this.cap()) this.dropTop(1);
    this.fuel = this.tankCap();
  }
  // Seat the rider: bum on the seat, torso leaning toward the bars, hands on the grips, feet on the footrests / pegs, or
  // on the pedals going round on the bicycle. Everything is in the rider group's space (ride-local minus def.rider).
  poseRider(dt) {
    const S = SEAT[this.vk], R = this.rider; if (!S) return;
    const [ox, oy, oz] = this.def.rider, hipY = 0.64;
    // the rider group leans sideways (rotation.z) with the stack, but hands and feet must stay on the bike: turn the
    // ride-local targets into the leaning rider's space (rotate by -lean round the group origin)
    const rz = this.riderGroup.rotation.z, cz = Math.cos(rz), sz = Math.sin(rz);
    const toRider = (x, y) => [x * cz + y * sz, -x * sz + y * cz];          // (x, y relative to the group origin)
    const st = clamp(-this.yawRate / 2.2 + this.lean * 0.4, -1, 1), eat = this.eatT > 0;
    // torso + head pivot round the hips; lean a bit more into hard acceleration, sit up when braking
    this.poseLean = lerp(this.poseLean ?? S.lean, S.lean + clamp((this.thr || 0) * 0.06 - (this.thr < 0 ? 0.08 : 0), -0.1, 0.1), 1 - Math.exp(-4 * dt));
    const ln = this.poseLean, uy = Math.cos(ln), uz = Math.sin(ln);
    R.torso.position.set(0, hipY + 0.3 * uy, 0.3 * uz); R.torso.rotation.set(ln, 0, 0);
    R.head.position.set(0, hipY + 0.8 * uy, 0.8 * uz); R.head.rotation.set(ln * 0.4, 0, 0);   // head lifts to look ahead
    const shY = hipY + 0.54 * uy, shZ = 0.54 * uz;
    // arms: hands on the grips (pushed / pulled a little as you steer); right hand to the mouth while eating
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      const gTurn = S.gx !== undefined ? -(this.steerVis || 0) * 0.12 * sx : 0;   // drivers turn the wheel: one hand up, one down
      let [gxr, ty] = toRider((S.gx || 0) + S.grip[0] * sx - ox, S.grip[1] - oy + gTurn), tz = S.grip[2] - oz + (S.gx !== undefined ? 0 : st * 0.06 * sx);
      if (eat && s === 'R') { ty = hipY + 0.78 * uy - 0.06; tz = 0.78 * uz + 0.2; }
      const k = ik2(shY, shZ, ty, tz, UPPER, FORE_REACH, 1), x = 0.31 * sx;
      R['arm' + s].position.set(x, shY - (UPPER / 2) * Math.cos(k.r1), shZ - (UPPER / 2) * Math.sin(k.r1)); R['arm' + s].rotation.set(k.r1, 0, 0);
      const gx = eat && s === 'R' ? x : (x + gxr) / 2;
      if (S.gx !== undefined && !(eat && s === 'R')) R['arm' + s].position.x = (x + gx) / 2;   // reach in toward the wheel
      R['fore' + s].position.set(gx, k.my - FORE_C * Math.cos(k.r2), k.mz - FORE_C * Math.sin(k.r2)); R['fore' + s].rotation.set(k.r2, 0, 0);
    }
    // legs: thigh + shin with the knee bent forward
    if (!R.thighL) return;
    R.legL.visible = R.legR.visible = false;
    const crank = this.vmesh.userData.crank, C = S.crank;
    if (C) {                                                             // 🚲 pedal while you're on the throttle, freewheel otherwise
      if ((this.thr || 0) > 0.05 && this.vf > -0.5) this.crankPh = (this.crankPh || 0) + Math.max(Math.abs(this.vf) / 0.42 * 0.55, 3.2 * this.thr) * dt;
      if (crank) crank.rotation.x = this.crankPh || 0;
    }
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      let fy, fz, fx;
      // the +x pedal (rider's left) hangs down at crank angle 0; the -x one (right) is half a turn round
      if (C) { const a = (this.crankPh || 0) + (s === 'L' ? 0 : Math.PI); fy = C.y - C.r * Math.cos(a) + 0.02; fz = C.z - C.r * Math.sin(a); fx = C.x * sx; }
      else { fy = S.foot[1]; fz = S.foot[2]; fx = (S.fx || 0) + S.foot[0] * sx; }
      const [fxr, fyr] = toRider(fx - ox, fy - oy);
      const k = ik2(hipY, 0, fyr, fz - oz, THIGH, SHIN, -1), hx = (0.12 * sx + fxr) / 2;
      R['thigh' + s].position.set(hx, hipY, 0); R['thigh' + s].rotation.set(k.r1, 0, 0);
      R['shin' + s].position.set(hx, k.my, k.mz); R['shin' + s].rotation.set(k.r2, 0, 0);
    }
  }
  applyLook() {                                                          // re-dress after buying / equipping a style
    if (this.state === 'ragdoll') { this.lookDirty = true; return; }
    this.lookDirty = false; this.pc = lookFor(this.idx);
    Object.values(this.rider).forEach(m => m.removeFromParent());
    this.rider = makeRiderParts(this.pc); Object.values(this.rider).forEach(m => this.riderGroup.add(m));
    const old = this.walker; this.walker = makeWalker(this.pc); this.walker.root.visible = old.root.visible; scene.add(this.walker.root);
    for (const b of this.held) this.walker.hold.add(b.mesh);
    old.root.removeFromParent();
    const fuel = this.fuel; this.setVehicle(this.vk); this.fuel = fuel;  // repaint the ride (and re-seat the new rider)
  }
  fwd() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  right() { return [-Math.cos(this.yaw), Math.sin(this.yaw)]; }
  speed() { return this.vel.length(); }
  focus() {
    if (this.state === 'ragdoll') { const t = this.rag.torso.body.position; return { x: t.x, y: t.y, z: t.z, yaw: this.crashYaw }; }
    if (this.state === 'foot') return { x: this.wpos.x, y: this.wy, z: this.wpos.z, yaw: this.wyaw };
    return { x: this.pos.x, y: this.y, z: this.pos.z, yaw: this.yaw };
  }

  update(dt) {
    this.bumpCD -= dt; this.lockedHintT -= dt; this.stopT -= dt; this.eatT -= dt;
    this.updateNeeds(dt);
    if (this.state === 'ragdoll') { this.updateRagdoll(dt); return; }
    this.zone = this.findZone();
    if (this.state === 'foot') { this.updateFoot(dt); this.updateVisuals(dt); return; }
    this.updateRide(dt);
  }

  // ---------------- NEEDS ----------------
  updateNeeds(dt) {
    const k = needsLevel();                                              // 0 = off / still learning, 0.5 = relaxed, 1 = full
    if (this.sleeping) { this.energy += 20 * dt; this.hunger -= 0.08 * dt * k; }
    else { this.hunger -= 0.2 * dt * k; this.energy -= 0.14 * dt * k; }
    const floor = k === 1 ? 0 : 8;                                       // relaxed / off: you never pass out
    this.hunger = clamp(this.hunger, floor, 100); this.energy = clamp(this.energy, floor, 100);
    for (const k in this.warnT) this.warnT[k] -= dt;
    if (this.state === 'ragdoll' || this.sleeping) return;
    if (this.hunger <= 0) { this.hunger = 25; this.faint('😵 Fainted from hunger!'); return; }
    if (this.energy <= 0) { this.energy = 25; this.faint(this.state === 'ride' ? '😴 Fell asleep at the wheel!' : '😴 Passed out on the sidewalk!'); return; }
    if (k > 0) {
      this.warn('hunger', this.hunger < 25, '🍔 Hungry! Grab food at a stall or cook at home');
      this.warn('energy', this.energy < 25, '🥱 So sleepy… sleep at home or grab an energy drink');
    }
    if (this.def.tank && fuelOn()) this.warn('fuel', this.state === 'ride' && this.fuel < this.tankCap() * 0.2, `⛽ Low fuel! Take the Refuel task in 📋 Tasks${TOUCH ? '' : ' [T]'}`);
  }
  warn(key, cond, text) { if (cond && !((this.warnT[key] ?? 0) > 0)) { toast(this, text, true); this.warnT[key] = 18; } }
  faint(reason) {
    if (this.state === 'foot') { const s = Math.sin(this.wyaw), c = Math.cos(this.wyaw); this.crash(new THREE.Vector3(s * 2, 2, c * 2), reason); }
    else this.crash(new THREE.Vector3(this.vel.x, 4, this.vel.y), reason);
  }

  // ---------------- ZONES / INTERACTION ----------------
  findZone() {
    const f = this.state === 'foot' ? this.wpos : this.pos;
    for (const z of zones) {
      if (z.mode !== 'any' && z.mode !== this.state) continue;
      if (d2(f.x, f.z, z.x, z.z) < z.r * z.r) return z;
    }
    return null;
  }
  choose(i) {
    const z = this.zone; if (!z || !z.menu || this.state === 'ragdoll') return;
    if (this.state === 'ride' && this.speed() > 3) { toast(this, '✋ Stop first!', true); return; }
    const m = z.menu[i]; if (!m) return;
    if (m.sleep) { this.startSleep(); return; }
    if (save.money < m.cost) { toast(this, `💸 You need $${m.cost}`, true); return; }
    if (m.hunger > 0 && !m.energy && this.hunger > 96) { toast(this, '😮‍💨 Too full to eat!', true); return; }
    save.money -= m.cost;
    this.hunger = Math.min(100, this.hunger + m.hunger); this.energy = Math.min(100, this.energy + m.energy);
    this.eatT = 0.9; sfx('eat');
    toast(this, `${m.icon} Yum! ${m.hunger ? `+${m.hunger}🍔 ` : ''}${m.energy ? `+${m.energy}⚡` : ''}`, true);
  }
  use() {
    if (this.state === 'ragdoll') return;
    if (this.sleeping) { this.wake(); return; }
    if (this.state === 'ride') {
      if (this.speed() > 3 || this.y > groundHeight(this.pos.x, this.pos.z).h + 0.1) { toast(this, '✋ Slow down to hop off', true); return; }
      this.dismount();
    } else {
      const reach = this.def.wheels4 ? 4.2 : 3.2;
      if (d2(this.wpos.x, this.wpos.z, this.pos.x, this.pos.z) > reach * reach) { toast(this, '🚶 Walk back to your ride to hop on', true); return; }
      if (this.held.length) { toast(this, '📦 Your rack is full — deliver those boxes on foot!', true); return; }
      this.mount();
    }
  }
  dismount() {
    const [rx, rz] = this.right();
    // step off toward the kerb (whichever side is nearer a sidewalk)
    let best = null, bd = Infinity;
    const side = this.def.wheels4 ? (RIDE_HALF[this.vk] || 1) + 0.6 : 1.3;   // climb out beside the door, not inside the truck
    for (const s of [1, -1]) {
      const x = this.pos.x + rx * side * s, z = this.pos.z + rz * side * s, l = lotAt(x, z);
      const d = l ? Math.max(Math.abs(x - l.cx), Math.abs(z - l.cz)) : 99;
      if (d < bd) { bd = d; best = [x, z]; }
    }
    this.wpos.set(best[0], 0, best[1]); this.wyaw = this.yaw; this.wv = 0;
    this.vel.set(0, 0); this.vf = 0; this.yawRate = 0;
    this.state = 'foot'; this.riderGroup.visible = false; this.walker.root.visible = true;
    toast(this, `🚶 On foot — press [${USE_KEYS[this.idx]}] next to your ride to hop back on`, true);
  }
  mount() {
    this.state = 'ride'; this.walker.root.visible = false; this.riderGroup.visible = true;
    this.roll = this.rollV = this.pitch = this.pitchV = 0;
  }
  startSleep() {
    if (this.energy > 90) { toast(this, '😳 Not sleepy right now', true); return; }
    this.sleeping = true; this.wv = 0; toast(this, '💤 Zzz… (move to wake up)', true);
  }
  wake(silent = false) {
    this.sleeping = false;
    this.wpos.set(home.bed.x - 2.2, 0, home.bed.z); this.wyaw = -Math.PI / 2;
    if (!silent && this.energy >= 99) toast(this, '☀️ Fully rested!');
  }

  // ---------------- WALKING ----------------
  updateFoot(dt) {
    const inp = readInput(this.idx);
    if (this.sleeping) {
      if (inp.thr || inp.steer) this.wake(true);
      else { if (this.energy >= 100) this.wake(); return; }
    }
    const spd = 6.5 * (this.hunger < 25 ? 0.75 : 1) * (this.energy < 25 ? 0.8 : 1) * (this.held.length ? 0.85 : 1);
    // wet ground outside: you slide to a stop and speed up slowly, and a sharp turn at full run can take your feet out
    const wet = wetAt(this.wpos.x, this.wpos.z);
    this.wyaw -= inp.steer * 3.4 * dt;
    const want = inp.thr > 0 ? spd * inp.thr : inp.thr < 0 ? -2.5 : 0;
    this.wv = lerp(this.wv, want, 1 - Math.exp(-(wet ? 2.6 : 10) * dt));
    if (wet && this.wv > 5 && Math.abs(inp.steer) > 0.6 && Math.random() < dt * (this.held.length ? 0.6 : 0.3)) {
      const s = Math.sin(this.wyaw), c = Math.cos(this.wyaw);
      this.crash(new THREE.Vector3(s * this.wv * 1.2, 4, c * this.wv * 1.2), pick(['Slipped in a puddle!', 'Wet floor!', 'Whoops, slippery!']));
      return;
    }
    const ox = this.wpos.x, oz = this.wpos.z;
    this.wpos.x += Math.sin(this.wyaw) * this.wv * dt; this.wpos.z += Math.cos(this.wyaw) * this.wv * dt;
    collideWalls(this.wpos, 0.35);
    const dx = this.wpos.x - this.pos.x, dz = this.wpos.z - this.pos.z, dd = Math.hypot(dx, dz);
    if (dd < 0.9 && dd > 1e-3) { this.wpos.x = this.pos.x + dx / dd * 0.9; this.wpos.z = this.pos.z + dz / dd * 0.9; }
    if (!isAllowed(this.wpos.x, this.wpos.z)) { this.wpos.x = ox; this.wpos.z = oz; }
    this.wy = groundHeight(this.wpos.x, this.wpos.z, { y: this.wy, vel: { x: Math.sin(this.wyaw) * this.wv, y: Math.cos(this.wyaw) * this.wv } }).h;   // kerbs, driveways, jump ramps (walk up the front only)
    this.walkPhase += this.wv * dt * 2.4;
    this.footStops();
  }
  footStops() {
    if (this.stopT > 0) return;
    const f = this.wpos;
    for (let i = this.held.length - 1; i >= 0; i--) {
      const o = this.held[i].order;
      if (d2(f.x, f.z, o.dest.x, o.dest.z) < 25 || d2(f.x, f.z, o.dest.door.x, o.dest.door.z) < 9) { deliverBox(this, this.held, i); this.stopT = 0.22; return; }
    }
    if (this.held.length && d2(f.x, f.z, this.pos.x, this.pos.z) < 2.8 * 2.8) {
      if (this.stack.length < this.cap()) {
        this.pushBox(this.held.pop()); sfx('load'); this.stopT = 0.2;
        if (!this.held.length) toast(this, `📦 Loaded! [${USE_KEYS[this.idx]}] to hop on`, true);
        return;
      } else this.warn('rackfull', true, '📦 Rack is full! Deliver on foot or drop some off');
    }
    const z = this.zone;
    if (z && z.type === 'counter') {
      const room = Math.min(HOLD_MAX, this.cap() - this.stack.length);
      const here = orders.filter(o => o.rest === z.rest && o.toLoad > 0);
      const o = here.find(o => o.takenBy && o.takenBy.has(this.idx)) || here[0];   // your own tasks first
      if (o && this.held.length < room) {
        if (takeTask(o, this.idx, true)) toast(this, `📋 Task taken: ${o.rest.emoji} ${o.total} box${o.total > 1 ? 'es' : ''}`, true);
        loadBox(this, o, true); this.stopT = 0.3; return;
      }
      if (o && room <= 0) this.warn('rackfull2', true, '📦 Your ride is already full — deliver first!');
    }
    if (this.held.length < HOLD_MAX) for (const fb of fallen) {
      if (fb.body.position.y < 1.6 && d2(fb.body.position.x, fb.body.position.z, f.x, f.z) < 1.5 * 1.5) { scoop(this, fb, true); this.stopT = 0.15; return; }
    }
  }

  // ---------------- RIDING ----------------
  updateRide(dt) {
    const def = this.def, eng = 1 + 0.1 * save.up.engine;
    let maxS = def.maxSpeed * eng, acc = def.accel * eng * (this.hunger < 25 ? 0.75 : 1);
    // 🏜️ deep sand (Dune Town lots, off the dirt roads): bikes bog down, the buggy and 4x4 don't care
    this.onSand = worldOf(districtOf(this.pos.x, this.pos.z)) === 1 && onSlab(this.pos.x, this.pos.z);
    if (this.onSand) { const k = def.sand ?? 0.6; maxS *= k; if (k < 1) acc *= 0.8; }
    const inp = readInput(this.idx);
    this.thr = inp.thr; this.steerIn = inp.steer;                        // (engine sound, steering wheels)
    { const t = duneSample(this.pos.x, this.pos.z), s = Math.sin(this.yaw), c = Math.cos(this.yaw);   // slope under you
      this.slopeF = t && t.h > 0.002 ? t.gx * s + t.gz * c : 0;            // + = uphill ahead
      this.slopeR = t && t.h > 0.002 ? -t.gx * c + t.gz * s : 0; }         // + = ground rises to your right
    if (this.energy < 20) inp.steer = clamp(inp.steer + Math.sin(time * 0.9 + this.idx * 2) * 0.35, -1, 1); // drowsy drift
    // fuel (bike runs on your stomach instead)
    if (def.tank) {
      const burn = fuelOn() ? def.burn * (0.12 + 0.88 * Math.max(0, inp.thr)) * dt : 0;
      this.fuel = Math.max(0, this.fuel - burn);
      if (this.fuel <= 0) {
        maxS = 3.2; acc *= 0.35;
        this.warn('empty', true, `⛽ Out of gas! Push it to a station or press [${this.idx === 0 ? 'R' : 'P'}] to get towed ($20)`);
      }
    } else if (inp.thr > 0) this.hunger -= 0.25 * inp.thr * dt * needsLevel();
    const [fx, fz] = this.fwd(), [rx, rz] = this.right();
    let vf = this.vel.x * fx + this.vel.y * fz, vl = this.vel.x * rx + this.vel.y * rz;
    const prevVf = this.vf;
    const grounded = this.y <= groundHeight(this.pos.x, this.pos.z, this).h + 0.06;
    // Rain (out in the open): wheels spin, brakes lock, steering lags and the back end slides out.
    const wet = wetAt(this.pos.x, this.pos.z);
    if (grounded) {
      if (inp.thr > 0) {
        // realistic pull: strong off the line, tapering off as you near top speed (no more instant top speed)
        const x = clamp(vf / maxS, 0, 1), pull = vf < 0 ? 2.5 : Math.max(0.08, 1 - 0.9 * x ** 1.4);
        if (vf < maxS) vf += acc * pull * inp.thr * dt * (wet ? 0.6 : 1);
      }
      else if (inp.thr < 0) {
        const brake = def.brake * (this.hunger < 25 ? 0.85 : 1);           // brakes stay strong (they don't depend on the engine)
        vf -= (vf > 0.5 ? brake : acc * 0.6) * -inp.thr * dt * (wet ? 0.5 : 1);
        if (wet && vf > 8) {                                             // hard braking on a wet road: the tail kicks out
          this.yawRate += (Math.random() - 0.5) * 9 * dt * (vf / 10);
          this.rollV += (Math.random() - 0.5) * 3 * dt;
        }
      }
      else vf -= Math.sign(vf) * Math.min(Math.abs(vf), (wet ? 1.2 : 3.5) * dt);   // coasts much further when wet
      if (!(inp.thr > 0)) vf -= vf * 0.25 * dt;                         // air + rolling drag when off the throttle
      vf = clamp(vf, -5, Math.max(maxS, Math.min(vf, def.maxSpeed * eng)));
      if (vf > maxS) vf = lerp(vf, maxS, 1 - Math.exp(-1.5 * dt));
      vl *= Math.exp(-(wet ? 1.1 : 10) * dt);                               // side grip
      // 🏜️ hills: gravity slows you climbing and pushes you downhill (only with the wheels on the ground)
      if (this.slopeF && !this.airT) vf -= 9 * this.slopeF / Math.hypot(1, this.slopeF) * dt;
      const steerAmt = def.turn * clamp(Math.abs(vf) / 4, 0, 1) * (1 - 0.35 * clamp(vf / maxS, 0, 1)) * (wet ? 0.85 : 1);
      this.yawRate = lerp(this.yawRate, -inp.steer * steerAmt * Math.sign(vf || 1), 1 - Math.exp(-(wet ? 4 : 12) * dt));
      if (wet && Math.abs(vf) > 6) {
        // cornering fast throws you sideways (drift) and the stack sways with every slip
        vl += -inp.steer * Math.sign(vf) * Math.abs(vf) * 0.35 * dt;
        this.rollV += (Math.random() - 0.5) * Math.abs(vf) * 0.4 * dt * (1 + 0.1 * this.stack.length);
      }
      if (wet && this.bumpCD <= 0 && Math.abs(vf) > 5) for (const pu of puddles) {   // puddles: aquaplane sideways
        if (d2(pu.x, pu.z, this.pos.x, this.pos.z) > pu.r * pu.r) continue;
        const k = (Math.random() < 0.5 ? -1 : 1);
        vl += k * Math.abs(vf) * 0.35; this.yawRate += k * 1.6; this.rollV += k * (0.6 + 0.06 * this.stack.length);
        this.bumpCD = 0.8; sfx('drop'); toast(this, '💦 Aquaplaning!', true); break;
      }
    } else this.yawRate = lerp(this.yawRate, -inp.steer * 1.2, 1 - Math.exp(-4 * dt));
    this.yaw += this.yawRate * dt;
    const [nfx, nfz] = this.fwd(), [nrx, nrz] = this.right();
    this.vel.set(nfx * vf + nrx * vl, nfz * vf + nrz * vl);
    this.vf = vf;

    if (!rideAllowed(this.pos.x, this.pos.z, this.yaw, this.vk)) {                 // turned on the spot with the nose into the edge: ease back in
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      fit: for (const k of [0.1, 0.2, 0.35, 0.5, 0.7, 0.9, 1.2, 1.6, 2.1]) for (const g of [-1, 1]) {
        if (rideAllowed(this.pos.x + s * k * g, this.pos.z + c * k * g, this.yaw, this.vk)) { this.pos.x += s * k * g; this.pos.z += c * k * g; break fit; }
      }
    }
    const px = this.pos.x, pz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    if (this.collideLots()) return;
    if (!rideAllowed(this.pos.x, this.pos.z, this.yaw, this.vk)) {
      // the hedge / tape fence: hit it hard and you go over the bars like any wall; otherwise slide along it
      const zBlocked = rideAllowed(this.pos.x, pz, this.yaw, this.vk), xBlocked = !zBlocked && rideAllowed(px, this.pos.z, this.yaw, this.vk);
      const into = zBlocked ? Math.abs(this.vel.y) : xBlocked ? Math.abs(this.vel.x) : this.speed();
      if (into > (this.def.crash || CRASH_SPEED) && this.y - groundHeight(this.pos.x, this.pos.z).h < 1) {
        // the bike stops dead at the hedge, but you keep going: thrown forward, up and over it (you get back up inside town)
        this.pos.x = px; this.pos.z = pz;
        this.crash(new THREE.Vector3(this.vel.x * 0.9, 7 + this.speed() * 0.35, this.vel.y * 0.9), pick(['Over the hedge!', 'Hedge launch!', 'Yeeeet!']), { speed: this.speed(), dir: [this.vel.x, this.vel.y] });
        return;
      }
      if (zBlocked) { this.pos.z = pz; this.vel.y *= -0.2; }
      else if (xBlocked) { this.pos.x = px; this.vel.x *= -0.2; }
      else { this.pos.x = px; this.pos.z = pz; this.vel.multiplyScalar(-0.3); }
      if (this.lockedHintT <= 0) {
        const d = districtOf(this.pos.x + this.vel.x * 4, this.pos.z + this.vel.y * 4);
        if (!save.districts[d]) toast(this, `🔒 ${DISTRICTS[d].name} is locked — open the shop [B]`, true);
        this.lockedHintT = 3;
      }
    } else this.lastSafe.set(this.pos.x, 0, this.pos.z);

    const gh = groundHeight(this.pos.x, this.pos.z, this);
    const sv = gh.slopeVy(this.vel);
    // on the dunes the wheels follow the ground DOWN a slope too (instead of hopping off every frame)…
    const stick = gh.terrain ? Math.max(0, -sv) * dt * 1.8 : 0;
    // …but come over a sharp crest fast and you take off
    let crest = false;                                                     // look ~0.12 s ahead: does the ground fall away?
    if (gh.terrain && !this.airT && Math.abs(vf) > 12) {
      const a = duneSample(this.pos.x + this.vel.x * 0.15, this.pos.z + this.vel.y * 0.15);
      if (a) crest = sv > 1.5 && sv - (this.vel.x * a.gx + this.vel.y * a.gz) > 5;   // (climbing fast over a sharp top: you fly off it)
      if (crest) { this.y = Math.max(this.y, gh.h) + 0.02; this.vy = Math.max(this.vy, sv) + 0.6; }   // leave the crest with your climbing speed
    }
    if (!(gh.terrain && this.airT) && this.y <= gh.h + 0.06 + stick && !crest) {   // (in the air over the dunes you only come down by landing)
      const step = gh.h - this.y;
      if (!gh.terrain && step > 0.15 && Math.abs(vf) > 2.5) {      // hopped up a kerb: jolt the stack
        const k = Math.min(1, Math.abs(vf) / 15);
        this.rollV += (Math.random() < 0.5 ? -1 : 1) * k * (1.2 + 0.12 * this.stack.length); this.pitchV += k * 2.2;
        vf *= 0.85; this.vel.multiplyScalar(0.85); if (this.bumpCD <= 0) { sfx('bump'); this.bumpCD = 0.3; }
        if (this.sus) { this.sus.pv -= k * 1.6; this.sus.rv += (Math.random() - 0.5) * k * 1.2; }   // the springs soak up the kerb
      }
      this.y = gh.h; this.vy = sv; this.airT = 0;
    } else {
      if (!this.airT) this.airBoxes = this.stack.length;
      this.airT = (this.airT || 0) + dt;
      this.vy -= 24 * dt; this.y += this.vy * dt;
      if (this.y < gh.h) {
        const impact = sv - this.vy; this.y = gh.h; this.vy = sv;          // (landing on a downslope is softer)
        if (impact > 15) { this.crash(new THREE.Vector3(this.vel.x, 5, this.vel.y), 'Faceplant landing!'); return; }
        if (impact > 3) { this.rollV += (Math.random() - 0.5) * impact * 0.9; this.pitchV -= impact * 0.35; sfx('bump'); }
        if (this.sus && impact > 1) { this.sus.pv += impact * 0.09; this.sus.rv += (Math.random() - 0.5) * impact * 0.06; }   // landing: the body bottoms out and bounces
        if (this.airT > 0.55) {                                            // 🛫 big air (a ramp jump, not a kerb hop)
          toast(this, `🛫 Big air! ${this.airT.toFixed(1)} s`, true);
          if (this.airBoxes >= 3 && this.stack.length >= 3) chal('air', 1);
        }
        this.airT = 0;
      }
    }
    if (this.bumpCD <= 0 && this.y < 0.1 && Math.abs(vf) > 4) for (const ph of potholes) {
      if (d2(ph.x, ph.z, this.pos.x, this.pos.z) < 1.3) {
        this.rollV += (Math.random() < 0.5 ? -1 : 1) * Math.abs(vf) * 0.07 * (0.6 + 0.08 * this.stack.length); this.pitchV += Math.abs(vf) * 0.06;
        this.bumpCD = 0.5; sfx('bump'); break;
      }
    }

    // ---- stack balance physics ----
    const n = this.stack.length;
    const stab = def.stab * (1 + 0.18 * save.up.gyro);
    const Kr = 18 * stab - 1.55 * n, Kp = 22 * stab - 0.7 * n;
    const sus = 0.05 * (0.5 + 0.13 * n) / Math.sqrt(stab);
    const longAcc = (vf - prevVf) / Math.max(dt, 1e-3);
    this.longAcc = lerp(this.longAcc || 0, clamp(longAcc, -40, 40), 1 - Math.exp(-10 * dt));   // (suspension squat / dive)
    this.lean = lerp(this.lean, inp.lean, 1 - Math.exp(-10 * dt));
    const sail = this.stack.some(b => b.order.kind === 'pizza') ? 1.8 : 1;   // the giant pizza box acts like a sail
    const wind = (events.wind ? events.windDir * (0.8 + 0.8 * Math.sin(time * 1.7)) * (0.4 + 0.08 * n) : 0) * sail;
    this.wobT = (this.wobT || 0) - dt;
    if (this.wobT <= 0) { this.wobTarget = rand(-1, 1); this.wobT = rand(0.25, 0.7); }
    this.wob = lerp(this.wob || 0, this.wobTarget, 1 - Math.exp(-4 * dt));
    const noise = this.wob * 1.3 * (0.3 + 0.09 * n) * clamp(Math.abs(vf) / 12, 0, 1.6) * (wet ? 1.8 : 1) * (this.energy < 25 ? 1.6 : 1) * sail;
    const SUB = 4, h = dt / SUB;
    for (let i = 0; i < SUB; i++) {
      const ra = -Kr * this.roll - 3.4 * this.rollV + vf * this.yawRate * sus * 1.3 + this.lean * (3 + 0.25 * n) + noise + wind
        - (this.slopeR || 0) * (4 + 0.4 * n);                              // side slopes: the tower wants to slide downhill
      this.rollV += ra * h; this.roll += this.rollV * h;
      const pa = -Kp * this.pitch - 3.2 * this.pitchV - clamp(longAcc, -40, 40) * sus * 0.9;
      this.pitchV += pa * h; this.pitch += this.pitchV * h;
    }
    // 🍜 soup sloshes out when the tower leans
    const tiltX = Math.max(Math.abs(this.roll) - 0.22, Math.abs(this.pitch) - 0.28, 0);
    if (tiltX > 0) {
      const soups = new Set(this.stack.filter(b => b.order.kind === 'soup').map(b => b.order));
      for (const o of soups) o.spill = Math.min(1, o.spill + tiltX * dt * 1.6);
      if (soups.size && time - (this.spillT || -9) > 1.5) { toast(this, '🍜 The soup is spilling!', true); this.spillT = time; }
    }
    if (n > 0 && Math.abs(this.roll) > 0.55) { this.dropTop(Math.sign(this.roll)); this.roll *= 0.6; this.rollV *= 0.4; }
    if (n > 0 && Math.abs(this.pitch) > 0.62) { this.dropTop(0, Math.sign(this.pitch)); this.pitch *= 0.6; this.pitchV *= 0.4; }
    if (Math.abs(this.roll) > 1.0) { this.crash(new THREE.Vector3(this.vel.x, 3, this.vel.y), 'Tipped over!'); return; }
    this.roll = clamp(this.roll, -1.2, 1.2); this.pitch = clamp(this.pitch, -0.9, 0.9);

    if (this.zone && this.zone.type === 'gas') this.refuel(dt); else this.fuelBill = 0;
    this.handleStops(dt);
    this.updateVisuals(dt);
  }

  refuel(dt) {
    if (!this.def.tank) { this.warn('bikegas', true, '🚲 Bikes run on snacks, not gas!'); return; }
    if (this.speed() > 2) return;
    const cap = this.tankCap(); if (this.fuel >= cap - 0.01) return;
    if (save.money <= 0 && this.fuelDebt <= 0) { this.warn('nocash', true, '💸 No cash for gas! Deliver something first'); return; }
    const add = Math.min(6 * dt, cap - this.fuel);
    this.fuel += add; this.fuelDebt += add * GAS_PRICE; this.fueling = 0.3;
    while (this.fuelDebt >= 1 && save.money > 0) { save.money--; this.fuelDebt--; this.fuelBill++; }
    if (this.fuel >= cap - 0.01) { toast(this, `⛽ Tank full! -$${this.fuelBill}`, true); this.fuelBill = 0; sfx('coin'); }
  }

  collideLots() {   // sidewalks and lots are drivable; buildings, counters, pumps, carts etc. are not
    // The ride's hitbox is its real shape: a slim capsule (handlebar / rack half-width) from the front tyre to the back of
    // the rack, sampled as 5 small circles along its length. (It used to be one fat 0.75 m circle round the middle, so you
    // hit poles half a metre off to the side while your front wheel could go straight into them.)
    const [front, back] = RIDE_EXTENT[this.vk] || [1.1, 1.2], r = RIDE_HALF[this.vk] || RIDE_HALF_W;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const keys = new Set([lotKey(this.pos.x, this.pos.z), lotKey(this.pos.x + fx * front, this.pos.z + fz * front), lotKey(this.pos.x - fx * back, this.pos.z - fz * back)]);
    const list = keys.size === 1 ? walls.get([...keys][0]) : [...new Set([...keys].flatMap(k => walls.get(k) || []))];
    if (!list || !list.length) return false;
    let nx = 0, nz = 0, hit = false, thin = false;
    for (let k = 0; k < 5; k++) {
      const o = (front - r) - (front + back - 2 * r) * k / 4;              // offset of this circle along the ride
      for (const w of list) {
        if (w.y0 > this.y + 1.5 || w.y1 < this.y + 0.15) continue;     // overhead lintels / canopies, or jumped over it
        const sx = this.pos.x + fx * o, sz = this.pos.z + fz * o;
        const cx = clamp(sx, w.x0, w.x1), cz = clamp(sz, w.z0, w.z1);
        let dx = sx - cx, dz = sz - cz, d = Math.hypot(dx, dz), push;
        if (d >= r) continue;
        if (d < 1e-4) {   // this part of the ride got inside: push out through the nearest face
          const l = sx - w.x0, rr = w.x1 - sx, t = sz - w.z0, b = w.z1 - sz, m = Math.min(l, rr, t, b);
          [dx, dz] = m === l ? [-1, 0] : m === rr ? [1, 0] : m === t ? [0, -1] : [0, 1]; push = m + r;
        } else { dx /= d; dz /= d; push = r - d; }
        this.pos.x += dx * push; this.pos.z += dz * push;
        nx = dx; nz = dz; hit = true;
        if (w.x1 - w.x0 < 0.9 && w.z1 - w.z0 < 0.9) thin = true;           // lamp post, tree trunk, hydrant, sign…
      }
    }
    if (!hit) return false;
    const impact = -(this.vel.x * nx + this.vel.y * nz);
    // a pole catches your handlebar / footpeg: even a glancing hit at speed throws you off (a wall you'd just scrape along)
    const poleCrash = thin && !this.def.wheels4 && this.speed() > 8 && impact > 2.5;   // (a truck just thumps a pole)
    if ((impact > (this.def.crash || CRASH_SPEED) || poleCrash) && this.y < 1) {
      if (poleCrash && impact <= CRASH_SPEED) {
        this.crash(new THREE.Vector3(this.vel.x * 0.55 + nx * 2, 6 + this.speed() * 0.3, this.vel.y * 0.55 + nz * 2), pick(['Clipped a pole!', 'Pole dance!', 'BONK!']), { speed: this.speed(), dir: [this.vel.x, this.vel.y] });
        return true;
      }
      // the wall stops the part of your speed that went into it (plus a little bounce back); the rest (sliding along it) carries on
      const bx = this.vel.x + nx * impact * 1.2, bz = this.vel.y + nz * impact * 1.2;
      this.crash(new THREE.Vector3(bx, 6 + impact * 0.4, bz), pick(['SPLAT!', 'Wall says hi', 'BONK!', 'Parkour fail']), { speed: this.speed(), dir: [this.vel.x, this.vel.y] });
      return true;
    }
    if (impact > 0) {
      this.vel.x += nx * impact * 1.3; this.vel.y += nz * impact * 1.3;
      this.rollV += (Math.random() - 0.5) * impact * 0.9; this.vel.multiplyScalar(0.7);
      if (impact > 3) sfx('bump');
    }
    return false;
  }

  handleStops() {
    if (this.stopT > 0) return;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const o = this.stack[i].order;
      if (d2(this.pos.x, this.pos.z, o.dest.x, o.dest.z) < 5 * 5) { deliverBox(this, this.stack, i); this.stopT = 0.22; return; }
    }
    if (this.stack.length < this.cap() && this.speed() < 8) {
      for (const f of fallen) {
        if (f.body.position.y < 1.6 && d2(f.body.position.x, f.body.position.z, this.pos.x, this.pos.z) < 2.6 * 2.6) {
          scoop(this, f); this.stopT = 0.15; return;
        }
      }
    }
  }

  pushBox(box) {
    box.jx = rand(-0.06, 0.06); box.jz = rand(-0.06, 0.06); box.jr = rand(-0.2, 0.2);
    boxScale(box); box.mesh.visible = true;
    this.stack.push(box); this.rack.add(box.mesh);
    if (this.state === 'ride') this.rollV += (Math.random() - 0.5) * (box.order.kind === 'pizza' ? 2 : 0.8);
  }
  holdBox(box) {
    box.jr = rand(-0.15, 0.15); boxScale(box); box.mesh.visible = true;
    this.held.push(box); this.walker.hold.add(box.mesh);
  }
  throwBox(box, vel) {
    box.mesh.getWorldPosition(_v3); box.mesh.getWorldQuaternion(_q);
    if (box.order.kind === 'cake') { smashCake(this, box, _v3); return false; }   // fragile: it doesn't survive the fall
    scene.add(box.mesh); box.mesh.position.copy(_v3); box.mesh.quaternion.copy(_q);
    spawnFallen(box, _v3, _q, vel); sfx('drop');
    return true;
  }
  dropTop(dirR, dirF = 0) {
    const box = this.stack.pop(); if (!box) return;
    const [rx, rz] = this.right(), [fx, fz] = this.fwd();
    const kept = this.throwBox(box, new CANNON.Vec3(this.vel.x + rx * dirR * 3.5 + fx * dirF * 3, 2.5 + Math.random() * 2, this.vel.y + rz * dirR * 3.5 + fz * dirF * 3));
    if (kept && this.state === 'ride') toast(this, '📦 Box fell! Scoop it up', true);
  }
  dropHeld() {
    const box = this.held.pop(); if (!box) return;
    const s = Math.sin(this.wyaw), c = Math.cos(this.wyaw);
    this.throwBox(box, new CANNON.Vec3(s * (2 + this.wv) + rand(-1, 1), 3 + Math.random() * 2, c * (2 + this.wv) + rand(-1, 1)));
  }

  updateVisuals(dt) {
    // the ride (driven or parked)
    this.root.position.set(this.pos.x, this.y, this.pos.z);
    this.root.rotation.y = this.yaw;
    // the whole ride banks: into turns, and when you lean (Q / E, lean buttons) the bike leans over with you.
    // Standing still it only tips a little (as if you'd put a foot down).
    const LEAN_TILT = { scooter: 0.24, bike: 0.22, moto: 0.32, dirt: 0.34 }[this.vk] || 0.25;
    const moving = clamp(Math.abs(this.vf) / 4, 0, 1);
    const car = this.def.wheels4;
    const bank = this.state !== 'ride' || car ? 0                          // (4 wheels: the SUSPENSION rolls the body, below)
      : clamp(-this.yawRate * this.vf * 0.018 + this.lean * LEAN_TILT * (0.4 + 0.6 * moving), -0.5, 0.5);
    // on the dunes the whole ride pitches with the slope (nose up climbing) and 4-wheelers also roll with side slopes
    const onGround = this.state === 'ride' && !this.airT, sF = onGround ? this.slopeF || 0 : 0, sR = onGround ? this.slopeR || 0 : 0;
    this.tilt.rotation.z = lerp(this.tilt.rotation.z, bank + (car ? -Math.atan(sR) : 0), 1 - Math.exp(-8 * dt));
    const pitchTo = this.airT ? -this.vy * 0.03 : sF ? -Math.atan(sF) : this.y > 0.2 ? -this.vy * 0.03 : 0;   // (jump ramps: nose up the ramp)
    this.tilt.rotation.x = lerp(this.tilt.rotation.x, pitchTo, 1 - Math.exp(-(this.airT ? 6 : 10) * dt));
    this.riderGroup.rotation.z = car ? this.lean * 0.05 + this.roll * 0.06 : this.lean * 0.18 + this.roll * 0.25;   // a biker hangs off; a driver stays in the seat
    if (this.state === 'ride') this.poseRider(dt);
    // 🚙 SUSPENSION (4-wheelers): the wheels stay planted while the sprung part (body, driver, cargo bed) rolls and pitches
    // on springs: lean left / right and the truck leans with you; it rolls out of corners, squats when you accelerate,
    // dives when you brake, and bounces after kerbs and landings.
    const S = this.sus;
    if (car && S) {
      const ride = this.state === 'ride';
      const tR = ride ? clamp(this.lean * 0.11 + this.yawRate * this.vf * 0.007, -0.17, 0.17) : 0;
      const tP = ride ? clamp(-(this.longAcc || 0) * 0.0045, -0.07, 0.07) : 0;
      const K = 75, C = 8.5;                                               // spring stiffness, damping (a little bouncy)
      S.rv += (K * (tR - S.r) - C * S.rv) * dt; S.r = clamp(S.r + S.rv * dt, -0.25, 0.25);
      S.pv += (K * (tP - S.p) - C * S.pv) * dt; S.p = clamp(S.p + S.pv * dt, -0.12, 0.12);
      const pivY = WHEEL_R[this.vk] || 0.4, e = _eul.set(S.p, 0, S.r);     // pivot round the axle height
      const place = (o, bx, by, bz, extraZ = 0) => {
        _v3.set(bx, by - pivY, bz).applyEuler(e); o.position.set(_v3.x, _v3.y + pivY, _v3.z); o.rotation.set(S.p, o.rotation.y, S.r + extraZ);
      };
      if (this.vmesh.userData.body) place(this.vmesh.userData.body, 0, 0, 0);
      place(this.riderGroup, ...this.def.rider, this.riderGroup.rotation.z);
      place(this.rack, ...this.def.rack);
    }
    this.steerVis = lerp(this.steerVis || 0, this.state === 'ride' ? -(this.steerIn || 0) * 0.5 : 0, 1 - Math.exp(-10 * dt));   // + steer = right = wheels toward -x
    for (const w of this.vmesh.userData.wheels) {
      w.piv.rotation.x += this.vf / w.r * dt;
      if (car && w.front) w.piv.rotation.y = this.steerVis;                // front wheels turn with the steering
    }
    if (this.state !== 'ride') { this.roll = lerp(this.roll, 0, 1 - Math.exp(-4 * dt)); this.pitch = lerp(this.pitch, 0, 1 - Math.exp(-4 * dt)); }
    const n = this.stack.length; let x = 0, y = 0, z = 0;
    for (let i = 0; i < n; i++) {
      const b = this.stack[i], f = (i + 1) / Math.max(n, 1);
      const a = this.roll * (0.35 + 1.1 * f), p = this.pitch * (0.35 + 1.1 * f), hh = BOX_H * (b.hk || 1) / 2;
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
      b.mesh.position.set(x + b.jx, y, z + b.jz); b.mesh.rotation.set(p, b.jr, a);
      x -= Math.sin(a) * hh; z += Math.sin(p) * hh; y += Math.cos(a) * Math.cos(p) * hh;
    }
    // the walker
    if (this.state === 'foot') {
      const W = this.walker;
      if (this.sleeping) {
        W.root.position.set(home.bed.x, 1.12, home.bed.z - 0.4); W.root.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ');
        W.legL.rotation.x = W.legR.rotation.x = W.armL.rotation.x = W.armR.rotation.x = 0;
        W.elbowL.rotation.x = W.elbowR.rotation.x = -0.25;                 // relaxed, slightly bent
      } else {
        W.root.position.set(this.wpos.x, this.wy, this.wpos.z); W.root.rotation.set(0, this.wyaw, 0, 'YXZ');
        const s = Math.sin(this.walkPhase) * 0.7 * clamp(Math.abs(this.wv) / 3, 0, 1);
        W.legL.rotation.x = s; W.legR.rotation.x = -s;
        if (this.held.length) {                                            // hugging the boxes: upper arms forward, forearms wrapped round
          W.armL.rotation.x = W.armR.rotation.x = -0.75 + Math.abs(s) * 0.05;
          W.elbowL.rotation.x = W.elbowR.rotation.x = -0.95;
        } else if (this.eatT > 0) {                                        // hand up to the mouth, chewing
          swingArms(W, s, clamp(Math.abs(this.wv) / 3, 0, 1));
          W.armR.rotation.x = -0.55; W.elbowR.rotation.x = -2.25 + Math.sin(time * 20) * 0.12;
        } else swingArms(W, s, 0.4 + 0.6 * clamp(Math.abs(this.wv) / 4, 0, 1));
        this.held.forEach((b, i) => { b.mesh.position.set(0, i * BOX_H + BOX_H / 2 - 0.1, Math.abs(s) * 0.05); b.mesh.rotation.set(0, b.jr, s * 0.08 * (i + 1)); });
      }
    }
    // GPS route on the minimap (replaces the floating arrow): recomputed a few times a second
    this.arrow.visible = false;
    this.routeT = (this.routeT || 0) - dt;
    if (this.routeT <= 0) {
      this.routeT = 0.2;
      const t = this.sleeping ? null : this.target(), fo = this.focus();
      this.route = t ? { pts: routePoints(fo, t, this.state === 'ride'), color: t.color } : null;
    }
  }

  target() {
    const f = this.state === 'foot' ? this.wpos : this.pos;
    let best = null, bd = Infinity;
    const consider = (x, z, color) => { const d = d2(x, z, f.x, f.z); if (d < bd) { bd = d; best = { x, z, color }; } };
    // The arrow only guides you to tasks you've taken (📋 Tasks). No task -> no arrow.
    if (robbery && robbery.takenBy.has(this.idx)) {
      const R = robbery, L = R.loot;
      if (R.state === 'robbing' || R.state === 'flee') return { x: R.robber.x, z: R.robber.z, color: 0xd62828 };   // chase the robber
      if (R.state === 'return' && L.carrier === this) return { x: R.victim.x, z: R.victim.z, color: 0x2b9348 };    // take it back
      if (R.state === 'return' && !L.carrier) return { x: L.x, z: L.z, color: 0xe07a1f };                           // go grab it
    }
    const mine = orders.filter(o => o.takenBy && o.takenBy.has(this.idx));
    const svc = Object.keys(SERVICE).find(k => this.svc[k]);
    if (this.state === 'foot') {
      if (this.held.length) {
        for (const b of this.held) if (d2(f.x, f.z, b.order.dest.x, b.order.dest.z) < 30 * 30) consider(b.order.dest.x, b.order.dest.z, b.order.color);
        if (best) return best;
        return { x: this.pos.x, z: this.pos.z, color: 0xffffff };
      }
      if (svc === 'sleep' && d2(f.x, f.z, home.bed.x, home.bed.z) < 45 * 45) return { x: home.bed.x, z: home.bed.z, color: SERVICE.sleep.color };
      if (svc === 'food') for (const z of zones) if ((z.type === 'stall' || z.type === 'kitchen') && d2(f.x, f.z, z.x, z.z) < 30 * 30) consider(z.x, z.z, SERVICE.food.color);
      for (const o of mine) if (o.toLoad > 0 && d2(f.x, f.z, o.rest.counter.x, o.rest.counter.z) < 45 * 45) consider(o.rest.counter.x, o.rest.counter.z, 0xff9f1c);
      if (best || this.zone) return best;
      if (mine.length || svc || this.stack.length) return { x: this.pos.x, z: this.pos.z, color: 0xffffff };   // back to your ride
      return null;
    }
    if (svc) { for (const [x, z] of SERVICE[svc].spots(this)) consider(x, z, SERVICE[svc].color); if (best) return best; }
    if (this.stack.length) { for (const b of this.stack) consider(b.order.dest.x, b.order.dest.z, b.order.color); return best; }
    for (const fb of fallen) if (fb.box.order.takenBy && fb.box.order.takenBy.has(this.idx)) consider(fb.body.position.x, fb.body.position.z, 0xffffff);
    if (best && bd < 40 * 40) return best;
    best = null; bd = Infinity;
    for (const o of mine) if (o.toLoad > 0) consider(o.rest.pickup.x, o.rest.pickup.z, 0xff9f1c);
    return best;
  }

  // ---------------- RAGDOLL ----------------
  crash(vel, reason, how = null) {                                        // how: { speed, dir } of the ride when it isn't the throw itself (walls)
    if (this.state === 'ragdoll') return;
    const fromFoot = this.state === 'foot';
    if (this.sleeping) this.wake(true);
    this.crashFrom = fromFoot ? 'foot' : 'ride'; this.crashYaw = fromFoot ? this.wyaw : this.yaw;
    this.state = 'ragdoll'; this.crashT = 0; this.crashReason = reason;
    save.ragdolls++; sfx('crash'); this.shake = 1;   // camera jolt
    for (const o of new Set([...this.stack, ...this.held].map(b => b.order))) o.crashes++;   // costs those orders their ⭐
    if ((this.combo || 0) >= 2) toast(this, `💔 Combo ×${this.combo} lost`, true);
    this.combo = 0;
    const hit = how?.speed ?? Math.hypot(vel.x, vel.z);
    if (players.length === 1) { slowmo = slowmoLen = hit > 12 ? 0.55 : 0.35; }   // a quick slow-mo beat, then back to full speed
    const st = fromFoot ? this.wpos : this.pos;
    this.flight = { x0: st.x, z0: st.z, max: 0 }; this.ragWreckOn = false;
    if (fromFoot) { while (this.held.length) this.dropHeld(); this.walker.root.visible = false; }
    else { while (this.stack.length) this.dropTop((Math.random() - 0.5) * 3, 1.5); this.riderGroup.visible = false; }
    this.arrow.visible = false;
    const L = fromFoot ? riderLayout(0, 0, -0.3, -0.3) : riderLayout(this.def.leg);
    const yawQ = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), this.crashYaw);
    const base = fromFoot ? new CANNON.Vec3(this.wpos.x, this.wy, this.wpos.z) : new CANNON.Vec3(this.pos.x, this.y + this.def.rider[1], this.pos.z);
    const riderZ = fromFoot ? 0 : this.def.rider[2];
    const sizes = RAG_SIZES;
    const mass = RAG_MASS;
    const parts = this.rag = {};
    const meshes = makeRiderParts(this.pc);
    // Convincing launch: the faster you were going, the higher you go (a stop-and-flop stays a flop), and the body
    // pitches head-first over the bars in the direction of the throw: upper body flung ahead, legs trailing, one
    // shared head-over-heels spin instead of every limb spinning its own random way.
    const moving = !fromFoot && hit > 4;
    const up = moving ? Math.min(18, vel.y * 1.15 + hit * 0.25) : vel.y;
    const [ex, ez] = how?.dir || [vel.x, vel.z], el = Math.hypot(ex, ez);
    const dx = el > 0.1 ? ex / el : 0, dz = el > 0.1 ? ez / el : 0;     // the direction you were going
    const spin = moving ? hit * 0.42 : 2, side = rand(-1.2, 1.2);          // rad/s about the sideways axis (+ a little twist)
    const UPPER_PARTS = ['head', 'torso', 'armL', 'armR', 'foreL', 'foreR'];
    for (const n of Object.keys(L)) {
      const [lp, rx] = L[n];
      const shape = n === 'head' ? new CANNON.Sphere(0.2) : new CANNON.Box(new CANNON.Vec3(...sizes[n]));
      // drivers start a bit higher (out of the seat, over the door / cage) and on their own side of the cab
      const car4 = !fromFoot && this.def.wheels4;
      const local = new CANNON.Vec3(lp[0] + (car4 ? this.def.rider[0] : 0), lp[1] + (car4 ? 0.35 : 0), lp[2] + riderZ);
      const pos = yawQ.vmult(local).vadd(base);
      const q = yawQ.mult(new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(1, 0, 0), rx));
      const b = new CANNON.Body({ mass: mass[n], shape, position: pos, quaternion: q, linearDamping: 0.05, angularDamping: 0.2,
        collisionFilterGroup: G_RAG, collisionFilterMask: G_STATIC | G_BOX | (car4 ? 0 : G_WRECK) });   // (a driver ignores the cab for a moment)
      const fl = moving ? (UPPER_PARTS.includes(n) ? 1 : -0.7) * hit * 0.14 : 0;   // upper body ahead, legs behind
      b.velocity.set(vel.x + dx * fl + rand(-0.5, 0.5), up + (n === 'head' ? hit * 0.05 : 0) + rand(0, 0.8), vel.z + dz * fl + rand(-0.5, 0.5));
      if (moving) b.angularVelocity.set(dz * spin + rand(-1, 1), side, -dx * spin + rand(-1, 1));   // tumble forward, top first
      else b.angularVelocity.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
      world.addBody(b); scene.add(meshes[n]); trackDyn(b, meshes[n]);
      parts[n] = { body: b, mesh: meshes[n] };
    }
    const P = (a, pa, b, pb) => { const c = new CANNON.PointToPointConstraint(parts[a].body, new CANNON.Vec3(...pa), parts[b].body, new CANNON.Vec3(...pb)); world.addConstraint(c); return c; };
    const C = (a, pa, b, pb, angle) => {
      const c = new CANNON.ConeTwistConstraint(parts[a].body, parts[b].body, { pivotA: new CANNON.Vec3(...pa), pivotB: new CANNON.Vec3(...pb),
        axisA: new CANNON.Vec3(0, 1, 0), axisB: new CANNON.Vec3(0, 1, 0), angle, twistAngle: 0.6 });
      world.addConstraint(c); return c;
    };
    this.ragCons = [
      C('torso', [0, 0.3, 0], 'head', [0, -0.2, 0], 0.6),
      P('torso', [0.31, 0.24, 0], 'armL', [0, UPPER / 2, 0]),
      P('torso', [-0.31, 0.24, 0], 'armR', [0, UPPER / 2, 0]),
      elbowJoint(parts, 'armL', 'foreL'), elbowJoint(parts, 'armR', 'foreR'),
      P('torso', [0.12, -0.3, 0], 'legL', [0, 0.32, 0]),
      P('torso', [-0.12, -0.3, 0], 'legR', [0, 0.32, 0]),
    ];
    this.wreckBody = null;
    if (!fromFoot) {
      this.wreck = new THREE.Group(); scene.add(this.wreck);
      this.vmesh.removeFromParent(); this.wreck.add(this.vmesh); this.vmesh.position.set(0, -0.5, 0);
      // the ride's physics "skeleton": frame + two real wheels + handlebars, so it tumbles, rolls and smacks into things properly
      const wb = new CANNON.Body({ mass: RIDE_SKELETON[this.vk]?.mass || 6, position: new CANNON.Vec3(this.pos.x, this.y + 0.5, this.pos.z), quaternion: yawQ,
        collisionFilterGroup: G_WRECK, collisionFilterMask: G_STATIC | G_BOX | G_RAG | G_WRECK });
      addRideSkeleton(wb, this.vk);
      wb.velocity.set(vel.x * 0.45, 2 + (moving ? hit * 0.12 : 0), vel.z * 0.45);
      if (moving) wb.angularVelocity.set(dz * hit * 0.25 + rand(-1, 1), rand(-1.5, 1.5), -dx * hit * 0.25 + rand(-1, 1));   // the bike flips forward too
      else wb.angularVelocity.set(rand(-4, 4), rand(-3, 3), rand(-6, 6));
      world.addBody(wb); trackDyn(wb, this.wreck); this.wreckBody = wb;
    }
    toast(this, `💥 ${reason}`);
  }

  updateRagdoll(dt) {
    this.crashT += dt;
    if (this.crashT > 0.45 && !this.ragWreckOn) {                         // thrown clear of the cab: the wreck is solid to you again
      this.ragWreckOn = true; for (const pt of Object.values(this.rag)) pt.body.collisionFilterMask |= G_WRECK;
    }
    const tp = this.rag.torso.body.position;
    if (this.flight) this.flight.max = Math.max(this.flight.max, Math.hypot(tp.x - this.flight.x0, tp.z - this.flight.z0));
    const ready = this.crashT > 1.6;
    const inp = readInput(this.idx);
    if ((ready && inp.thr > 0) || this.crashT > 4.5) { this.respawn(); return; }
    this.panel && (this.panel.crash.textContent = ready ? `Press ${this.idx === 0 ? 'W' : 'I'} to get up` : '');
  }

  respawn() {
    const t = this.rag.torso.body.position, tx = t.x, tz = t.z;
    // 🤸 how far did you fly?
    const fl = this.flight?.max || 0; this.flight = null;
    if (fl >= 4) {
      chal('fly', Math.round(fl * 10) / 10);
      if (fl > save.bestFlight) { save.bestFlight = Math.round(fl * 10) / 10; if (fl >= 8) banner(`🏆 New longest ragdoll flight: ${fl.toFixed(1)} m!`, 4); else toast(this, `🤸 Flew ${fl.toFixed(1)} m (new best!)`); }
      else toast(this, `🤸 Flew ${fl.toFixed(1)} m · best ${save.bestFlight.toFixed(1)} m`, true);
    }
    for (const p of Object.values(this.rag)) { untrackDyn(p.body); p.mesh.removeFromParent(); }
    for (const c of this.ragCons) world.removeConstraint(c);
    this.panel && (this.panel.crash.textContent = '');
    if (this.crashFrom === 'foot') {
      // flew past the hedge / into a locked district? get up back inside the part of town you own
      if (!isAllowed(tx, tz)) { const np = nearestAllowed(tx, tz); this.wpos.set(np.x, 0, np.z); this.wyaw = Math.atan2(np.x - tx, np.z - tz); }
      else this.wpos.set(tx, 0, tz);
      collideWalls(this.wpos, 0.45);
      if (!isAllowed(this.wpos.x, this.wpos.z)) this.wpos.set(this.pos.x + 1.3, 0, this.pos.z);
      this.wv = 0; this.state = 'foot'; this.walker.root.visible = true;
      this.updateVisuals(0); return;
    }
    const wq = this.wreckBody.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    untrackDyn(this.wreckBody); this.wreck.removeFromParent();
    this.tilt.add(this.vmesh); this.vmesh.position.set(0, 0, 0);
    this.riderGroup.visible = true;
    if (Math.hypot(wq.x, wq.z) > 0.2) this.yaw = Math.atan2(wq.x, wq.z);
    if (!isAllowed(tx, tz)) {
      // flew out of bounds (over the hedge / into a locked district): back on your feet just inside your own town,
      // facing back into it
      const np = nearestAllowed(tx, tz);
      this.pos.set(np.x, 0, np.z); this.yaw = Math.atan2(np.x - tx, np.z - tz);
    } else this.pos.set(tx, 0, tz);
    this.vel.set(0, 0); this.y = 0;
    for (let i = 0; i < 4; i++) this.collideLots();      // don't respawn inside a building
    if (!isAllowed(this.pos.x, this.pos.z)) this.pos.copy(this.lastSafe);
    this.vel.set(0, 0); this.vf = 0; this.y = groundHeight(this.pos.x, this.pos.z).h; this.vy = 0;
    this.roll = this.rollV = this.pitch = this.pitchV = 0; this.yawRate = 0;
    this.state = 'ride';
    if (this.lookDirty) this.applyLook();
    this.updateVisuals(0);
  }
  reset() {
    if (this.state === 'ragdoll') { this.respawn(); return; }
    if (this.sleeping) return;
    if (this.state === 'foot') { const [rx, rz] = this.right(); this.wpos.set(this.pos.x + rx * 1.3, 0, this.pos.z + rz * 1.3); return; }
    if (this.def.tank && this.fuel <= 0.05) { this.tow(); return; }
    this.vel.set(0, 0); this.vf = 0; this.roll = this.rollV = this.pitch = this.pitchV = 0;
    if (!isAllowed(this.pos.x, this.pos.z)) this.pos.copy(this.lastSafe);
  }
  tow() {
    let g = null, bd = Infinity;
    for (const s of gasStations) if (save.districts[s.di]) { const d = d2(s.x, s.z, this.pos.x, this.pos.z); if (d < bd) { bd = d; g = s; } }
    if (!g) return;
    const fee = Math.min(20, save.money); save.money -= fee;
    if (save.money < 3) this.fuel = Math.max(this.fuel, 2);
    this.pos.set(g.x, 0, g.z); this.vel.set(0, 0); this.vf = 0; this.lastSafe.copy(this.pos);
    toast(this, `🚚 Towed to the gas station (-$${fee})`);
    this.snapCamera();
  }
  yeet() {
    if (this.state === 'ride') {
      const [fx, fz] = this.fwd();
      this.crash(new THREE.Vector3(this.vel.x + fx * 6, 11, this.vel.y + fz * 6), pick(['YEET!', 'Freedom!', 'I can fly!', 'Weeeee!']));
    } else if (this.state === 'foot' && !this.sleeping) {
      const s = Math.sin(this.wyaw), c = Math.cos(this.wyaw);
      this.crash(new THREE.Vector3(s * 7, 9, c * 7), pick(['Superman dive!', 'Faceplant!', 'Parkour!']));
    }
  }

  snapCamera() { this.updateCamera(1, true); }
  updateCamera(dt, snap = false) {
    const f = this.focus();
    const tx = f.x, ty = f.y, tz = f.z, yaw = f.yaw;
    let want, look;
    if (this.state === 'foot' && this.sleeping) {
      want = _v3.set(home.bed.x - 3.5, 5, home.bed.z - 4.5); look = new THREE.Vector3(home.bed.x, 1, home.bed.z);
    } else if (this.state === 'ragdoll' && !snap) {
      // crash cam: stay roughly where the camera already is and WATCH the body tumble. It only backs off / closes in to
      // keep a good distance, it never tries to get "behind" a spinning body, so it can't whip round in circles.
      const off = new THREE.Vector3(this.camPos.x - tx, 0, this.camPos.z - tz);
      let dist = off.length();
      if (dist < 0.3) { off.set(-Math.sin(yaw), 0, -Math.cos(yaw)); dist = 1; }
      off.multiplyScalar(clamp(dist, 5.5, 10) / dist);
      want = _v3.set(tx + off.x, Math.max(ty + 2.4, 2.2), tz + off.z);
      look = new THREE.Vector3(tx, ty + 0.3, tz);
      this.fovKick = lerp(this.fovKick || 0, 0, 1 - Math.exp(-2 * dt));
      this.camYaw = Math.atan2(tx - this.camPos.x, tz - this.camPos.z);  // after you get up, swing behind you from here
    } else {
      const foot = this.state === 'foot' || (this.state === 'ragdoll' && this.crashFrom === 'foot');
      const n = this.state === 'ride' ? this.stack.length : 0;
      const view = CAM_VIEWS[(this.idx === 0 && settings.camView) || 0];
      const fl = this.idx === 0 ? camLook : { yaw: 0, pitch: 0 };          // free look (player 1)
      // the camera swings round behind you a little later than you turn (cinematic lag), faster the quicker you go
      const spd = this.state === 'ride' ? Math.abs(this.vf) : foot ? Math.abs(this.wv) : 0, sp = clamp(spd / 20, 0, 1);
      if (this.camYaw === undefined || snap) this.camYaw = yaw;
      let dyaw = yaw - this.camYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      this.camYaw += dyaw * (1 - Math.exp(-(foot ? 5 : this.state === 'ragdoll' ? 1.5 : 2.4 + sp * 2.2) * dt));
      const vy = this.camYaw + fl.yaw;
      // pull back + up a touch at speed, and zoom out (FOV) for a sense of speed
      const big = !foot && this.def.wheels4;                                 // trucks: sit higher and further back to see over the cab
      let back = (foot ? 4.4 : (big ? 9.5 : 7) + n * 0.4) * (view.back || 1) * (1 + 0.22 * sp), up = (foot ? 2.3 : (big ? 4.9 : 3.4) + n * 0.32) * (view.up || 1) * (1 + 0.1 * sp);
      up += fl.pitch * back * 0.9; back *= 1 - Math.max(0, fl.pitch) * 0.25;  // drag down = look from higher up
      this.fovKick = lerp(this.fovKick || 0, this.state === 'ride' ? 13 * sp * sp : 0, 1 - Math.exp(-2 * dt));
      want = view.top ? _v3.set(tx - Math.sin(vy) * 5, ty + 22, tz - Math.cos(vy) * 5)
        : _v3.set(tx - Math.sin(vy) * back, ty + Math.max(0.8, up), tz - Math.cos(vy) * back);
      // look a little ahead of where you're going, so you see the road coming
      // (never into a building: riding at a wall, that point used to land inside it and drag the camera onto the wall)
      let ahead = this.state === 'ride' ? Math.min(5, spd * 0.28) : 0;
      const ly = ty + (foot ? 1.3 : 1.4 + n * 0.15);
      while (ahead > 0 && camPointBad(tx + Math.sin(yaw) * ahead, ly, tz + Math.cos(yaw) * ahead)) ahead -= 0.5;
      ahead = Math.max(0, ahead);
      this.camAhead = lerp(this.camAhead ?? ahead, ahead, 1 - Math.exp(-(ahead < (this.camAhead ?? 0) ? 12 : 3) * dt));
      look = new THREE.Vector3(tx + Math.sin(yaw) * this.camAhead, ly, tz + Math.cos(yaw) * this.camAhead);
      // riding or walking: never let the camera end up inside a building (e.g. reversing up to a house)
      if (camBlocked(look, want)) want.copy(pickCamera(look, want, yaw, back, up));
    }
    const k = snap ? 1 : 1 - Math.exp(-(this.state === 'ragdoll' ? 2.5 : 5) * dt);
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-10 * dt));
    // the smoothed camera can still swing through a wall while catching up: check where it actually is, and pull it in
    if (!(this.state === 'foot' && this.sleeping) && camBlocked(this.camLook, this.camPos)) this.camPos.copy(camClear(this.camLook, this.camPos));
    { const gy = duneH(this.camPos.x, this.camPos.z) + 1.4; if (this.camPos.y < gy) this.camPos.y = gy; }   // never inside a dune
    // shake: kerbs, potholes, hard landings and crashes jolt the camera (fades out quickly)
    if (this.state === 'ride') this.shake = Math.max(this.shake || 0, clamp(Math.abs(this.pitchV || 0) * 0.12 - 0.05, 0, 0.6));
    this.shake = (this.shake || 0) * Math.exp(-5 * dt);
    const sh = (this.shake || 0) * 0.35;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z + (Math.random() - 0.5) * sh);
    this.camera.lookAt(this.camLook);
  }
}

function groundHeight(x, z, p = null) {
  for (const r of ramps) {
    const rx = x - r.x, rz = z - r.z;
    const s = rx * r.dx + rz * r.dz + r.L / 2, lat = Math.abs(rx * -r.dz + rz * r.dx);
    if (s >= 0 && s <= r.L && lat <= r.W / 2) {
      // coming at the ramp from behind/side on the ground: just ghost through it
      if (p && p.y < r.y0 + 0.25 && s > 1.5 && (p.vel.x * r.dx + p.vel.y * r.dz) <= 0.5) continue;
      const slope = r.H / r.L;
      return { h: r.y0 + r.H * s / r.L, slopeVy: (v) => Math.max(0, (v.x * r.dx + v.y * r.dz)) * slope };
    }
  }
  const dh = drivewayH(x, z);                                     // sloped kerb cuts inside the lot: no bump
  if (dh !== null) return { h: dh, slopeVy: () => 0, ramp: true };
  if (onSlab(x, z)) return SLAB_GROUND;                          // sidewalks / lots: 0.3 up (kerb bump)
  const t = duneSample(x, z);                                     // 🏜️ the dunes round Dune Town: up, down and over
  if (t && t.h > 0.002) return { h: t.h, gx: t.gx, gz: t.gz, terrain: true, slopeVy: v => v.x * t.gx + v.y * t.gz };
  return FLAT_GROUND;
}
const SLAB_H = 0.3, SLAB_GROUND = { h: SLAB_H, slopeVy: () => 0 }, FLAT_GROUND = { h: 0, slopeVy: () => 0 };
const driveways = [];   // {x, z (centre of the slab edge), nx, nz (outward, toward the road), w (flat width), len (runs inward), f (flare)}
function addDriveway(x, z, nx, nz, w, len = 3, f = 3) { driveways.push({ x, z, nx, nz, w, len, f }); }
// Height of a driveway at a point (null if not on one). The middle slopes up from the road; the flared sides also
// slope sideways, so coming in at an angle you roll up a smooth curve instead of hitting the kerb.
function drivewayH(x, z) {
  let best = null;
  for (const d of driveways) {
    const along = -((x - d.x) * d.nx + (z - d.z) * d.nz); if (along < 0 || along > d.len) continue;
    const lat = Math.abs((x - d.x) * -d.nz + (z - d.z) * d.nx); if (lat > d.w / 2 + d.f) continue;
    const t = Math.min(1, Math.max(along / d.len, (lat - d.w / 2) / d.f));
    const h = 0.035 + (SLAB_H - 0.035) * t * t * (3 - 2 * t);       // smoothstep from road level: rounded bottom and top
    best = best === null ? h : Math.min(best, h);
  }
  return best;
}
// A lot surface that follows the driveways (one mesh, light sidewalk border + darker forecourt).
function buildLotSurface(cx, cz, innerColor) {
  const N = 96, st = 36 / N, pos = [], col = [], idx = [];
  const cB = new THREE.Color(0xc9ccd3), cI = new THREE.Color(innerColor), cR = new THREE.Color(0xb8bdc6);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const lx = -18 + i * st, lz = -18 + j * st, dh = drivewayH(cx + lx, cz + lz);
    pos.push(cx + lx, dh === null ? SLAB_H : dh, cz + lz);
    const c = dh !== null && dh < SLAB_H - 0.01 ? cR : (Math.abs(lx) > 16.5 || Math.abs(lz) > 16.5) ? cB : cI;
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // vertical kerb faces around the edge (height follows the ramps)
  const edge = (i0, j0, di, dj) => {
    for (let k = 0; k < N; k++) {
      const p = (j0 + dj * k) * (N + 1) + (i0 + di * k), q = (j0 + dj * (k + 1)) * (N + 1) + (i0 + di * (k + 1));
      const b0 = pos.length / 3;   // own vertices so the kerb face doesn't bend the top's normals
      for (const v of [p, q]) { pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], pos[v * 3], 0, pos[v * 3 + 2]); col.push(cB.r, cB.g, cB.b, cB.r, cB.g, cB.b); }
      idx.push(b0, b0 + 1, b0 + 2, b0 + 2, b0 + 1, b0 + 3);
    }
  };
  edge(0, 0, 1, 0); edge(N, 0, 0, 1); edge(N, N, -1, 0); edge(0, N, 0, -1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.receiveShadow = true; scene.add(m);
}
