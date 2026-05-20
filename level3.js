/* =====================================================================
   VEILBORNE — LEVEL 3: THE SUNLESS SEA
   ---------------------------------------------------------------------
   Hand-authored pacing. The deepest, most pressuring chapter — the
   player has full upgrade arsenal so the floor is tier-3 with frequent
   tier-4 climaxes. Encounters still have breathing room (the chapter is
   NOT a wall of bullets) but the back half includes a few overlapping
   pairs to push the chaos peak before the warden.

       beat     enc                     duration   breath  total~
       ─────────────────────────────────────────────────────────
       0:00     intro pause              —          2.5
       I        TRIDENT                  2.6        4.5    ~10s
       II       SCOUT MIRROR             3.0        4.0    ~17s
       III      WEAVER DRIFT             4.0        4.5    ~26s
       IV       ARCHER VOLLEY            4.0        4.5    ~35s
       V        CASCADE                  3.0        5.0    ~43s
       VI       SWARM                    4.0        5.5    ~53s
       VII      SENTRIES                 5.0        5.5    ~64s
       VIII     PINCER                   4.0        5.5    ~74s
       IX       SPLITTER                 4.0        5.5    ~84s
       X        SHIELD WALL              5.0        6.0    ~95s
       XI       ARCHER GAUNTLET          4.5        5.5   ~105s
       XII      CRYSTAL CHOIR            5.0        5.5   ~116s
       XIII     WEAVER CLOUD             5.4        5.5   ~127s
                + (overlap) splitter at +2.0s — light pressure
       XIV      CRYSTAL FOREST           5.8        6.0   ~139s
       XV       SIEGE  (tier-4)          6.6        7.0   ~153s
       XVI      CONVERGENCE              6.4        4.0   ~163s
       —        held breath              —          2.0
       ★        WARDEN OF THE SUNLESS SEA                  ~166s
   ===================================================================== */
(function () {
  'use strict';

  function build(add) {
    const announce = (t, label, tone) =>
      add(t, () => { try { showToast(label, tone || 'gold', 1700); } catch (e) {} });
    const sideRunner = (t, fromLeft, y, pol, sp) => add(t, () => spawnEnemy('reaver', {
      x: fromLeft ? -20 : W + 20, y, pol,
      vx: fromLeft ? (sp || 200) : -(sp || 200), vy: 70,
    }));

    /* ============================================================
       I · DIVING POINT (0:02)
       Sharp opener — three reavers in a wedge.
       ============================================================ */
    announce(2.0, 'I · DIVING POINT', 'rose');
    add(2.8, () => {
      spawnEnemy('reaver', { x: W * 0.50, y: -30, pol: POL.LIGHT, vy: 140 });
      spawnEnemy('reaver', { x: W * 0.40, y: -50, pol: POL.DARK,  vy: 130 });
      spawnEnemy('reaver', { x: W * 0.60, y: -50, pol: POL.DARK,  vy: 130 });
    });

    /* ============================================================
       II · TWIN LANTERNS (0:09)
       ============================================================ */
    announce(9.0, 'II · TWIN LANTERNS', 'gold');
    add(9.8, () => spawnEnemy('reaver', { x: W * 0.22, y: -30, pol: POL.DARK,  vy: 110 }));
    add(10.1, () => spawnEnemy('reaver', { x: W * 0.78, y: -30, pol: POL.LIGHT, vy: 110 }));

    /* ============================================================
       III · WEAVER DRIFT (0:16)
       ============================================================ */
    announce(16.0, 'III · SLOW CURRENT', 'rose');
    add(16.8, () => spawnWeavers(POL.LIGHT, 3));

    /* ============================================================
       IV · ARCHER VOLLEY (0:25)
       ============================================================ */
    announce(24.5, 'IV · EYES IN THE DARK', 'gold');
    add(25.3, () => spawnArchers(POL.DARK, 3));

    /* ============================================================
       V · CASCADE (0:33)
       Side-runners — fast in, fast out. Short beat.
       ============================================================ */
    announce(33.0, 'V · CASCADE', 'rose');
    for (let i = 0; i < 5; i++) {
      const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
      const fromLeft = (i % 2 === 0);
      sideRunner(33.8 + i * 0.45, fromLeft, 90 + i * 6, pol, 200);
    }

    /* ============================================================
       VI · SWARM (0:42)
       Mixed-polarity swarm — 10 small enemies. First taste of bullet
       cancel chains.
       ============================================================ */
    announce(42.0, 'VI · OPEN GATE', 'gold');
    add(42.8, () => spawnSwarm(10, [POL.LIGHT, POL.DARK]));

    /* ============================================================
       VII · SENTRIES (0:52)
       Twin turrets — sustained mid-fight pressure.
       ============================================================ */
    announce(51.5, 'VII · TURRET WALL', 'rose');
    add(52.3, () => spawnTurret(POL.LIGHT, W * 0.30));
    add(52.7, () => spawnTurret(POL.DARK,  W * 0.70));

    /* ============================================================
       VIII · PINCER (1:03)
       Five waves of side-runners from both flanks.
       ============================================================ */
    announce(63.0, 'VIII · JAWS', 'gold');
    for (let i = 0; i < 5; i++) {
      add(63.8 + i * 0.25, () => {
        spawnEnemy('reaver', { x: -20,    y: 60 + i * 22, pol: POL.LIGHT, vx: 120,  vy: 50 });
        spawnEnemy('reaver', { x: W + 20, y: 60 + i * 22, pol: POL.DARK,  vx: -120, vy: 50 });
      });
    }

    /* ============================================================
       IX · SPLITTER (1:13)
       Single splitter — sub-spawns extend the danger window.
       ============================================================ */
    announce(73.0, 'IX · FRACTURE', 'rose');
    add(73.8, () => spawnSplitter(POL.DARK, W * 0.50));

    /* ============================================================
       X · SHIELD WALL (1:23)
       ============================================================ */
    announce(83.0, 'X · BARRIER', 'gold');
    add(83.8, () => spawnShielder(POL.LIGHT, W * 0.30));
    add(84.3, () => spawnShielder(POL.DARK,  W * 0.70));

    /* ============================================================
       XI · ARCHER GAUNTLET (1:34)
       ============================================================ */
    announce(94.0, 'XI · OPEN EYES', 'rose');
    for (let i = 0; i < 6; i++) {
      add(94.8 + i * 0.55, () => spawnEnemy('archer', {
        x: W * (0.20 + 0.60 * (i / 5)), y: -40,
        pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
        targetY: 90 + (i * 13) % 80,
        maxBursts: 3,
      }));
    }

    /* ============================================================
       XII · CRYSTAL CHOIR (1:45)
       ============================================================ */
    announce(105.0, 'XII · SUNG SHARDS', 'gold');
    add(105.8, () => spawnCrystal(POL.LIGHT, W * 0.30));
    add(106.2, () => spawnCrystal(POL.DARK,  W * 0.70));

    /* ============================================================
       XIII · WEAVER CLOUD + light overlap (1:56)
       First overlap of the chapter — a splitter joins the cloud
       2 seconds in.
       ============================================================ */
    announce(116.5, 'XIII · SCATTER SONG', 'rose');
    for (let i = 0; i < 6; i++) {
      add(117.3 + i * 0.25, () => spawnEnemy('weaver', {
        x: W * (0.15 + 0.70 * (i / 5)),
        y: -30 - i * 8,
        pol: i % 2 === 0 ? POL.LIGHT : POL.DARK,
      }));
    }
    add(119.3, () => spawnSplitter(POL.LIGHT, W * 0.50));

    /* ============================================================
       XIV · CRYSTAL FOREST (2:09)
       Four crystals across the field — sustained fire from multiple
       angles, plus a stinger flock to clean up below.
       ============================================================ */
    announce(128.5, 'XIV · RESONANT GROVE', 'gold');
    add(129.3, () => spawnCrystal(POL.LIGHT, W * 0.20));
    add(129.65, () => spawnCrystal(POL.DARK,  W * 0.45));
    add(130.0,  () => spawnCrystal(POL.LIGHT, W * 0.55));
    add(130.35, () => spawnCrystal(POL.DARK,  W * 0.80));
    add(131.9,  () => spawnStingerFlock(6));

    /* ============================================================
       XV · SIEGE (2:23)
       The chapter's tier-4 climax. Tank + flanking turrets +
       shielders + side runners + stinger flock — the works.
       Long breather after.
       ============================================================ */
    announce(142.5, 'XV · IRON WALL', 'rose');
    add(143.3, () => spawnTank(POL.DARK, W * 0.50));
    add(143.7, () => spawnTurret(POL.LIGHT, W * 0.18));
    add(143.7, () => spawnTurret(POL.LIGHT, W * 0.82));
    add(144.9, () => spawnShielder(POL.DARK, W * 0.32));
    add(145.1, () => spawnShielder(POL.DARK, W * 0.68));
    sideRunner(146.7, true,  120, POL.LIGHT, 220);
    sideRunner(146.9, false, 120, POL.LIGHT, 220);
    add(147.7, () => spawnStingerFlock(6));

    /* ============================================================
       XVI · CONVERGENCE (2:37)
       Final pre-boss beat — tank center, archers high, swarm
       midfield, side runners closing in. The room becomes a fight.
       ============================================================ */
    announce(156.5, 'XVI · CLOSING SONG', 'gold');
    add(157.3, () => spawnTank(POL.DARK, W * 0.50));
    add(157.9, () => spawnEnemy('archer', { x: W * 0.20, y: -45, pol: POL.LIGHT, targetY: 100, maxBursts: 3 }));
    add(157.9, () => spawnEnemy('archer', { x: W * 0.80, y: -45, pol: POL.DARK,  targetY: 100, maxBursts: 3 }));
    add(159.7, () => spawnSwarm(8, [POL.LIGHT, POL.DARK]));
    sideRunner(161.3, true,  130, POL.LIGHT, 220);
    sideRunner(161.5, false, 130, POL.DARK,  220);
    sideRunner(161.7, true,  150, POL.DARK,  220);
    sideRunner(161.9, false, 150, POL.LIGHT, 220);

    /* ============================================================
       HELD BREATH → BOSS (2:46 → 2:48)
       ============================================================ */
    announce(165.5, '★ WARDEN OF THE SUNLESS SEA ★', 'rose');
    add(166.3, () => spawnBoss('warden'));
  }

  window.LEVELS = window.LEVELS || {};
  window.LEVELS[3] = build;
})();
