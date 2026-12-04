'use strict';
// =====================================================================
//  SNACK BAG — buy snacks at stalls / mini marts, eat them any time (kept in your save)
// =====================================================================
let bagOpen = false;
const bagCap = () => 4 + 2 * (save.up.bag || 0);
// the snack shop a player is standing at (food stall or mini mart), if any
const shopFor = p => (p.zone && p.zone.shop && p.state !== 'ragdoll' && !(p.state === 'ride' && p.speed() > 3)) ? p.zone : null;
function eatSnack(p, id) {
  const sn = snackById(id), i = save.bag.indexOf(id); if (!sn || i < 0) return;
  if (p.state === 'ragdoll' || p.sleeping) return;
  if (sn.hunger && !sn.energy && p.hunger > 96) { toast(p, '😮‍💨 Too full to eat!', true); return; }
  save.bag.splice(i, 1); persist();
  p.hunger = Math.min(100, p.hunger + sn.hunger); p.energy = Math.min(100, p.energy + sn.energy);
  p.eatT = 0.9; sfx('eat');
  if (p.state === 'ride') p.rollV += (Math.random() < 0.5 ? -1 : 1) * (0.35 + 0.05 * p.stack.length);   // one hand on the bars!
  toast(p, `${sn.icon} Yum! ${sn.hunger ? `+${sn.hunger}🍔 ` : ''}${sn.energy ? `+${sn.energy}⚡` : ''}`, true);
}
function buySnack(p, id) {
  const sn = snackById(id); if (!sn) return;
  if (save.bag.length >= bagCap()) { toast(p, '🎒 Your bag is full!', true); return; }
  if (save.money < sn.cost) { toast(p, `💸 You need $${sn.cost}`, true); return; }
  save.money -= sn.cost; save.bag.push(id); persist(); sfx('coin');
  const b = document.getElementById('bagBtn'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}
function toggleBag(force) {
  if (!started) return;
  bagOpen = force ?? !bagOpen;
  document.getElementById('bag').classList.toggle('hidden', !bagOpen);
  if (bagOpen) { if (shopOpen) toggleShop(false); if (tasksOpen) toggleTasks(false); renderBag(); }
}
function renderBag() {
  const coop = players.length > 1, fx = sn => [sn.hunger ? `+${sn.hunger}🍔` : '', sn.energy ? `+${sn.energy}⚡` : ''].filter(Boolean).join(' ');
  document.getElementById('bagMoney').textContent = `💰 $${save.money}`;
  document.getElementById('bagCap').textContent = `${save.bag.length}/${bagCap()}`; updateBagButton();
  const counts = {}; for (const id of save.bag) counts[id] = (counts[id] || 0) + 1;
  document.getElementById('bagItems').innerHTML = Object.entries(counts).map(([id, n]) => {
    const sn = snackById(id);
    const btns = players.map((p, i) => `<button class="eat" data-eat="${id}" data-p="${i}" ${p.state === 'ragdoll' || p.sleeping ? 'disabled' : ''}>Eat${coop ? ` P${i + 1}` : ''}</button>`).join('');
    return `<div class="scard"><div class="si">${sn.icon}</div><div class="sb"><div class="sn">${sn.name}<b>×${n}</b></div><div class="sd">${fx(sn)}</div></div><div class="sbtns">${btns}</div></div>`;
  }).join('') || `<div class="empty">Your bag is empty.</div>`;
  // shop section: whoever is standing at a stall / mini mart can buy
  const buyer = players.find(p => shopFor(p)), z = buyer && shopFor(buyer);
  document.getElementById('bagShopTitle').textContent = z ? `Shop · ${z.title}` : 'Shop';
  document.getElementById('bagShop').innerHTML = z ? z.shop.map(id => {
    const sn = snackById(id), full = save.bag.length >= bagCap(), poor = save.money < sn.cost;
    return `<div class="scard"><div class="si">${sn.icon}</div><div class="sb"><div class="sn">${sn.name}</div><div class="sd">${fx(sn)} · <b style="color:#2b9348">$${sn.cost}</b></div></div>
      <div class="sbtns"><button class="buy" data-buy="${id}" data-p="${buyer.idx}" ${full || poor ? 'disabled' : ''}>${full ? 'Bag full' : poor ? 'Too pricey' : 'Buy'}</button></div></div>`;
  }).join('') : `<div class="empty">Stop at a 🌭 food stall or a 🏪 gas station Mini Mart to buy snacks for your bag.</div>`;
}
document.getElementById('bag').addEventListener('click', e => {
  if (e.target.id === 'bag' || e.target.closest('#closeBag')) { toggleBag(false); return; }
  const b = e.target.closest('button'); if (!b) return;
  const p = players[+b.dataset.p]; if (!p) return;
  if (b.dataset.eat) eatSnack(p, b.dataset.eat);
  if (b.dataset.buy) buySnack(p, b.dataset.buy);
  renderBag();
});
document.getElementById('bagBtn').addEventListener('click', () => toggleBag());
function updateBagButton() { document.getElementById('bagCount').textContent = `${save.bag.length}/${bagCap()}`; }
