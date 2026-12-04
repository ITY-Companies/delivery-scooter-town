'use strict';
buildTown();
bakeGround();                                                           // merge the flat ground pieces (03-scene.js)
// roofs (+ a little overhang) and restaurant awnings keep the rain off
for (const r of roofs) shelters.push({ x0: r.x0 - 0.8, x1: r.x1 + 0.8, z0: r.z0 - 0.8, z1: r.z1 + 0.8, top: 9.6 });
for (const r of restaurants) shelters.push({ x0: r.lot.cx - 13, x1: r.lot.cx + 13, z0: r.lot.cz + 8, z1: r.lot.cz + 11.6, top: 5.6 });
buildTownMap();
for (let i = 0; i < 22; i++) spawnCar();
save.districts.forEach((u, i) => { if (u) barriers[i].forEach(g => g.removeFromParent()); });
document.getElementById('titleStreak').textContent = save.streak
  ? `🔥 ${save.streak}-day delivery streak — hit ${DAILY_GOAL} deliveries today to keep it! (${save.todayDeliveries}/${DAILY_GOAL})`
  : `🔥 Do ${DAILY_GOAL} deliveries a day to build a streak (bonus pay every day you keep it)`;

function startGame(n) {
  removeShowcase();                                                      // the main menu's parked rider (22-menu.js)
  document.getElementById('title').classList.add('hidden');
  document.getElementById('topbar').classList.remove('hidden');
  for (let i = 0; i < n; i++) { const p = new Player(i); players.push(p); makePanel(p); }
  layoutPanels();
  if (pickedMap() !== 0) travelTo(pickedMap());                          // the map picked with the Map button
  for (let i = 0; i < 3; i++) spawnOrder();
  document.getElementById('camName').textContent = CAM_VIEWS[settings.camView || 0].name.toLowerCase();
  if (TOUCH) {
    document.getElementById('touch').classList.remove('hidden');
    try {   // phones: go fullscreen + landscape where the browser allows it (Android); iOS just ignores this
      const fs = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      fs?.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } catch (e) { /* not supported */ }
  }
  started = true;
  sfx('boing');
}
document.getElementById('soloBtn').onclick = () => startGame(1);
document.getElementById('coopBtn').onclick = () => startGame(2);

// ---------- first-play tutorial: one guided delivery ----------
const TUT = [
  { text: () => `👋 Welcome! ${TOUCH ? 'Tap <b>📋 Tasks</b> at the top' : 'Press <kbd>T</kbd> (or click <b>📋 Tasks</b>)'} and take an order`, done: p => orders.some(o => o.takenBy?.has(0)) },
  { text: () => `🗺️ Follow the route on the map to the glowing restaurant and stop in its orange ring`, done: p => p.state === 'foot' || p.zone?.type === 'park' },
  { text: () => `🚶 Hop off (${TOUCH ? '🛵 button' : '<kbd>F</kbd>'}) and walk inside to the counter to grab the boxes`, done: p => p.held.length > 0 || p.stack.length > 0 },
  { text: () => `📦 Carry them back to your ride and hop on (${TOUCH ? '🛵' : '<kbd>F</kbd>'})`, done: p => p.state === 'ride' && p.stack.length > 0 },
  { text: () => `🏠 Ride to the customer's coloured ring. ${TOUCH ? 'Steer with your left thumb and lean ◀ ▶' : 'Drive with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> and lean <kbd>Q</kbd> <kbd>E</kbd>'} to keep the tower straight. Fast + careful = ⭐⭐⭐`, done: p => save.total >= 1 },
];
let tutStep = 0, tutShown = -1;
const coachEl = document.getElementById('coach');
function endTutorial(skipped) {
  save.tutDone = true; persist(); coachEl.classList.add('hidden');
  if (!skipped) { save.money += 20; sfx('coin'); banner('🎓 You\'re a delivery pro! +$20. Chase ⭐⭐⭐ and combos, check 🏆 daily challenges in Tasks', 6); }
}
function updateTutorial() {
  if (save.tutDone || !players[0] || players.length > 1) { coachEl.classList.add('hidden'); return; }
  const p = players[0];
  while (tutStep < TUT.length && TUT[tutStep].done(p)) tutStep++;
  if (tutStep >= TUT.length) { endTutorial(false); return; }
  if (tutShown !== tutStep) {
    tutShown = tutStep; coachEl.classList.remove('hidden');
    coachEl.querySelector('.cstep').textContent = `${tutStep + 1}/${TUT.length}`;
    coachEl.querySelector('.ctext').innerHTML = TUT[tutStep].text();
    coachEl.classList.remove('pop'); void coachEl.offsetWidth; coachEl.classList.add('pop');
    if (tutStep) sfx('load');
  }
}
document.getElementById('coachSkip').addEventListener('click', () => endTutorial(true));
