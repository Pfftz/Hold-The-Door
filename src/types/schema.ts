export type TileType =
  | 'SOLID_CONCRETE'
  | 'VOID'
  | 'DRYWALL'
  | 'DRYWALL_RUBBLE'
  | 'GLASS_WALL'
  | 'VAULT_DESK'
  | 'SEC_DOOR_OPEN'
  | 'SEC_DOOR_CLOSED'
  | 'FLOOR'
  | 'ELEVATOR_PAD'
  | 'DOOR_GATE'
  | 'HAZARD_FIRE'
  | 'HAZARD_STEAM';

export type StageShape =
  | 'RECT'
  | 'L_SHAPE'
  | 'ZIGZAG'
  | 'H_WINGS'
  | 'U_COURTYARD';

export type LiftEdge = 'N' | 'S' | 'E' | 'W';

export interface LiftSpec {
  edge: LiftEdge;
  spawn: Vec2;
  padTiles: GridCell[];
  doorGateTiles: GridCell[];
  lobbyAnchor: GridCell;
}

export type TrapType =
  | 'TRAP_LOOSE_TILE'
  | 'TRAP_CLOWN_MAT'
  | 'TRAP_SOAP_SLIDE'
  | 'TRAP_FAKE_VIP';

export interface FloorTrapSpawn {
  uid: string;
  type: TrapType;
  col: number;
  row: number;
  x: number;
  z: number;
  state: 'ARMED' | 'TELEGRAPH' | 'TRIGGERED' | 'DISABLED';
  telegraphRemainingSec: number;
  cooldownSec: number;
}

export type FloorArchetype =
  | 'CUBICLE_MAZE'
  | 'CENTRAL_ATRIUM'
  | 'VAULT_WINGS'
  | 'QUARANTINE_LAB';

export type WalkActor = 'PLAYER' | 'TYRANT';

export type ExtractionState =
  | 'ELEVATOR_ARRIVING'
  | 'EXPLORING_LOCKED'
  | 'EXTRACTION_UNLOCKED'
  | 'DOOR_CLOSING'
  | 'SHOP_TRANSITION'
  | 'BREACH_CRITICAL'
  | 'VICTORY'
  | 'GAME_OVER';

export type TyrantState =
  | 'PATROL_GUARD'
  | 'INVESTIGATE_DECOY'
  | 'PURSUING'
  | 'LUNGE_WINDUP'
  | 'LUNGING'
  | 'WALL_TELEGRAPH'
  | 'SWIPE_RECOVERY'
  | 'STAGGERED';

export type RewardType = 'REVIVE' | 'SECOND_CHANCE' | 'BONUS_COINS';

export type PauseReason = 'PLATFORM' | 'MODAL' | 'USER';

export type UpgradeId =
  | 'UPG_SPEED'
  | 'UPG_CARRY'
  | 'UPG_TOOL'
  | 'UPG_SHIELD'
  | 'UPG_WINCH_RADAR';

export type NpcRole = 'NPC_Normal' | 'NPC_Golden' | 'NPC_Mimic';

export interface Vec2 {
  x: number;
  z: number;
}

export interface GridCell {
  col: number;
  row: number;
}

export interface NpcEntityConfig {
  id: string;
  displayName: string;
  role: NpcRole;
  coinReward: number;
  stackWeight: number;
  isGolden: boolean;
  isMimic: boolean;
  mimicTellDelaySec: number | null;
  mimicTellDurationSec: number | null;
  unlockFloor: number;
  colorHex: string;
}

export interface TyrantEntityConfig {
  id: string;
  displayName: string;
  role: 'Monster_Tyrant';
  baseSpeedTilesPerSec: number;
  alarmMaxSpeedMult: number;
  alarmRampDurationSec: number;
  wallTelegraphSec: number;
  glassTelegraphSec: number;
  deskTelegraphSec: number;
  secDoorTelegraphSec: number;
  shortcutSavingsTiles: number;
  lungeWindupSec: number;
  lungeDurationSec: number;
  lungeSpeedMult: number;
  lungeCooldownSec: number;
  lungeMinDistTiles: number;
  lungeMaxDistTiles: number;
  sightRangeLitTiles: number;
  sightRangeDarkTiles: number;
  swipeRangeTiles: number;
  swipeRecoverySec: number;
  unlockFloor: number;
  colorHex: string;
  eyeGlowHex: string;
}

export type EntityConfig = NpcEntityConfig | TyrantEntityConfig;

export interface ToolConfig {
  tierLevel: number;
  id: string;
  name: string;
  baseCharges: number;
  baseLureDurationSec: number;
  lureDurationStepSec: number;
  baseLureRadiusTiles: number;
  lureRadiusStepTiles: number;
  throwDistanceTiles: number;
  throwCooldownMs: number;
  clearsHazards: boolean;
  detonationBlindSec: number;
  sfxKey: string;
  description: string;
}

export interface UpgradeConfig {
  id: UpgradeId;
  displayName: string;
  effectType: string;
  maxLevel: number;
  perLevelBonus: number;
  unit: string;
  summary: string;
}

export interface FloorBracketConfig {
  bracketId: string;
  bracketName: string;
  floorStart: number;
  floorEnd: number;
  gridSize: number;
  roomCountMin: number;
  roomCountMax: number;
  normalNpcCount: number;
  goldenNpcCount: number;
  vaultChestCount: number;
  hazardPocketCount: number;
  trapCountMin: number;
  trapCountMax: number;
  mimicChancePct: number;
  tyrantSpeedMult: number;
  drywallBreakRatio: number;
  allowedEntityIds: string[];
}

export interface EconomyConfig {
  startFloor: number;
  phaseAVictoryFloor: number;
  fullGameVictoryFloor: number;
  maxSaveBytes: number;
  baseMoveSpeedTilesPerSec: number;
  playerRadiusTiles: number;
  npcPickupRadiusTiles: number;
  fusePullRadiusTiles: number;
  fusePullDurationSec: number;
  baseCarryCap: number;
  stackMultipliers: number[];
  carrySpeedPenaltyPerNpc: number;
  maxCarrySpeedPenalty: number;
  baseNoiseRadiusTiles: number;
  noiseRadiusPerCarriedNpc: number;
  dashDurationSec: number;
  dashSpeedMult: number;
  dashBaseCooldownSec: number;
  dashCooldownReductionPerSpeedLvSec: number;
  dashMinCooldownSec: number;
  secDoorInteractRadiusTiles: number;
  stalkerDreadRadiusTiles: number;
  upgradeCostBase: number;
  upgradeCostLinear: number;
  upgradeCostQuad: number;
  cleanSweepBonusCoins: number;
  vaultChestCoins: number;
  mimicExposeBonusCoins: number;
  swipeIFramesSec: number;
  swipeAdrenalineBoostMult: number;
  swipeAdrenalineDurationSec: number;
  tyrantTelegraphSec: number;
  offscreenLeadInSec: number;
  elevatorArriveDurationMs: number;
  doorCloseBaseMs: number;
  doorWinchReductionPerLevelMs: number;
  doorCloseMinMs: number;
  secondChanceOfferCost: number;
  secondChanceFreeSweepStreak: number;
  reviveCoinCost: number;
  reviveSweepStreakCost: number;
  reviveMaxPerRun: number;
  joystickDeadzonePx: number;
  joystickMaxRadiusPx: number;
  maxRubblePool: number;
  maxActivePointLights: number;
  crawlerGraceSec: number;
  crawlerSnatchRangeTiles: number;
  crawlerSpeedTilesPerSec: number;
  trapLooseSlowSec: number;
  trapSoapSlideDistTiles: number;
  trapSoapSlideDurationSec: number;
  trapClownNoiseRadiusTiles: number;
  trapFakeVipKnockbackTiles: number;
  trapCounterBonusCoins: number;
}

export interface RunSaveData {
  schemaVersion: 3;
  currentFloor: number;
  coins: number;
  bestCoins: number;
  totalCoinsEarned: number;
  floorsCleared: number;
  upgradeSpeed: number;
  upgradeCarry: number;
  upgradeTool: number;
  upgradeShield: number;
  upgradeWinchRadar: number;
  currentSuitPlating: number;
  hasSecondChance: boolean;
  reviveUsedThisRun: boolean;
  cleanSweepStreak: number;
  cleanSweepsTotal: number;
  totalBankedNpcs: number;
  offeredBracketTwoOffer: boolean;
  pendingBracketOffer: boolean;
  pendingShop: boolean;
}

export interface PersistedEnvelope {
  schemaVersion: 3;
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
