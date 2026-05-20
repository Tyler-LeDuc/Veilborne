'use strict';
/* =====================================================================
   VEILBORNE — PROCEDURAL DIRECTOR
   ---------------------------------------------------------------------
   Roguelite stage composer. Each stage is built fresh per-run by drawing
   encounters from a chapter-themed pool, with a difficulty curve and a
   fixed-per-chapter boss climax. RNG is keyed off RUN_SEED ^ stage so
   compositions are deterministic per run (good for debugging) but every
   new run looks different.

   Used by level1.js / level2.js / level3.js — they shrunk to a single
   call into composeStage(). Level 4 is still authored (Lyra fight is a
   narrative beat, not a procedural stage).
   ===================================================================== */
(function () {
  /* ---------------- seeded PRNG (mulberry32) ----------------
     Independent of the inline game's `srand` so background-art
     consumption can't shift our composition between runs. */
  function makePrng(seed) {
    let s = seed >>> 0;
    return function rng() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
      t ^= t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pickInt(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }

  /* sideRunner — used by several encounters; spawnEnemy comes from
     the inline script via global lookup (function declarations live
     on window, classic-script `let`/`const` are in the shared script
     env, so referencing W/POL/spawnEnemy works from this IIFE). */
  function sideRunner(fromLeft, y, pol, sp) {
    const speed = sp || 200;
    spawnEnemy('reaver', {
      x: fromLeft ? -20 : W + 20,
      y, pol,
      vx: fromLeft ? speed : -speed,
      vy: 70,
    });
  }
  function flip(pol) { return pol === POL.LIGHT ? POL.DARK : POL.LIGHT; }
  function pickPol(rng) { return rng() < 0.5 ? POL.LIGHT : POL.DARK; }

  /* =====================================================================
     ENCOUNTER LIBRARY
     ---------------------------------------------------------------------
     Each entry:
       tier   — 1 (intro) through 4 (climax). Composer aims for a
                target tier at each slot in the stage.
       dur    — seconds the encounter "owns" before the next slot fires
       names  — pool of dramatic announce labels (composer picks one)
       run(add, t0, rng)  — schedules events, all relative to t0
     ===================================================================== */
  const ENC = {
    veePulse: {
      tier: 1, dur: 4.4,
      names: ['DRIFTING', 'OPENING SONG', 'SOFT TIDE', 'THE LULL', 'THE FIRST BREATH'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnVee('reaver', pol, 5));
        add(t0 + 2.2, () => spawnVee('reaver', flip(pol), 5));
      },
    },
    scoutsMirror: {
      tier: 1, dur: 3.0,
      names: ['SCOUT MIRROR', 'TWIN LANTERNS', 'OUTRIDERS'],
      run(add, t0) {
        add(t0,       () => spawnEnemy('reaver', { x: W * 0.22, y: -30, pol: POL.DARK,  vy: 110 }));
        add(t0 + 0.3, () => spawnEnemy('reaver', { x: W * 0.78, y: -30, pol: POL.LIGHT, vy: 110 }));
      },
    },
    stingerLullaby: {
      tier: 2, dur: 4.2,
      names: ['KAMIKAZE LULLABY', 'RAIN OF VOICES', 'NEEDLE SONG'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnStingers(pol, 4, 160));
        add(t0 + 2.6, () => spawnEnemy('stinger', { x: W * 0.30, y: -25, pol: flip(pol) }));
        add(t0 + 2.8, () => spawnEnemy('stinger', { x: W * 0.70, y: -25, pol: flip(pol) }));
      },
    },
    polarityDuet: {
      tier: 2, dur: 4.0,
      names: ['POLARITY DUET', 'MIRROR LINE', 'DOUBLE PHASE'],
      run(add, t0) {
        add(t0,       () => spawnLine('reaver', POL.LIGHT, 4));
        add(t0 + 0.9, () => spawnLine('reaver', POL.DARK,  4));
      },
    },
    trident: {
      tier: 2, dur: 2.6,
      names: ['TRIDENT', 'SPEAR', 'DIVING POINT'],
      run(add, t0, rng) {
        const center = pickPol(rng);
        const wings = flip(center);
        add(t0, () => {
          spawnEnemy('reaver', { x: W * 0.50, y: -30, pol: center, vy: 140 });
          spawnEnemy('reaver', { x: W * 0.40, y: -50, pol: wings,  vy: 130 });
          spawnEnemy('reaver', { x: W * 0.60, y: -50, pol: wings,  vy: 130 });
        });
      },
    },
    archerVolley: {
      tier: 2, dur: 4.0,
      names: ['ARCHER VOLLEY', 'SNIPER LINE', 'EYES IN THE DARK'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnArchers(pol, 3));
      },
    },
    weaverDrift: {
      tier: 2, dur: 4.0,
      names: ['WEAVER DRIFT', 'SLOW CURRENT', 'WANDERING SONG'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnWeavers(pol, 3));
      },
    },
    sideCascade: {
      tier: 2, dur: 3.0,
      names: ['CASCADE', 'RUNNERS', 'CHASE'],
      run(add, t0) {
        for (let i = 0; i < 5; i++) {
          const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
          const fromLeft = (i % 2 === 0);
          add(t0 + i * 0.45, () => sideRunner(fromLeft, 90 + i * 6, pol, 200));
        }
      },
    },
    pincer: {
      tier: 3, dur: 4.0,
      names: ['PINCER', 'FLANKING SONG', 'JAWS'],
      run(add, t0) {
        for (let i = 0; i < 5; i++) {
          add(t0 + i * 0.25, () => {
            spawnEnemy('reaver', { x: -20,    y: 60 + i * 22, pol: POL.LIGHT, vx: 120,  vy: 50 });
            spawnEnemy('reaver', { x: W + 20, y: 60 + i * 22, pol: POL.DARK,  vx: -120, vy: 50 });
          });
        }
      },
    },
    splitterSolo: {
      tier: 3, dur: 4.0,
      names: ['FRACTURE', 'SPLITTER', 'BREAKING THING'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnSplitter(pol, W * (0.30 + rng() * 0.40)));
      },
    },
    turretDuo: {
      tier: 3, dur: 5.0,
      names: ['SENTRIES', 'TURRET WALL', 'TWIN PILLARS'],
      run(add, t0) {
        add(t0,       () => spawnTurret(POL.LIGHT, W * 0.30));
        add(t0 + 0.4, () => spawnTurret(POL.DARK,  W * 0.70));
      },
    },
    tankSolo: {
      tier: 3, dur: 5.5,
      names: ['JUGGERNAUT', 'HEAVY', 'BREACHWORK'],
      run(add, t0, rng) {
        const pol = pickPol(rng);
        add(t0, () => spawnTank(pol, W * 0.50));
        /* small garnish so the tank fight isn't lonely */
        add(t0 + 1.6, () => sideRunner(true,  130, flip(pol), 200));
        add(t0 + 2.2, () => sideRunner(false, 130, flip(pol), 200));
      },
    },
    archerGauntlet: {
      tier: 3, dur: 4.5,
      names: ['ARCHER GAUNTLET', 'SNIPER FIELD', 'OPEN EYES'],
      run(add, t0) {
        const count = 6;
        for (let i = 0; i < count; i++) {
          add(t0 + i * 0.55, () => spawnEnemy('archer', {
            x: W * (0.20 + 0.60 * (i / Math.max(1, count - 1))),
            y: -40,
            pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
            targetY: 90 + (i * 13) % 80,
            maxBursts: 3,
          }));
        }
      },
    },
    shielderPair: {
      tier: 3, dur: 5.0,
      names: ['SHIELD WALL', 'BARRIER', 'STOOD AGAINST'],
      run(add, t0) {
        add(t0,       () => spawnShielder(POL.LIGHT, W * 0.30));
        add(t0 + 0.5, () => spawnShielder(POL.DARK,  W * 0.70));
      },
    },
    crystalChoir: {
      tier: 3, dur: 5.0,
      names: ['CRYSTAL CHOIR', 'RESONANT WAVE', 'SUNG SHARDS'],
      run(add, t0) {
        add(t0,       () => spawnCrystal(POL.LIGHT, W * 0.30));
        add(t0 + 0.4, () => spawnCrystal(POL.DARK,  W * 0.70));
      },
    },
    swarmBurst: {
      tier: 3, dur: 4.0,
      names: ['SWARM', 'RELEASE', 'OPEN GATE'],
      run(add, t0, rng) {
        add(t0, () => spawnSwarm(8 + Math.floor(rng() * 5), [POL.LIGHT, POL.DARK]));
      },
    },
    splitterLattice: {
      tier: 4, dur: 5.6,
      names: ['SPLITTER LATTICE', 'TRIANGLE BLOOM', 'FRACTURE FIELD'],
      run(add, t0) {
        add(t0,       () => spawnSplitter(POL.LIGHT, W * 0.30));
        add(t0 + 0.4, () => spawnSplitter(POL.DARK,  W * 0.50));
        add(t0 + 0.8, () => spawnSplitter(POL.LIGHT, W * 0.70));
      },
    },
    miniGuardian: {
      tier: 4, dur: 6.4,
      names: ['THE GUARDIAN', 'SENTINEL', 'TOWER MOMENT'],
      run(add, t0) {
        add(t0,       () => spawnTank(POL.DARK, W * 0.50));
        add(t0 + 0.6, () => spawnTurret(POL.LIGHT, W * 0.18));
        add(t0 + 0.6, () => spawnTurret(POL.LIGHT, W * 0.82));
        add(t0 + 1.8, () => sideRunner(true,  90, POL.LIGHT, 200));
        add(t0 + 2.4, () => sideRunner(false, 90, POL.DARK,  200));
        add(t0 + 3.0, () => sideRunner(true,  130, POL.DARK, 200));
        add(t0 + 3.6, () => sideRunner(false, 130, POL.LIGHT, 200));
      },
    },
    storm: {
      tier: 4, dur: 4.5,
      names: ['STORM RHYTHM', 'DRUM FILL', 'FINAL BREATH'],
      run(add, t0) {
        for (let i = 0; i < 7; i++) {
          const xPct = 0.10 + 0.80 * (i / 6);
          const pol = i % 2 === 0 ? POL.DARK : POL.LIGHT;
          add(t0 + i * 0.18, () => spawnEnemy('weaver', {
            x: W * xPct, y: -30 - i * 6, pol,
            vx: (xPct < 0.5 ? 30 : -30), vy: 110,
          }));
        }
        add(t0 + 1.9, () => spawnStingerFlock(8));
      },
    },
    /* ===== HEAVY ENCOUNTERS — added to crank up chapters 2/3 ===== */
    siege: {
      tier: 4, dur: 6.6,
      names: ['SIEGE', 'BATTLE LINE', 'IRON WALL'],
      run(add, t0) {
        add(t0,        () => spawnTank(POL.DARK, W * 0.50));
        add(t0 + 0.4,  () => spawnTurret(POL.LIGHT, W * 0.18));
        add(t0 + 0.4,  () => spawnTurret(POL.LIGHT, W * 0.82));
        add(t0 + 1.6,  () => spawnShielder(POL.DARK, W * 0.32));
        add(t0 + 1.8,  () => spawnShielder(POL.DARK, W * 0.68));
        add(t0 + 3.4,  () => sideRunner(true,  120, POL.LIGHT, 220));
        add(t0 + 3.6,  () => sideRunner(false, 120, POL.LIGHT, 220));
        add(t0 + 4.4,  () => spawnStingerFlock(6));
      },
    },
    weaverCloud: {
      tier: 4, dur: 5.4,
      names: ['WEAVER CLOUD', 'SCATTER SONG', 'DRIFTING CHORUS'],
      run(add, t0, rng) {
        for (let i = 0; i < 6; i++) {
          add(t0 + i * 0.25, () => spawnEnemy('weaver', {
            x: W * (0.15 + 0.70 * (i / 5)),
            y: -30 - i * 8,
            pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
          }));
        }
        add(t0 + 2.6, () => spawnEnemy('archer', {
          x: W * 0.50, y: -50, pol: pickPol(rng),
          targetY: 100, maxBursts: 3,
        }));
      },
    },
    crystalForest: {
      tier: 4, dur: 5.8,
      names: ['CRYSTAL FOREST', 'RESONANT GROVE', 'SUNG LATTICE'],
      run(add, t0) {
        add(t0,        () => spawnCrystal(POL.LIGHT, W * 0.20));
        add(t0 + 0.35, () => spawnCrystal(POL.DARK,  W * 0.45));
        add(t0 + 0.70, () => spawnCrystal(POL.LIGHT, W * 0.55));
        add(t0 + 1.05, () => spawnCrystal(POL.DARK,  W * 0.80));
        add(t0 + 2.6,  () => spawnStingerFlock(6));
      },
    },
    archerStorm: {
      tier: 4, dur: 5.0,
      names: ['ARCHER STORM', 'OPEN SKY', 'EYES BURNING'],
      run(add, t0) {
        for (let i = 0; i < 8; i++) {
          add(t0 + i * 0.32, () => spawnEnemy('archer', {
            x: W * (0.10 + 0.80 * (i / 7)),
            y: -45,
            pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
            targetY: 90 + (i * 11) % 90,
            maxBursts: 4,
          }));
        }
      },
    },
    splitterTriad: {
      tier: 4, dur: 5.0,
      names: ['SPLITTER TRIAD', 'BREAKING TRINITY', 'FRACTURE WAVE'],
      run(add, t0) {
        add(t0,        () => spawnSplitter(POL.LIGHT, W * 0.25));
        add(t0 + 0.55, () => spawnSplitter(POL.DARK,  W * 0.50));
        add(t0 + 1.10, () => spawnSplitter(POL.LIGHT, W * 0.75));
      },
    },
    convergence: {
      tier: 4, dur: 6.4,
      names: ['CONVERGENCE', 'ALL FRONTS', 'CLOSING SONG'],
      run(add, t0, rng) {
        // a tank in the middle, archers high, side runners low
        add(t0,        () => spawnTank(POL.DARK, W * 0.50));
        add(t0 + 0.6,  () => spawnEnemy('archer', { x: W * 0.20, y: -45, pol: POL.LIGHT, targetY: 100, maxBursts: 3 }));
        add(t0 + 0.6,  () => spawnEnemy('archer', { x: W * 0.80, y: -45, pol: POL.DARK,  targetY: 100, maxBursts: 3 }));
        add(t0 + 2.4,  () => spawnSwarm(8, [POL.LIGHT, POL.DARK]));
        add(t0 + 4.0,  () => sideRunner(true,  130, POL.LIGHT, 220));
        add(t0 + 4.2,  () => sideRunner(false, 130, POL.DARK,  220));
        add(t0 + 4.4,  () => sideRunner(true,  150, POL.DARK,  220));
        add(t0 + 4.6,  () => sideRunner(false, 150, POL.LIGHT, 220));
      },
    },
  };

  /* =====================================================================
     CHAPTER POOLS — which encounters fit which mood, with weights
     ===================================================================== */
  const POOLS = {
    1: { /* REACH — sparse, reaver/stinger lead */
      veePulse: 4, scoutsMirror: 3, stingerLullaby: 3, polarityDuet: 4,
      trident: 3, archerVolley: 3, weaverDrift: 2, sideCascade: 3,
      pincer: 3, splitterSolo: 2, turretDuo: 3, tankSolo: 1,
      archerGauntlet: 2, swarmBurst: 2,
      miniGuardian: 1, splitterLattice: 1, storm: 1,
    },
    2: { /* BONE — overlapping heavies, weaver/archer/shielder lead.
           Heavies and tier-4 encounters lifted to keep this chapter
           pressing through the mid-run upgrade boost. */
      veePulse: 1, scoutsMirror: 1, polarityDuet: 2,
      archerVolley: 4, weaverDrift: 4, sideCascade: 2,
      pincer: 4, turretDuo: 4, tankSolo: 4,
      archerGauntlet: 5, shielderPair: 5, crystalChoir: 4,
      swarmBurst: 4, splitterSolo: 4,
      /* tier 4 — heavy chapter-2 climax beats */
      miniGuardian: 4, splitterLattice: 3, storm: 3,
      siege: 3, weaverCloud: 4, archerStorm: 4,
      splitterTriad: 3, crystalForest: 3,
    },
    3: { /* SUNLESS — densest. With arsenal powerups online, this pool
           lives on tier-4 encounters. Veepulse/duet exist only as
           rare breath-beats. */
      polarityDuet: 1, archerVolley: 2, weaverDrift: 2,
      pincer: 4, turretDuo: 5, tankSolo: 5,
      archerGauntlet: 4, shielderPair: 5, crystalChoir: 5,
      swarmBurst: 5, splitterSolo: 5, sideCascade: 3,
      /* tier 4 — bulk of the chapter sits here */
      miniGuardian: 5, splitterLattice: 4, storm: 4,
      siege: 5, weaverCloud: 4, archerStorm: 4,
      splitterTriad: 4, crystalForest: 4, convergence: 5,
    },
  };

  const BOSSES = { 1: 'prince', 2: 'lich', 3: 'warden' };
  const BOSS_NAMES = {
    prince: 'PRINCE OF THE REACH',
    lich:   'LICH OF THE GARDEN',
    warden: 'WARDEN OF THE SUNLESS SEA',
  };

  /* =====================================================================
     COMPOSER
     ---------------------------------------------------------------------
     Picks N encounters, weights them by chapter pool × proximity to a
     ramping target tier × recency penalty, then schedules announce +
     run for each. Caps with the chapter boss.
     ===================================================================== */
  function composeStage(stage, add) {
    const pool = POOLS[stage];
    if (!pool) return;
    const baseSeed = (window.RUN_SEED || (Date.now() & 0x7fffffff)) >>> 0;
    const seed = (baseSeed ^ (stage * 0x9E3779B1)) >>> 0;
    const rng = makePrng(seed);

    /* total beats — tuned for breathing room. Encounters were stacking
       too tight before; lower N + longer breathers below let each beat
       READ as its own phase. */
    const N = stage === 1 ? pickInt(rng, 8, 10)
            : stage === 2 ? pickInt(rng, 12, 15)
            :               pickInt(rng, 15, 18);

    function targetTier(i) {
      /* climb 1.0 → 4.0 across the stage. Later chapters spend longer
         in the high-tier band so the climax sustains. */
      const f = i / Math.max(1, N - 1);
      if (stage >= 3) return 1.5 + f * 2.5;
      if (stage === 2) return 1.2 + f * 2.8;
      return 1 + f * 3;
    }
    function pickEncounter(i, recent) {
      const target = targetTier(i);
      const cands = [];
      for (const key of Object.keys(pool)) {
        const e = ENC[key];
        if (!e) continue;
        const tierDelta = Math.abs(e.tier - target);
        let weight = pool[key] / (1 + tierDelta * 0.8);
        const since = recent[key];
        if (since !== undefined && i - since < 3) weight *= 0.2; /* avoid clustering */
        cands.push({ key, weight });
      }
      const total = cands.reduce((s, c) => s + c.weight, 0);
      let r = rng() * total;
      for (const c of cands) {
        r -= c.weight;
        if (r <= 0) return c.key;
      }
      return cands[cands.length - 1].key;
    }

    const ROMAN = ['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII'];
    function roman(n) { return ROMAN[n] || ('A' + n); }

    /* breather lengths — give the player time to actually clear the
       previous wave before the next "phase" announce-toast hits.
       Doubled across the board from the previous tuning. */
    function breatherFor(tier) {
      if (stage >= 3) return tier >= 3 ? 1.0 : 0.55;
      if (stage === 2) return tier >= 3 ? 1.4 : 0.80;
      return tier >= 3 ? 1.9 : 1.10;
    }

    let t = 1.5;
    const recent = {};
    for (let i = 0; i < N; i++) {
      const key = pickEncounter(i, recent);
      recent[key] = i;
      const enc = ENC[key];
      const label = roman(i + 1) + ' · ' + enc.names[Math.floor(rng() * enc.names.length)];
      const tone = (rng() < 0.5) ? 'gold' : 'rose';
      add(t - 0.8, () => { try { showToast(label, tone, 1700); } catch (e) {} });
      enc.run(add, t, rng);

      /* on stage 3 only, the back half occasionally fires a SECOND
         encounter on top of the first — a true overlap. Stage 2 used
         to do this too, but the doubled spawns + bullets felt unfair.
         Probabilities cut so an overlap is the exception, not the rule. */
      if (stage === 3 && i >= Math.floor(N * 0.55) && rng() < 0.25) {
        const overlay = pickEncounter(i, recent);
        if (overlay && overlay !== key) {
          const o = ENC[overlay];
          if (o) {
            recent[overlay] = i;
            o.run(add, t + 0.6, rng);
          }
        }
      }

      t += enc.dur + breatherFor(enc.tier);
    }

    /* held breath then boss — tighter on harder chapters */
    t += stage >= 3 ? 1.0 : (stage === 2 ? 1.3 : 1.6);
    const bossKind = BOSSES[stage];
    const bossName = BOSS_NAMES[bossKind] || bossKind.toUpperCase();
    add(t - 0.8, () => { try { showToast(bossName, 'rose', 2000); } catch (e) {} });
    add(t, () => spawnBoss(bossKind));
  }

  window.DIRECTOR = { composeStage, ENCOUNTERS: ENC, POOLS, BOSSES };
})();
