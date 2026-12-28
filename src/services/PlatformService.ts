import type { PauseReason, PersistedEnvelope, RunSaveData } from '../types/schema';

const STORAGE_KEY = 'hold_the_door_v3';
const MAX_SAVE_BYTES = 2048;

export interface LoadResult {
  envelope: PersistedEnvelope;
  loadWarning: string | null;
}

interface PlatformAdapter {
  readonly isPlayablesEnv: boolean;
  firstFrameReady(): void;
  gameReady(): void;
  loadRaw(): Promise<string>;
  saveRaw(data: string): Promise<void>;
  isAudioEnabled(): boolean;
  onAudioEnabledChange(cb: (enabled: boolean) => void): () => void;
  onPause(cb: () => void): () => void;
  onResume(cb: () => void): () => void;
  sendScore(value: number): Promise<void>;
  toggleLocalAudio?(): boolean;
}

class YouTubePlayablesAdapter implements PlatformAdapter {
  public readonly isPlayablesEnv = true;

  public firstFrameReady(): void {
    try {
      window.ytgame?.game.firstFrameReady();
    } catch {
      // Host bridge can reject early calls in sandboxed previews.
    }
  }

  public gameReady(): void {
    try {
      window.ytgame?.game.gameReady();
    } catch {
      // Ignore host rejection after readiness handshake.
    }
  }

  public async loadRaw(): Promise<string> {
    if (!window.ytgame) {
      return '';
    }
    return window.ytgame.game.loadData();
  }

  public async saveRaw(data: string): Promise<void> {
    if (!window.ytgame) {
      return;
    }
    await window.ytgame.game.saveData(data);
  }

  public isAudioEnabled(): boolean {
    try {
      return window.ytgame?.system.isAudioEnabled() ?? true;
    } catch {
      return true;
    }
  }

  public onAudioEnabledChange(cb: (enabled: boolean) => void): () => void {
    return window.ytgame?.system.onAudioEnabledChange(cb) ?? (() => undefined);
  }

  public onPause(cb: () => void): () => void {
    return window.ytgame?.system.onPause(cb) ?? (() => undefined);
  }

  public onResume(cb: () => void): () => void {
    return window.ytgame?.system.onResume(cb) ?? (() => undefined);
  }

  public async sendScore(value: number): Promise<void> {
    try {
      await window.ytgame?.engagement?.sendScore({ value: Math.max(0, Math.floor(value)) });
    } catch {
      // Score submission is best-effort and must not halt gameplay.
    }
  }
}

class LocalMockAdapter implements PlatformAdapter {
  public readonly isPlayablesEnv = false;
  private memoryFallback = new Map<string, string>();
  private audioEnabled = true;
  private audioListeners = new Set<(enabled: boolean) => void>();

  public firstFrameReady(): void {
    // Local browser no-op.
  }

  public gameReady(): void {
    // Local browser no-op.
  }

  public async loadRaw(): Promise<string> {
    try {
      return window.localStorage.getItem(STORAGE_KEY) ?? this.memoryFallback.get(STORAGE_KEY) ?? '';
    } catch {
      return this.memoryFallback.get(STORAGE_KEY) ?? '';
    }
  }

  public async saveRaw(data: string): Promise<void> {
    try {
      window.localStorage.setItem(STORAGE_KEY, data);
    } catch {
      this.memoryFallback.set(STORAGE_KEY, data);
    }
  }

  public isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  public toggleLocalAudio(): boolean {
    this.audioEnabled = !this.audioEnabled;
    for (const cb of [...this.audioListeners]) {
      cb(this.audioEnabled);
    }
    return this.audioEnabled;
  }

  public onAudioEnabledChange(cb: (enabled: boolean) => void): () => void {
    this.audioListeners.add(cb);
    return () => {
      this.audioListeners.delete(cb);
    };
  }

  public onPause(_cb: () => void): () => void {
    return () => undefined;
  }

  public onResume(_cb: () => void): () => void {
    return () => undefined;
  }

  public async sendScore(_value: number): Promise<void> {
    // Local browser no-op.
  }
}

function createEmptyEnvelope(): PersistedEnvelope {
  return { schemaVersion: 3, activeRun: null, bestScore: 0 };
}

function isValidRunSaveData(raw: unknown): raw is RunSaveData {
  if (typeof raw !== 'object' || raw === null) {
    return false;
  }
  const obj = raw as Record<string, unknown>;
  return (
    obj.schemaVersion === 3 &&
    typeof obj.currentFloor === 'number' &&
    typeof obj.coins === 'number' &&
    typeof obj.bestCoins === 'number' &&
    typeof obj.totalCoinsEarned === 'number' &&
    typeof obj.floorsCleared === 'number' &&
    typeof obj.upgradeSpeed === 'number' &&
    typeof obj.upgradeCarry === 'number' &&
    typeof obj.upgradeTool === 'number' &&
    typeof obj.upgradeShield === 'number' &&
    typeof obj.upgradeWinchRadar === 'number' &&
    typeof obj.currentSuitPlating === 'number' &&
    typeof obj.hasSecondChance === 'boolean' &&
    typeof obj.reviveUsedThisRun === 'boolean' &&
    typeof obj.cleanSweepStreak === 'number' &&
    typeof obj.cleanSweepsTotal === 'number' &&
    typeof obj.totalBankedNpcs === 'number' &&
    typeof obj.offeredBracketTwoOffer === 'boolean' &&
    typeof obj.pendingBracketOffer === 'boolean' &&
    typeof obj.pendingShop === 'boolean'
  );
}

export function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export class PlatformService {
  private readonly adapter: PlatformAdapter;
  private firstFrameSent = false;
  private gameReadySent = false;
  private loadBarrier: Promise<LoadResult> | null = null;
  private cachedEnvelope: PersistedEnvelope = createEmptyEnvelope();
  private lastLoadWarning: string | null = null;
  private pauseReasons = new Set<PauseReason>();
  private audioChangeListeners = new Set<(enabled: boolean) => void>();
  private pauseChangeListeners = new Set<(paused: boolean) => void>();
  private unsubs: Array<() => void> = [];

  constructor() {
    const isYtEnv =
      typeof window !== 'undefined' &&
      typeof window.ytgame !== 'undefined' &&
      Boolean(window.ytgame.IN_PLAYABLES_ENV);
    this.adapter = isYtEnv ? new YouTubePlayablesAdapter() : new LocalMockAdapter();

    this.unsubs.push(
      this.adapter.onAudioEnabledChange((enabled) => {
        for (const cb of [...this.audioChangeListeners]) {
          cb(enabled);
        }
      }),
    );
    this.unsubs.push(
      this.adapter.onPause(() => {
        this.addPauseReason('PLATFORM');
      }),
    );
    this.unsubs.push(
      this.adapter.onResume(() => {
        this.removePauseReason('PLATFORM');
      }),
    );
  }

  public isPlayablesEnv(): boolean {
    return this.adapter.isPlayablesEnv;
  }

  public firstFrameReady(): void {
    if (this.firstFrameSent) {
      return;
    }
    this.firstFrameSent = true;
    this.adapter.firstFrameReady();
  }

  public gameReady(): void {
    if (this.gameReadySent) {
      return;
    }
    this.gameReadySent = true;
    this.adapter.gameReady();
  }

  // YouTube Playables certification requires awaiting loadData() before any saveData().
  public initAndLoad(): Promise<LoadResult> {
    if (this.loadBarrier) {
      return this.loadBarrier;
    }
    this.loadBarrier = this.performLoad();
    return this.loadBarrier;
  }

  public getCachedEnvelope(): PersistedEnvelope {
    return {
      schemaVersion: 3,
      bestScore: this.cachedEnvelope.bestScore,
      activeRun: this.cachedEnvelope.activeRun ? { ...this.cachedEnvelope.activeRun } : null,
    };
  }

  public getLastLoadWarning(): string | null {
    return this.lastLoadWarning;
  }

  public async saveActiveRun(run: RunSaveData): Promise<void> {
    await this.initAndLoad();
    this.cachedEnvelope = {
      schemaVersion: 3,
      activeRun: { ...run },
      bestScore: Math.max(this.cachedEnvelope.bestScore, run.totalCoinsEarned),
    };
    await this.persistEnvelope();
  }

  public async clearActiveRun(finalScore?: number): Promise<void> {
    await this.initAndLoad();
    const nextBest =
      finalScore !== undefined
        ? Math.max(this.cachedEnvelope.bestScore, Math.floor(finalScore))
        : this.cachedEnvelope.bestScore;
    const beatBest = finalScore !== undefined && nextBest > this.cachedEnvelope.bestScore;

    this.cachedEnvelope = {
      schemaVersion: 3,
      activeRun: null,
      bestScore: nextBest,
    };
    await this.persistEnvelope();

    if (beatBest) {
      await this.adapter.sendScore(nextBest);
    }
  }

  public isAudioEnabled(): boolean {
    return this.adapter.isAudioEnabled();
  }

  public canToggleLocalAudio(): boolean {
    return typeof this.adapter.toggleLocalAudio === 'function';
  }

  public toggleLocalAudio(): boolean {
    if (this.adapter.toggleLocalAudio) {
      return this.adapter.toggleLocalAudio();
    }
    return this.adapter.isAudioEnabled();
  }

  public subscribeAudioEnabled(cb: (enabled: boolean) => void): () => void {
    this.audioChangeListeners.add(cb);
    return () => {
      this.audioChangeListeners.delete(cb);
    };
  }

  public isPaused(): boolean {
    return this.pauseReasons.size > 0;
  }

  public hasPauseReason(reason: PauseReason): boolean {
    return this.pauseReasons.has(reason);
  }

  public addPauseReason(reason: PauseReason): void {
    const wasPaused = this.isPaused();
    this.pauseReasons.add(reason);
    if (!wasPaused && this.isPaused()) {
      this.emitPauseState(true);
    }
  }

  public removePauseReason(reason: PauseReason): void {
    const wasPaused = this.isPaused();
    this.pauseReasons.delete(reason);
    if (wasPaused && !this.isPaused()) {
      this.emitPauseState(false);
    }
  }

  public clearPauseReasons(reasons: readonly PauseReason[]): void {
    const wasPaused = this.isPaused();
    for (const r of reasons) {
      this.pauseReasons.delete(r);
    }
    if (wasPaused && !this.isPaused()) {
      this.emitPauseState(false);
    }
  }

  public subscribePauseState(cb: (paused: boolean) => void): () => void {
    this.pauseChangeListeners.add(cb);
    return () => {
      this.pauseChangeListeners.delete(cb);
    };
  }

  public dispose(): void {
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs = [];
  }

  private emitPauseState(paused: boolean): void {
    for (const cb of [...this.pauseChangeListeners]) {
      cb(paused);
    }
  }

  private async performLoad(): Promise<LoadResult> {
    try {
      const raw = await this.adapter.loadRaw();
      if (!raw) {
        this.cachedEnvelope = createEmptyEnvelope();
        this.lastLoadWarning = null;
        return { envelope: this.getCachedEnvelope(), loadWarning: null };
      }

      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Invalid envelope root');
      }
      const env = parsed as Record<string, unknown>;
      if (env.schemaVersion !== 3) {
        throw new Error('Incompatible save schema version');
      }

      const bestScore =
        typeof env.bestScore === 'number' && Number.isFinite(env.bestScore)
          ? Math.max(0, Math.floor(env.bestScore))
          : 0;
      const activeRun =
        env.activeRun === null
          ? null
          : isValidRunSaveData(env.activeRun)
            ? env.activeRun
            : null;

      this.cachedEnvelope = {
        schemaVersion: 3,
        bestScore,
        activeRun,
      };
      this.lastLoadWarning = null;
      return { envelope: this.getCachedEnvelope(), loadWarning: null };
    } catch {
      this.cachedEnvelope = createEmptyEnvelope();
      this.lastLoadWarning = 'Saved data was invalid and has been reset.';
      return { envelope: this.getCachedEnvelope(), loadWarning: this.lastLoadWarning };
    }
  }

  private async persistEnvelope(): Promise<void> {
    const serialized = JSON.stringify(this.cachedEnvelope);
    if (getUtf8ByteLength(serialized) > MAX_SAVE_BYTES) {
      return;
    }
    try {
      await this.adapter.saveRaw(serialized);
    } catch {
      // Persistence errors must not disrupt active gameplay.
    }
  }
}

export const platformService = new PlatformService();
