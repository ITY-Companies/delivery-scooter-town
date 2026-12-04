'use strict';
// =====================================================================
//  GAME FLOW
// =====================================================================
let started = false, time = 0, slowmo = 0, slowmoLen = 1;
const menuCam = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
let pauseOpen = false, howtoOpen = false;                                // pause menu / How to play (22-menu.js)
// Any menu open = the game is paused: nothing moves and you can't ride or hop.
const gamePaused = () => shopOpen || mapOpen || passOpen || tasksOpen || settingsOpen || bagOpen || pauseOpen || howtoOpen;
