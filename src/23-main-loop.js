'use strict';
function update(dt) {
  time += dt;
  players.forEach(p => p.update(dt));
  players.forEach(p => updateEngine(p, dt));
  updateSmoke(dt);
  // player vs player bumping (co-op chaos)
  if (players.length === 2) {
    const [a, b] = players;
    if (a.state === 'ride' && b.state === 'ride') {
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 1.5 && Math.abs(a.y - b.y) < 1) {
        const rel = Math.hypot(a.vel.x - b.vel.x, a.vel.y - b.vel.y);
        if (rel > 14) { a.crash(new THREE.Vector3(b.vel.x, 7, b.vel.y), 'Friendly fire!'); b.crash(new THREE.Vector3(a.vel.x, 7, a.vel.y), 'Friendly fire!'); }
        else { const nx = dx / (dd || 1), nz = dz / (dd || 1); a.pos.x -= nx * 0.4; a.pos.z -= nz * 0.4; b.pos.x += nx * 0.4; b.pos.z += nz * 0.4; a.rollV -= 2; b.rollV += 2; }
      }
    }
  }
  updateTraffic(dt);
  updateStuckCars(dt);
  updatePeds(dt);
  updateRobbery(dt);
  updateInteriorLights(dt);
  // Blender buildings keep their roof on (they have a ceiling inside); the fallback box shapes still hide theirs
  for (const r of roofs) {
    if (r.keep) continue;
    const inside = players.some(p => { const f = p.focus(); return f.x > r.x0 - 0.5 && f.x < r.x1 + 0.5 && f.z > r.z0 - 0.5 && f.z < r.z1 + 0.5 && (p.state === 'foot' || p.crashFrom === 'foot'); });
    for (const m of r.meshes) m.visible = !inside;
  }
  if (dynObjs.length) world.step(1 / 60, dt, 4);                       // nothing loose (boxes, ragdolls, wrecks): no physics to do
  for (const d of dynObjs) { d.obj.position.copy(d.body.position); d.obj.quaternion.copy(d.body.quaternion); }
  updateFallen(dt);
  updateOrders(dt);
  updateDayCycle(dt);
  updateEvents(dt);
  updateTaskBadge(dt);
  updateTutorial();
  updateBagButton();
  updateCamLook(dt);
  players.forEach(p => p.updateCamera(dt));
  updateHUD(dt);
  // shadow camera follows the action
  const cx = players.reduce((a, p) => a + p.camLook.x, 0) / players.length, cz = players.reduce((a, p) => a + p.camLook.z, 0) / players.length;
  // sun (by day) / moon (by night) swings across the sky with the time of day
  const sa = ((isNight() ? clock.h + 12 : clock.h) - 6) / 12 * Math.PI;
  sun.position.set(cx + Math.cos(sa) * 70, 18 + Math.max(0.25, Math.sin(sa)) * 70, cz + 28); sun.target.position.set(cx, 0, cz);
  persistT -= dt; if (persistT <= 0) { persist(); persistT = 5; }
}
let persistT = 5;

function render() {
  const w = viewW(), h = viewH();
  if (!started || shopOpen || styleOpen) {
    aimMenuCamera(w, h);                                                 // main menu: your rider in front of your house (22-menu.js)
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.render(scene, menuCam);
    return;
  }
  const n = players.length;
  if (n === 1) {
    const c = players[0].camera; c.aspect = w / h;
    c.fov = (w < h ? 65 + (1 - w / h) * 30 : 65) + (players[0].fovKick || 0);   // upright: wider; + speed zoom
    c.updateProjectionMatrix();
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.render(scene, c);
  } else {
    renderer.setScissorTest(true);
    players.forEach((p, i) => {
      const vw = Math.floor(w / n), x = i * vw;
      p.camera.aspect = vw / h; p.camera.fov = 65 + (p.fovKick || 0); p.camera.updateProjectionMatrix();
      renderer.setViewport(x, 0, vw, h); renderer.setScissor(x, 0, vw, h); renderer.render(scene, p.camera);
    });
  }
  players.forEach(drawMinimap);
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = (now - last) / 1000;
  let dt = Math.min(0.033, realDt); last = now;
  updateFps(realDt);
  frameBudget(realDt);                                                   // slow device? render a little softer (below)
  if (started && gamePaused()) muteEngines();                          // paused: engines go quiet
  if (started && !gamePaused()) {
    // a slow frame is played as 2-3 small steps, so the game keeps real speed instead of turning to slow motion below 30 FPS
    const span = Math.min(realDt, 0.1), steps = Math.max(1, Math.ceil(span / 0.034));
    for (let i = 0; i < steps; i++) {
      let d = steps > 1 ? span / steps : dt;
      if (slowmo > 0) { const k = slowmo / slowmoLen; slowmo -= d; d *= 1 - 0.55 * k * k; }   // starts at 45% speed, eases back to 100%
      update(d);
    }
  } else if (!started) { updateTraffic(dt); if (dynObjs.length) world.step(1 / 60, dt, 2); }
  if (started) onlineFrame(Math.min(0.05, realDt));                     // 🌐 friends keep moving (also while paused)
  render();
}
applyGraphics();                                                        // saved graphics settings
requestAnimationFrame(frame);
const fitScreen = () => { applyOrientation(); applyGraphics(); };      // re-fit the phone-sized screen + its sharpness
addEventListener('resize', fitScreen);
addEventListener('orientationchange', () => setTimeout(fitScreen, 200));

// debug hook for testing
window.__dst = { clock, startRobbery, robbery: () => robbery, streetLights, zones, home, gasStations, gasLots, peds, cars, walls, blockedAt, shelters, puddles, wetAt, stalls, step: (dt, n) => { for (let i = 0; i < n; i++) update(dt); }, keys, renderer, scene, players, orders: () => orders, save, events, startEvent, endEvent, spawnOrder, loadBox, chal, ensureDaily, settings, tut: () => tutStep };
