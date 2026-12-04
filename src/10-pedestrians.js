'use strict';
// =====================================================================
//  PEDESTRIANS — stroll around the block on the sidewalk; ride into them and they ragdoll (then get back up)
// =====================================================================
const peds = [];
const PED_RING = 17.55, PED_CHAMFER = 2;
const pedCount = () => ({ low: 8, medium: 16, high: 26 })[settings.quality] || 16;   // graphics quality
const PED_LOOK = {
  shirt: [0xe63946, 0x457b9d, 0x2a9d8f, 0xf4a261, 0x8338ec, 0xffbe0b, 0xff70a6, 0x70d6ff, 0xffffff, 0x3a3a3a],
  hair: [0x2b1a10, 0x111111, 0xe0b45a, 0x8a3b12, 0xb8b8b8, 0x5a3825, 0xd94f30],
  pants: [0x2f4b7c, 0x3a3a3a, 0x6b4f2a, 0x9aa3ad, 0x1d3557, 0x588157],
  skin: [0xf6c08c, 0xe0a370, 0xc68642, 0x8d5524, 0xffdbac],
};
// sidewalk loop around a lot: a square with cut corners (keeps clear of the corner street lamps)
const ringPts = (() => {
  const R = PED_RING, C = R - PED_CHAMFER;
  const p = [[R, -C], [R, C], [C, R], [-C, R], [-R, C], [-R, -C], [-C, -R], [C, -R]];
  const out = []; let acc = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); out.push({ a, b, s: acc, len }); acc += len; }
  out.total = acc; return out;
})();
function ringAt(u) {
  u = ((u % ringPts.total) + ringPts.total) % ringPts.total;
  const seg = ringPts.find(sg => u >= sg.s && u <= sg.s + sg.len) || ringPts[0], t = (u - seg.s) / seg.len;
  return { x: lerp(seg.a[0], seg.b[0], t), z: lerp(seg.a[1], seg.b[1], t), dx: (seg.b[0] - seg.a[0]) / seg.len, dz: (seg.b[1] - seg.a[1]) / seg.len };
}
function makePed() {
  const skin = pick(PED_LOOK.skin);
  const look = { ped: true, shirt: pick(PED_LOOK.shirt), helmet: pick(PED_LOOK.hair),
    extra: { Pants: pick(PED_LOOK.pants), Skin: skin, Lens: skin, Bag: pick(PED_LOOK.shirt), Shoe: pick([0xffffff, 0x222222, 0x8d5524]) } };
  const w = makeWalker(look); scene.add(w.root);
  const pd = { look, w, lot: null, u: 0, dir: 1, speed: rand(1.1, 1.8), x: 0, z: 0, y: 0.3, yaw: 0, phase: rand(0, 6), rag: null, wait: 0 };
  peds.push(pd); return pd;
}
function placePed(pd, nearPlayers = true) {
  const lotsList = [...lots.values()].filter(l => save.districts[l.di]);
  let cand = lotsList;
  if (nearPlayers && players.length) {
    const f = players.map(p => p.focus());
    cand = lotsList.filter(l => f.some(q => { const d = Math.hypot(l.cx - q.x, l.cz - q.z); return d > 30 && d < 120; }));
    if (!cand.length) cand = lotsList;
  }
  pd.lot = pick(cand); pd.u = rand(0, ringPts.total); pd.dir = pick([1, -1]);
  const r = ringAt(pd.u); pd.x = pd.lot.cx + r.x; pd.z = pd.lot.cz + r.z;
}
function knockPed(pd, vx, vy, vz) {
  if (pd.rag) return;
  pd.w.root.visible = false;
  const parts = makeRiderParts(pd.look), L = riderLayout(0, 0, -0.3, -0.3), bodies = {};
  const yawQ = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), pd.yaw);
  const sizes = RAG_SIZES;
  const mass = RAG_MASS;
  for (const n of Object.keys(L)) {
    const [lp, rx] = L[n];
    const b = new CANNON.Body({ mass: mass[n], shape: n === 'head' ? new CANNON.Sphere(0.2) : new CANNON.Box(new CANNON.Vec3(...sizes[n])),
      position: yawQ.vmult(new CANNON.Vec3(...lp)).vadd(new CANNON.Vec3(pd.x, pd.y, pd.z)),
      quaternion: yawQ.mult(new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(1, 0, 0), rx)),
      linearDamping: 0.05, angularDamping: 0.2, collisionFilterGroup: G_RAG, collisionFilterMask: G_STATIC | G_BOX | G_WRECK });
    b.velocity.set(vx + rand(-1, 1), vy + rand(0, 2), vz + rand(-1, 1)); b.angularVelocity.set(rand(-6, 6), rand(-6, 6), rand(-6, 6));
    world.addBody(b); scene.add(parts[n]); trackDyn(b, parts[n]); bodies[n] = { body: b, mesh: parts[n] };
  }
  const P = (a, pa, b, pb) => { const c = new CANNON.PointToPointConstraint(bodies[a].body, new CANNON.Vec3(...pa), bodies[b].body, new CANNON.Vec3(...pb)); world.addConstraint(c); return c; };
  const cons = [P('torso', [0, 0.3, 0], 'head', [0, -0.2, 0]), P('torso', [0.31, 0.24, 0], 'armL', [0, UPPER / 2, 0]), P('torso', [-0.31, 0.24, 0], 'armR', [0, UPPER / 2, 0]),
    elbowJoint(bodies, 'armL', 'foreL'), elbowJoint(bodies, 'armR', 'foreR'),
    P('torso', [0.12, -0.3, 0], 'legL', [0, 0.32, 0]), P('torso', [-0.12, -0.3, 0], 'legR', [0, 0.32, 0])];
  pd.rag = { bodies, cons, t: 0 };
  sfx('boing');
}
function standUpPed(pd) {
  const R = pd.rag; pd.rag = null;
  R.cons.forEach(c => world.removeConstraint(c));
  for (const { body, mesh: m } of Object.values(R.bodies)) { untrackDyn(body); m.removeFromParent(); }
  // back onto the nearest bit of sidewalk loop of whichever lot they landed by
  const tb = R.bodies.torso.body.position, lot = lotAt(tb.x, tb.z) || pd.lot;
  pd.lot = lot; let best = 0, bd = Infinity;
  for (let u = 0; u < ringPts.total; u += 1) { const r = ringAt(u), d = d2(lot.cx + r.x, lot.cz + r.z, tb.x, tb.z); if (d < bd) { bd = d; best = u; } }
  pd.u = best; const r = ringAt(best); pd.x = lot.cx + r.x; pd.z = lot.cz + r.z; pd.wait = 0.6;
  pd.w.root.visible = true;
}
const pedHits = ['🎳 STRIKE!', 'Sorry!!', 'Excuse me!', 'Watch it!', 'Oof!', 'Pedestrian pinball!'];
