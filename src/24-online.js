'use strict';
// =====================================================================
//  🌐 Online: play with friends on a server (a "room" on online-server.js)
//  Everyone plays their own game (own orders, money, physics); the server only shares where everybody is, so
//  friends see each other riding around the same town, with name tags and quick emotes.
//  Create a server (public = shown in the list, private = join by code only) or join one by its 4-letter code.
// =====================================================================

// The online server runs next to the game on the Node host (server.js). GitHub Pages only serves files,
// so there the game connects to ONLINE_HOST instead (set it once the game's itywebsites.com address is live).
const ONLINE_HOST = '';
const ONLINE_URL = (() => {
  if (location.protocol === 'file:') return null;
  const host = /\.github\.io$/i.test(location.hostname) ? ONLINE_HOST : location.host;
  if (!host) return null;
  const secure = location.protocol === 'https:' || ONLINE_HOST && host === ONLINE_HOST;
  return `${secure ? 'wss' : 'ws'}://${host}/online`;
})();
const ONLINE_EMOTES = ['👋', '😂', '🔥', '🎉', '📦', '💨', '😱', '👍'];
const ONLINE_STATES = ['ride', 'foot', 'ragdoll'];

const online = { ws: null, id: 0, room: null, friends: new Map(), sendT: 0, status: '', rooms: [], wantJoin: null };
let onlineOpen = false;
const $o = id => document.getElementById(id);

// ---------- connection ----------
function onlineLook() {
  const c = save.cos, base = PLAYER_COLORS[0];
  return { h: c.helmet ?? base.helmet, sh: c.shirt ?? base.shirt, p: c.paint ?? null, hat: HATS[c.hat] ? c.hat : null, sk: SKINS[c.skin] ? c.skin : null };
}
function onlineName() { return (save.onlineName || '').trim() || 'Rider'; }
function onlineSend(msg) { if (online.ws?.readyState === 1) online.ws.send(JSON.stringify(msg)); }
function onlineConnect() {
  if (!ONLINE_URL) return false;
  if (online.ws && online.ws.readyState <= 1) return true;
  setOnlineStatus('⏳ Connecting…');
  let ws;
  try { ws = new WebSocket(ONLINE_URL); } catch (e) { setOnlineStatus('❌ Could not reach the online server.'); return false; }
  online.ws = ws;
  ws.onopen = () => {
    onlineSend({ t: 'hello', name: onlineName(), look: onlineLook() });
    onlineSend({ t: 'list' });
    setOnlineStatus('🟢 Online');
    if (online.wantJoin) { onlineSend(online.wantJoin); online.wantJoin = null; }
  };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onlineMessage(m); };
  ws.onclose = () => {
    if (online.ws !== ws) return;
    online.ws = null;
    const wasIn = online.room;
    onlineClearRoom();
    setOnlineStatus('⚪ Offline. Open 🌐 Online to connect again.');
    if (wasIn && started) banner('🌐 Lost the connection to the online server', 3);
  };
  return true;
}

function onlineMessage(m) {
  switch (m.t) {
    case 'welcome': online.id = m.id; break;
    case 'list': online.rooms = Array.isArray(m.rooms) ? m.rooms : []; renderOnlineList(); break;
    case 'error': setOnlineStatus('⚠️ ' + m.msg); if (started) banner('🌐 ' + m.msg, 3); break;
    case 'joined': onlineJoined(m); break;
    case 'pjoin': {
      const had = online.friends.has(m.p.id);
      addFriend(m.p);
      if (!had && started) banner(`🌐 ${m.p.name} joined the server`, 2.5);
      renderOnlinePill(); break;
    }
    case 'pleave': {
      const f = online.friends.get(m.id); if (!f) break;
      if (started) banner(`🌐 ${f.name} left`, 2.5);
      f.dispose(); online.friends.delete(m.id); renderOnlinePill(); break;
    }
    case 'host': if (online.room) online.room.host = m.id; break;
    case 's': online.friends.get(m.id)?.receive(m.s); break;
    case 'emote': {
      const f = online.friends.get(m.id); if (!f) break;
      f.emote(m.e); if (started && players[0]) toast(players[0], `${f.name} ${m.e}`, true); break;
    }
  }
}

function onlineJoined(m) {
  onlineClearRoom();
  online.room = { code: m.code, name: m.name, map: m.map, pub: m.pub, host: m.host };
  for (const p of m.players || []) addFriend(p);
  if (!started) {
    // play on the server's map: pick it (if you own it) and start
    const mi = MAPS.findIndex(x => x.world === m.map);
    if (mi < 0 || !mapOwned(MAPS[mi])) {
      onlineSend({ t: 'leave' }); onlineClearRoom();
      setOnlineStatus(`🔒 That server plays on ${MAPS[mi]?.name || 'a map'} you haven't unlocked yet.`);
      return;
    }
    save.map = mi; persist();
    toggleOnline(false);
    startGame(1);
    // don't all spawn on the same spot: a few metres ahead or behind, picked by your player number
    const p = players[0], k = [-2, -1, 1, 2, -3, 3][online.id % 6] * 3.5;
    if (p) {
      p.pos.x += Math.sin(p.yaw) * k; p.pos.z += Math.cos(p.yaw) * k;
      if (isAllowed(p.pos.x, p.pos.z)) { p.y = groundHeight(p.pos.x, p.pos.z).h; p.lastSafe.set(p.pos.x, 0, p.pos.z); p.snapCamera(); }
      else { p.pos.x -= Math.sin(p.yaw) * k; p.pos.z -= Math.cos(p.yaw) * k; }
    }
  } else if (m.map !== curWorld()) travelTo(m.map);
  banner(`🌐 ${m.name} · code ${m.code}. Share the code with your friends!`, 4.5);
  renderOnlinePill();
}
function onlineClearRoom() {
  for (const f of online.friends.values()) f.dispose();
  online.friends.clear(); online.room = null;
  renderOnlinePill();
}
function onlineLeave() {
  onlineSend({ t: 'leave' }); onlineClearRoom();
  if (started) banner('🌐 You left the server. Playing solo.', 2.5);
}

// ---------- friends: a ride + rider (or a walker on foot), moved smoothly to where they really are ----------
function friendLook(l) {
  const base = PLAYER_COLORS[1], skin = SKINS[l?.sk]?.look;
  return { ...base, helmet: l?.h ?? base.helmet, shirt: skin?.Shirt ?? l?.sh ?? base.shirt,
    hat: HATS[l?.hat] ? l.hat : null, extra: skin ? { ...skin } : undefined, gear: SKINS[l?.sk]?.gear };
}
const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const FRIEND_BOX = 0xc8955a;

class Friend {
  constructor(p) {
    this.id = p.id; this.seen = false; this.lastT = 0;
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt);
    this.rack = new THREE.Group(); this.tilt.add(this.rack);
    this.riderGroup = new THREE.Group(); this.tilt.add(this.riderGroup);
    this.boxes = [];
    this.tag = makeLabel('', { w: 384, h: 72, scale: 0.42, bg: 'rgba(24,182,214,.85)' });
    scene.add(this.root);
    // what poseRider() (07-player.js) reads, so friends sit on their rides exactly like you do
    this.yawRate = 0; this.lean = 0; this.eatT = 0; this.thr = 0; this.steerVis = 0; this.vf = 0;
    this.cur = { x: 0, y: 0, z: 0, yaw: 0, wx: 0, wy: 0, wz: 0, wyaw: 0 }; this.tgt = null;
    this.state = 'ride'; this.world = 0; this.walkPhase = 0; this.emoteT = 0;
    this.restyle(p);
  }
  get def() { return VEHICLES[this.vk]; }
  restyle(p) {
    this.name = p.name || 'Rider'; this.look = p.look || {};
    this.pc = friendLook(this.look);
    Object.values(this.rider || {}).forEach(m => m.removeFromParent());
    this.rider = makeRiderParts(this.pc); Object.values(this.rider).forEach(m => this.riderGroup.add(m));
    this.walker?.root.removeFromParent();
    this.walker = makeWalker(this.pc); this.walker.root.visible = false; scene.add(this.walker.root);
    const vk = this.vk || 'scooter'; this.vk = null; this.setVehicle(vk);
    this.drawTag();
  }
  setVehicle(k) {
    if (!VEHICLES[k] || k === this.vk) return;
    this.vk = k;
    this.vmesh?.removeFromParent();
    this.vmesh = makeVehicleMesh(k, this.look.p ?? this.def.color); this.tilt.add(this.vmesh);
    this.rack.position.set(...this.def.rack);
    this.riderGroup.position.set(...this.def.rider); this.riderGroup.rotation.set(0, 0, 0);
    const L = riderLayout(this.def.leg);
    for (const [n, m] of Object.entries(this.rider)) if (L[n]) { m.position.set(...L[n][0]); m.rotation.set(L[n][1], 0, 0); }
    this.poseLean = undefined; this.crankPh = 0;
    Player.prototype.poseRider.call(this, 0);
  }
  drawTag() { setLabel(this.tag, this.emoteT > 0 ? `${this.emoji} ${this.name}` : this.name); }
  emote(e) { this.emoji = e; this.emoteT = 3; this.drawTag(); }
  // s = [ride, x, y, z, yaw, bank, pitch, riderLean, state, boxes, speed, world, wx, wy, wz, wyaw]
  receive(s) {
    if (!Array.isArray(s) || s.length < 16) return;
    const [vk, x, y, z, yaw, bank, pitch, rl, st, n, vf, w, wx, wy, wz, wyaw] = s;
    this.setVehicle(vk);
    this.tgt = { x, y, z, yaw, bank, pitch, rl, n: Math.min(30, Math.max(0, n | 0)), vf, wx, wy, wz, wyaw };
    this.state = ONLINE_STATES[st | 0] || 'ride'; this.world = w | 0; this.lastT = performance.now();
    if (!this.seen) { this.seen = true; Object.assign(this.cur, { x, y, z, yaw, wx, wy, wz, wyaw }); }
  }
  update(dt) {
    const t = this.tgt;
    const show = !!t && this.world === curWorld() && performance.now() - this.lastT < 6000;
    this.root.visible = show; this.tag.visible = show;
    if (!show) { this.walker.root.visible = false; return; }
    const c = this.cur, k = 1 - Math.exp(-12 * dt), prevYaw = c.yaw;
    c.x = lerp(c.x, t.x, k); c.y = lerp(c.y, t.y, k); c.z = lerp(c.z, t.z, k); c.yaw = angLerp(c.yaw, t.yaw, k);
    c.wx = lerp(c.wx, t.wx, k); c.wy = lerp(c.wy, t.wy, k); c.wz = lerp(c.wz, t.wz, k); c.wyaw = angLerp(c.wyaw, t.wyaw, k);
    if (Math.hypot(t.x - c.x, t.z - c.z) > 25) Object.assign(c, { x: t.x, y: t.y, z: t.z, yaw: t.yaw });   // teleported (reset / travel)
    if (Math.hypot(t.wx - c.wx, t.wz - c.wz) > 25) Object.assign(c, { wx: t.wx, wy: t.wy, wz: t.wz, wyaw: t.wyaw });
    // the ride
    this.root.position.set(c.x, c.y, c.z); this.root.rotation.y = c.yaw;
    this.tilt.rotation.z = lerp(this.tilt.rotation.z, t.bank, k); this.tilt.rotation.x = lerp(this.tilt.rotation.x, t.pitch, k);
    this.vf = lerp(this.vf, t.vf, k);
    this.yawRate = lerp(this.yawRate, dt > 0 ? Math.atan2(Math.sin(c.yaw - prevYaw), Math.cos(c.yaw - prevYaw)) / dt : 0, 1 - Math.exp(-6 * dt));
    this.thr = Math.abs(t.vf) > 0.5 ? 0.6 : 0;
    this.steerVis = lerp(this.steerVis, clamp(this.yawRate * 0.25, -0.5, 0.5), k);
    for (const w of this.vmesh.userData.wheels || []) {
      w.piv.rotation.x += this.vf / w.r * dt;
      if (this.def.wheels4 && w.front) w.piv.rotation.y = this.steerVis;
    }
    const riding = this.state === 'ride';
    this.riderGroup.visible = riding;
    if (riding) { this.riderGroup.rotation.z = t.rl; Player.prototype.poseRider.call(this, dt); }
    // boxes on the rack (plain cardboard: their orders belong to the friend's own game)
    while (this.boxes.length < t.n) {                                  // (they stay on a parked ride too)
      const b = mesh(boxGeo(BOX_W, BOX_H, BOX_W), FRIEND_BOX); b.rotation.y = (Math.random() - 0.5) * 0.25;
      b.position.set((Math.random() - 0.5) * 0.06, BOX_H * (this.boxes.length + 0.5), (Math.random() - 0.5) * 0.06);
      this.rack.add(b); this.boxes.push(b);
    }
    while (this.boxes.length > t.n) this.boxes.pop().removeFromParent();
    // on foot / knocked over: the walker
    const W = this.walker;
    W.root.visible = !riding;
    if (!riding) {
      if (this.state === 'ragdoll') {                                   // flat on the road
        W.root.position.set(c.wx, Math.max(0.2, c.wy - 0.75), c.wz); W.root.rotation.set(-Math.PI / 2, c.wyaw, 0, 'YXZ');
        W.legL.rotation.x = 0.3; W.legR.rotation.x = -0.2; W.armL.rotation.x = -2.4; W.armR.rotation.x = -2.8;
      } else {
        W.root.position.set(c.wx, c.wy, c.wz); W.root.rotation.set(0, c.wyaw, 0, 'YXZ');
        const sp = Math.hypot(t.wx - c.wx, t.wz - c.wz) / Math.max(dt, 1e-3);
        const mv = clamp(sp / 3, 0, 1); this.walkPhase += dt * 9 * mv;
        const s = Math.sin(this.walkPhase) * 0.7 * mv;
        W.legL.rotation.x = s; W.legR.rotation.x = -s; swingArms(W, s, 0.4 + 0.6 * mv);
      }
    }
    // name tag (+ emote) above the head
    const hx = riding ? c.x : c.wx, hz = riding ? c.z : c.wz, hy = (riding ? c.y + (this.def.wheels4 ? 3 : 2.5) : c.wy + 2.2);
    this.tag.position.set(hx, hy, hz);
    if (this.emoteT > 0) { this.emoteT -= dt; if (this.emoteT <= 0) this.drawTag(); }
  }
  dispose() {
    this.root.removeFromParent(); this.walker.root.removeFromParent(); this.tag.removeFromParent();
  }
}
function addFriend(p) {
  if (!p || p.id === online.id) return;
  const f = online.friends.get(p.id);
  if (f) { f.restyle(p); return; }
  const nf = new Friend(p); scene.add(nf.tag); online.friends.set(p.id, nf);
}

// ---------- every frame (also while paused, so friends keep moving) ----------
function onlineFrame(dt) {
  if (!online.room) return;
  for (const f of online.friends.values()) f.update(dt);
  const p = players[0]; if (!p) return;
  online.sendT -= dt; if (online.sendT > 0) return;
  online.sendT = 0.1;                                                    // 10 updates a second
  const st = ONLINE_STATES.indexOf(p.state), f = p.focus(), r2 = v => Math.round(v * 100) / 100;
  onlineSend({ t: 's', s: [p.vk, r2(p.pos.x), r2(p.y), r2(p.pos.z), r2(p.yaw), r2(p.tilt.rotation.z), r2(p.tilt.rotation.x),
    r2(p.riderGroup.rotation.z), Math.max(0, st), p.stack.length, r2(p.vf), curWorld(),
    r2(f.x), r2(f.y), r2(f.z), r2(f.yaw)] });
}

// ---------- the 🌐 Online window (main menu) ----------
function setOnlineStatus(s) { online.status = s; const el = $o('onlineStatus'); if (el) el.textContent = s; }
function toggleOnline(force) {
  onlineOpen = force ?? !onlineOpen;
  $o('onlinePop').classList.toggle('hidden', !onlineOpen);
  if (!onlineOpen) return;
  $o('onlineName').value = save.onlineName || '';
  $o('onlineServerName').placeholder = `${onlineName()}'s server`;
  const m = MAPS.find(x => x.world === pickedMap());
  $o('onlineMap').textContent = `${m?.icon || '🏙️'} ${m?.name || 'City'}`;
  const ok = !!ONLINE_URL;
  $o('onlineBody').classList.toggle('hidden', !ok);
  $o('onlineNoServer').classList.toggle('hidden', ok);
  if (ok) { if (!onlineConnect()) return; onlineSend({ t: 'list' }); setOnlineStatus(online.ws?.readyState === 1 ? '🟢 Online' : '⏳ Connecting…'); }
}
function renderOnlineList() {
  const el = $o('onlineList'); if (!el) return;
  el.replaceChildren();
  if (!online.rooms.length) {
    const d = document.createElement('div'); d.className = 'onempty'; d.textContent = 'No public servers right now. Create one!'; el.append(d); return;
  }
  for (const r of online.rooms) {
    const m = MAPS.find(x => x.world === r.map), row = document.createElement('div'); row.className = 'onrow';
    const name = document.createElement('b'); name.textContent = r.name;
    const info = document.createElement('span'); info.textContent = `${m?.icon || '🏙️'} ${m?.name || 'City'} · 👥 ${r.n}/${r.max}`;
    const btn = document.createElement('button'); btn.textContent = 'Join'; btn.onclick = () => onlineJoin(r.code);
    if (m && !mapOwned(m)) { btn.disabled = true; btn.textContent = '🔒'; btn.title = `Unlock ${m.name} first`; }
    row.append(name, info, btn); el.append(row);
  }
}
function onlineSaveName() {
  const v = $o('onlineName').value.replace(/[<>`\\]/g, '').trim().slice(0, 16);
  if (v !== (save.onlineName || '')) { save.onlineName = v; persist(); onlineSend({ t: 'hello', name: onlineName(), look: onlineLook() }); }
}
function onlineJoin(code) {
  onlineSaveName();
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (code.length !== 4) { setOnlineStatus('⚠️ A server code has 4 letters.'); return; }
  const msg = { t: 'join', code };
  if (online.ws?.readyState === 1) onlineSend(msg); else { online.wantJoin = msg; onlineConnect(); }
}
function onlineCreate() {
  onlineSaveName();
  const msg = { t: 'create', name: $o('onlineServerName').value.trim().slice(0, 24) || `${onlineName()}'s server`,
    pub: $o('onlinePublic').checked, map: pickedMap() };
  if (online.ws?.readyState === 1) onlineSend(msg); else { online.wantJoin = msg; onlineConnect(); }
}
$o('onlineBtn').addEventListener('click', () => toggleOnline(true));
$o('closeOnline').addEventListener('click', () => toggleOnline(false));
$o('onlinePop').addEventListener('click', e => { if (e.target.id === 'onlinePop') toggleOnline(false); });
$o('onlineCreate').addEventListener('click', onlineCreate);
$o('onlineJoinBtn').addEventListener('click', () => onlineJoin($o('onlineCode').value));
$o('onlineCode').addEventListener('keydown', e => { if (e.key === 'Enter') onlineJoin($o('onlineCode').value); });
$o('onlineRefresh').addEventListener('click', () => { if (onlineConnect()) onlineSend({ t: 'list' }); });
$o('onlineName').addEventListener('change', onlineSaveName);

// ---------- in game: the 🌐 pill (code + players) with emotes and Leave ----------
function renderOnlinePill() {
  const pill = $o('onlinePill'), bar = $o('onlineBar');
  if (!online.room) { pill.classList.add('hidden'); bar.classList.add('hidden'); return; }
  pill.classList.remove('hidden');
  $o('onlinePillText').textContent = `🌐 ${online.room.code} · 👥 ${online.friends.size + 1}`;
  const names = [onlineName() + ' (you)', ...[...online.friends.values()].map(f => f.name)];
  $o('onlineWho').textContent = names.join(' · ');
  $o('onlineBarCode').textContent = online.room.code;
}
{
  const bar = $o('onlineBar');
  for (const e of ONLINE_EMOTES) {
    const b = document.createElement('button'); b.textContent = e; b.className = 'onemote';
    b.onclick = () => { onlineSend({ t: 'emote', e }); if (players[0]) toast(players[0], `${onlineName()} ${e}`, true); bar.classList.add('hidden'); };
    $o('onlineEmotes').append(b);
  }
  $o('onlinePill').addEventListener('click', () => bar.classList.toggle('hidden'));
  $o('onlineLeave').addEventListener('click', () => { bar.classList.add('hidden'); onlineLeave(); });
}
