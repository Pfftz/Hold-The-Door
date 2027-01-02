import { PlatformService, platformService } from './PlatformService';

export type SfxId =
  | 'dash_whoosh'
  | 'decoy_toss'
  | 'decoy_ping'
  | 'wall_crack'
  | 'wall_smash'
  | 'glass_shatter'
  | 'sec_door_slam'
  | 'lunge_roar'
  | 'power_outage'
  | 'fuse_pull'
  | 'stack_bank'
  | 'knock_off'
  | 'door_slide'
  | 'door_slam'
  | 'pickup'
  | 'shield_block'
  | 'breach_repel'
  | 'ui_click'
  | 'trap_creak'
  | 'trap_honk'
  | 'trap_slip'
  | 'trap_boing'
  | 'mimic_giggle'
  | 'mimic_expose'
  | 'exit_lift_unlock';

const UI_PERMITTED_SFX = new Set<SfxId>(['ui_click', 'stack_bank', 'pickup', 'door_slam']);

export class AudioService {
  private readonly platform: PlatformService;
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private hidden = false;
  private footstepTimerSec = 0.6;
  private heartbeatTimerSec = 0.9;

  constructor(platform: PlatformService = platformService) {
    this.platform = platform;

    this.platform.subscribeAudioEnabled((enabled) => {
      if (!enabled) {
        void this.ctx?.suspend();
      } else if (this.unlocked && !this.platform.hasPauseReason('PLATFORM') && !this.hidden) {
        void this.ctx?.resume();
      }
    });

    this.platform.subscribePauseState(() => {
      // Only suspend the AudioContext on PLATFORM pause so Shop/Pause UI clicks stay audible.
      if (this.platform.hasPauseReason('PLATFORM')) {
        void this.ctx?.suspend();
      } else if (this.unlocked && this.platform.isAudioEnabled() && !this.hidden) {
        void this.ctx?.resume();
      }
    });
  }

  public unlockOnGesture(): void {
    if (typeof window === 'undefined' || !this.platform.isAudioEnabled()) {
      return;
    }
    try {
      if (!this.ctx) {
        const AudioCtor = window.AudioContext;
        if (!AudioCtor) {
          return;
        }
        this.ctx = new AudioCtor();
        this.buildNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended' && !this.platform.hasPauseReason('PLATFORM') && !this.hidden) {
        void this.ctx.resume();
      }
      this.unlocked = true;
    } catch {
      this.unlocked = false;
    }
  }

  public handleVisibilityHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      void this.ctx?.suspend();
    } else if (this.unlocked && this.platform.isAudioEnabled() && !this.platform.hasPauseReason('PLATFORM')) {
      void this.ctx?.resume();
    }
  }

  /**
   * Frame-driven spatial dread audio: heavy distance-scaled footsteps + heartbeat.
   */
  public updateSpatialThreat(
    dt: number,
    distTiles: number,
    awake: boolean,
    powerOutage: boolean,
  ): void {
    if (dt <= 0 || this.platform.isPaused() || this.hidden || !this.platform.isAudioEnabled()) {
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    const maxHearDist = awake ? 18 : 11;
    if (distTiles <= maxHearDist) {
      const closeness = Math.max(0.1, Math.min(1, 1 - distTiles / maxHearDist));
      const cadence = awake ? 0.86 - closeness * 0.52 : 1.05 - closeness * 0.35;
      this.footstepTimerSec -= dt;
      if (this.footstepTimerSec <= 0) {
        this.footstepTimerSec = Math.max(0.3, cadence);
        const gain = (powerOutage ? 0.24 : 0.18) * closeness + 0.03;
        this.playTone(ctx, 'triangle', 84, 30, 0.18, gain);
        this.playNoise(ctx, 180, 0.12, gain * 0.45);
      }
    }

    if (distTiles <= 8.5) {
      const dread = Math.max(0, Math.min(1, 1 - distTiles / 8.5));
      const beatInterval = 0.98 - dread * 0.48;
      this.heartbeatTimerSec -= dt;
      if (this.heartbeatTimerSec <= 0) {
        this.heartbeatTimerSec = Math.max(0.42, beatInterval);
        const g = 0.08 + dread * 0.18;
        this.playTone(ctx, 'sine', 68, 36, 0.1, g);
        this.playTone(ctx, 'sine', 58, 32, 0.11, g * 0.72, 0.14);
      }
    }
  }

  public playSfx(id: SfxId): void {
    if (!this.platform.isAudioEnabled() || this.hidden || this.platform.hasPauseReason('PLATFORM')) {
      return;
    }
    if (this.platform.isPaused() && !UI_PERMITTED_SFX.has(id)) {
      return;
    }
    if (!this.ctx) {
      this.unlockOnGesture();
    }
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running' && this.platform.isAudioEnabled()) {
            this.dispatchSfx(ctx, id);
          }
        })
        .catch(() => undefined);
      return;
    }
    this.dispatchSfx(ctx, id);
  }

  private dispatchSfx(ctx: AudioContext, id: SfxId): void {
    switch (id) {
      case 'dash_whoosh':
        this.playNoise(ctx, 900, 0.18, 0.16);
        this.playTone(ctx, 'triangle', 260, 520, 0.16, 0.09);
        break;
      case 'decoy_toss':
        this.playTone(ctx, 'triangle', 340, 620, 0.1, 0.12);
        this.playTone(ctx, 'square', 680, 440, 0.09, 0.08, 0.16);
        break;
      case 'decoy_ping':
        this.playTone(ctx, 'square', 880, 1180, 0.08, 0.11);
        this.playTone(ctx, 'square', 1180, 760, 0.09, 0.09, 0.08);
        break;
      case 'wall_crack':
        this.playNoise(ctx, 640, 0.14, 0.18);
        this.playTone(ctx, 'square', 145, 55, 0.12, 0.15);
        break;
      case 'wall_smash':
        this.playNoise(ctx, 420, 0.36, 0.28);
        this.playTone(ctx, 'sawtooth', 120, 26, 0.34, 0.24);
        break;
      case 'glass_shatter':
        this.playNoise(ctx, 3200, 0.22, 0.22);
        this.playTone(ctx, 'sine', 2100, 920, 0.14, 0.09);
        this.playTone(ctx, 'triangle', 1650, 640, 0.16, 0.08, 0.05);
        break;
      case 'sec_door_slam':
        this.playNoise(ctx, 500, 0.2, 0.24);
        this.playTone(ctx, 'sawtooth', 180, 40, 0.2, 0.22);
        break;
      case 'lunge_roar':
        this.playNoise(ctx, 780, 0.42, 0.2);
        this.playTone(ctx, 'sawtooth', 190, 62, 0.42, 0.2);
        this.playTone(ctx, 'square', 240, 75, 0.34, 0.12, 0.06);
        break;
      case 'power_outage':
        this.playTone(ctx, 'sawtooth', 420, 42, 0.72, 0.18);
        this.playTone(ctx, 'sine', 840, 68, 0.65, 0.1);
        this.playNoise(ctx, 260, 0.25, 0.12);
        break;
      case 'fuse_pull':
        this.playTone(ctx, 'sawtooth', 180, 720, 0.22, 0.16);
        this.playTone(ctx, 'triangle', 660, 990, 0.18, 0.14, 0.14);
        break;
      case 'stack_bank':
        this.playTone(ctx, 'triangle', 523, 784, 0.08, 0.13);
        this.playTone(ctx, 'triangle', 659, 1046, 0.11, 0.13, 0.07);
        this.playTone(ctx, 'triangle', 784, 1318, 0.14, 0.13, 0.14);
        break;
      case 'knock_off':
        this.playNoise(ctx, 480, 0.16, 0.18);
        this.playTone(ctx, 'sawtooth', 320, 90, 0.2, 0.16);
        break;
      case 'door_slide':
        this.playNoise(ctx, 360, 0.24, 0.12);
        this.playTone(ctx, 'sawtooth', 120, 75, 0.22, 0.1);
        break;
      case 'door_slam':
        this.playNoise(ctx, 300, 0.22, 0.22);
        this.playTone(ctx, 'triangle', 140, 38, 0.22, 0.24);
        break;
      case 'pickup':
        this.playTone(ctx, 'triangle', 440, 660, 0.09, 0.12);
        this.playTone(ctx, 'triangle', 660, 880, 0.11, 0.11, 0.07);
        break;
      case 'shield_block':
        this.playTone(ctx, 'sine', 540, 880, 0.14, 0.16);
        this.playTone(ctx, 'triangle', 880, 1200, 0.1, 0.1, 0.04);
        break;
      case 'breach_repel':
        this.playNoise(ctx, 600, 0.28, 0.22);
        this.playTone(ctx, 'sawtooth', 180, 60, 0.28, 0.18);
        break;
      case 'ui_click':
        this.playTone(ctx, 'sine', 640, 480, 0.055, 0.11);
        break;
      case 'trap_creak':
        this.playTone(ctx, 'sawtooth', 165, 72, 0.28, 0.14);
        this.playNoise(ctx, 420, 0.14, 0.08);
        break;
      case 'trap_honk':
        this.playTone(ctx, 'sawtooth', 392, 349, 0.16, 0.18);
        this.playTone(ctx, 'square', 466, 415, 0.16, 0.14, 0.02);
        this.playTone(ctx, 'sawtooth', 392, 311, 0.18, 0.16, 0.14);
        break;
      case 'trap_slip':
        this.playTone(ctx, 'sine', 340, 1480, 0.26, 0.16);
        this.playNoise(ctx, 1800, 0.12, 0.08);
        break;
      case 'trap_boing':
        this.playTone(ctx, 'sine', 210, 520, 0.12, 0.16);
        this.playTone(ctx, 'triangle', 520, 260, 0.12, 0.12, 0.11);
        this.playTone(ctx, 'sine', 260, 440, 0.12, 0.1, 0.21);
        break;
      case 'mimic_giggle':
        this.playTone(ctx, 'triangle', 740, 1080, 0.07, 0.13);
        this.playTone(ctx, 'triangle', 880, 1280, 0.07, 0.13, 0.07);
        this.playTone(ctx, 'triangle', 680, 1180, 0.08, 0.13, 0.14);
        this.playTone(ctx, 'square', 960, 1440, 0.08, 0.1, 0.21);
        break;
      case 'mimic_expose':
        this.playNoise(ctx, 1600, 0.09, 0.16);
        this.playTone(ctx, 'triangle', 587, 880, 0.09, 0.14, 0.03);
        this.playTone(ctx, 'triangle', 880, 1318, 0.14, 0.15, 0.1);
        break;
      case 'exit_lift_unlock':
        this.playNoise(ctx, 480, 0.18, 0.2);
        this.playTone(ctx, 'sawtooth', 110, 55, 0.16, 0.18);
        this.playTone(ctx, 'triangle', 220, 660, 0.34, 0.16, 0.1);
        break;
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): void {
    const length = Math.floor(ctx.sampleRate * 1.0);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private playNoise(ctx: AudioContext, filterHz: number, durationSec: number, peakGain: number): void {
    if (!this.noiseBuffer) {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterHz >= 1500 ? 'highpass' : 'lowpass';
    filter.frequency.setValueAtTime(filterHz, ctx.currentTime);
    const gain = ctx.createGain();
    const start = ctx.currentTime;
    const end = start + durationSec;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + Math.min(0.015, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(start);
    src.stop(end + 0.02);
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
}

export const audioService = new AudioService();
