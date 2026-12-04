'use strict';
// =====================================================================
//  Delivery Scooter Town
//  Arcade delivery game: stack boxes, keep balance, ragdoll a lot.
// =====================================================================

// ---------- small utils ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const d2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---------- constants ----------
const BLOCK = 48, LOT_HALF = 18, CRASH_SPEED = 10.5;
const BOX_W = 0.75, BOX_H = 0.5;
const G_STATIC = 1, G_RAG = 2, G_BOX = 4, G_WRECK = 8;
const DAILY_GOAL = 5;

const DISTRICTS = [
  { name: 'Downtown', cost: 0, mult: 1.0, xs: [-96, 96], zs: [-96, 96], style: 'city', tint: 0x86c46f },
  { name: 'Suburbs', cost: 300, mult: 1.4, xs: [96, 288], zs: [-96, 96], style: 'burbs', tint: 0x9bd57d },
  { name: 'Harbor', cost: 900, mult: 1.9, xs: [-96, 96], zs: [-288, -96], style: 'harbor', tint: 0xa9b99a },
  // the NEXT TOWN: a separate sandy desert town far to the east (world 1). You travel there from the shop once it's unlocked.
  { name: 'Dune Town', cost: 5000, mult: 2.6, xs: [576, 768], zs: [-96, 96], style: 'desert', tint: 0xe6c48a, world: 1,
    area: { xs: [330, 1300], zs: [-440, 440] }, shaped: true },           // + the dunes all round it (terrain from Blender; egg-shaped edge)
];
const worldOf = di => DISTRICTS[di]?.world || 0;
const WORLDS = [
  { name: 'Delivery Scooter Town', icon: '🏙️', spawn: [3, 18, 0] },     // [x, z, yaw]
  { name: 'Dune Town', icon: '🏜️', spawn: [627, -30, 0] },
];

const VEHICLES = {
  scooter: { name: 'Scooter', cost: 0, maxSpeed: 17, accel: 4.6, brake: 18.7, turn: 2.5, cap: 3, stab: 1.0, color: 0xff5a5f,
    tank: 6, burn: 0.034, desc: 'Trusty and steady. Small rack.', rack: [0, 0.82, -0.72], rider: [0, 0.30, -0.14], leg: -0.5 },
  bike: { name: 'Cargo Bike', cost: 200, maxSpeed: 13.5, accel: 3.8, brake: 15.3, turn: 2.9, cap: 6, stab: 0.62, color: 0x3fa7ff,
    tank: 0, burn: 0, desc: 'Massive rack, wobbly as jelly. No gas — pedal power (makes you hungry)!', rack: [0, 1.0, -0.98], rider: [0, 0.33, -0.18], leg: -0.3 },
  moto: { name: 'Motorcycle', cost: 700, maxSpeed: 27, accel: 6.2, brake: 28.9, turn: 2.3, cap: 8, stab: 0.8, color: 0x3a3d5c,
    tank: 12, burn: 0.075, desc: 'Fast, huge tower, brutal in corners. Thirsty for gas.', rack: [0, 1.08, -1.02], rider: [0, 0.48, -0.06], leg: -0.2 },
  // ---- Dune Town rides (unlock Dune Town first; they're ridden in Dune Town only, the three above in the first town only).
  // The 4-wheelers don't lean over, the driver sits in a cab / cage, the cargo stack still sways and topples (balance!),
  // and a hard crash throws the driver out (ragdoll). The dirt bike is a bike: it leans, jumps and loves the dunes.
  dirt: { name: 'Dirt Bike', cost: 2500, maxSpeed: 25, accel: 7.2, brake: 25, turn: 2.75, cap: 5, stab: 0.85, color: 0xff6b00,
    tank: 8, burn: 0.06, desc: 'Light, tall and quick: flies over the dunes. Small rack, so keep the stack low!', rack: [0, 1.08, -0.92], rider: [0, 0.48, -0.05], leg: -0.3,
    world: 1, needs: 3, sand: 1.08, icon: '🏁' },
  truck: { name: 'Old Truck', cost: 0, world: 1, maxSpeed: 13, accel: 3.0, brake: 14, turn: 1.75, cap: 10, stab: 1.4, color: 0x6d9dc5,
    tank: 30, burn: 0.07, desc: 'Slow, rattly, rusty, but its flatbed carries 10 boxes.', rack: [0, 1.03, -1.15], rider: [0.42, 0.48, 0.2], leg: -1.3,
    wheels4: true, needs: 3, crash: 11.5, sand: 0.9, icon: '🛻' },
  buggy: { name: 'Dune Buggy', cost: 3500, world: 1, maxSpeed: 25, accel: 6.8, brake: 24, turn: 2.6, cap: 6, stab: 0.95, color: 0xff9f1c,
    tank: 18, burn: 0.09, desc: 'Light, fast and loves sand. Small carrier on the back, so watch that stack!', rack: [0, 1.1, -1.25], rider: [0, 0.18, -0.1], leg: -1.2,
    wheels4: true, needs: 3, crash: 12, sand: 1.05, icon: '🏎️' },
  pickup: { name: '4x4 Pickup', cost: 8000, world: 1, maxSpeed: 26, accel: 5.6, brake: 22, turn: 1.95, cap: 14, stab: 1.65, color: 0xc1121f,
    tank: 40, burn: 0.12, desc: 'The king of the dunes: lifted, powerful and a huge bed for 14 boxes.', rack: [0, 1.25, -1.45], rider: [0.45, 0.81, 0.15], leg: -1.3,
    wheels4: true, needs: 3, crash: 14, sand: 1.0, icon: '🚙' },
};
// How the rider sits on each ride (ride-local coords; hips = the rider group's hip joints at rider + (0, 0.64, 0)):
// torso lean, LEFT grip and LEFT foot target (mirrored for the right side). Arms and legs reach them with 2-bone IK.
const SEAT = {
  scooter: { lean: 0.38, grip: [0.36, 1.36, 0.53], foot: [0.13, 0.37, 0.02] },
  moto: { lean: 0.45, grip: [0.4, 1.3, 0.56], foot: [0.21, 0.58, -0.09] },          // feet on the pegs
  bike: { lean: 0.5, grip: [0.33, 1.2, 0.46], crank: { y: 0.5, z: -0.02, r: 0.13, x: 0.17 } },   // feet on the pedals
  dirt: { lean: 0.45, grip: [0.42, 1.38, 0.42], foot: [0.2, 0.58, -0.05] },                      // wide bars, feet on the pegs
  // drivers: both hands on the steering wheel (gx = its centre), feet on the pedals (fx = their centre)
  truck: { lean: 0.08, grip: [0.16, 1.5, 0.6], gx: 0.42, foot: [0.12, 0.88, 0.72], fx: 0.42 },
  buggy: { lean: 0.2, grip: [0.14, 1.12, 0.36], gx: 0, foot: [0.12, 0.52, 0.35], fx: 0 },
  pickup: { lean: 0.08, grip: [0.16, 1.8, 0.6], gx: 0.45, foot: [0.12, 1.15, 0.62], fx: 0.45 },
};
// 2-bone IK in the rider's side plane (y, z): bone of length l1 from (ay, az), then l2, reaching for (ty, tz).
// bend -1 = middle joint forward (knees), +1 = down / back (elbows). Bone direction for rotation.x = r is (-cos r, -sin r).
function ik2(ay, az, ty, tz, l1, l2, bend) {
  const dy = ty - ay, dz = tz - az, d = Math.max(1e-4, Math.hypot(dy, dz)), dm = Math.min(d, l1 + l2 - 1e-3);
  const phi = Math.atan2(-dz, -dy), A = Math.acos(clamp((l1 * l1 + dm * dm - l2 * l2) / (2 * l1 * dm), -1, 1));
  const r1 = phi + bend * A, my = ay - l1 * Math.cos(r1), mz = az - l1 * Math.sin(r1);
  return { r1, r2: Math.atan2(-(tz - mz), -(ty - my)), my, mz };
}
const THIGH = 0.243, SHIN = 0.36, FORE_REACH = 0.25;                       // hip→knee, knee→sole, elbow→palm

const UPGRADES = {
  engine: { name: 'Engine', icon: '⚡', desc: '+10% top speed & acceleration', max: 5, cost: l => Math.round(90 * 1.6 ** l) },
  rack: { name: 'Bigger Rack', icon: '📦', desc: '+1 box capacity (taller = wobblier)', max: 5, cost: l => Math.round(70 * 1.55 ** l) },
  gyro: { name: 'Gyro Balancer', icon: '🌀', desc: '+18% stack stability', max: 5, cost: l => Math.round(110 * 1.6 ** l) },
  tank: { name: 'Bigger Tank', icon: '⛽', desc: '+25% fuel capacity', max: 4, cost: l => Math.round(60 * 1.5 ** l) },
  bag: { name: 'Bigger Bag', icon: '🎒', desc: '+2 snack slots in your bag', max: 3, cost: l => Math.round(45 * 1.6 ** l) },
};

const ORDER_COLORS = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xc77dff, 0xff9f1c, 0x2ec4b6, 0xf15bb5];
const PLAYER_COLORS = [{ helmet: 0xff8c1a, shirt: 0xffd23f, css: '#ff8c1a' }, { helmet: 0x18b6d6, shirt: 0x9b5de5, css: '#18b6d6' }];

// ---------- save / streak ----------
const SAVE_KEY = 'dst_save_v1';
const defaultSave = () => ({ money: 60, owned: { scooter: true }, veh: ['scooter', 'scooter'], vehD: ['truck', 'truck'], up: { engine: 0, rack: 0, gyro: 0, tank: 0, bag: 0 }, bag: [],
  districts: [true, false, false], streak: 0, best: 0, lastStreakDay: null, todayDay: null, todayDeliveries: 0, total: 0, ragdolls: 0,
  bestCombo: 0, bestFlight: 0, stars3: 0, cos: { helmet: null, shirt: null, paint: null, hat: null, skin: null }, cosOwned: [], daily: null, tutDone: false });
let save;
try { save = Object.assign(defaultSave(), JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { save = defaultSave(); }
save.up = Object.assign(defaultSave().up, save.up);
save.cos = Object.assign(defaultSave().cos, save.cos);
if (!Array.isArray(save.bag)) save.bag = [];
if (!Array.isArray(save.cosOwned)) save.cosOwned = [];
if (save.total > 0) save.tutDone = true;                                 // existing players skip the tutorial
// Each town has its own rides: scooter / bike / motorcycle in the first town, dirt bike + 4-wheelers in Dune Town.
// save.veh = each player's city ride, save.vehD = each player's Dune Town ride.
const rideWorld = k => VEHICLES[k]?.world || 0;
if (!Array.isArray(save.vehD)) save.vehD = ['truck', 'truck'];
save.veh = (save.veh || []).map((k, i) => { if (rideWorld(k) === 1) { save.vehD[i] = k; return 'scooter'; } return VEHICLES[k] ? k : 'scooter'; });
if (save.districts[3]) save.owned.truck = true;                          // the Old Truck comes with Dune Town
// the ride player i uses in town w (their pick if it's owned and belongs there, else the starter ride of that town)
const rideFor = (i, w) => {
  const k = w === 1 ? save.vehD[i] : save.veh[i];
  return k && save.owned[k] && rideWorld(k) === w ? k : w === 1 ? 'truck' : 'scooter';
};

// ---------- special orders ----------
const SPECIAL = {
  cake: { icon: '🎂', name: 'Fragile cake', color: 0xffafcc, pay: 1.6, time: 1.1, boxes: [1, 2], desc: 'Smashes if it falls off. Ride gently!' },
  soup: { icon: '🍜', name: 'Hot soup', color: 0xf4a261, pay: 1.5, time: 1, boxes: [1, 3], desc: 'Spills when your stack tilts. The more you spill, the less you earn.' },
  pizza: { icon: '🍕', name: 'Giant pizza', color: 0xe63946, pay: 3.2, time: 1.15, boxes: [1, 1], desc: 'One huge box that catches the wind. Very wobbly!' },
  vip: { icon: '⭐', name: 'VIP rush', color: 0x9b5de5, pay: 2.2, time: 0.62, boxes: [1, 3], desc: 'Super tight deadline, big pay.' },
};
// ---------- delivery scoring ----------
const COMBO_WINDOW = 150;                                                // seconds to finish the next order and keep the combo going
const comboMult = c => 1 + 0.15 * clamp(c - 1, 0, 8);                     // ×1, ×1.15 … up to ×2.2

// ---------- daily challenges (3 a day, the same for everyone on that date) ----------
const CHALLENGES = {
  stars3: { icon: '⭐', text: 'Get 3 three-star deliveries', goal: 3, reward: 80 },
  clean: { icon: '🧼', text: 'Finish 4 deliveries without crashing on the way', goal: 4, reward: 60 },
  big: { icon: '📦', text: 'Deliver a 5+ box order without losing a box', goal: 1, reward: 70 },
  combo: { icon: '🔥', text: 'Reach a ×3 delivery combo', goal: 3, reward: 90, max: true },
  air: { icon: '🛫', text: 'Catch big air with 3+ boxes on your rack', goal: 3, reward: 60 },
  special: { icon: '🎂', text: 'Deliver 2 special orders (cake, soup, pizza, VIP)', goal: 2, reward: 80 },
  fly: { icon: '🤸', text: 'Fly 15 m in one ragdoll', goal: 15, reward: 50, max: true, unit: ' m' },
  earn: { icon: '💰', text: 'Earn $300 from deliveries today', goal: 300, reward: 70, unit: '$' },
};

function lookFor(idx) {                                                  // player colours + player 1's bought style
  const base = PLAYER_COLORS[idx];
  if (idx !== 0) return base;
  const skin = SKINS[save.cos.skin]?.look;                              // a skin recolours the whole outfit (its jacket wins)
  return { ...base, helmet: save.cos.helmet ?? base.helmet, shirt: skin?.Shirt ?? save.cos.shirt ?? base.shirt,
    hat: HATS[save.cos.hat] ? save.cos.hat : null, extra: skin ? { ...skin } : undefined, gear: SKINS[save.cos.skin]?.gear };
}
function ensureDaily() {                                                // pick today's 3 challenges (seeded by the date)
  const day = dayKey();
  if (save.daily && save.daily.day === day) return save.daily;
  let h = 0; for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const ids = Object.keys(CHALLENGES), pickIds = [];
  while (pickIds.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const id = ids[(h >>> 8) % ids.length]; if (!pickIds.includes(id)) pickIds.push(id); }
  save.daily = { day, ids: pickIds, prog: {}, done: {} };
  return save.daily;
}
function chal(id, amount) {                                              // progress a daily challenge (max-type ones keep the best value)
  const D = ensureDaily(), C = CHALLENGES[id];
  if (!D.ids.includes(id) || D.done[id]) return;
  D.prog[id] = C.max ? Math.max(D.prog[id] || 0, amount) : (D.prog[id] || 0) + amount;
  if (D.prog[id] >= C.goal) {
    D.done[id] = true; save.money += C.reward; sfx('coin'); passXP(PASS_XP.mission);
    banner(`🏆 Challenge complete: ${C.text}! +$${C.reward}`, 5);
  }
  persist();
}

// ---------- style (cosmetics for player 1) ----------
const STYLE = {
  helmet: { label: 'Helmet', price: 40, opts: [0xe63946, 0x2a9d8f, 0x3a86ff, 0xffd23f, 0x1d2433, 0xf1f1f1, 0xc77dff, 0x7ee081] },
  shirt: { label: 'Jacket', price: 40, opts: [0xff5a5f, 0x2ec4b6, 0x4d96ff, 0xff9f1c, 0x6a4c93, 0x2b2d42, 0xffafcc, 0x8ac926] },
  paint: { label: 'Ride paint', price: 60, opts: [0x1d2433, 0xf1f1f1, 0xffd23f, 0x2a9d8f, 0xe63946, 0x9b5de5, 0xff9f1c, 0x6bcb77] },
};
// Helmet styles: each swaps the classic helmet for its own model (see makeHat in 05-meshes.js).
// color: true = painted in your helmet colour.
const HATS = {
  cyclist: { name: 'Cyclist', icon: '🚴', price: 120, color: true },
  moto: { name: 'Motorcycle', icon: '🏍️', price: 180, color: true },
  bavarian: { name: 'Bavarian', icon: '🥨', price: 160 },
  viking: { name: 'Viking', icon: '🪓', price: 220 },
  scuba: { name: 'Scuba', icon: '🤿', price: 200 },
  chef: { name: 'Chef', icon: '👨‍🍳', price: 150 },
  cowboy: { name: 'Cowboy', icon: '🤠', price: 170 },
  pirate: { name: 'Pirate', icon: '🏴‍☠️', price: 210 },
  party: { name: 'Party', icon: '🥳', price: 90, color: true },
  astronaut: { name: 'Astronaut', icon: '🧑‍🚀', price: 350 },
  crown: { name: 'Royal', icon: '👑', price: 500 },
  beanie: { name: 'Ski Beanie', icon: '🧶', price: 0, pass: true },     // pass: only from the Battle Pass
};
// Skins: full outfits. look = colours for the rider model's materials (Shirt, Pants, Shoe, Bag, Skin...).
// Suits: hat = the helmet style it matches (a set), gear = 3D pieces on the body (makeSuitGear in 05-meshes.js).
const SKINS = {
  racer: { name: 'Racer', icon: '🚴', price: 140, hat: 'cyclist', gear: 'racer', look: { Shirt: 0xffd23f, Pants: 0x16161d, Shoe: 0xf4f4f4, Sock: 0xf4f4f4, Bag: 0x3a86ff } },
  biker: { name: 'Biker', icon: '🏍️', price: 200, hat: 'moto', gear: 'biker', look: { Shirt: 0x1d1d22, Pants: 0x2b2d42, Shoe: 0x1d1d22, Sock: 0x1d1d22, Bag: 0x3a3a44 } },
  lederhosen: { name: 'Lederhosen', icon: '🥨', price: 180, hat: 'bavarian', gear: 'lederhosen', look: { Shirt: 0xf4f4f4, Pants: 0x7a4a24, Shoe: 0x5a3a1e, Sock: 0xf4f4f4, Bag: 0x2f6b3a } },
  viking: { name: 'Viking', icon: '🪓', price: 240, hat: 'viking', gear: 'viking', look: { Shirt: 0x8b5a2b, Pants: 0x4a3b2a, Shoe: 0x3b2418, Sock: 0x6e4420, Bag: 0x5c4033 } },
  diver: { name: 'Diver', icon: '🤿', price: 220, hat: 'scuba', gear: 'diver', look: { Shirt: 0x16161d, Pants: 0x16161d, Shoe: 0x1e88e5, Sock: 0x16161d, Bag: 0xffd23f } },
  chef: { name: 'Chef', icon: '🧑‍🍳', price: 150, hat: 'chef', gear: 'apron', look: { Shirt: 0xf4f4f4, Pants: 0x3a3a44, Shoe: 0x1d1d22, Bag: 0xe63946 } },
  cowboy: { name: 'Cowboy', icon: '🤠', price: 190, hat: 'cowboy', gear: 'cowboy', look: { Shirt: 0xc0392b, Pants: 0x2f4b7c, Shoe: 0x6e4420, Sock: 0x6e4420, Bag: 0x8b5a2b } },
  pirate: { name: 'Pirate', icon: '🏴‍☠️', price: 230, hat: 'pirate', gear: 'pirate', look: { Shirt: 0xf4f4f4, Pants: 0x1d1d22, Shoe: 0x1d1d22, Sock: 0x1d1d22, Bag: 0x6e4420 } },
  party: { name: 'Party', icon: '🥳', price: 110, hat: 'party', gear: 'party', look: { Shirt: 0xff4fa3, Pants: 0x9b5de5, Shoe: 0xffd23f, Sock: 0x7ee081, Bag: 0x3a86ff } },
  space: { name: 'Spacesuit', icon: '🚀', price: 260, hat: 'astronaut', gear: 'space', look: { Shirt: 0xeef1f5, Pants: 0xdfe4ea, Shoe: 0x8d99a6, Sock: 0xdfe4ea, Bag: 0xff8c1a } },
  royal: { name: 'Royal', icon: '👑', price: 550, hat: 'crown', gear: 'royal', look: { Shirt: 0x6a1b9a, Pants: 0xf4f4f4, Shoe: 0x1d1d22, Sock: 0xf4f4f4, Bag: 0xffc83d } },
  arctic: { name: 'Arctic', icon: '🐧', price: 0, pass: true, hat: 'beanie', gear: 'scarf', look: { Shirt: 0xe8f4ff, Pants: 0x3a86ff, Shoe: 0xffffff, Sock: 0xe8f4ff, Bag: 0x3a86ff } },
  ninja: { name: 'Ninja', icon: '🥷', price: 180, look: { Shirt: 0x1f1f28, Pants: 0x1f1f28, Shoe: 0x0f0f14, Sock: 0x0f0f14, Bag: 0x8a1325 } },
  zombie: { name: 'Zombie', icon: '🧟', price: 220, look: { Skin: 0x93b872, Shirt: 0x5b6b4a, Pants: 0x4a3b2a, Shoe: 0x2b2420, Bag: 0x3f4a33 } },
  alien: { name: 'Alien', icon: '👽', price: 260, look: { Skin: 0x7ee081, Shirt: 0x6a4c93, Pants: 0x2b2d42, Shoe: 0xc77dff, Bag: 0x2b2d42 } },
  robot: { name: 'Robot', icon: '🤖', price: 300, look: { Skin: 0xb8c2cc, Shirt: 0x8d99a6, Pants: 0x5c6773, Shoe: 0x3a4250, Sock: 0x5c6773, Bag: 0x3a86ff } },
  clown: { name: 'Clown', icon: '🤡', price: 200, look: { Shirt: 0xff4fa3, Pants: 0x3a86ff, Shoe: 0xe63946, Sock: 0xffd23f, Bag: 0x7ee081 } },
  tiger: { name: 'Tiger', icon: '🐯', price: 240, look: { Shirt: 0xff8c1a, Pants: 0x1d1d22, Shoe: 0xf4f4f4, Bag: 0x1d1d22 } },
  neon: { name: 'Neon', icon: '⚡', price: 320, look: { Shirt: 0x39ff14, Pants: 0x16161d, Shoe: 0xff2bd6, Sock: 0x39ff14, Bag: 0xff2bd6 } },
  gold: { name: 'Golden', icon: '🏆', price: 600, look: { Shirt: 0xffc83d, Pants: 0xd4a017, Shoe: 0xffd700, Sock: 0xffd700, Bag: 0xb8860b } },
};
const suitFor = hat => Object.keys(SKINS).find(k => SKINS[k].hat === hat);   // the suit that matches a helmet style
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage blocked */ } }
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function yesterdayKey() { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); }
function checkDay() {
  const t = dayKey();
  if (save.todayDay !== t) { save.todayDay = t; save.todayDeliveries = 0; }
  if (save.lastStreakDay && save.lastStreakDay !== t && save.lastStreakDay !== yesterdayKey()) save.streak = 0;
}
checkDay();
const streakMult = () => 1 + Math.min(save.streak, 10) * 0.05;

// ---------- settings (saved on this device) ----------
const SETTINGS_KEY = 'dst_settings_v1';
const settings = { master: 0.8, engine: 0.7, sfx: 0.8, quality: 'medium', shadows: true, resScale: 1, viewDist: 'normal', fps: false, needs: 'full', steer: 'stick' };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) { /* fresh settings */ }
// survival needs ease in: gas after your 2nd delivery, hunger & energy after your 4th (and Settings can relax or switch them off)
const fuelOn = () => settings.needs !== 'off' && save.total >= 2;
const needsLevel = () => settings.needs === 'off' || save.total < 4 ? 0 : settings.needs === 'relaxed' ? 0.5 : 1;
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };

// ---------- audio (tiny synth sfx + engine) ----------
// master -> [effects bus, engine bus]; the Settings sliders set these gains
let actx = null, masterBus = null, fxBus = null, engineBus = null;
function audio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    masterBus = actx.createGain(); masterBus.connect(actx.destination);
    fxBus = actx.createGain(); fxBus.connect(masterBus);
    engineBus = actx.createGain(); engineBus.connect(masterBus);
    applyVolumes();
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function applyVolumes() {
  if (!actx) return;
  masterBus.gain.value = settings.master; fxBus.gain.value = settings.sfx; engineBus.gain.value = settings.engine;
}
function sfx(type) {
  try {
    audio();
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(fxBus);
    const set = (wave, f1, f2, dur, vol) => {
      o.type = wave; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.start(t); o.stop(t + dur);
    };
    if (type === 'coin') set('square', 880, 1760, 0.15, 0.06);
    else if (type === 'load') set('triangle', 300, 520, 0.1, 0.08);
    else if (type === 'drop') set('sawtooth', 220, 70, 0.25, 0.06);
    else if (type === 'crash') set('sawtooth', 160, 30, 0.5, 0.12);
    else if (type === 'bump') set('triangle', 120, 60, 0.12, 0.08);
    else if (type === 'event') set('square', 520, 780, 0.3, 0.05);
    else if (type === 'boing') set('sine', 200, 900, 0.3, 0.1);
    else if (type === 'eat') set('triangle', 700, 350, 0.18, 0.09);
    else if (type === 'click') set('triangle', 620, 940, 0.06, 0.05);
  } catch (e) { /* audio unavailable */ }
}
