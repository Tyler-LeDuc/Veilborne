'use strict';
/* =====================================================================
   VEILBORNE — synthwave music engine.

   Each mood is a multi-section composition that loops every
   16–24 bars (~35–45 seconds at the theme's tempo) instead of the
   old 4-bar repeat. Form is generally:

       INTRO  →  VERSE  →  BUILD  →  CHORUS  →  BRIDGE  →  OUTRO

   The harmonic cycle stays 4 bars; sections are 4-bar multiples so
   chord alignment is always clean. Each section carries its own
   drum pattern, arp pattern, and per-bar lead phrase, plus
   intensity multipliers (drumMul, leadMul, arpMul, padMul, bassMul)
   that shape dynamics across the song. Drums drop out in intros
   and bridges; pad and lead carry the calm; the chorus brings the
   full mix.

   Public API unchanged:
       window.AUDIO.startMusic(mood)
       window.AUDIO.stopMusic()
   Aliases: melancholy → reach, hostile → bone, triumph → heart.
   ===================================================================== */

(function () {

  /* ---------- procedural reverb impulse response ----------
     Generates a stereo exponentially-decaying noise burst. Decay ~2.5
     gives a clean "small hall" tail without smearing the mix. The two
     channels are independently noise-decorrelated for stereo width. */
  function makeReverbIR(ctx, dur, decay) {
    const len = Math.max(8, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  /* ---------- compact pattern helpers ----------
     `K('1...1...1...1...')` → [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0]
     `H('5.3.5.3.5.3.5.5.')` → 16 floats with '.' = 0 and digit = N/10
  */
  function K(s) {
    const out = new Array(16).fill(0);
    for (let i = 0; i < 16 && i < s.length; i++) out[i] = s[i] === '.' ? 0 : 1;
    return out;
  }
  function H(s) {
    const out = new Array(16).fill(0);
    for (let i = 0; i < 16 && i < s.length; i++) out[i] = s[i] === '.' ? 0 : (parseInt(s[i], 10) || 0) / 10;
    return out;
  }
  /* `B('0...0...0...0...')` → bass step pattern with semitone offsets;
     '0' = root, '7' = +7 semitones, '.' = rest.  Multi-digit values
     aren't supported via this helper; use a literal array for those.  */
  function B(s) {
    const out = new Array(16).fill(null);
    for (let i = 0; i < 16 && i < s.length; i++) {
      const c = s[i];
      if (c === '.') out[i] = null;
      else out[i] = parseInt(c, 10);
    }
    return out;
  }
  /* `A('0212.212021212.21')` → arp pattern (0..3 chord-tone idx, '.' = rest) */
  function A(s) {
    return B(s);
  }

  /* lead-phrase helper — returns [step, sIdx, durSteps] */
  const N = (step, sIdx, dur) => [step, sIdx, dur];

  /* zeros for drum/arp/bass dropouts */
  const Z = K('................');
  const ZH = H('................');
  const ZB = B('................');
  const ZA = A('................');

  /* =====================================================================
     THEMES
     ===================================================================== */
  const THEMES = {

    /* ============================================================
       TITLE — A natural minor, lobby chill, 96 BPM, 16 bars
       ============================================================ */
    title: {
      bpm: 96,
      chordCycle: [
        [220.00, 261.63, 329.63],   // Am
        [174.61, 220.00, 261.63],   // F
        [261.63, 329.63, 392.00],   // C
        [196.00, 246.94, 293.66],   // G
      ],
      bassCycle: [55.00, 43.65, 65.41, 49.00],
      scale:    [220.00, 246.94, 261.63, 293.66, 329.63, 349.23, 392.00],
      leadOct: 1, arpOct: 2, padCut: 1100,
      leadWave: 'triangle', arpWave: 'triangle', bassWave: 'triangle',
      sections: [
        {
          name: 'intro', bars: 4,
          drumMul: 0.0, leadMul: 0.7, arpMul: 0.4, padMul: 0.75, bassMul: 0.4,
          kick: Z, snare: Z, clap: Z,
          hat:    H('..3.....3.......'),
          hatVel: H('..3.....3.......'),
          bass:   B('0...............'),
          arp:    A('................'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 2, 16)],
            [],
          ],
        },
        {
          name: 'verse', bars: 4,
          drumMul: 0.75, leadMul: 0.95, arpMul: 0.85, padMul: 0.9, bassMul: 0.8,
          kick:  K('1.......1.......'),
          snare: Z, clap: Z,
          hat:    H('..4...4...4...5.'),
          hatVel: H('..4...4...4...5.'),
          bass:   B('0...0...0...0...'),
          arp:    A('0121012101210121'),
          leads: [
            [N(0, 4, 8),  N(8, 2, 8)],
            [N(0, 5, 4),  N(4, 7, 4),  N(8, 2, 8)],
            [N(0, 4, 4),  N(4, 7, 12)],
            [N(0, 4, 8),  N(8, 2, 4),  N(12, 0, 4)],
          ],
        },
        {
          name: 'chorus', bars: 4, harmonyOn: true,
          drumMul: 1.0, leadMul: 1.1, arpMul: 1.0, padMul: 1.05, bassMul: 1.0,
          kick:  K('1.......1.......'),
          snare: K('....1.......1...'),
          clap:  K('....1.......1...'),
          hat:    H('.353.353.353.355'),
          hatVel: H('.353.353.353.355'),
          bass:   B('0...0...0...0...'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 7, 4), N(4, 4, 4), N(8, 2, 4),  N(12, 4, 4)],
            [N(0, 9, 4), N(4, 7, 4), N(8, 5, 4),  N(12, 7, 4)],
            [N(0,11, 4), N(4, 9, 4), N(8, 7, 8)],
            [N(0, 7, 4), N(4, 4, 4), N(8, 2, 8)],
          ],
        },
        {
          name: 'outro', bars: 4,
          drumMul: 0.2, leadMul: 0.75, arpMul: 0.45, padMul: 0.85, bassMul: 0.55,
          kick:  K('1...............'),
          snare: Z, clap: Z,
          hat:    H('..3.....3.......'),
          hatVel: H('..3.....3.......'),
          bass:   B('0...............'),
          arp:    A('0...2...1...2...'),
          leads: [
            [N(0, 4, 8), N(8, 2, 8)],
            [N(0, 5, 16)],
            [N(0, 2, 16)],
            [N(0, 0, 16)],
          ],
        },
      ],
    },

    /* ============================================================
       REACH — C minor, dreamy melancholy, 110 BPM, 16 bars
       Phrasing leans on long held lead notes with arpeggio drift.
       ============================================================ */
    reach: {
      bpm: 110,
      chordCycle: [
        [261.63, 311.13, 392.00],   // Cm
        [196.00, 233.08, 293.66],   // Gm
        [207.65, 261.63, 311.13],   // Ab
        [233.08, 293.66, 349.23],   // Bb
      ],
      bassCycle: [65.41, 49.00, 51.91, 58.27],
      scale:    [261.63, 293.66, 311.13, 349.23, 392.00, 415.30, 466.16],
      leadOct: 1, arpOct: 2, padCut: 1300,
      leadWave: 'square', arpWave: 'triangle', bassWave: 'triangle',
      sections: [
        {
          name: 'intro', bars: 4,
          drumMul: 0.0, leadMul: 0.55, arpMul: 0.35, padMul: 0.85, bassMul: 0.45,
          kick: Z, snare: Z, clap: Z,
          hat:    H('....3.......3...'),
          hatVel: H('....3.......3...'),
          bass:   B('0...............'),
          arp:    A('0.......2.......'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 6, 16)],
            [],
          ],
        },
        {
          name: 'verse', bars: 4,
          drumMul: 0.7, leadMul: 0.95, arpMul: 0.85, padMul: 0.95, bassMul: 0.85,
          kick:  K('1.......1.......'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('..5...5...5...5.'),
          hatVel: H('..5...5...5...5.'),
          bass:   B('0.......7.......'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 4, 4),  N(4, 2, 2),  N(6, 3, 2),  N(8, 4, 4),  N(12, 6, 4)],
            [N(0, 8, 4),  N(4, 6, 2),  N(6, 4, 2),  N(8, 6, 4),  N(12, 4, 4)],
            [N(0, 2, 4),  N(4, 4, 4),  N(8, 5, 4),  N(12, 7, 4)],
            [N(0, 3, 4),  N(4, 1, 2),  N(6, 3, 2),  N(8, 4, 4),  N(12, 0, 4)],
          ],
        },
        {
          name: 'chorus', bars: 4, harmonyOn: true,
          drumMul: 1.0, leadMul: 1.1, arpMul: 1.0, padMul: 1.05, bassMul: 1.0,
          kick:  K('1.......1.......'),
          snare: K('....1.......1...'),
          clap:  K('....1.......1...'),
          hat:    H('.353.353.353.355'),
          hatVel: H('.353.353.353.355'),
          bass:   B('0...7...0...7...'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 7, 4),  N(4, 4, 2),  N(6, 6, 2),  N(8, 7, 4),  N(12, 9, 4)],
            [N(0,11, 4),  N(4, 9, 2),  N(6, 7, 2),  N(8, 9, 4),  N(12, 7, 4)],
            [N(0, 5, 4),  N(4, 7, 4),  N(8, 8, 4),  N(12,10, 4)],
            [N(0, 6, 4),  N(4, 4, 2),  N(6, 6, 2),  N(8, 7, 4),  N(12, 4, 4)],
          ],
        },
        {
          name: 'bridge', bars: 4,
          drumMul: 0.4, leadMul: 0.85, arpMul: 0.7, padMul: 1.0, bassMul: 0.7,
          kick:  K('1...............'),
          snare: Z, clap: Z,
          hat:    H('....3.......4...'),
          hatVel: H('....3.......4...'),
          bass:   B('0...............'),
          arp:    A('0.......2.......'),
          leads: [
            [N(0, 4, 8),  N(8, 5, 4),  N(12, 7, 4)],
            [N(0, 6, 16)],
            [N(0, 5, 8),  N(8, 4, 8)],
            [N(0, 0, 16)],
          ],
        },
      ],
    },

    /* ============================================================
       BONE — E minor, aggressive driving, 144 BPM, 24 bars
       Six 4-bar sections — intro / build / verse / chorus / break / rage
       ============================================================ */
    bone: {
      bpm: 144,
      chordCycle: [
        [164.81, 195.99, 246.94],   // Em
        [261.63, 329.63, 392.00],   // C
        [146.83, 184.99, 220.00],   // D
        [246.94, 293.66, 369.99],   // Bm
      ],
      bassCycle: [82.41, 65.41, 73.42, 61.74],
      scale:    [164.81, 184.99, 195.99, 220.00, 246.94, 261.63, 293.66],
      leadOct: 2, arpOct: 2, padCut: 1500,
      leadWave: 'square', arpWave: 'sawtooth', bassWave: 'sawtooth',
      sections: [
        {
          name: 'intro', bars: 4,
          drumMul: 0.0, leadMul: 0.6, arpMul: 0.0, padMul: 0.9, bassMul: 0.6,
          kick: Z, snare: Z, clap: Z,
          hat:    H('................'),
          hatVel: H('................'),
          bass:   B('0.......0.......'),
          arp:    A('................'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 2, 16)],
            [],
          ],
        },
        {
          name: 'build', bars: 4,
          drumMul: 0.65, leadMul: 0.85, arpMul: 0.7, padMul: 1.0, bassMul: 0.85,
          kick:  K('1...1...1...1...'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('5.3.5.3.5.3.5.4.'),
          hatVel: H('5.3.5.3.5.3.5.4.'),
          bass:   B('0.0.0.0.0.0.0.0.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 4, 2), N(2, 2, 2), N(4, 4, 2), N(6, 7, 2), N(8, 4, 2), N(10, 2, 2), N(12, 1, 2), N(14, 0, 2)],
            [N(0, 5, 2), N(2, 0, 2), N(4, 2, 2), N(6, 5, 2), N(8, 0, 2), N(10, 2, 2), N(12, 3, 2), N(14, 4, 2)],
            [N(0, 6, 2), N(2, 1, 2), N(4, 3, 2), N(6, 6, 2), N(8, 1, 2), N(10, 3, 2), N(12, 6, 2), N(14, 3, 2)],
            [N(0, 4, 2), N(2, 6, 2), N(4, 9, 2), N(6, 4, 2), N(8, 6, 2), N(10, 4, 2), N(12, 1, 4)],
          ],
        },
        {
          name: 'verse', bars: 4,
          drumMul: 0.85, leadMul: 1.0, arpMul: 0.9, padMul: 1.0, bassMul: 0.95,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1...'),
          clap:  K('................'),
          hat:    H('5353535353535355'),
          hatVel: H('5353535353535355'),
          bass:   B('0.7.0.0.7.0.0.0.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 4, 2), N(2, 2, 2), N(4, 4, 2), N(6, 7, 2), N(8, 4, 2), N(10, 2, 2), N(12, 1, 2), N(14, 0, 2)],
            [N(0, 5, 2), N(2, 0, 2), N(4, 2, 2), N(6, 5, 2), N(8, 0, 2), N(10, 2, 2), N(12, 3, 2), N(14, 4, 2)],
            [N(0, 6, 2), N(2, 1, 2), N(4, 3, 2), N(6, 6, 2), N(8, 1, 2), N(10, 3, 2), N(12, 6, 2), N(14, 3, 2)],
            [N(0, 4, 2), N(2, 6, 2), N(4, 9, 2), N(6, 4, 2), N(8, 6, 2), N(10, 4, 2), N(12, 1, 4)],
          ],
        },
        {
          name: 'chorus', bars: 4, harmonyOn: true,
          drumMul: 1.0, leadMul: 1.15, arpMul: 1.0, padMul: 1.0, bassMul: 1.05,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1.1.'),
          clap:  K('....1.......1...'),
          hat:    H('5353535353535365'),
          hatVel: H('5353535353535365'),
          bass:   B('0.7.0.0.7.0.0.5.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0,11, 2), N(2, 9, 2), N(4, 7, 2), N(6,11, 2), N(8, 9, 2), N(10, 7, 2), N(12, 4, 2), N(14, 7, 2)],
            [N(0, 9, 2), N(2,12, 2), N(4, 9, 2), N(6, 7, 2), N(8, 5, 2), N(10, 7, 2), N(12, 9, 2), N(14, 7, 2)],
            [N(0, 8, 2), N(2,10, 2), N(4, 8, 2), N(6, 6, 2), N(8, 3, 2), N(10, 6, 2), N(12, 8, 2), N(14, 6, 2)],
            [N(0, 9, 4), N(4,11, 4), N(8,12, 4), N(12, 4, 4)],
          ],
        },
        {
          name: 'break', bars: 4,
          drumMul: 0.3, leadMul: 0.7, arpMul: 0.5, padMul: 1.0, bassMul: 0.6,
          kick:  K('1...............'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('....3.......4...'),
          hatVel: H('....3.......4...'),
          bass:   B('0...............'),
          arp:    A('0...2...1...2...'),
          leads: [
            [N(0, 4, 8), N(8, 7, 8)],
            [N(0, 9, 16)],
            [N(0, 7, 8), N(8, 4, 8)],
            [],
          ],
        },
        {
          name: 'rage', bars: 4, harmonyOn: true,
          drumMul: 1.1, leadMul: 1.2, arpMul: 1.1, padMul: 1.0, bassMul: 1.1,
          kick:  K('1.1.1.1.1.1.1.1.'),
          snare: K('....1.......1.1.'),
          clap:  K('....1.......1...'),
          hat:    H('5453545354535475'),
          hatVel: H('5453545354535475'),
          bass:   B('0.7.0.7.0.7.0.5.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0,11, 2), N(2, 9, 2), N(4, 7, 2), N(6, 4, 2), N(8,11, 2), N(10, 9, 2), N(12, 7, 2), N(14, 4, 2)],
            [N(0,12, 2), N(2,10, 2), N(4, 7, 2), N(6, 5, 2), N(8,12, 2), N(10,10, 2), N(12, 7, 2), N(14, 5, 2)],
            [N(0,13, 2), N(2,11, 2), N(4, 8, 2), N(6, 6, 2), N(8,13, 2), N(10,11, 2), N(12, 8, 2), N(14, 6, 2)],
            [N(0,11, 4), N(4, 9, 4), N(8, 7, 4), N(12, 4, 4)],
          ],
        },
      ],
    },

    /* ============================================================
       SUNLESS — F# minor, deep watery, 88 BPM, 16 bars
       Long held lead notes, sparse arp, drums barely there
       ============================================================ */
    sunless: {
      bpm: 88,
      chordCycle: [
        [184.99, 220.00, 277.18],   // F#m
        [146.83, 174.61, 220.00],   // D
        [220.00, 277.18, 329.63],   // A
        [164.81, 207.65, 246.94],   // E
      ],
      bassCycle: [46.25, 36.71, 55.00, 41.20],
      scale:    [184.99, 207.65, 220.00, 246.94, 277.18, 293.66, 329.63],
      leadOct: 1, arpOct: 2, padCut: 850,
      leadWave: 'triangle', arpWave: 'triangle', bassWave: 'sine',
      sections: [
        {
          name: 'submerge', bars: 4,
          drumMul: 0.0, leadMul: 0.5, arpMul: 0.0, padMul: 1.0, bassMul: 0.55,
          kick: Z, snare: Z, clap: Z,
          hat:    H('................'),
          hatVel: H('................'),
          bass:   B('0...............'),
          arp:    A('................'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 2, 16)],
            [],
          ],
        },
        {
          name: 'current', bars: 4,
          drumMul: 0.45, leadMul: 0.8, arpMul: 0.6, padMul: 1.0, bassMul: 0.75,
          kick:  K('1.......1.......'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('......3.......4.'),
          hatVel: H('......3.......4.'),
          bass:   B('0...............'),
          arp:    A('0.1.2.1.0.1.2.1.'),
          leads: [
            [N(0, 4, 16)],
            [N(0, 2, 8),  N(8, 0, 8)],
            [N(0, 7, 8),  N(8, 4, 8)],
            [N(0, 6, 16)],
          ],
        },
        {
          name: 'surge', bars: 4, harmonyOn: true,
          drumMul: 0.85, leadMul: 1.0, arpMul: 0.9, padMul: 1.0, bassMul: 0.95,
          kick:  K('1.......1.......'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('..3...4...3...5.'),
          hatVel: H('..3...4...3...5.'),
          bass:   B('0...0...0...0...'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 7, 4),  N(4, 4, 4),  N(8, 6, 4),  N(12, 4, 4)],
            [N(0, 9, 4),  N(4, 7, 4),  N(8, 5, 4),  N(12, 4, 4)],
            [N(0,11, 8),  N(8, 9, 8)],
            [N(0, 7, 4),  N(4, 4, 4),  N(8, 6, 8)],
          ],
        },
        {
          name: 'recede', bars: 4,
          drumMul: 0.0, leadMul: 0.6, arpMul: 0.3, padMul: 1.0, bassMul: 0.45,
          kick: Z, snare: Z, clap: Z,
          hat:    H('................'),
          hatVel: H('................'),
          bass:   B('0...............'),
          arp:    A('0.......2.......'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 0, 16)],
            [],
          ],
        },
      ],
    },

    /* ============================================================
       HEART — D major, euphoric anthem, 128 BPM, 24 bars
       Six sections — prelude / awaken / rise / anthem / bridge / return
       ============================================================ */
    heart: {
      bpm: 128,
      chordCycle: [
        [146.83, 220.00, 277.18],   // D
        [220.00, 277.18, 329.63],   // A
        [246.94, 293.66, 369.99],   // Bm
        [196.00, 246.94, 293.66],   // G
      ],
      bassCycle: [73.42, 55.00, 61.74, 49.00],
      scale:    [146.83, 164.81, 184.99, 196.00, 220.00, 246.94, 277.18],
      leadOct: 1, arpOct: 2, padCut: 1600,
      leadWave: 'square', arpWave: 'square', bassWave: 'triangle',
      sections: [
        {
          name: 'prelude', bars: 4,
          drumMul: 0.0, leadMul: 0.55, arpMul: 0.4, padMul: 0.95, bassMul: 0.5,
          kick: Z, snare: Z, clap: Z,
          hat:    H('................'),
          hatVel: H('................'),
          bass:   B('0...............'),
          arp:    A('0...2...1...2...'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 7, 16)],
            [],
          ],
        },
        {
          name: 'awaken', bars: 4,
          drumMul: 0.7, leadMul: 0.85, arpMul: 0.85, padMul: 1.0, bassMul: 0.9,
          kick:  K('1...1...1...1...'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('5.3.5.3.5.3.5.5.'),
          hatVel: H('5.3.5.3.5.3.5.5.'),
          bass:   B('0...0...0...0...'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 4, 4),  N(4, 2, 2),  N(6, 4, 2),  N(8, 7, 4),  N(12, 4, 4)],
            [N(0, 6, 4),  N(4, 4, 2),  N(6, 2, 2),  N(8, 6, 4),  N(12, 8, 4)],
            [N(0, 5, 4),  N(4, 7, 2),  N(6, 5, 2),  N(8, 5, 4),  N(12, 2, 4)],
            [N(0, 3, 4),  N(4, 5, 2),  N(6, 3, 2),  N(8, 4, 4),  N(12, 0, 4)],
          ],
        },
        {
          name: 'rise', bars: 4,
          drumMul: 0.85, leadMul: 1.0, arpMul: 0.95, padMul: 1.0, bassMul: 0.95,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1...'),
          clap:  K('....1.......1...'),
          hat:    H('5353535353535365'),
          hatVel: H('5353535353535365'),
          bass:   B('0.7.0.0.7.0.0.0.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0, 7, 4),  N(4, 4, 2),  N(6, 6, 2),  N(8, 7, 4),  N(12, 9, 4)],
            [N(0, 8, 4),  N(4, 6, 2),  N(6, 4, 2),  N(8, 8, 4),  N(12,10, 4)],
            [N(0, 9, 4),  N(4, 7, 2),  N(6, 5, 2),  N(8, 9, 4),  N(12, 7, 4)],
            [N(0, 5, 4),  N(4, 7, 2),  N(6, 9, 2),  N(8, 4, 4),  N(12, 0, 4)],
          ],
        },
        {
          name: 'anthem', bars: 4, harmonyOn: true,
          drumMul: 1.05, leadMul: 1.2, arpMul: 1.05, padMul: 1.0, bassMul: 1.0,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1.1.'),
          clap:  K('....1.......1...'),
          hat:    H('5353535353535375'),
          hatVel: H('5353535353535375'),
          bass:   B('0.7.0.0.7.0.0.5.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0,11, 4), N(4, 9, 4), N(8, 7, 4), N(12,11, 4)],
            [N(0,13, 4), N(4,11, 4), N(8, 9, 4), N(12,11, 4)],
            [N(0,12, 4), N(4,10, 4), N(8, 9, 8)],
            [N(0,10, 4), N(4, 7, 4), N(8, 4, 4), N(12, 7, 4)],
          ],
        },
        {
          name: 'bridge', bars: 4,
          drumMul: 0.3, leadMul: 0.85, arpMul: 0.6, padMul: 1.0, bassMul: 0.65,
          kick:  K('1...............'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('....3.......4...'),
          hatVel: H('....3.......4...'),
          bass:   B('0...............'),
          arp:    A('0.......2.......'),
          leads: [
            [N(0, 4, 8),  N(8, 7, 8)],
            [N(0, 9, 16)],
            [N(0, 7, 8),  N(8, 4, 8)],
            [N(0, 0, 16)],
          ],
        },
        {
          name: 'return', bars: 4, harmonyOn: true,
          drumMul: 1.1, leadMul: 1.25, arpMul: 1.1, padMul: 1.0, bassMul: 1.05,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1.1.'),
          clap:  K('....1.......1...'),
          hat:    H('5453545354535485'),
          hatVel: H('5453545354535485'),
          bass:   B('0.7.0.7.0.7.0.5.'),
          arp:    A('0212021202120212'),
          leads: [
            [N(0,14, 4), N(4,11, 4), N(8, 9, 4), N(12, 7, 4)],
            [N(0,13, 4), N(4,11, 4), N(8, 8, 4), N(12, 6, 4)],
            [N(0,12, 4), N(4,10, 4), N(8, 9, 4), N(12,11, 4)],
            [N(0, 9, 4), N(4, 7, 4), N(8, 4, 4), N(12, 0, 4)],
          ],
        },
      ],
    },

    /* ============================================================
       BOSS — D minor, intense final fight, 156 BPM, 24 bars
       Six sections — sirens / strike / assault / demolition / eye / final
       ============================================================ */
    boss: {
      /* The previous boss build (6 sections × 4 bars = 24 bars,
         harmonyOn on 2 sections, kick on every other 16th across 4
         dense sections, BPM 156, leadOct=2 reaching ~1.3 kHz, sIdx
         up to 15) was scheduling more audio events per cycle than any
         other theme — by a wide margin — and Web Audio was glitching
         out under the load. Trimmed to 4 sections / 16 bars and
         density matched to bone's "rage" tier. Same key (Dm), same
         attitude, just within the engine's comfort zone. */
      bpm: 152,
      chordCycle: [
        [146.83, 174.61, 220.00],   // Dm
        [233.08, 277.18, 349.23],   // Bb
        [174.61, 220.00, 261.63],   // F
        [261.63, 329.63, 392.00],   // C
      ],
      bassCycle: [73.42, 58.27, 87.31, 65.41],
      scale:    [146.83, 164.81, 174.61, 196.00, 220.00, 233.08, 261.63],
      leadOct: 2, arpOct: 2, padCut: 1500,
      leadWave: 'sawtooth', arpWave: 'sawtooth', bassWave: 'sawtooth',
      sections: [
        {
          name: 'sirens', bars: 4,
          drumMul: 0.0, leadMul: 0.7, arpMul: 0.0, padMul: 1.0, bassMul: 0.6,
          kick: Z, snare: Z, clap: Z,
          hat:    H('................'),
          hatVel: H('................'),
          bass:   B('0.......0.......'),
          arp:    A('................'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 2, 16)],
            [],
          ],
        },
        {
          name: 'strike', bars: 4,
          drumMul: 0.85, leadMul: 1.0, arpMul: 0.75, padMul: 1.0, bassMul: 0.9,
          kick:  K('1...1...1...1...'),
          snare: K('....1.......1...'),
          clap:  K('....1.......1...'),
          hat:    H('..4...4...4...5.'),
          hatVel: H('..4...4...4...5.'),
          bass:   B('0...0...0...0...'),
          arp:    A('0.2.1.2.0.2.1.2.'),
          leads: [
            [N(0, 4, 4), N(4, 2, 4), N(8, 4, 4), N(12, 7, 4)],
            [N(0, 5, 4), N(4, 7, 4), N(8, 5, 4), N(12, 4, 4)],
            [N(0, 2, 4), N(4, 4, 4), N(8, 7, 4), N(12, 4, 4)],
            [N(0, 6, 4), N(4, 4, 4), N(8, 0, 8)],
          ],
        },
        {
          name: 'assault', bars: 4,
          drumMul: 1.0, leadMul: 1.1, arpMul: 0.85, padMul: 1.0, bassMul: 1.0,
          kick:  K('1...1...1...1.1.'),
          snare: K('....1.......1...'),
          clap:  K('....1.......1...'),
          hat:    H('..4..4...4..4.5.'),
          hatVel: H('..4..4...4..4.5.'),
          bass:   B('0...0...0...0.7.'),
          arp:    A('0.2.1.2.0.2.1.2.'),
          leads: [
            [N(0, 7, 4), N(4, 4, 4), N(8, 9, 4),  N(12, 7, 4)],
            [N(0, 9, 4), N(4, 5, 4), N(8, 7, 4),  N(12, 5, 4)],
            [N(0, 4, 4), N(4, 7, 4), N(8, 9, 4),  N(12, 4, 4)],
            [N(0, 6, 4), N(4, 4, 4), N(8, 0, 8)],
          ],
        },
        {
          name: 'eye', bars: 4,
          drumMul: 0.25, leadMul: 0.75, arpMul: 0.4, padMul: 1.0, bassMul: 0.55,
          kick:  K('1...............'),
          snare: K('................'),
          clap:  K('................'),
          hat:    H('....3.......3...'),
          hatVel: H('....3.......3...'),
          bass:   B('0...............'),
          arp:    A('0...2...1...2...'),
          leads: [
            [N(0, 4, 16)],
            [],
            [N(0, 7, 16)],
            [],
          ],
        },
      ],
    },
  };

  const ALIAS = { melancholy:'reach', hostile:'bone', triumph:'heart' };

  /* =========================================================
     core: build & schedule the full song cycle
     ========================================================= */
  function startTrap(AUDIO, mood, opts) {
    if (!AUDIO || !AUDIO.enabled || !AUDIO.ctx) return;
    if (ALIAS[mood]) mood = ALIAS[mood];

    const isLoop = !!(opts && opts.loop);
    /* Idempotent: if the same mood is already looping, do nothing.
       Stage transitions and the title→intro→stage-1 path all hit
       'reach' repeatedly; without this guard the music kept
       restarting from bar 0 on every call. */
    if (!isLoop && AUDIO.__trapMood === mood && AUDIO.musicTimer) return;

    stopTrap(AUDIO);
    AUDIO.__trapMood = mood;

    const T       = THEMES[mood] || THEMES.reach;
    const ctx     = AUDIO.ctx;
    const stepSec = 60 / T.bpm / 4;            // 16th-note duration
    const barSec  = stepSec * 16;

    /* expand sections → flat per-bar lookup table.
       Each entry = { sec, leadIdx, chord, root } */
    const bars = [];
    for (const sec of T.sections) {
      for (let i = 0; i < sec.bars; i++) {
        bars.push({ sec, leadIdx: i });
      }
    }
    const totalBars = bars.length;
    const cycleSec  = barSec * totalBars;

    /* =====================================================================
       BUS GRAPH
       ---------------------------------------------------------------------
                               ┌── duck (sidechain) ──┐
       pad ──┐                 │                       │
       lead ─┤                 │                       │
       harm ─┼─── tonalBus ────┘                       │
       arp ──┤                                         ├─── master
                                                       │       │
       bass ────── bassBus ────────────────────────────┤       │
       sub ─────── subBus ─────────────────────────────┤       └─→ AUDIO.musicGain
       drums ───── dryDrums ───────────────────────────┤
                                                       │
       (any) ── reverbSend ── reverb ── reverbWet ─────┤
       (any) ── delaySend  ── delay  ── delayWet ──────┘
       ===================================================================== */

    /* ---- master bus: gentle dynamics glue.
         Earlier settings (-16 dB / 2.6:1 / 5ms / 180ms) were pumping
         audibly on dense sections (bone rage, boss demolition/final)
         where 8 kicks-per-bar combined with sidechain ducking made
         the compressor breathe rhythmically. Raised threshold and
         softened ratio so it just kisses peaks instead of sculpting. */
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -8;
    master.knee.value      = 14;
    master.ratio.value     = 1.8;
    master.attack.value    = 0.012;
    master.release.value   = 0.260;
    master.connect(AUDIO.musicGain);

    /* ---- algorithmic reverb (procedural impulse response) ---- */
    const reverb = ctx.createConvolver();
    reverb.normalize = true;
    reverb.buffer = makeReverbIR(ctx, 2.4, 2.6);
    const reverbWet = ctx.createGain(); reverbWet.gain.value = 0.30;
    reverb.connect(reverbWet); reverbWet.connect(master);
    /* per-source reverb sends — small per-instrument knobs */
    const padRevSend  = ctx.createGain(); padRevSend.gain.value  = 0.55;
    const leadRevSend = ctx.createGain(); leadRevSend.gain.value = 0.40;
    const harmRevSend = ctx.createGain(); harmRevSend.gain.value = 0.50;
    const arpRevSend  = ctx.createGain(); arpRevSend.gain.value  = 0.30;
    const snareRevSend= ctx.createGain(); snareRevSend.gain.value= 0.20;
    padRevSend.connect(reverb);
    leadRevSend.connect(reverb);
    harmRevSend.connect(reverb);
    arpRevSend.connect(reverb);
    snareRevSend.connect(reverb);

    /* ---- delay send (subtle, dotted-8th) ---- */
    const delay   = ctx.createDelay(1.5);
    delay.delayTime.value = stepSec * 3;
    const delayFb = ctx.createGain(); delayFb.gain.value = 0.32;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type='lowpass'; delayLp.frequency.value = 2400;
    const delayWet= ctx.createGain(); delayWet.gain.value = 0.22;
    delay.connect(delayLp); delayLp.connect(delayFb); delayFb.connect(delay);
    delay.connect(delayWet); delayWet.connect(master);

    /* ---- duck (sidechain): tonal voices route through this so kick
         hits briefly dim the pad/lead/arp for that classic synthwave pump. */
    const duck = ctx.createGain(); duck.gain.value = 1.0;
    duck.connect(master);

    /* ---- pad bus — detuned saws spread to L/R for stereo width.
         Each chord voice gets its own pan position (L/C/R) so the
         pad reads wide instead of mono. */
    const padFilter = ctx.createBiquadFilter();
    padFilter.type='lowpass'; padFilter.frequency.value = T.padCut; padFilter.Q.value = 0.5;
    padFilter.connect(duck);
    padFilter.connect(delay);
    padFilter.connect(padRevSend);
    const padPanPositions = [-0.55, 0.0, 0.55];
    const pad = T.chordCycle[0].map((_, voiceIdx) => {
      const o1 = ctx.createOscillator(); o1.type='sawtooth';
      const o2 = ctx.createOscillator(); o2.type='sawtooth'; o2.detune.value = 8;
      const g  = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = padPanPositions[voiceIdx % padPanPositions.length] || 0;
      o1.connect(g); o2.connect(g); g.connect(pan); pan.connect(padFilter);
      o1.start(); o2.start();
      return { o1, o2, g, pan };
    });

    /* ---- bass bus (mono, fat, no reverb) ---- */
    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type='lowpass'; bassFilter.frequency.value = 700; bassFilter.Q.value = 0.8;
    const bassGain   = ctx.createGain(); bassGain.gain.value = 0;
    bassFilter.connect(bassGain); bassGain.connect(master);
    const bass = ctx.createOscillator(); bass.type = T.bassWave;
    bass.connect(bassFilter); bass.start();

    /* ---- sub bass — sine octave below, gentle. Adds weight without mud. */
    const subFilter = ctx.createBiquadFilter();
    subFilter.type='lowpass'; subFilter.frequency.value = 110; subFilter.Q.value = 0.4;
    const subGain   = ctx.createGain(); subGain.gain.value = 0;
    subFilter.connect(subGain); subGain.connect(master);
    const sub = ctx.createOscillator(); sub.type = 'sine';
    sub.connect(subFilter); sub.start();

    /* ---- lead bus (vibrato'd, slight L pan for separation) ---- */
    const leadFilter = ctx.createBiquadFilter();
    leadFilter.type='lowpass'; leadFilter.frequency.value = 3500; leadFilter.Q.value = 1.0;
    const leadGain = ctx.createGain(); leadGain.gain.value = 0;
    const leadPan  = ctx.createStereoPanner(); leadPan.pan.value = -0.10;
    leadFilter.connect(leadGain); leadGain.connect(leadPan); leadPan.connect(duck);
    leadGain.connect(delay);
    leadGain.connect(leadRevSend);
    const lead = ctx.createOscillator(); lead.type = T.leadWave;
    lead.connect(leadFilter); lead.start();
    const vibLfo = ctx.createOscillator(); vibLfo.type='sine';
    vibLfo.frequency.value = 4.5;
    const vibAmt = ctx.createGain(); vibAmt.gain.value = 8;
    vibLfo.connect(vibAmt); vibAmt.connect(lead.detune);
    vibLfo.start();

    /* ---- harmony lead — same wave, third below, panned R ---- */
    const harmFilter = ctx.createBiquadFilter();
    harmFilter.type='lowpass'; harmFilter.frequency.value = 2800; harmFilter.Q.value = 0.9;
    const harmGain = ctx.createGain(); harmGain.gain.value = 0;
    const harmPan  = ctx.createStereoPanner(); harmPan.pan.value = 0.18;
    harmFilter.connect(harmGain); harmGain.connect(harmPan); harmPan.connect(duck);
    harmGain.connect(harmRevSend);
    const harm = ctx.createOscillator(); harm.type = T.leadWave;
    harm.connect(harmFilter); harm.start();
    const harmVibAmt = ctx.createGain(); harmVibAmt.gain.value = 10;
    vibLfo.connect(harmVibAmt); harmVibAmt.connect(harm.detune);

    /* ---- arp bus (slight R pan, opposite of lead) ---- */
    const arpFilter = ctx.createBiquadFilter();
    arpFilter.type='lowpass'; arpFilter.frequency.value = 3200; arpFilter.Q.value = 0.6;
    const arpGain = ctx.createGain(); arpGain.gain.value = 0;
    const arpPan  = ctx.createStereoPanner(); arpPan.pan.value = 0.25;
    arpFilter.connect(arpGain); arpGain.connect(arpPan); arpPan.connect(duck);
    arpGain.connect(delay);
    arpGain.connect(arpRevSend);
    const arp = ctx.createOscillator(); arp.type = T.arpWave;
    arp.connect(arpFilter); arp.start();

    /* ---- drum / perc helpers — drums go to master directly (kick stays
         dry; snare gets a small reverb send for body) ---- */
    const out  = (g) => g.connect(master);
    const outR = (g) => g.connect(snareRevSend);
    function noiseBuf(dur) {
      const len = Math.max(8, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random()*2 - 1) * (1 - i/len);
      return buf;
    }
    function kickAt(t, vel) {
      if (!vel) return;
      const o = ctx.createOscillator(); o.type='sine';
      const g = ctx.createGain();
      o.connect(g); out(g);
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.10);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.60 * vel, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.start(t); o.stop(t + 0.24);
      /* sidechain pump — duck the tonal bus briefly on every kick.
         Drop to ~0.55 in 8ms, recover to 1.0 over 180ms. Using
         cancelAndHoldAtTime so successive kicks don't pop on retrigger. */
      const dipDepth = 1 - 0.40 * Math.min(1, vel);
      try {
        if (typeof duck.gain.cancelAndHoldAtTime === 'function') {
          duck.gain.cancelAndHoldAtTime(t);
        } else {
          duck.gain.cancelScheduledValues(t);
          duck.gain.setValueAtTime(duck.gain.value, t);
        }
        duck.gain.linearRampToValueAtTime(dipDepth, t + 0.008);
        duck.gain.linearRampToValueAtTime(1.0, t + 0.180);
      } catch (e) {}
    }
    function snareAt(t, vel) {
      if (!vel) return;
      const o = ctx.createOscillator(); o.type='triangle';
      const g = ctx.createGain();
      o.connect(g); out(g);
      o.frequency.setValueAtTime(220, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.start(t); o.stop(t + 0.10);
      const ns = ctx.createBufferSource(); ns.buffer = noiseBuf(0.14);
      const nf = ctx.createBiquadFilter(); nf.type='highpass'; nf.frequency.value = 1200;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.30 * vel, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      ns.connect(nf); nf.connect(ng); out(ng);
      /* small reverb send on snare for body */
      const rg = ctx.createGain(); rg.gain.value = 0.20 * vel;
      ng.connect(rg); rg.connect(snareRevSend);
      ns.start(t);
    }
    function clapAt(t, vel) {
      if (!vel) return;
      const offs = [0, 0.012, 0.024];
      offs.forEach((off, i) => {
        const ns = ctx.createBufferSource(); ns.buffer = noiseBuf(0.05);
        const nf = ctx.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value = 1500; nf.Q.value = 0.9;
        const ng = ctx.createGain();
        const a = (i === 2 ? 1.0 : 0.7) * vel;
        ng.gain.setValueAtTime(0.28 * a, t + off);
        ng.gain.exponentialRampToValueAtTime(0.001, t + off + 0.06);
        ns.connect(nf); nf.connect(ng); out(ng);
        ns.start(t + off);
      });
    }
    function hatAt(t, vel) {
      if (!vel) return;
      const ns = ctx.createBufferSource(); ns.buffer = noiseBuf(0.04);
      const f  = ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value = 7000;
      const g  = ctx.createGain();
      g.gain.setValueAtTime(0.10 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      ns.connect(f); f.connect(g); out(g);
      ns.start(t);
    }

    /* ---- scaleIdx → freq with octave wrapping ---- */
    function scaleFreq(sIdx, octMul) {
      const L = T.scale.length;
      const wrap = Math.floor(sIdx / L);
      const inOct = sIdx - wrap * L;
      return T.scale[inOct] * Math.pow(2, wrap) * (octMul || 1);
    }

    /* ====================================================
       schedule the full song
       ==================================================== */
    const t0 = ctx.currentTime + 0.18;

    /* track previous lead/harmony frequencies so we can portamento
       between consecutive notes — gives the lead a vocal slide. */
    let prevLeadFreq = 0;
    let prevHarmFreq = 0;

    for (let bar = 0; bar < totalBars; bar++) {
      const tb = t0 + bar * barSec;
      const entry = bars[bar];
      const sec   = entry.sec;
      const chord = T.chordCycle[bar % T.chordCycle.length];
      const root  = T.bassCycle[bar % T.bassCycle.length];

      const dM = sec.drumMul == null ? 1 : sec.drumMul;
      const lM = sec.leadMul == null ? 1 : sec.leadMul;
      const aM = sec.arpMul  == null ? 1 : sec.arpMul;
      const pM = sec.padMul  == null ? 1 : sec.padMul;
      const bM = sec.bassMul == null ? 1 : sec.bassMul;

      // pad swell — chord changes per bar with breath in/out
      pad.forEach((p, idx) => {
        const f = chord[idx % chord.length];
        p.o1.frequency.setValueAtTime(f, tb);
        p.o2.frequency.setValueAtTime(f, tb);
        p.g.gain.setValueAtTime(p.g.gain.value, tb);
        p.g.gain.linearRampToValueAtTime(0.055 * pM, tb + barSec * 0.30);
        p.g.gain.linearRampToValueAtTime(0.038 * pM, tb + barSec * 0.95);
      });

      const kickP  = sec.kick   || Z;
      const snareP = sec.snare  || Z;
      const clapP  = sec.clap   || Z;
      const hatP   = sec.hat    || Z;
      const hatV   = sec.hatVel || ZH;
      const bassP  = sec.bass   || ZB;
      const arpP   = sec.arp    || ZA;

      /* helper: smooth retrigger of a gain envelope. Instead of
         `setValueAtTime(0, ts)` which causes a click when the previous
         decay hadn't finished, we cancel pending automation at ts and
         hold the live value, then apply a 2 ms duck-to-near-zero
         followed by the attack. Prevents the cumulative clicking that
         was making boss/bone choruses sound glitchy at high tempos. */
      function retrigger(gainParam, target, attackS, decayS, t) {
        try {
          if (typeof gainParam.cancelAndHoldAtTime === 'function') {
            gainParam.cancelAndHoldAtTime(t);
          } else {
            gainParam.cancelScheduledValues(t);
            gainParam.setValueAtTime(gainParam.value, t);
          }
        } catch (e) {}
        gainParam.linearRampToValueAtTime(0.0001, t + 0.002);
        gainParam.linearRampToValueAtTime(target,  t + 0.002 + attackS);
        gainParam.exponentialRampToValueAtTime(0.0008, t + decayS);
      }

      for (let s = 0; s < 16; s++) {
        const ts = tb + s * stepSec;
        if (kickP[s])  kickAt(ts,  1.0 * dM);
        if (snareP[s]) snareAt(ts, 1.0 * dM);
        if (clapP[s])  clapAt(ts,  1.0 * dM);
        if (hatP[s])   hatAt(ts,  (hatV[s] || 0.5) * dM);

        const bs = bassP[s];
        if (bs !== null && bs !== undefined) {
          const bf = root * Math.pow(2, bs / 12);
          bass.frequency.setValueAtTime(bf, ts);
          retrigger(bassGain.gain, 0.20 * bM, 0.005, ts + stepSec * 1.6 - ts, ts);
          /* sub-bass — sine an octave below, longer tail. Triggered
             only on quarter-notes (every 4th 16th-step) so dense
             bass patterns at boss/bone tempo don't pile up overlapping
             sub envelopes that smear the low end. */
          if (s % 4 === 0) {
            sub.frequency.setValueAtTime(bf * 0.5, ts);
            retrigger(subGain.gain, 0.18 * bM, 0.012, stepSec * 2.4, ts);
          }
        }

        const ar = arpP[s];
        if (ar !== null && ar !== undefined && ar >= 0) {
          const af = chord[ar % chord.length] * (T.arpOct || 2);
          arp.frequency.setValueAtTime(af, ts);
          retrigger(arpGain.gain, 0.045 * aM, 0.005, stepSec * 0.85, ts);
        }
      }

      /* === lead — with portamento glide between consecutive notes ===
         Track previous note frequency so each new pitch glides in over
         ~25 ms instead of jumping. Adds the vocal/expressive quality
         the user asked for. */
      const barLead = (sec.leads && sec.leads[entry.leadIdx]) || [];
      const harmonyOn = !!sec.harmonyOn;
      barLead.forEach((ev) => {
        const step = ev[0], sIdx = ev[1], durSteps = ev[2];
        const ts  = tb + step * stepSec;
        const dur = durSteps * stepSec;
        const f   = scaleFreq(sIdx, T.leadOct || 1);
        const prevF = prevLeadFreq || f;
        lead.frequency.setValueAtTime(prevF, ts);
        lead.frequency.exponentialRampToValueAtTime(f, ts + 0.025);
        leadGain.gain.setValueAtTime(0, ts);
        leadGain.gain.linearRampToValueAtTime(0.075 * lM, ts + 0.015);
        leadGain.gain.linearRampToValueAtTime(0.045 * lM, ts + dur * 0.7);
        leadGain.gain.exponentialRampToValueAtTime(0.001, ts + dur * 0.95);
        prevLeadFreq = f;

        /* harmony — third below in scale, only on chorus-class sections */
        if (harmonyOn && sIdx >= 2) {
          const hSIdx = sIdx - 2;
          const hf    = scaleFreq(hSIdx, T.leadOct || 1);
          const prevHf = prevHarmFreq || hf;
          harm.frequency.setValueAtTime(prevHf, ts);
          harm.frequency.exponentialRampToValueAtTime(hf, ts + 0.030);
          harmGain.gain.setValueAtTime(0, ts);
          harmGain.gain.linearRampToValueAtTime(0.040 * lM, ts + 0.018);
          harmGain.gain.linearRampToValueAtTime(0.025 * lM, ts + dur * 0.7);
          harmGain.gain.exponentialRampToValueAtTime(0.001, ts + dur * 0.95);
          prevHarmFreq = hf;
        }
      });

      /* === section-boundary fill ===
         On the last bar of every section (except the song's final bar),
         lay a 4-step snare fill on steps 12–15 with a velocity crescendo.
         This sells the phase change going into the next section. */
      const isLastBarOfSection = (entry.leadIdx === sec.bars - 1);
      const isLastBarOfSong    = (bar === totalBars - 1);
      if (isLastBarOfSection && !isLastBarOfSong) {
        for (let s = 12; s < 16; s++) {
          const ts = tb + s * stepSec;
          const vel = 0.30 + (s - 12) * 0.16;   // 0.30 → 0.78
          snareAt(ts, vel * 0.85);
          if (s === 15) hatAt(ts + stepSec * 0.5, 0.55);
        }
      }
    }

    AUDIO.musicNodes.push({
      pad, padFilter,
      bass, bassGain, bassFilter,
      sub, subGain, subFilter,
      lead, leadGain, leadFilter, leadPan, vibLfo, vibAmt,
      harm, harmGain, harmFilter, harmPan, harmVibAmt,
      arp,  arpGain,  arpFilter, arpPan,
      delay, delayFb, delayLp, delayWet,
      reverb, reverbWet,
      padRevSend, leadRevSend, harmRevSend, arpRevSend, snareRevSend,
      duck, master,
    });

    if (AUDIO.musicTimer) clearTimeout(AUDIO.musicTimer);
    AUDIO.musicTimer = setTimeout(() => {
      if (AUDIO.enabled) startTrap(AUDIO, mood, { loop: true });
    }, cycleSec * 1000 - 200);
  }

  /* =========================================================
     Generic teardown — walks an arbitrary nested object/array
     graph and stops every oscillator / buffer source it finds
     and ramps every gain node to 0. Robust to any node shape.
     ========================================================= */
  function killNode(v, t, seen) {
    if (!v || typeof v !== 'object') return;
    if (seen.has(v)) return;
    seen.add(v);
    if (typeof v.stop === 'function' &&
        (v instanceof OscillatorNode || v instanceof AudioBufferSourceNode)) {
      try { v.stop(t + 0.5); } catch (e) {}
    }
    if (v.gain && typeof v.gain.cancelScheduledValues === 'function') {
      try {
        v.gain.cancelScheduledValues(t);
        v.gain.setValueAtTime(v.gain.value || 0, t);
        v.gain.linearRampToValueAtTime(0, t + 0.4);
      } catch (e) {}
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) killNode(v[i], t, seen);
    } else if (!(v instanceof AudioNode) && !(v instanceof AudioParam)) {
      for (const k in v) {
        if (Object.prototype.hasOwnProperty.call(v, k)) killNode(v[k], t, seen);
      }
    }
  }

  function stopTrap(AUDIO) {
    if (!AUDIO || !AUDIO.ctx) return;
    AUDIO.__trapMood = null;
    if (AUDIO.musicTimer) {
      clearTimeout(AUDIO.musicTimer);
      AUDIO.musicTimer = 0;
    }
    const t = AUDIO.ctx.currentTime;
    const seen = new Set();
    if (Array.isArray(AUDIO.musicNodes)) {
      AUDIO.musicNodes.forEach(n => killNode(n, t, seen));
    }
    AUDIO.musicNodes = [];
  }

  /* =========================================================
     install onto window.AUDIO when ready
     ========================================================= */
  function install() {
    const A = window.AUDIO;
    if (!A) return false;
    if (A.__trapInstalled) return true;
    A.__trapInstalled = true;
    if (typeof A.stopMusic === 'function') {
      try { A.stopMusic(); } catch (e) {}
    }
    if (A.ctx && Array.isArray(A.musicNodes) && A.musicNodes.length) {
      const t = A.ctx.currentTime;
      const seen = new Set();
      A.musicNodes.forEach(n => killNode(n, t, seen));
      A.musicNodes = [];
    }
    A.startMusic = function (mood) { startTrap(A, mood); };
    A.stopMusic  = function ()      { stopTrap(A); };
    try { console.log('[VEILBORNE] synthwave music engine installed (multi-section)'); } catch (e) {}
    return true;
  }

  if (!install()) {
    let tries = 0;
    const id = setInterval(() => {
      if (install() || ++tries > 200) clearInterval(id);
    }, 50);
  }

  window.JukeMusic = {
    install: install,
    themes: THEMES,
    start: startTrap,
    stop:  stopTrap,
  };
})();
