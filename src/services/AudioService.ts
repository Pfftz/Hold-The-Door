import { PlatformService, platformService } from './PlatformService';

export type SfxId =
  | 'synth_banana'
  | 'synth_slap'
  | 'mimic_tell'
  | 'door_slide'
  | 'door_slam'
  | 'deflect'
  | 'pickup'
  | 'shield_block'
  | 'breach_repel'
  | 'ui_click'
  | 'empty_slam';

export class AudioService {
  private readonly platform: PlatformService;
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private threatMode: 'OFF' | 'WARNING' | 'CRITICAL' = 'OFF';
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private footstepIntervalId: number | null = null;

  constructor(platform: PlatformService = platformService) {
    this.platform = platform;

    this.platform.subscribeAudioEnabled((enabled) => {
      if (!enabled) {
        this.stopThreatLoops();
      } else if (this.unlocked && !this.platform.isPaused()) {
        this.syncThreatLoop(this.threatMode);
      }
    });

    this.platform.subscribePauseState((paused) => {
      if (paused) {
        this.stopThreatLoops();
        void this.ctx?.suspend();
      } else if (this.unlocked && this.platform.isAudioEnabled()) {
        void this.ctx?.resume();
        this.syncThreatLoop(this.threatMode);
      }
    });
  }

  public unlockOnGesture(): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (!this.platform.isAudioEnabled()) {
      return;
    }
    try {
      if (!this.ctx) {
        const AudioCtor = window.AudioContext;
        if (!AudioCtor) {
          return;
        }
        this.ctx = new AudioCtor();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.unlocked = true;
      if (!this.platform.isPaused() && this.threatMode !== 'OFF') {
        this.syncThreatLoop(this.threatMode);
      }
    } catch {
      this.unlocked = false;
    }
  }

  public handleVisibilityHidden(hidden: boolean): void {
    if (hidden) {
      this.stopThreatLoops();
      void this.ctx?.suspend();
    } else if (this.unlocked && this.platform.isAudioEnabled() && !this.platform.isPaused()) {
      void this.ctx?.resume();
      this.syncThreatLoop(this.threatMode);
    }
  }

  public setThreatMode(mode: 'OFF' | 'WARNING' | 'CRITICAL'): void {
    if (this.threatMode === mode) {
      return;
    }
    this.threatMode = mode;
    this.syncThreatLoop(mode);
  }

  public playSfx(id: SfxId): void {
    const ctx = this.getActiveContext();
    if (!ctx) {
      return;
    }

    switch (id) {
      case 'synth_banana':
        this.playTone(ctx, 'triangle', 420, 150, 0.08, 0.14);
        break;
      case 'synth_slap':
        this.playTone(ctx, 'sawtooth', 320, 90, 0.1, 0.16);
        this.playTone(ctx, 'square', 680, 210, 0.05, 0.08);
        break;
      case 'mimic_tell':
        this.playTone(ctx, 'square', 520, 740, 0.09, 0.1);
        this.playTone(ctx, 'square', 780, 460, 0.12, 0.08, 0.09);
        break;
      case 'door_slide':
        this.playTone(ctx, 'sawtooth', 120, 75, 0.18, 0.09);
        break;
      case 'door_slam':
        this.playTone(ctx, 'triangle', 140, 42, 0.22, 0.22);
        break;
      case 'deflect':
        this.playTone(ctx, 'sine', 960, 520, 0.07, 0.11);
        break;
      case 'pickup':
        this.playTone(ctx, 'triangle', 440, 660, 0.09, 0.12);
        this.playTone(ctx, 'triangle', 660, 880, 0.11, 0.11, 0.07);
        break;
      case 'shield_block':
        this.playTone(ctx, 'sine', 540, 820, 0.12, 0.14);
        break;
      case 'breach_repel':
        this.playTone(ctx, 'sawtooth', 180, 60, 0.28, 0.18);
        this.playTone(ctx, 'square', 620, 1100, 0.14, 0.12);
        break;
      case 'empty_slam':
        this.playTone(ctx, 'square', 220, 120, 0.16, 0.11);
        break;
      case 'ui_click':
        this.playTone(ctx, 'sine', 620, 480, 0.045, 0.07);
        break;
    }
  }

  private getActiveContext(): AudioContext | null {
    // Skip node creation completely when muted or paused to save mobile CPU/battery.
    if (!this.unlocked || !this.platform.isAudioEnabled() || this.platform.isPaused()) {
      return null;
    }
    if (!this.ctx || this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0,
  ): void {
    const start = ctx.currentTime + delaySec;
    const end = start + durationSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + Math.min(0.015, durationSec * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private syncThreatLoop(mode: 'OFF' | 'WARNING' | 'CRITICAL'): void {
    this.stopThreatLoops();
    if (mode === 'OFF') {
      return;
    }
    const ctx = this.getActiveContext();
    if (!ctx) {
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = mode === 'CRITICAL' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(mode === 'CRITICAL' ? 68 : 54, ctx.currentTime);
    gain.gain.setValueAtTime(mode === 'CRITICAL' ? 0.045 : 0.025, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    this.humOsc = osc;
    this.humGain = gain;

    if (mode === 'CRITICAL' && typeof window !== 'undefined') {
      this.footstepIntervalId = window.setInterval(() => {
        const activeCtx = this.getActiveContext();
        if (activeCtx) {
          this.playTone(activeCtx, 'triangle', 95, 38, 0.14, 0.12);
        }
      }, 650);
    }
  }

  private stopThreatLoops(): void {
    if (this.humOsc) {
      try {
        this.humOsc.stop();
        this.humOsc.disconnect();
      } catch {
        // Ignore already-stopped oscillator nodes.
      }
      this.humOsc = null;
    }
    if (this.humGain) {
      try {
        this.humGain.disconnect();
      } catch {
        // Ignore disconnected gain nodes.
      }
      this.humGain = null;
    }
    if (this.footstepIntervalId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.footstepIntervalId);
      this.footstepIntervalId = null;
    }
  }
}

export const audioService = new AudioService();
