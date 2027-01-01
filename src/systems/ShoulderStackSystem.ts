import type { EconomyConfig, NpcRole } from '../types/schema';

export interface StackedNpc {
  uid: string;
  entityId: string;
  displayName: string;
  role: NpcRole;
  coinReward: number;
  isGolden: boolean;
  isMimic: boolean;
  colorHex: string;
}

export interface StackBankResult {
  count: number;
  baseCoins: number;
  multiplier: number;
  payoutCoins: number;
}

export class ShoulderStackSystem {
  private readonly economy: EconomyConfig;
  private stack: StackedNpc[] = [];

  constructor(economy: EconomyConfig) {
    this.economy = economy;
  }

  public reset(): void {
    this.stack = [];
  }

  public getStack(): readonly StackedNpc[] {
    return this.stack;
  }

  public getCount(): number {
    return this.stack.length;
  }

  public canPickUp(carryCap: number): boolean {
    return this.stack.length < carryCap;
  }

  public pushNpc(npc: StackedNpc, carryCap: number): boolean {
    if (!this.canPickUp(carryCap)) {
      return false;
    }
    this.stack.push({ ...npc });
    return true;
  }

  public popTopNpc(): StackedNpc | null {
    return this.stack.pop() ?? null;
  }

  public hasMimic(): boolean {
    return this.stack.some((item) => item.isMimic);
  }

  public popMimic(): StackedNpc | null {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const item = this.stack[i];
      if (item && item.isMimic) {
        this.stack.splice(i, 1);
        return item;
      }
    }
    return null;
  }

  public getSpeedMultiplier(count = this.stack.length): number {
    const penalty = Math.min(
      this.economy.maxCarrySpeedPenalty,
      Math.max(0, count) * this.economy.carrySpeedPenaltyPerNpc,
    );
    return 1 - penalty;
  }

  public getNoiseRadiusTiles(count = this.stack.length): number {
    return (
      this.economy.baseNoiseRadiusTiles +
      Math.max(0, count) * this.economy.noiseRadiusPerCarriedNpc
    );
  }

  public getPayoutMultiplier(count = this.stack.length): number {
    if (count <= 0) {
      return 0;
    }
    const mults = this.economy.stackMultipliers;
    const idx = Math.min(count - 1, mults.length - 1);
    return mults[idx] ?? 1.0;
  }

  public getBaseCoins(stack: readonly StackedNpc[] = this.stack): number {
    let sum = 0;
    for (const item of stack) {
      sum += item.coinReward;
    }
    return sum;
  }

  public bankAll(): StackBankResult {
    const count = this.stack.length;
    if (count === 0) {
      return { count: 0, baseCoins: 0, multiplier: 0, payoutCoins: 0 };
    }
    const baseCoins = this.getBaseCoins(this.stack);
    const multiplier = this.getPayoutMultiplier(count);
    const payoutCoins = Math.round(baseCoins * multiplier);
    this.stack = [];
    return { count, baseCoins, multiplier, payoutCoins };
  }
}
