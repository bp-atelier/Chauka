const DB_TO_GAIN = (db: number): number => Math.pow(10, db / 20);

const WIN_CHIME_FREQS = [523.25, 659.25, 783.99, 1046.5] as const; // C5, E5, G5, C6

export class SfxSynthesizer {
  private readonly ctx: AudioContext;
  private readonly masterGain: GainNode;
  private readonly noiseBuffer: AudioBuffer;

  constructor(ctx: AudioContext, masterGain: GainNode) {
    this.ctx = ctx;
    this.masterGain = masterGain;
    this.noiseBuffer = this.createNoiseBuffer(0.6);
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private scheduleNoiseBurst(
    startTime: number,
    durationSec: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
  ): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, freqEnd),
        startTime + durationSec,
      );
    }
    filter.Q.setValueAtTime(q, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.004, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }

  /** Crisp organic wooden tap for UI buttons and controls. */
  public playUiClick(): void {
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.26, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);

    // Subtle wood transient knock
    this.scheduleNoiseBurst(now, 0.022, 'bandpass', 1800, 900, 3.0, 0.14);
  }

  /** Subtle mechanical detent click (-12 dB) when moving across columns. */
  public playColumnTick(): void {
    const now = this.ctx.currentTime;
    const targetGain = DB_TO_GAIN(-12); // ~0.251

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.022);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetGain * 0.65, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);

    this.scheduleNoiseBurst(now, 0.015, 'highpass', 2400, 1600, 2.2, targetGain * 0.35);
  }

  /**
   * Pitch-escalating tactile drop clack with decaying micro-bounce secondary clicks.
   * Pitch multiplier follows `0.92 + rowIndex * 0.045`.
   */
  public playDiscDrop(rowIndex: number, bounceCount = 2): void {
    const clampedRow = Math.max(0, Math.min(5, rowIndex));
    const clampedBounces = Math.max(0, Math.min(3, Math.round(bounceCount)));
    const pitchMult = 0.92 + clampedRow * 0.045;
    const now = this.ctx.currentTime;

    // Primary solid impact clack
    this.triggerDiscClack(now, pitchMult, 0.52);

    // Decaying micro-bounces simulating wooden/resin disc settling in slot
    let offset = 0.072;
    let gap = 0.056;
    let amplitude = 0.24;
    for (let i = 0; i < clampedBounces; i++) {
      this.triggerDiscClack(now + offset, pitchMult * (1.03 + i * 0.035), amplitude);
      offset += gap;
      gap *= 0.72;
      amplitude *= 0.48;
    }
  }

  private triggerDiscClack(startTime: number, pitchMult: number, peakGain: number): void {
    // Low-mid resin body thud
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(240 * pitchMult, startTime);
    body.frequency.exponentialRampToValueAtTime(92 * pitchMult, startTime + 0.055);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, startTime);
    bodyGain.gain.linearRampToValueAtTime(peakGain, startTime + 0.0025);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.072);

    body.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    body.start(startTime);
    body.stop(startTime + 0.08);

    // Crisp rim click harmonic
    const rim = this.ctx.createOscillator();
    rim.type = 'sine';
    rim.frequency.setValueAtTime(980 * pitchMult, startTime);
    rim.frequency.exponentialRampToValueAtTime(420 * pitchMult, startTime + 0.025);

    const rimGain = this.ctx.createGain();
    rimGain.gain.setValueAtTime(0.0001, startTime);
    rimGain.gain.linearRampToValueAtTime(peakGain * 0.45, startTime + 0.0015);
    rimGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.032);

    rim.connect(rimGain);
    rimGain.connect(this.masterGain);
    rim.start(startTime);
    rim.stop(startTime + 0.04);

    // Filtered noise attack
    this.scheduleNoiseBurst(
      startTime,
      0.026,
      'bandpass',
      1500 * pitchMult,
      780 * pitchMult,
      1.8,
      peakGain * 0.34,
    );
  }

  /** Crisp directional whoosh when Player 2's disc appears above Column D. */
  public playP2TurnWhoosh(): void {
    const now = this.ctx.currentTime;
    const duration = 0.24;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(2100, now + duration * 0.62);
    filter.frequency.exponentialRampToValueAtTime(750, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);

    // Subtle airy tonal shimmer
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + duration * 0.75);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.055, now + 0.05);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Subtle warm low-volume riser (-14 dB) on 3-in-a-row threat creation. */
  public playTensionSwell(): void {
    const now = this.ctx.currentTime;
    const duration = 0.68;
    const peakGain = DB_TO_GAIN(-14); // ~0.1995

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.0, now);
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + duration * 0.78);
    filter.frequency.exponentialRampToValueAtTime(360, now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain * 0.6, now + duration * 0.68);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    filter.connect(env);
    env.connect(this.masterGain);

    // Detuned warm fifth interval (A2 + E3 rising slightly into tension)
    const freqs = [110, 164.81, 220.4];
    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 1.03, now + duration);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + duration + 0.04);
    }
  }

  /** Gentle sympathetic descending chord on a draw. */
  public playDraw(): void {
    const now = this.ctx.currentTime;
    const notes = [
      { freq: 392.0, delay: 0.0, dur: 0.75 }, // G4
      { freq: 349.23, delay: 0.14, dur: 0.85 }, // F4
      { freq: 329.63, delay: 0.28, dur: 0.95 }, // E4
      { freq: 261.63, delay: 0.42, dur: 1.15 }, // C4
    ];

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 1.5);
    filter.connect(this.masterGain);

    for (const note of notes) {
      const start = now + note.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, start);
      osc.frequency.linearRampToValueAtTime(note.freq * 0.988, start + note.dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + note.dur + 0.04);
    }
  }

  /** 4-note ascending harmonic chime (stepIndex 0..3) synced to winning discs. */
  public playWinChimeStep(stepIndex: number): void {
    const idx = Math.max(0, Math.min(3, Math.floor(stepIndex)));
    const baseFreq = WIN_CHIME_FREQS[idx];
    const now = this.ctx.currentTime;

    const partials = [
      { mult: 1, gain: 0.22, dur: 0.65 },
      { mult: 2, gain: 0.09, dur: 0.42 },
      { mult: 3, gain: 0.035, dur: 0.25 },
    ];

    for (const partial of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * partial.mult, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(partial.gain, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + partial.dur);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + partial.dur + 0.03);
    }
  }

  /** Celebratory harmonic fanfare + sparkling confetti pop. */
  public playWinFanfare(): void {
    const now = this.ctx.currentTime;

    // Bright major fanfare arpeggio: C5 -> E5 -> G5 -> B5 -> C6 chord sustain
    const chord = [
      { freq: 523.25, delay: 0.0, dur: 0.95, vol: 0.16 },
      { freq: 659.25, delay: 0.08, dur: 0.92, vol: 0.15 },
      { freq: 783.99, delay: 0.16, dur: 0.90, vol: 0.15 },
      { freq: 987.77, delay: 0.24, dur: 0.85, vol: 0.1 },
      { freq: 1046.5, delay: 0.3, dur: 1.15, vol: 0.18 },
      { freq: 261.63, delay: 0.0, dur: 1.25, vol: 0.18 }, // warm bass root
    ];

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 1.4);
    filter.connect(this.masterGain);

    for (const note of chord) {
      const start = now + note.delay;
      const osc = this.ctx.createOscillator();
      osc.type = note.freq < 300 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(note.freq, start);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.vol, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + note.dur + 0.05);
    }

    // Confetti pop + flutter sparkles
    this.scheduleNoiseBurst(now + 0.02, 0.08, 'bandpass', 1200, 420, 1.4, 0.28);
    this.scheduleNoiseBurst(now + 0.09, 0.055, 'highpass', 3200, 4800, 1.8, 0.13);
    this.scheduleNoiseBurst(now + 0.19, 0.05, 'highpass', 3600, 5200, 2.0, 0.11);
    this.scheduleNoiseBurst(now + 0.31, 0.06, 'highpass', 2800, 4600, 1.6, 0.09);
  }
}
