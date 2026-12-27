import type {
  FloorBracketConfig,
  GridCell,
  TileType,
  TyrantEntityConfig,
  TyrantState,
  Vec2,
} from '../types/schema';
import {
  findGridPath,
  getTileAt,
  resolveCircleGridMove,
  setTileAt,
} from './GridCollisionSystem';

export interface TyrantUpdateCallbacks {
  onTelegraphBeat?: (col: number, row: number, beat: 1 | 2) => void;
  onWallBreached?: (col: number, row: number, x: number, z: number) => void;
  onSwipeHit?: () => void;
}

export class TyrantAiSystem {
  public x = 0;
  public z = 0;
  public facingRad = 0;
  public state: TyrantState = 'DORMANT_PATROL';
  public readonly radiusTiles = 0.42;

  private readonly config: TyrantEntityConfig;
  private bracketSpeedMult = 1.0;
  private patrolWaypoints: Vec2[] = [];
  private patrolIndex = 0;
  private alarmElapsedSec = 0;
  private repathTimerSec = 0;
  private cachedPath: GridCell[] = [];
  private telegraphTarget: GridCell | null = null;
  private telegraphElapsedSec = 0;
  private beatTwoEmitted = false;
  private staggerRemainingSec = 0;
  private postStaggerSlowMult = 1.0;
  private postStaggerSlowRemainingSec = 0;
  private swipeRecoveryRemainingSec = 0;

  constructor(config: TyrantEntityConfig) {
    this.config = config;
  }

  public spawn(pos: Vec2, waypoints: Vec2[], bracket: FloorBracketConfig): void {
    this.x = pos.x;
    this.z = pos.z;
    this.facingRad = Math.PI;
    this.state = 'DORMANT_PATROL';
    this.bracketSpeedMult = bracket.tyrantSpeedMult;
    this.patrolWaypoints = waypoints.map((w) => ({ ...w }));
    this.patrolIndex = 0;
    this.alarmElapsedSec = 0;
    this.repathTimerSec = 0;
    this.cachedPath = [];
    this.telegraphTarget = null;
    this.telegraphElapsedSec = 0;
    this.beatTwoEmitted = false;
    this.staggerRemainingSec = 0;
    this.postStaggerSlowMult = 1.0;
    this.postStaggerSlowRemainingSec = 0;
    this.swipeRecoveryRemainingSec = 0;
  }

  public awaken(): void {
    if (this.state === 'DORMANT_PATROL') {
      this.state = 'PURSUING';
      this.repathTimerSec = 0;
    }
  }

  public getAlarmSpeedMult(): number {
    const t = Math.min(1, this.alarmElapsedSec / Math.max(1, this.config.alarmRampDurationSec));
    return 1 + (this.config.alarmMaxSpeedMult - 1) * t;
  }

  public getEffectiveMoveSpeed(): number {
    const slow = this.postStaggerSlowRemainingSec > 0 ? this.postStaggerSlowMult : 1.0;
    const base = this.config.baseSpeedTilesPerSec * this.bracketSpeedMult;
    if (this.state === 'DORMANT_PATROL') {
      return base * 0.45;
    }
    return base * this.getAlarmSpeedMult() * slow;
  }

  public getTelegraphTarget(): GridCell | null {
    return this.telegraphTarget ? { ...this.telegraphTarget } : null;
  }

  public getTelegraphProgress(): number {
    if (this.state !== 'WALL_TELEGRAPH') {
      return 0;
    }
    return Math.min(1, this.telegraphElapsedSec / Math.max(0.05, this.config.wallTelegraphSec));
  }

  public applyStagger(
    durationSec: number,
    slowMult: number,
    slowSec: number,
    knockbackTiles: number,
    dirX: number,
    dirZ: number,
    grid: TileType[][],
  ): void {
    this.state = 'STAGGERED';
    this.telegraphTarget = null;
    this.telegraphElapsedSec = 0;
    this.beatTwoEmitted = false;
    this.staggerRemainingSec = Math.max(this.staggerRemainingSec, durationSec);
    this.postStaggerSlowMult = slowMult;
    this.postStaggerSlowRemainingSec = slowSec;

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
      );
      this.x = moved.x;
      this.z = moved.z;
    }
  }

  public getSwipeRangeTiles(): number {
    return this.config.swipeRangeTiles;
  }

  public update(
    dt: number,
    grid: TileType[][],
    doorGateRow: number,
    playerX: number,
    playerZ: number,
    playerNoiseRadius: number,
    alarmActive: boolean,
    allowSwipe: boolean,
    callbacks?: TyrantUpdateCallbacks,
  ): void {
    if (dt <= 0) {
      return;
    }

    if (alarmActive) {
      this.alarmElapsedSec += dt;
      if (this.state === 'DORMANT_PATROL') {
        this.state = 'PURSUING';
      }
    }

    if (this.postStaggerSlowRemainingSec > 0) {
      this.postStaggerSlowRemainingSec = Math.max(0, this.postStaggerSlowRemainingSec - dt);
    }

    const distToPlayer = Math.hypot(playerX - this.x, playerZ - this.z);

    if (this.state === 'DORMANT_PATROL' && distToPlayer <= playerNoiseRadius) {
      this.state = 'PURSUING';
      this.repathTimerSec = 0;
    }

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

    if (this.state === 'WALL_TELEGRAPH' && this.telegraphTarget) {
      this.telegraphElapsedSec += dt;
      const target = this.telegraphTarget;
      if (!this.beatTwoEmitted && this.telegraphElapsedSec >= this.config.wallTelegraphSec * 0.45) {
        this.beatTwoEmitted = true;
        callbacks?.onTelegraphBeat?.(target.col, target.row, 2);
      }
      if (this.telegraphElapsedSec >= this.config.wallTelegraphSec) {
        setTileAt(grid, target.col, target.row, 'DRYWALL_RUBBLE');
        callbacks?.onWallBreached?.(target.col, target.row, target.col + 0.5, target.row + 0.5);
        this.telegraphTarget = null;
        this.telegraphElapsedSec = 0;
        this.beatTwoEmitted = false;
        this.state = 'PURSUING';
        this.repathTimerSec = 0;
      }
      return;
    }

    if (this.state === 'DORMANT_PATROL') {
      const wp = this.patrolWaypoints[this.patrolIndex];
      if (!wp) {
        return;
      }
      const dx = wp.x - this.x;
      const dz = wp.z - this.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.6) {
        this.patrolIndex = (this.patrolIndex + 1) % this.patrolWaypoints.length;
      } else {
        this.moveTowards(grid, wp.x, wp.z, this.getEffectiveMoveSpeed() * dt);
      }
      return;
    }

    // Clamp pursuit goal outside DOOR_GATE whenever player stands inside the elevator cab.
    const centerCol = Math.floor((grid[0]?.length ?? 28) / 2);
    const goalCol =
      Math.floor(playerZ) >= doorGateRow
        ? Math.max(centerCol - 1, Math.min(centerCol + 1, Math.floor(playerX)))
        : Math.floor(playerX);
    const goalRow =
      Math.floor(playerZ) >= doorGateRow ? doorGateRow - 1 : Math.floor(playerZ);

    const startCell: GridCell = { col: Math.floor(this.x), row: Math.floor(this.z) };
    const goalCell: GridCell = { col: goalCol, row: goalRow };

    this.repathTimerSec -= dt;
    if (this.repathTimerSec <= 0 || this.cachedPath.length === 0) {
      this.repathTimerSec = 0.25;
      const walkRes = findGridPath(grid, startCell, goalCell, {
        actor: 'TYRANT',
        doorGateOpen: false,
      });
      const smashRes = findGridPath(grid, startCell, goalCell, {
        actor: 'TYRANT',
        doorGateOpen: false,
        drywallCost: 4,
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

      if (nextTile === 'DRYWALL') {
        const wallDist = Math.hypot(tx - this.x, tz - this.z);
        if (wallDist <= 1.05) {
          this.facingRad = Math.atan2(tx - this.x, tz - this.z);
          this.state = 'WALL_TELEGRAPH';
          this.telegraphTarget = { col: nextCell.col, row: nextCell.row };
          this.telegraphElapsedSec = 0;
          this.beatTwoEmitted = false;
          callbacks?.onTelegraphBeat?.(nextCell.col, nextCell.row, 1);
          return;
        }
      }

      if (Math.hypot(tx - this.x, tz - this.z) < 0.25 && this.cachedPath.length > 1) {
        this.cachedPath.shift();
      }
      this.moveTowards(grid, tx, tz, this.getEffectiveMoveSpeed() * dt);
    }

    if (allowSwipe && distToPlayer <= this.config.swipeRangeTiles) {
      this.state = 'SWIPE_RECOVERY';
      this.swipeRecoveryRemainingSec = this.config.swipeRecoverySec;
      callbacks?.onSwipeHit?.();
    }
  }

  private moveTowards(grid: TileType[][], targetX: number, targetZ: number, step: number): void {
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
    const next = resolveCircleGridMove(grid, this.x, this.z, vx, vz, this.radiusTiles, 'TYRANT', false);
    this.x = next.x;
    this.z = next.z;
  }
}
