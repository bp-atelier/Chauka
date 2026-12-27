import type { MusicTrackId } from '../types/contracts';

const CROSSFADE_SEC = 1.0;
const SCHEDULER_INTERVAL_MS = 100;
const LOOKAHEAD_SEC = 0.25;

interface ActiveDeck {
  trackId: MusicTrackId;
  gainNode: GainNode;
  cleanup: () => void;
}

const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

/**
 * Dual-deck procedural + file-backed music engine supporting all 9 MusicTrackId values.
 * Uses a 1.0-second equal-power crossfade when switching tracks.
 */
export class MusicPlayer {
  private readonly ctx: AudioContext;
  private readonly masterGain: GainNode;
  private readonly noiseBuffer: AudioBuffer;
  private readonly externalUrls = new Map<MusicTrackId, string>();
  private readonly decodedCache = new Map<MusicTrackId, AudioBuffer>();

  private currentTrack: MusicTrackId = 'none';
  private activeDeck: ActiveDeck | null = null;
  private outgoingTimers: number[] = [];
  private disposed = false;
  private switchToken = 0;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.38, this.ctx.currentTime);
    this.masterGain.connect(destination);
    this.noiseBuffer = this.createNoiseBuffer(2.0);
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

  /** Optional hook so AssetPackManager can override procedural loops with studio audio. */
  public registerTrackUrl(trackId: MusicTrackId, url: string): void {
    if (trackId === 'none') return;
    this.externalUrls.set(trackId, url);
    this.decodedCache.delete(trackId);
  }

  public getCurrentTrack(): MusicTrackId {
    return this.currentTrack;
  }

  public setMasterGain(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(clamped, now, 0.04);
  }

  public async setTrack(trackId: MusicTrackId): Promise<void> {
    if (this.disposed) return;
    if (trackId === this.currentTrack && this.activeDeck !== null) return;
    if (trackId === 'none' && this.activeDeck === null) {
      this.currentTrack = 'none';
      return;
    }

    const token = ++this.switchToken;
    this.currentTrack = trackId;

    let nextDeck: ActiveDeck | null = null;
    if (trackId !== 'none') {
      const externalBuffer = await this.loadExternalBuffer(trackId);
      if (this.disposed || token !== this.switchToken) return;

      const deckGain = this.ctx.createGain();
      deckGain.gain.setValueAtTime(0, this.ctx.currentTime);
      deckGain.connect(this.masterGain);

      if (externalBuffer) {
        nextDeck = this.startBufferDeck(trackId, deckGain, externalBuffer);
      } else {
        nextDeck = this.startProceduralDeck(trackId, deckGain);
      }
    }

    const now = this.ctx.currentTime;
    const prevDeck = this.activeDeck;
    this.activeDeck = nextDeck;

    // Equal-power fade curve (64 samples over 1.0s)
    if (prevDeck) {
      const fadeOutCurve = new Float32Array(64);
      const currentVal = prevDeck.gainNode.gain.value;
      for (let i = 0; i < 64; i++) {
        const t = i / 63;
        fadeOutCurve[i] = currentVal * Math.cos(t * Math.PI * 0.5);
      }
      prevDeck.gainNode.gain.cancelScheduledValues(now);
      prevDeck.gainNode.gain.setValueCurveAtTime(fadeOutCurve, now, CROSSFADE_SEC);

      const timerId = window.setTimeout(() => {
        prevDeck.cleanup();
        prevDeck.gainNode.disconnect();
        this.outgoingTimers = this.outgoingTimers.filter((id) => id !== timerId);
      }, (CROSSFADE_SEC + 0.12) * 1000);
      this.outgoingTimers.push(timerId);
    }

    if (nextDeck) {
      const fadeInCurve = new Float32Array(64);
      for (let i = 0; i < 64; i++) {
        const t = i / 63;
        fadeInCurve[i] = Math.sin(t * Math.PI * 0.5);
      }
      nextDeck.gainNode.gain.cancelScheduledValues(now);
      nextDeck.gainNode.gain.setValueCurveAtTime(fadeInCurve, now, CROSSFADE_SEC);
    }
  }

  private async loadExternalBuffer(trackId: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.decodedCache.get(trackId);
    if (cached) return cached;

    const url = this.externalUrls.get(trackId);
    if (!url) return null;

    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buffer = await this.ctx.decodeAudioData(arr);
      this.decodedCache.set(trackId, buffer);
      return buffer;
    } catch {
      // Seamlessly fall back to procedural loop on offline/decode error
      return null;
    }
  }

  private startBufferDeck(
    trackId: MusicTrackId,
    deckGain: GainNode,
    buffer: AudioBuffer,
  ): ActiveDeck {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(deckGain);
    src.start(this.ctx.currentTime);

    return {
      trackId,
      gainNode: deckGain,
      cleanup: () => {
        try {
          src.stop();
        } catch {
          // Already stopped
        }
        src.disconnect();
      },
    };
  }

  private startProceduralDeck(trackId: MusicTrackId, deckGain: GainNode): ActiveDeck {
    const stopCallbacks: Array<() => void> = [];
    const registerStop = (fn: () => void): void => {
      stopCallbacks.push(fn);
    };

    const bpm = this.getTrackBpm(trackId);
    const stepDur = 60 / bpm / 4; // 16th note
    let stepIndex = 0;
    let nextNoteTime = this.ctx.currentTime + 0.04;

    // Continuous ambient beds for specific genres
    if (trackId === 'indian_classical') {
      registerStop(this.startTanpuraDrone(deckGain));
    } else if (trackId === 'lofi') {
      registerStop(this.startVinylCrackle(deckGain));
    }

    const scheduler = (): void => {
      if (this.disposed) return;
      while (nextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
        this.scheduleTrackStep(trackId, deckGain, stepIndex, nextNoteTime, stepDur);
        stepIndex = (stepIndex + 1) % 64;
        nextNoteTime += stepDur;
      }
    };

    scheduler();
    const intervalId = window.setInterval(scheduler, SCHEDULER_INTERVAL_MS);

    return {
      trackId,
      gainNode: deckGain,
      cleanup: () => {
        window.clearInterval(intervalId);
        for (const fn of stopCallbacks) {
          fn();
        }
      },
    };
  }

  private getTrackBpm(trackId: MusicTrackId): number {
    switch (trackId) {
      case 'indian_classical':
        return 78;
      case 'serene':
        return 64;
      case 'country':
        return 104;
      case 'rock':
        return 116;
      case 'edm':
        return 124;
      case 'jazz':
        return 112;
      case 'hip_hop':
        return 88;
      case 'lofi':
        return 72;
      case 'none':
        return 80;
    }
  }

  // ---- Continuous beds ----

  private startTanpuraDrone(dest: AudioNode): () => void {
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);

    const droneGain = this.ctx.createGain();
    droneGain.gain.setValueAtTime(0.11, now);

    // Subtle slow breathing LFO on filter cutoff
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.14, now);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(180, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);

    filter.connect(droneGain);
    droneGain.connect(dest);

    // Sa (C3), Pa (G3), Sa (C2) warm tanpura harmonics
    const freqs = [130.81, 196.0, 65.41, 131.3];
    const oscs = freqs.map((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 2 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(filter);
      osc.start(now);
      return osc;
    });

    return () => {
      try {
        lfo.stop();
        for (const osc of oscs) osc.stop();
      } catch {
        // Ignore already stopped
      }
      lfo.disconnect();
      lfoGain.disconnect();
      filter.disconnect();
      droneGain.disconnect();
    };
  }

  private startVinylCrackle(dest: AudioNode): () => void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3600, this.ctx.currentTime);
    filter.Q.setValueAtTime(0.9, this.ctx.currentTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.018, this.ctx.currentTime);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(this.ctx.currentTime);

    return () => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  // ---- Step scheduler per genre ----

  private scheduleTrackStep(
    trackId: MusicTrackId,
    dest: AudioNode,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    switch (trackId) {
      case 'indian_classical':
        this.stepIndianClassical(dest, step, time, stepDur);
        break;
      case 'serene':
        this.stepSerene(dest, step, time, stepDur);
        break;
      case 'country':
        this.stepCountry(dest, step, time, stepDur);
        break;
      case 'rock':
        this.stepRock(dest, step, time, stepDur);
        break;
      case 'edm':
        this.stepEdm(dest, step, time, stepDur);
        break;
      case 'jazz':
        this.stepJazz(dest, step, time, stepDur);
        break;
      case 'hip_hop':
        this.stepHipHop(dest, step, time, stepDur);
        break;
      case 'lofi':
        this.stepLofi(dest, step, time, stepDur);
        break;
      case 'none':
        break;
    }
  }

  private stepIndianClassical(dest: AudioNode, step: number, time: number, stepDur: number): void {
    // Raag Yaman-flavored pentatonic/lydian motif (C4, D4, E4, F#4, G4, A4, B4, C5)
    const melody: Array<number | null> = [
      60, null, 64, null, 66, null, 67, null,
      69, null, 67, null, 64, null, null, null,
      67, null, 71, null, 72, null, 69, null,
      66, null, 64, null, 62, null, null, null,
    ];
    const note = melody[step % 32];
    if (note !== null) {
      this.playPluck(dest, midiToFreq(note), time, stepDur * 4.5, 0.14, 1650);
    }

    // Soft tabla pulse (Teental-inspired feel)
    const barStep = step % 16;
    if (barStep === 0 || barStep === 4 || barStep === 12) {
      this.playTablaBaya(dest, time, 0.18);
    }
    if (barStep === 2 || barStep === 6 || barStep === 8 || barStep === 10 || barStep === 14) {
      this.playTablaDaya(dest, time, barStep === 8 ? 0.11 : 0.08);
    }
  }

  private stepSerene(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const chords = [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [48, 52, 55, 59], // Cmaj7
      [55, 59, 62, 67], // G6
    ];
    if (step % 16 === 0) {
      const chord = chords[Math.floor(step / 16) % chords.length];
      this.playPadChord(dest, chord.map(midiToFreq), time, stepDur * 17, 0.12, 950);
    }
    // Occasional crystalline harp shimmer
    const bells = [76, 72, 79, 71, 74, 69];
    if (step % 8 === 4) {
      const midi = bells[Math.floor(step / 8) % bells.length];
      this.playSineBell(dest, midiToFreq(midi), time, stepDur * 6, 0.06);
    }
  }

  private stepCountry(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const progression = [
      { bass: 43, arp: [55, 59, 62, 67] }, // G
      { bass: 50, arp: [57, 62, 66, 69] }, // D
      { bass: 40, arp: [52, 55, 59, 64] }, // Em
      { bass: 48, arp: [55, 60, 64, 67] }, // C
    ];
    const bar = progression[Math.floor(step / 16) % progression.length];
    const s = step % 16;

    // Alternating root-fifth bass
    if (s === 0 || s === 8) {
      const freq = midiToFreq(s === 0 ? bar.bass : bar.bass + 7);
      this.playBass(dest, freq, time, stepDur * 3.5, 0.22);
    }
    // Warm fingerpicked triad pattern
    if (s % 2 === 0) {
      const arpIdx = [0, 1, 2, 3, 2, 1, 2, 0][s / 2];
      this.playPluck(dest, midiToFreq(bar.arp[arpIdx]), time, stepDur * 2.8, 0.13, 2200);
    }
    // Soft brush kick/hat
    if (s === 0 || s === 8) {
      this.playKick(dest, time, 0.16, 110);
    }
    if (s === 4 || s === 12) {
      this.playHat(dest, time, 0.06, 0.045);
    }
  }

  private stepRock(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const roots = [40, 40, 43, 45, 40, 40, 47, 45]; // E-E-G-A-E-E-B-A
    const root = roots[Math.floor(step / 8) % roots.length];
    const s = step % 8;

    // Palm-muted power chord riff
    if (s === 0 || s === 2 || s === 3 || s === 5 || s === 6) {
      const accent = s === 0 || s === 3 ? 0.14 : 0.095;
      this.playPowerChord(dest, midiToFreq(root + 12), time, stepDur * 1.4, accent);
      this.playBass(dest, midiToFreq(root), time, stepDur * 1.6, accent * 1.4);
    }
    // Kick / Snare pulse
    if (step % 8 === 0 || step % 8 === 5) {
      this.playKick(dest, time, 0.24, 125);
    }
    if (step % 8 === 4) {
      this.playSnare(dest, time, 0.16);
    }
    if (step % 2 === 0) {
      this.playHat(dest, time, 0.04, 0.035);
    }
  }

  private stepEdm(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const chords = [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [48, 52, 55], // C
      [55, 59, 62], // G
    ];
    const chord = chords[Math.floor(step / 16) % chords.length];
    const s = step % 16;

    // Four-on-the-floor kick
    if (s % 4 === 0) {
      this.playKick(dest, time, 0.28, 135);
    }
    // Offbeat soft hat
    if (s % 4 === 2) {
      this.playHat(dest, time, 0.065, 0.055);
    }
    // Warm pad swell (sidechained feel starting after kick)
    if (s === 0) {
      this.playPadChord(
        dest,
        chord.map((m) => midiToFreq(m - 12)),
        time + stepDur * 0.6,
        stepDur * 15,
        0.1,
        1100,
      );
    }
    // Sparkling 16th-note arpeggio
    const arpNote = chord[step % 3] + (step % 4 === 3 ? 24 : 12);
    this.playPluck(dest, midiToFreq(arpNote), time, stepDur * 0.9, 0.075, 2800);
  }

  private stepJazz(dest: AudioNode, step: number, time: number, stepDur: number): void {
    // Swung delay on off-beats
    const swingOffset = step % 2 === 1 ? stepDur * 0.28 : 0;
    const t = time + swingOffset;

    // ii - V - I - VI in C major
    const bars = [
      { walk: [50, 52, 53, 56], chord: [57, 60, 64, 67] }, // Dm9
      { walk: [55, 53, 52, 50], chord: [59, 62, 65, 69] }, // G13
      { walk: [48, 52, 55, 57], chord: [52, 55, 59, 62] }, // Cmaj9
      { walk: [45, 48, 52, 49], chord: [55, 58, 62, 64] }, // A7alt-ish
    ];
    const bar = bars[Math.floor(step / 16) % bars.length];
    const s = step % 16;

    // Walking bass every beat
    if (s % 4 === 0) {
      const midi = bar.walk[s / 4];
      this.playBass(dest, midiToFreq(midi), t, stepDur * 3.6, 0.24);
    }
    // Swung comping 7th chords
    if (s === 0 || s === 6 || s === 12) {
      this.playRhodesChord(dest, bar.chord.map(midiToFreq), t, stepDur * 4.2, 0.09);
    }
    // Soft ride cymbal swing
    if (s % 4 === 0 || s % 4 === 2 || s % 8 === 7) {
      this.playHat(dest, t, s % 4 === 0 ? 0.045 : 0.03, 0.07);
    }
  }

  private stepHipHop(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const swingOffset = step % 2 === 1 ? stepDur * 0.18 : 0;
    const t = time + swingOffset;
    const s = step % 16;

    const bassPattern = [41, 41, 48, 44]; // F - F - C - Ab
    const root = bassPattern[Math.floor(step / 16) % bassPattern.length];

    if (s === 0 || s === 7 || s === 10) {
      this.playKick(dest, t, 0.28, 105);
      this.playBass(dest, midiToFreq(root - 12), t, stepDur * 3.2, 0.24);
    }
    if (s === 4 || s === 12) {
      this.playRimshot(dest, t, 0.14);
    }
    if (s % 2 === 0) {
      this.playHat(dest, t, s % 4 === 0 ? 0.04 : 0.024, 0.03);
    }
    if (s === 0) {
      const chord = [root + 12, root + 15, root + 19, root + 22];
      this.playRhodesChord(dest, chord.map(midiToFreq), t, stepDur * 8, 0.08);
    }
  }

  private stepLofi(dest: AudioNode, step: number, time: number, stepDur: number): void {
    const swingOffset = step % 2 === 1 ? stepDur * 0.16 : 0;
    const t = time + swingOffset;
    const s = step % 16;

    const chords = [
      [53, 57, 60, 64, 67], // Fmaj9
      [52, 55, 59, 62, 64], // Em7
      [50, 53, 57, 60, 64], // Dm9
      [48, 52, 55, 59, 62], // Cmaj9
    ];
    const chord = chords[Math.floor(step / 16) % chords.length];

    // Dusty Rhodes chords
    if (s === 0 || s === 10) {
      this.playRhodesChord(dest, chord.map(midiToFreq), t, stepDur * 9, s === 0 ? 0.095 : 0.065);
    }
    // Mellow boom-bap groove
    if (s === 0 || s === 6 || s === 9) {
      this.playKick(dest, t, 0.21, 92);
    }
    if (s === 4 || s === 12) {
      this.playRimshot(dest, t, 0.1);
    }
    if (s % 2 === 0) {
      this.playHat(dest, t, 0.022, 0.032);
    }
  }

  // ---- Instrument primitives ----

  private playPadChord(
    dest: AudioNode,
    freqs: number[],
    time: number,
    dur: number,
    vol: number,
    cutoff: number,
  ): void {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol / freqs.length, time + dur * 0.22);
    env.gain.setValueAtTime(vol / freqs.length, time + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(env);
    env.connect(dest);

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    }
  }

  private playRhodesChord(
    dest: AudioNode,
    freqs: number[],
    time: number,
    dur: number,
    vol: number,
  ): void {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol / Math.sqrt(freqs.length), time + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(env);
    env.connect(dest);

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
  }

  private playPluck(
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
    cutoff: number,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(340, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private playPowerChord(
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
  ): void {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, time);
    filter.frequency.exponentialRampToValueAtTime(420, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(dest);

    for (const mult of [1, 1.498]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * mult, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  private playBass(
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private playSineBell(
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private playKick(dest: AudioNode, time: number, vol: number, startFreq: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  private playSnare(dest: AudioNode, time: number, vol: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, time);
    filter.Q.setValueAtTime(1.2, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.14);
  }

  private playRimshot(dest: AudioNode, time: number, vol: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, time);
    osc.frequency.exponentialRampToValueAtTime(210, time + 0.035);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.055);
  }

  private playHat(dest: AudioNode, time: number, vol: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6200, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  private playTablaBaya(dest: AudioNode, time: number, vol: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(76, time + 0.19);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  private playTablaDaya(dest: AudioNode, time: number, vol: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(392, time);
    osc.frequency.exponentialRampToValueAtTime(261.63, time + 0.09);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  public dispose(): void {
    this.disposed = true;
    this.switchToken++;

    for (const timerId of this.outgoingTimers) {
      window.clearTimeout(timerId);
    }
    this.outgoingTimers = [];

    if (this.activeDeck) {
      this.activeDeck.cleanup();
      this.activeDeck.gainNode.disconnect();
      this.activeDeck = null;
    }

    this.masterGain.disconnect();
  }
}
