import type { MusicTrackId } from '../types/contracts';
import { MusicPlayer } from './MusicPlayer';
import { SfxSynthesizer } from './SfxSynthesizer';

/**
 * Top-level audio facade managing the Web Audio context, SFX gating,
 * procedural/file-backed music engine, and tab visibility suspend/resume.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private sfx: SfxSynthesizer | null = null;
  private music: MusicPlayer | null = null;

  private sfxEnabled = true;
  private desiredTrack: MusicTrackId = 'none';
  private readonly pendingExternalTracks = new Map<MusicTrackId, string>();
  private disposed = false;

  private readonly onVisibilityChange = (): void => {
    if (!this.ctx || this.disposed) return;
    if (document.hidden) {
      void this.ctx.suspend().catch(() => {});
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  };

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const sfxGain = ctx.createGain();
    sfxGain.gain.setValueAtTime(this.sfxEnabled ? 1 : 0, ctx.currentTime);
    sfxGain.connect(ctx.destination);

    const music = new MusicPlayer(ctx, ctx.destination);
    for (const [trackId, url] of this.pendingExternalTracks) {
      music.registerTrackUrl(trackId, url);
    }

    this.ctx = ctx;
    this.sfxGain = sfxGain;
    this.sfx = new SfxSynthesizer(ctx, sfxGain);
    this.music = music;
    return ctx;
  }

  /** Safe to call on every user gesture; idempotent. */
  public async unlock(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay restriction may keep context suspended until next gesture
      }
    }

    if (this.music && this.desiredTrack !== 'none' && this.music.getCurrentTrack() !== this.desiredTrack) {
      await this.music.setTrack(this.desiredTrack);
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.015);
    }
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public async setMusicTrack(trackId: MusicTrackId): Promise<void> {
    this.desiredTrack = trackId;
    if (!this.music) return;
    await this.music.setTrack(trackId);
  }

  public getCurrentMusicTrack(): MusicTrackId {
    return this.music ? this.music.getCurrentTrack() : this.desiredTrack;
  }

  public registerExternalTrack(trackId: MusicTrackId, url: string): void {
    this.pendingExternalTracks.set(trackId, url);
    if (this.music) {
      this.music.registerTrackUrl(trackId, url);
    }
  }

  // ---- Convenience SFX methods (gated by sfxEnabled) ----

  public playUiClick(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playUiClick();
  }

  public playColumnTick(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playColumnTick();
  }

  public playDiscDrop(rowIndex: number, bounceCount?: number): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playDiscDrop(rowIndex, bounceCount);
  }

  public playP2TurnWhoosh(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playP2TurnWhoosh();
  }

  public playTensionSwell(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playTensionSwell();
  }

  public playDraw(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playDraw();
  }

  public playWinChimeStep(stepIndex: number): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playWinChimeStep(stepIndex);
  }

  public playWinFanfare(): void {
    if (!this.sfxEnabled || !this.sfx) return;
    this.sfx.playWinFanfare();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }

    if (this.music) {
      this.music.dispose();
      this.music = null;
    }

    if (this.sfxGain) {
      this.sfxGain.disconnect();
      this.sfxGain = null;
    }

    this.sfx = null;

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
