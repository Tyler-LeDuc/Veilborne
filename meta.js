'use strict';
/* =====================================================================
   VEILBORNE — meta progression + ship select
   ---------------------------------------------------------------------
   Self-installs after window.GAME_API is exposed. Adds:

     1. SHIP SELECT — between title and run, pick from 6 distinct
        ship classes, each with unique stats and starting perks.
     2. META PROGRESSION — Credits earned per run persist via
        localStorage. Spend Credits to permanently unlock:
          * new ship classes
          * +HP / +DMG / +FIRE-RATE stat upgrades
          * start each run with a random bonus upgrade
     3. PASSIVE TRAITS — each ship has an always-on trait that
        layers on top of the chaos.js upgrade picker.

   Credits earn rule:
     credits_earned = floor(score / 100)   (already implemented inline)
   ===================================================================== */

(function () {
  function ready() { return !!(window.GAME_API && window.AUDIO); }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 400) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  /* whenReady(install) is invoked at the bottom of the IIFE, AFTER
     all const/let declarations (SHIPS, UNLOCKS, META) are initialized.
     If we called it here and GAME_API was already exposed, install()
     would fire synchronously and hit SHIPS before its const was bound,
     producing "Cannot access 'SHIPS' before initialization". */

  /* =========================================================
     SHIP CLASSES
     ========================================================= */
  /* SHIPS — each maps to a ships.js drawHull `kind` so the card preview
     AND the in-game ship use the same custom silhouette. */
  const SHIPS = {
    vael: {
      name: 'VAEL',           tag: 'BALANCED',
      desc: 'The original sky-rider. Ornate gothic hull, even stats.',
      cost: 0, accent: '#00e5ff',
      hullKind: 'paladin',
      stats: { hp: 3, fireRate: 0.18, baseDmg: 4 },
      starting: [],
      trait: null,
    },
    nova: {
      name: 'NOVA',           tag: 'GLASS CANNON',
      desc: 'Twin crescent blades. Fast, fragile, deadly. Bolts pierce.',
      cost: 500, accent: '#ff2eb8',
      hullKind: 'scythe',
      stats: { hp: 2, fireRate: 0.14, baseDmg: 6 },
      starting: ['pierce'],
      trait: { id: 'glass', label: 'GLASS CANNON', desc: '+50% dmg taken / +25% dmg dealt' },
    },
    juno: {
      name: 'JUNO',           tag: 'BULWARK',
      desc: 'Boxy fortress with twin turret barrels. Five lives, slow cadence.',
      cost: 750, accent: '#80c0ff',
      hullKind: 'bulwark',
      stats: { hp: 5, fireRate: 0.26, baseDmg: 3 },
      starting: ['shield'],
      trait: { id: 'bulwark', label: 'BULWARK', desc: 'Damage taken capped at 1' },
    },
    hex: {
      name: 'HEX',            tag: 'STORMCALLER',
      desc: 'A narrow dart. Relentless triple-stream of small bolts.',
      cost: 1200, accent: '#4ff5d6',
      hullKind: 'mirage',
      stats: { hp: 3, fireRate: 0.10, baseDmg: 2 },
      starting: ['twin', 'rapid'],
      trait: { id: 'storm', label: 'STORM', desc: 'Fire-rate +35% baseline' },
    },
    revenant: {
      name: 'REVENANT',       tag: 'BERSERKER',
      desc: 'Crescent twin-blade pyre. Stronger as the heart fades.',
      cost: 1500, accent: '#ff7e5f',
      hullKind: 'scythe',
      stats: { hp: 4, fireRate: 0.18, baseDmg: 4 },
      starting: ['berserk'],
      trait: { id: 'rage', label: 'RAGE', desc: 'Each missing heart = +25% dmg' },
    },
    oracle: {
      name: 'ORACLE',         tag: 'CONJURER',
      desc: 'Hexagonal mystic prism with rotating mandala. Twin drones.',
      cost: 2000, accent: '#c870ff',
      hullKind: 'omen',
      stats: { hp: 3, fireRate: 0.20, baseDmg: 4 },
      starting: ['homing'],
      trait: { id: 'conjurer', label: 'CONJURER', desc: 'Permanent twin drones' },
    },
  };

  /* COLOR_SWATCHES — players can recolor the chosen hull. Tints accents
     only; polarity (cyan/magenta) still drives bullet matching. */
  const COLOR_SWATCHES = [
    { hex:'#00e5ff', name:'CYAN'    },
    { hex:'#ff2eb8', name:'MAGENTA' },
    { hex:'#b8ff3d', name:'LIME'    },
    { hex:'#c870ff', name:'VIOLET'  },
    { hex:'#ff7e5f', name:'CORAL'   },
    { hex:'#4ff5d6', name:'MINT'    },
    { hex:'#ffe14d', name:'GOLD'    },
    { hex:'#80c0ff', name:'SKY'     },
  ];

  /* per-ship color choice persisted across runs */
  function getShipColor(shipId) {
    try {
      return localStorage.getItem('vb.shipColor.' + shipId);
    } catch (e) { return null; }
  }
  function setShipColor(shipId, hex) {
    try { localStorage.setItem('vb.shipColor.' + shipId, hex); } catch (e) {}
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

  /* =========================================================
     META UNLOCKS (permanent, costs credits)
     ========================================================= */
  const UNLOCKS = {
    ship_nova:     { kind: 'ship', id: 'nova',     cost: 500,  desc: 'Unlock NOVA — glass cannon' },
    ship_juno:     { kind: 'ship', id: 'juno',     cost: 750,  desc: 'Unlock JUNO — heavy bulwark' },
    ship_hex:      { kind: 'ship', id: 'hex',      cost: 1200, desc: 'Unlock HEX — stormcaller' },
    ship_revenant: { kind: 'ship', id: 'revenant', cost: 1500, desc: 'Unlock REVENANT — berserker' },
    ship_oracle:   { kind: 'ship', id: 'oracle',   cost: 2000, desc: 'Unlock ORACLE — conjurer' },
    boost_hp:      { kind: 'stat', stat: 'hp',      add: 1,    cost: 800, desc: '+1 STARTING LIFE (any ship)' },
    boost_dmg:     { kind: 'stat', stat: 'dmg',     mul: 1.10, cost: 600, desc: '+10% DAMAGE (any ship)' },
    boost_fire:    { kind: 'stat', stat: 'fire',    mul: 0.90, cost: 600, desc: '+10% FIRE-RATE (any ship)' },
    boost_credit:  { kind: 'stat', stat: 'credit',  mul: 1.25, cost: 400, desc: '+25% CREDITS earned per run' },
    boost_random:  { kind: 'stat', stat: 'random',  add: 1,    cost: 1000, desc: 'Start each run with 1 random upgrade' },
  };

  /* =========================================================
     SAVE / LOAD
     ========================================================= */
  const SAVE_KEY = 'veilborne.meta';
  function loadMeta() {
    try {
      const s = localStorage.getItem(SAVE_KEY);
      if (s) return JSON.parse(s);
    } catch (e) {}
    return { unlocked: {}, currentShip: 'vael' };
  }
  function saveMeta(m) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(m)); } catch (e) {}
  }
  let META = loadMeta();
  // Vael always unlocked
  META.unlocked.ship_vael = true;
  saveMeta(META);

  function isShipUnlocked(shipId) {
    return shipId === 'vael' || !!META.unlocked['ship_' + shipId];
  }

  /* =========================================================
     INSTALL
     ========================================================= */
  function install() {
    const API = window.GAME_API;
    injectCSS();
    injectShipSelectDOM();
    injectMetaShopDOM();
    wireTitleButtons(API);
    wrapStartGame(API);

    /* sync currency on the title screen each frame */
    setInterval(() => {
      try {
        const el = document.getElementById('title-frag');
        if (el && API.GAME) el.textContent = (API.GAME.fragments || 0).toLocaleString();
      } catch (e) {}
    }, 500);

    console.log('[VEILBORNE] meta progression + ship select installed');
  }

  /* =========================================================
     CSS
     ========================================================= */
  function injectCSS() {
    if (document.getElementById('meta-css')) return;
    const css = `
      #ship-select-overlay, #meta-shop-overlay {
        position: fixed; inset: 0; z-index: 1600;
        display: none; align-items: center; justify-content: center;
        background: radial-gradient(ellipse at center, rgba(8,3,20,0.84), rgba(2,1,8,0.96));
        backdrop-filter: blur(8px);
        font-family: 'Orbitron', system-ui, sans-serif;
        color: #f0e8d8;
      }
      #ship-select-overlay.show, #meta-shop-overlay.show { display: flex; }
      .meta-panel {
        max-width: 96vw; width: 1100px; padding: 24px 24px;
        text-align: center;
      }
      .meta-panel h2 {
        font-size: 18px; font-weight: 800; letter-spacing: 0.55em;
        color: #ffe199; margin-bottom: 6px;
        text-shadow: 0 0 22px rgba(255,225,153,0.6);
      }
      .meta-panel .sub {
        font-size: 11px; letter-spacing: 0.34em;
        color: rgba(245,196,106,0.85); margin-bottom: 22px;
      }
      .meta-panel .credit-banner {
        font-size: 13px; letter-spacing: 0.36em;
        color: #ffe199; margin-bottom: 22px;
      }
      .meta-panel .credit-banner b { font-weight: 800; font-size: 16px; }
      .ship-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 14px;
      }
      @media (max-width: 800px) { .ship-grid { grid-template-columns: repeat(2, 1fr); } }
      .ship-card {
        position: relative;
        padding: 16px 14px 14px 14px;
        cursor: pointer;
        background: rgba(20,10,30,0.85);
        border: 1px solid rgba(245,196,106,0.30);
        text-align: left;
        transition: all 0.18s ease;
        overflow: hidden;
      }
      .ship-card:hover { transform: translateY(-2px); border-color: #ffe199;
        box-shadow: 0 0 40px rgba(255,225,153,0.30); }
      .ship-card .ship-name {
        font-size: 18px; font-weight: 800; letter-spacing: 0.34em;
        margin-bottom: 4px;
      }
      .ship-card .ship-tag {
        font-size: 9px; letter-spacing: 0.40em;
        color: rgba(245,196,106,0.75); margin-bottom: 10px;
      }
      .ship-card .ship-desc {
        font-size: 10.5px; line-height: 1.5;
        color: rgba(240,232,216,0.82);
        font-family: 'Cinzel', serif; font-style: italic;
        margin-bottom: 10px; min-height: 32px;
      }
      .ship-card .ship-stats {
        font-size: 10px; letter-spacing: 0.18em;
        color: rgba(240,232,216,0.78);
        display: flex; gap: 14px; flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .ship-card .ship-stats .v { color: #ffe199; }
      .ship-card .ship-trait {
        font-size: 9.5px; letter-spacing: 0.20em;
        padding: 4px 8px;
        background: rgba(255,225,153,0.10);
        border-left: 2px solid #ffe199;
        color: rgba(245,196,106,0.95);
      }
      .ship-card.locked { opacity: 0.55; cursor: not-allowed; }
      .ship-card.locked:hover { transform: none;
        box-shadow: none; border-color: rgba(245,196,106,0.30); }
      .ship-card .ship-cost {
        position: absolute; top: 14px; right: 14px;
        font-size: 11px; font-weight: 800; letter-spacing: 0.30em;
        color: #ffe199;
      }
      .ship-card.affordable .ship-cost { color: #9bf2d6; }
      .ship-card.locked .ship-name { color: #888; }
      .ship-card .ship-unlocked-tag {
        position: absolute; top: 14px; right: 14px;
        font-size: 10px; letter-spacing: 0.30em;
        color: rgba(155,242,214,0.75);
      }
      .ship-card.selected {
        border-color: #6ff5ff;
        box-shadow: 0 0 36px rgba(0,229,255,0.45),
                    inset 0 0 24px rgba(0,229,255,0.10);
      }
      .ship-card .ship-preview {
        display: block;
        width: 120px; height: 120px;
        margin: 0 auto 8px auto;
        background: radial-gradient(ellipse at center,
                      rgba(0,229,255,0.05), transparent 70%);
        border-radius: 6px;
      }
      .color-row {
        display: flex;
        align-items: center; justify-content: center;
        gap: 0.6rem;
        margin: 14px 0 6px 0;
        flex-wrap: wrap;
      }
      .color-row .color-label {
        font-family: 'Orbitron', sans-serif;
        font-size: 0.62rem;
        letter-spacing: 0.34em;
        color: rgba(216,245,255,0.70);
        margin-right: 0.4rem;
      }
      .color-swatch {
        width: 1.8rem; height: 1.8rem;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.18);
        cursor: pointer;
        transition: transform 0.12s, border-color 0.12s, box-shadow 0.12s;
      }
      .color-swatch:hover { transform: scale(1.10); }
      .color-swatch.selected {
        border-color: #ffffff;
        box-shadow: 0 0 14px currentColor;
        transform: scale(1.18);
      }
      .meta-panel .actions {
        display: flex; gap: 14px; justify-content: center;
        margin-top: 20px;
      }
      .meta-btn {
        padding: 10px 22px;
        font-family: 'Orbitron', system-ui, sans-serif;
        font-size: 12px; font-weight: 800; letter-spacing: 0.4em;
        background: rgba(245,196,106,0.16);
        color: #ffe199;
        border: 1px solid rgba(245,196,106,0.50);
        cursor: pointer;
        transition: all 0.15s;
      }
      .meta-btn:hover { background: rgba(255,225,153,0.30);
        border-color: #ffe199; color: #fff5d8; }
      .meta-btn.ghost { background: transparent; color: rgba(240,232,216,0.65); }
      .shop-grid {
        display: grid; grid-template-columns: repeat(2, 1fr);
        gap: 12px;
      }
      .shop-row {
        padding: 12px 14px;
        background: rgba(20,10,30,0.85);
        border: 1px solid rgba(245,196,106,0.30);
        display: flex; align-items: center; justify-content: space-between;
        text-align: left;
      }
      .shop-row .label {
        font-size: 11px; letter-spacing: 0.30em;
        color: #f0e8d8;
      }
      .shop-row .price {
        font-size: 11px; letter-spacing: 0.30em;
        font-weight: 800; color: #ffe199;
      }
      .shop-row.owned { opacity: 0.45; }
      .shop-row.owned .price { color: #9bf2d6; }
      .shop-row.affordable { border-color: rgba(155,242,214,0.40); }
      .shop-row.affordable:hover { border-color: #9bf2d6;
        background: rgba(155,242,214,0.08); cursor: pointer; }
    `;
    const s = document.createElement('style');
    s.id = 'meta-css';
    s.textContent = css;
    document.head.appendChild(s);
  }

  /* =========================================================
     SHIP SELECT SCREEN
     ========================================================= */
  function injectShipSelectDOM() {
    if (document.getElementById('ship-select-overlay')) return;
    const ov = document.createElement('div');
    ov.id = 'ship-select-overlay';
    ov.innerHTML = `
      <div class="meta-panel">
        <h2>SELECT SHIP</h2>
        <div class="sub">CHOOSE A HULL · PICK A COLOR · LAUNCH</div>
        <div class="credit-banner">CREDITS: <b id="ship-credits">0</b></div>
        <div class="ship-grid" id="ship-grid"></div>
        <div class="color-row" id="color-row"></div>
        <div class="actions">
          <button class="meta-btn ghost" id="ship-shop-btn">UPGRADES</button>
          <button class="meta-btn" id="ship-launch-btn">LAUNCH</button>
        </div>
      </div>
    `;
    document.body.appendChild(ov);
  }

  /* keep ship preview canvases animating while the overlay is visible */
  let _previewRAF = null;
  function startPreviewLoop() {
    if (_previewRAF) return;
    const tick = () => {
      const ov = document.getElementById('ship-select-overlay');
      if (!ov || !ov.classList.contains('show')) {
        _previewRAF = null;
        return;
      }
      document.querySelectorAll('.ship-card canvas[data-kind]').forEach(cv => {
        drawShipPreview(cv, cv.dataset.kind, cv.dataset.accent);
      });
      _previewRAF = requestAnimationFrame(tick);
    };
    _previewRAF = requestAnimationFrame(tick);
  }
  function drawShipPreview(canvas, hullKind, accentHex) {
    const c2 = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    c2.clearRect(0, 0, w, h);
    /* faint backing halo */
    const grad = c2.createRadialGradient(w/2, h/2, 0, w/2, h/2, w * 0.55);
    grad.addColorStop(0, accentHex + '22');
    grad.addColorStop(1, '#00000000');
    c2.fillStyle = grad;
    c2.fillRect(0, 0, w, h);
    /* call ships.js draw function with our accent palette */
    if (typeof window.drawShipHull !== 'function') {
      c2.fillStyle = accentHex;
      c2.font = '11px Orbitron, sans-serif';
      c2.textAlign = 'center';
      c2.fillText('SHIPS.JS NOT LOADED', w/2, h/2);
      return;
    }
    const palette = {
      c: accentHex,
      cHot: lighten(accentHex, 0.30),
      opp: '#ff2eb8',
      accent: accentHex,
    };
    c2.save();
    c2.translate(w/2, h/2 + 4);
    c2.scale(2.2, 2.2);
    window.drawShipHull(hullKind, c2, palette);
    c2.restore();
  }

  function renderShipSelect(API) {
    const grid = document.getElementById('ship-grid');
    const credits = (API.GAME && API.GAME.fragments) || 0;
    document.getElementById('ship-credits').textContent = credits.toLocaleString();
    grid.innerHTML = '';
    Object.keys(SHIPS).forEach(id => {
      const ship = SHIPS[id];
      const unlocked = isShipUnlocked(id);
      const affordable = !unlocked && credits >= ship.cost;
      const card = document.createElement('div');
      card.className = 'ship-card' + (unlocked ? '' : ' locked')
                       + (affordable ? ' affordable' : '')
                       + (META.currentShip === id ? ' selected' : '');
      const traitLine = ship.trait ? `<div class="ship-trait">${ship.trait.label} — ${ship.trait.desc}</div>` : '';
      const startList = ship.starting && ship.starting.length
        ? ship.starting.map(s => s.toUpperCase()).join(' · ')
        : '—';
      const accent = (id === META.currentShip)
        ? (getShipColor(id) || ship.accent)
        : ship.accent;
      card.innerHTML = `
        ${unlocked ? '<div class="ship-unlocked-tag">UNLOCKED</div>'
                   : `<div class="ship-cost">${ship.cost} ◎</div>`}
        <canvas class="ship-preview" width="120" height="120"
                data-kind="${ship.hullKind || 'paladin'}"
                data-accent="${accent}"></canvas>
        <div class="ship-name" style="color:${accent}">${ship.name}</div>
        <div class="ship-tag">${ship.tag}</div>
        <div class="ship-desc">${ship.desc}</div>
        <div class="ship-stats">
          <span>HP <span class="v">${ship.stats.hp}</span></span>
          <span>FIRE <span class="v">${(60 / (ship.stats.fireRate * 60)).toFixed(1)}/s</span></span>
          <span>DMG <span class="v">${ship.stats.baseDmg}</span></span>
          <span>STARTING <span class="v">${startList}</span></span>
        </div>
        ${traitLine}
      `;
      card.addEventListener('click', () => {
        if (!unlocked) {
          if (credits >= ship.cost) {
            // unlock!
            API.GAME.fragments = (API.GAME.fragments || 0) - ship.cost;
            META.unlocked['ship_' + id] = true;
            META.currentShip = id;
            saveMeta(META);
            try { saveProgressInline(API); } catch (e) {}
            renderShipSelect(API);
            try { window.AUDIO.pickupBig && window.AUDIO.pickupBig(); } catch (e) {}
          } else {
            // shake
            card.animate([
              { transform: 'translateX(0)' }, { transform: 'translateX(-6px)' },
              { transform: 'translateX(6px)' }, { transform: 'translateX(0)' },
            ], { duration: 200 });
            try { window.AUDIO.absorb && window.AUDIO.absorb(); } catch (e) {}
          }
          return;
        }
        META.currentShip = id;
        saveMeta(META);
        renderShipSelect(API);
        try { window.AUDIO.pickup && window.AUDIO.pickup(); } catch (e) {}
      });
      grid.appendChild(card);
    });

    /* ----- color picker row ----- */
    const cr = document.getElementById('color-row');
    if (cr) {
      const currentShip = META.currentShip || 'vael';
      const currentColor = getShipColor(currentShip) || (SHIPS[currentShip] || SHIPS.vael).accent;
      cr.innerHTML = '<div class="color-label">COLOR</div>';
      COLOR_SWATCHES.forEach(co => {
        const sw = document.createElement('div');
        sw.className = 'color-swatch' + (co.hex.toLowerCase() === currentColor.toLowerCase() ? ' selected' : '');
        sw.style.background = co.hex;
        sw.style.color = co.hex;
        sw.dataset.hex = co.hex;
        sw.dataset.name = co.name;
        sw.title = co.name;
        sw.addEventListener('click', () => {
          setShipColor(currentShip, co.hex);
          renderShipSelect(API);
          try { window.AUDIO.pickup && window.AUDIO.pickup(); } catch (e) {}
        });
        cr.appendChild(sw);
      });
    }

    /* kick off preview animation loop */
    startPreviewLoop();
  }

  /* =========================================================
     META SHOP — permanent stat unlocks
     ========================================================= */
  function injectMetaShopDOM() {
    if (document.getElementById('meta-shop-overlay')) return;
    const ov = document.createElement('div');
    ov.id = 'meta-shop-overlay';
    ov.innerHTML = `
      <div class="meta-panel">
        <h2>UPGRADES</h2>
        <div class="sub">SPEND CREDITS · PERMANENT</div>
        <div class="credit-banner">CREDITS: <b id="shop-credits">0</b></div>
        <div class="shop-grid" id="shop-grid"></div>
        <div class="actions">
          <button class="meta-btn ghost" id="shop-back-btn">BACK</button>
        </div>
      </div>
    `;
    document.body.appendChild(ov);
  }

  function renderMetaShop(API) {
    const grid = document.getElementById('shop-grid');
    const credits = (API.GAME && API.GAME.fragments) || 0;
    document.getElementById('shop-credits').textContent = credits.toLocaleString();
    grid.innerHTML = '';
    Object.keys(UNLOCKS).filter(k => !k.startsWith('ship_')).forEach(key => {
      const u = UNLOCKS[key];
      const owned = !!META.unlocked[key];
      const affordable = !owned && credits >= u.cost;
      const row = document.createElement('div');
      row.className = 'shop-row' + (owned ? ' owned' : '')
                      + (affordable ? ' affordable' : '');
      row.innerHTML = `
        <div class="label">${u.desc}</div>
        <div class="price">${owned ? 'OWNED' : `${u.cost} ◎`}</div>
      `;
      row.addEventListener('click', () => {
        if (owned) return;
        if (credits < u.cost) {
          row.animate([
            { transform: 'translateX(0)' }, { transform: 'translateX(-4px)' },
            { transform: 'translateX(4px)' }, { transform: 'translateX(0)' },
          ], { duration: 180 });
          return;
        }
        API.GAME.fragments -= u.cost;
        META.unlocked[key] = true;
        saveMeta(META);
        try { saveProgressInline(API); } catch (e) {}
        renderMetaShop(API);
        try { window.AUDIO.pickupBig && window.AUDIO.pickupBig(); } catch (e) {}
      });
      grid.appendChild(row);
    });
  }

  function saveProgressInline(API) {
    // call the inline saveProgress() if it's available
    if (typeof window.saveProgress === 'function') window.saveProgress();
  }

  /* =========================================================
     TITLE BUTTON HOOK
     ========================================================= */
  function wireTitleButtons(API) {
    const beginBtn = document.getElementById('btn-begin');
    if (!beginBtn) return;

    // Replace the existing handler by intercepting in capture phase.
    // We don't remove the original listener; instead we hide the title
    // screen ourselves, show ship select, and let the user launch from
    // there into the inline beginBtn flow.
    beginBtn.addEventListener('click', (ev) => {
      // Stop propagation so the inline handler doesn't run yet.
      ev.stopImmediatePropagation();
      ev.preventDefault();
      // hide title, show ship select
      document.getElementById('title-screen').classList.add('hidden');
      document.getElementById('ship-select-overlay').classList.add('show');
      try { window.AUDIO.init && window.AUDIO.init(); } catch (e) {}
      renderShipSelect(API);
    }, true);  // <-- capture phase

    // ship select buttons
    document.getElementById('ship-launch-btn').addEventListener('click', () => {
      document.getElementById('ship-select-overlay').classList.remove('show');
      // now run the original BEGIN flow
      runBeginFlow(API);
    });
    document.getElementById('ship-shop-btn').addEventListener('click', () => {
      document.getElementById('ship-select-overlay').classList.remove('show');
      document.getElementById('meta-shop-overlay').classList.add('show');
      renderMetaShop(API);
    });
    document.getElementById('shop-back-btn').addEventListener('click', () => {
      document.getElementById('meta-shop-overlay').classList.remove('show');
      document.getElementById('ship-select-overlay').classList.add('show');
      renderShipSelect(API);
    });
  }

  function runBeginFlow(API) {
    // mirror what the inline btn-begin handler does
    try { window.AUDIO.init && window.AUDIO.init(); } catch (e) {}
    try { window.AUDIO.resume && window.AUDIO.resume(); } catch (e) {}
    document.getElementById('title-screen').classList.add('hidden');
    if (window.titleAnimRequest) {
      cancelAnimationFrame(window.titleAnimRequest);
      window.titleAnimRequest = null;
    }
    if (API.STATE && API.GAME) API.GAME.state = API.STATE.INTRO;
    if (typeof window.playIntroCrawl === 'function') {
      window.playIntroCrawl(() => window.startGame());
    } else if (typeof window.startGame === 'function') {
      window.startGame();
    }
  }

  /* =========================================================
     APPLY SHIP TRAITS + STAT BOOSTS at startGame
     ========================================================= */
  function wrapStartGame(API) {
    if (typeof window.startGame !== 'function') return;
    if (window.startGame.__metaWrapped) return;
    const _start = window.startGame;
    window.startGame = function () {
      const result = _start.apply(this, arguments);
      try { applyShipAndMeta(API); } catch (e) { console.error('[VEILBORNE] meta apply failed:', e); }
      return result;
    };
    window.startGame.__metaWrapped = true;
  }

  function applyShipAndMeta(API) {
    const p = API.player;
    if (!p) return;
    const shipId = META.currentShip || 'vael';
    const ship = SHIPS[shipId] || SHIPS.vael;

    // ---- ship base stats ----
    p.maxHp = ship.stats.hp;
    p.hp = ship.stats.hp;
    p.fireRate = ship.stats.fireRate;
    p.baseFireRate = ship.stats.fireRate;
    p.baseDmg = ship.stats.baseDmg;
    p.baseDmgInit = ship.stats.baseDmg;

    // ---- ship starting upgrades ----
    if (ship.starting && ship.starting.length) {
      ship.starting.forEach(key => applyShipUpgrade(p, key));
    }

    // ---- ship trait flag ----
    p.shipTrait = ship.trait ? ship.trait.id : null;

    // ---- custom hull + accent color (drawPlayer reads these) ----
    p.shipKind  = ship.hullKind || 'paladin';
    p.shipColor = getShipColor(shipId) || ship.accent || null;

    // ---- meta stat boosts ----
    const u = META.unlocked;
    if (u.boost_hp)  { p.maxHp += UNLOCKS.boost_hp.add;  p.hp = p.maxHp; }
    if (u.boost_dmg) p.baseDmg = p.baseDmg * UNLOCKS.boost_dmg.mul;
    if (u.boost_fire) {
      p.fireRate = Math.max(0.025, p.fireRate * UNLOCKS.boost_fire.mul);
      p.baseFireRate = p.fireRate;
    }
    if (u.boost_random) {
      // pick a random upgrade from the chaos.js pool
      const pool = ['twin','pierce','shield','rapid','damage','homing','magnet'];
      const k = pool[Math.floor(Math.random() * pool.length)];
      applyShipUpgrade(p, k);
    }

    // ---- HUD refresh ----
    if (typeof window.updateHUD === 'function') window.updateHUD();

    // ---- toast banner ----
    if (typeof window.showToast === 'function') {
      window.showToast(`SHIP: ${ship.name}`, 'gold', 1800);
    }
  }

  function applyShipUpgrade(p, key) {
    switch (key) {
      case 'twin':
      case 'tripleStream':
        if (p.mods) p.mods.tripleStream = true;
        p.tripleStream = true;
        break;
      case 'pierce':
        if (p.mods) p.mods.pierce = true;
        p.pierce = true;
        break;
      case 'shield':
        p.maxHp = Math.min(8, (p.maxHp || 3) + 1);
        p.hp = p.maxHp;
        break;
      case 'rapid':
        p.fireRate = Math.max(0.025, (p.fireRate || 0.18) * 0.65);
        p.baseFireRate = p.fireRate;
        break;
      case 'damage':
        p.baseDmg = (p.baseDmg || 4) * 1.40;
        break;
      case 'homing':
        p.homing = true;
        break;
      case 'magnet':
        p.magnetMul = (p.magnetMul || 1) * 1.85;
        break;
      case 'berserk':
        p.berserk = true;
        break;
    }
  }

  /* =========================================================
     SHIP TRAIT BEHAVIOR HOOKS
     Some traits need per-tick logic (RAGE damage scaling, GLASS
     CANNON dmg taken, BULWARK damage cap). We poll the player.
     ========================================================= */
  setInterval(() => {
    try {
      const A = window.GAME_API;
      if (!A || !A.player || !A.player.alive) return;
      if (!A.GAME || !A.STATE || A.GAME.state !== A.STATE.PLAYING) return;
      const p = A.player;

      // RAGE — REVENANT — damage scales with missing HP
      if (p.shipTrait === 'rage') {
        const missing = Math.max(0, (p.maxHp || 3) - (p.hp || 0));
        const mul = 1 + missing * 0.25;
        if (!p._ragePrevMul) p._ragePrevMul = 1;
        // adjust baseDmg by the delta
        p.baseDmg = (p.baseDmg / p._ragePrevMul) * mul;
        p._ragePrevMul = mul;
      }

      // GLASS CANNON — NOVA — already +25% dmg dealt baseline; bake-in via
      // a one-time multiplier on baseDmg (handled below — flag init)
      if (p.shipTrait === 'glass' && !p._glassApplied) {
        p._glassApplied = true;
        p.baseDmg *= 1.25;
      }
    } catch (e) {}
  }, 200);

  /* boot — safe now that all top-level const/let are bound */
  whenReady(install);
})();
