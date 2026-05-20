'use strict';
/* =====================================================================
   VEILBORNE — HUB / OUTER FRAME FX
   ---------------------------------------------------------------------
   Adds a self-installing canvas BEHIND the existing #overlay-fx, drawing:
     1. A per-chapter ornamental frame around #playfield (sun-rays /
        bone-cracks / sea-currents / nebula-crown)
     2. Ambient drift particles in the chapter's signature
     3. Approach swoops — streaking shadows that converge on the
        playfield when a boss spawns or an elite enters
     4. Power-up echoes — frame pulses on Overdrive / Halo / Heart pickup
        and corner sigils that bloom on chain milestones
   ===================================================================== */
(function () {
  function ready() {
    return !!(window.GAME_API && document.getElementById('playfield'));
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 400) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  whenReady(install);

  /* ---------------- CHAPTER MOTIFS ---------------- */
  /* Each entry drives the frame style + ambient drift kind. The two
     colors form a primary/accent pair — frames blend both, ambient
     mostly uses primary, sigils flash accent. */
  const CHAPTERS = [
    { /* I — REACH (gold + ember sun-rays) */
      primary: '#f5c46a', accent: '#ff7a55',
      frame:   'rays',    ambient: 'goldDust', },
    { /* II — BONE (porcelain pale + violet, hairline cracks) */
      primary: '#dcd8d2', accent: '#a06bff',
      frame:   'cracks',  ambient: 'boneAsh',  },
    { /* III — SUNLESS (cyan + deep blue currents) */
      primary: '#6ff5ff', accent: '#3b6cff',
      frame:   'currents',ambient: 'seaMotes', },
    { /* IV — HEART (rose + cyan nebula crown) */
      primary: '#ff5b8a', accent: '#00e5ff',
      frame:   'nebula',  ambient: 'heartStars',},
  ];

  function install() {
    const API = window.GAME_API;

    /* ---------------- canvas ---------------- */
    /* z-index 1 — sits BETWEEN body bg (z=0) and #overlay-fx (z=2),
       so the existing burst/rays/pillar FX still render on top. */
    const cv = document.createElement('canvas');
    cv.id = 'hub-fx';
    Object.assign(cv.style, {
      position: 'fixed', inset: '0',
      pointerEvents: 'none',
      zIndex: '1',
    });
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    let cw = 0, ch = 0, dpr = 1;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = window.innerWidth;
      ch = window.innerHeight;
      cv.width  = Math.floor(cw * dpr);
      cv.height = Math.floor(ch * dpr);
      cv.style.width  = cw + 'px';
      cv.style.height = ch + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function pfRect() {
      const el = document.getElementById('playfield');
      if (!el) return null;
      return el.getBoundingClientRect();
    }
    function chapter() {
      const stage = (API.GAME && API.GAME.stage) || 1;
      return CHAPTERS[Math.min(Math.max(stage - 1, 0), CHAPTERS.length - 1)];
    }

    const TAU = Math.PI * 2;
    const rand = (a, b) => a + Math.random() * (b - a);

    /* ---------------- state buckets ---------------- */
    const ambient = []; // drifting motes
    const echoes  = []; // frame pulses
    const sigils  = []; // corner glyph blooms
    const swoops  = []; // approach streaks

    /* ---------------- detection ---------------- */
    let lastStage   = -1;
    let lastTide    = 0;
    let lastHalo    = 0;
    let lastHp      = 99;
    let lastMaxHp   = 99;
    let lastChain   = 0;
    let lastBossKey = null;
    const seenElites = new Set();
    let ambientCD   = 0;

    function pulseEcho(color, strength, ringCount = 1) {
      for (let i = 0; i < ringCount; i++) {
        echoes.push({
          color, strength,
          life: 1.4 + i * 0.1, max: 1.4 + i * 0.1,
          delay: i * 0.10,
        });
      }
    }
    function inscribeSigil(corner, color) {
      sigils.push({ corner, color, life: 1.8, max: 1.8 });
    }
    function inscribeAllCorners(color) {
      ['tl','tr','bl','br'].forEach(c => inscribeSigil(c, color));
    }
    function approachSwoop(color, fromAngle, intensity, delay) {
      swoops.push({
        color, fromAngle, intensity,
        delay: delay || 0,
        life: 1.1, max: 1.1,
      });
    }
    function spawnAmbientMote() {
      const c = chapter();
      const fromL = Math.random() < 0.5;
      const fromTop = Math.random() < 0.5;
      ambient.push({
        x: fromL ? -10 : cw + 10,
        y: fromTop ? rand(0, ch * 0.5) : rand(ch * 0.5, ch),
        vx: (fromL ? 1 : -1) * rand(8, 26),
        vy: rand(-6, 6),
        life: rand(7, 14), max: 14,
        size: rand(0.8, 2.2),
        rot: rand(0, TAU),
        spin: rand(-0.6, 0.6),
        kind: c.ambient,
        hue: c.primary,
        accent: c.accent,
      });
    }

    /* ---------------- tick ---------------- */
    function tick(dt) {
      if (!API.GAME || !API.STATE) return;
      const playing = API.GAME.state === API.STATE.PLAYING;
      const stage   = API.GAME.stage || 1;
      const c = chapter();

      /* chapter change → flush ambient, flash all corners */
      if (stage !== lastStage) {
        ambient.length = 0;
        sigils.length = 0;
        if (lastStage !== -1) {
          inscribeAllCorners(c.accent);
          pulseEcho(c.primary, 1.6, 2);
        }
        lastStage = stage;
      }

      /* ambient drip (only while playing — title screen stays clean) */
      if (playing) {
        ambientCD -= dt;
        if (ambientCD <= 0 && ambient.length < 80) {
          spawnAmbientMote();
          ambientCD = rand(0.18, 0.5);
        }
      }

      /* power-up state changes */
      const p = API.player;
      if (p && playing) {
        const polColor = p.pol === API.POL.LIGHT ? '#f5c46a' : '#ff5b8a';
        if (p.tideTime > 0 && lastTide <= 0) {
          pulseEcho(polColor, 1.8, 3);
          inscribeAllCorners(polColor);
        }
        lastTide = p.tideTime;

        if (p.haloTime > 0 && lastHalo <= 0) {
          pulseEcho('#bbe5ff', 1.4, 2);
          inscribeAllCorners('#bbe5ff');
        }
        lastHalo = p.haloTime;

        if (p.maxHp !== lastMaxHp) lastMaxHp = p.maxHp;
        if (p.hp > lastHp) {
          /* a heart was just gained — pop a rose sigil somewhere */
          const corners = ['tl','tr','bl','br'];
          inscribeSigil(corners[Math.floor(Math.random()*4)], '#ff5b8a');
        }
        lastHp = p.hp;

        const chain = API.GAME.chain || 1;
        if (chain >= 5 && lastChain < 5)   pulseEcho('#f5c46a', 1.0, 1);
        if (chain >= 10 && lastChain < 10){ pulseEcho('#6ff5ff', 1.6, 2); inscribeAllCorners('#6ff5ff'); }
        if (chain >= 15 && lastChain < 15){ pulseEcho('#ff2eb8', 2.0, 3); inscribeAllCorners('#ff2eb8'); }
        if (chain >= 20 && lastChain < 20){ pulseEcho('#ffffff', 2.4, 4); inscribeAllCorners('#ffffff'); }
        lastChain = chain;
      } else if (!playing) {
        lastTide = 0; lastHalo = 0;
      }

      /* boss approach — fires once when GAME.bossActive flips on */
      const boss = API.GAME && API.GAME.bossActive;
      const bossKey = boss ? (boss.id || boss.kind || 'boss') : null;
      if (bossKey && bossKey !== lastBossKey) {
        const bossColor = boss && boss.kind === 'lyra' ? '#ff5b8a'
                       : boss && boss.kind === 'lich'  ? '#dcd8d2'
                       : boss && boss.kind === 'warden'? '#6ff5ff'
                       : '#f5c46a';
        for (let i = 0; i < 8; i++) {
          approachSwoop(bossColor, (i / 8) * TAU + rand(-0.15, 0.15), 1.8, i * 0.06);
        }
        pulseEcho(bossColor, 2.2, 3);
      }
      lastBossKey = bossKey;

      /* elite arrival — single fast streak in the elite's entry direction */
      const enemies = API.enemies;
      if (Array.isArray(enemies) && playing) {
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e || !e.elite || !e.alive) continue;
          if (seenElites.has(e.id)) continue;
          seenElites.add(e.id);
          /* elite is just spawning — direction = its velocity */
          const ang = Math.atan2(e.vy || 1, e.vx || 0.001);
          /* swoop comes FROM the opposite direction, toward playfield */
          approachSwoop('#f5c46a', ang + Math.PI, 1.0, 0);
        }
        if (seenElites.size > 256) seenElites.clear();
      }

      /* age all buckets */
      for (let i = ambient.length - 1; i >= 0; i--) {
        const a = ambient[i];
        a.life -= dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rot += a.spin * dt;
        if (a.life <= 0 || a.x < -40 || a.x > cw + 40 || a.y < -40 || a.y > ch + 40) {
          ambient.splice(i, 1);
        }
      }
      for (let i = echoes.length - 1; i >= 0; i--) {
        const e = echoes[i];
        if (e.delay > 0) { e.delay -= dt; continue; }
        e.life -= dt;
        if (e.life <= 0) echoes.splice(i, 1);
      }
      for (let i = sigils.length - 1; i >= 0; i--) {
        sigils[i].life -= dt;
        if (sigils[i].life <= 0) sigils.splice(i, 1);
      }
      for (let i = swoops.length - 1; i >= 0; i--) {
        const s = swoops[i];
        if (s.delay > 0) { s.delay -= dt; continue; }
        s.life -= dt;
        if (s.life <= 0) swoops.splice(i, 1);
      }
    }

    /* ---------------- render ---------------- */
    function render(timeSec) {
      ctx.clearRect(0, 0, cw, ch);
      const r = pfRect();
      if (!r) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const ch_ = chapter();

      drawChapterFrame(r, ch_, timeSec);
      drawAmbient(timeSec);
      drawEchoes(r, cx, cy);
      drawSigils(r);
      drawSwoops(r, cx, cy);
    }

    function drawChapterFrame(r, c, t) {
      const x = r.left, y = r.top, w = r.width, h = r.height;
      const cx = x + w / 2, cy = y + h / 2;
      ctx.save();
      if (c.frame === 'rays') {
        /* radiating sun-rays from each side, soft warm haze */
        ctx.globalCompositeOperation = 'lighter';
        const N = 28;
        for (let i = 0; i < N; i++) {
          const ang = (i / N) * TAU + t * 0.05;
          const rIn = Math.max(w, h) * 0.55;
          const rOut = rIn + 220 + Math.sin(t * 0.4 + i) * 30;
          const sx = cx + Math.cos(ang) * rIn;
          const sy = cy + Math.sin(ang) * rIn;
          const ex = cx + Math.cos(ang) * rOut;
          const ey = cy + Math.sin(ang) * rOut;
          /* skip rays that point into the playfield interior */
          if (Math.abs(sx - cx) < w * 0.4 && Math.abs(sy - cy) < h * 0.4) continue;
          const grad = ctx.createLinearGradient(sx, sy, ex, ey);
          grad.addColorStop(0, c.primary + '55');
          grad.addColorStop(1, c.primary + '00');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2 + Math.sin(t * 0.7 + i) * 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        }
        /* faint warm haze hugging the rect */
        const haze = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.55, cx, cy, Math.max(w, h) * 0.95);
        haze.addColorStop(0, c.accent + '14');
        haze.addColorStop(1, c.accent + '00');
        ctx.fillStyle = haze;
        ctx.fillRect(x - 220, y - 220, w + 440, h + 440);
      } else if (c.frame === 'cracks') {
        /* hairline cracks crawling along the border, slow drift */
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = c.primary + '66';
        ctx.lineWidth = 0.7;
        const SEED = 1337;
        function srand(i) { const s = Math.sin(i * 12.9898 + SEED) * 43758.5453; return s - Math.floor(s); }
        const segs = 22;
        const driftX = (t * 6) % (w / segs);
        for (let i = 0; i < segs; i++) {
          /* top edge */
          let px = x + (i * w / segs) + driftX;
          let py = y - 6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          for (let k = 0; k < 4; k++) {
            const dy = -8 - srand(i * 4 + k) * 28;
            const dx = (srand(i * 4 + k + 1) - 0.5) * 30;
            ctx.lineTo(px + dx, py + dy);
            px += dx; py += dy;
          }
          ctx.stroke();
          /* bottom edge — mirror */
          px = x + (i * w / segs) + driftX; py = y + h + 6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          for (let k = 0; k < 4; k++) {
            const dy = 8 + srand(i * 4 + k + 50) * 28;
            const dx = (srand(i * 4 + k + 51) - 0.5) * 30;
            ctx.lineTo(px + dx, py + dy);
            px += dx; py += dy;
          }
          ctx.stroke();
        }
        /* violet runic glow at corners */
        ctx.globalCompositeOperation = 'lighter';
        const runes = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
        for (const [rx, ry] of runes) {
          const g = ctx.createRadialGradient(rx, ry, 0, rx, ry, 80);
          g.addColorStop(0, c.accent + '50');
          g.addColorStop(1, c.accent + '00');
          ctx.fillStyle = g;
          ctx.fillRect(rx - 80, ry - 80, 160, 160);
        }
      } else if (c.frame === 'currents') {
        /* horizontal current lines on left/right, vertical on top/bottom */
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 14; i++) {
          const off = i * 9;
          const phase = t * 1.4 + i * 0.6;
          /* left side */
          ctx.strokeStyle = c.primary + '40';
          ctx.beginPath();
          for (let s = 0; s <= 1; s += 0.04) {
            const px = x - 12 - off + Math.sin(phase + s * 8) * 6;
            const py = y + s * h;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          /* right side */
          ctx.beginPath();
          for (let s = 0; s <= 1; s += 0.04) {
            const px = x + w + 12 + off + Math.sin(phase + s * 8 + 1.7) * 6;
            const py = y + s * h;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        /* bioluminescent dots floating along edges */
        for (let i = 0; i < 18; i++) {
          const phase = t * 0.6 + i * 0.4;
          const dotY = y + ((phase * 30) % h);
          const sideX = (i % 2 === 0) ? x - 18 - (i * 2 % 30) : x + w + 18 + (i * 2 % 30);
          ctx.fillStyle = c.accent;
          ctx.shadowColor = c.accent; ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.arc(sideX, dotY, 1.3 + Math.sin(phase) * 0.6, 0, TAU); ctx.fill();
        }
        ctx.shadowBlur = 0;
      } else if (c.frame === 'nebula') {
        /* throbbing nebula crown — color-shifting cyan/rose blobs around rect */
        ctx.globalCompositeOperation = 'lighter';
        const N = 14;
        for (let i = 0; i < N; i++) {
          const ang = (i / N) * TAU + t * 0.18;
          const rad = Math.max(w, h) * 0.62 + Math.sin(t * 0.8 + i * 0.5) * 22;
          const sx = cx + Math.cos(ang) * rad;
          const sy = cy + Math.sin(ang) * rad;
          const blobR = 60 + Math.sin(t * 0.5 + i) * 18;
          const useRose = i % 2 === 0;
          const col = useRose ? c.primary : c.accent;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, blobR);
          g.addColorStop(0, col + '38');
          g.addColorStop(1, col + '00');
          ctx.fillStyle = g;
          ctx.fillRect(sx - blobR, sy - blobR, blobR * 2, blobR * 2);
        }
        /* tiny stars scattered in the crown */
        for (let i = 0; i < 24; i++) {
          const ang = (i / 24) * TAU + Math.sin(t * 0.3 + i) * 0.05;
          const rad = Math.max(w, h) * 0.56 + (i * 13 % 60);
          const sx = cx + Math.cos(ang) * rad;
          const sy = cy + Math.sin(ang) * rad;
          const tw = 0.5 + Math.sin(t * 4 + i * 1.7) * 0.5;
          ctx.fillStyle = c.accent;
          ctx.globalAlpha = 0.4 + tw * 0.5;
          ctx.beginPath(); ctx.arc(sx, sy, 1.1 + tw, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    function drawAmbient(t) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        const k = Math.min(1, a.life / 2);
        ctx.globalAlpha = k * 0.6;
        if (a.kind === 'goldDust') {
          ctx.fillStyle = a.hue;
          ctx.shadowColor = a.hue; ctx.shadowBlur = 6;
          ctx.beginPath(); ctx.arc(a.x, a.y, a.size, 0, TAU); ctx.fill();
        } else if (a.kind === 'boneAsh') {
          ctx.fillStyle = a.hue + 'c0';
          ctx.save();
          ctx.translate(a.x, a.y); ctx.rotate(a.rot);
          ctx.fillRect(-a.size * 1.6, -a.size * 0.4, a.size * 3.2, a.size * 0.8);
          ctx.restore();
        } else if (a.kind === 'seaMotes') {
          ctx.fillStyle = a.hue;
          ctx.shadowColor = a.hue; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.arc(a.x, a.y, a.size * 0.9, 0, TAU); ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = a.accent + '88';
          ctx.beginPath(); ctx.arc(a.x, a.y, a.size * 0.4, 0, TAU); ctx.fill();
        } else if (a.kind === 'heartStars') {
          ctx.save();
          ctx.translate(a.x, a.y); ctx.rotate(a.rot);
          ctx.fillStyle = (Math.floor(t * 2 + i) % 2 === 0) ? a.hue : a.accent;
          ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
          /* 4-point star */
          const r1 = a.size * 2.2, r2 = a.size * 0.7;
          ctx.beginPath();
          ctx.moveTo(0, -r1); ctx.lineTo(r2, -r2);
          ctx.lineTo(r1, 0);  ctx.lineTo(r2, r2);
          ctx.lineTo(0, r1);  ctx.lineTo(-r2, r2);
          ctx.lineTo(-r1, 0); ctx.lineTo(-r2, -r2);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    function drawEchoes(r, cx, cy) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < echoes.length; i++) {
        const e = echoes[i];
        if (e.delay > 0) continue;
        const t = 1 - e.life / e.max;
        const a = e.life / e.max;
        /* expanding rounded rect outline tracing the playfield border */
        const inset = -10 - t * 220 * e.strength;
        const x = r.left + inset, y = r.top + inset;
        const w = r.width - inset * 2, h = r.height - inset * 2;
        const rad = 12 + t * 60;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = (1 - t) * 6 * e.strength + 0.6;
        ctx.globalAlpha = a * 0.55;
        ctx.shadowColor = e.color; ctx.shadowBlur = 22 * e.strength;
        roundRectPath(ctx, x, y, w, h, rad);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    function drawSigils(r) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < sigils.length; i++) {
        const s = sigils[i];
        const t = 1 - s.life / s.max;
        const a = s.life / s.max;
        const off = 14 + t * 24;
        let px, py, rotBase;
        if (s.corner === 'tl') { px = r.left - off;     py = r.top - off;     rotBase = 0;        }
        else if (s.corner === 'tr') { px = r.left + r.width + off; py = r.top - off;     rotBase = Math.PI / 2; }
        else if (s.corner === 'bl') { px = r.left - off;     py = r.top + r.height + off; rotBase = -Math.PI / 2;}
        else                    { px = r.left + r.width + off; py = r.top + r.height + off; rotBase = Math.PI;  }
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rotBase + t * 0.6);
        ctx.globalAlpha = a;
        ctx.strokeStyle = s.color; ctx.lineWidth = 1.4;
        ctx.shadowColor = s.color; ctx.shadowBlur = 18;
        const sz = 22 + t * 18;
        /* hexagram: two interlocking triangles */
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const ang1 = (k / 3) * TAU - Math.PI / 2;
          const ang2 = ((k + 1) / 3) * TAU - Math.PI / 2;
          ctx.moveTo(Math.cos(ang1) * sz, Math.sin(ang1) * sz);
          ctx.lineTo(Math.cos(ang2) * sz, Math.sin(ang2) * sz);
        }
        ctx.stroke();
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const ang1 = (k / 3) * TAU + Math.PI / 2;
          const ang2 = ((k + 1) / 3) * TAU + Math.PI / 2;
          ctx.moveTo(Math.cos(ang1) * sz, Math.sin(ang1) * sz);
          ctx.lineTo(Math.cos(ang2) * sz, Math.sin(ang2) * sz);
        }
        ctx.stroke();
        /* inner dot */
        ctx.fillStyle = s.color;
        ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    function drawSwoops(r, cx, cy) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const maxDim = Math.hypot(cw, ch);
      for (let i = 0; i < swoops.length; i++) {
        const s = swoops[i];
        if (s.delay > 0) continue;
        const t = 1 - s.life / s.max;
        /* head travels from far-out toward the playfield rim */
        const startR = maxDim * 0.7;
        const endR   = Math.max(r.width, r.height) * 0.55 + 10;
        const headR  = startR - (startR - endR) * easeOutCubic(t);
        const ang    = s.fromAngle;
        const hx = cx + Math.cos(ang) * headR;
        const hy = cy + Math.sin(ang) * headR;
        /* tail extends 220px back along the swoop direction */
        const tailLen = 220 * s.intensity;
        const tx = hx + Math.cos(ang) * tailLen;
        const ty = hy + Math.sin(ang) * tailLen;

        const grad = ctx.createLinearGradient(hx, hy, tx, ty);
        grad.addColorStop(0, s.color + 'ee');
        grad.addColorStop(0.4, s.color + '66');
        grad.addColorStop(1, s.color + '00');
        ctx.strokeStyle = grad;
        ctx.lineCap = 'round';
        ctx.lineWidth = 6 * s.intensity * (1 - t * 0.5);
        ctx.shadowColor = s.color; ctx.shadowBlur = 18 * s.intensity;
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
        /* head spark */
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(hx, hy, 3 * s.intensity, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.lineCap = 'butt';
      ctx.restore();
    }

    function roundRectPath(ctx, x, y, w, h, rad) {
      const r = Math.min(rad, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

    /* ---------------- rAF loop ---------------- */
    let lastT = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      try { tick(dt); } catch (e) { /* swallow — never break the loop */ }
      try { render(now / 1000); } catch (e) {}
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    console.log('[VEILBORNE] hub fx installed');
  }
})();
