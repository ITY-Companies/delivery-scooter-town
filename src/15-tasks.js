'use strict';
// =====================================================================
//  TASKS — players choose which deliveries (and errands) to do; the arrow only guides to taken tasks
// =====================================================================
// "Look after yourself" tasks show up when you need them and finish themselves when you're sorted.
const SERVICE = {
  fuel: { icon: '⛽', title: 'Refuel', color: 0xffd60a, desc: 'Running low on gas — fill up at a gas station',
    need: p => p.def.tank && p.fuel < p.tankCap() * 0.3, done: p => !p.def.tank || p.fuel > p.tankCap() * 0.92,
    spots: () => gasStations.filter(g => save.districts[g.di] && worldOf(g.di) === curWorld()).map(g => [g.x, g.z]) },
  food: { icon: '🍔', title: 'Grab a bite', color: 0x7ee081, desc: 'Getting hungry — eat at a food stall or cook at home',
    need: p => p.hunger < 35, done: p => p.hunger > 75,
    spots: () => [...stalls.filter(s => save.districts[s.di] && worldOf(s.di) === curWorld()).map(s => [s.x, s.z]), ...(curWorld() === 0 ? [[home.park.x, home.park.z]] : [])] },
  sleep: { icon: '💤', title: 'Get some sleep', color: 0x9b8cff, desc: 'Running out of energy — sleep in your bed at home',
    need: p => p.energy < 30, done: p => p.energy > 85, spots: () => curWorld() === 0 ? [[home.park.x, home.park.z]] : [] },
};
let tasksOpen = false, taskRenderT = 0, lastBadge = 0, taskNoteT = 0;
const seenTasks = new Set();
function takeTask(o, idx, quiet = false) {
  o.takenBy ??= new Set();
  if (o.takenBy.has(idx)) return false;
  o.takenBy.add(idx); seenTasks.add('o' + o.id);
  if (!o.started) o.waitT = Math.max(o.waitT, 150);                   // time to get there
  if (!quiet) { sfx('load'); const p = players[idx]; if (p) toast(p, `📋 Go to ${o.rest.emoji} ${o.rest.name}`, true); }
  return true;
}
function dropTask(o, idx) { o.takenBy?.delete(idx); }
// current task list: { id, mine: Set(idx), order? , svc?: key, idx? (service owner) }
function taskList() {
  const list = orders.filter(o => orderWorld(o) === curWorld() || players.some(p => [...p.stack, ...p.held].some(b => b.order === o)))
    .map(o => ({ id: 'o' + o.id, order: o, mine: o.takenBy || new Set() }));
  if (robbery && robbery.state !== 'done') list.unshift({ id: 'r' + robbery.id, rob: robbery, mine: robbery.takenBy });
  for (const p of players) for (const [k, s] of Object.entries(SERVICE)) {
    if (p.svc[k] && s.done(p)) p.svc[k] = false;                       // errand finished by itself
    if (p.svc[k] || s.need(p)) list.push({ id: `s${k}${p.idx}`, svc: k, idx: p.idx, mine: new Set(p.svc[k] ? [p.idx] : []) });
  }
  return list;
}
function toggleTasks(force) {
  if (!started) return;
  tasksOpen = force ?? !tasksOpen;
  document.getElementById('tasks').classList.toggle('hidden', !tasksOpen);
  if (tasksOpen) { if (shopOpen) toggleShop(false); if (bagOpen) toggleBag(false); renderTasks(); }
  else for (const t of taskList()) seenTasks.add(t.id);             // closing marks everything you saw as read
}
function renderTasks() {
  const list = taskList(), coop = players.length > 1, f = players[0]?.focus();
  document.getElementById('taskMoney').textContent = `💰 $${save.money}`;
  const btns = (t) => players.map((p, i) => {
    const has = t.mine.has(i), lbl = coop ? `P${i + 1} ` : '';
    if (t.svc && t.idx !== i) return '';
    const started = t.order && t.order.started && has;
    return has ? `<button class="drop" data-drop="${t.id}" data-p="${i}" ${started ? 'disabled' : ''}>${started ? `${lbl}On it 🛵` : `✖ ${lbl}Drop`}</button>`
      : `<button class="take" data-take="${t.id}" data-p="${i}">✅ ${lbl}Take</button>`;
  }).join('');
  const card = (t) => {
    const isNew = !seenTasks.has(t.id) && !t.mine.size;
    if (t.rob) {
      const R = t.rob, L = R.loot, f2 = players[0]?.focus(), ret = R.state === 'return';
      const tx = ret ? (L.carrier ? R.victim : L) : R.robber, dist = f2 ? Math.round(Math.hypot(tx.x - f2.x, tx.z - f2.z)) : 0;
      if (ret) return `<div class="tcard ${t.mine.size ? 'mine' : ''} ${isNew ? 'new' : ''}" style="border-left-color:#e07a1f">
        <div class="tt"><span>${L.kind === 'bag' ? '👜' : '👛'} Return the stolen ${L.name}</span><em>$${robReward(R)}</em></div>
        <div class="td">${L.carrier ? `${coop ? `P${L.carrier.idx + 1} has` : 'You have'} it. Bring it back to the victim · ${dist} m away.` : `The robber dropped it. Grab it · ${dist} m away, then bring it to the victim.`}</div>
        <div class="td">⏳ ${fmtTime(R.t)} left</div><div class="tbtns">${btns(t)}</div></div>`;
      return `<div class="tcard ${t.mine.size ? 'mine' : ''} ${isNew ? 'new' : ''}" style="border-left-color:#d62828">
        <div class="tt"><span>🚨 Stop the robbery!</span><em>$${robReward(R)}</em></div>
        <div class="td">Someone's ${L.name} is being stolen in ${DISTRICTS[R.district].name} · ${dist} m away. Run the robber over (or tackle them), then bring the ${L.name} back.</div>
        <div class="td">${R.state === 'flee' ? '🏃 The robber is running!' : `⏳ ${fmtTime(R.t)} left`}</div><div class="tbtns">${btns(t)}</div></div>`;
    }
    if (t.svc) {
      const s = SERVICE[t.svc];
      return `<div class="tcard ${t.mine.size ? 'mine' : ''} ${isNew ? 'new' : ''}" style="border-left-color:#${new THREE.Color(s.color).getHexString()}">
        <div class="tt"><span>${s.icon} ${s.title}${coop ? ` · P${t.idx + 1}` : ''}</span></div><div class="td">${s.desc}</div><div class="tbtns">${btns(t)}</div></div>`;
    }
    const o = t.order, dist = f ? Math.round(Math.hypot(o.rest.pickup.x - f.x, o.rest.pickup.z - f.z)) : 0;
    const carried = players.reduce((a, p) => a + [...p.stack, ...p.held].filter(b => b.order === o).length, 0);
    const status = o.started ? `⏱ ${fmtTime(o.timeLeft)} left · ${o.delivered}/${o.total} delivered${carried ? ` · 🛵 carrying ${carried}` : ''}`
      : `⏳ customer waits ${fmtTime(o.waitT)}`;
    const tag = o.party ? '🎉 Party order! ' : o.angry ? '😡 Hangry (pays double) · ' : o.kind ? `<b>${SPECIAL[o.kind].icon} ${SPECIAL[o.kind].name}:</b> ${SPECIAL[o.kind].desc}<br>` : '';
    return `<div class="tcard ${t.mine.size ? 'mine' : ''} ${isNew ? 'new' : ''}" style="border-left-color:#${new THREE.Color(o.color).getHexString()}">
      <div class="tt"><span>${o.rest.emoji} ${o.rest.name}</span><em>$${o.perBox * o.total}</em></div>
      <div class="td">${tag}📦 ${o.total} box${o.total > 1 ? 'es' : ''} · $${o.perBox}/box · ${o.camp ? `⛺ ${o.camp.name} (out in the dunes)` : `🏠 ${DISTRICTS[districtOf(o.dest.x, o.dest.z)].name}`} · ${dist} m away</div>
      <div class="td">${status}${coop && t.mine.size ? ` · taken by ${[...t.mine].map(i => 'P' + (i + 1)).join(' + ')}` : ''}</div>
      <div class="tbtns">${btns(t)}</div></div>`;
  };
  const D = ensureDaily();
  document.getElementById('taskDaily').innerHTML = D.ids.map(id => {
    const C = CHALLENGES[id], v = Math.min(D.prog[id] || 0, C.goal), done = D.done[id];
    const shown = C.unit === '$' ? `$${Math.round(v)} / $${C.goal}` : `${Math.round(v * 10) / 10}${C.unit || ''} / ${C.goal}${C.unit || ''}`;
    return `<div class="tcard chal ${done ? 'done' : ''}"><div class="tt"><span>${C.icon} ${C.text}</span><em>${done ? '✅' : '$' + C.reward}</em></div>
      <div class="cbar"><i style="width:${v / C.goal * 100}%"></i></div><div class="td">${done ? 'Done! Come back tomorrow for new ones' : shown}</div></div>`;
  }).join('');
  const anyMine = t => t.mine.size > 0;
  document.getElementById('taskMine').innerHTML = list.filter(anyMine).map(card).join('') || `<div class="empty">No tasks yet — take one below and the map will show you the way.</div>`;
  document.getElementById('taskOpen').innerHTML = list.filter(t => !anyMine(t)).map(card).join('') || `<div class="empty">Nothing new right now. New orders pop up every few seconds.</div>`;
}
document.getElementById('tasks').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'closeTasks') { toggleTasks(false); return; }
  const id = b.dataset.take || b.dataset.drop, idx = +b.dataset.p, p = players[idx]; if (!id || !p) return;
  if (id[0] === 'o') { const o = orders.find(o => 'o' + o.id === id); if (o) b.dataset.take ? takeTask(o, idx) : dropTask(o, idx); }
  else if (id[0] === 'r') { if (robbery && 'r' + robbery.id === id) { if (b.dataset.take) { robbery.takenBy.add(idx); sfx('load'); } else robbery.takenBy.delete(idx); } }
  else { const k = Object.keys(SERVICE).find(k => id.startsWith('s' + k)); if (k) { p.svc[k] = !!b.dataset.take; if (b.dataset.take) sfx('load'); } }
  seenTasks.add(id); renderTasks();
});
document.getElementById('tasks').addEventListener('click', e => { if (e.target.id === 'tasks') toggleTasks(false); });   // tap outside closes
document.getElementById('taskBtn').addEventListener('click', () => toggleTasks());
// badge = tasks you haven't looked at yet; the button pulses and you get a heads-up when one arrives
function updateTaskBadge(dt) {
  const fresh = taskList().filter(t => !t.mine.size && !seenTasks.has(t.id)).length;
  const badge = document.getElementById('taskBadge'), btn = document.getElementById('taskBtn');
  badge.textContent = fresh > 9 ? '9+' : fresh; badge.classList.toggle('hidden', !fresh); btn.classList.toggle('ping', fresh > 0);
  taskNoteT -= dt;
  if (fresh > lastBadge && taskNoteT <= 0 && !tasksOpen) {
    for (const p of players) toast(p, `📋 New task! Open Tasks${TOUCH ? '' : ' [T]'}`, true);
    taskNoteT = 8;
  }
  lastBadge = fresh;
  if (tasksOpen && (taskRenderT -= dt) <= 0) { renderTasks(); taskRenderT = 0.5; }
}
