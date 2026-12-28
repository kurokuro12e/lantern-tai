// ===== audio: everything synthesized, original =====
const Sound = (() => {
  let ctx = null, master = null, sfxBus = null, musicBus = null, bgmBus = null, muted = false;
  // the two battle tracks and the victory music (original score, played live with Tone.js on the game's own audio context)
  let bgm = null, bgmState = 'none', bgmSong = null, want = 'calm', bgmPaused = false;
  const BGM_LEVEL = 0.8, TONE_URL = 'https://cdn.jsdelivr.net/npm/tone@14.7.77/build/Tone.js';
  let noiseBuf = null, musicTimer = null, musicStep = 0, musicMode = 'calm', nextNoteTime = 0;
  // sound effects (original, computed in the browser): made at load, played through the effects bus
  let fx = null;
  if (HAS_DOM && window.GameSFX && (window.AudioContext || window.webkitAudioContext)) { try { window.GameSFX.prepare(); } catch (e) {} } // no sound possible, no work

  function init() {
    if (ctx || !HAS_DOM) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    bgmBus = ctx.createGain(); bgmBus.gain.value = 0.42; bgmBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (window.GameSFX) { try { fx = window.GameSFX.create(ctx, sfxBus); } catch (e) { fx = null; } }
  }
  function resume() { init(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); /* an iPhone says 'interrupted' after a call */ if (window.Tone && Tone.start) Tone.start().catch(() => {}); if (ctx) loadBgm(); }
  // load Tone.js and build the instruments once, after the first tap, while the player is still in the menus
  function loadBgm() {
    if (bgmState !== 'none' || !HAS_DOM || !window.BattleBGM) return;
    bgmState = 'loading';
    const go = async () => {
      try {
        const T = window.Tone; T.setContext(new T.Context(ctx)); try { await T.start(); } catch (e) {} if (ctx.state !== 'running') { try { await ctx.resume(); } catch (e) {} }
        bgm = window.BattleBGM.create(T, { destination: bgmBus, volume: BGM_LEVEL });
        await bgm.ready(); bgmState = 'ready'; window.__bgmReady = true; apply(true);
      } catch (e) { bgmState = 'failed'; bgm = null; apply(true); }
    };
    if (window.Tone) { go(); return; }
    const sc = document.createElement('script'); sc.src = TONE_URL; sc.async = true;
    sc.onload = go; sc.onerror = () => { bgmState = 'failed'; };
    document.head.appendChild(sc);
  }
  function apply(force) {
    if (!ctx) return;
    const live = bgmState === 'ready' && bgm;
    if (want === 'final') { // the dawn god's own track (provisional): fast, heavy, despairing
      if (live && bgmSong) { try { bgm.stop(0.4); } catch (e) {} bgmSong = null; }
      oldMusic('final'); return;
    }
    if (want === 'battle' || want === 'boss') {
      if (!live) { oldMusic(want === 'boss' ? 'boss' : 'calm'); return; }
      oldMusic('off');
      const song = want === 'boss' ? 'boss' : 'normal';
      setTimeout(() => { if ((want === 'battle' || want === 'boss') && window.Tone && Tone.Transport && Tone.Transport.state !== 'started') oldMusic(want === 'boss' ? 'boss' : 'calm'); }, 1200);
      if (song === bgmSong && !force) return;
      try {
        if (song === 'boss' && bgmSong === 'normal' && !force) bgm.toBoss(); // finish the bar, the bridge, then the boss track
        else if (song !== bgmSong || force === 'restart') bgm.start(song);
        bgmSong = song; bgm.setVolume(bgmPaused ? 0 : BGM_LEVEL);
      } catch (e) { /* keep quiet rather than break the game */ }
    } else if (want === 'win') { // the moment of victory: the fight is cut on its next beat by the fanfare, and the festival part goes on under the result screen
      if (!live) { if (!force) play('win'); oldMusic('calm'); return; } // the live music has not loaded: the short tune, then the menu music
      if (bgmSong === 'win') return;
      oldMusic('off');
      try { if (force) bgm.start('w_a'); else if (!bgmSong || bgm.toWin() === false) bgm.start('win'); bgmSong = 'win'; bgm.setVolume(bgmPaused ? 0 : BGM_LEVEL); } catch (e) { bgmSong = null; } // force: it finished loading under the result screen, too late for the fanfare
    } else {
      if (live && bgmSong) { try { bgm.stop(0.6); } catch (e) {} bgmSong = null; }
      oldMusic(want);
    }
  }
  // the battle music goes quiet while the game is paused and comes back on resume
  function pauseMusic(p) { bgmPaused = p; if (bgm && bgmState === 'ready' && bgmSong) bgm.setVolume(p ? 0 : BGM_LEVEL); if (musicBus) musicBus.gain.setTargetAtTime(p ? 0 : 0.32, ctx.currentTime, 0.05); }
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
  function play(name) { return !!(ctx && !muted && fx && fx.play(name)); }

  // --- original procedural BGM (A minor pentatonic, night-festival feel) ---
  const BASS = [45, 45, 48, 50, 43, 43, 47, 50]; // per bar roots (midi)
  const ARP = [0, 7, 12, 15, 12, 7, 3, 7];
  const LEAD_CALM = [69, -1, 72, 74, -1, 72, 69, -1, 67, -1, 69, -1, 64, -1, -1, -1];
  const LEAD_BOSS = [69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 77, 76, 74, 72, 71, 69];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const FINAL_PROG = [[40,[52,55,59]],[36,[48,52,55]],[43,[55,59,62]],[38,[50,54,57]],[40,[52,55,59]],[36,[48,52,55]],[45,[57,60,64]],[47,[59,63,66]]];
  const FINAL_MEL = [76,0,79,78,76,0,74,71,72,0,76,79,78,0,0,0,76,0,79,83,81,79,78,76,74,76,78,79,76,0,0,0,88,0,86,83,81,0,79,78,76,79,81,83,86,0,0,0,83,81,79,78,76,74,71,74,76,0,76,0,0,0,0,0];
  function scheduleFinal(step, t) {
    const bar = Math.floor(step / 16) % 8, s = step % 16, [root, notes] = FINAL_PROG[bar], at = t - ctx.currentTime;
    tone('sawtooth', mtof(notes[s % 3] + 12), mtof(notes[s % 3] + 12), 0.09, 0.045, at, musicBus); // driving string ostinato
    if (s % 2 === 0) tone('triangle', mtof(root - 12), mtof(root - 12), 0.16, 0.34, at, musicBus);
    if (s === 0) for (const n of notes) tone('sine', mtof(n + 12), mtof(n + 12), 1.1, 0.07, at, musicBus); // choir pad
    if (s % 4 === 0) { const mel = FINAL_MEL[(Math.floor(step / 16) % 16) * 4 + s / 4]; if (mel) { tone('sawtooth', mtof(mel), mtof(mel), 0.3, 0.11, at, musicBus); tone('sine', mtof(mel + 12), mtof(mel + 12), 0.4, 0.04, at, musicBus); } }
    if (s % 4 === 0 || s === 14) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.22); }
    return 60 / 190 / 4;
  }
  function scheduleNote(step, t) {
    if (musicMode === 'final') return scheduleFinal(step, t);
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
  // mode: 'calm' (menus), 'battle' (waves), 'boss', 'win' (victory and its result screen), 'off'; restart: start the battle track from its beginning
  function music(mode, restart) {
    want = mode; if (!ctx) return;
    if (restart && bgmSong && (mode === 'battle' || mode === 'boss')) { apply('restart'); return; }
    apply(false);
  }
  function oldMusic(mode) {
    if (!ctx) return;
    if (mode === 'off') { clearInterval(musicTimer); musicTimer = null; return; }
    if (mode !== musicMode) musicStep = 0;
    musicMode = mode;
    if (!musicTimer) { nextNoteTime = ctx.currentTime + 0.1; musicTimer = setInterval(musicTick, 50); }
  }
  return { init, resume, play, music, pauseMusic, setMuted, get muted() { return muted; }, get bgmState() { return bgmState; }, get bgmSong() { return bgmSong; }, _bus: () => ({ ctx, sfxBus, bgmBus, master }) };
})();
