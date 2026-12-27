import type { FloorState, RunSaveData } from '../types/schema';

export interface HudSnapshot {
  state: FloorState;
  floor: number;
  bracketName: string;
  threat: number;
  ammo: number;
  maxAmmo: number;
  infinityAmmoSec: number;
  coins: number;
  weaponLevel: number;
  weaponName: string;
  pelletDamage: number;
  killBountyMult: number;
  shieldStacks: number;
  silencerFloors: number | null;
  motorStacks: number;
  hasKnife: boolean;
  doorCloseMs: number;
  perfectFloorStreak: number;
  emptySlamStreak: number;
  rescuedThisFloor: number;
  totalRescued: number;
  pendingSpawns: number;
  rushSec: number;
  closeEnabled: boolean;
  paused: boolean;
}

export interface GameEventMap {
  HUD_SNAPSHOT: HudSnapshot;
  THREAT_WARNING: { threat: number };
  THREAT_CRITICAL: { threat: number };
  THREAT_MAX: { threat: number };
  BANNER_MESSAGE: { text: string; tone: 'INFO' | 'WARN' | 'DANGER' | 'REWARD' };
  CLOSE_DOOR_REQUESTED: void;
  SHOP_OPEN_REQUESTED: { save: RunSaveData };
  SHOP_CLOSED_NEXT_FLOOR: void;
  PAUSE_TOGGLE_REQUESTED: void;
  QUIT_TO_MENU_REQUESTED: void;
  NEW_RUN_REQUESTED: { startFloor: number };
  DEV_ACTION: { action: 'ADD_COINS_500' | 'SET_AMMO_3' | 'TOGGLE_TELEMETRY' };
  AUDIO_STATE_CHANGED: { enabled: boolean };
  PAUSE_STATE_CHANGED: { paused: boolean };
  REVIVE_MODAL_REQUESTED: {
    coins: number;
    reviveCoinCost: number;
    perfectFloorStreak: number;
    reviveStreakCost: number;
  };
  REVIVE_MODAL_RESOLVED: { choice: 'COINS' | 'STREAK' | 'DECLINE' };
  RUN_ENDED: {
    result: 'VICTORY' | 'GAME_OVER';
    floorsCleared: number;
    totalRescued: number;
    emptySlamCount: number;
    coins: number;
    totalCoinsEarned: number;
    weaponName: string;
    weaponLevel: number;
    bestScore: number;
  };
}

type EventHandler<T> = (payload: T) => void;

export class TypedEventBus<TMap extends object> {
  private listeners = new Map<keyof TMap, Set<EventHandler<unknown>>>();

  public on<K extends keyof TMap>(event: K, handler: EventHandler<TMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = handler as EventHandler<unknown>;
    set.add(wrapped);
    return () => {
      this.off(event, handler);
    };
  }

  public off<K extends keyof TMap>(event: K, handler: EventHandler<TMap[K]>): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    set.delete(handler as EventHandler<unknown>);
  }

  public emit<K extends keyof TMap>(
    event: K,
    ...args: TMap[K] extends void ? [] : [payload: TMap[K]]
  ): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    const payload = args[0];
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}

export const eventBus = new TypedEventBus<GameEventMap>();
