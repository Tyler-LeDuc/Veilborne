'use strict';
/* =====================================================================
   VEILBORNE — ascension system (post-game scaling).

   Tracks how many times the player has beaten the game and unlocks
   harder "ascended" runs. After each completion, a new ascension tier
   becomes available. Each tier scales enemy + boss HP, bullet speed,
   fire rate, and score reward.

   Persistence: extends the existing localStorage save with `bestAscend`,
   the highest ascension level the player has cleared (-1 = never beaten).

   UI: adds an ASCEND button + level chooser to the title screen, only
   shown after the first completion. Adds a BEATEN tally to the meta.

   In-game: a small badge in the corner shows the current ascension
   level while playing an ascended run.
   ===================================================================== */

(function () {
  function ready() {
    return !!(window.GAME_API && typeof window.startGame === 'function' &&
              typeof window.spawnEnemy === 'function' &&
              typeof window.triggerEnding === 'function');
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
    const API = window.GAME_API;
    const GAME = API.GAME;

    /* ---------------- 1. PERSISTENCE ---------------- */
    /* Use a separate storage key so we can extend without touching the
       inline saveProgress/loadProgress functions. */
    const KEY = 'veilborne.ascend';

    /* default state */
    GAME.bestAscend  = -1;   // -1 = never beaten; 0+ = highest tier cleared
    GAME.ascendLevel =  0;   // tier for the current run
    GAME.ascendSel   =  1;   // currently selected tier on the title screen

    function save() {
      try {
        localStorage.setItem(KEY, JSON.stringify({
          bestAscend: GAME.bestAscend,
          ascendSel:  GAME.ascendSel,
        }));
      } catch (e) {}
    }
    function load() {
      try {
        const s = localStorage.getItem(KEY);
        if (!s) return;
        const o = JSON.parse(s);
        if (typeof o.bestAscend === 'number') GAME.bestAscend = o.bestAscend;
        if (typeof o.ascendSel  === 'number') GAME.ascendSel  = Math.max(1, o.ascendSel);
      } catch (e) {}
    }
    load();

    /* ---------------- 2. SCALING ---------------- */
    /* Per-tier scaling. Tier 0 = no change (normal run).
       Beyond that we layer HP, bullet speed, fire rate, and score. */
    function scaleFor(level) {
      const L = Math.max(0, level);
      return {
        hp:       1 + 0.28 * L,
        bossHp:   1 + 0.32 * L,
        bSpeed:   1 + 0.035 * L,
        fireRate: 1 / (1 + 0.04 * L),  // smaller cd = shoots faster
        score:    1 + 0.60 * L,        // reward unchanged — still worth ascending
        bDmgAdd:  L >= 5 ? 1 : 0,      // every shot hurts more — pushed from T3 to T5
      };
    }

    /* Wrap window.spawnEnemy — scale stats AFTER the original constructed
       the enemy. Skips sub-spawns (split children) so they aren't scaled twice. */
    if (typeof window.spawnEnemy === 'function' && !window.spawnEnemy.__ascendWrapped) {
      const _spawnEnemy = window.spawnEnemy;
      window.spawnEnemy = function (type, opts) {
        const e = _spawnEnemy(type, opts);
        if (!e) return e;
        if (opts && opts.fromSplit) return e;
        const L = GAME.ascendLevel || 0;
        if (L <= 0) return e;
        const s = scaleFor(L);
        e.hp      = e.hp      * s.hp;
        e.maxHp   = e.maxHp   * s.hp;
        if (typeof e.bulletSpeed === 'number') e.bulletSpeed *= s.bSpeed;
        if (typeof e.bulletDmg   === 'number') e.bulletDmg   += s.bDmgAdd;
        if (typeof e.fireRate    === 'number') e.fireRate    *= s.fireRate;
        if (typeof e.score       === 'number') e.score        = Math.round(e.score * s.score);
        return e;
      };
      window.spawnEnemy.__ascendWrapped = true;
    }

    /* Wrap window.spawnBoss — scale boss HP + score. The visible boss
       bar reads hp/maxHp as a ratio so it stays correct without a
       refresh call. */
    if (typeof window.spawnBoss === 'function' && !window.spawnBoss.__ascendWrapped) {
      const _spawnBoss = window.spawnBoss;
      window.spawnBoss = function (kind) {
        const b = _spawnBoss(kind);
        const L = GAME.ascendLevel || 0;
        if (b && L > 0) {
          const s = scaleFor(L);
          b.hp     = b.hp    * s.bossHp;
          b.maxHp  = b.maxHp * s.bossHp;
          if (typeof b.score === 'number') b.score = Math.round(b.score * s.score);
        }
        return b;
      };
      window.spawnBoss.__ascendWrapped = true;
    }

    /* ---------------- 3. WIN DETECTION ---------------- */
    /* Wrap triggerEnding — first time it fires per run, register the
       win at the current tier and bump bestAscend. */
    if (typeof window.triggerEnding === 'function' && !window.triggerEnding.__ascendWrapped) {
      const _triggerEnding = window.triggerEnding;
      window.triggerEnding = function (kind) {
        if (!GAME.endingChosen) {
          const L = GAME.ascendLevel || 0;
          if (L > GAME.bestAscend) {
            GAME.bestAscend = L;
            // bump suggested next tier so the title shows the new high
            GAME.ascendSel = Math.max(GAME.ascendSel, L + 1);
            save();
          }
        }
        return _triggerEnding(kind);
      };
      window.triggerEnding.__ascendWrapped = true;
    }

    /* ---------------- 4. RUN SETUP ---------------- */
    /* Wrap startGame — read pending ascendLevel from window.PENDING_ASCEND
       (set by title-screen buttons). Default = 0. */
    if (typeof window.startGame === 'function' && !window.startGame.__ascendWrapped) {
      const _startGame = window.startGame;
      window.startGame = function () {
        GAME.ascendLevel = (typeof window.PENDING_ASCEND === 'number')
          ? Math.max(0, window.PENDING_ASCEND) : 0;
        const r = _startGame.apply(this, arguments);
        // refresh in-game ascend badge after the HUD is built
        renderInGameBadge();
        return r;
      };
      window.startGame.__ascendWrapped = true;
    }

    /* ---------------- 5. TITLE SCREEN UI ---------------- */
    injectStyles();
    buildTitleUI();
    refreshTitleUI();

    /* observe title-screen visibility — keep the UI in sync after
       ending overlays close + redirect back to title. */
    setInterval(refreshTitleUI, 500);

    function injectStyles() {
      if (document.getElementById('ascend-css')) return;
      const css = document.createElement('style');
      css.id = 'ascend-css';
      css.textContent = `
        #ascend-block {
          margin-top: 12px;
          display: flex; flex-direction: column; align-items: center; gap: 8px;
          font-family: 'Orbitron', system-ui, sans-serif;
        }
        #ascend-block.hidden { display: none; }
        #ascend-row {
          display: flex; align-items: center; gap: 10px;
        }
        .ascend-step {
          width: 32px; height: 32px;
          background: rgba(8,3,14,0.55);
          border: 1px solid rgba(160,107,255,0.55);
          color: #d8c4ff;
          font-size: 16px; font-weight: 800;
          cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          transition: all 0.15s;
        }
        .ascend-step:hover {
          background: rgba(160,107,255,0.18);
          color: #ffffff;
          box-shadow: 0 0 18px rgba(160,107,255,0.55);
        }
        .ascend-step:disabled {
          opacity: 0.25; cursor: not-allowed;
        }
        #btn-ascend {
          padding: 14px 28px;
          background: linear-gradient(180deg, rgba(70,20,120,0.55), rgba(20,5,40,0.85));
          border: 1px solid rgba(160,107,255,0.7);
          color: #e9d8ff;
          font-family: 'Orbitron', system-ui, sans-serif;
          font-size: 14px; font-weight: 800;
          letter-spacing: 0.32em;
          cursor: pointer;
          text-shadow: 0 0 12px rgba(160,107,255,0.7);
          box-shadow: 0 0 30px rgba(160,107,255,0.30), inset 0 0 18px rgba(160,107,255,0.12);
          transition: all 0.18s;
        }
        #btn-ascend:hover {
          color: #ffffff;
          border-color: #ff7ad6;
          box-shadow: 0 0 50px rgba(255,122,214,0.55), inset 0 0 26px rgba(255,122,214,0.18);
        }
        #ascend-label {
          font-size: 10px; letter-spacing: 0.42em; color: #a06bff;
          text-shadow: 0 0 10px rgba(160,107,255,0.55);
        }
        #ascend-warn {
          font-size: 9px; letter-spacing: 0.30em; color: rgba(255,122,214,0.75);
          text-shadow: 0 0 8px rgba(255,46,184,0.45);
          font-family: 'Cinzel', serif;
          font-weight: 600; font-style: italic;
        }
        #ascend-beaten {
          font-size: 10px; letter-spacing: 0.34em; color: #ffe899;
          margin-top: 0.3rem;
          text-shadow: 0 0 8px rgba(255,232,153,0.55);
        }
        #ascend-ingame {
          position: fixed; top: 1.4vh; right: 1.4vh; z-index: 6;
          pointer-events: none;
          font-family: 'Orbitron', system-ui, sans-serif;
          font-size: 10px; letter-spacing: 0.34em; font-weight: 800;
          padding: 4px 10px;
          background: rgba(8,3,14,0.55);
          border: 1px solid rgba(160,107,255,0.55);
          backdrop-filter: blur(3px);
          color: #d8c4ff;
          text-shadow: 0 0 10px rgba(160,107,255,0.55);
          display: none;
        }
        #ascend-ingame.show { display: block; }
      `;
      document.head.appendChild(css);
    }

    function buildTitleUI() {
      const title = document.getElementById('title-screen');
      const beginBtn = document.getElementById('btn-begin');
      if (!title || !beginBtn) return;

      // BEATEN tally injected next to the meta block
      const meta = title.querySelector('.meta');
      if (meta && !document.getElementById('ascend-beaten')) {
        const div = document.createElement('div');
        div.id = 'ascend-beaten';
        meta.appendChild(div);
      }

      // ASCEND block with arrows + main button, placed after BEGIN
      if (!document.getElementById('ascend-block')) {
        const block = document.createElement('div');
        block.id = 'ascend-block';
        block.innerHTML = `
          <div id="ascend-label">ASCENDED</div>
          <div id="ascend-row">
            <button class="ascend-step" id="ascend-down">◀</button>
            <button id="btn-ascend" type="button">ASCEND ×1</button>
            <button class="ascend-step" id="ascend-up">▶</button>
          </div>
          <div id="ascend-warn">ENEMIES STRONGER · REWARDS GREATER</div>
        `;
        beginBtn.parentNode.insertBefore(block, beginBtn.nextSibling);
        document.getElementById('ascend-down').addEventListener('click', () => {
          GAME.ascendSel = Math.max(1, (GAME.ascendSel || 1) - 1);
          save();
          refreshTitleUI();
        });
        document.getElementById('ascend-up').addEventListener('click', () => {
          const cap = (GAME.bestAscend || 0) + 1;
          GAME.ascendSel = Math.min(cap, (GAME.ascendSel || 1) + 1);
          save();
          refreshTitleUI();
        });
        document.getElementById('btn-ascend').addEventListener('click', () => {
          window.PENDING_ASCEND = Math.max(1, GAME.ascendSel || 1);
          // mirror what the BEGIN button does — defer to the existing flow.
          beginBtn.click();
        });
      }

      // wrap the BEGIN button — clear PENDING_ASCEND so a normal click
      // gives a tier-0 run regardless of any prior ASCEND selection.
      // The ASCEND button sets a flag so its synthetic begin-click is
      // recognized and the pending tier preserved.
      if (!beginBtn.__ascendWrapped) {
        beginBtn.addEventListener('click', () => {
          if (!beginBtn.__viaAscend) window.PENDING_ASCEND = 0;
          beginBtn.__viaAscend = false;
        }, true);
        const ascBtn = document.getElementById('btn-ascend');
        if (ascBtn) {
          ascBtn.addEventListener('click', () => { beginBtn.__viaAscend = true; }, true);
        }
        beginBtn.__ascendWrapped = true;
      }
    }

    function refreshTitleUI() {
      const block   = document.getElementById('ascend-block');
      const beaten  = document.getElementById('ascend-beaten');
      const ascBtn  = document.getElementById('btn-ascend');
      const upBtn   = document.getElementById('ascend-up');
      const dnBtn   = document.getElementById('ascend-down');
      if (!block || !ascBtn) return;

      const best = GAME.bestAscend;        // -1 = never beaten
      const sel  = Math.max(1, GAME.ascendSel || 1);
      const cap  = (best >= 0) ? best + 1 : 0;
      const clamped = Math.min(Math.max(1, sel), Math.max(1, cap));
      if (GAME.ascendSel !== clamped) GAME.ascendSel = clamped;

      if (best < 0) {
        block.classList.add('hidden');
      } else {
        block.classList.remove('hidden');
        ascBtn.textContent = 'ASCEND ×' + clamped;
        if (upBtn) upBtn.disabled = clamped >= cap;
        if (dnBtn) dnBtn.disabled = clamped <= 1;
      }
      if (beaten) {
        if (best < 0) {
          beaten.textContent = '';
        } else {
          // best=0 → beaten once; best=1 → ×2; etc.
          beaten.textContent = 'BEATEN ×' + (best + 1);
        }
      }
    }

    /* ---------------- 6. IN-GAME BADGE ---------------- */
    let badge = null;
    function ensureBadge() {
      if (!badge) {
        badge = document.createElement('div');
        badge.id = 'ascend-ingame';
        document.body.appendChild(badge);
      }
      return badge;
    }
    function renderInGameBadge() {
      ensureBadge();
      const L = GAME.ascendLevel || 0;
      if (L > 0) {
        badge.textContent = 'ASCENDED ×' + L;
        badge.classList.add('show');
      } else {
        badge.classList.remove('show');
      }
    }
    setInterval(() => {
      try {
        // hide the badge when not actively playing the game
        if (!badge) ensureBadge();
        const playing = API.GAME && API.STATE &&
          (API.GAME.state === API.STATE.PLAYING ||
           API.GAME.state === API.STATE.STORY ||
           API.GAME.state === API.STATE.PAUSED ||
           API.GAME.state === API.STATE.CHOICE ||
           API.GAME.state === API.STATE.ENDING);
        const L = GAME.ascendLevel || 0;
        if (playing && L > 0) badge.classList.add('show');
        else badge.classList.remove('show');
      } catch (e) {}
    }, 250);

    console.log('[VEILBORNE] ascension system installed (best:', GAME.bestAscend, ')');
  }
})();
