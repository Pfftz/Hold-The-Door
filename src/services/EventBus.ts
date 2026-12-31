import type {
  ExtractionState,
  FloorArchetype,
  LiftEdge,
  RunSaveData,
  StageShape,
  TileType,
  TrapType,
  TyrantState,
} from '../types/schema';

export interface HudSnapshot {
  state: ExtractionState;
  floor: number;
  targetVictoryFloor: number;
  archetype: FloorArchetype;
  stageShape: StageShape;
  exitLiftEdge: LiftEdge;
  mimicRevealed: boolean;
  mimicTellRatio: number;
  objectiveHint: string;
  bracketName: string;
  coins: number;
  stackCount: number;
  carryCap: number;
  stackMultiplier: number;
  stackBaseCoins: number;
  suitPlating: number;
  maxSuitPlating: number;
  hasSecondChance: boolean;
  dashCooldownSec: number;
  dashReady: boolean;
  decoyCharges: number;
  maxDecoyCharges: number;
  decoyCooldownSec: number;
  decoyReady: boolean;
  decoyTierName: string;
  toolLevel: number;
  powerOutage: boolean;
  fuseUnlocked: boolean;
  onElevatorPad: boolean;
  nearOpenSecDoor: boolean;
  closeEnabled: boolean;
  doorCloseMs: number;
  bankedNpcsThisFloor: number;
  totalRealNpcsOnFloor: number;
  cleanSweepStreak: number;
  tyrantState: TyrantState;
  tyrantDistTiles: number;
  alarmSpeedMult: number;
  dreadIntensity: number;
  paused: boolean;
}

export interface GameEventMap {
  HUD_SNAPSHOT: HudSnapshot;
  BANNER_MESSAGE: { text: string; tone: 'INFO' | 'WARN' | 'DANGER' | 'REWARD' };
  CLOSE_DOOR_REQUESTED: void;
  SLAM_DOOR_REQUESTED: void;
  DASH_REQUESTED: void;
  DECOY_REQUESTED: void;
  DROP_MIMIC_REQUESTED: void;
  EXIT_LIFT_UNLOCKED: { x: number; z: number; edge: LiftEdge };
  TRAP_TELEGRAPH: { uid: string; type: TrapType; x: number; z: number };
  TRAP_TRIGGERED: {
    uid: string;
    type: TrapType;
    target: 'PLAYER' | 'TYRANT';
    x: number;
    z: number;
    callout: string;
  };
  TRAP_COUNTERED: { uid: string; type: TrapType; x: number; z: number; bonusCoins: number };
  MIMIC_REVEALED: { tellDurationSec: number };
  MIMIC_EXPOSED: { x: number; z: number; bonusCoins: number };
  MIMIC_AMBUSH: void;
  POWER_OUTAGE_TRIGGERED: void;
  SHOP_OPEN_REQUESTED: { save: RunSaveData };
  SHOP_CLOSED_NEXT_FLOOR: void;
  PAUSE_TOGGLE_REQUESTED: void;
  QUIT_TO_MENU_REQUESTED: void;
  NEW_RUN_REQUESTED: { startFloor: number };
  DEV_ACTION: { action: 'ADD_COINS_500' | 'WARP_TO_FUSE' | 'WARP_TO_PAD' };
  WALL_TELEGRAPH_BEAT: { col: number; row: number; beat: 1 | 2; tile: TileType };
  WALL_BREACHED: { col: number; row: number; x: number; z: number; prevTile: TileType };
  SEC_DOOR_SLAMMED: { col: number; row: number };
  DECOY_SPAWNED: { x: number; z: number; durationSec: number };
  DECOY_PING: { x: number; z: number };
  TYRANT_LUNGE_WINDUP: { x: number; z: number };
  STACK_BANKED: { count: number; payout: number; multiplier: number };
  REVIVE_MODAL_REQUESTED: {
    coins: number;
    reviveCoinCost: number;
    cleanSweepStreak: number;
    reviveSweepStreakCost: number;
  };
  REVIVE_MODAL_RESOLVED: { choice: 'COINS' | 'STREAK' | 'DECLINE' };
  RUN_ENDED: {
    result: 'VICTORY' | 'GAME_OVER';
    floorsCleared: number;
    totalBankedNpcs: number;
    cleanSweeps: number;
    coins: number;
    totalCoinsEarned: number;
    toolName: string;
    toolLevel: number;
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
