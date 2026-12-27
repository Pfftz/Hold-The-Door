import type { GameDataBundle } from '../data';
import type { ActiveBuffState, BuffConfig, RunSaveData, WeaponConfig } from '../types/schema';

export class EconomyManager {
  private readonly data: GameDataBundle;
  private coins = 0;
  private totalCoinsEarned = 0;
  private ammo: number;
  private weaponLevel = 0;
  private activeBuffs: ActiveBuffState[] = [];
  private ammoPackPurchasesThisRun = 0;
  private infinityAmmoRemainingSec = 0;

  constructor(data: GameDataBundle) {
    this.data = data;
    this.ammo = data.economy.maxAmmo;
  }

  public reset(): void {
    this.coins = 0;
    this.totalCoinsEarned = 0;
    this.ammo = this.data.economy.maxAmmo;
    this.weaponLevel = 0;
    this.activeBuffs = [];
    this.ammoPackPurchasesThisRun = 0;
    this.infinityAmmoRemainingSec = 0;
  }

  public hydrate(save: RunSaveData): void {
    this.coins = Math.max(0, Math.floor(save.coins));
    this.totalCoinsEarned = Math.max(0, Math.floor(save.totalCoinsEarned));
    this.ammo = Math.max(0, Math.min(this.data.economy.maxAmmo, Math.floor(save.ammo)));
    this.weaponLevel = Math.max(0, Math.floor(save.weaponLevel));
    this.activeBuffs = save.activeBuffs.map((b) => ({ ...b }));
    this.ammoPackPurchasesThisRun = Math.max(0, Math.floor(save.ammoPackPurchasesThisRun));
    this.infinityAmmoRemainingSec = 0;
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

  public getAmmo(): number {
    return this.ammo;
  }

  public getMaxAmmo(): number {
    return this.data.economy.maxAmmo;
  }

  public addAmmo(amount: number): number {
    if (amount <= 0) {
      return 0;
    }
    const prev = this.ammo;
    this.ammo = Math.min(this.data.economy.maxAmmo, this.ammo + amount);
    return this.ammo - prev;
  }

  public setAmmoForTest(value: number): void {
    this.ammo = Math.max(0, Math.min(this.data.economy.maxAmmo, Math.floor(value)));
  }

  public activateInfinityAmmo(durationSec: number): void {
    this.infinityAmmoRemainingSec = Math.max(this.infinityAmmoRemainingSec, durationSec);
  }

  public getInfinityAmmoRemainingSec(): number {
    return this.infinityAmmoRemainingSec;
  }

  public tickTimers(deltaSec: number): void {
    if (deltaSec > 0 && this.infinityAmmoRemainingSec > 0) {
      this.infinityAmmoRemainingSec = Math.max(0, this.infinityAmmoRemainingSec - deltaSec);
    }
  }

  public consumeShotAmmo(): boolean {
    if (this.infinityAmmoRemainingSec > 0) {
      return true;
    }
    if (this.ammo <= 0) {
      return false;
    }
    this.ammo -= 1;
    return true;
  }

  public getWeaponLevel(): number {
    return this.weaponLevel;
  }

  public setWeaponLevelForTest(level: number): void {
    this.weaponLevel = Math.max(0, Math.floor(level));
  }

  public getUpgradeCost(level = this.weaponLevel): number {
    const eco = this.data.economy;
    return eco.upgradeCostBase + eco.upgradeCostLinear * level + eco.upgradeCostQuad * level * level;
  }

  public canUpgradeWeapon(): boolean {
    return this.coins >= this.getUpgradeCost(this.weaponLevel);
  }

  public upgradeWeapon(): boolean {
    const cost = this.getUpgradeCost(this.weaponLevel);
    if (!this.spendCoins(cost)) {
      return false;
    }
    this.weaponLevel += 1;
    return true;
  }

  public getWeaponTier(level = this.weaponLevel): WeaponConfig {
    const sorted = [...this.data.weapons].sort((a, b) => a.tierLevel - b.tierLevel);
    const fallback = sorted[0];
    if (!fallback) {
      throw new Error('weapons.json must contain at least one weapon tier.');
    }
    let selected = fallback;
    for (const weapon of sorted) {
      if (weapon.tierLevel <= level) {
        selected = weapon;
      }
    }
    return selected;
  }

  public getBaseWeaponDamage(level = this.weaponLevel, damageBuffMultiplier = 1): number {
    const tier = this.getWeaponTier(level);
    return Math.round((10 + 4 * level) * tier.tierMultiplier * damageBuffMultiplier);
  }

  public getPelletDamage(level = this.weaponLevel, damageBuffMultiplier = 1): number {
    const tier = this.getWeaponTier(level);
    const baseDamage = this.getBaseWeaponDamage(level, damageBuffMultiplier);
    return Math.round(baseDamage * tier.pelletDamageRatio);
  }

  public getAmmoPackCost(): number {
    return (
      this.data.economy.ammoPackBaseCost +
      this.data.economy.ammoPackCostStep * this.ammoPackPurchasesThisRun
    );
  }

  public getAmmoPackPurchasesThisRun(): number {
    return this.ammoPackPurchasesThisRun;
  }

  public buyAmmoPack(): boolean {
    if (this.ammo >= this.data.economy.maxAmmo) {
      return false;
    }
    const cost = this.getAmmoPackCost();
    if (!this.spendCoins(cost)) {
      return false;
    }
    this.addAmmo(this.data.economy.ammoPackAmount);
    this.ammoPackPurchasesThisRun += 1;
    return true;
  }

  public getBuffConfig(buffId: string): BuffConfig | undefined {
    return this.data.buffs.find((b) => b.id === buffId);
  }

  public getActiveBuffs(): ActiveBuffState[] {
    return this.activeBuffs.map((b) => ({ ...b }));
  }

  public getBuffStacks(buffId: string): number {
    return this.activeBuffs.find((b) => b.id === buffId)?.stacks ?? 0;
  }

  public getBuffFloorsRemaining(buffId: string): number | null {
    return this.activeBuffs.find((b) => b.id === buffId)?.floorsRemaining ?? null;
  }

  public getShieldStacks(): number {
    return this.getBuffStacks('BUFF_SHIELD');
  }

  public hasSilencer(): boolean {
    return this.getBuffStacks('BUFF_SILENCER') > 0;
  }

  public getMotorStacks(): number {
    return this.getBuffStacks('BUFF_MOTOR');
  }

  public hasKnife(): boolean {
    return this.getBuffStacks('BUFF_KNIFE') > 0;
  }

  public getEffectiveDoorCloseMs(): number {
    const eco = this.data.economy;
    return Math.max(
      100,
      eco.doorCloseBaseMs - this.getMotorStacks() * eco.doorMotorReductionPerStackMs,
    );
  }

  public canPurchaseBuff(buffId: string): boolean {
    const config = this.getBuffConfig(buffId);
    if (!config) {
      return false;
    }
    if (this.getBuffStacks(buffId) >= config.maxStack) {
      return false;
    }
    return this.coins >= config.baseCost;
  }

  public purchaseBuff(buffId: string): boolean {
    const config = this.getBuffConfig(buffId);
    if (!config || this.getBuffStacks(buffId) >= config.maxStack) {
      return false;
    }
    if (!this.spendCoins(config.baseCost)) {
      return false;
    }
    this.addBuffInstance(config);
    return true;
  }

  public grantKnifeOffer(cost: number): boolean {
    const config = this.getBuffConfig('BUFF_KNIFE');
    if (!config || this.hasKnife()) {
      return false;
    }
    if (cost > 0 && !this.spendCoins(cost)) {
      return false;
    }
    this.addBuffInstance(config);
    return true;
  }

  public consumeShieldStack(): boolean {
    return this.consumeOneStack('BUFF_SHIELD');
  }

  public consumeSecondChanceKnife(): boolean {
    return this.consumeOneStack('BUFF_KNIFE');
  }

  /**
   * Decrements floor-scoped buffs only on real floor descent (never on Empty Slam).
   */
  public tickFloorBuffs(): void {
    const remaining: ActiveBuffState[] = [];
    for (const buff of this.activeBuffs) {
      if (buff.floorsRemaining === null) {
        remaining.push(buff);
        continue;
      }
      const next = buff.floorsRemaining - 1;
      if (next > 0) {
        remaining.push({ ...buff, floorsRemaining: next });
      }
    }
    this.activeBuffs = remaining;
  }

  private addBuffInstance(config: BuffConfig): void {
    const existing = this.activeBuffs.find((b) => b.id === config.id);
    const floorsRemaining =
      config.durationType === 'One_Floor'
        ? 1
        : config.durationType === 'Three_Floors'
          ? 3
          : null;

    if (existing) {
      existing.stacks = Math.min(config.maxStack, existing.stacks + 1);
      if (floorsRemaining !== null) {
        existing.floorsRemaining = Math.max(existing.floorsRemaining ?? 0, floorsRemaining);
      }
      return;
    }

    this.activeBuffs.push({
      id: config.id,
      effectType: config.effectType,
      stacks: 1,
      floorsRemaining,
    });
  }

  private consumeOneStack(buffId: string): boolean {
    const idx = this.activeBuffs.findIndex((b) => b.id === buffId);
    if (idx === -1) {
      return false;
    }
    const buff = this.activeBuffs[idx];
    if (!buff) {
      return false;
    }
    if (buff.stacks <= 1) {
      this.activeBuffs.splice(idx, 1);
    } else {
      buff.stacks -= 1;
    }
    return true;
  }
}
