import type { RewardType } from '../types/schema';

export interface RewardHandler {
  requestReward(type: RewardType): Promise<boolean>;
}

/**
 * Decoupled reward service for standalone MVP play (coins/streak).
 * Future platform ad SDK hooks can replace the adapter without touching scenes.
 */
export class RewardService implements RewardHandler {
  public async requestReward(type: RewardType): Promise<boolean> {
    if (type === 'INFINITY_AMMO') {
      return true;
    }
    return true;
  }
}

export const rewardService = new RewardService();
