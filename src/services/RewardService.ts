import type { RewardType } from '../types/schema';

export interface RewardHandler {
  requestReward(type: RewardType): Promise<boolean>;
}

// Standalone MVP reward adapter using coins and clean-sweep streaks.
export class RewardService implements RewardHandler {
  public async requestReward(type: RewardType): Promise<boolean> {
    if (type === 'BONUS_COINS') {
      return true;
    }
    return true;
  }
}

export const rewardService = new RewardService();
