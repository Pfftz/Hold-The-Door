import type { TileType, ToolConfig } from '../types/schema';
import type { EconomyManager } from './EconomyManager';
import type { TyrantAiSystem } from './TyrantAiSystem';

export interface ToolFiredEvent {
  toolId: string;
  toolName: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export class AutoToolSystem {
  private readonly economy: EconomyManager;
  private cooldownRemainingSec = 0;

  constructor(economy: EconomyManager) {
    this.economy = economy;
  }

  public reset(): void {
    this.cooldownRemainingSec = 0;
  }

  public getCooldownRemainingSec(): number {
    return this.cooldownRemainingSec;
  }

  public isReady(): boolean {
    return this.cooldownRemainingSec <= 0;
  }

  public getEffectiveCooldownSec(level = this.economy.getToolLevel()): number {
    const tier = this.economy.getActiveToolTier(level);
    const levelOffset = Math.max(0, level - tier.tierLevel);
    const ms = Math.max(tier.minCooldownMs, tier.baseCooldownMs - tier.cooldownStepMs * levelOffset);
    return ms / 1000;
  }

  public getEffectiveRadiusTiles(level = this.economy.getToolLevel()): number {
    const tier = this.economy.getActiveToolTier(level);
    const levelOffset = Math.max(0, level - tier.tierLevel);
    return tier.baseTriggerRadiusTiles + tier.radiusStepTiles * levelOffset;
  }

  public getActiveTier(): ToolConfig {
    return this.economy.getActiveToolTier();
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    tyrant: TyrantAiSystem,
    grid: TileType[][],
    canFire: boolean,
  ): ToolFiredEvent | null {
    if (this.cooldownRemainingSec > 0) {
      this.cooldownRemainingSec = Math.max(0, this.cooldownRemainingSec - dt);
    }

    if (!canFire || this.cooldownRemainingSec > 0) {
      return null;
    }

    if (tyrant.state === 'STAGGERED') {
      return null;
    }

    const dx = tyrant.x - playerX;
    const dz = tyrant.z - playerZ;
    const dist = Math.hypot(dx, dz);
    const radius = this.getEffectiveRadiusTiles();

    if (dist > radius) {
      return null;
    }

    const tier = this.economy.getActiveToolTier();
    tyrant.applyStagger(
      tier.staggerDurationSec,
      tier.postStaggerSlowMult,
      tier.postStaggerSlowSec,
      tier.knockbackTiles,
      dx,
      dz,
      grid,
    );
    this.cooldownRemainingSec = this.getEffectiveCooldownSec();

    return {
      toolId: tier.id,
      toolName: tier.name,
      fromX: playerX,
      fromZ: playerZ,
      toX: tyrant.x,
      toZ: tyrant.z,
    };
  }
}
