'use strict';
/* =====================================================================
   VEILBORNE — PLAYER FIRE FX (sound + particles, pumped up)
   ---------------------------------------------------------------------
   Overrides:
     AUDIO.shoot   — layered punch instead of one square + one triangle:
                     sharp transient + body + sub kick + air noise +
                     resonant tail. Pitch-jittered so rapid fire doesn't
                     sound robotic.
   Wraps:
     player.fire() — keeps the original (which now calls the upgraded
                     AUDIO.shoot), then adds:
                       * fanned hot sparks  (8)
                       * cool ring/halo flashes at each muzzle
                       * smoke wisps trailing below
                       * side ejected casing-style flecks
                       * white core flashes per barrel
                     Focus mode: tight laser zap variant.
                     Tide mode:  big radial shockwave + thunder layer.
   ===================================================================== */
(function () {
  function ready() {
    return !!(window.GAME_API && window.AUDIO && window.GAME_API.player);
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 400) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  whenReady(install);

  function install() {
    const API   = window.GAME_API;
    const AUDIO = window.AUDIO;

    /* ---------------- AUDIO upgrade ---------------- */
    AUDIO.shoot = upgradedShoot;
    AUDIO.shootFocusLayer = focusLayer;
    AUDIO.shootTideLayer  = tideLayer;

    /* ---------------- fire() wrap ---------------- */
    const player = API.player;
    if (player && typeof player.fire === 'function' && !player.fire.__pumped) {
      const _fire = player.fire.bind(player);
      player.fire = function () {
        _fire();
        try { addFireFX(this, API, AUDIO); } catch (e) {}
      };
      player.fire.__pumped = true;
    }

    console.log('[VEILBORNE] player fire fx pumped');
  }

  /* =====================================================================
     AUDIO — layered shoot.  `this` is AUDIO at call time so we read
     this.ctx / this.enabled / this.sfxGain / this.noiseBurst.
     ===================================================================== */
  function upgradedShoot() {
    if (!this.enabled || !this.ctx) return;
    const ctx  = this.ctx, t = ctx.currentTime;
    const dest = this.sfxGain;
    /* small per-shot pitch jitter so rapid fire feels organic */
    const j = 1 + (Math.random() - 0.5) * 0.05;

    /* 1. SHARP TRANSIENT — square 2400→700 Hz, 60 ms, high-passed
          so it sits up top and snaps without muddying the bass. */
    const o1 = ctx.createOscillator(); o1.type = 'square';
    const g1 = ctx.createGain(); g1.gain.value = 0;
    const f1 = ctx.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = 600;
    o1.connect(f1); f1.connect(g1); g1.connect(dest);
    o1.frequency.setValueAtTime(2400 * j, t);
    o1.frequency.exponentialRampToValueAtTime(700, t + 0.05);
    g1.gain.linearRampToValueAtTime(0.07, t + 0.001);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o1.start(t); o1.stop(t + 0.07);

    /* 2. BODY — triangle 480→160 Hz, 90 ms.  The "thwack" mids. */
    const o2 = ctx.createOscillator(); o2.type = 'triangle';
    const g2 = ctx.createGain(); g2.gain.value = 0;
    o2.connect(g2); g2.connect(dest);
    o2.frequency.setValueAtTime(480 * j, t);
    o2.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    g2.gain.linearRampToValueAtTime(0.05, t + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o2.start(t); o2.stop(t + 0.10);

    /* 3. SUB KICK — sine 90→48 Hz, 80 ms.  Felt more than heard. */
    const o3 = ctx.createOscillator(); o3.type = 'sine';
    const g3 = ctx.createGain(); g3.gain.value = 0;
    o3.connect(g3); g3.connect(dest);
    o3.frequency.setValueAtTime(90, t);
    o3.frequency.exponentialRampToValueAtTime(48, t + 0.07);
    g3.gain.linearRampToValueAtTime(0.10, t + 0.005);
    g3.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o3.start(t); o3.stop(t + 0.10);

    /* 4. AIR — bright filtered noise transient */
    if (typeof this.noiseBurst === 'function') {
      this.noiseBurst(0.030, 5200, 0.06);
    }

    /* 5. RESONANT TAIL — bandpass-filtered triangle ringing for 130 ms,
          gives the sound a metallic/laser afterglow. */
    const o5 = ctx.createOscillator(); o5.type = 'triangle';
    const g5 = ctx.createGain(); g5.gain.value = 0;
    const f5 = ctx.createBiquadFilter(); f5.type = 'bandpass';
    f5.frequency.value = 1300; f5.Q.value = 12;
    o5.connect(f5); f5.connect(g5); g5.connect(dest);
    o5.frequency.value = 1100 * j;
    g5.gain.linearRampToValueAtTime(0.025, t + 0.002);
    g5.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o5.start(t); o5.stop(t + 0.14);
  }

  /* extra layer played ON TOP of upgradedShoot when focusing — sharper,
     more tonal so the laser zap reads as a different mode. */
  function focusLayer() {
    if (!this.enabled || !this.ctx) return;
    const ctx  = this.ctx, t = ctx.currentTime;
    const dest = this.sfxGain;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const g1 = ctx.createGain(); g1.gain.value = 0;
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass';
    f1.frequency.value = 2400; f1.Q.value = 6;
    o1.connect(f1); f1.connect(g1); g1.connect(dest);
    o1.frequency.setValueAtTime(1900, t);
    o1.frequency.exponentialRampToValueAtTime(950, t + 0.06);
    g1.gain.linearRampToValueAtTime(0.05, t + 0.001);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o1.start(t); o1.stop(t + 0.09);
  }

  /* extra layer for tide/overdrive shots — deeper thunder. */
  function tideLayer() {
    if (!this.enabled || !this.ctx) return;
    const ctx  = this.ctx, t = ctx.currentTime;
    const dest = this.sfxGain;
    const o1 = ctx.createOscillator(); o1.type = 'sine';
    const g1 = ctx.createGain(); g1.gain.value = 0;
    o1.connect(g1); g1.connect(dest);
    o1.frequency.setValueAtTime(140, t);
    o1.frequency.exponentialRampToValueAtTime(58, t + 0.10);
    g1.gain.linearRampToValueAtTime(0.13, t + 0.003);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o1.start(t); o1.stop(t + 0.18);
    if (typeof this.noiseBurst === 'function') {
      this.noiseBurst(0.04, 4200, 0.10);
    }
  }

  /* =====================================================================
     PARTICLES — additive layer on top of the original 3-spark muzzle
     ===================================================================== */
  function addFireFX(player, API, AUDIO) {
    const POL = API.POL;
    const isLight = player.pol === POL.LIGHT;
    /* Use polarity hot/base colors. Ship's chosen accent (player.shipColor)
       could tint these but the polarity colors stay readable as friend/foe. */
    const cHot = isLight ? '#ffe899' : '#ff7ad6';
    const c    = isLight ? '#f5c46a' : '#ff5b8a';
    const focus = !!player.focusing;
    const tide  = player.tideTime > 0;

    const particles = API.particles;
    if (!Array.isArray(particles)) return;

    const mx = player.x;
    const my = player.y - 12;

    if (focus) {
      /* FOCUS — tighter, hotter, laser-y */
      if (typeof AUDIO.shootFocusLayer === 'function') AUDIO.shootFocusLayer();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.22;
        const sp = 90 + Math.random() * 110;
        particles.push({
          x: mx + (Math.random() - 0.5) * 4, y: my,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.10 + Math.random() * 0.10, max: 0.20,
          r: 1.4 + Math.random() * 1.6,
          color: cHot, type: 'spark',
        });
      }
      /* central white core flash */
      particles.push({
        x: mx, y: my, vx: 0, vy: 0,
        life: 0.07, max: 0.07, r: 6,
        color: '#ffffff', type: 'ring',
      });
    } else {
      /* REGULAR — layered fan-out */
      /* 1) Tight forward cone — 8 hot sparks */
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.40;
        const sp = 110 + Math.random() * 140;
        particles.push({
          x: mx + (Math.random() - 0.5) * 12,
          y: my + (Math.random() - 0.5) * 4,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.16 + Math.random() * 0.12, max: 0.28,
          r: 1.8 + Math.random() * 2.2,
          color: cHot, type: 'spark',
        });
      }
      /* 2) Wider cool sparks — 4 */
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.70;
        const sp = 60 + Math.random() * 80;
        particles.push({
          x: mx + (Math.random() - 0.5) * 14, y: my,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.18 + Math.random() * 0.15, max: 0.33,
          r: 1.2 + Math.random() * 1.4,
          color: c, type: 'spark',
        });
      }
      /* 3) White core flashes — one per muzzle, very short */
      particles.push({
        x: mx - 13, y: my, vx: 0, vy: 0,
        life: 0.06, max: 0.06, r: 4,
        color: '#ffffff', type: 'ring',
      });
      particles.push({
        x: mx + 13, y: my, vx: 0, vy: 0,
        life: 0.06, max: 0.06, r: 4,
        color: '#ffffff', type: 'ring',
      });
      /* 4) Smoke wisps trailing back below the player — 3 */
      for (let i = 0; i < 3; i++) {
        particles.push({
          x: mx + (Math.random() - 0.5) * 10, y: my + 6,
          vx: (Math.random() - 0.5) * 30,
          vy: 30 + Math.random() * 40,
          life: 0.32 + Math.random() * 0.20, max: 0.55,
          r: 2 + Math.random() * 2,
          color: '#88556644', type: 'spark',
        });
      }
      /* 5) Side casing flecks — 2 */
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        particles.push({
          x: mx + side * 12, y: my + 2,
          vx: side * (60 + Math.random() * 40),
          vy: 40 + Math.random() * 30,
          life: 0.32, max: 0.32,
          r: 1.4, color: cHot, type: 'spark',
        });
      }
    }

    if (tide) {
      /* TIDE — radial shockwave + thunder layer + 8 outward sparks */
      if (typeof AUDIO.shootTideLayer === 'function') AUDIO.shootTideLayer();
      particles.push({
        x: mx, y: my, vx: 0, vy: 0,
        life: 0.18, max: 0.18, r: 14,
        color: cHot, type: 'ring',
      });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sp = 200;
        particles.push({
          x: mx, y: my,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.20, max: 0.20, r: 2,
          color: '#ffffff', type: 'spark',
        });
      }
    }

    /* very subtle micro-shake — only every-other shot so it doesn't
       turn into a constant rumble during fast fire */
    if (Math.random() < 0.5 && typeof API.shake === 'function') {
      API.shake(tide ? 4 : 2, 0.06);
    }
  }
})();
