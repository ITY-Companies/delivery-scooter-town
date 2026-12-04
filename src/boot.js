// =====================================================================
//  Delivery Scooter Town: start-up loader
//  Loads the libraries, then the game's code files in order. All the code files share one scope,
//  so a function or variable in one file can be used in any file (see "Code layout" in README.md).
//  New file? Add it to the right list below; a file can only use things at load time from files above it.
// =====================================================================
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

Object.assign(window, { THREE, CANNON, GLTFLoader, mergeGeometries });

// Everything the game defines (loaded before the 3D models).
const BEFORE_MODELS = [
  '01-core.js',            // utils, constants, save data, daily challenges, settings, sound effects
  '02-ride-audio.js',      // synthesised engine / chain / tyre sounds
  '03-scene.js',           // touch detection, renderer, scene, model loading, Dune Town terrain, physics, labels
  '04-town.js',            // town layout: lots, roads, buildings, home, gas stations, stalls, restaurants
  '05-meshes.js',          // ride + rider meshes, ragdoll setup, boxes
  '06-input.js',           // keyboard, gamepad and touch controls
  '07-player.js',          // the Player class: riding, walking, stacking, crashing, camera, GPS arrow
  '08-orders.js',          // fallen boxes, orders: spawn, load, deliver, rate
  '09-traffic.js',         // cars
  '10-pedestrians.js',     // people on the sidewalks
  '11-robberies.js',       // night robberies + things flying into people
  '12-events.js',          // rain, wind, traffic jams, rush, party orders
  '13-day-night.js',       // clock, street lights, night windows
  '14-hud.js',             // panels, minimap, banners, result cards
  '15-tasks.js',           // the Tasks menu
  '16-snack-bag.js',       // the snack bag menu
  '17-settings-menu.js',   // the Settings menu
  '18-shop.js',            // the Shop menu, upgrades, travelling between towns
  '19-game-state.js',      // started / time / slow motion flags
];
// Run once the 3D models have loaded (same order as before the split).
const AFTER_MODELS = [
  '20-startup.js',         // build the town, Solo / Co-op buttons, first-play tutorial
  '21-effects.js',         // interior lights, exhaust smoke
  '22-main-loop.js',       // update(), render(), the frame loop, debug hook
];

const load = file => new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = `src/${file}`;
  s.onload = ok;
  s.onerror = () => fail(new Error(`Could not load src/${file}`));
  document.head.append(s);
});

for (const f of BEFORE_MODELS) await load(f);
await loadModels();   // defined in 03-scene.js
for (const f of AFTER_MODELS) await load(f);
