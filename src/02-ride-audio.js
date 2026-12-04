'use strict';
// =====================================================================
//  RIDE SOUNDS — all synthesised live (no audio files)
//  motorcycle: multi-cylinder engine through a 5-speed gearbox (revs climb, drop on each shift), exhaust body,
//              intake roar under load and crackles/pops when you lift off at high revs
//  scooter:    single-cylinder thump with a CVT (revs jump up and hold while the belt shifts)
//  bicycle:    chain whirr that pulses with each pedal stroke, freewheel ticking while you coast
//  every ride: tyre roll on the road + wind at speed
// =====================================================================
let noiseBuf = null, clickBuf = null;
function noiseBuffer() {
  if (!noiseBuf) { const n = actx.sampleRate * 2; noiseBuf = actx.createBuffer(1, n, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
  return noiseBuf;
}
function clickBuffer() {                                                 // a tiny decaying noise burst
  if (!clickBuf) { const n = Math.floor(actx.sampleRate * 0.012); clickBuf = actx.createBuffer(1, n, actx.sampleRate); const d = clickBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.12)); }
  return clickBuf;
}
function noiseSrc() { const s = actx.createBufferSource(); s.buffer = noiseBuffer(); s.loop = true; s.start(0, Math.random() * 1.5); return s; }
function softClip(amount) {                                              // gentle tube-like saturation = engine grit
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  const w = actx.createWaveShaper(); w.curve = c; w.oversample = '2x'; return w;
}
function engineWave(kind) {                                              // harmonic recipe of each engine's firing note
  const N = 28, re = new Float32Array(N), im = new Float32Array(N);
  for (let h = 1; h < N; h++) im[h] = kind === 'moto' ? (1 / h ** 0.85) * (h % 2 ? 1 : 0.7) * (h === 2 ? 1.5 : 1) * (h === 4 ? 1.2 : 1)
    : (1 / h ** 1.05) * (h % 3 === 0 ? 1.35 : 1);
  return actx.createPeriodicWave(re, im);
}
const ENGINE_SPEC = {
  moto: { idle: 1150, red: 10500, gears: [7.5, 12.5, 17.5, 23, 31], fire: 2, cut: [380, 2800], vol: 0.12, lope: 0.2 },
  scooter: { idle: 1700, red: 8200, cvt: true, fire: 0.5, cut: [520, 2300], vol: 0.09, lope: 0.12 },
  dirt: { idle: 1600, red: 11500, gears: [6.5, 11, 16, 21, 27], fire: 1, cut: [480, 3400], vol: 0.12, lope: 0.3 },    // snappy single-cylinder
  truck: { idle: 650, red: 3800, gears: [3.5, 6.5, 9.5, 14], fire: 3, cut: [220, 1300], vol: 0.13, lope: 0.32 },       // tired old straight-six
  buggy: { idle: 1000, red: 7200, gears: [6, 10, 15, 20, 27], fire: 2, cut: [320, 2400], vol: 0.12, lope: 0.22 },    // buzzy flat-four
  pickup: { idle: 720, red: 5600, gears: [5, 9, 14, 19, 27], fire: 4, cut: [240, 1900], vol: 0.14, lope: 0.28 },    // V8 burble
};
function buildRideAudio() {
  const A = { kind: null, rpm: 1000, gear: 0, shiftT: 0, popT: 0, clickNext: 0, crankPh: 0 };
  const g = v => { const n = actx.createGain(); n.gain.value = v; return n; };
  const filt = (type, f, q = 1) => { const n = actx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  A.out = g(0); A.out.connect(engineBus);
  // engine: firing note + sub-octave -> lumpy amplitude (idle lope) -> saturation -> low-pass (throttle) -> exhaust body
  A.osc = actx.createOscillator(); A.sub = actx.createOscillator(); A.sub.type = 'sawtooth'; A.subG = g(0.35);
  A.amp = g(0.75); A.lope = actx.createOscillator(); A.lope.type = 'triangle'; A.lopeG = g(0); A.lope.connect(A.lopeG); A.lopeG.connect(A.amp.gain);
  A.shaper = softClip(2.4); A.lp = filt('lowpass', 800, 0.9);
  A.body = filt('peaking', 110, 1.2); A.body.gain.value = 7;
  A.eng = g(0);
  A.osc.connect(A.amp); A.sub.connect(A.subG); A.subG.connect(A.amp);
  A.amp.connect(A.shaper); A.shaper.connect(A.lp); A.lp.connect(A.body); A.body.connect(A.eng); A.eng.connect(A.out);
  // intake / exhaust roar, tyres, wind, bicycle chain: shaped noise
  const noiseVoice = (type, f, q) => { const s = noiseSrc(), fl = filt(type, f, q), gg = g(0); s.connect(fl); fl.connect(gg); gg.connect(A.out); return [fl, gg]; };
  [A.roarF, A.roarG] = noiseVoice('bandpass', 900, 0.8);
  [A.tyreF, A.tyreG] = noiseVoice('lowpass', 350, 0.7);
  [A.windF, A.windG] = noiseVoice('bandpass', 700, 0.5);
  [A.chainF, A.chainG] = noiseVoice('bandpass', 2600, 3);
  A.osc.start(); A.sub.start(); A.lope.start();
  return A;
}
function oneShot(A, t, rate, type, freq, vol) {                          // short burst (exhaust pop / freewheel click)
  const s = actx.createBufferSource(); s.buffer = clickBuffer(); s.playbackRate.value = rate;
  const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; const gg = actx.createGain(); gg.gain.value = vol;
  s.connect(f); f.connect(gg); gg.connect(A.out); s.start(t);
}
function updateEngine(p, dt) {
  if (!actx) return;
  const A = p.engine || (p.engine = buildRideAudio()), t = actx.currentTime, kind = p.vk, S = ENGINE_SPEC[kind];
  if (A.kind !== kind) { A.kind = kind; if (S) { A.osc.setPeriodicWave(engineWave(kind)); A.rpm = S.idle; } A.gear = 0; }
  const riding = p.state === 'ride', sp = Math.abs(p.vf || 0), thr = Math.max(0, p.thr || 0);
  const running = riding && S && !(p.def.tank && p.fuel <= 0.05);
  const onGround = p.y <= groundHeight(p.pos.x, p.pos.z).h + 0.15;
  A.out.gain.setTargetAtTime(riding ? (players.length > 1 ? 0.65 : 1) : 0, t, riding ? 0.05 : 0.35);
  // tyres on the road (silent in the air) + wind rising with speed
  A.tyreG.gain.setTargetAtTime(riding && onGround ? Math.min(sp / 18, 1) * 0.06 : 0, t, 0.08);
  A.tyreF.frequency.setTargetAtTime(220 + sp * 28, t, 0.1);
  A.windG.gain.setTargetAtTime(riding ? Math.min((sp / 28) ** 2, 1) * 0.09 : 0, t, 0.15);
  A.windF.frequency.setTargetAtTime(450 + sp * 35, t, 0.15);
  if (running) {
    let target;
    if (S.cvt) {                                                       // scooter: revs jump with the throttle and hold
      target = Math.min(S.red, S.idle + (thr > 0 ? 4300 + 1900 * Math.min(sp / 15, 1) : 1000 * Math.min(sp / 10, 1)));
    } else {                                                            // motorcycle: choose a gear, revs climb through it
      const G = S.gears; let gr = A.gear;
      while (gr < G.length - 1 && sp > G[gr] * 0.93) gr++;
      while (gr > 0 && sp < G[gr - 1] * 0.6) gr--;
      if (gr > A.gear) A.shiftT = 0.14;                                  // upshift: brief power cut + rev drop
      A.gear = gr;
      const lo = gr ? G[gr - 1] * 0.55 : 0, frac = clamp((sp - lo) / (G[gr] - lo), 0, 1);
      target = sp < 0.5 ? S.idle + thr * 3200 : S.idle + (S.red - S.idle) * (0.16 + 0.84 * frac);
    }
    A.rpm += (target - A.rpm) * (1 - Math.exp(-(target > A.rpm ? (thr > 0 ? 8 : 3) : 5) * dt));
    A.shiftT -= dt;
    const f = A.rpm / 60 * S.fire, r = clamp((A.rpm - S.idle) / (S.red - S.idle), 0, 1);
    A.osc.frequency.setTargetAtTime(f, t, 0.02); A.sub.frequency.setTargetAtTime(f * 0.5, t, 0.02);
    A.lope.frequency.setTargetAtTime(Math.max(3, f * 0.25), t, 0.05);
    A.lopeG.gain.setTargetAtTime(S.lope * (0.35 + 0.65 * clamp(1 - r * 3, 0, 1)), t, 0.05);   // lumpy at idle, smooth when revving
    const load = thr * (A.shiftT > 0 ? 0.15 : 1);
    A.lp.frequency.setTargetAtTime(S.cut[0] + (S.cut[1] - S.cut[0]) * (0.25 * r + 0.75 * load * (0.35 + 0.65 * r)), t, 0.04);
    A.eng.gain.setTargetAtTime(S.vol * (0.55 + 0.45 * load + 0.3 * r) * (A.shiftT > 0 ? 0.45 : 1), t, 0.03);
    A.roarF.frequency.setTargetAtTime(450 + r * 1500, t, 0.05);
    A.roarG.gain.setTargetAtTime(0.04 * load * (0.25 + r), t, 0.05);
    // off the throttle at high revs: exhaust crackles and the odd bang
    if ((kind === 'moto' || kind === 'dirt') && thr === 0 && r > 0.4 && sp > 4) {   // (the dirt bike crackles too)
      A.popT -= dt;
      if (A.popT <= 0) { const big = Math.random() < 0.15; p.popPuff = (p.popPuff || 0) + (big ? 3 : 1); oneShot(A, t + Math.random() * 0.02, big ? 0.35 : 0.6 + Math.random() * 0.5, 'lowpass', big ? 900 : 1900, big ? 0.9 : 0.45); A.popT = 0.05 + Math.random() * 0.22; }
    }
  } else { A.eng.gain.setTargetAtTime(0, t, 0.15); A.roarG.gain.setTargetAtTime(0, t, 0.1); }
  // bicycle: chain whirr while pedalling (pulses with each stroke), freewheel ticking while coasting
  if (kind === 'bike' && riding) {
    const pedal = thr > 0 && sp > 0.3;
    A.crankPh += (pedal ? 0.8 + sp * 0.12 : 0) * dt * Math.PI * 2;
    const stroke = 0.5 + 0.5 * Math.abs(Math.sin(A.crankPh));
    A.chainG.gain.setTargetAtTime(pedal ? 0.055 * stroke * (0.45 + Math.min(sp / 12, 1)) : 0, t, 0.03);
    A.chainF.frequency.setTargetAtTime(1700 + sp * 120, t, 0.05);
    if (!pedal && sp > 0.6 && onGround) {
      const rate = sp / 2.3 * 18;                                          // wheel turns per second × clicks per turn
      if (A.clickNext < t) A.clickNext = t;
      while (A.clickNext < t + 0.08) { oneShot(A, A.clickNext, 2.1 + Math.random() * 0.4, 'highpass', 2600, 0.28); A.clickNext += 1 / rate; }
    } else A.clickNext = 0;
  } else A.chainG.gain.setTargetAtTime(0, t, 0.05);
}
const muteEngines = () => { if (actx) for (const p of players) if (p.engine) p.engine.out.gain.setTargetAtTime(0, actx.currentTime, 0.1); };
