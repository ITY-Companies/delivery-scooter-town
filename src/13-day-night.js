'use strict';
// =====================================================================
//  DAY / NIGHT — one full day takes 8 real minutes (night ≈ 19:30 → 05:30). Sleeping makes time fly.
// =====================================================================
const DAY_SECONDS = 480;
const clock = { h: 9 };                                                // hour of the day, 0..24
const NIGHT_SKY = new THREE.Color(0x0b1633), DUSK_SKY = new THREE.Color(0xff9a6b), NIGHT_RAIN = new THREE.Color(0x161d2b);
const DAY_SUN = new THREE.Color(0xfff2dd), DUSK_SUN = new THREE.Color(0xffa463), MOON = new THREE.Color(0x9db4ff);
const DAY_HEMI = new THREE.Color(0xffffff), NIGHT_HEMI = new THREE.Color(0x7f93d8);
const _sky = new THREE.Color(), _tmpC = new THREE.Color();
const sunHeight = () => Math.sin((clock.h - 6) / 12 * Math.PI);           // 1 at noon, 0 at 6:00 / 18:00, -1 at midnight
const daylight = () => clamp(sunHeight() * 1.8 + 0.12, 0, 1);            // 0 = night, 1 = full day
const isNight = () => clock.h >= 19.5 || clock.h < 5.5;
const fmtClock = () => `${String(Math.floor(clock.h)).padStart(2, '0')}:${String(Math.floor((clock.h % 1) * 60)).padStart(2, '0')}`;
let nightMats = null;                                                  // glowing materials (lamps, lit windows, ovens)
function collectNightMats() {
  nightMats = { lamp: new Set(), lit: new Set(), win: new Set() };
  scene.traverse(o => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) {
      if (m.name === 'LampGlow') nightMats.lamp.add(m);
      else if (m.name === 'WindowLit') nightMats.lit.add(m);
      else if (m.name === 'Window') nightMats.win.add(m);
    }
  });
  for (const m of [...nightMats.lit, ...nightMats.win]) { if (!m.emissive) continue; m.emissive.setHex(0xffcf73); m.emissiveIntensity = 0; }
}
function updateDayCycle(dt) {
  const fast = players.some(p => p.sleeping) ? 14 : 1;                 // asleep: the night flies by
  clock.h = (clock.h + dt * 24 / DAY_SECONDS * fast) % 24;
  const el = document.getElementById('clock');
  if (el) el.textContent = `${isNight() ? '🌙' : clock.h < 7.5 ? '🌅' : clock.h > 17.5 ? '🌇' : '☀️'} ${fmtClock()}`;
}
// sky, sun / moon, ambient light, street lamps, windows and headlights for the current hour (+ rain)
function applyDayLight(dt) {
  const k = daylight(), e = sunHeight(), rain = events.rain, ease = 1 - Math.exp(-1.5 * dt);
  const dusk = clamp(1 - Math.abs(e) / 0.3, 0, 1);                       // sunrise / sunset glow
  _sky.copy(NIGHT_SKY).lerp(SKY, k).lerp(DUSK_SKY, dusk * 0.4);
  if (rain) _sky.lerp(_tmpC.copy(NIGHT_RAIN).lerp(RAIN_SKY, k), 0.85);
  scene.background.lerp(_sky, ease); scene.fog.color.copy(scene.background);
  scene.fog.far = lerp(scene.fog.far, rain ? Math.min(140, fogFar()) : isNight() ? Math.min(170, fogFar()) : fogFar(), ease);
  // the "sun" light becomes a dim blue moon at night
  sun.intensity = lerp(sun.intensity, Math.max((rain ? 0.8 : 2.4) * k ** 1.2, 0.35 * (1 - k)), ease);
  sun.color.copy(k > 0.05 ? _tmpC.copy(DAY_SUN).lerp(DUSK_SUN, dusk * 0.8) : MOON);
  hemi.intensity = lerp(hemi.intensity, 0.5 + 1.1 * k, ease);
  hemi.color.copy(_tmpC.copy(NIGHT_HEMI).lerp(DAY_HEMI, k));
  if (!nightMats) collectNightMats();
  const n = 1 - k;
  for (const m of nightMats.lamp) m.emissiveIntensity = 0.35 + 0.65 * n;
  for (const m of nightMats.lit) m.emissiveIntensity = 0.75 * n;        // shop fronts + some tower windows light up
  for (const m of nightMats.win) m.emissiveIntensity = 0.12 * n;
  for (const l of streetLights) l.intensity = lerp(l.intensity, n > 0.5 ? 16 : 0, ease);
  for (const p of players) if (p.headlight) p.headlight.intensity = p.state === 'ride' ? 26 * n : 0;
  placeStreetLights();
}
// a couple of real lights at the street lamps nearest player 1 (only at night; the other lamps just glow)
const lampHeads = [];                                                  // [x, y, z] of every lamp head
const streetLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffd59a, 0, 22, 1.2); scene.add(l); return l; });
function placeStreetLights() {
  if (!players.length || !lampHeads.length || streetLights[0].intensity < 0.05 && daylight() > 0.5) return;
  const f = players[0].focus();
  const near = lampHeads.map(h => [d2(h[0], h[2], f.x, f.z), h]).sort((a, b) => a[0] - b[0]).slice(0, streetLights.length);
  near.forEach(([, h], i) => streetLights[i].position.set(h[0], h[1] - 0.4, h[2]));
}
function updateEvents(dt) {
  if (events.rain && curWorld() === 1) { endEvent(); banner('☀️ Dry as a bone: it never rains in Dune Town', 3); }   // travelled out of the storm
  if (events.active) { events.t -= dt; if (events.t <= 0) endEvent(); }
  else { events.next -= dt; if (events.next <= 0) startEvent(); }
  // weather + time of day
  applyDayLight(dt);
  if (puddles.mat) {                                                   // puddles fade in with the rain and dry up after
    puddles.mat.opacity = lerp(puddles.mat.opacity, puddles.target, 1 - Math.exp(-(puddles.target ? 0.6 : 0.25) * dt));
    const vis = puddles.mat.opacity > 0.02; for (const pu of puddles) pu.mesh.visible = vis;
  }
  rainFx.forEach((r, i) => {
    const p = players[i]; if (!p) return;
    const f = p.focus(); r.position.set(f.x, 0, f.z);                  // follows you, on foot or riding
    const a = r.geometry.attributes.position, fall = r.userData.fall;
    const near = shelters.filter(s => s.x1 > f.x - 50 && s.x0 < f.x + 50 && s.z1 > f.z - 50 && s.z0 < f.z + 50);
    for (let j = 0; j < fall.length; j++) {
      let y = fall[j] - 38 * dt; if (y < 0) y += 30; fall[j] = y;
      const x = a.getX(j * 2) + f.x, z = a.getZ(j * 2) + f.z;
      // a drop that has reached a roof stops there: park it out of sight under the ground until it wraps around
      const yy = near.some(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < s.top) ? -50 : y;
      a.setY(j * 2, yy); a.setY(j * 2 + 1, yy + RAIN_LEN);
    }
    a.needsUpdate = true;
  });
  const eb = document.getElementById('eventBanner');
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0 && !events.active) eb.classList.add('hidden'); }
  if (bannerT <= 0 && events.active && events.t > 1.5) {
    const lbl = { rain: '🌧️ Rain', jam: '🚗 Traffic jam', wind: '💨 Wind', rush: '💸 Double pay' }[events.active];
    if (lbl) { eb.textContent = `${lbl} · ${Math.ceil(events.t)}s`; eb.classList.remove('hidden'); }
  } else if (bannerT <= 0) eb.classList.add('hidden');
}
let bannerT = 0;
function banner(text, dur) { const eb = document.getElementById('eventBanner'); eb.textContent = text; eb.classList.remove('hidden'); bannerT = dur; }
