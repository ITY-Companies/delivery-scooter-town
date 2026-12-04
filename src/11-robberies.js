'use strict';
// =====================================================================
//  NIGHT ROBBERIES — a robber holds someone up on a sidewalk; run them over (or tackle them) to save the victim
// =====================================================================
let robbery = null, robberyT = 25, robberyId = 0;
const ROBBER_LOOK = { ped: true, shirt: 0x1c1c22, helmet: 0x0e0e10, extra: { Pants: 0x24242c, Skin: 0xd9a066, Lens: 0x111111, Bag: 0x2b2d42, Shoe: 0x111111, Blush: 0xd9a066 } };
function makeStandIn(look) { const w = makeWalker(look); scene.add(w.root); return { look, w, x: 0, y: 0.3, z: 0, yaw: 0, rag: null, phase: 0 }; }
function dropRag(pd) {                                                 // remove a knocked-over stand-in's ragdoll
  if (!pd.rag) return;
  pd.rag.cons.forEach(c => world.removeConstraint(c));
  for (const { body, mesh: m } of Object.values(pd.rag.bodies)) { untrackDyn(body); m.removeFromParent(); }
  pd.rag = null;
}
function startRobbery() {
  const f = players[0].focus();
  const cand = [...lots.values()].filter(l => save.districts[l.di] && l.type !== 'gas' && l.type !== 'home'
    && Math.hypot(l.cx - f.x, l.cz - f.z) > 55 && Math.hypot(l.cx - f.x, l.cz - f.z) < 150);
  if (!cand.length) return;
  const lot = pick(cand);
  let spot = null;
  for (let i = 0; i < 25 && !spot; i++) {
    const u = rand(0, ringPts.total), r = ringAt(u), x = lot.cx + r.x, z = lot.cz + r.z;
    if (!blockedAt(x, z, 1.4) && !blockedAt(x + r.dx * 1.3, z + r.dz * 1.3, 0.8)) spot = { x, z, dx: r.dx, dz: r.dz };
  }
  if (!spot) return;
  const skin = pick(PED_LOOK.skin);
  const victim = makeStandIn({ ped: true, shirt: pick(PED_LOOK.shirt), helmet: pick(PED_LOOK.hair), extra: { Pants: pick(PED_LOOK.pants), Skin: skin, Lens: skin, Bag: pick(PED_LOOK.shirt) } });
  const robber = makeStandIn(ROBBER_LOOK);
  victim.x = spot.x; victim.z = spot.z; victim.y = groundHeight(spot.x, spot.z).h;
  robber.x = spot.x + spot.dx * 1.3; robber.z = spot.z + spot.dz * 1.3; robber.y = victim.y;
  robber.yaw = Math.atan2(victim.x - robber.x, victim.z - robber.z); victim.yaw = robber.yaw + Math.PI;
  const help = makeLabel('🆘 HELP! ROBBERY!', { scale: 0.8, bg: '#d62828' }); help.position.y = 2.7; victim.w.root.add(help);
  // what got stolen: the victim's handbag or wallet; the robber holds it at their side until they're stopped
  const kind = Math.random() < 0.55 ? 'bag' : 'wallet', lm = makeLoot(kind, victim.look.extra.Bag);
  lm.position.set(0.34, 0.5, 0.05); robber.w.root.add(lm);
  const tag = makeLabel(kind === 'bag' ? '👜 Stolen bag' : '👛 Stolen wallet', { scale: 0.5, bg: '#e07a1f' }); tag.visible = false; scene.add(tag);
  const loot = { kind, name: kind === 'bag' ? 'bag' : 'wallet', mesh: lm, tag, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, carrier: null, held: true };
  robbery = { id: ++robberyId, victim, robber, help, loot, state: 'robbing', t: 75, fleeT: 0, doneT: 0, takenBy: new Set(), district: lot.di };
  sfx('event'); banner('🚨 Robbery in progress! Open 📋 Tasks — stop the robber and get the stolen things back', 4);
}
function makeLoot(kind, color) {
  const g = new THREE.Group();
  if (kind === 'bag') {                                                  // little handbag: body, flap, gold clasp, handle
    const b = mesh(boxGeo(0.3, 0.22, 0.12), color); b.position.y = 0.11; g.add(b);
    const flap = mesh(boxGeo(0.31, 0.08, 0.13), darken(color)); flap.position.y = 0.19; g.add(flap);
    const clasp = mesh(boxGeo(0.05, 0.04, 0.02), 0xe9c46a); clasp.position.set(0, 0.17, 0.068); g.add(clasp);
    const h = mesh(new THREE.TorusGeometry(0.09, 0.016, 6, 14, Math.PI), 0x2b2b2b); h.position.y = 0.23; g.add(h);
  } else {                                                               // fat leather wallet with cash poking out
    const b = mesh(boxGeo(0.22, 0.06, 0.15), 0x6b3e26); b.position.y = 0.03; g.add(b);
    const cash = mesh(boxGeo(0.2, 0.015, 0.1), 0x7fb069); cash.position.set(0.03, 0.065, 0); g.add(cash);
    const st = mesh(boxGeo(0.225, 0.012, 0.03), 0x4a2a18); st.position.set(0, 0.04, 0.065); g.add(st);
    g.scale.setScalar(1.25);
  }
  return g;
}
function endRobbery() {
  const R = robbery; if (!R) return;
  for (const s of [R.victim, R.robber]) { dropRag(s); s.w.root.removeFromParent(); }
  R.loot.mesh.removeFromParent(); R.loot.tag.removeFromParent();
  robbery = null; robberyT = rand(35, 60);
}
const robReward = R => 60 + 30 * R.district;
function dropLoot(R, x, y, z, vx, vy, vz) {                             // the stolen thing goes flying and lands on the ground
  const L = R.loot;
  L.mesh.removeFromParent(); scene.add(L.mesh); L.mesh.scale.setScalar(L.kind === 'wallet' ? 1.25 : 1);
  Object.assign(L, { x, y, z, vx, vy, vz, age: 0, carrier: null, held: false });
}
function catchRobber(R, vx, vy, vz, p) {
  knockPed(R.robber, vx, vy, vz);
  const rb = R.robber, s = Math.sin(rb.yaw), c = Math.cos(rb.yaw);
  dropLoot(R, rb.x + c * 0.34, rb.y + 0.6, rb.z - s * 0.34, vx * 0.35 + rand(-1, 1), 4.5, vz * 0.35 + rand(-1, 1));
  R.state = 'return'; R.t = 150; R.doneT = 0;
  if (p) R.takenBy.add(p.idx);
  sfx('coin');
  setLabel(R.help, `${R.loot.kind === 'bag' ? '👜' : '👛'} MY ${R.loot.name.toUpperCase()}! PLEASE BRING IT BACK`, '#e07a1f');
  for (const q of players) toast(q, `🦸 Robber stopped! Grab the ${R.loot.name} and return it`);
}
function returnLoot(R, p) {
  const L = R.loot, reward = robReward(R);
  L.carrier = null; L.held = true; L.tag.visible = false;
  L.mesh.removeFromParent(); L.mesh.position.set(-0.3, 0.75, 0.2); R.victim.w.root.add(L.mesh);   // the victim hugs it
  R.state = 'done'; R.doneT = 0;
  save.money += reward; persist(); sfx('coin');
  setLabel(R.help, '🙏 THANK YOU, HERO!', '#2b9348');
  for (const q of players) toast(q, `🦸 ${L.name[0].toUpperCase() + L.name.slice(1)} returned! +$${reward}`);
}
// after the robber's down: the loot flies, lands, gets picked up, rides along with you, drops if you crash
function updateLoot(R, dt) {
  const L = R.loot, vc = R.victim;
  if (L.carrier) {
    const p = L.carrier;
    if (p.state === 'ragdoll') {                                          // crashed: it goes flying again
      const f = p.focus(); dropLoot(R, f.x, f.y + 0.5, f.z, rand(-2, 2), 4, rand(-2, 2));
      toast(p, `😬 You dropped the ${L.name}!`, true);
    } else {
      const f = p.focus(), riding = p.state === 'ride', s = Math.sin(f.yaw), c = Math.cos(f.yaw), side = riding ? 0.42 : 0.33;
      L.mesh.position.set(f.x + c * side, f.y + (riding ? 0.9 : 0.5), f.z - s * side);   // hanging off your hand / handlebar
      L.mesh.rotation.set(0, f.yaw, Math.sin(time * 9) * 0.15);
      const near = d2(f.x, f.z, vc.x, vc.z) < 2.6 * 2.6;
      if (near && (!riding || p.speed() < 7)) returnLoot(R, p);
      return;
    }
  }
  // free-flying / lying on the ground
  L.age += dt;
  const g = groundHeight(L.x, L.z).h;
  if (L.y > g + 0.001 || L.vy > 0) {
    L.vy -= 18 * dt;
    const nx = L.x + L.vx * dt, nz = L.z + L.vz * dt;
    if (blockedAt(nx, nz, 0.15) || !isAllowed(nx, nz)) { L.vx *= -0.3; L.vz *= -0.3; }       // bounce off walls
    else { L.x = nx; L.z = nz; }
    L.y += L.vy * dt;
    const gh = groundHeight(L.x, L.z).h;
    if (L.y <= gh) { L.y = gh; L.vy = Math.abs(L.vy) > 2 ? -L.vy * 0.3 : 0; L.vx *= 0.55; L.vz *= 0.55; }
    L.mesh.rotation.x += dt * 9; L.mesh.rotation.z += dt * 6;
  } else { L.y = g; L.vx = L.vz = 0; L.mesh.rotation.x = 0; L.mesh.rotation.z = 0; }
  L.mesh.position.set(L.x, L.y, L.z);
  L.tag.visible = true; L.tag.position.set(L.x, L.y + 0.95 + Math.sin(time * 4) * 0.1, L.z);
  if (L.age < 0.6) return;
  for (const p of players) {                                              // ride or walk over it to grab it
    if (p.state === 'ragdoll' || p.sleeping) continue;
    const f = p.focus(), r = p.state === 'ride' ? 1.7 : 1.1;
    if (d2(f.x, f.z, L.x, L.z) < r * r && Math.abs(f.y - L.y) < 1.5) {
      L.carrier = p; L.tag.visible = false; R.takenBy.add(p.idx); sfx('load');
      toast(p, `${L.kind === 'bag' ? '👜' : '👛'} Got it! Bring the ${L.name} back to the victim`);
      return;
    }
  }
}
function updateRobbery(dt) {
  if (!started) return;
  if (!robbery) { if (isNight()) { robberyT -= dt; if (robberyT <= 0) { startRobbery(); robberyT = rand(35, 60); } } return; }
  const R = robbery, rb = R.robber, vc = R.victim;
  // poses: victim with hands up (shaking); robber pointing at them, then sprinting away
  const W = vc.w; W.root.position.set(vc.x, vc.y, vc.z); W.root.rotation.set(0, vc.yaw, 0);
  if (R.state === 'robbing' || R.state === 'flee') { W.armL.rotation.x = W.armR.rotation.x = -2.9 + Math.sin(time * 18) * 0.06; W.elbowL.rotation.x = W.elbowR.rotation.x = -0.3; }
  else if (R.state === 'return') {                                       // waiting for their things: beckoning, facing whoever has it
    const L = R.loot, tf = L.carrier ? L.carrier.focus() : { x: L.x, z: L.z };
    const want = Math.atan2(tf.x - vc.x, tf.z - vc.z); vc.yaw += Math.atan2(Math.sin(want - vc.yaw), Math.cos(want - vc.yaw)) * (1 - Math.exp(-4 * dt));
    W.armR.rotation.x = -1.4 + Math.sin(time * 7) * 0.35; W.elbowR.rotation.x = -0.9 - Math.sin(time * 7) * 0.4;
    W.armL.rotation.x = 0; W.elbowL.rotation.x = -0.2;
  } else { W.armR.rotation.x = -2.6 + Math.sin(time * 9) * 0.5; W.armL.rotation.x = -0.6; W.elbowL.rotation.x = -1.2; W.elbowR.rotation.x = -0.2; }   // hugging it, waving thanks
  if (R.state === 'done') { R.doneT += dt; if (R.doneT > 5) endRobbery(); return; }
  R.t -= dt;
  if (R.state === 'return') {
    updateLoot(R, dt);
    if (R.t <= 0 && robbery === R && R.state === 'return') { for (const q of players) toast(q, `😞 The victim gave up waiting for their ${R.loot.name}`, true); endRobbery(); }
    return;
  }
  if (!isNight() && R.state === 'robbing') { endRobbery(); return; }   // daylight: the robber slinks off
  // who's closest?
  let near = null, nd = Infinity;
  for (const p of players) { const f = p.focus(), d = Math.hypot(f.x - rb.x, f.z - rb.z); if (d < nd) { nd = d; near = p; } }
  if (R.state === 'robbing') {
    if (nd < 16) { R.state = 'flee'; for (const q of players) toast(q, '🏃 The robber is running — chase them!', true); }
    else if (R.t <= 0) { for (const q of players) toast(q, '😞 Too late — the robber got away', true); endRobbery(); return; }
  }
  if (R.state === 'flee') {
    R.fleeT += dt;
    // run away from the nearest player, steering round buildings / out-of-bounds
    const f = near.focus(); let ax = rb.x - f.x, az = rb.z - f.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    const sp = R.fleeT < 12 ? 5.4 : 4.4, step = sp * dt;                    // gets tired after a while
    let moved = false;
    // only squeezes through gaps a ride can follow (≥ 2 m wide), so the chase is always possible
    for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6]) {
      const c = Math.cos(a), s = Math.sin(a), dx = ax * c - az * s, dz = ax * s + az * c;
      const nx = rb.x + dx * step, nz = rb.z + dz * step;
      if (!blockedAt(nx, nz, 1.1) && isAllowed(nx, nz)) { rb.x = nx; rb.z = nz; rb.yaw = Math.atan2(dx, dz); moved = true; break; }
    }
    rb.y = groundHeight(rb.x, rb.z).h; rb.phase += (moved ? sp : 0) * dt * 2.6;
    if (nd > 75 || R.fleeT > 40) { for (const q of players) toast(q, '😞 The robber got away', true); endRobbery(); return; }
  }
  // robber animation
  const B = rb.w; B.root.position.set(rb.x, rb.y, rb.z); B.root.rotation.set(0, rb.yaw, 0);
  if (R.state === 'robbing') { B.legL.rotation.x = B.legR.rotation.x = 0; B.armR.rotation.x = -1.45; B.elbowR.rotation.x = -0.1; B.armL.rotation.x = -0.2; B.elbowL.rotation.x = -0.6; }
  else { const s = Math.sin(rb.phase) * 0.8; B.legL.rotation.x = s; B.legR.rotation.x = -s; swingArms(B, s * 1.2, 1); }
  // caught? ridden over, tackled on foot, or hit by something flying (a crashed ride / a ragdoll)
  for (const p of players) {
    if (p.state === 'ride' && p.speed() > 2.5 && d2(p.pos.x, p.pos.z, rb.x, rb.z) < 1.5 * 1.5) {
      catchRobber(R, p.vel.x * 1.2, 5 + p.speed() * 0.3, p.vel.y * 1.2, p); p.vel.multiplyScalar(0.8); p.rollV += 0.6; return;
    }
    if (p.state === 'foot' && !p.sleeping && Math.abs(p.wv) > 3.5 && d2(p.wpos.x, p.wpos.z, rb.x, rb.z) < 0.9 * 0.9) {
      const s = Math.sin(p.wyaw), c = Math.cos(p.wyaw); catchRobber(R, s * 6, 4, c * 6, p); return;   // flying tackle
    }
  }
  for (const s of flyingBodies()) {
    const v = s.b.velocity, bp = s.b.position;
    if (v.length() > 2.5 && bp.y < rb.y + 2.1 && d2(bp.x, bp.z, rb.x, rb.z) < (s.r + 0.45) ** 2 && s.ped !== rb) { catchRobber(R, v.x, Math.max(3, v.y + 2), v.z); return; }
  }
}

// Everything that can go flying and hit someone: your crashed ride, your ragdolling body parts,
// and knocked-over pedestrians (so one can bowl over the next).
function flyingBodies() {
  const out = [];
  for (const p of players) {
    if (p.state !== 'ragdoll') continue;
    if (p.wreckBody) out.push({ b: p.wreckBody, r: 1.0, who: p });
    if (p.rag) for (const k of ['torso', 'head', 'legL', 'legR', 'foreL', 'foreR']) if (p.rag[k]) out.push({ b: p.rag[k].body, r: 0.35, who: p });
  }
  for (const pd of peds) if (pd.rag) out.push({ b: pd.rag.bodies.torso.body, r: 0.4, ped: pd });
  return out;
}
function updatePeds(dt) {
  if (!started) return;
  while (peds.length < pedCount()) placePed(makePed(), false);
  const flying = flyingBodies().filter(s => s.b.velocity.length() > 2.5 && s.b.position.y < 2.4);
  while (peds.length > pedCount()) { const pd = peds.find(q => !q.rag); if (!pd) break; pd.w.root.removeFromParent(); peds.splice(peds.indexOf(pd), 1); }
  for (const pd of peds) {
    if (pd.rag) {
      pd.rag.t += dt;
      const tb = pd.rag.bodies.torso.body;
      if (pd.rag.t > 3.5 && (tb.velocity.length() < 1.5 || pd.rag.t > 7)) standUpPed(pd);
      continue;
    }
    const f = players.map(p => p.focus());
    if (!f.some(q => d2(q.x, q.z, pd.x, pd.z) < 150 * 150)) { placePed(pd); continue; }     // recycle far-away strollers
    // only townsfolk near a player cast a shadow (far ones are a few pixels tall; their shadows were the busiest part of the shadow pass)
    const shade = f.some(q => d2(q.x, q.z, pd.x, pd.z) < 40 * 40);
    if (pd.shade !== shade) { pd.shade = shade; pd.w.root.traverse(o => { if (o.isMesh) o.castShadow = shade; }); }
    // pause for someone walking right in front of them
    const r0 = ringAt(pd.u), fx = r0.dx * pd.dir, fz = r0.dz * pd.dir;
    let blocked = false;
    for (const p of players) if (p.state === 'foot' && !p.sleeping) { const ox = p.wpos.x - pd.x, oz = p.wpos.z - pd.z; if (ox * fx + oz * fz > 0 && ox * ox + oz * oz < 1.4 * 1.4) blocked = true; }
    for (const o of peds) if (o !== pd && !o.rag) { const ox = o.x - pd.x, oz = o.z - pd.z; if (ox * fx + oz * fz > 0.2 && ox * ox + oz * oz < 0.9 * 0.9) blocked = true; }
    if (pd.wait > 0) { pd.wait -= dt; blocked = true; }
    const v = blocked ? 0 : pd.speed;
    pd.u += v * pd.dir * dt;
    const r = ringAt(pd.u); pd.x = pd.lot.cx + r.x; pd.z = pd.lot.cz + r.z; pd.y = groundHeight(pd.x, pd.z).h;
    const wantYaw = Math.atan2(r.dx * pd.dir, r.dz * pd.dir); let dy = wantYaw - pd.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); pd.yaw += dy * (1 - Math.exp(-8 * dt));
    pd.phase += v * dt * 2.6;
    const s = Math.sin(pd.phase) * 0.6 * (v > 0 ? 1 : 0), W = pd.w;
    W.root.position.set(pd.x, pd.y, pd.z); W.root.rotation.set(0, pd.yaw, 0);
    W.legL.rotation.x = s; W.legR.rotation.x = -s; swingArms(W, s, 0.6);
    if (Math.random() < dt * 0.02) pd.dir *= -1;                          // change their mind now and then
    // hit by a flying ride, a ragdolling rider or another flying pedestrian
    let struck = false;
    for (const s of flying) {
      if (s.ped === pd) continue;
      const bp = s.b.position; if (d2(bp.x, bp.z, pd.x, pd.z) > (s.r + 0.4) ** 2 || bp.y > pd.y + 2.1) continue;
      const v = s.b.velocity;
      knockPed(pd, v.x * 0.9, Math.max(3, v.y + 2.5), v.z * 0.9);
      v.scale(0.75, v);                                                   // the hit takes some of its speed
      if (s.who) toast(s.who, pick(['🎳 Bowled them over!', 'Human bowling!', 'Sorry!!', 'Collateral damage!']), true);
      struck = true; break;
    }
    if (struck) continue;
    // players riding into them
    for (const p of players) {
      if (p.state !== 'ride') continue;
      const ox = pd.x - p.pos.x, oz = pd.z - p.pos.z; if (ox * ox + oz * oz > 1.0) continue;
      const sp = p.speed();
      if (sp > 2.5) {
        knockPed(pd, p.vel.x * 1.15, 4 + sp * 0.35, p.vel.y * 1.15);
        p.vel.multiplyScalar(0.82); p.rollV += (Math.random() < 0.5 ? -1 : 1) * (0.4 + sp * 0.04);
        toast(p, pick(pedHits), true); sfx('bump');
      } else { const l = Math.hypot(ox, oz) || 1; pd.wait = 1.2; p.vel.multiplyScalar(0.5); p.pos.x -= ox / l * 0.05; p.pos.z -= oz / l * 0.05; }
      break;
    }
  }
}
// Safety net: a car that has been stuck for a long time, out of the players' sight, quietly moves to a free
// spot elsewhere in town. Traffic can never stay frozen.
function relocateCar(c) {
  releaseLocks(c); if (c.detour) { c.detour.st.busy = null; c.detour = null; }
  const far = (x, z) => players.every(p => { const f = p.focus(); return d2(f.x, f.z, x, z) > 70 * 70; });
  for (let tries = 0; tries < 40; tries++) {
    const [x, z] = pick(nodeList()), nb = neighbors(x, z); if (!nb.length) continue;
    const to = pick(nb), t = rand(12, 30), [px, pz] = lanePt([x, z], to, t);
    if (!far(px, pz) || cars.some(o => o !== c && d2(o.mesh.position.x, o.mesh.position.z, px, pz) < 12 * 12)) continue;
    Object.assign(c, { from: [x, z], to, prev: null, next: chooseNext([x, z], to), t, speed: 0, lane: LANE, laneTarget: LANE, laneV: 0,
      backOut: false, headOnT: 0, cornerLane: undefined, passing: null, stuckT: 0, yieldT: 0, waitT: 0 });
    c.mesh.position.y = 0; carPose(c, true);
    return true;
  }
  return false;
}
function updateStuckCars(dt) {
  for (const c of cars) {
    if (c.detour) { c.stuckT = 0; continue; }
    c.stuckT = c.speed < 0.3 ? (c.stuckT || 0) + dt : 0;
    if (c.stuckT > 18) {
      const p = c.mesh.position;
      if (players.every(q => { const f = q.focus(); return d2(f.x, f.z, p.x, p.z) > 45 * 45; })) relocateCar(c);
      else if (c.stuckT > 40) relocateCar(c);                             // even in view, never longer than this
    }
  }
}
function carHits(c, x, z, hw, hl) {   // is (x, z) inside the car's footprint (half width / half length)?
  const s = Math.sin(c.yaw), co = Math.cos(c.yaw), ox = x - c.mesh.position.x, oz = z - c.mesh.position.z;
  return Math.abs(ox * co - oz * s) < hw && Math.abs(ox * s + oz * co) < hl;
}
function removeCar(c) { if (c.detour) c.detour.st.busy = null; releaseLocks(c); c.mesh.removeFromParent(); world.removeBody(c.body); cars.splice(cars.indexOf(c), 1); }
