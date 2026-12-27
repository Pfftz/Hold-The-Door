import type { GameDataBundle } from '../data';
import type { EntityConfig, FloorBracketConfig, LaneIndex, SpawnPhase } from '../types/schema';

export interface SpawnedEntitySpec {
  entityId: string;
  role: EntityConfig['role'];
  lane: LaneIndex;
}

export interface PendingSpawn {
  entityId: string;
  role: EntityConfig['role'];
  lane: LaneIndex;
  delayRemainingSec: number;
}

const ALL_LANES: readonly LaneIndex[] = [-1, 0, 1];

export class SpawnDirector {
  private readonly data: GameDataBundle;
  private readonly rng: () => number;
  private pendingSpawns: PendingSpawn[] = [];
  private waveCooldownSec = 0;

  constructor(data: GameDataBundle, rng: () => number = Math.random) {
    this.data = data;
    this.rng = rng;
  }

  public reset(): void {
    this.pendingSpawns = [];
    this.waveCooldownSec = 0;
  }

  public flushPendingSpawns(): void {
    this.pendingSpawns = [];
  }

  public getPendingSpawns(): PendingSpawn[] {
    return this.pendingSpawns.map((p) => ({ ...p }));
  }

  public getWaveCooldownSec(): number {
    return this.waveCooldownSec;
  }

  public spawnInitialWave(
    bracket: FloorBracketConfig,
    phase: SpawnPhase,
    currentAmmo: number,
  ): SpawnedEntitySpec[] {
    this.waveCooldownSec = bracket.waveIntervalSec;
    const npcCount = this.rng() < 0.45 ? 1 : 2;
    const monsterCount = npcCount === 1 ? 1 : this.rng() < 0.5 ? 1 : 2;
    const usedNpcLanes = new Set<LaneIndex>();
    const spawned: SpawnedEntitySpec[] = [];

    for (let i = 0; i < npcCount; i += 1) {
      const lane = this.pickFreeLane(usedNpcLanes);
      usedNpcLanes.add(lane);
      const npcConfig = this.pickNpc(bracket, phase, currentAmmo, i === 0);
      if (npcConfig) {
        spawned.push({ entityId: npcConfig.id, role: npcConfig.role, lane });
      }
    }

    const monsterConfig = this.getAllowedEntity(bracket, 'MON_TUNG_01', phase);
    if (monsterConfig) {
      for (let i = 0; i < monsterCount; i += 1) {
        const lane = this.pickMonsterLane(usedNpcLanes);
        this.pendingSpawns.push({
          entityId: monsterConfig.id,
          role: monsterConfig.role,
          lane,
          delayRemainingSec: bracket.chaseLeadSec,
        });
      }
    }

    return spawned;
  }

  public spawnPhase2Wave(
    bracket: FloorBracketConfig,
    currentThreat: number,
    currentAmmo: number,
    activeOccupiedLanes: readonly LaneIndex[],
  ): SpawnedEntitySpec[] {
    this.waveCooldownSec = bracket.waveIntervalSec;
    const spawned: SpawnedEntitySpec[] = [];
    const npcLanes = new Set<LaneIndex>(activeOccupiedLanes);

    if (currentThreat >= this.data.economy.npcStopSpawnThreatPct) {
      // At THREAT_CRITICAL (>=80%) real NPC spawns halt so closing feels fair.
      const count = this.rng() < 0.4 ? 1 : 2;
      const monConfig = this.getAllowedEntity(bracket, 'MON_TUNG_01', 'PHASE_2_PUSH_LUCK');
      if (monConfig) {
        for (let i = 0; i < count; i += 1) {
          const lane = this.pickFreeLane(new Set());
          spawned.push({ entityId: monConfig.id, role: monConfig.role, lane });
        }
      }
      return spawned;
    }

    const disguiseAllowed = this.getAllowedEntity(bracket, 'MON_DISG_01', 'PHASE_2_PUSH_LUCK');
    const rollDisguise =
      disguiseAllowed !== undefined && this.rng() * 100 < bracket.disguiseChancePct;

    const primaryLane = this.pickFreeLane(npcLanes);
    npcLanes.add(primaryLane);

    if (rollDisguise && disguiseAllowed) {
      spawned.push({
        entityId: disguiseAllowed.id,
        role: disguiseAllowed.role,
        lane: primaryLane,
      });
    } else {
      const npcConfig = this.pickNpc(bracket, 'PHASE_2_PUSH_LUCK', currentAmmo, false);
      if (npcConfig) {
        spawned.push({
          entityId: npcConfig.id,
          role: npcConfig.role,
          lane: primaryLane,
        });
      }
    }

    const monsterConfig = this.getAllowedEntity(bracket, 'MON_TUNG_01', 'PHASE_2_PUSH_LUCK');
    if (monsterConfig) {
      const monsterLane = this.pickMonsterLane(npcLanes);
      this.pendingSpawns.push({
        entityId: monsterConfig.id,
        role: monsterConfig.role,
        lane: monsterLane,
        delayRemainingSec: bracket.chaseLeadSec,
      });
    }

    return spawned;
  }

  public update(
    deltaSec: number,
    bracket: FloorBracketConfig,
    phase: SpawnPhase,
    currentThreat: number,
    currentAmmo: number,
    activeNpcLanes: readonly LaneIndex[],
  ): SpawnedEntitySpec[] {
    if (deltaSec <= 0) {
      return [];
    }

    const released: SpawnedEntitySpec[] = [];
    const stillPending: PendingSpawn[] = [];
    for (const pending of this.pendingSpawns) {
      const nextDelay = pending.delayRemainingSec - deltaSec;
      if (nextDelay <= 0) {
        released.push({
          entityId: pending.entityId,
          role: pending.role,
          lane: pending.lane,
        });
      } else {
        stillPending.push({ ...pending, delayRemainingSec: nextDelay });
      }
    }
    this.pendingSpawns = stillPending;

    if (phase === 'PHASE_2_PUSH_LUCK') {
      this.waveCooldownSec -= deltaSec;
      if (this.waveCooldownSec <= 0) {
        released.push(
          ...this.spawnPhase2Wave(bracket, currentThreat, currentAmmo, activeNpcLanes),
        );
      }
    }

    return released;
  }

  private pickNpc(
    bracket: FloorBracketConfig,
    phase: SpawnPhase,
    currentAmmo: number,
    isFirstSlot: boolean,
  ): EntityConfig | undefined {
    const mercyThreshold =
      this.data.economy.maxAmmo * this.data.economy.mercyAmmoThresholdRatio;
    const ammoNpc = this.getAllowedEntity(bracket, 'NPC_AMMO_01', phase);

    if (
      currentAmmo < mercyThreshold &&
      ammoNpc &&
      this.rng() < this.data.economy.mercyAmmoGuaranteeChance
    ) {
      return ammoNpc;
    }

    const treasureNpc = this.getAllowedEntity(bracket, 'NPC_TREAS_01', phase);
    const normalNpc = this.getAllowedEntity(bracket, 'NPC_BAL_01', phase);

    if (phase === 'PHASE_2_PUSH_LUCK' && treasureNpc && this.rng() < 0.25) {
      return treasureNpc;
    }

    if (ammoNpc && (isFirstSlot ? this.rng() < 0.3 : this.rng() < 0.4)) {
      return ammoNpc;
    }

    return normalNpc ?? ammoNpc ?? treasureNpc;
  }

  private getAllowedEntity(
    bracket: FloorBracketConfig,
    entityId: string,
    phase: SpawnPhase,
  ): EntityConfig | undefined {
    if (!bracket.allowedEntityIds.includes(entityId)) {
      return undefined;
    }
    const entity = this.data.entities.find((e) => e.id === entityId);
    if (!entity || !entity.spawnPhases.includes(phase)) {
      return undefined;
    }
    return entity;
  }

  private pickFreeLane(occupied: Set<LaneIndex>): LaneIndex {
    const free = ALL_LANES.filter((l) => !occupied.has(l));
    if (free.length > 0) {
      const idx = Math.floor(this.rng() * free.length);
      return free[idx] ?? 0;
    }
    const idx = Math.floor(this.rng() * ALL_LANES.length);
    return ALL_LANES[idx] ?? 0;
  }

  /**
   * Assigns chasing monsters to a lane unoccupied by ahead NPCs whenever available
   * so clean line-of-fire shots remain fair while keeping panic friendly fire real.
   */
  private pickMonsterLane(npcLanes: Set<LaneIndex>): LaneIndex {
    const separate = ALL_LANES.filter((l) => !npcLanes.has(l));
    if (separate.length > 0) {
      const idx = Math.floor(this.rng() * separate.length);
      return separate[idx] ?? 1;
    }
    const idx = Math.floor(this.rng() * ALL_LANES.length);
    return ALL_LANES[idx] ?? 1;
  }
}
