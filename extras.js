'use strict';
/* =====================================================================
   VEILBORNE — extras module
   ---------------------------------------------------------------------
   Self-installs after window.GAME_API is exposed. Adds polish &
   wiring for upgrades that chaos.js sets but the inline game code
   doesn't natively read:

     1. ACTIVE-PERK HUD STRIP — small badges showing every active
        upgrade so the player can see their build at a glance.
     2. PICKUP MAGNET — when TIDE PULL is picked, in-flight pickups
        (and soul orbs) drift toward the player at increased radius.
     3. CHRONO TILT ON SWAP — every polarity swap briefly slows time
        when CHRONO TILT upgrade is active.
     4. PLAYER HOMING BOLTS — when GHOST AIM is picked, normal
        forward bolts curve gently toward the nearest enemy.
     5. KILLSTREAK BONUS POPUP — a "+x SCORE STREAK" indicator
        when 5+ enemies die within ~1.2s.
     6. STAGE-CLEAR SUMMARY — bonus stat lines after each stage.
   ===================================================================== */

(function () {
  function ready() {
    return !!(window.GAME_API && window.AUDIO);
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
    const API = window.GAME_API;

    /* ---------------- 1. ACTIVE-PERK HUD STRIP ---------------- */
    injectPerkStripCSS();
    const strip = document.createElement('div');
    strip.id = 'extras-perk-strip';
    document.body.appendChild(strip);

    const PERK_DEFS = {
      tripleStream:    { icon: '⚔', label: 'SPREAD',     tone: 'gold' },
      pierce:          { icon: '◆', label: 'PIERCE',     tone: 'violet' },
      homing:          { icon: '⊕', label: 'HOMING',     tone: 'rose' },
      berserk:         { icon: '⚜', label: 'BERSERK',    tone: 'rose' },
      lifeSteal:       { icon: '♥', label: 'LIFESTEAL',  tone: 'rose' },
      chrono:          { icon: '◷', label: 'SLOW-MO',    tone: 'cyan' },
      magnet:          { icon: '◎', label: 'MAGNET',     tone: 'gold' },
      reflect:         { icon: '◉', label: 'REFLECT',    tone: 'violet' },
      ascendant:       { icon: '✧', label: 'ASCEND',     tone: 'gold' },
      crit:            { icon: '✕', label: 'CRIT',       tone: 'gold' },
      ricochet:        { icon: '↻', label: 'RICOCHET',   tone: 'cyan' },
      executioner:     { icon: '✝', label: 'EXEC',       tone: 'rose' },
      thunder:         { icon: '⚡', label: 'THUNDER',    tone: 'violet' },
      vampireShell:    { icon: '☥', label: 'VAMPIRE',    tone: 'rose' },
      killBloom:       { icon: '✿', label: 'BLOOM',      tone: 'gold' },
      rampage:         { icon: '⟁', label: 'RAMPAGE',    tone: 'rose' },
      eclipseSwap:     { icon: '◐', label: 'ECLIPSE',    tone: 'violet' },
      doubleTap:       { icon: '⤓', label: 'DOUBLE-TAP', tone: 'gold' },
      glassLattice:    { icon: '◇', label: 'GLASS',      tone: 'rose' },
      flux:            { icon: '~', label: 'FLUX',       tone: 'cyan' },
    };

    function readPerks() {
      const p = API.player;
      if (!p) return [];
      const list = [];
      if ((p.mods && p.mods.tripleStream) || p.tripleStream) list.push('tripleStream');
      if ((p.mods && p.mods.pierce)        || p.pierce)        list.push('pierce');
      if (p.homing)               list.push('homing');
      if (p.berserk)              list.push('berserk');
      if (p.lifestealEnabled)     list.push('lifeSteal');
      if (p.chronoOnSwap)         list.push('chrono');
      if ((p.magnetMul || 1) > 1) list.push('magnet');
      if ((p.reflectCharges || 0) > 0) list.push('reflect');
      if ((p.ascendantThreshold || 5) < 5) list.push('ascendant');
      if ((p.critChance || 0) > 0) list.push('crit');
      if ((p.ricochet || 0) > 0)   list.push('ricochet');
      if (p.executioner)           list.push('executioner');
      if (p.thunder)               list.push('thunder');
      if ((p.vampireShellChance || 0) > 0) list.push('vampireShell');
      if (p.killBloom)             list.push('killBloom');
      if (p.rampage)               list.push('rampage');
      if (p.eclipseSwap)           list.push('eclipseSwap');
      if (p.doubleTap)             list.push('doubleTap');
      if (p.fluxSlowmo)            list.push('flux');
      return list;
    }

    function renderPerks() {
      const perks = readPerks();
      const want = perks.join('|');
      if (strip.dataset.last === want) return;
      strip.dataset.last = want;
      strip.innerHTML = '';
      perks.forEach(k => {
        const def = PERK_DEFS[k];
        if (!def) return;
        const b = document.createElement('div');
        b.className = 'extras-perk tone-' + def.tone;
        b.innerHTML = `<span class="ico">${def.icon}</span><span class="lab">${def.label}</span>`;
        strip.appendChild(b);
      });
    }

    setInterval(renderPerks, 250);

    /* ---------------- 2. PICKUP MAGNET ----------------
       Each tick, pickups within the player's magnet radius drift
       toward the player. The radius scales with p.magnetMul
       (1.0 baseline; 1.85 after TIDE PULL).                          */
    setInterval(() => {
      try {
        if (!API.player || !API.player.alive) return;
        if (!API.GAME || !API.STATE) return;
        if (API.GAME.state !== API.STATE.PLAYING) return;
        const p = API.player;
        const mul = p.magnetMul || 1;
        if (mul <= 1) return; // no magnet active — skip
        const baseR = 60;
        const r = baseR * mul;
        const r2 = r * r;
        const pull = 220 * mul;
        const dt = 0.05;
        const list = API.pickups; // top-level array exposed via getter
        if (Array.isArray(list)) {
          for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (!it) continue;
            const dx = p.x - it.x, dy = p.y - it.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > r2) continue;
            const d = Math.sqrt(d2) || 1;
            it.x += (dx / d) * pull * dt;
            it.y += (dy / d) * pull * dt;
          }
        }
      } catch (e) { /* swallow — never break the loop */ }
    }, 50);

    /* ---------------- 3. CHRONO TILT ON SWAP ----------------
       Wrap player.swapPolarity so every swap nudges SLOWMO_UNTIL
       forward when chronoOnSwap flag is set.                         */
    if (API.player && typeof API.player.swapPolarity === 'function') {
      const _swap = API.player.swapPolarity.bind(API.player);
      API.player.swapPolarity = function () {
        const wasAlive = this.alive;
        const wasWarping = this.warpTime > 0;
        const result = _swap();
        if (this.chronoOnSwap && wasAlive && !wasWarping) {
          // target SLOWMO_UNTIL is a global on window; safe-set it
          try {
            const cur = (typeof window.SLOWMO_UNTIL === 'number') ? window.SLOWMO_UNTIL : 0;
            const target = performance.now() + 350;
            window.SLOWMO_UNTIL = Math.max(cur, target);
          } catch (e) {}
        }
        return result;
      };
    }

    /* ---------------- 4. PLAYER HOMING BOLTS ----------------
       Patch each tick: any friendly bullet that the player just fired
       gets b.homing=true and a target. We tag with b._extrasHomed so
       we don't repeatedly modify the same bullet.                    */
    setInterval(() => {
      try {
        if (!API.player || !API.player.alive || !API.player.homing) return;
        if (!API.GAME || !API.STATE) return;
        if (API.GAME.state !== API.STATE.PLAYING) return;
        const list = API.bullets;
        if (!Array.isArray(list)) return;
        // PERF: only home a small number of new bullets per tick — homing
        // every brand-new bullet on a fast-fire build was thrashing CPU.
        let touched = 0;
        const MAX_PER_TICK = 8;
        for (let i = list.length - 1; i >= 0 && touched < MAX_PER_TICK; i--) {
          const b = list[i];
          if (!b || !b.friendly || b._extrasHomed) continue;
          if (b.kind !== 'halberd') continue;       // skip lasers / tide blasts
          if (b.homing) { b._extrasHomed = true; continue; }
          // pick nearest enemy as target
          const target = pickNearestEnemy(b.x, b.y);
          if (target) {
            b.homing = true;
            b.target = target;
          }
          b._extrasHomed = true;
          touched++;
        }
      } catch (e) {}
    }, 100);

    /* ---------------- 4b. BULLET-COUNT SAFETY CAP ----------------
       Hard cap to prevent runaway. If the bullet array somehow blows
       past PERF_BULLET_CAP, drop the OLDEST entries first (they're
       at the front of the array because new bullets push to the end).
       Friendly bullets are kept preferentially over enemy bullets.   */
    const PERF_BULLET_CAP = 320;
    const PERF_PARTICLE_CAP = 700;
    setInterval(() => {
      try {
        const blist = API.bullets;
        if (Array.isArray(blist) && blist.length > PERF_BULLET_CAP) {
          // First pass — drop enemy bullets from the front
          let i = 0, dropped = 0;
          while (i < blist.length && blist.length - dropped > PERF_BULLET_CAP) {
            if (blist[i] && !blist[i].friendly) {
              blist[i].dead = true;
              dropped++;
            }
            i++;
          }
          // Second pass — if STILL over, drop oldest friendlies too
          i = 0;
          while (i < blist.length && blist.length - dropped > PERF_BULLET_CAP) {
            if (blist[i] && !blist[i].dead) {
              blist[i].dead = true;
              dropped++;
            }
            i++;
          }
        }
        const plist = API.particles;
        if (Array.isArray(plist) && plist.length > PERF_PARTICLE_CAP) {
          // simply truncate the oldest particles
          plist.splice(0, plist.length - PERF_PARTICLE_CAP);
        }
      } catch (e) {}
    }, 500);

    function pickNearestEnemy(x, y) {
      const list = API.enemies;
      if (!Array.isArray(list)) return null;
      let nearest = null, nd = Infinity;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e || !e.alive) continue;
        const dx = e.x - x, dy = e.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < nd) { nd = d2; nearest = e; }
      }
      return nearest;
    }

    /* ---------------- 5. KILLSTREAK BONUS POPUP ----------------
       Watch for rapid kill bursts. Every time GAME.totalKills jumps
       by >= 5 within ~1.2s, flash a "STREAK ×N" toast and award
       bonus score.                                                   */
    let lastKillsSeen = 0;
    let streakWindow = [];
    setInterval(() => {
      try {
        if (!API.GAME || !API.STATE) return;
        if (API.GAME.state !== API.STATE.PLAYING) return;
        const totalKills = API.GAME.totalKills || 0;
        const delta = totalKills - lastKillsSeen;
        if (delta > 0) {
          const now = performance.now();
          for (let i = 0; i < delta; i++) streakWindow.push(now);
          // drop kills older than 1.2s
          while (streakWindow.length && streakWindow[0] < now - 1200) {
            streakWindow.shift();
          }
          if (streakWindow.length >= 5) {
            const n = streakWindow.length;
            const bonus = Math.min(2000, 50 * n * n);
            API.GAME.score = (API.GAME.score || 0) + bonus;
            const labels = { 5: 'PENTA', 6: 'HEXA', 7: 'HEPTA', 8: 'OCTA', 9: 'NOVA', 10: 'FRENZY' };
            const label = labels[Math.min(10, n)] || 'OBLITERATE';
            try { API.showToast(`${label} STREAK +${bonus}`, 'gold', 1400); } catch (e) {}
            // reset window so we don't toast every frame
            streakWindow = [];
          }
        }
        lastKillsSeen = totalKills;
      } catch (e) {}
    }, 80);

    /* ---------------- 6. STAGE-CLEAR SUMMARY ----------------
       Wrap window.endStage to fire a one-shot summary toast each
       stage with kills/grazes/chain.                                 */
    if (typeof window.endStage === 'function' && !window.endStage.__extrasWrapped) {
      const _endStage = window.endStage;
      let lastSummaryStage = 0;
      window.endStage = function () {
        const result = _endStage.apply(this, arguments);
        try {
          const enemiesList = API.enemies;
          if (Array.isArray(enemiesList) && enemiesList.some(e => e && e.alive)) return result;
          const stage = (API.GAME && API.GAME.stage) || 0;
          if (stage === lastSummaryStage) return result;
          lastSummaryStage = stage;
          if (stage >= 1 && stage <= 3) {
            const k = API.GAME.killsThisStage || 0;
            const g = API.GAME.grazeThisStage || 0;
            const c = API.GAME.maxChainThisStage || 1;
            setTimeout(() => {
              try {
                API.showToast(`KILLS ${k}  ·  GRAZES ${g}  ·  CHAIN ${c}`, 'gold', 2200);
              } catch (e) {}
            }, 800);
          }
        } catch (e) {}
        return result;
      };
      window.endStage.__extrasWrapped = true;
    }

    console.log('[VEILBORNE] extras (perks HUD, magnet, chrono, homing, streak) installed');
  }

  function injectPerkStripCSS() {
    if (document.getElementById('extras-perk-css')) return;
    const css = `
      #extras-perk-strip {
        position: fixed; bottom: 1.4vh; left: 50%; transform: translateX(-50%);
        z-index: 5; pointer-events: none;
        display: flex; gap: 7px;
        font-family: 'Orbitron', system-ui, sans-serif;
        font-size: 10px; letter-spacing: 0.30em; font-weight: 800;
      }
      .extras-perk {
        display: flex; align-items: center; gap: 5px;
        padding: 4px 8px;
        background: rgba(8,3,14,0.55);
        border: 1px solid rgba(245,196,106,0.35);
        backdrop-filter: blur(3px);
        color: #f5c46a;
        text-shadow: 0 0 8px rgba(245,196,106,0.55);
        animation: perkSlideIn 0.4s ease-out;
      }
      .extras-perk .ico { font-size: 13px; line-height: 1; }
      .extras-perk .lab { letter-spacing: 0.36em; }
      .extras-perk.tone-rose   { border-color: rgba(255,91,138,0.50);  color: #ff5b8a; text-shadow: 0 0 10px rgba(255,91,138,0.55); }
      .extras-perk.tone-violet { border-color: rgba(160,107,255,0.55); color: #a06bff; text-shadow: 0 0 10px rgba(160,107,255,0.55); }
      .extras-perk.tone-cyan   { border-color: rgba(155,242,214,0.55); color: #9bf2d6; text-shadow: 0 0 10px rgba(155,242,214,0.55); }
      .extras-perk.tone-gold   { border-color: rgba(245,196,106,0.50); color: #f5c46a; text-shadow: 0 0 10px rgba(245,196,106,0.55); }
      @keyframes perkSlideIn {
        from { opacity: 0; transform: translateY(8px) scale(0.85); }
        to   { opacity: 1; transform: translateY(0) scale(1); }
      }
    `;
    const s = document.createElement('style');
    s.id = 'extras-perk-css';
    s.textContent = css;
    document.head.appendChild(s);
  }
})();
