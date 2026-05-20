/* =====================================================================
   VEILBORNE — LEVEL 2: THE BONE GARDEN
   ---------------------------------------------------------------------
   Hand-authored pacing. The chapter where the campaign's gloves come
   off — overlapping heavies, sustained pressure, but still room to
   breathe between phases. The player has at least one upgrade now,
   so encounter density rises but spacing stays generous enough that
   each beat has its own identity.

       beat     enc                     duration   breath  total~
       ─────────────────────────────────────────────────────────
       0:00     intro pause              —          2.5
       I        WEAVER DRIFT             4.0        4.0    ~10s
       II       ARCHER VOLLEY            4.0        4.0    ~18s
       III      POLARITY DUET            4.0        4.0    ~26s
       IV       CASCADE                  3.0        4.5    ~33s
       V        TRIDENT                  2.6        4.5    ~40s
       VI       SENTRIES (turret duo)    5.0        5.5    ~50s
       VII      ARCHER GAUNTLET          4.5        6.0    ~61s
       VIII     SPLITTER                 4.0        6.0    ~71s
       IX       SHIELD WALL              5.0        6.5    ~82s
       X        CRYSTAL CHOIR            5.0        6.5    ~94s
       XI       WEAVER CLOUD             5.4        6.5   ~106s
       XII      STORM RHYTHM             4.5        3.0   ~114s
       —        held breath              —          2.0
       ★        LICH OF THE GARDEN                          ~117s
   ===================================================================== */
(function () {
  'use strict';

  function build(add) {
    const announce = (t, label, tone) =>
      add(t, () => { try { showToast(label, tone || 'gold', 1700); } catch (e) {} });

    /* ============================================================
       I · WEAVER DRIFT (0:02)
       Three weavers introduce the chapter's main mechanic: lateral
       motion. Light pressure, lots of air to dance.
       ============================================================ */
    announce(2.0, 'I · WEAVER DRIFT', 'gold');
    add(2.8, () => spawnWeavers(POL.LIGHT, 3));

    /* ============================================================
       II · ARCHER VOLLEY (0:10)
       Three archers — they camp at the top and shoot. Forces the
       player to push up between waves rather than sit at the bottom.
       ============================================================ */
    announce(9.5, 'II · ARCHER VOLLEY', 'rose');
    add(10.3, () => spawnArchers(POL.DARK, 3));

    /* ============================================================
       III · POLARITY DUET (0:18)
       Mirror lines — pure swap-test rhythm.
       ============================================================ */
    announce(17.8, 'III · MIRROR LINE', 'gold');
    add(18.6, () => spawnLine('reaver', POL.LIGHT, 4));
    add(19.5, () => spawnLine('reaver', POL.DARK,  4));

    /* ============================================================
       IV · CASCADE (0:26)
       Side-runners stutter across the field — five reavers, alternating
       sides, alternating polarities. Quick beat, short, then breath.
       ============================================================ */
    announce(25.5, 'IV · CASCADE', 'rose');
    for (let i = 0; i < 5; i++) {
      const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
      const fromLeft = (i % 2 === 0);
      add(26.3 + i * 0.45, () => {
        spawnEnemy('reaver', {
          x: fromLeft ? -20 : W + 20,
          y: 90 + i * 6, pol,
          vx: fromLeft ? 200 : -200, vy: 70,
        });
      });
    }

    /* ============================================================
       V · DIVING POINT (0:33)
       Trident — quick, then 4.5s breather before the heavies start.
       ============================================================ */
    announce(32.8, 'V · DIVING POINT', 'gold');
    add(33.6, () => {
      spawnEnemy('reaver', { x: W * 0.50, y: -30, pol: POL.DARK,  vy: 140 });
      spawnEnemy('reaver', { x: W * 0.40, y: -50, pol: POL.LIGHT, vy: 130 });
      spawnEnemy('reaver', { x: W * 0.60, y: -50, pol: POL.LIGHT, vy: 130 });
    });

    /* ============================================================
       VI · SENTRIES (0:40)
       First tier-3 — twin turrets, opposite polarities. The chapter's
       difficulty floor lifts here.
       ============================================================ */
    announce(40.0, 'VI · TWIN PILLARS', 'rose');
    add(40.8, () => spawnTurret(POL.LIGHT, W * 0.30));
    add(41.2, () => spawnTurret(POL.DARK,  W * 0.70));

    /* ============================================================
       VII · ARCHER GAUNTLET (0:51)
       Six archers staggered — sustained heavy fire. Long encounter,
       gets its own long breather afterward.
       ============================================================ */
    announce(50.4, 'VII · ARCHER GAUNTLET', 'gold');
    for (let i = 0; i < 6; i++) {
      add(51.2 + i * 0.55, () => spawnEnemy('archer', {
        x: W * (0.20 + 0.60 * (i / 5)), y: -40,
        pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
        targetY: 90 + (i * 13) % 80,
        maxBursts: 3,
      }));
    }

    /* ============================================================
       VIII · SPLITTER (1:01)
       One splitter, mid. When killed, it spawns sub-stingers — the
       danger lasts past the kill, so we leave a long breather.
       ============================================================ */
    announce(60.8, 'VIII · BREAKING THING', 'rose');
    add(61.6, () => spawnSplitter(POL.LIGHT, W * 0.50));

    /* ============================================================
       IX · SHIELD WALL (1:11)
       Two shielders — tutorial in "must approach a different angle".
       ============================================================ */
    announce(71.0, 'IX · STOOD AGAINST', 'gold');
    add(71.8, () => spawnShielder(POL.DARK,  W * 0.30));
    add(72.3, () => spawnShielder(POL.LIGHT, W * 0.70));

    /* ============================================================
       X · CRYSTAL CHOIR (1:23)
       Twin crystals — slow firing, big hp. Spaced apart so the player
       can isolate each in turn rather than fighting both fronts.
       ============================================================ */
    announce(82.5, 'X · CRYSTAL CHOIR', 'rose');
    add(83.3, () => spawnCrystal(POL.LIGHT, W * 0.30));
    add(83.7, () => spawnCrystal(POL.DARK,  W * 0.70));

    /* ============================================================
       XI · WEAVER CLOUD (1:35)
       The escalation kicks — six weavers staggered + one archer
       behind. The player must navigate motion + sniper at once.
       ============================================================ */
    announce(94.5, 'XI · DRIFTING CHORUS', 'gold');
    for (let i = 0; i < 6; i++) {
      add(95.3 + i * 0.25, () => spawnEnemy('weaver', {
        x: W * (0.15 + 0.70 * (i / 5)),
        y: -30 - i * 8,
        pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
      }));
    }
    add(97.9, () => spawnEnemy('archer', {
      x: W * 0.50, y: -50, pol: POL.DARK,
      targetY: 100, maxBursts: 3,
    }));

    /* ============================================================
       XII · STORM RHYTHM (1:47)
       Stage's chaos peak — 7 weavers raining + a stinger flock.
       Short follow-up before the boss to leave the frame fully clean.
       ============================================================ */
    announce(106.2, 'XII · FINAL BREATH', 'rose');
    for (let i = 0; i < 7; i++) {
      const xPct = 0.10 + 0.80 * (i / 6);
      add(107.0 + i * 0.18, () => spawnEnemy('weaver', {
        x: W * xPct, y: -30 - i * 6,
        pol: i % 2 === 0 ? POL.DARK : POL.LIGHT,
        vx: (xPct < 0.5 ? 30 : -30), vy: 110,
      }));
    }
    add(108.9, () => spawnStingerFlock(8));

    /* ============================================================
       HELD BREATH → BOSS (1:55 → 1:57)
       ============================================================ */
    announce(115.2, '★ LICH OF THE GARDEN ★', 'rose');
    add(116.0, () => spawnBoss('lich'));
  }

  window.LEVELS = window.LEVELS || {};
  window.LEVELS[2] = build;
})();
