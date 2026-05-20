/* =====================================================================
   VEILBORNE — STORY ENGINE
   ---------------------------------------------------------------------
   Loaded after the main inline game script. Adds a "TRANSMISSIONS"
   cartouche to the left HUD (outside the playfield) and fires short,
   canon-grounded lore beats into it based on what the player is doing.

   All voices map directly to LORE in index.html — no invented factions,
   no invented characters:
     VAEL        — the player. "Vael the elder."           (LORE.intro)
     LYRA        — his sister. Several canon attributions:
                     "LYRA — A LETTER, YEARS OLD"          (stageEnd[1])
                     "LYRA, ECHO OF VOID"                  (bossIntro)
                     "LYRA, A WHISPER"                     (bossPhase3)
                     "LYRA, FAR AWAY"                      (whisper-only)
     SUNBLADE    — Vael's blade. "The Sunblade does not break."
                                                           (death[3])
     VOID COURT  — the antagonist. "When the Void Court came…"
                                                           (intro[2])

   Each run surfaces a different thread of the same story.
   ===================================================================== */
(function () {
  'use strict';

  function ready(cb) {
    if (typeof GAME !== 'undefined' &&
        typeof STATE !== 'undefined' &&
        typeof showStory === 'function' &&
        typeof startGame === 'function' &&
        document.getElementById('playfield')) {
      cb();
    } else {
      setTimeout(() => ready(cb), 30);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ready(init));
  } else {
    // Defer to next tick so the rest of this IIFE (incl. `const STORY = {...}`
    // at line 338) finishes initializing BEFORE init() runs and touches STORY.
    // Without this, ready() synchronously fires cb=init at parse time and we
    // hit a TDZ ReferenceError on STORY.
    setTimeout(() => ready(init), 0);
  }

  /* ---------- 1. CSS / DOM injection ----------
     Whispers render into a cartouche in the LEFT HUD (outside the
     playfield), so they never cover the bullet-hell. Subtle, fades. */
  function injectCSS() {
    if (document.getElementById('story-css')) return;
    const css = `
      #voice-card {
        margin-top: auto;
        min-height: 5.2vw;
      }
      #voice-card .voice-who {
        font-family: 'Cinzel', serif;
        font-size: 0.62vw;
        letter-spacing: 0.42em;
        color: var(--gold);
        text-shadow: 0 0 10px rgba(0,229,255,0.40);
        opacity: 0.75;
        margin-bottom: 0.4vw;
        min-height: 0.9vw;
        text-transform: uppercase;
      }
      #voice-card .voice-body {
        font-family: 'Cinzel', serif;
        font-style: italic;
        font-size: 0.78vw;
        line-height: 1.45;
        letter-spacing: 0.04em;
        color: rgba(240,232,216,0.92);
        text-shadow: 0 0 8px rgba(0,0,0,0.7);
      }
      #voice-card.empty .voice-who,
      #voice-card.empty .voice-body { opacity: 0; }
      #voice-card .voice-line { opacity: 0; }
      #voice-card.show .voice-line { animation: voiceShow 7.0s ease-out forwards; }
      @keyframes voiceShow {
        0%   { opacity: 0; transform: translateY(2px); }
        10%  { opacity: 1; transform: translateY(0); }
        85%  { opacity: 1; transform: translateY(0); }
        100% { opacity: 0; transform: translateY(-1px); }
      }
      #voice-card.tone-rose   .voice-body { color: rgba(255,180,205,0.95); }
      #voice-card.tone-bone   .voice-body { color: rgba(240,232,216,0.96); }
      #voice-card.tone-void   .voice-body { color: rgba(190,170,235,0.95); }
      #voice-card.tone-rose   .voice-who  { color: rgba(255,140,180,0.85); }
      #voice-card.tone-void   .voice-who  { color: rgba(170,135,230,0.85); }
      /* hide the old playfield whisper element if anything injected it earlier */
      #whisper-line { display: none !important; }

      /* ---------- mega-toast stack ----------
         Replaces the single fixed #toast slot. Multiple toasts stack
         vertically with smooth slide-in / hold / drift-up exits. */
      #toast-stack {
        position: fixed;
        top: 16%; left: 50%;
        transform: translateX(-50%);
        display: flex; flex-direction: column;
        align-items: center;
        gap: 0.45rem;
        pointer-events: none;
        z-index: 6;
        max-width: 92vw;
      }
      .toast-mega {
        position: relative;
        font-family: 'Cinzel', serif;
        font-weight: 600;
        font-size: 1.55rem;
        letter-spacing: 0.4em;
        text-transform: uppercase;
        color: var(--gold);
        text-shadow:
          0 0 12px rgba(0,229,255,0.55),
          0 0 28px rgba(0,229,255,0.35),
          0 1px 0 rgba(0,0,0,0.85);
        padding: 0.25rem 1.2rem;
        white-space: nowrap;
        opacity: 0;
        animation: toastIn 0.45s cubic-bezier(.18,.9,.32,1.2) forwards;
        will-change: transform, opacity, filter, letter-spacing;
      }
      .toast-mega::before, .toast-mega::after {
        content: '';
        position: absolute;
        top: 50%; width: 2.6rem; height: 1px;
        background: linear-gradient(90deg, transparent, rgba(0,229,255,0.55), transparent);
        opacity: 0;
        animation: toastBars 0.6s ease-out 0.18s forwards;
      }
      .toast-mega::before { left: -2.0rem; transform: translateY(-50%); }
      .toast-mega::after  { right: -2.0rem; transform: translateY(-50%); }

      .toast-mega.tone-rose {
        color: var(--rose);
        text-shadow:
          0 0 12px rgba(255,46,184,0.55),
          0 0 28px rgba(255,46,184,0.35),
          0 1px 0 rgba(0,0,0,0.85);
      }
      .toast-mega.tone-rose::before, .toast-mega.tone-rose::after {
        background: linear-gradient(90deg, transparent, rgba(255,46,184,0.55), transparent);
      }
      .toast-mega.tone-violet {
        color: var(--violet);
        text-shadow:
          0 0 14px rgba(160,107,255,0.6),
          0 0 32px rgba(160,107,255,0.35),
          0 1px 0 rgba(0,0,0,0.85);
      }
      .toast-mega.tone-violet::before, .toast-mega.tone-violet::after {
        background: linear-gradient(90deg, transparent, rgba(160,107,255,0.6), transparent);
      }
      .toast-mega.tone-bone {
        color: var(--bone);
        text-shadow: 0 0 14px rgba(240,232,216,0.55), 0 1px 0 rgba(0,0,0,0.85);
      }

      /* MEGA tier — stage banners, ascendant ladder, big rank screens */
      .toast-mega.tier-mega {
        font-size: 2.0rem;
        letter-spacing: 0.55em;
        text-shadow:
          0 0 18px currentColor,
          0 0 40px currentColor,
          0 0 80px rgba(0,0,0,0.4),
          0 1px 0 rgba(0,0,0,0.95);
        animation: toastIn 0.55s cubic-bezier(.18,.9,.32,1.2) forwards,
                   megaPulse 1.6s ease-in-out infinite 0.6s;
      }
      /* MULTIKILL tier — DOUBLE / TRIPLE / QUAD / PENTA / FRENZY etc.
         Kept compact so the headline doesn't cover the playfield mid-fight. */
      .toast-mega.tier-multi {
        font-size: 1.05rem;
        letter-spacing: 0.34em;
        font-weight: 800;
        padding: 0.18rem 0.85rem;
        animation: toastIn 0.35s cubic-bezier(.12,.8,.28,1.4) forwards,
                   multiKick 0.42s ease-out 0.05s;
      }
      .toast-mega.tier-multi::before, .toast-mega.tier-multi::after {
        width: 1.6rem;
      }
      .toast-mega.tier-multi.high {
        font-size: 1.30rem;
        letter-spacing: 0.40em;
        animation: toastIn 0.40s cubic-bezier(.12,.8,.28,1.4) forwards,
                   multiKick 0.48s ease-out 0.05s,
                   megaPulse 1.6s ease-in-out infinite 0.7s;
      }

      .toast-mega.exiting {
        animation: toastOut 0.7s ease-out forwards !important;
      }

      @keyframes toastIn {
        0%   { opacity: 0; transform: translateY(14px) scale(0.6); filter: blur(10px); letter-spacing: 1.2em; }
        45%  { opacity: 1; transform: translateY(-2px) scale(1.10); filter: blur(0); letter-spacing: 0.4em; }
        70%  { transform: translateY(0) scale(1.0); }
        100% { opacity: 1; transform: translateY(0) scale(1.0); filter: blur(0); }
      }
      @keyframes toastBars {
        0%   { opacity: 0; width: 0; }
        100% { opacity: 1; width: 2.6rem; }
      }
      @keyframes toastOut {
        0%   { opacity: 1; transform: translateY(0) scale(1.0); filter: blur(0); }
        100% { opacity: 0; transform: translateY(-22px) scale(0.92); filter: blur(2px); }
      }
      @keyframes megaPulse {
        0%,100% { text-shadow: 0 0 18px currentColor, 0 0 40px currentColor, 0 1px 0 rgba(0,0,0,0.95); }
        50%     { text-shadow: 0 0 24px currentColor, 0 0 64px currentColor, 0 0 96px currentColor, 0 1px 0 rgba(0,0,0,0.95); }
      }
      @keyframes multiKick {
        0%   { transform: translateY(-2px) scale(1.18); }
        60%  { transform: translateY(0)    scale(0.98); }
        100% { transform: translateY(0)    scale(1.0); }
      }

      /* hide the original single-slot toast — we replace it */
      #toast { display: none !important; }
    `;
    const tag = document.createElement('style');
    tag.id = 'story-css';
    tag.textContent = css;
    document.head.appendChild(tag);
  }

  function injectDOM() {
    /* TRANSMISSIONS cartouche in left HUD */
    if (!document.getElementById('voice-card')) {
      const left = document.getElementById('hud-left');
      if (left) {
        const card = document.createElement('div');
        card.id = 'voice-card';
        card.className = 'cartouche empty';
        card.innerHTML =
          '<div class="corner-tr"></div><div class="corner-bl"></div>' +
          '<div class="section-title">TRANSMISSIONS</div>' +
          '<div class="voice-line">' +
          '  <div class="voice-who"></div>' +
          '  <div class="voice-body"></div>' +
          '</div>';
        left.appendChild(card);
      }
    }
    /* mega-toast stack — fixed-position container, holds many toasts */
    if (!document.getElementById('toast-stack')) {
      const stack = document.createElement('div');
      stack.id = 'toast-stack';
      document.body.appendChild(stack);
    }
  }

  /* ---------- 2.5 MEGA-TOAST RENDERER ----------
     Replaces the base game's single-slot showToast with a stacking,
     longer-lived, juicier version. Detects tier from the text:
       tier-mega   — anything with ★ markers (ASCENDANT / TRANSCENDENT
                     / APOTHEOSIS / HEAVEN-RING / WAVE BURST / pickups)
       tier-multi  — DOUBLE / TRIPLE / QUAD / PENTA
       tier-multi.high — FRENZY / CARNAGE / ANNIHILATION
     Tone derives from the kind argument plus a few text heuristics. */
  const MULTI_LABELS = {
    'DOUBLE':1,'TRIPLE':1,'QUAD':1,'PENTA':1,
    'FRENZY':2,'CARNAGE':2,'ANNIHILATION':2,
  };
  const MAX_TOASTS = 4;
  function classifyToast(text, kind) {
    const t = (text || '').trim();
    let tier = 'normal';
    let high = false;
    /* multikill labels appear bare ("DOUBLE") — match exactly */
    if (MULTI_LABELS[t] !== undefined) {
      tier = 'multi';
      if (MULTI_LABELS[t] === 2) high = true;
    } else if (t.indexOf('★') !== -1) {
      tier = 'mega';
    } else if (/^CHAPTER\s/.test(t) || /^STAGE\s+[IVX]+\s+CLEAR/.test(t)) {
      /* chapter banner or stage-clear rank line — full mega treatment */
      tier = 'mega';
    }
    /* tone */
    let tone = (kind === 'rose') ? 'rose' : 'gold';
    if (tier === 'mega') {
      if (/HEAVEN|APOTHEOSIS/.test(t)) tone = 'rose';
      else if (/TRANSCENDENT|ASCENDANT/.test(t)) tone = 'gold';
    }
    /* lifetime by tier (always at least this long) */
    let life = 3000;
    if (tier === 'mega')  life = 4200;
    if (tier === 'multi') life = high ? 4200 : 3400;
    /* pickup names (use interpunct as separator) — stay long enough
       for the player to actually read what they grabbed */
    const isPickup = t.indexOf('·') !== -1 && tier === 'normal';
    if (isPickup) life = 3600;
    return { tier, high, tone, life };
  }
  function showToastMega(text, kind, ms) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const meta = classifyToast(text, kind);
    const life = (typeof ms === 'number' && ms > 0)
      ? Math.max(ms, meta.life)   // never shorter than tier minimum
      : meta.life;

    /* trim oldest if at capacity — must remove from DOM SYNCHRONOUSLY,
       because retireToast only schedules removal via setTimeout. If we
       relied on it here, stack.children.length would never decrease
       inside this loop, and the second iteration would early-return on
       the already-_retired element, spinning forever. (That was the
       freeze on heart pickups and the overdrive multikill toasts.) */
    while (stack.children.length >= MAX_TOASTS) {
      const oldest = stack.lastElementChild;
      if (!oldest) break;
      if (oldest.parentNode) oldest.parentNode.removeChild(oldest);
    }

    const el = document.createElement('div');
    el.className = 'toast-mega tone-' + meta.tone +
      (meta.tier === 'mega'  ? ' tier-mega'  : '') +
      (meta.tier === 'multi' ? (' tier-multi' + (meta.high ? ' high' : '')) : '');
    el.textContent = text;
    /* newest goes on TOP of the stack so reading flows top→down */
    stack.insertBefore(el, stack.firstChild);

    setTimeout(() => retireToast(el, /*fast=*/false), life);
  }
  function retireToast(el, fast) {
    if (!el || el._retired) return;
    el._retired = true;
    el.classList.add('exiting');
    const ms = fast ? 220 : 750;
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, ms);
  }

  /* ---------- 2. WHISPER renderer ---------- */
  function showWhisper(who, body, tone) {
    const card = document.getElementById('voice-card');
    if (!card) return;
    card.querySelector('.voice-who').textContent = who || '';
    card.querySelector('.voice-body').textContent = body || '';
    card.classList.remove('show', 'tone-rose', 'tone-bone', 'tone-void', 'empty');
    void card.offsetWidth;
    card.classList.add('show');
    if (tone && tone !== 'gold') card.classList.add('tone-' + tone);
  }

  /* ---------- 3. STORY engine ---------- */
  const STORY = {
    fired: new Set(),
    cooldownUntil: 0,
    modalCooldownUntil: 0,
    flags: null,
    reset() {
      this.fired.clear();
      this.cooldownUntil = 0;
      this.modalCooldownUntil = 0;
      this.flags = {
        seenEnemy: {}, pickedUp: {},
        firstHit: false, lowHpStage: 0,
        polKills: { 0: 0, 1: 0 },
        overkillBeats: 0, grazeBeats: 0,
        pathLeanFired: false,
        ascendantFired: false,
        lastChainSeen: 1,
        lastHpSeen: 3,
        lastOverkillSeen: 0,
        lastGrazeSeen: 0,
        lastStageSeen: 0,
      };
    },
    fire(trigger, ctx) {
      ctx = ctx || {};
      if (!this.flags) this.reset();
      const inGame = GAME.state === STATE.PLAYING ||
                     GAME.state === STATE.STORY ||
                     GAME.state === STATE.CHOICE;
      const allowAlways = trigger === 'death' || trigger === 'runStart' ||
                          trigger === 'stageStart' || trigger === 'stageClear';
      if (!inGame && !allowAlways) return;

      const cands = [];
      for (const b of BEATS) {
        if (b.trigger !== trigger) continue;
        if (this.fired.has(b.id)) continue;
        if (b.cond && !b.cond(ctx, this)) continue;
        cands.push(b);
      }
      if (!cands.length) return;
      cands.sort((a, b) => (b.priority || 0) - (a.priority || 0));
      const top = cands[0].priority || 0;
      const tier = cands.filter(c => (c.priority || 0) === top);
      const beat = tier[Math.floor(Math.random() * tier.length)];

      const now = performance.now();
      if (beat.modal) {
        if (now < this.modalCooldownUntil) return;
        this.fired.add(beat.id);
        this.modalCooldownUntil = now + 2500;
        /* also block whispers for ~8s so they don't render over the modal */
        this.cooldownUntil = Math.max(this.cooldownUntil, now + 8000);
        setTimeout(() => showStory({ speaker: beat.who, text: beat.text }),
                   beat.delay || 250);
        return;
      }
      if (now < this.cooldownUntil && (beat.priority || 0) < 8) return;
      this.fired.add(beat.id);
      /* cooldown matches the 7s fade animation so we don't overwrite
         a line the player is still reading */
      this.cooldownUntil = now + 7000;
      showWhisper(beat.who, beat.text, beat.tone || 'gold');
    },
  };

  /* ---------- 4. THE BEATS ----------
     Voices, all canon-grounded against LORE in index.html:
       VAEL          — "Vael the elder" (LORE.intro)
       LYRA          — "Lyra the younger" (LORE.intro), with the same
                       sub-attributions used by the base game:
                         "LYRA — A LETTER, YEARS OLD" (stageEnd[1])
                         "LYRA, ECHO OF VOID"          (bossIntro)
                         "LYRA, A WHISPER"             (bossPhase3)
       SUNBLADE      — "The Sunblade does not break"  (death[3])
       VOID COURT    — "When the Void Court came"     (intro[2])

     Every line below pulls from a fact already in LORE: the fall of
     the sun-court, the Court's invitation that took Lyra, the shadow
     she left him, the two-souled ship trading sun and void, the
     hungered things of the Bone Garden, the heartbeat steering the
     Sunless Sea, and the Heart of Stars where she waits.

     Whispers render in the LEFT-HUD "TRANSMISSIONS" cartouche, so
     they never overlap the play area. ~6s fade. */
  const BEATS = [

    /* ============================================================
       STAGE I — THE FORGOTTEN REACH
       Canon: a fallen sun-court orbit. Stage 1 also opens every run,
       so death-count variants live here.
       ============================================================ */
    { id:'s1a', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Forgotten Reach! Old palace, ghost guns, easy meat. WATCH the bullets, watch your polarity, GO!' },
    { id:'s1b', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'SUN soul. VOID soul. Switch when they switch. That is how I stay alive. Let\'s GO.' },
    { id:'s1c', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'SUNBLADE', tone:'bone',
      text:'lifted. ready. point me at something to break, bearer.' },
    { id:'s1d', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Hang on, sis. I am LITERALLY on my way. Tearing through everything in between.' },
    { id:'s1e', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Death cult took my sister. I am gonna take her BACK. Step one — these guys.' },

    /* cycle-aware variants for stage 1 */
    { id:'s1f', trigger:'stageStart', priority:4,
      cond:c=>c.stage===1 && GAME.deaths>=3, who:'VAEL',
      text:'Back at the Reach. AGAIN. Fine. Faster this time. NO mistakes.' },
    { id:'s1g', trigger:'stageStart', priority:4,
      cond:c=>c.stage===1 && GAME.deaths>=8, who:'SUNBLADE', tone:'bone',
      text:'again? again. swing me harder this time, bearer.' },
    { id:'s1h', trigger:'stageStart', priority:5,
      cond:c=>c.stage===1 && GAME.deaths>=15, who:'LYRA, FAR AWAY', tone:'rose',
      text:'You keep coming back. ...thank you, brother. THANK you.' },

    /* ============================================================
       ASCENSION-AWARE — fires when GAME.ascendLevel > 0. Fourth-wall
       creep that escalates with the dial. Higher priority so they
       outrank the base lines on ascended runs.
       ============================================================ */
    { id:'asc_rs1', trigger:'runStart', priority:7,
      cond:()=>GAME.ascendLevel>=1, who:'VAEL',
      text:'Loop AGAIN. Faster hands today. Sister, hold ON — encore TIME.' },
    { id:'asc_rs2', trigger:'runStart', priority:7,
      cond:()=>GAME.ascendLevel>=2, who:'SUNBLADE', tone:'bone',
      text:'bearer-of-bearers. you came back. of course you came back. lift me.' },
    { id:'asc_rs3', trigger:'runStart', priority:7,
      cond:()=>GAME.ascendLevel>=3, who:'VOID COURT', tone:'void',
      text:'...you, behind the glass. why do you keep WINDING him up. ...rude.' },
    { id:'asc_rs4', trigger:'runStart', priority:7,
      cond:()=>GAME.ascendLevel>=4, who:'VAEL',
      text:'Sky feels SCRIPTED today. Don\'t care. Sister still in there. GO.' },
    { id:'asc_rs5', trigger:'runStart', priority:7,
      cond:()=>GAME.ascendLevel>=5, who:'LYRA, FAR AWAY', tone:'rose',
      text:'Hi, brother. Hi, you-out-there. Loop FIVE. Let\'s make it look EASY.' },

    { id:'asc_s1a', trigger:'stageStart', priority:6,
      cond:c=>c.stage===1 && GAME.ascendLevel>=2, who:'SUNBLADE', tone:'bone',
      text:'reach again. still rotten. you are still sharper than it. swing.' },
    { id:'asc_s1b', trigger:'stageStart', priority:6,
      cond:c=>c.stage===1 && GAME.ascendLevel>=3, who:'VOID COURT', tone:'void',
      text:'the reach already? we hadn\'t even SAT DOWN. ...fine. show off.' },

    /* ============================================================
       STAGE II — THE BONE GARDEN
       The hungered. People who accepted the same invitation Lyra
       was offered, and finished the change. Stage 2 is what Vael is
       fighting to keep his sister from becoming.
       Canon: stageEnd[0] — "the Court took their breath and gave them
       hunger"; intro[2] — "they did not kill her. they invited her."
       ============================================================ */
    { id:'s2a', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VAEL', tone:'rose',
      text:'BONE GARDEN! Zombie fleet. They died and they fly anyway. GROSS. Light \'em up!' },
    { id:'s2b', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VOID COURT', tone:'void',
      text:'we are everywhere, sun-child. we are everyone. we will be you, too. eventually.' },
    { id:'s2c', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'SUNBLADE', tone:'bone',
      text:'they were people once. fast and clean, bearer. blade UP.' },
    { id:'s2d', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VAEL',
      text:'Cultists. Pirates. Whatever they are now. Doesn\'t matter. They WILL move.' },

    /* ============================================================
       STAGE III — THE SUNLESS SEA
       Canon (stageEnd[2]): "The Sunless Sea swallowed sound. Even my
       engine. I steered by the heartbeat she left me."
       ============================================================ */
    { id:'s3a', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'VAEL',
      text:'SUNLESS SEA! Pitch black, dead cold, and... wait. That\'s a HEARTBEAT. THAT\'S HER. PUNCH IT!' },
    { id:'s3b', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'SUNBLADE', tone:'bone',
      text:'i can\'t see down here, bearer. swing where i tell you. trust me.' },
    { id:'s3c', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'LYRA — A LETTER, YEARS OLD', tone:'rose',
      text:'"Brother — it\'s beautiful here. Don\'t come." (Yeah right.)' },
    { id:'s3d', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'VAEL',
      text:'Sister. I came a LONG way to argue with you in person. STAND. STILL.' },

    /* Stage IV's intro modal (LORE.bossIntro) already plays in the
       base game. No whisper here, intentionally. */

    /* ============================================================
       FIRST HIT — first damage of the run.
       ============================================================ */
    { id:'fh1', trigger:'firstHit', priority:6, who:'SUNBLADE', tone:'bone',
      text:'ow. that one had teeth. eyes UP, bearer.' },
    { id:'fh2', trigger:'firstHit', priority:6, who:'VAEL',
      text:'OW! Okay. Lesson learned. DODGING NOW.' },
    { id:'fh3', trigger:'firstHit', priority:6, who:'VAEL',
      text:'Right. They DO shoot back. Got it. My turn.' },

    /* ============================================================
       LOW HP — heartbeat motif, drawn from canon stageEnd[2].
       ============================================================ */
    { id:'lh1', trigger:'lowHp', priority:7, who:'SUNBLADE', tone:'bone',
      text:'one heart left, bearer. focus. you got this.' },
    { id:'lh2', trigger:'lowHp', priority:7, who:'VAEL', tone:'rose',
      text:'ONE heart. One heart and a sister waiting. PLENTY. WATCH OUT — !' },
    { id:'lh3', trigger:'lowHp', priority:8,
      cond:()=>GAME.stage>=3, who:'LYRA, A WHISPER', tone:'rose',
      text:'Brother... please. Don\'t die HERE. Not when you\'re THIS close!' },
    { id:'lh4', trigger:'lowHp', priority:8,
      cond:()=>GAME.deaths>=5, who:'VAEL',
      text:'Died before. Died a LOT. Death gets bored of me. WATCH this.' },

    /* ============================================================
       CHAIN MILESTONES — uplift. The Court starts to take notice.
       ============================================================ */
    { id:'c5a', trigger:'chain', priority:6, cond:c=>c.n===5, who:'VAEL',
      text:'FIVE COMBO! Look at me go! KEEP IT GOING!' },
    { id:'c5b', trigger:'chain', priority:6, cond:c=>c.n===5, who:'SUNBLADE', tone:'bone',
      text:'good. faster. don\'t stop now.' },

    { id:'c10a', trigger:'chain', priority:7, cond:c=>c.n===10, who:'LYRA, FAR AWAY', tone:'rose',
      text:'Vael — you are GLOWING. They can SEE you now. They are AFRAID.' },
    { id:'c10b', trigger:'chain', priority:7, cond:c=>c.n===10, who:'SUNBLADE', tone:'bone',
      text:'TEN. ten clean kills. now make it twenty.' },

    { id:'c15a', trigger:'chain', priority:8, cond:c=>c.n===15, who:'VOID COURT', tone:'void',
      text:'...stop. stop being so good at this. it is RUDE.' },

    { id:'c20a', trigger:'chain', priority:9, cond:c=>c.n===20, who:'SUNBLADE',
      text:'TWENTY. you are exactly what i was forged for. KEEP. GOING.' },

    /* ============================================================
       ASCENDANT — first chain >= 5 in a run. Reawakening.
       ============================================================ */
    { id:'asc1', trigger:'ascendant', priority:5, who:'VAEL',
      text:'YES! There it is — the OLD fire. Hello, fire. Missed you!' },
    { id:'asc2', trigger:'ascendant', priority:5, who:'SUNBLADE', tone:'bone',
      text:'we are AWAKE together. PRESS!' },

    /* ============================================================
       FIRST ENCOUNTER per enemy type. Each ties an enemy to canon —
       hollowed by the Court, given hunger, the same offer she got.
       ============================================================ */
    { id:'eR', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='reaver',   who:'VAEL',
      text:'REAVERS! Fast little jerks. Watch the bullets, match polarity, EAT \'EM!' },
    { id:'eA', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='archer',   who:'VAEL',
      text:'ARCHERS! They snipe! DO NOT sit still. KEEP MOVING!' },
    { id:'eT', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='turret',   who:'VAEL',
      text:'TURRET. Big ugly gun. Match polarity to EAT bullets, then crack the shell!' },
    { id:'eK', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='tank',     who:'SUNBLADE', tone:'bone',
      text:'tank. armored. heart is still soft. find it.' },
    { id:'eW', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='weaver',   who:'VAEL',
      text:'WEAVERS — they CURVE! Don\'t trust where they were a second ago. DODGE!' },
    { id:'eS', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='shielder', who:'VAEL',
      text:'SHIELDER! That bubble blocks shots. Hit the matching color, then GO!' },
    { id:'eP', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='splitter', who:'VOID COURT', tone:'void',
      text:'kill us! we just SPLIT! we are MANY! we are MORE!' },
    { id:'eC', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='crystal',  who:'SUNBLADE', tone:'bone',
      text:'crystal. telegraphs hard, hits HARDER. close the gap, bearer.' },
    { id:'eN', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='stinger',  who:'VAEL', tone:'rose',
      text:'STINGERS! Kamikaze swarm! DO NOT let them touch you! GO!' },

    /* ============================================================
       PICKUPS — first of each kind. Each ties a mechanic to canon.
       ============================================================ */
    { id:'pE', trigger:'pickup', priority:5, cond:c=>c.kind==='ember',   who:'VAEL',
      text:'EMBER! +1 HEART! YES YES YES!' },
    { id:'pT', trigger:'pickup', priority:5, cond:c=>c.kind==='tide',    who:'SUNBLADE', tone:'bone',
      text:'TIDE FULL. raise me when you need me, bearer.' },
    { id:'pF', trigger:'pickup', priority:5, cond:c=>c.kind==='sunfang', who:'SUNBLADE', tone:'bone',
      text:'SUNFANG. teeth. damage UP. eat them.' },
    { id:'pW', trigger:'pickup', priority:5, cond:c=>c.kind==='twin',    who:'VAEL', tone:'rose',
      text:'TRIPLE STREAM! Three lanes of pain! LET\'S GO!' },
    { id:'pS', trigger:'pickup', priority:6, cond:c=>c.kind==='spectre', who:'VAEL', tone:'void',
      text:'SPECTRE! Bullets PIERCE now! Line them UP and KILL!' },
    { id:'pC', trigger:'pickup', priority:5, cond:c=>c.kind==='chrono',  who:'VAEL',
      text:'CHRONO! TIME SLOWS! Use it, USE IT!' },
    { id:'pM', trigger:'pickup', priority:5, cond:c=>c.kind==='mirror',  who:'SUNBLADE', tone:'bone',
      text:'mirror up. their shots come BACK at them. love that.' },
    { id:'pO', trigger:'pickup', priority:6, cond:c=>c.kind==='echo',    who:'VAEL', tone:'rose',
      text:'ECHO! I have GHOSTS now! Two on my wing! HA!' },
    { id:'pH', trigger:'pickup', priority:5, cond:c=>c.kind==='halo',    who:'VAEL',
      text:'HALO! Three free seconds — BURN \'EM ALL FAST!' },

    /* ============================================================
       OVERKILL — laddered (1 / 5 / 12). The Court takes interest.
       ============================================================ */
    { id:'ok1', trigger:'overkill', priority:5,
      cond:(_,S)=>S.flags.overkillBeats<1, who:'SUNBLADE', tone:'bone',
      text:'BOOM. that\'s the stuff, bearer.' },
    { id:'ok2', trigger:'overkill', priority:5,
      cond:(_,S)=>S.flags.overkillBeats<2 && GAME.overkillCount>=5, who:'VAEL',
      text:'Did NOT mean to hit that hard. ...okay, MAYBE I did. HA!' },
    { id:'ok3', trigger:'overkill', priority:6,
      cond:(_,S)=>GAME.overkillCount>=12 && S.flags.overkillBeats<3, who:'VOID COURT', tone:'void',
      text:'...you absolute MENACE. stop it.' },

    /* ============================================================
       GRAZE — laddered (25 / 75). Sun-court combat doctrine.
       ============================================================ */
    { id:'gz1', trigger:'graze', priority:5,
      cond:(_,S)=>GAME.grazeCount>=25 && S.flags.grazeBeats<1, who:'VAEL',
      text:'MISS! Miss! MISS AGAIN! I am UNTOUCHABLE today!' },
    { id:'gz2', trigger:'graze', priority:5,
      cond:(_,S)=>GAME.grazeCount>=75 && S.flags.grazeBeats<2, who:'SUNBLADE', tone:'bone',
      text:'this is dancing, bearer. you didn\'t even notice you were dancing.' },

    /* ============================================================
       STAGE CLEAR — flavor by rank / no-hit / stage.
       ============================================================ */
    { id:'scN', trigger:'stageClear', priority:6, cond:c=>c.noHit, who:'SUNBLADE', tone:'bone',
      text:'no hit. clean as the dawn. impressive, bearer.' },
    { id:'scS', trigger:'stageClear', priority:6, cond:c=>c.rank==='S', who:'SUNBLADE', tone:'bone',
      text:'S RANK. that was BEAUTIFUL. perfect run.' },
    { id:'scA', trigger:'stageClear', priority:5, cond:c=>c.rank==='A', who:'VAEL',
      text:'A RANK! Cleaner. Faster. ONWARD!' },
    { id:'scC', trigger:'stageClear', priority:5, cond:c=>c.rank==='C', who:'VAEL', tone:'rose',
      text:'Got knocked around. Whatever. Still standing. ONWARD!' },
    { id:'sc3', trigger:'stageClear', priority:7, cond:c=>c.stage===3, who:'VAEL',
      text:'Sea is OPEN! She is RIGHT THERE! GO GO GO!' },

    /* ============================================================
       PATH LEAN — once per run, after stage 2.
       light = sun, dark = void (canon: "two souls. sun. void.")
       ============================================================ */
    { id:'pL', trigger:'pathLean', priority:5, cond:c=>c.lean==='light', who:'SUNBLADE', tone:'bone',
      text:'GOLD light, bearer. sun-court would salute you. KEEP BURNING.' },
    { id:'pD', trigger:'pathLean', priority:5, cond:c=>c.lean==='dark',  who:'VOID COURT', tone:'void',
      text:'rose-bearer. you wear our color SO well. ...too well.' },
    { id:'pB', trigger:'pathLean', priority:5, cond:c=>c.lean==='balance', who:'VAEL',
      text:'Both souls. Both colors. Sister would APPROVE. Onward!' },

    /* ============================================================
       DEATHS — refrain "I will rise" is canon (LORE.death).
       ============================================================ */
    { id:'d1', trigger:'death', priority:5, cond:()=>GAME.deaths===1, who:'VAEL',
      text:'OW. Get up. GET UP, VAEL!' },
    { id:'d2', trigger:'death', priority:5, cond:()=>GAME.deaths===2||GAME.deaths===3, who:'LYRA, A WHISPER', tone:'rose',
      text:'I told you not to come. ...come back. PLEASE come back.' },
    { id:'d3', trigger:'death', priority:5, cond:()=>GAME.deaths>=5 && GAME.deaths<10, who:'SUNBLADE', tone:'bone',
      text:'again? fine. lift me. let\'s go AGAIN.' },
    { id:'d4', trigger:'death', priority:6, cond:()=>GAME.deaths>=10, who:'VAEL',
      text:'Died before. Died for LESS. Sunblade still works. I still work. ROUND TWO!' },
    { id:'d5', trigger:'death', priority:7, cond:()=>GAME.deaths>=20, who:'VOID COURT', tone:'void',
      text:'...you really won\'t STOP. it is starting to scare us, sun-child.' },
    { id:'d6', trigger:'death', priority:8, cond:()=>GAME.deaths>=40, who:'SUNBLADE',
      text:'FORTY deaths. forty! you are RIDICULOUS, bearer. let\'s GO.' },

    /* ============================================================
       EXPANSION — extra variants for every trigger.
       Same engine: each id fires at most once per run. With more
       entries per trigger, the random pick has a wider pool, so
       runs feel less repetitive.
       ============================================================ */

    /* ---------- runStart ---------- */
    { id:'x_rs1', trigger:'runStart', priority:5, who:'VAEL',
      text:'Engines hot. Sunblade lifted. Lyra — I\'M COMING. LET\'S GO!' },
    { id:'x_rs2', trigger:'runStart', priority:5, who:'SUNBLADE', tone:'bone',
      text:'another run. another chance. lift me, bearer.' },
    { id:'x_rs3', trigger:'runStart', priority:5, who:'VAEL',
      text:'Two souls. One ship. One sister. Let\'s burn the dark down.' },
    { id:'x_rs4', trigger:'runStart', priority:5, who:'VAEL',
      text:'Watch. The. Bullets. Match the colors. Sister comes HOME!' },
    { id:'x_rs5', trigger:'runStart', priority:5, who:'SUNBLADE', tone:'bone',
      text:'point me, bearer. i was forged for this exact moment. always.' },

    /* ---------- stageStart extras ---------- */
    /* I */
    { id:'x_s1a', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Reach again. Spinning bones, dead lights. They KNOW me here. Let\'s remind them why.' },
    { id:'x_s1b', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Static on comms. Engines warm. Eyes UP. Here we GO!' },
    { id:'x_s1c', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'VAEL',
      text:'Rule one — match polarity, EAT the bullet. Rule two — there is NO rule two. PUNCH IT!' },
    { id:'x_s1d', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'SUNBLADE', tone:'bone',
      text:'the reach. the easy stage. don\'t get cocky, bearer.' },
    { id:'x_s1e', trigger:'stageStart', priority:3, cond:c=>c.stage===1, who:'LYRA, FAR AWAY', tone:'rose',
      text:'Brother... I can almost FEEL you out there. Keep coming!' },
    /* II */
    { id:'x_s2a', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VAEL',
      text:'BONE GARDEN! Skull-moons, rib-cathedrals. Beautiful. Murderous. Let\'s WORK!' },
    { id:'x_s2b', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'SUNBLADE', tone:'bone',
      text:'the dead don\'t dodge well. but they don\'t stop, either. eyes UP.' },
    { id:'x_s2c', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VOID COURT', tone:'void',
      text:'we made them this way. we will make YOU this way. eventually.' },
    { id:'x_s2d', trigger:'stageStart', priority:3, cond:c=>c.stage===2, who:'VAEL', tone:'rose',
      text:'Skip the sermon, ghouls. Where. Is. My. SISTER.' },
    /* III */
    { id:'x_s3a', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'VAEL',
      text:'Sunless Sea. Black as the inside of an eye. ...is that an EYE?? IS THAT AN EYE?!' },
    { id:'x_s3b', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'SUNBLADE', tone:'bone',
      text:'darker than i remember. swing CLEAN. no wasted strokes, bearer.' },
    { id:'x_s3c', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'LYRA, A WHISPER', tone:'rose',
      text:'Brother... it is COLD here. Hurry. HURRY.' },
    { id:'x_s3d', trigger:'stageStart', priority:3, cond:c=>c.stage===3, who:'VAEL', tone:'rose',
      text:'Heartbeat\'s LOUDER. Off-rhythm. Hers. SHE\'S CLOSE — DON\'T BLINK!' },

    /* ---------- firstHit extras ---------- */
    { id:'x_fh1', trigger:'firstHit', priority:6, who:'VAEL',
      text:'OW! That\'s a FREE one. Won\'t get another!' },
    { id:'x_fh2', trigger:'firstHit', priority:6, who:'SUNBLADE', tone:'bone',
      text:'tasted teeth. yours, hopefully. theirs, soon.' },
    { id:'x_fh3', trigger:'firstHit', priority:6, who:'VAEL',
      text:'Right. THAT\'S what bleeding feels like. Forgot. CONTINUING.' },

    /* ---------- lowHp extras ---------- */
    { id:'x_lh1', trigger:'lowHp', priority:7, who:'SUNBLADE', tone:'bone',
      text:'thin ice, bearer. one breath. one chance. swing TRUE.' },
    { id:'x_lh2', trigger:'lowHp', priority:7, who:'VAEL',
      text:'Half-dead. Twice as ANGRY. Their problem now.' },
    { id:'x_lh3', trigger:'lowHp', priority:7, who:'SUNBLADE', tone:'bone',
      text:'you can do this with one heart. you\'ve done it with NONE.' },
    { id:'x_lh4', trigger:'lowHp', priority:8,
      cond:()=>GAME.stage>=2, who:'VAEL',
      text:'NOPE. Not dying here. Not in this DUMP. Lyra\'s WAITING!' },

    /* ---------- chain extras (existing milestones) ---------- */
    { id:'x_c5a', trigger:'chain', priority:6, cond:c=>c.n===5, who:'VAEL',
      text:'FIVE in a row! That was almost a SONG! KEEP THE BEAT!' },
    { id:'x_c5b', trigger:'chain', priority:6, cond:c=>c.n===5, who:'VAEL',
      text:'Five clean! Combo COOKING! DON\'T DROP IT!' },
    { id:'x_c10a', trigger:'chain', priority:7, cond:c=>c.n===10, who:'VAEL',
      text:'TEN COMBO! I am COOKING! Don\'t break it, don\'t break it!' },
    { id:'x_c10b', trigger:'chain', priority:7, cond:c=>c.n===10, who:'VOID COURT', tone:'void',
      text:'this... is not part of the script. who taught him this?' },
    { id:'x_c15a', trigger:'chain', priority:8, cond:c=>c.n===15, who:'SUNBLADE', tone:'bone',
      text:'FIFTEEN. their bullets can\'t keep up. NEITHER CAN MINE.' },
    { id:'x_c20a', trigger:'chain', priority:9, cond:c=>c.n===20, who:'LYRA, FAR AWAY', tone:'rose',
      text:'Vael — I SEE you. The whole sea sees you. KEEP BURNING.' },
    /* NEW milestones at 25 / 30 — the watcher fires these (patched below) */
    { id:'x_c25a', trigger:'chain', priority:9, cond:c=>c.n===25, who:'VAEL',
      text:'TWENTY-FIVE?! What is HAPPENING?! KEEP IT GOING!' },
    { id:'x_c25b', trigger:'chain', priority:9, cond:c=>c.n===25, who:'SUNBLADE', tone:'bone',
      text:'twenty-five. unprecedented. don\'t stop now, bearer.' },
    { id:'x_c30a', trigger:'chain', priority:10, cond:c=>c.n===30, who:'VOID COURT', tone:'void',
      text:'...okay. fine. we are scared now. happy?' },
    { id:'x_c30b', trigger:'chain', priority:10, cond:c=>c.n===30, who:'SUNBLADE',
      text:'THIRTY. you have left the score-sheet, bearer. you are MYTH now.' },

    /* ---------- ascendant extras ---------- */
    { id:'x_asc1', trigger:'ascendant', priority:5, who:'VAEL',
      text:'FIRE\'S BACK! HA! Watch out, sis — I\'m SHOWING UP!' },
    { id:'x_asc2', trigger:'ascendant', priority:5, who:'SUNBLADE', tone:'bone',
      text:'the old steel SINGS. press HARD, bearer.' },
    { id:'x_asc3', trigger:'ascendant', priority:5, who:'VOID COURT', tone:'void',
      text:'...he\'s awake. he\'s actually awake. ...uh oh.' },

    /* ---------- enemyFirst — second-tier per type ---------- */
    { id:'x_eR', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='reaver',   who:'SUNBLADE', tone:'bone',
      text:'reavers. small, fast, dumb. carve them, bearer.' },
    { id:'x_eA', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='archer',   who:'SUNBLADE', tone:'bone',
      text:'archers. they aim at sound. silence them first.' },
    { id:'x_eT', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='turret',   who:'VAEL',
      text:'TURRET! Rotating spiral! Find the gap, dance through, KILL IT!' },
    { id:'x_eK', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='tank',     who:'VAEL',
      text:'TANK! Chunky boy! Wall of bullets, ONE gap! SLIP THE GAP!' },
    { id:'x_eW', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='weaver',   who:'SUNBLADE', tone:'bone',
      text:'weavers curve. bullets curve. you DO NOT curve. straighten them.' },
    { id:'x_eS', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='shielder', who:'VAEL',
      text:'SHIELDER. Wrong color = blocked. RIGHT color = dead. EASY!' },
    { id:'x_eP', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='splitter', who:'VAEL',
      text:'SPLITTER! It splits when it dies! BE READY — more incoming!' },
    { id:'x_eC', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='crystal',  who:'VAEL',
      text:'CRYSTAL! Big telegraph, BIGGER blast! GET OUT OF THE BURST!' },
    { id:'x_eN', trigger:'enemyFirst', priority:4, cond:c=>c.kind==='stinger',  who:'SUNBLADE', tone:'bone',
      text:'stingers. children with knives. quick, bearer. quick.' },

    /* ---------- pickup — second-tier per type ---------- */
    { id:'x_pE', trigger:'pickup', priority:5, cond:c=>c.kind==='ember',   who:'SUNBLADE', tone:'bone',
      text:'heart, restored. don\'t waste it, bearer.' },
    { id:'x_pT', trigger:'pickup', priority:5, cond:c=>c.kind==='tide',    who:'VAEL',
      text:'TIDE! Soul-bar FULL! Save it for a wall of bullets!' },
    { id:'x_pF', trigger:'pickup', priority:5, cond:c=>c.kind==='sunfang', who:'VAEL',
      text:'FANG STACK! Damage just got SCARY! Things are gonna POP!' },
    { id:'x_pW', trigger:'pickup', priority:5, cond:c=>c.kind==='twin',    who:'SUNBLADE', tone:'bone',
      text:'tri-stream. three lanes. obliterate.' },
    { id:'x_pS', trigger:'pickup', priority:6, cond:c=>c.kind==='spectre', who:'SUNBLADE', tone:'bone',
      text:'pierce. bullets go THROUGH them. line them up.' },
    { id:'x_pC', trigger:'pickup', priority:5, cond:c=>c.kind==='chrono',  who:'SUNBLADE', tone:'bone',
      text:'time slows. the world owes you this breath. take it, bearer.' },
    { id:'x_pM', trigger:'pickup', priority:5, cond:c=>c.kind==='mirror',  who:'VAEL',
      text:'MIRROR! Their shots come BACK! Free DPS, baby!' },
    { id:'x_pO', trigger:'pickup', priority:6, cond:c=>c.kind==='echo',    who:'SUNBLADE', tone:'bone',
      text:'two ghosts. they aim where you can\'t. trust them, bearer.' },
    { id:'x_pH', trigger:'pickup', priority:5, cond:c=>c.kind==='halo',    who:'SUNBLADE', tone:'bone',
      text:'halo. three seconds of mercy. spend it WELL.' },

    /* ---------- overkill extras ---------- */
    { id:'x_ok1', trigger:'overkill', priority:5,
      cond:(_,S)=>S.flags.overkillBeats<1, who:'VAEL',
      text:'OBLITERATED! Did you SEE that?! Tell me you saw that!' },
    { id:'x_ok2', trigger:'overkill', priority:5,
      cond:(_,S)=>S.flags.overkillBeats<2 && GAME.overkillCount>=5, who:'SUNBLADE', tone:'bone',
      text:'wasted. obliterated. perfect. again, bearer.' },
    { id:'x_ok3', trigger:'overkill', priority:6,
      cond:(_,S)=>GAME.overkillCount>=12 && S.flags.overkillBeats<3, who:'VAEL',
      text:'Twelve clean obliterations. The Court has GOT to be running out of guys.' },

    /* ---------- graze extras ---------- */
    { id:'x_gz1', trigger:'graze', priority:5,
      cond:(_,S)=>GAME.grazeCount>=25 && S.flags.grazeBeats<1, who:'SUNBLADE', tone:'bone',
      text:'their bullets pass like rumors, bearer. you are no longer what they aim at.' },
    { id:'x_gz2', trigger:'graze', priority:5,
      cond:(_,S)=>GAME.grazeCount>=75 && S.flags.grazeBeats<2, who:'VAEL',
      text:'Seventy-five MISSES! HA! Stop SHOOTING me, I\'m BUSY!' },

    /* ---------- stageClear extras ---------- */
    { id:'x_scN', trigger:'stageClear', priority:6, cond:c=>c.noHit, who:'VAEL',
      text:'PERFECT! NO HITS! Did I just do that?! HA!' },
    { id:'x_scS', trigger:'stageClear', priority:6, cond:c=>c.rank==='S', who:'VAEL',
      text:'S RANK?! Lyra is gonna be SO MAD she missed this!' },
    { id:'x_scA', trigger:'stageClear', priority:5, cond:c=>c.rank==='A', who:'SUNBLADE', tone:'bone',
      text:'A. clean. onward, bearer.' },
    { id:'x_scC', trigger:'stageClear', priority:5, cond:c=>c.rank==='C', who:'SUNBLADE', tone:'bone',
      text:'messy. but standing. that\'s what counts.' },
    { id:'x_sc3', trigger:'stageClear', priority:7, cond:c=>c.stage===3, who:'SUNBLADE',
      text:'the sea splits. she is a heartbeat away. STAY SHARP.' },

    /* ---------- pathLean extras ---------- */
    { id:'x_pL', trigger:'pathLean', priority:5, cond:c=>c.lean==='light', who:'VAEL',
      text:'Pure SUN. They can\'t even LOOK at me. GOOD!' },
    { id:'x_pD', trigger:'pathLean', priority:5, cond:c=>c.lean==='dark',  who:'SUNBLADE', tone:'bone',
      text:'the void path, bearer. her shadow knows you well.' },
    { id:'x_pB', trigger:'pathLean', priority:5, cond:c=>c.lean==='balance', who:'LYRA, FAR AWAY', tone:'rose',
      text:'Both, brother. You always could juggle. Keep going.' },

    /* ---------- death extras ---------- */
    { id:'x_d1', trigger:'death', priority:5, cond:()=>GAME.deaths===1, who:'SUNBLADE', tone:'bone',
      text:'you fell. lift me. we go again, bearer.' },
    { id:'x_d2', trigger:'death', priority:5, cond:()=>GAME.deaths===2||GAME.deaths===3, who:'VAEL',
      text:'Hate this part. Hate it. Get up anyway. GO.' },
    { id:'x_d3', trigger:'death', priority:5, cond:()=>GAME.deaths>=5 && GAME.deaths<10, who:'VAEL',
      text:'Five deaths in. Five. WHATEVER. ROUND SIX!' },
    { id:'x_d4', trigger:'death', priority:6, cond:()=>GAME.deaths>=10, who:'SUNBLADE',
      text:'you keep dying. you keep coming back. either you\'re stupid or you\'re stubborn. probably both.' },
    { id:'x_d5', trigger:'death', priority:7, cond:()=>GAME.deaths>=20, who:'LYRA, A WHISPER', tone:'rose',
      text:'Brother... I am here. I am still here. Try AGAIN.' },
    { id:'x_d6', trigger:'death', priority:8, cond:()=>GAME.deaths>=40, who:'VAEL',
      text:'Forty? Forty deaths? Embarrassing. Doing it anyway. GO.' },
  ];

  /* ---------- 5. HOOKS (monkey-patch + watcher) ---------- */
  function installPatches() {
    /* showToast: route every base-game call through our mega renderer.
       Signature is preserved (text, kind, ms) so callers don't change. */
    window.showToast = function (text, kind, ms) {
      showToastMega(text, kind, ms);
    };

    /* startGame: reset story state, fire runStart */
    const _startGame = startGame;
    window.startGame = function () {
      STORY.reset();
      _startGame.apply(this, arguments);
      STORY.flags.lastHpSeen     = player.hp;
      STORY.flags.lastChainSeen  = GAME.chain;
      STORY.flags.lastOverkillSeen = GAME.overkillCount;
      STORY.flags.lastGrazeSeen    = GAME.grazeCount;
      STORY.flags.lastStageSeen    = GAME.stage;
      STORY.fire('runStart', {});
    };

    /* startStage: fire stage-start beats. Stage 4 already shows a
       boss-intro modal in the original code — skip our whisper there. */
    const _startStage = startStage;
    window.startStage = function (n) {
      _startStage.apply(this, arguments);
      if (!STORY.flags) STORY.reset();
      STORY.flags.lastHpSeen   = player.hp;
      STORY.flags.lowHpStage   = 0;
      STORY.flags.lastStageSeen = n;
      if (n !== 4) {
        setTimeout(() => STORY.fire('stageStart', { stage: n }), 600);
      }
    };

    /* endStage: fire stage-clear flavor exactly once per stage.
       The original endStage recurses via setTimeout while enemies are
       still alive, so we gate on (a) all enemies actually dead, and
       (b) a per-stage flag. */
    const _endStage = endStage;
    let stageClearedFor = 0;
    window.endStage = function () {
      _endStage.apply(this, arguments);
      const stage = GAME.stage;
      const enemiesAlive = (typeof enemies !== 'undefined') &&
                           enemies.some(e => e.alive);
      if (enemiesAlive) return;             // recursive wait — skip
      if (stageClearedFor === stage) return; // already fired this stage
      stageClearedFor = stage;

      const noHit = (player.hp >= GAME.stageStartHp);
      const maxC  = GAME.maxChainThisStage;
      let rank = 'C';
      if (noHit && maxC >= 8)        rank = 'S';
      else if (noHit || maxC >= 5)   rank = 'A';
      else if (maxC >= 3)            rank = 'B';
      setTimeout(() => STORY.fire('stageClear', { stage, noHit, rank }), 1800);

      if (!STORY.flags.pathLeanFired && stage >= 2) {
        const L = STORY.flags.polKills[0] || 0;
        const D = STORY.flags.polKills[1] || 0;
        if (L + D >= 20) {
          let lean = 'balance';
          if (L > D * 1.5)      lean = 'light';
          else if (D > L * 1.5) lean = 'dark';
          STORY.flags.pathLeanFired = true;
          setTimeout(() => STORY.fire('pathLean', { lean }), 3200);
        }
      }
    };
    /* reset the per-run gate when a new run begins */
    const _startGameForGate = window.startGame;
    window.startGame = function () {
      stageClearedFor = 0;
      _startGameForGate.apply(this, arguments);
    };

    /* triggerDeath */
    const _triggerDeath = triggerDeath;
    window.triggerDeath = function () {
      _triggerDeath.apply(this, arguments);
      STORY.fire('death', {});
    };

    /* applyPickup — fire on first of each kind */
    const _applyPickup = applyPickup;
    window.applyPickup = function (p) {
      _applyPickup.apply(this, arguments);
      if (p && p.kind && !STORY.flags.pickedUp[p.kind]) {
        STORY.flags.pickedUp[p.kind] = true;
        const kind = p.kind;
        setTimeout(() => STORY.fire('pickup', { kind }), 350);
      }
    };

    /* damageEnemy — first encounter per enemy type.
       NOTE: enemy objects use `e.type` (ENEMY_DEFS key), not `e.kind`. */
    const _damageEnemy = damageEnemy;
    window.damageEnemy = function (e, dmg, byPol, _isChain) {
      if (e && e.alive && e.type && !STORY.flags.seenEnemy[e.type]) {
        STORY.flags.seenEnemy[e.type] = true;
        const kind = e.type;
        setTimeout(() => STORY.fire('enemyFirst', { kind }), 200);
      }
      return _damageEnemy.apply(this, arguments);
    };

    /* killEnemy — tally polarity kills for path-lean detection */
    const _killEnemy = killEnemy;
    window.killEnemy = function (e, byPol) {
      if (e && (e.pol === 0 || e.pol === 1)) {
        STORY.flags.polKills[e.pol] = (STORY.flags.polKills[e.pol] || 0) + 1;
      }
      return _killEnemy.apply(this, arguments);
    };
  }

  /* Watcher — polls every ~80ms for milestone triggers that do not
     have a clean function-level hook. */
  function installWatcher() {
    setInterval(() => {
      if (!STORY.flags) return;
      if (GAME.state !== STATE.PLAYING) return;
      const f = STORY.flags;

      /* chain milestones — fire each tier exactly when crossed */
      if (GAME.chain !== f.lastChainSeen) {
        const c = GAME.chain;
        if (c > f.lastChainSeen) {
          if (c >= 5  && f.lastChainSeen < 5)  STORY.fire('chain', { n: 5  });
          if (c >= 10 && f.lastChainSeen < 10) STORY.fire('chain', { n: 10 });
          if (c >= 15 && f.lastChainSeen < 15) STORY.fire('chain', { n: 15 });
          if (c >= 20 && f.lastChainSeen < 20) STORY.fire('chain', { n: 20 });
          if (c >= 25 && f.lastChainSeen < 25) STORY.fire('chain', { n: 25 });
          if (c >= 30 && f.lastChainSeen < 30) STORY.fire('chain', { n: 30 });
        }
        f.lastChainSeen = GAME.chain;
      }

      /* ascendant — first chain >= 5 in this run */
      if (!f.ascendantFired && GAME.chain >= 5) {
        f.ascendantFired = true;
        STORY.fire('ascendant', {});
      }

      /* hp transitions */
      if (player && player.alive) {
        const hp = player.hp;
        if (hp < f.lastHpSeen) {
          if (!f.firstHit && hp < player.maxHp) {
            f.firstHit = true;
            STORY.fire('firstHit', {});
          }
          if (hp === 1 && f.lowHpStage !== GAME.stage) {
            f.lowHpStage = GAME.stage;
            STORY.fire('lowHp', {});
          }
        }
        f.lastHpSeen = hp;
      }

      /* overkill milestone (1 / 5 / 12) */
      if (GAME.overkillCount > f.lastOverkillSeen) {
        const before = f.lastOverkillSeen, after = GAME.overkillCount;
        const tiers = [1, 5, 12];
        for (const t of tiers) {
          if (after >= t && before < t) {
            STORY.fire('overkill', {});
            f.overkillBeats += 1;
            break;
          }
        }
        f.lastOverkillSeen = after;
      }

      /* graze milestone (25 / 75) */
      if (GAME.grazeCount > f.lastGrazeSeen) {
        const before = f.lastGrazeSeen, after = GAME.grazeCount;
        const tiers = [25, 75];
        for (const t of tiers) {
          if (after >= t && before < t) {
            STORY.fire('graze', {});
            f.grazeBeats += 1;
            break;
          }
        }
        f.lastGrazeSeen = after;
      }
    }, 80);
  }

  function init() {
    injectCSS();
    injectDOM();
    STORY.reset();
    installPatches();
    installWatcher();
    /* installGameplayPolish() stays DISABLED — its pattern overrides
       were too aggressive. We do production tuning instead, below. */
    installShipPolish();
    installGameplayBalance();
    installLevelDispatcher();
    installBossArt();
    installBossMovement();
    installBossPhaseMusic();
    installBossDrama();
    installBossEntry();
    installBossRage();
    installBossBulletStyle();
    installEnemyArt();
    /* expose for debugging */
    window.STORY = STORY;
    window.STORY_BEATS = BEATS;
  }

  /* =====================================================================
     6. GAMEPLAY POLISH — bullet patterns + bullet motion
     ---------------------------------------------------------------------
     Replaces the chunky enemies' aimed-cone fire with real shapes:
       turret  →  rotating SPIRAL (5 arms, picks up to 6 in late stages)
       tank    →  WALL of straight bullets with one player-aligned GAP
       weaver  →  CURVING SNAKES (bullets that arc mid-flight)
       crystal →  PETAL FLOWER, slowed inner shell + fast outer shell
       shielder→  AIMED PAIR + slow rotating RING burst
     Adds a curving-bullet motion via a post-pass on updateBullets so any
     enemy bullet with `b.curveRate` arcs smoothly while in flight.
     Player movement is intentionally untouched — it's already tight.
     ===================================================================== */
  function installGameplayPolish() {
    if (typeof bullets === 'undefined' ||
        typeof updateBullets !== 'function' ||
        typeof spawnEnemyBullet !== 'function') return;

    /* curving-bullet post-process: rotate non-friendly bullet velocities
       by their curveRate (rad/sec) each frame. Friendly/halberd/laser
       bullets are skipped so the player's shots stay straight. */
    const _updateBullets = updateBullets;
    window.updateBullets = function (dt) {
      _updateBullets.call(this, dt);
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b || b.dead || b.friendly) continue;
        if (!b.curveRate) continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp < 0.001) continue;
        const ang = Math.atan2(b.vy, b.vx) + b.curveRate * dt;
        b.vx = Math.cos(ang) * sp;
        b.vy = Math.sin(ang) * sp;
      }
    };

    /* helper: spawn enemy bullet, then optionally tag with extras
       (curveRate for snakes, etc.) */
    function spawnEB(x, y, vx, vy, pol, dmg, r, extras) {
      spawnEnemyBullet(x, y, vx, vy, pol, dmg, r);
      if (extras && bullets.length) Object.assign(bullets[bullets.length - 1], extras);
    }

    /* short telegraph ring before a heavy pattern fires — reads as
       intentional, not random spray */
    function telegraph(e, scale, life) {
      if (typeof particles === 'undefined') return;
      particles.push({
        x: e.x, y: e.y, vx: 0, vy: 0,
        life: life || 0.4, max: life || 0.4,
        r: e.drawR * (scale || 1.4),
        color: pickColor(e.pol, true), type: 'ring',
      });
    }

    /* ===== TURRET — rotating spiral ===== */
    if (typeof updateTurret === 'function') {
      window.updateTurret = function (e, dt) {
        if (e.y < e.state.targetY) { e.y += e.vy * dt; return; }
        e.vy *= 0.92;
        e.state.angle = (e.state.angle || 0) + dt * 2.2 * (e.state.spinDir || 1);
        if (e.fireCD <= 0) {
          e.fireCD = e.fireRate;
          const arms = (GAME.stage >= 3) ? 6 : 5;
          for (let arm = 0; arm < arms; arm++) {
            const ang = e.state.angle + (arm / arms) * TAU;
            spawnEnemyBullet(
              e.x, e.y,
              Math.cos(ang) * e.bulletSpeed,
              Math.sin(ang) * e.bulletSpeed,
              e.pol, e.bulletDmg, 5
            );
          }
        }
      };
    }

    /* ===== TANK — wall with one player-aligned gap =====
       11 bullets across a wide row, gap aligned to the player's column
       at fire time so it reads as "slide into the gap" */
    if (typeof updateTank === 'function') {
      window.updateTank = function (e, dt) {
        if (e.y < e.state.targetY) e.y += e.vy * dt;
        else { e.vy *= 0.94; e.x += (e.vx || 0) * dt; }
        if (e.fireCD <= 0 && e.y > 0) {
          e.fireCD = e.fireRate;
          telegraph(e, 1.7, 0.5);
          /* gap slot: clamp player offset to within wall span */
          const colWidth = 26;
          const half = 5; // 11 columns, indices -5..5
          let slot = Math.round((player.x - e.x) / colWidth);
          slot = Math.max(-half, Math.min(half, slot));
          const sp = e.bulletSpeed * 0.85;
          for (let i = -half; i <= half; i++) {
            if (i === slot) continue;
            spawnEnemyBullet(
              e.x + i * colWidth, e.y + e.drawR * 0.4,
              0, sp, e.pol, e.bulletDmg, 6
            );
          }
        }
      };
    }

    /* ===== WEAVER — curving snake bullets =====
       3 bullets fan out, but the outer two arc opposite directions */
    if (typeof updateWeaver === 'function') {
      window.updateWeaver = function (e, dt) {
        e.y += e.vy * dt;
        e.x = e.state.baseX + Math.sin(e.age * e.state.freq) * e.state.amp;
        if (e.fireCD <= 0 && e.y > 20 && e.y < H - 80) {
          e.fireCD = e.fireRate;
          const ang = Math.atan2(player.y - e.y, player.x - e.x);
          const spreads = [-0.18, 0, 0.18];
          const curves  = [-0.9,  0, 0.9 ];
          for (let i = 0; i < 3; i++) {
            const a = ang + spreads[i];
            spawnEB(
              e.x, e.y,
              Math.cos(a) * e.bulletSpeed,
              Math.sin(a) * e.bulletSpeed,
              e.pol, e.bulletDmg, 5,
              curves[i] !== 0 ? { curveRate: curves[i] } : null
            );
          }
        }
      };
    }

    /* ===== CRYSTAL — petal flower =====
       6 petals, fast outer shell + slow inner shell */
    if (typeof fireCrystalVolley === 'function') {
      window.fireCrystalVolley = function (e) {
        if (typeof AUDIO !== 'undefined') {
          AUDIO.enemyShot && AUDIO.enemyShot();
          AUDIO.blip && AUDIO.blip(180, 0.3, 'sawtooth', 0.18);
        }
        telegraph(e, 1.7, 0.55);
        const baseAng = Math.atan2(player.y - e.y, player.x - e.x);
        const petals = 6;
        for (let i = 0; i < petals; i++) {
          const a = baseAng + (i - (petals - 1) / 2) * 0.32;
          spawnEnemyBullet(
            e.x, e.y,
            Math.cos(a) * e.bulletSpeed,
            Math.sin(a) * e.bulletSpeed,
            e.pol, e.bulletDmg, 6
          );
          spawnEnemyBullet(
            e.x, e.y,
            Math.cos(a) * e.bulletSpeed * 0.55,
            Math.sin(a) * e.bulletSpeed * 0.55,
            e.pol, e.bulletDmg, 5
          );
        }
        for (let i = 0; i < 16; i++) {
          const a = rand(0, TAU);
          particles.push({
            x: e.x, y: e.y,
            vx: Math.cos(a) * rand(80, 180), vy: Math.sin(a) * rand(80, 180),
            life: 0.45, max: 0.45, r: rand(1.5, 3),
            color: i % 3 === 0 ? '#ffffff' : pickColor(e.pol, true), type: 'spark',
          });
        }
      };
    }

    /* ===== SHIELDER — aimed pair + slow rotating ring =====
       Player still has the original "duck the aimed shots" read, plus
       a slow ring that they have to dodge by repositioning. */
    if (typeof updateShielder === 'function') {
      window.updateShielder = function (e, dt) {
        if (!e.state.targetReached) {
          if (e.y < e.state.targetY) e.y += e.vy * dt;
          else { e.state.targetReached = true; e.state.driftBaseX = e.x; }
        } else {
          e.x = e.state.driftBaseX + Math.sin(e.age * 0.9) * 50;
        }
        e.fireCD -= dt;
        if (e.fireCD <= 0 && e.state.targetReached) {
          e.fireCD = e.fireRate;
          const ang = Math.atan2(player.y - e.y, player.x - e.x);
          /* aimed pair (close to original) */
          for (let i = -1; i <= 1; i += 2) {
            const a = ang + i * 0.05;
            spawnEnemyBullet(
              e.x + i * 6, e.y + e.drawR * 0.6,
              Math.cos(a) * e.bulletSpeed,
              Math.sin(a) * e.bulletSpeed,
              e.pol, e.bulletDmg, 6
            );
          }
          /* slow rotating ring (4 bullets) */
          const ringSp = e.bulletSpeed * 0.55;
          const phase  = e.age * 0.7;
          for (let i = 0; i < 4; i++) {
            const a = phase + (i / 4) * TAU;
            spawnEnemyBullet(
              e.x, e.y,
              Math.cos(a) * ringSp,
              Math.sin(a) * ringSp,
              e.pol, e.bulletDmg, 5
            );
          }
          if (typeof AUDIO !== 'undefined' && AUDIO.enemyShot) AUDIO.enemyShot();
        }
      };
    }
  }

  /* =====================================================================
     7. SHIP POLISH — visceral player-feedback FX
     ---------------------------------------------------------------------
     Patches player.update / player.fire / applyPickup to emit particles
     that make moving / shooting / collecting feel cool. All effects are
     particle-based (no canvas-level patches), so they layer cleanly on
     whatever the base draw code does.
       movement  → directional thrust trail; shed-puffs on direction flip
       fire      → muzzle puff and a scaling ring at the nose
       pickup    → 1.0s aura halo emitting orbiting glints
       low HP    → smoke trail when hp == 1
     ===================================================================== */
  function installShipPolish() {
    if (typeof player === 'undefined' || typeof particles === 'undefined') return;

    /* per-frame ship-fx state, tracked here, not on player */
    const SHIP = {
      lastVx: 0, lastVy: 0,
      lastFireCD: 0,
      pickupHaloTime: 0,
      pickupHaloColor: '#00e5ff',
      smokeT: 0,
    };

    /* ---- thrust + flip-puff ---- */
    if (typeof player.update === 'function') {
      const _playerUpdate = player.update;
      player.update = function (dt) {
        _playerUpdate.call(this, dt);
        if (!this.alive || this.warpTime > 0) return;
        if (this.dodgeTime > 0) return;            // dodge has its own trail
        if (GAME.state !== STATE.PLAYING) return;

        const sp = Math.hypot(this.vx, this.vy);
        const col = (typeof pickColor === 'function')
          ? pickColor(this.pol, true) : '#00e5ff';

        /* directional thrust trail — emit behind the velocity vector */
        if (sp > 50) {
          const ang = Math.atan2(this.vy, this.vx);
          const rate = 0.55 + Math.min(0.4, sp / 700);  // 0.55..0.95
          if (Math.random() < rate) {
            particles.push({
              x: this.x - Math.cos(ang) * 8 + rand(-2, 2),
              y: this.y - Math.sin(ang) * 8 + rand(-2, 2),
              vx: -Math.cos(ang) * (sp * 0.18) + rand(-12, 12),
              vy: -Math.sin(ang) * (sp * 0.18) + rand(-12, 12),
              life: 0.28, max: 0.28, r: rand(1.0, 2.2),
              color: col, type: 'spark',
            });
          }
        }

        /* flip-puff — when the player snaps their input direction,
           shed a small ring on the side they just left */
        const flippedX = (Math.sign(this.vx) !== Math.sign(SHIP.lastVx)) &&
                         Math.abs(SHIP.lastVx) > 80;
        const flippedY = (Math.sign(this.vy) !== Math.sign(SHIP.lastVy)) &&
                         Math.abs(SHIP.lastVy) > 80;
        if (flippedX || flippedY) {
          particles.push({
            x: this.x - Math.sign(SHIP.lastVx) * 6,
            y: this.y - Math.sign(SHIP.lastVy) * 6,
            vx: 0, vy: 0,
            life: 0.22, max: 0.22, r: 7,
            color: col, type: 'ring',
          });
          for (let i = 0; i < 5; i++) {
            const a = rand(0, TAU);
            particles.push({
              x: this.x, y: this.y,
              vx: Math.cos(a) * rand(40, 110),
              vy: Math.sin(a) * rand(40, 110),
              life: 0.22, max: 0.22, r: rand(1, 2),
              color: col, type: 'spark',
            });
          }
        }
        SHIP.lastVx = this.vx;
        SHIP.lastVy = this.vy;

        /* fire detection — fireCD just got reset (curr > prev) means a
           shot fired this frame. Emit a muzzle puff. */
        if (this.fireCD > SHIP.lastFireCD + 0.001 && this.fireCD > 0.04) {
          for (let i = 0; i < 3; i++) {
            const spread = rand(-0.3, 0.3);
            particles.push({
              x: this.x + rand(-2, 2),
              y: this.y - 14,
              vx: Math.sin(spread) * rand(40, 90),
              vy: -Math.cos(spread) * rand(120, 220),
              life: 0.18, max: 0.18, r: rand(1.2, 2.2),
              color: col, type: 'spark',
            });
          }
          /* tiny ring at the nose */
          particles.push({
            x: this.x, y: this.y - 12,
            vx: 0, vy: 0,
            life: 0.14, max: 0.14, r: 6,
            color: col, type: 'ring',
          });
        }
        SHIP.lastFireCD = this.fireCD;

        /* pickup halo aura — orbiting glints around the ship */
        if (SHIP.pickupHaloTime > 0) {
          SHIP.pickupHaloTime = Math.max(0, SHIP.pickupHaloTime - dt);
          const phase = (1 - SHIP.pickupHaloTime / 1.0);
          const radius = 14 + 18 * phase;
          for (let i = 0; i < 2; i++) {
            const a = rand(0, TAU);
            particles.push({
              x: this.x + Math.cos(a) * radius,
              y: this.y + Math.sin(a) * radius,
              vx: -Math.sin(a) * 30,
              vy:  Math.cos(a) * 30,
              life: 0.30, max: 0.30, r: rand(1.4, 2.4),
              color: SHIP.pickupHaloColor, type: 'spark',
            });
          }
          /* expanding ring on the leading edge of the halo */
          if (Math.random() < 0.25) {
            particles.push({
              x: this.x, y: this.y, vx: 0, vy: 0,
              life: 0.40, max: 0.40, r: radius,
              color: SHIP.pickupHaloColor, type: 'ring',
            });
          }
        }

        /* low-hp smoke trail */
        if (this.hp === 1) {
          SHIP.smokeT += dt;
          if (SHIP.smokeT > 0.06) {
            SHIP.smokeT = 0;
            particles.push({
              x: this.x + rand(-4, 4),
              y: this.y + rand(0, 8),
              vx: rand(-15, 15), vy: rand(20, 60),
              life: 0.55, max: 0.55, r: rand(1.6, 2.6),
              color: '#7a3a55', type: 'spark',
            });
          }
        }
      };
    }

    /* ---- pickup halo trigger ----
       Wrap the EXISTING patched window.applyPickup so the halo lights
       up on every pickup, with a per-pickup color. */
    if (typeof window.applyPickup === 'function') {
      const _patchedApply = window.applyPickup;
      window.applyPickup = function (p) {
        _patchedApply.apply(this, arguments);
        SHIP.pickupHaloTime = 1.0;
        if (p && p.kind && typeof PICKUP_DEFS !== 'undefined' && PICKUP_DEFS[p.kind]) {
          SHIP.pickupHaloColor = PICKUP_DEFS[p.kind].color || '#00e5ff';
        }
        /* outward bloom — distinct color per pickup, layered on the
           base game's existing pickup ring */
        for (let i = 0; i < 3; i++) {
          setTimeout(() => {
            if (!player.alive) return;
            particles.push({
              x: player.x, y: player.y, vx: 0, vy: 0,
              life: 0.55, max: 0.55, r: 22 + i * 8,
              color: SHIP.pickupHaloColor, type: 'ring',
            });
          }, i * 90);
        }
      };
    }
  }

  /* =====================================================================
     8. GAMEPLAY BALANCE — production tuning
     ---------------------------------------------------------------------
     The base game's enemy fire rates were tuned for individual encounters,
     not for the wave density that ships in stage scripts. The result was
     "bullets all over the place" because:
       - Turret fires 30 bullets/sec from one enemy (3 arms × 10 fires/s).
         Two turrets on screen = 60 bullets/sec covering everything.
       - Tank's 5-bullet aimed fan stacks on top of every other aimed shot,
         so multiple aimed cones converge on the player simultaneously.
     Fixes here are deliberately small — number tweaks, not pattern
     replacements — so the game still feels and reads like itself, just
     dodgeable. Skill ceiling stays intact; the floor goes down.
     ===================================================================== */
  function installGameplayBalance() {
    if (typeof ENEMY_DEFS !== 'undefined') {
      /* TURRET — was 0.10s fire rate × 3 arms × bulletSpeed 130.
         That's 30 readable-but-relentless bullets/sec from one enemy.
         Slow it to 0.35s (~9 bullets/sec) so the spiral has visible
         spokes and gaps. Slow bullets so they're easier to track. */
      if (ENEMY_DEFS.turret) {
        ENEMY_DEFS.turret.fireRate    = 0.35;
        ENEMY_DEFS.turret.bulletSpeed = 110;
      }
      /* TANK — slow the cadence and the bullets a touch. The actual
         fan size is reduced via the updateTank patch below. */
      if (ENEMY_DEFS.tank) {
        ENEMY_DEFS.tank.fireRate    = 1.30;
        ENEMY_DEFS.tank.bulletSpeed = 140;
      }
      /* ARCHER — sniper bursts pinned the player; give it breathing room. */
      if (ENEMY_DEFS.archer) {
        ENEMY_DEFS.archer.fireRate = 1.90;
      }
      /* WEAVER — bullets were just fast enough to feel un-tracking. */
      if (ENEMY_DEFS.weaver) {
        ENEMY_DEFS.weaver.bulletSpeed = 170;
      }
      /* CRYSTAL — heavy volley with 280 bulletSpeed read as a slap.
         At 230 the player can see the fan and slip a side. */
      if (ENEMY_DEFS.crystal) {
        ENEMY_DEFS.crystal.bulletSpeed = 230;
      }
    }

    /* TANK fan: 5 → 3 bullets, slightly wider spread so adjacent
       bullets have a visible gap between them. Player can see and
       route between adjacent bullets. */
    if (typeof updateTank === 'function' &&
        typeof spawnEnemyBullet === 'function') {
      window.updateTank = function (e, dt) {
        if (e.y < e.state.targetY) e.y += e.vy * dt;
        else { e.vy *= 0.94; e.x += (e.vx || 0) * dt; }
        if (e.fireCD <= 0) {
          e.fireCD = e.fireRate;
          const ang = Math.atan2(player.y - e.y, player.x - e.x);
          /* 3 bullets at 0.20 rad spread (~11° between bullets) so
             the gap between them is wider than the player's hitbox */
          for (let i = -1; i <= 1; i++) {
            const a = ang + i * 0.20;
            spawnEnemyBullet(
              e.x, e.y,
              Math.cos(a) * e.bulletSpeed,
              Math.sin(a) * e.bulletSpeed,
              e.pol, e.bulletDmg, 6
            );
          }
        }
      };
    }
  }

  /* =====================================================================
     9. LEVEL DISPATCHER
     ---------------------------------------------------------------------
     Routes buildStageScript(stage) through window.LEVELS[stage] when a
     level file has registered itself. Falls back to the base game's
     inline script if a level file failed to load.

     Each level file (level1.js .. level4.js) does:
         window.LEVELS = window.LEVELS || {};
         window.LEVELS[N] = function build(add) { ... };
     where `add(t, fn)` records a spawn event at t seconds.
     ===================================================================== */
  function installLevelDispatcher() {
    if (typeof buildStageScript !== 'function') return;
    const _buildStageScript = buildStageScript;
    window.buildStageScript = function (stage) {
      if (window.LEVELS && typeof window.LEVELS[stage] === 'function') {
        const ev = [];
        const add = (t, fn) => ev.push({ t, fn });
        try {
          window.LEVELS[stage](add);
          return ev;
        } catch (err) {
          /* if a level file errors, fall back to the base script so the
             game stays playable. */
          console.error('LEVELS[' + stage + '] threw, using fallback:', err);
        }
      }
      return _buildStageScript.call(this, stage);
    };
  }

  /* =====================================================================
     10. BOSS ART — distinct silhouettes per kind
     ---------------------------------------------------------------------
     The base game's drawBoss renders the same 12-spoke + 8-point star
     for every boss. This patch dispatches by b.kind so each boss has a
     readable, thematic silhouette:
       prince  — radiant crown (sun-eater, with rays + teeth)
       lich    — skull halo (broken arcs + hollow eye sockets)
       warden  — gravity gate (concentric rings + spoke bridge + lock)
       lyra    — winged dual-soul (split halo, heart core, jagged wing)
     All in canvas2D primitives. Hit-flash and pulse behaviors match
     the original. Unknown kinds fall back to the base draw.
     ===================================================================== */
  function installBossArt() {
    if (typeof drawBoss !== 'function') return;
    const _drawBoss = drawBoss;
    window.drawBoss = function (ctx, b) {
      if (!b) return;
      switch (b.kind) {
        case 'prince': drawPrinceBoss(ctx, b); return;
        case 'lich':   drawLichBoss(ctx, b);   return;
        case 'warden': drawWardenBoss(ctx, b); return;
        case 'lyra':   drawLyraBoss(ctx, b);   return;
        default:       _drawBoss.call(this, ctx, b); return;
      }
    };

    /* shared helpers */
    function bossColors(b) {
      const c    = (typeof pickColor === 'function')
        ? pickColor(b.pol) : '#ff2eb8';
      const cHot = (typeof pickColor === 'function')
        ? pickColor(b.pol, true) : '#ff7ad6';
      const flash = (b.hitFlash > 0) ? '#ffffff' : cHot;
      return { c, cHot, flash };
    }
    function drawSoftAura(ctx, R, c) {
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 2.4);
      grad.addColorStop(0, c + 'aa');
      grad.addColorStop(1, '#00000000');
      ctx.fillStyle = grad;
      ctx.fillRect(-R * 2.4, -R * 2.4, R * 4.8, R * 4.8);
    }
    function ngonPath(ctx, n, r) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU - Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }

    /* ---------- PRINCE — sun-eater crown ----------
       12 long radiant rays, an inner ring of inward-pointing
       teeth (the "eater"), 5 crown spikes above, bright core. */
    function drawPrinceBoss(ctx, b) {
      const R = b.drawR;
      const { c, cHot, flash } = bossColors(b);
      ctx.save();
      ctx.translate(b.x, b.y);
      drawSoftAura(ctx, R, '#00e5ff');

      /* slow-rotating outer halo with 12 long rays */
      ctx.save();
      ctx.rotate(b.age * 0.45);
      ctx.strokeStyle = '#6ff5ff';
      ctx.shadowColor = '#6ff5ff'; ctx.shadowBlur = 14;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.moveTo(Math.cos(a) * R * 1.45, Math.sin(a) * R * 1.45);
        ctx.lineTo(Math.cos(a) * R * 2.05, Math.sin(a) * R * 2.05);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      /* sun-eater teeth — zigzag ring pointing INWARD */
      ctx.save();
      ctx.rotate(-b.age * 0.7);
      ctx.fillStyle = '#0a0510';
      ctx.strokeStyle = flash;
      ctx.shadowColor = flash; ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      const teeth = 14;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * TAU;
        const r = (i % 2 === 0) ? R * 1.25 : R * 0.85;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      /* crown — 5 spikes above the body, slowly bobbing */
      ctx.save();
      const bob = Math.sin(b.age * 1.6) * 1.5;
      ctx.translate(0, -R * 1.05 + bob);
      ctx.fillStyle = '#6ff5ff';
      ctx.strokeStyle = '#0a0510';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const cw = R * 1.3;
      const ch = R * 0.9;
      ctx.moveTo(-cw / 2, 0);
      for (let i = 0; i < 5; i++) {
        const x1 = -cw / 2 + (cw / 5) * (i + 0.5);
        const y1 = -ch * (0.6 + 0.4 * Math.sin(i * 1.0));
        ctx.lineTo(x1, y1);
        ctx.lineTo(-cw / 2 + (cw / 5) * (i + 1), 0);
      }
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();

      /* core — bright golden orb with white pip */
      ctx.fillStyle = cHot;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();

      ctx.restore();
    }

    /* ---------- LICH — skull halo ----------
       Three broken arcs forming a halo, a skull silhouette below,
       two glowing eye sockets, jaw line. */
    function drawLichBoss(ctx, b) {
      const R = b.drawR;
      const { cHot, flash } = bossColors(b);
      ctx.save();
      ctx.translate(b.x, b.y);
      drawSoftAura(ctx, R, '#ff2eb8');

      /* broken halo — three arc segments rotating slowly */
      ctx.save();
      ctx.rotate(b.age * 0.35);
      ctx.strokeStyle = '#ff7ad6';
      ctx.shadowColor = '#ff7ad6'; ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a0 = (i / 3) * TAU + 0.18;
        const a1 = a0 + (TAU / 3) - 0.36;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.55, a0, a1);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();

      /* skull body — rounded top, narrow chin */
      ctx.save();
      ctx.fillStyle = '#0a0510';
      ctx.strokeStyle = flash;
      ctx.shadowColor = flash; ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -R * 1.0);                    /* crown */
      ctx.bezierCurveTo(R * 1.1, -R * 1.0,  R * 1.15, -R * 0.1,  R * 0.85,  R * 0.35);
      ctx.lineTo(R * 0.30, R * 0.75);             /* right cheek */
      ctx.lineTo(R * 0.18, R * 0.95);             /* jaw notch right */
      ctx.lineTo(0,        R * 0.78);             /* chin */
      ctx.lineTo(-R * 0.18, R * 0.95);
      ctx.lineTo(-R * 0.30, R * 0.75);
      ctx.bezierCurveTo(-R * 1.15, -R * 0.1, -R * 1.1, -R * 1.0,  0,        -R * 1.0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;

      /* eye sockets — hollow black voids with a glowing pupil */
      ctx.fillStyle = '#04020a';
      ctx.beginPath(); ctx.ellipse(-R * 0.32, -R * 0.18, R * 0.20, R * 0.26, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse( R * 0.32, -R * 0.18, R * 0.20, R * 0.26, 0, 0, TAU); ctx.fill();
      const pulseE = 0.6 + 0.4 * Math.sin(b.age * 4.0);
      ctx.fillStyle = cHot;
      ctx.shadowColor = cHot; ctx.shadowBlur = 14 * pulseE;
      ctx.beginPath(); ctx.arc(-R * 0.32, -R * 0.18, R * 0.07, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc( R * 0.32, -R * 0.18, R * 0.07, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;

      /* nasal void — small triangular gap */
      ctx.fillStyle = '#04020a';
      ctx.beginPath();
      ctx.moveTo(0,             R * 0.05);
      ctx.lineTo( R * 0.07,     R * 0.30);
      ctx.lineTo(-R * 0.07,     R * 0.30);
      ctx.closePath();
      ctx.fill();

      /* jaw teeth — thin vertical strokes */
      ctx.strokeStyle = flash;
      ctx.lineWidth = 1.2;
      for (let i = -2; i <= 2; i++) {
        const x = i * R * 0.10;
        ctx.beginPath();
        ctx.moveTo(x, R * 0.55);
        ctx.lineTo(x, R * 0.78);
        ctx.stroke();
      }
      ctx.restore();

      ctx.restore();
    }

    /* ---------- WARDEN — gravity gate ----------
       Three concentric rings rotating opposite directions, eight
       spokes bridging the outer two, a square notched lattice
       framing the core, and a small dim orb (the lock). */
    function drawWardenBoss(ctx, b) {
      const R = b.drawR;
      const { c, cHot, flash } = bossColors(b);
      ctx.save();
      ctx.translate(b.x, b.y);
      drawSoftAura(ctx, R, '#a06bff');

      /* outer ring — slow CCW */
      ctx.save();
      ctx.rotate(-b.age * 0.30);
      ctx.strokeStyle = '#a06bff';
      ctx.shadowColor = '#a06bff'; ctx.shadowBlur = 14;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, R * 1.85, 0, TAU); ctx.stroke();
      /* outer notches — 16 short ticks */
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const x0 = Math.cos(a) * R * 1.85, y0 = Math.sin(a) * R * 1.85;
        const x1 = Math.cos(a) * R * 2.05, y1 = Math.sin(a) * R * 2.05;
        ctx.beginPath();
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();

      /* mid ring — opposite rotation, with 8 long spokes inward */
      ctx.save();
      ctx.rotate(b.age * 0.55);
      ctx.strokeStyle = flash;
      ctx.shadowColor = flash; ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, R * 1.35, 0, TAU); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95);
        ctx.lineTo(Math.cos(a) * R * 1.35, Math.sin(a) * R * 1.35);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();

      /* inner square lattice — gravity cage */
      ctx.save();
      ctx.rotate(b.age * 0.20);
      ctx.fillStyle = '#0a0510';
      ctx.strokeStyle = '#6ff5ff';
      ctx.lineWidth = 1.6;
      const s = R * 0.85;
      ctx.beginPath();
      ctx.rect(-s, -s, s * 2, s * 2);
      ctx.fill(); ctx.stroke();
      /* inner cross */
      ctx.beginPath();
      ctx.moveTo(-s, 0); ctx.lineTo(s, 0);
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.stroke();
      ctx.restore();

      /* core — dim purple orb (the "lock") */
      ctx.fillStyle = '#a06bff';
      ctx.shadowColor = '#a06bff'; ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill();

      ctx.restore();
    }

    /* ---------- LYRA — winged dual-soul ----------
       Diamond body with split halo (gold above-left, rose
       below-right), two asymmetric wings (smooth gold, jagged
       rose), and a two-color pulsing heart core. */
    function drawLyraBoss(ctx, b) {
      const R = b.drawR;
      const { flash } = bossColors(b);
      ctx.save();
      ctx.translate(b.x, b.y);

      /* dual aura — gold and rose blended */
      const ga = ctx.createRadialGradient(-R * 0.4, -R * 0.4, 0, 0, 0, R * 2.4);
      ga.addColorStop(0, '#f5c46aaa'); ga.addColorStop(1, '#00000000');
      ctx.fillStyle = ga; ctx.fillRect(-R * 2.4, -R * 2.4, R * 4.8, R * 4.8);
      const gb = ctx.createRadialGradient(R * 0.4, R * 0.4, 0, 0, 0, R * 2.4);
      gb.addColorStop(0, '#ff5b8aaa'); gb.addColorStop(1, '#00000000');
      ctx.fillStyle = gb; ctx.fillRect(-R * 2.4, -R * 2.4, R * 4.8, R * 4.8);

      /* wings — drawn behind the body */
      ctx.save();
      const wingPhase = Math.sin(b.age * 2.4);
      /* LEFT wing — smooth gold (Vael's color, the half she remembers) */
      ctx.save();
      ctx.translate(-R * 0.55, -R * 0.10);
      ctx.rotate(-0.45 + wingPhase * 0.10);
      ctx.fillStyle = '#00e5ff';
      ctx.strokeStyle = '#6ff5ff';
      ctx.lineWidth = 1.6;
      ctx.shadowColor = '#6ff5ff'; ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-R * 0.6,  -R * 0.4, -R * 1.4, -R * 0.2, -R * 1.5,  R * 0.4);
      ctx.bezierCurveTo(-R * 1.0,   R * 0.5, -R * 0.4,  R * 0.2,  0,         R * 0.1);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      /* RIGHT wing — jagged rose (the void's gift) */
      ctx.save();
      ctx.translate(R * 0.55, -R * 0.10);
      ctx.rotate(0.45 - wingPhase * 0.10);
      ctx.fillStyle = '#ff2eb8';
      ctx.strokeStyle = '#ff7ad6';
      ctx.lineWidth = 1.6;
      ctx.shadowColor = '#ff7ad6'; ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(R * 0.55, -R * 0.50);
      ctx.lineTo(R * 1.10, -R * 0.20);
      ctx.lineTo(R * 1.45,  R * 0.10);
      ctx.lineTo(R * 1.20,  R * 0.30);
      ctx.lineTo(R * 0.85,  R * 0.20);
      ctx.lineTo(R * 0.50,  R * 0.40);
      ctx.lineTo(0,         R * 0.10);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      ctx.restore();

      /* split halo — two arcs in opposite colors, slow opposite spin */
      ctx.save();
      ctx.rotate(b.age * 0.30);
      ctx.lineWidth = 2.5;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#6ff5ff'; ctx.shadowColor = '#6ff5ff';
      ctx.beginPath(); ctx.arc(0, -R * 0.15, R * 1.30, Math.PI + 0.20, TAU - 0.20); ctx.stroke();
      ctx.strokeStyle = '#ff7ad6'; ctx.shadowColor = '#ff7ad6';
      ctx.beginPath(); ctx.arc(0,  R * 0.15, R * 1.30, 0.20, Math.PI - 0.20); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      /* body — elongated diamond */
      ctx.save();
      ctx.fillStyle = '#0a0510';
      ctx.strokeStyle = flash;
      ctx.lineWidth = 2;
      ctx.shadowColor = flash; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(0,         -R * 1.05);
      ctx.lineTo( R * 0.55,  0);
      ctx.lineTo(0,          R * 1.05);
      ctx.lineTo(-R * 0.55,  0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      /* heart core — two-color pulsing */
      const pulse = 0.85 + 0.25 * Math.sin(b.age * 3.2);
      ctx.save();
      /* gold half */
      ctx.fillStyle = '#6ff5ff';
      ctx.shadowColor = '#6ff5ff'; ctx.shadowBlur = 16 * pulse;
      ctx.beginPath();
      ctx.arc(0, 0, 8 * pulse, Math.PI, TAU);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      /* rose half */
      ctx.fillStyle = '#ff7ad6';
      ctx.shadowColor = '#ff7ad6'; ctx.shadowBlur = 16 * pulse;
      ctx.beginPath();
      ctx.arc(0, 0, 8 * pulse, 0, Math.PI);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      /* white center pip */
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, TAU); ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  /* =====================================================================
     11. BOSS MOVEMENT — distinct movement signatures per kind
     ---------------------------------------------------------------------
     The base game's four boss update functions all use a sin-x sweep
     with minor variations, so the bosses *move* alike even when they
     attack differently. This module overrides movement only — every
     attack script and phase-transition condition is preserved verbatim
     by routing through the originals where it matters.

     Movement signatures:
       prince  — orbital LEMNISCATE (figure-8) → enraged DASH-WEAVE
       lich    — slow drift + BLINK TELEPORT every few seconds
       warden  — ROTATIONAL ANCHOR around (W/2, targetY) → pulsing
                 expansion/contraction in phase 2
       lyra    — phase-driven: figure-8 → spiral → teleport (existing)
                 → centered hover → vertical pulse-rise

     The attack scripts are reused: for Prince/Lich/Warden we run the
     ORIGINAL update first then overwrite b.x/b.y with our movement.
     Bullets fire from the original-computed position (~1 px lag, never
     visible). For Lyra we use the same wrap pattern with a phase map.
     ===================================================================== */
  function installBossMovement() {
    if (typeof updatePrinceBoss !== 'function' ||
        typeof updateLichBoss   !== 'function' ||
        typeof updateWardenBoss !== 'function' ||
        typeof updateLyraBoss   !== 'function') return;

    const _prince = updatePrinceBoss;
    const _lich   = updateLichBoss;
    const _warden = updateWardenBoss;
    const _lyra   = updateLyraBoss;

    /* ----- PRINCE — figure-8 orbit, dash-weave when enraged ----- */
    window.updatePrinceBoss = function (b, dt) {
      _prince.call(this, b, dt);
      if (b.state.diving) return;             // existing dive animation owns position
      if (b.phase === 1) {
        /* lemniscate of Bernoulli, scaled to fit the playfield */
        const t = b.age * 1.05;
        const denom = 1 + Math.sin(t) * Math.sin(t);
        b.x = W / 2          + (Math.cos(t) * 130)        / denom;
        b.y = (b.targetY || 130) + (Math.sin(t) * Math.cos(t) * 70) / denom;
      } else {
        /* dash-weave: rapid horizontal sweep + soft vertical bob */
        b.x = W / 2 + Math.sin(b.age * 1.6) * 150;
        b.y = (b.targetY || 130) + Math.sin(b.age * 3.0) * 12;
      }
    };

    /* ----- LICH — anchor + blink teleport ----- */
    window.updateLichBoss = function (b, dt) {
      _lich.call(this, b, dt);

      /* slow drift baseline (heavy creature, barely moves) */
      const baseX = W / 2 + Math.sin(b.age * 0.22) * 40;
      const baseY = (b.targetY || 130) + Math.sin(b.age * 0.35) * 6;

      const blinkInterval = b.phase === 1 ? 5.5 : 3.5;
      b.state.blinkT = (b.state.blinkT || 0) + dt;

      if (b.state.blinkT > blinkInterval) {
        b.state.blinkT = 0;
        /* teleport: leave a smoke ghost at old position, reappear off-center */
        if (typeof particles !== 'undefined') {
          for (let i = 0; i < 18; i++) {
            const a = rand(0, TAU);
            particles.push({
              x: b.x, y: b.y,
              vx: Math.cos(a) * rand(40, 130),
              vy: Math.sin(a) * rand(40, 130),
              life: 0.5, max: 0.5, r: rand(2, 3.5),
              color: '#ff2eb8', type: 'spark',
            });
          }
          particles.push({
            x: b.x, y: b.y, vx: 0, vy: 0,
            life: 0.6, max: 0.6, r: 28, color: '#ff7ad6', type: 'ring',
          });
        }
        if (typeof AUDIO !== 'undefined' && AUDIO.swap) AUDIO.swap();
        /* land somewhere visible but never on top of the player */
        const tries = 6;
        let nx = W / 2, ny = b.targetY || 130;
        for (let k = 0; k < tries; k++) {
          nx = rand(W * 0.18, W * 0.82);
          ny = rand(80, H * 0.35);
          if (typeof player === 'undefined' ||
              Math.hypot(nx - player.x, ny - player.y) > 120) break;
        }
        b.x = nx; b.y = ny;
        if (typeof particles !== 'undefined') {
          particles.push({
            x: b.x, y: b.y, vx: 0, vy: 0,
            life: 0.5, max: 0.5, r: 22, color: '#ff7ad6', type: 'ring',
          });
        }
      } else {
        /* drift toward base position (smooth, never snaps) */
        const lerpAmt = Math.min(1, dt * 1.6);
        b.x = b.x + (baseX - b.x) * lerpAmt;
        b.y = b.y + (baseY - b.y) * lerpAmt;
      }
    };

    /* ----- WARDEN — rotational anchor, pulse in phase 2 ----- */
    window.updateWardenBoss = function (b, dt) {
      _warden.call(this, b, dt);
      const cx = W / 2;
      const cy = b.targetY || 130;
      if (b.phase === 1) {
        /* slow circular orbit around the anchor */
        const r = 75;
        const w = 0.55;
        b.x = cx + Math.cos(b.age * w) * r;
        b.y = cy + Math.sin(b.age * w) * (r * 0.35);
      } else {
        /* pulsing breathing motion + horizontal sway */
        const breath = 1.0 + Math.sin(b.age * 1.6) * 0.35;
        b.x = cx + Math.sin(b.age * 0.7) * 85 * breath;
        b.y = cy + Math.sin(b.age * 1.3) * 22 * breath;
      }
    };

    /* ----- LYRA — phase-driven movement evolution ----- */
    window.updateLyraBoss = function (b, dt) {
      _lyra.call(this, b, dt);
      const cx = W / 2;
      const cy = b.targetY || 130;
      switch (b.phase) {
        case 1: {
          /* graceful figure-8 */
          const t = b.age * 0.8;
          const denom = 1 + Math.sin(t) * Math.sin(t);
          b.x = cx + (Math.cos(t) * 120)            / denom;
          b.y = cy + (Math.sin(t) * Math.cos(t) * 50) / denom;
          break;
        }
        case 2: {
          /* slow spiral outward and back */
          const r = 60 + Math.sin(b.age * 0.4) * 35;
          b.x = cx + Math.cos(b.age * 0.9) * r;
          b.y = cy + Math.sin(b.age * 0.9) * (r * 0.4);
          break;
        }
        case 3: {
          /* teleporting phase already controls position via b.state.tpT;
             our base motion is a tight wobble so she feels jittery between blinks */
          b.x = b.x + Math.sin(b.age * 9) * 0.6;
          b.y = b.y + Math.cos(b.age * 9) * 0.4;
          break;
        }
        case 4: {
          /* hover dead center — stillness before the storm */
          b.x = b.x + (cx - b.x) * Math.min(1, dt * 2.0);
          b.y = b.y + (cy - b.y) * Math.min(1, dt * 2.0);
          break;
        }
        case 5: {
          /* vertical pulse-rise — she's letting go */
          b.x = cx + Math.sin(b.age * 0.6) * 30;
          b.y = cy - 10 + Math.sin(b.age * 1.6) * 10;
          break;
        }
      }
    };
  }

  /* =====================================================================
     12. BOSS PHASE MUSIC — swap mood per phase per boss
     ---------------------------------------------------------------------
     bossPhaseTransition is wrapped to call AUDIO.startMusic(mood) with a
     per-kind, per-phase mood map. Aliases like 'melancholy'/'hostile'/
     'triumph'/'boss' are normalized inside the engine's startMusic.
     startMusic is idempotent on same-mood, so safe to call repeatedly.
     ===================================================================== */
  function installBossPhaseMusic() {
    /* mood map — each kind/phase combo plays a different theme.
       The base game's spawnBoss starts every fight on 'boss' (='heart'),
       so without this map every boss would sound the same in phase 1. */
    const MOODS = {
      prince: { 1: 'bone',    2: 'heart' },
      lich:   { 1: 'sunless', 2: 'bone'  },
      warden: { 1: 'sunless', 2: 'heart' },
      lyra:   { 1: 'reach',   2: 'bone', 3: 'sunless', 4: 'heart', 5: 'triumph' },
    };
    function swapMood(b, phase) {
      if (!b || !b.kind) return;
      const map = MOODS[b.kind];
      if (!map) return;
      const mood = map[phase];
      if (!mood) return;
      if (typeof AUDIO === 'undefined' || !AUDIO.startMusic) return;
      setTimeout(() => {
        if (GAME.state !== STATE.PLAYING) return;
        if (!GAME.bossActive || !GAME.bossActive.alive) return;
        AUDIO.startMusic(mood);
      }, 350);
    }

    /* wrap spawnBoss → swap to phase-1 mood for the kind that just spawned.
       This OVERRIDES the base game's setTimeout(() => AUDIO.startMusic('boss'))
       fire, since we run after it and call startMusic again with the new mood. */
    if (typeof spawnBoss === 'function') {
      const _spawnBoss = spawnBoss;
      window.spawnBoss = function (kind) {
        const b = _spawnBoss.call(this, kind);
        /* delay must be > 1400 (the base startMusic timeout) so we win the race */
        setTimeout(() => swapMood(b, 1), 1700);
        return b;
      };
    }

    /* wrap bossPhaseTransition → swap mood when the phase actually advances */
    if (typeof bossPhaseTransition === 'function') {
      const _bossPhaseTransition = bossPhaseTransition;
      window.bossPhaseTransition = function (phase) {
        _bossPhaseTransition.call(this, phase);
        const b = (typeof GAME !== 'undefined') ? GAME.bossActive : null;
        swapMood(b, phase);
      };
    }
  }

  /* =====================================================================
     13. BOSS DRAMA — phase-2 specials, themed flourishes, themed death
     ---------------------------------------------------------------------
     Adds three layers of theatre per boss:
       1) phase-2 SPECIAL ATTACK — fires on a separate timer alongside
          the existing attack cycle, so each boss has a signature wide
          pattern beyond their normal volleys. Fully telegraphed.
            prince  — STAR BURST     (16-bullet sun ring, alt polarity)
            lich    — BONE RAIN      (5 falling columns, gap by player)
            warden  — GRAVITY PULSE  (12-bullet ring with 60° gap)
       2) PHASE TRANSITION FLOURISH — particle bloom themed to the boss
          (gold rays / bone dust / violet shockwave / lyra's split rays).
          Fires AFTER the base game's existing transition shake/flash.
       3) DEATH SEQUENCE — themed final particles before the base
          triggerBossDeath cascade (which still runs as normal).
     ===================================================================== */
  function installBossDrama() {
    /* ---------- 1. phase-2 specials ---------- */

    function ringTelegraph(b, color, scale, life) {
      if (typeof particles === 'undefined') return;
      particles.push({
        x: b.x, y: b.y, vx: 0, vy: 0,
        life: life || 0.45, max: life || 0.45,
        r: (b.drawR || 30) * (scale || 2.0),
        color: color, type: 'ring',
      });
    }

    function safeSpawnBullet(x, y, vx, vy, pol, dmg, r) {
      if (typeof spawnEnemyBullet !== 'function') return;
      spawnEnemyBullet(x, y, vx, vy, pol, dmg, r);
    }

    /* PRINCE STAR BURST — 16-bullet sun ring, slow, alternating polarity.
       Telegraphed by an expanding gold ring. Bullet speed 105 so player
       has ~1s to slide between any two adjacent spokes. */
    function princeStarBurst(b) {
      ringTelegraph(b, '#6ff5ff', 2.4, 0.55);
      const bx = b.x, by = b.y;
      setTimeout(() => {
        if (typeof GAME !== 'undefined' &&
            (!GAME.bossActive || GAME.state !== STATE.PLAYING)) return;
        if (typeof AUDIO !== 'undefined' && AUDIO.bossRoar) AUDIO.bossRoar();
        const N = 16;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU + (b.age * 0.4);
          const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
          safeSpawnBullet(bx, by,
            Math.cos(a) * 105, Math.sin(a) * 105, pol, 1, 5);
        }
      }, 550);
    }

    /* LICH BONE RAIN — 5 falling columns, the column nearest the
       player at telegraph time is SKIPPED so there's a guaranteed
       slot. Each column has 4 bullets staggered 0.18s apart, slow. */
    function lichBoneRain(b) {
      if (typeof player === 'undefined') return;
      /* mark the safe column by player x at telegraph time */
      const cols = 5;
      const colW = W / cols;
      const safeIdx = Math.max(0, Math.min(cols - 1, Math.floor(player.x / colW)));
      const playerWasPol = b.pol;
      /* visible telegraph rings at the top of each column */
      if (typeof particles !== 'undefined') {
        for (let i = 0; i < cols; i++) {
          if (i === safeIdx) continue;
          const x = (i + 0.5) * colW;
          particles.push({
            x: x, y: 30, vx: 0, vy: 0,
            life: 0.85, max: 0.85, r: 16,
            color: '#ff2eb8', type: 'ring',
          });
        }
      }
      setTimeout(() => {
        if (typeof GAME !== 'undefined' &&
            (!GAME.bossActive || GAME.state !== STATE.PLAYING)) return;
        if (typeof AUDIO !== 'undefined' && AUDIO.noiseBurst)
          AUDIO.noiseBurst(0.45, 220, 0.30);
        for (let i = 0; i < cols; i++) {
          if (i === safeIdx) continue;
          const x = (i + 0.5) * colW;
          const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
          for (let k = 0; k < 4; k++) {
            setTimeout(() => {
              if (typeof GAME !== 'undefined' &&
                  (!GAME.bossActive || GAME.state !== STATE.PLAYING)) return;
              safeSpawnBullet(x, -10, 0, 200, pol, 1, 6);
            }, k * 180);
          }
        }
      }, 850);
    }

    /* WARDEN GRAVITY PULSE — 12-bullet expanding ring with a 60°
       wedge gap. Slow speed (95). Boss telegraphs with a contracting
       violet ring then releases. */
    function wardenGravityPulse(b) {
      ringTelegraph(b, '#a06bff', 2.6, 0.6);
      const bx = b.x, by = b.y;
      setTimeout(() => {
        if (typeof GAME !== 'undefined' &&
            (!GAME.bossActive || GAME.state !== STATE.PLAYING)) return;
        if (typeof AUDIO !== 'undefined' && AUDIO.bossRoar) AUDIO.bossRoar();
        const N = 12;
        const gapStart = Math.floor(Math.random() * N);
        for (let i = 0; i < N; i++) {
          if (i === gapStart || i === (gapStart + 1) % N) continue;  /* 60° gap */
          const a = (i / N) * TAU;
          safeSpawnBullet(bx, by,
            Math.cos(a) * 95, Math.sin(a) * 95, b.pol, 1, 5);
        }
      }, 600);
    }

    /* hook the special timers into the existing movement wrappers.
       Each fires only in phase 2+, layered alongside the original
       attack cycle. Cooldowns are loose so the player isn't drowned. */
    function hookSpecial(name, cooldown, fire) {
      if (typeof window[name] !== 'function') return;
      const _orig = window[name];
      window[name] = function (b, dt) {
        _orig.call(this, b, dt);
        if (!b || !b.alive || b.phase < 2) return;
        if (b.state.diving) return;            // don't trample dive sequences
        b.state.specialT = (b.state.specialT || 0) + dt;
        if (b.state.specialT > cooldown) {
          b.state.specialT = 0;
          fire(b);
        }
      };
    }
    hookSpecial('updatePrinceBoss', 4.8, princeStarBurst);
    hookSpecial('updateLichBoss',   6.0, lichBoneRain);
    hookSpecial('updateWardenBoss', 6.5, wardenGravityPulse);

    /* ---------- 2. phase transition flourishes ---------- */

    function princeFlourish() {
      const b = GAME.bossActive; if (!b) return;
      /* gold corona — 12 long rays radiating outward */
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        for (let k = 1; k <= 6; k++) {
          particles.push({
            x: b.x + Math.cos(a) * 16 * k,
            y: b.y + Math.sin(a) * 16 * k,
            vx: Math.cos(a) * 60, vy: Math.sin(a) * 60,
            life: 0.45 + k * 0.04, max: 0.7,
            r: 2.6, color: '#6ff5ff', type: 'spark',
          });
        }
      }
      /* flying crown spikes */
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.35;
        particles.push({
          x: b.x, y: b.y - b.drawR,
          vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
          life: 0.6, max: 0.6, r: 3.5, color: '#6ff5ff', type: 'spark',
        });
      }
    }

    function lichFlourish() {
      const b = GAME.bossActive; if (!b) return;
      /* bone dust — slow drifting gray particles */
      for (let i = 0; i < 26; i++) {
        const a = rand(0, TAU);
        const sp = rand(40, 110);
        particles.push({
          x: b.x + rand(-b.drawR, b.drawR),
          y: b.y + rand(-b.drawR * 0.6, b.drawR * 0.6),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
          life: 0.9, max: 0.9, r: rand(1.6, 3.0),
          color: i % 4 === 0 ? '#f0e8d8' : '#ff7ad6', type: 'spark',
        });
      }
      /* halo crack — 3 broken arcs flying outward */
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.3;
        particles.push({
          x: b.x + Math.cos(a) * b.drawR * 1.4,
          y: b.y + Math.sin(a) * b.drawR * 1.4,
          vx: Math.cos(a) * 140, vy: Math.sin(a) * 140,
          life: 0.65, max: 0.65, r: 24, color: '#ff2eb8', type: 'ring',
        });
      }
    }

    function wardenFlourish() {
      const b = GAME.bossActive; if (!b) return;
      /* violet shockwave — three concentric expanding rings */
      for (let r = 0; r < 3; r++) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.6 + r * 0.15, max: 0.9,
          r: 30 + r * 24, color: '#a06bff', type: 'ring',
        });
      }
      /* orbital spark cloud */
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 200, vy: Math.sin(a) * 200,
          life: 0.55, max: 0.55, r: 2.4,
          color: i % 2 === 0 ? '#a06bff' : '#bbe5ff', type: 'spark',
        });
      }
    }

    function lyraFlourish(phase) {
      const b = GAME.bossActive; if (!b) return;
      /* split rays — gold up, rose down — scaling with phase intensity */
      const intensity = 0.6 + phase * 0.2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const isUpper = Math.sin(a) < 0;
        const color = isUpper ? '#6ff5ff' : '#ff7ad6';
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 180 * intensity, vy: Math.sin(a) * 180 * intensity,
          life: 0.55, max: 0.55, r: 3.0, color: color, type: 'spark',
        });
      }
      /* dual heart pulse */
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.5, max: 0.5, r: 30, color: '#6ff5ff', type: 'ring' });
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.6, max: 0.6, r: 38, color: '#ff7ad6', type: 'ring' });
    }

    if (typeof bossPhaseTransition === 'function') {
      const _phase = bossPhaseTransition;
      window.bossPhaseTransition = function (phase) {
        _phase.call(this, phase);
        const b = GAME.bossActive; if (!b) return;
        switch (b.kind) {
          case 'prince': princeFlourish(); break;
          case 'lich':   lichFlourish();   break;
          case 'warden': wardenFlourish(); break;
          case 'lyra':   lyraFlourish(phase); break;
        }
      };
    }

    /* ---------- 3. themed death sequences ---------- */
    if (typeof triggerBossDeath === 'function') {
      const _death = triggerBossDeath;
      window.triggerBossDeath = function (b) {
        if (b && b.kind) {
          /* themed final particles BEFORE the base cascade fires */
          switch (b.kind) {
            case 'prince': princeDeath(b); break;
            case 'lich':   lichDeath(b);   break;
            case 'warden': wardenDeath(b); break;
            case 'lyra':   lyraDeath(b);   break;
          }
        }
        _death.call(this, b);
      };
    }

    /* PRINCE — sun goes nova: massive gold ring + dozens of rays */
    function princeDeath(b) {
      for (let r = 0; r < 4; r++) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.7 + r * 0.18, max: 1.4,
          r: 50 + r * 30, color: '#6ff5ff', type: 'ring',
        });
      }
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * rand(200, 320), vy: Math.sin(a) * rand(200, 320),
          life: rand(0.6, 0.9), max: 0.9, r: rand(2, 4),
          color: i % 2 === 0 ? '#6ff5ff' : '#00e5ff', type: 'spark',
        });
      }
    }

    /* LICH — bone collapse: scattering fragments + falling dust column */
    function lichDeath(b) {
      for (let i = 0; i < 28; i++) {
        const a = rand(0, TAU);
        particles.push({
          x: b.x + rand(-b.drawR, b.drawR),
          y: b.y + rand(-b.drawR, b.drawR),
          vx: Math.cos(a) * rand(50, 180), vy: Math.sin(a) * rand(0, 220) + 60,
          life: rand(0.7, 1.1), max: 1.1, r: rand(1.8, 3.0),
          color: i % 5 === 0 ? '#ff2eb8' : '#f0e8d8', type: 'spark',
        });
      }
      /* halo arcs flying off */
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 220, vy: Math.sin(a) * 220 - 60,
          life: 0.7, max: 0.7, r: 28, color: '#ff7ad6', type: 'ring',
        });
      }
    }

    /* WARDEN — gravity implodes, then explodes outward in violet */
    function wardenDeath(b) {
      /* implosion ring — small at first, then expanding */
      particles.push({
        x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.4, max: 0.4, r: 8, color: '#ffffff', type: 'ring',
      });
      /* delayed expansion */
      for (let r = 0; r < 5; r++) {
        const x = b.x, y = b.y;
        setTimeout(() => {
          particles.push({
            x: x, y: y, vx: 0, vy: 0,
            life: 0.7, max: 0.7, r: 30 + r * 22,
            color: r % 2 === 0 ? '#a06bff' : '#bbe5ff', type: 'ring',
          });
        }, 120 + r * 90);
      }
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * rand(180, 280), vy: Math.sin(a) * rand(180, 280),
          life: rand(0.6, 0.9), max: 0.9, r: rand(2, 3.5),
          color: i % 3 === 0 ? '#ffffff' : '#a06bff', type: 'spark',
        });
      }
    }

    /* LYRA — dual-soul split: gold + rose burst simultaneously */
    function lyraDeath(b) {
      /* gold blooms upper-left */
      for (let i = 0; i < 24; i++) {
        const a = rand(Math.PI, TAU);  // upper hemisphere only
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * rand(160, 280), vy: Math.sin(a) * rand(160, 280),
          life: rand(0.7, 1.0), max: 1.0, r: rand(2, 4),
          color: '#6ff5ff', type: 'spark',
        });
      }
      /* rose blooms lower-right */
      for (let i = 0; i < 24; i++) {
        const a = rand(0, Math.PI);    // lower hemisphere only
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * rand(160, 280), vy: Math.sin(a) * rand(160, 280),
          life: rand(0.7, 1.0), max: 1.0, r: rand(2, 4),
          color: '#ff7ad6', type: 'spark',
        });
      }
      /* split rings */
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 1.0, max: 1.0, r: 60, color: '#6ff5ff', type: 'ring' });
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 1.2, max: 1.2, r: 80, color: '#ff7ad6', type: 'ring' });
    }
  }

  /* =====================================================================
     14. BOSS BULLET STYLE — themed trail color per kind
     ---------------------------------------------------------------------
     Tags every enemy bullet that's spawned WHILE a boss update function
     is on the call stack. The flag is set by an outermost wrap on each
     updateXxxBoss; my spawnEnemyBullet wrap reads it and overrides the
     bullet's trail color. Player and non-boss enemy bullets are unaffected.
     ===================================================================== */
  function installBossBulletStyle() {
    if (typeof spawnEnemyBullet !== 'function' ||
        typeof bullets === 'undefined') return;

    const TRAILS = {
      prince: '#ffe199',  // gold
      lich:   '#ff9bbe',  // rose-bone
      warden: '#a06bff',  // violet
      lyra:   '#fff5d8',  // bone-white (split-soul)
    };
    let _bossFireKind = null;

    /* outermost wrap on each updateXxxBoss — sets the flag for the
       duration of the boss update + per-kind specials, then clears. */
    function flagWrap(name) {
      if (typeof window[name] !== 'function') return;
      const _orig = window[name];
      window[name] = function (b, dt) {
        if (b && b.kind && TRAILS[b.kind]) _bossFireKind = b.kind;
        try { _orig.call(this, b, dt); }
        finally { _bossFireKind = null; }
      };
    }
    ['updatePrinceBoss', 'updateLichBoss', 'updateWardenBoss', 'updateLyraBoss']
      .forEach(flagWrap);

    /* spawnEnemyBullet wrap — recolors the just-pushed bullet if the
       flag is set. Trail color only — radius and damage untouched so
       the bullet plays the same. */
    const _spawnEnemyBullet = spawnEnemyBullet;
    window.spawnEnemyBullet = function () {
      _spawnEnemyBullet.apply(this, arguments);
      if (_bossFireKind && bullets.length) {
        const last = bullets[bullets.length - 1];
        if (last && !last.friendly) {
          last.trailColor = TRAILS[_bossFireKind];
          last.bossKind = _bossFireKind;
        }
      }
    };
  }

  /* =====================================================================
     15. BOSS RAGE — minibosses fire a final desperate attack at <12% HP
     ---------------------------------------------------------------------
     Once per fight, when a miniboss's HP drops below 12% (already in
     phase 2), they enter "DESPERATION" — flash, roar, and fire one
     fully-telegraphed signature wide attack. Lyra is excluded; her
     5-phase script already covers late-fight intensity.
     ===================================================================== */
  function installBossRage() {
    function rageHook(name, kind, fire) {
      if (typeof window[name] !== 'function') return;
      const _orig = window[name];
      window[name] = function (b, dt) {
        _orig.call(this, b, dt);
        if (!b || !b.alive || !b.miniboss) return;
        if (b.kind !== kind) return;
        if (b.state.raged) return;
        if (b.phase < 2) return;
        if (b.hp / b.maxHp >= 0.12) return;
        b.state.raged = true;
        triggerRage(b, fire);
      };
    }
    function triggerRage(b, fire) {
      if (typeof showToast === 'function') showToast('★ DESPERATION ★', 'rose', 1600);
      if (typeof flashScreen === 'function') flashScreen('hit', 240);
      if (typeof shake === 'function') shake(16, 0.6);
      if (typeof AUDIO !== 'undefined' && AUDIO.bossRoar) AUDIO.bossRoar();
      if (typeof triggerOuterRays === 'function')
        triggerOuterRays('#ff5b8a', 18, 1.4);
      /* themed warning particles */
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 280, vy: Math.sin(a) * 280,
          life: 0.5, max: 0.5, r: 3,
          color: '#ffffff', type: 'spark',
        });
      }
      setTimeout(() => {
        if (GAME.state !== STATE.PLAYING) return;
        if (!GAME.bossActive || !GAME.bossActive.alive) return;
        fire(b);
      }, 700);
    }

    /* PRINCE rage — 24-bullet sun-nova ring + 8-bullet inner counter-ring.
       Slow speeds (90 / 70) so the player can route between two layers. */
    function princeRageBurst(b) {
      const N1 = 24, N2 = 8;
      for (let i = 0; i < N1; i++) {
        const a = (i / N1) * TAU + (b.age * 0.4);
        const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
        spawnEnemyBullet(b.x, b.y,
          Math.cos(a) * 90, Math.sin(a) * 90, pol, 1, 5);
      }
      for (let i = 0; i < N2; i++) {
        const a = (i / N2) * TAU - (b.age * 0.3);
        spawnEnemyBullet(b.x, b.y,
          Math.cos(a) * 70, Math.sin(a) * 70, b.pol, 1, 4);
      }
    }
    /* LICH rage — ALL 5 columns rain at once, plus a delayed center fan. */
    function lichRageBurst(b) {
      const cols = 5, colW = W / cols;
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5) * colW;
        const pol = (i % 2 === 0) ? POL.LIGHT : POL.DARK;
        for (let k = 0; k < 5; k++) {
          setTimeout(() => {
            if (GAME.state !== STATE.PLAYING) return;
            spawnEnemyBullet(x, -10, 0, 220, pol, 1, 6);
          }, k * 150);
        }
      }
      setTimeout(() => {
        if (GAME.state !== STATE.PLAYING) return;
        if (!GAME.bossActive || !GAME.bossActive.alive) return;
        const ang = Math.atan2(player.y - b.y, player.x - b.x);
        for (let i = -3; i <= 3; i++) {
          const a = ang + i * 0.16;
          spawnEnemyBullet(b.x, b.y,
            Math.cos(a) * 200, Math.sin(a) * 200, b.pol, 1, 5);
        }
      }, 800);
    }
    /* WARDEN rage — three stacked gravity pulses; gaps offset 60° each
       layer so the player slips through a different angle each ring. */
    function wardenRageBurst(b) {
      const N = 12;
      for (let layer = 0; layer < 3; layer++) {
        const gap = (layer * 4) % N;
        const sp = 80 + layer * 18;
        setTimeout(() => {
          if (GAME.state !== STATE.PLAYING) return;
          if (!GAME.bossActive || !GAME.bossActive.alive) return;
          for (let i = 0; i < N; i++) {
            if (i === gap || i === (gap + 1) % N) continue;
            const a = (i / N) * TAU;
            spawnEnemyBullet(b.x, b.y,
              Math.cos(a) * sp, Math.sin(a) * sp,
              layer === 1 ? (b.pol ? POL.LIGHT : POL.DARK) : b.pol,
              1, 5);
          }
        }, layer * 280);
      }
    }

    rageHook('updatePrinceBoss', 'prince', princeRageBurst);
    rageHook('updateLichBoss',   'lich',   lichRageBurst);
    rageHook('updateWardenBoss', 'warden', wardenRageBurst);
  }

  /* =====================================================================
     16. BOSS ENTRY — distinct intro animations per kind
     ---------------------------------------------------------------------
     Wraps spawnBoss to set a per-kind starting position + entry timer,
     and wraps updateBoss to run a custom entry tick before deferring to
     the original. When entry completes we set b.state.entered = true so
     the original's generic slam block is skipped, and we fire our own.
       prince — descend from above, gold flame trail
       lich   — RISE from below, bone-dust trail
       warden — materialize at target Y, expanding violet rings
       lyra   — appear at target Y, dual-color particles converge from edges
     ===================================================================== */
  function installBossEntry() {
    if (typeof spawnBoss !== 'function' ||
        typeof updateBoss !== 'function') return;

    /* per-kind start position + duration. Some bosses don't move during
       entry (warden / lyra) — handled in the per-kind tick. */
    const ENTRY = {
      prince: { y0: -60,         duration: 1.0, mode: 'descend' },
      lich:   { y0: undefined,   duration: 1.1, mode: 'ascend'  },  // y0 set later
      warden: { y0: undefined,   duration: 0.9, mode: 'pop'     },
      lyra:   { y0: undefined,   duration: 1.3, mode: 'gather'  },
    };

    /* wrap spawnBoss — stamp entry config onto the boss */
    const _spawnBoss = spawnBoss;
    window.spawnBoss = function (kind) {
      const b = _spawnBoss.call(this, kind);
      if (!b) return b;
      const cfg = ENTRY[b.kind];
      if (!cfg) return b;
      b.state._entryT = 0;
      b.state._entryDur = cfg.duration;
      b.state._entryMode = cfg.mode;
      /* per-kind starting position overrides the base game's b.y = -60.
         The bosses that don't descend get placed at their target Y. */
      const targetY = b.targetY || 130;
      if (cfg.mode === 'ascend') b.y = (typeof H !== 'undefined' ? H : 720) + 60;
      else if (cfg.mode === 'pop' || cfg.mode === 'gather') b.y = targetY;
      else b.y = (cfg.y0 !== undefined ? cfg.y0 : -60);
      /* save target drawR (used for warden pop animation) */
      b.state._targetDrawR = b.drawR;
      if (cfg.mode === 'pop') b.drawR = 4;  // start tiny, grow into shape
      return b;
    };

    /* wrap updateBoss — run our entry until done, then defer to original */
    const _updateBoss = updateBoss;
    window.updateBoss = function (dt) {
      const b = (typeof GAME !== 'undefined') ? GAME.bossActive : null;
      if (b && b.alive && b.state && b.state._entryDur &&
          (b.state._entryT || 0) < b.state._entryDur) {
        runEntryTick(b, dt);
        return;
      }
      _updateBoss.call(this, dt);
    };

    function runEntryTick(b, dt) {
      b.state._entryT = (b.state._entryT || 0) + dt;
      const phase = Math.min(1, b.state._entryT / b.state._entryDur);
      const targetY = b.targetY || 130;

      switch (b.state._entryMode) {
        case 'descend':
          b.y = -60 + (targetY + 60) * easeOutCubic(phase);
          spawnPrinceTrail(b);
          break;
        case 'ascend': {
          const startY = (typeof H !== 'undefined' ? H : 720) + 60;
          b.y = startY + (targetY - startY) * easeOutCubic(phase);
          spawnLichTrail(b);
          break;
        }
        case 'pop':
          b.drawR = b.state._targetDrawR * easeOutBack(phase);
          spawnWardenRings(b, phase);
          break;
        case 'gather':
          spawnLyraConverge(b, phase, dt);
          break;
      }

      /* lifeflash: ALL bosses gently flash their hit marker during entry */
      if (Math.random() < 0.08) b.hitFlash = 0.06;

      if (phase >= 1) {
        b.state._entryT = b.state._entryDur;  // clamp
        b.state.entered = true;               // skip original slam
        b.drawR = b.state._targetDrawR;
        fireKindSlam(b);
      }
    }

    function fireKindSlam(b) {
      /* shared loud impact */
      if (typeof AUDIO !== 'undefined' && AUDIO.bossRoar) AUDIO.bossRoar();
      if (typeof flashScreen === 'function') flashScreen('hit', 220);
      if (typeof shake === 'function') shake(20, 0.9);
      if (typeof freezeFrame === 'function') freezeFrame(0.16);
      /* themed slam burst */
      switch (b.kind) {
        case 'prince': princeSlam(b); break;
        case 'lich':   lichSlam(b);   break;
        case 'warden': wardenSlam(b); break;
        case 'lyra':   lyraSlam(b);   break;
      }
    }

    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
    function easeOutBack(t)  {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    /* ---- per-kind entry trails ---- */

    function spawnPrinceTrail(b) {
      if (Math.random() < 0.7) {
        particles.push({
          x: b.x + rand(-b.drawR, b.drawR),
          y: b.y - rand(0, 28),
          vx: rand(-30, 30), vy: rand(-220, -120),
          life: 0.5, max: 0.5, r: rand(2, 4),
          color: '#ffe199', type: 'spark',
        });
      }
      if (Math.random() < 0.5) {
        particles.push({
          x: b.x + rand(-b.drawR, b.drawR),
          y: b.y - rand(0, 16),
          vx: rand(-20, 20), vy: rand(-160, -90),
          life: 0.4, max: 0.4, r: rand(1.5, 2.5),
          color: '#f5c46a', type: 'spark',
        });
      }
    }
    function spawnLichTrail(b) {
      if (Math.random() < 0.7) {
        particles.push({
          x: b.x + rand(-b.drawR, b.drawR),
          y: b.y + rand(0, 28),
          vx: rand(-30, 30), vy: rand(120, 220),
          life: 0.6, max: 0.6, r: rand(1.6, 3.2),
          color: Math.random() < 0.7 ? '#f0e8d8' : '#ff5b8a',
          type: 'spark',
        });
      }
    }
    function spawnWardenRings(b, phase) {
      /* slow violet rings expanding outward as the boss "compiles" */
      if (Math.random() < 0.18) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.55, max: 0.55,
          r: 24 + phase * 30,
          color: '#a06bff', type: 'ring',
        });
      }
      if (Math.random() < 0.12) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.45, max: 0.45,
          r: 12 + phase * 16,
          color: '#bbe5ff', type: 'ring',
        });
      }
    }
    function spawnLyraConverge(b, phase, dt) {
      /* particles fly INWARD from random screen-edge points toward boss */
      const count = Math.random() < 0.6 ? 1 : 2;
      const _W = (typeof W !== 'undefined' ? W : 480);
      const _H = (typeof H !== 'undefined' ? H : 720);
      for (let i = 0; i < count; i++) {
        const edge = Math.floor(Math.random() * 4);
        let sx, sy;
        if      (edge === 0) { sx = rand(0, _W); sy = -10; }
        else if (edge === 1) { sx = _W + 10; sy = rand(0, _H); }
        else if (edge === 2) { sx = rand(0, _W); sy = _H + 10; }
        else                 { sx = -10; sy = rand(0, _H); }
        const dx = b.x - sx, dy = b.y - sy;
        const d = Math.hypot(dx, dy) || 1;
        const sp = 320;
        const isGold = Math.random() < 0.5;
        particles.push({
          x: sx, y: sy,
          vx: (dx / d) * sp, vy: (dy / d) * sp,
          life: 0.55, max: 0.55, r: rand(1.6, 2.4),
          color: isGold ? '#ffe199' : '#ff9bbe', type: 'spark',
        });
      }
    }

    /* ---- per-kind entry slams ---- */

    function princeSlam(b) {
      /* gold corona — 12 long rays + 5 crown spikes upward */
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 260, vy: Math.sin(a) * 260,
          life: 0.55, max: 0.55, r: 3, color: '#ffe199', type: 'spark',
        });
      }
      for (let r = 0; r < 3; r++) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.65 + r * 0.1, max: 0.85,
          r: 28 + r * 16, color: '#ffe199', type: 'ring',
        });
      }
    }
    function lichSlam(b) {
      /* bone shockwave — 24 fragments + 2 broken halo arcs */
      for (let i = 0; i < 24; i++) {
        const a = rand(0, TAU);
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * rand(180, 280), vy: Math.sin(a) * rand(180, 280),
          life: rand(0.5, 0.8), max: 0.8, r: rand(1.8, 3.2),
          color: i % 5 === 0 ? '#ff5b8a' : '#f0e8d8', type: 'spark',
        });
      }
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.7, max: 0.7, r: 50, color: '#ff9bbe', type: 'ring' });
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.85, max: 0.85, r: 70, color: '#ff5b8a', type: 'ring' });
    }
    function wardenSlam(b) {
      /* materialization shockwave — concentric violet rings */
      for (let r = 0; r < 4; r++) {
        particles.push({
          x: b.x, y: b.y, vx: 0, vy: 0,
          life: 0.6 + r * 0.12, max: 0.95,
          r: 30 + r * 22,
          color: r % 2 === 0 ? '#a06bff' : '#bbe5ff', type: 'ring',
        });
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 240, vy: Math.sin(a) * 240,
          life: 0.55, max: 0.55, r: 2.4,
          color: i % 2 === 0 ? '#a06bff' : '#ffffff', type: 'spark',
        });
      }
    }
    function lyraSlam(b) {
      /* dual-soul bloom — gold + rose + white pip */
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        const isUpper = Math.sin(a) < 0;
        particles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 240, vy: Math.sin(a) * 240,
          life: 0.6, max: 0.6, r: 2.8,
          color: isUpper ? '#ffe199' : '#ff9bbe', type: 'spark',
        });
      }
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.6, max: 0.6, r: 32, color: '#ffe199', type: 'ring' });
      particles.push({ x: b.x, y: b.y, vx: 0, vy: 0,
        life: 0.75, max: 0.75, r: 50, color: '#ff9bbe', type: 'ring' });
    }
  }

  /* =====================================================================
     17. ENEMY ART — redesigned, more colorful, more distinct silhouettes
     ---------------------------------------------------------------------
     Overrides drawEnemyShape per type with richer geometry and a
     per-type ACCENT COLOR (independent of polarity) so the player can
     identify enemy types at a glance even when they're the same color.
     Hit-flash pop, halo, and the surrounding draw scaffolding from the
     base game are preserved.
     ===================================================================== */
  function installEnemyArt() {
    if (typeof drawEnemyShape !== 'function') return;
    const _drawEnemyShape = drawEnemyShape;

    /* per-type accent color — recognized at a glance regardless of polarity */
    const ACCENT = {
      reaver:   '#ff7a55',   // ember-orange
      archer:   '#bbe5ff',   // ice scope
      turret:   '#a06bff',   // shrine-violet
      tank:     '#ffd089',   // armor-amber
      weaver:   '#9bf2d6',   // wing-mint
      stinger:  '#ff5b2c',   // danger-stripe
      shielder: '#6ad6ff',   // shield-cyan
      splitter: '#c89bff',   // egg-purple
      crystal:  '#fff5d8',   // prismatic-bone
    };

    window.drawEnemyShape = function (ctx, e) {
      /* unknown / fallback types defer to the original draw */
      if (!e || !e.type || !ACCENT[e.type]) {
        return _drawEnemyShape.call(this, ctx, e);
      }
      const c    = pickColor(e.pol);
      const cHot = pickColor(e.pol, true);
      const flash = e.hitFlash > 0 ? '#ffffff' : cHot;
      const accent = ACCENT[e.type];
      const t = performance.now();
      const R = e.drawR;

      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.hitFlash > 0) {
        const s = 1 + e.hitFlash * 1.5;
        ctx.scale(s, s);
      }

      /* halo */
      const haloR = (e.type === 'shielder' ? R * 2.2 : R * 1.6);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, haloR);
      grad.addColorStop(0, c + '88'); grad.addColorStop(1, '#00000000');
      ctx.fillStyle = grad;
      ctx.fillRect(-haloR, -haloR, haloR * 2, haloR * 2);

      ctx.strokeStyle = flash; ctx.lineWidth = 2;
      ctx.shadowColor = flash; ctx.shadowBlur = 10;
      ctx.fillStyle = '#0a0610';

      switch (e.type) {

        /* REAVER — sleek scout fighter with twin pulse engines */
        case 'reaver': {
          /* hull */
          ctx.beginPath();
          ctx.moveTo(0, R * 0.95);
          ctx.lineTo(R * 0.95, -R * 0.15);
          ctx.lineTo(R * 0.45, -R * 0.55);
          ctx.lineTo(R * 0.18, -R * 0.85);
          ctx.lineTo(0, -R * 1.05);
          ctx.lineTo(-R * 0.18, -R * 0.85);
          ctx.lineTo(-R * 0.45, -R * 0.55);
          ctx.lineTo(-R * 0.95, -R * 0.15);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* cockpit window */
          ctx.fillStyle = cHot;
          ctx.beginPath();
          ctx.moveTo(0, -R * 0.30);
          ctx.lineTo(R * 0.18, -R * 0.05);
          ctx.lineTo(0, R * 0.20);
          ctx.lineTo(-R * 0.18, -R * 0.05);
          ctx.closePath(); ctx.fill();
          /* engine glow at wing tips */
          ctx.fillStyle = accent;
          ctx.beginPath(); ctx.arc(R * 0.85, R * 0.10, 3.0, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(-R * 0.85, R * 0.10, 3.0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(R * 0.85, R * 0.10, 1.2, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(-R * 0.85, R * 0.10, 1.2, 0, TAU); ctx.fill();
          /* nose pip */
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, -R * 0.95, 1.5, 0, TAU); ctx.fill();
          break;
        }

        /* ARCHER — diamond hull with sniper rail and crosshair scope */
        case 'archer': {
          /* hull */
          ctx.beginPath();
          ctx.moveTo(0, R);
          ctx.lineTo(R * 0.62, R * 0.28);
          ctx.lineTo(R * 0.85, 0);
          ctx.lineTo(R * 0.62, -R * 0.28);
          ctx.lineTo(0, -R);
          ctx.lineTo(-R * 0.62, -R * 0.28);
          ctx.lineTo(-R * 0.85, 0);
          ctx.lineTo(-R * 0.62, R * 0.28);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* sniper rail down-front */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, R); ctx.lineTo(0, R + 8);
          ctx.stroke();
          /* crosshair reticle */
          ctx.lineWidth = 1.0;
          ctx.beginPath(); ctx.arc(0, R + 12, 3, 0, TAU); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-4, R + 12); ctx.lineTo(4, R + 12);
          ctx.moveTo(0, R + 8);   ctx.lineTo(0, R + 16);
          ctx.stroke();
          /* scope eye, pulsing */
          const aPulse = 0.6 + 0.4 * Math.sin(t * 0.008);
          ctx.fillStyle = cHot;
          ctx.globalAlpha = aPulse;
          ctx.beginPath(); ctx.arc(0, -R * 0.25, 3.2, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          /* wing fins */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(R * 0.85, 0); ctx.lineTo(R * 1.05, R * 0.18);
          ctx.moveTo(-R * 0.85, 0); ctx.lineTo(-R * 1.05, R * 0.18);
          ctx.stroke();
          break;
        }

        /* TURRET — octagonal shrine with rotating arms and an outer ring */
        case 'turret': {
          /* outer octagon */
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * TAU + Math.PI / 8;
            const x = Math.cos(a) * R, y = Math.sin(a) * R;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          /* inner ring */
          ctx.beginPath(); ctx.arc(0, 0, R * 0.65, 0, TAU); ctx.stroke();
          /* shrine accent ring */
          ctx.shadowBlur = 0;
          ctx.strokeStyle = accent; ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * TAU + Math.PI / 8;
            const x = Math.cos(a) * R * 1.10, y = Math.sin(a) * R * 1.10;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.stroke();
          /* rotating arms */
          const angle = e.state.angle || 0;
          ctx.strokeStyle = cHot; ctx.lineWidth = 2.6;
          ctx.shadowColor = cHot; ctx.shadowBlur = 8;
          for (let arm = 0; arm < 3; arm++) {
            const a = angle + arm / 3 * TAU;
            const tipX = Math.cos(a) * R * 1.30;
            const tipY = Math.sin(a) * R * 1.30;
            ctx.beginPath();
            ctx.moveTo(0, 0); ctx.lineTo(tipX, tipY);
            ctx.stroke();
            ctx.fillStyle = accent;
            ctx.beginPath(); ctx.arc(tipX, tipY, 2.2, 0, TAU); ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(tipX, tipY, 1.0, 0, TAU); ctx.fill();
          }
          ctx.shadowBlur = 0;
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, TAU); ctx.fill();
          break;
        }

        /* TANK — armored crawler with treads, top hatch, forward gun */
        case 'tank': {
          /* main hull */
          ctx.beginPath();
          ctx.moveTo(-R, -R * 0.7);
          ctx.lineTo(R, -R * 0.7);
          ctx.lineTo(R, R * 0.7);
          ctx.lineTo(-R, R * 0.7);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* tread row top + bottom */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.0;
          for (let i = -3; i <= 3; i++) {
            const tx = i * (R * 0.28);
            ctx.beginPath();
            ctx.moveTo(tx, -R * 0.7); ctx.lineTo(tx, -R * 0.55);
            ctx.moveTo(tx,  R * 0.7); ctx.lineTo(tx,  R * 0.55);
            ctx.stroke();
          }
          /* armor rivets along sides */
          ctx.fillStyle = accent;
          for (let i = -2; i <= 2; i++) {
            ctx.beginPath(); ctx.arc(-R * 0.95, i * R * 0.25, 1.0, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc( R * 0.95, i * R * 0.25, 1.0, 0, TAU); ctx.fill();
          }
          /* turret / hatch */
          ctx.strokeStyle = flash; ctx.lineWidth = 2;
          ctx.fillStyle = '#0a0610';
          ctx.beginPath(); ctx.arc(0, 0, R * 0.50, 0, TAU);
          ctx.fill(); ctx.stroke();
          /* hatch core */
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
          /* forward gun barrel */
          ctx.strokeStyle = cHot; ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(0, R * 0.50); ctx.lineTo(0, R * 0.85);
          ctx.stroke();
          /* gun muzzle pip */
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, R * 0.85, 1.4, 0, TAU); ctx.fill();
          break;
        }

        /* WEAVER — long-winged flier with feathered edges and rear stabilizers */
        case 'weaver': {
          ctx.beginPath();
          ctx.moveTo(0, R);
          ctx.lineTo(R * 1.25, -R * 0.15);
          ctx.lineTo(R * 0.55, -R * 0.05);
          ctx.lineTo(R * 0.18, -R * 0.55);
          ctx.lineTo(0, -R * 0.7);
          ctx.lineTo(-R * 0.18, -R * 0.55);
          ctx.lineTo(-R * 0.55, -R * 0.05);
          ctx.lineTo(-R * 1.25, -R * 0.15);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* feather strokes along wings */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.0;
          const flap = Math.sin(t * 0.012 + e.id) * 0.35;
          for (let i = 1; i <= 4; i++) {
            const x0 = (R * 1.25) * (i / 5);
            const y0 = -R * 0.15 + (i - 2.5) * 0.04 * R;
            ctx.beginPath();
            ctx.moveTo(x0, y0); ctx.lineTo(x0 + 6, y0 + flap * 4 - 4);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-x0, y0); ctx.lineTo(-x0 - 6, y0 + flap * 4 - 4);
            ctx.stroke();
          }
          /* heart crystal at center */
          ctx.fillStyle = accent;
          ctx.beginPath(); ctx.arc(0, -R * 0.10, 3, 0, TAU); ctx.fill();
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, -R * 0.10, 1.4, 0, TAU); ctx.fill();
          /* rear stabilizer fins */
          ctx.strokeStyle = cHot; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(R * 0.30, R * 0.55); ctx.lineTo(R * 0.55, R * 0.85);
          ctx.moveTo(-R * 0.30, R * 0.55); ctx.lineTo(-R * 0.55, R * 0.85);
          ctx.stroke();
          break;
        }

        /* STINGER — bullet body with twin engine fins, danger stripe */
        case 'stinger': {
          /* sleek pointed body */
          ctx.beginPath();
          ctx.moveTo(0, R * 1.05);
          ctx.lineTo(R * 0.55, R * 0.25);
          ctx.lineTo(R * 0.60, -R * 0.30);
          ctx.lineTo(0, -R * 1.05);
          ctx.lineTo(-R * 0.60, -R * 0.30);
          ctx.lineTo(-R * 0.55, R * 0.25);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* engine fins */
          ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(R * 0.55, R * 0.20); ctx.lineTo(R * 0.95, R * 0.65);
          ctx.moveTo(-R * 0.55, R * 0.20); ctx.lineTo(-R * 0.95, R * 0.65);
          ctx.stroke();
          /* danger stripe (accent diagonal) */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-R * 0.40, R * 0.15); ctx.lineTo(R * 0.40, -R * 0.15);
          ctx.stroke();
          /* impact spike */
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.moveTo(0, -R * 1.05);
          ctx.lineTo(R * 0.10, -R * 0.85);
          ctx.lineTo(-R * 0.10, -R * 0.85);
          ctx.closePath();
          ctx.fill();
          /* tail flame */
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, R * 0.95, 1.6, 0, TAU); ctx.fill();
          break;
        }

        /* SHIELDER — hex core with side wings, curved energy shield in front */
        case 'shielder': {
          /* hex core */
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU + Math.PI / 6;
            const x = Math.cos(a) * R * 0.75, y = Math.sin(a) * R * 0.45 - R * 0.10;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* side generator nodes */
          ctx.fillStyle = accent;
          ctx.beginPath(); ctx.arc(R * 0.85, -R * 0.20, 3.0, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(-R * 0.85, -R * 0.20, 3.0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(R * 0.85, -R * 0.20, 1.2, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(-R * 0.85, -R * 0.20, 1.2, 0, TAU); ctx.fill();
          /* shield arc — pulsing accent */
          const sp = 0.55 + 0.3 * Math.sin(t * 0.008);
          ctx.shadowBlur = 16;
          ctx.strokeStyle = accent; ctx.lineWidth = 3.2;
          ctx.globalAlpha = sp;
          ctx.beginPath();
          ctx.arc(0, R * 0.20, R * 1.05, 0.10 * Math.PI, 0.90 * Math.PI);
          ctx.stroke();
          ctx.lineWidth = 1.4; ctx.strokeStyle = cHot;
          ctx.beginPath();
          ctx.arc(0, R * 0.20, R * 0.80, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.shadowBlur = 0;
          /* core orb */
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, -R * 0.10, 2.4, 0, TAU); ctx.fill();
          break;
        }

        /* SPLITTER — wireframe globe with inner stinger silhouettes */
        case 'splitter': {
          /* outer body */
          ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* equatorial wire */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.ellipse(0, 0, R * 0.95, R * 0.30, 0, 0, TAU);
          ctx.stroke();
          /* meridian wire */
          ctx.beginPath();
          ctx.ellipse(0, 0, R * 0.30, R * 0.95, 0, 0, TAU);
          ctx.stroke();
          /* internal stinger silhouettes (two passengers waiting to hatch) */
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.moveTo(-R * 0.20,  R * 0.50);
          ctx.lineTo(-R * 0.05,  R * 0.10);
          ctx.lineTo(-R * 0.20, -R * 0.30);
          ctx.lineTo(-R * 0.35,  R * 0.10);
          ctx.closePath(); ctx.fill();
          ctx.beginPath();
          ctx.moveTo( R * 0.20,  R * 0.50);
          ctx.lineTo( R * 0.05,  R * 0.10);
          ctx.lineTo( R * 0.20, -R * 0.30);
          ctx.lineTo( R * 0.35,  R * 0.10);
          ctx.closePath(); ctx.fill();
          ctx.globalAlpha = 1;
          /* cracks reveal damage */
          const crackLevel = 1 - (e.hp / e.maxHp);
          if (crackLevel > 0.05) {
            ctx.strokeStyle = '#ff7a55'; ctx.lineWidth = 1.2;
            ctx.shadowColor = '#ff5b2c'; ctx.shadowBlur = crackLevel * 8;
            ctx.beginPath();
            ctx.moveTo(-R * 0.7, 0); ctx.lineTo(-R * 0.2, 0);
            if (crackLevel > 0.30) { ctx.moveTo(0, -R * 0.7); ctx.lineTo(0, -R * 0.2); }
            if (crackLevel > 0.55) { ctx.moveTo(R * 0.7, 0); ctx.lineTo(R * 0.2, 0); }
            if (crackLevel > 0.75) { ctx.moveTo(0, R * 0.7); ctx.lineTo(0, R * 0.2); }
            ctx.stroke();
            ctx.shadowBlur = 0;
          }
          /* pulsing center */
          const pPulse = 0.7 + 0.3 * Math.sin(t * 0.018);
          ctx.fillStyle = cHot;
          ctx.globalAlpha = pPulse;
          ctx.beginPath(); ctx.arc(0, 0, R * 0.32, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }

        /* CRYSTAL — faceted gem with side charge-pylons + prismatic facets */
        case 'crystal': {
          /* faceted body */
          ctx.beginPath();
          ctx.moveTo(0, -R);
          ctx.lineTo(R * 0.55, -R * 0.30);
          ctx.lineTo(R * 0.40, R);
          ctx.lineTo(-R * 0.40, R);
          ctx.lineTo(-R * 0.55, -R * 0.30);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          /* internal facet lines */
          ctx.strokeStyle = accent; ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(0, -R); ctx.lineTo(0, R);
          ctx.moveTo(R * 0.55, -R * 0.30); ctx.lineTo(0, R * 0.20);
          ctx.moveTo(-R * 0.55, -R * 0.30); ctx.lineTo(0, R * 0.20);
          ctx.stroke();
          /* charge pylons left/right */
          ctx.fillStyle = '#0a0610';
          ctx.strokeStyle = cHot; ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(R * 0.85, -R * 0.10);
          ctx.lineTo(R * 1.05, R * 0.10);
          ctx.lineTo(R * 0.85, R * 0.30);
          ctx.lineTo(R * 0.65, R * 0.10);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-R * 0.85, -R * 0.10);
          ctx.lineTo(-R * 1.05, R * 0.10);
          ctx.lineTo(-R * 0.85, R * 0.30);
          ctx.lineTo(-R * 0.65, R * 0.10);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          /* charge phase pulse */
          const phase = (e.state.chargeT || 0) / (e.fireRate || 2.6);
          const chargeP = Math.min(1, phase);
          ctx.shadowColor = accent; ctx.shadowBlur = 16 * chargeP;
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.4 + 0.6 * chargeP;
          ctx.beginPath();
          ctx.arc(R * 0.85, R * 0.10, 2.0 + chargeP * 1.4, 0, TAU); ctx.fill();
          ctx.beginPath();
          ctx.arc(-R * 0.85, R * 0.10, 2.0 + chargeP * 1.4, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1; ctx.shadowBlur = 0;
          /* core */
          ctx.fillStyle = cHot;
          ctx.beginPath(); ctx.arc(0, R * 0.10, 3, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, R * 0.10, 1.2, 0, TAU); ctx.fill();
          break;
        }

      }
      ctx.restore();
    };
  }

})();
