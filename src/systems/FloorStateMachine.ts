import type { GameDataBundle } from '../data';
import type {
  CloseReason,
  EntityConfig,
  FloorBracketConfig,
  FloorState,
  LaneIndex,
  RunSaveData,
} from '../types/schema';
import {
  getEntityBounds,
  intersectSweptSegmentAABB,
  projectEntity,
} from './CorridorProjection';
import { EconomyManager } from './EconomyManager';
import { SpawnDirector, type SpawnedEntitySpec } from './SpawnDirector';
import { ThreatSystem, type ThreatThresholdEvent } from './ThreatSystem';

export type MimicState = 'HIDDEN' | 'TELL' | 'REVEALED' | 'ENRAGED';

export interface ActiveEntity {
  uid: number;
  id: string;
  displayName: string;
  role: EntityConfig['role'];
  isDisguised: boolean;
  mimicState: MimicState;
  tellRemainingMs: number;
  revealProgress: number;
  lane: LaneIndex;
  progress: number;
  effectiveSpeed: number;
  hp: number;
  maxHp: number;
  coinReward: number;
  ammoReward: number;
  triggerRewardType: 'INFINITY_AMMO' | null;
  removed: boolean;
}

export interface ProjectileTraceResult {
  angleRad: number;
  targetX: number;
  targetY: number;
  hitEntityUid: number | null;
  hitOutcome:
    | 'NONE'
    | 'MONSTER_HIT'
    | 'MONSTER_KILL'
    | 'IMMUNE_DEFLECT'
    | 'MIMIC_ENRAGED'
    | 'NPC_SHIELD_ABSORB'
    | 'NPC_FRIENDLY_FIRE';
  coinsAwarded: number;
  damageDealt: number;
}

export interface FireVolleyResult {
  fired: boolean;
  reason?: 'LOCKED' | 'COOLDOWN' | 'NO_AMMO';
  projectiles: ProjectileTraceResult[];
  threatEvents: ThreatThresholdEvent[];
}

export interface FloorTransitionSummary {
  emptySlam: boolean;
  perfectBonus: number;
  closeCallBonus: number;
  hairsBreadthBonus: number;
  rescuedCount: number;
  abandonedCount: number;
  floorBefore: number;
  floorAfter: number;
  openedShop: boolean;
  bracketOfferUnlocked: 'KNIFE' | null;
  bannerText: string | null;
}

export interface FloorMachineCallbacks {
  onThreatEvents?: (events: ThreatThresholdEvent[]) => void;
  onEntityRescued?: (entity: ActiveEntity) => void;
  onEntityLeftBehind?: (entity: ActiveEntity) => void;
  onFloorSettled?: (summary: FloorTransitionSummary) => void;
  onBreachRepelledByKnife?: () => void;
  onRevivePromptNeeded?: () => void;
  onInfinityAmmoTriggered?: (durationSec: number) => void;
  onAutoSave?: (save: RunSaveData) => void;
  onRunEnded?: (result: 'VICTORY' | 'GAME_OVER') => void;
}

export interface FloorMachineOptions {
  startFloor?: number;
  targetVictoryFloor?: number;
  rng?: () => number;
  callbacks?: FloorMachineCallbacks;
}

export const MAX_SIMULATION_DT_SEC = 0.05;
const SHOT_RAY_LENGTH_PX = 1200;

export class FloorStateMachine {
  public readonly data: GameDataBundle;
  public readonly economy: EconomyManager;
  public readonly threat: ThreatSystem;
  public readonly spawnDirector: SpawnDirector;

  private callbacks: FloorMachineCallbacks;
  private targetVictoryFloor: number;
  private state: FloorState = 'DOOR_OPENING';
  private currentFloor: number;
  private stateTimerSec = 0;
  private doorClosureRatio = 0;
  private doorOpenRatio = 0;
  private closeReason: CloseReason = 'PLAYER';
  private corridorMonstersFrozen = false;
  private shotCooldownSec = 0;

  private entities: ActiveEntity[] = [];
  private nextUid = 1;

  private perfectFloorStreak = 0;
  private emptySlamStreak = 0;
  private emptySlamCount = 0;
  private totalRescued = 0;
  private floorsCleared = 0;
  private reviveUsedThisRun = false;
  private offeredBracketIds: string[] = [];
  private pendingBracketOfferId: 'KNIFE' | null = null;
  private pendingShop = false;

  private rescuedRealNpcsOnFloor = 0;
  private unshieldedFriendlyFireCount = 0;
  private hadBreachOnFloor = false;
  private awaitingReviveDecision = false;
  private lastFloorSummary: FloorTransitionSummary = {
    emptySlam: false,
    perfectBonus: 0,
    closeCallBonus: 0,
    hairsBreadthBonus: 0,
    rescuedCount: 0,
    abandonedCount: 0,
    floorBefore: 50,
    floorAfter: 50,
    openedShop: false,
    bracketOfferUnlocked: null,
    bannerText: null,
  };

  constructor(data: GameDataBundle, options: FloorMachineOptions = {}) {
    this.data = data;
    this.economy = new EconomyManager(data);
    this.threat = new ThreatSystem(data.economy);
    this.spawnDirector = new SpawnDirector(data, options.rng);
    this.callbacks = options.callbacks ?? {};
    this.currentFloor = options.startFloor ?? data.economy.startFloor;
    this.targetVictoryFloor = options.targetVictoryFloor ?? data.economy.milestoneVictoryFloor;
  }

  public setCallbacks(callbacks: FloorMachineCallbacks): void {
    this.callbacks = callbacks;
  }

  public startNewRun(startFloor = this.data.economy.startFloor): void {
    this.economy.reset();
    this.currentFloor = startFloor;
    this.perfectFloorStreak = 0;
    this.emptySlamStreak = 0;
    this.emptySlamCount = 0;
    this.totalRescued = 0;
    this.floorsCleared = 0;
    this.reviveUsedThisRun = false;
    this.offeredBracketIds = [];
    this.pendingBracketOfferId = null;
    this.pendingShop = false;
    this.awaitingReviveDecision = false;
    this.startFloor();
  }

  public hydrateFromSave(save: RunSaveData): void {
    this.economy.hydrate(save);
    this.currentFloor = save.currentFloor;
    this.perfectFloorStreak = save.perfectFloorStreak;
    this.emptySlamStreak = save.emptySlamStreak;
    this.emptySlamCount = save.emptySlamCount;
    this.totalRescued = save.totalRescued;
    this.floorsCleared = save.floorsCleared;
    this.reviveUsedThisRun = save.reviveUsedThisRun;
    this.offeredBracketIds = [...save.offeredBracketIds];
    this.pendingBracketOfferId = save.pendingBracketOfferId;
    this.pendingShop = save.pendingShop;
    this.awaitingReviveDecision = false;

    if (save.pendingShop) {
      this.entities = [];
      this.spawnDirector.reset();
      this.threat.reset(0);
      this.state = 'SHOP_TRANSITION';
      this.doorClosureRatio = 1;
      this.doorOpenRatio = 0;
    } else {
      this.startFloor();
    }
  }

  public buildSaveData(pendingShop = this.pendingShop): RunSaveData {
    return {
      schemaVersion: 2,
      currentFloor: this.currentFloor,
      coins: this.economy.getCoins(),
      ammo: this.economy.getAmmo(),
      weaponLevel: this.economy.getWeaponLevel(),
      activeBuffs: this.economy.getActiveBuffs(),
      perfectFloorStreak: this.perfectFloorStreak,
      emptySlamStreak: this.emptySlamStreak,
      emptySlamCount: this.emptySlamCount,
      totalRescued: this.totalRescued,
      totalCoinsEarned: this.economy.getTotalCoinsEarned(),
      floorsCleared: this.floorsCleared,
      ammoPackPurchasesThisRun: this.economy.getAmmoPackPurchasesThisRun(),
      reviveUsedThisRun: this.reviveUsedThisRun,
      offeredBracketIds: [...this.offeredBracketIds],
      pendingBracketOfferId: this.pendingBracketOfferId,
      pendingShop,
    };
  }

  public getState(): FloorState {
    return this.state;
  }

  public getCurrentFloor(): number {
    return this.currentFloor;
  }

  public getThreat(): number {
    return this.threat.getValue();
  }

  public getDoorOpenRatio(): number {
    return this.doorOpenRatio;
  }

  public getDoorClosureRatio(): number {
    return this.doorClosureRatio;
  }

  public getEntities(): ActiveEntity[] {
    return this.entities;
  }

  public getPerfectFloorStreak(): number {
    return this.perfectFloorStreak;
  }

  public getEmptySlamStreak(): number {
    return this.emptySlamStreak;
  }

  public getEmptySlamCount(): number {
    return this.emptySlamCount;
  }

  public getTotalRescued(): number {
    return this.totalRescued;
  }

  public getFloorsCleared(): number {
    return this.floorsCleared;
  }

  public getRescuedRealNpcsOnFloor(): number {
    return this.rescuedRealNpcsOnFloor;
  }

  public getUnshieldedFriendlyFireCount(): number {
    return this.unshieldedFriendlyFireCount;
  }

  public getPendingBracketOfferId(): 'KNIFE' | null {
    return this.pendingBracketOfferId;
  }

  public clearPendingBracketOffer(): void {
    this.pendingBracketOfferId = null;
  }

  public isReviveAvailable(): boolean {
    if (this.reviveUsedThisRun) {
      return false;
    }
    return (
      this.economy.getCoins() >= this.data.economy.reviveCoinCost ||
      this.perfectFloorStreak >= this.data.economy.reviveStreakCost
    );
  }

  public isAwaitingReviveDecision(): boolean {
    return this.awaitingReviveDecision;
  }

  public getCloseReason(): CloseReason {
    return this.closeReason;
  }

  public getLastFloorSummary(): FloorTransitionSummary {
    return { ...this.lastFloorSummary };
  }

  public getBracketForFloor(floor = this.currentFloor): FloorBracketConfig {
    for (const bracket of this.data.floorPacing) {
      if (floor <= bracket.floorStart && floor >= bracket.floorEnd) {
        return bracket;
      }
    }
    const last = this.data.floorPacing[this.data.floorPacing.length - 1];
    if (!last) {
      throw new Error('floor_pacing.json must define at least one bracket.');
    }
    return last;
  }

  public startFloor(): void {
    const startThreat = Math.min(
      this.data.economy.emptySlamMaxStartThreat,
      this.emptySlamStreak * this.data.economy.emptySlamThreatPenaltyStep,
    );
    this.state = 'DOOR_OPENING';
    this.stateTimerSec = 0;
    this.doorOpenRatio = 0;
    this.doorClosureRatio = 1;
    this.closeReason = 'PLAYER';
    this.corridorMonstersFrozen = false;
    this.shotCooldownSec = 0;
    this.pendingShop = false;
    this.awaitingReviveDecision = false;
    this.rescuedRealNpcsOnFloor = 0;
    this.unshieldedFriendlyFireCount = 0;
    this.hadBreachOnFloor = false;
    this.entities = [];
    this.spawnDirector.reset();
    this.threat.reset(startThreat);
  }

  public requestCloseDoor(): boolean {
    if (
      this.state !== 'PHASE_1_RESCUE' &&
      this.state !== 'PHASE_2_PUSH_LUCK' &&
      this.state !== 'PHASE_3_UNKILLABLE_RUSH'
    ) {
      return false;
    }
    this.enterDoorClosing('PLAYER');
    return true;
  }

  public startNextFloorFromShop(): void {
    if (this.state !== 'SHOP_TRANSITION') {
      return;
    }
    this.pendingShop = false;
    this.startFloor();
    this.callbacks.onAutoSave?.(this.buildSaveData(false));
  }

  public resolveReviveDecision(choice: 'COINS' | 'STREAK' | 'DECLINE'): void {
    if (this.state !== 'BREACH_CRITICAL' || !this.awaitingReviveDecision) {
      return;
    }
    this.awaitingReviveDecision = false;

    if (choice === 'COINS' && !this.reviveUsedThisRun) {
      if (this.economy.spendCoins(this.data.economy.reviveCoinCost)) {
        this.reviveUsedThisRun = true;
        this.applyRepelAndForceClose();
        return;
      }
    }

    if (choice === 'STREAK' && !this.reviveUsedThisRun) {
      if (this.perfectFloorStreak >= this.data.economy.reviveStreakCost) {
        this.reviveUsedThisRun = true;
        this.perfectFloorStreak = 0;
        this.applyRepelAndForceClose();
        return;
      }
    }

    this.state = 'GAME_OVER';
    this.callbacks.onRunEnded?.('GAME_OVER');
  }

  public fireAtLane(lane: LaneIndex): FireVolleyResult {
    const geo = this.data.economy.corridorGeometry;
    const target = projectEntity(lane, 0.55, geo);
    const angleRad = Math.atan2(target.y - geo.muzzleOriginY, target.x - geo.muzzleOriginX);
    return this.fireAtAngle(angleRad);
  }

  public fireAtAngle(aimAngleRad: number): FireVolleyResult {
    if (
      this.state !== 'PHASE_1_RESCUE' &&
      this.state !== 'PHASE_2_PUSH_LUCK' &&
      this.state !== 'PHASE_3_UNKILLABLE_RUSH'
    ) {
      return { fired: false, reason: 'LOCKED', projectiles: [], threatEvents: [] };
    }
    if (this.shotCooldownSec > 0) {
      return { fired: false, reason: 'COOLDOWN', projectiles: [], threatEvents: [] };
    }
    if (!this.economy.consumeShotAmmo()) {
      return { fired: false, reason: 'NO_AMMO', projectiles: [], threatEvents: [] };
    }

    const weapon = this.economy.getWeaponTier();
    this.shotCooldownSec = weapon.fireRateMs / 1000;

    const threatEvents = this.threat.addShotNoise(
      weapon.noisePerShot,
      this.economy.hasSilencer(),
    );
    this.handleThreatEvents(threatEvents);

    const pelletDamage = this.economy.getPelletDamage();
    const anglesDeg = this.orderAnglesCenterFirst(weapon.pelletAnglesDeg);
    const shieldConsumedThisVolley = new Set<number>();
    const projectiles: ProjectileTraceResult[] = [];

    for (const offsetDeg of anglesDeg) {
      const pelletAngleRad = aimAngleRad + (offsetDeg * Math.PI) / 180;
      const trace = this.resolveSinglePellet(
        pelletAngleRad,
        pelletDamage,
        shieldConsumedThisVolley,
      );
      projectiles.push(trace);
    }

    this.entities = this.entities.filter((e) => !e.removed);

    return { fired: true, projectiles, threatEvents };
  }

  public update(rawDeltaSec: number): void {
    if (rawDeltaSec <= 0 || this.awaitingReviveDecision) {
      return;
    }

    let remaining = rawDeltaSec;
    while (remaining > 0) {
      const dt = Math.min(remaining, MAX_SIMULATION_DT_SEC);
      remaining -= dt;
      this.stepSimulation(dt);
      if (this.awaitingReviveDecision) {
        break;
      }
    }
  }

  public setEmptySlamStreakForTest(streak: number): void {
    this.emptySlamStreak = Math.max(0, streak);
  }

  public clearOtherEntitiesForTest(keepUid: number): void {
    this.entities = this.entities.filter((e) => e.uid === keepUid);
  }

  public spawnEntityByIdForTest(
    entityId: string,
    lane: LaneIndex,
    progress = 0,
  ): ActiveEntity | null {
    const bracket = this.getBracketForFloor();
    const entity = this.createEntity(entityId, lane, bracket);
    if (!entity) {
      return null;
    }
    entity.progress = progress;
    this.entities.push(entity);
    return entity;
  }

  private stepSimulation(dt: number): void {
    this.economy.tickTimers(dt);
    if (this.shotCooldownSec > 0) {
      this.shotCooldownSec = Math.max(0, this.shotCooldownSec - dt);
    }

    if (this.state === 'DOOR_OPENING') {
      const openSec = this.data.economy.doorOpenDurationMs / 1000;
      this.stateTimerSec += dt;
      this.doorOpenRatio = Math.min(1, this.stateTimerSec / openSec);
      this.doorClosureRatio = 1 - this.doorOpenRatio;
      if (this.stateTimerSec >= openSec) {
        this.doorOpenRatio = 1;
        this.doorClosureRatio = 0;
        this.enterPhase1Rescue();
      }
      return;
    }

    if (
      this.state === 'PHASE_1_RESCUE' ||
      this.state === 'PHASE_2_PUSH_LUCK' ||
      this.state === 'PHASE_3_UNKILLABLE_RUSH'
    ) {
      const bracket = this.getBracketForFloor();
      if (this.state !== 'PHASE_3_UNKILLABLE_RUSH') {
        const events = this.threat.addPassive(bracket.threatPerSec, dt);
        this.handleThreatEvents(events);
      }

      if (this.state === 'PHASE_1_RESCUE' || this.state === 'PHASE_2_PUSH_LUCK') {
        const activeNpcLanes = this.entities
          .filter((e) => !e.removed && !e.isDisguised && e.role.startsWith('NPC_'))
          .map((e) => e.lane);
        const released = this.spawnDirector.update(
          dt,
          bracket,
          this.state,
          this.threat.getValue(),
          this.economy.getAmmo(),
          activeNpcLanes,
        );
        this.spawnSpecs(released, bracket);
      }

      this.advanceEntities(dt, false);

      if (this.state === 'PHASE_1_RESCUE') {
        const waveCleared =
          this.entities.length === 0 && this.spawnDirector.getPendingSpawns().length === 0;
        if (this.threat.getValue() > 35 || waveCleared) {
          this.state = 'PHASE_2_PUSH_LUCK';
        }
      }
      return;
    }

    if (this.state === 'DOOR_CLOSING') {
      const closeSec = this.economy.getEffectiveDoorCloseMs() / 1000;
      this.doorClosureRatio = Math.min(1, this.doorClosureRatio + dt / closeSec);
      this.doorOpenRatio = 1 - this.doorClosureRatio;

      if (!this.corridorMonstersFrozen) {
        this.advanceEntities(dt, true);
        if ((this.state as FloorState) !== 'DOOR_CLOSING') {
          return;
        }
      }

      if (this.doorClosureRatio >= 1) {
        this.doorClosureRatio = 1;
        this.doorOpenRatio = 0;
        this.settleFloor();
      }
    }
  }

  private enterPhase1Rescue(): void {
    this.state = 'PHASE_1_RESCUE';
    const bracket = this.getBracketForFloor();
    // Always spawn initial rescue wave before evaluating residual Threat > 35.
    const initialWave = this.spawnDirector.spawnInitialWave(
      bracket,
      'PHASE_1_RESCUE',
      this.economy.getAmmo(),
    );
    this.spawnSpecs(initialWave, bracket);
  }

  private enterDoorClosing(reason: CloseReason): void {
    this.state = 'DOOR_CLOSING';
    this.closeReason = reason;
    this.doorClosureRatio = 0;
    this.doorOpenRatio = 1;
    this.spawnDirector.flushPendingSpawns();
  }

  private handleThreatEvents(events: ThreatThresholdEvent[]): void {
    if (events.length === 0) {
      return;
    }
    this.callbacks.onThreatEvents?.(events);

    if (
      events.includes('THREAT_MAX') &&
      this.state !== 'DOOR_CLOSING' &&
      this.state !== 'BREACH_CRITICAL' &&
      this.state !== 'PHASE_3_UNKILLABLE_RUSH'
    ) {
      this.enterPhase3Rush();
    }
  }

  private enterPhase3Rush(): void {
    this.state = 'PHASE_3_UNKILLABLE_RUSH';
    this.spawnDirector.flushPendingSpawns();
    const bracket = this.getBracketForFloor();
    const stalker = this.createEntity('MON_UNK_01', 0, bracket);
    if (stalker) {
      this.entities.push(stalker);
    }
  }

  private advanceEntities(dt: number, isClosing: boolean): void {
    let breached = false;

    for (const entity of this.entities) {
      if (entity.removed) {
        continue;
      }

      if (entity.isDisguised && entity.mimicState === 'TELL') {
        entity.tellRemainingMs -= dt * 1000;
        if (entity.tellRemainingMs <= 0) {
          entity.mimicState = 'REVEALED';
          entity.tellRemainingMs = 0;
          const config = this.data.entities.find((e) => e.id === entity.id);
          if (config && config.role !== 'Monster_Unkillable') {
            entity.effectiveSpeed = config.revealedMoveSpeed ?? config.moveSpeed;
          }
        }
        continue;
      }

      entity.progress += entity.effectiveSpeed * dt;

      if (
        entity.isDisguised &&
        entity.mimicState === 'HIDDEN' &&
        entity.progress >= entity.revealProgress
      ) {
        entity.progress = entity.revealProgress;
        entity.mimicState = 'TELL';
        continue;
      }

      if (entity.progress >= 1) {
        if (this.isRealNpc(entity)) {
          const canRescue =
            !isClosing || this.doorClosureRatio < this.data.economy.npcBuzzerRescueMaxDoorRatio;
          if (canRescue) {
            this.rescueNpc(entity);
          } else {
            entity.progress = 0.99;
          }
        } else if (!breached) {
          breached = true;
        }
      }
    }

    this.entities = this.entities.filter((e) => !e.removed);

    if (breached) {
      this.triggerBreachCritical();
    }
  }

  private rescueNpc(entity: ActiveEntity): void {
    entity.removed = true;
    this.rescuedRealNpcsOnFloor += 1;
    this.totalRescued += 1;
    this.economy.addCoins(entity.coinReward);
    if (entity.ammoReward > 0) {
      this.economy.addAmmo(entity.ammoReward);
    }
    if (entity.triggerRewardType === 'INFINITY_AMMO') {
      const duration = this.data.economy.infinityAmmoDurationSec;
      this.economy.activateInfinityAmmo(duration);
      this.callbacks.onInfinityAmmoTriggered?.(duration);
    }
    this.callbacks.onEntityRescued?.(entity);
  }

  private triggerBreachCritical(): void {
    if (this.state === 'BREACH_CRITICAL' || this.state === 'VICTORY' || this.state === 'GAME_OVER') {
      return;
    }

    this.state = 'BREACH_CRITICAL';
    this.hadBreachOnFloor = true;
    this.spawnDirector.flushPendingSpawns();

    if (this.economy.consumeSecondChanceKnife()) {
      this.callbacks.onBreachRepelledByKnife?.();
      this.applyRepelAndForceClose();
      return;
    }

    if (this.isReviveAvailable()) {
      this.awaitingReviveDecision = true;
      this.callbacks.onRevivePromptNeeded?.();
      return;
    }

    this.state = 'GAME_OVER';
    this.callbacks.onRunEnded?.('GAME_OVER');
  }

  private applyRepelAndForceClose(): void {
    const pushback = this.data.economy.repelPushbackProgress;
    for (const entity of this.entities) {
      if (!this.isRealNpc(entity)) {
        entity.progress = Math.max(0, entity.progress - pushback);
      }
    }
    this.corridorMonstersFrozen = true;
    this.enterDoorClosing('REPEL_FORCED');
  }

  private settleFloor(): void {
    const eco = this.data.economy;
    const floorBefore = this.currentFloor;
    const prevBracket = this.getBracketForFloor(floorBefore);
    const livingEntities = this.entities.filter((e) => !e.removed);

    const isDeliberateEmptySlam =
      this.rescuedRealNpcsOnFloor === 0 && this.closeReason === 'PLAYER';

    if (isDeliberateEmptySlam) {
      this.entities = [];
      this.spawnDirector.reset();
      this.emptySlamStreak += 1;
      this.emptySlamCount += 1;
      this.perfectFloorStreak = 0;
      const summary: FloorTransitionSummary = {
        emptySlam: true,
        perfectBonus: 0,
        closeCallBonus: 0,
        hairsBreadthBonus: 0,
        rescuedCount: 0,
        abandonedCount: 0,
        floorBefore,
        floorAfter: floorBefore,
        openedShop: false,
        bracketOfferUnlocked: null,
        bannerText: 'EMPTY SLAM: SHOP LOCKED - RESCUE 1+ NPC',
      };
      this.lastFloorSummary = summary;
      this.pendingShop = false;
      this.callbacks.onFloorSettled?.(summary);
      this.callbacks.onAutoSave?.(this.buildSaveData(false));
      this.startFloor();
      return;
    }

    if (this.rescuedRealNpcsOnFloor >= 1) {
      this.emptySlamStreak = 0;
    }

    let abandonedCount = 0;
    for (const entity of livingEntities) {
      if (this.isRealNpc(entity) && entity.progress >= eco.abandonedNpcMinProgress) {
        abandonedCount += 1;
        this.callbacks.onEntityLeftBehind?.(entity);
      }
    }

    let closeCallBonus = 0;
    let hairsBreadthBonus = 0;
    if (this.closeReason === 'PLAYER' && !this.hadBreachOnFloor) {
      const stalkerClose = livingEntities.some(
        (e) => e.role === 'Monster_Unkillable' && e.progress >= eco.hairsBreadthUnkillableProgress,
      );
      if (stalkerClose) {
        hairsBreadthBonus = eco.hairsBreadthBonusCoins;
        this.economy.addCoins(hairsBreadthBonus);
      } else {
        const anyMonsterClose = livingEntities.some(
          (e) => !this.isRealNpc(e) && e.progress >= eco.closeCallMonsterProgress,
        );
        if (anyMonsterClose) {
          closeCallBonus = eco.closeCallBonusCoins;
          this.economy.addCoins(closeCallBonus);
        }
      }
    }

    let perfectBonus = 0;
    const isPerfectFloor =
      this.rescuedRealNpcsOnFloor >= 1 &&
      this.unshieldedFriendlyFireCount === 0 &&
      !this.hadBreachOnFloor &&
      abandonedCount === 0;

    if (isPerfectFloor) {
      perfectBonus = eco.perfectFloorBonusCoins;
      this.perfectFloorStreak += 1;
      this.economy.addCoins(perfectBonus);
    } else {
      this.perfectFloorStreak = 0;
    }

    this.entities = [];
    this.spawnDirector.reset();
    this.currentFloor -= 1;
    this.floorsCleared += 1;
    this.economy.tickFloorBuffs();

    let bracketOfferUnlocked: 'KNIFE' | null = null;
    if (this.currentFloor > this.targetVictoryFloor) {
      const nextBracket = this.getBracketForFloor(this.currentFloor);
      if (
        nextBracket.bracketName !== prevBracket.bracketName &&
        !this.offeredBracketIds.includes(nextBracket.bracketName)
      ) {
        this.offeredBracketIds.push(nextBracket.bracketName);
        this.pendingBracketOfferId = 'KNIFE';
        bracketOfferUnlocked = 'KNIFE';
      }
    }

    const won = this.currentFloor <= this.targetVictoryFloor;
    const summary: FloorTransitionSummary = {
      emptySlam: false,
      perfectBonus,
      closeCallBonus,
      hairsBreadthBonus,
      rescuedCount: this.rescuedRealNpcsOnFloor,
      abandonedCount,
      floorBefore,
      floorAfter: this.currentFloor,
      openedShop: !won,
      bracketOfferUnlocked,
      bannerText: this.buildSettlementBanner(hairsBreadthBonus, closeCallBonus, perfectBonus),
    };
    this.lastFloorSummary = summary;
    this.callbacks.onFloorSettled?.(summary);

    if (won) {
      this.pendingShop = false;
      this.state = 'VICTORY';
      this.callbacks.onRunEnded?.('VICTORY');
      return;
    }

    this.pendingShop = true;
    this.state = 'SHOP_TRANSITION';
    this.callbacks.onAutoSave?.(this.buildSaveData(true));
  }

  private buildSettlementBanner(
    hairsBreadthBonus: number,
    closeCallBonus: number,
    perfectBonus: number,
  ): string | null {
    const parts: string[] = [];
    if (hairsBreadthBonus > 0) {
      parts.push(`HAIR'S BREADTH +${hairsBreadthBonus}c`);
    } else if (closeCallBonus > 0) {
      parts.push(`CLOSE CALL +${closeCallBonus}c`);
    }
    if (perfectBonus > 0) {
      parts.push(`PERFECT FLOOR +${perfectBonus}c`);
    }
    return parts.length > 0 ? parts.join(' | ') : null;
  }

  private resolveSinglePellet(
    angleRad: number,
    damage: number,
    shieldConsumedThisVolley: Set<number>,
  ): ProjectileTraceResult {
    const geo = this.data.economy.corridorGeometry;
    const x0 = geo.muzzleOriginX;
    const y0 = geo.muzzleOriginY;
    const x1 = x0 + Math.cos(angleRad) * SHOT_RAY_LENGTH_PX;
    const y1 = y0 + Math.sin(angleRad) * SHOT_RAY_LENGTH_PX;

    let closestT = Infinity;
    let closestEntity: ActiveEntity | null = null;

    for (const entity of this.entities) {
      if (entity.removed) {
        continue;
      }
      const isMonsterTarget =
        !this.isRealNpc(entity) &&
        !(entity.isDisguised && entity.mimicState === 'HIDDEN');
      const box = getEntityBounds(entity.lane, entity.progress, isMonsterTarget, geo);
      const t = intersectSweptSegmentAABB(x0, y0, x1, y1, box);
      if (t !== null && t < closestT) {
        closestT = t;
        closestEntity = entity;
      }
    }

    if (!closestEntity) {
      return {
        angleRad,
        targetX: x1,
        targetY: y1,
        hitEntityUid: null,
        hitOutcome: 'NONE',
        coinsAwarded: 0,
        damageDealt: 0,
      };
    }

    const hitX = x0 + (x1 - x0) * closestT;
    const hitY = y0 + (y1 - y0) * closestT;

    if (closestEntity.role === 'Monster_Unkillable') {
      return {
        angleRad,
        targetX: hitX,
        targetY: hitY,
        hitEntityUid: closestEntity.uid,
        hitOutcome: 'IMMUNE_DEFLECT',
        coinsAwarded: 0,
        damageDealt: 0,
      };
    }

    if (closestEntity.isDisguised && closestEntity.mimicState === 'HIDDEN') {
      closestEntity.mimicState = 'ENRAGED';
      closestEntity.tellRemainingMs = 0;
      const config = this.data.entities.find((e) => e.id === closestEntity.id);
      if (config && config.role !== 'Monster_Unkillable') {
        closestEntity.effectiveSpeed = config.enragedMoveSpeed ?? 0.26;
      }
      return {
        angleRad,
        targetX: hitX,
        targetY: hitY,
        hitEntityUid: closestEntity.uid,
        hitOutcome: 'MIMIC_ENRAGED',
        coinsAwarded: 0,
        damageDealt: 0,
      };
    }

    if (this.isRealNpc(closestEntity)) {
      if (shieldConsumedThisVolley.has(closestEntity.uid)) {
        return {
          angleRad,
          targetX: hitX,
          targetY: hitY,
          hitEntityUid: closestEntity.uid,
          hitOutcome: 'NPC_SHIELD_ABSORB',
          coinsAwarded: 0,
          damageDealt: 0,
        };
      }
      if (this.economy.consumeShieldStack()) {
        shieldConsumedThisVolley.add(closestEntity.uid);
        return {
          angleRad,
          targetX: hitX,
          targetY: hitY,
          hitEntityUid: closestEntity.uid,
          hitOutcome: 'NPC_SHIELD_ABSORB',
          coinsAwarded: 0,
          damageDealt: 0,
        };
      }
      closestEntity.removed = true;
      this.unshieldedFriendlyFireCount += 1;
      return {
        angleRad,
        targetX: hitX,
        targetY: hitY,
        hitEntityUid: closestEntity.uid,
        hitOutcome: 'NPC_FRIENDLY_FIRE',
        coinsAwarded: 0,
        damageDealt: 0,
      };
    }

    closestEntity.hp -= damage;
    if (closestEntity.hp <= 0) {
      closestEntity.removed = true;
      const mult = this.threat.getKillBountyMultiplier();
      const coins = Math.round(closestEntity.coinReward * mult);
      this.economy.addCoins(coins);
      return {
        angleRad,
        targetX: hitX,
        targetY: hitY,
        hitEntityUid: closestEntity.uid,
        hitOutcome: 'MONSTER_KILL',
        coinsAwarded: coins,
        damageDealt: damage,
      };
    }

    return {
      angleRad,
      targetX: hitX,
      targetY: hitY,
      hitEntityUid: closestEntity.uid,
      hitOutcome: 'MONSTER_HIT',
      coinsAwarded: 0,
      damageDealt: damage,
    };
  }

  private orderAnglesCenterFirst(angles: number[]): number[] {
    return [...angles].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  }

  private isRealNpc(entity: ActiveEntity): boolean {
    return !entity.isDisguised && entity.role.startsWith('NPC_');
  }

  private spawnSpecs(specs: SpawnedEntitySpec[], bracket: FloorBracketConfig): void {
    for (const spec of specs) {
      const created = this.createEntity(spec.entityId, spec.lane, bracket);
      if (created) {
        this.entities.push(created);
      }
    }
  }

  private createEntity(
    entityId: string,
    lane: LaneIndex,
    bracket: FloorBracketConfig,
  ): ActiveEntity | null {
    const config = this.data.entities.find((e) => e.id === entityId);
    if (!config) {
      return null;
    }

    const effectiveSpeed =
      config.role === 'Monster_Unkillable'
        ? 1 / bracket.unkillableRushSec
        : config.moveSpeed;
    const maxHp =
      config.role === 'Monster_Shoot'
        ? Math.round(config.baseHp * bracket.enemyHpMultiplier)
        : 0;

    return {
      uid: this.nextUid++,
      id: config.id,
      displayName: config.displayName,
      role: config.role,
      isDisguised: config.isDisguised,
      mimicState: config.isDisguised ? 'HIDDEN' : 'REVEALED',
      tellRemainingMs: config.microTellDurationMs ?? 0,
      revealProgress: config.revealProgress ?? 0.6,
      lane,
      progress: 0,
      effectiveSpeed,
      hp: maxHp,
      maxHp,
      coinReward: config.coinReward,
      ammoReward: config.ammoReward,
      triggerRewardType: config.triggerRewardType,
      removed: false,
    };
  }
}
