'use strict';
/* =====================================================================
   VEILBORNE — SHIP ANIMATION LIBRARY
   ---------------------------------------------------------------------
   Self-installs after window.GAME_API exposes the player. Hooks key
   events (dodge, damage, fire, pickup) and queues per-ship animations
   layered ON TOP of the existing draw. Each event has multiple anims;
   one is picked at random so the same ship feels different each time.

   API (exposed on window):
     queueShipAnim(kind, opts?) — manually queue an animation
     drawShipAnim(ctx, player)  — called by drawPlayer (last layer)
     updateShipAnim(dt)         — called by main update loop

   Each animation = { dur, draw(ctx, player, t01, opts) }
   t01 in [0,1] across the animation duration.
   ===================================================================== */
(function () {
  function ready() {
    return !!(window.GAME_API && window.GAME_API.player);
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 600) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  /* whenReady(install) is invoked at the bottom of this IIFE so all
     const/let bindings (LIB, ANIMS, SHIPS, etc.) are initialized
     before install() can synchronously fire and touch them. */

  /* --------------- STATE --------------- */
  const ANIMS = [];

  function queue(kind, opts) {
    const def = LIB[kind];
    if (!def) return;
    ANIMS.push({
      kind, t0: performance.now() / 1000,
      dur: def.dur,
      opts: opts || {},
    });
    /* hard cap — never more than 12 active anims */
    if (ANIMS.length > 12) ANIMS.shift();
  }
  function update(dt) {
    const now = performance.now() / 1000;
    for (let i = ANIMS.length - 1; i >= 0; i--) {
      const a = ANIMS[i];
      if (now - a.t0 >= a.dur) ANIMS.splice(i, 1);
    }
  }
  function draw(ctx, player) {
    if (!player || !player.alive || player.warpTime > 0) return;
    /* movement-aware effects (continuous, direction-driven) */
    drawMovementFlair(ctx, player);
    /* discrete event animations from the queue */
    const now = performance.now() / 1000;
    for (let i = 0; i < ANIMS.length; i++) {
      const a = ANIMS[i];
      const t01 = (now - a.t0) / a.dur;
      if (t01 < 0 || t01 > 1) continue;
      const def = LIB[a.kind];
      if (def && def.draw) {
        ctx.save();
        try { def.draw(ctx, player, t01, a.opts); }
        catch (e) { /* one bad anim shouldn't kill the frame */ }
        ctx.restore();
      }
    }
  }

  /* --------------- MOVEMENT FLAIR ---------------
     Per-frame, velocity-driven animations. Always on; intensity scales
     with how hard you're moving. Each ship has a different "feel" via
     MOVEMENT_STYLE selectors below. */

  /* per-ship movement style — palette and effects vary */
  const MOVEMENT_STYLE = {
    paladin:  { trail: 'feather',  bank: 'halo',     dive: 'cross'   },
    scythe:   { trail: 'wraith',   bank: 'blade',    dive: 'dagger'  },
    bulwark:  { trail: 'plasma',   bank: 'tank',     dive: 'thrust'  },
    mirage:   { trail: 'phase',    bank: 'visor',    dive: 'beam'    },
    omen:     { trail: 'sigil',    bank: 'rune',     dive: 'orb'     },
  };

  /* per-frame trail history for movement-flair effects (separate from
     the engine trail in the main game). Resets when player snaps far. */
  const moveTrail = [];
  let lastPlayerX = 0, lastPlayerY = 0;
  function pushMoveTrail(p) {
    const dx = p.x - lastPlayerX, dy = p.y - lastPlayerY;
    const dist = Math.hypot(dx, dy);
    if (dist > 60) {
      /* warp/jump — clear trail */
      moveTrail.length = 0;
    }
    lastPlayerX = p.x; lastPlayerY = p.y;
    moveTrail.unshift({ x: p.x, y: p.y, t: performance.now() / 1000 });
    if (moveTrail.length > 14) moveTrail.length = 14;
  }

  function drawMovementFlair(ctx, p) {
    pushMoveTrail(p);
    const sp = Math.hypot(p.vx || 0, p.vy || 0);
    if (sp < 12) return;  /* idle — nothing to render */

    const style = MOVEMENT_STYLE[p.shipKind || 'paladin'] || MOVEMENT_STYLE.paladin;
    /* intensity boosted: any movement is now well above 0, full tilt
       is dramatic instead of merely visible */
    const intensity = Math.min(1, 0.4 + sp / 200);
    const accent = accentColor(p);
    const c = baseColor(p);

    /* === TRAIL — fades behind the ship === */
    drawTrail(ctx, p, style.trail, accent, intensity);

    /* === BANKING — different per direction === */
    const movingHorizontal = Math.abs(p.vx) > Math.abs(p.vy) * 1.2;
    const movingDown       = p.vy > 30;
    const movingUp         = p.vy < -30;

    if (movingHorizontal) {
      drawBank(ctx, p, style.bank, accent, intensity, p.vx > 0 ? 1 : -1);
    } else if (movingUp) {
      drawDive(ctx, p, style.dive, accent, intensity, -1);
    } else if (movingDown) {
      drawDive(ctx, p, style.dive, accent, intensity, 1);
    }
  }

  /* TRAIL VARIANTS — each draws fading wake behind the ship */
  function drawTrail(ctx, p, style, c, intensity) {
    if (moveTrail.length < 3) return;
    if (style === 'feather') {
      /* PALADIN — golden feather streaks */
      ctx.lineCap = 'round';
      ctx.strokeStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 6;
      for (let i = 1; i < moveTrail.length; i++) {
        const a = (1 - i / moveTrail.length) * 0.6 * intensity;
        if (a < 0.02) continue;
        ctx.globalAlpha = a;
        ctx.lineWidth = 2.2 * (1 - i / moveTrail.length);
        const t1 = moveTrail[i - 1], t2 = moveTrail[i];
        ctx.beginPath();
        ctx.moveTo(t1.x, t1.y + 12); ctx.lineTo(t2.x, t2.y + 12);
        ctx.stroke();
      }
      ctx.shadowBlur = 0; ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
    }
    else if (style === 'wraith') {
      /* SCYTHE — dark ribbon with sharp serrated outlines */
      ctx.strokeStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 10;
      for (let i = 1; i < moveTrail.length; i++) {
        const a = (1 - i / moveTrail.length) * 0.55 * intensity;
        if (a < 0.02) continue;
        ctx.globalAlpha = a;
        ctx.lineWidth = 1.4;
        const t1 = moveTrail[i - 1], t2 = moveTrail[i];
        const wob = Math.sin(t2.t * 6 + i) * 2;
        ctx.beginPath();
        ctx.moveTo(t1.x, t1.y + 12);
        ctx.lineTo(t2.x + wob, t2.y + 12);
        ctx.stroke();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'plasma') {
      /* BULWARK — heavy plasma slab trail */
      for (let i = 1; i < moveTrail.length; i++) {
        const a = (1 - i / moveTrail.length) * 0.65 * intensity;
        if (a < 0.02) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 8;
        const t = moveTrail[i];
        const w = 8 * (1 - i / moveTrail.length);
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 12, w, 2, 0, 0, TAU);
        ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'phase') {
      /* MIRAGE — chromatic ghosting trail */
      for (let i = 1; i < moveTrail.length; i++) {
        const a = (1 - i / moveTrail.length) * 0.45 * intensity;
        if (a < 0.02) continue;
        ctx.globalAlpha = a;
        const t = moveTrail[i];
        ctx.fillStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 6;
        /* arrow ghost */
        ctx.beginPath();
        ctx.moveTo(t.x, t.y - 10);
        ctx.lineTo(t.x + 6, t.y + 8);
        ctx.lineTo(t.x - 6, t.y + 8);
        ctx.closePath(); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'sigil') {
      /* OMEN — runic glyph dots scattered along the path */
      ctx.fillStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 8;
      for (let i = 1; i < moveTrail.length; i++) {
        if (i % 2 !== 0) continue;
        const a = (1 - i / moveTrail.length) * 0.7 * intensity;
        if (a < 0.02) continue;
        ctx.globalAlpha = a;
        const t = moveTrail[i];
        const r = 1.2 + Math.sin(t.t * 4 + i) * 0.6;
        ctx.beginPath(); ctx.arc(t.x, t.y + 14, r, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  /* BANKING VARIANTS — left/right movement flair */
  function drawBank(ctx, p, style, c, intensity, dir) {
    if (style === 'halo') {
      /* PALADIN — tilted halo arc on the bank side */
      ctx.strokeStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 8;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.55 * intensity;
      ctx.beginPath();
      ctx.ellipse(p.x + dir * 14, p.y - 4, 10, 3, dir * 0.45, 0, TAU);
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'blade') {
      /* SCYTHE — outer blade arc highlight on the bank side */
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = c; ctx.shadowBlur = 8;
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.7 * intensity;
      ctx.beginPath();
      ctx.arc(p.x + dir * 16, p.y, 12, dir > 0 ? -0.9 : -Math.PI + 0.9,
                                      dir > 0 ? 0.9  : -Math.PI - 0.9);
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'tank') {
      /* BULWARK — exhaust burst on the trailing side */
      const baseX = p.x - dir * 16;
      const grad = ctx.createRadialGradient(baseX, p.y + 2, 0, baseX, p.y + 2, 10);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.4, c);
      grad.addColorStop(1, '#00000000');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.7 * intensity;
      ctx.fillRect(baseX - 10, p.y - 8, 20, 20);
      ctx.globalAlpha = 1;
    }
    else if (style === 'visor') {
      /* MIRAGE — bright chromatic streak in bank direction */
      ctx.strokeStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 10;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.7 * intensity;
      ctx.beginPath();
      ctx.moveTo(p.x + dir * 8, p.y - 2);
      ctx.lineTo(p.x + dir * 24, p.y + 2);
      ctx.stroke();
      ctx.lineCap = 'butt'; ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'rune') {
      /* OMEN — runic mote orbits the bank-side flank */
      const t = performance.now() / 1000;
      ctx.fillStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 10;
      const ox = p.x + dir * 18 + Math.cos(t * 8) * 3;
      const oy = p.y + Math.sin(t * 8) * 3;
      ctx.globalAlpha = 0.85 * intensity;
      ctx.beginPath(); ctx.arc(ox, oy, 1.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.arc(ox, oy, 4, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  /* DIVE VARIANTS — vertical (up/down) movement flair */
  function drawDive(ctx, p, style, c, intensity, vsign) {
    /* vsign: -1 = moving up, 1 = moving down */
    if (style === 'cross') {
      /* PALADIN — cross-shaped wake of light */
      ctx.strokeStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 6;
      ctx.lineWidth = 1.0;
      ctx.globalAlpha = 0.5 * intensity;
      const yy = p.y + vsign * -12;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, yy); ctx.lineTo(p.x + 6, yy);
      ctx.moveTo(p.x, yy - 4); ctx.lineTo(p.x, yy + 4);
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'dagger') {
      /* SCYTHE — sharp dagger streak */
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = c; ctx.shadowBlur = 8;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.7 * intensity;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - vsign * 18);
      ctx.stroke();
      ctx.lineCap = 'butt'; ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    else if (style === 'thrust') {
      /* BULWARK — thrust column behind */
      const baseY = p.y - vsign * 10;
      const grad = ctx.createRadialGradient(p.x, baseY, 0, p.x, baseY, 12);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.4, c);
      grad.addColorStop(1, '#00000000');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.7 * intensity;
      ctx.fillRect(p.x - 12, baseY - 8, 24, 16);
      ctx.globalAlpha = 1;
    }
    else if (style === 'beam') {
      /* MIRAGE — leading hologram beam */
      const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + vsign * -22);
      grad.addColorStop(0, c + 'cc');
      grad.addColorStop(1, '#00000000');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.6 * intensity;
      ctx.beginPath();
      ctx.moveTo(p.x - 1.4, p.y);
      ctx.lineTo(p.x + 1.4, p.y);
      ctx.lineTo(p.x + 3.0, p.y + vsign * -22);
      ctx.lineTo(p.x - 3.0, p.y + vsign * -22);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    else if (style === 'orb') {
      /* OMEN — orbital orb in front/back of ship */
      const t = performance.now() / 1000;
      ctx.fillStyle = c;
      ctx.shadowColor = c; ctx.shadowBlur = 12;
      const ox = p.x + Math.cos(t * 6) * 4;
      const oy = p.y + vsign * -18 + Math.sin(t * 6) * 2;
      ctx.globalAlpha = 0.9 * intensity;
      ctx.beginPath(); ctx.arc(ox, oy, 2.4, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  /* --------------- SHIP / EVENT MAPPING ---------------
     Each ship gets a pool per event; one is randomly selected on cast.
     pickup-anim is shared across ships (consistent feedback per item). */
  const SHIPS = {
    paladin: {
      dodge: ['angelDive', 'haloRoll', 'crossBlink'],
      hit:   ['crossFlare', 'shieldCrack'],
      fire:  ['blastWake', 'crossSigil'],
    },
    scythe: {
      dodge: ['bladeSpin', 'wraithDash'],
      hit:   ['sparkBurst', 'shieldCrack'],
      fire:  ['recoilKick', 'bloodSlash'],
    },
    bulwark: {
      dodge: ['heavyRoll', 'thrustDash'],
      hit:   ['armorChip', 'sparkBurst'],
      fire:  ['gunSmoke', 'recoilKick'],
    },
    mirage: {
      dodge: ['phaseShift', 'hexJump', 'wraithDash'],
      hit:   ['phaseDistort', 'sparkBurst'],
      fire:  ['blastWake'],
    },
    omen: {
      dodge: ['hexJump', 'sigilPort', 'angelDive'],
      hit:   ['runeSnap', 'shieldCrack'],
      fire:  ['crossSigil', 'blastWake'],
    },
  };

  const PICKUP_ANIM = {
    ember:   'pickupHeart',
    tide:    'pickupTide',
    sunfang: 'pickupSunfang',
    twin:    'pickupTriple',
    spectre: 'pickupPierce',
    chrono:  'pickupChrono',
    mirror:  'pickupMirror',
    echo:    'pickupEcho',
    halo:    'pickupHalo',
  };

  function pickFor(shipKind, event) {
    const ship = SHIPS[shipKind] || SHIPS.paladin;
    const pool = ship[event];
    if (!pool || !pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* --------------- ANIMATION LIBRARY --------------- */
  const TAU = Math.PI * 2;

  /* HELPER: pick the player's accent color (shipColor or polarity hot) */
  function accentColor(p) {
    if (p.shipColor) return p.shipColor;
    if (window.pickColor && window.POL) return window.pickColor(p.pol, true);
    return '#6ff5ff';
  }
  function baseColor(p) {
    if (window.pickColor && window.POL) return window.pickColor(p.pol);
    return '#00e5ff';
  }

  const LIB = {

    /* ============================================================
       DODGE ANIMATIONS — overlaid on the existing barrel-roll.
       Triggered when player.tryDodge actually fires.
       ============================================================ */

    /* phaseShift — 7 BIG chromatic ghost copies trailing way back, with
       split-RGB chromatic aberration on the closest ones for max drama */
    phaseShift: {
      dur: 0.55,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const ease = 1 - Math.pow(1 - t, 2);
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 7; k++) {
          const f = (1 - ease) - k * 0.07;
          if (f <= 0) continue;
          const dx = -p.dodgeDir.x * (k + 1) * 14;
          const dy = -p.dodgeDir.y * (k + 1) * 14;
          ctx.globalAlpha = f * 0.85;
          ctx.fillStyle = c;
          ctx.shadowColor = c; ctx.shadowBlur = 18;
          /* big ghost arrowhead */
          ctx.beginPath();
          ctx.moveTo(p.x + dx, p.y + dy - 22);
          ctx.lineTo(p.x + dx + 16, p.y + dy + 10);
          ctx.lineTo(p.x + dx - 16, p.y + dy + 10);
          ctx.closePath(); ctx.fill();
          /* chromatic split for the closest 3 ghosts */
          if (k < 3) {
            ctx.globalAlpha = f * 0.5;
            ctx.fillStyle = '#ff2eb8';
            ctx.beginPath();
            ctx.moveTo(p.x + dx + 3, p.y + dy - 22);
            ctx.lineTo(p.x + dx + 19, p.y + dy + 10);
            ctx.lineTo(p.x + dx - 13, p.y + dy + 10);
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* hexJump — DOUBLE hex portals at start/end + lightning bridge between */
    hexJump: {
      dur: 0.50,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.shadowColor = c; ctx.shadowBlur = 22;
        ctx.lineWidth = 2.2;
        const startX = p.x - p.dodgeDir.x * 30;
        const startY = p.y - p.dodgeDir.y * 30;
        /* exit portal — shrinks fast */
        ctx.strokeStyle = c;
        ctx.globalAlpha = (1 - t) * 0.95;
        hex(ctx, startX, startY, 30 * (1 - t), performance.now() * 0.008);
        hex(ctx, startX, startY, 22 * (1 - t), -performance.now() * 0.005);
        /* entry portal — pops in big then settles */
        const r2 = 24 + t * 12;
        const fadeIn = Math.min(1, t * 4);
        ctx.globalAlpha = fadeIn * (1 - t * 0.5) * 0.95;
        hex(ctx, p.x, p.y, r2, -performance.now() * 0.008);
        hex(ctx, p.x, p.y, r2 * 0.7, performance.now() * 0.005);
        /* lightning bridge between portals — only mid-anim */
        if (t > 0.15 && t < 0.6) {
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#ffffff';
          ctx.shadowBlur = 14;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          let lx = startX, ly = startY;
          const segs = 8;
          ctx.moveTo(lx, ly);
          for (let s = 1; s <= segs; s++) {
            const tt = s / segs;
            const jitter = (Math.random() - 0.5) * 8;
            const px = lerp(startX, p.x, tt) + jitter;
            const py = lerp(startY, p.y, tt) + jitter;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* bladeSpin — twin GIANT curved blades whirl around the ship,
       double-spin (2 full turns) + bright edge shimmer */
    bladeSpin: {
      dur: 0.45,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(t * TAU * 2);   // two full revolutions
        ctx.shadowColor = c; ctx.shadowBlur = 18;
        ctx.globalAlpha = 1 - t * 0.6;
        for (const dir of [-1, 1]) {
          /* main blade — thick stroke */
          ctx.strokeStyle = c;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(dir * 8, -16);
          ctx.bezierCurveTo(dir * 32, -8, dir * 36, 12, dir * 12, 22);
          ctx.stroke();
          /* hot inner shimmer */
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(dir * 9, -15);
          ctx.bezierCurveTo(dir * 30, -7, dir * 34, 11, dir * 13, 21);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
        ctx.restore();
      },
    },

    /* wraithDash — dark trailing wisps that swirl + chromatic shimmer
       with extra "shadow self" silhouettes that swirl around */
    wraithDash: {
      dur: 0.55,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const ease = 1 - Math.pow(1 - t, 2.5);
        ctx.globalCompositeOperation = 'lighter';
        /* trailing wisp dots */
        for (let k = 0; k < 14; k++) {
          const f = (1 - ease) - k * 0.05;
          if (f <= 0) continue;
          const swirl = k * 0.5;
          const dx = -p.dodgeDir.x * k * 7 + Math.sin(swirl + t * 6) * (5 + k * 0.4);
          const dy = -p.dodgeDir.y * k * 7 + Math.cos(swirl + t * 6) * (5 + k * 0.4);
          ctx.globalAlpha = f * 0.85;
          ctx.fillStyle = c;
          ctx.shadowColor = c; ctx.shadowBlur = 14;
          const r = 6 - k * 0.3;
          ctx.beginPath();
          ctx.arc(p.x + dx, p.y + dy, Math.max(1.5, r), 0, TAU);
          ctx.fill();
        }
        /* a few shadow-self silhouettes orbiting */
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * TAU + t * TAU;
          const r = 22 * (1 - t);
          const ox = p.x + Math.cos(a) * r;
          const oy = p.y + Math.sin(a) * r;
          ctx.fillStyle = '#000';
          ctx.globalAlpha = (1 - t) * 0.6;
          ctx.beginPath();
          ctx.moveTo(ox, oy - 8);
          ctx.lineTo(ox + 6, oy + 4);
          ctx.lineTo(ox - 6, oy + 4);
          ctx.closePath(); ctx.fill();
          /* outline */
          ctx.strokeStyle = c;
          ctx.lineWidth = 1.0;
          ctx.globalAlpha = (1 - t) * 0.85;
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* angelDive — MULTIPLE huge halos cascade behind with bright feather
       fan, plus a GOLDEN burst at the start */
    angelDive: {
      dur: 0.55,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const ease = 1 - Math.pow(1 - t, 2);
        ctx.globalCompositeOperation = 'lighter';
        /* opening burst (first 0.2s) */
        if (t < 0.2) {
          const bf = 1 - t / 0.2;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 36 * bf);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.4, c);
          grad.addColorStop(1, '#00000000');
          ctx.fillStyle = grad;
          ctx.fillRect(p.x - 36, p.y - 36, 72, 72);
        }
        /* halo trail — bigger, more layers */
        for (let k = 0; k < 7; k++) {
          const f = (1 - ease) - k * 0.10;
          if (f <= 0) continue;
          const dx = -p.dodgeDir.x * (k + 1) * 10;
          const dy = -p.dodgeDir.y * (k + 1) * 10;
          ctx.strokeStyle = c;
          ctx.lineWidth = 2.0 - k * 0.2;
          ctx.shadowColor = c; ctx.shadowBlur = 18;
          ctx.globalAlpha = f * 0.95;
          ctx.beginPath();
          ctx.ellipse(p.x + dx, p.y + dy - 24, 14 + k, 4 + k * 0.4, 0, 0, TAU);
          ctx.stroke();
        }
        /* feather fan radiating from ship */
        ctx.strokeStyle = '#ffffff';
        ctx.shadowColor = c; ctx.shadowBlur = 12;
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        for (let k = 0; k < 9; k++) {
          const a = (k - 4) * 0.16;
          const dx = Math.cos(a - Math.PI / 2) * 28;
          const dy = Math.sin(a - Math.PI / 2) * 28;
          ctx.globalAlpha = (1 - ease) * 0.95;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + dx, p.y + dy);
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* haloRoll — paladin-style — bright halo expands & fades during roll */
    haloRoll: {
      dur: 0.32,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 14;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 22, 12 + t * 14, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = (1 - t) * 0.45;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 22, 22 + t * 18, 0, TAU);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* crossBlink — paladin-style — a brief cross flashes behind the ship */
    crossBlink: {
      dur: 0.30,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const a = (1 - t) * 0.85;
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 12;
        ctx.lineWidth = 2.0;
        ctx.globalAlpha = a;
        const len = 16 + t * 6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - len); ctx.lineTo(p.x, p.y + len);
        ctx.moveTo(p.x - len, p.y); ctx.lineTo(p.x + len, p.y);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* heavyRoll — bulwark — slow, beefy, dark trail with thumb-print rings */
    heavyRoll: {
      dur: 0.32,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.4;
        for (let k = 0; k < 3; k++) {
          const f = 1 - t - k * 0.18;
          if (f <= 0) continue;
          const dx = -p.dodgeDir.x * (k + 1) * 5;
          const dy = -p.dodgeDir.y * (k + 1) * 5;
          ctx.globalAlpha = f * 0.55;
          ctx.beginPath();
          ctx.arc(p.x + dx, p.y + dy, 14 + k * 2, 0, TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      },
    },

    /* thrustDash — bulwark — exhaust burst behind the ship */
    thrustDash: {
      dur: 0.32,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const baseX = p.x - p.dodgeDir.x * 14;
        const baseY = p.y - p.dodgeDir.y * 14;
        const grad = ctx.createRadialGradient(baseX, baseY, 0, baseX, baseY, 22);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.4, c);
        grad.addColorStop(1, '#00000000');
        ctx.fillStyle = grad;
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.fillRect(baseX - 22, baseY - 22, 44, 44);
        ctx.globalAlpha = 1;
      },
    },

    /* sigilPort — omen — runic circle expands at start position */
    sigilPort: {
      dur: 0.32,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const sx = p.x - p.dodgeDir.x * 24;
        const sy = p.y - p.dodgeDir.y * 24;
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 10;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = (1 - t) * 0.85;
        const r = 8 + t * 14;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.stroke();
        /* triangle inside */
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * TAU + t * 4;
          const x = sx + Math.cos(a) * r * 0.6;
          const y = sy + Math.sin(a) * r * 0.6;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* ============================================================
       HIT ANIMATIONS — fired on damage().
       ============================================================ */

    /* shieldCrack — DOUBLE-BUBBLE shield with HEXAGONAL inner pattern, big
       cracks shooting outward, bright impact flare */
    shieldCrack: {
      dur: 0.70,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const r = 28 + t * 18;
        ctx.globalCompositeOperation = 'lighter';
        /* impact flare */
        if (t < 0.3) {
          const f = 1 - t / 0.3;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 30 * f);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.5, c);
          grad.addColorStop(1, '#00000000');
          ctx.fillStyle = grad;
          ctx.fillRect(p.x - 30, p.y - 30, 60, 60);
        }
        /* double bubble */
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 18 * (1 - t);
        ctx.lineWidth = 2.2 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        ctx.lineWidth = 1.0 * (1 - t);
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.78, 0, TAU); ctx.stroke();
        /* hex lattice on bubble */
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = (1 - t) * 0.55;
        for (let k = 0; k < 6; k++) {
          const a0 = k / 6 * TAU;
          const a1 = (k + 1) / 6 * TAU;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a0) * r, p.y + Math.sin(a0) * r);
          ctx.lineTo(p.x + Math.cos(a1) * r * 0.78, p.y + Math.sin(a1) * r * 0.78);
          ctx.stroke();
        }
        /* big radial cracks — 8 of them */
        ctx.lineWidth = 1.4 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.95;
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU + (p._lastHitSeed || 0);
          const r0 = r * 0.5, r1 = r * 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0);
          /* zig-zag crack */
          const mx = (Math.cos(a) + Math.cos(a + 0.4) * 0.3) * r * 0.9;
          const my = (Math.sin(a) + Math.sin(a + 0.4) * 0.3) * r * 0.9;
          ctx.lineTo(p.x + mx, p.y + my);
          ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* sparkBurst — MASSIVE radial spike burst with white-hot center
       + 2 layers of rings + chromatic edge */
    sparkBurst: {
      dur: 0.55,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const ease = 1 - Math.pow(1 - t, 2);
        ctx.globalCompositeOperation = 'lighter';
        /* white-hot impact glow */
        if (t < 0.25) {
          const f = 1 - t / 0.25;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 28 * f);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.5, c);
          grad.addColorStop(1, '#00000000');
          ctx.fillStyle = grad;
          ctx.fillRect(p.x - 28, p.y - 28, 56, 56);
        }
        /* big spike rays — 16 of them, alternating long/short */
        ctx.shadowColor = c; ctx.shadowBlur = 14;
        for (let k = 0; k < 16; k++) {
          const a = k / 16 * TAU + (p._lastHitSeed || 0);
          const long = (k % 2 === 0);
          const r0 = 8 + ease * 14;
          const r1 = (long ? 22 : 14) + ease * (long ? 32 : 18);
          ctx.strokeStyle = long ? '#ffffff' : c;
          ctx.lineWidth = long ? 1.8 * (1 - t) : 1.0 * (1 - t);
          ctx.globalAlpha = 1 - t;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0);
          ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
          ctx.stroke();
        }
        /* expanding ring layers */
        ctx.lineWidth = 1.4 * (1 - t);
        ctx.strokeStyle = c;
        for (let k = 0; k < 2; k++) {
          const r = 12 + ease * (24 + k * 6);
          ctx.globalAlpha = (1 - t) * (0.85 - k * 0.3);
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* crossFlare — paladin — bright cross of light from ship */
    crossFlare: {
      dur: 0.45,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const a = (1 - t) * 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.shadowColor = c; ctx.shadowBlur = 18;
        ctx.lineWidth = 2.4 * (1 - t);
        ctx.globalAlpha = a;
        const len = 20 + t * 12;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - len); ctx.lineTo(p.x, p.y + len);
        ctx.moveTo(p.x - len, p.y); ctx.lineTo(p.x + len, p.y);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* armorChip — bulwark — small fragment particles flying off */
    armorChip: {
      dur: 0.45,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.fillStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 4;
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU + 0.21;
          const r = 8 + t * 30;
          const x = p.x + Math.cos(a) * r;
          const y = p.y + Math.sin(a) * r + t * 14;
          ctx.globalAlpha = 1 - t;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + t * 4);
          ctx.fillRect(-1.2, -0.8, 2.4, 1.6);
          ctx.restore();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* phaseDistort — mirage — holographic glitch lines */
    phaseDistort: {
      dur: 0.45,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 8;
        ctx.lineWidth = 0.8;
        for (let k = 0; k < 6; k++) {
          const flick = Math.sin(t * 30 + k * 1.3);
          if (flick < 0) continue;
          const yy = p.y - 16 + (k * 5);
          ctx.globalAlpha = (1 - t) * 0.75;
          ctx.beginPath();
          ctx.moveTo(p.x - 18, yy);
          ctx.lineTo(p.x + 18, yy);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* runeSnap — omen — rune circle forms then shatters */
    runeSnap: {
      dur: 0.50,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const phase = t < 0.4 ? t / 0.4 : 1;
        const broken = t >= 0.4 ? (t - 0.4) / 0.6 : 0;
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 10;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = (1 - t) * 0.9;
        const r = 22;
        if (broken === 0) {
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        } else {
          for (let k = 0; k < 6; k++) {
            const a0 = k / 6 * TAU;
            const a1 = a0 + (1 - broken) * (TAU / 6);
            const off = broken * 6;
            const ox = Math.cos(a0 + TAU / 12) * off;
            const oy = Math.sin(a0 + TAU / 12) * off;
            ctx.beginPath();
            ctx.arc(p.x + ox, p.y + oy, r, a0, a1);
            ctx.stroke();
          }
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* ============================================================
       FIRE-FLAIR ANIMATIONS — periodic shot accents.
       ============================================================ */

    /* recoilKick — small backward pulse behind ship */
    recoilKick: {
      dur: 0.18,
      draw(ctx, p, t) {
        const c = accentColor(p);
        const a = (1 - t) * 0.7;
        ctx.fillStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 8;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 14, 8 + t * 4, 2 + t * 1.5, 0, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* gunSmoke — small smoke puffs at muzzle positions */
    gunSmoke: {
      dur: 0.30,
      draw(ctx, p, t) {
        ctx.globalAlpha = (1 - t) * 0.45;
        for (const ex of [-13, 13]) {
          ctx.fillStyle = '#9aa0b0';
          const r = 2 + t * 5;
          ctx.beginPath();
          ctx.arc(p.x + ex, p.y - 8 - t * 8, r, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    },

    /* blastWake — concentric ring expands behind ship */
    blastWake: {
      dur: 0.35,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 8;
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = (1 - t) * 0.75;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 12, 6 + t * 18, 1.6 + t * 4, 0, 0, TAU);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* crossSigil — small cross flickers ahead of nose */
    crossSigil: {
      dur: 0.30,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 6;
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = (1 - t);
        const cx = p.x, cy = p.y - 26;
        const len = 4 - t * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - len); ctx.lineTo(cx, cy + len);
        ctx.moveTo(cx - len, cy); ctx.lineTo(cx + len, cy);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* bloodSlash — scythe — a brief diagonal slash arc */
    bloodSlash: {
      dur: 0.25,
      draw(ctx, p, t) {
        const c = accentColor(p);
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 10;
        ctx.lineWidth = 1.6 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 18, -Math.PI * 0.6 + t * 0.5,
                          -Math.PI * 0.3 + t * 0.5);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    /* ============================================================
       PICKUP ANIMATIONS — distinctive flair per item type.
       ============================================================ */

    pickupHeart: {
      dur: 0.70,
      draw(ctx, p, t) {
        ctx.fillStyle = '#ff5d6e';
        ctx.shadowColor = '#ff5d6e'; ctx.shadowBlur = 14;
        const ease = 1 - Math.pow(1 - t, 2);
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * TAU - Math.PI / 2 + t * 0.6;
          const r = 6 + ease * 22;
          const x = p.x + Math.cos(a) * r;
          const y = p.y + Math.sin(a) * r - ease * 8;
          ctx.globalAlpha = (1 - t) * 0.9;
          drawHeart(ctx, x, y, 2.4 + (1 - t) * 1.6);
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupTide: {
      dur: 0.80,
      draw(ctx, p, t) {
        ctx.fillStyle = '#1de9ff';
        ctx.shadowColor = '#1de9ff'; ctx.shadowBlur = 12;
        ctx.globalAlpha = (1 - t) * 0.85;
        /* rising water column */
        for (let k = 0; k < 18; k++) {
          const yy = p.y - k * 5;
          const ww = 4 + Math.sin(t * 6 + k * 0.4) * 2;
          const fade = 1 - k / 18;
          ctx.globalAlpha = (1 - t) * fade * 0.7;
          ctx.beginPath();
          ctx.ellipse(p.x + Math.sin(t * 4 + k) * 2, yy, ww, 1.5, 0, 0, TAU);
          ctx.fill();
        }
        /* concentric water rings */
        ctx.strokeStyle = '#1de9ff';
        ctx.lineWidth = 1.4 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.9;
        for (let k = 0; k < 3; k++) {
          const r = 14 + t * 30 + k * 4;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 4, r, r * 0.32, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupSunfang: {
      dur: 0.55,
      draw(ctx, p, t) {
        ctx.strokeStyle = '#b8ff3d';
        ctx.shadowColor = '#b8ff3d'; ctx.shadowBlur = 14;
        ctx.lineWidth = 1.6 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.95;
        const len = 18 + t * 24;
        for (let k = 0; k < 12; k++) {
          const a = k / 12 * TAU + 0.13;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * 8, p.y + Math.sin(a) * 8);
          ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupTriple: {
      dur: 0.60,
      draw(ctx, p, t) {
        ctx.strokeStyle = '#ffe14d';
        ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 12;
        ctx.lineWidth = 2.0 * (1 - t * 0.6);
        ctx.lineCap = 'round';
        ctx.globalAlpha = (1 - t) * 0.95;
        const offsets = [-12, 0, 12];
        offsets.forEach((dx, i) => {
          const startX = p.x + dx * 0.3;
          const endX = p.x + dx * (1 + t * 0.6);
          const len = 30 + t * 30;
          ctx.beginPath();
          ctx.moveTo(startX, p.y - 12);
          ctx.lineTo(endX, p.y - 12 - len);
          ctx.stroke();
        });
        ctx.lineCap = 'butt';
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupPierce: {
      dur: 0.65,
      draw(ctx, p, t) {
        ctx.strokeStyle = '#c870ff';
        ctx.shadowColor = '#c870ff'; ctx.shadowBlur = 18;
        ctx.lineWidth = 3 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.95;
        /* vertical piercing beam */
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 36);
        ctx.lineTo(p.x, p.y + 12 - t * 60);
        ctx.stroke();
        /* horizontal slits suggesting phase-through */
        ctx.lineWidth = 0.8;
        for (let k = 0; k < 4; k++) {
          const yy = p.y - 8 + k * 4 - t * 14;
          ctx.globalAlpha = (1 - t) * 0.6;
          ctx.beginPath();
          ctx.moveTo(p.x - 8, yy); ctx.lineTo(p.x + 8, yy);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupChrono: {
      dur: 0.85,
      draw(ctx, p, t) {
        ctx.strokeStyle = '#4ff5d6';
        ctx.shadowColor = '#4ff5d6'; ctx.shadowBlur = 12;
        /* time bubble */
        const r = 24 + t * 14;
        ctx.lineWidth = 1.4 * (1 - t);
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        /* clock ticks rotating */
        for (let k = 0; k < 12; k++) {
          const a = k / 12 * TAU + t * Math.PI;
          const r0 = r * 0.7, r1 = r * 0.85;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0);
          ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
          ctx.stroke();
        }
        /* hour hand */
        ctx.lineWidth = 1.4 * (1 - t);
        const ang = -Math.PI / 2 + t * 6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(ang) * r * 0.5, p.y + Math.sin(ang) * r * 0.5);
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupMirror: {
      dur: 0.60,
      draw(ctx, p, t) {
        ctx.strokeStyle = '#80c0ff';
        ctx.shadowColor = '#80c0ff'; ctx.shadowBlur = 10;
        ctx.lineWidth = 1.3 * (1 - t);
        for (let k = 0; k < 4; k++) {
          const f = t + k * 0.18;
          if (f > 1) continue;
          const r = 12 + f * 30;
          ctx.globalAlpha = (1 - f) * 0.9;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupEcho: {
      dur: 0.65,
      draw(ctx, p, t) {
        const ease = 1 - Math.pow(1 - t, 2);
        ctx.fillStyle = '#ff8af0';
        ctx.shadowColor = '#ff8af0'; ctx.shadowBlur = 14;
        for (const dir of [-1, 1]) {
          const dx = dir * (8 + ease * 22);
          const dy = -ease * 6;
          ctx.globalAlpha = (1 - t) * 0.9;
          ctx.beginPath();
          ctx.arc(p.x + dx, p.y + dy, 4 - t * 1.5, 0, TAU);
          ctx.fill();
          /* small ring around */
          ctx.strokeStyle = '#ff8af0';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(p.x + dx, p.y + dy, 8 + t * 4, 0, TAU);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },

    pickupHalo: {
      dur: 0.95,
      draw(ctx, p, t) {
        const c = '#ffb86b';
        ctx.strokeStyle = c;
        ctx.shadowColor = c; ctx.shadowBlur = 18;
        /* halo descending from above */
        const haloY = p.y - 60 + t * 36;
        const r = 14;
        ctx.lineWidth = 2.0 * (1 - t * 0.5);
        ctx.globalAlpha = Math.min(1, t * 3) * (1 - t * 0.6);
        ctx.beginPath();
        ctx.ellipse(p.x, haloY, r, r * 0.32, 0, 0, TAU);
        ctx.stroke();
        /* radiant rays */
        ctx.lineWidth = 1.0;
        for (let k = 0; k < 16; k++) {
          const a = k / 16 * TAU;
          const r0 = r + 4;
          const r1 = r + 4 + 6 * (1 - t * 0.5);
          ctx.globalAlpha = (1 - t) * 0.7;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * r0, haloY + Math.sin(a) * r0 * 0.32);
          ctx.lineTo(p.x + Math.cos(a) * r1, haloY + Math.sin(a) * r1 * 0.32);
          ctx.stroke();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      },
    },
  };

  /* shape helpers */
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hex(ctx, cx, cy, r, rot) {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + (rot || 0);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.stroke();
  }
  function drawHeart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + s, y - s * 1.4, x + s * 2, y, x, y + s * 1.6);
    ctx.bezierCurveTo(x - s * 2, y, x - s, y - s * 1.4, x, y);
    ctx.fill();
  }

  /* --------------- HOOKS --------------- */
  function install() {
    const api = window.GAME_API;
    const player = api.player;

    /* expose API */
    window.queueShipAnim  = function (kind, opts) { queue(kind, opts); };
    window.updateShipAnim = function (dt) { update(dt); };
    window.drawShipAnim   = function (ctx, p) { draw(ctx, p || player); };

    /* HOOK: dodge — fire a per-ship dodge anim when tryDodge actually starts */
    if (typeof player.tryDodge === 'function') {
      const _try = player.tryDodge.bind(player);
      player.tryDodge = function () {
        const wasIdle = player.dodgeCD <= 0 && player.dodgeTime <= 0 && player.alive;
        _try();
        if (wasIdle && player.dodgeTime > 0) {
          const k = pickFor(player.shipKind || 'paladin', 'dodge');
          if (k) queue(k);
        }
      };
    }

    /* HOOK: damage — fire a per-ship hit anim when HP actually drops */
    if (typeof player.damage === 'function') {
      const _dmg = player.damage.bind(player);
      player.damage = function () {
        const beforeHp = player.hp;
        _dmg();
        if (player.hp < beforeHp) {
          /* small random seed used by some hit anims for varied crack angles */
          player._lastHitSeed = Math.random() * Math.PI * 2;
          const k = pickFor(player.shipKind || 'paladin', 'hit');
          if (k) queue(k);
        }
      };
    }

    /* HOOK: fire — periodic flair, every ~7th shot */
    if (typeof player.fire === 'function') {
      const _fire = player.fire.bind(player);
      let cnt = 0;
      player.fire = function () {
        _fire();
        cnt++;
        if (cnt % 7 === 0) {
          const k = pickFor(player.shipKind || 'paladin', 'fire');
          if (k) queue(k);
        }
      };
    }

    /* HOOK: applyPickup — bind to global override (works because top-level
       function declarations resolve via the global object in inline scripts) */
    if (typeof window.applyPickup === 'function') {
      const _apply = window.applyPickup;
      window.applyPickup = function (p) {
        _apply.apply(this, arguments);
        if (p && p.kind && PICKUP_ANIM[p.kind]) {
          queue(PICKUP_ANIM[p.kind], { kind: p.kind });
        }
      };
    }

    console.log('[VEILBORNE] ship animation library installed');
  }

  /* boot — safe now that all top-level const/let are bound */
  whenReady(install);
})();
