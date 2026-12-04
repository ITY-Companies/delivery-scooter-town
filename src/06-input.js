'use strict';
// =====================================================================
//  INPUT
// =====================================================================
const keys = new Set();
const KEYMAP = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], leanL: ['KeyQ'], leanR: ['KeyE'], reset: 'KeyR', yeet: 'Space', use: 'KeyF', menu: ['Digit1', 'Digit2', 'Digit3'] },
  { up: ['KeyI', 'ArrowUp'], down: ['KeyK', 'ArrowDown'], left: ['KeyJ', 'ArrowLeft'], right: ['KeyL', 'ArrowRight'], leanL: ['KeyU', 'Comma'], leanR: ['KeyO', 'Period'], reset: 'KeyP', yeet: 'ShiftRight', use: 'KeyH', menu: ['Digit8', 'Digit9', 'Digit0'] },
];
const SOLO_EXTRA = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], leanL: ['Comma'], leanR: ['Period'] };
const any = arr => arr.some(k => keys.has(k));
const padPrev = [{}, {}];
function readInput(idx) {
  const km = KEYMAP[idx], solo = players.length === 1;
  const has = (n) => any(km[n]) || (solo && any(SOLO_EXTRA[n]));
  let thr = (has('up') ? 1 : 0) - (has('down') ? 1 : 0);
  let steer = (has('right') ? 1 : 0) - (has('left') ? 1 : 0);
  let lean = (has('leanR') ? 1 : 0) - (has('leanL') ? 1 : 0);
  if (idx === 0) { thr += touchIn.thr + touchBtn.thr; steer += touchIn.steer + touchBtn.steer; lean += touchIn.lean + touchBtn.lean; }
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  const gp = pads[idx];
  if (gp) {
    const ax = (i) => Math.abs(gp.axes[i] || 0) > 0.15 ? gp.axes[i] : 0;
    steer += ax(0);
    thr += (gp.buttons[7]?.value || 0) + (gp.buttons[0]?.pressed ? 1 : 0) - (gp.buttons[6]?.value || 0);
    lean += ax(2) + (gp.buttons[5]?.pressed ? 1 : 0) - (gp.buttons[4]?.pressed ? 1 : 0);
    const prev = padPrev[idx], p = players[idx];
    const edge = (b) => { const now = !!gp.buttons[b]?.pressed, was = prev[b]; prev[b] = now; return now && !was; };
    if (edge(3)) p?.yeet(); if (edge(2)) p?.use(); if (edge(1)) p?.choose(0); if (edge(12)) p?.choose(1); if (edge(13)) p?.choose(2); if (edge(8)) toggleTasks();
  }
  return { thr: clamp(thr, -1, 1), steer: clamp(steer, -1, 1), lean: clamp(lean, -1, 1) };
}
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Escape' && typeof handleMenuEscape === 'function' && handleMenuEscape()) return;   // pause / main menu (22-menu.js)
  if (!started || pauseOpen || howtoOpen) return;
  if (e.code === 'KeyB' || (e.code === 'Escape' && shopOpen)) { if (tasksOpen) toggleTasks(false); if (bagOpen) toggleBag(false); toggleShop(); }
  if (e.code === 'KeyT' || (e.code === 'Escape' && tasksOpen)) toggleTasks();
  if (e.code === 'KeyG' || (e.code === 'Escape' && bagOpen)) toggleBag();
  if (e.code === 'Escape' && settingsOpen) toggleSettings(false);
  if (gamePaused()) return;                                       // menus open: game is paused, no riding / hopping
  if (e.code === 'KeyC') cycleCamView();
  players.forEach((p, i) => {
    if (e.code === KEYMAP[i].reset) p.reset();
    if (e.code === KEYMAP[i].yeet) p.yeet();
    if (e.code === KEYMAP[i].use) p.use();
    const m = KEYMAP[i].menu.indexOf(e.code);
    if (m >= 0) p.choose(m);
    if (players.length === 1 && ['Numpad1', 'Numpad2', 'Numpad3'].includes(e.code)) p.choose(+e.code.slice(-1) - 1);
  });
});
addEventListener('keyup', e => keys.delete(e.code));

// ---------- touch controls: floating stick (left) + buttons (right), player 1 only ----------
const touchIn = { thr: 0, steer: 0, lean: 0 };                      // from the joystick
const touchBtn = { thr: 0, steer: 0, lean: 0 };                     // from held buttons (gas / brake, lean, ◀ ▶ steering)
{
  const zone = document.getElementById('stickZone'), base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
  let stickId = null, ox = 0, oy = 0;
  const R = () => Math.min(70, viewH() * 0.12);
  const setStick = (x, y) => {
    const r = R(); let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy);
    if (d > r) { dx *= r / d; dy *= r / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const dead = (v) => Math.abs(v) < 0.18 ? 0 : clamp((v - Math.sign(v) * 0.18) / 0.72, -1, 1);
    touchIn.steer = dead(dx / r); touchIn.thr = dead(-dy / r);
  };
  zone.addEventListener('pointerdown', e => {
    if (stickId !== null) return;
    stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    [ox, oy] = toApp(e.clientX, e.clientY);                              // game coords (the game may be turned sideways)
    Object.assign(base.style, { left: (ox - zone.offsetLeft) + 'px', top: (oy - zone.offsetTop) + 'px' }); base.classList.add('on');
    setStick(ox, oy); e.preventDefault();
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === stickId) setStick(...toApp(e.clientX, e.clientY)); });
  const end = e => {
    if (e.pointerId !== stickId) return;
    stickId = null; touchIn.thr = touchIn.steer = 0; knob.style.transform = ''; base.classList.remove('on');
    base.style.left = base.style.top = '';
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  // right side of the screen: drag to look around (the camera eases back behind you after you let go)
  const look = document.getElementById('lookZone');
  let lookId = null, lx = 0, ly = 0;
  look.addEventListener('pointerdown', e => {
    if (lookId !== null) return;
    lookId = e.pointerId; try { look.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    [lx, ly] = toApp(e.clientX, e.clientY); camLook.active = true; e.preventDefault();
  });
  look.addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    let [x, y] = toApp(e.clientX, e.clientY);
    x = Math.max(x, viewW() / 2);                                        // the camera drag stops at the centre line (left half = moving only)
    camLook.yaw -= (x - lx) * 0.009; camLook.pitch = clamp(camLook.pitch + (y - ly) * 0.006, -0.45, 1.1);
    lx = x; ly = y; camLook.idle = 0;
  });
  const lookEnd = e => { if (e.pointerId === lookId) { lookId = null; camLook.active = false; } };
  look.addEventListener('pointerup', lookEnd); look.addEventListener('pointercancel', lookEnd);
  document.getElementById('camBtn').addEventListener('pointerdown', e => { e.preventDefault(); cycleCamView(); });
  // hold buttons: data-hold = which input (thr / steer / lean), data-v = which way. Several fingers add up.
  const held = new Map();   // pointerId -> [input, value]
  const sumHeld = () => {
    touchBtn.thr = touchBtn.steer = touchBtn.lean = 0;
    for (const [k, v] of held.values()) touchBtn[k] = clamp(touchBtn[k] + v, -1, 1);
  };
  for (const b of document.querySelectorAll('#tbtns .tb, #steerBtns .tb')) {
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); b.classList.add('down');
      const p = players[0]; if (!started || !p) return;
      if (b.dataset.hold) { held.set(e.pointerId, [b.dataset.hold, +b.dataset.v]); try { b.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } }
      else { if (navigator.vibrate) navigator.vibrate(12); p[b.dataset.tap](); }
      sumHeld();
    });
    const up = e => { b.classList.remove('down'); held.delete(e.pointerId); sumHeld(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  // tapping a menu option in the prompt buys it; tapping a "hop" prompt hops
  document.getElementById('panels').addEventListener('pointerdown', e => {
    if (e.target.closest('[data-bag]')) { toggleBag(true); e.preventDefault(); return; }
    const opt = e.target.closest('[data-opt]'), hop = e.target.closest('[data-hop]');
    const p = players[+(e.target.closest('.ppanel')?.dataset.idx || 0)]; if (!started || !p) return;
    if (opt) { p.choose(+opt.dataset.opt); e.preventDefault(); }
    else if (hop) { p.use(); e.preventDefault(); }
  });
  document.addEventListener('gesturestart', e => e.preventDefault());
}
if (TOUCH) { const tb = document.getElementById('taskBtn'); tb.classList.add('side'); document.getElementById('topbar').after(tb); }
{ // Settings + Pause sit on their own in the top-right corner (hidden with the top bar outside the game)
  const corner = document.createElement('div'); corner.id = 'cornerBtns';
  corner.append(document.getElementById('settingsBtn'), document.getElementById('pauseBtn'));
  document.getElementById('topbar').after(corner);
}   // phone: Tasks button under the minimap (see style.css)
addEventListener('blur', () => { keys.clear(); touchBtn.thr = touchBtn.steer = touchBtn.lean = 0; });
