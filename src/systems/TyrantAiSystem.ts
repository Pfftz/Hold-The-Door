import type {
  FloorBracketConfig,
  GridCell,
  TileType,
  TyrantEntityConfig,
  TyrantState,
  Vec2,
} from '../types/schema';
import type { ActiveDecoy } from './GadgetSystem';
import {
  findGridPath,
  getTileAt,
  hasLineOfSight,
  isDestructibleByTyrant,
  isTileInLift,
  resolveCircleGridMove,
  setTileAt,
  type LiftWalkContext,
} from './GridCollisionSystem';

export interface LoudPing {
  x: number;
  z: number;
  remainingSec: number;
}

export interface TyrantUpdateCallbacks {
  onTelegraphBeat?: (col: number, row: number, beat: 1 | 2, tile: TileType) => void;
  onWallBreached?: (col: number, row: number, x: number, z: number, prevTile: TileType) => void;
  onLungeWindup?: (x: number, z: number) => void;
  onSwipeHit?: () => void;
}

const DESTRUCTIBLE_COSTS: Partial<Record<TileType, number>> = {
  DRYWALL: 2.5,
  GLASS_WALL: 2.0,
  VAULT_DESK: 1.5,
  SEC_DOOR_CLOSED: 3.5,
};

export class TyrantAiSystem {
  public x = 0;
  public z = 0;
  public facingRad = 0;
  public state: TyrantState = 'PATROL_GUARD';
  public readonly radiusTiles = 0.42;

  private readonly config: TyrantEntityConfig;
  private bracketSpeedMult = 1.0;
  private patrolWaypoints: Vec2[] = [];
  private patrolIndex = 0;
  private alarmElapsedSec = 0;
  private repathTimerSec = 0;
  private cachedPath: GridCell[] = [];
  private telegraphTarget: GridCell | null = null;
  private telegraphTile: TileType = 'DRYWALL';
  private telegraphDurationSec = 0.9;
  private telegraphElapsedSec = 0;
  private beatTwoEmitted = false;
  private staggerRemainingSec = 0;
  private swipeRecoveryRemainingSec = 0;
  private lungeCooldownSec = 2.0;
  private lungeWindupRemainingSec = 0;
  private lungeRemainingSec = 0;
  private lungeDirX = 0;
  private lungeDirZ = 1;
  private lastLoudPing: LoudPing | null = null;
  private noiseInvestigatePos: Vec2 | null = null;
  private investigatedDecoyPos: Vec2 | null = null;

  constructor(config: TyrantEntityConfig) {
    this.config = config;
  }

  public spawn(pos: Vec2, waypoints: Vec2[], bracket: FloorBracketConfig): void {
    this.x = pos.x;
    this.z = pos.z;
    this.facingRad = Math.PI;
    this.state = 'PATROL_GUARD';
    this.bracketSpeedMult = bracket.tyrantSpeedMult;
    this.patrolWaypoints = waypoints.map((w) => ({ ...w }));
    this.patrolIndex = 0;
    this.alarmElapsedSec = 0;
    this.repathTimerSec = 0;
    this.cachedPath = [];
    this.telegraphTarget = null;
    this.telegraphTile = 'DRYWALL';
    this.telegraphDurationSec = this.config.wallTelegraphSec;
    this.telegraphElapsedSec = 0;
    this.beatTwoEmitted = false;
    this.staggerRemainingSec = 0;
    this.swipeRecoveryRemainingSec = 0;
    this.lungeCooldownSec = 0.9;
    this.lungeWindupRemainingSec = 0;
    this.lungeRemainingSec = 0;
    this.lastLoudPing = null;
    this.noiseInvestigatePos = null;
    this.investigatedDecoyPos = null;
  }

  public awaken(): void {
    if (this.state === 'PATROL_GUARD') {
      this.state = 'PURSUING';
      this.repathTimerSec = 0;
    }
  }

  public registerNoise(x: number, z: number, radiusTiles: number): void {
    this.lastLoudPing = { x, z, remainingSec: 2.0 };
    if (Math.hypot(x - this.x, z - this.z) <= radiusTiles) {
      this.noiseInvestigatePos = { x, z };
      if (this.state === 'PATROL_GUARD') {
        this.state = 'PURSUING';
        this.repathTimerSec = 0;
      } else if (this.state === 'PURSUING') {
        this.repathTimerSec = 0;
      }
    }
  }

  public getLastLoudPing(): LoudPing | null {
    return this.lastLoudPing ? { ...this.lastLoudPing } : null;
  }

  public getAlarmSpeedMult(): number {
    const t = Math.min(1, this.alarmElapsedSec / Math.max(1, this.config.alarmRampDurationSec));
    return 1 + (this.config.alarmMaxSpeedMult - 1) * t;
  }

  public getEffectiveMoveSpeed(): number {
    const base = this.config.baseSpeedTilesPerSec * this.bracketSpeedMult;
    if (this.state === 'PATROL_GUARD') {
      return base * 0.48;
    }
    if (this.state === 'LUNGING') {
      return base * this.config.lungeSpeedMult;
    }
    return base * this.getAlarmSpeedMult();
  }

  public getTelegraphTarget(): GridCell | null {
    return this.telegraphTarget ? { ...this.telegraphTarget } : null;
  }

  public applyStagger(
    durationSec: number,
    knockbackTiles: number,
    dirX: number,
    dirZ: number,
    grid: TileType[][],
    liftContext?: LiftWalkContext,
  ): void {
    this.state = 'STAGGERED';
    this.telegraphTarget = null;
    this.telegraphElapsedSec = 0;
    this.beatTwoEmitted = false;
    this.staggerRemainingSec = Math.max(this.staggerRemainingSec, durationSec);

    if (knockbackTiles > 0) {
      const len = Math.hypot(dirX, dirZ) || 1;
      const moved = resolveCircleGridMove(
        grid,
        this.x,
        this.z,
        (dirX / len) * knockbackTiles,
        (dirZ / len) * knockbackTiles,
        this.radiusTiles,
        'TYRANT',
        false,
        false,
        liftContext,
      );
      this.x = moved.x;
      this.z = moved.z;
    }
  }

  public update(
    dt: number,
    grid: TileType[][],
    doorGateRow: number,
    playerX: number,
    playerZ: number,
    playerVelX: number,
    playerVelZ: number,
    playerNoiseRadius: number,
    alarmActive: boolean,
    powerOutage: boolean,
    activeDecoy: ActiveDecoy | null,
    allowSwipe: boolean,
    callbacks?: TyrantUpdateCallbacks,
    liftContext?: LiftWalkContext,
  ): void {
    if (dt <= 0) {
      return;
    }

    if (this.lastLoudPing) {
      this.lastLoudPing.remainingSec -= dt;
      if (this.lastLoudPing.remainingSec <= 0) {
        this.lastLoudPing = null;
        this.noiseInvestigatePos = null;
      }
    }

    if (this.lungeCooldownSec > 0) {
      this.lungeCooldownSec = Math.max(0, this.lungeCooldownSec - dt);
    }

    if (alarmActive) {
      this.alarmElapsedSec += dt;
    }

    const distToPlayer = Math.hypot(playerX - this.x, playerZ - this.z);
    const sightRange = powerOutage
      ? this.config.sightRangeDarkTiles
      : this.config.sightRangeLitTiles;

    if (this.state === 'STAGGERED') {
      this.staggerRemainingSec -= dt;
      if (this.staggerRemainingSec <= 0) {
        this.state = 'PURSUING';
        this.repathTimerSec = 0;
      }
      return;
    }

    if (this.state === 'SWIPE_RECOVERY') {
      this.swipeRecoveryRemainingSec -= dt;
      if (this.swipeRecoveryRemainingSec <= 0) {
        this.state = 'PURSUING';
        this.repathTimerSec = 0;
      }
      return;
    }

    if (this.state === 'LUNGE_WINDUP') {
      this.lungeWindupRemainingSec -= dt;
      this.facingRad = Math.atan2(playerX - this.x, playerZ - this.z);
      if (this.lungeWindupRemainingSec <= 0) {
        this.state = 'LUNGING';
        this.lungeRemainingSec = this.config.lungeDurationSec;
        const len = Math.hypot(playerX - this.x, playerZ - this.z) || 1;
        this.lungeDirX = (playerX - this.x) / len;
        this.lungeDirZ = (playerZ - this.z) / len;
      }
      return;
    }

    if (this.state === 'LUNGING') {
      this.lungeRemainingSec -= dt;
      const step = this.getEffectiveMoveSpeed() * dt;
      // Smash through desks or glass directly in lunge path.
      const aheadCol = Math.floor(this.x + this.lungeDirX * 0.65);
      const aheadRow = Math.floor(this.z + this.lungeDirZ * 0.65);
      const aheadTile = getTileAt(grid, aheadCol, aheadRow);
      if (aheadTile === 'VAULT_DESK' || aheadTile === 'GLASS_WALL') {
        setTileAt(grid, aheadCol, aheadRow, 'DRYWALL_RUBBLE');
        this.emitBreach(aheadCol, aheadRow, aheadTile, callbacks);
      }

      const next = resolveCircleGridMove(
        grid,
        this.x,
        this.z,
        this.lungeDirX * step,
        this.lungeDirZ * step,
        this.radiusTiles,
        'TYRANT',
        false,
        false,
        liftContext,
      );
      this.x = next.x;
      this.z = next.z;

      if (allowSwipe && Math.hypot(playerX - this.x, playerZ - this.z) <= this.config.swipeRangeTiles) {
        this.state = 'SWIPE_RECOVERY';
        this.swipeRecoveryRemainingSec = this.config.swipeRecoverySec;
        callbacks?.onSwipeHit?.();
        return;
      }

      if (this.lungeRemainingSec <= 0) {
        this.state = 'SWIPE_RECOVERY';
        this.swipeRecoveryRemainingSec = 0.65;
      }
      return;
    }

    if (this.state === 'WALL_TELEGRAPH' && this.telegraphTarget) {
      this.telegraphElapsedSec += dt;
      const target = this.telegraphTarget;
      if (!this.beatTwoEmitted && this.telegraphElapsedSec >= this.telegraphDurationSec * 0.45) {
        this.beatTwoEmitted = true;
        callbacks?.onTelegraphBeat?.(target.col, target.row, 2, this.telegraphTile);
      }
      if (this.telegraphElapsedSec >= this.telegraphDurationSec) {
        const prevTile = getTileAt(grid, target.col, target.row);
        setTileAt(grid, target.col, target.row, 'DRYWALL_RUBBLE');
        this.emitBreach(target.col, target.row, prevTile, callbacks);
        this.telegraphTarget = null;
        this.telegraphElapsedSec = 0;
        this.beatTwoEmitted = false;
        this.state = this.investigatedDecoyPos ? 'INVESTIGATE_DECOY' : 'PURSUING';
        this.repathTimerSec = 0;
      }
      return;
    }

    // Decoy lure interrupts patrol or pursuit (never mid-lunge).
    if (
      activeDecoy &&
      Math.hypot(activeDecoy.x - this.x, activeDecoy.z - this.z) <= activeDecoy.lureRadiusTiles
    ) {
      this.investigatedDecoyPos = { x: activeDecoy.x, z: activeDecoy.z };
      this.state = 'INVESTIGATE_DECOY';
    } else if (this.state === 'INVESTIGATE_DECOY' && !activeDecoy) {
      this.investigatedDecoyPos = null;
      this.state = alarmActive ? 'PURSUING' : 'PATROL_GUARD';
      this.repathTimerSec = 0;
    }

    if (this.state === 'PATROL_GUARD') {
      const seesPlayer =
        distToPlayer <= sightRange &&
        hasLineOfSight(grid, this.x, this.z, playerX, playerZ, true);
      if (alarmActive || seesPlayer || distToPlayer <= playerNoiseRadius) {
        this.state = 'PURSUING';
        this.repathTimerSec = 0;
      } else {
        const wp = this.patrolWaypoints[this.patrolIndex];
        if (wp) {
          const d = Math.hypot(wp.x - this.x, wp.z - this.z);
          if (d < 0.7) {
            this.patrolIndex = (this.patrolIndex + 1) % this.patrolWaypoints.length;
          } else {
            this.moveTowards(grid, wp.x, wp.z, this.getEffectiveMoveSpeed() * dt, liftContext);
          }
        }
        return;
      }
    }

    const pCol = Math.floor(playerX);
    const pRow = Math.floor(playerZ);
    const playerInEntry =
      liftContext?.entryLift !== undefined && isTileInLift(pCol, pRow, liftContext.entryLift);
    const playerInExit =
      liftContext?.exitLift !== undefined && isTileInLift(pCol, pRow, liftContext.exitLift);
    const playerInAnyLift = playerInEntry || playerInExit;
    const seesPlayerNow =
      distToPlayer <= sightRange && hasLineOfSight(grid, this.x, this.z, playerX, playerZ, true);

    let rawGoalX = playerX;
    let rawGoalZ = playerZ;
    if (this.state === 'INVESTIGATE_DECOY' && this.investigatedDecoyPos) {
      rawGoalX = this.investigatedDecoyPos.x;
      rawGoalZ = this.investigatedDecoyPos.z;
    } else if (
      this.noiseInvestigatePos &&
      !seesPlayerNow &&
      distToPlayer > playerNoiseRadius
    ) {
      rawGoalX = this.noiseInvestigatePos.x;
      rawGoalZ = this.noiseInvestigatePos.z;
      if (Math.hypot(rawGoalX - this.x, rawGoalZ - this.z) < 0.8) {
        this.noiseInvestigatePos = null;
      }
    } else if (
      distToPlayer > 4.5 &&
      (liftContext ? !playerInAnyLift : Math.floor(playerZ) < doorGateRow)
    ) {
      // Intercept prediction aims 2.5 tiles ahead of player's run vector.
      const speed = Math.hypot(playerVelX, playerVelZ);
      if (speed > 0.8) {
        const leadX = playerX + (playerVelX / speed) * 2.5;
        const leadZ = playerZ + (playerVelZ / speed) * 2.5;
        const maxCol = (grid[0]?.length ?? 28) - 2;
        const maxRow = liftContext ? grid.length - 2 : doorGateRow - 1;
        const leadCol = Math.max(1, Math.min(maxCol, Math.floor(leadX)));
        const leadRow = Math.max(1, Math.min(maxRow, Math.floor(leadZ)));
        rawGoalX = leadCol + 0.5;
        rawGoalZ = leadRow + 0.5;
      }
    }

    // Clamp pursuit goal strictly outside lift pads/gates.
    const centerCol = Math.floor((grid[0]?.length ?? 28) / 2);
    let goalCol: number;
    let goalRow: number;
    if (liftContext) {
      const gCol = Math.floor(rawGoalX);
      const gRow = Math.floor(rawGoalZ);
      if (liftContext.exitLift && isTileInLift(gCol, gRow, liftContext.exitLift)) {
        goalCol = liftContext.exitLift.lobbyAnchor.col;
        goalRow = liftContext.exitLift.lobbyAnchor.row;
      } else if (liftContext.entryLift && isTileInLift(gCol, gRow, liftContext.entryLift)) {
        goalCol = liftContext.entryLift.lobbyAnchor.col;
        goalRow = liftContext.entryLift.lobbyAnchor.row;
      } else {
        goalCol = Math.max(1, Math.min((grid[0]?.length ?? 28) - 2, gCol));
        goalRow = Math.max(1, Math.min(grid.length - 2, gRow));
      }
    } else {
      goalCol =
        Math.floor(rawGoalZ) >= doorGateRow
          ? Math.max(centerCol - 1, Math.min(centerCol + 1, Math.floor(rawGoalX)))
          : Math.max(1, Math.min((grid[0]?.length ?? 28) - 2, Math.floor(rawGoalX)));
      goalRow =
        Math.floor(rawGoalZ) >= doorGateRow
          ? doorGateRow - 1
          : Math.max(1, Math.min(doorGateRow - 1, Math.floor(rawGoalZ)));
    }

    // Trigger Hallway Lunge when pursuing with clear sightlines outside cab.
    if (
      this.state === 'PURSUING' &&
      this.lungeCooldownSec <= 0 &&
      (liftContext ? !playerInAnyLift : Math.floor(playerZ) < doorGateRow) &&
      distToPlayer >= this.config.lungeMinDistTiles &&
      distToPlayer <= this.config.lungeMaxDistTiles &&
      hasLineOfSight(grid, this.x, this.z, playerX, playerZ, true)
    ) {
      this.state = 'LUNGE_WINDUP';
      this.lungeWindupRemainingSec = this.config.lungeWindupSec;
      this.lungeCooldownSec = this.config.lungeCooldownSec;
      this.lastLoudPing = { x: this.x, z: this.z, remainingSec: 2.0 };
      callbacks?.onLungeWindup?.(this.x, this.z);
      return;
    }

    const startCell: GridCell = { col: Math.floor(this.x), row: Math.floor(this.z) };
    const goalCell: GridCell = { col: goalCol, row: goalRow };

    this.repathTimerSec -= dt;
    if (this.repathTimerSec <= 0 || this.cachedPath.length === 0) {
      this.repathTimerSec = 0.25;
      const walkRes = findGridPath(grid, startCell, goalCell, {
        actor: 'TYRANT',
        doorGateOpen: false,
        liftContext,
      });
      const smashRes = findGridPath(grid, startCell, goalCell, {
        actor: 'TYRANT',
        doorGateOpen: false,
        destructibleCosts: DESTRUCTIBLE_COSTS,
        liftContext,
      });

      const walkCost = walkRes ? walkRes.cost : Infinity;
      const smashCost = smashRes ? smashRes.cost : Infinity;

      if (smashRes && walkCost - smashCost >= this.config.shortcutSavingsTiles) {
        this.cachedPath = smashRes.path;
      } else if (walkRes) {
        this.cachedPath = walkRes.path;
      } else if (smashRes) {
        this.cachedPath = smashRes.path;
      } else {
        this.cachedPath = [];
      }
    }

    const nextCell = this.cachedPath[1] ?? this.cachedPath[0];
    if (nextCell) {
      const nextTile = getTileAt(grid, nextCell.col, nextCell.row);
      const tx = nextCell.col + 0.5;
      const tz = nextCell.row + 0.5;

      if (isDestructibleByTyrant(nextTile) && Math.hypot(tx - this.x, tz - this.z) <= 1.05) {
        this.facingRad = Math.atan2(tx - this.x, tz - this.z);
        this.state = 'WALL_TELEGRAPH';
        this.telegraphTarget = { col: nextCell.col, row: nextCell.row };
        this.telegraphTile = nextTile;
        this.telegraphDurationSec = this.getTelegraphDuration(nextTile);
        this.telegraphElapsedSec = 0;
        this.beatTwoEmitted = false;
        callbacks?.onTelegraphBeat?.(nextCell.col, nextCell.row, 1, nextTile);
        return;
      }

      if (Math.hypot(tx - this.x, tz - this.z) < 0.25 && this.cachedPath.length > 1) {
        this.cachedPath.shift();
      }
      this.moveTowards(grid, tx, tz, this.getEffectiveMoveSpeed() * dt, liftContext);
    }

    if (
      this.state === 'PURSUING' &&
      allowSwipe &&
      distToPlayer <= this.config.swipeRangeTiles
    ) {
      this.state = 'SWIPE_RECOVERY';
      this.swipeRecoveryRemainingSec = this.config.swipeRecoverySec;
      callbacks?.onSwipeHit?.();
    }
  }

  private getTelegraphDuration(tile: TileType): number {
    switch (tile) {
      case 'GLASS_WALL':
        return this.config.glassTelegraphSec;
      case 'VAULT_DESK':
        return this.config.deskTelegraphSec;
      case 'SEC_DOOR_CLOSED':
        return this.config.secDoorTelegraphSec;
      default:
        return this.config.wallTelegraphSec;
    }
  }

  private emitBreach(
    col: number,
    row: number,
    prevTile: TileType,
    callbacks?: TyrantUpdateCallbacks,
  ): void {
    const bx = col + 0.5;
    const bz = row + 0.5;
    this.lastLoudPing = { x: bx, z: bz, remainingSec: 2.0 };
    callbacks?.onWallBreached?.(col, row, bx, bz, prevTile);
  }

  private moveTowards(
    grid: TileType[][],
    targetX: number,
    targetZ: number,
    step: number,
    liftContext?: LiftWalkContext,
  ): void {
    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      return;
    }
    const move = Math.min(dist, step);
    const vx = (dx / dist) * move;
    const vz = (dz / dist) * move;
    this.facingRad = Math.atan2(dx, dz);
    const next = resolveCircleGridMove(
      grid,
      this.x,
      this.z,
      vx,
      vz,
      this.radiusTiles,
      'TYRANT',
      false,
      false,
      liftContext,
    );
    this.x = next.x;
    this.z = next.z;
  }
}
