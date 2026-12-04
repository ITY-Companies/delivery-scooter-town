'use strict';
// =====================================================================
//  GARAGE + STYLE (the shop)
//  Both are full-screen "showrooms": the game pauses and the camera looks at a parked copy of player 1's rider in
//  front of the house (the showcase, see 22-menu.js), which shows the ride / colours you are looking at.
//  One screen, three separate pages (each opened on its own from the main menu / pause menu):
//  Garage (browse, buy, ride), Upgrades, Towns (unlock districts, travel). Style is its own screen.
// =====================================================================
let shopOpen = false, styleOpen = false;
let gTab = 'rides', gSel = 'scooter';
const RIDE_ORDER = Object.keys(VEHICLES);
const rideIcon = k => VEHICLES[k].icon || { scooter: '🛵', bike: '🚲', moto: '🏍️' }[k] || '🛵';
const money$ = n => '$' + Math.round(n).toLocaleString();
// the ride player 1 is on now (in the game), or will start on (main menu)
const curRide = () => players[0]?.vk || rideFor(0, 0);

// ---------- showroom on / off ----------
function enterShowroom() {
  document.body.classList.add('showroom');                              // hides the lobby / HUD / touch controls
  muteEngines();
}
function leaveShowroom() {
  if (shopOpen || styleOpen) return;
  document.body.classList.remove('showroom');
  if (started) removeShowcase();
  else { buildShowcase(); renderMenu(); }                                // back to the lobby: your own ride again
}

const SHOP_TITLES = { rides: '🏍️ Garage', upgrades: '⬆️ Upgrades', towns: '🗺️ Towns' };
// page: 'rides' (the Garage), 'upgrades' or 'towns'
function toggleShop(force, page = 'rides') {
  const open = force ?? !shopOpen;
  if (open && styleOpen) { styleOpen = false; document.getElementById('styleScreen').classList.add('hidden'); }
  shopOpen = open;
  document.getElementById('shop').classList.toggle('hidden', !shopOpen);
  if (shopOpen) { gTab = page; gSel = curRide(); document.getElementById('shopTitle').textContent = SHOP_TITLES[page]; enterShowroom(); renderShop(); }
  else leaveShowroom();
}
function toggleStyle(force) {
  const open = force ?? !styleOpen;
  if (open && shopOpen) { shopOpen = false; document.getElementById('shop').classList.add('hidden'); }
  styleOpen = open;
  document.getElementById('styleScreen').classList.toggle('hidden', !styleOpen);
  stylePrev = null;
  if (styleOpen) { enterShowroom(); renderStyle(); }
  else leaveShowroom();
}

// ---------- garage ----------
const statBar = (label, v, color = '#3fa7ff') => `<div class="gstat"><span>${label}</span><div class="gbar"><i style="width:${clamp(v, 0, 1) * 100}%;background:${color}"></i></div></div>`;
function rideState(k) {                                                  // what the big button should say for ride k
  const v = VEHICLES[k], w = rideWorld(k);
  if (save.owned[k]) return { owned: true, w };
  if (v.needs && !save.districts[v.needs]) return { locked: DISTRICTS[v.needs].name, w };
  return { cost: v.cost, w };
}
function renderShop() {
  const $ = id => document.getElementById(id);
  $('shopMoney').textContent = `💰 ${money$(save.money)}`;
  const rides = gTab === 'rides';
  $('shop').classList.toggle('rides', rides);
  buildShowcase(rides ? gSel : curRide());
  $('garageStrip').innerHTML = rides ? RIDE_ORDER.map(k => {
    const st = rideState(k), riding = players.length ? players.some(p => p.vk === k) : curRide() === k;
    const tag = riding ? '<em class="ok">Riding</em>' : st.owned ? '<em class="ok">✓ Owned</em>' : st.locked ? '<em>🔒</em>' : `<em>${money$(st.cost)}</em>`;
    const where = st.w === 1 ? '<i class="gwhere dune">🏜️ Dune</i>' : '<i class="gwhere city">🏙️ City</i>';   // which town the ride is for
    return `<button class="gcard ${k === gSel ? 'on' : ''} ${st.locked ? 'locked' : ''}" data-sel="${k}">${where}<b>${rideIcon(k)}</b><span>${VEHICLES[k].name}</span>${tag}</button>`;
  }).join('') : '';
  $('garagePanel').innerHTML = rides ? ridePanel(gSel) : gTab === 'upgrades' ? upgradesPanel() : townsPanel();
  $('garageStrip').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });   // keep the picked ride in view
}
function ridePanel(k) {
  const v = VEHICLES[k], st = rideState(k), town = st.w === 1 ? 'Dune Town' : 'the city';
  let btns;
  if (st.owned) {
    const riders = players.length ? players : [{ vk: rideFor(0, 0) }];   // (main menu: player 1's city ride)
    btns = riders.map((p, i) => {
      const lbl = riders.length > 1 ? `P${i + 1} ` : '';
      const here = st.w === curWorld();
      const on = here ? p.vk === k : rideFor(i, st.w) === k;
      if (on) return `<button class="gbtn done" disabled>✓ ${lbl}${here ? 'Riding' : `Your ride in ${town}`}</button>`;
      return `<button class="gbtn go" data-equip="${k}" data-p="${i}">${here ? `🛵 ${lbl}Ride it` : `${lbl}Use in ${town}`}</button>`;
    }).join('');
  } else if (st.locked) {                                                // a Dune Town ride before Dune Town is bought: offer the map right here
    const D = DISTRICTS[v.needs], poor = save.money < D.cost;
    btns = `<button class="gbtn buy dunebuy" data-district="${v.needs}" ${poor ? 'disabled' : ''}>🏜️ Buy DUNE map · ${money$(D.cost)}</button>
      <p class="gnote">${poor ? `🔒 Need ${money$(D.cost - save.money)} more. ` : ''}Unlocks Dune Town, its rides and a free 🛻 Old Truck.</p>`;
  }
  else if (save.money < st.cost) btns = `<button class="gbtn" disabled>💰 ${money$(st.cost)} · need ${money$(st.cost - save.money)} more</button>`;
  else btns = `<button class="gbtn buy" data-buy="${k}">Buy for ${money$(st.cost)}</button>`;
  return `<div class="gname">${rideIcon(k)} ${v.name}</div>
    <div class="gtown ${st.w === 1 ? 'dune' : ''}">${st.w === 1 ? '🏜️ Dune Town only' : '🏙️ City only'}${v.wheels4 ? ' · 4 wheels' : ''}</div>
    ${st.w === 1 && curWorld() !== 1 ? '<p class="gwarn">🏜️ Made for sand: you can only ride it in Dune Town. In the city you keep your city ride.</p>' : ''}
    ${st.w !== 1 && curWorld() === 1 ? '<p class="gwarn">🏙️ A city ride: you can only ride it in the city. In Dune Town you use a Dune Town ride.</p>' : ''}
    <p class="gdesc">${v.desc}</p>
    ${statBar('Speed', v.maxSpeed / 28, '#ff9f1c')}${statBar('Boxes', v.cap / 14, '#3fa7ff')}${statBar('Balance', v.stab / 1.7, '#7ee081')}
    <div class="gfacts"><span>📦 ${v.cap} boxes</span><span>${v.tank ? `⛽ ${v.tank} L tank` : '🚲 pedal power'}</span></div>
    <div class="gbtns">${btns}</div>`;
}
function upgradesPanel() {
  return `<div class="gname">⬆️ Upgrades</div><p class="gdesc">They work on every ride you own.</p><div class="glist">` +
    Object.entries(UPGRADES).map(([k, u]) => {
      const l = save.up[k], maxed = l >= u.max, c = u.cost(l);
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      return `<div class="grow"><div class="gri">${u.icon}</div><div class="grb"><b>${u.name}</b><small>${u.desc}</small><div class="pips">${pips}</div></div>
        <button class="gbtn ${maxed ? 'done' : 'buy'}" data-up="${k}" ${maxed || save.money < c ? 'disabled' : ''}>${maxed ? 'Max' : money$(c)}</button></div>`;
    }).join('') + '</div>';
}
function townsPanel() {
  const cw = curWorld();
  return `<div class="gname">🗺️ Towns</div><p class="gdesc">Each district pays more per box.</p><div class="glist">` +
    DISTRICTS.map((D, i) => {
      const firstOfWorld = DISTRICTS.findIndex((E, j) => worldOf(j) === worldOf(i)) === i;
      const travel = started && save.districts[i] && firstOfWorld && worldOf(i) !== cw
        ? `<button class="gbtn go" data-travel="${worldOf(i)}">🚚 Go</button>` : '';
      const here = started && save.districts[i] && D.world && worldOf(i) === cw ? ' <small class="here">you are here</small>' : '';
      const ds = D.world ? `A sandy desert town with dunes and 3 new rides. ×${D.mult} pay` : `×${D.mult} pay per box`;
      const act = save.districts[i] ? (travel || '<span class="gok">✓ Open</span>')
        : `<button class="gbtn buy" data-district="${i}" ${save.money < D.cost ? 'disabled' : ''}>${money$(D.cost)}</button>`;
      return `<div class="grow"><div class="gri">${['🏙️', '🏡', '⚓', '🏜️'][i]}</div><div class="grb"><b>${D.name}${here}</b><small>${ds}</small></div>${act}</div>`;
    }).join('') + '</div>';
}
function stepRide(d) {
  const i = RIDE_ORDER.indexOf(gSel);
  gSel = RIDE_ORDER[(i + d + RIDE_ORDER.length) % RIDE_ORDER.length];
  sfx('click'); renderShop();
}
document.getElementById('shop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'closeShop') { toggleShop(false); return; }
  if (b.dataset.step) { stepRide(+b.dataset.step); return; }
  if (b.dataset.sel) { gSel = b.dataset.sel; renderShop(); return; }
  if (b.dataset.buy) { const v = VEHICLES[b.dataset.buy]; if (save.money >= v.cost) { save.money -= v.cost; save.owned[b.dataset.buy] = true; sfx('coin'); } }
  if (b.dataset.equip) {                                                   // ride it now (this town), or pick it for its own town
    const i = +b.dataset.p, k = b.dataset.equip, w = rideWorld(k);
    if (w === 1) save.vehD[i] = k; else save.veh[i] = k;
    if (w === curWorld()) players[i]?.setVehicle(k);
    sfx('boing');
  }
  if (b.dataset.up) { const k = b.dataset.up, c = UPGRADES[k].cost(save.up[k]); if (save.money >= c && save.up[k] < UPGRADES[k].max) { save.money -= c; save.up[k]++; sfx('coin'); } }
  if (b.dataset.district) {
    const i = +b.dataset.district, D = DISTRICTS[i];
    if (save.money >= D.cost) {
      save.money -= D.cost; save.districts[i] = true; barriers[i].forEach(g => g.removeFromParent()); sfx('boing');
      if (D.world) save.owned.truck = true;                                 // 🎁 the Old Truck comes with it, so you've got a ride there
      banner(D.world ? `🏜️ ${D.name} unlocked! You get a free 🛻 Old Truck. Tap "Go" to drive there` : `🎉 ${D.name} unlocked!`, 5);
      for (let k = 0; k < (D.world ? 12 : 6); k++) spawnCar(i);
    }
  }
  if (b.dataset.travel !== undefined) { toggleShop(false); travelTo(+b.dataset.travel); return; }
  persist(); renderShop();
});
document.getElementById('shopBtn').addEventListener('click', () => toggleShop());

// ---------- style: tap anything to try it on; owned items are worn straight away, new ones need "Buy" ----------
// slots: hat + skin (named items, HATS / SKINS in 01-core.js) and helmet / shirt / paint (colours, STYLE)
let stylePrev = null;                                                    // { slot, c } being tried on (not bought yet)
let styleTab = 'hat';
const ITEM_SLOTS = { hat: HATS, skin: SKINS };
const styleItem = (slot, c) => ITEM_SLOTS[slot]
  ? { name: ITEM_SLOTS[slot][c].name, price: ITEM_SLOTS[slot][c].price }
  : { name: STYLE[slot].label.toLowerCase(), price: STYLE[slot].price };
function renderStyle() {
  const $ = id => document.getElementById(id);
  $('styleMoney').textContent = `💰 ${money$(save.money)}`;
  const cos = { ...save.cos };
  if (stylePrev) cos[stylePrev.slot] = stylePrev.c;
  buildShowcase(curRide(), cos);
  const hex = c => '#' + new THREE.Color(c).getHexString();
  const owned = (slot, c) => save.cosOwned.includes(`${slot}:${c}`);
  const tabs = [['hat', '⛑️ Helmets'], ['skin', '👕 Skins'], ['colors', '🎨 Colours']];
  let html = `<div class="tabs stabs">${tabs.map(([k, l]) => `<button data-stab="${k}" class="${styleTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (ITEM_SLOTS[styleTab]) {
    const slot = styleTab, L = ITEM_SLOTS[slot];
    html += `<p class="gdesc">${slot === 'hat' ? 'Pick a helmet style. 🎨 ones take your helmet colour.' : 'A skin changes your whole outfit.'} Tap to try it on.</p>
      <div class="hgrid"><button class="hcard ${cos[slot] == null ? 'on' : ''}" data-style="${slot}" data-c="default"><i>${slot === 'hat' ? '⛑️' : '🧥'}</i><b>Classic</b><em class="ok">Free</em></button>`;
    for (const [k, it] of Object.entries(L)) {
      const on = cos[slot] === k, mine = owned(slot, k);
      html += `<button class="hcard ${on ? 'on' : ''}" data-style="${slot}" data-c="${k}"><i>${it.icon}</i><b>${it.name}${it.color ? ' 🎨' : ''}</b>
        <em class="${mine ? 'ok' : ''}">${on && mine ? '✓ Wearing' : mine ? 'Owned' : money$(it.price)}</em></button>`;
    }
    html += '</div>';
  } else {
    html += '<p class="gdesc">Tap a colour to try it on.</p>';
    for (const [slot, S] of Object.entries(STYLE)) {
      const sw = S.opts.map(c => {
        const on = cos[slot] === c;
        return `<button class="sw ${on ? 'on' : ''}" data-style="${slot}" data-c="${c}" style="background:${hex(c)}">${on ? '✓' : owned(slot, c) ? '' : '<small>$</small>'}</button>`;
      }).join('');
      const note = slot === 'shirt' && cos.skin ? '<small>(your skin covers it)</small>' : `<small>${money$(S.price)} each</small>`;
      html += `<div class="ssec"><div class="sth">${{ helmet: '⛑️', shirt: '🧥', paint: '🎨' }[slot]} ${S.label} ${note}</div>
        <div class="swatches"><button class="sw def ${cos[slot] == null ? 'on' : ''}" data-style="${slot}" data-c="default">Default</button>${sw}</div></div>`;
    }
  }
  if (stylePrev) {
    const it = styleItem(stylePrev.slot, stylePrev.c), poor = save.money < it.price;
    html += `<div class="gbtns"><button class="gbtn buy" data-buystyle="1" ${poor ? 'disabled' : ''}>${poor ? `Need ${money$(it.price - save.money)} more` : `Buy ${it.name} · ${money$(it.price)}`}</button>
      <button class="gbtn" data-cancelstyle="1">✕</button></div>`;
  }
  $('stylePanel').innerHTML = html;
}
document.getElementById('styleScreen').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'closeStyle') { toggleStyle(false); return; }
  if (b.dataset.stab) { styleTab = b.dataset.stab; sfx('click'); renderStyle(); document.getElementById('stylePanel').scrollTop = 0; return; }
  if (b.dataset.cancelstyle) { stylePrev = null; renderStyle(); return; }
  if (b.dataset.buystyle && stylePrev) {
    const { slot, c } = stylePrev, it = styleItem(slot, c);
    if (save.money < it.price) return;
    save.money -= it.price; save.cosOwned.push(`${slot}:${c}`); save.cos[slot] = c; stylePrev = null;
    sfx('coin'); persist(); players[0]?.applyLook(); renderStyle(); return;
  }
  if (b.dataset.style) {
    const slot = b.dataset.style;
    if (b.dataset.c === 'default') { save.cos[slot] = null; stylePrev = null; }
    else {
      const c = ITEM_SLOTS[slot] ? b.dataset.c : +b.dataset.c;
      if (save.cosOwned.includes(`${slot}:${c}`)) { save.cos[slot] = c; stylePrev = null; }   // owned: wear it
      else stylePrev = { slot, c };                                         // not owned: try it on
    }
    sfx('click'); persist(); players[0]?.applyLook(); renderStyle();
  }
});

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
