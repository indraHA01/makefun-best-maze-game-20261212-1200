// audio.js — every sound is synthesized with WebAudio; no audio files.
// A low tide-drone hums under soft pentatonic chimes, so the labyrinth
// sounds like a flooded temple bell tower. M toggles mute.

let ctx = null;
let master = null;
let muted = false;
let droneNodes = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startDrone();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function startDrone() {
  const g = ctx.createGain(); g.gain.value = 0.035; g.connect(master);
  for (const freq of [55, 82.4, 110.3]) {
    const o = ctx.createOscillator();
    o.type = "sine"; o.frequency.value = freq;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + freq / 4000;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain); lfoGain.connect(g.gain);
    o.connect(g); o.start(); lfo.start();
  }
  droneNodes = g;
}

function tone(freq, dur, type = "sine", vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = filterFreq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master);
  src.start();
}

export const sfx = {
  step() { noiseBurst(0.05, 0.05, 700); },
  bump() { tone(90, 0.09, "triangle", 0.1, 60); },
  ember(n) { tone(660 * Math.pow(1.122, n % 8), 0.22, "sine", 0.13); },
  key() { tone(880, 0.3, "triangle", 0.18); tone(1318, 0.42, "triangle", 0.16, null, 0.09); tone(1760, 0.5, "sine", 0.1, null, 0.18); },
  flask() { tone(392, 0.2, "sine", 0.14, 587); },
  gateOpen() { noiseBurst(0.7, 0.12, 300); tone(130, 0.8, "sawtooth", 0.05, 196); },
  gateLocked() { tone(164, 0.18, "square", 0.06); tone(155, 0.22, "square", 0.06, null, 0.12); },
  tideShift() { noiseBurst(0.5, 0.07, 500); tone(73, 0.6, "sine", 0.12, 98); },
  wraithNear() { tone(1174, 0.5, "sine", 0.045, 1108); },
  wraithCatch() { tone(880, 0.55, "sawtooth", 0.12, 220); noiseBurst(0.4, 0.14, 900); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.65, "triangle", 0.16, null, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, "triangle", 0.14, null, i * 0.17)); },
};
