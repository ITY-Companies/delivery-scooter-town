'use strict';
// =====================================================================
//  SHOP
// =====================================================================
let shopOpen = false;
function toggleShop(force) {
  shopOpen = force ?? !shopOpen;
  document.getElementById('shop').classList.toggle('hidden', !shopOpen);
  if (shopOpen) renderShop();
}
const statBar = (label, v) => `<div class="stat"><span style="width:62px">${label}</span><div class="bar"><i style="width:${clamp(v, 0, 1) * 100}%"></i></div></div>`;
function renderShop() {
  document.getElementById('shopMoney').textContent = `💰 $${save.money}`;
  const vEl = document.getElementById('shopVehicles');
  vEl.innerHTML = Object.entries(VEHICLES).map(([k, v]) => {
    const owned = save.owned[k];
    const lockedBy = v.needs && !save.districts[v.needs] ? DISTRICTS[v.needs].name : null;
    const w = rideWorld(k), here = w === curWorld(), townName = w === 1 ? 'Dune Town' : 'the city';
    const riders = players.length ? players : [{ vk: rideFor(0, 0) }];  // (from the main menu: player 1's city ride)
    const equipBtns = owned ? riders.map((p, i) => {
      const lbl = players.length > 1 ? `P${i + 1} ` : '';
      if (here) return `<button data-equip="${k}" data-p="${i}" ${p.vk === k ? 'disabled' : ''}>${p.vk === k ? `${lbl}Riding ✓` : `Ride it ${lbl}`.trim()}</button>`;
      const picked = rideFor(i, w) === k;                                  // (other town: choose it for when you travel there)
      return `<button data-equip="${k}" data-p="${i}" ${picked ? 'disabled' : ''}>${picked ? `✓ ${lbl}Your ride in ${townName}` : `Use in ${townName} ${lbl}`.trim()}</button>`;
    }).join('')
      : lockedBy ? `<button disabled>🔒 Unlock ${lockedBy} first</button>`
      : `<button data-buy="${k}" ${save.money < v.cost ? 'disabled' : ''}>Buy $${v.cost}</button>`;
    return `<div class="item"><div class="nm">${v.icon || { scooter: '🛵', bike: '🚲', moto: '🏍️' }[k]} ${v.name} ${owned ? '<span class="owned">✓</span>' : ''}
      <small class="town">${w === 1 ? '🏜️ Dune Town only' : '🏙️ City only'}</small></div>
      <div class="ds">${v.desc}</div>${statBar('Speed', v.maxSpeed / 28)}${statBar('Boxes', v.cap / 14)}${statBar('Balance', v.stab / 1.7)}
      <div class="btns">${equipBtns}</div></div>`;
  }).join('');
  document.getElementById('shopUpgrades').innerHTML = Object.entries(UPGRADES).map(([k, u]) => {
    const l = save.up[k], maxed = l >= u.max, c = u.cost(l);
    return `<div class="item"><div class="nm">${u.icon} ${u.name} <small>Lv ${l}/${u.max}</small></div><div class="ds">${u.desc}</div>
      <div class="btns"><button data-up="${k}" ${maxed || save.money < c ? 'disabled' : ''}>${maxed ? 'Maxed' : `Upgrade $${c}`}</button></div></div>`;
  }).join('');
  const cw = curWorld();
  document.getElementById('shopDistricts').innerHTML = DISTRICTS.map((D, i) => {
    const firstOfWorld = DISTRICTS.findIndex(E => worldOf(DISTRICTS.indexOf(E)) === worldOf(i)) === i;
    const travel = started && save.districts[i] && firstOfWorld && worldOf(i) !== cw
      ? `<button class="travel" data-travel="${worldOf(i)}">🚚 Travel to ${WORLDS[worldOf(i)].name}</button>` : '';
    const ds = D.world ? `The next town: a sandy desert with adobe houses, a saloon, dune jumps and 3 new rides (Old Truck, Dune Buggy, 4x4 Pickup). Pays ×${D.mult} per box.`
      : `Pays ×${D.mult} per box${i ? ' · new restaurants, new ramps' : ''}`;
    return `<div class="item ${D.world ? 'newtown' : ''}"><div class="nm">${['🏙️', '🏡', '⚓', '🏜️'][i]} ${D.name}${worldOf(i) === cw && save.districts[i] && D.world ? ' <small>(you are here)</small>' : ''}</div>
    <div class="ds">${ds}</div>
    <div class="btns">${save.districts[i] ? '<span class="owned">Unlocked</span>' : `<button data-district="${i}" ${save.money < D.cost ? 'disabled' : ''}>Unlock $${D.cost}</button>`}${travel}</div></div>`;
  }).join('');
  // style: tap a colour to buy it (once) and wear it; "Default" is free
  const hex = c => '#' + new THREE.Color(c).getHexString();
  document.getElementById('shopStyle').innerHTML = Object.entries(STYLE).map(([slot, S]) => {
    const cur = save.cos[slot];
    const sw = S.opts.map(c => {
      const owned = save.cosOwned.includes(`${slot}:${c}`), on = cur === c;
      return `<button class="sw ${on ? 'on' : ''}" data-style="${slot}" data-c="${c}" style="background:${hex(c)}" ${!owned && save.money < S.price ? 'disabled' : ''}
        title="${owned ? 'Wear' : '$' + S.price}">${on ? '✓' : owned ? '' : `<small>$${S.price}</small>`}</button>`;
    }).join('');
    return `<div class="item"><div class="nm">${{ helmet: '⛑️', shirt: '🧥', paint: '🎨' }[slot]} ${S.label}</div>
      <div class="swatches"><button class="sw def ${cur == null ? 'on' : ''}" data-style="${slot}" data-c="default">${cur == null ? '✓' : 'Default'}</button>${sw}</div></div>`;
  }).join('');
}
document.getElementById('shop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'closeShop') { toggleShop(false); return; }
  if (b.dataset.buy) { const v = VEHICLES[b.dataset.buy]; if (save.money >= v.cost) { save.money -= v.cost; save.owned[b.dataset.buy] = true; sfx('coin'); } }
  if (b.dataset.equip) {                                                   // ride it now (this town), or pick it for its own town
    const i = +b.dataset.p, k = b.dataset.equip, w = rideWorld(k);
    if (w === 1) save.vehD[i] = k; else save.veh[i] = k;
    if (w === curWorld()) players[i]?.setVehicle(k);
  }
  if (b.dataset.style) {
    const slot = b.dataset.style, S = STYLE[slot];
    if (b.dataset.c === 'default') save.cos[slot] = null;
    else {
      const c = +b.dataset.c, key = `${slot}:${c}`;
      if (!save.cosOwned.includes(key)) { if (save.money < S.price) return; save.money -= S.price; save.cosOwned.push(key); sfx('coin'); }
      save.cos[slot] = c;
    }
    players[0]?.applyLook();
  }
  if (b.dataset.up) { const k = b.dataset.up, c = UPGRADES[k].cost(save.up[k]); if (save.money >= c && save.up[k] < UPGRADES[k].max) { save.money -= c; save.up[k]++; sfx('coin'); } }
  if (b.dataset.district) {
    const i = +b.dataset.district, D = DISTRICTS[i];
    if (save.money >= D.cost) {
      save.money -= D.cost; save.districts[i] = true; barriers[i].forEach(g => g.removeFromParent()); sfx('boing');
      if (D.world) save.owned.truck = true;                                 // 🎁 the Old Truck comes with it, so you've got a ride there
      banner(D.world ? `🏜️ ${D.name} unlocked! You get a free 🛻 Old Truck. Tap "Travel" to drive there` : `🎉 ${D.name} unlocked!`, 5);
      for (let k = 0; k < (D.world ? 12 : 6); k++) spawnCar(i);
    }
  }
  if (b.dataset.travel !== undefined) { travelTo(+b.dataset.travel); toggleShop(false); return; }
  persist(); renderShop();
  if (!started) refreshMenu();                                            // bought / equipped from the main menu
});
document.getElementById('shopBtn').addEventListener('click', () => toggleShop());
// 🚚 travel between the towns (boxes you carry come along; on foot you hop back on first)
function travelTo(w) {
  const W = WORLDS[w]; if (!W) return;
  players.forEach((p, i) => {
    if (p.state === 'ragdoll') p.respawn();
    if (p.sleeping) p.wake();
    if (p.state === 'foot') { p.held.splice(0).forEach(b => p.pushBox(b)); p.mount(); }
    if (p.vk !== rideFor(i, w)) p.setVehicle(rideFor(i, w));             // swap to this town's ride (city bikes stay home)
    const [x, z, yaw] = W.spawn;
    p.pos.set(x + i * 3, 0, z - i * 6); p.yaw = yaw; p.vel.set(0, 0); p.vf = 0; p.y = groundHeight(p.pos.x, p.pos.z).h; p.vy = 0;
    p.roll = p.rollV = p.pitch = p.pitchV = 0; p.lastSafe.set(p.pos.x, 0, p.pos.z);
    p.snapCamera(); p.route = null; p.routeT = 0;
  });
  spawnT = 0.5;                                                          // the new town's orders start popping up right away
  sfx('boing'); banner(`${W.icon} Welcome to ${W.name}!`, 3.5);
}
