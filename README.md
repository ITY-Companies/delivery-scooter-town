# Stack & Dash

(Formerly Delivery Scooter Town. The repo and web address keep the old name so links keep working.)

A low-poly browser game where you deliver food on a scooter, bike, or motorcycle with a wobbly tower of boxes on the back, and crash into things a lot.

## Run it
Browsers block ES modules on `file://` URLs, so serve the folder with a local server:

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://localhost:8123. (`python -m http.server 8123` also works, but without 🌐 Online play.) The game needs internet the first time so it can load Three.js and cannon-es from jsDelivr.

## Publishing
**Live:** https://ity-companies.github.io/delivery-scooter-town/ (GitHub Pages, repo `ITY-Companies/delivery-scooter-town`). Pushing to the Pages branch updates the site in a minute or two.

**GoDaddy (like the other ITY games):** `npm start` runs `server.js`, a small Node server that serves only the game files (`index.html`, `style.css`, the manifest, `src/`, `assets/`, `icon/`), `/healthz`, and the 🌐 online servers on `/online` (`online-server.js`, using the `ws` package). Locally: `npm run dev` serves it on port 8123.

**Online play needs the Node server.** GitHub Pages only serves files, so there the 🌐 Online window says it needs the game's own address. Once the GoDaddy address is live, put it in `ONLINE_HOST` at the top of `src/24-online.js` (e.g. `'stack-and-dash.itywebsites.com'`) and players on GitHub Pages can play online too.

Apart from online play the game is a static website with no build step. Upload the folder as it is to any static host (GitHub Pages, Netlify, Cloudflare Pages, itch.io as an HTML game). All paths are relative, so it also works from a sub-folder such as `username.github.io/delivery-scooter-town/`.
- **Files players need:** `index.html`, `style.css`, `manifest.webmanifest`, `src/`, `assets/`, `icon/`. `tools/` and `README.md` are only for making the game and can be left out.
- **Every update:** raise the version number in `index.html`. It appears twice, as `style.css?v=1.0.0` and `src/boot.js?v=1.0.0`. Change both, for example to `1.0.1`. Browsers then download all the new files instead of mixing them with old cached ones (which can break the game).
- **Link previews:** once the game has its web address, change the `og:image` line in `index.html` to the full address (e.g. `https://yoursite.com/icon/web/icon-512.png`) so Discord, WhatsApp, Facebook and X show the icon.
- **Needs the internet:** Three.js, cannon-es and the Fredoka font load from jsDelivr / Google Fonts.
- **Loading screen:** Solo stays greyed out with a progress bar until the town (about 10 MB of models) has loaded. If something fails (no connection, or a device without WebGL), players see a message and a Try again button instead of a frozen screen.

## Menus
- **Main menu (lobby):** your rider is parked on your current ride in front of your house, in the middle of the screen. Around it: your money and streak (top right), Shop, Garage, Records and Help buttons (left), today's deliveries and the 3 daily missions (right), and a big PLAY button (bottom right) with the 🗺️ Map button beside it. Rides and styles you pick in the Garage show on the parked rider straight away.
- **Always a phone screen:** the game is always laid out as a landscape phone (390 units tall, 16:9 to 19.5:9 wide) and scaled to fit any screen, with dark bars at the edges if the shape doesn't match. On a computer it looks the same as on a phone, just bigger. The numbers are at the top of `src/03-scene.js` (`APP_H`, `APP_MIN_ASPECT`, `APP_MAX_ASPECT`).
- **🛒 Shop** (lobby tile, pause menu, or 🛒 / **B** in the game): where you BUY. Tabs: Rides, Style (try on, then buy), Upgrades, Maps (new maps + City districts).
- **🏍️ Garage** (lobby tile, pause menu): only what you OWN. My rides (pick your ride for each map) and My style (wear your helmets, suits and colours).
- **🗺️ Map** (next to PLAY, or pause menu): pick the map you ride on. Maps you don't own link to Shop › Maps. Future maps are listed in `MAPS` (`18-garage.js`) and can be marked as a Battle Pass reward or a Shop exclusive (`soon: 'pass'` / `'shop'`).
- **Style** (in the Shop and the Garage): three tabs. **Helmets** (Cyclist, Motorcycle, Bavarian, Viking, Scuba, Chef, Cowboy, Pirate, Party, Astronaut, Royal), **Suits** (full outfits: a matching suit for every helmet, such as Viking with a fur collar, Chef with an apron, Royal with a cape, plus Ninja, Zombie, Robot, Golden). A suit with a helmet badge is part of a set, and a **Complete the set** button puts on the other half and **Colours** (helmet, jacket, ride paint). Tap anything to try it on your rider. Items you own are worn straight away; new ones show a Buy button. Leaving without buying puts your old look back. To add a helmet: add it to `HATS` in `01-core.js` and draw it in `makeHat()` in `05-meshes.js`. To add a suit: add colours to `SKINS` in `01-core.js` (`hat:` links it to a helmet, `gear:` names its 3D pieces drawn in `makeSuitGear()` in `05-meshes.js`).
- **Every other window** (Tasks, Snack bag, Settings, Records, Help, Pause) uses the same dark game look as the lobby.
- **Pause:** press **Esc** or tap **⏸** in the top bar. The game also pauses by itself when you switch apps or tabs. From the pause menu: Resume, How to play, Settings, or **Save and quit to menu** (tap twice; money, rides, upgrades and records are kept, orders in progress are dropped).

## How it plays
- **Stack and balance:** Pick up boxes inside a restaurant (see below) and load them onto your rack. The more boxes you stack, the more the tower wobbles. Lean with **Q / E** to fight the sway. If the tower tips past the red zone, the top box falls off. Ride over a fallen box slowly to scoop it back up.
- **Rides:** The Scooter is stable with 3 boxes. The Cargo Bike carries 6 but wobbles like jelly. The Motorcycle carries 8 and is fast, so you have to slow down for corners.
- **Ragdoll:** You get thrown off your ride when you hit walls at speed, get hit by traffic, tip the stack too far, land a ramp jump badly, or get dropkicked by an angry customer. You can also press **Space** to throw yourself off. Your rider, your ride, and every box tumble with real physics.
- **Progression:** Spend your earnings in the shop (**B**) on Engine, Bigger Rack and Gyro Balancer upgrades. You can also unlock the Suburbs ($300) and the Harbor ($900), which pay more per box.
- **Random events:** rain (slippery roads and wobblier stacks), traffic jams, angry customers (double pay, but they kick you if you're late or lose boxes), gusty wind, lunch rush (double pay), and party orders in co-op.
- **Daily streak:** Make 5 deliveries in a day to grow your streak. Each streak day adds +5% pay, up to +50%. Progress is saved in your browser's localStorage.
- **Co-op:** Two players on one keyboard in split screen. P1 drives with WASD and leans with Q/E. P2 drives with IJKL or the arrow keys and leans with U/O. Gamepads work too.

## 🏜️ Dune Town (the next town)
The first town is the beginner town. Once you've saved up, buy the **Dune Town** map in 🛒 Shop › Maps ($5,000), then pick it with the 🗺️ Map button next to PLAY (or in the pause menu). It's a separate sandy desert town with adobe houses, domed houses, western saloons, cacti, palms and sand jumps, dirt roads, its own restaurants (🌯 Burrito Barn, 🌵 Cactus Cantina, 🥩 Desert BBQ), a gas station and food stands. It pays ×2.6 per box. Orders and errands only come from the town you're in.
- **The dunes:** Dune Town's streets open straight out into a huge sand country (about 900 × 760 m) that you can drive all over. It isn't square: a wobbly, egg-shaped desert with rolling wind-shaped dunes, eight rocky hills, a flat-topped **mesa** with slopes up to its top, an **oasis** pond ringed with palms, and a high sand ridge along its edge. It never rains in Dune Town.
- **🏪 Outposts out in the dunes:** five more restaurants (🍹 Mirage Café, 🌶️ Canyon Grill, 🥞 Dune Diner, 🍗 Ranch Kitchen, 🥪 Nomad Deli), a gas station and a little hamlet with a 🍦 Ice Cream Hut, spread all over the desert on their own flat pads. Because the map is big, Dune Town orders give you about 1.8× more time, and customers wait longer. Driving uphill slows you, downhill speeds you up, and going fast over a sharp dune crest launches you into the air. Side slopes tip your box tower downhill. Ragdolls and lost boxes tumble down the slopes too.
- **⛺ Desert camps:** Oasis Camp, Mesa Lookout (on top of the mesa), Dune Ranch, Rock Garden, Sunset Point, Scorpion Ridge, Cactus Flats and Nomad Tents. About a third of Dune Town's orders go out to a camp: the GPS takes you to the edge of town, then it's over the dunes. Camp orders pay extra.
- **Deep sand:** off the dirt roads, the scooter, bike and motorcycle bog down in the sand, and every ride kicks up a dust trail.
- **Each town has its own rides.** The 🛵 Scooter, 🚲 Cargo Bike and 🏍️ Motorcycle are city rides. The Dune Town rides below are ridden in Dune Town only. You keep one ride per town: travelling puts you on your ride for that town automatically. In the shop, rides for the other town show "Use in …" so you can pick which one is waiting for you there.
- **Dune Town rides** (in the shop once Dune Town is unlocked):
  - 🏁 **Dirt Bike** ($2,500): tall, light and quick. Flies over dune crests and doesn't bog down in sand. Small rack, so keep the stack low.
  - 🛻 **Old Truck** (free with Dune Town): slow and rattly, but its wooden flatbed carries 10 boxes.
  - 🏎️ **Dune Buggy** ($3,500): fast, light, loves sand. Small carrier on the back, so the stack is wobbly.
  - 🚙 **4x4 Pickup** ($8,000): lifted, powerful, a 14-box bed. The best ride in the dunes.
- **Suspension:** on the 4-wheelers the wheels stay on the ground while the body, driver and cargo bed ride on springs. Lean left or right (◀ ▶ / Q E) and the truck leans with you. It also rolls out of hard corners, squats when you accelerate, dives when you brake, and bounces after kerbs, bumps and dune landings.
- They drive like the rides you know, with 4 wheels: the whole ride doesn't tip over like a bike, the front wheels steer, and the driver sits in the cab with both hands on the steering wheel. Balance still matters: your box tower sways on the bed and falls off in hard turns and bumps. Lean (◀ ▶) to keep it up. Crash hard and the driver is thrown out of the cab (ragdoll), and the boxes go flying.

## 🎟️ Battle Pass (Season 1: Snow Rush)

- Earn pass XP by playing: **+20 per delivery, +10 per star, +60 per daily mission**. Every 150 XP is a tier (20 tiers).
- Each tier has a **free** reward and a **👑 Gold** reward. The Gold Pass costs $2,500 of in-game money, bought once from the pass screen.
- Rewards: money, hats, skins and colours. The **Ski Beanie** and **Arctic** suit are pass-only, and tier 20 Gold unlocks the **🏔️ Snow Peak** map (playable when that map ships).
- Something you already own pays out half its Shop price instead.
- Open it from the **Pass** tile on the main menu or **🎟️ Pass** in the pause menu. A red number shows rewards waiting to be claimed.
- Code: `src/18b-battle-pass.js`; saved in `save.bp`.

## Scoring, combos & challenges
- **⭐ Delivery rating:** every finished order gets up to 3 stars: every box arrived (and the soup stayed in), you were speedy (30%+ of the time left), and you didn't crash while carrying it. A result card shows the stars, your pay, the tip and any combo bonus.
- **🔥 Combo:** finish good deliveries (2+ stars) back to back, each within 2½ minutes of the last, and the pay multiplier grows: ×1.15, ×1.3 … up to ×2.2. A crash or a slow / sloppy delivery breaks it. The combo pill under your name shows the time left.
- **Special orders** (after your first 3 deliveries): 🎂 fragile cake (smashes if it falls off), 🍜 hot soup (spills when your stack tilts, less pay the more you spill), 🍕 giant pizza (one huge wobbly box that catches the wind), ⭐ VIP rush (tight deadline, big pay).
- **🏆 Daily challenges:** 3 new ones every day in 📋 Tasks (e.g. three-star deliveries, combos, big air with boxes, ragdoll flights) with cash rewards.
- **🤸 Ragdoll flights:** after a crash you see how far you flew. Big wipeouts get extra slow motion, and your longest flight is saved. Your records are listed at the top of ⚙️ Settings.
- **🎨 Style:** in the 🛒 Shop, buy helmet styles, suits, and helmet, jacket and ride-paint colours for Player 1. Buy once and switch any time.
- **First time playing?** A short guided tutorial walks you through your first delivery (Skip any time). Gas starts to matter after your 2nd delivery, hunger and energy after your 4th. ⚙️ Settings → Gameplay can make them Relaxed (half as fast, you never pass out) or turn them Off.

## Life on the job
- **Walk-in pickups:** Park in a restaurant's orange ring and press **F** (P2: **H**) to get off. Walk through the door to the counter and you'll pick up boxes (up to 4, or however many your rack still fits). Walk back to your ride to load them, then press **F** to get back on. You can also carry boxes to a nearby customer on foot.
- **Home:** The orange house in Downtown, next to where you start. Inside, the bed lets you sleep (restores ⚡ energy) and the kitchen lets you cook ($4, +55 🍔) or make coffee ($2, +25 ⚡).
- **Food stalls:** There are carts with umbrellas in every district. Stop next to one and press **1 / 2 / 3** (P2: **8 / 9 / 0**) to buy a snack, a big meal, or an energy drink.
- **Hunger and energy:** Both go down over time. When you're hungry you move slower. When you're tired the screen darkens, your steering drifts, and your stack wobbles more. If either one hits zero, you pass out and ragdoll.
- **Sidewalks:** You can ride on sidewalks, lawns and lots. Hopping up a kerb jolts your stack, so use driveways when you're carrying a tall tower. Only buildings, counters, pumps, carts and fountains block you, and you can't ride through shop or home doorways.
- **Town life:** People stroll around every block's sidewalk. Ride into them and they go flying (then dust themselves off and get back up). Traffic cars sometimes pull into a gas station, fill up, and drive back out.
- **Tasks [T]:** Open 📋 Tasks to choose which orders to do. Take as many as you like, drop ones you haven't started. The button shows a red badge and pulses when new tasks arrive. "Refuel", "Grab a bite" and "Get some sleep" errands appear when you need them and finish themselves. Walking up to a counter and grabbing boxes also takes that task for you.
- **Ride sounds (all synthesised live):** the motorcycle runs through a 5-speed gearbox — revs climb in each gear and drop on every shift, with intake roar on the throttle and exhaust crackles when you lift off. The scooter has a single-cylinder thump with a CVT whine. The cargo bike has a chain whirr that pulses with each pedal stroke and freewheel ticking when you coast. Every ride has tyre and wind noise at speed. Volumes are in ⚙️ Settings.
- **Exhaust smoke:** the motorcycle and scooter puff smoke from their pipes. There's more when you hold the throttle, a thick cloud on a cold start, dark puffs with each crackle when you lift off, and the smoke drifts with gusty wind.
- **Day & night:** A full day takes 8 minutes (clock in the top bar). At night street lamps and windows light up and your headlight comes on. Sleeping at home makes the night fly by.
- **Night robberies 🚨:** At night a robber sometimes holds someone up on a sidewalk. It shows up in Tasks and as a red ❗ on the map. Take it, then run the robber over (or tackle them on foot). Get close and they run for it, so chase them down before they get away. When you stop them, the stolen 👜 bag or 👛 wallet goes flying and lands nearby. Ride or walk over it to pick it up, then bring it back to the victim (who waves you over) to earn the reward ($60, more in Suburbs / Harbor). The GPS and map show the loot (orange $) and then the victim (green ?). Crash while carrying it and you drop it.
- **Snack bag 🎒 [G]:** Buy snacks at food stalls and gas station Mini Marts (🌭 hot dog, 🥪 sandwich, 🍫 chocolate, 🥤 energy drink, ☕ iced coffee, 🍟 chips) and eat them any time, even while riding (it wobbles your stack). Holds 4, +2 per Bigger Bag upgrade in the shop. Kept in your save.
- **Settings ⚙️:** In the top bar (and on the title screen). Sound: master, engine and effects volume. Graphics: quality (Low / Medium / High), shadows, resolution, view distance and an FPS counter. Saved on the device.
- **GPS route:** The minimap draws a route along the roads to the task you've taken (like a sat-nav), with a pin at the end and the distance left. No task, no route.
- **Dashboard:** The bottom-left panel shows a speedometer, a gas gauge (E–F, flashes when low), and your hunger and energy bars.
- **Gas:** The Scooter (6 L) and Motorcycle (12 L) burn fuel. The Cargo Bike runs on pedal power but makes you hungrier. Ride in through a station's sloped driveway and stop in a yellow ring beside the pumps (two lanes, under the canopy) to refuel automatically for $1.5/L. If you run out, you slow down to walking pace, or press **R** to get towed ($20). The shop sells a Bigger Tank upgrade.

## Code layout
The game's code is in `src/`, one file per part of the game. The number in front of each name is the order they load in:

| File | What's in it |
|---|---|
| `boot.js` | Loads the libraries (Three.js, cannon-es) and then the files below, in order. **The list of files lives here.** |
| `01-core.js` | Small helpers, constants (districts, rides, upgrades), save data, daily challenges, settings, sound effects |
| `02-ride-audio.js` | Synthesised engine, chain and tyre sounds |
| `03-scene.js` | Phone detection, renderer and scene, loading the 3D models, Dune Town terrain, physics, labels |
| `04-town.js` | Town layout: lots, roads, buildings, home, gas stations, food stalls, restaurants, ramps |
| `05-meshes.js` | Ride and rider meshes, ragdoll setup, boxes |
| `06-input.js` | Keyboard, gamepad and touch controls |
| `07-player.js` | The `Player` class: riding, walking, stacking, crashing, camera, GPS arrow |
| `08-orders.js` | Fallen boxes, and orders: creating them, loading, delivering, star ratings, combos |
| `09-traffic.js` / `10-pedestrians.js` | Cars / people on the sidewalks |
| `11-robberies.js` | Night robberies, and things flying into people |
| `12-events.js` / `13-day-night.js` | Rain, wind, jams, rush and party orders / the clock, street lights, night windows |
| `14-hud.js` | On-screen panels, minimap, banners, result cards |
| `15-tasks.js` … `17-settings-menu.js` | The Tasks, Snack bag and Settings windows |
| `18-garage.js` | Shop (Rides, Style, Upgrades, Maps), Garage (owned rides + style), the Map picker, travelling between maps |
| `18b-battle-pass.js` | Battle Pass: XP from deliveries and missions, 20 tiers of free + Gold rewards, the pass screen |
| `19-game-state.js` | Started / time / slow-motion flags |
| `19b-load-stage.js` | The loading screen's 3D scene: your rider on the motorcycle with a wobbling stack, riding down a street while the town loads (tap to bump) |
| `20-startup.js` | Runs after the models load: builds the town, Solo / Co-op buttons, the tutorial |
| `21-effects.js` | Interior lights, exhaust smoke |
| `22-menu.js` | Main menu lobby (with your parked rider), records, How to play, pause menu |
| `24-online.js` | 🌐 Online: the Online window (create / join / server list), friends drawn riding in your town, the 🌐 pill with emotes and Leave |
| `23-main-loop.js` | `update()`, `render()`, the frame loop (it starts the game running, so it loads last), and the `window.__dst` debug hook |

How it fits together:
- All the files share one scope, so a function or variable from any file can be used in any other. To find where something is defined, search `src/` for `function name` or `const name`.
- Code that runs **as a file loads** (not inside a function) can only use things from files above it in the list. Code inside functions can use anything.
- Adding a file: create it in `src/`, start it with `'use strict';`, and add its name to the right list in `boot.js`.
- Settings to tweak are the `const` values at the top of each file (for example `VEHICLES`, `UPGRADES` and `DISTRICTS` in `01-core.js`, or `MIN_ORDER_GAP` in `08-orders.js`).
- Testing in the browser console: `__dst` exposes the game's state, e.g. `__dst.startEvent('rain')`, `__dst.spawnOrder()`, `__dst.step(1/60, 600)`.

## 3D models (Blender)
All models in `assets/models/` are generated by scripts — no hand editing needed. Re-run after changing a script:
```
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_models.py -- .   # rides, rider, box, car
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_town.py -- .     # buildings, restaurant, home, gas, stall, trees, props
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/build_dunes.py -- .    # Dune Town terrain (dunes.glb + dune_height.json)
```
Previews land in `tools/blender/previews/`. For a nicely lit character showcase (front, back, a townsperson and a face close-up), run `tools/blender/render_character.py` the same way (about 1 minute); `tools/blender/render_moto.py` does the same for the motorcycle and `tools/blender/render_rides.py` for the Dune Town rides. To check that no model has inside-out pieces, run `tools/blender/check_models.py` the same way. If a model file is missing, the game falls back to its built-in shapes.

## 🌐 Online with friends
Main menu → **🌐 Online**:
- **Create server:** name it, choose Public (shown in everyone's server list) or Private (join by code only), and it plays on the map you picked with the Map button. You get a 4-letter code to share.
- **Join:** pick a public server from the list, or type a friend's code. You need to own the server's map (Dune Town servers need Dune Town).
- Up to 8 players. Everyone keeps their own orders, money and progress; you see each other ride (with your helmets, suits, paint and boxes on the rack) and walk around, with name tags. Tap the 🌐 pill at the top for emotes, the player list and Leave.
- Only positions and 8 emotes are shared (no text chat), names are limited to 16 characters, and the server rate-limits every connection.

## Playing on a phone
The game picks the layout itself: phones and tablets get the on-screen controls; computers get no touch buttons and keyboard / mouse instructions (WASD, T / G / B, Esc). Force one with `?touch=1` or `?touch=0` in the URL. It is always played in landscape: on a screen that's taller than it is wide, the whole game turns sideways, so just rotate your phone.
- **Left thumb:** drag anywhere on the left side. Up = gas, down = brake, sideways = steer (also walks you around on foot).
- **Right thumb:** drag anywhere on the right side (an invisible look area) to look around; the camera eases back behind you when you let go. Buttons: ◀ ▶ lean the stack, 🛵 hop off / on, 🤸 yeet, ↺ reset / tow, 🎥 camera view (Normal / Far / Close / Top; C on a keyboard).
- **Tap** a food or bed option in the pop-up to buy / use it. The 🛒 Shop button is at the top.

Landscape plays best; on Android the game goes fullscreen and turns sideways when you press Solo.
To test on your own phone, run the game server on your PC and open `http://<your PC's IP>:8123` on a phone on the same Wi-Fi.

## App icon
The icon is rendered from the game's own models (rider, motorcycle, boxes) by `tools/icon-scene.js`: open the game, run that file in the page (browser console), call `saveIcon()` with `python tools/save_server.py` running (it writes `tools/icon-render.png`), then `python tools/export_icons.py` writes every size into `icon/` (web, iOS, Android square + round, Play Store).
