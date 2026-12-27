export type SpawnPhase = 'PHASE_1_RESCUE' | 'PHASE_2_PUSH_LUCK' | 'PHASE_3_UNKILLABLE_RUSH';

export type FloorState =
  | 'DOOR_OPENING'
  | 'PHASE_1_RESCUE'
  | 'PHASE_2_PUSH_LUCK'
  | 'PHASE_3_UNKILLABLE_RUSH'
  | 'DOOR_CLOSING'
  | 'SHOP_TRANSITION'
  | 'BREACH_CRITICAL'
  | 'VICTORY'
  | 'GAME_OVER';

export type CloseReason = 'PLAYER' | 'REPEL_FORCED';

export type LaneIndex = -1 | 0 | 1;

export type RewardType = 'KNIFE' | 'REVIVE' | 'INFINITY_AMMO';

export type StandardEntityRole = 'NPC_Normal' | 'NPC_Ammo' | 'NPC_Treasure' | 'Monster_Shoot';

export type EntityRole = StandardEntityRole | 'Monster_Unkillable';

export type WeaponBehavior = 'Single_Slow' | 'Spread_3';

export type BuffEffectType =
  | 'NPC_Shield'
  | 'Noise_Suppressor'
  | 'Door_Motor_Boost'
  | 'Second_Chance';

export type BuffDurationType = 'One_Floor' | 'Three_Floors' | 'Full_Run' | 'Consumable';

export type PauseReason = 'PLATFORM' | 'MODAL' | 'USER';

interface BaseEntityConfig {
  id: string;
  displayName: string;
  spawnPhases: SpawnPhase[];
  isDisguised: boolean;
  microTell: string | null;
  microTellDurationMs: number | null;
  revealProgress: number | null;
  baseHp: number;
  coinReward: number;
  ammoReward: number;
  triggerRewardType: 'INFINITY_AMMO' | null;
  unlockFloor: number;
  assetKey: string;
}

export interface StandardEntityConfig extends BaseEntityConfig {
  role: StandardEntityRole;
  moveSpeed: number;
  revealedMoveSpeed?: number;
  enragedMoveSpeed?: number;
}

export interface UnkillableEntityConfig extends BaseEntityConfig {
  role: 'Monster_Unkillable';
}

export type EntityConfig = StandardEntityConfig | UnkillableEntityConfig;

export interface WeaponConfig {
  tierLevel: number;
  name: string;
  projectileBehavior: WeaponBehavior;
  tierMultiplier: number;
  fireRateMs: number;
  noisePerShot: number;
  projectileSpeedPxPerSec: number;
  pelletAnglesDeg: number[];
  pelletDamageRatio: number;
  sfxKey: string;
  shopWarningNote: string | null;
}

export interface BuffConfig {
  id: string;
  effectType: BuffEffectType;
  baseCost: number;
  bracketOfferCost: number | null;
  durationType: BuffDurationType;
  maxStack: number;
}

export interface FloorBracketConfig {
  bracketName: string;
  floorStart: number;
  floorEnd: number;
  allowedEntityIds: string[];
  threatPerSec: number;
  waveIntervalSec: number;
  chaseLeadSec: number;
  disguiseChancePct: number;
  unkillableRushSec: number;
  enemyHpMultiplier: number;
}

export interface KillBountyBand {
  minThreat: number;
  multiplier: number;
}

export interface CorridorGeometryConfig {
  vanishingPointX: number;
  vanishingPointY: number;
  doorThresholdY: number;
  muzzleOriginX: number;
  muzzleOriginY: number;
  vanishingLaneSpacingPx: number;
  nearLaneSpacingPx: number;
  monsterHitboxWidthMult: number;
  npcFriendlyFireHitboxWidthMult: number;
  minFarMonsterHitboxPx: number;
  maxLaneHitboxCoverageRatio: number;
}

export interface EconomyConfig {
  startFloor: number;
  milestoneVictoryFloor: number;
  fullGameVictoryFloor: number;
  maxAmmo: number;
  mercyAmmoThresholdRatio: number;
  mercyAmmoGuaranteeChance: number;
  ammoPackBaseCost: number;
  ammoPackCostStep: number;
  ammoPackAmount: number;
  upgradeCostBase: number;
  upgradeCostLinear: number;
  upgradeCostQuad: number;
  perfectFloorBonusCoins: number;
  abandonedNpcMinProgress: number;
  npcStopSpawnThreatPct: number;
  emptySlamThreatPenaltyStep: number;
  emptySlamMaxStartThreat: number;
  doorOpenDurationMs: number;
  doorCloseBaseMs: number;
  doorMotorReductionPerStackMs: number;
  npcBuzzerRescueMaxDoorRatio: number;
  silencerNoiseMultiplier: number;
  infinityAmmoDurationSec: number;
  knifeFreeStreakThreshold: number;
  reviveCoinCost: number;
  reviveStreakCost: number;
  reviveMaxPerRun: number;
  repelPushbackProgress: number;
  killBountyMultipliers: KillBountyBand[];
  closeCallMonsterProgress: number;
  closeCallBonusCoins: number;
  hairsBreadthUnkillableProgress: number;
  hairsBreadthBonusCoins: number;
  corridorGeometry: CorridorGeometryConfig;
}

export interface ActiveBuffState {
  id: string;
  effectType: BuffEffectType;
  stacks: number;
  floorsRemaining: number | null;
}

export interface RunSaveData {
  schemaVersion: 2;
  currentFloor: number;
  coins: number;
  ammo: number;
  weaponLevel: number;
  activeBuffs: ActiveBuffState[];
  perfectFloorStreak: number;
  emptySlamStreak: number;
  emptySlamCount: number;
  totalRescued: number;
  totalCoinsEarned: number;
  floorsCleared: number;
  ammoPackPurchasesThisRun: number;
  reviveUsedThisRun: boolean;
  offeredBracketIds: string[];
  pendingBracketOfferId: 'KNIFE' | null;
  pendingShop: boolean;
}

export interface PersistedEnvelope {
  schemaVersion: 2;
  activeRun: RunSaveData | null;
  bestScore: number;
}

export interface YtGameSdk {
  IN_PLAYABLES_ENV?: boolean;
  game: {
    firstFrameReady: () => void;
    gameReady: () => void;
    loadData: () => Promise<string>;
    saveData: (data: string) => Promise<void>;
  };
  system: {
    isAudioEnabled: () => boolean;
    onAudioEnabledChange: (callback: (isAudioEnabled: boolean) => void) => () => void;
    onPause: (callback: () => void) => () => void;
    onResume: (callback: () => void) => () => void;
  };
  engagement?: {
    sendScore: (score: { value: number }) => Promise<void>;
  };
}

declare global {
  interface Window {
    ytgame?: YtGameSdk;
  }
}
