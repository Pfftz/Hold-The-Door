import type { GameDataBundle } from '../data';
import type { RunSaveData, ToolConfig, UpgradeConfig, UpgradeId } from '../types/schema';

export class EconomyManager {
  private readonly data: GameDataBundle;
  private coins = 0;
  private totalCoinsEarned = 0;
  private levels = new Map<UpgradeId, number>();
  private currentSuitPlating = 0;
  private hasSecondChance = false;

  constructor(data: GameDataBundle) {
    this.data = data;
    this.reset();
  }

  public reset(): void {
    this.coins = 0;
    this.totalCoinsEarned = 0;
    this.levels.clear();
    this.levels.set('UPG_SPEED', 0);
    this.levels.set('UPG_CARRY', 0);
    this.levels.set('UPG_TOOL', 0);
    this.levels.set('UPG_SHIELD', 0);
    this.levels.set('UPG_WINCH_RADAR', 0);
    this.currentSuitPlating = 0;
    this.hasSecondChance = false;
  }

  public hydrate(save: RunSaveData): void {
    this.coins = Math.max(0, Math.floor(save.coins));
    this.totalCoinsEarned = Math.max(0, Math.floor(save.totalCoinsEarned));
    this.levels.set('UPG_SPEED', this.clampLevel('UPG_SPEED', save.upgradeSpeed));
    this.levels.set('UPG_CARRY', this.clampLevel('UPG_CARRY', save.upgradeCarry));
    this.levels.set('UPG_TOOL', this.clampLevel('UPG_TOOL', save.upgradeTool));
    this.levels.set('UPG_SHIELD', this.clampLevel('UPG_SHIELD', save.upgradeShield));
    this.levels.set('UPG_WINCH_RADAR', this.clampLevel('UPG_WINCH_RADAR', save.upgradeWinchRadar));
    this.currentSuitPlating = Math.max(
      0,
      Math.min(this.getMaxSuitPlating(), Math.floor(save.currentSuitPlating)),
    );
    this.hasSecondChance = Boolean(save.hasSecondChance);
  }

  public getCoins(): number {
    return this.coins;
  }

  public getTotalCoinsEarned(): number {
    return this.totalCoinsEarned;
  }

  public addCoins(amount: number): void {
    if (amount <= 0) {
      return;
    }
    const rounded = Math.round(amount);
    this.coins += rounded;
    this.totalCoinsEarned += rounded;
  }

  public spendCoins(amount: number): boolean {
    if (amount < 0 || this.coins < amount) {
      return false;
    }
    this.coins -= amount;
    return true;
  }

  public getUpgradeConfig(id: UpgradeId): UpgradeConfig {
    const found = this.data.upgrades.find((u) => u.id === id);
    if (!found) {
      throw new Error(`Missing upgrade config for ${id}`);
    }
    return found;
  }

  public getUpgradeLevel(id: UpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  public setUpgradeLevelForTest(id: UpgradeId, level: number): void {
    this.levels.set(id, this.clampLevel(id, level));
    if (id === 'UPG_SHIELD') {
      this.currentSuitPlating = this.getMaxSuitPlating();
    }
  }

  public getUpgradeCost(level: number): number {
    const eco = this.data.economy;
    return eco.upgradeCostBase + eco.upgradeCostLinear * level + eco.upgradeCostQuad * level * level;
  }

  public getNextUpgradeCost(id: UpgradeId): number {
    return this.getUpgradeCost(this.getUpgradeLevel(id));
  }

  public canPurchaseUpgrade(id: UpgradeId): boolean {
    const cfg = this.getUpgradeConfig(id);
    const level = this.getUpgradeLevel(id);
    if (level >= cfg.maxLevel) {
      return false;
    }
    return this.coins >= this.getUpgradeCost(level);
  }

  public purchaseUpgrade(id: UpgradeId): boolean {
    if (!this.canPurchaseUpgrade(id)) {
      return false;
    }
    const level = this.getUpgradeLevel(id);
    const cost = this.getUpgradeCost(level);
    if (!this.spendCoins(cost)) {
      return false;
    }
    this.levels.set(id, level + 1);
    if (id === 'UPG_SHIELD') {
      this.currentSuitPlating = Math.min(this.getMaxSuitPlating(), this.currentSuitPlating + 1);
    }
    return true;
  }

  public getBaseMoveSpeed(): number {
    const speedLv = this.getUpgradeLevel('UPG_SPEED');
    const cfg = this.getUpgradeConfig('UPG_SPEED');
    return this.data.economy.baseMoveSpeedTilesPerSec * (1 + speedLv * cfg.perLevelBonus);
  }

  public getCarryCap(): number {
    return this.data.economy.baseCarryCap + this.getUpgradeLevel('UPG_CARRY');
  }

  public getToolLevel(): number {
    return this.getUpgradeLevel('UPG_TOOL');
  }

  public getActiveToolTier(level = this.getToolLevel()): ToolConfig {
    const sorted = [...this.data.tools].sort((a, b) => a.tierLevel - b.tierLevel);
    const fallback = sorted[0];
    if (!fallback) {
      throw new Error('tools.json must define at least one tool tier.');
    }
    let selected = fallback;
    for (const tool of sorted) {
      if (tool.tierLevel <= level) {
        selected = tool;
      }
    }
    return selected;
  }

  public getMaxSuitPlating(): number {
    return this.getUpgradeLevel('UPG_SHIELD');
  }

  public getCurrentSuitPlating(): number {
    return this.currentSuitPlating;
  }

  public consumeSuitPlating(): boolean {
    if (this.currentSuitPlating <= 0) {
      return false;
    }
    this.currentSuitPlating -= 1;
    return true;
  }

  public repairOneSuitPlatingOnFloorClear(): void {
    const maxPlating = this.getMaxSuitPlating();
    if (this.currentSuitPlating < maxPlating) {
      this.currentSuitPlating += 1;
    }
  }

  public getWinchRadarLevel(): number {
    return this.getUpgradeLevel('UPG_WINCH_RADAR');
  }

  public getEffectiveDoorCloseMs(): number {
    const eco = this.data.economy;
    return Math.max(
      eco.doorCloseMinMs,
      eco.doorCloseBaseMs - this.getWinchRadarLevel() * eco.doorWinchReductionPerLevelMs,
    );
  }

  public getHasSecondChance(): boolean {
    return this.hasSecondChance;
  }

  public grantSecondChance(): void {
    this.hasSecondChance = true;
  }

  public consumeSecondChance(): boolean {
    if (!this.hasSecondChance) {
      return false;
    }
    this.hasSecondChance = false;
    return true;
  }

  private clampLevel(id: UpgradeId, raw: number): number {
    const maxLevel = this.getUpgradeConfig(id).maxLevel;
    return Math.max(0, Math.min(maxLevel, Math.floor(raw)));
  }
}
