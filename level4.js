/* =====================================================================
   VEILBORNE — LEVEL 4: THE HEART OPENS
   ---------------------------------------------------------------------
   The final stage is a single fight — Lyra, Echo of Void. The approach
   is a 14-second cinematic prelude. Each prior boss gets a 2.3-second
   "echo" beat, with breathing room between so the announce-toasts don't
   pile on each other (the v1 cut had echoes at 0.2-0.4s gaps and
   they were stepping on the previous toast).

       beat                     time     duration
       ──────────────────────────────────────────
       INHALE                   0.0      2.4
       ECHO · PRINCE            2.4      2.4
       ECHO · LICH              4.8      2.4
       ECHO · WARDEN            7.2      2.0
       VEIL CRACKS              9.2      2.0
       SILENCE (motes drift)   11.2      1.6
       LYRA ARRIVES            12.8      1.4
       BOSS SPAWN              14.2      —

   Roughly 14 seconds of build-up. Trust the spectacle.
   ===================================================================== */
(function () {
  'use strict';

  const tau = Math.PI * 2;
  const announce = (add, t, label, tone, ms) =>
    add(t, () => { try { showToast(label, tone || 'gold', ms || 1900); } catch (e) {} });

  function build(add) {
    /* ------------------------------------------------------------
       BEAT 1 — INHALE  (0.0–2.4s)
       The chamber inhales. A cyan pillar rises, faint rays spread,
       the air goes still. Two tone-setting toasts spaced 1.4s apart.
       ------------------------------------------------------------ */
    add(0.0, () => { try { triggerOuterPillar('#6ff5ff', 1.6); } catch (e) {} });
    add(0.2, () => { try { triggerOuterRays('#6ff5ff', 12, 1.2); } catch (e) {} });
    announce(add, 0.4, 'THE HEART OPENS', 'rose', 2100);
    announce(add, 1.6, 'I HEAR YOU AT THE THRESHOLD', 'gold', 2000);

    /* ------------------------------------------------------------
       BEAT 2 — ECHO OF THE PRINCE  (2.4–4.8s)
       Stage-1's ghost: a soft drift of light reavers materializes
       under a gold ray-burst. Honors THE PRINCE OF THE REACH.
       ------------------------------------------------------------ */
    add(2.4, () => {
      try {
        triggerOuterRays('#ffe899', 14, 1.2);
        flashScreen('power', 70);
      } catch (e) {}
    });
    announce(add, 2.7, 'THE REACH REMEMBERS', 'gold', 1700);
    for (let i = 0; i < 3; i++) {
      add(3.0 + i * 0.18, () => spawnEnemy('reaver', {
        x: W * (0.30 + 0.20 * i), y: -25 - i * 8,
        pol: POL.LIGHT, vy: 70,
      }));
    }

    /* ------------------------------------------------------------
       BEAT 3 — ECHO OF THE LICH  (4.8–7.2s)
       Stage-2's ghost: a violet flash, then dark weavers descending
       slow. Honors THE BONE LICH.
       ------------------------------------------------------------ */
    add(4.8, () => {
      try {
        triggerOuterRays('#a06bff', 14, 1.2);
        flashScreen('swap', 70);
      } catch (e) {}
    });
    announce(add, 5.1, 'THE BONE GARDEN SINGS', 'rose', 1700);
    for (let i = 0; i < 3; i++) {
      add(5.4 + i * 0.20, () => spawnEnemy('weaver', {
        x: W * (0.35 + 0.15 * i), y: -30 - i * 8,
        pol: POL.DARK, vy: 80,
      }));
    }

    /* ------------------------------------------------------------
       BEAT 4 — ECHO OF THE WARDEN  (7.2–9.2s)
       Stage-3's ghost: a stutter of cyan + violet runes, then two
       ghost-archers as if the warden's lieutenants have come to
       witness. Honors THE ECHO WARDEN.
       ------------------------------------------------------------ */
    add(7.2, () => {
      try {
        triggerOuterRunes('#bbe5ff', 12, 1.4);
        triggerOuterPillar('#a06bff', 1.0);
        flashScreen('hit', 60);
      } catch (e) {}
    });
    announce(add, 7.5, 'THE SUNLESS SEA OBEYS', 'rose', 1700);
    add(7.8, () => spawnEnemy('archer', {
      x: W * 0.22, y: -45, pol: POL.LIGHT,
      targetY: 110, maxBursts: 1,
    }));
    add(8.0, () => spawnEnemy('archer', {
      x: W * 0.78, y: -45, pol: POL.DARK,
      targetY: 110, maxBursts: 1,
    }));

    /* ------------------------------------------------------------
       BEAT 5 — THE VEIL CRACKS  (9.2–11.2s)
       Everything stacks at once. Three FX waves fire 0.3s apart so
       the screen layers (ring → rays → runes) read as a chain rather
       than mush. Then ghost-stingers rain across the field, and a
       final cleanse-burst wipes the board for Lyra.
       ------------------------------------------------------------ */
    announce(add, 9.2, '★ THE VEIL CRACKS ★', 'rose', 2400);
    add(9.4, () => {
      try {
        triggerOuterBurst('#ff2eb8', 1.8, 1.2);
        triggerOuterRays('#ff2eb8', 22, 1.4);
      } catch (e) {}
    });
    add(9.7, () => {
      try {
        triggerOuterPillar('#ff2eb8', 1.2);
        triggerOuterRunes('#ff7ad6', 14, 1.6);
      } catch (e) {}
    });
    add(10.0, () => {
      try {
        triggerOuterRays('#a06bff', 24, 1.6);
        flashScreen('hit', 220);
        shake(16, 0.6);
      } catch (e) {}
    });
    /* a fleeting cascade of ghost-stingers from every side */
    for (let i = 0; i < 8; i++) {
      add(10.0 + i * 0.10, () => spawnEnemy('stinger', {
        x: W * (0.10 + 0.80 * (i / 7)),
        y: -22 - (i % 3) * 10,
        pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
      }));
    }
    /* held-breath cleanse — wipe everything so Lyra's entrance reads */
    add(10.95, () => {
      try {
        if (Array.isArray(bullets)) {
          for (let i = 0; i < bullets.length; i++) {
            const b = bullets[i];
            if (b && !b.friendly) b.dead = true;
          }
        }
        if (Array.isArray(enemies)) {
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (e && e.alive && !e.isBoss) {
              spawnExplosion(e.x, e.y, 26, e.pol);
              e.alive = false;
            }
          }
        }
        flashScreen('power', 280);
        freezeFrame(0.20);
        SLOWMO_UNTIL = Math.max(SLOWMO_UNTIL || 0, performance.now() + 1200);
        shake(22, 1.0);
        triggerOuterBurst('#ffffff', 2.0, 1.6);
        triggerOuterRays('#ffffff', 28, 1.8);
        try { AUDIO.bossExp && AUDIO.bossExp(); } catch (e) {}
      } catch (e) {}
    });

    /* ------------------------------------------------------------
       BEAT 6 — SILENCE  (11.2–12.8s)
       The universe stops. Soft motes drift inward toward the
       throne-spot at the top of the field.
       ------------------------------------------------------------ */
    announce(add, 11.4, '...', 'gold', 1100);
    add(11.6, () => {
      try {
        for (let i = 0; i < 24; i++) {
          const a = Math.random() * tau;
          const r = 200 + Math.random() * 120;
          const sx = W / 2 + Math.cos(a) * r;
          const sy = 130 + Math.sin(a) * r * 0.5;
          particles.push({
            x: sx, y: sy,
            vx: (W / 2 - sx) * 0.6, vy: (130 - sy) * 0.6,
            life: 1.4, max: 1.4,
            r: 1.5 + Math.random() * 1.5,
            color: i % 2 === 0 ? '#bbe5ff' : '#ff7ad6',
            type: 'spark',
          });
        }
      } catch (e) {}
    });

    /* ------------------------------------------------------------
       BEAT 7 — LYRA ARRIVES  (12.8–14.2s)
       Title card, then a tearing-open burst at the throne — gold +
       cyan + rose stacked — then she warps in.
       ------------------------------------------------------------ */
    announce(add, 12.8, '★  LYRA  ·  ECHO OF VOID  ★', 'rose', 2600);
    add(13.4, () => {
      try {
        triggerOuterPillar('#ffffff', 1.8);
        triggerOuterBurst('#ff2eb8', 1.6, 1.2);
        triggerOuterRays('#6ff5ff', 24, 1.8);
        triggerOuterRunes('#a06bff', 14, 1.4);
        flashScreen('hit', 220);
        shake(18, 0.9);
        freezeFrame(0.16);
        spawnExplosion(W / 2, 130, 80, POL.DARK);
        spawnExplosion(W / 2, 130, 60, POL.LIGHT);
        // converging soul-spark ring
        for (let i = 0; i < 32; i++) {
          const a = (i / 32) * tau;
          const r = 240;
          particles.push({
            x: W / 2 + Math.cos(a) * r, y: 130 + Math.sin(a) * r,
            vx: -Math.cos(a) * 360, vy: -Math.sin(a) * 360,
            life: 0.7, max: 0.7,
            r: 2.4,
            color: i % 3 === 0 ? '#ffffff' : (i % 3 === 1 ? '#ff7ad6' : '#6ff5ff'),
            type: 'spark',
          });
        }
        try { AUDIO.bossSting && AUDIO.bossSting(); } catch (e) {}
      } catch (e) {}
    });
    /* the actual boss spawn — slightly after the tear so the title
       toast lands as she materializes. spawnBoss handles its own
       intro shake + roar + music swap. */
    add(14.2, () => spawnBoss('lyra'));
  }

  window.LEVELS = window.LEVELS || {};
  window.LEVELS[4] = build;
})();
