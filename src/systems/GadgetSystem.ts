import type { EconomyConfig, TileType, ToolConfig } from '../types/schema';
import type { EconomyManager } from './EconomyManager';
import { getTileAtWorld, isTileWalkable } from './GridCollisionSystem';

export interface ActiveDecoy {
  x: number;
  z: number;
  remainingSec: number;
  durationSec: number;
  lureRadiusTiles: number;
  pingTimerSec: number;
  clearsHazards: boolean;
  blindSec: number;
}

export class GadgetSystem {
  private readonly economy: EconomyManager;
  private readonly ecoCfg: EconomyConfig;

  private dashRemainingSec = 0;
  private dashCooldownSec = 0;
  private decoyCharges = 2;
  private decoyCooldownSec = 0;
  private activeDecoy: ActiveDecoy | null = null;

  constructor(economy: EconomyManager, ecoCfg: EconomyConfig) {
    this.economy = economy;
    this.ecoCfg = ecoCfg;
    this.resetForFloor();
  }

  public resetForFloor(): void {
    this.dashRemainingSec = 0;
    this.dashCooldownSec = 0;
    this.decoyCharges = this.getMaxDecoyCharges();
    this.decoyCooldownSec = 0;
    this.activeDecoy = null;
  }

  public getMaxDecoyCharges(): number {
    const lv = this.economy.getToolLevel();
    let bonus = 0;
    if (lv >= 2) bonus += 1;
    if (lv >= 5) bonus += 1;
    if (lv >= 8) bonus += 1;
    return 2 + bonus;
  }

  public getDecoyCharges(): number {
    return this.decoyCharges;
  }

  public restoreOneDecoyCharge(): void {
    this.decoyCharges = Math.min(this.getMaxDecoyCharges(), this.decoyCharges + 1);
  }

  public getDashCooldownSec(): number {
    return this.dashCooldownSec;
  }

  public getEffectiveDashMaxCooldownSec(): number {
    const lv = this.economy.getUpgradeLevel('UPG_SPEED');
    return Math.max(
      this.ecoCfg.dashMinCooldownSec,
      this.ecoCfg.dashBaseCooldownSec - lv * this.ecoCfg.dashCooldownReductionPerSpeedLvSec,
    );
  }

  public isDashReady(): boolean {
    return this.dashCooldownSec <= 0 && this.dashRemainingSec <= 0;
  }

  public isDashing(): boolean {
    return this.dashRemainingSec > 0;
  }

  public getDecoyCooldownSec(): number {
    return this.decoyCooldownSec;
  }

  public isDecoyReady(): boolean {
    return this.decoyCharges > 0 && this.decoyCooldownSec <= 0;
  }

  public getActiveDecoy(): ActiveDecoy | null {
    return this.activeDecoy;
  }

  public getActiveTier(): ToolConfig {
    return this.economy.getActiveToolTier();
  }

  public getEffectiveLureDurationSec(): number {
    const tier = this.getActiveTier();
    const offset = Math.max(0, this.economy.getToolLevel() - tier.tierLevel);
    return tier.baseLureDurationSec + offset * tier.lureDurationStepSec;
  }

  public getEffectiveLureRadiusTiles(): number {
    const tier = this.getActiveTier();
    const offset = Math.max(0, this.economy.getToolLevel() - tier.tierLevel);
    return tier.baseLureRadiusTiles + offset * tier.lureRadiusStepTiles;
  }

  public triggerDash(): boolean {
    if (!this.isDashReady()) {
      return false;
    }
    this.dashRemainingSec = this.ecoCfg.dashDurationSec;
    this.dashCooldownSec = this.getEffectiveDashMaxCooldownSec();
    return true;
  }

  public triggerDecoy(
    playerX: number,
    playerZ: number,
    facingRad: number,
    grid: TileType[][],
    doorGateOpen: boolean,
  ): ActiveDecoy | null {
    if (!this.isDecoyReady()) {
      return null;
    }
    const tier = this.getActiveTier();
    const dirX = -Math.sin(facingRad);
    const dirZ = -Math.cos(facingRad);

    let landX = playerX;
    let landZ = playerZ;
    const maxDist = tier.throwDistanceTiles;
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const dist = (maxDist * i) / steps;
      const tx = playerX + dirX * dist;
      const tz = playerZ + dirZ * dist;
      const tile = getTileAtWorld(grid, tx, tz);
      if (isTileWalkable(tile, 'PLAYER', doorGateOpen, false)) {
        landX = tx;
        landZ = tz;
      } else {
        break;
      }
    }

    this.decoyCharges -= 1;
    this.decoyCooldownSec = tier.throwCooldownMs / 1000;
    const duration = this.getEffectiveLureDurationSec();
    this.activeDecoy = {
      x: landX,
      z: landZ,
      remainingSec: duration,
      durationSec: duration,
      lureRadiusTiles: this.getEffectiveLureRadiusTiles(),
      pingTimerSec: 0.35,
      clearsHazards: tier.clearsHazards,
      blindSec: tier.detonationBlindSec,
    };
    return this.activeDecoy;
  }

  public update(dt: number, onDecoyPing?: (x: number, z: number) => void): {
    expiredDecoy: ActiveDecoy | null;
  } {
    if (dt <= 0) {
      return { expiredDecoy: null };
    }
    if (this.dashRemainingSec > 0) {
      this.dashRemainingSec = Math.max(0, this.dashRemainingSec - dt);
    }
    if (this.dashCooldownSec > 0) {
      this.dashCooldownSec = Math.max(0, this.dashCooldownSec - dt);
    }
    if (this.decoyCooldownSec > 0) {
      this.decoyCooldownSec = Math.max(0, this.decoyCooldownSec - dt);
    }

    let expiredDecoy: ActiveDecoy | null = null;
    if (this.activeDecoy) {
      this.activeDecoy.remainingSec -= dt;
      this.activeDecoy.pingTimerSec -= dt;
      if (this.activeDecoy.pingTimerSec <= 0) {
        this.activeDecoy.pingTimerSec = 0.8;
        onDecoyPing?.(this.activeDecoy.x, this.activeDecoy.z);
      }
      if (this.activeDecoy.remainingSec <= 0) {
        expiredDecoy = this.activeDecoy;
        this.activeDecoy = null;
      }
    }

    return { expiredDecoy };
  }
}
