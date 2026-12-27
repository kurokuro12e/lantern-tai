// ===== audio: everything synthesized, original =====
const Sound = (() => {
  let ctx = null, master = null, sfxBus = null, musicBus = null, muted = false;
  let noiseBuf = null, musicTimer = null, musicStep = 0, musicMode = 'calm', nextNoteTime = 0;
  const last = {};

  function init() {
    if (ctx || !HAS_DOM) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }
  function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }

  function tone(type, f0, f1, dur, vol, when = 0, bus = sfxBus) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, fType, f0, f1, when = 0, q = 1) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = fType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
  }
  const SFX = {
    slash: () => { noise(0.16, 0.5, 'bandpass', 3000, 700, 0, 2); },
    heavy: () => { noise(0.25, 0.6, 'lowpass', 1800, 200); tone('sine', 140, 50, 0.25, 0.6); },
    hit: () => { noise(0.08, 0.45, 'highpass', 2500, 1200); tone('square', 220, 110, 0.06, 0.15); },
    crit: () => { tone('square', 880, 1320, 0.09, 0.15); noise(0.1, 0.5, 'highpass', 3000, 1500); },
    shoot: () => { tone('square', 900, 1500, 0.07, 0.1); },
    orb: () => { tone('sine', 660, 990, 0.12, 0.18); tone('triangle', 1320, 1980, 0.1, 0.06); },
    enemyShot: () => { tone('sawtooth', 300, 160, 0.2, 0.08); },
    heal: () => { [0, 0.07, 0.14].forEach((w, i) => tone('sine', 660 * [1, 1.25, 1.5][i], 660 * [1, 1.25, 1.5][i] * 1.01, 0.3, 0.12, w)); },
    roll: () => { noise(0.18, 0.25, 'lowpass', 900, 250); },
    warn: () => { tone('square', 520, 520, 0.08, 0.06); },
    stomp: () => { tone('sine', 90, 35, 0.5, 0.9); noise(0.4, 0.5, 'lowpass', 600, 80); },
    roar: () => { tone('sawtooth', 110, 55, 1.0, 0.25); tone('sawtooth', 116, 58, 1.0, 0.2); noise(0.9, 0.25, 'lowpass', 700, 150); },
    special: () => { [0, 0.06, 0.12, 0.18].forEach((w, i) => tone('triangle', [392, 494, 587, 784][i], [392, 494, 587, 784][i] * 2, 0.5, 0.12, w)); noise(0.5, 0.25, 'highpass', 800, 6000); },
    down: () => { tone('triangle', 440, 110, 0.6, 0.2); },
    revive: () => { [0, 0.1, 0.2].forEach((w, i) => tone('sine', [523, 659, 784][i], [523, 659, 784][i], 0.25, 0.15, w)); },
    ui: () => { tone('sine', 880, 1100, 0.06, 0.12); },
    tap: () => { tone('triangle', 740, 980, 0.05, 0.1); },
    wave: () => { [0, 0.12, 0.24].forEach((w, i) => tone('square', [392, 523, 659][i], [392, 523, 659][i], 0.18, 0.08, w)); },
    win: () => { [0, .15, .3, .45, .7].forEach((w, i) => tone('triangle', [523, 659, 784, 1047, 1047][i], [523, 659, 784, 1047, 1047][i], i === 4 ? 0.8 : 0.2, 0.15, w)); },
    lose: () => { [0, .25, .5].forEach((w, i) => tone('triangle', [392, 349, 262][i], [392, 349, 262][i] * 0.98, 0.45, 0.15, w)); },
    break: () => { noise(0.5, 0.6, 'bandpass', 4000, 400, 0, 1.5); tone('square', 660, 220, 0.4, 0.12); },
  };
  function play(name) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < 0.045) return; // avoid stacking
    last[name] = now;
    SFX[name] && SFX[name]();
  }

  // --- original procedural BGM (A minor pentatonic, night-festival feel) ---
  const BASS = [45, 45, 48, 50, 43, 43, 47, 50]; // per bar roots (midi)
  const ARP = [0, 7, 12, 15, 12, 7, 3, 7];
  const LEAD_CALM = [69, -1, 72, 74, -1, 72, 69, -1, 67, -1, 69, -1, 64, -1, -1, -1];
  const LEAD_BOSS = [69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 77, 76, 74, 72, 71, 69];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function scheduleNote(step, t) {
    const bpm = musicMode === 'boss' ? 148 : 118;
    const bar = Math.floor(step / 16) % BASS.length, s = step % 16;
    const root = BASS[bar];
    const at = t - ctx.currentTime;
    if (s % 4 === 0) tone('triangle', mtof(root), mtof(root), 0.35, 0.5, at, musicBus);
    if (musicMode === 'boss' && s % 2 === 1) tone('triangle', mtof(root + 12), mtof(root + 12), 0.12, 0.25, at, musicBus);
    tone('square', mtof(root + 24 + ARP[s % 8]), mtof(root + 24 + ARP[s % 8]), 0.09, 0.06, at, musicBus);
    const lead = (musicMode === 'boss' ? LEAD_BOSS : LEAD_CALM)[s];
    if (lead > 0 && (bar % 2 === 1 || musicMode === 'boss')) tone('sine', mtof(lead), mtof(lead), 0.25, 0.14, at, musicBus);
    // percussion
    if (s % 4 === 0) { const s0 = ctx.createOscillator(), g = ctx.createGain(); s0.frequency.setValueAtTime(120, t); s0.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s0.connect(g); g.connect(musicBus); s0.start(t); s0.stop(t + 0.2); }
    if (s % 8 === 4) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; const g = ctx.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); n.connect(f); f.connect(g); g.connect(musicBus); n.start(t); n.stop(t + 0.15); }
    if (s % 2 === 0) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ctx.createGain(); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); n.connect(f); f.connect(g); g.connect(musicBus); n.start(t); n.stop(t + 0.05); }
    return 60 / bpm / 4;
  }
  function musicTick() {
    if (!ctx) return;
    if (nextNoteTime < ctx.currentTime - 0.1) nextNoteTime = ctx.currentTime + 0.05;
    while (nextNoteTime < ctx.currentTime + 0.15) {
      const len = scheduleNote(musicStep, nextNoteTime);
      nextNoteTime += len; musicStep++;
    }
  }
  function music(mode) {
    if (!ctx) return;
    if (mode === 'off') { clearInterval(musicTimer); musicTimer = null; return; }
    if (mode !== musicMode) musicStep = 0;
    musicMode = mode;
    if (!musicTimer) { nextNoteTime = ctx.currentTime + 0.1; musicTimer = setInterval(musicTick, 50); }
  }
  return { init, resume, play, music, setMuted, get muted() { return muted; } };
})();
