'use strict';
// =====================================================================
//  HUD
// =====================================================================
const panelsEl = document.getElementById('panels');
let townMap = null;
function buildTownMap() {
  const c = document.createElement('canvas'); c.width = 1420; c.height = 920; const g = c.getContext('2d');   // x -110 … 1310, z -460 … 460
  // u = x + 110, v = z + 460   (the first town on the left, Dune Town + its big desert on the right)
  g.fillStyle = '#6fae5c'; g.fillRect(0, 0, 1420, 920);
  g.fillStyle = '#d9b27a'; g.fillRect(330 + 110, 0, 980, 920);
  if (DUNE) {                                                             // the dunes: lighter crests, darker hollows, the oasis pond
    const D = DUNE;
    for (let j = 0; j < D.nz; j++) for (let i = 0; i < D.nx; i++) {
      const h = D.h[j * D.nx + i], x = D.x0 + i * D.step, z = D.z0 + j * D.step;
      const off = D.e && D.e[j * D.nx + i] < DUNE_EDGE ? 0.62 : 1;        // the ridge beyond the edge: darker (shows the outline)
      const k = Math.min(1, h / 16), r = Math.round((226 - 40 * k + 18 * Math.sin(h)) * off), gg = Math.round((190 - 55 * k + 12 * Math.sin(h)) * off), b = Math.round((130 - 45 * k) * off);
      g.fillStyle = `rgb(${r},${gg},${b})`; g.fillRect(x + 110 - D.step / 2, z + 460 - D.step / 2, D.step + 0.5, D.step + 0.5);
    }
    if (D.oasis) { g.fillStyle = '#7fae4a'; g.beginPath(); g.arc(D.oasis.x + 110, D.oasis.z + 460, D.oasis.r + 6, 0, 7); g.fill();
      g.fillStyle = '#3fa9d8'; g.beginPath(); g.arc(D.oasis.x + 110, D.oasis.z + 460, D.oasis.r, 0, 7); g.fill(); }
  }
  g.fillStyle = '#3a86c8'; g.fillRect(0, 0, 460, 150);                 // the sea south of the harbor (z < -310)
  DISTRICTS.forEach(D => {
    g.fillStyle = '#' + new THREE.Color(D.tint).getHexString(); g.fillRect(D.xs[0] - 6 + 110, D.zs[0] - 6 + 460, D.xs[1] - D.xs[0] + 12, D.zs[1] - D.zs[0] + 12);
  });
  g.fillStyle = '#4a4e5a';
  DISTRICTS.forEach(D => {
    for (let x = D.xs[0]; x <= D.xs[1]; x += BLOCK) g.fillRect(x - 6 + 110, D.zs[0] - 6 + 460, 12, D.zs[1] - D.zs[0] + 12);
    for (let z = D.zs[0]; z <= D.zs[1]; z += BLOCK) g.fillRect(D.xs[0] - 6 + 110, z - 6 + 460, D.xs[1] - D.xs[0] + 12, 12);
  });
  for (const l of lots.values()) {
    g.fillStyle = l.type === 'restaurant' ? '#ffb703' : l.type === 'park' ? '#4f9d3a' : '#c9ccd3';
    g.fillRect(l.cx - 17 + 110, l.cz - 17 + 460, 34, 34);
  }
  townMap = c;
}
function makePanel(p) {
  const el = document.createElement('div'); el.className = 'ppanel'; el.dataset.idx = p.idx;
  el.innerHTML = `<div class="tired"></div><div class="sleepov hidden"><div>💤 Sleeping…</div><div class="sleeppct"></div><small>move to wake up</small></div>
    <div class="info"><div class="tagp name"></div><div class="tagp stackinfo"></div>
    <div class="balance"><div class="ballbl"><span>${TOUCH && !p.idx ? '' : p.idx === 0 ? 'Q' : 'U'} ◀</span><span>BALANCE</span><span>▶ ${TOUCH && !p.idx ? '' : p.idx === 0 ? 'E' : 'O'}</span></div><div class="needle"></div></div>
    <div class="tagp combo hidden"></div><div class="orders"></div></div><div class="result"></div>
    <div class="dash"><canvas class="gauge" width="460" height="240"></canvas>
      <div class="needs"><div class="need"><span>🍔</span><div class="nbar"><i class="hun"></i></div><b class="hunv"></b></div>
      <div class="need"><span>⚡</span><div class="nbar"><i class="ene"></i></div><b class="enev"></b></div></div></div>
    <canvas class="minimap" width="170" height="170"></canvas><div class="prompt hidden"></div><div class="toasts"></div><div class="crash"></div>`;
  panelsEl.appendChild(el);
  if (TOUCH && p.idx === 0) {                                            // phone: camera + reset buttons sit under the info, top left
    const quick = document.createElement('div'); quick.className = 'quick';
    // camera view + reset: small pills in the very top-left corner (like Settings / Pause on the right)
    let corner = document.getElementById('cornerL');
    if (!corner) { corner = document.createElement('div'); corner.id = 'cornerL'; document.getElementById('topbar').after(corner); }
    corner.append(document.getElementById('camBtn'), document.querySelector('.tb.reset'));
    // second row: snack bag + shop (out of the top bar), drawn as square buttons like the two above
    const bag = document.getElementById('bagBtn'), shop = document.getElementById('shopBtn');
    if (!bag.classList.contains('tb')) {
      const cnt = document.getElementById('bagCount'), sm = document.createElement('small'); sm.append(cnt);
      bag.replaceChildren('🎒', sm); shop.innerHTML = '🛒<small>shop</small>';
      bag.classList.add('tb'); shop.classList.add('tb');
    }
    quick.append(bag, shop);
    // dashboard: balance meter on top, then hunger + energy to the left of the speed / gas gauge
    const dash = el.querySelector('.dash'), row = document.createElement('div'); row.className = 'dashrow';
    row.append(el.querySelector('.needs'), el.querySelector('.gauge'));
    dash.append(el.querySelector('.balance'), row);
    el.querySelector('.info').appendChild(quick);
  }
  if (!TOUCH) {                                                           // computers: the dashboard sits where it does on phones,
    const dash = el.querySelector('.dash'), row = document.createElement('div'); row.className = 'dashrow';   // bottom centre,
    row.append(el.querySelector('.needs'), el.querySelector('.gauge')); dash.append(row); el.classList.add('dashmid');   // hunger + energy left of the gauge
  }
  const q = s => el.querySelector(s);
  p.panel = { el, name: q('.name'), stackinfo: q('.stackinfo'), needle: q('.needle'), orders: q('.orders'), map: q('.minimap').getContext('2d'),
    toasts: q('.toasts'), crash: q('.crash'), gauge: q('.gauge').getContext('2d'), hun: q('.hun'), ene: q('.ene'), hunv: q('.hunv'), enev: q('.enev'),
    prompt: q('.prompt'), tired: q('.tired'), sleepov: q('.sleepov'), sleeppct: q('.sleeppct'), promptKey: '', result: q('.result'), combo: q('.combo') };
}
function layoutPanels() {
  const n = players.length;
  players.forEach((p, i) => { Object.assign(p.panel.el.style, { left: (i * 100 / n) + '%', width: (100 / n) + '%' }); p.panel.el.classList.toggle('coop', n > 1); });
  panelsEl.querySelector('.divider')?.remove();
  if (n > 1) { const d = document.createElement('div'); d.className = 'divider'; panelsEl.appendChild(d); }
}
function toast(p, text, small = false) {
  if (!p.panel) return;
  const t = document.createElement('div'); t.className = 'toast' + (small ? ' small' : ''); t.textContent = text;
  p.panel.toasts.appendChild(t); setTimeout(() => t.remove(), 1800);
  while (p.panel.toasts.children.length > 4) p.panel.toasts.firstChild.remove();
}

function promptHTML(p) {
  const z = p.zone, tp = TOUCH && p.idx === 0;
  const keysFor = tp ? ['TAP', 'TAP', 'TAP'] : MENU_KEYS[p.idx], use = tp ? '🛵' : USE_KEYS[p.idx];
  if (p.state === 'ragdoll' || p.sleeping) return '';
  if (z) {
    if (z.menu) {
      if (p.state === 'ride' && p.speed() > 3) return `<b>${z.title}</b><span>Stop to order</span>`;
      return `<b>${z.title}</b>` + z.menu.map((m, i) => {
        const fx = m.sleep ? 'restores ⚡' : [m.hunger ? `+${m.hunger}🍔` : '', m.energy ? `+${m.energy}⚡` : ''].join(' ');
        return `<span class="opt ${save.money < m.cost ? 'poor' : ''}" data-opt="${i}"><kbd>${keysFor[i]}</kbd> ${m.icon} ${m.label} ${m.cost ? `<em>$${m.cost}</em>` : ''} <small>${fx}</small></span>`;
      }).join('') + (z.shop ? `<span class="opt" data-bag="1"><kbd>${tp ? '🎒' : 'G'}</kbd> 🎒 Snacks to go — fill your bag</span>` : '');
    }
    if (z.type === 'mart') return `<b>${z.title}</b><span class="opt" data-bag="1"><kbd>${tp ? '🎒' : 'G'}</kbd> 🎒 Buy snacks for your bag (eat them any time)</span>`;
    if (z.type === 'gas') {
      if (!p.def.tank) return `<b>${z.title}</b><span>🚲 Your bike runs on snacks, not gas</span>`;
      const full = p.fuel >= p.tankCap() - 0.01;
      return `<b>${z.title}</b><span>${full ? '✅ Tank is full' : p.speed() > 2 ? 'Stop in the ring to fill up' : `⛽ Filling… ${p.fuel.toFixed(1)} / ${p.tankCap().toFixed(0)} L · -$${p.fuelBill}`}</span>`;
    }
    if (z.type === 'counter') {
      const left = orders.filter(o => o.rest === z.rest && o.toLoad > 0).reduce((a, o) => a + o.toLoad, 0);
      const room = Math.min(HOLD_MAX, p.cap() - p.stack.length);
      return `<b>${z.title}</b><span>${!left ? 'No orders waiting here right now' : room <= 0 ? '📦 Your ride is full — go deliver first' : p.held.length >= room ? `🙌 Got ${p.held.length} (all your ride fits) — carry them out` : `📦 Grabbing boxes… ${p.held.length}/${room}`}</span>`;
    }
    if (z.type === 'park') return `<b>${z.title}</b><span data-hop="1">${z.hint.replace('[F]', `<kbd>${use}</kbd>`)}</span>`;
  }
  if (p.state === 'foot') {
    const near = d2(p.wpos.x, p.wpos.z, p.pos.x, p.pos.z) < (p.def.wheels4 ? 4.2 * 4.2 : 3.2 * 3.2);
    if (p.held.length && !near) return `<span>📦 Carrying ${p.held.length} — bring them to your ride (or straight to the customer)</span>`;
    if (near && !p.held.length) return `<span data-hop="1"><kbd>${use}</kbd> Hop on your ${p.def.name}</span>`;
  }
  return '';
}

let hudT = 0;
function updateHUD(dt) {
  for (const p of players) {
    const lim = 0.55, r = p.state === 'ride' ? p.roll : 0;
    p.panel.needle.style.left = (50 + clamp(r / lim, -1.2, 1.2) * 38) + '%';
    drawDash(p);
  }
  hudT -= dt; if (hudT > 0) return; hudT = 0.15;
  document.getElementById('money').textContent = `💰 $${save.money}`;
  document.getElementById('streak').textContent = `🔥 ${save.streak} day streak${save.streak ? ` (+${Math.min(save.streak, 10) * 5}%)` : ''}`;
  document.getElementById('daily').textContent = save.todayDeliveries >= DAILY_GOAL ? `✅ Daily goal done (${save.todayDeliveries})` : `Today ${save.todayDeliveries}/${DAILY_GOAL} deliveries`;
  for (const p of players) {
    const P = p.panel;
    P.name.innerHTML = `<span style="color:${p.pc.css}">P${p.idx + 1}</span> · ${p.state === 'foot' ? (p.sleeping ? '💤 Asleep' : '🚶 On foot') : p.def.name}`;
    P.stackinfo.textContent = `📦 ${p.stack.length}/${p.cap()} on rack${p.held.length ? ` · 🙌 ${p.held.length} in arms` : ''}`;
    // 🔥 combo: shows while it's alive, with the time left to finish the next order
    const cLeft = COMBO_WINDOW - (time - (p.comboAt ?? -1e9));
    if (p.combo && cLeft <= 0) { if (p.combo >= 2) toast(p, `⌛ Combo ×${p.combo} ran out`, true); p.combo = 0; }
    P.combo.classList.toggle('hidden', !(p.combo >= 1));
    if (p.combo >= 1) P.combo.innerHTML = `🔥 Combo ×${p.combo} <small>next order ×${comboMult(p.combo + 1).toFixed(2).replace(/0$/, '')} pay · ${fmtTime(cLeft)}</small>`;
    const mine = new Set([...p.stack, ...p.held].map(b => b.order));
    const list = [...mine, ...orders.filter(o => !mine.has(o) && o.takenBy && o.takenBy.has(p.idx))].slice(0, players.length > 1 || TOUCH ? 3 : 5);   // only your tasks
    P.orders.innerHTML = list.map(o => {
      const carry = mine.has(o), late = o.started && o.timeLeft < 10;
      const left = carry ? `${o.party ? '🎉' : o.angry ? '😡' : o.kind ? SPECIAL[o.kind].icon : '🏠'} ${DISTRICTS[districtOf(o.dest.x, o.dest.z)].name} · ${o.delivered}/${o.total}${o.kind === 'soup' && o.spill > 0.01 ? ` 💦${Math.round(o.spill * 100)}%` : ''}`
        : `${o.rest.emoji}${o.kind ? SPECIAL[o.kind].icon : ''} pickup · ${o.toLoad} box${o.toLoad > 1 ? 'es' : ''}`;
      return `<div class="ocard ${carry ? 'carry' : ''} ${late ? 'late' : ''}" style="border-left-color:#${new THREE.Color(o.color).getHexString()}"><span>${left}</span><span>${o.started ? fmtTime(o.timeLeft) : '$' + o.perBox + '/box'}</span></div>`;
    }).join('') + Object.keys(SERVICE).filter(k => p.svc[k]).map(k => `<div class="ocard" style="border-left-color:#${new THREE.Color(SERVICE[k].color).getHexString()}"><span>${SERVICE[k].icon} ${SERVICE[k].title}</span><span></span></div>`).join('')
      || `<div class="ocard" style="border-left-color:#8ecae6"><span>📋 No task — pick one in Tasks${TOUCH ? '' : ' [T]'}</span></div>`;
    // needs
    const bar = (el, v, vEl) => { el.style.width = v + '%'; el.style.background = v < 25 ? '#ff5a5f' : v < 50 ? '#ffb84d' : '#7ee081'; vEl.textContent = Math.round(v); };
    bar(P.hun, p.hunger, P.hunv); bar(P.ene, p.energy, P.enev);
    P.tired.style.opacity = p.energy < 25 && !p.sleeping ? ((25 - p.energy) / 25) * 0.6 + Math.sin(time * 2) * 0.05 : 0;
    P.sleepov.classList.toggle('hidden', !p.sleeping);
    if (p.sleeping) P.sleeppct.textContent = `⚡ ${Math.round(p.energy)}%`;
    // prompt
    const html = promptHTML(p);
    if (html !== P.promptKey) { P.promptKey = html; P.prompt.innerHTML = html; P.prompt.classList.toggle('hidden', !html); }
  }
}

function drawDash(p) {
  const g = p.panel.gauge, W = 230, H = 120;
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(29,36,51,.9)'; g.beginPath(); g.roundRect(0, 0, W, H, 16); g.fill();
  // true forward speed (sideways sliding doesn't count), with a little needle smoothing like a real gauge
  const raw = p.state === 'ride' ? Math.abs(p.vf) * 3.6 : p.state === 'foot' ? Math.abs(p.wv) * 3.6 : 0;
  p.dashKmh = lerp(p.dashKmh ?? raw, raw, 0.25);
  const kmh = p.dashKmh < 0.5 ? 0 : p.dashKmh;
  const maxK = Math.ceil(p.def.maxSpeed * (1 + 0.1 * save.up.engine) * 3.6 / 20) * 20;
  const frac = clamp(kmh / maxK, 0, 1);
  // speedometer
  const cx = 78, cy = 96, R = 62;
  g.lineCap = 'round';
  g.lineWidth = 9; g.strokeStyle = '#3a4256'; g.beginPath(); g.arc(cx, cy, R, Math.PI, 2 * Math.PI); g.stroke();
  g.strokeStyle = frac > 0.85 ? '#ff5a5f' : frac > 0.6 ? '#ffd23f' : '#7ee081';
  g.beginPath(); g.arc(cx, cy, R, Math.PI, Math.PI + Math.max(0.001, frac) * Math.PI); g.stroke();
  g.fillStyle = '#c9d1e0'; g.font = '600 9px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const step = maxK > 80 ? 20 : 10;
  for (let k = 0; k <= maxK; k += step) { const a = Math.PI + k / maxK * Math.PI; g.fillText(k, cx + Math.cos(a) * (R - 16), cy + Math.sin(a) * (R - 16)); }
  const a = Math.PI + frac * Math.PI;
  g.strokeStyle = '#ff8c1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5)); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill();
  g.font = '700 22px Fredoka, sans-serif'; g.fillText(Math.round(kmh), cx, cy - 26);
  g.font = '600 9px Fredoka, sans-serif'; g.fillStyle = '#9aa5b8'; g.fillText(p.state === 'foot' ? 'KM/H · WALKING' : 'KM/H', cx, cy - 10);
  // fuel gauge
  const fx = 182, fy = 96, fr = 36;
  if (p.def.tank) {
    const ff = clamp(p.fuel / p.tankCap(), 0, 1), low = ff < 0.2;
    g.lineWidth = 7; g.strokeStyle = '#3a4256'; g.beginPath(); g.arc(fx, fy, fr, Math.PI, 2 * Math.PI); g.stroke();
    g.strokeStyle = '#ff5a5f'; g.beginPath(); g.arc(fx, fy, fr, Math.PI, Math.PI * 1.2); g.stroke();
    g.strokeStyle = low ? '#ff5a5f' : '#ffd23f'; g.beginPath(); g.arc(fx, fy, fr, Math.PI, Math.PI + Math.max(0.001, ff) * Math.PI); g.stroke();
    const fa = Math.PI + ff * Math.PI;
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + Math.cos(fa) * (fr - 4), fy + Math.sin(fa) * (fr - 4)); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(fx, fy, 4, 0, 7); g.fill();
    g.font = '700 10px Fredoka, sans-serif'; g.fillStyle = '#ff5a5f'; g.fillText('E', fx - fr, fy + 11); g.fillStyle = '#7ee081'; g.fillText('F', fx + fr, fy + 11);
    if (!low || Math.floor(time * 3) % 2) {
      g.fillStyle = low ? '#ff5a5f' : '#fff'; g.font = '700 13px Fredoka, sans-serif';
      g.fillText(p.fuel <= 0.05 ? '⛽ EMPTY' : low ? '⛽ LOW' : '⛽ GAS', fx, fy - 54);
    }
    g.fillStyle = '#9aa5b8'; g.font = '600 10px Fredoka, sans-serif'; g.fillText(`${p.fuel.toFixed(1)} / ${p.tankCap().toFixed(0)} L`, fx, fy - 16);
  } else {
    g.fillStyle = '#fff'; g.font = '700 13px Fredoka, sans-serif'; g.fillText('🚲 PEDAL', fx, fy - 40);
    g.fillStyle = '#9aa5b8'; g.font = '600 10px Fredoka, sans-serif'; g.fillText('no gas needed', fx, fy - 22); g.fillText('(uses 🍔 faster)', fx, fy - 8);
  }
}

function drawMinimap(p) {
  const g = p.panel.map, S = 170, sc = 0.7, f = p.focus(), rot = f.yaw + Math.PI;
  g.save(); g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
  g.translate(S / 2, S / 2); g.rotate(rot); g.scale(sc, sc);
  g.translate(-f.x, -f.z);
  g.drawImage(townMap, -110, -460);
  g.fillStyle = 'rgba(20,20,30,.45)';
  DISTRICTS.forEach((D, i) => { if (save.districts[i]) return; const R = D.area || { xs: [D.xs[0] - 6, D.xs[1] + 6], zs: [D.zs[0] - 6, D.zs[1] + 6] };
    g.fillRect(R.xs[0], R.zs[0], R.xs[1] - R.xs[0], R.zs[1] - R.zs[0]); });
  const icon = (x, z, ch, bg) => {
    g.save(); g.translate(x, z); g.rotate(-rot); g.scale(1 / sc, 1 / sc);
    g.fillStyle = bg; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill();
    g.font = '10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 0, 1); g.restore();
  };
  icon(home.park.x + 10, home.park.z, '🏠', '#ff8c1a');
  for (const s of gasStations) icon(s.x, s.z, '⛽', '#ffd60a');
  for (const s of stalls) icon(s.x, s.z, s.emoji, '#ffffff');
  for (const c of DUNE?.camps || []) icon(c.x, c.z, '⛺', '#ffd6a5');
  for (const r of restaurants) if (orders.some(o => o.rest === r && o.toLoad > 0)) { g.fillStyle = '#ff9f1c'; g.beginPath(); g.arc(r.pickup.x, r.pickup.z, 6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  for (const o of orders) if (o.started) { g.fillStyle = '#' + new THREE.Color(o.color).getHexString(); g.beginPath(); g.arc(o.dest.x, o.dest.z, 6, 0, 7); g.fill(); g.strokeStyle = '#1d2433'; g.lineWidth = 2; g.stroke(); }
  // GPS route: a thick glowing line along the roads to your current task, with a pin at the end
  const R = p.route;
  if (R && R.pts.length > 1) {
    const css = '#' + new THREE.Color(R.color).getHexString();
    const path = () => { g.beginPath(); g.moveTo(R.pts[0][0], R.pts[0][1]); for (const [x, z] of R.pts.slice(1)) g.lineTo(x, z); };
    g.lineJoin = g.lineCap = 'round';
    path(); g.strokeStyle = 'rgba(20,24,36,.75)'; g.lineWidth = 11 / sc; g.stroke();          // dark outline
    path(); g.strokeStyle = css; g.lineWidth = 7 / sc; g.stroke();                           // the route
    g.setLineDash([3 / sc, 9 / sc]); g.lineDashOffset = -time * 30 / sc;                      // little dots running along it
    path(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.2 / sc; g.stroke(); g.setLineDash([]);
    const [ex, ez] = R.pts[R.pts.length - 1];
    g.save(); g.translate(ex, ez); g.rotate(-rot); g.scale(1 / sc, 1 / sc);                  // destination pin
    g.fillStyle = css; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-9, -10, -7, -21, 0, -21); g.bezierCurveTo(7, -21, 9, -10, 0, 0); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -14, 3.2, 0, 7); g.fill(); g.restore();
  }
  const alert = (x, z, col, halo, ch) => {                                // pulsing map marker
    const pulse = 9 + Math.sin(time * 8) * 3;
    g.save(); g.translate(x, z); g.rotate(-rot); g.scale(1 / sc, 1 / sc);
    g.fillStyle = halo; g.beginPath(); g.arc(0, 0, pulse + 5, 0, 7); g.fill();
    g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 0, 1); g.restore();
  };
  if (robbery && (robbery.state === 'robbing' || robbery.state === 'flee')) alert(robbery.robber.x, robbery.robber.z, '#d62828', 'rgba(214,40,40,.35)', '!');
  if (robbery && robbery.state === 'return') {                           // the dropped loot, and the victim waiting for it
    const L = robbery.loot;
    if (!L.carrier) alert(L.x, L.z, '#e07a1f', 'rgba(224,122,31,.35)', '$');
    alert(robbery.victim.x, robbery.victim.z, '#2b9348', 'rgba(43,147,72,.3)', '?');
  }
  g.fillStyle = '#fff'; for (const fb of fallen) g.fillRect(fb.body.position.x - 2, fb.body.position.z - 2, 4, 4);
  g.fillStyle = '#ddd'; for (const c of cars) g.fillRect(c.mesh.position.x - 1.5, c.mesh.position.z - 1.5, 3, 3);
  for (const q of players) {
    if (q.state !== 'ride') { g.fillStyle = '#1d2433'; g.fillRect(q.pos.x - 2.5, q.pos.z - 2.5, 5, 5); } // parked ride
    const qf = q.focus();
    g.save(); g.translate(qf.x, qf.z); g.rotate(-qf.yaw);
    g.fillStyle = q.pc.css; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 8); g.lineTo(5, -5); g.lineTo(-5, -5); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  g.restore();
  // distance left along the route, at the bottom of the map
  if (R && R.pts.length > 1) {
    let m = 0; for (let i = 1; i < R.pts.length; i++) m += Math.hypot(R.pts[i][0] - R.pts[i - 1][0], R.pts[i][1] - R.pts[i - 1][1]);
    const txt = m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 5) * 5 + ' m';
    g.font = '700 15px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(txt).width + 16;
    g.fillStyle = 'rgba(20,24,36,.82)'; g.beginPath(); g.roundRect(S / 2 - w / 2, S - 30, w, 20, 10); g.fill();
    g.fillStyle = '#' + new THREE.Color(R.color).getHexString(); g.fillText(txt, S / 2, S - 19.5);
  }
}
