'use strict';
/* =====================================================================
   VEILBORNE — arsenal powerups engine.

   chaos.js declares the upgrades + assigns flags on the player. This
   module reads those flags every frame and runs the actual show:

     SOLAR LANCE     — periodic vertical sun-pillar damage
     MISSILE SWARM   — homing rocket triplets every 1.4s
     CYCLONE         — drifting violet tornado, eats bullets, grinds enemies
     HELLHOUND       — demon dog stalking + lunging at enemies
     VOID PRISM      — every 3rd shot opens a black-hole shard
     STORM CALLER    — chain lightning every 4s through up to 8 foes
     METEOR FALL     — 4 meteors crash down every 7s
     GUARDIAN ANGEL  — winged ally above player, fires beams
     CRYO ORB        — pair of orbiting frost orbs that freeze on touch
     CINDER SWARM    — 5 ember-bees that dart and zap
     SHADOW SELF     — delayed twin that mirrors movement + fire
     DEMON GATE      — kill chance to summon a charging demon
     PRISM BURST     — 16-bolt rainbow ring on every polarity-swap
     NOVA CORE       — pulsing aura detonation every 2.6s

   Hooks into the inline game by wrapping window.updateBullets and
   window.drawBullets so every effect updates and renders alongside
   the existing bullet pipeline (and inside the same shake transform).
   ===================================================================== */

(function () {
  function ready() {
    return !!(window.GAME_API && window.AUDIO &&
              typeof window.updateBullets === 'function' &&
              typeof window.drawBullets   === 'function');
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
    const within = (x1, y1, x2, y2, r) => {
      const dx = x1 - x2, dy = y1 - y2;
      return dx * dx + dy * dy < r * r;
    };

    /* ---------------- ENTITY ARRAYS ---------------- */
    const lances    = [];   // SOLAR LANCE
    const missiles  = [];   // MISSILE SWARM
    const cyclones  = [];   // CYCLONE
    const hounds    = [];   // HELLHOUND
    const voidShards= [];   // VOID PRISM
    const lightnings= [];   // STORM CALLER
    const meteors   = [];   // METEOR FALL
    const angels    = [];   // GUARDIAN ANGEL
    const cryos     = [];   // CRYO ORB
    const bees      = [];   // CINDER SWARM
    const clones    = [];   // SHADOW SELF
    const demons    = [];   // DEMON GATE
    const novas     = [];   // NOVA CORE pulses (transient ring entities)

    /* per-flag cooldowns are stored on the player so they reset cleanly
       when startGame() builds a new run.                                 */

    /* keep a player position trail for SHADOW SELF (and angels visually) */
    const POS_TRAIL_MAX = 60;
    const posTrail = [];

    /* ---------------- HELPERS ---------------- */
    function nearestEnemy(x, y, maxDist) {
      const list = API.enemies;
      if (!Array.isArray(list)) return null;
      let nearest = null, nd = (maxDist || 99999);
      nd *= nd;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e || !e.alive) continue;
        const dx = e.x - x, dy = e.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < nd) { nd = d2; nearest = e; }
      }
      // boss can also be a target
      if (API.GAME && API.GAME.bossActive && API.GAME.bossActive.alive) {
        const b = API.GAME.bossActive;
        const dx = b.x - x, dy = b.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < nd) { nd = d2; nearest = b; }
      }
      return nearest;
    }
    function damageNear(x, y, r, dmg, pol, opts) {
      opts = opts || {};
      const list = API.enemies;
      if (!Array.isArray(list)) return 0;
      let hit = 0;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e || !e.alive) continue;
        if (within(e.x, e.y, x, y, r + (e.hitR || 0))) {
          window.damageEnemy(e, dmg, pol);
          hit++;
        }
      }
      if (API.GAME && API.GAME.bossActive && API.GAME.bossActive.alive) {
        const b = API.GAME.bossActive;
        if (within(b.x, b.y, x, y, r + (b.hitR || 0))) {
          window.damageEnemy(b, dmg, pol);
          hit++;
        }
      }
      return hit;
    }
    function pushParticle(p) {
      if (Array.isArray(API.particles)) API.particles.push(p);
    }
    function pickColor(pol, hot) {
      // mirror inline pickColor without importing it
      const POL = API.POL;
      const cyan = hot ? '#bbf6ff' : '#00e5ff';
      const rose = hot ? '#ff7ad6' : '#ff2eb8';
      return pol === POL.LIGHT ? cyan : rose;
    }
    function isPlaying() {
      return API.GAME && API.STATE && API.GAME.state === API.STATE.PLAYING;
    }

    /* ===================================================
       SOLAR LANCE
       =================================================== */
    function tickSolarLance(dt, p) {
      if (!p.solarLance) return;
      p._solarT = (p._solarT || 5) - dt;
      if (p._solarT <= 0) {
        p._solarT = 5;
        lances.push({ x: p.x, t: 0, max: 0.55, pol: p.pol, dmgT: 0, dmgEvery: 0.05 });
        try { AUDIO.bossExp && AUDIO.bossExp(); } catch (e) {}
        try { API.shake(7, 0.25); } catch (e) {}
        try { API.flashScreen('power', 90); } catch (e) {}
        try { API.triggerOuterRays('#ffe899', 14, 0.9); } catch (e) {}
      }
    }
    function updateLances(dt) {
      const p = API.player;
      for (let i = lances.length - 1; i >= 0; i--) {
        const L = lances[i];
        L.t += dt;
        L.dmgT += dt;
        // follow the player's x while charging up (first 25% of life)
        if (p && p.alive && L.t < L.max * 0.25) L.x = p.x;
        // periodic damage to enemies above lance line
        if (L.dmgT >= L.dmgEvery) {
          L.dmgT = 0;
          const halfW = 22 * (1 + Math.min(1, L.t / L.max));
          const baseDmg = (p && p.baseDmg) || 4;
          const list = API.enemies || [];
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (!e || !e.alive) continue;
            if (e.y > (p ? p.y : API.H)) continue;
            if (Math.abs(e.x - L.x) < halfW + (e.hitR || 0)) {
              window.damageEnemy(e, baseDmg * 0.55, L.pol);
              if (Math.random() < 0.35) {
                pushParticle({
                  x: e.x + rand(-6, 6), y: e.y + rand(-6, 6),
                  vx: rand(-30, 30), vy: rand(-160, -40),
                  life: 0.30, max: 0.30, r: rand(1.4, 2.6),
                  color: '#ffe899', type: 'spark',
                });
              }
            }
          }
          if (API.GAME.bossActive && API.GAME.bossActive.alive) {
            const b = API.GAME.bossActive;
            if (b.y < (p ? p.y : API.H) && Math.abs(b.x - L.x) < halfW + (b.hitR || 0)) {
              window.damageEnemy(b, baseDmg * 0.85, L.pol);
            }
          }
        }
        // emit ascending sparks
        if (Math.random() < 0.6) {
          pushParticle({
            x: L.x + rand(-18, 18), y: rand(0, p ? p.y : API.H),
            vx: rand(-20, 20), vy: rand(-280, -120),
            life: 0.4, max: 0.4, r: rand(1.4, 3.0),
            color: Math.random() < 0.4 ? '#ffffff' : '#ffe899', type: 'spark',
          });
        }
        if (L.t >= L.max) lances.splice(i, 1);
      }
    }
    function drawLances(ctx) {
      if (lances.length === 0) return;
      const p = API.player;
      const py = p ? p.y : API.H;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < lances.length; i++) {
        const L = lances[i];
        const a = L.t / L.max;
        const easedAlpha = a < 0.18 ? a / 0.18 : (1 - (a - 0.18) / 0.82);
        const halfW = 22 * (1 + Math.min(1, a));
        // halo
        const grad = ctx.createLinearGradient(L.x - halfW * 4, 0, L.x + halfW * 4, 0);
        grad.addColorStop(0, 'rgba(255,232,153,0)');
        grad.addColorStop(0.5, 'rgba(255,232,153,' + (0.35 * easedAlpha) + ')');
        grad.addColorStop(1, 'rgba(255,232,153,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(L.x - halfW * 4, 0, halfW * 8, py);
        // inner
        const grad2 = ctx.createLinearGradient(L.x - halfW, 0, L.x + halfW, 0);
        grad2.addColorStop(0, 'rgba(255,255,255,0)');
        grad2.addColorStop(0.5, 'rgba(255,255,255,' + (0.85 * easedAlpha) + ')');
        grad2.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad2;
        ctx.fillRect(L.x - halfW, 0, halfW * 2, py);
        // core
        ctx.fillStyle = 'rgba(255,255,255,' + easedAlpha + ')';
        ctx.fillRect(L.x - 2.2, 0, 4.4, py);
        // ring at base
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,232,153,' + easedAlpha + ')';
        ctx.lineWidth = 2;
        ctx.arc(L.x, py - 6, 16 + a * 60, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ===================================================
       MISSILE SWARM
       =================================================== */
    function tickMissileSwarm(dt, p) {
      if (!p.missileSwarm) return;
      p._missT = (p._missT || 1.4) - dt;
      if (p._missT <= 0) {
        p._missT = 1.4;
        for (let i = 0; i < 3; i++) {
          const tgt = nearestEnemy(p.x, p.y - 80, 480);
          const a = -Math.PI / 2 + (i - 1) * 0.45;
          missiles.push({
            x: p.x + (i - 1) * 8,
            y: p.y - 6,
            vx: Math.cos(a) * 200,
            vy: Math.sin(a) * 200,
            target: tgt,
            life: 2.4, max: 2.4,
            pol: p.pol,
            ang: a, dead: false,
          });
        }
        try { AUDIO.shoot && AUDIO.shoot(); } catch (e) {}
      }
    }
    function updateMissiles(dt) {
      const p = API.player;
      for (let i = missiles.length - 1; i >= 0; i--) {
        const m = missiles[i];
        m.life -= dt;
        // re-target if current target is dead
        if (!m.target || !m.target.alive) {
          m.target = nearestEnemy(m.x, m.y, 600);
        }
        // homing
        if (m.target) {
          const tx = m.target.x, ty = m.target.y;
          const ang = Math.atan2(ty - m.y, tx - m.x);
          const cur = Math.atan2(m.vy, m.vx);
          let diff = ang - cur;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          const turn = Math.max(-9 * dt, Math.min(9 * dt, diff));
          const nA = cur + turn;
          const sp = Math.min(540, Math.hypot(m.vx, m.vy) + 480 * dt);
          m.vx = Math.cos(nA) * sp;
          m.vy = Math.sin(nA) * sp;
          m.ang = nA;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        // smoke trail
        if (Math.random() < 0.7) {
          pushParticle({
            x: m.x + rand(-2, 2), y: m.y + rand(-2, 2),
            vx: -m.vx * 0.05 + rand(-15, 15), vy: -m.vy * 0.05 + rand(-15, 15),
            life: 0.5, max: 0.5, r: rand(1.4, 3),
            color: Math.random() < 0.5 ? '#ffffff' : '#ff7a40', type: 'spark',
          });
        }
        // hit detection vs enemies + boss
        let exploded = false;
        const list = API.enemies || [];
        for (let j = 0; j < list.length && !exploded; j++) {
          const e = list[j];
          if (!e || !e.alive) continue;
          if (within(e.x, e.y, m.x, m.y, (e.hitR || 0) + 6)) {
            exploded = true;
            detonateMissile(m, p);
          }
        }
        if (!exploded && API.GAME.bossActive && API.GAME.bossActive.alive) {
          const b = API.GAME.bossActive;
          if (within(b.x, b.y, m.x, m.y, (b.hitR || 0) + 6)) {
            exploded = true;
            detonateMissile(m, p);
          }
        }
        if (exploded || m.life <= 0 ||
            m.x < -40 || m.x > API.W + 40 || m.y < -40 || m.y > API.H + 40) {
          missiles.splice(i, 1);
        }
      }
    }
    function detonateMissile(m, p) {
      const baseDmg = (p && p.baseDmg) || 4;
      const r = 58;
      damageNear(m.x, m.y, r, baseDmg * 2.2, m.pol);
      try { API.spawnExplosion(m.x, m.y, 36, m.pol); } catch (e) {}
      // shockwave ring
      pushParticle({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.32, max: 0.32, r: 22, color: '#ff7a40', type: 'ring' });
      try { AUDIO.explode && AUDIO.explode(); } catch (e) {}
      try { API.shake(3, 0.12); } catch (e) {}
    }
    function drawMissiles(ctx) {
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.ang + Math.PI / 2);
        // tail flame
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#ff7a40';
        ctx.beginPath();
        ctx.moveTo(-3, 6); ctx.lineTo(0, 14 + Math.random() * 4); ctx.lineTo(3, 6);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-1.4, 6); ctx.lineTo(0, 11 + Math.random() * 2); ctx.lineTo(1.4, 6);
        ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // body
        ctx.fillStyle = '#1a0a14';
        ctx.strokeStyle = '#ff5b8a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(3, -2); ctx.lineTo(3, 6); ctx.lineTo(-3, 6); ctx.lineTo(-3, -2);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // tip glow
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, -8, 1.4, 0, TAU); ctx.fill();
        // fins
        ctx.fillStyle = '#ff5b8a';
        ctx.beginPath();
        ctx.moveTo(-3, 4); ctx.lineTo(-5, 7); ctx.lineTo(-3, 7);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(3, 4); ctx.lineTo(5, 7); ctx.lineTo(3, 7);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    /* ===================================================
       CYCLONE
       =================================================== */
    function tickCyclone(dt, p) {
      if (!p.cyclone) return;
      p._cycT = (p._cycT || 0) - dt;
      if (p._cycT <= 0 && cyclones.length < 2) {
        p._cycT = 8;
        cyclones.push({
          x: rand(60, API.W - 60),
          y: rand(60, API.H * 0.55),
          vx: rand(-40, 40), vy: rand(-20, 20),
          life: 7.0, max: 7.0,
          radius: 56,
          phase: 0, dmgT: 0, pol: p.pol,
        });
        try { API.triggerOuterRunes('#a06bff', 12, 1.0); } catch (e) {}
      }
    }
    function updateCyclones(dt) {
      const p = API.player;
      for (let i = cyclones.length - 1; i >= 0; i--) {
        const c = cyclones[i];
        c.life -= dt; c.phase += dt * 8; c.dmgT += dt;
        // wander
        c.vx += rand(-30, 30) * dt;
        c.vy += rand(-30, 30) * dt;
        c.vx = Math.max(-90, Math.min(90, c.vx));
        c.vy = Math.max(-60, Math.min(60, c.vy));
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.x < c.radius)        { c.x = c.radius;        c.vx = Math.abs(c.vx); }
        if (c.x > API.W - c.radius){ c.x = API.W - c.radius; c.vx = -Math.abs(c.vx); }
        if (c.y < c.radius)        { c.y = c.radius;        c.vy = Math.abs(c.vy); }
        if (c.y > API.H * 0.7)     { c.y = API.H * 0.7;     c.vy = -Math.abs(c.vy); }
        // suck enemy bullets toward center
        const blist = API.bullets;
        if (Array.isArray(blist)) {
          for (let bi = 0; bi < blist.length; bi++) {
            const b = blist[bi];
            if (!b || b.dead || b.friendly) continue;
            const dx = c.x - b.x, dy = c.y - b.y;
            const d2 = dx * dx + dy * dy;
            const r = c.radius * 1.6;
            if (d2 < r * r) {
              const d = Math.sqrt(d2) || 1;
              const pull = 600;
              b.vx += (dx / d) * pull * dt;
              b.vy += (dy / d) * pull * dt;
              if (d < 14) b.dead = true;
            }
          }
        }
        // damage enemies inside
        if (c.dmgT >= 0.12) {
          c.dmgT = 0;
          const baseDmg = (p && p.baseDmg) || 4;
          damageNear(c.x, c.y, c.radius, baseDmg * 0.8, c.pol);
        }
        // emit swirl particles (probabilistic to keep particle count sane)
        if (Math.random() < 0.6) {
          const ang = c.phase + Math.random() * TAU;
          const rr = c.radius * (0.5 + Math.random() * 0.6);
          pushParticle({
            x: c.x + Math.cos(ang) * rr,
            y: c.y + Math.sin(ang) * rr,
            vx: -Math.sin(ang) * 80, vy: Math.cos(ang) * 80,
            life: 0.5, max: 0.5, r: rand(1.0, 2.4),
            color: Math.random() < 0.4 ? '#ffffff' : '#a06bff', type: 'spark',
          });
        }
        if (c.life <= 0) cyclones.splice(i, 1);
      }
    }
    function drawCyclones(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < cyclones.length; i++) {
        const c = cyclones[i];
        // funnel — three rings stacked vertically with rotating offsets
        for (let r = 0; r < 5; r++) {
          const yo = -c.radius * 0.9 + (r / 4) * (c.radius * 1.8);
          const rr = c.radius * (0.55 + r * 0.12);
          const phase = c.phase + r * 0.5;
          ctx.beginPath();
          for (let s = 0; s <= 24; s++) {
            const t = s / 24 * TAU;
            const wob = Math.sin(t * 3 + phase) * 4;
            const x = c.x + Math.cos(t) * (rr + wob);
            const y = c.y + yo + Math.sin(t) * (rr + wob) * 0.32;
            if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = 'rgba(160,107,255,' + (0.55 - r * 0.08) + ')';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        // core glow
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.radius * 1.2);
        g.addColorStop(0, 'rgba(255,255,255,0.55)');
        g.addColorStop(0.5, 'rgba(160,107,255,0.30)');
        g.addColorStop(1, 'rgba(160,107,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(c.x - c.radius * 1.4, c.y - c.radius * 1.4, c.radius * 2.8, c.radius * 2.8);
      }
      ctx.restore();
    }

    /* ===================================================
       HELLHOUND
       =================================================== */
    function tickHellhound(dt, p) {
      if (!p.hellhound) {
        if (hounds.length) hounds.length = 0;
        return;
      }
      if (hounds.length === 0) {
        hounds.push({
          x: p.x, y: API.H - 30,
          vx: 0, vy: 0,
          state: 'prowl', stateT: 0,
          target: null, ang: 0,
          flapPhase: 0, biteFlash: 0,
        });
      }
    }
    function updateHounds(dt) {
      const p = API.player;
      for (let i = 0; i < hounds.length; i++) {
        const h = hounds[i];
        h.stateT += dt; h.flapPhase += dt;
        if (h.biteFlash > 0) h.biteFlash = Math.max(0, h.biteFlash - dt * 4);
        if (h.state === 'prowl') {
          // pace under the player; pick a target
          const targetX = (p ? p.x : API.W / 2) + Math.sin(h.flapPhase * 1.2) * 90;
          const targetY = API.H - 38;
          h.x += (targetX - h.x) * Math.min(1, dt * 4);
          h.y += (targetY - h.y) * Math.min(1, dt * 5);
          h.ang = (targetX - h.x) > 0 ? 0 : Math.PI;
          if (h.stateT > 0.9) {
            const e = nearestEnemy(h.x, h.y, 380);
            if (e) {
              h.target = e;
              h.state = 'lunge'; h.stateT = 0;
              const ang = Math.atan2(e.y - h.y, e.x - h.x);
              const sp = 580;
              h.vx = Math.cos(ang) * sp;
              h.vy = Math.sin(ang) * sp;
            }
          }
        } else if (h.state === 'lunge') {
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          h.ang = Math.atan2(h.vy, h.vx);
          // damage anything near in flight
          const baseDmg = (p && p.baseDmg) || 4;
          const e = h.target;
          if (e && e.alive && within(e.x, e.y, h.x, h.y, (e.hitR || 12) + 16)) {
            window.damageEnemy(e, baseDmg * 3.2, p ? p.pol : API.POL.LIGHT);
            h.biteFlash = 1.0;
            try { API.shake(2, 0.08); } catch (er) {}
            h.state = 'recover'; h.stateT = 0;
            // splash bite particles
            for (let k = 0; k < 12; k++) {
              const a = rand(0, TAU);
              pushParticle({
                x: e.x, y: e.y,
                vx: Math.cos(a) * rand(140, 280), vy: Math.sin(a) * rand(140, 280),
                life: 0.5, max: 0.5, r: rand(1.4, 3.0),
                color: Math.random() < 0.4 ? '#ffffff' : '#ff5b2c', type: 'spark',
              });
            }
          }
          if (h.stateT > 0.9) { h.state = 'recover'; h.stateT = 0; }
        } else if (h.state === 'recover') {
          // drift back toward bottom
          const targetY = API.H - 38;
          h.x += (h.x < 30 ? 80 : (h.x > API.W - 30 ? -80 : 0)) * dt;
          h.y += (targetY - h.y) * Math.min(1, dt * 4);
          h.vx *= (1 - 4 * dt); h.vy *= (1 - 4 * dt);
          if (h.stateT > 0.5) { h.state = 'prowl'; h.stateT = 0; }
        }
        // ember trail
        if (Math.random() < 0.3) {
          pushParticle({
            x: h.x + rand(-8, 8), y: h.y + rand(-4, 4),
            vx: rand(-20, 20), vy: rand(-50, -10),
            life: 0.45, max: 0.45, r: rand(1.0, 2.2),
            color: Math.random() < 0.5 ? '#ff5b2c' : '#ff7a40', type: 'spark',
          });
        }
      }
    }
    function drawHounds(ctx) {
      for (let i = 0; i < hounds.length; i++) {
        const h = hounds[i];
        ctx.save();
        ctx.translate(h.x, h.y);
        const facing = Math.cos(h.ang) >= 0 ? 1 : -1;
        ctx.scale(facing, 1);
        // shadow
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 16, 3, 0, 0, TAU);
        ctx.fill();
        // body
        const bodyGrad = ctx.createLinearGradient(-14, 0, 14, 0);
        bodyGrad.addColorStop(0, '#220511');
        bodyGrad.addColorStop(0.5, '#5e0e1c');
        bodyGrad.addColorStop(1, '#220511');
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = '#ff5b2c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-14, 2);
        ctx.bezierCurveTo(-14, -8, 12, -10, 14, -2);
        ctx.lineTo(16, 4);
        ctx.bezierCurveTo(8, 8, -10, 8, -14, 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // legs
        const legPh = h.flapPhase * 5;
        for (const off of [-9, -3, 6, 11]) {
          ctx.strokeStyle = '#ff5b2c';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(off, 4);
          ctx.lineTo(off + Math.sin(legPh + off * 0.4) * 2, 12);
          ctx.stroke();
        }
        // tail
        ctx.strokeStyle = '#ff7a40';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.bezierCurveTo(-22, -6 + Math.sin(h.flapPhase * 4) * 2, -22, -10, -28, -8);
        ctx.stroke();
        // head + horns
        ctx.fillStyle = '#1a0510';
        ctx.strokeStyle = '#ff7a40';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(14, -2);
        ctx.lineTo(22, -4);
        ctx.lineTo(22, 4);
        ctx.lineTo(14, 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // horns
        ctx.beginPath();
        ctx.moveTo(16, -4); ctx.lineTo(14, -10); ctx.lineTo(18, -6);
        ctx.moveTo(20, -4); ctx.lineTo(22, -10); ctx.lineTo(24, -6);
        ctx.stroke();
        // glowing eye
        ctx.fillStyle = h.biteFlash > 0 ? '#ffffff' : '#ffe066';
        ctx.shadowColor = '#ff5b2c';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(20, 0, 1.5 + h.biteFlash * 1.5, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        // teeth (bite flash)
        if (h.biteFlash > 0) {
          ctx.fillStyle = '#ffffff';
          for (let t = 0; t < 4; t++) {
            ctx.beginPath();
            ctx.moveTo(16 + t * 1.6, 3);
            ctx.lineTo(16.7 + t * 1.6, 6);
            ctx.lineTo(17.4 + t * 1.6, 3);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    /* ===================================================
       VOID PRISM (every 3rd shot)
       Hooks player.fire to count shots.
       =================================================== */
    function tickVoidShards(dt) {
      const p = API.player;
      const baseDmg = (p && p.baseDmg) || 4;
      for (let i = voidShards.length - 1; i >= 0; i--) {
        const s = voidShards[i];
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy *= (1 - 0.6 * dt);
        s.spin += dt * 4;
        // pull enemies + bullets in
        const r = 90;
        const list = API.enemies || [];
        for (let j = 0; j < list.length; j++) {
          const e = list[j];
          if (!e || !e.alive) continue;
          const dx = s.x - e.x, dy = s.y - e.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < r * r) {
            const d = Math.sqrt(d2) || 1;
            const pull = 220;
            e.x += (dx / d) * pull * dt;
            e.y += (dy / d) * pull * dt;
          }
        }
        const blist = API.bullets;
        if (Array.isArray(blist)) {
          for (let bi = 0; bi < blist.length; bi++) {
            const b = blist[bi];
            if (!b || b.dead || b.friendly) continue;
            const dx = s.x - b.x, dy = s.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < r * r) {
              const d = Math.sqrt(d2) || 1;
              const pull = 380;
              b.vx += (dx / d) * pull * dt;
              b.vy += (dy / d) * pull * dt;
              if (d < 12) b.dead = true;
            }
          }
        }
        // detonate
        if (s.life >= s.max) {
          damageNear(s.x, s.y, 110, baseDmg * 5, s.pol);
          try { API.spawnExplosion(s.x, s.y, 70, s.pol); } catch (e) {}
          try { API.shake(8, 0.3); } catch (e) {}
          try { API.flashScreen('power', 80); } catch (e) {}
          // shockwave ring particle
          pushParticle({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.55, max: 0.55, r: 30, color: '#a06bff', type: 'ring' });
          pushParticle({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.45, max: 0.45, r: 20, color: '#ffffff', type: 'ring' });
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * TAU;
            pushParticle({
              x: s.x, y: s.y,
              vx: Math.cos(a) * rand(160, 320), vy: Math.sin(a) * rand(160, 320),
              life: 0.5, max: 0.5, r: rand(1.6, 3.2),
              color: k % 3 === 0 ? '#ffffff' : '#a06bff', type: 'spark',
            });
          }
          voidShards.splice(i, 1);
        }
      }
    }
    function drawVoidShards(ctx) {
      for (let i = 0; i < voidShards.length; i++) {
        const s = voidShards[i];
        const t = s.life / s.max;
        ctx.save();
        // outer purple swirl
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 36);
        g.addColorStop(0, 'rgba(160,107,255,0.85)');
        g.addColorStop(0.6, 'rgba(60,20,120,0.5)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(s.x - 36, s.y - 36, 72, 72);
        ctx.globalCompositeOperation = 'source-over';
        // inner black core
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8 + Math.sin(s.spin * 4) * 2, 0, TAU);
        ctx.fill();
        // spinning rim
        ctx.strokeStyle = '#a06bff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k <= 16; k++) {
          const a = (k / 16) * TAU + s.spin;
          const rr = 12 + Math.sin(a * 3) * 2;
          const x = s.x + Math.cos(a) * rr, y = s.y + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        // pulsating timer ring
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.4 + Math.sin(s.spin * 6) * 0.3) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 22 + t * 6, 0, TAU * (1 - t));
        ctx.stroke();
        ctx.restore();
      }
    }

    /* ===================================================
       STORM CALLER
       =================================================== */
    function tickStormCaller(dt, p) {
      if (!p.stormCaller) return;
      p._stormT = (p._stormT || 4) - dt;
      if (p._stormT <= 0) {
        p._stormT = 4;
        const list = (API.enemies || []).filter(e => e && e.alive);
        if (API.GAME.bossActive && API.GAME.bossActive.alive) list.push(API.GAME.bossActive);
        if (list.length === 0) { p._stormT = 0.4; return; }
        // build chain starting from nearest enemy
        const start = nearestEnemy(p.x, p.y, 9999);
        if (!start) return;
        const chain = [{ x: p.x, y: p.y - 14 }];
        let prev = start;
        chain.push({ x: prev.x, y: prev.y, hit: prev });
        // identity-based visited set — falls back to the entity reference
        // when e.id is missing or duplicated.
        const visited = new Set([prev]);
        for (let k = 0; k < 7; k++) {
          let next = null, nd = 180 * 180;
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (visited.has(e) || !e.alive) continue;
            const dx = e.x - prev.x, dy = e.y - prev.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < nd) { nd = d2; next = e; }
          }
          if (!next) break;
          visited.add(next);
          chain.push({ x: next.x, y: next.y, hit: next });
          prev = next;
        }
        // damage every chained enemy
        const baseDmg = (p && p.baseDmg) || 4;
        for (let k = 1; k < chain.length; k++) {
          const e = chain[k].hit;
          if (e && e.alive) window.damageEnemy(e, baseDmg * 2.4, p.pol);
        }
        lightnings.push({ chain, t: 0, max: 0.45, pol: p.pol });
        try { AUDIO.bigHitImpact && AUDIO.bigHitImpact(); } catch (e) {}
        try { API.shake(4, 0.18); } catch (e) {}
        try { API.flashScreen('power', 50); } catch (e) {}
      }
    }
    function updateLightnings(dt) {
      for (let i = lightnings.length - 1; i >= 0; i--) {
        const L = lightnings[i];
        L.t += dt;
        if (L.t >= L.max) lightnings.splice(i, 1);
      }
    }
    function drawLightnings(ctx) {
      for (let i = 0; i < lightnings.length; i++) {
        const L = lightnings[i];
        const a = 1 - (L.t / L.max);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let layer = 0; layer < 3; layer++) {
          ctx.strokeStyle = layer === 0 ? 'rgba(220,240,255,' + a + ')'
                          : layer === 1 ? 'rgba(180,210,255,' + (a * 0.7) + ')'
                          : 'rgba(255,255,255,' + (a * 1.0) + ')';
          ctx.lineWidth = layer === 2 ? 1.2 : (layer === 0 ? 6 : 3);
          ctx.beginPath();
          for (let k = 0; k < L.chain.length - 1; k++) {
            const a0 = L.chain[k], b0 = L.chain[k + 1];
            const dx = b0.x - a0.x, dy = b0.y - a0.y;
            const dist = Math.hypot(dx, dy) || 1;
            const segs = Math.max(3, Math.floor(dist / 16));
            ctx.moveTo(a0.x, a0.y);
            for (let s = 1; s <= segs; s++) {
              const t = s / segs;
              const jitter = (s === segs) ? 0 : (Math.random() - 0.5) * 14;
              const nx = -dy / dist, ny = dx / dist;
              const x = a0.x + dx * t + nx * jitter;
              const y = a0.y + dy * t + ny * jitter;
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        }
        // node sparks at each chain point
        for (let k = 1; k < L.chain.length; k++) {
          const n = L.chain[k];
          ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
          ctx.beginPath();
          ctx.arc(n.x, n.y, 5 * a, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    /* ===================================================
       METEOR FALL
       =================================================== */
    function tickMeteorFall(dt, p) {
      if (!p.meteorFall) return;
      p._metT = (p._metT || 7) - dt;
      if (p._metT <= 0) {
        p._metT = 7;
        for (let i = 0; i < 4; i++) {
          setTimeout(() => {
            if (!isPlaying()) return;
            const tx = rand(40, API.W - 40);
            const ty = rand(API.H * 0.25, API.H * 0.65);
            meteors.push({
              x: tx + rand(-30, 30) - 220,
              y: -40 + rand(-30, 30),
              tx, ty,
              vx: 0, vy: 0,
              t: 0, life: 1.4, max: 1.4,
              pol: p.pol,
            });
            // compute velocity to land at (tx, ty) in life seconds
            const last = meteors[meteors.length - 1];
            last.vx = (tx - last.x) / last.life;
            last.vy = (ty - last.y) / last.life;
          }, i * 220);
        }
        try { API.flashScreen('power', 60); } catch (e) {}
      }
    }
    function updateMeteors(dt) {
      const p = API.player;
      const baseDmg = (p && p.baseDmg) || 4;
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.t += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        // smoke trail
        for (let s = 0; s < 2; s++) {
          pushParticle({
            x: m.x + rand(-3, 3), y: m.y + rand(-3, 3),
            vx: -m.vx * 0.05 + rand(-30, 30),
            vy: -m.vy * 0.05 + rand(-30, 30),
            life: rand(0.4, 0.8), max: 0.8, r: rand(2, 4),
            color: Math.random() < 0.5 ? '#ff5b2c' : '#ffa040', type: 'spark',
          });
        }
        if (m.t >= m.life) {
          // impact
          damageNear(m.x, m.y, 80, baseDmg * 3.0, m.pol);
          try { API.spawnExplosion(m.x, m.y, 70, m.pol); } catch (e) {}
          try { API.shake(7, 0.28); } catch (e) {}
          try { API.flashScreen('power', 60); } catch (e) {}
          pushParticle({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.5, max: 0.5, r: 36, color: '#ff7a40', type: 'ring' });
          pushParticle({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.32, max: 0.32, r: 24, color: '#ffffff', type: 'ring' });
          for (let k = 0; k < 18; k++) {
            const a = rand(0, TAU);
            pushParticle({
              x: m.x, y: m.y,
              vx: Math.cos(a) * rand(160, 320), vy: Math.sin(a) * rand(160, 320),
              life: 0.55, max: 0.55, r: rand(1.6, 3.4),
              color: k % 3 === 0 ? '#ffffff' : '#ffa040', type: 'spark',
            });
          }
          meteors.splice(i, 1);
        }
      }
    }
    function drawMeteors(ctx) {
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i];
        const ang = Math.atan2(m.vy, m.vx);
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(ang);
        // tail
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(-44, 0, 0, 0);
        g.addColorStop(0, 'rgba(255,160,64,0)');
        g.addColorStop(0.5, 'rgba(255,160,64,0.6)');
        g.addColorStop(1, 'rgba(255,255,255,0.85)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-44, -2); ctx.lineTo(0, -8); ctx.lineTo(0, 8); ctx.lineTo(-44, 2);
        ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // body
        ctx.fillStyle = '#1a0a05';
        ctx.strokeStyle = '#ff7a40';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, TAU);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(2, -1, 2.2, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    /* ===================================================
       GUARDIAN ANGEL
       =================================================== */
    function tickGuardianAngel(dt, p) {
      if (!p.guardianAngel) {
        if (angels.length) angels.length = 0;
        return;
      }
      if (angels.length === 0) {
        angels.push({ x: p.x, y: p.y - 60, fireCD: 0, wing: 0 });
      }
    }
    function updateAngels(dt) {
      const p = API.player;
      for (let i = 0; i < angels.length; i++) {
        const A = angels[i];
        A.wing += dt * 6;
        // hover above player with gentle bob
        const tx = p ? p.x : API.W / 2;
        const ty = p ? p.y - 56 : API.H / 2;
        A.x += (tx - A.x) * Math.min(1, dt * 5);
        A.y += (ty - A.y + Math.sin(A.wing * 0.5) * 4) * Math.min(1, dt * 5);
        A.fireCD -= dt;
        if (A.fireCD <= 0 && p) {
          A.fireCD = 0.18;
          // pick nearest enemy in upper area
          const tgt = nearestEnemy(A.x, A.y, 600);
          let vx = 0, vy = -640;
          if (tgt) {
            const ang = Math.atan2(tgt.y - A.y, tgt.x - A.x);
            vx = Math.cos(ang) * 640;
            vy = Math.sin(ang) * 640;
          }
          // push a friendly bullet through the existing system
          if (Array.isArray(API.bullets)) {
            const cHot = pickColor(p.pol, true);
            const c = pickColor(p.pol);
            API.bullets.push({
              friendly: true, kind: 'halberd',
              x: A.x, y: A.y + 6,
              vx, vy,
              pol: p.pol, color: '#ffffff', edgeColor: '#ffe899',
              r: 2.4, len: 12, wid: 4.4,
              dmg: (p.baseDmg || 4) * 0.85,
              life: 1.6, dead: false,
              trailColor: '#ffe899', ghosts: [],
              pierce: 1, hitIds: new Set(),
            });
          }
          try { AUDIO.blip && AUDIO.blip(1500, 0.04, 'sine', 0.04); } catch (e) {}
        }
        // feather particles
        if (Math.random() < 0.35) {
          pushParticle({
            x: A.x + rand(-14, 14), y: A.y + rand(0, 6),
            vx: rand(-10, 10), vy: rand(20, 60),
            life: 0.7, max: 0.7, r: rand(1.0, 2.0),
            color: Math.random() < 0.5 ? '#ffffff' : '#ffe899', type: 'spark',
          });
        }
      }
    }
    function drawAngels(ctx) {
      for (let i = 0; i < angels.length; i++) {
        const A = angels[i];
        ctx.save();
        ctx.translate(A.x, A.y);
        // halo
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -10, 0, 0, -10, 16);
        g.addColorStop(0, 'rgba(255,232,153,0.9)');
        g.addColorStop(1, 'rgba(255,232,153,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, -10, 16, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // wings
        const wf = Math.sin(A.wing) * 0.4 + 0.7;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side, 1);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#ffe899';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(2, -2);
          ctx.bezierCurveTo(8 * wf, -8 * wf, 18 * wf, -2 * wf, 16 * wf, 6);
          ctx.bezierCurveTo(10 * wf, 4, 6, 2, 2, 4);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        // body (slim white robe figure)
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffe899';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-4, -2); ctx.lineTo(4, -2); ctx.lineTo(3, 8); ctx.lineTo(-3, 8);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // head
        ctx.beginPath();
        ctx.arc(0, -6, 3, 0, TAU);
        ctx.fill(); ctx.stroke();
        // halo ring above head
        ctx.strokeStyle = '#ffe899';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, -10, 4, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    /* ===================================================
       CRYO ORB
       =================================================== */
    function tickCryoOrb(dt, p) {
      if (!p.cryoOrb) {
        if (cryos.length) cryos.length = 0;
        return;
      }
      if (cryos.length === 0) {
        cryos.push({ angle: 0, radius: 54, dmgT: 0 });
        cryos.push({ angle: Math.PI, radius: 54, dmgT: 0 });
      }
    }
    function updateCryos(dt) {
      const p = API.player;
      if (!p) return;
      for (let i = 0; i < cryos.length; i++) {
        const o = cryos[i];
        o.angle += dt * 3.2;
        o.x = p.x + Math.cos(o.angle) * o.radius;
        o.y = p.y + Math.sin(o.angle) * o.radius;
        o.dmgT += dt;
        // damage on touch
        if (o.dmgT >= 0.18) {
          o.dmgT = 0;
          const baseDmg = p.baseDmg || 4;
          damageNear(o.x, o.y, 14, baseDmg * 0.9, p.pol);
        }
        // frost trail (sparse — orbs persist forever, keep emit rate low)
        if (Math.random() < 0.3) {
          pushParticle({
            x: o.x + rand(-3, 3), y: o.y + rand(-3, 3),
            vx: rand(-12, 12), vy: rand(-12, 12),
            life: 0.55, max: 0.55, r: rand(1.0, 2.2),
            color: Math.random() < 0.5 ? '#ffffff' : '#9bf2d6', type: 'spark',
          });
        }
      }
    }
    function drawCryos(ctx) {
      for (let i = 0; i < cryos.length; i++) {
        const o = cryos[i];
        ctx.save();
        ctx.translate(o.x, o.y);
        // glow
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
        g.addColorStop(0, 'rgba(220,255,250,0.9)');
        g.addColorStop(1, 'rgba(155,242,214,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // crystal shape
        ctx.rotate(o.angle);
        ctx.fillStyle = '#bbf6ff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -6); ctx.lineTo(5, 0); ctx.lineTo(0, 6); ctx.lineTo(-5, 0);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // sparkle
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(-1, -1, 1.4, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    /* ===================================================
       CINDER SWARM
       =================================================== */
    function tickCinderBees(dt, p) {
      if (!p.cinderBees) {
        if (bees.length) bees.length = 0;
        return;
      }
      while (bees.length < 5) {
        bees.push({
          x: p.x + rand(-30, 30), y: p.y + rand(-30, 30),
          vx: 0, vy: 0,
          phase: rand(0, TAU),
          state: 'hover', stateT: 0,
          target: null,
        });
      }
    }
    function updateBees(dt) {
      const p = API.player;
      if (!p) return;
      const baseDmg = p.baseDmg || 4;
      for (let i = 0; i < bees.length; i++) {
        const b = bees[i];
        b.phase += dt * 6 + Math.random() * dt * 3;
        b.stateT += dt;
        if (b.state === 'hover') {
          const tx = p.x + Math.cos(b.phase) * 26 + Math.sin(b.phase * 1.7) * 14;
          const ty = p.y + Math.sin(b.phase * 1.3) * 22 + Math.cos(b.phase * 0.7) * 10;
          b.x += (tx - b.x) * Math.min(1, dt * 6);
          b.y += (ty - b.y) * Math.min(1, dt * 6);
          if (b.stateT > rand(0.6, 1.4)) {
            const tgt = nearestEnemy(b.x, b.y, 240);
            if (tgt) {
              b.target = tgt;
              b.state = 'dart';
              b.stateT = 0;
            }
          }
        } else if (b.state === 'dart') {
          if (!b.target || !b.target.alive) { b.state = 'hover'; b.stateT = 0; continue; }
          const dx = b.target.x - b.x, dy = b.target.y - b.y;
          const d = Math.hypot(dx, dy) || 1;
          b.x += (dx / d) * 480 * dt;
          b.y += (dy / d) * 480 * dt;
          if (d < 14) {
            window.damageEnemy(b.target, baseDmg * 1.0, p.pol);
            // arc particle
            for (let k = 0; k < 5; k++) {
              pushParticle({
                x: b.target.x, y: b.target.y,
                vx: rand(-150, 150), vy: rand(-150, 150),
                life: 0.3, max: 0.3, r: rand(1.0, 2.2),
                color: Math.random() < 0.5 ? '#ffffff' : '#ffd266', type: 'spark',
              });
            }
            b.state = 'hover'; b.stateT = 0;
          }
          if (b.stateT > 1.0) { b.state = 'hover'; b.stateT = 0; }
        }
      }
    }
    function drawBees(ctx) {
      for (let i = 0; i < bees.length; i++) {
        const b = bees[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        // wing blur
        ctx.fillStyle = 'rgba(255,210,102,0.4)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 4 + Math.sin(b.phase * 4) * 1, 2.5, 0, 0, TAU);
        ctx.fill();
        // body
        ctx.fillStyle = '#ff9a30';
        ctx.strokeStyle = '#1a0a04';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.6, 1.6, 0, 0, TAU);
        ctx.fill(); ctx.stroke();
        // stripes
        ctx.fillStyle = '#1a0a04';
        ctx.fillRect(-0.4, -1.5, 0.8, 3);
        // glow head
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(2.2, 0, 0.9, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    /* ===================================================
       SHADOW SELF
       =================================================== */
    function tickShadowClone(dt, p) {
      if (!p.shadowClone) {
        if (clones.length) clones.length = 0;
        return;
      }
      if (clones.length === 0) {
        clones.push({ trail: [], fireCD: 0 });
      }
      // record positions every frame
      posTrail.push({ x: p.x, y: p.y, pol: p.pol, t: performance.now() });
      while (posTrail.length > POS_TRAIL_MAX) posTrail.shift();
    }
    function updateClones(dt) {
      const p = API.player;
      if (!p) return;
      for (let i = 0; i < clones.length; i++) {
        const cl = clones[i];
        // mirror player position 0.45s behind
        const targetT = performance.now() - 450;
        let pos = posTrail[0] || { x: p.x, y: p.y, pol: p.pol };
        for (let k = posTrail.length - 1; k >= 0; k--) {
          if (posTrail[k].t <= targetT) { pos = posTrail[k]; break; }
        }
        cl.x = pos.x; cl.y = pos.y; cl.pol = pos.pol;
        // fire bolts identically with reduced damage
        cl.fireCD -= dt;
        if (cl.fireCD <= 0 && Array.isArray(API.bullets)) {
          cl.fireCD = (p.fireRate || 0.18) * 1.05;
          const cHot = pickColor(cl.pol, true);
          const c = pickColor(cl.pol);
          const baseDmg = (p.baseDmg || 4) * 0.5;
          const ang = 0.06;
          const sp = 660;
          // dark-tinted bullets
          API.bullets.push({
            friendly: true, kind: 'halberd',
            x: cl.x - 11, y: cl.y + 2,
            vx: Math.sin(ang) * sp, vy: -Math.cos(ang) * sp,
            pol: cl.pol, color: '#9a6eff', edgeColor: '#3a1a66',
            r: 2.6, len: 12, wid: 4,
            dmg: baseDmg, life: 1.8, dead: false,
            trailColor: '#3a1a66', ghosts: [],
            pierce: 0, hitIds: new Set(),
          });
          API.bullets.push({
            friendly: true, kind: 'halberd',
            x: cl.x + 11, y: cl.y + 2,
            vx: -Math.sin(ang) * sp, vy: -Math.cos(ang) * sp,
            pol: cl.pol, color: '#9a6eff', edgeColor: '#3a1a66',
            r: 2.6, len: 12, wid: 4,
            dmg: baseDmg, life: 1.8, dead: false,
            trailColor: '#3a1a66', ghosts: [],
            pierce: 0, hitIds: new Set(),
          });
        }
      }
    }
    function drawClones(ctx) {
      const p = API.player;
      if (!p) return;
      for (let i = 0; i < clones.length; i++) {
        const cl = clones[i];
        ctx.save();
        ctx.translate(cl.x, cl.y);
        ctx.globalAlpha = 0.55;
        // dark mirror silhouette
        ctx.fillStyle = '#1a0828';
        ctx.strokeStyle = '#a06bff';
        ctx.lineWidth = 1.2;
        ctx.shadowColor = '#a06bff';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(0, -19);
        ctx.lineTo(11, 4); ctx.lineTo(7, 11); ctx.lineTo(-7, 11); ctx.lineTo(-11, 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        // wisps
        ctx.fillStyle = '#a06bff';
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(0, 0, 4 + Math.sin(performance.now() * 0.005) * 1, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    /* ===================================================
       DEMON GATE
       =================================================== */
    function spawnDemonAt(x, y, pol) {
      const tgt = nearestEnemy(x, y, 600);
      demons.push({
        x, y,
        vx: 0, vy: -40,
        target: tgt,
        life: 3.0, max: 3.0,
        rise: 0,
        pol,
        dead: false,
      });
    }
    function updateDemons(dt) {
      const p = API.player;
      const baseDmg = (p && p.baseDmg) || 4;
      for (let i = demons.length - 1; i >= 0; i--) {
        const d = demons[i];
        d.life -= dt;
        d.rise = Math.min(1, d.rise + dt * 4);
        // homing
        if (!d.target || !d.target.alive) d.target = nearestEnemy(d.x, d.y, 600);
        if (d.target) {
          const ax = d.target.x, ay = d.target.y;
          const ang = Math.atan2(ay - d.y, ax - d.x);
          const sp = Math.min(360, Math.hypot(d.vx, d.vy) + 280 * dt);
          d.vx = Math.cos(ang) * sp;
          d.vy = Math.sin(ang) * sp;
          if (within(d.target.x, d.target.y, d.x, d.y, (d.target.hitR || 12) + 14)) {
            window.damageEnemy(d.target, baseDmg * 4, d.pol);
            damageNear(d.x, d.y, 50, baseDmg * 1.5, d.pol);
            try { API.spawnExplosion(d.x, d.y, 30, d.pol); } catch (e) {}
            for (let k = 0; k < 10; k++) {
              const a = rand(0, TAU);
              pushParticle({
                x: d.x, y: d.y,
                vx: Math.cos(a) * rand(140, 260), vy: Math.sin(a) * rand(140, 260),
                life: 0.45, max: 0.45, r: rand(1.4, 3),
                color: k % 2 === 0 ? '#ff2eb8' : '#a06bff', type: 'spark',
              });
            }
            demons.splice(i, 1);
            continue;
          }
        } else {
          d.vy -= 60 * dt;
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        // ember trail
        if (Math.random() < 0.5) {
          pushParticle({
            x: d.x + rand(-3, 3), y: d.y + rand(-3, 3),
            vx: rand(-30, 30), vy: rand(-50, 30),
            life: 0.4, max: 0.4, r: rand(1.0, 2.2),
            color: Math.random() < 0.5 ? '#ff2eb8' : '#ff5b8a', type: 'spark',
          });
        }
        if (d.life <= 0 || d.x < -40 || d.x > API.W + 40 || d.y < -40 || d.y > API.H + 40) {
          demons.splice(i, 1);
        }
      }
    }
    function drawDemons(ctx) {
      for (let i = 0; i < demons.length; i++) {
        const d = demons[i];
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.scale(d.rise, d.rise);
        // body (small horned imp)
        ctx.fillStyle = '#1a0510';
        ctx.strokeStyle = '#ff2eb8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-6, 8); ctx.lineTo(-8, 0); ctx.lineTo(-6, -6);
        ctx.lineTo(0, -10);
        ctx.lineTo(6, -6); ctx.lineTo(8, 0); ctx.lineTo(6, 8);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // horns
        ctx.beginPath();
        ctx.moveTo(-4, -8); ctx.lineTo(-6, -14); ctx.lineTo(-2, -10);
        ctx.moveTo(4, -8); ctx.lineTo(6, -14); ctx.lineTo(2, -10);
        ctx.stroke();
        // glowing eyes
        ctx.fillStyle = '#ffe066';
        ctx.shadowColor = '#ff2eb8';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(-2, -4, 1.0, 0, TAU); ctx.fill();
        ctx.beginPath();
        ctx.arc(2, -4, 1.0, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.restore();
      }
    }

    /* ===================================================
       NOVA CORE
       =================================================== */
    function tickNovaCore(dt, p) {
      if (!p.novaCore) return;
      p._novaT = (p._novaT || 2.6) - dt;
      if (p._novaT <= 0) {
        p._novaT = 2.6;
        novas.push({ x: p.x, y: p.y, t: 0, max: 0.45, pol: p.pol });
        const baseDmg = p.baseDmg || 4;
        damageNear(p.x, p.y, 95, baseDmg * 2.4, p.pol);
        pushParticle({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.45, max: 0.45, r: 22, color: '#ffe899', type: 'ring' });
        pushParticle({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.32, max: 0.32, r: 14, color: '#ffffff', type: 'ring' });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * TAU;
          pushParticle({
            x: p.x, y: p.y,
            vx: Math.cos(a) * rand(120, 240), vy: Math.sin(a) * rand(120, 240),
            life: 0.4, max: 0.4, r: rand(1.4, 2.6),
            color: k % 2 === 0 ? '#ffe899' : '#ffffff', type: 'spark',
          });
        }
        try { API.shake(3, 0.12); } catch (e) {}
        try { AUDIO.bigHitImpact && AUDIO.bigHitImpact(); } catch (e) {}
      }
    }
    function updateNovas(dt) {
      for (let i = novas.length - 1; i >= 0; i--) {
        novas[i].t += dt;
        if (novas[i].t >= novas[i].max) novas.splice(i, 1);
      }
    }
    function drawNovas(ctx) {
      const p = API.player;
      if (!p) return;
      for (let i = 0; i < novas.length; i++) {
        const n = novas[i];
        const t = n.t / n.max;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // expanding shockwave
        ctx.strokeStyle = 'rgba(255,232,153,' + (1 - t) + ')';
        ctx.lineWidth = 4 * (1 - t);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 14 + t * 95, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      // continuous core aura
      if (p.novaCore) {
        const pct = 1 - ((p._novaT || 2.6) / 2.6);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 18 + pct * 12);
        g.addColorStop(0, 'rgba(255,232,153,' + (0.35 + pct * 0.35) + ')');
        g.addColorStop(1, 'rgba(255,232,153,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 18 + pct * 12, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    /* ===================================================
       PRISM BURST  (hooks polarity swap)
       =================================================== */
    if (API.player && typeof API.player.swapPolarity === 'function' && !API.player.__prismHooked) {
      const _swap = API.player.swapPolarity.bind(API.player);
      API.player.swapPolarity = function () {
        const wasAlive = this.alive;
        const result = _swap();
        if (this.prismBurst && wasAlive && Array.isArray(API.bullets)) {
          firePrismBurst(this);
        }
        return result;
      };
      API.player.__prismHooked = true;
    }
    function firePrismBurst(p) {
      const N = 16;
      const baseDmg = (p.baseDmg || 4) * 0.45;
      const RAINBOW = ['#ffffff', '#6ff5ff', '#bbe5ff', '#a06bff', '#ff7ad6', '#ff2eb8', '#ffe066', '#9bf2d6'];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const sp = 460;
        const col = RAINBOW[i % RAINBOW.length];
        API.bullets.push({
          friendly: true, kind: 'halberd',
          x: p.x, y: p.y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          pol: p.pol, color: col, edgeColor: '#ffffff',
          r: 2.6, len: 11, wid: 4,
          dmg: baseDmg, life: 0.9, dead: false,
          trailColor: col, ghosts: [],
          pierce: 0, hitIds: new Set(),
        });
      }
      pushParticle({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.45, max: 0.45, r: 22, color: '#ffffff', type: 'ring' });
      try { API.shake(2, 0.10); } catch (e) {}
    }

    /* ===================================================
       VOID PRISM — hook player.fire to count shots
       =================================================== */
    if (API.player && typeof API.player.fire === 'function' && !API.player.__voidHooked) {
      const _fire = API.player.fire.bind(API.player);
      API.player.fire = function () {
        const r = _fire();
        if (this.voidPrism && this.alive) {
          this._vpCount = (this._vpCount || 0) + 1;
          if (this._vpCount % 3 === 0) {
            voidShards.push({
              x: this.x, y: this.y - 18,
              vx: 0, vy: -180, spin: 0,
              life: 0, max: 1.5, pol: this.pol,
            });
            try { AUDIO.absorb && AUDIO.absorb(); } catch (e) {}
          }
        }
        return r;
      };
      API.player.__voidHooked = true;
    }

    /* ===================================================
       DEMON GATE — hook killEnemy to summon on chance
       =================================================== */
    if (typeof window.killEnemy === 'function' && !window.killEnemy.__demonHooked) {
      const _ke = window.killEnemy;
      window.killEnemy = function (e, byPol) {
        const r = _ke.apply(this, arguments);
        try {
          const p = API.player;
          if (p && p.alive && p.demonGate && Math.random() < 0.3) {
            spawnDemonAt(e.x, e.y, p.pol);
          }
        } catch (er) {}
        return r;
      };
      window.killEnemy.__demonHooked = true;
    }

    /* ===================================================
       MAIN UPDATE / DRAW HOOKS
       =================================================== */
    const _ub = window.updateBullets;
    window.updateBullets = function (dt) {
      _ub(dt);
      if (!isPlaying()) return;
      const p = API.player;
      if (!p || !p.alive) return;
      tickSolarLance(dt, p);
      tickMissileSwarm(dt, p);
      tickCyclone(dt, p);
      tickHellhound(dt, p);
      tickStormCaller(dt, p);
      tickMeteorFall(dt, p);
      tickGuardianAngel(dt, p);
      tickCryoOrb(dt, p);
      tickCinderBees(dt, p);
      tickShadowClone(dt, p);
      tickNovaCore(dt, p);
      updateLances(dt);
      updateMissiles(dt);
      updateCyclones(dt);
      updateHounds(dt);
      updateVoidShards(dt);
      updateLightnings(dt);
      updateMeteors(dt);
      updateAngels(dt);
      updateCryos(dt);
      updateBees(dt);
      updateClones(dt);
      updateDemons(dt);
      updateNovas(dt);
    };

    function updateVoidShards(dt) { tickVoidShards(dt); }

    const _db = window.drawBullets;
    window.drawBullets = function (ctx) {
      _db(ctx);
      // draw arsenal effects above bullets
      drawNovas(ctx);
      drawCryos(ctx);
      drawBees(ctx);
      drawClones(ctx);
      drawAngels(ctx);
      drawMeteors(ctx);
      drawCyclones(ctx);
      drawHounds(ctx);
      drawDemons(ctx);
      drawVoidShards(ctx);
      drawMissiles(ctx);
      drawLightnings(ctx);
      drawLances(ctx);
    };

    /* ===================================================
       RUN-RESET — clear every flag + entity on a new run.
       =================================================== */
    if (typeof window.startGame === 'function' && !window.startGame.__powerupsWrapped) {
      const _sg = window.startGame;
      window.startGame = function () {
        clearAll();
        const r = _sg.apply(this, arguments);
        // also clear flags on player after startGame finished resetting it
        const p = API.player;
        if (p) {
          // initial timers are short so the first activation feels snappy
          // when the upgrade is picked at the upcoming stage start.
          p.solarLance = false;    p._solarT = 1.5;
          p.missileSwarm = false;  p._missT  = 0.6;
          p.cyclone = false;       p._cycT   = 0.5;
          p.hellhound = false;
          p.voidPrism = false;     p._vpCount = 0;
          p.stormCaller = false;   p._stormT = 1.5;
          p.meteorFall = false;    p._metT   = 2.0;
          p.guardianAngel = false;
          p.cryoOrb = false;
          p.cinderBees = false;
          p.shadowClone = false;
          p.demonGate = false;
          p.prismBurst = false;
          p.novaCore = false;      p._novaT = 0.8;
        }
        return r;
      };
      window.startGame.__powerupsWrapped = true;
    }

    function clearAll() {
      lances.length = 0;
      missiles.length = 0;
      cyclones.length = 0;
      hounds.length = 0;
      voidShards.length = 0;
      lightnings.length = 0;
      meteors.length = 0;
      angels.length = 0;
      cryos.length = 0;
      bees.length = 0;
      clones.length = 0;
      demons.length = 0;
      novas.length = 0;
      posTrail.length = 0;
    }

    /* ===================================================
       PERK HUD — extend the strip in extras.js with our keys.
       =================================================== */
    setInterval(() => {
      try {
        renderArsenalStrip();
      } catch (e) {}
    }, 250);

    function renderArsenalStrip() {
      let strip = document.getElementById('powerups-arsenal-strip');
      if (!strip) {
        strip = document.createElement('div');
        strip.id = 'powerups-arsenal-strip';
        document.body.appendChild(strip);
        const css = document.createElement('style');
        css.textContent = `
          #powerups-arsenal-strip {
            position: fixed; bottom: 5.0vh; left: 50%; transform: translateX(-50%);
            z-index: 5; pointer-events: none;
            display: flex; gap: 7px; flex-wrap: wrap; justify-content: center;
            max-width: 92vw;
            font-family: 'Orbitron', system-ui, sans-serif;
            font-size: 10px; letter-spacing: 0.30em; font-weight: 800;
          }
          .arsenal-perk {
            display: flex; align-items: center; gap: 5px;
            padding: 4px 8px;
            background: rgba(8,3,14,0.55);
            border: 1px solid rgba(160,107,255,0.55);
            backdrop-filter: blur(3px);
            color: #d8c4ff;
            text-shadow: 0 0 10px rgba(160,107,255,0.55);
            animation: arsenalSlideIn 0.4s ease-out;
          }
          .arsenal-perk .ico { font-size: 13px; line-height: 1; }
          .arsenal-perk.tone-gold   { border-color: rgba(255,232,153,0.55); color: #ffe899; text-shadow: 0 0 10px rgba(255,232,153,0.55); }
          .arsenal-perk.tone-rose   { border-color: rgba(255,46,184,0.55);  color: #ff7ad6; text-shadow: 0 0 10px rgba(255,46,184,0.55); }
          .arsenal-perk.tone-cyan   { border-color: rgba(155,242,214,0.55); color: #9bf2d6; text-shadow: 0 0 10px rgba(155,242,214,0.55); }
          .arsenal-perk.tone-violet { border-color: rgba(160,107,255,0.55); color: #d8c4ff; text-shadow: 0 0 10px rgba(160,107,255,0.55); }
          @keyframes arsenalSlideIn {
            from { opacity: 0; transform: translateY(8px) scale(0.85); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
          }
        `;
        document.head.appendChild(css);
      }
      const p = API.player;
      if (!p) return;
      const PERKS = [
        ['solarLance',   '☼', 'SOLAR',    'gold'],
        ['missileSwarm', '➶', 'MISSILE',  'rose'],
        ['cyclone',      '⌇', 'CYCLONE',  'violet'],
        ['hellhound',    '⛧', 'HELLHOUND','rose'],
        ['voidPrism',    '⊙', 'VOID',     'violet'],
        ['stormCaller',  '☇', 'STORM',    'cyan'],
        ['meteorFall',   '☄', 'METEOR',   'rose'],
        ['guardianAngel','✟', 'ANGEL',    'gold'],
        ['cryoOrb',      '❄', 'CRYO',     'cyan'],
        ['cinderBees',   '✱', 'BEES',     'gold'],
        ['shadowClone',  '◍', 'SHADOW',   'violet'],
        ['demonGate',    '⛤', 'DEMON',    'rose'],
        ['prismBurst',   '◈', 'PRISM',    'cyan'],
        ['novaCore',     '☀', 'NOVA',     'gold'],
      ];
      const active = PERKS.filter(k => !!p[k[0]]);
      const sig = active.map(k => k[0]).join('|');
      if (strip.dataset.last === sig) return;
      strip.dataset.last = sig;
      strip.innerHTML = '';
      active.forEach(([key, ico, lab, tone]) => {
        const b = document.createElement('div');
        b.className = 'arsenal-perk tone-' + tone;
        b.innerHTML = `<span class="ico">${ico}</span><span class="lab">${lab}</span>`;
        strip.appendChild(b);
      });
    }

    console.log('[VEILBORNE] arsenal powerups installed');
  }
})();
