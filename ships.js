'use strict';
/* =====================================================================
   VEILBORNE — SHIPS / SELECT / COLOR
   ---------------------------------------------------------------------
   Loads after the inline game script. Adds:
     1. A ship-select overlay (5 distinct ships, each with a preview).
     2. A color picker for the chosen ship (8 vibrant swatches).
     3. window.drawShipHull(kind, ctx, palette)  — called by drawPlayer.
     4. Stat modifiers per ship (HP, fireRate, dodge, etc).

   Ships:
     paladin  — ornate gothic baseline (existing in-place draw).
     scythe   — fast crescent — fragile, fires faster, moves quicker.
     bulwark  — heavy fortress — slow but tanky, more HP.
     mirage   — narrow dart — short dodge cooldown, smaller hitbox.
     omen     — mystic prism — starts with TRIPLE STREAM, lower base dmg.

   Color picker: tints accents (cockpit, gem inserts, halo crown).
   Polarity (cyan/magenta) still drives bullet matching.
   ===================================================================== */
(function () {
  function ready() {
    return !!(window.GAME_API && document.getElementById('title-screen'));
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 400) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  /* whenReady(install) is invoked at the bottom of the IIFE, AFTER
     SHIPS/COLORS/state are bound — otherwise install() would synchronously
     hit a TDZ access to SHIPS when GAME_API is already exposed. */

  /* ---------------- SHIP DEFINITIONS ---------------- */
  /* SHIP STATS — explicit balance philosophy:
     PALADIN  is the 1.00x baseline. Every other ship trades ONE thing
     to gain ANOTHER, so total power stays roughly equal. Nothing here
     should feel like a free upgrade — every advantage costs something
     real on a different axis.

       fire   = fire-rate multiplier (>1 fires faster)
       speed  = movement speed multiplier
       dodge  = dodge-cooldown multiplier (>1 = SHORTER cooldown)
       dmg    = per-shot damage multiplier
       hitR   = hitbox-radius multiplier (<1 = HARDER to hit)

     Estimated DPS per ship = fire × dmg × shot-count.
     Estimated survivability = hp × (small-hitbox factor) × dodge factor.
   */
  const SHIPS = {
    paladin: {
      name: 'PALADIN',
      blurb: 'BALANCED · NO COMPROMISES — JACK OF ALL TRADES',
      stats: { hp: 3, fire: 1.00, speed: 1.00, dodge: 1.00, dmg: 1.00, hitR: 1.00 },
      tags: ['BALANCED', 'STARTER'],
      draw: drawPaladin,
    },
    scythe: {
      name: 'SCYTHE',
      blurb: 'GLASS CANNON · +25% FIRE-RATE / 2 HEARTS — DPS FOR HP',
      stats: { hp: 2, fire: 1.25, speed: 1.10, dodge: 1.10, dmg: 1.00, hitR: 1.00 },
      tags: ['FRAGILE', 'HIGH DPS'],
      draw: drawScythe,
    },
    bulwark: {
      name: 'BULWARK',
      blurb: 'TANK · 4 HEARTS — SLOW EVERYTHING, BUT SOAKS DAMAGE',
      stats: { hp: 4, fire: 0.85, speed: 0.80, dodge: 0.85, dmg: 1.00, hitR: 1.00 },
      tags: ['TANK', 'HIGH HP'],
      draw: drawBulwark,
    },
    mirage: {
      name: 'MIRAGE',
      blurb: 'EVASIVE · SMALLER HITBOX & FAST DODGE — 2 HEARTS',
      stats: { hp: 2, fire: 1.00, speed: 1.20, dodge: 1.30, dmg: 0.95, hitR: 0.70 },
      tags: ['EVASIVE', 'TINY HITBOX'],
      draw: drawMirage,
    },
    omen: {
      name: 'OMEN',
      blurb: 'CASTER · STARTS WITH TRIPLE-STREAM, BUT WEAKER PER-BOLT',
      stats: { hp: 3, fire: 0.85, speed: 0.95, dodge: 1.00, dmg: 0.75, hitR: 1.00 },
      tags: ['TRIPLE STREAM', 'SWARM SPECIALIST'],
      perks: { tripleStream: true },
      draw: drawOmen,
    },
  };

  /* ---------------- COLOR PALETTE ---------------- */
  const COLORS = [
    { id:'cyan',    hex:'#00e5ff', name:'CYAN'    },
    { id:'magenta', hex:'#ff2eb8', name:'MAGENTA' },
    { id:'lime',    hex:'#b8ff3d', name:'LIME'    },
    { id:'violet',  hex:'#c870ff', name:'VIOLET'  },
    { id:'coral',   hex:'#ff7e5f', name:'CORAL'   },
    { id:'mint',    hex:'#4ff5d6', name:'MINT'    },
    { id:'gold',    hex:'#ffe14d', name:'GOLD'    },
    { id:'sky',     hex:'#80c0ff', name:'SKY'     },
  ];

  /* ---------------- INSTALL ---------------- */
  function install() {
    injectCSS();
    injectDOM();
    /* expose for index.html */
    window.SHIPS = SHIPS;
    window.SHIP_COLORS = COLORS;
    /* Per-ship draws each contain dozens of shadowBlur sets + gradients
       + saves/restores. Running that every frame for one player ship is
       the dominant render cost. We pre-render each (kind, palette) combo
       to an offscreen canvas exactly once and just drawImage afterwards.
       Trade-off: rotating-crown / blade-pulse style animations freeze,
       but at player-sprite scale this is barely visible and the perf
       gain is substantial. Cache invalidates when the player swaps
       polarity (palette.c changes) — we keep all variants seen. */
    const _hullCache = new Map();
    const _HULL_CACHE_PX = 96;
    function _cacheKey(kind, p) {
      return kind + '|' + p.c + '|' + p.cHot + '|' + (p.accent || '') + '|' + (p.opp || '');
    }
    function _renderHullToCache(kind, palette) {
      const ship = SHIPS[kind];
      if (!ship || !ship.draw) return null;
      const off = document.createElement('canvas');
      off.width = _HULL_CACHE_PX; off.height = _HULL_CACHE_PX;
      const offCtx = off.getContext('2d');
      offCtx.translate(_HULL_CACHE_PX / 2, _HULL_CACHE_PX / 2);
      ship.draw(offCtx, palette);
      return off;
    }
    window.drawShipHull = function (kind, ctx, palette) {
      const ship = SHIPS[kind];
      if (!ship || !ship.draw) return false;
      const key = _cacheKey(kind, palette);
      let canvas = _hullCache.get(key);
      if (!canvas) {
        canvas = _renderHullToCache(kind, palette);
        if (!canvas) return false;
        _hullCache.set(key, canvas);
      }
      const half = _HULL_CACHE_PX / 2;
      ctx.drawImage(canvas, -half, -half);
      return true;
    };
    window.drawShipHull.invalidate = function () { _hullCache.clear(); };
    /* selection persists across runs */
    let savedKind = localStorage.getItem('vb_ship_kind') || 'paladin';
    let savedHex  = localStorage.getItem('vb_ship_color') || '#00e5ff';
    if (!SHIPS[savedKind]) savedKind = 'paladin';
    state.kind = savedKind;
    state.hex  = savedHex;
    /* render once so the overlay reflects saved choice */
    renderOverlay();
    /* meta.js was removed from the loader, so ships.js IS the ship-select.
       Defer the BEGIN-button patch to window.load so boot()'s click handler
       has been registered before we replace the node. */
    if (document.readyState === 'complete') {
      patchBeginFlow();
    } else {
      window.addEventListener('load', () => setTimeout(patchBeginFlow, 0));
    }
  }

  /* ---------------- STATE ---------------- */
  const state = { kind: 'paladin', hex: '#00e5ff' };

  /* ---------------- CSS ---------------- */
  function injectCSS() {
    if (document.getElementById('ships-css')) return;
    const css = `
      #ship-select {
        position: fixed; inset: 0; z-index: 1400;
        display: none; flex-direction: column;
        align-items: center; justify-content: center;
        background: radial-gradient(ellipse at center,
                      rgba(8,3,20,0.86), rgba(2,1,8,0.96));
        backdrop-filter: blur(6px);
        font-family: 'Cinzel', serif;
        color: #f0e8d8;
        animation: shipFade 0.4s ease-out;
      }
      #ship-select.show { display: flex; }
      @keyframes shipFade { from { opacity: 0; } to { opacity: 1; } }
      #ship-select h2 {
        font-size: 1.6rem; letter-spacing: 0.55em;
        color: #6ff5ff;
        text-shadow: 0 0 14px rgba(0,229,255,0.45);
        margin: 0 0 0.6rem 0;
      }
      #ship-select .sub {
        font-size: 0.78rem; letter-spacing: 0.32em;
        color: rgba(200,210,230,0.7);
        text-transform: uppercase;
        margin-bottom: 1.4rem;
      }
      #ship-grid {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 0.9rem;
        max-width: 1180px; width: 95vw;
        margin-bottom: 1.4rem;
      }
      .ship-card {
        background: linear-gradient(180deg, rgba(15,10,30,0.85), rgba(5,3,15,0.95));
        border: 1px solid rgba(160,107,255,0.30);
        border-radius: 6px;
        padding: 0.9rem 0.6rem;
        display: flex; flex-direction: column; align-items: center;
        cursor: pointer;
        transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
        position: relative;
      }
      .ship-card:hover {
        transform: translateY(-3px);
        border-color: rgba(0,229,255,0.55);
        box-shadow: 0 0 18px rgba(0,229,255,0.20);
      }
      .ship-card.selected {
        border-color: #00e5ff;
        box-shadow: 0 0 22px rgba(0,229,255,0.40), inset 0 0 14px rgba(0,229,255,0.12);
      }
      .ship-card canvas {
        width: 150px; height: 150px;
        margin-bottom: 0.6rem;
      }
      .ship-card .name {
        font-family: 'Cinzel', serif;
        font-weight: 600;
        font-size: 0.82rem;
        letter-spacing: 0.32em;
        color: #d8f5ff;
        margin-bottom: 0.25rem;
      }
      .ship-card .blurb {
        font-size: 0.62rem;
        letter-spacing: 0.04em;
        text-align: center;
        color: rgba(200,210,230,0.70);
        line-height: 1.35;
        height: 2.2rem;
        font-style: italic;
      }
      .ship-card .tags {
        display: flex; flex-wrap: wrap; justify-content: center;
        gap: 0.18rem; margin-top: 0.4rem;
      }
      .ship-card .tag {
        font-size: 0.52rem;
        letter-spacing: 0.18em;
        padding: 0.08rem 0.4rem;
        border: 1px solid rgba(0,229,255,0.4);
        border-radius: 999px;
        color: rgba(216,245,255,0.80);
      }
      .ship-card .stats {
        margin-top: 0.5rem;
        font-family: 'Orbitron', sans-serif;
        font-size: 0.55rem;
        letter-spacing: 0.10em;
        color: rgba(200,210,230,0.85);
        text-align: center;
        line-height: 1.45;
      }
      .ship-card .stats .v { color: #6ff5ff; }
      .ship-card .stats .b { color: #ff7ad6; }

      #color-row {
        display: flex; gap: 0.6rem;
        margin-bottom: 1.4rem;
      }
      .color-swatch {
        width: 2.0rem; height: 2.0rem;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.18);
        cursor: pointer;
        transition: transform 0.12s, border-color 0.12s, box-shadow 0.12s;
        position: relative;
      }
      .color-swatch:hover { transform: scale(1.10); }
      .color-swatch.selected {
        border-color: #ffffff;
        box-shadow: 0 0 14px currentColor;
        transform: scale(1.15);
      }
      .color-swatch::after {
        content: attr(data-name);
        position: absolute; top: 110%; left: 50%; transform: translateX(-50%);
        font-family: 'Orbitron', sans-serif;
        font-size: 0.5rem; letter-spacing: 0.28em;
        color: rgba(200,210,230,0.85);
        white-space: nowrap;
        opacity: 0;
        transition: opacity 0.12s;
      }
      .color-swatch:hover::after,
      .color-swatch.selected::after { opacity: 1; }

      #ship-select .actions {
        display: flex; gap: 1.2rem; margin-top: 0.5rem;
      }
      #ship-select .btn {
        font-family: 'Cinzel', serif;
        font-weight: 600;
        font-size: 0.78rem;
        letter-spacing: 0.42em;
        text-transform: uppercase;
        background: transparent;
        border: 1px solid rgba(0,229,255,0.45);
        color: #6ff5ff;
        padding: 0.6rem 1.6rem;
        cursor: pointer;
        transition: background 0.12s, color 0.12s, box-shadow 0.12s;
      }
      #ship-select .btn:hover {
        background: rgba(0,229,255,0.10);
        box-shadow: 0 0 18px rgba(0,229,255,0.35);
      }
      #ship-select .btn.primary {
        border-color: #00e5ff;
        color: #d8f5ff;
        background: rgba(0,229,255,0.08);
      }
      #ship-select .btn.primary:hover {
        background: rgba(0,229,255,0.20);
        box-shadow: 0 0 22px rgba(0,229,255,0.55);
      }
    `;
    const tag = document.createElement('style');
    tag.id = 'ships-css'; tag.textContent = css;
    document.head.appendChild(tag);
  }

  /* ---------------- DOM ---------------- */
  function injectDOM() {
    if (document.getElementById('ship-select')) return;
    const root = document.createElement('div');
    root.id = 'ship-select';
    root.innerHTML = `
      <h2>SELECT YOUR SHIP</h2>
      <div class="sub">Pick a hull. Pick a color. Burn the dark down.</div>
      <div id="ship-grid"></div>
      <div id="color-row"></div>
      <div class="actions">
        <button class="btn" id="ship-back">BACK</button>
        <button class="btn primary" id="ship-launch">LAUNCH</button>
      </div>
    `;
    document.body.appendChild(root);

    /* ship cards */
    const grid = root.querySelector('#ship-grid');
    Object.entries(SHIPS).forEach(([id, def]) => {
      const card = document.createElement('div');
      card.className = 'ship-card';
      card.dataset.kind = id;
      /* helper: pct vs baseline (1.00). >=1 → 'v' (good), <1 → 'b' (bad) */
      const pct = (v) => `<span class="${v >= 1 ? 'v' : 'b'}">${(v * 100 | 0)}%</span>`;
      const hpCls = def.stats.hp >= 3 ? 'v' : 'b';
      const hitR = def.stats.hitR || 1;
      const hitRow = hitR !== 1
        ? `<br>HITBOX <span class="${hitR <= 1 ? 'v' : 'b'}">${(hitR * 100 | 0)}%</span>`
        : '';
      card.innerHTML = `
        <canvas width="150" height="150"></canvas>
        <div class="name">${def.name}</div>
        <div class="blurb">${def.blurb}</div>
        <div class="tags">${def.tags.map(t => `<span class="tag">${t}</span>`).join('')}</div>
        <div class="stats">
          HP <span class="${hpCls}">${def.stats.hp}</span> ·
          FIRE ${pct(def.stats.fire)} ·
          DMG ${pct(def.stats.dmg)}<br>
          SPEED ${pct(def.stats.speed)} ·
          DODGE ${pct(def.stats.dodge)}${hitRow}
        </div>
      `;
      card.addEventListener('mouseenter', () => sfxHover());
      card.addEventListener('click', () => {
        state.kind = id;
        sfxSelectShip();
        renderOverlay();
      });
      grid.appendChild(card);
    });

    /* color row */
    const cr = root.querySelector('#color-row');
    COLORS.forEach((co, i) => {
      const sw = document.createElement('div');
      sw.className = 'color-swatch';
      sw.dataset.hex = co.hex;
      sw.dataset.name = co.name;
      sw.style.background = co.hex;
      sw.style.color = co.hex;
      sw.addEventListener('mouseenter', () => sfxHover(0.6));
      sw.addEventListener('click', () => {
        state.hex = co.hex;
        sfxSelectColor(i);   // pitch shifts per swatch — chord effect
        renderOverlay();
      });
      cr.appendChild(sw);
    });

    /* actions */
    root.querySelector('#ship-back').addEventListener('click', () => {
      sfxBack();
      backToTitle();
    });
    root.querySelector('#ship-launch').addEventListener('click', () => {
      sfxLaunch();
      launch();
    });
  }

  /* ---------------- SOUND EFFECTS ---------------- */
  /* Wrap AUDIO calls so they no-op safely before the audio context is
     unlocked (the user clicks BEGIN, which calls AUDIO.init/resume — the
     ship-select shows AFTER that, so by the time we play sounds the
     context is alive and these are audible). */
  function audio() { return window.AUDIO; }
  function blip(f, d, type, gain) {
    const a = audio();
    if (a && typeof a.blip === 'function') {
      try { a.blip(f, d, type || 'triangle', gain != null ? gain : 0.14); }
      catch (_) {}
    }
  }
  let lastHoverT = 0;
  function sfxHover(scale) {
    const now = performance.now();
    if (now - lastHoverT < 80) return;   /* throttle when sweeping mouse */
    lastHoverT = now;
    blip(920, 0.04, 'triangle', 0.06 * (scale || 1));
  }
  function sfxSelectShip() {
    const a = audio();
    if (a && typeof a.pickup === 'function') { try { a.pickup(); } catch (_) {} }
    /* tiny rising tail to feel like a confirm */
    setTimeout(() => blip(1320, 0.08, 'triangle', 0.10), 60);
  }
  function sfxSelectColor(idx) {
    /* C major chord across the 8 swatches: C E G C E G B D — gives an
       audible chord when the user sweeps colors. */
    const notes = [523, 659, 784, 1047, 1319, 1568, 1976, 2349];
    const f = notes[idx % notes.length];
    blip(f, 0.10, 'triangle', 0.13);
    blip(f * 2, 0.06, 'sine', 0.06);
  }
  function sfxBack() {
    blip(420, 0.08, 'sine', 0.10);
    setTimeout(() => blip(280, 0.10, 'sine', 0.10), 60);
  }
  function sfxLaunch() {
    const a = audio();
    /* a juicy multi-layer "go" — chord up then big confirm */
    blip(523, 0.08, 'triangle', 0.14);
    setTimeout(() => blip(784, 0.08, 'triangle', 0.14), 70);
    setTimeout(() => blip(1047, 0.10, 'triangle', 0.16), 140);
    setTimeout(() => {
      if (a && typeof a.pickupBig === 'function') { try { a.pickupBig(); } catch (_) {} }
    }, 180);
    if (a && typeof a.warpIn === 'function') {
      try { a.warpIn(); } catch (_) {}
    }
  }
  function sfxOpen() {
    /* quick whoosh-down when the overlay appears */
    blip(880, 0.12, 'sine', 0.10);
    setTimeout(() => blip(1320, 0.08, 'sine', 0.08), 50);
    setTimeout(() => blip(660, 0.08, 'sine', 0.06), 110);
  }

  /* ---------------- RENDER ---------------- */
  function renderOverlay() {
    /* highlight selected ship card + render preview canvases (one tick;
       startPreviewLoop keeps them animating after this initial paint). */
    document.querySelectorAll('.ship-card').forEach(card => {
      const isSel = card.dataset.kind === state.kind;
      card.classList.toggle('selected', isSel);
      const cv = card.querySelector('canvas');
      drawPreview(cv, card.dataset.kind, state.hex);
    });
    document.querySelectorAll('.color-swatch').forEach(sw => {
      sw.classList.toggle('selected', sw.dataset.hex === state.hex);
    });
    startPreviewLoop();
  }

  /* Animation loop — keeps every ship preview repainting each frame
     while the overlay is visible. Stops automatically when hidden. */
  let _previewRAF = null;
  function startPreviewLoop() {
    if (_previewRAF) return;
    const tick = () => {
      const ov = document.getElementById('ship-select');
      if (!ov || !ov.classList.contains('show')) {
        _previewRAF = null;
        return;
      }
      document.querySelectorAll('.ship-card canvas').forEach(cv => {
        const card = cv.closest('.ship-card');
        const kind = card && card.dataset.kind;
        if (kind) drawPreview(cv, kind, state.hex);
      });
      _previewRAF = requestAnimationFrame(tick);
    };
    _previewRAF = requestAnimationFrame(tick);
  }

  function drawPreview(canvas, kind, accentHex) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    /* faint backing halo */
    const grad = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w * 0.55);
    grad.addColorStop(0, accentHex + '22');
    grad.addColorStop(1, '#00000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    /* draw ship at 2.2x scale */
    const palette = makePalette(0, accentHex);
    ctx.save();
    ctx.translate(w/2, h/2 + 4);
    ctx.scale(2.2, 2.2);
    const ship = SHIPS[kind];
    if (ship && ship.draw) ship.draw(ctx, palette);
    ctx.restore();
  }

  function makePalette(pol, accentHex) {
    /* pol 0 = LIGHT (cyan), 1 = DARK (magenta) — but for previews we use
       the accent itself as the primary so the user sees their color choice. */
    const accent = accentHex || '#00e5ff';
    const accentBright = lighten(accent, 0.30);
    const opp = '#ff2eb8';   // contrast on the cockpit/seam
    return {
      c: accent, cHot: accentBright, opp,
      accent, accentBright,
    };
  }

  function lighten(hex, amt) {
    const r = parseInt(hex.slice(1,3), 16);
    const g = parseInt(hex.slice(3,5), 16);
    const b = parseInt(hex.slice(5,7), 16);
    const lr = Math.min(255, Math.round(r + (255 - r) * amt));
    const lg = Math.min(255, Math.round(g + (255 - g) * amt));
    const lb = Math.min(255, Math.round(b + (255 - b) * amt));
    return '#' + [lr, lg, lb].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  /* ---------------- FLOW PATCH ---------------- */
  let onLaunchCb = null;
  function patchBeginFlow() {
    const btn = document.getElementById('btn-begin');
    if (!btn) return;
    /* clone to remove existing listener so we can intercept */
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', () => {
      window.AUDIO && window.AUDIO.init && window.AUDIO.init();
      window.AUDIO && window.AUDIO.resume && window.AUDIO.resume();
      document.getElementById('title-screen').classList.add('hidden');
      /* cancel the idle title-background animation if it's running */
      try {
        if (window.titleAnimRequest) {
          cancelAnimationFrame(window.titleAnimRequest);
          window.titleAnimRequest = null;
        }
      } catch (_) { /* ignore */ }
      /* show ship-select instead of jumping straight to the crawl */
      onLaunchCb = function () {
        if (window.GAME) window.GAME.state = (window.STATE && window.STATE.INTRO) || 'intro';
        if (window.playIntroCrawl) {
          window.playIntroCrawl(() => window.startGame && window.startGame());
        }
      };
      showSelect();
    });
  }
  function showSelect() {
    const el = document.getElementById('ship-select');
    if (el) el.classList.add('show');
    renderOverlay();
    sfxOpen();
  }
  function hideSelect() {
    const el = document.getElementById('ship-select');
    if (el) el.classList.remove('show');
  }
  function backToTitle() {
    hideSelect();
    document.getElementById('title-screen').classList.remove('hidden');
  }
  function launch() {
    hideSelect();
    /* persist + apply */
    localStorage.setItem('vb_ship_kind', state.kind);
    localStorage.setItem('vb_ship_color', state.hex);
    if (window.GAME_API && window.GAME_API.player) {
      window.GAME_API.player.shipKind  = state.kind;
      window.GAME_API.player.shipColor = state.hex;
    }
    /* expose chosen ship globally so startGame's reset can apply stats */
    window.SELECTED_SHIP = SHIPS[state.kind];
    window.SELECTED_COLOR = state.hex;
    if (onLaunchCb) onLaunchCb();
  }

  /* =====================================================================
     SHIP DRAW FUNCTIONS — each called with (ctx, palette).
     Drawn relative to the ship's local origin (already translated/rotated
     by drawPlayer). Each defines layers 1-12 of the body — outer halo
     and overlays (hurt/cracks/muzzle) are added by drawPlayer afterward.
     ===================================================================== */

  /* ---------- PALADIN — HOLY KNIGHT
     Cathedral hull, rotating halo crown, cross-spires, twin sword-blades held
     low, stained-glass cockpit, ornate filigree, glowing prayer glyphs. */
  function drawPaladin(ctx, P) {
    const { c, cHot, opp } = P;
    const t = performance.now() * 0.001;
    const phase = t * 3;

    /* === FLOATING HALO CROWN — rotating ring + 12 chevrons above hull === */
    ctx.save();
    ctx.translate(0, -22);
    ctx.rotate(t * 0.7);
    ctx.strokeStyle = cHot;
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 3.2, 0, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const cx = Math.cos(a) * 11, cy = Math.sin(a) * 3.2;
      ctx.fillStyle = cHot;
      ctx.beginPath(); ctx.arc(cx, cy, 0.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === 12 OUTER SPIKES — radiate from hull, longer at cardinals === */
    ctx.fillStyle = '#0a0612';
    ctx.strokeStyle = c + 'aa';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 - Math.PI / 2;
      if (Math.abs(Math.sin(a)) > 0.94) continue;
      const isCardinal = (i % 3 === 0);
      const tipR = isCardinal ? 24 : 18;
      ctx.save();
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-2.0, 5.0);
      ctx.lineTo(0, -tipR);
      ctx.lineTo(2.0, 5.0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    /* === HELD SWORDS — twin blades extending down on both flanks === */
    [-1, 1].forEach(s => {
      ctx.save();
      ctx.translate(s * 16, 5);
      /* sheath */
      ctx.fillStyle = '#0c0716';
      ctx.strokeStyle = c + '88';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-1.6, -8); ctx.lineTo(1.6, -8);
      ctx.lineTo(2.0, 18); ctx.lineTo(-2.0, 18);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      /* blade emerging down */
      ctx.fillStyle = cHot;
      ctx.shadowColor = cHot; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(0, 8); ctx.lineTo(1.0, 16);
      ctx.lineTo(0, 22); ctx.lineTo(-1.0, 16);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      /* hilt cross */
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-3, -6); ctx.lineTo(3, -6);
      ctx.stroke();
      ctx.restore();
    });

    /* === SHOULDER FIN-BLADES — wider, more ornate === */
    ctx.fillStyle = '#0d0a1a';
    ctx.strokeStyle = cHot;
    ctx.lineWidth = 1.2;
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    [-1, 1].forEach(s => {
      ctx.beginPath();
      ctx.moveTo(s * 9, -4); ctx.lineTo(s * 24, 2);
      ctx.lineTo(s * 28, 8); ctx.lineTo(s * 26, 13);
      ctx.lineTo(s * 18, 12); ctx.lineTo(s * 11, 9); ctx.lineTo(s * 7, 5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      /* filigree line on the fin */
      ctx.strokeStyle = cHot;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(s * 11, 2); ctx.lineTo(s * 23, 6);
      ctx.stroke();
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.2;
    });
    ctx.shadowBlur = 0;

    /* === MAIN HULL — taller, more cathedral-like === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.7;
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(3, -14); ctx.lineTo(6, -8);
    ctx.lineTo(11, 4); ctx.lineTo(8, 12);
    ctx.lineTo(2, 14); ctx.lineTo(-2, 14);
    ctx.lineTo(-8, 12); ctx.lineTo(-11, 4);
    ctx.lineTo(-6, -8); ctx.lineTo(-3, -14);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;

    /* === CROSS PATTERN ETCHED ON HULL === */
    ctx.strokeStyle = cHot + '80'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(0, 12);
    ctx.moveTo(-7, -2); ctx.lineTo(7, -2);
    ctx.stroke();

    /* === FILIGREE — ornate scrollwork on shoulders === */
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.7;
    [-1, 1].forEach(s => {
      ctx.beginPath();
      ctx.moveTo(s * 4, -10);
      ctx.bezierCurveTo(s * 7, -8, s * 8, -4, s * 6, 0);
      ctx.bezierCurveTo(s * 5, 4, s * 7, 7, s * 4, 10);
      ctx.stroke();
    });

    /* === STAINED-GLASS COCKPIT — cross pattern with glowing panes === */
    const cockGrad = ctx.createRadialGradient(0, -5, 0, 0, -3, 7);
    cockGrad.addColorStop(0, '#ffffff');
    cockGrad.addColorStop(0.4, cHot);
    cockGrad.addColorStop(1, c);
    ctx.fillStyle = cockGrad;
    ctx.beginPath(); ctx.ellipse(0, -3, 3.6, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    /* pane separators — cross + corners */
    ctx.strokeStyle = '#0a0612'; ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(0, 3);
    ctx.moveTo(-3.5, -3); ctx.lineTo(3.5, -3);
    ctx.stroke();
    /* canopy frame */
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(0, -3, 3.6, 6.5, 0, 0, Math.PI * 2); ctx.stroke();
    /* canopy reflection */
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.ellipse(-1.2, -5.5, 0.9, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    /* === GEM INSERTS — pulsing, more of them === */
    const pulse = 0.65 + 0.35 * Math.sin(phase * 1.6);
    drawGem(ctx, -9, 5, 1.8, c);
    drawGem(ctx,  9, 5, 1.8, c);
    drawGem(ctx, -5, -10, 1.2, cHot);
    drawGem(ctx,  5, -10, 1.2, cHot);
    drawGem(ctx,  0, 9, 1.4 * pulse, cHot);

    /* === HEART-STONE CORE — pulsing center === */
    ctx.save();
    ctx.translate(0, 1);
    ctx.rotate(t * 0.5);
    ctx.shadowColor = cHot; ctx.shadowBlur = 14 * pulse;
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      const r = (k % 2 === 0) ? 4 : 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === NOSE — bright cathedral spire tip + tiny cross === */
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -20, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.fillStyle = cHot;
    ctx.beginPath(); ctx.arc(0, -22, 1.0, 0, Math.PI * 2); ctx.fill();
    /* tiny cross above */
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(0, -25); ctx.lineTo(0, -29);
    ctx.moveTo(-1.6, -27); ctx.lineTo(1.6, -27);
    ctx.stroke();
    ctx.shadowBlur = 0;

    /* === ENGINE VENTS — ornate housings with inner glow === */
    [-5.5, 5.5].forEach(ex => {
      ctx.fillStyle = '#0a0612'; ctx.strokeStyle = cHot; ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(ex - 2.6, 9); ctx.lineTo(ex + 2.6, 9);
      ctx.lineTo(ex + 2.2, 14); ctx.lineTo(ex - 2.2, 14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      const vGrad = ctx.createLinearGradient(ex, 9, ex, 14);
      vGrad.addColorStop(0, cHot); vGrad.addColorStop(0.5, '#ffffff'); vGrad.addColorStop(1, cHot);
      ctx.fillStyle = vGrad;
      ctx.fillRect(ex - 1.4, 10, 2.8, 3.5);
      /* small flame underneath */
      const fg = ctx.createLinearGradient(ex, 14, ex, 19);
      fg.addColorStop(0, cHot + 'cc');
      fg.addColorStop(1, '#00000000');
      ctx.fillStyle = fg;
      ctx.fillRect(ex - 1.0, 14, 2, 5);
    });
  }

  /* ---------- SCYTHE — RAZOR REAPER
     Twin armored scythe-blades with serrated inner edges, predator skull
     cockpit, long razor-tail trailing behind, swept-forward horns,
     pulsing soul-core between blades, edge-shimmer animation. */
  function drawScythe(ctx, P) {
    const { c, cHot, opp } = P;
    const t = performance.now() * 0.001;
    const phase = t * 3;

    /* === HORN VANES — swept forward like predator antlers === */
    [-1, 1].forEach(s => {
      ctx.save();
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.0;
      ctx.shadowColor = cHot; ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.moveTo(s * 2, -14);
      ctx.lineTo(s * 5, -22);
      ctx.lineTo(s * 7, -23);
      ctx.lineTo(s * 5, -19);
      ctx.lineTo(s * 4, -14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
    });

    /* === TWIN ARMORED SCYTHE BLADES === */
    [-1, 1].forEach(s => {
      ctx.save();
      ctx.scale(s, 1);
      /* outer blade silhouette — hooked, serrated */
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
      ctx.shadowColor = cHot; ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(2, -18);
      ctx.bezierCurveTo(12, -16, 22, -6, 22, 8);
      ctx.bezierCurveTo(20, 16, 14, 18, 8, 16);
      ctx.bezierCurveTo(16, 8, 14, -2, 4, -14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      /* inner serration teeth — 5 sharp notches */
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 0.7;
      for (let k = 0; k < 5; k++) {
        const tt = k / 4;
        const px = 4 + tt * 12 + Math.sin(tt * 3) * 2;
        const py = -10 + tt * 22;
        ctx.beginPath();
        ctx.moveTo(px - 0.5, py - 1.5);
        ctx.lineTo(px + 2.5, py);
        ctx.lineTo(px - 0.5, py + 1.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      /* armor band at blade base */
      ctx.fillStyle = cHot;
      ctx.shadowColor = cHot; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(2, -16); ctx.lineTo(7, -14);
      ctx.lineTo(7, -10); ctx.lineTo(2, -12);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      /* outer-edge shimmer — bright sliver running along the curve, animates */
      const sh = (Math.sin(t * 2.4) + 1) * 0.5;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 0.7;
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 6;
      ctx.beginPath();
      const a0 = sh * 0.7;
      const a1 = a0 + 0.35;
      ctx.moveTo(2 + 10 * a0, -18 + 28 * a0);
      ctx.bezierCurveTo(
        12 + 8 * a0, -16 + 24 * a0,
        22 - 4 * a0, -6 + 14 * a0,
        20 - 6 * a1, 8 - 4 * a1
      );
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      /* chain link from base of blade to body */
      ctx.strokeStyle = c + 'cc'; ctx.lineWidth = 0.7;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(3 + k * 1.4, -8 + k * 2, 0.9, 0.5, k * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    /* === SKULL COCKPIT — predator face === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
    ctx.shadowColor = cHot; ctx.shadowBlur = 10;
    /* skull dome */
    ctx.beginPath();
    ctx.moveTo(-4, -16);
    ctx.bezierCurveTo(-5, -22, 5, -22, 4, -16);
    /* cheekbones */
    ctx.lineTo(5, -8); ctx.lineTo(3.5, -5);
    /* jaw */
    ctx.lineTo(2.5, 0); ctx.lineTo(1.5, 4);
    ctx.lineTo(-1.5, 4); ctx.lineTo(-2.5, 0);
    ctx.lineTo(-3.5, -5); ctx.lineTo(-5, -8);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    /* eye sockets — glowing */
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(-1.8, -12, 0.9, 1.4, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse( 1.8, -12, 0.9, 1.4,  0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cHot;
    ctx.beginPath(); ctx.arc(-1.8, -12, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc( 1.8, -12, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    /* teeth row — 4 small notches */
    ctx.fillStyle = '#0a0612';
    for (let k = -1; k <= 2; k++) {
      ctx.fillRect(k * 0.9 - 0.3, 0, 0.6, 1.6);
    }
    /* nasal slit */
    ctx.fillStyle = '#0a0612';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(0.6, -5); ctx.lineTo(-0.6, -5);
    ctx.closePath(); ctx.fill();

    /* === BODY SPINE BELOW SKULL === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2.5, 4); ctx.lineTo(2.5, 4);
    ctx.lineTo(2.0, 12); ctx.lineTo(-2.0, 12);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    /* === RAZOR TAIL — long blade extending downward, animated wobble === */
    ctx.save();
    ctx.translate(0, 12);
    const wob = Math.sin(t * 4) * 0.06;
    ctx.rotate(wob);
    ctx.fillStyle = '#0a0612';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.0;
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(-1.2, 0);
    ctx.lineTo(1.2, 0);
    ctx.lineTo(1.6, 6);
    ctx.lineTo(0.5, 14);
    ctx.lineTo(0, 18);
    ctx.lineTo(-0.5, 14);
    ctx.lineTo(-1.6, 6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    /* bright edge */
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.5;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, 1); ctx.lineTo(0, 17);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === SOUL-CORE — pulsing orb between blades, behind skull === */
    const corePulse = 0.7 + 0.3 * Math.sin(t * 3.5);
    ctx.save();
    ctx.translate(0, 1);
    /* core glow */
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, 6 * corePulse);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.3, cHot);
    cg.addColorStop(1, c + '00');
    ctx.fillStyle = cg;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = cHot; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(0, 0, 1.0 * corePulse, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === NOSE FANG — sharp tip above skull === */
    ctx.fillStyle = cHot;
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -23); ctx.lineTo(1.2, -18); ctx.lineTo(-1.2, -18);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
  }

  /* ---------- BULWARK — WAR FORTRESS
     Stacked 4-barrel gatling turret, side missile pods (visible warheads),
     bull-horn shoulder pauldrons, riveted armor plating, twin smoke
     stacks, glowing reactor port on belly, rotating gatling barrels. */
  function drawBulwark(ctx, P) {
    const { c, cHot, opp } = P;
    const t = performance.now() * 0.001;

    /* === BULL-HORN PAULDRONS — bend OUTWARD then forward === */
    [-1, 1].forEach(s => {
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
      ctx.shadowColor = cHot; ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(s * 8, -12);
      ctx.lineTo(s * 17, -14);
      ctx.lineTo(s * 22, -8);
      ctx.lineTo(s * 20, -2);
      ctx.lineTo(s * 14, -2);
      ctx.lineTo(s * 9, -8);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      /* rivets */
      ctx.fillStyle = cHot;
      [[s*14,-12],[s*18,-10],[s*20,-5]].forEach(([x,y]) => {
        ctx.beginPath(); ctx.arc(x, y, 0.7, 0, Math.PI*2); ctx.fill();
      });
    });

    /* === SIDE ARMOR PLATES with MISSILE PODS === */
    [-1, 1].forEach(s => {
      ctx.fillStyle = '#0c0716';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s * 8, -2);
      ctx.lineTo(s * 19, -2);
      ctx.lineTo(s * 22, 4);
      ctx.lineTo(s * 22, 11);
      ctx.lineTo(s * 17, 13);
      ctx.lineTo(s * 8, 11);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      /* MISSILE TUBES — 3 across, warhead tips visible */
      for (let m = 0; m < 3; m++) {
        const my = 2 + m * 3.2;
        ctx.fillStyle = '#0a0612';
        ctx.strokeStyle = c + 'cc'; ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.rect(s * 10, my - 1.2, s * 11, 2.4);
        if (s === -1) ctx.rect(s * 21, my - 1.2, s * -11, 2.4);
        ctx.fill(); ctx.stroke();
        /* warhead tip */
        ctx.fillStyle = cHot;
        ctx.shadowColor = cHot; ctx.shadowBlur = 4;
        ctx.beginPath();
        ctx.moveTo(s * 21, my - 1.0);
        ctx.lineTo(s * 23, my);
        ctx.lineTo(s * 21, my + 1.0);
        ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
      }
      /* rivets */
      ctx.fillStyle = cHot;
      [[s*12,-1],[s*20,12]].forEach(([x,y]) => {
        ctx.beginPath(); ctx.arc(x, y, 0.6, 0, Math.PI*2); ctx.fill();
      });
    });

    /* === MAIN FORTRESS BODY — wider, beefier === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 2.0;
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(7, -14); ctx.lineTo(10, -8);
    ctx.lineTo(11, 2); ctx.lineTo(9, 13);
    ctx.lineTo(-9, 13); ctx.lineTo(-11, 2);
    ctx.lineTo(-10, -8); ctx.lineTo(-7, -14);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;

    /* === ARMOR BAND — chain-rivet seam across middle === */
    ctx.strokeStyle = cHot + 'cc'; ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.fillStyle = cHot;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      ctx.arc(k * 2.6, 0, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    /* === TURRET BASE BULGE === */
    ctx.fillStyle = '#0a0612';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -8, 6, Math.PI, 2 * Math.PI);
    ctx.lineTo(6, -3); ctx.lineTo(-6, -3); ctx.closePath();
    ctx.fill(); ctx.stroke();
    /* turret rotation hub */
    ctx.fillStyle = cHot;
    ctx.shadowColor = cHot; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(0, -8, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;

    /* === GATLING — 4 rotating barrels (animate) === */
    ctx.save();
    ctx.translate(0, -8);
    ctx.rotate(t * 6);  /* spinning */
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
    ctx.shadowColor = cHot; ctx.shadowBlur = 4;
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2;
      const ox = Math.cos(a) * 1.6;
      const oy = Math.sin(a) * 1.6;
      ctx.beginPath();
      ctx.moveTo(ox, oy); ctx.lineTo(ox, -10);
      ctx.stroke();
      /* muzzle ring */
      ctx.fillStyle = '#0a0612';
      ctx.beginPath(); ctx.arc(ox, -10, 0.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === SHIELDED VISOR (cockpit) — slit with reticle === */
    ctx.fillStyle = '#0a0612';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.rect(-4.5, -3, 9, 3);
    ctx.fill(); ctx.stroke();
    /* glowing visor strip */
    const visorGrad = ctx.createLinearGradient(-4.5, -3, 4.5, 0);
    visorGrad.addColorStop(0, cHot);
    visorGrad.addColorStop(0.5, '#ffffff');
    visorGrad.addColorStop(1, cHot);
    ctx.fillStyle = visorGrad;
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    ctx.fillRect(-4.0, -2.4, 8, 1.6);
    ctx.shadowBlur = 0;
    /* targeting bracket overlay */
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-3.5, -2.4); ctx.lineTo(-3.5, -1.0);
    ctx.moveTo(-2.0, -1.0); ctx.lineTo(-3.5, -1.0);
    ctx.moveTo( 3.5, -2.4); ctx.lineTo( 3.5, -1.0);
    ctx.moveTo( 2.0, -1.0); ctx.lineTo( 3.5, -1.0);
    ctx.stroke();

    /* === REACTOR PORT — pulsing belly orb === */
    const reactorPulse = 0.6 + 0.4 * Math.sin(t * 4);
    ctx.shadowColor = cHot; ctx.shadowBlur = 14 * reactorPulse;
    const rg = ctx.createRadialGradient(0, 6, 0, 0, 6, 4);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.4, cHot);
    rg.addColorStop(1, c + '00');
    ctx.fillStyle = rg;
    ctx.fillRect(-5, 1, 10, 10);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 6, 1.4 * reactorPulse, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    /* reactor frame */
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, 6, 3.0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 6, 4.5, 0, Math.PI * 2); ctx.stroke();

    /* === RIVET GRID on belly armor === */
    ctx.fillStyle = cHot;
    for (let r = 0; r < 2; r++) {
      for (let cl = -2; cl <= 2; cl++) {
        if (cl === 0 && r === 0) continue;  // don't put rivet on reactor
        ctx.beginPath();
        ctx.arc(cl * 2.4, 2 + r * 8, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* === EXHAUST STACKS — twin smokestacks at rear with puffing animation === */
    [-6, 6].forEach(ex => {
      /* stack body */
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.rect(ex - 1.6, 9, 3.2, 5);
      ctx.fill(); ctx.stroke();
      /* heat ring at top */
      ctx.strokeStyle = cHot; ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(ex, 9, 1.6, 0.6, 0, 0, Math.PI * 2); ctx.stroke();
      /* puffing exhaust above the stack */
      const puff = (Math.sin(t * 3 + ex) + 1) * 0.5;
      const eg = ctx.createRadialGradient(ex, 7 - puff * 3, 0, ex, 7 - puff * 3, 3);
      eg.addColorStop(0, cHot + 'cc');
      eg.addColorStop(1, '#00000000');
      ctx.fillStyle = eg;
      ctx.fillRect(ex - 3, 4 - puff * 3, 6, 6);
      /* main thruster glow at base */
      const tg = ctx.createLinearGradient(ex, 14, ex, 18);
      tg.addColorStop(0, cHot);
      tg.addColorStop(1, '#00000000');
      ctx.fillStyle = tg;
      ctx.fillRect(ex - 1.2, 14, 2.4, 5);
    });
  }

  /* ---------- MIRAGE — STEALTH INTERCEPTOR
     Forward-swept delta wings with spike tips, neon underglow strip,
     visor cockpit, holographic targeting reticle in front of nose,
     wing-tip thruster clusters, tail fin, holographic beam at nose.  */
  function drawMirage(ctx, P) {
    const { c, cHot, opp } = P;
    const t = performance.now() * 0.001;

    /* === HOLOGRAPHIC TARGETING RETICLE — pulses ahead of nose === */
    const recPulse = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.save();
    ctx.translate(0, -28);
    ctx.rotate(t * 1.2);
    ctx.strokeStyle = cHot;
    ctx.shadowColor = cHot; ctx.shadowBlur = 8;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = 0.35 + 0.4 * recPulse;
    /* outer brackets at 4 corners */
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx, sy]) => {
      const px = sx * 4, py = sy * 4;
      ctx.beginPath();
      ctx.moveTo(px, py - sy * 2); ctx.lineTo(px, py);
      ctx.lineTo(px - sx * 2, py);
      ctx.stroke();
    });
    /* center crosshair */
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-1.5, 0); ctx.lineTo(1.5, 0);
    ctx.moveTo(0, -1.5); ctx.lineTo(0, 1.5);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();

    /* === FORWARD-SWEPT DELTA WINGS — angle aggressively forward === */
    [-1, 1].forEach(s => {
      ctx.save();
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot; ctx.lineWidth = 1.1;
      ctx.shadowColor = cHot; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(s * 2, 2);
      ctx.lineTo(s * 22, -8);    /* leading edge swept FORWARD */
      ctx.lineTo(s * 24, -2);    /* sharp wingtip spike */
      ctx.lineTo(s * 20, 6);     /* trailing edge */
      ctx.lineTo(s * 5, 10);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      /* wing edge highlight */
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.45; ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(s * 3, 1); ctx.lineTo(s * 22, -8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      /* wing panel lines */
      ctx.strokeStyle = c; ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(s * 6, 2); ctx.lineTo(s * 16, -3);
      ctx.moveTo(s * 8, 5); ctx.lineTo(s * 17, 0);
      ctx.stroke();
      /* WING-TIP THRUSTER — single bright pulse on the spike tip */
      const flick = (Math.sin(t * 5 + s) + 1) * 0.5;
      const tg = ctx.createRadialGradient(s * 22, -2, 0, s * 22, -2, 2.4);
      tg.addColorStop(0, '#ffffff');
      tg.addColorStop(0.45, cHot);
      tg.addColorStop(1, '#00000000');
      ctx.fillStyle = tg;
      ctx.globalAlpha = 0.55 + 0.45 * flick;
      ctx.fillRect(s * 22 - 3, -5, 6, 6);
      ctx.globalAlpha = 1;
      /* tiny solid bead at the tip */
      ctx.fillStyle = cHot;
      ctx.shadowColor = cHot; ctx.shadowBlur = 4;
      ctx.beginPath(); ctx.arc(s * 22, -2, 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    });

    /* === SLEEK DART BODY — narrow, aggressive === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.5;
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.lineTo(2.0, -16);
    ctx.lineTo(2.8, -8);
    ctx.lineTo(3.6, 6);
    ctx.lineTo(2.4, 12);
    ctx.lineTo(-2.4, 12);
    ctx.lineTo(-3.6, 6);
    ctx.lineTo(-2.8, -8);
    ctx.lineTo(-2.0, -16);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;

    /* === NEON UNDERGLOW STRIP — animated belly light === */
    const glowPulse = 0.5 + 0.5 * Math.sin(t * 2.5);
    ctx.save();
    ctx.shadowColor = cHot; ctx.shadowBlur = 10 * glowPulse;
    const ug = ctx.createLinearGradient(0, -10, 0, 12);
    ug.addColorStop(0, '#00000000');
    ug.addColorStop(0.5, cHot + 'cc');
    ug.addColorStop(1, '#00000000');
    ctx.fillStyle = ug;
    ctx.fillRect(-1.2, -10, 2.4, 22);
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === VISOR COCKPIT — sleek single-piece, mirrored === */
    const visorGrad = ctx.createLinearGradient(0, -17, 0, -3);
    visorGrad.addColorStop(0, '#ffffff');
    visorGrad.addColorStop(0.3, cHot);
    visorGrad.addColorStop(0.7, c);
    visorGrad.addColorStop(1, '#0a0612');
    ctx.fillStyle = visorGrad;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(1.6, -14); ctx.lineTo(2.0, -4);
    ctx.lineTo(-2.0, -4); ctx.lineTo(-1.6, -14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.7;
    ctx.stroke();
    /* visor reflection sliver */
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(-0.8, -16); ctx.lineTo(0.4, -16);
    ctx.lineTo(0.6, -8); ctx.lineTo(-0.6, -8);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;

    /* === TAIL FIN between engines (vertical stabilizer) === */
    ctx.fillStyle = '#0a0612';
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0.8, 8);
    ctx.lineTo(0.8, 12);
    ctx.lineTo(-0.8, 12);
    ctx.lineTo(-0.8, 8);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    /* === NOSE NEEDLE + HOLOGRAPHIC BEAM === */
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(0, -25); ctx.lineTo(0.7, -20); ctx.lineTo(-0.7, -20);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    /* the hologram beam: faint cone projected forward */
    ctx.save();
    const beam = ctx.createLinearGradient(0, -24, 0, -32);
    beam.addColorStop(0, cHot + '60');
    beam.addColorStop(1, '#00000000');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-1.0, -24); ctx.lineTo(1.0, -24);
    ctx.lineTo(2.5, -32); ctx.lineTo(-2.5, -32);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    /* === TWIN AFTERBURNER CONES === */
    [-2.4, 2.4].forEach(ex => {
      const flick = 1 + 0.15 * Math.sin(t * 12 + ex);
      const eg = ctx.createLinearGradient(ex, 10, ex, 18 * flick);
      eg.addColorStop(0, '#ffffff');
      eg.addColorStop(0.4, cHot);
      eg.addColorStop(1, '#00000000');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.moveTo(ex - 1.0, 10);
      ctx.lineTo(ex + 1.0, 10);
      ctx.lineTo(ex + 0.4, 18 * flick);
      ctx.lineTo(ex - 0.4, 18 * flick);
      ctx.closePath(); ctx.fill();
    });
  }

  /* ---------- OMEN — ARCANE SUMMONER
     THREE concentric rotating mandala rings (different speeds, opposite
     directions), 6 floating orb satellites, large central prism core
     with light beams, runic sigil projection, 6 crystalline shards. */
  function drawOmen(ctx, P) {
    const { c, cHot, opp } = P;
    const t = performance.now() * 0.001;

    /* === OUTER RING — 12 chevrons, slow CCW === */
    ctx.save();
    ctx.rotate(-t * 0.45);
    ctx.strokeStyle = c + 'aa';
    ctx.shadowColor = c; ctx.shadowBlur = 8;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 22, Math.sin(a) * 22);
      ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === MIDDLE RING — 8 dashes, faster CW === */
    ctx.save();
    ctx.rotate(t * 0.85);
    ctx.strokeStyle = cHot;
    ctx.shadowColor = cHot; ctx.shadowBlur = 6;
    ctx.lineWidth = 1.0;
    for (let k = 0; k < 8; k++) {
      const a0 = k / 8 * Math.PI * 2;
      const a1 = a0 + 0.32;
      ctx.beginPath();
      ctx.arc(0, 0, 17, a0, a1);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === SHARDS — 6 crystalline spikes radiating outward === */
    ctx.save();
    ctx.rotate(t * 0.25);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#0a0612';
      ctx.strokeStyle = cHot;
      ctx.lineWidth = 0.9;
      ctx.shadowColor = cHot; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(-1.4, -10);
      ctx.lineTo(0, -22);
      ctx.lineTo(1.4, -10);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = cHot; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(0, -22, 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.restore();

    /* === HEXAGONAL HULL === */
    ctx.fillStyle = '#0e0820';
    ctx.strokeStyle = cHot; ctx.lineWidth = 1.6;
    ctx.shadowColor = cHot; ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * 12;
      const y = Math.sin(a) * 12;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;

    /* === STAR-OF-DAVID etched on hull === */
    ctx.strokeStyle = c + 'cc'; ctx.lineWidth = 0.7;
    for (let phase = 0; phase < 2; phase++) {
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * Math.PI * 2 + (phase ? Math.PI : 0) - Math.PI / 2;
        const x = Math.cos(a) * 8.5;
        const y = Math.sin(a) * 8.5;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
    }

    /* === FLOATING ORB SATELLITES === */
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 - Math.PI / 2 + t * 0.6;
      const r = 13.5 + Math.sin(t * 2 + k) * 1.0;
      const ox = Math.cos(a) * r;
      const oy = Math.sin(a) * r;
      const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, 2.4);
      og.addColorStop(0, '#ffffff');
      og.addColorStop(0.5, cHot);
      og.addColorStop(1, '#00000000');
      ctx.fillStyle = og;
      ctx.fillRect(ox - 2.4, oy - 2.4, 4.8, 4.8);
      ctx.fillStyle = cHot;
      ctx.beginPath(); ctx.arc(ox, oy, 0.9, 0, Math.PI * 2); ctx.fill();
    }

    /* === CENTRAL PRISM CORE === */
    const corePulse = 0.85 + 0.15 * Math.sin(t * 2);
    /* light beams */
    ctx.save();
    ctx.rotate(t * 1.4);
    ctx.shadowColor = cHot; ctx.shadowBlur = 14;
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 0.8;
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.restore();
    /* prism body */
    ctx.save();
    ctx.rotate(-t * 1.0);
    ctx.shadowColor = cHot; ctx.shadowBlur = 14 * corePulse;
    for (let k = 0; k < 6; k++) {
      const a0 = k / 6 * Math.PI * 2;
      const a1 = (k + 1) / 6 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a0) * 5, Math.sin(a0) * 5);
      ctx.lineTo(Math.cos(a1) * 5, Math.sin(a1) * 5);
      ctx.closePath();
      ctx.fillStyle = (k % 2 === 0) ? c : cHot;
      ctx.globalAlpha = 0.9;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(0, 0, 1.6 * corePulse, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === RUNIC SIGIL PROJECTION above the ship === */
    ctx.save();
    ctx.translate(0, -22);
    ctx.rotate(t * 0.5);
    const sigilA = 0.4 + 0.4 * (Math.sin(t * 1.5) + 1) * 0.5;
    ctx.strokeStyle = cHot;
    ctx.shadowColor = cHot; ctx.shadowBlur = 6;
    ctx.globalAlpha = sigilA;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -3); ctx.lineTo(2.6, 1.5); ctx.lineTo(-2.6, 1.5);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = cHot;
    ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.restore();

    /* === QUAD ENGINE BLOOMS at rear === */
    [-5, -2, 2, 5].forEach((ex, i) => {
      const flick = 0.7 + 0.3 * Math.sin(t * 4 + i);
      const eg = ctx.createRadialGradient(ex, 12, 0, ex, 12, 3 * flick);
      eg.addColorStop(0, '#ffffff');
      eg.addColorStop(0.4, cHot);
      eg.addColorStop(1, '#00000000');
      ctx.fillStyle = eg;
      ctx.fillRect(ex - 3, 10, 6, 7);
    });
  }

  /* ---------------- shared helpers ---------------- */
  function drawGem(ctx, gx, gy, gr, col) {
    ctx.shadowColor = col; ctx.shadowBlur = 12;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr * 1.6);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, col);
    g.addColorStop(1, col + '00');
    ctx.fillStyle = g;
    ctx.fillRect(gx - gr * 1.6, gy - gr * 1.6, gr * 3.2, gr * 3.2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(gx, gy, gr * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  function drawCockpit(ctx, x, y, rx, ry, c, cHot) {
    const cg = ctx.createRadialGradient(x, y - 2, 0, x, y, rx * 2);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.45, cHot);
    cg.addColorStop(1, c);
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = cHot; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  }
  function drawCore(ctx, x, y, c, cHot, phase) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(phase * 0.7);
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(0, -3.5); ctx.lineTo(2.0, 0); ctx.lineTo(0, 3.5); ctx.lineTo(-2.0, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -1.6); ctx.lineTo(0.9, 0); ctx.lineTo(0, 1.6); ctx.lineTo(-0.9, 0);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }
  function drawNoseTip(ctx, x, y, c, cHot, phase) {
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = cHot; ctx.shadowBlur = 12;
    ctx.fillStyle = cHot;
    ctx.beginPath(); ctx.arc(x, y - 1.6, 1.0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  /* boot — safe now that all top-level const/let are bound */
  whenReady(install);
})();
