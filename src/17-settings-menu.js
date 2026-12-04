'use strict';
// =====================================================================
//  SETTINGS — sound volumes + graphics (saved on this device)
// =====================================================================
let settingsOpen = false;
const QUALITY = {   // pixel ratio cap, sun shadow map size
  low: { dpr: 1, shadow: 512 }, medium: { dpr: 1.5, shadow: 1024 }, high: { dpr: 2, shadow: 2048 },
};
function fogFar() { return { near: 150, normal: 230, far: 330 }[settings.viewDist] || 230; }
function applyGraphics() {
  const q = QUALITY[settings.quality] || QUALITY.medium;
  // the phone-sized screen is scaled up to fit the real one: render at the real screen's sharpness, within the quality cap
  renderer.setPixelRatio(Math.min(Math.min(devicePixelRatio, q.dpr) * APP_SCALE, q.dpr * 2) * settings.resScale);
  renderer.setSize(viewW(), viewH());
  const shadowsChanged = renderer.shadowMap.enabled !== settings.shadows;
  renderer.shadowMap.enabled = settings.shadows; sun.castShadow = settings.shadows;
  if (sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  const lamp = interiorLights[0], lampShadow = settings.shadows && settings.quality === 'high';
  if (lamp.castShadow !== lampShadow) { lamp.castShadow = lampShadow; if (!lampShadow) { lamp.shadow.map?.dispose(); lamp.shadow.map = null; } }
  if (shadowsChanged) scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  scene.fog.near = settings.viewDist === 'far' ? 100 : settings.viewDist === 'near' ? 55 : 70;
  if (!events.rain) scene.fog.far = fogFar();
  document.getElementById('fps').classList.toggle('hidden', !settings.fps);
  document.body.classList.toggle('steerbtns', settings.steer === 'buttons');   // touch: ◀ ▶ buttons instead of the joystick
}
function renderSettings() {
  document.getElementById('records').textContent = `🏅 Your records: ${save.total} deliveries · ⭐⭐⭐ ${save.stars3} perfect · 🔥 best combo ×${save.bestCombo} · 🤸 longest flight ${save.bestFlight.toFixed(1)} m · 💥 ${save.ragdolls} ragdolls`;
  for (const inp of document.querySelectorAll('#settings input[data-set]')) {
    const k = inp.dataset.set, v = k === 'resScale' ? settings[k] * 100 : settings[k] * 100;
    inp.value = Math.round(v); inp.nextElementSibling.textContent = Math.round(v) + '%';
  }
  for (const seg of document.querySelectorAll('#settings .seg')) {
    const k = seg.dataset.seg;
    for (const b of seg.children) b.classList.toggle('on', String(settings[k]) === b.dataset.v);
  }
}
function toggleSettings(force) {
  settingsOpen = force ?? !settingsOpen;
  document.getElementById('settings').classList.toggle('hidden', !settingsOpen);
  if (settingsOpen) { if (shopOpen) toggleShop(false); if (tasksOpen) toggleTasks(false); if (bagOpen) toggleBag(false); renderSettings(); muteEngines(); }
}
document.getElementById('settings').addEventListener('input', e => {
  const k = e.target.dataset.set; if (!k) return;
  settings[k] = +e.target.value / 100;
  if (k === 'resScale') applyGraphics(); else applyVolumes();
  saveSettings(); renderSettings();
});
document.getElementById('settings').addEventListener('click', e => {
  if (e.target.id === 'settings' || e.target.id === 'closeSettings') { toggleSettings(false); return; }
  if (e.target.id === 'testSound') {                                   // a short rev + a coin so you can hear both buses
    audio(); sfx('coin');
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(45, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.6);
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); o.connect(g); g.connect(engineBus); o.start(t); o.stop(t + 0.9);
    return;
  }
  const b = e.target.closest('.seg button'); if (!b) return;
  const k = b.parentElement.dataset.seg, v = b.dataset.v;
  settings[k] = v === 'true' ? true : v === 'false' ? false : v;
  applyGraphics(); saveSettings(); renderSettings();
});
// tabs: Sound / Controls / Gameplay / Graphics
document.querySelector('#settings .settabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-stab]'); if (!b) return;
  for (const t of b.parentElement.children) t.classList.toggle('on', t === b);
  for (const sec of document.querySelectorAll('#settings .setsec')) sec.classList.toggle('hidden', sec.dataset.sec !== b.dataset.stab);
  sfx('click');
});
document.getElementById('settingsBtn').addEventListener('click', () => toggleSettings());
document.getElementById('titleSettings').addEventListener('click', () => toggleSettings(true));
// FPS meter (Settings -> Show FPS)
let fpsT = 0, fpsN = 0;
function updateFps(dt) {
  if (!settings.fps) return;
  fpsT += dt; fpsN++;
  if (fpsT >= 0.5) { document.getElementById('fps').textContent = `${Math.round(fpsN / fpsT)} FPS`; fpsT = fpsN = 0; }
}
