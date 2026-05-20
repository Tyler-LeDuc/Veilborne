'use strict';
/* =====================================================================
   VEILBORNE — UPGRADE WIRING
   ---------------------------------------------------------------------
   chaos.js's expansion-pack upgrades (splinter, volley, kindle, requiem,
   siphon, aegis, regen, cloak, carapace, timepocket, phaseDodge, gust)
   only set flags on the player. This file is the missing layer that
   actually READS those flags and produces gameplay effects.

   Each effect hooks via a wrapped function on window or on the player.
   Loaded after held_items.js and ships_anim.js so its wrappers sit
   outermost on the relevant methods.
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

  function install() {
    const api    = window.GAME_API;
    const player = api.player;

    /* =================================================================
       FIRE-TIME effects: SPLINTER, VOLLEY
       Wrap player.fire so AFTER the normal shot the new effects layer on.
       ================================================================= */
    if (typeof player.fire === 'function') {
      const _fire = player.fire.bind(player);
      let splinterCount = 0;
      player.fire = function () {
        _fire();
        const cHot = (window.pickColor && window.POL)
          ? window.pickColor(this.pol, true) : '#6ff5ff';
        const c = (window.pickColor && window.POL)
          ? window.pickColor(this.pol) : '#00e5ff';
        const baseDmg = this.baseDmg || 4;

        /* SPLINTER — every 4th shot, fan a 5-bolt cone of small sparks */
        if (this.splinter) {
          splinterCount++;
          if (splinterCount % 4 === 0) {
            const N = 5, sp = 480, spread = 0.55;
            for (let i = 0; i < N; i++) {
              const a = -Math.PI / 2 + (i - (N - 1) / 2) * (spread / (N - 1));
              api.bullets.push({
                friendly: true, kind: 'halberd',
                x: this.x, y: this.y - 4,
                vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                pol: this.pol, color: cHot, edgeColor: c,
                r: 2.2, len: 8, wid: 3.2,
                dmg: baseDmg * 0.45,
                life: 1.4, dead: false,
                trailColor: c, ghosts: [],
                pierce: 0, hitIds: new Set(),
              });
            }
            api.particles.push({
              x: this.x, y: this.y - 6, vx: 0, vy: 0,
              life: 0.25, max: 0.25, r: 10, color: cHot, type: 'ring',
            });
          }
        }

        /* VOLLEY — also push 2 horizontal side-bolts on every shot */
        if (this.volley) {
          const sideSp = 380;
          for (const dir of [-1, 1]) {
            api.bullets.push({
              friendly: true, kind: 'halberd',
              x: this.x + dir * 8, y: this.y - 6,
              vx: dir * sideSp * 0.55, vy: -sideSp * 0.85,
              pol: this.pol, color: cHot, edgeColor: c,
              r: 2.4, len: 9, wid: 3.4,
              dmg: baseDmg * 0.55,
              life: 1.6, dead: false,
              trailColor: c, ghosts: [],
              pierce: 0, hitIds: new Set(),
            });
          }
        }
      };
    }

    /* =================================================================
       DAMAGE-TIME effects:
         AEGIS    — chance to skip damage entirely
         CARAPACE — extra parry chance, stacks
         CLOAK    — after-hit invuln boost
         THORN    — already wired in held_items.js (passive item)
       ================================================================= */
    if (typeof player.damage === 'function') {
      const _dmg = player.damage.bind(player);
      player.damage = function () {
        if (this.invuln > 0 || !this.alive || this.warpTime > 0) return _dmg();
        /* AEGIS + CARAPACE roll — both add to a single parry roll */
        const parryChance = (this.aegisChance || 0) + (this.carapace ? 0.30 : 0);
        if (parryChance > 0 && Math.random() < parryChance) {
          /* PARRY — flash, brief invuln, no HP loss */
          this.invuln = Math.max(this.invuln, 0.6);
          api.flashScreen && api.flashScreen('swap', 100);
          /* small ring particle */
          api.particles && api.particles.push({
            x: this.x, y: this.y, vx: 0, vy: 0,
            life: 0.4, max: 0.4, r: 22,
            color: '#80c0ff', type: 'ring',
          });
          if (window.AUDIO && window.AUDIO.absorb) try { window.AUDIO.absorb(); } catch (_) {}
          if (typeof window.showToast === 'function') {
            try { window.showToast('PARRY', 'gold', 700); } catch (_) {}
          }
          return;
        }
        const beforeHp = this.hp;
        _dmg();
        if (this.hp < beforeHp && this.cloakAfterHit) {
          /* CLOAK — extra invuln window after hit */
          this.invuln = Math.max(this.invuln, 1.5);
        }
      };
    }

    /* =================================================================
       SIPHON — refund power on every friendly hit
       Wrap window.damageEnemy. The 5th arg `_silent` (and others) means
       we should detect calls coming from the player's bolts. We use a
       simple flag: if byPol matches the player's pol AND the enemy was
       alive before damage was dealt, treat it as a player hit.
       ================================================================= */
    if (typeof window.damageEnemy === 'function') {
      const _de = window.damageEnemy;
      window.damageEnemy = function (e, dmg, byPol, isChain, silent) {
        const wasAlive = !!(e && e.alive);
        const r = _de.apply(this, arguments);
        if (wasAlive && player.siphon && byPol === player.pol) {
          player.power = Math.min(player.powerMax || 100, (player.power || 0) + 0.3);
        }
        return r;
      };
    }

    /* =================================================================
       REQUIEM — on kill, spawn an AoE damage ring around the corpse
       Wrap window.killEnemy.
       ================================================================= */
    if (typeof window.killEnemy === 'function') {
      const _ke = window.killEnemy;
      window.killEnemy = function (e, byPol, silent) {
        const r = _ke.apply(this, arguments);
        if (player.requiem && e) {
          const radius = 36;
          (api.enemies || []).forEach(other => {
            if (!other.alive || other === e) return;
            const dx = other.x - e.x, dy = other.y - e.y;
            if (dx*dx + dy*dy < radius*radius) {
              try { _de(other, 16, player.pol, false, true); }
              catch (_) {}
            }
          });
          api.particles && api.particles.push({
            x: e.x, y: e.y, vx: 0, vy: 0,
            life: 0.4, max: 0.4, r: radius,
            color: '#c870ff', type: 'ring',
          });
        }
        return r;
      };
      /* keep a reference to damageEnemy for requiem fallback */
      var _de = window.damageEnemy;
    }

    /* =================================================================
       SWAP-TIME effects: TIMEPOCKET, GUST
       Wrap player.swapPolarity.
       ================================================================= */
    if (typeof player.swapPolarity === 'function') {
      const _sw = player.swapPolarity.bind(player);
      let tpCount = 0;
      player.swapPolarity = function () {
        _sw();
        /* TIMEPOCKET — every 20th swap, ~2s slowmo */
        if (this.timepocket) {
          tpCount++;
          if (tpCount % 20 === 0) {
            if (typeof window.SLOWMO_UNTIL !== 'undefined') {
              window.SLOWMO_UNTIL = performance.now() + 2000;
            }
            api.flashScreen && api.flashScreen('swap', 140);
            if (typeof window.showToast === 'function') {
              try { window.showToast('TIME POCKET', 'gold', 1100); } catch (_) {}
            }
          }
        }
        /* GUST — nudge ~60px upward (toward enemies) on each swap */
        if (this.gustOnSwap) {
          this.y = Math.max(20, this.y - 60);
          api.particles && api.particles.push({
            x: this.x, y: this.y + 22, vx: 0, vy: 0,
            life: 0.3, max: 0.3, r: 14,
            color: '#b8ff3d', type: 'ring',
          });
        }
      };
    }

    /* =================================================================
       STAGE-START effects: REGEN
       Wrap window.startStage.
       ================================================================= */
    if (typeof window.startStage === 'function') {
      const _ss = window.startStage;
      window.startStage = function (n) {
        const r = _ss.apply(this, arguments);
        if (player.stageRegen && player.stageRegen > 0) {
          const heal = Math.min(
            player.stageRegen,
            (player.maxHp || 3) - (player.hp || 0)
          );
          if (heal > 0) {
            player.hp += heal;
            if (typeof window.updateHUD === 'function') window.updateHUD();
            if (typeof window.showToast === 'function') {
              try { window.showToast('+' + heal + ' EMBER REGEN', 'gold', 900); } catch (_) {}
            }
          }
        }
        return r;
      };
    }

    /* =================================================================
       PHASE DODGE — extend dodge invuln when phaseDodge is set.
       Wrap player.tryDodge so right after dodge engages we boost invuln.
       (The base dodge already grants ~0.37s. This pushes it to ~0.55s
       and lets you slip through tight bullet chains.)
       ================================================================= */
    if (typeof player.tryDodge === 'function') {
      const _td = player.tryDodge.bind(player);
      player.tryDodge = function () {
        const wasIdle = this.dodgeCD <= 0 && this.dodgeTime <= 0 && this.alive;
        _td();
        if (wasIdle && this.dodgeTime > 0 && this.phaseDodge) {
          this.invuln = Math.max(this.invuln, this.dodgeMax + 0.20);
        }
      };
    }

    /* =================================================================
       KINDLE — bullets gain damage with travel distance.
       We tag friendly bullets with a kindle multiplier at fire time
       (set in player.fire wrap above? No — we'll do it here lazily by
       wrapping bullets.push if kindle is enabled isn't safe; instead
       run a per-frame tick that boosts dmg once for kindled bullets).
       ================================================================= */
    let kindleTickT = 0;
    setInterval(() => {
      if (!player.kindle) return;
      const bs = api.bullets || [];
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i];
        if (!b || !b.friendly || b.dead) continue;
        if (b._kindleApplied) continue;
        if (b._kindleAge === undefined) b._kindleAge = 0;
        b._kindleAge += 0.05;
        /* after 0.4s of flight, give it a 1.5x damage bump */
        if (b._kindleAge >= 0.4) {
          b.dmg *= 1.5;
          b._kindleApplied = true;
          /* visual: brighten the trail color */
          b.color = '#ffffff';
        }
      }
    }, 50);

    console.log('[VEILBORNE] upgrade wiring installed — splinter/volley/kindle/requiem/siphon/aegis/cloak/carapace/regen/timepocket/phaseDodge/gust');
  }

  whenReady(install);
})();
