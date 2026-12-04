'use strict';
// =====================================================================
//  FALLEN BOXES
// =====================================================================
function boxScale(box) {                                                  // the giant pizza is a wide, flat box
  if (box.order.kind === 'pizza') { box.mesh.scale.set(1.75, 0.55, 1.75); box.hk = 0.55; } else { box.mesh.scale.setScalar(1); box.hk = 1; }
}
function smashCake(p, box, pos) {                                       // 🎂 SPLAT: a puff of pink frosting and the box is gone
  box.mesh.removeFromParent();
  for (let i = 0; i < 7; i++) {
    const s = smokePuff(pos, rand(-1.5, 1.5), rand(0.5, 2.2), rand(-1.5, 1.5), 0.6, 0.9, 0.55, 1);
    s.material.color.set(i % 2 ? 0xffafcc : 0xfff1e6);
  }
  const o = box.order; o.lost++; o.inPlay--;
  sfx('drop'); if (p) toast(p, '🎂 SPLAT! The cake is ruined', true);
  checkOrder(o, null);
}
function spawnFallen(box, pos, quat, vel) {
  const body = new CANNON.Body({ mass: 0.6, shape: new CANNON.Box(new CANNON.Vec3(BOX_W / 2, BOX_H / 2, BOX_W / 2)),
    position: new CANNON.Vec3(pos.x, pos.y, pos.z), quaternion: new CANNON.Quaternion(quat.x, quat.y, quat.z, quat.w),
    collisionFilterGroup: G_BOX, collisionFilterMask: G_STATIC | G_BOX | G_RAG | G_WRECK, linearDamping: 0.1, angularDamping: 0.1 });
  body.velocity.copy(vel); body.angularVelocity.set(rand(-5, 5), rand(-5, 5), rand(-5, 5));
  world.addBody(body); trackDyn(body, box.mesh);
  fallen.push({ box, body, t: 0 });
}
function removeFallen(f) {
  untrackDyn(f.body); f.box.mesh.removeFromParent();
  const i = fallen.indexOf(f); if (i >= 0) fallen.splice(i, 1);
}
function scoop(p, f, toHeld = false) {
  untrackDyn(f.body); const i = fallen.indexOf(f); if (i >= 0) fallen.splice(i, 1);
  if (toHeld) p.holdBox(f.box); else p.pushBox(f.box);
  sfx('load'); toast(p, 'Scooped! 📦', true);
}
function updateFallen(dt) {
  for (const f of [...fallen]) {
    f.t += dt;
    if (f.t > 15) {
      const s = Math.max(0.01, 1 - (f.t - 15) / 1.2); f.box.mesh.scale.setScalar(s);
      if (f.t > 16.2) { const o = f.box.order; removeFallen(f); o.lost++; o.inPlay--; checkOrder(o, null); }
    } else if (f.t > 11) f.box.mesh.visible = Math.floor(f.t * 6) % 2 === 0;
    if (f.body.position.y < -20) { const o = f.box.order; removeFallen(f); o.lost++; o.inPlay--; checkOrder(o, null); }
  }
}

// =====================================================================
//  ORDERS
// =====================================================================
let orders = [], orderId = 0, spawnT = 2, pendingAngry = 0;
const MIN_ORDER_GAP = 15;                                                 // metres between two customers (beacon rings are ~10 m wide)
const tweens = [];
// which town you're in right now (orders, tasks and errands only come from that town)
const curWorld = () => { const p = players[0]; if (!p) return 0; const f = p.focus(); return worldOf(districtOf(f.x, f.z)); };
const orderWorld = o => worldOf(o.rest.di);
function unlockedRestaurants() { return restaurants.filter(r => save.districts[r.di] && worldOf(r.di) === curWorld()); }
function spawnOrder(party = false) {
  const rs = unlockedRestaurants(); if (!rs.length) return;
  const rest = pick(rs);
  const houseLots = [...lots.values()].filter(l => (l.type === 'house' || l.type === 'park') && save.districts[l.di] && worldOf(l.di) === worldOf(rest.di));
  // Pick a customer spot. Hard rule: never within MIN_ORDER_GAP of another customer (their beacons would overlap and
  // the two tasks would look like duplicates). Soft rule: at least 70 m from the restaurant; if no spot manages that,
  // take the free spot farthest from the restaurant. No free spot at all → skip this spawn (the timer tries again).
  const taken = (x, z) => orders.some(o => d2(o.dest.x, o.dest.z, x, z) < MIN_ORDER_GAP * MIN_ORDER_GAP);
  let lot = null, dest = null, bestD = -1;
  for (let tries = 0; tries < 40; tries++) {
    const l = pick(houseLots);
    const [sx, sz] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    // the customer waits on the sidewalk; slide along the kerb if a wall, cart or prop is in the way
    let door = null;
    for (const off of [0, 3, -3, 6, -6, 9, -9]) {
      const x = l.cx + sx * 16 + sz * off, z = l.cz + sz * 16 + sx * off;
      if (!blockedAt(x, z, 0.6)) { door = { x, z }; break; }
    }
    const cand = door ? { x: door.x + sx * 5.5, z: door.z + sz * 5.5, door }
      : { x: l.cx + sx * 21.5, z: l.cz + sz * 21.5, door: { x: l.cx + sx * 16.5, z: l.cz + sz * 16.5 } };
    if (taken(cand.x, cand.z)) continue;
    const dRest = d2(cand.x, cand.z, rest.pickup.x, rest.pickup.z) * (door ? 1 : 0.5);   // kerb fallback only if nothing better
    if (dRest > bestD) { lot = l; dest = cand; bestD = dRest; }
    if (door && dRest >= 70 * 70) break;
  }
  if (!dest) return;
  // ⛺ Dune Town: about a third of the orders go out over the dunes to a desert camp
  const camps = worldOf(rest.di) === 1 && MODELS.Camp ? (DUNE?.camps || []).filter(c => c.rot !== undefined && !orders.some(o => o.camp === c)) : [];
  let camp = null;
  if (!party && camps.length && Math.random() < 0.35) {
    camp = pick(camps);
    const [dx, dz] = campLocal(camp, 0, 2.6), [rx, rz] = campLocal(camp, 0, 9);
    dest = { x: rx, z: rz, door: { x: dx, z: dz, y: camp.y } };
  }
  const dist = Math.hypot(dest.x - rest.pickup.x, dest.z - rest.pickup.z) * (camp ? 1.25 : 1);   // (dune driving is slow going)
  const angry = !party && (pendingAngry > 0 || Math.random() < 0.08);
  if (angry && pendingAngry > 0) pendingAngry--;
  // ~30% of normal orders are special (once you've learned the basics)
  const kind = !party && !angry && save.total >= 3 && Math.random() < 0.3 ? pick(Object.keys(SPECIAL)) : null, S = kind && SPECIAL[kind];
  const total = party ? randi(8, 11) : S ? randi(...S.boxes) : pick([1, 2, 2, 3, 3, 3, 4, 4, 5, 6]);
  const color = party ? 0xffd700 : S ? S.color : ORDER_COLORS[orderId % ORDER_COLORS.length];
  const o = {
    id: ++orderId, rest, dest, total, toLoad: total, inPlay: 0, delivered: 0, lost: 0, earned: 0, party, angry, color, kind, spill: 0, crashes: 0, camp,
    mat: new THREE.MeshLambertMaterial({ color, flatShading: true }), mult: DISTRICTS[camp ? rest.di : lot.di].mult * (camp ? 1.3 : 1),
    limit: (20 + dist / 7 + total * 3) * (angry ? 0.7 : 1) * (party ? 1.4 : 1) * (S ? S.time : 1) * (worldOf(rest.di) === 1 ? 1.8 : 1),   // Dune Town is BIG: more time
    timeLeft: 0, started: false, waitT: worldOf(rest.di) === 1 ? 150 : 80,
  };
  o.perBox = Math.round((6 + dist * 0.07) * o.mult * (angry ? 1.8 : 1) * (party ? 1.5 : 1) * (S ? S.pay : 1));
  // beacon
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 34, 20, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
  col.position.y = 17; g.add(col);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.8, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
  const person = makeCustomer(angry); person.position.set(o.dest.door.x - dest.x, camp ? 0 : 0.3, o.dest.door.z - dest.z);
  person.rotation.y = Math.atan2(-(o.dest.door.x - dest.x), -(o.dest.door.z - dest.z)); g.add(person); o.person = person;
  const lbl = makeLabel('', { scale: 1.5, bg: '#' + new THREE.Color(color).getHexString(), fg: '#1d2433' });
  lbl.position.y = 6; g.add(lbl);
  g.position.set(dest.x, camp ? camp.y : 0, dest.z); scene.add(g);                     // (camps sit up on the dunes)
  o.beacon = g; o.label = lbl; o.ring = ring;
  orders.push(o);
  return o;
}
function makeCustomer(angry) {
  const g = new THREE.Group();
  const body = mesh(boxGeo(0.5, 0.8, 0.3), pick([0x6a4c93, 0x1982c4, 0x8ac926, 0xff595e, 0xffca3a])); body.position.y = 1.1; g.add(body);
  const head = mesh(new THREE.SphereGeometry(0.22, 8, 6), angry ? 0xff4d4d : 0xf1c27d); head.position.y = 1.75; g.add(head);
  for (const x of [-0.13, 0.13]) { const l = mesh(boxGeo(0.16, 0.7, 0.16), 0x333333); l.position.set(x, 0.35, 0); g.add(l); }
  g.userData.head = head;
  return g;
}

function loadBox(p, o, toHeld = false) {
  o.toLoad--; o.inPlay++;
  if (!o.started) { o.started = true; o.timeLeft = o.limit; }
  const box = { order: o, mesh: makeBoxMesh(o) };
  if (toHeld) p.holdBox(box); else p.pushBox(box);
  sfx('load');
  if (o.toLoad === 0) toast(p, `${o.rest.emoji} Got the whole order! Carry it to your ride`, true);
  else if (toHeld && p.held.length >= HOLD_MAX) toast(p, `🙌 Arms full! ${o.toLoad} more waiting — come back`, true);
}
function deliverBox(p, list, i) {
  const [box] = list.splice(i, 1);
  const o = box.order;
  box.mesh.getWorldPosition(_v3); scene.add(box.mesh); box.mesh.position.copy(_v3);
  tweens.push({ obj: box.mesh, from: _v3.clone(), to: new THREE.Vector3(o.dest.door.x, (o.dest.door.y || 0) + 1.2, o.dest.door.z), t: 0, dur: 0.45 });
  const tb = 1 + 0.5 * Math.max(0, o.timeLeft) / o.limit;
  const pay = Math.round(o.perBox * tb * streakMult() * (events.rush ? 2 : 1) * (o.kind === 'soup' ? 1 - 0.7 * o.spill : 1));
  save.money += pay; o.earned += pay; o.delivered++; o.inPlay--;
  sfx('coin'); toast(p, `+$${pay}`, true);
  checkOrder(o, p);
}
function checkOrder(o, p) {
  if (o.toLoad > 0 || o.inPlay > 0 || !orders.includes(o)) return;
  finishOrder(o);
  const who = p ? [p] : players;
  if (o.delivered === 0) { who.forEach(q => toast(q, '😭 Customer got nothing')); return; }
  save.todayDeliveries++; save.total++;
  // ⭐ score: all boxes arrived (and the soup stayed in), arrived fast, and nobody crashed while carrying it
  const careful = o.lost === 0 && o.spill < 0.3, fast = o.timeLeft / o.limit >= 0.3, clean = !o.crashes;
  const stars = careful + fast + clean;
  const tip = o.lost === 0 ? Math.round(o.earned * 0.25) : 0;
  // 🔥 combo: back-to-back good deliveries (2+ stars) within the combo window multiply the pay
  let combo = 0, bonus = 0;
  if (p) {
    p.combo = stars >= 2 ? (time - (p.comboAt ?? -1e9) < COMBO_WINDOW ? (p.combo || 0) + 1 : 1) : 0;
    p.comboAt = time; combo = p.combo;
    bonus = Math.round(o.earned * (comboMult(combo) - 1));
    save.bestCombo = Math.max(save.bestCombo, combo);
  }
  save.money += tip + bonus;
  if (stars === 3) save.stars3++;
  passXP(PASS_XP.delivery + stars * PASS_XP.perStar, p || players[0]);   // 🎟️ Battle Pass XP
  who.forEach(q => showResult(q, o, { stars, careful, fast, clean, tip, bonus, combo }));
  // daily challenges
  if (stars === 3) chal('stars3', 1);
  if (clean) chal('clean', 1);
  if (o.total >= 5 && o.lost === 0) chal('big', 1);
  if (o.kind) chal('special', 1);
  if (combo) chal('combo', combo);
  chal('earn', o.earned + tip + bonus);
  if (save.total === 2 && settings.needs !== 'off') banner('⛽ From now on your ride uses gas. Refuel at gas stations!', 5);
  if (save.total === 4 && settings.needs !== 'off') banner('🍔 You\'ll get hungry and tired now. Eat at food stalls, sleep at home', 5);
  if (save.todayDeliveries === DAILY_GOAL && save.lastStreakDay !== dayKey()) {
    save.streak++; save.best = Math.max(save.best, save.streak); save.lastStreakDay = dayKey();
    banner(`🔥 Daily goal hit! Streak: ${save.streak} day${save.streak > 1 ? 's' : ''} (+${Math.min(save.streak, 10) * 5}% pay)`, 5);
  }
  // hangry customers punt you if it went badly
  if (o.angry && p && p.state !== 'ragdoll' && (o.lost > 0 || o.timeLeft / o.limit < 0.35)) {
    const pf = p.focus(), dx = pf.x - o.dest.door.x, dz = pf.z - o.dest.door.z, l = Math.hypot(dx, dz) || 1;
    setTimeout(() => p.crash(new THREE.Vector3(dx / l * 14, 13, dz / l * 14), '😡 Hangry customer DROPKICK!'), 150);
  }
  persist();
}
// big "how did I do" card for a finished order
function showResult(p, o, r) {
  if (!p.panel) return;
  const el = p.panel.result, star = i => `<i class="${i < r.stars ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.18}s">★</i>`;
  const title = ['DELIVERED', 'GOOD DELIVERY', 'GREAT DELIVERY!', 'PERFECT DELIVERY!'][r.stars];
  const row = (ok, txt) => `<div class="rrow ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'} ${txt}</div>`;
  el.innerHTML = `<div class="rstars">${[0, 1, 2].map(star).join('')}</div><div class="rtitle">${o.kind ? SPECIAL[o.kind].icon + ' ' : ''}${title}</div>
    ${row(r.careful, o.kind === 'soup' && o.spill >= 0.3 ? `Soup spilled ${Math.round(o.spill * 100)}%` : r.careful ? 'Every box arrived' : `${o.lost} box${o.lost > 1 ? 'es' : ''} lost`)}
    ${row(r.fast, r.fast ? 'Speedy' : 'A bit slow')}${row(r.clean, r.clean ? 'No crashes' : 'Crashed on the way')}
    <div class="rpay">+$${o.earned}${r.tip ? ` <span>tip +$${r.tip}</span>` : ''}${r.combo >= 2 ? ` <span class="rc">🔥 combo ×${comboMult(r.combo).toFixed(2).replace(/0$/, '')} +$${r.bonus}</span>` : ''}</div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3600);
  sfx(r.stars === 3 ? 'coin' : 'load');
}
function finishOrder(o) {
  orders = orders.filter(x => x !== o);
  o.beacon.removeFromParent();
}
function failOrder(o, why) {
  for (const p of players) {
    for (const list of [p.stack, p.held]) for (let i = list.length - 1; i >= 0; i--) if (list[i].order === o) { list[i].mesh.removeFromParent(); list.splice(i, 1); }
    if (o.started) toast(p, why, true);
  }
  for (const f of [...fallen]) if (f.box.order === o) removeFallen(f);
  finishOrder(o);
}
function updateOrders(dt) {
  const target = 2 + save.districts.filter(Boolean).length + (players.length > 1 ? 1 : 0);
  spawnT -= dt;
  if (spawnT <= 0 && orders.filter(o => !o.started && orderWorld(o) === curWorld()).length < target) { spawnOrder(); spawnT = rand(3, 7); }
  for (const o of [...orders]) {
    if (o.started) { o.timeLeft -= dt; if (o.timeLeft <= 0) { failOrder(o, `❌ ${o.rest.emoji} order cancelled — too slow!`); continue; } }
    else { o.waitT -= dt; if (o.waitT <= 0) { failOrder(o, ''); continue; } }
    const carried = players.some(p => p.stack.some(b => b.order === o) || p.held.some(b => b.order === o));
    o.beacon.children[0].material.opacity = carried ? 0.32 : 0.1;
    o.ring.material.opacity = 0.5 + 0.4 * Math.sin(time * 5);
    const head = o.person.userData.head;
    if (o.angry) head.position.y = 1.75 + Math.abs(Math.sin(time * 9)) * 0.12;
    const tag = o.party ? '🎉 ' : o.angry ? '😡 ' : o.kind ? SPECIAL[o.kind].icon + ' ' : '🏠 ';
    setLabel(o.label, `${tag}${o.delivered}/${o.total}📦  ${o.started ? fmtTime(o.timeLeft) : 'waiting'}${o.kind === 'soup' && o.spill > 0.01 ? `  💦${Math.round(o.spill * 100)}%` : ''}`);
    o.label.visible = carried || o.started;
  }
  for (const r of restaurants) {
    const waiting = orders.filter(o => o.rest === r && o.toLoad > 0);
    const on = waiting.length > 0;
    r.ring.visible = r.col.visible = r.lbl.visible = r.cring.visible = on;
    if (on) {
      r.ring.material.opacity = 0.55 + 0.4 * Math.sin(time * 6); r.cring.material.opacity = 0.55 + 0.4 * Math.sin(time * 6);
      setLabel(r.lbl, `${r.emoji} ${waiting.reduce((a, o) => a + o.toLoad, 0)} boxes · park & walk in`);
    }
  }
  for (const tw of [...tweens]) {
    tw.t += dt; const k = Math.min(1, tw.t / tw.dur);
    tw.obj.position.lerpVectors(tw.from, tw.to, k); tw.obj.position.y += Math.sin(k * Math.PI) * 2; tw.obj.scale.setScalar(1 - k * 0.7);
    if (k >= 1) { tw.obj.removeFromParent(); tweens.splice(tweens.indexOf(tw), 1); }
  }
}
