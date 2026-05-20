'use strict';
/* =====================================================================
   VEILBORNE — boss polish.

   Two jobs:

   1. SPECTACLE — every boss gets a continuous aura (drifting motes,
      rotating dashed rune-rings, a charge halo that brightens as HP
      drops). Phase transitions get an extra cinematic layer:
      multi-shockwave rings, a 36-spark soul-fan, stacked outer FX,
      hard shake + flash. Each kind also gets a kind-specific accent.

   2. HP — base boss HP gets bumped roughly 60–80% to keep the fights
      from melting under the new arsenal powerups (solar lance, void
      prism, storm caller, missile swarm, etc.). This stacks
      multiplicatively with ascension scaling.

   Hooks: window.spawnBoss, window.bossPhaseTransition, window.drawBullets.
   ===================================================================== */

(function () {
  function ready() {
    return !!(window.GAME_API &&
              typeof window.spawnBoss === 'function' &&
              typeof window.bossPhaseTransition === 'function' &&
              typeof window.drawBullets === 'function');
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 600) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  whenReady(install);

  function install() {
    const API   = window.GAME_API;
    const AUDIO = window.AUDIO;
    const TAU   = Math.PI * 2;
    const rand  = (a, b) => a + Math.random() * (b - a);

    function pickColor(pol, hot) {
      const cyan = hot ? '#bbf6ff' : '#00e5ff';
      const rose = hot ? '#ff7ad6' : '#ff2eb8';
      return pol === API.POL.LIGHT ? cyan : rose;
    }

    /* ==========================================================
       1. BASE HP MULTIPLIERS
       Base — applied once at spawn, BEFORE ascension scaling.
       ========================================================== */
    const BOSS_HP_MUL = {
      prince: 1.75,
      lich:   1.80,
      warden: 1.65,
      lyra:   1.60,
    };

    if (typeof window.spawnBoss === 'function' && !window.spawnBoss.__polishWrapped) {
      const _spawnBoss = window.spawnBoss;
      window.spawnBoss = function (kind) {
        const b = _spawnBoss(kind);
        if (!b) return b;
        const mul = BOSS_HP_MUL[kind] || 1.5;
        b.hp     = b.hp    * mul;
        b.maxHp  = b.maxHp * mul;
        return b;
      };
      window.spawnBoss.__polishWrapped = true;
    }

    /* ==========================================================
       2. PHASE TRANSITION CINEMATIC
       Layers extra rings + soul-fan + outer FX on top of the
       original transition. Always safe to chain — if the inline
       transition crashes for any reason, our additions still fire.
       ========================================================== */
    if (typeof window.bossPhaseTransition === 'function' && !window.bossPhaseTransition.__polishWrapped) {
      const _bpt = window.bossPhaseTransition;
      window.bossPhaseTransition = function (phase) {
        let r;
        try { r = _bpt(phase); } catch (e) { console.error('[VEILBORNE] inline phase transition error:', e); }

        const b = API.GAME && API.GAME.bossActive;
        if (!b) return r;
        const cHot = pickColor(b.pol, true);

        /* multi-ring shockwaves stacked at the boss center */
        if (Array.isArray(API.particles)) {
          for (let i = 0; i < 4; i++) {
            API.particles.push({
              x: b.x, y: b.y, vx: 0, vy: 0,
              life: 0.55 + i * 0.18, max: 0.55 + i * 0.18,
              r: 26 + i * 22,
              color: i % 2 === 0 ? '#ffffff' : cHot,
              type: 'ring',
            });
          }
          /* radial soul-fan — 36 sparks fanning out */
          for (let i = 0; i < 36; i++) {
            const a = (i / 36) * TAU + rand(-0.08, 0.08);
            const sp = rand(180, 340);
            API.particles.push({
              x: b.x, y: b.y,
              vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
              life: rand(0.55, 0.95), max: 0.95,
              r: rand(2, 4),
              color: i % 4 === 0 ? '#ffffff' : cHot,
              type: 'spark',
            });
          }
          /* a slow outer ring that lingers */
          API.particles.push({
            x: b.x, y: b.y, vx: 0, vy: 0,
            life: 1.2, max: 1.2, r: 18, color: '#ff7ad6', type: 'ring',
          });
        }

        try {
          API.triggerOuterRays('#ff2eb8', 22, 1.4);
          API.triggerOuterPillar('#a06bff', 1.2);
          API.triggerOuterRunes('#ff7ad6', 14, 1.4);
          API.flashScreen('hit', 220);
          API.shake(20, 0.85);
          if (typeof window.freezeFrame === 'function') window.freezeFrame(0.10);
          // SLOWMO_UNTIL is a top-level `let` in the inline script — it's
          // in the global lexical env (not on window), so we read/write
          // it by bare name.
          try { SLOWMO_UNTIL = Math.max(SLOWMO_UNTIL || 0, performance.now() + 700); }
          catch (e) { /* binding not yet defined — skip slowmo bump */ }
        } catch (e) {}

        /* kind-specific accent */
        kindAccent(b);

        return r;
      };
      window.bossPhaseTransition.__polishWrapped = true;
    }

    function kindAccent(b) {
      if (!b) return;
      try {
        if (b.kind === 'prince') {
          // gold streaks rising from below the boss
          for (let i = 0; i < 16; i++) {
            const x = b.x + rand(-b.drawR * 1.4, b.drawR * 1.4);
            API.particles.push({
              x, y: API.H + 10,
              vx: rand(-30, 30), vy: -rand(380, 560),
              life: 0.7, max: 0.7, r: rand(1.5, 3),
              color: i % 2 === 0 ? '#ffe899' : '#ffffff',
              type: 'spark',
            });
          }
        } else if (b.kind === 'lich') {
          // ring of bone-white sigils crawling outward
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * TAU;
            const r = b.drawR * 1.6;
            API.particles.push({
              x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r,
              vx: Math.cos(a) * 60, vy: Math.sin(a) * 60,
              life: 1.0, max: 1.0, r: 2.4,
              color: i % 3 === 0 ? '#bbe5ff' : '#a06bff',
              type: 'spark',
            });
          }
        } else if (b.kind === 'warden') {
          // gravity-tear rings, three of them, expanding fast
          for (let r = 0; r < 3; r++) {
            API.particles.push({
              x: b.x, y: b.y, vx: 0, vy: 0,
              life: 0.7 + r * 0.10, max: 0.7 + r * 0.10,
              r: 40 + r * 30,
              color: '#9bf2d6',
              type: 'ring',
            });
          }
        } else {
          // lyra — dual-pol sparkstorm
          for (let i = 0; i < 28; i++) {
            const a = rand(0, TAU);
            const sp = rand(140, 320);
            API.particles.push({
              x: b.x, y: b.y,
              vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
              life: rand(0.6, 1.1), max: 1.1, r: rand(1.6, 3.6),
              color: i % 2 === 0 ? '#bbf6ff' : '#ff7ad6',
              type: 'spark',
            });
          }
        }
      } catch (e) {}
    }

    /* ==========================================================
       3. CONTINUOUS AURA — ambient particle drift around boss
       Runs on its own interval to keep the look alive between
       transitions. Density scales with hurt level.
       ========================================================== */
    setInterval(() => {
      try {
        const b = API.GAME && API.GAME.bossActive;
        if (!b || !b.alive) return;
        if (API.GAME.state !== API.STATE.PLAYING) return;
        if (!Array.isArray(API.particles)) return;
        const pct = b.hp / (b.maxHp || 1);
        const intensity = 1 - Math.max(0, Math.min(1, pct));
        const motes = 1 + Math.floor(intensity * 3);
        const cHot = pickColor(b.pol, true);
        for (let i = 0; i < motes; i++) {
          const a = Math.random() * TAU;
          const r = b.drawR * (1.5 + Math.random() * 1.6);
          API.particles.push({
            x: b.x + Math.cos(a) * r,
            y: b.y + Math.sin(a) * r,
            vx: -Math.cos(a) * 60 + (Math.random() - 0.5) * 40,
            vy: -Math.sin(a) * 60 + (Math.random() - 0.5) * 40,
            life: 0.7, max: 0.7,
            r: 1.4 + Math.random() * 1.6,
            color: Math.random() < 0.35 ? '#ffffff' : cHot,
            type: 'spark',
          });
        }
        // when very hurt (<25%), spit an extra sparkstorm puff
        if (pct < 0.25 && Math.random() < 0.2) {
          for (let k = 0; k < 6; k++) {
            const a = Math.random() * TAU;
            API.particles.push({
              x: b.x, y: b.y,
              vx: Math.cos(a) * rand(120, 220),
              vy: Math.sin(a) * rand(120, 220),
              life: 0.45, max: 0.45, r: rand(1.4, 2.6),
              color: '#ffffff', type: 'spark',
            });
          }
        }
      } catch (e) {}
    }, 90);

    /* ==========================================================
       4. CHARGE HALO — additive rings drawn each frame
       Layered on top of the existing boss render. Three concentric
       dashed rings rotate in opposite directions; brightness scales
       with hurt percentage and includes a soft pulse.
       ========================================================== */
    if (typeof window.drawBullets === 'function' && !window.drawBullets.__polishHook) {
      const _db = window.drawBullets;
      window.drawBullets = function (ctx) {
        _db(ctx);
        try { drawBossHalo(ctx); } catch (e) {}
      };
      window.drawBullets.__polishHook = true;
    }
    function drawBossHalo(ctx) {
      const b = API.GAME && API.GAME.bossActive;
      if (!b || !b.alive) return;
      const phase = b.age || 0;
      const pct = b.hp / (b.maxHp || 1);
      const intensity = 1 - Math.max(0, Math.min(1, pct));
      const cHot = pickColor(b.pol, true);
      const baseR = b.drawR * 1.5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // soft halo gradient
      const g = ctx.createRadialGradient(b.x, b.y, baseR * 0.4, b.x, b.y, baseR * 2.2);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.05 + intensity * 0.10) + ')');
      g.addColorStop(0.6, hexToRgba(cHot, 0.18 + intensity * 0.22));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x - baseR * 2.5, b.y - baseR * 2.5, baseR * 5, baseR * 5);
      // three rotating dashed rings
      for (let r = 0; r < 3; r++) {
        const rr = baseR + r * 18 + Math.sin(phase * 2 + r) * 4;
        const dir = r % 2 === 0 ? -1 : 1;
        ctx.beginPath();
        ctx.strokeStyle = hexToRgba(r === 1 ? '#ffffff' : cHot, 0.18 + intensity * 0.30);
        ctx.lineWidth = 2;
        ctx.setLineDash([16 + r * 4, 14 - r * 2]);
        ctx.lineDashOffset = phase * 60 * dir;
        ctx.arc(b.x, b.y, rr, 0, TAU);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
    function hexToRgba(hex, a) {
      // accept #rgb or #rrggbb
      let h = hex.replace('#', '');
      if (h.length === 3) h = h.split('').map(c => c + c).join('');
      const n = parseInt(h, 16);
      const r = (n >> 16) & 0xff, g = (n >> 8) & 0xff, b = n & 0xff;
      return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }

    console.log('[VEILBORNE] boss polish installed');
  }
})();
