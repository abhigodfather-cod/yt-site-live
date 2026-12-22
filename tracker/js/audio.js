/**
 * NCS Music Player, Neon Canvas Spectrum Visualizer & Broadcast SFX Synthesizer
 */
const NCS_PLAYLIST = [
  { title: 'Warriyo - Mortals (feat. Laura Brehm)', src: 'https://ia800905.us.archive.org/19/items/warriyo-mortals-feat.-laura-brehm-ncs-release/Warriyo%20-%20Mortals%20%28feat.%20Laura%20Brehm%29%20%5BNCS%20Release%5D.mp3' },
  { title: 'Egzod, Maestro Chives, Neoni - Royalty', src: 'https://ia801602.us.archive.org/31/items/egzod-maestro-chives-neoni-royalty-ncs-release/Egzod%2C%20Maestro%20Chives%2C%20Neoni%20-%20Royalty%20%5BNCS%20Release%5D.mp3' },
  { title: 'Lost Sky x Chris Linton - Fearless Pt. II', src: 'https://ia800907.us.archive.org/27/items/lost-sky-fearless-pt.-ii-feat.-chris-linton-ncs-release/Lost%20Sky%20-%20Fearless%20Pt.%20II%20%28feat.%20Chris%20Linton%29%20%5BNCS%20Release%5D.mp3' },
  { title: 'Janji - Heroes Tonight (feat. Johnning)', src: 'https://ia800908.us.archive.org/11/items/janji-heroes-tonight-feat.-johnning-ncs-release/Janji%20-%20Heroes%20Tonight%20%28feat.%20Johnning%29%20%5BNCS%20Release%5D.mp3' },
  { title: 'Elektronomia - Sky High', src: 'https://ia800905.us.archive.org/3/items/elektronomia-sky-high-ncs-release/Elektronomia%20-%20Sky%20High%20%5BNCS%20Release%5D.mp3' },
  { title: 'DEAF KEV - Invincible', src: 'https://ia800907.us.archive.org/18/items/deaf-kev-invincible-ncs-release/DEAF%20KEV%20-%20Invincible%20%5BNCS%20Release%5D.mp3' }
];

class AudioEngine {
  constructor() {
    this.currentIdx = 0;
    this.isPlaying = false;
    this.isMuted = false;
    this.audio = new Audio();
    this.sfxCtx = null;
    this.synthTimer = null;
    this.duckTimer = null;
    this.baseVolume = 1.0;

    this.elTitle = document.getElementById('now-playing-title');
    this.elPlayBtn = document.getElementById('audio-play-btn');
    this.elNextBtn = document.getElementById('audio-next-btn');
    this.elMuteBtn = document.getElementById('audio-mute-btn');
    this.canvas = document.getElementById('audio-spectrum-canvas');
    this.ctx2d = this.canvas ? this.canvas.getContext('2d') : null;
    this.barHeights = new Array(28).fill(0.18);
    this.rafId = null;
    this.lastDrawTs = 0;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

    this.bindEvents();
    this.loadTrack(0);
    this.startVisualizerLoop();
  }

  bindEvents() {
    this.audio.addEventListener('ended', () => this.nextTrack());
    this.audio.addEventListener('error', () => {
      if (this.isPlaying) this.startFallbackSynth();
    });
    if (this.elPlayBtn) this.elPlayBtn.addEventListener('click', () => this.togglePlay());
    if (this.elNextBtn) this.elNextBtn.addEventListener('click', () => this.nextTrack());
    if (this.elMuteBtn) this.elMuteBtn.addEventListener('click', () => this.toggleMute());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      } else if (!document.hidden && !this.rafId) {
        this.startVisualizerLoop();
      }
    });
  }

  loadTrack(idx) {
    this.currentIdx = idx % NCS_PLAYLIST.length;
    const track = NCS_PLAYLIST[this.currentIdx];
    this.audio.src = track.src;
    if (this.elTitle) this.elTitle.textContent = track.title;
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  play() {
    this.isPlaying = true;
    this.audio.play().catch(() => this.startFallbackSynth());
    if (this.elPlayBtn) this.elPlayBtn.textContent = '⏸';
  }

  pause() {
    this.isPlaying = false;
    this.audio.pause();
    this.stopFallbackSynth();
    if (this.elPlayBtn) this.elPlayBtn.textContent = '▶';
  }

  nextTrack() {
    this.stopFallbackSynth();
    this.loadTrack(this.currentIdx + 1);
    if (this.isPlaying) this.play();
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.audio.muted = this.isMuted;
    if (this.elMuteBtn) this.elMuteBtn.textContent = this.isMuted ? '🔇' : '🔊';
  }

  duck(durationMs = 5200) {
    if (!this.audio || this.isMuted) return;
    if (this.duckTimer) clearTimeout(this.duckTimer);
    this.fadeVolumeTo(0.22, 260);
    this.duckTimer = setTimeout(() => {
      this.duckTimer = null;
      this.fadeVolumeTo(this.baseVolume, 550);
    }, Math.max(800, Number(durationMs) || 5200));
  }

  fadeVolumeTo(target, ms = 300) {
    if (!this.audio) return;
    const start = Number.isFinite(this.audio.volume) ? this.audio.volume : 1;
    const end = Math.max(0, Math.min(1, target));
    if (Math.abs(start - end) < 0.02 || ms <= 0) {
      this.audio.volume = end;
      return;
    }
    const startTs = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - startTs) / ms);
      this.audio.volume = Math.max(0, Math.min(1, start + (end - start) * p));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  startVisualizerLoop() {
    if (!this.canvas || !this.ctx2d) return;
    const draw = (ts) => {
      if (document.hidden) {
        this.rafId = null;
        return;
      }
      // Cap spectrum draw to ~30fps cleanly to keep 24/7 OBS streams light
      if (ts - this.lastDrawTs >= 34) {
        this.lastDrawTs = ts;
        this.drawSpectrumFrame(ts);
      }
      this.rafId = requestAnimationFrame(draw);
    };
    this.rafId = requestAnimationFrame(draw);
  }

  drawSpectrumFrame(ts) {
    const ctx = this.ctx2d;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = this.barHeights.length;
    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;
    const active = this.isPlaying && !this.isMuted;
    const t = ts * 0.004;

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#22d3ee');
    grad.addColorStop(0.5, '#a855f7');
    grad.addColorStop(1, '#ff2a85');
    ctx.fillStyle = grad;

    for (let i = 0; i < bars; i++) {
      let target = 0.16 + 0.08 * Math.sin(t * 0.4 + i * 0.45);
      if (active && !this.reducedMotion) {
        const wave = Math.abs(Math.sin(t * 1.45 + i * 0.55) * Math.cos(t * 0.65 - i * 0.2));
        const bassBoost = i < 7 ? 0.25 : 0;
        target = Math.min(1, 0.2 + wave * 0.72 + bassBoost * Math.abs(Math.sin(t * 1.9)));
      }
      this.barHeights[i] += (target - this.barHeights[i]) * 0.28;
      const bh = Math.max(3, this.barHeights[i] * h);
      const x = i * (barW + gap);
      const y = h - bh;
      ctx.globalAlpha = active ? 0.92 : 0.42;
      ctx.fillRect(x, y, barW, bh);
    }
    ctx.globalAlpha = 1;
  }

  getSfxContext() {
    if (!this.sfxCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.sfxCtx = new Ctx();
    }
    if (this.sfxCtx && this.sfxCtx.state === 'suspended') {
      this.sfxCtx.resume().catch(() => {});
    }
    return this.sfxCtx;
  }

  startFallbackSynth() {
    const ctx = this.getSfxContext();
    if (!ctx || this.synthTimer) return;
    const notes = [220, 261.63, 329.63, 392, 440];
    this.synthTimer = setInterval(() => {
      if (!this.isPlaying || this.isMuted) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[Math.floor(Math.random() * notes.length)], ctx.currentTime);
      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.0);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.0);
    }, 650);
  }

  stopFallbackSynth() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  playAlert(type, enabled = true) {
    if (!enabled) return;
    const ctx = this.getSfxContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (type === 'VICTORY') {
        // GTA Mission Passed triumphant harmonic chord cascade + shimmer peak
        const notes = [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx < 2 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.09);
          gain.gain.setValueAtTime(0.09, now + idx * 0.09);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.09 + 1.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.09);
          osc.stop(now + idx * 0.09 + 1.35);
        });
      } else if (type === 'NEWCOMER') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(330, now);
        osc.frequency.exponentialRampToValueAtTime(1320, now + 0.35);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
      } else if (type === 'LEADER') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.08);
          gain.gain.setValueAtTime(0.09, now + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.55);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.08);
          osc.stop(now + idx * 0.08 + 0.55);
        });
      } else {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(784, now);
        osc.frequency.setValueAtTime(1174, now + 0.1);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch (e) { /* ignore autoplay block */ }
  }
}

window.AudioEngine = AudioEngine;
