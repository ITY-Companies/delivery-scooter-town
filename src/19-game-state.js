'use strict';
// =====================================================================
//  GAME FLOW
// =====================================================================
let started = false, time = 0, slowmo = 0, slowmoLen = 1;
const menuCam = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
