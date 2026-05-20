/* =====================================================================
   VEILBORNE — LEVEL 1: THE FORGOTTEN REACH
   ---------------------------------------------------------------------
   Hand-authored pacing. The opener of the game — soft, sparse, gradual.
   The player just learned the controls; let them HEAR each wave land
   before the next announces. Encounter blocks land roughly every 8-12
   seconds, with the heavy beats given longer to settle.

       beat     enc                     duration   breath  total~
       ─────────────────────────────────────────────────────────
       0:00     intro pause              —          3.0
       I        VEE PULSE                4.4        4.5    ~12s
       II       SCOUT MIRROR             3.0        4.5    ~20s
       III      POLARITY DUET            4.0        5.0    ~29s
       IV       NEEDLE SONG              4.2        5.5    ~38s
       V        ARCHER VOLLEY            4.0        6.0    ~48s
       VI       TRIDENT                  2.6        5.5    ~57s
       VII      PINCER (tier-3)          4.0        7.0    ~68s
       VIII     JUGGERNAUT (tier-3)      5.5        7.5    ~80s
       —        held breath              —          2.0
       ★        PRINCE OF THE REACH                          ~83s

   The director.js procedural composer is bypassed for level 1 so the
   tutorial chapter has a fixed, reliable rhythm.
   ===================================================================== */
(function () {
  'use strict';

  function build(add) {
    const announce = (t, label, tone) =>
      add(t, () => { try { showToast(label, tone || 'gold', 1700); } catch (e) {} });

    /* ============================================================
       0:00 — INTRO BREATH
       Player warps in (handled by stage transition). Three quiet
       seconds before the first toast — let the music establish.
       ============================================================ */

    /* ============================================================
       I · DRIFTING (0:03)
       A soft 5-ship vee from the light. No pressure — just movement.
       ============================================================ */
    announce(2.4, 'I · DRIFTING', 'gold');
    add(3.2, () => spawnVee('reaver', POL.LIGHT, 5));

    /* ============================================================
       II · SCOUT MIRROR (0:12)
       Mirrored pair from opposite polarities — introduces swap.
       ============================================================ */
    announce(11.5, 'II · TWIN LANTERNS', 'rose');
    add(12.3, () => spawnEnemy('reaver', { x: W * 0.22, y: -30, pol: POL.DARK,  vy: 110 }));
    add(12.6, () => spawnEnemy('reaver', { x: W * 0.78, y: -30, pol: POL.LIGHT, vy: 110 }));

    /* ============================================================
       III · POLARITY DUET (0:21)
       Two staggered lines — first time the player must SWAP mid-fight.
       ============================================================ */
    announce(20.5, 'III · POLARITY DUET', 'gold');
    add(21.3, () => spawnLine('reaver', POL.LIGHT, 4));
    add(22.2, () => spawnLine('reaver', POL.DARK,  4));

    /* ============================================================
       IV · NEEDLE SONG (0:31)
       First taste of stingers — fast, committed, two waves.
       ============================================================ */
    announce(30.5, 'IV · NEEDLE SONG', 'rose');
    add(31.3, () => spawnStingers(POL.LIGHT, 4, 160));
    add(33.9, () => spawnEnemy('stinger', { x: W * 0.30, y: -25, pol: POL.DARK }));
    add(34.1, () => spawnEnemy('stinger', { x: W * 0.70, y: -25, pol: POL.DARK }));

    /* ============================================================
       V · ARCHER VOLLEY (0:42)
       First slow-shooting archers — they camp; the player must
       prioritise.
       ============================================================ */
    announce(41.8, 'V · ARCHER VOLLEY', 'gold');
    add(42.6, () => spawnArchers(POL.DARK, 3));

    /* ============================================================
       VI · TRIDENT (0:53)
       Three-pronged dive — quick, sharp, then breathing room.
       ============================================================ */
    announce(52.3, 'VI · DIVING POINT', 'rose');
    add(53.1, () => {
      spawnEnemy('reaver', { x: W * 0.50, y: -30, pol: POL.LIGHT, vy: 140 });
      spawnEnemy('reaver', { x: W * 0.40, y: -50, pol: POL.DARK,  vy: 130 });
      spawnEnemy('reaver', { x: W * 0.60, y: -50, pol: POL.DARK,  vy: 130 });
    });

    /* ============================================================
       VII · PINCER (1:01)
       Heavy beat — first true tier-3 wave, side-runners from both
       flanks. Long breather after.
       ============================================================ */
    announce(60.8, 'VII · FLANKING SONG', 'gold');
    for (let i = 0; i < 5; i++) {
      add(61.6 + i * 0.25, () => {
        spawnEnemy('reaver', { x: -20,    y: 60 + i * 22, pol: POL.LIGHT, vx: 120,  vy: 50 });
        spawnEnemy('reaver', { x: W + 20, y: 60 + i * 22, pol: POL.DARK,  vx: -120, vy: 50 });
      });
    }

    /* ============================================================
       VIII · JUGGERNAUT (1:13)
       Stage's hardest pre-boss test. Tank with side garnish.
       ============================================================ */
    announce(72.2, 'VIII · JUGGERNAUT', 'rose');
    add(73.0, () => spawnTank(POL.LIGHT, W * 0.50));
    add(74.6, () => spawnEnemy('reaver', { x: -20,    y: 130, pol: POL.DARK, vx: 200, vy: 70 }));
    add(75.2, () => spawnEnemy('reaver', { x: W + 20, y: 130, pol: POL.DARK, vx: -200, vy: 70 }));

    /* ============================================================
       HELD BREATH → BOSS (1:25 → 1:27)
       Two seconds of silence after the last enemy clears, then
       the title hits and the prince warps in.
       ============================================================ */
    announce(83.8, '★ PRINCE OF THE REACH ★', 'rose');
    add(84.6, () => spawnBoss('prince'));
  }

  window.LEVELS = window.LEVELS || {};
  window.LEVELS[1] = build;
})();
