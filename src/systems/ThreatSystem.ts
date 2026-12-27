import type { EconomyConfig } from '../types/schema';

export type ThreatThresholdEvent = 'THREAT_WARNING' | 'THREAT_CRITICAL' | 'THREAT_MAX';

export class ThreatSystem {
  private readonly economy: EconomyConfig;
  private threat = 0;
  private emittedWarning = false;
  private emittedCritical = false;
  private emittedMax = false;

  constructor(economy: EconomyConfig) {
    this.economy = economy;
  }

  public reset(initialThreat = 0): void {
    this.threat = Math.max(0, Math.min(100, initialThreat));
    this.emittedWarning = this.threat >= 50;
    this.emittedCritical = this.threat >= 80;
    this.emittedMax = this.threat >= 100;
  }

  public getValue(): number {
    return this.threat;
  }

  public addPassive(threatPerSec: number, deltaSec: number): ThreatThresholdEvent[] {
    if (deltaSec <= 0 || threatPerSec <= 0) {
      return [];
    }
    return this.advance(threatPerSec * deltaSec);
  }

  public addShotNoise(noisePerShot: number, hasSilencer: boolean): ThreatThresholdEvent[] {
    const mult = hasSilencer ? this.economy.silencerNoiseMultiplier : 1;
    return this.advance(noisePerShot * mult);
  }

  public getKillBountyMultiplier(): number {
    const sorted = [...this.economy.killBountyMultipliers].sort(
      (a, b) => b.minThreat - a.minThreat,
    );
    for (const band of sorted) {
      if (this.threat >= band.minThreat) {
        return band.multiplier;
      }
    }
    return 1;
  }

  private advance(amount: number): ThreatThresholdEvent[] {
    const events: ThreatThresholdEvent[] = [];
    this.threat = Math.max(0, Math.min(100, this.threat + amount));

    if (!this.emittedWarning && this.threat >= 50) {
      this.emittedWarning = true;
      events.push('THREAT_WARNING');
    }
    if (!this.emittedCritical && this.threat >= 80) {
      this.emittedCritical = true;
      events.push('THREAT_CRITICAL');
    }
    if (!this.emittedMax && this.threat >= 100) {
      this.emittedMax = true;
      events.push('THREAT_MAX');
    }

    return events;
  }
}
