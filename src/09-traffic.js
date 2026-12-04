'use strict';
// =====================================================================
//  TRAFFIC
// =====================================================================
const cars = [];
function makeCarMesh(color) {
  if (MODELS.car) { const g = new THREE.Group(); g.add(cloneModel('car', { Paint: color })); return g; }
  const g = new THREE.Group();
  const b = mesh(boxGeo(2, 0.8, 4), color); b.position.y = 0.75; g.add(b);
  const c = mesh(boxGeo(1.7, 0.7, 2), 0xbfe3ff); c.position.set(0, 1.5, -0.2); g.add(c);
  const roof = mesh(boxGeo(1.75, 0.1, 2.05), color); roof.position.set(0, 1.88, -0.2); g.add(roof);
  for (const [x, z] of [[-0.95, 1.3], [0.95, 1.3], [-0.95, -1.3], [0.95, -1.3]]) {
    const w = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10), 0x1d1d1d); w.rotation.z = Math.PI / 2; w.position.set(x, 0.38, z); g.add(w);
  }
  for (const x of [-0.6, 0.6]) { const l = mesh(boxGeo(0.35, 0.2, 0.05), 0xfff3a0, false); l.position.set(x, 0.85, 2.01); g.add(l); }
  return g;
}
const nodeList = () => [...nodes].map(k => k.split(',').map(Number));
const neighbors = (x, z) => [[x + BLOCK, z], [x - BLOCK, z], [x, z + BLOCK], [x, z - BLOCK]].filter(([a, b]) => nodes.has(`${a},${b}`));
function spawnCar(near = null, jam = false) {
  const list = nodeList().filter(([x, z]) => !near || inDistrictRect(DISTRICTS[near], x, z, 0));
  let x, z, to, t0, tries = 0;
  do {                                                       // find a free spot on the road (never spawn inside another car)
    [x, z] = pick(list); const nb = neighbors(x, z); if (!nb.length) continue;
    to = pick(nb); t0 = rand(12, 30);
    const [px, pz] = lanePt([x, z], to, t0);
    if (!cars.some(o => d2(o.mesh.position.x, o.mesh.position.z, px, pz) < 10 * 10)) break;
  } while (++tries < 30);
  if (!to) return;
  const m = makeCarMesh(pick([0xe63946, 0x457b9d, 0xf4a261, 0x2a9d8f, 0xffffff, 0x8338ec, 0xffbe0b, 0x3a3a3a]));
  scene.add(m);
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, shape: new CANNON.Box(new CANNON.Vec3(1, 0.9, 2)),
    collisionFilterGroup: G_STATIC, collisionFilterMask: G_RAG | G_BOX | G_WRECK });
  world.addBody(body);
  const car = { from: [x, z], to, prev: null, next: null, t: t0, base: jam ? rand(2, 3.5) : rand(7, 10.5), speed: 0, mesh: m, body, jam,
    yaw: 0, pos: new THREE.Vector3(), stuckT: 0, pushT: 0 };
  car.next = chooseNext(car.from, car.to);
  carPose(car, true); cars.push(car); return car;
}
// Next node after `to` (never straight back, unless it's a dead end).
function chooseNext(from, to) {
  const nb = neighbors(...to).filter(([a, b]) => !(a === from[0] && b === from[1]));
  return nb.length ? pick(nb) : from;
}
function carDir(c) { return [(c.to[0] - c.from[0]) / BLOCK, (c.to[1] - c.from[1]) / BLOCK]; }
// ---- smooth turns: within TURN_R of a crossing, cars follow a curve from their lane into the next road's lane ----
const TURN_R = 10, LANE = 3;
const segDir = (a, b) => [(b[0] - a[0]) / BLOCK, (b[1] - a[1]) / BLOCK];
const lanePt = (a, b, t, lane = LANE) => { const [dx, dz] = segDir(a, b); return [a[0] + dx * t - dz * lane, a[1] + dz * t + dx * lane]; };
const isTurn = (a, b, c) => { const [ax, az] = segDir(a, b), [bx, bz] = segDir(b, c); return Math.abs(ax * bx + az * bz) < 0.5; };   // 90° turn
function cornerPose(a, node, b, w, laneA = LANE) {         // quadratic Bezier through the corner, w in [0, 1]; laneA = lane it enters from
  const [ax, az] = segDir(a, node), [bx, bz] = segDir(node, b);
  const P0 = lanePt(a, node, BLOCK - TURN_R, laneA), P2 = lanePt(node, b, TURN_R);
  const P1 = [node[0] - az * laneA - bz * LANE, node[1] + ax * laneA + bx * LANE];
  const u = 1 - w;
  const x = u * u * P0[0] + 2 * u * w * P1[0] + w * w * P2[0], z = u * u * P0[1] + 2 * u * w * P1[1] + w * w * P2[1];
  const tx = 2 * u * (P1[0] - P0[0]) + 2 * w * (P2[0] - P1[0]), tz = 2 * u * (P1[1] - P0[1]) + 2 * w * (P2[1] - P1[1]);
  return { x, z, yaw: Math.atan2(tx, tz) };
}
function carPose(c, snap) {
  let x, z, yaw;
  if (c.t > BLOCK - TURN_R && c.next && isTurn(c.from, c.to, c.next)) ({ x, z, yaw } = cornerPose(c.from, c.to, c.next, (c.t - (BLOCK - TURN_R)) / (2 * TURN_R), c.cornerLane ?? LANE));
  else if (c.t < TURN_R && c.prev && isTurn(c.prev, c.from, c.to)) ({ x, z, yaw } = cornerPose(c.prev, c.from, c.to, (c.t + TURN_R) / (2 * TURN_R), c.cornerLane ?? LANE));
  else {                                                    // straight: in its lane (or easing across to overtake)
    const lane = c.lane ?? LANE; [x, z] = lanePt(c.from, c.to, c.t, lane);
    const [dx, dz] = carDir(c), sp = Math.max(c.speed || 0, 2), lv = c.laneV || 0;
    yaw = Math.atan2(dx * sp - dz * lv, dz * sp + dx * lv);   // nose points the way it's actually moving
  }
  c.pos.set(x, 0, z);
  if (snap) { c.mesh.position.copy(c.pos); c.mesh.rotation.y = yaw; c.yaw = yaw; }
  return yaw;
}
// is the car in (or about to enter) a corner? -> ease off to turning speed
const carTurning = c => (c.t > BLOCK - TURN_R - 12 && c.next && isTurn(c.from, c.to, c.next)) || (c.t < TURN_R && c.prev && isTurn(c.prev, c.from, c.to));
// Cars slow for whatever is ahead of them (players, parked rides, pedestrians, other cars).
// Also remembers what is holding the car up (c.blocker), so it can decide to overtake it.
function carAheadLimit(c, dx, dz, want) {
  const rx = -dz, rz = dx, mx = c.mesh.position.x, mz = c.mesh.position.z;
  c.blocker = null; c.yieldTo = null;
  const check = (x, z, dist, gap, who) => {
    const ox = x - mx, oz = z - mz;
    const ahead = ox * dx + oz * dz, lat = Math.abs(ox * rx + oz * rz);
    if (ahead > 0 && ahead < dist && lat < 2.3) {
      const w = Math.max(0, (ahead - gap) * 1.2);
      if (w < want) { want = w; c.blocker = who; }
    }
  };
  for (const p of players) {
    if (p.state !== 'ragdoll') check(p.pos.x, p.pos.z, 11, 4.5, { x: p.pos.x, z: p.pos.z, still: p.speed() < 1 });   // rider / parked ride
    if (p.state === 'foot' && !p.sleeping) check(p.wpos.x, p.wpos.z, 9, 4.5, { x: p.wpos.x, z: p.wpos.z, still: Math.abs(p.wv) < 0.6 });   // someone standing in the road
  }
  for (const pd of peds) if (!pd.rag) check(pd.x, pd.z, 8, 4.5, null);
  if (robbery && !robbery.robber.rag) check(robbery.robber.x, robbery.robber.z, 8, 4.5, null);   // robber dashing across
  // other cars: queue behind cars going our way, and never drive into an oncoming one in our lane.
  // An oncoming car that is out overtaking has priority: we stop well back and let it pull in.
  // Cars crossing our path are handled by the crossing turns (crossLocks), so they never block each other forever.
  const meOut = (c.lane ?? LANE) < 0;
  for (const o of cars) {
    if (o === c) continue;
    const dot = Math.sin(o.yaw) * dx + Math.cos(o.yaw) * dz;
    if (Math.abs(dot) < 0.5) continue;
    if (dot > 0) check(o.mesh.position.x, o.mesh.position.z, 14, 5.2, o);
    else {
      const giveWay = !meOut && (o.lane ?? LANE) < 0;                      // it's overtaking toward us: we give way
      const before = c.blocker;
      check(o.mesh.position.x, o.mesh.position.z, 28, meOut ? 5 : giveWay ? 17 : 9, null);
      if (giveWay && c.blocker !== before) c.yieldTo = o;
    }
  }
  return want;
}
// ---- crossings: one car at a time through each crossing (first come, first served), so cars never drive through each other ----
const crossLocks = new Map();   // "x,z" -> car
const LOCK_FROM = BLOCK - TURN_R - 8, STOP_AT = BLOCK - TURN_R - 4;   // start asking 18 m out, wait 14 m out if it's taken
function crossingGate(c, want, dt) {
  // let go of the crossing we just came through
  if (c.lockKey && c.lockKey !== `${c.to[0]},${c.to[1]}` && c.t > TURN_R + 2) { if (crossLocks.get(c.lockKey) === c) crossLocks.delete(c.lockKey); c.lockKey = null; }
  if (c.t < LOCK_FROM) return want;
  const k = `${c.to[0]},${c.to[1]}`, h = crossLocks.get(k);
  if (!h || h === c || !cars.includes(h) || h.detour) { crossLocks.set(k, c); c.lockKey = k; c.waitT = 0; return want; }
  c.waitT = (c.waitT || 0) + dt;
  if (c.waitT > 12 && (h.speed < 0.3)) { crossLocks.set(k, c); c.lockKey = k; c.waitT = 0; return want; }   // holder is stuck: take over
  return Math.min(want, Math.max(0, (STOP_AT - c.t) * 1.2));
}
function claimCrossing(c) {   // reserve the crossing ahead now (used before overtaking close to it)
  const k = `${c.to[0]},${c.to[1]}`, h = crossLocks.get(k);
  if (!h || h === c || !cars.includes(h) || h.detour) { crossLocks.set(k, c); c.lockKey = k; return true; }
  return false;
}
function releaseLocks(c) { for (const [k, v] of crossLocks) if (v === c) crossLocks.delete(k); c.lockKey = null; }
// ---- overtaking: stuck behind a slow / stopped car (or a parked ride) on a straight with the other lane clear -> go round ----
// is any car in the lane whose centre sits `laneAt` from the road's centre line, between `from` and `to` metres ahead of us?
// (withObstacles: also count parked rides and people standing on the road)
function laneBusy(c, laneAt, from, to, withObstacles = false) {
  const [dx, dz] = carDir(c), rx = -dz, rz = dx, mx = c.mesh.position.x, mz = c.mesh.position.z, my = c.lane ?? LANE;
  const hit = (x, z) => { const ox = x - mx, oz = z - mz, ahead = ox * dx + oz * dz, side = ox * rx + oz * rz + my; return ahead > from && ahead < to && Math.abs(side - laneAt) < 2.4; };
  if (cars.some(o => o !== c && hit(o.mesh.position.x, o.mesh.position.z))) return true;
  if (withObstacles) for (const p of players) {
    if (p.state !== 'ragdoll' && hit(p.pos.x, p.pos.z)) return true;
    if (p.state === 'foot' && !p.sleeping && hit(p.wpos.x, p.wpos.z)) return true;
  }
  return false;
}
const oncomingClear = (c, dist) => !laneBusy(c, -LANE, -8, dist);   // the other lane, from just behind us to `dist` ahead
// Something slow or stopped in our lane (a parked ride, someone standing in the road, a slow car)?
// Pull out into the other lane when it's clear, drive round it, and pull back in once we're past.
function updateOvertake(c, dt) {
  c.lane ??= LANE; c.laneTarget ??= LANE;
  c.overCool = (c.overCool || 0) - dt;
  // Out overtaking and something is coming head-on that can't get out of the way: give up and back out.
  // Reverse along the other lane until there's a gap in our own lane, then pull back in (behind the obstacle).
  if (c.lane < LANE - 0.5) {
    const headOn = c.speed < 0.3 && laneBusy(c, -LANE, 0, 20);
    c.headOnT = headOn || c.backOut ? (c.headOnT || 0) + dt : 0;
    if (c.headOnT > 1.2 && !c.backOut) { c.backOut = true; releaseLocks(c); }   // and let the others through the crossing
  }
  if (c.backOut) {
    c.laneTarget = -LANE;
    if (ownLaneFree(c) && !laneBusy(c, LANE, 0, 8, true)) { c.laneTarget = LANE; c.backOut = false; c.headOnT = 0; c.overCool = 8; c.passing = null; }
    else if (!laneBusy(c, -LANE, -10, 0) && c.t > 1) c.t -= 2.2 * dt;   // reverse (only if nothing is right behind us)
    const before = c.lane; c.lane += clamp(c.laneTarget - c.lane, -2.6 * dt, 2.6 * dt); c.laneV = (c.lane - before) / Math.max(dt, 1e-4);
    return;
  }
  const inCorner = (c.t < TURN_R && c.prev && isTurn(c.prev, c.from, c.to)) || (c.t > BLOCK - TURN_R && c.next && isTurn(c.from, c.to, c.next));
  const b = c.blocker, slow = b && (b.still || (b.speed !== undefined && b.speed < c.base * 0.6));
  c.blockT = b && slow ? (c.blockT || 0) + dt : 0;
  if (c.laneTarget === LANE) {
    if (c.blockT > 1.0 && !inCorner && c.overCool <= 0 && oncomingClear(c, 32)) {
      // if the pass runs up near the crossing, reserve the crossing first so nobody drives out of it into us head-on
      const [dx, dz] = carDir(c), bp = b.mesh ? b.mesh.position : b;
      const obstT = c.t + ((bp.x - c.mesh.position.x) * dx + (bp.z - c.mesh.position.z) * dz);
      if (obstT + 10 < LOCK_FROM || claimCrossing(c)) { c.laneTarget = -LANE; c.passing = b; }
    }
  } else {
    const p = c.passing, [dx, dz] = carDir(c);
    const pos = p ? (p.mesh ? p.mesh.position : p) : null;
    const past = !pos || ((pos.x - c.mesh.position.x) * dx + (pos.z - c.mesh.position.z) * dz) < -6;
    const beside = laneBusy(c, LANE, -6.5, 6.5, true);                    // can't cut back in while something is right there
    if (!beside && (past || !oncomingClear(c, 12))) c.laneTarget = LANE;  // done, or something's coming and we can still get back
  }
  const before = c.lane;
  c.lane += clamp(c.laneTarget - c.lane, -2.6 * dt, 2.6 * dt);              // gentle lane change (~2.3 s across)
  c.laneV = (c.lane - before) / Math.max(dt, 1e-4);
  // turning while still out in the other lane: the corner curve starts from wherever the car is (carPose), then it's back in lane
  if (c.t > BLOCK - TURN_R && c.next && isTurn(c.from, c.to, c.next)) { c.cornerLane ??= c.lane; c.laneTarget = LANE; c.laneV = 0; }
  if (c.cornerLane !== undefined && c.t > TURN_R && c.t < BLOCK - TURN_R) { c.cornerLane = undefined; c.lane = LANE; c.laneTarget = LANE; }
}
// Some cars pull into a gas station they pass: in by the front ramp, stop at the road-side pump lane, out the other ramp.
const DETOUR_MERGE_T = 42;
function tryGasDetour(c) {
  for (const st of gasLots) {
    if (st.busy) continue;
    const L = ([x, z]) => [(x - st.cx) * st.s, (z - st.cz) * st.s];
    const [fx, fz] = L(c.from), [tx, tz] = L(c.to);
    if (fz !== 24 || tz !== 24 || Math.abs(fx) !== 24 || Math.abs(tx) !== 24 || fx === tx) continue;
    const d = Math.sign(tx - fx), W = ([x, z]) => [st.cx + st.s * x, st.cz + st.s * z];
    // gentle S-curve in off the road, stop at the pump, gentle curve back out (no sharp corners)
    c.detour = { st, i: 0, wait: 0, stop: 3, pts: [[-8 * d, 19.5], [-5 * d, 15], [-2.5 * d, 11.2], [0, 10.4], [4 * d, 10.6], [8.5 * d, 12.8], [12.5 * d, 16.5], [16 * d, 19.5]].map(W) };
    const merge = { from: c.from, to: c.to, prev: c.prev, next: c.next, t: DETOUR_MERGE_T, pos: new THREE.Vector3() };
    carPose(merge, false); c.detour.pts.push([merge.pos.x, merge.pos.z]);    // merge back exactly onto its own lane
    st.busy = c;
    carPose(c, false); if (c.mesh.position.distanceTo(c.pos) > 3) carPose(c, true);   // start from the car's real spot on the road
    return true;
  }
  return false;
}
function driveDetour(c, dt) {
  const D = c.detour, [px, pz] = D.pts[D.i], m = c.mesh.position;
  const ox = px - m.x, oz = pz - m.z, dist = Math.hypot(ox, oz);
  if (D.i === D.stop && D.wait < 4.5) {                                 // at the pump: fill up for a few seconds
    if (dist < 0.4) {
      D.wait += dt; c.speed = 0;
      if (!c.gasLbl) { c.gasLbl = makeLabel('⛽ filling up…', { scale: 0.9, bg: '#ffb703', fg: '#1d2433' }); c.gasLbl.position.y = 3.2; c.mesh.add(c.gasLbl); }
      return;
    }
  }
  if (c.gasLbl && D.wait >= 4.5) { c.gasLbl.removeFromParent(); c.gasLbl = null; }
  const [dx, dz] = dist > 1e-3 ? [ox / dist, oz / dist] : [Math.sin(c.yaw), Math.cos(c.yaw)];
  let want = D.i === D.stop && D.wait < 4.5 ? Math.min(6, Math.max(0.8, dist * 1.2)) : 6;
  want = carAheadLimit(c, dx, dz, want);
  if (D.i >= D.pts.length - 2) {                                        // merging: wait for a gap in the traffic
    const [qx, qz] = D.pts[D.pts.length - 1];
    if (cars.some(o => o !== c && !o.detour && d2(o.mesh.position.x, o.mesh.position.z, qx, qz) < 11 * 11)) want = 0;
  }
  c.speed = lerp(c.speed, want, 1 - Math.exp(-3 * dt));
  if (want === 0 && c.speed < 0.3) c.speed = 0;
  const step = Math.min(dist, c.speed * dt); m.x += dx * step; m.z += dz * step;
  m.y = groundHeight(m.x, m.z).h;
  if (dist > 0.2) { let dy = Math.atan2(dx, dz) - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * (1 - Math.exp(-5 * dt)); }
  if (dist < 0.4 && !(D.i === D.stop && D.wait < 4.5)) {
    D.i++;
    if (D.i >= D.pts.length) {                                            // back onto the road, 37 m along the block
      D.st.busy = null; c.detour = null; c.t = DETOUR_MERGE_T; m.y = 0; c.blendT = 1.5;   // ease the steering back onto the road
    }
  }
}
function updateTraffic(dt) {
  const flyingNow = flyingBodies().filter(s => s.b.velocity.length() > 4);
  for (const c of cars) {
    if (c.detour) driveDetour(c, dt);
    else {
      const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw);                   // look where the car is actually heading
      let want = c.base * (events.jamDistrict != null && districtOf(c.pos.x, c.pos.z) === events.jamDistrict ? 0.35 : 1);
      if (carTurning(c)) want = Math.min(want, 5.5);                       // slow down for corners
      if (c.bumpedT > 0) want = 0;                                          // just got hit by something flying
      if (c.lane !== undefined && c.lane < LANE - 0.5) want = Math.max(want, Math.min(c.base * 1.15, 12));   // overtaking: put your foot down
      want = carAheadLimit(c, dx, dz, want);
      updateOvertake(c, dt);
      want = crossingGate(c, want, dt);                                     // wait your turn at the crossing
      c.speed = lerp(c.speed, want, 1 - Math.exp(-(want < c.speed ? 3 : 1.6) * dt));
      if (want === 0 && c.speed < 0.3) c.speed = 0;
      // nose to nose with a car that's overtaking toward us (and can't pull back in yet): back up a little to make room
      c.yieldT = c.yieldTo && c.speed < 0.3 ? (c.yieldT || 0) + dt : 0;
      if (c.yieldT > 1.5 && c.t > 3 && !laneBusy(c, LANE, -9, 0, true)) c.t -= 1.6 * dt;
      c.t += c.speed * dt;
      if (c.t >= BLOCK) {
        c.prev = c.from; c.from = c.to; c.to = c.next || chooseNext(c.prev, c.from); c.t -= BLOCK;
        c.next = chooseNext(c.from, c.to);
      }
      if (!c.jam && c.lane === LANE && c.t > 9 && c.t < 12 && c.speed > 2 && Math.random() < dt * 1.2 && tryGasDetour(c)) { releaseLocks(c); continue; }
      const yaw = carPose(c, false);
      c.blendT = (c.blendT || 0) - dt; const ease = c.blendT > 0 ? 0.25 : 1;   // just merged from a gas stop: steer back in gently
      c.mesh.position.lerp(c.pos, 1 - Math.exp(-14 * ease * dt));
      let dy = yaw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * (1 - Math.exp(-12 * ease * dt));
    }
    c.mesh.rotation.y = c.yaw;
    c.body.position.set(c.mesh.position.x, c.mesh.position.y + 0.9, c.mesh.position.z);
    c.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), c.yaw);
    c.body.velocity.set(Math.sin(c.yaw) * c.speed, 0, Math.cos(c.yaw) * c.speed);
    // a flying ride / ragdoll smacks into this car: the driver slams on the brakes for a moment
    c.bumpedT = (c.bumpedT || 0) - dt;
    for (const s of flyingNow) {
      const bp = s.b.position;
      if (bp.y < 2.3 && carHits(c, bp.x, bp.z, 1.0 + s.r, 2.0 + s.r)) { if (c.bumpedT <= 0) sfx('bump'); c.bumpedT = 2; c.speed *= 0.3; break; }
    }
    // hit pedestrians + players
    for (const pd of peds) if (!pd.rag && c.speed > 3 && carHits(c, pd.x, pd.z, 1.3, 2.3)) knockPed(pd, Math.sin(c.yaw) * (c.speed * 1.4 + 3), 5, Math.cos(c.yaw) * (c.speed * 1.4 + 3));
    for (const p of players) {
      if (p.state === 'foot' && !p.sleeping && c.speed > 2) {
        const s = Math.sin(c.yaw), co = Math.cos(c.yaw), ox = p.wpos.x - c.mesh.position.x, oz = p.wpos.z - c.mesh.position.z;
        if (Math.abs(ox * co - oz * s) < 1.3 && Math.abs(ox * s + oz * co) < 2.3)
          p.crash(new THREE.Vector3(s * (c.speed * 1.5 + 3), 6, co * (c.speed * 1.5 + 3)), pick(['Jaywalking: not even once', 'Pedestrian pinball!', 'Look both ways!']));
        continue;
      }
      if (p.state !== 'ride' || p.y > 1.6) continue;
      const ox = p.pos.x - c.mesh.position.x, oz = p.pos.z - c.mesh.position.z;
      const s = Math.sin(c.yaw), co = Math.cos(c.yaw);
      const lz = ox * s + oz * co, lx = ox * co - oz * s;
      if (Math.abs(lx) < 1.6 && Math.abs(lz) < 2.6) {
        const rel = Math.hypot(p.vel.x - s * c.speed, p.vel.y - co * c.speed);
        if (rel > 6 || c.speed > 4) p.crash(new THREE.Vector3(s * (c.speed * 1.6 + 4) + p.vel.x * 0.5, 7, co * (c.speed * 1.6 + 4) + p.vel.y * 0.5), pick(['Hit by traffic!', 'Beep beep, ouch', 'Road rage!']));
        else { const l = Math.hypot(ox, oz) || 1; p.pos.x += ox / l * 0.3; p.pos.z += oz / l * 0.3; p.vel.multiplyScalar(0.5); }
      }
    }
  }
}
