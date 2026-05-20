'use strict';
/* =====================================================================
   VEILBORNE — HELD ITEMS SYSTEM
   ---------------------------------------------------------------------
   Two-slot pocket that the player can use on demand. Items come in two
   flavors:
     • USE   — finite charges, consumed on activate (smartbomb, shield,
               EMP, haste, burst, etc.)
     • PASS  — permanent passive while equipped (vampire ring, thorn
               amulet, glass eye)

   Player carries at most 2 items. Active slot is highlighted; rotate
   between slots with one key, fire the active item with another.

   Bindings (defaults):
     KeyZ        — USE active item (ignored on passives)
     KeyX        — ROTATE active slot
     Q (mouse R) — already used by overdrive, NOT this system

   API exposed on window:
     giveHeldItem(id)  — grants an item; lands in first empty slot,
                          or replaces the inactive slot if both full
     ITEMS             — registry of all defined items

   Items dropped in two ways:
     1. Stage-clear bonus — every stage clear, 1 random item granted.
     2. Spawn helper       — `spawnHeldItemPickup(x, y, id?)` for level
                              scripts (currently unused; future bait).
   ===================================================================== */
(function () {
  function ready() {
    return !!(window.GAME_API && window.GAME_API.player && window.GAME_API.GAME);
  }
  function whenReady(fn) {
    if (ready()) return fn();
    let tries = 0;
    const id = setInterval(() => {
      if (ready() || ++tries > 600) { clearInterval(id); if (ready()) fn(); }
    }, 50);
  }
  /* whenReady(install) is invoked at the bottom of this IIFE so all
     const/let bindings (ITEMS, installedAPI, etc.) are initialized
     before install() can synchronously fire and touch them. */

  /* =================================================================
     ITEM REGISTRY
     ================================================================= */
  /* ITEMS — kept tight at THREE distinct USE-only consumables.
     No passives (their effects are invisible and confusing).
     No starter grant. Players earn items only by killing elites and bosses,
     so each pickup is a clear reward and every drop is the same small set
     the player learns by sight. */
  const ITEMS = {
    smartbomb: {
      id: 'smartbomb',
      name: 'SMART BOMB',
      blurb: 'Wipes every enemy bullet. Hurts everything on screen.',
      icon: '✸',
      color: '#ff7e5f',
      type: 'use',
      uses: 1,
      activate: (api, p) => {
        const { bullets, enemies, GAME, particles, damageEnemy,
                shake, flashScreen, triggerOuterBurst } = api;
        bullets.forEach(b => { if (!b.friendly) b.dead = true; });
        enemies.forEach(e => { if (e.alive) damageEnemy(e, 50, p.pol); });
        if (GAME.bossActive && GAME.bossActive.alive) damageEnemy(GAME.bossActive, 80, p.pol);
        for (let i = 0; i < 90; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 200 + Math.random() * 320;
          particles.push({
            x: p.x, y: p.y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 0.5, max: 0.5, r: 1.5 + Math.random() * 2.5,
            color: i % 2 === 0 ? '#ff7e5f' : '#ffffff',
            type: 'spark',
          });
        }
        shake(20, 0.8);
        flashScreen('power', 220);
        triggerOuterBurst('#ff7e5f', 1.5, 1.0);
      },
    },
    ward: {
      id: 'ward',
      name: 'WARD',
      blurb: '3 seconds of full invulnerability. Slip through bullets.',
      icon: '⛨',
      color: '#80c0ff',
      type: 'use',
      uses: 1,
      activate: (api, p) => {
        p.invuln = Math.max(p.invuln, 3.0);
        p.haloTime = Math.max(p.haloTime, 3.0);
        api.flashScreen('power', 160);
        api.triggerOuterBurst('#80c0ff', 1.0, 0.8);
      },
    },
    burst: {
      id: 'burst',
      name: 'BURST',
      blurb: 'Fires a 360° ring of your bolts from your position.',
      icon: '✦',
      color: '#ffe14d',
      type: 'use',
      uses: 1,
      activate: (api, p) => {
        const { bullets } = api;
        const cHot = (api.pickColor && api.pickColor(p.pol, true)) || '#ffe14d';
        const c    = (api.pickColor && api.pickColor(p.pol)) || '#ffe14d';
        const N = 28;
        for (let i = 0; i < N; i++) {
          const a = i / N * Math.PI * 2;
          const sp = 360;
          bullets.push({
            friendly: true, kind: 'halberd',
            x: p.x, y: p.y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            pol: p.pol, color: cHot, edgeColor: c,
            r: 3, len: 14, wid: 4.6,
            dmg: (p.baseDmg || 4) * 0.85,
            life: 1.6, dead: false,
            trailColor: c, ghosts: [],
            pierce: 0, hitIds: new Set(),
          });
        }
        api.flashScreen('power', 100);
        api.triggerOuterBurst('#ffe14d', 1.2, 0.8);
      },
    },
  };
  window.ITEMS = ITEMS;

  /* =================================================================
     STATE — lives on player so it resets per run
     ================================================================= */
  let installedAPI = null;

  function initState(p) {
    p.heldItems  = [null, null];   /* slot 0 / slot 1 */
    p.activeSlot = 0;
    p.itemCD     = 0;              /* short post-use cooldown */
  }

  /* =================================================================
     CSS + DOM
     ================================================================= */
  function injectCSS() {
    if (document.getElementById('held-items-css')) return;
    const css = `
      /* Held-items lives INSIDE the right HUD panel (#hud-right) as a
         cartouche — no fixed positioning, no overlap with anything. */
      #held-items {
        display: none;
        gap: 0.4rem;
        font-family: 'Cinzel', serif;
        pointer-events: auto;
        margin-top: 0.4vw;
      }
      #held-items.visible { display: flex; justify-content: flex-end; }
      #held-items .slot {
        width: 3.4rem; height: 3.4rem;
        border: 2px solid rgba(0,229,255,0.55);
        background: linear-gradient(180deg, rgba(15,10,30,0.92), rgba(5,3,15,0.95));
        box-shadow: 0 0 14px rgba(0,229,255,0.18),
                    inset 0 0 8px rgba(0,229,255,0.06);
        position: relative;
        transition: border-color 0.12s, box-shadow 0.12s, transform 0.12s;
        cursor: help;
      }
      #held-items .slot.active {
        border-color: #00e5ff;
        box-shadow: 0 0 18px rgba(0,229,255,0.55),
                    inset 0 0 14px rgba(0,229,255,0.10);
        transform: scale(1.05);
      }
      #held-items .slot.empty .icon,
      #held-items .slot.empty .name,
      #held-items .slot.empty .uses,
      #held-items .slot.empty .pass { display: none; }
      #held-items .slot.empty {
        border-color: rgba(160,107,255,0.30);
        box-shadow: none;
      }
      #held-items .slot.empty::before {
        content: 'EMPTY';
        position: absolute; inset: 0;
        display: flex; align-items: center; justify-content: center;
        font-family: 'Orbitron', sans-serif;
        font-size: 0.55rem; letter-spacing: 0.32em;
        color: rgba(160,170,210,0.55);
      }
      #held-items .slot .icon {
        position: absolute; inset: 0;
        display: flex; align-items: center; justify-content: center;
        font-size: 1.8rem;
        text-shadow: 0 0 12px currentColor;
      }
      /* The redundant .name caption is hidden — tooltip shows the
         item name on hover, and the instruction bar lives below. */
      #held-items .slot .name { display: none; }
      #held-items .slot .uses {
        position: absolute; top: 2px; right: 4px;
        font-family: 'Orbitron', sans-serif;
        font-size: 0.62rem; font-weight: 800;
        color: #6ff5ff;
        text-shadow: 0 0 8px rgba(0,229,255,0.7);
      }
      #held-items .slot .pass {
        position: absolute; top: 2px; right: 4px;
        font-family: 'Orbitron', sans-serif;
        font-size: 0.5rem; letter-spacing: 0.18em;
        color: rgba(200,210,230,0.70);
      }
      #held-items .slot .key {
        position: absolute; bottom: 2px; left: 4px;
        font-family: 'Orbitron', sans-serif;
        font-size: 0.5rem; letter-spacing: 0.18em;
        color: rgba(160,170,210,0.55);
      }
      #held-items .slot.flash {
        animation: heldFlash 0.4s ease-out;
      }
      @keyframes heldFlash {
        0%   { transform: scale(1.30); box-shadow: 0 0 30px currentColor; }
        100% { transform: scale(1.05); }
      }
      /* --- TOOLTIP shown on slot hover -------------------------------- */
      #held-items .slot .tip {
        position: absolute; left: 50%; bottom: 110%;
        transform: translateX(-50%);
        min-width: 12rem; max-width: 16rem;
        padding: 0.6rem 0.8rem;
        background: linear-gradient(180deg, rgba(20,12,30,0.96), rgba(5,3,15,0.98));
        border: 1px solid rgba(0,229,255,0.45);
        box-shadow: 0 0 18px rgba(0,229,255,0.20);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.15s;
        z-index: 60;
        text-align: center;
      }
      #held-items .slot:hover .tip { opacity: 1; }
      #held-items .slot .tip .tname {
        font-family: 'Cinzel', serif; font-weight: 700;
        font-size: 0.8rem; letter-spacing: 0.32em;
        color: #d8f5ff;
        margin-bottom: 0.3rem;
      }
      #held-items .slot .tip .ttype {
        font-family: 'Orbitron', sans-serif;
        font-size: 0.5rem; letter-spacing: 0.32em;
        color: rgba(216,245,255,0.55);
        margin-bottom: 0.4rem;
      }
      #held-items .slot .tip .tblurb {
        font-family: 'Cinzel', serif; font-style: italic;
        font-size: 0.62rem; line-height: 1.5;
        color: rgba(216,245,255,0.92);
      }
      #held-items .slot .tip .tkey {
        font-family: 'Orbitron', sans-serif;
        font-size: 0.5rem; letter-spacing: 0.32em;
        color: rgba(160,170,210,0.85);
        margin-top: 0.5rem;
        padding-top: 0.4rem;
        border-top: 1px solid rgba(0,229,255,0.18);
      }
      #held-items .label-bar {
        position: absolute; left: 50%; bottom: -1.6rem;
        transform: translateX(-50%);
        font-family: 'Orbitron', sans-serif;
        font-size: 0.42rem; letter-spacing: 0.32em;
        color: rgba(160,170,210,0.55);
        white-space: nowrap;
        pointer-events: none;
      }
    `;
    const tag = document.createElement('style');
    tag.id = 'held-items-css'; tag.textContent = css;
    document.head.appendChild(tag);
  }

  function injectDOM() {
    if (document.getElementById('held-items')) return;
    /* find the right-HUD's COMBO cartouche so we can drop a small
       ITEMS section inside it — sits naturally between the existing
       PHASE/POWERS and the GRAZES/OVERKILLS rows. */
    const wrapper = document.createElement('div');
    wrapper.style.marginTop = '0.7vw';
    wrapper.innerHTML = `
      <div class="divider"></div>
      <div class="section-title right">ITEMS</div>
    `;
    const root = document.createElement('div');
    root.id = 'held-items';
    root.innerHTML = `
      <div class="slot empty" data-slot="0">
        <div class="icon"></div>
        <div class="name"></div>
        <div class="uses"></div>
        <div class="pass"></div>
        <div class="key">Z</div>
        <div class="tip">
          <div class="tname"></div>
          <div class="ttype"></div>
          <div class="tblurb"></div>
          <div class="tkey">[Z] USE</div>
        </div>
      </div>
      <div class="slot empty" data-slot="1">
        <div class="icon"></div>
        <div class="name"></div>
        <div class="uses"></div>
        <div class="pass"></div>
        <div class="key">X</div>
        <div class="tip">
          <div class="tname"></div>
          <div class="ttype"></div>
          <div class="tblurb"></div>
          <div class="tkey">[X] ROTATE TO ACTIVE</div>
        </div>
      </div>
    `;
    /* mount inside the right-side HUD's second cartouche (the COMBO/POWERS
       block) so it lives in the HUD area instead of floating over the
       playfield. Falls back to body if the HUD isn't present (paranoia). */
    const rightHud = document.getElementById('hud-right');
    const cart = rightHud && rightHud.querySelectorAll('.cartouche');
    const target = (cart && cart[cart.length - 1]) || document.body;
    target.appendChild(wrapper);
    target.appendChild(root);
    /* small key-hint label below the slots, inside the cartouche */
    const hint = document.createElement('div');
    hint.style.cssText = `
      margin-top: 0.4vw;
      font-family: 'Orbitron', sans-serif;
      font-size: 0.5vw; letter-spacing: 0.32em;
      color: rgba(160,170,210,0.55);
      text-align: right;
    `;
    hint.textContent = '[Z] USE   [X] ROTATE';
    target.appendChild(hint);
  }

  /* =================================================================
     RENDERING
     ================================================================= */
  function refresh(player) {
    const slots = document.querySelectorAll('#held-items .slot');
    slots.forEach((el, idx) => {
      const item = player.heldItems[idx];
      const active = idx === player.activeSlot;
      el.classList.toggle('active', active);
      el.classList.toggle('empty', !item);
      el.querySelector('.key').textContent = idx === 0 ? 'Z' : 'X';
      const tip = el.querySelector('.tip');
      const tname = el.querySelector('.tip .tname');
      const ttype = el.querySelector('.tip .ttype');
      const tblurb = el.querySelector('.tip .tblurb');
      const tkey  = el.querySelector('.tip .tkey');
      if (!item) {
        tname.textContent = 'EMPTY';
        ttype.textContent = '';
        tblurb.textContent = 'Clear a stage to find an item.';
        tkey.textContent = idx === 0 ? '[Z] USE' : '[X] ROTATE TO ACTIVE';
        return;
      }
      const def = ITEMS[item.id];
      const iconEl = el.querySelector('.icon');
      iconEl.textContent = def.icon;
      iconEl.style.color = def.color;
      el.querySelector('.name').textContent = def.name;
      const uses = el.querySelector('.uses');
      const pass = el.querySelector('.pass');
      if (def.type === 'use') {
        uses.textContent = String(item.charges);
        uses.style.display = '';
        pass.style.display = 'none';
      } else {
        uses.style.display = 'none';
        pass.textContent = 'PASS';
        pass.style.display = '';
      }
      /* tooltip content */
      tname.textContent = def.name;
      tname.style.color = def.color;
      ttype.textContent = def.type === 'use'
        ? `CONSUMABLE · ${item.charges} CHARGE${item.charges === 1 ? '' : 'S'} LEFT`
        : 'PASSIVE · ALWAYS ON';
      tblurb.textContent = def.blurb;
      if (def.type === 'use') {
        tkey.textContent = active ? '[Z] USE NOW' : '[X] ROTATE FIRST, THEN [Z]';
      } else {
        tkey.textContent = 'EQUIPPED · ROTATE TO SWAP IT OUT';
      }
    });
  }

  function flashSlot(idx) {
    const el = document.querySelector(`#held-items .slot[data-slot="${idx}"]`);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  /* =================================================================
     CORE LOGIC
     ================================================================= */
  function rotate(player) {
    if (!player) return;
    if (!player.heldItems || player.heldItems.length < 2) return;
    if (!player.heldItems[0] && !player.heldItems[1]) return;
    player.activeSlot = (player.activeSlot + 1) % 2;
    refresh(player);
    try { window.AUDIO && window.AUDIO.pickup && window.AUDIO.pickup(); } catch (e) {}
  }

  function useActive(player) {
    if (!player || !player.alive) return;
    if (player.itemCD > 0) return;
    const slot = player.heldItems[player.activeSlot];
    if (!slot) return;
    const def = ITEMS[slot.id];
    if (!def || def.type !== 'use') return;   // can't activate passives
    /* spend a charge */
    slot.charges -= 1;
    player.itemCD = 0.4;     // small global cooldown
    try { def.activate(installedAPI, player); }
    catch (e) { console.error('[HELD] activate failed:', e); }
    flashSlot(player.activeSlot);
    /* if depleted, remove */
    if (slot.charges <= 0) {
      player.heldItems[player.activeSlot] = null;
      try {
        if (typeof window.showToast === 'function') {
          window.showToast(def.name + ' SPENT', 'gold', 1100);
        }
      } catch (e) {}
    }
    refresh(player);
  }

  function give(player, id) {
    if (!ITEMS[id]) return false;
    const def = ITEMS[id];
    const slot = (def.type === 'use')
      ? { id, charges: def.uses || 1 }
      : { id };
    /* find empty slot */
    let target = -1;
    if (!player.heldItems[0]) target = 0;
    else if (!player.heldItems[1]) target = 1;
    else {
      /* both full — replace the INACTIVE slot (so an active passive doesn't get unequipped silently) */
      target = (player.activeSlot + 1) % 2;
      const old = player.heldItems[target];
      if (old) {
        const oldDef = ITEMS[old.id];
        if (oldDef && oldDef.type === 'pass' && oldDef.onUnequip) {
          try { oldDef.onUnequip(installedAPI, player); } catch (e) {}
        }
      }
    }
    player.heldItems[target] = slot;
    /* on-equip for passives */
    if (def.type === 'pass' && def.onEquip) {
      try { def.onEquip(installedAPI, player); } catch (e) {}
    }
    refresh(player);
    flashSlot(target);
    try {
      if (typeof window.showToast === 'function') {
        window.showToast(def.name + ' EQUIPPED', 'gold', 1300);
      }
      window.AUDIO && window.AUDIO.pickupBig && window.AUDIO.pickupBig();
    } catch (e) {}
    return true;
  }

  /* random item with weighted rarity */
  function randomItemId(player) {
    /* picks one of the three USE items uniformly at random */
    const ids = Object.keys(ITEMS);
    if (!ids.length) return null;
    return ids[Math.floor(Math.random() * ids.length)];
  }

  /* =================================================================
     INSTALL — wire keys, hooks, HUD
     ================================================================= */
  function install() {
    const api = window.GAME_API;
    installedAPI = api;
    const player = api.player;

    injectCSS();
    injectDOM();
    initState(player);
    refresh(player);

    /* expose helpers */
    window.giveHeldItem = function (id) { return give(player, id); };
    window.rotateHeldSlot = function () { rotate(player); };
    window.useActiveHeldItem = function () { useActive(player); };

    /* HUD VISIBILITY — only show during active play. Hidden on title,
       intro crawl, ship-select, story/lore overlays, pause, choice, dead. */
    const hudEl = document.getElementById('held-items');
    setInterval(() => {
      if (!hudEl) return;
      const st = api.GAME && api.GAME.state;
      const playing = st === (api.STATE && api.STATE.PLAYING);
      hudEl.classList.toggle('visible', !!playing);
    }, 120);

    /* --- keyboard bindings --- */
    document.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const playing = api.GAME && api.STATE
        ? api.GAME.state === api.STATE.PLAYING
        : true;
      if (!playing) return;
      if (e.code === 'KeyZ') { useActive(player); e.preventDefault(); }
      else if (e.code === 'KeyX') { rotate(player); e.preventDefault(); }
    });

    /* --- per-frame tick: cooldown decay, passive effects --- */
    setInterval(() => {
      if (!player.alive) return;
      if (player.itemCD > 0) player.itemCD = Math.max(0, player.itemCD - 0.05);

      /* VAMPIRE RING — heal every 12 kills */
      if (player._vamp && api.GAME) {
        const tot = api.GAME.totalKills || 0;
        const earned = tot - player._vamp.baseline;
        const before = player._vamp.kills;
        const heals = Math.floor(earned / 12);
        if (heals > before) {
          const need = heals - before;
          for (let i = 0; i < need; i++) {
            if (player.hp < player.maxHp) {
              player.hp += 1;
              if (window.AUDIO && window.AUDIO.pickup) try { window.AUDIO.pickup(); } catch (_) {}
            }
          }
          player._vamp.kills = heals;
          if (typeof window.updateHUD === 'function') window.updateHUD();
        }
      }
    }, 50);

    /* --- THORN AMULET — react when player.damage decrements HP --- */
    if (typeof player.damage === 'function') {
      const _dmg = player.damage.bind(player);
      player.damage = function () {
        const before = player.hp;
        _dmg();
        if (player._thorn && player.hp < before) {
          /* shockwave: damage all nearby + visual */
          const enemies = api.enemies || [];
          enemies.forEach(e => {
            if (!e.alive) return;
            const dx = e.x - player.x, dy = e.y - player.y;
            if (dx*dx + dy*dy < 110*110) {
              api.damageEnemy && api.damageEnemy(e, 26, player.pol);
            }
          });
          /* purple shockwave ring */
          (api.particles || []).push({
            x: player.x, y: player.y, vx: 0, vy: 0,
            life: 0.6, max: 0.6, r: 28,
            color: '#c870ff', type: 'ring',
          });
          api.shake && api.shake(8, 0.4);
        }
      };
    }

    /* --- GLASS EYE — double credits on stage clear --- */
    if (typeof window.endStage === 'function') {
      const _end = window.endStage;
      window.endStage = function () {
        if (player._glassEye && api.GAME) {
          /* small inline boost — scoring grants get bumped right at clear */
          api.GAME.score = (api.GAME.score || 0) + 250;
        }
        return _end.apply(this, arguments);
      };
    }

    /* --- LUCKY HALO — boost pickup drop chance on enemy kill ---
       Implemented by wrapping maybeDropPickup if accessible. Falls back
       to the in-game roll, with an extra 50% chance to re-roll when
       the equipped player has _luckyHalo set. */
    if (typeof window.maybeDropPickup === 'function') {
      const _drop = window.maybeDropPickup;
      window.maybeDropPickup = function (e) {
        if (player._luckyHalo && Math.random() < 0.5) {
          /* roll twice — first roll is independent, second adds chance */
          _drop.call(this, e);
        }
        return _drop.apply(this, arguments);
      };
    }

    /* --- ELITE KILL — chance to drop a held item on top of the
           normal pickup roll. Without this, items are nearly impossible
           to find mid-stage. */
    if (typeof window.killEnemy === 'function') {
      const _ke = window.killEnemy;
      window.killEnemy = function (e, byPol, silent) {
        const r = _ke.apply(this, arguments);
        if (e && e.elite && api.GAME && api.GAME.state === (api.STATE && api.STATE.PLAYING)) {
          /* 35% chance from any elite. luckyHalo bumps to 55%. */
          const chance = player._luckyHalo ? 0.55 : 0.35;
          if (Math.random() < chance) {
            const id = randomItemId(player);
            if (id) {
              /* small delay so it doesn't drown the elite-kill flash */
              setTimeout(() => give(player, id), 250);
            }
          }
        }
        return r;
      };
    }

    /* --- BOSS KILL — guaranteed item drop. Each boss is a major beat;
           the player should always walk away with something tangible. */
    if (typeof window.killEnemy === 'function') {
      const _ke2 = window.killEnemy;
      window.killEnemy = function (e, byPol, silent) {
        const wasBossAlive = e && e.isBoss && e.alive;
        const r = _ke2.apply(this, arguments);
        if (wasBossAlive) {
          /* Two items from a major boss (mini-boss = 1, final = 2) */
          const count = e.miniboss ? 1 : 2;
          for (let i = 0; i < count; i++) {
            setTimeout(() => {
              const id = randomItemId(player);
              if (id) give(player, id);
            }, 600 + i * 700);
          }
        }
        return r;
      };
    }

    /* --- RESET state on a new run (startGame wraps) ---
       No starter item: items must be EARNED by killing elites and
       bosses. Slots stay empty at game start so the player learns
       that the HUD lights up only when they earn something. */
    if (typeof window.startGame === 'function') {
      const _sg = window.startGame;
      window.startGame = function () {
        const result = _sg.apply(this, arguments);
        initState(player);
        refresh(player);
        return result;
      };
    }

    console.log('[VEILBORNE] held items system installed — Z=use, X=rotate');
  }

  /* boot — safe now that all top-level const/let are bound */
  whenReady(install);
})();
