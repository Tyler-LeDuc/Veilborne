'use strict';
/* =====================================================================
   VEILBORNE — chaos & between-level upgrade system
   ---------------------------------------------------------------------
   Self-installs after the inline script exposes window.GAME_API.
   Adds:
     1. Between-level UPGRADE OVERLAY — 3 unique choices per transition.
     2. CHAOS MANAGER — periodically triggers extra mid-stage spectacles
        and enemy waves so every level feels packed.
     3. New spawn helpers — denser, more varied formations.
   ===================================================================== */

(function () {
  /* ------------------------------------------------------------- */
  /*  wait until window.GAME_API and window.AUDIO are available     */
  /* ------------------------------------------------------------- */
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
    const AUDIO = window.AUDIO;

    /* ===================================================
       1.  STYLE INJECTION  (upgrade overlay + chaos toast)
       =================================================== */
    const style = document.createElement('style');
    style.textContent = `
      #chaos-upgrade-overlay {
        position: fixed; inset: 0; z-index: 1500;
        display: none; align-items: center; justify-content: center;
        background: radial-gradient(ellipse at center, rgba(8,3,20,0.78), rgba(2,1,8,0.94));
        backdrop-filter: blur(6px);
        font-family: 'Orbitron', system-ui, sans-serif;
        color: #f0e8d8;
        animation: chaosFadeIn 0.5s ease-out;
      }
      #chaos-upgrade-overlay.show { display: flex; }
      @keyframes chaosFadeIn { from { opacity: 0; } to { opacity: 1; } }
      #chaos-upgrade-overlay .panel {
        max-width: 92vw; width: 720px; padding: 26px 22px;
        text-align: center;
      }
      #chaos-upgrade-overlay h2 {
        font-size: 14px; font-weight: 800; letter-spacing: 0.42em;
        color: #6ff5ff; margin-bottom: 6px;
        text-shadow: 0 0 22px rgba(255,225,153,0.5);
      }
      #chaos-upgrade-overlay .sub {
        font-size: 11px; letter-spacing: 0.3em;
        color: rgba(0,229,255,0.8); margin-bottom: 24px;
      }
      #chaos-upgrade-overlay .row {
        display: flex; gap: 16px; justify-content: center; flex-wrap: wrap;
      }
      #chaos-upgrade-overlay .card {
        flex: 1 1 200px; max-width: 240px;
        padding: 18px 14px; cursor: pointer;
        background: rgba(20,10,30,0.85);
        border: 1px solid rgba(0,229,255,0.35);
        box-shadow: 0 0 30px rgba(160,107,255,0.10);
        transition: all 0.18s ease;
        position: relative; overflow: hidden;
      }
      #chaos-upgrade-overlay .card::before {
        content: ''; position: absolute; inset: 0;
        background: linear-gradient(135deg, transparent 50%, rgba(0,229,255,0.10));
        opacity: 0; transition: opacity 0.18s;
      }
      #chaos-upgrade-overlay .card:hover {
        transform: translateY(-3px);
        border-color: #6ff5ff;
        box-shadow: 0 0 50px rgba(255,225,153,0.45),
                    0 0 90px rgba(255,46,184,0.22);
      }
      #chaos-upgrade-overlay .card:hover::before { opacity: 1; }
      #chaos-upgrade-overlay .card .icon {
        font-size: 28px; margin-bottom: 10px;
        color: #6ff5ff;
        text-shadow: 0 0 18px currentColor;
      }
      #chaos-upgrade-overlay .card .name {
        font-size: 13px; font-weight: 800;
        letter-spacing: 0.32em;
        margin-bottom: 8px;
      }
      #chaos-upgrade-overlay .card .desc {
        font-size: 10.5px; line-height: 1.55;
        color: rgba(240,232,216,0.75);
        font-family: 'Cinzel', serif;
        font-weight: 400;
        letter-spacing: 0.04em;
      }
      #chaos-upgrade-overlay .card.rare .icon { color: #ff2eb8; }
      #chaos-upgrade-overlay .card.rare      { border-color: rgba(255,46,184,0.45); }
      #chaos-upgrade-overlay .card.legend .icon { color: #a06bff; }
      #chaos-upgrade-overlay .card.legend     { border-color: rgba(160,107,255,0.55); }
      #chaos-upgrade-overlay .skip {
        margin-top: 22px; font-size: 10px;
        letter-spacing: 0.32em;
        color: rgba(240,232,216,0.50);
        cursor: pointer; padding: 8px;
      }
      #chaos-upgrade-overlay .skip:hover { color: #f0e8d8; }
      #chaos-toast {
        position: fixed; top: 22px; left: 50%; transform: translateX(-50%);
        z-index: 1400; pointer-events: none;
        font-family: 'Orbitron', system-ui, sans-serif;
        font-size: 11px; font-weight: 800;
        letter-spacing: 0.42em; color: #6ff5ff;
        text-shadow: 0 0 18px rgba(255,225,153,0.7);
        opacity: 0; transition: opacity 0.4s;
      }
      #chaos-toast.show { opacity: 1; }
    `;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = 'chaos-upgrade-overlay';
    overlay.innerHTML = `
      <div class="panel">
        <h2 id="chaos-upgrade-title">CHOOSE YOUR PATH</h2>
        <div class="sub" id="chaos-upgrade-sub">A NEW POWER STIRS</div>
        <div class="row" id="chaos-upgrade-row"></div>
        <div class="skip" id="chaos-upgrade-skip">SKIP — TAKE NOTHING</div>
      </div>
    `;
    document.body.appendChild(overlay);

    const chaosToast = document.createElement('div');
    chaosToast.id = 'chaos-toast';
    document.body.appendChild(chaosToast);

    function flashChaosToast(msg, ms) {
      chaosToast.textContent = msg;
      chaosToast.classList.add('show');
      clearTimeout(flashChaosToast._t);
      flashChaosToast._t = setTimeout(() => chaosToast.classList.remove('show'), ms || 1700);
    }

    /* ===================================================
       2.  UPGRADE DEFINITIONS
       Each upgrade has: name, desc, rarity, icon, apply()
       =================================================== */
    /* helper: safely modify the player without ever crashing the game.
       The inline game reads player.mods.tripleStream / .pierce — older
       versions of this file set the wrong (top-level) flag, so the
       upgrade did nothing. Now we set BOTH locations + clamp values. */
    const safeApply = (fn) => function () {
      try {
        if (!API.player) return;
        fn(API.player);
      } catch (err) {
        console.error('[VEILBORNE] upgrade apply failed:', err);
      }
    };

    const UPGRADES = {
      twin: {
        name: 'TWIN STREAM', icon: '⚔', rarity: 'common',
        desc: 'Your bolts split into a triple stream. Triple the threats, triple the offerings.',
        apply: safeApply(p => {
          if (p.mods) p.mods.tripleStream = true;
          p.tripleStream = true;
        }),
      },
      pierce: {
        name: 'SPECTRE BOLT', icon: '◆', rarity: 'common',
        desc: 'Bolts pass through enemies until they reach the void. No flesh stops them now.',
        apply: safeApply(p => {
          if (p.mods) p.mods.pierce = true;
          p.pierce = true;
        }),
      },
      shield: {
        name: 'BONE PLATE', icon: '⛨', rarity: 'common',
        desc: 'Add 1 to maximum hearts and refill it now. The flesh remembers what it was.',
        apply: safeApply(p => {
          p.maxHp = Math.min(8, (p.maxHp || 3) + 1);
          p.hp = p.maxHp;
        }),
      },
      rapid: {
        name: 'STORM CADENCE', icon: '⚡', rarity: 'common',
        desc: 'Fire-rate increases by 35%. The chord between the heartbeats vanishes.',
        apply: safeApply(p => {
          // clamp fireRate to a hard floor so we never hit 0/NaN and
          // start firing every frame (which would spam particles + nodes).
          p.fireRateMul = (p.fireRateMul || 1) * 0.65;
          if (typeof p.fireRate === 'number' && isFinite(p.fireRate)) {
            p.fireRate = Math.max(0.025, p.fireRate * 0.65);
          }
        }),
      },
      damage: {
        name: 'SUNFANG EDGE', icon: '✦', rarity: 'rare',
        desc: 'Damage +40%. Carve the dark with light, the light with dark. Either, both.',
        apply: safeApply(p => {
          p.dmgMul = (p.dmgMul || 1) * 1.40;
          if (typeof p.baseDmg === 'number') p.baseDmg = p.baseDmg * 1.40;
        }),
      },
      lifesteal: {
        name: 'EMBER PACT', icon: '♥', rarity: 'rare',
        desc: 'Every 25 kills restores one heart. The garden eats what the garden grows.',
        apply: safeApply(p => {
          p.lifestealEnabled = true;
          p._lastLifeKills = (API.GAME && API.GAME.totalKills) || 0;
        }),
      },
      chrono: {
        name: 'CHRONO TILT', icon: '◷', rarity: 'rare',
        desc: 'Every polarity-swap slows time briefly. Inhabit the gap between echoes.',
        apply: safeApply(p => { p.chronoOnSwap = true; }),
      },
      homing: {
        name: 'GHOST AIM', icon: '⊕', rarity: 'rare',
        desc: 'Your bolts curve toward the nearest enemy. The dead navigate for you now.',
        apply: safeApply(p => { p.homing = true; }),
      },
      berserk: {
        name: 'LAST RITE', icon: '⚜', rarity: 'legend',
        desc: 'At one heart, damage doubles and fire-rate doubles. The pyre answers.',
        apply: safeApply(p => { p.berserk = true; }),
      },
      reflect: {
        name: 'MIRROR CHORD', icon: '◉', rarity: 'legend',
        desc: 'Once per stage, you absorb a fatal blow and reflect a wave outward.',
        apply: safeApply(p => { p.reflectCharges = (p.reflectCharges || 0) + 1; }),
      },
      magnet: {
        name: 'TIDE PULL', icon: '◎', rarity: 'common',
        desc: 'Pickups and souls drift toward you from much farther away.',
        apply: safeApply(p => { p.magnetMul = (p.magnetMul || 1) * 1.85; }),
      },
      ascendant: {
        name: 'CROWN BREATH', icon: '✧', rarity: 'legend',
        desc: 'Ascendant chain unlocks at chain 3 instead of 5. Become legend faster.',
        apply: safeApply(p => { p.ascendantThreshold = 3; }),
      },
      /* ---- expanded set: 12 more upgrades ---- */
      crit: {
        name: 'EDGE OF FATE', icon: '✕', rarity: 'rare',
        desc: '15% chance to land a CRITICAL — triple damage with a flash.',
        apply: safeApply(p => { p.critChance = (p.critChance || 0) + 0.15; }),
      },
      ricochet: {
        name: 'RICOCHET', icon: '↻', rarity: 'rare',
        desc: 'Bolts ricochet once off the playfield walls before fading.',
        apply: safeApply(p => { p.ricochet = (p.ricochet || 0) + 1; }),
      },
      executioner: {
        name: 'EXECUTIONER', icon: '✝', rarity: 'rare',
        desc: 'Enemies below 30% health take +60% damage. Closing rite.',
        apply: safeApply(p => { p.executioner = true; }),
      },
      thunder: {
        name: 'THUNDER STREAK', icon: '⚡', rarity: 'legend',
        desc: 'Every 8th shot fires a chain-lightning burst that arcs to nearby enemies.',
        apply: safeApply(p => { p.thunder = true; p._thunderCount = 0; }),
      },
      vampiric: {
        name: 'VAMPIRE SHELL', icon: '☥', rarity: 'rare',
        desc: '10% chance per kill to drop a small heal pickup.',
        apply: safeApply(p => { p.vampireShellChance = 0.10; }),
      },
      bloom: {
        name: 'BLOOM', icon: '✿', rarity: 'common',
        desc: 'Each kill spawns a tiny shockwave that tickles nearby enemies.',
        apply: safeApply(p => { p.killBloom = true; }),
      },
      rampage: {
        name: 'RAMPAGE', icon: '⟁', rarity: 'rare',
        desc: 'Every 3rd kill in a row grants +30% fire-rate for 2s.',
        apply: safeApply(p => { p.rampage = true; }),
      },
      eclipse: {
        name: 'ECLIPSE', icon: '◐', rarity: 'legend',
        desc: 'Polarity swap clears all enemy bullets within 80px. Slip the veil.',
        apply: safeApply(p => { p.eclipseSwap = true; }),
      },
      doubletap: {
        name: 'DOUBLE TAP', icon: '⤓', rarity: 'common',
        desc: 'Every 5th shot fires a duplicate volley at no extra cooldown.',
        apply: safeApply(p => { p.doubleTap = true; p._dtCount = 0; }),
      },
      glass: {
        name: 'GLASS LATTICE', icon: '◇', rarity: 'rare',
        desc: 'Damage +60%, but max HP −1. The honed edge cuts both ways.',
        apply: safeApply(p => {
          p.baseDmg = (p.baseDmg || 4) * 1.60;
          p.maxHp = Math.max(1, (p.maxHp || 3) - 1);
          p.hp = Math.min(p.hp, p.maxHp);
        }),
      },
      flux: {
        name: 'FLUX', icon: '~', rarity: 'common',
        desc: 'Polarity swaps cost 0.6s of slowmo. Inhabit the gap longer.',
        apply: safeApply(p => { p.fluxSlowmo = true; }),
      },
      apex: {
        name: 'APEX', icon: '▲', rarity: 'legend',
        desc: '+25% damage AND +20% fire-rate. Both edges sharpened.',
        apply: safeApply(p => {
          p.baseDmg = (p.baseDmg || 4) * 1.25;
          p.fireRate = Math.max(0.025, (p.fireRate || 0.18) * 0.80);
        }),
      },

      /* ============================================================
         EXPANSION — categorized variety pack.
         cat: 'weapon' | 'armor' | 'booster' | 'pet'
         The picker draws from these so every roll feels different.
         ============================================================ */

      /* ---------- WEAPON ---------- */
      splinter: {
        name: 'SPLINTER', icon: '✺', rarity: 'rare', cat: 'weapon',
        desc: 'Every 4th shot fragments into FIVE sparks on a wide cone.',
        apply: safeApply(p => { p.splinter = true; p._spCount = 0; }),
      },
      volley: {
        name: 'VOLLEY', icon: '⫷', rarity: 'common', cat: 'weapon',
        desc: 'Adds two extra side-bolts perpendicular to each shot. Wider net.',
        apply: safeApply(p => { p.volley = true; }),
      },
      kindle: {
        name: 'KINDLING', icon: '🔥', rarity: 'rare', cat: 'weapon',
        desc: 'Bolts gain +50% damage the longer they fly. Fire travels.',
        apply: safeApply(p => { p.kindle = true; }),
      },
      requiem: {
        name: 'REQUIEM', icon: '☠', rarity: 'legend', cat: 'weapon',
        desc: 'Killing an enemy detonates a small ring that damages neighbors.',
        apply: safeApply(p => { p.requiem = true; }),
      },
      siphon: {
        name: 'SIPHON', icon: '◊', rarity: 'common', cat: 'weapon',
        desc: 'Each hit refunds a sliver of the OVERDRIVE meter. Always charging.',
        apply: safeApply(p => { p.siphon = true; }),
      },

      /* ---------- ARMOR ---------- */
      aegis: {
        name: 'AEGIS', icon: '⛨', rarity: 'rare', cat: 'armor',
        desc: '25% chance per hit to PARRY — no damage taken, brief invuln window.',
        apply: safeApply(p => { p.aegisChance = (p.aegisChance || 0) + 0.25; }),
      },
      regen: {
        name: 'EMBER REGEN', icon: '+', rarity: 'common', cat: 'armor',
        desc: 'Heal 1 heart at the start of every stage. Patient mending.',
        apply: safeApply(p => { p.stageRegen = (p.stageRegen || 0) + 1; }),
      },
      cloak: {
        name: 'CLOAK', icon: '☁', rarity: 'rare', cat: 'armor',
        desc: 'After taking damage, become untargetable for 1.5s. Vanish, return.',
        apply: safeApply(p => { p.cloakAfterHit = true; }),
      },
      carapace: {
        name: 'CARAPACE', icon: '◰', rarity: 'rare', cat: 'armor',
        desc: 'Frontal arc deflects bullets while moving. Lead with your prow.',
        apply: safeApply(p => { p.carapace = true; }),
      },
      ironheart: {
        name: 'IRONHEART', icon: '♥', rarity: 'legend', cat: 'armor',
        desc: 'Max HP +3 and refill. The flesh learns to take it.',
        apply: safeApply(p => {
          p.maxHp = Math.min(10, (p.maxHp || 3) + 3);
          p.hp = p.maxHp;
        }),
      },

      /* ---------- BOOSTER ---------- */
      jet: {
        name: 'JET', icon: '⏵', rarity: 'common', cat: 'booster',
        desc: 'Dodge cooldown HALVED. Slip through walls of bullets.',
        apply: safeApply(p => { p.dodgeCDMax = (p.dodgeCDMax || 0.85) * 0.5; }),
      },
      glide: {
        name: 'GLIDE', icon: '↗', rarity: 'common', cat: 'booster',
        desc: 'Movement speed +25% always. Wind under your wings.',
        apply: safeApply(p => { p.speedMul = (p.speedMul || 1) * 1.25; }),
      },
      timepocket: {
        name: 'TIME POCKET', icon: '◷', rarity: 'rare', cat: 'booster',
        desc: 'Every 20th polarity-swap triggers a 2s slowmo. Carry the gap.',
        apply: safeApply(p => { p.timepocket = true; p._tpCount = 0; }),
      },
      phaseDodge: {
        name: 'PHASE DODGE', icon: '⊘', rarity: 'legend', cat: 'booster',
        desc: 'Dodges fully phase you through bullets. Untouchable while rolling.',
        apply: safeApply(p => { p.phaseDodge = true; }),
      },
      gust: {
        name: 'GUST', icon: '≋', rarity: 'common', cat: 'booster',
        desc: 'Each polarity-swap nudges you 60px in your facing direction. Reset and reposition.',
        apply: safeApply(p => { p.gustOnSwap = true; }),
      },

      /* ---------- PET ---------- */
      petSpark: {
        name: 'SPARK FAMILIAR', icon: '✦', rarity: 'rare', cat: 'pet',
        desc: 'A tiny orbiting drone that fires its own bolts at nearby enemies.',
        apply: safeApply(p => {
          if (typeof window.spawnCompanion === 'function') {
            window.spawnCompanion(99999);
          }
          p.hasPetSpark = true;
        }),
      },
      petShield: {
        name: 'WARD FAMILIAR', icon: '◯', rarity: 'rare', cat: 'pet',
        desc: 'A circling ward-drone that intercepts a bullet every few seconds.',
        apply: safeApply(p => {
          if (typeof window.spawnCompanion === 'function') {
            window.spawnCompanion(99999);
          }
          p.hasPetShield = true;
          p.petShieldCD = 0;
        }),
      },
      petTwins: {
        name: 'TWIN FAMILIARS', icon: '◊◊', rarity: 'legend', cat: 'pet',
        desc: 'TWO drones, both armed, both fast. The sky thickens with friends.',
        apply: safeApply(p => {
          if (typeof window.spawnCompanion === 'function') {
            window.spawnCompanion(99999);
            window.spawnCompanion(99999);
          }
          p.hasPetTwins = true;
        }),
      },
      petMagnet: {
        name: 'COIN FAMILIAR', icon: '◎', rarity: 'common', cat: 'pet',
        desc: 'A drifting drone that drags every pickup straight to you. Wide pull.',
        apply: safeApply(p => {
          if (typeof window.spawnCompanion === 'function') {
            window.spawnCompanion(99999);
          }
          p.magnetMul = (p.magnetMul || 1) * 2.2;
          p.hasPetMagnet = true;
        }),
      },

      /* ============================================================
         ARSENAL — flashy automatic powerups handled in powerups.js.
         Each one sets a flag; powerups.js drives the visuals + damage.
         ============================================================ */
      solarLance: {
        name: 'SOLAR LANCE', icon: '☼', rarity: 'legend', cat: 'weapon',
        desc: 'Every 5s, a column of sunfire erupts upward from your hull. It carves through anything above.',
        apply: safeApply(p => { p.solarLance = true; }),
      },
      missileSwarm: {
        name: 'MISSILE SWARM', icon: '➶', rarity: 'rare', cat: 'weapon',
        desc: 'Three homing rockets launch every 1.4s. They lock, chase, and detonate on contact.',
        apply: safeApply(p => { p.missileSwarm = true; }),
      },
      cyclone: {
        name: 'CYCLONE', icon: '⌇', rarity: 'legend', cat: 'weapon',
        desc: 'A drifting violet tornado roams the field, eats bullets, and grinds everything in its path.',
        apply: safeApply(p => { p.cyclone = true; }),
      },
      hellhound: {
        name: 'HELLHOUND', icon: '⛧', rarity: 'rare', cat: 'pet',
        desc: 'A bound demon dog stalks below you, lunging at the nearest enemy with bared teeth.',
        apply: safeApply(p => { p.hellhound = true; }),
      },
      voidPrism: {
        name: 'VOID PRISM', icon: '⊙', rarity: 'legend', cat: 'weapon',
        desc: 'Every 3rd shot opens a black-hole shard. It drags enemies inward and detonates.',
        apply: safeApply(p => { p.voidPrism = true; p._vpCount = 0; }),
      },
      stormCaller: {
        name: 'STORM CALLER', icon: '☇', rarity: 'legend', cat: 'weapon',
        desc: 'Every 4s a chain-lightning bolt arcs through up to 8 enemies. The chord between them.',
        apply: safeApply(p => { p.stormCaller = true; }),
      },
      meteorFall: {
        name: 'METEOR FALL', icon: '☄', rarity: 'rare', cat: 'weapon',
        desc: 'Every 7s, four meteors crash down on random foes with wide blast radius.',
        apply: safeApply(p => { p.meteorFall = true; }),
      },
      guardianAngel: {
        name: 'GUARDIAN ANGEL', icon: '✟', rarity: 'legend', cat: 'pet',
        desc: 'A winged ally hovers above you, beating wings and raining steady beams of light.',
        apply: safeApply(p => { p.guardianAngel = true; }),
      },
      cryoOrb: {
        name: 'CRYO ORB', icon: '❄', rarity: 'rare', cat: 'weapon',
        desc: 'A pair of frost orbs orbit you, shedding ice trails and freezing whatever they touch.',
        apply: safeApply(p => { p.cryoOrb = true; }),
      },
      cinderBees: {
        name: 'CINDER SWARM', icon: '✱', rarity: 'common', cat: 'pet',
        desc: 'Five ember-bees buzz around you and dart at enemies, zapping with fiery arcs.',
        apply: safeApply(p => { p.cinderBees = true; }),
      },
      shadowClone: {
        name: 'SHADOW SELF', icon: '◍', rarity: 'legend', cat: 'pet',
        desc: 'A dark twin trails your every motion and fires the same volleys, half a beat behind.',
        apply: safeApply(p => { p.shadowClone = true; }),
      },
      demonGate: {
        name: 'DEMON GATE', icon: '⛤', rarity: 'legend', cat: 'weapon',
        desc: 'Each kill has a chance to summon a horned demon that charges another foe and erupts.',
        apply: safeApply(p => { p.demonGate = true; }),
      },
      prismBurst: {
        name: 'PRISM BURST', icon: '◈', rarity: 'rare', cat: 'booster',
        desc: 'Every polarity-swap explodes a 16-bolt prism ring outward. Movement = murder.',
        apply: safeApply(p => { p.prismBurst = true; }),
      },
      novaCore: {
        name: 'NOVA CORE', icon: '☀', rarity: 'rare', cat: 'armor',
        desc: 'A pulsing core embedded in your hull detonates every 2.6s, scorching anything close.',
        apply: safeApply(p => { p.novaCore = true; }),
      },
    };

    /* tag the older entries with categories so the picker can balance the mix */
    UPGRADES.twin.cat       = 'weapon';
    UPGRADES.pierce.cat     = 'weapon';
    UPGRADES.rapid.cat      = 'weapon';
    UPGRADES.damage.cat     = 'weapon';
    UPGRADES.thunder.cat    = 'weapon';
    UPGRADES.crit.cat       = 'weapon';
    UPGRADES.ricochet.cat   = 'weapon';
    UPGRADES.executioner.cat= 'weapon';
    UPGRADES.bloom.cat      = 'weapon';
    UPGRADES.rampage.cat    = 'weapon';
    UPGRADES.doubletap.cat  = 'weapon';
    UPGRADES.apex.cat       = 'weapon';
    UPGRADES.homing.cat     = 'weapon';
    UPGRADES.shield.cat     = 'armor';
    UPGRADES.lifesteal.cat  = 'armor';
    UPGRADES.berserk.cat    = 'armor';
    UPGRADES.reflect.cat    = 'armor';
    UPGRADES.vampiric.cat   = 'armor';
    UPGRADES.glass.cat      = 'armor';
    UPGRADES.chrono.cat     = 'booster';
    UPGRADES.magnet.cat     = 'booster';
    UPGRADES.ascendant.cat  = 'booster';
    UPGRADES.eclipse.cat    = 'booster';
    UPGRADES.flux.cat       = 'booster';

    /* per-transition pools — each stage start picks 3 unique offerings.
       Pools layer the new categorized upgrades over the old set so every
       stage has weapons, armor, boosters, and (later) pets in the mix. */
    const STAGE_POOLS = {
      // before stage 1 — gentle starter offers, mostly common
      1: ['twin', 'pierce', 'shield', 'magnet', 'doubletap', 'bloom',
          'volley', 'jet', 'glide', 'siphon', 'regen', 'gust',
          'cinderBees', 'prismBurst'],
      // before stage 2 — weapon options open up, first pet appears,
      // first batch of arsenal powerups light up the screen.
      2: ['twin', 'rapid', 'shield', 'damage', 'pierce', 'magnet',
          'doubletap', 'bloom', 'flux', 'crit',
          'volley', 'splinter', 'aegis', 'cloak', 'jet', 'glide',
          'petMagnet', 'petSpark', 'siphon',
          'missileSwarm', 'cryoOrb', 'cinderBees', 'prismBurst', 'novaCore',
          'meteorFall', 'hellhound'],
      // before stage 3 — heavier mix, full arsenal opens up
      3: ['rapid', 'damage', 'lifesteal', 'chrono', 'homing', 'shield',
          'crit', 'ricochet', 'executioner', 'vampiric', 'rampage', 'glass',
          'splinter', 'kindle', 'aegis', 'carapace', 'cloak',
          'timepocket', 'phaseDodge', 'petSpark', 'petShield', 'petMagnet',
          'regen', 'gust',
          'solarLance', 'missileSwarm', 'cyclone', 'voidPrism', 'stormCaller',
          'meteorFall', 'cryoOrb', 'hellhound', 'demonGate', 'novaCore',
          'prismBurst'],
      // before stage 4 (boss) — legends + powerful synergies + pets + arsenal
      4: ['berserk', 'reflect', 'ascendant', 'damage', 'homing', 'lifesteal',
          'chrono', 'thunder', 'eclipse', 'apex', 'executioner', 'rampage',
          'requiem', 'kindle', 'ironheart', 'phaseDodge', 'petTwins',
          'petSpark', 'petShield', 'carapace',
          'solarLance', 'cyclone', 'voidPrism', 'stormCaller', 'guardianAngel',
          'shadowClone', 'demonGate', 'hellhound', 'meteorFall'],
    };

    function rollUpgrades(stage) {
      const pool = (STAGE_POOLS[stage] || STAGE_POOLS[2]).slice();
      // shuffle
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const picked = pool.slice(0, 3);
      // make sure stage 4 always has at least one legend
      if (stage === 4 && !picked.some(k => UPGRADES[k].rarity === 'legend')) {
        const legend = pool.find(k => UPGRADES[k].rarity === 'legend');
        if (legend) picked[0] = legend;
      }
      return picked;
    }

    /* ===================================================
       3.  UPGRADE OVERLAY  (renders the 3 cards)
       =================================================== */
    let pendingResolve = null;

    function showUpgradePicker(stage, onChosen) {
      const keys = rollUpgrades(stage);
      const row = document.getElementById('chaos-upgrade-row');
      const sub = document.getElementById('chaos-upgrade-sub');
      const titles = {
        1: 'BEFORE THE FIRST FLAME',
        2: 'INTO THE BONE GARDEN',
        3: 'BENEATH THE SUNLESS SEA',
        4: 'THE HEART OPENS',
      };
      sub.textContent = titles[stage] || 'A NEW POWER STIRS';
      row.innerHTML = '';
      keys.forEach(k => {
        const u = UPGRADES[k];
        if (!u) return;
        const card = document.createElement('div');
        card.className = 'card ' + (u.rarity === 'rare' ? 'rare' : u.rarity === 'legend' ? 'legend' : 'common');
        card.innerHTML = `
          <div class="icon">${u.icon}</div>
          <div class="name">${u.name}</div>
          <div class="desc">${u.desc}</div>
        `;
        card.addEventListener('click', () => {
          try { u.apply(); } catch (e) { console.error('upgrade apply failed', e); }
          flashChaosToast(u.name + ' ACQUIRED', 1800);
          try { AUDIO.pickupBig && AUDIO.pickupBig(); } catch (e) {}
          closePicker(k);
        });
        row.appendChild(card);
      });
      const skip = document.getElementById('chaos-upgrade-skip');
      skip.onclick = () => closePicker(null);
      pendingResolve = onChosen;
      overlay.classList.add('show');
      // pause the simulation
      if (API.GAME && API.STATE) {
        API.GAME._chaosPrevState = API.GAME.state;
        API.GAME.state = API.STATE.PAUSED;
      }
    }
    function closePicker(chosenKey) {
      overlay.classList.remove('show');
      if (API.GAME && API.GAME._chaosPrevState !== undefined) {
        API.GAME.state = API.GAME._chaosPrevState;
        API.GAME._chaosPrevState = undefined;
      }
      if (pendingResolve) {
        const fn = pendingResolve;
        pendingResolve = null;
        fn(chosenKey);
      }
    }

    /* ===================================================
       4.  MONKEY-PATCH startStage to show upgrade picker
            BEFORE actually starting the stage.
       =================================================== */
    if (typeof window.startStage === 'function' && !window.startStage.__chaosWrapped) {
      const originalStart = window.startStage;
      window.startStage = function (n) {
        // show picker only for stages 2/3/4 (post-stage-1 transitions are
        // when the player actually feels they earned the upgrade choice)
        if (n >= 2 && n <= 4) {
          showUpgradePicker(n, () => originalStart(n));
        } else {
          originalStart(n);
        }
      };
      window.startStage.__chaosWrapped = true;
    }

    /* ===================================================
       5.  NEW SPAWN HELPERS  (added density + variety)
       =================================================== */
    function spawnSpiral(type, pol, count, radius) {
      const W = API.W, H = API.H;
      radius = radius || 90;
      const cx = W / 2;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const x = cx + Math.cos(ang) * radius;
        const y = -40 + Math.sin(ang) * 30;
        API.spawnEnemy(type, { x: Math.max(30, Math.min(W - 30, x)), y, pol, vy: 100 });
      }
    }
    function spawnPincer(type, count) {
      const W = API.W;
      for (let i = 0; i < count; i++) {
        API.spawnEnemy(type, { x: 30 + i * 22, y: -30 - i * 12, pol: API.POL.LIGHT, vy: 100, vx: 30 });
        API.spawnEnemy(type, { x: W - 30 - i * 22, y: -30 - i * 12, pol: API.POL.DARK, vy: 100, vx: -30 });
      }
    }
    function spawnAmbush() {
      const W = API.W;
      // 2 turrets bracketing a single moderate stinger flock
      API.spawnTurret(API.POL.LIGHT, W * 0.18);
      API.spawnTurret(API.POL.DARK,  W * 0.82);
      API.spawnStingerFlock(7);
    }
    function spawnElite() {
      const W = API.W;
      const choices = ['tank', 'splitter', 'shielder', 'crystal'];
      const t = choices[Math.floor(Math.random() * choices.length)];
      const pol = Math.random() < 0.5 ? API.POL.LIGHT : API.POL.DARK;
      API.spawnEnemy(t, { x: W / 2, y: -50, pol, suppressElite: false });
      // ELITE comes with an honor guard now — pair of side-runners
      setTimeout(() => {
        API.spawnEnemy('reaver', { x: -20,    y: 90, pol: API.POL.LIGHT, vx:  180, vy: 60 });
        API.spawnEnemy('reaver', { x: W + 20, y: 90, pol: API.POL.DARK,  vx: -180, vy: 60 });
      }, 400);
    }
    function spawnDualWaves() {
      const W = API.W;
      // simultaneous wedges — tuned down from 8+8+6 to 6+6 so this event
      // doesn't drown the player in 22 enemies on its own
      API.spawnVee('reaver', API.POL.LIGHT, 6);
      setTimeout(() => API.spawnVee('reaver', API.POL.DARK, 6), 250);
    }

    /* ===================================================
       6.  CHAOS MANAGER — periodic mid-stage spectacles
       =================================================== */
    const CHAOS_EVENTS = [
      {
        name: 'AMBUSH',
        weight: 6,
        run: () => {
          flashChaosToast('AMBUSH', 1500);
          API.shake(8, 0.4);
          API.flashScreen('hit', 100);
          setTimeout(spawnAmbush, 200);
        },
      },
      {
        name: 'SPIRAL',
        weight: 5,
        run: () => {
          flashChaosToast('SPIRAL FORMATION', 1500);
          spawnSpiral('weaver', Math.random() < 0.5 ? API.POL.LIGHT : API.POL.DARK, 8, 110);
          API.triggerOuterRays('#a06bff', 14, 1.0);
        },
      },
      {
        name: 'PINCER',
        weight: 5,
        run: () => {
          flashChaosToast('PINCER FORMATION', 1500);
          spawnPincer('reaver', 4);
        },
      },
      {
        name: 'ELITE',
        weight: 3,
        run: () => {
          flashChaosToast('ELITE INCOMING', 1700);
          API.shake(10, 0.5);
          API.flashScreen('hit', 140);
          API.triggerOuterBurst('#6ff5ff', 1.4, 1.0);
          spawnElite();
        },
      },
      {
        name: 'DUAL WAVES',
        weight: 4,
        run: () => {
          flashChaosToast('DUAL WAVES', 1500);
          spawnDualWaves();
        },
      },
      {
        name: 'STAR FALL',
        weight: 4,
        run: () => {
          flashChaosToast('STAR FALL', 1500);
          API.triggerOuterRays('#6ff5ff', 22, 1.4);
          API.shake(6, 0.4);
          // rain stingers from above
          for (let i = 0; i < 12; i++) {
            setTimeout(() => {
              if (API.GAME.state !== API.STATE.PLAYING) return;
              API.spawnEnemy('stinger', {
                x: Math.random() * API.W, y: -25 - Math.random() * 100,
                pol: i % 2 === 0 ? API.POL.LIGHT : API.POL.DARK,
              });
            }, i * 70);
          }
        },
      },
      {
        name: 'PHANTOM TURRETS',
        weight: 3,
        run: () => {
          flashChaosToast('PHANTOM TURRETS', 1500);
          API.spawnTurret(API.POL.LIGHT, API.W * 0.22);
          API.spawnTurret(API.POL.DARK,  API.W * 0.50);
          API.spawnTurret(API.POL.LIGHT, API.W * 0.78);
          API.triggerOuterPillar('#a06bff', 1.2);
        },
      },
      {
        name: 'CRYSTAL CHORUS',
        weight: 3,
        run: () => {
          flashChaosToast('CRYSTAL CHORUS', 1600);
          [0.20, 0.45, 0.55, 0.80].forEach((px, i) => {
            setTimeout(() => API.spawnCrystal(i % 2 === 0 ? API.POL.LIGHT : API.POL.DARK, API.W * px), i * 200);
          });
          API.triggerOuterRunes('#bbe5ff', 12, 1.6);
        },
      },
      {
        name: 'BLOOD MOON',
        weight: 3,
        run: () => {
          flashChaosToast('BLOOD MOON', 1700);
          // 3 quick waves of 4 reavers from alternating sides, mid-line
          API.triggerOuterPillar('#ff2eb8', 1.6);
          API.shake(8, 0.45);
          [0, 0.5, 1.0].forEach((delay, w) => {
            setTimeout(() => {
              if (API.GAME.state !== API.STATE.PLAYING) return;
              const dir = w % 2 === 0 ? 1 : -1;
              for (let i = 0; i < 4; i++) {
                API.spawnEnemy('reaver', {
                  x: dir > 0 ? -20 - i * 24 : API.W + 20 + i * 24,
                  y: 80 + i * 18,
                  pol: i % 2 === 0 ? API.POL.LIGHT : API.POL.DARK,
                  vx: dir * 90, vy: 30,
                });
              }
            }, delay * 1000);
          });
        },
      },
      {
        name: 'GHOST WAVE',
        weight: 3,
        run: () => {
          flashChaosToast('GHOST WAVE', 1500);
          API.triggerOuterRays('#a06bff', 18, 1.4);
          // weavers from above in a sine arrangement
          for (let i = 0; i < 6; i++) {
            const x = (API.W * (i + 1)) / 7;
            API.spawnEnemy('weaver', {
              x, y: -40 - i * 20,
              pol: i % 2 === 0 ? API.POL.LIGHT : API.POL.DARK,
            });
          }
        },
      },
      {
        name: 'IRON COLLAR',
        weight: 3,
        run: () => {
          flashChaosToast('IRON COLLAR', 1700);
          API.shake(12, 0.5);
          API.triggerOuterBurst('#00e5ff', 1.4, 1.0);
          // a tank in the center flanked by two shielders on each side
          API.spawnTank(API.POL.DARK, API.W * 0.50);
          setTimeout(() => API.spawnShielder(API.POL.LIGHT, API.W * 0.30), 400);
          setTimeout(() => API.spawnShielder(API.POL.LIGHT, API.W * 0.70), 400);
        },
      },
      {
        name: 'SPLIT FLOOD',
        weight: 3,
        run: () => {
          flashChaosToast('SPLIT FLOOD', 1500);
          API.triggerOuterRunes('#ff2eb8', 8, 1.4);
          // 3 splitters in a triangle — each spawns 2 sub-enemies on death
          API.spawnSplitter(API.POL.LIGHT, API.W * 0.30);
          setTimeout(() => API.spawnSplitter(API.POL.DARK, API.W * 0.50), 250);
          setTimeout(() => API.spawnSplitter(API.POL.LIGHT, API.W * 0.70), 500);
        },
      },
      {
        name: 'OBELISK SUMMON',
        weight: 2,
        run: () => {
          flashChaosToast('OBELISK SUMMON', 1900);
          API.triggerOuterPillar('#6ff5ff', 1.6);
          API.shake(14, 0.55);
          API.flashScreen('power', 100);
          // 2 crystals + 4 archers — heavy pressure formation
          API.spawnCrystal(API.POL.LIGHT, API.W * 0.30);
          API.spawnCrystal(API.POL.DARK, API.W * 0.70);
          setTimeout(() => API.spawnArchers(API.POL.LIGHT, 4), 600);
          setTimeout(() => API.spawnArchers(API.POL.DARK,  4), 1200);
        },
      },
    ];

    function pickChaosEvent() {
      const total = CHAOS_EVENTS.reduce((s, e) => s + e.weight, 0);
      let r = Math.random() * total;
      for (let i = 0; i < CHAOS_EVENTS.length; i++) {
        r -= CHAOS_EVENTS[i].weight;
        if (r <= 0) return CHAOS_EVENTS[i];
      }
      return CHAOS_EVENTS[0];
    }

    let chaosTimer = 0;
    let nextChaosAt = 8;

    function chaosTick() {
      // run only during PLAYING and not during boss stage (boss has its own chaos)
      if (API.GAME.state !== API.STATE.PLAYING) {
        chaosTimer = 0;
        nextChaosAt = 8;
        return;
      }
      if (API.GAME.stage === 4) return; // boss handles its own pacing
      chaosTimer += 0.5; // we tick at 500ms
      if (chaosTimer >= nextChaosAt) {
        chaosTimer = 0;
        // chaos cadence — RELAXED. Earlier tuning had this firing on top
        // of dense director.js phases, drowning the field in bullets.
        // Now stage 1 every ~12-16s, stage 2 every 10-13s, stage 3 every 8-11s.
        const stage = API.GAME.stage || 1;
        nextChaosAt = Math.max(8, 14 - stage * 1.5) + Math.random() * 4;
        try { pickChaosEvent().run(); } catch (e) { console.error('chaos run failed', e); }
      }
    }
    setInterval(chaosTick, 500);

    /* ===================================================
       7.  Patch the player update / fire to honor new perks
       (homing, lifesteal, berserk, reflect, magnet, ascendant)
       This is hooked via a tick-poll because the inline
       game loop owns the player update.  We mutate flags;
       the inline code already supports tripleStream + pierce,
       and we layer the new effects through periodic checks.
       =================================================== */
    setInterval(() => {
      try {
        // HARD GUARD — only run while the player is actually playing.
        // Without this, lifesteal would heal a dead player to HP 1, which
        // re-arms berserk repeatedly, halves fireRate over and over, and
        // corrupts state into the next run. That was the death-crash.
        if (!API.player) return;
        if (!API.player.alive) return;
        if (API.GAME && API.STATE && API.GAME.state !== API.STATE.PLAYING) return;

        // --- LIFESTEAL: every 25 kills, refill 1 HP (only while alive)
        if (API.player.lifestealEnabled && typeof API.GAME.totalKills === 'number') {
          const delta = API.GAME.totalKills - (API.player._lastLifeKills || 0);
          if (delta >= 25 && API.player.hp < (API.player.maxHp || 3)) {
            API.player.hp += 1;
            API.player._lastLifeKills = API.GAME.totalKills;
            flashChaosToast('+1 HEART · EMBER PACT', 1400);
            try { AUDIO.pickup && AUDIO.pickup(); } catch (e) {}
          }
        }

        // --- BERSERK: at 1 HP boost fire-rate + dmg, restore on revive.
        // Critical: clamp fireRate to a safe floor so we can never end up
        // dividing by ~0 (which made the autofire branch run every frame
        // and pushed thousands of bullets in one tick — that was the
        // power-up-fires-bullets crash).
        if (API.player.berserk) {
          const onLast = API.player.hp === 1;
          if (onLast && !API.player._berserkActive) {
            API.player._berserkActive = true;
            API.player._berserkPrevDmgMul  = API.player.dmgMul      || 1;
            API.player._berserkPrevFireMul = API.player.fireRateMul || 1;
            API.player._berserkPrevFire    = API.player.fireRate;
            API.player._berserkPrevDmg     = API.player.baseDmg;
            API.player.dmgMul      = (API.player.dmgMul || 1) * 2;
            API.player.fireRateMul = (API.player.fireRateMul || 1) * 0.5;
            if (typeof API.player.baseDmg === 'number')   API.player.baseDmg  = API.player.baseDmg * 2;
            if (typeof API.player.fireRate === 'number')  API.player.fireRate = Math.max(0.025, API.player.fireRate * 0.5);
            flashChaosToast('LAST RITE · UNLEASHED', 1800);
            API.shake(14, 0.6);
            API.triggerOuterBurst('#ff2eb8', 1.6, 1.4);
          } else if (!onLast && API.player._berserkActive) {
            // Properly restore previous values when player heals above 1 HP.
            API.player._berserkActive = false;
            if (API.player._berserkPrevDmgMul  !== undefined) API.player.dmgMul      = API.player._berserkPrevDmgMul;
            if (API.player._berserkPrevFireMul !== undefined) API.player.fireRateMul = API.player._berserkPrevFireMul;
            if (API.player._berserkPrevFire    !== undefined) API.player.fireRate    = API.player._berserkPrevFire;
            if (API.player._berserkPrevDmg     !== undefined) API.player.baseDmg     = API.player._berserkPrevDmg;
          }
        }
      } catch (err) {
        console.error('[VEILBORNE] chaos perk tick failed:', err);
      }
    }, 250);

    /* expose upgrade tables so siblings (powerups.js, extras.js) can
       read keys/icons without duplicating definitions. */
    try {
      API.UPGRADES = UPGRADES;
      API.STAGE_POOLS = STAGE_POOLS;
    } catch (e) {}

    console.log('[VEILBORNE] chaos & upgrade system installed');
  }
})();
