'use strict';
// =====================================================================
//  BATTLE PASS (Season 1: Snow Rush)
//  Earn pass XP by delivering (more stars = more XP) and finishing daily missions. Every PASS_TIER_XP is a tier.
//  Each tier has a FREE reward and a GOLD reward; the Gold Pass is bought once with in-game money.
//  Rewards: money, helmet styles / skins / colours (some only here: Ski Beanie, Arctic skin) and the Snow Peak map.
//  Saved in save.bp = { xp, gold, claimed: { 'f3': true, 'g3': true }, maps: ['snow'] }.
// =====================================================================
const PASS = { season: 1, name: 'Snow Rush', icon: '❄️', goldPrice: 2500 };
const PASS_TIER_XP = 150;
const PASS_XP = { delivery: 20, perStar: 10, mission: 60 };
// reward kinds: { money } · { cos: 'hat:viking' / 'skin:ninja' / 'helmet:<colour>' ... } · { map: 'snow' }
const PASS_TIERS = [
  /*  1 */ [{ money: 100 }, { cos: `helmet:${0xc77dff}` }],
  /*  2 */ [{ cos: 'hat:party' }, { money: 300 }],
  /*  3 */ [{ money: 150 }, { cos: 'skin:clown' }],
  /*  4 */ [{ cos: `paint:${0xffd23f}` }, { cos: 'hat:beanie' }],
  /*  5 */ [{ money: 250 }, { money: 500 }],
  /*  6 */ [{ cos: 'hat:cowboy' }, { cos: 'skin:tiger' }],
  /*  7 */ [{ money: 200 }, { cos: `paint:${0x9b5de5}` }],
  /*  8 */ [{ cos: `shirt:${0x2ec4b6}` }, { cos: 'hat:viking' }],
  /*  9 */ [{ money: 300 }, { money: 750 }],
  /* 10 */ [{ cos: 'hat:chef' }, { cos: 'skin:arctic' }],
  /* 11 */ [{ money: 300 }, { cos: 'hat:astronaut' }],
  /* 12 */ [{ cos: 'skin:ninja' }, { money: 1000 }],
  /* 13 */ [{ money: 350 }, { cos: `paint:${0x6bcb77}` }],
  /* 14 */ [{ cos: `helmet:${0xf1f1f1}` }, { cos: 'skin:robot' }],
  /* 15 */ [{ money: 400 }, { cos: 'hat:crown' }],
  /* 16 */ [{ cos: 'hat:scuba' }, { money: 1500 }],
  /* 17 */ [{ money: 450 }, { cos: 'skin:neon' }],
  /* 18 */ [{ cos: `shirt:${0xffafcc}` }, { cos: 'hat:pirate' }],
  /* 19 */ [{ money: 500 }, { cos: 'skin:gold' }],
  /* 20 */ [{ money: 1000 }, { map: 'snow' }],
];
save.bp = Object.assign({ xp: 0, gold: false, claimed: {}, maps: [] }, save.bp);

const passTier = () => Math.min(PASS_TIERS.length, Math.floor(save.bp.xp / PASS_TIER_XP));
const passClaimable = () => PASS_TIERS.reduce((n, _, i) => n + (i < passTier() && !save.bp.claimed['f' + (i + 1)])
  + (i < passTier() && save.bp.gold && !save.bp.claimed['g' + (i + 1)]), 0);

// what a reward looks like on its card
function passRewardInfo(r) {
  if (r.money) return { icon: '💰', name: money$(r.money) };
  if (r.map) { const m = MAPS.find(x => x.pass === r.map); return { icon: m.icon, name: `${m.name} map` }; }
  const [slot, k] = r.cos.split(':');
  if (slot === 'hat') return { icon: HATS[k].icon, name: HATS[k].name, excl: HATS[k].pass };
  if (slot === 'skin') return { icon: SKINS[k].icon, name: `${SKINS[k].name} skin`, excl: SKINS[k].pass };
  const hex = '#' + (+k).toString(16).padStart(6, '0');
  return { icon: `<span class="bpsw" style="background:${hex}"></span>`, name: `${STYLE[slot].label} colour` };
}
// give a reward (an item you already own pays out half its Shop price instead)
function passGive(r) {
  if (r.money) { save.money += r.money; return `💰 +${money$(r.money)}`; }
  if (r.map) { if (!save.bp.maps.includes(r.map)) save.bp.maps.push(r.map); return '🏔️ Snow Peak map unlocked! It arrives in a future update'; }
  const info = passRewardInfo(r);
  if (save.cosOwned.includes(r.cos)) {
    const [slot, k] = r.cos.split(':');
    const price = slot === 'hat' ? HATS[k].price : slot === 'skin' ? SKINS[k].price : STYLE[slot].price;
    const cash = Math.max(50, Math.round((price || 200) / 2)); save.money += cash;
    return `You already had ${info.name}: +${money$(cash)} instead`;
  }
  save.cosOwned.push(r.cos);
  return `🎁 ${info.name} unlocked! Wear it in the 🏍️ Garage`;
}

// XP from playing (08-orders.js: deliveries, 01-core.js: daily missions)
function passXP(n, p = null) {
  const before = passTier();
  save.bp.xp += n;
  if (p) toast(p, `+${n} XP 🎟️`, true);
  const after = passTier();
  if (after > before) { banner(`🎟️ Battle Pass tier ${after}! Claim your reward in the pause menu`, 4.5); sfx('coin'); }
  updatePassBadge();
}

// ---------- the Battle Pass screen ----------
let passOpen = false;
function togglePass(force) {
  passOpen = force ?? !passOpen;
  document.getElementById('passPop').classList.toggle('hidden', !passOpen);
  if (passOpen) { renderPass(); muteEngines(); }
}
function renderPass() {
  const $ = id => document.getElementById(id);
  const tier = passTier(), maxed = tier >= PASS_TIERS.length;
  const into = maxed ? PASS_TIER_XP : save.bp.xp - tier * PASS_TIER_XP;
  $('passLevel').textContent = tier;
  $('passXP').textContent = maxed ? 'Max tier!' : `${into} / ${PASS_TIER_XP} XP to tier ${tier + 1}`;
  $('passBar').style.width = `${into / PASS_TIER_XP * 100}%`;
  $('passMoney').textContent = `💰 ${money$(save.money)}`;
  const poor = save.money < PASS.goldPrice;
  $('passGold').innerHTML = save.bp.gold ? '<span class="bpgoldon">👑 Gold Pass active</span>'
    : `<button class="bpbuy" data-gold="1" ${poor ? 'disabled' : ''}>👑 Get Gold Pass · ${money$(PASS.goldPrice)}</button>${poor ? `<small>need ${money$(PASS.goldPrice - save.money)} more</small>` : ''}`;
  const n = passClaimable();
  $('passClaimAll').classList.toggle('hidden', n < 2);
  $('passClaimAll').textContent = `🎁 Claim all (${n})`;
  const cell = (r, key, reached, gold) => {
    const info = passRewardInfo(r), claimed = save.bp.claimed[key];
    const locked = !reached || (gold && !save.bp.gold);
    const act = claimed ? '<em class="ok">✓</em>' : locked ? `<em>${gold && reached ? '👑' : '🔒'}</em>` : `<button data-claim="${key}">Claim</button>`;
    return `<div class="bpcell ${gold ? 'gold' : 'free'} ${claimed ? 'claimed' : locked ? 'locked' : 'ready'}">
      ${info.excl ? '<i class="bpex">Pass only</i>' : ''}<b>${info.icon}</b><span>${info.name}</span>${act}</div>`;
  };
  $('passTrack').innerHTML = PASS_TIERS.map(([f, g], i) => {
    const t = i + 1, reached = t <= tier;
    return `<div class="bptier ${reached ? 'reached' : ''} ${t === tier + 1 ? 'next' : ''}"><div class="bpnum">${t}</div>${cell(f, 'f' + t, reached, false)}${cell(g, 'g' + t, reached, true)}</div>`;
  }).join('');
  const next = $('passTrack').querySelector('.next') || $('passTrack').lastElementChild;
  next?.scrollIntoView({ block: 'nearest', inline: 'center' });
  updatePassBadge();
}
function claimPass(key) {
  if (save.bp.claimed[key]) return null;
  const gold = key[0] === 'g', t = +key.slice(1);
  if (t > passTier() || (gold && !save.bp.gold)) return null;
  save.bp.claimed[key] = true;
  return passGive(PASS_TIERS[t - 1][gold ? 1 : 0]);
}
document.getElementById('passPop').addEventListener('click', e => {
  if (e.target.id === 'passPop' || e.target.id === 'closePass') { togglePass(false); if (!started) renderMenu(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.gold && !save.bp.gold && save.money >= PASS.goldPrice) {
    save.money -= PASS.goldPrice; save.bp.gold = true; sfx('coin'); banner('👑 Gold Pass unlocked! Claim the gold rewards of every tier you reached', 4.5);
  }
  if (b.dataset.claim) { const msg = claimPass(b.dataset.claim); if (msg) { sfx('coin'); banner(msg, 3.5); } }
  if (b.id === 'passClaimAll') {
    let got = 0;
    for (let t = 1; t <= passTier(); t++) for (const k of ['f', 'g']) if (claimPass(k + t)) got++;
    if (got) { sfx('coin'); banner(`🎁 ${got} rewards claimed!`, 3.5); }
  }
  persist(); players[0]?.applyLook?.(); renderPass();
});
// the little red number on the Pass buttons = rewards waiting to be claimed
function updatePassBadge() {
  const n = passClaimable();
  for (const el of document.querySelectorAll('.passbadge')) { el.textContent = n; el.classList.toggle('hidden', !n); }
}
updatePassBadge();
