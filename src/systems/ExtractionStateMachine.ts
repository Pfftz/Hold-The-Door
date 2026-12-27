import type { GameDataBundle } from '../data';
import type {
  ExtractionState,
  FloorBracketConfig,
  RunSaveData,
} from '../types/schema';
import { AutoToolSystem, type ToolFiredEvent } from './AutoToolSystem';
import { EconomyManager } from './EconomyManager';
import {
  generateFloorBlueprint,
  type FloorBlueprint,
  type FloorChestSpawn,
  type FloorNpcSpawn,
} from './FloorBlueprintGenerator';
import { isOnTileType, resolveCircleGridMove } from './GridCollisionSystem';
import { ShoulderStackSystem } from './ShoulderStackSystem';
import { TyrantAiSystem } from './TyrantAiSystem';

export interface ExtractionMachineOptions {
  startFloor: number;
  targetVictoryFloor: number;
  runSeed?: number;
}

export interface FloorSettledSummary {
  floorCleared: number;
  cleanSweep: boolean;
  bonusCoins: number;
  repairedPlating: boolean;
}

export interface ExtractionCallbacks {
  onFloorBuilt?: (blueprint: FloorBlueprint) => void;
  onNpcPickedUp?: (npc: FloorNpcSpawn) => void;
  onChestCollected?: (chest: FloorChestSpawn) => void;
  onFusePulled?: () => void;
  onStackBanked?: (count: number, payout: number, multiplier: number) => void;
  onSuitPlatingAbsorbed?: (remainingPlating: number) => void;
  onTopNpcKnockedOff?: (displayName: string) => void;
  onSecondChanceUsed?: () => void;
  onRevivePromptNeeded?: () => void;
  onWallTelegraphBeat?: (col: number, row: number, beat: 1 | 2) => void;
  onWallBreached?: (col: number, row: number, x: number, z: number) => void;
  onToolFired?: (event: ToolFiredEvent) => void;
  onFloorSettled?: (summary: FloorSettledSummary) => void;
  onAutoSave?: (save: RunSaveData) => void;
  onRunEnded?: (result: 'VICTORY' | 'GAME_OVER') => void;
}

export class ExtractionStateMachine {
  public readonly data: GameDataBundle;
  public readonly economy: EconomyManager;
  public readonly stack: ShoulderStackSystem;
  public readonly tyrant: TyrantAiSystem;
  public readonly tool: AutoToolSystem;

  public playerX = 14.5;
  public playerZ = 25.6;
  public playerFacingRad = Math.PI;
  public doorClosureRatio = 0;

  private readonly startFloorDefault: number;
  private readonly targetVictoryFloor: number;
  private runSeed: number;
  private state: ExtractionState = 'ELEVATOR_ARRIVING';
  private currentFloor: number;
  private floorsCleared = 0;
  private cleanSweepStreak = 0;
  private cleanSweepsTotal = 0;
  private totalBankedNpcs = 0;
  private reviveUsedThisRun = false;
  private offeredBracketTwoOffer = false;
  private pendingBracketOffer = false;

  private blueprint!: FloorBlueprint;
  private remainingNpcs: FloorNpcSpawn[] = [];
  private totalRealNpcsOnFloor = 0;
  private bankedNpcsThisFloor = 0;
  private fuseUnlocked = false;
  private stateTimerSec = 0;
  private playerIFramesSec = 0;
  private adrenalineRemainingSec = 0;
  private callbacks: ExtractionCallbacks = {};

  constructor(data: GameDataBundle, options: ExtractionMachineOptions) {
    this.data = data;
    this.startFloorDefault = options.startFloor;
    this.targetVictoryFloor = options.targetVictoryFloor;
    this.runSeed = options.runSeed ?? 1337;
    this.currentFloor = options.startFloor;

    const tyrantCfg = data.entities.find((e) => e.role === 'Monster_Tyrant');
    if (!tyrantCfg || tyrantCfg.role !== 'Monster_Tyrant') {
      throw new Error('entities.json must define MON_TYRANT_01.');
    }

    this.economy = new EconomyManager(data);
    this.stack = new ShoulderStackSystem(data.economy);
    this.tyrant = new TyrantAiSystem(tyrantCfg);
    this.tool = new AutoToolSystem(this.economy);
    this.loadFloor(this.currentFloor);
  }

  public setCallbacks(callbacks: ExtractionCallbacks): void {
    this.callbacks = callbacks;
  }

  public getState(): ExtractionState {
    return this.state;
  }

  public getCurrentFloor(): number {
    return this.currentFloor;
  }

  public getTargetVictoryFloor(): number {
    return this.targetVictoryFloor;
  }

  public getFloorsCleared(): number {
    return this.floorsCleared;
  }

  public getCleanSweepStreak(): number {
    return this.cleanSweepStreak;
  }

  public getCleanSweepsTotal(): number {
    return this.cleanSweepsTotal;
  }

  public getTotalBankedNpcs(): number {
    return this.totalBankedNpcs;
  }

  public getBankedNpcsThisFloor(): number {
    return this.bankedNpcsThisFloor;
  }

  public getTotalRealNpcsOnFloor(): number {
    return this.totalRealNpcsOnFloor;
  }

  public getBlueprint(): FloorBlueprint {
    return this.blueprint;
  }

  public getRemainingNpcs(): readonly FloorNpcSpawn[] {
    return this.remainingNpcs;
  }

  public isFuseUnlocked(): boolean {
    return this.fuseUnlocked;
  }

  public isDoorGateOpen(): boolean {
    return this.state === 'ELEVATOR_ARRIVING' || this.state === 'EXTRACTION_UNLOCKED';
  }

  public isPlayerOnElevatorPad(): boolean {
    return isOnTileType(this.blueprint.grid, this.playerX, this.playerZ, 'ELEVATOR_PAD');
  }

  public canCloseDoor(): boolean {
    return this.state === 'EXTRACTION_UNLOCKED' && this.isPlayerOnElevatorPad();
  }

  public getPlayerIFramesSec(): number {
    return this.playerIFramesSec;
  }

  public getCurrentPlayerMoveSpeed(): number {
    const base = this.economy.getBaseMoveSpeed();
    const drag = this.stack.getSpeedMultiplier();
    const boost =
      this.adrenalineRemainingSec > 0 ? this.data.economy.swipeAdrenalineBoostMult : 1.0;
    return base * drag * boost;
  }

  public getBracketForFloor(floor = this.currentFloor): FloorBracketConfig {
    const match = this.data.floorPacing.find(
      (b) => floor <= b.floorStart && floor >= b.floorEnd,
    );
    const fallback = this.data.floorPacing[0];
    if (!fallback) {
      throw new Error('floor_pacing.json must contain at least one bracket.');
    }
    return match ?? fallback;
  }

  public startNewRun(startFloor = this.startFloorDefault, startingCoins = 0): void {
    this.economy.reset();
    if (startingCoins > 0) {
      this.economy.addCoins(startingCoins);
    }
    this.currentFloor = startFloor;
    this.floorsCleared = 0;
    this.cleanSweepStreak = 0;
    this.cleanSweepsTotal = 0;
    this.totalBankedNpcs = 0;
    this.reviveUsedThisRun = false;
    this.offeredBracketTwoOffer = false;
    this.pendingBracketOffer = false;
    this.runSeed = (this.runSeed + 97) >>> 0;
    this.loadFloor(startFloor);
  }

  public hydrateFromSave(save: RunSaveData): void {
    this.economy.hydrate(save);
    this.currentFloor = save.currentFloor;
    this.floorsCleared = save.floorsCleared;
    this.cleanSweepStreak = save.cleanSweepStreak;
    this.cleanSweepsTotal = save.cleanSweepsTotal;
    this.totalBankedNpcs = save.totalBankedNpcs;
    this.reviveUsedThisRun = save.reviveUsedThisRun;
    this.offeredBracketTwoOffer = save.offeredBracketTwoOffer;
    this.pendingBracketOffer = save.pendingBracketOffer;
    if (save.pendingShop) {
      this.state = 'SHOP_TRANSITION';
      this.doorClosureRatio = 1;
    } else {
      this.loadFloor(this.currentFloor);
    }
  }

  public loadFloor(floorNumber: number): void {
    const bracket = this.getBracketForFloor(floorNumber);
    const npcConfigs = this.data.entities.filter((e) => e.role !== 'Monster_Tyrant');
    this.blueprint = generateFloorBlueprint(
      floorNumber,
      bracket,
      npcConfigs,
      this.data.economy.vaultChestCoins,
      this.runSeed,
    );
    this.remainingNpcs = this.blueprint.npcs.map((n) => ({ ...n }));
    this.totalRealNpcsOnFloor = this.remainingNpcs.filter((n) => !n.isMimic).length;
    this.bankedNpcsThisFloor = 0;
    this.fuseUnlocked = false;
    this.stack.reset();
    this.tool.reset();
    this.playerX = this.blueprint.elevatorSpawn.x;
    this.playerZ = this.blueprint.elevatorSpawn.z;
    this.playerFacingRad = Math.PI;
    this.playerIFramesSec = 0;
    this.adrenalineRemainingSec = 0;
    this.doorClosureRatio = 0;
    this.state = 'ELEVATOR_ARRIVING';
    this.stateTimerSec = this.data.economy.elevatorArriveDurationMs / 1000;
    this.tyrant.spawn(this.blueprint.tyrantSpawn, this.blueprint.patrolWaypoints, bracket);
    this.callbacks.onFloorBuilt?.(this.blueprint);
  }

  public update(rawDt: number, moveInputX: number, moveInputZ: number): void {
    const dt = Math.max(0, Math.min(0.05, rawDt));
    if (
      this.state === 'SHOP_TRANSITION' ||
      this.state === 'BREACH_CRITICAL' ||
      this.state === 'VICTORY' ||
      this.state === 'GAME_OVER'
    ) {
      return;
    }

    if (this.playerIFramesSec > 0) {
      this.playerIFramesSec = Math.max(0, this.playerIFramesSec - dt);
    }
    if (this.adrenalineRemainingSec > 0) {
      this.adrenalineRemainingSec = Math.max(0, this.adrenalineRemainingSec - dt);
    }

    if (this.state === 'ELEVATOR_ARRIVING') {
      this.stateTimerSec -= dt;
      this.doorClosureRatio = Math.max(
        0,
        this.stateTimerSec / Math.max(0.05, this.data.economy.elevatorArriveDurationMs / 1000),
      );
      if (this.stateTimerSec <= 0) {
        this.doorClosureRatio = 0;
      }
      this.movePlayer(dt, moveInputX, moveInputZ);
      if (this.playerZ < this.blueprint.doorGateRow - 0.55) {
        this.state = 'EXPLORING_LOCKED';
        this.doorClosureRatio = 1;
      }
      return;
    }

    if (this.state === 'DOOR_CLOSING') {
      // Threshold is locked against Tyrant swipes immediately on DOOR_CLOSING.
      const closeDurSec = this.economy.getEffectiveDoorCloseMs() / 1000;
      this.doorClosureRatio = Math.min(1, this.doorClosureRatio + dt / Math.max(0.05, closeDurSec));
      if (this.doorClosureRatio >= 1) {
        this.settleFloor();
      }
      return;
    }

    this.movePlayer(dt, moveInputX, moveInputZ);
    this.checkPickups();
    this.checkFusePull();

    if (this.state === 'EXTRACTION_UNLOCKED' && this.isPlayerOnElevatorPad()) {
      this.tryBankStack();
    }

    const noiseRadius = this.stack.getNoiseRadiusTiles();
    const allowSwipe =
      this.state === 'EXPLORING_LOCKED' || this.state === 'EXTRACTION_UNLOCKED';

    this.tyrant.update(
      dt,
      this.blueprint.grid,
      this.blueprint.doorGateRow,
      this.playerX,
      this.playerZ,
      noiseRadius,
      this.fuseUnlocked,
      allowSwipe && this.playerIFramesSec <= 0,
      {
        onTelegraphBeat: (col, row, beat) => this.callbacks.onWallTelegraphBeat?.(col, row, beat),
        onWallBreached: (col, row, x, z) => this.callbacks.onWallBreached?.(col, row, x, z),
        onSwipeHit: () => this.handleTyrantSwipe(),
      },
    );

    const toolEvent = this.tool.update(
      dt,
      this.playerX,
      this.playerZ,
      this.tyrant,
      this.blueprint.grid,
      this.fuseUnlocked || this.tyrant.state === 'PURSUING',
    );
    if (toolEvent) {
      this.callbacks.onToolFired?.(toolEvent);
    }
  }

  public triggerCloseDoor(): boolean {
    if (!this.canCloseDoor()) {
      return false;
    }
    this.tryBankStack();
    this.state = 'DOOR_CLOSING';
    this.doorClosureRatio = 0;
    return true;
  }

  public resolveReviveChoice(choice: 'COINS' | 'STREAK' | 'DECLINE'): void {
    if (this.state !== 'BREACH_CRITICAL') {
      return;
    }

    const eco = this.data.economy;
    const paidCoins = choice === 'COINS' && this.economy.spendCoins(eco.reviveCoinCost);
    const paidStreak =
      choice === 'STREAK' && this.cleanSweepStreak >= eco.reviveSweepStreakCost;

    if (paidCoins || paidStreak) {
      if (paidStreak) {
        this.cleanSweepStreak = Math.max(0, this.cleanSweepStreak - eco.reviveSweepStreakCost);
      }
      this.reviveUsedThisRun = true;
      this.repelTyrantAfterSave();
      this.state = this.fuseUnlocked ? 'EXTRACTION_UNLOCKED' : 'EXPLORING_LOCKED';
      return;
    }

    this.state = 'GAME_OVER';
    this.callbacks.onRunEnded?.('GAME_OVER');
  }

  public startNextFloorFromShop(): void {
    if (this.state !== 'SHOP_TRANSITION') {
      return;
    }
    this.loadFloor(this.currentFloor);
    this.callbacks.onAutoSave?.(this.buildSaveData(false));
  }

  public warpToFuseForQa(): void {
    this.playerX = this.blueprint.fusePos.x;
    this.playerZ = this.blueprint.fusePos.z;
    this.checkFusePull();
  }

  public warpToElevatorPadForQa(): void {
    this.playerX = this.blueprint.elevatorSpawn.x;
    this.playerZ = this.blueprint.elevatorSpawn.z;
    if (this.state === 'EXTRACTION_UNLOCKED') {
      this.tryBankStack();
    }
  }

  public buildSaveData(pendingShop: boolean): RunSaveData {
    const coins = this.economy.getCoins();
    return {
      schemaVersion: 3,
      currentFloor: this.currentFloor,
      coins,
      bestCoins: Math.max(coins, this.economy.getTotalCoinsEarned()),
      totalCoinsEarned: this.economy.getTotalCoinsEarned(),
      floorsCleared: this.floorsCleared,
      upgradeSpeed: this.economy.getUpgradeLevel('UPG_SPEED'),
      upgradeCarry: this.economy.getUpgradeLevel('UPG_CARRY'),
      upgradeTool: this.economy.getUpgradeLevel('UPG_TOOL'),
      upgradeShield: this.economy.getUpgradeLevel('UPG_SHIELD'),
      upgradeWinchRadar: this.economy.getUpgradeLevel('UPG_WINCH_RADAR'),
      currentSuitPlating: this.economy.getCurrentSuitPlating(),
      hasSecondChance: this.economy.getHasSecondChance(),
      reviveUsedThisRun: this.reviveUsedThisRun,
      cleanSweepStreak: this.cleanSweepStreak,
      cleanSweepsTotal: this.cleanSweepsTotal,
      totalBankedNpcs: this.totalBankedNpcs,
      offeredBracketTwoOffer: this.offeredBracketTwoOffer,
      pendingBracketOffer: this.pendingBracketOffer,
      pendingShop,
    };
  }

  public forcePullFuseForTest(): void {
    this.pullFuse();
  }

  public forceSwipeForTest(): void {
    this.handleTyrantSwipe();
  }

  private movePlayer(dt: number, inputX: number, inputZ: number): void {
    const mag = Math.hypot(inputX, inputZ);
    if (mag < 0.001) {
      return;
    }
    const nx = inputX / Math.max(1, mag);
    const nz = inputZ / Math.max(1, mag);
    const speed = this.getCurrentPlayerMoveSpeed();
    this.playerFacingRad = Math.atan2(nx, nz);

    const moved = resolveCircleGridMove(
      this.blueprint.grid,
      this.playerX,
      this.playerZ,
      nx * speed * dt,
      nz * speed * dt,
      this.data.economy.playerRadiusTiles,
      'PLAYER',
      this.isDoorGateOpen(),
    );
    this.playerX = moved.x;
    this.playerZ = moved.z;
  }

  private checkPickups(): void {
    const carryCap = this.economy.getCarryCap();
    const pickupRadius = this.data.economy.npcPickupRadiusTiles;

    if (this.stack.canPickUp(carryCap)) {
      for (let i = this.remainingNpcs.length - 1; i >= 0; i--) {
        const npc = this.remainingNpcs[i];
        if (!npc) continue;
        if (Math.hypot(npc.x - this.playerX, npc.z - this.playerZ) <= pickupRadius) {
          this.remainingNpcs.splice(i, 1);
          this.stack.pushNpc(
            {
              uid: npc.uid,
              entityId: npc.entityId,
              displayName: npc.displayName,
              role: npc.role,
              coinReward: npc.coinReward,
              isGolden: npc.isGolden,
              isMimic: npc.isMimic,
              colorHex: npc.colorHex,
            },
            carryCap,
          );
          this.callbacks.onNpcPickedUp?.(npc);
          if (!this.stack.canPickUp(carryCap)) {
            break;
          }
        }
      }
    }

    for (const chest of this.blueprint.vaultChests) {
      if (chest.collected) continue;
      if (Math.hypot(chest.x - this.playerX, chest.z - this.playerZ) <= pickupRadius) {
        chest.collected = true;
        this.economy.addCoins(chest.coinReward);
        this.callbacks.onChestCollected?.(chest);
      }
    }
  }

  private checkFusePull(): void {
    if (this.fuseUnlocked) {
      return;
    }
    const dist = Math.hypot(
      this.blueprint.fusePos.x - this.playerX,
      this.blueprint.fusePos.z - this.playerZ,
    );
    if (dist <= this.data.economy.fusePullRadiusTiles) {
      this.pullFuse();
    }
  }

  private pullFuse(): void {
    if (this.fuseUnlocked) {
      return;
    }
    this.fuseUnlocked = true;
    this.state = 'EXTRACTION_UNLOCKED';
    this.doorClosureRatio = 0;
    this.tyrant.awaken();
    this.callbacks.onFusePulled?.();
  }

  private tryBankStack(): void {
    if (this.stack.getCount() === 0) {
      return;
    }
    const result = this.stack.bankAll();
    this.economy.addCoins(result.payoutCoins);
    this.bankedNpcsThisFloor += result.count;
    this.totalBankedNpcs += result.count;
    this.callbacks.onStackBanked?.(result.count, result.payoutCoins, result.multiplier);
  }

  /**
   * User Adjustment #1: Suit Plating absorbs FIRST (preserving stack & multiplier),
   * then top carried NPC knock-off, and only BREACH_CRITICAL when both are 0.
   */
  private handleTyrantSwipe(): void {
    const eco = this.data.economy;
    if (this.economy.consumeSuitPlating()) {
      this.playerIFramesSec = eco.swipeIFramesSec;
      this.adrenalineRemainingSec = eco.swipeAdrenalineDurationSec;
      this.callbacks.onSuitPlatingAbsorbed?.(this.economy.getCurrentSuitPlating());
      return;
    }

    const knocked = this.stack.popTopNpc();
    if (knocked) {
      this.playerIFramesSec = eco.swipeIFramesSec;
      this.adrenalineRemainingSec = eco.swipeAdrenalineDurationSec;
      this.callbacks.onTopNpcKnockedOff?.(knocked.displayName);
      return;
    }

    if (this.economy.consumeSecondChance()) {
      this.repelTyrantAfterSave();
      this.callbacks.onSecondChanceUsed?.();
      return;
    }

    if (!this.reviveUsedThisRun) {
      this.state = 'BREACH_CRITICAL';
      this.callbacks.onRevivePromptNeeded?.();
      return;
    }

    this.state = 'GAME_OVER';
    this.callbacks.onRunEnded?.('GAME_OVER');
  }

  private repelTyrantAfterSave(): void {
    const dx = this.tyrant.x - this.playerX;
    const dz = this.tyrant.z - this.playerZ;
    this.tyrant.applyStagger(3.0, 0.7, 0.8, 2.0, dx, dz, this.blueprint.grid);
    this.playerIFramesSec = 1.5;
    this.adrenalineRemainingSec = this.data.economy.swipeAdrenalineDurationSec;
  }

  private settleFloor(): void {
    const clearedFloor = this.currentFloor;
    this.floorsCleared += 1;
    const cleanSweep =
      this.totalRealNpcsOnFloor > 0 && this.bankedNpcsThisFloor >= this.totalRealNpcsOnFloor;

    let bonusCoins = 0;
    if (cleanSweep) {
      bonusCoins = this.data.economy.cleanSweepBonusCoins;
      this.economy.addCoins(bonusCoins);
      this.cleanSweepStreak += 1;
      this.cleanSweepsTotal += 1;
    } else {
      this.cleanSweepStreak = 0;
    }

    const platingBefore = this.economy.getCurrentSuitPlating();
    this.economy.repairOneSuitPlatingOnFloorClear();
    const repairedPlating = this.economy.getCurrentSuitPlating() > platingBefore;

    this.currentFloor -= 1;

    if (
      !this.offeredBracketTwoOffer &&
      this.currentFloor <= 5 &&
      this.currentFloor > this.targetVictoryFloor
    ) {
      this.offeredBracketTwoOffer = true;
      this.pendingBracketOffer = true;
    }

    this.callbacks.onFloorSettled?.({
      floorCleared: clearedFloor,
      cleanSweep,
      bonusCoins,
      repairedPlating,
    });

    if (this.currentFloor <= this.targetVictoryFloor) {
      this.state = 'VICTORY';
      this.callbacks.onRunEnded?.('VICTORY');
      return;
    }

    this.state = 'SHOP_TRANSITION';
    this.callbacks.onAutoSave?.(this.buildSaveData(true));
  }
}
