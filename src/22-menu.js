'use strict';
// =====================================================================
//  MAIN MENU + HOW TO PLAY + PAUSE
//  The main menu shows player 1's rider parked in front of the house (left) next to a dashboard (right):
//  money, streak, today's daily challenges, records, and shortcuts. In the game, Esc / ⏸ opens the pause menu.
// =====================================================================

// ---------- the parked rider on the main menu ----------
const SHOWCASE_AT = { x: 8.6, z: 24, yaw: -Math.PI / 2 };                 // garden path in front of the house, facing the road
let showcase = null;
function buildShowcase() {
  removeShowcase();
  const p = new Player(0);                                               // a real rider + ride, so styles and paint match exactly
  p.pos.set(SHOWCASE_AT.x, 0, SHOWCASE_AT.z); p.yaw = SHOWCASE_AT.yaw;
  p.y = groundHeight(p.pos.x, p.pos.z).h;
  p.arrow.visible = false;
  p.updateVisuals(1);
  showcase = p;
  const v = VEHICLES[p.vk];
  document.getElementById('menuRide').textContent = `${v.icon || { scooter: '🛵', bike: '🚲', moto: '🏍️' }[p.vk] || '🛵'} ${v.name}`;
  document.getElementById('menuPlaySub').textContent = `Downtown · ${v.name}`;
}
function removeShowcase() {
  if (!showcase) return;
  showcase.root.removeFromParent(); showcase.walker.root.removeFromParent(); showcase.arrow.removeFromParent();
  showcase = null;
  document.getElementById('menuRide').textContent = '';
}
// Camera slowly swings round in front of the rider. The view is shifted so the rider stands in the open middle of
// the screen, between the side buttons (left) and the missions panel + PLAY button (right).
function aimMenuCamera(w, h) {
  menuCam.aspect = w / h;
  if (!showcase) {                                                       // (still loading: slow orbit over the town)
    const a = performance.now() * 0.00005;
    menuCam.position.set(Math.cos(a) * 120, 70, Math.sin(a) * 120); menuCam.lookAt(0, 0, 0);
    menuCam.clearViewOffset(); menuCam.updateProjectionMatrix();
    return;
  }
  const t = performance.now() / 1000, c = showcase.root.position;
  const ang = SHOWCASE_AT.yaw + 1.0 + Math.sin(t * 0.18) * 0.3, dist = 5.6;
  menuCam.position.set(c.x + Math.sin(ang) * dist, c.y + 1.5, c.z + Math.cos(ang) * dist);
  menuCam.lookAt(c.x, c.y + 0.85, c.z);
  menuCam.setViewOffset(w, h, w * 0.08, 0, w, h);                        // rider at ~42% from the left
  menuCam.updateProjectionMatrix();
}

// ---------- the lobby ----------
function renderMenu() {
  const $ = id => document.getElementById(id);
  $('menuMoney').textContent = `💰 $${save.money.toLocaleString()}`;
  $('menuStreak').textContent = `🔥 ${save.streak} day${save.streak === 1 ? '' : 's'}`;
  $('menuDayCount').textContent = `${Math.min(save.todayDeliveries, DAILY_GOAL)} / ${DAILY_GOAL}`;
  $('titleStreak').textContent = save.todayDeliveries >= DAILY_GOAL
    ? '✅ Streak safe for today!'
    : `Deliveries today ${save.streak ? 'to keep your streak' : 'to start a streak'} (+5% pay per day)`;
  $('menuDayBar').style.width = `${Math.min(1, save.todayDeliveries / DAILY_GOAL) * 100}%`;
  const D = ensureDaily();
  $('menuDaily').innerHTML = D.ids.map(id => {
    const C = CHALLENGES[id], v = Math.min(D.prog[id] || 0, C.goal), done = D.done[id];
    return `<div class="${done ? 'done' : ''}"><span>${C.icon} ${C.text}</span><span class="rw">${done ? '✓' : '$' + C.reward}</span>
      <div class="pb"><i style="width:${v / C.goal * 100}%"></i></div></div>`;
  }).join('');
  const towns = save.districts.filter(Boolean).length;
  $('menuRecords').innerHTML = [
    ['📦', 'Deliveries', save.total],
    ['⭐', 'Perfect (3 stars)', save.stars3],
    ['🔥', 'Best combo', `×${save.bestCombo}`],
    ['🗓️', 'Best streak', `${Math.max(save.best || 0, save.streak)} days`],
    ['🤸', 'Longest flight', `${save.bestFlight.toFixed(1)} m`],
    ['🗺️', 'Districts', `${towns} / ${DISTRICTS.length}`],
  ].map(([i, k, v]) => `<div><i>${i}</i><b>${v}</b>${k}</div>`).join('');
  $('menuVersion').textContent = `v${window.DST_VERSION || 'dev'}`;
}
function refreshMenu() { renderMenu(); buildShowcase(); }                 // after buying / equipping in the shop

let recordsOpen = false;
function toggleRecords(force) {
  recordsOpen = force ?? !recordsOpen;
  document.getElementById('recordsPop').classList.toggle('hidden', !recordsOpen);
}
document.getElementById('closeRecords').addEventListener('click', () => toggleRecords(false));
document.querySelector('.mside').addEventListener('click', e => {
  const b = e.target.closest('button[data-menu]'); if (!b) return;
  const m = b.dataset.menu;
  if (m === 'howto') { toggleHowto(true); return; }
  if (m === 'records') { renderMenu(); toggleRecords(true); return; }
  toggleShop(true);
  const card = document.querySelector('#shop .card');
  if (m === 'style') document.getElementById('shopStyle').scrollIntoView({ block: 'start' });
  else card.scrollTop = 0;
});
// closing a menu opened from the main menu: show any new money / records
for (const id of ['closeShop', 'closeSettings']) document.getElementById(id).addEventListener('click', () => { if (!started) renderMenu(); });

// ---------- How to play ----------
function toggleHowto(force) {
  howtoOpen = force ?? !howtoOpen;
  document.getElementById('howto').classList.toggle('hidden', !howtoOpen);
  if (howtoOpen) document.querySelector('#howto .card').scrollTop = 0;
}
document.getElementById('closeHowto').addEventListener('click', () => toggleHowto(false));

// ---------- pause menu ----------
const pauseEl = document.getElementById('pause'), quitBtn = document.getElementById('pauseQuit');
let quitArmT = null;
function disarmQuit() {
  clearTimeout(quitArmT); quitArmT = null;
  quitBtn.classList.remove('confirm'); quitBtn.textContent = '🏠 Save and quit to menu';
}
function togglePause(force) {
  if (!started) return;
  pauseOpen = force ?? !pauseOpen;
  pauseEl.classList.toggle('hidden', !pauseOpen);
  disarmQuit();
  if (pauseOpen) {
    muteEngines(); persist();
    document.getElementById('pauseInfo').textContent =
      `💰 $${save.money.toLocaleString()} · 📦 ${save.todayDeliveries} / ${DAILY_GOAL} deliveries today · 🔥 ${save.streak}-day streak`;
  }
}
document.getElementById('pauseBtn').addEventListener('click', () => togglePause(true));
document.getElementById('pauseResume').addEventListener('click', () => togglePause(false));
pauseEl.addEventListener('click', e => {
  const b = e.target.closest('button[data-pause]'); if (!b) return;
  if (b.dataset.pause === 'howto') toggleHowto(true);
  if (b.dataset.pause === 'settings') toggleSettings(true);
});
// Quitting needs a second tap (no accidental quits). The page reloads into the main menu; the save is already stored.
quitBtn.addEventListener('click', () => {
  if (!quitArmT) {
    quitBtn.classList.add('confirm'); quitBtn.textContent = '🏠 Tap again to quit';
    quitArmT = setTimeout(disarmQuit, 3000);
    return;
  }
  persist();
  location.reload();
});
// Esc: close How to play / Settings first, then open or close the pause menu. Returns true if it used the key.
function handleMenuEscape() {
  if (howtoOpen) { toggleHowto(false); return true; }
  if (settingsOpen && (pauseOpen || !started)) { toggleSettings(false); if (!started) renderMenu(); return true; }
  if (!started) {
    if (recordsOpen) { toggleRecords(false); return true; }
    if (shopOpen) { toggleShop(false); renderMenu(); return true; }
    return false;
  }
  if (pauseOpen) { togglePause(false); return true; }
  if (shopOpen || tasksOpen || settingsOpen || bagOpen) return false;    // 06-input.js closes those
  togglePause(true); return true;
}
// Switching away from the game (home button, another tab) pauses it.
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !gamePaused()) togglePause(true); });

renderMenu();
buildShowcase();
