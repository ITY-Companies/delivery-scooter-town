'use strict';
// =====================================================================
//  SHOP + GARAGE + MAPS
//  Shop and Garage share one full-screen "showroom": the game pauses and the camera looks at a parked copy of player
//  1's rider in front of the house (the showcase, see 22-menu.js), which shows the ride / look you are looking at.
//    🛒 Shop   = where you BUY: Rides, Style (try on, then buy), Upgrades, Maps.
//    🏍️ Garage = what you OWN: pick your ride, wear your helmets / skins / colours.
//  Maps: the Map button next to PLAY (and in the pause menu) picks where you ride. New maps are bought in the Shop;
//  future maps can come from the Battle Pass or as Shop exclusives (MAPS below).
// =====================================================================
let shopOpen = false, styleOpen = false;                                 // styleOpen = the Style page is showing (closer camera)
let shopMode = 'shop', gTab = 'rides', gSel = 'scooter';
const RIDE_ORDER = Object.keys(VEHICLES);
const rideIcon = k => VEHICLES[k].icon || { scooter: '🛵', bike: '🚲', moto: '🏍️' }[k] || '🛵';
const money$ = n => '$' + Math.round(n).toLocaleString();
// the ride player 1 is on now (in the game), or will start on (main menu: the ride for the picked map)
const curRide = () => players[0]?.vk || rideFor(0, pickedMap());

// ---------- maps ----------
// world: which WORLDS entry it is (null = not built yet). district: the DISTRICTS entry you buy to own it.
// soon: 'pass' (a future Battle Pass reward) or 'shop' (a future Shop exclusive).
const MAPS = [
  { name: 'City', icon: '🏙️', world: 0, desc: 'Downtown, Suburbs and Harbor. Scooter, Cargo Bike and Motorcycle.' },
  { name: 'Dune Town', icon: '🏜️', world: 1, district: 3, desc: 'A sandy desert with dunes, ×2.6 pay and 4 off-road rides. Comes with a free 🛻 Old Truck.' },
  { name: 'Snow Peak', icon: '🏔️', world: null, soon: 'pass', pass: 'snow', desc: 'Icy mountain roads and ski-lodge deliveries.' },
  { name: 'Tropic Isle', icon: '🏝️', world: null, soon: 'shop', desc: 'Beach boardwalks, palm trees and smoothie runs.' },
];
const mapOwned = m => m.world === 0 || (m.district != null && !!save.districts[m.district]) || (m.pass && save.bp?.maps.includes(m.pass));
const pickedMap = () => { const m = MAPS[save.map | 0]; return m && m.world != null && mapOwned(m) ? m.world : 0; };

// ---------- showroom on / off ----------
function enterShowroom() {
  document.body.classList.add('showroom');                              // hides the lobby / HUD / touch controls
  muteEngines();
}
function leaveShowroom() {
  if (shopOpen) return;
  document.body.classList.remove('showroom');
  if (started) removeShowcase();
  else { buildShowcase(); renderMenu(); }                                // back to the lobby: your own ride again
}

const SCREEN_TABS = {
  shop: [['rides', '🛵 Rides'], ['style', '🎨 Style'], ['upgrades', '⬆️ Upgrades'], ['maps', '🗺️ Maps']],
  garage: [['rides', '🛵 My rides'], ['style', '🎨 My style']],
};
// mode: 'shop' or 'garage'; tab: one of SCREEN_TABS[mode]
function toggleShop(force, mode = 'shop', tab = 'rides') {
  const open = force ?? !shopOpen;
  shopOpen = open;
  document.getElementById('shop').classList.toggle('hidden', !shopOpen);
  if (shopOpen) { stylePrev = null; showPage(mode, tab); enterShowroom(); }
  else { styleOpen = false; stylePrev = null; players[0]?.applyLook(); leaveShowroom(); }
}
const toggleStyle = force => toggleShop(force, 'garage', 'style');      // (older callers)
function showPage(mode, tab) {
  shopMode = mode; gTab = tab; stylePrev = null;
  gSel = mode === 'garage' || save.owned[curRide()] ? curRide() : gSel;
  document.getElementById('shopTitle').textContent = mode === 'shop' ? '🛒 Shop' : '🏍️ Garage';
  document.getElementById('shop').classList.toggle('garage', mode === 'garage');
  renderShop();
  document.getElementById('garagePanel').scrollTop = 0;
}

// ---------- rendering ----------
const statBar = (label, v, color = '#3fa7ff') => `<div class="gstat"><span>${label}</span><div class="gbar"><i style="width:${clamp(v, 0, 1) * 100}%;background:${color}"></i></div></div>`;
function rideState(k) {                                                  // owned / needs a map first / price
  const v = VEHICLES[k], w = rideWorld(k);
  if (save.owned[k]) return { owned: true, w };
  if (v.needs && !save.districts[v.needs]) return { locked: DISTRICTS[v.needs].name, w };
  return { cost: v.cost, w };
}
const stripRides = () => shopMode === 'garage' ? RIDE_ORDER.filter(k => save.owned[k]) : RIDE_ORDER;
function renderShop() {
  const $ = id => document.getElementById(id);
  styleOpen = gTab === 'style';
  $('shopMoney').textContent = `💰 ${money$(save.money)}`;
  $('garageTabs').innerHTML = SCREEN_TABS[shopMode].map(([k, l]) => `<button data-tab="${k}" class="${gTab === k ? 'on' : ''}">${l}</button>`).join('');
  const rides = gTab === 'rides';
  $('shop').classList.toggle('rides', rides);
  if (rides && !stripRides().includes(gSel)) gSel = stripRides()[0];
  if (gTab === 'style') renderStyle();
  else buildShowcase(rides ? gSel : curRide());
  $('garageStrip').innerHTML = rides ? stripRides().map(k => {
    const st = rideState(k), riding = players.length ? players.some(p => p.vk === k) : curRide() === k;
    const tag = riding ? '<em class="ok">Riding</em>' : st.owned ? '<em class="ok">✓ Owned</em>' : st.locked ? '<em>🔒 Map</em>' : `<em>${money$(st.cost)}</em>`;
    const where = st.w === 1 ? '<i class="gwhere dune">🏜️ Dune</i>' : '<i class="gwhere city">🏙️ City</i>';   // which map the ride is for
    return `<button class="gcard ${k === gSel ? 'on' : ''} ${st.locked ? 'locked' : ''}" data-sel="${k}">${where}<b>${rideIcon(k)}</b><span>${VEHICLES[k].name}</span>${tag}</button>`;
  }).join('') : '';
  if (gTab !== 'style') $('garagePanel').innerHTML = rides ? ridePanel(gSel) : gTab === 'upgrades' ? upgradesPanel() : mapsPanel();
  $('garageStrip').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });   // keep the picked ride in view
}
function ridePanel(k) {
  const v = VEHICLES[k], st = rideState(k), town = st.w === 1 ? 'Dune Town' : 'the City';
  let btns;
  if (st.owned && shopMode === 'shop') {                                 // the Shop only sells: riding it happens in the Garage
    btns = `<button class="gbtn done" disabled>✓ You own it</button><button class="gbtn go" data-mode="garage" data-to="rides">🏍️ Ride it · open Garage</button>`;
  } else if (st.owned) {
    const riders = players.length ? players : [{ vk: rideFor(0, pickedMap()) }];   // (main menu: player 1's ride on the picked map)
    btns = riders.map((p, i) => {
      const lbl = riders.length > 1 ? `P${i + 1} ` : '';
      const here = st.w === (players.length ? curWorld() : pickedMap());
      const on = players.length && here ? p.vk === k : rideFor(i, st.w) === k;
      if (on) return `<button class="gbtn done" disabled>✓ ${lbl}${here ? 'Riding' : `Your ride in ${town}`}</button>`;
      return `<button class="gbtn go" data-equip="${k}" data-p="${i}">${here ? `🛵 ${lbl}Ride it` : `${lbl}Use in ${town}`}</button>`;
    }).join('') + '<button class="gbtn more" data-mode="shop" data-to="rides">🛒 Get more rides in the Shop</button>';
  } else if (st.locked) {                                                // a Dune Town ride before the Dune Town map is bought
    btns = `<button class="gbtn buy dunebuy" data-mode="shop" data-to="maps">🗺️ Get the Dune Town map first</button>
      <p class="gnote">This ride only works on the Dune Town map. Buy the map in Shop › Maps.</p>`;
  }
  else if (save.money < st.cost) btns = `<button class="gbtn" disabled>💰 ${money$(st.cost)} · need ${money$(st.cost - save.money)} more</button>`;
  else btns = `<button class="gbtn buy" data-buy="${k}">Buy for ${money$(st.cost)}</button>`;
  return `<div class="gname">${rideIcon(k)} ${v.name}</div>
    <div class="gtown ${st.w === 1 ? 'dune' : ''}">${st.w === 1 ? '🏜️ Dune Town map only' : '🏙️ City map only'}${v.wheels4 ? ' · 4 wheels' : ''}</div>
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
// Shop › Maps: whole maps (pick them with the Map button next to PLAY), then the City's extra districts
function mapsPanel() {
  const mapRows = MAPS.map(m => {
    let act;
    if (m.soon && mapOwned(m)) act = '<span class="gsoon pass">✓ Yours<small>arrives soon</small></span>';
    else if (m.soon === 'pass') act = '<button class="gbtn buy passgo" data-openpass="1">🎟️ Battle Pass</button>';
    else if (m.soon) act = '<span class="gsoon shop">💎 Exclusive<small>coming soon</small></span>';
    else if (mapOwned(m)) act = '<span class="gok">✓ Owned</span>';
    else { const D = DISTRICTS[m.district]; act = `<button class="gbtn buy" data-district="${m.district}" ${save.money < D.cost ? 'disabled' : ''}>${money$(D.cost)}</button>`; }
    return `<div class="grow ${m.soon ? 'soon' : ''}"><div class="gri">${m.icon}</div><div class="grb"><b>${m.name}</b><small>${m.desc}</small></div>${act}</div>`;
  }).join('');
  const districtRows = DISTRICTS.map((D, i) => [D, i]).filter(([D]) => !D.world && D.cost).map(([D, i]) => {
    const act = save.districts[i] ? '<span class="gok">✓ Open</span>'
      : `<button class="gbtn buy" data-district="${i}" ${save.money < D.cost ? 'disabled' : ''}>${money$(D.cost)}</button>`;
    return `<div class="grow"><div class="gri">${['🏙️', '🏡', '⚓'][i]}</div><div class="grb"><b>${D.name}</b><small>New streets in the City. ×${D.mult} pay per box</small></div>${act}</div>`;
  }).join('');
  return `<div class="gname">🗺️ Maps</div><p class="gdesc">Buy a map here, then pick it with the 🗺️ Map button next to PLAY.</p>
    <div class="glist">${mapRows}</div><div class="sth gsub">🏙️ City districts</div><div class="glist">${districtRows}</div>`;
}
function stepRide(d) {
  const L = stripRides(), i = L.indexOf(gSel);
  gSel = L[(i + d + L.length) % L.length];
  sfx('click'); renderShop();
}
function buyDistrict(i) {
  const D = DISTRICTS[i];
  if (save.districts[i] || save.money < D.cost) return;
  save.money -= D.cost; save.districts[i] = true; barriers[i].forEach(g => g.removeFromParent()); sfx('coin');
  if (D.world) save.owned.truck = true;                                   // 🎁 the Old Truck comes with it, so you've got a ride there
  banner(D.world ? `🏜️ ${D.name} map unlocked! Free 🛻 Old Truck included. Pick it with the 🗺️ Map button` : `🎉 ${D.name} unlocked!`, 5);
  for (let k = 0; k < (D.world ? 12 : 6); k++) spawnCar(i);
}
document.getElementById('shop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'closeShop') { toggleShop(false); return; }
  if (b.dataset.openpass) { toggleShop(false); togglePass(true); return; }
  if (b.dataset.mode) { sfx('click'); showPage(b.dataset.mode, b.dataset.to || 'rides'); return; }
  if (b.dataset.tab) { sfx('click'); showPage(shopMode, b.dataset.tab); return; }
  if (gTab === 'style' && handleStyleClick(b)) return;
  if (b.dataset.step) { stepRide(+b.dataset.step); return; }
  if (b.dataset.sel) { gSel = b.dataset.sel; renderShop(); return; }
  if (b.dataset.buy) { const v = VEHICLES[b.dataset.buy]; if (save.money >= v.cost) { save.money -= v.cost; save.owned[b.dataset.buy] = true; sfx('coin'); } }
  if (b.dataset.equip) {                                                   // ride it now (this map), or pick it for its own map
    const i = +b.dataset.p, k = b.dataset.equip, w = rideWorld(k);
    if (w === 1) save.vehD[i] = k; else save.veh[i] = k;
    if (players.length && w === curWorld()) players[i]?.setVehicle(k);
    sfx('boing');
  }
  if (b.dataset.up) { const k = b.dataset.up, c = UPGRADES[k].cost(save.up[k]); if (save.money >= c && save.up[k] < UPGRADES[k].max) { save.money -= c; save.up[k]++; sfx('coin'); } }
  if (b.dataset.district) buyDistrict(+b.dataset.district);
  persist(); renderShop();
});
document.getElementById('shopBtn').addEventListener('click', () => toggleShop());

// ---------- style ----------
// Shop: tap anything to try it on, then Buy. Garage: only what you own, tap to wear.
// slots: hat + skin (named items, HATS / SKINS in 01-core.js) and helmet / shirt / paint (colours, STYLE)
let stylePrev = null;                                                    // { slot, c } being tried on (not bought yet)
let styleTab = 'hat';
const ITEM_SLOTS = { hat: HATS, skin: SKINS };
const styleItem = (slot, c) => ITEM_SLOTS[slot]
  ? { name: ITEM_SLOTS[slot][c].name, price: ITEM_SLOTS[slot][c].price, pass: ITEM_SLOTS[slot][c].pass }
  : { name: STYLE[slot].label.toLowerCase(), price: STYLE[slot].price };
function renderStyle() {
  const shop = shopMode === 'shop';
  const cos = { ...save.cos };
  if (stylePrev) cos[stylePrev.slot] = stylePrev.c;
  buildShowcase(curRide(), cos);
  const hex = c => '#' + new THREE.Color(c).getHexString();
  const owned = (slot, c) => save.cosOwned.includes(`${slot}:${c}`);
  const tabs = [['hat', '⛑️ Helmets'], ['skin', '👕 Suits'], ['colors', '🎨 Colours']];
  let html = `<div class="tabs stabs">${tabs.map(([k, l]) => `<button data-stab="${k}" class="${styleTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const toShop = what => `<button class="gbtn more" data-mode="shop" data-to="style">🛒 Get more ${what} in the Shop</button>`;
  if (ITEM_SLOTS[styleTab]) {
    const slot = styleTab, L = ITEM_SLOTS[slot];
    const items = Object.entries(L).filter(([k]) => shop || owned(slot, k));
    html += `<p class="gdesc">${shop ? (slot === 'hat' ? 'Helmet styles. 🎨 ones take your helmet colour.' : 'A suit changes your whole outfit. Ones marked with a helmet match it as a set.') + ` ${TAP} to try it on.`
      : `Your ${slot === 'hat' ? 'helmets' : 'suits'}. ${TAP} to wear.`}</p>
      <div class="hgrid"><button class="hcard ${cos[slot] == null ? 'on' : ''}" data-style="${slot}" data-c="default"><i>${slot === 'hat' ? '⛑️' : '🧥'}</i><b>Classic</b><em class="ok">${cos[slot] == null ? '✓ Wearing' : 'Free'}</em></button>`;
    for (const [k, it] of items) {
      const on = cos[slot] === k, mine = owned(slot, k);
      const set = slot === 'skin' && it.hat ? `<s class="hset" title="Matches the ${HATS[it.hat].name} helmet">SET</s>` : '';
      html += `<button class="hcard ${on ? 'on' : ''}" data-style="${slot}" data-c="${k}">${set}<i>${it.icon}</i><b>${it.name}${it.color ? ' 🎨' : ''}</b>
        <em class="${mine ? 'ok' : it.pass ? 'pass' : ''}">${on && mine ? '✓ Wearing' : mine ? 'Owned' : it.pass ? '🎟️ Pass' : money$(it.price)}</em></button>`;
    }
    html += '</div>';
    // the matching piece of a set: suit for the helmet you have on, or helmet for the suit
    const other = slot === 'hat' ? 'skin' : 'hat', match = slot === 'hat' ? suitFor(cos.hat) : SKINS[cos.skin]?.hat;
    if (match && cos[other] !== match && (shop || owned(other, match))) {
      const M = ITEM_SLOTS[other][match];
      html += `<button class="gbtn setbtn" data-style="${other}" data-c="${match}">${M.icon} Complete the set: ${M.name} ${other === 'hat' ? 'helmet' : 'suit'}${owned(other, match) ? '' : M.pass ? ' · 🎟️ Pass' : ` · ${money$(M.price)}`}</button>`;
    }
    if (!shop) html += (items.length ? '' : `<p class="gdesc empty">You don't own any ${slot === 'hat' ? 'helmet styles' : 'suits'} yet.</p>`) + toShop(slot === 'hat' ? 'helmets' : 'suits');
  } else {
    html += `<p class="gdesc">${shop ? `${TAP} a colour to try it on.` : `Your colours. ${TAP} to use.`}</p>`;
    for (const [slot, S] of Object.entries(STYLE)) {
      const sw = S.opts.filter(c => shop || owned(slot, c)).map(c => {
        const on = cos[slot] === c;
        return `<button class="sw ${on ? 'on' : ''}" data-style="${slot}" data-c="${c}" style="background:${hex(c)}">${on ? '✓' : owned(slot, c) ? '' : '<small>$</small>'}</button>`;
      }).join('');
      const note = slot === 'shirt' && cos.skin ? '<small>(your suit covers it)</small>' : shop ? `<small>${money$(S.price)} each</small>` : '';
      html += `<div class="ssec"><div class="sth">${{ helmet: '⛑️', shirt: '🧥', paint: '🎨' }[slot]} ${S.label} ${note}</div>
        <div class="swatches"><button class="sw def ${cos[slot] == null ? 'on' : ''}" data-style="${slot}" data-c="default">Default</button>${sw}</div></div>`;
    }
    if (!shop) html += toShop('colours');
  }
  if (stylePrev) {
    const it = styleItem(stylePrev.slot, stylePrev.c), poor = save.money < it.price;
    if (it.pass) html += `<div class="gbtns sticky"><button class="gbtn buy passgo" data-openpass="1">🎟️ Battle Pass reward · see the Pass</button><button class="gbtn" data-cancelstyle="1">✕</button></div>`;
    else html += `<div class="gbtns sticky"><button class="gbtn buy" data-buystyle="1" ${poor ? 'disabled' : ''}>${poor ? `Need ${money$(it.price - save.money)} more` : `Buy ${it.name} · ${money$(it.price)}`}</button>
      <button class="gbtn" data-cancelstyle="1">✕</button></div>`;
  }
  document.getElementById('garagePanel').innerHTML = html;
}
function handleStyleClick(b) {                                           // true if the click was for the Style page
  if (b.dataset.stab) { styleTab = b.dataset.stab; sfx('click'); renderStyle(); document.getElementById('garagePanel').scrollTop = 0; return true; }
  if (b.dataset.cancelstyle) { stylePrev = null; renderStyle(); return true; }
  if (b.dataset.buystyle && stylePrev) {
    const { slot, c } = stylePrev, it = styleItem(slot, c);
    if (it.pass || save.money < it.price) return true;
    save.money -= it.price; save.cosOwned.push(`${slot}:${c}`); save.cos[slot] = c; stylePrev = null;
    sfx('coin'); persist(); players[0]?.applyLook(); renderShop(); return true;
  }
  if (b.dataset.style) {
    const slot = b.dataset.style;
    if (b.dataset.c === 'default') { save.cos[slot] = null; stylePrev = null; }
    else {
      const c = ITEM_SLOTS[slot] ? b.dataset.c : +b.dataset.c;
      if (save.cosOwned.includes(`${slot}:${c}`)) { save.cos[slot] = c; stylePrev = null; }   // owned: wear it
      else if (shopMode === 'shop') stylePrev = { slot, c };                // Shop: try it on before buying
    }
    sfx('click'); persist(); players[0]?.applyLook(); renderStyle(); return true;
  }
  return false;
}

// ---------- map picker (Map button next to PLAY, and the pause menu) ----------
let mapOpen = false;
function toggleMap(force) {
  mapOpen = force ?? !mapOpen;
  document.getElementById('mapPop').classList.toggle('hidden', !mapOpen);
  if (mapOpen) renderMapPicker();
}
function renderMapPicker() {
  const here = players.length ? curWorld() : pickedMap();
  document.getElementById('mapList').innerHTML = MAPS.map((m, i) => {
    let act, cls = '';
    if (m.soon && mapOwned(m)) { cls = 'soon'; act = '<span class="mtag ok">✓ Yours · arrives soon</span>'; }
    else if (m.soon === 'pass') { cls = 'soon'; act = '<button class="mpass" data-openpass="1">🎟️ Battle Pass tier 20</button>'; }
    else if (m.soon) { cls = 'soon'; act = '<span class="mtag shop">💎 Shop exclusive · soon</span>'; }
    else if (!mapOwned(m)) { cls = 'locked'; act = `<button class="mbuy" data-mapshop="1">🛒 Buy in Shop · ${money$(DISTRICTS[m.district].cost)}</button>`; }
    else if (m.world === here) { cls = 'on'; act = `<span class="mtag ok">✓ ${players.length ? 'You are here' : 'Selected'}</span>`; }
    else act = `<button class="mpick" data-pickmap="${i}">${players.length ? '🚚 Go there' : '▶ Select'}</button>`;
    return `<div class="mapcard ${cls}"><div class="mapart"><b>${m.icon}</b>${mapOwned(m) ? '' : '<i>🔒</i>'}</div>
      <div class="mapname">${m.name}</div><div class="mapdesc">${m.desc}</div>${act}</div>`;
  }).join('');
}
document.getElementById('mapPop').addEventListener('click', e => {
  if (e.target.id === 'mapPop' || e.target.id === 'closeMap') { toggleMap(false); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.openpass) { toggleMap(false); togglePass(true); return; }
  if (b.dataset.mapshop) { toggleMap(false); if (pauseOpen) togglePause(false); toggleShop(true, 'shop', 'maps'); return; }
  if (b.dataset.pickmap) {
    const m = MAPS[+b.dataset.pickmap]; if (!m || !mapOwned(m)) return;
    save.map = +b.dataset.pickmap; persist(); sfx('boing'); toggleMap(false);
    if (players.length) { if (pauseOpen) togglePause(false); if (m.world !== curWorld()) travelTo(m.world); }
    else { buildShowcase(); renderMenu(); }
  }
});
document.getElementById('mapBtn').addEventListener('click', () => toggleMap(true));

// 🚚 travel between the maps (boxes you carry come along; on foot you hop back on first)
function travelTo(w) {
  const W = WORLDS[w]; if (!W) return;
  players.forEach((p, i) => {
    if (p.state === 'ragdoll') p.respawn();
    if (p.sleeping) p.wake();
    if (p.state === 'foot') { p.held.splice(0).forEach(b => p.pushBox(b)); p.mount(); }
    if (p.vk !== rideFor(i, w)) p.setVehicle(rideFor(i, w));             // swap to this map's ride (city bikes stay home)
    const [x, z, yaw] = W.spawn;
    p.pos.set(x + i * 3, 0, z - i * 6); p.yaw = yaw; p.vel.set(0, 0); p.vf = 0; p.y = groundHeight(p.pos.x, p.pos.z).h; p.vy = 0;
    p.roll = p.rollV = p.pitch = p.pitchV = 0; p.lastSafe.set(p.pos.x, 0, p.pos.z);
    p.snapCamera(); p.route = null; p.routeT = 0;
  });
  spawnT = 0.5;                                                          // the new map's orders start popping up right away
  sfx('boing'); banner(`${W.icon} Welcome to ${W.name}!`, 3.5);
}
